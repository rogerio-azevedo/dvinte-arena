import {keyOf} from "@/lib/rules/grid";
import { describe, expect, test } from "vitest";
import { generateCharacter } from "@/lib/game/generate-character";
import {
  startArenaCombat,
  startTacticalScenarioCombat,
} from "@/lib/game/arena-session";
import { segmentByTurn, stageSummary, logUsesExplicitSeq, unseenEventsForPlayback } from "@/lib/game/dice-feed";
import { startEncounterFromRevision } from "@/lib/game/gm-campaign/engine";
import { projectCombatForPlayer } from "@/lib/game/gm-campaign/projection";
import { DEFAULT_GM_CAMPAIGN_SETTINGS } from "@/lib/game/gm-campaign/types";
import { startPvpCombat } from "@/lib/game/pvp";
import { VALDORIA_CHAPTERS } from "@/lib/campaign/valdoria";
import { buildCampaignChapterCombat } from "@/lib/campaign/encounter";
import { createStoryCompanionSnapshot } from "@/lib/campaign/companions";
import {
  CH05_CAPTAIN_ENCOUNTER_ID,
  CH05_STRONGBOX_INTERACTABLE_ID,
  triggerStrongboxMimicEncounter,
} from "@/lib/campaign/post-combat-mimic";
import { projectCampaignCombatForViewer } from "@/lib/campaign/vision";
import { effectiveAbilityScoreDetailed } from "@/lib/rules/ability-damage";
import { combatantFromBuild } from "@/lib/game/build-character";
import { abilityModifier } from "@/lib/rules/character";
import { effectiveSaveBreakdown, immunityReasonForSave } from "@/lib/rules/checks";
import { applyActiveEffect,tickActiveEffects } from "@/lib/rules/conditions";
import {
  applyAction,
  currentActor,
  getLegalActions,
  previewMoveTo,
  startCombat,
} from "@/lib/rules/combat/engine";
import { makeCombatant } from "@/lib/rules/combat/factory";
import {
  combatantFromAnimalCompanion,
  computeAnimalCompanionSheet,
  type AnimalCompanionRecord,
} from "@/lib/rules/companions";
import { restoreRng, rollD20, rollDice } from "@/lib/rules/dice";
import { combatantAcFast } from "@/lib/rules/stat-breakdowns";
import type { ArenaMap, CharacterBuild, Combatant, CombatState } from "@/lib/rules/types";
import { arenaPayload } from "@/lib/server/arena-payload";
import { detectTamperedCombatActionPayload } from "@/lib/rules/interactive-rolls/core";
import { emptyPrivatePounceGrapple,preparePrivatePounceGrapple,settlePrivateAiPounceGrapple,reconcilePrivatePounceOverlap } from "@/lib/rules/combat/fleshraker-pounce-grapple-private";
import { canShareCell,releaseHold } from "@/lib/rules/combat/maneuvers";
import { canOccupySpace3D } from "@/lib/rules/flight";
import { isPounceOverlapThreat,isCombatantThreatenedBy } from "@/lib/rules/terrain";
import { stripPrivateSummonFields } from "@/lib/rules/spells/p3b-summoning/state-projection";


const OPEN_MAP: ArenaMap = { width: 10, height: 10, walls: [] };

function makeSummitBuild(druidLevel = 8, warshaperLevel = 5): CharacterBuild {
  const level = druidLevel + warshaperLevel;
  const base = generateCharacter({ level, classId: "druid", seed: 777 + level });
  const classes =
    warshaperLevel > 0
      ? [
          { classId: "druid" as const, level: druidLevel },
          { classId: "warshaper" as const, level: warshaperLevel },
        ]
      : [{ classId: "druid" as const, level: druidLevel }];
  return {
    ...base,
    id: "hero-summit",
    name: "Summit",
    ownerId: "user-jardel",
    classId: "druid",
    level,
    classes,
    baseScores: { str: 12, dex: 14, con: 15, int: 10, wis: 18, cha: 10 },
  };
}

function makeDinoRecord(ownerEntityId = "hero-summit"): AnimalCompanionRecord {
  return {
    id: "comp-dino-sauro",
    ownerContext: "gm_hero",
    ownerEntityId,
    ownerUserId: "user-jardel",
    kind: "animal-companion",
    name: "Dino Sauro",
    speciesId: "fleshraker",
    miniId: "fleshraker-dino",
    status: "active",
    knownTricks: ["attack", "defend", "heel", "down", "track", "come"],
    bonusTricks: ["fetch", "guard"],
    feats: ["toughness", "improved-natural-attack", "weapon-focus"],
    skillRanks: {},
    vitals: {
      currentHp: 39,
      maxHp: 39,
      nonlethalDamage: 0,
      conditions: [],
      updatedAt: "2026-12-27T00:00:00Z",
    },
    revision: 1,
    createdAt: "2026-12-27T00:00:00Z",
    updatedAt: "2026-12-27T00:00:00Z",
  };
}

function makeSummitCombatant(druidLevel = 8, warshaperLevel = 5, pos = { x: 2, y: 1 }): Combatant {
  const totalLevel = druidLevel + warshaperLevel;
  return makeCombatant({
    id: "hero-summit",
    name: "Summit",
    team: "party",
    ownerId: "user-jardel",
    kind: "pc",
    position: pos,
    abilities: { str: 12, dex: 14, con: 15, int: 10, wis: 18, cha: 10 },
    hp: 90,
    bab: 9,
    level: totalLevel,
    hitDiceCount: totalLevel,
    druidLevel,
    warshaperLevel,
    wildShapeUsesMax: 3,
    familiarWildShapeFormIds: ["fleshraker"],
    attacks: [
      {
        id: "quarterstaff",
        name: "Bordão",
        kind: "melee",
        damage: "1d6",
        damageType: "bludgeoning",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: 0,
        damageBonus: 0,
      },
    ],
  });
}

function makeDinoCombatant(ownerBuild = makeSummitBuild(8, 5), pos = { x: 1, y: 2 }): Combatant {
  const rec = makeDinoRecord(ownerBuild.id);
  const sheet = computeAnimalCompanionSheet(ownerBuild, rec);
  return combatantFromAnimalCompanion(
    sheet,
    rec,
    { id: ownerBuild.id, team: "party", ownerId: ownerBuild.ownerId },
    pos,
  );
}

function makeSyntheticTarget(opts: {
  id?: string;
  name?: string;
  fort: number;
  dex?: number;
  ref?: number;
  hp?: number;
  armorBonus?: number;
  naturalArmor?: number;
  undead?: boolean;
  construct?: boolean;
  poisonImmune?: boolean;
  creatureType?: string;
  team?: "monsters" | "party";
  kind?: "monster" | "pc";
  ownerId?: string;
  position?: { x: number; y: number };
}): Combatant {
  const dex = opts.dex ?? 16;
  const target = makeCombatant({
    id: opts.id ?? "target-synth",
    name: opts.name ?? "Alvo Sintético",
    team: opts.team ?? "monsters",
    kind: opts.kind ?? "monster",
    ownerId: opts.ownerId,
    position: opts.position ?? { x: 2, y: 2 },
    abilities: { str: 12, dex, con: opts.undead || opts.construct ? 10 : 14, int: 10, wis: 10, cha: 10 },
    hp: opts.hp ?? 5000,
    bab: 1,
    armorBonus: opts.armorBonus ?? 0,
    naturalArmor: opts.naturalArmor ?? 0,
    undead: opts.undead,
    construct: opts.construct,
    poisonImmune: opts.poisonImmune,
    creatureType: opts.creatureType ?? (opts.undead ? "Undead" : opts.construct ? "Construct" : "Humanoid"),
    attacks: [
      {
        id: "club",
        name: "Clava",
        kind: "melee",
        damage: "1d4",
        damageType: "bludgeoning",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: 0,
        damageBonus: 0,
      },
    ],
  });
  target.saves = { fort: opts.fort, ref: opts.ref ?? 2 + abilityModifier(dex), will: 0 };
  return target;
}

function resolveAllPendingInit(state: CombatState, nowMs = 2000): CombatState {
  let next = state;
  while (next.interactiveRolls?.phase === "initiative") {
    const req = next.interactiveRolls.pending.find((p) => p.status === "pending");
    if (!req) break;
    next = applyAction(
      next,
      { type: "resolve-roll", actorId: req.actorId, rollRequestId: req.id },
      { nowMs },
    );
  }
  return next;
}

function placeAdjacentFree(state: CombatState, actorId: string, targetId: string): void {
  const actor = state.combatants.find((c) => c.id === actorId)!;
  const target = state.combatants.find((c) => c.id === targetId)!;
  const walls = new Set(state.map.walls);
  const occupied = new Set(
    state.combatants.filter((c) => c.id !== actorId).map((c) => `${c.position.x},${c.position.y}`),
  );
  for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
    const x = target.position.x + dx;
    const y = target.position.y + dy;
    const key = `${x},${y}`;
    if (x >= 0 && y >= 0 && x < state.map.width && y < state.map.height && !walls.has(key) && !occupied.has(key)) {
      actor.position = { x, y };
      return;
    }
  }
  throw new Error(`Sem quadrado livre adjacente a ${targetId}`);
}

function advanceToActor(state: CombatState, actorId: string, nowMs = 2000): CombatState {
  let next = state;
  for (let i = 0; i < 12 && currentActor(next).id !== actorId; i++) {
    next = applyAction(next, { type: "end-turn", actorId: currentActor(next).id }, { nowMs });
  }
  if (currentActor(next).id !== actorId) {
    throw new Error(`Não alcançou turno de ${actorId}`);
  }
  return next;
}

function findSeedProducingSaveRoll(
  buildState: (seed: number) => { state: CombatState; actorId: string; targetId: string },
  predicate: (saveRoll: number, hitRoll: number) => boolean,
  attackId = "claw-left",
): { seed: number; stateBefore: CombatState; stateAfter: CombatState; saveRoll: number; hitRoll: number } {
  for (let seed = 1; seed <= 5000; seed++) {
    const { state: before, actorId, targetId } = buildState(seed);
    const lb = before.log.length;
    const after = applyAction(
      before,
      { type: "attack", actorId, targetId, attackId },
      { nowMs: 2500 },
    );
    const evs = after.log.slice(lb);
    const hitEv = evs.find((e) => e.type === "hit" && e.actorId === actorId && e.targetId === targetId);
    const saveEv = evs.find((e) => e.type === "save" && e.sourceAbilityId === "fleshraker-poison");
    if (!hitEv || !saveEv || !saveEv.dice?.length) continue;
    const hitRoll = hitEv.dice![0]!.value;
    const saveRoll = saveEv.dice[0]!.value;
    if (predicate(saveRoll, hitRoll)) {
      return { seed, stateBefore: before, stateAfter: after, saveRoll, hitRoll };
    }
  }
  throw new Error("Nenhuma seed encontrada para o critério de teste");
}

