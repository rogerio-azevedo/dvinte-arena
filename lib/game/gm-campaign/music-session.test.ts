import { describe, expect, test } from "vitest";
import { buildSessionSceneState } from "./engine";
import { projectSceneForViewer } from "./projection";
import {
  gmSessionCommandSchema,
  gmSessionMusicPresetSchema,
  sessionCommandEnvelopeSchema,
} from "./schemas";
import type { GmSessionSceneState } from "./types";

describe("GM session music schema, projection & legacy defaults", () => {
  test("schema validates allowlisted presets and rejects forged fields or empty command", () => {
    for (const preset of [
      "auto",
      "combat-common",
      "combat-dungeon",
      "combat-boss",
      "silence",
    ]) {
      expect(gmSessionMusicPresetSchema.safeParse(preset).success).toBe(true);
    }

    expect(
      gmSessionCommandSchema.safeParse({
        type: "session_set_music",
        musicMutedForAll: true,
      }).success,
    ).toBe(true);

    expect(
      gmSessionCommandSchema.safeParse({
        type: "session_set_music",
        musicPreset: "combat-boss",
      }).success,
    ).toBe(true);

    // Must provide at least one field
    expect(
      gmSessionCommandSchema.safeParse({
        type: "session_set_music",
      }).success,
    ).toBe(false);

    // Rejects unknown preset (allowlist only)
    expect(
      gmSessionCommandSchema.safeParse({
        type: "session_set_music",
        musicPreset: "secret-hidden-boss",
      }).success,
    ).toBe(false);

    // Strict schema rejects extra injected fields (e.g. forged role/hp/other session)
    expect(
      sessionCommandEnvelopeSchema.safeParse({
        expectedRevision: 1,
        idempotencyKey: "music-forged-1",
        command: {
          type: "session_set_music",
          musicMutedForAll: true,
          targetSessionId: "other-session",
        },
      }).success,
    ).toBe(false);
  });

  test("initial scene defaults to unmuted/auto and legacy saves missing music fields project safely to false/auto", () => {
    const initial = buildSessionSceneState(
      { kind: "blank", mode: "grid", width: 12, height: 10 },
      [],
      123,
    );
    expect(initial.musicMutedForAll).toBe(false);
    expect(initial.musicPreset).toBe("auto");

    // Simulate legacy saved scene JSON without musicMutedForAll / musicPreset
    const legacyScene = structuredClone(initial);
    delete (legacyScene as Partial<GmSessionSceneState>).musicMutedForAll;
    delete (legacyScene as Partial<GmSessionSceneState>).musicPreset;

    const projectedPlayer = projectSceneForViewer(
      legacyScene,
      "player",
      [],
      Date.now(),
    );
    expect(projectedPlayer.musicMutedForAll).toBe(false);
    expect(projectedPlayer.musicPreset).toBe("auto");

    // Corrupted/unlisted preset value in old/tampered DB row falls back to "auto"
    const tamperedScene = {
      ...structuredClone(initial),
      musicMutedForAll: true,
      musicPreset: "not-in-allowlist" as never,
    };
    const projectedTampered = projectSceneForViewer(
      tamperedScene,
      "player",
      [],
      Date.now(),
    );
    expect(projectedTampered.musicMutedForAll).toBe(true);
    expect(projectedTampered.musicPreset).toBe("auto");
    // Does not leak private GM fields
    expect(projectedTampered.gmSceneNotes).toBeUndefined();
    expect(projectedTampered.sceneCues).toBeUndefined();
  });
});
