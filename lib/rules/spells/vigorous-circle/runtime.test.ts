import {expect,test} from "vitest";
import {combatantFromBuild} from "@/lib/game/build-character";
import {applyAction,getLegalActions,startCombat} from "../../combat/engine";
import {makeCombatant} from "../../combat/factory";
import type {CharacterBuild,CombatState,Combatant} from "../../types";
import {activeEffectFastHealing} from "../../combat/monster-specials";
import {validateDurationMetamagic,metamagicDuration,validateSceneBuffEntry} from "../metamagic";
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



test.each(["cleric","druid"] as const)("C6 %s, exact selected allies, no immediate healing, no automatic third target",classId=>{
 const caster=combatantFromBuild(makeCasterBuild({id:"vc",classId,level:13,preparedSpells:{[classId+":6"]:["vigorous-circle","vigorous-circle"]}}),{x:4,y:4});
 const a=makeAlly("a","Aliado",{x:5,y:4},{hp:30}), b=makeAlly("b","Moribundo",{x:4,y:5},{hp:-6,conditions:["dying","unconscious"]});
 const c=makeAlly("c","Não escolhido",{x:3,y:4},{hp:35});
 a.activeEffects=[{id:"lesser",effectSpecId:"spell:vigor-mass-lesser",appliedRound:1,durationRounds:25,remainingRounds:25,conditions:[],fastHealing:1,label:"Menor"}];
 const d=makeAlly("dead","Morto",{x:5,y:5},{hp:-10,conditions:["dead"]});
 let st=forceTurn(startCombat({seed:303,party:[caster,a,b,c,d],monsters:[makeEnemy("enemy","Enemy",{x:20,y:20})],map:OPEN_MAP}),caster.id);
 const get=(id:string)=>st.combatants.find(x=>x.id===id)!;
 const entries=get(caster.id).preparedEntries!.filter(e=>e.spellId==="vigorous-circle");
 expect(entries).toHaveLength(2);
 expect(entries[0]).toMatchObject({circle:6,progressionId:classId,executable:true});
 expect(getSpell("vigorous-circle").levelsByList).toEqual({cleric:6,druid:6});
 expect(getHonestCatalogSupportForSpell("vigorous-circle")).toBe("reference");
 expect(isSpellRuntimeExecutable("vigorous-circle")).toBe(true);
 expect(validateSceneBuffEntry(get(caster.id),entries[0])).not.toBeNull();
 expect(getLegalActions(st,caster.id).some(x=>x.spellId==="vigorous-circle"&&x.targetId===d.id)).toBe(false);
 expect(()=>applyAction(st,{type:"cast",actorId:caster.id,spellId:"vigorous-circle",targetId:a.id,targetIds:[a.id,d.id],preparedEntryId:entries[0].entryId})).toThrow();
 expect(get(caster.id).preparedEntries!.some(e=>e.spent)).toBe(false);
 st=applyAction(st,{type:"cast",actorId:caster.id,spellId:"vigorous-circle",targetId:a.id,targetIds:[a.id,b.id],preparedEntryId:entries[1].entryId});
 expect(get(caster.id).preparedEntries!.filter(e=>e.spent).map(e=>e.entryId)).toEqual([entries[1].entryId]);
 for(const x of [a,b])expect(get(x.id).activeEffects!.find(e=>e.effectSpecId==="spell:vigorous-circle")).toMatchObject({fastHealing:3,durationRounds:23,casterLevel:13});
 expect(get(a.id).hp).toBe(30);
 expect(get(b.id).hp).toBe(-6);
 expect(get(c.id).activeEffects?.some(e=>e.effectSpecId==="spell:vigorous-circle")).toBeFalsy();
 expect(activeEffectFastHealing(get(a.id))).toBe(3);
 expect(activeEffectFastHealing(get(a.id),true)).toBe(0);
 st=advanceUntilActorTurn(st,caster.id);
 expect(get(a.id).hp).toBe(33);
 expect(get(b.id).hp).toBe(-3);
 expect(get(b.id).conditions).not.toContain("dying");
 expect(get(b.id).conditions).toContain("stable");
 expect(get(c.id).hp).toBe(35);
});
test("fixed-range duration metamagic, correct caps, no C12 conventional preparation implied",()=>{
 const feats=["extend-spell","persistent-spell"];
 expect(validateDurationMetamagic(feats,"vigorous-circle","extend-spell")).toBeNull();
 expect(validateDurationMetamagic(feats,"vigorous-circle","persistent-spell")).toBeNull();
 expect(metamagicDuration(40,"rounds",{featId:"extend-spell",paidWithDmm:false})).toMatchObject({durationRounds:80});
 expect(metamagicDuration(40,"rounds",{featId:"persistent-spell",paidWithDmm:true})).toMatchObject({durationRounds:14400});
});

