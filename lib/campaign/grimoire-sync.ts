import { SPELL_DOMAIN_GM_APPROVAL_ID } from "@/lib/data/compendium/glossary";
import { findCompendiumEntry } from "@/lib/data/compendium/query";
import { buildPreparedSpellEntries, summarizeBuild } from "@/lib/game/build-character";
import { domainSpellCircle, findDomainSpellCircle } from "@/lib/game/domain-spells";
import {
  canonicalGrimoireCircleKey,
  collectPreparedForProgressionCircle,
  computeCircleSlotCapacity,
  defaultGrimoireListId,
  findDomainPreparedForProgressionCircle,
  hasDomainSlotForProgression,
} from "@/lib/game/grimoire-view";
import {
  effectiveCasterProgressions,
  effectiveDomains,
  type ActiveCasterProgression,
} from "@/lib/game/multiclass";
import {
  anyspellDomainEntryId,
  anyspellSpecForCircle,
  isAnyspellSpellId,
} from "@/lib/rules/anyspell";
import { SPELLS } from "@/lib/rules/spells/catalog";
import { metamagicSlotAdjustment, validateDurationMetamagic } from "@/lib/rules/spells/metamagic";
import { canonicalizeSpellId } from "@/lib/rules/spells/runtime-contract";
import type {
  AnyspellPreparationMeta,
  CharacterBuild,
  CharacterGrimoire,
  HeroVitals,
  PreparedDomainMetamagicTag,
  PreparedMetamagicTag,
} from "@/lib/rules/types";
import { sourceCharacterIdFromStoryHeroId } from "./companions";
import { hasJourneyProgress } from "./journey";
import {
  advanceJourneyGameTime,
  appendLedgerEntry,
  canHeroActConsciously,
  clearAuthoritativePrepWindows,
  createInitialJourneyClock,
  createInitialJourneyResources,
  JOURNEY_RESOURCES_VERSION,
  RECENT_CASTING_WINDOW_SECONDS,
} from "./journey-resources";
import type { CampaignSaveV1 } from "./types";

export const OPEN_SLOT_PREP_MINUTES = 15;

export type GrimoireSyncWindowMode = "full-prep" | "open-slots-only";
export type GrimoireSyncAggregateWindowMode = GrimoireSyncWindowMode | "mixed";

export type GrimoireSyncBlockCode =
  | "combat-in-progress"
  | "camp-incident-active"
  | "exploration-roll-pending"
  | "hero-incapacitated"
  | "ambiguous-or-unauthorized-source"
  | "stale-source-revision"
  | "no-prepared-progressions"
  | "incompatible-source-identity";

export interface GrimoireSyncEligibility {
  allowed: boolean;
  blockCode?: GrimoireSyncBlockCode;
  messagePt?: string;
}

export interface GrimoireSyncSpellItem {
  spellId: string;
  namePt: string;
  metamagicFeatId?: "extend-spell" | "persistent-spell";
  reasonPt?: string;
}

export interface GrimoireSyncCircleDiff {
  progressionId: string;
  progressionLabelPt: string;
  windowMode: GrimoireSyncWindowMode;
  circle: number;
  slotKind: "normal" | "domain";
  capacity: number;
  added: GrimoireSyncSpellItem[];
  removed: GrimoireSyncSpellItem[];
  kept: GrimoireSyncSpellItem[];
  lockedSpent: GrimoireSyncSpellItem[];
  deferredUntilRest: GrimoireSyncSpellItem[];
  rejected: GrimoireSyncSpellItem[];
}

export interface GrimoireSyncPreview {
  heroId: string;
  heroName: string;
  sourceCharacterId: string;
  sourceCharacterName: string;
  sourceRevision: number;
  storyRevision: number;
  eligibility: GrimoireSyncEligibility;
  windowMode: GrimoireSyncAggregateWindowMode;
  windowModeByProgression: Record<string, GrimoireSyncWindowMode>;
  windowLabelPt: string;
  clockDeltaMinutes: number;
  hasApplicableChanges: boolean;
  hasDeferredChanges: boolean;
  hasSourceNewerRevision: boolean;
  /** Aviso explícito quando há combate em andamento e a ficha global já tem preparo diferente. */
  combatNoticePt: string | null;
  circles: GrimoireSyncCircleDiff[];
  anyspellAdded: GrimoireSyncSpellItem[];
  anyspellRejected: GrimoireSyncSpellItem[];
  warningsPt: string[];
  summaryPt: string;
}

export interface GrimoireSyncApplyResult {
  save: CampaignSaveV1;
  preview: GrimoireSyncPreview;
  applied: boolean;
  summaryPt: string;
}

function spellNamePt(spellId: string): string {
  const canonical = canonicalizeSpellId(spellId);
  const comp = findCompendiumEntry(canonical, "spell");
  if (comp?.namePt) return comp.namePt;
  const srd = SPELLS.find((s) => s.id === canonical);
  return srd?.name ?? canonical;
}

function progressionLabelPt(prog: ActiveCasterProgression): string {
  const names: Record<string, string> = {
    cleric: "Clérigo",
    druid: "Druida",
    wizard: "Mago",
    paladin: "Paladino",
    ranger: "Patrulheiro",
    sorcerer: "Feiticeiro",
    bard: "Bardo",
  };
  return names[prog.listId] ?? prog.listId;
}

/**
 * Resolve exclusivamente o ID de origem autorizado de um herói da campanha:
 * 1) `save.companionSources[hero.id]` (mapa autoritativo gravado em create/accept no Co-op e Solo).
 * 2) `sourceCharacterIdFromStoryHeroId(hero.id)` apenas para cópias canônicas `valdoria-copy-<id>`.
 * Jamais casa por nome ou classe; retorna `null` se ambíguo ou ausente.
 */
export function resolveAuthorizedGrimoireSourceId(
  save: CampaignSaveV1,
  hero: CharacterBuild,
): string | null {
  const mapped = save.companionSources?.[hero.id];
  if (mapped !== undefined) {
    return mapped && mapped !== "none" ? mapped : null;
  }
  return sourceCharacterIdFromStoryHeroId(hero.id);
}

/**
 * Avalia se a sincronização explícita de preparo da ficha global é permitida no estado atual.
 * Jamais permite alterar um combate em andamento, derrota pendente ou incidente noturno ativo.
 */
