import { z } from "zod";
import {
  FLOOR_STYLE_COLORS,
  getMapPropEntry,
  mapCategorySchema,
  mapDoorSchema,
  mapDraftSchema,
  mapElevationSchema,
  mapNoteSchema,
  mapPropKindSchema,
  mapSecretZoneSchema,
  mapSpawnSchema,
  type GmMapAmbientLight,
  type GmMapCategory,
  type GmMapDoor,
  type GmMapDraft,
  type GmMapFloorStyle,
  type GmMapNote,
  type GmMapProp,
  type GmMapSecretZone,
  type GmMapSpawn,
} from "@/lib/game/gm-campaign/map-draft";
import {
  MAX_BLANK_MAP_DIMENSION,
  MIN_BLANK_MAP_DIMENSION,
} from "@/lib/game/gm-campaign/map-ref";

const cellKeySchema = z.string().regex(/^\d+,\d+$/, "Célula deve estar no formato x,y");
const hexColorSchema = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, "Cor deve ser hexadecimal (#RRGGBB)");

export const blueprintRoomSchema = z.object({
  id: z.string().trim().min(1).max(60),
  label: z.string().trim().max(80).optional(),
  x: z.number().int().min(0).max(MAX_BLANK_MAP_DIMENSION - 1),
  y: z.number().int().min(0).max(MAX_BLANK_MAP_DIMENSION - 1),
  width: z.number().int().min(1).max(MAX_BLANK_MAP_DIMENSION),
  height: z.number().int().min(1).max(MAX_BLANK_MAP_DIMENSION),
  /** Se true, registra automaticamente todas as células da sala como secretZone privada do mestre. */
  secret: z.boolean().default(false),
  secretNotes: z.string().max(1000).optional(),
});

export const blueprintCorridorSchema = z.object({
  id: z.string().trim().min(1).max(60).optional(),
  /** Sequência de vértices (x, y) conectados ortogonalmente (ideal para corredores retos ou em L). */
  points: z
    .array(
      z.object({
        x: z.number().int().min(0).max(MAX_BLANK_MAP_DIMENSION - 1),
        y: z.number().int().min(0).max(MAX_BLANK_MAP_DIMENSION - 1),
      }),
    )
    .min(2)
    .max(20),
  width: z.number().int().min(1).max(3).default(1),
});

export const blueprintDoorSchema = z.object({
  id: z.string().trim().min(1).max(80).optional(),
  cell: cellKeySchema,
  orientation: z.enum(["h", "v"]).default("h"),
  state: z.enum(["closed", "open", "locked", "secret"]).default("closed"),
  label: z.string().trim().max(80).optional(),
  visibility: z.enum(["public", "gm-secret"]).optional(),
});

export const blueprintPropSchema = z.object({
  id: z.string().trim().min(1).max(80).optional(),
  kind: mapPropKindSchema,
  label: z.string().trim().max(80).optional(),
  cell: cellKeySchema,
  scale: z.number().min(0.4).max(2.5).default(1),
  rotationDeg: z.number().min(0).max(359).default(0),
  blocksMovement: z.boolean().optional(),
  blocksVision: z.boolean().optional(),
  visibility: z.enum(["public", "gm-secret"]).default("public"),
  notes: z.string().max(500).optional(),
});

export const blueprintSpawnSchema = z.object({
  id: z.string().trim().min(1).max(80).optional(),
  kind: z.enum(["party", "enemy", "npc"]),
  cell: cellKeySchema,
  label: z.string().trim().max(80).optional(),
});

export const blueprintSecretZoneSchema = z.object({
  id: z.string().trim().min(1).max(80).optional(),
  label: z.string().trim().min(1).max(80),
  cells: z.array(cellKeySchema).min(1).max(200),
  notes: z.string().max(1000).optional(),
});

export const blueprintNoteSchema = z.object({
  id: z.string().trim().min(1).max(80).optional(),
  cell: cellKeySchema,
  text: z.string().trim().min(1).max(500),
  visibility: z.enum(["public", "gm-secret"]).default("gm-secret"),
});

