import { hasActiveMajorCloak } from "../equipment-property-runtime/major-cloak-runtime";
import { abilityModifier, SIZE_AC_MOD } from "../character";
import { hasCondition } from "../conditions";
import { distanceFeet, inBounds, keyOf } from "../grid";
import {
  combatDistanceFeet,
  combatantElevationFeet,
  footprintCells,
  hasCombatLineOfEffect,
  hasCombatantLineOfSight,
} from "../terrain";
import { isVisionEffectActive, visionMagicSuppressedAt } from "../vision-magic";
import { effectiveAbilityScore } from "../combat/maneuvers";
import { hasFreedomOfMovement } from "./p1a-rules";
import type {
  ActiveEffect,
  ArenaMap,
  CheckSpec,
  CombatState,
  CombatZone,
  CombatZoneKind,
  Combatant,
  DamageType,
  Position,
  Size,
} from "../types";
import type { SpellDef } from "./catalog";

export const P2_FOG_ZONE_KINDS: ReadonlySet<CombatZoneKind> = new Set([
  "obscuring-mist",
  "fog-cloud",
  "solid-fog",
  "sleet-storm",
]);

export const P2_POINT_CAST_SPELL_IDS: ReadonlySet<string> = new Set([
  "glitterdust",
  "silence",
  "fog-cloud",
  "solid-fog",
  "sleet-storm",
]);

export function isFogVisionZoneKind(kind: CombatZoneKind): boolean {
  return P2_FOG_ZONE_KINDS.has(kind);
}

/** Verifica se uma célula específica está suprimida por um Campo Antimagia ativo com LoE. */
export function isCellSuppressedByAntimagic(
  state: Pick<CombatState, "map" | "combatants">,
  cell: Position,
  elevationFeet = 0,
): boolean {
  return state.combatants.some((caster) => {
    if (caster.conditions.includes("dead") || caster.hp <= -10) return false;
    const radii = (caster.activeEffects ?? [])
      .filter((e) => isVisionEffectActive(e))
      .map((e) => e.antimagicFieldRadiusFeet ?? 0);
    const range = Math.max(0, ...radii);
    if (range <= 0) return false;
    const casterElev = combatantElevationFeet(state.map, caster);
    const dist = Math.min(
      ...footprintCells(caster.position, caster.size).map((from) =>
        Math.hypot(distanceFeet(from, cell), Math.abs(casterElev - elevationFeet)),
      ),
    );
    return (
      dist <= range &&
      hasCombatLineOfEffect(
        state,
        caster.position,
        cell,
        caster.size,
        "medium",
        casterElev,
        elevationFeet,
      )
    );
  });
}

/** Calcula células efetivas de uma zona (suporta Silêncio ancorado em criatura móvel e supressão AMF). */
export function getEffectiveZoneCells(
  state: Pick<CombatState, "map" | "combatants" | "round">,
  zone: CombatZone,
): string[] {
  if (zone.expiresRound < state.round) return [];
  if (zone.anchorActorId) {
    const anchor = state.combatants.find((c) => c.id === zone.anchorActorId);
    if (!anchor) return [];
    // Emanação ancorada em criatura suprimida enquanto o portador estiver dentro de Campo Antimagia
    if (visionMagicSuppressedAt(state, anchor)) return [];
    const radius = zone.radiusFeet ?? 20;
    const cells: string[] = [];
    const anchorElev = combatantElevationFeet(state.map, anchor);
    for (let y = 0; y < state.map.height; y += 1) {
      for (let x = 0; x < state.map.width; x += 1) {
        const pos = { x, y };
        if (distanceFeet(anchor.position, pos) > radius) continue;
        if (
          !hasCombatLineOfEffect(
            state,
            anchor.position,
            pos,
            anchor.size,
            "medium",
            anchorElev,
            0,
          )
        ) {
          continue;
        }
        if (zone.dispellable !== false && isCellSuppressedByAntimagic(state, pos, 0)) continue;
        cells.push(keyOf(pos));
      }
    }
    return cells;
  }

  // Zonas estacionárias mágicas (Silêncio em ponto, Névoas, Tempestade de Saraiva):
  // células sobrepostas a Campo Antimagia ficam temporariamente suprimidas sem dissipar a zona.
  const isMagicalZone = Boolean(zone.spellId || zone.dispellable);
  if (!isMagicalZone) return zone.cells;
  if (zone.origin && zone.kind === "silence" && isCellSuppressedByAntimagic(state, zone.origin, 0)) {
    return [];
  }
  return zone.cells.filter((cellKey) => {
    const [sx, sy] = cellKey.split(",").map(Number);
    if (!Number.isInteger(sx) || !Number.isInteger(sy)) return false;
    return !isCellSuppressedByAntimagic(state, { x: sx, y: sy }, 0);
  });
}

