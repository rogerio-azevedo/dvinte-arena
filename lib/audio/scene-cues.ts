import type { Position } from "@/lib/rules/types";
import { getSoundEntry, type SynthProfile } from "./sound-catalog";

let sharedAudioCtx: AudioContext | null = null;
const bufferCache = new Map<string, AudioBuffer | null>();
const pendingLoads = new Map<string, Promise<AudioBuffer | null>>();

interface ActiveLoopHandle {
  gain: GainNode;
  stop: () => void;
}

const activeLoops = new Map<string, ActiveLoopHandle>();

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (sharedAudioCtx && sharedAudioCtx.state !== "closed") {
    if (sharedAudioCtx.state === "suspended") {
      void sharedAudioCtx.resume().catch(() => {});
    }
    return sharedAudioCtx;
  }
  const AudioCtx =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  try {
    sharedAudioCtx = new AudioCtx();
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

export function unlockSceneAudio(): void {
  const ctx = getAudioContext();
  if (ctx && ctx.state === "suspended") {
    void ctx.resume().catch(() => {});
  }
}

export function panForBoardOrigin(origin: Position, mapWidth: number): number {
  if (mapWidth <= 1) return 0;
  const normalized = (origin.x / (mapWidth - 1)) * 2 - 1;
  return Math.max(-0.78, Math.min(0.78, normalized * 0.78));
}

function jitter(center = 1, spread = 0.06): number {
  return center + (Math.random() * 2 - 1) * spread;
}

function createNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) {
    data[i] = Math.random() * 2 - 1;
  }
  return buffer;
}

function connectWithPan(ctx: AudioContext, node: AudioNode, pan: number): void {
  if (typeof ctx.createStereoPanner === "function") {
    const panner = ctx.createStereoPanner();
    panner.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)), ctx.currentTime);
    node.connect(panner);
    panner.connect(ctx.destination);
  } else {
    node.connect(ctx.destination);
  }
}

function makeMaster(ctx: AudioContext, pan: number, volume: number): GainNode {
  const master = ctx.createGain();
  master.gain.setValueAtTime(volume * jitter(1, 0.07), ctx.currentTime);
  connectWithPan(ctx, master, pan);
  return master;
}

function burstNoise(
  ctx: AudioContext,
  dest: AudioNode,
  opts: {
    offset?: number;
    duration: number;
    filterType: BiquadFilterType;
    freq: number;
    freqEnd?: number;
    q?: number;
    peak: number;
    attack?: number;
  },
): void {
  const start = ctx.currentTime + (opts.offset ?? 0);
  const src = ctx.createBufferSource();
  src.buffer = createNoiseBuffer(ctx, opts.duration + 0.02);
  const filter = ctx.createBiquadFilter();
  filter.type = opts.filterType;
  filter.frequency.setValueAtTime(opts.freq, start);
  if (opts.freqEnd !== undefined) {
    filter.frequency.exponentialRampToValueAtTime(Math.max(20, opts.freqEnd), start + opts.duration);
  }
  filter.Q.setValueAtTime(opts.q ?? 1.5, start);
  const gain = ctx.createGain();
  const attack = opts.attack ?? Math.min(0.015, opts.duration * 0.2);
  gain.gain.setValueAtTime(0.0008, start);
  gain.gain.linearRampToValueAtTime(opts.peak, start + attack);
  gain.gain.exponentialRampToValueAtTime(0.0008, start + opts.duration);
  src.connect(filter);
  filter.connect(gain);
  gain.connect(dest);
  src.start(start);
  src.stop(start + opts.duration + 0.015);
}

function playTone(
  ctx: AudioContext,
  dest: AudioNode,
  opts: {
    offset?: number;
    duration: number;
    type: OscillatorType;
    freq: number;
    freqMid?: number;
    freqEnd?: number;
    peak: number;
    attack?: number;
    filterFreq?: number;
  },
): void {
  const start = ctx.currentTime + (opts.offset ?? 0);
  const osc = ctx.createOscillator();
  osc.type = opts.type;
  osc.frequency.setValueAtTime(opts.freq, start);
  if (opts.freqMid !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(
      Math.max(20, opts.freqMid),
      start + opts.duration * 0.4,
    );
  }
  if (opts.freqEnd !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(
      Math.max(20, opts.freqEnd),
      start + opts.duration,
    );
  }
  const gain = ctx.createGain();
  const attack = opts.attack ?? Math.min(0.02, opts.duration * 0.18);
  gain.gain.setValueAtTime(0.0008, start);
  gain.gain.linearRampToValueAtTime(opts.peak, start + attack);
  gain.gain.exponentialRampToValueAtTime(0.0008, start + opts.duration);

  if (opts.filterFreq !== undefined) {
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(opts.filterFreq, start);
    osc.connect(lp);
    lp.connect(gain);
  } else {
    osc.connect(gain);
  }
  gain.connect(dest);
  osc.start(start);
  osc.stop(start + opts.duration + 0.02);
}

