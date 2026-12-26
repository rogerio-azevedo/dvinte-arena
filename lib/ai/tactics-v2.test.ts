import { describe, expect, test } from "vitest";
import { getMonster } from "@/lib/data/srd";
import { generateCharacter } from "@/lib/game/generate-character";
import { combatantFromBuild } from "@/lib/game/build-character";
import { applyAction, currentActor, getLegalActions, startCombat } from "@/lib/rules/combat/engine";
import { makeCombatant } from "@/lib/rules/combat/factory";
import { canAct } from "@/lib/rules/conditions";
import { fixedD20CheckProbability, validateCombatHolds } from "@/lib/rules/combat/maneuvers";
import type { AiDifficulty, ArenaMap, AttackProfile, Combatant } from "@/lib/rules/types";
import { createInitialSessionVisionState } from "@/lib/rules/vision";
import { chooseMonsterAction, evaluateMonsterActions, expectedAttackDamage, playMonsterTurns, stepMonsterAction, stepAiAction, resolveAiVisibleEnemyIds } from "./tactics";

const openMap: ArenaMap = { width: 14, height: 12, walls: [] };

const lightDagger: AttackProfile = {
  id: "dagger",
  name: "Adaga",
  kind: "melee",
  damage: "1d4",
  damageType: "piercing",
  critRange: 19,
  critMultiplier: 2,
  rangeIncrement: 0,
  reachFeet: 5,
  attackBonus: 0,
  damageBonus: 0,
  light: true,
};

function makeMonster(id: string, templateId: string, pos: { x: number; y: number }): Combatant {
  const def = getMonster(templateId);
  const m = makeCombatant({
    id,
    name: def.name,
    team: "monsters",
    kind: "monster",
    miniId: def.id,
    templateId: def.id,
    position: pos,
    abilities: def.abilities,
    hp: def.hp,
    bab: def.bab,
    attacks: def.attacks,
    size: def.size,
    armorBonus: def.armorBonus,
    shieldBonus: def.shieldBonus,
    naturalArmor: def.naturalArmor,
    speed: def.speed,
    reachFeet: def.reachFeet,
    intelligence: def.intelligence,
    cr: def.cr,
    damageReduction: def.damageReduction,
    spellResistance: def.spellResistance,
    undead: def.undead,
    construct: def.construct,
    creatureType: def.type,
    naturalSlots: def.naturalSlots,
    abilitiesSpec: def.abilitiesSpec,
    tacticalProfile: def.tacticalProfile,
    grappleBonus: def.grappleBonus,
    tripStabilityBonus: def.tripStabilityBonus,
    incorporeal: def.incorporeal,
    extraStandardPerRound: def.extraStandardPerRound,
  });
  m.saves = { ...def.saves };
  return m;
}

function setMonsterFirst(state: ReturnType<typeof startCombat>, monsterId: string) {
  for (const c of state.combatants) c.flatFooted = false;
  state.initiative = [
    state.initiative.find((i) => i.id === monsterId)!,
    ...state.initiative.filter((i) => i.id !== monsterId),
  ];
  state.turnIndex = 0;
  return state;
}

