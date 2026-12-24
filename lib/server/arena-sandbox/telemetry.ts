import type { ArenaProgressionPolicy } from "@/lib/game/arena-sandbox";

export type ArenaSandboxTelemetryEvent =
  | {
      event: "policy_decided";
      lobbyId?: string;
      arenaId?: string;
      mode: "hotseat" | "multiplayer" | "pvp";
      policy: ArenaProgressionPolicy;
      campaignHeroCount: number;
      accountHeroCount: number;
    }
  | {
      event: "settlement";
      arenaId: string;
      stage: number;
      policy: ArenaProgressionPolicy;
      idempotentReplay: boolean;
      participantCount: number;
    }
  | {
      event: "cross_context_write_blocked";
      surface: string;
      reason: string;
      policy?: ArenaProgressionPolicy;
    }
  | {
      event: "access_denied";
      surface: string;
      reason: string;
    }
  | {
      event: "flag_blocked";
      surface: string;
      lobbyId?: string;
      arenaId?: string;
    };

/**
 * Instrumentação estruturada sem dados secretos, builds, e-mails ou notas do Mestre.
 */
export function logArenaSandboxEvent(payload: ArenaSandboxTelemetryEvent): void {
  const entry = {
    scope: "arena_sandbox",
    at: new Date().toISOString(),
    ...payload,
  };
  if (
    payload.event === "cross_context_write_blocked" ||
    payload.event === "access_denied" ||
    payload.event === "flag_blocked"
  ) {
    console.warn(JSON.stringify(entry));
  } else {
    console.info(JSON.stringify(entry));
  }
}
