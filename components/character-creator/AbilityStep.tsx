"use client";

import { useState } from "react";
import { getClass, getRace } from "@/lib/data/srd";
import { assignPoolForClass, autoDistributeForClass } from "@/lib/game/archetypes";
import { ABILITIES, formatSigned } from "@/lib/game/labels";
import { POINT_BUY_COST, POINT_BUY_TIERS, abilityIncreasesAt, abilityModifier, pointBuyTotal } from "@/lib/rules/character";
import { isLowRollPoolPhb, rollAbilityPool4d6 } from "@/lib/rules/physical";
import type {
  Ability,
  AbilityGenerationMethod,
  AbilityScores,
  PointBuyBudget,
  RolledAbilityEntry,
  RolledAbilityPool,
} from "@/lib/rules/types";

function formatMod(score: number): string {
  const mod = abilityModifier(score);
  return mod >= 0 ? `+${mod}` : `${mod}`;
}

function levelBonusSummary(level: number, budget: number): string {
  const milestones = Array.from({ length: budget }, (_, index) => (index + 1) * 4);
  if (milestones.length === 1) {
    return `Nível ${level} concede 1 ponto extra de atributo (+1 no 4º nível).`;
  }
  const list = `${milestones.slice(0, -1).join(", ")} e ${milestones[milestones.length - 1]}`;
  return `Nível ${level} concede ${budget} pontos extras de atributo (+1 nos níveis ${list}).`;
}

