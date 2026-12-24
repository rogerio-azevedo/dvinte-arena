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

  it("renderiza bandeja de propostas em 1 clique (Fatia 3B), aprova item e dispara onProposalApproved", async () => {
    const campaignId = "11111111-1111-4111-8111-111111111111";
    const sessionId = "22222222-2222-4222-8222-222222222222";
    const proposalId = "33333333-3333-4333-8333-333333333333";
    const onProposalApproved = vi.fn();

    fetchMock
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            liveSessionFeatureEnabled: true,
            mcpAllowedForUser: true,
            sessionId,
            campaignId,
            phase: "scene",
            readEnabled: true,
            proposeEnabled: true,
            pendingProposalsCount: 1,
            enabledAt: "2026-12-24T16:00:00.000Z",
            expiresAt: "2026-12-25T00:00:00.000Z",
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            sessionRevision: 3,
            sessionPhase: "scene",
            pending: [
              {
                id: proposalId,
                campaignId,
                sessionId,
                batchId: null,
                batchTitle: null,
                kind: "engine_command",
                title: "Ambiente sonoro: loop-campfire",
                command: {
                  type: "soundboard_set_loops",
                  loops: ["loop-campfire"],
                },
                safetySummary: "Ativa crepitar de fogueira ao fundo.",
                preview: {
                  commandType: "soundboard_set_loops",
                  publicEffect: true,
                  targetSummary: "Áudio ambiente de todos na mesa",
                  warnings: [],
                },
                baseRevision: 3,
                basePhase: "scene",
                invalidationPolicy: "soft_warn",
                status: "pending",
                staleness: "fresh",
                staleReason: null,
                expiresAt: "2026-12-25T00:00:00.000Z",
                resolvedAt: null,
                createdAt: "2026-12-24T16:05:00.000Z",
              },
            ],
            recentResolved: [],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ proposal: { id: proposalId, status: "approved" } }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            sessionRevision: 4,
            sessionPhase: "scene",
            pending: [],
            recentResolved: [],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      );

    render(
      <SessionCopilotBar
        campaignId={campaignId}
        sessionId={sessionId}
        phase="scene"
        revision={3}
        onProposalApproved={onProposalApproved}
      />,
    );

    const approveBtn = await screen.findByRole("button", { name: /^Aprovar$/i });
    expect(screen.getByText(/Ambiente sonoro: loop-campfire/i)).toBeTruthy();
    fireEvent.click(approveBtn);

    await waitFor(() => expect(onProposalApproved).toHaveBeenCalledTimes(1));
    expect(fetchMock).toHaveBeenCalledWith(
      `/api/mesa/${campaignId}/sessoes/${sessionId}/copilot-proposals/${proposalId}`,
      expect.objectContaining({ method: "POST" }),
    );
  });
});
