import { initialHeroVitals } from "@/lib/game/gm-campaign/engine";
import {
  buildCompanionCombatantsForParty,
  computeAnimalCompanionSheet,
  isCompanionOfficiallyDead,
  type AnimalCompanionRecord,
} from "@/lib/rules/companions";
import {
  applyCompanionDeathPenaltiesToCombatant,
  applyMaterialConsumptionToBuild,
  assessDeathMetadata,
  evaluateClericResurrection,
  evaluateCompanionResurrectionPenalty,
  inspectClericResurrectionCapability,
  planClericResurrection,
  validateLegacyDeathMetadata,
  type DeathCause,
  type DeathMetadataRecord,
  type LegacyDeathValidationInput,
  type P5ResurrectionSpellId,
} from "@/lib/rules/spells/p5-resurrection";
import type { ArenaMap, CharacterBuild, Combatant, HeroVitals } from "@/lib/rules/types";
import { canPreparePartyOutOfCombat } from "../out-of-combat";
import {
  advanceJourneyGameTime,
  appendLedgerEntry,
  canHeroActConsciously,
  clearAuthoritativePrepWindows,
  createInitialJourneyClock,
  createInitialJourneyResources,
  JOURNEY_RESOURCES_VERSION,
  RECENT_CASTING_WINDOW_SECONDS,
} from "../journey-resources";
import type { CampaignSaveV1 } from "../types";
import { evaluateDruidReplacementRitual } from "./druid-ritual";
import {
  debitGoldCpFromPartyCopies,
  evaluateStoryTempleService,
  getAuthorizedPayerBuilds,
} from "./temple-services";
import {
  STORY_COMPANION_RETURN_SCHEMA_VERSION,
  createInitialStoryCompanionReturnState,
  type CoopClockAdvanceReadinessRecord,
  type CoopResurrectionConsentRecord,
  type StoryCompanionReturnCoopOptions,
  type StoryCompanionReturnExecutionResult,
  type StoryCompanionReturnIntegrationManifest,
  type StoryCompanionReturnState,
  type StoryDeadCompanionClericCandidate,
  type StoryDeadCompanionEvaluation,
} from "./types";

const VALID_DEATH_CAUSES_SET: ReadonlySet<DeathCause> = new Set([
  "hp-damage",
  "death-effect",
  "disintegrate",
  "turned-undead",
  "old-age",
  "unknown",
]);
const VALID_BODY_STATES_SET: ReadonlySet<NonNullable<DeathMetadataRecord["bodyState"]>> = new Set([
  "whole",
  "partial",
  "destroyed",
  "left-behind",
]);
const VALID_RESURRECTION_SPELLS_SET: ReadonlySet<P5ResurrectionSpellId> = new Set([
  "raise-dead",
  "resurrection",
  "true-resurrection",
]);

export function getEffectiveStoryCompanionReturnState(
  save: Pick<CampaignSaveV1, "companionReturnState">,
): StoryCompanionReturnState {
  return save.companionReturnState ?? createInitialStoryCompanionReturnState();
}

/**
 * Sanitiza e valida `save.companionReturnState` em Solo (`strict: false`) e Co-op (`strict: true`).
 * Jamais fabrica metadados de morte legada ausentes (Decisão D4).
 */