function playMetallicBell(
  ctx: AudioContext,
  dest: AudioNode,
  fundamental: number,
  duration: number,
  offset = 0,
  ampScale = 1,
): void {
  const partials: ReadonlyArray<[number, number, number]> = [
    [1.0, 0.45, 1.0],
    [2.0, 0.24, 0.72],
    [2.41, 0.16, 0.56],
    [3.01, 0.11, 0.42],
    [4.18, 0.06, 0.28],
  ];
  for (const [ratio, amp, decayRatio] of partials) {
    playTone(ctx, dest, {
      offset,
      duration: duration * decayRatio,
      type: "sine",
      freq: fundamental * ratio,
      peak: amp * ampScale,
      attack: 0.005,
    });
  }
}

function triggerSynthProfile(
  ctx: AudioContext,
  profile: SynthProfile,
  pan: number,
  volume: number,
): void {
  const pitch = jitter(1, 0.055);
  const master = makeMaster(ctx, pan, volume);

  switch (profile) {
    case "twig-snap": {
      burstNoise(ctx, master, { duration: 0.048, filterType: "bandpass", freq: 2250 * pitch, q: 2.6, peak: 0.85, attack: 0.0025 });
      playTone(ctx, master, { duration: 0.04, type: "triangle", freq: 540 * pitch, freqEnd: 145 * pitch, peak: 0.45, attack: 0.002 });
      burstNoise(ctx, master, { offset: 0.046, duration: 0.035, filterType: "bandpass", freq: 2950 * pitch, q: 3.1, peak: 0.52, attack: 0.002 });
      return;
    }
    case "leaves-steps": {
      for (const [idx, off] of [0, 0.24, 0.49, 0.74].entries()) {
        burstNoise(ctx, master, { offset: off, duration: 0.16, filterType: "bandpass", freq: (1600 + idx * 240) * pitch, freqEnd: 950, q: 1.1, peak: 0.34, attack: 0.025 });
        burstNoise(ctx, master, { offset: off + 0.04, duration: 0.09, filterType: "highpass", freq: 3200 * pitch, q: 0.9, peak: 0.18, attack: 0.01 });
      }
      return;
    }
    case "mud-steps": {
      for (const off of [0, 0.32, 0.66]) {
        burstNoise(ctx, master, { offset: off, duration: 0.19, filterType: "bandpass", freq: 480 * pitch, freqEnd: 920 * pitch, q: 2.4, peak: 0.42, attack: 0.02 });
        playTone(ctx, master, { offset: off + 0.05, duration: 0.12, type: "sine", freq: 130 * pitch, freqEnd: 290 * pitch, peak: 0.22, attack: 0.015 });
      }
      return;
    }
    case "bush-rustle": {
      burstNoise(ctx, master, { duration: 0.48, filterType: "bandpass", freq: 1350 * pitch, freqEnd: 2200 * pitch, q: 1.2, peak: 0.38, attack: 0.08 });
      burstNoise(ctx, master, { offset: 0.22, duration: 0.38, filterType: "bandpass", freq: 2400 * pitch, freqEnd: 1100 * pitch, q: 1.6, peak: 0.3, attack: 0.05 });
      return;
    }
    case "owl-hoot": {
      playTone(ctx, master, { offset: 0, duration: 0.28, type: "sine", freq: 440 * pitch, freqEnd: 390 * pitch, peak: 0.28, attack: 0.045 });
      playTone(ctx, master, { offset: 0.42, duration: 0.52, type: "sine", freq: 455 * pitch, freqMid: 425 * pitch, freqEnd: 355 * pitch, peak: 0.32, attack: 0.05 });
      return;
    }
    case "fire-pop": {
      burstNoise(ctx, master, { duration: 0.032, filterType: "highpass", freq: 2600 * pitch, q: 1.4, peak: 0.72, attack: 0.002 });
      burstNoise(ctx, master, { offset: 0.06, duration: 0.08, filterType: "bandpass", freq: 1600 * pitch, q: 2.0, peak: 0.25, attack: 0.008 });
      return;
    }
    case "wolf-howl": {
      // Haunting single wolf howl with warm glide & soft breath
      const start = ctx.currentTime;
      const osc = ctx.createOscillator();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(260 * pitch, start);
      osc.frequency.exponentialRampToValueAtTime(520 * pitch, start + 0.55);
      osc.frequency.exponentialRampToValueAtTime(470 * pitch, start + 1.35);
      osc.frequency.exponentialRampToValueAtTime(295 * pitch, start + 2.1);

      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.setValueAtTime(620 * pitch, start);
      bp.Q.setValueAtTime(2.4, start);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, start);
      g.gain.linearRampToValueAtTime(0.45, start + 0.35);
      g.gain.setValueAtTime(0.42, start + 1.25);
      g.gain.exponentialRampToValueAtTime(0.001, start + 2.2);

      osc.connect(bp);
      bp.connect(g);
      g.connect(master);
      osc.start(start);
      osc.stop(start + 2.25);
      burstNoise(ctx, master, { offset: 0.1, duration: 1.85, filterType: "bandpass", freq: 520 * pitch, q: 4.5, peak: 0.12, attack: 0.35 });
      return;
    }
    case "pack-howl": {
      // Three staggered howling voices across the forest stereo field
      const voices: ReadonlyArray<[number, number, number]> = [
        [0, 1.0, Math.max(-0.7, pan - 0.35)],
        [0.45, 1.22, Math.min(0.7, pan + 0.35)],
        [0.9, 0.84, pan],
      ];
      for (const [offset, mult, vPan] of voices) {
        const sub = makeMaster(ctx, vPan, volume * 0.65);
        playTone(ctx, sub, {
          offset,
          duration: 1.9,
          type: "triangle",
          freq: 255 * mult * pitch,
          freqMid: 490 * mult * pitch,
          freqEnd: 290 * mult * pitch,
          peak: 0.34,
          attack: 0.32,
          filterFreq: 860 * mult,
        });
      }
      return;
    }
    case "low-growl": {
      playTone(ctx, master, { duration: 1.15, type: "sawtooth", freq: 82 * pitch, freqMid: 68 * pitch, freqEnd: 52 * pitch, peak: 0.36, attack: 0.18, filterFreq: 280 });
      playTone(ctx, master, { offset: 0.05, duration: 1.05, type: "triangle", freq: 124 * pitch, freqEnd: 88 * pitch, peak: 0.22, attack: 0.16, filterFreq: 320 });
      burstNoise(ctx, master, { duration: 1.1, filterType: "bandpass", freq: 240 * pitch, freqEnd: 160 * pitch, q: 2.2, peak: 0.32, attack: 0.15 });
      return;
    }
    case "heavy-roar": {
      playTone(ctx, master, { duration: 1.55, type: "sawtooth", freq: 118 * pitch, freqMid: 95 * pitch, freqEnd: 48 * pitch, peak: 0.48, attack: 0.09, filterFreq: 520 });
      playTone(ctx, master, { offset: 0.03, duration: 1.45, type: "sawtooth", freq: 168 * pitch, freqEnd: 72 * pitch, peak: 0.3, attack: 0.1, filterFreq: 680 });
      burstNoise(ctx, master, { duration: 1.45, filterType: "bandpass", freq: 520 * pitch, freqEnd: 180 * pitch, q: 1.4, peak: 0.56, attack: 0.08 });
      return;
    }
    case "dragon-roar": {
      playTone(ctx, master, { duration: 2.2, type: "sawtooth", freq: 145 * pitch, freqMid: 88 * pitch, freqEnd: 42 * pitch, peak: 0.52, attack: 0.12, filterFreq: 820 });
      playTone(ctx, master, { offset: 0.05, duration: 2.0, type: "square", freq: 290 * pitch, freqEnd: 96 * pitch, peak: 0.22, attack: 0.14, filterFreq: 980 });
      burstNoise(ctx, master, { duration: 2.1, filterType: "bandpass", freq: 880 * pitch, freqEnd: 220 * pitch, q: 1.6, peak: 0.62, attack: 0.1 });
      return;
    }
    case "goblin-chatter": {
      for (const [idx, off] of [0, 0.11, 0.22, 0.38].entries()) {
        playTone(ctx, master, {
          offset: off,
          duration: 0.09,
          type: "sawtooth",
          freq: (640 + (idx % 2) * 230) * pitch,
          freqEnd: (480 + idx * 70) * pitch,
          peak: 0.22,
          attack: 0.01,
          filterFreq: 1600,
        });
      }
      return;
    }
    case "heavy-wings": {
      for (const off of [0, 0.42, 0.86]) {
        burstNoise(ctx, master, { offset: off, duration: 0.32, filterType: "lowpass", freq: 340 * pitch, freqEnd: 120 * pitch, q: 1.1, peak: 0.52, attack: 0.07 });
      }
      return;
    }
    case "claws-stone": {
      for (const off of [0, 0.26]) {
        burstNoise(ctx, master, { offset: off, duration: 0.2, filterType: "bandpass", freq: 3400 * pitch, freqEnd: 2400 * pitch, q: 6.0, peak: 0.32, attack: 0.02 });
      }
      return;
    }
    case "bones-rattle": {
      for (const [idx, off] of [0, 0.07, 0.16, 0.24, 0.35, 0.44].entries()) {
        burstNoise(ctx, master, { offset: off, duration: 0.045, filterType: "bandpass", freq: (1850 + idx * 180) * pitch, q: 4.5, peak: 0.42, attack: 0.003 });
        playTone(ctx, master, { offset: off, duration: 0.04, type: "triangle", freq: (720 + idx * 95) * pitch, freqEnd: 410 * pitch, peak: 0.22, attack: 0.002 });
      }
      return;
    }
    case "chains-drag": {
      // Heavy metallic chain links scraping & clinking slowly across stone
      for (let i = 0; i < 9; i += 1) {
        const off = i * 0.13 + Math.random() * 0.025;
        const base = (1250 + (i % 4) * 380) * pitch;
        playTone(ctx, master, { offset: off, duration: 0.14, type: "square", freq: base, freqEnd: base * 0.92, peak: 0.12, attack: 0.004, filterFreq: 3200 });
        playTone(ctx, master, { offset: off + 0.015, duration: 0.11, type: "sine", freq: base * 1.67, peak: 0.16, attack: 0.003 });
        burstNoise(ctx, master, { offset: off, duration: 0.12, filterType: "bandpass", freq: 2400 * pitch, q: 2.8, peak: 0.28, attack: 0.01 });
      }
      return;
    }
    case "chains-rattle": {
      for (let i = 0; i < 7; i += 1) {
        const off = i * 0.055;
        const base = (1650 + (i % 3) * 510) * pitch;
        playTone(ctx, master, { offset: off, duration: 0.12, type: "sine", freq: base, peak: 0.24, attack: 0.002 });
        playTone(ctx, master, { offset: off, duration: 0.09, type: "sine", freq: base * 1.49, peak: 0.18, attack: 0.002 });
        burstNoise(ctx, master, { offset: off, duration: 0.05, filterType: "highpass", freq: 3100, q: 2.0, peak: 0.22, attack: 0.003 });
      }
      return;
    }
    case "wood-creak": {
      playTone(ctx, master, { duration: 0.72, type: "sawtooth", freq: 185 * pitch, freqMid: 132 * pitch, freqEnd: 162 * pitch, peak: 0.28, attack: 0.08, filterFreq: 540 });
      burstNoise(ctx, master, { offset: 0.05, duration: 0.62, filterType: "bandpass", freq: 420 * pitch, q: 5.5, peak: 0.18, attack: 0.08 });
      return;
    }
    case "chest-creak": {
      playTone(ctx, master, { duration: 0.42, type: "sawtooth", freq: 210 * pitch, freqMid: 145 * pitch, freqEnd: 170 * pitch, peak: 0.24, attack: 0.05, filterFreq: 480 });
      burstNoise(ctx, master, { offset: 0.36, duration: 0.05, filterType: "lowpass", freq: 360 * pitch, q: 1.5, peak: 0.28, attack: 0.004 });
      return;
    }
    case "stone-grind": {
      burstNoise(ctx, master, { duration: 1.25, filterType: "bandpass", freq: 180 * pitch, freqEnd: 130 * pitch, q: 1.8, peak: 0.56, attack: 0.15 });
      playTone(ctx, master, { duration: 1.2, type: "sawtooth", freq: 64 * pitch, freqEnd: 48 * pitch, peak: 0.24, attack: 0.18, filterFreq: 180 });
      return;
    }
    case "iron-gate": {
      burstNoise(ctx, master, { duration: 0.42, filterType: "bandpass", freq: 920 * pitch, freqEnd: 320 * pitch, q: 1.4, peak: 0.68, attack: 0.005 });
      playMetallicBell(ctx, master, 220 * pitch, 0.85, 0.02, 0.7);
      return;
    }
    case "rats-skitter": {
      for (let i = 0; i < 8; i += 1) {
        burstNoise(ctx, master, { offset: i * 0.055, duration: 0.035, filterType: "bandpass", freq: (3400 + (i % 3) * 500) * pitch, q: 3.2, peak: 0.2, attack: 0.004 });
      }
      playTone(ctx, master, { offset: 0.18, duration: 0.08, type: "sine", freq: 2950 * pitch, freqEnd: 2200 * pitch, peak: 0.12, attack: 0.008 });
      return;
    }
    case "metal-echo": {
      playMetallicBell(ctx, master, 820 * pitch, 0.55, 0, 0.65);
      playMetallicBell(ctx, master, 820 * pitch, 0.45, 0.32, 0.28);
      return;
    }
    case "plate-click": {
      burstNoise(ctx, master, { duration: 0.025, filterType: "bandpass", freq: 2600 * pitch, q: 4.0, peak: 0.65, attack: 0.002 });
      playTone(ctx, master, { offset: 0.03, duration: 0.06, type: "triangle", freq: 310 * pitch, freqEnd: 120 * pitch, peak: 0.35, attack: 0.002 });
      return;
    }
    case "rope-snap": {
      burstNoise(ctx, master, { duration: 0.08, filterType: "bandpass", freq: 1650 * pitch, freqEnd: 620 * pitch, q: 2.2, peak: 0.7, attack: 0.004 });
      playTone(ctx, master, { duration: 0.14, type: "triangle", freq: 280 * pitch, freqEnd: 88 * pitch, peak: 0.38, attack: 0.004 });
      return;
    }
    case "arrow-whiz": {
      burstNoise(ctx, master, { duration: 0.24, filterType: "bandpass", freq: 2800 * pitch, freqEnd: 920 * pitch, q: 3.6, peak: 0.52, attack: 0.02 });
      return;
    }
    case "coins-jingle": {
      for (let i = 0; i < 6; i += 1) {
        const off = i * 0.042;
        playTone(ctx, master, { offset: off, duration: 0.16, type: "sine", freq: (3800 + (i % 3) * 620) * pitch, peak: 0.18, attack: 0.003 });
        playTone(ctx, master, { offset: off + 0.01, duration: 0.12, type: "sine", freq: (5100 + i * 210) * pitch, peak: 0.12, attack: 0.002 });
      }
      return;
    }
    case "blade-draw": {
      burstNoise(ctx, master, { duration: 0.36, filterType: "bandpass", freq: 2400 * pitch, freqEnd: 4600 * pitch, q: 5.2, peak: 0.36, attack: 0.03 });
      playTone(ctx, master, { offset: 0.04, duration: 0.42, type: "sine", freq: 2650 * pitch, freqEnd: 3250 * pitch, peak: 0.16, attack: 0.04 });
      return;
    }
    case "glass-shatter": {
      burstNoise(ctx, master, { duration: 0.35, filterType: "highpass", freq: 3400, q: 1.2, peak: 0.58, attack: 0.003 });
      for (let i = 0; i < 6; i += 1) {
        playTone(ctx, master, { offset: 0.02 + i * 0.04, duration: 0.14, type: "sine", freq: (3100 + i * 480) * pitch, peak: 0.14, attack: 0.002 });
      }
      return;
    }
    case "thunder-far": {
      burstNoise(ctx, master, { duration: 2.3, filterType: "lowpass", freq: 210 * pitch, freqEnd: 65 * pitch, q: 1.1, peak: 0.65, attack: 0.25 });
      return;
    }
    case "thunder-close": {
      burstNoise(ctx, master, { duration: 0.16, filterType: "bandpass", freq: 1450 * pitch, freqEnd: 260 * pitch, q: 1.1, peak: 0.85, attack: 0.004 });
      burstNoise(ctx, master, { offset: 0.06, duration: 2.4, filterType: "lowpass", freq: 280 * pitch, freqEnd: 55 * pitch, q: 1.2, peak: 0.78, attack: 0.04 });
      return;
    }
    case "rockslide": {
      for (let i = 0; i < 7; i += 1) {
        const off = i * 0.085;
        burstNoise(ctx, master, { offset: off, duration: 0.14, filterType: "bandpass", freq: (650 - i * 45) * pitch, q: 1.8, peak: 0.36, attack: 0.008 });
      }
      return;
    }
    case "dark-bell": {
      // Deep somber bronze toll (Valdória's 13th chime)
      playMetallicBell(ctx, master, 138 * pitch, 3.1, 0, 0.95);
      return;
    }
    case "alarm-bell": {
      for (const off of [0, 0.32, 0.64]) {
        playMetallicBell(ctx, master, 420 * pitch, 0.55, off, 0.75);
      }
      return;
    }
    case "whispers": {
      for (const [idx, off] of [0, 0.32, 0.68].entries()) {
        const sub = makeMaster(ctx, idx % 2 === 0 ? Math.max(-0.75, pan - 0.35) : Math.min(0.75, pan + 0.35), volume * 0.7);
        burstNoise(ctx, sub, { offset: off, duration: 0.34, filterType: "bandpass", freq: (1100 + idx * 320) * pitch, freqEnd: 880 * pitch, q: 5.5, peak: 0.28, attack: 0.08 });
      }
      return;
    }
    case "arcane-hum": {
      playTone(ctx, master, { duration: 1.35, type: "sine", freq: 196 * pitch, freqEnd: 204 * pitch, peak: 0.3, attack: 0.25 });
      playTone(ctx, master, { duration: 1.35, type: "triangle", freq: 294 * pitch, freqEnd: 290 * pitch, peak: 0.16, attack: 0.3, filterFreq: 680 });
      return;
    }
    case "spell-spark": {
      burstNoise(ctx, master, { duration: 0.22, filterType: "bandpass", freq: 3100 * pitch, freqEnd: 900 * pitch, q: 2.4, peak: 0.52, attack: 0.004 });
      playTone(ctx, master, { duration: 0.32, type: "sawtooth", freq: 880 * pitch, freqEnd: 220 * pitch, peak: 0.24, attack: 0.006, filterFreq: 1800 });
      return;
    }
    case "ghost-wind": {
      burstNoise(ctx, master, { duration: 1.35, filterType: "bandpass", freq: 620 * pitch, freqEnd: 1380 * pitch, q: 5.0, peak: 0.34, attack: 0.28 });
      playTone(ctx, master, { offset: 0.15, duration: 1.1, type: "sine", freq: 520 * pitch, freqEnd: 340 * pitch, peak: 0.14, attack: 0.25 });
      return;
    }
    case "ward-chime": {
      playMetallicBell(ctx, master, 1046 * pitch, 1.3, 0, 0.55);
      playMetallicBell(ctx, master, 1318 * pitch, 1.1, 0.12, 0.4);
      return;
    }
    case "mugs-clink": {
      playMetallicBell(ctx, master, 1180 * pitch, 0.28, 0, 0.45);
      playMetallicBell(ctx, master, 1520 * pitch, 0.22, 0.03, 0.3);
      return;
    }
    case "wagon-hooves": {
      for (const off of [0, 0.18, 0.36, 0.54, 0.72]) {
        burstNoise(ctx, master, { offset: off, duration: 0.075, filterType: "bandpass", freq: 560 * pitch, q: 2.2, peak: 0.36, attack: 0.005 });
      }
      playTone(ctx, master, { duration: 0.85, type: "sawtooth", freq: 145 * pitch, freqEnd: 132 * pitch, peak: 0.12, attack: 0.12, filterFreq: 340 });
      return;
    }
    case "door-slam": {
      burstNoise(ctx, master, { duration: 0.22, filterType: "lowpass", freq: 420 * pitch, freqEnd: 85 * pitch, q: 1.4, peak: 0.88, attack: 0.004 });
      playTone(ctx, master, { duration: 0.18, type: "triangle", freq: 115 * pitch, freqEnd: 42 * pitch, peak: 0.58, attack: 0.003 });
      return;
    }
    default: {
      burstNoise(ctx, master, { duration: 0.15, filterType: "bandpass", freq: 1400 * pitch, q: 2.0, peak: 0.35, attack: 0.01 });
    }
  }
}

