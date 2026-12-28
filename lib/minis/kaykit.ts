import { isPersonal } from "@/lib/minis/personal";
import { ELANDOR, elandor } from "./elandor";
import { SOLAR_ROLES } from "./solar-roles";
import { isArenaMonsterId } from "@/lib/data/srd/monsters";
import type { AttackKind } from "@/lib/rules/types";
import { CAMPAIGN_MONSTER_TOKENS, MONSTER_TOKENS_DIR, type MonsterToken } from "./monster-tokens";

export { CAMPAIGN_MONSTER_TOKENS, MONSTER_TOKENS_DIR, type MonsterToken } from "./monster-tokens";

const ADVENTURERS = "/minis/KayKit_Adventurers_2.0_FREE";
const SKELETONS = "/minis/KayKit_Skeletons_1.1_FREE";
const ANIMATIONS = "/minis/KayKit_Character_Animations_1.1/Animations/gltf/Rig_Medium";
const HERO_TOKENS_DIR = "/minis/tokens/heroes";

export type HeroTokenKind = "kaykit" | "embedded";
export type HeroAttackVisual = "melee" | "bow" | "spell";

export interface HeroToken {
  id: string;
  label: string;
  url: string;
  kind: HeroTokenKind;
  attack: HeroAttackVisual;
  scale: number;
  height: number;
  spellReleaseMs?: number;
  spellClip?: string;
}

export const RED_DRAGON_MONSTER_IDS = [
  "red-dragon-wyrmling",
  "red-dragon-very-young",
  "red-dragon-young",
  "red-dragon-juvenile",
  "red-dragon-young-adult",
  "red-dragon-adult",
  "red-dragon-mature-adult",
  "red-dragon-old",
  "red-dragon-very-old",
  "red-dragon-ancient",
  "red-dragon-wyrm",
  "red-dragon-great-wyrm",
] as const;

const redDragon: MonsterToken = {
  id: "dragao-vermelho",
  label: "Dragão vermelho",
  url: `${MONSTER_TOKENS_DIR}/dragao-codex.glb`,
  kind: "embedded",
  size: "large",
  footprintLabel: "Escala dinâmica por idade",
  scale: 1.08,
  targetHeight: 1.62,
  attack: "melee",
  clips: {
    idle: "Idle_A",
    walk: "Walking_A",
    hit: "Hit_A",
    death: "Death_A",
  },
  attackClips: {
    melee: "Dragon_Bite",
    natural: "Dragon_Bite",
    claw: "Dragon_Claw",
    tail: "Dragon_Tail_Slap",
    ranged: "Dragon_Breath",
    spell: "Dragon_Breath",
  },
  breathReleaseMs: 650,
  breathVisual: "fire",
  monsterIds: [...RED_DRAGON_MONSTER_IDS, "young-adult-red-dragon"],
};

// Only the default token claims the SRD ids. The catalog selects Codex explicitly.
export const CODEX_DRAGON: MonsterToken = {
  ...redDragon,
  id: "dragao-codex",
  label: "Dragão vermelho",
  url: `${MONSTER_TOKENS_DIR}/dragao-codex.glb`,
  monsterIds: [],
};

// Só o token padrão reivindica os ids do SRD. O catálogo escolhe Codex e Opus explicitamente.
export const OPUS_DRAGON: MonsterToken = {
  ...redDragon,
  id: "dragao-opus",
  label: "Dragão vermelho Opus",
  url: `${MONSTER_TOKENS_DIR}/dragao-opus.glb`,
  scale: 1,
  breathReleaseMs: 700,
  monsterIds: [],
};