export function parseStoryCompanionReturnState(
  raw: unknown,
  allowedCompanionIds: ReadonlySet<string>,
  strict = false,
): StoryCompanionReturnState | null | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw !== "object" || Array.isArray(raw)) return strict ? null : undefined;
  const src = raw as Partial<StoryCompanionReturnState>;
  if (src.schemaVersion !== STORY_COMPANION_RETURN_SCHEMA_VERSION) {
    return strict ? null : undefined;
  }

  const deathMetadataByCompanionId: Record<string, DeathMetadataRecord> = {};
  if (src.deathMetadataByCompanionId !== undefined) {
    if (
      typeof src.deathMetadataByCompanionId !== "object" ||
      src.deathMetadataByCompanionId === null ||
      Array.isArray(src.deathMetadataByCompanionId)
    ) {
      return strict ? null : undefined;
    }
    for (const [compId, rawMeta] of Object.entries(src.deathMetadataByCompanionId)) {
      if (!allowedCompanionIds.has(compId)) {
        if (strict) return null;
        continue;
      }
      if (!rawMeta || typeof rawMeta !== "object" || Array.isArray(rawMeta)) {
        if (strict) return null;
        continue;
      }
      const m = rawMeta as Partial<DeathMetadataRecord>;
      const clean: DeathMetadataRecord = {};
      if (m.deathAtElapsedSeconds !== undefined) {
        if (
          typeof m.deathAtElapsedSeconds !== "number" ||
          !Number.isFinite(m.deathAtElapsedSeconds) ||
          m.deathAtElapsedSeconds < 0
        ) {
          if (strict) return null;
        } else {
          clean.deathAtElapsedSeconds = Math.floor(m.deathAtElapsedSeconds);
        }
      }
      if (m.deathCause !== undefined) {
        if (typeof m.deathCause !== "string" || !VALID_DEATH_CAUSES_SET.has(m.deathCause as DeathCause)) {
          if (strict) return null;
        } else {
          clean.deathCause = m.deathCause as DeathCause;
        }
      }
      if (m.bodyState !== undefined) {
        if (
          typeof m.bodyState !== "string" ||
          !VALID_BODY_STATES_SET.has(m.bodyState as NonNullable<DeathMetadataRecord["bodyState"]>)
        ) {
          if (strict) return null;
        } else {
          clean.bodyState = m.bodyState as NonNullable<DeathMetadataRecord["bodyState"]>;
        }
      }
      if (
        typeof m.gentleReposeUntilElapsedSeconds === "number" &&
        Number.isFinite(m.gentleReposeUntilElapsedSeconds) &&
        m.gentleReposeUntilElapsedSeconds >= 0
      ) {
        clean.gentleReposeUntilElapsedSeconds = Math.floor(m.gentleReposeUntilElapsedSeconds);
      }
      if (
        typeof m.gentleReposePausedSeconds === "number" &&
        Number.isFinite(m.gentleReposePausedSeconds) &&
        m.gentleReposePausedSeconds >= 0
      ) {
        clean.gentleReposePausedSeconds = Math.floor(m.gentleReposePausedSeconds);
      }
      if (
        typeof m.deathLostHd === "number" &&
        Number.isFinite(m.deathLostHd) &&
        m.deathLostHd >= 0
      ) {
        clean.deathLostHd = Math.min(30, Math.floor(m.deathLostHd));
      }
      if (
        typeof m.deathLostCon === "number" &&
        Number.isFinite(m.deathLostCon) &&
        m.deathLostCon >= 0
      ) {
        clean.deathLostCon = Math.min(30, Math.floor(m.deathLostCon));
      }
      if (typeof m.replacedByCompanionId === "string" && m.replacedByCompanionId.trim().length > 0) {
        clean.replacedByCompanionId = m.replacedByCompanionId.trim();
      }
      if (typeof m.replacesCompanionId === "string" && m.replacesCompanionId.trim().length > 0) {
        clean.replacesCompanionId = m.replacesCompanionId.trim();
      }
      if (m.legacyValidation && typeof m.legacyValidation === "object" && !Array.isArray(m.legacyValidation)) {
        const lv = m.legacyValidation;
        if (
          typeof lv.validatedAtIso === "string" &&
          (lv.validatedBy === "owner" || lv.validatedBy === "gm")
        ) {
          clean.legacyValidation = {
            validatedAtIso: lv.validatedAtIso,
            validatedBy: lv.validatedBy,
            ...(typeof lv.validatedByUserId === "string" && lv.validatedByUserId.trim()
              ? { validatedByUserId: lv.validatedByUserId.trim() }
              : {}),
            ...(typeof lv.notePt === "string" && lv.notePt.trim()
              ? { notePt: lv.notePt.trim().slice(0, 240) }
              : {}),
          };
        } else if (strict) {
          return null;
        }
      }
      deathMetadataByCompanionId[compId] = clean;
    }
  }

  const coopResurrectionConsents: Record<string, CoopResurrectionConsentRecord> = {};
  if (
    src.coopResurrectionConsents &&
    typeof src.coopResurrectionConsents === "object" &&
    !Array.isArray(src.coopResurrectionConsents)
  ) {
    for (const [k, rawConsent] of Object.entries(src.coopResurrectionConsents)) {
      if (!rawConsent || typeof rawConsent !== "object" || Array.isArray(rawConsent)) {
        if (strict) return null;
        continue;
      }
      const c = rawConsent as Partial<CoopResurrectionConsentRecord>;
      if (
        typeof c.companionId === "string" &&
        allowedCompanionIds.has(c.companionId) &&
        typeof c.spellId === "string" &&
        VALID_RESURRECTION_SPELLS_SET.has(c.spellId as P5ResurrectionSpellId) &&
        typeof c.grantedByUserId === "string" &&
        c.grantedByUserId.trim().length > 0 &&
        typeof c.grantedAtIso === "string" &&
        typeof c.saveRevision === "number" &&
        Number.isFinite(c.saveRevision) &&
        c.saveRevision >= 1
      ) {
        coopResurrectionConsents[k] = {
          companionId: c.companionId,
          spellId: c.spellId as P5ResurrectionSpellId,
          grantedByUserId: c.grantedByUserId,
          grantedAtIso: c.grantedAtIso,
          saveRevision: Math.floor(c.saveRevision),
        };
      } else if (strict) {
        return null;
      }
    }
  }

  let coopClockReadiness: CoopClockAdvanceReadinessRecord | undefined;
  if (src.coopClockReadiness !== undefined) {
    const r = src.coopClockReadiness as Partial<CoopClockAdvanceReadinessRecord>;
    if (
      r &&
      typeof r === "object" &&
      !Array.isArray(r) &&
      (r.actionKind === "druid-ritual-24h" || r.actionKind === "temple-travel") &&
      typeof r.companionId === "string" &&
      allowedCompanionIds.has(r.companionId) &&
      Array.isArray(r.readyUserIds) &&
      typeof r.proposedAtIso === "string" &&
      typeof r.saveRevision === "number" &&
      Number.isFinite(r.saveRevision) &&
      r.saveRevision >= 1
    ) {
      coopClockReadiness = {
        actionKind: r.actionKind,
        companionId: r.companionId,
        readyUserIds: [
          ...new Set(
            r.readyUserIds.filter((uid): uid is string => typeof uid === "string" && uid.trim().length > 0),
          ),
        ],
        proposedAtIso: r.proposedAtIso,
        saveRevision: Math.floor(r.saveRevision),
      };
    } else if (strict) {
      return null;
    }
  }

  return {
    schemaVersion: STORY_COMPANION_RETURN_SCHEMA_VERSION,
    deathMetadataByCompanionId,
    coopResurrectionConsents,
    ...(coopClockReadiness ? { coopClockReadiness } : {}),
  };
}

/**
 * Grava metadados canônicos de morte (`deathAtElapsedSeconds`, `deathCause`, `bodyState`)
 * EXCLUSIVAMENTE para companheiros que transitaram de vivo → morto nesta liquidação de combate.
 * Nunca preenche silenciosamente mortos pré-existentes em saves legados (Decisão D4).
 */
export function recordFreshStoryCompanionDeaths(
  prevCompanions: readonly AnimalCompanionRecord[] | undefined,
  nextCompanions: readonly AnimalCompanionRecord[] | undefined,
  prevReturnState: StoryCompanionReturnState | undefined,
  elapsedSeconds: number,
  options?: { deathCause?: DeathCause; bodyState?: NonNullable<DeathMetadataRecord["bodyState"]> },
): StoryCompanionReturnState | undefined {
  if (!nextCompanions || nextCompanions.length === 0) return prevReturnState;
  const prevById = new Map((prevCompanions ?? []).map((c) => [c.id, c]));
  let nextState: StoryCompanionReturnState | undefined = prevReturnState;

  for (const nextComp of nextCompanions) {
    const nowDead = nextComp.status === "dead" || isCompanionOfficiallyDead(nextComp.vitals);
    if (!nowDead) continue;
    const prevComp = prevById.get(nextComp.id);
    const wasAlreadyDead =
      !prevComp || prevComp.status === "dead" || isCompanionOfficiallyDead(prevComp.vitals);
    if (wasAlreadyDead) continue;

    if (!nextState) {
      nextState = createInitialStoryCompanionReturnState();
    } else if (nextState === prevReturnState) {
      nextState = structuredClone(prevReturnState);
    }
    const existing = nextState.deathMetadataByCompanionId[nextComp.id] ?? {};
    nextState.deathMetadataByCompanionId[nextComp.id] = {
      ...existing,
      deathAtElapsedSeconds: Math.max(0, Math.floor(elapsedSeconds)),
      deathCause: options?.deathCause ?? "hp-damage",
      bodyState: options?.bodyState ?? "whole",
    };
  }

  return nextState;
}

