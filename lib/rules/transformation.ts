import { MONSTER_CATALOG_REVISION } from "@/lib/data/srd/monster-abilities";
import { MONSTERS, type MonsterDef } from "@/lib/data/srd/monsters";
import {
  canonicalizeNaturalAttackSlug,
  classifyMonsterAbilitySpec,
  getCuratedTransformationFormProfile,
  normalizeTransformedNaturalAttack,
  scaleTransformedAbilitySpecForHero,
} from "@/lib/data/srd/transformation-abilities";
import { tokenStatus } from "@/lib/data/srd/catalog";
import { druidWildShapeLimits } from "@/lib/game/multiclass";
import { abilityModifier } from "./character";
import { hasCondition, heal, syncVitalConditions } from "./conditions";
import { combatantElevationFeet, footprintCells, footprintSupported, isCombatantAirborne } from "./terrain";
import { canOccupySpace3D } from "./flight";
import { applyMorphicWeaponOverlay, morphicBodyHpBonusForActor } from "./warshaper";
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
  [/bite|sting|gore|horn|beak|tusk|quill|spike/i, "piercing"],
  [/claw|talon|rake|foreclaw|pincer/i, "slashing"],
  [/slam|tail|hoof|hooves|wing|tentacle|buffet|stamp|trample/i, "bludgeoning"],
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

function inferNaturalDamageType(name: string): DamageType {
  for (const [pattern, dmgType] of NATURAL_DAMAGE_TYPE_BY_NAME) {
    if (pattern.test(name)) return dmgType;
  }
  return "bludgeoning";
}

