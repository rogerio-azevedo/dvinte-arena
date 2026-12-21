import {
  abilityModifier,
  armorClass,
  SIZE_ATTACK_MOD,
} from "../character";
import { applyDamage, canAct, hasCondition, heal, isOutOfFight, addCondition, removeCondition } from "../conditions";
import { createRng, parseDice, restoreRng, rollD20, rollDice, type Rng } from "../dice";
import {
  coverBonus,
  distanceFeet,
  hasLineOfSight,
  inBounds,
  isFlanking,
  isThreatenedBy,
  keyOf,
  linePath,
  pathCostFeet,
  reachablePaths,
} from "../grid";
import { getSpell } from "../spells/catalog";
import {
  aooDeniedText,
  aooText,
  attackRollText,
  bleedText,
  chargeText,
  damageText,
  downText,
  healText,
  sneakDeniedText,
  formatMeters,
  moveText,
  stepText,
  withdrawText,
} from "./log-text";
import type {
  AooMode,
  ArenaMap,
  CombatAction,
  Combatant,
  CombatEvent,
  CombatState,
  DieRoll,
  Position,
} from "../types";

export interface ApplyActionOptions {
  aooMode?: AooMode;
}

type MoveOpts = {
  withdraw?: boolean;
  step?: boolean;
  charge?: boolean;
  chargeTargetName?: string;
};
type ProvokeResult = "ok" | "paused" | "stopped";

function cloneState(state: CombatState): CombatState {
  return structuredClone(state);
}

function wallsOf(map: ArenaMap): Set<string> {
  return new Set(map.walls);
}

function living(state: CombatState, team?: Combatant["team"]): Combatant[] {
  return state.combatants.filter(
    (c) => (!team || c.team === team) && !hasCondition(c, "dead") && c.hp > -10,
  );
}

function occupiedKeys(state: CombatState, exceptId?: string): Set<string> {
  const keys = new Set(state.map.walls);
  for (const c of state.combatants) {
    if (c.id === exceptId) continue;
    if (hasCondition(c, "dead")) continue;
    keys.add(keyOf(c.position));
  }
  return keys;
}

function log(state: CombatState, event: CombatEvent): void {
  state.log.push(event);
}

function diceFromRolls(sides: number, rolls: number[]): DieRoll[] {
  return rolls.map((value) => ({ sides, value }));
}

function sumDice(dice: DieRoll[]): number {
  return dice.reduce((sum, die) => sum + die.value, 0);
}

export function currentActor(state: CombatState): Combatant {
  const entry = state.initiative[state.turnIndex];
  const actor = state.combatants.find((c) => c.id === entry.id);
  if (!actor) throw new Error("Ator atual não encontrado");
  return actor;
}

function combatantAc(
  target: Combatant,
  attacker: Combatant | null,
  kind: "normal" | "touch" | "flat",
  cover: number,
): number {
  const dexMod = abilityModifier(target.abilities.dex);
  const denyDex =
    kind === "flat" ||
    target.flatFooted ||
    hasCondition(target, "flat-footed") ||
    hasCondition(target, "sleeping");
  const dodge =
    target.dodge + (hasCondition(target, "total-defense") ? 4 : 0);
  const chargingPenalty = hasCondition(target, "charging") ? -2 : 0;
  if (kind === "touch") {
    return (
      10 +
      (denyDex ? 0 : Math.min(dexMod, target.maxDex ?? dexMod)) +
      SIZE_ATTACK_MOD[target.size] +
      target.deflection +
      dodge +
      chargingPenalty
    );
  }
  const ac = armorClass({
    dexMod: denyDex ? 0 : dexMod,
    size: target.size,
    armorBonus: target.armorBonus,
    shieldBonus: target.shieldBonus,
    naturalArmor: target.naturalArmor,
    deflection: target.deflection,
    dodge,
    maxDex: denyDex ? 0 : target.maxDex,
  });
  const prone = hasCondition(target, "prone") ? -4 : 0;
  return ac + chargingPenalty + prone + (cover >= 99 ? 0 : cover);
}

function resetTurnFlags(c: Combatant): void {
  c.usedStandard = false;
  c.usedMove = false;
  c.usedFullRound = false;
  c.fiveFootStepUsed = false;
  c.movedThisTurn = false;
  c.aooRemaining =
    1 +
    (c.feats.includes("combat-reflexes")
      ? Math.max(0, abilityModifier(c.abilities.dex))
      : 0);
  c.aooMovementFrom = [];
  removeCondition(c, "total-defense");
  removeCondition(c, "charging");
  removeCondition(c, "withdrawing");
}

function checkEnd(state: CombatState): void {
  const partyUp = living(state, "party").some((c) => c.hp > 0 || hasCondition(c, "stable") || hasCondition(c, "disabled"));
  const monstersUp = living(state, "monsters").some(
    (c) => !isOutOfFight(c) || hasCondition(c, "disabled"),
  );
  const partyConscious = state.combatants.some(
    (c) => c.team === "party" && c.hp > 0 && !hasCondition(c, "dead"),
  );
  const monstersConscious = state.combatants.some(
    (c) => c.team === "monsters" && c.hp > 0 && !hasCondition(c, "dead"),
  );
  if (!monstersConscious) {
    state.status = "party_won";
    log(state, { type: "end", message: "O grupo venceu o encontro." });
  } else if (!partyConscious) {
    state.status = "party_lost";
    log(state, { type: "end", message: "O grupo foi derrotado." });
  }
  void partyUp;
  void monstersUp;
}

function rollInitiative(state: CombatState, rng: Rng): void {
  state.initiative = state.combatants
    .map((c) => {
      const roll = rollD20(rng);
      const total = roll + c.initiativeBonus;
      log(state, {
        type: "initiative",
        actorId: c.id,
        dice: [{ sides: 20, value: roll }],
        bonus: c.initiativeBonus,
        total,
        message: `${c.name} iniciativa ${total} (d20 ${roll} + ${c.initiativeBonus})`,
      });
      return { id: c.id, total, dex: c.abilities.dex };
    })
    .sort((a, b) => b.total - a.total || b.dex - a.dex);
}

export function startCombat(input: {
  seed: number;
  party: Combatant[];
  monsters: Combatant[];
  map: ArenaMap;
}): CombatState {
  const rng = createRng(input.seed);
  const state: CombatState = {
    seed: input.seed,
    rngState: rng.state(),
    round: 1,
    turnIndex: 0,
    initiative: [],
    combatants: structuredClone([...input.party, ...input.monsters]),
    map: structuredClone(input.map),
    log: [],
    status: "active",
    actionLog: [],
    pendingAoo: undefined,
    lastMove: undefined,
  };
  for (const c of state.combatants) {
    c.flatFooted = true;
    resetTurnFlags(c);
  }
  rollInitiative(state, rng);
  state.rngState = rng.state();
  skipInactive(state, rng);
  state.rngState = rng.state();
  return state;
}

