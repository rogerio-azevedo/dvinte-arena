import { combatantFromBuild } from "@/lib/game/build-character";
import { MAX_PARTY_SIZE } from "@/lib/game/progression";
import { startCombat } from "@/lib/rules/combat/engine";
import type { InteractiveRollConfig } from "@/lib/rules/interactive-rolls";
import { makeCombatant } from "@/lib/rules/combat/factory";
import {
  buildCompanionCombatantsForParty,
  dedupeCombatantsByCompanion,
  type AnimalCompanionRecord,
} from "@/lib/rules/companions";
import { addCondition } from "@/lib/rules/conditions";
import { ceilingAt, elevationAt, footprintCells, footprintSupported, validateTerrainLayout } from "@/lib/rules/terrain";
import type { ArenaMap, CharacterBuild, CombatState, Combatant, HeroVitals, Position, Size } from "@/lib/rules/types";
import { adaptiveMonster, adaptiveRoster, DEFAULT_CAMPAIGN_SETTINGS, DIFFICULTIES } from "./adaptive";
import {
  applyStoryHeroVitalsToCombatant,
  JOURNEY_RESOURCES_VERSION,
  type JourneyResourcesVersion,
} from "./journey-resources";
import {
  applyCompanionDeathPenaltiesToCombatant,
  evaluateCompanionResurrectionPenalty,
} from "@/lib/rules/spells/p5-resurrection";
import type { StoryCompanionReturnState } from "./companion-return/types";
import type { CampaignChapter, CampaignEncounterSpec, CampaignSettings } from "./types";

export interface PlannedWolfUnit {
  templateId: "wolf" | "dire-wolf";
  name: string;
  hpOverride?: number;
  naturalArmorOverride?: number;
}

export interface PlannedEncounterUnit {
  templateId: string;
  variantCr?: number;
  miniId?:
    | "guardiao-kobold"
    | "lobo-alfa"
    | "capitao-orc"
    | "orc-arqueiro"
    | "guardiao-de-bronze"
    | "sineiro-corrompido"
    | "guardiao-do-abismo";
  name: string;
  hpOverride?: number;
  naturalArmorOverride?: number;
}

export interface CampaignEncounterPlan {
  encounterId: string;
  title: string;
  objective: string;
  units: PlannedEncounterUnit[];
  summaryLabel: string;
  difficultyLabel: string;
  seed: number;
  adaptive?: { version: 1; difficulty: CampaignSettings["difficulty"]; budget: number; spent: number; el: number };
}

/** Checkpoint plan schema v1: validates a saved roster before using it on retry. */
export function isSavedAdaptivePlan(raw: unknown): raw is CampaignEncounterPlan {
  if (!raw || typeof raw !== "object") return false;
  const p = raw as Partial<CampaignEncounterPlan>;
  if (!p.adaptive || p.adaptive.version !== 1 || !DIFFICULTIES.some(d=>d.id===p.adaptive?.difficulty) ||
      !Number.isFinite(p.adaptive.budget) || p.adaptive.budget <= 0 || !Number.isFinite(p.adaptive.spent) ||
      p.adaptive.spent <= 0 || !Number.isFinite(p.adaptive.el) || typeof p.encounterId !== "string" ||
      typeof p.title !== "string" || typeof p.objective !== "string" || typeof p.summaryLabel !== "string" ||
      typeof p.difficultyLabel !== "string" || !Number.isSafeInteger(p.seed) || !Array.isArray(p.units) ||
      p.units.length < 1 || p.units.length > 6) return false;
  if (!cryptRosterAllowed(p.encounterId, p.units)) return false;
  if (!bridgeRosterAllowed(p.encounterId, p.units)) return false;
  if (!forestRosterAllowed(p.encounterId, p.units)) return false;
  if (!gorgeRosterAllowed(p.encounterId, p.units)) return false;
  if (!towerRosterAllowed(p.encounterId, p.units)) return false;
  if (!aqueductRosterAllowed(p.encounterId, p.units)) return false;
  if (!cityRosterAllowed(p.encounterId, p.units)) return false;
  if (!bellRosterAllowed(p.encounterId, p.units)) return false;
  if (!abyssRosterAllowed(p.encounterId, p.units)) return false;
  const alphaIndices=p.units.flatMap((u,i)=>u?.miniId==="lobo-alfa"?[i]:[]);
  if(alphaIndices.length>1||(alphaIndices.length===1&&alphaIndices[0]!==0))return false;
  return p.units.every(u=>{
    if (!u || typeof u.name !== "string" || !["wolf","dire-wolf","goblin-1st-level-warrior","kobold-1st-level-warrior","hobgoblin-1st-level-warrior","human-warrior-skeleton","ghoul","orc-1st-level-warrior","monstrous-spider-small","monstrous-spider-medium","monstrous-spider-large","dire-bat","gargoyle","ogre","ochre-jelly","gelatinous-cube","human-commoner-zombie","spectre","human-warrior"].includes(u.templateId)) return false;
    if (["human-warrior-skeleton","ghoul","orc-1st-level-warrior","monstrous-spider-small","monstrous-spider-medium","monstrous-spider-large","dire-bat","gargoyle","ogre","ochre-jelly","gelatinous-cube","human-commoner-zombie","spectre","human-warrior"].includes(u.templateId) && u.variantCr === undefined) return false;
    if (u.miniId !== undefined && !(
      (u.miniId === "guardiao-kobold" && u.templateId === "kobold-1st-level-warrior" && !!u.variantCr && u.variantCr >= 1) ||
      (u.miniId === "lobo-alfa" && u.templateId === "wolf" && p.encounterId === "valdoria-ch01-wolves") ||
      (u.miniId === "capitao-orc" && u.templateId === "orc-1st-level-warrior" && p.encounterId === "valdoria-ch05-captain") ||
      (u.miniId === "orc-arqueiro" && u.templateId === "orc-1st-level-warrior" && (p.encounterId === "valdoria-ch08-orcs" || p.encounterId === "valdoria-ch08-ogre")) ||
      (u.miniId === "guardiao-de-bronze" && u.templateId === "ogre" && (p.encounterId === "valdoria-ch11-bronze" || p.encounterId === "valdoria-ch11-sineiro")) ||
      (u.miniId === "sineiro-corrompido" && u.templateId === "human-warrior" && p.encounterId === "valdoria-ch11-sineiro") ||
      (u.miniId === "guardiao-do-abismo" && u.templateId === "gelatinous-cube" && p.encounterId === "valdoria-ch12-guardian")
    )) return false;
    if (u.hpOverride !== undefined && (!Number.isFinite(u.hpOverride) || u.hpOverride <= 0)) return false;
    if (u.naturalArmorOverride !== undefined && (!Number.isFinite(u.naturalArmorOverride) || u.naturalArmorOverride < 0)) return false;
    try { return adaptiveMonster(u).hp > 0; } catch { return false; }
  });
}

