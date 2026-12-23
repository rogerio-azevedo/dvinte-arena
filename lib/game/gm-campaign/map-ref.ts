import type { BoardScenePreset } from "@/lib/minis/caravan-scenery";
import type { ArenaMap, Position } from "@/lib/rules/types";
import type { AmbientLightLevel, LightSource } from "@/lib/rules/vision";
import type { GmMapVisualSpec } from "./map-draft";
import { defaultGridSpawns, findGmMapPreset } from "./presets";
import type { GmMapRef, GmSceneMode } from "./types";

export const MIN_BLANK_MAP_DIMENSION = 6;
export const MAX_BLANK_MAP_DIMENSION = 40;
export const DEFAULT_BLANK_GRID_WIDTH = 16;
export const DEFAULT_BLANK_GRID_HEIGHT = 12;

export const DEFAULT_THEATER_MAP_REF: GmMapRef = {
  kind: "blank",
  mode: "theater",
  title: "Espaço livre (sem mapa)",
};

export const DEFAULT_BLANK_GRID_MAP_REF: GmMapRef = {
  kind: "blank",
  mode: "grid",
  title: "Quadro tático vazio",
  width: DEFAULT_BLANK_GRID_WIDTH,
  height: DEFAULT_BLANK_GRID_HEIGHT,
};

export type MapResolutionErrorCode =
  | "UNKNOWN_PRESET"
  | "INVALID_BLANK_DIMENSIONS"
  | "UNRESOLVED_CUSTOM_MAP"
  | "THEATER_NOT_TACTICAL";

export class MapResolutionError extends Error {
  constructor(
    message: string,
    readonly code: MapResolutionErrorCode,
  ) {
    super(message);
    this.name = "MapResolutionError";
  }
}

export interface ResolvedGmMap {
  ref: GmMapRef;
  legacyMapPresetId: string;
  title: string;
  description: string;
  sceneMode: GmSceneMode;
  hasVerticality: boolean;
  map: ArenaMap;
  scenePreset?: BoardScenePreset;
  customVisual?: GmMapVisualSpec;
  defaultAmbientLight?: AmbientLightLevel;
  defaultLightSources?: LightSource[];
  defaultPartySpawns: Position[];
  defaultEnemySpawns: Position[];
}

export type CustomMapResolver = (
  mapId: string,
  revisionId?: string,
) => ResolvedGmMap | null;

export function legacyMapPresetIdOf(ref: GmMapRef): string {
  switch (ref.kind) {
    case "preset":
      return ref.presetId;
    case "blank": {
      if (ref.mode === "theater") return "blank:theater";
      const w = ref.width ?? DEFAULT_BLANK_GRID_WIDTH;
      const h = ref.height ?? DEFAULT_BLANK_GRID_HEIGHT;
      return w === DEFAULT_BLANK_GRID_WIDTH && h === DEFAULT_BLANK_GRID_HEIGHT
        ? "blank:grid"
        : `blank:grid:${w}x${h}`;
    }
    case "custom":
      return ref.revisionId
        ? `custom:${ref.mapId}:${ref.revisionId}`
        : `custom:${ref.mapId}`;
  }
}

export function mapRefFromLegacyId(id: string): GmMapRef {
  const trimmed = id.trim();
  if (trimmed === "blank:theater") {
    return { ...DEFAULT_THEATER_MAP_REF };
  }
  if (trimmed === "blank:grid") {
    return { ...DEFAULT_BLANK_GRID_MAP_REF };
  }
  const gridMatch = /^blank:grid:(\d+)x(\d+)$/.exec(trimmed);
  if (gridMatch) {
    return {
      kind: "blank",
      mode: "grid",
      width: Number(gridMatch[1]),
      height: Number(gridMatch[2]),
    };
  }
  const customMatch = /^custom:([^:]+)(?::([^:]+))?$/.exec(trimmed);
  if (customMatch) {
    return {
      kind: "custom",
      mapId: customMatch[1]!,
      ...(customMatch[2] ? { revisionId: customMatch[2] } : {}),
    };
  }
  return { kind: "preset", presetId: trimmed };
}

export function normalizeMapRef(
  input: { mapRef?: GmMapRef; mapPresetId?: string },
  fallback: GmMapRef = DEFAULT_THEATER_MAP_REF,
): GmMapRef {
  if (input.mapRef) {
    if (input.mapRef.kind === "blank" && input.mapRef.mode === "grid") {
      return {
        ...input.mapRef,
        width: input.mapRef.width ?? DEFAULT_BLANK_GRID_WIDTH,
        height: input.mapRef.height ?? DEFAULT_BLANK_GRID_HEIGHT,
      };
    }
    return structuredClone(input.mapRef);
  }
  if (input.mapPresetId && input.mapPresetId.trim().length > 0) {
    return mapRefFromLegacyId(input.mapPresetId);
  }
  return structuredClone(fallback);
}