export const mapBlueprintSchema = z.object({
  title: z.string().trim().min(2).max(100),
  width: z.number().int().min(MIN_BLANK_MAP_DIMENSION).max(MAX_BLANK_MAP_DIMENSION),
  height: z.number().int().min(MIN_BLANK_MAP_DIMENSION).max(MAX_BLANK_MAP_DIMENSION),
  cellMeters: z.number().min(0.5).max(5).default(1.5),
  floorStyle: z.enum(["stone", "earth", "wood", "grass", "slate", "sand"]).default("stone"),
  floorColor: hexColorSchema.optional(),
  ambientLight: z.enum(["bright", "dim", "darkness"]).default("dim"),
  /**
   * "walls": começa preenchido com paredes e escava salas/corredores (ideal para masmorras/interiores).
   * "open": começa aberto e adiciona apenas extraWalls (ideal para florestas/acampamentos).
   */
  baseFill: z.enum(["walls", "open"]).default("walls"),
  rooms: z.array(blueprintRoomSchema).max(40).default([]),
  corridors: z.array(blueprintCorridorSchema).max(40).default([]),
  extraWalls: z.array(cellKeySchema).max(1600).default([]),
  openCells: z.array(cellKeySchema).max(1600).default([]),
  doors: z.array(blueprintDoorSchema).max(120).default([]),
  props: z.array(blueprintPropSchema).max(300).default([]),
  elevations: z.array(mapElevationSchema).max(600).default([]),
  spawns: z.array(blueprintSpawnSchema).max(60).default([]),
  secretZones: z.array(blueprintSecretZoneSchema).max(40).default([]),
  notes: z.array(blueprintNoteSchema).max(120).default([]),
});

export type MapBlueprint = z.infer<typeof mapBlueprintSchema>;

export const mapRevisionPatchSchema = z
  .object({
    setMeta: z
      .object({
        title: z.string().trim().min(2).max(100).optional(),
        description: z.string().trim().max(600).optional(),
        category: mapCategorySchema.optional(),
        tags: z.array(z.string().trim().min(1).max(32)).max(12).optional(),
        floorStyle: z.enum(["stone", "earth", "wood", "grass", "slate", "sand"]).optional(),
        floorColor: hexColorSchema.optional(),
        ambientLight: z.enum(["bright", "dim", "darkness"]).optional(),
      })
      .optional(),
    addWalls: z.array(cellKeySchema).max(600).optional(),
    removeWalls: z.array(cellKeySchema).max(600).optional(),
    upsertDoors: z.array(mapDoorSchema).max(60).optional(),
    removeDoorIds: z.array(z.string().trim().min(1).max(80)).max(60).optional(),
    upsertProps: z
      .array(
        blueprintPropSchema.extend({
          id: z.string().trim().min(1).max(80),
        }),
      )
      .max(120)
      .optional(),
    removePropIds: z.array(z.string().trim().min(1).max(80)).max(120).optional(),
    upsertElevations: z.array(mapElevationSchema).max(200).optional(),
    removeElevationCells: z.array(cellKeySchema).max(200).optional(),
    upsertSpawns: z.array(mapSpawnSchema).max(40).optional(),
    removeSpawnIds: z.array(z.string().trim().min(1).max(80)).max(40).optional(),
    upsertSecretZones: z.array(mapSecretZoneSchema).max(20).optional(),
    removeSecretZoneIds: z.array(z.string().trim().min(1).max(80)).max(20).optional(),
    upsertNotes: z.array(mapNoteSchema).max(60).optional(),
    removeNoteIds: z.array(z.string().trim().min(1).max(80)).max(60).optional(),
  })
  .strict();

export type MapRevisionPatch = z.infer<typeof mapRevisionPatchSchema>;

function cellKey(x: number, y: number): string {
  return `${x},${y}`;
}

function inBounds(x: number, y: number, width: number, height: number): boolean {
  return x >= 0 && y >= 0 && x < width && y < height;
}

function carveOrthogonalSegment(
  from: { x: number; y: number },
  to: { x: number; y: number },
  corridorWidth: number,
  mapWidth: number,
  mapHeight: number,
  openSet: Set<string>,
  warnings: string[],
): void {
  const halfLow = Math.floor((corridorWidth - 1) / 2);
  const halfHigh = Math.ceil((corridorWidth - 1) / 2);

  const stamp = (cx: number, cy: number, horizontal: boolean) => {
    for (let d = -halfLow; d <= halfHigh; d += 1) {
      const x = horizontal ? cx : cx + d;
      const y = horizontal ? cy + d : cy;
      if (inBounds(x, y, mapWidth, mapHeight)) {
        openSet.add(cellKey(x, y));
      }
    }
  };

  if (from.x !== to.x && from.y !== to.y) {
    warnings.push(
      `Corredor entre (${from.x},${from.y}) e (${to.x},${to.y}) não é estritamente ortogonal; convertido automaticamente em cotovelo L via (${to.x},${from.y}).`,
    );
  }

  // Primeiro eixo X, depois eixo Y (se for segmento reto, apenas um loop executa).
  const stepX = from.x <= to.x ? 1 : -1;
  for (let x = from.x; ; x += stepX) {
    stamp(x, from.y, true);
    if (x === to.x) break;
  }

  const stepY = from.y <= to.y ? 1 : -1;
  for (let y = from.y; ; y += stepY) {
    stamp(to.x, y, false);
    if (y === to.y) break;
  }
}

