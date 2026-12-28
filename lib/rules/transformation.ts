import {
  ARMOR_DRAGONSHAPE_MAX_DURATION_SECONDS,
  ARMOR_DRAGONSHAPE_SOURCE_KIND,
  ARMOR_DRAGONSHAPE_SOURCE_LABEL_PT,
  DEFAULT_DRAGONSHAPE_ADJUDICATION_POLICY,
  DRAGONSHAPE_CANDIDATE_FORMS,
  canPersistDragonshapeActivationInContext,
  consumeArmorDailyCharge,
  evaluateDragonshapeFormEligibility,
  filterDragonshapeFormAbilities,
  getDragonshapeCandidateForm,
  planArmorDragonshapeActivation,
  type ArmorDragonshapeActiveTransformationContract,
  type DragonshapeColor,
} from "./armor-dragonshape";
import { MONSTER_CATALOG_REVISION } from "@/lib/data/srd/monster-abilities";
import { MONSTERS, type MonsterDef } from "@/lib/data/srd/monsters";
import {
  canonicalizeNaturalAttackSlug,
  classifyMonsterAbilitySpec,
  classifySrdAttackOrigin,
  getCuratedTransformationFormProfile,
  isLegitimateNaturalAttackName,
  normalizeTransformedNaturalAttack,
  resolveTransformedAbilitiesAtTrigger,
  resolveTransformedAbilitySpecAtTrigger,
  resolveTransformedActorTriggerMetrics,
  scaleTransformedAbilitySpecForHero,
  type TransformedAbilityProvenance,
  type TransformedAbilityTriggerResolution,
  type TransformedActorTriggerMetrics,
  type TransformedTriggerActorInput,
} from "@/lib/data/srd/transformation-abilities";
import { deriveLegacyTransformedAttacks, deriveLegacyTransformedSpecialAbilities } from "./transformation-legacy";
import { tokenStatus } from "@/lib/data/srd/catalog";
import { druidWildShapeLimits } from "@/lib/game/multiclass";
import { effectiveAbilityScoreFast } from "./ability-breakdown";
import { abilityModifier } from "./character";
import { hasCondition, heal, syncVitalConditions } from "./conditions";
import { combatantElevationFeet, footprintCells, footprintSupported, isCombatantAirborne } from "./terrain";
import { canOccupySpace3D } from "./flight";
import { applyMorphicWeaponOverlay, morphicBodyHpBonusForActor } from "./warshaper";
import { projectPolymorphWeapon } from "./equipment-property-runtime/polymorph-equipment";
import {
  evaluateWildShapeEquipmentForForm,
  getCombatantEquipmentProfile,
  getCombatantNaturalAttackEnhancement,
  getSnapshotEquipmentState,
  getWildShapeEquipmentState,
  isLegacyTransformationSnapshot,
  setCombatantNaturalAttackEnhancement,
  setSnapshotEquipmentState,
  setWildShapeEquipmentStateOnCombatant,
  setWildShapeEquipmentStateOnTransformation,
  type WildShapeEquipmentState,
} from "./wild-shape-equipment";
import type {
  Ability,
  AbilityScores,
  AbilitySpec,
  ActiveTransformation,
  AttackProfile,
  CombatState,
  Combatant,
  DamageType,
  NaturalSlot,
  Position,
  Size,
  TransformationBaseSnapshot,
  TransformationSourceKind,
} from "./types";

/** 1 rodada de combate D&D 3.5 = 6 segundos de tempo de jogo. */
export const COMBAT_ROUND_SECONDS = 6;

const PRIORITY_WILD_SHAPE_IDS = [
  "fleshraker",
  "megaraptor",
  "deinonychus",
  "bear-brown",
  "bear-polar",
  "dire-wolf",
  "dire-lion",
  "tiger",
  "wolf",
  "bear-black",
  "eagle",
  "dire-boar",
  "dire-ape",
];

const PRIORITY_POLYMORPH_IDS = [
  "war-troll",
  "cave-troll",
  "troll",
  "fleshraker",
  "megaraptor",
  "five-headed-hydra",
  "hill-giant",
];

const POLYMORPH_ALLOWED_TYPES = new Set([
  "aberration",
  "animal",
  "dragon",
  "fey",
  "giant",
  "humanoid",
  "magical beast",
  "monstrous humanoid",
  "ooze",
  "plant",
  "vermin",
]);

/** Tipos de criatura cuja anatomia normalmente permite fala/gestos e equipamento compatível. */
const SPELLCASTING_CAPABLE_TYPES = new Set(["humanoid", "giant", "fey", "monstrous humanoid"]);

const NATURAL_DAMAGE_TYPE_BY_NAME: ReadonlyArray<[RegExp, DamageType]> = [
  [/tail\s+blades?/i, "slashing"],
  [/bite|sting|gore|horn|beak|tusk|quill|spike|mandible|snakes/i, "piercing"],
  [/claw|talon|rake|foreclaw|pincer/i, "slashing"],
  [/slam|tail|hoof|hooves|wing|tentacle|tendril|vine|pseudopod|buffet|stamp|trample|head\s*butt|ram|arm|forelimb|coil\s+whip/i, "bludgeoning"],
];

export interface TransformationFormOption {
  id: string;
  name: string;
  size: Size;
  type: string;
  hd: number;
  speed: number;
  flySpeed?: number;
  flyManeuverability?: Combatant["flyManeuverability"];
  reachFeet: number;
  naturalArmor: number;
  abilities: AbilityScores;
  attacks: AttackProfile[];
  visualAssetStatus: "unique" | "fallback";
  isPriority: boolean;
}

export interface TransformationEligibility {
  eligible: boolean;
  reasonPt?: string;
  hd: number;
}

/**
 * Extrai a contagem numérica de Dados de Vida (DV) de uma entrada do bestiário.
 * Ex.: "4d8+8 (26 hp)" -> 4; "8d8+43 (79 hp)" -> 8; "1/2 d8 (2 hp)" -> 0.5.
 */
export function parseMonsterHitDiceCount(hitDiceText?: string, fallbackHp?: number): number {
  if (hitDiceText) {
    const frac = hitDiceText.match(/^(\d+)\s*\/\s*(\d+)\s*d\d+/i);
    if (frac) {
      const denom = Number(frac[2]);
      if (denom > 0) return Number(frac[1]) / denom;
    }
    const whole = hitDiceText.match(/^(\d+)\s*d\d+/i);
    if (whole) return Number(whole[1]);
  }
  return Math.max(1, Math.round((fallbackHp ?? 8) / 6));
}

function normalizedCreatureTypeBase(typeLabel: string): string {
  return typeLabel
    .replace(/\([^)]*\)/g, "")
    .trim()
    .toLowerCase();
}

export function hasFormUniqueVisualAsset(formId: string): boolean {
  return tokenStatus(formId) === "unique";
}

/**
 * Valida se uma forma do bestiário é elegível para Forma Selvagem de Druida (PHB 3.5 + errata Alternate Form).
 * Usa exclusivamente `druidLevel` (jamais o nível total multiclasse com Metamorfo de Guerra).
 */
export function isEligibleWildShapeForm(
  monster: MonsterDef,
  druidLevel: number,
  familiarIds?: readonly string[],
): TransformationEligibility {
  const hd = parseMonsterHitDiceCount(monster.hitDice, monster.hp);
  const limits = druidWildShapeLimits(druidLevel);
  if (!limits) {
    return {
      eligible: false,
      hd,
      reasonPt: "Forma Selvagem exige ao menos 5 níveis de Druida.",
    };
  }
  const typeLower = monster.type.toLowerCase();
  if (monster.swarm || /\bswarm\b/i.test(typeLower)) {
    return {
      eligible: false,
      hd,
      reasonPt: `${monster.name} é um enxame e não pode ser assumido por Forma Selvagem.`,
    };
  }
  if (!/^animal\b/i.test(typeLower)) {
    return {
      eligible: false,
      hd,
      reasonPt: `${monster.name} (${monster.type}) não é um Animal elegível para Forma Selvagem.`,
    };
  }
  if (!limits.allowedSizes.includes(monster.size as (typeof limits.allowedSizes)[number])) {
    return {
      eligible: false,
      hd,
      reasonPt: `${monster.name} (${monster.size}) excede os tamanhos permitidos para Druida nível ${druidLevel}.`,
    };
  }
  if (hd > limits.maxHitDice) {
    return {
      eligible: false,
      hd,
      reasonPt: `${monster.name} possui ${hd} DV, acima do limite de ${limits.maxHitDice} DV para Druida nível ${druidLevel}.`,
    };
  }
  if (familiarIds && familiarIds.length > 0 && !familiarIds.includes(monster.id)) {
    return {
      eligible: false,
      hd,
      reasonPt: `${monster.name} não consta entre as formas animais familiares do personagem.`,
    };
  }
  return { eligible: true, hd };
}

/**
 * Valida se uma forma do bestiário é elegível para a magia Metamorfose (Polymorph, SRD 3.5).
 * Teto de DV = min(15, nível de conjurador, DV do alvo). Exclui constructos, elementais,
 * extraplanares, mortos-vivos, incorpóreos e enxames.
 */
export function isEligiblePolymorphForm(
  monster: MonsterDef,
  casterLevel: number,
  targetHd: number,
): TransformationEligibility {
  const hd = parseMonsterHitDiceCount(monster.hitDice, monster.hp);
  if (casterLevel < 1 || targetHd < 1) {
    return { eligible: false, hd, reasonPt: "Nível de conjurador ou DV do alvo inválido para Metamorfose." };
  }
  if (monster.undead || monster.construct || monster.incorporeal) {
    return {
      eligible: false,
      hd,
      reasonPt: `${monster.name} possui tipo/subtipo não permitido por Metamorfose.`,
    };
  }
  const typeLower = monster.type.toLowerCase();
  if (monster.swarm || /\b(?:swarm|incorporeal)\b/i.test(typeLower)) {
    return {
      eligible: false,
      hd,
      reasonPt: `${monster.name} não pode ser assumido por Metamorfose.`,
    };
  }
  const baseType = normalizedCreatureTypeBase(monster.type);
  if (!POLYMORPH_ALLOWED_TYPES.has(baseType)) {
    return {
      eligible: false,
      hd,
      reasonPt: `${monster.name} (${monster.type}) não é um tipo elegível para Metamorfose.`,
    };
  }
  const cap = Math.min(15, casterLevel, targetHd);
  if (hd > cap) {
    return {
      eligible: false,
      hd,
      reasonPt: `${monster.name} possui ${hd} DV, acima do teto de ${cap} DV (mín. entre 15, NC ${casterLevel} e DV ${targetHd}).`,
    };
  }
  return { eligible: true, hd };
}

/**
 * Valida se uma forma do bestiário é elegível para Metamorfose Dracônica (Draconomicon p. 79).
 * Mesmos tipos vivos de Metamorfose (não restringe a dragão), porém teto de DV = min(20, NC, DV próprios).
 */
export function isEligibleDraconicPolymorphForm(
  monster: MonsterDef,
  casterLevel: number,
  targetHd: number,
): TransformationEligibility {
  const hd = parseMonsterHitDiceCount(monster.hitDice, monster.hp);
  if (casterLevel < 1 || targetHd < 1) {
    return { eligible: false, hd, reasonPt: "Nível de conjurador ou DV próprio inválido para Metamorfose Dracônica." };
  }
  if (monster.undead || monster.construct || monster.incorporeal) {
    return {
      eligible: false,
      hd,
      reasonPt: `${monster.name} possui tipo/subtipo não permitido por Metamorfose Dracônica.`,
    };
  }
  const typeLower = monster.type.toLowerCase();
  if (monster.swarm || /\b(?:swarm|incorporeal)\b/i.test(typeLower)) {
    return {
      eligible: false,
      hd,
      reasonPt: `${monster.name} não pode ser assumido por Metamorfose Dracônica.`,
    };
  }
  const baseType = normalizedCreatureTypeBase(monster.type);
  if (!POLYMORPH_ALLOWED_TYPES.has(baseType)) {
    return {
      eligible: false,
      hd,
      reasonPt: `${monster.name} (${monster.type}) não é um tipo elegível para Metamorfose Dracônica.`,
    };
  }
  const cap = Math.min(20, casterLevel, targetHd);
  if (hd > cap) {
    return {
      eligible: false,
      hd,
      reasonPt: `${monster.name} possui ${hd} DV, acima do teto de ${cap} DV (mín. entre 20, NC ${casterLevel} e DV ${targetHd}).`,
    };
  }
  return { eligible: true, hd };
}

function inferNaturalDamageType(name: string): DamageType {
  for (const [pattern, dmgType] of NATURAL_DAMAGE_TYPE_BY_NAME) {
    if (pattern.test(name)) return dmgType;
  }
  return "bludgeoning";
}