function skipInactive(state: CombatState, rng: Rng): void {
  let guard = 0;
  while (state.status === "active" && guard < 50) {
    const actor = currentActor(state);
    if (hasCondition(actor, "dead") || actor.hp <= -10) {
      advanceTurn(state, rng, false);
      guard += 1;
      continue;
    }
    if (hasCondition(actor, "dying")) {
      const fort = rollD20(rng) + actor.saves.fort;
      if (fort >= 10) {
        removeCondition(actor, "dying");
        addCondition(actor, "stable");
        log(state, {
          type: "stabilize",
          actorId: actor.id,
          total: fort,
          message: `${actor.name} estabilizou (Fort ${fort}).`,
        });
      } else {
        actor.hp -= 1;
        log(state, {
          type: "dying",
          actorId: actor.id,
          message: bleedText({ name: actor.name, hp: listedHp(actor) }),
        });
        if (actor.hp <= -10) {
          actor.conditions = ["dead"];
          log(state, {
            type: "dead",
            actorId: actor.id,
            message: `${actor.name} morreu.`,
          });
        }
      }
      checkEnd(state);
      if (state.status !== "active") return;
      advanceTurn(state, rng, false);
      guard += 1;
      continue;
    }
    if (hasCondition(actor, "stable") || hasCondition(actor, "sleeping") || hasCondition(actor, "unconscious")) {
      advanceTurn(state, rng, false);
      guard += 1;
      continue;
    }
    resetTurnFlags(actor);
    actor.flatFooted = false;
    log(state, {
      type: "turn",
      actorId: actor.id,
      message: `Vez de ${actor.name}.`,
    });
    break;
  }
}

function advanceTurn(state: CombatState, rng: Rng, fromAction: boolean): void {
  if (state.status !== "active") return;
  const actor = currentActor(state);
  if (fromAction) actor.flatFooted = false;
  state.turnIndex += 1;
  if (state.turnIndex >= state.initiative.length) {
    state.turnIndex = 0;
    state.round += 1;
    log(state, { type: "round", message: `Rodada ${state.round}.` });
  }
  skipInactive(state, rng);
}

function aooMax(c: Combatant): number {
  return (
    1 +
    (c.feats.includes("combat-reflexes")
      ? Math.max(0, abilityModifier(c.abilities.dex))
      : 0)
  );
}

function canThreaten(c: Combatant): boolean {
  return Boolean(c.attacks[0]) && !isOutOfFight(c);
}

function canMakeAoo(c: Combatant): boolean {
  if (!canAct(c) || c.aooRemaining <= 0 || !c.attacks[0]) return false;
  const flat = c.flatFooted || hasCondition(c, "flat-footed");
  if (flat && !c.feats.includes("combat-reflexes")) return false;
  return true;
}

function listedHp(target: Combatant): number | undefined {
  return target.team === "party" ? target.hp : undefined;
}

function noteDown(state: CombatState, target: Combatant, hpBefore: number): void {
  const dead = hasCondition(target, "dead") || target.hp <= -10;
  if (dead && hpBefore > -10) {
    log(state, {
      type: "down",
      targetId: target.id,
      message: downText({ name: target.name, hp: listedHp(target), dead: true }),
    });
    return;
  }
  if (target.hp < 0 && hpBefore >= 0) {
    log(state, {
      type: "down",
      targetId: target.id,
      message: downText({ name: target.name, hp: listedHp(target), dead: false }),
    });
  }
}

function hurt(state: CombatState, target: Combatant, amount: number): void {
  const hpBefore = target.hp;
  applyDamage(target, amount);
  noteDown(state, target, hpBefore);
}

function alreadyTookMovementAoo(reactor: Combatant, moverId: string): boolean {
  return reactor.aooMovementFrom?.includes(moverId) ?? false;
}

function markMovementAoo(reactor: Combatant, moverId: string): void {
  if (!reactor.aooMovementFrom) reactor.aooMovementFrom = [];
  if (!reactor.aooMovementFrom.includes(moverId)) reactor.aooMovementFrom.push(moverId);
}

function listAooReactors(
  state: CombatState,
  mover: Combatant,
  from: Position,
  movement: boolean,
): Combatant[] {
  return state.combatants.filter(
    (enemy) =>
      enemy.team !== mover.team &&
      canMakeAoo(enemy) &&
      (!movement || !alreadyTookMovementAoo(enemy, mover.id)) &&
      isThreatenedBy(from, enemy.position, enemy.reachFeet),
  );
}

function resolveOneAoo(
  state: CombatState,
  reactor: Combatant,
  mover: Combatant,
  rng: Rng,
  reason: string,
): void {
  const max = aooMax(reactor);
  const used = max - reactor.aooRemaining + 1;
  reactor.aooRemaining -= 1;
  log(state, {
    type: "aoo",
    actorId: reactor.id,
    targetId: mover.id,
    message: aooText({
      reactor: reactor.name,
      mover: mover.name,
      reason,
      used,
      max,
      combatReflexes: reactor.feats.includes("combat-reflexes"),
    }),
  });
  resolveAttack(state, reactor, mover, reactor.attacks[0], rng, { aoo: true });
}

function logDeniedAoo(
  state: CombatState,
  mover: Combatant,
  from: Position,
  movement: boolean,
): void {
  for (const enemy of state.combatants) {
    if (enemy.team === mover.team || !enemy.attacks[0]) continue;
    if (!isThreatenedBy(from, enemy.position, enemy.reachFeet)) continue;
    const max = aooMax(enemy);
    const used = Math.max(0, max - enemy.aooRemaining);
    const flat = enemy.flatFooted || hasCondition(enemy, "flat-footed");
    let reason: "spent" | "flat-footed" | "same-move" | null = null;
    if (enemy.aooRemaining <= 0) reason = "spent";
    else if (flat && !enemy.feats.includes("combat-reflexes")) reason = "flat-footed";
    else if (movement && alreadyTookMovementAoo(enemy, mover.id)) reason = "same-move";
    if (!reason) continue;
    if (!canAct(enemy) && reason !== "spent") continue;
    log(state, {
      type: "aoo-denied",
      actorId: enemy.id,
      targetId: mover.id,
      message: aooDeniedText({ reactor: enemy.name, reason, used: used || max, max }),
    });
  }
}

