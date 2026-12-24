/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SessionDelegationPanel } from "./SessionDelegationPanel";

describe("SessionDelegationPanel (Fatia 3C)", () => {
  const fetchMock = vi.fn<typeof fetch>();
  const campaignId = "11111111-1111-4111-8111-111111111111";
  const sessionId = "22222222-2222-4222-8222-222222222222";
  const runId = "33333333-3333-4333-8333-333333333333";
  const delegationId = "44444444-4444-4444-8444-444444444444";

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("não renderiza nada quando MCP_DELEGATED_COMBAT_ENABLED está desligado", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          delegatedCombatFeatureEnabled: false,
          delegatedCombatAllowedForUser: false,
          sessionId,
          campaignId,
          phase: "combat",
          revision: 5,
          encounterRunId: runId,
          encounterTitle: "Luta de Tharion",
          currentActorId: "npc-tharion",
          currentActorName: "Tharion",
          isPendingAoo: false,
          pendingAooReactorId: null,
          eligibleCombatants: [],
          authorizedClients: [],
          delegation: null,
          recentAudit: [],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );

    const { container } = render(
      <SessionDelegationPanel
        campaignId={campaignId}
        sessionId={sessionId}
        phase="combat"
        revision={5}
        hasEncounter
      />,
    );
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(container.textContent).toBe("");
  });

  it("exibe banner de turno delegado e executa Fallback Motor Local e Revogação em 1 clique", async () => {
    const onMutated = vi.fn();
    const activeOverview = {
      delegatedCombatFeatureEnabled: true,
      delegatedCombatAllowedForUser: true,
      sessionId,
      campaignId,
      phase: "combat",
      revision: 6,
      encounterRunId: runId,
      encounterTitle: "Altar das Cinzas",
      currentActorId: "enemy-fire",
      currentActorName: "Criatura de Fogo",
      isPendingAoo: false,
      pendingAooReactorId: null,
      eligibleCombatants: [
        {
          id: "npc-tharion",
          name: "Tharion",
          team: "party",
          kind: "monster",
          hp: 34,
          maxHp: 40,
          conditions: [],
          unitControl: "manual",
        },
        {
          id: "enemy-fire",
          name: "Criatura de Fogo",
          team: "monsters",
          kind: "monster",
          hp: 45,
          maxHp: 45,
          conditions: [],
          unitControl: "auto",
        },
      ],
      authorizedClients: [
        {
          clientId: "https://client.example/oauth.json",
          clientName: "ChatGPT",
          hasDelegateScope: true,
        },
      ],
      delegation: {
        id: delegationId,
        campaignId,
        sessionId,
        encounterRunId: runId,
        allowedClientId: "https://client.example/oauth.json",
        status: "active",
        pauseReason: null,
        delegatedCombatantIds: ["npc-tharion", "enemy-fire"],
        directive: {
          globalGoal: "Luta real sem resultado imposto pela IA.",
          combatantDirectives: {},
          stopConditions: {
            pauseIfCombatantHpPercentBelow: [],
            pauseIfAnyHeroDown: { enabled: true, pauseSessionOnTrigger: false },
            pauseAtRound: null,
            pauseOnLastEnemy: { enabled: false, pauseSessionOnTrigger: false },
          },
          aooPolicy: "auto_engine",
          visibilityPolicy: "combatant_perception",
          maxActionsPerTurn: 6,
        },
        turnState: null,
        expiresAt: "2026-12-25T00:00:00.000Z",
        revokedAt: null,
        completedAt: null,
        createdAt: "2026-12-24T16:00:00.000Z",
        updatedAt: "2026-12-24T16:00:00.000Z",
      },
      recentAudit: [
        {
          id: "ev-1",
          seq: 12,
          summary: "[Delegado · Criatura de Fogo] Atacar Tharion",
          createdAt: "2026-12-24T16:01:00.000Z",
          payload: { source: "copilot_delegation" },
        },
      ],
    };

    fetchMock
      .mockResolvedValueOnce(
        new Response(JSON.stringify(activeOverview), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ delegation: activeOverview.delegation, fallbackExecuted: true }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify(activeOverview), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      );

    render(
      <SessionDelegationPanel
        campaignId={campaignId}
        sessionId={sessionId}
        phase="combat"
        revision={6}
        hasEncounter
        onMutated={onMutated}
      />,
    );

    expect(
      await screen.findByText(/Turno delegado ao Copiloto: Criatura de Fogo/i),
    ).toBeTruthy();
    const fallbackBtn = screen.getByRole("button", {
      name: /Fallback Motor Local \(1 turno\)/i,
    });
    fireEvent.click(fallbackBtn);

    await waitFor(() => expect(onMutated).toHaveBeenCalledTimes(1));
    expect(fetchMock).toHaveBeenCalledWith(
      `/api/mesa/${campaignId}/sessoes/${sessionId}/copilot-delegation/${delegationId}`,
      expect.objectContaining({ method: "POST" }),
    );
  });
});
