import { effectiveAbilityBreakdown } from "../../ability-breakdown";
import { abilityModifier, SIZE_AC_MOD } from "../../character";
import { inConeArea } from "../../combat/monster-specials";
import { canAct, hasCondition } from "../../conditions";
import { hasAntimagicSuppressionAt } from "../../flight";
import { inBounds } from "../../grid";
import {
  canCombatantMeleeReach,
  combatDistanceFeet,
  combatantElevationFeet,
  elevationAt,
  footprintCells,
  hasCombatLineOfEffect,
  hasCombatantLineOfEffect,
  hasTerrain,
  isCombatantAirborne,
} from "../../terrain";
import { canCastSpellInCurrentForm } from "../../transformation";
import type {
  CombatCasterProgressionSnapshot,
  CombatPreparedSpellEntry,
  CombatState,
  Combatant,
  Position,
} from "../../types";
import {
  metamagicCost,
  metamagicSlotAdjustment,
  type DurationMetamagic,
  type DurationMetamagicFeat,
} from "../metamagic";
import {
  activeNegativeLevels,
  effectiveSpellResistance,
  validateMultiTargetPairwiseSpread,
} from "../p1b-rules";
import { isCombatantSilenced } from "../p2-rules";
import { computeSpellRangeFeet } from "../runtime-contract";
import {
  evaluateP7PcControlPolicy,
  evaluateP7TargetImmunity,
  isConstructCreature,
  isDeadOrDestroyed,
  isLivingCreature,
  isMindlessUndead,
  isStrictAnimalCreature,
  isUndeadCreature,
  primaryCreatureTypeKey,
} from "./immunities-and-consent";
import { canonicalizeP7ControlSpellId } from "./specs";
import type {
  P7CastOriginRequest,
  P7CastRequest,
  P7ControlSpellSpec,
  P7PerceptionContext,
  P7PlannedTarget,
  P7RejectionCode,
  P7SlotDebitProposal,
  P7SpellListId,
  P7ValidationFailure,
} from "./types";

/** Erro genérico intencional — impede oráculo entre inimigo oculto e ID inexistente. */
export const P7_GENERIC_UNPERCEIVED_TARGET_ERROR =
  "Alvo inválido ou indisponível para esta conjuração.";

const P7_LIST_IDS = new Set<P7SpellListId>([
  "assassin",
  "bard",
  "cleric",
  "domain:animal",
  "druid",
  "ranger",
  "sorcerer",
  "wizard",
]);

function asP7ListId(raw: string | undefined): P7SpellListId | null {
  if (!raw) return null;
  return P7_LIST_IDS.has(raw as P7SpellListId) ? (raw as P7SpellListId) : null;
}

export function p7Failure(
  code: P7RejectionCode,
  reasonPt: string,
  extra?: { requiresGmArbitration?: boolean; missingPrimitives?: readonly string[] },
): P7ValidationFailure {
  return {
    ok: false,
    code,
    reasonPt,
    consumesSlot: false,
    consumesAction: false,
    ...(extra?.requiresGmArbitration ? { requiresGmArbitration: true } : {}),
    ...(extra?.missingPrimitives ? { missingPrimitives: extra.missingPrimitives } : {}),
  };
}

export function isPerceivedByCaster(
  targetId: string,
  casterId: string,
  perception?: P7PerceptionContext,
): boolean {
  if (!perception) return true;
  if (targetId === casterId) return true;
  if (perception.perceivedCombatantIds instanceof Set) {
    return perception.perceivedCombatantIds.has(targetId);
  }
  return (perception.perceivedCombatantIds as readonly string[]).includes(targetId);
}

export function validateP7CastingImpediments(
  state: CombatState,
  actor: Combatant,
  spec: P7ControlSpellSpec,
  requiresFullRoundAction: boolean,
): { ok: true; deafnessMiscastCheckRequired: boolean } | P7ValidationFailure {
  if (isDeadOrDestroyed(actor) || !canAct(actor)) {
    return p7Failure(
      "ACTOR_CANNOT_ACT",
      `${actor.name} não pode agir neste momento para conjurar ${spec.namePt}.`,
    );
  }

  // Economia de ações (ação padrão vs rodada completa)
  if (requiresFullRoundAction) {
    if (actor.usedFullRound || actor.usedStandard || actor.usedMove) {
      return p7Failure(
        "INSUFFICIENT_ACTION_ECONOMY",
        `${spec.namePt} exige ação de rodada completa disponível neste turno.`,
      );
    }
  } else if (actor.usedStandard || actor.usedFullRound) {
    return p7Failure(
      "INSUFFICIENT_ACTION_ECONOMY",
      `${actor.name} já gastou a ação padrão deste turno.`,
    );
  }

  if (hasCondition(actor, "raging")) {
    return p7Failure(
      "CASTING_IMPEDED_RAGE",
      "Não é possível conjurar magias enquanto estiver em Fúria.",
    );
  }

  if (hasAntimagicSuppressionAt(state, actor)) {
    return p7Failure(
      "CASTING_IMPEDED_ANTIMAGIC",
      "Campo Antimagia impede a conjuração de magias nesta posição.",
    );
  }

  if (spec.components.verbal && isCombatantSilenced(state, actor)) {
    return p7Failure(
      "CASTING_IMPEDED_SILENCE",
      `${spec.namePt} possui componente verbal e não pode ser conjurada dentro de Silêncio.`,
    );
  }

  const formCheck = canCastSpellInCurrentForm(actor);
  if (!formCheck.allowed) {
    return p7Failure(
      "CASTING_IMPEDED_WILD_SHAPE",
      formCheck.reason ?? "Forma atual impede conjuração de magias.",
    );
  }

  const deafnessMiscastCheckRequired =
    spec.components.verbal && hasCondition(actor, "deafened");

  return { ok: true, deafnessMiscastCheckRequired };
}

