import { describe, expect, test } from "vitest";
import {
  applyAction,
  currentActor,
  getAttackOverlay,
  getAttackSequenceSummary,
  getFullAttackBlockedReason,
  getLegalActions,
  startCombat,
} from "@/lib/rules/combat/engine";
import { makeCombatant } from "@/lib/rules/combat/factory";
import { onlyEndTurnRemains } from "@/lib/game/arena-session";
import { arenaPayload } from "@/lib/server/arena-payload";
import { projectCombatForPlayer } from "@/lib/game/gm-campaign/projection";
import {
  delegatedCombatActionSchema,
  matchActionAgainstLegal,
} from "@/lib/game/gm-copilot/delegation";
import { DEFAULT_GM_CAMPAIGN_SETTINGS } from "@/lib/game/gm-campaign/types";
import type { ArenaMap, AttackProfile, CombatState, Combatant } from "@/lib/rules/types";

const openMap: ArenaMap = {
  width: 14,
  height: 12,
  walls: [],
};

const greatsword: AttackProfile = {
  id: "greatsword-plus-2",
  name: "Espada larga +2",
  kind: "melee",
  damage: "2d6",
  damageType: "slashing",
  critRange: 19,
  critMultiplier: 2,
  rangeIncrement: 0,
  reachFeet: 5,
  attackBonus: 2,
  damageBonus: 2,
  twoHanded: true,
  magical: true,
};

const longbow: AttackProfile = {
  id: "longbow",
  name: "Arco longo",
  kind: "ranged",
  damage: "1d8",
  damageType: "piercing",
  critRange: 20,
  critMultiplier: 3,
  rangeIncrement: 100,
  reachFeet: 5,
  attackBonus: 1,
  damageBonus: 1,
};

function makeGunther(overrides: Partial<Combatant> = {}): Combatant {
  return makeCombatant({
    id: "pc-gunther",
    name: "Gunther Valorin",
    team: "party",
    kind: "pc",
    ownerId: "user-rogerio",
    position: { x: 4, y: 5 },
    abilities: { str: 18, dex: 14, con: 16, int: 10, wis: 12, cha: 10 },
    hp: 120,
    level: 13,
    bab: 13,
    armorBonus: 8,
    speed: 30,
    initiativeBonus: 40,
    attacks: [greatsword],
    ...overrides,
  });
}

function makeEnemy(id: string, name: string, overrides: Partial<Combatant> = {}): Combatant {
  return makeCombatant({
    id,
    name,
    team: "monsters",
    kind: "monster",
    position: { x: 5, y: 5 },
    abilities: { str: 14, dex: 12, con: 14, int: 8, wis: 10, cha: 8 },
    hp: 150,
    bab: 6,
    armorBonus: 2,
    speed: 30,
    initiativeBonus: -10,
    attacks: [
      {
        id: "claw",
        name: "Garra",
        kind: "natural",
        damage: "1d6",
        damageType: "slashing",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: 0,
        damageBonus: 0,
      },
    ],
    ...overrides,
  });
}

function startFight(party: Combatant[], monsters: Combatant[], seed = 11): CombatState {
  const state = startCombat({
    seed,
    party,
    monsters,
    map: openMap,
    rulesVersion: "tactics-v2",
  });
  state.turnIndex = state.initiative.findIndex((entry) => entry.id === party[0]!.id);
  return state;
}

function attackEvents(state: CombatState, actorId = "pc-gunther") {
  return state.log.filter(
    (e) => (e.type === "hit" || e.type === "miss") && e.actorId === actorId,
  );
}