export function getActiveZonesAtPosition(
  state: Pick<CombatState, "map" | "combatants" | "round" | "zones">,
  pos: Position,
  size: Size = "medium",
  elevationFeet = 0,
): CombatZone[] {
  if (!state.zones?.length) return [];
  const footprint = new Set(footprintCells(pos, size).map((cell) => keyOf(cell)));
  const out: CombatZone[] = [];
  for (const zone of state.zones) {
    if (zone.expiresRound < state.round) continue;
    // Altura padrão de névoas / Sleet Storm: 20 pés; criaturas voando acima não estão dentro
    if (typeof zone.heightFeet === "number" && elevationFeet >= zone.heightFeet) continue;
    const cells = getEffectiveZoneCells(state, zone);
    if (cells.some((c) => footprint.has(c))) {
      out.push(zone);
    }
  }
  return out;
}

/** True quando o combatente está dentro de uma emanação ativa de Silêncio mágico. */
export function isCombatantSilenced(
  state: Pick<CombatState, "map" | "combatants" | "round" | "zones">,
  actor: Pick<Combatant, "position" | "size" | "flight">,
): boolean {
  const elev = combatantElevationFeet(state.map, actor);
  return getActiveZonesAtPosition(state, actor.position, actor.size, elev).some(
    (z) => z.kind === "silence",
  );
}

/** SRD 3.5: dentro de Silêncio, nenhuma magia com componente verbal pode ser conjurada. */
export function isSpellBlockedBySilence(
  state: Pick<CombatState, "map" | "combatants" | "round" | "zones">,
  actor: Pick<Combatant, "position" | "size" | "flight">,
  spell: Pick<SpellDef, "components">,
): boolean {
  if (spell.components?.verbal === false) return false;
  return isCombatantSilenced(state, actor);
}

/** SRD 3.5: Silêncio protege completamente contra ataques e dano sônicos. */
export function isSonicDamageBlockedBySilence(
  state: Pick<CombatState, "map" | "combatants" | "round" | "zones">,
  target: Pick<Combatant, "position" | "size" | "flight">,
): boolean {
  return isCombatantSilenced(state, target);
}

/** True quando a criatura está em Névoa Sólida sem Movimentação Livre. */
export function isCombatantInSolidFog(
  state: Pick<CombatState, "map" | "combatants" | "round" | "zones">,
  actor: Combatant,
): boolean {
  if (hasFreedomOfMovement(actor)) return false;
  const elev = combatantElevationFeet(state.map, actor);
  return getActiveZonesAtPosition(state, actor.position, actor.size, elev).some(
    (z) => z.kind === "solid-fog",
  );
}

/** True quando qualquer ponto do segmento atravessa Névoa Sólida (impede ataques de armas à distância comuns). */
export function doesRangedLineCrossSolidFog(
  state: Pick<CombatState, "map" | "combatants" | "round" | "zones">,
  from: Position,
  to: Position,
): boolean {
  if (!state.zones?.length) return false;
  const solidCells = new Set<string>();
  for (const zone of state.zones) {
    if (zone.kind !== "solid-fog" || zone.expiresRound < state.round) continue;
    for (const c of getEffectiveZoneCells(state, zone)) solidCells.add(c);
  }
  if (solidCells.size === 0) return false;
  const line = traceDiscreteLine(from, to);
  return line.some((p) => solidCells.has(keyOf(p)));
}

/** True quando a célula está em Tempestade de Saraiva (Sleet Storm) e a criatura está no solo (< 20 pés). */
export function isCellInSleetStorm(
  state: Pick<CombatState, "map" | "combatants" | "round" | "zones">,
  pos: Position,
  size: Size = "medium",
  elevationFeet = 0,
): boolean {
  return getActiveZonesAtPosition(state, pos, size, elevationFeet).some(
    (z) => z.kind === "sleet-storm",
  );
}

/** Modificador canônico de Equilíbrio (Balance) para atravessar Sleet Storm (DES − penalidade de armadura). */
export function sleetStormBalanceModifier(actor: Combatant): number {
  const dexMod = abilityModifier(effectiveAbilityScore(actor, "dex"));
  const acp = actor.meldedEquipment ? 0 : Math.abs(actor.armorCheckPenalty ?? 0);
  const fearPenalty =
    hasCondition(actor, "shaken") ||
    hasCondition(actor, "frightened") ||
    hasCondition(actor, "panicked")
      ? -2
      : 0;
  return dexMod - acp + fearPenalty;
}

