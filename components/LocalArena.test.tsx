/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { currentActor } from "@/lib/rules/combat/engine";
import type { CombatState, CharacterBuild, CombatAction } from "@/lib/rules/types";
import { EncounterEndOverlay } from "./arena/EncounterEndOverlay";
import { LocalArena } from "./LocalArena";

const { push, roster } = vi.hoisted(() => ({push:vi.fn(),roster:[]}));
vi.mock("next/navigation",()=>({useRouter:()=>({push})}));
vi.mock("@/lib/client/characters",()=>({
 EMPTY_CHARACTERS:roster, loadCharacters:()=>roster, subscribeCharacters:()=>()=>{},
 ensureCharacters:vi.fn(),refreshCharacters:vi.fn()
}));
let last: CombatState;
let lastBuilds: CharacterBuild[];
vi.mock("./ArenaClient",()=>({
 ArenaClient:({combat,builds,onAction,onReturn,onRematch,shell}:{
  combat:CombatState; builds:CharacterBuild[];onAction:(action:CombatAction)=>void;
  onReturn:()=>void;onRematch:()=>void;shell:{onExit:()=>void};
 })=>{
  last=combat;lastBuilds=builds;
  return <>
   <button onClick={shell.onExit}>Voltar à seleção</button>
   {combat.status==="active" && <button onClick={()=>{
    const pending=combat.pendingAoo;
    onAction(pending ? {type:"decline-aoo",actorId:pending.reactorId} : {type:"end-turn",actorId:currentActor(combat).id});
   }}>Passar</button>}
   <EncounterEndOverlay combat={combat} builds={builds} xpEach={0} onReturn={onReturn} onRematch={onRematch}/>
  </>;
 }
}));
beforeEach(()=>{vi.useFakeTimers();push.mockClear();});
afterEach(()=>{cleanup();vi.useRealTimers();});
function lose() {
 for(let i=0;i<200 && last.status==="active";i++){
   if(last.pendingAoo || currentActor(last).team==="party") fireEvent.click(screen.getByRole("button",{name:"Passar"}));
   else act(()=>vi.advanceTimersByTime(700));
 }
 expect(last.status).toBe("party_lost");
 expect(screen.getByText("O grupo caiu")).toBeTruthy();
}

test("vertical scenario defeat, rematch with full HP and fresh state, then lobby return clears cached component",()=>{
 render(<LocalArena/>);
 fireEvent.click(screen.getByText("Treino tático avançado (opcional)"));
 fireEvent.click(screen.getByRole("button",{name:/Arena Vertical/}));
 const seed=last.seed;
 const full = last.combatants.filter(c=>c.team==="party").map(c=>c.maxHp);
 const heroes=lastBuilds.map(c=>c.id);
 lose();
 fireEvent.click(screen.getByRole("button",{name:"Revanche"}));
 expect(last.status).toBe("active");
 expect(last.round).toBe(1);
 expect(last.seed).not.toBe(seed);
 expect(last.combatants.filter(c=>c.team==="party").map(c=>c.hp)).toEqual(full);
 expect(lastBuilds.map(c=>c.id)).toEqual(heroes);
 expect(last.combatants.filter(c=>c.team==="party").every(c=>c.conditions.length===0)).toBe(true);
 expect(last.map.terrainLayout?.revision).toBe("arena-vertical-v1");
 lose();
 fireEvent.click(screen.getByRole("button",{name:"Voltar ao lobby"}));
 expect(push).toHaveBeenCalledWith("/lobby");
 // Simulate cached local page surviving navigation: it must already be clean.
 expect(screen.getByRole("heading",{name:"Arena local"})).toBeTruthy();
 expect(screen.queryByText("O grupo caiu")).toBeNull();
 fireEvent.click(screen.getByText("Treino tático avançado (opcional)"));
 fireEvent.click(screen.getByRole("button",{name:/Matilha de Lobos/}));
 expect(last.status).toBe("active");
 expect(last.round).toBe(1);
 expect(last.combatants.filter(c=>c.team==="party").map(c=>c.hp)).toEqual(full);
});
test("leaving interrupted local match returns to selection and starts a different tactical scenario",()=>{
 render(<LocalArena/>);
 fireEvent.click(screen.getByText("Treino tático avançado (opcional)"));
 fireEvent.click(screen.getByRole("button",{name:/Arena Vertical/}));
 fireEvent.click(screen.getByRole("button",{name:"Voltar à seleção"}));
 expect(screen.getByRole("heading",{name:"Arena local"})).toBeTruthy();
 fireEvent.click(screen.getByText("Treino tático avançado (opcional)"));
 fireEvent.click(screen.getByRole("button",{name:/Mímico de Caixote/}));
 expect(last.status).toBe("active");
 expect(last.map.terrainLayout).toBeUndefined();
});
