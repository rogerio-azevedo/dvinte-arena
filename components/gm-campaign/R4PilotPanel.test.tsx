// @vitest-environment jsdom
import {render,screen,fireEvent,within,waitFor,cleanup} from "@testing-library/react";
import {describe,it,expect,vi,afterEach} from "vitest";
import {R4GmPilotPanel,R4OwnerPilotPanel} from "./R4PilotPanel";
afterEach(cleanup);
describe("R4 Mesa pilot panels",()=>{
 it("owner sees generic manual state or exact preparation and submits only canonical command",async()=>{
  const onSend=vi.fn().mockResolvedValue({ok:true}),onStarted=vi.fn();
  const {rerender}=render(<R4OwnerPilotPanel view={{entries:[],pending:false}} busy={false} onSend={onSend}/>);
  expect(screen.queryByRole("button")).toBeNull();
  expect(screen.getByRole("status").textContent).toContain("consulte o Mestre");
  rerender(<R4OwnerPilotPanel view={{entries:[{actorId:"own",preparedEntryId:"slot-7",spellId:"dictum",domainRestricted:false}],pending:false}} busy={false} onSend={onSend} onStarted={onStarted}/>);
  fireEvent.click(screen.getByRole("button",{name:"Tentar Dictum · Normal · preparação 1"}));
  await waitFor(()=>expect(onStarted).toHaveBeenCalledOnce());
  expect(onSend).toHaveBeenCalledWith({type:"r4_cast_prepared",actorId:"own",preparedEntryId:"slot-7",spellId:"dictum"});
  rerender(<R4OwnerPilotPanel view={{entries:[{actorId:"own",preparedEntryId:"domain-7",spellId:"dictum",domainRestricted:true}],pending:false}} busy={false} onSend={onSend}/>);
  fireEvent.click(screen.getByRole("button",{name:"Tentar Dictum · Domínio · preparação 1"}));
  await waitFor(()=>expect(onSend).toHaveBeenLastCalledWith({type:"r4_cast_prepared",actorId:"own",preparedEntryId:"domain-7",spellId:"dictum"}));
  rerender(<R4OwnerPilotPanel view={{entries:[],pending:true}} busy={false} onSend={onSend}/>);
  fireEvent.click(screen.getByRole("button",{name:"Interromper conjuração"}));
  expect(onSend).toHaveBeenLastCalledWith({type:"r4_cancel_cast"});
 });
 it("GM cannot guess missing facts; confirmed explicit choices emit only schema fields",()=>{
  const onSend=vi.fn().mockResolvedValue({});
  const view={status:"manual" as const,publicScene:true,actors:[{actorId:"a",name:"Clérigo",alignment:"N",hitDiceCount:15,creatureType:"humanoid"}]};
  const {rerender}=render(<R4GmPilotPanel view={view} revision={9} busy={false} onSend={onSend}/>);
  fireEvent.click(screen.getByRole("button",{name:"Adjudicar fatos da cena"}));
  const submit=screen.getByRole("button",{name:"Confirmar adjudicação"}) as HTMLButtonElement;
  expect(submit.disabled).toBe(true);
  fireEvent.change(screen.getByLabelText(/Plano atual/),{target:{value:"material"}});
  fireEvent.change(screen.getByLabelText("Plano transitivo?"),{target:{value:"no"}});
  const a=within(screen.getByText("Clérigo").closest("details")!);
  fireEvent.change(a.getByLabelText("Plano natal"),{target:{value:"material"}});
  for(const [label,value] of [["Extraplanar aqui?","no"],["Ouve naturalmente?","yes"],["Fala naturalmente?","yes"],["Possui atributo Força?","yes"]])fireEvent.change(a.getByLabelText(label!),{target:{value}});
  fireEvent.click(a.getByLabelText(/Confirmei a lista/));
  fireEvent.click(a.getByLabelText(/Verifiquei todos/));
  fireEvent.click(screen.getByLabelText(/Habilitar piloto/));
  expect(submit.disabled).toBe(true);
  fireEvent.click(screen.getByLabelText(/Como Mestre/));
  expect(submit.disabled).toBe(true);
  fireEvent.click(screen.getByLabelText(/Autorizo a elegibilidade pública/));
  fireEvent.click(screen.getByLabelText(/Como Mestre/));
  expect(submit.disabled).toBe(false);
  fireEvent.click(submit);
  expect(onSend).toHaveBeenCalledWith({type:"gm_set_r4_scene_facts",facts:expect.objectContaining({allowWordPilot:true,publicPilotEligibilityConsent:true,currentPlaneId:"material",actors:[expect.objectContaining({actorId:"a",hitDiceCount:15,alignment:"N",creatureType:"humanoid",subtypes:[],canHearNaturally:true})]})});
  rerender(<R4GmPilotPanel key="fresh" view={{...view,status:"confirmed"}} revision={10} busy={false} onSend={onSend}/>);
  fireEvent.click(screen.getByRole("button",{name:"Desativar piloto agora"}));
  expect(onSend).toHaveBeenLastCalledWith({type:"gm_disable_r4_pilot"});
 });
 it("GM does not offer editor in unsupported scene; pending only permits cancel",()=>{
  const onSend=vi.fn();
  const {rerender}=render(<R4GmPilotPanel view={{status:"manual",publicScene:false,actors:[]}} revision={1} busy={false} onSend={onSend}/>);
  expect(screen.queryByRole("button")).toBeNull();
  rerender(<R4GmPilotPanel view={{status:"pending",publicScene:false,actors:[]}} revision={2} busy={false} onSend={onSend}/>);
  expect(screen.getByRole("button",{name:"Interromper conjuração"})).toBeTruthy();
 });
 it("supports explicit per-word GM opt-in and renders all 4 divine words for the authorized owner",async()=>{
  const onGmSend=vi.fn().mockResolvedValue({});
  const view={status:"manual" as const,publicScene:true,preparedWordIds:["dictum","holy-word","blasphemy","word-of-chaos"] as const,actors:[{actorId:"a",name:"Clérigo",alignment:"N",hitDiceCount:15,creatureType:"humanoid"}]};
  const {rerender}=render(<R4GmPilotPanel view={view} revision={11} busy={false} onSend={onGmSend}/>);
  fireEvent.click(screen.getByRole("button",{name:"Adjudicar fatos da cena"}));
  fireEvent.change(screen.getByLabelText(/Plano atual/),{target:{value:"material"}});
  fireEvent.change(screen.getByLabelText("Plano transitivo?"),{target:{value:"no"}});
  const a=within(screen.getByText("Clérigo").closest("details")!);
  fireEvent.change(a.getByLabelText("Plano natal"),{target:{value:"material"}});
  for(const [label,value] of [["Extraplanar aqui?","no"],["Ouve naturalmente?","yes"],["Fala naturalmente?","yes"],["Possui atributo Força?","yes"]])fireEvent.change(a.getByLabelText(label!),{target:{value}});
  fireEvent.click(a.getByLabelText(/Confirmei a lista/));
  fireEvent.click(a.getByLabelText(/Verifiquei todos/));
  fireEvent.click(screen.getByLabelText(/Habilitar piloto/));
  fireEvent.click(screen.getByLabelText(/Autorizo a elegibilidade pública/));
  fireEvent.click(screen.getByLabelText(/Como Mestre/));
  // With preparedWordIds supplied, explicit per-word opt-in starts empty so submit remains disabled until at least 1 word is checked.
  const submit=screen.getByRole("button",{name:"Confirmar adjudicação"}) as HTMLButtonElement;
  expect(submit.disabled).toBe(true);
  fireEvent.click(screen.getByLabelText("Palavra Sagrada"));
  fireEvent.click(screen.getByLabelText("Palavra do Caos"));
  fireEvent.click(screen.getByLabelText(/Como Mestre/));
  expect(submit.disabled).toBe(false);
  fireEvent.click(submit);
  expect(onGmSend).toHaveBeenCalledWith({type:"gm_set_r4_scene_facts",facts:expect.objectContaining({allowWordPilot:true,publicPilotEligibilityConsent:true,allowedWordIds:["holy-word","word-of-chaos"]})});
  rerender(<R4GmPilotPanel key="confirmed-family" view={{...view,status:"confirmed",allowedWordIds:["holy-word","word-of-chaos"]}} revision={12} busy={false} onSend={onGmSend}/>);
  expect(screen.getByRole("status").textContent).toContain("Palavra Sagrada, Palavra do Caos");

  cleanup();
  const onOwnerSend=vi.fn().mockResolvedValue({ok:true}),onStarted=vi.fn();
  render(<R4OwnerPilotPanel view={{pending:false,entries:[
   {actorId:"own",preparedEntryId:"p-dictum",spellId:"dictum",domainRestricted:false},
   {actorId:"own",preparedEntryId:"p-hw",spellId:"holy-word",domainRestricted:true},
   {actorId:"own",preparedEntryId:"p-bl",spellId:"blasphemy",domainRestricted:false},
   {actorId:"own",preparedEntryId:"p-wc",spellId:"word-of-chaos",domainRestricted:true},
  ]}} busy={false} onSend={onOwnerSend} onStarted={onStarted}/>);
  fireEvent.click(screen.getByRole("button",{name:"Tentar Palavra Sagrada · Domínio · preparação 1"}));
  await waitFor(()=>expect(onStarted).toHaveBeenCalledTimes(1));
  expect(onOwnerSend).toHaveBeenLastCalledWith({type:"r4_cast_prepared",actorId:"own",preparedEntryId:"p-hw",spellId:"holy-word"});
  fireEvent.click(screen.getByRole("button",{name:"Tentar Blasfêmia · Normal · preparação 1"}));
  await waitFor(()=>expect(onOwnerSend).toHaveBeenLastCalledWith({type:"r4_cast_prepared",actorId:"own",preparedEntryId:"p-bl",spellId:"blasphemy"}));
  fireEvent.click(screen.getByRole("button",{name:"Tentar Palavra do Caos · Domínio · preparação 1"}));
  await waitFor(()=>expect(onOwnerSend).toHaveBeenLastCalledWith({type:"r4_cast_prepared",actorId:"own",preparedEntryId:"p-wc",spellId:"word-of-chaos"}));
 });
});