describe("Tactical AI v2", () => {

  test("petrifying gaze reflects the effective Fortitude and never consumes RNG in evaluation", () => {
    const basilisk = makeMonster("basilisk", "basilisk", { x: 8, y: 5 });
    const hero = makeCombatant({
      id: "hero", name: "Herói", team: "party", position: { x: 5, y: 5 },
      abilities: { str: 12, dex: 12, con: 10, int: 10, wis: 10, cha: 10 },
      hp: 40, bab: 2, attacks: [lightDagger],
    });
    const state = setMonsterFirst(startCombat({ seed: 2, party: [hero], monsters: [basilisk], map: openMap }), basilisk.id);
    const score = () => evaluateMonsterActions(state, { difficulty: "heroic" }).candidates.find(
      (c) => c.action.abilityId === "basilisk-gaze" && c.action.targetId === "hero",
    )!.score;
    const target = state.combatants.find((c) => c.id === "hero")!;
    target.saves.fort = 1;
    const before = JSON.stringify(state);
    const vulnerable = score();
    expect(JSON.stringify(state)).toBe(before);
    target.saves.fort = 20;
    expect(score()).toBeLessThan(vulnerable);
    target.construct = true;
    expect(score()).toBe(0);
  });


  test("IA não varre automaticamente alvos furtivos não percebidos com o Giratório", () => {
    const mk = (id: string, x: number, y: number, team: "party" | "monsters") => makeCombatant({
      id, name: id, team, position: { x, y }, hp: 100, bab: 8,
      abilities: { str: 20, dex: 14, con: 14, int: 13, wis: 10, cha: 10 },
      attacks: [{ ...lightDagger, attackBonus: 30 }], feats: ["whirlwind-attack"],
    });
    const actor = mk("fighter-ai", 5, 5, "monsters");
    const state = setMonsterFirst(startCombat({ seed: 42, party: [mk("seen", 6, 5, "party"), mk("hidden", 4, 5, "party")], monsters: [actor], map: openMap }), actor.id);
    const vision = createInitialSessionVisionState({ enabled: true, mode: "party", ambientLight: "bright" });
    vision.stealthedUnits = { hidden: { hideTotal: 40, spottedByHeroIds: [] } };
    expect(resolveAiVisibleEnemyIds(state, currentActor(state), vision)).toEqual(new Set(["seen"]));
    const next = stepAiAction(state, actor.id, { vision, singleAction: true,
      pcPolicy: { tactic: "balanced", isActionAllowed: action => action.type === "full-attack" && action.style === "whirlwind" } });
    expect(next.log.slice(state.log.length).some(e => e.presentationGroup?.kind === "whirlwind" && e.targetId === "seen")).toBe(true);
    expect(next.log.slice(state.log.length).some(e => e.targetId === "hidden")).toBe(false);
  });

  test("breath planner counts only perceived enemies and accounts for Improved Evasion", () => {
    const dragon = makeMonster("dragon", "red-dragon-young", { x: 8, y: 5 });
    const mk = (id: string, x: number, y: number) => makeCombatant({
      id, name: id, team: "party", position: { x, y },
      abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
      hp: 100, bab: 1, attacks: [lightDagger],
    });
    const h1 = mk("h1", 5, 5);
    const h2 = mk("h2", 4, 4);
    const state = setMonsterFirst(startCombat({ seed: 1, party: [h1, h2], monsters: [dragon], map: openMap }), dragon.id);
    const score = (visibleEnemyIds: ReadonlySet<string>) =>
      evaluateMonsterActions(state, { difficulty: "heroic", visibleEnemyIds }).candidates.find(
        (c) => c.action.abilityId === "red-young-breath" && c.action.targetId === "h1",
      )!.score;
    const onlyH1 = new Set(["h1"]);
    const before = score(onlyH1);
    expect(score(new Set(["h1", "h2"]))).toBeGreaterThan(before);
    const hidden = state.combatants.find((c) => c.id === "h2")!;
    hidden.saves.ref = 50;
    hidden.improvedEvasion = true;
    expect(score(onlyH1)).toBe(before);
    const visible = state.combatants.find((c) => c.id === "h1")!;
    visible.saves.ref = 50;
    visible.improvedEvasion = true;
    expect(score(onlyH1)).toBeLessThan(before);
  });


  test("checks-v3 caster does not waste Sleep on an elf or an over-budget target", () => {
    const caster = makeCombatant({
      id: "caster", name: "Conjurador", team: "monsters", kind: "monster",
      position: { x: 2, y: 5 }, abilities: { str: 8, dex: 10, con: 10, int: 16, wis: 10, cha: 10 },
      hp: 12, bab: 1, intelligence: 16, attacks: [lightDagger],
    });
    caster.spells = [{ id: "sleep", remaining: 1 }];
    caster.casterLevel = 3;
    caster.spellSlots = [{ level: 1, remaining: 1, max: 1 }];
    const target = makeCombatant({
      id: "target", name: "Alvo", team: "party", position: { x: 4, y: 5 },
      abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 8, cha: 10 },
      hp: 12, bab: 1, attacks: [lightDagger], raceId: "elf",
    });
    const state = setMonsterFirst(startCombat({ seed: 1, party: [target], monsters: [caster], map: openMap }), caster.id);
    const enemy = state.combatants.find((c) => c.id === target.id)!;
    const select = () => evaluateMonsterActions(state, { difficulty: "heroic" });
    const sleepCandidate = () => select().candidates.find((c) => c.action.type === "cast" && c.action.spellId === "sleep");
    expect(sleepCandidate()?.score).toBe(0);
    expect(select().chosen.spellId).not.toBe("sleep");
    enemy.raceId = "human";
    enemy.maxHp = 60;
    expect(sleepCandidate()?.score).toBe(0);
    enemy.maxHp = 12;
    enemy.saves.will = 0;
    expect(sleepCandidate()!.score).toBeGreaterThan(0);
    const vulnerableScore = sleepCandidate()!.score;
    enemy.saves.will = 20;
    expect(sleepCandidate()!.score).toBeLessThan(vulnerableScore);
  });

  test("Sleep evaluates visible area and remaining HD budget without reading hidden defenses or rolling", () => {
    const caster = makeCombatant({
      id: "caster", name: "Conjurador", team: "monsters", kind: "monster",
      position: { x: 2, y: 5 }, abilities: { str: 8, dex: 10, con: 10, int: 16, wis: 10, cha: 10 },
      hp: 12, bab: 1, intelligence: 16, attacks: [lightDagger],
    });
    caster.spells = [{ id: "sleep", remaining: 1 }];
    caster.casterLevel = 3;
    caster.spellSlots = [{ level: 1, remaining: 1, max: 1 }];
    const mk = (id: string, x: number, y: number, hp: number) => makeCombatant({
      id, name: id, team: "party", position: { x, y }, hp, bab: 1,
      abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 8, cha: 10 },
      attacks: [lightDagger], raceId: "human",
    });
    const state = setMonsterFirst(startCombat({ seed: 5, party: [
      mk("focus", 5, 5, 12), mk("other", 5, 6, 12),
    ], monsters: [caster], map: openMap }), caster.id);
    const focus = state.combatants.find((c) => c.id === "focus")!;
    const other = state.combatants.find((c) => c.id === "other")!;
    focus.saves.will = -50;
    other.saves.will = -50;
    const score = (ids: string[]) => evaluateMonsterActions(state, { difficulty: "heroic", visibleEnemyIds: new Set(ids) })
      .candidates.find((c) => c.action.spellId === "sleep" && c.action.targetId === "focus")!.score;
    const before = JSON.stringify(state);
    const single = score(["focus"]);
    const budgetLimited = score(["focus", "other"]);
    expect(JSON.stringify(state)).toBe(before);
    expect(budgetLimited).toBeGreaterThan(single);
    expect(budgetLimited).toBeLessThan(single * 1.1); // 3+3 HD cannot both fit in 4
    other.maxHp = 4; // 1+3 HD, both fit.
    expect(score(["focus", "other"])).toBeCloseTo(single * 2);
    expect(score(["focus"])).toBe(single);
    other.spellResistance = 100;
    expect(score(["focus", "other"])).toBe(single);
    expect(score(["focus"])).toBe(single);
    focus.spellResistance = 100;
    expect(score(["focus", "other"])).toBe(0);
  });

  test("Hold Person scores immunity, SR and already-paralyzed targets without mutating state", () => {
    const caster = makeCombatant({
      id: "caster", name: "Conjurador", team: "monsters", kind: "monster",
      position: { x: 2, y: 5 }, abilities: { str: 8, dex: 10, con: 10, int: 16, wis: 10, cha: 10 },
      hp: 12, bab: 1, intelligence: 16, attacks: [lightDagger],
    });
    caster.spells = [{ id: "hold-person", remaining: 1 }];
    caster.casterLevel = 5;
    caster.spellSlots = [{ level: 3, remaining: 1, max: 1 }];
    const target = makeCombatant({
      id: "target", name: "Alvo", team: "party", position: { x: 5, y: 5 }, hp: 60, bab: 1,
      abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 8, cha: 10 },
      attacks: [lightDagger], creatureType: "humanoid",
    });
    const state = setMonsterFirst(startCombat({ seed: 5, party: [target], monsters: [caster], map: openMap }), caster.id);
    const v = state.combatants.find((c) => c.id === target.id)!;
    const score = () => evaluateMonsterActions(state, { difficulty: "heroic" }).candidates
      .find((c) => c.action.spellId === "hold-person")!.score;
    v.saves.will = -5;
    const before = JSON.stringify(state);
    const weak = score();
    expect(weak).toBeGreaterThan(0);
    expect(JSON.stringify(state)).toBe(before);
    v.saves.will = 15;
    expect(score()).toBeLessThan(weak);
    v.saves.will = -5;
    v.spellResistance = 100;
    expect(score()).toBe(0);
    v.spellResistance = 0;
    v.creatureType = "dragon";
    expect(score()).toBe(0);
    v.creatureType = "humanoid";
    v.conditions.push("paralyzed");
    expect(score()).toBe(0);
  });

  test("Frightful Presence accounts for Will, fear immunity and perceived targets", () => {
    const dragon = makeMonster("dragon", "red-dragon-adult", { x: 8, y: 5 });
    const mk = (id: string, x: number, y: number) => makeCombatant({
      id, name: id, team: "party", position: { x, y }, hp: 100, bab: 1,
      abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
      attacks: [lightDagger],
    });
    const state = setMonsterFirst(startCombat({ seed: 100, party: [mk("h1", 3, 5), mk("h2", 3, 6)], monsters: [dragon], map: openMap }), dragon.id);
    const score = (ids: string[]) => evaluateMonsterActions(state, { difficulty: "heroic", visibleEnemyIds: new Set(ids) })
      .candidates.find((c) => c.action.abilityId === "red-adult-frightful-presence")!.score;
    const one = state.combatants.find((c) => c.id === "h1")!;
    const two = state.combatants.find((c) => c.id === "h2")!;
    one.saves.will = two.saves.will = -20;
    const before = JSON.stringify(state);
    const single = score(["h1"]);
    expect(score(["h1", "h2"])).toBeCloseTo(single * 2);
    expect(JSON.stringify(state)).toBe(before);
    two.saves.will = 40;
    expect(score(["h1"])).toBe(single);
    expect(score(["h1", "h2"])).toBeLessThan(single * 1.1);
    one.fearAuraSuppressRadiusFeet = 10;
    expect(score(["h1"])).toBe(0);
    one.fearAuraSuppressRadiusFeet = 0;
    one.conditions.push("shaken");
    expect(score(["h1"])).toBe(0);
    one.conditions = [];
    const candidate = evaluateMonsterActions(state, { difficulty: "heroic", visibleEnemyIds: new Set(["h1"]) })
      .candidates.find((c) => c.action.abilityId === "red-adult-frightful-presence")!;
    const next = applyAction(state, candidate.action);
    const restored = JSON.parse(JSON.stringify(next)) as typeof next;
    expect(restored.log.some((e) => e.type === "save" && e.sourceAbilityId === "red-adult-frightful-presence")).toBe(true);
    expect(restored.combatants.find((c) => c.id === one.id)?.conditions).toContain("shaken");
    expect(getLegalActions(restored).some((a) => a.abilityId === "red-adult-frightful-presence")).toBe(false);
  });

  test("Ghoul paralysis scoring mirrors real Fortitude, elf immunity, freedom of movement and rule version", () => {
    const ghoul = makeMonster("ghoul", "ghoul", { x: 6, y: 5 });
    const target = makeCombatant({ id: "hero", name: "Herói", team: "party", position: { x: 5, y: 5 },
      abilities: { str: 12, dex: 10, con: 10, int: 10, wis: 10, cha: 10 }, hp: 60, bab: 1,
      raceId: "human", attacks: [lightDagger] });
    const state = setMonsterFirst(startCombat({seed:7,party:[target],monsters:[ghoul],map:openMap,rulesVersion:"checks-v3"}),ghoul.id);
    const v=state.combatants.find(c=>c.id==="hero")!;
    const candidate=()=>evaluateMonsterActions(state,{difficulty:"heroic"}).candidates.find(c=>c.action.type==="attack" && c.action.attackId==="bite" && c.action.damageMode!=="nonlethal")!;
    const bonus=()=>candidate().reasons.some(r=>r.includes("ghoul-paralysis"));
    v.saves.fort=-50;
    const before=JSON.stringify(state), weak=candidate().score;
    expect(bonus()).toBe(true);
    expect(JSON.stringify(state)).toBe(before);
    v.saves.fort=50;
    expect(candidate().score).toBeLessThan(weak);
    v.saves.fort=-50;
    v.raceId="elf";
    expect(bonus()).toBe(false);
    const immune=candidate().score;
    v.raceId="human";v.freedomOfMovement=true;
    expect(candidate().score).toBe(immune);
    v.freedomOfMovement=false;v.conditions.push("paralyzed");
    expect(bonus()).toBe(false);
    v.conditions=[];
    state.rulesVersion="tactics-v2";
    expect(bonus()).toBe(false); // runtime only resolves save-effect under checks-v3.
    state.rulesVersion="checks-v3";
    const attacker=state.combatants.find(c=>c.id==="ghoul")!;
    attacker.attacks.find(a=>a.id==="bite")!.attackBonus=100;
    const next=applyAction(state,candidate().action);
    expect(next.log.some(e=>e.type==="save" && e.sourceAbilityId==="ghoul-paralysis")).toBe(true);
  });

  test("Fleshraker actual claws and tail poison depend on Fortitude; bite has no poison credit", () => {
    const dino=makeMonster("dino","fleshraker",{x:6,y:5});
    const hero=makeCombatant({id:"hero",name:"Herói",team:"party",position:{x:5,y:5},
      abilities:{str:12,dex:10,con:10,int:10,wis:10,cha:10},hp:100,bab:1,attacks:[lightDagger]});
    const state=setMonsterFirst(startCombat({seed:9,party:[hero],monsters:[dino],map:openMap}),dino.id);
    const v=state.combatants.find(c=>c.id==="hero")!;
    const candidate=(attackId:string)=>evaluateMonsterActions(state,{difficulty:"heroic"}).candidates.find(c=>c.action.type==="attack"&&c.action.attackId===attackId&&c.action.damageMode!=="nonlethal")!;
    v.saves.fort=-50;
    expect(candidate("claw-left").reasons.some(r=>r.includes("fleshraker-poison"))).toBe(true);
    expect(candidate("tail").reasons.some(r=>r.includes("fleshraker-poison"))).toBe(true);
    expect(candidate("bite").reasons.some(r=>r.includes("fleshraker-poison"))).toBe(false);
    const weak=candidate("claw-left").score;
    v.saves.fort=50;
    expect(candidate("claw-left").score).toBeLessThan(weak);
    v.saves.fort=-50;v.poisonImmune=true;
    const immune=candidate("claw-left").score;
    expect(candidate("claw-left").reasons.some(r=>r.includes("fleshraker-poison"))).toBe(false);
    v.poisonImmune=false;v.immuneToAbilityDamage=true;
    expect(candidate("claw-left").score).toBe(immune);
    v.immuneToAbilityDamage=false;
    state.rulesVersion="legacy-v1";
    expect(candidate("claw-left").reasons.some(r=>r.includes("fleshraker-poison"))).toBe(false);
    state.rulesVersion="checks-v3";
    state.combatants.find(c=>c.id==="dino")!.attacks.find(a=>a.id==="claw-left")!.attackBonus=100;
    const next=applyAction(state,candidate("claw-left").action);
    expect(next.log.some(e=>e.type==="save"&&e.sourceAbilityId==="fleshraker-poison")).toBe(true);
  });

  test("member grab never gains a free-limb bonus from an unperceived enemy", () => {
    const otyugh=makeMonster("otyugh","otyugh",{x:6,y:5});
    const mk=(id:string,x:number)=>makeCombatant({id,name:id,team:"party",position:{x,y:5},
      abilities:{str:10,dex:10,con:10,int:10,wis:10,cha:10},hp:80,bab:1,attacks:[lightDagger]});
    const state=setMonsterFirst(startCombat({seed:9,party:[mk("visible",4),mk("hidden",8)],monsters:[otyugh],map:openMap}),otyugh.id);
    const candidate=(ids:string[])=>evaluateMonsterActions(state,{difficulty:"heroic",visibleEnemyIds:new Set(ids)}).candidates.find(c=>c.action.type==="attack" && c.action.targetId==="visible" && c.action.attackId==="tentacle-left"&&c.action.grabIntent==="member")!;
    const only=candidate(["visible"]);
    expect(only).toBeDefined();
    expect(only.reasons).not.toContain("membroLivre");
    expect(candidate(["visible","hidden"]).reasons).toContain("membroLivre");
    const hidden=state.combatants.find(c=>c.id==="hidden")!;
    hidden.hp=10;hidden.position={x:10,y:9};
    expect(candidate(["visible"]).score).toBe(only.score);
    expect(candidate(["visible"]).reasons).toEqual(only.reasons);
  });

  test("Gelatinous cube Engulf weights both actual Reflex and paralysis Fortitude", () => {
    const cube=makeMonster("cube","gelatinous-cube",{x:6,y:5});
    const hero=makeCombatant({id:"hero",name:"Herói",team:"party",position:{x:5,y:5},
      abilities:{str:10,dex:10,con:10,int:10,wis:10,cha:10},hp:80,bab:1,attacks:[lightDagger]});
    const state=setMonsterFirst(startCombat({seed:705,party:[hero],monsters:[cube],map:openMap}),cube.id);
    const v=state.combatants.find(c=>c.id==="hero")!;
    const score=()=>Math.max(...evaluateMonsterActions(state,{difficulty:"heroic"}).candidates.filter(c=>c.action.abilityId==="cube-engulf").map(c=>c.score));
    v.saves.ref=v.saves.fort=-50;
    const before=JSON.stringify(state), weak=score();
    expect(weak).toBeGreaterThan(30);
    expect(JSON.stringify(state)).toBe(before);
    v.saves.fort=50;
    expect(score()).toBeLessThan(weak);
    v.saves.fort=-50;v.freedomOfMovement=true;
    expect(score()).toBeLessThan(weak);
    v.freedomOfMovement=false;v.saves.ref=50;
    expect(score()).toBeLessThan(weak);
  });

  test("checks de fuga por CD não aplicam 1/20 naturais", () => {
    expect(fixedD20CheckProbability(0,21)).toBe(0);
    expect(fixedD20CheckProbability(20,21)).toBe(1);
    expect(fixedD20CheckProbability(0,13)).toBe(0.4);
  });

  test("IA escolhe Arte da Fuga de Engolfamento, confirma CD e consome uma ação", () => {
    const cube=makeMonster("cube","gelatinous-cube",{x:6,y:5}); cube.team="party";
    const goblin=makeMonster("victim","goblin-1st-level-warrior",{x:5,y:5});
    const state=setMonsterFirst(startCombat({seed:9,party:[cube],monsters:[goblin],map:openMap}),goblin.id);
    const actor=currentActor(state); actor.engulfedById=cube.id; actor.conditions.push("engulfed");
    actor.abilities.str=10; actor.escapeArtist=20;
    const before=JSON.stringify(state);
    const evalResult=evaluateMonsterActions(state,{difficulty:"heroic"});
    expect(JSON.stringify(state)).toBe(before);
    expect(evalResult.chosen).toMatchObject({type:"grapple-escape",escapeMethod:"escape-artist",holdId:"engulf:cube"});
    const choices=evalResult.candidates.filter(c=>c.action.type==="grapple-escape");
    expect(choices.find(c=>c.action.escapeMethod==="strength")?.reasons).toContain("escaparEngolfamento(strength) p=0.40");
    expect(choices.find(c=>c.action.escapeMethod==="escape-artist")?.reasons).toContain("escaparEngolfamento(escape-artist) p=1.00");
    const next=applyAction(state,evalResult.chosen);
    const freed=next.combatants.find(c=>c.id===actor.id)!;
    expect(freed.engulfedById).toBeUndefined();
    expect(freed.conditions).not.toContain("engulfed");
    expect(freed.usedStandard).toBe(true);
    expect(next.log.find(e=>e.type==="grapple-escape")).toMatchObject({dc:13,bonus:20});
    expect(getLegalActions(next,actor.id).some(a=>a.type==="grapple-escape")).toBe(false);
    // A percepção previamente estabelecida continua autorizando os alvos; nenhuma avaliação vaza o inimigo oculto.
    expect(evaluateMonsterActions(state,{visibleEnemyIds:new Set()}).chosen.type).toBe("end-turn");
  });

  test("IA usa CD real do adesivo e das amarras, sem fingir chance impossível", () => {
    const mimic=makeMonster("mimic","mimic",{x:6,y:5}); mimic.team="party";
    const goblin=makeMonster("victim","goblin-1st-level-warrior",{x:5,y:5});
    const state=setMonsterFirst(startCombat({seed:15,party:[mimic],monsters:[goblin],map:openMap}),goblin.id);
    const actor=currentActor(state); actor.abilities.str=10; actor.conditions.push("grappled");
    const captor=state.combatants.find(c=>c.id===mimic.id)!;
    const adhesive=captor.abilitiesSpec!.find(s=>s.effect.kind==="adhesive")!;
    // Fixture sintética altera somente a CD do trait que realmente originou este vínculo.
    adhesive.effect.escapeDc=21;
    state.holds=[{id:"hold",mode:"adhesive",grapplerId:mimic.id,targetId:actor.id,
      sourceAbilityId:adhesive.id,initiatingAttackId:"slam",anchor:actor.position,escapeSquare:{x:4,y:5},roundStarted:1}];
    const candidate=()=>evaluateMonsterActions(state,{difficulty:"heroic"}).candidates.find(c=>c.action.type==="grapple-escape")!;
    expect(candidate().reasons).toContain("escaparAdesivo(strength) p=0.00");
    expect(candidate().score).toBe(3); // tentativa desesperada se não houver alternativa
    adhesive.effect.escapeDc=1;
    expect(candidate().reasons).toContain("escaparAdesivo(strength) p=1.00");
    const executed=applyAction(state,candidate().action);
    expect(executed.holds).toEqual([]);
    expect(executed.log.find(e=>e.type==="grapple-escape")).toMatchObject({dc:1,bonus:0});
    state.holds=[]; actor.conditions=[]; actor.escapeArtist=30;
    actor.restraint={kind:"manacles",itemId:"manacles",label:"Algemas",binderId:mimic.id,
      useRopeDc:31,strengthDc:26,roundApplied:1};
    const ranking=evaluateMonsterActions(state);
    expect(ranking.chosen).toMatchObject({type:"grapple-escape",escapeMethod:"escape-artist"});
    expect(ranking.candidates.find(c=>c.action.escapeMethod==="strength")?.score).toBe(3);
    expect(applyAction(state,ranking.chosen).combatants.find(c=>c.id===actor.id)?.restraint).toBeUndefined();
  });

  test("expectedAttackDamage evaluates the specific attackId rather than hardcoded attacks[0]", () => {
    const otyugh = makeMonster("m-1", "otyugh", { x: 5, y: 5 });
    const tentacle = otyugh.attacks.find((a) => a.id === "tentacle-left")!;
    const bite = otyugh.attacks.find((a) => a.id === "bite")!;
    expect(expectedAttackDamage(otyugh, tentacle)).toBeGreaterThan(expectedAttackDamage(otyugh, bite));

    const jelly = makeMonster("m-2", "ochre-jelly", { x: 6, y: 5 });
    // 2d4 (avg 5) + 1.5*2 (+3) + 1d4 acid (avg 2.5) = 10.5
    expect(expectedAttackDamage(jelly, jelly.attacks[0])).toBeCloseTo(10.5, 1);
  });

  test("Wolf pack values Trip against standing hero over already-prone hero of equal HP", () => {
    const wolf = makeMonster("m-wolf", "wolf", { x: 5, y: 5 });
    const standing = makeCombatant({
      id: "pc-stand",
      name: "Em Pé",
      team: "party",
      position: { x: 4, y: 5 },
      abilities: { str: 12, dex: 12, con: 14, int: 10, wis: 10, cha: 10 },
      hp: 25,
      bab: 1,
      attacks: [lightDagger],
    });
    const prone = makeCombatant({
      id: "pc-prone",
      name: "Caído",
      team: "party",
      position: { x: 6, y: 5 },
      abilities: { str: 12, dex: 12, con: 14, int: 10, wis: 10, cha: 10 },
      hp: 25,
      bab: 1,
      conditions: ["prone"],
      attacks: [lightDagger],
    });
    const state = setMonsterFirst(
      startCombat({ seed: 1, party: [standing, prone], monsters: [wolf], map: openMap }),
      "m-wolf",
    );
    const evaluation = evaluateMonsterActions(state, { difficulty: "heroic" });
    expect(evaluation.chosen.type).toBe("attack");
    expect(evaluation.chosen.targetId).toBe("pc-stand");
  });

  test("Ochre Jelly uses grapple-damage (Constrict) once holding a hero", () => {
    const jelly = makeMonster("m-jelly", "ochre-jelly", { x: 5, y: 5 });
    const hero = makeCombatant({
      id: "pc-1",
      name: "Aldric",
      team: "party",
      position: { x: 5, y: 5 },
      abilities: { str: 12, dex: 12, con: 14, int: 10, wis: 10, cha: 10 },
      hp: 60,
      bab: 1,
      conditions: ["grappled"],
      attacks: [lightDagger],
    });
    const state = setMonsterFirst(
      startCombat({ seed: 2, party: [hero], monsters: [jelly], map: openMap }),
      "m-jelly",
    );
    state.combatants.find((c) => c.id === "m-jelly")!.conditions.push("grappled");
    state.combatants.find((c) => c.id === "pc-1")!.conditions.push("grappled");
    state.holds = [
      {
        id: "hold-1",
        grapplerId: "m-jelly",
        targetId: "pc-1",
        mode: "normal",
        sourceAbilityId: "ochre-jelly-improved-grab",
        memberId: "pseudopod",
        initiatingAttackId: "slam",
        anchor: { x: 5, y: 5 },
        escapeSquare: { x: 4, y: 5 },
        roundStarted: 1,
      },
    ];
    const chosen = chooseMonsterAction(state);
    expect(chosen.type).toBe("grapple-damage");
    expect(chosen.holdId).toBe("hold-1");
  });

  test("a monster held as a victim prioritizes escaping", () => {
    const goblin = makeMonster("m-gob", "goblin-1st-level-warrior", { x: 5, y: 5 });
    const fighter = makeCombatant({
      id: "pc-1",
      name: "Aldric",
      team: "party",
      position: { x: 5, y: 5 },
      abilities: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 },
      hp: 40,
      bab: 3,
      attacks: [lightDagger],
    });
    const state = setMonsterFirst(
      startCombat({ seed: 4, party: [fighter], monsters: [goblin], map: openMap }),
      "m-gob",
    );
    state.combatants.find((c) => c.id === "m-gob")!.conditions.push("grappled");
    state.combatants.find((c) => c.id === "pc-1")!.conditions.push("grappled");
    state.holds = [
      {
        id: "hold-1",
        grapplerId: "pc-1",
        targetId: "m-gob",
        mode: "normal",
        sourceAbilityId: "basic-grapple",
        initiatingAttackId: "unarmed",
        anchor: { x: 5, y: 5 },
        escapeSquare: { x: 4, y: 5 },
        roundStarted: 1,
      },
    ];
    const chosen = chooseMonsterAction(state);
    expect(chosen.type).toBe("grapple-escape");
  });

  test("Otyugh in nightmare/heroic chooses multi-target full-attack when two heroes are in reach, deterministically", () => {
    const otyugh = makeMonster("m-otyugh", "otyugh", { x: 6, y: 5 });
    const heroA = makeCombatant({
      id: "pc-a",
      name: "Aldric",
      team: "party",
      position: { x: 4, y: 5 },
      abilities: { str: 12, dex: 12, con: 14, int: 10, wis: 10, cha: 10 },
      hp: 40,
      bab: 1,
      attacks: [lightDagger],
    });
    const heroB = makeCombatant({
      id: "pc-b",
      name: "Lyra",
      team: "party",
      position: { x: 8, y: 5 },
      abilities: { str: 10, dex: 14, con: 12, int: 14, wis: 10, cha: 10 },
      hp: 30,
      bab: 1,
      casterLevel: 3,
      attacks: [lightDagger],
    });
    const state = setMonsterFirst(
      startCombat({ seed: 9, party: [heroA, heroB], monsters: [otyugh], map: openMap }),
      "m-otyugh",
    );
    const first = chooseMonsterAction(state, { difficulty: "nightmare" });
    const second = chooseMonsterAction(state, { difficulty: "nightmare" });
    expect(first).toEqual(second);
    expect(first.type).toBe("full-attack");
    expect(first.sequence && first.sequence.length >= 2).toBe(true);
    const uniqueTargets = new Set(first.sequence!.map((s) => s.targetId));
    expect(uniqueTargets.size).toBe(2);
  });

  test("combinatorial fairness & stability: 4 difficulties × levels 1/3/10/20 × party 1/2/4/6 run cleanly without soft locks or illegal actions", () => {
    const difficulties: AiDifficulty[] = ["explorer", "adventurer", "heroic", "nightmare"];
    const levels = [1, 3, 10, 20];
    const sizes = [1, 2, 4, 6];
    const classes = ["fighter", "rogue", "cleric", "wizard", "ranger", "paladin"] as const;
    const templates = ["wolf", "ochre-jelly", "otyugh", "mimic"] as const;

    let scenariosRun = 0;
    for (const [dIdx, difficulty] of difficulties.entries()) {
      for (const [lIdx, level] of levels.entries()) {
        for (const partySize of sizes) {
          const party = Array.from({ length: partySize }, (_, i) => {
            const build = generateCharacter({
              level,
              classId: classes[i % classes.length]!,
              seed: 100 + dIdx * 31 + lIdx * 17 + i * 7,
            });
            return combatantFromBuild(build, { x: 2 + Math.floor(i / 3), y: 2 + (i % 3) * 2 });
          });
          const template = templates[(dIdx + lIdx + partySize) % templates.length]!;
          const monsters = [makeMonster("m-1", template, { x: 7, y: 4 })];
          if (partySize >= 4 && template === "wolf") {
            monsters.push(makeMonster("m-2", "wolf", { x: 7, y: 6 }));
          }
          let state = startCombat({
            seed: 500 + scenariosRun,
            party,
            monsters,
            map: openMap,
            rulesVersion: "tactics-v2",
            aiDifficulty: difficulty,
          });

          // Simulate up to 24 steps (multiple rounds) verifying strict legality and hold invariants
          let steps = 0;
          while (state.status === "active" && steps < 24) {
            steps += 1;
            expect(validateCombatHolds(state)).toEqual([]);
            if (state.pendingAoo) {
              state = applyAction(
                state,
                { type: "decline-aoo", actorId: state.pendingAoo.reactorId },
                { aooMode: "prompt" },
              );
              continue;
            }
            const actor = currentActor(state);
            if (actor.team === "monsters" && canAct(actor)) {
              const beforeLen = state.actionLog.length;
              state = stepMonsterAction(state, { aooMode: "prompt", difficulty });
              expect(state.actionLog.length).toBeGreaterThanOrEqual(beforeLen);
            } else {
              const legal = getLegalActions(state, actor.id);
              expect(legal.length).toBeGreaterThan(0);
              const pick =
                legal.find((a) => a.type === "grapple-escape") ??
                legal.find((a) => a.type === "stand-up") ??
                legal.find((a) => a.type === "full-attack") ??
                legal.find((a) => a.type === "attack" || a.type === "charge") ??
                legal.find((a) => a.type === "move") ??
                legal.find((a) => a.type === "end-turn")!;
              state = applyAction(state, pick, { aooMode: "prompt" });
            }
          }
          expect(validateCombatHolds(state)).toEqual([]);
          scenariosRun += 1;
        }
      }
    }
    expect(scenariosRun).toBe(64);
  });

  test("playMonsterTurns terminates cleanly on multi-action Choker without infinite loops", () => {
    const choker = makeMonster("m-choker", "choker", { x: 5, y: 5 });
    const hero = makeCombatant({
      id: "pc-1",
      name: "Aldric",
      team: "party",
      position: { x: 4, y: 5 },
      abilities: { str: 14, dex: 12, con: 14, int: 10, wis: 10, cha: 10 },
      hp: 60,
      bab: 2,
      attacks: [lightDagger],
    });
    const state = setMonsterFirst(
      startCombat({ seed: 13, party: [hero], monsters: [choker], map: openMap }),
      "m-choker",
    );
    const after = playMonsterTurns(state, 40, { aooMode: "auto" });
    expect(after.status === "active" ? currentActor(after).id : "done").not.toBe("m-choker");
    expect(validateCombatHolds(after)).toEqual([]);
  });
});
