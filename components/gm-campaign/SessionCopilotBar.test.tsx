/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SessionCopilotBar } from "./SessionCopilotBar";

describe("SessionCopilotBar (Fatia 3A)", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("não renderiza nada quando MCP_LIVE_SESSION_ENABLED está desligado", async () => {
    const campaignId = "11111111-1111-4111-8111-111111111111";
    const sessionId = "22222222-2222-4222-8222-222222222222";
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          liveSessionFeatureEnabled: false,
          mcpAllowedForUser: false,
          sessionId,
          campaignId,
          phase: "scene",
          readEnabled: false,
          enabledAt: null,
          expiresAt: null,
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );

    const { container } = render(
      <SessionCopilotBar campaignId={campaignId} sessionId={sessionId} phase="scene" />,
    );
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(container.textContent).toBe("");
  });

  it("permite ao Mestre ativar e desativar o toggle de leitura ao vivo com 1 clique", async () => {
    const campaignId = "11111111-1111-4111-8111-111111111111";
    const sessionId = "22222222-2222-4222-8222-222222222222";

    fetchMock
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            liveSessionFeatureEnabled: true,
            mcpAllowedForUser: true,
            sessionId,
            campaignId,
            phase: "scene",
            readEnabled: false,
            enabledAt: null,
            expiresAt: null,
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            liveSessionFeatureEnabled: true,
            mcpAllowedForUser: true,
            sessionId,
            campaignId,
            phase: "scene",
            readEnabled: true,
            enabledAt: "2026-12-24T16:00:00.000Z",
            expiresAt: "2026-12-25T00:00:00.000Z",
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      );

    render(
      <SessionCopilotBar campaignId={campaignId} sessionId={sessionId} phase="scene" />,
    );

    const enableBtn = await screen.findByRole("button", { name: /Ativar leitura/i });
    fireEvent.click(enableBtn);

    await waitFor(() =>
      expect(screen.getByRole("button", { name: /Desligar/i })).toBeTruthy(),
    );
    expect(fetchMock).toHaveBeenLastCalledWith(
      `/api/mesa/${campaignId}/sessoes/${sessionId}/copilot`,
      expect.objectContaining({ method: "POST" }),
    );
  });
});
