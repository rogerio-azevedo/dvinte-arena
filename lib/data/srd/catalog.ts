import { abilityModifier, armorClass } from "@/lib/rules/character";
import type {
  AbilityScores,
  AttackKind,
  CatalogSupportStatus,
  MonsterAbilityBadge,
  Size,
} from "@/lib/rules/types";
import { KAYKIT_GENERIC_ENEMY, resolveMonsterToken } from "@/lib/minis/kaykit";
import { miniSpec } from "@/lib/minis/manifest";
import { describeMonsterSupport } from "./monster-abilities";
import { MONSTERS } from "./monsters";

export type TokenStatus = "unique" | "generic" | "missing";

export interface MonsterCatalogAttack {
  id: string;
  name: string;
  kind: AttackKind;
  damage: string;
}

export interface MonsterCatalogEntry {
  id: string;
  name: string;
  cr: number;
  size: Size;
  typeLabel: string;
  hp: number;
  ac: number;
  bab: number;
  speed: number;
  reachFeet: number;
  abilities: AbilityScores;
  saves: { fort: number; ref: number; will: number };
  damageReduction: number;
  damageReductionBypass?: string;
  spellResistance: number;
  attacks: MonsterCatalogAttack[];
  hitDice?: string;
  speedText?: string;
  armorClassText?: string;
  reachText?: string;
  fullAttackText?: string;
  specialAttacksText?: string;
  specialQualitiesText?: string;
  token: TokenStatus;
  tokenLabel?: string;
  supportStatus: CatalogSupportStatus;
  supportLabel: string;
  abilityBadges: MonsterAbilityBadge[];
}

export function tokenStatus(miniId: string): TokenStatus {
  const spec = miniSpec(miniId);
  if (!spec) return "missing";
  if (spec.url === KAYKIT_GENERIC_ENEMY) return "generic";
  return "unique";
}

export function listMonsterCatalog(): MonsterCatalogEntry[] {
  return MONSTERS.filter((monster) => !isLegacyAlias(monster.id)).map((monster) => {
    const customToken = resolveMonsterToken(monster.id);
    const ac = armorClass({
      dexMod: abilityModifier(monster.abilities.dex),
      size: monster.size,
      armorBonus: monster.armorBonus,
      shieldBonus: monster.shieldBonus,
      naturalArmor: monster.naturalArmor,
      deflection: monster.deflectionBonus ?? 0,
      dodge: monster.miscAcBonus ?? 0,
      maxDex: null,
    });
    const support = describeMonsterSupport(monster);
    return {
      id: monster.id,
      name: monster.name,
      cr: monster.cr,
      size: monster.size,
      typeLabel: monster.type,
      hp: monster.hp,
      ac,
      bab: monster.bab,
      speed: monster.speed,
      reachFeet: monster.reachFeet,
      abilities: monster.abilities,
      saves: monster.saves,
      damageReduction: monster.damageReduction,
      damageReductionBypass: monster.damageReductionBypass,
      spellResistance: monster.spellResistance,
      attacks: monster.attacks.map((attack) => ({
        id: attack.id,
        name: attack.name,
        kind: attack.kind,
        damage: attack.damage,
      })),
      hitDice: monster.hitDice,
      speedText: monster.speedText,
      armorClassText: monster.armorClassText,
      reachText: monster.reachText,
      fullAttackText: monster.fullAttackText,
      specialAttacksText: monster.specialAttacksText,
      specialQualitiesText: monster.specialQualitiesText,
      token: tokenStatus(monster.id),
      tokenLabel: customToken?.label,
      supportStatus: support.status,
      supportLabel: support.label,
      abilityBadges: support.badges,
    };
  });
}

function isLegacyAlias(id: string): boolean {
  return [
    "kobold",
    "goblin",
    "skeleton",
    "orc",
    "zombie",
    "hobgoblin",
  ].includes(id);
}