// All ten standard SRD dragon families share the Codex rig. Epic forms remain generic.
export const DRAGON_COLOR_TOKENS: MonsterToken[] = ([
  ["black", "negro", "acid"],
  ["blue", "azul", "lightning"],
  ["green", "verde", "corrosive"],
  ["white", "branco", "cold"],
  ["brass", "de latão", "fireLine", "sleep"],
  ["bronze", "de bronze", "lightning", "repulsion"],
  ["copper", "de cobre", "acid", "slow"],
  ["gold", "dourado", "fire", "weakening"],
  ["silver", "prateado", "cold", "paralysis"],
] as const).map(([family, color, breathVisual, alternateBreath]) => ({
  ...redDragon,
  id: `dragao-codex-${family}`,
  label: `Dragão ${color}`,
  url: `${MONSTER_TOKENS_DIR}/dragao-codex-${family}.glb`,
  monsterIds: RED_DRAGON_MONSTER_IDS.map(id => id.replace(/^red-/, `${family}-`)),
  breathVisual,
  alternateBreath,
}));
export const MONSTER_TOKENS: MonsterToken[] = [
  redDragon,
  ...DRAGON_COLOR_TOKENS,
  ...CAMPAIGN_MONSTER_TOKENS,
];

export const KAYKIT_HEROES = {
  fighter: `${ADVENTURERS}/Characters/gltf/Knight.glb`,
  cleric: `${ADVENTURERS}/Characters/gltf/Knight.glb`,
  rogue: `${ADVENTURERS}/Characters/gltf/Rogue_Hooded.glb`,
  wizard: `${ADVENTURERS}/Characters/gltf/Mage.glb`,
} as const;

export const SOLAR_TOKENS = SOLAR_ROLES.flatMap((role) =>
  (["f", "m"] as const).map((variant): HeroToken => ({
    id: `solar-${role.id}-${variant}`,
    label: `${role[variant]} · ${variant === "f" ? "feminino" : "masculino"}`,
    url: `/minis/solar/${role.id}-${variant}.glb`,
    kind: "embedded",
    scale: 1,
    height: 0.9,
    attack: role.id === "ranger" ? "bow" : ["wizard", "sorcerer", "druid"].includes(role.id) ? "spell" : "melee",
    spellClip: "Ranged_Magic_Shoot",
    spellReleaseMs: 300,
  })),
);
export const HERO_TOKENS: HeroToken[] = [
  ...SOLAR_TOKENS,
  ...ELANDOR.map((hero): HeroToken => ({
    id: hero.id,
    label: hero.label,
    url: `${HERO_TOKENS_DIR}/${hero.id}.glb`,
    kind: "embedded",
    height: 0.9,
    scale: hero.scale,
    attack: hero.weaponId === "quarterstaff" ? "spell" : "melee",
    spellClip: "Ranged_Magic_Shoot",
    spellReleaseMs: hero.spellReleaseMs,
  })),
  {
    id: "knight",
    label: "Cavaleiro",
    url: `${ADVENTURERS}/Characters/gltf/Knight.glb`,
    kind: "kaykit",
    attack: "melee",
    scale: 1,
    height: 0.9,
  },
  {
    id: "ranger",
    label: "Arqueiro",
    url: `${ADVENTURERS}/Characters/gltf/Ranger.glb`,
    kind: "kaykit",
    attack: "bow",
    scale: 1,
    height: 0.9,
  },
  {
    id: "mage",
    label: "Mago",
    url: `${ADVENTURERS}/Characters/gltf/Mage.glb`,
    kind: "kaykit",
    attack: "spell",
    scale: 1,
    height: 0.9,
  },
  {
    id: "rogue-unhooded",
    label: "Ladino",
    url: `${ADVENTURERS}/Characters/gltf/Rogue.glb`,
    kind: "kaykit",
    attack: "melee",
    scale: 1,
    height: 0.9,
  },
  {
    id: "rogue-hooded",
    label: "Ladino encapuzado",
    url: `${ADVENTURERS}/Characters/gltf/Rogue_Hooded.glb`,
    kind: "kaykit",
    attack: "melee",
    scale: 1,
    height: 0.9,
  },
  {
    id: "barbarian",
    label: "Bárbaro",
    url: `${ADVENTURERS}/Characters/gltf/Barbarian.glb`,
    kind: "kaykit",
    attack: "melee",
    scale: 1,
    height: 0.9,
  },
];

