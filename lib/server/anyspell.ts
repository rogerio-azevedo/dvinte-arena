import { findCompendiumEntry } from "@/lib/data/compendium/query";
import type { SpellEntry } from "@/lib/data/compendium/schema";
import { summarizeBuild } from "@/lib/game/build-character";
import {
  ANYSPELL_RULE_SPECS,
  anyspellDomainEntryId,
  anyspellSpecForCircle,
  findPreparedAnyspellDomainSlotKey,
  inspectCharacterArcaneWrittenSources,
  isAnyspellArcaneSpellExecutable,
  listArcaneLevelsForSpell,
  validateAnyspellPreparation,
  type AnyspellValidationErrorCode,
} from "@/lib/rules/anyspell";
import { spellEntryToSubstitutionInfo } from "@/lib/server/gm-campaign/artifact-spell-resolver";
import type {
  AnyspellPreparationMeta,
  AnyspellSourceKind,
  ArcaneSpellListId,
  CharacterBuild,
  CharacterGrimoire,
  GrimoireSpellSnapshot,
} from "@/lib/rules/types";

export interface PrepareAnyspellCommandInput {
  domainSlotCircle: 3 | 6;
  spellId: string;
  entryId?: string;
  progressionId?: string;
  arcaneListId?: string;
  sourceKind: AnyspellSourceKind;
  sourceInstanceId?: string;
  gmAuditNote?: string;
  idempotencyKey?: string;
}

export type PrepareAnyspellBuildResult =
  | {
      ok: true;
      build: CharacterBuild;
      preparation: AnyspellPreparationMeta;
      executable: boolean;
      expectedDc: number;
      replayed?: boolean;
    }
  | {
      ok: false;
      code?: AnyspellValidationErrorCode;
      error: string;
      status: number;
    };

function snapshotFromSpellEntry(spell: SpellEntry, circle: number): GrimoireSpellSnapshot {
  return {
    id: spell.id,
    namePt: spell.namePt,
    nameEn: spell.nameEn,
    school: spell.school,
    circle,
    support: spell.support,
    summaryPt: spell.summaryPt,
    castingTimePt: spell.castingTimePt,
    rangeTextPt: spell.range.textPt,
    saveTextPt: spell.savingThrow.textPt,
    srTextPt: spell.spellResistance.textPt,
  };
}

/**
 * Resolve o preparo arcano de 15 minutos do Anyspell / Anyspell Maior contra o compêndio real
 * no servidor, substituindo atomicamente a entrada do slot de domínio em `build.grimoire.anyspellPreparations`
 * sem aprender a magia permanentemente, sem criar slot extra e sem consumir pergaminho/grimório.
 */