/** SRD 3.5 Solid Fog: cada 10 pés (3 m) de névoa atravessados reduz dano de queda em 1d6 (até 2d6 para 20 pés de altura). */
export function solidFogFallDamageReductionDice(
  state: Pick<CombatState, "map" | "combatants" | "round" | "zones">,
  landingPos: Position,
  size: Size,
  fallDistanceFeet: number,
): number {
  if (fallDistanceFeet < 10) return 0;
  const zones = getActiveZonesAtPosition(state, landingPos, size, 0).filter(
    (z) => z.kind === "solid-fog",
  );
  if (zones.length === 0) return 0;
  const maxHeight = Math.max(...zones.map((z) => z.heightFeet ?? 20));
  const vaporFeet = Math.min(fallDistanceFeet, maxHeight);
  return Math.floor(vaporFeet / 10);
}

/** Traça todas as células de um segmento de linha discreto (Bresenham) incluindo origem e destino. */
export function traceDiscreteLine(from: Position, to: Position): Position[] {
  const out: Position[] = [];
  let x0 = from.x;
  let y0 = from.y;
  const x1 = to.x;
  const y1 = to.y;
  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;

  while (true) {
    out.push({ x: x0, y: y0 });
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 > -dy) {
      err -= dy;
      x0 += sx;
    }
    if (e2 < dx) {
      err += dx;
      y0 += sy;
    }
  }
  return out;
}

/**
 * Avalia obstrução visual causada por zonas mágicas atmosféricas (Névoa Obscurecente, Fog Cloud,
 * Névoa Sólida e Sleet Storm) entre observador e alvo.
 *
 * SRD 3.5:
 * - Névoa Obscurecente / Fog Cloud / Névoa Sólida: obscurecem toda visão (inclusive Visão no Escuro
 *   e Visão da Verdade). Alvo a 5 pés (1,5 m) tem 20% de camuflagem; além de 5 pés tem 50% (camuflagem total,
 *   bloqueando visão direta).
 * - Sleet Storm: bloqueia TODA visão (50% camuflagem total e visão bloqueada mesmo a 5 pés!).
 * - Visão às Cegas (Blindsight) não depende de visão e ignora névoa/saraiva dentro do alcance.
 */
export function computeZoneSightObstruction(
  state: Pick<CombatState, "map" | "combatants" | "round" | "zones">,
  from: Position,
  to: Position,
  opts: { fromElevationFeet?: number; toElevationFeet?: number } = {},
): { concealment: 0 | 20 | 50; blocksSight: boolean; sourceLabelPt?: string } {
  if (!state.zones?.length) return { concealment: 0, blocksSight: false };
  const fromElev = opts.fromElevationFeet ?? 0;
  const toElev = opts.toElevationFeet ?? 0;

  const sleetCells = new Set<string>();
  const fogCells = new Set<string>();
  for (const zone of state.zones) {
    if (zone.expiresRound < state.round) continue;
    if (!isFogVisionZoneKind(zone.kind)) continue;
    const height = zone.heightFeet ?? 20;
    // Se ambos observador e alvo estão acima do teto da nuvem (20 pés), enxergam por cima.
    if (fromElev >= height && toElev >= height) continue;
    const cells = getEffectiveZoneCells(state, zone);
    if (zone.kind === "sleet-storm") {
      for (const c of cells) sleetCells.add(c);
    } else {
      for (const c of cells) fogCells.add(c);
    }
  }

  if (sleetCells.size === 0 && fogCells.size === 0) {
    return { concealment: 0, blocksSight: false };
  }

  const line = traceDiscreteLine(from, to);
  if (from.x === to.x && from.y === to.y) {
    return { concealment: 0, blocksSight: false };
  }

  // Sleet Storm bloqueia toda visão se o segmento entra ou começa/termina na tempestade.
  const crossesSleet = line.some((p) => sleetCells.has(keyOf(p)));
  if (crossesSleet) {
    return {
      concealment: 50,
      blocksSight: true,
      sourceLabelPt: "Tempestade de Saraiva (visão bloqueada · 50%)",
    };
  }

  // Névoas (Obscuring Mist / Fog Cloud / Solid Fog):
  // Se qualquer célula no trajeto está enevoada: a 5 pés (distância 5) = 20%; além de 5 pés (ou > 1 célula de névoa entre eles) = 50% + bloqueia visão.
  const fogHits = line.filter((p) => fogCells.has(keyOf(p)));
  if (fogHits.length === 0) return { concealment: 0, blocksSight: false };

  const dist = distanceFeet(from, to);
  if (dist <= 5) {
    return {
      concealment: 20,
      blocksSight: false,
      sourceLabelPt: "Névoa mágica a 1,5 m (camuflagem 20%)",
    };
  }
  return {
    concealment: 50,
    blocksSight: true,
    sourceLabelPt: "Névoa mágica além de 1,5 m (camuflagem total 50%)",
  };
}

