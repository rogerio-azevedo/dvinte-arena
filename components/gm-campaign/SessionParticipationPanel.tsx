"use client";

import { useState } from "react";
import {
  DEFAULT_GM_PC_RESOURCE_PERMISSIONS,
  normalizeCampaignAbsencePolicy,
  normalizeMemberAbsencePreference,
  PC_AI_TACTIC_LABELS,
  PC_LEASE_CONTROLLER_LABELS,
  type GmCampaignAbsencePolicy,
  type GmPcTacticalPosture,
} from "@/lib/game/gm-campaign/pc-control";
import {
  PARTICIPATION_MODE_LABELS,
  type GmSessionCoverageController,
  type GmSessionParticipationMode,
  type PublicSessionParticipationView,
} from "@/lib/game/gm-campaign/session-participation";
import type { GmSessionSnapshot } from "@/lib/game/gm-campaign/types";
import { gmFetch, newIdempotencyKey } from "./client-api";

export function participationBadgeClasses(
  mode: GmSessionParticipationMode,
  deferred = false,
): string {
  if (mode === "absent_excluded") {
    return deferred
      ? "border-orange-700/60 bg-orange-950/40 text-orange-200"
      : "border-zinc-600/70 bg-zinc-900/70 text-zinc-300";
  }
  if (mode === "absent_covered") {
    return "border-sky-700/60 bg-sky-950/40 text-sky-200";
  }
  return "border-emerald-700/50 bg-emerald-950/30 text-emerald-200";
}

export function participationShortLabel(
  part?: PublicSessionParticipationView | null,
): string {
  if (!part || part.mode === "available") return "Na sessão";
  if (part.mode === "absent_excluded") {
    return part.deferredExclusionActive
      ? "Fora no próximo encontro"
      : "Fora da sessão";
  }
  const ctrl = part.coverageController
    ? PC_LEASE_CONTROLLER_LABELS[part.coverageController]
    : "Cobertura";
  return `Cobertura · ${ctrl}`;
}

interface SessionParticipationPanelProps {
  snapshot: GmSessionSnapshot;
  busy: boolean;
  onUpdated: () => void | Promise<void>;
}