function provokeAoo(
  state: CombatState,
  mover: Combatant,
  from: Position,
  rng: Rng,
  reason: string,
  opts: {
    aooMode: AooMode;
    interrupted: CombatAction;
    remainingPath: Position[];
    remainingReactorIds?: string[];
    moveOpts: MoveOpts;
    movement?: boolean;
  },
): ProvokeResult {
  const movement = Boolean(opts.movement);
  if (!opts.remainingReactorIds) logDeniedAoo(state, mover, from, movement);
  const reactors =
    opts.remainingReactorIds?.map((id) => state.combatants.find((c) => c.id === id)).filter(
      (c): c is Combatant => Boolean(c),
    ) ?? listAooReactors(state, mover, from, movement);

  for (let i = 0; i < reactors.length; i++) {
    const reactor = reactors[i];
    if (!canMakeAoo(reactor)) continue;
    if (movement && alreadyTookMovementAoo(reactor, mover.id)) continue;
    const promptParty = opts.aooMode === "prompt" && reactor.team === "party";
    if (promptParty) {
      if (movement) markMovementAoo(reactor, mover.id);
      state.pendingAoo = {
        reactorId: reactor.id,
        moverId: mover.id,
        from: { ...from },
        reason,
        remainingPath: opts.remainingPath.map((p) => ({ ...p })),
        remainingReactorIds: reactors.slice(i + 1).map((c) => c.id),
        interrupted: structuredClone(opts.interrupted),
        moveOpts: { ...opts.moveOpts },
      };
      log(state, {
        type: "aoo-window",
        actorId: reactor.id,
        targetId: mover.id,
        message: `${reactor.name} pode fazer ataque de oportunidade contra ${mover.name} (${reason}).`,
      });
      return "paused";
    }
    if (movement) markMovementAoo(reactor, mover.id);
    resolveOneAoo(state, reactor, mover, rng, reason);
    if (!canAct(mover) && mover.hp <= 0) return "stopped";
    if (state.status !== "active") return "stopped";
  }
  return "ok";
}

function flankingBonus(state: CombatState, attacker: Combatant, target: Combatant): number {
  const ally = state.combatants.find(
    (c) =>
      c.team === attacker.team &&
      c.id !== attacker.id &&
      canAct(c) &&
      isFlanking(attacker.position, c.position, target.position),
  );
  return ally ? 2 : 0;
}

function resolveAttack(
  state: CombatState,
  attacker: Combatant,
  target: Combatant,
  attack: Combatant["attacks"][number],
  rng: Rng,
  opts: { aoo?: boolean; charge?: boolean; skipProvoke?: boolean } = {},
): void {
  const walls = wallsOf(state.map);
  const occupied = state.combatants
    .filter((c) => c.id !== attacker.id && c.id !== target.id && !hasCondition(c, "dead"))
    .map((c) => c.position);
  const cover = coverBonus(attacker.position, target.position, occupied, walls);
  if (cover >= 99) {
    log(state, {
      type: "miss",
      actorId: attacker.id,
      targetId: target.id,
      message: `${attacker.name} não tem linha de efeito até ${target.name}.`,
    });
    return;
  }
  const dist = distanceFeet(attacker.position, target.position);
  const ranged = attack.kind === "ranged" || attack.kind === "ranged-touch";
  if (!ranged && dist > attack.reachFeet) {
    log(state, {
      type: "miss",
      message: `${attacker.name} está fora de alcance.`,
    });
    return;
  }
  if (ranged) {
    const threatened = state.combatants.some(
      (e) =>
        e.team !== attacker.team &&
        canAct(e) &&
        isThreatenedBy(attacker.position, e.position, e.reachFeet),
    );
    if (threatened && !opts.aoo && !opts.skipProvoke) {
      provokeAoo(state, attacker, attacker.position, rng, "ataque à distância em combate corpo a corpo", {
        aooMode: "auto",
        interrupted: { type: "attack", actorId: attacker.id, targetId: target.id, attackId: attack.id },
        remainingPath: [],
        moveOpts: {},
      });
    }
  }

  const strMod = abilityModifier(attacker.abilities.str);
  const dexMod = abilityModifier(attacker.abilities.dex);
  const sizeMod = SIZE_ATTACK_MOD[attacker.size];
  const ability = ranged || attack.kind === "ranged-touch" ? dexMod : strMod;
  const flank = !ranged ? flankingBonus(state, attacker, target) : 0;
  const charge = opts.charge ? 2 : 0;
  const bless = attacker.feats.includes("blessed") ? 1 : 0;
  const attackBonus =
    attacker.bab + ability + sizeMod + attack.attackBonus + flank + charge + bless;
  const d20 = rollD20(rng);
  const total = d20 + attackBonus;
  const touch = attack.kind === "touch" || attack.kind === "ranged-touch";
  const ac = combatantAc(target, attacker, touch ? "touch" : "normal", cover);
  const threat = d20 >= attack.critRange;
  const autoHit = d20 === 20;
  const autoMiss = d20 === 1;
  const hits = !autoMiss && (autoHit || total >= ac);

  log(state, {
    type: hits ? "hit" : "miss",
    actorId: attacker.id,
    targetId: target.id,
    attackKind: attack.kind,
    dice: [{ sides: 20, value: d20 }],
    bonus: attackBonus,
    dc: ac,
    total,
    message: `${attacker.name} ataca ${target.name} com ${attack.name}: ${attackRollText({
      d20,
      bab: attacker.bab,
      abilityName: ranged || attack.kind === "ranged-touch" ? "Destreza" : "Força",
      ability,
      size: sizeMod,
      weapon: attack.attackBonus,
      flank,
      charge,
      bless,
      total,
      ac,
      cover: cover >= 99 ? 0 : cover,
    })} → ${hits ? "acerto" : "erro"}.`,
  });

  if (!hits) return;

  let multiplier = 1;
  if (threat) {
    const confirmRoll = rollD20(rng);
    const confirm = confirmRoll + attackBonus;
    if (confirmRoll === 20 || confirm >= ac) {
      multiplier = attack.critMultiplier;
      log(state, {
        type: "crit",
        actorId: attacker.id,
        targetId: target.id,
        dice: [{ sides: 20, value: confirmRoll }],
        bonus: attackBonus,
        dc: ac,
        total: confirm,
        message: `Crítico confirmado (${confirm}).`,
      });
    }
  }

  const damageSides = parseDice(attack.damage).sides;
  const damageDice: DieRoll[] = [];
  let damage = 0;
  for (let i = 0; i < multiplier; i++) {
    const rolled = rollDice(rng, attack.damage);
    const strDamage = ranged ? 0 : strMod;
    damageDice.push(...diceFromRolls(damageSides, rolled.rolls));
    damage += Math.max(1, rolled.total + attack.damageBonus + strDamage);
  }

  const exposed = target.flatFooted || flank > 0 || hasCondition(target, "sleeping");
  const sneakBlock = target.undead ? "undead" : target.construct ? "construct" : exposed ? null : "position";
  if (attacker.sneakAttackDice > 0 && !sneakBlock) {
    const sneak = rollDice(rng, `${attacker.sneakAttackDice}d6`);
    damage += sneak.total;
    log(state, {
      type: "sneak",
      actorId: attacker.id,
      targetId: target.id,
      dice: diceFromRolls(6, sneak.rolls),
      bonus: 0,
      total: sneak.total,
      message: `Ataque furtivo +${sneak.total}.`,
    });
  } else if (attacker.sneakAttackDice > 0 && sneakBlock) {
    log(state, {
      type: "sneak-denied",
      actorId: attacker.id,
      targetId: target.id,
      message: sneakDeniedText({ target: target.name, reason: sneakBlock }),
    });
  }

  hurt(state, target, damage);
  log(state, {
    type: "damage",
    actorId: attacker.id,
    targetId: target.id,
    dice: damageDice,
    bonus: damage - sumDice(damageDice),
    total: damage,
    message: damageText({ name: target.name, amount: damage, hp: listedHp(target) }),
  });

  if (attack.trip && target.hp > 0) {
    const trip = rollD20(rng) + attacker.bab + strMod + SIZE_ATTACK_MOD[attacker.size];
    const defend =
      rollD20(rng) +
      target.bab +
      Math.max(abilityModifier(target.abilities.str), abilityModifier(target.abilities.dex)) +
      SIZE_ATTACK_MOD[target.size];
    if (trip >= defend) {
      addCondition(target, "prone");
      log(state, {
        type: "trip",
        actorId: attacker.id,
        targetId: target.id,
        message: `${target.name} foi derrubado.`,
      });
    }
  }

  if (hasCondition(target, "sleeping") && damage > 0) {
    removeCondition(target, "sleeping");
    removeCondition(target, "unconscious");
  }

  checkEnd(state);
}

