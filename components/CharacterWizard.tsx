"use client";

import { bowOffer, visualRole } from "@/lib/minis/token-gear";
import { getCatalogItem } from "@/lib/data/srd";
import { formatCp } from "@/lib/game/shop";
import { HeroPicker } from "./HeroPicker";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CLASSES,
  DEITIES_CATALOG,
  DEITY_CAUSE_ID,
  FEATS,
  RACES,
  SKILLS,
  clericDeityAlignmentError,
  clericDeityRaceError,
  clericDomainDeityError,
  domainAlignmentError,
  formatRaceListPt,
  getClericDomain,
  getDeity,
  isRecommendedDeityFor,
  matchesDeityQuery,
} from "@/lib/data/srd";
import { CLERIC_CORE_DOMAINS, foldSearchText } from "@/lib/data/compendium/glossary";
import { allowedAlignmentsForClassAndDeity } from "@/lib/game/alignment";
import { multiclassClassSkills } from "@/lib/game/multiclass";
import {
  POINT_BUY_BUDGET,
  POINT_BUY_TIERS,
  abilityScoresFor,
  assignPreparedSlots,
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
  matchesFeatQuery,
  metamagicFeatsIn,
  selectableFeats,
} from "@/lib/game/feats";
import { FeatChoices } from "./sheet/FeatChoices";
import { POINT_BUY_COST, abilityIncreasesAt, abilityModifier, pointBuyTotal, xpForLevel } from "@/lib/rules/character";
import { SPELLS, getSpell } from "@/lib/rules/spells/catalog";
import type { Ability, AbilityScores, Alignment, CharacterBuild, PointBuyBudget } from "@/lib/rules/types";
import { ABILITIES, ABILITY_LABEL, ALIGNMENTS, ALIGNMENT_LABEL, formatSigned } from "@/lib/game/labels";
import {
  CharacterRequestError,
  getCharactersAuthStatus,
  upsertCharacter,
} from "@/lib/client/characters";
import {
  HERO_TOKENS,
  defaultTokenForClass,
  suggestedTokenForWeapon,
} from "@/lib/minis/kaykit";
import { TokenPreview } from "./TokenPreview";
import { CharacterShop } from "./CharacterShop";
import { budgetCp, purchaseFromKit, spentCp, ownedIds } from "@/lib/game/shop";

const FAVORED_ENEMIES = [
  ["humanoid", "Humanoide"],
  ["undead", "Morto-vivo"],
  ["animal", "Animal"],
  ["magical beast", "Besta mágica"],
  ["monstrous humanoid", "Humanoide monstruoso"],
  ["giant", "Gigante"],
  ["aberration", "Aberração"],
  ["dragon", "Dragão"],
  ["outsider", "Extrplanar"],
  ["construct", "Construto"],
  ["elemental", "Elemental"],
  ["plant", "Planta"],
  ["ooze", "Gosma"],
  ["vermin", "Verme"],
  ["fey", "Fada"],
] as const;

function alignmentsFor(classId: string, deityId?: string) {
  return allowedAlignmentsForClassAndDeity(classId, deityId);
}
const POINT_BUY_PRESETS: Record<PointBuyBudget, { label: string; scores: AbilityScores }> = {
  15: {
    label: "Usar matriz 13–8",
    scores: { str: 13, dex: 12, con: 11, int: 10, wis: 9, cha: 8 },
  },
  22: {
    label: "Usar matriz 15–8",
    scores: { str: 15, dex: 13, con: 12, int: 11, wis: 10, cha: 8 },
  },
  25: {
    label: "Usar matriz 15–8",
    scores: { str: 15, dex: 14, con: 13, int: 12, wis: 10, cha: 8 },
  },
  28: {
    label: "Usar matriz 16–8",
    scores: { str: 16, dex: 14, con: 13, int: 12, wis: 11, cha: 8 },
  },
  32: {
    label: "Usar matriz 16–8",
    scores: { str: 16, dex: 15, con: 14, int: 13, wis: 11, cha: 8 },
  },
};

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

const emptyScores: AbilityScores = {
  str: 8,
  dex: 8,
  con: 8,
  int: 8,
  wis: 8,
  cha: 8,
};

const emptyLevelBonuses: AbilityScores = {
  str: 0,
  dex: 0,
  con: 0,
  int: 0,
  wis: 0,
  cha: 0,
};

function formatMod(score: number): string {
  const mod = abilityModifier(score);
  return mod >= 0 ? `+${mod}` : `${mod}`;
}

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

