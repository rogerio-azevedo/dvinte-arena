import manifest from "./music-manifest.json";

export const MUSIC_TRACK_IDS = [
  "combat-common",
  "combat-dungeon",
  "combat-boss",
] as const;

export type MusicTrackId = (typeof MUSIC_TRACK_IDS)[number];

export const MUSIC_SESSION_PRESET_IDS = [
  "auto",
  "combat-common",
  "combat-dungeon",
  "combat-boss",
  "silence",
] as const;

export type MusicSessionPresetId = (typeof MUSIC_SESSION_PRESET_IDS)[number];

export const MUSIC_PRESET_LABELS: Record<MusicSessionPresetId, string> = {
  auto: "Automático (por cena)",
  "combat-common": "Combate comum",
  "combat-dungeon": "Masmorra / tensão",
  "combat-boss": "Chefe épico",
  silence: "Silêncio",
};

export interface MusicTrackProvenance {
  kind: "original-demo-composition";
  method: string;
  author: string;
  license: string;
  createdAt: string;
  thirdPartySamples: boolean;
  requiresApprovalBeforePublish: boolean;
  notes: string;
}

export interface MusicTrackEntry {
  id: MusicTrackId;
  title: string;
  contextLabel: string;
  description: string;
  seconds: number;
  channels: number;
  sampleRate: number;
  bpm: number;
  musicalKey: string;
  gain: number;
  loopStart: number;
  loopEnd: number;
  integratedLufs: number;
  truePeakDbtp: number;
  seamMaxDelta: number;
  ogg: string;
  mp3: string;
  sha256Ogg: string;
  sha256Mp3: string;
  bytesOgg: number;
  bytesMp3: number;
  provenance: MusicTrackProvenance;
}

const rawManifest = manifest as Record<MusicTrackId, MusicTrackEntry>;

export const MUSIC_CATALOG: readonly MusicTrackEntry[] = MUSIC_TRACK_IDS.map(
  (id) => rawManifest[id],
);

const TRACK_MAP = new Map<MusicTrackId, MusicTrackEntry>(
  MUSIC_CATALOG.map((entry) => [entry.id, entry]),
);

const TRACK_ID_SET = new Set<string>(MUSIC_TRACK_IDS);
const PRESET_ID_SET = new Set<string>(MUSIC_SESSION_PRESET_IDS);

export function isMusicTrackId(value: unknown): value is MusicTrackId {
  return typeof value === "string" && TRACK_ID_SET.has(value);
}

export function isMusicSessionPresetId(
  value: unknown,
): value is MusicSessionPresetId {
  return typeof value === "string" && PRESET_ID_SET.has(value);
}

export function resolveSafeMusicSessionPreset(
  value: unknown,
): MusicSessionPresetId {
  return isMusicSessionPresetId(value) ? value : "auto";
}

export function getMusicTrack(id: MusicTrackId): MusicTrackEntry {
  const entry = TRACK_MAP.get(id);
  if (!entry) {
    throw new Error(`Trilha musical desconhecida: ${id}`);
  }
  return entry;
}