export interface BlueprintCompilationResult {
  draft: GmMapDraft;
  warnings: string[];
  errors: string[];
}

/**
 * Compila um blueprint declarativo (salas, corredores, portas, props, elevações, spawns, segredos)
 * em um GmMapDraft v1 canônico, sem inventar iluminação dinâmica para props decorativos.
 */
export function compileBlueprintToMapDraft(
  blueprint: MapBlueprint,
): BlueprintCompilationResult {
  const warnings: string[] = [];
  const errors: string[] = [];
  const { width, height } = blueprint;

  const openSet = new Set<string>();
  const wallSet = new Set<string>();

  if (blueprint.baseFill === "walls") {
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        wallSet.add(cellKey(x, y));
      }
    }
  }

  const secretZones: GmMapSecretZone[] = [];

  // Escava salas
  for (const room of blueprint.rooms) {
    if (room.x + room.width > width || room.y + room.height > height) {
      errors.push(
        `Sala "${room.id}" (${room.x},${room.y} ${room.width}×${room.height}) excede os limites do mapa (${width}×${height}).`,
      );
      continue;
    }
    const roomCells: string[] = [];
    for (let y = room.y; y < room.y + room.height; y += 1) {
      for (let x = room.x; x < room.x + room.width; x += 1) {
        const k = cellKey(x, y);
        openSet.add(k);
        roomCells.push(k);
      }
    }
    if (room.secret) {
      secretZones.push({
        id: `sz-${room.id}`,
        label: room.label?.trim() || room.id,
        cells: roomCells.slice(0, 200),
        ...(room.secretNotes ? { notes: room.secretNotes } : {}),
      });
    }
  }

  // Escava corredores (suporta corredores retos e em L)
  for (const corridor of blueprint.corridors) {
    for (let i = 0; i < corridor.points.length - 1; i += 1) {
      carveOrthogonalSegment(
        corridor.points[i]!,
        corridor.points[i + 1]!,
        corridor.width,
        width,
        height,
        openSet,
        warnings,
      );
    }
  }

  for (const c of blueprint.openCells) {
    openSet.add(c);
  }

  // Portas abrem a célula na camada de paredes (o compilador ArenaMap controla o bloqueio conforme DoorState).
  const doors: GmMapDoor[] = blueprint.doors.map((door, idx) => {
    openSet.add(door.cell);
    const isSecret = door.state === "secret";
    const visibility = isSecret ? "gm-secret" : (door.visibility ?? "public");
    if (isSecret && door.visibility === "public") {
      warnings.push(
        `Porta secreta em ${door.cell} foi forçada para visibilidade "gm-secret" para evitar vazamento aos jogadores.`,
      );
    }
    return {
      id: door.id?.trim() || `door-${idx + 1}`,
      cell: door.cell,
      orientation: door.orientation,
      state: door.state,
      ...(door.label ? { label: door.label } : {}),
      visibility,
    };
  });

  if (blueprint.baseFill === "walls") {
    for (const c of openSet) {
      wallSet.delete(c);
    }
  }

  for (const w of blueprint.extraWalls) {
    wallSet.add(w);
  }

  // Garante que nenhuma porta fique soterrada por extraWalls se não for a intenção.
  for (const door of doors) {
    wallSet.delete(door.cell);
  }

  const props: GmMapProp[] = blueprint.props.map((prop, idx) => {
    const entry = getMapPropEntry(prop.kind);
    return {
      id: prop.id?.trim() || `prop-${idx + 1}`,
      kind: prop.kind,
      ...(prop.label ? { label: prop.label } : {}),
      cell: prop.cell,
      scale: prop.scale,
      rotationDeg: prop.rotationDeg,
      blocksMovement: prop.blocksMovement ?? entry.defaultBlocksMovement,
      blocksVision: prop.blocksVision ?? entry.defaultBlocksVision,
      visibility: prop.visibility,
      ...(prop.notes ? { notes: prop.notes } : {}),
    };
  });

  const spawns: GmMapSpawn[] = blueprint.spawns.map((sp, idx) => ({
    id: sp.id?.trim() || `sp-${sp.kind}-${idx + 1}`,
    kind: sp.kind,
    cell: sp.cell,
    ...(sp.label ? { label: sp.label } : {}),
  }));

  for (let i = 0; i < blueprint.secretZones.length; i += 1) {
    const sz = blueprint.secretZones[i]!;
    secretZones.push({
      id: sz.id?.trim() || `sz-custom-${i + 1}`,
      label: sz.label,
      cells: [...sz.cells],
      ...(sz.notes ? { notes: sz.notes } : {}),
    });
  }

  const notes: GmMapNote[] = blueprint.notes.map((n, idx) => ({
    id: n.id?.trim() || `note-${idx + 1}`,
    cell: n.cell,
    text: n.text,
    visibility: n.visibility,
  }));

  const floorStyle: GmMapFloorStyle = blueprint.floorStyle;
  const rawDraft: GmMapDraft = {
    schemaVersion: 1,
    title: blueprint.title,
    width,
    height,
    cellMeters: blueprint.cellMeters,
    floor: {
      style: floorStyle,
      color: blueprint.floorColor ?? FLOOR_STYLE_COLORS[floorStyle],
    },
    ambientLight: blueprint.ambientLight,
    walls: Array.from(wallSet).sort(),
    doors,
    props,
    elevations: blueprint.elevations.map((e) => ({ ...e })),
    spawns,
    secretZones,
    notes,
  };

  const parsed = mapDraftSchema.safeParse(rawDraft);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      errors.push(`${issue.path.join(".") || "draft"}: ${issue.message}`);
    }
    return { draft: rawDraft, warnings, errors };
  }

  return { draft: parsed.data, warnings, errors };
}