test("P3 RM per selected ally, no pre-RNG or duplicated preparation, no automatic recipient",()=>{
 const caster=combatantFromBuild(makeCasterBuild({id:"vc",classId:"cleric",level:13,preparedSpells:{"cleric:6":["vigorous-circle","vigorous-circle"]}}),{x:4,y:4});
 caster.ownerId="synthetic-owner";
 const a=makeAlly("a","Admite",{x:5,y:4},{hp:30,spellResistance:1});
 const b=makeAlly("b","Resiste",{x:4,y:5},{hp:30,spellResistance:100});
 const c=makeAlly("c","Não escolhido",{x:3,y:4},{hp:30});
 let st=startCombat({seed:303,party:[caster,a,b,c],monsters:[makeEnemy("enemy","Enemy",{x:20,y:20})],map:OPEN_MAP,interactiveRolls:{enabled:true,nowMs:10000,defaultTimeoutMs:10000}});
 while(st.interactiveRolls?.phase==="initiative"){
   const req=st.interactiveRolls.pending.find(r=>r.status==="pending")!;
   st=applyAction(st,{type:"resolve-roll",actorId:req.actorId,rollRequestId:req.id},{rollResolutionSource:"manual",nowMs:10000});
 }
 st=forceTurn(st,caster.id);
 const get=(id:string)=>st.combatants.find(x=>x.id===id)!;
 const slot=get(caster.id).preparedEntries!.find(x=>x.spellId==="vigorous-circle")!;
 st=applyAction(st,{type:"cast",actorId:caster.id,spellId:"vigorous-circle",targetId:a.id,targetIds:[a.id,b.id],preparedEntryId:slot.entryId},{nowMs:11000});
 expect(st.log.filter(e=>e.type==="spell-resistance")).toHaveLength(0);
 expect(st.interactiveRolls!.pending.filter(e=>e.kind==="spell-resistance")).toHaveLength(2);
 expect(get(a.id).activeEffects?.some(e=>e.effectSpecId==="spell:vigorous-circle")).toBeFalsy();
 for(let i=0;i<2;i++){
   const req=st.interactiveRolls!.pending.find(r=>r.kind==="spell-resistance")!;
   st=applyAction(st,{type:"resolve-roll",actorId:caster.id,rollRequestId:req.id},{rollResolutionSource:"manual",rollResolvedByUserId:"synthetic-owner",nowMs:12000});
 }
 expect(st.log.filter(e=>e.type==="spell-resistance")).toHaveLength(2);
 expect(get(caster.id).preparedEntries!.filter(x=>x.spent).map(x=>x.entryId)).toEqual([slot.entryId]);
 expect(get(a.id).activeEffects?.some(e=>e.effectSpecId==="spell:vigorous-circle")).toBe(true);
 expect(get(b.id).activeEffects?.some(e=>e.effectSpecId==="spell:vigorous-circle")).toBeFalsy();
 expect(get(c.id).activeEffects?.some(e=>e.effectSpecId==="spell:vigorous-circle")).toBeFalsy();
});

