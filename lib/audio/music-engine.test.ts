/**
 * @vitest-environment jsdom
 */
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  computeEffectiveMusicGain,
  DynamicMusicEngine,
} from "./music-engine";
import {
  disposeSceneAudio,
  playSceneCueSound,
  sceneAudioStats,
  setSceneMuted,
  unlockSceneAudio,
} from "./scene-cues";

interface FakeGainNode {
  context: FakeAudioContext;
  connect: ReturnType<typeof vi.fn>;
  disconnect: ReturnType<typeof vi.fn>;
  gain: {
    value: number;
    cancelScheduledValues: ReturnType<typeof vi.fn>;
    setValueAtTime: ReturnType<typeof vi.fn>;
    linearRampToValueAtTime: ReturnType<typeof vi.fn>;
  };
}

interface FakeSourceNode {
  context: FakeAudioContext;
  buffer: AudioBuffer | null;
  loop: boolean;
  loopStart: number;
  loopEnd: number;
  onended: (() => void) | null;
  connect: ReturnType<typeof vi.fn>;
  disconnect: ReturnType<typeof vi.fn>;
  start: ReturnType<typeof vi.fn>;
  stop: ReturnType<typeof vi.fn>;
}

const createdContexts: FakeAudioContext[] = [];
const createdSources: FakeSourceNode[] = [];
const fetchMock = vi.fn();
const decodeMock = vi.fn();
let initialContextState: AudioContextState = "running";
let resumeShouldFail = false;

class FakeAudioContext {
  state: AudioContextState = initialContextState;
  onstatechange: (() => void) | null = null;
  currentTime = 0;
  destination = {};
  gains: FakeGainNode[] = [];
  sources: FakeSourceNode[] = [];
  close = vi.fn(async () => {
    this.state = "closed";
  });
  resume = vi.fn(async () => {
    if (resumeShouldFail) {
      throw new Error("NotAllowedError");
    }
    this.state = "running";
  });
  decodeAudioData = decodeMock;

  constructor() {
    createdContexts.push(this);
  }

  createGain(): FakeGainNode {
    const node: FakeGainNode = {
      context: this,
      connect: vi.fn(),
      disconnect: vi.fn(),
      gain: {
        value: 1,
        cancelScheduledValues: vi.fn(),
        setValueAtTime: vi.fn(),
        linearRampToValueAtTime: vi.fn((target: number) => {
          node.gain.value = target;
        }),
      },
    };
    this.gains.push(node);
    return node;
  }

  createBufferSource(): FakeSourceNode {
    const node: FakeSourceNode = {
      context: this,
      buffer: null,
      loop: false,
      loopStart: 0,
      loopEnd: 0,
      onended: null,
      connect: vi.fn(),
      disconnect: vi.fn(),
      start: vi.fn(),
      stop: vi.fn(() => {
        node.onended?.();
      }),
    };
    this.sources.push(node);
    createdSources.push(node);
    return node;
  }
}

