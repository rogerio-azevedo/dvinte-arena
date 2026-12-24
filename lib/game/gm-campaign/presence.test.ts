import { describe, expect, it } from "vitest";
import {
  evaluateMemberSessionPresence,
  SESSION_PRESENCE_GRACE_WINDOW_MS,
  SESSION_PRESENCE_JOIN_GRACE_MS,
  SESSION_PRESENCE_ONLINE_TTL_MS,
  sessionPresenceHeartbeatSchema,
} from "./presence";

describe("Presença real por sessão (Fatia A)", () => {
  const T0 = 1_700_000_000_000;

  it("retorna indeterminate quando o rastreamento de presença não está disponível (fail-closed)", () => {
    expect(
      evaluateMemberSessionPresence({
        tabs: [
          {
            clientTabId: "tab-12345678",
            visibilityState: "visible",
            lastHeartbeatAtMs: T0,
            disconnectedAtMs: null,
          },
        ],
        sessionOpenedAtMs: T0 - 120_000,
        nowMs: T0 + 1_000,
        presenceTrackingAvailable: false,
      }),
    ).toBe("indeterminate");
  });

  it("mantém jogador sem heartbeat como indeterminate dentro da janela de entrada e absent após a janela", () => {
    expect(
      evaluateMemberSessionPresence({
        tabs: [],
        sessionOpenedAtMs: T0,
        nowMs: T0 + SESSION_PRESENCE_JOIN_GRACE_MS - 1_000,
      }),
    ).toBe("indeterminate");

    expect(
      evaluateMemberSessionPresence({
        tabs: [],
        sessionOpenedAtMs: T0,
        nowMs: T0 + SESSION_PRESENCE_JOIN_GRACE_MS,
      }),
    ).toBe("absent");
  });

  it("transita Online -> Indeterminado (grace window) -> Ausente conforme TTL do heartbeat", () => {
    const tab = {
      clientTabId: "tab-alpha-1",
      visibilityState: "visible" as const,
      lastHeartbeatAtMs: T0,
      disconnectedAtMs: null,
    };

    expect(
      evaluateMemberSessionPresence({
        tabs: [tab],
        sessionOpenedAtMs: T0 - 60_000,
        nowMs: T0 + SESSION_PRESENCE_ONLINE_TTL_MS,
      }),
    ).toBe("online");

    expect(
      evaluateMemberSessionPresence({
        tabs: [tab],
        sessionOpenedAtMs: T0 - 60_000,
        nowMs: T0 + SESSION_PRESENCE_ONLINE_TTL_MS + 1_000,
      }),
    ).toBe("indeterminate");

    expect(
      evaluateMemberSessionPresence({
        tabs: [tab],
        sessionOpenedAtMs: T0 - 60_000,
        nowMs: T0 + SESSION_PRESENCE_ONLINE_TTL_MS + SESSION_PRESENCE_GRACE_WINDOW_MS + 1_000,
      }),
    ).toBe("absent");
  });

  it("agrega múltiplas abas/dispositivos: 1 aba ativa mantém o jogador Online mesmo se outra aba saiu ou expirou", () => {
    const state = evaluateMemberSessionPresence({
      tabs: [
        {
          clientTabId: "tab-closed-1",
          visibilityState: "visible",
          lastHeartbeatAtMs: T0 - 10_000,
          disconnectedAtMs: T0 - 5_000,
        },
        {
          clientTabId: "tab-stale-2",
          visibilityState: "hidden",
          lastHeartbeatAtMs: T0 - 200_000,
          disconnectedAtMs: null,
        },
        {
          clientTabId: "tab-mobile-3",
          visibilityState: "visible",
          lastHeartbeatAtMs: T0 - 10_000,
          disconnectedAtMs: null,
        },
      ],
      sessionOpenedAtMs: T0 - 300_000,
      nowMs: T0,
    });
    expect(state).toBe("online");
  });

  it("marca ausente imediatamente quando todas as abas enviam leave", () => {
    const state = evaluateMemberSessionPresence({
      tabs: [
        {
          clientTabId: "tab-only-1",
          visibilityState: "visible",
          lastHeartbeatAtMs: T0 - 1_000,
          disconnectedAtMs: T0,
        },
      ],
      sessionOpenedAtMs: T0 - 5_000,
      nowMs: T0 + 100,
    });
    expect(state).toBe("absent");
  });

  it("rejeita campos forjados como userId no payload de heartbeat (anti-spoofing)", () => {
    const ok = sessionPresenceHeartbeatSchema.safeParse({
      clientTabId: "tab_valid_1234",
      status: "active",
      visibilityState: "visible",
    });
    expect(ok.success).toBe(true);

    const forged = sessionPresenceHeartbeatSchema.safeParse({
      clientTabId: "tab_valid_1234",
      status: "active",
      visibilityState: "visible",
      userId: "victim-user-id",
    });
    expect(forged.success).toBe(false);
  });
});
