import { sizeFootprintSquares } from "../../character";
import { applyActiveEffect } from "../../conditions";
import { clericAlignmentDescriptorError } from "../../combat/artifact-substitution";
import { visionMagicSuppressedAt } from "../../vision-magic";
import type {
  CombatAction,
  CombatEvent,
  CombatRuleVersion,
  CombatState,
  Combatant,
} from "../../types";
import type { SpellDef, SpellList } from "../catalog";
import { metamagicDuration } from "../metamagic";
import { validateSpellImmunitySelection } from "../p1a-rules";
import { isCombatantDeadOrDestroyed } from "../p6-damage/shared";
import { P6_DEFENSE_SPECS } from "./specs";
import {
  P6_DEFENSE_RUNTIME_SPELL_IDS,
  type AlignmentPole,
  type P6DefenseRuntimeSpellId,
} from "./types";

export { P6_DEFENSE_RUNTIME_SPELL_IDS, type P6DefenseRuntimeSpellId };

const P6_DEFENSE_RUNTIME_SET = new Set<string>(P6_DEFENSE_RUNTIME_SPELL_IDS);

export const P6_DEFENSE_RUNTIME_ALIASES: Readonly<Record<string, P6DefenseRuntimeSpellId>> = {
  "protecao-contra-flechas": "protection-from-arrows",
  "escudo-entropico": "entropic-shield",
  "protecao-contra-o-caos": "protection-from-chaos",
  "protecao-contra-o-bem": "protection-from-good",
  "protecao-contra-a-ordem": "protection-from-law",
  "protecao-contra-a-lei": "protection-from-law",
  "circulo-magico-contra-o-caos": "magic-circle-against-chaos",
  "circulo-magico-contra-o-bem": "magic-circle-against-good",
  "circulo-magico-contra-a-ordem": "magic-circle-against-law",
  "circulo-magico-contra-a-lei": "magic-circle-against-law",
  "greater-spell-immunity": "spell-immunity-greater",
  "imunidade-a-magia-maior": "spell-immunity-greater",
  "mente-em-branco": "mind-blank",
};

/** 9 buffs divinos/abjurações seguras de P6-DEFESA elegíveis para `scene_cast_buff` quando conjurados via preparo divino. */
export const P6_DEFENSE_SCENE_SAFE_IDS = [
  "entropic-shield",
  "protection-from-chaos",
  "protection-from-good",
  "protection-from-law",
  "magic-circle-against-chaos",
  "magic-circle-against-good",
  "magic-circle-against-law",
  "spell-immunity-greater",
  "mind-blank",
] as const;

export function isP6DefenseRuntimeSpellId(spellId: string): spellId is P6DefenseRuntimeSpellId {
  return P6_DEFENSE_RUNTIME_SET.has(spellId);
}

function legacyClasses(levelsByList: Readonly<Record<string, number | undefined>>): SpellList[] {
  const out: SpellList[] = [];
  if (levelsByList.wizard !== undefined) out.push("wizard");
  if (levelsByList.sorcerer !== undefined) out.push("sorcerer");
  if (levelsByList.cleric !== undefined) out.push("cleric");
  return out;
}

function buildDefenseDescriptionPt(id: P6DefenseRuntimeSpellId): string {
  switch (id) {
    case "protection-from-arrows":
      return "Concede RD 10/mágico exclusivamente contra armas à distância não-mágicas (reserva 10/NC, máx. 100 PV; 1 h/NC ou até descarregar).";
    case "entropic-shield":
      return "Campo mágico de Abjuração concede 20% de chance de falha contra ataques à distância com jogada de ataque (1 min/NC, D). Não anulado por Visão da Verdade.";
    case "protection-from-chaos":
      return "+2 deflexão na CA e +2 resistência em TRs contra criaturas Caóticas + suprime controle mental contínuo (1 min/NC, D; [Ordem]).";
    case "protection-from-good":
      return "+2 deflexão na CA e +2 resistência em TRs contra criaturas Bondosas + suprime controle mental contínuo (1 min/NC, D; [Mal]).";
    case "protection-from-law":
      return "+2 deflexão na CA e +2 resistência em TRs contra criaturas Ordeiras + suprime controle mental contínuo (1 min/NC, D; [Caos]).";
    case "magic-circle-against-chaos":
      return "Emanação de 3 m (+2 deflexão na CA e +2 resistência em TRs vs Caóticos + suprime controle mental contínuo; 10 min/NC; [Ordem]; modo invertido bloqueado).";
    case "magic-circle-against-good":
      return "Emanação de 3 m (+2 deflexão na CA e +2 resistência em TRs vs Bondosos + suprime controle mental contínuo; 10 min/NC; [Mal]; modo invertido bloqueado).";
    case "magic-circle-against-law":
      return "Emanação de 3 m (+2 deflexão na CA e +2 resistência em TRs vs Ordeiros + suprime controle mental contínuo; 10 min/NC; [Caos]; modo invertido bloqueado).";
    case "spell-immunity-greater":
      return "Concede RM imbatível contra 1 magia nomeada a cada 4 NC (<= 8º círculo com RM: Sim; 10 min/NC; mutuamente exclusiva com Imunidade à Magia).";
    case "mind-blank":
      return "Imunidade real (ignora RM) contra todos os efeitos [Afeta a Mente] e coleta de informação/vidência (alcance Curto, 24 h fixas).";
  }
}