function localizeNaturalNamePt(raw: string, index: number, count: number): string {
  const clean = raw.trim().toLowerCase();
  const side = count === 2 ? (index === 0 ? " esquerda" : " direita") : count > 2 ? ` #${index + 1}` : "";
  if (/^foreclaws?$/.test(clean)) return `Garra dianteira${side}`;
  if (/^claws?$/.test(clean)) return `Garra${side}`;
  if (/^talons?$/.test(clean)) return count > 1 ? `Garra dos pés${side}` : "Garras dos pés";
  if (/^bite$/.test(clean)) return "Mordida";
  if (/^tail(\s+slap)?$/.test(clean)) return "Cauda";
  if (/^gore$/.test(clean)) return "Chifrada";
  if (/^slam$/.test(clean)) return `Pancada${side}`;
  if (/^hoof|hooves$/.test(clean)) return `Casco${side}`;
  if (/^sting$/.test(clean)) return "Ferrão";
  if (/^wing$/.test(clean)) return `Asa${side}`;
  if (/^tentacles?$/.test(clean)) return `Tentáculo${side}`;
  if (/^pincers?$/.test(clean)) return `Pinça${side}`;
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
      (atk) => atk.kind === "natural" || slotAttackIds.has(atk.id),
    );
    const sourceAttacks = naturalOnly.length > 0 ? naturalOnly : monster.attacks;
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

  // 3) Parseia rotina completa SRD (ex.: "2 claws +11 melee (1d8+8) and bite +6 melee (2d6+4)")
  const fullText = monster.fullAttackText?.trim();
  if (fullText && fullText !== "—" && fullText !== "-") {
    const option = fullText.split(/\s+or\s+/i)[0] ?? fullText;
    const segments = option.split(/\s+and\s+/i).map((s) => s.trim()).filter(Boolean);
    const parsedAttacks: AttackProfile[] = [];
    const parsedSlots: NaturalSlot[] = [];
    const usedIds = new Set<string>();

    segments.forEach((seg, segIdx) => {
      const m = seg.match(
        /^(?:(\d+)\s+)?([A-Za-z][A-Za-z' -]*?)\s+[+-]\d+\s+melee\s*\((\d+d\d+)/i,
      );
      if (!m) return;
      const count = m[1] ? Math.min(6, Math.max(1, Number(m[1]))) : 1;
      const rawName = m[2]!.trim();
      const dice = m[3]!;
      const role: "primary" | "secondary" = segIdx === 0 ? "primary" : "secondary";
      const isSingleTotalAttack = segments.length === 1 && count === 1;
      const strMultiplier = isSingleTotalAttack ? 1.5 : role === "primary" ? 1 : 0.5;
      const attackBonus = role === "secondary" ? -5 : 0;
      const baseSlug = canonicalizeNaturalAttackSlug(rawName);
      const dmgType = inferNaturalDamageType(rawName);
      const canTrip = Boolean(monster.attacks[0]?.trip) && role === "primary";

      for (let i = 0; i < count; i += 1) {
        const suffix =
          count === 2 ? (i === 0 ? "-left" : "-right") : count > 2 ? `-${i + 1}` : "";
        const id = uniqueAttackId(`${baseSlug}${suffix}`, usedIds);
        const label = localizeNaturalNamePt(rawName, i, count);
        parsedAttacks.push({
          id,
          name: label,
          kind: "natural",
          damage: dice,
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

    if (parsedAttacks.length > 0) {
      return { attacks: parsedAttacks, naturalSlots: parsedSlots };
    }
  }

  // 4) Fallback seguro usando os ataques do MonsterDef normalizados para o herói
  const usedIds = new Set<string>();
  const sole = monster.attacks.length === 1;
  const fallbackAttacks = monster.attacks.map((atk, idx) => {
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

export interface DeriveTransformedAbilitiesOptions {
  /** DV totais do ator transformado (herói mantém próprios DV segundo errata Alternate Form). */
  actorHd?: number;
  /** Força efetiva do ator transformado (forma + Corpo Mórfico + gear não mesclado). */
  effectiveStr?: number;
  /** Constituição efetiva do ator transformado (forma + Corpo Mórfico + gear não mesclado). */
  effectiveCon?: number;
  /** IDs canônicos de ataque da forma base (excluindo armas mórficas recém-criadas). */
  allowedAttackIds?: readonly string[];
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
      const mapped = spec.attackIds.filter((id) => allowedAttackSet.has(id));
      if (mapped.length === 0) continue;
      spec = { ...spec, attackIds: mapped };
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
  actor: Pick<Combatant, "druidLevel" | "level" | "casterLevel" | "familiarWildShapeFormIds">,
  sourceKind: TransformationSourceKind,
  options?: { casterLevel?: number; search?: string; limit?: number },
): TransformationFormOption[] {
  const druidLevel = actor.druidLevel ?? 0;
  const casterLevel = options?.casterLevel ?? actor.casterLevel ?? 0;
  const priorityOrder =
    sourceKind === "polymorph" ? PRIORITY_POLYMORPH_IDS : PRIORITY_WILD_SHAPE_IDS;
  const searchLower = options?.search?.trim().toLowerCase() ?? "";

  const candidates =
    sourceKind === "wild-shape" ? getAnimalMonsters() : getCanonicalMonsters();
  const forms: TransformationFormOption[] = [];

  for (const monster of candidates) {

    let elig: TransformationEligibility;
    if (sourceKind === "wild-shape") {
      elig = isEligibleWildShapeForm(monster, druidLevel, actor.familiarWildShapeFormIds);
    } else if (sourceKind === "polymorph") {
      elig = isEligiblePolymorphForm(monster, casterLevel, actor.level);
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
      abilities: { ...monster.abilities },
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
  const monster = MONSTERS.find((m) => m.id === input.formId);
  if (!monster) {
    return {
      ok: false,
      code: "unknown-form",
      error: `Forma desconhecida no catálogo do bestiário: "${input.formId}".`,
    };
  }

  if (actor.activeTransformation?.formId === monster.id && !input.isMultimorphSwap) {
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

function captureBaseSnapshot(actor: Combatant): TransformationBaseSnapshot {
  return {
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
  },
): void {
  // Atributos físicos vêm da forma; atributos mentais preservados da base (descontando gear mesclado se melds)
  const mentalInt = opts.equipmentMelds
    ? stripMeldedEquipmentAbilityBonus(baseSnapshot.abilities, baseSnapshot.equipmentAbilityBonuses, "int")
    : baseSnapshot.abilities.int;
  const mentalWis = opts.equipmentMelds
    ? stripMeldedEquipmentAbilityBonus(baseSnapshot.abilities, baseSnapshot.equipmentAbilityBonuses, "wis")
    : baseSnapshot.abilities.wis;
  const mentalCha = opts.equipmentMelds
    ? stripMeldedEquipmentAbilityBonus(baseSnapshot.abilities, baseSnapshot.equipmentAbilityBonuses, "cha")
    : baseSnapshot.abilities.cha;

  // Se o equipamento NÃO mescla (ex.: Polymorph em Gigante/Cave Troll), mantém bônus físicos de gear ativo
  const physGearStr = opts.equipmentMelds ? 0 : (baseSnapshot.equipmentAbilityBonuses?.str ?? 0);
  const physGearDex = opts.equipmentMelds ? 0 : (baseSnapshot.equipmentAbilityBonuses?.dex ?? 0);
  const physGearCon = opts.equipmentMelds ? 0 : (baseSnapshot.equipmentAbilityBonuses?.con ?? 0);

  // Metamorfo de Guerra Nv 2 (Corpo Mórfico): +4 FOR e +4 CON somente enquanto transformado
  const warshaperLevel = actor.warshaperLevel ?? 0;
  const morphicStrBonus = warshaperLevel >= 2 ? 4 : 0;
  const morphicConBonus = warshaperLevel >= 2 ? 4 : 0;

  actor.abilities = {
    str: monster.abilities.str + physGearStr + morphicStrBonus,
    dex: monster.abilities.dex + physGearDex,
    con: monster.abilities.con + physGearCon + morphicConBonus,
    int: mentalInt,
    wis: mentalWis,
    cha: mentalCha,
  };

  // Recalcula saves mantendo bases originais da ficha + novos modificadores de atributo
  const oldConMod = abilityModifier(baseSnapshot.abilities.con);
  const oldDexMod = abilityModifier(baseSnapshot.abilities.dex);
  const oldWisMod = abilityModifier(baseSnapshot.abilities.wis);
  const newConMod = abilityModifier(actor.abilities.con);
  const newDexMod = abilityModifier(actor.abilities.dex);
  const newWisMod = abilityModifier(actor.abilities.wis);
  if (actor.saveParts) {
    const updateAbilityPart = (
      parts: { label: string; value: number }[],
      abilityLabel: string,
      newVal: number,
    ) => {
      const hit = parts.find((p) => p.label === abilityLabel);
      if (hit) hit.value = newVal;
    };
    updateAbilityPart(actor.saveParts.fort, "Constituição", newConMod);
    updateAbilityPart(actor.saveParts.ref, "Destreza", newDexMod);
    updateAbilityPart(actor.saveParts.will, "Sabedoria", newWisMod);
    actor.saves = {
      fort: actor.saveParts.fort.reduce((s, p) => s + p.value, 0),
      ref: actor.saveParts.ref.reduce((s, p) => s + p.value, 0),
      will: actor.saveParts.will.reduce((s, p) => s + p.value, 0),
    };
  } else {
    actor.saves = {
      fort: baseSnapshot.saves.fort - oldConMod + newConMod,
      ref: baseSnapshot.saves.ref - oldDexMod + newDexMod,
      will: baseSnapshot.saves.will - oldWisMod + newWisMod,
    };
  }

  // Tamanho, alcance (+5 pés do Alcance Mórfico Nv 3 sem alterar tamanho/footprint!), deslocamento e tipo
  const morphicReachBonus = warshaperLevel >= 3 ? 5 : 0;
  const effectiveReachFeet = monster.reachFeet + morphicReachBonus;
  actor.size = monster.size;
  actor.reachFeet = effectiveReachFeet;
  actor.speed = monster.speed;
  actor.flySpeed = monster.flySpeed;
  actor.flyManeuverability = monster.flyManeuverability;
  actor.creatureType = monster.type;

  // Defesas: se equipamento mescla, armadura/escudo vestidos vão a 0 (preservando spellShieldBonus!)
  actor.meldedEquipment = opts.equipmentMelds;
  if (opts.equipmentMelds) {
    actor.armorBonus = 0;
    actor.wornArmorBonus = 0;
    actor.wornShieldBonus = 0;
    actor.shieldBonus = actor.spellShieldBonus ?? 0;
    actor.maxDex = null;
    actor.armorCategory = "none";
    actor.armorCheckPenalty = 0;
    // Armadura natural vem da forma (melhoria de amuleto mesclado é suspensa; Pele de Árvore em activeEffects continua somando)
    actor.naturalArmor = monster.naturalArmor;
    actor.naturalArmorEnhancement = 0;
  } else {
    // Equipamento não mesclado (ex.: forma Gigante compatível): AN base da forma + melhoria do amuleto preservada
    actor.armorBonus = baseSnapshot.armorBonus;
    actor.wornArmorBonus = baseSnapshot.wornArmorBonus ?? baseSnapshot.armorBonus;
    actor.wornShieldBonus = baseSnapshot.wornShieldBonus ?? baseSnapshot.shieldBonus;
    actor.shieldBonus = Math.max(actor.wornShieldBonus, actor.spellShieldBonus ?? 0);
    actor.maxDex = baseSnapshot.maxDex;
    actor.armorCategory = baseSnapshot.armorCategory;
    actor.armorCheckPenalty = baseSnapshot.armorCheckPenalty;
    actor.naturalArmor = monster.naturalArmor;
    actor.naturalArmorEnhancement = baseSnapshot.naturalArmorEnhancement ?? 0;
  }

  // Ataques naturais (+ overlay de Armas Mórficas + Alcance Mórfico) e habilidades extraordinárias da forma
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
  actor.attacks = overlaid.attacks;
  actor.naturalSlots = overlaid.naturalSlots;
  actor.abilitiesSpec = deriveTransformedSpecialAbilities(monster, opts.sourceKind, {
    actorHd: actor.hitDiceCount ?? actor.level,
    effectiveStr: actor.abilities.str,
    effectiveCon: actor.abilities.con,
    allowedAttackIds: derivedAttacks.attacks.map((a) => a.id),
  });

  // Representação visual 3D (NUNCA altera actor.id, actor.team, actor.ownerId ou actor.name!)
  actor.miniId = monster.id;
}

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

  // Consome uso diário de Forma Selvagem apenas em nova ativação (nunca em Multiforme)
  if (validated.consumesWildShapeUse) {
    actor.wildShapeUsesRemaining = Math.max(0, (actor.wildShapeUsesRemaining ?? 0) - 1);
  }

  // Cura natural de 1ª entrada (equivalente a 1 noite de descanso = 1 PV/nível em D&D 3.5).
  // Jamais se repete em trocas Multiforme dentro da mesma ativação!
  let healedHp = 0;
  let healedNonlethal = 0;
  const shouldApplyInitialHeal =
    !isSameActivationSwap &&
    (input.sourceKind === "wild-shape" || input.sourceKind === "polymorph");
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

  applyActiveFormDerivedStats(actor, monster, baseSnapshot, {
    equipmentMelds: validated.equipmentMelds,
    sourceKind: input.sourceKind,
  });
  actor.position = { ...anchor };

  const activationId = isSameActivationSwap
    ? previous!.activationId
    : `tr:${actor.id}:${state.round}:${(state.log.length + 1).toString(36)}`;
  const formRevision = isSameActivationSwap ? previous!.formRevision + 1 : 1;

  const transformation: ActiveTransformation = {
    activationId,
    formRevision,
    sourceKind: input.sourceKind,
    sourceLabelPt:
      input.sourceKind === "wild-shape"
        ? "Forma Selvagem"
        : input.sourceKind === "polymorph"
          ? "Metamorfose"
          : "Transformação adjudicada",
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
    return;
  }
  const monster = MONSTERS.find((m) => m.id === transformation.formId);
  if (!monster) {
    actor.activeTransformation = undefined;
    return;
  }
  const baseSnapshot = captureBaseSnapshot(actor);
  applyActiveFormDerivedStats(actor, monster, baseSnapshot, {
    equipmentMelds: transformation.equipmentMelds,
    sourceKind: transformation.sourceKind,
    morphicWeapons: transformation.morphicWeapons,
  });
  if (transformation.morphicBodyHpBonus && transformation.morphicBodyHpBonus > 0) {
    actor.maxHp += transformation.morphicBodyHpBonus;
  }
  actor.activeTransformation = {
    ...structuredClone(transformation),
    startedRound: 1,
    lastTickedRound: undefined,
    visualAssetStatus: hasFormUniqueVisualAsset(monster.id) ? "unique" : "fallback",
    baseSnapshot,
  };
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
  const targetAnchor =
    findValidTransformationAnchor(state, actor, snap.size, actor.position) ?? actor.position;

  actor.miniId = snap.miniId;
  actor.size = snap.size;
  actor.position = { ...targetAnchor };
  actor.reachFeet = snap.reachFeet;
  actor.speed = snap.speed;
  actor.flySpeed = snap.flySpeed;
  actor.flyManeuverability = snap.flyManeuverability;
  actor.creatureType = snap.creatureType;
  actor.abilities = { ...snap.abilities };
  actor.armorBonus = snap.armorBonus;
  actor.wornArmorBonus = snap.wornArmorBonus ?? snap.armorBonus;
  actor.wornShieldBonus = snap.wornShieldBonus ?? snap.shieldBonus;
  actor.shieldBonus = Math.max(actor.wornShieldBonus, actor.spellShieldBonus ?? 0);
  if (snap.wornDeflection !== undefined) {
    actor.wornDeflection = snap.wornDeflection;
  }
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

  // Restaura saves a partir de saveParts ou deltas da base
  if (actor.saveParts) {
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
