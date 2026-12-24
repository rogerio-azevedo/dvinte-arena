"use client";

import { useState } from "react";
import { useCompendium } from "@/components/compendium/CompendiumContext";
import { FeatChoices } from "@/components/sheet/FeatChoices";
import { SKILLS, getClass, getRace } from "@/lib/data/srd";
import {
  RECOMMENDED_FEATS_BY_CLASS,
  featUnlocksMap,
  suggestSkillRanksForClass,
} from "@/lib/game/archetypes";
import { maxSkillRanks } from "@/lib/game/build-character";
import {
  featBlockReason,
  featSlotsFor,
  isStackableFeat,
  matchesFeatQuery,
  selectableFeats,
} from "@/lib/game/feats";
import { ABILITY_LABEL, formatSigned } from "@/lib/game/labels";
import { abilityModifier } from "@/lib/rules/character";
import type { AbilityScores, CharacterBuild } from "@/lib/rules/types";

export function FeatsSkillsStep({
  draft,
  classSkillSet,
  effectiveScores,
  skillBudget,
  ranksUsed,
  feats,
  weaponFocusId,
  spellFocusSchool,
  skillFocusId,
  divineMetamagicFeatId,
  skillRanks,
  onToggleFeat,
  onRemoveOneFeat,
  onFeatChoices,
  onChangeSkill,
  onSetAllSkills,
}: {
  draft: CharacterBuild;
  classSkillSet: Set<string>;
  effectiveScores: AbilityScores;
  skillBudget: number;
  ranksUsed: number;
  feats: string[];
  weaponFocusId: string;
  spellFocusSchool: string;
  skillFocusId: string;
  divineMetamagicFeatId: string;
  skillRanks: Record<string, number>;
  onToggleFeat: (id: string) => void;
  onRemoveOneFeat: (id: string) => void;
  onFeatChoices: (next: {
    weaponFocusId?: string;
    spellFocusSchool?: string;
    skillFocusId?: string;
    divineMetamagicFeatId?: string;
  }) => void;
  onChangeSkill: (skillId: string, delta: number) => void;
  onSetAllSkills: (ranks: Record<string, number>) => void;
}) {
  const { openEntry } = useCompendium();
  const [buildPane, setBuildPane] = useState<"feats" | "skills">("feats");
  const [featQuery, setFeatQuery] = useState("");
  const [featFilter, setFeatFilter] = useState<"all" | "recommended" | "available">("all");
  const [skillQuery, setSkillQuery] = useState("");
  const [skillFilter, setSkillFilter] = useState<"all" | "class" | "trained">("all");

  const race = getRace(draft.raceId);
  const cls = getClass(draft.classId);
  const featSlots = featSlotsFor(draft.raceId, draft.classId, draft.level);
  const ranksLeft = skillBudget - ranksUsed;
  const recommendedSet = new Set(RECOMMENDED_FEATS_BY_CLASS[draft.classId] ?? []);
  const unlocks = featUnlocksMap();

  const visibleFeats = selectableFeats({ feats })
    .filter((feat) => matchesFeatQuery(feat, featQuery))
    .filter((feat) => {
      if (featFilter === "recommended") {
        return recommendedSet.has(feat.id) || feats.includes(feat.id);
      }
      if (featFilter === "available") {
        return feats.includes(feat.id) || featBlockReason(draft, feat.id, feats) === null;
      }
      return true;
    })
    .sort((a, b) => {
      const aSel = feats.includes(a.id) ? 0 : 1;
      const bSel = feats.includes(b.id) ? 0 : 1;
      if (aSel !== bSel) return aSel - bSel;
      const aRec = recommendedSet.has(a.id) ? 0 : 1;
      const bRec = recommendedSet.has(b.id) ? 0 : 1;
      if (aRec !== bRec) return aRec - bRec;
      return a.name.localeCompare(b.name, "pt-BR");
    });

  const foldedSkillQuery = skillQuery
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

  const visibleSkills = SKILLS.filter((skill) => {
    if (skillFilter === "class" && !classSkillSet.has(skill.id)) return false;
    if (skillFilter === "trained" && (skillRanks[skill.id] ?? 0) <= 0) return false;
    if (!foldedSkillQuery) return true;
    const foldedName = skill.name
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
    return foldedName.includes(foldedSkillQuery) || skill.id.includes(foldedSkillQuery);
  })
    .slice()
    .sort((a, b) => {
      const aClass = classSkillSet.has(a.id) ? 0 : 1;
      const bClass = classSkillSet.has(b.id) ? 0 : 1;
      return aClass - bClass || a.name.localeCompare(b.name, "pt-BR");
    });

  return (
    <div className="grid gap-5">
      {/* Barras de progresso */}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] px-3 py-3">
          <div className="flex items-center justify-between text-xs text-[#b9a48a]">
            <span>Talentos</span>
            <span className="font-medium text-[#f3e6d0]">
              {feats.length} de {featSlots}
            </span>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#221812]">
            <div
              className="h-full bg-[#c45c26] transition-all"
              style={{ width: `${Math.min(100, (feats.length / Math.max(1, featSlots)) * 100)}%` }}
            />
          </div>
        </div>
        <div className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] px-3 py-3">
          <div className="flex items-center justify-between text-xs text-[#b9a48a]">
            <span>Graduações de perícia</span>
            <span className="font-medium text-[#f3e6d0]">
              {ranksLeft} de {skillBudget} restantes
            </span>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#221812]">
            <div
              className="h-full bg-[#d4a054] transition-all"
              style={{
                width: `${Math.min(100, (ranksUsed / Math.max(1, skillBudget)) * 100)}%`,
              }}
            />
          </div>
        </div>
      </div>

      {/* Alternador Mobile */}
      <div className="flex gap-2 lg:hidden">
        <button
          type="button"
          className={`rounded-full px-3.5 py-1.5 text-xs ${
            buildPane === "feats"
              ? "bg-[#c45c26] text-white"
              : "border border-[#3a2a1c] text-[#b9a48a]"
          }`}
          onClick={() => setBuildPane("feats")}
        >
          Talentos ({feats.length}/{featSlots})
        </button>
        <button
          type="button"
          className={`rounded-full px-3.5 py-1.5 text-xs ${
            buildPane === "skills"
              ? "bg-[#c45c26] text-white"
              : "border border-[#3a2a1c] text-[#b9a48a]"
          }`}
          onClick={() => setBuildPane("skills")}
        >
          Perícias ({ranksUsed}/{skillBudget})
        </button>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Coluna Talentos */}
        <div className={buildPane === "feats" ? "" : "hidden lg:block"}>
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-sm font-semibold uppercase tracking-wider text-[#d4a054]">
              Talentos
            </h3>
            <span className="text-xs text-[#b9a48a]">
              {featSlots - feats.length > 0 ? `faltam ${featSlots - feats.length}` : "✓ completo"}
            </span>
          </div>
          <p className="mb-2.5 text-xs text-[#b9a48a]">
            Escolha {featSlots} talento{featSlots > 1 ? "s" : ""}
            {race.bonusFeat ? ". Humano concede +1 talento extra" : ""}
            {cls.bonusFeatLevels.includes(1) ? `. ${cls.name} ganha +1 talento no 1º nível` : ""}.
          </p>
          <input
            className="mb-2 w-full rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-2 text-sm text-[#f3e6d0]"
            placeholder="Buscar talento"
            value={featQuery}
            onChange={(event) => setFeatQuery(event.target.value)}
          />
          <div className="mb-3 flex flex-wrap gap-1.5">
            {(
              [
                ["all", "Todos"],
                ["recommended", `Recomendados (${cls.name})`],
                ["available", "Disponíveis"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setFeatFilter(id)}
                className={`rounded-full px-2.5 py-1 text-[11px] ${
                  featFilter === id
                    ? "bg-[#c45c26] text-white"
                    : "border border-[#3a2a1c] text-[#b9a48a]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="mb-3">
            <FeatChoices
              classId={draft.classId}
              feats={feats}
              weaponFocusId={weaponFocusId}
              spellFocusSchool={spellFocusSchool}
              skillFocusId={skillFocusId}
              divineMetamagicFeatId={divineMetamagicFeatId}
              onChange={onFeatChoices}
            />
          </div>

          <div className="max-h-[28rem] space-y-2 overflow-auto pr-1">
            {visibleFeats.map((feat) => {
              const selected = feats.includes(feat.id);
              const blocked = !selected ? featBlockReason(draft, feat.id, feats) : null;
              const locked = Boolean(blocked) || (!selected && feats.length >= featSlots);
              const count = feats.filter((item) => item === feat.id).length;
              const stackable = isStackableFeat(feat.id);
              const recommended = recommendedSet.has(feat.id);
              const leadsTo = unlocks.get(feat.id);

              return (
                <div key={feat.id} className="flex items-stretch gap-1.5">
                  <div
                    className={`flex flex-1 items-stretch rounded-xl border ${
                      selected
                        ? "border-[#c45c26] bg-[#2a1c14]"
                        : "border-[#3a2a1c] bg-[#140f0c]"
                    }`}
                  >
                    <button
                      type="button"
                      disabled={locked}
                      className="flex-1 px-3 py-2.5 text-left disabled:opacity-40"
                      onClick={() => onToggleFeat(feat.id)}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <span className="text-sm font-medium text-[#f0e2c0]">
                          {feat.name}
                          {count > 1 ? ` ×${count}` : ""}
                        </span>
                        <div className="flex items-center gap-1">
                          {recommended && !selected && !blocked && (
                            <span className="rounded-full bg-[#362414] px-2 py-0.5 text-[10px] text-[#f5cf82]">
                              ★ recomendado
                            </span>
                          )}
                          {selected && (
                            <span className="rounded-full bg-[#c45c26] px-2 py-0.5 text-[10px] text-white">
                              escolhido
                            </span>
                          )}
                        </div>
                      </div>
                      <p className="mt-1 text-xs text-[#b9a48a]">{blocked ?? feat.summary}</p>
                      {leadsTo && leadsTo.length > 0 && (
                        <p className="mt-1 text-[10px] text-[#9b866e]">
                          Desbloqueia: {leadsTo.slice(0, 3).join(", ")}
                          {leadsTo.length > 3 ? ` +${leadsTo.length - 3}` : ""}
                        </p>
                      )}
                      {feat.effect === "sheet" && (
                        <span className="mt-1 inline-block text-[10px] text-[#d4a054]">
                          vale na ficha
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      title={`Consultar ${feat.name} no Compêndio`}
                      aria-label={`Consultar ${feat.name} no Compêndio`}
                      onClick={() => openEntry(feat.id, { kind: "feat" })}
                      className="border-l border-[#2a1f16] px-2 text-xs text-[#9b866e] hover:text-[#d4a054]"
                    >
                      ⓘ
                    </button>
                  </div>
                  {stackable && count > 0 && (
                    <button
                      type="button"
                      aria-label={`Remover uma cópia de ${feat.name}`}
                      className="shrink-0 rounded-xl border border-[#3a2a1c] bg-[#140f0c] px-2.5 text-xs text-[#d4a054] hover:border-[#c45c26]"
                      onClick={() => onRemoveOneFeat(feat.id)}
                    >
                      −1
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Coluna Perícias */}
        <div className={buildPane === "skills" ? "" : "hidden lg:block"}>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold uppercase tracking-wider text-[#d4a054]">
              Perícias
            </h3>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  onSetAllSkills(
                    suggestSkillRanksForClass({
                      raceId: draft.raceId,
                      classId: draft.classId,
                      level: draft.level,
                      intScore: effectiveScores.int,
                      domains: draft.domains,
                    }),
                  )
                }
                className="rounded-full border border-[#d4a054]/50 bg-[#2a1c14] px-2.5 py-0.5 text-[11px] text-[#f5cf82] hover:border-[#d4a054]"
              >
                Sugerir para {cls.name}
              </button>
              {ranksUsed > 0 && (
                <button
                  type="button"
                  onClick={() => onSetAllSkills({})}
                  className="text-[11px] text-[#9b866e] hover:text-[#d4a054]"
                >
                  Zerar
                </button>
              )}
            </div>
          </div>
          <p className="mb-2.5 text-xs text-[#b9a48a]">
            1 graduação = 1 ponto · máx. de classe: {draft.level + 3}
          </p>
          <input
            className="mb-2 w-full rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-2 text-sm text-[#f3e6d0]"
            value={skillQuery}
            placeholder="Buscar perícia"
            onChange={(e) => setSkillQuery(e.target.value)}
          />
          <div className="mb-3 flex flex-wrap gap-1.5">
            {(
              [
                ["all", "Todas"],
                ["class", "De classe"],
                ["trained", `Com graduação (${Object.values(skillRanks).filter((v) => v > 0).length})`],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={`rounded-full px-2.5 py-1 text-[11px] ${
                  skillFilter === id
                    ? "bg-[#c45c26] text-white"
                    : "border border-[#3a2a1c] text-[#b9a48a]"
                }`}
                onClick={() => setSkillFilter(id)}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="max-h-[28rem] space-y-2 overflow-auto pr-1">
            {visibleSkills.map((skill) => {
              const classSkill = classSkillSet.has(skill.id);
              const ranks = skillRanks[skill.id] ?? 0;
              const max = maxSkillRanks(draft.level, classSkill);
              const abilityScore = effectiveScores[skill.ability];
              const total = ranks + (skill.noAbilityMod ? 0 : abilityModifier(abilityScore));
              return (
                <div
                  key={skill.id}
                  className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 ${
                    ranks > 0
                      ? "border-[#5c432b] bg-[#1d140e]"
                      : "border-[#3a2a1c] bg-[#140f0c]"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5 text-sm text-[#f0e2c0]">
                      <span className="truncate">{skill.name}</span>
                      {classSkill && (
                        <span className="rounded-full bg-[#2a1c14] px-2 py-0.5 text-[10px] text-[#d4a054]">
                          classe
                        </span>
                      )}
                      <button
                        type="button"
                        title={`Consultar ${skill.name} no Compêndio`}
                        aria-label={`Consultar ${skill.name} no Compêndio`}
                        onClick={() =>
                          openEntry(skill.parentSkillId ?? skill.id, { kind: "skill" })
                        }
                        className="text-[11px] text-[#7a6855] hover:text-[#d4a054]"
                      >
                        ⓘ
                      </button>
                    </div>
                    <div className="text-xs text-[#b9a48a]">
                      {ABILITY_LABEL[skill.ability]} · máx. {max} · total {formatSigned(total)}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      aria-label={`Diminuir ${skill.name}`}
                      className="h-7 w-7 rounded bg-[#3a2a1c] disabled:opacity-30"
                      disabled={ranks <= 0}
                      onClick={() => onChangeSkill(skill.id, -1)}
                    >
                      −
                    </button>
                    <span className="w-6 text-center text-sm font-medium text-[#f3e6d0]">
                      {ranks}
                    </span>
                    <button
                      type="button"
                      aria-label={`Aumentar ${skill.name}`}
                      className="h-7 w-7 rounded bg-[#3a2a1c] disabled:opacity-30"
                      disabled={ranks >= max || ranksLeft <= 0}
                      onClick={() => onChangeSkill(skill.id, 1)}
                    >
                      +
                    </button>
                    <button
                      type="button"
                      title={`Investir até o máximo (${max})`}
                      disabled={ranks >= max || ranksLeft <= 0}
                      onClick={() => {
                        const add = Math.min(max - ranks, ranksLeft);
                        if (add > 0) onChangeSkill(skill.id, add);
                      }}
                      className="rounded border border-[#3a2a1c] px-1.5 py-1 text-[10px] text-[#d4a054] hover:border-[#d4a054] disabled:opacity-25"
                    >
                      Máx
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