export function resolveMapRef(
  ref: GmMapRef,
  options?: {
    customResolver?: CustomMapResolver;
    requireTactical?: boolean;
  },
): ResolvedGmMap {
  if (ref.kind === "preset") {
    const preset = findGmMapPreset(ref.presetId);
    if (!preset) {
      throw new MapResolutionError(
        `Modelo de mapa desconhecido: "${ref.presetId}".`,
        "UNKNOWN_PRESET",
      );
    }
    return {
      ref: { kind: "preset", presetId: preset.id },
      legacyMapPresetId: preset.id,
      title: preset.name,
      description: preset.description,
      sceneMode: "tactical",
      hasVerticality: preset.hasVerticality,
      map: structuredClone(preset.map),
      ...(preset.scenePreset ? { scenePreset: preset.scenePreset } : {}),
      defaultAmbientLight: preset.defaultAmbientLight,
      defaultLightSources: structuredClone(preset.defaultLightSources),
      defaultPartySpawns: preset.defaultPartySpawns.map((p) => ({ ...p })),
      defaultEnemySpawns: preset.defaultEnemySpawns.map((p) => ({ ...p })),
    };
  }

  if (ref.kind === "blank") {
    if (ref.mode === "theater") {
      if (options?.requireTactical) {
        throw new MapResolutionError(
          "Encontros táticos exigem um quadro com grade, modelo ou mapa próprio (não o espaço livre sem mapa).",
          "THEATER_NOT_TACTICAL",
        );
      }
      const title = ref.title?.trim() || "Espaço livre (sem mapa)";
      const width = 12;
      const height = 10;
      const normalizedRef: GmMapRef = {
        kind: "blank",
        mode: "theater",
        ...(ref.title?.trim() ? { title: ref.title.trim() } : {}),
      };
      return {
        ref: normalizedRef,
        legacyMapPresetId: legacyMapPresetIdOf(normalizedRef),
        title,
        description:
          "Cena aberta para narração, diálogo, testes e soundboard — sem grade tática obrigatória.",
        sceneMode: "theater",
        hasVerticality: false,
        map: {
          width,
          height,
          walls: [],
          scenarioName: title,
        },
        defaultAmbientLight: "bright",
        defaultLightSources: [],
        defaultPartySpawns: defaultGridSpawns(width, height, [], "left"),
        defaultEnemySpawns: defaultGridSpawns(width, height, [], "right"),
      };
    }

    const width = ref.width ?? DEFAULT_BLANK_GRID_WIDTH;
    const height = ref.height ?? DEFAULT_BLANK_GRID_HEIGHT;
    if (
      !Number.isInteger(width) ||
      !Number.isInteger(height) ||
      width < MIN_BLANK_MAP_DIMENSION ||
      width > MAX_BLANK_MAP_DIMENSION ||
      height < MIN_BLANK_MAP_DIMENSION ||
      height > MAX_BLANK_MAP_DIMENSION
    ) {
      throw new MapResolutionError(
        `Dimensões do quadro vazio devem ficar entre ${MIN_BLANK_MAP_DIMENSION} e ${MAX_BLANK_MAP_DIMENSION} células.`,
        "INVALID_BLANK_DIMENSIONS",
      );
    }
    const title = ref.title?.trim() || `Quadro tático vazio (${width}×${height})`;
    const normalizedRef: GmMapRef = {
      kind: "blank",
      mode: "grid",
      width,
      height,
      ...(ref.title?.trim() ? { title: ref.title.trim() } : {}),
      ...(ref.floorColor ? { floorColor: ref.floorColor } : {}),
    };
    return {
      ref: normalizedRef,
      legacyMapPresetId: legacyMapPresetIdOf(normalizedRef),
      title,
      description: `Grade tática vazia ${width}×${height} (1,5 m por célula), sem obstáculos fixos.`,
      sceneMode: "tactical",
      hasVerticality: false,
      map: {
        width,
        height,
        walls: [],
        scenarioName: title,
      },
      defaultAmbientLight: "bright",
      defaultLightSources: [],
      defaultPartySpawns: defaultGridSpawns(width, height, [], "left"),
      defaultEnemySpawns: defaultGridSpawns(width, height, [], "right"),
    };
  }

  // kind === "custom": nunca faz fallback silencioso para preset/vertical-arena.
  const resolved = options?.customResolver?.(ref.mapId, ref.revisionId) ?? null;
  if (!resolved) {
    throw new MapResolutionError(
      `Mapa customizado indisponível ou revisão não encontrada (${ref.mapId}${ref.revisionId ? `@${ref.revisionId}` : ""}).`,
      "UNRESOLVED_CUSTOM_MAP",
    );
  }
  return resolved;
}

export interface ClonedPresetMapSeed {
  sourcePresetId: string;
  title: string;
  description: string;
  map: ArenaMap;
  defaultPartySpawns: Position[];
  defaultEnemySpawns: Position[];
}

/**
 * Produz uma cópia independente de um modelo da biblioteca global, sem acoplamento
 * ao cenário oficial (base para "Usar modelo como cópia" na biblioteca da campanha).
 */
export function clonePresetAsIndependentMap(
  presetId: string,
  customTitle?: string,
): ClonedPresetMapSeed {
  const preset = findGmMapPreset(presetId);
  if (!preset) {
    throw new MapResolutionError(
      `Modelo de mapa desconhecido para cópia: "${presetId}".`,
      "UNKNOWN_PRESET",
    );
  }
  const title = customTitle?.trim() || `${preset.name} (Cópia)`;
  const mapCopy = structuredClone(preset.map);
  mapCopy.scenarioName = title;
  return {
    sourcePresetId: preset.id,
    title,
    description: preset.description,
    map: mapCopy,
    defaultPartySpawns: preset.defaultPartySpawns.map((p) => ({ ...p })),
    defaultEnemySpawns: preset.defaultEnemySpawns.map((p) => ({ ...p })),
  };
}
