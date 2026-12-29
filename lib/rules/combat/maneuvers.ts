import { activeNegativeLevels,weaponAlignmentNegativeLevels } from "../negative-levels";
import { effectiveBab } from "../base-attack";
import {
  SIZE_MANEUVER_MOD,
  abilityModifier,
  sizeDifference,
  sizeRank,
} from "../character";
import { effectiveAbilityScoreFast } from "../ability-breakdown";
import { hasCondition, isOutOfFight } from "../conditions";
import { hasFreedomOfMovement } from "../spells/p1a-rules";
import { rollD20, type Rng } from "../dice";
import { distanceFeet, hasLineOfSight, inBounds, keyOf, neighbors } from "../grid";
import {
  canCombatantMeleeReach,
  canOccupyAnchor,
  combatantElevationFeet,
  elevationAt,
  evaluateWalkStep,
  footprintSupported,
  hasTerrain,
  isCombatantAirborne,
  occupiedTerrainKeys,
} from "../terrain";
import type { SpellDef } from "../spells/catalog";
import type {
  Ability,
  AbilitySpec,
  AttackProfile,
  CharacterBuild,
  CombatRuleVersion,
  CombatState,
  Combatant,
  Hold,
  NaturalSlot,
  OpposedCheckSummary,
  Position,
  RestraintInventoryEntry,
  RestraintKind,
  Size,
} from "../types";
import { hasFeat } from "./feats";
import { canOccupySpace3D } from "../flight";
import { footprintCells } from "../terrain";

export const DEFAULT_NEW_COMBAT_RULES: CombatRuleVersion = "checks-v3";

export function effectiveRulesVersion(
  state: Pick<CombatState, "rulesVersion">,
): CombatRuleVersion {
  return state.rulesVersion ?? "legacy-v1";
}

export function isTacticsV2(state: Pick<CombatState, "rulesVersion">): boolean {
  const version = effectiveRulesVersion(state);
  return version === "tactics-v2" || version === "checks-v3";
}

export function isChecksV3(state: Pick<CombatState, "rulesVersion">): boolean {
  return effectiveRulesVersion(state) === "checks-v3";
}

export function effectiveAbilityScore(combatant: Combatant, ability: Ability): number {
  return effectiveAbilityScoreFast(combatant, ability) ?? 0;
}

/**
 * Conclui um teste oposto D&D 3.5 a partir de dois d20 já rolados separadamente
 * (ex.: dois jogadores humanos em PvP, sem pré-rolar o lado do segundo jogador).
 * Empate favorece o maior modificador; se modificadores empatam, realiza desempate canônico.
 */
export function resolveOpposedFromRolls(
  rng: Rng,
  kind: OpposedCheckSummary["kind"],
  initialActorRoll: number,
  actorBonus: number,
  initialTargetRoll: number,
  targetBonus: number,
): OpposedCheckSummary {
  let actorRoll = initialActorRoll;
  let targetRoll = initialTargetRoll;
  let rerolls = 0;

  while (true) {
    const actorTotal = actorRoll + actorBonus;
    const targetTotal = targetRoll + targetBonus;

    if (actorTotal > targetTotal) {
      return {
        kind,
        actorRoll,
        actorBonus,
        actorTotal,
        targetRoll,
        targetBonus,
        targetTotal,
        winner: "actor",
        ...(rerolls > 0 ? { rerolls } : {}),
      };
    }
    if (targetTotal > actorTotal) {
      return {
        kind,
        actorRoll,
        actorBonus,
        actorTotal,
        targetRoll,
        targetBonus,
        targetTotal,
        winner: "target",
        ...(rerolls > 0 ? { rerolls } : {}),
      };
    }
    if (actorBonus > targetBonus) {
      return {
        kind,
        actorRoll,
        actorBonus,
        actorTotal,
        targetRoll,
        targetBonus,
        targetTotal,
        winner: "actor",
        ...(rerolls > 0 ? { rerolls } : {}),
      };
    }
    if (targetBonus > actorBonus) {
      return {
        kind,
        actorRoll,
        actorBonus,
        actorTotal,
        targetRoll,
        targetBonus,
        targetTotal,
        winner: "target",
        ...(rerolls > 0 ? { rerolls } : {}),
      };
    }
    rerolls += 1;
    if (rerolls >= 20) {
      const tieBreak = rollD20(rng);
      return {
        kind,
        actorRoll,
        actorBonus,
        actorTotal,
        targetRoll,
        targetBonus,
        targetTotal,
        winner: tieBreak > 10 ? "actor" : "target",
        rerolls,
      };
    }
    actorRoll = rollD20(rng);
    targetRoll = rollD20(rng);
  }
}

/**
 * Teste oposto determinístico D&D 3.5:
 * - 1 e 20 NÃO são falha ou sucesso automáticos em testes opostos.
 * - Empate favorece o maior modificador; se modificadores empatam, nova rolagem determinística.
 */
export function resolveOpposedCheck(
  rng: Rng,
  kind: OpposedCheckSummary["kind"],
  actorBonus: number,
  targetBonus: number,
): OpposedCheckSummary {
  return resolveOpposedFromRolls(rng, kind, rollD20(rng), actorBonus, rollD20(rng), targetBonus);
}

