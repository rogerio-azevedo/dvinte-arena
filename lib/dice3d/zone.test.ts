import { describe, expect, test } from "vitest";
import { pickDiceZone } from "./zone";

describe("pickDiceZone", () => {
  test("covers the board so dice can roll freely", () => {
    const zone = pickDiceZone({ width: 800, height: 600, tokens: [] });
    expect(zone.x).toBe(16);
    expect(zone.y).toBe(16);
    expect(zone.w).toBe(768);
    expect(zone.h).toBe(568);
  });

  test("keeps a usable area on a small stage", () => {
    const zone = pickDiceZone({ width: 200, height: 180 });
    expect(zone.w).toBeGreaterThanOrEqual(240);
    expect(zone.h).toBeGreaterThanOrEqual(240);
  });
});
