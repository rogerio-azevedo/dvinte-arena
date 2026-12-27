// @vitest-environment jsdom
import {render,screen,fireEvent,waitFor,cleanup} from "@testing-library/react";
import {describe,it,expect,vi,afterEach} from "vitest";
import {SnaGmPilotPanel,SnaOwnerPilotPanel} from "./SnaPilotPanel";
import {isSnaMesaTestPilotEnabled} from "@/lib/game/gm-campaign/sna-pilot-contract";
afterEach(cleanup);
describe("SNA test-only Mesa panel",()=>{
 it("owner exact normal C1 preparation, one explicit selection and valid cell; no actor/source/clock",async()=>{
  const onSend=vi.fn().mockResolvedValue({ok:true});
  const {rerender}=render(<SnaOwnerPilotPanel view={{stage:"manual",entries:[],placements:[]}} busy={false} onSend={onSend}/>);
  expect(screen.queryByRole("button")).toBeNull();
  rerender(<SnaOwnerPilotPanel view={{stage:"ready",entries:[{preparedEntryId:"exact-A",normalIndex:1},{preparedEntryId:"exact-B",normalIndex:2}],placements:[]}} busy={false} onSend={onSend}/>);
  fireEvent.click(screen.getByRole("button",{name:/preparação 2/}));
  await waitFor(()=>expect(onSend).toHaveBeenCalledWith({type:"sna_cast_prepared",preparedEntryId:"exact-B"}));
  rerender(<SnaOwnerPilotPanel view={{stage:"placement",entries:[],placements:[{x:3,y:4},{x:4,y:4}]}} busy={false} onSend={onSend}/>);
  const button=screen.getByRole("button",{name:"Confirmar posição do lobo"}) as HTMLButtonElement;
  expect(button.disabled).toBe(true);
  fireEvent.change(screen.getByRole("combobox"),{target:{value:"4,4"}});
  expect(button.disabled).toBe(false);fireEvent.click(button);
  await waitFor(()=>expect(onSend).toHaveBeenLastCalledWith({type:"sna_complete_wolf",cell:{x:4,y:4}}));
  rerender(<SnaOwnerPilotPanel view={{stage:"placement",entries:[],placements:[{x:3,y:4}]}} busy={false} onSend={onSend}/>);
  await waitFor(()=>expect(button.disabled).toBe(true)); // stale cell absent, no auto-select
 });
 it("GM explicit consent before enable, no actor selection for step/abandon, independent busy/unsupported",async()=>{
  const onSend=vi.fn().mockResolvedValue({ok:true});
  const base={stage:"manual" as const,enabled:false,canEnable:true,canStep:false,canAbandon:false,natureCandidates:[{actorId:"druid",name:"Druida QA"}]};
  const {rerender}=render(<SnaGmPilotPanel view={base} busy={false} onSend={onSend}/>);
  const button=screen.getByRole("button",{name:"Confirmar piloto de teste"}) as HTMLButtonElement;
  expect(button.disabled).toBe(true);fireEvent.click(screen.getByLabelText(/Confirmo devoção/));expect(button.disabled).toBe(true);
  fireEvent.click(screen.getByLabelText(/Autorizo esta política pública/));expect(button.disabled).toBe(false);
  fireEvent.click(button);await waitFor(()=>expect(onSend).toHaveBeenLastCalledWith({type:"gm_set_sna_scene_facts",facts:{allowWolfPilot:true,terrain:"verified-dry-flat-ground",natureDevotionActorIds:["druid"]}}));
  rerender(<SnaGmPilotPanel view={{...base,stage:"casting",enabled:true,canEnable:false,canStep:true,canAbandon:true}} busy={false} onSend={onSend}/>);
  fireEvent.click(screen.getByRole("button",{name:"Avançar etapa da invocação"}));await waitFor(()=>expect(onSend).toHaveBeenLastCalledWith({type:"sna_host_step"}));
  fireEvent.click(screen.getByRole("button",{name:"Abandonar conjuração"}));await waitFor(()=>expect(onSend).toHaveBeenLastCalledWith({type:"sna_gm_abandon_cast"}));
  rerender(<SnaGmPilotPanel view={{...base,canEnable:false,natureCandidates:[]}} busy={false} onSend={onSend}/>);
  expect(screen.queryByRole("button")).toBeNull();
  expect(isSnaMesaTestPilotEnabled({NODE_ENV:"production",SNA_MESA_TEST_PILOT_ENABLED:"true"})).toBe(false);
 });
 it("expanded SNA/SM opt-in: GM opt-in checkbox, legal source+creature select, authoritative 1d3 roll, multi-cell <=30ft placement, and (D) dismissal",async()=>{
  const onSend=vi.fn().mockResolvedValue({ok:true});
  const onStarted=vi.fn();
  const {rerender}=render(<SnaGmPilotPanel view={{stage:"manual",enabled:false,canEnable:true,canStep:false,canAbandon:false,natureCandidates:[],expandedAvailable:true}} busy={false} onSend={onSend}/>);
  fireEvent.click(screen.getByLabelText(/Autorizar seleção ampliada/));
  fireEvent.click(screen.getByLabelText(/Autorizo esta política pública/));
  fireEvent.click(screen.getByRole("button",{name:"Confirmar piloto de teste"}));
  await waitFor(()=>expect(onSend).toHaveBeenLastCalledWith({type:"gm_set_sna_scene_facts",facts:{allowWolfPilot:true,terrain:"verified-dry-flat-ground",natureDevotionActorIds:[],allowExpandedSummons:true}}));

  rerender(<SnaOwnerPilotPanel view={{
   stage:"ready",entries:[],placements:[],expandedEnabled:true,
   sources:[{
    sourceKey:"spontaneous-slot:sorcerer:summon-monster-ii:2:0",
    spellId:"summon-monster-ii",spellNamePt:"Invocar Criaturas II",family:"monster",circle:2,spellSource:"sorcerer",
    mode:"spontaneous-slot",spontaneousCircle:2,labelPt:"Invocar Criaturas II · Espontânea · 2º círculo",
    options:[
     {optionKey:"fiendish-wolf",optionTier:2,labelPt:"Lobo infernal",count:"one",template:"fiendish"},
     {optionKey:"fiendish-dire-rat",optionTier:1,labelPt:"Rato atroz infernal",count:"d3",template:"fiendish"},
    ],
   }],
  }} busy={false} onSend={onSend} onStarted={onStarted}/>);
  const startBtn=screen.getByRole("button",{name:"Iniciar conjuração (1 rodada completa)"}) as HTMLButtonElement;
  expect(startBtn.disabled).toBe(true);
  fireEvent.change(screen.getByLabelText("Fonte de conjuração"),{target:{value:"spontaneous-slot:sorcerer:summon-monster-ii:2:0"}});
  expect(startBtn.disabled).toBe(true);
  fireEvent.change(screen.getByLabelText("Criatura da lista oficial"),{target:{value:"1:fiendish-dire-rat"}});
  expect(startBtn.disabled).toBe(false);
  fireEvent.click(startBtn);
  await waitFor(()=>expect(onSend).toHaveBeenLastCalledWith({
   type:"sna_cast_prepared",spellId:"summon-monster-ii",optionKey:"fiendish-dire-rat",optionTier:1,spontaneousCircle:2,
  }));

  // Count roll stage does not close mobile sheet prematurely.
  onStarted.mockClear();
  rerender(<SnaOwnerPilotPanel view={{
   stage:"placement",entries:[],placements:[],expandedEnabled:true,
   activeCast:{spellNamePt:"Invocar Criaturas II",optionLabelPt:"Rato atroz infernal",count:"d3",needsCountRoll:true},
  }} busy={false} onSend={onSend} onStarted={onStarted}/>);
  fireEvent.click(screen.getByRole("button",{name:"Concluir conjuração e rolar quantidade"}));
  await waitFor(()=>expect(onSend).toHaveBeenLastCalledWith({type:"sna_complete_wolf",rollCount:true}));
  expect(onStarted).not.toHaveBeenCalled();

  // Multi-cell placement enforces exact required count and filters cells > 30 ft away!
  rerender(<SnaOwnerPilotPanel view={{
   stage:"placement",entries:[],placements:[{x:2,y:2},{x:3,y:2},{x:10,y:2}],expandedEnabled:true,
   activeCast:{spellNamePt:"Invocar Criaturas II",optionLabelPt:"Rato atroz infernal",count:"d3",requiredPlacements:2,needsCountRoll:false},
  }} busy={false} onSend={onSend} onStarted={onStarted}/>);
  const confirmMulti=screen.getByRole("button",{name:"Confirmar posições das invocações"}) as HTMLButtonElement;
  expect(confirmMulti.disabled).toBe(true);
  fireEvent.change(screen.getByLabelText("Adicionar célula válida"),{target:{value:"2,2"}});
  fireEvent.click(screen.getByRole("button",{name:"Adicionar"}));
  // Cell (10,2) is 40 ft from (2,2), so it must be excluded from candidate options!
  const optionsAfterFirst=Array.from(screen.getByLabelText("Adicionar célula válida").querySelectorAll("option")).map(o=>o.getAttribute("value"));
  expect(optionsAfterFirst).toContain("3,2");
  expect(optionsAfterFirst).not.toContain("10,2");
  fireEvent.change(screen.getByLabelText("Adicionar célula válida"),{target:{value:"3,2"}});
  fireEvent.click(screen.getByRole("button",{name:"Adicionar"}));
  expect(confirmMulti.disabled).toBe(false);
  fireEvent.click(confirmMulti);
  await waitFor(()=>expect(onSend).toHaveBeenLastCalledWith({type:"sna_complete_wolf",cells:[{x:2,y:2},{x:3,y:2}]}));
  expect(onStarted).toHaveBeenCalledTimes(1);

  // Voluntary SRD (D) dismissal button.
  rerender(<SnaOwnerPilotPanel view={{stage:"manual",entries:[],placements:[],expandedEnabled:true,canDismiss:true}} busy={false} onSend={onSend}/>);
  fireEvent.click(screen.getByRole("button",{name:"Dispensar invocação (ação padrão)"}));
  await waitFor(()=>expect(onSend).toHaveBeenLastCalledWith({type:"sna_complete_wolf",dismiss:true}));
 });
});
