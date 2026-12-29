// @vitest-environment jsdom
import {cleanup,fireEvent,render,screen} from "@testing-library/react";
import {afterEach,expect,it,vi} from "vitest";
import {ActionBar} from "./ActionBar";
import {combatantFromBuild} from "@/lib/game/build-character";
import {generateCharacter} from "@/lib/game/generate-character";
import {applyEconomyCommand} from "@/lib/server/economy";
import {equipItemByInstance} from "@/lib/game/inventory";
import {applyAction,getLegalActions,startCombat} from "@/lib/rules/combat/engine";
import {makeCombatant} from "@/lib/rules/combat/factory";
import type {CombatAction} from "@/lib/rules/types";

afterEach(cleanup);
for(const phone of [false,true])it("Armas menu dispatches exact real training throw, phone="+phone,()=>{
 const base={...generateCharacter({classId:"fighter",raceId:"human",seed:91,level:8}),id:"throw-owner",goldCp:10_000_000};
 const bought=applyEconomyCommand(base,{action:"compose-buy",baseId:"longsword",enhancement:2,masterwork:true,specialAbilityIds:["ability-weap-throwing","ability-weap-returning"]});
 if(!bought.ok||!bought.ledgerEntry?.instanceId)throw Error("fixture purchase");
 const equip=equipItemByInstance(bought.build,{slot:"weapon",instanceId:bought.ledgerEntry.instanceId});
 if(!equip.ok)throw Error("fixture equip");
 const actor=combatantFromBuild(equip.build,{x:2,y:2});
 const foe=makeCombatant({id:"synthetic-foe",name:"Ogro sintético",hp:1000,bab:1,team:"monsters",position:{x:7,y:2},abilities:{str:10,dex:10,con:10,int:10,wis:10,cha:10},attacks:[]});
 const state=startCombat({seed:7001,party:[actor],monsters:[foe],map:{width:12,height:10,walls:[]},rulesVersion:"tactics-v2"});
 state.weaponThrowingPractice=true;state.turnIndex=state.initiative.findIndex(i=>i.id===actor.id);
 const legal=getLegalActions(state,actor.id),throwAction=legal.find(a=>a.type==="throw-weapon")!;
 expect(throwAction.itemId).toBe(bought.ledgerEntry.instanceId);
 const onAction=vi.fn<(action:CombatAction)=>void>();
 render(<ActionBar actor={state.combatants.find(c=>c.id===actor.id)!} legal={legal} mode="attack" spellId={null} hint="Escolha" phone={phone} disabled={false} combatantNames={{[foe.id]:foe.name}} onMode={()=>{}} onSpell={()=>{}} onAction={onAction}/>);
 fireEvent.click(screen.getByRole("button",{name:/^Armas$/}));
 fireEvent.click(screen.getByRole("button",{name:/Arremessar em Ogro sintético/}));
 expect(onAction).toHaveBeenCalledWith(throwAction);
 const next=applyAction(state,onAction.mock.calls[0]![0]);
 expect(next.combatants.find(c=>c.id===actor.id)?.weaponInFlight?.instanceId).toBe(bought.ledgerEntry.instanceId);
});
