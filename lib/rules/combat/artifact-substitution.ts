import {isInstantDeathSpellId} from "@/lib/rules/spells/instant-death-catalog";
import { getDeity } from "@/lib/data/srd/deities";
import { abilityModifier } from "@/lib/rules/character";
import { canAct, hasCondition } from "@/lib/rules/conditions";
import { SPELLS, getSpell, type SpellDef } from "@/lib/rules/spells/catalog";
import {
  getHonestCatalogSupportForSpell,
  isSpellCastActionExecutable,
} from "@/lib/rules/spells/runtime-contract";
import type {
  Alignment,
  CombatCasterProgressionSnapshot,
  CombatPreparedSpellEntry,
  Combatant,
  CombatantArtifactPowerSnapshot,
} from "@/lib/rules/types";

export interface SubstitutionSpellInfo {
  id: string;
  namePt: string;
  nameEn?: string;
  school: string;
  descriptors: string[];
  sanctified?: boolean;
  levelsByList: Record<string, number>;
  components: {
    verbal: boolean;
    somatic: boolean;
    material: boolean;
    focus: boolean;
    divineFocus: boolean;
    xpCost: boolean;
    materialTextPt?: string;
    materialCostCp?: number;
  };
  castingTimePt: string;
  rangeTextPt: string;
  durationTextPt: string;
  saveTextPt: string;
  srTextPt: string;
  summaryPt: string;
  support: "automated" | "partial" | "manual" | "reference";
}

export interface SpellSubstitutionValidationOk {
  ok: true;
  power: CombatantArtifactPowerSnapshot;
  progression: CombatCasterProgressionSnapshot;
  sacrificedEntry: CombatPreparedSpellEntry;
  targetSpell: SubstitutionSpellInfo;
  targetCircle: number;
  sacrificedCircle: number;
  casterLevel: number;
  spellDc: number;
  executable: boolean;
  requiresManualAdjudication: boolean;
  componentsLabelPt: string;
  restrictionsPt: string[];
}

export interface SpellSubstitutionValidationError {
  ok: false;
  code:
    | "power-not-found"
    | "wrong-power-kind"
    | "not-identified"
    | "not-equipped"
    | "equipment-melded"
    | "no-charges"
    | "cannot-act"
    | "no-action"
    | "no-progression"
    | "spontaneous-caster"
    | "entry-not-found"
    | "entry-spent"
    | "wrong-progression"
    | "domain-slot-blocked"
    | "spell-not-found"
    | "spell-not-on-list"
    | "circle-too-high"
    | "circle-mismatch"
    | "circle-not-unlocked"
    | "ability-too-low"
    | "alignment-opposed";
  error: string;
}

export type SpellSubstitutionValidationResult =
  | SpellSubstitutionValidationOk
  | SpellSubstitutionValidationError;

export function isSpellEngineExecutable(spellId: string): boolean {
  return !isInstantDeathSpellId(spellId)&&!["touch-of-idiocy","enervation"].includes(spellId)&&isSpellCastActionExecutable(spellId);
}

/**
 * Fallback leve para testes/ensaios usando apenas as magias executáveis já no bundle.
 * Em produção/servidor, sempre passar o `SubstitutionSpellInfo` do compêndio SRD 3.5 completo.
 */
export function spellInfoFromEngineCatalog(spellId: string): SubstitutionSpellInfo | null {
  let def: SpellDef;
  try {
    def = getSpell(spellId);
  } catch {
    return null;
  }
  const levelsByList: Record<string, number> = { ...(def.levelsByList ?? {}) };
  for (const listId of def.classes) {
    if (levelsByList[listId] === undefined) {
      levelsByList[listId] = def.level;
    }
  }
  return {
    id: def.id,
    namePt: def.name,
    school: def.school,
    descriptors: [...(def.descriptors ?? [])],
    ...(def.sanctified ? { sanctified: true } : {}),
    levelsByList,
    components: {
      verbal: def.components?.verbal !== false,
      somatic: def.components?.somatic !== false,
      material: Boolean(def.components?.material),
      focus: false,
      divineFocus: def.classes.includes("cleric"),
      xpCost: false,
    },
    castingTimePt: "1 ação padrão",
    rangeTextPt: def.rangeFeet > 0 ? `${Math.round(def.rangeFeet * 0.3)} m (${def.rangeFeet} pés)` : "Pessoal / Toque",
    durationTextPt: "Conforme regra da magia",
    saveTextPt: def.save ? def.save.toUpperCase() : "Nenhum",
    srTextPt: "Conforme regra da magia",
    summaryPt: def.description,
    support: def.support ?? getHonestCatalogSupportForSpell(def.id),
  };
}

