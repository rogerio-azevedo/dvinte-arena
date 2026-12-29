import {buildWeaponV11Certificate,manufacturedPrimaryBase,PHYSICAL_V11} from "@/lib/rules/equipment-property-runtime/weapon-v11-riders";
import { buildThrowCertificate } from "@/lib/rules/equipment-property-runtime/weapon-v12-throwing";
import { buildWeaponV10Certificate } from "@/lib/rules/equipment-property-runtime/weapon-v10-riders";
import { buildWeaponV8Certificate } from "@/lib/rules/equipment-property-runtime/weapon-v8-riders";
import { isPersonal } from "@/lib/minis/personal";
import { WEAPON_PROPERTY_RUNTIME_VERSION } from "@/lib/rules/equipment-property-runtime/weapon-property-state";
import { buildWeaponV9Certificate } from "@/lib/rules/equipment-property-runtime/weapon-v9-runtime";
import { buildWeaponV7Certificate } from "@/lib/rules/equipment-property-runtime/weapon-v7-riders";
import { buildWeaponV2Certificate, exactPrimaryWeaponInstance } from "@/lib/rules/equipment-property-runtime/weapon-v2-runtime";
import { domainSpellCircle, findDomainSpellCircle } from "./domain-spells";
import { metamagicSlotAdjustment, validateDurationMetamagic } from "@/lib/rules/spells/metamagic";
import {
  SPELL_COMPENDIUM_GM_DOMAINS,
  SPELL_DOMAIN_GM_APPROVAL_ID,
} from "@/lib/data/compendium/glossary";
import {
  DEITY_CAUSE_ID,
  FEATS,
  KNOWLEDGE_SKILL_IDS,
  SKILLS,
  clericDeityAlignmentError,
  clericDeityRaceError,
  clericDomainDeityError,
  domainAlignmentError,
  getCatalogItem,
  getClass,
  getClericDomain,
  getDeity,
  getRace,
  isKnowledgeSkillId,
  isSelectableClericDomain,
  isValidDeityId,
  resolveBuildItem,
  resolveLoadout,
} from "@/lib/data/srd";
import { isGalleryPortraitId } from "@/lib/data/portraits";
import { defaultTokenForClass, isHeroTokenId } from "@/lib/minis/kaykit";
import {
  validatePhysicalProfile,
  validatePortrait,
  validateRolledAbilities,
} from "@/lib/rules/physical";
import {
  DEFAULT_POINT_BUY_BUDGET,
  POINT_BUY_TIERS,
  SIZE_ATTACK_MOD,
  abilityIncreasesAt,
  abilityModifier,
  applyLevelScores,
  applyRacialScores,
  armoredSpeed,
  isValidPointBuyBudget,
  iterativePenalties,
  pointBuyTotal,
} from "@/lib/rules/character";
import { makeCombatant } from "@/lib/rules/combat/factory";
import { extractRestraintsFromBuild } from "@/lib/rules/combat/maneuvers";
import {
  binderUnlockedFeatures,
  getVestige,
} from "@/lib/rules/binder";
import { contemplativeUnlockedFeatures } from "@/lib/rules/contemplative";
import { greenStarAdeptUnlockedFeatures } from "@/lib/rules/green-star-adept";
import {
  hellfireInfusionUsesPerDay,
  hellfireWarlockUnlockedFeatures,
  validateWarlockInvocationsSelection,
  warlockFiendishResilienceHeal,
  warlockUnlockedFeatures,
  type ClassFeatureStatus,
} from "@/lib/rules/warlock";
import type { DamageReductionEntry, RollModifier } from "@/lib/rules/types";
import { SPELLS, type SpellList } from "@/lib/rules/spells/catalog";
import { resolveCombatConsumableFromInstance } from "@/lib/rules/spells/consumables";
import {
  canonicalizeSpellId,
  isSpellRuntimeExecutable,
} from "@/lib/rules/spells/runtime-contract";
import { applyAnyspellPreparationsToEntries } from "@/lib/rules/anyspell";
import {
  effectiveMaxHpWithLegacy,
  validateLegacyImportBuild,
} from "@/lib/rules/legacy-import";
import {
  ARMOR_DRAGONSHAPE_INTEGRATED_SUPPORT,
  buildArmorOfDragonshapeInventoryInstance,
  parseArmorOfDragonshapeItemId,
  sanitizeDragonshapeChargeLedger,
  validateArmorOfDragonshapeInstance,
} from "@/lib/rules/armor-dragonshape";
import {
  buildCombatantEquipmentProfile,
  setCombatantEquipmentProfile,
  setCombatantNaturalAttackEnhancement,
} from "@/lib/rules/wild-shape-equipment";
import type {
  Ability,
  AbilityScores,
  AttackProfile,
  CharacterBuild,
  CombatCasterProgressionSnapshot,
  CombatPreparedSpellEntry,
  Combatant,
  LegacyImportAudit,
  Position,
} from "@/lib/rules/types";
import {
  alignmentRestrictionForBuild,
  type AlignmentValidationOptions,
} from "./alignment";
import { featBlockReason, hasTurnUndead } from "./feats";
import { ABILITY_LABEL } from "./labels";
import {
  classLevelOf,
  druidWildShapeLimits,
  effectiveBinderProgression,
  effectiveCasterProgressions,
  effectiveDomains,
  effectiveInvokingProgression,
  justiciarNonlethalStrikeDice,
  justiciarStreetSavvyBonus,
  justiciarUnlockedFeatures,
  maxSelectableDomains,
  multiclassBab,
  multiclassBaseSaves,
  multiclassClassSkills,
  multiclassHitPoints,
  multiclassSneakDice,
  prestigePassiveBonuses,
  resolveUncannyDodgeProgression,
  totalCharacterLevel,
  type ActiveBinderProgression,
  type ActiveInvokingProgression,
  warshaperUnlockedFeatures,
  type JusticiarFeatureStatus,
  type PrestigeFeatureStatus,
} from "./multiclass";

export { POINT_BUY_TIERS, isValidPointBuyBudget };
export const POINT_BUY_BUDGET = DEFAULT_POINT_BUY_BUDGET;

/** Tabela 1-1: magias adicionais por modificador, a partir do 1º nível. */
const BONUS_SPELLS = [
  [],
  [1],
  [1, 1],
  [1, 1, 1],
  [1, 1, 1, 1],
  [2, 1, 1, 1, 1],
  [2, 2, 1, 1, 1, 1],
  [2, 2, 2, 1, 1, 1, 1],
  [2, 2, 2, 2, 1, 1, 1, 1],
  [3, 2, 2, 2, 2, 1, 1, 1, 1],
  [3, 3, 2, 2, 2, 2, 1, 1, 1],
  [3, 3, 3, 2, 2, 2, 2, 1, 1],
  [3, 3, 3, 3, 2, 2, 2, 2, 1],
  [4, 3, 3, 3, 3, 2, 2, 2, 2],
  [4, 4, 3, 3, 3, 3, 2, 2, 2],
];

export function abilityScoresFor(build: CharacterBuild): AbilityScores {
  const race = getRace(build.raceId);
  return applyLevelScores(applyRacialScores(build.baseScores, race.abilityMods), build.levelScores);
}

export function skillBudgetFor(raceId: string, classId: string, level: number, intScore: number): number {
  const race = getRace(raceId);
  const cls = getClass(classId);
  const perLevel = Math.max(1, cls.skillPoints + abilityModifier(intScore));
  const first = perLevel * 4 + race.extraSkillPoints;
  if (level <= 1) return first;
  const laterHuman = race.id === "human" ? level - 1 : 0;
  return first + perLevel * (level - 1) + laterHuman;
}

export function maxSkillRanks(level: number, classSkill: boolean): number {
  const max = level + 3;
  return classSkill ? max : Math.floor(max / 2);
}

/** Nível de conjurador oficial SRD 3.5 (Paladino/Ranger: metade do nível a partir do 4º; demais conjuradores: nível completo). */
export function casterLevelForClass(classId: string, level: number): number {
  const cls = getClass(classId);
  if (cls.caster === "none") return 0;
  if (cls.halfCaster) return level >= 4 ? Math.floor(level / 2) : 0;
  return Math.max(0, level);
}

export function hasArenaSpellList(classId: string): boolean {
  return SPELLS.some((spell) => spell.classes.includes(classId as SpellList));
}

export function applyAbilityBonusSlots(baseSlots: readonly number[], abilityScore: number): number[] {
  const base = [...baseSlots];
  const modifier = abilityModifier(abilityScore);
  for (let spellLevel = 1; spellLevel < base.length; spellLevel += 1) {
    if (abilityScore < 10 + spellLevel) {
      base[spellLevel] = 0;
      continue;
    }
    const bonus = BONUS_SPELLS[Math.min(Math.max(modifier, 0), BONUS_SPELLS.length - 1)]?.[spellLevel - 1] ?? 0;
    base[spellLevel] = (base[spellLevel] ?? 0) + bonus;
  }
  return base;
}

export function spellSlotsFor(classId: string, level: number, abilityScore: number): number[] {
  const cls = getClass(classId);
  return applyAbilityBonusSlots(cls.spellsPerDay[level] ?? [], abilityScore);
}

