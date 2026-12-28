/** @vitest-environment jsdom */
import { cleanup,fireEvent,render,screen } from "@testing-library/react";
import { afterEach,describe,expect,it,vi } from "vitest";
import { AlignWeaponControl } from "./AlignWeaponControl";
import { createLocalAlignFixture } from "@/lib/game/local-align-weapon.test-fixture";
import { getLegalActions,applyAction } from "@/lib/rules/combat/engine";
import { startLocalAlignWeaponPilot,restoreLocalAlignWeaponPilot,commitLocalAlignWeaponPilot,commitLocalEquipmentPilots,LOCAL_ALIGN_WEAPON_JOURNAL } from "@/lib/game/local-align-weapon";
import {LOCAL_ROUND_ITEM_JOURNAL} from "@/lib/game/local-round-items";
afterEach(()=>{cleanup();window.sessionStorage.clear();});
describe("Alinhar Arma owner control",()=>{
  it("asks explicit instance, slot and pole, never defaults or offers evil",()=>{
    const f=createLocalAlignFixture();
    const combat=startLocalAlignWeaponPilot(f.state,[f.build],window.sessionStorage,"local-align-ui");
    const actor=combat.combatants.find(c=>c.id===f.actor.id)!;
    const legal=getLegalActions(combat,actor.id);
    const onAction=vi.fn();
    render(<AlignWeaponControl combat={combat} actor={actor} legal={legal} onAction={onAction} disabled={false}/>);
    const button=screen.getByRole("button",{name:"Conjurar Alinhar Arma"}) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Arma empunhada"),{target:{value:f.instanceId}});
    expect(button.disabled).toBe(true);
    const entries=combat.alignWeaponLocalEligibleEntries![actor.id]!;
    fireEvent.change(screen.getByLabelText("Preparo Normal"),{target:{value:entries[1]}});
    expect(screen.queryByRole("option",{name:"Mal"})).toBeNull();
    fireEvent.change(screen.getByLabelText("Tendência da arma"),{target:{value:"good"}});
    expect(button.disabled).toBe(false);
    fireEvent.click(button);
    const action=onAction.mock.calls[0]![0];
    expect(action).toMatchObject({spellId:"align-weapon",targetWeaponInstanceId:f.instanceId,preparedEntryId:entries[1],weaponAlignment:"good"});
    const after=commitLocalAlignWeaponPilot(combat,applyAction(combat,action),window.sessionStorage);
    const next=after.combatants.find(c=>c.id===actor.id)!;
    expect(next.preparedEntries?.find(e=>e.entryId===entries[1])?.spent).toBe(true);
    expect(restoreLocalAlignWeaponPilot(after,window.sessionStorage,true).alignWeaponPilot).toBe(true);
    expect(restoreLocalAlignWeaponPilot(combat,window.sessionStorage,true).alignWeaponPilot).toBeUndefined();
    expect(restoreLocalAlignWeaponPilot(after,window.sessionStorage,false).alignWeaponPilot).toBeUndefined();
  });
  it("storage failure rejects entire cast, gate disabled, not a free slot",()=>{
    const f=createLocalAlignFixture();
    const combat=startLocalAlignWeaponPilot(f.state,[f.build],window.sessionStorage,"local-align-ui");
    const actor=combat.combatants.find(c=>c.id===f.actor.id)!;
    const action=getLegalActions(combat,actor.id).find(a=>a.spellId==="align-weapon"&&a.weaponAlignment==="good")!;
    const next=applyAction(combat,action);
    const storage={getItem:(key:string)=>window.sessionStorage.getItem(key),setItem:()=>{throw Error("quota");},removeItem:()=>{}};
    const rejected=commitLocalAlignWeaponPilot(combat,next,storage);
    expect(rejected.alignWeaponPilot).toBeUndefined();
    expect(rejected.combatants.find(c=>c.id===actor.id)?.activeEffects?.some(e=>e.alignedWeapon)).not.toBe(true);
    expect(getLegalActions(rejected,actor.id).some(a=>a.spellId==="align-weapon")).toBe(false);
  });
});

it("never provisions suggested slots, duplicate physical copies or invalid normal cap",()=>{
  const f=createLocalAlignFixture();
  const suggested={...f.build,grimoire:undefined};
  expect(startLocalAlignWeaponPilot(f.state,[suggested],window.sessionStorage,"no-explicit").alignWeaponPilot).toBeUndefined();
  const duplicate={...f.actor,id:"copy-actor"};
  const duplicateState={...f.state,combatants:[...f.state.combatants,duplicate]};
  expect(startLocalAlignWeaponPilot(duplicateState,[f.build],window.sessionStorage,"duplicate-item").alignWeaponPilot).toBeUndefined();
  const capState=structuredClone(f.state);
  const actor=capState.combatants.find(c=>c.id===f.actor.id)!;
  actor.casterProgressions!.find(p=>p.listId==="cleric")!.baseSlotsPerDay[2]=0;
  // WIS bonus may grant one C2 slot (WIS 17); never authorize second over-cap.
  const valid=startLocalAlignWeaponPilot(capState,[f.build],window.sessionStorage,"cap-check");
  expect(valid.alignWeaponLocalEligibleEntries?.[actor.id]?.length??0).toBeLessThan(2);
});


it("when both local pilots coexist, failure of second journal abandons both without partial combat action",()=>{
  const f=createLocalAlignFixture();
  const combat=startLocalAlignWeaponPilot(f.state,[f.build],window.sessionStorage,"combined-pilots");
  combat.roundItemContext={contextId:"training",dayId:"day1",encounterId:"enc1",ledgers:{cloak:{itemId:"cloak-of-displacement-major",instanceId:"cloak",contextId:"training",dayId:"day1",chargedRoundIds:[],active:false,activeWearerId:null}}};
  window.sessionStorage.setItem(LOCAL_ROUND_ITEM_JOURNAL,JSON.stringify(combat.roundItemContext));
  const action=getLegalActions(combat,f.actor.id).find(a=>a.spellId==="align-weapon"&&a.weaponAlignment==="good")!;
  const proposed=applyAction(combat,action);
  // Isolate a boundary where the round journal has advanced, then the spell journal write fails.
  proposed.roundItemContext!.ledgers.cloak={...proposed.roundItemContext!.ledgers.cloak!,chargedRoundIds:["enc1-paid"]};
  const storage={getItem:(key:string)=>window.sessionStorage.getItem(key),setItem:(key:string,value:string)=>{if(key===LOCAL_ALIGN_WEAPON_JOURNAL)throw Error("quota");window.sessionStorage.setItem(key,value);},removeItem:(key:string)=>window.sessionStorage.removeItem(key)};
  const rejected=commitLocalEquipmentPilots(combat,proposed,storage);
  expect(rejected.alignWeaponPilot).toBeUndefined();expect(rejected.roundItemContext).toBeUndefined();
  expect(rejected.actionLog).toEqual(combat.actionLog);
  expect(rejected.combatants.find(c=>c.id===f.actor.id)?.activeEffects?.some(e=>e.alignedWeapon)).not.toBe(true);
  expect(JSON.parse(window.sessionStorage.getItem(LOCAL_ROUND_ITEM_JOURNAL)!).ledgers.cloak.chargedRoundIds).toEqual(["enc1-paid"]);
});
