// @vitest-environment jsdom
import {cleanup,fireEvent,render,screen} from "@testing-library/react";
import {afterEach,describe,expect,it,vi} from "vitest";
import {EnlargeSelfGmPanel,EnlargeSelfOwnerPanel} from "./EnlargeSelfPanel";
afterEach(cleanup);
describe("Mesa Aumentar Pessoa authenticated request controls",()=>{
 const view={actorId:"owner",canRequestCast:true,canRequestCancel:false,dismissEffectIds:[],requestPending:false};
 it("requests exact D1, never direct cast; pending hides new request",()=>{
  const send=vi.fn(async()=>true);
  const {rerender}=render(<EnlargeSelfOwnerPanel view={view} busy={false} onSend={send}/>);
  fireEvent.click(screen.getByRole("button",{name:"Solicitar conjuração"}));
  expect(send).toHaveBeenCalledWith({type:"enlarge_self_request",actorId:"owner",operation:{kind:"cast",preparedEntryId:"prep:cleric:1:dom:enlarge-person"}});
  rerender(<EnlargeSelfOwnerPanel view={{...view,requestPending:true}} busy={false} onSend={send}/>);
  expect(screen.getByRole("status").textContent).toMatch(/aguardando/);
  expect(screen.queryByRole("button")).toBeNull();
 });
 it("requests cancellation and specific dismissal; GM only sees approve/refuse operation",()=>{
  const send=vi.fn(async()=>true);
  render(<EnlargeSelfOwnerPanel view={{...view,canRequestCast:false,canRequestCancel:true,dismissEffectIds:["effect"]}} busy={false} onSend={send}/>);
  fireEvent.click(screen.getByRole("button",{name:"Solicitar interrupção"}));
  fireEvent.click(screen.getByRole("button",{name:/Solicitar dispensa/}));
  expect(send.mock.calls).toEqual([[{type:"enlarge_self_request",actorId:"owner",operation:{kind:"cancel"}}],[{type:"enlarge_self_request",actorId:"owner",operation:{kind:"dismiss",effectId:"effect"}}]]);
  cleanup();
  render(<EnlargeSelfGmPanel request={{requestId:"request",actorName:"Ramza QA",operation:{kind:"cancel"}}} busy={false} onSend={send}/>);
  fireEvent.click(screen.getByRole("button",{name:"Aprovar interrupção"}));
  fireEvent.click(screen.getByRole("button",{name:"Recusar pedido"}));
  expect(send.mock.calls.slice(-2)).toEqual([[{type:"enlarge_self_decide",requestId:"request",approve:true}],[{type:"enlarge_self_decide",requestId:"request",approve:false}]]);
 });
});
