import { describe, expect, test } from "vitest";
import { applyAction, getLegalActions, startCombat } from "./combat/engine";
import { makeCombatant } from "./combat/factory";
import { applyActiveEffect } from "./conditions";
import { awakenMagicalSleep } from "./sleep-allocation";
import type { Combatant, CombatState } from "./types";
import { evaluateMonsterActions } from "@/lib/ai/tactics";
import { onlineInput } from "@/lib/server/campaign/input";
import { delegatedCombatActionSchema } from "@/lib/game/gm-copilot/delegation";

const map = {width:14,height:12,walls:[] as string[]};
const abilities = {str:10,dex:10,con:10,int:14,wis:10,cha:10};
function mk(id:string, team:"party"|"monsters", x:number, y:number): Combatant {
  return makeCombatant({id,name:id,team,kind:"pc",position:{x,y},abilities,hp:30,bab:1,attacks:[],intelligence:14});
}
function sleep(target:Combatant) {
  applyActiveEffect(target,{id:"sleep",effectSpecId:"spell:sleep",sourceActorId:"enemy",appliedRound:1,
    durationRounds:10,remainingRounds:10,conditions:["sleeping","unconscious"],dispellable:true});
}
function first(state:CombatState,id:string) {
  state.initiative.sort((a,b)=>a.id===id?-1:b.id===id?1:0);
  state.turnIndex=0;
}
function fixture(version:CombatState["sleepAllocationVersion"]="srd-hd-wake-v2") {
  const helper=mk("helper","party",5,5), sleeper=mk("sleeper","party",6,5), enemy=mk("enemy","monsters",10,5);
  sleep(sleeper);
  const state=startCombat({seed:19,party:[helper,sleeper],monsters:[enemy],map,sleepAllocationVersion:version});
  first(state,helper.id);
  return state;
}
const wake={type:"wake-ally", actorId:"helper",targetId:"sleeper"} as const;
describe("Despertar do Sono SRD",()=>{
  test("ação padrão sem rolagem, fonte remove só Sono e duplo clique não reaplica",()=>{
    const state=fixture(), target=state.combatants.find(c=>c.id==="sleeper")!;
    applyActiveEffect(target,{id:"slow",effectSpecId:"spell:slow",appliedRound:1,remainingRounds:4,conditions:["entangled"]});
    expect(getLegalActions(state)).toContainEqual(wake);
    const before=state.rngState;
    const next=applyAction(state,wake);
    const woken=next.combatants.find(c=>c.id==="sleeper")!;
    expect(next.rngState).toBe(before);
    expect(woken.conditions).not.toContain("sleeping");
    expect(woken.conditions).not.toContain("unconscious");
    expect(woken.conditions).toContain("entangled");
    expect(woken.activeEffects?.map(x=>x.id)).toEqual(["slow"]);
    expect(next.combatants.find(c=>c.id==="helper")?.usedStandard).toBe(true);
    expect(next.log.some(e=>e.type==="condition-end" && e.targetId==="sleeper")).toBe(true);
    expect(getLegalActions(next)).not.toContainEqual(wake);
    expect(()=>applyAction(next,wake)).toThrow();
    expect(JSON.parse(JSON.stringify(next)).sleepAllocationVersion).toBe("srd-hd-wake-v2");
  });

  test("não acorda inimigo, alvo longe, separado por parede ou apenas inconsciente; v1 não tem nova ação",()=>{
    const state=fixture(), s=state.combatants.find(c=>c.id==="sleeper")!;
    s.position={x:9,y:5};
    expect(getLegalActions(state)).not.toContainEqual(wake);
    s.position={x:6,y:5}; state.map.walls=["6,5"];
    expect(getLegalActions(state)).not.toContainEqual(wake);
    state.map.walls=[];
    s.team="monsters"; expect(getLegalActions(state)).not.toContainEqual(wake);
    s.team="party"; s.activeEffects=[]; s.conditions=["unconscious"];
    expect(getLegalActions(state)).not.toContainEqual(wake);
    expect(getLegalActions(fixture("srd-hd-v1"))).not.toContainEqual(wake);
  });

  test("despertar não cura contusão/PV e preserva outra fonte de inconsciência",()=>{
    const s=mk("sleeper","party",6,5); sleep(s);
    s.nonlethalDamage=40;
    applyActiveEffect(s,{id:"other",effectSpecId:"other:unconscious",appliedRound:1,conditions:["unconscious"]});
    expect(awakenMagicalSleep(s)).toBe(true);
    expect(s.nonlethalDamage).toBe(40);
    expect(s.hp).toBe(30);
    expect(s.conditions).toContain("unconscious");
    expect(s.conditions).not.toContain("sleeping");
    expect(s.activeEffects?.map(e=>e.id)).toEqual(["other"]);
  });

  test("dano de Mísseis Mágicos acorda e remove a fonte; v1 mantém legado",()=>{
    for(const version of ["srd-hd-v1","srd-hd-wake-v2"] as const) {
      const state=fixture(version), enemy=state.combatants.find(c=>c.id==="enemy")!;
      enemy.spells=[{id:"magic-missile",remaining:1}];
      enemy.spellSlots=[{level:1,max:1,remaining:1}];enemy.casterLevel=1;
      enemy.spellcasting="prepared";first(state,enemy.id);
      const next=applyAction(state,{type:"cast",actorId:"enemy",spellId:"magic-missile",targetId:"sleeper"});
      const target=next.combatants.find(c=>c.id==="sleeper")!;
      expect(target.hp).toBeLessThan(30);
      expect(target.conditions.includes("sleeping")).toBe(version==="srd-hd-v1");
      expect(Boolean(target.activeEffects?.some(e=>e.effectSpecId==="spell:sleep"))).toBe(version==="srd-hd-v1");
    }
  });

  test("auxiliar aliado não é ataque hostil e não encerra a invisibilidade adjudicada",()=>{
    const state=fixture(), helper=state.combatants.find(c=>c.id==="helper")!;
    applyActiveEffect(helper,{id:"hidden",effectSpecId:"spell:invisibility",appliedRound:1,remainingRounds:5,conditions:[]});
    const next=applyAction(state,wake,{enforceAdjudicatedInvisibility:true});
    expect(next.combatants.find(c=>c.id==="helper")?.activeEffects?.map(e=>e.id)).toContain("hidden");
    expect(next.combatants.find(c=>c.id==="sleeper")?.conditions).not.toContain("sleeping");
  });

  test("IA inteligente pode despertar aliado e os schemas reais aceitam a ação",()=>{
    const state=fixture(); first(state,"helper");
    const evald=evaluateMonsterActions(state,{difficulty:"heroic",pcPolicy:{tactic:"protect_allies",isActionAllowed:a=>a.type==="wake-ally"||a.type==="end-turn"}});
    expect(evald.chosen.type).toBe("wake-ally");
    expect(onlineInput.safeParse({key:"00000000-0000-4000-8000-000000000001",expectedRevision:1,sessionId:"00000000-0000-4000-8000-000000000002",command:{type:"act",action:wake}}).success).toBe(true);
    expect(delegatedCombatActionSchema.safeParse(wake).success).toBe(true);
  });
});
