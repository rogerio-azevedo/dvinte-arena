/**
 * @vitest-environment jsdom
 */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { generateCharacter } from "@/lib/game/generate-character";
import { applyAction, getLegalActions } from "@/lib/rules/combat/engine";
import { makeCombatant } from "@/lib/rules/combat/factory";
import type { BoardDiceState } from "@/lib/dice3d/board-dice";
import type { AttackFx } from "@/lib/game/attack-fx";
import type {
  GmEventEntry,
  GmSessionSnapshot,
  PlayerSessionSnapshot,
} from "@/lib/game/gm-campaign/types";
import type { FallImpactFootprint } from "@/lib/rules/combat/fall-impact";
import type { BoardExplorationMarker } from "@/lib/minis/board-scene";
import type { CombatAction, CombatEvent, CombatState } from "@/lib/rules/types";
import { SessionTableClient } from "./SessionTableClient";

interface CapturedBoardProps {
  combat: CombatState;
  fallImpactPreview?: FallImpactFootprint | null;
  dice?: BoardDiceState;
  fx?: AttackFx[];
  explorationMarkers?: BoardExplorationMarker[];
  onClickMarker?: (id: string) => void;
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
  emitPresence() {
    for (const fn of this.listeners.get("presence") ?? []) {
      fn({ data: "1:1:0:oa:0:0" } as MessageEvent);
    }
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
  extra?: {
    runId?: string;
    currentActorHidden?: boolean;
    legalActions?: CombatAction[];
    paused?: boolean;
    aooTimerSeconds?: number | null;
    clock?: { aooKey?: string; aooDeadlineAt?: string; aooRemainingMs?: number; pausedAt?: string };
  },
): GmSessionSnapshot | PlayerSessionSnapshot {
  const base = {
    campaignId: "camp-1",
    campaignTitle: "As Cinzas do Primeiro Deus (Teste)",
    sessionId: "sess-1",
    phase: extra?.paused ? ("paused" as const) : ("combat" as const),
    revision,
    viewingAsPlayer: false,
    you: role === "gm" ? "user-gm" : "user-player",
    settings: {
      version: 1 as const,
      showEnemyHpToPlayers: false,
      allowPlayerFreeRoll: true,
      defaultAiDifficulty: "adventurer" as const,
      aooTimerSeconds: extra?.aooTimerSeconds ?? null,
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
        legalActions: extra?.legalActions ?? [],
        paused: extra?.paused ?? false,
        clock: extra?.clock,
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
      legalActions: extra?.legalActions ?? [],
      yourHeroId: "kael",
      currentActorHidden: extra?.currentActorHidden ?? false,
      paused: extra?.paused ?? false,
      clock: extra?.clock,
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

  test("renderiza ActionBar completa da Arena no turno do jogador (Mover, Passo 1,5 m, Atacar, Magia em PT-BR, Táticas, Girar, Encerrar)", async () => {
    const combat = makeCombatFixture({
      constructPos: { x: 3, y: 2 },
      log: [{ seq: 0, type: "turn", actorId: "kael", message: "Vez de Kael." }],
    });
    combat.turnIndex = 1; // vez de Kael
    const kael = combat.combatants.find((c) => c.id === "kael")!;
    kael.feats = ["power-attack", "combat-expertise"];
    kael.spellcasting = "prepared";
    kael.spellAbility = "wis";
    kael.casterLevel = 3;
    kael.spells = [{ id: "cure-moderate-wounds", remaining: 1 }];
    kael.spellSlots = [{ level: 2, remaining: 1, max: 1 }];
    kael.attacks = [
      {
        id: "greatsword",
        name: "Espada grande",
        kind: "melee",
        damage: "2d6",
        damageType: "slashing",
        critRange: 19,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: 4,
        damageBonus: 6,
        twoHanded: true,
      },
    ];
    const legal = getLegalActions(combat, "kael");
    const snap = makeSnapshot("player", 1, combat, { legalActions: legal });

    const fetchMock = vi.fn().mockImplementation(async () => ({
      ok: true,
      status: 200,
      json: async () => snap,
    }));
    vi.stubGlobal("fetch", fetchMock);

    render(<SessionTableClient campaignId="camp-1" sessionId="sess-1" />);
    await waitFor(() => expect(screen.getByTestId("mock-board-3d")).toBeTruthy());

    // Todos os botões principais da ActionBar da Arena presentes
    expect(screen.getByRole("button", { name: /^Mover/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Passo 1,5 m/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Atacar/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Magia/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Táticas/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Encerrar turno/i })).toBeTruthy();

    // Popover de Magia exibe nome localizado em português (não spellId em inglês)
    fireEvent.click(screen.getByRole("button", { name: /^Magia/i }));
    const spellDialog = screen.getByRole("dialog", { name: /Magias/i });
    expect(within(spellDialog).getByRole("button", { name: /Curar Ferimentos Moderados/i })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /^Magia/i }));

    // Popover de Táticas exibe Ataque Poderoso, Especialização e Defesa Total
    fireEvent.click(screen.getByRole("button", { name: /^Táticas/i }));
    const tacticsDialog = screen.getByRole("dialog", { name: /Talentos e táticas/i });
    expect(within(tacticsDialog).getByText(/Ataque Poderoso/i)).toBeTruthy();
    expect(within(tacticsDialog).getByText(/Especialização em Combate/i)).toBeTruthy();
    expect(within(tacticsDialog).getByRole("button", { name: /Defesa total/i })).toBeTruthy();
  });

  test("Manto piloto exibe saldo e envia comando do dono com identificador do encontro", async () => {
    const { applyEconomyCommand }=await import("@/lib/server/economy");
    const { equipItemByInstance }=await import("@/lib/game/inventory");
    const { combatantFromBuild }=await import("@/lib/game/build-character");
    const { createMesaMajorCloakContext }=await import("@/lib/server/gm-campaign/major-cloak-pilot");
    const combat=makeCombatFixture({log:[{type:"turn",actorId:"kael",message:"Vez de Kael."}]});
    const base={...generateCharacter({classId:"cleric",level:13,seed:4404}),id:"kael",ownerId:"user-player",goldCp:15_000_000};
    const purchased=applyEconomyCommand(base,{action:"buy",itemId:"cloak-of-displacement-major",quantity:1});
    if(!purchased.ok||!purchased.ledgerEntry?.instanceId) throw Error("Manto QA ausente.");
    const equipped=equipItemByInstance(purchased.build,{instanceId:purchased.ledgerEntry.instanceId,slot:"shoulders"});
    if(!equipped.ok)throw Error(equipped.error);
    combat.combatants=combat.combatants.map(c=>c.id==="kael"?combatantFromBuild(equipped.build,{x:2,y:2}):c);
    combat.turnIndex=1;
    combat.roundItemContext=createMesaMajorCloakContext({campaignId:"camp-1",runId:"run-1",combat,priorRuns:[]});
    const snap=makeSnapshot("player",1,combat,{legalActions:getLegalActions(combat,"kael")});
    const fetchMock=vi.fn().mockImplementation(async (_url:string,init?:RequestInit)=>init?.method==="POST"
      ?{ok:true,status:200,json:async()=>({ok:true})}:{ok:true,status:200,json:async()=>snap});
    vi.stubGlobal("fetch",fetchMock);
    render(<SessionTableClient campaignId="camp-1" sessionId="sess-1"/>);
    expect((await screen.findByTestId("major-cloak-control")).textContent).toContain("15/15 rodadas");
    fireEvent.click(screen.getByRole("button",{name:"Ativar manto"}));
    await waitFor(()=>expect(fetchMock.mock.calls.some(([,init])=>{
      if(init?.method!=="POST"||typeof init.body!=="string")return false;
      const payload=JSON.parse(init.body);
      return payload.command?.type==="combat_action"&&payload.command.action?.type==="major-cloak-command"&&
        payload.command.action.roundItemEncounterId==="run-1"&&payload.command.action.actorId==="kael";
    })).toBe(true));
  });

  test("AoO sem timer por padrão não recusa automaticamente e timer opcional congela enquanto sessão está pausada", async () => {
    const combat = makeCombatFixture({
      constructPos: { x: 3, y: 2 },
      log: [{ seq: 0, type: "turn", actorId: "c1", message: "Vez de Construto Astral 1." }],
    });
    combat.pendingAoo = {
      reactorId: "kael",
      moverId: "c1",
      from: { x: 3, y: 2 },
      reason: "saiu de quadrado ameaçado",
      remainingPath: [{ x: 4, y: 2 }],
      remainingReactorIds: [],
      interrupted: { type: "move", actorId: "c1", destination: { x: 4, y: 2 } },
      moveOpts: {},
    };
    const aooLegal: CombatAction[] = [
      { type: "aoo", actorId: "kael", targetId: "c1" },
      { type: "decline-aoo", actorId: "kael" },
    ];

    // 1. Sem timer configurado (padrão null)
    let currentSnap = makeSnapshot("player", 20, combat, {
      legalActions: aooLegal,
      aooTimerSeconds: null,
    });
    const fetchMock = vi.fn().mockImplementation(async (_url: string, init?: RequestInit) => {
      if (init?.method === "POST") {
        return { ok: true, status: 200, json: async () => ({ ok: true }) };
      }
      return { ok: true, status: 200, json: async () => currentSnap };
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<SessionTableClient campaignId="camp-1" sessionId="sess-1" />);
    const prompt = await screen.findByTestId("aoo-prompt");
    expect(prompt.textContent).toContain("Sem recusa automática");

    // 2. Com timer opcional (10s) e sessão pausada -> mostra Timer pausado e nunca envia POST decline-aoo
    currentSnap = makeSnapshot("player", 21, combat, {
      legalActions: aooLegal,
      paused: true,
      aooTimerSeconds: 10,
      clock: {
        aooKey: "1:1:kael:c1",
        aooRemainingMs: 6500,
        pausedAt: "2026-12-24T12:00:00.000Z",
      },
    });
    await act(async () => {
      eventSources[0]?.emitRevision(21);
    });
    await waitFor(() => {
      expect(screen.getByTestId("aoo-prompt").textContent).toContain("Timer pausado (6.5s restantes)");
    });
    const commandPostCalls = fetchMock.mock.calls.filter(
      ([url, init]) => init?.method === "POST" && String(url).includes("/commands"),
    );
    expect(commandPostCalls).toHaveLength(0);
  });

  test("reconcilia ActionBar da Arena com presença e controle temporário (lease manual do Mestre em PC ausente)", async () => {
    const combat = makeCombatFixture({
      constructPos: { x: 3, y: 2 },
      log: [{ seq: 0, type: "turn", actorId: "kael", message: "Vez de Kael." }],
    });
    combat.turnIndex = 1;

    const baseSnap = makeSnapshot("gm", 40, combat, { legalActions: [] }) as GmSessionSnapshot;
    const absentSnap: GmSessionSnapshot = {
      ...baseSnap,
      pcTemporaryControlEnabled: true,
      settings: {
        ...baseSnap.settings,
        absenceControlPolicy: {
          allowTemporaryControl: true,
          allowGmManual: true,
          allowLocalAi: true,
          allowExternalCopilot: false,
          defaultResources: {
            allowConsumables: false,
            allowSpellSlots: false,
            allowDailyAbilities: false,
            allowArtifactPowers: false,
          },
          returnBehavior: "auto_return",
        },
      },
      members: baseSnap.members.map((m) =>
        m.role === "player"
          ? {
              ...m,
              online: false,
              presenceState: "absent",
              absencePreference: {
                policyVersion: 1,
                allowGmManual: true,
                allowLocalAi: true,
                allowExternalCopilot: false,
                preferredAiTactic: "balanced",
                resources: {
                  allowConsumables: false,
                  allowSpellSlots: false,
                  allowDailyAbilities: false,
                  allowArtifactPowers: false,
                },
              },
            }
          : m,
      ),
      activePcControlLeases: [],
    };

    const playerMember = baseSnap.members.find((m) => m.role === "player")!;
    const leasedSnap: GmSessionSnapshot = {
      ...absentSnap,
      revision: 41,
      encounter: {
        ...absentSnap.encounter!,
        legalActions: getLegalActions(combat, "kael"),
      },
      activePcControlLeases: [
        {
          id: "lease-1",
          encounterRunId: "run-1",
          gmHeroId: "kael",
          combatantId: "kael",
          ownerUserId: playerMember.userId,
          controller: "gm_manual",
          reason: "Jogador caiu da mesa",
          scopeKind: "until_return",
          allowedResourceKinds: ["none"],
          aiTactic: "balanced",
          startRound: 1,
          maxRound: null,
          expiresAt: "2026-12-24T13:00:00.000Z",
          revision: 41,
        },
      ],
    };

    const onlineSnap: GmSessionSnapshot = {
      ...absentSnap,
      members: absentSnap.members.map((m) =>
        m.role === "player" ? { ...m, online: true, presenceState: "online" } : m,
      ),
    };
    let currentSnap: GmSessionSnapshot = onlineSnap;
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

    // Presence-only SSE updates the same combat revision without replay or reset.
    const presentationEpoch = screen.getByTestId("mock-board-3d").getAttribute("data-reset-epoch");
    const initialCombat = latestBoardProps?.combat;
    const takeOver = () => screen.getByRole("button", { name: /Assumir temporariamente/i }) as HTMLButtonElement;
    expect(takeOver().disabled).toBe(true);
    currentSnap = absentSnap;
    await act(async () => {
      eventSources[0]?.emitPresence();
    });
    await waitFor(() => expect(takeOver().disabled).toBe(false));
    expect(screen.getAllByText(/Ausente/i).length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: /Pular turno/i })).toBeTruthy();
    expect(screen.getByTestId("mock-board-3d").getAttribute("data-reset-epoch")).toBe(presentationEpoch);
    expect(latestBoardProps?.combat).toEqual(initialCombat);

    // Returning online with the same revision closes eligibility immediately.
    currentSnap = onlineSnap;
    await act(async () => { eventSources[0]?.emitPresence(); });
    await waitFor(() => expect(takeOver().disabled).toBe(true));
    currentSnap = absentSnap;
    await act(async () => { eventSources[0]?.emitPresence(); });
    await waitFor(() => expect(takeOver().disabled).toBe(false));

    // 2. Com lease manual ativa: Mestre recebe ActionBar completa da Arena + botão de devolver controle
    currentSnap = leasedSnap;
    await act(async () => {
      eventSources[0]?.emitRevision(41);
    });
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Devolver controle ao jogador/i })).toBeTruthy();
    });
    expect(screen.getByRole("button", { name: /Mover/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Atacar/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Encerrar/i })).toBeTruthy();
  });

  test("mobile 390px renderiza InitiativeStrip, dock compacto com HeroLine e abre BottomSheet", async () => {
    vi.stubGlobal(
      "matchMedia",
      vi.fn().mockImplementation((query: string) => ({
        matches: query.includes("max-width: 767px"),
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    );

    const combat = makeCombatFixture({
      constructPos: { x: 3, y: 2 },
      log: [{ seq: 0, type: "turn", actorId: "kael", message: "Vez de Kael." }],
    });
    combat.turnIndex = 1;
    const snap = makeSnapshot("player", 30, combat, {
      legalActions: getLegalActions(combat, "kael"),
    });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async () => ({
        ok: true,
        status: 200,
        json: async () => snap,
      })),
    );

    render(<SessionTableClient campaignId="camp-1" sessionId="sess-1" />);
    await waitFor(() => expect(screen.getByTestId("mock-board-3d")).toBeTruthy());

    // Dock móvel com HeroLine + nav de painéis (Iniciativa, Log, Ficha, Mesa)
    const dock = screen.getByLabelText("Controles de combate móveis");
    expect(within(dock).getByText("Kael")).toBeTruthy();
    expect(within(dock).getByText("PV 121/121")).toBeTruthy();

    // Abre BottomSheet de Iniciativa & Dano
    fireEvent.click(within(dock).getByRole("button", { name: /^Iniciativa$/i }));
    const sheet = await screen.findByRole("dialog", { name: "Iniciativa & Dano" });
    expect(within(sheet).getByText("Construto Astral 1")).toBeTruthy();
  });

  test("Cena 3D (Fatia 3): botões Ouvi/Vi/Procurar, marcadores 3D, pedido de teste, handout e dado 3D fora de combate sem replay", async () => {
    const kaelBuild = {
      ...generateCharacter({ classId: "fighter", level: 5, seed: 31 }),
      id: "kael",
      name: "Kael",
    };

    const historicalEvent: GmEventEntry = {
      id: "ev-old",
      seq: 1,
      visibility: "public",
      kind: "check",
      summary: "Rolagem antiga antes de abrir a aba",
      payload: {
        check: {
          kind: "skill",
          subkind: "spot",
          actorId: "kael",
          sourceLabel: "Observar",
          dice: [{ sides: 20, value: 18 }],
          bonus: 2,
          modifiers: [{ label: "Observar", value: 2 }],
          total: 20,
          dc: 12,
          status: "success",
          appliedSummary: "Sucesso",
          rulesVersion: "checks-v3",
        },
      },
      createdAt: "2026-12-24T12:00:00Z",
    };

    const liveEvent: GmEventEntry = {
      id: "ev-live",
      seq: 2,
      visibility: "public",
      kind: "check",
      summary: "Kael — Armadilha de flechas: Passou (19 vs CD 14)",
      payload: {
        check: {
          kind: "save",
          subkind: "ref",
          actorId: "kael",
          sourceLabel: "Armadilha de flechas",
          dice: [{ sides: 20, value: 16 }],
          bonus: 3,
          modifiers: [{ label: "Reflexos", value: 3 }],
          total: 19,
          dc: 14,
          status: "success",
          appliedSummary: "Sucesso",
          rulesVersion: "checks-v3",
        },
      },
      createdAt: "2026-12-24T12:01:00Z",
    };

    const baseSceneSnap: PlayerSessionSnapshot = {
      campaignId: "camp-1",
      campaignTitle: "Campanha Exploração",
      sessionId: "sess-scene",
      phase: "scene",
      revision: 1,
      viewerRole: "player",
      viewingAsPlayer: false,
      you: "user-player",
      settings: {
        version: 1,
        showEnemyHpToPlayers: false,
        allowPlayerFreeRoll: true,
        defaultAiDifficulty: "adventurer",
        aooTimerSeconds: null,
      },
      members: [
        {
          userId: "user-player",
          role: "player",
          alias: "André",
          heroId: "kael",
          heroName: "Kael",
          heroLevel: 5,
          vitals: { currentHp: 45, maxHpSnapshot: 45, conditions: [], updatedAt: "" },
          online: true,
        },
      ],
      scene: {
        mapPresetId: "blank:grid",
        mapRef: { kind: "blank", mode: "grid", width: 12, height: 10 },
        sceneMode: "tactical",
        sceneNpcs: [],
        sceneClues: [
          {
            id: "clue-1",
            title: "Runas antigas",
            text: "Indicam a passagem secreta ao norte.",
            cell: "5,4",
            revealed: true,
          },
        ],
        sceneTraps: [],
        pendingCheckRequests: [
          {
            id: "req-trap",
            mode: "save",
            saveType: "ref",
            dc: 0,
            label: "Armadilha de flechas",
            targetHeroIds: "all",
            fulfilledHeroIds: [],
            createdAt: "2026-12-24T12:00:00Z",
          },
        ],
        activeHandout: {
          id: "ho-carta",
          title: "Mapa Rasgado",
          caption: "Um esboço da cripta.",
          presentedAt: "2026-12-24T12:00:00Z",
        },
        sceneId: "sc-1",
        title: "Salão de Pedra",
        map: { width: 12, height: 10, walls: [] },
        party: [kaelBuild],
        placements: {
          kael: { heroId: "kael", position: { x: 2, y: 2 }, facing: 180, stance: "watch" },
        },
        partyAlerted: true,
        activeAmbientLoops: [],
        ambientVolume: 0.3,
        liveCue: null,
        checks: [],
      },
      events: [historicalEvent],
      encounter: null,
    };

    let currentSnap: PlayerSessionSnapshot = baseSceneSnap;
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async () => ({
        ok: true,
        status: 200,
        json: async () => currentSnap,
      })),
    );

    render(<SessionTableClient campaignId="camp-1" sessionId="sess-scene" />);
    await waitFor(() => expect(screen.getByTestId("mock-board-3d")).toBeTruthy());

    // Zero replay do evento histórico ao abrir a cena
    expect(latestBoardProps?.dice).toBeUndefined();

    // Marcador 3D de pista passado ao ArenaBoard3D
    expect(latestBoardProps?.explorationMarkers).toEqual([
      { id: "clue:clue-1", x: 5, y: 4, kind: "clue", label: "Runas antigas" },
    ]);

    // Três botões de percepção com modificadores reais presentes
    expect(screen.getByRole("button", { name: /\bOuvi \(/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /\bVi \(/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /\bProcurar \(/i })).toBeTruthy();

    // Prompt de pedido de teste + modal de handout visíveis
    expect(screen.getByTestId("check-request-prompt").textContent).toContain("Armadilha de flechas");
    expect(screen.getByTestId("handout-modal").textContent).toContain("Mapa Rasgado");

    // Chega evento ao vivo fora de combate -> lança dado 3D (d20=16) e exibe DiceResultCard
    currentSnap = {
      ...baseSceneSnap,
      revision: 2,
      scene: { ...baseSceneSnap.scene, pendingCheckRequests: [], activeHandout: null },
      events: [historicalEvent, liveEvent],
    };
    await act(async () => {
      eventSources[0]?.emitRevision(2);
    });
    await waitFor(() => {
      expect(latestBoardProps?.dice?.throws).toEqual([{ sides: 20, value: 16, kind: "save" }]);
    });
    await act(async () => {
      latestBoardProps?.onDiceSettled?.();
    });
    await waitFor(() => {
      const card = screen.getByTestId("dice-result-card");
      expect(card.textContent).toContain("19 vs CD 14");
      expect(card.textContent).toContain("RESISTIU");
    });
  });

  test("mobile 390px — Fatias 3/4: GM abre BottomSheet e inspeciona ficha ao vivo sem quebrar controles de lease", async () => {
    vi.stubGlobal(
      "matchMedia",
      vi.fn().mockImplementation((query: string) => ({
        matches: query.includes("max-width: 767px"),
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    );

    const combat = makeCombatFixture({
      constructPos: { x: 3, y: 2 },
      log: [{ seq: 0, type: "turn", actorId: "c1", message: "Vez de Construto Astral 1." }],
    });
    const snap = makeSnapshot("gm", 50, combat, {
      legalActions: getLegalActions(combat, "c1"),
    }) as GmSessionSnapshot;

    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async () => ({
        ok: true,
        status: 200,
        json: async () => snap,
      })),
    );

    render(<SessionTableClient campaignId="camp-1" sessionId="sess-1" />);
    await waitFor(() => expect(screen.getByTestId("mock-board-3d")).toBeTruthy());

    const dock = screen.getByLabelText("Controles de combate móveis");
    fireEvent.click(within(dock).getByRole("button", { name: /^Iniciativa$/i }));
    const sheet = await screen.findByRole("dialog", { name: "Iniciativa & Dano" });

    // Botão Ficha no BottomSheet mobile abre modal de inspeção do Mestre
    const fichaButtons = within(sheet).getAllByRole("button", { name: /^Ficha$/i });
    expect(fichaButtons.length).toBeGreaterThan(0);
    fireEvent.click(fichaButtons[0]!);

    const inspectModal = await screen.findByTestId("gm-inspect-sheet-modal");
    expect(inspectModal.textContent).toContain("Inspeção do Mestre");
  });
});

describe("Prévia de impacto de queda na Mesa GM", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  test.each([false, true])("mostra a zona local sem enviar comandos e limpa se perder o turno (mobile=%s)", async (phone) => {
    vi.stubGlobal("EventSource", FakeEventSource);
    vi.stubGlobal("matchMedia", vi.fn().mockImplementation((query: string) => ({
      matches: phone && query.includes("max-width: 767px"), media: query,
      addEventListener: vi.fn(), removeEventListener: vi.fn(),
    })));
    let combat = makeCombatFixture({ log: [] });
    combat.map = { width: 20, height: 18, walls: [], ceilingFeet: 120 };
    combat.fallImpactEnabled = true;
    combat.rulesVersion = "checks-v3";
    combat.turnIndex = 1;
    const druid = combat.combatants[0]!;
    druid.level = 20;
    druid.druidLevel = 20;
    druid.wildShapeUsesMax = 6;
    druid.wildShapeUsesRemaining = 6;
    combat = applyAction(combat, { type: "transform", actorId: "kael", formId: "dire-bat", transformationSource: "wild-shape" });
    const actor = combat.combatants.find(c => c.id === "kael")!;
    actor.position = { x: 5, y: 5 };
    actor.flight = { schemaVersion: 1, mode: "flying", elevationFeet: 20, headingDeg: 0, forwardMovedThisTurnFeet: 0, levelFeetSinceDescent: 0, straightFeetSinceTurn: 0, sourceKind: "natural", sourceId: "form" };
    actor.usedStandard = false; actor.usedFullRound = false; actor.usedMove = false; actor.movedFeet = 0;
    let snapshot = makeSnapshot("player", 1, combat, { legalActions: getLegalActions(combat, "kael") });
    const fetchMock = vi.fn().mockImplementation(async () => ({ ok: true, status: 200, json: async () => snapshot }));
    vi.stubGlobal("fetch", fetchMock);

    render(<SessionTableClient campaignId="camp-1" sessionId="sess-1" />);
    await waitFor(() => expect(screen.getByTestId("mock-board-3d")).toBeTruthy());
    const commandsBefore = fetchMock.mock.calls.filter(([url, options]) =>
      options?.method === "POST" && String(url).includes("/command")).length;
    fireEvent.click(screen.getByRole("button", { name: "Forma: Morcego atroz" }));
    fireEvent.change(screen.getByRole("searchbox", { name: "Buscar forma selvagem" }), { target: { value: "orca" } });
    fireEvent.click(screen.getByRole("button", { name: /Ver zona de impacto: Orca/i }));
    expect(latestBoardProps?.fallImpactPreview).toEqual(expect.objectContaining({ heightFeet: 20, impactDice: 4 }));
    expect(latestBoardProps?.fallImpactPreview?.cells).toHaveLength(9);
    expect(latestBoardProps?.fallImpactPreview).not.toHaveProperty("targets");
    expect(fetchMock.mock.calls.filter(([url, options]) =>
      options?.method === "POST" && String(url).includes("/command")).length).toBe(commandsBefore);
    expect(actor.activeTransformation?.formId).toBe("dire-bat");

    // SSE from another participant: the actor has lost its turn. Existing preview
    // must not survive even while the prior transform drawer was open.
    const next = structuredClone(combat);
    next.turnIndex = 0;
    snapshot = makeSnapshot("player", 2, next, { legalActions: [] });
    await act(async () => { eventSources.at(-1)?.emitRevision(2); });
    await waitFor(() => expect(latestBoardProps?.fallImpactPreview).toBeNull());
  });
});
