import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import {
  getMusicTrack,
  isMusicSessionPresetId,
  isMusicTrackId,
  MUSIC_CATALOG,
  MUSIC_TRACK_IDS,
  resolveSafeMusicSessionPreset,
} from "./music-catalog";

function decodeRenderedPcm(filePath: string): Float32Array {
  const raw = execFileSync(
    "ffmpeg",
    [
      "-v",
      "error",
      "-i",
      filePath,
      "-ac",
      "2",
      "-ar",
      "48000",
      "-f",
      "f32le",
      "pipe:1",
    ],
    { maxBuffer: 64 * 1024 * 1024 },
  );
  return new Float32Array(
    raw.buffer,
    raw.byteOffset,
    Math.floor(raw.byteLength / 4),
  );
}

describe("music-catalog & rendered soundtrack audit", () => {
  test("all 3 original tracks exist with verified SHA-256 hashes, provenance, loudness parity and credits", () => {
    expect(MUSIC_CATALOG.map((t) => t.id)).toEqual([...MUSIC_TRACK_IDS]);
    const credits = readFileSync("docs/audio/MUSIC-CREDITS.md", "utf8");

    const lufsValues: number[] = [];

    for (const track of MUSIC_CATALOG) {
      expect(track.seconds).toBeGreaterThanOrEqual(30);
      expect(track.seconds).toBeLessThanOrEqual(90);
      expect(track.loopStart).toBe(0);
      expect(track.loopEnd).toBe(track.seconds);
      expect(track.channels).toBe(2);
      expect(track.sampleRate).toBe(48_000);
      expect(track.gain).toBe(1);
      expect(track.seamMaxDelta).toBeLessThan(0.01);

      // Provenance must explicitly identify original demo composition with zero third-party samples
      expect(track.provenance.kind).toBe("original-demo-composition");
      expect(track.provenance.thirdPartySamples).toBe(false);
      expect(track.provenance.requiresApprovalBeforePublish).toBe(true);
      expect(track.provenance.license).toContain("CC0-1.0");

      lufsValues.push(track.integratedLufs);
      expect(track.integratedLufs).toBeGreaterThanOrEqual(-19);
      expect(track.integratedLufs).toBeLessThanOrEqual(-17);
      expect(track.truePeakDbtp).toBeLessThanOrEqual(-2.0);

      for (const fmt of [
        { url: track.ogg, sha: track.sha256Ogg, bytes: track.bytesOgg, ext: ".ogg" },
        { url: track.mp3, sha: track.sha256Mp3, bytes: track.bytesMp3, ext: ".mp3" },
      ]) {
        const [relPath, hashPrefix] = fmt.url.split("?v=");
        expect(relPath?.startsWith("/audio/music/")).toBe(true);
        expect(relPath?.endsWith(fmt.ext)).toBe(true);
        const data = readFileSync(`public${relPath}`);
        expect(data.length).toBe(fmt.bytes);
        expect(data.length).toBeGreaterThan(100_000);
        // Compact web assets (< 1.5 MB each for mobile budget)
        expect(data.length).toBeLessThan(1_500_000);
        const actualSha = createHash("sha256").update(data).digest("hex");
        expect(actualSha).toBe(fmt.sha);
        expect(actualSha.slice(0, 12)).toBe(hashPrefix);
        expect(credits).toContain(actualSha);
      }

      expect(credits).toContain(track.title);
      expect(credits).toContain(track.id);
    }

    // Perceived loudness parity across all 3 tracks (<= 0.5 LU spread)
    const spread = Math.max(...lufsValues) - Math.min(...lufsValues);
    expect(spread).toBeLessThanOrEqual(0.5);
  });

  test("allowlist guards accept only known tracks/presets and default safely", () => {
    expect(isMusicTrackId("combat-common")).toBe(true);
    expect(isMusicTrackId("combat-dungeon")).toBe(true);
    expect(isMusicTrackId("combat-boss")).toBe(true);
    expect(isMusicTrackId("unknown-track")).toBe(false);
    expect(isMusicTrackId("auto")).toBe(false);

    expect(isMusicSessionPresetId("auto")).toBe(true);
    expect(isMusicSessionPresetId("silence")).toBe(true);
    expect(isMusicSessionPresetId("combat-boss")).toBe(true);
    expect(isMusicSessionPresetId("secret-boss-id")).toBe(false);

    expect(resolveSafeMusicSessionPreset(undefined)).toBe("auto");
    expect(resolveSafeMusicSessionPreset("invalid")).toBe("auto");
    expect(resolveSafeMusicSessionPreset("combat-dungeon")).toBe("combat-dungeon");
    expect(() => getMusicTrack("nope" as never)).toThrow();
  });

  test("rendered audio loop seams and 1.5s crossfade remain click-free and within headroom", () => {
    const common = decodeRenderedPcm("public/audio/music/combat-common.ogg");
    const boss = decodeRenderedPcm("public/audio/music/combat-boss.ogg");

    // Verify rendered loop seam continuity at the musical loop period (40.0s @ 48kHz stereo)
    const commonLoopFrames = 40 * 48_000;
    const endFrame = Math.min(commonLoopFrames - 1, Math.floor(common.length / 2) - 1);
    const seamJumpL = Math.abs(common[endFrame * 2]! - common[0]!);
    const seamJumpR = Math.abs(common[endFrame * 2 + 1]! - common[1]!);
    // Opus frame boundary tolerance: no click spike (< 0.08 full-scale)
    expect(Math.max(seamJumpL, seamJumpR)).toBeLessThan(0.08);

    // Verify energy exists near both ends of the loop (no abrupt silence gap at seam)
    const windowFrames = 4800; // 100ms
    let rmsStart = 0;
    let rmsEnd = 0;
    for (let i = 0; i < windowFrames; i++) {
      const sL = common[i * 2]!;
      const eL = common[(endFrame - windowFrames + i) * 2]!;
      rmsStart += sL * sL;
      rmsEnd += eL * eL;
    }
    rmsStart = Math.sqrt(rmsStart / windowFrames);
    rmsEnd = Math.sqrt(rmsEnd / windowFrames);
    expect(rmsStart).toBeGreaterThan(0.01);
    expect(rmsEnd).toBeGreaterThan(0.01);

    // Simulate 1.5s linear crossfade between combat-common and combat-boss at 100% and 12%
    const fadeFrames = Math.round(1.5 * 48_000);
    const startA = 10 * 48_000;
    let maxPeak = 0;
    let minChunkRms = Infinity;
    const chunkSize = 4800;

    for (let offset = 0; offset < fadeFrames; offset += chunkSize) {
      let sumSq = 0;
      const len = Math.min(chunkSize, fadeFrames - offset);
      for (let i = 0; i < len; i++) {
        const frame = offset + i;
        const alpha = frame / fadeFrames;
        const outL =
          common[(startA + frame) * 2]! * (1 - alpha) +
          boss[frame * 2]! * alpha;
        const outR =
          common[(startA + frame) * 2 + 1]! * (1 - alpha) +
          boss[frame * 2 + 1]! * alpha;
        maxPeak = Math.max(maxPeak, Math.abs(outL), Math.abs(outR));
        sumSq += 0.5 * (outL * outL + outR * outR);
      }
      minChunkRms = Math.min(minChunkRms, Math.sqrt(sumSq / len));
    }

    // No clipping during crossfade and no silent dropout hole
    expect(maxPeak).toBeLessThan(0.95);
    expect(minChunkRms).toBeGreaterThan(0.01);
  });
});