export function prepareAnyspellOnBuild(
  current: CharacterBuild,
  input: PrepareAnyspellCommandInput,
  options: {
    allowGmGrantedSource?: boolean;
    inCombat?: boolean;
    spentPreparedEntryIds?: readonly string[];
    existingPreparations?: Readonly<Record<string, AnyspellPreparationMeta>>;
    restEpoch?: number;
    nowIso?: string;
  } = {},
): PrepareAnyspellBuildResult {
  const nowIso = options.nowIso ?? new Date().toISOString();

  // Idempotência: se a mesma idempotencyKey já produziu um preparo neste slot, retorna de forma idempotente
  if (input.idempotencyKey) {
    const allExisting = {
      ...(current.grimoire?.anyspellPreparations ?? {}),
      ...(options.existingPreparations ?? {}),
    };
    const replay = Object.values(allExisting).find(
      (prep) =>
        prep.idempotencyKey === input.idempotencyKey &&
        prep.domainSlotCircle === input.domainSlotCircle &&
        prep.arcaneSpellId === input.spellId,
    );
    if (replay) {
      const summary = summarizeBuild(current);
      const wisMod = Math.floor((summary.scores.wis - 10) / 2);
      return {
        ok: true,
        build: current,
        preparation: replay,
        executable: !replay.requiresManualAdjudication,
        expectedDc: 10 + replay.arcaneCircle + wisMod,
        replayed: true,
      };
    }
  }

  const spellEntry = findCompendiumEntry(input.spellId, "spell") as SpellEntry | null;
  const targetSpell = spellEntry ? spellEntryToSubstitutionInfo(spellEntry) : null;
  const summary = summarizeBuild(current);

  const validation = validateAnyspellPreparation({
    build: current,
    wisdomScore: summary.scores.wis,
    entryId: input.entryId,
    progressionId: input.progressionId,
    domainSlotCircle: input.domainSlotCircle,
    targetSpell,
    arcaneListId: input.arcaneListId,
    sourceKind: input.sourceKind,
    sourceInstanceId: input.sourceInstanceId,
    gmAuditNote: input.gmAuditNote,
    allowGmGrantedSource: options.allowGmGrantedSource,
    inCombat: options.inCombat,
    spentPreparedEntryIds: options.spentPreparedEntryIds,
    existingPreparations: options.existingPreparations,
    restEpoch: options.restEpoch,
    idempotencyKey: input.idempotencyKey,
    nowIso,
  });

  if (!validation.ok) {
    return validation;
  }

  const nextAnyspellPreps: Record<string, AnyspellPreparationMeta> = {
    ...(current.grimoire?.anyspellPreparations ?? {}),
    [validation.preparation.entryId]: validation.preparation,
  };

  const nextGrimoire: CharacterGrimoire = {
    spellbook: [...(current.grimoire?.spellbook ?? [])],
    knownSpells: [...(current.grimoire?.knownSpells ?? [])],
    preparedSpells: Object.fromEntries(
      Object.entries(current.grimoire?.preparedSpells ?? {}).map(([k, v]) => [k, [...v]]),
    ),
    ...(current.grimoire?.preparedMetamagic ? {preparedMetamagic:structuredClone(current.grimoire.preparedMetamagic)} : {}),
    ...(current.grimoire?.domainPreparedMetamagic ? {domainPreparedMetamagic:structuredClone(current.grimoire.domainPreparedMetamagic)} : {}),
    ...(current.grimoire?.domainPreparedSpells
      ? { domainPreparedSpells: { ...current.grimoire.domainPreparedSpells } }
      : {}),
    anyspellPreparations: nextAnyspellPreps,
    spellSnapshots: {
      ...(current.grimoire?.spellSnapshots ?? {}),
      ...(spellEntry
        ? {
            [spellEntry.id]: snapshotFromSpellEntry(
              spellEntry,
              validation.preparation.arcaneCircle,
            ),
          }
        : {}),
    },
    revision: (current.grimoire?.revision ?? 0) + 1,
  };

  // INVARIANTE: inventário (`bag`, `inventoryInstances`), `spellbook`, `knownSpells`,
  // `preparedSpells` e `domainPreparedSpells` permanecem intactos (fonte escrita não consumida,
  // magia arcana não aprendida permanentemente, nenhum espaço adicional criado).
  return {
    ok: true,
    build: {
      ...current,
      grimoire: nextGrimoire,
    },
    preparation: validation.preparation,
    executable: validation.executable,
    expectedDc: validation.expectedDc,
  };
}

/**
 * Limpa preparo pré-combate de Anyspell em contexto explícito (ex.: setup pré-combate de Sandbox
 * antes de iniciar o combate). Em sessão de campanha ativa, o preparo expira apenas no descanso longo.
 */
