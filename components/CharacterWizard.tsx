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
  summarizeBuild,
  validateBuild,
} from "@/lib/game/build-character";
import { POINT_BUY_COST, pointBuyTotal } from "@/lib/rules/character";
import type { Ability, AbilityScores, Alignment, CharacterBuild } from "@/lib/rules/types";
import { upsertCharacter } from "@/lib/client/characters";

const STEPS = ["Identidade", "Atributos", "Perícias e talentos", "Equipamento"];
const ABILITIES: { id: Ability; label: string }[] = [
  { id: "str", label: "FOR" },
  { id: "dex", label: "DES" },
  { id: "con", label: "CON" },
  { id: "int", label: "INT" },
  { id: "wis", label: "SAB" },
  { id: "cha", label: "CAR" },
];

const emptyScores: AbilityScores = {
  str: 8,
  dex: 8,
  con: 8,
  int: 8,
  wis: 8,
  cha: 8,
};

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
  const [error, setError] = useState<string | null>(null);

  const spent = pointBuyTotal(scores);
  const remaining = POINT_BUY_BUDGET - spent;
  const race = RACES.find((item) => item.id === raceId)!;
  const cls = CLASSES.find((item) => item.id === classId)!;
  const featSlots = 1 + (race.bonusFeat ? 1 : 0) + (cls.bonusFeatLevels.includes(1) ? 1 : 0);
  const skillBudget =
    Math.max(1, cls.skillPoints + Math.floor((scores.int - 10) / 2)) * 4 +
    race.extraSkillPoints;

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
      spells: defaultSpellsForClass(classId, 1),
      xp: 0,
    };
    try {
      return summarizeBuild(build);
    } catch {
      return null;
    }
  }, [name, raceId, classId, alignment, scores, skillRanks, feats, weaponId, armorId, shieldId]);

  function bump(ability: Ability, delta: number) {
    const next = scores[ability] + delta;
    if (next < 8 || next > 18) return;
    const candidate = { ...scores, [ability]: next };
    if (pointBuyTotal(candidate) > POINT_BUY_BUDGET) return;
    setScores(candidate);
  }

  function toggleFeat(id: string) {
    setFeats((current) => {
      if (current.includes(id)) return current.filter((item) => item !== id);
      if (current.length >= featSlots) return current;
      return [...current, id];
    });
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
      spells: defaultSpellsForClass(classId, 1),
      xp: 0,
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

  return (
    <div className="mx-auto grid max-w-6xl gap-6 px-6 py-10 lg:grid-cols-[1fr_280px]">
      <section className="rounded-2xl border border-[#3a2a1c] bg-[#221812] p-6">
        <p className="text-sm text-[#c45c26]">
          Passo {step + 1} de {STEPS.length}: {STEPS[step]}
        </p>
        {step === 0 && (
          <div className="mt-6 grid gap-4">
            <label className="grid gap-1 text-sm">
              Nome
              <input
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-2"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <label className="grid gap-1 text-sm">
              Raça
              <select
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-2"
                value={raceId}
                onChange={(e) => setRaceId(e.target.value)}
              >
                {RACES.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-sm">
              Classe
              <select
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-2"
                value={classId}
                onChange={(e) => setClassId(e.target.value)}
              >
                {CLASSES.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-sm">
              Tendência
              <select
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-2"
                value={alignment}
                onChange={(e) => setAlignment(e.target.value as Alignment)}
              >
                {["LB", "NB", "CB", "LN", "N", "CN", "LM", "NM", "CM"].map((item) => (
                  <option key={item}>{item}</option>
                ))}
              </select>
            </label>
            <p className="text-sm text-[#b9a48a]">{race.traits.join(" · ")}</p>
          </div>
        )}
        {step === 1 && (
          <div className="mt-6 space-y-3">
            <p className="text-sm text-[#b9a48a]">
              Compra de pontos: restam {remaining} de {POINT_BUY_BUDGET}. Custo de 15 ={" "}
              {POINT_BUY_COST[15]}.
            </p>
            {ABILITIES.map((ability) => (
              <div key={ability.id} className="flex items-center justify-between">
                <span>{ability.label}</span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    className="h-8 w-8 rounded bg-[#3a2a1c]"
                    onClick={() => bump(ability.id, -1)}
                  >
                    -
                  </button>
                  <span className="w-8 text-center">{scores[ability.id]}</span>
                  <button
                    type="button"
                    className="h-8 w-8 rounded bg-[#3a2a1c]"
                    onClick={() => bump(ability.id, 1)}
                  >
                    +
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
        {step === 2 && (
          <div className="mt-6 grid gap-6 md:grid-cols-2">
            <div>
              <h3 className="mb-2 text-[#d4a054]">Perícias ({skillBudget} graduações)</h3>
              <div className="max-h-80 space-y-2 overflow-auto pr-2">
                {SKILLS.map((skill) => (
                  <label key={skill.id} className="flex items-center justify-between text-sm">
                    <span>
                      {skill.name}
                      {cls.classSkills.includes(skill.id) ? " *" : ""}
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={4}
                      className="w-16 rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1"
                      value={skillRanks[skill.id] ?? 0}
                      onChange={(e) =>
                        setSkillRanks({
                          ...skillRanks,
                          [skill.id]: Number(e.target.value),
                        })
                      }
                    />
                  </label>
                ))}
              </div>
            </div>
            <div>
              <h3 className="mb-2 text-[#d4a054]">Talentos ({featSlots})</h3>
              <div className="space-y-2">
                {FEATS.map((feat) => (
                  <label key={feat.id} className="flex items-start gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={feats.includes(feat.id)}
                      onChange={() => toggleFeat(feat.id)}
                    />
                    <span>
                      <strong>{feat.name}.</strong> {feat.summary}
                    </span>
                  </label>
                ))}
              </div>
            </div>
          </div>
        )}
        {step === 3 && (
          <div className="mt-6 grid gap-4">
            <label className="grid gap-1 text-sm">
              Arma
              <select
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-2"
                value={weaponId}
                onChange={(e) => setWeaponId(e.target.value)}
              >
                {WEAPONS.filter(
                  (weapon) =>
                    cls.weaponProficiency === "martial" ||
                    weapon.proficiency === "simple",
                ).map((weapon) => (
                  <option key={weapon.id} value={weapon.id}>
                    {weapon.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-sm">
              Armadura
              <select
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-2"
                value={armorId ?? "none"}
                onChange={(e) => setArmorId(e.target.value)}
              >
                {ARMORS.filter((armor) => {
                  if (cls.armorProficiency === "none") return armor.id === "none";
                  if (cls.armorProficiency === "light") return armor.kind === "light";
                  if (cls.armorProficiency === "medium")
                    return armor.kind !== "heavy";
                  return true;
                }).map((armor) => (
                  <option key={armor.id} value={armor.id}>
                    {armor.name}
                  </option>
                ))}
              </select>
            </label>
            {cls.shield && (
              <label className="grid gap-1 text-sm">
                Escudo
                <select
                  className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-2"
                  value={shieldId ?? "none"}
                  onChange={(e) => setShieldId(e.target.value)}
                >
                  {SHIELDS.map((shield) => (
                    <option key={shield.id} value={shield.id}>
                      {shield.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
        )}
        {error && <p className="mt-4 text-sm text-red-400">{error}</p>}
        <div className="mt-8 flex justify-between">
          <button
            type="button"
            className="rounded-full border border-[#3a2a1c] px-4 py-2 text-sm"
            disabled={step === 0}
            onClick={() => setStep((value) => value - 1)}
          >
            Voltar
          </button>
          {step < STEPS.length - 1 ? (
            <button
              type="button"
              className="rounded-full bg-[#c45c26] px-4 py-2 text-sm text-white"
              onClick={() => setStep((value) => value + 1)}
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
      <aside className="rounded-2xl border border-[#3a2a1c] bg-[#1a120e] p-5 text-sm">
        <h2 className="text-[#d4a054]">Ficha prévia</h2>
        {preview ? (
          <ul className="mt-3 space-y-1 text-[#b9a48a]">
            <li>
              {preview.race.name} {preview.cls.name} 1
            </li>
            <li>PV {preview.hp}</li>
            <li>CA {preview.ac}</li>
            <li>BBA +{preview.bab}</li>
            <li>
              FOR {preview.scores.str} DES {preview.scores.dex} CON {preview.scores.con}
            </li>
            <li>
              INT {preview.scores.int} SAB {preview.scores.wis} CAR {preview.scores.cha}
            </li>
          </ul>
        ) : (
          <p className="mt-3 text-[#b9a48a]">Complete a compra de pontos.</p>
        )}
      </aside>
    </div>
  );
}