/** Bônus de Derrubar (Trip) do atacante em D&D 3.5: Força + tamanho de manobra + talento (SEM BBA). */
export function tripAttackerBonus(attacker: Combatant): number {
  const strMod = abilityModifier(effectiveAbilityScore(attacker, "str"));
  const feat = hasFeat(attacker, "improved-trip") ? 4 : 0;
  return strMod + SIZE_MANEUVER_MOD[attacker.size] + feat - activeNegativeLevels(attacker);
}

/** Bônus de defesa contra Derrubar (Trip) em D&D 3.5: max(For, Des) + tamanho de manobra + estabilidade (SEM BBA). */
export function tripDefenderBonus(defender: Combatant): number {
  const strMod = abilityModifier(effectiveAbilityScore(defender, "str"));
  const dexMod = abilityModifier(effectiveAbilityScore(defender, "dex"));
  const stability = defender.tripStabilityBonus ?? 0;
  return Math.max(strMod, dexMod) + SIZE_MANEUVER_MOD[defender.size] + stability - activeNegativeLevels(defender);
}

export function isOoze(combatant: Combatant): boolean {
  return (combatant.creatureType ?? "").toLowerCase().includes("ooze");
}

export function canTripTarget(attacker: Combatant, target: Combatant): boolean {
  if (attacker.incorporeal || target.incorporeal) return false;
  if (isOoze(target)) return false;
  if (target.hp <= 0 || isOutOfFight(target)) return false;
  if (hasCondition(target, "prone")) return false;
  // SRD 3.5: só é possível derrubar oponentes até uma categoria de tamanho maiores.
  if (sizeDifference(target.size, attacker.size) > 1) return false;
  return true;
}

export function resolveTripCheck(
  rng: Rng,
  attacker: Combatant,
  target: Combatant,
): OpposedCheckSummary {
  return resolveOpposedCheck(
    rng,
    "trip",
    tripAttackerBonus(attacker),
    tripDefenderBonus(target),
  );
}

/**
 * Modificador de Agarrar (Grapple) em D&D 3.5:
 * BBA + mod.For + tamanhoManobra + Agarrar Aprimorado (+4, ataque e defesa) + bônus racial/ficha + penalidade opcional (ex.: −20 membro).
 */
export function grappleModifier(
  combatant: Combatant,
  opts: { memberPenalty?: number } = {},
): number {
  const strMod = abilityModifier(effectiveAbilityScore(combatant, "str"));
  const feat = hasFeat(combatant, "improved-grapple") ? 4 : 0;
  const racial = combatant.grappleBonus ?? 0;
  const penalty = opts.memberPenalty ?? 0;
  return effectiveBab(combatant) + strMod + SIZE_MANEUVER_MOD[combatant.size] + feat + racial + penalty - activeNegativeLevels(combatant);
}

/** Retorna o modificador real de Arte da Fuga (nunca substitui por Destreza pura). */
export function escapeArtistModifier(combatant: Combatant): number | null {
  if (typeof combatant.escapeArtist !== "number" || !Number.isFinite(combatant.escapeArtist)) {
    return null;
  }
  return combatant.escapeArtist - activeNegativeLevels(combatant);
}

/** Checks contra CD não têm sucesso/falha naturais (diferente de ataques e resistências). */
export function fixedD20CheckProbability(bonus: number, dc: number): number {
  return Array.from({ length: 20 }, (_, i) => i + 1).filter(roll => roll + bonus >= dc).length / 20;
}

/** CD usada na resolução de fuga de engolfamento; mantém fallback dos snapshots existentes. */
export function engulfEscapeDc(engulfer: Combatant | undefined): number {
  const spec = engulfer?.abilitiesSpec?.find(s => s.effect.kind === "engulf");
  return spec?.effect.escapeDc ?? spec?.effect.saveDc ?? 13;
}

/** CD do adesivo que originou exatamente este vínculo, não a de outra habilidade. */
export function adhesiveEscapeDc(grappler: Combatant, hold: Hold): number {
  return grappler.abilitiesSpec?.find(s => s.id === hold.sourceAbilityId)?.effect.escapeDc ?? 16;
}

export function getHolds(state: Pick<CombatState, "holds">): Hold[] {
  return state.holds ?? [];
}

export function holdsByGrappler(state: Pick<CombatState, "holds">, grapplerId: string): Hold[] {
  return getHolds(state).filter((hold) => hold.grapplerId === grapplerId);
}

export function holdsOnTarget(state: Pick<CombatState, "holds">, targetId: string): Hold[] {
  return getHolds(state).filter((hold) => hold.targetId === targetId);
}

export function holdsForCombatant(state: Pick<CombatState, "holds">, combatantId: string): Hold[] {
  return getHolds(state).filter(
    (hold) => hold.grapplerId === combatantId || hold.targetId === combatantId,
  );
}

/**
 * Em modo "normal" ou "adhesive", ambos (agarrador e vítima) ficam com a condição global grappled.
 * Em modo "member" (−20), somente a vítima fica grappled; o agarrador não ganha a condição global.
 */
export function isGloballyGrappled(state: Pick<CombatState, "holds">, combatantId: string): boolean {
  return getHolds(state).some(
    (hold) =>
      hold.targetId === combatantId ||
      (hold.grapplerId === combatantId && hold.mode !== "member"),
  );
}