export function evaluateGrimoireSyncEligibility(
  save: CampaignSaveV1,
  hero: CharacterBuild,
): GrimoireSyncEligibility {
  if (save.phase === "combat") {
    return {
      allowed: false,
      blockCode: "combat-in-progress",
      messagePt:
        "Combate em andamento: a nova preparação entra após o encontro e em janela de preparo permitida.",
    };
  }
  if (
    save.dynamicCamp &&
    (save.dynamicCamp.phase === "event_combat" ||
      save.dynamicCamp.phase === "event_cue" ||
      save.dynamicCamp.nightCombat?.status === "active" ||
      save.dynamicCamp.nightCombat?.status === "party_lost" ||
      Boolean(save.dynamicCamp.pendingRoll))
  ) {
    return {
      allowed: false,
      blockCode: "camp-incident-active",
      messagePt:
        "Resolva o incidente ou a rolagem ativa do acampamento antes de atualizar o preparo.",
    };
  }
  if (Boolean(save.exploration?.pendingRolls?.some((r) => r.status === "pending") ||
      save.exploration?.pendingTrapRolls?.some((r) => r.status === "pending"))) {
    return { allowed: false, blockCode: "exploration-roll-pending", messagePt: "Resolva as rolagens de exploração pendentes antes de atualizar o preparo." };
  }
  if (!canHeroActConsciously(hero, save.partyVitals?.[hero.id])) {
    return {
      allowed: false,
      blockCode: "hero-incapacitated",
      messagePt: `${hero.name} precisa estar vivo e consciente para preparar ou atualizar magias.`,
    };
  }
  return { allowed: true };
}

interface ProgressionPrepWindowResolution {
  mode: GrimoireSyncWindowMode;
  viaPostRestWindow: boolean;
  viaInitialFreshStart: boolean;
  labelPt: string;
}

/**
 * Resolve a janela autoritativa de preparo SRD 3.5 POR PROGRESSÃO (arcana vs divina separadas,
 * inclusive em multiclasse).
 * - Jamais autoriza `full-prep` apenas porque `spent === 0` ou `recentCasts === 0`.
 * - Jamais autoriza `full-prep` apenas porque `dynamicCamp.phase` está em `quiet_resolved`/`completed_summary`.
 * - Só autoriza `full-prep` em:
 *   (a) primeira aventura rigorosamente limpa antes de qualquer capítulo/combate/tempo/cast/recarga, OU
 *   (b) janela autoritativa concedida por `applyCompletedJourneyRest` (`arcaneFullPrepWindowEpoch` ou
 *       `divineFullPrepWindowEpoch`) na época atual, respeitando vigília, Cuidados Prolongados,
 *       hora diária de oração e 1h de preparo.
 */
function determineProgressionPrepWindowMode(
  save: CampaignSaveV1,
  hero: CharacterBuild,
  prog: ActiveCasterProgression,
): ProgressionPrepWindowResolution {
  const vitals = save.partyVitals?.[hero.id];
  const clock = save.journeyClock ?? createInitialJourneyClock();
  const prepState = save.journeyResources?.prepByHero?.[hero.id];
  const recentWindowStart = clock.elapsedSeconds - RECENT_CASTING_WINDOW_SECONDS;

  const spentForProg = (vitals?.spentPreparedEntryIds ?? []).filter((id) => {
    const parts = id.split(":");
    return parts.length >= 2 && parts[1] === prog.listId;
  }).length;
  const recentCastsForProg = (save.journeyResources?.recentCasts ?? []).filter(
    (c) =>
      c.heroId === hero.id &&
      c.castAtSeconds > recentWindowStart &&
      c.castAtSeconds <= clock.elapsedSeconds &&
      (!c.progressionId || c.progressionId === prog.listId),
  ).length;

  const anyAttempts = Object.values(save.chapterAttempts ?? {}).some((n) => n > 0);
  const traditionNeverRecharged =
    prog.caster === "arcane"
      ? prepState?.lastArcanePrepAtSeconds === undefined
      : prepState?.lastDivinePrepDay === undefined;

  const isInitialFreshStart =
    !hasJourneyProgress(save) &&
    save.completedChapterIds.length === 0 &&
    !anyAttempts &&
    !save.checkpoint &&
    !save.activeCombat &&
    !save.lastEncounterSummary &&
    clock.elapsedSeconds === 0 &&
    clock.restEpoch === 1 &&
    spentForProg === 0 &&
    recentCastsForProg === 0 &&
    traditionNeverRecharged;

  if (isInitialFreshStart) {
    return {
      mode: "full-prep",
      viaPostRestWindow: false,
      viaInitialFreshStart: true,
      labelPt: `Início limpo de aventura (${progressionLabelPt(prog)} — preparo inicial sem recarga)`,
    };
  }

  const grantedEpoch =
    prog.caster === "arcane"
      ? prepState?.arcaneFullPrepWindowEpoch
      : prepState?.divineFullPrepWindowEpoch;
  const grantedAtSeconds =
    prog.caster === "arcane"
      ? prepState?.arcaneFullPrepWindowAtSeconds
      : prepState?.divineFullPrepWindowAtSeconds;

  const hasValidAuthoritativeWindow =
    grantedEpoch !== undefined &&
    grantedEpoch === clock.restEpoch &&
    grantedAtSeconds !== undefined &&
    clock.elapsedSeconds >= grantedAtSeconds &&
    clock.elapsedSeconds - grantedAtSeconds <= OPEN_SLOT_PREP_MINUTES * 60;

  if (hasValidAuthoritativeWindow) {
    return {
      mode: "full-prep",
      viaPostRestWindow: true,
      viaInitialFreshStart: false,
      labelPt:
        prog.caster === "arcane"
          ? `Janela autoritativa pós-descanso arcano (${progressionLabelPt(prog)} — permite reatribuir espaços não gastos)`
          : `Janela autoritativa pós-oração divina (${progressionLabelPt(prog)} — permite reatribuir espaços não gastos)`,
    };
  }

  return {
    mode: "open-slots-only",
    viaPostRestWindow: false,
    viaInitialFreshStart: false,
    labelPt: `Dia de aventura em curso (${progressionLabelPt(prog)} — permite preencher apenas espaços vazios em 15 min; substituições aguardam descanso/oração legítima)`,
  };
}

function isSpellLegalForStoryProgressionNormalSlot(
  storyHero: CharacterBuild,
  prog: ActiveCasterProgression,
  circle: number,
  spellId: string,
  metamagic?: PreparedMetamagicTag,
): { ok: true; validMeta?: PreparedMetamagicTag } | { ok: false; reasonPt: string } {
  const canonical = canonicalizeSpellId(spellId);
  const srdSpell = SPELLS.find((s) => s.id === canonical);
  const compSpell = findCompendiumEntry(canonical, "spell");
  const compLevels = compSpell?.kind === "spell" ? compSpell.levelsByList : undefined;
  if (!srdSpell && !compSpell) {
    return { ok: false, reasonPt: "Magia desconhecida no catálogo." };
  }

  const nativeCircle =
    srdSpell?.levelsByList?.[prog.listId] ??
    compLevels?.[prog.listId];
  if (nativeCircle === undefined) {
    return {
      ok: false,
      reasonPt: `Magia não pertence à lista de ${progressionLabelPt(prog)} na cópia desta campanha.`,
    };
  }

  // Magos só podem preparar magias presentes no seu próprio grimório da campanha (não importa grimório de fora sem fonte)
  if (prog.listId === "wizard") {
    const ownedBook = new Set<string>([
      ...(storyHero.spells ?? []).map(canonicalizeSpellId),
      ...(storyHero.grimoire?.spellbook ?? []).map(canonicalizeSpellId),
      ...Object.values(storyHero.grimoire?.preparedSpells ?? {})
        .flat()
        .map(canonicalizeSpellId),
    ]);
    if (nativeCircle > 0 && !ownedBook.has(canonical)) {
      return {
        ok: false,
        reasonPt: "Magia ausente no grimório desta cópia de campanha do Mago.",
      };
    }
  }

  if (metamagic) {
    const metaSpellId = canonicalizeSpellId(metamagic.spellId);
    if (metaSpellId !== canonical || metamagic.nativeCircle !== nativeCircle) {
      return { ok: false, reasonPt: "Metamagia inconsistente com a magia informada." };
    }
    const adj = metamagicSlotAdjustment(metamagic.featId);
    if (nativeCircle + adj !== circle) {
      return {
        ok: false,
        reasonPt: `Círculo ajustado (${nativeCircle + adj}º) incompatível com o espaço de ${circle}º círculo.`,
      };
    }
    const err = validateDurationMetamagic(storyHero.feats, canonical, metamagic.featId);
    if (err) {
      return { ok: false, reasonPt: err };
    }
    return {
      ok: true,
      validMeta: {
        spellId: canonical,
        featId: metamagic.featId,
        nativeCircle,
      },
    };
  }

  if (nativeCircle > circle) {
    return {
      ok: false,
      reasonPt: `Magia de ${nativeCircle}º círculo não cabe em espaço de ${circle}º círculo.`,
    };
  }

  return { ok: true };
}