function validateP7DurationMetamagic(
  actor: Combatant,
  spec: P7ControlSpellSpec,
  listId: P7SpellListId,
  metamagic: DurationMetamagic | undefined,
): { ok: true; slotAdjustment: number; turnUndeadCost: number } | P7ValidationFailure {
  if (!metamagic) return { ok: true, slotAdjustment: 0, turnUndeadCost: 0 };
  const featId: DurationMetamagicFeat = metamagic.featId;

  if (!actor.feats.includes(featId)) {
    return p7Failure("METAMAGIC_INELIGIBLE", `Talento metamágico ${featId} não possuído.`);
  }
  if (featId === "persistent-spell") {
    return p7Failure("METAMAGIC_INELIGIBLE", spec.metamagic.persistentBlockReasonPt);
  }
  if (!spec.metamagic.extendEligible) {
    return p7Failure(
      "METAMAGIC_INELIGIBLE",
      spec.metamagic.extendBlockReasonPt ?? `Estender Magia não se aplica a ${spec.namePt}.`,
    );
  }

  const slotAdj = metamagicSlotAdjustment(featId);
  if (metamagic.paidWithDmm) {
    if (!spec.metamagic.dmmEligibleLists.includes(listId)) {
      return p7Failure(
        "METAMAGIC_INELIGIBLE",
        `Metamagia Divina não se aplica à lista ${listId} para ${spec.namePt}.`,
      );
    }
    const cost = metamagicCost(featId);
    const availableTurn = Math.max(0, actor.turnUndeadRemaining ?? 0);
    if (availableTurn < cost) {
      return p7Failure(
        "METAMAGIC_INELIGIBLE",
        `Metamagia Divina (Estender) exige ${cost} usos de Expulsar/Repreender Mortos-Vivos.`,
      );
    }
    return { ok: true, slotAdjustment: 0, turnUndeadCost: cost };
  }

  return { ok: true, slotAdjustment: slotAdj, turnUndeadCost: 0 };
}

function resolveCasterProgression(
  actor: Combatant,
  listId: P7SpellListId,
): CombatCasterProgressionSnapshot | undefined {
  const baseList = listId.startsWith("domain:") ? "cleric" : listId;
  return actor.casterProgressions?.find((p) => p.listId === baseList);
}

function computeSaveDc(
  actor: Combatant,
  spec: P7ControlSpellSpec,
  nativeCircle: number,
  spellAbility: Combatant["spellAbility"],
): number {
  const effStat = effectiveAbilityBreakdown(actor, spellAbility).score ?? 10;
  const abilityMod = abilityModifier(effStat);
  const focusBonus = actor.spellFocusSchool === spec.school ? 1 : 0;
  return 10 + nativeCircle + abilityMod + focusBonus;
}

/**
 * Valida a origem exata do espaço de magia (`preparedEntryId`, espontâneo, Anyspell, consumível),
 * nível efetivo de conjurador (incluindo penalidade de níveis negativos!), atributo mínimo (`10 + círculo`)
 * e metamagia de duração.
 */