export function projectStoryCompanionReturnStateForParty(
  returnState: StoryCompanionReturnState | undefined,
  visibleCompanionIds: ReadonlySet<string>,
): StoryCompanionReturnState | undefined {
  if (!returnState) return undefined;
  return parseStoryCompanionReturnState(returnState, visibleCompanionIds, false) ?? undefined;
}

const DEATH_CAUSE_PT: Record<DeathCause, string> = {
  "hp-damage": "Dano letal (−10 PV)",
  "death-effect": "Efeito de morte",
  disintegrate: "Desintegração",
  "turned-undead": "Transformado em morto-vivo",
  "old-age": "Velhice",
  unknown: "Não validada (save legado)",
};

const BODY_STATE_PT: Record<NonNullable<DeathMetadataRecord["bodyState"]>, string> = {
  whole: "Corpo inteiro",
  partial: "Porção do corpo",
  destroyed: "Corpo destruído",
  "left-behind": "Corpo não recuperado",
};

/**
 * Manifesto explícito de fronteira desta fatia isolada — documenta quais arquivos compartilhados
 * permaneceram intocados durante a integração paralela de veneno/Mesa e os pontos exatos de acoplamento futuro.
 */
export const STORY_COMPANION_RETURN_INTEGRATION_MANIFEST: StoryCompanionReturnIntegrationManifest = {
  status: "isolated-pure-and-ui-slice",
  sharedFilesUntouched: [
    "lib/rules/combat/engine.ts",
    "lib/rules/types.ts",
    "lib/rules/companions.ts",
    "lib/campaign/out-of-combat.ts",
    "lib/campaign/companions.ts",
    "lib/campaign/storage.ts",
    "lib/server/campaign/input.ts",
    "lib/server/campaign/rules.ts",
    "lib/server/campaign/store.ts",
    "lib/server/gm-campaign/store.ts",
    "components/campaign/PartyResourcesPanel.tsx",
  ],
  integrationPoints: [
    {
      targetFile: "lib/rules/companions.ts",
      role: "Adicionar campos de morte/penalidade em CompanionVitals e acoplar computeCompanionStatsWithDeathPenalties em computeAnimalCompanionSheet.",
      dependsOn: "Convergência da frente fix/dino-poison-fort-p0-2712.",
    },
    {
      targetFile: "lib/rules/effective-sheet.ts",
      role: "Aplicar deathLostLevels e deathLostCon no cálculo efetivo de heróis (Decisão D5).",
      dependsOn: "Convergência das frentes de magias/Mesa.",
    },
    {
      targetFile: "lib/campaign/companions.ts",
      role: "Alinhar unicidade em parseStoryCompanions ao índice SQL (WHERE status IN ('active', 'bonding')) para preservar histórico de mortos substituídos.",
      dependsOn: "Fatia P5-A1.",
    },
    {
      targetFile: "lib/campaign/out-of-combat.ts + lib/server/campaign/{input,rules,store}.ts",
      role: "Registrar comandos CAS/idempotentes (legacy-validate, cleric-resurrect, temple-service, druid-ritual-24h, sanctuary-buy-diamond) e incluir companheiros mortos em describePartyReadinessSummary.",
      dependsOn: "Fatia P5-A1 + convergência de out-of-combat/store.",
    },
    {
      targetFile: "components/campaign/PartyResourcesPanel.tsx + CampaignClient.tsx + components/coop/Journey.tsx",
      role: "Montar DeadCompanionCard e CompanionReturnModal no slot de companheiro morto em Preparar grupo.",
      dependsOn: "Fatia P5-A2.",
    },
    {
      targetFile: "lib/data/compendium/generated/{goods,spells}.json",
      role: "Publicar CANONICAL_DIAMOND_CATALOG_ITEMS e preencher materialCostCp em raise-dead/resurrection/true-resurrection para composeScroll.",
      dependsOn: "Pipeline de catálogo/economia.",
    },
  ],
};

/**
 * Validação pura de unicidade histórica de companheiros no Modo História, alinhada ao índice parcial SQL
 * `WHERE status IN ('active', 'bonding')` em `lib/db/schema/companions.ts`:
 * - Permite múltiplos registros arquivados (`dead` ou `dismissed`) por `(ownerEntityId, kind)`.
 * - Proíbe mais de 1 registro `active` ou `bonding` por `(ownerEntityId, kind)` e proíbe IDs duplicados.
 */
export function validateHistoricalStoryCompanions(
  companions: readonly AnimalCompanionRecord[] | undefined,
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!companions || companions.length === 0) return { valid: true, errors };

  const seenIds = new Set<string>();
  const activeOrBondingByOwnerKind = new Map<string, string>();

  for (const comp of companions) {
    if (seenIds.has(comp.id)) {
      errors.push(`ID de companheiro duplicado: ${comp.id}`);
      continue;
    }
    seenIds.add(comp.id);

    if (comp.status === "active" || comp.status === "bonding") {
      const pairKey = `${comp.ownerEntityId}:${comp.kind}`;
      const prev = activeOrBondingByOwnerKind.get(pairKey);
      if (prev) {
        errors.push(
          `Dono ${comp.ownerEntityId} possui múltiplos companheiros ativos/em vínculo (${prev} e ${comp.id}).`,
        );
      } else {
        activeOrBondingByOwnerKind.set(pairKey, comp.id);
      }
    }
  }

  return { valid: errors.length === 0, errors };
}

function formatElapsedSinceDeathPt(seconds: number | null): string {
  if (seconds === null) return "Tempo desde a morte não validado (save legado)";
  const safe = Math.max(0, Math.floor(seconds));
  if (safe < 60) return "há menos de 1 min";
  if (safe < 3600) return `há ${Math.floor(safe / 60)} min`;
  if (safe < 86400) {
    const h = Math.floor(safe / 3600);
    const m = Math.floor((safe % 3600) / 60);
    return m > 0 ? `há ${h}h ${m}min` : `há ${h}h`;
  }
  const d = Math.floor(safe / 86400);
  const h = Math.floor((safe % 86400) / 3600);
  return h > 0 ? `há ${d}d ${h}h` : `há ${d}d`;
}

/**
 * Avalia todas as 3 rotas legais de retorno de um companheiro morto no Modo História Solo/Co-op:
 * 1) Ressurreição via Clérigo do grupo (`raise-dead` 5º / `resurrection` 7º / `true-resurrection` 9º)
 * 2) Serviço narrativo de Templo elegível em Valdória (D2)
 * 3) Ritual de 24h do Druida para vincular um NOVO companheiro (D3)
 * Respeita integralmente D1 (diamantes físicos), D4 (sem atribuição silenciosa em mortos legados) e D5 (perdas mecânicas).
 */
