// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import {act,cleanup,fireEvent,render,renderHook,screen} from "@testing-library/react";
import {ActionBar} from "./ActionBar";
import {filterNaturalManeuverActions,useNaturalManeuverControls} from "./NaturalManeuverControls";
import {useTacticalControls} from "./useTacticalControls";
import {startCombat} from "@/lib/rules/combat/engine";
import {makeCombatant} from "@/lib/rules/combat/factory";
import type {CombatAction,Combatant} from "@/lib/rules/types";

afterEach(cleanup);
const attack:CombatAction={type:"attack",actorId:"bear",attackId:"claw-left",targetId:"small"};
const bite:CombatAction={...attack,attackId:"bite"};
const off:CombatAction={...attack,grabIntent:"off"};
const member:CombatAction={...attack,grabIntent:"member"};
const spell:CombatAction={type:"cast",actorId:"bear",spellId:"flame-strike",preparedEntryId:"exact-prep:4",targetId:"small"};
const legal=[attack,bite,off,member,spell];

function makeActor():Combatant {
 const a=makeCombatant({id:"bear",name:"Urso QA",team:"party",kind:"pc",position:{x:2,y:2},abilities:{str:24,dex:12,con:16,int:12,wis:16,cha:10},hp:90,bab:8,attacks:[]});
 a.activeTransformation={activationId:"a1",formRevision:1,extraordinaryAbilityVersion:"srd-ex-trigger-v1",formId:"bear-brown",formNamePt:"Urso Pardo"} as Combatant["activeTransformation"];
 return a;
}
describe("Natural maneuver controls",()=>{
 it("filters only host legal choices and preserves exact spell occurrence, even on off/member",()=>{
   expect(filterNaturalManeuverActions(legal,true,"normal")).toEqual([attack,bite,spell]);
   expect(filterNaturalManeuverActions(legal,true,"off")).toEqual([off,bite,spell]);
   expect(filterNaturalManeuverActions(legal,true,"member")).toEqual([member,spell]);
   expect(filterNaturalManeuverActions(legal,false,"member")).toBe(legal);
 });
 for(const phone of [false,true]) it(`renders and selects actual attack options at ${phone?"mobile":"desktop"}`,()=>{
   const actor=makeActor(); const onChosen=vi.fn();
   function Harness(){
     const naturalManeuver=useNaturalManeuverControls(actor,legal);
     return <ActionBar actor={actor} mode="attack" spellId={null} legal={legal} hint="QA" disabled={false}
       phone={phone} accessibleTargets targets={[{id:"small",name:"Alvo QA"}]}
       naturalManeuver={naturalManeuver}
       onTarget={id=>onChosen(naturalManeuver.filteredLegal.find(x=>x.targetId===id&&x.type==="attack"&&x.attackId==="claw-left"))}
       onMode={()=>{}} onSpell={()=>{}} onAction={()=>{}}/>;
   }
   render(<Harness/>);
   const select=screen.getByLabelText("Manobras naturais");
   fireEvent.change(select,{target:{value:"off"}});
   fireEvent.click(screen.getByRole("button",{name:/Alvo QA/}));
   expect(onChosen).toHaveBeenLastCalledWith(off);
   fireEvent.change(select,{target:{value:"member"}});
   fireEvent.click(screen.getByRole("button",{name:/Alvo QA/}));
   expect(onChosen).toHaveBeenLastCalledWith(member);
   fireEvent.change(select,{target:{value:"normal"}});
   fireEvent.click(screen.getByRole("button",{name:/Alvo QA/}));
   expect(onChosen).toHaveBeenLastCalledWith(attack);
 });
});

for (const phone of [false,true]) for(const choice of ["off","member","normal"] as const) {
  it(`dispatches only selected official ${choice} maneuver via shared tactical hook (${phone?"mobile":"desktop"})`,()=>{
    const actor=makeActor();
    const small=makeCombatant({id:"small",name:"Pequeno QA",team:"monsters",kind:"monster",position:{x:3,y:2},abilities:{str:10,dex:10,con:10,int:10,wis:10,cha:10},hp:90,bab:1,attacks:[]});
    const combat=startCombat({seed:9,party:[actor],monsters:[small],map:{width:8,height:8,walls:[]}});
    const onAction=vi.fn();
    const {result}=renderHook(()=>useTacticalControls({combat,actor,legal,ownTurn:true,canActNow:true,busy:false,presenting:false,phone,hasPendingAoo:false,canReactAoo:false,onAction}));
    act(()=>{result.current.setMode("attack");result.current.naturalManeuver.setChoice(choice);});
    expect(result.current.targets.map(t=>t.id)).toContain("small");
    act(()=>{result.current.handleToken("small")});
    expect(onAction).toHaveBeenCalledWith({...({off,member,normal:attack}[choice]),sequenceCursor:0});
  });
}