async function loadRealAudioBuffer(
  ctx: AudioContext,
  soundId: string,
  audioPath: string,
): Promise<AudioBuffer | null> {
  if (bufferCache.has(soundId)) {
    return bufferCache.get(soundId) ?? null;
  }
  const existing = pendingLoads.get(soundId);
  if (existing) return existing;

  const task = (async () => {
    if (typeof fetch !== "function") {
      bufferCache.set(soundId, null);
      return null;
    }
    for (const url of [audioPath, audioPath.replace(/\.mp3$/i, ".ogg")]) {
      try {
        const res = await fetch(url);
        if (!res.ok) continue;
        const arr = await res.arrayBuffer();
        const decoded = await ctx.decodeAudioData(arr);
        bufferCache.set(soundId, decoded);
        return decoded;
      } catch {
        // Ignore missing/undecodable file and fall back cleanly
      }
    }
    bufferCache.set(soundId, null);
    return null;
  })();

  pendingLoads.set(soundId, task);
  const result = await task;
  pendingLoads.delete(soundId);
  return result;
}

function playDecodedBuffer(
  ctx: AudioContext,
  buffer: AudioBuffer,
  pan: number,
  volume: number,
): void {
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.playbackRate.setValueAtTime(jitter(1, 0.05), ctx.currentTime);
  const master = makeMaster(ctx, pan, volume);
  src.connect(master);
  src.start();
}