function spendSpell(actor: Combatant, spellId: string): boolean {
  const prepared = actor.spells.find((s) => s.id === spellId && s.remaining > 0);
  if (prepared) {
    prepared.remaining -= 1;
    return true;
  }
  const spell = getSpell(spellId);
  const slot = actor.spellSlots.find((s) => s.level === spell.level && s.remaining > 0);
  if (!slot) return false;
  slot.remaining -= 1;
  return true;
}

function resolveSpell(
  state: CombatState,
  actor: Combatant,
  action: CombatAction,
  rng: Rng,
  opts: { skipProvoke?: boolean } = {},
): void {
  if (!action.spellId) throw new Error("Magia não informada");
  const spell = getSpell(action.spellId);
  const threatened = state.combatants.some(
    (e) =>
      e.team !== actor.team &&
      canThreaten(e) &&
      isThreatenedBy(actor.position, e.position, e.reachFeet),
  );
  if (threatened && !opts.skipProvoke) {
    provokeAoo(state, actor, actor.position, rng, "conjuração", {
      aooMode: "auto",
      interrupted: action,
      remainingPath: [],
      moveOpts: {},
    });
    if (!canAct(actor)) return;
  }
  if (!spendSpell(actor, spell.id) && spell.level > 0) {
    throw new Error("Sem espaços ou magias preparadas");
  }
  if (spell.level === 0) spendSpell(actor, spell.id);

  log(state, {
    type: "cast",
    actorId: actor.id,
    message: `${actor.name} conjura ${spell.name}.`,
  });

  if (spell.id === "magic-missile") {
    const target = state.combatants.find((c) => c.id === action.targetId);
    if (!target) throw new Error("Alvo inválido");
    const missiles = 1 + Math.floor((Math.max(actor.casterLevel, 1) - 1) / 2);
    const missileDice: DieRoll[] = [];
    let damage = 0;
    for (let i = 0; i < missiles; i++) {
      const rolled = rollDice(rng, "1d4+1");
      missileDice.push(...diceFromRolls(4, rolled.rolls));
      damage += rolled.total;
    }
    hurt(state, target, damage);
    log(state, {
      type: "damage",
      actorId: actor.id,
      targetId: target.id,
      dice: missileDice,
      bonus: damage - sumDice(missileDice),
      total: damage,
      message: damageText({
        name: target.name,
        amount: damage,
        source: "mísseis mágicos",
        hp: listedHp(target),
      }),
    });
  } else if (spell.id === "cure-light-wounds") {
    const target = state.combatants.find((c) => c.id === action.targetId) ?? actor;
    const rolled = rollDice(rng, "1d8");
    const healDice = diceFromRolls(8, rolled.rolls);
    const amount = rolled.total + Math.min(5, Math.max(1, actor.casterLevel));
    heal(target, amount);
    log(state, {
      type: "heal",
      actorId: actor.id,
      targetId: target.id,
      dice: healDice,
      bonus: amount - sumDice(healDice),
      total: amount,
      message: healText({ name: target.name, amount, hp: listedHp(target) }),
    });
  } else if (spell.id === "mage-armor") {
    const target = state.combatants.find((c) => c.id === action.targetId) ?? actor;
    target.armorBonus = Math.max(target.armorBonus, 4);
    log(state, { type: "buff", targetId: target.id, message: `${target.name} recebe Armadura Arcana.` });
  } else if (spell.id === "shield") {
    actor.shieldBonus = Math.max(actor.shieldBonus, 4);
    log(state, { type: "buff", actorId: actor.id, message: `${actor.name} ergue Escudo Arcano.` });
  } else if (spell.id === "bless") {
    for (const ally of state.combatants.filter((c) => c.team === actor.team)) {
      if (!ally.feats.includes("blessed")) ally.feats.push("blessed");
    }
    log(state, { type: "buff", message: "O grupo recebe Bênção (+1 ataque)." });
  } else if (spell.id === "ray-of-frost" || spell.id === "disrupt-undead") {
    const target = state.combatants.find((c) => c.id === action.targetId);
    if (!target) throw new Error("Alvo inválido");
    const fake = {
      id: spell.id,
      name: spell.name,
      kind: "ranged-touch" as const,
      damage: spell.id === "ray-of-frost" ? "1d3" : "1d6",
      damageType: spell.id === "ray-of-frost" ? ("cold" as const) : ("force" as const),
      critRange: 20,
      critMultiplier: 2,
      rangeIncrement: spell.rangeFeet,
      reachFeet: spell.rangeFeet,
      attackBonus: 0,
      damageBonus: 0,
    };
    if (spell.id === "disrupt-undead" && !target.undead) {
      log(state, { type: "miss", message: "Romper Mortos-Vivos só afeta mortos-vivos." });
    } else {
      resolveAttack(state, actor, target, fake, rng, { skipProvoke: true });
    }
  } else if (spell.id === "sleep") {
    let hd = 4;
    const victims = state.combatants
      .filter((c) => c.team !== actor.team && !c.undead && !c.construct && c.hp > 0)
      .sort((a, b) => a.maxHp - b.maxHp);
    for (const victim of victims) {
      const victimHd = Math.max(1, Math.round(victim.maxHp / 4));
      if (victimHd > 4 || victimHd > hd) continue;
      hd -= victimHd;
      addCondition(victim, "sleeping");
      addCondition(victim, "unconscious");
      log(state, { type: "sleep", targetId: victim.id, message: `${victim.name} adormece.` });
      log(state, {
        type: "down",
        targetId: victim.id,
        message: `${victim.name} caiu, dormindo.`,
      });
      if (hd <= 0) break;
    }
  } else if (spell.id === "burning-hands" || spell.id === "color-spray") {
    const cl = Math.max(1, actor.casterLevel);
    for (const enemy of state.combatants.filter((c) => c.team !== actor.team && c.hp > 0)) {
      if (distanceFeet(actor.position, enemy.position) > spell.rangeFeet) continue;
      if (spell.id === "burning-hands") {
        const fireDice: DieRoll[] = [];
        let dmg = 0;
        for (let i = 0; i < cl; i++) {
          const rolled = rollDice(rng, "1d4");
          fireDice.push(...diceFromRolls(4, rolled.rolls));
          dmg += rolled.total;
        }
        const ref = rollD20(rng) + enemy.saves.ref;
        const dc = 10 + spell.level + abilityModifier(actor.abilities.int);
        if (ref >= dc) dmg = Math.floor(dmg / 2);
        hurt(state, enemy, dmg);
        log(state, {
          type: "damage",
          actorId: actor.id,
          targetId: enemy.id,
          dice: fireDice,
          bonus: dmg - sumDice(fireDice),
          total: dmg,
          message: damageText({ name: enemy.name, amount: dmg, source: "fogo", hp: listedHp(enemy) }),
        });
      } else {
        const hd = Math.max(1, Math.round(enemy.maxHp / 5));
        if (hd <= 2) {
          addCondition(enemy, "unconscious");
          log(state, { type: "daze", targetId: enemy.id, message: `${enemy.name} cai inconsciente.` });
          log(state, {
            type: "down",
            targetId: enemy.id,
            message: `${enemy.name} caiu, inconsciente.`,
          });
        } else if (hd <= 4) {
          addCondition(enemy, "dazed");
          log(state, { type: "daze", targetId: enemy.id, message: `${enemy.name} fica atordoado.` });
        }
      }
    }
  }
  checkEnd(state);
}