test("runtime rejects pairs beyond 30 ft even when each is within fixed 20 ft; one selected target remains legal",()=>{
 const caster=combatantFromBuild(makeCasterBuild({id:"vc",classId:"cleric",level:13,preparedSpells:{"cleric:6":["vigorous-circle","vigorous-circle"]}}),{x:5,y:5});
 const a=makeAlly("a","Oeste",{x:1,y:5},{hp:30}),b=makeAlly("b","Leste",{x:9,y:5},{hp:30});
 let st=forceTurn(startCombat({seed:303,party:[caster,a,b],monsters:[makeEnemy("enemy","Enemy",{x:20,y:20})],map:OPEN_MAP}),caster.id);
 const get=(id:string)=>st.combatants.find(x=>x.id===id)!;
 const slot=get(caster.id).preparedEntries!.find(x=>x.spellId==="vigorous-circle")!;
 for(const targetIds of [[a.id,b.id],[a.id,a.id],[]]){
   expect(()=>applyAction(st,{type:"cast",actorId:caster.id,spellId:"vigorous-circle",targetId:a.id,targetIds,preparedEntryId:slot.entryId})).toThrow();
   expect(get(caster.id).preparedEntries!.some(x=>x.spent)).toBe(false);
 }
 st=applyAction(st,{type:"cast",actorId:caster.id,spellId:"vigorous-circle",targetId:a.id,preparedEntryId:slot.entryId});
 expect(get(a.id).activeEffects?.some(e=>e.effectSpecId==="spell:vigorous-circle")).toBe(true);
 expect(get(b.id).activeEffects?.some(e=>e.effectSpecId==="spell:vigorous-circle")).toBeFalsy();
});

test.each(["cleric","druid"] as const)("Vigor Menor %s: exact C1 to one dying ally, healing on their turn only, capped and no stack",classId=>{
 const caster=combatantFromBuild(makeCasterBuild({id:"vl",classId,level:13,preparedSpells:{[classId+":1"]:["vigor-lesser","vigor-lesser"]}}),{x:4,y:4});
 const a=makeAlly("a","Moribundo",{x:5,y:4},{hp:-6,conditions:["dying","unconscious"]});
 const b=makeAlly("b","Outro",{x:4,y:5},{hp:30});
 const undead=makeAlly("undead","Undead",{x:3,y:4},{hp:20,undead:true});
 const distant=makeAlly("distant","Distante",{x:8,y:4},{hp:20});
 let st=forceTurn(startCombat({seed:303,party:[caster,a,b,undead,distant],monsters:[makeEnemy("enemy","Enemy",{x:20,y:20})],map:OPEN_MAP}),caster.id);
 const get=(id:string)=>st.combatants.find(x=>x.id===id)!;
 const slots=get(caster.id).preparedEntries!.filter(e=>e.spellId==="vigor-lesser");
 expect(slots).toHaveLength(2);expect(slots[0]).toMatchObject({circle:1,progressionId:classId,executable:true});
 expect(getHonestCatalogSupportForSpell("vigor-lesser")).toBe("reference");
 expect(isSpellRuntimeExecutable("vigor-lesser")).toBe(true);
 expect(validateSceneBuffEntry(get(caster.id),slots[0])).not.toBeNull();
 const legal=getLegalActions(st,caster.id).filter(x=>x.spellId==="vigor-lesser");
 expect(legal.some(x=>x.targetId===a.id)).toBe(true);
 expect(legal.some(x=>x.targetId===undead.id||x.targetId===distant.id)).toBe(false);
 expect(()=>applyAction(st,{type:"cast",actorId:caster.id,spellId:"vigor-lesser",targetId:undead.id,preparedEntryId:slots[0].entryId})).toThrow();
 expect(get(caster.id).preparedEntries!.some(e=>e.spent)).toBe(false);
 st=applyAction(st,{type:"cast",actorId:caster.id,spellId:"vigor-lesser",targetId:a.id,preparedEntryId:slots[1].entryId});
 expect(get(caster.id).preparedEntries!.filter(e=>e.spent).map(e=>e.entryId)).toEqual([slots[1].entryId]);
 expect(get(a.id).activeEffects!.find(e=>e.effectSpecId==="spell:vigor-lesser")).toMatchObject({fastHealing:1,durationRounds:15,remainingRounds:15,casterLevel:13,sourceActorId:caster.id,dispellable:true});
 expect(get(a.id).hp).toBe(-6);expect(get(b.id).activeEffects?.some(e=>e.effectSpecId==="spell:vigor-lesser")).toBeFalsy();
 expect(activeEffectFastHealing(get(a.id),true)).toBe(0);
 st=advanceUntilActorTurn(st,caster.id);
 expect(get(a.id).hp).toBe(-5);expect(get(a.id).conditions).not.toContain("dying");expect(get(a.id).conditions).toContain("stable");
 expect(get(b.id).hp).toBe(30);
 get(a.id).activeEffects!.push({id:"strong",effectSpecId:"spell:vigorous-circle",appliedRound:st.round,remainingRounds:1,conditions:[],fastHealing:3});
 expect(activeEffectFastHealing(get(a.id))).toBe(3);
 for(let i=0;i<15;i++) st=advanceUntilActorTurn(st,caster.id);
 expect(get(a.id).activeEffects?.some(e=>e.effectSpecId==="spell:vigor-lesser")).toBeFalsy();
 const expiredHp=get(a.id).hp;
 st=advanceUntilActorTurn(st,caster.id);expect(get(a.id).hp).toBe(expiredHp);
});