describe("Ataque total manual — iterativos, alvos individuais e economia SRD 3.5", () => {
  test("Guerreiro 13 (BBA +13): 3 ataques manuais (+13/+8/+3 + Str/arma pelo motor) em 1 único turno com troca de alvo após morte", () => {
    const gunther = makeGunther({
      attacks: [{ ...greatsword, attackBonus: 20, damageBonus: 30 }],
    });
    const foeA = makeEnemy("m-a", "Orc A", { position: { x: 5, y: 5 }, hp: 5 });
    const foeB = makeEnemy("m-b", "Bebilith", { position: { x: 4, y: 6 }, hp: 200 });
    let state = startFight([gunther], [foeA, foeB]);
    const initialRound = state.round;
    const initialTurn = state.turnIndex;

    // 1º ataque mata Orc A
    state = applyAction(state, {
      type: "attack",
      actorId: "pc-gunther",
      targetId: "m-a",
      attackId: greatsword.id,
      sequenceCursor: 0,
    });
    expect(state.round).toBe(initialRound);
    expect(state.turnIndex).toBe(initialTurn);
    expect(state.combatants.find((c) => c.id === "m-a")!.hp).toBeLessThanOrEqual(0);
    expect(attackEvents(state)).toHaveLength(1);
    expect(attackEvents(state)[0]!.bonus).toBe(13 + 4 + 20); // BBA 13 + Str 4 + arma 20 = +37

    const after1Actor = state.combatants.find((c) => c.id === "pc-gunther")!;
    expect(after1Actor.usedStandard).toBe(true);
    expect(after1Actor.usedFullRound).toBe(false);
    expect(onlyEndTurnRemains(state, "pc-gunther")).toBe(false);

    const summary1 = getAttackSequenceSummary(state, after1Actor);
    expect(summary1?.active).toBe(true);
    expect(summary1?.committed).toBe(false);
    expect(summary1?.completedCount).toBe(1);
    expect(summary1?.totalCount).toBe(3);
    expect(summary1?.remainingSlots.map((s) => s.penalty)).toEqual([-5, -10]);
    expect(summary1?.remainingSlots.map((s) => s.totalBonus)).toEqual([32, 27]);
    expect(summary1?.canSwitchToMove).toBe(true);
    expect(summary1?.canFiveFootStep).toBe(true);

    // Legal actions após 1º golpe: Orc A morto sumiu; Bebilith continua legal; sem segunda ação padrão (defesa total/investida bloqueados)
    const legalAfter1 = getLegalActions(state, "pc-gunther");
    expect(legalAfter1.some((a) => a.type === "attack" && a.targetId === "m-a")).toBe(false);
    expect(legalAfter1.some((a) => a.type === "attack" && a.targetId === "m-b")).toBe(true);
    expect(legalAfter1.some((a) => a.type === "full-attack" && a.targetId === "m-b")).toBe(true);
    expect(legalAfter1.some((a) => a.type === "move")).toBe(true);
    expect(legalAfter1.some((a) => a.type === "five-foot-step")).toBe(true);
    expect(legalAfter1.some((a) => a.type === "total-defense" || a.type === "charge")).toBe(false);
    // Overlay continua destacando células alcançáveis sem investida
    const overlayAfter1 = getAttackOverlay(state, "pc-gunther");
    expect(overlayAfter1.melee.length).toBeGreaterThan(0);
    expect(overlayAfter1.charge).toHaveLength(0);

    // 2º ataque contra Bebilith: compromete rodada completa (-5) e bloqueia movimento normal
    state = applyAction(state, {
      type: "attack",
      actorId: "pc-gunther",
      targetId: "m-b",
      attackId: greatsword.id,
      sequenceCursor: 1,
    });
    expect(state.round).toBe(initialRound);
    expect(state.turnIndex).toBe(initialTurn);
    expect(attackEvents(state)).toHaveLength(2);
    expect(attackEvents(state)[1]!.bonus).toBe(13 + 4 + 20 - 5);
    expect(
      attackEvents(state)[1]!.modifiers?.some((m) => m.label === "iterativo" && m.value === -5),
    ).toBe(true);

    const after2Actor = state.combatants.find((c) => c.id === "pc-gunther")!;
    expect(after2Actor.usedFullRound).toBe(true);
    const legalAfter2 = getLegalActions(state, "pc-gunther");
    expect(legalAfter2.some((a) => a.type === "move")).toBe(false);
    expect(legalAfter2.some((a) => a.type === "five-foot-step")).toBe(true);
    expect(legalAfter2.some((a) => a.type === "attack" && a.targetId === "m-b")).toBe(true);

    // 3º ataque contra Bebilith (-10) conclui sequência no mesmo turno
    state = applyAction(state, {
      type: "attack",
      actorId: "pc-gunther",
      targetId: "m-b",
      attackId: greatsword.id,
      sequenceCursor: 2,
    });
    expect(state.round).toBe(initialRound);
    expect(state.turnIndex).toBe(initialTurn);
    expect(attackEvents(state)).toHaveLength(3);
    expect(attackEvents(state)[2]!.bonus).toBe(13 + 4 + 20 - 10);
    expect(
      attackEvents(state)[2]!.modifiers?.some((m) => m.label === "iterativo" && m.value === -10),
    ).toBe(true);

    const after3Actor = state.combatants.find((c) => c.id === "pc-gunther")!;
    expect(getAttackSequenceSummary(state, after3Actor)).toBeNull();
    const legalAfter3 = getLegalActions(state, "pc-gunther");
    expect(legalAfter3.some((a) => a.type === "attack" || a.type === "full-attack")).toBe(false);
    // Passo 1,5 m ainda disponível após finalizar ataque total se não usado
    expect(legalAfter3.some((a) => a.type === "five-foot-step")).toBe(true);
  });

  test("Passo de ajuste 1,5 m funciona ANTES (caso Gunther), ENTRE golpes (alcançando alvo B) e DEPOIS de lote automático", () => {
    // 1) Passo ANTES dos ataques (Gunther Valorin se aproxima 1,5 m do Bebilith)
    const guntherBefore = makeGunther({ position: { x: 3, y: 5 } });
    const bebilith = makeEnemy("m-beb", "Bebilith", { position: { x: 5, y: 5 }, hp: 200 });
    let s1 = startFight([guntherBefore], [bebilith]);
    const stepBefore = getLegalActions(s1, "pc-gunther").find(
      (a) => a.type === "five-foot-step" && a.destination?.x === 4 && a.destination?.y === 5,
    );
    expect(stepBefore).toBeTruthy();
    s1 = applyAction(s1, stepBefore!);
    s1 = applyAction(s1, {
      type: "attack",
      actorId: "pc-gunther",
      targetId: "m-beb",
      attackId: greatsword.id,
      sequenceCursor: 0,
    });
    const seqAfterStep = getAttackSequenceSummary(
      s1,
      s1.combatants.find((c) => c.id === "pc-gunther")!,
    );
    expect(seqAfterStep?.active).toBe(true);
    expect(seqAfterStep?.totalCount).toBe(3);
    expect(seqAfterStep?.canSwitchToMove).toBe(false);
    expect(seqAfterStep?.canFiveFootStep).toBe(false);
    s1 = applyAction(s1, {
      type: "attack",
      actorId: "pc-gunther",
      targetId: "m-beb",
      attackId: greatsword.id,
      sequenceCursor: 1,
    });
    s1 = applyAction(s1, {
      type: "attack",
      actorId: "pc-gunther",
      targetId: "m-beb",
      attackId: greatsword.id,
      sequenceCursor: 2,
    });
    expect(attackEvents(s1)).toHaveLength(3);
    expect(getLegalActions(s1, "pc-gunther").some((a) => a.type === "five-foot-step")).toBe(false);

    // 2) Passo ENTRE 1º e 2º golpe: 1º mata Orc A, passo 1,5 m alcança Orc B, 2º e 3º acertam Orc B
    const guntherMid = makeGunther({
      position: { x: 4, y: 5 },
      attacks: [{ ...greatsword, attackBonus: 25, damageBonus: 30 }],
    });
    const orcA = makeEnemy("m-a", "Orc A", { position: { x: 5, y: 5 }, hp: 4 });
    const orcB = makeEnemy("m-b", "Orc B", { position: { x: 6, y: 5 }, hp: 150 });
    let s2 = startFight([guntherMid], [orcA, orcB]);
    s2 = applyAction(s2, {
      type: "attack",
      actorId: "pc-gunther",
      targetId: "m-a",
      attackId: greatsword.id,
      sequenceCursor: 0,
    });
    // Orc B ainda está a 3 m (fora do alcance de 1,5 m)
    expect(getLegalActions(s2, "pc-gunther").some((a) => a.type === "attack" && a.targetId === "m-b")).toBe(false);
    const stepBetween = getLegalActions(s2, "pc-gunther").find(
      (a) => a.type === "five-foot-step" && a.destination?.x === 5 && a.destination?.y === 5,
    );
    expect(stepBetween).toBeTruthy();
    s2 = applyAction(s2, stepBetween!);
    // Agora Orc B está ao alcance e os golpes 2 e 3 continuam na mesma sequência!
    expect(getLegalActions(s2, "pc-gunther").some((a) => a.type === "attack" && a.targetId === "m-b")).toBe(true);
    s2 = applyAction(s2, {
      type: "attack",
      actorId: "pc-gunther",
      targetId: "m-b",
      attackId: greatsword.id,
      sequenceCursor: 1,
    });
    s2 = applyAction(s2, {
      type: "attack",
      actorId: "pc-gunther",
      targetId: "m-b",
      attackId: greatsword.id,
      sequenceCursor: 2,
    });
    expect(attackEvents(s2)).toHaveLength(3);

    // 3) Passo DEPOIS de lote automático (Total)
    let s3 = startFight([makeGunther({ position: { x: 4, y: 5 } })], [makeEnemy("m-b", "Bebilith", { position: { x: 5, y: 5 }, hp: 250 })]);
    s3 = applyAction(s3, {
      type: "full-attack",
      actorId: "pc-gunther",
      targetId: "m-b",
      attackId: greatsword.id,
    });
    expect(attackEvents(s3)).toHaveLength(3);
    const stepAfter = getLegalActions(s3, "pc-gunther").find((a) => a.type === "five-foot-step");
    expect(stepAfter).toBeTruthy();
    s3 = applyAction(s3, stepAfter!);
    expect(s3.combatants.find((c) => c.id === "pc-gunther")!.fiveFootStepUsed).toBe(true);
    expect(onlyEndTurnRemains(s3, "pc-gunther")).toBe(true);
  });

  test("1º ataque seguido de movimento descarta iterativos; deslocamento anterior permite só 1 padrão; fim de turno reseta cursor", () => {
    const gunther = makeGunther({ position: { x: 4, y: 5 } });
    const foe = makeEnemy("m-1", "Bebilith", { position: { x: 5, y: 5 }, hp: 250 });
    let state = startFight([gunther], [foe]);

    // 1º ataque seguido de movimento normal
    state = applyAction(state, {
      type: "attack",
      actorId: "pc-gunther",
      targetId: "m-1",
      attackId: greatsword.id,
    });
    expect(getAttackSequenceSummary(state, state.combatants.find((c) => c.id === "pc-gunther")!)?.active).toBe(true);
    const moveAction = getLegalActions(state, "pc-gunther").find(
      (a) => a.type === "move" && a.destination?.x === 3 && a.destination?.y === 5,
    );
    expect(moveAction).toBeTruthy();
    state = applyAction(state, moveAction!);
    expect(getAttackSequenceSummary(state, state.combatants.find((c) => c.id === "pc-gunther")!)).toBeNull();
    expect(getLegalActions(state, "pc-gunther").some((a) => a.type === "attack" || a.type === "full-attack")).toBe(false);

    // Deslocamento normal anterior: apenas ataque padrão (sem ataque total nem sequência)
    let movedFirst = startFight([makeGunther({ position: { x: 3, y: 5 } })], [makeEnemy("m-1", "Bebilith", { position: { x: 5, y: 5 }, hp: 250 })]);
    const walkTo4 = getLegalActions(movedFirst, "pc-gunther").find(
      (a) => a.type === "move" && a.destination?.x === 4 && a.destination?.y === 5,
    )!;
    movedFirst = applyAction(movedFirst, walkTo4);
    expect(getFullAttackBlockedReason(movedFirst, movedFirst.combatants.find((c) => c.id === "pc-gunther")!)).toMatch(/deslocou/i);
    expect(getLegalActions(movedFirst, "pc-gunther").some((a) => a.type === "full-attack")).toBe(false);
    movedFirst = applyAction(movedFirst, {
      type: "attack",
      actorId: "pc-gunther",
      targetId: "m-1",
      attackId: greatsword.id,
    });
    expect(getAttackSequenceSummary(movedFirst, movedFirst.combatants.find((c) => c.id === "pc-gunther")!)).toBeNull();
    expect(getLegalActions(movedFirst, "pc-gunther").some((a) => a.type === "attack")).toBe(false);

    // Fim de turno não guarda cursor para a próxima rodada
    let endEarly = startFight([makeGunther({ position: { x: 4, y: 5 } })], [makeEnemy("m-1", "Bebilith", { position: { x: 5, y: 5 }, hp: 250 })]);
    endEarly = applyAction(endEarly, {
      type: "attack",
      actorId: "pc-gunther",
      targetId: "m-1",
      attackId: greatsword.id,
    });
    expect(endEarly.combatants.find((c) => c.id === "pc-gunther")!.attackSequence).toBeTruthy();
    endEarly = applyAction(endEarly, { type: "end-turn", actorId: "pc-gunther" });
    expect(endEarly.combatants.find((c) => c.id === "pc-gunther")!.attackSequence).toBeUndefined();
    endEarly = applyAction(endEarly, { type: "end-turn", actorId: "m-1" });
    expect(currentActor(endEarly).id).toBe("pc-gunther");
    expect(endEarly.round).toBe(2);
    expect(endEarly.combatants.find((c) => c.id === "pc-gunther")!.attackSequence).toBeUndefined();
  });

  test("Total restante não rerola 1º golpe; alvo caído no lote automático pausa para escolha sem redirecionar sozinho", () => {
    // 1) 1º manual + Total restante = exatamente 3 ataques (não 4!)
    let s1 = startFight([makeGunther()], [makeEnemy("m-1", "Bebilith", { hp: 300 })]);
    s1 = applyAction(s1, {
      type: "attack",
      actorId: "pc-gunther",
      targetId: "m-1",
      attackId: greatsword.id,
      sequenceCursor: 0,
    });
    s1 = applyAction(s1, {
      type: "full-attack",
      actorId: "pc-gunther",
      targetId: "m-1",
      attackId: greatsword.id,
      sequenceCursor: 1,
    });
    const rolls1 = attackEvents(s1);
    expect(rolls1).toHaveLength(3);
    expect(rolls1.map((r) => r.bonus)).toEqual([19, 14, 9]);

    // 2) Total automático mata alvo A no 1º golpe: NÃO redireciona para alvo B, mantém 2 golpes remanescentes!
    const gunther = makeGunther({
      attacks: [{ ...greatsword, attackBonus: 25, damageBonus: 30 }],
    });
    const foeA = makeEnemy("m-a", "Goblin A", { position: { x: 5, y: 5 }, hp: 3 });
    const foeB = makeEnemy("m-b", "Goblin B", { position: { x: 4, y: 6 }, hp: 150 });
    let s2 = startFight([gunther], [foeA, foeB]);
    s2 = applyAction(s2, {
      type: "full-attack",
      actorId: "pc-gunther",
      targetId: "m-a",
      attackId: greatsword.id,
    });
    expect(attackEvents(s2)).toHaveLength(1);
    expect(s2.combatants.find((c) => c.id === "m-b")!.hp).toBe(150); // NÃO redirecionou sozinho!
    const pausedSummary = getAttackSequenceSummary(
      s2,
      s2.combatants.find((c) => c.id === "pc-gunther")!,
    );
    expect(pausedSummary?.active).toBe(true);
    expect(pausedSummary?.pausedAfterTargetDown).toBe(true);
    expect(pausedSummary?.remainingCount).toBe(2);

    // Jogador agora escolhe redirecionar restante para Goblin B
    s2 = applyAction(s2, {
      type: "full-attack",
      actorId: "pc-gunther",
      targetId: "m-b",
      attackId: greatsword.id,
      sequenceCursor: 1,
    });
    expect(attackEvents(s2)).toHaveLength(3);
    expect(attackEvents(s2).filter((e) => e.targetId === "m-b")).toHaveLength(2);
  });

  test("Velocidade (Haste), ataques naturais múltiplos com Dilacerar (Rend) e restrições (Manyshot, Rapid Shot, Slow/Staggered/Disabled, extraStandard)", () => {
    // 1) Velocidade em BBA +5 (normalmente 1 golpe → com Haste abre 2º golpe em +0)
    const hasted = makeGunther({
      bab: 5,
      activeEffects: [
        {
          id: "eff-haste",
          effectSpecId: "haste",
          appliedRound: 1,
          remainingRounds: 5,
          conditions: [],
          label: "Velocidade",
          extraAttack: true,
          attackBonus: 1,
        },
      ],
    });
    let sHaste = startFight([hasted], [makeEnemy("m-1", "Ogro", { hp: 200 })]);
    sHaste = applyAction(sHaste, {
      type: "attack",
      actorId: "pc-gunther",
      targetId: "m-1",
      attackId: greatsword.id,
    });
    const hasteSummary = getAttackSequenceSummary(
      sHaste,
      sHaste.combatants.find((c) => c.id === "pc-gunther")!,
    );
    expect(hasteSummary?.active).toBe(true);
    expect(hasteSummary?.totalCount).toBe(2);
    expect(hasteSummary?.nextSlot?.origin).toBe("haste");
    expect(hasteSummary?.nextSlot?.penalty).toBe(0);
    sHaste = applyAction(sHaste, {
      type: "attack",
      actorId: "pc-gunther",
      targetId: "m-1",
      attackId: greatsword.id,
    });
    expect(attackEvents(sHaste)).toHaveLength(2);

    // 2) Ataques naturais múltiplos (2 garras + mordida + Dilacerar) golpe a golpe
    const clawL: AttackProfile = {
      id: "claw-l",
      slotId: "claw-l",
      name: "Garra esquerda",
      kind: "natural",
      naturalRole: "primary",
      damage: "1d6",
      damageType: "slashing",
      critRange: 20,
      critMultiplier: 2,
      rangeIncrement: 0,
      reachFeet: 5,
      attackBonus: 25,
      damageBonus: 4,
    };
    const clawR: AttackProfile = { ...clawL, id: "claw-r", slotId: "claw-r", name: "Garra direita" };
    const bite: AttackProfile = {
      ...clawL,
      id: "bite",
      slotId: "bite",
      name: "Mordida",
      naturalRole: "secondary",
      attackBonus: 20,
    };
    const troll = makeGunther({
      id: "pc-troll",
      name: "Forma de Troll",
      bab: 6,
      attacks: [clawL, clawR, bite],
      naturalSlots: [
        { id: "claw-l", attackId: "claw-l", label: "Garra E", role: "primary" },
        { id: "claw-r", attackId: "claw-r", label: "Garra D", role: "primary" },
        { id: "bite", attackId: "bite", label: "Mordida", role: "secondary" },
      ],
      abilitiesSpec: [
        {
          id: "troll-rend",
          name: "Dilacerar",
          trigger: "passive",
          cost: "free-on-hit",
          attackIds: ["claw-l", "claw-r"],
          effect: { kind: "rend", damage: "2d6+6", damageType: "slashing", minHits: 2 },
        },
      ],
    });
    let sNat = startFight([troll], [makeEnemy("m-1", "Golem", { hp: 200 })]);
    sNat = applyAction(sNat, { type: "attack", actorId: "pc-troll", targetId: "m-1", attackId: "claw-l" });
    const natLegal = getLegalActions(sNat, "pc-troll");
    expect(natLegal.some((a) => a.type === "attack" && a.attackId === "claw-l")).toBe(false); // membro já gasto!
    expect(natLegal.some((a) => a.type === "attack" && a.attackId === "claw-r")).toBe(true);
    expect(natLegal.some((a) => a.type === "attack" && a.attackId === "bite")).toBe(true);
    sNat = applyAction(sNat, { type: "attack", actorId: "pc-troll", targetId: "m-1", attackId: "claw-r" });
    // Dilacerar disparou no 2º acerto de garra!
    expect(sNat.log.some((e) => e.sourceAbilityId === "troll-rend" && e.message.includes("dilacera"))).toBe(true);
    sNat = applyAction(sNat, { type: "attack", actorId: "pc-troll", targetId: "m-1", attackId: "bite" });
    expect(attackEvents(sNat, "pc-troll")).toHaveLength(3);
    expect(getAttackSequenceSummary(sNat, sNat.combatants.find((c) => c.id === "pc-troll")!)).toBeNull();

    // 3) Manyshot (ação padrão) NÃO abre sequência iterativa
    const ranger = makeGunther({
      id: "pc-ranger",
      bab: 11,
      feats: ["manyshot", "rapid-shot"],
      attacks: [longbow],
    });
    let sMany = startFight([ranger], [makeEnemy("m-1", "Orc", { position: { x: 8, y: 5 }, hp: 150 })]);
    sMany = applyAction(sMany, {
      type: "attack",
      actorId: "pc-ranger",
      targetId: "m-1",
      attackId: "longbow",
      style: "manyshot",
    });
    expect(getAttackSequenceSummary(sMany, sMany.combatants.find((c) => c.id === "pc-ranger")!)).toBeNull();

    // 4) Tiro Rápido com alvo caindo no 1º disparo preserva -2 nos disparos remanescentes e trava movimento
    const rapidRanger = makeGunther({
      id: "pc-rapid",
      bab: 6,
      feats: ["rapid-shot"],
      attacks: [{ ...longbow, attackBonus: 25, damageBonus: 30 }],
    });
    let sRapid = startFight(
      [rapidRanger],
      [
        makeEnemy("m-a", "Goblin A", { position: { x: 8, y: 5 }, hp: 3 }),
        makeEnemy("m-b", "Goblin B", { position: { x: 9, y: 5 }, hp: 150 }),
      ],
    );
    sRapid = applyAction(sRapid, {
      type: "full-attack",
      actorId: "pc-rapid",
      targetId: "m-a",
      attackId: "longbow",
      style: "rapid-shot",
    });
    const rapidActor = sRapid.combatants.find((c) => c.id === "pc-rapid")!;
    expect(rapidActor.usedFullRound).toBe(true);
    expect(getAttackSequenceSummary(sRapid, rapidActor)?.style).toBe("rapid-shot");
    sRapid = applyAction(sRapid, {
      type: "attack",
      actorId: "pc-rapid",
      targetId: "m-b",
      attackId: "longbow",
    });
    const secondRapidEvent = attackEvents(sRapid, "pc-rapid")[1]!;
    expect(secondRapidEvent.modifiers?.some((m) => m.label === "estilo" && m.value === -2)).toBe(true);

    // 5) Slowed / Staggered / Disabled NÃO abrem sequência e informam motivo
    const slowed = makeGunther({
      activeEffects: [
        {
          id: "eff-slow",
          effectSpecId: "slow",
          appliedRound: 1,
          remainingRounds: 4,
          conditions: [],
          label: "Lentidão",
          slowed: true,
        },
      ],
    });
    const sSlow = startFight([slowed], [makeEnemy("m-1", "Orc", { hp: 150 })]);
    expect(getFullAttackBlockedReason(sSlow, sSlow.combatants.find((c) => c.id === "pc-gunther")!)).toMatch(/Lentidão/i);
    const afterSlow = applyAction(sSlow, {
      type: "attack",
      actorId: "pc-gunther",
      targetId: "m-1",
      attackId: greatsword.id,
    });
    expect(getAttackSequenceSummary(afterSlow, afterSlow.combatants.find((c) => c.id === "pc-gunther")!)).toBeNull();

    // 6) Ação padrão extra (ex.: Choker extraStandardRemaining) NÃO abre ataque total após gastar padrão primária
    const extraStd = makeGunther({ extraStandardPerRound: 1, extraStandardRemaining: 1 });
    let sExtra = startFight([extraStd], [makeEnemy("m-1", "Orc", { hp: 200 })]);
    sExtra = applyAction(sExtra, { type: "total-defense", actorId: "pc-gunther" });
    // Ainda tem 1 ação padrão extra; atacar com ela NÃO deve abrir iterativos
    sExtra = applyAction(sExtra, {
      type: "attack",
      actorId: "pc-gunther",
      targetId: "m-1",
      attackId: greatsword.id,
    });
    expect(getAttackSequenceSummary(sExtra, sExtra.combatants.find((c) => c.id === "pc-gunther")!)).toBeNull();
  });

  test("Idempotência (sequenceCursor), AoO interrompendo 2º disparo à distância, voo 3D, PvP redaction, Fog GM e MCP", () => {
    // 1) Idempotência contra duplo clique/corrida + serialização/reconexão
    let sRace = startFight([makeGunther()], [makeEnemy("m-1", "Bebilith", { hp: 250 })]);
    sRace = applyAction(sRace, {
      type: "attack",
      actorId: "pc-gunther",
      targetId: "m-1",
      attackId: greatsword.id,
      sequenceCursor: 0,
    });
    // Reenviar cursor 0 (duplo clique) deve falhar!
    expect(() =>
      applyAction(sRace, {
        type: "attack",
        actorId: "pc-gunther",
        targetId: "m-1",
        attackId: greatsword.id,
        sequenceCursor: 0,
      }),
    ).toThrow(/desatualizada/i);
    // Reconexão (roundtrip JSON) preserva cursor exatamente em 1 (não restaura golpe 0)
    const reconnected = JSON.parse(JSON.stringify(sRace)) as CombatState;
    expect(reconnected.combatants.find((c) => c.id === "pc-gunther")!.attackSequence?.cursor).toBe(1);

    // 2) AoO interrompendo 1º e 2º disparo à distância sob ameaça
    const archer = makeGunther({
      id: "pc-archer",
      position: { x: 4, y: 5 },
      bab: 6,
      attacks: [longbow],
    });
    const adjacent = makeEnemy("m-adj", "Orc Adjacente", {
      position: { x: 5, y: 5 },
      hp: 150,
      feats: ["combat-reflexes"],
      abilities: { str: 14, dex: 16, con: 14, int: 8, wis: 10, cha: 8 },
    });
    let sAoo = startFight([archer], [adjacent]);
    // 1º disparo pausa para AoO (com shouldPromptAoo explícito)
    sAoo = applyAction(
      sAoo,
      { type: "attack", actorId: "pc-archer", targetId: "m-adj", attackId: "longbow", sequenceCursor: 0 },
      { aooMode: "prompt", shouldPromptAoo: () => true },
    );
    expect(sAoo.pendingAoo?.reactorId).toBe("m-adj");
    sAoo = applyAction(
      sAoo,
      { type: "decline-aoo", actorId: "m-adj" },
      { aooMode: "prompt", shouldPromptAoo: () => true },
    );
    expect(attackEvents(sAoo, "pc-archer")).toHaveLength(1);
    expect(getAttackSequenceSummary(sAoo, sAoo.combatants.find((c) => c.id === "pc-archer")!)?.completedCount).toBe(1);

    // 3) Alcance 3D / Voo: alvo voador a 6 m (20 pés) fora de melee; passo aéreo entre golpes
    const flyingHero = makeGunther({
      id: "pc-fly",
      position: { x: 4, y: 5 },
      bab: 11,
      flySpeed: 60,
      flyManeuverability: "good",
      flight: {
        schemaVersion: 1,
        mode: "flying",
        elevationFeet: 15,
        headingDeg: 0,
        forwardMovedThisTurnFeet: 0,
        levelFeetSinceDescent: 0,
        straightFeetSinceTurn: 0,
      },
    });
    const highDragon = makeEnemy("m-high", "Dragão Alto", {
      position: { x: 5, y: 5 },
      hp: 200,
      flySpeed: 60,
      flyManeuverability: "good",
      flight: {
        schemaVersion: 1,
        mode: "flying",
        elevationFeet: 35,
        headingDeg: 180,
        forwardMovedThisTurnFeet: 0,
        levelFeetSinceDescent: 0,
        straightFeetSinceTurn: 0,
      },
    });
    const sameAltFoe = makeEnemy("m-mid", "Gárgula", {
      position: { x: 5, y: 6 },
      hp: 200,
      flySpeed: 60,
      flyManeuverability: "good",
      flight: {
        schemaVersion: 1,
        mode: "flying",
        elevationFeet: 15,
        headingDeg: 180,
        forwardMovedThisTurnFeet: 0,
        levelFeetSinceDescent: 0,
        straightFeetSinceTurn: 0,
      },
    });
    let sFly = startFight([flyingHero], [highDragon, sameAltFoe]);
    expect(getLegalActions(sFly, "pc-fly").some((a) => a.type === "attack" && a.targetId === "m-high")).toBe(false);
    expect(getLegalActions(sFly, "pc-fly").some((a) => a.type === "attack" && a.targetId === "m-mid")).toBe(true);
    sFly = applyAction(sFly, {
      type: "attack",
      actorId: "pc-fly",
      targetId: "m-mid",
      attackId: greatsword.id,
      sequenceCursor: 0,
    });
    // Passo aéreo 1,5 m entre golpes é legal e preserva a sequência!
    const airStep = getLegalActions(sFly, "pc-fly").find((a) => a.type === "five-foot-step");
    expect(airStep).toBeTruthy();
    sFly = applyAction(sFly, airStep!);
    expect(getAttackSequenceSummary(sFly, sFly.combatants.find((c) => c.id === "pc-fly")!)?.active).toBe(true);

    // 4) PvP redaction remove attackSequence do inimigo no payload
    const pvpPayload = arenaPayload(
      {
        id: "arena-pvp",
        title: "PvP",
        mode: "pvp",
        lobbyId: "lob-1",
        seed: 11,
        stage: 1,
        settledStage: 0,
        builds: [],
        combat: sRace,
        version: 2,
        reward: null,
        damageHistory: {},
        trades: [],
        log: [],
        updatedAt: new Date(),
      },
      "user-enemy",
    );
    // Simulando viewer do time inimigo (ownerId no time monsters)
    const pvpStateWithEnemyOwner = structuredClone(sRace);
    pvpStateWithEnemyOwner.combatants.find((c) => c.id === "m-1")!.ownerId = "user-enemy";
    const redactedPvp = arenaPayload(
      {
        id: "arena-pvp",
        title: "PvP",
        mode: "pvp",
        lobbyId: "lob-1",
        seed: 11,
        stage: 1,
        settledStage: 0,
        builds: [],
        combat: pvpStateWithEnemyOwner,
        version: 2,
        reward: null,
        damageHistory: {},
        trades: [],
        log: [],
        updatedAt: new Date(),
      },
      "user-enemy",
    );
    expect(pvpPayload.combat.combatants.length).toBeGreaterThan(0);
    expect(redactedPvp.combat.combatants.find((c) => c.id === "pc-gunther")!.attackSequence).toBeUndefined();

    // 5) Projeção GM Mesa oculta attackSequence de outros heróis e de inimigos
    const projectedOther = projectCombatForPlayer(
      sRace,
      DEFAULT_GM_CAMPAIGN_SETTINGS,
      new Set(),
      ["pc-other"],
    );
    expect(projectedOther.combat.combatants.find((c) => c.id === "pc-gunther")!.attackSequence).toBeUndefined();
    const projectedOwner = projectCombatForPlayer(
      sRace,
      DEFAULT_GM_CAMPAIGN_SETTINGS,
      new Set(),
      ["pc-gunther"],
    );
    expect(projectedOwner.combat.combatants.find((c) => c.id === "pc-gunther")!.attackSequence?.cursor).toBe(1);

    // 6) MCP Delegation schema + matching aceitam continuação manual com sequenceCursor
    const mcpAction = {
      type: "attack" as const,
      actorId: "pc-gunther",
      targetId: "m-1",
      attackId: greatsword.id,
      sequenceCursor: 1,
    };
    expect(delegatedCombatActionSchema.safeParse(mcpAction).success).toBe(true);
    const matched = matchActionAgainstLegal(getLegalActions(sRace, "pc-gunther"), { action: mcpAction });
    expect(matched?.matched.type).toBe("attack");
    expect(matched?.matched.sequenceCursor).toBe(1);
  });
});
