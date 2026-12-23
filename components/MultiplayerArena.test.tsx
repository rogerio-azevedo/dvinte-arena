/** @vitest-environment jsdom */
import { cleanup, render, screen, act, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { useEffect, useState } from "react";
import { MultiplayerArena } from "./MultiplayerArena";
import type { CombatState } from "@/lib/rules/types";

const mocks=vi.hoisted(()=>({mounted:0,source:null as {onmessage:(()=>void)|null}|null}));
vi.mock("next/navigation",()=>({useRouter:()=>({push:vi.fn()})}));
vi.mock("@/lib/client/characters",()=>({refreshCharacters:vi.fn()}));
vi.mock("./ArenaClient",()=>({
 ArenaClient:({combat,skipInitialPlayback}:{combat:CombatState,skipInitialPlayback:boolean})=>{
  const [mount]=useState(()=>++mocks.mounted);
  useEffect(()=>{},[]);
  return <div data-testid="arena-view">{mount}:{combat.log.length}:{skipInitialPlayback?"skip":"replay"}</div>;
 }
}));
class MockSource {
 onmessage: (()=>void)|null=null;
 close=vi.fn();
 constructor(){mocks.source=this}
}
function body(version:number,logCount:number) {
 return {id:"qa",title:"QA PvP",stage:1,mode:"pvp",builds:[],version,you:"synthetic",
 combat:{status:"active",seed:1,combatants:[],log:Array.from({length:logCount},()=>({type:"turn"}))}};
}
let payload=body(1,5);
beforeEach(()=>{
 mocks.mounted=0; payload=body(1,5);
 vi.stubGlobal("EventSource",MockSource);
 vi.stubGlobal("fetch",vi.fn(async()=>({ok:true,json:async()=>payload})));
});
afterEach(()=>{cleanup();vi.unstubAllGlobals();});
test("PvP page joins mid-fight without replay, animates contiguous snapshots and remounts only after gap/reconnect",async()=>{
 render(<MultiplayerArena arenaId="qa"/>);
 await waitFor(()=>expect(screen.getByTestId("arena-view").textContent).toBe("1:5:skip"));
 async function update(version:number,logs:number){
  payload=body(version,logs);
  await act(async()=>mocks.source!.onmessage!());
 }
 await update(2,7);
 expect(screen.getByTestId("arena-view").textContent).toBe("1:7:skip");
 await update(2,7);
 expect(screen.getByTestId("arena-view").textContent).toBe("1:7:skip");
 await update(5,16);
 expect(screen.getByTestId("arena-view").textContent).toBe("2:16:skip");
 await update(6,18);
 expect(screen.getByTestId("arena-view").textContent).toBe("2:18:skip");
 await act(async()=>window.dispatchEvent(new Event("offline")));
 payload=body(7,23);
 await act(async()=>window.dispatchEvent(new Event("online")));
 expect(screen.getByTestId("arena-view").textContent).toBe("3:23:skip");
 await update(8,25);
 expect(screen.getByTestId("arena-view").textContent).toBe("3:25:skip");
});