function reachableMoves(state: CombatState, actor: Combatant, maxFeet: number): CombatAction[] {
  const actions: CombatAction[] = [];
  const blocked = occupiedKeys(state, actor.id);
  const grid = { width: state.map.width, height: state.map.height };
  const paths = reachablePaths(actor.position, grid, blocked, maxFeet);
  for (let y = 0; y < state.map.height; y++) {
    for (let x = 0; x < state.map.width; x++) {
      if (x === actor.position.x && y === actor.position.y) continue;
      const dest = { x, y };
      if (blocked.has(keyOf(dest))) continue;
      const path = paths.get(keyOf(dest));
      if (path) {
        actions.push({ type: "move", actorId: actor.id, path, destination: dest });
      }
    }
  }
  return actions;
}

export function getLegalActions(state: CombatState, actorId?: string): CombatAction[] {
  if (state.status !== "active") return [];
  if (state.pendingAoo) {
    const reactorId = state.pendingAoo.reactorId;
    if (actorId && actorId !== reactorId) return [];
    return [
      { type: "aoo", actorId: reactorId, targetId: state.pendingAoo.moverId },
      { type: "decline-aoo", actorId: reactorId },
    ];
  }
  const actor = actorId
    ? state.combatants.find((c) => c.id === actorId)
    : currentActor(state);
  if (!actor || actor.id !== currentActor(state).id) return [];
  if (!canAct(actor) && !hasCondition(actor, "disabled")) {
    return [{ type: "end-turn", actorId: actor.id }];
  }

  const actions: CombatAction[] = [{ type: "end-turn", actorId: actor.id }];
  const enemies = state.combatants.filter(
    (c) => c.team !== actor.team && !hasCondition(c, "dead") && c.hp > -10,
  );
  const allies = state.combatants.filter((c) => c.team === actor.team && !hasCondition(c, "dead"));
  const disabledOnly = hasCondition(actor, "disabled");

  if (!actor.usedMove && !actor.usedFullRound && !actor.fiveFootStepUsed) {
    const steps = reachableMoves(state, actor, 5).filter(
      (a) => a.path && a.path.length === 2,
    );
    for (const step of steps) {
      actions.push({ ...step, type: "five-foot-step" });
    }
  }

  if (!actor.usedMove && !actor.usedFullRound && !disabledOnly) {
    actions.push(...reachableMoves(state, actor, actor.speed));
    if (!actor.usedStandard) {
      const withdrawPath = reachableMoves(state, actor, actor.speed * 2);
      for (const move of withdrawPath) {
        actions.push({ ...move, type: "withdraw" });
      }
    }
  }

  const canStandard = !actor.usedStandard && !actor.usedFullRound;
  if (canStandard) {
    if (!disabledOnly) {
      actions.push({ type: "total-defense", actorId: actor.id });
    }
    for (const attack of actor.attacks) {
      for (const enemy of enemies) {
        const dist = distanceFeet(actor.position, enemy.position);
        const ranged = attack.kind === "ranged" || attack.kind === "ranged-touch";
        const maxRange = ranged ? attack.rangeIncrement * 5 || 50 : attack.reachFeet;
        if (dist <= (ranged ? Math.max(maxRange, attack.rangeIncrement * 10) : attack.reachFeet)) {
          if (
            ranged &&
            !hasLineOfSight(
              actor.position,
              enemy.position,
              wallsOf(state.map),
              state.map,
            )
          ) {
            continue;
          }
          actions.push({
            type: "attack",
            actorId: actor.id,
            targetId: enemy.id,
            attackId: attack.id,
          });
        }
      }
    }
    if (!actor.movedThisTurn && !actor.usedMove && !actor.fiveFootStepUsed && !disabledOnly) {
      for (const attack of actor.attacks.filter((a) => a.kind === "melee" || a.kind === "natural")) {
        for (const enemy of enemies) {
          const charge = chargeAction(state, actor, enemy, attack);
          if (charge) actions.push(charge);
        }
      }
    }
    for (const spell of actor.spells.filter((s) => s.remaining > 0 || getSpell(s.id).level === 0)) {
      const def = getSpell(spell.id);
      if (def.target === "self") {
        actions.push({ type: "cast", actorId: actor.id, spellId: spell.id, targetId: actor.id });
      } else if (def.target === "ally") {
        for (const ally of allies) {
          actions.push({ type: "cast", actorId: actor.id, spellId: spell.id, targetId: ally.id });
        }
      } else if (def.target === "enemy") {
        for (const enemy of enemies) {
          if (distanceFeet(actor.position, enemy.position) <= def.rangeFeet) {
            actions.push({ type: "cast", actorId: actor.id, spellId: spell.id, targetId: enemy.id });
          }
        }
      } else {
        actions.push({ type: "cast", actorId: actor.id, spellId: spell.id });
      }
    }
  }

  if (!actor.usedStandard && !actor.usedMove && !actor.usedFullRound && actor.bab >= 6) {
    for (const enemy of enemies) {
      const attack = actor.attacks[0];
      if (distanceFeet(actor.position, enemy.position) <= attack.reachFeet) {
        actions.push({
          type: "full-attack",
          actorId: actor.id,
          targetId: enemy.id,
          attackId: attack.id,
        });
      }
    }
  }

  if (actor.team === "party") {
    for (const ally of allies) {
      if (hasCondition(ally, "dying") && distanceFeet(actor.position, ally.position) <= 5) {
        actions.push({ type: "stabilize", actorId: actor.id, targetId: ally.id });
      }
    }
  }

  return actions;
}

