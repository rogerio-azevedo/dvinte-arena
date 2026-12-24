/**
 * @vitest-environment jsdom
 */
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { makeCombatant } from "@/lib/rules/combat/factory";
import type { BoardDiceState } from "@/lib/dice3d/board-dice";
import type { AttackFx } from "@/lib/game/attack-fx";
import type { GmSessionSnapshot, PlayerSessionSnapshot } from "@/lib/game/gm-campaign/types";
import type { CombatEvent, CombatState } from "@/lib/rules/types";
import { SessionTableClient } from "./SessionTableClient";

interface CapturedBoardProps {
  combat: CombatState;
  dice?: BoardDiceState;
  fx?: AttackFx[];
  resetEpoch?: number;
  onDiceSettled?: () => void;
  onFxDone?: () => void;
}

let latestBoardProps: CapturedBoardProps | null = null;
const eventSources: FakeEventSource[] = [];

class FakeEventSource {
  onmessage: ((ev: MessageEvent) => void) | null = null;
  onopen: (() => void) | null = null;
  onerror: (() => void) | null = null;
  private listeners = new Map<string, Array<(ev: MessageEvent) => void>>();
  closed = false;

  constructor(public url: string) {
    eventSources.push(this);
  }
  addEventListener(type: string, fn: (ev: MessageEvent) => void) {
    const arr = this.listeners.get(type) ?? [];
    arr.push(fn);
    this.listeners.set(type, arr);
  }
  removeEventListener(type: string, fn: (ev: MessageEvent) => void) {
    const arr = this.listeners.get(type) ?? [];
    this.listeners.set(
      type,
      arr.filter((item) => item !== fn),
    );
  }
  emitRevision(revision: number) {
    this.onmessage?.({ data: String(revision) } as MessageEvent);
  }
  close() {
    this.closed = true;
  }
}

vi.mock("@/components/ArenaBoard3D", () => ({
  ArenaBoard3D: (props: CapturedBoardProps) => {
    latestBoardProps = props;
    return (
      <div
        data-testid="mock-board-3d"
        data-reset-epoch={String(props.resetEpoch ?? 0)}
        data-dice-count={String(props.dice?.throws.length ?? 0)}
        data-fx-count={String(props.fx?.length ?? 0)}
      />
    );
  },
}));

vi.mock("./GmSessionControlPanel", () => ({
  GmSessionControlPanel: () => <div data-testid="mock-gm-panel" />,
}));

vi.mock("./SessionWrapUpModal", () => ({
  SessionWrapUpModal: () => null,
}));

vi.mock("@/lib/audio/scene-cues", () => ({
  disposeSceneAudio: vi.fn(),
  panForBoardOrigin: () => 0,
  playSceneCueSound: vi.fn(),
  setAmbientLoopVolume: vi.fn(),
  setSceneMuted: vi.fn(),
  startAmbientLoop: () => false,
  stopAmbientLoop: vi.fn(),
  unlockSceneAudio: vi.fn(),
}));

function makeCombatFixture(opts: {
  round?: number;
  kaelHp?: number;
  constructPos?: { x: number; y: number };
  log: CombatEvent[];
}): CombatState {
  const kael = makeCombatant({
    id: "kael",
    name: "Kael",
    team: "party",
    position: { x: 2, y: 2 },
    abilities: { str: 18, dex: 14, con: 16, int: 10, wis: 12, cha: 10 },
    hp: 121,
    bab: 13,
    armorBonus: 8,
    attacks: [],
  });
  kael.hp = opts.kaelHp ?? 121;
  kael.ownerId = "user-player";

  const c1 = makeCombatant({
    id: "c1",
    name: "Construto Astral 1",
    team: "monsters",
    position: opts.constructPos ?? { x: 5, y: 2 },
    abilities: { str: 18, dex: 10, con: 10, int: 0, wis: 10, cha: 1 },
    hp: 42,
    bab: 3,
    attacks: [],
  });

  return {
    seed: 101,
    rngState: 202,
    round: opts.round ?? 1,
    turnIndex: 0,
    initiative: [
      { id: "c1", total: 18, dex: 10 },
      { id: "kael", total: 15, dex: 14 },
    ],
    combatants: [kael, c1],
    map: { width: 12, height: 10, walls: [] },
    log: opts.log,
    status: "active",
    actionLog: [],
  };
}