export function validateP7SlotOrigin(
  actor: Combatant,
  spec: P7ControlSpellSpec,
  origin: P7CastOriginRequest,
): { ok: true; proposal: P7SlotDebitProposal } | P7ValidationFailure {
  const negLevels = activeNegativeLevels(actor);

  if (origin.kind === "consumable") {
    const listId = origin.listId ?? (Object.keys(spec.levelsByList)[0] as P7SpellListId);
    const nativeCircle = spec.levelsByList[listId];
    if (nativeCircle === undefined) {
      return p7Failure(
        "SPELL_NOT_ON_LIST",
        `${spec.namePt} não pertence à lista ${listId}.`,
      );
    }
    const cl = Math.max(1, Math.floor(origin.casterLevel));
    const minAbilityMod = Math.floor(nativeCircle / 2);
    const saveDc = origin.saveDcOverride ?? 10 + nativeCircle + minAbilityMod;
    return {
      ok: true,
      proposal: {
        originKind: "consumable",
        listId,
        nativeSpellLevel: nativeCircle,
        effectiveSlotLevel: nativeCircle,
        casterLevel: cl,
        saveDc,
        turnUndeadCost: 0,
        requiresFullRoundAction: spec.completesNextTurn,
        completesNextTurn: spec.completesNextTurn,
      },
    };
  }

  if (origin.kind === "prepared" || origin.kind === "anyspell") {
    const entry: CombatPreparedSpellEntry | undefined = actor.preparedEntries?.find(
      (e) => e.entryId === origin.preparedEntryId,
    );
    if (!entry) {
      return p7Failure(
        "PREPARED_ENTRY_NOT_FOUND",
        "Preparação de magia exata (`preparedEntryId`) não encontrada — sem fallback legado.",
      );
    }
    if (entry.spent) {
      return p7Failure(
        "PREPARED_ENTRY_ALREADY_SPENT",
        "Esta ocorrência preparada da magia já foi gasta.",
      );
    }
    const entryCanonical = canonicalizeP7ControlSpellId(entry.spellId);
    if (entryCanonical !== spec.id) {
      return p7Failure(
        "PREPARED_ENTRY_SPELL_MISMATCH",
        `A preparação selecionada pertence a outra magia (${entry.spellId}), não a ${spec.namePt}.`,
      );
    }

    if (origin.kind === "anyspell") {
      const wizardCircle = spec.levelsByList.wizard;
      const maxAnyspellCircle = entry.viaAnyspell?.anyspellSpellId === "anyspell-greater" ? 5 : 2;
      if (!entry.viaAnyspell || wizardCircle === undefined || wizardCircle > maxAnyspellCircle) {
        return p7Failure(
          "ANYSPELL_INELIGIBLE",
          `${spec.namePt} não é elegível para este preparo de Anyspell (exige magia arcana de Mago ≤ ${maxAnyspellCircle}º círculo).`,
        );
      }
      if (origin.metamagic?.paidWithDmm) {
        return p7Failure(
          "METAMAGIC_INELIGIBLE",
          "Metamagia Divina não pode ser aplicada a magias arcanas preparadas via Anyspell.",
        );
      }
      const listId: P7SpellListId = "wizard";
      const metaCheck = validateP7DurationMetamagic(actor, spec, listId, origin.metamagic);
      if (!metaCheck.ok) return metaCheck;
      const effStat = effectiveAbilityBreakdown(actor, actor.spellAbility).score ?? 0;
      if (effStat < 10 + wizardCircle) {
        return p7Failure(
          "CASTING_ABILITY_TOO_LOW",
          `Atributo de conjuração efetivo (${effStat}) insuficiente para conjurar círculo ${wizardCircle} (mínimo ${10 + wizardCircle}).`,
        );
      }
      const cl = Math.max(1, (actor.casterLevel || 1) - negLevels);
      return {
        ok: true,
        proposal: {
          originKind: "anyspell",
          listId,
          nativeSpellLevel: wizardCircle,
          effectiveSlotLevel: entry.circle,
          casterLevel: cl,
          saveDc: computeSaveDc(actor, spec, wizardCircle, actor.spellAbility),
          preparedEntryId: entry.entryId,
          ...(origin.metamagic ? { metamagic: origin.metamagic } : {}),
          turnUndeadCost: 0,
          requiresFullRoundAction: spec.completesNextTurn,
          completesNextTurn: spec.completesNextTurn,
        },
      };
    }

    const rawList = origin.listId ?? entry.progressionId;
    const listId = asP7ListId(rawList);
    if (!listId) {
      return p7Failure("INVALID_SLOT_ORIGIN", `Lista de conjuração inválida (${rawList}).`);
    }
    const nativeCircle = spec.levelsByList[listId];
    if (nativeCircle === undefined) {
      return p7Failure(
        "SPELL_NOT_ON_LIST",
        `${spec.namePt} não consta na lista ${listId}.`,
      );
    }

    const effectiveMetamagic: DurationMetamagic | undefined =
      origin.metamagic ??
      (entry.preparedMetamagic
        ? { featId: entry.preparedMetamagic.featId, paidWithDmm: false }
        : undefined);
    const metaCheck = validateP7DurationMetamagic(actor, spec, listId, effectiveMetamagic);
    if (!metaCheck.ok) return metaCheck;

    const requiredCircle = nativeCircle + metaCheck.slotAdjustment;
    if (entry.circle < requiredCircle) {
      return p7Failure(
        "INVALID_SLOT_ORIGIN",
        `Espaço preparado de ${entry.circle}º círculo é insuficiente para ${spec.namePt} (exige ${requiredCircle}º).`,
      );
    }

    const prog = resolveCasterProgression(actor, listId);
    const spellAbility = prog?.spellAbility ?? actor.spellAbility;
    const effStat = effectiveAbilityBreakdown(actor, spellAbility).score ?? 0;
    if (effStat < 10 + nativeCircle) {
      return p7Failure(
        "CASTING_ABILITY_TOO_LOW",
        `Atributo de conjuração efetivo (${effStat}) insuficiente para conjurar ${spec.namePt} (exige ≥ ${10 + nativeCircle}).`,
      );
    }

    const baseCl = prog?.casterLevel ?? actor.casterLevel ?? 1;
    const cl = Math.max(1, baseCl - negLevels);
    return {
      ok: true,
      proposal: {
        originKind: "prepared",
        listId,
        nativeSpellLevel: nativeCircle,
        effectiveSlotLevel: entry.circle,
        casterLevel: cl,
        saveDc: computeSaveDc(actor, spec, nativeCircle, spellAbility),
        preparedEntryId: entry.entryId,
        ...(effectiveMetamagic ? { metamagic: effectiveMetamagic } : {}),
        turnUndeadCost: metaCheck.turnUndeadCost,
        requiresFullRoundAction: spec.completesNextTurn,
        completesNextTurn: spec.completesNextTurn,
      },
    };
  }

  // Conjurador espontâneo
  const nativeCircle = spec.levelsByList[origin.listId];
  if (nativeCircle === undefined) {
    return p7Failure(
      "SPELL_NOT_ON_LIST",
      `${spec.namePt} não pertence à lista espontânea ${origin.listId}.`,
    );
  }
  const metaCheck = validateP7DurationMetamagic(actor, spec, origin.listId, origin.metamagic);
  if (!metaCheck.ok) return metaCheck;

  const requiredCircle = nativeCircle + metaCheck.slotAdjustment;
  if (origin.slotLevel < requiredCircle) {
    return p7Failure(
      "SPONTANEOUS_SLOT_UNAVAILABLE",
      `Espaço espontâneo de ${origin.slotLevel}º círculo é insuficiente (exige ${requiredCircle}º).`,
    );
  }

  const slot = actor.spellSlots.find((s) => s.level === origin.slotLevel);
  if (!slot || slot.remaining <= 0) {
    return p7Failure(
      "SPONTANEOUS_SLOT_UNAVAILABLE",
      `Sem espaços espontâneos restantes de ${origin.slotLevel}º círculo.`,
    );
  }

  const prog = resolveCasterProgression(actor, origin.listId);
  const spellAbility = prog?.spellAbility ?? actor.spellAbility;
  const effStat = effectiveAbilityBreakdown(actor, spellAbility).score ?? 0;
  if (effStat < 10 + nativeCircle) {
    return p7Failure(
      "CASTING_ABILITY_TOO_LOW",
      `Atributo de conjuração efetivo (${effStat}) insuficiente para conjurar ${spec.namePt} (exige ≥ ${10 + nativeCircle}).`,
    );
  }

  const baseCl = prog?.casterLevel ?? actor.casterLevel ?? 1;
  const cl = Math.max(1, baseCl - negLevels);
  // SRD 3.5: metamagia em conjuração espontânea aumenta ação padrão para rodada completa
  const requiresFullRoundAction = spec.completesNextTurn || Boolean(origin.metamagic);

  return {
    ok: true,
    proposal: {
      originKind: "spontaneous",
      listId: origin.listId,
      nativeSpellLevel: nativeCircle,
      effectiveSlotLevel: origin.slotLevel,
      casterLevel: cl,
      saveDc: computeSaveDc(actor, spec, nativeCircle, spellAbility),
      spontaneousSlotLevel: origin.slotLevel,
      ...(origin.metamagic ? { metamagic: origin.metamagic } : {}),
      turnUndeadCost: metaCheck.turnUndeadCost,
      requiresFullRoundAction,
      completesNextTurn: spec.completesNextTurn,
    },
  };
}

