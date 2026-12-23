/**
 * @vitest-environment jsdom
 */
import { cleanup, render, screen, waitFor } from "@testing-library/react";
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
});

describe("LobbyClient", () => {
  test("renderiza salas em formato de lista com ocupação real sem texto de vagas fantasmas", async () => {
    const directory: Directory = {
      hasNext: false,
      rooms: [
        {
          code: "AOPO",
          name: "Vem Cabare",
          mode: "arena",
          difficulty: "standard",
          status: "open",
          occupancy: 1,
          onlineCount: 1,
          capacity: 6,
          protected: false,
          member: true,
          hostAlias: "Guardião AOPO",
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
        },
        {
          code: "RUN1",
          name: "Combate Ativo",
          mode: "arena",
          difficulty: "standard",
          status: "running",
          occupancy: 2,
          onlineCount: null,
          capacity: 6,
          protected: false,
          member: true,
          hostAlias: "Guardião RUN1",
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
    expect(screen.getByText("1/6 jogador")).toBeTruthy();
    expect(screen.getByText("3/6 jogadores")).toBeTruthy();
    expect(screen.getByText("2/6 na arena")).toBeTruthy();
    expect(screen.getByText(/Com senha/)).toBeTruthy();
    expect(screen.getByText(/Anfitrião Guardião AOPO/)).toBeTruthy();
    expect(screen.queryByText(/vagas ocupadas/i)).toBeNull();
    expect(screen.queryByText(/0 online/i)).toBeNull();

    const links = screen.getAllByRole("link");
    expect(
      links.some(
        (link) =>
          link.getAttribute("href") === "/lobby/AOPO" &&
          link.textContent === "Retomar",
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
  });

  test("exibe filtro Status padrão como Ativas e mensagem quando não há salas", async () => {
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
  });
});