export function clearAnyspellOnBuild(
  current: CharacterBuild,
  input: {
    domainSlotCircle: 3 | 6;
    entryId?: string;
    progressionId?: string;
  },
): { ok: true; build: CharacterBuild } | { ok: false; error: string; status: number } {
  const spec = anyspellSpecForCircle(input.domainSlotCircle);
  if (!spec) {
    return { ok: false, error: "Círculo de domínio inválido para Anyspell.", status: 400 };
  }
  const progressionId = input.progressionId ?? "cleric";
  const expectedEntryId = input.entryId ?? anyspellDomainEntryId(progressionId, spec.id);
  const existing = current.grimoire?.anyspellPreparations;
  if (!existing || !existing[expectedEntryId]) {
    return {
      ok: false,
      error: "Não há preparo arcano via Anyspell ativo neste espaço de domínio.",
      status: 400,
    };
  }

  const nextPreps = { ...existing };
  delete nextPreps[expectedEntryId];

  const nextGrimoire: CharacterGrimoire = {
    spellbook: [...(current.grimoire?.spellbook ?? [])],
    knownSpells: [...(current.grimoire?.knownSpells ?? [])],
    preparedSpells: Object.fromEntries(
      Object.entries(current.grimoire?.preparedSpells ?? {}).map(([k, v]) => [k, [...v]]),
    ),
    ...(current.grimoire?.preparedMetamagic ? {preparedMetamagic:structuredClone(current.grimoire.preparedMetamagic)} : {}),
    ...(current.grimoire?.domainPreparedMetamagic ? {domainPreparedMetamagic:structuredClone(current.grimoire.domainPreparedMetamagic)} : {}),
    ...(current.grimoire?.domainPreparedSpells
      ? { domainPreparedSpells: { ...current.grimoire.domainPreparedSpells } }
      : {}),
    ...(Object.keys(nextPreps).length > 0 ? { anyspellPreparations: nextPreps } : {}),
    spellSnapshots: { ...(current.grimoire?.spellSnapshots ?? {}) },
    revision: (current.grimoire?.revision ?? 0) + 1,
  };

  return {
    ok: true,
    build: {
      ...current,
      grimoire: nextGrimoire,
    },
  };
}

export interface EligibleAnyspellWrittenOption {
  spellId: string;
  namePt: string;
  nameEn: string;
  school: string;
  arcaneLevels: Array<{ listId: ArcaneSpellListId; circle: number }>;
  sourceKind: "scroll" | "spellbook";
  sourceLabel: string;
  sourceInstanceId?: string;
  sourceItemId?: string;
  executable: boolean;
  support: SpellEntry["support"];
  hasSomaticComponent: boolean;
  castingTimePt: string;
  rangeTextPt: string;
  durationTextPt: string;
  summaryPt: string;
}

/**
 * Lista opções elegíveis de fontes escritas próprias do personagem para um dado círculo de domínio Anyspell (3 ou 6).
 */
export function listEligibleOwnWrittenAnyspellOptions(
  build: CharacterBuild,
  domainSlotCircle: 3 | 6,
): EligibleAnyspellWrittenOption[] {
  const spec = anyspellSpecForCircle(domainSlotCircle);
  if (!spec) return [];
  const hasSlot = Boolean(
    findPreparedAnyspellDomainSlotKey(build, "cleric", spec.domainSlotCircle, spec.id),
  );
  if (!hasSlot) return [];

  const inspected = inspectCharacterArcaneWrittenSources(build);
  const out: EligibleAnyspellWrittenOption[] = [];

  for (const src of inspected.sources) {
    const entry = findCompendiumEntry(src.spellId, "spell") as SpellEntry | null;
    if (!entry) continue;
    const arcaneLevels = listArcaneLevelsForSpell(entry.levelsByList).filter((lv) =>
      src.sourceKind === "spellbook" ? lv.listId === "wizard" : true,
    );
    const eligibleLevels = arcaneLevels.filter((lv) => lv.circle <= spec.maxArcaneCircle);
    if (eligibleLevels.length === 0) continue;

    out.push({
      spellId: entry.id,
      namePt: entry.namePt,
      nameEn: entry.nameEn,
      school: entry.school,
      arcaneLevels: eligibleLevels,
      sourceKind: src.sourceKind,
      sourceLabel: src.sourceLabel,
      ...(src.sourceInstanceId ? { sourceInstanceId: src.sourceInstanceId } : {}),
      ...(src.sourceItemId ? { sourceItemId: src.sourceItemId } : {}),
      executable: isAnyspellArcaneSpellExecutable(entry.id, entry.support),
      support: entry.support,
      hasSomaticComponent: Boolean(entry.components.somatic),
      castingTimePt: entry.castingTimePt,
      rangeTextPt: entry.range.textPt,
      durationTextPt: entry.duration.textPt,
      summaryPt: entry.summaryPt,
    });
  }

  return out.sort(
    (a, b) =>
      (a.arcaneLevels[0]?.circle ?? 9) - (b.arcaneLevels[0]?.circle ?? 9) ||
      a.namePt.localeCompare(b.namePt, "pt-BR"),
  );
}

export { ANYSPELL_RULE_SPECS };
