import type { AttackProfile, FlightManeuverability, Size } from "@/lib/rules/types";
import type { MonsterDef } from "./monster-def";
import type { SrdMonsterRow } from "./srd-monster-row";

const VALID_MANEUVERABILITIES: ReadonlySet<FlightManeuverability> = new Set([
  "clumsy",
  "poor",
  "average",
  "good",
  "perfect",
]);

/**
 * Correção normativa pontual para entradas do JSON SRD cujo texto omitiu os parênteses de manobrabilidade.
 * Fonte verificada: Monster Manual v3.5, p. 238 — Hellwasp Swarm: "Speed: 5 ft. (1 square), fly 40 ft. (good)".
 */
const CURATED_MISSING_MANEUVERABILITY: Readonly<Record<string, FlightManeuverability>> = {
  "hellwasp-swarm": "good",
};

const SIZE_MAP: Record<string, Size> = {
  fine: "fine",
  diminutive: "diminutive",
  tiny: "tiny",
  small: "small",
  medium: "medium",
  large: "large",
  huge: "huge",
  gargantuan: "gargantuan",
  colossal: "colossal",
  "colossal+": "colossal",
};

const NATURAL_ATTACKS = /^(bite|claw|claws|slam|gore|sting|talon|talons|tentacle|tentacles|hoof|hooves|wing|pincer|tail)\b/i;

export function slugifyMonsterName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function parseChallengeRating(value: string): number | null {
  const normalized = value.trim().replace(/^½/, "1/2").replace(/^¼/, "1/4").replace(/^⅓/, "1/3");
  const match = normalized.match(/^(\d+)\s*\/\s*(\d+)|^(\d+(?:\.\d+)?)/);
  if (!match) return null;
  if (match[1] && match[2]) {
    const denom = Number(match[2]);
    if (!denom) return null;
    return Number(match[1]) / denom;
  }
  const cr = Number(match[3]);
  return Number.isFinite(cr) ? cr : null;
}

function parseScore(raw: string | undefined): number {
  if (!raw || raw === "—" || raw === "-" || raw === "–") return 10;
  const value = Number(raw);
  return Number.isFinite(value) ? value : 10;
}

function parseAbilities(text: string): MonsterDef["abilities"] | null {
  const read = (label: string) => {
    const match = text.match(new RegExp(`${label}\\s+([^,]+)`, "i"));
    return match?.[1]?.trim();
  };
  const str = read("Str");
  const dex = read("Dex");
  const con = read("Con");
  const intel = read("Int");
  const wis = read("Wis");
  const cha = read("Cha");
  if (!str || !dex || !wis || !cha) return null;
  return {
    str: parseScore(str),
    dex: parseScore(dex),
    con: parseScore(con),
    int: intel === "—" || intel === "-" ? 0 : parseScore(intel),
    wis: parseScore(wis),
    cha: parseScore(cha),
  };
}

function parseHp(hitDice: string): number | null {
  const listed = hitDice.match(/\((\d+)\s*hp\)/i);
  if (listed) return Number(listed[1]);
  const dice = hitDice.match(/(\d+)d(\d+)([+-]\d+)?/i);
  if (!dice) return null;
  const count = Number(dice[1]);
  const sides = Number(dice[2]);
  const bonus = dice[3] ? Number(dice[3]) : 0;
  return Math.max(1, Math.floor(count * ((sides + 1) / 2) + bonus));
}

function parseArmor(armorClass: string): {
  armorBonus: number;
  shieldBonus: number;
  naturalArmor: number;
  deflectionBonus: number;
  miscAcBonus: number;
} {
  const inside = armorClass.match(/\(([^)]+)\)/)?.[1] ?? "";
  let armorBonus = 0;
  let shieldBonus = 0;
  let naturalArmor = 0;
  let deflectionBonus = 0;
  let miscAcBonus = 0;

  for (const part of inside.split(",")) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const prefix = trimmed.match(/^([+-]\d+)\s+(.+)$/);
    const suffix = !prefix ? trimmed.match(/^(.+?)\s+([+-]\d+)$/) : null;
    const val = prefix ? Number(prefix[1]) : suffix ? Number(suffix[2]) : null;
    const label = (prefix ? prefix[2] : suffix ? suffix[1] : "")?.toLowerCase() ?? "";
    if (val === null || !Number.isFinite(val)) continue;
    if (/^dex\b|^size\b/.test(label)) continue;
    if (/natural/.test(label)) {
      naturalArmor += val;
    } else if (/shield|buckler/.test(label)) {
      shieldBonus += val;
    } else if (/deflection|ring of protection|\bring\b/.test(label)) {
      deflectionBonus += val;
    } else if (
      /leather|studded|hide|chain|scale|breastplate|splint|banded|half-plate|full plate|padded|plate|armor|barding|bracers|shirt|mail/.test(
        label,
      )
    ) {
      armorBonus += val;
    } else {
      miscAcBonus += val;
    }
  }

  return { armorBonus, shieldBonus, naturalArmor, deflectionBonus, miscAcBonus };
}