export function buildP6DefenseCatalogSpellDefs(
  resolveNamePt: (id: string) => string,
): SpellDef[] {
  return P6_DEFENSE_RUNTIME_SPELL_IDS.map((id): SpellDef => {
    const spec = P6_DEFENSE_SPECS[id];
    const levelsByList: Record<string, number> = {};
    for (const [k, v] of Object.entries(spec.levelsByList)) {
      if (typeof v === "number") levelsByList[k] = v;
    }
    const target: SpellDef["target"] = spec.targetingKind === "self" ? "self" : "ally";
    const baseFeet =
      spec.rangeSpec.baseFeet ??
      (spec.rangeSpec.kind === "personal"
        ? 0
        : spec.rangeSpec.kind === "touch"
          ? 5
          : 25);
    return {
      id: spec.id,
      name: resolveNamePt(spec.id),
      level: spec.minCircle,
      school: "abjuration",
      target,
      rangeFeet: baseFeet,
      rangeSpec: { ...spec.rangeSpec },
      support: "reference",
      description: buildDefenseDescriptionPt(id),
      classes: legacyClasses(levelsByList),
      levelsByList,
      ...(spec.descriptors.length > 0 ? { descriptors: [...spec.descriptors] } : {}),
      components: {
        verbal: spec.components.verbal,
        somatic: spec.components.somatic,
        material: spec.components.material,
      },
    };
  });
}

const ALIGNMENT_WARD_SPEC: Readonly<
  Record<
    | "protection-from-chaos"
    | "protection-from-good"
    | "protection-from-law"
    | "magic-circle-against-chaos"
    | "magic-circle-against-good"
    | "magic-circle-against-law",
    {
      pole: AlignmentPole;
      radiusFeet: 0 | 10;
      opposingClericLetter: "C" | "B" | "L";
      descriptorPt: string;
      poleLabelPt: string;
    }
  >
> = {
  "protection-from-chaos": {
    pole: "chaos",
    radiusFeet: 0,
    opposingClericLetter: "C",
    descriptorPt: "[Ordem]",
    poleLabelPt: "Caos",
  },
  "protection-from-good": {
    pole: "good",
    radiusFeet: 0,
    opposingClericLetter: "B",
    descriptorPt: "[Mal]",
    poleLabelPt: "Bem",
  },
  "protection-from-law": {
    pole: "law",
    radiusFeet: 0,
    opposingClericLetter: "L",
    descriptorPt: "[Caos]",
    poleLabelPt: "Ordem",
  },
  "magic-circle-against-chaos": {
    pole: "chaos",
    radiusFeet: 10,
    opposingClericLetter: "C",
    descriptorPt: "[Ordem]",
    poleLabelPt: "Caos",
  },
  "magic-circle-against-good": {
    pole: "good",
    radiusFeet: 10,
    opposingClericLetter: "B",
    descriptorPt: "[Mal]",
    poleLabelPt: "Bem",
  },
  "magic-circle-against-law": {
    pole: "law",
    radiusFeet: 10,
    opposingClericLetter: "L",
    descriptorPt: "[Caos]",
    poleLabelPt: "Ordem",
  },
};

function isClericDescriptorBlocked(
  actor: Pick<Combatant, "classId" | "alignment">,
  opposingLetter: "C" | "B" | "L",
): boolean {
  if (actor.classId !== "cleric" || !actor.alignment) return false;
  if (opposingLetter === "B") return actor.alignment.endsWith("B");
  return actor.alignment.startsWith(opposingLetter);
}

/**
 * Valida elegibilidade de conjuração e alvo para os 10 IDs P6-DEFESA no menu legal e no executor:
 * - Impede Clérigo de tendência oposta de conjurar magias de descritor `[Ordem]`/`[Mal]`/`[Caos]`.
 * - Valida `spellImmunityIds` (<= 8º círculo, RM: Sim, NC >= 4) em `spell-immunity-greater` antes de gastar slot.
 */
