import { MONSTERS, combinedEl, crPower, getMonster } from "@/lib/data/srd";
import type { MonsterDef } from "@/lib/data/srd/monster-def";
import {
  arenaDifficultyMultiplier,
  DEFAULT_ARENA_DIFFICULTY,
  type ArenaDifficulty,
} from "@/lib/game/arena-difficulty";
import { pickScenario } from "@/lib/game/scenarios";
import { makeCombatant, numberedMonsterNames } from "@/lib/rules/combat/factory";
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

function pickArchetype(stage: number): EncounterArchetype {
  const cycle: EncounterArchetype[] = ["horde", "brute", "escort"];
  return cycle[(stage - 1) % cycle.length];
}

/** Orçamento de um grupo de 4 do mesmo nível, um pouco acima do padrão na etapa 1. */
export function encounterBudget(
  levels: number[],
  stage: number,
  difficulty: ArenaDifficulty = DEFAULT_ARENA_DIFFICULTY,
  companionPowerLevels: readonly number[] = [],
): number {
  const used = levels.length > 0 ? levels : [1];
  const basePartyPower = used.reduce((sum, level) => sum + crPower(Math.max(1, level)), 0);
  // Companheiros animais contribuem conservadoramente para o poder do grupo sem contar como slot de jogador.
  const companionPower = companionPowerLevels.reduce(
    (sum, level) => sum + crPower(Math.max(1, level)) * 0.5,
    0,
  );
  const partyPower = basePartyPower + companionPower;
  return (
    (partyPower / 4) *
    Math.SQRT2 *
    2 ** ((Math.max(1, stage) - 1) / 4) *
    arenaDifficultyMultiplier(difficulty)
  );
}

const LEGACY_ALIASES = new Set(["kobold", "goblin", "skeleton", "orc", "zombie", "hobgoblin"]);

function arenaPool(): MonsterDef[] {
  return MONSTERS.filter(
    (monster) =>
      !LEGACY_ALIASES.has(monster.id) &&
      monster.size !== "gargantuan" &&
      monster.size !== "colossal" &&
      monster.attacks.length > 0 &&
      monster.hp > 0 &&
      !monster.aquatic,
  );
}

function pickMonster(rng: Rng, pool: MonsterDef[]): MonsterDef {
  return pool[Math.floor(rng.next() * pool.length)] ?? getMonster("goblin");
}

const POWER_EPSILON = 1e-9;

function cheapest(pool: MonsterDef[]): MonsterDef {
  return [...pool].sort((a, b) => a.cr - b.cr || a.id.localeCompare(b.id))[0] ?? getMonster("goblin");
}

function pickWithin(
  rng: Rng,
  pool: MonsterDef[],
  maxPower: number,
  prefer: "weak" | "strong",
  slotsLeft: number,
): MonsterDef | null {
  let options = pool.filter((monster) => crPower(monster.cr) <= maxPower + POWER_EPSILON);
  if (options.length === 0) return null;
  if (prefer === "strong") {
    const best = Math.max(...options.map((monster) => monster.cr));
    const near = options.filter((monster) => monster.cr >= best - 0.5);
    if (near.length > 0) options = near;
  } else {
    const target = maxPower / Math.max(1, slotsLeft);
    const ranked = options
      .map((monster) => ({ monster, gap: Math.abs(crPower(monster.cr) - target) }))
      .sort((a, b) => a.gap - b.gap);
    const best = ranked[0]?.gap ?? 0;
    options = ranked.filter((item) => item.gap <= best + 0.05).map((item) => item.monster);
  }
  return pickMonster(rng, options);
}

function takeMonsters(
  rng: Rng,
  pool: MonsterDef[],
  budget: number,
  maxCount: number,
  prefer: "weak" | "strong",
): { ids: string[]; spent: number } {
  const ids: string[] = [];
  let spent = 0;
  for (let index = 0; index < maxCount; index++) {
    const pick = pickWithin(rng, pool, budget - spent, prefer, maxCount - ids.length);
    if (!pick) break;
    ids.push(pick.id);
    spent += crPower(pick.cr);
  }
  return { ids, spent };
}

function monstersFor(
  budget: number,
  archetype: EncounterArchetype,
  seed: number,
  partySize: number,
): string[] {
  const rng = createRng(seed + Math.round(budget * 1000));
  const pool = arenaPool();
  if (pool.length === 0) return [getMonster("goblin").id];
  const cap = Math.min(6, Math.max(1, partySize) * 2);

  if (archetype === "brute") {
    const one = takeMonsters(rng, pool, budget, 1, "strong");
    return one.ids.length > 0 ? one.ids : [cheapest(pool).id];
  }
  if (archetype === "horde") {
    const count = budget < 2 ? Math.min(cap, 3) : cap;
    const group = takeMonsters(rng, pool, budget, count, "weak");
    return group.ids.length > 0 ? group.ids : [cheapest(pool).id];
  }

  const leader = takeMonsters(rng, pool, budget * 0.6, 1, "strong");
  if (leader.ids.length === 0) return [cheapest(pool).id];
  const helpers = takeMonsters(rng, pool, budget - leader.spent, 2, "weak");
  return [...leader.ids, ...helpers.ids];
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
  return Array.from({ length: count }, (_, i) => ({
    x: 1 + Math.floor(i / 5),
    y: 2 + (i % 5) * 2,
  }));
}

export function buildEncounter(input: {
  partyLevels: number[];
  stage: number;
  seed: number;
  difficulty?: ArenaDifficulty;
  companionPowerLevels?: readonly number[];
}): BuiltEncounter {
  const budget = encounterBudget(
    input.partyLevels,
    input.stage,
    input.difficulty,
    input.companionPowerLevels,
  );
  const archetype = pickArchetype(input.stage);
  const monsterIds = monstersFor(budget, archetype, input.seed, input.partyLevels.length);
  const el = combinedEl(monsterIds.map((id) => getMonster(id).cr));
  const spots = spawnPositions(monsterIds.length, ARENA_MAP);
  const defs = monsterIds.map((id) => getMonster(id));
  const monsterNames = numberedMonsterNames(defs.map((def) => def.name));
  const monsters = defs.map((def, index) => {
    const id = monsterIds[index]!;
    const combatant = makeCombatant({
      id: `m-${input.stage}-${index}-${id}`,
      name: monsterNames[index]!,
      team: "monsters",
      kind: "monster",
      miniId: id,
      templateId: def.id,
      hitDiceText: def.hitDice,
      specialQualitiesText: def.specialQualitiesText,
      position: spots[index],
      abilities: def.abilities,
      hp: def.hp,
      bab: def.bab,
      attacks: def.attacks,
      size: def.size,
      armorBonus: def.armorBonus,
      shieldBonus: def.shieldBonus,
      naturalArmor: def.naturalArmor,
      deflection: def.deflectionBonus,
      dodge: def.miscAcBonus,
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
      naturalSlots: def.naturalSlots,
      abilitiesSpec: def.abilitiesSpec,
      tacticalProfile: def.tacticalProfile,
      grappleBonus: def.grappleBonus,
      tripStabilityBonus: def.tripStabilityBonus,
      incorporeal: def.incorporeal,
      extraStandardPerRound: def.extraStandardPerRound,
      damageImmunities: def.damageImmunities,
      damageVulnerabilities: def.damageVulnerabilities,
      damageResistances: def.damageResistances,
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
