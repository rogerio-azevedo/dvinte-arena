import {
  compileMapDraftToArenaMap,
  getMapPropEntry,
  projectMapVisualForViewer,
  type GmMapDraft,
} from "@/lib/game/gm-campaign/map-draft";

export const MAP_V1_LIGHTING_LIMITATION =
  "GmMapDraft v1 suporta apenas ambientLight global ('bright' | 'dim' | 'darkness'). Não existem fontes de luz locais (como braseiros/tochas) nem corredores com iluminação diferente no rascunho; props como 'candles' e 'shelf' são exclusivamente decorativos e NÃO emitem luz dinâmica.";

export interface MapLintReport {
  valid: boolean;
  errors: string[];
  warnings: string[];
  limitations: string[];
  stats: {
    width: number;
    height: number;
    walkableCells: number;
    wallCount: number;
    doorCount: number;
    secretDoorCount: number;
    propCount: number;
    elevationCount: number;
    partySpawnCount: number;
    enemySpawnCount: number;
    npcSpawnCount: number;
    secretZoneCount: number;
    gmNoteCount: number;
    reachablePublicWalkableCells: number;
    unreachableOpenCells: number;
  };
  asciiPreview: string;
}

const ORTHO = [
  { dx: 0, dy: -1 },
  { dx: 0, dy: 1 },
  { dx: 1, dy: 0 },
  { dx: -1, dy: 0 },
] as const;

function parseCell(cell: string): { x: number; y: number } | null {
  const m = /^(\d+),(\d+)$/.exec(cell);
  if (!m) return null;
  return { x: Number(m[1]), y: Number(m[2]) };
}

function key(x: number, y: number): string {
  return `${x},${y}`;
}

function bfsReachable(
  startCells: readonly string[],
  width: number,
  height: number,
  blocked: ReadonlySet<string>,
): Set<string> {
  const visited = new Set<string>();
  const queue: Array<{ x: number; y: number }> = [];

  for (const c of startCells) {
    const pos = parseCell(c);
    if (!pos || blocked.has(c) || visited.has(c)) continue;
    visited.add(c);
    queue.push(pos);
  }

  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++]!;
    for (const d of ORTHO) {
      const nx = cur.x + d.dx;
      const ny = cur.y + d.dy;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      const nk = key(nx, ny);
      if (visited.has(nk) || blocked.has(nk)) continue;
      visited.add(nk);
      queue.push({ x: nx, y: ny });
    }
  }
  return visited;
}

/**
 * Verifica que a projeção de jogador não vaza portas secretas, props secretos,
 * notas privadas ou spawns de inimigos.
 */
function verifyPlayerProjectionSafety(draft: GmMapDraft, errors: string[]): void {
  const playerVisual = projectMapVisualForViewer(draft, "player");
  const leakedSecretDoor = playerVisual.doors.find(
    (d) => d.state === "secret" || d.visibility === "gm-secret",
  );
  if (leakedSecretDoor) {
    errors.push(
      `Falha de segurança: porta secreta em ${leakedSecretDoor.cell} apareceu na projeção pública.`,
    );
  }
  const leakedSecretProp = playerVisual.props.find(
    (p) => p.visibility === "gm-secret" || Boolean(p.notes),
  );
  if (leakedSecretProp) {
    errors.push(
      `Falha de segurança: prop privado "${leakedSecretProp.id}" vazou para a projeção pública.`,
    );
  }
  if (playerVisual.spawns.length > 0) {
    errors.push("Falha de segurança: spawns vazaram para a projeção visual pública.");
  }
}

/**
 * Renderiza uma prévia ASCII compacta com coordenadas para o assistente inspecionar
 * visualmente a planta gerada.
 */