describe("P0 Veneno do Dino Sauro e Summit transformado — auditoria completa", () => {
  test("1. Trace exato de RNG/d20 por seed: garras e cauda disparam veneno; mordida, erro e golpe letal não disparam", () => {
    const dino = makeDinoCombatant();
    dino.bab = 20;
    const target = makeSyntheticTarget({ fort: 5, hp: 500 });
    const base = startCombat({
      seed: 101,
      party: [dino],
      monsters: [target],
      map: OPEN_MAP,
      rulesVersion: "checks-v3",
      transformationAbilityVersion: "srd-ex-trigger-v1",
    });
    const turnReady = advanceToActor(base, dino.id);
    // Tira flat-footed para verificar CA com Destreza ativa
    turnReady.combatants.find((c) => c.id === target.id)!.flatFooted = false;

    // (a) Garra esquerda, garra direita e cauda: verificamos consumo exato de RNG passo a passo
    for (const atkId of ["claw-left", "claw-right", "tail"] as const) {
      const pre = structuredClone(turnReady);
      const spyRng = restoreRng(pre.rngState);
      const expectedAtkD20 = rollD20(spyRng);
      const isThreat = expectedAtkD20 === 20;
      let mult = 1;
      if (isThreat) {
        const confirmD20 = rollD20(spyRng);
        if (confirmD20 !== 1 && (confirmD20 === 20 || confirmD20 + 20 >= 10)) mult = 2;
      }
      for (let i = 0; i < mult; i++) rollDice(spyRng, "1d6");
      const expectedSaveD20 = expectedAtkD20 === 1 ? null : rollD20(spyRng);
      const expectedSavePassed =
        expectedSaveD20 === null
          ? null
          : expectedSaveD20 !== 1 && (expectedSaveD20 === 20 || expectedSaveD20 + 5 >= 15);
      const expectedPoisonDmg =
        expectedSavePassed === false ? rollDice(spyRng, "1d6").rolls[0]! : null;
      const expectedFinalRngState = spyRng.state();

      const lb = pre.log.length;
      const after = applyAction(pre, { type: "attack", actorId: dino.id, targetId: target.id, attackId: atkId });
      const evs = after.log.slice(lb);
      const hitEv = evs.find((e) => e.type === "hit" || e.type === "miss")!;
      expect(hitEv.dice?.[0]?.value).toBe(expectedAtkD20);
      if (expectedAtkD20 !== 1) {
        const saveEv = evs.find((e) => e.type === "save" && e.sourceAbilityId === "fleshraker-poison")!;
        expect(saveEv).toBeDefined();
        expect(saveEv.dc).toBe(15);
        expect(saveEv.dice?.[0]?.value).toBe(expectedSaveD20);
        expect(saveEv.check?.status).toBe(expectedSavePassed ? "success" : "fail");
        if (!expectedSavePassed) {
          const condEv = evs.find((e) => e.type === "condition" && e.tag === "poison")!;
          expect(condEv.dice).toEqual([{ sides: 6, value: expectedPoisonDmg }]);
          expect(condEv.total).toBe(expectedPoisonDmg);
        }
      }
      expect(after.rngState).toBe(expectedFinalRngState);
    }

    // (b) Mordida legitimamente SEM veneno
    {
      const pre = structuredClone(turnReady);
      const lb = pre.log.length;
      const afterBite = applyAction(pre, { type: "attack", actorId: dino.id, targetId: target.id, attackId: "bite" });
      const evs = afterBite.log.slice(lb);
      expect(evs.some((e) => e.type === "hit")).toBe(true);
      expect(evs.some((e) => e.sourceAbilityId === "fleshraker-poison")).toBe(false);
    }

    // (c) Erro de ataque NÃO dispara veneno
    {
      const highAc = makeSyntheticTarget({ fort: 0, armorBonus: 40, hp: 500 });
      const lowDino = makeDinoCombatant();
      const s = advanceToActor(
        startCombat({ seed: 5, party: [lowDino], monsters: [highAc], map: OPEN_MAP, rulesVersion: "checks-v3" }),
        lowDino.id,
      );
      const lb = s.log.length;
      const afterMiss = applyAction(s, { type: "attack", actorId: lowDino.id, targetId: highAc.id, attackId: "claw-left" });
      const evs = afterMiss.log.slice(lb);
      expect(evs.some((e) => e.type === "miss")).toBe(true);
      expect(evs.some((e) => e.sourceAbilityId === "fleshraker-poison")).toBe(false);
    }

    // (d) Golpe que derruba/mata o alvo (hp <= 0) não dispara veneno
    {
      const fragile = makeSyntheticTarget({ fort: 0, hp: 1 });
      const strongDino = makeDinoCombatant();
      strongDino.bab = 20;
      const s = advanceToActor(
        startCombat({ seed: 101, party: [strongDino], monsters: [fragile], map: OPEN_MAP, rulesVersion: "checks-v3" }),
        strongDino.id,
      );
      const lb = s.log.length;
      const afterKill = applyAction(s, { type: "attack", actorId: strongDino.id, targetId: fragile.id, attackId: "claw-left" });
      expect(afterKill.combatants.find((c) => c.id === fragile.id)!.hp).toBeLessThanOrEqual(0);
      expect(afterKill.log.slice(lb).some((e) => e.sourceAbilityId === "fleshraker-poison")).toBe(false);
    }

    // (e) Ataque total (full-attack) dispara veneno nas 2 garras e na cauda (3 testes) e ZERO na mordida
    {
      const pre = structuredClone(turnReady);
      const legal = getLegalActions(pre);
      const fullAtk = legal.find((a) => a.type === "full-attack" && a.targetId === target.id)!;
      const lb = pre.log.length;
      const afterFull = applyAction(pre, fullAtk);
      const evs = afterFull.log.slice(lb);
      const hitAttackIds = evs.filter((e) => e.type === "hit").map((e) => e.attackId);
      const poisonSaves = evs.filter((e) => e.type === "save" && e.sourceAbilityId === "fleshraker-poison");
      const expectedPoisonCount = hitAttackIds.filter((id) => id === "claw-left" || id === "claw-right" || id === "tail").length;
      expect(evs.filter(e => e.type === "hit" || e.type === "miss").map(e => e.attackId)).toEqual(["claw-left", "claw-right", "tail"]);
      expect(hitAttackIds).not.toContain("bite");
      expect(poisonSaves).toHaveLength(expectedPoisonCount);
      expect(poisonSaves.every((e) => e.dc === 15)).toBe(true);
    }
  });

  test("MM III: investida inclui duas garras, uma secundária e um rake sem veneno; Dino e forma independentes", () => {
    const dino = makeDinoCombatant(makeSummitBuild(), { x: 1, y: 2 });
    const target = makeSyntheticTarget({ fort: -100, dex: 6, hp: 5000, position: { x: 5, y: 2 } });
    const state = advanceToActor(startCombat({ seed: 95, party: [dino], monsters: [target], map: OPEN_MAP, rulesVersion: "checks-v3" }), dino.id);
    const charge = getLegalActions(state).find(a => a.type === "charge" && a.targetId === target.id && a.attackId === "claw-left");
    expect(charge).toBeDefined();
    const after = applyAction(state, charge!);
    const log = after.log.slice(state.log.length);
    const attacks = log.filter(e => e.type === "hit" || e.type === "miss");
    expect(attacks.map(e => e.attackId)).toEqual(["claw-left","claw-right","tail","fleshraker-rake"]);
    expect(after.combatants.find(c => c.id === dino.id)?.attacks.some(a => a.id === "fleshraker-rake")).toBe(false);
    expect(log.filter(e => e.sourceAbilityId === "fleshraker-poison" && e.type === "save")).toHaveLength(attacks.filter(e => e.type === "hit" && e.attackId !== "fleshraker-rake").length);
    expect(log.some(e => e.tag === "fleshraker-trip-chain-manual")).toBe(true);
    expect(after.combatants.find(c => c.id === target.id)?.conditions).not.toContain("pinned");
  });

  test("MM III: Summit já transformado executa Bote Saltador pelo mesmo motor, sem herdar ação de Dino", () => {
    const summit = makeSummitCombatant(8, 5, {x:1,y:2});
    const target = makeSyntheticTarget({fort:-100,dex:6,hp:5000,position:{x:5,y:2}});
    let state = advanceToActor(startCombat({seed:95,party:[summit],monsters:[target],map:OPEN_MAP,rulesVersion:"checks-v3",transformationAbilityVersion:"srd-ex-trigger-v1"}),summit.id);
    state = applyAction(state,{type:"transform",actorId:summit.id,formId:"fleshraker",transformationSource:"wild-shape"});
    state = applyAction(state,{type:"end-turn",actorId:summit.id});
    state = advanceToActor(state,summit.id);
    const charge = getLegalActions(state).find(a=>a.type==="charge"&&a.targetId===target.id&&a.attackId==="claw-left");
    expect(charge).toBeDefined();
    const after = applyAction(state,charge!);
    expect(after.log.slice(state.log.length).filter(e=>e.type==="hit"||e.type==="miss").map(e=>e.attackId)).toEqual(["claw-left","claw-right","tail","fleshraker-rake"]);
    expect(after.combatants.find(c=>c.id===summit.id)?.companionMeta).toBeUndefined();
  });

  test("MM III: mordida e cauda no mesmo alvo são incompatíveis mesmo após reload", () => {
    const dino = makeDinoCombatant();
    const target = makeSyntheticTarget({ fort: -100, dex: 6 });
    const state = advanceToActor(startCombat({ seed: 95, party: [dino], monsters: [target], map: OPEN_MAP, rulesVersion: "checks-v3" }), dino.id);
    const legal = getLegalActions(state);
    const bite = legal.find(a => a.type === "full-attack" && a.targetId === target.id && a.attackId === "bite" && a.sequence?.some(s => s.attackId === "bite"));
    expect(bite).toBeDefined();
    const result = applyAction(state, bite!);
    const attacks = result.log.slice(state.log.length).filter(e => e.type === "hit" || e.type === "miss");
    expect(attacks.map(e => e.attackId)).toEqual(["claw-left","claw-right","bite"]);
    expect(result.log.slice(state.log.length).some(e => e.attackId === "tail")).toBe(false);
    const manual = legal.find(a => a.type === "attack" && a.targetId === target.id && a.attackId === "bite");
    expect(manual).toBeDefined();
    const reloaded = JSON.parse(JSON.stringify(applyAction(state, manual!))) as CombatState;
    expect(getLegalActions(reloaded).some(a => a.type === "attack" && a.targetId === target.id && a.attackId === "tail")).toBe(false);
  });

  test("MM III: alvos divididos permitidos, tentativa registrada não vaza nomes ocultos; rodada seguinte libera", () => {
    const dino = makeDinoCombatant();
    const a = makeSyntheticTarget({id:"mm3-a",fort:-100,dex:6,position:{x:2,y:2}});
    const b = makeSyntheticTarget({id:"mm3-hidden-b",name:"Hidden B",fort:-100,dex:6,position:{x:1,y:3}});
    const state = advanceToActor(startCombat({seed:95,party:[dino],monsters:[a,b],map:OPEN_MAP,rulesVersion:"checks-v3"}),dino.id);
    const first = getLegalActions(state).find(x=>x.type==="attack"&&x.attackId==="bite"&&x.targetId===a.id)!;
    expect(first).toBeDefined();
    let after = applyAction(state,first);
    expect(getLegalActions(after).some(x=>x.type==="attack"&&x.attackId==="tail"&&x.targetId===a.id)).toBe(false);
    const tail = getLegalActions(after).find(x=>x.type==="attack"&&x.attackId==="tail"&&x.targetId===b.id);
    expect(tail).toBeDefined();
    after = applyAction(after,tail!);
    expect(after.log.some(e=>e.sourceAbilityId==="fleshraker-secondary-exclusion"&&e.attackId==="tail"&&e.targetId===b.id)).toBe(true);
    const view = projectCombatForPlayer(after,DEFAULT_GM_CAMPAIGN_SETTINGS,new Set([b.id]),[dino.id],dino.ownerId);
    expect(JSON.stringify(view.combat.log)).not.toContain(b.id);
    expect(JSON.stringify(view.combat.log)).not.toContain("Hidden B");
    after=applyAction(after,{type:"end-turn",actorId:dino.id});
    after=advanceToActor(after,dino.id);
    expect(getLegalActions(after).some(x=>x.type==="attack"&&x.attackId==="tail"&&x.targetId===a.id)).toBe(true);
  });

  test("2. Testes determinísticos: natural 1 falha (mesmo Fort +18 vs CD 15), natural 20 passa (mesmo Fort -10 vs CD 15), falha/sucesso não naturais e imunidades sem consumo de RNG", () => {
    const buildWithFort = (fort: number, extra?: Partial<Parameters<typeof makeSyntheticTarget>[0]>) => (seed: number) => {
      const dino = makeDinoCombatant();
      dino.bab = 20;
      const foe = makeSyntheticTarget({ fort, hp: 500, ...extra });
      let s = startCombat({
        seed,
        party: [dino],
        monsters: [foe],
        map: OPEN_MAP,
        rulesVersion: "checks-v3",
        transformationAbilityVersion: "srd-ex-trigger-v1",
        interactiveRolls: { enabled: true, defaultTimeoutMs: 10_000, nowMs: 1000 },
      });
      s = resolveAllPendingInit(s, 1500);
      s = advanceToActor(s, dino.id, 2000);
      s.combatants.find((c) => c.id === foe.id)!.flatFooted = false;
      return { state: s, actorId: dino.id, targetId: foe.id };
    };

    // (a) Natural 1 falha mesmo com Fort +18 vs CD 15 (1 + 18 = 19 >= 15, mas 1 natural sempre falha!)
    const nat1 = findSeedProducingSaveRoll(buildWithFort(18), (roll) => roll === 1);
    const nat1Evs = nat1.stateAfter.log.slice(nat1.stateBefore.log.length);
    const nat1Save = nat1Evs.find((e) => e.type === "save" && e.sourceAbilityId === "fleshraker-poison")!;
    const nat1Cond = nat1Evs.find((e) => e.type === "condition" && e.tag === "poison")!;
    expect(nat1Save.dice).toEqual([{ sides: 20, value: 1 }]);
    expect(nat1Save.bonus).toBe(18);
    expect(nat1Save.total).toBe(19);
    expect(nat1Save.dc).toBe(15);
    expect(nat1Save.natural).toBe(1);
    expect(nat1Save.check?.status).toBe("fail");
    expect(nat1Save.message).toContain("falha");
    expect(nat1Save.message).toContain("(1 natural)");
    expect(nat1Cond.dice?.[0]?.sides).toBe(6);
    expect(nat1Cond.total).toBeGreaterThanOrEqual(1);
    expect(nat1.stateAfter.combatants.find((c) => c.id === "target-synth")!.abilityDamage?.dex).toBe(nat1Cond.total);

    // (b) Natural 20 passa mesmo com Fort -10 vs CD 15 (20 - 10 = 10 < 15, mas 20 natural sempre passa!)
    const nat20 = findSeedProducingSaveRoll(buildWithFort(-10), (roll) => roll === 20);
    const nat20Evs = nat20.stateAfter.log.slice(nat20.stateBefore.log.length);
    const nat20Save = nat20Evs.find((e) => e.type === "save" && e.sourceAbilityId === "fleshraker-poison")!;
    expect(nat20Save.dice).toEqual([{ sides: 20, value: 20 }]);
    expect(nat20Save.total).toBe(10);
    expect(nat20Save.dc).toBe(15);
    expect(nat20Save.natural).toBe(20);
    expect(nat20Save.check?.status).toBe("success");
    expect(nat20Save.message).toContain("resiste");
    expect(nat20Save.message).toContain("(20 natural)");
    expect(nat20Evs.some((e) => e.type === "condition" && e.tag === "poison")).toBe(false);
    expect(nat20.stateAfter.combatants.find((c) => c.id === "target-synth")!.abilityDamage?.dex ?? 0).toBe(0);

    // (c) Falha não natural (d20 em 2..9 com Fort +5 -> total 7..14 < 15)
    const nonNatFail = findSeedProducingSaveRoll(buildWithFort(5), (roll) => roll >= 2 && roll <= 9);
    const failEvs = nonNatFail.stateAfter.log.slice(nonNatFail.stateBefore.log.length);
    const failSave = failEvs.find((e) => e.type === "save" && e.sourceAbilityId === "fleshraker-poison")!;
    expect(failSave.natural).toBeUndefined();
    expect(failSave.total).toBe(nonNatFail.saveRoll + 5);
    expect(failSave.check?.status).toBe("fail");
    expect(failEvs.some((e) => e.type === "condition" && e.tag === "poison")).toBe(true);

    // (d) Sucesso não natural (d20 em 10..19 com Fort +5 -> total 15..24 >= 15)
    const nonNatPass = findSeedProducingSaveRoll(buildWithFort(5), (roll) => roll >= 10 && roll <= 19);
    const passEvs = nonNatPass.stateAfter.log.slice(nonNatPass.stateBefore.log.length);
    const passSave = passEvs.find((e) => e.type === "save" && e.sourceAbilityId === "fleshraker-poison")!;
    expect(passSave.natural).toBeUndefined();
    expect(passSave.total).toBe(nonNatPass.saveRoll + 5);
    expect(passSave.check?.status).toBe("success");
    expect(passEvs.some((e) => e.type === "condition" && e.tag === "poison")).toBe(false);

    // (e) Imunidades (undead, construct, poisonImmune): status=immune, zero consumo de RNG de save/dano, zero DEX damage
    for (const immCase of [
      { label: "undead", extra: { undead: true } },
      { label: "construct", extra: { construct: true } },
      { label: "poisonImmune", extra: { poisonImmune: true } },
    ] as const) {
      const { state: pre, actorId, targetId } = buildWithFort(0, immCase.extra)(101);
      const spy = restoreRng(pre.rngState);
      const atkRoll = rollD20(spy);
      expect(atkRoll).not.toBe(1);
      if (atkRoll === 20) {
        const cRoll = rollD20(spy);
        rollDice(spy, "1d6");
        if (cRoll !== 1) rollDice(spy, "1d6");
      } else {
        rollDice(spy, "1d6");
      }
      const rngAfterPhysicalHitOnly = spy.state();
      const lb = pre.log.length;
      const after = applyAction(pre, { type: "attack", actorId, targetId, attackId: "claw-left" }, { nowMs: 2500 });
      const evs = after.log.slice(lb);
      const saveEv = evs.find((e) => e.type === "save" && e.sourceAbilityId === "fleshraker-poison")!;
      expect(saveEv.check?.status).toBe("immune");
      expect(saveEv.dice).toBeUndefined();
      expect(after.rngState).toBe(rngAfterPhysicalHitOnly);
      expect(evs.some((e) => e.type === "condition" && e.tag === "poison")).toBe(false);
      expect(after.combatants.find((c) => c.id === targetId)!.abilityDamage?.dex ?? 0).toBe(0);
    }
  });

  test("3. Summit transformado em Fleshraker: CD dinâmica (Druida 8 = 16; Warshaper 5 CON 19 = 20; Vigor do Urso CON 23 = 22), garras/cauda vs mordida", () => {
    const summit = makeSummitCombatant(8, 5);
    summit.bab = 20;
    const foe = makeSyntheticTarget({ fort: 8, hp: 500 });
    let state = startCombat({
      seed: 202,
      party: [summit],
      monsters: [foe],
      map: OPEN_MAP,
      rulesVersion: "checks-v3",
      transformationAbilityVersion: "srd-ex-trigger-v1",
      interactiveRolls: { enabled: true, defaultTimeoutMs: 10_000, nowMs: 1000 },
    });
    state = resolveAllPendingInit(state, 1500);
    state = advanceToActor(state, summit.id, 2000);
    state = applyAction(
      state,
      { type: "transform", actorId: summit.id, formId: "fleshraker", transformationSource: "wild-shape" },
      { nowMs: 2100 },
    );
    state = applyAction(state, { type: "end-turn", actorId: summit.id }, { nowMs: 2200 });
    state = advanceToActor(state, summit.id, 2300);

    // 13 DV + CON 19 (15 + 4 Corpo Mórfico => +4) -> CD 20
    const lb1 = state.log.length;
    const afterClaw = applyAction(
      state,
      { type: "attack", actorId: summit.id, targetId: foe.id, attackId: "claw-left" },
      { nowMs: 2400 },
    );
    const save20 = afterClaw.log.slice(lb1).find((e) => e.type === "save" && e.sourceAbilityId === "fleshraker-poison")!;
    expect(save20.dc).toBe(20);
    expect(afterClaw.interactiveRolls?.pending.filter((p) => p.status === "pending")).toHaveLength(0);

    // Com Vigor do Urso (+4 CON -> CON 23 -> +6) -> CD 22 no gatilho sem retransformar!
    const buffed = structuredClone(state);
    applyActiveEffect(buffed.combatants.find((c) => c.id === summit.id)!, {
      id: "bears-endurance-qa",
      effectSpecId: "spell:bears-endurance",
      appliedRound: buffed.round,
      durationRounds: 80,
      remainingRounds: 80,
      conditions: [],
      abilityBonus: { con: 4 },
      label: "Vigor do Urso",
    });
    const lb2 = buffed.log.length;
    const afterBuffClaw = applyAction(
      buffed,
      { type: "attack", actorId: summit.id, targetId: foe.id, attackId: "tail" },
      { nowMs: 2500 },
    );
    const save22 = afterBuffClaw.log.slice(lb2).find((e) => e.type === "save" && e.sourceAbilityId === "fleshraker-poison")!;
    expect(save22.dc).toBe(22);

    // Mordida de Summit transformado também NÃO injeta veneno
    const lb3 = state.log.length;
    const afterBite = applyAction(
      state,
      { type: "attack", actorId: summit.id, targetId: foe.id, attackId: "bite" },
      { nowMs: 2400 },
    );
    expect(afterBite.log.slice(lb3).some((e) => e.sourceAbilityId === "fleshraker-poison")).toBe(false);
  });

  test.each([
    { fort: 0, expectedFailRate: 0.7 },
    { fort: 4, expectedFailRate: 0.5 },
    { fort: 8, expectedFailRate: 0.3 },
    { fort: 10, expectedFailRate: 0.2 },
    { fort: 13, expectedFailRate: 0.05 },
    { fort: 14, expectedFailRate: 0.05 },
    { fort: 18, expectedFailRate: 0.05 },
  ])(
    "4. Simulação de 1.000 saves reais para Fort +$fort (sem matar alvo): distribuição esperada de d20, natural 1/20, DEX efetiva, CA, Reflexos, log e ActiveEffect",
    (profile) => {
      const dino = makeDinoCombatant();
      dino.bab = 25;
      const target = makeSyntheticTarget({ fort: profile.fort, dex: 16, ref: 5, hp: 50000 });
      let state = startCombat({
        seed: 5000 + profile.fort * 37,
        party: [dino],
        monsters: [target],
        map: OPEN_MAP,
        rulesVersion: "checks-v3",
        transformationAbilityVersion: "srd-ex-trigger-v1",
        interactiveRolls: { enabled: true, defaultTimeoutMs: 10_000, nowMs: 1000 },
      });
      state = resolveAllPendingInit(state, 1500);
      state = advanceToActor(state, dino.id, 2000);

      let saves = 0;
      let fails = 0;
      let nat1Count = 0;
      let nat1Fails = 0;
      let nat20Count = 0;
      let nat20Passes = 0;
      const faces = new Array<number>(21).fill(0);

      let iter = 0;
      while (saves < 1000 && iter < 1500) {
        iter++;
        const liveTarget = state.combatants.find((c) => c.id === target.id)!;
        liveTarget.hp = 50000;
        liveTarget.flatFooted = false;
        liveTarget.abilityDamage = undefined;
        liveTarget.conditions = [];
        liveTarget.activeEffects = [];
        const liveDino = state.combatants.find((c) => c.id === dino.id)!;
        liveDino.usedStandard = false;
        liveDino.usedMove = false;
        liveDino.usedFullRound = false;
        liveDino.attackSequence = undefined;

        const baseAc = combatantAcFast(liveTarget, null, "normal", 0);
        const baseTouchAc = combatantAcFast(liveTarget, null, "touch", 0);
        const baseRef = effectiveSaveBreakdown(liveTarget, "ref").total;
        const baseDex = effectiveAbilityScoreDetailed(liveTarget, "dex")!;

        const lb = state.log.length;
        state = applyAction(
          state,
          { type: "attack", actorId: dino.id, targetId: target.id, attackId: "claw-left" },
          { nowMs: 2500 + iter },
        );
        const evs = state.log.slice(lb);
        const saveEv = evs.find((e) => e.type === "save" && e.sourceAbilityId === "fleshraker-poison");
        if (!saveEv) continue;

        saves++;
        const roll = saveEv.dice![0]!.value;
        faces[roll] = (faces[roll] ?? 0) + 1;
        const passed = saveEv.check?.status === "success";
        if (!passed) fails++;
        if (roll === 1) {
          nat1Count++;
          if (!passed) nat1Fails++;
        }
        if (roll === 20) {
          nat20Count++;
          if (passed) nat20Passes++;
        }

        const afterTarget = state.combatants.find((c) => c.id === target.id)!;
        const condEv = evs.find((e) => e.type === "condition" && e.tag === "poison");
        if (!passed) {
          expect(condEv).toBeDefined();
          expect(condEv!.dice).toHaveLength(1);
          expect(condEv!.dice![0]!.sides).toBe(6);
          const dmg = condEv!.total!;
          expect(dmg).toBeGreaterThanOrEqual(1);
          expect(dmg).toBeLessThanOrEqual(6);
          expect(afterTarget.abilityDamage?.dex).toBe(dmg);
          const effDex = effectiveAbilityScoreDetailed(afterTarget, "dex")!;
          expect(effDex).toBe(baseDex - dmg);
          const dexModDelta = abilityModifier(effDex) - abilityModifier(baseDex);
          expect(combatantAcFast(afterTarget, null, "normal", 0)).toBe(baseAc + dexModDelta);
          expect(combatantAcFast(afterTarget, null, "touch", 0)).toBe(baseTouchAc + dexModDelta);
          expect(effectiveSaveBreakdown(afterTarget, "ref").total).toBe(baseRef + dexModDelta);
          const poisonEff = afterTarget.activeEffects?.find((e) => e.effectSpecId === "poison:fleshraker-poison");
          expect(poisonEff).toBeDefined();
          expect(poisonEff!.durationRounds).toBe(10);
          expect(poisonEff!.remainingRounds).toBe(10);
          expect(poisonEff!.dc).toBe(15);
        } else {
          expect(condEv).toBeUndefined();
          expect(afterTarget.abilityDamage?.dex ?? 0).toBe(0);
          expect(effectiveAbilityScoreDetailed(afterTarget, "dex")).toBe(baseDex);
          expect(combatantAcFast(afterTarget, null, "normal", 0)).toBe(baseAc);
          expect(effectiveSaveBreakdown(afterTarget, "ref").total).toBe(baseRef);
          expect(afterTarget.activeEffects?.some((e) => e.effectSpecId === "poison:fleshraker-poison")).toBe(false);
        }
        state.log = [];
        state.actionLog = [];
      }

      expect(saves).toBe(1000);
      for (let f = 1; f <= 20; f++) {
        expect(faces[f]).toBeGreaterThan(20);
        expect(faces[f]).toBeLessThan(85);
      }
      expect(nat1Count).toBeGreaterThan(20);
      expect(nat1Fails).toBe(nat1Count);
      expect(nat20Count).toBeGreaterThan(20);
      expect(nat20Passes).toBe(nat20Count);
      const observedFailRate = fails / saves;
      expect(Math.abs(observedFailRate - profile.expectedFailRate)).toBeLessThan(0.045);
    },
    45_000,
  );

  test("4b. Dano cumulativo de DES por veneno zera Destreza e aplica paralisado + indefeso", () => {
    const frail = makeSyntheticTarget({ fort: -10, dex: 2, hp: 500 });
    const dino = makeDinoCombatant();
    dino.bab = 25;
    let pState = startCombat({ seed: 12, party: [dino], monsters: [frail], map: OPEN_MAP, rulesVersion: "checks-v3" });
    pState = advanceToActor(pState, dino.id);
    for (let i = 0; i < 6; i++) {
      const t = pState.combatants.find((c) => c.id === frail.id)!;
      if ((effectiveAbilityScoreDetailed(t, "dex") ?? 1) === 0) break;
      const d = pState.combatants.find((c) => c.id === dino.id)!;
      d.usedStandard = false;
      d.usedFullRound = false;
      d.attackSequence = undefined;
      pState = applyAction(pState, { type: "attack", actorId: dino.id, targetId: frail.id, attackId: "claw-left" });
    }
    const paralyzedFoe = pState.combatants.find((c) => c.id === frail.id)!;
    expect(effectiveAbilityScoreDetailed(paralyzedFoe, "dex")).toBe(0);
    expect(paralyzedFoe.conditions).toContain("paralyzed");
    expect(paralyzedFoe.conditions).toContain("helpless");
  });

  test("5. Fluxo interativo monster-poison-save (alvo PC/companheiro em PvP ou monstro venenoso): falha/sucesso natural e não natural + timeout sem aprovação automática", () => {
    const buildInteractiveTarget = (fort: number) => (seed: number) => {
      const dino = makeDinoCombatant();
      dino.bab = 20;
      const victimPc = makeSyntheticTarget({
        id: "pc-victim",
        name: "Alden",
        fort,
        dex: 14,
        hp: 500,
        team: "monsters",
        kind: "pc",
        ownerId: "user-pvp-red",
      });
      let s = startCombat({
        seed,
        party: [dino],
        monsters: [victimPc],
        map: OPEN_MAP,
        rulesVersion: "checks-v3",
        transformationAbilityVersion: "srd-ex-trigger-v1",
        interactiveRolls: { enabled: true, defaultTimeoutMs: 10_000, nowMs: 1000 },
      });
      s = resolveAllPendingInit(s, 1500);
      s = advanceToActor(s, dino.id, 2000);
      s.combatants.find((c) => c.id === victimPc.id)!.flatFooted = false;
      return { state: s, actorId: dino.id, targetId: victimPc.id };
    };

    const runInteractiveCase = (fort: number, pred: (roll: number) => boolean, source: "manual" | "timeout") => {
      for (let seed = 1; seed <= 3000; seed++) {
        const { state: before, actorId, targetId } = buildInteractiveTarget(fort)(seed);
        const afterHit = applyAction(
          before,
          { type: "attack", actorId, targetId, attackId: "claw-left" },
          { nowMs: 2500 },
        );
        const req = afterHit.interactiveRolls?.pending.find(
          (r) => r.status === "pending" && r.continuation.kind === "monster-poison-save",
        );
        if (!req) continue;
        const lb = afterHit.log.length;
        const afterResolve = applyAction(
          afterHit,
          { type: "resolve-roll", actorId: req.actorId, rollRequestId: req.id },
          {
            nowMs: source === "timeout" ? (req.deadlineAtMs ?? 12_500) + 100 : 2600,
            rollResolutionSource: source,
            rollResolvedByUserId: source === "manual" ? "user-pvp-red" : undefined,
          },
        );
        const evs = afterResolve.log.slice(lb);
        const saveEv = evs.find((e) => e.type === "save" && e.rollRequestId === req.id);
        if (!saveEv?.dice?.length) continue;
        const roll = saveEv.dice[0]!.value;
        if (pred(roll)) return { afterResolve, evs, saveEv, roll };
      }
      throw new Error("Nenhuma seed interativa encontrada");
    };

    const iNat1 = runInteractiveCase(18, (r) => r === 1, "manual");
    expect(iNat1.saveEv.check?.status).toBe("fail");
    expect(iNat1.saveEv.message).toContain("(1 natural)");
    const iNat1Cond = iNat1.evs.find((e) => e.type === "condition" && e.tag === "poison")!;
    expect(iNat1Cond.dice?.[0]?.sides).toBe(6);
    expect(iNat1.afterResolve.combatants.find((c) => c.id === "pc-victim")!.abilityDamage?.dex).toBe(iNat1Cond.total);

    const iNat20 = runInteractiveCase(-10, (r) => r === 20, "manual");
    expect(iNat20.saveEv.check?.status).toBe("success");
    expect(iNat20.saveEv.message).toContain("(20 natural)");
    expect(iNat20.evs.some((e) => e.type === "condition" && e.tag === "poison")).toBe(false);

    const iTimeoutFail = runInteractiveCase(2, (r) => r >= 2 && r <= 10, "timeout");
    expect(iTimeoutFail.saveEv.check?.status).toBe("fail");
    expect(iTimeoutFail.saveEv.resolutionSource).toBe("timeout");
    expect(iTimeoutFail.evs.some((e) => e.type === "condition" && e.tag === "poison")).toBe(true);
  });

  test("6. Todos os entry points reais (Arena Local, Arena Online PvE/PvP, História solo/coop/mímico e Mesa GM/Jogador): NPCs nunca são auto-aprovados e projeções nunca fabricam RESISTIU em falha", () => {
    const summit = makeSummitBuild(8, 0);
    const dinoRec = makeDinoRecord(summit.id);

    // (a) Arena Local (padrão + cenário tático) com rolagens interativas ligadas
    {
      const tactical = startTacticalScenarioCombat({
        scenarioId: "wolf-pack",
        builds: [summit],
        companions: [dinoRec],
        seed: 4201,
        autoMonsters: false,
        interactiveRolls: { enabled: true, defaultTimeoutMs: 10_000, nowMs: 1000 },
      });
      let s = resolveAllPendingInit(tactical.combat, 1500);
      const dino = s.combatants.find((c) => c.companionMeta?.speciesId === "fleshraker")!;
      const wolf = s.combatants.find((c) => c.team === "monsters")!;
      // Posiciona adjacente e garante acerto de garra em seed com falha no TR do lobo (Fort +5 vs CD 15)
      s = advanceToActor(s, dino.id, 2000);
      placeAdjacentFree(s, dino.id, wolf.id);
      const liveDino = s.combatants.find((c) => c.id === dino.id)!;
      const liveWolf = s.combatants.find((c) => c.id === wolf.id)!;
      liveDino.bab = 20;
      liveWolf.hp = 500;
      liveWolf.flatFooted = false;

      let sawFail = false;
      let sawPass = false;
      for (let i = 0; i < 40 && (!sawFail || !sawPass); i++) {
        const d = s.combatants.find((c) => c.id === dino.id)!;
        const w = s.combatants.find((c) => c.id === wolf.id)!;
        d.usedStandard = false;
        d.usedFullRound = false;
        d.attackSequence = undefined;
        w.hp = 500;
        const lb = s.log.length;
        s = applyAction(s, { type: "attack", actorId: dino.id, targetId: wolf.id, attackId: "claw-left" }, { nowMs: 2500 + i });
        // NPC nunca gera pedido interativo pendente!
        expect(s.interactiveRolls?.pending.filter((p) => p.status === "pending")).toHaveLength(0);
        const saveEv = s.log.slice(lb).find((e) => e.type === "save" && e.sourceAbilityId === "fleshraker-poison");
        if (saveEv?.check?.status === "fail") sawFail = true;
        if (saveEv?.check?.status === "success") sawPass = true;
      }
      expect(sawFail).toBe(true);
      expect(sawPass).toBe(true);
    }

    // (b) Arena Local / Online padrão (`startArenaCombat` + `arenaPayload` PvE)
    {
      const arena = startArenaCombat({
        builds: [summit],
        companions: [dinoRec],
        stage: 1,
        seed: 101,
        autoMonsters: false,
        interactiveRolls: { enabled: true, defaultTimeoutMs: 10_000, nowMs: 1000 },
      });
      let s = resolveAllPendingInit(arena.combat, 1500);
      const dino = s.combatants.find((c) => c.companionMeta?.speciesId === "fleshraker")!;
      const foe = s.combatants.find((c) => c.team === "monsters" && !c.undead && !c.construct)!;
      s = advanceToActor(s, dino.id, 2000);
      placeAdjacentFree(s, dino.id, foe.id);
      s.combatants.find((c) => c.id === dino.id)!.bab = 20;
      s.combatants.find((c) => c.id === foe.id)!.hp = 500;
      s.combatants.find((c) => c.id === foe.id)!.saves.fort = 2;

      const lb = s.log.length;
      const fullAtk = getLegalActions(s).find((a) => a.type === "full-attack" && a.targetId === foe.id)!;
      expect(fullAtk).toBeDefined();
      s = applyAction(s, fullAtk, { nowMs: 2600 });
      const payload = arenaPayload(
        {
          id: "arena-pve-1",
          title: arena.title,
          mode: "multiplayer",
          lobbyId: undefined,
          stage: 1,
          builds: [summit],
          combat: s,
          version: 1,
          reward: null,
          damageHistory: {},
          trades: [],
          log: [],
          settledStage: null,
          updatedAt: new Date("2026-12-27T00:00:00Z"),
          seed: 101,
        },
        summit.ownerId!,
      );
      const newLogs = payload.combat.log.slice(lb);
      const poisonSaves = newLogs.filter((e) => e.type === "save" && e.sourceAbilityId === "fleshraker-poison");
      expect(poisonSaves.length).toBeGreaterThanOrEqual(1);
      expect(poisonSaves.every((e) => e.dc === 15 && Boolean(e.dice?.length))).toBe(true);
    }

    // (c) Arena Online PvP (`startPvpCombat` + `arenaPayload` PvP): nunca fabrica RESISTIU após redação
    {
      const redHero: CharacterBuild = {
        ...generateCharacter({ level: 8, classId: "wizard", seed: 888 }),
        id: "hero-red",
        name: "Mago Vermelho",
        ownerId: "user-red",
      };
      const pvp = startPvpCombat(
        [summit, redHero],
        { [summit.ownerId!]: "azul", [redHero.ownerId!]: "vermelho" },
        77,
        [dinoRec],
        { enabled: true, defaultTimeoutMs: 10_000, nowMs: 1000 },
      );
      let s = resolveAllPendingInit(pvp, 1500);
      const dino = s.combatants.find((c) => c.companionMeta?.speciesId === "fleshraker")!;
      const red = s.combatants.find((c) => c.id === redHero.id)!;
      s = advanceToActor(s, dino.id, 2000);
      s.combatants.find((c) => c.id === dino.id)!.position = { x: red.position.x - 1, y: red.position.y };
      s.combatants.find((c) => c.id === dino.id)!.bab = 20;
      s.combatants.find((c) => c.id === red.id)!.hp = 500;
      s.combatants.find((c) => c.id === red.id)!.saves.fort = -5;
      s = applyAction(s, { type: "attack", actorId: dino.id, targetId: red.id, attackId: "claw-left" }, { nowMs: 2500 });
      const req = s.interactiveRolls!.pending.find((p) => p.continuation.kind === "monster-poison-save")!;
      expect(req).toBeDefined();
      const lb = s.log.length;
      s = applyAction(
        s,
        { type: "resolve-roll", actorId: req.actorId, rollRequestId: req.id },
        { nowMs: 2600, rollResolutionSource: "manual", rollResolvedByUserId: redHero.ownerId },
      );
      expect(s.log.slice(lb).find((e) => e.type === "save")?.check?.status).toBe("fail");
      const bluePayload = arenaPayload(
        {
          id: "arena-pvp-1",
          title: "PvP",
          mode: "pvp",
          lobbyId: undefined,
          stage: 1,
          builds: [summit, redHero],
          combat: s,
          version: 1,
          reward: null,
          damageHistory: {},
          trades: [],
          log: [],
          settledStage: null,
          updatedAt: new Date("2026-12-27T00:00:00Z"),
          seed: 77,
        },
        summit.ownerId!,
      );
      const blueSaveBatches = segmentByTurn(bluePayload.combat.log.slice(lb), bluePayload.combat.combatants)
        .flatMap((seg) => seg.batches);
      const saveStages = blueSaveBatches.flatMap((b) => b.stages).filter((st) => st.kind === "save");
      // Se o save inimigo tiver sido redigido sem dc/check, NÃO pode ter virado outcome="success" (RESISTIU)!
      for (const st of saveStages) {
        expect(st.outcome).not.toBe("success");
      }
    }

    // (d) História solo/coop (`buildCampaignChapterCombat` + `projectCampaignCombatForViewer` + mímico pós-combate)
    {
      const ch01 = VALDORIA_CHAPTERS[0]!;
      const story = buildCampaignChapterCombat({
        chapter: ch01,
        party: [summit],
        companions: [dinoRec],
        settings: { version: 1, difficulty: "adventurer", startingLevel: 8 },
        interactiveRolls: { enabled: true, defaultTimeoutMs: 10_000, nowMs: 1000 },
      });
      let s = resolveAllPendingInit(story.combat, 1500);
      const dino = s.combatants.find((c) => c.companionMeta?.speciesId === "fleshraker")!;
      const wolf = s.combatants.find((c) => c.team === "monsters")!;
      s = advanceToActor(s, dino.id, 2000);
      placeAdjacentFree(s, dino.id, wolf.id);
      s.combatants.find((c) => c.id === dino.id)!.bab = 20;
      s.combatants.find((c) => c.id === wolf.id)!.hp = 500;
      s.combatants.find((c) => c.id === wolf.id)!.saves.fort = -100;
      const lb = s.log.length;
      const fullAtk = getLegalActions(s).find((a) => a.type === "full-attack" && a.targetId === wolf.id)!;
      expect(fullAtk).toBeDefined();
      s = applyAction(s, fullAtk, { nowMs: 2600 });
      const projected = projectCampaignCombatForViewer({
        combat: s,
        vision: null,
        viewerHeroIds: [summit.id],
        viewerUserId: summit.ownerId,
        stripSecrets: true,
      });
      const storyLogs = projected.combat.log.slice(lb);
      expect(storyLogs.some((e) => e.type === "save" && e.sourceAbilityId === "fleshraker-poison" && e.check?.status === "fail")).toBe(true);
      expect(storyLogs.some((e) => e.type === "condition" && e.tag === "poison" && Boolean(e.dice?.length))).toBe(true);

      // Paridade no mímico pós-combate (transformationAbilityVersion presente + Dino Sauro CD 15!)
      const ch05 = VALDORIA_CHAPTERS.find((c) => c.id === "ch05-ponte-dos-exilados")!;
      const ch05Stage = ch05.journey!.stages.find(
        (st): st is Extract<typeof st, { encounter: unknown }> =>
          "encounter" in st && st.encounter.id === CH05_CAPTAIN_ENCOUNTER_ID,
      )!;
      const ch05Built = buildCampaignChapterCombat({
        chapter: ch05,
        encounter: ch05Stage.encounter,
        party: [summit],
        companions: [dinoRec],
      });
      const wonCh05 = structuredClone(ch05Built.combat);
      wonCh05.status = "party_won";
      const heroInCh05 = wonCh05.combatants.find((c) => c.id === summit.id)!;
      const chestPos = { x: heroInCh05.position.x + 1, y: heroInCh05.position.y };
      const storyDino = createStoryCompanionSnapshot({
        sourceCompanion: { ...dinoRec, ownerContext: "character" },
        ownerHero: summit,
        ownerUserId: summit.ownerId!,
        timestamp: "2026-12-27T00:00:00Z",
      })!;
      const mimicSave = triggerStrongboxMimicEncounter(
        {
          schemaVersion: 1,
          campaignId: "valdoria",
          mode: "local-pilot",
          revision: 1,
          phase: "combat",
          prologueCompleted: true,
          party: [summit],
          companions: [storyDino],
          completedChapterIds: [],
          claimedRewards: {},
          activeChapterId: ch05.id,
          checkpoint: null,
          chapterAttempts: {},
          lastEncounterSummary: null,
          activeCombat: wonCh05,
          postCombat: {
            active: true,
            encounterId: CH05_CAPTAIN_ENCOUNTER_ID,
            revealedInteractableIds: [CH05_STRONGBOX_INTERACTABLE_ID],
            lootedInteractableIds: [],
            triggeredCueIds: [],
            resolvedCueIds: [],
            searchedKeys: [],
            entries: [],
            seedCounter: 0,
          },
          updatedAt: "2026-12-27T00:00:00Z",
        },
        summit.id,
        chestPos,
        "2026-12-27T00:00:01Z",
      );
      const mimicCombat = mimicSave.activeCombat;
      expect(mimicSave.postCombat?.secondaryEncounter?.status).toBe("active");
      expect(mimicCombat?.transformationAbilityVersion).toBe("srd-ex-trigger-v1");
      const mimicDino = mimicCombat?.combatants.find((c) => c.companionMeta?.speciesId === "fleshraker");
      expect(mimicDino?.abilitiesSpec?.find((a) => a.id === "fleshraker-poison")?.effect.saveDc).toBe(15);
    }

    // (e) Mesa GM & Jogador (`startEncounterFromRevision` com controle "gm" e "ai" + `projectCombatForPlayer` com hideSaveDcFromPlayers)
    {
      for (const control of ["auto", "manual"] as const) {
        const run = startEncounterFromRevision({
          revisionId: "rev-1",
          revision: {
            schemaVersion: 1,
            encounterId: "enc-qa-poison",
            revisionNumber: 1,
            publishedAt: "2026-12-27T00:00:00Z",
            map: OPEN_MAP,
            scenePreset: "tavern",
            draft: {
              title: "Teste Veneno Mesa",
              aiDifficulty: "adventurer",
              partySpawns: [{ x: 1, y: 1 }],
              units: [
                {
                  unitId: "ogre-mesa-1",
                  label: "Ogro da Mesa",
                  team: "monsters",
                  position: { x: 2, y: 2 },
                  control,
                  source: { kind: "srd", templateId: "ogre" },
                },
              ],
            },
            creatureSnapshots: {},
          } as unknown as Parameters<typeof startEncounterFromRevision>[0]["revision"],
          heroes: [
            {
              heroId: summit.id,
              userId: summit.ownerId!,
              alias: "Jardel",
              build: summit,
              vitals: { currentHp: 60, maxHpSnapshot: 60, conditions: [], updatedAt: "2026-12-27T00:00:00Z" },
            },
          ],
          companions: [dinoRec],
          seed: 42,
          interactiveRolls: {
            enabled: true,
            defaultTimeoutMs: 10_000,
            nowMs: 1000,
            hideSaveDcFromPlayers: true,
          },
        });

        let s = resolveAllPendingInit(run.combat, 1500);
        const dino = s.combatants.find((c) => c.companionMeta?.speciesId === "fleshraker")!;
        const ogre = s.combatants.find((c) => c.id === "ogre-mesa-1")!;
        s = advanceToActor(s, dino.id, 2000);
        placeAdjacentFree(s, dino.id, ogre.id);
        s.combatants.find((c) => c.id === dino.id)!.bab = 20;
        s.combatants.find((c) => c.id === ogre.id)!.hp = 500;
        s.combatants.find((c) => c.id === ogre.id)!.saves.fort = 2;

        const lb = s.log.length;
        const fullAtk = getLegalActions(s).find((a) => a.type === "full-attack" && a.targetId === ogre.id)!;
        expect(fullAtk).toBeDefined();
        s = applyAction(s, fullAtk, { nowMs: 2500 });
        // NPC controlado por IA ou GM não fica pendente nem é auto-aprovado!
        expect(s.interactiveRolls?.pending.filter((p) => p.status === "pending")).toHaveLength(0);
        const gmLogs = s.log.slice(lb);
        const failedGmSave = gmLogs.find((e) => e.type === "save" && e.sourceAbilityId === "fleshraker-poison" && e.check?.status === "fail");
        expect(failedGmSave).toBeDefined();

        // Projeção para jogador com hideSaveDcFromPlayers = true:
        // 1) Nunca vaza CD 15
        // 2) Log redigido usa o nome do ALVO (Ogro da Mesa), NÃO de Dino Sauro
        // 3) dice-feed NÃO fabrica outcome="success" (RESISTIU) para o save que falhou!
        // 4) O dano de DES (1d6) ainda aparece no estágio do batch!
        const playerProj = projectCombatForPlayer(
          s,
          { ...DEFAULT_GM_CAMPAIGN_SETTINGS, hideSaveDcFromPlayers: true, showEnemyHpToPlayers: false },
          new Set(),
          [summit.id],
          summit.ownerId,
        );
        const projNewLogs = playerProj.combat.log.slice(lb);
        const projSave = projNewLogs.find((e) => e.type === "save" && e.sourceAbilityId === "fleshraker-poison")!;
        expect(projSave.dc).toBeUndefined();
        expect(projSave.check).toBeUndefined();
        expect(projSave.message).toBe("Ogro da Mesa: teste resolvido.");
        expect(projSave.message).not.toContain("CD 15");

        const projBatches = segmentByTurn(projNewLogs, playerProj.combat.combatants).flatMap((seg) => seg.batches);
        const saveBatchWithPoison = projBatches.find(
          (b) => b.stages.some((st) => st.kind === "save") && b.stages.some((st) => st.label.includes("Veneno")),
        )!;
        expect(saveBatchWithPoison).toBeDefined();
        const saveStage = saveBatchWithPoison.stages[0]!;
        const poisonStage = saveBatchWithPoison.stages[1]!;
        expect(saveStage.outcome).toBeUndefined(); // Jamais "success" (RESISTIU)!
        expect(poisonStage.kind).toBe("damage");
        expect(poisonStage.dice[0]?.sides).toBe(6);
        expect(stageSummary(poisonStage)).toContain("1d6");
      }
    }
  });
});