/** Do not accept a crypt-only family in old saved plans, or any different leader/roster in the crypt. */
function cryptRosterAllowed(encounterId:string, units:PlannedEncounterUnit[]):boolean {
  const skeleton = (u:PlannedEncounterUnit)=>u?.templateId==="human-warrior-skeleton" && u.variantCr!==undefined;
  const ghoul = (u:PlannedEncounterUnit)=>u?.templateId==="ghoul" && u.variantCr!==undefined;
  if(encounterId==="valdoria-ch04-skeletons" || encounterId==="valdoria-camp-undead-watch") return units.every(skeleton);
  if(encounterId==="valdoria-ch04-ghouls") return ghoul(units[0]!) && units.slice(1).every(skeleton);
  if(encounterId==="valdoria-ch10-gate" || encounterId==="valdoria-ch10-spectres" || encounterId==="valdoria-ch12-shades" || encounterId==="valdoria-camp-cult-watch") return units.every(u=>u?.templateId!=="human-warrior-skeleton");
  return units.every(u=>u?.templateId!=="human-warrior-skeleton"&&u?.templateId!=="ghoul");
}

function bridgeRosterAllowed(encounterId:string, units:PlannedEncounterUnit[]):boolean {
  const orc = (u:PlannedEncounterUnit)=>u?.templateId==="orc-1st-level-warrior" && u.variantCr!==undefined;
  if(encounterId==="valdoria-ch05-camp" || encounterId==="valdoria-ch05-gallery" || encounterId==="valdoria-ch05-blockade" || encounterId==="valdoria-camp-orc-patrol") {
    return units.every(u => orc(u) && u.miniId === undefined);
  }
  if(encounterId==="valdoria-ch05-captain") {
    return orc(units[0]!) && units[0]!.miniId === "capitao-orc" && units.slice(1).every(u => orc(u) && u.miniId === undefined);
  }
  if(encounterId==="valdoria-ch08-orcs" || encounterId==="valdoria-ch08-ogre") {
    return units.every(u => u?.miniId !== "capitao-orc");
  }
  return units.every(u=>u?.templateId!=="orc-1st-level-warrior" && u?.miniId!=="capitao-orc");
}

function forestRosterAllowed(encounterId: string, units: PlannedEncounterUnit[]): boolean {
  const smallOrMed = (u: PlannedEncounterUnit) =>
    (u?.templateId === "monstrous-spider-small" || u?.templateId === "monstrous-spider-medium") &&
    u.variantCr !== undefined &&
    u.miniId === undefined;
  const weaver = (u: PlannedEncounterUnit) =>
    u?.templateId === "monstrous-spider-large" &&
    u.variantCr !== undefined &&
    u.miniId === undefined &&
    u.name === "A Tecelã das Raízes";
  if (
    encounterId === "valdoria-ch06-scouts" ||
    encounterId === "valdoria-ch06-rescue" ||
    encounterId === "valdoria-camp-spider-web"
  ) {
    return units.every(smallOrMed);
  }
  if (encounterId === "valdoria-ch06-predator") {
    return weaver(units[0]!) && units.slice(1).every(smallOrMed);
  }
  return units.every(
    (u) =>
      u?.templateId !== "monstrous-spider-small" &&
      u?.templateId !== "monstrous-spider-medium" &&
      u?.templateId !== "monstrous-spider-large",
  );
}

function gorgeRosterAllowed(encounterId: string, units: PlannedEncounterUnit[]): boolean {
  const bat = (u: PlannedEncounterUnit) =>
    u?.templateId === "dire-bat" && u.variantCr !== undefined && u.miniId === undefined;
  const garg = (u: PlannedEncounterUnit) =>
    u?.templateId === "gargoyle" && u.variantCr !== undefined && u.miniId === undefined;
  if (encounterId === "valdoria-ch07-bats" || encounterId === "valdoria-camp-bat-roost") {
    return units.every(bat);
  }
  if (encounterId === "valdoria-ch07-gargoyles" || encounterId === "valdoria-camp-ruin-sentinel") {
    return (
      garg(units[0]!) &&
      units[0]!.name === "Sentinela da Garganta" &&
      units.slice(1).every((u) => garg(u) || bat(u))
    );
  }
  return units.every((u) => u?.templateId !== "dire-bat" && u?.templateId !== "gargoyle");
}

function towerRosterAllowed(encounterId: string, units: PlannedEncounterUnit[]): boolean {
  const towerOrc = (u: PlannedEncounterUnit) =>
    u?.templateId === "orc-1st-level-warrior" &&
    u.variantCr !== undefined &&
    (u.miniId === undefined || u.miniId === "orc-arqueiro");
  const rachaPedra = (u: PlannedEncounterUnit) =>
    u?.templateId === "ogre" &&
    u.variantCr !== undefined &&
    u.miniId === undefined &&
    u.name === "Racha-Pedra";
  if (encounterId === "valdoria-ch08-orcs") {
    return units.every(towerOrc);
  }
  if (encounterId === "valdoria-ch08-ogre") {
    return rachaPedra(units[0]!) && units.slice(1).every(towerOrc);
  }
  if (encounterId === "valdoria-ch11-bronze" || encounterId === "valdoria-ch11-sineiro") {
    return units.every((u) => u?.miniId !== "orc-arqueiro" && (u?.templateId !== "ogre" || u?.miniId === "guardiao-de-bronze"));
  }
  return units.every((u) => u?.templateId !== "ogre" && u?.miniId !== "orc-arqueiro");
}

