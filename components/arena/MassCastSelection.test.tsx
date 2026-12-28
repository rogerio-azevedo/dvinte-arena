// @vitest-environment jsdom
import { afterEach,describe,expect,it,vi } from "vitest";
import { act,cleanup,fireEvent,render,renderHook,screen,within } from "@testing-library/react";
import { ArenaClient } from "@/components/ArenaClient";
import { combatantFromBuild } from "@/lib/game/build-character";
import { makeCombatant } from "@/lib/rules/combat/factory";
import { applyAction,getLegalActions,startCombat } from "@/lib/rules/combat/engine";
import { initialSave,newHero,transition } from "@/lib/server/campaign/rules";
import { onlineInput } from "@/lib/server/campaign/input";
import type { CombatAction,CombatState } from "@/lib/rules/types";
import { useTacticalControls } from "./useTacticalControls";
import { MassCastPicker } from "./MassCastPicker";
import { massCastContext,useMassCastSelection } from "./useMassCastSelection";
const env=vi.hoisted(()=>({phone:false}));
vi.mock("./usePhone",()=>({usePhone:()=>env.phone}));
vi.mock("@/components/ArenaBoard3D",()=>({ArenaBoard3D:({onToken}:{onToken:(id:string)=>void})=><div><button onClick={()=>onToken("cleric-qa")}>Token Ramza QA</button><button onClick={()=>onToken("fighter-qa")}>Token Gunther QA</button></div>}));
vi.mock("@/lib/client/dice-style",()=>({useMyDiceStyle:()=>({style:null})}));
afterEach(()=>{cleanup();env.phone=false;});
const spellId="cure-serious-wounds-mass",now="2026-12-27T12:00:00Z";
function fixture(conversion=false){
  const hero={...newHero({userId:"player-a",classId:"cleric",hero:null},13,"cleric-qa",21),name:"Ramza QA",alignment:"NB" as const,spells:[],grimoire:{preparedSpells:{"cleric:7":[spellId,conversion?"regenerate":spellId]},revision:1},baseScores:{str:10,dex:10,con:18,int:10,wis:24,cha:10}};
  const fighter={...newHero({userId:"player-b",classId:"fighter",hero:null},13,"fighter-qa",22),name:"Gunther QA"};
  const c=combatantFromBuild(hero,{x:3,y:3}),f=combatantFromBuild(fighter,{x:5,y:3});
  const foe=makeCombatant({id:"foe-qa",name:"Orc QA",team:"monsters",position:{x:12,y:8},hp:100,bab:1,abilities:{str:10,dex:10,con:10,int:10,wis:10,cha:10},attacks:[]});
  const combat=startCombat({seed:31,party:[c,f],monsters:[foe],map:{width:15,height:12,walls:[]}});
  combat.turnIndex=combat.initiative.findIndex(e=>e.id===c.id);
  const actor=combat.combatants.find(x=>x.id===c.id)!,ally=combat.combatants.find(x=>x.id===f.id)!;
  actor.hp=10;ally.hp=10;
  const entries=actor.preparedEntries!.filter(e=>e.spellId===spellId);
  const save={...initialSave(hero,{version:1,startingLevel:13,difficulty:"explorer"},now),party:[hero,fighter],phase:"combat" as const,activeCombat:combat,activeCombatVision:null};
  return {combat,actor,ally,entries,save,legal:getLegalActions(combat,actor.id),hero,fighter};
}
function assertHealed(state:CombatState,ids:string[],entryId:string) {
  for(const id of ids)expect(state.combatants.find(c=>c.id===id)!.hp).toBeGreaterThan(10);
  expect(state.log.filter(e=>e.type==="heal"&&ids.includes(e.targetId!)).map(e=>e.targetId).sort()).toEqual([...ids].sort());
  expect(state.combatants.find(c=>c.id==="cleric-qa")!.preparedEntries!.filter(e=>e.spellId===spellId&&e.spent).map(e=>e.entryId)).toEqual([entryId]);
}
describe("Seleção real de Cura em Massa — ArenaClient e Story Coop",()=>{
  it.each([false,true])("desktop/mobile %s: clique mapa + chip seleciona dois alvos, confirmação única entrega targetIds pela API Story",async phone=>{
    env.phone=phone;
    const {combat,actor,ally,entries,hero,fighter,save}=fixture();
    const onAction=vi.fn<(a:CombatAction)=>void>();
    render(<ArenaClient title="Story QA" combat={combat} builds={[hero,fighter]} stage={1} canControl={id=>id===actor.id} onAction={onAction} skipInitialPlayback accessibleTargets sheetContext="story-combat"/>);
    fireEvent.click(screen.getByRole("button",{name:/^Magia/i}));
    fireEvent.click(screen.getByRole("button",{name:/Cura.*Graves.*Massa|Curar.*Graves.*Massa|Cure Serious Wounds,? Mass/i}));
    const group=screen.getByRole("group",{name:"Alvos múltiplos da magia"});
    fireEvent.click(await screen.findByRole("button",{name:"Token Ramza QA"}));
    expect(onAction).not.toHaveBeenCalled();
    expect(within(group).getByRole("button",{name:/Ramza QA/}).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(within(group).getByRole("button",{name:/Gunther QA/}));
    expect(onAction).not.toHaveBeenCalled();
    fireEvent.click(within(group).getByRole("button",{name:/Conjurar \(2\//}));
    expect(onAction).toHaveBeenCalledTimes(1);
    const command={type:"act" as const,action:onAction.mock.calls[0]![0]};
    expect(command.action).toMatchObject({actorId:actor.id,spellId,preparedEntryId:entries[0]!.entryId,targetIds:[actor.id,ally.id]});
    const decoded=onlineInput.parse({key:"00000000-0000-4000-8000-000000000001",sessionId:"00000000-0000-4000-8000-000000000002",expectedRevision:1,command});
    if(!("command" in decoded)||decoded.command.type!=="act")throw Error("payload inválido");
    expect(decoded.command.action.targetIds).toEqual([actor.id,ally.id]);
    const next=transition(save,"player-a",true,{type:"act",action:decoded.command.action},now);
    assertHealed(next.activeCombat!,[actor.id,ally.id],entries[0]!.entryId);
  });
  it("conversão espontânea de cura em massa também exige confirmar e sacrifica só o preparo indicado",()=>{
    const {combat,actor,ally,hero,fighter,save}=fixture(true);
    const onAction=vi.fn<(a:CombatAction)=>void>();
    render(<ArenaClient title="Story QA" combat={combat} builds={[hero,fighter]} stage={1} canControl={id=>id===actor.id} onAction={onAction} skipInitialPlayback accessibleTargets sheetContext="story-combat"/>);
    fireEvent.click(screen.getByRole("button",{name:/^Magia/i}));
    const sacrificed=actor.preparedEntries!.find(e=>e.spellId==="regenerate")!;
    fireEvent.change(screen.getByLabelText("Preparação a perder"),{target:{value:sacrificed.entryId}});
    fireEvent.change(screen.getByLabelText("Cura a conjurar"),{target:{value:spellId}});
    const group=screen.getByRole("group",{name:"Alvos múltiplos da magia"});
    fireEvent.click(within(group).getByRole("button",{name:/Ramza QA/}));
    fireEvent.click(within(group).getByRole("button",{name:/Gunther QA/}));
    expect(onAction).not.toHaveBeenCalled();
    fireEvent.click(within(group).getByRole("button",{name:/Conjurar \(2\//}));
    expect(onAction).toHaveBeenCalledTimes(1);
    const action=onAction.mock.calls[0]![0];expect(action).toMatchObject({type:"convert-cleric-cure",spellId,preparedEntryId:sacrificed.entryId,targetIds:[actor.id,ally.id]});
    const decoded=onlineInput.parse({key:"00000000-0000-4000-8000-000000000001",sessionId:"00000000-0000-4000-8000-000000000002",expectedRevision:1,command:{type:"act",action}});
    if(!("command" in decoded)||decoded.command.type!=="act")throw Error("payload inválido");
    const result=transition(save,"player-a",true,{type:"act",action:decoded.command.action},now).activeCombat!;
    expect(result.combatants.find(c=>c.id===actor.id)!.hp).toBeGreaterThan(10);expect(result.combatants.find(c=>c.id===ally.id)!.hp).toBeGreaterThan(10);
    expect(result.combatants.find(c=>c.id===actor.id)!.preparedEntries!.filter(e=>e.spent).map(e=>e.entryId)).toEqual([sacrificed.entryId]);
  });
  it("Mesa (hook real): um candidato ainda exige confirmação; slot explícito alternativo preservado",()=>{
    const {combat,actor,entries,legal}=fixture();const onAction=vi.fn();
    const hook=renderHook(()=>useTacticalControls({combat,actor,legal:legal.filter(a=>a.spellId!==spellId||a.targetId===actor.id),ownTurn:true,canActNow:true,busy:false,presenting:false,phone:true,hasPendingAoo:false,canReactAoo:false,onAction}));
    act(()=>{hook.result.current.setMode("cast");hook.result.current.handleSpellSelect(spellId,entries[1]!.entryId);});
    act(()=>{hook.result.current.handleToken(actor.id);});expect(onAction).not.toHaveBeenCalled();
    render(<MassCastPicker selection={hook.result.current.massCastSelection!} phone disabled={false} onAction={onAction}/>);
    fireEvent.click(screen.getByRole("button",{name:/Conjurar \(1\//}));
    expect(onAction).toHaveBeenCalledTimes(1);
    const action=onAction.mock.calls[0]![0];expect(action).toMatchObject({preparedEntryId:entries[1]!.entryId,targetIds:[actor.id]});
    const next=applyAction(combat,action);assertHealed(next,[actor.id],entries[1]!.entryId);
  });
  it("dispersão 3D, candidato oculto, troca de slot/turno e modo defensivo sem fallback",()=>{
    const {combat,actor,ally,entries,legal}=fixture();const visibleTargets=[actor,ally];
    const base={combat,actor,legal,visibleTargets,enabled:true,spellId,preparedEntryId:entries[0]!.entryId,defensive:false};
    const onlyActor=massCastContext({...base,visibleTargets:[actor]});expect(onlyActor?.eligible.map(t=>t.id)).toEqual([actor.id]);
    expect(onlyActor?.blockedReason([actor.id],ally.id)).toBe("Alvo indisponível.");
    const moved=structuredClone(combat);moved.combatants.find(c=>c.id===ally.id)!.position={x:10,y:3};
    expect(massCastContext({...base,combat:moved})?.blockedReason([actor.id],ally.id)).toMatch(/distância máxima/);
    const airborne=structuredClone(combat);airborne.combatants.find(c=>c.id===ally.id)!.flight={schemaVersion:1,mode:"flying",elevationFeet:35,headingDeg:0,forwardMovedThisTurnFeet:0,levelFeetSinceDescent:0,straightFeetSinceTurn:0};
    expect(massCastContext({...base,combat:airborne})?.blockedReason([actor.id],ally.id)).toMatch(/distância máxima/);
    const h=renderHook(({input})=>useMassCastSelection(input),{initialProps:{input:base}});
    act(()=>h.result.current.selection!.toggle(actor.id));
    act(()=>h.result.current.selection!.toggle(ally.id));
    expect(h.result.current.selection?.action?.targetIds).toEqual([actor.id,ally.id]);
    act(()=>h.rerender({input:{...base,preparedEntryId:entries[1]!.entryId}}));
    expect(h.result.current.selection?.selectedIds).toEqual([]);
    act(()=>h.rerender({input:{...base,defensive:true}}));
    expect(h.result.current.selection?.action).toBeNull();
  });
});

it.each([false,true])("Metamagia Divina em massa %s: confirma alvos, C3 exato, 7 expulsões apenas uma vez",phone=>{
  env.phone=phone;
  const hero={...newHero({userId:"player-a",classId:"cleric",hero:null},13,"cleric-qa",21),name:"Ramza QA",alignment:"NB" as const,spells:[],
    grimoire:{preparedSpells:{"cleric:3":["vigor-mass-lesser","vigor-mass-lesser"]},revision:1},
    baseScores:{str:10,dex:10,con:18,int:10,wis:24,cha:18},feats:["extend-spell","persistent-spell","divine-metamagic"],divineMetamagicFeatId:"persistent-spell" as const};
  const fighter={...newHero({userId:"player-b",classId:"fighter",hero:null},13,"fighter-qa",22),name:"Gunther QA"};
  const c=combatantFromBuild(hero,{x:3,y:3}),f=combatantFromBuild(fighter,{x:5,y:3});
  const foe=makeCombatant({id:"foe-qa",name:"Orc QA",team:"monsters",position:{x:12,y:8},hp:100,bab:1,abilities:{str:10,dex:10,con:10,int:10,wis:10,cha:10},attacks:[]});
  const combat=startCombat({seed:31,party:[c,f],monsters:[foe],map:{width:15,height:12,walls:[]}});
  combat.turnIndex=combat.initiative.findIndex(e=>e.id===c.id);
  const actor=combat.combatants.find(x=>x.id===c.id)!;
  actor.turnUndeadRemaining=9;actor.turnUndeadMax=9;actor.turnUndeadSpent=0;
  actor.divineMetamagicFeatId="persistent-spell";
  const entries=actor.preparedEntries!.filter(e=>e.spellId==="vigor-mass-lesser");expect(entries).toHaveLength(2);
  const onAction=vi.fn<(a:CombatAction)=>void>();
  render(<ArenaClient title="Story QA" combat={combat} builds={[hero,fighter]} stage={1} canControl={id=>id===actor.id} onAction={onAction} skipInitialPlayback accessibleTargets sheetContext="story-combat"/>);
  fireEvent.click(screen.getByRole("button",{name:/^Magia/i}));
  const groups=screen.getAllByRole("group",{name:"Alvos múltiplos da magia"});expect(groups).toHaveLength(2);
  const group=groups[1]!;
  fireEvent.click(within(group).getByRole("button",{name:/Ramza QA/}));
  fireEvent.click(within(group).getByRole("button",{name:/Gunther QA/}));
  expect(onAction).not.toHaveBeenCalled();
  fireEvent.click(within(group).getByRole("button",{name:/Conjurar \(2\/6\)/}));
  expect(onAction).toHaveBeenCalledTimes(1);
  const action=onAction.mock.calls[0]![0];
  expect(action).toMatchObject({actorId:actor.id,spellId:"vigor-mass-lesser",preparedEntryId:entries[1]!.entryId,targetIds:[actor.id,f.id],metamagic:{featId:"persistent-spell",paidWithDmm:true}});
  const next=applyAction(combat,action),caster=next.combatants.find(x=>x.id===actor.id)!;
  expect(caster.turnUndeadRemaining).toBe(2);
  expect(caster.preparedEntries!.filter(e=>e.spent).map(e=>e.entryId)).toEqual([entries[1]!.entryId]);
  for(const id of [actor.id,f.id])expect(next.combatants.find(c=>c.id===id)!.activeEffects?.find(e=>e.effectSpecId==="spell:vigor-mass-lesser")).toMatchObject({fastHealing:1,durationRounds:14400,isPersistentSpell:true});
});