function makeSnapshot(
  role: "gm" | "player",
  revision: number,
  combat: CombatState,
  extra?: { runId?: string; currentActorHidden?: boolean },
): GmSessionSnapshot | PlayerSessionSnapshot {
  const base = {
    campaignId: "camp-1",
    campaignTitle: "As Cinzas do Primeiro Deus (Teste)",
    sessionId: "sess-1",
    phase: "combat" as const,
    revision,
    viewingAsPlayer: false,
    you: role === "gm" ? "user-gm" : "user-player",
    settings: {
      version: 1 as const,
      showEnemyHpToPlayers: false,
      allowPlayerFreeRoll: true,
      defaultAiDifficulty: "adventurer" as const,
    },
    members: [
      {
        userId: "user-gm",
        role: "gm" as const,
        alias: "Mestre",
        heroId: null,
        heroName: null,
        heroLevel: null,
        vitals: null,
        online: true,
      },
      {
        userId: "user-player",
        role: "player" as const,
        alias: "André",
        heroId: "kael",
        heroName: "Kael",
        heroLevel: 13,
        vitals: { currentHp: 121, maxHpSnapshot: 121, conditions: [], updatedAt: "" },
        online: true,
      },
    ],
    scene: {
      mapPresetId: "blank:grid",
      mapRef: { kind: "blank" as const, mode: "grid" as const, width: 12, height: 10 },
      sceneMode: "tactical" as const,
      sceneNpcs: [],
      sceneClues: [],
      sceneTraps: [],
      sceneId: "sc-1",
      title: "Salão Astral",
      map: combat.map,
      party: [],
      placements: {},
      partyAlerted: true,
      activeAmbientLoops: [],
      ambientVolume: 0.3,
      liveCue: null,
      checks: [],
    },
    events: [],
  };

  if (role === "gm") {
    return {
      ...base,
      viewerRole: "gm",
      publishedEncounters: [],
      encounter: {
        runId: extra?.runId ?? "run-1",
        encounterId: "enc-1",
        revisionId: "rev-1",
        revisionNumber: 1,
        title: "Quatro Construtos Astrais",
        mapPresetId: "blank:grid",
        mapRef: { kind: "blank", mode: "grid", width: 12, height: 10 },
        combat,
        unitControl: { c1: "manual" },
        hiddenUnits: [],
        legalActions: [],
        paused: false,
      },
    };
  }

  return {
    ...base,
    viewerRole: "player",
    encounter: {
      runId: extra?.runId ?? "run-1",
      title: "Quatro Construtos Astrais",
      mapPresetId: "blank:grid",
      mapRef: { kind: "blank", mode: "grid", width: 12, height: 10 },
      combat,
      enemyVitality: { c1: { combatantId: "c1", band: "unhurt", label: "Ileso" } },
      legalActions: [],
      yourHeroId: "kael",
      currentActorHidden: extra?.currentActorHidden ?? false,
      paused: false,
    },
  };
}

