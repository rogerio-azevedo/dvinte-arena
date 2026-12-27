"use client";

import { useState } from "react";
import type { BuildSummary } from "@/lib/game/build-character";
import { ABILITIES, formatSigned, formatSpeed } from "@/lib/game/labels";
import { BONUS_TYPE_LABEL_PT, type ModifierContribution } from "@/lib/rules/ability-breakdown";
import type { EffectiveSheetView } from "@/lib/rules/effective-sheet";
import type { WildShapeEquipmentMaskEntry } from "@/lib/rules/wild-shape-equipment";
import type { Ability, RollModifier } from "@/lib/rules/types";

const GEAR_STATUS_BADGE: Record<
  WildShapeEquipmentMaskEntry["status"],
  { label: string; cls: string }
> = {
  "preserved-wild": {
    label: "Preservado (Wild)",
    cls: "border-emerald-500/50 bg-emerald-950/60 text-emerald-200",
  },
  "preserved-clasp": {
    label: "Preservado (Fecho)",
    cls: "border-amber-400/55 bg-amber-950/65 text-amber-200",
  },
  compatible: {
    label: "Compatível",
    cls: "border-teal-500/45 bg-teal-950/55 text-teal-200",
  },
  melded: {
    label: "Fundido",
    cls: "border-[#4b3826] bg-[#1b130d] text-[#9b866e]",
  },
  unavailable: {
    label: "Indisponível",
    cls: "border-rose-500/45 bg-rose-950/55 text-rose-200",
  },
};

const ABILITY_SHORT: Record<Ability, string> = {
  str: "FOR",
  dex: "DES",
  con: "CON",
  int: "INT",
  wis: "SAB",
  cha: "CAR",
};

function detail(parts: RollModifier[]): string {
  return parts
    .filter((part) => part.value !== 0 || part.label === "base" || part.label === "BBA")
    .map((part) => `${part.label} ${formatSigned(part.value)}`)
    .join(" · ");
}

function deltaTone(delta: number): string {
  if (delta > 0) return "border-emerald-500/45 bg-emerald-950/70 text-emerald-300";
  if (delta < 0) return "border-rose-500/45 bg-rose-950/70 text-rose-300";
  return "border-[#3a2a1c] bg-[#1a120d] text-[#b9a48a]";
}

function formatReachMeters(feet: number): string {
  const meters = feet * 0.3;
  return Number.isInteger(meters) ? `${meters} m` : `${meters.toFixed(1).replace(".", ",")} m`;
}

interface BreakdownSelection {
  key: string;
  title: string;
  summaryText: string;
  contributions: ModifierContribution[];
  contextual?: ModifierContribution[];
}

