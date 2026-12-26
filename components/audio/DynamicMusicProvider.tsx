"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import type {
  MusicSessionPresetId,
  MusicTrackId,
} from "@/lib/audio/music-catalog";
import {
  getDynamicMusicEngine,
  type DynamicMusicEngine,
  type MusicEngineState,
} from "@/lib/audio/music-engine";
import {
  DEFAULT_LOCAL_MUSIC_PREFERENCES,
  useLocalMusicPreferences,
  type LocalMusicPreferences,
} from "@/lib/audio/music-preferences";

export type MusicRealmKind =
  | "arena-local"
  | "arena-online"
  | "story-solo"
  | "story-coop"
  | "gm-session"
  | "dry-run";

export interface MusicSurfaceRegistration {
  realmKey: string;
  realmKind: MusicRealmKind;
  desiredTrackId: MusicTrackId | null;
  globalMutedByGm?: boolean;
  sessionPaused?: boolean;
  canControlSessionMute?: boolean;
  sessionPreset?: MusicSessionPresetId;
  sessionActionBusy?: boolean;
  onToggleGlobalMute?: (nextMuted: boolean) => void | Promise<void>;
  onChangeSessionPreset?: (preset: MusicSessionPresetId) => void | Promise<void>;
}

interface ActiveSurfaceEntry extends MusicSurfaceRegistration {
  id: number;
}

export interface DynamicMusicContextValue {
  engineState: MusicEngineState;
  localPrefs: LocalMusicPreferences;
  setLocalVolume: (volume: number) => void;
  setLocalMuted: (muted: boolean) => void;
  toggleLocalMuted: () => void;
  unlock: () => boolean;
  duck: (factor?: number, durationMs?: number) => void;
  setHoldDuck: (key: string, factor: number | null) => void;
  activeSurface: MusicSurfaceRegistration | null;
  registerSurface: (id: number, spec: MusicSurfaceRegistration) => void;
  unregisterSurface: (id: number) => void;
}

const DynamicMusicContext = createContext<DynamicMusicContextValue | null>(null);

const FALLBACK_ENGINE_STATE: MusicEngineState = Object.freeze({
  desiredTrackId: null,
  activeTrackId: null,
  loadingTrackId: null,
  playing: false,
  unlocked: false,
  autoplayBlocked: false,
  localVolume: DEFAULT_LOCAL_MUSIC_PREFERENCES.volume,
  localMuted: DEFAULT_LOCAL_MUSIC_PREFERENCES.muted,
  globalMutedByGm: false,
  effectiveMuted: false,
  tabHidden: false,
  mediaPaused: false,
  sessionPaused: false,
  duckFactor: 1,
  failures: 0,
  cachedBytes: 0,
  loadedTrackIds: [],
});

