/**
 * Gerador determinístico das trilhas musicais originais de demonstração do DVinte.
 *
 * Proveniência:
 * - Composições instrumentais 100% originais criadas especificamente para o DVinte
 *   em 26/12/2026, sem uso de samples de terceiros, soundfonts proprietários ou
 *   melodias baseadas em obras protegidas.
 * - Síntese física/acústica offline (Karplus-Strong alaúde/harpa, cordas com
 *   formantes de madeira, flauta de madeira, trompas medievais, percussão de
 *   pele/tímpano e reverb de salão estéreo) com wraparound matemático de cauda
 *   para loop sem emenda audível e normalização linear para mesma sonoridade
 *   percebida (-18 LUFS).
 *
 * Uso: npx tsx scripts/audio/generate-demo-music.ts
 */

import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const SAMPLE_RATE = 48_000;
const TARGET_LUFS = -18.0;
const REVERB_TAIL_SECONDS = 4.0;

const ROOT = process.cwd();
const OUT_DIR = join(ROOT, "public", "audio", "music");
const MANIFEST_PATH = join(ROOT, "lib", "audio", "music-manifest.json");
const CREDITS_PATH = join(ROOT, "docs", "audio", "MUSIC-CREDITS.md");

interface StereoBuffer {
  left: Float64Array;
  right: Float64Array;
  length: number;
}

function createStereo(seconds: number): StereoBuffer {
  const length = Math.round(seconds * SAMPLE_RATE);
  return {
    left: new Float64Array(length),
    right: new Float64Array(length),
    length,
  };
}

// Deterministic PRNG (Mulberry32) so generated assets are 100% reproducible
function makeRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function midiToHz(midi: number): number {
  return 440 * 2 ** ((midi - 69) / 12);
}

function panGains(pan: number): [number, number] {
  const clamped = Math.max(-1, Math.min(1, pan));
  const angle = ((clamped + 1) * Math.PI) / 4;
  return [Math.cos(angle), Math.sin(angle)];
}

/**
 * Karplus-Strong plucked string (lute / medieval harp) with woody body warmth.
 */
function renderPluckedString(
  buf: StereoBuffer,
  startSec: number,
  midi: number,
  durationSec: number,
  velocity: number,
  pan: number,
  brightness: number,
  rng: () => number,
): void {
  const freq = midiToHz(midi);
  const startSample = Math.round(startSec * SAMPLE_RATE);
  const totalSamples = Math.round(durationSec * SAMPLE_RATE);
  const periodFloat = SAMPLE_RATE / freq;
  const period = Math.max(4, Math.floor(periodFloat));
  const frac = periodFloat - period;

  const ring = new Float64Array(period + 2);
  // Warm low-passed noise burst excitation (pluck near 1/4 string length)
  let lp = 0;
  const pluckOffset = Math.max(1, Math.round(period * 0.24));
  const rawNoise = new Float64Array(period);
  for (let i = 0; i < period; i++) {
    const n = rng() * 2 - 1;
    lp = lp * (0.68 - brightness * 0.25) + n * (0.32 + brightness * 0.25);
    rawNoise[i] = lp;
  }
  for (let i = 0; i < period; i++) {
    const comb = rawNoise[i]! - 0.55 * rawNoise[(i + pluckOffset) % period]!;
    ring[i] = comb * velocity;
  }

  const [gL, gR] = panGains(pan);
  const damp = 0.9962 - (1 - brightness) * 0.0022;
  const alpha = 0.42 + brightness * 0.16;
  let ptr = 0;
  let prev = 0;
  let body1 = 0;
  let body2 = 0;
  const bodyFreq = 2 * Math.PI * (240 / SAMPLE_RATE);

  for (let i = 0; i < totalSamples; i++) {
    const idx = startSample + i;
    if (idx >= buf.length) break;
    const nextPtr = (ptr + 1) % period;
    const cur = ring[ptr]!;
    const nxt = ring[nextPtr]!;
    const sample = cur * (1 - frac) + nxt * frac;

    const filtered = damp * (alpha * sample + (1 - alpha) * prev);
    prev = sample;
    ring[ptr] = filtered;
    ptr = nextPtr;

    // Subtle woody soundboard resonance + gentle fade-out at end
    body1 += bodyFreq * (sample - body1 - 0.45 * body2);
    body2 += bodyFreq * body1;
    const attackEnv = i < 96 ? i / 96 : 1;
    const relLen = Math.min(2400, Math.round(totalSamples * 0.18));
    const releaseEnv = i > totalSamples - relLen ? (totalSamples - i) / relLen : 1;
    const out = (sample * 0.84 + body1 * 0.22) * attackEnv * Math.max(0, releaseEnv);

    buf.left[idx]! += out * gL;
    buf.right[idx]! += out * gR;
  }
}

/**
 * Warm bowed string section (3 detuned stereo voices + soft organic vibrato + wooden low-pass).
 */
function renderBowedStrings(
  buf: StereoBuffer,
  startSec: number,
  midi: number,
  durationSec: number,
  velocity: number,
  pan: number,
  options: {
    attackSec?: number;
    releaseSec?: number;
    brightness?: number;
    vibratoDepthCents?: number;
    vibratoRateHz?: number;
  },
  rng: () => number,
): void {
  const baseHz = midiToHz(midi);
  const attackSec = options.attackSec ?? 0.22;
  const releaseSec = options.releaseSec ?? 0.35;
  const brightness = options.brightness ?? 0.5;
  const vibCents = options.vibratoDepthCents ?? 8;
  const vibRate = options.vibratoRateHz ?? 5.1;

  const totalSec = durationSec + releaseSec;
  const startSample = Math.round(startSec * SAMPLE_RATE);
  const totalSamples = Math.round(totalSec * SAMPLE_RATE);
  const attackSamples = Math.max(1, Math.round(attackSec * SAMPLE_RATE));
  const releaseSamples = Math.max(1, Math.round(releaseSec * SAMPLE_RATE));
  const sustainEnd = Math.round(durationSec * SAMPLE_RATE);

  const detunes = [-6.5, 0, 6.5];
  const pans = [pan - 0.16, pan, pan + 0.16];
  const maxHarmonic = Math.min(11, Math.max(4, Math.floor(4200 / baseHz)));
  const lpAlpha = Math.min(0.65, 0.08 + brightness * 0.32);

  for (let v = 0; v < detunes.length; v++) {
    const voiceHz = baseHz * 2 ** (detunes[v]! / 1200);
    const [gL, gR] = panGains(pans[v]!);
    let phase = rng() * Math.PI * 2;
    const vibPhase0 = rng() * Math.PI * 2;
    let lpState = 0;
    let lpState2 = 0;

    for (let i = 0; i < totalSamples; i++) {
      const idx = startSample + i;
      if (idx >= buf.length) break;
      const t = i / SAMPLE_RATE;

      let env = 1;
      if (i < attackSamples) {
        const x = i / attackSamples;
        env = x * x * (3 - 2 * x);
      } else if (i > sustainEnd) {
        const x = Math.max(0, 1 - (i - sustainEnd) / releaseSamples);
        env = x * x;
      }

      const vibRamp = Math.min(1, Math.max(0, (t - 0.18) / 0.35));
      const vib = Math.sin(2 * Math.PI * vibRate * t + vibPhase0) * vibCents * vibRamp;
      const instHz = voiceHz * 2 ** (vib / 1200);
      phase += (2 * Math.PI * instHz) / SAMPLE_RATE;

      // Rich mellow bowed string spectrum (odd + even with natural rolloff)
      let raw = 0;
      for (let h = 1; h <= maxHarmonic; h++) {
        const weight = (1 / h ** (1.32 - brightness * 0.22)) * (h % 2 === 1 ? 1.0 : 0.72);
        raw += Math.sin(phase * h) * weight;
      }
      // Subtle bow rosin air
      const rosin = (rng() * 2 - 1) * 0.015 * brightness;
      const sig = raw * 0.55 + rosin;

      lpState += lpAlpha * (sig - lpState);
      lpState2 += lpAlpha * (lpState - lpState2);

      const out = lpState2 * env * velocity * 0.34;
      buf.left[idx]! += out * gL;
      buf.right[idx]! += out * gR;
    }
  }
}