/**
 * Plays any sound from the 48-sound catalog.
 * Automatically uses a real audio file in `public/audio/cues/<id>.mp3` (or `.ogg`) if present,
 * with pitch/volume jitter & stereo panning, or falls back seamlessly to procedural WebAudio synth.
 */
export function playSceneCueSound(
  soundId: string,
  options?: { pan?: number; volume?: number },
): boolean {
  const ctx = getAudioContext();
  if (!ctx) return false;
  const entry = getSoundEntry(soundId);
  if (!entry) return false;

  const pan = options?.pan ?? 0;
  const volume = options?.volume ?? 0.6;

  try {
    const cached = bufferCache.get(entry.id);
    if (cached) {
      playDecodedBuffer(ctx, cached, pan, volume);
      return true;
    }
    if (cached === null) {
      triggerSynthProfile(ctx, entry.synth, pan, volume);
      return true;
    }
    // First-time load: probe real file; if unavailable, trigger procedural synth immediately.
    void loadRealAudioBuffer(ctx, entry.id, entry.audioPath).then((decoded) => {
      if (decoded) {
        playDecodedBuffer(ctx, decoded, pan, volume);
      } else {
        triggerSynthProfile(ctx, entry.synth, pan, volume);
      }
    });
    return true;
  } catch {
    return false;
  }
}