export function DynamicMusicProvider({
  children,
  engine: injectedEngine,
}: {
  children: ReactNode;
  engine?: DynamicMusicEngine;
}) {
  const engine = injectedEngine ?? getDynamicMusicEngine();
  const { prefs: localPrefs, setVolume, setMuted, toggleMuted } =
    useLocalMusicPreferences();

  const [surfaces, setSurfaces] = useState<ActiveSurfaceEntry[]>([]);

  const subscribeEngine = useCallback(
    (onChange: () => void) => engine.subscribe(onChange),
    [engine],
  );
  const getEngineSnapshot = useCallback(() => engine.getState(), [engine]);
  const engineState = useSyncExternalStore(
    subscribeEngine,
    getEngineSnapshot,
    () => FALLBACK_ENGINE_STATE,
  );

  const activeSurface = useMemo<MusicSurfaceRegistration | null>(
    () => (surfaces.length > 0 ? surfaces[surfaces.length - 1]! : null),
    [surfaces],
  );

  // Sync local preferences into the engine (never mutates combat or session state)
  useEffect(() => {
    engine.setLocalPreferences(localPrefs.volume, localPrefs.muted);
  }, [engine, localPrefs.volume, localPrefs.muted]);

  // Sync active surface state into the single engine instance
  useEffect(() => {
    if (!activeSurface) {
      engine.setDesiredTrack(null);
      engine.setGlobalMutedByGm(false);
      engine.setSessionPaused(false);
      return;
    }
    engine.setGlobalMutedByGm(Boolean(activeSurface.globalMutedByGm));
    engine.setSessionPaused(Boolean(activeSurface.sessionPaused));
    engine.setDesiredTrack(activeSurface.desiredTrackId);
  }, [
    engine,
    activeSurface,
    activeSurface?.realmKey,
    activeSurface?.desiredTrackId,
    activeSurface?.globalMutedByGm,
    activeSurface?.sessionPaused,
  ]);

  // Passive user-gesture unlock (no forced autoplay on page open)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const handleGesture = () => {
      if (engine.getState().unlocked && !engine.getState().autoplayBlocked) {
        return;
      }
      engine.unlock();
    };
    const opts: AddEventListenerOptions = { capture: true, passive: true };
    window.addEventListener("pointerdown", handleGesture, opts);
    window.addEventListener("keydown", handleGesture, opts);
    window.addEventListener("click", handleGesture, opts);
    window.addEventListener("touchstart", handleGesture, opts);
    return () => {
      window.removeEventListener("pointerdown", handleGesture, true);
      window.removeEventListener("keydown", handleGesture, true);
      window.removeEventListener("click", handleGesture, true);
      window.removeEventListener("touchstart", handleGesture, true);
    };
  }, [engine]);

  // Pause/reduce when tab hidden or navigating away; recover when online
  useEffect(() => {
    if (typeof document === "undefined" || typeof window === "undefined") return;
    const onVisibility = () => {
      engine.setTabHidden(document.visibilityState === "hidden");
    };
    const onPageHide = () => {
      engine.setTabHidden(true);
    };
    const onPageShow = () => {
      engine.setTabHidden(document.visibilityState === "hidden");
    };
    const onOnline = () => {
      engine.clearFailedCache();
    };

    onVisibility();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("pageshow", onPageShow);
    window.addEventListener("online", onOnline);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("pageshow", onPageShow);
      window.removeEventListener("online", onOnline);
    };
  }, [engine]);

  // Pausa apenas para cinematográficas/narração marcada, jamais para dados
  // ou FX de áudio. Remoção de mídia/navegação não depende de evento "pause".
  useEffect(() => {
    if (typeof document === "undefined") return;
    const playingMedia = new Set<HTMLMediaElement>();
    const isNarrationMedia = (target: EventTarget | null): target is HTMLMediaElement =>
      target instanceof HTMLVideoElement ||
      (target instanceof HTMLAudioElement && target.hasAttribute("data-music-narration"));

    const syncMedia = () => {
      for (const el of Array.from(playingMedia)) {
        if (!el.isConnected || el.paused || el.ended) playingMedia.delete(el);
      }
      engine.setMediaPaused(playingMedia.size > 0);
    };
    const checkMedia = (el: Element) => {
      if (isNarrationMedia(el) && !el.paused && !el.ended) playingMedia.add(el);
    };
    const onPlay = (event: Event) => {
      if (isNarrationMedia(event.target)) {
        playingMedia.add(event.target);
        syncMedia();
      }
    };
    const onStop = (event: Event) => {
      if (isNarrationMedia(event.target)) {
        playingMedia.delete(event.target);
        syncMedia();
      }
    };

    const observe = new MutationObserver((mutations) => {
      // Só inspeciona mídias adicionadas; remove referências desconectadas
      // mesmo se React desmontar um vídeo em reprodução sem emitir "pause".
      for (const m of mutations) for (const node of m.addedNodes) {
        if (node instanceof Element) {
          checkMedia(node);
          node.querySelectorAll("video,audio[data-music-narration]").forEach(checkMedia);
        }
      }
      if (playingMedia.size > 0) syncMedia();
    });
    if (document.body) observe.observe(document.body, { childList: true, subtree: true });
    document.querySelectorAll("video,audio[data-music-narration]").forEach(checkMedia);
    syncMedia();

    document.addEventListener("play", onPlay, true);
    document.addEventListener("pause", onStop, true);
    document.addEventListener("ended", onStop, true);
    document.addEventListener("emptied", onStop, true);
    return () => {
      observe.disconnect();
      document.removeEventListener("play", onPlay, true);
      document.removeEventListener("pause", onStop, true);
      document.removeEventListener("ended", onStop, true);
      document.removeEventListener("emptied", onStop, true);
      playingMedia.clear();
      engine.setMediaPaused(false);
    };
  }, [engine]);

  useEffect(() => () => {
    engine.setDesiredTrack(null);
    engine.setGlobalMutedByGm(false);
    engine.setSessionPaused(false);
  }, [engine]);

  const registerSurface = useCallback(
    (id: number, spec: MusicSurfaceRegistration) => {
      setSurfaces((current) => {
        const idx = current.findIndex((item) => item.id === id);
        const nextEntry: ActiveSurfaceEntry = { ...spec, id };
        if (idx === -1) {
          return [...current, nextEntry];
        }
        const prev = current[idx]!;
        if (
          prev.realmKey === nextEntry.realmKey &&
          prev.realmKind === nextEntry.realmKind &&
          prev.desiredTrackId === nextEntry.desiredTrackId &&
          prev.globalMutedByGm === nextEntry.globalMutedByGm &&
          prev.sessionPaused === nextEntry.sessionPaused &&
          prev.canControlSessionMute === nextEntry.canControlSessionMute &&
          prev.sessionPreset === nextEntry.sessionPreset &&
          prev.sessionActionBusy === nextEntry.sessionActionBusy &&
          prev.onToggleGlobalMute === nextEntry.onToggleGlobalMute &&
          prev.onChangeSessionPreset === nextEntry.onChangeSessionPreset
        ) {
          return current;
        }
        const copy = current.slice();
        copy[idx] = nextEntry;
        return copy;
      });
    },
    [],
  );

  const unregisterSurface = useCallback((id: number) => {
    setSurfaces((current) => {
      if (!current.some((item) => item.id === id)) return current;
      return current.filter((item) => item.id !== id);
    });
  }, []);

  const unlock = useCallback(() => engine.unlock(), [engine]);
  const duck = useCallback(
    (factor?: number, durationMs?: number) => engine.duck(factor, durationMs),
    [engine],
  );
  const setHoldDuck = useCallback(
    (key: string, factor: number | null) => engine.setHoldDuck(key, factor),
    [engine],
  );

  const value = useMemo<DynamicMusicContextValue>(
    () => ({
      engineState,
      localPrefs,
      setLocalVolume: setVolume,
      setLocalMuted: setMuted,
      toggleLocalMuted: toggleMuted,
      unlock,
      duck,
      setHoldDuck,
      activeSurface,
      registerSurface,
      unregisterSurface,
    }),
    [
      engineState,
      localPrefs,
      setVolume,
      setMuted,
      toggleMuted,
      unlock,
      duck,
      setHoldDuck,
      activeSurface,
      registerSurface,
      unregisterSurface,
    ],
  );

  return (
    <DynamicMusicContext.Provider value={value}>
      {children}
    </DynamicMusicContext.Provider>
  );
}

