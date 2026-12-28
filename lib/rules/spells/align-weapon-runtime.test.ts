import { describe, expect, it } from "vitest";
import { applyEconomyCommand } from "@/lib/server/economy";
import { equipItemByInstance } from "@/lib/game/inventory";
import { combatantFromBuild } from "@/lib/game/build-character";
import { applyAction,getLegalActions,startCombat } from "../combat/engine";
import { makeCombatant } from "../combat/factory";
import { applyTransformationToCombatant, revertTransformationOnCombatant } from "../transformation";
import { tickActiveEffects } from "../conditions";
import type { CharacterBuild, CombatAction } from "../types";
import { getSpellExecutionRoute } from "./runtime-contract";
import { alignedWeaponDrTags } from "./align-weapon-runtime";

const base:CharacterBuild={id:"align-test",name:"Ramza synthetic",raceId:"human",classId:"cleric",level:13,
alignment:"NB",baseScores:{str:18,dex:10,con:14,int:10,wis:17,cha:14},levelScores:{},skillRanks:{},feats:[],
weaponId:"mace",armorId:null,shieldId:null,gear:{},spells:["align-weapon"],grimoire:{preparedSpells:{"cleric:2":["align-weapon","align-weapon"]}},
xp:78000,goldCp:15000000};
function fixture(properties:string[]=["ability-weap-flaming"],pilot=true){
  const b=applyEconomyCommand(base,{action:"compose-buy",baseId:"club",masterwork:true,enhancement:1,specialAbilityIds:properties});
  if(!b.ok||!b.ledgerEntry?.instanceId)throw new Error("fixture");
  const equipped=equipItemByInstance(b.build,{instanceId:b.ledgerEntry.instanceId,slot:"weapon"});
  if(!equipped.ok)throw new Error(equipped.error);
  const hero=combatantFromBuild(equipped.build,{x:2,y:2});
  const enemy=makeCombatant({id:"enemy-align",name:"Alvo",team:"monsters",position:{x:8,y:8},hp:1000,bab:1,
  abilities:{str:10,dex:10,con:10,int:10,wis:10,cha:10},attacks:[]});
  Object.assign(enemy,{damageReduction:50,damageReductionBypass:"good",alignment:"CM"});
  const state=startCombat({seed:7002,party:[hero],monsters:[enemy],map:{width:16,height:16,walls:[]},rulesVersion:"tactics-v2",transformationAbilityVersion:"srd-ex-trigger-v1"});
  if(pilot)state.alignWeaponPilot=true;
  const actor=state.combatants.find(c=>c.id===hero.id)!;
  state.turnIndex=state.initiative.findIndex(i=>i.id===actor.id);
  return {state,actor,enemy:state.combatants.find(c=>c.id===enemy.id)!,instanceId:b.ledgerEntry.instanceId};
}
const choices=(f:ReturnType<typeof fixture>)=>getLegalActions(f.state,f.actor.id).filter(a=>a.type==="cast"&&a.spellId==="align-weapon");
function cast(f:ReturnType<typeof fixture>){
  const action=choices(f).find(a=>a.weaponAlignment==="good")!;
  expect(action).toBeTruthy();
  const exact={...action,actionId:"align-cast-receipt"};
  return {action:exact,state:applyAction(f.state,exact)};
}
describe("Align Weapon explicit owned weapon pilot",()=>{
  it("normal/Cleric2 exact slot, all legal non-opposed choices, no implicit effect, no other instance",()=>{
    const f=fixture();
    const list=choices(f);
    expect(new Set(list.map(a=>a.weaponAlignment))).toEqual(new Set(["good","lawful","chaotic"]));
    const a=list.find(x=>x.weaponAlignment==="good")!;
    expect(a.targetWeaponInstanceId).toBe(f.instanceId);
    expect(()=>applyAction(f.state,{...a,weaponAlignment:undefined})).toThrow();
    expect(()=>applyAction(f.state,{...a,weaponAlignment:"evil"})).toThrow();
    expect(()=>applyAction(f.state,{...a,targetWeaponInstanceId:"other-instance"})).toThrow();
    expect(f.actor.preparedEntries?.some(e=>e.spent)).toBe(false);
    const result=cast(f);
    const actor=result.state.combatants.find(c=>c.id===f.actor.id)!;
    expect(actor.preparedEntries?.filter(e=>e.spent)).toHaveLength(1);
    expect(actor.preparedEntries?.filter(e=>e.spellId==="align-weapon")).toHaveLength(2);
    const effect=actor.activeEffects!.find(e=>e.alignedWeapon)!;
    expect(effect.alignedWeapon).toEqual({instanceId:f.instanceId,alignment:"good"});
    expect(effect.remainingRounds).toBe(130);
    expect(effect.remainingSeconds).toBe(780);
    expect(alignedWeaponDrTags(actor,actor.attacks[0]!,false)).toEqual(["good"]);
    expect(alignedWeaponDrTags(actor,actor.attacks[0]!,true)).toEqual([]);
    expect(alignedWeaponDrTags(actor,{...actor.attacks[0]!,equipmentPhysicalInstanceId:"copy"},false)).toEqual([]);
    expect(alignedWeaponDrTags(actor,{...actor.attacks[0]!,kind:"natural"},false)).toEqual([]);
    expect(alignedWeaponDrTags(actor,actor.attacks[0]!,false)).toEqual(["good"]);
    const reloaded=JSON.parse(JSON.stringify(result.state)) as typeof result.state;
    const saved=reloaded.combatants.find(c=>c.id===actor.id)!;
    expect(alignedWeaponDrTags(saved,saved.attacks[0]!,false)).toEqual(["good"]);
    expect(()=>applyAction(reloaded,result.action)).toThrow(/duplicad/);
    expect(saved.preparedEntries?.filter(e=>e.spent)).toHaveLength(1);
    saved.usedStandard=false;saved.usedMove=false;saved.movedThisTurn=false;
    reloaded.turnIndex=reloaded.initiative.findIndex(i=>i.id===saved.id);
    expect(getLegalActions(reloaded,saved.id).some(a=>a.spellId==="align-weapon")).toBe(false);
    for(let i=0;i<130;i++)tickActiveEffects(saved);
    expect(alignedWeaponDrTags(saved,saved.attacks[0]!,false)).toEqual([]);
    expect(getLegalActions(reloaded,saved.id).filter(a=>a.spellId==="align-weapon"&&a.weaponAlignment==="good")).toHaveLength(1);
  });
  it("gate disabled, no Holy re-alignment even if alternate pole",()=>{
    expect(getSpellExecutionRoute("align-weapon")).toBe("reference-only");
    expect(choices(fixture([],false))).toEqual([]);
    expect(choices(fixture(["ability-weap-holy"]))).toEqual([]);
  });
  it("rejects domain/wrong-circle/wrong progression, natural and already-active alignment",()=>{
    const f=fixture();
    for(const entry of f.actor.preparedEntries!)if(entry.spellId==="align-weapon")entry.domainRestricted=true;
    expect(choices(f)).toEqual([]);
    for(const entry of f.actor.preparedEntries!)if(entry.spellId==="align-weapon"){entry.domainRestricted=false;entry.circle=3;}
    expect(choices(f)).toEqual([]);
    for(const entry of f.actor.preparedEntries!)if(entry.spellId==="align-weapon"){entry.circle=2;entry.progressionId="wizard";}
    expect(choices(f)).toEqual([]);
    const g=fixture();g.actor.attacks[0]!.kind="natural";expect(choices(g)).toEqual([]);
  });
  it("normal/full attack bypasses correct RD only, preserves flaming without Holy extra, compatible troll",()=>{
    for(const mode of ["attack","full-attack"] as const){
      const f=fixture();const {state}=cast(f);
      const actor=state.combatants.find(c=>c.id===f.actor.id)!;
      const target=state.combatants.find(c=>c.id===f.enemy.id)!;
      actor.usedStandard=false;actor.usedMove=false;actor.movedThisTurn=false;
      state.turnIndex=state.initiative.findIndex(i=>i.id===actor.id);
      target.position={x:3,y:2};
      const action:CombatAction={type:mode,actorId:actor.id,targetId:target.id,attackId:actor.weaponItemId!};
      const out=applyAction(state,action);
      const dmg=out.log.filter(e=>e.type==="damage"&&!e.tag);
      expect(dmg.length).toBeGreaterThan(0);
      expect(dmg.every(e=>e.dealt===e.total)).toBe(true);
      expect(out.log.some(e=>e.tag==="equipment-v2-holy")).toBe(false);
      expect(out.log.some(e=>e.tag==="equipment-v2-flaming")).toBe(true);
    }
    const f=fixture();const {state}=cast(f);const actor=state.combatants.find(c=>c.id===f.actor.id)!;
    expect(applyTransformationToCombatant(state,actor,{sourceKind:"polymorph",formId:"cave-troll",casterLevel:13,verifiedSpellSource:true}).ok).toBe(true);
    expect(alignedWeaponDrTags(actor,actor.attacks[0]!,false)).toEqual(["good"]);
    actor.usedStandard=false;actor.usedMove=false;actor.movedThisTurn=false;
    state.turnIndex=state.initiative.findIndex(i=>i.id===actor.id);
    const enemy=state.combatants.find(c=>c.id===f.enemy.id)!;
    enemy.position={x:4,y:2};
    const out=applyAction(state,{type:"attack",actorId:actor.id,targetId:enemy.id,attackId:actor.weaponItemId!});
    expect(out.log.filter(e=>e.type==="damage"&&!e.tag).some(e=>e.dealt===e.total)).toBe(true);
    revertTransformationOnCombatant(state,actor);
    expect(alignedWeaponDrTags(actor,actor.attacks[0]!,false)).toEqual(["good"]);
  });
});