describe("SessionTableClient — apresentação 3D de dados e efeitos em combate", () => {
  beforeEach(() => {
    latestBoardProps = null;
    eventSources.length = 0;
    window.localStorage.setItem("dvinte:mute", "1");
    vi.stubGlobal("EventSource", FakeEventSource);
    vi.stubGlobal(
      "matchMedia",
      vi.fn().mockImplementation(() => ({
        matches: false,
        media: "",
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    );
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  test("não faz replay na abertura e anima dados 3D + confirmação de crítico + dano ao receber turno delegado MCP via SSE", async () => {
    const initialLog: CombatEvent[] = [
      { seq: 0, type: "turn", actorId: "c1", message: "Vez de Construto Astral 1." },
      {
        seq: 1,
        type: "hit",
        actorId: "c1",
        targetId: "kael",
        dice: [{ sides: 20, value: 19 }],
        bonus: 6,
        total: 25,
        dc: 20,
        message: "Slam histórico já resolvido antes de abrir a aba.",
      },
      {
        seq: 2,
        type: "damage",
        actorId: "c1",
        targetId: "kael",
        dice: [{ sides: 6, value: 4 }],
        bonus: 1,
        total: 5,
        message: "Kael 116/121 PV.",
      },
    ];

    const liveMcpCritLog: CombatEvent[] = [
      ...initialLog,
      {
        seq: 3,
        type: "hit",
        actorId: "c1",
        targetId: "kael",
        dice: [{ sides: 20, value: 20 }],
        bonus: 6,
        total: 26,
        dc: 20,
        message: "Slam: d20 20 + 6 = 26 contra CA 20.",
      },
      {
        seq: 4,
        type: "crit-fail",
        actorId: "c1",
        targetId: "kael",
        dice: [{ sides: 20, value: 2 }],
        bonus: 6,
        total: 8,
        dc: 20,
        message: "Confirmação 2 + 6 = 8 (crítico não confirmado).",
      },
      {
        seq: 5,
        type: "damage",
        actorId: "c1",
        targetId: "kael",
        dice: [{ sides: 6, value: 3 }],
        bonus: 1,
        total: 4,
        message: "4 de dano, Kael 112/121 PV.",
      },
    ];

    const snap1 = makeSnapshot("gm", 10, makeCombatFixture({ kaelHp: 116, log: initialLog }));
    const snap2 = makeSnapshot("gm", 11, makeCombatFixture({ kaelHp: 112, log: liveMcpCritLog }));
    let currentSnap: GmSessionSnapshot | PlayerSessionSnapshot = snap1;

    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async () => ({
        ok: true,
        status: 200,
        json: async () => currentSnap,
      })),
    );

    render(<SessionTableClient campaignId="camp-1" sessionId="sess-1" />);
    await waitFor(() => expect(screen.getByTestId("mock-board-3d")).toBeTruthy());

    // Abertura: ZERO replay dos dados antigos (seq 1 e 2)
    expect(latestBoardProps?.dice?.throws).toHaveLength(0);
    expect(latestBoardProps?.fx).toHaveLength(0);
    expect(screen.queryByTestId("dice-result-card")).toBeNull();

    // Chega ação ao vivo do Construto delegado por MCP via SSE (rev 11)
    currentSnap = snap2;
    await act(async () => {
      eventSources[0]?.emitRevision(11);
    });

    // Primeiro lança o d20 de ataque (valor 20)
    await waitFor(() => {
      expect(latestBoardProps?.dice?.throws).toEqual([{ sides: 20, value: 20, kind: "attack" }]);
    });
    expect(latestBoardProps?.dice?.monster).toBe(true);

    // Assenta ataque -> lança d20 de confirmação (valor 2)
    await act(async () => {
      latestBoardProps?.onDiceSettled?.();
    });
    await waitFor(() => {
      expect(latestBoardProps?.dice?.throws).toEqual([
        { sides: 20, value: 20, kind: "attack" },
        { sides: 20, value: 2, kind: "confirm" },
      ]);
    });

    // Assenta confirmação -> após 350ms lança d6 de dano (valor 3)
    await act(async () => {
      latestBoardProps?.onDiceSettled?.();
    });
    await waitFor(
      () => {
        expect(latestBoardProps?.dice?.throws).toEqual([
          { sides: 20, value: 20, kind: "attack" },
          { sides: 20, value: 2, kind: "confirm" },
          { sides: 6, value: 3, kind: "damage" },
        ]);
      },
      { timeout: 2000 },
    );

    // Assenta dano -> dispara FX e mostra cartão completo com os números exatos do servidor
    await act(async () => {
      latestBoardProps?.onDiceSettled?.();
    });
    await waitFor(() => {
      expect(latestBoardProps?.fx).toHaveLength(1);
      expect(latestBoardProps?.fx?.[0]?.damage).toBe(4);
    });
    const card = screen.getByTestId("dice-result-card");
    expect(card.textContent).toContain("26");
    expect(card.textContent).toContain("Crítico não confirmado");
    expect(card.textContent).toContain("4");
  });

  test("não lança dados 3D para movimento puro ou pular turno e mostra 'Movimento nas sombras...' sob Fog", async () => {
    const log1: CombatEvent[] = [{ seq: 0, type: "turn", actorId: "kael", message: "Vez de Kael." }];
    const logAfterMove: CombatEvent[] = [
      ...log1,
      {
        seq: 1,
        type: "move",
        actorId: "kael",
        path: [
          { x: 2, y: 2 },
          { x: 3, y: 2 },
        ],
        message: "Kael move-se 1,5 m.",
      },
      { seq: 2, type: "turn", actorId: "c1", message: "Turno encerrado." },
    ];

    let currentSnap = makeSnapshot("player", 5, makeCombatFixture({ log: log1 }), {
      currentActorHidden: false,
    });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async () => ({
        ok: true,
        status: 200,
        json: async () => currentSnap,
      })),
    );

    render(<SessionTableClient campaignId="camp-1" sessionId="sess-1" />);
    await waitFor(() => expect(screen.getByTestId("mock-board-3d")).toBeTruthy());

    currentSnap = makeSnapshot("player", 6, makeCombatFixture({ log: logAfterMove }), {
      currentActorHidden: true,
    });
    await act(async () => {
      eventSources[0]?.emitRevision(6);
    });

    await waitFor(() => {
      expect(screen.getAllByText(/Movimento nas sombras/i).length).toBeGreaterThan(0);
    });
    expect(latestBoardProps?.dice?.throws).toHaveLength(0);
    expect(latestBoardProps?.fx).toHaveLength(0);
  });

  test("aba oculta/reconexão incrementa resetEpoch e não faz replay de rodadas passadas", async () => {
    const log1: CombatEvent[] = [{ seq: 0, type: "turn", actorId: "c1", message: "" }];
    const log2: CombatEvent[] = [
      ...log1,
      {
        seq: 1,
        type: "hit",
        actorId: "c1",
        targetId: "kael",
        dice: [{ sides: 20, value: 18 }],
        bonus: 6,
        total: 24,
        dc: 20,
        message: "Acertou enquanto aba estava oculta.",
      },
      {
        seq: 2,
        type: "damage",
        actorId: "c1",
        targetId: "kael",
        dice: [{ sides: 6, value: 5 }],
        bonus: 1,
        total: 6,
        message: "6 de dano.",
      },
    ];
    let currentSnap = makeSnapshot("player", 10, makeCombatFixture({ kaelHp: 121, log: log1 }));
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async () => ({
        ok: true,
        status: 200,
        json: async () => currentSnap,
      })),
    );

    render(<SessionTableClient campaignId="camp-1" sessionId="sess-1" />);
    await waitFor(() => expect(screen.getByTestId("mock-board-3d")).toBeTruthy());
    expect(latestBoardProps?.resetEpoch).toBe(0);

    // Aba fica oculta e recebe evento atrasado ao voltar visível
    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    currentSnap = makeSnapshot("player", 12, makeCombatFixture({ kaelHp: 115, log: log2 }));
    Object.defineProperty(document, "hidden", { configurable: true, value: false });
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
    });

    await waitFor(() => expect(latestBoardProps?.resetEpoch).toBe(1));
    // Consolidou estado final (115 PV) sem re-executar dados antigos
    expect(latestBoardProps?.combat.combatants.find((c) => c.id === "kael")?.hp).toBe(115);
    expect(latestBoardProps?.dice?.throws).toHaveLength(0);
    expect(latestBoardProps?.fx).toHaveLength(0);
  });
});