function aqueductRosterAllowed(encounterId: string, units: PlannedEncounterUnit[]): boolean {
  const ochre = (u: PlannedEncounterUnit) =>
    u?.templateId === "ochre-jelly" && u.variantCr !== undefined && u.miniId === undefined;
  const cube = (u: PlannedEncounterUnit) =>
    u?.templateId === "gelatinous-cube" &&
    u.variantCr !== undefined &&
    u.miniId === undefined &&
    u.name === "Cubo do Reservatório";
  if (encounterId === "valdoria-ch09-ochre") {
    return units.every(ochre);
  }
  if (encounterId === "valdoria-ch09-cube") {
    return cube(units[0]!) && units.slice(1).every(ochre);
  }
  if (encounterId === "valdoria-ch12-guardian") {
    return units.every((u) => u?.templateId !== "ochre-jelly" && (u?.templateId !== "gelatinous-cube" || u?.miniId === "guardiao-do-abismo"));
  }
  return units.every((u) => u?.templateId !== "ochre-jelly" && u?.templateId !== "gelatinous-cube");
}

function cityRosterAllowed(encounterId: string, units: PlannedEncounterUnit[]): boolean {
  const zombie = (u: PlannedEncounterUnit) =>
    u?.templateId === "human-commoner-zombie" && u.variantCr !== undefined && u.miniId === undefined;
  const ghoul = (u: PlannedEncounterUnit) =>
    u?.templateId === "ghoul" && u.variantCr !== undefined && u.miniId === undefined;
  const spectre = (u: PlannedEncounterUnit) =>
    u?.templateId === "spectre" &&
    u.variantCr !== undefined &&
    u.miniId === undefined &&
    u.name === "Espectro do Campanário";
  if (encounterId === "valdoria-ch10-gate" || encounterId === "valdoria-camp-cult-watch") {
    return units.every((u) => zombie(u) || ghoul(u));
  }
  if (encounterId === "valdoria-ch10-spectres") {
    return spectre(units[0]!) && units.slice(1).every((u) => zombie(u) || ghoul(u));
  }
  if (encounterId === "valdoria-ch12-shades" || encounterId === "valdoria-ch12-guardian") {
    return units.every((u) => u?.templateId !== "human-commoner-zombie");
  }
  return units.every((u) => u?.templateId !== "human-commoner-zombie" && u?.templateId !== "spectre");
}

function bellRosterAllowed(encounterId: string, units: PlannedEncounterUnit[]): boolean {
  const bronze = (u: PlannedEncounterUnit) =>
    u?.templateId === "ogre" && u.variantCr !== undefined && u.miniId === "guardiao-de-bronze";
  const sineiro = (u: PlannedEncounterUnit) =>
    u?.templateId === "human-warrior" &&
    u.variantCr !== undefined &&
    u.miniId === "sineiro-corrompido" &&
    u.name === "Odran, o Último Sineiro";
  if (encounterId === "valdoria-ch11-bronze") {
    return units.every(bronze);
  }
  if (encounterId === "valdoria-ch11-sineiro") {
    return sineiro(units[0]!) && units.slice(1).every(bronze);
  }
  return units.every((u) => u?.miniId !== "guardiao-de-bronze" && u?.miniId !== "sineiro-corrompido");
}

function abyssRosterAllowed(encounterId: string, units: PlannedEncounterUnit[]): boolean {
  const shade = (u: PlannedEncounterUnit) =>
    u?.templateId === "spectre" && u.variantCr !== undefined && u.miniId === undefined;
  const ghoul = (u: PlannedEncounterUnit) =>
    u?.templateId === "ghoul" && u.variantCr !== undefined && u.miniId === undefined;
  const guardian = (u: PlannedEncounterUnit) =>
    u?.templateId === "gelatinous-cube" &&
    u.variantCr !== undefined &&
    u.miniId === "guardiao-do-abismo" &&
    u.name === "Guardião do Abismo";
  if (encounterId === "valdoria-ch12-shades") {
    return shade(units[0]!) && units.slice(1).every((u) => shade(u) || ghoul(u));
  }
  if (encounterId === "valdoria-ch12-guardian") {
    return guardian(units[0]!) && units.slice(1).every(shade);
  }
  return units.every((u) => u?.miniId !== "guardiao-do-abismo");
}

function canPlaceFootprint(
  map: ArenaMap,
  anchor: Position,
  size: Size,
  occupied: ReadonlySet<string>,
): boolean {
  const cells = footprintCells(anchor, size);
  for (const cell of cells) {
    if (!inBounds(cell, map.width, map.height)) return false;
    const key = posKey(cell);
    if (occupied.has(key)) return false;
  }
  return footprintSupported(map, anchor, size);
}

export interface LayoutValidationResult {
  valid: boolean;
  errors: string[];
}

function posKey(pos: Position): string {
  return `${pos.x},${pos.y}`;
}

function inBounds(pos: Position, width: number, height: number): boolean {
  return (
    Number.isInteger(pos.x) &&
    Number.isInteger(pos.y) &&
    pos.x >= 0 &&
    pos.x < width &&
    pos.y >= 0 &&
    pos.y < height
  );
}

function reachableCells(start: Position, width: number, height: number, walls: Set<string>): Set<string> {
  const visited = new Set<string>();
  const queue: Position[] = [start];
  visited.add(posKey(start));
  const dirs = [
    { x: 1, y: 0 },
    { x: -1, y: 0 },
    { x: 0, y: 1 },
    { x: 0, y: -1 },
  ];
  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const dir of dirs) {
      const next = { x: current.x + dir.x, y: current.y + dir.y };
      const key = posKey(next);
      if (!inBounds(next, width, height) || walls.has(key) || visited.has(key)) continue;
      visited.add(key);
      queue.push(next);
    }
  }
  return visited;
}

