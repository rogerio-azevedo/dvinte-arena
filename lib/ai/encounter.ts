import { MONSTERS, combinedEl, getMonster } from "@/lib/data/srd";
import type { MonsterDef } from "@/lib/data/srd/monster-def";
import { pickScenario } from "@/lib/game/scenarios";
import { makeCombatant } from "@/lib/rules/combat/factory";
import { createRng, type Rng } from "@/lib/rules/dice";
import type { ArenaMap, Combatant, Position } from "@/lib/rules/types";

export type EncounterArchetype = "horde" | "brute" | "escort";

export interface BuiltEncounter {
  el: number;
  archetype: EncounterArchetype;
  monsterIds: string[];
  monsters: Combatant[];
  map: ArenaMap;
  title: string;
}

const ARENA_MAP: ArenaMap = {
  width: 16,
  height: 12,
  walls: ["7,5", "7,6", "8,5", "8,6"],
};

function partyLevel(levels: number[]): number {
  if (levels.length === 0) return 1;
  return Math.max(1, Math.round(levels.reduce((a, b) => a + b, 0) / levels.length));
}

function pickArchetype(stage: number): EncounterArchetype {
  const cycle: EncounterArchetype[] = ["horde", "brute", "escort"];
  return cycle[(stage - 1) % cycle.length];
}

function targetEl(apl: number, stage: number): number {
  return Math.min(20, apl + Math.floor((stage - 1) / 2));
}

const LEGACY_ALIASES = new Set(["kobold", "goblin", "skeleton", "orc", "zombie", "hobgoblin"]);

function arenaPool(): MonsterDef[] {
  return MONSTERS.filter(
    (monster) =>
      !LEGACY_ALIASES.has(monster.id) &&
      monster.size !== "gargantuan" &&
      monster.size !== "colossal" &&
      monster.attacks.length > 0 &&
      monster.hp > 0,
  );
}

function pickMonster(rng: Rng, pool: MonsterDef[]): MonsterDef {
  return pool[Math.floor(rng.next() * pool.length)] ?? getMonster("goblin");
}

function nearestCr(pool: MonsterDef[], target: number): MonsterDef[] {
  if (pool.length === 0) return [];
  const ranked = [...pool].sort((a, b) => Math.abs(a.cr - target) - Math.abs(b.cr - target));
  const best = Math.abs(ranked[0]!.cr - target);
  return ranked.filter((monster) => Math.abs(monster.cr - target) <= best + 0.5);
}

function monstersFor(el: number, archetype: EncounterArchetype, seed: number): string[] {
  const rng = createRng(seed + el * 17);
  const pool = arenaPool();
  if (archetype === "brute") {
    return [pickMonster(rng, nearestCr(pool, el)).id];
  }
  if (archetype === "horde") {
    const maxFodderCr = el <= 1 ? 0.5 : Math.max(1, el - 2);
    const fodder = pool.filter((monster) => monster.cr <= maxFodderCr && monster.cr >= 0.25);
    const group = fodder.length > 0 ? fodder : pool;
    const count = el <= 2 ? 4 : el <= 6 ? 5 : 6;
    return Array.from({ length: count }, () => pickMonster(rng, group).id);
  }
  const leader = pickMonster(rng, nearestCr(pool, Math.max(1, el - 1)));
  const helpers = pool.filter((monster) => monster.cr <= (el <= 1 ? 0.5 : Math.max(0.5, el - 2)));
  const group = helpers.length > 0 ? helpers : pool;
  return [leader.id, pickMonster(rng, group).id, pickMonster(rng, group).id];
}

function spawnPositions(count: number, map: ArenaMap): Position[] {
  const spots: Position[] = [];
  let x = map.width - 2;
  let y = 2;
  while (spots.length < count) {
    const key = `${x},${y}`;
    if (!map.walls.includes(key)) spots.push({ x, y });
    y += 2;
    if (y >= map.height - 1) {
      y = 2;
      x -= 2;
    }
  }
  return spots;
}

export function partyStartPositions(count: number): Position[] {
  return Array.from({ length: count }, (_, i) => ({ x: 1, y: 2 + i * 2 }));
}

export function buildEncounter(input: {
  partyLevels: number[];
  stage: number;
  seed: number;
}): BuiltEncounter {
  const apl = partyLevel(input.partyLevels);
  const el = targetEl(apl, input.stage);
  const archetype = pickArchetype(input.stage);
  let monsterIds = monstersFor(el, archetype, input.seed);
  const crs = monsterIds.map((id) => getMonster(id).cr);
  if (combinedEl(crs) > el + 2 && monsterIds.length > 1) {
    monsterIds = monsterIds.slice(0, Math.max(1, monsterIds.length - 1));
  }
  const spots = spawnPositions(monsterIds.length, ARENA_MAP);
  const monsters = monsterIds.map((id, index) => {
    const def = getMonster(id);
    const combatant = makeCombatant({
      id: `m-${input.stage}-${index}-${id}`,
      name: `${def.name} ${index + 1}`,
      team: "monsters",
      kind: "monster",
      miniId: id,
      position: spots[index],
      abilities: def.abilities,
      hp: def.hp,
      bab: def.bab,
      attacks: def.attacks,
      size: def.size,
      armorBonus: def.armorBonus,
      shieldBonus: def.shieldBonus,
      naturalArmor: def.naturalArmor,
      speed: def.speed,
      reachFeet: def.reachFeet || 5,
      intelligence: def.intelligence,
      cr: def.cr,
      damageReduction: def.damageReduction,
      undead: def.undead,
      construct: def.construct,
    });
    combatant.saves = def.saves;
    if (def.archetype === "caster") {
      combatant.spells = [
        { id: "magic-missile", remaining: 2 },
        { id: "sleep", remaining: 1 },
      ];
      combatant.casterLevel = 1;
      combatant.spellSlots = [{ level: 1, remaining: 2, max: 2 }];
    }
    return combatant;
  });
  const names = monsterIds.map((id) => getMonster(id).name);
  const scenario = pickScenario(input.seed);
  return {
    el,
    archetype,
    monsterIds,
    monsters,
    map: {
      ...ARENA_MAP,
      background: scenario.background,
      scenarioName: scenario.name,
    },
    title: `Etapa ${input.stage}: ${scenario.name} · ${names.join(", ")}`,
  };
}

export { listMonsterCatalog } from "@/lib/data/srd/catalog";