/** Tokens legados mantidos apenas para retrocompatibilidade com fichas antigas já salvas. */
export const LEGACY_HERO_TOKENS: HeroToken[] = [
  {
    id: "mago-de-safira",
    label: "Mago de Safira",
    url: `${HERO_TOKENS_DIR}/mago-de-safira.glb`,
    kind: "embedded",
    attack: "spell",
    scale: 1.35,
    height: 0.9,
    spellReleaseMs: 933,
    spellClip: "Spell_Cast",
  },
  {
    id: "dvinte-guerreiro",
    label: "Guerreiro DVinte",
    url: `${HERO_TOKENS_DIR}/dvinte-guerreiro.glb`,
    kind: "embedded",
    attack: "melee",
    scale: 1,
    height: 0.9,
  },
  {
    id: "dvinte-clerigo",
    label: "Clérigo DVinte",
    url: `${HERO_TOKENS_DIR}/dvinte-clerigo.glb`,
    kind: "embedded",
    attack: "spell",
    scale: 1,
    height: 0.9,
    spellReleaseMs: 700,
    spellClip: "Ranged_Magic_Shoot",
  },
  {
    id: "dvinte-ladino",
    label: "Ladino DVinte",
    url: `${HERO_TOKENS_DIR}/dvinte-ladino.glb`,
    kind: "embedded",
    attack: "melee",
    scale: 1,
    height: 0.9,
  },
  {
    id: "dvinte-mago",
    label: "Mago DVinte",
    url: `${HERO_TOKENS_DIR}/dvinte-mago.glb`,
    kind: "embedded",
    attack: "spell",
    scale: 1.15,
    height: 0.9,
    spellReleaseMs: 700,
    spellClip: "Spell_Cast",
  },
  {
    id: "dvinte-arqueiro",
    label: "Arqueiro DVinte",
    url: `${HERO_TOKENS_DIR}/dvinte-arqueiro.glb`,
    kind: "embedded",
    attack: "bow",
    scale: 1,
    height: 0.9,
  },
];

export const ALL_HERO_TOKENS: HeroToken[] = [...HERO_TOKENS, ...LEGACY_HERO_TOKENS];

export const CLASS_DEFAULT_TOKEN: Record<string, string> = {
  fighter: "solar-fighter-m",
  cleric: "solar-cleric-m",
  rogue: "solar-rogue-m",
  wizard: "solar-wizard-m",
  ranger: "solar-ranger-m",
  barbarian: "solar-barbarian-m",
  paladin: "solar-paladin-m",
  sorcerer: "solar-sorcerer-m",
  bard: "solar-bard-m",
  druid: "solar-druid-m",
  monk: "solar-monk-m",
  warlock: "solar-sorcerer-m",
  binder: "solar-cleric-m",
};

export const KAYKIT_GENERIC_ENEMY = `${SKELETONS}/characters/gltf/Skeleton_Minion.glb`;

export const KAYKIT_ANIMATION_URLS = [
  `${ANIMATIONS}/Rig_Medium_General.glb`,
  `${ANIMATIONS}/Rig_Medium_MovementBasic.glb`,
  `${ANIMATIONS}/Rig_Medium_MovementAdvanced.glb`,
  `${ANIMATIONS}/Rig_Medium_CombatMelee.glb`,
  `${ANIMATIONS}/Rig_Medium_CombatRanged.glb`,
  `${ANIMATIONS}/Rig_Medium_Simulation.glb`,
] as const;

export const KAYKIT_ARROW_URL = `${ADVENTURERS}/Assets/gltf/arrow_bow.gltf`;

export interface KaykitLoadout {
  right: string | null;
  left: string | null;
}

