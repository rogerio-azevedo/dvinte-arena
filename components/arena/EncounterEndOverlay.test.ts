import { describe, expect, test } from "vitest";
import { shouldShowEncounterEnd } from "./EncounterEndOverlay";

describe("shouldShowEncounterEnd", () => {
  test("waits while the fight is still being presented", () => {
    expect(shouldShowEncounterEnd("party_won", true)).toBe(false);
    expect(shouldShowEncounterEnd("party_lost", true)).toBe(false);
  });

  test("opens after the animations finish", () => {
    expect(shouldShowEncounterEnd("party_won", false)).toBe(true);
    expect(shouldShowEncounterEnd("active", false)).toBe(false);
  });
});
