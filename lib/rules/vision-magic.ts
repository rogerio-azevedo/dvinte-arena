import { combatantElevationFeet, combatDistanceFeet, hasCombatLineOfEffect } from "./terrain";
import type { ActiveEffect, Combatant, CombatState } from "./types";

/** Apenas leitura: não dissipa nem altera o relógio do efeito. */
export function isVisionEffectActive(effect: ActiveEffect): boolean {
  return !(typeof effect.remainingRounds === "number" && effect.remainingRounds <= 0) &&
    !(typeof effect.remainingSeconds === "number" && effect.remainingSeconds <= 0);
}

/**
 * Campo Antimagia já adjudicado/gravado pelo motor. Emanacão com alcance 3D e
 * linha de efeito física, sem inferir pela aparência ou pelo nome da criatura.
 * Este resolvedor é exclusivo da percepção: não altera movimento/voo.
 */
export function visionMagicSuppressedAt(state: Pick<CombatState,"map"|"combatants">,
  target: Pick<Combatant,"position"|"size"|"flight">): boolean {
  const targetElevation= combatantElevationFeet(state.map,target);
  return state.combatants.some(caster => {
    if (caster.conditions.includes("dead") || caster.hp<=-10) return false;
    const radii=(caster.activeEffects??[]).filter(e=>isVisionEffectActive(e))
      .map(e=>e.antimagicFieldRadiusFeet??0);
    const range=Math.max(0,...radii);
    return range>0 && combatDistanceFeet(state,caster,target)<=range &&
      hasCombatLineOfEffect(state,caster.position,target.position,caster.size,target.size,
        combatantElevationFeet(state.map,caster),targetElevation);
  });
}
