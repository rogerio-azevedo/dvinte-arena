// @vitest-environment jsdom
import { cleanup,fireEvent,render,screen } from "@testing-library/react";
import { afterEach,expect,test,vi } from "vitest";
import {ActionBar,readySpells} from "./ActionBar";
import {generateCharacter} from "@/lib/game/generate-character";
import {combatantFromBuild} from "@/lib/game/build-character";
import {makeCombatant} from "@/lib/rules/combat/factory";
import {getLegalActions,startCombat} from "@/lib/rules/combat/engine";
import {createInteractiveRollsState} from "@/lib/rules/interactive-rolls/core";
import {getSpell} from "@/lib/rules/spells/catalog";
afterEach(cleanup);
const cases=[{id:"touch-of-idiocy",circle:2},{id:"ray-of-exhaustion",circle:3},{id:"enervation",circle:4}] as const;
function fixture(spec:typeof cases[number],extend=false){
 const {id,circle}=spec;
 const caster=combatantFromBuild({...generateCharacter({classId:"wizard",level:9,seed:703}),id:"caster",ownerId:id==="enervation"?undefined:"caster-owner",baseScores:{str:10,dex:18,con:12,int:24,wis:10,cha:8},feats:["extend-spell"],grimoire:{preparedSpells:{[`wizard:${circle}`]:[id,id],...(extend?{[`wizard:${circle+1}`]:[id]}:{})},...(extend?{preparedMetamagic:{[`wizard:${circle+1}`]:[{spellId:id,featId:"extend-spell" as const,nativeCircle:circle}]}}:{}),revision:1}},{x:2,y:2});
 if(id==="enervation"){caster.kind="monster";caster.ownerId=undefined;}
 const target=makeCombatant({id:"target",name:"Alvo QA",team:"monsters",kind:"monster",position:{x:id==="touch-of-idiocy"?3:5,y:2},hp:100,armorBonus:20,abilities:{str:10,dex:10,con:10,int:10,wis:10,cha:10},bab:1,attacks:[],speed:30,creatureType:"Humanoid"});
 target.hitDiceCount=20;target.spellResistance=5;
 const state=startCombat({seed:703,party:[caster],monsters:[target],map:{width:12,height:10,walls:[]},rulesVersion:"checks-v3",endPolicy:"manual-gm"});
 state.turnIndex=state.initiative.findIndex(i=>i.id===caster.id);state.interactiveRolls=createInteractiveRollsState({enabled:true,defaultTimeoutMs:10_000,nowMs:1000},"combat");
 if(id==="enervation")state.interactiveRolls.gmUnitControl={caster:"gm"};
 const actor=state.combatants.find(c=>c.id===caster.id)!;
 const entries=actor.preparedEntries!.filter(e=>e.spellId===id&&!e.preparedMetamagic);
 expect(entries).toHaveLength(2);
 return {state,actor,entries};
}
function open(actor:ReturnType<typeof fixture>["actor"],legal:ReturnType<typeof getLegalActions>,phone=false){
 const onSpell=vi.fn();render(<ActionBar actor={actor} legal={legal} mode="move" spellId={null} disabled={false} hint="QA" phone={phone} onMode={()=>{}} onSpell={onSpell} onAction={()=>{}}/>);
 fireEvent.click(screen.getByRole("button",{name:/^Magia/i}));return onSpell;
}
for(const spec of cases){
 test.each([false,true])(`${spec.id}: exact legal occurrence, grouped equivalent slots, phone=%s`,phone=>{
  const {state,actor,entries}=fixture(spec);
  expect(readySpells(actor).filter(s=>s.id===spec.id)).toMatchObject([{remaining:2,exactPreparedGroupIds:entries.map(e=>e.entryId)}]);
  const authoritative=getLegalActions(state,actor.id);
  const available=authoritative.filter(a=>a.spellId===spec.id&&a.preparedEntryId===entries[1]!.entryId);
  expect(available.length).toBeGreaterThan(0);
  // First occurrence omitted from viewer's legal projection: choose only the
  // actual second occurrence; never infer a target or fabricate an action.
  const onSpell=open(actor,available,phone);const row=screen.getByRole("button",{name:new RegExp(getSpell(spec.id).name,"i")});
  expect(row.textContent).not.toContain("Sem alvo elegível");expect(row.hasAttribute("disabled")).toBe(false);
  fireEvent.click(row);expect(onSpell).toHaveBeenCalledExactlyOnceWith(spec.id,entries[1]!.entryId);
 });
 test(`${spec.id}: real blocked host remains unavailable even with prepared slots`,()=>{
  const {state,actor}=fixture(spec);state.endPolicy="auto";
  const legal=getLegalActions(state,actor.id);expect(legal.some(a=>a.spellId===spec.id)).toBe(false);
  const onSpell=open(actor,legal);const row=screen.getByRole("button",{name:new RegExp(getSpell(spec.id).name,"i")});
  expect(row.textContent).toContain("Sem alvo elegível");expect(row.hasAttribute("disabled")).toBe(true);
  fireEvent.click(row);expect(onSpell).not.toHaveBeenCalled();
 });
}
test("distinct source/circle stays visible as separate choices; genuine Extend remains exact",()=>{
 const spec=cases[1];const {state,actor,entries}=fixture(spec,true);
 const extended=actor.preparedEntries!.find(e=>e.spellId===spec.id&&e.preparedMetamagic)!;expect(extended).toBeTruthy();
 entries[1]!.domainRestricted=true;entries[1]!.circle=4;
 const rows=readySpells(actor).filter(s=>s.id===spec.id);
 expect(rows).toHaveLength(3);expect(rows.find(r=>r.preparedEntryId===extended.entryId)?.remaining).toBe(1);
 const legal=getLegalActions(state,actor.id);expect(legal.some(a=>a.preparedEntryId===extended.entryId)).toBe(true);
 const onSpell=open(actor,legal);
 const invalid=screen.getByRole("button",{name:/Domínio 4º/i});expect(invalid.hasAttribute("disabled")).toBe(true);
 fireEvent.click(invalid);expect(onSpell).not.toHaveBeenCalled();
 const valid=screen.getByRole("button",{name:/Estendida/i});expect(valid.hasAttribute("disabled")).toBe(false);
 fireEvent.click(valid);expect(onSpell).toHaveBeenCalledExactlyOnceWith(spec.id,extended.entryId);
});
