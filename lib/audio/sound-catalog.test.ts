import { describe, expect, test } from "vitest";
import {
  SOUND_CATALOG,
  SOUND_CATEGORIES,
  getAmbientLoops,
  getOneShotSounds,
  getSoundEntry,
  searchSoundCatalog,
} from "./sound-catalog";

describe("RPG GM Sound Catalog", () => {
  test("contains all 48 curated sounds across 7 categories with unique IDs and valid audio paths", () => {
    expect(SOUND_CATEGORIES).toHaveLength(7);
    expect(SOUND_CATALOG).toHaveLength(48);

    const ids = new Set(SOUND_CATALOG.map((item) => item.id));
    expect(ids.size).toBe(SOUND_CATALOG.length);

    for (const cat of SOUND_CATEGORIES) {
      expect(SOUND_CATALOG.some((item) => item.category === cat.id)).toBe(true);
    }

    for (const item of SOUND_CATALOG) {
      expect(item.audioPath).toBe(`/audio/cues/${item.id}.mp3`);
      expect(item.stimulusChoiceLabel.length).toBeGreaterThan(5);
    }

    expect(getAmbientLoops().length).toBeGreaterThanOrEqual(6);
    expect(getOneShotSounds().length).toBeGreaterThanOrEqual(40);
  });

  test("resolves legacy IDs and supports accent-insensitive Portuguese search", () => {
    expect(getSoundEntry("footsteps-leaves")?.id).toBe("footsteps-dry-leaves");
    expect(getSoundEntry("wood-creak")?.id).toBe("door-wood-creak");
    expect(getSoundEntry("metal-clink")?.id).toBe("mine-pickaxe-echo");

    // Rogério's examples: correntes, uivos, folhas secas, rugidos
    expect(searchSoundCatalog("correntes", "all").map((s) => s.id)).toContain("chains-drag");
    expect(searchSoundCatalog("uivo", "all").map((s) => s.id)).toContain("wolf-howl-distant");
    expect(searchSoundCatalog("folhas secas", "all").map((s) => s.id)).toContain("footsteps-dry-leaves");
    expect(searchSoundCatalog("rugido", "all").map((s) => s.id)).toContain("monster-roar-heavy");
    expect(searchSoundCatalog("mimico", "all").map((s) => s.id)).toContain("chest-lid-creak");
  });
});