export function listEngineCatalogSpellsForList(listId: string): SubstitutionSpellInfo[] {
  const out: SubstitutionSpellInfo[] = [];
  for (const def of SPELLS) {
    const info = spellInfoFromEngineCatalog(def.id);
    if (info && info.levelsByList[listId] !== undefined) {
      out.push(info);
    }
  }
  return out;
}

export function formatSpellComponentsPt(components: SubstitutionSpellInfo["components"]): string {
  const parts: string[] = [];
  if (components.verbal) parts.push("V");
  if (components.somatic) parts.push("G");
  if (components.material) {
    parts.push(
      components.materialCostCp && components.materialCostCp > 0
        ? `M (${(components.materialCostCp / 100).toLocaleString("pt-BR")} PO)`
        : "M",
    );
  }
  if (components.focus) parts.push("F");
  if (components.divineFocus) parts.push("FD");
  if (components.xpCost) parts.push("XP");
  return parts.length > 0 ? parts.join(", ") : "Nenhum";
}

function forbiddenDescriptorsForAlignment(alignment: Alignment): Set<string> {
  const forbidden = new Set<string>();
  if (alignment.endsWith("B")) forbidden.add("evil");
  if (alignment.endsWith("M")) forbidden.add("good");
  if (alignment.startsWith("L")) forbidden.add("chaotic");
  if (alignment.startsWith("C")) forbidden.add("lawful");
  return forbidden;
}

export function clericAlignmentDescriptorError(
  alignment: Alignment | undefined,
  deityId: string | undefined,
  descriptors: readonly string[],
): string | null {
  if (descriptors.length === 0) return null;
  const lowered = descriptors.map((d) => d.toLowerCase());
  if (alignment) {
    const blocked = forbiddenDescriptorsForAlignment(alignment);
    const hit = lowered.find((d) => blocked.has(d));
    if (hit) {
      return `Tendência (${alignment}) impede conjurar magia com descritor [${hit}].`;
    }
  }
  const deity = deityId ? getDeity(deityId) : undefined;
  if (deity) {
    const deityBlocked = forbiddenDescriptorsForAlignment(deity.alignment);
    const hit = lowered.find((d) => deityBlocked.has(d));
    if (hit) {
      return `A divindade ${deity.name} (${deity.alignment}) impede conjurar magia com descritor [${hit}].`;
    }
  }
  return null;
}

function effectiveActorAbility(actor: Combatant, ability: CombatCasterProgressionSnapshot["spellAbility"]): number {
  const base = actor.abilities[ability] ?? 10;
  const bonus = actor.abilityBonus?.[ability] ?? 0;
  const dmg = actor.abilityDamage?.[ability] ?? 0;
  return Math.max(1, base + bonus - dmg);
}

function spellFocusBonusForSchool(actor: Combatant, school: string): number {
  if (!actor.spellFocusSchool || actor.spellFocusSchool.toLowerCase() !== school.toLowerCase()) {
    return 0;
  }
  let bonus = 0;
  if (actor.feats.includes("spell-focus")) bonus += 1;
  if (actor.feats.includes("greater-spell-focus")) bonus += 1;
  return bonus;
}

function hasMeldedEquipment(actor: Combatant): boolean {
  if (actor.meldedEquipment) return true;
  return Boolean(
    actor.activeEffects?.some(
      (e) =>
        e.effectSpecId === "wild-shape" ||
        e.effectSpecId === "polymorph-melded" ||
        e.effectSpecId === "alternate-form-melded",
    ),
  );
}

/**
 * Valida todas as pré-condições de um poder de substituição de magia preparada (ex.: Graça de Eldranor).
 * Função pura e determinística: nunca altera estado nem consome recursos.
 */