/**
 * Sanitiza um GmMapDraft recebido diretamente via MCP:
 * - Remove qualquer backgroundUrl/backgroundAssetId (imagens externas não suportadas via MCP).
 * - Força portas com state === "secret" para visibility = "gm-secret".
 */
export function sanitizeExternalMapDraft(
  draft: GmMapDraft,
): { draft: GmMapDraft; warnings: string[] } {
  const cloned = structuredClone(draft);
  const warnings: string[] = [];

  if (cloned.floor.backgroundUrl || cloned.floor.backgroundAssetId) {
    delete cloned.floor.backgroundUrl;
    delete cloned.floor.backgroundAssetId;
    delete cloned.floor.backgroundTransform;
    warnings.push(
      "Imagem de fundo foi removida: URLs externas ou assets arbitrários não são permitidos via MCP nesta fase.",
    );
  }

  for (const door of cloned.doors) {
    if (door.state === "secret" && door.visibility !== "gm-secret") {
      door.visibility = "gm-secret";
      warnings.push(
        `Porta secreta em ${door.cell} foi ajustada para visibility "gm-secret".`,
      );
    }
  }

  return { draft: cloned, warnings };
}

export interface AppliedMapPatchResult {
  draft: GmMapDraft;
  meta: {
    title?: string;
    description?: string;
    category?: GmMapCategory;
    tags?: string[];
  };
  warnings: string[];
}

/**
 * Aplica um patch cirúrgico tipado sobre um GmMapDraft existente sem mutar o original.
 */