/** True quando Poeira Ofuscante está ativa e delineando visivelmente o combatente. */
export function hasGlitterdustOutline(
  c: Pick<Combatant, "activeEffects">,
  magicSuppressed = false,
): boolean {
  if (magicSuppressed) return false;
  return (c.activeEffects ?? []).some(
    (e) =>
      isVisionEffectActive(e) &&
      (Boolean(e.glitterdustOutlined) || e.effectSpecId === "spell:glitterdust"),
  );
}

/** Penalidade acumulada de Esconder-se por Poeira Ofuscante (−40 SRD 3.5; não acumula consigo mesma). */
export function glitterdustHidePenalty(
  c: Pick<Combatant, "activeEffects">,
  magicSuppressed = false,
): number {
  if (magicSuppressed) return 0;
  let worst = 0;
  for (const e of c.activeEffects ?? []) {
    if (!isVisionEffectActive(e)) continue;
    if (typeof e.hidePenalty === "number" && e.hidePenalty < worst) {
      worst = e.hidePenalty;
    } else if (e.glitterdustOutlined || e.effectSpecId === "spell:glitterdust") {
      worst = Math.min(worst, -40);
    }
  }
  return worst;
}

export function hasActiveTrueSeeing(
  state: Pick<CombatState, "map" | "combatants">,
  observer: Combatant,
  target: Combatant,
): boolean {
  if (hasCondition(observer, "blinded") || hasCondition(observer, "dead")) return false;
  const hasEffect = (observer.activeEffects ?? []).some(
    (e) => isVisionEffectActive(e) && e.effectSpecId === "spell:true-seeing",
  );
  if (!hasEffect) return false;
  if (visionMagicSuppressedAt(state, observer)) return false;
  return (
    combatDistanceFeet(state, observer, target) <= 120 &&
    hasCombatantLineOfSight(state, observer, target)
  );
}

export function hasActiveSeeInvisibility(
  state: Pick<CombatState, "map" | "combatants">,
  observer: Combatant,
  target: Combatant,
): boolean {
  if (hasCondition(observer, "blinded") || hasCondition(observer, "dead")) return false;
  const hasEffect = (observer.activeEffects ?? []).some(
    (e) => isVisionEffectActive(e) && e.effectSpecId === "spell:see-invisibility",
  );
  if (!hasEffect) return false;
  if (visionMagicSuppressedAt(state, observer)) return false;
  return hasCombatantLineOfSight(state, observer, target);
}

export function hasActiveBlink(
  c: Pick<Combatant, "activeEffects">,
  magicSuppressed = false,
): boolean {
  if (magicSuppressed) return false;
  return (c.activeEffects ?? []).some(
    (e) => isVisionEffectActive(e) && (Boolean(e.blinking) || e.effectSpecId === "spell:blink"),
  );
}

export function getActiveMirrorImageEffect(
  c: Pick<Combatant, "activeEffects">,
  magicSuppressed = false,
): ActiveEffect | null {
  if (magicSuppressed) return null;
  return (
    (c.activeEffects ?? []).find(
      (e) =>
        isVisionEffectActive(e) &&
        e.effectSpecId === "spell:mirror-image" &&
        (e.mirrorImagesRemaining ?? 0) > 0,
    ) ?? null
  );
}

/** SRD 3.5 Mirror Image: CA da imagem = 10 + modificador de tamanho + modificador de Destreza do conjurador. */
export function computeMirrorImageAc(defender: Combatant): number {
  const dexMod = abilityModifier(effectiveAbilityScore(defender, "dex"));
  return 10 + SIZE_AC_MOD[defender.size] + dexMod;
}

/** True quando o defensor tem invisibilidade efetiva (não suprimida por AMF nem delineada por Poeira Ofuscante). */
export function hasEffectiveInvisibility(
  state: Pick<CombatState, "map" | "combatants">,
  target: Combatant,
): boolean {
  const hasInvis = (target.activeEffects ?? []).some(
    (e) =>
      isVisionEffectActive(e) &&
      (e.effectSpecId === "spell:invisibility" ||
        e.effectSpecId === "spell:invisibility-greater" ||
        e.effectSpecId === "spell:invisibility-mass" ||
        e.effectSpecId === "spell:invisibility-sphere"),
  );
  if (!hasInvis) return false;
  if (hasGlitterdustOutline(target, false)) return false;
  return !visionMagicSuppressedAt(state, target);
}

export interface P2ConcealmentResult {
  percent: 0 | 20 | 50;
  sourceLabelPt: string;
  fromIllusion: boolean;
  fromBlink: boolean;
  fromFog: boolean;
  fromAbjuration?: boolean;
}