function localizeNaturalNamePt(raw: string, index: number, count: number): string {
  const clean = raw.trim().toLowerCase().replace(/\s+/g, " ");
  const side = count === 2 ? (index === 0 ? " esquerda" : " direita") : count > 2 ? ` #${index + 1}` : "";
  if (/^foreclaws?$/.test(clean)) return `Garra dianteira${side}`;
  if (/^claws?$/.test(clean)) return `Garra${side}`;
  if (/^talons?$/.test(clean)) return count > 1 ? `Garra dos pés${side}` : "Garras dos pés";
  if (/^bites?$/.test(clean)) return count > 1 ? `Mordida${side}` : "Mordida";
  if (/^tail\s+blades?$/.test(clean)) return count > 1 ? `Lâmina da cauda${side}` : "Lâminas da cauda";
  if (/^tail(\s+slap)?$/.test(clean)) return count > 1 ? `Cauda${side}` : "Cauda";
  if (/^gores?$/.test(clean)) return "Chifrada";
  if (/^horns?$/.test(clean)) return count > 1 ? `Chifre${side}` : "Chifre";
  if (/^tusks?$/.test(clean)) return count > 1 ? `Presa${side}` : "Presa";
  if (/^slams?$/.test(clean)) return `Pancada${side}`;
  if (/^hoof$|^hooves$/.test(clean)) return `Casco${side}`;
  if (/^stamps?$/.test(clean)) return `Pisotear${side}`;
  if (/^stings?$/.test(clean)) return "Ferrão";
  if (/^wings?$/.test(clean)) return `Asa${side}`;
  if (/^tentacle\s+rakes?$/.test(clean)) return `Tentáculo${side}`;
  if (/^tentacles?$/.test(clean)) return `Tentáculo${side}`;
  if (/^tendrils?$/.test(clean)) return `Gavinha${side}`;
  if (/^pincers?$/.test(clean)) return `Pinça${side}`;
  if (/^head\s*butt$/.test(clean)) return "Cabeçada";
  if (/^snakes?$/.test(clean)) return "Serpentes";
  if (/^ram$/.test(clean)) return "Aríete";
  if (/^beaks?$/.test(clean)) return "Bico";
  if (/^mandibles?$/.test(clean)) return count > 1 ? `Mandíbula${side}` : "Mandíbula";
  if (/^coil\s+whips?$/.test(clean)) return "Chicote corporal";
  return count > 1 ? `${raw.trim()}${side}` : raw.trim();
}

const DERIVED_ATTACKS_CACHE = new WeakMap<
  MonsterDef,
  { attacks: AttackProfile[]; naturalSlots: NaturalSlot[] }
>();

export interface DeriveTransformedAttacksOptions {
  /** Verdadeiro somente quando o PRÓPRIO herói/ator possui o talento Ataques Múltiplos (-2 em secundários). */
  hasMultiattack?: boolean;
}

/**
 * Deriva os ataques naturais e slots da forma a partir do perfil curado de transformação,
 * do overlay curado do monstro ou da rotina `fullAttackText` do SRD 3.5.
 * Normaliza bônus de ataque/dano para o herói (jamais copiando Foco em Arma ou Ataques Múltiplos do monstro)
 * e garante IDs canônicos únicos consistentes entre overlays, fallback e Arma Mórfica.
 */
export function deriveTransformedAttacks(
  monster: MonsterDef,
  options?: DeriveTransformedAttacksOptions,
): {
  attacks: AttackProfile[];
  naturalSlots: NaturalSlot[];
} {
  let base = DERIVED_ATTACKS_CACHE.get(monster);
  if (!base) {
    base = computeDerivedTransformedAttacks(monster);
    DERIVED_ATTACKS_CACHE.set(monster, base);
  }
  const hasMultiattack = Boolean(options?.hasMultiattack);
  const attacks = base.attacks.map((atk) => ({
    ...atk,
    ...(hasMultiattack && atk.naturalRole === "secondary" ? { attackBonus: -2 } : {}),
  }));
  const naturalSlots = base.naturalSlots.map((slot) => ({ ...slot }));
  return { attacks, naturalSlots };
}

function uniqueAttackId(candidate: string, used: Set<string>): string {
  if (!used.has(candidate)) {
    used.add(candidate);
    return candidate;
  }
  let idx = 2;
  while (used.has(`${candidate}-${idx}`)) idx += 1;
  const next = `${candidate}-${idx}`;
  used.add(next);
  return next;
}