export function AbilityStep({
  raceId,
  classId,
  level,
  abilityMethod,
  pointBuyBudget,
  scores,
  levelBonuses,
  rolledPool,
  onMethodChange,
  onPointBuyBudget,
  onScores,
  onBumpBase,
  onBumpLevelBonus,
  onRolledPoolChange,
}: {
  raceId: string;
  classId: string;
  level: number;
  abilityMethod: AbilityGenerationMethod;
  pointBuyBudget: PointBuyBudget;
  scores: AbilityScores;
  levelBonuses: AbilityScores;
  rolledPool: RolledAbilityPool | null;
  onMethodChange: (method: AbilityGenerationMethod) => void;
  onPointBuyBudget: (budget: PointBuyBudget) => void;
  onScores: (scores: AbilityScores) => void;
  onBumpBase: (ability: Ability, delta: number) => void;
  onBumpLevelBonus: (ability: Ability, delta: number) => void;
  onRolledPoolChange: (pool: RolledAbilityPool, nextScores: AbilityScores) => void;
}) {
  const [swapSource, setSwapSource] = useState<Ability | null>(null);
  const [lastApplied, setLastApplied] = useState<{
    classId: string;
    budget: PointBuyBudget;
  } | null>(null);
  const race = getRace(raceId);
  const cls = getClass(classId);
  const autoDistribution = autoDistributeForClass(classId, pointBuyBudget);
  const levelPointBudget = abilityIncreasesAt(level);
  const levelBonusSpent = Object.values(levelBonuses).reduce((s, v) => s + v, 0);
  const levelBonusRemaining = levelPointBudget - levelBonusSpent;

  const spent = abilityMethod === "point-buy" ? pointBuyTotal(scores) : 0;
  const remaining = pointBuyBudget - spent;
  const lowRollWarning = rolledPool ? isLowRollPoolPhb(rolledPool.rolls) : false;
  const isAppliedMatch =
    abilityMethod === "point-buy" &&
    lastApplied !== null &&
    lastApplied.classId === classId &&
    lastApplied.budget === pointBuyBudget &&
    ABILITIES.every((ability) => scores[ability.id] === autoDistribution.scores[ability.id]);

  const autoButtonTooltip = autoDistribution.isFallback
    ? `Aplicar distribuição equilibrada padrão (${pointBuyBudget} pts) para ${cls.name}`
    : `Aplicar sugestão para ${cls.name} (${autoDistribution.focusLabelPt}) usando os ${pointBuyBudget} pontos disponíveis`;

  function applyAutoDistribution() {
    setSwapSource(null);
    setLastApplied({ classId, budget: pointBuyBudget });
    onScores(autoDistribution.scores);
  }

  function rollFresh4d6() {
    const rolls: RolledAbilityEntry[] = rollAbilityPool4d6();
    const { scores: nextScores, assignments } = assignPoolForClass(
      classId,
      rolls.map((r) => r.total),
    );
    onRolledPoolChange({ rolls, assignments }, nextScores);
    setSwapSource(null);
  }

  function autoAssignRolled() {
    if (!rolledPool) return;
    const { scores: nextScores, assignments } = assignPoolForClass(
      classId,
      rolledPool.rolls.map((r) => r.total),
    );
    onRolledPoolChange({ ...rolledPool, assignments }, nextScores);
    setSwapSource(null);
  }

  function handleSwap(target: Ability) {
    if (!swapSource) {
      setSwapSource(target);
      return;
    }
    if (swapSource === target) {
      setSwapSource(null);
      return;
    }
    const nextScores: AbilityScores = {
      ...scores,
      [swapSource]: scores[target],
      [target]: scores[swapSource],
    };
    if (abilityMethod === "rolled-4d6" && rolledPool?.assignments) {
      const nextAssignments: Record<Ability, number> = {
        ...rolledPool.assignments,
        [swapSource]: rolledPool.assignments[target],
        [target]: rolledPool.assignments[swapSource],
      };
      onRolledPoolChange({ ...rolledPool, assignments: nextAssignments }, nextScores);
    } else {
      onScores(nextScores);
    }
    setSwapSource(null);
  }

  function impactHint(id: Ability, finalScore: number): string {
    const mod = abilityModifier(finalScore);
    if (id === "con") {
      const bonusHp = mod * level;
      return `${formatSigned(bonusHp)} PV no nv ${level} · ${formatSigned(mod)} Fort`;
    }
    if (id === "int") {
      return `${Math.max(1, cls.skillPoints + mod)} perícias/nível`;
    }
    if (id === "dex") {
      return `${formatSigned(mod)} CA, Ref e Iniciativa`;
    }
    if (id === "str") {
      return `${formatSigned(mod)} ataque e dano corpo a corpo`;
    }
    if (id === "wis") {
      return `${formatSigned(mod)} Vontade${cls.spellAbility === "wis" ? " · CD de magias" : ""}`;
    }
    if (cls.magicSystem === "invocations") return "CD de invocações · Perícias sociais";
    if (cls.magicSystem === "pact-magic") return "Testes de pacto · CD de vestígios";
    return cls.spellAbility === "cha" ? `CD de magias · Diplomacia` : "Perícias sociais e Expulsão";
  }

  return (
    <div className="space-y-4">
      {/* Seletor de Método: Compra de Pontos vs Rolagem 4d6 */}
      <div className="space-y-3 rounded-xl border border-[#3a2a1c] bg-[#16100c] p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Método de atributos">
            <button
              type="button"
              role="tab"
              aria-selected={abilityMethod === "point-buy"}
              onClick={() => {
                setSwapSource(null);
                onMethodChange("point-buy");
              }}
              className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                abilityMethod === "point-buy"
                  ? "bg-[#c45c26] text-white"
                  : "border border-[#3a2a1c] bg-[#140f0c] text-[#b9a48a] hover:border-[#d4a054]/60"
              }`}
            >
              Compra de pontos (Arena)
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={abilityMethod === "rolled-4d6"}
              onClick={() => {
                setSwapSource(null);
                onMethodChange("rolled-4d6");
                if (!rolledPool) rollFresh4d6();
              }}
              className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                abilityMethod === "rolled-4d6"
                  ? "bg-[#c45c26] text-white"
                  : "border border-[#3a2a1c] bg-[#140f0c] text-[#b9a48a] hover:border-[#d4a054]/60"
              }`}
            >
              🎲 Rolagem 4d6 (descarta menor)
            </button>
          </div>

          {abilityMethod === "rolled-4d6" && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={rollFresh4d6}
                className="rounded-full bg-[#c45c26] px-3.5 py-1 text-xs font-semibold text-white hover:bg-[#d46b2c]"
              >
                🎲 Rolar 6× 4d6
              </button>
              {rolledPool && (
                <button
                  type="button"
                  onClick={autoAssignRolled}
                  className="rounded-full border border-[#d4a054]/50 bg-[#2a1c14] px-3 py-1 text-xs text-[#f5cf82]"
                >
                  Alocar para {cls.name}
                </button>
              )}
            </div>
          )}
        </div>

        {abilityMethod === "point-buy" && (
          <div className="space-y-2 border-t border-[#2a1f16] pt-3">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <label className="flex min-w-0 items-center gap-2 text-xs text-[#b9a48a]">
                <span className="shrink-0">Campanha</span>
                <select
                  id="wizard-campaign-tier"
                  name="campaignTier"
                  aria-label="Nível de campanha"
                  className="min-w-0 flex-1 rounded-full border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-xs text-[#f3e6d0] hover:border-[#d4a054] sm:flex-initial"
                  value={pointBuyBudget}
                  onChange={(e) => onPointBuyBudget(Number(e.target.value) as PointBuyBudget)}
                >
                  {POINT_BUY_TIERS.map((tier) => (
                    <option key={tier.id} value={tier.points}>
                      {tier.label} · {tier.points} pts
                    </option>
                  ))}
                </select>
              </label>

              <button
                type="button"
                onClick={applyAutoDistribution}
                title={autoButtonTooltip}
                aria-describedby="wizard-auto-distribute-hint"
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-full border border-[#e08b4f]/60 bg-gradient-to-r from-[#c45c26] to-[#d47a2a] px-3.5 py-2 text-white shadow-[0_4px_14px_rgba(196,92,38,0.28)] transition hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f5cf82] sm:w-auto sm:shrink-0"
              >
                <span aria-hidden="true" className="text-xs leading-none">
                  ✦
                </span>
                <span className="text-[13px] font-semibold leading-snug">
                  Distribuir pontos automaticamente
                </span>
              </button>
            </div>

            <p
              id="wizard-auto-distribute-hint"
              className="text-xs leading-relaxed text-[#b9a48a]"
            >
              {autoDistribution.isFallback ? (
                <>
                  <strong className="font-medium text-[#e6d7be]">{cls.name}:</strong> distribuição
                  equilibrada padrão (sem perfil específico de classe), respeitando os{" "}
                  {pointBuyBudget} pontos disponíveis; você pode editar depois.
                </>
              ) : (
                <>
                  <strong className="font-medium text-[#efc383]">{cls.name}:</strong> sugestão para
                  sua classe ({autoDistribution.focusLabelPt}), respeitando os {pointBuyBudget}{" "}
                  pontos disponíveis; você pode editar depois.
                </>
              )}
            </p>

            {isAppliedMatch && (
              <p
                role="status"
                className="rounded-lg border border-emerald-500/35 bg-emerald-950/30 px-3 py-1.5 text-xs text-emerald-200"
              >
                {autoDistribution.isFallback
                  ? `Distribuição equilibrada aplicada para ${cls.name} — saldo 0 de ${pointBuyBudget}. Edite livremente abaixo.`
                  : `Sugestão aplicada para ${cls.name} (${autoDistribution.focusLabelPt}) — saldo 0 de ${pointBuyBudget}. Edite livremente abaixo.`}
              </p>
            )}
          </div>
        )}
      </div>

      {/* Painel de Rolagem 4d6 */}
      {abilityMethod === "rolled-4d6" && rolledPool && (
        <div className="rounded-xl border border-[#4a3523] bg-[#18110c] p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold text-[#d4a054]">
              Bandeja 4d6 (soma dos 3 maiores dados)
            </p>
            <span className="text-[11px] text-[#b9a48a]">
              Total dos modificadores:{" "}
              <strong className="text-[#f3e6d0]">
                {formatSigned(
                  rolledPool.rolls.reduce(
                    (sum, r) => sum + abilityModifier(r.total),
                    0,
                  ),
                )}
              </strong>
            </span>
          </div>
          <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            {rolledPool.rolls.map((entry, idx) => {
              const assignedAbility = ABILITIES.find(
                (a) => rolledPool.assignments?.[a.id] === idx,
              );
              let droppedMarked = false;
              return (
                <div
                  key={idx}
                  className="rounded-xl border border-[#3a2a1c] bg-[#120d0a] px-2.5 py-2 text-center"
                >
                  <div className="text-[10px] uppercase tracking-wider text-[#d4a054]">
                    {assignedAbility ? assignedAbility.label.slice(0, 3) : `#${idx + 1}`}
                  </div>
                  <div className="mt-0.5 text-xl font-bold text-[#f3e6d0]">{entry.total}</div>
                  <div className="mt-1 flex justify-center gap-1">
                    {entry.dice.map((die, di) => {
                      const isDropped = !droppedMarked && die === entry.dropped;
                      if (isDropped) droppedMarked = true;
                      return (
                        <span
                          key={di}
                          className={`inline-flex h-5 w-5 items-center justify-center rounded text-[10px] font-semibold ${
                            isDropped
                              ? "border border-[#3a2a1c] bg-[#18120e] text-[#6d5c4d] line-through"
                              : "border border-[#d4a054]/50 bg-[#2b1d13] text-[#f5cf82]"
                          }`}
                        >
                          {die}
                        </span>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
          {lowRollWarning && (
            <p className="mt-2.5 rounded-lg border border-amber-500/40 bg-amber-950/30 px-3 py-1.5 text-xs text-amber-200">
              Conjunto abaixo da média heroica (PHB 3.5: maior valor ≤ 13 ou soma dos modificadores
              ≤ 0). Você pode clicar em <strong>Rolar 6× 4d6</strong> novamente!
            </p>
          )}
          <p className="mt-2 text-[11px] text-[#9b866e]">
            Clique em <strong>⇄</strong> em dois atributos abaixo para permutar os valores rolados.
          </p>
        </div>
      )}

      {/* Medidores de Compra de Pontos + Extras de Nível */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        {abilityMethod === "point-buy" ? (
          <p className="text-[#b9a48a]">
            Compra de pontos: restam{" "}
            <strong className={remaining === 0 ? "text-emerald-300" : "text-[#f3e6d0]"}>
              {remaining}
            </strong>{" "}
            de {pointBuyBudget}.
            {remaining === 0 && (
              <span className="ml-2 inline-flex items-center rounded-full bg-emerald-950/70 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
                ✓ Pronto
              </span>
            )}
          </p>
        ) : (
          <p className="text-[#b9a48a]">
            Atributos rolados atribuídos · <span className="text-[#efc383]">Modo Mesa / Clássico</span>
          </p>
        )}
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
      </div>

      {abilityMethod === "point-buy" && (
        <div className="h-2 overflow-hidden rounded-full bg-[#140f0c]">
          <div
            className="h-full bg-[#c45c26] transition-all"
            style={{ width: `${Math.min(100, (spent / pointBuyBudget) * 100)}%` }}
          />
        </div>
      )}

      {levelPointBudget > 0 && (
        <p className="text-xs text-[#b9a48a]">{levelBonusSummary(level, levelPointBudget)}</p>
      )}

      {/* Linhas de Atributos */}
      <div className="grid gap-2.5">
        {ABILITIES.map((ability) => {
          const score = scores[ability.id];
          const racial = race.abilityMods[ability.id] ?? 0;
          const levelBonus = levelBonuses[ability.id];
          const finalScore = score + racial + levelBonus;
          const isPrimary = autoDistribution.primaryAbilities.includes(ability.id);
          const isSecondary = autoDistribution.secondaryAbilities.includes(ability.id);
          const isSwapSelected = swapSource === ability.id;

          const canDecreaseBase = abilityMethod === "point-buy" && score > 8;
          const canIncreaseBase =
            abilityMethod === "point-buy" &&
            score < 18 &&
            (POINT_BUY_COST[score + 1] ?? 99) - (POINT_BUY_COST[score] ?? 0) <= remaining;

          return (
            <div
              key={ability.id}
              className={`flex flex-col gap-3 rounded-xl border px-3.5 py-3 transition sm:flex-row sm:items-center sm:justify-between ${
                isSwapSelected
                  ? "border-[#f0c36a] bg-[#2f1f12]"
                  : isPrimary
                    ? "border-[#543a24] bg-[#18110c]"
                    : "border-[#3a2a1c] bg-[#140f0c]"
              }`}
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-sm font-semibold text-[#f3e6d0]">{ability.label}</span>
                  {isPrimary && (
                    <span className="rounded-full bg-[#362414] px-2 py-0.5 text-[10px] font-medium text-[#f5cf82]">
                      ★ Chave
                    </span>
                  )}
                  {!isPrimary && isSecondary && (
                    <span className="rounded-full bg-[#241a12] px-2 py-0.5 text-[10px] text-[#c9af8c]">
                      ● Útil
                    </span>
                  )}
                  {racial !== 0 && (
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] ${
                        racial > 0
                          ? "bg-emerald-950/70 text-emerald-300"
                          : "bg-rose-950/70 text-rose-300"
                      }`}
                    >
                      raça {formatSigned(racial)}
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-xs text-[#9b866e]">{impactHint(ability.id, finalScore)}</p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2.5 sm:justify-end">
                {abilityMethod === "point-buy" ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      aria-label={`Diminuir ${ability.label}${levelPointBudget > 0 ? " base" : ""}`}
                      disabled={!canDecreaseBase}
                      className="h-8 w-8 rounded-lg bg-[#3a2a1c] text-[#f3e6d0] hover:bg-[#4e3826] disabled:opacity-30"
                      onClick={() => onBumpBase(ability.id, -1)}
                    >
                      −
                    </button>
                    <div className="w-11 text-center">
                      <div className="text-base font-medium text-[#f3e6d0]">{score}</div>
                      <div className="text-[10px] text-[#9b866e]">
                        {POINT_BUY_COST[score] ?? 0} pt
                      </div>
                    </div>
                    <button
                      type="button"
                      aria-label={`Aumentar ${ability.label}${levelPointBudget > 0 ? " base" : ""}`}
                      disabled={!canIncreaseBase}
                      className="h-8 w-8 rounded-lg bg-[#3a2a1c] text-[#f3e6d0] hover:bg-[#4e3826] disabled:opacity-30"
                      onClick={() => onBumpBase(ability.id, 1)}
                    >
                      +
                    </button>
                  </div>
                ) : (
                  <div className="rounded-lg border border-[#3a2a1c] bg-[#1c140e] px-3 py-1 text-center">
                    <div className="text-base font-semibold text-[#f3e6d0]">{score}</div>
                    <div className="text-[10px] text-[#9b866e]">rolado</div>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => handleSwap(ability.id)}
                  title="Trocar valor base com outro atributo"
                  className={`rounded-lg border px-2 py-1 text-[11px] transition ${
                    isSwapSelected
                      ? "border-[#f0c36a] bg-[#c45c26] text-white"
                      : swapSource
                        ? "border-[#d4a054]/70 bg-[#2a1c14] text-[#f5cf82]"
                        : "border-[#3a2a1c] text-[#9b866e] hover:border-[#d4a054] hover:text-[#d4a054]"
                  }`}
                >
                  {isSwapSelected ? "Cancelar" : swapSource ? "⇄ Aqui" : "⇄"}
                </button>

                {levelPointBudget > 0 && (
                  <div
                    className={`flex items-center gap-1 rounded-lg border px-2 py-1 ${
                      levelBonus > 0
                        ? "border-[#c45c26] bg-[#2a1c14]"
                        : "border-[#3a2a1c] bg-[#1a120e]"
                    }`}
                  >
                    <button
                      type="button"
                      aria-label={`Remover ponto extra de nível em ${ability.label}`}
                      disabled={levelBonus <= 0}
                      className="h-7 w-7 rounded-md bg-[#3a2a1c] text-xs disabled:opacity-30"
                      onClick={() => onBumpLevelBonus(ability.id, -1)}
                    >
                      −
                    </button>
                    <div className="w-9 text-center">
                      <div
                        className={`text-sm font-medium ${
                          levelBonus > 0 ? "text-[#efc383]" : "text-[#b9a48a]"
                        }`}
                      >
                        +{levelBonus}
                      </div>
                      <div className="text-[9px] text-[#9b866e]">nível</div>
                    </div>
                    <button
                      type="button"
                      aria-label={`Adicionar ponto extra de nível em ${ability.label}`}
                      disabled={levelBonusRemaining <= 0}
                      className="h-7 w-7 rounded-md bg-[#3a2a1c] text-xs disabled:opacity-30"
                      onClick={() => onBumpLevelBonus(ability.id, 1)}
                    >
                      +
                    </button>
                  </div>
                )}

                <div className="w-12 text-right">
                  <div className="text-lg font-bold text-[#f3e6d0]">{finalScore}</div>
                  <div className="text-xs font-semibold text-[#d4a054]">
                    {formatMod(finalScore)}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