function levelBonusSummary(level: number, budget: number): string {
  const milestones = Array.from({ length: budget }, (_, index) => (index + 1) * 4);
  if (milestones.length === 1) {
    return `Nível ${level} concede 1 ponto extra de atributo (+1 no 4º nível).`;
  }
  const list = `${milestones.slice(0, -1).join(", ")} e ${milestones[milestones.length - 1]}`;
  return `Nível ${level} concede ${budget} pontos extras de atributo (+1 nos níveis ${list}).`;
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
  submitLabel = "Salvar personagem",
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
  const [name, setName] = useState("");
  const [raceId, setRaceId] = useState("human");
  const [classId, setClassId] = useState("fighter");
  const [level, setLevel] = useState(safeInitialLevel);
  const [alignment, setAlignment] = useState<Alignment>("NB");
  const [pointBuyBudget, setPointBuyBudget] = useState<PointBuyBudget>(safeInitialPointBuy);
  const [scores, setScores] = useState<AbilityScores>(emptyScores);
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
  const [deityQuery, setDeityQuery] = useState("");
  const [showAllDeities, setShowAllDeities] = useState(false);
  const [domains, setDomains] = useState<string[]>([]);
  const [domainQuery, setDomainQuery] = useState("");
  const [tokenId, setTokenId] = useState(defaultTokenForClass("fighter"));
  const [tokenTouched, setTokenTouched] = useState(false);
  const [skillFilter, setSkillFilter] = useState<"all" | "class">("all");
  const [skillQuery, setSkillQuery] = useState("");
  const [featQuery, setFeatQuery] = useState("");
  const [buildPane, setBuildPane] = useState<"skills" | "feats">("feats");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pointBuyTier =
    POINT_BUY_TIERS.find((tier) => tier.points === pointBuyBudget) ?? POINT_BUY_TIERS[2]!;
  const pointBuyPreset = POINT_BUY_PRESETS[pointBuyBudget];
  const spent = pointBuyTotal(scores);
  const remaining = pointBuyBudget - spent;
  const levelPointBudget = abilityIncreasesAt(level);
  const levelBonusSpent = levelBonusTotal(levelBonuses);
  const levelBonusRemaining = levelPointBudget - levelBonusSpent;
  const race = RACES.find((item) => item.id === raceId)!;
  const cls = CLASSES.find((item) => item.id === classId)!;
  const featSlots = featSlotsFor(raceId, classId, level);
  const levelScores = useMemo(() => toLevelScores(levelBonuses), [levelBonuses]);
  const skillScores = abilityScoresFor({
    id: "draft",
    name: "Prévia",
    raceId,
    classId,
    level,
    alignment,
    baseScores: scores,
    skillRanks,
    feats,
    weaponId,
    armorId,
    shieldId,
    spells,
    xp: 0,
    levelScores,
  });
  const skillBudget = skillBudgetFor(raceId, classId, level, skillScores.int);
  const ranksUsed = skillSpent(skillRanks);
  const ranksLeft = skillBudget - ranksUsed;
  const steps = ["Identidade", "Raça e classe", "Atributos", "Perícias e talentos", "Equipamento",
    ...(cls.casting ? ["Magias"] : []), "Aparência", "Revisão"];
  const stepName = steps[Math.min(step, steps.length - 1)] ?? "Identidade";
  const spellScore = skillScores[cls.spellAbility ?? "int"];
  const spellBudget =
    cls.casting === "spontaneous"
      ? knownSpellBudget(classId, level)
      : cls.casting
        ? spellSlotsFor(classId, level, spellScore)
        : [];
  const effectiveDeityId = deityId || undefined;
  const selectedDeity = getDeity(effectiveDeityId);
  const isCauseDeity = classId === "cleric" && deityId === DEITY_CAUSE_ID;
  const allowedAlignments = alignmentsFor(classId, effectiveDeityId);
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

  const preview = useMemo(() => {
    const build: CharacterBuild = {
      id: "preview",
      name: name || "Prévia",
      raceId,
      classId,
      level,
      alignment,
      pointBuyBudget,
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
      weaponFocusId: feats.includes("weapon-focus") ? weaponFocusId || undefined : undefined,
      spellFocusSchool: feats.includes("spell-focus") ? spellFocusSchool || undefined : undefined,
      skillFocusId: feats.includes("skill-focus") ? skillFocusId || undefined : undefined,
      divineMetamagicFeatId: feats.includes("divine-metamagic")
        ? effectiveDivineMetamagicId || undefined
        : undefined,
    };
    try {
      return summarizeBuild(build);
    } catch {
      return null;
    }
  }, [name, raceId, classId, level, alignment, pointBuyBudget, scores, levelScores, skillRanks, feats, weaponId, armorId, shieldId, tokenId, spells, effectiveDeityId, activeDomains, favoredEnemy, weaponFocusId, spellFocusSchool, skillFocusId, effectiveDivineMetamagicId]);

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
      id: "draft",
      name: "Prévia",
      raceId: nextRaceId,
      classId: nextClassId,
      level: nextLevel,
      alignment,
      baseScores: nextScores,
      skillRanks,
      feats,
      weaponId,
      armorId,
      shieldId,
      spells,
      xp: 0,
      levelScores: toLevelScores(nextLevelBonuses),
    })[nextClass.spellAbility ?? "int"];
    setSpells(defaultSpellsForClass(nextClassId, nextLevel, score));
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

  function applyRace(next: string) {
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
  }

  function applyClass(next: string) {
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
    const allowed = alignmentsFor(next, nextDeityId || undefined);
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
    if (next !== "cleric") {
      setDomainQuery("");
    }
    const gear = purchaseFromKit(next, level);
    setWeaponId(gear.weaponId);
    setArmorId(gear.armorId);
    setShieldId(gear.shieldId);
    setBag(gear.bag);
    setSkillRanks((current) => clampSkills(current, next, level, nextDomains));
    setFeats((current) => current.slice(0, featSlotsFor(raceId, next, level)));
    if (!tokenTouched) setTokenId(suggestedTokenForWeapon(gear.weaponId, next));
    setSpellsTouched(false);
    fillSpells(next, scores, raceId, level, levelBonuses);
  }

  function applyDeity(nextDeityId: string) {
    setError(null);
    setDeityId(nextDeityId);
    if (classId !== "cleric") return;
    const allowed = alignmentsFor("cleric", nextDeityId || undefined);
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

  function bump(ability: Ability, delta: number) {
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
        return "Escolha as magias conhecidas de cada nível.";
      }
      return null;
    }
    return preparedSpellsFit(spells, spellBudget) ? null : "Preencha cada espaço de magia do dia.";
  }

  function stepError(index: number): string | null {
    const label = steps[index];
    if (label === "Identidade" && !name.trim()) return "Dê um nome ao personagem.";
    if (label === "Raça e classe" && classId === "cleric") {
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
    if (label === "Atributos" && remaining !== 0) return `A compra de pontos deve somar exatamente ${pointBuyBudget}.`;
    if (label === "Atributos" && levelBonusRemaining !== 0) {
      return levelPointBudget === 1
        ? "Distribua o ponto extra de nível."
        : `Distribua os ${levelPointBudget} pontos extras de nível.`;
    }
    if (label === "Perícias e talentos" && feats.length < featSlots) {
      return `Escolha ${featSlots} talento${featSlots > 1 ? "s" : ""}.`;
    }
    if (label === "Perícias e talentos" && feats.includes("weapon-focus") && !weaponFocusId) {
      return "Escolha uma arma que a classe usa para o Foco em Arma.";
    }
    if (label === "Perícias e talentos" && feats.includes("spell-focus") && !spellFocusSchool) {
      return "Escolha a escola do Foco em Magia.";
    }
    if (label === "Perícias e talentos" && feats.includes("skill-focus") && !skillFocusId) {
      return "Escolha a perícia do Foco em Perícia.";
    }
    if (
      label === "Perícias e talentos" &&
      feats.includes("divine-metamagic") &&
      !effectiveDivineMetamagicId
    ) {
      return "Escolha o talento metamágico da Metamagia Divina.";
    }
    if (label === "Perícias e talentos") {
      const draft: CharacterBuild = {
        id: "draft",
        name: name || "Prévia",
        raceId,
        classId,
        level,
        levelScores,
        alignment,
        baseScores: scores,
        skillRanks,
        feats,
        weaponId,
        armorId,
        shieldId,
        spells,
        xp: 0,
        weaponFocusId: weaponFocusId || undefined,
        spellFocusSchool: spellFocusSchool || undefined,
        skillFocusId: skillFocusId || undefined,
        divineMetamagicFeatId: effectiveDivineMetamagicId || undefined,
      };
      for (const id of feats) {
        const reason = featBlockReason(draft, id, feats);
        if (reason) return `${FEATS.find((item) => item.id === id)?.name ?? id}: ${reason}`;
      }
    }
    if (label === "Perícias e talentos" && ranksUsed > skillBudget) return "As perícias passaram do limite de graduações.";
    if (label === "Equipamento") {
      const left = budgetCp(classId, level) - spentCp(ownedIds({ weaponId, armorId, shieldId, bag }));
      if (left < 0) return "A compra passou do dinheiro disponível.";
    }
    if (label === "Magias") return spellProblem();
    return null;
  }

  function goNext() {
    const problem = stepError(step);
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    setStep((value) => value + 1);
  }

  async function save() {
    if (saving) return;
    const build: CharacterBuild = {
      id: newCharacterId(),
      name: name.trim(),
      raceId,
      classId,
      level,
      alignment,
      pointBuyBudget,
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
      bag,
      goldCp: budgetCp(classId, level) - spentCp(ownedIds({ weaponId, armorId, shieldId, bag })),
      weaponFocusId: feats.includes("weapon-focus") ? weaponFocusId || undefined : undefined,
      spellFocusSchool: feats.includes("spell-focus") ? spellFocusSchool || undefined : undefined,
      skillFocusId: feats.includes("skill-focus") ? skillFocusId || undefined : undefined,
      divineMetamagicFeatId: feats.includes("divine-metamagic")
        ? effectiveDivineMetamagicId || undefined
        : undefined,
    };
    const errors = validateBuild(build);
    if (errors.length) {
      setError(errors[0]);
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

  const foldedSkillQuery = skillQuery
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  const visibleSkills = SKILLS.filter((skill) => {
    if (skillFilter === "class" && !classSkillSet.has(skill.id)) return false;
    if (!foldedSkillQuery) return true;
    const foldedName = skill.name
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
    return foldedName.includes(foldedSkillQuery) || skill.id.includes(foldedSkillQuery);
  }).slice().sort((a, b) => {
    const aClass = classSkillSet.has(a.id) ? 0 : 1;
    const bClass = classSkillSet.has(b.id) ? 0 : 1;
    return aClass - bClass || a.name.localeCompare(b.name, "pt-BR");
  });
  const foldedDomainQuery = foldSearchText(domainQuery);
  const domainPool: readonly string[] = selectedDeity ? selectedDeity.domains : CLERIC_CORE_DOMAINS;
  const visibleDomains = domainPool.map((id) => getClericDomain(id)).filter((dom): dom is NonNullable<typeof dom> => {
    if (!dom) return false;
    if (!foldedDomainQuery) return true;
    const haystack = foldSearchText(`${dom.name} ${dom.shortName} ${dom.grantedPowerPt} ${dom.notePt ?? ""} ${dom.id}`);
    return haystack.includes(foldedDomainQuery);
  });
  const foldedDeityQuery = foldSearchText(deityQuery);
  const showingFullDeityCatalog = classId === "cleric" || showAllDeities || Boolean(foldedDeityQuery);
  const visibleDeities = DEITIES_CATALOG.filter((deity) => {
    if (foldedDeityQuery) return matchesDeityQuery(deity, deityQuery);
    if (showingFullDeityCatalog) return true;
    return isRecommendedDeityFor(deity, raceId, classId) || deity.id === deityId;
  });
  const showCauseOption =
    classId === "cleric" &&
    (!foldedDeityQuery ||
      foldSearchText("causa ideal filosofia sem divindade especifica livre").includes(foldedDeityQuery));
  const archer = visualRole(tokenId)==="ranger";
  const offer = stepName==="Aparência" && archer ? bowOffer({classId,level,weaponId,armorId,shieldId,bag}) : null;
  const selectedToken = HERO_TOKENS.find((token) => token.id === tokenId);

  return (
    <div className="mx-auto grid max-w-6xl gap-5 px-3 py-6 lg:grid-cols-[minmax(0,1fr)_300px]">
      <section className="rounded-2xl border border-[#3a2a1c] bg-[#221812] p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs uppercase tracking-[0.28em] text-[#c45c26]">Criação de herói · {step + 1} de {steps.length}</p>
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
        <h1 className="mt-2 text-3xl text-[#d4a054]">{stepName}</h1>
        {contextHint && <p className="mt-1.5 text-xs text-[#b9a48a]">{contextHint}</p>}
        <ol className="mt-4 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
          {steps.map((label, index) => {
            const active = index === step;
            const done = index < step;
            return (
              <li key={label}>
                <button
                  type="button"
                  disabled={index > step}
                  aria-current={active ? "step" : undefined}
                  className={`w-full h-full rounded-xl border px-2 py-2 text-left text-xs ${
                    active
                      ? "border-[#c45c26] bg-[#2a1c14] text-[#f3e6d0]"
                      : done
                        ? "border-[#3a2a1c] bg-[#1a120e] text-[#d4a054]"
                        : "border-[#3a2a1c] text-[#b9a48a]"
                  }`}
                  onClick={() => {
                    if (index <= step) {
                      setError(null);
                      setStep(index);
                    }
                  }}
                >
                  <span className="mr-1 opacity-70">{done ? "✓" : index+1}</span>
                  {label}
                </button>
              </li>
            );
          })}
        </ol>

        {stepName === "Identidade" && (
          <div className="mt-6 grid gap-6">
            <label className="grid gap-1 text-sm">
              Nome
              <input
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-2"
                value={name}
                placeholder="Ex.: Lyra Ventoforte"
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <div className="grid gap-1">
              <label className="grid gap-1 text-sm">
                Nível
                <select
                  className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-2 disabled:opacity-60"
                  disabled={lockLevel}
                  value={level}
                  onChange={(e) => applyLevel(Number(e.target.value))}
                >
                  {Array.from({ length: 20 }, (_, index) => index + 1).map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </select>
              </label>
              {levelPointBudget > 0 && (
                <p className="text-xs text-[#b9a48a]">
                  {levelBonusSummary(level, levelPointBudget)}
                </p>
              )}
            </div>
          </div>
        )}
        {stepName === "Raça e classe" && (
          <div className="mt-6 grid gap-6">
            <div>
              <p className="mb-2 text-sm text-[#d4a054]">Raça</p>
              <div className="grid gap-2 sm:grid-cols-2">
                {RACES.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`rounded-xl border px-3 py-3 text-left ${
                      raceId === item.id
                        ? "border-[#c45c26] bg-[#2a1c14]"
                        : "border-[#3a2a1c] bg-[#140f0c]"
                    }`}
                    onClick={() => applyRace(item.id)}
                  >
                    <div className="font-medium text-[#f0e2c0]">{item.name}</div>
                    <div className="mt-1 text-xs text-[#b9a48a]">{item.traits.join(" · ")}</div>
                  </button>
                ))}
              </div>
            </div>
            <div>
              <p className="mb-2 text-sm text-[#d4a054]">Classe</p>
              <div className="grid gap-2 sm:grid-cols-2">
                {CLASSES.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`rounded-xl border px-3 py-3 text-left ${
                      classId === item.id
                        ? "border-[#c45c26] bg-[#2a1c14]"
                        : "border-[#3a2a1c] bg-[#140f0c]"
                    }`}
                    onClick={() => applyClass(item.id)}
                  >
                    <div className="font-medium text-[#f0e2c0]">{item.name}</div>
                    <div className="mt-1 text-xs text-[#b9a48a]">
                      d{item.hitDie} · {item.skillPoints} perícias ·{" "}
                      {item.weaponProficiency === "martial" ? "armas marciais" : "armas simples"}
                    </div>
                  </button>
                ))}
              </div>
            </div>
            <div>
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm text-[#d4a054]">Religião e divindade</p>
                <span className="text-xs text-[#b9a48a]">
                  {selectedDeity
                    ? `${selectedDeity.name} (${selectedDeity.alignment})`
                    : isCauseDeity
                      ? "Causa ou Ideal"
                      : classId === "cleric"
                        ? "Obrigatório para Clérigo"
                        : "Opcional · Sem religião"}
                </span>
              </div>
              <p className="mb-3 text-xs text-[#b9a48a]">
                {classId === "cleric"
                  ? "Escolha a divindade patrona do Clérigo (define tendências permitidas a até 1 passo, arma predileta e os domínios disponíveis) ou opte por uma Causa/Ideal."
                  : "Opcional. Escolha uma divindade do panteão D&D 3.5 para a fé do herói ou mantenha sem religião."}
              </p>
              {(selectedDeity || isCauseDeity) && (
                <div className="mb-3 rounded-xl border border-[#c45c26]/70 bg-[#2a1c14] px-3 py-2.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-medium text-[#f3e6d0]">
                        {selectedDeity ? `${selectedDeity.name} — ${selectedDeity.titlePt}` : "Causa ou Ideal (sem divindade específica)"}
                      </span>
                      {selectedDeity && (
                        <span className="ml-2 text-[#d4a054]">
                          {ALIGNMENT_LABEL[selectedDeity.alignment]} · Arma predileta: {selectedDeity.favoredWeaponPt}
                        </span>
                      )}
                    </div>
                    {classId !== "cleric" && (
                      <button
                        type="button"
                        onClick={() => applyDeity("")}
                        className="rounded-full border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-0.5 text-[11px] text-[#d4a054] hover:border-[#d4a054]"
                      >
                        Remover religião
                      </button>
                    )}
                  </div>
                  {selectedDeity?.clericNotePt && classId === "cleric" && (
                    <p className="mt-1 text-[11px] text-[#efc383]">{selectedDeity.clericNotePt}</p>
                  )}
                </div>
              )}
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <input
                  type="search"
                  aria-label="Buscar divindade"
                  placeholder="Buscar divindade, título, domínio ou arma (ex.: Pelor, Sol, Maça)..."
                  value={deityQuery}
                  onChange={(e) => setDeityQuery(e.target.value)}
                  className="min-w-[12rem] flex-1 rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-2 text-sm text-[#f3e6d0]"
                />
                {classId !== "cleric" && !foldedDeityQuery && (
                  <button
                    type="button"
                    onClick={() => setShowAllDeities((value) => !value)}
                    className="rounded-full border border-[#3a2a1c] bg-[#140f0c] px-3 py-2 text-xs text-[#d4a054] hover:border-[#d4a054]"
                  >
                    {showAllDeities
                      ? "Mostrar recomendadas"
                      : `Ver todas (${DEITIES_CATALOG.length})`}
                  </button>
                )}
              </div>
              <div className="grid max-h-80 gap-2 overflow-auto pr-1 sm:grid-cols-2">
                {classId !== "cleric" && !foldedDeityQuery && (
                  <button
                    type="button"
                    aria-pressed={!deityId}
                    className={`rounded-xl border px-3 py-2.5 text-left ${
                      !deityId
                        ? "border-[#c45c26] bg-[#2a1c14]"
                        : "border-[#3a2a1c] bg-[#140f0c] hover:border-[#d4a054]/60"
                    }`}
                    onClick={() => applyDeity("")}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium text-[#f0e2c0]">Sem religião</span>
                      {!deityId && (
                        <span className="rounded-full bg-[#c45c26] px-2 py-0.5 text-[10px] text-white">
                          escolhida
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-[#b9a48a]">
                      Personagem sem divindade patrona definida.
                    </p>
                  </button>
                )}
                {showCauseOption && (
                  <button
                    type="button"
                    aria-pressed={isCauseDeity}
                    className={`rounded-xl border px-3 py-2.5 text-left ${
                      isCauseDeity
                        ? "border-[#c45c26] bg-[#2a1c14]"
                        : "border-[#3a2a1c] bg-[#140f0c] hover:border-[#d4a054]/60"
                    }`}
                    onClick={() => applyDeity(DEITY_CAUSE_ID)}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium text-[#f0e2c0]">Causa ou Ideal</span>
                      <span className="rounded-full border border-[#3a2a1c] bg-[#1a120e] px-2 py-0.5 text-[10px] text-[#d4a054]">
                        Sem divindade
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-[#b9a48a]">
                      Qualquer tendência e quaisquer 2 domínios básicos compatíveis com a tendência (PHB 3.5).
                    </p>
                  </button>
                )}
                {visibleDeities.map((deity) => {
                  const selected = deityId === deity.id;
                  const raceBlocked = classId === "cleric" ? clericDeityRaceError(deity, raceId) : null;
                  const recommended = isRecommendedDeityFor(deity, raceId, classId);
                  const domainList = deity.domains
                    .map((id) => getClericDomain(id)?.shortName ?? id)
                    .join(", ");
                  return (
                    <button
                      key={deity.id}
                      type="button"
                      disabled={Boolean(raceBlocked)}
                      title={raceBlocked ?? `${deity.name} (${ALIGNMENT_LABEL[deity.alignment]})`}
                      aria-pressed={selected}
                      className={`rounded-xl border px-3 py-2.5 text-left disabled:cursor-not-allowed disabled:opacity-45 ${
                        selected
                          ? "border-[#c45c26] bg-[#2a1c14]"
                          : "border-[#3a2a1c] bg-[#140f0c] hover:border-[#d4a054]/60"
                      }`}
                      onClick={() => applyDeity(deity.id)}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <span className="text-sm font-medium text-[#f0e2c0]">{deity.name}</span>
                        <div className="flex items-center gap-1">
                          <span className="rounded-full border border-[#3a2a1c] bg-[#1a120e] px-2 py-0.5 text-[10px] text-[#d4a054]">
                            {deity.alignment}
                          </span>
                          {recommended && !raceBlocked && (
                            <span className="rounded-full bg-[#362414] px-2 py-0.5 text-[10px] text-[#f5cf82]">
                              típico
                            </span>
                          )}
                          {selected && (
                            <span className="rounded-full bg-[#c45c26] px-2 py-0.5 text-[10px] text-white">
                              escolhida
                            </span>
                          )}
                        </div>
                      </div>
                      <p className="mt-0.5 text-[11px] text-[#d4a054]">
                        {deity.titlePt} · Arma: {deity.favoredWeaponPt}
                      </p>
                      <p className="mt-1 text-xs text-[#b9a48a]">{deity.summaryPt}</p>
                      <p className="mt-1 text-[10px] text-[#9b866e]">
                        Domínios: {domainList}
                      </p>
                      {raceBlocked && deity.clericRaceIds && (
                        <p className="mt-1 text-[10px] text-amber-300/90">
                          Clérigos: somente {formatRaceListPt(deity.clericRaceIds)}
                        </p>
                      )}
                    </button>
                  );
                })}
              </div>
              {visibleDeities.length === 0 && !showCauseOption && (
                <p className="mt-2 text-xs text-[#b9a48a]">
                  Nenhuma divindade encontrada para &ldquo;{deityQuery}&rdquo;.
                </p>
              )}
            </div>
            <div>
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm text-[#d4a054]">Tendência</p>
                {classId === "cleric" && selectedDeity && (
                  <span className="text-xs text-[#b9a48a]">
                    Até 1 passo de {selectedDeity.name} ({selectedDeity.alignment})
                  </span>
                )}
              </div>
              <div className="grid grid-cols-3 gap-2">
                {allowedAlignments.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`rounded-lg border px-2 py-2 text-xs ${
                      alignment === item.id
                        ? "border-[#c45c26] bg-[#2a1c14] text-[#f3e6d0]"
                        : "border-[#3a2a1c] bg-[#140f0c] text-[#b9a48a]"
                    }`}
                    onClick={() => applyAlignment(item.id)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
            {classId === "cleric" && (
              <div>
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm text-[#d4a054]">
                    {selectedDeity ? `Domínios de ${selectedDeity.name}` : "Domínios do Clérigo"}
                  </p>
                  <span className="text-xs text-[#b9a48a]">
                    {activeDomains.length} de 2 escolhidos
                  </span>
                </div>
                {!deityId ? (
                  <p className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] px-3 py-3 text-xs text-[#b9a48a]">
                    Escolha acima uma divindade (ou Causa/Ideal) para liberar os domínios do Clérigo.
                  </p>
                ) : (
                  <>
                    <p className="mb-3 text-xs text-[#b9a48a]">
                      {selectedDeity ? (
                        <>
                          Escolha 2 domínios concedidos por{" "}
                          <strong className="text-[#f0e2c0]">{selectedDeity.name}</strong>. Arma predileta:{" "}
                          <strong className="text-[#f0e2c0]">{selectedDeity.favoredWeaponPt}</strong>.
                          {selectedDeity.id === "pelor" && (
                            <>
                              {" "}
                              Para seguir <strong className="text-[#f0e2c0]">Servo Radiante de Pelor</strong>,
                              inclua o <strong className="text-[#f0e2c0]">Domínio do Sol</strong> e tendência Neutro e Bom.
                            </>
                          )}
                          {selectedDeity.domains.includes("domain:war") && (
                            <>
                              {" "}
                              O <strong className="text-[#f0e2c0]">Domínio da Guerra</strong> concede proficiência
                              e Foco em Arma com {selectedDeity.favoredWeaponPt}.
                            </>
                          )}
                        </>
                      ) : (
                        <>
                          Escolha 2 domínios divinos básicos compatíveis com a tendência{" "}
                          <strong className="text-[#f0e2c0]">{ALIGNMENT_LABEL[alignment]}</strong>. Cada domínio
                          concede um poder especial e libera magias de domínio no grimório (+1 espaço por círculo).
                        </>
                      )}
                    </p>
                    {activeDomains.length > 0 && (
                      <div className="mb-3 flex flex-wrap gap-1.5">
                        {activeDomains.map((domId) => {
                          const def = getClericDomain(domId);
                          return (
                            <button
                              key={domId}
                              type="button"
                              onClick={() => toggleDomain(domId)}
                              className="inline-flex items-center gap-1.5 rounded-full border border-[#c45c26] bg-[#2a1c14] px-2.5 py-1 text-xs text-[#f3e6d0]"
                            >
                              <span>{def?.name ?? domId}</span>
                              <span aria-hidden="true" className="text-[#d4a054]">×</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                    <input
                      type="search"
                      aria-label="Buscar domínio de Clérigo"
                      placeholder="Buscar domínio (ex.: Sol, Cura, Guerra, Conhecimento)..."
                      value={domainQuery}
                      onChange={(e) => setDomainQuery(e.target.value)}
                      className="mb-3 w-full rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-2 text-sm text-[#f3e6d0]"
                    />
                    <div className="grid max-h-72 gap-2 overflow-auto pr-1 sm:grid-cols-2">
                      {visibleDomains.map((dom) => {
                        const selected = activeDomains.includes(dom.id);
                        const alignBlocked = domainAlignmentError(dom.id, alignment);
                        const locked = Boolean(alignBlocked) || (!selected && activeDomains.length >= 2);
                        return (
                          <button
                            key={dom.id}
                            type="button"
                            disabled={locked}
                            title={alignBlocked ?? dom.name}
                            aria-pressed={selected}
                            className={`rounded-xl border px-3 py-2.5 text-left disabled:opacity-40 ${
                              selected
                                ? "border-[#c45c26] bg-[#2a1c14]"
                                : "border-[#3a2a1c] bg-[#140f0c] hover:border-[#d4a054]/60"
                            }`}
                            onClick={() => toggleDomain(dom.id)}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm font-medium text-[#f0e2c0]">{dom.name}</span>
                              {selected && (
                                <span className="rounded-full bg-[#c45c26] px-2 py-0.5 text-[10px] text-white">
                                  escolhido
                                </span>
                              )}
                            </div>
                            <p className="mt-1 text-xs text-[#b9a48a]">{dom.grantedPowerPt}</p>
                            {alignBlocked && (
                              <p className="mt-1 text-[10px] text-amber-300/90">{alignBlocked}</p>
                            )}
                            {!alignBlocked && dom.notePt && (
                              <p className="mt-1 text-[10px] text-[#d4a054]">{dom.notePt}</p>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>
            )}
            {classId === "ranger" && (
              <div>
                <p className="mb-2 text-sm text-[#d4a054]">Inimigo Predileto</p>
                <div className="grid gap-2 sm:grid-cols-3">
                  {FAVORED_ENEMIES.map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      className={`rounded-lg border px-2 py-2 text-xs ${
                        favoredEnemy === id
                          ? "border-[#c45c26] bg-[#2a1c14] text-[#f3e6d0]"
                          : "border-[#3a2a1c] bg-[#140f0c] text-[#b9a48a]"
                      }`}
                      onClick={() => setFavoredEnemy(id)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {stepName === "Atributos" && (
          <div className="mt-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-[#b9a48a]">
                Compra de pontos: restam <strong className="text-[#f3e6d0]">{remaining}</strong> de{" "}
                {pointBuyBudget}.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-2 text-xs text-[#b9a48a]">
                  <span>Campanha</span>
                  <select
                    aria-label="Nível de campanha"
                    className="rounded-full border border-[#3a2a1c] bg-[#140f0c] px-3 py-1 text-xs text-[#f3e6d0] hover:border-[#d4a054] focus:border-[#c45c26] focus:outline-none"
                    value={pointBuyBudget}
                    onChange={(event) =>
                      applyPointBuyBudget(Number(event.target.value) as PointBuyBudget)
                    }
                  >
                    {POINT_BUY_TIERS.map((tier) => (
                      <option key={tier.id} value={tier.points}>
                        {tier.label} · {tier.points} pts
                      </option>
                    ))}
                  </select>
                </label>
                {levelPointBudget > 0 && (
                  <span
                    className={`rounded-full border px-3 py-1 text-xs ${
                      levelBonusRemaining > 0
                        ? "border-[#c45c26] bg-[#2a1c14] text-[#f3e6d0]"
                        : "border-[#3a2a1c] bg-[#140f0c] text-[#d4a054]"
                    }`}
                  >
                    Extras de nível: restam{" "}
                    <strong className={levelBonusRemaining > 0 ? "text-[#efc383]" : "text-[#f3e6d0]"}>
                      {levelBonusRemaining}
                    </strong>{" "}
                    de {levelPointBudget}
                  </span>
                )}
                <button
                  type="button"
                  title={`Aplicar matriz ${Object.values(pointBuyPreset.scores).join(", ")}`}
                  className="rounded-full border border-[#3a2a1c] px-3 py-1 text-xs text-[#d4a054] hover:border-[#d4a054]"
                  onClick={() => assignScores(pointBuyPreset.scores)}
                >
                  {pointBuyPreset.label}
                </button>
              </div>
            </div>
            {levelPointBudget > 0 ? (
              <div className="space-y-1.5">
                <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_220px]">
                  <div className="h-2 overflow-hidden rounded-full bg-[#140f0c]">
                    <div
                      className="h-full bg-[#c45c26]"
                      style={{ width: `${Math.min(100, (spent / pointBuyBudget) * 100)}%` }}
                    />
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-[#140f0c]">
                    <div
                      className="h-full bg-[#d4a054]"
                      style={{ width: `${Math.min(100, (levelBonusSpent / levelPointBudget) * 100)}%` }}
                    />
                  </div>
                </div>
                <p className="text-xs text-[#b9a48a]">
                  {levelBonusSummary(level, levelPointBudget)}
                </p>
              </div>
            ) : (
              <div className="h-2 overflow-hidden rounded-full bg-[#140f0c]">
                <div
                  className="h-full bg-[#c45c26]"
                  style={{ width: `${Math.min(100, (spent / pointBuyBudget) * 100)}%` }}
                />
              </div>
            )}
            {levelPointBudget > 0 && (
              <div className="hidden items-center justify-between px-3 text-[10px] uppercase tracking-wider text-[#b9a48a] sm:flex">
                <span>Atributo</span>
                <div className="flex items-center gap-3">
                  <span className="w-[120px] text-center">Compra (base)</span>
                  <span className="w-[128px] text-center">Extra de nível</span>
                  <span className="w-14 text-right">Final</span>
                </div>
              </div>
            )}
            <div className="grid gap-3">
              {ABILITIES.map((ability) => {
                const score = scores[ability.id];
                const racial = race.abilityMods[ability.id] ?? 0;
                const levelBonus = levelBonuses[ability.id];
                const finalScore = score + racial + levelBonus;
                const canDecreaseBase = score > 8;
                const canIncreaseBase =
                  score < 18 && POINT_BUY_COST[score + 1] - POINT_BUY_COST[score] <= remaining;
                const canDecreaseLevel = levelBonus > 0;
                const canIncreaseLevel = levelBonusRemaining > 0;
                return (
                  <div
                    key={ability.id}
                    className={`flex gap-3 rounded-xl border border-[#3a2a1c] bg-[#140f0c] px-3 py-3 ${
                      levelPointBudget > 0
                        ? "flex-col sm:flex-row sm:items-center sm:justify-between"
                        : "items-center justify-between"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm text-[#f0e2c0]">{ability.label}</span>
                        {levelPointBudget > 0 && racial !== 0 && (
                          <span className="rounded-full bg-[#2a1c14] px-2 py-0.5 text-[10px] text-[#d4a054]">
                            raça {formatSigned(racial)}
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-[#b9a48a]">{ability.hint}</div>
                    </div>
                    {levelPointBudget > 0 ? (
                      <div className="flex flex-wrap items-center justify-between gap-3 sm:justify-end">
                        <div className="flex w-[120px] items-center justify-between gap-1.5">
                          <button
                            type="button"
                            aria-label={`Diminuir ${ability.label} base`}
                            disabled={!canDecreaseBase}
                            className="h-8 w-8 rounded-lg bg-[#3a2a1c] disabled:opacity-30"
                            onClick={() => bump(ability.id, -1)}
                          >
                            −
                          </button>
                          <div className="w-11 text-center">
                            <div className="text-base text-[#f3e6d0]">{score}</div>
                            <div className="text-[10px] text-[#b9a48a]">
                              {POINT_BUY_COST[score]} pt
                            </div>
                          </div>
                          <button
                            type="button"
                            aria-label={`Aumentar ${ability.label} base`}
                            disabled={!canIncreaseBase}
                            className="h-8 w-8 rounded-lg bg-[#3a2a1c] disabled:opacity-30"
                            onClick={() => bump(ability.id, 1)}
                          >
                            +
                          </button>
                        </div>

                        <div
                          className={`flex w-[128px] items-center justify-between gap-1.5 rounded-lg border px-2 py-1 ${
                            levelBonus > 0
                              ? "border-[#c45c26] bg-[#2a1c14]"
                              : "border-[#3a2a1c] bg-[#1a120e]"
                          }`}
                        >
                          <button
                            type="button"
                            aria-label={`Remover ponto extra de nível em ${ability.label}`}
                            disabled={!canDecreaseLevel}
                            className="h-7 w-7 rounded-md bg-[#3a2a1c] text-xs disabled:opacity-30"
                            onClick={() => bumpLevelBonus(ability.id, -1)}
                          >
                            −
                          </button>
                          <div className="w-11 text-center">
                            <div
                              className={`text-sm font-medium ${
                                levelBonus > 0 ? "text-[#efc383]" : "text-[#b9a48a]"
                              }`}
                            >
                              +{levelBonus}
                            </div>
                            <div className="text-[10px] text-[#b9a48a]">nível</div>
                          </div>
                          <button
                            type="button"
                            aria-label={`Adicionar ponto extra de nível em ${ability.label}`}
                            disabled={!canIncreaseLevel}
                            className="h-7 w-7 rounded-md bg-[#3a2a1c] text-xs disabled:opacity-30"
                            onClick={() => bumpLevelBonus(ability.id, 1)}
                          >
                            +
                          </button>
                        </div>

                        <div className="w-14 text-right">
                          <div className="text-lg font-medium text-[#f3e6d0]">{finalScore}</div>
                          <div className="text-xs text-[#d4a054]">{formatMod(finalScore)}</div>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          aria-label={`Diminuir ${ability.label}`}
                          disabled={!canDecreaseBase}
                          className="h-8 w-8 rounded-lg bg-[#3a2a1c] disabled:opacity-30"
                          onClick={() => bump(ability.id, -1)}
                        >
                          −
                        </button>
                        <div className="w-16 text-center">
                          <div className="text-lg text-[#f3e6d0]">{score}</div>
                          <div className="text-xs text-[#d4a054]">
                            {formatMod(finalScore)}
                            {racial !== 0 ? ` (${racial > 0 ? "+" : ""}${racial})` : ""}
                          </div>
                        </div>
                        <button
                          type="button"
                          aria-label={`Aumentar ${ability.label}`}
                          disabled={!canIncreaseBase}
                          className="h-8 w-8 rounded-lg bg-[#3a2a1c] disabled:opacity-30"
                          onClick={() => bump(ability.id, 1)}
                        >
                          +
                        </button>
                        <span className="w-10 text-right text-xs text-[#b9a48a]">
                          {POINT_BUY_COST[score]} pt
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {stepName === "Perícias e talentos" && (
          <div className="mt-6 grid gap-5">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] px-3 py-3">
                <div className="flex items-center justify-between text-xs text-[#b9a48a]">
                  <span>Talentos</span>
                  <span>
                    {feats.length} de {featSlots}
                  </span>
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#221812]">
                  <div
                    className="h-full bg-[#c45c26]"
                    style={{ width: `${Math.min(100, (feats.length / featSlots) * 100)}%` }}
                  />
                </div>
              </div>
              <div className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] px-3 py-3">
                <div className="flex items-center justify-between text-xs text-[#b9a48a]">
                  <span>Graduações</span>
                  <span>
                    {ranksLeft} de {skillBudget} restantes
                  </span>
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#221812]">
                  <div
                    className="h-full bg-[#c45c26]"
                    style={{ width: `${Math.min(100, (ranksUsed / Math.max(1, skillBudget)) * 100)}%` }}
                  />
                </div>
              </div>
            </div>

            <div className="flex gap-2 lg:hidden">
              <button
                type="button"
                className={`rounded-full px-3 py-1 text-xs ${
                  buildPane === "feats" ? "bg-[#c45c26] text-white" : "border border-[#3a2a1c] text-[#b9a48a]"
                }`}
                onClick={() => setBuildPane("feats")}
              >
                Talentos
              </button>
              <button
                type="button"
                className={`rounded-full px-3 py-1 text-xs ${
                  buildPane === "skills" ? "bg-[#c45c26] text-white" : "border border-[#3a2a1c] text-[#b9a48a]"
                }`}
                onClick={() => setBuildPane("skills")}
              >
                Perícias
              </button>
            </div>

            <div className="grid gap-6 lg:grid-cols-2">
              <div className={buildPane === "feats" ? "" : "hidden lg:block"}>
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="text-[#d4a054]">Talentos</h3>
                  <span className="text-xs text-[#b9a48a]">
                    {featSlots - feats.length > 0
                      ? `faltam ${featSlots - feats.length}`
                      : "completo"}
                  </span>
                </div>
                <p className="mb-3 text-xs text-[#b9a48a]">
                  Escolha {featSlots} talento{featSlots > 1 ? "s" : ""}
                  {race.bonusFeat ? ". Esta raça concede um talento extra" : ""}
                  {cls.bonusFeatLevels.includes(1) ? `. ${cls.name} ganha um talento extra no 1º nível` : ""}
                  .
                </p>
                <input
                  className="mb-3 w-full rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-2 text-sm text-[#f3e6d0]"
                  placeholder="Buscar talento"
                  value={featQuery}
                  onChange={(event) => setFeatQuery(event.target.value)}
                />
                <div className="space-y-2">
                  {selectableFeats({ feats })
                    .filter((feat) => matchesFeatQuery(feat, featQuery))
                    .map((feat) => {
                    const selected = feats.includes(feat.id);
                    const draft = {
                      id: "draft",
                      name: name || "Prévia",
                      raceId,
                      classId,
                      level,
                      levelScores,
                      alignment,
                      baseScores: scores,
                      skillRanks,
                      feats,
                      weaponId,
                      armorId,
                      shieldId,
                      spells,
                      xp: 0,
                      weaponFocusId: weaponFocusId || undefined,
                      spellFocusSchool: spellFocusSchool || undefined,
                      skillFocusId: skillFocusId || undefined,
                      divineMetamagicFeatId: effectiveDivineMetamagicId || undefined,
                    };
                    const blocked = !selected ? featBlockReason(draft, feat.id, feats) : null;
                    const locked = Boolean(blocked) || (!selected && feats.length >= featSlots);
                    const count = feats.filter((item) => item === feat.id).length;
                    const stackable = isStackableFeat(feat.id);
                    return (
                      <div key={feat.id} className="flex items-stretch gap-2">
                        <button
                          type="button"
                          disabled={locked}
                          className={`w-full h-full rounded-xl border px-3 py-3 text-left ${
                            selected
                              ? "border-[#c45c26] bg-[#2a1c14]"
                              : "border-[#3a2a1c] bg-[#140f0c]"
                          } disabled:opacity-40`}
                          onClick={() => toggleFeat(feat.id)}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="text-sm text-[#f0e2c0]">
                              {feat.name}
                              {count > 1 ? ` ×${count}` : ""}
                            </div>
                            {selected && (
                              <span className="rounded-full bg-[#c45c26] px-2 py-0.5 text-[10px] text-white">
                                escolhido
                              </span>
                            )}
                          </div>
                          <div className="mt-1 text-xs text-[#b9a48a]">{blocked ?? feat.summary}</div>
                          {feat.effect === "sheet" && (
                            <div className="mt-1 text-[10px] text-[#d4a054]">vale só na ficha</div>
                          )}
                        </button>
                        {stackable && count > 0 && (
                          <button
                            type="button"
                            aria-label={`Remover uma cópia de ${feat.name}`}
                            className="shrink-0 rounded-xl border border-[#3a2a1c] bg-[#140f0c] px-3 text-xs text-[#d4a054] hover:border-[#c45c26]"
                            onClick={() => removeOneFeat(feat.id)}
                          >
                            −1
                          </button>
                        )}
                      </div>
                    );
                  })}
                  <div className="mt-3">
                    <FeatChoices
                      classId={classId}
                      feats={feats}
                      weaponFocusId={weaponFocusId}
                      spellFocusSchool={spellFocusSchool}
                      skillFocusId={skillFocusId}
                      divineMetamagicFeatId={effectiveDivineMetamagicId}
                      onChange={(next) => {
                        if (next.weaponFocusId !== undefined) setWeaponFocusId(next.weaponFocusId);
                        if (next.spellFocusSchool !== undefined) setSpellFocusSchool(next.spellFocusSchool);
                        if (next.skillFocusId !== undefined) setSkillFocusId(next.skillFocusId);
                        if (next.divineMetamagicFeatId !== undefined) {
                          setDivineMetamagicFeatId(next.divineMetamagicFeatId);
                        }
                      }}
                    />
                  </div>
                </div>
              </div>

              <div className={buildPane === "skills" ? "" : "hidden lg:block"}>
                <div className="mb-3 flex items-center justify-between gap-2">
                  <h3 className="text-[#d4a054]">Perícias</h3>
                  <span className="text-xs text-[#b9a48a]">1 graduação = 1 ponto</span>
                </div>
                <input
                  className="mb-3 w-full rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-2 text-sm"
                  value={skillQuery}
                  placeholder="Buscar perícia"
                  onChange={(e) => setSkillQuery(e.target.value)}
                />
                <div className="mb-3 flex gap-2">
                  <button
                    type="button"
                    className={`rounded-full px-3 py-1 text-xs ${
                      skillFilter === "all" ? "bg-[#c45c26] text-white" : "border border-[#3a2a1c] text-[#b9a48a]"
                    }`}
                    onClick={() => setSkillFilter("all")}
                  >
                    Todas
                  </button>
                  <button
                    type="button"
                    className={`rounded-full px-3 py-1 text-xs ${
                      skillFilter === "class" ? "bg-[#c45c26] text-white" : "border border-[#3a2a1c] text-[#b9a48a]"
                    }`}
                    onClick={() => setSkillFilter("class")}
                  >
                    De classe
                  </button>
                </div>
                <div className="max-h-[28rem] space-y-2 overflow-auto pr-1">
                  {visibleSkills.map((skill) => {
                    const classSkill = classSkillSet.has(skill.id);
                    const ranks = skillRanks[skill.id] ?? 0;
                    const max = maxSkillRanks(level, classSkill);
                    const abilityScore = preview?.scores[skill.ability] ?? scores[skill.ability];
                    const total = ranks + abilityModifier(abilityScore);
                    return (
                      <div
                        key={skill.id}
                        className="flex items-center justify-between gap-3 rounded-xl border border-[#3a2a1c] bg-[#140f0c] px-3 py-2"
                      >
                        <div>
                          <div className="text-sm text-[#f0e2c0]">
                            {skill.name}
                            {classSkill && (
                              <span className="ml-2 rounded-full bg-[#2a1c14] px-2 py-0.5 text-[10px] text-[#d4a054]">
                                classe
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-[#b9a48a]">
                            {ABILITY_LABEL[skill.ability]} · máx. {max} · total {formatSigned(total)}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            className="h-7 w-7 rounded bg-[#3a2a1c] disabled:opacity-30"
                            disabled={ranks <= 0}
                            onClick={() => changeSkill(skill.id, -1)}
                          >
                            −
                          </button>
                          <span className="w-6 text-center">{ranks}</span>
                          <button
                            type="button"
                            className="h-7 w-7 rounded bg-[#3a2a1c] disabled:opacity-30"
                            disabled={ranks >= max || ranksLeft <= 0}
                            onClick={() => changeSkill(skill.id, 1)}
                          >
                            +
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}

        {stepName === "Equipamento" && (
          <div className="mt-6">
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
                if (!tokenTouched) setTokenId(suggestedTokenForWeapon(next.weaponId, classId));
              }}
            />
          </div>
        )}

        {stepName === "Magias" && (
          <div className="mt-6 space-y-4">
            <p className="text-sm text-[#b9a48a]">
              {cls.casting === "spontaneous"
                ? "Escolha as magias conhecidas. Cada conjuração gasta um espaço daquele nível."
                : "Preencha os espaços do dia. A mesma magia pode ocupar mais de um espaço."}
            </p>
            {spellBudget.map((count, slotLevel) => {
              if (!count) return null;
              const options = SPELLS.filter((spell) => {
                if (!spell.classes.includes(classId as "wizard" | "sorcerer" | "cleric")) return false;
                return cls.casting === "spontaneous" ? spell.level === slotLevel : spell.level <= slotLevel;
              });
              const assigned = cls.casting === "prepared" ? assignPreparedSlots(spells, spellBudget) : null;
              const chosen = assigned
                ? assigned[slotLevel] ?? []
                : spells.filter((id) => getSpell(id).level === slotLevel);
              return (
                <div key={slotLevel}>
                  <p className="mb-2 text-sm text-[#d4a054]">
                    {slotLevel === 0 ? "Truques" : `${slotLevel}º nível`} · {chosen.length}/{count}
                  </p>
                  <div className="grid gap-2">
                    {options.map((spell) => {
                      const copies = chosen.filter((id) => id === spell.id).length;
                      return (
                        <div
                          key={spell.id}
                          className="flex items-center justify-between gap-3 rounded-xl border border-[#3a2a1c] bg-[#140f0c] px-3 py-2"
                        >
                          <div>
                            <div className="text-sm text-[#f0e2c0]">{spell.name}</div>
                            <div className="text-xs text-[#b9a48a]">{spell.description}</div>
                          </div>
                          <div className="flex items-center gap-2">
                            {copies > 0 && <span className="text-sm text-[#d4a054]">{copies}</span>}
                            <button
                              type="button"
                              className="rounded-lg bg-[#3a2a1c] px-2 py-1 text-sm"
                              onClick={() => {
                                const index = spells.lastIndexOf(spell.id);
                                if (index < 0) return;
                                setSpellsTouched(true);
                                setSpells(spells.filter((_, item) => item !== index));
                              }}
                            >
                              −
                            </button>
                            <button
                              type="button"
                              className="rounded-lg bg-[#c45c26] px-2 py-1 text-sm text-white"
                              onClick={() => {
                                if (chosen.length >= count) return;
                                if (cls.casting === "spontaneous" && copies > 0) return;
                                setSpellsTouched(true);
                                setSpells([...spells, spell.id]);
                              }}
                            >
                              +
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {stepName === "Aparência" && (
          <div className="mt-6 grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
            <div className="min-w-0">
              <p className="mb-2 text-sm text-[#efc383]">{selectedToken?.label}</p>
              <TokenPreview choosing suggestedBow={offer?.weaponId} classId={classId} spells={spells} tokenId={tokenId} weaponId={weaponId} shield={Boolean(shieldId && shieldId !== "none")} />
              {offer ? (
                <div className="mt-3 rounded-xl border border-[#64472c] bg-[#1a120e] p-3 text-xs text-[#dec6a4]">
                  <p>{offer.owned ? "O arco vem da mochila. O equipamento substituído vai para ela." : `A troca retira ${getCatalogItem(weaponId)?.name}${shieldId && shieldId!=="none" ? " e "+getCatalogItem(shieldId)?.name : ""} da compra.`} Sobram {formatCp(offer.left)} após a troca.</p>
                  <button type="button" className="mt-2 rounded-lg bg-[#efbc71] px-3 py-2 font-semibold text-[#29190e]" onClick={()=>{
                    setWeaponId(offer.weaponId);
                    setShieldId(null);
                    setBag(offer.bag);
                  }}>Equipar {getCatalogItem(offer.weaponId)?.name} na ficha</button>
                </div>
              ) : <p className="mt-2 text-xs text-[#c9af8c]">{archer && !["longbow","shortbow"].includes(getCatalogItem(weaponId)?.baseId??weaponId) ? "Confira a classe e o orçamento em Equipamento para usar um arco." : "A miniatura define o visual. Em combate vale o equipamento da ficha."}</p>}
            </div>
            <HeroPicker value={tokenId} role={classId} weapon={weaponId} onChange={id=>{setTokenId(id);setTokenTouched(true)}} />
          </div>
        )}

        {stepName === "Revisão" && preview && (
          <div className="mt-6 grid gap-3">
            <p className="text-sm text-[#efc383]">Em combate · {preview.weapon.name}{shieldId && shieldId!=="none" ? " + "+getCatalogItem(shieldId)?.name : ""}</p>
            {archer && !["longbow","shortbow"].includes(getCatalogItem(weaponId)?.baseId??weaponId) && (
              <p className="text-sm text-[#e1cbac]">A ficha ainda está sem arco. Volte a Aparência para conferir a troca ou ajuste o equipamento.</p>
            )}
            <TokenPreview classId={classId} spells={spells} tokenId={tokenId} weaponId={weaponId} shield={Boolean(shieldId && shieldId !== "none")} />
            <h2 className="text-xl text-[#efc383]">{name.trim()}</h2>
            <p>{preview.race.name} · {preview.cls.name} · Nível {level}</p>
            {(selectedDeity || isCauseDeity) && (
              <p className="text-sm text-[#d4a054]">
                Religião:{" "}
                {selectedDeity
                  ? `${selectedDeity.name} (${selectedDeity.titlePt} · Arma predileta: ${selectedDeity.favoredWeaponPt})`
                  : "Causa ou Ideal (sem divindade específica)"}
              </p>
            )}
            {activeDomains.length > 0 && (
              <p className="text-sm text-[#d4a054]">
                Domínios: {activeDomains.map((id) => getClericDomain(id)?.name ?? id).join(" · ")}
              </p>
            )}
            <p>{preview.weapon.name} · {preview.armor.name} · {selectedToken?.label}</p>
            <p className="text-xs text-[#b9a48a]">
              Compra de pontos: {pointBuyTier.label} · {pointBuyBudget} pontos
            </p>
            <p className="text-sm text-[#c9af8c]">Confira a ficha e volte à etapa desejada para fazer ajustes.</p>
          </div>
        )}
        {error && <p className="mt-4 text-sm text-red-400">{error}</p>}
        <div className="mt-8 flex justify-between">
          <button
            type="button"
            className="rounded-full border border-[#3a2a1c] px-4 py-2 text-sm disabled:opacity-40"
            disabled={step === 0}
            onClick={() => {
              setError(null);
              setStep((value) => value - 1);
            }}
          >
            Voltar
          </button>
          {step < steps.length - 1 ? (
            <button
              type="button"
              className="rounded-full bg-[#c45c26] px-4 py-2 text-sm text-white"
              onClick={goNext}
            >
              Continuar
            </button>
          ) : (
            <button
              type="button"
              disabled={saving}
              className="rounded-full bg-[#c45c26] px-4 py-2 text-sm text-white disabled:opacity-50"
              onClick={() => void save()}
            >
              {saving ? "Salvando..." : submitLabel}
            </button>
          )}
        </div>
      </section>

      <aside className="h-fit rounded-2xl border border-[#3a2a1c] bg-[#1a120e] p-5 text-sm lg:sticky lg:top-6">
        <h2 className="text-[#d4a054]">Ficha prévia</h2>
        {preview ? (
          <div className="mt-3 space-y-3 text-[#b9a48a]">
            <p className="text-base text-[#f3e6d0]">{name.trim() || "Sem nome"}</p>
            <p>
              {preview.race.name} {preview.cls.name} {level} ·{" "}
              {ALIGNMENTS.find((item) => item.id === alignment)?.label}
            </p>
            {(selectedDeity || isCauseDeity) && (
              <p className="text-xs text-[#d4a054]">
                {selectedDeity
                  ? `Divindade: ${selectedDeity.name} (${selectedDeity.alignment}) · ${selectedDeity.favoredWeaponPt}`
                  : "Religião: Causa ou Ideal"}
              </p>
            )}
            {activeDomains.length > 0 && (
              <p className="text-xs text-[#d4a054]">
                Domínios: {activeDomains.map((id) => getClericDomain(id)?.shortName ?? id).join(" · ")}
              </p>
            )}
            <ul className="grid grid-cols-2 gap-2">
              <li className="rounded-lg bg-[#140f0c] px-2 py-2">PV {preview.hp}</li>
              <li className="rounded-lg bg-[#140f0c] px-2 py-2">CA {preview.ac}</li>
              <li className="rounded-lg bg-[#140f0c] px-2 py-2">BBA +{preview.bab}</li>
              <li className="rounded-lg bg-[#140f0c] px-2 py-2">
                {preview.weapon.name}
              </li>
            </ul>
            <div className="grid grid-cols-3 gap-2 text-center">
              {ABILITIES.map((ability) => (
                <div key={ability.id} className="rounded-lg bg-[#140f0c] px-1 py-2">
                  <div className="text-[10px] uppercase tracking-wider">{ability.label}</div>
                  <div className="text-[#f3e6d0]">{preview.scores[ability.id]}</div>
                  <div className="text-xs text-[#d4a054]">{formatMod(preview.scores[ability.id])}</div>
                </div>
              ))}
            </div>
            <p>
              {preview.armor.name}
              {preview.shield.id !== "none" ? ` · ${preview.shield.name}` : ""}
            </p>
            {feats.length > 0 && (
              <p>
                Talentos:{" "}
                {Array.from(
                  feats.reduce((map, id) => map.set(id, (map.get(id) ?? 0) + 1), new Map<string, number>()),
                )
                  .map(([id, count]) => {
                    const base = FEATS.find((feat) => feat.id === id)?.name ?? id;
                    const suffix =
                      id === "divine-metamagic" && effectiveDivineMetamagicId
                        ? ` (${FEATS.find((feat) => feat.id === effectiveDivineMetamagicId)?.name ?? effectiveDivineMetamagicId})`
                        : "";
                    return `${base}${count > 1 ? ` ×${count}` : ""}${suffix}`;
                  })
                  .join(", ")}
              </p>
            )}
            {preview.turnUndeadPerDay !== undefined && (
              <p>Expulsões/dia: {preview.turnUndeadPerDay}</p>
            )}
            {preview.greaterTurningPerDay !== undefined && (
              <p>Expulsões Maiores/dia: {preview.greaterTurningPerDay}</p>
            )}
            {selectedToken && <p>Token: {selectedToken.label}</p>}
            <p>
              Perícias: {ranksUsed} de {skillBudget} graduações
            </p>
          </div>
        ) : (
          <p className="mt-3 text-[#b9a48a]">Complete a compra de pontos.</p>
        )}
      </aside>
    </div>
  );
}