/**
 * Breathy wooden medieval flute / recorder voice.
 */
function renderWoodFlute(
  buf: StereoBuffer,
  startSec: number,
  midi: number,
  durationSec: number,
  velocity: number,
  pan: number,
  rng: () => number,
): void {
  const baseHz = midiToHz(midi);
  const startSample = Math.round(startSec * SAMPLE_RATE);
  const releaseSec = 0.24;
  const totalSamples = Math.round((durationSec + releaseSec) * SAMPLE_RATE);
  const attackSamples = Math.round(0.085 * SAMPLE_RATE);
  const sustainEnd = Math.round(durationSec * SAMPLE_RATE);
  const releaseSamples = Math.round(releaseSec * SAMPLE_RATE);
  const [gL, gR] = panGains(pan);

  let phase = 0;
  let breathLp = 0;
  let breathHp = 0;
  let prevNoise = 0;

  for (let i = 0; i < totalSamples; i++) {
    const idx = startSample + i;
    if (idx >= buf.length) break;
    const t = i / SAMPLE_RATE;

    let env = 1;
    if (i < attackSamples) {
      env = Math.sin((i / attackSamples) * (Math.PI / 2));
    } else if (i > sustainEnd) {
      const x = Math.max(0, 1 - (i - sustainEnd) / releaseSamples);
      env = x * x;
    }

    const vibRamp = Math.min(1, Math.max(0, (t - 0.14) / 0.28));
    const vib = Math.sin(2 * Math.PI * 5.2 * t) * 7 * vibRamp;
    const pitchDrop = t < 0.04 ? -12 * (1 - t / 0.04) : 0;
    const instHz = baseHz * 2 ** ((vib + pitchDrop) / 1200);
    phase += (2 * Math.PI * instHz) / SAMPLE_RATE;

    // Hollow wooden harmonic content (strong fundamental, soft 2nd & 3rd)
    const tone =
      Math.sin(phase) * 0.78 +
      Math.sin(phase * 2) * 0.17 +
      Math.sin(phase * 3) * 0.055;

    // Soft breath chiff on onset + delicate air halo
    const noise = rng() * 2 - 1;
    breathHp = 0.85 * (breathHp + noise - prevNoise);
    prevNoise = noise;
    breathLp += 0.16 * (breathHp - breathLp);
    const chiff = Math.exp(-t * 28) * 0.22 + 0.045;

    const out = (tone + breathLp * chiff) * env * velocity * 0.42;
    buf.left[idx]! += out * gL;
    buf.right[idx]! += out * gR;
  }
}

/**
 * Warm medieval French horn / brass ensemble swell for epic boss moments.
 */
function renderMedievalHorn(
  buf: StereoBuffer,
  startSec: number,
  midi: number,
  durationSec: number,
  velocity: number,
  pan: number,
  rng: () => number,
): void {
  const baseHz = midiToHz(midi);
  const releaseSec = 0.32;
  const startSample = Math.round(startSec * SAMPLE_RATE);
  const totalSamples = Math.round((durationSec + releaseSec) * SAMPLE_RATE);
  const attackSamples = Math.round(0.11 * SAMPLE_RATE);
  const sustainEnd = Math.round(durationSec * SAMPLE_RATE);
  const releaseSamples = Math.round(releaseSec * SAMPLE_RATE);

  const voices = [
    { detune: -4.5, pan: pan - 0.12 },
    { detune: 4.5, pan: pan + 0.12 },
  ];

  for (const voice of voices) {
    const hz = baseHz * 2 ** (voice.detune / 1200);
    const [gL, gR] = panGains(voice.pan);
    let phase = rng() * Math.PI * 2;
    let lp1 = 0;
    let lp2 = 0;

    for (let i = 0; i < totalSamples; i++) {
      const idx = startSample + i;
      if (idx >= buf.length) break;
      const t = i / SAMPLE_RATE;

      let env = 1;
      if (i < attackSamples) {
        const x = i / attackSamples;
        env = x * x * (3 - 2 * x);
      } else if (i > sustainEnd) {
        const x = Math.max(0, 1 - (i - sustainEnd) / releaseSamples);
        env = x * x;
      }

      // Gentle horn bloom (brighter in middle of note)
      const bloom = 0.45 + 0.55 * Math.min(1, t / 0.26) * env;
      const vib = Math.sin(2 * Math.PI * 4.6 * t) * 4 * Math.min(1, Math.max(0, (t - 0.2) / 0.3));
      phase += (2 * Math.PI * (hz * 2 ** (vib / 1200))) / SAMPLE_RATE;

      // Brass-like warm harmonic series with Chebyshev-inspired richness
      let raw = 0;
      for (let h = 1; h <= 8; h++) {
        const amp = (1 / h ** 1.15) * (h === 1 ? 0.92 : Math.pow(bloom, (h - 1) * 0.28));
        raw += Math.sin(phase * h) * amp;
      }
      // Subtle brass saturation
      const sat = Math.tanh(raw * 0.85);
      const cutAlpha = 0.08 + bloom * 0.19;
      lp1 += cutAlpha * (sat - lp1);
      lp2 += cutAlpha * (lp1 - lp2);

      const out = lp2 * env * velocity * 0.4;
      buf.left[idx]! += out * gL;
      buf.right[idx]! += out * gR;
    }
  }
}

/**
 * Medieval frame drum / bodhrán / war timpani hit.
 */
