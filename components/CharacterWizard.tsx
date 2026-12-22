"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ARMORS,
  CLASSES,
  FEATS,
  RACES,
  SHIELDS,
  SKILLS,
  WEAPONS,
} from "@/lib/data/srd";
import {
  POINT_BUY_BUDGET,
  defaultSpellsForClass,
  spellSlotsFor,
  spellsKnownFor,
  summarizeBuild,
  validateBuild,
} from "@/lib/game/build-character";
import { featBlockReason, featSlotsFor } from "@/lib/game/feats";
import { POINT_BUY_COST, abilityModifier, applyRacialScores, pointBuyTotal } from "@/lib/rules/character";
import { SPELLS, getSpell } from "@/lib/rules/spells/catalog";
import type { Ability, AbilityScores, Alignment, CharacterBuild } from "@/lib/rules/types";
import { ABILITIES, ABILITY_LABEL, ALIGNMENTS, formatSigned } from "@/lib/game/labels";
import { upsertCharacter } from "@/lib/client/characters";
import {
  HERO_TOKENS,
  defaultTokenForClass,
  suggestedTokenForWeapon,
} from "@/lib/minis/kaykit";
import { TokenPreview } from "./TokenPreview";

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

function alignmentsFor(classId: string) {
  return ALIGNMENTS.filter((item) => {
    if (classId === "paladin") return item.id === "LB";
    if (classId === "barbarian") return !item.id.startsWith("L");
    return true;
  });
}
const TOKEN_GROUPS: { title: string; ids: string[] }[] = [
  {
    title: "DVinte",
    ids: ["dvinte-guerreiro", "dvinte-clerigo", "dvinte-ladino", "dvinte-mago", "dvinte-arqueiro"],
  },
  { title: "Especiais", ids: ["mago-de-safira"] },
  {
    title: "KayKit",
    ids: ["knight", "ranger", "mage", "rogue-unhooded", "rogue-hooded", "barbarian"],
  },
];
const STANDARD_ARRAY: AbilityScores = { str: 15, dex: 14, con: 13, int: 12, wis: 10, cha: 8 };
const CLASS_GEAR: Record<string, { weaponId: string; armorId: string | null; shieldId: string | null }> = {
  fighter: { weaponId: "longsword", armorId: "chainmail", shieldId: "heavy-steel" },
  cleric: { weaponId: "mace", armorId: "chainmail", shieldId: "heavy-steel" },
  rogue: { weaponId: "dagger", armorId: "leather", shieldId: null },
  wizard: { weaponId: "quarterstaff", armorId: null, shieldId: null },
  ranger: { weaponId: "longbow", armorId: "leather", shieldId: null },
  barbarian: { weaponId: "battleaxe", armorId: "breastplate", shieldId: null },
  paladin: { weaponId: "longsword", armorId: "chainmail", shieldId: "heavy-steel" },
  sorcerer: { weaponId: "quarterstaff", armorId: null, shieldId: null },
};

const emptyScores: AbilityScores = {
  str: 8,
  dex: 8,
  con: 8,
  int: 8,
  wis: 8,
  cha: 8,
};

function formatMod(score: number): string {
  const mod = abilityModifier(score);
  return mod >= 0 ? `+${mod}` : `${mod}`;
}

function skillSpent(ranks: Record<string, number>): number {
  return Object.values(ranks).reduce((sum, value) => sum + value, 0);
}

function clampSkills(
  ranks: Record<string, number>,
  classId: string,
): Record<string, number> {
  const cls = CLASSES.find((item) => item.id === classId)!;
  const next: Record<string, number> = {};
  for (const [skillId, value] of Object.entries(ranks)) {
    const max = cls.classSkills.includes(skillId) ? 4 : 2;
    if (value > 0) next[skillId] = Math.min(value, max);
  }
  return next;
}

