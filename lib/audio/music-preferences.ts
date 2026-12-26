"use client";

import { useCallback, useSyncExternalStore } from "react";

export const MUSIC_PREFS_STORAGE_KEY = "dvinte:music:prefs:v1";
export const MUSIC_PREFS_EVENT = "dvinte-music-prefs";
export const DEFAULT_MUSIC_VOLUME = 0.12;

export interface LocalMusicPreferences {
  version: 1;
  /** Normalized volume in [0, 1]. Default 0.12 (12%). 0 = silent/off. */
  volume: number;
  /** Personal mute toggle for music ONLY (never affects dice, SFX, ambience or narration). */
  muted: boolean;
}

export const DEFAULT_LOCAL_MUSIC_PREFERENCES: LocalMusicPreferences = Object.freeze({
  version: 1,
  volume: DEFAULT_MUSIC_VOLUME,
  muted: false,
});

export function clampMusicVolume(value: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return DEFAULT_MUSIC_VOLUME;
  }
  const clamped = Math.max(0, Math.min(1, value));
  return Math.round(clamped * 100) / 100;
}

export function parseLocalMusicPreferences(raw: string | null): LocalMusicPreferences {
  if (!raw) return DEFAULT_LOCAL_MUSIC_PREFERENCES;
  try {
    const parsed = JSON.parse(raw) as Partial<LocalMusicPreferences> | null;
    if (!parsed || typeof parsed !== "object") {
      return DEFAULT_LOCAL_MUSIC_PREFERENCES;
    }
    const volume =
      typeof parsed.volume === "number" && Number.isFinite(parsed.volume)
        ? clampMusicVolume(parsed.volume)
        : DEFAULT_MUSIC_VOLUME;
    const muted = typeof parsed.muted === "boolean" ? parsed.muted : false;
    return {
      version: 1,
      volume,
      muted,
    };
  } catch {
    return DEFAULT_LOCAL_MUSIC_PREFERENCES;
  }
}

let cachedRaw: string | null | undefined;
let storageWriteFailed = false;
let cachedSnapshot: LocalMusicPreferences = DEFAULT_LOCAL_MUSIC_PREFERENCES;

export function loadLocalMusicPreferences(): LocalMusicPreferences {
  if (typeof window === "undefined") {
    return DEFAULT_LOCAL_MUSIC_PREFERENCES;
  }
  if (storageWriteFailed) return cachedSnapshot;
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(MUSIC_PREFS_STORAGE_KEY);
  } catch {
    return cachedSnapshot;
  }
  if (raw === cachedRaw) {
    return cachedSnapshot;
  }
  cachedRaw = raw;
  const next = parseLocalMusicPreferences(raw);
  if (
    next.volume === cachedSnapshot.volume &&
    next.muted === cachedSnapshot.muted
  ) {
    return cachedSnapshot;
  }
  cachedSnapshot = Object.freeze(next);
  return cachedSnapshot;
}

export function writeLocalMusicPreferences(
  patch: Partial<Pick<LocalMusicPreferences, "volume" | "muted">>,
): LocalMusicPreferences {
  const current = loadLocalMusicPreferences();
  const next: LocalMusicPreferences = Object.freeze({
    version: 1,
    volume:
      patch.volume !== undefined
        ? clampMusicVolume(patch.volume)
        : current.volume,
    muted: patch.muted !== undefined ? Boolean(patch.muted) : current.muted,
  });

  const serialized = JSON.stringify(next);
  cachedRaw = serialized;
  cachedSnapshot = next;

  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(MUSIC_PREFS_STORAGE_KEY, serialized);
      storageWriteFailed = false;
    } catch {
      storageWriteFailed = true;
      // Private browsing / quota blocked: keep in-memory preference for current tab
    }
    window.dispatchEvent(new Event(MUSIC_PREFS_EVENT));
  }
  return next;
}

export function resetLocalMusicPreferencesCacheForTests(): void {
  cachedRaw = undefined;
  storageWriteFailed = false;
  cachedSnapshot = DEFAULT_LOCAL_MUSIC_PREFERENCES;
}

export function subscribeLocalMusicPreferences(
  onStoreChange: () => void,
): () => void {
  if (typeof window === "undefined") return () => {};
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === MUSIC_PREFS_STORAGE_KEY) {
      onStoreChange();
    }
  };
  window.addEventListener(MUSIC_PREFS_EVENT, onStoreChange);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(MUSIC_PREFS_EVENT, onStoreChange);
    window.removeEventListener("storage", onStorage);
  };
}

export function useLocalMusicPreferences() {
  const prefs = useSyncExternalStore(
    subscribeLocalMusicPreferences,
    loadLocalMusicPreferences,
    () => DEFAULT_LOCAL_MUSIC_PREFERENCES,
  );

  const setVolume = useCallback((volume: number) => {
    writeLocalMusicPreferences({ volume });
  }, []);

  const setMuted = useCallback((muted: boolean) => {
    writeLocalMusicPreferences({ muted });
  }, []);

  const toggleMuted = useCallback(() => {
    const current = loadLocalMusicPreferences();
    writeLocalMusicPreferences({ muted: !current.muted });
  }, []);

  return {
    prefs,
    setVolume,
    setMuted,
    toggleMuted,
  };
}