test("Neutralizar Veneno remove apenas efeitos temporários de veneno e protege contra ataque real do Dino",()=>{
  const id="neutralize-poison";
  const caster=combatantFromBuild({...generateCharacter({classId:"druid",level:8,seed:913}),id:"poison-ward-caster",baseScores:{str:10,dex:10,con:14,int:10,wis:20,cha:10},grimoire:{preparedSpells:{"druid:3":[id]},revision:1}},{x:3,y:3});
  const victim=makeSyntheticTarget({id:"ward-victim",team:"party",kind:"pc",fort:0,hp:500,position:{x:2,y:3}});
  victim.abilityDamage={dex:2};victim.hp=450;
  applyActiveEffect(victim,{id:"poison-temp",effectSpecId:"poison:fixture",appliedRound:1,remainingRounds:10,conditions:["fatigued"]});
  applyActiveEffect(victim,{id:"unrelated",effectSpecId:"spell:fixture",appliedRound:1,remainingRounds:10,conditions:["shaken"]});
  applyActiveEffect(victim,{id:"poison-permanent",effectSpecId:"poison:permanent-fixture",appliedRound:1,remainingRounds:null,durationKind:"permanent",conditions:[]});
  const dino=makeDinoCombatant(undefined,{x:1,y:3});dino.team="monsters";dino.bab=20;
  const state=startCombat({seed:101,party:[caster,victim],monsters:[dino],map:OPEN_MAP,rulesVersion:"checks-v3",transformationAbilityVersion:"srd-ex-trigger-v1"});
  state.turnIndex=state.initiative.findIndex(e=>e.id===caster.id);
  const cast=getLegalActions(state,caster.id).find(a=>a.type==="cast"&&a.spellId===id&&a.targetId===victim.id);
  expect(cast).toBeTruthy();const protectedState=applyAction(state,cast!);
  const protectedVictim=protectedState.combatants.find(c=>c.id===victim.id)!;
  const ward=protectedVictim.activeEffects?.find(e=>e.effectSpecId==="spell:neutralize-poison");
  if (!ward) throw new Error("Neutralizar Veneno ward missing");
  expect(ward).toMatchObject({durationKind:"minutes",remainingRounds:800,remainingSeconds:4800,dispellable:true});
  expect(protectedVictim.poisonImmune).toBeUndefined();expect(protectedVictim.abilityDamage?.dex).toBe(2);expect(protectedVictim.hp).toBe(450);
  expect(protectedVictim.activeEffects?.map(e=>e.id)).not.toContain("poison-temp");expect(protectedVictim.conditions).not.toContain("fatigued");
  expect(protectedVictim.activeEffects?.map(e=>e.id)).toContain("poison-permanent");expect(protectedVictim.conditions).toContain("shaken");
  let immunity=false;
  for(let seed=1;seed<=100;seed++){
    const next=structuredClone(protectedState);next.rngState=seed;next.turnIndex=next.initiative.findIndex(i=>i.id===dino.id);
    const result=applyAction(next,{type:"attack",actorId:dino.id,targetId:victim.id,attackId:"claw-left"});
    const ev=result.log.slice(next.log.length).find(e=>e.sourceAbilityId==="fleshraker-poison"&&e.type==="save");if(!ev)continue;
    expect(ev.check?.status).toBe("immune");expect(ev.dice).toBeUndefined();expect(ev.message).toContain("Neutralizar Veneno");
    expect(result.combatants.find(c=>c.id===victim.id)!.abilityDamage?.dex).toBe(2);immunity=true;break;
  }
  expect(immunity).toBe(true);
  const ctx={source:"poison",descriptor:"poison"} as const;
  expect(immunityReasonForSave(protectedVictim,ctx)).toContain("Neutralizar Veneno");
  expect(immunityReasonForSave(protectedVictim,{...ctx,poisonWardSuppressed:true})).toBeNull();
  expect(immunityReasonForSave(protectedVictim,{source:"disease",descriptor:"disease"})).toBeNull();
  ward.remainingRounds=1;ward.remainingSeconds=6;tickActiveEffects(protectedVictim);
  expect(immunityReasonForSave(protectedVictim,ctx)).toBeNull();expect(protectedVictim.abilityDamage?.dex).toBe(2);
  protectedVictim.poisonImmune=true;expect(immunityReasonForSave(protectedVictim,{...ctx,poisonWardSuppressed:true})).toContain("Corpo Divino");
});

