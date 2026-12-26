import { describe, expect, test } from "vitest";
import { combatantFromBuild } from "@/lib/game/build-character";
import { extractHeroVitals, applyHeroVitalsToCombatant } from "@/lib/game/gm-campaign/engine";
import type { CharacterBuild, CombatAction, Combatant } from "../types";
import { applyAction, getLegalActions, startCombat } from "../combat/engine";
import { makeCombatant } from "../combat/factory";
import { resolveClericCureConversion } from "./cleric-cure-conversion";

const scores={str:14,dex:12,con:14,int:10,wis:18,cha:18};
const build: CharacterBuild={
  id:"cure-qa",name:"Clérigo QA",raceId:"human",classId:"cleric",level:13,
  classes:[{classId:"cleric",level:3},{classId:"church-inquisitor",level:3,advancesClassId:"cleric"},
    {classId:"radiant-servant-of-pelor",level:6,advancesClassId:"cleric"},{classId:"contemplative",level:1,advancesClassId:"cleric"}],
  alignment:"NB",deityId:"pelor",domains:["domain:sun","domain:healing"],baseScores:scores,
  levelScores:{wis:3},skillRanks:{concentration:15,"knowledge-religion":9},
  feats:["extend-spell","persistent-spell","divine-metamagic","extra-turning"],divineMetamagicFeatId:"persistent-spell",
  weaponId:"mace",armorId:"full-plate",shieldId:"heavy-steel",
  spells:["bless","bulls-strength","divine-power"],xp:78000,goldCp:0,
  grimoire:{preparedSpells:{"1":["bless","bless"],"2":["bulls-strength"],"4":["divine-power"]},domainPreparedSpells:{"2":"cure-moderate-wounds"},revision:1},
};
function fixture(threatened=false,seed=101) {
  const actor=combatantFromBuild(build,{x:2,y:2});
  const ally=makeCombatant({id:"ally",name:"Aliado",team:"party",position:{x:3,y:2},hp:100,bab:1,attacks:[],abilities:scores});
  const remote=makeCombatant({id:"remote",name:"Longe",team:"party",position:{x:8,y:8},hp:100,bab:1,attacks:[],abilities:scores});
  const undead=makeCombatant({id:"undead-ally",name:"Morto vivo",team:"party",position:{x:2,y:3},hp:100,bab:1,attacks:[],abilities:scores,undead:true});
  const foe=makeCombatant({id:"foe",name:"Oponente",team:"monsters",position:threatened?{x:1,y:2}:{x:10,y:10},hp:100,bab:1,
    attacks:[{id:"sword",name:"Espada",kind:"melee",damage:"1d6",damageType:"slashing",critRange:20,critMultiplier:2,rangeIncrement:0,reachFeet:5,attackBonus:1,damageBonus:0}],abilities:scores});
  ally.hp=20; remote.hp=20; undead.hp=20;
  const state=startCombat({seed,party:[actor,ally,remote,undead],monsters:[foe],map:{width:15,height:12,walls:[]}});
  state.turnIndex=state.initiative.findIndex(i=>i.id===actor.id);
  return {state, actor:state.combatants.find(c=>c.id===actor.id)!};
}
function action(actor:Combatant,sourceId:string,cure:string,targetId="ally",defensive=false): CombatAction {
  const prep=actor.preparedEntries!.find(e=>e.spellId===sourceId&&!e.domainRestricted&&!e.spent)!;
  return {type:"convert-cleric-cure",actorId:actor.id,spellId:cure,preparedEntryId:prep.entryId,targetId,...(defensive?{defensive:true}:{})};
}
describe("Conversão espontânea de cura clerical 3.5",()=>{
  test("cura imediatamente pelo preparo normal exato, não termina turno ou gasta DMM/domínio",()=>{
    const {state,actor}=fixture();
    const act=action(actor,"bless","cure-light-wounds");
    expect(actor.clericCureConversionEnabled).toBe(true);
    expect(getLegalActions(state)).toContainEqual(act);
    const next=applyAction(state,act);
    const updated=next.combatants.find(c=>c.id===actor.id)!;
    expect(next.combatants.find(c=>c.id==="ally")!.hp).toBeGreaterThan(20);
    expect(updated.preparedEntries?.find(e=>e.entryId===act.preparedEntryId)?.spent).toBe(true);
    expect(updated.preparedEntries?.filter(e=>e.spellId==="bless"&&!e.spent)).toHaveLength(1);
    expect(updated.preparedEntries?.find(e=>e.domainRestricted&&e.spellId==="cure-moderate-wounds")?.spent).toBe(false);
    expect(updated.preparedEntries?.some(e=>e.spellId==="cure-light-wounds")).toBe(false);
    expect(updated.usedStandard).toBe(true);
    expect(updated.turnUndeadRemaining).toBe(actor.turnUndeadRemaining);
    expect(next.initiative[next.turnIndex].id).toBe(actor.id);
    expect(()=>applyAction(next,act)).toThrow();
    const vitals=extractHeroVitals(updated,"2026-12-26T13:00:00Z");
    expect(vitals.spentPreparedEntryIds).toContain(act.preparedEntryId);
    const hydrated=combatantFromBuild(build,{x:2,y:2});
    applyHeroVitalsToCombatant(hydrated,vitals);
    expect(hydrated.preparedEntries?.find(e=>e.entryId===act.preparedEntryId)?.spent).toBe(true);
  });
  test("slot superior converte para círculo nativo menor e usa NC divino real",()=>{
    const {state,actor}=fixture();
    const act=action(actor,"divine-power","cure-serious-wounds");
    expect(getLegalActions(state)).toContainEqual(act);
    const next=applyAction(state,act);
    const heal=next.log.find(e=>e.type==="heal"&&e.targetId==="ally")!;
    expect(heal.dice?.map(d=>d.sides)).toEqual([8,8,8]);
    const actualCl=actor.casterProgressions?.find(p=>p.listId==="cleric")?.casterLevel;
    expect(heal.bonus).toBe(actualCl);
    expect(heal.hpHealed).toBe(heal.total);
  });
  test("recusa ação forjada: domínio, círculo insuficiente, alvo distante, morto-vivo, DMM ou flag ausente",()=>{
    const {state,actor}=fixture();
    const legal=action(actor,"bless","cure-light-wounds");
    const domain=actor.preparedEntries!.find(e=>e.domainRestricted)!;
    for(const forged of [
      {...legal,preparedEntryId:domain.entryId},
      {...legal,spellId:"cure-critical-wounds"},
      {...legal,targetId:"remote"},
      {...legal,targetId:"undead-ally"},
      {...legal,metamagic:{featId:"persistent-spell",paidWithDmm:true}} as CombatAction,
    ]) {
      expect(getLegalActions(state)).not.toContainEqual(forged);
      expect(()=>applyAction(state,forged)).toThrow();
      expect(actor.preparedEntries?.find(e=>e.entryId===legal.preparedEntryId)?.spent).toBe(false);
    }
    const source=actor.preparedEntries!.find(e=>e.entryId===legal.preparedEntryId)!;
    source.preparedMetamagic={featId:"extend-spell",spellId:"bless",nativeCircle:1};
    expect(resolveClericCureConversion(actor,"cure-light-wounds",source.entryId)).toBeUndefined();
    delete source.preparedMetamagic;
    actor.clericCureConversionEnabled=false;
    expect(getLegalActions(state)).not.toContainEqual(legal);
    expect(()=>applyAction(state,legal)).toThrow();
  });
  test("ameaçado: exige defensiva; falha perde só o preparo, sucesso cura agora",()=>{
    for(const bonus of [-100,100]) {
      const {state,actor}=fixture(true);
      actor.concentration=bonus;
      const act=action(actor,"bulls-strength","cure-light-wounds","ally",true);
      const nonDef=action(actor,"bulls-strength","cure-light-wounds","ally");
      expect(getLegalActions(state)).toContainEqual(act);
      expect(getLegalActions(state)).not.toContainEqual(nonDef);
      expect(()=>applyAction(state,nonDef)).toThrow();
      const next=applyAction(state,act);
      const check=next.log.find(e=>e.type==="concentration")!;
      expect(check.dc).toBe(16); // 15 + círculo 1 da cura, não círculo 2 sacrificado
      expect(next.combatants.find(c=>c.id===actor.id)?.preparedEntries?.find(e=>e.entryId===act.preparedEntryId)?.spent).toBe(true);
      const hp=next.combatants.find(c=>c.id==="ally")!.hp;
      if(bonus<0) expect(hp).toBe(20); else expect(hp).toBeGreaterThan(20);
      expect(next.pendingAoo).toBeUndefined();
    }
  });
});