function chargeAction(
  state: CombatState,
  actor: Combatant,
  enemy: Combatant,
  attack: Combatant["attacks"][number],
): CombatAction | null {
  if (distanceFeet(actor.position, enemy.position) <= attack.reachFeet) return null;
  const blocked = occupiedKeys(state, actor.id);
  const grid = { width: state.map.width, height: state.map.height };
  const squares: { dest: Position; path: Position[]; cost: number; open: boolean }[] = [];
  for (let y = 0; y < state.map.height; y++) {
    for (let x = 0; x < state.map.width; x++) {
      const dest = { x, y };
      if (dest.x === actor.position.x && dest.y === actor.position.y) continue;
      if (!inBounds(dest, grid)) continue;
      if (distanceFeet(dest, enemy.position) > attack.reachFeet) continue;
      const path = linePath(actor.position, dest);
      if (!path || path.length < 2) continue;
      const cost = pathCostFeet(path);
      const clear = path.every(
        (step, index) => index === 0 || !blocked.has(keyOf(step)),
      );
      squares.push({ dest, path, cost, open: clear && !blocked.has(keyOf(dest)) });
    }
  }
  if (squares.length === 0) return null;
  const closest = Math.min(...squares.map((item) => item.cost));
  const pick = squares.find(
    (item) => item.cost === closest && item.open && item.cost >= 10 && item.cost <= actor.speed * 2,
  );
  if (!pick) return null;
  return {
    type: "charge",
    actorId: actor.id,
    targetId: enemy.id,
    attackId: attack.id,
    path: pick.path,
    destination: pick.dest,
  };
}

function walkedMessage(actor: Combatant, traversed: Position[], opts: MoveOpts): string {
  const feet = pathCostFeet(traversed);
  if (opts.step) return stepText(actor.name);
  if (opts.charge) return `${actor.name} avança ${formatMeters(feet)} na investida.`;
  if (opts.withdraw) return `${actor.name} conclui a retirada após ${formatMeters(feet)}.`;
  return moveText({
    actor: actor.name,
    feet,
    squares: Math.max(0, traversed.length - 1),
    maxFeet: actor.speed,
  });
}

function logWalkedPath(
  state: CombatState,
  actor: Combatant,
  traversed: Position[],
  opts: MoveOpts,
): void {
  state.lastMove = { actorId: actor.id, path: traversed };
  if (traversed.length < 2) return;
  log(state, {
    type: "move",
    actorId: actor.id,
    path: traversed.map((step) => ({ ...step })),
    tag: opts.step ? "five-foot-step" : opts.charge ? "charge" : opts.withdraw ? "withdraw" : undefined,
    message: walkedMessage(actor, traversed, opts),
  });
}

function executeMove(
  state: CombatState,
  actor: Combatant,
  path: Position[],
  rng: Rng,
  opts: MoveOpts,
  context: {
    aooMode: AooMode;
    interrupted: CombatAction;
    resume?: boolean;
    startIndex?: number;
  },
): ProvokeResult {
  if (!context.resume) {
    const cost = pathCostFeet(path);
    const max = opts.step ? 5 : opts.withdraw || opts.charge ? actor.speed * (opts.charge ? 2 : 2) : actor.speed;
    if (opts.charge && cost < 10) throw new Error("Investida exige pelo menos 3 metros");
    if (cost > max) throw new Error("Movimento além do deslocamento");
    if (opts.charge) {
      log(state, {
        type: "charge",
        actorId: actor.id,
        message: chargeText({
          actor: actor.name,
          target: opts.chargeTargetName ?? "o alvo",
          feet: cost,
          maxFeet: actor.speed * 2,
        }),
      });
    } else if (opts.withdraw) {
      log(state, {
        type: "withdraw",
        actorId: actor.id,
        message: withdrawText({ actor: actor.name, feet: cost }),
      });
    }
  }
  const startIndex = context.startIndex ?? 1;
  const traversed: Position[] = path.slice(0, startIndex).map((p) => ({ ...p }));
  let skipLeaveCheck = Boolean(context.resume);
  for (let i = startIndex; i < path.length; i++) {
    const from = path[i - 1];
    const to = path[i];
    const firstWithdrawSquare = opts.withdraw && i === 1;
    if (!opts.step && !firstWithdrawSquare && !skipLeaveCheck) {
      const leavesThreat = state.combatants.some(
        (e) =>
          e.team !== actor.team &&
          canThreaten(e) &&
          isThreatenedBy(from, e.position, e.reachFeet) &&
          !isThreatenedBy(to, e.position, e.reachFeet),
      );
      if (leavesThreat) {
        const result = provokeAoo(state, actor, from, rng, "saiu de quadrado ameaçado", {
          aooMode: context.aooMode,
          interrupted: context.interrupted,
          remainingPath: path.slice(i - 1),
          moveOpts: opts,
          movement: true,
        });
        if (result !== "ok") {
          logWalkedPath(state, actor, traversed, opts);
          return result;
        }
      }
      if (!canAct(actor) && actor.hp <= 0) {
        logWalkedPath(state, actor, traversed, opts);
        return "stopped";
      }
    }
    skipLeaveCheck = false;
    actor.position = { ...to };
    traversed.push({ ...to });
  }
  actor.movedThisTurn = !opts.step;
  logWalkedPath(state, actor, traversed, opts);
  return "ok";
}

