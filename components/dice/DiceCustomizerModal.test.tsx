/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetDiceStyleClientCacheForTests } from "@/lib/client/dice-style";

vi.mock("./DiePreview3D", () => ({
  DiePreview3D: ({
    sides,
    appearance,
  }: {
    sides: number;
    appearance: { diceColor: string; labelColor: string; pattern: string; finish: string };
  }) => (
    <div
      data-testid="die-preview-3d"
      data-sides={sides}
      data-dice-color={appearance.diceColor}
      data-label-color={appearance.labelColor}
      data-pattern={appearance.pattern}
      data-finish={appearance.finish}
    >
      Preview d{sides}
    </div>
  ),
}));

import { DiceCustomizerModal } from "./DiceCustomizerModal";

describe("DiceCustomizerModal", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    cleanup();
    window.localStorage.clear();
    resetDiceStyleClientCacheForTests();
    fetchMock.mockReset();
    fetchMock.mockImplementation(async (_url: string, init?: RequestInit) => {
      if (init?.method === "PUT") {
        const parsed = JSON.parse(String(init.body)) as { style: unknown };
        return new Response(JSON.stringify({ style: parsed.style }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(
        JSON.stringify({ style: null, authenticated: true }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("lets the user pick a preset, customize a single die (d20), fix low contrast, and save to their account", async () => {
    const onClose = vi.fn();
    render(<DiceCustomizerModal open onClose={onClose} />);

    // Apply a preset for the whole set
    fireEvent.click(screen.getByRole("button", { name: /Mármore Real/i }));
    const preview = screen.getByTestId("die-preview-3d");
    expect(preview.getAttribute("data-pattern")).toBe("marble");
    expect(preview.getAttribute("data-finish")).toBe("gloss");

    // Switch scope to d20 only and give it Magma + Metálico + low-contrast numbers
    fireEvent.click(screen.getByRole("tab", { name: /d20/i }));
    fireEvent.click(screen.getByRole("button", { name: /^Magma/i }));
    fireEvent.click(screen.getByRole("button", { name: /^Metálico$/i }));

    const bodyColor = screen.getByLabelText("Cor do dado");
    const labelColor = screen.getByLabelText("Cor dos números");
    fireEvent.change(bodyColor, { target: { value: "#18141c" } });
    fireEvent.change(labelColor, { target: { value: "#201a26" } });

    // Low contrast warning appears and auto-fix resolves it
    expect(screen.getByText(/Baixo contraste/i)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Ajustar contraste/i }));
    expect(screen.queryByText(/Baixo contraste/i)).toBeNull();
    expect(screen.getByText(/1 customizado/i)).toBeTruthy();

    // Save persists both base set (marble/gloss) and d20 override (crackle/metallic)
    fireEvent.click(screen.getByRole("button", { name: /Salvar dados/i }));

    await waitFor(() => {
      const putCall = fetchMock.mock.calls.find(
        ([url, init]) =>
          url === "/api/user/dice-style" &&
          (init as RequestInit | undefined)?.method === "PUT",
      );
      expect(putCall).toBeDefined();
      const body = JSON.parse(String((putCall![1] as RequestInit).body)) as {
        style: {
          all: { pattern: string; finish: string };
          bySides?: Record<string, { pattern: string; finish: string; diceColor: string }>;
        };
      };
      expect(body.style.all.pattern).toBe("marble");
      expect(body.style.all.finish).toBe("gloss");
      expect(body.style.bySides?.["20"]?.pattern).toBe("crackle");
      expect(body.style.bySides?.["20"]?.finish).toBe("metallic");
      expect(body.style.bySides?.["20"]?.diceColor).toBe("#18141c");
    });
  });

  it("restores table default palette by sending style: null", async () => {
    render(<DiceCustomizerModal open onClose={() => {}} />);
    fireEvent.click(
      screen.getByRole("button", { name: /Restaurar padrão da mesa/i }),
    );

    await waitFor(() => {
      const putCall = fetchMock.mock.calls.find(
        ([url, init]) =>
          url === "/api/user/dice-style" &&
          (init as RequestInit | undefined)?.method === "PUT",
      );
      expect(putCall).toBeDefined();
      expect(JSON.parse(String((putCall![1] as RequestInit).body))).toEqual({
        style: null,
      });
    });
  });

  it("focuses the d20 preview when picking Kit Aventureiro and saves locally for guests without PUT", async () => {
    fetchMock.mockImplementation(async () =>
      new Response(JSON.stringify({ style: null, authenticated: false }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    const onClose = vi.fn();
    render(<DiceCustomizerModal open onClose={onClose} />);

    // Wait for initial guest hydration
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith("/api/user/dice-style", {
        cache: "no-store",
      });
    });

    fireEvent.click(screen.getByRole("button", { name: /Kit Aventureiro/i }));
    const preview = screen.getByTestId("die-preview-3d");
    expect(preview.getAttribute("data-sides")).toBe("20");
    expect(preview.getAttribute("data-pattern")).toBe("crackle");
    expect(preview.getAttribute("data-finish")).toBe("metallic");

    fireEvent.click(screen.getByRole("button", { name: /Salvar dados/i }));

    await waitFor(() => {
      expect(screen.getByText(/Kit salvo neste navegador/i)).toBeTruthy();
    });
    const putCalls = fetchMock.mock.calls.filter(
      ([, init]) => (init as RequestInit | undefined)?.method === "PUT",
    );
    expect(putCalls).toHaveLength(0);
  });
});
