import { describe, expect, test } from "vitest";
import type { CombatState } from "@/lib/rules/types";
import { AOO_TIMEOUT_MS, expiredAooDecline, expiredDisabledTurn } from "./arena-session";

const pendingCombat = {
  pendingAoo: { reactorId: "pc-1", moverId: "m-1" },
} as unknown as CombatState;

describe("expiredAooDecline", () => {
  test("keeps the reaction window open while the board is still animating", () => {
    expect(AOO_TIMEOUT_MS).toBe(60_000);
  });

  test("declines for the reactor once the reaction window has run out", () => {
    expect(expiredAooDecline(pendingCombat, 0, AOO_TIMEOUT_MS)).toEqual({
      type: "decline-aoo",
      actorId: "pc-1",
    });
  });

  test("waits while the reactor still has time", () => {
    expect(expiredAooDecline(pendingCombat, 0, AOO_TIMEOUT_MS - 1)).toBeNull();
  });

  test("does nothing without a pending reaction", () => {
    expect(expiredAooDecline({} as CombatState, 0, AOO_TIMEOUT_MS * 2)).toBeNull();
  });
});

function disabledCombat(team: "party" | "monsters", conditions: string[]): CombatState {
  return {
    status: "active",
    turnIndex: 0,
    initiative: [{ id: "pc-1", total: 10, dex: 10 }],
    combatants: [{ id: "pc-1", team, conditions }],
  } as unknown as CombatState;
}

describe("expiredDisabledTurn", () => {
  test("ends a disabled hero's turn after the same wait as a reaction", () => {
    expect(expiredDisabledTurn(disabledCombat("party", ["disabled"]), 0, AOO_TIMEOUT_MS)).toEqual({
      type: "end-turn",
      actorId: "pc-1",
    });
  });

  test("waits, and ignores healthy heroes and monsters", () => {
    expect(expiredDisabledTurn(disabledCombat("party", ["disabled"]), 0, AOO_TIMEOUT_MS - 1)).toBeNull();
    expect(expiredDisabledTurn(disabledCombat("party", []), 0, AOO_TIMEOUT_MS)).toBeNull();
    expect(expiredDisabledTurn(disabledCombat("monsters", ["disabled"]), 0, AOO_TIMEOUT_MS)).toBeNull();
  });
});
