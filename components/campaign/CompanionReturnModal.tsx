"use client";

import { useMemo, useState } from "react";
import {
  ANIMAL_COMPANION_TRICKS,
  type AnimalCompanionTrickId,
} from "@/lib/rules/companions";
import type {
  CorpseBodyState,
  DeathCause,
  P5ResurrectionSpellId,
} from "@/lib/rules/spells/p5-resurrection";
import type {
  StoryDeadCompanionEvaluation,
  StoryTempleServiceOption,
} from "@/lib/campaign/companion-return";

type ReturnTab = "cleric" | "temple" | "druid-ritual";

export interface LegacyValidationSubmitPayload {
  companionId: string;
  deathAtElapsedSeconds: number;
  deathCause: Exclude<DeathCause, "unknown">;
  bodyState: CorpseBodyState;
  explicitUserConfirmed: boolean;
  notePt?: string;
}

export interface ClericResurrectSubmitPayload {
  companionId: string;
  casterHeroId: string;
  spellId: P5ResurrectionSpellId;
  selectedSource?:
    | { kind: "prepared"; preparedEntryId: string }
    | { kind: "scroll"; instanceId: string; ownerHeroId: string };
}

export interface TempleServiceSubmitPayload {
  companionId: string;
  serviceKind: StoryTempleServiceOption["serviceKind"];
  paymentMode: "gold-only" | "own-diamonds-plus-fee";
}

export interface DruidRitualSubmitPayload {
  companionId: string;
  ownerHeroId: string;
  newSpeciesId: string;
  newName: string;
  knownTricks: AnimalCompanionTrickId[];
  bonusTricks: AnimalCompanionTrickId[];
  confirmedSeparateNewAnimal: boolean;
  confirmedDuplicateNameIsNewAnimal?: boolean;
}

export interface SanctuaryBuyDiamondPayload {
  buyerHeroId: string;
  diamondItemId: "diamond-500gp" | "diamond-1000gp" | "diamond-5000gp" | "diamond-10000gp";
  quantity: number;
}

export interface CompanionReturnModalProps {
  evaluation: StoryDeadCompanionEvaluation;
  currentClockElapsedSeconds: number;
  currentClockLabelPt: string;
  busy?: boolean;
  canValidateLegacy?: boolean;
  /** Em Co-op, herói controlado pelo jogador local (para restringir conjuração/compra ao dono). */
  controlledHeroId?: string | null;
  /** Lista resumida de heróis do grupo para seleção do comprador de diamante no santuário (Solo). */
  partyHeroes?: ReadonlyArray<{ id: string; name: string; goldCp?: number }>;
  /** Em Co-op, indica se o jogador atual é o dono do companheiro e pode conceder consentimento. */
  canGrantCoopConsent?: boolean;
  /** Em Co-op, indica se o jogador atual pode marcar prontidão para avanço longo de relógio. */
  canMarkCoopClockReady?: boolean;
  feedback?: string | null;
  error?: string | null;
  onClose: () => void;
  onValidateLegacyDeath?: (payload: LegacyValidationSubmitPayload) => void;
  onCastClericResurrection?: (payload: ClericResurrectSubmitPayload) => void;
  onGrantCoopConsent?: (companionId: string, spellId: P5ResurrectionSpellId) => void;
  onMarkCoopClockReady?: (
    companionId: string,
    actionKind: "druid-ritual-24h" | "temple-travel",
  ) => void;
  onExecuteTempleService?: (payload: TempleServiceSubmitPayload) => void;
  onBuySanctuaryDiamond?: (payload: SanctuaryBuyDiamondPayload) => void;
  onExecuteDruidRitual?: (payload: DruidRitualSubmitPayload) => void;
}

const VALIDATABLE_CAUSES: Array<{ id: Exclude<DeathCause, "unknown">; labelPt: string }> = [
  { id: "hp-damage", labelPt: "Dano letal (−10 PV)" },
  { id: "death-effect", labelPt: "Efeito de morte (ex.: Dedo da Morte)" },
  { id: "disintegrate", labelPt: "Desintegração (restos em pó)" },
  { id: "turned-undead", labelPt: "Transformado em morto-vivo" },
  { id: "old-age", labelPt: "Velhice" },
];

const BODY_STATES: Array<{ id: CorpseBodyState; labelPt: string }> = [
  { id: "whole", labelPt: "Corpo inteiro junto ao grupo" },
  { id: "partial", labelPt: "Pequena porção do corpo" },
  { id: "destroyed", labelPt: "Corpo totalmente destruído" },
  { id: "left-behind", labelPt: "Corpo deixado para trás / inacessível" },
];

function formatGpFromCp(cp: number): string {
  return `${Math.floor(Math.max(0, cp) / 100).toLocaleString("pt-BR")} PO`;
}