export function validateSpellSubstitution(input: {
  actor: Combatant;
  artifactInstanceId: string;
  artifactPowerId: string;
  sacrificedEntryId: string;
  targetSpell: SubstitutionSpellInfo | null;
  inCombat: boolean;
}): SpellSubstitutionValidationResult {
  const { actor, artifactInstanceId, artifactPowerId, sacrificedEntryId, targetSpell, inCombat } =
    input;

  const power = actor.artifactPowers?.find(
    (p) => p.instanceId === artifactInstanceId && p.powerId === artifactPowerId,
  );
  if (!power) {
    return {
      ok: false,
      code: "power-not-found",
      error: "Artefato ou poder não disponível para este combatente.",
    };
  }
  if (power.kind !== "substitute-prepared-spell" || !power.substituteConfig) {
    return {
      ok: false,
      code: "wrong-power-kind",
      error: "Este poder de artefato não executa substituição de magia preparada.",
    };
  }
  if (power.requireIdentified && !power.identified) {
    return {
      ok: false,
      code: "not-identified",
      error: "Este artefato ainda não foi identificado.",
    };
  }
  if (power.requireEquipped && power.equipState !== "equipped") {
    return {
      ok: false,
      code: "not-equipped",
      error: `${power.artifactName} precisa estar equipado para usar ${power.powerName}.`,
    };
  }
  if (power.disableWhenMelded && hasMeldedEquipment(actor)) {
    return {
      ok: false,
      code: "equipment-melded",
      error: `${power.powerName} está desativado enquanto o equipamento estiver fundido em forma alternativa.`,
    };
  }
  if (power.remainingUses !== null && power.remainingUses <= 0) {
    return {
      ok: false,
      code: "no-charges",
      error: `${power.powerName} não possui usos restantes até o próximo descanso longo.`,
    };
  }

  if (inCombat) {
    if (!canAct(actor) || hasCondition(actor, "dazed") || hasCondition(actor, "paralyzed")) {
      return {
        ok: false,
        code: "cannot-act",
        error: `${actor.name} não pode agir nesta condição.`,
      };
    }
    if (actor.usedStandard || actor.usedFullRound) {
      return {
        ok: false,
        code: "no-action",
        error: "Ação padrão já utilizada neste turno.",
      };
    }
  }

  const cfg = power.substituteConfig;
  const progressions = actor.casterProgressions ?? [];
  const matchingProgression = progressions.find(
    (p) => p.listId === cfg.allowedSpellListId && p.casterLevel > 0,
  );
  if (!matchingProgression) {
    if (actor.spellcasting === "spontaneous") {
      return {
        ok: false,
        code: "spontaneous-caster",
        error: `${power.powerName} exige conjuração preparada na lista de ${cfg.allowedSpellListId}.`,
      };
    }
    return {
      ok: false,
      code: "no-progression",
      error: `${actor.name} não possui progressão conjuradora preparada na lista exigida (${cfg.allowedSpellListId}).`,
    };
  }
  if (matchingProgression.casting !== "prepared") {
    return {
      ok: false,
      code: "spontaneous-caster",
      error: `${power.powerName} funciona apenas com conjuradores preparados.`,
    };
  }

  const entry = actor.preparedEntries?.find((e) => e.entryId === sacrificedEntryId);
  if (!entry) {
    return {
      ok: false,
      code: "entry-not-found",
      error: "Preparação de origem não encontrada na ficha do combatente.",
    };
  }
  if (entry.spent) {
    return {
      ok: false,
      code: "entry-spent",
      error: "Esta preparação de magia já foi gasta.",
    };
  }
  if (entry.progressionId !== cfg.allowedSpellListId) {
    return {
      ok: false,
      code: "wrong-progression",
      error: `A preparação selecionada pertence à progressão ${entry.progressionId}, não a ${cfg.allowedSpellListId}.`,
    };
  }
  if (entry.domainRestricted && !cfg.allowDomainSlot) {
    return {
      ok: false,
      code: "domain-slot-blocked",
      error: "Espaços reservados de domínio não podem ser sacrificados por este poder.",
    };
  }

  if (!targetSpell) {
    return {
      ok: false,
      code: "spell-not-found",
      error: "Magia alternativa desconhecida no compêndio.",
    };
  }
  const targetCircle = targetSpell.levelsByList[cfg.allowedSpellListId];
  if (targetCircle === undefined) {
    return {
      ok: false,
      code: "spell-not-on-list",
      error: `${targetSpell.namePt} não pertence à lista de magias de ${matchingProgression.labelPt}.`,
    };
  }

  if (cfg.circleRule === "same-only" && targetCircle !== entry.circle) {
    return {
      ok: false,
      code: "circle-mismatch",
      error: `${power.powerName} exige magia do mesmo círculo (${entry.circle}º) da preparação sacrificada.`,
    };
  }
  if (targetCircle > entry.circle) {
    return {
      ok: false,
      code: "circle-too-high",
      error: `${targetSpell.namePt} (${targetCircle}º círculo) excede o círculo da preparação sacrificada (${entry.circle}º).`,
    };
  }
  if (
    targetCircle > matchingProgression.maxUnlockedCircle ||
    (matchingProgression.baseSlotsPerDay[targetCircle] ?? 0) <= 0
  ) {
    return {
      ok: false,
      code: "circle-not-unlocked",
      error: `${actor.name} ainda não desbloqueou o ${targetCircle}º círculo em ${matchingProgression.labelPt}.`,
    };
  }

  const effectiveScore = effectiveActorAbility(actor, matchingProgression.spellAbility);
  if (cfg.enforceAbilityMinimum && effectiveScore < 10 + targetCircle) {
    return {
      ok: false,
      code: "ability-too-low",
      error: `Atributo de conjuração insuficiente (${effectiveScore}; requer ${10 + targetCircle} para o ${targetCircle}º círculo).`,
    };
  }

  if (targetSpell.sanctified && (!actor.alignment || !actor.alignment.endsWith("B"))) {
    return {
      ok: false,
      code: "alignment-opposed",
      error: `${targetSpell.namePt} é uma magia Santificada e exige conjurador de tendência Bondosa (LB, NB ou CB).`,
    };
  }

  if (cfg.enforceAlignmentDescriptor && cfg.allowedSpellListId === "cleric") {
    const alignErr = clericAlignmentDescriptorError(
      actor.alignment,
      actor.deityId,
      targetSpell.descriptors,
    );
    if (alignErr) {
      return { ok: false, code: "alignment-opposed", error: alignErr };
    }
  }

  // CD calculada sempre pelo círculo REAL da magia lançada (nunca pelo slot sacrificado)
  const spellDc =
    10 +
    targetCircle +
    abilityModifier(effectiveScore) +
    spellFocusBonusForSchool(actor, targetSpell.school);
  const executable = isSpellEngineExecutable(targetSpell.id);
  const restrictionsPt: string[] = [];
  if (targetSpell.components.material && targetSpell.components.materialTextPt) {
    restrictionsPt.push(`Componente material: ${targetSpell.components.materialTextPt}`);
  }
  if (targetSpell.components.xpCost) {
    restrictionsPt.push("Esta magia possui custo de XP (confirmar com o Mestre).");
  }
  if (targetSpell.castingTimePt && !targetSpell.castingTimePt.toLowerCase().includes("padrão")) {
    restrictionsPt.push(`Tempo de conjuração: ${targetSpell.castingTimePt}.`);
  }
  if (!executable) {
    restrictionsPt.push("Magia em modo manual: gasto registrado atomicamente; efeitos dependem de adjudicação do Mestre.");
  }

  return {
    ok: true,
    power,
    progression: matchingProgression,
    sacrificedEntry: entry,
    targetSpell,
    targetCircle,
    sacrificedCircle: entry.circle,
    casterLevel: matchingProgression.casterLevel,
    spellDc,
    executable,
    requiresManualAdjudication: !executable,
    componentsLabelPt: formatSpellComponentsPt(targetSpell.components),
    restrictionsPt,
  };
}