export function evaluateStoryDeadCompanionReturn(input: {
  save: CampaignSaveV1;
  returnState: StoryCompanionReturnState;
  companionId: string;
  coop?: StoryCompanionReturnCoopOptions;
}): StoryDeadCompanionEvaluation {
  const companion = (input.save.companions ?? []).find((c) => c.id === input.companionId);
  if (!companion) {
    throw new Error(`Companheiro "${input.companionId}" não encontrado no save.`);
  }
  const ownerHero = input.save.party.find((h) => h.id === companion.ownerEntityId);
  if (!ownerHero) {
    throw new Error(`Dono do companheiro "${companion.ownerEntityId}" não está no grupo.`);
  }

  const clock = input.save.journeyClock ?? createInitialJourneyClock();
  const metadata = input.returnState.deathMetadataByCompanionId[companion.id] ?? null;
  const isDead = companion.status === "dead" || isCompanionOfficiallyDead(companion.vitals);
  const legacyAssessment = assessDeathMetadata(isDead, metadata);

  const otherActive = (input.save.companions ?? []).find(
    (c) =>
      c.ownerEntityId === ownerHero.id &&
      c.kind === companion.kind &&
      c.id !== companion.id &&
      (c.status === "active" || c.status === "bonding"),
  );
  const ownerHasOtherActiveCompanion = Boolean(otherActive);

  const alreadyReplacedById = metadata?.replacedByCompanionId;
  const alreadyReplacedBy = alreadyReplacedById
    ? (input.save.companions ?? []).find((c) => c.id === alreadyReplacedById)
    : undefined;

  const outOfCombatAllowed =
    canPreparePartyOutOfCombat(input.save) && !input.save.activeCamp && !input.save.dynamicCamp;

  const donorBuilds = getAuthorizedPayerBuilds(input.save, ownerHero.id, input.coop);

  // 1) Avaliar todos os Clérigos (ou potenciais conjuradores divinos) do grupo
  const clericCandidates: StoryDeadCompanionClericCandidate[] = [];
  for (const member of input.save.party) {
    const cap = inspectClericResurrectionCapability(
      member,
      input.save.partyVitals?.[member.id],
      "raise-dead",
    );
    if (!cap.hasClericClassAccess) continue;

    const consentFor = (spellId: P5ResurrectionSpellId): boolean => {
      if (!input.coop) return true;
      const consentKey = `${companion.id}:${spellId}`;
      const consent = input.returnState.coopResurrectionConsents[consentKey];
      const companionOwnerUser = companion.ownerUserId || ownerHero.ownerId;
      return Boolean(
        consent &&
          consent.grantedByUserId === companionOwnerUser &&
          consent.saveRevision === input.save.revision,
      );
    };

    const evalSpell = (spellId: P5ResurrectionSpellId) =>
      evaluateClericResurrection({
        spellId,
        casterBuild: member,
        casterVitals: input.save.partyVitals?.[member.id],
        componentDonorBuilds: donorBuilds,
        targetKind: "animal-companion",
        targetCompanion: companion,
        targetOwnerBuild: ownerHero,
        targetDeathMetadata: metadata,
        ownerHasOtherActiveCompanion,
        currentElapsedSeconds: clock.elapsedSeconds,
        outOfCombatAllowed,
        strictScrollMaterialIntegrity: true,
        ...(input.coop
          ? {
              coopContext: {
                actingUserId: input.coop.actingUserId,
                ownerConsentGranted: consentFor(spellId),
              },
            }
          : {}),
      });

    const raiseDead = evalSpell("raise-dead");
    const resurrection = evalSpell("resurrection");
    const trueResurrection =
      cap.clericCasterLevel >= 17 ? evalSpell("true-resurrection") : undefined;

    clericCandidates.push({
      casterHeroId: member.id,
      casterHeroName: member.name,
      clericCasterLevel: cap.clericCasterLevel,
      raiseDead,
      resurrection,
      ...(trueResurrection ? { trueResurrection } : {}),
    });
  }

  // 2) Avaliar Serviço Narrativo de Templo (D2)
  const temple = evaluateStoryTempleService({
    save: input.save,
    returnState: input.returnState,
    companion,
    ownerHero,
    ownerHasOtherActiveCompanion,
    coop: input.coop,
  });

  // 3) Avaliar Ritual de 24h do Druida (D3)
  const druidRitual = evaluateDruidReplacementRitual({
    save: input.save,
    returnState: input.returnState,
    companion,
    ownerHero,
    coop: input.coop,
  });

  const anyClericEligible = clericCandidates.some(
    (c) =>
      c.raiseDead.eligible ||
      c.resurrection.eligible ||
      Boolean(c.trueResurrection?.eligible),
  );
  const anyRouteCurrentlyEligible =
    anyClericEligible || temple.eligible || druidRitual.eligible;

  const elapsedSinceDeathSeconds =
    typeof metadata?.deathAtElapsedSeconds === "number" &&
    Number.isFinite(metadata.deathAtElapsedSeconds)
      ? Math.max(0, clock.elapsedSeconds - Math.floor(metadata.deathAtElapsedSeconds))
      : null;

  const primaryCtaLabelPt = legacyAssessment.requiresExplicitValidation
    ? "Validar morte e ver opções"
    : anyRouteCurrentlyEligible
      ? "Opções de retorno"
      : "Ver motivo de bloqueio";

  const cardStatusSummaryPt = alreadyReplacedBy
    ? `Substituído por ${alreadyReplacedBy.name} (arquivado como morto)`
    : legacyAssessment.requiresExplicitValidation
      ? "Morte legada · requer confirmação explícita de causa, corpo e relógio para ressurreição/templo"
      : anyRouteCurrentlyEligible
        ? [
            anyClericEligible ? "Clérigo disponível" : null,
            temple.eligible ? "Templo elegível" : null,
            druidRitual.eligible ? "Ritual de 24h do Druida disponível" : null,
          ]
            .filter(Boolean)
            .join(" · ")
        : "Todas as rotas bloqueadas no momento — abra para ver requisitos exatos";

  return {
    companion,
    ownerHeroId: ownerHero.id,
    ownerHeroName: ownerHero.name,
    deathMetadata: metadata ? structuredClone(metadata) : null,
    legacyAssessment,
    elapsedSinceDeathSeconds,
    elapsedSinceDeathLabelPt: formatElapsedSinceDeathPt(elapsedSinceDeathSeconds),
    bodyStateLabelPt: metadata?.bodyState
      ? BODY_STATE_PT[metadata.bodyState]
      : "Não validado (save legado)",
    deathCauseLabelPt: metadata?.deathCause
      ? DEATH_CAUSE_PT[metadata.deathCause]
      : DEATH_CAUSE_PT.unknown,
    ...(alreadyReplacedById ? { alreadyReplacedByCompanionId: alreadyReplacedById } : {}),
    ...(alreadyReplacedBy ? { alreadyReplacedByName: alreadyReplacedBy.name } : {}),
    restDoesNotResurrectNoticePt: "Descanso não ressuscita companheiros mortos.",
    clericCandidates,
    temple,
    druidRitual,
    anyRouteCurrentlyEligible,
    primaryCtaLabelPt,
    cardStatusSummaryPt,
  };
}