/**
 * Avalia toda camuflagem / chance de falha mágica e sensorial de P2 (não cumulativa — prevalece a maior):
 * - Cegueira do atacante (50%)
 * - Invisibilidade efetiva do defensor (50%, anulada por Ver o Invisível, Visão da Verdade <= 120 pés, Blindsight ou Poeira Ofuscante)
 * - Névoa Obscurecente / Fog Cloud / Névoa Sólida (20% a 5 pés / 50% além) e Sleet Storm (50% mesmo a 5 pés) — ignoram Visão da Verdade e Visão no Escuro!
 * - Nublar (20%) e Deslocamento (50%) — anuladas por Visão da Verdade <= 120 pés ou Blindsight, NÃO por Ver o Invisível!
 * - Piscar / Blink (50% padrão; 20% se atacante vê invisível OU golpe de energia/etéreo; 0% se ambos!)
 */
export function computeP2SpellConcealment(
  state: Pick<CombatState, "map" | "combatants" | "round" | "zones"> & Partial<Pick<CombatState,"initiative"|"turnIndex"|"roundItemContext">>,
  attacker: Combatant,
  target: Combatant,
  opts: {
    attackerHasBlindsight?: boolean;
    strikesEthereal?: boolean;
    enforceInvisibility?: boolean;
    isRangedAttackRoll?: boolean;
  } = {},
): P2ConcealmentResult {
  let best: P2ConcealmentResult = {
    percent: 0,
    sourceLabelPt: "",
    fromIllusion: false,
    fromBlink: false,
    fromFog: false,
  };
  const take = (candidate: P2ConcealmentResult) => {
    if (candidate.percent > best.percent) best = candidate;
  };

  const hasFogZone = Boolean(
    state.zones?.some((z) => z.expiresRound >= state.round && z.obscuresVision),
  );
  const attackerBlinded = hasCondition(attacker, "blinded");
  const targetHasEffects = Boolean(target.activeEffects?.length);
  const targetCloak=Boolean(state.roundItemContext&&state.initiative&&typeof state.turnIndex==="number"&&
    hasActiveMajorCloak({...state,initiative:state.initiative,turnIndex:state.turnIndex},target));
  if (!attackerBlinded && !hasFogZone && !targetHasEffects && !targetCloak) {
    return best;
  }

  const attackerBlindsight = Boolean(opts.attackerHasBlindsight);
  const attackerSeesTrue = hasActiveTrueSeeing(state, attacker, target);
  const attackerSeesInvis = attackerSeesTrue || hasActiveSeeInvisibility(state, attacker, target);
  const targetSuppressed = (targetHasEffects || targetCloak) ? visionMagicSuppressedAt(state, target) : false;

  // 1. Atacante cego (50%, salvo Visão às Cegas no alcance)
  if (attackerBlinded && !attackerBlindsight) {
    take({
      percent: 50,
      sourceLabelPt: "Atacante cego (50%)",
      fromIllusion: false,
      fromBlink: false,
      fromFog: false,
    });
  }

  // 2. Zonas de névoa / tempestade de saraiva (ignoram Visão no Escuro e Visão da Verdade; Blindsight supera)
  if (!attackerBlindsight) {
    const fog = computeZoneSightObstruction(state, attacker.position, target.position, {
      fromElevationFeet: combatantElevationFeet(state.map, attacker),
      toElevationFeet: combatantElevationFeet(state.map, target),
    });
    if (fog.concealment > 0) {
      take({
        percent: fog.concealment,
        sourceLabelPt: fog.sourceLabelPt ?? `Névoa (${fog.concealment}%)`,
        fromIllusion: false,
        fromBlink: false,
        fromFog: true,
      });
    }
  }

  // 3. Invisibilidade / Invisibilidade Maior do alvo (50%)
  if (
    opts.enforceInvisibility !== false &&
    hasEffectiveInvisibility(state, target) &&
    !attackerSeesInvis &&
    !attackerBlindsight
  ) {
    take({
      percent: 50,
      sourceLabelPt: "Invisibilidade (50%)",
      fromIllusion: true,
      fromBlink: false,
      fromFog: false,
    });
  }

  // 4. Nublar (20%) e Deslocamento (50%) — ilusões anuladas por Visão da Verdade ou Visão às Cegas, NÃO por Ver o Invisível
  if (!targetSuppressed && !attackerSeesTrue && !attackerBlindsight && !hasCondition(attacker, "blinded")) {
    if(targetCloak) take({percent:50,sourceLabelPt:"Deslocamento (50%)",
      fromIllusion:true,fromBlink:false,fromFog:false});
    for (const eff of target.activeEffects ?? []) {
      if (!isVisionEffectActive(eff)) continue;
      if (eff.effectSpecId === "spell:displacement" || eff.concealmentPercent === 50) {
        take({
          percent: 50,
          sourceLabelPt: "Deslocamento (50%)",
          fromIllusion: true,
          fromBlink: false,
          fromFog: false,
        });
      } else if (eff.effectSpecId === "spell:blur" || eff.concealmentPercent === 20) {
        take({
          percent: 20,
          sourceLabelPt: "Nublar (20%)",
          fromIllusion: true,
          fromBlink: false,
          fromFog: false,
        });
      }
    }
  }

  // 5. Piscar (Blink): 50% padrão; 20% se atacante vê invisível OU golpe atinge etéreo (energia/force); 0% se ambos!
  if (hasActiveBlink(target, targetSuppressed)) {
    const strikesEth = Boolean(opts.strikesEthereal);
    const blinkPct: 0 | 20 | 50 =
      attackerSeesInvis && strikesEth
        ? 0
        : attackerSeesInvis || strikesEth
          ? 20
          : 50;
    if (blinkPct > 0) {
      take({
        percent: blinkPct,
        sourceLabelPt:
          blinkPct === 20
            ? "Piscar — visão/energia reduzida (20%)"
            : "Piscar — deslocamento etéreo (50%)",
        fromIllusion: false,
        fromBlink: true,
        fromFog: false,
      });
    }
  }

  // 6. Escudo Entrópico (Abjuração, NÃO Ilusão): 20% contra ataques à distância com jogada de ataque;
  //    não é anulado por Visão da Verdade, Ver o Invisível ou Visão às Cegas, e sobrepõe sem somar.
  if (opts.isRangedAttackRoll && !targetSuppressed) {
    const hasEntropic = (target.activeEffects ?? []).some(
      (e) =>
        isVisionEffectActive(e) &&
        (e.effectSpecId === "spell:entropic-shield" || (e.rangedAttackRollMissChancePercent ?? 0) > 0),
    );
    if (hasEntropic) {
      take({
        percent: 20,
        sourceLabelPt: "Escudo Entrópico (abjuração 20%)",
        fromIllusion: false,
        fromBlink: false,
        fromFog: false,
        fromAbjuration: true,
      });
    }
  }

  return best;
}

