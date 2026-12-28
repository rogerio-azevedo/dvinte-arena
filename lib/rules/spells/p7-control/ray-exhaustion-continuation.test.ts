import { describe,expect,it } from "vitest";
import { makeCombatant } from "../../combat/factory";
import { startCombat } from "../../combat/engine";
import { addCondition,applyActiveEffect,hasCondition,tickActiveEffects } from "../../conditions";
import { advanceConditionClocks,detachConditionClocks,activateCarriedConditionClocks } from "../../condition-clock";
import { tickActiveEffectsGameTime } from "../../effect-duration";
import type { Combatant } from "../../types";
import { advanceRayExhaustionContinuation,prepareRayExhaustionContinuation,type RayExhaustionCheckpoint } from "./ray-exhaustion-continuation";
const cast:RayExhaustionCheckpoint={casterId:"caster",targetId:"target",castActionId:"cast-qa-1",occurrenceId:"wizard:3:entry-1",cl:5,dc:17,effectiveSpellLevel:3,slotCircle:3,extended:false,needsSr:true};
function fixture(conditions:Combatant["conditions"]=[]) {
  const caster=makeCombatant({id:"caster",name:"Mago",team:"party",position:{x:2,y:2},hp:50,bab:3,abilities:{str:10,dex:12,con:10,int:18,wis:10,cha:10},attacks:[]});
  const target=makeCombatant({id:"target",name:"Alvo",team:"monsters",position:{x:5,y:2},hp:100,bab:1,abilities:{str:10,dex:10,con:10,int:10,wis:10,cha:10},attacks:[]});target.conditions=conditions;
  const state=startCombat({seed:501,party:[caster],monsters:[target],map:{width:12,height:10,walls:[]},rulesVersion:"checks-v3"});
  state.turnIndex=state.initiative.findIndex(e=>e.id===caster.id);
  return state;
}
const target=(s:ReturnType<typeof fixture>)=>s.combatants.find(c=>c.id==="target")!;
describe("Raio da Exaustão — preparação/continuação pura para host futuro",()=>{
  it("ordem toque → RM → Fortitude, sem mutação, replay ou salto de estágio",()=>{
    const state=fixture(),frozen=structuredClone(state);
    const cont=prepareRayExhaustionContinuation(state,cast)!;
    expect(cont.stage).toBe("touch");
    expect(advanceRayExhaustionContinuation(cont,{kind:"fort",passed:true})).toBeNull();
    const miss=advanceRayExhaustionContinuation(cont,{kind:"touch",passed:false})!;
    expect(miss.outcome).toBe("miss");expect(miss.effect).toBeUndefined();
    expect(advanceRayExhaustionContinuation(miss.continuation,{kind:"touch",passed:true})).toBeNull();
    const sr=advanceRayExhaustionContinuation(cont,{kind:"touch",passed:true})!.continuation;
    const resisted=advanceRayExhaustionContinuation(sr,{kind:"sr",passed:false})!;
    expect(resisted.outcome).toBe("resisted");expect(resisted.effect).toBeUndefined();
    const fort=advanceRayExhaustionContinuation(sr,{kind:"sr",passed:true})!.continuation;
    expect(advanceRayExhaustionContinuation(fort,{kind:"sr",passed:true})).toBeNull();
    for(const passed of [true,false]) {
      const settled=advanceRayExhaustionContinuation(JSON.parse(JSON.stringify(fort)),{kind:"fort",passed})!;
      expect(settled.outcome).toBe(passed?"fatigued":"exhausted");
      expect(settled.effect).toMatchObject({sourceActorId:"caster",remainingRounds:50,remainingSeconds:300,conditions:[passed?"fatigued":"exhausted"],dispellable:true,conditionClock:{mode:"caster-initiative",castActionId:cast.castActionId}});
      expect(advanceRayExhaustionContinuation(settled.continuation,{kind:"fort",passed})).toBeNull();
    }
    expect(state).toEqual(frozen);
  });
  it("xadrez de fontes: fadiga anterior preservada, exaustão temporária não estende em replay e relógio usa iniciativa do conjurador",()=>{
    const s=fixture(["fatigued"]);const cont=prepareRayExhaustionContinuation(s,{...cast,extended:true,slotCircle:4,needsSr:false})!;
    const fort=advanceRayExhaustionContinuation(cont,{kind:"touch",passed:true})!.continuation;
    const result=advanceRayExhaustionContinuation(fort,{kind:"fort",passed:true})!;
    expect(result.outcome).toBe("exhausted");
    expect(result.effect?.remainingSeconds).toBe(600);
    const t=target(s);applyActiveEffect(t,result.effect!);applyActiveEffect(t,result.effect!);
    expect(t.activeEffects).toHaveLength(1);expect(t.conditions).toContain("fatigued");expect(t.conditions).toContain("exhausted");
    expect(tickActiveEffects(t)).toEqual([]);
    s.round+=100;
    expect(advanceConditionClocks(s)).toHaveLength(1);
    expect(t.conditions).toEqual(["fatigued"]);
  });
  it("sobreposição independente posterior sobrevive expiração e a carga de tempo sai/volta com a duração restante",()=>{
    const s=fixture();const cont=prepareRayExhaustionContinuation(s,{...cast,needsSr:false})!;
    const fort=advanceRayExhaustionContinuation(cont,{kind:"touch",passed:true})!.continuation;
    const result=advanceRayExhaustionContinuation(fort,{kind:"fort",passed:true})!;
    const t=target(s);applyActiveEffect(t,result.effect!);addCondition(t,"fatigued");
    expect(t.activeEffects?.[0]?.untrackedConditionClaims).toEqual(["fatigued"]);
    const detached=detachConditionClocks(t.activeEffects);
    const elapsed=tickActiveEffectsGameTime(detached,294);
    expect(elapsed.next[0]?.remainingSeconds).toBe(6);
    t.activeEffects=elapsed.next;activateCarriedConditionClocks([t],s.round);
    s.round++;expect(advanceConditionClocks(s)).toHaveLength(1);expect(hasCondition(t,"fatigued")).toBe(true);
    expect(tickActiveEffectsGameTime(detached,300).removedConditions).not.toContain("fatigued");
  });
  it("alvo já exausto sem nova fonte e slot incorreto fail-closed",()=>{
    const s=fixture(["exhausted"]),frozen=structuredClone(s);
    expect(prepareRayExhaustionContinuation(s,{...cast,slotCircle:4})).toBeNull();
    const cont=prepareRayExhaustionContinuation(s,cast)!;
    const result=advanceRayExhaustionContinuation(cont,{kind:"touch",passed:true})!;
    expect(result.outcome).toBe("immune-or-already-exhausted");expect(result.effect).toBeUndefined();
    expect(s).toEqual(frozen);
  });
});