const WEAPON_PROP: Record<string, { hand: "left" | "right"; prop: string; twoHanded?: boolean }> = {
  dagger: { hand: "right", prop: "dagger" },
  mace: { hand: "right", prop: "axe_1handed" },
  quarterstaff: { hand: "right", prop: "staff", twoHanded: true },
  shortspear: { hand: "right", prop: "staff" },
  longsword: { hand: "right", prop: "sword_1handed" },
  greatsword: { hand: "right", prop: "sword_2handed", twoHanded: true },
  battleaxe: { hand: "right", prop: "axe_1handed" },
  rapier: { hand: "right", prop: "sword_1handed" },
  shortbow: { hand: "left", prop: "bow", twoHanded: true },
  longbow: { hand: "left", prop: "bow", twoHanded: true },
  "light-crossbow": { hand: "right", prop: "crossbow_2handed", twoHanded: true },
};

const TOKEN_WEAPON: Record<string, string> = {
  fighter: "longsword",
  cleric: "mace",
  rogue: "dagger",
  wizard: "quarterstaff",
  knight: "longsword",
  ranger: "shortbow",
  mage: "quarterstaff",
  "rogue-unhooded": "dagger",
  "rogue-hooded": "dagger",
  barbarian: "battleaxe",
};

const TOKEN_BY_ID = new Map(ALL_HERO_TOKENS.map((token) => [token.id, token]));
const MONSTER_TOKEN_BY_ID = new Map(MONSTER_TOKENS.map((token) => [token.id, token]));
const MONSTER_TOKEN_BY_MONSTER = new Map<string, MonsterToken>(
  MONSTER_TOKENS.flatMap((token) => token.monsterIds.map((monsterId) => [monsterId, token] as const)),
);

export function heroToken(miniId: string | undefined): HeroToken | undefined {
  if (!miniId) return undefined;
  return TOKEN_BY_ID.get(miniId);
}

export function monsterToken(miniId: string | undefined): MonsterToken | undefined {
  if (!miniId) return undefined;
  if (miniId === CODEX_DRAGON.id || miniId === OPUS_DRAGON.id) return redDragon;
  return MONSTER_TOKEN_BY_ID.get(miniId) ?? MONSTER_TOKEN_BY_MONSTER.get(miniId);
}

export function resolveMonsterToken(miniId: string | undefined): MonsterToken | undefined {
  return monsterToken(miniId);
}

export function isEmbeddedMonster(miniId: string | undefined): boolean {
  return resolveMonsterToken(miniId)?.kind === "embedded";
}

export function resolveHeroTokenId(miniId: string | undefined): string | undefined {
  if (!miniId) return undefined;
  if (TOKEN_BY_ID.has(miniId)) return miniId;
  return CLASS_DEFAULT_TOKEN[miniId];
}

export function resolveHeroToken(miniId: string | undefined): HeroToken | undefined {
  const id = resolveHeroTokenId(miniId);
  return id ? TOKEN_BY_ID.get(id) : undefined;
}