/** SRD 3.5 Blink: magias direcionadas individuais têm 50% de chance de falhar, salvo efeitos de Energia (Force) e Abjuração. */
export function computeBlinkTargetedSpellFailPercent(
  state: Pick<CombatState, "map" | "combatants">,
  caster: Combatant,
  target: Combatant,
  spell: Pick<SpellDef, "id" | "school" | "target">,
  damageType?: DamageType,
): 0 | 50 {
  if (target.id === caster.id) return 0;
  if (spell.target === "area" || spell.target === "self") return 0;
  if (!hasActiveBlink(target, false) || visionMagicSuppressedAt(state, target)) return 0;
  // SRD verbatim: "Force effects and abjurations affect you normally."
  if (spell.school === "abjuration") return 0;
  if (spell.id === "magic-missile" || damageType === "force") return 0;
  return 50;
}

/** SRD 3.5 Blink: sofre metade do dano de ataques de área (exceto efeitos de energia/force). */
export function blinkAreaDamageMultiplier(
  state: Pick<CombatState, "map" | "combatants">,
  target: Combatant,
  damageType: DamageType,
): number {
  if (damageType === "force") return 1;
  return hasActiveBlink(target, false) && !visionMagicSuppressedAt(state, target) ? 0.5 : 1;
}

/** SRD 3.5 Blink: velocidade reduzida a 3/4 (arredondado para múltiplos de 5 pés, mín. 5 pés). */
export function applyBlinkSpeedReduction(speedFeet: number): number {
  if (speedFeet <= 5) return speedFeet;
  return Math.max(5, Math.floor(((speedFeet * 3) / 4) / 5) * 5);
}

/** SRD 3.5: tipos e proteções imunes a efeitos mentais ([Mind-Affecting], incluindo Mente em Branco). */
export function isImmuneToMindAffecting(
  target: Pick<Combatant, "undead" | "construct" | "creatureType" | "intelligence"> & {
    activeEffects?: Combatant["activeEffects"];
  },
): string | null {
  if ((target.activeEffects ?? []).some((e) => isVisionEffectActive(e) && Boolean(e.grantsMindBlank))) {
    return "Mente em Branco (imune a efeitos mentais)";
  }
  if (target.undead || /\bundead\b/i.test(target.creatureType ?? "")) {
    return "morto-vivo (imune a efeitos mentais)";
  }
  if (target.construct || /\bconstruct\b/i.test(target.creatureType ?? "")) {
    return "constructo (imune a efeitos mentais)";
  }
  const type = (target.creatureType ?? "").toLowerCase();
  if (/\b(?:vermin|ooze|plant)\b/.test(type)) {
    return "tipo de criatura imune a efeitos mentais";
  }
  if (typeof target.intelligence === "number" && target.intelligence <= 0) {
    return "criatura sem mente (imune a efeitos mentais)";
  }
  return null;
}