function computeDerivedTransformedAttacks(monster: MonsterDef): {
  attacks: AttackProfile[];
  naturalSlots: NaturalSlot[];
} {
  // 1) Perfil curado de transformação (ex.: ursos, felinos atrozes, gorila atroz, minotauro)
  const curatedProfile = getCuratedTransformationFormProfile(monster.id);
  if (curatedProfile) {
    const sole = curatedProfile.attacks.length === 1;
    const attacks = curatedProfile.attacks.map((atk) =>
      normalizeTransformedNaturalAttack(atk, {
        reachFeet: atk.reachFeet || monster.reachFeet,
        isSoleNaturalAttack: sole,
      }),
    );
    const naturalSlots = curatedProfile.naturalSlots.map((slot) => ({ ...slot }));
    return { attacks, naturalSlots };
  }

  // 2) Monstro já possui overlay curado multi-ataque (ex.: Fleshraker, Deinonychus, Megaraptor, Cave Troll, Wolf, Lion, Tiger, Leopard, Troll)
  if (monster.naturalSlots && monster.naturalSlots.length > 0 && monster.attacks.length > 0) {
    const slotAttackIds = new Set(monster.naturalSlots.map((slot) => slot.attackId));
    const naturalOnly = monster.attacks.filter(
      (atk) => atk.kind === "natural" && slotAttackIds.has(atk.id),
    );
    const sourceAttacks =
      naturalOnly.length > 0
        ? naturalOnly
        : monster.attacks.filter((atk) => atk.kind === "natural");
    if (sourceAttacks.length > 0) {
      const sole = sourceAttacks.length === 1;
      const attacks = sourceAttacks.map((atk) =>
        normalizeTransformedNaturalAttack(atk, {
          reachFeet: atk.reachFeet || monster.reachFeet,
          isSoleNaturalAttack: sole,
        }),
      );
      const attackIds = new Set(attacks.map((a) => a.id));
      const naturalSlots = monster.naturalSlots
        .filter((slot) => attackIds.has(slot.attackId))
        .map((slot) => ({ ...slot }));
      return { attacks, naturalSlots };
    }
  }

  // 3) Parseia todas as alternativas de `fullAttackText` SRD separando armas manufaturadas/à distância
  //    de armas naturais anatômicas legítimas (ex.: Hill Giant ignora Greatclub e Rock e preserva `2 slams`;
  //    Ogre/Orc/Bugbear retornam zero armas naturais sem fabricar clava/espada grátis).
  const fullText = monster.fullAttackText?.trim();
  if (fullText === "—" || fullText === "-") {
    return { attacks: [], naturalSlots: [] };
  }
  if (fullText) {
    interface ParsedAlternativeCandidate {
      altIdx: number;
      hasManufactured: boolean;
      attacks: AttackProfile[];
      naturalSlots: NaturalSlot[];
    }

    const alternatives = fullText
      .split(/(?:\s*;\s*or\s+|\s+or\s+)/i)
      .map((alt) => alt.trim())
      .filter(Boolean);
    const candidates: ParsedAlternativeCandidate[] = [];

    alternatives.forEach((alt, altIdx) => {
      const segments = alt
        .split(/(?:,?\s+and\s+|\s*;\s*|\s*,\s*(?=\d*\s*[A-Za-z]))/i)
        .map((s) => s.replace(/^or\s+/i, "").trim())
        .filter(Boolean);

      let hasManufactured = false;
      const naturalSegments: Array<{ count: number; rawName: string; dice: string }> = [];

      for (const seg of segments) {
        if (/\branged\b/i.test(seg)) {
          continue;
        }
        if (/\bmelee\s+touch\b/i.test(seg)) {
          continue;
        }
        const stdMatch = seg.match(
          /^(?:(\d+)\s+)?([A-Za-z][A-Za-z' -]*?)\s+[+-]\d+(?:\/[+-]\d+)*\s+melee\*?\s*\((\d+d\d+|1(?=\)|\s))/i,
        );
        const epicOrderMatch = !stdMatch
          ? seg.match(
              /^(?:(\d+)\s+)?([A-Za-z][A-Za-z' -]*?)\s+[+-]\d+(?:\/[+-]\d+)*\s*\((\d+d\d+)(?:[^()]|\([^()]*\))*\)\s+melee\*?/i,
            )
          : null;
        const m = stdMatch ?? epicOrderMatch;
        if (!m) {
          // Detecta armas mágicas/manufaturadas com prefixo +N (ex.: "+2 frost greataxe", "2 +10 keen bastard swords")
          if (/^(?:\d+\s+)?[+-]\d+\b.*\bmelee\b/i.test(seg)) {
            hasManufactured = true;
          }
          continue;
        }
        const count = m[1] ? Math.min(12, Math.max(1, Number(m[1]))) : 1;
        const rawName = m[2]!.trim();
        const dice = m[3]! === "1" ? "1d1" : m[3]!;
        const origin = classifySrdAttackOrigin(rawName, "melee");
        if (origin === "manufactured") {
          hasManufactured = true;
          continue;
        }
        if (origin !== "natural") {
          continue;
        }
        naturalSegments.push({ count, rawName, dice });
      }

      if (naturalSegments.length === 0) return;

      const parsedAttacks: AttackProfile[] = [];
      const parsedSlots: NaturalSlot[] = [];
      const usedIds = new Set<string>();
      const totalNaturalCount = naturalSegments.reduce((sum, s) => sum + s.count, 0);

      naturalSegments.forEach((seg, segIdx) => {
        const role: "primary" | "secondary" = segIdx === 0 ? "primary" : "secondary";
        const isSingleTotalAttack = totalNaturalCount === 1;
        const strMultiplier = isSingleTotalAttack ? 1.5 : role === "primary" ? 1 : 0.5;
        const attackBonus = role === "secondary" ? -5 : 0;
        const baseSlug = canonicalizeNaturalAttackSlug(seg.rawName);
        const dmgType = inferNaturalDamageType(seg.rawName);
        const canTrip = Boolean(monster.attacks[0]?.trip) && role === "primary";

        for (let i = 0; i < seg.count; i += 1) {
          const suffix =
            seg.count === 2 ? (i === 0 ? "-left" : "-right") : seg.count > 2 ? `-${i + 1}` : "";
          const id = uniqueAttackId(`${baseSlug}${suffix}`, usedIds);
          const label = localizeNaturalNamePt(seg.rawName, i, seg.count);
          parsedAttacks.push({
            id,
            name: label,
            kind: "natural",
            damage: seg.dice,
            damageType: dmgType,
            critRange: 20,
            critMultiplier: 2,
            rangeIncrement: 0,
            reachFeet: monster.reachFeet,
            attackBonus,
            damageBonus: 0,
            slotId: id,
            naturalRole: role,
            strMultiplier,
            unarmed: true,
            ...(canTrip ? { trip: true } : {}),
          });
          parsedSlots.push({
            id,
            attackId: id,
            role,
            label,
          });
        }
      });

      if (parsedAttacks.length === 1) {
        const soleAtk = parsedAttacks[0]!;
        soleAtk.naturalRole = "primary";
        soleAtk.attackBonus = 0;
        soleAtk.strMultiplier = 1.5;
        parsedSlots[0]!.role = "primary";
      }

      candidates.push({
        altIdx,
        hasManufactured,
        attacks: parsedAttacks,
        naturalSlots: parsedSlots,
      });
    });

    if (candidates.length > 0) {
      candidates.sort((a, b) => {
        if (a.hasManufactured !== b.hasManufactured) return a.hasManufactured ? 1 : -1;
        if (b.attacks.length !== a.attacks.length) return b.attacks.length - a.attacks.length;
        return a.altIdx - b.altIdx;
      });
      const winner = candidates[0]!;
      return { attacks: winner.attacks, naturalSlots: winner.naturalSlots };
    }

    // `fullAttackText` existe mas só continha armas manufaturadas/à distância (ex.: Ogro, Orc, Bugbear):
    // JAMAIS fabricar clava/espada como arma natural!
    return { attacks: [], naturalSlots: [] };
  }

  // 4) Fallback seguro apenas quando não há `fullAttackText`: aceita estritamente armas naturais legítimas
  //    (jamais promove `longsword`/`dagger` manufaturados para `kind: "natural"`).
  const legitimateNaturalFallback = monster.attacks.filter(
    (atk) => atk.kind === "natural" && isLegitimateNaturalAttackName(atk.name || atk.id),
  );
  if (legitimateNaturalFallback.length === 0) {
    return { attacks: [], naturalSlots: [] };
  }
  const usedIds = new Set<string>();
  const sole = legitimateNaturalFallback.length === 1;
  const fallbackAttacks = legitimateNaturalFallback.map((atk, idx) => {
    const id = uniqueAttackId(atk.id || `natural-${idx + 1}`, usedIds);
    const role: "primary" | "secondary" =
      atk.naturalRole ?? (idx === 0 ? "primary" : "secondary");
    return normalizeTransformedNaturalAttack(
      { ...atk, id, slotId: id, naturalRole: role },
      { reachFeet: atk.reachFeet || monster.reachFeet, isSoleNaturalAttack: sole },
    );
  });
  const fallbackSlots: NaturalSlot[] = fallbackAttacks.map((atk) => ({
    id: atk.slotId ?? atk.id,
    attackId: atk.id,
    role: atk.naturalRole ?? "primary",
    label: atk.name,
  }));
  return { attacks: fallbackAttacks, naturalSlots: fallbackSlots };
}

/**
 * Compõe a lista final de ataques de um combatente transformado separando estritamente:
 * - Armas naturais derivadas da forma (+ eventual único slot de Arma Mórfica), registradas em `naturalSlots`.
 * - Equipamentos reais autorizados do próprio herói (`baseSnapshot.attacks` com `kind !== "natural"`),
 *   preservados SOMENTE quando `equipmentMelds === false` (ex.: Metamorfose em Gigante/Humanoide/Fada/Humanoide Monstruoso),
 *   sem jamais fabricar armas da ficha do monstro e sem misturá-los em `naturalSlots` ou gatilhos de ataques naturais.
 */
export function composeTransformedCombatantAttacks(
  baseSnapshot: Pick<TransformationBaseSnapshot, "attacks" | "reachFeet">,
  naturalAttacks: readonly AttackProfile[],
  naturalSlots: readonly NaturalSlot[],
  opts: { equipmentMelds: boolean; formReachFeet: number },
): { attacks: AttackProfile[]; naturalSlots: NaturalSlot[] } {
  const attacks: AttackProfile[] = naturalAttacks.map((atk) => structuredClone(atk));
  const slots: NaturalSlot[] = naturalSlots.map((slot) => ({ ...slot }));
  if (opts.equipmentMelds) {
    return { attacks, naturalSlots: slots };
  }

  const usedIds = new Set(attacks.map((a) => a.id));
  for (const baseAtk of baseSnapshot.attacks) {
    // Armas naturais do corpo original são substituídas pela nova forma; apenas armas reais equipadas permanecem.
    if (baseAtk.kind === "natural") continue;
    const cloned = structuredClone(baseAtk);
    const id = uniqueAttackId(cloned.id || "equipped-weapon", usedIds);
    const isMelee = cloned.kind === "melee" || cloned.kind === "touch";
    const isReachWeapon = isMelee && cloned.reachFeet > baseSnapshot.reachFeet;
    const reachFeet = isMelee
      ? isReachWeapon
        ? Math.max(cloned.reachFeet, opts.formReachFeet * 2)
        : opts.formReachFeet
      : cloned.reachFeet;
    attacks.push({
      ...cloned,
      id,
      reachFeet,
    });
  }
  return { attacks, naturalSlots: slots };
}

export interface DeriveTransformedAbilitiesOptions {
  /** DV totais do ator transformado (herói mantém próprios DV segundo errata Alternate Form). */
  actorHd?: number;
  /** Força efetiva do ator transformado (forma + Corpo Mórfico + gear não mesclado). */
  effectiveStr?: number;
  /** Constituição efetiva do ator transformado (forma + Corpo Mórfico + gear não mesclado). */
  effectiveCon?: number;
  /** IDs canônicos de ataque da forma base (excluindo armas mórficas recém-criadas). */
  allowedAttackIds?: readonly string[];
  /** IDs de armas corpo a corpo manufaturadas do próprio herói retidas na forma (ex.: clava em Golpe Pasmante do Troll de Guerra). */
  heldMeleeWeaponAttackIds?: readonly string[];
}

/**
 * Filtra e adapta habilidades especiais da forma segundo a errata D&D 3.5 de Forma Alternativa / Metamorfose:
 * - Usa allowlist tipada conservadora (`classifyMonsterAbilitySpec`): jamais amplia automaticamente `kind` desconhecido.
 * - Concede **ataques especiais extraordinários** verificados (trip, improved-grab, constrict, poison, pounce, rend).
 * - **NÃO** concede **qualidades especiais extraordinárias** (cura acelerada, regeneração, faro), habilidades **Sob** (sopro dracônico, olhar, rapidez) nem **SM**.
 * - Mapeia `attackIds` estritamente para IDs canônicos da forma base (nunca para novas armas mórficas `morphic-*`).
 * - Calcula CDs (veneno: 10 + floor(DV/2) + mod CON) e danos (Dilacerar/Constrição pela FOR efetiva) a partir do herói quando `options` é informado.
 */
export function deriveTransformedSpecialAbilities(
  monster: MonsterDef,
  sourceKind: TransformationSourceKind,
  options?: DeriveTransformedAbilitiesOptions,
): AbilitySpec[] {
  if (sourceKind === ARMOR_DRAGONSHAPE_SOURCE_KIND) {
    // Allowlist estrita da Armadura da Forma Dracônica: zero sopro (Sob), zero talento Dragon Wild Shape, zero Su/Sp/Ex SQ.
    return [...filterDragonshapeFormAbilities(monster).grantedSpecs];
  }
  const curatedProfile = getCuratedTransformationFormProfile(monster.id);
  const canonicalAttackIds = (
    options?.allowedAttackIds ?? deriveTransformedAttacks(monster).attacks.map((a) => a.id)
  ).filter((id) => !id.startsWith("morphic-"));
  const allowedAttackSet = new Set(canonicalAttackIds);

  // Coleta specs candidatos sem duplicação de ID (perfil curado de transformação tem prioridade sobre overlay genérico)
  const candidates: AbilitySpec[] = [];
  const seenSpecIds = new Set<string>();
  if (curatedProfile) {
    for (const spec of curatedProfile.abilitiesSpec) {
      if (seenSpecIds.has(spec.id)) continue;
      seenSpecIds.add(spec.id);
      candidates.push(spec);
    }
  }
  for (const spec of monster.abilitiesSpec ?? []) {
    if (seenSpecIds.has(spec.id)) continue;
    seenSpecIds.add(spec.id);
    candidates.push(spec);
  }

  if (candidates.length === 0) return [];

  const hasHeroScalingContext =
    options?.actorHd !== undefined ||
    options?.effectiveStr !== undefined ||
    options?.effectiveCon !== undefined;
  const scalingCtx = hasHeroScalingContext
    ? {
        actorHd: options?.actorHd ?? Math.max(1, Math.floor(parseMonsterHitDiceCount(monster.hitDice, monster.hp))),
        effectiveStr: options?.effectiveStr ?? monster.abilities.str,
        effectiveCon: options?.effectiveCon ?? monster.abilities.con,
      }
    : null;

  const specs: AbilitySpec[] = [];
  for (const rawSpec of candidates) {
    const classification = classifyMonsterAbilitySpec(rawSpec, sourceKind);
    if (!classification.allowed) continue;

    let spec = scalingCtx
      ? scaleTransformedAbilitySpecForHero(rawSpec, monster.id, scalingCtx)
      : structuredClone(rawSpec);

    if (spec.attackIds && spec.attackIds.length > 0) {
      const extraWeaponIds =
        spec.id === "war-troll-dazing-blow"
          ? (options?.heldMeleeWeaponAttackIds ?? []).filter((id) => !id.startsWith("morphic-"))
          : [];
      const mapped = [
        ...spec.attackIds.filter((id) => allowedAttackSet.has(id)),
        ...extraWeaponIds,
      ];
      const uniqueMapped = Array.from(new Set(mapped));
      if (uniqueMapped.length === 0) continue;
      spec = { ...spec, attackIds: uniqueMapped };
    } else if (spec.trigger === "on-hit" && canonicalAttackIds.length > 0) {
      // Garante que gatilhos pós-acerto nunca se vinculem inadvertidamente a novas armas mórficas (`morphic-*`).
      spec = { ...spec, attackIds: [...canonicalAttackIds] };
    }

    specs.push(spec);
  }
  return specs;
}

const LEGACY_SHORT_MONSTER_IDS = new Set([
  "kobold",
  "goblin",
  "skeleton",
  "orc",
  "zombie",
  "hobgoblin",
]);

let cachedCanonicalMonsters: MonsterDef[] | null = null;
let cachedAnimalMonsters: MonsterDef[] | null = null;

function getCanonicalMonsters(): MonsterDef[] {
  if (!cachedCanonicalMonsters) {
    const seen = new Set<string>();
    cachedCanonicalMonsters = [];
    for (const monster of MONSTERS) {
      if (seen.has(monster.id) || LEGACY_SHORT_MONSTER_IDS.has(monster.id)) continue;
      seen.add(monster.id);
      cachedCanonicalMonsters.push(monster);
    }
  }
  return cachedCanonicalMonsters;
}

function getAnimalMonsters(): MonsterDef[] {
  if (!cachedAnimalMonsters) {
    cachedAnimalMonsters = getCanonicalMonsters().filter((m) => /^animal\b/i.test(m.type));
  }
  return cachedAnimalMonsters;
}

export function listEligibleTransformationForms(
  actor: Pick<
    Combatant,
    | "druidLevel"
    | "level"
    | "casterLevel"
    | "familiarWildShapeFormIds"
    | "familiarDragonFormIds"
    | "familiarDragonColors"
    | "armorDragonshapeInstance"
    | "dragonshapePolicy"
    | "companionMeta"
  >,
  sourceKind: TransformationSourceKind,
  options?: { casterLevel?: number; search?: string; limit?: number },
): TransformationFormOption[] {
  const druidLevel = actor.druidLevel ?? 0;
  const casterLevel = options?.casterLevel ?? actor.casterLevel ?? 0;
  const priorityOrder =
    sourceKind === "polymorph" || sourceKind === "draconic-polymorph"
      ? PRIORITY_POLYMORPH_IDS
      : PRIORITY_WILD_SHAPE_IDS;
  const searchLower = options?.search?.trim().toLowerCase() ?? "";

  if (sourceKind === ARMOR_DRAGONSHAPE_SOURCE_KIND) {
    if (!actor.armorDragonshapeInstance) return [];
    const monsterById = new Map(getCanonicalMonsters().map((m) => [m.id, m]));
    const dragonForms: TransformationFormOption[] = [];
    for (const candidate of DRAGONSHAPE_CANDIDATE_FORMS) {
      const monster = monsterById.get(candidate.formId);
      if (!monster) continue;
      const elig = evaluateDragonshapeFormEligibility({
        actor: {
          druidLevel,
          characterLevel: actor.level,
          isCompanion: Boolean(actor.companionMeta),
          familiarDragonFormIds: actor.familiarDragonFormIds,
          familiarDragonColors: actor.familiarDragonColors,
        },
        equippedArmorInstance: actor.armorDragonshapeInstance,
        formId: candidate.formId,
        monster,
        policy: actor.dragonshapePolicy ?? DEFAULT_DRAGONSHAPE_ADJUDICATION_POLICY,
      });
      if (!elig.eligible || elig.hd === null) continue;
      if (
        searchLower &&
        !monster.id.toLowerCase().includes(searchLower) &&
        !monster.name.toLowerCase().includes(searchLower)
      ) {
        continue;
      }
      const derived = deriveTransformedAttacks(monster);
      dragonForms.push({
        id: monster.id,
        name: monster.name,
        size: monster.size,
        type: monster.type,
        hd: elig.hd,
        speed: monster.speed,
        ...(monster.flySpeed && monster.flyManeuverability
          ? { flySpeed: monster.flySpeed, flyManeuverability: monster.flyManeuverability }
          : {}),
        reachFeet: monster.reachFeet,
        naturalArmor: monster.naturalArmor,
        abilities: { ...monster.abilities },
        attacks: derived.attacks,
        visualAssetStatus: hasFormUniqueVisualAsset(monster.id) ? "unique" : "fallback",
        isPriority: true,
      });
    }
    dragonForms.sort((a, b) => b.hd - a.hd || a.name.localeCompare(b.name));
    return options?.limit ? dragonForms.slice(0, options.limit) : dragonForms;
  }

  const candidates =
    sourceKind === "wild-shape" ? getAnimalMonsters() : getCanonicalMonsters();
  const forms: TransformationFormOption[] = [];

  for (const monster of candidates) {

    let elig: TransformationEligibility;
    if (sourceKind === "wild-shape") {
      elig = isEligibleWildShapeForm(monster, druidLevel, actor.familiarWildShapeFormIds);
    } else if (sourceKind === "polymorph") {
      elig = isEligiblePolymorphForm(monster, casterLevel, actor.level);
    } else if (sourceKind === "draconic-polymorph") {
      elig = isEligibleDraconicPolymorphForm(monster, casterLevel, actor.level);
    } else {
      elig = {
        eligible: !monster.incorporeal && !monster.swarm && !/\bswarm\b/i.test(monster.type),
        hd: parseMonsterHitDiceCount(monster.hitDice, monster.hp),
      };
    }

    if (!elig.eligible) continue;
    if (
      searchLower &&
      !monster.id.toLowerCase().includes(searchLower) &&
      !monster.name.toLowerCase().includes(searchLower)
    ) {
      continue;
    }

    const derived = deriveTransformedAttacks(monster);
    const priorityIndex = priorityOrder.indexOf(monster.id);
    const effectiveAbilities =
      sourceKind === "draconic-polymorph"
        ? { ...monster.abilities, str: monster.abilities.str + 8, con: monster.abilities.con + 2 }
        : { ...monster.abilities };
    forms.push({
      id: monster.id,
      name: monster.name,
      size: monster.size,
      type: monster.type,
      hd: elig.hd,
      speed: monster.speed,
      ...(monster.flySpeed && monster.flyManeuverability
        ? { flySpeed: monster.flySpeed, flyManeuverability: monster.flyManeuverability }
        : {}),
      reachFeet: monster.reachFeet,
      naturalArmor: monster.naturalArmor,
      abilities: effectiveAbilities,
      attacks: derived.attacks,
      visualAssetStatus: hasFormUniqueVisualAsset(monster.id) ? "unique" : "fallback",
      isPriority: priorityIndex >= 0,
    });
  }

  forms.sort((a, b) => {
    const pa = priorityOrder.indexOf(a.id);
    const pb = priorityOrder.indexOf(b.id);
    if (pa >= 0 && pb >= 0) return pa - pb;
    if (pa >= 0) return -1;
    if (pb >= 0) return 1;
    return b.hd - a.hd || a.name.localeCompare(b.name);
  });

  return options?.limit ? forms.slice(0, options.limit) : forms;
}

/**
 * Encontra uma âncora válida para o novo tamanho no grid sem sobrepor paredes, terrenos
 * não suportados ou outros combatentes vivos/ocupando espaço.
 */
export function findValidTransformationAnchor(
  state: CombatState,
  actor: Combatant,
  targetSize: Size,
  preferredAnchor?: Position,
): Position | null {
  // Optional falling impact uses the actual 3D envelope without a
  // lateral reposition to manufacture a target.
  if (state.fallImpactEnabled === true && isCombatantAirborne(state.map, actor)) {
    const current = actor.position;
    const volume = canOccupySpace3D(state, { id: actor.id, size: targetSize }, current,
      combatantElevationFeet(state.map, actor));
    return volume.ok ? { ...current } : null;
  }
  const walls = new Set(state.map.walls);
  const occupiedByOthers = new Set<string>();
  for (const other of state.combatants) {
    if (other.id === actor.id) continue;
    if (hasCondition(other, "dead") || other.hp <= -10) continue;
    for (const cell of footprintCells(other.position, other.size)) {
      occupiedByOthers.add(`${cell.x},${cell.y}`);
    }
  }

  const fitsAt = (anchor: Position): boolean => {
    if (!footprintSupported(state.map, anchor, targetSize)) return false;
    const cells = footprintCells(anchor, targetSize);
    for (const cell of cells) {
      if (
        cell.x < 0 ||
        cell.y < 0 ||
        cell.x >= state.map.width ||
        cell.y >= state.map.height
      ) {
        return false;
      }
      const key = `${cell.x},${cell.y}`;
      if (walls.has(key) || occupiedByOthers.has(key)) return false;
    }
    return true;
  };

  const candidates: Position[] = [];
  if (preferredAnchor) candidates.push(preferredAnchor);
  candidates.push(actor.position);
  if (targetSize === "large") {
    // Se crescendo de 1x1 para 2x2, testa todas as 4 âncoras que ainda contêm a célula atual do combatente
    candidates.push(
      { x: actor.position.x - 1, y: actor.position.y },
      { x: actor.position.x, y: actor.position.y - 1 },
      { x: actor.position.x - 1, y: actor.position.y - 1 },
    );
  } else if (actor.size === "large") {
    // Ao encolher de 2x2 para 1x1, prefere qualquer célula do footprint atual
    for (const cell of footprintCells(actor.position, actor.size)) {
      candidates.push(cell);
    }
  }

  const seen = new Set<string>();
  for (const candidate of candidates) {
    const key = `${candidate.x},${candidate.y}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (fitsAt(candidate)) return candidate;
  }

  return null;
}

/**
 * Valida se o combatente pode conjurar magias na forma atual (regra D&D 3.5 + Magia Natural).
 * - Forma natural ou formas que permitem fala/gestos (ex.: Gigante via Polymorph): liberado.
 * - Forma animal (Forma Selvagem): exige o talento `natural-spell` (Magia Natural).
 */
export function canCastSpellInCurrentForm(
  actor: Pick<Combatant, "activeTransformation" | "feats">,
): { allowed: boolean; reason?: string } {
  const active = actor.activeTransformation;
  if (!active || active.allowsNormalSpellcasting) {
    return { allowed: true };
  }
  if (actor.feats.includes("natural-spell")) {
    return { allowed: true };
  }
  return {
    allowed: false,
    reason: `Em forma de ${active.formNamePt}, conjurar magias exige o talento Magia Natural.`,
  };
}

export interface TransformationRequestInput {
  sourceKind: TransformationSourceKind;
  formId: string;
  /** Nível de conjurador da fonte (usado em Polymorph; em Wild Shape usa actor.druidLevel). */
  casterLevel?: number;
  /** ID do conjurador quando a magia é lançada sobre aliado voluntário. */
  casterActorId?: string;
  /** Confirmação explícita pelo motor de que a fonte da magia Metamorfose foi validada/gasta. */
  verifiedSpellSource?: boolean;
  /** Se true, trata a troca como Multiforme (Metamorfo de Guerra nv 5) dentro da mesma ativação. */
  isMultimorphSwap?: boolean;
  /** Duração customizada em segundos (apenas para gm-adjudicated). */
  durationSecondsOverride?: number;
  /** Chave idempotente opcional para consumo atômico da carga diária da Armadura da Forma Dracônica. */
  dragonshapeIdempotencyKey?: string;
  preferredAnchor?: Position;
}

export type TransformationValidationResult =
  | {
      ok: true;
      monster: MonsterDef;
      hd: number;
      anchor: Position;
      durationSeconds: number;
      sourceLevel: number;
      equipmentMelds: boolean;
      allowsNormalSpellcasting: boolean;
      dispellable: boolean;
      canVoluntarilyRevert: boolean;
      consumesWildShapeUse: boolean;
      consumesArmorDailyCharge?: boolean;
      applyInitialHealOverride?: boolean;
      armorInstanceId?: string;
      armorItemId?: string;
      dragonshapeColor?: DragonshapeColor;
      armorResistanceActiveWhileMelded?: boolean;
    }
  | {
      ok: false;
      code:
        | "unknown-form"
        | "no-uses-remaining"
        | "ineligible-form"
        | "no-space-for-size"
        | "already-in-same-form"
        | "invalid-source";
      error: string;
    };

export function validateTransformationRequest(
  state: CombatState,
  actor: Combatant,
  input: TransformationRequestInput,
): TransformationValidationResult {
  if(actor.sizeGrowthRepairRequired||actor.activeEffects?.some(e=>e.effectSpecId==="spell:enlarge-person")) return {ok:false,code:"invalid-source",error:"Resolva Aumentar Pessoa antes de mudar de forma."};
  const monster = MONSTERS.find((m) => m.id === input.formId);
  if (!monster) {
    return {
      ok: false,
      code: "unknown-form",
      error: `Forma desconhecida no catálogo do bestiário: "${input.formId}".`,
    };
  }

  if (
    actor.activeTransformation?.formId === monster.id &&
    actor.activeTransformation?.sourceKind === input.sourceKind &&
    !input.isMultimorphSwap
  ) {
    return {
      ok: false,
      code: "already-in-same-form",
      error: `${actor.name} já está na forma de ${monster.name}.`,
    };
  }

  let elig: TransformationEligibility;
  let durationSeconds = 0;
  let sourceLevel = 0;
  let consumesWildShapeUse = false;
  let dispellable = false;
  let canVoluntarilyRevert = true;

  if (input.sourceKind === ARMOR_DRAGONSHAPE_SOURCE_KIND) {
    if (!state.dragonshapePersistence) {
      return {
        ok: false,
        code: "invalid-source",
        error:
          "Esta rota não declarou persistência segura de carga diária por instância para a Armadura da Forma Dracônica (bloqueio fail-closed).",
      };
    }
    const persistCheck = canPersistDragonshapeActivationInContext(state.dragonshapePersistence);
    if (!persistCheck.allowed) {
      return {
        ok: false,
        code: "invalid-source",
        error: persistCheck.reasonPt,
      };
    }

    const anchor = findValidTransformationAnchor(state, actor, monster.size, input.preferredAnchor);
    const policy = actor.dragonshapePolicy ?? DEFAULT_DRAGONSHAPE_ADJUDICATION_POLICY;
    const clock = state.dragonshapeClock ?? {
      restEpoch: 1,
      day: 1,
      elapsedSeconds: Math.max(0, (state.round - 1) * COMBAT_ROUND_SECONDS),
    };
    const prevActive = actor.activeTransformation;
    const prevDragonCandidate = prevActive ? getDragonshapeCandidateForm(prevActive.formId) : null;
    const activeDragonshape: ArmorDragonshapeActiveTransformationContract | null =
      prevActive &&
      prevActive.sourceKind === ARMOR_DRAGONSHAPE_SOURCE_KIND &&
      prevActive.armorInstanceId &&
      prevActive.armorItemId &&
      prevActive.dragonshapeColor &&
      prevDragonCandidate
        ? {
            contractVersion: "armor-dragonshape-v1",
            activationId: prevActive.activationId,
            formRevision: prevActive.formRevision,
            sourceKind: ARMOR_DRAGONSHAPE_SOURCE_KIND,
            sourceLabelPt: ARMOR_DRAGONSHAPE_SOURCE_LABEL_PT,
            armorInstanceId: prevActive.armorInstanceId,
            armorItemId: prevActive.armorItemId as `armor-dragonshape-${DragonshapeColor}`,
            color: prevActive.dragonshapeColor,
            energyType:
              prevActive.dragonshapeColor === "black" ||
              prevActive.dragonshapeColor === "copper" ||
              prevActive.dragonshapeColor === "green"
                ? "acid"
                : prevActive.dragonshapeColor === "silver" || prevActive.dragonshapeColor === "white"
                  ? "cold"
                  : prevActive.dragonshapeColor === "blue" || prevActive.dragonshapeColor === "bronze"
                    ? "electricity"
                    : "fire",
            formId: prevActive.formId,
            formNamePt: prevActive.formNamePt,
            formSize: prevDragonCandidate.size,
            formHd: prevActive.formHd,
            tokenId: prevDragonCandidate.tokenId,
            tokenUrl: prevDragonCandidate.tokenUrl,
            totalDurationSeconds: ARMOR_DRAGONSHAPE_MAX_DURATION_SECONDS,
            remainingDurationSeconds: prevActive.remainingDurationSeconds,
            activationAction: policy.activationAction,
            revertAction: policy.revertAction,
            consumesWildShapeUse: false,
            consumesArmorDailyCharge: true,
            initialHealApplied: prevActive.initialHealApplied,
            equipmentMelds: true,
            armorItselfInheritsWild: false,
            armorResistanceActiveWhileMelded: Boolean(prevActive.armorResistanceActiveWhileMelded),
            allowsNormalSpellcasting: false,
            canVoluntarilyRevert: true,
            dispellable: prevActive.dispellable,
            suppressedInAntimagicField: true,
            isSuppressedByAntimagic: false,
            allowedAnimationClips: prevDragonCandidate.allowedAnimationClips,
            forbiddenAnimationClips: prevDragonCandidate.forbiddenAnimationClips,
            grantedAbilities: [],
            speedFeet: actor.speed,
            ...(actor.flySpeed !== undefined ? { flySpeedFeet: actor.flySpeed } : {}),
            ...(actor.flyManeuverability ? { flyManeuverability: actor.flyManeuverability } : {}),
            reachFeet: actor.reachFeet,
            naturalArmor: actor.naturalArmor,
            morphicBodyHpBonusApplied: prevActive.morphicBodyHpBonus ?? 0,
            policySnapshot: policy,
          }
        : null;

    const idempotencyKey =
      input.dragonshapeIdempotencyKey?.trim() ||
      `adragon:${actor.id}:${state.round}:${state.actionLog.length}:${monster.id}`;
    const activationId = `tr:${actor.id}:${state.round}:${(state.log.length + 1).toString(36)}`;

    const plan = planArmorDragonshapeActivation({
      actor: {
        actorId: actor.id,
        actorName: actor.name,
        druidLevel: actor.druidLevel ?? 0,
        characterLevel: actor.level,
        warshaperLevel: actor.warshaperLevel ?? 0,
        wildShapeUsesRemaining: actor.wildShapeUsesRemaining ?? 0,
        isCompanion: Boolean(actor.companionMeta),
        hp: actor.hp,
        isDead: hasCondition(actor, "dead") || actor.hp <= -10,
        isIncapacitated: hasCondition(actor, "unconscious") || hasCondition(actor, "paralyzed"),
        familiarDragonFormIds: actor.familiarDragonFormIds,
        familiarDragonColors: actor.familiarDragonColors,
        activeDragonshape,
      },
      equippedArmorInstance: actor.armorDragonshapeInstance,
      formId: monster.id,
      monster,
      ledger: actor.armorDragonshapeCharges,
      clock,
      persistence: state.dragonshapePersistence,
      hasValidSpace: Boolean(anchor),
      activationId,
      idempotencyKey,
      isMultimorphSwap: Boolean(input.isMultimorphSwap),
      policy,
    });

    if (!plan.ok) {
      const blockerCode = plan.primaryBlocker.code;
      const mappedCode:
        | "unknown-form"
        | "no-uses-remaining"
        | "ineligible-form"
        | "no-space-for-size"
        | "already-in-same-form"
        | "invalid-source" =
        blockerCode === "no-space-for-size"
          ? "no-space-for-size"
          : blockerCode === "daily-charge-exhausted" || blockerCode === "duplicate-idempotency-key"
            ? "no-uses-remaining"
            : blockerCode === "already-in-same-form"
              ? "already-in-same-form"
              : blockerCode === "unknown-or-disallowed-form" ||
                  blockerCode === "color-mismatch" ||
                  blockerCode === "size-not-allowed" ||
                  blockerCode === "hit-dice-exceeded" ||
                  blockerCode === "unfamiliar-dragon-form"
                ? "ineligible-form"
                : "invalid-source";
      return {
        ok: false,
        code: mappedCode,
        error: plan.primaryBlocker.reasonPt,
      };
    }

    return {
      ok: true,
      monster,
      hd: plan.activeState.formHd,
      anchor: anchor!,
      durationSeconds: plan.activeState.remainingDurationSeconds,
      sourceLevel: actor.druidLevel ?? 0,
      equipmentMelds: true,
      allowsNormalSpellcasting: false,
      dispellable: plan.activeState.dispellable,
      canVoluntarilyRevert: true,
      consumesWildShapeUse: false,
      consumesArmorDailyCharge: plan.consumesArmorDailyCharge,
      applyInitialHealOverride: plan.applyInitialHeal,
      armorInstanceId: plan.activeState.armorInstanceId,
      armorItemId: plan.activeState.armorItemId,
      dragonshapeColor: plan.activeState.color,
      armorResistanceActiveWhileMelded: plan.activeState.armorResistanceActiveWhileMelded,
    };
  }

  if (input.sourceKind === "wild-shape") {
    if (actor.companionMeta) {
      return {
        ok: false,
        code: "invalid-source",
        error: `${actor.name} é um companheiro independente e não compartilha a Forma Selvagem do dono.`,
      };
    }
    const druidLevel = actor.druidLevel ?? 0;
    const limits = druidWildShapeLimits(druidLevel);
    if (!limits) {
      return {
        ok: false,
        code: "invalid-source",
        error: `${actor.name} não possui a habilidade de classe Forma Selvagem (requer Druida nível 5+).`,
      };
    }
    const isMultimorph = Boolean(input.isMultimorphSwap && actor.activeTransformation);
    if (!isMultimorph && (actor.wildShapeUsesRemaining ?? 0) <= 0) {
      return {
        ok: false,
        code: "no-uses-remaining",
        error: `${actor.name} não possui usos restantes de Forma Selvagem até o próximo descanso longo.`,
      };
    }
    elig = isEligibleWildShapeForm(monster, druidLevel, actor.familiarWildShapeFormIds);
    sourceLevel = druidLevel;
    durationSeconds = isMultimorph
      ? actor.activeTransformation!.remainingDurationSeconds
      : limits.maxHoursPerUse * 3600;
    consumesWildShapeUse = !isMultimorph;
    dispellable = false; // Supernatural (Su)
    canVoluntarilyRevert = true;
  } else if (input.sourceKind === "polymorph") {
    const hasOwnPolymorphSpell = actor.spells.some(
      (s) => s.id === "polymorph" && s.remaining > 0,
    );
    if (!input.verifiedSpellSource && !hasOwnPolymorphSpell) {
      return {
        ok: false,
        code: "invalid-source",
        error: "Metamorfose exige a magia Metamorfose disponível em fonte legítima.",
      };
    }
    const cl = input.casterLevel ?? actor.casterLevel;
    if (cl < 7) {
      return {
        ok: false,
        code: "invalid-source",
        error: "Metamorfose (4º círculo) exige fonte de conjuração legítima (NC 7+).",
      };
    }
    elig = isEligiblePolymorphForm(monster, cl, actor.level);
    sourceLevel = cl;
    durationSeconds = cl * 60; // 1 minuto/NC = 10 rodadas/NC = 60s/NC
    consumesWildShapeUse = false;
    dispellable = true; // Spell
    // Em Metamorfose, o próprio conjurador pode encerrar se for o alvo ou conjurador (política explícita)
    canVoluntarilyRevert = !input.casterActorId || input.casterActorId === actor.id;
  } else if (input.sourceKind === "draconic-polymorph") {
    if (input.casterActorId && input.casterActorId !== actor.id) {
      return {
        ok: false,
        code: "invalid-source",
        error: "Metamorfose Dracônica tem alvo Pessoal (somente o próprio conjurador).",
      };
    }
    const hasOwnDraconicSpell = actor.spells.some(
      (s) => s.id === "draconic-polymorph" && s.remaining > 0,
    );
    if (!input.verifiedSpellSource && !hasOwnDraconicSpell) {
      return {
        ok: false,
        code: "invalid-source",
        error: "Metamorfose Dracônica exige a magia disponível em fonte legítima.",
      };
    }
    const cl = input.casterLevel ?? actor.casterLevel;
    if (cl < 9) {
      return {
        ok: false,
        code: "invalid-source",
        error: "Metamorfose Dracônica (5º círculo) exige fonte de conjuração legítima (NC 9+).",
      };
    }
    elig = isEligibleDraconicPolymorphForm(monster, cl, actor.hitDiceCount ?? actor.level);
    sourceLevel = cl;
    durationSeconds = cl * 60; // 1 minuto/NC = 10 rodadas/NC = 60s/NC (NC 13 -> 780s / 130 rodadas)
    consumesWildShapeUse = false;
    dispellable = true;
    canVoluntarilyRevert = true; // Pessoal e dispensável
  } else {
    elig = {
      eligible: !monster.incorporeal && !monster.swarm && !/\bswarm\b/i.test(monster.type),
      hd: parseMonsterHitDiceCount(monster.hitDice, monster.hp),
      reasonPt: `${monster.name} não pode ser usado como forma adjudicada.`,
    };
    sourceLevel = input.casterLevel ?? actor.level;
    durationSeconds = Math.max(COMBAT_ROUND_SECONDS, input.durationSecondsOverride ?? 600);
    consumesWildShapeUse = false;
    dispellable = false;
    canVoluntarilyRevert = true;
  }

  if (!elig.eligible) {
    return {
      ok: false,
      code: "ineligible-form",
      error: elig.reasonPt ?? `${monster.name} não é uma forma elegível.`,
    };
  }

  const anchor = findValidTransformationAnchor(state, actor, monster.size, input.preferredAnchor);
  if (!anchor) {
    return {
      ok: false,
      code: "no-space-for-size",
      error: `Sem espaço livre no tabuleiro para assumir a forma ${monster.name} (${monster.size}).`,
    };
  }

  const baseType = normalizedCreatureTypeBase(monster.type);
  const allowsNormalSpellcasting =
    input.sourceKind === "wild-shape"
      ? false
      : SPELLCASTING_CAPABLE_TYPES.has(baseType);
  // Wild Shape: todo equipamento se mescla e deixa de funcionar (errata Alternate Form 3.5).
  // Polymorph: formas não humanoides/gigantes mesclam equipamento; formas humanoides/gigantes (ex.: Cave Troll) preservam equipamento compatível.
  const equipmentMelds =
    input.sourceKind === "wild-shape" ? true : !SPELLCASTING_CAPABLE_TYPES.has(baseType);

  return {
    ok: true,
    monster,
    hd: elig.hd,
    anchor,
    durationSeconds,
    sourceLevel,
    equipmentMelds,
    allowsNormalSpellcasting,
    dispellable,
    canVoluntarilyRevert,
    consumesWildShapeUse,
  };
}

function extractBaseResistanceFromCombatant(actor: Combatant): number {
  const fromProfile = getCombatantEquipmentProfile(actor)?.baseResistance;
  if (fromProfile !== undefined) return fromProfile;
  const parts = actor.saveParts?.fort ?? actor.saveParts?.ref ?? actor.saveParts?.will ?? [];
  return parts.reduce(
    (maxVal, part) =>
      part.label.toLowerCase().includes("resist") ? Math.max(maxVal, part.value) : maxVal,
    0,
  );
}

function captureBaseSnapshot(actor: Combatant): TransformationBaseSnapshot {
  const snapshot: TransformationBaseSnapshot = {
    miniId: actor.miniId,
    size: actor.size,
    reachFeet: actor.reachFeet,
    speed: actor.speed,
    flySpeed: actor.flySpeed,
    flyManeuverability: actor.flyManeuverability,
    creatureType: actor.creatureType,
    abilities: { ...actor.abilities },
    saves: { ...actor.saves },
    ...(actor.equipmentAbilityBonuses
      ? { equipmentAbilityBonuses: { ...actor.equipmentAbilityBonuses } }
      : {}),
    armorBonus: actor.armorBonus,
    wornArmorBonus: actor.wornArmorBonus ?? actor.armorBonus,
    shieldBonus: actor.shieldBonus,
    wornShieldBonus: actor.wornShieldBonus,
    wornDeflection: actor.wornDeflection ?? actor.deflection,
    naturalArmor: actor.naturalArmor,
    naturalArmorEnhancement: actor.naturalArmorEnhancement ?? 0,
    maxDex: actor.maxDex,
    armorCategory: actor.armorCategory,
    armorCheckPenalty: actor.armorCheckPenalty,
    attacks: actor.attacks.map((atk) => ({ ...atk })),
    naturalSlots: actor.naturalSlots ? actor.naturalSlots.map((slot) => ({ ...slot })) : undefined,
    abilitiesSpec: actor.abilitiesSpec ? structuredClone(actor.abilitiesSpec) : undefined,
    weaponItemId: actor.weaponItemId,
    weaponTwoHanded: actor.weaponTwoHanded,
    shieldItemId: actor.shieldItemId,
    meldedEquipment: actor.meldedEquipment,
  };
  setSnapshotEquipmentState(snapshot, {
    ...(actor.arcaneSpellFailurePercent !== undefined ? {arcaneSpellFailurePercent:actor.arcaneSpellFailurePercent} : {}),
    wornArmorEnhancement: actor.wornArmorEnhancement ?? 0,
    wornShieldEnhancement: actor.wornShieldEnhancement ?? 0,
    deflection: actor.deflection,
    wornDeflection: actor.wornDeflection ?? actor.deflection,
    baseResistance: extractBaseResistanceFromCombatant(actor),
    equipmentSpeedBonus: actor.equipmentSpeedBonus ?? 0,
    naturalAttackEnhancement: getCombatantNaturalAttackEnhancement(actor),
    freedomOfMovement: Boolean(actor.freedomOfMovement),
    deathAndNegativeEnergyImmune: Boolean(actor.deathAndNegativeEnergyImmune),
    blindnessImmune: Boolean(actor.blindnessImmune),
    fearAuraSuppressRadiusFeet: actor.fearAuraSuppressRadiusFeet ?? 0,
    ...(actor.saveParts ? { saveParts: structuredClone(actor.saveParts) } : {}),
  });
  return snapshot;
}

function stripMeldedEquipmentAbilityBonus(
  baseAbilities: AbilityScores,
  gearBonuses: Partial<AbilityScores> | undefined,
  ability: Ability,
): number {
  const gearDelta = gearBonuses?.[ability] ?? 0;
  return Math.max(1, baseAbilities[ability] - gearDelta);
}

function applyActiveFormDerivedStats(
  actor: Combatant,
  monster: MonsterDef,
  baseSnapshot: TransformationBaseSnapshot,
  opts: {
    equipmentMelds: boolean;
    sourceKind: TransformationSourceKind;
    morphicWeapons?: ActiveTransformation["morphicWeapons"];
    extraordinaryAbilityVersion?: ActiveTransformation["extraordinaryAbilityVersion"];
    existingEquipmentState?: WildShapeEquipmentState;
    useLegacyMeldedFallback?: boolean;
    allowNewPolymorphFit?: boolean;
  },
): WildShapeEquipmentState | undefined {
  const baseEqSnap = getSnapshotEquipmentState(baseSnapshot);
  const profile = getCombatantEquipmentProfile(actor);
  const isPolymorphLike = opts.sourceKind === "polymorph" || opts.sourceKind === "draconic-polymorph";
  const isCuratedLargeTroll = monster.id === "cave-troll" || monster.id === "war-troll";
  // Only new authoritative snapshots with an exact equipped instance and supported
  // Medium melee profile enter the curated Large Troll fit (Cave Troll / War Troll).
  // War Troll always melds Medium armor & suspends shield on new snapshots even when unarmed.
  let caveTrollFit: WildShapeEquipmentState["polymorphCaveTrollFit"];
  let trollGearMask: WildShapeEquipmentState["polymorphTrollGearMask"];
  if (opts.allowNewPolymorphFit && !opts.existingEquipmentState && opts.extraordinaryAbilityVersion && isPolymorphLike &&
      isCuratedLargeTroll && baseSnapshot.size === "medium" && profile && !actor.companionMeta && !actor.armorDragonshapeInstance) {
    const equipped = profile.items.filter(item => item.slot === "weapon" && item.itemId === baseSnapshot.weaponItemId);
    const attacks = baseSnapshot.attacks.filter(atk => atk.id === baseSnapshot.weaponItemId && atk.kind === "melee" && !atk.unarmed);
    if (equipped.length === 1 && equipped[0]?.instanceId && attacks.length === 1) {
      const attack = attacks[0]!;
      const retained = projectPolymorphWeapon({source:"polymorph",wearerId:actor.id,formSize:"large",handSlots:["left","right"]}, {
        instanceId:equipped[0].instanceId, wearerId:actor.id, originalSize:"medium",
        originalEffort:attack.twoHanded ? "two-handed" : attack.light ? "light" : "one-handed",
        activeEquipped:true, manufactured:true, melee:true, verifiedAttackProfileId:attack.id,
        heldHands:["right"], damageDice:attack.damage, propertyIds:[],
      });
      if (retained.kind === "retained" && retained.effort !== "two-handed") caveTrollFit = {
        weaponInstanceId:retained.instanceId,weaponAttackId:attack.id,occupiedHands:[...retained.heldHands],
        effort:retained.effort,sizeAttackPenalty:retained.sizeAttackPenalty,
      };
    }
    if (monster.id === "war-troll" || caveTrollFit) {
      trollGearMask = {
        formId: monster.id as "cave-troll" | "war-troll",
        armorMelded: true,
        shieldUnavailable: true,
      };
    }
  }
  const equipmentState: WildShapeEquipmentState | undefined = opts.existingEquipmentState
    ? structuredClone(opts.existingEquipmentState)
    : !opts.useLegacyMeldedFallback && profile
      ? evaluateWildShapeEquipmentForForm(profile, monster, opts.sourceKind, opts.equipmentMelds, caveTrollFit, trollGearMask)
      : undefined;

  setWildShapeEquipmentStateOnCombatant(actor, equipmentState);

  // Atributos físicos vêm da forma; atributos mentais preservados da base (descontando gear mesclado se melds,
  // e reaplicando apenas o que permanece ativo por instância via Fecho Selvagem ou forma compatível).
  const preservedAbilities = equipmentState?.preservedAbilities;
  const partialFit = equipmentState?.polymorphCaveTrollFit;
  const activeTrollMask = equipmentState?.polymorphTrollGearMask;
  const useMaskedGear = opts.equipmentMelds || Boolean(partialFit) || Boolean(activeTrollMask);
  const mentalInt = useMaskedGear
    ? stripMeldedEquipmentAbilityBonus(baseSnapshot.abilities, baseSnapshot.equipmentAbilityBonuses, "int") +
      (preservedAbilities?.int ?? 0)
    : baseSnapshot.abilities.int;
  const mentalWis = useMaskedGear
    ? stripMeldedEquipmentAbilityBonus(baseSnapshot.abilities, baseSnapshot.equipmentAbilityBonuses, "wis") +
      (preservedAbilities?.wis ?? 0)
    : baseSnapshot.abilities.wis;
  const mentalCha = useMaskedGear
    ? stripMeldedEquipmentAbilityBonus(baseSnapshot.abilities, baseSnapshot.equipmentAbilityBonuses, "cha") +
      (preservedAbilities?.cha ?? 0)
    : baseSnapshot.abilities.cha;

  // Se o equipamento NÃO mescla (ex.: Polymorph em Gigante/Cave Troll), mantém bônus físicos de gear ativo;
  // se mescla mas há Fecho Selvagem preservando item de atributo físico, aplica exclusivamente esse bônus.
  const physGearStr = useMaskedGear
    ? (preservedAbilities?.str ?? 0)
    : (baseSnapshot.equipmentAbilityBonuses?.str ?? 0);
  const physGearDex = useMaskedGear
    ? (preservedAbilities?.dex ?? 0)
    : (baseSnapshot.equipmentAbilityBonuses?.dex ?? 0);
  const physGearCon = useMaskedGear
    ? (preservedAbilities?.con ?? 0)
    : (baseSnapshot.equipmentAbilityBonuses?.con ?? 0);

  // Metamorfo de Guerra Nv 2 (Corpo Mórfico): +4 FOR e +4 CON somente enquanto transformado (nunca em companheiro)
  const warshaperLevel = actor.companionMeta ? 0 : (actor.warshaperLevel ?? 0);
  const morphicStrBonus = warshaperLevel >= 2 ? 4 : 0;
  const morphicConBonus = warshaperLevel >= 2 ? 4 : 0;
  // Metamorfose Dracônica (Draconomicon p. 79): +8 FOR e +2 CON somados uma única vez sobre os atributos médios da forma.
  const draconicStrBonus = opts.sourceKind === "draconic-polymorph" ? 8 : 0;
  const draconicConBonus = opts.sourceKind === "draconic-polymorph" ? 2 : 0;

  actor.abilities = {
    str: monster.abilities.str + draconicStrBonus + physGearStr + morphicStrBonus,
    dex: monster.abilities.dex + physGearDex,
    con: monster.abilities.con + draconicConBonus + physGearCon + morphicConBonus,
    int: mentalInt,
    wis: mentalWis,
    cha: mentalCha,
  };

  // Recalcula saves mantendo bases originais da ficha + novos modificadores de atributo
  // e aplicando resistência efetiva do equipamento (suspensa se mesclada; mantida se preservada por Fecho ou forma compatível).
  const oldConMod = abilityModifier(baseSnapshot.abilities.con);
  const oldDexMod = abilityModifier(baseSnapshot.abilities.dex);
  const oldWisMod = abilityModifier(baseSnapshot.abilities.wis);
  const newConMod = abilityModifier(actor.abilities.con);
  const newDexMod = abilityModifier(actor.abilities.dex);
  const newWisMod = abilityModifier(actor.abilities.wis);
  const baseResistance = baseEqSnap?.baseResistance ?? 0;
  const effectiveResistance = equipmentState
    ? equipmentState.preservedResistance
    : opts.equipmentMelds
      ? 0
      : baseResistance;

  if (actor.saveParts) {
    const updatePart = (
      parts: { label: string; value: number }[],
      predicate: (label: string) => boolean,
      newVal: number,
    ) => {
      const hit = parts.find((p) => predicate(p.label));
      if (hit) hit.value = newVal;
    };
    updatePart(actor.saveParts.fort, (l) => l === "Constituição", newConMod);
    updatePart(actor.saveParts.ref, (l) => l === "Destreza", newDexMod);
    updatePart(actor.saveParts.will, (l) => l === "Sabedoria", newWisMod);
    if (baseResistance > 0 || effectiveResistance > 0) {
      updatePart(actor.saveParts.fort, (l) => l.toLowerCase().includes("resist"), effectiveResistance);
      updatePart(actor.saveParts.ref, (l) => l.toLowerCase().includes("resist"), effectiveResistance);
      updatePart(actor.saveParts.will, (l) => l.toLowerCase().includes("resist"), effectiveResistance);
    }
    actor.saves = {
      fort: actor.saveParts.fort.reduce((s, p) => s + p.value, 0),
      ref: actor.saveParts.ref.reduce((s, p) => s + p.value, 0),
      will: actor.saveParts.will.reduce((s, p) => s + p.value, 0),
    };
  } else {
    const resDelta = effectiveResistance - baseResistance;
    actor.saves = {
      fort: baseSnapshot.saves.fort - oldConMod + newConMod + resDelta,
      ref: baseSnapshot.saves.ref - oldDexMod + newDexMod + resDelta,
      will: baseSnapshot.saves.will - oldWisMod + newWisMod + resDelta,
    };
  }

  // Tamanho, alcance (+5 pés do Alcance Mórfico Nv 3 sem alterar tamanho/footprint!), deslocamento e tipo
  const morphicReachBonus = warshaperLevel >= 3 ? 5 : 0;
  const effectiveReachFeet = monster.reachFeet + morphicReachBonus;
  const preservedSpeedBonus = useMaskedGear ? (equipmentState?.preservedSpeedBonus ?? 0) : 0;
  actor.size = monster.size;
  actor.reachFeet = effectiveReachFeet;
  actor.speed = monster.speed + preservedSpeedBonus;
  actor.equipmentSpeedBonus = useMaskedGear
    ? preservedSpeedBonus > 0
      ? preservedSpeedBonus
      : undefined
    : baseEqSnap?.equipmentSpeedBonus || undefined;
  actor.flySpeed = monster.flySpeed;
  actor.flyManeuverability = monster.flyManeuverability;
  actor.creatureType = monster.type;

  const maxSpellArmor = (actor.activeEffects ?? []).reduce(
    (best, e) => (e.effectSpecId === "spell:mage-armor" ? Math.max(best, e.armorBonus ?? 4) : best),
    0,
  );
  const maxSpellDefl = (actor.activeEffects ?? []).reduce(
    (best, e) => Math.max(best, e.deflectionBonus ?? 0),
    0,
  );

  // Defesas: se equipamento mescla, suspende itens fundidos mas respeita exceções por instância
  // (propriedade SRD Wild em armadura/escudo e Fecho Selvagem em itens vestidos compatíveis).
  actor.meldedEquipment = opts.equipmentMelds;
  if (partialFit || activeTrollMask) actor.arcaneSpellFailurePercent = 0; // Medium armor melded & shield unavailable in curated Large Troll mask
  if (useMaskedGear) {
    const preservedArmor = equipmentState?.preservedArmorBonus ?? 0;
    const preservedArmorEnh = equipmentState?.preservedArmorEnhancement ?? 0;
    const preservedShield = equipmentState?.preservedShieldBonus ?? 0;
    const preservedShieldEnh = equipmentState?.preservedShieldEnhancement ?? 0;
    const preservedDefl = equipmentState?.preservedDeflection ?? 0;
    const preservedNaEnh = equipmentState?.preservedNaturalArmorEnhancement ?? 0;
    const preservedNatAtkEnh = equipmentState?.preservedNaturalAttackEnhancement ?? 0;

    actor.wornArmorBonus = preservedArmor;
    actor.armorBonus = Math.max(preservedArmor, maxSpellArmor);
    actor.wornArmorEnhancement = preservedArmorEnh;
    actor.wornShieldBonus = preservedShield;
    actor.wornShieldEnhancement = preservedShieldEnh;
    actor.shieldBonus = Math.max(preservedShield, actor.spellShieldBonus ?? 0);
    actor.wornDeflection = preservedDefl;
    actor.deflection = Math.max(preservedDefl, maxSpellDefl);
    // SRD 3.5 Wild: armadura/escudo fundido nunca aplica penalidade de armadura nem limite de DES na Forma Selvagem.
    actor.maxDex = null;
    actor.armorCategory = "none";
    actor.armorCheckPenalty = 0;
    // Armadura natural vem da forma (melhoria de amuleto mesclado é suspensa salvo se preso por Fecho Selvagem;
    // Pele de Árvore em activeEffects compete por Math.max sem nunca somar com o Amuleto).
    actor.naturalArmor = monster.naturalArmor;
    actor.naturalArmorEnhancement = preservedNaEnh;
    actor.weaponItemId = partialFit ? baseSnapshot.weaponItemId : undefined;
    actor.weaponTwoHanded = false;
    actor.shieldItemId = undefined;
    actor.freedomOfMovement = equipmentState ? equipmentState.preservedFreedomOfMovement : false;
    actor.deathAndNegativeEnergyImmune = equipmentState
      ? equipmentState.preservedDeathAndNegativeEnergyImmune
      : false;
    actor.blindnessImmune = equipmentState ? equipmentState.preservedBlindnessImmune : false;
    actor.fearAuraSuppressRadiusFeet =
      equipmentState && equipmentState.preservedFearAuraSuppressRadiusFeet > 0
        ? equipmentState.preservedFearAuraSuppressRadiusFeet
        : undefined;
    setCombatantNaturalAttackEnhancement(actor, preservedNatAtkEnh);
  } else {
    // Equipamento não mesclado (ex.: forma Gigante compatível): AN base da forma + equipamento compatível preservado
    const baseArmor = baseSnapshot.wornArmorBonus ?? baseSnapshot.armorBonus;
    const baseShield = baseSnapshot.wornShieldBonus ?? baseSnapshot.shieldBonus;
    const baseDefl = baseEqSnap?.wornDeflection ?? baseSnapshot.wornDeflection ?? 0;
    actor.wornArmorBonus = baseArmor;
    actor.armorBonus = Math.max(baseArmor, maxSpellArmor);
    actor.wornArmorEnhancement = baseEqSnap?.wornArmorEnhancement ?? actor.wornArmorEnhancement ?? 0;
    actor.wornShieldBonus = baseShield;
    actor.wornShieldEnhancement = baseEqSnap?.wornShieldEnhancement ?? actor.wornShieldEnhancement ?? 0;
    actor.shieldBonus = Math.max(baseShield, actor.spellShieldBonus ?? 0);
    actor.wornDeflection = baseDefl;
    actor.deflection = Math.max(baseDefl, maxSpellDefl);
    actor.maxDex = baseSnapshot.maxDex;
    actor.armorCategory = baseSnapshot.armorCategory;
    actor.armorCheckPenalty = baseSnapshot.armorCheckPenalty;
    actor.naturalArmor = monster.naturalArmor;
    actor.naturalArmorEnhancement = baseSnapshot.naturalArmorEnhancement ?? 0;
    actor.weaponItemId = baseSnapshot.weaponItemId;
    actor.weaponTwoHanded = baseSnapshot.weaponTwoHanded;
    actor.shieldItemId = baseSnapshot.shieldItemId;
    if (baseEqSnap) {
      actor.freedomOfMovement = baseEqSnap.freedomOfMovement;
      actor.deathAndNegativeEnergyImmune = baseEqSnap.deathAndNegativeEnergyImmune;
      actor.blindnessImmune = baseEqSnap.blindnessImmune;
      actor.fearAuraSuppressRadiusFeet =
        baseEqSnap.fearAuraSuppressRadiusFeet > 0
          ? baseEqSnap.fearAuraSuppressRadiusFeet
          : undefined;
      setCombatantNaturalAttackEnhancement(actor, baseEqSnap.naturalAttackEnhancement);
    }
  }

  const naturalEnhForMagical = getCombatantNaturalAttackEnhancement(actor);
  const markNaturalMagical = (attacks: AttackProfile[]): AttackProfile[] =>
    naturalEnhForMagical > 0
      ? attacks.map((atk) =>
          atk.kind === "natural" || atk.unarmed ? { ...atk, magical: true } : atk,
        )
      : attacks;

  // Snapshots from before Fase A use the historical parser and curated specs.
  if (!opts.extraordinaryAbilityVersion) {
    const legacy = deriveLegacyTransformedAttacks(monster);
    const overlaid = applyMorphicWeaponOverlay(legacy.attacks, legacy.naturalSlots, monster.size, effectiveReachFeet, opts.morphicWeapons);
    actor.attacks = markNaturalMagical(overlaid.attacks);
    actor.naturalSlots = overlaid.naturalSlots;
    actor.abilitiesSpec = deriveLegacyTransformedSpecialAbilities(monster, opts.sourceKind);
    actor.miniId = monster.id;
    return equipmentState;
  }

  // Ataques naturais (+ overlay de Armas Mórficas + Alcance Mórfico) separados de equipamentos reais preservados
  const derivedAttacks = deriveTransformedAttacks(monster, {
    hasMultiattack: actor.feats.includes("multiattack"),
  });
  const overlaid = applyMorphicWeaponOverlay(
    derivedAttacks.attacks,
    derivedAttacks.naturalSlots,
    monster.size,
    effectiveReachFeet,
    opts.morphicWeapons,
  );
  const composed = composeTransformedCombatantAttacks(
    baseSnapshot,
    overlaid.attacks,
    overlaid.naturalSlots,
    {
      equipmentMelds: opts.equipmentMelds,
      formReachFeet: monster.reachFeet,
    },
  );
  if (partialFit) {
    // Preserve original weapon dice/bonuses/elemental profile; only alter effort
    // and inappropriate-size penalty. Put the exact weapon first for action UI.
    // No other manufactured profile or occupied right claw is offered by this pilot.
    const primary = composed.attacks.find(a => a.id === partialFit.weaponAttackId);
    if (primary) {
      const adjusted = {...primary, attackBonus:primary.attackBonus + partialFit.sizeAttackPenalty,
        light:partialFit.effort === "light", twoHanded:false,
        ...(partialFit.effort === "light" ? {finesse:true} : {}), strMultiplier:1};
      const blockedSlots = new Set(partialFit.occupiedHands.map(hand => "claw-"+hand));
      actor.attacks = markNaturalMagical([adjusted,...composed.attacks.filter(a=>a.kind==="natural"&&!blockedSlots.has(a.slotId??a.id))]);
      actor.naturalSlots = composed.naturalSlots.filter(s=>!blockedSlots.has(s.id)&&!blockedSlots.has(s.attackId));
    } else {
      actor.attacks = markNaturalMagical(composed.attacks.filter(a=>a.kind==="natural"));
      actor.naturalSlots = composed.naturalSlots;
      actor.weaponItemId = undefined;
    }
  } else if (activeTrollMask) {
    // Curated Large Troll without a size-compatible wielded weapon: use only form's natural attacks (never unwieldable/monster weapons).
    actor.attacks = markNaturalMagical(composed.attacks.filter(a => a.kind === "natural"));
    actor.naturalSlots = composed.naturalSlots;
    actor.weaponItemId = undefined;
  } else {
    actor.attacks = markNaturalMagical(composed.attacks);
    actor.naturalSlots = composed.naturalSlots;
  }

  // Calcula FOR/CON efetivos do instante atual (honrando buffs já ativos como Vigor do Urso / Força do Touro,
  // bônus de tamanho, equipamento não mesclado/preservado, penalidades e dano/dreno de atributo).
  const breakdownView = actor.companionMeta ? { ...actor, warshaperLevel: undefined } : actor;
  const liveEffectiveStr = effectiveAbilityScoreFast(breakdownView, "str") ?? actor.abilities.str;
  const liveEffectiveCon = effectiveAbilityScoreFast(breakdownView, "con") ?? actor.abilities.con;
  const activeNaturalAttackIds = actor.attacks
    .filter((a) => a.kind === "natural" && !a.id.startsWith("morphic-"))
    .map((a) => a.id);
  const heldMeleeWeaponAttackIds = actor.attacks
    .filter((a) => a.kind === "melee" && !a.unarmed && !a.id.startsWith("morphic-"))
    .map((a) => a.id);
  actor.abilitiesSpec = deriveTransformedSpecialAbilities(monster, opts.sourceKind, {
    actorHd: actor.hitDiceCount ?? actor.level,
    effectiveStr: liveEffectiveStr,
    effectiveCon: liveEffectiveCon,
    allowedAttackIds: activeNaturalAttackIds.length > 0 ? activeNaturalAttackIds : derivedAttacks.attacks.map((a) => a.id),
    heldMeleeWeaponAttackIds,
  });

  // Representação visual 3D (NUNCA altera actor.id, actor.team, actor.ownerId ou actor.name!)
  actor.miniId = monster.id;
  return equipmentState;
}

/**
 * Recalcula `actor.abilitiesSpec` de um combatente já transformado com base nos atributos efetivos
 * do instante atual (ex.: após aplicar ou expirar Vigor do Urso / Força do Touro durante a forma).
 * Helper puro de sincronização para a Fase B; na Fase A não altera `engine.ts`.
 */
export function refreshTransformedAbilitiesForActor(
  actor: Combatant,
  monster?: MonsterDef,
): AbilitySpec[] {
  const active = actor.activeTransformation;
  if (!active) return actor.abilitiesSpec ?? [];
  const formMonster = monster ?? MONSTERS.find((m) => m.id === active.formId);
  if (!formMonster) return actor.abilitiesSpec ?? [];
  const metrics = resolveTransformedActorTriggerMetrics(actor);
  const derivedAttacks = deriveTransformedAttacks(formMonster, {
    hasMultiattack: actor.feats.includes("multiattack"),
  });
  const activeNaturalAttackIds = actor.attacks
    .filter((a) => a.kind === "natural" && !a.id.startsWith("morphic-"))
    .map((a) => a.id);
  const heldMeleeWeaponAttackIds = actor.attacks
    .filter((a) => a.kind === "melee" && !a.unarmed && !a.id.startsWith("morphic-"))
    .map((a) => a.id);
  const refreshed = deriveTransformedSpecialAbilities(formMonster, active.sourceKind, {
    actorHd: metrics.hd,
    effectiveStr: metrics.effectiveStr,
    effectiveCon: metrics.effectiveCon ?? actor.abilities.con,
    allowedAttackIds: activeNaturalAttackIds.length > 0 ? activeNaturalAttackIds : derivedAttacks.attacks.map((a) => a.id),
    heldMeleeWeaponAttackIds,
  });
  actor.abilitiesSpec = refreshed;
  return refreshed;
}

export {
  resolveTransformedAbilitiesAtTrigger,
  resolveTransformedAbilitySpecAtTrigger,
  resolveTransformedActorTriggerMetrics,
  type TransformedAbilityProvenance,
  type TransformedAbilityTriggerResolution,
  type TransformedActorTriggerMetrics,
  type TransformedTriggerActorInput,
};

/**
 * Aplica uma transformação validada sobre `actor` preservando identidade, dono, time,
 * iniciativa, dano sofrido, buffs independentes (`activeEffects`) e build base.
 * Nunca altera `maxHp` pela CON da forma animal (errata 3.5 de Alternate Form).
 */
export function applyTransformationToCombatant(
  state: CombatState,
  actor: Combatant,
  input: TransformationRequestInput,
): {
  ok: true;
  transformation: ActiveTransformation;
  healedHp: number;
  healedNonlethal: number;
} | {
  ok: false;
  code: string;
  error: string;
} {
  const validated = validateTransformationRequest(state, actor, input);
  if (!validated.ok) return validated;

  const { monster, hd, anchor } = validated;
  const previous = actor.activeTransformation;
  const isSameActivationSwap = Boolean(previous && input.isMultimorphSwap);

  // Preserva o snapshot original da forma natural (jamais sobrescreve com a forma intermediária!)
  const baseSnapshot = previous ? previous.baseSnapshot : captureBaseSnapshot(actor);

  const activationId = isSameActivationSwap
    ? previous!.activationId
    : `tr:${actor.id}:${state.round}:${(state.log.length + 1).toString(36)}`;

  // Consome carga diária por instância da Armadura da Forma Dracônica (nunca toca wildShapeUsesRemaining!)
  if (input.sourceKind === ARMOR_DRAGONSHAPE_SOURCE_KIND && validated.consumesArmorDailyCharge) {
    const clock = state.dragonshapeClock ?? {
      restEpoch: 1,
      day: 1,
      elapsedSeconds: Math.max(0, (state.round - 1) * COMBAT_ROUND_SECONDS),
    };
    const idempotencyKey =
      input.dragonshapeIdempotencyKey?.trim() ||
      `adragon:${actor.id}:${state.round}:${state.actionLog.length}:${monster.id}`;
    const consumed = consumeArmorDailyCharge(actor.armorDragonshapeCharges, {
      instance: actor.armorDragonshapeInstance,
      clock,
      context: state.dragonshapePersistence?.context ?? "local-unpersisted",
      activationId,
      idempotencyKey,
    });
    if (!consumed.ok) {
      return {
        ok: false,
        code: consumed.code === "daily-charge-exhausted" || consumed.code === "duplicate-idempotency-key"
          ? "no-uses-remaining"
          : "invalid-source",
        error: consumed.errorPt,
      };
    }
    actor.armorDragonshapeCharges = consumed.ledger;
  }

  // Consome uso diário de Forma Selvagem apenas em nova ativação (nunca em Multiforme nem em Armor of Dragonshape)
  if (validated.consumesWildShapeUse) {
    actor.wildShapeUsesRemaining = Math.max(0, (actor.wildShapeUsesRemaining ?? 0) - 1);
  }

  // Cura natural de 1ª entrada (equivalente a 1 noite de descanso = 1 PV/nível em D&D 3.5).
  // Jamais se repete em trocas Multiforme dentro da mesma ativação nem ao substituir uma Metamorfose já ativa
  // (impede farm de PV artificiais trocando Metamorfose normal -> Metamorfose Dracônica).
  let healedHp = 0;
  let healedNonlethal = 0;
  const isPolymorphLikeSource = (s: TransformationSourceKind) =>
    s === "polymorph" || s === "draconic-polymorph";
  const isReplacingActivePolymorph =
    Boolean(previous) && isPolymorphLikeSource(previous!.sourceKind) && isPolymorphLikeSource(input.sourceKind);
  const shouldApplyInitialHeal =
    !isSameActivationSwap &&
    !isReplacingActivePolymorph &&
    (validated.applyInitialHealOverride !== undefined
      ? validated.applyInitialHealOverride
      : input.sourceKind === "wild-shape" || isPolymorphLikeSource(input.sourceKind));
  if (shouldApplyInitialHeal && !hasCondition(actor, "dead") && actor.hp > 0) {
    const beforeHp = actor.hp;
    const beforeNl = actor.nonlethalDamage ?? 0;
    heal(actor, Math.max(1, actor.level));
    healedHp = Math.max(0, actor.hp - beforeHp);
    healedNonlethal = Math.max(0, beforeNl - (actor.nonlethalDamage ?? 0));
  }

  // Corpo Mórfico (Metamorfo de Guerra Nv 2): +2 PV atuais e máximos por DV (NÃO são PV temporários comuns!).
  // Aplicado uma única vez ao entrar em estado transformado; jamais empilha em Multiforme ou recarga.
  const existingMorphicHp = previous?.morphicBodyHpBonus ?? 0;
  let morphicBodyHpBonus = existingMorphicHp;
  if (existingMorphicHp <= 0) {
    const calculatedBonus = morphicBodyHpBonusForActor(actor);
    if (calculatedBonus > 0) {
      actor.maxHp += calculatedBonus;
      actor.hp += calculatedBonus;
      morphicBodyHpBonus = calculatedBonus;
    }
  }

  // War Troll and Draconic Polymorph have no legacy replay history; always use current natural/equipment split.
  const extraordinaryAbilityVersion = isSameActivationSwap
    ? previous?.extraordinaryAbilityVersion
    : (monster.id === "war-troll" || input.sourceKind === "draconic-polymorph" ? "srd-ex-trigger-v1" : state.transformationAbilityVersion);
  const equipmentState = applyActiveFormDerivedStats(actor, monster, baseSnapshot, {
    extraordinaryAbilityVersion,
    equipmentMelds: validated.equipmentMelds,
    sourceKind: input.sourceKind,
    allowNewPolymorphFit: !isSameActivationSwap,
  });
  actor.position = { ...anchor };

  const formRevision = isSameActivationSwap ? previous!.formRevision + 1 : 1;

  const transformation: ActiveTransformation = {
    ...(extraordinaryAbilityVersion ? { extraordinaryAbilityVersion } : {}),
    activationId,
    formRevision,
    sourceKind: input.sourceKind,
    sourceLabelPt:
      input.sourceKind === "wild-shape"
        ? "Forma Selvagem"
        : input.sourceKind === ARMOR_DRAGONSHAPE_SOURCE_KIND
          ? ARMOR_DRAGONSHAPE_SOURCE_LABEL_PT
          : input.sourceKind === "draconic-polymorph"
            ? "Metamorfose Dracônica"
            : input.sourceKind === "polymorph"
              ? "Metamorfose"
              : "Transformação adjudicada",
    ...(validated.armorInstanceId ? { armorInstanceId: validated.armorInstanceId } : {}),
    ...(validated.armorItemId ? { armorItemId: validated.armorItemId } : {}),
    ...(validated.dragonshapeColor ? { dragonshapeColor: validated.dragonshapeColor } : {}),
    ...(validated.armorResistanceActiveWhileMelded !== undefined
      ? { armorResistanceActiveWhileMelded: validated.armorResistanceActiveWhileMelded }
      : {}),
    formId: monster.id,
    formNamePt: monster.name,
    formType: monster.type,
    formHd: hd,
    catalogRevision: MONSTER_CATALOG_REVISION,
    totalDurationSeconds: isSameActivationSwap
      ? previous!.totalDurationSeconds
      : validated.durationSeconds,
    remainingDurationSeconds: validated.durationSeconds,
    startedRound: isSameActivationSwap ? previous!.startedRound : state.round,
    ...(isSameActivationSwap && previous?.lastTickedRound !== undefined
      ? { lastTickedRound: previous.lastTickedRound }
      : {}),
    canVoluntarilyRevert: validated.canVoluntarilyRevert,
    equipmentMelds: validated.equipmentMelds,
    allowsNormalSpellcasting: validated.allowsNormalSpellcasting,
    initialHealApplied: isSameActivationSwap
      ? previous!.initialHealApplied
      : shouldApplyInitialHeal,
    dispellable: validated.dispellable,
    sourceLevel: validated.sourceLevel,
    ...(input.casterActorId ? { casterActorId: input.casterActorId } : {}),
    visualAssetStatus: hasFormUniqueVisualAsset(monster.id) ? "unique" : "fallback",
    ...(morphicBodyHpBonus > 0 ? { morphicBodyHpBonus } : {}),
    baseSnapshot,
  };
  if (equipmentState) {
    setWildShapeEquipmentStateOnTransformation(transformation, equipmentState);
  }

  actor.activeTransformation = transformation;
  return { ok: true, transformation, healedHp, healedNonlethal };
}

/**
 * Reidrata uma transformação ativa persistida (`HeroVitals`) sobre um combatente recém-construído
 * a partir da ficha base (reload/F5, troca de cena ou novo encontro) sem consumir uso,
 * sem curar novamente e sem disparar replay visual.
 */
export function hydrateActiveTransformationOnCombatant(
  actor: Combatant,
  transformation: ActiveTransformation | undefined,
): void {
  if (!transformation || transformation.remainingDurationSeconds <= 0) {
    actor.activeTransformation = undefined;
    setWildShapeEquipmentStateOnCombatant(actor, undefined);
    return;
  }
  const monster = MONSTERS.find((m) => m.id === transformation.formId);
  if (!monster) {
    actor.activeTransformation = undefined;
    setWildShapeEquipmentStateOnCombatant(actor, undefined);
    return;
  }
  const baseSnapshot = captureBaseSnapshot(actor);
  const persistedEqState = getWildShapeEquipmentState(transformation);
  const isLegacySnap = isLegacyTransformationSnapshot(transformation);
  const equipmentState = applyActiveFormDerivedStats(actor, monster, baseSnapshot, {
    extraordinaryAbilityVersion: transformation.extraordinaryAbilityVersion,
    equipmentMelds: transformation.equipmentMelds,
    sourceKind: transformation.sourceKind,
    morphicWeapons: transformation.morphicWeapons,
    existingEquipmentState: persistedEqState,
    // Saves legados anteriores à máscara por instância mantêm comportamento conservador (tudo fundido).
    useLegacyMeldedFallback: isLegacySnap && transformation.equipmentMelds,
  });
  if (transformation.morphicBodyHpBonus && transformation.morphicBodyHpBonus > 0) {
    actor.maxHp += transformation.morphicBodyHpBonus;
  }
  const hydrated: ActiveTransformation = {
    ...structuredClone(transformation),
    startedRound: 1,
    lastTickedRound: undefined,
    visualAssetStatus: hasFormUniqueVisualAsset(monster.id) ? "unique" : "fallback",
    baseSnapshot,
  };
  if (equipmentState) {
    setWildShapeEquipmentStateOnTransformation(hydrated, equipmentState);
  }
  actor.activeTransformation = hydrated;
}

/**
 * Reverte `actor` exatamente para o snapshot da forma natural sem drift de atributos, PV ou itens.
 * Preserva dano sofrido, condições, buffs independentes e usos diários gastos.
 */
export function revertTransformationOnCombatant(
  state: CombatState,
  actor: Combatant,
): { reverted: boolean; previousFormNamePt?: string; previous?: ActiveTransformation } {
  const active = actor.activeTransformation;
  if (!active) return { reverted: false };

  const snap = active.baseSnapshot;
  const baseEqSnap = getSnapshotEquipmentState(snap);
  const targetAnchor =
    findValidTransformationAnchor(state, actor, snap.size, actor.position) ?? actor.position;

  const maxSpellArmor = (actor.activeEffects ?? []).reduce(
    (best, e) => (e.effectSpecId === "spell:mage-armor" ? Math.max(best, e.armorBonus ?? 4) : best),
    0,
  );
  const maxSpellDefl = (actor.activeEffects ?? []).reduce(
    (best, e) => Math.max(best, e.deflectionBonus ?? 0),
    0,
  );

  actor.miniId = snap.miniId;
  actor.size = snap.size;
  actor.position = { ...targetAnchor };
  actor.reachFeet = snap.reachFeet;
  actor.speed = snap.speed;
  actor.flySpeed = snap.flySpeed;
  actor.flyManeuverability = snap.flyManeuverability;
  actor.creatureType = snap.creatureType;
  actor.abilities = { ...snap.abilities };
  const restoredWornArmor = snap.wornArmorBonus ?? snap.armorBonus;
  const restoredWornShield = snap.wornShieldBonus ?? snap.shieldBonus;
  const restoredWornDefl = baseEqSnap?.wornDeflection ?? snap.wornDeflection ?? actor.deflection;
  actor.wornArmorBonus = restoredWornArmor;
  actor.armorBonus = Math.max(restoredWornArmor, maxSpellArmor);
  actor.wornArmorEnhancement = baseEqSnap?.wornArmorEnhancement ?? actor.wornArmorEnhancement ?? 0;
  actor.wornShieldBonus = restoredWornShield;
  actor.wornShieldEnhancement = baseEqSnap?.wornShieldEnhancement ?? actor.wornShieldEnhancement ?? 0;
  actor.shieldBonus = Math.max(restoredWornShield, actor.spellShieldBonus ?? 0);
  actor.wornDeflection = restoredWornDefl;
  actor.deflection = Math.max(restoredWornDefl, maxSpellDefl);
  actor.naturalArmor = snap.naturalArmor;
  actor.naturalArmorEnhancement = snap.naturalArmorEnhancement ?? 0;
  actor.maxDex = snap.maxDex;
  actor.armorCategory = snap.armorCategory;
  actor.armorCheckPenalty = snap.armorCheckPenalty;
  actor.attacks = snap.attacks.map((atk) => ({ ...atk }));
  actor.naturalSlots = snap.naturalSlots ? snap.naturalSlots.map((slot) => ({ ...slot })) : undefined;
  actor.abilitiesSpec = snap.abilitiesSpec ? structuredClone(snap.abilitiesSpec) : undefined;
  actor.weaponItemId = snap.weaponItemId;
  actor.weaponTwoHanded = snap.weaponTwoHanded;
  actor.shieldItemId = snap.shieldItemId;
  actor.meldedEquipment = Boolean(snap.meldedEquipment);

  if (baseEqSnap) {
    const activeEq = getWildShapeEquipmentState(active);
    if ((activeEq?.polymorphCaveTrollFit || activeEq?.polymorphTrollGearMask) && baseEqSnap.arcaneSpellFailurePercent !== undefined) {
      actor.arcaneSpellFailurePercent = baseEqSnap.arcaneSpellFailurePercent;
    }
    actor.equipmentSpeedBonus =
      baseEqSnap.equipmentSpeedBonus > 0 ? baseEqSnap.equipmentSpeedBonus : undefined;
    actor.freedomOfMovement = baseEqSnap.freedomOfMovement;
    actor.deathAndNegativeEnergyImmune = baseEqSnap.deathAndNegativeEnergyImmune;
    actor.blindnessImmune = baseEqSnap.blindnessImmune;
    actor.fearAuraSuppressRadiusFeet =
      baseEqSnap.fearAuraSuppressRadiusFeet > 0
        ? baseEqSnap.fearAuraSuppressRadiusFeet
        : undefined;
    setCombatantNaturalAttackEnhancement(actor, baseEqSnap.naturalAttackEnhancement);
  }

  // Restaura saves exatamente a partir do snapshot base (incluindo resistência de equipamento original)
  if (baseEqSnap?.saveParts) {
    actor.saveParts = structuredClone(baseEqSnap.saveParts);
    actor.saves = {
      fort: actor.saveParts.fort.reduce((s, p) => s + p.value, 0),
      ref: actor.saveParts.ref.reduce((s, p) => s + p.value, 0),
      will: actor.saveParts.will.reduce((s, p) => s + p.value, 0),
    };
  } else if (actor.saveParts) {
    const restoreAbilityPart = (
      parts: { label: string; value: number }[],
      abilityLabel: string,
      val: number,
    ) => {
      const hit = parts.find((p) => p.label === abilityLabel);
      if (hit) hit.value = val;
    };
    restoreAbilityPart(actor.saveParts.fort, "Constituição", abilityModifier(snap.abilities.con));
    restoreAbilityPart(actor.saveParts.ref, "Destreza", abilityModifier(snap.abilities.dex));
    restoreAbilityPart(actor.saveParts.will, "Sabedoria", abilityModifier(snap.abilities.wis));
    actor.saves = {
      fort: actor.saveParts.fort.reduce((s, p) => s + p.value, 0),
      ref: actor.saveParts.ref.reduce((s, p) => s + p.value, 0),
      will: actor.saveParts.will.reduce((s, p) => s + p.value, 0),
    };
  } else {
    actor.saves = { ...snap.saves };
  }

  // Se houver bônus de PV de Corpo Mórfico (Fatia C), remove exatamente atuais e máximos
  if (active.morphicBodyHpBonus && active.morphicBodyHpBonus > 0) {
    actor.maxHp = Math.max(1, actor.maxHp - active.morphicBodyHpBonus);
    actor.hp = actor.hp - active.morphicBodyHpBonus;
    syncVitalConditions(actor);
  }

  setWildShapeEquipmentStateOnCombatant(actor, undefined);
  actor.activeTransformation = undefined;
  return { reverted: true, previousFormNamePt: active.formNamePt, previous: active };
}

/**
 * Avança o relógio de tempo de jogo (em segundos) de uma transformação ativa.
 * Em combate: 6 segundos por rodada; fora de combate: minutos/horas narrativos avançados pelo Mestre.
 * Pausar a sessão ou recarregar a página (F5) nunca avança este relógio.
 */
export function tickTransformationGameTime(
  transformation: ActiveTransformation | undefined,
  elapsedSeconds: number,
): { next: ActiveTransformation | undefined; expired: boolean } {
  if (!transformation) return { next: undefined, expired: false };
  if (!Number.isFinite(elapsedSeconds) || elapsedSeconds <= 0) {
    return { next: transformation, expired: false };
  }
  const remaining = Math.max(0, transformation.remainingDurationSeconds - Math.floor(elapsedSeconds));
  if (remaining <= 0) {
    return { next: undefined, expired: true };
  }
  return {
    next: {
      ...transformation,
      remainingDurationSeconds: remaining,
    },
    expired: false,
  };
}

/** Formata duração restante em tempo de jogo legível em PT-BR (rodadas, minutos ou horas). */
export function formatTransformationDurationPt(remainingSeconds: number): string {
  const sec = Math.max(0, Math.floor(remainingSeconds));
  if (sec >= 3600) {
    const hours = Math.floor(sec / 3600);
    const mins = Math.floor((sec % 3600) / 60);
    return mins > 0 ? `${hours}h ${mins}min` : `${hours}h`;
  }
  if (sec >= 60) {
    const mins = Math.floor(sec / 60);
    const remSec = sec % 60;
    return remSec > 0 ? `${mins}min ${remSec}s` : `${mins}min`;
  }
  const rounds = Math.ceil(sec / COMBAT_ROUND_SECONDS);
  return `${rounds} rod. (${sec}s)`;
}