/**
 * Modal isolado de retorno de companheiro morto (Preparar grupo — Modo História Solo/Co-op).
 * - Aplica D4: exibe painel explícito de validação de morte legada quando metadados faltam,
 *   bloqueando alterações automáticas em saves reais até confirmação do usuário.
 * - Aplica D1/D2/D3/D5: apresenta Clérigo (diamantes físicos), Templo elegível (sem teleporte/grátis)
 *   e Ritual de 24h do Druida (novo animal separado do descanso), sempre com explicação clara de bloqueios.
 */
export function CompanionReturnModal({
  evaluation,
  currentClockElapsedSeconds,
  currentClockLabelPt,
  busy = false,
  canValidateLegacy = true,
  controlledHeroId = null,
  partyHeroes,
  canGrantCoopConsent = true,
  canMarkCoopClockReady = false,
  feedback = null,
  error = null,
  onClose,
  onValidateLegacyDeath,
  onCastClericResurrection,
  onGrantCoopConsent,
  onMarkCoopClockReady,
  onExecuteTempleService,
  onBuySanctuaryDiamond,
  onExecuteDruidRitual,
}: CompanionReturnModalProps) {
  const [activeTab, setActiveTab] = useState<ReturnTab>("cleric");
  const [diamondItemId, setDiamondItemId] = useState<
    SanctuaryBuyDiamondPayload["diamondItemId"]
  >("diamond-5000gp");
  const defaultDiamondBuyerId =
    controlledHeroId ??
    evaluation.clericCandidates[0]?.casterHeroId ??
    evaluation.ownerHeroId;
  const [diamondBuyerHeroId, setDiamondBuyerHeroId] = useState<string>(defaultDiamondBuyerId);
  const effectiveDiamondBuyerId =
    controlledHeroId ??
    (partyHeroes?.some((h) => h.id === diamondBuyerHeroId)
      ? diamondBuyerHeroId
      : defaultDiamondBuyerId);

  // Estado D4: Validação explícita de morte legada (nunca pré-confirmada!)
  const [legacyCause, setLegacyCause] = useState<Exclude<DeathCause, "unknown">>("hp-damage");
  const [legacyBody, setLegacyBody] = useState<CorpseBodyState>("whole");
  const [legacyHoursAgo, setLegacyHoursAgo] = useState<number>(0);
  const [legacyNote, setLegacyNote] = useState<string>("");
  const [legacyConfirmed, setLegacyConfirmed] = useState<boolean>(false);

  // Estado Pilar 1: confirmação explícita de gasto/penalidade
  const [pendingClericConfirm, setPendingClericConfirm] =
    useState<ClericResurrectSubmitPayload | null>(null);

  // Estado Pilar 3: modo de pagamento e confirmação
  const [templePayMode, setTemplePayMode] = useState<"gold-only" | "own-diamonds-plus-fee">(
    "gold-only",
  );
  const [pendingTempleConfirm, setPendingTempleConfirm] =
    useState<TempleServiceSubmitPayload | null>(null);

  // Estado Pilar 2: Ritual de 24h do Druida (novo animal — nome inicia vazio!)
  const defaultSpeciesId = evaluation.druidRitual.eligibleSpecies[0]?.speciesId ?? "wolf";
  const [ritualSpeciesId, setRitualSpeciesId] = useState<string>(defaultSpeciesId);
  const [ritualNewName, setRitualNewName] = useState<string>("");
  const [ritualKnownTricks, setRitualKnownTricks] = useState<AnimalCompanionTrickId[]>([
    "attack",
    "defend",
    "heel",
  ]);
  const [ritualConfirmedSeparate, setRitualConfirmedSeparate] = useState<boolean>(false);
  const [ritualConfirmedDuplicateName, setRitualConfirmedDuplicateName] = useState<boolean>(false);

  const selectedSpecies = useMemo(
    () =>
      evaluation.druidRitual.eligibleSpecies.find((s) => s.speciesId === ritualSpeciesId) ??
      evaluation.druidRitual.eligibleSpecies[0] ??
      null,
    [evaluation.druidRitual.eligibleSpecies, ritualSpeciesId],
  );

  const duplicateNameWarning =
    ritualNewName.trim().length > 0 &&
    ritualNewName.trim().toLowerCase() === evaluation.companion.name.trim().toLowerCase();

  function toggleTrick(trickId: AnimalCompanionTrickId) {
    setRitualKnownTricks((prev) => {
      if (prev.includes(trickId)) return prev.filter((id) => id !== trickId);
      const limit = selectedSpecies?.maxBaseTricks ?? 6;
      if (prev.length >= limit) return prev;
      return [...prev, trickId];
    });
  }

  function handleSubmitLegacyValidation() {
    if (!onValidateLegacyDeath || !legacyConfirmed || busy) return;
    const clampedHours = Math.max(0, Number.isFinite(legacyHoursAgo) ? legacyHoursAgo : 0);
    const deathAtElapsedSeconds = Math.max(
      0,
      Math.floor(currentClockElapsedSeconds - clampedHours * 3600),
    );
    onValidateLegacyDeath({
      companionId: evaluation.companion.id,
      deathAtElapsedSeconds,
      deathCause: legacyCause,
      bodyState: legacyBody,
      explicitUserConfirmed: true,
      ...(legacyNote.trim() ? { notePt: legacyNote.trim() } : {}),
    });
  }

  function handleSubmitDruidRitual() {
    if (!onExecuteDruidRitual || !selectedSpecies || !ritualConfirmedSeparate || busy) return;
    if (duplicateNameWarning && !ritualConfirmedDuplicateName) return;
    const trimmed = ritualNewName.trim();
    if (trimmed.length < 2) return;
    onExecuteDruidRitual({
      companionId: evaluation.companion.id,
      ownerHeroId: evaluation.ownerHeroId,
      newSpeciesId: selectedSpecies.speciesId,
      newName: trimmed,
      knownTricks: ritualKnownTricks,
      bonusTricks: [],
      confirmedSeparateNewAnimal: true,
      ...(duplicateNameWarning ? { confirmedDuplicateNameIsNewAnimal: true } : {}),
    });
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Retorno de companheiro morto: ${evaluation.companion.name}`}
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/75 p-2 sm:p-4"
    >
      <div className="relative max-h-[92vh] w-full max-w-3xl space-y-3 overflow-y-auto rounded-2xl border border-[#d4a054]/45 bg-[#16100c] p-3 text-xs text-[#e6d7be] shadow-2xl sm:p-5">
        {/* Cabeçalho */}
        <header className="flex flex-wrap items-start justify-between gap-2 border-b border-[#3a2a1c] pb-2.5">
          <div className="min-w-0 space-y-0.5">
            <h2 className="text-sm font-semibold text-[#f0c36a]">
              🐾 Retorno de companheiro morto · {evaluation.companion.name}
            </h2>
            <p className="text-[11px] text-[#cbb699]">
              Dono: {evaluation.ownerHeroName} · Relógio: {currentClockLabelPt} ·{" "}
              {evaluation.elapsedSinceDeathLabelPt}
            </p>
            <p className="text-[10px] text-[#9e8a73]">{evaluation.restDoesNotResurrectNoticePt}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full bg-[#3a2a1c] px-3 py-1 text-xs text-[#f3e6d0] hover:bg-[#4e3824]"
          >
            Fechar ×
          </button>
        </header>

        {feedback && (
          <p
            role="status"
            className="rounded-xl border border-emerald-600/50 bg-emerald-950/35 px-3 py-2 text-[11px] text-emerald-200"
          >
            {feedback}
          </p>
        )}
        {error && (
          <p
            role="alert"
            className="rounded-xl border border-[#8a2a1c]/70 bg-[#2a1210] px-3 py-2 text-[11px] text-[#fecaca]"
          >
            {error}
          </p>
        )}

        {/* Painel D4: Validação explícita de morte legada (bloqueia ressurreição/templo até confirmação) */}
        {evaluation.legacyAssessment.requiresExplicitValidation && (
          <section
            aria-label="Validação explícita de morte legada"
            className="space-y-2.5 rounded-xl border border-amber-500/60 bg-amber-950/30 p-3 text-[11px] text-amber-100"
          >
            <div className="space-y-1">
              <p className="font-semibold text-amber-200">
                ⚠ Validação explícita obrigatória (morte registrada em save legado)
              </p>
              <p className="text-amber-100/90">
                Este save não gravou causa da morte, condição física do corpo nem instante no relógio
                de jogo. Por regra (D4), nenhum valor é atribuído silenciosamente e o save real
                permanece intacto até você confirmar explicitamente os dados abaixo.
              </p>
            </div>

            {canValidateLegacy && onValidateLegacyDeath ? (
              <div className="space-y-2 rounded-lg border border-amber-500/35 bg-[#18120c] p-2.5">
                <div className="grid gap-2 sm:grid-cols-3">
                  <label className="space-y-1">
                    <span className="block text-[10px] font-semibold text-[#f0c36a]">
                      Causa da morte
                    </span>
                    <select
                      aria-label="Causa da morte legada"
                      value={legacyCause}
                      onChange={(e) =>
                        setLegacyCause(e.target.value as Exclude<DeathCause, "unknown">)
                      }
                      className="w-full rounded border border-[#57402a] bg-[#140f0c] px-2 py-1 text-[11px] text-[#f3e6d0]"
                    >
                      {VALIDATABLE_CAUSES.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.labelPt}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="space-y-1">
                    <span className="block text-[10px] font-semibold text-[#f0c36a]">
                      Estado físico do corpo
                    </span>
                    <select
                      aria-label="Estado do corpo legado"
                      value={legacyBody}
                      onChange={(e) => setLegacyBody(e.target.value as CorpseBodyState)}
                      className="w-full rounded border border-[#57402a] bg-[#140f0c] px-2 py-1 text-[11px] text-[#f3e6d0]"
                    >
                      {BODY_STATES.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.labelPt}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="space-y-1">
                    <span className="block text-[10px] font-semibold text-[#f0c36a]">
                      Horas desde a morte (relógio)
                    </span>
                    <input
                      aria-label="Horas desde a morte"
                      type="number"
                      min={0}
                      max={Math.floor(currentClockElapsedSeconds / 3600)}
                      value={legacyHoursAgo}
                      onChange={(e) => setLegacyHoursAgo(Number(e.target.value))}
                      className="w-full rounded border border-[#57402a] bg-[#140f0c] px-2 py-1 text-[11px] text-[#f3e6d0]"
                    />
                  </label>
                </div>

                <label className="block space-y-1">
                  <span className="block text-[10px] text-[#cbb699]">
                    Nota opcional de validação
                  </span>
                  <input
                    aria-label="Nota de validação legada"
                    type="text"
                    value={legacyNote}
                    onChange={(e) => setLegacyNote(e.target.value)}
                    placeholder="Ex.: Caiu por dano físico no encontro anterior"
                    className="w-full rounded border border-[#57402a] bg-[#140f0c] px-2 py-1 text-[11px] text-[#f3e6d0]"
                  />
                </label>

                <label className="flex items-start gap-2 text-[11px] text-amber-100">
                  <input
                    type="checkbox"
                    checked={legacyConfirmed}
                    onChange={(e) => setLegacyConfirmed(e.target.checked)}
                    className="mt-0.5"
                  />
                  <span>
                    Confirmo explicitamente os metadados acima para desbloquear avaliação de
                    ressurreição/templo (nenhuma alteração silenciosa foi feita ao save real).
                  </span>
                </label>

                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={busy || !legacyConfirmed}
                    onClick={handleSubmitLegacyValidation}
                    className="rounded-full bg-amber-600 px-3.5 py-1 text-[11px] font-semibold text-black hover:bg-amber-500 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    Confirmar metadados da morte
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-[11px] text-amber-200">
                Apenas o dono do companheiro (ou o Mestre) pode confirmar os metadados desta morte
                legada.
              </p>
            )}
          </section>
        )}

        {/* Abas das 3 rotas legais */}
        <div
          role="tablist"
          aria-label="Rotas legais de retorno do companheiro"
          className="flex flex-wrap gap-1.5 border-b border-[#3a2a1c] pb-2"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "cleric"}
            onClick={() => {
              setActiveTab("cleric");
              setPendingClericConfirm(null);
            }}
            className={`rounded-full px-3 py-1 text-[11px] font-semibold ${
              activeTab === "cleric"
                ? "bg-[#c45c26] text-white"
                : "bg-[#241911] text-[#cbb699] hover:text-white"
            }`}
          >
            Clérigo (5º / 7º)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "temple"}
            onClick={() => {
              setActiveTab("temple");
              setPendingTempleConfirm(null);
            }}
            className={`rounded-full px-3 py-1 text-[11px] font-semibold ${
              activeTab === "temple"
                ? "bg-[#c45c26] text-white"
                : "bg-[#241911] text-[#cbb699] hover:text-white"
            }`}
          >
            Templo elegível
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "druid-ritual"}
            onClick={() => setActiveTab("druid-ritual")}
            className={`rounded-full px-3 py-1 text-[11px] font-semibold ${
              activeTab === "druid-ritual"
                ? "bg-[#c45c26] text-white"
                : "bg-[#241911] text-[#cbb699] hover:text-white"
            }`}
          >
            Ritual 24h (Novo companheiro)
          </button>
        </div>

        {/* ABA 1 — CLÉRIGO */}
        {activeTab === "cleric" && (
          <section role="tabpanel" aria-label="Ressurreição via Clérigo" className="space-y-3">
            {evaluation.clericCandidates.length === 0 ? (
              <p className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-3 text-[#cbb699]">
                Nenhum integrante do grupo possui progressão de Clérigo para conjurar Reviver os
                Mortos (5º) ou Ressurreição (7º).
              </p>
            ) : (
              evaluation.clericCandidates.map((cand) => (
                <div
                  key={cand.casterHeroId}
                  className="space-y-2.5 rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-3"
                >
                  <p className="font-semibold text-[#f0c36a]">
                    {cand.casterHeroName} · Clérigo NC {cand.clericCasterLevel}
                  </p>

                  {[cand.raiseDead, cand.resurrection].map((resEval) => {
                    const isPending =
                      pendingClericConfirm?.casterHeroId === cand.casterHeroId &&
                      pendingClericConfirm?.spellId === resEval.spellId;
                    const needsConsent = resEval.blocks.some(
                      (b) => b.code === "owner-consent-required",
                    );

                    return (
                      <div
                        key={resEval.spellId}
                        className="space-y-2 rounded-lg border border-[#3a2a1c] bg-[#1a130f] p-2.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="font-semibold text-[#f3e6d0]">
                              {resEval.spec.namePt} ({resEval.spec.clericCircle}º círculo ·{" "}
                              {resEval.spec.castingTimeLabelPt})
                            </p>
                            <p className="text-[10px] text-[#b9a48a]">
                              Diamantes físicos: {formatGpFromCp(resEval.componentCheck.availableDiamondCp)}{" "}
                              / {formatGpFromCp(resEval.componentCheck.requiredDiamondCp)}
                              {resEval.spec.requiresHolyWater
                                ? ` · Água benta: ${resEval.componentCheck.hasHolyWater ? "presente" : "ausente"}`
                                : ""}
                            </p>
                          </div>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              resEval.eligible
                                ? "bg-emerald-950/80 text-emerald-200"
                                : "bg-[#3a1612] text-[#ffb3a7]"
                            }`}
                          >
                            {resEval.eligible ? "Disponível" : "Bloqueada"}
                          </span>
                        </div>

                        {resEval.penaltyPreview && (
                          <p className="text-[11px] text-[#d4c2a8]">
                            Consequência SRD (irreparável): {resEval.penaltyPreview.summaryPt}
                          </p>
                        )}

                        {resEval.blocks.length > 0 && (
                          <ul className="space-y-1 rounded-lg border border-[#5a241c]/50 bg-[#22110e] p-2 text-[11px] text-[#fecaca]">
                            {resEval.blocks.map((b, idx) => (
                              <li key={`${b.code}-${idx}`}>• {b.messagePt}</li>
                            ))}
                          </ul>
                        )}

                        <div className="flex flex-wrap items-center justify-end gap-2">
                          {needsConsent && canGrantCoopConsent && onGrantCoopConsent && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                onGrantCoopConsent(evaluation.companion.id, resEval.spellId)
                              }
                              className="rounded-full border border-sky-400/60 bg-sky-950/60 px-3 py-1 text-[11px] font-semibold text-sky-100 hover:bg-sky-900/75 disabled:opacity-50"
                            >
                              Conceder consentimento do dono
                            </button>
                          )}

                          {resEval.eligible &&
                            onCastClericResurrection &&
                            !isPending &&
                            (!controlledHeroId || controlledHeroId === cand.casterHeroId) && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  setPendingClericConfirm({
                                    companionId: evaluation.companion.id,
                                    casterHeroId: cand.casterHeroId,
                                    spellId: resEval.spellId,
                                  })
                                }
                                className="rounded-full bg-emerald-700 px-3.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-600 disabled:opacity-50"
                              >
                                Conjurar {resEval.spec.namePt}
                              </button>
                            )}
                          {resEval.eligible &&
                            controlledHeroId &&
                            controlledHeroId !== cand.casterHeroId && (
                              <span className="text-[10px] text-emerald-200/80">
                                Aguardando o jogador de {cand.casterHeroName} conjurar.
                              </span>
                            )}
                        </div>

                        {isPending && onCastClericResurrection && (
                          <div
                            role="region"
                            aria-label={`Confirmar ${resEval.spec.namePt}`}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#d4a054]/60 bg-[#261a10] p-2"
                          >
                            <p className="text-[11px] text-[#f0c36a]">
                              Confirmar consumo de preparo/pergaminho, diamantes físicos e avanço de +
                              {resEval.spec.castingTimeLabelPt}?
                            </p>
                            <div className="flex gap-1.5">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => {
                                  const payload = pendingClericConfirm!;
                                  setPendingClericConfirm(null);
                                  onCastClericResurrection(payload);
                                }}
                                className="rounded-full bg-[#c45c26] px-3 py-1 text-[11px] font-semibold text-white hover:bg-[#d46b2c]"
                              >
                                Confirmar conjuração
                              </button>
                              <button
                                type="button"
                                onClick={() => setPendingClericConfirm(null)}
                                className="rounded-full border border-[#57402a] px-2.5 py-1 text-[11px] text-[#cbb699]"
                              >
                                Cancelar
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              ))
            )}
          </section>
        )}

        {/* ABA 2 — TEMPLO ELEGÍVEL (D2) */}
        {activeTab === "temple" && (
          <section role="tabpanel" aria-label="Serviço narrativo de templo" className="space-y-3">
            <div className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-3 space-y-1">
              <p className="font-semibold text-[#f0c36a]">
                {evaluation.temple.sanctuary.accessible
                  ? `${evaluation.temple.sanctuary.sanctuaryNamePt} · Viagem: ${evaluation.temple.sanctuary.roundTripTravelLabelPt}`
                  : "Nenhum templo acessível neste capítulo"}
              </p>
              <p className="text-[11px] text-[#cbb699]">
                {evaluation.temple.sanctuary.narrativeNotePt}
              </p>
              <p className="text-[10px] text-[#9e8a73]">
                Sem teleporte nem ressurreição gratuita: o deslocamento avança o relógio do grupo e
                os custos SRD são debitados do saldo real da campanha.
              </p>
            </div>

            {!evaluation.temple.sanctuary.accessible && (
              <p
                role="status"
                className="rounded-xl border border-[#7c2d23]/60 bg-[#22110e] p-3 text-[11px] text-[#fecaca]"
              >
                {evaluation.temple.sanctuary.blockedReasonPt}
              </p>
            )}

            {evaluation.temple.services.map((svc) => {
              const isPending = pendingTempleConfirm?.serviceKind === svc.serviceKind;
              return (
                <div
                  key={svc.serviceKind}
                  className="space-y-2 rounded-xl border border-[#3a2a1c] bg-[#1a130f] p-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold text-[#f3e6d0]">{svc.labelPt}</p>
                      <p className="text-[10px] text-[#b9a48a]">
                        {svc.npcNamePt} ({svc.sanctuaryNamePt}) · Custo integral:{" "}
                        {formatGpFromCp(svc.totalGoldOnlyCostCp)} (honorário{" "}
                        {formatGpFromCp(svc.serviceFeeCp)}
                        {svc.materialCostCp > 0
                          ? ` + diamantes ${formatGpFromCp(svc.materialCostCp)}`
                          : ""}
                        ) · Saldo autorizado: {formatGpFromCp(svc.availablePartyGoldCp)}
                      </p>
                    </div>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        svc.eligible
                          ? "bg-emerald-950/80 text-emerald-200"
                          : "bg-[#3a1612] text-[#ffb3a7]"
                      }`}
                    >
                      {svc.eligible ? "Disponível" : "Bloqueado"}
                    </span>
                  </div>

                  {svc.penaltyPreview && (
                    <p className="text-[11px] text-[#d4c2a8]">{svc.penaltyPreview.summaryPt}</p>
                  )}

                  {svc.blocks.length > 0 && (
                    <ul className="space-y-1 rounded-lg border border-[#5a241c]/50 bg-[#22110e] p-2 text-[11px] text-[#fecaca]">
                      {svc.blocks.map((b, idx) => (
                        <li key={`${b.code}-${idx}`}>• {b.messagePt}</li>
                      ))}
                    </ul>
                  )}

                  {svc.eligible && onExecuteTempleService && !isPending && (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      {svc.serviceKind === "raise-dead" && svc.canPayWithOwnDiamonds && (
                        <select
                          aria-label="Forma de pagamento no templo"
                          value={templePayMode}
                          onChange={(e) =>
                            setTemplePayMode(
                              e.target.value === "own-diamonds-plus-fee"
                                ? "own-diamonds-plus-fee"
                                : "gold-only",
                            )
                          }
                          className="rounded border border-[#57402a] bg-[#140f0c] px-2 py-1 text-[11px] text-[#f3e6d0]"
                        >
                          {svc.canPayAllInGold && (
                            <option value="gold-only">
                              Pagar {formatGpFromCp(svc.totalGoldOnlyCostCp)} em ouro
                            </option>
                          )}
                          <option value="own-diamonds-plus-fee">
                            Usar diamantes próprios + {formatGpFromCp(svc.serviceFeeCp)} honorário
                          </option>
                        </select>
                      )}
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          setPendingTempleConfirm({
                            companionId: evaluation.companion.id,
                            serviceKind: svc.serviceKind,
                            paymentMode:
                              svc.serviceKind === "raise-dead" &&
                              !svc.canPayAllInGold &&
                              svc.canPayWithOwnDiamonds
                                ? "own-diamonds-plus-fee"
                                : templePayMode,
                          })
                        }
                        className="ml-auto rounded-full bg-emerald-700 px-3.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-600 disabled:opacity-50"
                      >
                        Contratar {svc.serviceKind === "raise-dead" ? "Reviver os Mortos" : "Repouso Tranquilo"}
                      </button>
                    </div>
                  )}

                  {isPending && onExecuteTempleService && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#d4a054]/60 bg-[#261a10] p-2">
                      <p className="text-[11px] text-[#f0c36a]">
                        Confirmar viagem ao santuário e pagamento real sem resetar slots/PV do grupo?
                      </p>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            const payload = pendingTempleConfirm!;
                            setPendingTempleConfirm(null);
                            onExecuteTempleService(payload);
                          }}
                          className="rounded-full bg-[#c45c26] px-3 py-1 text-[11px] font-semibold text-white"
                        >
                          Confirmar serviço
                        </button>
                        <button
                          type="button"
                          onClick={() => setPendingTempleConfirm(null)}
                          className="rounded-full border border-[#57402a] px-2.5 py-1 text-[11px] text-[#cbb699]"
                        >
                          Cancelar
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}

            {evaluation.temple.blocks.some((b) => b.code === "coop-travel-readiness-required") &&
              canMarkCoopClockReady &&
              onMarkCoopClockReady && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-400/50 bg-sky-950/35 p-2.5 text-[11px] text-sky-100">
                  <span>
                    Viagem ao templo avança o relógio do grupo ({evaluation.temple.sanctuary.roundTripTravelLabelPt}).
                  </span>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      onMarkCoopClockReady(evaluation.companion.id, "temple-travel")
                    }
                    className="rounded-full border border-sky-400/70 bg-sky-900/70 px-3 py-1 text-[11px] font-semibold text-sky-100 hover:bg-sky-800/80 disabled:opacity-50"
                  >
                    Confirmar prontidão para viagem
                  </button>
                </div>
              )}

            {evaluation.temple.canBuyPhysicalDiamonds && onBuySanctuaryDiamond && (
              <div className="space-y-2 rounded-xl border border-[#57402a] bg-[#140f0c] p-2.5 text-[11px]">
                <p>
                  Precisa de diamantes físicos para o Clérigo do grupo? Adquira no santuário (cobra
                  preço SRD real + viagem de {evaluation.temple.sanctuary.roundTripTravelLabelPt} no
                  relógio):
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Tipo de diamante físico"
                    value={diamondItemId}
                    onChange={(e) =>
                      setDiamondItemId(
                        e.target.value as SanctuaryBuyDiamondPayload["diamondItemId"],
                      )
                    }
                    className="rounded border border-[#57402a] bg-[#1a130f] px-2 py-1 text-[11px] text-[#f3e6d0]"
                  >
                    <option value="diamond-5000gp">Diamante (5.000 PO · Reviver os Mortos)</option>
                    <option value="diamond-10000gp">Diamante (10.000 PO · Ressurreição)</option>
                    <option value="diamond-1000gp">Diamante (1.000 PO · somável)</option>
                    <option value="diamond-500gp">Diamante (500 PO · somável)</option>
                  </select>
                  {!controlledHeroId && partyHeroes && partyHeroes.length > 1 && (
                    <select
                      aria-label="Herói comprador de diamante"
                      value={effectiveDiamondBuyerId}
                      onChange={(e) => setDiamondBuyerHeroId(e.target.value)}
                      className="rounded border border-[#57402a] bg-[#1a130f] px-2 py-1 text-[11px] text-[#f3e6d0]"
                    >
                      {partyHeroes.map((h) => (
                        <option key={h.id} value={h.id}>
                          {h.name} ({formatGpFromCp(h.goldCp ?? 0)})
                        </option>
                      ))}
                    </select>
                  )}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      onBuySanctuaryDiamond({
                        buyerHeroId: effectiveDiamondBuyerId,
                        diamondItemId,
                        quantity: 1,
                      })
                    }
                    className="ml-auto rounded-full border border-[#d4a054]/70 bg-[#2a1d13] px-3 py-1 text-[11px] font-semibold text-[#f0c36a] hover:border-[#f0c36a] disabled:opacity-50"
                  >
                    Comprar diamante ({diamondItemId === "diamond-10000gp" ? "10.000 PO" : diamondItemId === "diamond-5000gp" ? "5.000 PO" : diamondItemId === "diamond-1000gp" ? "1.000 PO" : "500 PO"})
                  </button>
                </div>
              </div>
            )}
          </section>
        )}

        {/* ABA 3 — RITUAL DE 24H DO DRUIDA (D3 — NOVO COMPANHEIRO) */}
        {activeTab === "druid-ritual" && (
          <section
            role="tabpanel"
            aria-label="Ritual de 24h do Druida para novo companheiro"
            className="space-y-3"
          >
            <div className="space-y-1 rounded-xl border border-amber-500/45 bg-amber-950/25 p-3 text-[11px] text-amber-100">
              <p className="font-semibold text-amber-200">
                Novo companheiro animal · NÃO ressuscita {evaluation.companion.name}
              </p>
              <p>
                A cerimônia druídica exige <strong>24 horas ininterruptas de oração</strong> para
                vincular outro animal. <strong>{evaluation.companion.name}</strong> permanece
                arquivado como morto na história.
              </p>
              <p className="text-amber-200/90">
                Separado do descanso (D3): avança +24h no relógio (expirando buffs ativos) e{" "}
                <strong>não recupera PV nem espaços de magia</strong>.
              </p>
            </div>

            {evaluation.druidRitual.legacyNoticePt && (
              <p className="rounded-lg border border-[#57402a] bg-[#1c140e] p-2 text-[11px] text-[#cbb699]">
                {evaluation.druidRitual.legacyNoticePt}
              </p>
            )}

            {evaluation.druidRitual.blocks.length > 0 ? (
              <div className="space-y-2">
                <ul className="space-y-1 rounded-xl border border-[#5a241c]/50 bg-[#22110e] p-3 text-[11px] text-[#fecaca]">
                  {evaluation.druidRitual.blocks.map((b, idx) => (
                    <li key={`${b.code}-${idx}`}>• {b.messagePt}</li>
                  ))}
                </ul>
                {evaluation.druidRitual.blocks.some(
                  (b) => b.code === "coop-clock-readiness-required",
                ) &&
                  canMarkCoopClockReady &&
                  onMarkCoopClockReady && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-400/50 bg-sky-950/35 p-2.5 text-[11px] text-sky-100">
                      <span>
                        Confirmar que você concorda em avançar +24h no relógio compartilhado para o
                        ritual druídico?
                      </span>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          onMarkCoopClockReady(evaluation.companion.id, "druid-ritual-24h")
                        }
                        className="rounded-full border border-sky-400/70 bg-sky-900/70 px-3 py-1 text-[11px] font-semibold text-sky-100 hover:bg-sky-800/80 disabled:opacity-50"
                      >
                        Confirmar prontidão (+24h)
                      </button>
                    </div>
                  )}
              </div>
            ) : (
              <div className="space-y-3 rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-3">
                <div className="grid gap-2.5 sm:grid-cols-2">
                  <label className="space-y-1">
                    <span className="block text-[10px] font-semibold text-[#f0c36a]">
                      Espécie do novo companheiro
                    </span>
                    <select
                      aria-label="Espécie do novo companheiro"
                      value={selectedSpecies?.speciesId ?? ""}
                      onChange={(e) => setRitualSpeciesId(e.target.value)}
                      className="w-full rounded border border-[#57402a] bg-[#1a130f] px-2 py-1.5 text-[11px] text-[#f3e6d0]"
                    >
                      {evaluation.druidRitual.eligibleSpecies.map((sp) => (
                        <option key={sp.speciesId} value={sp.speciesId}>
                          {sp.labelPt} · {sp.totalHd} DV · {sp.maxHp} PV · CA {sp.ac}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="space-y-1">
                    <span className="block text-[10px] font-semibold text-[#f0c36a]">
                      Nome do novo companheiro
                    </span>
                    <input
                      aria-label="Nome do novo companheiro"
                      type="text"
                      value={ritualNewName}
                      onChange={(e) => {
                        setRitualNewName(e.target.value);
                        setRitualConfirmedDuplicateName(false);
                      }}
                      placeholder="Escolha um nome para o novo animal"
                      className="w-full rounded border border-[#57402a] bg-[#1a130f] px-2 py-1.5 text-[11px] text-[#f3e6d0]"
                    />
                  </label>
                </div>

                {duplicateNameWarning && (
                  <div className="space-y-1.5 rounded-lg border border-amber-500/60 bg-amber-950/35 p-2 text-[11px] text-amber-100">
                    <p>
                      ⚠ Você digitou o mesmo nome do companheiro falecido ({evaluation.companion.name}
                      ). Este ritual cria um <strong>novo animal distinto</strong>, não o retorno do
                      falecido.
                    </p>
                    <label className="flex items-start gap-2">
                      <input
                        type="checkbox"
                        checked={ritualConfirmedDuplicateName}
                        onChange={(e) => setRitualConfirmedDuplicateName(e.target.checked)}
                        className="mt-0.5"
                      />
                      <span>
                        Confirmo que quero dar o mesmo nome a este novo animal distinto.
                      </span>
                    </label>
                  </div>
                )}

                {selectedSpecies && (
                  <div className="space-y-1.5">
                    <p className="text-[10px] font-semibold text-[#cbb699]">
                      Truques treinados ({ritualKnownTricks.length}/{selectedSpecies.maxBaseTricks})
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {ANIMAL_COMPANION_TRICKS.slice(0, 8).map((tr) => {
                        const checked = ritualKnownTricks.includes(tr.id);
                        return (
                          <button
                            key={tr.id}
                            type="button"
                            onClick={() => toggleTrick(tr.id)}
                            className={`rounded-full border px-2.5 py-0.5 text-[10px] ${
                              checked
                                ? "border-emerald-500/70 bg-emerald-950/60 text-emerald-200"
                                : "border-[#3a2a1c] bg-[#1a130f] text-[#b9a48a]"
                            }`}
                          >
                            {tr.labelPt}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {evaluation.druidRitual.expiringEffectsPreviewPt.length > 0 && (
                  <div className="rounded-lg border border-[#57402a] bg-[#1c140e] p-2 text-[11px] text-[#cbb699]">
                    <p className="font-semibold text-[#f0c36a]">
                      Efeitos que expiram durante as 24h:
                    </p>
                    <ul className="mt-1 space-y-0.5">
                      {evaluation.druidRitual.expiringEffectsPreviewPt.map((line, i) => (
                        <li key={i}>• {line}</li>
                      ))}
                    </ul>
                  </div>
                )}

                <label className="flex items-start gap-2 text-[11px] text-[#e6d7be]">
                  <input
                    type="checkbox"
                    checked={ritualConfirmedSeparate}
                    onChange={(e) => setRitualConfirmedSeparate(e.target.checked)}
                    className="mt-0.5"
                  />
                  <span>
                    Confirmo realizar 24h ininterruptas de oração para vincular um novo companheiro
                    animal (mantendo {evaluation.companion.name} arquivado como morto, sem descanso
                    gratuito).
                  </span>
                </label>

                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={
                      busy ||
                      !onExecuteDruidRitual ||
                      !ritualConfirmedSeparate ||
                      ritualNewName.trim().length < 2 ||
                      (duplicateNameWarning && !ritualConfirmedDuplicateName)
                    }
                    onClick={handleSubmitDruidRitual}
                    className="rounded-full bg-[#c45c26] px-4 py-1.5 text-[11px] font-semibold text-white hover:bg-[#d46b2c] disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    Confirmar ritual de 24h (novo companheiro)
                  </button>
                </div>
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