function isSpellLegalForStoryDomainSlot(
  storyHero: CharacterBuild,
  prog: ActiveCasterProgression,
  circle: number,
  spellId: string,
  metamagic?: PreparedDomainMetamagicTag,
): { ok: true; validMeta?: PreparedDomainMetamagicTag } | { ok: false; reasonPt: string } {
  const canonical = canonicalizeSpellId(spellId);
  const domains = effectiveDomains(storyHero);
  if (prog.listId !== "cleric" || domains.length === 0 || circle < 1) {
    return { ok: false, reasonPt: "Herói na campanha não possui espaço de domínio neste círculo." };
  }
  const srdSpell = SPELLS.find((s) => s.id === canonical);
  const compRaw = findCompendiumEntry(canonical, "spell");
  const compSpell = compRaw?.kind === "spell" ? compRaw : undefined;
  const spellLike = srdSpell ?? compSpell;
  if (!spellLike) {
    return { ok: false, reasonPt: "Magia de domínio desconhecida." };
  }

  if (metamagic) {
    if (canonicalizeSpellId(metamagic.spellId) !== canonical || !domains.includes(metamagic.domainId)) {
      return { ok: false, reasonPt: "Domínio da metamagia não pertence a esta cópia do herói." };
    }
    const nativeCircle = domainSpellCircle(spellLike, metamagic.domainId);
    const adj = metamagicSlotAdjustment(metamagic.featId);
    if (
      nativeCircle === undefined ||
      nativeCircle !== metamagic.nativeCircle ||
      nativeCircle + adj !== circle
    ) {
      return { ok: false, reasonPt: "Metamagia de domínio incompatível com o círculo." };
    }
    const err = validateDurationMetamagic(storyHero.feats, canonical, metamagic.featId);
    if (err) return { ok: false, reasonPt: err };
    return {
      ok: true,
      validMeta: {
        spellId: canonical,
        featId: metamagic.featId,
        nativeCircle,
        domainId: metamagic.domainId,
      },
    };
  }

  const found = findDomainSpellCircle(spellLike, domains);
  if (!found || found.circle > circle) {
    return {
      ok: false,
      reasonPt: "Magia não pertence aos domínios desta cópia do herói neste círculo.",
    };
  }
  if (isAnyspellSpellId(canonical)) {
    if (!storyHero.gmApprovedRituals?.includes(SPELL_DOMAIN_GM_APPROVAL_ID)) {
      return {
        ok: false,
        reasonPt:
          "Anyspell no espaço de domínio exige aprovação ativa do Mestre (Domínio do Feitiço) nesta cópia da campanha.",
      };
    }
    const spec = anyspellSpecForCircle(circle);
    if (!spec || spec.id !== canonical) {
      return {
        ok: false,
        reasonPt: "Anyspell só ocupa o espaço de domínio de 3º círculo e Anyspell Maior o de 6º círculo.",
      };
    }
  }
  return { ok: true };
}

interface ComputedGrimoirePlan {
  preview: GrimoireSyncPreview;
  nextGrimoire: CharacterGrimoire;
  nextSpentPreparedEntryIds: string[];
  /** Remapeamento atômico de `entryId` somente quando compactação inevitável alterar o índice de um espaço gasto. */
  entryIdRemap: Map<string, string>;
  /** Tradições que consumiram janela autoritativa pós-descanso ao aplicar `full-prep`. */
  consumedPostRestTraditions: Set<"arcane" | "divine">;
  nextAnyspellVitals?: Record<string, AnyspellPreparationMeta>;
}