/**
 * Registra validação explícita de metadados de morte legada (Decisão D4).
 * Jamais executada silenciosamente; exige `explicitUserConfirmed: true` e ownership válido em Co-op.
 */
export function applyStoryLegacyDeathValidation(input: {
  save: CampaignSaveV1;
  returnState: StoryCompanionReturnState;
  companionId: string;
  validation: Omit<LegacyDeathValidationInput, "currentElapsedSeconds">;
  ledgerKey: string;
  coop?: StoryCompanionReturnCoopOptions;
  timestamp?: string;
}): StoryCompanionReturnExecutionResult {
  const existingKeys = input.save.journeyResources?.settledKeys ?? [];
  if (existingKeys.includes(input.ledgerKey)) {
    return {
      save: input.save,
      returnState: input.returnState,
      summaryPt: "Validação de morte legada já confirmada anteriormente (idempotente).",
      ledgerKey: input.ledgerKey,
      replayed: true,
    };
  }

  const companion = (input.save.companions ?? []).find((c) => c.id === input.companionId);
  if (!companion) throw new Error("Companheiro não encontrado no save.");
  if (companion.status !== "dead" && !isCompanionOfficiallyDead(companion.vitals)) {
    throw new Error("A validação de morte legada só se aplica a companheiros mortos.");
  }

  if (input.coop) {
    const ownerHero = input.save.party.find((h) => h.id === companion.ownerEntityId);
    const ownerUserId = companion.ownerUserId || ownerHero?.ownerId;
    if (
      input.validation.validatedBy !== "gm" &&
      ownerUserId &&
      ownerUserId !== input.coop.actingUserId
    ) {
      throw new Error(
        "Apenas o dono do companheiro (ou o Mestre) pode validar metadados de uma morte legada.",
      );
    }
  }

  const clock = input.save.journeyClock ?? createInitialJourneyClock();
  const ts = input.timestamp ?? new Date().toISOString();
  const validated = validateLegacyDeathMetadata(
    input.returnState.deathMetadataByCompanionId[companion.id],
    {
      ...input.validation,
      currentElapsedSeconds: clock.elapsedSeconds,
      nowIso: ts,
    },
  );
  if (!validated.ok) {
    throw new Error(validated.errorPt);
  }

  const nextReturnState = structuredClone(input.returnState);
  nextReturnState.deathMetadataByCompanionId[companion.id] = validated.metadata;

  const baseResources = input.save.journeyResources ?? createInitialJourneyResources();
  const nextResources = appendLedgerEntry(baseResources, {
    key: input.ledgerKey,
    atSeconds: clock.elapsedSeconds,
    kind: "out-of-combat",
    summaryPt: `${companion.name}: ${validated.summaryPt}`,
  });

  return {
    save: {
      ...input.save,
      journeyResourcesVersion: input.save.journeyResourcesVersion ?? JOURNEY_RESOURCES_VERSION,
      journeyClock: clock,
      journeyResources: nextResources,
      companionReturnState: nextReturnState,
      revision: input.save.revision + 1,
      updatedAt: ts,
    },
    returnState: nextReturnState,
    summaryPt: `${companion.name}: ${validated.summaryPt}`,
    ledgerKey: input.ledgerKey,
    replayed: false,
  };
}

/**
 * Registra consentimento explícito do dono do companheiro em Co-op para ressurreição por outro jogador.
 */
export function grantCoopCompanionResurrectionConsent(input: {
  save: CampaignSaveV1;
  returnState: StoryCompanionReturnState;
  companionId: string;
  spellId: P5ResurrectionSpellId;
  grantingUserId: string;
  /** Revisão do save que receberá este consentimento (em Co-op server: `save.revision + 1`). */
  targetRevision?: number;
  timestamp?: string;
}): StoryCompanionReturnState {
  const companion = (input.save.companions ?? []).find((c) => c.id === input.companionId);
  if (!companion) throw new Error("Companheiro não encontrado.");
  const ownerHero = input.save.party.find((h) => h.id === companion.ownerEntityId);
  const ownerUserId = companion.ownerUserId || ownerHero?.ownerId;
  if (ownerUserId && ownerUserId !== input.grantingUserId) {
    throw new Error("Apenas o dono do companheiro pode conceder consentimento para ressurreição.");
  }

  const next = structuredClone(input.returnState);
  next.coopResurrectionConsents[`${companion.id}:${input.spellId}`] = {
    companionId: companion.id,
    spellId: input.spellId,
    grantedByUserId: input.grantingUserId,
    grantedAtIso: input.timestamp ?? new Date().toISOString(),
    saveRevision: input.targetRevision ?? input.save.revision,
  };
  return next;
}

/**
 * Registra prontidão de um jogador online para avanços longos de relógio (ritual 24h ou viagem ao templo).
 */
export function markCoopClockAdvanceReady(input: {
  save: CampaignSaveV1;
  returnState: StoryCompanionReturnState;
  actionKind: "druid-ritual-24h" | "temple-travel";
  companionId: string;
  userId: string;
  /** Revisão do save que receberá este registro (em Co-op server: `save.revision + 1`). */
  targetRevision?: number;
  timestamp?: string;
}): StoryCompanionReturnState {
  const next = structuredClone(input.returnState);
  const prev = next.coopClockReadiness;
  const sameScope =
    prev &&
    prev.actionKind === input.actionKind &&
    prev.companionId === input.companionId &&
    prev.saveRevision === input.save.revision;
  const readyUserIds = Array.from(
    new Set([...(sameScope ? prev.readyUserIds : []), input.userId]),
  );
  next.coopClockReadiness = {
    actionKind: input.actionKind,
    companionId: input.companionId,
    readyUserIds,
    proposedAtIso: sameScope ? prev.proposedAtIso : (input.timestamp ?? new Date().toISOString()),
    saveRevision: input.targetRevision ?? input.save.revision,
  };
  return next;
}

