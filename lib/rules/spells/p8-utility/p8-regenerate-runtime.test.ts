import {expect,test} from "vitest";
import {combatantFromBuild} from "@/lib/game/build-character";
import {applyAction,getLegalActions,startCombat} from "../../combat/engine";
import {makeCombatant} from "../../combat/factory";
import type {CharacterBuild,CombatState,Combatant} from "../../types";
import {applyCombatantAbilityDamage} from "../../ability-damage";
import {getSpell} from "../catalog";
import {getHonestCatalogSupportForSpell,isSpellRuntimeExecutable} from "../runtime-contract";
const HERO_SCORES = { str: 16, dex: 14, con: 14, int: 16, wis: 22, cha: 18 };
const OPEN_MAP = { width: 24, height: 24, walls: [] as string[] };

function makeCasterBuild(opts: {
  id: string;
  classId: "cleric" | "druid" | "wizard" | "bard" | "paladin";
  level?: number;
  domains?: string[];
  preparedSpells?: Record<string, string[]>;
  domainPreparedSpells?: Record<string, string>;
  feats?: string[];
  divineMetamagicFeatId?: string;
}): CharacterBuild {
  const level = opts.level ?? 18;
  return {
    id: opts.id,
    name: `Sintético ${opts.id}`,
    raceId: "human",
    classId: opts.classId,
    level,
    alignment: "LB",
    deityId: opts.classId === "cleric" ? "pelor" : undefined,
    domains: opts.domains ?? (opts.classId === "cleric" ? ["domain:healing", "domain:protection"] : undefined),
    baseScores: HERO_SCORES,
    levelScores: { wis: 0 },
    skillRanks: { concentration: level + 3 },
    feats: opts.feats ?? ["toughness", "extend-spell", "persistent-spell", "divine-metamagic"],
    divineMetamagicFeatId: opts.divineMetamagicFeatId ?? "extend-spell",
    weaponId: "mace",
    armorId: null,
    shieldId: null,
    spells: [],
    xp: 153000,
    goldCp: 0,
    grimoire: {
      preparedSpells: opts.preparedSpells ?? {},
      domainPreparedSpells: opts.domainPreparedSpells ?? {},
      revision: 1,
    },
  };
}

function makeAlly(id: string, name: string, pos: { x: number; y: number }, extra?: Partial<Combatant>): Combatant {
  const c = makeCombatant({
    id,
    name,
    team: "party",
    position: pos,
    abilities: HERO_SCORES,
    hp: 120,
    bab: 10,
    attacks: [
      {
        id: "longsword",
        name: "Espada Longa",
        kind: "melee",
        damage: "1d8",
        damageType: "slashing",
        critRange: 19,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: 1,
        damageBonus: 1,
      },
    ],
  });
  Object.assign(c, extra);
  return c;
}

function makeEnemy(id: string, name: string, pos: { x: number; y: number }, extra?: Partial<Combatant>): Combatant {
  const c = makeCombatant({
    id,
    name,
    team: "monsters",
    position: pos,
    abilities: { str: 14, dex: 12, con: 14, int: 10, wis: 10, cha: 10 },
    hp: 100,
    bab: 8,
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
        attackBonus: 2,
        damageBonus: 2,
      },
    ],
  });
  Object.assign(c, extra);
  return c;
}

function forceTurn(state: CombatState, actorId: string): CombatState {
  const idx = state.initiative.findIndex((entry) => entry.id === actorId);
  if (idx < 0) throw new Error(`Actor ${actorId} not in initiative`);
  return { ...state, turnIndex: idx };
}

function advanceUntilActorTurn(state: CombatState, actorId: string): CombatState {
  let next = state;
  for (let i = 0; i < next.initiative.length * 2 + 4; i += 1) {
    const cur = next.initiative[next.turnIndex]!.id;
    next = applyAction(next, { type: "end-turn", actorId: cur });
    if (next.status !== "active") break;
    if (next.initiative[next.turnIndex]!.id === actorId) return next;
  }
  return next;
}