/** Calcula CA de toque efetiva (10 + DES efetiva + deflexão + esquiva + tamanho; sem armadura/escudo/AN). */
export function computeP7TouchAc(target: Combatant): number {
  const helpless =
    hasCondition(target, "helpless") ||
    hasCondition(target, "paralyzed") ||
    hasCondition(target, "sleeping") ||
    hasCondition(target, "unconscious");
  const effDex = helpless ? 0 : (effectiveAbilityBreakdown(target, "dex").score ?? 10);
  const dexMod = helpless ? -5 : target.flatFooted ? Math.min(0, abilityModifier(effDex)) : abilityModifier(effDex);
  const sizeMod = SIZE_AC_MOD[target.size] ?? 0;
  const deflection = Math.max(0, target.deflection ?? 0);
  const dodge = target.flatFooted || helpless ? 0 : Math.max(0, target.dodge ?? 0);
  const proneAdjust = hasCondition(target, "prone") ? 0 : 0; // ajuste melee/ranged tratado na jogada de ataque
  return 10 + dexMod + sizeMod + deflection + dodge + proneAdjust;
}

/** Calcula bônus de ataque de toque (corpo a corpo = BBA + FOR + tamanho; distância = BBA + DES + tamanho; inclui penalidades ativas). */
export function computeP7TouchAttackBonus(
  actor: Combatant,
  attackKind: "melee-touch" | "ranged-touch",
): number {
  const stat = attackKind === "melee-touch" ? "str" : "dex";
  const effStat = effectiveAbilityBreakdown(actor, stat).score ?? 10;
  const statMod = abilityModifier(effStat);
  const sizeMod = SIZE_AC_MOD[actor.size] ?? 0;
  const fearPen =
    hasCondition(actor, "shaken") ||
    hasCondition(actor, "frightened") ||
    hasCondition(actor, "panicked")
      ? -2
      : 0;
  const pronePen = attackKind === "melee-touch" && hasCondition(actor, "prone") ? -4 : 0;
  const negPen = -activeNegativeLevels(actor);
  let effectBonus = 0;
  for (const eff of actor.activeEffects ?? []) {
    if (eff.attackBonus) effectBonus += eff.attackBonus;
    if (attackKind === "melee-touch" && eff.meleeAttackBonus) effectBonus += eff.meleeAttackBonus;
  }
  return actor.bab + statMod + sizeMod + fearPen + pronePen + negPen + effectBonus;
}

/** Calcula limite máximo de alvos SRD 3.5 para magias multi-alvo (`halt-undead`: 3; `scare`: `floor(CL/3)`). */
export function computeP7MaxTargets(spec: P7ControlSpellSpec, casterLevel: number): number | null {
  const cl = Math.max(1, Math.floor(casterLevel));
  if (spec.targeting.mode === "cone-burst" || spec.targeting.mode === "hd-burst") return null;
  if (spec.targeting.mode === "single-creature") return 1;
  if (spec.targeting.fixedMaxTargets !== undefined) return spec.targeting.fixedMaxTargets;
  const div = Math.max(1, spec.targeting.targetsPerClDivisor ?? 1);
  if (
    spec.targeting.minCasterLevelForOneTarget !== undefined &&
    cl < spec.targeting.minCasterLevelForOneTarget
  ) {
    return 0;
  }
  return Math.floor(cl / div);
}

/**
 * Coleta TODAS as criaturas vivas/não-mortas no cone 3D (`waves-of-fatigue` 30 pés, `waves-of-exhaustion` 60 pés).
 * - Jamais poupa aliados dentro do cone (exclui apenas o conjurador).
 * - Respeita LoE 3D, alcance 3D, footprint e abertura vertical ±45° em terreno 3D/voo.
 * - Inclui inimigos ocultos no cálculo autoritativo do host (filtrados depois em `projection.ts`).
 */