test("Vigor Menor C1 duration before cap, Extend allowed but Persistent touch blocked; exact P3 RM fail",()=>{
 const caster=combatantFromBuild(makeCasterBuild({id:"vl",classId:"cleric",level:3,preparedSpells:{"cleric:1":["vigor-lesser","vigor-lesser"]}}),{x:4,y:4});
 caster.ownerId="synthetic-owner";
 const a=makeAlly("a","Resiste",{x:5,y:4},{hp:30,spellResistance:100});
 let st=startCombat({seed:303,party:[caster,a],monsters:[makeEnemy("enemy","Enemy",{x:20,y:20})],map:OPEN_MAP,interactiveRolls:{enabled:true,nowMs:10000,defaultTimeoutMs:10000}});
 while(st.interactiveRolls?.phase==="initiative"){
   const req=st.interactiveRolls.pending.find(r=>r.status==="pending")!;
   st=applyAction(st,{type:"resolve-roll",actorId:req.actorId,rollRequestId:req.id},{rollResolutionSource:"manual",nowMs:10000});
 }
 st=forceTurn(st,caster.id);
 const get=(id:string)=>st.combatants.find(x=>x.id===id)!;
 const slots=get(caster.id).preparedEntries!.filter(x=>x.spellId==="vigor-lesser");
 st=applyAction(st,{type:"cast",actorId:caster.id,spellId:"vigor-lesser",targetId:a.id,preparedEntryId:slots[0].entryId},{nowMs:11000});
 expect(st.log.filter(e=>e.type==="spell-resistance")).toHaveLength(0);
 const req=st.interactiveRolls!.pending.find(r=>r.kind==="spell-resistance")!;
 expect(req).toBeTruthy();
 st=applyAction(st,{type:"resolve-roll",actorId:caster.id,rollRequestId:req.id},{rollResolutionSource:"manual",rollResolvedByUserId:"synthetic-owner",nowMs:12000});
 expect(st.log.filter(e=>e.type==="spell-resistance")).toHaveLength(1);
 expect(get(caster.id).preparedEntries!.filter(x=>x.spent).map(x=>x.entryId)).toEqual([slots[0].entryId]);
 expect(get(a.id).activeEffects?.some(e=>e.effectSpecId==="spell:vigor-lesser")).toBeFalsy();
 const feats=["extend-spell","persistent-spell"];
 expect(validateDurationMetamagic(feats,"vigor-lesser","extend-spell")).toBeNull();
 expect(validateDurationMetamagic(feats,"vigor-lesser","persistent-spell")).not.toBeNull();
 const other=combatantFromBuild(makeCasterBuild({id:"vl3",classId:"cleric",level:3,preparedSpells:{"cleric:1":["vigor-lesser"]}}),{x:4,y:4});
 let local=forceTurn(startCombat({seed:303,party:[other],monsters:[makeEnemy("enemy","Enemy",{x:20,y:20})],map:OPEN_MAP}),other.id);
 const entry=local.combatants.find(x=>x.id===other.id)!.preparedEntries!.find(x=>x.spellId==="vigor-lesser")!;
 local=applyAction(local,{type:"cast",actorId:other.id,spellId:"vigor-lesser",targetId:other.id,preparedEntryId:entry.entryId});
 expect(local.combatants.find(x=>x.id===other.id)!.activeEffects!.find(e=>e.effectSpecId==="spell:vigor-lesser")?.durationRounds).toBe(13);
});

