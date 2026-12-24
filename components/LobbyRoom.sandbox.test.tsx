/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { generateCharacter } from "@/lib/game/generate-character";
import type { LobbyView } from "@/lib/server/lobby-view";
import { LobbyRoom } from "./LobbyRoom";

const mocks = vi.hoisted(() => ({
  replace: vi.fn(),
  roomRequest: vi.fn(),
  fetchPlayableCampaignHeroes: vi.fn(),
  accountHeroes: [] as ReturnType<typeof generateCharacter>[],
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mocks.replace }),
}));

vi.mock("@/lib/client/characters", () => ({
  EMPTY_CHARACTERS: [],
  ensureCharacters: vi.fn(async () => mocks.accountHeroes),
  loadCharacters: () => mocks.accountHeroes,
  subscribeCharacters: () => () => {},
}));

vi.mock("@/lib/client/lobby", () => ({
  roomRequest: mocks.roomRequest,
  roomMessage: (err: unknown) => (err instanceof Error ? err.message : "Erro"),
  RoomRequestError: class extends Error {
    constructor(
      message: string,
      readonly status: number,
    ) {
      super(message);
    }
  },
}));

vi.mock("@/lib/client/arena-sandbox", () => ({
  fetchPlayableCampaignHeroes: mocks.fetchPlayableCampaignHeroes,
}));

class MockEventSource {
  onmessage: (() => void) | null = null;
  addEventListener() {}
  close() {}
}

function makeLobbyView(overrides: Partial<LobbyView> = {}): LobbyView {
  return {
    id: "lobby_sbx",
    code: "SBX1",
    name: "Sala Sandbox",
    difficulty: "adventurer",
    progressionPolicy: "legacy-persistent",
    mixedSandbox: false,
    sandboxEnabled: true,
    protected: false,
    version: 1,
    observedAt: Date.now(),
    onlineCount: 2,
    hostId: "u_a",
    playerIds: ["u_a", "u_b"],
    characterIds: { u_b: "pc_b" },
    readyIds: ["u_b"],
    status: "open",
    maxPlayers: 6,
    you: "u_a",
    players: [
      { id: "u_a", name: "Jogador A", isHost: true, ready: false, online: true },
      {
        id: "u_b",
        name: "Jogador B",
        isHost: false,
        ready: true,
        online: true,
        character: { name: "Avulso B", classId: "cleric", level: 2, sourceKind: "account-character" },
      },
    ],
    ...overrides,
  };
}

beforeEach(() => {
  vi.stubGlobal("EventSource", MockEventSource);
  mocks.replace.mockReset();
  mocks.roomRequest.mockReset();
  mocks.fetchPlayableCampaignHeroes.mockReset();
  mocks.accountHeroes = [
    { ...generateCharacter({ classId: "fighter", level: 3, seed: 1 }), id: "pc_a", name: "Avulso A" },
  ];
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test("exibe seções Meus personagens e Personagens de campanha, envia heroRef tipado e exibe banner global Arena Sandbox em sala mista", async () => {
  const initialRoom = makeLobbyView();
  const sandboxRoom = makeLobbyView({
    version: 2,
    progressionPolicy: "sandbox",
    mixedSandbox: true,
    yourHeroRef: { kind: "campaign-hero", campaignId: "camp_1", heroId: "hero_kael" },
    readyIds: [],
    players: [
      {
        id: "u_a",
        name: "Jogador A",
        isHost: true,
        ready: false,
        online: true,
        character: {
          name: "Sintético Kael",
          classId: "fighter",
          classesSummary: "Guerreiro 7 / Justiciar 6",
          level: 13,
          sourceKind: "campaign-hero",
          campaignTitle: "Campanha Sintética",
        },
      },
      {
        id: "u_b",
        name: "Jogador B",
        isHost: false,
        ready: false,
        online: true,
        character: { name: "Avulso B", classId: "cleric", level: 2, sourceKind: "account-character" },
      },
    ],
  });

  mocks.fetchPlayableCampaignHeroes.mockResolvedValue({
    sandboxEnabled: true,
    campaignHeroes: [
      {
        ref: { kind: "campaign-hero", campaignId: "camp_1", heroId: "hero_kael" },
        name: "Sintético Kael",
        raceId: "human",
        classId: "fighter",
        classes: [
          { classId: "fighter", level: 7 },
          { classId: "justiciar", level: 6 },
        ],
        level: 13,
        campaignTitle: "Campanha Sintética",
        sourceRevision: "rev_1",
      },
    ],
  });

  mocks.roomRequest.mockImplementation(async (path: string, body?: unknown) => {
    if (path === "/code/SBX1") return initialRoom;
    if (path === "/lobby_sbx/character") {
      expect(body).toEqual({
        heroRef: { kind: "campaign-hero", campaignId: "camp_1", heroId: "hero_kael" },
      });
      return sandboxRoom;
    }
    return initialRoom;
  });

  render(<LobbyRoom code="SBX1" />);

  await waitFor(() => {
    expect(screen.getByText("Meus personagens")).toBeTruthy();
    expect(screen.getByText("Personagens de campanha")).toBeTruthy();
    expect(screen.getByText(/Sintético Kael/)).toBeTruthy();
  });

  expect(screen.queryByRole("status", { name: "Aviso de Arena Sandbox" })).toBeNull();

  fireEvent.click(screen.getByRole("button", { name: /Sintético Kael/ }));

  await waitFor(() => {
    expect(screen.getByText("Arena Sandbox")).toBeTruthy();
    expect(screen.getByText(/Sala mista · modo isolado para todos/)).toBeTruthy();
    expect(
      screen.getByText(
        /XP, saques, dinheiro, consumo e alterações desta partida não serão gravados nos personagens oficiais\./,
      ),
    ).toBeTruthy();
  });
});

test("oculta seção de personagens de campanha quando flag sandbox está desligada", async () => {
  mocks.fetchPlayableCampaignHeroes.mockResolvedValue({
    sandboxEnabled: false,
    campaignHeroes: [],
  });
  mocks.roomRequest.mockResolvedValue(
    makeLobbyView({ sandboxEnabled: false }),
  );

  render(<LobbyRoom code="SBX1" />);

  await waitFor(() => {
    expect(screen.getByText("Meus personagens")).toBeTruthy();
  });
  expect(screen.queryByText("Personagens de campanha")).toBeNull();
});