export function isGrapplingWith(
  state: Pick<CombatState, "holds">,
  aId: string,
  bId: string,
): boolean {
  return getHolds(state).some(
    (hold) =>
      (hold.grapplerId === aId && hold.targetId === bId) ||
      (hold.grapplerId === bId && hold.targetId === aId),
  );
}

/** Membros ocupados por vínculos ativos do agarrador. */
export function occupiedMemberIds(
  state: Pick<CombatState, "holds">,
  grapplerId: string,
): Set<string> {
  const occupied = new Set<string>();
  for (const hold of holdsByGrappler(state, grapplerId)) {
    if (hold.memberId) occupied.add(hold.memberId);
  }
  return occupied;
}

export function isMemberOccupied(
  state: Pick<CombatState, "holds">,
  grapplerId: string,
  slotOrAttackId: string | undefined,
): boolean {
  if (!slotOrAttackId) return false;
  return occupiedMemberIds(state, grapplerId).has(slotOrAttackId);
}

/** Verifica se a criatura já possui um vínculo normal ou adesivo ativo. */
export function hasNormalHold(state: Pick<CombatState, "holds">, combatantId: string): boolean {
  return getHolds(state).some(
    (hold) =>
      (hold.grapplerId === combatantId && hold.mode !== "member") ||
      hold.targetId === combatantId,
  );
}

/** Catálogo oficial SRD 3.5 / Complete Warrior p. 60 de amarras utilizáveis com Algemar. */
export const RESTRAINT_SPECS: Readonly<
  Record<
    string,
    { kind: RestraintKind; itemId: string; label: string; strengthDc: number; useRopeBonus: number }
  >
> = {
  rope: {
    kind: "rope",
    itemId: "rope",
    label: "Corda de cânhamo",
    strengthDc: 23,
    useRopeBonus: 0,
  },
  "rope-hempen-50-ft": {
    kind: "rope",
    itemId: "rope",
    label: "Corda de cânhamo",
    strengthDc: 23,
    useRopeBonus: 0,
  },
  "rope-silk-50-ft": {
    kind: "silk-rope",
    itemId: "rope-silk-50-ft",
    label: "Corda de seda",
    strengthDc: 24,
    useRopeBonus: 2,
  },
  "chain-10-ft": {
    kind: "chain",
    itemId: "chain-10-ft",
    label: "Corrente",
    strengthDc: 26,
    useRopeBonus: 0,
  },
  manacles: {
    kind: "manacles",
    itemId: "manacles",
    label: "Algemas",
    strengthDc: 26,
    useRopeBonus: 0,
  },
  "manacles-masterwork": {
    kind: "manacles-masterwork",
    itemId: "manacles-masterwork",
    label: "Algemas obra-prima",
    strengthDc: 28,
    useRopeBonus: 0,
  },
};

export function extractRestraintsFromBuild(
  build: Pick<CharacterBuild, "bag" | "inventoryInstances">,
): RestraintInventoryEntry[] {
  const counts = new Map<RestraintKind, RestraintInventoryEntry>();
  const addId = (itemId: string, qty = 1) => {
    const spec = RESTRAINT_SPECS[itemId];
    if (!spec || qty <= 0) return;
    const prev = counts.get(spec.kind);
    if (prev) {
      prev.count += qty;
    } else {
      counts.set(spec.kind, {
        kind: spec.kind,
        itemId: spec.itemId,
        label: spec.label,
        strengthDc: spec.strengthDc,
        count: qty,
        ...(spec.useRopeBonus > 0 ? { useRopeBonus: spec.useRopeBonus } : {}),
      });
    }
  };
  const countedFromInstances = new Set<string>();
  for (const inst of build.inventoryInstances ?? []) {
    if (RESTRAINT_SPECS[inst.itemId]) {
      countedFromInstances.add(inst.itemId);
      addId(inst.itemId, inst.quantity);
    }
  }
  for (const id of build.bag ?? []) {
    if (countedFromInstances.has(id)) continue;
    addId(id, 1);
  }
  return Array.from(counts.values());
}

/** Modificador de Usar Cordas (com bônus de +2 da corda de seda quando aplicável). */
export function ropeSkillModifier(combatant: Combatant, restraintKind?: RestraintKind): number {
  const base =
    typeof combatant.useRope === "number" && Number.isFinite(combatant.useRope)
      ? combatant.useRope
      : abilityModifier(effectiveAbilityScore(combatant, "dex"));
  return base + (restraintKind === "silk-rope" ? 2 : 0)-weaponAlignmentNegativeLevels(combatant);
}

/**
 * Restrição de tipo de criatura de Algemar (Complete Warrior, p. 60):
 * somente criaturas de anatomia humanoide (humanoides, extraplanares, humanoides monstruosos e gigantes).
 */
export function isHogTieEligibleType(target: Combatant): boolean {
  if (target.incorporeal || target.undead || target.construct) return false;
  const type = (target.creatureType ?? "").toLowerCase();
  if (!type) return target.kind === "pc";
  if (
    type.includes("undead") ||
    type.includes("construct") ||
    type.includes("ooze") ||
    type.includes("plant") ||
    type.includes("elemental") ||
    type.includes("animal") ||
    type.includes("beast") ||
    type.includes("dragon") ||
    type.includes("aberration") ||
    type.includes("vermin") ||
    type.includes("fey") ||
    type.includes("swarm")
  ) {
    return false;
  }
  return (
    type.includes("humanoid") ||
    type.includes("outsider") ||
    type.includes("giant")
  );
}

