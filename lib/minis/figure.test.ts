import { describe, expect, test } from "vitest";
import {
  healthColor,
  showsHpNumbers,
  statusHpLabel,
  statusPlateWidth,
  statusSpriteWidth,
  tokenStatusLabel,
} from "./figure";

describe("token health", () => {
  test("party tokens show current and maximum hit points", () => {
    expect(showsHpNumbers("party")).toBe(true);
    expect(statusHpLabel(10, 20)).toBe("10/20");
  });

  test("monster tokens show only the name", () => {
    expect(showsHpNumbers("monsters")).toBe(false);
  });

  test("token nameplate keeps the full combatant name", () => {
    expect(tokenStatusLabel("Centopeia monstruosa minúscula 2")).toBe(
      "Centopeia monstruosa minúscula 2",
    );
  });

  test("long names widen the nameplate instead of clipping", () => {
    expect(statusPlateWidth(180)).toBe(256);
    expect(statusPlateWidth(400)).toBe(432);
    expect(statusSpriteWidth(512)).toBeCloseTo(2.6);
  });

  test("the bar uses the same green, yellow and red limits as the old site", () => {
    expect(healthColor(13, 20)).toBe("#4ade80");
    expect(healthColor(12, 20)).toBe("#fbbf24");
    expect(healthColor(6, 20)).toBe("#ef4444");
  });
});