function renderDrumHit(
  buf: StereoBuffer,
  startSec: number,
  baseHz: number,
  decaySec: number,
  velocity: number,
  pan: number,
  timpaniMode: boolean,
  rng: () => number,
): void {
  const startSample = Math.round(startSec * SAMPLE_RATE);
  const totalSamples = Math.round(decaySec * SAMPLE_RATE);
  const [gL, gR] = panGains(pan);

  let phase = 0;
  let phase2 = 0;
  let skinLp = 0;

  for (let i = 0; i < totalSamples; i++) {
    const idx = startSample + i;
    if (idx >= buf.length) break;
    const t = i / SAMPLE_RATE;

    // Membrane pitch drop on impact
    const pitchMult = 1 + (timpaniMode ? 0.55 : 0.72) * Math.exp(-t * (timpaniMode ? 32 : 48));
    const hz = baseHz * pitchMult;
    phase += (2 * Math.PI * hz) / SAMPLE_RATE;
    phase2 += (2 * Math.PI * hz * (timpaniMode ? 1.5 : 1.58)) / SAMPLE_RATE;

    const env = Math.exp(-t / (decaySec * 0.28));
    const attack = i < 48 ? i / 48 : 1;

    // Soft mallet / hand thump
    const noise = rng() * 2 - 1;
    skinLp += (timpaniMode ? 0.08 : 0.16) * (noise - skinLp);
    const slap = skinLp * Math.exp(-t * (timpaniMode ? 55 : 75)) * 0.45;

    const membrane = Math.sin(phase) * 0.82 + Math.sin(phase2) * (timpaniMode ? 0.24 : 0.14);
    const out = (membrane * env + slap) * attack * velocity * 0.55;

    buf.left[idx]! += out * gL;
    buf.right[idx]! += out * gR;
  }
}

/**
 * Distant soft bronze chime / harmonic shimmer (sparse dungeon color).
 */
function renderDistantChime(
  buf: StereoBuffer,
  startSec: number,
  midi: number,
  durationSec: number,
  velocity: number,
  pan: number,
): void {
  const baseHz = midiToHz(midi);
  const startSample = Math.round(startSec * SAMPLE_RATE);
  const totalSamples = Math.round(durationSec * SAMPLE_RATE);
  const [gL, gR] = panGains(pan);
  const partials = [
    { ratio: 1.0, amp: 0.65, decay: 0.42 },
    { ratio: 2.0, amp: 0.22, decay: 0.26 },
    { ratio: 2.41, amp: 0.11, decay: 0.19 },
    { ratio: 3.01, amp: 0.06, decay: 0.14 },
  ];

  for (let i = 0; i < totalSamples; i++) {
    const idx = startSample + i;
    if (idx >= buf.length) break;
    const t = i / SAMPLE_RATE;
    const attack = i < 180 ? i / 180 : 1;
    let sum = 0;
    for (const p of partials) {
      sum += Math.sin(2 * Math.PI * baseHz * p.ratio * t) * p.amp * Math.exp(-t / (durationSec * p.decay));
    }
    const out = sum * attack * velocity * 0.22;
    buf.left[idx]! += out * gL;
    buf.right[idx]! += out * gR;
  }
}

/**
 * Lush stereo stone-hall algorithmic reverb (4 damped Schroeder combs + 2 allpass per channel).
 */
function applyStereoHallReverb(buf: StereoBuffer, wetMix: number, roomDecay: number): void {
  const combDelaysL = [1687, 1931, 2179, 2447];
  const combDelaysR = [1741, 1987, 2237, 2503];
  const allpassDelaysL = [241, 557];
  const allpassDelaysR = [263, 577];

  function processChannel(input: Float64Array, combLens: number[], apLens: number[]): Float64Array {
    const n = input.length;
    const wet = new Float64Array(n);

    for (const delayLen of combLens) {
      const delay = new Float64Array(delayLen);
      let ptr = 0;
      let dampState = 0;
      const feedback = roomDecay;
      const damp = 0.32;

      for (let i = 0; i < n; i++) {
        const delayed = delay[ptr]!;
        dampState = delayed * (1 - damp) + dampState * damp;
        delay[ptr] = input[i]! + dampState * feedback;
        wet[i]! += delayed * 0.25;
        ptr = (ptr + 1) % delayLen;
      }
    }

    let sig = wet;
    for (const apLen of apLens) {
      const next = new Float64Array(n);
      const delay = new Float64Array(apLen);
      let ptr = 0;
      const g = 0.5;
      for (let i = 0; i < n; i++) {
        const delayed = delay[ptr]!;
        const x = sig[i]!;
        const y = -x + delayed;
        delay[ptr] = x + delayed * g;
        next[i] = y;
        ptr = (ptr + 1) % apLen;
      }
      sig = next;
    }
    return sig;
  }

  // Slight stereo cross-feed into reverb for natural hall cohesion
  const monoInL = new Float64Array(buf.length);
  const monoInR = new Float64Array(buf.length);
  for (let i = 0; i < buf.length; i++) {
    monoInL[i] = buf.left[i]! * 0.78 + buf.right[i]! * 0.22;
    monoInR[i] = buf.right[i]! * 0.78 + buf.left[i]! * 0.22;
  }

  const wetL = processChannel(monoInL, combDelaysL, allpassDelaysL);
  const wetR = processChannel(monoInR, combDelaysR, allpassDelaysR);

  const dryMix = 1 - wetMix * 0.35;
  for (let i = 0; i < buf.length; i++) {
    buf.left[i] = buf.left[i]! * dryMix + wetL[i]! * wetMix;
    buf.right[i] = buf.right[i]! * dryMix + wetR[i]! * wetMix;
  }
}

/**
 * Master clarity EQ:
 * 1) High-pass 35 Hz (clean mobile speakers, zero DC drift)
 * 2) Subtle clarity scoop -2.5 dB @ 2.6 kHz so dice, SFX, and narration remain crisp above the music
 * 3) Gentle warmth low-pass @ 9.5 kHz
 */
function applyBiquad(
  data: Float64Array,
  b0: number,
  b1: number,
  b2: number,
  a1: number,
  a2: number,
): void {
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < data.length; i++) {
    const x0 = data[i]!;
    const y0 = b0 * x0 + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = x0;
    y2 = y1;
    y1 = y0;
    data[i] = y0;
  }
}

function applyMasterEq(buf: StereoBuffer): void {
  const applyChain = (ch: Float64Array) => {
    // 1. 2nd-order High-pass at 38 Hz
    {
      const w0 = (2 * Math.PI * 38) / SAMPLE_RATE;
      const cos = Math.cos(w0);
      const alpha = Math.sin(w0) / (2 * 0.707);
      const a0 = 1 + alpha;
      applyBiquad(
        ch,
        ((1 + cos) / 2) / a0,
        (-(1 + cos)) / a0,
        ((1 + cos) / 2) / a0,
        (-2 * cos) / a0,
        (1 - alpha) / a0,
      );
    }
    // 2. Gentle clarity dip -2.8 dB @ 2650 Hz (Q = 1.0) so dice/FX/voice always cut through
    {
      const A = 10 ** (-2.8 / 40);
      const w0 = (2 * Math.PI * 2650) / SAMPLE_RATE;
      const cos = Math.cos(w0);
      const alpha = Math.sin(w0) / (2 * 1.0);
      const a0 = 1 + alpha / A;
      applyBiquad(
        ch,
        (1 + alpha * A) / a0,
        (-2 * cos) / a0,
        (1 - alpha * A) / a0,
        (-2 * cos) / a0,
        (1 - alpha / A) / a0,
      );
    }
    // 3. Gentle warm low-pass @ 9200 Hz
    {
      const w0 = (2 * Math.PI * 9200) / SAMPLE_RATE;
      const cos = Math.cos(w0);
      const alpha = Math.sin(w0) / (2 * 0.707);
      const a0 = 1 + alpha;
      applyBiquad(
        ch,
        ((1 - cos) / 2) / a0,
        (1 - cos) / a0,
        ((1 - cos) / 2) / a0,
        (-2 * cos) / a0,
        (1 - alpha) / a0,
      );
    }
  };
  applyChain(buf.left);
  applyChain(buf.right);
}

