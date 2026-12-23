/**
 * @vitest-environment jsdom
 */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { LobbyClient } from "./LobbyClient";
import type { Directory } from "@/lib/server/lobby-directory";

const mockPush = vi.fn();
const mockRoomRequest = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
}));

vi.mock("@/lib/client/lobby", () => ({
  roomRequest: (...args: unknown[]) => mockRoomRequest(...args),
  roomMessage: (err: unknown) =>
    err instanceof Error ? err.message : "Erro ao carregar lobby.",
}));

beforeEach(() => {
  mockPush.mockReset();
  mockRoomRequest.mockReset();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("LobbyClient", () => {
  test("renderiza contagem real de jogadores dentro, etapa preservada, status Pausada e botão Excluir apenas para o criador", async () => {
    const directory: Directory = {
      hasNext: false,
      rooms: [
        {
          code: "AOPO",
          name: "Vem Cabare",
          mode: "arena",
          difficulty: "standard",
          status: "paused",
          occupancy: 0,
          onlineCount: 0,
          capacity: 6,
          partySize: 2,
          protected: false,
          member: true,
          isHost: true,
          hostAlias: "Guardião AOPO",
          arenaMode: "multiplayer",
          stage: 3,
          maxStage: 8,
          arenaStatus: "active",
        },
        {
          code: "K9M2",
          name: "Guardiões do Vale",
          mode: "arena",
          difficulty: "standard",
          status: "open",
          occupancy: 3,
          onlineCount: 3,
          capacity: 6,
          protected: true,
          member: false,
          isHost: false,
        },
        {
          code: "RUN1",
          name: "Combate Ativo",
          mode: "arena",
          difficulty: "standard",
          status: "running",
          occupancy: 1,
          onlineCount: 1,
          capacity: 6,
          partySize: 4,
          protected: false,
          member: true,
          isHost: false,
          hostAlias: "Guardião RUN1",
          arenaMode: "multiplayer",
          stage: 5,
          maxStage: 8,
          arenaStatus: "active",
        },
      ],
    };
    mockRoomRequest.mockResolvedValue(directory);

    const { container } = render(<LobbyClient />);

    await waitFor(() => {
      expect(screen.getByText("Vem Cabare")).toBeTruthy();
    });

    const rows = container.querySelectorAll("article");
    expect(rows).toHaveLength(3);
    expect(screen.getByText("0/2 na arena")).toBeTruthy();
    expect(screen.getByText("3/6 jogadores")).toBeTruthy();
    expect(screen.getByText("1/4 na arena")).toBeTruthy();
    expect(screen.getByText("Etapa 3/8")).toBeTruthy();
    expect(screen.getByText("Etapa 5/8")).toBeTruthy();
    expect(screen.getAllByText("Pausada").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText(/Com senha/)).toBeTruthy();
    expect(screen.getByText(/Anfitrião Guardião AOPO/)).toBeTruthy();

    const links = screen.getAllByRole("link");
    expect(
      links.some(
        (link) =>
          link.getAttribute("href") === "/lobby/AOPO" &&
          link.textContent === "Continuar",
      ),
    ).toBe(true);
    expect(
      links.some(
        (link) =>
          link.getAttribute("href") === "/lobby/K9M2" &&
          link.textContent === "Entrar",
      ),
    ).toBe(true);
    expect(
      links.some(
        (link) =>
          link.getAttribute("href") === "/lobby/RUN1" &&
          link.textContent === "Retomar",
      ),
    ).toBe(true);

    const deleteButtons = screen.getAllByRole("button", { name: /Excluir sala/ });
    expect(deleteButtons).toHaveLength(1);
    expect(deleteButtons[0]?.getAttribute("aria-label")).toBe(
      "Excluir sala Vem Cabare",
    );
  });

  test("exclui sala do criador após confirmação e atualiza a lista", async () => {
    const initialDirectory: Directory = {
      hasNext: false,
      rooms: [
        {
          code: "AOPO",
          name: "Vem Cabare",
          mode: "arena",
          difficulty: "standard",
          status: "paused",
          occupancy: 0,
          onlineCount: 0,
          capacity: 6,
          partySize: 2,
          protected: false,
          member: true,
          isHost: true,
          hostAlias: "Guardião AOPO",
          arenaMode: "multiplayer",
          stage: 2,
          maxStage: 8,
          arenaStatus: "party_won",
        },
      ],
    };
    mockRoomRequest
      .mockResolvedValueOnce(initialDirectory)
      .mockResolvedValueOnce({ deleted: true, code: "AOPO" })
      .mockResolvedValueOnce({ rooms: [], hasNext: false });

    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(true);

    render(<LobbyClient />);

    await waitFor(() => {
      expect(screen.getByText("Etapa 2/8 vencida")).toBeTruthy();
    });

    fireEvent.click(
      screen.getByRole("button", { name: "Excluir sala Vem Cabare" }),
    );

    expect(confirmSpy).toHaveBeenCalledTimes(1);
    await waitFor(() => {
      expect(mockRoomRequest).toHaveBeenCalledWith(
        "/code/AOPO",
        undefined,
        undefined,
        "DELETE",
      );
    });
    await waitFor(() => {
      expect(screen.queryByText("Vem Cabare")).toBeNull();
    });
  });

  test("não exclui sala quando confirmação é cancelada", async () => {
    mockRoomRequest.mockResolvedValueOnce({
      hasNext: false,
      rooms: [
        {
          code: "AOPO",
          name: "Vem Cabare",
          mode: "arena",
          difficulty: "standard",
          status: "paused",
          occupancy: 0,
          onlineCount: 0,
          capacity: 6,
          partySize: 2,
          protected: false,
          member: true,
          isHost: true,
          hostAlias: "Guardião AOPO",
          arenaMode: "multiplayer",
          stage: 3,
          maxStage: 8,
          arenaStatus: "active",
        },
      ],
    });
    vi.spyOn(window, "confirm").mockReturnValue(false);

    render(<LobbyClient />);

    await waitFor(() => {
      expect(screen.getByText("Vem Cabare")).toBeTruthy();
    });

    fireEvent.click(
      screen.getByRole("button", { name: "Excluir sala Vem Cabare" }),
    );

    expect(mockRoomRequest).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Vem Cabare")).toBeTruthy();
  });

  test("exibe filtro Status padrão como Ativas com opção Pausada e mensagem quando não há salas", async () => {
    mockRoomRequest.mockResolvedValue({ rooms: [], hasNext: false });

    render(<LobbyClient />);

    await waitFor(() => {
      expect(
        screen.getByText("Nenhuma sala para esses filtros."),
      ).toBeTruthy();
    });

    const statusSelect = screen.getByLabelText("Status") as HTMLSelectElement;
    expect(statusSelect.value).toBe("all");
    expect(statusSelect.options[0]?.textContent).toBe("Ativas");
    expect(
      Array.from(statusSelect.options).some(
        (option) => option.value === "paused" && option.textContent === "Pausada",
      ),
    ).toBe(true);
  });
});