const secondaryPoisonId = "fleshraker-poison-secondary";
function secondaryPoisonDoses(target: Combatant) { return (target.activeEffects ?? []).filter(e => e.effectSpecId.startsWith("poison:fleshraker-secondary:")); }
function secondaryFixture(seed: number, opts: { interactive?: boolean; practice?: boolean; immune?: boolean; targetDr?: boolean } = {}) {
  const dino = makeDinoCombatant(); dino.bab = 20;
  const victim = makeSyntheticTarget({ id: "secondary-target", fort: 30, dex: 28, hp: 2000, poisonImmune: opts.immune,
    ...(opts.interactive ? { kind: "pc", ownerId: "victim-human" } : {}) });
  if (opts.targetDr) { victim.damageReduction = 1000; victim.damageReductionBypass = "magic"; }
  let state = startCombat({ seed, party: [dino], monsters: [victim], map: OPEN_MAP, rulesVersion: "checks-v3",
    transformationAbilityVersion: "srd-ex-trigger-v1", ...(opts.practice !== false ? { fleshrakerPoisonPractice: true as const } : {}),
    ...(opts.interactive ? { interactiveRolls: { enabled: true, defaultTimeoutMs: 10000, nowMs: 1000 } } : {}) });
  if (opts.interactive) state = resolveAllPendingInit(state);
  state = advanceToActor(state, dino.id);
  return { state, actorId: dino.id, targetId: victim.id };
}
function settleSecondaryHit(seed: number, opts: { interactive?: boolean; practice?: boolean; immune?: boolean; targetDr?: boolean } = {}) {
  const fixture = secondaryFixture(seed, opts);
  const { state, actorId, targetId } = fixture;
  let after = applyAction(state, { type: "attack", actorId, targetId, attackId: "claw-left" }, { nowMs: 2500 });
  const initial = after.interactiveRolls?.pending.find(r => r.continuation.kind === "monster-poison-save");
  if (initial) after = applyAction(after, { type: "resolve-roll", actorId: initial.actorId, rollRequestId: initial.id }, { nowMs: 2600 });
  return { ...fixture, after, initialSave: after.log.slice(state.log.length).find(e => e.type === "save" && e.sourceAbilityId === "fleshraker-poison") };
}
function findSecondaryExposure(opts: { interactive?: boolean; practice?: boolean; immune?: boolean; targetDr?: boolean } = {}) {
  for (let seed = 1; seed <= 100; seed++) {
    const f = settleSecondaryHit(seed, opts);
    if (f.initialSave?.check?.status === "success") return f;
  }
  throw Error("Sem seed com sucesso inicial.");
}
function nextSecondaryTurn(state: CombatState) { return applyAction(state, { type: "end-turn", actorId: currentActor(state).id }, { nowMs: 3000 }); }
function advanceBeforeSecondary(state: CombatState, exposure: { round: number; turnIndex: number }) {
  let s = state;
  for (let i = 0; i < 80 && (s.round < exposure.round + 9 || (s.round === exposure.round + 9 && s.turnIndex < exposure.turnIndex)); i++) s = nextSecondaryTurn(s);
  expect(s.round).toBe(exposure.round + 9);
  expect(s.log.some(e => e.sourceAbilityId === secondaryPoisonId)).toBe(false);
  return s;
}

