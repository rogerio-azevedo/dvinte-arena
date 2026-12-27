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
});
