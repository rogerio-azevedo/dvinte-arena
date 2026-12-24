"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { CharacterShop } from "./CharacterShop";
import { AbilityStep } from "./character-creator/AbilityStep";
import { AppearanceStep } from "./character-creator/AppearanceStep";
import { ArchetypeDrawer } from "./character-creator/ArchetypeDrawer";
import { FaithAlignmentStep } from "./character-creator/FaithAlignmentStep";
import { FeatsSkillsStep } from "./character-creator/FeatsSkillsStep";
import { HeroStage } from "./character-creator/HeroStage";
import { OriginClassStep } from "./character-creator/OriginClassStep";
import { ReviewStep, type StepIssue } from "./character-creator/ReviewStep";
import { SpellsStep } from "./character-creator/SpellsStep";
import {
  CharacterRequestError,
  getCharactersAuthStatus,
  upsertCharacter,
} from "@/lib/client/characters";
import { defaultPortraitFor } from "@/lib/data/portraits";
import {
  CLASSES,
  DEITY_CAUSE_ID,
  FEATS,
  RACES,
  clericDeityAlignmentError,
  clericDeityRaceError,
  clericDomainDeityError,
  domainAlignmentError,
  getDeity,
} from "@/lib/data/srd";
import { allowedAlignmentsForClassAndDeity } from "@/lib/game/alignment";
import {
  hydrateArchetype,
  type HeroArchetype,
} from "@/lib/game/archetypes";
import {
  POINT_BUY_BUDGET,
  abilityScoresFor,
  defaultSpellsForClass,
  isValidPointBuyBudget,
  knownSpellBudget,
  maxSkillRanks,
  preparedSpellsFit,
  skillBudgetFor,
  spellSlotsFor,
  summarizeBuild,
  validateBuild,
} from "@/lib/game/build-character";
import {
  featBlockReason,
  featSlotsFor,
  isStackableFeat,
  metamagicFeatsIn,
} from "@/lib/game/feats";
import { generateCharacter } from "@/lib/game/generate-character";
import { ABILITIES } from "@/lib/game/labels";
import { multiclassClassSkills } from "@/lib/game/multiclass";
import { budgetCp, ownedIds, purchaseFromKit, spentCp } from "@/lib/game/shop";
import { defaultTokenForClass, suggestedTokenForWeapon } from "@/lib/minis/kaykit";
import {
  abilityIncreasesAt,
  pointBuyTotal,
  xpForLevel,
} from "@/lib/rules/character";
import {
  rollPhysicalFromPhb,
  sanitizePhysicalProfile,
  suggestHeroName,
  validatePhysicalProfile,
  validateRolledAbilities,
} from "@/lib/rules/physical";
import { SPELLS } from "@/lib/rules/spells/catalog";
import type {
  Ability,
  AbilityGenerationMethod,
  AbilityScores,
  Alignment,
  CharacterBuild,
  CharacterPhysicalProfile,
  CharacterPortrait,
  PointBuyBudget,
  RolledAbilityPool,
} from "@/lib/rules/types";

function clampScoresToBudget(scores: AbilityScores, budget: number): AbilityScores {
  if (pointBuyTotal(scores) <= budget) return scores;
  const next = { ...scores };
  for (let index = ABILITIES.length - 1; index >= 0 && pointBuyTotal(next) > budget; index -= 1) {
    const id = ABILITIES[index]!.id;
    while (next[id] > 8 && pointBuyTotal(next) > budget) {
      next[id] -= 1;
    }
  }
  return next;
}

const emptyScores: AbilityScores = { str: 8, dex: 8, con: 8, int: 8, wis: 8, cha: 8 };
const emptyLevelBonuses: AbilityScores = { str: 0, dex: 0, con: 0, int: 0, wis: 0, cha: 0 };

function skillSpent(ranks: Record<string, number>): number {
  return Object.values(ranks).reduce((sum, value) => sum + value, 0);
}

