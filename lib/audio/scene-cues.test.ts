import { afterEach, beforeEach, expect, test, vi } from "vitest";
import {
  disposeSceneAudio, playSceneCueSound, sceneAudioStats, setEffectVolume,
  setSceneMuted, startAmbientLoop, stopAllAmbientLoops, unlockSceneAudio,
} from "./scene-cues";

const start = vi.fn(), stop = vi.fn(), decode = vi.fn(), request = vi.fn();
class Context {
  state = "running";
  currentTime = 0;
  close = async () => {};
  decodeAudioData = decode;
  createGain() {
    return {
      context: this, connect: vi.fn(),
      gain: { value: 0, cancelScheduledValues: vi.fn(), setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() },
    };
  }
  createBufferSource() { return { context:this, start, stop, connect: vi.fn() }; }
}
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("window",{AudioContext: Context});
  vi.stubGlobal("fetch",request.mockImplementation(async () => new Response("audio")));
  decode.mockResolvedValue({numberOfChannels:1,length:48000,duration:1});
});
afterEach(() => {
  disposeSceneAudio();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

test("gesture, projected event deduplication, aliases, variants and cleanup", async () => {
  expect(playSceneCueSound("twig-snap")).toBe(false);
  unlockSceneAudio();
  expect(playSceneCueSound("footsteps-leaves",{eventId:"one"})).toBe(true);
  await vi.advanceTimersByTimeAsync(100);
  expect(playSceneCueSound("footsteps-leaves",{eventId:"one"})).toBe(false);
  playSceneCueSound("footsteps-dry-leaves");
  await vi.advanceTimersByTimeAsync(100);
  expect(request.mock.calls.map(([url])=>url.split("?")[0])).toEqual([
    "/audio/cues/footsteps-dry-leaves.ogg","/audio/cues/footsteps-dry-leaves-2.ogg"
  ]);
  expect(start).toHaveBeenCalledTimes(2);
  disposeSceneAudio();
  expect(stop).toHaveBeenCalledTimes(2);
  expect(sceneAudioStats()).toMatchObject({bytes:0,shots:0,loops:0});
});

test("shares pending load, falls back on decode error and stays silent on 404", async () => {
  unlockSceneAudio();
  decode.mockRejectedValueOnce(new Error("Opus"));
  startAmbientLoop("rain-light-loop");
  startAmbientLoop("rain-light-loop");
  await vi.advanceTimersByTimeAsync(100);
  expect(request).toHaveBeenCalledTimes(2);
  expect(request.mock.calls[1][0]).toContain(".mp3?");
  expect(start).toHaveBeenCalledTimes(1);
  stopAllAmbientLoops();
  request.mockImplementation(async () => new Response(null,{status:404}));
  playSceneCueSound("chains-drag");
  await vi.advanceTimersByTimeAsync(100);
  playSceneCueSound("chains-drag");
  await vi.advanceTimersByTimeAsync(100);
  expect(start).toHaveBeenCalledTimes(1);
  expect(request).toHaveBeenCalledTimes(4);
});

test("zero and mute cancel playback even if a decoder finishes after unmute", async () => {
  unlockSceneAudio();
  setEffectVolume(0);
  expect(playSceneCueSound("twig-snap")).toBe(false);
  setEffectVolume(1);
  let resolve!: (v: object) => void;
  decode.mockImplementation(() => new Promise(r => {resolve=r;}));
  playSceneCueSound("twig-snap");
  await vi.advanceTimersByTimeAsync(100);
  setSceneMuted(true);
  setSceneMuted(false);
  resolve({duration:.4,numberOfChannels:1,length:19200});
  await vi.advanceTimersByTimeAsync(100);
  expect(start).not.toHaveBeenCalled();
  expect(sceneAudioStats()).toMatchObject({bytes:0,loading:0,shots:0});
});
