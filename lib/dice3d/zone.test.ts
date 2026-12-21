import { describe, expect, test } from "vitest";
import { pickDiceZone } from "./zone";

describe("pickDiceZone", () => {
  test("prefers the bottom-right corner when the board is empty", () => {
    const zone = pickDiceZone({ width: 800, height: 600, tokens: [] });
    expect(zone.size).toBeGreaterThanOrEqual(240);
    expect(zone.x).toBeGreaterThan(400);
    expect(zone.y).toBeGreaterThan(300);
  });

  test("moves away from tokens clustered in the top-left", () => {
    const zone = pickDiceZone({
      width: 800,
      height: 600,
      tokens: [
        { id: "a", x: 80, y: 80, r: 28 },
        { id: "b", x: 140, y: 90, r: 28 },
        { id: "c", x: 100, y: 150, r: 28 },
      ],
    });
    expect(zone.x + zone.size / 2).toBeGreaterThan(300);
    expect(zone.y + zone.size / 2).toBeGreaterThan(250);
  });

  test("avoids HUD panels covering the preferred corner", () => {
    const zone = pickDiceZone({
      width: 800,
      height: 600,
      tokens: [],
      avoid: [{ x: 520, y: 320, w: 280, h: 280 }],
    });
    const overlap =
      Math.max(0, Math.min(zone.x + zone.size, 800) - Math.max(zone.x, 520)) *
      Math.max(0, Math.min(zone.y + zone.size, 600) - Math.max(zone.y, 320));
    expect(overlap).toBeLessThan(zone.size * zone.size * 0.35);
  });
});