/** SRD 3.5: alvo estritamente humanoide (exigido por Enfeitiçar Pessoa e Dominar Pessoa). */
export function isHumanoidCreature(
  target: Pick<Combatant, "undead" | "construct" | "creatureType">,
): boolean {
  if (target.undead || target.construct) return false;
  const raw = (target.creatureType ?? "humanoid").toLowerCase();
  if (/\bmonstrous humanoid\b/.test(raw)) return false;
  return /\bhumanoid\b/.test(raw);
}

/**
 * SRD 3.5 Proteção contra o Mal/Caos/Bem/Ordem e Círculo Mágico contra o Mal/Caos/Bem/Ordem:
 * suprime controle mental contínuo (Enfeitiçar / Dominar) enquanto o efeito protetor estiver ativo,
 * sem dissipar o encantamento original.
 */
export function hasProtectionFromEvilMentalSuppression(
  state: Pick<CombatState, "map" | "combatants">,
  target: Combatant,
): boolean {
  // 1. Proteção individual ou Círculo próprio (qualquer um dos 4 polos) no próprio alvo
  const hasSelfWard = (target.activeEffects ?? []).some(
    (e) =>
      isVisionEffectActive(e) &&
      (Boolean(e.protectionFromEvil) ||
        e.effectSpecId === "spell:protection-from-evil" ||
        (e.magicCircleAgainstEvilRadiusFeet ?? 0) > 0 ||
        Boolean(e.alignmentWard)),
  );
  if (hasSelfWard) return !visionMagicSuppressedAt(state, target);

  // 2. Dentro de aura ativa de Círculo Mágico (10 pés, qualquer um dos 4 polos)
  const hasAnyCircle = state.combatants.some(
    (holder) =>
      !holder.conditions.includes("dead") &&
      holder.hp > -10 &&
      (holder.activeEffects ?? []).some(
        (e) =>
          isVisionEffectActive(e) &&
          ((e.magicCircleAgainstEvilRadiusFeet ?? 0) > 0 || (e.alignmentWard?.radiusFeet ?? 0) > 0),
      ),
  );
  if (!hasAnyCircle) return false;
  if (visionMagicSuppressedAt(state, target)) return false;

  return state.combatants.some((holder) => {
    if (holder.conditions.includes("dead") || holder.hp <= -10) return false;
    const circleRadius = Math.max(
      0,
      ...(holder.activeEffects ?? [])
        .filter((e) => isVisionEffectActive(e))
        .map((e) => Math.max(e.magicCircleAgainstEvilRadiusFeet ?? 0, e.alignmentWard?.radiusFeet ?? 0)),
    );
    if (circleRadius <= 0) return false;
    if (visionMagicSuppressedAt(state, holder)) return false;
    return (
      combatDistanceFeet(state, holder, target) <= circleRadius &&
      hasCombatLineOfEffect(
        state,
        holder.position,
        target.position,
        holder.size,
        target.size,
        combatantElevationFeet(state.map, holder),
        combatantElevationFeet(state.map, target),
      )
    );
  });
}

/** Retorna a influência mental ativa e NÃO suprimida por Proteção contra o Mal ou Campo Antimagia. */
export function getActiveMentalInfluenceEffect(
  state: Pick<CombatState, "map" | "combatants">,
  target: Combatant,
): ActiveEffect | null {
  const eff = (target.activeEffects ?? []).find(
    (e) => isVisionEffectActive(e) && Boolean(e.mentalInfluence),
  );
  if (!eff || !eff.mentalInfluence) return null;
  if (visionMagicSuppressedAt(state, target)) return null;
  if (
    eff.mentalInfluence.suppressedByProtectionFromEvil !== false &&
    hasProtectionFromEvilMentalSuppression(state, target)
  ) {
    return null;
  }
  return eff;
}

/**
 * SRD 3.5 Charm Person: "+5 bonus on its saving throw" se a criatura estiver sendo ameaçada
 * ou atacada pelo conjurador ou por aliados do conjurador.
 */
export function isCharmTargetThreatenedOrAttacked(
  state: Pick<CombatState, "map" | "combatants" | "log">,
  caster: Combatant,
  target: Combatant,
): boolean {
  const casterTeam = caster.team;
  // 1. Algum combatente do time do conjurador ameaça o alvo em alcance corpo a corpo
  const threatenedByTeam = state.combatants.some((ally) => {
    if (ally.team !== casterTeam) return false;
    if (ally.conditions.includes("dead") || ally.hp <= 0) return false;
    const maxReach = Math.max(
      ally.reachFeet,
      ...ally.attacks.filter((a) => a.kind !== "ranged" && a.kind !== "ranged-touch").map((a) => a.reachFeet),
      5,
    );
    return combatDistanceFeet(state, ally, target) <= maxReach;
  });
  if (threatenedByTeam) return true;

  // 2. O alvo já foi atacado ou sofreu ação ofensiva do time do conjurador neste combate
  const casterTeamIds = new Set(
    state.combatants.filter((c) => c.team === casterTeam).map((c) => c.id),
  );
  return state.log.some(
    (ev) =>
      ev.targetId === target.id &&
      Boolean(ev.actorId && casterTeamIds.has(ev.actorId)) &&
      (ev.type === "hit" ||
        ev.type === "miss" ||
        ev.type === "damage" ||
        ev.type === "crit" ||
        ev.type === "grapple" ||
        ev.type === "trip"),
  );
}

