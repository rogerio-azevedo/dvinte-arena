// @vitest-environment jsdom
import {cleanup,fireEvent,render,screen} from "@testing-library/react";
import {afterEach,describe,expect,it,vi} from "vitest";
import {applyEconomyCommand} from "@/lib/server/economy";
import {equipItemByInstance} from "@/lib/game/inventory";
import {startArenaCombat,startTacticalScenarioCombat} from "@/lib/game/arena-session";
import {createLocalRoundContext,continueLocalRoundContext,commitLocalRoundContext,restoreLocalRoundContext,LOCAL_ROUND_ITEM_JOURNAL} from "@/lib/game/local-round-items";
import {applyAction,getLegalActions} from "@/lib/rules/combat/engine";
import type {CharacterBuild,CombatState} from "@/lib/rules/types";
import {MajorCloakControl} from "./MajorCloakControl";
afterEach(()=>{cleanup();window.sessionStorage.clear();});
function buildFixture(){
  const base:CharacterBuild={id:"ramza-local-ui",name:"Ramza sintético",raceId:"human",classId:"cleric",level:13,
    alignment:"NB",baseScores:{str:14,dex:10,con:14,int:10,wis:17,cha:16},levelScores:{wis:3},
    skillRanks:{concentration:16},feats:["toughness"],weaponId:"mace",armorId:"full-plate",shieldId:"heavy-steel",
    gear:{},spells:["polymorph"],xp:78000,goldCp:15000000};
  const b=applyEconomyCommand(base,{action:"buy",itemId:"cloak-of-displacement-major",quantity:1});
  if(!b.ok||!b.ledgerEntry?.instanceId)throw new Error(b.ok?"missing cloak":b.error);
  const e=equipItemByInstance(b.build,{instanceId:b.ledgerEntry.instanceId,slot:"shoulders"});
  if(!e.ok)throw new Error(e.error);
  return {build:e.build,instanceId:b.ledgerEntry.instanceId};
}
function forceTurn(s:CombatState,id:string){return {...s,turnIndex:s.initiative.findIndex(i=>i.id===id)};}
const owner=(s:CombatState)=>s.combatants.find(c=>c.id==="ramza-local-ui")!;
describe("Manto no host Arena Local/Sandbox e controle de ação",()=>{
  it("tactical host UI owner can activate, shows daily rounds, exact legal action, no extra actions",()=>{
    const {build,instanceId}=buildFixture();
    const context=createLocalRoundContext([build],window.sessionStorage,"run-1","enc-1")!;
    expect(context.ledgers[instanceId]?.chargedRoundIds).toEqual([]);
    let s=forceTurn(startTacticalScenarioCombat({scenarioId:"wolf-pack",builds:[build],seed:7001,autoMonsters:false,
      roundItemContext:context}).combat,build.id);
    let actor=owner(s);
    const onAction=vi.fn();
    const ui=render(<MajorCloakControl combat={s} actor={actor} legal={getLegalActions(s,actor.id)} disabled={false} onAction={onAction}/>);
    expect(screen.getByText(/15\/15 rodadas restantes/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button",{name:"Ativar manto"}));
    const command=onAction.mock.calls[0]?.[0];
    expect(command).toMatchObject({type:"major-cloak-command",actorId:actor.id,itemId:instanceId,armed:true});
    s=commitLocalRoundContext(s,applyAction(s,command),window.sessionStorage);actor=owner(s);
    ui.rerender(<MajorCloakControl combat={s} actor={actor} legal={getLegalActions(s,actor.id)} disabled={false} onAction={onAction}/>);
    expect(screen.getByText(/14\/15 rodadas restantes · Ativo/)).toBeTruthy();
    expect((screen.getByRole("button",{name:"Desativar manto"}) as HTMLButtonElement).disabled).toBe(true);
    expect(actor.usedStandard).toBe(true);
    expect(restoreLocalRoundContext(JSON.parse(JSON.stringify(s)),window.sessionStorage,true).roundItemContext).toEqual(s.roundItemContext);
    expect(build.inventoryInstances?.find(i=>i.instanceId===instanceId)?.quantity).toBe(1);
  });
  it("next stage and rematch preserve consumed budget; old snapshot and missing journal fail closed",()=>{
    const {build,instanceId}=buildFixture();
    const initial=createLocalRoundContext([build],window.sessionStorage,"run-1","enc-1")!;
    const s=forceTurn(startArenaCombat({builds:[build],stage:1,seed:7001,autoMonsters:false,roundItemContext:initial}).combat,build.id);
    const a=getLegalActions(s,build.id).find(a=>a.type==="major-cloak-command")!;
    const used=commitLocalRoundContext(s,applyAction(s,a),window.sessionStorage);
    expect(used.roundItemContext?.ledgers[instanceId]?.chargedRoundIds).toHaveLength(1);
    expect(restoreLocalRoundContext(s,window.sessionStorage,true).roundItemContext).toBeUndefined(); // stale full snapshot
    const continued=continueLocalRoundContext(used.roundItemContext,window.sessionStorage,"enc-2")!;
    expect(continued.ledgers[instanceId]?.chargedRoundIds).toHaveLength(1);
    expect(continued.ledgers[instanceId]?.active).toBe(false);
    expect(continued.contextId).toBe("run-1");expect(continued.dayId).toBe(initial.dayId);
    const next=forceTurn(startArenaCombat({builds:[build],stage:2,seed:7002,autoMonsters:false,roundItemContext:continued}).combat,build.id);
    expect(next.roundItemContext?.ledgers[instanceId]?.chargedRoundIds).toHaveLength(1);
    window.sessionStorage.removeItem(LOCAL_ROUND_ITEM_JOURNAL);
    expect(restoreLocalRoundContext(next,window.sessionStorage,true).roundItemContext).toBeUndefined();
    expect(continueLocalRoundContext(next.roundItemContext,window.sessionStorage,"enc-3")).toBeUndefined();
  });
  it("regular Arena Local has no host context; disabled UI and no global writeback",()=>{
    const {build}=buildFixture();
    const s=forceTurn(startArenaCombat({builds:[build],stage:1,seed:7001,autoMonsters:false}).combat,build.id);
    expect(s.roundItemContext).toBeUndefined();expect(getLegalActions(s,build.id).some(a=>a.type==="major-cloak-command")).toBe(false);
    const onAction=vi.fn();render(<MajorCloakControl combat={s} actor={owner(s)} legal={getLegalActions(s,build.id)} disabled={false} onAction={onAction}/>);
    expect(screen.getByText("Sem reserva diária verificada")).toBeTruthy();
    fireEvent.click(screen.getByRole("button",{name:"Ativar manto"}));expect(onAction).not.toHaveBeenCalled();
  });
  it("quota/write failure disables prepared or continuing capability and never resets a stale journal",()=>{
    const {build}=buildFixture();
    const bad={getItem:()=>null,setItem:()=>{throw Error("quota");},removeItem:()=>{}};
    expect(createLocalRoundContext([build],bad,"run-a","enc-a")).toBeUndefined();
    const context=createLocalRoundContext([build],window.sessionStorage,"run-a","enc-a")!;
    const s=forceTurn(startArenaCombat({builds:[build],stage:1,seed:7001,autoMonsters:false,roundItemContext:context}).combat,build.id);
    const a=getLegalActions(s,build.id).find(a=>a.type==="major-cloak-command")!;
    const noWrite={getItem:(key:string)=>window.sessionStorage.getItem(key),setItem:()=>{throw Error("quota");},removeItem:()=>{}};
    const rejected=commitLocalRoundContext(s,applyAction(s,a),noWrite);
    expect(rejected.roundItemContext).toBeUndefined();
    expect(rejected.actionLog).toEqual(s.actionLog);
    expect(owner(rejected).usedStandard).toBe(owner(s).usedStandard);
    expect(continueLocalRoundContext(context,noWrite,"enc-b")).toBeUndefined();
  });
});