function computeGrimoireSyncPlan(
  save: CampaignSaveV1,
  hero: CharacterBuild,
  sourceBuild: CharacterBuild,
  expectedSourceRevision?: number,
): ComputedGrimoirePlan {
  const sourceRev = sourceBuild.grimoire?.revision ?? 0;
  const storyRev = hero.grimoire?.revision ?? 0;
  const authorizedSourceId = resolveAuthorizedGrimoireSourceId(save, hero);
  const emptyGrimoire: CharacterGrimoire = structuredClone(
    hero.grimoire ?? { preparedSpells: {}, revision: storyRev },
  );
  const existingSpent = [...(save.partyVitals?.[hero.id]?.spentPreparedEntryIds ?? [])];

  const makeBlocked = (
    blockCode: GrimoireSyncBlockCode,
    messagePt: string,
    combatNoticePt: string | null = null,
  ): ComputedGrimoirePlan => ({
    preview: {
      heroId: hero.id,
      heroName: hero.name,
      sourceCharacterId: sourceBuild.id,
      sourceCharacterName: sourceBuild.name,
      sourceRevision: sourceRev,
      storyRevision: storyRev,
      eligibility: { allowed: false, blockCode, messagePt },
      windowMode: "open-slots-only",
      windowModeByProgression: {},
      windowLabelPt: messagePt,
      clockDeltaMinutes: 0,
      hasApplicableChanges: false,
      hasDeferredChanges: false,
      hasSourceNewerRevision: sourceRev > storyRev,
      combatNoticePt,
      circles: [],
      anyspellAdded: [],
      anyspellRejected: [],
      warningsPt: [messagePt],
      summaryPt: messagePt,
    },
    nextGrimoire: emptyGrimoire,
    nextSpentPreparedEntryIds: existingSpent,
    entryIdRemap: new Map(),
    consumedPostRestTraditions: new Set(),
  });

  if (!authorizedSourceId || authorizedSourceId !== sourceBuild.id) {
    return makeBlocked(
      "ambiguous-or-unauthorized-source",
      "Fonte global não autorizada ou ambígua para esta cópia da campanha.",
    );
  }

  if (expectedSourceRevision !== undefined && expectedSourceRevision !== sourceRev) {
    return makeBlocked(
      "stale-source-revision",
      `Revisão da ficha global desatualizada (esperada rev ${expectedSourceRevision}, atual rev ${sourceRev}). Recarregue a prévia antes de aplicar.`,
    );
  }

  const storyProgs = effectiveCasterProgressions(hero).filter((p) => p.casting === "prepared");
  if (storyProgs.length === 0) {
    return makeBlocked(
      "no-prepared-progressions",
      `${hero.name} não possui progressões de conjuração preparada nesta campanha.`,
    );
  }

  const eligibility = evaluateGrimoireSyncEligibility(save, hero);
  const storyScores = summarizeBuild(hero).scores;
  const allStoryProgs = effectiveCasterProgressions(hero);
  const sourceProgs = effectiveCasterProgressions(sourceBuild);
  const defaultSourceListId = defaultGrimoireListId(sourceBuild, sourceProgs);
  const currentEntries = buildPreparedSpellEntries(hero, storyProgs, storyScores);
  const spentSet = new Set(existingSpent);

  const windowByProg = new Map<string, ProgressionPrepWindowResolution>();
  const windowModeByProgression: Record<string, GrimoireSyncWindowMode> = {};
  for (const prog of storyProgs) {
    const resolved = determineProgressionPrepWindowMode(save, hero, prog);
    windowByProg.set(prog.listId, resolved);
    windowModeByProgression[prog.listId] = resolved.mode;
  }
  const uniqueModes = new Set(Object.values(windowModeByProgression));
  const aggregateWindowMode: GrimoireSyncAggregateWindowMode =
    uniqueModes.size === 1
      ? ([...uniqueModes][0] ?? "open-slots-only")
      : "mixed";
  const windowLabelPt =
    aggregateWindowMode === "mixed"
      ? storyProgs
          .map((p) => {
            const m = windowModeByProgression[p.listId];
            return `${progressionLabelPt(p)}: ${m === "full-prep" ? "preparo completo autorizado" : "apenas espaços vazios (15 min)"}`;
          })
          .join(" · ")
      : (windowByProg.get(storyProgs[0]!.listId)?.labelPt ??
        "Dia de aventura em curso (SRD 3.5 — permite preencher apenas espaços vazios em 15 min)");

  const nextPreparedSpells: Record<string, string[]> = {};
  const nextPreparedMetamagic: Record<string, (PreparedMetamagicTag | null)[]> = {};
  const nextDomainPreparedSpells: Record<string, string> = {};
  const nextDomainPreparedMetamagic: Record<string, PreparedDomainMetamagicTag> = {};
  const nextSpentIds: string[] = [];
  const entryIdRemap = new Map<string, string>();
  const consumedPostRestTraditions = new Set<"arcane" | "divine">();
  const circles: GrimoireSyncCircleDiff[] = [];
  const warningsPt: string[] = [];
  let filledAnyOpenSlotMidDay = false;
  let hasAnyApplicableChange = false;
  let hasAnyDeferredChange = false;

  // Preserva eventuais spentPreparedEntryIds de entradas legadas não cobertas pelas progressões atuais
  const knownCurrentEntryIds = new Set(currentEntries.map((e) => e.entryId));
  for (const id of existingSpent) {
    if (!knownCurrentEntryIds.has(id)) {
      nextSpentIds.push(id);
    }
  }

  for (const prog of storyProgs) {
    const progWindow = windowByProg.get(prog.listId)!;
    const windowMode = progWindow.mode;
    const hasDom = hasDomainSlotForProgression(hero, prog);
    const maxCircle = Math.min(9, prog.maxUnlockedCircle);

    for (let circle = 0; circle <= maxCircle; circle += 1) {
      const cap = computeCircleSlotCapacity(
        prog,
        storyScores[prog.spellAbility],
        hasDom,
        circle,
      );
      const storageKey = canonicalGrimoireCircleKey(allStoryProgs.length, prog.listId, circle);

      // --- 1) ESPAÇOS NORMAIS (preserva identidade/índice exato das ocorrências) ---
      const currentNormal = currentEntries.filter(
        (e) => e.progressionId === prog.listId && e.circle === circle && !e.domainRestricted,
      );
      const sourceNormalItems = collectPreparedForProgressionCircle(
        sourceBuild.grimoire?.preparedSpells,
        prog.listId,
        circle,
        defaultSourceListId,
      );

      // Valida itens da fonte contra capacidade, lista e talentos DA CÓPIA DA CAMPANHA
      const validSourceNormal: Array<{
        spellId: string;
        metamagic?: PreparedMetamagicTag;
      }> = [];
      const rejectedNormal: GrimoireSyncSpellItem[] = [];

      for (const item of sourceNormalItems) {
        const canonical = canonicalizeSpellId(item.spellId);
        const rawMeta =
          sourceBuild.grimoire?.preparedMetamagic?.[item.storageKey]?.[item.occurrenceIndex] ??
          undefined;
        const legal = isSpellLegalForStoryProgressionNormalSlot(
          hero,
          prog,
          circle,
          canonical,
          rawMeta,
        );
        if (!legal.ok) {
          rejectedNormal.push({
            spellId: canonical,
            namePt: spellNamePt(canonical),
            ...(rawMeta ? { metamagicFeatId: rawMeta.featId } : {}),
            reasonPt: legal.reasonPt,
          });
          continue;
        }
        if (validSourceNormal.length >= cap.normalCap) {
          rejectedNormal.push({
            spellId: canonical,
            namePt: spellNamePt(canonical),
            ...(legal.validMeta ? { metamagicFeatId: legal.validMeta.featId } : {}),
            reasonPt: `Excede a capacidade de ${cap.normalCap} espaço(s) do ${circle}º círculo nesta campanha.`,
          });
          continue;
        }
        validSourceNormal.push({
          spellId: canonical,
          ...(legal.validMeta ? { metamagic: legal.validMeta } : {}),
        });
      }

      const lockedSpentNormal = currentNormal.filter((e) => spentSet.has(e.entryId));
      interface PlacedNormalSlot {
        spellId: string;
        metamagic?: PreparedMetamagicTag;
        wasSpent: boolean;
        oldEntryId?: string;
      }
      const finalNormal: PlacedNormalSlot[] = [];
      const addedNormal: GrimoireSyncSpellItem[] = [];
      const removedNormal: GrimoireSyncSpellItem[] = [];
      const keptNormal: GrimoireSyncSpellItem[] = [];
      const deferredNormal: GrimoireSyncSpellItem[] = [];

      // Multiset auxiliar das magias desejadas pela fonte, abatendo primeiro as já travadas como gastas
      const remainingSource = [...validSourceNormal];
      for (const locked of lockedSpentNormal) {
        const idx = remainingSource.findIndex(
          (s) =>
            s.spellId === locked.spellId &&
            s.metamagic?.featId === locked.preparedMetamagic?.featId,
        );
        if (idx !== -1) remainingSource.splice(idx, 1);
      }

      if (windowMode === "full-prep") {
        // Janela legítima de preparo completo: preserva índices exatos de espaços gastos e mantidos
        // para não deslocar referências em `recentCasts` sem necessidade; se compactação for inevitável,
        // registra remap atômico (`oldEntryId -> newEntryId`) para atualizar referências vivas.
        const slotCount = Math.max(currentNormal.length, cap.normalCap);
        const slotted: Array<PlacedNormalSlot | null> = new Array(slotCount).fill(null);
        let occupiedCount = 0;

        // 1a) Fixa cada espaço gasto no seu índice original exato
        currentNormal.forEach((entry, origIdx) => {
          if (!spentSet.has(entry.entryId)) return;
          slotted[origIdx] = {
            spellId: entry.spellId,
            ...(entry.preparedMetamagic ? { metamagic: entry.preparedMetamagic } : {}),
            wasSpent: true,
            oldEntryId: entry.entryId,
          };
          occupiedCount += 1;
        });

        // 1b) Mantém no índice original exato as ocorrências não gastas que continuam desejadas pela fonte
        currentNormal.forEach((entry, origIdx) => {
          if (spentSet.has(entry.entryId)) return;
          const matchIdx = remainingSource.findIndex(
            (s) =>
              s.spellId === entry.spellId &&
              s.metamagic?.featId === entry.preparedMetamagic?.featId,
          );
          if (matchIdx !== -1) {
            remainingSource.splice(matchIdx, 1);
            slotted[origIdx] = {
              spellId: entry.spellId,
              ...(entry.preparedMetamagic ? { metamagic: entry.preparedMetamagic } : {}),
              wasSpent: false,
              oldEntryId: entry.entryId,
            };
            occupiedCount += 1;
            keptNormal.push({
              spellId: entry.spellId,
              namePt: spellNamePt(entry.spellId),
              ...(entry.preparedMetamagic ? { metamagicFeatId: entry.preparedMetamagic.featId } : {}),
            });
          } else {
            removedNormal.push({
              spellId: entry.spellId,
              namePt: spellNamePt(entry.spellId),
              ...(entry.preparedMetamagic ? { metamagicFeatId: entry.preparedMetamagic.featId } : {}),
            });
          }
        });

        // 1c) Preenche vagas liberadas (priorizando índices baixos livres para evitar deslocamento)
        for (const cand of remainingSource) {
          if (occupiedCount >= cap.normalCap) {
            deferredNormal.push({
              spellId: cand.spellId,
              namePt: spellNamePt(cand.spellId),
              ...(cand.metamagic ? { metamagicFeatId: cand.metamagic.featId } : {}),
              reasonPt: "Espaço ocupado por magia já gasta hoje (aguarda recarga/descanso).",
            });
            continue;
          }
          const freeIdx = slotted.findIndex((cell) => cell === null);
          const placed: PlacedNormalSlot = {
            spellId: cand.spellId,
            ...(cand.metamagic ? { metamagic: cand.metamagic } : {}),
            wasSpent: false,
          };
          if (freeIdx !== -1) {
            slotted[freeIdx] = placed;
          } else {
            slotted.push(placed);
          }
          occupiedCount += 1;
          addedNormal.push({
            spellId: cand.spellId,
            namePt: spellNamePt(cand.spellId),
            ...(cand.metamagic ? { metamagicFeatId: cand.metamagic.featId } : {}),
          });
        }

        // 1d) Compacta somente eventuais lacunas vazias restantes (quando a lista efetivamente encolheu)
        for (const cell of slotted) {
          if (cell) finalNormal.push(cell);
        }
      } else {
        // SRD 3.5 mid-day (`open-slots-only`): preserva TODOS os espaços atuais (gastos e não gastos)
        // EXATAMENTE na ordem e índices originais (0..N-1) — zero reordenação, zero drift de entryId!
        for (const curEntry of currentNormal) {
          const isSpent = spentSet.has(curEntry.entryId);
          finalNormal.push({
            spellId: curEntry.spellId,
            ...(curEntry.preparedMetamagic ? { metamagic: curEntry.preparedMetamagic } : {}),
            wasSpent: isSpent,
            oldEntryId: curEntry.entryId,
          });
          if (!isSpent) {
            keptNormal.push({
              spellId: curEntry.spellId,
              namePt: spellNamePt(curEntry.spellId),
              ...(curEntry.preparedMetamagic ? { metamagicFeatId: curEntry.preparedMetamagic.featId } : {}),
            });
            const idx = remainingSource.findIndex(
              (s) =>
                s.spellId === curEntry.spellId &&
                s.metamagic?.featId === curEntry.preparedMetamagic?.featId,
            );
            if (idx !== -1) remainingSource.splice(idx, 1);
          }
        }

        const freeSlots = Math.max(0, cap.normalCap - finalNormal.length);
        let filledHere = 0;
        for (const cand of remainingSource) {
          if (filledHere < freeSlots) {
            finalNormal.push({
              spellId: cand.spellId,
              ...(cand.metamagic ? { metamagic: cand.metamagic } : {}),
              wasSpent: false,
            });
            addedNormal.push({
              spellId: cand.spellId,
              namePt: spellNamePt(cand.spellId),
              ...(cand.metamagic ? { metamagicFeatId: cand.metamagic.featId } : {}),
            });
            filledHere += 1;
            filledAnyOpenSlotMidDay = true;
          } else {
            deferredNormal.push({
              spellId: cand.spellId,
              namePt: spellNamePt(cand.spellId),
              ...(cand.metamagic ? { metamagicFeatId: cand.metamagic.featId } : {}),
              reasonPt:
                "Aguarda próximo descanso/oração válida para substituir espaços já preparados ou gastos.",
            });
          }
        }
      }

      if (finalNormal.length > 0) {
        nextPreparedSpells[storageKey] = finalNormal.map((slot) => slot.spellId);
        const hasAnyMeta = finalNormal.some((slot) => Boolean(slot.metamagic));
        if (hasAnyMeta) {
          nextPreparedMetamagic[storageKey] = finalNormal.map((slot) => slot.metamagic ?? null);
        }
        finalNormal.forEach((slot, idx) => {
          if (slot.wasSpent) {
            const newEntryId = `prep:${prog.listId}:${circle}:${idx}:${slot.spellId}`;
            nextSpentIds.push(newEntryId);
            if (slot.oldEntryId && slot.oldEntryId !== newEntryId) {
              entryIdRemap.set(slot.oldEntryId, newEntryId);
            }
          }
        });
      }

      const normalChanged = addedNormal.length > 0 || removedNormal.length > 0;
      if (normalChanged) {
        hasAnyApplicableChange = true;
        if (progWindow.viaPostRestWindow) {
          consumedPostRestTraditions.add(prog.caster);
        }
      }
      if (deferredNormal.length > 0) hasAnyDeferredChange = true;

      if (
        normalChanged ||
        deferredNormal.length > 0 ||
        rejectedNormal.length > 0 ||
        lockedSpentNormal.length > 0
      ) {
        circles.push({
          progressionId: prog.listId,
          progressionLabelPt: progressionLabelPt(prog),
          windowMode,
          circle,
          slotKind: "normal",
          capacity: cap.normalCap,
          added: addedNormal,
          removed: removedNormal,
          kept: keptNormal,
          lockedSpent: lockedSpentNormal.map((e) => ({
            spellId: e.spellId,
            namePt: spellNamePt(e.spellId),
            ...(e.preparedMetamagic ? { metamagicFeatId: e.preparedMetamagic.featId } : {}),
          })),
          deferredUntilRest: deferredNormal,
          rejected: rejectedNormal,
        });
      }

      // --- 2) ESPAÇO DE DOMÍNIO (Clérigo 1º–9º) ---
      if (cap.domainCap > 0 && circle >= 1) {
        const currentDomainEntry =
          currentEntries.find(
            (e) => e.progressionId === prog.listId && e.circle === circle && e.domainRestricted,
          ) ?? null;
        // Se o espaço de domínio já realizou ritual local de Anyspell, preserva o ID base (`anyspell`/`anyspell-greater`)!
        const currentDomainRawSpellId =
          currentDomainEntry?.viaAnyspell?.anyspellSpellId ?? currentDomainEntry?.spellId ?? null;
        const domainSpent = Boolean(currentDomainEntry && spentSet.has(currentDomainEntry.entryId));
        const sourceDom = findDomainPreparedForProgressionCircle(
          sourceBuild.grimoire?.domainPreparedSpells,
          prog.listId,
          circle,
          defaultSourceListId,
        );
        const sourceDomMeta = sourceDom
          ? sourceBuild.grimoire?.domainPreparedMetamagic?.[sourceDom.storageKey]
          : undefined;

        const domAdded: GrimoireSyncSpellItem[] = [];
        const domRemoved: GrimoireSyncSpellItem[] = [];
        const domKept: GrimoireSyncSpellItem[] = [];
        const domLocked: GrimoireSyncSpellItem[] = [];
        const domDeferred: GrimoireSyncSpellItem[] = [];
        const domRejected: GrimoireSyncSpellItem[] = [];

        let validatedSourceDom:
          | { spellId: string; metamagic?: PreparedDomainMetamagicTag }
          | null = null;
        if (sourceDom) {
          const canonical = canonicalizeSpellId(sourceDom.spellId);
          const check = isSpellLegalForStoryDomainSlot(
            hero,
            prog,
            circle,
            canonical,
            sourceDomMeta,
          );
          if (check.ok) {
            validatedSourceDom = {
              spellId: canonical,
              ...(check.validMeta ? { metamagic: check.validMeta } : {}),
            };
          } else {
            domRejected.push({
              spellId: canonical,
              namePt: spellNamePt(canonical),
              ...(sourceDomMeta ? { metamagicFeatId: sourceDomMeta.featId } : {}),
              reasonPt: check.reasonPt,
            });
          }
        }

        let finalDom: { spellId: string; metamagic?: PreparedDomainMetamagicTag } | null = null;
        if (domainSpent && currentDomainEntry && currentDomainRawSpellId) {
          // Espaço de domínio gasto está travado!
          const prevMeta =
            hero.grimoire?.domainPreparedMetamagic?.[storageKey] ??
            hero.grimoire?.domainPreparedMetamagic?.[String(circle)];
          finalDom = {
            spellId: currentDomainRawSpellId,
            ...(prevMeta ? { metamagic: prevMeta } : {}),
          };
          domLocked.push({
            spellId: currentDomainRawSpellId,
            namePt: spellNamePt(currentDomainRawSpellId),
          });
          nextSpentIds.push(currentDomainEntry.entryId);
          if (validatedSourceDom && validatedSourceDom.spellId !== currentDomainRawSpellId) {
            domDeferred.push({
              spellId: validatedSourceDom.spellId,
              namePt: spellNamePt(validatedSourceDom.spellId),
              reasonPt: "Espaço de domínio já gasto hoje (aguarda próxima oração diária).",
            });
          }
        } else if (windowMode === "full-prep") {
          finalDom = validatedSourceDom;
          const prevId = currentDomainRawSpellId;
          const nextId = finalDom?.spellId ?? null;
          if (prevId && nextId && prevId === nextId) {
            domKept.push({ spellId: nextId, namePt: spellNamePt(nextId) });
          } else {
            if (prevId) domRemoved.push({ spellId: prevId, namePt: spellNamePt(prevId) });
            if (nextId) domAdded.push({ spellId: nextId, namePt: spellNamePt(nextId) });
          }
        } else {
          // open-slots-only
          if (currentDomainEntry && currentDomainRawSpellId) {
            const prevMeta =
              hero.grimoire?.domainPreparedMetamagic?.[storageKey] ??
              hero.grimoire?.domainPreparedMetamagic?.[String(circle)];
            finalDom = {
              spellId: currentDomainRawSpellId,
              ...(prevMeta ? { metamagic: prevMeta } : {}),
            };
            domKept.push({
              spellId: currentDomainRawSpellId,
              namePt: spellNamePt(currentDomainRawSpellId),
            });
            if (validatedSourceDom && validatedSourceDom.spellId !== currentDomainRawSpellId) {
              domDeferred.push({
                spellId: validatedSourceDom.spellId,
                namePt: spellNamePt(validatedSourceDom.spellId),
                reasonPt: "Espaço de domínio já preparado hoje (aguarda próxima oração diária).",
              });
            }
          } else if (validatedSourceDom) {
            finalDom = validatedSourceDom;
            domAdded.push({
              spellId: validatedSourceDom.spellId,
              namePt: spellNamePt(validatedSourceDom.spellId),
            });
            filledAnyOpenSlotMidDay = true;
          }
        }

        if (finalDom) {
          nextDomainPreparedSpells[storageKey] = finalDom.spellId;
          if (finalDom.metamagic) {
            nextDomainPreparedMetamagic[storageKey] = finalDom.metamagic;
          }
        }

        const domChanged = domAdded.length > 0 || domRemoved.length > 0;
        if (domChanged) {
          hasAnyApplicableChange = true;
          if (progWindow.viaPostRestWindow) {
            consumedPostRestTraditions.add(prog.caster);
          }
        }
        if (domDeferred.length > 0) hasAnyDeferredChange = true;

        if (
          domChanged ||
          domDeferred.length > 0 ||
          domRejected.length > 0 ||
          domLocked.length > 0
        ) {
          circles.push({
            progressionId: prog.listId,
            progressionLabelPt: progressionLabelPt(prog),
            windowMode,
            circle,
            slotKind: "domain",
            capacity: cap.domainCap,
            added: domAdded,
            removed: domRemoved,
            kept: domKept,
            lockedSpent: domLocked,
            deferredUntilRest: domDeferred,
            rejected: domRejected,
          });
        }
      }
    }
  }

  // --- 3) ANYSPELL / ANYSPELL MAIOR ---
  // BLOQUEADO transferir `anyspellPreparations` da ficha global (evita importar magia arcana sem
  // fonte escrita local, sem ritual de 15 min na Jornada ou com `restEpoch` externo!).
  // Em contrapartida, PRESERVA qualquer ritual de Anyspell já vivido localmente na Jornada
  // enquanto o espaço de domínio correspondente continuar mantendo `anyspell`/`anyspell-greater`.
  const anyspellAdded: GrimoireSyncSpellItem[] = [];
  const anyspellRejected: GrimoireSyncSpellItem[] = [];
  const mergedLocalAnyspell: Record<string, AnyspellPreparationMeta> = {
    ...(hero.grimoire?.anyspellPreparations
      ? structuredClone(hero.grimoire.anyspellPreparations)
      : {}),
    ...(save.partyVitals?.[hero.id]?.anyspellPreparations
      ? structuredClone(save.partyVitals[hero.id]!.anyspellPreparations!)
      : {}),
  };
  const preservedLocalAnyspell: Record<string, AnyspellPreparationMeta> = {};
  for (const [entryId, meta] of Object.entries(mergedLocalAnyspell)) {
    const spec = anyspellSpecForCircle(meta.domainSlotCircle);
    const expectedEntryId = spec ? anyspellDomainEntryId(meta.progressionId || "cleric", spec.id) : "";
    const domKey = canonicalGrimoireCircleKey(
      allStoryProgs.length,
      meta.progressionId || "cleric",
      meta.domainSlotCircle,
    );
    if (spec && entryId === expectedEntryId && nextDomainPreparedSpells[domKey] === spec.id) {
      preservedLocalAnyspell[entryId] = meta;
    }
  }

  for (const [entryId, meta] of Object.entries(sourceBuild.grimoire?.anyspellPreparations ?? {})) {
    const chosenId = canonicalizeSpellId(meta.arcaneSpellId);
    const alreadyLocalSame =
      preservedLocalAnyspell[entryId]?.arcaneSpellId === chosenId;
    if (alreadyLocalSame) continue;
    anyspellRejected.push({
      spellId: chosenId,
      namePt: spellNamePt(chosenId),
      reasonPt:
        "Ritual arcano de Anyspell não é transferido da ficha global; prepare Anyspell no espaço de domínio e execute o ritual de 15 min na Jornada com fonte escrita local válida.",
    });
  }

  const nextGrimoire: CharacterGrimoire = {
    ...(hero.grimoire ? structuredClone(hero.grimoire) : {}),
    preparedSpells: nextPreparedSpells,
    ...(Object.keys(nextPreparedMetamagic).length > 0
      ? { preparedMetamagic: nextPreparedMetamagic }
      : { preparedMetamagic: undefined }),
    ...(Object.keys(nextDomainPreparedSpells).length > 0
      ? { domainPreparedSpells: nextDomainPreparedSpells }
      : { domainPreparedSpells: undefined }),
    ...(Object.keys(nextDomainPreparedMetamagic).length > 0
      ? { domainPreparedMetamagic: nextDomainPreparedMetamagic }
      : { domainPreparedMetamagic: undefined }),
    ...(Object.keys(preservedLocalAnyspell).length > 0
      ? { anyspellPreparations: preservedLocalAnyspell }
      : { anyspellPreparations: undefined }),
    revision: Math.max(storyRev + (hasAnyApplicableChange ? 1 : 0), sourceRev),
  };
  if (nextGrimoire.preparedMetamagic === undefined) delete nextGrimoire.preparedMetamagic;
  if (nextGrimoire.domainPreparedSpells === undefined) delete nextGrimoire.domainPreparedSpells;
  if (nextGrimoire.domainPreparedMetamagic === undefined) delete nextGrimoire.domainPreparedMetamagic;
  if (nextGrimoire.anyspellPreparations === undefined) delete nextGrimoire.anyspellPreparations;

  const hasDiffOrNewer =
    hasAnyApplicableChange || hasAnyDeferredChange || sourceRev > storyRev;
  const combatNoticePt =
    !eligibility.allowed && eligibility.blockCode === "combat-in-progress" && hasDiffOrNewer
      ? `Nova preparação na ficha global de ${hero.name} (rev ${sourceRev}): a nova preparação entra após o encontro e em janela de preparo permitida.`
      : null;

  if (hasAnyDeferredChange) {
    warningsPt.push(
      "Algumas substituições exigem um descanso/oração válida para não recuperar espaços gastos nem trocar magias já preparadas no meio do dia.",
    );
  }
  if (circles.some((c) => c.rejected.length > 0) || anyspellRejected.length > 0) {
    warningsPt.push(
      "Entradas incompatíveis ou rituais arcanos globais de Anyspell foram rejeitados com segurança (execute Anyspell localmente na Jornada em 15 min com fonte escrita local).",
    );
  }

  const clockDeltaMinutes =
    eligibility.allowed && filledAnyOpenSlotMidDay ? OPEN_SLOT_PREP_MINUTES : 0;

  const addedTotal = circles.reduce((sum, c) => sum + c.added.length, 0);
  const removedTotal = circles.reduce((sum, c) => sum + c.removed.length, 0);
  const summaryPt = !eligibility.allowed
    ? eligibility.messagePt ?? "Atualização de preparo indisponível no momento."
    : hasAnyApplicableChange
      ? `Preparo de ${hero.name} atualizado a partir da ficha global (rev ${sourceRev}): +${addedTotal} preparada(s), −${removedTotal} removida(s)${clockDeltaMinutes > 0 ? ` (+${clockDeltaMinutes} min de jogo)` : ""}.`
      : hasAnyDeferredChange
        ? `Nenhuma alteração aplicável agora: as novas magias da ficha global (rev ${sourceRev}) aguardam um descanso/oração válida.`
        : anyspellRejected.length > 0
          ? `Nenhuma alteração aplicável: o ritual de Anyspell da ficha global não é transferido automaticamente; execute o ritual de 15 min localmente na Jornada.`
          : `O preparo de ${hero.name} já está sincronizado com a ficha global (rev ${sourceRev}).`;

  return {
    preview: {
      heroId: hero.id,
      heroName: hero.name,
      sourceCharacterId: sourceBuild.id,
      sourceCharacterName: sourceBuild.name,
      sourceRevision: sourceRev,
      storyRevision: storyRev,
      eligibility,
      windowMode: aggregateWindowMode,
      windowModeByProgression,
      windowLabelPt,
      clockDeltaMinutes,
      hasApplicableChanges: hasAnyApplicableChange,
      hasDeferredChanges: hasAnyDeferredChange,
      hasSourceNewerRevision: sourceRev > storyRev,
      combatNoticePt,
      circles,
      anyspellAdded,
      anyspellRejected,
      warningsPt,
      summaryPt,
    },
    nextGrimoire,
    nextSpentPreparedEntryIds: [...new Set(nextSpentIds)],
    entryIdRemap,
    consumedPostRestTraditions,
    ...(Object.keys(preservedLocalAnyspell).length > 0
      ? { nextAnyspellVitals: preservedLocalAnyspell }
      : {}),
  };
}