export function validateEncounterLayout(spec: CampaignEncounterSpec): LayoutValidationResult {
  const errors: string[] = [];
  const { width, height, walls } = spec.map;
  const wallSet = new Set(walls);

  const arenaMap: ArenaMap = {
    width,
    height,
    walls,
    ...(spec.map.transparentWalls?.length ? { transparentWalls: spec.map.transparentWalls } : {}),
    ...(spec.map.visionWalls?.length ? { visionWalls: spec.map.visionWalls } : {}),
    ...(spec.map.terrainLayout ? { terrainLayout: spec.map.terrainLayout } : {}),
    ...(spec.map.ceilingFeet !== undefined ? { ceilingFeet: spec.map.ceilingFeet } : {}),
  };
  for (const err of validateTerrainLayout(arenaMap)) {
    errors.push(err);
  }

  for (const wall of walls) {
    const [x, y] = wall.split(",").map(Number);
    if (!inBounds({ x, y }, width, height)) {
      errors.push(`Obstáculo fora do mapa: ${wall}`);
    }
  }

  for (const zone of spec.map.initialZones ?? []) {
    for (const cell of zone.cells) {
      const [x, y] = cell.split(",").map(Number);
      if (!inBounds({ x, y }, width, height)) {
        errors.push(`Zona ${zone.id} fora do mapa: ${cell}`);
      } else if (wallSet.has(cell)) {
        errors.push(`Zona ${zone.id} sobre obstáculo: ${cell}`);
      }
    }
  }

  const occupied = new Set<string>();
  const checkSpawns = (label: string, spawns: Position[], trackOccupied = true) => {
    if (spawns.length === 0) {
      errors.push(`Lista de spawns vazia para ${label}`);
      return;
    }
    const localSeen = new Set<string>();
    for (const pos of spawns) {
      const key = posKey(pos);
      if (!inBounds(pos, width, height)) {
        errors.push(`Spawn fora do mapa (${label}): ${key}`);
      }
      if (wallSet.has(key)) {
        errors.push(`Spawn sobre obstáculo (${label}): ${key}`);
      }
      if (!footprintSupported(arenaMap, pos, "medium")) {
        errors.push(`Spawn sobre superfície bloqueada (${label}): ${key}`);
      }
      if (localSeen.has(key) || (trackOccupied && occupied.has(key))) {
        errors.push(`Spawn duplicado ou sobreposto (${label}): ${key}`);
      }
      localSeen.add(key);
      if (trackOccupied) occupied.add(key);
    }
  };

  checkSpawns("grupo", spec.partySpawns, true);
  checkSpawns("inimigos", spec.enemySpawns, true);
  for (const [eventId, altSpawns] of Object.entries(spec.partySpawnsByEvent ?? {})) {
    checkSpawns(`grupo:${eventId}`, altSpawns, false);
  }

  if (errors.length === 0 && spec.partySpawns[0]) {
    const reachable = reachableCells(spec.partySpawns[0], width, height, wallSet);
    const allSpawns = [
      ...spec.partySpawns,
      ...spec.enemySpawns,
      ...Object.values(spec.partySpawnsByEvent ?? {}).flat(),
    ];
    for (const pos of allSpawns) {
      if (!reachable.has(posKey(pos))) {
        errors.push(`Spawn isolado sem caminho livre: ${posKey(pos)}`);
      }
    }
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Calcula deterministicamente a matilha de lobos do Capítulo 1 de acordo com
 * o tamanho e o nível médio do grupo, mantendo o encontro justo no nível 1.
 */
export function planChapter01Wolves(party: CharacterBuild[]): PlannedWolfUnit[] {
  const clamped = party.slice(0, MAX_PARTY_SIZE);
  const count = Math.max(1, clamped.length);
  const avgLevel = Math.max(
    1,
    Math.round(clamped.reduce((sum, hero) => sum + Math.max(1, hero.level), 0) / count),
  );

  // Grupo de nível 3+ recebe reforço temático sem perder o foco na matilha da estrada.
  if (avgLevel >= 3) {
    const pack: PlannedWolfUnit[] = [
      { templateId: "dire-wolf", name: "Lobo Atroz da Matilha" },
      { templateId: "wolf", name: "Lobo Caçador 1" },
    ];
    if (count >= 3) pack.push({ templateId: "wolf", name: "Lobo Caçador 2" });
    if (count >= 5) pack.push({ templateId: "wolf", name: "Lobo Batedor 3" });
    return pack;
  }

  // Nível 2: matilha completa de lobos SRD
  if (avgLevel === 2) {
    if (count === 1) return [{ templateId: "wolf", name: "Lobo da Estrada" }];
    if (count <= 3) {
      return [
        { templateId: "wolf", name: "Lobo Alfa da Estrada" },
        { templateId: "wolf", name: "Lobo Batedor" },
      ];
    }
    return [
      { templateId: "wolf", name: "Lobo Alfa da Estrada" },
      { templateId: "wolf", name: "Lobo Caçador" },
      { templateId: "wolf", name: "Lobo Batedor" },
    ];
  }

  // Nível 1 (padrão do Capítulo 1: "A caravana perdida")
  if (count === 1) {
    return [
      {
        templateId: "wolf",
        name: "Lobo Faminto",
        hpOverride: 9,
        naturalArmorOverride: 1,
      },
    ];
  }

  if (count === 2) {
    return [
      { templateId: "wolf", name: "Lobo da Estrada" },
      {
        templateId: "wolf",
        name: "Lobo Faminto",
        hpOverride: 8,
        naturalArmorOverride: 1,
      },
    ];
  }

  if (count <= 4) {
    return [
      { templateId: "wolf", name: "Lobo Alfa da Estrada" },
      { templateId: "wolf", name: "Lobo Batedor" },
    ];
  }

  return [
    { templateId: "wolf", name: "Lobo Alfa da Estrada" },
    { templateId: "wolf", name: "Lobo Caçador" },
    { templateId: "wolf", name: "Lobo Batedor" },
  ];
}

export function deterministicEncounterSeed(
  baseSeed: number,
  party: CharacterBuild[],
  attempt = 1,
): number {
  let hash = baseSeed >>> 0;
  for (const hero of party) {
    const token = `${hero.id}:${hero.classId}:${hero.level}`;
    for (let i = 0; i < token.length; i += 1) {
      hash = (Math.imul(hash, 31) + token.charCodeAt(i)) >>> 0;
    }
  }
  hash = (Math.imul(hash, 17) + Math.max(1, attempt)) >>> 0;
  return (hash % 89999) + 10000;
}

/** Pequenos encontros do Capítulo 2 proporcionais ao grupo, preservando as fichas SRD. */
export function planMillUnits(strategy: CampaignEncounterSpec["rosterStrategy"], party: CharacterBuild[]): PlannedEncounterUnit[] {
  const count = Math.min(MAX_PARTY_SIZE, Math.max(1, party.length));
  const avg = Math.max(1, Math.round(party.reduce((sum, hero) => sum + hero.level, 0) / count));
  if (strategy === "undead-abyss-shades" || strategy === "boss-abyss-guardian") {
    const guardian = strategy === "boss-abyss-guardian";
    const units: PlannedEncounterUnit[] = guardian
      ? [{ templateId: "gelatinous-cube", variantCr: 6, miniId: "guardiao-do-abismo", name: "Guardião do Abismo" }]
      : [{ templateId: "spectre", variantCr: 4, name: "Espectro da Fenda" }];
    const n = guardian ? (count <= 3 ? 1 : 2) : Math.min(4, Math.max(1, count));
    for (let i = units.length; i < n; i++) {
      units.push({
        templateId: guardian ? "spectre" : i % 2 === 1 ? "ghoul" : "spectre",
        variantCr: guardian ? 3 : 2,
        name: `${guardian || i % 2 === 0 ? "Espectro da Fenda" : "Carniçal da Fenda"} ${i + 1}`,
      });
    }
    return units;
  }
  if (strategy === "constructs-bell-bronze" || strategy === "boss-bell-sineiro") {
    const sineiro = strategy === "boss-bell-sineiro";
    const units: PlannedEncounterUnit[] = sineiro
      ? [{ templateId: "human-warrior", variantCr: 4, miniId: "sineiro-corrompido", name: "Odran, o Último Sineiro" }]
      : [];
    const n = sineiro ? (count <= 1 ? 1 : Math.min(3, count)) : Math.min(3, Math.max(1, count));
    for (let i = units.length; i < n; i++) {
      units.push({
        templateId: "ogre",
        variantCr: 3,
        miniId: "guardiao-de-bronze",
        name: `${sineiro ? "Autômato da Câmara" : "Guardião de Bronze"} ${i + 1}`,
      });
    }
    return units;
  }
  if (strategy === "undead-city-gate" || strategy === "undead-city-spectres") {
    const spectres = strategy === "undead-city-spectres";
    const units: PlannedEncounterUnit[] = spectres
      ? [{ templateId: "spectre", variantCr: 4, name: "Espectro do Campanário" }]
      : [{ templateId: "ghoul", variantCr: 2, name: "Carniçal da Barricada" }];
    const n = Math.min(5, Math.max(1, count));
    for (let i = units.length; i < n; i++) {
      units.push({ templateId: "human-commoner-zombie", variantCr: 1, name: `Zumbi da Praça ${i + 1}` });
    }
    return units;
  }
  if (strategy === "oozes-aqueduct-ochre" || strategy === "oozes-aqueduct-cube") {
    const cube = strategy === "oozes-aqueduct-cube";
    const units: PlannedEncounterUnit[] = cube
      ? [{ templateId: "gelatinous-cube", variantCr: 3, name: "Cubo do Reservatório" }]
      : [];
    const n = cube ? 1 : Math.min(3, Math.max(1, count));
    for (let i = units.length; i < n; i++) {
      units.push({ templateId: "ochre-jelly", variantCr: 3, name: `Gelatina Ocre ${i + 1}` });
    }
    return units;
  }
  if (strategy === "orcs-tower-courtyard" || strategy === "ogre-tower-boss") {
    const ogre = strategy === "ogre-tower-boss";
    const units: PlannedEncounterUnit[] = ogre
      ? [{ templateId: "ogre", variantCr: 3, name: "Racha-Pedra" }]
      : [];
    const n = Math.min(5, Math.max(1, count));
    for (let i = units.length; i < n; i++) {
      units.push({
        templateId: "orc-1st-level-warrior",
        variantCr: 1,
        ...(i === 1 ? { miniId: "orc-arqueiro" as const } : {}),
        name: `${i === 1 ? "Orc Arqueiro" : "Orc da Fortaleza"} ${i + 1}`,
      });
    }
    return units;
  }
  if (strategy === "bats-gorge-swarm" || strategy === "gargoyles-gorge-sentinels") {
    const sentinels = strategy === "gargoyles-gorge-sentinels";
    const units: PlannedEncounterUnit[] = sentinels
      ? [{ templateId: "gargoyle", variantCr: 4, name: "Sentinela da Garganta" }]
      : [];
    const n = Math.min(4, Math.max(1, count));
    for (let i = units.length; i < n; i++) {
      units.push({
        templateId: sentinels && i % 2 === 0 ? "gargoyle" : "dire-bat",
        variantCr: 2,
        name: `${sentinels && i % 2 === 0 ? "Gárgula Vigia" : "Morcego Atroz dos Ecos"} ${i + 1}`,
      });
    }
    return units;
  }
  if (strategy.startsWith("spiders-forest-")) {
    const predator = strategy === "spiders-forest-predator";
    const rescue = strategy === "spiders-forest-rescue";
    const units: PlannedEncounterUnit[] = predator
      ? [{ templateId: "monstrous-spider-large", variantCr: 2, name: "A Tecelã das Raízes" }]
      : [];
    const n = Math.min(5, Math.max(1, count));
    for (let i = units.length; i < n; i++) {
      const isSmall = predator ? i % 2 === 1 : i > 0 && i % 2 === 0;
      units.push({
        templateId: isSmall ? "monstrous-spider-small" : "monstrous-spider-medium",
        variantCr: isSmall ? 0.5 : 1,
        name: `${isSmall ? (rescue ? "Rastreadora do Abrigo" : "Rastreadora das Raízes") : predator ? "Caçadora da Teia" : rescue ? "Tecelã do Abrigo" : "Aranha Batedora"} ${i + 1}`,
      });
    }
    return units;
  }
  if (strategy.startsWith("orcs-bridge-")) {
    const captain = strategy === "orcs-bridge-captain";
    const scout = strategy === "orcs-bridge-gallery" || strategy === "orcs-bridge-camp";
    const units: PlannedEncounterUnit[] = captain
      ? [{ templateId: "orc-1st-level-warrior", variantCr: 1, miniId: "capitao-orc", name: "Capitão Orc" }]
      : [];
    const n = Math.min(6, Math.max(1, count));
    const role = scout ? "Orc Batedor" : captain ? "Orc da Guarda" : "Orc Guerreiro";
    for (let i = units.length; i < n; i++) {
      units.push({ templateId: "orc-1st-level-warrior", variantCr: 0.5, name: `${role} ${i + 1}` });
    }
    return units;
  }
  if(strategy.startsWith("undead-crypt-")) {
    const ghoul = strategy === "undead-crypt-ghouls";
    const units:PlannedEncounterUnit[] = ghoul?[{templateId:"ghoul",variantCr:0.5,name:"Carniçal da cripta"}]:[];
    const n = Math.min(6,Math.max(1,count));
    for(let i=units.length;i<n;i++)units.push({templateId:"human-warrior-skeleton",variantCr:1/3,name:"Esqueleto da vigília "+(i+1)});
    return units;
  }
  if (strategy.startsWith("kobolds-copper-")) {
    const leader = strategy === "kobolds-copper-guardian" ? { templateId: "kobold-1st-level-warrior", name: "Guardião Kobold", variantCr: 1, miniId: "guardiao-kobold" as const } :
      strategy === "kobolds-copper-ronda" ? {templateId:"kobold-1st-level-warrior",name:"Contramestre Kobold",variantCr:1} : null;
    const n = Math.min(6, Math.max(1, count + (avg >= 3 ? 1 : 0)));
    const helpers = Array.from({length:leader ? Math.max(0,n-1) : n}, (_,i)=>({templateId:"kobold-1st-level-warrior",name:`Kobold Lanceiro ${i+1}`}));
    return leader ? [leader,...helpers] : helpers;
  }
  const goblin = (i: number): PlannedEncounterUnit => ({ templateId: "goblin-1st-level-warrior", name: `Goblin Batedor ${i}` });
  if (strategy === "goblins-mill-ambush") {
    const n = Math.min(6, Math.max(1, count + (avg >= 3 ? 1 : 0)));
    return Array.from({ length: n }, (_, i) => goblin(i + 1));
  }
  if (strategy === "goblins-mill-rescue") {
    const kobold: PlannedEncounterUnit = { templateId: "kobold-1st-level-warrior", name: "Kobold Guarda" };
    return [kobold, ...Array.from({ length: Math.min(5, Math.floor(count / 2) + (avg >= 3 ? 1 : 0)) }, (_, i) => goblin(i + 1))];
  }
  const capataz: PlannedEncounterUnit = { templateId: "hobgoblin-1st-level-warrior", name: "Hobgoblin Capataz" };
  const guards = Math.min(5, Math.max(0, count - 1 + (avg >= 3 ? 1 : 0)));
  return [capataz, ...Array.from({ length: guards }, (_, i) => ({ ...goblin(i + 1), name: `Goblin Guarda ${i + 1}` }))];
}
export function planCampaignEncounter(
  chapter: CampaignChapter,
  party: CharacterBuild[],
  attempt = 1,
  encounterOverride?: CampaignEncounterSpec,
  settings?: CampaignSettings,
): CampaignEncounterPlan {
  const spec = encounterOverride ?? chapter.encounter;
  if (!spec) {
    throw new Error(`Capítulo ${chapter.id} não possui encontro jogável.`);
  }
  const wolves = spec.rosterStrategy === "wolves-caravan-ch01";
  const legacy = (wolves ? planChapter01Wolves(party) : planMillUnits(spec.rosterStrategy, party)).slice(0, spec.enemySpawns.length);
  const effectiveSettings =
    settings ??
    (spec.rosterStrategy.startsWith("undead-crypt-") ||
    spec.rosterStrategy.startsWith("orcs-bridge-") ||
    spec.rosterStrategy.startsWith("spiders-forest-") ||
    spec.rosterStrategy === "bats-gorge-swarm" ||
    spec.rosterStrategy === "gargoyles-gorge-sentinels" ||
    spec.rosterStrategy === "orcs-tower-courtyard" ||
    spec.rosterStrategy === "ogre-tower-boss" ||
    spec.rosterStrategy === "oozes-aqueduct-ochre" ||
    spec.rosterStrategy === "oozes-aqueduct-cube" ||
    spec.rosterStrategy === "undead-city-gate" ||
    spec.rosterStrategy === "undead-city-spectres" ||
    spec.rosterStrategy === "constructs-bell-bronze" ||
    spec.rosterStrategy === "boss-bell-sineiro" ||
    spec.rosterStrategy === "undead-abyss-shades" ||
    spec.rosterStrategy === "boss-abyss-guardian"
      ? DEFAULT_CAMPAIGN_SETTINGS
      : undefined);
  const adaptive = effectiveSettings ? adaptiveRoster(spec, party, effectiveSettings, legacy) : undefined;
  const units = adaptive?.units ?? legacy;
  const count = units.length;
  const summaryLabel =
    count === 1
      ? `1 ${units[0]!.name}`
      : `${count} ${wolves ? "lobos" : "inimigos"} (${units.map((unit) => unit.name).join(", ")})`;
  const difficultyLabel =
    party.length <= 2
      ? "Equilibrado para grupo reduzido"
      : party.length <= 4
        ? "Equilibrado para grupo padrão"
        : wolves ? "Matilha reforçada para grupo numeroso" : "Guardas reforçados para grupo numeroso";

  return {
    encounterId: spec.id,
    title: spec.title,
    objective: spec.objective,
    units,
    summaryLabel,
    difficultyLabel: adaptive && effectiveSettings ? `${DIFFICULTIES.find(d=>d.id===effectiveSettings.difficulty)?.label} · NE estimado ${adaptive.el}` : difficultyLabel,
    ...(adaptive && effectiveSettings ? { adaptive: {version:1, difficulty:effectiveSettings.difficulty, budget:adaptive.budget, spent:adaptive.spent, el:adaptive.el} as const } : {}),
    seed: deterministicEncounterSeed(spec.baseSeed, party, attempt),
  };
}

function buildEncounterCombatant(
  unit: PlannedEncounterUnit,
  index: number,
  position: Position,
  encounterId: string,
): Combatant {
  const def = adaptiveMonster(unit);
  const attacks = (
    unit.miniId === "guardiao-kobold" || unit.miniId === "capitao-orc"
      ? def.attacks.filter((a) => a.kind === "melee")
      : def.attacks
  ).map((attack) => ({
    ...attack,
    name: attack.name === "Bite" ? "Mordida" : attack.name,
  }));
  const attackIds = new Set(attacks.map((a) => a.id));
  const naturalSlots = def.naturalSlots?.filter((slot) => attackIds.has(slot.attackId));
  const abilitiesSpec = def.abilitiesSpec?.filter(
    (spec) => !spec.attackIds || spec.attackIds.some((id) => attackIds.has(id)),
  );
  const combatant = makeCombatant({
    id: `${encounterId}-enemy-${index + 1}`,
    name: unit.name,
    team: "monsters",
    kind: "monster",
    miniId: unit.miniId ?? def.id,
    templateId: def.id,
    hitDiceText: def.hitDice,
    specialQualitiesText: def.specialQualitiesText,
    position,
    abilities: def.abilities,
    hp: unit.hpOverride ?? def.hp,
    bab: def.bab,
    attacks,
    size: def.size,
    armorBonus: def.armorBonus,
    shieldBonus: def.shieldBonus,
    naturalArmor: unit.naturalArmorOverride ?? def.naturalArmor,
    speed: def.speed,
    flySpeed: def.flySpeed,
    flyManeuverability: def.flyManeuverability,
    reachFeet: def.reachFeet || 5,
    intelligence: def.intelligence,
    cr: def.cr,
    damageReduction: def.damageReduction,
    damageReductionBypass: def.damageReductionBypass,
    spellResistance: def.spellResistance,
    undead: def.undead,
    construct: def.construct,
    swarm: def.swarm,
    amorphous: def.amorphous,
    allAroundVision: def.allAroundVision,
    critImmune: def.critImmune,
    creatureType: def.type,
    naturalSlots,
    abilitiesSpec,
    tacticalProfile: def.tacticalProfile,
    grappleBonus: def.grappleBonus,
    tripStabilityBonus: def.tripStabilityBonus,
    incorporeal: def.incorporeal,
    extraStandardPerRound: def.extraStandardPerRound,
    damageImmunities: def.damageImmunities,
    damageVulnerabilities: def.damageVulnerabilities,
    damageResistances: def.damageResistances,
  });
  combatant.saves = { ...def.saves };
  combatant.facing = 270;
  return combatant;
}

export function buildCampaignChapterCombat(input: {
  chapter: CampaignChapter;
  party: CharacterBuild[];
  partyVitals?: Record<string, HeroVitals>;
  journeyResourcesVersion?: JourneyResourcesVersion;
  companions?: readonly AnimalCompanionRecord[];
  companionReturnState?: StoryCompanionReturnState;
  attempt?: number;
  encounter?: CampaignEncounterSpec;
  settings?: CampaignSettings;
  planOverride?: CampaignEncounterPlan;
  partyPositionsOverride?: Record<string, { position: Position; facing: number; prone?: boolean }>;
  enemyPositionsOverride?: Position[];
  activeEvents?: readonly string[];
  interactiveRolls?: InteractiveRollConfig;
  storyMode?: "story-solo" | "story-coop";
  dragonshapeClock?: CombatState["dragonshapeClock"];
}): { combat: CombatState; plan: CampaignEncounterPlan; warnings: string[] } {
  const spec = input.encounter ?? input.chapter.encounter;
  if (!spec) {
    throw new Error(`Capítulo ${input.chapter.id} está bloqueado ou sem encontro.`);
  }
  if (input.party.length === 0) {
    throw new Error("Selecione ao menos um personagem para iniciar o capítulo.");
  }
  const layout = validateEncounterLayout(spec);
  if (!layout.valid) {
    throw new Error(`Layout inválido para ${spec.id}: ${layout.errors.join("; ")}`);
  }

  const chosenParty = input.party.slice(0, Math.min(MAX_PARTY_SIZE, spec.partySpawns.length));
  const plan = input.planOverride ?? planCampaignEncounter(input.chapter, chosenParty, input.attempt ?? 1, spec, input.settings);
  if (
    plan.encounterId !== spec.id ||
    plan.units.length < 1 ||
    plan.units.length > spec.enemySpawns.length ||
    !cryptRosterAllowed(spec.id, plan.units) ||
    !bridgeRosterAllowed(spec.id, plan.units) ||
    !forestRosterAllowed(spec.id, plan.units) ||
    !gorgeRosterAllowed(spec.id, plan.units) ||
    !towerRosterAllowed(spec.id, plan.units) ||
    !aqueductRosterAllowed(spec.id, plan.units) ||
    !cityRosterAllowed(spec.id, plan.units) ||
    !bellRosterAllowed(spec.id, plan.units) ||
    !abyssRosterAllowed(spec.id, plan.units)
  ) {
    throw new Error("Plano de encontro inválido.");
  }

  const eventSpawns =
    !input.partyPositionsOverride && spec.partySpawnsByEvent && input.activeEvents?.length
      ? Object.entries(spec.partySpawnsByEvent).find(([eventId]) => input.activeEvents!.includes(eventId))?.[1]
      : undefined;
  const resolvedPartySpawns =
    eventSpawns && eventSpawns.length >= chosenParty.length ? eventSpawns : spec.partySpawns;

  const partyCombatants = chosenParty.map((build, index) => {
    const override = input.partyPositionsOverride?.[build.id];
    const hero = combatantFromBuild(build, override ? { ...override.position } : resolvedPartySpawns[index]!);
    hero.facing = override ? override.facing : 90;
    const vitals = input.partyVitals?.[build.id];
    applyStoryHeroVitalsToCombatant(hero, vitals, {
      journeyResourcesVersion: input.journeyResourcesVersion,
    });
    if (override?.prone && hero.hp > -10 && !hero.conditions.includes("dead")) {
      addCondition(hero, "prone");
    }
    return hero;
  });
  // No modo contínuo (journeyResourcesVersion === 1), jamais inventar ressurreição artificial a 1 PV.
  // Mantém o fallback apenas para chamadas legadas sem journeyResourcesVersion.
  if (
    input.journeyResourcesVersion !== JOURNEY_RESOURCES_VERSION &&
    partyCombatants.length > 0 &&
    partyCombatants.every((hero) => hero.hp <= 0)
  ) {
    const lead = partyCombatants[0]!;
    lead.hp = 1;
    lead.conditions = lead.conditions.filter(
      (cond) => cond !== "dying" && cond !== "stable" && cond !== "disabled" && cond !== "unconscious",
    );
  }

  const arenaMap: ArenaMap = {
    width: spec.map.width,
    height: spec.map.height,
    walls: [...spec.map.walls],
    ...(spec.map.transparentWalls?.length ? { transparentWalls: [...spec.map.transparentWalls] } : {}),
    ...(spec.map.visionWalls?.length ? { visionWalls: [...spec.map.visionWalls] } : {}),
    ...(spec.map.terrainLayout ? { terrainLayout: structuredClone(spec.map.terrainLayout) } : {}),
    ...(spec.map.ceilingFeet !== undefined ? { ceilingFeet: spec.map.ceilingFeet } : {}),
    background: spec.map.background,
    scenarioName: spec.map.scenarioName,
  };
  const occupied = new Set<string>([
    ...spec.map.walls,
    ...partyCombatants.flatMap((c) => footprintCells(c.position, c.size).map(posKey)),
  ]);
  const enemyPool = input.enemyPositionsOverride?.length
    ? [...input.enemyPositionsOverride, ...spec.enemySpawns]
    : spec.enemySpawns;
  const monsters = plan.units.map((unit, index) => {
    const def = adaptiveMonster(unit);
    let pos = enemyPool[index] ?? spec.enemySpawns[index]!;
    if (!canPlaceFootprint(arenaMap, pos, def.size, occupied)) {
      const alt = enemyPool.find((cand) => canPlaceFootprint(arenaMap, cand, def.size, occupied));
      if (alt) {
        pos = alt;
      } else {
        outer: for (let y = 0; y < spec.map.height; y += 1) {
          for (let x = spec.map.width - 1; x >= 0; x -= 1) {
            if (canPlaceFootprint(arenaMap, { x, y }, def.size, occupied)) {
              pos = { x, y };
              break outer;
            }
          }
        }
      }
    }
    for (const cell of footprintCells(pos, def.size)) {
      occupied.add(posKey(cell));
    }
    const combatant = buildEncounterCombatant(unit, index, { ...pos }, spec.id);
    const requestedElev = spec.enemyInitialElevationFeet?.[index];
    if (
      typeof requestedElev === "number" &&
      requestedElev > 0 &&
      def.flySpeed &&
      def.flyManeuverability
    ) {
      const cells = footprintCells(pos, def.size);
      const minFloor = Math.max(...cells.map((c) => elevationAt(arenaMap, c)));
      const maxCeil = Math.min(...cells.map((c) => ceilingAt(arenaMap, c)));
      const verticalHeight = def.size === "large" ? 10 : 5;
      const safeElev = Math.min(requestedElev, maxCeil - verticalHeight);
      if (safeElev > minFloor) {
        combatant.flight = {
          schemaVersion: 1,
          mode: "flying",
          elevationFeet: safeElev,
          headingDeg: 270,
          sourceKind: "natural",
          sourceId: "natural",
          forwardMovedThisTurnFeet: 0,
          levelFeetSinceDescent: 0,
          straightFeetSinceTurn: 10,
        };
      }
    }
    return combatant;
  });

  const companionBuilt = buildCompanionCombatantsForParty({
    partyCombatants,
    ownerBuilds: chosenParty,
    companions: input.companions ?? [],
    map: arenaMap,
    extraOccupied: occupied,
  });
  const ownerFacingById = new Map(partyCombatants.map((h) => [h.id, h.facing ?? 90]));
  const ownerBuildById = new Map(chosenParty.map((b) => [b.id, b]));
  const compRecordById = new Map((input.companions ?? []).map((c) => [c.id, c]));
  const penalizedCompanions = companionBuilt.companions.map((comp) => {
    const ownerFacing = comp.companionMeta
      ? ownerFacingById.get(comp.companionMeta.ownerCombatantId)
      : undefined;
    comp.facing = ownerFacing ?? 90;
    const compId = comp.companionMeta?.companionId;
    const meta = compId ? input.companionReturnState?.deathMetadataByCompanionId?.[compId] : undefined;
    if (!compId || !meta || ((meta.deathLostHd ?? 0) <= 0 && (meta.deathLostCon ?? 0) <= 0)) {
      return comp;
    }
    const record = compRecordById.get(compId);
    const owner = record ? ownerBuildById.get(record.ownerEntityId) : undefined;
    if (!record || !owner) return comp;
    const currentPenalty = evaluateCompanionResurrectionPenalty({
      ownerBuild: owner,
      companion: record,
      deathMetadata: meta,
      spellId: "true-resurrection",
    });
    const applied = applyCompanionDeathPenaltiesToCombatant(comp, currentPenalty);
    applied.hp = Math.min(applied.maxHp, record.vitals.currentHp);
    return applied;
  });
  const fullParty = dedupeCombatantsByCompanion([
    ...partyCombatants,
    ...penalizedCompanions,
  ]);

  const maxStoryRestEpoch = Math.max(
    1,
    ...Object.values(input.partyVitals ?? {}).map((v) => Math.max(1, Math.floor(v.spellRestEpoch ?? 1))),
  );
  const storyPersistsDragonshape = Boolean(
    input.partyVitals !== undefined || input.journeyResourcesVersion !== undefined,
  );

  const combat = startCombat({
    sleepAllocationVersion: "srd-hd-wake-v2",
    transformationAbilityVersion: "srd-ex-trigger-v1",
    seed: plan.seed,
    party: fullParty,
    monsters,
    aiDifficulty: plan.adaptive?.difficulty,
    map: arenaMap,
    ...(input.interactiveRolls ? { interactiveRolls: input.interactiveRolls } : {}),
    ...(storyPersistsDragonshape
      ? {
          dragonshapePersistence: {
            context: input.storyMode ?? "story-solo",
            persistsInstanceDailyLedger: true,
            hasAuthoritativeGameClock: true,
            hasAuthoritativeRestEpoch: true,
            enforcesRevisionCas: true,
            writesGlobalEconomy: false,
            isIsolatedSandbox: false,
          },
          dragonshapeClock: input.dragonshapeClock ?? {
            restEpoch: maxStoryRestEpoch,
            day: maxStoryRestEpoch,
            elapsedSeconds: 0,
          },
        }
      : {}),
  });

  for (const warning of companionBuilt.warnings) {
    combat.log.push({
      type: "status",
      message: warning,
    });
  }

  if (spec.map.initialZones?.length) {
    combat.zones = [
      ...(combat.zones ?? []),
      ...spec.map.initialZones.map((zone) => ({
        id: zone.id,
        kind: zone.kind,
        cells: [...zone.cells],
        expiresRound: 999,
        sourceActorId: "map-terrain",
        ...(zone.label ? { label: zone.label } : {}),
      })),
    ];
  }

  // Preserve custom formation facing after startCombat initializes default orientation
  if (input.partyPositionsOverride) {
    for (const c of combat.combatants) {
      if (c.team !== "party") continue;
      const override =
        input.partyPositionsOverride[c.id] ??
        (c.companionMeta
          ? input.partyPositionsOverride[c.companionMeta.ownerCombatantId]
          : undefined);
      if (override) c.facing = override.facing;
    }
  }

  return { combat, plan, warnings: companionBuilt.warnings };
}
