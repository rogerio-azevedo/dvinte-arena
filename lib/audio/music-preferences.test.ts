/**
 * @vitest-environment jsdom
 */
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  clampMusicVolume,
  DEFAULT_LOCAL_MUSIC_PREFERENCES,
  DEFAULT_MUSIC_VOLUME,
  loadLocalMusicPreferences,
  MUSIC_PREFS_STORAGE_KEY,
  parseLocalMusicPreferences,
  resetLocalMusicPreferencesCacheForTests,
  subscribeLocalMusicPreferences,
  writeLocalMusicPreferences,
} from "./music-preferences";

describe("music-preferences", () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetLocalMusicPreferencesCacheForTests();
  });

  afterEach(() => {
    window.localStorage.clear();
    resetLocalMusicPreferencesCacheForTests();
  });

  test("defaults conservatively to 12% volume and unmuted without touching dvinte:mute", () => {
    expect(DEFAULT_MUSIC_VOLUME).toBe(0.12);
    expect(loadLocalMusicPreferences()).toEqual(DEFAULT_LOCAL_MUSIC_PREFERENCES);
    expect(window.localStorage.getItem("dvinte:mute")).toBeNull();
  });

  test("persists versioned local volume (including 0%) and personal mute independently of dice/SFX mute", () => {
    window.localStorage.setItem("dvinte:mute", "0");

    const updated = writeLocalMusicPreferences({ volume: 0.28, muted: true });
    expect(updated).toEqual({ version: 1, volume: 0.28, muted: true });
    expect(window.localStorage.getItem(MUSIC_PREFS_STORAGE_KEY)).toBe(
      JSON.stringify({ version: 1, volume: 0.28, muted: true }),
    );
    // Dice/SFX preference remains untouched
    expect(window.localStorage.getItem("dvinte:mute")).toBe("0");

    // Supports explicit 0% slider setting
    const zeroed = writeLocalMusicPreferences({ volume: 0, muted: false });
    expect(zeroed).toEqual({ version: 1, volume: 0, muted: false });

    // Reloading from fresh cache restores persisted value
    resetLocalMusicPreferencesCacheForTests();
    expect(loadLocalMusicPreferences()).toEqual({ version: 1, volume: 0, muted: false });
  });

  test("recovers gracefully from malformed or out-of-range storage values", () => {
    expect(parseLocalMusicPreferences("{broken json")).toEqual(
      DEFAULT_LOCAL_MUSIC_PREFERENCES,
    );
    expect(parseLocalMusicPreferences("null")).toEqual(
      DEFAULT_LOCAL_MUSIC_PREFERENCES,
    );
    expect(
      parseLocalMusicPreferences(JSON.stringify({ volume: 9.5, muted: "yes" })),
    ).toEqual({ version: 1, volume: 1, muted: false });
    expect(clampMusicVolume(-0.5)).toBe(0);
    expect(clampMusicVolume(Number.NaN)).toBe(0.12);
  });

  test("keeps the changed preference in memory when the browser refuses a storage write", () => {
    window.localStorage.setItem(MUSIC_PREFS_STORAGE_KEY, JSON.stringify({ version: 1, volume: 0.12, muted: false }));
    const fail = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("QuotaExceeded"); });
    try {
      writeLocalMusicPreferences({ volume: 0.31, muted: true });
      expect(loadLocalMusicPreferences()).toEqual({ version: 1, volume: 0.31, muted: true });
    } finally { fail.mockRestore(); }
    writeLocalMusicPreferences({ muted: false });
    expect(loadLocalMusicPreferences()).toEqual({ version: 1, volume: 0.31, muted: false });
  });

  test("notifies subscribers on local writes and cross-tab storage events", () => {
    let calls = 0;
    const unsub = subscribeLocalMusicPreferences(() => {
      calls += 1;
    });
    writeLocalMusicPreferences({ volume: 0.18 });
    expect(calls).toBe(1);

    window.dispatchEvent(
      new StorageEvent("storage", { key: MUSIC_PREFS_STORAGE_KEY }),
    );
    expect(calls).toBe(2);

    // Unrelated storage keys do not trigger music subscribers
    window.dispatchEvent(new StorageEvent("storage", { key: "dvinte:mute" }));
    expect(calls).toBe(2);

    unsub();
  });
});
