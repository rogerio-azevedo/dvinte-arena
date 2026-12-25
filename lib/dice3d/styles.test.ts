import { describe, expect, it } from "vitest";
import { resolveThrowAppearance } from "./board-dice";
import {
  DICE_PRESETS,
  LOW_CONTRAST_THRESHOLD,
  contrastRatio,
  countCustomOverrides,
  diceCustomizationSchema,
  hasLowContrast,
  resolveDieAppearance,
  sanitizeDiceCustomization,
  suggestedLabelColor,
  type DiceCustomization,
} from "./styles";

describe("dice3d styles & validation", () => {
  it("normalizes hex colors and prunes redundant bySides entries equal to all", () => {
    const parsed = diceCustomizationSchema.parse({
      all: {
        diceColor: "#AABBCC",
        labelColor: "#112233",
        pattern: "marble",
        patternColor: "#DDEEFF",
        finish: "gloss",
      },
      bySides: {
        "6": {
          diceColor: "#aabbcc",
          labelColor: "#112233",
          pattern: "marble",
          patternColor: "#ddeeff",
          finish: "gloss",
        },
        "20": {
          diceColor: "#17131A",
          labelColor: "#FFE099",
          pattern: "crackle",
          patternColor: "#FF5A1F",
          finish: "metallic",
        },
      },
    });

    expect(parsed.all.diceColor).toBe("#aabbcc");
    expect(parsed.bySides?.[6]).toBeUndefined();
    expect(parsed.bySides?.[20]).toEqual({
      diceColor: "#17131a",
      labelColor: "#ffe099",
      pattern: "crackle",
      patternColor: "#ff5a1f",
      finish: "metallic",
    });
    expect(countCustomOverrides(parsed)).toBe(1);
  });

  it("rejects malformed colors safely via sanitizeDiceCustomization", () => {
    expect(
      sanitizeDiceCustomization({
        all: {
          diceColor: "red",
          labelColor: "#ffffff",
          pattern: "solid",
          finish: "matte",
        },
      }),
    ).toBeNull();

    expect(sanitizeDiceCustomization(null)).toBeNull();
  });

  it("resolves per-die overrides and maps d3 onto d6 visual sides", () => {
    const custom: DiceCustomization = {
      all: {
        diceColor: "#f4efe4",
        labelColor: "#1a120e",
        pattern: "solid",
        patternColor: "#d9ccb4",
        finish: "matte",
      },
      bySides: {
        6: {
          diceColor: "#6d141c",
          labelColor: "#fae09e",
          pattern: "scales",
          patternColor: "#c93b2b",
          finish: "metallic",
        },
        20: {
          diceColor: "#17131a",
          labelColor: "#ffe099",
          pattern: "crackle",
          patternColor: "#ff5a1f",
          finish: "gloss",
        },
      },
    };

    expect(resolveDieAppearance(custom, 20)?.pattern).toBe("crackle");
    expect(resolveDieAppearance(custom, 3)?.pattern).toBe("scales");
    expect(resolveDieAppearance(custom, 8)?.pattern).toBe("solid");
    expect(resolveDieAppearance(null, 20)).toBeNull();
  });

  it("validates every curated preset and ensures readable contrast", () => {
    for (const preset of DICE_PRESETS) {
      const parsed = diceCustomizationSchema.safeParse(preset.customization);
      expect(parsed.success, `preset ${preset.id} should be valid`).toBe(true);
      expect(
        contrastRatio(
          preset.customization.all.diceColor,
          preset.customization.all.labelColor,
        ),
        `preset ${preset.id} base contrast`,
      ).toBeGreaterThanOrEqual(LOW_CONTRAST_THRESHOLD);
      if (preset.customization.bySides) {
        for (const [sides, app] of Object.entries(preset.customization.bySides)) {
          expect(
            contrastRatio(app.diceColor, app.labelColor),
            `preset ${preset.id} d${sides} contrast`,
          ).toBeGreaterThanOrEqual(LOW_CONTRAST_THRESHOLD);
        }
      }
    }
  });

  it("detects low contrast and suggests a legible label color", () => {
    expect(hasLowContrast("#111111", "#1d1d1d")).toBe(true);
    expect(hasLowContrast("#f4efe4", "#1a120e")).toBe(false);

    const lightOnDark = suggestedLabelColor("#141019");
    expect(hasLowContrast("#141019", lightOnDark)).toBe(false);

    const darkOnLight = suggestedLabelColor("#f5f0e2");
    expect(hasLowContrast("#f5f0e2", darkOnLight)).toBe(false);
  });

  it("applies player customization to all roll stages while keeping monster palette on monster throws", () => {
    const custom: DiceCustomization = {
      all: {
        diceColor: "#121736",
        labelColor: "#f7e3a1",
        pattern: "galaxy",
        patternColor: "#8b5cf6",
        finish: "gloss",
      },
      bySides: {
        20: {
          diceColor: "#17131a",
          labelColor: "#ffe099",
          pattern: "crackle",
          patternColor: "#ff5a1f",
          finish: "metallic",
        },
      },
    };

    const atk = resolveThrowAppearance({ sides: 20, value: 19, kind: "attack" }, false, custom);
    const dmg = resolveThrowAppearance({ sides: 8, value: 6, kind: "damage" }, false, custom);
    const heal = resolveThrowAppearance({ sides: 8, value: 7, kind: "heal" }, false, custom);
    const monsterAtk = resolveThrowAppearance({ sides: 20, value: 15, kind: "attack" }, true, custom);

    expect(atk.pattern).toBe("crackle");
    expect(atk.finish).toBe("metallic");
    expect(dmg.pattern).toBe("galaxy");
    expect(heal.pattern).toBe("galaxy");
    expect(monsterAtk.pattern).toBe("solid");
    expect(monsterAtk.diceColor).toBe("#3a2a1c");
  });
});