export function p6DefenseTargetEligibilityError(
  actor: Combatant,
  target: Combatant,
  spell: SpellDef,
  casterLevel: number,
  action?: CombatAction,
): string | null {
  if (isCombatantDeadOrDestroyed(target)) {
    return `${target.name} está morto/destruído e não pode ser alvo de ${spell.name}.`;
  }
  if (spell.id in ALIGNMENT_WARD_SPEC) {
    const cfg = ALIGNMENT_WARD_SPEC[spell.id as keyof typeof ALIGNMENT_WARD_SPEC];
    if (isClericDescriptorBlocked(actor, cfg.opposingClericLetter)) {
      return `${spell.name} possui descritor ${cfg.descriptorPt} e não pode ser conjurada por um Clérigo de tendência oposta (${actor.alignment}).`;
    }
    if (actor.classId === "cleric" && spell.descriptors?.length) {
      const deityOrAlignErr = clericAlignmentDescriptorError(
        actor.alignment,
        actor.deityId,
        spell.descriptors,
      );
      if (deityOrAlignErr) return deityOrAlignErr;
    }
  }
  if (spell.id === "spell-immunity-greater") {
    const check = validateSpellImmunitySelection(action?.spellImmunityIds, casterLevel, 8);
    if (!check.ok) return check.error;
  }
  return null;
}