export function renderMapAsciiPreview(draft: GmMapDraft): string {
  const grid: string[][] = Array.from({ length: draft.height }, () =>
    Array.from({ length: draft.width }, () => "."),
  );

  const put = (cell: string, ch: string) => {
    const pos = parseCell(cell);
    if (!pos) return;
    if (pos.x < 0 || pos.y < 0 || pos.x >= draft.width || pos.y >= draft.height) return;
    grid[pos.y]![pos.x] = ch;
  };

  for (const el of draft.elevations) {
    put(el.cell, el.kind === "stairs" || el.kind === "ramp" ? "=" : "^");
  }
  for (const w of draft.walls) {
    put(w, "#");
  }
  for (const door of draft.doors) {
    if (door.state === "secret" || door.visibility === "gm-secret") {
      put(door.cell, "?");
    } else if (door.state === "open") {
      put(door.cell, "/");
    } else {
      put(door.cell, "D");
    }
  }
  for (const prop of draft.props) {
    const sym =
      prop.kind === "chest"
        ? "B"
        : prop.kind === "candles"
          ? "*"
          : prop.kind === "pillar" || prop.kind === "column"
            ? "P"
            : prop.kind === "shelf"
              ? "S"
              : "o";
    put(prop.cell, sym);
  }
  for (const sp of draft.spawns) {
    const sym = sp.kind === "party" ? "@" : sp.kind === "enemy" ? "!" : "n";
    put(sp.cell, sym);
  }

  const colHeader =
    "   " +
    Array.from({ length: draft.width }, (_, x) => (x % 5 === 0 ? String(x % 10) : " ")).join("");
  const rows = grid.map((row, y) => `${String(y).padStart(2, "0")} ${row.join("")}`);
  const legend =
    "Legenda: # parede | . piso | D porta | / porta aberta | ? porta secreta | = escada/rampa | ^ elevado | B bau | * velas (decor) | S altar/estante | P pilar | o prop | @ heroi | ! inimigo | n NPC";

  return [colHeader, ...rows, legend].join("\n");
}

/**
 * Linter puro de mapas para o Copiloto MCP:
 * - Compila via compileMapDraftToArenaMap (fonte única de verdade)
 * - Valida conectividade BFS (salas públicas vs atrás de porta secreta)
 * - Valida footprint de grupo (1–6 heróis), colisões e segurança de projeção
 * - Emite avisos honestos sobre props decorativos de vela (sem simular luz)
 */