function parseSpeed(speed: string): number {
  const match = speed.match(/(\d+)\s*ft/i);
  return match ? Number(match[1]) : 30;
}

/**
 * Extrai velocidade e manobrabilidade de voo estruturadas exclusivamente a partir do campo oficial `speed` SRD 3.5.
 * Ausência de `fly <N> ft.` => sem voo (nunca inferir voo por aparência ou nome).
 */
export function parseMonsterFlight(
  speedText: string | undefined,
  monsterId?: string,
): { flySpeed: number; flyManeuverability: FlightManeuverability; flyOnly: boolean } | null {
  if (!speedText) return null;
  const match = speedText.match(/\bfly\s+(\d+)\s*ft\.?(?:\s*\(([^)]+)\))?/i);
  if (!match) return null;
  const flySpeed = Number(match[1]);
  if (!Number.isInteger(flySpeed) || flySpeed <= 0) return null;

  const rawMan = match[2]?.trim().toLowerCase() ?? "";
  let maneuverability: FlightManeuverability | undefined;
  if (VALID_MANEUVERABILITIES.has(rawMan as FlightManeuverability)) {
    maneuverability = rawMan as FlightManeuverability;
  } else if (monsterId && CURATED_MISSING_MANEUVERABILITY[monsterId]) {
    maneuverability = CURATED_MISSING_MANEUVERABILITY[monsterId];
  }
  if (!maneuverability) return null;

  return {
    flySpeed,
    flyManeuverability: maneuverability,
    flyOnly: /^\s*fly\b/i.test(speedText),
  };
}

function isAquatic(speed: string): boolean {
  return /^\s*swim\b/i.test(speed);
}

function parseReach(reach: string): number {
  const match = reach.match(/(\d+)\s*ft/i);
  return match ? Number(match[1]) : 5;
}

function parseBab(baseAttack: string): number {
  const match = baseAttack.match(/([+-]?\d+)/);
  return match ? Number(match[1]) : 0;
}

function parseSaves(saves: string): MonsterDef["saves"] {
  const read = (label: string) => {
    const match = saves.match(new RegExp(`${label}\\s*([+-]?\\d+)`, "i"));
    return match ? Number(match[1]) : 0;
  };
  return { fort: read("Fort"), ref: read("Ref"), will: read("Will") };
}

function parseDamageReduction(qualities: string): number {
  const match = qualities.match(/damage reduction\s+(\d+)/i);
  return match ? Number(match[1]) : 0;
}

function parseDamageReductionBypass(qualities: string): string | undefined {
  const match = qualities.match(/damage reduction\s+\d+\/([^,;.]+)/i);
  const bypass = match?.[1]?.trim().toLowerCase();
  return bypass || undefined;
}

function parseSpellResistance(qualities: string): number {
  const match = qualities.match(/spell resistance\s+(\d+)/i);
  return match ? Number(match[1]) : 0;
}

function damageDice(text: string): string {
  const match = text.match(/(\d+d\d+)/i);
  return match ? match[1] : "1d4";
}