export function applyMapRevisionPatch(
  existingDraft: GmMapDraft,
  patch: MapRevisionPatch,
): AppliedMapPatchResult {
  const next = structuredClone(existingDraft);
  const warnings: string[] = [];
  const meta: AppliedMapPatchResult["meta"] = {};

  if (patch.setMeta) {
    if (patch.setMeta.title !== undefined) {
      next.title = patch.setMeta.title;
      meta.title = patch.setMeta.title;
    }
    if (patch.setMeta.description !== undefined) {
      meta.description = patch.setMeta.description;
    }
    if (patch.setMeta.category !== undefined) {
      meta.category = patch.setMeta.category;
    }
    if (patch.setMeta.tags !== undefined) {
      meta.tags = [...patch.setMeta.tags];
    }
    if (patch.setMeta.floorStyle !== undefined) {
      next.floor.style = patch.setMeta.floorStyle;
      if (patch.setMeta.floorColor === undefined) {
        next.floor.color = FLOOR_STYLE_COLORS[patch.setMeta.floorStyle];
      }
    }
    if (patch.setMeta.floorColor !== undefined) {
      next.floor.color = patch.setMeta.floorColor;
    }
    if (patch.setMeta.ambientLight !== undefined) {
      next.ambientLight = patch.setMeta.ambientLight as GmMapAmbientLight;
    }
  }

  if (patch.addWalls || patch.removeWalls) {
    const walls = new Set(next.walls);
    for (const c of patch.addWalls ?? []) walls.add(c);
    for (const c of patch.removeWalls ?? []) walls.delete(c);
    next.walls = Array.from(walls).sort();
  }

  if (patch.removeDoorIds?.length) {
    const rm = new Set(patch.removeDoorIds);
    next.doors = next.doors.filter((d) => !rm.has(d.id));
  }
  if (patch.upsertDoors?.length) {
    const byId = new Map(next.doors.map((d) => [d.id, d]));
    const walls = new Set(next.walls);
    for (const rawDoor of patch.upsertDoors) {
      const door = { ...rawDoor };
      if (door.state === "secret" && door.visibility !== "gm-secret") {
        door.visibility = "gm-secret";
        warnings.push(`Porta secreta em ${door.cell} forçada para visibility "gm-secret".`);
      }
      byId.set(door.id, door);
      walls.delete(door.cell);
    }
    next.doors = Array.from(byId.values());
    next.walls = Array.from(walls).sort();
  }

  if (patch.removePropIds?.length) {
    const rm = new Set(patch.removePropIds);
    next.props = next.props.filter((p) => !rm.has(p.id));
  }
  if (patch.upsertProps?.length) {
    const byId = new Map(next.props.map((p) => [p.id, p]));
    for (const prop of patch.upsertProps) {
      const entry = getMapPropEntry(prop.kind);
      byId.set(prop.id, {
        id: prop.id,
        kind: prop.kind,
        ...(prop.label ? { label: prop.label } : {}),
        cell: prop.cell,
        scale: prop.scale,
        rotationDeg: prop.rotationDeg,
        blocksMovement: prop.blocksMovement ?? entry.defaultBlocksMovement,
        blocksVision: prop.blocksVision ?? entry.defaultBlocksVision,
        visibility: prop.visibility,
        ...(prop.notes ? { notes: prop.notes } : {}),
      });
    }
    next.props = Array.from(byId.values());
  }

  if (patch.removeElevationCells?.length) {
    const rm = new Set(patch.removeElevationCells);
    next.elevations = next.elevations.filter((e) => !rm.has(e.cell));
  }
  if (patch.upsertElevations?.length) {
    const byCell = new Map(next.elevations.map((e) => [e.cell, e]));
    for (const el of patch.upsertElevations) {
      byCell.set(el.cell, { ...el });
    }
    next.elevations = Array.from(byCell.values());
  }

  if (patch.removeSpawnIds?.length) {
    const rm = new Set(patch.removeSpawnIds);
    next.spawns = next.spawns.filter((s) => !rm.has(s.id));
  }
  if (patch.upsertSpawns?.length) {
    const byId = new Map(next.spawns.map((s) => [s.id, s]));
    for (const sp of patch.upsertSpawns) {
      byId.set(sp.id, { ...sp });
    }
    next.spawns = Array.from(byId.values());
  }

  if (patch.removeSecretZoneIds?.length) {
    const rm = new Set(patch.removeSecretZoneIds);
    next.secretZones = next.secretZones.filter((sz) => !rm.has(sz.id));
  }
  if (patch.upsertSecretZones?.length) {
    const byId = new Map(next.secretZones.map((sz) => [sz.id, sz]));
    for (const sz of patch.upsertSecretZones) {
      byId.set(sz.id, { ...sz, cells: [...sz.cells] });
    }
    next.secretZones = Array.from(byId.values());
  }

  if (patch.removeNoteIds?.length) {
    const rm = new Set(patch.removeNoteIds);
    next.notes = next.notes.filter((n) => !rm.has(n.id));
  }
  if (patch.upsertNotes?.length) {
    const byId = new Map(next.notes.map((n) => [n.id, n]));
    for (const n of patch.upsertNotes) {
      byId.set(n.id, { ...n });
    }
    next.notes = Array.from(byId.values());
  }

  return { draft: next, meta, warnings };
}