describe("Fleshraker P2 — dose secundária independente, opt-in treino isolado", () => {
  test("Fort inicial aprovado ainda cria dose; dez rodadas no cursor original, CD congelada e apenas um segundo dano", () => {
    const f = findSecondaryExposure();
    const victim = f.after.combatants.find(c => c.id === f.targetId)!;
    const dose = secondaryPoisonDoses(victim)[0]!;
    expect(dose).toMatchObject({ dc: f.initialSave!.dc, remainingRounds: 10, appliedRound: f.state.round, fleshrakerPoisonExposureTurnIndex: f.state.turnIndex });
    expect(victim.abilityDamage?.dex ?? 0).toBe(0);
    const fresh = startCombat({seed:9,party:[f.after.combatants.find(c=>c.id===f.actorId)!],monsters:[victim],map:OPEN_MAP,rulesVersion:"checks-v3"});
    expect(secondaryPoisonDoses(fresh.combatants.find(c=>c.id===f.targetId)!)).toHaveLength(0);
    expect(secondaryPoisonDoses(victim)).toHaveLength(1); // original save unchanged
    let s = advanceBeforeSecondary(f.after, f.state);
    // Fixture: Fortitude e CON do autor já mudaram depois do acerto. A CD
    // gravada continua idêntica; Fortitude atual é consultada ao resolver.
    s.combatants.find(c => c.id === f.targetId)!.saves.fort = -100;
    s.combatants.find(c => c.id === f.actorId)!.abilities.con = 8;
    s = JSON.parse(JSON.stringify(s));
    for (let i = 0; i < 8 && !s.log.some(e => e.sourceAbilityId === secondaryPoisonId); i++) s = nextSecondaryTurn(s);
    expect(s.round).toBe(f.state.round + 10);
    expect(s.turnIndex).toBe(f.state.turnIndex);
    const save = s.log.find(e => e.sourceAbilityId === secondaryPoisonId && e.type === "save")!;
    expect(save.dc).toBe(dose.dc); expect(save.saveType).toBe("fort");
    const damage = s.log.filter(e => e.sourceAbilityId === secondaryPoisonId && e.type === "condition");
    expect(save.check?.status).toBe("fail");
    expect(damage).toHaveLength(1); expect(damage[0]!.dice?.[0]?.sides).toBe(6);
    expect(s.combatants.find(c => c.id === f.targetId)!.abilityDamage?.dex).toBe(damage[0]!.total);
    expect(secondaryPoisonDoses(s.combatants.find(c => c.id === f.targetId)!)).toHaveLength(0);
    const saveCount = s.log.filter(e => e.sourceAbilityId === secondaryPoisonId && e.type === "save").length;
    for (let i = 0; i < 6; i++) s = nextSecondaryTurn(s);
    expect(s.log.filter(e => e.sourceAbilityId === secondaryPoisonId && e.type === "save")).toHaveLength(saveCount);
  });
  test("dois ferimentos reais no mesmo alvo mantêm doses independentes da mesma origem", () => {
    let found = false;
    for (let seed = 1; seed <= 60 && !found; seed++) {
      const f = secondaryFixture(seed);
      const full = getLegalActions(f.state).find(a => a.type === "full-attack" && a.targetId === f.targetId);
      expect(full).toBeTruthy();
      let s = applyAction(f.state, full!);
      const doses = secondaryPoisonDoses(s.combatants.find(c => c.id === f.targetId)!);
      if (doses.length < 2) continue;
      expect(new Set(doses.map(d => d.id)).size).toBe(doses.length);
      expect(new Set(doses.map(d => d.effectSpecId)).size).toBe(doses.length);
      s = advanceBeforeSecondary(s, f.state);
      for (let i = 0; i < 8 && !s.log.some(e => e.sourceAbilityId === secondaryPoisonId); i++) s = nextSecondaryTurn(s);
      expect(s.log.filter(e => e.sourceAbilityId === secondaryPoisonId && e.type === "save")).toHaveLength(doses.length);
      expect(secondaryPoisonDoses(s.combatants.find(c => c.id === f.targetId)!)).toHaveLength(0);
      found = true;
    }
    expect(found).toBe(true);
  });
  test("vítima humana recebe pedido P3 no cursor devido, sem dano antecipado; reload/timeout resolvem exatamente uma vez", () => {
    const f = findSecondaryExposure({ interactive: true });
    let s = advanceBeforeSecondary(f.after, f.state);
    s.combatants.find(c => c.id === f.targetId)!.saves.fort = -100;
    for (let i = 0; i < 8 && !s.interactiveRolls?.pending.some(r => r.continuation.kind === "monster-poison-save" && r.continuation.fleshrakerSecondary); i++) s = nextSecondaryTurn(s);
    const req = s.interactiveRolls!.pending.find(r => r.continuation.kind === "monster-poison-save" && r.continuation.fleshrakerSecondary)!;
    expect(req.actorId).toBe(f.targetId); expect(req.dc).toBe(f.initialSave!.dc); expect(s.round).toBe(f.state.round + 10);
    expect(s.log.some(e => e.sourceAbilityId === secondaryPoisonId)).toBe(false);
    expect(() => nextSecondaryTurn(s)).toThrow(/rolagem pendente/);
    const reload: CombatState = JSON.parse(JSON.stringify(s));
    const manual = applyAction(reload, { type: "resolve-roll", actorId: req.actorId, rollRequestId: req.id }, { nowMs: 3100 });
    const timeout = applyAction(reload, { type: "resolve-roll", actorId: req.actorId, rollRequestId: req.id }, { nowMs: req.deadlineAtMs! + 1, rollResolutionSource: "timeout" });
    expect(manual.rngState).toBe(timeout.rngState);
    for (const result of [manual, timeout]) {
      expect(result.log.filter(e => e.sourceAbilityId === secondaryPoisonId && e.type === "save")).toHaveLength(1);
      expect(result.log.filter(e => e.sourceAbilityId === secondaryPoisonId && e.type === "condition")).toHaveLength(1);
      expect(result.interactiveRolls?.pending.some(r => r.id === req.id)).toBe(false);
      expect(secondaryPoisonDoses(result.combatants.find(c => c.id === f.targetId)!)).toHaveLength(0);
    }
  });
  test("sem piloto legado/online, sem dose; mordida e imunidade não geram dose", () => {
    const prior = findSecondaryExposure({ practice: false });
    expect(secondaryPoisonDoses(prior.after.combatants.find(c => c.id === prior.targetId)!)).toHaveLength(0);
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const f = settleSecondaryHit(seed, { immune: true });
      expect(secondaryPoisonDoses(f.after.combatants.find(c => c.id === f.targetId)!)).toHaveLength(0);
      const { state, actorId, targetId } = secondaryFixture(seed);
      const after = applyAction(state, { type: "attack", actorId, targetId, attackId: "bite" });
      expect(secondaryPoisonDoses(after.combatants.find(c => c.id === targetId)!)).toHaveLength(0);
    }
  });
  test("RD que bloqueia todo dano de ferimento não agenda dose nem teste no piloto", () => {
    let hit = false;
    for (let seed = 1; seed <= 20 && !hit; seed++) {
      const f = settleSecondaryHit(seed, { targetDr: true });
      const log = f.after.log.slice(f.state.log.length);
      if (!log.some(e => e.type === "hit" && e.actorId === f.actorId)) continue;
      hit = true;
      expect(log.find(e => e.type === "damage" && e.targetId === f.targetId)?.dealt).toBe(0);
      expect(f.initialSave).toBeUndefined();
      expect(secondaryPoisonDoses(f.after.combatants.find(c => c.id === f.targetId)!)).toHaveLength(0);
    }
    expect(hit).toBe(true);
  });
  test("Neutralizar Veneno real liquida dose de sucesso inicial sem inventar dano ou curar Destreza", () => {
    const spellId = "neutralize-poison";
    const caster = combatantFromBuild({...generateCharacter({classId:"druid",level:8,seed:913}),id:"cleanse-secondary-caster",
      baseScores:{str:10,dex:10,con:14,int:10,wis:20,cha:10},grimoire:{preparedSpells:{"druid:3":[spellId]},revision:1}},{x:3,y:3});
    const target = makeSyntheticTarget({id:"cleanse-secondary-target",team:"party",kind:"pc",fort:100,hp:500,position:{x:2,y:3}});
    target.abilityDamage = {dex: 2};
    const dino = makeDinoCombatant(undefined,{x:1,y:3}); dino.team="monsters"; dino.bab=20;
    let found = false;
    for(let seed=1;seed<=60&&!found;seed++){
      let s=startCombat({seed,party:[caster,target],monsters:[dino],map:OPEN_MAP,rulesVersion:"checks-v3",transformationAbilityVersion:"srd-ex-trigger-v1",fleshrakerPoisonPractice:true});
      s=advanceToActor(s,dino.id);
      s=applyAction(s,{type:"attack",actorId:dino.id,targetId:target.id,attackId:"claw-left"});
      const poisoned=s.combatants.find(c=>c.id===target.id)!;
      if(secondaryPoisonDoses(poisoned).length!==1||poisoned.abilityDamage?.dex!==2)continue;
      s=advanceToActor(s,caster.id);
      const cast=getLegalActions(s,caster.id).find(a=>a.type==="cast"&&a.spellId===spellId&&a.targetId===target.id);
      expect(cast).toBeTruthy();
      s=applyAction(s,cast!);
      const clean=s.combatants.find(c=>c.id===target.id)!;
      expect(secondaryPoisonDoses(clean)).toHaveLength(0);expect(clean.abilityDamage?.dex).toBe(2);
      expect(clean.activeEffects?.some(e=>e.effectSpecId==="spell:neutralize-poison")).toBe(true);
      for(let i=0;i<38;i++)s=nextSecondaryTurn(s);
      expect(s.log.some(e=>e.sourceAbilityId===secondaryPoisonId)).toBe(false);
      found=true;
    }
    expect(found).toBe(true);
  });

  test("entrada real Treino Tático/Sandbox só ativa o piloto quando o host declara nova partida", () => {
    const summit=makeSummitBuild(8,0), rec=makeDinoRecord(summit.id);
    const input={scenarioId:"wolf-pack" as const,builds:[summit],companions:[rec],seed:4201,autoMonsters:false};
    expect(startTacticalScenarioCombat(input).combat.fleshrakerPoisonPractice).toBeUndefined();
    expect(startArenaCombat({builds:[summit], companions:[rec], seed:4201, stage:1, autoMonsters:false}).combat.fleshrakerPoisonPractice).toBeUndefined();
    let found=false;
    for(let seed=4201;seed<4240&&!found;seed++){
      let s=startTacticalScenarioCombat({...input,seed,fleshrakerPoisonPractice:true}).combat;
      const source=s.combatants.find(c=>c.companionMeta?.speciesId==="fleshraker")!, target=s.combatants.find(c=>c.team==="monsters")!;
      expect(s.fleshrakerPoisonPractice).toBe(true);s=advanceToActor(s,source.id);placeAdjacentFree(s,source.id,target.id);
      s.combatants.find(c=>c.id===source.id)!.bab=20;s.combatants.find(c=>c.id===target.id)!.hp=500;
      s=applyAction(s,{type:"attack",actorId:source.id,targetId:target.id,attackId:"claw-left"});
      if(!secondaryPoisonDoses(s.combatants.find(c=>c.id===target.id)!).length)continue;
      found=true;
    }
    expect(found).toBe(true);
  });

});

describe("Fleshraker P1A — Derrubar do Bote em treino isolado",()=>{
  const tripTag="fleshraker-leaping-pounce:trip";
  const followTag="fleshraker-grapple-chain-manual";
  function fixture(options:{seed?:number;pilot?:boolean;sourceAi?:boolean;targetHuman?:boolean;weakSource?:boolean;poisonImmune?:boolean;largeTarget?:boolean;decline?:boolean;defenderWand?:boolean}={}){
    const source=makeDinoCombatant(makeSummitBuild(),{x:1,y:2});
    source.bab=40;source.abilities.str=options.weakSource?2:50;
    // Preserve the same MMIII natural attack profiles but select an ownerless NPC.
    if(options.sourceAi){source.companionMeta=undefined;source.ownerId=undefined;source.kind="monster";source.templateId="fleshraker";source.team="monsters";}
    const target=makeSyntheticTarget({fort:0,dex:options.weakSource?60:2,hp:5000,position:{x:5,y:2},poisonImmune:options.poisonImmune??true,
      ...(options.targetHuman?{kind:"pc",ownerId:"target-human"}:{})});
    target.abilities.str=options.weakSource?60:2;
    if(options.sourceAi)target.team="party";
    if(options.largeTarget)target.size="large";
    if(options.defenderWand){
      target.consumables=["wand-magic-missile-5th"];
      target.consumableInstances=[{instanceId:"defender-wand",itemId:"wand-magic-missile-5th",namePt:"Varinha sintética",kind:"wand",spellId:"magic-missile",casterLevel:5,charges:2,maxCharges:50}];
    }
    let s=startCombat({seed:options.seed??95,party:options.sourceAi?[target]:[source],monsters:options.sourceAi?[source]:[target],map:OPEN_MAP,rulesVersion:"checks-v3",transformationAbilityVersion:"srd-ex-trigger-v1",
      ...(options.pilot!==false?{fleshrakerPounceTripPractice:true as const}:{}),interactiveRolls:{enabled:true,defaultTimeoutMs:10000,nowMs:1000}});
    s=resolveAllPendingInit(s);s=advanceToActor(s,source.id);
    const action=getLegalActions(s).find(a=>a.type==="charge"&&a.targetId===target.id&&a.attackId==="claw-left");
    expect(action).toBeDefined();
    const after=applyAction(s,{...action!,...(options.decline?{grabIntent:"off" as const}:{})},{nowMs:3000});
    return {s,after,sourceId:source.id,targetId:target.id};
  }
  function tagEvents(s:CombatState){return s.log.filter(e=>e.tag===tripTag);}
  function pending(s:CombatState){return s.interactiveRolls?.pending.filter(r=>"sourceLabel" in r.continuation&&r.continuation.sourceLabel===tripTag)??[];}
  function resolve(s:CombatState,mode:"manual"|"timeout"="manual"){
    const req=pending(s)[0]!;
    return applyAction(JSON.parse(JSON.stringify(s)),{type:"resolve-roll",actorId:req.actorId,rollRequestId:req.id},
      {nowMs:mode==="timeout"?req.deadlineAtMs!+1:3500,rollResolutionSource:mode});
  }
  test("companheiro humano rola Força manual sem BBA, NPC responde por RNG; sucesso não cria golpe/hold/ocupação inventados",()=>{
    const f=fixture();const req=pending(f.after)[0]!;
    expect(pending(f.after)).toHaveLength(1);expect(req.actorId).toBe(f.sourceId);
    expect(req.bonus).toBe(20);expect(req.modifiers).toEqual([{label:"Força",value:20}]);expect(req.continuation).toMatchObject({kind:"opposed-dual-human-initiator",autoResolveDefender:true});
    expect(f.after.combatants.find(c=>c.id===f.targetId)!.conditions).not.toContain("prone");
    expect(tagEvents(f.after)).toHaveLength(0);
    expect(()=>applyAction(f.after,{type:"end-turn",actorId:f.sourceId})).toThrow(/rolagem pendente/);
    const result=resolve(f.after),timeout=resolve(f.after,"timeout");
    expect(result.rngState).toBe(timeout.rngState);
    for(const x of [result,timeout]){
      expect(pending(x)).toHaveLength(0);expect(tagEvents(x)).toHaveLength(1);expect(tagEvents(x)[0]!.type).toBe("trip");
      expect(x.combatants.find(c=>c.id===f.targetId)!.conditions).toContain("prone");
      expect(x.holds??[]).toHaveLength(0);expect(x.combatants.find(c=>c.id===f.targetId)!.position).toEqual(f.after.combatants.find(c=>c.id===f.targetId)!.position);
      expect(x.combatants.find(c=>c.id===f.sourceId)!.usedFullRound).toBe(true);
      expect(x.log.filter(e=>e.tag===followTag)).toHaveLength(1);
      expect(x.log.filter(e=>e.type==="hit"||e.type==="miss")).toHaveLength(f.after.log.filter(e=>e.type==="hit"||e.type==="miss").length);
    }
  });
  test("dois humanos: cada um rola seu d20, sem condição antes do segundo",()=>{
    const f=fixture({targetHuman:true});const req=pending(f.after)[0]!;
    expect(req.actorId).toBe(f.sourceId);expect(req.continuation).not.toHaveProperty("autoResolveDefender");
    const a=resolve(f.after);const res=pending(a)[0]!;
    expect(res.actorId).toBe(f.targetId);expect(res.continuation.kind).toBe("opposed-dual-human-responder");
    expect(tagEvents(a)).toHaveLength(0);expect(a.combatants.find(c=>c.id===f.targetId)!.conditions).not.toContain("prone");
    const b=resolve(a,"timeout");expect(tagEvents(b)).toHaveLength(1);expect(b.log.filter(e=>e.tag===followTag)).toHaveLength(1);
    expect(pending(b)).toHaveLength(0);
  });
  test("NPC contra humano: defensor tem direito P3; derrota do alvo fica manual apenas na etapa agarrar",()=>{
    const f=fixture({sourceAi:true,targetHuman:true});const req=pending(f.after)[0]!;
    expect(req.actorId).toBe(f.targetId);expect(req.continuation.kind).toBe("opposed-trip-defend");
    expect(f.after.combatants.find(c=>c.id===f.targetId)!.conditions).not.toContain("prone");
    const x=resolve(f.after);expect(tagEvents(x)).toHaveLength(1);expect(tagEvents(x)[0]!.type).toBe("trip");expect(x.log.filter(e=>e.tag===followTag)).toHaveLength(1);
  });
  test("integração A1/P1A: item de identidade falsa não interfere no Derrubar pendente nem consome carga após resolução",()=>{
    const f=fixture({sourceAi:true,targetHuman:true,defenderWand:true});
    const request=pending(f.after)[0]!;
    expect(request.actorId).toBe(f.targetId);
    const attempt={type:"use-item" as const,actorId:f.targetId,itemId:"wand-magic-missile-5th",consumableInstanceId:"outra-instância",targetId:f.sourceId};
    const before=structuredClone(f.after);
    expect(()=>applyAction(f.after,attempt)).toThrow();
    expect(f.after).toEqual(before);
    let s=resolve(f.after);
    expect(tagEvents(s)).toHaveLength(1);
    expect(s.log.filter(e=>e.tag===followTag)).toHaveLength(1);
    s=advanceToActor(s,f.targetId);
    const defender=()=>s.combatants.find(c=>c.id===f.targetId)!;
    expect(defender().conditions).toContain("prone");
    expect(defender().consumableInstances![0]!.charges).toBe(2);
    expect(()=>applyAction(s,attempt)).toThrow();
    expect(defender().consumableInstances![0]!.charges).toBe(2);
    const legal=getLegalActions(s,f.targetId).find(a=>a.type==="use-item"&&a.consumableInstanceId==="defender-wand"&&a.targetId===f.sourceId);
    expect(legal).toBeDefined();
    s=applyAction(s,legal!);
    expect(defender().consumableInstances![0]!.charges).toBe(1);
    expect(tagEvents(s)).toHaveLength(1);
    expect(s.log.filter(e=>e.tag===followTag)).toHaveLength(1);
  });
  test("oposto perdido: sem contra-derrubar, sem follow-up ou dano extra",()=>{
    const f=fixture({weakSource:true,sourceAi:true});const x=f.after;
    expect(pending(x)).toHaveLength(0);expect(tagEvents(x)).toHaveLength(1);expect(tagEvents(x)[0]!.type).toBe("trip-fail");
    expect(x.combatants.every(c=>!c.conditions.includes("prone"))).toBe(true);expect(x.log.some(e=>e.tag===followTag)).toBe(false);
    expect(x.holds??[]).toHaveLength(0);
  });
  test("fail-closed: legado, alvo maior, declínio explícito e saves de veneno pendentes",()=>{
    expect(()=>fixture({decline:true})).toThrow(/Ação ilegal/); // no forged grabIntent on companion
    for(const opts of [{pilot:false},{largeTarget:true},{targetHuman:true,poisonImmune:false}]){
      const f=fixture(opts);expect(tagEvents(f.after)).toHaveLength(0);expect(pending(f.after)).toHaveLength(0);
      if(opts.targetHuman)expect(f.after.interactiveRolls?.pending.some(r=>r.continuation.kind==="monster-poison-save")).toBe(true);
    }
  });
  test("forma selvagem de Summit usa o próprio teste e não herda o Dino; RD integral não aciona",()=>{
    const summit=makeSummitCombatant(8,5,{x:1,y:2}),target=makeSyntheticTarget({fort:0,dex:2,hp:5000,position:{x:5,y:2}});
    let s=startCombat({seed:95,party:[summit],monsters:[target],map:OPEN_MAP,rulesVersion:"checks-v3",transformationAbilityVersion:"srd-ex-trigger-v1",
      fleshrakerPounceTripPractice:true,interactiveRolls:{enabled:true,defaultTimeoutMs:10000,nowMs:1000}});
    s=resolveAllPendingInit(s);s=advanceToActor(s,summit.id);
    s=applyAction(s,{type:"transform",actorId:summit.id,formId:"fleshraker",transformationSource:"wild-shape"});
    s=applyAction(s,{type:"end-turn",actorId:summit.id});s=advanceToActor(s,summit.id);
    const action=getLegalActions(s).find(a=>a.type==="charge"&&a.targetId===target.id&&a.attackId==="claw-left")!;
    expect(action).toBeDefined();
    const dr=structuredClone(s);dr.combatants.find(c=>c.id===target.id)!.damageReduction=10000;dr.combatants.find(c=>c.id===target.id)!.damageReductionBypass="magic";
    const blocked=applyAction(dr,action);
    expect(pending(blocked)).toHaveLength(0);
    const result=applyAction(s,action);
    expect(pending(result)).toHaveLength(1);expect(pending(result)[0]!.actorId).toBe(summit.id);
    expect(result.combatants.find(c=>c.id===summit.id)!.companionMeta).toBeUndefined();
  });
  test("host marker separado e opt-in; replay antigo e Arena normal não ganham piloto",()=>{
    const summit=makeSummitBuild(8,0),rec=makeDinoRecord(summit.id);
    const input={scenarioId:"wolf-pack" as const,builds:[summit],companions:[rec],seed:4201,autoMonsters:false};
    expect(startTacticalScenarioCombat(input).combat.fleshrakerPounceTripPractice).toBeUndefined();
    expect(startArenaCombat({builds:[summit],companions:[rec],seed:4201,stage:1,autoMonsters:false}).combat.fleshrakerPounceTripPractice).toBeUndefined();
    expect(startTacticalScenarioCombat({...input,fleshrakerPounceTripPractice:true}).combat.fleshrakerPounceTripPractice).toBe(true);
    expect(detectTamperedCombatActionPayload({type:"charge",actorId:"x",fleshrakerPounceTripPractice:true})).toContain("fleshrakerPounceTripPractice");
  });
});

