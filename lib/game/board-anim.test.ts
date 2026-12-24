import { describe, expect, test } from "vitest";
import { nextProneVisual, resolveVoluntaryPosturePlan } from "./board-anim";

const SOLAR_CLIPS = [
  "Idle_A",
  "Walking_A",
  "Hit_A",
  "Death_A",
  "Sit_Floor_Down",
  "Sit_Floor_Idle",
  "Sit_Floor_StandUp",
  "Lie_Down",
  "Lie_Idle",
  "Lie_StandUp",
];

const LEGACY_CLIPS = ["Idle_A", "Walking_A", "Hit_A", "Death_A"];

describe("Voluntary camp posture animations and fallback separation", () => {
  test("plays one-shot entry/exit and looping idle for Solar heroes on live transitions", () => {
    expect(
      resolveVoluntaryPosturePlan({
        previous: "standing",
        next: "seated",
        availableClips: SOLAR_CLIPS,
        snap: false,
        reducedMotion: false,
      }),
    ).toEqual({
      clip: "Sit_Floor_Down",
      thenClip: "Sit_Floor_Idle",
      immediate: false,
      legacyRigidLie: false,
    });

    expect(
      resolveVoluntaryPosturePlan({
        previous: "standing",
        next: "sleeping",
        availableClips: SOLAR_CLIPS,
        snap: false,
        reducedMotion: false,
      }),
    ).toEqual({
      clip: "Lie_Down",
      thenClip: "Lie_Idle",
      immediate: false,
      legacyRigidLie: false,
    });

    expect(
      resolveVoluntaryPosturePlan({
        previous: "sleeping",
        next: "standing",
        availableClips: SOLAR_CLIPS,
        snap: false,
        reducedMotion: false,
      }),
    ).toEqual({
      clip: "Lie_StandUp",
      thenClip: "Idle_A",
      immediate: false,
      legacyRigidLie: false,
    });

    expect(
      resolveVoluntaryPosturePlan({
        previous: "seated",
        next: "standing",
        availableClips: SOLAR_CLIPS,
        snap: false,
        reducedMotion: false,
      }),
    ).toEqual({
      clip: "Sit_Floor_StandUp",
      thenClip: "Idle_A",
      immediate: false,
      legacyRigidLie: false,
    });
  });

  test("snaps directly to Idle pose on initial mount, reconnect, or equipment reload without replaying entry clips", () => {
    expect(
      resolveVoluntaryPosturePlan({
        previous: "standing",
        next: "sleeping",
        availableClips: SOLAR_CLIPS,
        snap: true,
        reducedMotion: false,
      }),
    ).toEqual({
      clip: "Lie_Idle",
      immediate: true,
      legacyRigidLie: false,
    });

    expect(
      resolveVoluntaryPosturePlan({
        previous: "standing",
        next: "seated",
        availableClips: SOLAR_CLIPS,
        snap: true,
        reducedMotion: false,
      }),
    ).toEqual({
      clip: "Sit_Floor_Idle",
      immediate: true,
      legacyRigidLie: false,
    });
  });

  test("falls back cleanly to legacy rigid tilt only when sleeping without Lie_* clips, never on seated or dead", () => {
    expect(
      resolveVoluntaryPosturePlan({
        previous: "standing",
        next: "sleeping",
        availableClips: LEGACY_CLIPS,
        snap: false,
        reducedMotion: false,
      }),
    ).toEqual({
      clip: null,
      immediate: true,
      legacyRigidLie: true,
    });

    expect(
      resolveVoluntaryPosturePlan({
        previous: "standing",
        next: "seated",
        availableClips: LEGACY_CLIPS,
        snap: false,
        reducedMotion: false,
      }),
    ).toEqual({
      clip: null,
      immediate: true,
      legacyRigidLie: false,
    });

    // Combat prone stays authoritative and distinct from fallen/dead
    expect(nextProneVisual(false, true, false, false)).toBe(true);
    expect(nextProneVisual(true, true, true, false)).toBe(false);
  });
});