/**
 * Política fail-closed para magias de controle/influência mental sobre PC real (`charm-person`, `dominate-person`):
 * - Jamais sequestra PC real (`ownerId` ou `kind === "pc"`) nem cria permissão cruzada entre jogadores.
 * - Exige decisão e autorização explícita do Mestre no comando/escopo (`allowGmArbitrationOnPc: true`
 *   somente quando o Mestre aprova explicitamente a ação; nunca indiscriminado no store).
 * - Mesmo sob arbitragem explícita do Mestre, preserva `ownerId` intacto e marca `requiresGmArbitration: true`.
 */
export function mentalControlTargetError(
  spellId: "charm-person" | "dominate-person",
  actor: Combatant,
  target: Combatant,
  opts: { allowGmArbitrationOnPc?: boolean } = {},
): string | null {
  void actor;
  const isRealPc = Boolean(target.ownerId) || target.kind === "pc";
  if (!isRealPc) return null;
  if (opts.allowGmArbitrationOnPc) return null;
  const label = spellId === "charm-person" ? "Enfeitiçar Pessoa" : "Dominar Pessoa";
  return `${label} sobre personagem jogador (PC) exige decisão e autorização explícita do Mestre; controle direto de PC é bloqueado.`;
}

/** First Charm Animal route: source-backed Animal type only, no PC/owner/
 * companion even with GM arbitration. Never infer Animal from appearance. */
export function charmAnimalTargetError(target: Combatant): string | null {
  if (target.undead || target.construct || !/^animal(?:\s|$)/i.test(target.creatureType?.trim() ?? "")) return "Enfeitiçar Animal exige criatura do tipo Animal.";
  if (target.kind!=="monster" || target.ownerId || target.companionMeta) return "Enfeitiçar Animal neste modo exige NPC animal sem dono e não companheiro.";
  return null;
}

export function dominateTargetControlError(
  actor: Combatant,
  target: Combatant,
  opts: { allowGmArbitrationOnPc?: boolean } = {},
): string | null {
  return mentalControlTargetError("dominate-person", actor, target, opts);
}

const HOLD_REPEATED_SAVE_BLOCKING_CONDITIONS = new Set([
  "dead",
  "unconscious",
  "sleeping",
  "stunned",
  "dazed",
  "nauseated",
  "petrified",
  "cowering",
  "fascinated",
  "rebuked",
  "laughing",
  "confused",
]);

/**
 * SRD 3.5 Hold Monster / Hold Person:
 * Tentar um novo teste de resistência no seu turno é uma ação de rodada completa puramente mental.
 * Não está disponível se a criatura estiver morta, inconsciente, dormindo, atordoada, pasma,
 * nauseada, petrificada, encolhida, fascinada, repreendida ou se já gastou ação completa neste turno.
 */
export function canAttemptHoldRepeatedSave(actor: Combatant): boolean {
  if (actor.hp < 0) return false;
  if (actor.usedFullRound) return false;
  for (const cond of actor.conditions) {
    if (HOLD_REPEATED_SAVE_BLOCKING_CONDITIONS.has(cond)) return false;
  }
  return true;
}

/**
 * Constrói o `CheckSpec` canônico para uma resistência repetida (`hold-monster`, `dominate-person`
 * contra a natureza +2) — pronto para integração futura com fila de saves pendentes interativos
 * sem qualquer pre-roll falso.
 */
export function buildRepeatedSaveCheckSpec(
  effect: ActiveEffect,
  opts: { dcOverride?: number; sourceLabelOverride?: string } = {},
): CheckSpec | null {
  const rep = effect.repeatedSave;
  if (!rep && typeof effect.dc !== "number") return null;
  return {
    kind: "save",
    saveType: rep?.save ?? effect.saveType ?? "will",
    dc: opts.dcOverride ?? rep?.dc ?? effect.dc ?? 10,
    sourceLabel: opts.sourceLabelOverride ?? rep?.sourceLabel ?? effect.label ?? effect.effectSpecId,
    naturalAuto: true,
    school: rep?.school ?? effect.school,
    descriptor: rep?.descriptor ?? "mind-affecting",
    source: "spell",
  };
}

/** Valida que a posição está nos limites do mapa para conjuração baseada em ponto (`destination`). */
export function isValidSpellDestination(map: ArenaMap, pos: Position | undefined): pos is Position {
  return Boolean(pos && inBounds(pos, map));
}