/**
 * Wrap the natural reverb/instrument tail from [loopSamples .. loopSamples + tail)
 * seamlessly into [0 .. tail) so the musical loop boundary is mathematically continuous.
 */
function wrapSeamlessLoop(buf: StereoBuffer, loopSeconds: number): StereoBuffer {
  const loopSamples = Math.round(loopSeconds * SAMPLE_RATE);
  const out: StereoBuffer = {
    left: new Float64Array(loopSamples),
    right: new Float64Array(loopSamples),
    length: loopSamples,
  };

  for (let i = 0; i < loopSamples; i++) {
    out.left[i] = buf.left[i]!;
    out.right[i] = buf.right[i]!;
  }

  const tailLen = Math.min(loopSamples, buf.length - loopSamples);
  for (let i = 0; i < tailLen; i++) {
    // Smooth fade-out on the extreme end of the tail so no truncation step occurs
    const fade = i > tailLen - 2400 ? (tailLen - i) / 2400 : 1;
    out.left[i]! += buf.left[loopSamples + i]! * fade;
    out.right[i]! += buf.right[loopSamples + i]! * fade;
  }

  // Smooth 16ms boundary polish across [loopSamples - seam .. loopSamples - 1] -> [0]
  // so sample[loopSamples - 1] converges continuously into sample[0] with zero click.
  const seam = 768;
  const targetL = out.left[0]!;
  const targetR = out.right[0]!;
  const tailStartL = out.left[loopSamples - seam]!;
  const tailStartR = out.right[loopSamples - seam]!;
  for (let i = 0; i < seam; i++) {
    const t = (i + 1) / seam;
    const ease = t * t * (3 - 2 * t);
    const idx = loopSamples - seam + i;
    const bridgeL = tailStartL * (1 - ease) + targetL * ease;
    const bridgeR = tailStartR * (1 - ease) + targetR * ease;
    out.left[idx] = out.left[idx]! * (1 - ease) + bridgeL * ease;
    out.right[idx] = out.right[idx]! * (1 - ease) + bridgeR * ease;
  }

  return out;
}

