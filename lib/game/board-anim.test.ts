import { describe, expect, test } from "vitest";
import type { AttackFx } from "./attack-fx";
import { attackFxPending, shouldAnimateMove, shouldHoldFalls, targetReactionClip } from "./board-anim";

const goblinMove = {
  actorId: "gob",
  path: [
    { x: 4, y: 1 },
    { x: 3, y: 1 },
    { x: 2, y: 1 },
  ],
};

describe("shouldAnimateMove", () => {
  test("does not replay the previous walk when a later attack only grows the log", () => {
    expect(shouldAnimateMove(goblinMove, goblinMove)).toBe(false);
  });

  test("animates when the mover or the path actually changes", () => {
    expect(shouldAnimateMove(undefined, goblinMove)).toBe(true);
    expect(
      shouldAnimateMove(goblinMove, {
        actorId: "gob",
        path: [
          { x: 2, y: 1 },
          { x: 1, y: 1 },
        ],
      }),
    ).toBe(true);
  });

  test("ignores a missing or single-cell lastMove", () => {
    expect(shouldAnimateMove(goblinMove, undefined)).toBe(false);
    expect(shouldAnimateMove(undefined, { actorId: "gob", path: [{ x: 2, y: 1 }] })).toBe(false);
  });
});

describe("shouldHoldFalls", () => {
  test("holds the fall while playback is running or the log is still unprocessed", () => {
    expect(shouldHoldFalls(true, 12, 12)).toBe(true);
    expect(shouldHoldFalls(false, 12, 8)).toBe(true);
    expect(shouldHoldFalls(false, 12, 12)).toBe(false);
  });
});

describe("targetReactionClip", () => {
  test("a standing target dodges a miss and reacts to a hit", () => {
    expect(targetReactionClip(false, "miss")).toBe("dodge");
    expect(targetReactionClip(false, "hit")).toBe("hit");
    expect(targetReactionClip(false, "crit")).toBe("hit");
  });

  test("a fallen target stays down on a miss and on a hit", () => {
    expect(targetReactionClip(true, "miss")).toBe("none");
    expect(targetReactionClip(true, "hit")).toBe("none");
    expect(targetReactionClip(true, "crit")).toBe("none");
  });
});

describe("attackFxPending", () => {
  test("holds the target presentation while that attack is still queued", () => {
    const fx: AttackFx[] = [
      { actorId: "pc", targetId: "gob", outcome: "hit", damage: 15, killed: true },
    ];
    expect(attackFxPending(fx, "gob")).toBe(true);
    expect(attackFxPending(fx, "pc")).toBe(false);
    expect(attackFxPending([], "gob")).toBe(false);
  });
});
