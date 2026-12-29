// @vitest-environment jsdom
import {describe,it,expect,vi} from "vitest";
import {render,screen,fireEvent} from "@testing-library/react";
import {SpellStoragePilotPanel} from "./SpellStoragePilotPanel";

describe("private Spell Storage Mesa panel",()=>{
 it("owner requests exact occurrence and cannot bypass GM",()=>{
  const onSend=vi.fn(async()=>undefined);
  const view={kind:"owner" as const,actorId:"a",instanceId:"i",storedSpellNamePt:null,requestPending:false,preparedEntryIds:["one","two"],targets:[]};
  const {rerender}=render(<SpellStoragePilotPanel view={view} busy={false} onSend={onSend}/>);
  fireEvent.click(screen.getByRole("button",{name:/C1 #2/}));
  expect(onSend).toHaveBeenCalledWith({type:"private_spell_storage_request",actorId:"a",instanceId:"i",preparedEntryId:"two"});
  rerender(<SpellStoragePilotPanel view={{...view,requestPending:true}} busy={false} onSend={onSend}/>);
  expect(screen.queryByRole("button",{name:/Pedir carga/})).toBeNull();
  expect(screen.getByText("Aguardando autorização do Mestre.")).toBeDefined();
 });
 it("requires an explicit GM opt-in, exposes safe disable with stored charge draining",()=>{
  const onSend=vi.fn(async()=>undefined);
  const {rerender}=render(<SpellStoragePilotPanel view={{kind:"gm",requests:[],policy:{enabled:false,canEnable:true,draining:false}}} busy={false} onSend={onSend}/>);
  fireEvent.click(screen.getByRole("button",{name:"Habilitar piloto nesta campanha"}));expect(onSend).toHaveBeenCalledWith({type:"private_spell_storage_policy_set",enabled:true,acknowledgeRestrictions:true});
  rerender(<SpellStoragePilotPanel view={{kind:"gm",requests:[],policy:{enabled:true,canEnable:true,draining:false}}} busy={false} onSend={onSend}/>);
  fireEvent.click(screen.getByRole("button",{name:"Desativar novas cargas"}));expect(onSend).toHaveBeenCalledWith({type:"private_spell_storage_policy_set",enabled:false,acknowledgeRestrictions:true});
 });
 it("GM sees only request and approves, owner attacks then chooses discharge or RM",()=>{
  const onSend=vi.fn(async()=>undefined);
  const {rerender}=render(<SpellStoragePilotPanel view={{kind:"gm",requests:[{requestId:"r",heroName:"QA"}]}} busy={false} onSend={onSend}/>);
  fireEvent.click(screen.getByRole("button",{name:"Autorizar carga"}));expect(onSend).toHaveBeenCalledWith({type:"private_spell_storage_decide",requestId:"r",approve:true});
  const base={kind:"owner" as const,actorId:"a",instanceId:"i",storedSpellNamePt:"Toque Chocante",requestPending:false,preparedEntryIds:[],targets:[{id:"t",name:"Orc QA"}]};
  rerender(<SpellStoragePilotPanel view={base} busy={false} onSend={onSend}/>);
  fireEvent.click(screen.getByRole("button",{name:/Atacar com arma armazenadora/}));expect(onSend).toHaveBeenCalledWith({type:"private_spell_storage_strike",actorId:"a",instanceId:"i",targetId:"t"});
  rerender(<SpellStoragePilotPanel view={{...base,hitId:"h"}} busy={false} onSend={onSend}/>);
  fireEvent.click(screen.getByRole("button",{name:"Descarregar Toque Chocante"}));expect(onSend).toHaveBeenCalledWith({type:"private_spell_storage_strike_decide",instanceId:"i",hitId:"h",approve:true});
  rerender(<SpellStoragePilotPanel view={{...base,hitId:"h",rollId:"rm"}} busy={false} onSend={onSend}/>);
  expect(screen.queryByRole("button",{name:"Manter carga"})).toBeNull();
  fireEvent.click(screen.getByRole("button",{name:"Rolar RM da arma"}));expect(onSend).toHaveBeenCalledWith({type:"private_spell_storage_sr_roll",instanceId:"i",hitId:"h",rollId:"rm"});
 });
});