/**
 * Registro explícito e versionado de executores de poderes de artefatos (Etapa E).
 * Novos tipos (ex.: reação/proteção, aura, área) são registrados aqui com contratos tipados —
 * nunca por avaliação arbitrária de JSON ou código de usuário/IA.
 */
export interface ArtifactPowerExecutorDescriptor {
  kind: CombatantArtifactPowerSnapshot["kind"];
  contractVersion: 1;
  mode: "executable" | "gm-adjudicated";
  labelPt: string;
  supportsCombat: boolean;
  supportsScene: boolean;
}

export const ARTIFACT_POWER_EXECUTOR_REGISTRY: Readonly<
  Record<CombatantArtifactPowerSnapshot["kind"], ArtifactPowerExecutorDescriptor>
> = {
  "substitute-prepared-spell": {
    kind: "substitute-prepared-spell",
    contractVersion: 1,
    mode: "executable",
    labelPt: "Substituição de magia preparada",
    supportsCombat: true,
    supportsScene: true,
  },
  "narrative-revelation": {
    kind: "narrative-revelation",
    contractVersion: 1,
    mode: "gm-adjudicated",
    labelPt: "Revelação narrativa",
    supportsCombat: false,
    supportsScene: true,
  },
  "gm-adjudicated": {
    kind: "gm-adjudicated",
    contractVersion: 1,
    mode: "gm-adjudicated",
    labelPt: "Poder arbitrado pelo Mestre",
    supportsCombat: true,
    supportsScene: true,
  },
};

export function getArtifactPowerExecutor(
  kind: CombatantArtifactPowerSnapshot["kind"],
): ArtifactPowerExecutorDescriptor {
  return ARTIFACT_POWER_EXECUTOR_REGISTRY[kind];
}