describe("Fleshraker P1B private contract — exact grip, pin and failed-grip overlap",()=>{
  function witness(opts:{defenderBab?:number;human?:boolean}={}){
    const source=makeDinoCombatant(makeSummitBuild(),{x:1,y:2});
    source.bab=25;source.abilities.str=50;
    if(!opts.human){source.companionMeta=undefined;source.ownerId=undefined;source.kind="monster";source.templateId="fleshraker";source.team="monsters";}
    const target=makeSyntheticTarget({fort:0,dex:2,hp:5000,position:{x:5,y:2},poisonImmune:true});
    target.abilities.str=2;target.bab=opts.defenderBab??0;if(!opts.human)target.team="party";
    let s=startCombat({seed:95,party:opts.human?[source]:[target],monsters:opts.human?[target]:[source],map:OPEN_MAP,rulesVersion:"checks-v3",
      transformationAbilityVersion:"srd-ex-trigger-v1",fleshrakerPounceTripPractice:true,interactiveRolls:{enabled:true,defaultTimeoutMs:10000,nowMs:1000}});
    s=resolveAllPendingInit(s);s=advanceToActor(s,source.id);
    const charge=getLegalActions(s).find(a=>a.type==="charge"&&a.targetId===target.id&&a.attackId==="claw-left")!;
    expect(charge).toBeDefined();const beforeCharge=structuredClone(s);s=applyAction(s,charge,{nowMs:3000});
    if(opts.human){
      const req=s.interactiveRolls!.pending.find(r=>"sourceLabel" in r.continuation&&r.continuation.sourceLabel==="fleshraker-leaping-pounce:trip")!;
      expect(req).toBeDefined();s=applyAction(s,{type:"resolve-roll",actorId:req.actorId,rollRequestId:req.id},{nowMs:3500});
    }
    expect(s.log.some(e=>e.tag==="fleshraker-leaping-pounce:trip"&&e.type==="trip")).toBe(true);
    expect(s.combatants.find(c=>c.id===target.id)!.conditions).toContain("prone");
    return {envelope:emptyPrivatePounceGrapple(beforeCharge,s),sourceId:source.id,targetId:target.id};
  }
  function prepare(f:ReturnType<typeof witness>){
    const plan=preparePrivatePounceGrapple(f.envelope);if(!plan.ok)throw Error(plan.reason);return plan.plan;
  }
  function settle(f:ReturnType<typeof witness>){
    const p=prepare(f);const result=settlePrivateAiPounceGrapple(f.envelope,p);if(!result.ok)throw Error(result.reason);return {p,...result};
  }
  test("real charge→trip witness: one canonical opposed grapple pins without additional touch, AoO, unarmed damage, or action cost",()=>{
    const f=witness();const before=structuredClone(f.envelope),r=settle(f);
    expect(f.envelope).toEqual(before);expect(r.receipt.outcome).toBe("pinned");
    expect(r.next.combat.rngState).not.toBe(before.combat.rngState);
    expect(r.next.ledger.leases).toHaveLength(0);expect(r.next.ledger.receipts).toHaveLength(1);
    const h=r.next.combat.holds![0]!;expect(h).toMatchObject({grapplerId:f.sourceId,targetId:f.targetId,mode:"normal",pinned:true,anchor:r.p.anchor,escapeSquare:r.p.targetPreviousPosition});
    const a=r.next.combat.combatants.find(c=>c.id===f.sourceId)!,t=r.next.combat.combatants.find(c=>c.id===f.targetId)!;
    expect(t.position).toEqual(a.position);expect(t.conditions).toEqual(expect.arrayContaining(["prone","grappled","pinned"]));
    expect(a.conditions).toContain("grappled");expect(a.usedFullRound).toBe(true);
    expect(t.hp).toBe(before.combat.combatants.find(c=>c.id===f.targetId)!.hp);
    expect(r.next.combat.actionLog).toEqual(before.combat.actionLog);
    const ev=r.next.combat.log.slice(before.combat.log.length);expect(ev).toHaveLength(1);expect(ev[0]).toMatchObject({type:"grapple-pin",opposed:{kind:"grapple",winner:"actor"}});
    expect(canShareCell(r.next.combat,a.id,t.id)).toBe(true);
    // Existing canonical hold release returns the actual victim to the
    // certified starting square; no fake failed-grapple hold.
    const released=releaseHold(r.next.combat,h.id);
    expect(released.movedId).toBe(t.id);expect(t.position).toEqual(r.p.targetPreviousPosition);
    expect(t.conditions).not.toContain("pinned");expect(t.conditions).not.toContain("grappled");expect(t.conditions).toContain("prone");
  });
  test("failed grapple leaves victim prone in source square with a distinct lease, no grappled/pinned conditions",()=>{
    const f=witness({defenderBab:100}),r=settle(f);
    expect(r.receipt.outcome).toBe("prone-overlap");expect(r.next.combat.holds??[]).toHaveLength(0);
    expect(r.next.ledger.leases).toHaveLength(1);
    const a=r.next.combat.combatants.find(c=>c.id===f.sourceId)!,t=r.next.combat.combatants.find(c=>c.id===f.targetId)!;
    expect(t.position).toEqual(a.position);expect(t.conditions).toContain("prone");
    for(const c of [a,t]){expect(c.conditions).not.toContain("grappled");expect(c.conditions).not.toContain("pinned");}
    expect(canShareCell(r.next.combat,a.id,t.id)).toBe(false); // not a fake Hold
    expect(r.next.ledger.leases[0]).toMatchObject({sourceId:a.id,targetId:t.id,anchor:a.position,targetPreviousPosition:r.p.targetPreviousPosition});
    expect(r.next.combat.log.at(-1)).toMatchObject({type:"grapple-fail",opposed:{kind:"grapple",winner:"target"}});
    const restored=JSON.parse(JSON.stringify(r.next));const reconciled=reconcilePrivatePounceOverlap(restored);
    expect(reconciled.ok&&reconciled.next.ledger.leases).toHaveLength(1);
    expect(settlePrivateAiPounceGrapple(restored,r.p).ok).toBe(false);
    expect(preparePrivatePounceGrapple(restored).ok).toBe(false);
    // Distinct lease only clears when normal geometry is restored.
    const afterExit=structuredClone(restored),victim=afterExit.combat.combatants.find((c:Combatant)=>c.id===t.id)!;
    expect(canOccupySpace3D(afterExit.combat,victim,r.p.targetPreviousPosition,r.p.elevationFeet).ok).toBe(true);
    victim.position={...r.p.targetPreviousPosition};
    const reconciledExit=reconcilePrivatePounceOverlap(afterExit);
    expect(reconciledExit.ok&&reconciledExit.next.ledger.leases).toHaveLength(0);
    expect(reconciledExit.ok&&reconciledExit.next.ledger.receipts).toHaveLength(1);
    expect(preparePrivatePounceGrapple(reconciledExit.ok?reconciledExit.next:afterExit).ok).toBe(false);
  });
  test("human companion cannot be auto-rolled even after real manual P1A success",()=>{
    const f=witness({human:true}),p=prepare(f),before=structuredClone(f.envelope);
    expect(settlePrivateAiPounceGrapple(f.envelope,p)).toEqual({ok:false,reason:"p3-required"});
    expect(f.envelope).toEqual(before);
  });
  test("stale receipt, prior unrelated action, no witness, freedom of movement, and third-party collision fail closed",()=>{
    const f=witness(),p=prepare(f);
    const stale=structuredClone(f.envelope);stale.combat.combatants.find(c=>c.id===f.sourceId)!.abilities.str=48;
    expect(settlePrivateAiPounceGrapple(stale,p)).toEqual({ok:false,reason:"stale-plan"});
    const foreign=structuredClone(f.envelope);foreign.combat.actionLog.push({type:"end-turn",actorId:f.sourceId});
    expect(preparePrivatePounceGrapple(foreign).ok).toBe(false);
    const oldProof=structuredClone(f.envelope);oldProof.ledger.witness!.logStart=oldProof.combat.log.length;
    expect(preparePrivatePounceGrapple(oldProof).ok).toBe(false);
    const noProof=structuredClone(f.envelope);noProof.combat.log=noProof.combat.log.filter(e=>e.tag!=="fleshraker-leaping-pounce:trip");
    expect(preparePrivatePounceGrapple(noProof).ok).toBe(false);
    const ward=structuredClone(f.envelope);ward.combat.combatants.find(c=>c.id===f.targetId)!.freedomOfMovement=true;
    expect(preparePrivatePounceGrapple(ward)).toEqual({ok:false,reason:"freedom-of-movement"});
    const blocker=structuredClone(f.envelope);
    blocker.combat.combatants.push(makeSyntheticTarget({id:"third",fort:0,position:{...p.anchor}}));
    expect(preparePrivatePounceGrapple(blocker)).toEqual({ok:false,reason:"geometry"});
    const wall=structuredClone(f.envelope);wall.combat.map.walls.push(`${p.anchor.x},${p.anchor.y}`);
    expect(preparePrivatePounceGrapple(wall)).toEqual({ok:false,reason:"geometry"});
    expect(f.envelope.combat.rngState).toBe(p.rngState);
  });
  test("overlap changed by transformation/terrain/third creature cannot silently remove lease or teleport a body; death/final scene ends lease",()=>{
    const f=witness({defenderBab:100}),r=settle(f);
    const changed=structuredClone(r.next);changed.combat.combatants.find(c=>c.id===f.sourceId)!.size="large";
    const prior=structuredClone(changed);expect(reconcilePrivatePounceOverlap(changed)).toEqual({ok:false,reason:"overlap-adjudication-required"});expect(changed).toEqual(prior);
    const collision=structuredClone(r.next);collision.combat.combatants.push(makeSyntheticTarget({id:"third",fort:0,position:{...r.p.anchor}}));
    expect(reconcilePrivatePounceOverlap(collision)).toEqual({ok:false,reason:"overlap-adjudication-required"});
    const illegal=structuredClone(r.next);illegal.combat.combatants.find(c=>c.id===f.targetId)!.position={x:-1,y:-1};
    expect(reconcilePrivatePounceOverlap(illegal)).toEqual({ok:false,reason:"illegal-separation"});
    const dead=structuredClone(r.next);dead.combat.combatants.find(c=>c.id===f.sourceId)!.hp=-10;
    const settled=reconcilePrivatePounceOverlap(dead);expect(settled.ok&&settled.next.ledger.leases).toHaveLength(0);
    const ended=structuredClone(r.next);ended.combat.status="party_lost";
    const final=reconcilePrivatePounceOverlap(ended);expect(final.ok&&final.next.ledger.leases).toHaveLength(0);
  });
});