/**
 * Executor puro e idempotente do Pilar 1: Clérigo do grupo conjura *Reviver os Mortos* (5º),
 * *Ressurreição* (7º) ou *Ressurreição Verdadeira* (9º) sobre companheiro animal morto.
 * - Consome slot exato (`spentPreparedEntryIds`) + diamantes físicos/água benta (D1), ou pergaminho divino.
 * - Avança o `journeyClock` (+60s / +600s), ticando buffs existentes sem resetar nenhum outro slot ou PV.
 * - Aplica penalidade permanente SRD (`deathLostHd` / `deathLostCon`, D5) e PV imediato (`= DV` em 5º; cheio em 7º/9º).
 */
export function executeStoryClericCompanionResurrection(input: {
  save: CampaignSaveV1;
  returnState: StoryCompanionReturnState;
  companionId: string;
  casterHeroId: string;
  spellId: P5ResurrectionSpellId;
  selectedSource?:
    | { kind: "prepared"; preparedEntryId: string }
    | { kind: "scroll"; instanceId: string; ownerHeroId: string };
  ledgerKey: string;
  coop?: StoryCompanionReturnCoopOptions;
  timestamp?: string;
}): StoryCompanionReturnExecutionResult {
  const existingKeys = input.save.journeyResources?.settledKeys ?? [];
  if (existingKeys.includes(input.ledgerKey)) {
    return {
      save: input.save,
      returnState: input.returnState,
      summaryPt: "Conjuração de ressurreição já liquidada anteriormente (idempotente).",
      ledgerKey: input.ledgerKey,
      replayed: true,
    };
  }

  const companion = (input.save.companions ?? []).find((c) => c.id === input.companionId);
  if (!companion) throw new Error("Companheiro não encontrado no save.");
  const ownerHero = input.save.party.find((h) => h.id === companion.ownerEntityId);
  if (!ownerHero) throw new Error("Dono do companheiro não encontrado no grupo.");
  const casterHero = input.save.party.find((h) => h.id === input.casterHeroId);
  if (!casterHero) throw new Error("Clérigo conjurador não encontrado no grupo.");

  const clock = input.save.journeyClock ?? createInitialJourneyClock();
  const metadata = input.returnState.deathMetadataByCompanionId[companion.id] ?? null;
  const ownerHasOtherActiveCompanion = (input.save.companions ?? []).some(
    (c) =>
      c.ownerEntityId === ownerHero.id &&
      c.kind === companion.kind &&
      c.id !== companion.id &&
      (c.status === "active" || c.status === "bonding"),
  );

  const consentKey = `${companion.id}:${input.spellId}`;
  const consent = input.returnState.coopResurrectionConsents[consentKey];
  const companionOwnerUser = companion.ownerUserId || ownerHero.ownerId;
  const ownerConsentGranted = Boolean(
    !input.coop ||
      (consent &&
        consent.grantedByUserId === companionOwnerUser &&
        consent.saveRevision === input.save.revision),
  );

  const donorBuilds = getAuthorizedPayerBuilds(input.save, ownerHero.id, input.coop);
  const plan = planClericResurrection({
    spellId: input.spellId,
    casterBuild: casterHero,
    casterVitals: input.save.partyVitals?.[casterHero.id],
    componentDonorBuilds: donorBuilds,
    targetKind: "animal-companion",
    targetCompanion: companion,
    targetOwnerBuild: ownerHero,
    targetDeathMetadata: metadata,
    ownerHasOtherActiveCompanion,
    currentElapsedSeconds: clock.elapsedSeconds,
    outOfCombatAllowed:
      canPreparePartyOutOfCombat(input.save) && !input.save.activeCamp && !input.save.dynamicCamp,
    strictScrollMaterialIntegrity: true,
    ...(input.selectedSource ? { selectedSource: input.selectedSource } : {}),
    ...(input.coop
      ? {
          coopContext: {
            actingUserId: input.coop.actingUserId,
            ownerConsentGranted,
          },
        }
      : {}),
  });

  const ts = input.timestamp ?? new Date().toISOString();

  // 1) Avança o relógio pelo tempo exato de conjuração (+60s ou +600s), ticando buffs existentes
  const saveAfterTime = advanceJourneyGameTime(
    {
      ...input.save,
      journeyResourcesVersion: input.save.journeyResourcesVersion ?? JOURNEY_RESOURCES_VERSION,
      journeyClock: clock,
      journeyResources: input.save.journeyResources ?? createInitialJourneyResources(),
    },
    plan.castingTimeSeconds,
    ts,
    {
      ledgerKey: input.ledgerKey,
      ledgerKind: "out-of-combat",
      summaryPt: plan.summaryPt,
    },
  );

  // Revalida consciência do conjurador após o tempo de conjuração
  if (!canHeroActConsciously(casterHero, saveAfterTime.partyVitals?.[casterHero.id])) {
    throw new Error(
      `${casterHero.name} perdeu a consciência durante a conjuração (${plan.spec.castingTimeLabelPt}).`,
    );
  }

  // 2) Consome componentes materiais físicos (diamantes/água benta ou pergaminho) das cópias autorizadas
  const nextParty = saveAfterTime.party.map((member) =>
    applyMaterialConsumptionToBuild(member, plan.materialConsumptions),
  );

  // 3) Se conjurado por slot preparado, debita exatamente `preparedEntryId` sem tocar nenhum outro slot/PV
  const nextVitalsMap: Record<string, HeroVitals> = saveAfterTime.partyVitals
    ? structuredClone(saveAfterTime.partyVitals)
    : {};
  let nextResources = saveAfterTime.journeyResources
    ? structuredClone(saveAfterTime.journeyResources)
    : createInitialJourneyResources();

  if (plan.source.kind === "prepared") {
    const prevCasterVitals =
      nextVitalsMap[casterHero.id] ?? initialHeroVitals(casterHero, ts);
    const spent = new Set(prevCasterVitals.spentPreparedEntryIds ?? []);
    spent.add(plan.source.preparedEntryId);
    nextVitalsMap[casterHero.id] = {
      ...structuredClone(prevCasterVitals),
      spentPreparedEntryIds: [...spent],
      updatedAt: ts,
    };

    const nextClockSeconds = saveAfterTime.journeyClock?.elapsedSeconds ?? clock.elapsedSeconds;
    const cutoff = Math.max(0, nextClockSeconds - RECENT_CASTING_WINDOW_SECONDS * 2);
    nextResources = {
      ...nextResources,
      prepByHero: clearAuthoritativePrepWindows(nextResources.prepByHero, {
        heroId: casterHero.id,
        tradition: "divine",
      }),
      recentCasts: [
        ...nextResources.recentCasts.filter((c) => c.castAtSeconds >= cutoff),
        {
          heroId: casterHero.id,
          castAtSeconds: nextClockSeconds,
          circle: plan.source.circle,
          progressionId: plan.source.progressionId,
          entryId: plan.source.preparedEntryId,
          spellId: plan.spellId,
        },
      ],
    };
  }

  // 4) Restaura o companheiro com PV imediato SRD e penalidades permanentes D5
  const revivedCompanion: AnimalCompanionRecord = {
    ...structuredClone(companion),
    status: "active",
    vitals: {
      currentHp: plan.nextCompanionHp,
      maxHp: plan.nextCompanionMaxHp,
      nonlethalDamage: 0,
      conditions: companion.vitals.conditions.filter(
        (c) =>
          c !== "dead" &&
          c !== "dying" &&
          c !== "unconscious" &&
          c !== "stable" &&
          c !== "disabled" &&
          c !== "helpless",
      ),
      ...(companion.vitals.abilityDamage
        ? { abilityDamage: { ...companion.vitals.abilityDamage } }
        : {}),
      updatedAt: ts,
    },
    revision: companion.revision + 1,
    updatedAt: ts,
  };

  const nextCompanions = (saveAfterTime.companions ?? []).map((c) =>
    c.id === companion.id ? revivedCompanion : structuredClone(c),
  );

  const nextReturnState = structuredClone(input.returnState);
  nextReturnState.deathMetadataByCompanionId[companion.id] = {
    deathLostHd: plan.nextDeathLostHd,
    deathLostCon: plan.nextDeathLostCon,
  };
  delete nextReturnState.coopResurrectionConsents[consentKey];

  return {
    save: {
      ...saveAfterTime,
      party: nextParty,
      partyVitals: nextVitalsMap,
      companions: nextCompanions,
      companionReturnState: nextReturnState,
      journeyResources: nextResources,
      revision: saveAfterTime.revision + 1,
      updatedAt: ts,
    },
    returnState: nextReturnState,
    summaryPt: plan.summaryPt,
    ledgerKey: input.ledgerKey,
    replayed: false,
    revivedCompanion,
  };
}

