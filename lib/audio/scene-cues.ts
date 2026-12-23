import type { Position } from "@/lib/rules/types";
import { getSoundEntry } from "./sound-catalog";
import recordings from "./recordings.json";

interface Take {
  ogg: string;
  mp3: string;
  seconds: number;
  gain: number;
  loopStart?: number;
  loopEnd?: number;
}
interface Voice {
  volume: number;
  source?: AudioBufferSourceNode;
  gain?: GainNode;
}

const bank: Record<string, { takes: Take[] }> = recordings;
const cache = new Map<string, AudioBuffer>();
const pending = new Map<string, Promise<AudioBuffer | null>>();
const failed = new Set<string>();
const loops = new Map<string, Voice>();
const shots = new Set<Voice>();
const nextTake = new Map<string, number>();
const lastPlay = new Map<string, number>();
const seen = new Set<string>();
const limit = 40 * 1024 * 1024;
let bytes = 0;
let controller = new AbortController();
let ctx: AudioContext | undefined;
let master: GainNode | undefined;
let muted = false;
let effects = 1;
let failures = 0;
const clamp = (v: number) => Math.max(0, Math.min(1, v));
const size = (b: AudioBuffer) => b.length * b.numberOfChannels * 4;

export function sceneAudioStats() {
  return { bytes, failures, loading: pending.size, loops: loops.size, shots: shots.size };
}

export function unlockSceneAudio() {
  if (typeof window === "undefined" || muted) return;
  try {
    if (!ctx) {
      const Audio = window.AudioContext ??
        (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Audio) return;
      ctx = new Audio();
      master = ctx.createGain();
      master.gain.value = 0.76;
      master.connect(ctx.destination);
    }
    if (ctx.state === "suspended") void ctx.resume().catch(() => {});
  } catch {
    failures++;
  }
}

export function panForBoardOrigin(origin: Position, mapWidth: number): number {
  if (mapWidth <= 1) return 0;
  const normalized = (origin.x / (mapWidth - 1)) * 2 - 1;
  return Math.max(-0.78, Math.min(0.78, normalized * 0.78));
}

function load(context: AudioContext, url: string, signal: AbortSignal) {
  const cached = cache.get(url);
  if (cached) {
    cache.delete(url);
    cache.set(url, cached);
    return Promise.resolve(cached);
  }
  if (failed.has(url) || signal.aborted) return Promise.resolve(null);
  const existing = pending.get(url);
  if (existing) return existing;

  const task = fetch(url, { signal }).then(async (response) => {
    if (!response.ok) throw new Error("audio unavailable");
    const buffer = await context.decodeAudioData(await response.arrayBuffer());
    if (signal.aborted) return null;
    while (bytes + size(buffer) > limit && cache.size) {
      const [key, oldest] = cache.entries().next().value!;
      cache.delete(key);
      bytes -= size(oldest);
    }
    if (size(buffer) <= limit) {
      cache.set(url, buffer);
      bytes += size(buffer);
    }
    return buffer;
  }).catch(() => {
    if (!signal.aborted) {
      failed.add(url);
      failures++;
    }
    return null;
  }).finally(() => {
    if (!signal.aborted) pending.delete(url);
  });
  pending.set(url, task);
  return task;
}

function ramp(node: GainNode, target: number, seconds = .08) {
  const now = node.context.currentTime;
  node.gain.cancelScheduledValues(now);
  node.gain.setValueAtTime(node.gain.value, now);
  node.gain.linearRampToValueAtTime(target, now + seconds);
}

function stop(v: Voice) {
  if (v.gain && v.source) {
    ramp(v.gain, 0);
    v.source.stop(v.source.context.currentTime + .081);
  }
}