export function collectP7ConeTargets(
  state: CombatState,
  actor: Combatant,
  towardPos: Position,
  coneLengthFeet: number,
  towardElevationFeet?: number,
): Combatant[] {
  const actorElev = combatantElevationFeet(state.map, actor);
  const focusElev = towardElevationFeet ?? elevationAt(state.map, towardPos);
  const use3d =
    hasTerrain(state.map) || isCombatantAirborne(state.map, actor) || towardElevationFeet !== undefined;

  const victims: Combatant[] = [];
  for (const unit of state.combatants) {
    if (unit.id === actor.id) continue;
    if (isDeadOrDestroyed(unit)) continue;

    const cells = footprintCells(unit.position, unit.size);
    const inHorizCone = cells.some((cell) =>
      inConeArea(actor.position, towardPos, cell, coneLengthFeet),
    );
    if (!inHorizCone) continue;

    if (combatDistanceFeet(state, actor, unit) > coneLengthFeet + 1e-6) continue;
    if (!hasCombatantLineOfEffect(state, actor, unit)) continue;

    if (use3d) {
      const unitElev = combatantElevationFeet(state.map, unit);
      const horizFeet = Math.max(
        5,
        Math.hypot((unit.position.x - actor.position.x) * 5, (unit.position.y - actor.position.y) * 5),
      );
      const focusHorizFeet = Math.max(
        5,
        Math.hypot((towardPos.x - actor.position.x) * 5, (towardPos.y - actor.position.y) * 5),
      );
      const aimSlope = (focusElev - actorElev) / focusHorizFeet;
      const expectedElevAtUnit = actorElev + aimSlope * horizFeet;
      // Cone 3D SRD: abertura vertical de ±45° em torno do eixo do cone
      if (Math.abs(unitElev - expectedElevAtUnit) > horizFeet + 5) continue;
    }

    victims.push(unit);
  }

  victims.sort((a, b) => {
    const da = combatDistanceFeet(state, actor, a);
    const db = combatDistanceFeet(state, actor, b);
    return da - db || a.id.localeCompare(b.id);
  });

  return victims;
}

function distanceFromOrigin3D(
  state: CombatState,
  origin: Position,
  originElev: number,
  unit: Combatant,
): number {
  const unitElev = combatantElevationFeet(state.map, unit);
  const cells = footprintCells(unit.position, unit.size);
  let best = Number.POSITIVE_INFINITY;
  for (const c of cells) {
    const dx = Math.abs(c.x - origin.x) * 5;
    const dy = Math.abs(c.y - origin.y) * 5;
    const dz = Math.abs(unitElev - originElev);
    const d = Math.hypot(dx, dy, dz);
    if (d < best) best = d;
  }
  return best;
}

/**
 * Alocação SRD 3.5 de 10 DV para `deep-slumber` (espelhando `sleep-allocation.ts`):
 * - Exclui ANTES da alocação: mortos, inconscientes, adormecidos, mortos-vivos, constructos,
 *   DV desconhecido (`hitDiceCount` ausente/inválido), fora de 10 pés 3D ou sem LoE do ponto de origem.
 * - Ordena por MENOR DV primeiro → mais próximo em 3D do ponto de origem → ID estável.
 * - Seleciona enquanto couber no orçamento de 10 DV (DV sobrando menor que o próximo alvo é desperdiçado).
 * - Imunidades pós-alocação (elfo, meio-elfo, dragão, Mente em Branco, limo/planta/inseto)
 *   CONSOMEM orçamento de DV sem realocar para outros alvos (regra SRD literal).
 * - Aliados na área NÃO são poupados.
 */
export function allocateDeepSlumberTargets(input: {
  state: CombatState;
  origin: Position;
  originElevationFeet?: number;
  radiusFeet?: number;
  hdBudget?: number;
}): {
  selected: Combatant[];
  spentHd: number;
  remainingHd: number;
} {
  const { state, origin } = input;
  const originElev = input.originElevationFeet ?? elevationAt(state.map, origin);
  const radius = input.radiusFeet ?? 10;
  let budget = input.hdBudget ?? 10;

  const eligible = state.combatants
    .filter((c) => {
      if (isDeadOrDestroyed(c)) return false;
      if (hasCondition(c, "unconscious") || hasCondition(c, "sleeping")) return false;
      if (isUndeadCreature(c) || isConstructCreature(c)) return false;
      if (typeof c.hitDiceCount !== "number" || !Number.isFinite(c.hitDiceCount) || c.hitDiceCount <= 0) {
        return false;
      }
      if (distanceFromOrigin3D(state, origin, originElev, c) > radius + 1e-6) return false;
      const cElev = combatantElevationFeet(state.map, c);
      return hasCombatLineOfEffect(state, origin, c.position, "medium", c.size, originElev, cElev);
    })
    .sort((a, b) => {
      const hdDiff = a.hitDiceCount! - b.hitDiceCount!;
      if (Math.abs(hdDiff) > 1e-9) return hdDiff;
      const da = distanceFromOrigin3D(state, origin, originElev, a);
      const db = distanceFromOrigin3D(state, origin, originElev, b);
      if (Math.abs(da - db) > 1e-9) return da - db;
      return a.id.localeCompare(b.id);
    });

  const selected: Combatant[] = [];
  let spentHd = 0;
  for (const unit of eligible) {
    const hd = unit.hitDiceCount!;
    if (hd > budget + 1e-9) break;
    budget -= hd;
    spentHd += hd;
    selected.push(unit);
  }

  return {
    selected,
    spentHd: Number(spentHd.toFixed(4)),
    remainingHd: Number(Math.max(0, budget).toFixed(4)),
  };
}

