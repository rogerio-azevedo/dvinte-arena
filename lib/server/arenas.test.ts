import { describe, expect, test } from "vitest";
import { arenaVersionConflict } from "./arena-version";

describe("arenaVersionConflict", () => {
  test("flags a stale write so the route can answer 409", () => {
    expect(arenaVersionConflict(3, 4)).toBe(true);
  });

  test("allows a write that still matches the loaded version", () => {
    expect(arenaVersionConflict(4, 4)).toBe(false);
  });
});