/**
 * Executor puro e idempotente do Pilar 3: Serviço Narrativo de Templo (D2).
 * Suporta `raise-dead` (CL 9 · 5.450 PO ou 450 PO + diamantes físicos) e `gentle-repose` (CL 3 · 60 PO).
 */
export function executeStoryTempleCompanionService(input: {
  save: CampaignSaveV1;
  returnState: StoryCompanionReturnState;
  companionId: string;
  serviceKind: "raise-dead" | "gentle-repose";
  paymentMode: "gold-only" | "own-diamonds-plus-fee";
  ledgerKey: string;
  coop?: StoryCompanionReturnCoopOptions;
  timestamp?: string;
}): StoryCompanionReturnExecutionResult {
  const existingKeys = input.save.journeyResources?.settledKeys ?? [];
  if (existingKeys.includes(input.ledgerKey)) {
    return {
      save: input.save,
      returnState: input.returnState,
      summaryPt: "Serviço de templo já liquidado anteriormente (idempotente).",
      ledgerKey: input.ledgerKey,
      replayed: true,
    };
  }

  const companion = (input.save.companions ?? []).find((c) => c.id === input.companionId);
  if (!companion) throw new Error("Companheiro não encontrado no save.");
  const ownerHero = input.save.party.find((h) => h.id === companion.ownerEntityId);
  if (!ownerHero) throw new Error("Dono do companheiro não encontrado no grupo.");

  const ownerHasOtherActiveCompanion = (input.save.companions ?? []).some(
    (c) =>
      c.ownerEntityId === ownerHero.id &&
      c.kind === companion.kind &&
      c.id !== companion.id &&
      (c.status === "active" || c.status === "bonding"),
  );

  const evalTemple = evaluateStoryTempleService({
    save: input.save,
    returnState: input.returnState,
    companion,
    ownerHero,
    ownerHasOtherActiveCompanion,
    coop: input.coop,
  });

  const chosen = evalTemple.services.find((s) => s.serviceKind === input.serviceKind);
  if (!chosen || !chosen.eligible) {
    throw new Error(
      chosen?.blocks[0]?.messagePt ??
        evalTemple.blocks[0]?.messagePt ??
        "Serviço de templo indisponível neste momento.",
    );
  }

  const ts = input.timestamp ?? new Date().toISOString();
  const payers = getAuthorizedPayerBuilds(input.save, ownerHero.id, input.coop);
  const allowedPayerIds = new Set(payers.map((h) => h.id));
  let nextParty: CharacterBuild[];
  let paymentDescPt: string;

  if (input.serviceKind === "raise-dead" && input.paymentMode === "own-diamonds-plus-fee") {
    if (!chosen.canPayWithOwnDiamonds) {
      throw new Error(
        "Diamantes físicos ou ouro para honorário insuficientes para pagar com diamantes próprios.",
      );
    }
    const partyAfterDiamonds = input.save.party.map((member) =>
      applyMaterialConsumptionToBuild(member, chosen.ownDiamondConsumptions),
    );
    nextParty = debitGoldCpFromPartyCopies(
      partyAfterDiamonds,
      ownerHero.id,
      allowedPayerIds,
      chosen.serviceFeeCp,
    );
    paymentDescPt = `${Math.floor(chosen.serviceFeeCp / 100)} PO de honorário + 5.000 PO em diamantes físicos`;
  } else {
    if (!chosen.canPayAllInGold) {
      throw new Error(
        `Ouro insuficiente nas cópias autorizadas para pagar ${Math.floor(chosen.totalGoldOnlyCostCp / 100).toLocaleString("pt-BR")} PO.`,
      );
    }
    nextParty = debitGoldCpFromPartyCopies(
      input.save.party,
      ownerHero.id,
      allowedPayerIds,
      chosen.totalGoldOnlyCostCp,
    );
    paymentDescPt = `${Math.floor(chosen.totalGoldOnlyCostCp / 100).toLocaleString("pt-BR")} PO`;
  }

  if (input.serviceKind === "gentle-repose") {
    const pauseDays = chosen.npcCasterLevel;
    const summaryPt = `${chosen.npcNamePt} (${chosen.sanctuaryNamePt}) lançou Repouso Tranquilo em ${companion.name} por ${paymentDescPt}, pausando a decomposição por ${pauseDays} dias.`;
    const saveAfterTime = advanceJourneyGameTime(
      {
        ...input.save,
        journeyResourcesVersion: input.save.journeyResourcesVersion ?? JOURNEY_RESOURCES_VERSION,
        journeyResources: input.save.journeyResources ?? createInitialJourneyResources(),
        party: nextParty,
      },
      chosen.totalClockDeltaSeconds,
      ts,
      {
        ledgerKey: input.ledgerKey,
        ledgerKind: "travel",
        summaryPt,
      },
    );
    const nowClock = saveAfterTime.journeyClock?.elapsedSeconds ?? 0;
    const nextReturnState = structuredClone(input.returnState);
    const prevMeta = nextReturnState.deathMetadataByCompanionId[companion.id] ?? {};
    nextReturnState.deathMetadataByCompanionId[companion.id] = {
      ...prevMeta,
      gentleReposeUntilElapsedSeconds: Math.max(
        prevMeta.gentleReposeUntilElapsedSeconds ?? 0,
        nowClock + pauseDays * 24 * 3600,
      ),
    };
    delete nextReturnState.coopClockReadiness;

    return {
      save: {
        ...saveAfterTime,
        companionReturnState: nextReturnState,
        revision: saveAfterTime.revision + 1,
        updatedAt: ts,
      },
      returnState: nextReturnState,
      summaryPt,
      ledgerKey: input.ledgerKey,
      replayed: false,
    };
  }

  // Serviço de Reviver os Mortos (5º · CL 9)
  const penalty = chosen.penaltyPreview;
  if (!penalty || !penalty.survivable) {
    throw new Error("Penalidade de ressurreição inviável para este companheiro.");
  }

  const summaryPt = `${chosen.npcNamePt} (${chosen.sanctuaryNamePt}) executou Reviver os Mortos em ${companion.name} por ${paymentDescPt} (viagem + conjuração: +${Math.ceil(chosen.totalClockDeltaSeconds / 3600)}h). ${penalty.summaryPt}`;

  const saveAfterTime = advanceJourneyGameTime(
    {
      ...input.save,
      journeyResourcesVersion: input.save.journeyResourcesVersion ?? JOURNEY_RESOURCES_VERSION,
      journeyResources: input.save.journeyResources ?? createInitialJourneyResources(),
      party: nextParty,
    },
    chosen.totalClockDeltaSeconds,
    ts,
    {
      ledgerKey: input.ledgerKey,
      ledgerKind: "travel",
      summaryPt,
    },
  );

  const revivedCompanion: AnimalCompanionRecord = {
    ...structuredClone(companion),
    status: "active",
    vitals: {
      currentHp: penalty.hpOnReturn,
      maxHp: penalty.nextMaxHp,
      nonlethalDamage: 0,
      conditions: companion.vitals.conditions.filter(
        (c) =>
          c !== "dead" &&
          c !== "dying" &&
          c !== "unconscious" &&
          c !== "stable" &&
          c !== "disabled" &&
          c !== "helpless",
      ),
      ...(companion.vitals.abilityDamage
        ? { abilityDamage: { ...companion.vitals.abilityDamage } }
        : {}),
      updatedAt: ts,
    },
    revision: companion.revision + 1,
    updatedAt: ts,
  };

  const nextCompanions = (saveAfterTime.companions ?? []).map((c) =>
    c.id === companion.id ? revivedCompanion : structuredClone(c),
  );

  const nextReturnState = structuredClone(input.returnState);
  nextReturnState.deathMetadataByCompanionId[companion.id] = {
    deathLostHd: penalty.nextDeathLostHd,
    deathLostCon: penalty.nextDeathLostCon,
  };
  delete nextReturnState.coopClockReadiness;

  return {
    save: {
      ...saveAfterTime,
      companions: nextCompanions,
      companionReturnState: nextReturnState,
      revision: saveAfterTime.revision + 1,
      updatedAt: ts,
    },
    returnState: nextReturnState,
    summaryPt,
    ledgerKey: input.ledgerKey,
    replayed: false,
    revivedCompanion,
  };
}