export function availableRestraints(combatant: Combatant): RestraintInventoryEntry[] {
  return (combatant.restraints ?? []).filter((r) => r.count > 0);
}

export function canPinInGrapple(actor: Combatant, hold: Hold): boolean {
  if (hold.pinned) return false;
  if (hold.mode === "adhesive") return false;
  return hold.grapplerId === actor.id || (hold.targetId === actor.id && hold.mode === "normal");
}

/**
 * Verifica se o Justiciar pode executar Algemar (nv 5, exige alvo imobilizado) ou
 * Algemar Aprimorado (nv 8+, sem precisar imobilizar; Saque Rápido dispensa empunhar antes).
 */
export function canHogTieInGrapple(
  actor: Combatant,
  target: Combatant,
  hold: Hold,
  opts: { canSpendMoveToDraw: boolean },
): { allowed: boolean; improved: boolean; reason?: string } {
  const jLvl = actor.justiciarLevel ?? 0;
  if (jLvl < 5) {
    return { allowed: false, improved: false, reason: "Requer Justiciar 5º nível (Algemar)." };
  }
  const improved = jLvl >= 8;
  if (hold.grapplerId !== actor.id || hold.targetId !== target.id) {
    return { allowed: false, improved, reason: "É preciso estar segurando o alvo no Agarrar." };
  }
  if (!improved && !hold.pinned) {
    return {
      allowed: false,
      improved,
      reason: "Algemar (nv 5–7) exige imobilizar o alvo no Agarrar antes.",
    };
  }
  if (hasCondition(target, "dead") || target.restraint) {
    return { allowed: false, improved, reason: "Alvo morto ou já algemado." };
  }
  if (sizeDifference(target.size, actor.size) > 1) {
    return {
      allowed: false,
      improved,
      reason: "Alvo grande demais (máximo 1 categoria de tamanho acima do Justiciar).",
    };
  }
  if (!isHogTieEligibleType(target)) {
    return {
      allowed: false,
      improved,
      reason: "Algemar afeta apenas humanoides, humanoides monstruosos, extraplanares e gigantes.",
    };
  }
  if (availableRestraints(actor).length === 0) {
    return {
      allowed: false,
      improved,
      reason: "Requer posse de corda, corrente ou algemas.",
    };
  }
  const freeDraw = improved && hasFeat(actor, "quick-draw");
  if (!freeDraw && !actor.drawnRestraint && !opts.canSpendMoveToDraw) {
    return {
      allowed: false,
      improved,
      reason: "Sem ação de movimento disponível para empunhar corda/corrente/algemas (ou Saque Rápido no nv 8+).",
    };
  }
  return { allowed: true, improved };
}

/** Sincroniza as condições "grappled" e "pinned" de todos os combatentes a partir de state.holds (fonte única da verdade). */
export function syncGrappledConditions(state: CombatState): void {
  const holds = getHolds(state);
  for (const combatant of state.combatants) {
    const shouldBeGrappled = isGloballyGrappled(state, combatant.id);
    const hasGrappled = combatant.conditions.includes("grappled");
    if (shouldBeGrappled && !hasGrappled) {
      combatant.conditions.push("grappled");
    } else if (!shouldBeGrappled && hasGrappled) {
      combatant.conditions = combatant.conditions.filter((cond) => cond !== "grappled");
    }

    const shouldBePinned = holds.some((h) => h.targetId === combatant.id && Boolean(h.pinned));
    const hasPinned = combatant.conditions.includes("pinned");
    if (shouldBePinned && !hasPinned) {
      combatant.conditions.push("pinned");
    } else if (!shouldBePinned && hasPinned) {
      combatant.conditions = combatant.conditions.filter((cond) => cond !== "pinned");
    }

    if (combatant.restraint && !combatant.conditions.includes("helpless") && !hasCondition(combatant, "dead")) {
      combatant.conditions.push("helpless");
    }
  }
}

export function canShareCell(
  state: Pick<CombatState, "holds">,
  aId: string,
  bId: string,
): boolean {
  return isGrapplingWith(state, aId, bId);
}

export function hasStagedGrowth(unit:Combatant|undefined):boolean{
  return Boolean(unit?.sizeGrowthRepairRequired||unit?.activeEffects?.some(e=>e.enlargeSelfCarryReceipt));
}
export function strictGrowthExit(state:CombatState,moverId:string,anchor:Position):boolean{
  return hasStagedGrowth(state.combatants.find(c=>c.id===moverId))||
    state.combatants.some(c=>c.id!==moverId&&c.position.x===anchor.x&&c.position.y===anchor.y&&hasStagedGrowth(c));
}
/** Staged growth needs full-volume validation even on flat maps. Departure
 * must be adjacent to the shared anchor body, not an arbitrary remote tile. */
