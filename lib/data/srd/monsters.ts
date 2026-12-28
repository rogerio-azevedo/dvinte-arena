import rows from "./srd-monsters.json";
import type { MonsterDef } from "./monster-def";
import { WAR_TROLL } from "./war-troll";
import { applyCuratedMonsterOverlay } from "./monster-abilities";
import { monsterNamePt } from "./monster-names-pt";
import { parseSrdMonster, slugifyMonsterName } from "./parse-srd-monster";
import type { SrdMonsterRow } from "./srd-monster-row";

export type { MonsterDef } from "./monster-def";

const LEGACY_IDS: Record<string, string> = {
  kobold: "kobold-1st-level-warrior",
  goblin: "goblin-1st-level-warrior",
  skeleton: "human-warrior-skeleton",
  orc: "orc-1st-level-warrior",
  zombie: "human-commoner-zombie",
  hobgoblin: "hobgoblin-1st-level-warrior",
};

/** Apelido curto quando o id antigo não é o registro canônico. */
const ALIAS_NAMES: Record<string, string> = {
  kobold: "Kobold",
  goblin: "Goblin",
  skeleton: "Esqueleto humano",
  orc: "Orc",
  zombie: "Zumbi humano",
  hobgoblin: "Hobgoblin",
};

const CUSTOM_MONSTERS: MonsterDef[] = [
  WAR_TROLL,
  {
    id: "human-warrior",
    hitDice: "1d8",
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
    spellResistance: 0,
    undead: false,
    construct: false,
    aquatic: false,
    archetype: "soldier",
  },
  {
    id: "goblin-adept",
    hitDice: "1d6",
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
    spellResistance: 0,
    undead: false,
    construct: false,
    aquatic: false,
    archetype: "caster",
  },
  {
    id: "fleshraker",
    name: "Fleshraker (Dinossauro)",
    cr: 2,
    size: "medium",
    type: "Animal",
    abilities: { str: 17, dex: 19, con: 15, int: 2, wis: 14, cha: 12 },
    hp: 26,
    armorBonus: 0,
    shieldBonus: 0,
    naturalArmor: 6,
    bab: 3,
    speed: 50,
    reachFeet: 5,
    intelligence: 2,
    saves: { fort: 6, ref: 8, will: 3 },
    attacks: [
      {
        id: "claw-left",
        name: "Garra esquerda",
        kind: "natural",
        damage: "1d6",
        damageType: "slashing",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: 0,
        damageBonus: 0,
        slotId: "claw-left",
        naturalRole: "primary",
        strMultiplier: 1,
        unarmed: true,
      },
      {
        id: "claw-right",
        name: "Garra direita",
        kind: "natural",
        damage: "1d6",
        damageType: "slashing",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: 0,
        damageBonus: 0,
        slotId: "claw-right",
        naturalRole: "primary",
        strMultiplier: 1,
        unarmed: true,
      },
      {
        id: "bite",
        name: "Mordida",
        kind: "natural",
        damage: "1d6",
        damageType: "piercing",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: -5,
        damageBonus: 0,
        slotId: "bite",
        naturalRole: "secondary",
        strMultiplier: 0.5,
        unarmed: true,
      },
      {
        id: "tail",
        name: "Cauda",
        kind: "natural",
        damage: "1d6",
        damageType: "bludgeoning",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: -5,
        damageBonus: 0,
        slotId: "tail",
        naturalRole: "secondary",
        strMultiplier: 0.5,
        unarmed: true,
      },
    ],
    damageReduction: 0,
    spellResistance: 0,
    undead: false,
    construct: false,
    aquatic: false,
    archetype: "skirmisher",
    hitDice: "4d8+8 (26 hp)",
    speedText: "50 ft. (10 squares)",
    armorClassText: "20 (+4 Dex, +6 natural), touch 14, flat-footed 16",
    reachText: "5 ft.",
    fullAttackText: "2 claws +6 melee (1d6+3 plus poison) and bite +1 melee (1d6+1) and tail +1 melee (1d6+1 plus poison)",
    specialAttacksText: "Poison (claws and tail, Fort DC 14, 1d6 Dex initial/secondary), Leaping pounce, Rake (+2 melee, 1d6+2)",
    specialQualitiesText: "Low-light vision, scent",
  },
  {
    id: "cave-troll",
    name: "Troll das Cavernas",
    cr: 8,
    size: "large",
    type: "Giant",
    abilities: { str: 29, dex: 13, con: 27, int: 3, wis: 13, cha: 6 },
    hp: 112,
    armorBonus: 0,
    shieldBonus: 0,
    naturalArmor: 11,
    bab: 6,
    speed: 40,
    reachFeet: 10,
    intelligence: 3,
    saves: { fort: 14, ref: 4, will: 4 },
    attacks: [
      {
        id: "claw-left",
        name: "Garra esquerda",
        kind: "natural",
        damage: "2d6",
        damageType: "slashing",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 10,
        attackBonus: 0,
        damageBonus: 0,
        slotId: "claw-left",
        naturalRole: "primary",
        strMultiplier: 1,
        unarmed: true,
      },
      {
        id: "claw-right",
        name: "Garra direita",
        kind: "natural",
        damage: "2d6",
        damageType: "slashing",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 10,
        attackBonus: 0,
        damageBonus: 0,
        slotId: "claw-right",
        naturalRole: "primary",
        strMultiplier: 1,
        unarmed: true,
      },
      {
        id: "bite",
        name: "Mordida",
        kind: "natural",
        damage: "1d8",
        damageType: "piercing",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 10,
        attackBonus: -5,
        damageBonus: 0,
        slotId: "bite",
        naturalRole: "secondary",
        strMultiplier: 0.5,
        unarmed: true,
      },
    ],
    damageReduction: 0,
    spellResistance: 0,
    undead: false,
    construct: false,
    aquatic: false,
    archetype: "brute",
    hitDice: "9d8+72 (112 hp)",
    speedText: "40 ft. (8 squares)",
    armorClassText: "21 (-1 size, +1 Dex, +11 natural), touch 10, flat-footed 20",
    reachText: "10 ft.",
    fullAttackText: "2 claws +14 melee (2d6+9) and bite +9 melee (1d8+4)",
    specialAttacksText: "Dazing blow (Fort DC 22), Improved grab, Pounce, Rake, Rend (4d6+13)",
    specialQualitiesText: "Darkvision 90 ft., fast healing 8, low-light vision, scent",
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
    parsed.push(applyCuratedMonsterOverlay({ ...monster, id, name: monsterNamePt(monster.name) }));
  }

  const byId = new Map(parsed.map((monster) => [monster.id, monster]));
  const aliases: MonsterDef[] = [];
  for (const [legacyId, sourceId] of Object.entries(LEGACY_IDS)) {
    const source = byId.get(sourceId);
    if (!source) continue;
    aliases.push({
      ...source,
      id: legacyId,
      name: ALIAS_NAMES[legacyId] ?? source.name,
    });
  }

  return [...parsed, ...aliases, ...CUSTOM_MONSTERS.map(applyCuratedMonsterOverlay)];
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
