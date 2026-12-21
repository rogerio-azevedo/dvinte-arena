import { describe, expect, test } from "vitest";
import type { CombatState } from "@/lib/rules/types";
import { AOO_TIMEOUT_MS, expiredAooDecline } from "./arena-session";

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