export function findStagedGrowthExit(state:CombatState,mover:Combatant,anchor:Position,preferred?:Position):Position|null{
  const atAnchor=state.combatants.filter(c=>c.id!==mover.id&&c.hp>-10&&!hasCondition(c,"dead")&&c.position.x===anchor.x&&c.position.y===anchor.y);
  const occupiedBody=atAnchor.flatMap(c=>footprintCells(c.position,c.size));
  const anchorCells=occupiedBody.length?occupiedBody:[anchor];
  const moverCells=footprintCells({x:0,y:0},mover.size);
  const grid={width:state.map.width,height:state.map.height};
  const elevation=combatantElevationFeet(state.map,mover);
  const valid=(p:Position|undefined):p is Position=>{
    if(!p||!inBounds(p,grid))return false;
    const cells=footprintCells(p,mover.size);
    if(!cells.some(c=>anchorCells.some(a=>Math.max(Math.abs(c.x-a.x),Math.abs(c.y-a.y))===1)))return false;
    const volume=canOccupySpace3D(state,mover,p,elevation);
    return volume.ok&&volume.grounded;
  };
  if(valid(preferred))return {...preferred};
  const candidates=new Map<string,Position>();
  for(const a of anchorCells)for(const offset of moverCells)for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++){
    if(dx===0&&dy===0)continue;
    const p={x:a.x+dx-offset.x,y:a.y+dy-offset.y};
    if(valid(p))candidates.set(keyOf(p),p);
  }
  return [...candidates.values()].sort((a,b)=>distanceFeet(anchor,a)-distanceFeet(anchor,b)||a.y-b.y||a.x-b.x)[0]??null;
}

/**
 * Encontra determinísticamente um quadrado livre legal para saída de um vínculo.
 * Ordem estável: escapeSquare preferencial → menor distância até âncora → menor y → menor x.
 */
export function findLegalExitSquare(
  state: CombatState,
  moverId: string,
  anchor: Position,
  preferred?: Position,
): Position | null {
  const grid = { width: state.map.width, height: state.map.height };
  const mover = state.combatants.find((c) => c.id === moverId);
  if(mover&&strictGrowthExit(state,moverId,anchor))return findStagedGrowthExit(state,mover,anchor,preferred);
  const moverSize = mover?.size ?? "medium";
  const terrain = hasTerrain(state.map);
  const anchorElev = terrain ? elevationAt(state.map, anchor) : 0;
  const walls = new Set(state.map.walls);
  const blocked = occupiedTerrainKeys(state, moverId);

  const isFree = (pos: Position | undefined): pos is Position => {
    if (!pos) return false;
    if (!inBounds(pos, grid)) return false;
    if (terrain) {
      return (
        elevationAt(state.map, pos) === anchorElev &&
        canOccupyAnchor(state, { id: moverId, size: moverSize }, pos, blocked)
      );
    }
    if (blocked.has(keyOf(pos))) return false;
    return true;
  };

  if (isFree(preferred)) return { ...preferred };

  // Busca determinística em anéis crescentes (BFS estável).
  const visited = new Set<string>([keyOf(anchor)]);
  const queue: Position[] = [anchor];
  const candidates: Position[] = [];
  while (queue.length > 0 && candidates.length === 0) {
    const ringSize = queue.length;
    for (let i = 0; i < ringSize; i++) {
      const current = queue.shift()!;
      for (const next of neighbors(current, grid)) {
        const key = keyOf(next);
        if (visited.has(key)) continue;
        visited.add(key);
        if (walls.has(key)) continue;
        if (terrain && (!footprintSupported(state.map, next, moverSize) || elevationAt(state.map, next) !== anchorElev)) {
          continue;
        }
        if (isFree(next)) {
          candidates.push(next);
        } else {
          queue.push(next);
        }
      }
    }
  }
  if (candidates.length === 0) return null;
  candidates.sort(
    (a, b) =>
      distanceFeet(anchor, a) - distanceFeet(anchor, b) ||
      a.y - b.y ||
      a.x - b.x,
  );
  return { ...candidates[0]! };
}

/** Verifica se o ator pode deixar o vínculo sem travar em corredor sem saída. */
export function hasLegalExitForPair(
  state: CombatState,
  moverId: string,
  anchor: Position,
  preferred: Position,
): boolean {
  // Ao mover moverId de preferred para anchor, preferred fica livre (salvo parede/fora do mapa).
  const stagedMover=state.combatants.find(c=>c.id===moverId);
  if(stagedMover&&strictGrowthExit(state,moverId,anchor)){
    const linkedAtDestination=new Set(state.combatants.filter(c=>c.id!==moverId&&c.position.x===anchor.x&&c.position.y===anchor.y).map(c=>c.id));
    // Existing grapple callers establish one explicit pair. Never ignore a
    // third adjacent combatant or bypass walls/ceilings when entering the hold.
    if(linkedAtDestination.size!==1)return false;
    const volume=canOccupySpace3D(state,stagedMover,anchor,combatantElevationFeet(state.map,stagedMover),{ignoreCombatantIds:linkedAtDestination});
    return volume.ok&&volume.grounded&&findStagedGrowthExit(state,stagedMover,anchor,preferred)!==null;
  }
  const grid = { width: state.map.width, height: state.map.height };
  const mover = state.combatants.find((c) => c.id === moverId);
  const moverSize = mover?.size ?? "medium";
  if (hasTerrain(state.map)) {
    if (
      elevationAt(state.map, preferred) === elevationAt(state.map, anchor) &&
      canOccupyAnchor(state, { id: moverId, size: moverSize }, preferred)
    ) {
      return true;
    }
    return findLegalExitSquare(state, moverId, anchor, preferred) !== null;
  }
  const walls = new Set(state.map.walls);
  if (inBounds(preferred, grid) && !walls.has(keyOf(preferred))) {
    const occupiedByOther = state.combatants.some(
      (c) =>
        c.id !== moverId &&
        !hasCondition(c, "dead") &&
        c.hp > -10 &&
        c.position.x === preferred.x &&
        c.position.y === preferred.y,
    );
    if (!occupiedByOther) return true;
  }
  return findLegalExitSquare(state, moverId, anchor, preferred) !== null;
}