function classifyBranch(target: Combatant): P7PlannedTarget["targetBranch"] {
  if (isUndeadCreature(target)) return "undead";
  if (isConstructCreature(target)) return "construct";
  if (isStrictAnimalCreature(target)) return "animal";
  if (isLivingCreature(target)) return "living";
  return "other";
}

function buildPlannedTarget(input: {
  state: CombatState;
  actor: Combatant;
  target: Combatant;
  spec: P7ControlSpellSpec;
  saveDc: number;
  perceivedByCaster: boolean;
  request: P7CastRequest;
  hdAllocated?: boolean;
}): P7PlannedTarget {
  const { state, actor, target, spec, saveDc, perceivedByCaster, request, hdAllocated } = input;
  const dist = combatDistanceFeet(state, actor, target);
  const immunity = evaluateP7TargetImmunity({
    state,
    actor,
    target,
    spec,
    curseChoice: request.curseChoice,
  });
  const pcControlPolicy = evaluateP7PcControlPolicy({
    actor,
    target,
    spec,
    consent: request.pcControlConsent,
  });

  const targetInAmf = hasAntimagicSuppressionAt(state, target);
  const effectiveSr = spec.spellResistance
    ? effectiveSpellResistance(target, { inAntimagic: targetInAmf })
    : 0;

  const isTargetWilling = target.team === actor.team && target.id === actor.id;
  const requiresTouchAttack =
    !immunity.immune &&
    spec.attack.kind !== "none" &&
    !(spec.attack.autoHitsWilling && isTargetWilling);

  const touchAttackKind = spec.attack.kind === "none" ? undefined : spec.attack.kind;
  const touchAttackBonus =
    requiresTouchAttack && touchAttackKind
      ? computeP7TouchAttackBonus(actor, touchAttackKind)
      : undefined;
  const touchAc = requiresTouchAttack ? computeP7TouchAc(target) : undefined;

  const requiresSrCheck = !immunity.immune && spec.spellResistance && effectiveSr > 0;

  // Determinação exata de TR por magia/ramo
  let requiresSave = false;
  let saveType = spec.save.saveType;
  let contextualSaveBonus: { label: string; value: number } | undefined;

  if (!immunity.immune) {
    if (spec.id === "halt-undead") {
      requiresSave = !isMindlessUndead(target);
      saveType = requiresSave ? "will" : undefined;
    } else if (spec.id === "chill-touch") {
      if (isUndeadCreature(target)) {
        requiresSave = true;
        saveType = "will";
      } else if (immunity.partialImmunityKind === "str-damage-only") {
        // Imune a dano de FOR: apenas 1d6 energia negativa (sem TR)
        requiresSave = false;
        saveType = undefined;
      } else {
        requiresSave = true;
        saveType = "fort";
      }
    } else if (spec.save.kind !== "none" && spec.save.saveType) {
      requiresSave = true;
      saveType = spec.save.saveType;
      if (spec.id === "hideous-laughter" && spec.save.differentTypeBonus) {
        const actorType = primaryCreatureTypeKey(actor);
        const targetType = primaryCreatureTypeKey(target);
        if (actorType !== targetType) {
          contextualSaveBonus = {
            label: "tipo de criatura diferente",
            value: spec.save.differentTypeBonus,
          };
        }
      }
    }
  }

  return {
    targetId: target.id,
    targetName: target.name,
    isAlly: target.team === actor.team && target.id !== actor.id,
    isRealPc: Boolean(target.ownerId) || target.kind === "pc",
    perceivedByCaster,
    distanceFeet: dist,
    targetBranch: classifyBranch(target),
    ...(target.hitDiceCount !== undefined ? { hitDiceCount: target.hitDiceCount } : {}),
    ...(hdAllocated !== undefined ? { hdAllocated } : {}),
    immunity,
    pcControlPolicy,
    effectiveSr,
    requiresTouchAttack,
    ...(touchAttackKind ? { touchAttackKind } : {}),
    ...(touchAttackBonus !== undefined ? { touchAttackBonus } : {}),
    ...(touchAc !== undefined ? { touchAc } : {}),
    requiresSrCheck,
    requiresSave,
    ...(saveType ? { saveType } : {}),
    ...(requiresSave ? { saveDc } : {}),
    ...(contextualSaveBonus ? { contextualSaveBonus } : {}),
    requiresHumanPlayerSave: requiresSave && pcControlPolicy.requiresHumanPlayerSave,
  };
}

export interface P7ResolvedTargeting {
  ok: true;
  targets: P7PlannedTarget[];
  friendlyFireWarning: boolean;
  friendlyFireAllyIds: string[];
  areaOrigin?: Position;
  areaOriginElevationFeet?: number;
  hdAllocationSummary?: {
    totalBudget: number;
    spentHd: number;
    remainingHd: number;
    includesHiddenTarget: boolean;
  };
}

/**
 * Resolve e valida alvos/áreas em 3D para todas as 12 magias de P7-CONTROLE/DEBUFFS:
 * - Zero oráculo sobre inimigos ocultos (retorna `P7_GENERIC_UNPERCEIVED_TARGET_ERROR`).
 * - Aplica política fail-closed de consentimento PvP sobre PCs reais antes de gastar slot.
 * - Valida alcance 3D, LoE 3D, dispersão par-a-par <= 30 pés, tipo estrito (`animal`/`undead`),
 *   cones 3D com aviso de fogo amigo e alocação de 10 DV de `deep-slumber`.
 */