export function lintMapDraft(draft: GmMapDraft): MapLintReport {
  const compiled = compileMapDraftToArenaMap(draft);
  const errors = [...compiled.errors];
  const warnings: string[] = [];
  const limitations: string[] = [];

  verifyPlayerProjectionSafety(draft, errors);

  const wallSet = new Set(draft.walls);
  const doorByCell = new Map(draft.doors.map((d) => [d.cell, d]));
  const blockingPropCells = new Set(
    draft.props.filter((p) => p.blocksMovement).map((p) => p.cell),
  );
  const spawnCells = new Set(draft.spawns.map((s) => s.cell));

  // Footprint do grupo (1 a 6 heróis)
  const partySpawns = draft.spawns.filter((s) => s.kind === "party");
  const enemySpawns = draft.spawns.filter((s) => s.kind === "enemy");
  const npcSpawns = draft.spawns.filter((s) => s.kind === "npc");

  if (partySpawns.length === 0) {
    warnings.push(
      "Nenhum spawn de herói ('party') foi definido explicitamente; o motor usará posições padrão à esquerda ao publicar.",
    );
  } else if (partySpawns.length > 6) {
    warnings.push(
      `Foram definidos ${partySpawns.length} spawns de heróis (recomendado entre 1 e 6 para o footprint padrão da mesa).`,
    );
  }

  // Spawns duplicados na mesma célula
  const seenSpawnCells = new Set<string>();
  for (const sp of draft.spawns) {
    if (seenSpawnCells.has(sp.cell)) {
      warnings.push(`Mais de um ponto de spawn sobreposto na célula ${sp.cell}.`);
    }
    seenSpawnCells.add(sp.cell);
  }

  // Checagens de portas
  for (const door of draft.doors) {
    const pos = parseCell(door.cell);
    if (!pos) continue;
    const hasAdjacentWall = ORTHO.some((d) =>
      wallSet.has(key(pos.x + d.dx, pos.y + d.dy)),
    );
    if (!hasAdjacentWall) {
      warnings.push(
        `Porta "${door.label ?? door.id}" em ${door.cell} não tem nenhuma parede ortogonal adjacente.`,
      );
    }
    if (door.state === "secret" && door.visibility !== "gm-secret") {
      errors.push(
        `Porta secreta "${door.id}" em ${door.cell} precisa ter visibility "gm-secret".`,
      );
    }
  }

  // Checagens de props (colisão com porta/spawn + aviso honesto de velas decorativas)
  let hasDecorativeCandleProp = false;
  for (const prop of draft.props) {
    if (doorByCell.has(prop.cell)) {
      warnings.push(
        `Objeto "${prop.label ?? prop.kind}" em ${prop.cell} está sobre uma porta.`,
      );
    }
    if (prop.blocksMovement && spawnCells.has(prop.cell)) {
      errors.push(
        `Objeto bloqueante "${prop.label ?? prop.kind}" em ${prop.cell} colide com um ponto de spawn.`,
      );
    }
    if (prop.kind === "candles" || prop.kind === "shelf") {
      hasDecorativeCandleProp = true;
    }
    // Verifica divergência com catálogo apenas informativo
    const entry = getMapPropEntry(prop.kind);
    if (!entry) {
      errors.push(`Tipo de prop desconhecido: ${prop.kind}`);
    }
  }

  if (hasDecorativeCandleProp) {
    warnings.push(
      "Props 'candles'/'shelf' colocados no mapa são exclusivamente decorativos e NÃO emitem iluminação dinâmica no GmMapDraft v1.",
    );
    limitations.push(MAP_V1_LIGHTING_LIMITATION);
  } else if (draft.ambientLight !== "bright") {
    limitations.push(MAP_V1_LIGHTING_LIMITATION);
  }

  // Conectividade BFS
  // 1) Bloqueio público: paredes + props bloqueantes + portas secretas
  const publicBlocked = new Set<string>([...wallSet, ...blockingPropCells]);
  for (const door of draft.doors) {
    if (door.state === "secret" || door.visibility === "gm-secret") {
      publicBlocked.add(door.cell);
    }
  }
  // 2) Bloqueio total (atravessando também portas secretas): paredes + props bloqueantes
  const allDoorsPassableBlocked = new Set<string>([...wallSet, ...blockingPropCells]);

  const allWalkable: string[] = [];
  for (let y = 0; y < draft.height; y += 1) {
    for (let x = 0; x < draft.width; x += 1) {
      const c = key(x, y);
      if (!allDoorsPassableBlocked.has(c)) {
        allWalkable.push(c);
      }
    }
  }

  const startCells =
    partySpawns.length > 0
      ? partySpawns.map((s) => s.cell)
      : allWalkable.length > 0
        ? [allWalkable[0]!]
        : [];

  const reachablePublic = bfsReachable(
    startCells,
    draft.width,
    draft.height,
    publicBlocked,
  );
  const reachableWithSecrets = bfsReachable(
    startCells,
    draft.width,
    draft.height,
    allDoorsPassableBlocked,
  );

  // Verifica se algum spawn de herói está isolado dos demais
  if (partySpawns.length > 1) {
    const firstHeroReachable = bfsReachable(
      [partySpawns[0]!.cell],
      draft.width,
      draft.height,
      publicBlocked,
    );
    for (let i = 1; i < partySpawns.length; i += 1) {
      if (!firstHeroReachable.has(partySpawns[i]!.cell)) {
        warnings.push(
          `Spawn de herói "${partySpawns[i]!.label ?? partySpawns[i]!.id}" (${partySpawns[i]!.cell}) não alcança o primeiro spawn de herói por caminhos públicos.`,
        );
      }
    }
  }

  const secretZoneCells = new Set(draft.secretZones.flatMap((z) => z.cells));
  let unreachableOpenCells = 0;
  for (const c of allWalkable) {
    if (!reachableWithSecrets.has(c)) {
      unreachableOpenCells += 1;
    }
  }

  if (unreachableOpenCells > 0) {
    warnings.push(
      `Existem ${unreachableOpenCells} célula(s) aberta(s) completamente inacessíveis a partir dos spawns (mesmo considerando portas secretas). Verifique corredores ou portas faltantes.`,
    );
  }

  // Checa se áreas públicas (fora de secretZones) são alcançáveis sem porta secreta
  const publicOnlyUnreachable = allWalkable.filter(
    (c) =>
      reachableWithSecrets.has(c) &&
      !reachablePublic.has(c) &&
      !secretZoneCells.has(c) &&
      doorByCell.get(c)?.state !== "secret",
  );
  if (publicOnlyUnreachable.length > 0) {
    warnings.push(
      `${publicOnlyUnreachable.length} célula(s) só são alcançáveis passando por porta secreta e não estão marcadas em secretZones.`,
    );
  }

  const secretDoorCount = draft.doors.filter(
    (d) => d.state === "secret" || d.visibility === "gm-secret",
  ).length;

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    limitations,
    stats: {
      width: draft.width,
      height: draft.height,
      walkableCells: allWalkable.length,
      wallCount: draft.walls.length,
      doorCount: draft.doors.length,
      secretDoorCount,
      propCount: draft.props.length,
      elevationCount: draft.elevations.length,
      partySpawnCount: partySpawns.length,
      enemySpawnCount: enemySpawns.length,
      npcSpawnCount: npcSpawns.length,
      secretZoneCount: draft.secretZones.length,
      gmNoteCount: draft.notes.length,
      reachablePublicWalkableCells: reachablePublic.size,
      unreachableOpenCells,
    },
    asciiPreview: renderMapAsciiPreview(draft),
  };
}
