import rows from "./srd-monsters.json";
import type { MonsterDef } from "./monster-def";
import { parseSrdMonster, slugifyMonsterName } from "./parse-srd-monster";
import type { SrdMonsterRow } from "./srd-monster-row";

export type { MonsterDef } from "./monster-def";

const LEGACY_IDS: Record<string, string> = {
  kobold: "kobold-1st-level-warrior",
  goblin: "goblin-1st-level-warrior",
  "dire-rat": "dire-rat",
  skeleton: "human-warrior-skeleton",
  orc: "orc-1st-level-warrior",
  zombie: "human-commoner-zombie",
  hobgoblin: "hobgoblin-1st-level-warrior",
  wolf: "wolf",
  gnoll: "gnoll",
  ghoul: "ghoul",
  stirge: "stirge",
  bugbear: "bugbear",
  worg: "worg",
  ogre: "ogre",
  "dire-wolf": "dire-wolf",
  owlbear: "owlbear",
};

const LEGACY_NAMES: Record<string, string> = {
  kobold: "Kobold",
  goblin: "Goblin",
  "dire-rat": "Rato atroz",
  skeleton: "Esqueleto humano",
  orc: "Orc",
  zombie: "Zumbi humano",
  hobgoblin: "Hobgoblin",
  wolf: "Lobo",
  gnoll: "Gnoll",
  ghoul: "Carniçal",
  stirge: "Stirge",
  bugbear: "Bugbear",
  worg: "Worg",
  ogre: "Ogro",
  "dire-wolf": "Lobo atroz",
  owlbear: "Urso-coruja",
};

const CUSTOM_MONSTERS: MonsterDef[] = [
  {
    id: "human-warrior",
    name: "Guerreiro humano",
    cr: 0.5,
    size: "medium",
    type: "Humanoid",
    abilities: { str: 13, dex: 11, con: 12, int: 9, wis: 10, cha: 8 },
    hp: 6,
    armorBonus: 4,
    shieldBonus: 1,
    naturalArmor: 0,
    bab: 1,
    speed: 30,
    reachFeet: 5,
    intelligence: 9,
    saves: { fort: 3, ref: 0, will: 0 },
    attacks: [
      {
        id: "longsword",
        name: "Espada longa",
        kind: "melee",
        damage: "1d8",
        damageType: "slashing",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: 0,
        damageBonus: 0,
      },
    ],
    damageReduction: 0,
    undead: false,
    construct: false,
    aquatic: false,
    archetype: "soldier",
  },
  {
    id: "goblin-adept",
    name: "Adepto goblin",
    cr: 1,
    size: "small",
    type: "Humanoid",
    abilities: { str: 10, dex: 13, con: 11, int: 10, wis: 13, cha: 8 },
    hp: 8,
    armorBonus: 1,
    shieldBonus: 0,
    naturalArmor: 0,
    bab: 0,
    speed: 30,
    reachFeet: 5,
    intelligence: 10,
    saves: { fort: 0, ref: 1, will: 3 },
    attacks: [
      {
        id: "dagger",
        name: "Adaga",
        kind: "melee",
        damage: "1d3",
        damageType: "piercing",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: 0,
        damageBonus: 0,
      },
    ],
    damageReduction: 0,
    undead: false,
    construct: false,
    aquatic: false,
    archetype: "caster",
  },
];

function uniqueId(base: string, used: Set<string>): string {
  if (!used.has(base)) return base;
  let index = 2;
  while (used.has(`${base}-${index}`)) index += 1;
  return `${base}-${index}`;
}

function buildCatalog(): MonsterDef[] {
  const used = new Set<string>();
  const parsed: MonsterDef[] = [];
  for (const row of rows as SrdMonsterRow[]) {
    const monster = parseSrdMonster(row);
    if (!monster) continue;
    const id = uniqueId(monster.id || slugifyMonsterName(row.name), used);
    used.add(id);
    parsed.push({ ...monster, id });
  }

  const byId = new Map(parsed.map((monster) => [monster.id, monster]));
  const aliases: MonsterDef[] = [];
  for (const [legacyId, sourceId] of Object.entries(LEGACY_IDS)) {
    const source = byId.get(sourceId);
    if (!source) continue;
    if (legacyId === sourceId) {
      source.name = LEGACY_NAMES[legacyId] ?? source.name;
      continue;
    }
    aliases.push({
      ...source,
      id: legacyId,
      name: LEGACY_NAMES[legacyId] ?? source.name,
    });
  }

  return [...parsed, ...aliases, ...CUSTOM_MONSTERS];
}

export const MONSTERS: MonsterDef[] = buildCatalog();

const MONSTER_BY_ID = new Map(MONSTERS.map((monster) => [monster.id, monster]));

export function getMonster(id: string): MonsterDef {
  const monster = MONSTER_BY_ID.get(id);
  if (!monster) throw new Error(`Monstro desconhecido: ${id}`);
  return monster;
}

export function isArenaMonsterId(id: string): boolean {
  return MONSTER_BY_ID.has(id);
}
