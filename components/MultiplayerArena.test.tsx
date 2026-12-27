/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, act, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { useEffect, useState } from "react";
import { MultiplayerArena } from "./MultiplayerArena";
import type { CombatAction, CombatState } from "@/lib/rules/types";

const mocks = vi.hoisted(() => ({
  mounted: 0,
  push: vi.fn(),
  lastOnAction: null as ((action: CombatAction) => void | Promise<void>) | null,
  source: null as {
    onmessage: (() => void) | null;
    listeners: Record<string, (() => void)[]>;
    addEventListener: (event: string, fn: () => void) => void;
    close: ReturnType<typeof vi.fn>;
  } | null,
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mocks.push }) }));
vi.mock("@/lib/client/characters", () => ({ refreshCharacters: vi.fn() }));
vi.mock("./ArenaClient", () => ({
  ArenaClient: ({
    combat,
    skipInitialPlayback,
    presentationEpoch = 0,
    sandbox = false,
    accessibleTargets = false,
    onTradeCommand,
    onAction,
    shell,
  }: {
    combat: CombatState;
    skipInitialPlayback: boolean;
    presentationEpoch?: number;
    sandbox?: boolean;
    accessibleTargets?: boolean;
    onTradeCommand?: unknown;
    onAction?: (action: CombatAction) => void | Promise<void>;
    shell?: { onExit?: () => void; stageLabel?: string; badge?: string };
  }) => {
    mocks.lastOnAction = onAction ?? null;
    const [mount] = useState(() => ++mocks.mounted);
    useEffect(() => {}, []);
    return (
      <div>
        <div data-testid="arena-view">
          {mount}:{presentationEpoch}:{combat.log.length}:{skipInitialPlayback ? "skip" : "replay"}
        </div>
        <span data-testid="sandbox-state">
          {sandbox ? "sandbox" : "legacy"}:{onTradeCommand ? "trade-on" : "trade-off"}
        </span>
        <span data-testid="accessible-targets">{accessibleTargets ? "on" : "off"}</span>
        {shell?.badge && <span data-testid="shell-badge">{shell.badge}</span>}
        {shell?.stageLabel && <span data-testid="stage-label">{shell.stageLabel}</span>}
        {shell?.onExit && (
          <button type="button" onClick={shell.onExit}>
            Sair
          </button>
        )}
      </div>
    );
  },
}));

class MockSource {
  onmessage: (() => void) | null = null;
  listeners: Record<string, (() => void)[]> = {};
  close = vi.fn();
  addEventListener(event: string, fn: () => void) {
    (this.listeners[event] ??= []).push(fn);
  }
  constructor() {
    mocks.source = this;
  }
}

function body(
  version: number,
  logCount: number,
  overrides: Record<string, unknown> = {},
) {
  return {
    id: "qa",
    title: "QA PvP",
    stage: 1,
    mode: "pvp",
    builds: [],
    version,
    you: "synthetic",
    combat: {
      status: "active",
      seed: 1,
      combatants: [],
      log: Array.from({ length: logCount }, () => ({ type: "turn" })),
    },
    ...overrides,
  };
}

let payload: Record<string, unknown> = body(1, 5);
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  mocks.mounted = 0;
  mocks.push.mockReset();
  mocks.lastOnAction = null;
  payload = body(1, 5);
  vi.stubGlobal("EventSource", MockSource);
  fetchMock = vi.fn(async () => ({ ok: true, status: 200, json: async () => payload }));
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test("PvP page joins mid-fight without replay, animates contiguous snapshots and snaps presentationEpoch without remounting WebGL", async () => {
  render(<MultiplayerArena arenaId="qa" />);
  await waitFor(() =>
    expect(screen.getByTestId("arena-view").textContent).toBe("1:0:5:skip"),
  );
  async function update(version: number, logs: number) {
    payload = body(version, logs);
    await act(async () => mocks.source!.onmessage!());
  }
  await update(2, 7);
  expect(screen.getByTestId("arena-view").textContent).toBe("1:0:7:skip");
  await update(2, 7);
  expect(screen.getByTestId("arena-view").textContent).toBe("1:0:7:skip");
  await update(5, 16);
  expect(screen.getByTestId("arena-view").textContent).toBe("1:1:16:skip");
  await update(6, 18);
  expect(screen.getByTestId("arena-view").textContent).toBe("1:1:18:skip");
  await act(async () => window.dispatchEvent(new Event("offline")));
  payload = body(7, 23);
  await act(async () => window.dispatchEvent(new Event("online")));
  expect(screen.getByTestId("arena-view").textContent).toBe("1:2:23:skip");
  await update(8, 25);
  expect(screen.getByTestId("arena-view").textContent).toBe("1:2:25:skip");
});