test("Regenerate exact C7 slot, three full rounds, recovery only at completion",()=>{
 const c=combatantFromBuild(makeCasterBuild({id:"cleric",classId:"cleric",level:18,preparedSpells:{"cleric:7":["regenerate","regenerate"]}}),{x:4,y:4});
 const a=makeAlly("ally","Aliado",{x:5,y:4},{hp:30,nonlethalDamage:90,conditions:["fatigued","exhausted","shaken"]});
 applyCombatantAbilityDamage(a,"str",4);
 a.activeEffects=[{id:"poison-test",effectSpecId:"poison:test",appliedRound:1,durationRounds:20,remainingRounds:20,conditions:["fatigued","shaken"],label:"Veneno sintético"}];
 const u=makeAlly("undead","Undead",{x:4,y:5},{undead:true});
 let st=forceTurn(startCombat({seed:303,party:[c,a,u],monsters:[makeEnemy("enemy","Enemy",{x:20,y:20})],map:OPEN_MAP}),c.id);
 const get=(id:string)=>st.combatants.find(x=>x.id===id)!;
 const slots=get(c.id).preparedEntries!.filter(x=>x.spellId==="regenerate");
 expect(slots).toHaveLength(2);
 expect(getSpell("regenerate").levelsByList).toEqual({cleric:7,druid:9,"domain:healing":7});
 expect(isSpellRuntimeExecutable("regenerate")).toBe(true);
 expect(getHonestCatalogSupportForSpell("regenerate")).toBe("reference");
 expect(getLegalActions(st,c.id).some(x=>x.spellId==="regenerate"&&x.targetId===u.id)).toBe(false);
 st=applyAction(st,{type:"cast",actorId:c.id,spellId:"regenerate",targetId:a.id,preparedEntryId:slots[1].entryId});
 expect(get(c.id).pendingSpellCast?.roundsCompleted).toBe(1);
 expect(get(c.id).preparedEntries!.filter(x=>x.spent).map(x=>x.entryId)).toEqual([slots[1].entryId]);
 for(let round=2;round<=3;round++){
   st=advanceUntilActorTurn(st,c.id);
   expect(get(a.id).hp).toBe(30);
   st=applyAction(st,getLegalActions(st,c.id).find(x=>x.type==="cast"&&x.continueCast)!);
   expect(get(c.id).pendingSpellCast?.roundsCompleted).toBe(round);
 }
 st=advanceUntilActorTurn(st,c.id);
 expect(get(c.id).pendingSpellCast).toBeUndefined();
 expect(get(c.id).preparedEntries!.filter(x=>x.spent).map(x=>x.entryId)).toEqual([slots[1].entryId]);
 expect(get(a.id).hp).toBeGreaterThanOrEqual(52);
 expect(get(a.id).hp).toBeLessThanOrEqual(80);
 expect(get(a.id).nonlethalDamage).toBe(0);
 expect(get(a.id).conditions).not.toContain("fatigued");
 expect(get(a.id).conditions).not.toContain("exhausted");
 expect(get(a.id).conditions).toContain("shaken");
 expect(get(a.id).abilityDamage?.str).toBe(4);
 expect(get(a.id).activeEffects?.find(e=>e.id==="poison-test")?.conditions).toEqual(["shaken"]);
 expect(get(u.id).hp).toBe(120);
 expect(st.log.filter(e=>e.type==="heal"&&e.targetId===a.id)).toHaveLength(1);
});

