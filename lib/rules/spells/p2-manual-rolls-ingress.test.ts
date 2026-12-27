import { describe, expect, test } from "vitest";
import { generateCharacter } from "@/lib/game/generate-character";
import { combatantFromBuild } from "@/lib/game/build-character";
import { applyAction, startCombat } from "@/lib/rules/combat/engine";
import { createInteractiveRollsState, shouldPromptInteractiveRollForCombatant } from "@/lib/rules/interactive-rolls/core";
import type { CombatState } from "@/lib/rules/types";

function fixture(spellId: "hold-monster" | "glitterdust") {
  const circle=spellId==="hold-monster" ? 5 : 2;
  const caster=combatantFromBuild({
    ...generateCharacter({classId:"wizard",level:10,seed:701}),
    id:"qa-caster", ownerId:"qa-caster-owner", name:"Caster QA",
    baseScores:{str:10,dex:16,con:14,int:22,wis:10,cha:8}, spells:[],
    grimoire:{preparedSpells:{[`wizard:${circle}`]:[spellId]},revision:1},
  },{x:2,y:2});
  const target=combatantFromBuild({
    ...generateCharacter({classId:"fighter",level:10,seed:702}),
    id:"qa-target",ownerId:"qa-target-owner",name:"Target QA",
    baseScores:{str:16,dex:14,con:14,int:10,wis:8,cha:8},
  },{x:4,y:2});
  target.team="monsters";
  const state=startCombat({seed:701,party:[caster],monsters:[target],map:{width:10,height:8,walls:[]},rulesVersion:"checks-v3"});
  state.turnIndex=state.initiative.findIndex(x=>x.id===caster.id);
  const entry=state.combatants.find(x=>x.id===caster.id)!.preparedEntries!.find(x=>x.spellId===spellId)!;
  return {state,caster,target,entry};
}

function manual(state:CombatState) {
  state.interactiveRolls=createInteractiveRollsState({enabled:true,defaultTimeoutMs:10_000,nowMs:12345},"combat");
}

describe("regressão P2 — resistência de jogador humano não pode ser pré-rolada",()=>{
  test("Hold Monster inicial enfileira Vontade humana sem RNG/result/efeito antecipado",()=>{
    const {state,caster,target,entry}=fixture("hold-monster");
    manual(state);
    expect(shouldPromptInteractiveRollForCombatant(state,state.combatants.find(c=>c.id===target.id)!)).toBe(true);
    const beforeRng=state.rngState;
    const after=applyAction(state,{type:"cast",actorId:caster.id,targetId:target.id,spellId:"hold-monster",preparedEntryId:entry.entryId});
    expect(after.interactiveRolls!.pending.filter(r=>r.actorId===target.id&&r.kind==="save")).toHaveLength(1);
    expect(after.interactiveRolls!.pending[0]!.result).toBeUndefined();
    expect(after.rngState).toBe(beforeRng);
    expect(after.combatants.find(c=>c.id===target.id)!.conditions).not.toContain("paralyzed");
    expect(after.combatants.find(c=>c.id===caster.id)!.preparedEntries!.find(e=>e.entryId===entry.entryId)!.spent).toBe(true);
  });

  test("Glitterdust mantém delineamento independente sem pré-rolar a Vontade humana",()=>{
    const {state,caster,target,entry}=fixture("glitterdust");
    manual(state);
    const beforeRng=state.rngState;
    const after=applyAction(state,{type:"cast",actorId:caster.id,spellId:"glitterdust",preparedEntryId:entry.entryId,destination:{x:4,y:2}});
    expect(after.interactiveRolls!.pending.filter(r=>r.actorId===target.id&&r.kind==="save")).toHaveLength(1);
    expect(after.rngState).toBe(beforeRng);
    expect(after.combatants.find(c=>c.id===target.id)!.activeEffects?.some(e=>e.glitterdustOutlined)).toBe(true);
    expect(after.combatants.find(c=>c.id===target.id)!.conditions).not.toContain("blinded");
  });

  test("Hold Monster repetido em turno de jogador aguarda vontade humana antes de consumir rodada",()=>{
    const {state,caster,target,entry}=fixture("hold-monster");
    const held=applyAction(state,{type:"cast",actorId:caster.id,targetId:target.id,spellId:"hold-monster",preparedEntryId:entry.entryId});
    expect(held.combatants.find(c=>c.id===target.id)!.conditions).toContain("paralyzed");
    manual(held);
    const previous=held.log.filter(e=>e.type==="save"&&e.targetId===target.id).length;
    const next=applyAction(held,{type:"end-turn",actorId:caster.id});
    expect(next.interactiveRolls!.pending.filter(r=>r.actorId===target.id&&r.kind==="save")).toHaveLength(1);
    expect(next.log.filter(e=>e.type==="save"&&e.targetId===target.id)).toHaveLength(previous);
  });
});