function newCharacterId(): string {
  return `pc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function levelBonusTotal(bonuses: AbilityScores): number {
  return Object.values(bonuses).reduce((sum, value) => sum + value, 0);
}

function toLevelScores(bonuses: AbilityScores): CharacterBuild["levelScores"] {
  const entries = (Object.entries(bonuses) as [Ability, number][]).filter(([, value]) => value > 0);
  if (entries.length === 0) return undefined;
  return Object.fromEntries(entries);
}

function clampLevelBonuses(bonuses: AbilityScores, budget: number): AbilityScores {
  if (budget <= 0) return emptyLevelBonuses;
  let excess = levelBonusTotal(bonuses) - budget;
  if (excess <= 0) return bonuses;
  const next = { ...bonuses };
  for (let index = ABILITIES.length - 1; index >= 0 && excess > 0; index -= 1) {
    const id = ABILITIES[index]!.id;
    const cut = Math.min(next[id], excess);
    next[id] -= cut;
    excess -= cut;
  }
  return next;
}

function clampSkills(
  ranks: Record<string, number>,
  classId: string,
  level: number,
  domains: string[] = [],
): Record<string, number> {
  const classSkillSet = multiclassClassSkills({
    classId,
    level,
    domains: classId === "cleric" && domains.length > 0 ? domains : undefined,
  });
  const next: Record<string, number> = {};
  for (const [skillId, value] of Object.entries(ranks)) {
    const max = maxSkillRanks(level, classSkillSet.has(skillId));
    if (value > 0) next[skillId] = Math.min(value, max);
  }
  return next;
}

export interface CharacterWizardProps {
  initialLevel?: number;
  initialPointBuyBudget?: PointBuyBudget;
  lockLevel?: boolean;
  submitLabel?: string;
  contextHint?: string;
  onCancel?: () => void;
  onComplete?: (result: { build: CharacterBuild; savedToAccount: boolean }) => void | Promise<void>;
  allowLocalFallback?: boolean;
}

export function CharacterWizard(props: CharacterWizardProps = {}) {
  if (props.onComplete) {
    return <CharacterWizardInner {...props} onComplete={props.onComplete} />;
  }
  return <CharacterWizardWithRouter {...props} />;
}

function CharacterWizardWithRouter(props: CharacterWizardProps) {
  const router = useRouter();
  return (
    <CharacterWizardInner
      {...props}
      onComplete={() => {
        router.push("/characters");
      }}
    />
  );
}

function CharacterWizardInner({
  initialLevel = 1,
  initialPointBuyBudget = POINT_BUY_BUDGET,
  lockLevel = false,
  submitLabel = "Forjar personagem",
  contextHint,
  onCancel,
  onComplete,
  allowLocalFallback = false,
}: CharacterWizardProps & {
  onComplete: (result: { build: CharacterBuild; savedToAccount: boolean }) => void | Promise<void>;
}) {
  const safeInitialLevel = Math.max(1, Math.min(20, Math.floor(initialLevel)));
  const safeInitialPointBuy: PointBuyBudget = isValidPointBuyBudget(initialPointBuyBudget)
    ? initialPointBuyBudget
    : POINT_BUY_BUDGET;
  const initialGear = purchaseFromKit("fighter", safeInitialLevel);

  const [step, setStep] = useState(0);
  const [activeArchetypeId, setActiveArchetypeId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [raceId, setRaceId] = useState("human");
  const [classId, setClassId] = useState("fighter");
  const [level, setLevel] = useState(safeInitialLevel);
  const [alignment, setAlignment] = useState<Alignment>("NB");
  const [abilityMethod, setAbilityMethod] = useState<AbilityGenerationMethod>("point-buy");
  const [pointBuyBudget, setPointBuyBudget] = useState<PointBuyBudget>(safeInitialPointBuy);
  const [scores, setScores] = useState<AbilityScores>(emptyScores);
  const [rolledPool, setRolledPool] = useState<RolledAbilityPool | null>(null);
  const [levelBonuses, setLevelBonuses] = useState<AbilityScores>(emptyLevelBonuses);
  const [skillRanks, setSkillRanks] = useState<Record<string, number>>({});
  const [feats, setFeats] = useState<string[]>(["toughness"]);
  const [weaponFocusId, setWeaponFocusId] = useState("");
  const [spellFocusSchool, setSpellFocusSchool] = useState("");
  const [skillFocusId, setSkillFocusId] = useState("");
  const [divineMetamagicFeatId, setDivineMetamagicFeatId] = useState("");
  const [weaponId, setWeaponId] = useState(initialGear.weaponId);
  const [armorId, setArmorId] = useState<string | null>(initialGear.armorId);
  const [shieldId, setShieldId] = useState<string | null>(initialGear.shieldId);
  const [bag, setBag] = useState<string[]>(initialGear.bag);
  const [spells, setSpells] = useState<string[]>([]);
  const [spellsTouched, setSpellsTouched] = useState(false);
  const [favoredEnemy, setFavoredEnemy] = useState("humanoid");
  const [deityId, setDeityId] = useState("");
  const [domains, setDomains] = useState<string[]>([]);
  const [tokenId, setTokenId] = useState(defaultTokenForClass("fighter"));
  const [tokenTouched, setTokenTouched] = useState(false);
  const [profile, setProfile] = useState<CharacterPhysicalProfile>({});
  const [portrait, setPortrait] = useState<CharacterPortrait | undefined>(() =>
    defaultPortraitFor({ raceId: "human", classId: "fighter" }),
  );
  const [portraitTouched, setPortraitTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cls = CLASSES.find((item) => item.id === classId)!;
  const steps = useMemo(
    () => [
      "Raça e classe",
      "Fé e tendência",
      "Atributos",
      "Perícias e talentos",
      "Equipamento",
      ...(cls.casting ? ["Magias"] : []),
      "Retrato e físico",
      "Revisão",
    ],
    [cls.casting],
  );
  const currentStep = Math.min(step, steps.length - 1);
  const stepName = steps[currentStep] ?? "Raça e classe";

  const levelPointBudget = abilityIncreasesAt(level);
  const levelBonusSpent = levelBonusTotal(levelBonuses);
  const levelBonusRemaining = levelPointBudget - levelBonusSpent;
  const featSlots = featSlotsFor(raceId, classId, level);
  const levelScores = useMemo(() => toLevelScores(levelBonuses), [levelBonuses]);
  const effectiveDeityId = deityId || undefined;
  const selectedDeity = getDeity(effectiveDeityId);
  const allowedAlignments = allowedAlignmentsForClassAndDeity(classId, effectiveDeityId);
  const allowedAlignmentIds = useMemo(
    () => new Set(allowedAlignments.map((item) => item.id)),
    [allowedAlignments],
  );
  const activeDomains = useMemo(
    () => (classId === "cleric" ? domains : []),
    [classId, domains],
  );
  const warDomainWeapons = useMemo(
    () =>
      classId === "cleric" && activeDomains.includes("domain:war") && selectedDeity
        ? [selectedDeity.favoredWeaponId]
        : [],
    [classId, activeDomains, selectedDeity],
  );
  const classSkillSet = useMemo(
    () =>
      multiclassClassSkills({
        classId,
        level,
        domains: activeDomains.length > 0 ? activeDomains : undefined,
      }),
    [classId, level, activeDomains],
  );
  const effectiveDivineMetamagicId = useMemo(
    () =>
      metamagicFeatsIn(feats).some((feat) => feat.id === divineMetamagicFeatId)
        ? divineMetamagicFeatId
        : "",
    [feats, divineMetamagicFeatId],
  );

  const draftBuild: CharacterBuild = useMemo(
    () => ({
      id: "draft",
      name: name || "Prévia",
      raceId,
      classId,
      level,
      alignment,
      abilityMethod,
      pointBuyBudget: abilityMethod === "point-buy" ? pointBuyBudget : undefined,
      rolledAbilityPool:
        abilityMethod === "rolled-4d6" && rolledPool ? rolledPool : undefined,
      baseScores: scores,
      levelScores,
      skillRanks,
      feats,
      weaponId,
      armorId,
      shieldId,
      bag,
      spells,
      deityId: effectiveDeityId,
      domains: activeDomains.length > 0 ? activeDomains : undefined,
      favoredEnemy: classId === "ranger" ? favoredEnemy : undefined,
      xp: xpForLevel(level),
      tokenId,
      profile: sanitizePhysicalProfile(profile),
      portrait,
      weaponFocusId: feats.includes("weapon-focus") ? weaponFocusId || undefined : undefined,
      spellFocusSchool: feats.includes("spell-focus") ? spellFocusSchool || undefined : undefined,
      skillFocusId: feats.includes("skill-focus") ? skillFocusId || undefined : undefined,
      divineMetamagicFeatId: feats.includes("divine-metamagic")
        ? effectiveDivineMetamagicId || undefined
        : undefined,
    }),
    [
      name,
      raceId,
      classId,
      level,
      alignment,
      abilityMethod,
      pointBuyBudget,
      rolledPool,
      scores,
      levelScores,
      skillRanks,
      feats,
      weaponId,
      armorId,
      shieldId,
      bag,
      spells,
      effectiveDeityId,
      activeDomains,
      favoredEnemy,
      tokenId,
      profile,
      portrait,
      weaponFocusId,
      spellFocusSchool,
      skillFocusId,
      effectiveDivineMetamagicId,
    ],
  );

  const skillScores = useMemo(() => abilityScoresFor(draftBuild), [draftBuild]);
  const skillBudget = skillBudgetFor(raceId, classId, level, skillScores.int);
  const ranksUsed = skillSpent(skillRanks);
  const ranksLeft = skillBudget - ranksUsed;

  const spellScore = skillScores[cls.spellAbility ?? "int"];
  const spellBudget =
    cls.casting === "spontaneous"
      ? knownSpellBudget(classId, level)
      : cls.casting
        ? spellSlotsFor(classId, level, spellScore)
        : [];

  const preview = useMemo(() => {
    try {
      return summarizeBuild(draftBuild);
    } catch {
      return null;
    }
  }, [draftBuild]);

  function fillSpells(
    nextClassId: string,
    nextScores: AbilityScores,
    nextRaceId = raceId,
    nextLevel = level,
    nextLevelBonuses = levelBonuses,
  ) {
    const nextClass = CLASSES.find((item) => item.id === nextClassId);
    const nextRace = RACES.find((item) => item.id === nextRaceId);
    if (!nextClass?.casting || !nextRace) {
      setSpells([]);
      return;
    }
    const score = abilityScoresFor({
      ...draftBuild,
      raceId: nextRaceId,
      classId: nextClassId,
      level: nextLevel,
      baseScores: nextScores,
      levelScores: toLevelScores(nextLevelBonuses),
    })[nextClass.spellAbility ?? "int"];
    setSpells(defaultSpellsForClass(nextClassId, nextLevel, score));
  }

  function filterLegalDomains(
    candidateDomains: string[],
    nextDeityId: string | undefined,
    nextAlignment: Alignment,
  ): string[] {
    return candidateDomains.filter(
      (dom) =>
        domainAlignmentError(dom, nextAlignment) === null &&
        clericDomainDeityError(dom, nextDeityId) === null,
    );
  }

  function syncDefaultPortrait(nextRace: string, nextClass: string, nextGender?: string) {
    if (!portraitTouched) {
      setPortrait(defaultPortraitFor({ raceId: nextRace, classId: nextClass, gender: nextGender }));
    }
  }

  function applyLevel(next: number) {
    const nextLevelBonuses = clampLevelBonuses(levelBonuses, abilityIncreasesAt(next));
    setLevel(next);
    setLevelBonuses(nextLevelBonuses);
    const gear = purchaseFromKit(classId, next);
    setWeaponId(gear.weaponId);
    setArmorId(gear.armorId);
    setShieldId(gear.shieldId);
    setBag(gear.bag);
    setSkillRanks((current) => clampSkills(current, classId, next, activeDomains));
    setFeats((current) => current.slice(0, featSlotsFor(raceId, classId, next)));
    setSpellsTouched(false);
    fillSpells(classId, scores, raceId, next, nextLevelBonuses);
  }

  function applyRace(next: string) {
    setActiveArchetypeId(null);
    setRaceId(next);
    let nextDomains = activeDomains;
    if (classId === "cleric" && selectedDeity && clericDeityRaceError(selectedDeity, next)) {
      setDeityId("");
      setDomains([]);
      nextDomains = [];
    }
    setFeats((current) => current.slice(0, featSlotsFor(next, classId, level)));
    setSkillRanks((current) => clampSkills(current, classId, level, nextDomains));
    setSpellsTouched(false);
    fillSpells(classId, scores, next, level, levelBonuses);
    syncDefaultPortrait(next, classId, profile.gender);
  }

  function applyClass(next: string) {
    setActiveArchetypeId(null);
    let nextDeityId = deityId;
    if (next !== "cleric" && nextDeityId === DEITY_CAUSE_ID) {
      nextDeityId = "";
    } else if (next === "cleric") {
      const existingDeity = getDeity(nextDeityId);
      if (existingDeity && clericDeityRaceError(existingDeity, raceId)) {
        nextDeityId = "";
      }
    }
    setClassId(next);
    setDeityId(nextDeityId);
    const allowed = allowedAlignmentsForClassAndDeity(next, nextDeityId || undefined);
    const deityForNext = getDeity(nextDeityId);
    const nextAlignment = allowed.some((item) => item.id === alignment)
      ? alignment
      : next === "cleric" && deityForNext
        ? deityForNext.alignment
        : allowed[0]!.id;
    setAlignment(nextAlignment);
    const nextDomains =
      next === "cleric"
        ? filterLegalDomains(domains, nextDeityId || undefined, nextAlignment)
        : [];
    setDomains(nextDomains);
    const gear = purchaseFromKit(next, level);
    setWeaponId(gear.weaponId);
    setArmorId(gear.armorId);
    setShieldId(gear.shieldId);
    setBag(gear.bag);
    setSkillRanks((current) => clampSkills(current, next, level, nextDomains));
    setFeats((current) => current.slice(0, featSlotsFor(raceId, next, level)));
    if (!tokenTouched) setTokenId(suggestedTokenForWeapon(gear.weaponId, next, profile.gender));
    setSpellsTouched(false);
    fillSpells(next, scores, raceId, level, levelBonuses);
    syncDefaultPortrait(raceId, next, profile.gender);
  }

  function applyDeity(nextDeityId: string) {
    setError(null);
    setDeityId(nextDeityId);
    if (classId !== "cleric") return;
    const allowed = allowedAlignmentsForClassAndDeity("cleric", nextDeityId || undefined);
    const nextDeity = getDeity(nextDeityId);
    const nextAlignment = allowed.some((item) => item.id === alignment)
      ? alignment
      : (nextDeity?.alignment ?? allowed[0]!.id);
    setAlignment(nextAlignment);
    const nextDomains = filterLegalDomains(domains, nextDeityId || undefined, nextAlignment);
    setDomains(nextDomains);
    setSkillRanks((ranks) => clampSkills(ranks, classId, level, nextDomains));
  }

  function applyAlignment(nextAlignment: Alignment) {
    setError(null);
    setAlignment(nextAlignment);
    if (classId !== "cleric") return;
    const nextDomains = filterLegalDomains(domains, effectiveDeityId, nextAlignment);
    if (nextDomains.length !== domains.length) {
      setDomains(nextDomains);
      setSkillRanks((ranks) => clampSkills(ranks, classId, level, nextDomains));
    }
  }

  function toggleDomain(domainId: string) {
    if (domainAlignmentError(domainId, alignment)) return;
    if (clericDomainDeityError(domainId, effectiveDeityId)) return;
    setError(null);
    setDomains((current) => {
      const next = current.includes(domainId)
        ? current.filter((item) => item !== domainId)
        : current.length < 2
          ? [...current, domainId]
          : current;
      setSkillRanks((ranks) => clampSkills(ranks, classId, level, next));
      return next;
    });
  }

  function applyArchetype(archetype: HeroArchetype) {
    const hydrated = hydrateArchetype(archetype, level, pointBuyBudget);
    setError(null);
    setActiveArchetypeId(archetype.id);
    setName(hydrated.name);
    setRaceId(hydrated.raceId);
    setClassId(hydrated.classId);
    setAlignment(hydrated.alignment);
    setDeityId(hydrated.deityId);
    setDomains(hydrated.domains);
    setFavoredEnemy(hydrated.favoredEnemy);
    setAbilityMethod("point-buy");
    setScores(hydrated.scores);
    setLevelBonuses(hydrated.levelBonuses);
    setSkillRanks(hydrated.skillRanks);
    setFeats(hydrated.feats);
    setWeaponFocusId(hydrated.weaponFocusId);
    setSpellFocusSchool(hydrated.spellFocusSchool);
    setSkillFocusId(hydrated.skillFocusId);
    setDivineMetamagicFeatId("");
    setWeaponId(hydrated.weaponId);
    setArmorId(hydrated.armorId);
    setShieldId(hydrated.shieldId);
    setBag(hydrated.bag);
    setSpells(hydrated.spells);
    setSpellsTouched(false);
    setTokenId(hydrated.tokenId);
    setTokenTouched(true);
    setPortrait(hydrated.portrait);
    setPortraitTouched(true);
    setProfile(hydrated.profile);
  }

  function applyRollDestiny() {
    const generated = generateCharacter({
      level,
      seed: Date.now() + Math.floor(Math.random() * 10000),
    });
    const gender = Math.random() < 0.5 ? "Masculino" : "Feminino";
    const physical = rollPhysicalFromPhb(generated.raceId, generated.classId, gender);
    const nextDeity = generated.classId === "cleric" ? DEITY_CAUSE_ID : "";
    const nextDomains =
      generated.classId === "cleric" ? ["domain:healing", "domain:sun"] : [];
    const nextPortrait = defaultPortraitFor({
      raceId: generated.raceId,
      classId: generated.classId,
      gender,
    });
    const nextLevelBonuses: AbilityScores = {
      str: generated.levelScores?.str ?? 0,
      dex: generated.levelScores?.dex ?? 0,
      con: generated.levelScores?.con ?? 0,
      int: generated.levelScores?.int ?? 0,
      wis: generated.levelScores?.wis ?? 0,
      cha: generated.levelScores?.cha ?? 0,
    };

    setError(null);
    setActiveArchetypeId(null);
    setName(suggestHeroName(generated.raceId, gender));
    setRaceId(generated.raceId);
    setClassId(generated.classId);
    setAlignment(generated.alignment);
    setDeityId(nextDeity);
    setDomains(nextDomains);
    setFavoredEnemy(generated.favoredEnemy ?? "humanoid");
    setAbilityMethod("point-buy");
    setPointBuyBudget(25);
    setScores(generated.baseScores);
    setLevelBonuses(nextLevelBonuses);
    setSkillRanks(generated.skillRanks);
    setFeats(generated.feats);
    setWeaponFocusId(generated.weaponFocusId ?? "");
    setSpellFocusSchool(generated.spellFocusSchool ?? "");
    setSkillFocusId(generated.skillFocusId ?? "");
    setDivineMetamagicFeatId(generated.divineMetamagicFeatId ?? "");
    setWeaponId(generated.weaponId);
    setArmorId(generated.armorId);
    setShieldId(generated.shieldId);
    setBag(generated.bag ?? []);
    setSpells(generated.spells);
    setSpellsTouched(false);
    setTokenId(generated.tokenId ?? defaultTokenForClass(generated.classId));
    setTokenTouched(false);
    setPortrait(nextPortrait);
    setPortraitTouched(false);
    setProfile({
      gender,
      age: physical.age,
      heightCm: physical.heightCm,
      weightKg: physical.weightKg,
    });
  }

  function assignScores(next: AbilityScores) {
    setError(null);
    setScores(next);
    if (!spellsTouched) fillSpells(classId, next, raceId, level, levelBonuses);
  }

  function applyPointBuyBudget(next: PointBuyBudget) {
    if (!isValidPointBuyBudget(next)) return;
    setPointBuyBudget(next);
    assignScores(clampScoresToBudget(scores, next));
  }

  function bumpBase(ability: Ability, delta: number) {
    if (abilityMethod !== "point-buy") return;
    const next = scores[ability] + delta;
    if (next < 8 || next > 18) return;
    const candidate = { ...scores, [ability]: next };
    if (pointBuyTotal(candidate) > pointBuyBudget) return;
    assignScores(candidate);
  }

  function bumpLevelBonus(ability: Ability, delta: number) {
    const next = levelBonuses[ability] + delta;
    if (next < 0) return;
    if (delta > 0 && levelBonusRemaining <= 0) return;
    const candidate = { ...levelBonuses, [ability]: next };
    if (levelBonusTotal(candidate) > levelPointBudget) return;
    setError(null);
    setLevelBonuses(candidate);
    if (!spellsTouched) fillSpells(classId, scores, raceId, level, candidate);
  }

  function toggleFeat(id: string) {
    setError(null);
    setFeats((current) => {
      const count = current.filter((item) => item === id).length;
      if (isStackableFeat(id) && count > 0 && current.length < featSlots) return [...current, id];
      if (count > 0) {
        const index = current.lastIndexOf(id);
        return current.filter((_, itemIndex) => itemIndex !== index);
      }
      if (current.length >= featSlots) return current;
      return [...current, id];
    });
  }

  function removeOneFeat(id: string) {
    setError(null);
    setFeats((current) => {
      const index = current.lastIndexOf(id);
      if (index < 0) return current;
      return current.filter((_, itemIndex) => itemIndex !== index);
    });
  }

  function changeSkill(skillId: string, delta: number) {
    const classSkill = classSkillSet.has(skillId);
    const max = maxSkillRanks(level, classSkill);
    const current = skillRanks[skillId] ?? 0;
    const next = current + delta;
    if (next < 0 || next > max) return;
    if (delta > 0 && ranksLeft <= 0) return;
    setError(null);
    setSkillRanks({ ...skillRanks, [skillId]: next });
  }

  function spellProblem(): string | null {
    if (!cls.casting) return null;
    if (cls.casting === "spontaneous") {
      const counts = spellBudget.map(() => 0);
      for (const id of spells) {
        const spell = SPELLS.find((item) => item.id === id);
        if (!spell) return "Há uma magia desconhecida.";
        if (spell.level < counts.length) counts[spell.level] += 1;
      }
      if (counts.some((count, spellLevel) => count !== (spellBudget[spellLevel] ?? 0))) {
        return "Escolha as magias conhecidas de cada círculo.";
      }
      return null;
    }
    return preparedSpellsFit(spells, spellBudget)
      ? null
      : "Preencha cada espaço de magia do dia.";
  }

  function stepErrorByLabel(label: string): string | null {
    if (label === "Fé e tendência" && classId === "cleric") {
      if (!deityId) {
        return "Escolha uma divindade ou devoção a uma Causa/Ideal para o Clérigo.";
      }
      if (selectedDeity) {
        const raceErr = clericDeityRaceError(selectedDeity, raceId);
        if (raceErr) return raceErr;
        const alignErr = clericDeityAlignmentError(selectedDeity, alignment);
        if (alignErr) return alignErr;
      }
      if (activeDomains.length !== 2) {
        return "Escolha 2 domínios para o Clérigo.";
      }
      for (const dom of activeDomains) {
        const domAlignErr = domainAlignmentError(dom, alignment);
        if (domAlignErr) return domAlignErr;
        const domDeityErr = clericDomainDeityError(dom, effectiveDeityId);
        if (domDeityErr) return domDeityErr;
      }
    }
    if (label === "Atributos") {
      if (abilityMethod === "rolled-4d6") {
        if (!rolledPool) return "Role os dados 4d6 para gerar os atributos.";
        const err = validateRolledAbilities(scores, rolledPool);
        if (err) return err;
      } else {
        const remaining = pointBuyBudget - pointBuyTotal(scores);
        if (remaining !== 0) {
          return `A compra de pontos deve somar exatamente ${pointBuyBudget}.`;
        }
      }
      if (levelBonusRemaining !== 0) {
        return levelPointBudget === 1
          ? "Distribua o ponto extra de nível."
          : `Distribua os ${levelPointBudget} pontos extras de nível.`;
      }
    }
    if (label === "Perícias e talentos") {
      if (feats.length < featSlots) {
        return `Escolha ${featSlots} talento${featSlots > 1 ? "s" : ""}.`;
      }
      if (feats.includes("weapon-focus") && !weaponFocusId) {
        return "Escolha uma arma que a classe usa para o Foco em Arma.";
      }
      if (feats.includes("spell-focus") && !spellFocusSchool) {
        return "Escolha a escola do Foco em Magia.";
      }
      if (feats.includes("skill-focus") && !skillFocusId) {
        return "Escolha a perícia do Foco em Perícia.";
      }
      if (feats.includes("divine-metamagic") && !effectiveDivineMetamagicId) {
        return "Escolha o talento metamágico da Metamagia Divina.";
      }
      for (const id of feats) {
        const reason = featBlockReason(draftBuild, id, feats);
        if (reason) return `${FEATS.find((item) => item.id === id)?.name ?? id}: ${reason}`;
      }
      if (ranksUsed > skillBudget) return "As perícias passaram do limite de graduações.";
    }
    if (label === "Equipamento") {
      const left =
        budgetCp(classId, level) - spentCp(ownedIds({ weaponId, armorId, shieldId, bag }));
      if (left < 0) return "A compra passou do dinheiro disponível.";
    }
    if (label === "Magias") return spellProblem();
    if (label === "Retrato e físico") {
      if (!name.trim()) return "Dê um nome ao personagem.";
      const profErr = validatePhysicalProfile(sanitizePhysicalProfile(profile));
      if (profErr) return profErr;
    }
    return null;
  }

  const allIssues: StepIssue[] = useMemo(() => {
    const list: StepIssue[] = [];
    steps.forEach((label, idx) => {
      if (label === "Revisão") return;
      const err = stepErrorByLabel(label);
      if (err) list.push({ stepIndex: idx, stepLabel: label, message: err });
    });
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [steps, draftBuild, name, profile, abilityMethod, pointBuyBudget, rolledPool, levelBonusRemaining]);

  function goNext() {
    const problem = stepErrorByLabel(stepName);
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    setStep((value) => Math.min(steps.length - 1, value + 1));
  }

  async function save() {
    if (saving) return;
    if (allIssues.length > 0) {
      setError(allIssues[0]!.message);
      return;
    }
    const sanitizedProfile = sanitizePhysicalProfile(profile);
    const build: CharacterBuild = {
      id: newCharacterId(),
      name: name.trim(),
      raceId,
      classId,
      level,
      alignment,
      abilityMethod,
      pointBuyBudget: abilityMethod === "point-buy" ? pointBuyBudget : undefined,
      rolledAbilityPool:
        abilityMethod === "rolled-4d6" && rolledPool ? rolledPool : undefined,
      baseScores: scores,
      levelScores,
      skillRanks,
      feats,
      weaponId,
      armorId,
      shieldId,
      spells,
      deityId: effectiveDeityId,
      domains: activeDomains.length > 0 ? activeDomains : undefined,
      favoredEnemy: classId === "ranger" ? favoredEnemy : undefined,
      xp: xpForLevel(level),
      tokenId,
      profile: sanitizedProfile,
      portrait,
      bag,
      goldCp:
        budgetCp(classId, level) - spentCp(ownedIds({ weaponId, armorId, shieldId, bag })),
      weaponFocusId: feats.includes("weapon-focus") ? weaponFocusId || undefined : undefined,
      spellFocusSchool: feats.includes("spell-focus") ? spellFocusSchool || undefined : undefined,
      skillFocusId: feats.includes("skill-focus") ? skillFocusId || undefined : undefined,
      divineMetamagicFeatId: feats.includes("divine-metamagic")
        ? effectiveDivineMetamagicId || undefined
        : undefined,
    };
    const errors = validateBuild(build);
    if (errors.length) {
      setError(errors[0]!);
      return;
    }
    if ((build.goldCp ?? 0) < 0) {
      setError("A compra passou do dinheiro disponível.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      if (allowLocalFallback && getCharactersAuthStatus() === "guest") {
        await onComplete({ build, savedToAccount: false });
        return;
      }
      const saved = await upsertCharacter(build);
      await onComplete({ build: saved, savedToAccount: true });
    } catch (err) {
      if (allowLocalFallback && err instanceof CharacterRequestError && err.status === 401) {
        await onComplete({ build, savedToAccount: false });
        return;
      }
      setError(err instanceof Error ? err.message : "Não foi possível salvar o personagem.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto grid max-w-6xl gap-5 px-3 py-6 lg:grid-cols-[minmax(0,1fr)_340px]">
      <section className="space-y-5 rounded-2xl border border-[#3a2a1c] bg-[#221812] p-4 sm:p-6">
        {/* Cabeçalho do Estúdio com Nome sempre acessível */}
        <header className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-[0.26em] text-[#c45c26]">
              Forja de Heróis · {currentStep + 1} de {steps.length}
            </p>
            {onCancel && (
              <button
                type="button"
                onClick={onCancel}
                className="rounded-full border border-[#3a2a1c] bg-[#140f0c] px-3 py-1 text-xs text-[#d4a054] hover:border-[#d4a054]"
              >
                ← Voltar
              </button>
            )}
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h1 className="text-2xl font-bold text-[#d4a054] sm:text-3xl">{stepName}</h1>
              {contextHint && <p className="mt-1 text-xs text-[#b9a48a]">{contextHint}</p>}
            </div>

            {stepName !== "Retrato e físico" && (
              <div className="flex items-center gap-1.5">
                <input
                  id="wizard-hero-name"
                  name="heroName"
                  type="text"
                  aria-label="Nome do personagem"
                  placeholder="Ex.: Lyra Ventoforte"
                  maxLength={80}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-1.5 text-sm text-[#f3e6d0] placeholder:text-[#705e4d] focus:border-[#c45c26] focus:outline-none sm:w-52"
                />
                <button
                  type="button"
                  title="Sugerir nome pela raça"
                  aria-label="Sugerir nome"
                  onClick={() => setName(suggestHeroName(raceId, profile.gender))}
                  className="shrink-0 rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-xs text-[#d4a054] hover:border-[#d4a054]"
                >
                  🎲
                </button>
              </div>
            )}
          </div>

          {/* Barra de Capítulos com Navegação Livre */}
          <ol className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
            {steps.map((label, index) => {
              const active = index === currentStep;
              const issue = label !== "Revisão" ? stepErrorByLabel(label) : null;
              const ready = !issue && label !== "Revisão";
              return (
                <li key={label}>
                  <button
                    type="button"
                    aria-current={active ? "step" : undefined}
                    className={`flex h-full w-full items-center justify-between gap-1 rounded-xl border px-2.5 py-2 text-left text-xs transition ${
                      active
                        ? "border-[#c45c26] bg-[#2a1c14] font-semibold text-[#f3e6d0]"
                        : ready
                          ? "border-[#3a2a1c] bg-[#1a120e] text-[#d4a054] hover:border-[#d4a054]/60"
                          : "border-[#3a2a1c] bg-[#140f0c] text-[#b9a48a] hover:border-[#d4a054]/40"
                    }`}
                    onClick={() => {
                      setError(null);
                      setStep(index);
                    }}
                  >
                    <span className="truncate">
                      <span className="mr-1 opacity-70">{index + 1}.</span>
                      {label}
                    </span>
                    <span aria-hidden="true" className="shrink-0 text-[10px]">
                      {label === "Revisão"
                        ? allIssues.length === 0
                          ? "✓"
                          : "•"
                        : ready
                          ? "✓"
                          : "•"}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </header>

        {/* Entrada Inteligente: Arquétipos + Rolar Destino (visível no passo inicial) */}
        {stepName === "Raça e classe" && (
          <ArchetypeDrawer
            activeArchetypeId={activeArchetypeId}
            onSelectArchetype={applyArchetype}
            onRollDestiny={applyRollDestiny}
          />
        )}

        {/* Conteúdo da Etapa */}
        {stepName === "Raça e classe" && (
          <OriginClassStep
            raceId={raceId}
            classId={classId}
            level={level}
            lockLevel={lockLevel}
            onRace={applyRace}
            onClass={applyClass}
            onLevel={applyLevel}
          />
        )}

        {stepName === "Fé e tendência" && (
          <FaithAlignmentStep
            raceId={raceId}
            classId={classId}
            alignment={alignment}
            allowedAlignmentIds={allowedAlignmentIds}
            deityId={deityId}
            domains={activeDomains}
            favoredEnemy={favoredEnemy}
            onAlignment={applyAlignment}
            onDeity={applyDeity}
            onToggleDomain={toggleDomain}
            onFavoredEnemy={setFavoredEnemy}
          />
        )}

        {stepName === "Atributos" && (
          <AbilityStep
            raceId={raceId}
            classId={classId}
            level={level}
            abilityMethod={abilityMethod}
            pointBuyBudget={pointBuyBudget}
            scores={scores}
            levelBonuses={levelBonuses}
            rolledPool={rolledPool}
            onMethodChange={(nextMethod) => {
              setError(null);
              setAbilityMethod(nextMethod);
              if (nextMethod === "point-buy") {
                const clamped: AbilityScores = {
                  str: Math.max(8, Math.min(18, scores.str)),
                  dex: Math.max(8, Math.min(18, scores.dex)),
                  con: Math.max(8, Math.min(18, scores.con)),
                  int: Math.max(8, Math.min(18, scores.int)),
                  wis: Math.max(8, Math.min(18, scores.wis)),
                  cha: Math.max(8, Math.min(18, scores.cha)),
                };
                assignScores(clampScoresToBudget(clamped, pointBuyBudget));
              }
            }}
            onPointBuyBudget={applyPointBuyBudget}
            onScores={assignScores}
            onBumpBase={bumpBase}
            onBumpLevelBonus={bumpLevelBonus}
            onRolledPoolChange={(pool, nextScores) => {
              setError(null);
              setRolledPool(pool);
              setScores(nextScores);
              if (!spellsTouched) fillSpells(classId, nextScores, raceId, level, levelBonuses);
            }}
          />
        )}

        {stepName === "Perícias e talentos" && (
          <FeatsSkillsStep
            draft={draftBuild}
            classSkillSet={classSkillSet}
            effectiveScores={preview?.scores ?? skillScores}
            skillBudget={skillBudget}
            ranksUsed={ranksUsed}
            feats={feats}
            weaponFocusId={weaponFocusId}
            spellFocusSchool={spellFocusSchool}
            skillFocusId={skillFocusId}
            divineMetamagicFeatId={effectiveDivineMetamagicId}
            skillRanks={skillRanks}
            onToggleFeat={toggleFeat}
            onRemoveOneFeat={removeOneFeat}
            onFeatChoices={(next) => {
              if (next.weaponFocusId !== undefined) setWeaponFocusId(next.weaponFocusId);
              if (next.spellFocusSchool !== undefined) setSpellFocusSchool(next.spellFocusSchool);
              if (next.skillFocusId !== undefined) setSkillFocusId(next.skillFocusId);
              if (next.divineMetamagicFeatId !== undefined) {
                setDivineMetamagicFeatId(next.divineMetamagicFeatId);
              }
            }}
            onChangeSkill={changeSkill}
            onSetAllSkills={(nextRanks) => {
              setError(null);
              setSkillRanks(nextRanks);
            }}
          />
        )}

        {stepName === "Equipamento" && (
          <CharacterShop
            classId={classId}
            level={level}
            weaponId={weaponId}
            armorId={armorId}
            shieldId={shieldId}
            bag={bag}
            extraWeaponProficiencies={warDomainWeapons}
            onChange={(next) => {
              setWeaponId(next.weaponId);
              setArmorId(next.armorId);
              setShieldId(next.shieldId);
              setBag(next.bag);
              if (!tokenTouched) {
                setTokenId(suggestedTokenForWeapon(next.weaponId, classId, profile.gender));
              }
            }}
          />
        )}

        {stepName === "Magias" && (
          <SpellsStep
            classId={classId}
            spells={spells}
            spellBudget={spellBudget}
            onAddSpell={(spellId) => {
              setSpellsTouched(true);
              setSpells((prev) => [...prev, spellId]);
            }}
            onRemoveSpell={(spellId) => {
              const index = spells.lastIndexOf(spellId);
              if (index < 0) return;
              setSpellsTouched(true);
              setSpells((prev) => prev.filter((_, i) => i !== index));
            }}
            onAutoFill={() => {
              setSpellsTouched(false);
              fillSpells(classId, scores, raceId, level, levelBonuses);
            }}
          />
        )}

        {stepName === "Retrato e físico" && (
          <AppearanceStep
            name={name}
            raceId={raceId}
            classId={classId}
            level={level}
            weaponId={weaponId}
            armorId={armorId}
            shieldId={shieldId}
            bag={bag}
            spells={spells}
            tokenId={tokenId}
            profile={profile}
            portrait={portrait}
            allowLocalFallback={allowLocalFallback}
            onName={setName}
            onProfile={(next) => {
              setProfile(next);
              if (next.gender !== profile.gender) {
                syncDefaultPortrait(raceId, classId, next.gender);
                if (!tokenTouched) {
                  setTokenId(suggestedTokenForWeapon(weaponId, classId, next.gender));
                }
              }
            }}
            onPortrait={(next) => {
              setPortrait(next);
              setPortraitTouched(Boolean(next));
            }}
            onToken={(id) => {
              setTokenId(id);
              setTokenTouched(true);
            }}
            onAcceptBowOffer={(offer) => {
              setWeaponId(offer.weaponId);
              setShieldId(null);
              setBag(offer.bag);
            }}
          />
        )}

        {stepName === "Revisão" && (
          <ReviewStep
            name={name}
            level={level}
            classId={classId}
            alignment={alignment}
            deityId={effectiveDeityId}
            domains={activeDomains}
            weaponId={weaponId}
            shieldId={shieldId}
            spells={spells}
            tokenId={tokenId}
            feats={feats}
            abilityMethod={abilityMethod}
            pointBuyBudget={pointBuyBudget}
            profile={profile}
            portrait={portrait}
            preview={preview}
            issues={allIssues}
            onJumpToStep={(idx) => {
              setError(null);
              setStep(idx);
            }}
          />
        )}

        {error && (
          <p role="alert" className="rounded-xl border border-red-500/40 bg-red-950/30 px-3.5 py-2 text-sm text-red-300">
            {error}
          </p>
        )}

        {/* Rodapé de Navegação */}
        <div className="flex items-center justify-between border-t border-[#3a2a1c] pt-4">
          <button
            type="button"
            className="rounded-full border border-[#3a2a1c] px-4 py-2 text-sm text-[#e6d7be] hover:border-[#d4a054] disabled:opacity-40"
            disabled={currentStep === 0}
            onClick={() => {
              setError(null);
              setStep((value) => Math.max(0, value - 1));
            }}
          >
            Voltar
          </button>

          {currentStep < steps.length - 1 ? (
            <button
              type="button"
              className="rounded-full bg-[#c45c26] px-5 py-2 text-sm font-semibold text-white hover:bg-[#d46b2c]"
              onClick={goNext}
            >
              Continuar
            </button>
          ) : (
            <button
              type="button"
              disabled={saving}
              className="rounded-full bg-gradient-to-r from-[#c45c26] to-[#d4842a] px-6 py-2.5 text-sm font-bold text-white shadow-[0_6px_20px_rgba(196,92,38,0.35)] hover:brightness-110 disabled:opacity-50"
              onClick={() => void save()}
            >
              {saving ? "Forjando..." : submitLabel}
            </button>
          )}
        </div>
      </section>

      {/* Palco Vivo do Herói */}
      <HeroStage
        name={name}
        level={level}
        classId={classId}
        alignment={alignment}
        deityId={effectiveDeityId}
        domains={activeDomains}
        tokenId={tokenId}
        weaponId={weaponId}
        shield={Boolean(shieldId && shieldId !== "none")}
        spells={spells}
        feats={feats}
        divineMetamagicFeatId={effectiveDivineMetamagicId}
        ranksUsed={ranksUsed}
        skillBudget={skillBudget}
        abilityMethod={abilityMethod}
        pointBuyBudget={pointBuyBudget}
        profile={profile}
        portrait={portrait}
        preview={preview}
        hideInline3D={stepName === "Revisão"}
      />
    </div>
  );
}