// ============================================================================
// Continuous Ambient Loop Mixer (campfire, night forest, dungeon drip, rain...)
// ============================================================================

function startProceduralLoop(
  ctx: AudioContext,
  profile: SynthProfile,
  gainNode: GainNode,
): () => void {
  const disposers: Array<() => void> = [];

  const startFilteredNoiseLoop = (
    filterType: BiquadFilterType,
    freq: number,
    q: number,
    level: number,
  ) => {
    const src = ctx.createBufferSource();
    src.buffer = createNoiseBuffer(ctx, 2.5);
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freq, ctx.currentTime);
    filter.Q.setValueAtTime(q, ctx.currentTime);
    const g = ctx.createGain();
    g.gain.setValueAtTime(level, ctx.currentTime);
    src.connect(filter);
    filter.connect(g);
    g.connect(gainNode);
    src.start();
    disposers.push(() => {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // already stopped
      }
    });
    return filter;
  };

  if (profile === "loop-campfire") {
    startFilteredNoiseLoop("lowpass", 220, 0.9, 0.24);
    const id = window.setInterval(() => {
      if (Math.random() < 0.72) {
        burstNoise(ctx, gainNode, {
          duration: 0.025 + Math.random() * 0.025,
          filterType: "highpass",
          freq: 2200 + Math.random() * 1600,
          q: 1.5,
          peak: 0.14 + Math.random() * 0.14,
          attack: 0.002,
        });
      }
    }, 360);
    disposers.push(() => window.clearInterval(id));
  } else if (profile === "loop-night-forest") {
    startFilteredNoiseLoop("bandpass", 520, 0.8, 0.1);
    const id = window.setInterval(() => {
      if (Math.random() < 0.65) {
        for (const off of [0, 0.06, 0.12]) {
          playTone(ctx, gainNode, {
            offset: off,
            duration: 0.04,
            type: "sine",
            freq: 4150 + Math.random() * 250,
            peak: 0.035,
            attack: 0.005,
          });
        }
      }
    }, 1150);
    disposers.push(() => window.clearInterval(id));
  } else if (profile === "loop-dungeon-drip") {
    startFilteredNoiseLoop("lowpass", 150, 1.0, 0.14);
    const id = window.setInterval(() => {
      if (Math.random() < 0.75) {
        const f = 920 + Math.random() * 480;
        playTone(ctx, gainNode, { duration: 0.06, type: "sine", freq: f, freqEnd: f * 1.45, peak: 0.12, attack: 0.003 });
        playTone(ctx, gainNode, { offset: 0.24, duration: 0.05, type: "sine", freq: f, freqEnd: f * 1.4, peak: 0.045, attack: 0.003 });
      }
    }, 1650);
    disposers.push(() => window.clearInterval(id));
  } else if (profile === "loop-rain-light") {
    startFilteredNoiseLoop("bandpass", 1750, 0.65, 0.2);
    startFilteredNoiseLoop("lowpass", 420, 0.7, 0.12);
  } else if (profile === "loop-storm-wind") {
    const f = startFilteredNoiseLoop("bandpass", 380, 2.8, 0.24);
    const lfo = ctx.createOscillator();
    lfo.frequency.setValueAtTime(0.18, ctx.currentTime);
    const lfoGain = ctx.createGain();
    lfoGain.gain.setValueAtTime(220, ctx.currentTime);
    lfo.connect(lfoGain);
    lfoGain.connect(f.frequency);
    lfo.start();
    disposers.push(() => {
      try {
        lfo.stop();
        lfo.disconnect();
      } catch {
        // ignore
      }
    });
  } else if (profile === "loop-tavern") {
    startFilteredNoiseLoop("bandpass", 340, 1.1, 0.16);
    startFilteredNoiseLoop("lowpass", 190, 0.9, 0.18);
  } else {
    startFilteredNoiseLoop("lowpass", 300, 0.8, 0.15);
  }

  return () => {
    for (const fn of disposers) fn();
  };
}