/**
 * Gera a prévia transparente do diff de preparo de magias entre a ficha global autorizada
 * e a cópia do herói na campanha, sem mutar absolutamente nada.
 */
export function previewStoryGrimoirePrepSync(
  save: CampaignSaveV1,
  input: {
    heroId: string;
    sourceBuild: CharacterBuild;
    expectedSourceRevision?: number;
  },
): GrimoireSyncPreview {
  const hero = save.party.find((h) => h.id === input.heroId);
  if (!hero) {
    throw new Error("Herói não encontrado no grupo da campanha.");
  }
  return computeGrimoireSyncPlan(
    save,
    hero,
    input.sourceBuild,
    input.expectedSourceRevision,
  ).preview;
}

/**
 * Aplica explicitamente APENAS o preparo de magias da ficha global autorizada para a cópia
 * do herói na campanha, fora de combate:
 * - NÃO copia a ficha inteira.
 * - Preserva intactos: PV, maxHpSnapshot, tempHp, condições, buffs/efeitos, consumíveis,
 *   recursos diários, Forma Selvagem, XP, nível, ouro, bolsa/itens, equipamento, companheiro (Dino),
 *   activeCombat, checkpoint e replay.
 * - JAMAIS recupera espaços gastos (`spentPreparedEntryIds`).
 * - NUNCA escreve em `character` ou `gm_hero`.
 */