test.each(["cleric","druid"] as const)("C3 %s Vigor Menor em Massa: exact selected allies, no immediate healing, no automatic third target",classId=>{
 const caster=combatantFromBuild(makeCasterBuild({id:"vm",classId,level:13,preparedSpells:{[classId+":3"]:["vigor-mass-lesser","vigor-mass-lesser"]}}),{x:4,y:4});
 const a=makeAlly("a","Aliado",{x:5,y:4},{hp:30}), b=makeAlly("b","Moribundo",{x:4,y:5},{hp:-6,conditions:["dying","unconscious"]});
 const c=makeAlly("c","Não escolhido",{x:3,y:4},{hp:35});
 a.activeEffects=[{id:"greater",effectSpecId:"spell:vigorous-circle",appliedRound:1,durationRounds:40,remainingRounds:40,conditions:[],fastHealing:3,label:"Maior"}];
 const d=makeAlly("dead","Morto",{x:5,y:5},{hp:-10,conditions:["dead"]});
 let st=forceTurn(startCombat({seed:303,party:[caster,a,b,c,d],monsters:[makeEnemy("enemy","Enemy",{x:20,y:20})],map:OPEN_MAP}),caster.id);
 const get=(id:string)=>st.combatants.find(x=>x.id===id)!;
 const entries=get(caster.id).preparedEntries!.filter(e=>e.spellId==="vigor-mass-lesser");
 expect(entries).toHaveLength(2);
 expect(entries[0]).toMatchObject({circle:3,progressionId:classId,executable:true});
 expect(getSpell("vigor-mass-lesser").levelsByList).toEqual({cleric:3,druid:3});
 expect(getHonestCatalogSupportForSpell("vigor-mass-lesser")).toBe("automated");
 expect(isSpellRuntimeExecutable("vigor-mass-lesser")).toBe(true);
 expect(validateSceneBuffEntry(get(caster.id),entries[0])).not.toBeNull();
 expect(getLegalActions(st,caster.id).some(x=>x.spellId==="vigor-mass-lesser"&&x.targetId===d.id)).toBe(false);
 expect(()=>applyAction(st,{type:"cast",actorId:caster.id,spellId:"vigor-mass-lesser",targetId:a.id,targetIds:[a.id,d.id],preparedEntryId:entries[0].entryId})).toThrow();
 expect(get(caster.id).preparedEntries!.some(e=>e.spent)).toBe(false);
 st=applyAction(st,{type:"cast",actorId:caster.id,spellId:"vigor-mass-lesser",targetId:a.id,targetIds:[a.id,b.id],preparedEntryId:entries[1].entryId});
 expect(get(caster.id).preparedEntries!.filter(e=>e.spent).map(e=>e.entryId)).toEqual([entries[1].entryId]);
 for(const x of [a,b])expect(get(x.id).activeEffects!.find(e=>e.effectSpecId==="spell:vigor-mass-lesser")).toMatchObject({fastHealing:1,durationRounds:23,casterLevel:13});
 expect(get(a.id).hp).toBe(30);
 expect(get(b.id).hp).toBe(-6);
 expect(get(c.id).activeEffects?.some(e=>e.effectSpecId==="spell:vigor-mass-lesser")).toBeFalsy();
 expect(activeEffectFastHealing(get(a.id))).toBe(3);
 expect(activeEffectFastHealing(get(a.id),true)).toBe(0);
 st=advanceUntilActorTurn(st,caster.id);
 expect(get(a.id).hp).toBe(33);
 expect(get(b.id).hp).toBe(-5);
 expect(get(b.id).conditions).not.toContain("dying");
 expect(get(b.id).conditions).toContain("stable");
 expect(get(c.id).hp).toBe(35);
});