let nextSurfaceRegistrationId = 1;

export function useDynamicMusic(): DynamicMusicContextValue {
  const ctx = useContext(DynamicMusicContext);
  const fallbackLocal = useLocalMusicPreferences();

  return useMemo(() => {
    if (ctx) return ctx;
    return {
      engineState: {
        ...FALLBACK_ENGINE_STATE,
        localVolume: fallbackLocal.prefs.volume,
        localMuted: fallbackLocal.prefs.muted,
        effectiveMuted:
          fallbackLocal.prefs.muted || fallbackLocal.prefs.volume <= 0,
      },
      localPrefs: fallbackLocal.prefs,
      setLocalVolume: fallbackLocal.setVolume,
      setLocalMuted: fallbackLocal.setMuted,
      toggleLocalMuted: fallbackLocal.toggleMuted,
      unlock: () => false,
      duck: () => {},
      setHoldDuck: () => {},
      activeSurface: null,
      registerSurface: () => {},
      unregisterSurface: () => {},
    };
  }, [ctx, fallbackLocal]);
}

/**
 * Registra o contexto musical da superfície ativa (Arena, História, Mesa GM ou Dry-Run)
 * com limpeza automática ao desmontar/navegar.
 */
export function useRegisterMusicSurface(
  spec: MusicSurfaceRegistration | null,
): void {
  const ctx = useContext(DynamicMusicContext);
  const registerSurface = ctx?.registerSurface;
  const unregisterSurface = ctx?.unregisterSurface;
  const idRef = useRef<number | null>(null);
  if (idRef.current === null) {
    idRef.current = nextSurfaceRegistrationId++;
  }

  const realmKey = spec?.realmKey;
  const realmKind = spec?.realmKind;
  const desiredTrackId = spec?.desiredTrackId ?? null;
  const globalMutedByGm = spec?.globalMutedByGm;
  const sessionPaused = spec?.sessionPaused;
  const canControlSessionMute = spec?.canControlSessionMute;
  const sessionPreset = spec?.sessionPreset;
  const sessionActionBusy = spec?.sessionActionBusy;
  const onToggleGlobalMute = spec?.onToggleGlobalMute;
  const onChangeSessionPreset = spec?.onChangeSessionPreset;

  useEffect(() => {
    if (!registerSurface || !unregisterSurface) return;
    const id = idRef.current!;
    if (!realmKey || !realmKind) {
      unregisterSurface(id);
      return;
    }
    registerSurface(id, {
      realmKey,
      realmKind,
      desiredTrackId,
      globalMutedByGm,
      sessionPaused,
      canControlSessionMute,
      sessionPreset,
      sessionActionBusy,
      onToggleGlobalMute,
      onChangeSessionPreset,
    });
  }, [
    registerSurface,
    unregisterSurface,
    realmKey,
    realmKind,
    desiredTrackId,
    globalMutedByGm,
    sessionPaused,
    canControlSessionMute,
    sessionPreset,
    sessionActionBusy,
    onToggleGlobalMute,
    onChangeSessionPreset,
  ]);

  useEffect(() => {
    if (!unregisterSurface) return;
    const id = idRef.current!;
    return () => {
      unregisterSurface(id);
    };
  }, [unregisterSurface]);
}