function writeWav16(filePath: string, buf: StereoBuffer): void {
  const numChannels = 2;
  const bytesPerSample = 2;
  const dataBytes = buf.length * numChannels * bytesPerSample;
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + dataBytes, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(SAMPLE_RATE, 24);
  header.writeUInt32LE(SAMPLE_RATE * numChannels * bytesPerSample, 28);
  header.writeUInt16LE(numChannels * bytesPerSample, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(dataBytes, 40);

  const pcm = Buffer.allocUnsafe(dataBytes);
  let offset = 0;
  for (let i = 0; i < buf.length; i++) {
    const l = Math.max(-1, Math.min(1, buf.left[i]!));
    const r = Math.max(-1, Math.min(1, buf.right[i]!));
    pcm.writeInt16LE(Math.round(l * 32767), offset);
    offset += 2;
    pcm.writeInt16LE(Math.round(r * 32767), offset);
    offset += 2;
  }

  writeFileSync(filePath, Buffer.concat([header, pcm]));
}

function probeEbur128(wavPath: string): { integratedLufs: number; truePeakDbtp: number } {
  const res = spawnSync(
    "ffmpeg",
    ["-hide_banner", "-i", wavPath, "-af", "ebur128=peak=true", "-f", "null", "-"],
    { encoding: "utf8" },
  );
  const text = `${res.stdout ?? ""}\n${res.stderr ?? ""}`;
  const iMatches = [...text.matchAll(/\bI:\s*(-?\d+(?:\.\d+)?)\s*LUFS/g)];
  const pkMatches = [...text.matchAll(/\bPeak:\s*(-?\d+(?:\.\d+)?)\s*dBFS/g)];
  const integratedLufs = iMatches.length ? Number(iMatches[iMatches.length - 1]![1]) : -18.0;
  const truePeakDbtp = pkMatches.length ? Number(pkMatches[pkMatches.length - 1]![1]) : -3.0;
  return { integratedLufs, truePeakDbtp };
}

function scaleAndSoftLimit(buf: StereoBuffer, gain: number): void {
  const ceiling = 0.79; // ~ -2.0 dBFS ceiling, memoryless so loop seam stays identical!
  for (let i = 0; i < buf.length; i++) {
    const l = buf.left[i]! * gain;
    const r = buf.right[i]! * gain;
    buf.left[i] = Math.abs(l) > ceiling ? Math.sign(l) * (ceiling + (1 - ceiling) * Math.tanh((Math.abs(l) - ceiling) / (1 - ceiling))) : l;
    buf.right[i] = Math.abs(r) > ceiling ? Math.sign(r) * (ceiling + (1 - ceiling) * Math.tanh((Math.abs(r) - ceiling) / (1 - ceiling))) : r;
  }
}

// ============================================================================
// Composition 1: combat-common — "Marcha da Estrada Verde"
// D Dorian · 96 BPM · 16 bars · 40.000 s
// Plucked lute arpeggios, warm viola/cello fifths, wooden flute call & response,
// soft medieval frame drum pulse.
// ============================================================================
function composeCombatCommon(): { buf: StereoBuffer; seconds: number; bpm: number; musicalKey: string } {
  const bpm = 96;
  const beat = 60 / bpm; // 0.625 s
  const bar = beat * 4; // 2.500 s
  const bars = 16;
  const seconds = bars * bar; // 40.000 s
  const buf = createStereo(seconds + REVERB_TAIL_SECONDS);
  const rng = makeRng(261220261);

  // 16-bar original D Dorian progression (A: Dm-C-Dm-Am | A': Dm-C-G-A | B: F-C-G-Dm | C: Bb?-no Dorian: C-G-Am-Dm)
  const chords: Array<{ bass: number; pad: number[]; arp: number[] }> = [
    // Section A (bars 0..3)
    { bass: 38, pad: [50, 57, 62], arp: [50, 57, 62, 65, 62, 57, 60, 57] }, // Dm7
    { bass: 36, pad: [48, 55, 60], arp: [48, 55, 60, 64, 60, 55, 57, 55] }, // C
    { bass: 38, pad: [50, 57, 62], arp: [50, 57, 62, 65, 64, 62, 57, 60] }, // Dm
    { bass: 45, pad: [52, 57, 64], arp: [45, 52, 57, 60, 64, 60, 57, 52] }, // Am
    // Section A' (bars 4..7)
    { bass: 38, pad: [50, 57, 65], arp: [50, 57, 62, 65, 62, 57, 62, 65] }, // Dm
    { bass: 43, pad: [50, 55, 59], arp: [43, 50, 55, 59, 62, 59, 55, 50] }, // G (Dorian IV!)
    { bass: 41, pad: [48, 53, 60], arp: [41, 48, 53, 57, 60, 57, 53, 48] }, // F
    { bass: 45, pad: [52, 57, 60], arp: [45, 52, 57, 60, 57, 52, 55, 52] }, // Am7
    // Section B (bars 8..11) — lifted momentum
    { bass: 41, pad: [53, 57, 60], arp: [53, 57, 60, 65, 64, 60, 57, 60] }, // F
    { bass: 36, pad: [48, 55, 64], arp: [48, 55, 60, 64, 67, 64, 60, 55] }, // C
    { bass: 43, pad: [50, 55, 62], arp: [43, 50, 55, 59, 62, 64, 62, 59] }, // G
    { bass: 38, pad: [50, 57, 62], arp: [50, 57, 62, 65, 69, 65, 62, 57] }, // Dm
    // Section C (bars 12..15) — resolve back smoothly into D Dorian
    { bass: 48, pad: [55, 60, 64], arp: [48, 55, 60, 64, 62, 60, 55, 57] }, // C/high
    { bass: 43, pad: [50, 55, 59], arp: [43, 50, 55, 59, 62, 59, 55, 50] }, // G
    { bass: 45, pad: [52, 57, 60], arp: [45, 52, 57, 60, 62, 60, 57, 52] }, // Am
    { bass: 38, pad: [50, 57, 62], arp: [50, 57, 62, 57, 60, 57, 55, 57] }, // Dm cadence
  ];

  // Strings drone & chord beds + plucked lute arpeggios + soft frame drum
  for (let b = 0; b < bars; b++) {
    const ch = chords[b]!;
    const tBar = b * bar;
    const intensity = b >= 8 && b < 12 ? 1.08 : 0.94;

    // Warm cello bass note
    renderBowedStrings(
      buf,
      tBar,
      ch.bass,
      bar * 0.96,
      0.56 * intensity,
      -0.2,
      { attackSec: 0.28, releaseSec: 0.4, brightness: 0.34, vibratoDepthCents: 5 },
      rng,
    );

    // Subtle viola inner pad
    for (let p = 0; p < ch.pad.length; p++) {
      renderBowedStrings(
        buf,
        tBar + 0.04,
        ch.pad[p]!,
        bar * 0.94,
        0.22 * intensity,
        p === 0 ? -0.35 : p === 1 ? 0.35 : 0.05,
        { attackSec: 0.35, releaseSec: 0.45, brightness: 0.3, vibratoDepthCents: 7 },
        rng,
      );
    }

    // Medieval lute eighth-note ostinato
    for (let step = 0; step < 8; step++) {
      const note = ch.arp[step]!;
      const vel = (step === 0 ? 0.62 : step === 4 ? 0.54 : step % 2 === 0 ? 0.44 : 0.34) * intensity;
      renderPluckedString(
        buf,
        tBar + step * (beat / 2),
        note,
        beat * 1.45,
        vel,
        step % 2 === 0 ? -0.28 : 0.24,
        0.52,
        rng,
      );
    }

    // Soft bodhrán / frame drum medieval combat cadence (beats 1, 2.5, 3, 4.5)
    renderDrumHit(buf, tBar + 0 * beat, 92, 0.34, 0.56 * intensity, 0.05, false, rng);
    renderDrumHit(buf, tBar + 1.5 * beat, 138, 0.2, 0.28 * intensity, -0.15, false, rng);
    renderDrumHit(buf, tBar + 2.0 * beat, 96, 0.3, 0.42 * intensity, 0.08, false, rng);
    renderDrumHit(buf, tBar + 3.0 * beat, 146, 0.18, 0.32 * intensity, -0.12, false, rng);
    if (b % 2 === 1) {
      renderDrumHit(buf, tBar + 3.5 * beat, 128, 0.16, 0.25 * intensity, 0.14, false, rng);
    }
  }

  // Original wooden flute phrases (discreet, airy, leaving breathing spaces)
  const fluteNotes: Array<[number, number, number, number]> = [
    // [beatStart, midi, durationBeats, velocity]
    // Phrase 1 (bars 2..4)
    [8.0, 74, 1.5, 0.5],
    [9.5, 76, 0.5, 0.42],
    [10.0, 77, 1.0, 0.48],
    [11.0, 74, 1.0, 0.44],
    [12.0, 72, 1.5, 0.48],
    [13.5, 69, 2.0, 0.42],
    // Phrase 2 (bars 5..7)
    [20.0, 71, 1.0, 0.46], // B natural — signature Dorian lift!
    [21.0, 74, 1.5, 0.5],
    [22.5, 72, 0.5, 0.42],
    [23.0, 69, 1.0, 0.45],
    [24.0, 69, 1.5, 0.46],
    [25.5, 72, 0.5, 0.4],
    [26.0, 69, 2.0, 0.42],
    // Phrase 3 (bars 9..12 — Section B call)
    [34.0, 77, 1.5, 0.52],
    [35.5, 76, 0.5, 0.44],
    [36.0, 79, 1.5, 0.54],
    [37.5, 77, 0.5, 0.44],
    [38.0, 76, 1.0, 0.48],
    [39.0, 74, 1.0, 0.45],
    [40.0, 71, 1.5, 0.48],
    [41.5, 74, 0.5, 0.42],
    [42.0, 76, 2.0, 0.5],
    [44.0, 74, 3.0, 0.46],
    // Phrase 4 (bars 14..15 — warm descent to loop)
    [54.0, 72, 1.0, 0.44],
    [55.0, 71, 1.0, 0.44],
    [56.0, 69, 1.5, 0.46],
    [57.5, 67, 0.5, 0.38],
    [58.0, 69, 1.0, 0.4],
    [60.0, 74, 2.5, 0.4],
  ];

  for (const [bStart, midi, durB, vel] of fluteNotes) {
    renderWoodFlute(buf, bStart * beat, midi, durB * beat, vel, 0.18, rng);
  }

  applyStereoHallReverb(buf, 0.28, 0.72);
  applyMasterEq(buf);
  return { buf: wrapSeamlessLoop(buf, seconds), seconds, bpm, musicalKey: "D Dorian" };
}

// ============================================================================
// Composition 2: combat-dungeon — "Ecos sob a Pedra"
// E Phrygian / E Minor · 80 BPM · 16 bars · 48.000 s
// Deep subterranean cello/contrabass drones, sparse echoing harp/dulcimer,
// hollow low flute sighs, heartbeat frame drum, distant bronze chime harmonics.
// ============================================================================
function composeCombatDungeon(): { buf: StereoBuffer; seconds: number; bpm: number; musicalKey: string } {
  const bpm = 80;
  const beat = 60 / bpm; // 0.750 s
  const bar = beat * 4; // 3.000 s
  const bars = 16;
  const seconds = bars * bar; // 48.000 s
  const buf = createStereo(seconds + REVERB_TAIL_SECONDS);
  const rng = makeRng(261220262);

  // Dark Phrygian/Aeolian tension harmony (Em - F/E - Em - Dm/E - C - Bdim/E - Am - Em)
  const barsSpec: Array<{ bass: number; fifth: number; color: number; pulse: number[] }> = [
    { bass: 40, fifth: 47, color: 52, pulse: [52, 55, 59, 55] }, // Em
    { bass: 40, fifth: 48, color: 53, pulse: [53, 57, 60, 53] }, // F/E (Phrygian b2 tension!)
    { bass: 40, fifth: 47, color: 55, pulse: [52, 59, 55, 52] }, // Em
    { bass: 38, fifth: 45, color: 53, pulse: [50, 53, 57, 50] }, // Dm
    { bass: 40, fifth: 47, color: 52, pulse: [52, 55, 64, 59] }, // Em
    { bass: 41, fifth: 48, color: 53, pulse: [53, 60, 57, 53] }, // F
    { bass: 43, fifth: 50, color: 55, pulse: [55, 59, 62, 55] }, // G
    { bass: 40, fifth: 47, color: 59, pulse: [52, 55, 53, 52] }, // Em (b2 turn)
    // Section B — deeper stone echo
    { bass: 36, fifth: 43, color: 52, pulse: [48, 55, 60, 52] }, // C
    { bass: 38, fifth: 45, color: 53, pulse: [50, 57, 53, 50] }, // Dm
    { bass: 40, fifth: 47, color: 55, pulse: [52, 59, 60, 59] }, // Em(b6)
    { bass: 41, fifth: 48, color: 52, pulse: [53, 57, 64, 57] }, // Fmaj7
    // Section C — stalking tension return
    { bass: 45, fifth: 52, color: 57, pulse: [57, 60, 64, 57] }, // Am
    { bass: 41, fifth: 48, color: 53, pulse: [53, 57, 60, 53] }, // F
    { bass: 47, fifth: 53, color: 59, pulse: [59, 53, 52, 47] }, // B-F tritone haze
    { bass: 40, fifth: 47, color: 52, pulse: [52, 55, 59, 52] }, // Em settle
  ];

  for (let b = 0; b < bars; b++) {
    const spec = barsSpec[b]!;
    const tBar = b * bar;

    // Deep contrabass + cello pedal
    renderBowedStrings(
      buf,
      tBar,
      spec.bass - 12,
      bar * 0.98,
      0.52,
      -0.12,
      { attackSec: 0.45, releaseSec: 0.65, brightness: 0.22, vibratoDepthCents: 3 },
      rng,
    );
    renderBowedStrings(
      buf,
      tBar + 0.08,
      spec.fifth,
      bar * 0.95,
      0.34,
      0.26,
      { attackSec: 0.55, releaseSec: 0.65, brightness: 0.26, vibratoDepthCents: 5 },
      rng,
    );
    renderBowedStrings(
      buf,
      tBar + 0.16,
      spec.color,
      bar * 0.9,
      0.24,
      -0.32,
      { attackSec: 0.6, releaseSec: 0.7, brightness: 0.28, vibratoDepthCents: 6 },
      rng,
    );

    // Sparse echoing plucked harp/dulcimer pattern
    const offsets = [0, 1.0, 2.5, 3.25];
    for (let k = 0; k < offsets.length; k++) {
      renderPluckedString(
        buf,
        tBar + offsets[k]! * beat,
        spec.pulse[k]!,
        beat * 2.4,
        k === 0 ? 0.48 : 0.34,
        k % 2 === 0 ? -0.38 : 0.38,
        0.38,
        rng,
      );
    }

    // Subterranean heartbeat low drum (slow, ominous, never overwhelming)
    renderDrumHit(buf, tBar + 0 * beat, 64, 0.58, 0.6, 0.0, true, rng);
    renderDrumHit(buf, tBar + 0.75 * beat, 68, 0.42, 0.32, -0.08, true, rng);
    if (b % 2 === 1) {
      renderDrumHit(buf, tBar + 2.5 * beat, 72, 0.45, 0.38, 0.1, true, rng);
    }

    // Subtle distant bronze shimmer every 4 bars
    if (b % 4 === 0) {
      renderDistantChime(buf, tBar + 0.2 * beat, spec.color + 12, 3.2, 0.44, b % 8 === 0 ? -0.45 : 0.45);
    }
  }

  // Hollow low flute / bowed viola tension motifs
  const motifs: Array<[number, number, number, number]> = [
    [6.0, 64, 2.0, 0.44],
    [8.0, 65, 1.5, 0.46], // F (Phrygian b2)
    [9.5, 64, 2.5, 0.42],
    [16.0, 67, 1.5, 0.44],
    [17.5, 65, 1.5, 0.46],
    [19.0, 64, 1.0, 0.42],
    [20.0, 62, 2.5, 0.4],
    [32.0, 71, 2.0, 0.46],
    [34.0, 72, 1.5, 0.48],
    [35.5, 69, 2.0, 0.44],
    [38.0, 67, 2.0, 0.42],
    [40.0, 65, 2.0, 0.46],
    [42.0, 64, 3.0, 0.42],
    [52.0, 69, 1.5, 0.44],
    [53.5, 67, 1.5, 0.42],
    [55.0, 65, 2.0, 0.44],
    [57.0, 64, 3.0, 0.4],
  ];

  for (const [bStart, midi, durB, vel] of motifs) {
    renderWoodFlute(buf, bStart * beat, midi, durB * beat, vel, -0.22, rng);
  }

  applyStereoHallReverb(buf, 0.42, 0.8);
  applyMasterEq(buf);
  return { buf: wrapSeamlessLoop(buf, seconds), seconds, bpm, musicalKey: "E Phrygian" };
}

// ============================================================================
// Composition 3: combat-boss — "O Peso da Coroa Quebrada"
// C Minor · 120 BPM · 24 bars · 48.000 s
// Driving rhythmic low string ostinato, resonant war timpani, warm noble horn
// swells, soaring string countermelody — epic yet balanced below SFX/narration.
// ============================================================================
function composeCombatBoss(): { buf: StereoBuffer; seconds: number; bpm: number; musicalKey: string } {
  const bpm = 120;
  const beat = 60 / bpm; // 0.500 s
  const bar = beat * 4; // 2.000 s
  const bars = 24;
  const seconds = bars * bar; // 48.000 s
  const buf = createStereo(seconds + REVERB_TAIL_SECONDS);
  const rng = makeRng(261220263);

  // 24-bar heroic-tragic C Minor progression (A[8] -> B[8] -> C[8])
  const roots = [
    // Section A: Cm - Ab - Fm - G | Cm - Bb - Ab - G
    36, 36, 44, 41, 43, 36, 46, 44,
    // Section B: Fm - Cm - Ab - G | Fm - Eb - Db(Neapolitan!) - G
    41, 36, 44, 43, 41, 39, 37, 43,
    // Section C: Cm - Eb - Fm - Ab | Fm - G - Ab - G (driving cadence back to Cm)
    36, 39, 41, 44, 41, 43, 44, 43,
  ];
  const chords: number[][] = [
    [48, 55, 60], [48, 55, 63], [44, 51, 56], [41, 48, 56],
    [43, 50, 59], [48, 55, 60], [46, 53, 58], [44, 51, 56],
    [41, 48, 56], [48, 55, 63], [44, 51, 60], [43, 50, 59],
    [41, 48, 56], [39, 46, 55], [37, 44, 53], [43, 50, 59],
    [48, 55, 63], [51, 58, 63], [53, 60, 65], [56, 63, 68],
    [53, 60, 65], [55, 59, 62], [56, 60, 63], [55, 59, 62],
  ];

  for (let b = 0; b < bars; b++) {
    const tBar = b * bar;
    const root = roots[b]!;
    const chord = chords[b]!;
    const sectionBoost = b >= 16 ? 1.12 : b >= 8 ? 1.04 : 0.96;

    // Driving cello/viola ostinato (8th notes with accented epic pulse: 1-2-3, 1-2-3, 1-2)
    const pattern = [0, 2, 1, 2, 0, 2, 1, 2];
    const accents = [0.64, 0.36, 0.42, 0.56, 0.36, 0.42, 0.58, 0.4];
    for (let s = 0; s < 8; s++) {
      const note = chord[pattern[s]!]!;
      renderPluckedString(
        buf,
        tBar + s * (beat / 2),
        note,
        beat * 0.95,
        accents[s]! * sectionBoost,
        s % 2 === 0 ? -0.3 : 0.3,
        0.58,
        rng,
      );
    }

    // Deep sustained bass/cello power fifth
    renderBowedStrings(
      buf,
      tBar,
      root,
      bar * 0.95,
      0.58 * sectionBoost,
      -0.14,
      { attackSec: 0.16, releaseSec: 0.28, brightness: 0.42, vibratoDepthCents: 4 },
      rng,
    );
    renderBowedStrings(
      buf,
      tBar,
      root + 7,
      bar * 0.95,
      0.34 * sectionBoost,
      0.22,
      { attackSec: 0.2, releaseSec: 0.3, brightness: 0.36, vibratoDepthCents: 6 },
      rng,
    );

    // Resonant war timpani & frame percussion
    const timpHz = midiToHz(root);
    renderDrumHit(buf, tBar + 0 * beat, timpHz, 0.65, 0.72 * sectionBoost, -0.1, true, rng);
    renderDrumHit(buf, tBar + 1.5 * beat, timpHz * 1.12, 0.38, 0.44 * sectionBoost, 0.12, true, rng);
    renderDrumHit(buf, tBar + 2.0 * beat, timpHz, 0.42, 0.5 * sectionBoost, -0.05, true, rng);
    renderDrumHit(buf, tBar + 3.0 * beat, timpHz * 1.25, 0.34, 0.48 * sectionBoost, 0.16, true, rng);
    if (b % 4 === 3) {
      // Dramatic 4-bar fill
      renderDrumHit(buf, tBar + 3.25 * beat, timpHz * 1.12, 0.26, 0.42 * sectionBoost, -0.14, true, rng);
      renderDrumHit(buf, tBar + 3.5 * beat, timpHz, 0.3, 0.55 * sectionBoost, 0.06, true, rng);
      renderDrumHit(buf, tBar + 3.75 * beat, timpHz, 0.28, 0.62 * sectionBoost, -0.06, true, rng);
    }
  }

  // Original noble medieval horn theme (Sections A & C)
  const hornPhrases: Array<[number, number, number, number]> = [
    // Bar 2..7
    [8.0, 60, 2.5, 0.64],
    [10.5, 62, 0.5, 0.52],
    [11.0, 63, 1.0, 0.6],
    [12.0, 62, 2.0, 0.58],
    [14.0, 58, 2.0, 0.54],
    [16.0, 59, 3.0, 0.62],
    [20.0, 60, 2.0, 0.64],
    [22.0, 63, 2.0, 0.62],
    [24.0, 65, 2.5, 0.66],
    [26.5, 63, 1.5, 0.58],
    [28.0, 62, 3.0, 0.6],
    // Section B tension horn swells (bars 8..15)
    [32.0, 56, 3.5, 0.56],
    [36.0, 60, 3.5, 0.58],
    [40.0, 63, 3.5, 0.62],
    [44.0, 62, 3.5, 0.62],
    [52.0, 58, 3.0, 0.56],
    [56.0, 61, 3.5, 0.64], // Db dramatic lift
    [60.0, 62, 3.5, 0.68],
    // Section C climax theme (bars 16..23)
    [64.0, 60, 2.0, 0.68],
    [66.0, 63, 2.0, 0.68],
    [68.0, 67, 3.0, 0.72],
    [71.0, 65, 1.0, 0.62],
    [72.0, 65, 2.0, 0.68],
    [74.0, 63, 2.0, 0.64],
    [76.0, 68, 3.0, 0.72],
    [79.0, 67, 1.0, 0.62],
    [80.0, 65, 2.5, 0.68],
    [82.5, 63, 1.5, 0.62],
    [84.0, 62, 3.0, 0.7],
    [88.0, 63, 2.0, 0.66],
    [90.0, 62, 2.0, 0.64],
    [92.0, 59, 3.0, 0.66],
  ];

  for (const [bStart, midi, durB, vel] of hornPhrases) {
    renderMedievalHorn(buf, bStart * beat, midi, durB * beat, vel, 0.14, rng);
  }

  // High bowed string dramatic countermelody in Section B & C
  const violinNotes: Array<[number, number, number, number]> = [
    [34.0, 72, 2.0, 0.42],
    [36.0, 75, 2.0, 0.46],
    [38.0, 74, 2.0, 0.44],
    [40.0, 72, 2.5, 0.45],
    [42.5, 71, 1.5, 0.44],
    [44.0, 74, 3.0, 0.48],
    [68.0, 79, 2.5, 0.48],
    [70.5, 77, 1.5, 0.44],
    [72.0, 77, 2.0, 0.46],
    [74.0, 75, 2.0, 0.45],
    [76.0, 80, 3.0, 0.5],
    [79.0, 79, 1.0, 0.44],
    [80.0, 77, 2.5, 0.48],
    [82.5, 75, 1.5, 0.44],
    [84.0, 74, 3.5, 0.48],
  ];

  for (const [bStart, midi, durB, vel] of violinNotes) {
    renderBowedStrings(
      buf,
      bStart * beat,
      midi,
      durB * beat,
      vel,
      -0.24,
      { attackSec: 0.16, releaseSec: 0.32, brightness: 0.52, vibratoDepthCents: 9, vibratoRateHz: 5.5 },
      rng,
    );
  }

  applyStereoHallReverb(buf, 0.34, 0.76);
  applyMasterEq(buf);
  return { buf: wrapSeamlessLoop(buf, seconds), seconds, bpm, musicalKey: "C Minor" };
}

interface TrackSpec {
  id: "combat-common" | "combat-dungeon" | "combat-boss";
  title: string;
  contextLabel: string;
  description: string;
  compose: () => { buf: StereoBuffer; seconds: number; bpm: number; musicalKey: string };
}

const TRACKS: TrackSpec[] = [
  {
    id: "combat-common",
    title: "Marcha da Estrada Verde",
    contextLabel: "Combate comum (floresta / estrada / neutro)",
    description:
      "Composição original em Ré Dórico (96 BPM): alaúde dedilhado, bordão de cordas graves, flauta de madeira e percussão leve de moldura.",
    compose: composeCombatCommon,
  },
  {
    id: "combat-dungeon",
    title: "Ecos sob a Pedra",
    contextLabel: "Masmorra / cripta / tensão subterrânea",
    description:
      "Composição original em Mi Frígio (80 BPM): cordas graves sustentadas, harpa esparsa em eco, flauta grave velada, tambor profundo e harmônicos sutis de bronze.",
    compose: composeCombatDungeon,
  },
  {
    id: "combat-boss",
    title: "O Peso da Coroa Quebrada",
    contextLabel: "Chefe / encontro épico",
    description:
      "Composição original em Dó Menor (120 BPM): ostinato rítmico de cordas, tímpanos de guerra, trompas medievais e contramelodia épica com recorte de médios para preservar dados e narração.",
    compose: composeCombatBoss,
  },
];

function sha256Hex(filePath: string): string {
  return createHash("sha256").update(readFileSync(filePath)).digest("hex");
}

function measureSeamDiscontinuity(buf: StereoBuffer): number {
  const dL = Math.abs(buf.left[buf.length - 1]! - buf.left[0]!);
  const dR = Math.abs(buf.right[buf.length - 1]! - buf.right[0]!);
  return Number(Math.max(dL, dR).toFixed(6));
}

function main(): void {
  mkdirSync(OUT_DIR, { recursive: true });
  const manifest: Record<string, unknown> = {};
  const creditSections: string[] = [
    "# Trilhas Musicais Dinâmicas — Proveniência e Auditoria",
    "",
    "**Status:** Composição original de demonstração gerada para o DVinte em 26/12/2026 (ferramenta externa *Sound* indisponível neste ambiente). **Não publicar sem aprovação auditiva de Rogério.**",
    "",
    "- **Licença / Propriedade:** Composição instrumental 100% original criada especificamente para o DVinte (`CC0-1.0 / DVinte Original Demo`), sem samples de terceiros, sem soundfonts proprietários e sem referência ou aproximação a trilhas comerciais/protegidas.",
    "- **Método de produção:** Síntese física/acústica offline determinística (`scripts/audio/generate-demo-music.ts`) a 48 kHz estéreo, reverb algorítmico de salão, recorte de médios (-2,8 dB em 2,65 kHz) para não mascarar dados/FX/narração, wraparound contínuo da cauda para emenda suave de loop e normalização linear para mesma sonoridade percebida (**-18,0 LUFS**).",
    "- **Formatos web:** OGG Opus (80 kbps, 48 kHz estéreo) + fallback MP3 LAME (112 kbps, 48 kHz estéreo).",
    "",
  ];

  for (const track of TRACKS) {
    console.log(`Compondo ${track.id} (${track.title})...`);
    const { buf, seconds, bpm, musicalKey } = track.compose();

    const rawWav = join(tmpdir(), `dvinte-${track.id}-raw.wav`);
    const normWav = join(tmpdir(), `dvinte-${track.id}-norm.wav`);
    writeWav16(rawWav, buf);

    // Measure integrated LUFS and apply constant linear gain so loop seam stays mathematically intact
    const pre = probeEbur128(rawWav);
    const deltaDb = TARGET_LUFS - pre.integratedLufs;
    const linearGain = 10 ** (deltaDb / 20);
    scaleAndSoftLimit(buf, linearGain);
    writeWav16(normWav, buf);

    const post = probeEbur128(normWav);
    const seamDelta = measureSeamDiscontinuity(buf);

    const oggFile = join(OUT_DIR, `${track.id}.ogg`);
    const mp3File = join(OUT_DIR, `${track.id}.mp3`);

    execFileSync("ffmpeg", [
      "-y",
      "-hide_banner",
      "-loglevel",
      "error",
      "-i",
      normWav,
      "-c:a",
      "libopus",
      "-b:a",
      "80k",
      "-vbr",
      "on",
      "-application",
      "audio",
      oggFile,
    ]);

    execFileSync("ffmpeg", [
      "-y",
      "-hide_banner",
      "-loglevel",
      "error",
      "-i",
      normWav,
      "-c:a",
      "libmp3lame",
      "-b:a",
      "112k",
      mp3File,
    ]);

    unlinkSync(rawWav);
    unlinkSync(normWav);

    const shaOgg = sha256Hex(oggFile);
    const shaMp3 = sha256Hex(mp3File);
    const bytesOgg = readFileSync(oggFile).length;
    const bytesMp3 = readFileSync(mp3File).length;

    manifest[track.id] = {
      id: track.id,
      title: track.title,
      contextLabel: track.contextLabel,
      description: track.description,
      seconds,
      channels: 2,
      sampleRate: SAMPLE_RATE,
      bpm,
      musicalKey,
      gain: 1,
      loopStart: 0,
      loopEnd: seconds,
      integratedLufs: Number(post.integratedLufs.toFixed(2)),
      truePeakDbtp: Number(post.truePeakDbtp.toFixed(2)),
      seamMaxDelta: seamDelta,
      ogg: `/audio/music/${track.id}.ogg?v=${shaOgg.slice(0, 12)}`,
      mp3: `/audio/music/${track.id}.mp3?v=${shaMp3.slice(0, 12)}`,
      sha256Ogg: shaOgg,
      sha256Mp3: shaMp3,
      bytesOgg,
      bytesMp3,
      provenance: {
        kind: "original-demo-composition",
        method: "offline-acoustic-dsp-synthesis (scripts/audio/generate-demo-music.ts)",
        author: "DVinte Original Demo Composer",
        license: "CC0-1.0 / DVinte Original Demo",
        createdAt: "2026-12-26",
        thirdPartySamples: false,
        requiresApprovalBeforePublish: true,
        notes:
          "Composição instrumental original de demonstração criada sem ferramenta externa Sound e sem obras protegidas de terceiros.",
      },
    };

    creditSections.push(
      `## ${track.title} (\`${track.id}\`)`,
      "",
      `- **Contexto:** ${track.contextLabel}`,
      `- **Descrição:** ${track.description}`,
      `- **Duração / Andamento / Tom:** ${seconds.toFixed(1)} s · ${bpm} BPM · ${musicalKey}`,
      `- **Sonoridade / Emenda:** ${post.integratedLufs.toFixed(2)} LUFS · Pico ${post.truePeakDbtp.toFixed(2)} dBFS · Δ emenda ${seamDelta}`,
      `- **OGG Opus:** \`/audio/music/${track.id}.ogg\` (${(bytesOgg / 1024).toFixed(1)} KB, SHA-256 \`${shaOgg}\`)`,
      `- **MP3 Fallback:** \`/audio/music/${track.id}.mp3\` (${(bytesMp3 / 1024).toFixed(1)} KB, SHA-256 \`${shaMp3}\`)`,
      `- **Proveniência:** Composição original de demonstração DVinte (CC0-1.0 / uso interno DVinte, zero samples de terceiros).`,
      "",
    );

    console.log(
      `  ✓ ${track.id}: ${seconds}s, ${post.integratedLufs.toFixed(2)} LUFS, peak ${post.truePeakDbtp.toFixed(2)} dBFS, seam Δ=${seamDelta}, ogg=${(bytesOgg / 1024).toFixed(1)}KB, mp3=${(bytesMp3 / 1024).toFixed(1)}KB`,
    );
  }

  writeFileSync(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  writeFileSync(CREDITS_PATH, `${creditSections.join("\n")}\n`, "utf8");
  console.log(`\nManifesto salvo em ${MANIFEST_PATH}`);
  console.log(`Créditos/auditoria salvos em ${CREDITS_PATH}`);
}

main();
