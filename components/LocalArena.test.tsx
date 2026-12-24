/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { generateCharacter } from "@/lib/game/generate-character";
import { currentActor } from "@/lib/rules/combat/engine";
import type { CombatState, CharacterBuild, CombatAction, StageReward } from "@/lib/rules/types";
import { EncounterEndOverlay } from "./arena/EncounterEndOverlay";
import { LocalArena } from "./LocalArena";

const {
  push,
  roster,
  refreshCharacters,
  fetchPlayableCampaignHeroes,
  requestLocalSandboxSnapshots,
} = vi.hoisted(() => ({
  push: vi.fn(),
  roster: [] as CharacterBuild[],
  refreshCharacters: vi.fn(),
  fetchPlayableCampaignHeroes: vi.fn(async () => ({
    sandboxEnabled: false,
    campaignHeroes: [] as unknown[],
  })),
  requestLocalSandboxSnapshots: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/lib/client/characters", () => ({
  EMPTY_CHARACTERS: roster,
  loadCharacters: () => roster,
  subscribeCharacters: () => () => {},
  ensureCharacters: vi.fn(),
  refreshCharacters,
}));
vi.mock("@/lib/client/arena-sandbox", () => ({
  fetchPlayableCampaignHeroes,
  requestLocalSandboxSnapshots,
}));
let last: CombatState;
let lastBuilds: CharacterBuild[];
let lastSandbox: boolean | undefined;
vi.mock("./ArenaClient", () => ({
  ArenaClient: ({
    combat,
    builds,
    sandbox,
    reward,
    onAction,
    onReturn,
    onRematch,
    shell,
  }: {
    combat: CombatState;
    builds: CharacterBuild[];
    sandbox?: boolean;
    reward?: StageReward | null;
    onAction: (action: CombatAction) => void;
    onReturn: () => void;
    onRematch: () => void;
    shell: { onExit: () => void };
  }) => {
    last = combat;
    lastBuilds = builds;
    lastSandbox = sandbox;
    return (
      <>
        <button onClick={shell.onExit}>Voltar à seleção</button>
        {combat.status === "active" && (
          <button
            onClick={() => {
              const pending = combat.pendingAoo;
              onAction(
                pending
                  ? { type: "decline-aoo", actorId: pending.reactorId }
                  : { type: "end-turn", actorId: currentActor(combat).id },
              );
            }}
          >
            Passar
          </button>
        )}
        <EncounterEndOverlay
          combat={combat}
          builds={builds}
          xpEach={0}
          reward={reward}
          sandbox={sandbox}
          onReturn={onReturn}
          onRematch={onRematch}
        />
      </>
    );
  },
}));
beforeEach(() => {
  vi.useFakeTimers();
  push.mockClear();
  refreshCharacters.mockClear();
  fetchPlayableCampaignHeroes.mockResolvedValue({
    sandboxEnabled: false,
    campaignHeroes: [],
  });
  requestLocalSandboxSnapshots.mockReset();
  roster.length = 0;
  lastSandbox = undefined;
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});
function lose() {
 for(let i=0;i<200 && last.status==="active";i++){
   if(last.pendingAoo || currentActor(last).team==="party") fireEvent.click(screen.getByRole("button",{name:"Passar"}));
   else act(()=>vi.advanceTimersByTime(700));
 }
 expect(last.status).toBe("party_lost");
 expect(screen.getByText("O grupo caiu")).toBeTruthy();
}

