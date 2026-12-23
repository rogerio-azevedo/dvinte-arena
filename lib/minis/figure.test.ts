import { describe, expect, test } from "vitest";
import {
  floatSpriteScale,
  floatTextWidth,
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

  test("token nameplate keeps the full combatant name without verbose level suffixes", () => {
    expect(tokenStatusLabel("Centopeia monstruosa minúscula 2")).toBe(
      "Centopeia monstruosa minúscula 2",
    );
    expect(tokenStatusLabel("Hobgoblin guerreiro de 1º nível")).toBe("Hobgoblin guerreiro");
    expect(tokenStatusLabel("Orc guerreiro de 1º nível 1")).toBe("Orc guerreiro 1");
    expect(tokenStatusLabel("Ogro bárbaro de 4° nível 2")).toBe("Ogro bárbaro 2");
    expect(tokenStatusLabel("Blue psion de 1º nível (telepata)")).toBe("Blue psion (telepata)");
    expect(tokenStatusLabel("Construto astral de 9º nível")).toBe("Construto astral");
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

describe("float text", () => {
  test("critical hit text widens the canvas instead of clipping", () => {
    expect(floatTextWidth(110)).toBe(256);
    expect(floatTextWidth(397)).toBe(429);
    expect(floatSpriteScale(429, 128, 1.3)).toEqual({
      width: 0.6 * 1.3 * (429 / 128),
      height: 0.6 * 1.3,
    });
  });
});