function threatenedByEnemy(state: CombatState, actor: Combatant): boolean {
  return state.combatants.some(
    (enemy) =>
      enemy.team !== actor.team &&
      canThreaten(enemy) &&
      isThreatenedBy(actor.position, enemy.position, enemy.reachFeet),
  );
}

function finishInterruptedAction(
  state: CombatState,
  actor: Combatant,
  action: CombatAction,
  rng: Rng,
): void {
  if (action.type === "move") {
    actor.usedMove = true;
  } else if (action.type === "five-foot-step") {
    actor.fiveFootStepUsed = true;
    actor.usedMove = true;
  } else if (action.type === "withdraw") {
    actor.usedMove = true;
    actor.usedStandard = true;
  } else if (action.type === "attack") {
    const target = state.combatants.find((c) => c.id === action.targetId);
    const attack = actor.attacks.find((a) => a.id === action.attackId) ?? actor.attacks[0];
    if (!target) throw new Error("Alvo inválido");
    resolveAttack(state, actor, target, attack, rng, { skipProvoke: true });
    actor.usedStandard = true;
  } else if (action.type === "full-attack") {
    const target = state.combatants.find((c) => c.id === action.targetId);
    const attack = actor.attacks.find((a) => a.id === action.attackId) ?? actor.attacks[0];
    if (!target) throw new Error("Alvo inválido");
    resolveAttack(state, actor, target, attack, rng, { skipProvoke: true });
    if (actor.bab >= 6 && target.hp > -10) {
      const second = { ...attack, attackBonus: attack.attackBonus - 5 };
      resolveAttack(state, actor, target, second, rng, { skipProvoke: true });
    }
    actor.usedFullRound = true;
    actor.usedStandard = true;
    actor.usedMove = true;
  } else if (action.type === "charge") {
    addCondition(actor, "charging");
    const target = state.combatants.find((c) => c.id === action.targetId);
    const attack = actor.attacks.find((a) => a.id === action.attackId) ?? actor.attacks[0];
    if (target && canAct(actor)) {
      resolveAttack(state, actor, target, attack, rng, { charge: true, skipProvoke: true });
    }
    actor.usedFullRound = true;
    actor.usedStandard = true;
    actor.usedMove = true;
  } else if (action.type === "cast") {
    resolveSpell(state, actor, action, rng, { skipProvoke: true });
    actor.usedStandard = true;
  }
}

function resumeAfterAoo(
  state: CombatState,
  rng: Rng,
  aooMode: AooMode,
): void {
  const pending = state.pendingAoo;
  if (!pending) return;
  const mover = state.combatants.find((c) => c.id === pending.moverId);
  if (!mover) {
    state.pendingAoo = undefined;
    return;
  }

  if (pending.remainingReactorIds.length > 0 && canAct(mover) && mover.hp > 0) {
    const result = provokeAoo(state, mover, pending.from, rng, pending.reason, {
      aooMode,
      interrupted: pending.interrupted,
      remainingPath: pending.remainingPath,
      remainingReactorIds: pending.remainingReactorIds,
      moveOpts: pending.moveOpts,
      movement: pending.reason === "saiu de quadrado ameaçado",
    });
    if (result === "paused") return;
    if (result === "stopped") {
      state.pendingAoo = undefined;
      return;
    }
  } else {
    state.pendingAoo = undefined;
  }

  if (state.pendingAoo) state.pendingAoo = undefined;
  if (!canAct(mover) && mover.hp <= 0) return;
  if (state.status !== "active") return;

  if (pending.remainingPath.length > 1) {
    const moveResult = executeMove(state, mover, pending.remainingPath, rng, pending.moveOpts, {
      aooMode,
      interrupted: pending.interrupted,
      resume: true,
    });
    if (moveResult !== "ok") return;
  }

  finishInterruptedAction(state, mover, pending.interrupted, rng);
}

function applyPendingReaction(
  state: CombatState,
  action: CombatAction,
  rng: Rng,
  aooMode: AooMode,
): void {
  const pending = state.pendingAoo;
  if (!pending) throw new Error("Não há ataque de oportunidade pendente");
  if (action.actorId !== pending.reactorId) {
    throw new Error("Não é a vez deste combatente reagir");
  }
  if (action.type !== "aoo" && action.type !== "decline-aoo") {
    throw new Error("Há um ataque de oportunidade pendente");
  }
  const reactor = state.combatants.find((c) => c.id === pending.reactorId);
  const mover = state.combatants.find((c) => c.id === pending.moverId);
  if (!reactor || !mover) throw new Error("Combatente da reação não encontrado");

  if (action.type === "aoo") {
    if (action.targetId && action.targetId !== mover.id) {
      throw new Error("Alvo inválido");
    }
    if (!canMakeAoo(reactor)) throw new Error("Ataque de oportunidade indisponível");
    resolveOneAoo(state, reactor, mover, rng, pending.reason);
  } else {
    log(state, {
      type: "aoo-declined",
      actorId: reactor.id,
      targetId: mover.id,
      message: `${reactor.name} deixou passar o ataque de oportunidade.`,
    });
  }

  resumeAfterAoo(state, rng, aooMode);
}