export function StatBlock({
  summary,
  effectiveSheet,
  viewMode = "base",
}: {
  summary: BuildSummary;
  effectiveSheet?: EffectiveSheetView | null;
  viewMode?: "base" | "current";
}) {
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const live = Boolean(viewMode === "current" && effectiveSheet?.hasLiveState);
  const sheet = live ? effectiveSheet! : null;

  const toggleKey = (key: string) => {
    setSelectedKey((prev) => (prev === key ? null : key));
  };

  const resolveSelectedBreakdown = (): BreakdownSelection | null => {
    if (!sheet || !selectedKey) return null;
    for (const ab of ABILITIES) {
      if (selectedKey === `ability:${ab.id}`) {
        const entry = sheet.abilities[ab.id];
        return {
          key: selectedKey,
          title: `${ab.label} (${ABILITY_SHORT[ab.id]})`,
          summaryText:
            entry.currentScore === null
              ? "Sem Constituição (mod. +0)"
              : entry.scoreDelta !== 0
                ? `Base ${entry.baseScore} → Atual ${entry.currentScore} (${formatSigned(entry.scoreDelta)}) · mod. ${formatSigned(entry.currentMod)}`
                : `Valor ${entry.currentScore} (mod. ${formatSigned(entry.currentMod)})`,
          contributions: entry.contributions,
          contextual: entry.contextual,
        };
      }
    }
    if (selectedKey === "hp") {
      const hp = sheet.hp;
      return {
        key: selectedKey,
        title: "Pontos de Vida",
        summaryText: `Atual ${hp.currentHp}/${hp.currentMaxHp}${hp.maxHpDelta !== 0 ? ` (máx. base ${hp.baseMaxHp}, ${formatSigned(hp.maxHpDelta)})` : ""}${hp.tempHp > 0 ? ` · +${hp.tempHp} PV temp.` : ""}${hp.nonlethalDamage > 0 ? ` · Contusão ${hp.nonlethalDamage}` : ""}`,
        contributions: hp.contributions,
      };
    }
    if (selectedKey === "ac:normal") {
      const ac = sheet.ac.normal;
      return {
        key: selectedKey,
        title: sheet.ac.currentlyFlatFooted ? "Classe de Armadura (Surpreso ativo)" : "Classe de Armadura",
        summaryText:
          ac.delta !== 0
            ? `Base ${ac.base} → Atual ${ac.current} (${formatSigned(ac.delta)})${sheet.ac.currentlyFlatFooted ? ` · Agora (Surpreso): ${sheet.ac.currentEffectiveAc}` : ""}`
            : `CA ${ac.current}${sheet.ac.currentlyFlatFooted ? ` · Agora (Surpreso): ${sheet.ac.currentEffectiveAc}` : ""}`,
        contributions: ac.contributions,
        contextual: ac.contextual,
      };
    }
    if (selectedKey === "ac:touch") {
      const ac = sheet.ac.touch;
      return {
        key: selectedKey,
        title: "CA de Toque",
        summaryText:
          ac.delta !== 0 ? `Base ${ac.base} → Atual ${ac.current} (${formatSigned(ac.delta)})` : `Toque ${ac.current}`,
        contributions: ac.contributions,
        contextual: ac.contextual,
      };
    }
    if (selectedKey === "ac:flat") {
      const ac = sheet.ac.flatFooted;
      return {
        key: selectedKey,
        title: "CA Surpreso",
        summaryText:
          ac.delta !== 0 ? `Base ${ac.base} → Atual ${ac.current} (${formatSigned(ac.delta)})` : `Surpreso ${ac.current}`,
        contributions: ac.contributions,
        contextual: ac.contextual,
      };
    }
    for (const [saveId, label] of [
      ["fort", "Fortitude"],
      ["ref", "Reflexos"],
      ["will", "Vontade"],
    ] as const) {
      if (selectedKey === `save:${saveId}`) {
        const s = sheet.saves[saveId];
        return {
          key: selectedKey,
          title: label,
          summaryText:
            s.delta !== 0
              ? `Base ${formatSigned(s.base)} → Atual ${formatSigned(s.current)} (${formatSigned(s.delta)})`
              : `${label} ${formatSigned(s.current)}`,
          contributions: s.contributions,
          contextual: s.contextual,
        };
      }
    }
    if (selectedKey === "initiative") {
      const init = sheet.initiative;
      return {
        key: selectedKey,
        title: "Bônus de Iniciativa",
        summaryText:
          init.delta !== 0
            ? `Base ${formatSigned(init.base)} → Atual ${formatSigned(init.current)} (${formatSigned(init.delta)})`
            : `Bônus ${formatSigned(init.current)}`,
        contributions: init.contributions,
        contextual: init.contextual,
      };
    }
    if (selectedKey === "speed") {
      const sp = sheet.speed.primary;
      return {
        key: selectedKey,
        title: "Deslocamento",
        summaryText:
          sp.deltaFeet !== 0
            ? `Base ${formatSpeed(sp.baseFeet)} → Atual ${formatSpeed(sp.currentFeet)} (${formatSigned(sp.deltaFeet)} pés)`
            : `${formatSpeed(sp.currentFeet)} (${sp.currentFeet} pés)`,
        contributions: sp.contributions,
      };
    }
    if (selectedKey.startsWith("attack:")) {
      const atkId = selectedKey.slice("attack:".length);
      const atk = sheet.attacks.find((a) => a.id === atkId);
      if (atk) {
        return {
          key: selectedKey,
          title: `Ataque · ${atk.name}`,
          summaryText: `Acerto ${formatSigned(atk.currentAttackBonus)}${atk.attackDelta !== 0 ? ` (base ${formatSigned(atk.baseAttackBonus)}, ${formatSigned(atk.attackDelta)})` : ""} · Dano ${atk.currentDamageText} · Crít. ${atk.critText} · Alcance ${formatReachMeters(atk.reachFeet)}`,
          contributions: [
            ...atk.attackContributions,
            ...atk.damageContributions.map((c) => ({ ...c, label: `Dano · ${c.label}` })),
            ...atk.critContributions,
          ],
          contextual: [...atk.attackContextual, ...atk.damageContextual],
        };
      }
    }
    return null;
  };

  const selectedBreakdown = resolveSelectedBreakdown();

  if (sheet) {
    return (
      <div className="grid min-w-0 gap-3 text-sm" data-testid="statblock-live">
        {/* 6 Atributos comparativos */}
        <div className="grid grid-cols-3 gap-2 text-center">
          {ABILITIES.map((ability) => {
            const entry = sheet.abilities[ability.id];
            const key = `ability:${ability.id}`;
            const isSelected = selectedKey === key;
            const changed = entry.scoreDelta !== 0;
            const hasSuppressed = entry.contributions.some((c) => c.status === "suppressed");
            return (
              <button
                key={ability.id}
                type="button"
                aria-expanded={isSelected}
                aria-label={
                  entry.currentScore === null
                    ? `${ability.label}: sem valor`
                    : `${ability.label} atual ${entry.currentScore}${changed ? `, base ${entry.baseScore}, variação ${formatSigned(entry.scoreDelta)}` : ""}, modificador ${formatSigned(entry.currentMod)}`
                }
                onClick={() => toggleKey(key)}
                className={`min-w-0 rounded-lg border px-1.5 py-2 text-center transition ${
                  isSelected
                    ? "border-[#f0c36a] bg-[#241a12]"
                    : changed
                      ? "border-[#d4a054]/50 bg-[#19120d] hover:border-[#d4a054]"
                      : "border-[#2a1f16] bg-[#140f0c] hover:border-[#4b3826]"
                }`}
              >
                <div className="flex items-center justify-center gap-1 text-[10px] uppercase tracking-wider text-[#b9a48a]">
                  <span>{ABILITY_SHORT[ability.id]}</span>
                  {hasSuppressed && (
                    <span
                      title="Possui bônus não cumulativo suprimido"
                      className="inline-block h-1.5 w-1.5 rounded-full bg-amber-400"
                    />
                  )}
                </div>
                <div className="mt-0.5 flex flex-wrap items-baseline justify-center gap-1">
                  <span className="text-base font-semibold text-[#f3e6d0]">
                    {entry.currentScore === null ? "—" : entry.currentScore}
                  </span>
                  {changed && (
                    <span
                      className={`rounded-full border px-1.5 py-0 text-[10px] font-semibold ${deltaTone(entry.scoreDelta)}`}
                    >
                      {formatSigned(entry.scoreDelta)}
                    </span>
                  )}
                </div>
                <div className="text-xs text-[#d4a054]">
                  {formatSigned(entry.currentMod)}
                  {changed && entry.baseScore !== null && (
                    <span className="ml-1 text-[10px] text-[#8f7b65]">base {entry.baseScore}</span>
                  )}
                </div>
              </button>
            );
          })}
        </div>

        {/* PV separados: atuais / máximos / temporários / contusão */}
        <button
          type="button"
          aria-expanded={selectedKey === "hp"}
          onClick={() => toggleKey("hp")}
          className={`flex w-full min-w-0 flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left transition ${
            selectedKey === "hp"
              ? "border-[#f0c36a] bg-[#241a12]"
              : "border-[#2a1f16] bg-[#140f0c] hover:border-[#4b3826]"
          }`}
        >
          <div className="min-w-0">
            <div className="text-[10px] uppercase tracking-wider text-[#b9a48a]">Pontos de Vida</div>
            <div className="flex flex-wrap items-baseline gap-1.5">
              <span className="font-semibold text-[#f3e6d0]">
                {sheet.hp.currentHp} / {sheet.hp.currentMaxHp}
              </span>
              {sheet.hp.maxHpDelta !== 0 && (
                <span
                  className={`rounded-full border px-1.5 py-0 text-[10px] font-semibold ${deltaTone(sheet.hp.maxHpDelta)}`}
                >
                  máx {formatSigned(sheet.hp.maxHpDelta)}
                </span>
              )}
              {sheet.hp.maxHpDelta !== 0 && (
                <span className="text-[10px] text-[#8f7b65]">base {sheet.hp.baseMaxHp}</span>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            {sheet.hp.tempHp > 0 && (
              <span
                data-testid="stat-temp-hp"
                className="rounded-full border border-emerald-500/45 bg-emerald-950/65 px-2 py-0.5 font-medium text-emerald-200"
              >
                +{sheet.hp.tempHp} PV temp.
              </span>
            )}
            {sheet.hp.nonlethalDamage > 0 && (
              <span
                data-testid="stat-nonlethal"
                className="rounded-full border border-sky-500/45 bg-sky-950/65 px-2 py-0.5 font-medium text-sky-200"
              >
                Contusão {sheet.hp.nonlethalDamage}
              </span>
            )}
            <span className="text-[10px] text-[#8f7b65]">Detalhes</span>
          </div>
        </button>

        {/* CA Normal / Toque / Surpreso */}
        <div className="grid grid-cols-3 gap-2">
          <LiveStatButton
            label={sheet.ac.currentlyFlatFooted ? "CA (Surp.)" : "CA"}
            value={sheet.ac.currentlyFlatFooted ? sheet.ac.currentEffectiveAc : sheet.ac.normal.current}
            baseValue={sheet.ac.normal.base}
            delta={sheet.ac.currentlyFlatFooted ? sheet.ac.currentEffectiveAc - sheet.ac.normal.base : sheet.ac.normal.delta}
            hasSuppressed={sheet.ac.normal.contributions.some((c) => c.status === "suppressed")}
            hasContextual={sheet.ac.normal.contextual.length > 0}
            selected={selectedKey === "ac:normal"}
            onClick={() => toggleKey("ac:normal")}
            subtitle={sheet.ac.currentlyFlatFooted ? `Normal ${sheet.ac.normal.current}` : undefined}
          />
          <LiveStatButton
            label="Toque"
            value={sheet.ac.touch.current}
            baseValue={sheet.ac.touch.base}
            delta={sheet.ac.touch.delta}
            hasSuppressed={sheet.ac.touch.contributions.some((c) => c.status === "suppressed")}
            hasContextual={sheet.ac.touch.contextual.length > 0}
            selected={selectedKey === "ac:touch"}
            onClick={() => toggleKey("ac:touch")}
          />
          <LiveStatButton
            label="Surpreso"
            value={sheet.ac.flatFooted.current}
            baseValue={sheet.ac.flatFooted.base}
            delta={sheet.ac.flatFooted.delta}
            hasSuppressed={sheet.ac.flatFooted.contributions.some((c) => c.status === "suppressed")}
            hasContextual={sheet.ac.flatFooted.contextual.length > 0}
            selected={selectedKey === "ac:flat"}
            onClick={() => toggleKey("ac:flat")}
          />
        </div>

        {/* Fortitude / Reflexos / Vontade */}
        <div className="grid grid-cols-3 gap-2">
          <LiveStatButton
            label="Fortitude"
            value={formatSigned(sheet.saves.fort.current)}
            baseValue={formatSigned(sheet.saves.fort.base)}
            delta={sheet.saves.fort.delta}
            hasSuppressed={sheet.saves.fort.contributions.some((c) => c.status === "suppressed")}
            hasContextual={sheet.saves.fort.contextual.length > 0}
            selected={selectedKey === "save:fort"}
            onClick={() => toggleKey("save:fort")}
          />
          <LiveStatButton
            label="Reflexos"
            value={formatSigned(sheet.saves.ref.current)}
            baseValue={formatSigned(sheet.saves.ref.base)}
            delta={sheet.saves.ref.delta}
            hasSuppressed={sheet.saves.ref.contributions.some((c) => c.status === "suppressed")}
            hasContextual={sheet.saves.ref.contextual.length > 0}
            selected={selectedKey === "save:ref"}
            onClick={() => toggleKey("save:ref")}
          />
          <LiveStatButton
            label="Vontade"
            value={formatSigned(sheet.saves.will.current)}
            baseValue={formatSigned(sheet.saves.will.base)}
            delta={sheet.saves.will.delta}
            hasSuppressed={sheet.saves.will.contributions.some((c) => c.status === "suppressed")}
            hasContextual={sheet.saves.will.contextual.length > 0}
            selected={selectedKey === "save:will"}
            onClick={() => toggleKey("save:will")}
          />
        </div>

        {/* Iniciativa / BBA / Deslocamento */}
        <div className="grid grid-cols-3 gap-2">
          <LiveStatButton
            label="Iniciativa"
            value={formatSigned(sheet.initiative.current)}
            baseValue={formatSigned(sheet.initiative.base)}
            delta={sheet.initiative.delta}
            hasSuppressed={false}
            hasContextual={sheet.initiative.contextual.length > 0}
            selected={selectedKey === "initiative"}
            onClick={() => toggleKey("initiative")}
            subtitle="bônus"
          />
          <div className="min-w-0 rounded-lg border border-[#2a1f16] bg-[#140f0c] px-2 py-2">
            <div className="text-[10px] uppercase tracking-wider text-[#b9a48a]">BBA</div>
            <div className="font-semibold text-[#f3e6d0]">
              {sheet.bab.iterativeBonuses.map((v) => formatSigned(v)).join("/")}
            </div>
            <div className="text-[10px] text-[#8f7b65]">inalterado</div>
          </div>
          <LiveStatButton
            label="Deslocamento"
            value={formatSpeed(sheet.speed.primary.currentFeet)}
            baseValue={formatSpeed(sheet.speed.primary.baseFeet)}
            delta={sheet.speed.primary.deltaFeet}
            deltaUnit=" pés"
            hasSuppressed={sheet.speed.primary.contributions.some((c) => c.status === "suppressed")}
            hasContextual={false}
            selected={selectedKey === "speed"}
            onClick={() => toggleKey("speed")}
            subtitle={
              sheet.speed.modes.length > 1
                ? sheet.speed.modes
                    .slice(1)
                    .map((m) => `${m.labelPt} ${formatSpeed(m.currentFeet)}`)
                    .join(" · ")
                : `${sheet.speed.primary.currentFeet} pés`
            }
          />
        </div>

        {/* Painel inline de Breakdown (toque/clique, 390px-safe) */}
        {selectedBreakdown && (
          <BreakdownDetailPanel
            selection={selectedBreakdown}
            onClose={() => setSelectedKey(null)}
          />
        )}

        {/* Ataques atuais (armas e naturais) */}
        {sheet.attacks.length > 0 && (
          <div className="grid min-w-0 gap-1.5" data-testid="live-attacks-list">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-[#b9a48a]">
              {sheet.capabilities.isTransformed ? "Ataques da forma atual" : "Ataques"}
            </div>
            {sheet.attacks.map((atk) => {
              const key = `attack:${atk.id}`;
              const isSelected = selectedKey === key;
              const critChanged = atk.currentCritRange !== atk.baseCritRange;
              const reachChanged = atk.reachDelta !== 0;
              return (
                <button
                  key={atk.id}
                  type="button"
                  aria-expanded={isSelected}
                  onClick={() => toggleKey(key)}
                  className={`min-w-0 rounded-lg border px-2.5 py-2 text-left transition ${
                    isSelected
                      ? "border-[#f0c36a] bg-[#241a12]"
                      : "border-[#2a1f16] bg-[#140f0c] hover:border-[#4b3826]"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="truncate font-semibold text-[#f3e6d0]">
                      {atk.name}
                      {atk.naturalRole && (
                        <span className="ml-1 text-[10px] font-normal text-[#9b866e]">
                          ({atk.naturalRole === "primary" ? "primário" : "secundário"})
                        </span>
                      )}
                    </span>
                    <div className="flex flex-wrap items-center gap-1">
                      <span className="font-semibold text-[#f0c36a]">
                        {atk.iterativeBonuses.map((b) => formatSigned(b)).join("/")}
                      </span>
                      {atk.attackDelta !== 0 && (
                        <span
                          className={`rounded-full border px-1.5 py-0 text-[10px] font-semibold ${deltaTone(atk.attackDelta)}`}
                        >
                          {formatSigned(atk.attackDelta)}
                        </span>
                      )}
                      {atk.hasExtraAttack && (
                        <span className="rounded-full border border-emerald-500/45 bg-emerald-950/60 px-1.5 py-0 text-[10px] text-emerald-200">
                          +1 extra
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#b9a48a]">
                    <span>
                      Dano <strong className="text-[#f3e6d0]">{atk.currentDamageText}</strong>
                      {atk.extraDamage ? ` + ${atk.extraDamage.dice}` : ""}
                      {atk.damageDelta !== 0 && (
                        <span className={`ml-1 ${atk.damageDelta > 0 ? "text-emerald-300" : "text-rose-300"}`}>
                          ({formatSigned(atk.damageDelta)})
                        </span>
                      )}
                    </span>
                    <span>
                      · Crít.{" "}
                      <strong className={critChanged ? "text-emerald-300" : "text-[#e6d7be]"}>
                        {atk.critText}
                      </strong>
                    </span>
                    <span>
                      · Alcance{" "}
                      <strong className={reachChanged ? "text-emerald-300" : "text-[#e6d7be]"}>
                        {formatReachMeters(atk.reachFeet)}
                      </strong>
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {/* Máscara por instância de equipamento na forma atual */}
        {sheet.capabilities.isTransformed &&
          sheet.equipmentStatus &&
          sheet.equipmentStatus.items.length > 0 && (
            <section
              aria-label="Equipamento na forma atual"
              data-testid="wild-shape-equipment-panel"
              className="grid min-w-0 gap-1.5 rounded-lg border border-[#3a2a1c] bg-[#140f0c] p-2.5 text-[11px]"
            >
              <div className="flex flex-wrap items-center justify-between gap-1">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-[#d4a054]">
                  Equipamento em {sheet.equipmentStatus.formNamePt}
                </span>
                <span className="text-[10px] text-[#9b866e]">
                  {
                    sheet.equipmentStatus.items.filter(
                      (i) =>
                        i.status === "preserved-wild" ||
                        i.status === "preserved-clasp" ||
                        i.status === "compatible",
                    ).length
                  }{" "}
                  ativo(s) / {sheet.equipmentStatus.items.length} equipado(s)
                </span>
              </div>
              <ul className="grid min-w-0 gap-1">
                {sheet.equipmentStatus.items.map((entry) => {
                  const badge = GEAR_STATUS_BADGE[entry.status];
                  return (
                    <li
                      key={`${entry.slot}:${entry.instanceId ?? entry.itemId}`}
                      data-testid={`ws-gear-item-${entry.slot}`}
                      className="min-w-0 rounded-md border border-[#2a1f16] bg-[#18110c] px-2 py-1.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-1">
                        <span className="truncate font-medium text-[#f3e6d0]">
                          {entry.namePt}{" "}
                          <span className="text-[10px] font-normal text-[#9b866e]">
                            ({entry.slotLabelPt})
                          </span>
                        </span>
                        <span
                          className={`shrink-0 rounded-full border px-1.5 py-0 text-[9px] font-semibold ${badge.cls}`}
                        >
                          {badge.label}
                        </span>
                      </div>
                      {entry.activeEffectsPt.length > 0 && (
                        <p className="mt-0.5 text-[10px] text-emerald-300">
                          Ativo: {entry.activeEffectsPt.join(" · ")}
                        </p>
                      )}
                      {entry.suppressedEffectsPt.length > 0 && (
                        <p className="mt-0.5 text-[10px] text-[#9b866e]">
                          Suspenso: {entry.suppressedEffectsPt.join(" · ")}
                        </p>
                      )}
                      <p className="mt-0.5 text-[10px] text-[#b9a48a]">{entry.reasonPt}</p>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

        {/* Defesas especiais, Imunidades e Limitações */}
        {(sheet.capabilities.immunitiesPt.length > 0 ||
          sheet.capabilities.damageReductionsPt.length > 0 ||
          sheet.capabilities.energyResistancesPt.length > 0 ||
          sheet.capabilities.spellResistance > 0 ||
          sheet.capabilities.limitationsPt.length > 0) && (
          <div className="grid min-w-0 gap-1.5 rounded-lg border border-[#2a1f16] bg-[#140f0c] p-2.5 text-[11px]">
            {sheet.capabilities.damageReductionsPt.length > 0 && (
              <p className="text-[#e6d7be]">
                <span className="text-[#9b866e]">RD:</span>{" "}
                {sheet.capabilities.damageReductionsPt.join(" · ")}
              </p>
            )}
            {sheet.capabilities.spellResistance > 0 && (
              <p className="text-[#e6d7be]">
                <span className="text-[#9b866e]">RM:</span> {sheet.capabilities.spellResistance}
              </p>
            )}
            {sheet.capabilities.energyResistancesPt.length > 0 && (
              <p className="text-[#e6d7be]">
                <span className="text-[#9b866e]">Resistências:</span>{" "}
                {sheet.capabilities.energyResistancesPt.join(" · ")}
              </p>
            )}
            {sheet.capabilities.immunitiesPt.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {sheet.capabilities.immunitiesPt.map((imm) => (
                  <span
                    key={imm}
                    className="rounded-full border border-teal-500/35 bg-teal-950/50 px-2 py-0.5 text-[10px] text-teal-200"
                  >
                    {imm}
                  </span>
                ))}
              </div>
            )}
            {sheet.capabilities.limitationsPt.map((lim, idx) => (
              <p key={idx} className="text-[10px] text-amber-200/90">
                ℹ {lim}
              </p>
            ))}
          </div>
        )}
      </div>
    );
  }

  // Modo Ficha Base (clássico, 100% retrocompatível)
  return (
    <div className="grid min-w-0 gap-3 text-sm" data-testid="statblock-base">
      <div className="grid grid-cols-3 gap-2 text-center">
        {ABILITIES.map((ability) => (
          <div key={ability.id} className="rounded-lg bg-[#140f0c] px-1 py-2">
            <div className="text-[10px] uppercase tracking-wider text-[#b9a48a]">{ability.label}</div>
            <div className="text-[#f3e6d0]">{summary.scores[ability.id]}</div>
            <div className="text-xs text-[#d4a054]">
              {formatSigned(Math.floor((summary.scores[ability.id] - 10) / 2))}
            </div>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-3 gap-2">
        <Stat label="CA" value={summary.ac} hint={detail(summary.acParts)} />
        <Stat label="Toque" value={summary.touchAc} hint="Sem armadura, escudo ou natural" />
        <Stat label="Surpreso" value={summary.flatFootedAc} hint="Sem o bônus de Destreza" />
      </div>
      <div className="grid grid-cols-3 gap-2">
        <Stat label="Fortitude" value={formatSigned(summary.saves.fort)} hint={detail(summary.saveParts.fort)} />
        <Stat label="Reflexos" value={formatSigned(summary.saves.ref)} hint={detail(summary.saveParts.ref)} />
        <Stat label="Vontade" value={formatSigned(summary.saves.will)} hint={detail(summary.saveParts.will)} />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Stat label="Iniciativa" value={formatSigned(summary.initiative)} hint={detail(summary.initiativeParts)} />
        <Stat label="Deslocamento" value={formatSpeed(summary.speed)} hint={`${summary.speed} pés`} />
        <Stat label="Ataque" value={formatSigned(summary.attack)} hint={detail(summary.attackParts)} />
        <Stat
          label="Dano"
          value={damageLabel(summary)}
          hint={detail(summary.damageParts)}
        />
        {summary.turnUndeadPerDay !== undefined && summary.turnUndeadParts && (
          <Stat
            label="Expulsões/dia"
            value={summary.turnUndeadPerDay}
            hint={detail(summary.turnUndeadParts)}
          />
        )}
        {summary.greaterTurningPerDay !== undefined && summary.greaterTurningParts && (
          <Stat
            label="Expulsões Maiores/dia"
            value={summary.greaterTurningPerDay}
            hint={detail(summary.greaterTurningParts)}
          />
        )}
        {(summary.justiciarLevel ?? 0) >= 1 && (
          <Stat
            label="Sob Custódia / Exaurir"
            value={`+${summary.nonlethalStrikeDice ?? 1}d6 não letal`}
            hint={
              (summary.justiciarLevel ?? 0) >= 2
                ? "Sem −4 com arma branca · +1 dano FOR (Incapacitante) · Agarrar Aprimorado"
                : "Sem −4 com arma branca · Exaurir com alvo exposto"
            }
          />
        )}
        {(summary.streetSavvyBonus ?? 0) > 0 && (
          <Stat
            label="Manha Urbana (manual)"
            value={`+${summary.streetSavvyBonus}`}
            hint="Obter Informação para localizar criminosos (bônus situacional)"
          />
        )}
        {summary.invokingProgression && (
          <Stat
            label="Rajada Mística (Sp)"
            value={
              summary.invokingProgression.hellfireExtraDice > 0
                ? `${summary.invokingProgression.blastDice}d6 (${summary.invokingProgression.totalHellfireBlastDice}d6 Infernal)`
                : `${summary.invokingProgression.blastDice}d6`
            }
            hint={`Bruxo efetivo ${summary.invokingProgression.effectiveInvokingLevel} (real ${summary.invokingProgression.realWarlockLevel}) · NC Invocação ${summary.invokingProgression.invocationCasterLevel}`}
          />
        )}
        {summary.binderProgression && (
          <Stat
            label="Pactuante (NVE)"
            value={`NVE ${summary.binderProgression.effectiveBinderLevel}`}
            hint={`Até ${summary.binderProgression.maxBoundVestiges} vestígio(s) de nv ${summary.binderProgression.maxVestigeLevel}`}
          />
        )}
        {summary.damageReductions && summary.damageReductions.length > 0 && (
          <Stat
            label="Redução de Dano"
            value={summary.damageReductions
              .map((dr) => `RD ${dr.amount}/${dr.bypass ?? "—"}`)
              .join(" · ")}
            hint="RDs distintas não se somam; aplica-se a maior aplicável por ataque"
          />
        )}
        {(summary.fireResistance ?? 0) > 0 && (
          <Stat
            label="Resistência a Fogo"
            value={summary.fireResistance!}
            hint="Resistência passiva ativa em combate"
          />
        )}
        {summary.hasNoConScore && (
          <Stat
            label="Constructo (sem CON)"
            value="CON —"
            hint="Imune a dano de atributo; bloqueia Fogo Infernal"
          />
        )}
        {(summary.druidWildShapePerDay ?? 0) > 0 && (
          <Stat
            label="Forma Selvagem"
            value={`${summary.druidWildShapePerDay}/dia`}
            hint={`Até ${summary.druidWildShapeMaxHours ?? 0} h por uso (baseado no nível de Druida)`}
          />
        )}
        {(summary.spellResistance ?? 0) > 0 && (
          <Stat
            label="Resistência à Magia"
            value={`RM ${summary.spellResistance}`}
            hint={
              (summary.contemplativeLevel ?? 0) >= 7
                ? `Alma Divina (15 + ${summary.contemplativeLevel} nv Contemplativo)`
                : "Resistência passiva ativa contra magias sujeitas a RM"
            }
          />
        )}
        {(summary.divineWholenessMax ?? 0) > 0 && (
          <Stat
            label="Plenitude Divina"
            value={`${summary.divineWholenessMax} PV/dia`}
            hint={`Cura própria distribuível (4 × ${summary.contemplativeLevel} nv Contemplativo)`}
          />
        )}
        {(summary.contemplativeLevel ?? 0) >= 1 && (
          <Stat
            label="Contemplativo"
            value={
              summary.creatureType === "Outsider (Native)"
                ? "Extraplanar (Nativo)"
                : `Nv ${summary.contemplativeLevel}`
            }
            hint={[
              summary.diseaseImmune ? "Saúde Divina (imune a doenças)" : null,
              summary.slipperyMind ? "Mente Escorregadia" : null,
              summary.poisonImmune ? "Corpo Divino (imune a venenos)" : null,
              summary.eternalBody ? "Corpo Eterno (mesa)" : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          />
        )}
        {summary.canonicalHp !== undefined &&
          summary.hpDivergence !== undefined &&
          summary.hpDivergence !== 0 && (
            <Stat
              label="PV Histórico vs. SRD"
              value={`${summary.hp} (SRD ${summary.canonicalHp}, ${summary.hpDivergence >= 0 ? `+${summary.hpDivergence}` : summary.hpDivergence})`}
              hint="PV histórico preservado por delta de rolagem sob importação legada autorizada pelo Mestre"
            />
          )}
      </div>
    </div>
  );
}

function LiveStatButton({
  label,
  value,
  baseValue,
  delta,
  deltaUnit = "",
  hasSuppressed,
  hasContextual,
  selected,
  subtitle,
  onClick,
}: {
  label: string;
  value: string | number;
  baseValue: string | number;
  delta: number;
  deltaUnit?: string;
  hasSuppressed: boolean;
  hasContextual: boolean;
  selected: boolean;
  subtitle?: string;
  onClick: () => void;
}) {
  const changed = delta !== 0;
  return (
    <button
      type="button"
      aria-expanded={selected}
      aria-label={`${label}: atual ${value}${changed ? `, base ${baseValue}, variação ${formatSigned(delta)}${deltaUnit}` : ""}`}
      onClick={onClick}
      className={`min-w-0 rounded-lg border px-2 py-2 text-left transition ${
        selected
          ? "border-[#f0c36a] bg-[#241a12]"
          : changed
            ? "border-[#d4a054]/50 bg-[#19120d] hover:border-[#d4a054]"
            : "border-[#2a1f16] bg-[#140f0c] hover:border-[#4b3826]"
      }`}
    >
      <div className="flex items-center justify-between gap-1 text-[10px] uppercase tracking-wider text-[#b9a48a]">
        <span className="truncate">{label}</span>
        <span className="flex shrink-0 items-center gap-0.5">
          {hasSuppressed && (
            <span
              title="Possui bônus não cumulativo suprimido"
              className="inline-block h-1.5 w-1.5 rounded-full bg-amber-400"
            />
          )}
          {hasContextual && (
            <span
              title="Possui bônus condicional/contextual"
              className="inline-block h-1.5 w-1.5 rounded-full bg-sky-400"
            />
          )}
        </span>
      </div>
      <div className="mt-0.5 flex flex-wrap items-baseline gap-1">
        <span className="font-semibold text-[#f3e6d0]">{value}</span>
        {changed && (
          <span
            className={`rounded-full border px-1.5 py-0 text-[10px] font-semibold ${deltaTone(delta)}`}
          >
            {formatSigned(delta)}
            {deltaUnit}
          </span>
        )}
      </div>
      <div className="truncate text-[10px] leading-3 text-[#8f7b65]">
        {changed ? `Base ${baseValue}` : subtitle ?? "Toque p/ detalhes"}
      </div>
    </button>
  );
}

function BreakdownDetailPanel({
  selection,
  onClose,
}: {
  selection: BreakdownSelection;
  onClose: () => void;
}) {
  const applied = selection.contributions.filter((c) => c.status === "applied" || c.status === "info");
  const suppressed = selection.contributions.filter((c) => c.status === "suppressed");
  const contextual = selection.contextual ?? [];

  return (
    <div
      role="region"
      aria-label={`Composição de ${selection.title}`}
      data-testid="stat-breakdown-panel"
      className="grid min-w-0 gap-2 rounded-xl border border-[#d4a054]/55 bg-[#1a130d] p-3 text-xs text-[#f3e6d0]"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-semibold text-[#f0c36a]">{selection.title}</p>
          <p className="text-[11px] text-[#d9c7ad]">{selection.summaryText}</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="shrink-0 rounded-full border border-[#3a2a1c] px-2 py-0.5 text-[10px] text-[#b9a48a] hover:text-white"
        >
          Fechar
        </button>
      </div>

      {applied.length > 0 && (
        <ul className="space-y-1">
          {applied.map((item, idx) => (
            <li
              key={`app-${idx}`}
              className="flex flex-wrap items-baseline justify-between gap-1.5 rounded-lg bg-[#140f0c] px-2 py-1 text-[11px]"
            >
              <div className="min-w-0 flex-1">
                <span className="text-[#f3e6d0]">{item.label}</span>{" "}
                <span className="rounded bg-[#251b13] px-1 py-0 text-[9px] text-[#c9b498]">
                  {BONUS_TYPE_LABEL_PT[item.bonusType]}
                </span>
                {item.reasonPt && <p className="text-[10px] text-[#9b866e]">{item.reasonPt}</p>}
              </div>
              <span
                className={`shrink-0 font-semibold ${
                  item.value > 0
                    ? "text-emerald-300"
                    : item.value < 0
                      ? "text-rose-300"
                      : "text-[#b9a48a]"
                }`}
              >
                {item.bonusType === "base" || item.bonusType === "transformation"
                  ? item.value
                  : formatSigned(item.value)}
              </span>
            </li>
          ))}
        </ul>
      )}

      {suppressed.length > 0 && (
        <div className="space-y-1">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-amber-300">
            Fontes suprimidas (não cumulativas)
          </p>
          <ul className="space-y-1">
            {suppressed.map((item, idx) => (
              <li
                key={`sup-${idx}`}
                className="rounded-lg border border-amber-500/30 bg-amber-950/25 px-2 py-1.5 text-[11px]"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-1.5">
                  <span className="text-[#b9a48a] line-through">
                    {item.label} ({formatSigned(item.value)})
                  </span>
                  <span className="rounded-full border border-amber-500/40 bg-amber-950/60 px-1.5 py-0 text-[9px] text-amber-200">
                    Suprimido · {BONUS_TYPE_LABEL_PT[item.bonusType]}
                  </span>
                </div>
                {item.reasonPt && <p className="mt-0.5 text-[10px] text-amber-200/90">{item.reasonPt}</p>}
                {item.ruleNotePt && <p className="text-[10px] text-[#9b866e]">{item.ruleNotePt}</p>}
              </li>
            ))}
          </ul>
        </div>
      )}

      {contextual.length > 0 && (
        <div className="space-y-1">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-sky-300">
            Condicionais / contextuais (não somados no total geral)
          </p>
          <ul className="space-y-1">
            {contextual.map((item, idx) => (
              <li
                key={`ctx-${idx}`}
                className="rounded-lg border border-sky-500/30 bg-sky-950/25 px-2 py-1 text-[11px]"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-1.5">
                  <span className="text-sky-100">{item.label}</span>
                  <span className="text-[10px] text-sky-300">
                    {item.effectiveValue !== undefined
                      ? `${formatSigned(item.effectiveValue)} líq.`
                      : formatSigned(item.value)}
                  </span>
                </div>
                {item.reasonPt && <p className="text-[10px] text-sky-200/85">{item.reasonPt}</p>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function damageLabel(summary: BuildSummary): string {
  const dice = summary.race.size === "small" ? summary.weapon.damageSmall : summary.weapon.damageMedium;
  if (summary.damage === 0) return dice;
  return `${dice} ${formatSigned(summary.damage)}`;
}

function Stat({ label, value, hint }: { label: string; value: string | number; hint: string }) {
  return (
    <div className="min-w-0 rounded-lg bg-[#140f0c] px-2 py-2" title={hint}>
      <div className="text-[10px] uppercase tracking-wider text-[#b9a48a]">{label}</div>
      <div className="text-[#f3e6d0]">{value}</div>
      <div className="text-[10px] leading-3 text-[#b9a48a]">{hint}</div>
    </div>
  );
}
