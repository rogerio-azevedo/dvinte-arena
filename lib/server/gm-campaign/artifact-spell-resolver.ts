import { foldSearchText } from "@/lib/data/compendium/glossary";
import { findCompendiumEntry } from "@/lib/data/compendium/query";
import type { SpellEntry } from "@/lib/data/compendium/schema";
import { getSpellShard } from "@/lib/data/compendium/shards";
import {
  formatSpellComponentsPt,
  isSpellEngineExecutable,
  validateSpellSubstitution,
  type SubstitutionSpellInfo,
} from "@/lib/rules/combat/artifact-substitution";
import type { Combatant } from "@/lib/rules/types";

export function spellEntryToSubstitutionInfo(entry: SpellEntry): SubstitutionSpellInfo {
  return {
    id: entry.id,
    namePt: entry.namePt,
    nameEn: entry.nameEn,
    school: entry.school,
    descriptors: [...entry.descriptors],
    ...(entry.tags.includes("sanctified") ? { sanctified: true } : {}),
    levelsByList: { ...entry.levelsByList },
    components: { ...entry.components },
    castingTimePt: entry.castingTimePt,
    rangeTextPt: entry.range.textPt,
    durationTextPt: entry.duration.textPt,
    saveTextPt: entry.savingThrow.textPt,
    srTextPt: entry.spellResistance.textPt,
    summaryPt: entry.summaryPt,
    support: entry.support,
  };
}

export function resolveCompendiumSubstitutionSpell(spellId: string): SubstitutionSpellInfo | null {
  const entry = findCompendiumEntry(spellId, "spell") as SpellEntry | null;
  if (!entry) return null;
  return spellEntryToSubstitutionInfo(entry);
}

export interface EligibleSubstitutionSpellItem {
  id: string;
  namePt: string;
  nameEn: string;
  school: string;
  circle: number;
  descriptors: string[];
  castingTimePt: string;
  rangeTextPt: string;
  durationTextPt: string;
  saveTextPt: string;
  srTextPt: string;
  componentsLabelPt: string;
  materialTextPt?: string;
  xpCost: boolean;
  summaryPt: string;
  executable: boolean;
  requiresManualAdjudication: boolean;
  spellDc: number;
  casterLevel: number;
  eligible: boolean;
  ineligibleReason?: string;
}

/**
 * Lista e valida todas as magias do compêndio SRD 3.5 para a lista configurada do artefato
 * (ex.: todas as 231 magias de Clérigo) sem consumir recursos.
 */
export function listCompendiumSpellsForSubstitution(input: {
  actor: Combatant;
  artifactInstanceId: string;
  artifactPowerId: string;
  sacrificedEntryId?: string;
  search?: string;
  maxCircle?: number;
  inCombat?: boolean;
}): {
  spells: EligibleSubstitutionSpellItem[];
  selectedPreview: ReturnType<typeof validateSpellSubstitution> | null;
} {
  const power = input.actor.artifactPowers?.find(
    (p) => p.instanceId === input.artifactInstanceId && p.powerId === input.artifactPowerId,
  );
  if (!power || power.kind !== "substitute-prepared-spell" || !power.substituteConfig) {
    return { spells: [], selectedPreview: null };
  }
  const listId = power.substituteConfig.allowedSpellListId;
  const sacrificedEntry = input.sacrificedEntryId
    ? input.actor.preparedEntries?.find((e) => e.entryId === input.sacrificedEntryId)
    : input.actor.preparedEntries?.find(
        (e) =>
          !e.spent &&
          e.progressionId === listId &&
          (!e.domainRestricted || power.substituteConfig!.allowDomainSlot),
      );
  const query = input.search ? foldSearchText(input.search) : "";
  const circleCap =
    input.maxCircle !== undefined
      ? input.maxCircle
      : sacrificedEntry
        ? sacrificedEntry.circle
        : 9;

  const allSpells = getSpellShard();
  const items: EligibleSubstitutionSpellItem[] = [];

  for (const entry of allSpells) {
    const circle = entry.levelsByList[listId];
    if (circle === undefined) continue;
    if (circle > circleCap) continue;
    if (
      power.substituteConfig.circleRule === "same-only" &&
      sacrificedEntry &&
      circle !== sacrificedEntry.circle
    ) {
      continue;
    }
    if (query) {
      const hay = foldSearchText(`${entry.namePt} ${entry.nameEn} ${entry.school} ${entry.summaryPt}`);
      if (!hay.includes(query)) continue;
    }

    const info = spellEntryToSubstitutionInfo(entry);
    const check = sacrificedEntry
      ? validateSpellSubstitution({
          actor: input.actor,
          artifactInstanceId: input.artifactInstanceId,
          artifactPowerId: input.artifactPowerId,
          sacrificedEntryId: sacrificedEntry.entryId,
          targetSpell: info,
          inCombat: Boolean(input.inCombat),
        })
      : null;

    const executable = isSpellEngineExecutable(entry.id);
    items.push({
      id: entry.id,
      namePt: entry.namePt,
      nameEn: entry.nameEn,
      school: entry.school,
      circle,
      descriptors: [...entry.descriptors],
      castingTimePt: entry.castingTimePt,
      rangeTextPt: entry.range.textPt,
      durationTextPt: entry.duration.textPt,
      saveTextPt: entry.savingThrow.textPt,
      srTextPt: entry.spellResistance.textPt,
      componentsLabelPt: formatSpellComponentsPt(entry.components),
      ...(entry.components.materialTextPt ? { materialTextPt: entry.components.materialTextPt } : {}),
      xpCost: entry.components.xpCost,
      summaryPt: entry.summaryPt,
      executable,
      requiresManualAdjudication: !executable,
      spellDc: check?.ok ? check.spellDc : 10 + circle,
      casterLevel: check?.ok ? check.casterLevel : input.actor.casterLevel,
      eligible: check ? check.ok : false,
      ...(!check
        ? { ineligibleReason: "Selecione uma preparação disponível para sacrificar." }
        : !check.ok
          ? { ineligibleReason: check.error }
          : {}),
    });
  }

  items.sort((a, b) => {
    if (a.eligible !== b.eligible) return a.eligible ? -1 : 1;
    if (a.executable !== b.executable) return a.executable ? -1 : 1;
    return b.circle - a.circle || a.namePt.localeCompare(b.namePt, "pt-BR");
  });

  return { spells: items, selectedPreview: null };
}
