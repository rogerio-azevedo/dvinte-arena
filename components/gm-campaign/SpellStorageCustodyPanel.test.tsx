// @vitest-environment jsdom
import {describe,it,expect,vi,afterEach} from "vitest";
import {render,screen,fireEvent,cleanup} from "@testing-library/react";
import {SpellStorageCustodyPanel} from "./SpellStorageCustodyPanel";
afterEach(cleanup);
describe("Spell Storing custody panel",()=>{
 it("requests exact charged item and explicit receiver; no sale or transfer happens on selection",()=>{
  const onSend=vi.fn(async()=>undefined);
  render(<SpellStorageCustodyPanel busy={false} onSend={onSend} view={{items:[{instanceId:"instance",itemName:"Clava",storedSpellNamePt:"Toque Chocante",targets:[{heroId:"ally",name:"Aliado"}]}],requests:[]}}/>);
  fireEvent.change(screen.getByRole("combobox"),{target:{value:"ally"}});expect(onSend).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button",{name:"Pedir transferência com carga"}));expect(onSend).toHaveBeenLastCalledWith({type:"private_spell_storage_custody_request",instanceId:"instance",operation:"transfer",targetHeroId:"ally",acknowledgeCustody:true});
  fireEvent.click(screen.getByRole("button",{name:"Pedir cotação de venda"}));expect(onSend).toHaveBeenLastCalledWith({type:"private_spell_storage_custody_request",instanceId:"instance",operation:"sell",acknowledgeCustody:true});
 });
 it("requester can cancel, receiver/GM can consent, quote is explicit without stored spell origin",()=>{
  const onSend=vi.fn(async()=>undefined),req={requestId:"r",itemName:"Clava",sourceName:"Mago",kind:"transfer" as const,targetName:"Aliado"};
  const {rerender}=render(<SpellStorageCustodyPanel busy={false} onSend={onSend} view={{items:[],requests:[{...req,role:"requester"}]}}/>);
  expect(screen.queryByRole("button",{name:"Aceitar a arma carregada"})).toBeNull();
  fireEvent.click(screen.getByRole("button",{name:"Cancelar pedido"}));expect(onSend).toHaveBeenLastCalledWith({type:"private_spell_storage_custody_decide",requestId:"r",approve:false});
  rerender(<SpellStorageCustodyPanel busy={false} onSend={onSend} view={{items:[],requests:[{...req,role:"recipient"}]}}/>);
  fireEvent.click(screen.getByRole("button",{name:"Aceitar a arma carregada"}));expect(onSend).toHaveBeenLastCalledWith({type:"private_spell_storage_custody_decide",requestId:"r",approve:true});
  rerender(<SpellStorageCustodyPanel busy={false} onSend={onSend} view={{items:[],requests:[{...req,kind:"sell",role:"gm",saleCp:200000}]}}/>);
  expect(screen.getByText(/Preço autorizado a confirmar/)).toBeDefined();
  fireEvent.click(screen.getByRole("button",{name:"Confirmar venda e saída da carga"}));expect(onSend).toHaveBeenLastCalledWith({type:"private_spell_storage_custody_decide",requestId:"r",approve:true});
 });
 it("requires a second owner-only explicit acknowledgement, not account deletion",()=>{
  const onSend=vi.fn(async()=>undefined);
  const {rerender}=render(<SpellStorageCustodyPanel busy={false} onSend={onSend} view={{items:[{instanceId:"instance",itemName:"Clava",storedSpellNamePt:"Toque Chocante",targets:[]}],requests:[]}}/>);
  expect(screen.getByText(/não exclui a conta\/ficha automaticamente/)).toBeDefined();
  fireEvent.click(screen.getByRole("button",{name:"Preparar retirada definitiva do item"}));
  expect(onSend).toHaveBeenLastCalledWith({type:"private_spell_storage_custody_request",instanceId:"instance",operation:"account-removal",acknowledgeCustody:true});
  rerender(<SpellStorageCustodyPanel busy={false} onSend={onSend} view={{items:[],requests:[{requestId:"r",itemName:"Clava",sourceName:"Mago",kind:"account-removal",role:"self-removal"}]}}/>);
  fireEvent.click(screen.getByRole("button",{name:"Confirmo retirada definitiva sem recompensa"}));
  expect(onSend).toHaveBeenLastCalledWith({type:"private_spell_storage_custody_decide",requestId:"r",approve:true});
 });
});
