"use client";

import { useCompendium } from "@/components/compendium/CompendiumContext";
import { CLASSES, RACES } from "@/lib/data/srd";
import { CLASS_ROLE_META } from "@/lib/game/archetypes";
import { ABILITY_LABEL, formatSigned, formatSpeed } from "@/lib/game/labels";
import { wealthForLevel } from "@/lib/data/srd/classes";
import { abilityIncreasesAt } from "@/lib/rules/character";
import { SIZE_LABEL_PT } from "@/lib/rules/physical";
import type { Ability } from "@/lib/rules/types";

function formatAbilityMods(mods: Partial<Record<Ability, number>>): string[] {
  return (Object.entries(mods) as [Ability, number][])
    .filter(([, value]) => value !== 0)
    .map(([id, value]) => `${ABILITY_LABEL[id].slice(0, 3).toUpperCase()} ${formatSigned(value)}`);
}

export function OriginClassStep({
  raceId,
  classId,
  level,
  lockLevel,
  onRace,
  onClass,
  onLevel,
}: {
  raceId: string;
  classId: string;
  level: number;
  lockLevel: boolean;
  onRace: (id: string) => void;
  onClass: (id: string) => void;
  onLevel: (level: number) => void;
}) {
  const { openEntry } = useCompendium();
  const levelPoints = abilityIncreasesAt(level);
  const startingGp = wealthForLevel(classId, level);

  return (
    <div className="grid gap-6">
      {/* Barra de Nível */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#3a2a1c] bg-[#16100c] px-3.5 py-3">
        <label className="flex items-center gap-2.5 text-sm font-medium text-[#d4a054]">
          <span>Nível inicial</span>
          <select
            id="wizard-hero-level"
            name="heroLevel"
            aria-label="Nível"
            disabled={lockLevel}
            value={level}
            onChange={(e) => onLevel(Number(e.target.value))}
            className="rounded-lg border border-[#4a3523] bg-[#140f0c] px-3 py-1.5 text-sm text-[#f3e6d0] disabled:opacity-60"
          >
            {Array.from({ length: 20 }, (_, i) => i + 1).map((value) => (
              <option key={value} value={value}>
                Nível {value}
              </option>
            ))}
          </select>
        </label>
        <div className="flex flex-wrap items-center gap-2 text-xs text-[#b9a48a]">
          <span className="rounded-full bg-[#241912] px-2.5 py-1 text-[#efc383]">
            Ouro: {startingGp.toLocaleString("pt-BR")} PO
          </span>
          {levelPoints > 0 && (
            <span className="rounded-full bg-[#241912] px-2.5 py-1 text-[#f5cf82]">
              +{levelPoints} {levelPoints === 1 ? "ponto" : "pontos"} de atributo por nível
            </span>
          )}
        </div>
      </div>

      {/* Raças */}
      <div>
        <div className="mb-2.5 flex items-baseline justify-between">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-[#d4a054]">Raça</h2>
          <span className="text-xs text-[#9b866e]">Define tamanho, deslocamento, visão e bônus</span>
        </div>
        <div className="grid gap-2.5 sm:grid-cols-2">
          {RACES.map((item) => {
            const selected = raceId === item.id;
            const mods = formatAbilityMods(item.abilityMods);
            return (
              <div
                key={item.id}
                className={`flex items-stretch rounded-xl border transition ${
                  selected
                    ? "border-[#c45c26] bg-[#2a1c14] shadow-[0_0_0_1px_rgba(196,92,38,0.4)]"
                    : "border-[#3a2a1c] bg-[#140f0c] hover:border-[#d4a054]/60"
                }`}
              >
                <button
                  type="button"
                  aria-pressed={selected}
                  onClick={() => onRace(item.id)}
                  className="flex-1 px-3.5 py-3 text-left"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="font-semibold text-[#f3e6d0]">{item.name}</span>
                    <div className="flex flex-wrap gap-1">
                      <span className="rounded-full bg-[#1f1610] px-2 py-0.5 text-[10px] text-[#c9af8c]">
                        {SIZE_LABEL_PT[item.size]} · {formatSpeed(item.speed)}
                      </span>
                      {mods.length > 0 ? (
                        mods.map((m) => (
                          <span
                            key={m}
                            className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                              m.includes("+")
                                ? "bg-emerald-950/70 text-emerald-300"
                                : "bg-rose-950/70 text-rose-300"
                            }`}
                          >
                            {m}
                          </span>
                        ))
                      ) : (
                        <span className="rounded-full bg-[#2b1f14] px-2 py-0.5 text-[10px] text-[#efc383]">
                          Versátil
                        </span>
                      )}
                    </div>
                  </div>
                  <p className="mt-1.5 text-xs text-[#b9a48a]">{item.traits.join(" · ")}</p>
                </button>
                <button
                  type="button"
                  title={`Consultar ${item.name} no Compêndio`}
                  aria-label={`Consultar ${item.name} no Compêndio`}
                  onClick={() => openEntry(item.id, { kind: "race" })}
                  className="border-l border-[#2a1f16] px-2.5 text-xs text-[#9b866e] hover:text-[#d4a054]"
                >
                  ⓘ
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Classes */}
      <div>
        <div className="mb-2.5 flex items-baseline justify-between">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-[#d4a054]">Classe</h2>
          <span className="text-xs text-[#9b866e]">Define papel tático, dado de vida e magias</span>
        </div>
        <div className="grid gap-2.5 sm:grid-cols-2">
          {CLASSES.map((item) => {
            const selected = classId === item.id;
            const meta = CLASS_ROLE_META[item.id];
            return (
              <div
                key={item.id}
                className={`flex items-stretch rounded-xl border transition ${
                  selected
                    ? "border-[#c45c26] bg-[#2a1c14] shadow-[0_0_0_1px_rgba(196,92,38,0.4)]"
                    : "border-[#3a2a1c] bg-[#140f0c] hover:border-[#d4a054]/60"
                }`}
              >
                <button
                  type="button"
                  aria-pressed={selected}
                  onClick={() => onClass(item.id)}
                  className="flex-1 px-3.5 py-3 text-left"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="font-semibold text-[#f3e6d0]">{item.name}</span>
                    {meta && (
                      <span className="rounded-full bg-[#241811] px-2 py-0.5 text-[10px] font-medium text-[#d4a054]">
                        {meta.roleTag}
                      </span>
                    )}
                  </div>
                  {meta && (
                    <p className="mt-1 text-xs leading-4 text-[#c9af8c]">{meta.tagline}</p>
                  )}
                  <div className="mt-2 flex flex-wrap gap-1.5 text-[10px] text-[#9b866e]">
                    <span className="rounded bg-[#1a130e] px-1.5 py-0.5 text-[#f3e6d0]">
                      d{item.hitDie}
                    </span>
                    <span className="rounded bg-[#1a130e] px-1.5 py-0.5">
                      {item.skillPoints}+INT perícias
                    </span>
                    <span className="rounded bg-[#1a130e] px-1.5 py-0.5">
                      {item.weaponProficiency === "martial" ? "Armas marciais" : "Armas simples"}
                    </span>
                    {meta && (
                      <span className="rounded bg-[#2b1f14] px-1.5 py-0.5 text-[#f5cf82]">
                        ★{" "}
                        {meta.primaryAbilities
                          .map((a) => ABILITY_LABEL[a].slice(0, 3).toUpperCase())
                          .join(" / ")}
                      </span>
                    )}
                  </div>
                </button>
                <button
                  type="button"
                  title={`Consultar ${item.name} no Compêndio`}
                  aria-label={`Consultar ${item.name} no Compêndio`}
                  onClick={() => openEntry(item.id, { kind: "class" })}
                  className="border-l border-[#2a1f16] px-2.5 text-xs text-[#9b866e] hover:text-[#d4a054]"
                >
                  ⓘ
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