function spellCharges(ids: string[], spontaneous: boolean): Combatant["spells"] {
  const counts = new Map<string, number>();
  for (const id of ids) {
    if (spontaneous && counts.has(id)) continue;
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return [...counts].map(([id, remaining]) => ({ id, remaining: spontaneous ? 1 : remaining }));
}

const VALID_ABILITIES = new Set<Ability>(["str", "dex", "con", "int", "wis", "cha"]);

function levelScoresError(level: number, levelScores?: Partial<AbilityScores>): string | null {
  if (!levelScores) return null;
  let total = 0;
  for (const [key, value] of Object.entries(levelScores)) {
    if (value === undefined) continue;
    if (!VALID_ABILITIES.has(key as Ability) || !Number.isInteger(value) || value < 0) {
      return "Pontos extras de nível inválidos.";
    }
    total += value;
  }
  if (total > abilityIncreasesAt(level)) {
    return "Os pontos extras de nível passaram do limite permitido.";
  }
  return null;
}

export function validateBuild(
  build: CharacterBuild,
  options?: AlignmentValidationOptions,
): string[] {
  const errors: string[] = [];
  if (build.abilityMethod === "gm-legacy-import") {
    try {
      const loadout = resolveLoadout(build);
      const baseAndGearScores = addScores(abilityScoresFor(build), loadout.abilities);
      const unarmoredNoShield = loadout.armor.id === "none" && loadout.shield.id === "none";
      const prestigePassives = prestigePassiveBonuses(build, baseAndGearScores, unarmoredNoShield);
      const finalScores = addScores(baseAndGearScores, prestigePassives.abilityMods);
      const conMod = prestigePassives.isConstruct ? 0 : abilityModifier(finalScores.con);
      const toughnessCount = build.feats.filter((id) => id === "toughness").length;
      const canonicalHp =
        multiclassHitPoints(build, conMod, toughnessCount) + prestigePassives.constructBonusHp;
      errors.push(
        ...validateLegacyImportBuild(
          build,
          canonicalHp,
          conMod,
          toughnessCount,
          prestigePassives.constructBonusHp,
        ),
      );
    } catch (error) {
      errors.push(error instanceof Error ? error.message : "Importação legada inválida.");
    }
  } else if (build.abilityMethod === "rolled-4d6") {
    if (build.legacyImport !== undefined) {
      errors.push("Metadados legacyImport exigem abilityMethod='gm-legacy-import'.");
    }
    const rollErr = validateRolledAbilities(build.baseScores, build.rolledAbilityPool);
    if (rollErr) errors.push(rollErr);
  } else {
    if (build.legacyImport !== undefined) {
      errors.push("Metadados legacyImport exigem abilityMethod='gm-legacy-import'.");
    }
    const pointBuyBudget = build.pointBuyBudget ?? POINT_BUY_BUDGET;
    if (!isValidPointBuyBudget(pointBuyBudget)) {
      errors.push("Nível de campanha inválido para compra de pontos.");
    } else {
      try {
        if (pointBuyTotal(build.baseScores) !== pointBuyBudget) {
          errors.push(`A compra de pontos deve somar exatamente ${pointBuyBudget}.`);
        }
      } catch (error) {
        errors.push(error instanceof Error ? error.message : "Atributos inválidos");
      }
    }
  }
  const profileErr = validatePhysicalProfile(build.profile);
  if (profileErr) errors.push(profileErr);
  const portraitErr = validatePortrait(build.portrait, isGalleryPortraitId);
  if (portraitErr) errors.push(portraitErr);
  if (build.level >= 1 && build.level <= 20) {
    const levelError = levelScoresError(build.level, build.levelScores);
    if (levelError) errors.push(levelError);
  }
  if (!build.name.trim()) errors.push("Dê um nome ao personagem.");
  try {
    getRace(build.raceId);
    getClass(build.classId);
    const loadout = resolveLoadout(build);
    if (loadout.weapon.twoHanded && loadout.shield.id !== "none") {
      errors.push("Arma de duas mãos não usa escudo.");
    }
  } catch (error) {
    errors.push(error instanceof Error ? error.message : "Escolha inválida");
  }
  if (build.level < 1 || build.level > 20) errors.push("O nível deve ficar entre 1 e 20.");
  if (build.tokenId && !isPersonal(build.tokenId) && !isHeroTokenId(build.tokenId)) {
    errors.push("Escolha um token válido.");
  }
  try {
    const cls = getClass(build.classId);
    const alignError = alignmentRestrictionForBuild(build, build.alignment, options);
    if (alignError) errors.push(alignError);
    if (build.warlockInvocations && build.warlockInvocations.length > 0) {
      const invoking = effectiveInvokingProgression(build);
      const invErrors = validateWarlockInvocationsSelection(
        build.warlockInvocations,
        invoking?.effectiveInvokingLevel ?? 0,
      );
      errors.push(...invErrors);
    }
    if (build.binderState?.activePacts && build.binderState.activePacts.length > 0) {
      const binder = effectiveBinderProgression(build);
      if (!binder) {
        errors.push("Pactos de vestígios exigem ao menos 1 nível de Pactuante.");
      } else {
        if (build.binderState.activePacts.length > binder.maxBoundVestiges) {
          errors.push(`Limite de vestígios ativos (${binder.maxBoundVestiges}) excedido.`);
        }
        for (const pact of build.binderState.activePacts) {
          const v = getVestige(pact.vestigeId);
          if (!v) {
            errors.push(`Vestígio desconhecido: ${pact.vestigeId}`);
          } else if (v.vestigeLevel > binder.maxVestigeLevel) {
            errors.push(`${v.namePt} excede o nível máximo de vestígio (${binder.maxVestigeLevel}).`);
          }
        }
      }
    }
    for (const slId of build.slotlessGear ?? []) {
      const slItem = getCatalogItem(slId);
      if (!slItem || slItem.slot !== "slotless") {
        errors.push(`Item slotless inválido: ${slId}`);
      }
    }
    if (cls.id === "ranger" && !build.favoredEnemy) {
      errors.push("Escolha o Inimigo Predileto.");
    }
    const hasClericLevels = classLevelOf(build, "cleric") > 0;
    if (build.deityId !== undefined) {
      if (!isValidDeityId(build.deityId)) {
        errors.push("Escolha uma divindade válida.");
      } else if (build.deityId === DEITY_CAUSE_ID && !hasClericLevels) {
        errors.push("Devoção a uma Causa ou Ideal é exclusiva de Clérigos.");
      } else if (hasClericLevels) {
        const deity = getDeity(build.deityId);
        if (deity) {
          const deityRaceError = clericDeityRaceError(deity, build.raceId);
          if (deityRaceError) errors.push(deityRaceError);
          const deityAlignError = clericDeityAlignmentError(deity, build.alignment);
          if (deityAlignError) errors.push(deityAlignError);
        }
      }
    }
    if (build.domains && build.domains.length > 0) {
      const maxDomains = maxSelectableDomains(build);
      if (maxDomains <= 0) {
        errors.push("Apenas Clérigos ou Contemplativos escolhem domínios divinos.");
      } else {
        const uniqueDomains = new Set(build.domains);
        if (uniqueDomains.size !== build.domains.length) {
          errors.push("Escolha domínios diferentes para o personagem.");
        } else if (build.domains.length > maxDomains) {
          errors.push(`Você pode escolher no máximo ${maxDomains} domínios divinos.`);
        } else {
          const hasRadiantBonus = classLevelOf(build, "radiant-servant-of-pelor") >= 5;
          const hasGmSpellDomain = Boolean(
            build.gmApprovedRituals?.includes(SPELL_DOMAIN_GM_APPROVAL_ID),
          );
          for (const dom of build.domains) {
            if (!isSelectableClericDomain(dom, hasRadiantBonus, hasGmSpellDomain)) {
              errors.push(
                (SPELL_COMPENDIUM_GM_DOMAINS as readonly string[]).includes(dom)
                  ? "Domínio do Feitiço (Spell) requer aprovação do Mestre na campanha (spell-domain-gm-approval)."
                  : `Domínio inválido: ${dom}`,
              );
              break;
            }
            const domAlignErr = domainAlignmentError(dom, build.alignment);
            if (domAlignErr) {
              errors.push(domAlignErr);
              break;
            }
            const domDeityErr = clericDomainDeityError(
              dom,
              build.deityId,
              hasRadiantBonus,
              hasGmSpellDomain,
            );
            if (domDeityErr) {
              errors.push(domDeityErr);
              break;
            }
          }
        }
      }
    }
    if (cls.casting && cls.spellAbility && hasArenaSpellList(cls.id)) {
      const hasExplicitGrimoire =
        cls.casting === "spontaneous"
          ? hasExplicitSpontaneousGrimoire(build)
          : hasExplicitPreparedGrimoire(build);
      if (!hasExplicitGrimoire) {
        const score = abilityScoresFor(build)[cls.spellAbility];
        const expected =
          cls.casting === "spontaneous"
            ? knownSpellBudget(cls.id, build.level)
            : spellSlotsFor(cls.id, build.level, score);
        const seen = new Set<string>();
        let foreign = false;
        for (const rawId of build.spells) {
          const id = canonicalizeSpellId(rawId);
          const spell = SPELLS.find((item) => item.id === id);
          if (!spell || !spell.classes.includes(cls.id as SpellList)) {
            errors.push("Há uma magia fora da lista da classe.");
            foreign = true;
            break;
          }
          if (cls.casting === "spontaneous" && seen.has(id)) {
            errors.push("O feiticeiro não repete magia conhecida.");
            foreign = true;
            break;
          }
          seen.add(id);
        }
        if (!foreign && cls.casting === "spontaneous") {
          const counts = expected.map(() => 0);
          for (const rawId of build.spells) {
            const id = canonicalizeSpellId(rawId);
            const spell = SPELLS.find((item) => item.id === id);
            if (spell && spell.level < counts.length) counts[spell.level] += 1;
          }
          if (counts.some((count, level) => count !== (expected[level] ?? 0))) {
            errors.push("Preencha cada espaço de magia do dia.");
          }
        } else if (!foreign && !preparedSpellsFit(build.spells.map(canonicalizeSpellId), expected)) {
          errors.push("Preencha cada espaço de magia do dia.");
        }
      }
    } else if (build.spells.length > 0 && cls.caster === "none") {
      errors.push("Essa classe ainda não lança magias.");
    }
  } catch {
    // A classe inválida já foi registrada acima.
  }
  for (const id of build.feats) {
    const reason = featBlockReason(build, id, build.feats);
    if (reason) {
      errors.push(reason);
      break;
    }
  }
  return errors;
}

export interface SkillLine {
  id: string;
  name: string;
  ability: Ability;
  ranks: number;
  classSkill: boolean;
  total: number;
  parts: RollModifier[];
}

export function findSkillLine(
  skills: readonly SkillLine[],
  skillId: string,
): SkillLine | undefined {
  const exact = skills.find((skill) => skill.id === skillId);
  if (skillId !== "knowledge") return exact;
  const candidates = skills.filter(
    (skill) => skill.id === "knowledge" || isKnowledgeSkillId(skill.id),
  );
  if (candidates.length === 0) return exact;
  return candidates
    .slice()
    .sort(
      (a, b) =>
        (b.ranks > 0 ? 1 : 0) - (a.ranks > 0 ? 1 : 0) ||
        b.total - a.total ||
        b.ranks - a.ranks,
    )[0];
}

export interface BuildSummary {
  race: ReturnType<typeof getRace>;
  cls: ReturnType<typeof getClass>;
  scores: AbilityScores;
  weapon: ReturnType<typeof resolveLoadout>["weapon"];
  armor: ReturnType<typeof resolveLoadout>["armor"];
  shield: ReturnType<typeof resolveLoadout>["shield"];
  weaponLabel: string;
  armorLabel: string;
  shieldLabel: string;
  bab: number;
  hp: number;
  ac: number;
  touchAc: number;
  flatFootedAc: number;
  acParts: RollModifier[];
  saves: { fort: number; ref: number; will: number };
  saveParts: Record<"fort" | "ref" | "will", RollModifier[]>;
  initiative: number;
  initiativeParts: RollModifier[];
  speed: number;
  attack: number;
  attackParts: RollModifier[];
  damage: number;
  damageParts: RollModifier[];
  skills: SkillLine[];
  dodge: number;
  armorBonus: number;
  shieldBonus: number;
  naturalArmor: number;
  /** AN base/inata (raça/classe de prestígio), separada da melhoria de equipamento (Amuleto). */
  baseNaturalArmor: number;
  /** Bônus de melhoria em AN vindo de equipamento (ex.: Amuleto de Armadura Natural). */
  naturalArmorEnhancement: number;
  deflection: number;
  weaponAttack: number;
  weaponDamage: number;
  turnUndeadPerDay?: number;
  turnUndeadParts?: RollModifier[];
  greaterTurningPerDay?: number;
  greaterTurningParts?: RollModifier[];
  justiciarLevel?: number;
  nonlethalStrikeDice?: number;
  streetSavvyBonus?: number;
  justiciarFeatures?: JusticiarFeatureStatus[];
  calculatedHp: number;
  canonicalHp?: number;
  hpDivergence?: number;
  legacyImport?: LegacyImportAudit;
  invokingProgression?: ActiveInvokingProgression;
  binderProgression?: ActiveBinderProgression;
  warlockFeatures?: ClassFeatureStatus[];
  binderFeatures?: ClassFeatureStatus[];
  hellfireFeatures?: ClassFeatureStatus[];
  greenStarAdeptFeatures?: ClassFeatureStatus[];
  damageReductions?: DamageReductionEntry[];
  fireResistance?: number;
  hasNoConScore?: boolean;
  warlockInvocationAsf?: number;
  freedomOfMovement?: boolean;
  eldritchBlastSummary?: {
    normalDice: number;
    hellfireDice: number;
    rangeFeet: number;
    rangedTouchBonus: number;
    glaiveReachFeet?: number;
    glaiveTouchBonus?: number;
    iterativeBonuses: number[];
  };
  druidWildShapePerDay?: number;
  druidWildShapeMaxHours?: number;
  warshaperLevel?: number;
  warshaperFeatures?: PrestigeFeatureStatus[];
  contemplativeLevel?: number;
  contemplativeFeatures?: ClassFeatureStatus[];
  spellResistance?: number;
  divineWholenessMax?: number;
  creatureType?: string;
  diseaseImmune?: boolean;
  poisonImmune?: boolean;
  slipperyMind?: boolean;
  eternalBody?: boolean;
}

function addScores(base: AbilityScores, mods: Partial<AbilityScores>): AbilityScores {
  return {
    str: base.str + (mods.str ?? 0),
    dex: base.dex + (mods.dex ?? 0),
    con: base.con + (mods.con ?? 0),
    int: base.int + (mods.int ?? 0),
    wis: base.wis + (mods.wis ?? 0),
    cha: base.cha + (mods.cha ?? 0),
  };
}

function totalOf(parts: RollModifier[]): number {
  return parts.reduce((sum, part) => sum + part.value, 0);
}

export function skillFeatBonus(build: CharacterBuild, skillId: string): number {
  let bonus = 0;
  for (const id of build.feats) {
    const feat = FEATS.find((item) => item.id === id);
    if (!feat?.skillBonus) continue;
    if ("skillFocus" in feat.skillBonus) {
      if (build.skillFocusId === skillId) bonus += feat.skillBonus.amount;
      continue;
    }
    if (feat.skillBonus.skills.includes(skillId)) bonus += feat.skillBonus.amount;
  }
  return bonus;
}

function domainSkillBonusParts(build: CharacterBuild, skillId: string): RollModifier[] {
  const parts: RollModifier[] = [];
  for (const domId of effectiveDomains(build)) {
    const def = getClericDomain(domId);
    const amount = def?.skillBonuses?.[skillId];
    if (amount) {
      parts.push({ label: def.name, value: amount });
    }
  }
  return parts;
}

export function focusedWeaponId(build: CharacterBuild): string | null {
  if (!build.feats.includes("weapon-focus")) return null;
  if (build.weaponFocusId) return build.weaponFocusId;
  return getCatalogItem(build.weaponId)?.baseId ?? build.weaponId;
}

function weaponMatchesFocus(build: CharacterBuild, weaponId: string): boolean {
  const focus = focusedWeaponId(build) ?? (build.feats.includes("improved-critical") ? getCatalogItem(build.weaponId)?.baseId ?? build.weaponId : null);
  if (!focus) return false;
  const base = getCatalogItem(weaponId)?.baseId ?? weaponId;
  return focus === weaponId || focus === base;
}

function warDomainFocusMatches(build: CharacterBuild, weaponId: string): boolean {
  if (maxSelectableDomains(build) <= 0) return false;
  if (!effectiveDomains(build).includes("domain:war")) return false;
  const deity = getDeity(build.deityId);
  if (!deity) return false;
  const base = getCatalogItem(weaponId)?.baseId ?? weaponId;
  return deity.favoredWeaponId === weaponId || deity.favoredWeaponId === base;
}

export function weaponFeatAttackBonus(build: CharacterBuild, weaponId: string): number {
  const featFocus = weaponMatchesFocus(build, weaponId) && build.feats.includes("weapon-focus");
  const warFocus = warDomainFocusMatches(build, weaponId);
  if (!featFocus && !warFocus) return 0;
  return 1 + (featFocus && build.feats.includes("greater-weapon-focus") ? 1 : 0);
}

export function weaponFeatDamageBonus(build: CharacterBuild, weaponId: string): number {
  if (!weaponMatchesFocus(build, weaponId) || !build.feats.includes("weapon-specialization")) return 0;
  return 2 + (build.feats.includes("greater-weapon-specialization") ? 2 : 0);
}

export function weaponCritRange(build: CharacterBuild, weaponId: string, critRange: number): number {
  if (!build.feats.includes("improved-critical") || !weaponMatchesFocus(build, weaponId)) return critRange;
  return 2 * critRange - 21;
}

export function summarizeBuild(build: CharacterBuild): BuildSummary {
  const race = getRace(build.raceId);
  const cls = getClass(build.classId);
  const loadout = resolveLoadout(build);
  const baseAndGearScores = addScores(abilityScoresFor(build), loadout.abilities);
  const unarmoredNoShield = loadout.armor.id === "none" && loadout.shield.id === "none";
  const prestigePassives = prestigePassiveBonuses(build, baseAndGearScores, unarmoredNoShield);
  const scores = addScores(baseAndGearScores, prestigePassives.abilityMods);
  const bab = multiclassBab(build);
  const dodge = build.feats.includes("dodge") ? 1 : 0;
  const dexMod = abilityModifier(scores.dex);
  const monkLevel = classLevelOf(build, "monk");
  const monkUnarmored = monkLevel > 0 && unarmoredNoShield;
  const monkAcBonus = monkUnarmored
    ? Math.max(0, abilityModifier(scores.wis)) + Math.floor(monkLevel / 5)
    : 0;
  const naturalTotal = loadout.natural + prestigePassives.naturalArmor;
  const acParts: RollModifier[] = [
    { label: "base", value: 10 },
    { label: "armadura", value: loadout.armorBonus },
    { label: "escudo", value: loadout.shieldBonus },
    {
      label: "Destreza",
      value:
        loadout.effectiveMaxDex === null
          ? dexMod
          : Math.min(dexMod, loadout.effectiveMaxDex),
    },
    { label: "tamanho", value: SIZE_ATTACK_MOD[race.size] },
    { label: "natural", value: naturalTotal },
    { label: "deflexão", value: loadout.deflection },
    { label: "esquiva", value: dodge },
    ...(monkAcBonus > 0 ? [{ label: "Monge (Sab/Nv)", value: monkAcBonus }] : []),
    ...(prestigePassives.acBonus > 0
      ? [{ label: prestigePassives.acBonusLabel ?? "Prestígio", value: prestigePassives.acBonus }]
      : []),
  ];
  const touchAc = totalOf(acParts.filter((part) => !["armadura", "escudo", "natural"].includes(part.label)));
  const hasUncannyDodge =
    classLevelOf(build, "barbarian") >= 2 ||
    classLevelOf(build, "rogue") >= 4 ||
    prestigePassives.uncannyDodge;
  const flatFootedAc = hasUncannyDodge
    ? totalOf(acParts)
    : totalOf(
        acParts.map((part) => {
          if (part.label === "Destreza") {
            return { ...part, value: Math.min(0, part.value) };
          }
          if (part.label === "esquiva") {
            return { ...part, value: 0 };
          }
          return part;
        }),
      );
  const effectiveConModForHp = prestigePassives.isConstruct ? 0 : abilityModifier(scores.con);
  const canonicalHp =
    multiclassHitPoints(
      build,
      effectiveConModForHp,
      build.feats.filter((id) => id === "toughness").length,
    ) + prestigePassives.constructBonusHp;
  const resolvedHp = effectiveMaxHpWithLegacy(build, canonicalHp);
  const hp = resolvedHp.hp;
  const racialSave = race.id === "halfling" ? 1 : 0;
  const paladinLevel = classLevelOf(build, "paladin");
  const divineGrace =
    paladinLevel >= 2 ? Math.max(0, abilityModifier(scores.cha)) : 0;
  const baseSaves = multiclassBaseSaves(build);
  const saveParts = {
    fort: [
      { label: "base", value: baseSaves.fort },
      { label: "Constituição", value: effectiveConModForHp },
      { label: "raça", value: racialSave },
      { label: "resistência", value: loadout.resistance },
      { label: "talento", value: build.feats.includes("great-fortitude") ? 2 : 0 },
      ...(divineGrace > 0 ? [{ label: "Graça Divina", value: divineGrace }] : []),
      ...(prestigePassives.saveBonus > 0
        ? [{ label: prestigePassives.saveBonusLabel ?? "Prestígio", value: prestigePassives.saveBonus }]
        : []),
    ],
    ref: [
      { label: "base", value: baseSaves.ref },
      { label: "Destreza", value: dexMod },
      { label: "raça", value: racialSave },
      { label: "resistência", value: loadout.resistance },
      { label: "talento", value: build.feats.includes("lightning-reflexes") ? 2 : 0 },
      ...(divineGrace > 0 ? [{ label: "Graça Divina", value: divineGrace }] : []),
      ...(prestigePassives.saveBonus > 0
        ? [{ label: prestigePassives.saveBonusLabel ?? "Prestígio", value: prestigePassives.saveBonus }]
        : []),
    ],
    will: [
      { label: "base", value: baseSaves.will },
      { label: "Sabedoria", value: abilityModifier(scores.wis) },
      { label: "raça", value: racialSave },
      { label: "resistência", value: loadout.resistance },
      { label: "talento", value: build.feats.includes("iron-will") ? 2 : 0 },
      ...(divineGrace > 0 ? [{ label: "Graça Divina", value: divineGrace }] : []),
      ...(prestigePassives.saveBonus > 0
        ? [{ label: prestigePassives.saveBonusLabel ?? "Prestígio", value: prestigePassives.saveBonus }]
        : []),
      ...(prestigePassives.willSaveBonus > 0
        ? [
            {
              label: prestigePassives.willSaveBonusLabel ?? "Prestígio",
              value: prestigePassives.willSaveBonus,
            },
          ]
        : []),
    ],
  };
  const initiativeParts: RollModifier[] = [
    { label: "Destreza", value: dexMod },
    { label: "talento", value: build.feats.includes("improved-initiative") ? 4 : 0 },
  ];
  const ranged = loadout.weapon.kind === "ranged";
  const strMod = abilityModifier(scores.str);
  const finesse =
    !ranged &&
    build.feats.includes("weapon-finesse") &&
    Boolean(loadout.weapon.finesse) &&
    dexMod > strMod;
  const abilityMod = ranged || finesse ? dexMod : strMod;
  const focus = weaponFeatAttackBonus(build, loadout.weapon.id);
  const specialization = weaponFeatDamageBonus(build, loadout.weapon.id);
  const attackParts: RollModifier[] = [
    { label: "BBA", value: bab },
    { label: ranged || finesse ? "Destreza" : "Força", value: abilityMod },
    { label: "tamanho", value: SIZE_ATTACK_MOD[race.size] },
    { label: "foco", value: focus },
    { label: "aprimoramento", value: loadout.weaponAttack },
  ];
  const damageParts: RollModifier[] = [
    { label: ranged ? "Destreza" : "Força", value: ranged ? 0 : abilityModifier(scores.str) },
    { label: "especialização", value: specialization },
    { label: "aprimoramento", value: loadout.weaponDamage },
  ];
  const allClassSkills = multiclassClassSkills(build);
  const skills: SkillLine[] = SKILLS.map((skill) => {
    const ranks = build.skillRanks[skill.id] ?? 0;
    const racial = race.skillMods[skill.id] ?? 0;
    const item = loadout.skills[skill.id] ?? 0;
    const penalty = loadout.armorCheck * skill.armorCheck;
    const talent = skillFeatBonus(build, skill.id);
    const domainParts = domainSkillBonusParts(build, skill.id);
    const parts = [
      { label: "graduação", value: ranks },
      ...(skill.noAbilityMod
        ? []
        : [{ label: ABILITY_LABEL[skill.ability], value: abilityModifier(scores[skill.ability]) }]),
      { label: "raça", value: racial },
      { label: "item", value: item },
      { label: "talento", value: talent },
      ...domainParts,
      { label: "armadura", value: penalty },
    ];
    return {
      id: skill.id,
      name: skill.name,
      ability: skill.ability,
      ranks,
      classSkill: allClassSkills.has(skill.id),
      total: totalOf(parts),
      parts,
    };
  });
  const legacyKnowledgeRanks = build.skillRanks.knowledge ?? 0;
  if (legacyKnowledgeRanks > 0) {
    const parts: RollModifier[] = [
      { label: "graduação", value: legacyKnowledgeRanks },
      { label: ABILITY_LABEL.int, value: abilityModifier(scores.int) },
      { label: "raça", value: race.skillMods.knowledge ?? 0 },
      { label: "item", value: loadout.skills.knowledge ?? 0 },
      { label: "talento", value: skillFeatBonus(build, "knowledge") },
      { label: "armadura", value: 0 },
    ];
    skills.push({
      id: "knowledge",
      name: "Conhecimento (legado)",
      ability: "int",
      ranks: legacyKnowledgeRanks,
      classSkill: KNOWLEDGE_SKILL_IDS.some((id) => allClassSkills.has(id)),
      total: totalOf(parts),
      parts,
    });
  }
  const extraTurningCount = build.feats.filter((id) => id === "extra-turning").length;
  // Libris Mortis p. 78: possession of the rod, not a body slot, grants four attempts.
  // Count at most one pending a campaign-specific adjudication of multiple copies.
  const ownsNightstick = (build.bag ?? []).includes("nightstick") ||
    (build.slotlessGear ?? []).includes("nightstick") ||
    (build.inventoryInstances ?? []).some((item) => item.itemId === "nightstick" && item.quantity > 0);
  const nightstickUses = ownsNightstick ? (getCatalogItem("nightstick")?.special?.turnUndeadExtraUses ?? 0) : 0;
  const turnUndeadParts: RollModifier[] | undefined = hasTurnUndead(build)
    ? [
        { label: "base", value: 3 },
        { label: "Carisma", value: abilityModifier(scores.cha) },
        ...(extraTurningCount > 0
          ? [{ label: "Expulsão Adicional", value: extraTurningCount * 4 }]
          : []),
        ...(nightstickUses > 0 ? [{ label: "Nightstick", value: nightstickUses }] : []),
      ]
    : undefined;
  const turnUndeadPerDay = turnUndeadParts ? Math.max(0, totalOf(turnUndeadParts)) : undefined;
  const radiantServantLevel = classLevelOf(build, "radiant-servant-of-pelor");
  const hasSunDomain = effectiveDomains(build).includes("domain:sun");
  const greaterTurningParts: RollModifier[] | undefined =
    hasSunDomain && radiantServantLevel >= 1
      ? [
          { label: "base", value: 3 },
          { label: "Carisma", value: abilityModifier(scores.cha) },
        ]
      : hasSunDomain && hasTurnUndead(build)
        ? [{ label: "Domínio do Sol", value: 1 }]
        : undefined;
  const greaterTurningPerDay = greaterTurningParts
    ? Math.max(0, totalOf(greaterTurningParts))
    : undefined;
  const justiciarLevel = classLevelOf(build, "justiciar");
  const nonlethalStrikeDice = justiciarNonlethalStrikeDice(justiciarLevel);
  const streetSavvyBonus = justiciarStreetSavvyBonus(justiciarLevel);
  const justiciarFeatures = justiciarUnlockedFeatures(justiciarLevel);
  const invokingProgression = effectiveInvokingProgression(build) ?? undefined;
  const binderProgression = effectiveBinderProgression(build) ?? undefined;
  const warlockFeatures = invokingProgression
    ? warlockUnlockedFeatures(
        invokingProgression.realWarlockLevel,
        invokingProgression.effectiveInvokingLevel,
        invokingProgression.invocationCasterLevel,
      )
    : undefined;
  const binderFeatures = binderProgression
    ? binderUnlockedFeatures(binderProgression.effectiveBinderLevel)
    : undefined;
  const hellfireLevel = classLevelOf(build, "hellfire-warlock");
  const hellfireFeatures =
    hellfireLevel > 0
      ? hellfireWarlockUnlockedFeatures(hellfireLevel, scores.cha, totalCharacterLevel(build))
      : undefined;
  const gsaLevel = classLevelOf(build, "green-star-adept");
  const greenStarAdeptFeatures =
    gsaLevel > 0 ? greenStarAdeptUnlockedFeatures(gsaLevel) : undefined;
  const hasGlaive = Boolean(build.warlockInvocations?.includes("eldritch-glaive"));
  const glaiveReachFeet = race.size === "large" ? 15 : 10;
  const glaiveMod =
    build.feats.includes("weapon-finesse") && dexMod > strMod ? dexMod : strMod;
  const iterativeBonuses = iterativePenalties(bab).map((pen) => bab + pen);
  const eldritchBlastSummary = invokingProgression
    ? {
        normalDice: invokingProgression.blastDice,
        hellfireDice: invokingProgression.totalHellfireBlastDice,
        rangeFeet: build.warlockInvocations?.includes("eldritch-spear") ? 250 : 60,
        rangedTouchBonus: bab + dexMod + SIZE_ATTACK_MOD[race.size],
        ...(hasGlaive
          ? {
              glaiveReachFeet,
              glaiveTouchBonus: bab + glaiveMod + SIZE_ATTACK_MOD[race.size],
            }
          : {}),
        iterativeBonuses,
      }
    : undefined;
  const druidLevel = classLevelOf(build, "druid");
  const wildShape = druidWildShapeLimits(druidLevel);
  const warshaperLevel = classLevelOf(build, "warshaper");
  const warshaperFeatures = warshaperUnlockedFeatures(warshaperLevel, build);
  const contemplativeLevel = classLevelOf(build, "contemplative");
  const contemplativeFeatures =
    contemplativeLevel > 0 ? contemplativeUnlockedFeatures(contemplativeLevel) : undefined;
  return {
    race,
    cls,
    scores,
    weapon: loadout.weapon,
    armor: loadout.armor,
    shield: loadout.shield,
    weaponLabel: loadout.weaponLabel,
    armorLabel: loadout.armorLabel,
    shieldLabel: loadout.shieldLabel,
    bab,
    hp,
    calculatedHp: canonicalHp,
    ...(resolvedHp.isHistorical
      ? {
          canonicalHp: resolvedHp.canonicalHp,
          hpDivergence: resolvedHp.hpDivergence,
        }
      : {}),
    ...(build.legacyImport ? { legacyImport: build.legacyImport } : {}),
    ac: totalOf(acParts),
    touchAc,
    flatFootedAc,
    acParts,
    saves: {
      fort: totalOf(saveParts.fort),
      ref: totalOf(saveParts.ref),
      will: totalOf(saveParts.will),
    },
    saveParts,
    initiative: totalOf(initiativeParts),
    initiativeParts,
    speed:
      armoredSpeed(
        race.speed +
          (classLevelOf(build, "barbarian") > 0 && loadout.armor.kind !== "heavy" ? 10 : 0) +
          (monkUnarmored ? Math.floor(monkLevel / 3) * 10 : 0),
        loadout.armor.kind,
        race.id,
      ) + loadout.speedBonus,
    attack: totalOf(attackParts),
    attackParts,
    damage: totalOf(damageParts),
    damageParts,
    skills,
    dodge,
    armorBonus: loadout.armorBonus,
    shieldBonus: loadout.shieldBonus,
    naturalArmor: naturalTotal,
    baseNaturalArmor: prestigePassives.naturalArmor,
    naturalArmorEnhancement: loadout.natural,
    deflection: loadout.deflection,
    weaponAttack: loadout.weaponAttack,
    weaponDamage: loadout.weaponDamage,
    ...(turnUndeadPerDay !== undefined ? { turnUndeadPerDay, turnUndeadParts } : {}),
    ...(greaterTurningPerDay !== undefined ? { greaterTurningPerDay, greaterTurningParts } : {}),
    ...(justiciarLevel > 0
      ? { justiciarLevel, nonlethalStrikeDice, streetSavvyBonus, justiciarFeatures }
      : {}),
    ...(invokingProgression ? { invokingProgression, warlockFeatures, eldritchBlastSummary } : {}),
    ...(binderProgression ? { binderProgression, binderFeatures } : {}),
    ...(hellfireFeatures ? { hellfireFeatures } : {}),
    ...(greenStarAdeptFeatures ? { greenStarAdeptFeatures } : {}),
    ...(prestigePassives.damageReductions.length > 0
      ? { damageReductions: prestigePassives.damageReductions }
      : {}),
    ...(prestigePassives.fireResistanceBonus > 0
      ? { fireResistance: prestigePassives.fireResistanceBonus }
      : {}),
    ...(prestigePassives.isConstruct ? { hasNoConScore: true } : {}),
    ...(invokingProgression ? { warlockInvocationAsf: loadout.warlockInvocationAsf } : {}),
    ...(loadout.freedomOfMovement ? { freedomOfMovement: true } : {}),
    ...(wildShape
      ? {
          druidWildShapePerDay: wildShape.usesPerDay,
          druidWildShapeMaxHours: wildShape.maxHoursPerUse,
        }
      : {}),
    ...(warshaperLevel > 0 ? { warshaperLevel, warshaperFeatures } : {}),
    ...(contemplativeLevel > 0 ? { contemplativeLevel, contemplativeFeatures } : {}),
    ...(prestigePassives.spellResistance > 0
      ? { spellResistance: prestigePassives.spellResistance }
      : {}),
    ...(prestigePassives.divineWholenessMax > 0
      ? { divineWholenessMax: prestigePassives.divineWholenessMax }
      : {}),
    ...(prestigePassives.creatureTypeOverride
      ? { creatureType: prestigePassives.creatureTypeOverride }
      : {}),
    ...(prestigePassives.diseaseImmune ? { diseaseImmune: true } : {}),
    ...(prestigePassives.poisonImmune ? { poisonImmune: true } : {}),
    ...(prestigePassives.slipperyMind ? { slipperyMind: true } : {}),
    ...(prestigePassives.eternalBody ? { eternalBody: true } : {}),
  };
}

const USABLE_GOODS = new Set([
  "potion-cure-light",
  "potion-cure-moderate",
  "potion-cure-serious",
  "alchemists-fire",
  "holy-water",
]);

function lockedFocusBuild(build: CharacterBuild): CharacterBuild {
  if (!build.feats.includes("weapon-focus") || build.weaponFocusId) return build;
  return { ...build, weaponFocusId: focusedWeaponId(build) ?? build.weaponId };
}

function weaponSpecialAbilitiesForItem(
  build: CharacterBuild,
  itemId: string,
): {
  keen: boolean;
  extraDamage?: AttackProfile["extraDamage"];
  elementalCommandWord?: boolean;
  magicalFromInstance: boolean;
} {
  const inst = exactPrimaryWeaponInstance(build, itemId) ?? build.inventoryInstances?.find(
    (entry) => entry.itemId === itemId || entry.instanceId === itemId,
  );
  const abilities = inst?.composition?.specialAbilityIds ?? [];
  const keen = abilities.includes("ability-weap-keen");
  let extraDamage: AttackProfile["extraDamage"];
  let elementalCommandWord = false;
  if (abilities.includes("ability-weap-flaming") || abilities.includes("ability-weap-flaming-burst")) {
    extraDamage = { dice: "1d6", type: "fire", label: "fogo (Flamejante)" };
    elementalCommandWord = true;
  } else if (abilities.includes("ability-weap-frost") || abilities.includes("ability-weap-icy-burst")) {
    extraDamage = { dice: "1d6", type: "cold", label: "frio (Congelante)" };
    elementalCommandWord = true;
  } else if (abilities.includes("ability-weap-shock") || abilities.includes("ability-weap-shocking-burst")) {
    extraDamage = { dice: "1d6", type: "electricity", label: "eletricidade (Elétrica)" };
    elementalCommandWord = true;
  }
  return {
    keen,
    extraDamage,
    elementalCommandWord,
    magicalFromInstance: Boolean(inst?.resolved?.magical || (inst?.composition?.enhancement ?? 0) > 0),
  };
}

const WOODEN_MELEE_WEAPON_IDS = new Set([
  "club",
  "greatclub",
  "quarterstaff",
  "nunchaku",
]);

function isWoodenMeleeWeapon(build: CharacterBuild, itemId: string, baseWeaponId: string): boolean {
  if (WOODEN_MELEE_WEAPON_IDS.has(baseWeaponId)) return true;
  if (itemId.includes("--mat-darkwood")) return true;
  const inst = build.inventoryInstances?.find(
    (entry) => entry.instanceId === itemId || entry.itemId === itemId,
  );
  if (inst?.composition?.materialId === "darkwood") return true;
  return false;
}

function attackFromItem(build: CharacterBuild, itemId: string): {
  itemId: string;
  attack: AttackProfile;
  twoHanded: boolean;
} {
  const focused = lockedFocusBuild(build);
  const summary = summarizeBuild({ ...focused, weaponId: itemId, shieldId: null });
  const { race, weapon } = summary;
  const damage = race.size === "small" ? weapon.damageSmall : weapon.damageMedium;
  const special = weaponSpecialAbilitiesForItem(focused, itemId);
  const equipmentWeaponV9 = buildWeaponV9Certificate(focused,itemId,weapon.kind);
  const equipmentWeaponV7 = buildWeaponV7Certificate(focused,itemId,weapon.kind);
  const equipmentWeaponV2 = buildWeaponV2Certificate(focused, itemId, weapon.kind);
  const equipmentWeaponV8 = buildWeaponV8Certificate(focused, itemId, weapon.kind, weapon.damageType);
  const equipmentWeaponV12 = buildThrowCertificate(focused,itemId,weapon.kind);
  const equipmentWeaponV10 = buildWeaponV10Certificate(focused,itemId,weapon.kind);
  const equipmentWeaponV11 = buildWeaponV11Certificate(focused,itemId,weapon.kind);
  const physicalInstance = exactPrimaryWeaponInstance(focused, itemId);
  const improvedCrit =
    focused.feats.includes("improved-critical") && weaponMatchesFocus(focused, weapon.id);
  // SRD 3.5: Afiada (Keen) e Sucesso Decisivo Aprimorado NÃO acumulam.
  const critRange =
    special.keen
      ? 2 * weapon.critRange - 21
      : weaponCritRange(focused, weapon.id, weapon.critRange);
  return {
    itemId,
    twoHanded: weapon.twoHanded,
    attack: {
      id: itemId,
      name: summary.weaponLabel,
      kind: weapon.kind,
      damage,
      damageType: weapon.damageType,
      critRange,
      critMultiplier: weapon.critMultiplier,
      rangeIncrement: weapon.rangeIncrement,
      reachFeet: race.size === "large" ? 10 : 5,
      attackBonus: summary.weaponAttack + weaponFeatAttackBonus(focused, weapon.id),
      damageBonus: summary.weaponDamage + weaponFeatDamageBonus(focused, weapon.id),
      finesse: weapon.finesse,
      light: weapon.light,
      twoHanded: weapon.twoHanded,
      crossbow: weapon.crossbow,
      ...(summary.weaponDamage > 0 ? { enhancementBonus: summary.weaponDamage } : {}),
      ...(special.keen || improvedCrit ? { critRangeAlreadyDoubled: true } : {}),
      ...(weapon.kind === "melee"
        ? { woodenWeapon: isWoodenMeleeWeapon(focused, itemId, weapon.id) }
        : {}),
      ...(special.extraDamage ? { extraDamage: special.extraDamage } : {}),
      ...(equipmentWeaponV9 ? {equipmentWeaponV9} : {}),
      ...(equipmentWeaponV7 ? {equipmentWeaponV7} : {}),
      ...(equipmentWeaponV2 ? {equipmentWeaponV2} : {}),
      ...(equipmentWeaponV8 ? {equipmentWeaponV8} : {}),
      ...(equipmentWeaponV12 ? {equipmentWeaponV12} : {}),
      ...(equipmentWeaponV10 ? {equipmentWeaponV10} : {}),
      ...(equipmentWeaponV11 ? {equipmentWeaponV11} : {}),
      ...(manufacturedPrimaryBase(physicalInstance?.composition?.baseId??weapon.id,weapon.kind)?{weaponPhysicalV11Version:PHYSICAL_V11}:{}),
      ...(physicalInstance?.composition && weapon.kind === "melee" ? {equipmentPhysicalInstanceId:physicalInstance.instanceId} : {}),
      ...(physicalInstance && weapon.kind === "melee" && (WOODEN_MELEE_WEAPON_IDS.has(weapon.id)||physicalInstance.composition?.materialId==="darkwood") ? {woodenWeaponInstanceId:physicalInstance.instanceId} : {}),
      ...(special.elementalCommandWord ? { elementalCommandWord: true } : {}),
      magical: Boolean(getCatalogItem(itemId)?.magical || special.magicalFromInstance) || undefined,
    },
  };
}

function parsePreparedKey(
  key: string,
  fallbackProgressionId: string,
): { progressionId: string; circle: number } | null {
  if (key.includes(":")) {
    const [progId, circleRaw] = key.split(":");
    const circle = Number(circleRaw);
    if (!progId || !Number.isInteger(circle) || circle < 0 || circle > 9) return null;
    return { progressionId: progId, circle };
  }
  const circle = Number(key);
  if (!Number.isInteger(circle) || circle < 0 || circle > 9) return null;
  return { progressionId: fallbackProgressionId, circle };
}

export function hasExplicitPreparedGrimoire(build: CharacterBuild): boolean {
  return Boolean(
    build.grimoire &&
      (build.grimoire.preparedSpells !== undefined ||
        build.grimoire.domainPreparedSpells !== undefined),
  );
}

export function hasExplicitSpontaneousGrimoire(build: CharacterBuild): boolean {
  return Boolean(build.grimoire && build.grimoire.knownSpells !== undefined);
}

/**
 * Resolve magias de combate para fichas legadas sem grimório explícito.
 * - Se `build.spells` já contém seleção do jogador, preserva estritamente essa seleção
 *   (usando o contrato canônico P0), sem jamais completar slots vagos com sugestões.
 * - Só usa `defaultSpellsForClass` como fallback quando a ficha legada está realmente
 *   sem configuração (`grimoire` ausente e `build.spells` vazio).
 */
function legacyCombatSpells(build: CharacterBuild): string[] {
  const cls = getClass(build.classId);
  if (!cls.casting || !cls.spellAbility || !hasArenaSpellList(cls.id)) return [];
  const score = abilityScoresFor(build)[cls.spellAbility];
  const rawSpells = Array.isArray(build.spells) ? build.spells : [];
  if (rawSpells.length === 0) {
    return defaultSpellsForClass(cls.id, build.level, score);
  }
  if (cls.casting === "spontaneous") {
    const expected = knownSpellBudget(cls.id, build.level);
    const chosen: string[][] = expected.map(() => []);
    for (const rawId of rawSpells) {
      const id = canonicalizeSpellId(rawId);
      const spell = SPELLS.find((item) => item.id === id);
      if (!spell || !spell.classes.includes(cls.id as SpellList) || spell.level >= chosen.length) continue;
      const bucket = chosen[spell.level]!;
      if (bucket.length >= (expected[spell.level] ?? 0) || bucket.includes(id)) continue;
      bucket.push(id);
    }
    return chosen.flat();
  }
  const slots = spellSlotsFor(cls.id, build.level, score);
  const remaining = [...slots];
  const chosen: string[] = [];
  for (const rawId of rawSpells) {
    const id = canonicalizeSpellId(rawId);
    const spell = SPELLS.find((item) => item.id === id);
    if (!spell || !spell.classes.includes(cls.id as SpellList)) continue;
    for (let slot = spell.level; slot < remaining.length; slot += 1) {
      if ((remaining[slot] ?? 0) > 0) {
        remaining[slot] -= 1;
        chosen.push(id);
        break;
      }
    }
  }
  return chosen;
}

/**
 * Preserva identidade única, progressão conjuradora, círculo e restrição de domínio
 * para todas as preparações de magia do personagem em combate e na mesa.
 */
export function buildPreparedSpellEntries(
  build: CharacterBuild,
  progressions = effectiveCasterProgressions(build),
  scores = summarizeBuild(build).scores,
): CombatPreparedSpellEntry[] {
  const preparedProgressions = progressions.filter((p) => p.casting === "prepared");
  if (preparedProgressions.length === 0) return [];

  const defaultPrepared =
    preparedProgressions.find((p) => p.listId === build.classId) ?? preparedProgressions[0]!;
  const hasClericDomains = effectiveDomains(build).length > 0;
  const progById = new Map(preparedProgressions.map((p) => [p.listId, p]));
  const entries: CombatPreparedSpellEntry[] = [];

  if (hasExplicitPreparedGrimoire(build)) {
    const explicitDomainKeys = new Set<string>();
    for (const [rawKey, rawSpellId] of Object.entries(build.grimoire?.domainPreparedSpells ?? {})) {
      if (!rawSpellId) continue;
      const spellId = canonicalizeSpellId(rawSpellId);
      const parsed = parsePreparedKey(rawKey, defaultPrepared.listId);
      if (!parsed) continue;
      const prog = progById.get(parsed.progressionId);
      if (!prog) continue;
      if (explicitDomainKeys.has(`${parsed.progressionId}:${parsed.circle}`)) continue;
      explicitDomainKeys.add(`${parsed.progressionId}:${parsed.circle}`);
      const engineSpell=SPELLS.find(s=>s.id===spellId);
      const domains=effectiveDomains(build);
      const tag=build.grimoire?.domainPreparedMetamagic?.[rawKey];
      const source=engineSpell ? findDomainSpellCircle(engineSpell,domains) : null;
      const validTag=Boolean(tag && engineSpell && canonicalizeSpellId(tag.spellId)===spellId && prog.caster==="divine" &&
        parsed.progressionId==="cleric" && domains.includes(tag.domainId) &&
        domainSpellCircle(engineSpell,tag.domainId)===tag.nativeCircle &&
        tag.nativeCircle+metamagicSlotAdjustment(tag.featId)===parsed.circle &&
        parsed.circle<=prog.maxUnlockedCircle &&
        (applyAbilityBonusSlots(prog.baseSlotsPerDay,scores[prog.spellAbility])[parsed.circle]??0)>0 &&
        scores[prog.spellAbility]>=10+parsed.circle && !validateDurationMetamagic(build.feats,spellId,tag.featId));
      entries.push({
        entryId: `prep:${parsed.progressionId}:${parsed.circle}:dom:${spellId}`,
        spellId,
        progressionId: parsed.progressionId,
        circle: parsed.circle,
        domainRestricted: true,
        ...(tag ? {preparedMetamagic:tag,nativeDomainCircle:tag.nativeCircle} : source && source.circle<=parsed.circle ? {nativeDomainCircle:source.circle} : {}),
        spent: false,
        executable: isSpellRuntimeExecutable(spellId) && (!tag || validTag),
      });
    }

    for (const [rawKey, spellIds] of Object.entries(build.grimoire?.preparedSpells ?? {})) {
      const parsed = parsePreparedKey(rawKey, defaultPrepared.listId);
      if (!parsed) continue;
      const prog = progById.get(parsed.progressionId);
      if (!prog) continue;
      const normalSlots = applyAbilityBonusSlots(prog.baseSlotsPerDay, scores[prog.spellAbility]);
      const normalCap = normalSlots[parsed.circle] ?? 0;
      const hasExplicitDomainForCircle = explicitDomainKeys.has(
        `${parsed.progressionId}:${parsed.circle}`,
      );

      spellIds.forEach((rawSpellId, idx) => {
        if (!rawSpellId) return;
        const spellId = canonicalizeSpellId(rawSpellId);
        const engineSpell = SPELLS.find((s) => s.id === spellId);
        const notBaseCleric =
          parsed.progressionId === "cleric" &&
          engineSpell !== undefined &&
          engineSpell.levelsByList?.cleric === undefined &&
          !engineSpell.classes.includes("cleric");
        const exceedsNormalCap =
          parsed.progressionId === "cleric" &&
          parsed.circle >= 1 &&
          hasClericDomains &&
          !hasExplicitDomainForCircle &&
          idx >= normalCap;
        const domainRestricted = notBaseCleric || exceedsNormalCap;
        const meta = build.grimoire?.preparedMetamagic?.[rawKey]?.[idx];
        const validMeta = meta && canonicalizeSpellId(meta.spellId) === spellId && !domainRestricted &&
          engineSpell?.levelsByList?.[parsed.progressionId] === meta.nativeCircle &&
          meta.nativeCircle + metamagicSlotAdjustment(meta.featId) === parsed.circle &&
          !validateDurationMetamagic(build.feats, spellId, meta.featId);
        entries.push({
          entryId: `prep:${parsed.progressionId}:${parsed.circle}:${idx}:${spellId}`,
          spellId,
          progressionId: parsed.progressionId,
          circle: parsed.circle,
          domainRestricted,
          spent: false,
          executable: isSpellRuntimeExecutable(spellId) && (!meta || Boolean(validMeta)),
          ...(meta ? {preparedMetamagic: meta} : {}),
        });
      });
    }
    const canApplyAnyspell =
      effectiveDomains(build).includes("domain:spell") &&
      Boolean(build.gmApprovedRituals?.includes(SPELL_DOMAIN_GM_APPROVAL_ID));
    return canApplyAnyspell
      ? applyAnyspellPreparationsToEntries(entries, build.grimoire?.anyspellPreparations)
      : entries;
  }

  // Fallback retrocompatível para fichas legadas sem grimório preparado explícito
  const legacyIds = legacyCombatSpells(build);
  legacyIds.forEach((rawSpellId, idx) => {
    const spellId = canonicalizeSpellId(rawSpellId);
    const def = SPELLS.find((s) => s.id === spellId);
    const circle = def?.levelsByList?.[defaultPrepared.listId] ?? def?.level ?? 0;
    entries.push({
      entryId: `legacy:${defaultPrepared.listId}:${circle}:${idx}:${spellId}`,
      spellId,
      progressionId: defaultPrepared.listId,
      circle,
      domainRestricted: false,
      spent: false,
      executable: isSpellRuntimeExecutable(spellId),
    });
  });
  return entries;
}

export function combatantFromBuild(
  build: CharacterBuild,
  position: Position,
): Combatant {
  const summary = summarizeBuild(build);
  const { race, cls, scores, weapon, armor, bab, hp } = summary;
  const held = attackFromItem(build, build.weaponId);
  const attack = held.attack;
  const sneak = multiclassSneakDice(build);
  const feats = [...build.feats];
  const rangerLevel = classLevelOf(build, "ranger");
  if (rangerLevel >= 2 && !feats.includes("point-blank-shot")) {
    feats.push("point-blank-shot");
  }
  const justiciarLevel = classLevelOf(build, "justiciar");
  if (justiciarLevel >= 2 && !feats.includes("improved-grapple")) {
    feats.push("improved-grapple");
  }
  const progressions = effectiveCasterProgressions(build);
  const primaryProgression =
    progressions.find((p) => p.listId === cls.id) ?? progressions[0] ?? null;
  const spontaneous = primaryProgression
    ? primaryProgression.casting === "spontaneous"
    : cls.casting === "spontaneous";
  const effectiveAbility = primaryProgression?.spellAbility ?? cls.spellAbility ?? "int";
  const abilityScore = scores[effectiveAbility];
  const spellsPerDay = primaryProgression
    ? applyAbilityBonusSlots(primaryProgression.baseSlotsPerDay, abilityScore)
    : spellSlotsFor(cls.id, build.level, abilityScore);
  const preparedEntries = buildPreparedSpellEntries(build, progressions, scores);
  const hasPreparedProgressions = progressions.some((p) => p.casting === "prepared");
  const hasExplicitPrepared = hasExplicitPreparedGrimoire(build);
  const hasExplicitSpontaneous = hasExplicitSpontaneousGrimoire(build);
  const spells: Combatant["spells"] = [];
  // Conectar magias executáveis preparadas/conhecidas do Grimório 0º–9º (contrato P0) ao combate.
  // Quando o conjurador possui grimório explícito (inclusive vazio: `{}` ou `[]`), o saldo de combate
  // deriva ESTRITAMENTE do grimório sem jamais vazar legado ou sugestões de `defaultSpellsForClass`.
  if (spontaneous) {
    if (hasExplicitSpontaneous) {
      const seenKnown = new Set<string>();
      for (const rawId of build.grimoire!.knownSpells!) {
        const id = canonicalizeSpellId(rawId);
        if (isSpellRuntimeExecutable(id) && !seenKnown.has(id)) {
          seenKnown.add(id);
          spells.push({ id, remaining: 1 });
        }
      }
    } else {
      for (const charge of spellCharges(legacyCombatSpells(build), true)) {
        const id = canonicalizeSpellId(charge.id);
        if (isSpellRuntimeExecutable(id) && !spells.some((s) => s.id === id)) {
          spells.push({ id, remaining: 1 });
        }
      }
    }
  } else if (hasPreparedProgressions) {
    const counts = new Map<string, number>();
    for (const entry of preparedEntries) {
      if (entry.executable && !entry.spent) {
        counts.set(entry.spellId, (counts.get(entry.spellId) ?? 0) + 1);
      }
    }
    for (const [id, count] of counts) {
      spells.push({ id, remaining: count });
    }
  }
  const spellSlots = spellsPerDay.map((max, level) => ({
    level,
    remaining: max,
    max,
  }));
  const escapeArtistSkill = summary.skills.find((s) => s.id === "escape-artist");
  const climbSkill = summary.skills.find((s) => s.id === "climb");
  const jumpSkill = summary.skills.find((s) => s.id === "jump");
  const healSkill = summary.skills.find((s) => s.id === "heal");
  const useRopeSkill = summary.skills.find((s) => s.id === "use-rope");
  const restraints = extractRestraintsFromBuild(build);
  const armorCategory =
    !build.armorId || armor.id === "none" || armor.kind === "shield" ? "none" : armor.kind;
  const loadout = resolveLoadout(build);
  const prestigePassives = prestigePassiveBonuses(
    build,
    scores,
    loadout.armor.id === "none" && loadout.shield.id === "none",
  );
  const rogueLevel = classLevelOf(build, "rogue");
  const monkLevel = classLevelOf(build, "monk");
  const barbarianLevel = classLevelOf(build, "barbarian");
  const paladinLevel = classLevelOf(build, "paladin");
  const druidLevel = classLevelOf(build, "druid");
  const warshaperLevel = classLevelOf(build, "warshaper");
  const uncannyState = resolveUncannyDodgeProgression(build);
  const wildShapeUsesMax = druidWildShapeLimits(druidLevel)?.usesPerDay;
  const combatant = makeCombatant({
    id: build.id,
    name: build.name,
    team: "party",
    ownerId: build.ownerId,
    miniId: build.tokenId ?? defaultTokenForClass(build.classId),
    portrait: build.portrait,
    position,
    abilities: scores,
    hp,
    justiciarLevel,
    ...(druidLevel > 0 ? { druidLevel } : {}),
    ...(warshaperLevel > 0 ? { warshaperLevel } : {}),
    ...(wildShapeUsesMax ? { wildShapeUsesMax, wildShapeUsesRemaining: wildShapeUsesMax } : {}),
    ...(Object.keys(loadout.abilities).length > 0
      ? { equipmentAbilityBonuses: loadout.abilities }
      : {}),
    useRope: useRopeSkill?.total,
    restraints,
    creatureType: prestigePassives.creatureTypeOverride ?? "Humanoid",
    construct: prestigePassives.isConstruct,
    bab,
    attacks: [attack],
    size: race.size,
    armorBonus: summary.armorBonus,
    shieldBonus: summary.shieldBonus,
    naturalArmor: summary.baseNaturalArmor,
    ...(summary.naturalArmorEnhancement > 0
      ? { naturalArmorEnhancement: summary.naturalArmorEnhancement }
      : {}),
    maxDex: loadout.effectiveMaxDex,
    speed: summary.speed,
    feats,
    sneakAttackDice: sneak,
    intelligence: scores.int,
    spells,
    spellSlots,
    casterLevel:
      primaryProgression?.casterLevel ??
      summary.invokingProgression?.invocationCasterLevel ??
      casterLevelForClass(cls.id, build.level),
    spellcasting: primaryProgression?.casting ?? cls.casting ?? "none",
    spellAbility: effectiveAbility,
    spellFocusSchool: build.spellFocusSchool,
    spellPenetration: 0,
    concentration:
      (build.skillRanks.concentration ?? 0) +
      (prestigePassives.isConstruct ? 0 : abilityModifier(scores.con)) +
      totalOf(domainSkillBonusParts(build, "concentration")),
    escapeArtist: escapeArtistSkill?.total,
    climb: climbSkill?.total,
    jump: jumpSkill ? jumpSkill.total + ((build.skillRanks.tumble ?? 0) >= 5 ? 2 : 0) : undefined,
    jumpRanks: jumpSkill?.ranks,
    heal: healSkill?.total,
    armorCheckPenalty: loadout.armorCheck,
    tripStabilityBonus: race.id === "dwarf" ? 4 : 0,
    raceId: race.id,
    classId: cls.id,
    armorCategory,
    saveParts: summary.saveParts,
    evasion:
      rogueLevel >= 2 ||
      monkLevel >= 2 ||
      rangerLevel >= 9 ||
      prestigePassives.evasion,
    improvedEvasion:
      rogueLevel >= 10 || monkLevel >= 9 || prestigePassives.improvedEvasion,
  });
  if (preparedEntries.length > 0 || (hasPreparedProgressions && hasExplicitPrepared)) {
    combatant.preparedEntries = preparedEntries;
  }
  if (progressions.length > 0) {
    const casterProgressions: CombatCasterProgressionSnapshot[] = progressions.map((p) => ({
      listId: p.listId,
      labelPt: p.labelPt,
      caster: p.caster,
      casting: p.casting,
      spellAbility: p.spellAbility,
      casterLevel: p.casterLevel,
      effectiveTableLevel: p.effectiveTableLevel,
      maxUnlockedCircle: p.maxUnlockedCircle,
      baseSlotsPerDay: [...p.baseSlotsPerDay],
    }));
    combatant.casterProgressions = casterProgressions;
  }
  combatant.divineMetamagicFeatId = build.divineMetamagicFeatId;
  const clericTurning = classLevelOf(build, "cleric") + classLevelOf(build, "radiant-servant-of-pelor");
  const paladinTurning = Math.max(0, classLevelOf(build, "paladin") - 3);
  const contradictoryPools = classLevelOf(build, "blackguard") >= 3 || (clericTurning > 0 && paladinTurning > 0);
  if (!contradictoryPools && clericTurning + paladinTurning > 0) {
    const level = clericTurning + paladinTurning + (build.feats.includes("improved-turning") ? 1 : 0);
    const deity = getDeity(build.deityId);
    const alignment = build.alignment;
    const mode = alignment?.endsWith("B") || (alignment?.endsWith("N") && deity?.alignment.endsWith("B"))
      ? "turn"
      : alignment?.endsWith("M") || (alignment?.endsWith("N") && deity?.alignment.endsWith("M"))
        ? "rebuke" : paladinTurning > 0 ? "turn" : undefined;
    combatant.turnUndeadLevel = level;
    combatant.turnUndeadMode = mode;
    const hasClericPrepared = Boolean(combatant.casterProgressions?.some(p=>p.listId==="cleric" && p.caster==="divine" && p.casting==="prepared"));
    combatant.clericCureConversionEnabled = mode === "turn" && hasClericPrepared;
    combatant.clericInflictConversionEnabled = mode === "rebuke" && !alignment?.endsWith("B") && hasClericPrepared;
    combatant.turnUndeadGlory = effectiveDomains(build).includes("domain:glory");
    combatant.turnUndeadReligionBonus = (build.skillRanks["knowledge-religion"] ?? 0) >= 5 ? 2 : 0;
    const symbolIds = ["holy-symbol-wooden", "holy-symbol-silver"];
    combatant.turnUndeadHasHolySymbol = [
      ...(build.bag ?? []), ...(build.slotlessGear ?? []),
      ...(build.inventoryInstances ?? []).filter(item => item.quantity > 0).map(item => item.itemId),
    ].some(id => symbolIds.includes(id));
  }
  if (summary.turnUndeadPerDay !== undefined) {
    combatant.turnUndeadMax = summary.turnUndeadPerDay;
    combatant.turnUndeadRemaining = summary.turnUndeadPerDay;
    combatant.turnUndeadSpent = 0;
    if (combatant.turnUndeadMode === "turn" && summary.greaterTurningPerDay !== undefined &&
        effectiveDomains(build).includes("domain:sun")) {
      combatant.greaterTurningMax = summary.greaterTurningPerDay;
      combatant.greaterTurningRemaining = summary.greaterTurningPerDay;
      combatant.greaterTurningSpent = 0;
    }
  }
  combatant.alignment = build.alignment;
  if(attack.equipmentWeaponV2||attack.equipmentWeaponV9)combatant.weaponPropertyRuntimeVersion = WEAPON_PROPERTY_RUNTIME_VERSION;
  if (build.deityId) combatant.deityId = build.deityId;
  combatant.saves = { ...summary.saves };
  combatant.dodge = summary.dodge;
  combatant.deflection = summary.deflection;
  combatant.wornArmorBonus = summary.armorBonus;
  combatant.wornDeflection = summary.deflection;
  combatant.weaponItemId = build.weaponId;
  combatant.weaponTwoHanded = weapon.twoHanded;
  combatant.shieldItemId = build.shieldId;
  combatant.wornArmorEnhancement = loadout.armorEnhancement;
  combatant.wornShieldBonus = summary.shieldBonus;
  combatant.wornShieldEnhancement = loadout.shieldEnhancement;
  combatant.spellShieldBonus = 0;
  const spareWeapons: NonNullable<Combatant["spareWeapons"]> = [];
  if (build.secondaryWeaponId) {
    spareWeapons.push({ ...attackFromItem(build, build.secondaryWeaponId), ready: true });
  }
  for (const id of build.bag ?? []) {
    if (getCatalogItem(id)?.slot !== "weapon") continue;
    if (id === build.secondaryWeaponId) continue;
    spareWeapons.push({ ...attackFromItem(build, id), ready: false });
  }
  combatant.spareWeapons = spareWeapons;
  combatant.consumables = (build.bag ?? []).filter((id) => USABLE_GOODS.has(id));
  combatant.consumableInstances = (build.inventoryInstances ?? [])
    .map(resolveCombatConsumableFromInstance)
    .filter((entry): entry is NonNullable<typeof entry> => Boolean(entry));
  combatant.usedItems = [];
  combatant.usedItemInstances = [];
  combatant.level = totalCharacterLevel(build);
  combatant.hitDiceCount = combatant.level;
  combatant.rogueLevel = rogueLevel;
  combatant.trapSenseBonus = Math.floor(rogueLevel / 3) + Math.floor(barbarianLevel / 3);
  combatant.favoredEnemy = build.favoredEnemy;
  if (barbarianLevel > 0) combatant.rageRemaining = 1;
  if (uncannyState.uncannyDodge) {
    combatant.uncannyDodge = true;
  }
  if (uncannyState.improvedUncannyDodge) {
    combatant.improvedUncannyDodge = true;
    combatant.improvedUncannyDodgeLevel = uncannyState.improvedUncannyDodgeLevel;
  }
  if (paladinLevel > 0) {
    combatant.smiteRemaining = 1;
    if (paladinLevel >= 2) {
      const grace = Math.max(0, abilityModifier(scores.cha));
      combatant.layOnHands = grace * paladinLevel;
    }
  }
  // Separação rigorosa de RDs múltiplas (ex.: RD 2/ferro frio de Bruxo 8 + RD 1/adamantina de Adepto 1 — nunca somadas)
  if (prestigePassives.damageReductions.length > 0) {
    combatant.damageReductions = prestigePassives.damageReductions.map((entry) => ({ ...entry }));
  }
  if (prestigePassives.fireResistanceBonus > 0) {
    combatant.damageResistances = {
      ...(combatant.damageResistances ?? {}),
      fire: (combatant.damageResistances?.fire ?? 0) + prestigePassives.fireResistanceBonus,
    };
  }
  if (prestigePassives.isConstruct) {
    combatant.hasNoConScore = true;
    combatant.construct = true;
  }
  if (prestigePassives.fortificationPercent > 0) {
    combatant.fortificationPercent = prestigePassives.fortificationPercent;
  }
  if (loadout.freedomOfMovement) combatant.freedomOfMovement = true;
  if (loadout.deathAndNegativeEnergyImmune) combatant.deathAndNegativeEnergyImmune = true;
  if (loadout.blindnessImmune) combatant.blindnessImmune = true;
  if (loadout.fearAuraSuppressRadiusFeet > 0) {
    combatant.fearAuraSuppressRadiusFeet = loadout.fearAuraSuppressRadiusFeet;
  }
  combatant.arcaneSpellFailurePercent = loadout.arcaneSpellFailure;
  combatant.warlockInvocationAsfPercent = loadout.warlockInvocationAsf;

  // Snapshot isolado de Bruxo / Hellfire Warlock / Adepto da Estrela Verde / Pactuante
  if (summary.invokingProgression) {
    const inv = summary.invokingProgression;
    combatant.warlockClassLevel = inv.realWarlockLevel;
    combatant.effectiveInvokingLevel = inv.effectiveInvokingLevel;
    combatant.invocationCasterLevel = inv.invocationCasterLevel;
    combatant.warlockInvocations = [...(build.warlockInvocations ?? [])];
    combatant.eldritchBlastDice = inv.blastDice;
    const resilienceHeal = warlockFiendishResilienceHeal(inv.realWarlockLevel);
    combatant.fiendishResilienceHeal = resilienceHeal;
    combatant.fiendishResilienceRemaining = resilienceHeal > 0 ? 1 : 0;
    combatant.fiendishResilienceRounds = 0;
    if (inv.hellfireWarlockLevel > 0) {
      combatant.hellfireWarlockLevel = inv.hellfireWarlockLevel;
      combatant.hellfireInfusionRemaining = hellfireInfusionUsesPerDay(
        inv.hellfireWarlockLevel,
        scores.cha,
      );
      // Nunca ativar Escudo Infernal reativo sem consentimento explícito do jogador
      combatant.hellfireShieldArmed = false;
      combatant.hellfireGlaiveCostPolicy =
        build.supplementRulings?.hellfireGlaiveCostPolicy ?? "per-activation";
    }
  }
  if (summary.binderProgression) {
    combatant.binderLevel = summary.binderProgression.effectiveBinderLevel;
    combatant.boundVestiges = structuredClone(build.binderState?.activePacts ?? []);
  }
  const gsaLvl = classLevelOf(build, "green-star-adept");
  if (gsaLvl > 0) {
    combatant.greenStarAdeptLevel = gsaLvl;
  }
  const contemplativeLvl = classLevelOf(build, "contemplative");
  if (contemplativeLvl > 0) {
    combatant.contemplativeLevel = contemplativeLvl;
    if (prestigePassives.diseaseImmune) combatant.diseaseImmune = true;
    if (prestigePassives.poisonImmune) combatant.poisonImmune = true;
    if (prestigePassives.slipperyMind) combatant.slipperyMind = true;
    if (prestigePassives.divineWholenessMax > 0) {
      combatant.divineWholenessMax = prestigePassives.divineWholenessMax;
      combatant.divineWholenessRemaining = prestigePassives.divineWholenessMax;
    }
    if (prestigePassives.eternalBody) combatant.eternalBody = true;
    if (prestigePassives.spellResistance > 0) {
      combatant.spellResistance = Math.max(
        combatant.spellResistance ?? 0,
        prestigePassives.spellResistance,
      );
    }
  }
  if (loadout.speedBonus > 0) combatant.equipmentSpeedBonus = loadout.speedBonus;
  combatant.equipmentJumpBonuses = { ...loadout.jumpItemBonuses };
  if (loadout.naturalAttackEnhancement > 0) {
    setCombatantNaturalAttackEnhancement(combatant, loadout.naturalAttackEnhancement);
  }
  setCombatantEquipmentProfile(
    combatant,
    buildCombatantEquipmentProfile(build, loadout, (id) => resolveBuildItem(build, id)),
  );
  // Snapshot autoritativo da Armadura da Forma Dracônica quando vestida no slot `armor` (nunca em companheiros)
  if (!combatant.companionMeta) {
    const equippedArmorInst =
      build.inventoryInstances?.find(
        (inst) => inst.boundSlot === "armor" && (inst.itemId === build.armorId || inst.instanceId === build.armorId),
      ) ??
      build.inventoryInstances?.find(
        (inst) => inst.itemId === build.armorId && (!inst.boundSlot || inst.boundSlot === "armor"),
      );
    if (equippedArmorInst && validateArmorOfDragonshapeInstance(equippedArmorInst).valid) {
      combatant.armorDragonshapeInstance = structuredClone({
        ...equippedArmorInst,
        boundSlot: "armor",
      });
    } else {
      const fallbackColor = parseArmorOfDragonshapeItemId(build.armorId);
      if (fallbackColor) {
        combatant.armorDragonshapeInstance = buildArmorOfDragonshapeInventoryInstance({
          instanceId: `inst:armor:${build.id}:${build.armorId}`,
          color: fallbackColor,
          origin: "legacy-migration",
          boundSlot: "armor",
          support: ARMOR_DRAGONSHAPE_INTEGRATED_SUPPORT,
        });
      }
    }
    const sanitizedDragonCharges = sanitizeDragonshapeChargeLedger(build.armorDragonshapeCharges);
    if (Object.keys(sanitizedDragonCharges).length > 0) {
      combatant.armorDragonshapeCharges = sanitizedDragonCharges;
    }
    if (build.familiarDragonFormIds?.length) {
      combatant.familiarDragonFormIds = [...build.familiarDragonFormIds];
    }
    if (build.familiarDragonColors?.length) {
      combatant.familiarDragonColors = [...build.familiarDragonColors];
    }
  }
  if(monkLevel>=4) combatant.kiStrikeMonkLevel=monkLevel;
  return combatant;
}

const PREFERRED_SPELLS = [
  "ray-of-frost",
  "acid-splash",
  "daze",
  "resistance",
  "touch-of-fatigue",
  "magic-missile",
  "mage-armor",
  "sleep",
  "shield",
  "burning-hands",
  "shocking-grasp",
  "color-spray",
  "scorching-ray",
  "bulls-strength",
  "cure-minor-wounds",
  "cure-light-wounds",
  "bless",
  "shield-of-faith",
  "inflict-light-wounds",
  "cure-moderate-wounds",
  "fireball",
  "cure-serious-wounds",
  "ice-storm",
  "cure-critical-wounds",
  "cone-of-cold",
  "flame-strike",
  "disrupt-undead",
  "light",
  "darkvision",
  "darkness",
  "see-invisibility",
  "daylight",
];

export function spellsKnownFor(classId: string, level: number): number[] {
  const cls = getClass(classId);
  if (cls.casting === "spontaneous") return [...(cls.spellsKnown?.[level] ?? [])];
  return [];
}

export function knownSpellBudget(classId: string, level: number): number[] {
  return spellsKnownFor(classId, level).map((count, spellLevel) => {
    const available = SPELLS.filter(
      (spell) => spell.level === spellLevel && spell.classes.includes(classId as SpellList),
    ).length;
    return Math.min(count, available);
  });
}

export function preparedSpellsFit(spellIds: string[], slots: number[]): boolean {
  const remaining = [...slots];
  const total = remaining.reduce((sum, count) => sum + count, 0);
  if (spellIds.length !== total) return false;
  const parsed = spellIds
    .map((id) => SPELLS.find((spell) => spell.id === id))
    .filter((spell): spell is (typeof SPELLS)[number] => Boolean(spell))
    .sort((a, b) => b.level - a.level);
  if (parsed.length !== spellIds.length) return false;
  for (const spell of parsed) {
    let placed = false;
    for (let slot = spell.level; slot < remaining.length; slot += 1) {
      if ((remaining[slot] ?? 0) > 0) {
        remaining[slot] -= 1;
        placed = true;
        break;
      }
    }
    if (!placed) return false;
  }
  return remaining.every((count) => count === 0);
}

export function assignPreparedSlots(spellIds: string[], slots: number[]): string[][] {
  const buckets = slots.map(() => [] as string[]);
  const remaining = [...slots];
  const parsed = spellIds
    .map((id) => ({ id, spell: SPELLS.find((item) => item.id === id) }))
    .filter((item): item is { id: string; spell: (typeof SPELLS)[number] } => Boolean(item.spell))
    .sort((a, b) => b.spell.level - a.spell.level);
  for (const item of parsed) {
    for (let slot = item.spell.level; slot < remaining.length; slot += 1) {
      if ((remaining[slot] ?? 0) > 0) {
        buckets[slot]!.push(item.id);
        remaining[slot] -= 1;
        break;
      }
    }
  }
  return buckets;
}

export function defaultSpellsForClass(classId: string, level: number, abilityScore = 12): string[] {
  const cls = getClass(classId);
  if (!cls.casting || !hasArenaSpellList(classId)) return [];
  const available = SPELLS.filter((spell) => spell.classes.includes(classId as SpellList)).sort(
    (a, b) => PREFERRED_SPELLS.indexOf(a.id) - PREFERRED_SPELLS.indexOf(b.id),
  );
  if (available.length === 0) return [];
  if (cls.casting === "spontaneous") {
    const counts = knownSpellBudget(classId, level);
    const chosen: string[] = [];
    for (let spellLevel = 0; spellLevel < counts.length; spellLevel += 1) {
      const options = available.filter((spell) => spell.level === spellLevel);
      const count = counts[spellLevel] ?? 0;
      for (let i = 0; i < count && i < options.length; i += 1) chosen.push(options[i]!.id);
    }
    return chosen;
  }
  const slots = spellSlotsFor(classId, level, abilityScore);
  const chosen: string[] = [];
  const remaining = [...slots];
  for (let slot = 0; slot < remaining.length; slot += 1) {
    const exact = available.filter((spell) => spell.level === slot);
    while ((remaining[slot] ?? 0) > 0 && exact.length > 0) {
      chosen.push(exact[chosen.filter((id) => exact.some((spell) => spell.id === id)).length % exact.length]!.id);
      remaining[slot] -= 1;
    }
  }
  for (let slot = remaining.length - 1; slot >= 0; slot -= 1) {
    const lower = available.filter((spell) => spell.level <= slot).sort((a, b) => b.level - a.level);
    while ((remaining[slot] ?? 0) > 0 && lower.length > 0) {
      chosen.push(lower[0]!.id);
      remaining[slot] -= 1;
    }
  }
  return chosen;
}

export function normalizeSpells(build: CharacterBuild): string[] {
  const cls = getClass(build.classId);
  if (!cls.casting || !cls.spellAbility || !hasArenaSpellList(cls.id)) return [];
  const score = abilityScoresFor(build)[cls.spellAbility];
  if (cls.casting === "spontaneous") {
    const expected = knownSpellBudget(cls.id, build.level);
    const chosen: string[][] = expected.map(() => []);
    const take = (rawId: string) => {
      const id = canonicalizeSpellId(rawId);
      const spell = SPELLS.find((item) => item.id === id);
      if (!spell || !spell.classes.includes(cls.id as SpellList) || spell.level >= chosen.length) return;
      const bucket = chosen[spell.level]!;
      if (bucket.length >= (expected[spell.level] ?? 0) || bucket.includes(id)) return;
      bucket.push(id);
    };
    for (const id of build.spells) take(id);
    for (const id of defaultSpellsForClass(cls.id, build.level, score)) take(id);
    return chosen.flat();
  }
  const slots = spellSlotsFor(cls.id, build.level, score);
  const remaining = [...slots];
  const chosen: string[] = [];
  const take = (rawId: string) => {
    const id = canonicalizeSpellId(rawId);
    const spell = SPELLS.find((item) => item.id === id);
    if (!spell || !spell.classes.includes(cls.id as SpellList)) return;
    for (let slot = spell.level; slot < remaining.length; slot += 1) {
      if ((remaining[slot] ?? 0) > 0) {
        remaining[slot] -= 1;
        chosen.push(id);
        return;
      }
    }
  };
  for (const id of build.spells) take(id);
  for (const id of defaultSpellsForClass(cls.id, build.level, score)) take(id);
  return chosen;
}