export function CharacterWizard() {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [name, setName] = useState("");
  const [raceId, setRaceId] = useState("human");
  const [classId, setClassId] = useState("fighter");
  const [alignment, setAlignment] = useState<Alignment>("NB");
  const [scores, setScores] = useState<AbilityScores>(emptyScores);
  const [skillRanks, setSkillRanks] = useState<Record<string, number>>({});
  const [feats, setFeats] = useState<string[]>(["toughness"]);
  const [weaponId, setWeaponId] = useState("longsword");
  const [armorId, setArmorId] = useState<string | null>("chainmail");
  const [shieldId, setShieldId] = useState<string | null>("heavy-steel");
  const [spells, setSpells] = useState<string[]>([]);
  const [spellsTouched, setSpellsTouched] = useState(false);
  const [favoredEnemy, setFavoredEnemy] = useState("humanoid");
  const [tokenId, setTokenId] = useState(defaultTokenForClass("fighter"));
  const [tokenTouched, setTokenTouched] = useState(false);
  const [skillFilter, setSkillFilter] = useState<"all" | "class">("all");
  const [skillQuery, setSkillQuery] = useState("");
  const [featQuery, setFeatQuery] = useState("");
  const [buildPane, setBuildPane] = useState<"skills" | "feats">("feats");
  const [error, setError] = useState<string | null>(null);

  const spent = pointBuyTotal(scores);
  const remaining = POINT_BUY_BUDGET - spent;
  const race = RACES.find((item) => item.id === raceId)!;
  const cls = CLASSES.find((item) => item.id === classId)!;
  const featSlots = featSlotsFor(raceId, classId, 1);
  const skillBudget =
    Math.max(1, cls.skillPoints + Math.floor((scores.int - 10) / 2)) * 4 +
    race.extraSkillPoints;
  const ranksUsed = skillSpent(skillRanks);
  const ranksLeft = skillBudget - ranksUsed;
  const steps = cls.casting
    ? ["Identidade", "Atributos", "Perícias", "Equipamento", "Magias", "Token"]
    : ["Identidade", "Atributos", "Perícias", "Equipamento", "Token"];
  const stepName = steps[Math.min(step, steps.length - 1)] ?? "Identidade";
  const finalScores = applyRacialScores(scores, race.abilityMods);
  const spellScore = finalScores[cls.spellAbility ?? "int"];
  const spellBudget =
    cls.casting === "spontaneous"
      ? spellsKnownFor(classId, 1)
      : cls.casting
        ? spellSlotsFor(classId, 1, spellScore)
        : [];
  const allowedAlignments = alignmentsFor(classId);

  const preview = useMemo(() => {
    const build: CharacterBuild = {
      id: "preview",
      name: name || "Prévia",
      raceId,
      classId,
      level: 1,
      alignment,
      baseScores: scores,
      skillRanks,
      feats,
      weaponId,
      armorId,
      shieldId,
      spells,
      favoredEnemy: classId === "ranger" ? favoredEnemy : undefined,
      xp: 0,
      tokenId,
    };
    try {
      return summarizeBuild(build);
    } catch {
      return null;
    }
  }, [name, raceId, classId, alignment, scores, skillRanks, feats, weaponId, armorId, shieldId, tokenId, spells, favoredEnemy]);

  function fillSpells(nextClassId: string, nextScores: AbilityScores, nextRaceId = raceId) {
    const nextClass = CLASSES.find((item) => item.id === nextClassId);
    const nextRace = RACES.find((item) => item.id === nextRaceId);
    if (!nextClass?.casting || !nextRace) {
      setSpells([]);
      return;
    }
    const score = applyRacialScores(nextScores, nextRace.abilityMods)[nextClass.spellAbility ?? "int"];
    setSpells(defaultSpellsForClass(nextClassId, 1, score));
  }

  function applyRace(next: string) {
    setRaceId(next);
    setFeats((current) => current.slice(0, featSlotsFor(next, classId, 1)));
    setSpellsTouched(false);
    fillSpells(classId, scores, next);
  }

  function applyClass(next: string) {
    setClassId(next);
    const gear = CLASS_GEAR[next] ?? CLASS_GEAR.fighter;
    setWeaponId(gear.weaponId);
    setArmorId(gear.armorId);
    setShieldId(gear.shieldId);
    setSkillRanks((current) => clampSkills(current, next));
    setFeats((current) => current.slice(0, featSlotsFor(raceId, next, 1)));
    if (!tokenTouched) setTokenId(suggestedTokenForWeapon(gear.weaponId, next));
    const nextClass = CLASSES.find((item) => item.id === next)!;
    const allowed = alignmentsFor(next);
    setAlignment((current) => (allowed.some((item) => item.id === current) ? current : allowed[0]!.id));
    setSpellsTouched(false);
    fillSpells(next, scores);
    setStep((current) => Math.min(current, nextClass.casting ? 5 : 4));
  }

  function assignScores(next: AbilityScores) {
    setScores(next);
    if (!spellsTouched) fillSpells(classId, next);
  }

  function bump(ability: Ability, delta: number) {
    const next = scores[ability] + delta;
    if (next < 8 || next > 18) return;
    const candidate = { ...scores, [ability]: next };
    if (pointBuyTotal(candidate) > POINT_BUY_BUDGET) return;
    assignScores(candidate);
  }

  function toggleFeat(id: string) {
    setError(null);
    setFeats((current) => {
      const count = current.filter((item) => item === id).length;
      if (id === "toughness" && count > 0 && current.length < featSlots) return [...current, id];
      if (count > 0) {
        const index = current.lastIndexOf(id);
        return current.filter((_, itemIndex) => itemIndex !== index);
      }
      if (current.length >= featSlots) return current;
      return [...current, id];
    });
  }

  function changeSkill(skillId: string, delta: number) {
    const classSkill = cls.classSkills.includes(skillId);
    const max = classSkill ? 4 : 2;
    const current = skillRanks[skillId] ?? 0;
    const next = current + delta;
    if (next < 0 || next > max) return;
    if (delta > 0 && ranksLeft <= 0) return;
    setError(null);
    setSkillRanks({ ...skillRanks, [skillId]: next });
  }

  function spellProblem(): string | null {
    if (!cls.casting) return null;
    const counts = spellBudget.map(() => 0);
    for (const id of spells) {
      const spell = SPELLS.find((item) => item.id === id);
      if (!spell) return "Há uma magia desconhecida.";
      if (spell.level < counts.length) counts[spell.level] += 1;
    }
    if (counts.some((count, level) => count !== (spellBudget[level] ?? 0))) {
      return cls.casting === "spontaneous"
        ? "Escolha as magias conhecidas de cada nível."
        : "Preencha cada espaço de magia do dia.";
    }
    return null;
  }

  function stepError(index: number): string | null {
    const label = steps[index];
    if (label === "Identidade" && !name.trim()) return "Dê um nome ao personagem.";
    if (label === "Atributos" && remaining !== 0) return `A compra de pontos deve somar exatamente ${POINT_BUY_BUDGET}.`;
    if (label === "Perícias" && feats.length < featSlots) {
      return `Escolha ${featSlots} talento${featSlots > 1 ? "s" : ""}.`;
    }
    if (label === "Perícias" && ranksUsed > skillBudget) return "As perícias passaram do limite de graduações.";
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
    const build: CharacterBuild = {
      id: `pc_${Date.now().toString(36)}`,
      name: name.trim(),
      raceId,
      classId,
      level: 1,
      alignment,
      baseScores: scores,
      skillRanks,
      feats,
      weaponId,
      armorId,
      shieldId,
      spells,
      favoredEnemy: classId === "ranger" ? favoredEnemy : undefined,
      xp: 0,
      tokenId,
    };
    const errors = validateBuild(build);
    if (errors.length) {
      setError(errors[0]);
      return;
    }
    try {
      await upsertCharacter(build);
      router.push("/characters");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível salvar o personagem.");
    }
  }

  const visibleSkills = SKILLS.filter((skill) => {
    if (skillFilter === "class" && !cls.classSkills.includes(skill.id)) return false;
    if (!skillQuery.trim()) return true;
    return skill.name.toLocaleLowerCase("pt-BR").includes(skillQuery.trim().toLocaleLowerCase("pt-BR"));
  }).slice().sort((a, b) => {
    const aClass = cls.classSkills.includes(a.id) ? 0 : 1;
    const bClass = cls.classSkills.includes(b.id) ? 0 : 1;
    return aClass - bClass || a.name.localeCompare(b.name, "pt-BR");
  });
  const selectedToken = HERO_TOKENS.find((token) => token.id === tokenId);

  return (
    <div className="mx-auto grid max-w-6xl gap-6 px-6 py-10 lg:grid-cols-[1fr_300px]">
      <section className="rounded-2xl border border-[#3a2a1c] bg-[#221812] p-6">
        <p className="text-xs uppercase tracking-[0.28em] text-[#c45c26]">Criação de herói</p>
        <h1 className="mt-2 text-3xl text-[#d4a054]">Novo personagem</h1>
        <ol className="mt-6 grid grid-cols-2 gap-2 sm:grid-cols-3">
          {steps.map((label, index) => {
            const active = index === step;
            const done = index < step;
            return (
              <li key={label}>
                <button
                  type="button"
                  className={`w-full rounded-xl border px-2 py-2 text-left text-xs ${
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
                  <span className="block text-[10px] uppercase tracking-wider opacity-70">
                    {index + 1}
                  </span>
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
              <p className="mb-2 text-sm text-[#d4a054]">Tendência</p>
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
                    onClick={() => setAlignment(item.id)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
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
                {POINT_BUY_BUDGET}.
              </p>
              <button
                type="button"
                className="rounded-full border border-[#3a2a1c] px-3 py-1 text-xs text-[#d4a054]"
                onClick={() => assignScores(STANDARD_ARRAY)}
              >
                Usar matriz 15–8
              </button>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-[#140f0c]">
              <div
                className="h-full bg-[#c45c26]"
                style={{ width: `${Math.min(100, (spent / POINT_BUY_BUDGET) * 100)}%` }}
              />
            </div>
            <div className="grid gap-3">
              {ABILITIES.map((ability) => {
                const score = scores[ability.id];
                const racial = race.abilityMods[ability.id] ?? 0;
                const finalScore = score + racial;
                return (
                  <div
                    key={ability.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-[#3a2a1c] bg-[#140f0c] px-3 py-3"
                  >
                    <div>
                      <div className="text-sm text-[#f0e2c0]">{ability.label}</div>
                      <div className="text-xs text-[#b9a48a]">{ability.hint}</div>
                    </div>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        className="h-8 w-8 rounded-lg bg-[#3a2a1c]"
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
                        className="h-8 w-8 rounded-lg bg-[#3a2a1c]"
                        onClick={() => bump(ability.id, 1)}
                      >
                        +
                      </button>
                      <span className="w-10 text-right text-xs text-[#b9a48a]">
                        {POINT_BUY_COST[score]} pt
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {stepName === "Perícias" && (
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
                  {FEATS.filter((feat) => feat.name.toLowerCase().includes(featQuery.trim().toLowerCase())).map((feat) => {
                    const selected = feats.includes(feat.id);
                    const draft = {
                      id: "draft",
                      name: name || "Prévia",
                      raceId,
                      classId,
                      level: 1,
                      alignment,
                      baseScores: scores,
                      skillRanks,
                      feats,
                      weaponId,
                      armorId,
                      shieldId,
                      spells,
                      xp: 0,
                    };
                    const blocked = !selected ? featBlockReason(draft, feat.id, feats) : null;
                    const locked = Boolean(blocked) || (!selected && feats.length >= featSlots);
                    const count = feats.filter((item) => item === feat.id).length;
                    return (
                      <button
                        key={feat.id}
                        type="button"
                        disabled={locked}
                        className={`w-full rounded-xl border px-3 py-3 text-left ${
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
                      </button>
                    );
                  })}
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
                    const classSkill = cls.classSkills.includes(skill.id);
                    const ranks = skillRanks[skill.id] ?? 0;
                    const max = classSkill ? 4 : 2;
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
          <div className="mt-6 grid gap-6">
            <div>
              <p className="mb-2 text-sm text-[#d4a054]">Arma</p>
              <div className="grid gap-2 sm:grid-cols-2">
                {WEAPONS.filter(
                  (weapon) =>
                    cls.weaponProficiency === "martial" || weapon.proficiency === "simple",
                ).map((weapon) => (
                  <button
                    key={weapon.id}
                    type="button"
                    className={`rounded-xl border px-3 py-3 text-left ${
                      weaponId === weapon.id
                        ? "border-[#c45c26] bg-[#2a1c14]"
                        : "border-[#3a2a1c] bg-[#140f0c]"
                    }`}
                    onClick={() => {
                      setWeaponId(weapon.id);
                      if (weapon.twoHanded) setShieldId(null);
                      if (!tokenTouched) setTokenId(suggestedTokenForWeapon(weapon.id, classId));
                    }}
                  >
                    <div className="text-sm text-[#f0e2c0]">{weapon.name}</div>
                    <div className="mt-1 text-xs text-[#b9a48a]">
                      {weapon.damageMedium} · {weapon.kind === "ranged" ? "distância" : "corpo a corpo"}
                      {weapon.twoHanded ? " · duas mãos" : ""}
                    </div>
                  </button>
                ))}
              </div>
            </div>
            <div>
              <p className="mb-2 text-sm text-[#d4a054]">Armadura</p>
              <div className="grid gap-2 sm:grid-cols-2">
                {ARMORS.filter((armor) => {
                  if (cls.armorProficiency === "none") return armor.id === "none";
                  if (cls.armorProficiency === "light") return armor.kind === "light";
                  if (cls.armorProficiency === "medium") return armor.kind !== "heavy";
                  return true;
                }).map((armor) => (
                  <button
                    key={armor.id}
                    type="button"
                    className={`rounded-xl border px-3 py-3 text-left ${
                      (armorId ?? "none") === armor.id
                        ? "border-[#c45c26] bg-[#2a1c14]"
                        : "border-[#3a2a1c] bg-[#140f0c]"
                    }`}
                    onClick={() => setArmorId(armor.id === "none" ? null : armor.id)}
                  >
                    <div className="text-sm text-[#f0e2c0]">{armor.name}</div>
                    <div className="mt-1 text-xs text-[#b9a48a]">
                      +{armor.armorBonus} CA
                      {armor.maxDex !== null ? ` · Des máx. +${armor.maxDex}` : ""}
                    </div>
                  </button>
                ))}
              </div>
            </div>
            {cls.shield && WEAPONS.find((weapon) => weapon.id === weaponId)?.twoHanded && (
              <p className="text-sm text-[#b9a48a]">A arma ocupa as duas mãos, então não há espaço para escudo.</p>
            )}
            {cls.shield && !WEAPONS.find((weapon) => weapon.id === weaponId)?.twoHanded && (
              <div>
                <p className="mb-2 text-sm text-[#d4a054]">Escudo</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {SHIELDS.map((shield) => (
                    <button
                      key={shield.id}
                      type="button"
                      className={`rounded-xl border px-3 py-3 text-left ${
                        (shieldId ?? "none") === shield.id
                          ? "border-[#c45c26] bg-[#2a1c14]"
                          : "border-[#3a2a1c] bg-[#140f0c]"
                      }`}
                      onClick={() => setShieldId(shield.id === "none" ? null : shield.id)}
                    >
                      <div className="text-sm text-[#f0e2c0]">{shield.name}</div>
                      <div className="mt-1 text-xs text-[#b9a48a]">+{shield.armorBonus} CA</div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {stepName === "Magias" && (
          <div className="mt-6 space-y-4">
            <p className="text-sm text-[#b9a48a]">
              {cls.casting === "spontaneous"
                ? "Escolha as magias conhecidas. Cada conjuração gasta um espaço daquele nível."
                : "Preencha os espaços do dia. A mesma magia pode ocupar mais de um espaço."}
            </p>
            {spellBudget.map((count, level) => {
              if (!count) return null;
              const options = SPELLS.filter(
                (spell) => spell.level === level && spell.classes.includes(classId as "wizard" | "sorcerer" | "cleric"),
              );
              const chosen = spells.filter((id) => getSpell(id).level === level);
              return (
                <div key={level}>
                  <p className="mb-2 text-sm text-[#d4a054]">
                    {level === 0 ? "Truques" : `${level}º nível`} · {chosen.length}/{count}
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

        {stepName === "Token" && (
          <div className="mt-6 grid gap-4">
            <div className="lg:sticky lg:top-4">
              <div className="mb-2 flex items-center justify-between gap-2">
                <p className="text-sm text-[#d4a054]">{selectedToken?.label ?? "Token"}</p>
                <p className="text-xs text-[#b9a48a]">A miniatura gira na prévia</p>
              </div>
              <TokenPreview
                tokenId={tokenId}
                weaponId={weaponId}
                shield={Boolean(shieldId && shieldId !== "none")}
              />
            </div>
            {TOKEN_GROUPS.map((group) => (
              <div key={group.title}>
                <p className="mb-2 text-sm text-[#d4a054]">{group.title}</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {group.ids.map((id) => {
                    const token = HERO_TOKENS.find((item) => item.id === id);
                    if (!token) return null;
                    const selected = token.id === tokenId;
                    const isDefault = token.id === defaultTokenForClass(classId);
                    const suggested = token.id === suggestedTokenForWeapon(weaponId, classId);
                    return (
                      <button
                        key={token.id}
                        type="button"
                        className={`rounded-xl border px-3 py-3 text-left text-sm ${
                          selected
                            ? "border-[#c45c26] bg-[#2a1c14]"
                            : "border-[#3a2a1c] bg-[#140f0c]"
                        }`}
                        onClick={() => {
                          setTokenId(token.id);
                          setTokenTouched(true);
                        }}
                      >
                        <div className="font-medium text-[#f0e2c0]">{token.label}</div>
                        <div className="mt-1 flex flex-wrap gap-1 text-xs text-[#b9a48a]">
                          {isDefault && <span>padrão da classe</span>}
                          {suggested && (weaponId === "shortbow" || weaponId === "longbow") && token.id !== defaultTokenForClass(classId) && (
                            <span>sugerido para o arco</span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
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
              className="rounded-full bg-[#c45c26] px-4 py-2 text-sm text-white"
              onClick={() => void save()}
            >
              Salvar personagem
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
              {preview.race.name} {preview.cls.name} 1 ·{" "}
              {ALIGNMENTS.find((item) => item.id === alignment)?.label}
            </p>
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
                {feats.map((id) => FEATS.find((feat) => feat.id === id)?.name ?? id).join(", ")}
              </p>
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