export function applyStoryGrimoirePrepSync(
  save: CampaignSaveV1,
  input: {
    heroId: string;
    sourceBuild: CharacterBuild;
    expectedSourceRevision?: number;
  },
  timestamp?: string,
): GrimoireSyncApplyResult {
  const hero = save.party.find((h) => h.id === input.heroId);
  if (!hero) {
    throw new Error("Herói não encontrado no grupo da campanha.");
  }

  const plan = computeGrimoireSyncPlan(
    save,
    hero,
    input.sourceBuild,
    input.expectedSourceRevision,
  );
  if (!plan.preview.eligibility.allowed) {
    throw new Error(
      plan.preview.eligibility.messagePt ?? "Atualização de preparo bloqueada no estado atual.",
    );
  }
  if (!plan.preview.hasApplicableChanges) {
    return {
      save,
      preview: plan.preview,
      applied: false,
      summaryPt: plan.preview.summaryPt,
    };
  }

  const ts = timestamp ?? new Date().toISOString();
  let workingSave = save;
  if (plan.preview.clockDeltaMinutes > 0) {
    workingSave = advanceJourneyGameTime(
      workingSave,
      plan.preview.clockDeltaMinutes * 60,
      ts,
      {
        ledgerKey: `sync-grimoire-time:${hero.id}:rev${plan.preview.sourceRevision}:${workingSave.journeyClock?.elapsedSeconds ?? 0}`,
        ledgerKind: "out-of-combat",
        summaryPt: `${hero.name} dedicou ${plan.preview.clockDeltaMinutes} min para preencher espaços vazios do grimório (SRD 3.5).`,
      },
    );
  }

  const nextParty = workingSave.party.map((member) =>
    member.id === hero.id
      ? {
          ...member,
          grimoire: plan.nextGrimoire,
        }
      : member,
  );

  const prevVitals = workingSave.partyVitals?.[hero.id];
  const nextVitalsMap: Record<string, HeroVitals> | undefined = workingSave.partyVitals
    ? {
        ...structuredClone(workingSave.partyVitals),
        ...(prevVitals
          ? {
              [hero.id]: (() => {
                const updated: HeroVitals = {
                  ...structuredClone(prevVitals),
                  spentPreparedEntryIds: plan.nextSpentPreparedEntryIds,
                  updatedAt: ts,
                };
                if (plan.nextAnyspellVitals) {
                  updated.anyspellPreparations = structuredClone(plan.nextAnyspellVitals);
                } else {
                  delete updated.anyspellPreparations;
                }
                return updated;
              })(),
            }
          : {}),
      }
    : undefined;

  const baseClock = workingSave.journeyClock ?? createInitialJourneyClock();
  const baseResources = workingSave.journeyResources ?? createInitialJourneyResources();

  // Remapeia atomicamente `recentCasts` ativos na janela de 8h SOMENTE se houve compactação
  // inevitável de índice em um espaço gasto (`entryIdRemap`), sem adulterar histórico/ledger/combate/checkpoint.
  const preSyncElapsed = (save.journeyClock ?? createInitialJourneyClock()).elapsedSeconds;
  const recentWindowStart = preSyncElapsed - RECENT_CASTING_WINDOW_SECONDS;
  const remappedRecentCasts =
    plan.entryIdRemap.size > 0
      ? baseResources.recentCasts.map((cast) => {
          if (
            cast.heroId === hero.id &&
            cast.entryId &&
            cast.castAtSeconds > recentWindowStart &&
            cast.castAtSeconds <= baseClock.elapsedSeconds
          ) {
            const mapped = plan.entryIdRemap.get(cast.entryId);
            if (mapped) {
              return { ...cast, entryId: mapped };
            }
          }
          return cast;
        })
      : baseResources.recentCasts;

  // Consome a janela autoritativa pós-descanso da(s) tradição(ões) que aplicaram `full-prep`
  let nextPrepByHero = baseResources.prepByHero;
  if (plan.consumedPostRestTraditions.size > 0) {
    if (
      plan.consumedPostRestTraditions.has("arcane") &&
      plan.consumedPostRestTraditions.has("divine")
    ) {
      nextPrepByHero = clearAuthoritativePrepWindows(nextPrepByHero, {
        heroId: hero.id,
        tradition: "both",
      });
    } else if (plan.consumedPostRestTraditions.has("arcane")) {
      nextPrepByHero = clearAuthoritativePrepWindows(nextPrepByHero, {
        heroId: hero.id,
        tradition: "arcane",
      });
    } else if (plan.consumedPostRestTraditions.has("divine")) {
      nextPrepByHero = clearAuthoritativePrepWindows(nextPrepByHero, {
        heroId: hero.id,
        tradition: "divine",
      });
    }
  }

  const nextResources = appendLedgerEntry(
    {
      ...baseResources,
      recentCasts: remappedRecentCasts,
      prepByHero: nextPrepByHero,
    },
    {
      key: `sync-grimoire:${hero.id}:src${plan.preview.sourceRevision}:rev${workingSave.revision}`,
      atSeconds: baseClock.elapsedSeconds,
      kind: "out-of-combat",
      summaryPt: plan.preview.summaryPt,
    },
  );

  const nextSave: CampaignSaveV1 = {
    ...workingSave,
    journeyResourcesVersion: workingSave.journeyResourcesVersion ?? JOURNEY_RESOURCES_VERSION,
    journeyClock: baseClock,
    journeyResources: nextResources,
    party: nextParty,
    ...(nextVitalsMap ? { partyVitals: nextVitalsMap } : {}),
    revision: workingSave.revision + 1,
    updatedAt: ts,
  };

  return {
    save: nextSave,
    preview: plan.preview,
    applied: true,
    summaryPt: plan.preview.summaryPt,
  };
}