/** Certified one-cell Bote Hold must not release via a BFS that
 * crosses occupied neighbors to a remote tile. Only an adjacent legal
 * ground step in the same layer is eligible. If none exists, the host
 * reconciler preserves a distinct overlap lease instead of teleporting. */
function findPounceReleaseSquare(state:CombatState,mover:Combatant,hold:Hold):Position|null{
  const blocked=occupiedTerrainKeys(state,mover.id),elev=combatantElevationFeet(state.map,mover);
  const candidates=neighbors(hold.anchor,{width:state.map.width,height:state.map.height}).filter(pos=>{
    if(elevationAt(state.map,pos)!==elev||!evaluateWalkStep(state.map,hold.anchor,pos,mover.size,blocked).ok)return false;
    const volume=canOccupySpace3D(state,mover,pos,elev);
    return volume.ok&&volume.grounded;
  });
  const preferred=candidates.find(p=>p.x===hold.escapeSquare?.x&&p.y===hold.escapeSquare?.y);
  return preferred??candidates.sort((a,b)=>distanceFeet(hold.anchor,a)-distanceFeet(hold.anchor,b)||a.y-b.y||a.x-b.x)[0]??null;
}
/** Remove um vínculo específico, reposiciona a unidade que compartilhou o espaço e sincroniza condições. */
export function releaseHold(
  state: CombatState,
  holdId: string,
): { released: Hold | null; movedId?: string; to?: Position } {
  const holds = state.holds ?? [];
  const index = holds.findIndex((h) => h.id === holdId);
  if (index < 0) return { released: null };
  const [hold] = holds.splice(index, 1);
  state.holds = holds;

  const grappler = state.combatants.find((c) => c.id === hold.grapplerId);
  const target = state.combatants.find((c) => c.id === hold.targetId);
  let movedId: string | undefined;
  let to: Position | undefined;

  if (
    grappler &&
    target &&
    !hasCondition(grappler, "dead") &&
    !hasCondition(target, "dead") &&
    grappler.position.x === target.position.x &&
    grappler.position.y === target.position.y &&
    !isGrapplingWith(state, grappler.id, target.id)
  ) {
    // Preferimos mover quem não tem outros vínculos no anchor; caso contrário, a vítima sai para escapeSquare.
    const targetStillHeld = holdsOnTarget(state, target.id).length > 0;
    const grapplerStillHolding = holdsByGrappler(state, grappler.id).length > 0;
    const mover =
      !targetStillHeld
        ? target
        : !grapplerStillHolding
          ? grappler
          : target;
    const certifiedPounce=state.fleshrakerPounceGrapplePractice===true&&hold.sourceAbilityId==="fleshraker-leaping-pounce"&&hold.initiatingAttackId==="fleshraker-leaping-pounce"&&
      state.fleshrakerPounceGrappleLedger?.receipts.some(r=>r.outcome==="pinned"&&r.holdId===hold.id);
    const exit = certifiedPounce?findPounceReleaseSquare(state,mover,hold):findLegalExitSquare(state, mover.id, hold.anchor, hold.escapeSquare);
    if (exit) {
      mover.position = exit;
      movedId = mover.id;
      to = exit;
    }else if(strictGrowthExit(state,mover.id,hold.anchor)){
      // A successful release removes the hold, not the overlapping geometry.
      // Neither teleport nor keep the actor illegally acting from that cell.
      mover.sizeGrowthRepairRequired??={previousSize:mover.size,previousReachFeet:mover.reachFeet};
    }
  }

  syncGrappledConditions(state);
  return { released: hold, movedId, to };
}

/**
 * Limpa vínculos inválidos (morte, incapacidade, fim de combate) atomicamente.
 * Retorna os vínculos encerrados para registro no log.
 */
export function cleanupInvalidHolds(state: CombatState): Hold[] {
  const holds = [...(state.holds ?? [])];
  if (holds.length === 0) {
    syncGrappledConditions(state);
    return [];
  }
  const removed: Hold[] = [];
  for (const hold of holds) {
    const grappler = state.combatants.find((c) => c.id === hold.grapplerId);
    const target = state.combatants.find((c) => c.id === hold.targetId);
    const invalid =
      state.status !== "active" ||
      !grappler ||
      !target ||
      isOutOfFight(grappler) ||
      hasCondition(grappler, "dead") ||
      grappler.hp <= 0 ||
      hasCondition(target, "dead") ||
      target.hp <= -10;
    if (invalid) {
      const res = releaseHold(state, hold.id);
      if (res.released) removed.push(res.released);
    }
  }
  syncGrappledConditions(state);
  return removed;
}

