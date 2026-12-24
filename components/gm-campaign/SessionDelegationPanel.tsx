"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type { GmSessionPhase } from "@/lib/game/gm-campaign/types";
import type { DelegationDirective } from "@/lib/game/gm-copilot/delegation";
import type { SessionDelegationOverviewDto } from "@/lib/server/gm-copilot/session-delegation";
import { gmFetch } from "./client-api";

interface SessionDelegationPanelProps {
  campaignId: string;
  sessionId: string;
  phase: GmSessionPhase;
  revision: number;
  hasEncounter: boolean;
  delegationSignal?: number;
  onMutated?: () => void;
}

export function SessionDelegationPanel({
  campaignId,
  sessionId,
  phase,
  revision,
  hasEncounter,
  delegationSignal = 0,
  onMutated,
}: SessionDelegationPanelProps) {
  const [data, setData] = useState<SessionDelegationOverviewDto | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [showAudit, setShowAudit] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Estado do formulário de criação de delegação
  const [selectedClientId, setSelectedClientId] = useState("");
  const [selectedCombatants, setSelectedCombatants] = useState<Record<string, boolean>>({});
  const [globalGoal, setGlobalGoal] = useState("");
  const [roleIntents, setRoleIntents] = useState<Record<string, string>>({});
  const [restrictionsText, setRestrictionsText] = useState<Record<string, string>>({});
  const [narrativeLimits, setNarrativeLimits] = useState<Record<string, string>>({});
  const [aooPolicy, setAooPolicy] = useState<"auto_engine" | "copilot_prompt">("auto_engine");
  const [visibilityPolicy, setVisibilityPolicy] = useState<
    "combatant_perception" | "gm_tactical"
  >("combatant_perception");
  const [pauseHeroDown, setPauseHeroDown] = useState(true);
  const [pauseHeroDownSession, setPauseHeroDownSession] = useState(false);
  const [pauseLastEnemy, setPauseLastEnemy] = useState(false);
  const [pauseLastEnemySession, setPauseLastEnemySession] = useState(false);
  const [pauseAtRound, setPauseAtRound] = useState("");
  const [pauseAtRoundSession, setPauseAtRoundSession] = useState(false);
  const [hpWatchCombatantId, setHpWatchCombatantId] = useState("");
  const [hpWatchPercent, setHpWatchPercent] = useState("30");
  const [hpWatchSession, setHpWatchSession] = useState(false);

  // Cronômetro de espera enquanto o turno está em um combatente delegado
  const [waitSeconds, setWaitSeconds] = useState(0);

  const shouldLoad = hasEncounter && phase !== "closed";

  const refresh = useCallback(async () => {
    if (!shouldLoad) return;
    try {
      const res = await gmFetch<SessionDelegationOverviewDto>(
        `/api/mesa/${campaignId}/sessoes/${sessionId}/copilot-delegation`,
      );
      setData(res);
    } catch {
      // Silencia falha transitória para não travar o painel do Mestre
    }
  }, [shouldLoad, campaignId, sessionId]);

  useEffect(() => {
    if (!shouldLoad) return;
    let active = true;
    gmFetch<SessionDelegationOverviewDto>(
      `/api/mesa/${campaignId}/sessoes/${sessionId}/copilot-delegation`,
    )
      .then((res) => {
        if (!active) return;
        setData(res);
      })
      .catch(() => {
        if (!active) return;
        setData(null);
      });
    return () => {
      active = false;
    };
  }, [shouldLoad, campaignId, sessionId, revision, delegationSignal]);

  const activeDelegation =
    data?.delegation &&
    (data.delegation.status === "active" || data.delegation.status === "paused_for_gm")
      ? data.delegation
      : null;

  const actingId = data?.isPendingAoo ? data.pendingAooReactorId : data?.currentActorId;
  const isDelegatedTurnNow = Boolean(
    activeDelegation &&
      activeDelegation.status === "active" &&
      phase === "combat" &&
      actingId &&
      activeDelegation.delegatedCombatantIds.includes(actingId),
  );

  useEffect(() => {
    if (!isDelegatedTurnNow) return;
    const startedAt = Date.now();
    const timer = setInterval(() => {
      setWaitSeconds(Math.max(0, Math.floor((Date.now() - startedAt) / 1000)));
    }, 1000);
    return () => clearInterval(timer);
  }, [isDelegatedTurnNow, revision, actingId]);

  if (
    !shouldLoad ||
    !data ||
    !data.delegatedCombatFeatureEnabled ||
    !data.delegatedCombatAllowedForUser ||
    !data.encounterRunId
  ) {
    return null;
  }

  const effectiveClientId =
    selectedClientId &&
    data.authorizedClients.some((c) => c.clientId === selectedClientId)
      ? selectedClientId
      : (data.authorizedClients.find((c) => c.hasDelegateScope)?.clientId ??
        data.authorizedClients[0]?.clientId ??
        "");

  const chosenIds = data.eligibleCombatants
    .filter((c) => selectedCombatants[c.id])
    .map((c) => c.id);

  async function handleActivate(e: React.FormEvent) {
    e.preventDefault();
    if (!effectiveClientId || chosenIds.length === 0 || !globalGoal.trim()) return;
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      const combatantDirectives: DelegationDirective["combatantDirectives"] = {};
      for (const cid of chosenIds) {
        const comb = data?.eligibleCombatants.find((c) => c.id === cid);
        const restrictions = (restrictionsText[cid] ?? "")
          .split(/\r?\n/)
          .map((s) => s.trim())
          .filter(Boolean);
        combatantDirectives[cid] = {
          roleIntent:
            roleIntents[cid]?.trim() ||
            `Agir taticamente como ${comb?.name ?? cid} respeitando regras e riscos reais.`,
          tacticalGoals: [],
          restrictions,
          victoryConditions: [],
          defeatOrRetreatConditions: [],
          narrativeLimits: narrativeLimits[cid]?.trim() || "",
        };
      }

      const hpPctNum = Number(hpWatchPercent);
      const roundNum = Number(pauseAtRound);
      const directive: DelegationDirective = {
        globalGoal: globalGoal.trim(),
        combatantDirectives,
        stopConditions: {
          pauseIfCombatantHpPercentBelow:
            hpWatchCombatantId && Number.isInteger(hpPctNum) && hpPctNum >= 1 && hpPctNum <= 99
              ? [
                  {
                    combatantId: hpWatchCombatantId,
                    thresholdPercent: hpPctNum,
                    pauseSessionOnTrigger: hpWatchSession,
                  },
                ]
              : [],
          pauseIfAnyHeroDown: {
            enabled: pauseHeroDown,
            pauseSessionOnTrigger: pauseHeroDownSession,
          },
          pauseAtRound:
            pauseAtRound.trim() && Number.isInteger(roundNum) && roundNum >= 1
              ? { round: roundNum, pauseSessionOnTrigger: pauseAtRoundSession }
              : null,
          pauseOnLastEnemy: {
            enabled: pauseLastEnemy,
            pauseSessionOnTrigger: pauseLastEnemySession,
          },
        },
        aooPolicy,
        visibilityPolicy,
        maxActionsPerTurn: 6,
      };

      await gmFetch(
        `/api/mesa/${campaignId}/sessoes/${sessionId}/copilot-delegation`,
        {
          method: "POST",
          json: {
            allowedClientId: effectiveClientId,
            delegatedCombatantIds: chosenIds,
            directive,
            ttlMinutes: 120,
          },
        },
      );
      setFeedback("Delegação tática ativada para este encontro.");
      setExpanded(false);
      await refresh();
      onMutated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao ativar delegação.");
    } finally {
      setBusy(false);
    }
  }

  async function handleControl(
    action:
      | "pause"
      | "resume"
      | "revoke"
      | "remove_combatant"
      | "fallback_local_turn",
    combatantId?: string,
  ) {
    if (!activeDelegation) return;
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      await gmFetch(
        `/api/mesa/${campaignId}/sessoes/${sessionId}/copilot-delegation/${activeDelegation.id}`,
        {
          method: "POST",
          json: {
            action,
            ...(combatantId ? { combatantId } : {}),
          },
        },
      );
      const msgs: Record<typeof action, string> = {
        pause: "Delegação pausada para revisão do Mestre.",
        resume: "Delegação retomada.",
        revoke: "Delegação revogada imediatamente — controle manual restaurado.",
        remove_combatant: "Combatente reassumido manualmente pelo Mestre.",
        fallback_local_turn:
          "Motor local do DVinte executou 1 turno (delegação preservada).",
      };
      setFeedback(msgs[action]);
      await refresh();
      onMutated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha no controle da delegação.");
    } finally {
      setBusy(false);
    }
  }

  const combatantName = (id: string) =>
    data.eligibleCombatants.find((c) => c.id === id)?.name ?? id;

  return (
    <div className="space-y-2 rounded-lg border border-indigo-900/60 bg-[#15121d] px-2.5 py-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <span
            className={`inline-block h-2 w-2 rounded-full ${
              activeDelegation?.status === "active"
                ? "bg-indigo-400"
                : activeDelegation?.status === "paused_for_gm"
                  ? "bg-amber-400"
                  : "bg-stone-500"
            }`}
            aria-hidden="true"
          />
          <span className="text-[11px] font-semibold text-[#ede6f8]">
            Delegação Tática:{" "}
            <span
              className={
                activeDelegation?.status === "active"
                  ? "text-indigo-300"
                  : activeDelegation?.status === "paused_for_gm"
                    ? "text-amber-300"
                    : "text-[#9f8a73]"
              }
            >
              {activeDelegation?.status === "active"
                ? `Ativa (${activeDelegation.delegatedCombatantIds.length})`
                : activeDelegation?.status === "paused_for_gm"
                  ? "Pausada p/ Mestre"
                  : "Desligada"}
            </span>
          </span>
        </div>
        {!activeDelegation && (
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="rounded-full border border-indigo-700/70 bg-indigo-950/50 px-2.5 py-0.5 text-[11px] font-medium text-indigo-200 hover:border-indigo-400"
          >
            {expanded ? "Fechar" : "Configurar delegação"}
          </button>
        )}
      </div>

      {error && <p className="text-[10px] text-red-300">{error}</p>}
      {feedback && <p className="text-[10px] text-emerald-300">{feedback}</p>}

      {activeDelegation && (
        <div className="space-y-2">
          {isDelegatedTurnNow && (
            <div className="flex items-center justify-between gap-2 rounded border border-amber-600/70 bg-amber-950/40 px-2 py-1.5">
              <span className="text-[11px] font-semibold text-amber-200">
                Turno delegado ao Copiloto: {data.currentActorName}
              </span>
              <span className="text-[10px] font-mono text-amber-300">
                {waitSeconds}s
              </span>
            </div>
          )}

          {activeDelegation.status === "paused_for_gm" && (
            <div className="rounded border border-amber-700/70 bg-amber-950/30 px-2 py-1.5 text-[10px] text-amber-200">
              <strong>Pausada para o Mestre:</strong>{" "}
              {activeDelegation.pauseReason ?? "Gatilho acionado."} (Ações já resolvidas pelo motor permanecem intactas.)
            </div>
          )}

          <p className="text-[10px] text-[#c7bdd8]">
            <strong>Objetivo:</strong> {activeDelegation.directive.globalGoal}
          </p>
          <p className="text-[10px] text-[#9b8fb0]">
            AoO: {activeDelegation.directive.aooPolicy === "auto_engine" ? "Motor automático" : "Prompt Copiloto"} ·
            Visão: {activeDelegation.directive.visibilityPolicy === "combatant_perception" ? "Percepção do combatente" : "Tática do Mestre"}
          </p>

          <div className="space-y-1">
            {activeDelegation.delegatedCombatantIds.map((cid) => (
              <div
                key={cid}
                className="flex items-center justify-between gap-2 rounded border border-[#2d2640] bg-[#1c1828] px-2 py-1"
              >
                <span className="text-[10px] font-medium text-[#ede6f8]">
                  {combatantName(cid)}
                </span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleControl("remove_combatant", cid)}
                  className="rounded border border-[#4a3f63] px-2 py-0.5 text-[10px] text-[#d5cae8] hover:border-red-400 hover:text-red-200 disabled:opacity-50"
                >
                  Assumir manual
                </button>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap gap-1.5 pt-0.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleControl("revoke")}
              className="rounded bg-red-800/80 px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-red-700 disabled:opacity-50"
            >
              Assumir Manual Agora
            </button>
            {isDelegatedTurnNow && !data.isPendingAoo && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleControl("fallback_local_turn")}
                className="rounded bg-sky-800/80 px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-sky-700 disabled:opacity-50"
              >
                Fallback Motor Local (1 turno)
              </button>
            )}
            {activeDelegation.status === "active" ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleControl("pause")}
                className="rounded border border-amber-700/70 bg-amber-950/40 px-2.5 py-1 text-[10px] font-medium text-amber-200 hover:border-amber-500 disabled:opacity-50"
              >
                Pausar delegação
              </button>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleControl("resume")}
                className="rounded bg-emerald-700 px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-emerald-600 disabled:opacity-50"
              >
                Retomar delegação
              </button>
            )}
          </div>
        </div>
      )}

      {!activeDelegation && expanded && (
        <form onSubmit={handleActivate} className="space-y-2 border-t border-[#2d2640] pt-2">
          <p className="text-[10px] text-[#b4a7cb]">
            Somente combatentes sem dono jogador (inimigos e NPCs aliados) podem ser delegados.
            O motor do DVinte resolve 100% dos dados, regras e consequências.
          </p>

          {data.authorizedClients.length === 0 ? (
            <p className="rounded border border-amber-800/60 bg-amber-950/30 p-2 text-[10px] text-amber-200">
              Nenhuma conexão IA autorizada nesta campanha. Conecte seu cliente em{" "}
              <Link href="/mesa/conexoes-ia" className="underline">
                /mesa/conexoes-ia
              </Link>{" "}
              com o escopo <code>session:combat:delegate</code>.
            </p>
          ) : (
            <label className="flex flex-col gap-1 text-[10px] text-[#c7bdd8]">
              Cliente IA autorizado *
              <select
                value={effectiveClientId}
                onChange={(e) => setSelectedClientId(e.target.value)}
                className="rounded border border-[#3a3052] bg-[#100d17] px-2 py-1 text-[11px] text-[#ede6f8]"
              >
                {data.authorizedClients.map((c) => (
                  <option key={c.clientId} value={c.clientId}>
                    {c.clientName} {c.hasDelegateScope ? "(escopo OK)" : "(pedirá consentimento 3C)"}
                  </option>
                ))}
              </select>
            </label>
          )}

          <div className="space-y-1">
            <span className="text-[10px] font-medium text-[#c7bdd8]">
              Combatentes elegíveis (!ownerId) *
            </span>
            {data.eligibleCombatants.length === 0 ? (
              <p className="text-[10px] text-[#9b8fb0]">Nenhum combatente elegível neste encontro.</p>
            ) : (
              data.eligibleCombatants.map((c) => {
                const checked = Boolean(selectedCombatants[c.id]);
                return (
                  <div
                    key={c.id}
                    className="space-y-1 rounded border border-[#2d2640] bg-[#1c1828] p-1.5"
                  >
                    <label className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 text-[11px] text-[#ede6f8]">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setSelectedCombatants((prev) => ({
                              ...prev,
                              [c.id]: !prev[c.id],
                            }))
                          }
                          className="accent-indigo-500"
                        />
                        {c.name}{" "}
                        <span className="text-[10px] text-[#9b8fb0]">
                          ({c.team === "party" ? "NPC aliado" : "Inimigo"} · {c.hp}/{c.maxHp} PV)
                        </span>
                      </span>
                    </label>
                    {checked && (
                      <div className="space-y-1 pl-4">
                        <input
                          value={roleIntents[c.id] ?? ""}
                          onChange={(e) =>
                            setRoleIntents((prev) => ({ ...prev, [c.id]: e.target.value }))
                          }
                          placeholder="Papel tático (ex.: defender o altar / segurar a linha)"
                          className="w-full rounded border border-[#3a3052] bg-[#100d17] px-2 py-1 text-[10px] text-[#ede6f8]"
                        />
                        <input
                          value={restrictionsText[c.id] ?? ""}
                          onChange={(e) =>
                            setRestrictionsText((prev) => ({ ...prev, [c.id]: e.target.value }))
                          }
                          placeholder="Restrições (ex.: evitar fogo amigo; não fugir do altar)"
                          className="w-full rounded border border-[#3a3052] bg-[#100d17] px-2 py-1 text-[10px] text-[#ede6f8]"
                        />
                        <input
                          value={narrativeLimits[c.id] ?? ""}
                          onChange={(e) =>
                            setNarrativeLimits((prev) => ({ ...prev, [c.id]: e.target.value }))
                          }
                          placeholder="Limites narrativos / risco real (ex.: pode cair ou morrer)"
                          className="w-full rounded border border-[#3a3052] bg-[#100d17] px-2 py-1 text-[10px] text-[#ede6f8]"
                        />
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          <label className="flex flex-col gap-1 text-[10px] text-[#c7bdd8]">
            Objetivo tático geral e limites do encontro *
            <textarea
              required
              rows={2}
              value={globalGoal}
              onChange={(e) => setGlobalGoal(e.target.value)}
              placeholder="Ex.: Combate real sem resultado imposto. A criatura de fogo protege o altar; Tharion tenta segurar a linha."
              className="rounded border border-[#3a3052] bg-[#100d17] px-2 py-1 text-[11px] text-[#ede6f8]"
            />
          </label>

          <div className="grid gap-2 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-[10px] text-[#c7bdd8]">
              Ataques de Oportunidade
              <select
                value={aooPolicy}
                onChange={(e) =>
                  setAooPolicy(e.target.value as "auto_engine" | "copilot_prompt")
                }
                className="rounded border border-[#3a3052] bg-[#100d17] px-2 py-1 text-[10px] text-[#ede6f8]"
              >
                <option value="auto_engine">Motor automático (padrão)</option>
                <option value="copilot_prompt">Prompt ao Copiloto (opt-in)</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-[10px] text-[#c7bdd8]">
              Visibilidade do combatente
              <select
                value={visibilityPolicy}
                onChange={(e) =>
                  setVisibilityPolicy(
                    e.target.value as "combatant_perception" | "gm_tactical",
                  )
                }
                className="rounded border border-[#3a3052] bg-[#100d17] px-2 py-1 text-[10px] text-[#ede6f8]"
              >
                <option value="combatant_perception">Percepção real (padrão)</option>
                <option value="gm_tactical">Visão tática do Mestre</option>
              </select>
            </label>
          </div>

          <div className="space-y-1.5 rounded border border-[#2d2640] bg-[#1c1828] p-2">
            <p className="text-[10px] font-semibold text-[#d5cae8]">
              Gatilhos de pausa pós-ação (nunca desfazem ação resolvida)
            </p>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-[#c7bdd8]">
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={pauseHeroDown}
                  onChange={(e) => setPauseHeroDown(e.target.checked)}
                />
                Se qualquer herói cair
              </label>
              {pauseHeroDown && (
                <label className="flex items-center gap-1 text-amber-300">
                  <input
                    type="checkbox"
                    checked={pauseHeroDownSession}
                    onChange={(e) => setPauseHeroDownSession(e.target.checked)}
                  />
                  Pausar sessão inteira
                </label>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-[#c7bdd8]">
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={pauseLastEnemy}
                  onChange={(e) => setPauseLastEnemy(e.target.checked)}
                />
                Quando restar 1 inimigo
              </label>
              {pauseLastEnemy && (
                <label className="flex items-center gap-1 text-amber-300">
                  <input
                    type="checkbox"
                    checked={pauseLastEnemySession}
                    onChange={(e) => setPauseLastEnemySession(e.target.checked)}
                  />
                  Pausar sessão inteira
                </label>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[10px] text-[#c7bdd8]">
              <span>PV abaixo de %:</span>
              <select
                value={hpWatchCombatantId}
                onChange={(e) => setHpWatchCombatantId(e.target.value)}
                className="rounded border border-[#3a3052] bg-[#100d17] px-1.5 py-0.5 text-[10px]"
              >
                <option value="">Nenhum</option>
                {data.eligibleCombatants.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              {hpWatchCombatantId && (
                <>
                  <input
                    type="number"
                    min={1}
                    max={99}
                    value={hpWatchPercent}
                    onChange={(e) => setHpWatchPercent(e.target.value)}
                    className="w-12 rounded border border-[#3a3052] bg-[#100d17] px-1 py-0.5 text-[10px]"
                  />
                  <span>%</span>
                  <label className="flex items-center gap-1 text-amber-300">
                    <input
                      type="checkbox"
                      checked={hpWatchSession}
                      onChange={(e) => setHpWatchSession(e.target.checked)}
                    />
                    Pausar sessão
                  </label>
                </>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[10px] text-[#c7bdd8]">
              <span>Pausar na rodada:</span>
              <input
                type="number"
                min={1}
                max={100}
                value={pauseAtRound}
                onChange={(e) => setPauseAtRound(e.target.value)}
                placeholder="—"
                className="w-14 rounded border border-[#3a3052] bg-[#100d17] px-1.5 py-0.5 text-[10px]"
              />
              {pauseAtRound.trim() && (
                <label className="flex items-center gap-1 text-amber-300">
                  <input
                    type="checkbox"
                    checked={pauseAtRoundSession}
                    onChange={(e) => setPauseAtRoundSession(e.target.checked)}
                  />
                  Pausar sessão
                </label>
              )}
            </div>
          </div>

          <button
            type="submit"
            disabled={busy || !effectiveClientId || chosenIds.length === 0 || !globalGoal.trim()}
            className="w-full rounded-lg bg-indigo-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
          >
            {busy ? "Ativando..." : `Ativar delegação (${chosenIds.length} combatente(s))`}
          </button>
        </form>
      )}

      {data.recentAudit.length > 0 && (
        <div className="border-t border-[#2d2640] pt-1.5">
          <button
            type="button"
            onClick={() => setShowAudit((v) => !v)}
            className="text-[10px] font-medium text-indigo-300 hover:text-indigo-200"
          >
            {showAudit ? "Ocultar" : "Ver"} auditoria privada da delegação ({data.recentAudit.length})
          </button>
          {showAudit && (
            <div className="mt-1.5 max-h-36 space-y-1 overflow-y-auto">
              {data.recentAudit.map((ev) => (
                <div
                  key={ev.id}
                  className="rounded border border-purple-900/50 bg-purple-950/20 px-2 py-1 text-[10px] text-purple-200"
                >
                  <p>{ev.summary}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