/** Resolve os 10 IDs P6-DEFESA integrados ao motor compartilhado. */
export function resolveP6DefenseBuffEffect(input: {
  state: CombatState;
  actor: Combatant;
  primaryTarget: Combatant;
  spell: SpellDef;
  mechanic: P6DefenseRuntimeSpellId;
  action: CombatAction;
  cl: number;
  rulesVersion: CombatRuleVersion;
  logFn: (event: Omit<CombatEvent, "seq">) => void;
}): void {
  const { state, actor, primaryTarget, spell, mechanic, action, cl, rulesVersion, logFn } = input;
  const eligErr = p6DefenseTargetEligibilityError(actor, primaryTarget, spell, cl, action);
  if (eligErr) throw new Error(eligErr);

  if (visionMagicSuppressedAt(state, primaryTarget)) {
    logFn({
      type: "info",
      actorId: actor.id,
      targetId: primaryTarget.id,
      message: `Campo Antimagia suprime ${spell.name} sobre ${primaryTarget.name}.`,
    });
    return;
  }

  if (mechanic === "protection-from-arrows") {
    const baseRounds = Math.max(600, cl * 600);
    const durFields = metamagicDuration(baseRounds, "hours", action.metamagic);
    const pool = Math.min(100, Math.max(10, cl * 10));
    primaryTarget.activeEffects = (primaryTarget.activeEffects ?? []).filter(
      (e) => e.effectSpecId !== "spell:protection-from-arrows",
    );
    applyActiveEffect(primaryTarget, {
      id: `eff-protection-from-arrows-${primaryTarget.id}-${state.round}-${state.log.length}`,
      effectSpecId: "spell:protection-from-arrows",
      rulesVersion,
      sourceActorId: actor.id,
      appliedRound: state.round,
      ...durFields,
      sourceLabel: "Magia",
      conditions: [],
      label: "Proteção contra Flechas",
      casterLevel: cl,
      dispellable: true,
      school: "abjuration",
      damageReductionEffect: {
        amount: 10,
        bypass: "magic",
        remainingAbsorption: pool,
        maxAbsorption: pool,
        scope: "ranged-weapons-only",
      },
    });
    logFn({
      type: "buff",
      actorId: actor.id,
      targetId: primaryTarget.id,
      message: `${primaryTarget.name} recebe Proteção contra Flechas (RD 10/mágico apenas contra armas à distância não-mágicas; reserva de ${pool} PV).`,
    });
    return;
  }

  if (mechanic === "entropic-shield") {
    const baseRounds = Math.max(10, cl * 10);
    const durFields = metamagicDuration(baseRounds, "minutes", action.metamagic);
    applyActiveEffect(primaryTarget, {
      id: `eff-entropic-shield-${primaryTarget.id}-${state.round}-${state.log.length}`,
      effectSpecId: "spell:entropic-shield",
      rulesVersion,
      sourceActorId: actor.id,
      appliedRound: state.round,
      ...durFields,
      sourceLabel: "Magia",
      conditions: [],
      label: "Escudo Entrópico",
      casterLevel: cl,
      dispellable: true,
      school: "abjuration",
      rangedAttackRollMissChancePercent: 20,
    });
    logFn({
      type: "buff",
      actorId: actor.id,
      targetId: primaryTarget.id,
      message: `${primaryTarget.name} ativa Escudo Entrópico (20% de chance de falha por Abjuração contra ataques à distância com jogada de ataque).`,
    });
    return;
  }

  if (mechanic === "spell-immunity-greater") {
    const check = validateSpellImmunitySelection(action.spellImmunityIds, cl, 8);
    if (!check.ok) throw new Error(check.error);
    const baseRounds = Math.max(100, cl * 100);
    const durFields = metamagicDuration(baseRounds, "minutes", action.metamagic);
    // Exclusão mútua estrita SRD 3.5 entre `spell-immunity` e `spell-immunity-greater`
    primaryTarget.activeEffects = (primaryTarget.activeEffects ?? []).filter(
      (e) =>
        e.effectSpecId !== "spell:spell-immunity" &&
        e.effectSpecId !== "spell:spell-immunity-greater" &&
        !e.spellImmunitySpellIds?.length,
    );
    applyActiveEffect(primaryTarget, {
      id: `eff-spell-immunity-greater-${primaryTarget.id}-${state.round}-${state.log.length}`,
      effectSpecId: "spell:spell-immunity-greater",
      rulesVersion,
      sourceActorId: actor.id,
      appliedRound: state.round,
      ...durFields,
      sourceLabel: "Magia",
      conditions: [],
      label: `Imunidade à Magia Maior (${check.namesPt.join(", ")})`,
      casterLevel: cl,
      dispellable: true,
      school: "abjuration",
      spellImmunitySpellIds: check.ids,
    });
    logFn({
      type: "buff",
      actorId: actor.id,
      targetId: primaryTarget.id,
      message: `${primaryTarget.name} recebe Imunidade à Magia Maior (<= 8º círculo) contra: ${check.namesPt.join(", ")} (RM imbatível).`,
    });
    return;
  }

  if (mechanic === "mind-blank") {
    const baseRounds = 14400; // 24 horas fixas
    const durFields = metamagicDuration(baseRounds, "hours-24", action.metamagic);
    applyActiveEffect(primaryTarget, {
      id: `eff-mind-blank-${primaryTarget.id}-${state.round}-${state.log.length}`,
      effectSpecId: "spell:mind-blank",
      rulesVersion,
      sourceActorId: actor.id,
      appliedRound: state.round,
      ...durFields,
      sourceLabel: "Magia",
      conditions: [],
      label: "Mente em Branco",
      casterLevel: cl,
      dispellable: true,
      school: "abjuration",
      grantsMindBlank: true,
    });
    logFn({
      type: "buff",
      actorId: actor.id,
      targetId: primaryTarget.id,
      message: `${primaryTarget.name} recebe Mente em Branco (imunidade real a efeitos mentais e coleta de informação/vidência por 24 h).`,
    });
    return;
  }

  // 6 proteções e círculos mágicos de tendência (Caos, Bem, Ordem)
  const wardCfg = ALIGNMENT_WARD_SPEC[mechanic];
  const baseRounds = wardCfg.radiusFeet > 0 ? Math.max(100, cl * 100) : Math.max(10, cl * 10);
  const durFields = metamagicDuration(baseRounds, "minutes", action.metamagic);
  const degradedFromLargeSubject =
    wardCfg.radiusFeet > 0 && sizeFootprintSquares(primaryTarget.size) * 5 > 20;
  const effectiveRadiusFeet: 0 | 10 = degradedFromLargeSubject ? 0 : wardCfg.radiusFeet;
  const labelPt =
    wardCfg.radiusFeet > 0
      ? `Círculo Mágico contra ${wardCfg.pole === "law" ? "a" : "o"} ${wardCfg.poleLabelPt}`
      : `Proteção contra ${wardCfg.pole === "law" ? "a" : "o"} ${wardCfg.poleLabelPt}`;
  applyActiveEffect(primaryTarget, {
    id: `eff-${mechanic}-${primaryTarget.id}-${state.round}-${state.log.length}`,
    effectSpecId: `spell:${mechanic}`,
    rulesVersion,
    sourceActorId: actor.id,
    appliedRound: state.round,
    ...durFields,
    sourceLabel: "Magia",
    conditions: [],
    label: labelPt,
    casterLevel: cl,
    dispellable: true,
    school: "abjuration",
    alignmentWard: {
      pole: wardCfg.pole,
      radiusFeet: effectiveRadiusFeet,
    },
  });
  logFn({
    type: "buff",
    actorId: actor.id,
    targetId: primaryTarget.id,
    message:
      effectiveRadiusFeet > 0
        ? `${primaryTarget.name} ativa ${labelPt} (aura 3 m: +2 deflexão CA e +2 resistência TR vs ${wardCfg.poleLabelPt}; suprime controle mental).`
        : degradedFromLargeSubject
          ? `${primaryTarget.name} recebe ${labelPt} (sujeito > 6 m de diâmetro: degrada para proteção individual; +2 deflexão CA e +2 resistência TR vs ${wardCfg.poleLabelPt}; suprime controle mental).`
          : `${primaryTarget.name} recebe ${labelPt} (+2 deflexão CA e +2 resistência TR vs ${wardCfg.poleLabelPt}; suprime controle mental).`,
  });
}