export function findImprovedGrabAbility(
  attacker: Combatant,
  attackId: string,
  target: Combatant,
): AbilitySpec | null {
  if (attacker.incorporeal || target.incorporeal) return null;
  if (hasFreedomOfMovement(target)) return null;
  if (target.hp <= 0 || isOutOfFight(target)) return null;
  for (const spec of attacker.abilitiesSpec ?? []) {
    if (spec.effect.kind !== "improved-grab") continue;
    if (spec.attackIds && !spec.attackIds.includes(attackId)) continue;
    if (spec.target?.maxAbsoluteSize) {
      if (sizeRank(target.size) > sizeRank(spec.target.maxAbsoluteSize)) continue;
    } else {
      const maxRel = spec.target?.maxRelativeSize ?? -1;
      if (sizeDifference(target.size, attacker.size) > maxRel) continue;
    }
    return spec;
  }
  return null;
}

export function findAdhesiveAbility(
  attacker: Combatant,
  attackId: string,
  target: Combatant,
): AbilitySpec | null {
  if (attacker.incorporeal || target.incorporeal) return null;
  if (hasFreedomOfMovement(target)) return null;
  if (target.hp <= 0 || isOutOfFight(target)) return null;
  for (const spec of attacker.abilitiesSpec ?? []) {
    if (spec.effect.kind !== "adhesive") continue;
    if (spec.attackIds && !spec.attackIds.includes(attackId)) continue;
    return spec;
  }
  return null;
}

export function findConstrictAbility(attacker: Combatant): AbilitySpec | null {
  return (
    (attacker.abilitiesSpec ?? []).find((spec) => spec.effect.kind === "constrict") ?? null
  );
}

export function canStartBasicGrapple(
  state: CombatState,
  actor: Combatant,
  target: Combatant,
): { allowed: boolean; reason?: string } {
  if (!isTacticsV2(state)) {
    return { allowed: false, reason: "Agarrar disponível apenas em tactics-v2." };
  }
  if (actor.incorporeal || target.incorporeal) {
    return { allowed: false, reason: "Criatura incorpórea não pode ser agarrada fisicamente." };
  }
  if (hasFreedomOfMovement(target)) {
    return { allowed: false, reason: "Alvo sob efeito de Movimentação Livre não pode ser agarrado." };
  }
  if (isGloballyGrappled(state, actor.id)) {
    return { allowed: false, reason: "Já está agarrado." };
  }
  if (isGrapplingWith(state, actor.id, target.id)) {
    return { allowed: false, reason: "Já existe vínculo ativo com este alvo." };
  }
  if (hasCondition(actor, "prone")) {
    return { allowed: false, reason: "Não é possível iniciar agarrar caído." };
  }
  if (sizeDifference(target.size, actor.size) > 1) {
    return { allowed: false, reason: "Alvo grande demais (2+ categorias acima)." };
  }
  if (isCombatantAirborne(state.map, actor) || isCombatantAirborne(state.map, target)) {
    // Agarrar aéreo envolve queda/sustentação conjunta não suportada automaticamente: bloquear explicitamente sem projeção 2D.
    if (!canCombatantMeleeReach(state, actor, target, actor.reachFeet)) {
      return { allowed: false, reason: "Alvo aéreo fora de alcance ou sem linha de efeito 3D." };
    }
    return {
      allowed: false,
      reason: "Agarrar envolvendo combatente em voo exige adjudicação manual do Mestre (sem resolução por projeção 2D).",
    };
  }
  if (hasTerrain(state.map)) {
    if (!canCombatantMeleeReach(state, actor, target, actor.reachFeet)) {
      return { allowed: false, reason: "Alvo fora de alcance ou sem linha de efeito livre." };
    }
    if (
      combatantElevationFeet(state.map, actor) !== combatantElevationFeet(state.map, target) ||
      !footprintSupported(state.map, target.position, actor.size)
    ) {
      return { allowed: false, reason: "Agarrar básico exige mesma elevação e suporte válido." };
    }
  } else {
    if (distanceFeet(actor.position, target.position) > actor.reachFeet) {
      return { allowed: false, reason: "Alvo fora de alcance." };
    }
    const walls = new Set(state.map.walls);
    const grid = { width: state.map.width, height: state.map.height };
    if (!hasLineOfSight(actor.position, target.position, walls, grid)) {
      return { allowed: false, reason: "Sem linha de efeito livre até o alvo." };
    }
  }
  if (!hasLegalExitForPair(state, actor.id, target.position, actor.position)) {
    return { allowed: false, reason: "Sem espaço de saída legal." };
  }
  return { allowed: true };
}

/** Verifica se o ataque é permitido dadas as relações de agarrar ativas. */
export function canUseAttackInGrappleState(
  state: CombatState,
  actor: Combatant,
  attack: AttackProfile,
  targetId: string,
): { allowed: boolean; penalty: number; reason?: string } {
  const slotKey = attack.slotId ?? attack.id;
  const activeHolds = holdsByGrappler(state, actor.id);
  const occupiedHold = activeHolds.find((hold) => hold.memberId === slotKey);
  if (occupiedHold && occupiedHold.targetId !== targetId) {
    return {
      allowed: false,
      penalty: 0,
      reason: "Membro ocupado mantendo outro alvo agarrado.",
    };
  }

  if (!isGloballyGrappled(state, actor.id)) {
    return { allowed: true, penalty: 0 };
  }

  // Enquanto globalmente agarrado: só ataca quem está no vínculo, com arma leve/natural/desarmada e −4.
  if (!isGrapplingWith(state, actor.id, targetId)) {
    return {
      allowed: false,
      penalty: 0,
      reason: "Agarrado: só pode atacar quem o segura.",
    };
  }
  const usableWeapon =
    attack.kind === "natural" || Boolean(attack.light) || Boolean(attack.unarmed);
  if (!usableWeapon) {
    return {
      allowed: false,
      penalty: 0,
      reason: "Agarrado: exige arma leve, natural ou ataque desarmado.",
    };
  }
  return { allowed: true, penalty: -4 };
}