test("registra presença ativa ao entrar na arena e marca saída imediata ao clicar em Sair", async () => {
  payload = body(1, 2, {
    mode: "multiplayer",
    lobbyId: "lobby_abc",
    stage: 3,
  });

  render(<MultiplayerArena arenaId="qa" />);

  await waitFor(() =>
    expect(screen.getByTestId("stage-label").textContent).toBe("Etapa 3/8"),
  );

  await waitFor(() => {
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/lobby/lobby_abc/presence",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ active: true }),
      }),
    );
  });

  fireEvent.click(screen.getByRole("button", { name: "Sair" }));

  await waitFor(() => {
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/lobby/lobby_abc/presence",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ active: false }),
        keepalive: true,
      }),
    );
    expect(mocks.push).toHaveBeenCalledWith("/lobby");
  });
});

test("exibe tela de retorno ao lobby quando a arena é excluída (404)", async () => {
  fetchMock.mockResolvedValueOnce({
    ok: false,
    status: 404,
    json: async () => ({ error: "Arena não encontrada" }),
  });

  render(<MultiplayerArena arenaId="deleted" />);

  await waitFor(() => {
    expect(screen.getByText("Arena indisponível")).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "Voltar ao lobby" }).getAttribute("href"),
    ).toBe("/lobby");
  });
});

test("ativa modo Arena Sandbox a partir da política do servidor, exibe badge e bloqueia trocas", async () => {
  payload = body(1, 2, {
    mode: "multiplayer",
    progressionPolicy: "sandbox",
    sandbox: true,
    stage: 1,
  });

  render(<MultiplayerArena arenaId="sbx-run" />);

  await waitFor(() => {
    expect(screen.getByTestId("sandbox-state").textContent).toBe("sandbox:trade-off");
    expect(screen.getByTestId("accessible-targets").textContent).toBe("on");
    expect(screen.getByTestId("shell-badge").textContent).toContain("Arena Sandbox");
  });
});

test("exibe bloqueio explícito quando acesso à campanha é revogado (403)", async () => {
  fetchMock.mockResolvedValueOnce({
    ok: false,
    status: 403,
    json: async () => ({ error: "Seu acesso a esta campanha foi revogado." }),
  });

  render(<MultiplayerArena arenaId="revoked" />);

  await waitFor(() => {
    expect(screen.getByText("Arena indisponível")).toBeTruthy();
    expect(screen.getByText("Seu acesso a esta campanha foi revogado.")).toBeTruthy();
  });
});

test("gera actionId estável ao reenviar a mesma ação na mesma versão e novo actionId ao mudar ação ou versão", async () => {
  const sentBodies: Record<string, unknown>[] = [];
  let actionAttempt = 0;
  fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.endsWith("/action")) {
      actionAttempt += 1;
      const parsed = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
      sentBodies.push(parsed);
      if (actionAttempt === 1) {
        return { ok: false, status: 503, json: async () => ({ error: "Falha transitória" }) };
      }
      payload = body(actionAttempt, 5 + actionAttempt);
      return { ok: true, status: 200, json: async () => payload };
    }
    return { ok: true, status: 200, json: async () => payload };
  });
  vi.stubGlobal("fetch", fetchMock);

  render(<MultiplayerArena arenaId="qa" />);
  await waitFor(() => expect(screen.getByTestId("arena-view")).toBeTruthy());
  await waitFor(() => expect(mocks.lastOnAction).not.toBeNull());

  const castFlame: CombatAction = {
    type: "cast",
    actorId: "druid-1",
    spellId: "flame-strike",
    targetId: "foe-1",
  };
  // 1ª tentativa falha transitoriamente; versão permanece 1
  await act(async () => {
    await mocks.lastOnAction!(castFlame);
  });
  // Retry da MESMA ação na mesma versão reutiliza o MESMO actionId estável
  await act(async () => {
    await mocks.lastOnAction!(castFlame);
  });
  // Nova ação após versão avançar gera um actionId novo
  await act(async () => {
    await mocks.lastOnAction!({ type: "end-turn", actorId: "druid-1" });
  });

  expect(sentBodies).toHaveLength(3);
  expect(typeof sentBodies[0]!.actionId).toBe("string");
  expect(String(sentBodies[0]!.actionId).length).toBeGreaterThan(6);
  expect(sentBodies[1]!.actionId).toBe(sentBodies[0]!.actionId);
  expect(sentBodies[2]!.actionId).not.toBe(sentBodies[0]!.actionId);
});