export function SessionParticipationPanel({
  snapshot,
  busy,
  onUpdated,
}: SessionParticipationPanelProps) {
  const [editingHeroId, setEditingHeroId] = useState<string | null>(null);
  const [selectedMode, setSelectedMode] =
    useState<GmSessionParticipationMode>("absent_excluded");
  const [coverageController, setCoverageController] =
    useState<GmSessionCoverageController>("gm_manual");
  const [coverageTactic, setCoverageTactic] =
    useState<GmPcTacticalPosture>("balanced");
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const campaignPolicy: GmCampaignAbsencePolicy = normalizeCampaignAbsencePolicy(
    snapshot.settings.absenceControlPolicy,
  );
  const pcControlEnabled = snapshot.pcTemporaryControlEnabled === true;
  const inCombat = snapshot.phase === "combat" && Boolean(snapshot.encounter);
  const activeCombatIds = new Set(
    (snapshot.encounter?.combat.combatants ?? []).map((c) => c.id),
  );
  const playerMembers = snapshot.members.filter((m) => m.role === "player" && m.heroId);

  if (playerMembers.length === 0) return null;

  async function postParticipation(payload: Record<string, unknown>) {
    setSubmitting(true);
    setLocalError(null);
    try {
      await gmFetch(
        `/api/mesa/${snapshot.campaignId}/sessoes/${snapshot.sessionId}/participation`,
        {
          method: "POST",
          json: {
            ...payload,
            expectedRevision: snapshot.revision,
            idempotencyKey: newIdempotencyKey("part"),
          },
        },
      );
      setEditingHeroId(null);
      setReason("");
      await onUpdated();
    } catch (err) {
      setLocalError(
        err instanceof Error
          ? err.message
          : "Não foi possível atualizar a participação na sessão.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  function openEditorFor(member: GmSessionSnapshot["members"][number]) {
    if (!member.heroId) return;
    const currentMode = member.participation?.mode ?? "available";
    const pref = normalizeMemberAbsencePreference(member.absencePreference);
    setEditingHeroId(member.heroId);
    setSelectedMode(currentMode === "available" ? "absent_excluded" : currentMode);
    setCoverageController(
      member.participation?.coverageController ??
        (campaignPolicy.allowGmManual && pref.allowGmManual ? "gm_manual" : "game_ai"),
    );
    setCoverageTactic(
      member.participation?.coverageAiTactic ?? pref.preferredAiTactic ?? "balanced",
    );
    setReason(member.participation?.reason ?? "");
    setLocalError(null);
  }

  const effectiveCount = playerMembers.filter(
    (m) => m.participation?.mode !== "absent_excluded",
  ).length;

  return (
    <div className="space-y-2.5 rounded-xl border border-[#3a2a1c] bg-[#16100c] p-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div>
          <p className="font-semibold text-[#f0c36a]">Participação na Sessão</p>
          <p className="text-[10px] text-[#8f7b65]">
            Formação efetiva: {effectiveCount}/{playerMembers.length} herói(s) · roster e posse
            permanecem intactos.
          </p>
        </div>
      </div>

      {localError && (
        <p className="rounded-lg border border-red-700/60 bg-red-950/40 px-2.5 py-1.5 text-[11px] text-red-200">
          {localError}
        </p>
      )}

      <div className="space-y-2">
        {playerMembers.map((m) => {
          const heroId = m.heroId!;
          const part = m.participation ?? null;
          const mode: GmSessionParticipationMode = part?.mode ?? "available";
          const pref = normalizeMemberAbsencePreference(m.absencePreference);
          const isEditing = editingHeroId === heroId;
          const heroInActiveCombat = activeCombatIds.has(heroId);
          const isOnline = m.presenceState === "online";

          const canCoverManual =
            pcControlEnabled &&
            campaignPolicy.allowTemporaryControl &&
            campaignPolicy.allowGmManual &&
            pref.allowGmManual &&
            !isOnline;
          const canCoverAi =
            pcControlEnabled &&
            campaignPolicy.allowTemporaryControl &&
            campaignPolicy.allowLocalAi &&
            pref.allowLocalAi &&
            !isOnline;
          const canCoverAny = canCoverManual || canCoverAi;

          return (
            <div
              key={heroId}
              className="space-y-2 rounded-lg border border-[#2d2117] bg-[#1b130f] p-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <div className="min-w-0">
                  <p className="truncate font-semibold text-[#f3e6d0]">
                    {m.heroName}{" "}
                    <span className="font-normal text-[#8f7b65]">({m.alias})</span>
                  </p>
                  <span
                    className={`mt-0.5 inline-block rounded-full border px-2 py-0.5 text-[10px] font-medium ${participationBadgeClasses(
                      mode,
                      Boolean(part?.deferredExclusionActive),
                    )}`}
                  >
                    {participationShortLabel(part)}
                  </span>
                </div>
                {snapshot.phase !== "closed" && (
                  <button
                    type="button"
                    disabled={busy || submitting}
                    onClick={() => (isEditing ? setEditingHeroId(null) : openEditorFor(m))}
                    className="rounded border border-[#3a2a1c] bg-[#221812] px-2 py-1 text-[10px] font-medium text-[#f0c36a] hover:border-[#d4a054] disabled:opacity-50"
                  >
                    {isEditing ? "Fechar" : "Ajustar"}
                  </button>
                )}
              </div>

              {part?.lateArrivalPendingReview && (
                <div className="space-y-1.5 rounded-lg border border-amber-600/60 bg-amber-950/35 p-2 text-[11px] text-amber-100">
                  <p className="font-semibold text-amber-200">
                    Chegada tardia detectada ({m.alias} conectou-se)
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {mode === "absent_excluded" && (
                      <button
                        type="button"
                        disabled={busy || submitting}
                        onClick={() =>
                          void postParticipation({ action: "rejoin", heroId })
                        }
                        className="rounded bg-emerald-700 px-2 py-1 text-[10px] font-semibold text-white hover:bg-emerald-600 disabled:opacity-50"
                      >
                        {inCombat && !heroInActiveCombat
                          ? "Agendar reinclusão após o combate"
                          : "Reincluir na formação"}
                      </button>
                    )}
                    {mode === "absent_excluded" && inCombat && !heroInActiveCombat && (
                      <button
                        type="button"
                        disabled={busy || submitting || snapshot.encounter?.paused}
                        onClick={() =>
                          void postParticipation({
                            action: "reinforce_combat",
                            heroId,
                            reason: `Chegada tardia de ${m.alias}`,
                          })
                        }
                        className="rounded bg-[#c45c26] px-2 py-1 text-[10px] font-semibold text-white hover:bg-[#d9692f] disabled:opacity-50"
                      >
                        Inserir como reforço agora
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busy || submitting}
                      onClick={() =>
                        void postParticipation({
                          action: "acknowledge_late_arrival",
                          heroId,
                        })
                      }
                      className="rounded border border-[#4a3623] px-2 py-1 text-[10px] text-[#e6d7be] hover:text-white disabled:opacity-50"
                    >
                      Dispensar aviso
                    </button>
                  </div>
                </div>
              )}

              {isEditing && (
                <div className="space-y-2 border-t border-[#2d2117] pt-2">
                  <div className="space-y-1">
                    {(
                      ["available", "absent_excluded", "absent_covered"] as const
                    ).map((opt) => {
                      const disabledOpt = opt === "absent_covered" && !canCoverAny;
                      return (
                        <label
                          key={opt}
                          className={`flex items-center gap-2 text-[11px] ${
                            disabledOpt ? "text-[#7a6957]" : "text-[#e6d7be]"
                          }`}
                        >
                          <input
                            type="radio"
                            name={`part-mode-${heroId}`}
                            disabled={disabledOpt}
                            checked={selectedMode === opt}
                            onChange={() => setSelectedMode(opt)}
                            className="accent-[#c45c26]"
                          />
                          <span>
                            {PARTICIPATION_MODE_LABELS[opt]}
                            {opt === "absent_excluded" && " (padrão para ausência total)"}
                          </span>
                        </label>
                      );
                    })}
                  </div>

                  {selectedMode === "absent_excluded" && inCombat && heroInActiveCombat && (
                    <p className="rounded border border-orange-800/60 bg-orange-950/30 p-2 text-[10px] text-orange-200">
                      Em combate ativo, {m.heroName} permanece na iniciativa e no histórico desta
                      luta; a exclusão vale a partir do próximo encontro.
                    </p>
                  )}

                  {selectedMode === "absent_covered" && canCoverAny && (
                    <div className="space-y-2 rounded border border-sky-900/50 bg-sky-950/20 p-2 text-[11px]">
                      <div className="flex flex-wrap gap-2">
                        <label className="flex items-center gap-1.5">
                          <input
                            type="radio"
                            name={`part-ctrl-${heroId}`}
                            disabled={!canCoverManual}
                            checked={coverageController === "gm_manual"}
                            onChange={() => setCoverageController("gm_manual")}
                            className="accent-[#c45c26]"
                          />
                          Manual — Mestre
                        </label>
                        <label className="flex items-center gap-1.5">
                          <input
                            type="radio"
                            name={`part-ctrl-${heroId}`}
                            disabled={!canCoverAi}
                            checked={coverageController === "game_ai"}
                            onChange={() => setCoverageController("game_ai")}
                            className="accent-[#c45c26]"
                          />
                          IA local
                        </label>
                      </div>
                      {coverageController === "game_ai" && (
                        <select
                          value={coverageTactic}
                          onChange={(e) =>
                            setCoverageTactic(e.target.value as GmPcTacticalPosture)
                          }
                          className="w-full rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1 text-[11px] text-[#f3e6d0]"
                        >
                          {(Object.keys(PC_AI_TACTIC_LABELS) as GmPcTacticalPosture[]).map(
                            (t) => (
                              <option key={t} value={t}>
                                {PC_AI_TACTIC_LABELS[t]}
                              </option>
                            ),
                          )}
                        </select>
                      )}
                      <p className="text-[10px] text-[#9bb3c7]">
                        Cria concessão por encontro respeitando os limites de consentimento de{" "}
                        {m.alias} (recursos conservadores por padrão).
                      </p>
                    </div>
                  )}

                  {!canCoverAny && (
                    <p className="text-[10px] text-[#8f7b65]">
                      {isOnline
                        ? "Cobertura indisponível enquanto o jogador estiver Online."
                        : !pcControlEnabled
                          ? "Cobertura temporária desligada neste ambiente."
                          : "Cobertura exige política da campanha + autorização prévia do jogador."}
                    </p>
                  )}

                  <input
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Motivo / combinado do grupo (opcional)"
                    maxLength={240}
                    className="w-full rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1 text-[11px] text-[#f3e6d0]"
                  />

                  <div className="flex justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => setEditingHeroId(null)}
                      className="rounded border border-[#3a2a1c] px-2.5 py-1 text-[10px] text-[#b9a48a]"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      disabled={busy || submitting}
                      onClick={() =>
                        void postParticipation({
                          action: "set_mode",
                          heroId,
                          mode: selectedMode,
                          ...(selectedMode === "absent_covered"
                            ? {
                                coverage: {
                                  controller:
                                    coverageController === "gm_manual" && !canCoverManual
                                      ? "game_ai"
                                      : coverageController === "game_ai" && !canCoverAi
                                        ? "gm_manual"
                                        : coverageController,
                                  aiTactic: coverageTactic,
                                  allowedResources: { ...DEFAULT_GM_PC_RESOURCE_PERMISSIONS },
                                },
                              }
                            : {}),
                          reason: reason.trim(),
                        })
                      }
                      className="rounded bg-[#c45c26] px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-[#d9692f] disabled:opacity-50"
                    >
                      {submitting ? "Salvando..." : "Salvar decisão"}
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