function parseAttack(attackText: string, reachFeet: number, canTrip: boolean): AttackProfile | null {
  const source = attackText && attackText !== "—" ? attackText : "";
  if (!source) return null;
  const first = source.split(/\s+or\s+/i)[0]?.split(/\s+and\s+/i)[0]?.trim() ?? "";
  const named = first.match(/^(?:\d+\s+)?([A-Za-z][A-Za-z' -]*?)\s+[+-]\d+/);
  const name = named?.[1]?.trim() || "Attack";
  const ranged = /\branged\b/i.test(first);
  const touch = /\btouch\b/i.test(first);
  const natural = NATURAL_ATTACKS.test(name);
  const crit = first.match(/\/(\d+)(?:-20)?/);
  const kind: AttackProfile["kind"] = touch
    ? ranged
      ? "ranged-touch"
      : "touch"
    : ranged
      ? "ranged"
      : natural
        ? "natural"
        : "melee";
  return {
    id: slugifyMonsterName(name) || "attack",
    name,
    kind,
    damage: damageDice(first),
    damageType: natural || /bite|claw|spear|javelin|arrow/i.test(name) ? "piercing" : "slashing",
    critRange: crit ? Number(crit[1]) : 20,
    critMultiplier: 2,
    rangeIncrement: ranged ? 20 : 0,
    reachFeet: ranged ? 0 : reachFeet,
    attackBonus: 0,
    damageBonus: 0,
    crossbow: ranged && /\bcrossbow\b|\bbesta\b/i.test(name) ? true : undefined,
    trip: canTrip ? true : undefined,
  };
}

function archetypeFor(monster: {
  cr: number;
  size: Size;
  speed: number;
  specialAttacks: string;
  type: string;
}): MonsterDef["archetype"] {
  if (/spell|breath/i.test(monster.specialAttacks) || /dragon/i.test(monster.type)) {
    return "caster";
  }
  if (monster.size === "large" || monster.size === "huge" || monster.size === "gargantuan" || monster.size === "colossal") {
    return "brute";
  }
  if (monster.speed >= 40) return "skirmisher";
  if (monster.cr <= 1) return "horde";
  return "soldier";
}

export function parseSrdMonster(row: SrdMonsterRow): MonsterDef | null {
  const cr = parseChallengeRating(row.challenge_rating);
  const abilities = parseAbilities(row.abilities);
  const hp = parseHp(row.hit_dice);
  const size = SIZE_MAP[row.size.trim().toLowerCase()];
  if (cr === null || !abilities || hp === null || !size) return null;

  const reachFeet = parseReach(row.reach);
  const canTrip = /\btrip\b/i.test(row.special_attacks);
  const attack =
    parseAttack(row.attack, reachFeet, canTrip) ?? parseAttack(row.full_attack, reachFeet, canTrip);
  if (!attack) return null;

  const armor = parseArmor(row.armor_class);
  const type = row.type.toLowerCase();
  const sq = row.special_qualities ?? "";
  const isSwarm = /\bswarm\b/i.test(row.type) || /\bswarm traits\b/i.test(sq);
  const isIncorporeal = /\bincorporeal\b/i.test(row.type) || /\bincorporeal\b/i.test(sq);
  const isAmorphous = /\bamorphous\b/i.test(sq);
  const hasAllAroundVision = /\ball-around vision\b/i.test(sq);
  const hasExplicitCritImmunity = /\bimmunit(?:y|ies)\s+to\b[^;.]*\bcritical hits\b/i.test(sq);
  const id = slugifyMonsterName(row.name);
  const flight = parseMonsterFlight(row.speed, id);
  const parsedSpeed = parseSpeed(row.speed);
  return {
    id,
    name: row.name,
    cr,
    size,
    type: row.type,
    abilities,
    hp,
    armorBonus: armor.armorBonus,
    shieldBonus: armor.shieldBonus,
    naturalArmor: armor.naturalArmor,
    ...(armor.deflectionBonus ? { deflectionBonus: armor.deflectionBonus } : {}),
    ...(armor.miscAcBonus ? { miscAcBonus: armor.miscAcBonus } : {}),
    bab: parseBab(row.base_attack),
    speed: parsedSpeed,
    ...(flight
      ? {
          flySpeed: flight.flySpeed,
          flyManeuverability: flight.flyManeuverability,
          ...(flight.flyOnly ? { flyOnly: true } : {}),
        }
      : {}),
    reachFeet,
    intelligence: abilities.int,
    saves: parseSaves(row.saves),
    attacks: [attack],
    damageReduction: parseDamageReduction(row.special_qualities),
    damageReductionBypass: parseDamageReductionBypass(row.special_qualities),
    spellResistance: parseSpellResistance(row.special_qualities),
    undead: type.includes("undead"),
    construct: type.includes("construct"),
    ...(isSwarm ? { swarm: true } : {}),
    ...(isIncorporeal ? { incorporeal: true } : {}),
    ...(isAmorphous ? { amorphous: true } : {}),
    ...(hasAllAroundVision ? { allAroundVision: true } : {}),
    ...(hasExplicitCritImmunity ? { critImmune: true } : {}),
    aquatic: isAquatic(row.speed),
    archetype: archetypeFor({
      cr,
      size,
      speed: parseSpeed(row.speed),
      specialAttacks: `${row.special_attacks} ${row.special_qualities}`,
      type: row.type,
    }),
    hitDice: row.hit_dice || undefined,
    speedText: row.speed || undefined,
    armorClassText: row.armor_class || undefined,
    reachText: row.reach || undefined,
    fullAttackText: row.full_attack && row.full_attack !== "—" ? row.full_attack : undefined,
    specialAttacksText:
      row.special_attacks && row.special_attacks !== "—" && row.special_attacks !== "-"
        ? row.special_attacks
        : undefined,
    specialQualitiesText:
      row.special_qualities && row.special_qualities !== "—" && row.special_qualities !== "-"
        ? row.special_qualities
        : undefined,
  };
}