export function applyAction(
  state: CombatState,
  action: CombatAction,
  options: ApplyActionOptions = {},
): CombatState {
  const aooMode = options.aooMode ?? "auto";
  const next = cloneState(state);
  if (next.status !== "active") throw new Error("O combate já terminou");
  const rng = restoreRng(next.rngState);

  if (next.pendingAoo) {
    next.actionLog.push(action);
    applyPendingReaction(next, action, rng, aooMode);
    next.rngState = rng.state();
    checkEnd(next);
    if (next.status === "active" && !next.pendingAoo && !canAct(currentActor(next))) {
      advanceTurn(next, rng, false);
      next.rngState = rng.state();
    }
    return next;
  }

  const actor = currentActor(next);
  if (action.actorId !== actor.id) throw new Error("Não é o turno deste combatente");
  const legal = getLegalActions(next, actor.id);
  const match = legal.find((candidate) => actionsEqual(candidate, action));
  if (!match && action.type !== "end-turn") {
    throw new Error(`Ação ilegal: ${action.type}`);
  }

  next.actionLog.push(action);
  let paused = false;

  if (action.type === "end-turn") {
    advanceTurn(next, rng, true);
  } else if (action.type === "move" && action.path) {
    const result = executeMove(next, actor, action.path, rng, {}, {
      aooMode,
      interrupted: action,
    });
    if (result === "ok") actor.usedMove = true;
    paused = result === "paused";
  } else if (action.type === "five-foot-step" && action.path) {
    const result = executeMove(next, actor, action.path, rng, { step: true }, {
      aooMode,
      interrupted: action,
    });
    if (result === "ok") {
      actor.fiveFootStepUsed = true;
      actor.usedMove = true;
    }
    paused = result === "paused";
  } else if (action.type === "withdraw" && action.path) {
    addCondition(actor, "withdrawing");
    const result = executeMove(next, actor, action.path, rng, { withdraw: true }, {
      aooMode,
      interrupted: action,
    });
    if (result === "ok") {
      actor.usedMove = true;
      actor.usedStandard = true;
    }
    paused = result === "paused";
  } else if (action.type === "attack") {
    const target = next.combatants.find((c) => c.id === action.targetId);
    const attack = actor.attacks.find((a) => a.id === action.attackId) ?? actor.attacks[0];
    if (!target) throw new Error("Alvo inválido");
    const ranged = attack.kind === "ranged" || attack.kind === "ranged-touch";
    if (ranged && threatenedByEnemy(next, actor)) {
      const result = provokeAoo(
        next,
        actor,
        actor.position,
        rng,
        "ataque à distância em combate corpo a corpo",
        { aooMode, interrupted: action, remainingPath: [], moveOpts: {} },
      );
      if (result === "paused") paused = true;
      else if (result === "ok" && canAct(actor)) {
        resolveAttack(next, actor, target, attack, rng, { skipProvoke: true });
        actor.usedStandard = true;
      }
    } else {
      resolveAttack(next, actor, target, attack, rng, { skipProvoke: true });
      actor.usedStandard = true;
    }
  } else if (action.type === "full-attack") {
    const target = next.combatants.find((c) => c.id === action.targetId);
    const attack = actor.attacks.find((a) => a.id === action.attackId) ?? actor.attacks[0];
    if (!target) throw new Error("Alvo inválido");
    resolveAttack(next, actor, target, attack, rng, { skipProvoke: true });
    if (actor.bab >= 6 && target.hp > -10) {
      const second = { ...attack, attackBonus: attack.attackBonus - 5 };
      resolveAttack(next, actor, target, second, rng, { skipProvoke: true });
    }
    actor.usedFullRound = true;
    actor.usedStandard = true;
    actor.usedMove = true;
  } else if (action.type === "charge" && action.path) {
    const chargeTarget = next.combatants.find((c) => c.id === action.targetId);
    const result = executeMove(
      next,
      actor,
      action.path,
      rng,
      { charge: true, chargeTargetName: chargeTarget?.name },
      {
        aooMode,
        interrupted: action,
      },
    );
    if (result === "ok") {
      finishInterruptedAction(next, actor, action, rng);
    }
    paused = result === "paused";
  } else if (action.type === "total-defense") {
    addCondition(actor, "total-defense");
    actor.usedStandard = true;
    log(next, { type: "defend", actorId: actor.id, message: `${actor.name} assume defesa total.` });
  } else if (action.type === "cast") {
    if (threatenedByEnemy(next, actor)) {
      const result = provokeAoo(next, actor, actor.position, rng, "conjuração", {
        aooMode,
        interrupted: action,
        remainingPath: [],
        moveOpts: {},
      });
      if (result === "paused") paused = true;
      else if (result === "ok" && canAct(actor)) {
        resolveSpell(next, actor, action, rng, { skipProvoke: true });
        actor.usedStandard = true;
      }
    } else {
      resolveSpell(next, actor, action, rng, { skipProvoke: true });
      actor.usedStandard = true;
    }
  } else if (action.type === "stabilize") {
    const target = next.combatants.find((c) => c.id === action.targetId);
    if (target) {
      removeCondition(target, "dying");
      addCondition(target, "stable");
      log(next, { type: "stabilize", targetId: target.id, message: `${target.name} foi estabilizado.` });
    }
    actor.usedStandard = true;
  }

  if (!paused && hasCondition(actor, "disabled") && action.type !== "end-turn") {
    const hpBefore = actor.hp;
    actor.hp -= 1;
    if (actor.hp < 0) {
      addCondition(actor, "dying");
      addCondition(actor, "unconscious");
    }
    noteDown(next, actor, hpBefore);
  }

  next.rngState = rng.state();
  checkEnd(next);
  if (next.status === "active" && !paused && !next.pendingAoo && !canAct(currentActor(next))) {
    advanceTurn(next, rng, false);
    next.rngState = rng.state();
  }
  return next;
}

function actionsEqual(a: CombatAction, b: CombatAction): boolean {
  if (a.type !== b.type || a.actorId !== b.actorId) return false;
  if ((a.targetId ?? "") !== (b.targetId ?? "")) return false;
  if ((a.attackId ?? "") !== (b.attackId ?? "")) return false;
  if ((a.spellId ?? "") !== (b.spellId ?? "")) return false;
  if (a.destination && b.destination) {
    return a.destination.x === b.destination.x && a.destination.y === b.destination.y;
  }
  if (a.path && b.path) {
    return (
      a.path.length === b.path.length &&
      a.path.every((p, i) => p.x === b.path![i].x && p.y === b.path![i].y)
    );
  }
  return true;
}

export function replayCombat(input: {
  seed: number;
  party: Combatant[];
  monsters: Combatant[];
  map: ArenaMap;
  actions: CombatAction[];
}): CombatState {
  let state = startCombat(input);
  for (const action of input.actions) {
    state = applyAction(state, action);
  }
  return state;
}

export function publicAc(c: Combatant): number {
  return combatantAc(c, null, c.flatFooted ? "flat" : "normal", 0);
}