/** Verifica se a conjuração é permitida enquanto agarrado e qual a CD de Concentração. */
export function canCastInGrappleState(
  state: CombatState,
  actor: Combatant,
  spell: SpellDef,
): { allowed: boolean; concentrationDc: number | null; reason?: string } {
  if (!isGloballyGrappled(state, actor.id)) {
    return { allowed: true, concentrationDc: null };
  }
  const requiresSomatic = spell.components?.somatic ?? true;
  const requiresVerbal = spell.components?.verbal ?? true;

  if (requiresSomatic && !hasFeat(actor, "still-spell")) {
    return {
      allowed: false,
      concentrationDc: null,
      reason: "Agarrado: não é possível conjurar magias com componente gestual.",
    };
  }

  if (requiresVerbal && !hasFeat(actor, "silent-spell")) {
    const choked = holdsOnTarget(state, actor.id).some((hold) => {
      const grappler = state.combatants.find((c) => c.id === hold.grapplerId);
      const spec = grappler?.abilitiesSpec?.find((a) => a.id === hold.sourceAbilityId);
      return Boolean(spec?.effect.blocksVerbal);
    });
    if (choked) {
      return {
        allowed: false,
        concentrationDc: null,
        reason: "Estrangulado: componente verbal bloqueado.",
      };
    }
  }

  return { allowed: true, concentrationDc: 20 + spell.level };
}

const UNARMED_BY_SIZE: Record<Size, string> = {
  fine: "1d1",
  diminutive: "1d1",
  tiny: "1d1",
  small: "1d2",
  medium: "1d3",
  large: "1d4",
  huge: "1d6",
  gargantuan: "1d8",
  colossal: "2d6",
};

export function unarmedGrappleDamageDice(size: Size): string {
  return UNARMED_BY_SIZE[size] ?? "1d3";
}

export function availableNaturalSlots(
  state: CombatState,
  actor: Combatant,
): NaturalSlot[] {
  const slots = actor.naturalSlots ?? [];
  if (slots.length === 0) return [];
  const occupied = occupiedMemberIds(state, actor.id);
  return slots.filter((slot) => !occupied.has(slot.id));
}

export function hasNaturalMultiAttack(actor: Combatant): boolean {
  return (actor.naturalSlots?.length ?? 0) > 1;
}

/** Valida integridade referencial de holds persistidos em snapshots de save. */
export function validateCombatHolds(state: Partial<CombatState>): string[] {
  const errors: string[] = [];
  if (!state.holds) return errors;
  if (!Array.isArray(state.holds)) return ["holds não é uma lista válida."];
  const combatants = Array.isArray(state.combatants) ? state.combatants : [];
  const byId = new Map(combatants.map((c) => [c.id, c]));
  const mapW = state.map?.width ?? 0;
  const mapH = state.map?.height ?? 0;
  const seenIds = new Set<string>();
  const usedMembers = new Set<string>();

  for (const hold of state.holds) {
    if (!hold || typeof hold !== "object") {
      errors.push("Vínculo malformado.");
      continue;
    }
    if (typeof hold.id !== "string" || !hold.id || seenIds.has(hold.id)) {
      errors.push(`ID de vínculo inválido ou duplicado: ${String(hold.id)}`);
    } else {
      seenIds.add(hold.id);
    }
    if (hold.mode !== "normal" && hold.mode !== "member" && hold.mode !== "adhesive") {
      errors.push(`Modo de vínculo inválido: ${String(hold.mode)}`);
    }
    const grappler = byId.get(hold.grapplerId);
    const target = byId.get(hold.targetId);
    if (!grappler || !target) {
      errors.push(`Vínculo ${hold.id} referencia ator inexistente.`);
      continue;
    }
    if (hold.grapplerId === hold.targetId) {
      errors.push(`Vínculo ${hold.id} aponta para o próprio ator.`);
    }
    if (
      !hold.anchor ||
      !Number.isInteger(hold.anchor.x) ||
      !Number.isInteger(hold.anchor.y) ||
      hold.anchor.x < 0 ||
      hold.anchor.y < 0 ||
      hold.anchor.x >= mapW ||
      hold.anchor.y >= mapH
    ) {
      errors.push(`Âncora fora do mapa no vínculo ${hold.id}.`);
    }
    if (typeof hold.roundStarted !== "number" || hold.roundStarted < 1) {
      errors.push(`Rodada inválida no vínculo ${hold.id}.`);
    }
    if (hold.memberId) {
      const key = `${hold.grapplerId}:${hold.memberId}`;
      if (usedMembers.has(key)) {
        errors.push(`Membro ${hold.memberId} de ${hold.grapplerId} possui dois vínculos simultâneos.`);
      }
      usedMembers.add(key);
    }
  }
  return errors;
}
