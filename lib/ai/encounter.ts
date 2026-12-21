import { MONSTERS, combinedEl, getMonster } from "@/lib/data/srd";
import { pickScenario } from "@/lib/game/scenarios";
import { makeCombatant } from "@/lib/rules/combat/factory";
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
  return Math.min(5, apl + Math.floor((stage - 1) / 2));
}

function monstersFor(el: number, archetype: EncounterArchetype): string[] {
  if (archetype === "horde") {
    if (el <= 1) return ["goblin", "goblin", "kobold", "kobold"];
    if (el <= 2) return ["goblin", "goblin", "hobgoblin", "hobgoblin"];
    if (el <= 3) return ["orc", "orc", "hobgoblin", "gnoll"];
    return ["gnoll", "gnoll", "bugbear", "hobgoblin"];
  }
  if (archetype === "brute") {
    if (el <= 1) return ["wolf"];
    if (el <= 2) return ["bugbear"];
    if (el <= 3) return ["ogre"];
    return ["owlbear"];
  }
  if (el <= 1) return ["goblin-adept", "goblin", "goblin"];
  if (el <= 2) return ["goblin-adept", "wolf", "hobgoblin"];
  if (el <= 3) return ["worg", "bugbear"];
  return ["ogre", "goblin-adept", "hobgoblin"];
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
  let monsterIds = monstersFor(el, archetype);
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

export function listMonsterCatalog() {
  return MONSTERS.map((m) => ({ id: m.id, name: m.name, cr: m.cr }));
}