test("C3 Mass Lesser: P3 RM per selected ally, no pre-RNG or duplicated preparation, no automatic recipient",()=>{
 const caster=combatantFromBuild(makeCasterBuild({id:"vm",classId:"cleric",level:13,preparedSpells:{"cleric:3":["vigor-mass-lesser","vigor-mass-lesser"]}}),{x:4,y:4});
 caster.ownerId="synthetic-owner";
 const a=makeAlly("a","Admite",{x:5,y:4},{hp:30,spellResistance:1});
 const b=makeAlly("b","Resiste",{x:4,y:5},{hp:30,spellResistance:100});
 const c=makeAlly("c","Não escolhido",{x:3,y:4},{hp:30});
 let st=startCombat({seed:303,party:[caster,a,b,c],monsters:[makeEnemy("enemy","Enemy",{x:20,y:20})],map:OPEN_MAP,interactiveRolls:{enabled:true,nowMs:10000,defaultTimeoutMs:10000}});
 while(st.interactiveRolls?.phase==="initiative"){
   const req=st.interactiveRolls.pending.find(r=>r.status==="pending")!;
   st=applyAction(st,{type:"resolve-roll",actorId:req.actorId,rollRequestId:req.id},{rollResolutionSource:"manual",nowMs:10000});
 }
 st=forceTurn(st,caster.id);
 const get=(id:string)=>st.combatants.find(x=>x.id===id)!;
 const slot=get(caster.id).preparedEntries!.find(x=>x.spellId==="vigor-mass-lesser")!;
 st=applyAction(st,{type:"cast",actorId:caster.id,spellId:"vigor-mass-lesser",targetId:a.id,targetIds:[a.id,b.id],preparedEntryId:slot.entryId},{nowMs:11000});
 expect(st.log.filter(e=>e.type==="spell-resistance")).toHaveLength(0);
 expect(st.interactiveRolls!.pending.filter(e=>e.kind==="spell-resistance")).toHaveLength(2);
 expect(get(a.id).activeEffects?.some(e=>e.effectSpecId==="spell:vigor-mass-lesser")).toBeFalsy();
 for(let i=0;i<2;i++){
   const req=st.interactiveRolls!.pending.find(r=>r.kind==="spell-resistance")!;
   st=applyAction(st,{type:"resolve-roll",actorId:caster.id,rollRequestId:req.id},{rollResolutionSource:"manual",rollResolvedByUserId:"synthetic-owner",nowMs:12000});
 }
 expect(st.log.filter(e=>e.type==="spell-resistance")).toHaveLength(2);
 expect(get(caster.id).preparedEntries!.filter(x=>x.spent).map(x=>x.entryId)).toEqual([slot.entryId]);
 expect(get(a.id).activeEffects?.some(e=>e.effectSpecId==="spell:vigor-mass-lesser")).toBe(true);
 expect(get(b.id).activeEffects?.some(e=>e.effectSpecId==="spell:vigor-mass-lesser")).toBeFalsy();
 expect(get(c.id).activeEffects?.some(e=>e.effectSpecId==="spell:vigor-mass-lesser")).toBeFalsy();
});