export function startAmbientLoop(soundId: string, volume = 0.35): boolean {
  const ctx = getAudioContext();
  if (!ctx) return false;
  const entry = getSoundEntry(soundId);
  if (!entry) return false;
  if (activeLoops.has(entry.id)) {
    setAmbientLoopVolume(entry.id, volume);
    return true;
  }

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.001, ctx.currentTime);
  gain.gain.linearRampToValueAtTime(Math.max(0.01, Math.min(1, volume)), ctx.currentTime + 0.35);
  gain.connect(ctx.destination);

  let stopInner = () => {};
  let stopped = false;

  const handle: ActiveLoopHandle = {
    gain,
    stop: () => {
      if (stopped) return;
      stopped = true;
      stopInner();
      try {
        gain.disconnect();
      } catch {
        // ignore
      }
    },
  };
  activeLoops.set(entry.id, handle);

  const attachRealBuffer = (buf: AudioBuffer) => {
    if (stopped) return;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.connect(gain);
    src.start();
    stopInner = () => {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // ignore
      }
    };
  };

  const cached = bufferCache.get(entry.id);
  if (cached) {
    attachRealBuffer(cached);
  } else if (cached === null) {
    stopInner = startProceduralLoop(ctx, entry.synth, gain);
  } else {
    void loadRealAudioBuffer(ctx, entry.id, entry.audioPath).then((decoded) => {
      if (stopped) return;
      if (decoded) {
        attachRealBuffer(decoded);
      } else {
        stopInner = startProceduralLoop(ctx, entry.synth, gain);
      }
    });
  }

  return true;
}

export function setAmbientLoopVolume(soundId: string, volume: number): void {
  const ctx = getAudioContext();
  const handle = activeLoops.get(soundId);
  if (!ctx || !handle) return;
  handle.gain.gain.setTargetAtTime(Math.max(0.001, Math.min(1, volume)), ctx.currentTime, 0.08);
}

export function stopAmbientLoop(soundId: string): void {
  const handle = activeLoops.get(soundId);
  if (!handle) return;
  activeLoops.delete(soundId);
  handle.stop();
}

export function stopAllAmbientLoops(): void {
  for (const id of [...activeLoops.keys()]) {
    stopAmbientLoop(id);
  }
}