/**
 * Constrói os `Combatant`s de companheiros ativos para a próxima luta já refletindo
 * as penalidades permanentes `deathLostHd` / `deathLostCon` (Decisão D5) e excluindo
 * companheiros arquivados como mortos.
 */
export function buildNextFightCompanionCombatantsWithPenalties(input: {
  save: CampaignSaveV1;
  returnState: StoryCompanionReturnState;
  partyCombatants: readonly Combatant[];
  map: ArenaMap;
}): { companions: Combatant[]; warnings: string[] } {
  const built = buildCompanionCombatantsForParty({
    partyCombatants: input.partyCombatants,
    ownerBuilds: input.save.party,
    companions: input.save.companions ?? [],
    map: input.map,
  });

  const ownerById = new Map(input.save.party.map((h) => [h.id, h]));
  const compById = new Map((input.save.companions ?? []).map((c) => [c.id, c]));

  const penalized = built.companions.map((unit) => {
    const compId = unit.companionMeta?.companionId;
    if (!compId) return unit;
    const record = compById.get(compId);
    const owner = record ? ownerById.get(record.ownerEntityId) : undefined;
    const meta = input.returnState.deathMetadataByCompanionId[compId];
    if (!record || !owner || !meta) return unit;
    if ((meta.deathLostHd ?? 0) <= 0 && (meta.deathLostCon ?? 0) <= 0) return unit;

    const currentPenalty = evaluateCompanionResurrectionPenalty({
      ownerBuild: owner,
      companion: record,
      deathMetadata: meta,
      spellId: "true-resurrection", // sem impor nova perda; apenas aplica o acumulado existente!
    });
    // Preserva os PV atuais reais (ex.: 5 PV após Reviver os Mortos se o jogador não curou)
    const applied = applyCompanionDeathPenaltiesToCombatant(unit, currentPenalty);
    applied.hp = Math.min(applied.maxHp, record.vitals.currentHp);
    // Garante compatibilidade com `computeAnimalCompanionSheet` para futuros diagnósticos
    void computeAnimalCompanionSheet;
    return applied;
  });

  return { companions: penalized, warnings: built.warnings };
}