describe("DynamicMusicEngine", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    createdContexts.length = 0;
    createdSources.length = 0;
    initialContextState = "running";
    resumeShouldFail = false;
    fetchMock.mockReset();
    decodeMock.mockReset();
    fetchMock.mockImplementation(async () => new Response(new Uint8Array([1, 2, 3, 4])));
    decodeMock.mockResolvedValue({
      numberOfChannels: 2,
      length: 48_000 * 40,
      duration: 40,
    });
    vi.stubGlobal("AudioContext", FakeAudioContext);
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    disposeSceneAudio();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  test("computeEffectiveMusicGain enforces strict priority: GM global > local mute/0% > tab/video/pause > local*duck", () => {
    const base = {
      desiredTrackId: "combat-common" as const,
      localVolume: 0.12,
      localMuted: false,
      globalMutedByGm: false,
      tabHidden: false,
      mediaPaused: false,
      sessionPaused: false,
      duckFactor: 1,
    };

    expect(computeEffectiveMusicGain(base)).toBeCloseTo(0.12, 5);
    expect(computeEffectiveMusicGain({ ...base, duckFactor: 0.35 })).toBeCloseTo(
      0.042,
      5,
    );
    expect(computeEffectiveMusicGain({ ...base, globalMutedByGm: true })).toBe(0);
    expect(computeEffectiveMusicGain({ ...base, localMuted: true })).toBe(0);
    expect(computeEffectiveMusicGain({ ...base, localVolume: 0 })).toBe(0);
    expect(computeEffectiveMusicGain({ ...base, tabHidden: true })).toBe(0);
    expect(computeEffectiveMusicGain({ ...base, mediaPaused: true })).toBe(0);
    expect(computeEffectiveMusicGain({ ...base, sessionPaused: true })).toBe(0);
    expect(computeEffectiveMusicGain({ ...base, desiredTrackId: null })).toBe(0);
  });

  test("never autoplays or downloads audio before user gesture; handles blocked autoplay silently", async () => {
    const engine = new DynamicMusicEngine({ debounceMs: 50 });
    engine.setDesiredTrack("combat-common");
    await vi.advanceTimersByTimeAsync(200);

    // No AudioContext created, no fetch issued before gesture
    expect(createdContexts).toHaveLength(0);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(engine.getState().playing).toBe(false);

    // Simulate browser blocking AudioContext.resume()
    initialContextState = "suspended";
    resumeShouldFail = true;
    engine.unlock();
    await vi.advanceTimersByTimeAsync(50);

    expect(engine.getState().autoplayBlocked).toBe(true);
    expect(engine.getState().playing).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();

    // Once user interacts and resume succeeds, lazy-loads & plays cleanly
    resumeShouldFail = false;
    engine.unlock();
    await vi.advanceTimersByTimeAsync(200);

    expect(engine.getState().unlocked).toBe(true);
    expect(engine.getState().autoplayBlocked).toBe(false);
    expect(engine.getState().playing).toBe(true);
    expect(engine.getState().activeTrackId).toBe("combat-common");
    expect(createdSources).toHaveLength(1);

    engine.dispose();
  });

  test("global GM mute prevails over local unmute; re-enabling GM mute preserves personal mute", async () => {
    const engine = new DynamicMusicEngine({ debounceMs: 20, quickFadeSec: 0.1 });
    engine.unlock();
    engine.setLocalPreferences(0.25, false);
    engine.setDesiredTrack("combat-common");
    await vi.advanceTimersByTimeAsync(100);
    expect(engine.getState().playing).toBe(true);

    // GM silences session -> stops playback immediately
    engine.setGlobalMutedByGm(true);
    expect(engine.getState().globalMutedByGm).toBe(true);
    expect(engine.getState().effectiveMuted).toBe(true);
    expect(engine.getState().playing).toBe(false);
    await vi.advanceTimersByTimeAsync(200);
    expect(createdSources[0]!.stop).toHaveBeenCalledTimes(1);

    // While globally muted, player toggles personal mute ON
    engine.setLocalPreferences(0.25, true);
    // GM unmutes session -> player MUST stay muted because personal mute is ON!
    engine.setGlobalMutedByGm(false);
    await vi.advanceTimersByTimeAsync(200);
    expect(engine.getState().localMuted).toBe(true);
    expect(engine.getState().playing).toBe(false);
    expect(createdSources).toHaveLength(1);

    // Player B scenario: localMuted is false -> GM unmute resumes at player's own volume!
    engine.setLocalPreferences(0.18, false);
    await vi.advanceTimersByTimeAsync(100);
    expect(engine.getState().playing).toBe(true);
    expect(engine.getState().localVolume).toBe(0.18);
    expect(createdSources).toHaveLength(2);

    engine.dispose();
  });

  test("debounces rapid scene changes, crossfades without overlap, and does not restart on same track", async () => {
    const engine = new DynamicMusicEngine({
      debounceMs: 150,
      crossfadeSec: 1.2,
    });
    engine.unlock();

    // Rapid map/scene changes within debounce window -> only final track loads
    engine.setDesiredTrack("combat-common");
    await vi.advanceTimersByTimeAsync(50);
    engine.setDesiredTrack("combat-dungeon");
    await vi.advanceTimersByTimeAsync(50);
    engine.setDesiredTrack("combat-common");
    await vi.advanceTimersByTimeAsync(200);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]![0]).toContain("/audio/music/combat-common.ogg");
    expect(createdSources).toHaveLength(1);
    expect(engine.getState().activeTrackId).toBe("combat-common");

    // Re-asserting same track (e.g. turn/round change or snapshot refresh) does NOT restart or refetch
    engine.setDesiredTrack("combat-common");
    await vi.advanceTimersByTimeAsync(300);
    expect(createdSources).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Transition to boss -> crossfades: starts boss while ramping down common, then stops common
    engine.setDesiredTrack("combat-boss");
    await vi.advanceTimersByTimeAsync(200);
    expect(createdSources).toHaveLength(2);
    expect(engine.getState().activeTrackId).toBe("combat-boss");
    // Common is fading out, not yet stopped until crossfade completes
    expect(createdSources[0]!.stop).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1400);
    expect(createdSources[0]!.stop).toHaveBeenCalledTimes(1);
    expect(createdSources[0]!.disconnect).toHaveBeenCalled();
    expect(engine.getState().playing).toBe(true);
    expect(engine.getState().activeTrackId).toBe("combat-boss");

    engine.dispose();
  });

  test("falls back from OGG to MP3 on decode error and remains silent on 404/network error", async () => {
    const engine = new DynamicMusicEngine({ debounceMs: 10 });
    engine.unlock();

    decodeMock.mockRejectedValueOnce(new Error("Opus unsupported"));
    engine.setDesiredTrack("combat-dungeon");
    await vi.advanceTimersByTimeAsync(100);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0]![0]).toContain(".ogg?");
    expect(fetchMock.mock.calls[1]![0]).toContain(".mp3?");
    expect(engine.getState().playing).toBe(true);
    expect(engine.getState().failures).toBe(1);

    // Blocked/404 asset fails silently without throwing
    fetchMock.mockImplementation(async () => new Response(null, { status: 404 }));
    engine.setDesiredTrack("combat-boss");
    await vi.advanceTimersByTimeAsync(100);
    expect(engine.getState().activeTrackId).toBe(null);
    expect(engine.getState().playing).toBe(false);
    expect(engine.getState().failures).toBeGreaterThanOrEqual(3);

    engine.dispose();
  });

  test("pauses cleanly on tab hidden and video playback, ducks smoothly, and resumes without duplication", async () => {
    const engine = new DynamicMusicEngine({ debounceMs: 10, quickFadeSec: 0.1 });
    engine.unlock();
    engine.setDesiredTrack("combat-common");
    await vi.advanceTimersByTimeAsync(100);
    expect(createdSources).toHaveLength(1);
    expect(engine.getState().playing).toBe(true);

    // Duck smoothly for narration/impact and auto-recover
    engine.duck(0.35, 1000);
    expect(engine.getState().duckFactor).toBeCloseTo(0.35, 4);
    await vi.advanceTimersByTimeAsync(1100);
    expect(engine.getState().duckFactor).toBe(1);

    // Tab hidden pauses cleanly
    engine.setTabHidden(true);
    expect(engine.getState().playing).toBe(false);
    await vi.advanceTimersByTimeAsync(200);
    expect(createdSources[0]!.stop).toHaveBeenCalledTimes(1);

    // Tab visible resumes cleanly with a single voice (uses cached buffer -> zero extra fetch!)
    engine.setTabHidden(false);
    await vi.advanceTimersByTimeAsync(100);
    expect(engine.getState().playing).toBe(true);
    expect(createdSources).toHaveLength(2);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Video playback pauses and resumes cleanly
    engine.setMediaPaused(true);
    expect(engine.getState().playing).toBe(false);
    await vi.advanceTimersByTimeAsync(200);
    expect(createdSources[1]!.stop).toHaveBeenCalledTimes(1);

    engine.setMediaPaused(false);
    await vi.advanceTimersByTimeAsync(100);
    expect(engine.getState().playing).toBe(true);
    expect(createdSources).toHaveLength(3);

    engine.dispose();
  });

  test("three quick scene changes never stack three voices; resume keeps offset after mute", async () => {
    const engine = new DynamicMusicEngine({ debounceMs: 0, crossfadeSec: 1.5, quickFadeSec: 0.1 });
    engine.unlock();
    engine.setDesiredTrack("combat-common");
    await vi.advanceTimersByTimeAsync(50);
    engine.setDesiredTrack("combat-boss");
    await vi.advanceTimersByTimeAsync(50);
    engine.setDesiredTrack("combat-dungeon");
    await vi.advanceTimersByTimeAsync(50);
    expect(createdSources).toHaveLength(3);
    expect(createdSources[0]!.stop).toHaveBeenCalledTimes(1);
    expect(createdSources[1]!.stop).not.toHaveBeenCalled();
    createdContexts[0]!.currentTime = 12.5;
    engine.setMediaPaused(true);
    await vi.advanceTimersByTimeAsync(200);
    expect(createdSources[1]!.stop).toHaveBeenCalledTimes(1);
    expect(createdSources[2]!.stop).toHaveBeenCalledTimes(1);
    engine.setMediaPaused(false);
    await vi.advanceTimersByTimeAsync(100);
    expect(createdSources[3]!.start).toHaveBeenCalledWith(0, 12.5);
    expect(engine.getState().playing).toBe(true);
    engine.dispose();
  });

  test("state change recognizes suspended context and resumes only on the next gesture", async () => {
    const engine = new DynamicMusicEngine({ debounceMs: 0 });
    engine.unlock();
    engine.setDesiredTrack("combat-common");
    await vi.advanceTimersByTimeAsync(100);
    const context = createdContexts[0]!;
    context.state = "suspended";
    context.onstatechange?.();
    expect(engine.getState().playing).toBe(false);
    expect(engine.getState().autoplayBlocked).toBe(true);
    expect(context.resume).not.toHaveBeenCalled();
    engine.unlock();
    await vi.advanceTimersByTimeAsync(100);
    expect(engine.getState().playing).toBe(true);
    expect(engine.getState().autoplayBlocked).toBe(false);
    expect(createdSources).toHaveLength(1);
    engine.dispose();
  });

  test("A→B→A with decode in flight reuses load and ignores stale completions", async () => {
    const engine = new DynamicMusicEngine({ debounceMs: 0 });
    engine.unlock();
    let releaseA: (buffer: unknown) => void = () => {};
    decodeMock.mockImplementationOnce(() => new Promise(resolve => { releaseA = resolve; }));
    engine.setDesiredTrack("combat-common");
    await vi.advanceTimersByTimeAsync(20);
    engine.setDesiredTrack("combat-boss");
    await vi.advanceTimersByTimeAsync(20);
    engine.setDesiredTrack("combat-common");
    releaseA({ numberOfChannels: 2, length: 48_000 * 40, duration: 40 });
    await vi.advanceTimersByTimeAsync(100);
    expect(engine.getState().activeTrackId).toBe("combat-common");
    expect(createdSources).toHaveLength(2);
    expect(fetchMock.mock.calls.filter(c => String(c[0]).includes("combat-common")).length).toBe(1);
    engine.dispose();
  });

  test("remount/dispose releases all voices and stays completely isolated from scene-cues SFX/ambience", async () => {
    const engine = new DynamicMusicEngine({ debounceMs: 10 });
    engine.unlock();
    engine.setDesiredTrack("combat-common");
    await vi.advanceTimersByTimeAsync(100);

    // Unlock scene-cues SFX independently
    unlockSceneAudio();
    expect(playSceneCueSound("twig-snap")).toBe(true);
    await vi.advanceTimersByTimeAsync(50);

    // Muting music locally or globally must NOT mute scene-cues SFX!
    engine.setLocalPreferences(0.12, true);
    engine.setGlobalMutedByGm(true);
    expect(playSceneCueSound("chains-drag")).toBe(true);

    // Conversely, muting scene-cues must NOT mute music!
    engine.setLocalPreferences(0.12, false);
    engine.setGlobalMutedByGm(false);
    setSceneMuted(true);
    await vi.advanceTimersByTimeAsync(100);
    expect(engine.getState().playing).toBe(true);
    expect(sceneAudioStats().shots).toBe(0);

    // Dispose cleans up engine without touching anything else
    engine.dispose();
    expect(engine.getState().playing).toBe(false);
    expect(engine.getState().cachedBytes).toBe(0);
    expect(createdContexts[0]!.close).toHaveBeenCalledTimes(1);
  });
});