function genderVariant(gender?: string): "f" | "m" {
  const folded = (gender ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
  if (folded.startsWith("fem") || folded === "f" || folded.includes("mulher")) return "f";
  return "m";
}

export function defaultTokenForClass(classId: string, gender?: string): string {
  const base = CLASS_DEFAULT_TOKEN[classId] ?? "solar-fighter-m";
  if (gender && base.startsWith("solar-")) {
    return `${base.slice(0, -1)}${genderVariant(gender)}`;
  }
  return base;
}

export function isHeroTokenId(tokenId: string | undefined): boolean {
  return tokenId !== undefined && TOKEN_BY_ID.has(tokenId);
}

export function suggestedTokenForWeapon(
  weaponId: string | undefined,
  classId: string,
  gender?: string,
): string {
  if (weaponId === "shortbow" || weaponId === "longbow") {
    return `solar-ranger-${genderVariant(gender)}`;
  }
  return defaultTokenForClass(classId, gender);
}

export function isKaykitHero(miniId: string | undefined): boolean {
  return resolveHeroToken(miniId)?.kind === "kaykit";
}

export function isEmbeddedHero(miniId: string | undefined): boolean {
  return resolveHeroToken(miniId)?.kind === "embedded";
}

export function isEmbeddedFigure(miniId: string | undefined): boolean {
  return isPersonal(miniId) || isEmbeddedHero(miniId) || isEmbeddedMonster(miniId);
}

export function isKaykitMonster(miniId: string | undefined): boolean {
  return miniId !== undefined && isArenaMonsterId(miniId) && !isEmbeddedMonster(miniId);
}

export function isKaykitFigure(miniId: string | undefined): miniId is string {
  return isKaykitHero(miniId) || isKaykitMonster(miniId);
}

export function kaykitWeaponUrl(prop: string): string {
  if (prop.startsWith("Skeleton_")) return `${SKELETONS}/assets/gltf/${prop}.gltf`;
  return `${ADVENTURERS}/Assets/gltf/${prop}.gltf`;
}

export function kaykitLoadout(
  miniId: string | undefined,
  weaponId: string | undefined,
  shield: boolean,
): KaykitLoadout | null {
  if (isEmbeddedMonster(miniId)) return null;
  if (isKaykitMonster(miniId)) {
    return { right: "Skeleton_Blade", left: "Skeleton_Shield_Small_A" };
  }
  if (!isKaykitHero(miniId) && !miniId?.startsWith("solar-") && !elandor(miniId)) return null;
  const fallback = TOKEN_WEAPON[miniId ?? ""] ?? TOKEN_WEAPON[resolveHeroTokenId(miniId) ?? ""];
  const weapon = WEAPON_PROP[weaponId ?? ""] ?? WEAPON_PROP[fallback ?? "longsword"];
  const loadout: KaykitLoadout = { right: null, left: null };
  loadout[weapon.hand] = weapon.prop;
  if (shield && !weapon.twoHanded) loadout.left = "shield_badge";
  return loadout;
}

export function kaykitAttackClip(
  miniId: string | undefined,
  attackKind: AttackKind | undefined,
  weaponId: string | undefined,
): string | null {
  if (isPersonal(miniId)) {
    if (attackKind === "touch" || attackKind === "ranged-touch") return "Ranged_Magic_Shoot";
    if (attackKind === "ranged") return "Ranged_Bow_Release";
    return "Attack";
  }
  const customMonster = resolveMonsterToken(miniId);
  if (customMonster) {
    const clips = customMonster.attackClips;
    if (attackKind === "ranged-touch" && clips.rangedContact) return clips.rangedContact;
    if (attackKind === "natural" && weaponId && clips.byId?.[weaponId]) return clips.byId[weaponId];
    if (attackKind === "ranged-touch" || attackKind === "touch") {
      return customMonster.attackClips.spell ?? customMonster.attackClips.melee;
    }
    if (attackKind === "ranged") {
      return (
        customMonster.attackClips.ranged ??
        customMonster.attackClips.spell ??
        customMonster.attackClips.melee
      );
    }
    if (weaponId && /claw|garra/i.test(weaponId) && customMonster.attackClips.claw) {
      return customMonster.attackClips.claw;
    }
    if (weaponId && /tail|cauda/i.test(weaponId) && customMonster.attackClips.tail) {
      return customMonster.attackClips.tail;
    }
    if (attackKind === "natural" && customMonster.attackClips.natural) {
      return customMonster.attackClips.natural;
    }
    return customMonster.attackClips.melee;
  }
  if (isKaykitMonster(miniId)) {
    return attackKind === "touch" ? "Melee_1H_Attack_Stab" : "Melee_1H_Attack_Slice_Horizontal";
  }
  const token = resolveHeroToken(miniId);
  if (!token && !isKaykitHero(miniId)) return null;

  if (attackKind === "ranged-touch" || attackKind === "touch") {
    return token?.spellClip ?? "Ranged_Magic_Shoot";
  }
  if (elandor(miniId)) {
    return attackKind === "ranged" && attackVisual(miniId, attackKind, weaponId) === "spell"
      ? "Ranged_Magic_Shoot" : "Attack";
  }
  if (attackKind === "ranged") {
    if (weaponId === "shortbow" || weaponId === "longbow") return miniId?.startsWith("solar-ranger-") ? "Solar_Bow" : "Ranged_Bow_Release";
    if (weaponId === "light-crossbow") return "Ranged_2H_Shoot";
    if (token?.attack === "spell") return token.spellClip ?? "Ranged_Magic_Shoot";
    if (token?.attack === "bow") return "Ranged_Bow_Release";
    return "Ranged_Bow_Release";
  }
  if (weaponId === "greatsword" || weaponId === "quarterstaff") return "Melee_2H_Attack_Chop";
  if (weaponId === "dagger" || weaponId === "rapier" || weaponId === "shortspear") {
    return token?.id === "dvinte-ladino" ? "Melee_Dualwield_Attack_Slice" : "Melee_1H_Attack_Stab";
  }
  if (weaponId === "mace" || weaponId === "battleaxe") return "Melee_1H_Attack_Chop";
  return "Melee_1H_Attack_Slice_Horizontal";
}

export function attackVisual(
  miniId: string | undefined,
  attackKind: AttackKind | undefined,
  weaponId: string | undefined,
): HeroAttackVisual {
  const customMonster = resolveMonsterToken(miniId);
  if (customMonster) {
    if (attackKind === "ranged-touch" && customMonster.attackClips.rangedContact) return "melee";
    if (attackKind === "ranged-touch" || attackKind === "touch") return "spell";
    if (attackKind === "ranged" && customMonster.breathVisual) return "spell";
    if (attackKind === "ranged" || customMonster.attack === "bow") return "bow";
    return customMonster.attack;
  }
  if ((miniId?.startsWith("solar-") || elandor(miniId)) && (attackKind==="ranged-touch" || attackKind==="touch"))return "spell";
  if (weaponId === "shortbow" || weaponId === "longbow" || weaponId === "light-crossbow") return "bow";
  if (attackKind === "ranged-touch" || attackKind === "touch") return "spell";
  if (attackKind === "ranged") {
    const token = resolveHeroToken(miniId);
    if (token?.attack === "spell") return "spell";
    return "bow";
  }
  return "melee";
}

export const WHIRLWIND_CLIP_CANDIDATES = [
  "Melee_2H_Attack_Spinning",
  "Whirlwind_Attack",
  "Whirlwind",
  "Attack_Spin",
  "Spin_Attack",
  "Melee_2H_Attack_Spin",
] as const;

/**
 * Seleciona um clip validado de giro/Ataque Giratório presente no rig do token.
 * Prioriza `Melee_2H_Attack_Spinning` (giro 360° horário in-place sem translação de root);
 * retorna null para rigs sem clip de giro, ativando o fallback procedimental 360°.
 */
export function resolveWhirlwindClip(availableClips: readonly string[] | undefined): string | null {
  if (!availableClips || availableClips.length === 0) return null;
  for (const candidate of WHIRLWIND_CLIP_CANDIDATES) {
    if (availableClips.includes(candidate)) return candidate;
  }
  return null;
}

export function monsterMotionClips(miniId: string | undefined): {
  idle: string[];
  walk: string[];
  hit: string[];
  death: string[];
  walkTimeScale?: number;
} {
  const custom = resolveMonsterToken(miniId);
  if (custom) {
    return {
      idle: [custom.clips.idle, "Idle_A", "Idle"],
      walk: [custom.clips.walk, "Walking_A", "Walk"],
      hit: custom.clips.hit ? [custom.clips.hit] : [],
      death: custom.clips.death ? [custom.clips.death] : [],
      walkTimeScale: custom.walkTimeScale,
    };
  }
  return {
    idle: ["Idle_A", "Idle"],
    walk: ["Walking_A", "Walk"],
    hit: ["Hit_A", "Hit"],
    death: ["Death_A", "Death"],
  };
}