async function play(id: string, v: Voice, take: Take, pan: number, loop: boolean) {
  const context = ctx!;
  const signal = controller.signal;
  const active = () => !signal.aborted && (loop ? loops.get(id) === v : shots.has(v));
  const release = () => {
    if (loops.get(id) === v) loops.delete(id);
    shots.delete(v);
  };
  try {
    let buffer = await load(context, take.ogg, signal);
    if (!buffer && active()) buffer = await load(context, take.mp3, signal);
    if (!active()) return;
    if (!buffer || context.state !== "running" || !master) return release();
    const src = v.source = context.createBufferSource();
    const gain = v.gain = context.createGain();
    src.buffer = buffer;
    src.loop = loop;
    if (loop) {
      src.loopStart = take.loopStart ?? 0;
      // Some MP3 decoders expose extra padding. Keep the musical period fixed.
      src.loopEnd = Math.min(buffer.duration, take.loopEnd ?? take.seconds);
    }
    src.connect(gain);
    if (pan && context.createStereoPanner) {
      const panner = context.createStereoPanner();
      panner.pan.value = Math.max(-1, Math.min(1, pan));
      gain.connect(panner).connect(master);
    } else gain.connect(master);
    gain.gain.value = loop ? 0 : v.volume * effects * take.gain;
    if (loop) ramp(gain, v.volume * take.gain, .3);
    src.onended = release;
    src.start();
  } catch {
    failures++;
    release();
  }
}

export function playSceneCueSound(
  soundId: string,
  options?: { pan?: number; volume?: number; eventId?: string },
): boolean {
  const entry = getSoundEntry(soundId);
  const volume = clamp(options?.volume ?? .6);
  const event = options?.eventId;
  if (!entry || entry.layer === "ambience" || (event && seen.has(event))) return false;
  if (event) {
    seen.add(event);
    if (seen.size > 128) seen.delete(seen.values().next().value!);
  }
  if (!ctx || muted || !effects || !volume || shots.size >= 6) return false;
  const now = performance.now();
  if (now - (lastPlay.get(entry.category) ?? -Infinity) < 70) return false;
  const takes = bank[entry.id]?.takes;
  if (!takes?.length) return false;
  lastPlay.set(entry.category, now);
  const index = nextTake.get(entry.id) ?? 0;
  nextTake.set(entry.id, (index + 1) % takes.length);
  const v = { volume };
  shots.add(v);
  void play(entry.id, v, takes[index], options?.pan ?? 0, false);
  return true;
}

export function startAmbientLoop(id: string, volume = .35): boolean {
  const take = bank[id]?.takes?.[0];
  if (!ctx || muted || !take || getSoundEntry(id)?.layer !== "ambience") return false;
  if (loops.has(id)) {
    setAmbientLoopVolume(id, volume);
    return true;
  }
  if (loops.size >= 3) return false;
  const v = { volume: clamp(volume) };
  loops.set(id, v);
  void play(id, v, take, 0, true);
  return true;
}

export function setAmbientLoopVolume(id: string, volume: number) {
  const v = loops.get(id);
  if (!v) return;
  v.volume = clamp(volume);
  if (v.gain) ramp(v.gain, v.volume * bank[id].takes[0].gain);
}

export function stopAmbientLoop(id: string) {
  const v = loops.get(id);
  loops.delete(id);
  if (v) stop(v);
}

export function stopAllAmbientLoops() {
  for (const id of loops.keys()) stopAmbientLoop(id);
}

export function setEffectVolume(value: number) {
  effects = clamp(value);
  for (const v of shots) {
    if (!effects) stop(v);
    else if (v.gain) ramp(v.gain, effects * v.volume);
  }
  if (!effects) shots.clear();
}

export function setSceneMuted(value: boolean) {
  muted = value;
  if (!value) return;
  controller.abort();
  controller = new AbortController();
  pending.clear();
  stopAllAmbientLoops();
  shots.forEach(stop);
  shots.clear();
}

export function disposeSceneAudio() {
  setSceneMuted(true);
  void ctx?.close().catch(() => {});
  ctx = master = undefined;
  cache.clear();
  failed.clear();
  seen.clear();
  lastPlay.clear();
  nextTake.clear();
  bytes = 0;
  effects = 1;
  muted = false;
}