export function resolveP7Targets(input: {
  request: P7CastRequest;
  actor: Combatant;
  spec: P7ControlSpellSpec;
  casterLevel: number;
  saveDc: number;
}): P7ResolvedTargeting | P7ValidationFailure {
  const { request, actor, spec, casterLevel, saveDc } = input;
  const { state } = request;
  const maxRangeFeet = computeSpellRangeFeet(spec.rangeSpec, spec.rangeSpec.baseFeet ?? 5, casterLevel);

  // 1. Área em cone 3D (`waves-of-fatigue`, `waves-of-exhaustion`)
  if (spec.targeting.mode === "cone-burst") {
    if (!request.destination) {
      return p7Failure(
        "MISSING_DESTINATION",
        `${spec.namePt} exige ponto de direção para o cone de ${Math.round((spec.targeting.coneLengthFeet ?? 30) * 0.3)} m.`,
      );
    }
    if (!inBounds(request.destination, state.map)) {
      return p7Failure("INVALID_DESTINATION", "Ponto de direção fora dos limites do mapa.");
    }
    if (request.destination.x === actor.position.x && request.destination.y === actor.position.y) {
      return p7Failure(
        "INVALID_DESTINATION",
        "Escolha uma célula distinta da posição do conjurador para orientar o cone.",
      );
    }

    const coneLen = spec.targeting.coneLengthFeet ?? 30;
    const rawTargets = collectP7ConeTargets(
      state,
      actor,
      request.destination,
      coneLen,
      request.destinationElevationFeet,
    );

    const planned: P7PlannedTarget[] = [];
    for (const unit of rawTargets) {
      const perceived = isPerceivedByCaster(unit.id, actor.id, request.perception);
      const pt = buildPlannedTarget({
        state,
        actor,
        target: unit,
        spec,
        saveDc,
        perceivedByCaster: perceived,
        request,
      });
      if (!pt.pcControlPolicy.allowed) {
        return p7Failure(
          "PC_MENTAL_CONTROL_CONSENT_REQUIRED",
          pt.pcControlPolicy.rejectionReasonPt ?? "Consentimento necessário para controle sobre PC.",
          { requiresGmArbitration: true },
        );
      }
      planned.push(pt);
    }

    const friendlyAllies = planned.filter((t) => t.isAlly).map((t) => t.targetId);
    return {
      ok: true,
      targets: planned,
      friendlyFireWarning: friendlyAllies.length > 0,
      friendlyFireAllyIds: friendlyAllies,
      areaOrigin: actor.position,
      areaOriginElevationFeet: combatantElevationFeet(state.map, actor),
    };
  }

  // 2. Explosão 3D por orçamento de DV (`deep-slumber`: 10 pés, 10 DV)
  if (spec.targeting.mode === "hd-burst") {
    if (!request.destination) {
      return p7Failure("MISSING_DESTINATION", `${spec.namePt} exige ponto de origem da explosão.`);
    }
    if (!inBounds(request.destination, state.map)) {
      return p7Failure("INVALID_DESTINATION", "Ponto de origem fora dos limites do mapa.");
    }
    const actorElev = combatantElevationFeet(state.map, actor);
    const destElev = request.destinationElevationFeet ?? elevationAt(state.map, request.destination);
    const dx = Math.abs(request.destination.x - actor.position.x) * 5;
    const dy = Math.abs(request.destination.y - actor.position.y) * 5;
    const dz = Math.abs(destElev - actorElev);
    const originDist = Math.hypot(dx, dy, dz);
    if (originDist > maxRangeFeet + 1e-6) {
      return p7Failure(
        "TARGET_OUT_OF_RANGE",
        `Ponto de origem fora do alcance de ${spec.namePt} (máx. ${Math.round(maxRangeFeet * 0.3)} m).`,
      );
    }
    if (
      !hasCombatLineOfEffect(
        state,
        actor.position,
        request.destination,
        actor.size,
        "medium",
        actorElev,
        destElev,
      )
    ) {
      return p7Failure("NO_LINE_OF_EFFECT", "Sem Linha de Efeito até o ponto de origem escolhido.");
    }

    const budget = spec.targeting.hdBudget ?? 10;
    const alloc = allocateDeepSlumberTargets({
      state,
      origin: request.destination,
      originElevationFeet: destElev,
      radiusFeet: spec.targeting.burstRadiusFeet ?? 10,
      hdBudget: budget,
    });

    const planned: P7PlannedTarget[] = [];
    let includesHiddenTarget = false;
    for (const unit of alloc.selected) {
      const perceived = isPerceivedByCaster(unit.id, actor.id, request.perception);
      if (!perceived) includesHiddenTarget = true;
      const pt = buildPlannedTarget({
        state,
        actor,
        target: unit,
        spec,
        saveDc,
        perceivedByCaster: perceived,
        request,
        hdAllocated: true,
      });
      if (!pt.pcControlPolicy.allowed) {
        return p7Failure(
          "PC_MENTAL_CONTROL_CONSENT_REQUIRED",
          pt.pcControlPolicy.rejectionReasonPt ?? "Consentimento necessário para controle sobre PC.",
          { requiresGmArbitration: true },
        );
      }
      planned.push(pt);
    }

    const friendlyAllies = planned.filter((t) => t.isAlly).map((t) => t.targetId);
    return {
      ok: true,
      targets: planned,
      friendlyFireWarning: friendlyAllies.length > 0,
      friendlyFireAllyIds: friendlyAllies,
      areaOrigin: request.destination,
      areaOriginElevationFeet: destElev,
      hdAllocationSummary: {
        totalBudget: budget,
        spentHd: alloc.spentHd,
        remainingHd: alloc.remainingHd,
        includesHiddenTarget,
      },
    };
  }

  // 3. Alvo único ou Multi-alvo explícito
  const requestedIds =
    spec.targeting.mode === "multi-creature"
      ? [...new Set((request.targetIds ?? (request.targetId ? [request.targetId] : [])).filter(Boolean))]
      : request.targetId
        ? [request.targetId]
        : [];

  if (requestedIds.length === 0) {
    return p7Failure("MISSING_TARGET", `${spec.namePt} exige ao menos um alvo selecionado.`);
  }

  const maxTargets = computeP7MaxTargets(spec, casterLevel);
  if (maxTargets !== null && requestedIds.length > maxTargets) {
    return p7Failure(
      "TOO_MANY_TARGETS",
      `${spec.namePt} permite no máximo ${maxTargets} alvo(s) neste nível de conjurador (${requestedIds.length} selecionados).`,
    );
  }

  const resolvedUnits: Combatant[] = [];
  for (const tid of requestedIds) {
    const unit = state.combatants.find((c) => c.id === tid);
    const perceived = unit ? isPerceivedByCaster(unit.id, actor.id, request.perception) : false;
    if (!unit || !perceived || isDeadOrDestroyed(unit)) {
      return p7Failure("UNPERCEIVED_OR_INVALID_TARGET", P7_GENERIC_UNPERCEIVED_TARGET_ERROR);
    }
    resolvedUnits.push(unit);
  }

  // Pré-validação de tipo estrito ANTES de gastar slot (`hold-animal`, `halt-undead`, `scare`, `touch-of-idiocy`, `ray-of-exhaustion`)
  for (const unit of resolvedUnits) {
    if (spec.targeting.requiredCreatureType === "animal" && !isStrictAnimalCreature(unit)) {
      return p7Failure(
        "INVALID_CREATURE_TYPE",
        `${spec.namePt} só pode ter como alvo criaturas do tipo Animal (${unit.name} não é um Animal).`,
      );
    }
    if (spec.targeting.requiredCreatureType === "undead" && !isUndeadCreature(unit)) {
      return p7Failure(
        "INVALID_CREATURE_TYPE",
        `${spec.namePt} só pode ter como alvo mortos-vivos (${unit.name} não é um morto-vivo).`,
      );
    }
    if (spec.targeting.livingOnly && !isLivingCreature(unit)) {
      return p7Failure(
        "INVALID_CREATURE_TYPE",
        `${spec.namePt} afeta apenas criaturas vivas (${unit.name} não é criatura viva).`,
      );
    }
  }

  // Alcance 3D e Linha de Efeito 3D
  for (const unit of resolvedUnits) {
    if (spec.rangeSpec.kind === "touch") {
      const reachFeet = Math.max(5, actor.reachFeet || 5);
      const inTouchReach =
        unit.id === actor.id ||
        canCombatantMeleeReach(state, actor, unit, reachFeet) ||
        combatDistanceFeet(state, actor, unit) <= reachFeet + 1e-6;
      if (!inTouchReach) {
        return p7Failure(
          "TARGET_OUT_OF_RANGE",
          `${unit.name} está fora do alcance de toque (${Math.round(reachFeet * 0.3)} m).`,
        );
      }
    } else {
      const dist = combatDistanceFeet(state, actor, unit);
      if (dist > maxRangeFeet + 1e-6) {
        return p7Failure(
          "TARGET_OUT_OF_RANGE",
          `${unit.name} está fora do alcance de ${spec.namePt} (${Math.round(dist * 0.3)} m > ${Math.round(maxRangeFeet * 0.3)} m).`,
        );
      }
    }

    if (unit.id !== actor.id && !hasCombatantLineOfEffect(state, actor, unit)) {
      return p7Failure("NO_LINE_OF_EFFECT", `Sem Linha de Efeito até ${unit.name}.`);
    }
  }

  // Dispersão par-a-par <= 30 pés em 3D (`halt-undead`, `scare`)
  if (spec.targeting.maxPairwiseSpreadFeet && resolvedUnits.length > 1) {
    const spreadErr = validateMultiTargetPairwiseSpread(
      state,
      resolvedUnits,
      spec.targeting.maxPairwiseSpreadFeet,
    );
    if (spreadErr) {
      return p7Failure("PAIRWISE_SPREAD_EXCEEDED", spreadErr);
    }
  }

  const planned: P7PlannedTarget[] = [];
  for (const unit of resolvedUnits) {
    const pt = buildPlannedTarget({
      state,
      actor,
      target: unit,
      spec,
      saveDc,
      perceivedByCaster: true,
      request,
    });
    if (!pt.pcControlPolicy.allowed) {
      return p7Failure(
        "PC_MENTAL_CONTROL_CONSENT_REQUIRED",
        pt.pcControlPolicy.rejectionReasonPt ?? "Consentimento necessário para controle sobre PC.",
        { requiresGmArbitration: true },
      );
    }
    planned.push(pt);
  }

  const friendlyAllies = planned.filter((t) => t.isAlly).map((t) => t.targetId);
  return {
    ok: true,
    targets: planned,
    friendlyFireWarning: friendlyAllies.length > 0,
    friendlyFireAllyIds: friendlyAllies,
  };
}