test.each([1,100])("resolved SR %i is manual once at round-four completion", (sr)=>{
 const c=combatantFromBuild(makeCasterBuild({id:"cleric",classId:"cleric",level:18,preparedSpells:{"cleric:7":["regenerate","regenerate"]}}),{x:4,y:4});
 c.ownerId="owner";
 const a=makeAlly("ally","Aliado",{x:5,y:4},{hp:30,spellResistance:sr});
 let st=startCombat({seed:303,party:[c,a],monsters:[makeEnemy("enemy","Enemy",{x:20,y:20})],map:OPEN_MAP,interactiveRolls:{enabled:true,nowMs:10000,defaultTimeoutMs:10000}});
 while(st.interactiveRolls?.phase==="initiative"){
   const req=st.interactiveRolls.pending.find(r=>r.status==="pending")!;
   st=applyAction(st,{type:"resolve-roll",actorId:req.actorId,rollRequestId:req.id},{rollResolutionSource:"manual",nowMs:10000});
 }
 st=forceTurn(st,c.id);
 const get=(id:string)=>st.combatants.find(x=>x.id===id)!;
 const slot=get(c.id).preparedEntries!.find(x=>x.spellId==="regenerate")!;
 st=applyAction(st,{type:"cast",actorId:c.id,spellId:"regenerate",targetId:a.id,preparedEntryId:slot.entryId},{nowMs:11000});
 for(let round=2;round<=3;round++){
   st=advanceUntilActorTurn(st,c.id);
   expect(st.interactiveRolls?.pending.filter(x=>x.kind==="spell-resistance")).toHaveLength(0);
   st=applyAction(st,getLegalActions(st,c.id).find(x=>x.type==="cast"&&x.continueCast)!);
 }
 st=advanceUntilActorTurn(st,c.id);
 expect(get(a.id).hp).toBe(30);
 const req=st.interactiveRolls!.pending.find(r=>r.kind==="spell-resistance");
 expect(req).toBeDefined();
 expect(st.log.filter(e=>e.type==="spell-resistance")).toHaveLength(0);
 st=applyAction(st,{type:"resolve-roll",actorId:c.id,rollRequestId:req!.id},{rollResolutionSource:"manual",rollResolvedByUserId:"owner"});
 expect(st.log.filter(e=>e.type==="spell-resistance")).toHaveLength(1);
 expect(get(c.id).preparedEntries!.filter(x=>x.spent).map(x=>x.entryId)).toEqual([slot.entryId]);
 if(sr===1)expect(get(a.id).hp).toBeGreaterThan(30);
 else expect(get(a.id).hp).toBe(30);
});

test.each(["cleric", "druid"] as const)("Regeneração %s preserva círculo/fonte e rejeita alvo ilegal antes de gastar",classId=>{
 const c=combatantFromBuild(makeCasterBuild({id:"caster",classId,level:18,
   preparedSpells:{[classId==="cleric"?"cleric:7":"druid:9"]:["regenerate"]},
   ...(classId==="cleric"?{domainPreparedSpells:{"cleric:7":"regenerate"}}:{})}),{x:4,y:4});
 const a=makeAlly("ally","Aliado",{x:5,y:4},{hp:30});
 const u=makeAlly("construct","Construto",{x:4,y:5},{construct:true});
 const remote=makeAlly("remote","Longe",{x:20,y:20},{hp:30});
 const f=makeEnemy("enemy","Inimigo",{x:3,y:4});
 let st=forceTurn(startCombat({seed:303,party:[c,a,u,remote],monsters:[f],map:OPEN_MAP}),c.id);
 const entries=st.combatants.find(x=>x.id===c.id)!.preparedEntries!.filter(x=>x.spellId==="regenerate");
 const slot=entries.find(x=>classId==="cleric"?x.domainRestricted:!x.domainRestricted)!;
 expect(entries.some(x=>!x.domainRestricted)).toBe(true);
 expect(Boolean(slot.domainRestricted)).toBe(classId==="cleric");
 expect(slot.circle).toBe(classId==="cleric"?7:9);
 expect(slot.progressionId).toBe(classId);
 for(const target of [u,f,remote]){
   expect(()=>applyAction(st,{type:"cast",actorId:c.id,spellId:"regenerate",targetId:target.id,preparedEntryId:slot.entryId})).toThrow();
   expect(st.combatants.find(x=>x.id===c.id)!.preparedEntries!.some(x=>x.spent)).toBe(false);
 }
 st=applyAction(st,{type:"cast",actorId:c.id,spellId:"regenerate",targetId:a.id,preparedEntryId:slot.entryId});
 for(let round=2;round<=3;round++){
   st=advanceUntilActorTurn(st,c.id);
   st=applyAction(st,getLegalActions(st,c.id).find(x=>x.type==="cast"&&x.continueCast)!);
 }
 // Move the target after the third round before completion. It is no
 // longer within touch range, so the spent slot stays spent and no cure.
 st.combatants.find(x=>x.id===a.id)!.position={x:18,y:18};
 st=advanceUntilActorTurn(st,c.id);
 expect(st.combatants.find(x=>x.id===a.id)!.hp).toBe(30);
 expect(st.combatants.find(x=>x.id===c.id)!.preparedEntries!.filter(x=>x.spent).map(x=>x.entryId)).toEqual([slot.entryId]);
});