test("vertical scenario defeat, rematch with full HP and fresh state, then lobby return clears cached component", async ()=>{
 render(<LocalArena/>);
 fireEvent.click(screen.getByText("Treino tático avançado (opcional)"));
 await act(async () => {
   fireEvent.click(screen.getByRole("button",{name:/Arena Vertical/}));
 });
 const seed=last.seed;
 const full = last.combatants.filter(c=>c.team==="party").map(c=>c.maxHp);
 const heroes=lastBuilds.map(c=>c.id);
 lose();
 await act(async () => {
   fireEvent.click(screen.getByRole("button",{name:"Revanche"}));
 });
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
 await act(async () => {
   fireEvent.click(screen.getByRole("button",{name:/Matilha de Lobos/}));
 });
 expect(last.status).toBe("active");
 expect(last.round).toBe(1);
 expect(last.combatants.filter(c=>c.team==="party").map(c=>c.hp)).toEqual(full);
});
test("leaving interrupted local match returns to selection and starts a different tactical scenario", async ()=>{
 render(<LocalArena/>);
 fireEvent.click(screen.getByText("Treino tático avançado (opcional)"));
 await act(async () => {
   fireEvent.click(screen.getByRole("button",{name:/Arena Vertical/}));
 });
 fireEvent.click(screen.getByRole("button",{name:"Voltar à seleção"}));
 expect(screen.getByRole("heading",{name:"Arena local"})).toBeTruthy();
 fireEvent.click(screen.getByText("Treino tático avançado (opcional)"));
 await act(async () => {
   fireEvent.click(screen.getByRole("button",{name:/Mímico de Caixote/}));
 });
 expect(last.status).toBe("active");
 expect(last.map.terrainLayout).toBeUndefined();
});

test("A14: treino local com personagem de campanha e avulso ativa Arena Sandbox isolado sem chamar local/settle", async () => {
 vi.useRealTimers();
 const fetchSpy = vi.fn();
 vi.stubGlobal("fetch", fetchSpy);
 const accountHero = { ...generateCharacter({ classId: "fighter", level: 2, seed: 9 }), id: "pc_local_1", name: "Avulso Local" };
 roster.push(accountHero);
 const sbxCampaign = { ...generateCharacter({ classId: "fighter", level: 13, seed: 10 }), id: "sbx_kael_run1", name: "Sintético Kael" };
 const sbxAccount = { ...accountHero, id: "sbx_pc_run1" };

 fetchPlayableCampaignHeroes.mockResolvedValue({
   sandboxEnabled: true,
   campaignHeroes: [
     {
       ref: { kind: "campaign-hero", campaignId: "camp_1", heroId: "hero_1" },
       name: "Sintético Kael",
       raceId: "human",
       classId: "fighter",
       classes: [
         { classId: "fighter", level: 7 },
         { classId: "justiciar", level: 6 },
       ],
       level: 13,
       campaignTitle: "Campanha Sintética",
       sourceRevision: "rev_a",
     },
   ],
 });
 requestLocalSandboxSnapshots.mockResolvedValue({
   progressionPolicy: "sandbox",
   builds: [sbxAccount, sbxCampaign],
 });

 render(<LocalArena />);

 await waitFor(() => {
   expect(screen.getByText("Personagens de campanha")).toBeTruthy();
 });

 fireEvent.click(screen.getByLabelText(/Avulso Local/));
 fireEvent.click(screen.getByLabelText(/Sintético Kael/));

 expect(screen.getByText("Arena Sandbox")).toBeTruthy();
 expect(screen.getByText(/Grupo misto · modo isolado para todos/)).toBeTruthy();

 fireEvent.click(screen.getByRole("button", { name: "Entrar na arena" }));

 await waitFor(() => {
   expect(requestLocalSandboxSnapshots).toHaveBeenCalledWith([
     { kind: "account-character", characterId: "pc_local_1" },
     { kind: "campaign-hero", campaignId: "camp_1", heroId: "hero_1" },
   ]);
   expect(lastSandbox).toBe(true);
   expect(lastBuilds.map((b) => b.id)).toEqual(["sbx_pc_run1", "sbx_kael_run1"]);
 });

 expect(fetchSpy).not.toHaveBeenCalled();
 expect(refreshCharacters).not.toHaveBeenCalled();
 vi.unstubAllGlobals();
});