test("C3 Mass Lesser: runtime rejects pairs beyond 30 ft even when each is within fixed 20 ft; one selected target remains legal",()=>{
 const caster=combatantFromBuild(makeCasterBuild({id:"vm",classId:"cleric",level:13,preparedSpells:{"cleric:3":["vigor-mass-lesser","vigor-mass-lesser"]}}),{x:5,y:5});
 const a=makeAlly("a","Oeste",{x:1,y:5},{hp:30}),b=makeAlly("b","Leste",{x:9,y:5},{hp:30});
 let st=forceTurn(startCombat({seed:303,party:[caster,a,b],monsters:[makeEnemy("enemy","Enemy",{x:20,y:20})],map:OPEN_MAP}),caster.id);
 const get=(id:string)=>st.combatants.find(x=>x.id===id)!;
 const slot=get(caster.id).preparedEntries!.find(x=>x.spellId==="vigor-mass-lesser")!;
 for(const targetIds of [[a.id,b.id],[a.id,a.id],[]]){
   expect(()=>applyAction(st,{type:"cast",actorId:caster.id,spellId:"vigor-mass-lesser",targetId:a.id,targetIds,preparedEntryId:slot.entryId})).toThrow();
   expect(get(caster.id).preparedEntries!.some(x=>x.spent)).toBe(false);
 }
 st=applyAction(st,{type:"cast",actorId:caster.id,spellId:"vigor-mass-lesser",targetId:a.id,preparedEntryId:slot.entryId});
 expect(get(a.id).activeEffects?.some(e=>e.effectSpecId==="spell:vigor-mass-lesser")).toBe(true);
 expect(get(b.id).activeEffects?.some(e=>e.effectSpecId==="spell:vigor-mass-lesser")).toBeFalsy();
});


test("C3 Mass Lesser: cap floor(NC/2), no debit on excess or ineligible targets",()=>{
 const caster=combatantFromBuild(makeCasterBuild({id:"vm5",classId:"cleric",level:5,preparedSpells:{"cleric:3":["vigor-mass-lesser"]}}),{x:5,y:5});
 const a=makeAlly("a","A",{x:6,y:5}),b=makeAlly("b","B",{x:5,y:6}),c=makeAlly("c","C",{x:4,y:5});
 const undead=makeAlly("u","Morto-vivo",{x:5,y:4},{undead:true});
 let st=forceTurn(startCombat({seed:303,party:[caster,a,b,c,undead],monsters:[makeEnemy("enemy","Enemy",{x:20,y:20})],map:OPEN_MAP}),caster.id);
 const get=(id:string)=>st.combatants.find(x=>x.id===id)!;
 const slot=get(caster.id).preparedEntries!.find(x=>x.spellId==="vigor-mass-lesser")!;
 for(const targetIds of [[a.id,b.id,c.id],[a.id,undead.id]]){
  expect(()=>applyAction(st,{type:"cast",actorId:caster.id,spellId:"vigor-mass-lesser",targetId:a.id,targetIds,preparedEntryId:slot.entryId})).toThrow();
  expect(get(caster.id).preparedEntries!.some(x=>x.spent)).toBe(false);
 }
 st=applyAction(st,{type:"cast",actorId:caster.id,spellId:"vigor-mass-lesser",targetId:a.id,targetIds:[a.id,b.id],preparedEntryId:slot.entryId});
 expect(get(a.id).activeEffects?.find(e=>e.effectSpecId==="spell:vigor-mass-lesser")?.durationRounds).toBe(15);
 expect(get(c.id).activeEffects?.some(e=>e.effectSpecId==="spell:vigor-mass-lesser")).toBeFalsy();
});