describe("Fleshraker P1B local — authoritative P3 chain and overlap lifecycle",()=>{
  const gripTag="fleshraker-leaping-pounce:grapple",tripTag="fleshraker-leaping-pounce:trip";
  function pendingLabel(s:CombatState,label:string){return s.interactiveRolls?.pending.find(r=>"sourceLabel" in r.continuation&&r.continuation.sourceLabel===label);}
  function roll(s:CombatState,label:string,mode:"manual"|"timeout"="manual"){
    const req=pendingLabel(s,label);if(!req) throw Error("Missing "+label);
    return applyAction(JSON.parse(JSON.stringify(s)),{type:"resolve-roll",actorId:req.actorId,rollRequestId:req.id},
      {nowMs:mode==="timeout"?req.deadlineAtMs!+1:Math.max(3500,req.availableAtMs),rollResolutionSource:mode});
  }
  function fixture(opts:{defenderBab?:number;sourceAi?:boolean;targetHuman?:boolean;pilot?:boolean;targetSize?:"small"|"medium";sourceHp?:number;pendingGeometry?:boolean;sourceReflexes?:boolean;rake?:boolean}={}){
    const a=makeDinoCombatant(makeSummitBuild(),{x:1,y:2});
    a.bab=25;a.abilities.str=50;if(opts.sourceHp)a.hp=opts.sourceHp;
    if(opts.sourceReflexes)a.feats=[...a.feats,"combat-reflexes"];
    if(opts.sourceAi){a.companionMeta=undefined;a.ownerId=undefined;a.kind="monster";a.templateId="fleshraker";a.team="monsters";}
    const t=makeSyntheticTarget({fort:0,dex:2,hp:5000,position:{x:5,y:2},poisonImmune:true,
      ...(opts.targetHuman?{kind:"pc",ownerId:"target-human"}:{})});
    t.abilities.str=2;t.bab=opts.defenderBab??0;t.size=opts.targetSize??"medium";if(opts.sourceAi)t.team="party";
    if(opts.sourceHp)t.attacks[0]!.damageBonus=30;
    let s=startCombat({seed:95,party:opts.sourceAi?[t]:[a],monsters:opts.sourceAi?[a]:[t],map:OPEN_MAP,rulesVersion:"checks-v3",transformationAbilityVersion:"srd-ex-trigger-v1",
      fleshrakerPounceTripPractice:true,...(opts.rake?{fleshrakerPoisonPractice:true as const,fleshrakerPinnedRakePractice:true as const}:{}),...(opts.pilot!==false?{fleshrakerPounceGrapplePractice:true as const}:{}),interactiveRolls:{enabled:true,defaultTimeoutMs:10000,nowMs:1000}});
    s=resolveAllPendingInit(s);s=advanceToActor(s,a.id);
    if(opts.pendingGeometry){const caster=makeSyntheticTarget({id:"geometry-caster",fort:0,position:{x:8,y:8}});
      caster.pendingSpellCast={spellId:"enlarge-person",targetId:t.id,casterLevel:5,spellAbility:"int",spellLevel:1,startedRound:s.round,lastChanneledRound:s.round,roundsTotal:1,roundsCompleted:0};
      s.combatants.push(caster);}
    const action=getLegalActions(s).find(x=>x.type==="charge"&&x.targetId===t.id&&x.attackId==="claw-left")!;
    expect(action).toBeDefined();s=applyAction(s,action,{nowMs:3000});
    return {s,aId:a.id,tId:t.id};
  }
  function settleTrip(s:CombatState){
    for(let i=0;i<2&&pendingLabel(s,tripTag);i++)s=roll(s,tripTag);
    return s;
  }
  const gripEvents=(s:CombatState)=>s.log.filter(e=>e.tag==="fleshraker-pounce-private-grapple");
  test("Dino humano→NPC: P3 Derrubar, depois P3 Agarrar; sucesso pin real, sem dano extra ou ação adicional; timeout e reload iguais",()=>{
    const f=fixture(),afterTrip=settleTrip(f.s);
    const req=pendingLabel(afterTrip,gripTag)!;
    expect(req.actorId).toBe(f.aId);expect(req.continuation).toMatchObject({kind:"opposed-dual-human-initiator",autoResolveDefender:true});
    expect(afterTrip.holds??[]).toHaveLength(0);expect(gripEvents(afterTrip)).toHaveLength(0);
    expect(afterTrip.combatants.find(c=>c.id===f.tId)!.conditions).toContain("prone");
    expect(()=>applyAction(afterTrip,{type:"end-turn",actorId:f.aId})).toThrow(/rolagem pendente/);
    const manual=roll(afterTrip,gripTag),timeout=roll(afterTrip,gripTag,"timeout");
    expect(manual.rngState).toBe(timeout.rngState);
    for(const result of [manual,timeout]){
      expect(gripEvents(result)).toHaveLength(1);expect(result.holds).toHaveLength(1);
      expect(result.holds![0]).toMatchObject({grapplerId:f.aId,targetId:f.tId,pinned:true,mode:"normal",sourceAbilityId:"fleshraker-leaping-pounce"});
      expect(result.combatants.find(c=>c.id===f.tId)!.conditions).toEqual(expect.arrayContaining(["prone","pinned","grappled"]));
      expect(result.combatants.find(c=>c.id===f.tId)!.hp).toBe(afterTrip.combatants.find(c=>c.id===f.tId)!.hp);
      expect(result.combatants.find(c=>c.id===f.aId)!.usedFullRound).toBe(true);
      expect(result.fleshrakerPounceGrappleLedger?.receipts).toHaveLength(1);
      expect(result.fleshrakerPounceGrappleLedger?.leases).toHaveLength(0);
    }
    let s=advanceToActor(manual,f.tId);expect(getLegalActions(s).some(a=>a.type==="grapple-escape")).toBe(true);
    s=applyAction(s,{type:"end-turn",actorId:f.tId});s=advanceToActor(s,f.aId);
    const release=getLegalActions(s).find(a=>a.type==="grapple-release")!;expect(release).toBeDefined();
    const released=applyAction(s,release);expect(released.holds??[]).toHaveLength(0);
    expect(released.combatants.find(c=>c.id===f.tId)!.conditions).not.toContain("pinned");
    expect(released.combatants.find(c=>c.id===f.tId)!.position).not.toEqual(released.combatants.find(c=>c.id===f.aId)!.position);
  });
  test("falha do Agarrar: lease distinta sobrevive reload, permite levantar e deslocamento normal sem congelar turno; quilha após separação",()=>{
    const f=fixture({defenderBab:100}),afterTrip=settleTrip(f.s),failed=roll(afterTrip,gripTag);
    expect(gripEvents(failed)).toHaveLength(1);expect(failed.holds??[]).toHaveLength(0);
    expect(logUsesExplicitSeq(failed.log)).toBe(false);
    expect(unseenEventsForPlayback(failed.log,afterTrip.log.length,0).some(e=>e.tag==="fleshraker-pounce-private-grapple")).toBe(true);
    const ledger=failed.fleshrakerPounceGrappleLedger!;expect(ledger.leases).toHaveLength(1);
    const target=failed.combatants.find(c=>c.id===f.tId)!,source=failed.combatants.find(c=>c.id===f.aId)!;
    expect(target.position).toEqual(source.position);expect(target.conditions).toContain("prone");
    expect(target.conditions).not.toContain("grappled");expect(target.conditions).not.toContain("pinned");
    let s=advanceToActor(JSON.parse(JSON.stringify(failed)),f.tId);
    const stand=getLegalActions(s).find(a=>a.type==="stand-up")!;expect(stand).toBeDefined();
    s=applyAction(s,stand,{aooMode:"auto"});expect(s.combatants.find(c=>c.id===f.tId)!.conditions).not.toContain("prone");
    expect(s.fleshrakerPounceGrappleLedger?.leases).toHaveLength(1);
    expect(getLegalActions(s).some(a=>a.type==="end-turn")).toBe(true);
    const walk=getLegalActions(s).find(a=>a.type==="move"&&a.destination?.x===ledger.leases[0]!.targetPreviousPosition.x&&a.destination?.y===ledger.leases[0]!.targetPreviousPosition.y)!;
    expect(walk).toBeDefined();const walked=applyAction(s,walk,{aooMode:"auto"});
    expect(walked.fleshrakerPounceGrappleLedger?.leases).toHaveLength(0);expect(walked.fleshrakerPounceGrappleLedger?.receipts).toHaveLength(1);
    expect(walked.combatants.find(c=>c.id===f.tId)!.position).toEqual(walk.destination);
    expect(gripEvents(walked)).toHaveLength(1);
  });
  test("same-square threat limited to certified pair: stand-up and departure provoke real AoO, preview agrees, unrelated pair unchanged",()=>{
    const f=fixture({defenderBab:100,sourceReflexes:true}),failed=roll(settleTrip(f.s),gripTag);
    const lease=failed.fleshrakerPounceGrappleLedger!.leases[0]!;
    let s=advanceToActor(failed,f.tId);
    const source=s.combatants.find(c=>c.id===f.aId)!,victim=s.combatants.find(c=>c.id===f.tId)!;
    expect(isCombatantThreatenedBy(s,victim,source,5)).toBe(true);
    expect(isCombatantThreatenedBy(s,{...victim,id:"unrelated"},source,5)).toBe(false);
    expect(isPounceOverlapThreat(s,victim.id,source.id,victim.position,source.position,0)).toBe(false);
    expect(isPounceOverlapThreat(s,victim.id,source.id,victim.position,source.position,5,0,5)).toBe(false);
    const stand=getLegalActions(s).find(a=>a.type==="stand-up")!;
    s=applyAction(s,stand,{aooMode:"prompt"});
    expect(s.pendingAoo).toMatchObject({reactorId:f.aId,moverId:f.tId,reason:"levantar"});
    expect(s.combatants.find(c=>c.id===f.tId)!.conditions).toContain("prone");
    s=applyAction(s,getLegalActions(s,f.aId).find(a=>a.type==="aoo")!,{aooMode:"prompt"});
    expect(s.pendingAoo).toBeUndefined();expect(s.combatants.find(c=>c.id===f.tId)!.conditions).not.toContain("prone");
    expect(s.log.some(e=>e.type==="aoo"&&e.actorId===f.aId&&e.targetId===f.tId)).toBe(true);
    // Third ordinary threat covers both endpoints, but the new special
    // departure rule cannot create an AoO for that unrelated pair.
    const third=makeSyntheticTarget({id:"adjacent-third",team:"party",fort:0,position:{x:lease.anchor.x,y:lease.anchor.y+1}});
    third.aooRemaining=1;third.flatFooted=false;s.combatants.push(third);
    const preview=previewMoveTo(s,f.tId,lease.targetPreviousPosition)!;
    expect(preview.active.aooTriggers).toHaveLength(1);expect(preview.active.aooTriggers[0]!.reactors.map(r=>r.id)).toEqual([f.aId]);
    const walk=getLegalActions(s).find(a=>a.type==="move"&&a.destination?.x===lease.targetPreviousPosition.x&&a.destination?.y===lease.targetPreviousPosition.y)!;
    expect(walk).toBeDefined();
    s=applyAction(s,walk,{aooMode:"prompt"});
    expect(s.pendingAoo).toMatchObject({reactorId:f.aId,moverId:f.tId,reason:"saiu de quadrado ameaçado"});
    s=applyAction(s,getLegalActions(s,f.aId).find(a=>a.type==="aoo")!,{aooMode:"prompt"});
    expect(s.pendingAoo).toBeUndefined();expect(s.fleshrakerPounceGrappleLedger?.leases).toHaveLength(0);
    expect(s.log.filter(e=>e.type==="aoo"&&e.actorId===f.aId&&e.targetId===f.tId)).toHaveLength(2);
    expect(s.log.some(e=>e.type==="aoo"&&e.actorId===third.id)).toBe(false);
  });
  test("NPC source human defender and two humans use P3 independently",()=>{
    for(const opts of [{sourceAi:true,targetHuman:true},{targetHuman:true}]){
      const f=fixture(opts);let s=settleTrip(f.s);const req=pendingLabel(s,gripTag)!;
      expect(req.actorId).toBe(opts.sourceAi?f.tId:f.aId);
      if(!opts.sourceAi){s=roll(s,gripTag);expect(pendingLabel(s,gripTag)?.actorId).toBe(f.tId);expect(s.holds??[]).toHaveLength(0);}
      s=roll(s,gripTag,"timeout");expect(s.holds?.[0]?.pinned).toBe(true);expect(gripEvents(s)).toHaveLength(1);
    }
  });
  test("Story view receives only a visible overlap pair, exact route/eligibility; cannot resolve authoritative action",()=>{
    const f=fixture({sourceAi:true,targetHuman:true,defenderBab:100}),failed=roll(settleTrip(f.s),gripTag);
    const lease=failed.fleshrakerPounceGrappleLedger!.leases[0]!;
    let host=advanceToActor(failed,f.tId);host.fleshrakerStoryTrip=true; // synthetic future host contract, not live Story admission
    const stand=getLegalActions(host).find(a=>a.type==="stand-up")!;
    host=applyAction(host,stand,{aooMode:"auto"});
    // Source's AoO budget from the stand may be spent; reset this test
    // fixture only to compare the next departure in the two read models.
    host.combatants.find(c=>c.id===f.aId)!.aooRemaining=1;
    const viewer=projectCampaignCombatForViewer({combat:host,vision:null,viewerHeroIds:[f.tId],viewerUserId:"target-human",stripSecrets:true}).combat;
    const expected={sourceId:f.aId,targetId:f.tId,anchor:lease.anchor,elevationFeet:lease.elevationFeet};
    expect(viewer.fleshrakerOverlapView).toEqual([expected]);
    expect(viewer.fleshrakerPounceGrappleLedger).toBeUndefined();
    expect(viewer.fleshrakerPounceGrapplePractice).toBeUndefined();
    expect(viewer.fleshrakerStoryTrip).toBeUndefined();
    expect(JSON.stringify(viewer.fleshrakerOverlapView)).not.toContain(lease.id);
    const auth=previewMoveTo(host,f.tId,lease.targetPreviousPosition)!;
    const projected=previewMoveTo(viewer,f.tId,lease.targetPreviousPosition)!;
    expect(projected.active.aooTriggers).toEqual(auth.active.aooTriggers);
    expect(projected.active.aooTriggers[0]!.reactors.map(r=>r.id)).toEqual([f.aId]);
    const paths=(state:CombatState)=>getLegalActions(state,f.tId).filter(a=>a.type==="move"||a.type==="five-foot-step").map(a=>JSON.stringify([a.type,a.destination])).sort();
    expect(paths(viewer)).toEqual(paths(host));
    const other=makeSyntheticTarget({id:"other-same-square",team:"party",position:lease.anchor,fort:0});
    expect(isCombatantThreatenedBy(viewer,{...other,position:lease.anchor},viewer.combatants.find(c=>c.id===f.aId)!,5)).toBe(false);
    const shape={type:"transform" as const,actorId:f.tId,formId:"fleshraker",transformationSource:"wild-shape" as const};
    expect(()=>applyAction(viewer,{type:"end-turn",actorId:f.tId})).toThrow(/projetado/);
    expect(detectTamperedCombatActionPayload({...shape,fleshrakerOverlapView:[expected]})).toContain("fleshrakerOverlapView");
    expect(stripPrivateSummonFields(viewer).fleshrakerOverlapView).toBeUndefined();
    const forged=structuredClone(host);forged.fleshrakerOverlapView=[{...expected,targetId:"other"}];
    expect(isPounceOverlapThreat(forged,"other",f.aId,lease.anchor,lease.anchor,5)).toBe(false);
    const hostile=structuredClone(host);hostile.combatants.find(c=>c.id===f.aId)!.activeEffects=[{id:"hidden-source",effectSpecId:"spell:invisibility",remainingRounds:10,appliedRound:hostile.round,conditions:[]}];
    const hiddenViewer=projectCampaignCombatForViewer({combat:hostile,vision:null,viewerHeroIds:[f.tId],viewerUserId:"target-human",stripSecrets:true}).combat;
    expect(hiddenViewer.combatants.some(c=>c.id===f.aId)).toBe(false);
    expect(hiddenViewer.fleshrakerOverlapView).toBeUndefined();
    const revealed=structuredClone(hostile);revealed.combatants.find(c=>c.id===f.tId)!.activeEffects=[{id:"visible-source",effectSpecId:"spell:see-invisibility",remainingRounds:10,appliedRound:revealed.round,conditions:[]}];
    expect(projectCampaignCombatForViewer({combat:revealed,vision:null,viewerHeroIds:[f.tId],viewerUserId:"target-human",stripSecrets:true}).combat.fleshrakerOverlapView).toEqual([expected]);
    // No synthetic DTO ever comes from current local-only P1B.
    host.fleshrakerStoryTrip=undefined;
    expect(projectCampaignCombatForViewer({combat:host,vision:null,viewerHeroIds:[f.tId],stripSecrets:true}).combat.fleshrakerOverlapView).toBeUndefined();
  });
  test("morte real extingue lease e DTO nunca expõe recibo/flag; ação inválida permanece atômica",()=>{
    const f=fixture({defenderBab:100,sourceHp:1}),failed=roll(settleTrip(f.s),gripTag);
    expect(failed.fleshrakerPounceGrappleLedger?.leases).toHaveLength(1);
    const projected=stripPrivateSummonFields(failed);
    expect(projected.fleshrakerPounceGrappleLedger).toBeUndefined();expect(projected.fleshrakerPounceGrapplePractice).toBeUndefined();
    const viewer=projectCombatForPlayer(failed,DEFAULT_GM_CAMPAIGN_SETTINGS,new Set(),[f.aId],"user-jardel");
    expect(viewer.combat.fleshrakerPounceGrappleLedger).toBeUndefined();expect(viewer.combat.fleshrakerPounceGrapplePractice).toBeUndefined();
    let s=advanceToActor(failed,f.tId);
    s=applyAction(s,getLegalActions(s).find(a=>a.type==="stand-up")!,{aooMode:"auto"});
    const before=structuredClone(s);
    expect(()=>applyAction(s,{type:"transform",actorId:f.tId,formId:"fleshraker",transformationSource:"wild-shape"})).toThrow(/espaço compartilhado/);
    expect(s).toEqual(before);
    const attack=getLegalActions(s).find(a=>a.type==="attack"&&a.targetId===f.aId&&!a.style)!;expect(attack).toBeDefined();
    const killed=applyAction(s,attack);
    expect(killed.combatants.find(c=>c.id===f.aId)!.hp).toBeLessThanOrEqual(-10);
    expect(killed.fleshrakerPounceGrappleLedger?.leases).toHaveLength(0);expect(gripEvents(killed)).toHaveLength(1);
  });
  test("P1B release in a crowded anchor must retain distinct overlap when no legal exit exists",()=>{
    const f=fixture(),pinned=roll(settleTrip(f.s),gripTag);
    let s=advanceToActor(pinned,f.tId);s=applyAction(s,{type:"end-turn",actorId:f.tId});s=advanceToActor(s,f.aId);
    const h=s.holds![0]!,a=s.combatants.find(c=>c.id===f.aId)!;
    // Synthetic closed geometry: solid neighbors and previously clear
    // exit become unavailable after the original certified hold.
    s.map={width:10,height:10,walls:Array.from({length:100},(_,i)=>({x:i%10,y:Math.floor(i/10)})).filter(p=>p.x!==h.anchor.x||p.y!==h.anchor.y).map(p=>keyOf(p))};
    const release=getLegalActions(s).find(a=>a.type==="grapple-release")!;
    expect(release).toBeDefined();
    const outcome=applyAction(s,release);
    expect(outcome.holds??[]).toHaveLength(0);
    expect(outcome.combatants.find(c=>c.id===f.tId)!.position).toEqual(a.position);
    expect(outcome.fleshrakerPounceGrappleLedger?.leases).toHaveLength(1);
    expect(outcome.combatants.find(c=>c.id===f.tId)!.conditions).not.toContain("grappled");
    expect(outcome.fleshrakerPounceGrappleLedger!.receipts).toHaveLength(1);
    const available=structuredClone(outcome);available.map=OPEN_MAP;
    const depart=getLegalActions(available,f.aId).find(x=>x.type==="move"&&x.destination?.x===h.escapeSquare!.x&&x.destination?.y===h.escapeSquare!.y)!;
    expect(depart).toBeDefined();
    const separated=applyAction(available,depart,{aooMode:"auto"});
    expect(separated.fleshrakerPounceGrappleLedger?.leases).toHaveLength(0);
    expect(separated.fleshrakerPounceGrappleLedger?.receipts).toHaveLength(1);
  });
  test("P1B release never jumps through occupied neighboring cells to a remote free square",()=>{
    const f=fixture(),pinned=roll(settleTrip(f.s),gripTag);
    let s=advanceToActor(pinned,f.tId);s=applyAction(s,{type:"end-turn",actorId:f.tId});s=advanceToActor(s,f.aId);
    const h=s.holds![0]!;
    for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++){
      if(!dx&&!dy)continue;
      s.combatants.push(makeSyntheticTarget({id:"ring-"+dx+"-"+dy,team:"party",fort:0,position:{x:h.anchor.x+dx,y:h.anchor.y+dy}}));
    }
    const outcome=applyAction(s,getLegalActions(s).find(a=>a.type==="grapple-release")!);
    expect(outcome.combatants.find(c=>c.id===f.tId)!.position).toEqual(h.anchor);
    expect(outcome.holds??[]).toHaveLength(0);
    expect(outcome.fleshrakerPounceGrappleLedger?.leases).toHaveLength(1);
  });
  test("P1B successful hold guards voluntary geometry even if third-party spell targets pinned participant",()=>{
    const f=fixture(),pinned=roll(settleTrip(f.s),gripTag);
    const before=structuredClone(pinned);
    expect(()=>applyAction(pinned,{type:"transform",actorId:f.aId,formId:"fleshraker",transformationSource:"wild-shape"})).toThrow(/espaço compartilhado/);
    expect(()=>applyAction(pinned,{type:"cast",actorId:"third-caster",spellId:"enlarge-person",targetId:f.tId})).toThrow(/espaço compartilhado/);
    expect(pinned).toEqual(before);
  });
  test("P1B P3 plan identity is independent of PostgreSQL jsonb key ordering",()=>{
    const f=fixture(),after=settleTrip(f.s);
    const reorder=(value:unknown):unknown=>Array.isArray(value)?value.map(reorder):value&&typeof value==="object"?
      Object.fromEntries(Object.entries(value).sort(([a],[b])=>a.length-b.length||a.localeCompare(b)).map(([k,v])=>[k,reorder(v)])):value;
    const roundTripped=reorder(after) as CombatState;
    expect(JSON.stringify(roundTripped.fleshrakerPounceGrappleLedger!.pendingPlan)).not.toBe(JSON.stringify(after.fleshrakerPounceGrappleLedger!.pendingPlan));
    const resolved=roll(roundTripped,gripTag);
    expect(resolved.holds?.[0]?.pinned).toBe(true);
    expect(gripEvents(resolved)).toHaveLength(1);
    const stale=structuredClone(roundTripped);stale.fleshrakerPounceGrappleLedger!.pendingPlan!.anchor.x++;
    const denied=roll(stale,gripTag);
    expect(denied.holds??[]).toHaveLength(0);
    expect(gripEvents(denied)).toHaveLength(0);
  });
  test("IA/IA liquida uma vez; revalidação de bônus após P3 não concede pin indevido",()=>{
    const both=fixture({sourceAi:true});expect(both.s.holds?.[0]?.pinned).toBe(true);expect(gripEvents(both.s)).toHaveLength(1);
    const f=fixture(),after=settleTrip(f.s),stale=structuredClone(after);
    stale.combatants.find(c=>c.id===f.aId)!.abilities.str=48;
    const result=roll(stale,gripTag);
    expect(result.holds??[]).toHaveLength(0);expect(result.fleshrakerPounceGrappleLedger?.leases).toHaveLength(0);expect(gripEvents(result)).toHaveLength(0);
    expect(pendingLabel(result,gripTag)).toBeUndefined();
  });
  test("conjuração anterior de crescimento de terceiro bloqueia lease sem desperdiçar rolagem de Agarrar",()=>{
    const f=fixture({pendingGeometry:true});const after=settleTrip(f.s);
    expect(after.combatants.find(c=>c.id===f.tId)!.conditions).toContain("prone");
    expect(pendingLabel(after,gripTag)).toBeUndefined();expect(after.holds??[]).toHaveLength(0);
    expect(after.fleshrakerPounceGrappleLedger?.leases).toHaveLength(0);
    expect(after.log.some(e=>e.tag==="fleshraker-grapple-chain-manual"&&e.manualAdjudication)).toBe(true);
  });
  test("P1C: same pinned Hold in later round, P3 succeeds with exactly claw + rake, no attack die or another action",()=>{
    const f=fixture({rake:true}),pinned=roll(settleTrip(f.s),gripTag);
    expect(pinned.fleshrakerPinnedRakePractice).toBe(true);
    let s=advanceToActor(pinned,f.tId);s=applyAction(s,{type:"end-turn",actorId:f.tId});s=advanceToActor(s,f.aId);
    expect(s.round).toBeGreaterThan(pinned.round);const hold=s.holds![0]!;
    const action=getLegalActions(s).find(a=>a.type==="grapple-damage")!;
    expect(action.holdId).toBe(hold.id);
    const before=s.log.length, hp=s.combatants.find(c=>c.id===f.tId)!.hp;
    s=applyAction(s,action,{nowMs:10000});
    const tag="fleshraker-leaping-pounce:pinned-rake";
    expect(pendingLabel(s,tag)?.actorId).toBe(f.aId);
    expect(s.combatants.find(c=>c.id===f.tId)!.hp).toBe(hp);
    const result=roll(s,tag,"timeout"),damage=result.log.slice(before).filter(e=>e.type==="damage");
    expect(damage.map(e=>e.tag)).toEqual(["fleshraker-pinned-claw","fleshraker-pinned-rake"]);
    expect(damage.every(e=>e.dice?.every(d=>d.sides===6))).toBe(true);
    expect(result.log.slice(before).some(e=>e.type==="attack"||e.type==="crit")).toBe(false);
    expect(result.combatants.find(c=>c.id===f.tId)!.hp).toBe(hp-damage.reduce((n,e)=>n+(e.dealt??0),0));
    expect(result.combatants.find(c=>c.id===f.aId)!.usedStandard).toBe(true);
    expect(result.holds?.[0]?.id).toBe(hold.id);
    expect(getLegalActions(result).some(a=>a.type==="grapple-damage")).toBe(false);
    expect(stripPrivateSummonFields(result).fleshrakerPinnedRakePractice).toBeUndefined();
  });
  test("P1C applies RD independently and only the claw's actual wound creates one poison dose",()=>{
    const f=fixture({rake:true}),pinned=roll(settleTrip(f.s),gripTag);
    let s=advanceToActor(pinned,f.tId);s=applyAction(s,{type:"end-turn",actorId:f.tId});s=advanceToActor(s,f.aId);
    const target=s.combatants.find(c=>c.id===f.tId)!;target.poisonImmune=false;target.saves.fort=100;
    for(const rd of [0,1000]){
      const clone=structuredClone(s), t=clone.combatants.find(c=>c.id===f.tId)!;t.damageReduction=rd;t.damageReductionBypass="—";
      let result=applyAction(clone,getLegalActions(clone).find(a=>a.type==="grapple-damage")!,{nowMs:10000});
      result=roll(result,"fleshraker-leaping-pounce:pinned-rake");
      const damage=result.log.slice(clone.log.length).filter(e=>e.type==="damage");
      expect(damage).toHaveLength(2);
      expect(secondaryPoisonDoses(result.combatants.find(c=>c.id===f.tId)!)).toHaveLength(rd?0:1);
      expect(result.log.slice(clone.log.length).filter(e=>e.type==="save"&&e.sourceAbilityId==="fleshraker-poison")).toHaveLength(rd?0:1);
      expect(damage.every(e=>rd?e.dealt===0:(e.dealt??0)>0)).toBe(true);
    }
  });
  test("P1C NPC→humano: defesa P3 e falha oposta não causam danos; duas pessoas rolam separadamente",()=>{
    for(const srcAi of [false,true]){
      const f=fixture({rake:true,targetHuman:true,sourceAi:srcAi});let s=settleTrip(f.s);
      while(pendingLabel(s,gripTag))s=roll(s,gripTag);
      s=advanceToActor(s,f.tId);s=applyAction(s,{type:"end-turn",actorId:f.tId});s=advanceToActor(s,f.aId);
      const target=s.combatants.find(c=>c.id===f.tId)!;target.bab=1000;const hp=target.hp;
      const action=getLegalActions(s).find(a=>a.type==="grapple-damage")!;
      const tag="fleshraker-leaping-pounce:pinned-rake";
      s=applyAction(s,action,{nowMs:10000,...(srcAi?{aiAuto:true}:{})});
      expect(pendingLabel(s,tag)?.actorId).toBe(srcAi?f.tId:f.aId);
      if(!srcAi){s=roll(s,tag);expect(pendingLabel(s,tag)?.actorId).toBe(f.tId);}
      s=roll(s,tag,"timeout");expect(s.combatants.find(c=>c.id===f.tId)!.hp).toBe(hp);
      expect(s.log.some(e=>e.tag==="fleshraker-pinned-claw")).toBe(false);
    }
  });
  test("P1C successful opposed pair queues only a single separate human Fortitude after both packets",()=>{
    const f=fixture({rake:true,targetHuman:true,sourceAi:true});let s=settleTrip(f.s);
    while(pendingLabel(s,gripTag))s=roll(s,gripTag);
    s=advanceToActor(s,f.tId);s=applyAction(s,{type:"end-turn",actorId:f.tId});s=advanceToActor(s,f.aId);
    const target=s.combatants.find(c=>c.id===f.tId)!;target.poisonImmune=false;target.saves.fort=100;
    const hp=target.hp,tag="fleshraker-leaping-pounce:pinned-rake";
    s=applyAction(s,getLegalActions(s).find(a=>a.type==="grapple-damage")!,{nowMs:10000,aiAuto:true});
    s=roll(s,tag,"timeout");
    const packets=s.log.filter(e=>e.tag==="fleshraker-pinned-claw"||e.tag==="fleshraker-pinned-rake");
    expect(packets).toHaveLength(2);expect(s.combatants.find(c=>c.id===f.tId)!.hp).toBe(hp-packets.reduce((n,e)=>n+(e.dealt??0),0));
    const saves=s.interactiveRolls!.pending.filter(r=>r.continuation.kind==="monster-poison-save");
    expect(saves).toHaveLength(1);expect(saves[0]!.actorId).toBe(f.tId);
    s=applyAction(JSON.parse(JSON.stringify(s)),{type:"resolve-roll",actorId:f.tId,rollRequestId:saves[0]!.id},{nowMs:saves[0]!.deadlineAtMs!+1,rollResolutionSource:"timeout"});
    expect(secondaryPoisonDoses(s.combatants.find(c=>c.id===f.tId)!)).toHaveLength(1);
    expect(s.log.filter(e=>e.tag==="fleshraker-pinned-rake")).toHaveLength(1);
    expect(s.interactiveRolls!.pending).toHaveLength(0);
  });
  test("P1C second physical packet that incapacitates victim cannot leave orphan Fortitude",()=>{
    const f=fixture({rake:true,targetHuman:true,sourceAi:true});let s=settleTrip(f.s);
    while(pendingLabel(s,gripTag))s=roll(s,gripTag);
    s=advanceToActor(s,f.tId);s=applyAction(s,{type:"end-turn",actorId:f.tId});s=advanceToActor(s,f.aId);
    const tag="fleshraker-leaping-pounce:pinned-rake";
    const run=(state:CombatState)=>roll(applyAction(state,getLegalActions(state).find(a=>a.type==="grapple-damage")!,{nowMs:10000,aiAuto:true}),tag,"timeout");
    const probe=run(s),packets=probe.log.filter(e=>e.tag==="fleshraker-pinned-claw"||e.tag==="fleshraker-pinned-rake");
    expect(packets).toHaveLength(2);
    const target=s.combatants.find(c=>c.id===f.tId)!;target.poisonImmune=false;target.hp=(packets[0]!.dealt??0)+1;
    const outcome=run(s);
    expect(outcome.log.filter(e=>e.tag==="fleshraker-pinned-claw"||e.tag==="fleshraker-pinned-rake")).toHaveLength(2);
    expect(outcome.combatants.find(c=>c.id===f.tId)!.hp).toBeLessThanOrEqual(0);
    expect(outcome.interactiveRolls!.pending.some(r=>r.continuation.kind==="monster-poison-save")).toBe(false);
  });
  test("P1C authentic escape then ordinary re-pin cannot resurrect the Bote's later damage right",()=>{
    const f=fixture({rake:true}),pinned=roll(settleTrip(f.s),gripTag);
    let s=advanceToActor(pinned,f.tId);s.combatants.find(c=>c.id===f.tId)!.bab=1000;
    const escape=getLegalActions(s).find(a=>a.type==="grapple-escape"&&a.escapeMethod==="grapple")!;
    s=applyAction(s,escape);
    expect(s.holds![0]!.pinned).toBe(false);
    s=applyAction(s,{type:"end-turn",actorId:f.tId});s=advanceToActor(s,f.aId);
    s.combatants.find(c=>c.id===f.tId)!.bab=0;
    s=applyAction(s,getLegalActions(s).find(a=>a.type==="grapple-pin")!,{nowMs:10000});
    const pin=s.interactiveRolls!.pending[0]!;
    s=applyAction(s,{type:"resolve-roll",actorId:pin.actorId,rollRequestId:pin.id},{nowMs:pin.deadlineAtMs!+1,rollResolutionSource:"timeout"});
    expect(s.holds![0]!.pinned).toBe(true);
    s=advanceToActor(s,f.tId);s=applyAction(s,{type:"end-turn",actorId:f.tId});s=advanceToActor(s,f.aId);
    s=applyAction(s,getLegalActions(s).find(a=>a.type==="grapple-damage")!,{nowMs:10000});
    expect(pendingLabel(s,"fleshraker-leaping-pounce:pinned-rake")).toBeUndefined();
  });
  test("P1C requires original pin and later round; legacy host stays on old damage",()=>{
    for(const rake of [false,true]){
      const f=fixture({rake}),pinned=roll(settleTrip(f.s),gripTag);
      let s=advanceToActor(pinned,f.tId);s=applyAction(s,{type:"end-turn",actorId:f.tId});s=advanceToActor(s,f.aId);
      if(rake)s.holds![0]!.pinned=false;
      s=applyAction(s,getLegalActions(s).find(a=>a.type==="grapple-damage")!,{nowMs:10000});
      expect(pendingLabel(s,"fleshraker-leaping-pounce:pinned-rake")).toBeUndefined();
    }
  });
  test("old pilot unchanged; no client field or global constructor marker",()=>{
    const f=fixture({pilot:false});const s=settleTrip(f.s);expect(pendingLabel(s,gripTag)).toBeUndefined();expect(s.fleshrakerPounceGrappleLedger).toBeUndefined();
    expect(detectTamperedCombatActionPayload({type:"charge",actorId:"x",fleshrakerPounceGrappleLedger:{}})).toContain("fleshrakerPounceGrappleLedger");
    const summit=makeSummitBuild(8,0),rec=makeDinoRecord(summit.id);
    expect(startArenaCombat({builds:[summit],companions:[rec],seed:4201,stage:1,autoMonsters:false}).combat.fleshrakerPounceGrapplePractice).toBeUndefined();
  });
});
