"use client";

import { useEffect, useMemo, useState } from "react";
import {
  listEngineCatalogSpellsForList,
  validateSpellSubstitution,
  type SubstitutionSpellInfo,
} from "@/lib/rules/combat/artifact-substitution";
import type { Combatant, CombatantArtifactPowerSnapshot } from "@/lib/rules/types";
import { gmFetch } from "./client-api";

interface PreviewPreparedEntry {
  entryId: string;
  spellId: string;
  spellNamePt: string;
  progressionId: string;
  circle: number;
  domainRestricted: boolean;
  spent: boolean;
  executable: boolean;
}

interface PreviewSpellItem {
  id: string;
  namePt: string;
  nameEn?: string;
  school: string;
  circle: number;
  descriptors: string[];
  castingTimePt: string;
  rangeTextPt: string;
  durationTextPt: string;
  saveTextPt: string;
  srTextPt: string;
  componentsLabelPt: string;
  materialTextPt?: string;
  xpCost: boolean;
  summaryPt: string;
  executable: boolean;
  requiresManualAdjudication: boolean;
  spellDc: number;
  casterLevel: number;
  eligible: boolean;
  ineligibleReason?: string;
}

interface ServerPreviewResponse {
  preparedEntries: PreviewPreparedEntry[];
  eligibleSpells: PreviewSpellItem[];
  remainingUses: number | null;
  maxUses: number | null;
  equipState: string;
  inCombat: boolean;
}

export function ArtifactPowerModal({
  mode,
  campaignId,
  sessionId,
  actor,
  power,
  combatants = [],
  busy = false,
  onClose,
  onConfirmSubstitute,
  onConfirmAdjudicated,
}: {
  mode: "live" | "dry-run";
  campaignId?: string;
  sessionId?: string;
  actor: Combatant;
  power: CombatantArtifactPowerSnapshot;
  combatants?: Combatant[];
  busy?: boolean;
  onClose: () => void;
  onConfirmSubstitute: (input: {
    instanceId: string;
    powerId: string;
    sacrificedEntryId: string;
    targetSpellId: string;
    targetId?: string;
    defensive?: boolean;
    targetSpellInfo?: SubstitutionSpellInfo | null;
  }) => Promise<void> | void;
  onConfirmAdjudicated?: (input: {
    instanceId: string;
    powerId: string;
    note?: string;
  }) => Promise<void> | void;
}) {
  const [search, setSearch] = useState("");
  const [selectedEntryId, setSelectedEntryId] = useState<string>("");
  const [selectedSpellId, setSelectedSpellId] = useState<string>("");
  const [selectedTargetId, setSelectedTargetId] = useState<string>("");
  const [defensive, setDefensive] = useState(false);
  const [adjudicatedNote, setAdjudicatedNote] = useState("");
  const [previewState, setPreviewState] = useState<{
    key: string;
    data: ServerPreviewResponse | null;
    error: string | null;
  } | null>(null);

  const isSubstitute = power.kind === "substitute-prepared-spell";
  const allowedListId = power.substituteConfig?.allowedSpellListId ?? "cleric";
  const previewKey = `${campaignId ?? ""}|${sessionId ?? ""}|${power.instanceId}|${power.powerId}|${selectedEntryId}|${search.trim()}`;
  const loadingPreview =
    isSubstitute && mode === "live" && Boolean(campaignId) && previewState?.key !== previewKey;
  const serverPreview = previewState?.data ?? null;
  const previewError = previewState?.error ?? null;

  // Em modo live, consulta o preview autoritativo server-side (608 magias do compêndio, 0 consumo!)
  useEffect(() => {
    if (!isSubstitute || mode !== "live" || !campaignId) return;
    let active = true;
    gmFetch<ServerPreviewResponse>(
      `/api/mesa/${campaignId}/artifacts/instances/${power.instanceId}/preview-substitution`,
      {
        method: "POST",
        json: {
          powerId: power.powerId,
          ...(selectedEntryId ? { sacrificedEntryId: selectedEntryId } : {}),
          ...(sessionId ? { sessionId } : {}),
          ...(search.trim() ? { search: search.trim() } : {}),
        },
      },
    )
      .then((res) => {
        if (!active) return;
        setPreviewState({ key: previewKey, data: res, error: null });
        if (!selectedEntryId) {
          const firstValid = res.preparedEntries.find(
            (e) =>
              !e.spent &&
              e.progressionId === allowedListId &&
              (!e.domainRestricted || power.substituteConfig?.allowDomainSlot),
          );
          if (firstValid) setSelectedEntryId(firstValid.entryId);
        }
      })
      .catch((err) => {
        if (!active) return;
        setPreviewState((prev) => ({
          key: previewKey,
          data: prev?.data ?? null,
          error: err instanceof Error ? err.message : "Falha ao carregar prévia.",
        }));
      });
    return () => {
      active = false;
    };
  }, [
    isSubstitute,
    mode,
    campaignId,
    sessionId,
    power.instanceId,
    power.powerId,
    power.substituteConfig?.allowDomainSlot,
    allowedListId,
    selectedEntryId,
    search,
    previewKey,
  ]);

  // Fallback local para Dry-Run (usa cópia isolada do Combatant, nunca toca no servidor!)
  const localDryRunData = useMemo(() => {
    if (mode !== "dry-run" || !isSubstitute) return null;
    const entries: PreviewPreparedEntry[] = (actor.preparedEntries ?? []).map((e) => ({
      ...e,
      spellNamePt: e.spellId,
    }));
    const activeEntryId =
      selectedEntryId ||
      entries.find(
        (e) =>
          !e.spent &&
          e.progressionId === allowedListId &&
          (!e.domainRestricted || power.substituteConfig?.allowDomainSlot),
      )?.entryId ||
      "";
    const catalogSpells = listEngineCatalogSpellsForList(allowedListId);
    const q = search.trim().toLowerCase();
    const spells: PreviewSpellItem[] = catalogSpells
      .filter((s) => !q || s.namePt.toLowerCase().includes(q) || s.id.toLowerCase().includes(q))
      .map((info) => {
        const check = activeEntryId
          ? validateSpellSubstitution({
              actor,
              artifactInstanceId: power.instanceId,
              artifactPowerId: power.powerId,
              sacrificedEntryId: activeEntryId,
              targetSpell: info,
              inCombat: true,
            })
          : null;
        return {
          id: info.id,
          namePt: info.namePt,
          school: info.school,
          circle: info.levelsByList[allowedListId] ?? 0,
          descriptors: info.descriptors,
          castingTimePt: info.castingTimePt,
          rangeTextPt: info.rangeTextPt,
          durationTextPt: info.durationTextPt,
          saveTextPt: info.saveTextPt,
          srTextPt: info.srTextPt,
          componentsLabelPt: check?.ok ? check.componentsLabelPt : "V, G, FD",
          xpCost: info.components.xpCost,
          summaryPt: info.summaryPt,
          executable: true,
          requiresManualAdjudication: false,
          spellDc: check?.ok ? check.spellDc : 10,
          casterLevel: check?.ok ? check.casterLevel : actor.casterLevel,
          eligible: Boolean(check?.ok),
          ...(!check?.ok && check ? { ineligibleReason: check.error } : {}),
        };
      });
    return { entries, spells, activeEntryId, catalogSpells };
  }, [mode, isSubstitute, actor, power, allowedListId, selectedEntryId, search]);

  const effectiveEntryId =
    selectedEntryId || localDryRunData?.activeEntryId || "";
  const preparedEntries =
    mode === "live" ? (serverPreview?.preparedEntries ?? []) : (localDryRunData?.entries ?? []);
  const eligibleSpells =
    mode === "live" ? (serverPreview?.eligibleSpells ?? []) : (localDryRunData?.spells ?? []);
  const chosenEntry = preparedEntries.find((e) => e.entryId === effectiveEntryId) ?? null;
  const chosenSpell = eligibleSpells.find((s) => s.id === selectedSpellId) ?? null;

  const targetCandidates = useMemo(
    () => combatants.filter((c) => c.hp > -10 && !c.conditions.includes("dead")),
    [combatants],
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Ativar ${power.powerName}`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
    >
      <div className="flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#d4a054]/60 bg-[#1a120e] text-[#f3e6d0] shadow-2xl">
        <header className="flex items-start justify-between gap-3 border-b border-[#3a2a1c] bg-[#241811] px-4 py-3">
          <div>
            <p className="text-[11px] uppercase tracking-wider text-[#d4a054]">
              {power.artifactName} {power.homebrew ? "· Homebrew da campanha" : ""}
            </p>
            <h3 className="text-base font-semibold text-[#f0c36a]">{power.powerName}</h3>
            <p className="text-xs text-[#b9a48a]">
              Cargas:{" "}
              {power.remainingUses === null
                ? "Ilimitado (limitado às preparações)"
                : `${power.remainingUses}/${power.maxUses ?? "?"} restantes`}{" "}
              · Estado: {power.equipState === "equipped" ? "Equipado" : power.equipState}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[#3a2a1c] px-2.5 py-1 text-xs text-[#b9a48a] hover:text-white"
          >
            Fechar
          </button>
        </header>

        {mode === "dry-run" && (
          <div className="border-b border-amber-700/40 bg-amber-950/40 px-4 py-2 text-[11px] text-amber-200">
            Modo Ensaio isolado: nenhuma carga, preparação ou instância real da campanha será consumida.
          </div>
        )}

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 text-xs">
          {power.descriptionPublic && (
            <p className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-3 text-[#e6d7be]">
              {power.descriptionPublic}
            </p>
          )}

          {previewError && (
            <div className="rounded-xl border border-red-700/60 bg-red-950/40 p-3 text-red-200">
              {previewError}
            </div>
          )}

          {isSubstitute ? (
            <>
              {/* 1. Escolher preparação a sacrificar */}
              <section className="space-y-2">
                <p className="font-semibold text-[#f0c36a]">
                  1. Escolha a preparação de origem a sacrificar
                </p>
                {preparedEntries.length === 0 ? (
                  <p className="text-[#8f7b65]">
                    Nenhuma magia preparada encontrada na ficha do portador.
                  </p>
                ) : (
                  <div className="grid gap-1.5 sm:grid-cols-2">
                    {preparedEntries.map((entry) => {
                      const blockedByList = entry.progressionId !== allowedListId;
                      const blockedByDomain =
                        entry.domainRestricted && !power.substituteConfig?.allowDomainSlot;
                      const disabledEntry = entry.spent || blockedByList || blockedByDomain;
                      const selected = entry.entryId === effectiveEntryId;
                      return (
                        <button
                          key={entry.entryId}
                          type="button"
                          disabled={disabledEntry}
                          onClick={() => {
                            setSelectedEntryId(entry.entryId);
                            setSelectedSpellId("");
                          }}
                          className={`rounded-xl border px-3 py-2 text-left transition ${
                            selected
                              ? "border-[#f0c36a] bg-[#2e2014] text-white"
                              : disabledEntry
                                ? "cursor-not-allowed border-[#2a1f16] bg-[#120d0a] text-[#6d5c4b] opacity-60"
                                : "border-[#3a2a1c] bg-[#140f0c] text-[#e6d7be] hover:border-[#d4a054]"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium">{entry.spellNamePt}</span>
                            <span className="rounded bg-[#261a12] px-1.5 py-0.5 text-[10px] text-[#d4a054]">
                              {entry.circle}º · {entry.progressionId}
                            </span>
                          </div>
                          <p className="mt-0.5 text-[10px] text-[#9b866e]">
                            {entry.spent
                              ? "Já gasta"
                              : blockedByDomain
                                ? "Slot de domínio (bloqueado)"
                                : blockedByList
                                  ? "Outra progressão"
                                  : "Disponível para sacrificar"}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* 2. Escolher magia alternativa */}
              <section className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold text-[#f0c36a]">
                    2. Escolha a magia alternativa ({allowedListId}
                    {chosenEntry ? ` · até ${chosenEntry.circle}º círculo` : ""})
                  </p>
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Filtrar magia..."
                    className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1 text-xs text-[#f3e6d0]"
                  />
                </div>
                {loadingPreview ? (
                  <p className="text-[#b9a48a]">Consultando lista elegível do compêndio...</p>
                ) : (
                  <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
                    {eligibleSpells.slice(0, 60).map((sp) => {
                      const selected = sp.id === selectedSpellId;
                      return (
                        <button
                          key={sp.id}
                          type="button"
                          disabled={!sp.eligible}
                          onClick={() => setSelectedSpellId(sp.id)}
                          className={`w-full rounded-xl border px-3 py-2 text-left transition ${
                            selected
                              ? "border-[#c45c26] bg-[#2c1a12] text-white"
                              : !sp.eligible
                                ? "cursor-not-allowed border-[#2a1f16] bg-[#120d0a] text-[#756250] opacity-60"
                                : "border-[#3a2a1c] bg-[#140f0c] text-[#e6d7be] hover:border-[#d4a054]"
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <span className="font-semibold">
                              {sp.namePt} ({sp.circle}º)
                            </span>
                            <div className="flex items-center gap-1.5">
                              <span className="text-[10px] text-[#d4a054]">CD {sp.spellDc}</span>
                              <span
                                className={`rounded px-1.5 py-0.5 text-[10px] ${
                                  sp.executable
                                    ? "bg-emerald-950/70 text-emerald-300"
                                    : "bg-amber-950/70 text-amber-300"
                                }`}
                              >
                                {sp.executable ? "Executável" : "Manual (Mestre)"}
                              </span>
                            </div>
                          </div>
                          <p className="mt-0.5 line-clamp-1 text-[11px] text-[#9b866e]">
                            {sp.eligible ? sp.summaryPt : sp.ineligibleReason}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* 3. Alvo & Preview */}
              {chosenSpell && (
                <section className="space-y-2 rounded-xl border border-[#d4a054]/40 bg-[#140f0c] p-3">
                  <p className="font-semibold text-[#f0c36a]">
                    Prévia (nenhum recurso consumido até confirmar)
                  </p>
                  <dl className="grid grid-cols-2 gap-1.5 text-[11px] sm:grid-cols-3">
                    <div>
                      <dt className="text-[#8f7b65]">Preparação sacrificada</dt>
                      <dd className="text-[#f3e6d0]">
                        {chosenEntry?.spellNamePt} ({chosenEntry?.circle}º)
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[#8f7b65]">Magia conjurada</dt>
                      <dd className="text-[#f0c36a]">
                        {chosenSpell.namePt} ({chosenSpell.circle}º)
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[#8f7b65]">CD real / NC</dt>
                      <dd className="text-[#f3e6d0]">
                        CD {chosenSpell.spellDc} · NC {chosenSpell.casterLevel}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[#8f7b65]">Componentes</dt>
                      <dd className="text-[#f3e6d0]">{chosenSpell.componentsLabelPt}</dd>
                    </div>
                    <div>
                      <dt className="text-[#8f7b65]">Tempo / Alcance</dt>
                      <dd className="text-[#f3e6d0]">
                        {chosenSpell.castingTimePt} · {chosenSpell.rangeTextPt}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[#8f7b65]">Resistência / RM</dt>
                      <dd className="text-[#f3e6d0]">
                        {chosenSpell.saveTextPt} · {chosenSpell.srTextPt}
                      </dd>
                    </div>
                  </dl>

                  {chosenSpell.requiresManualAdjudication && (
                    <p className="rounded-lg border border-amber-700/50 bg-amber-950/35 px-2.5 py-1.5 text-[11px] text-amber-200">
                      Magia manual: o sistema consome a preparação e a carga atomicamente e registra todos os parâmetros reais no log para adjudicação do Mestre.
                    </p>
                  )}

                  {targetCandidates.length > 0 && (
                    <div className="flex flex-wrap items-center gap-3 pt-1">
                      <label className="flex items-center gap-2">
                        <span className="text-[#b9a48a]">Alvo:</span>
                        <select
                          value={selectedTargetId}
                          onChange={(e) => setSelectedTargetId(e.target.value)}
                          className="rounded border border-[#3a2a1c] bg-[#1a120e] px-2.5 py-1 text-[#f3e6d0]"
                        >
                          <option value="">Padrão / Próprio / Área</option>
                          {targetCandidates.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name} ({c.team === "party" ? "Aliado" : "Inimigo"})
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="flex items-center gap-1.5 text-[#e6d7be]">
                        <input
                          type="checkbox"
                          checked={defensive}
                          onChange={(e) => setDefensive(e.target.checked)}
                        />
                        Conjurar na defensiva (Concentração)
                      </label>
                    </div>
                  )}
                </section>
              )}
            </>
          ) : (
            <div className="space-y-2">
              {power.adjudicatedConfig?.ruleSummaryPt && (
                <p className="text-[#e6d7be]">{power.adjudicatedConfig.ruleSummaryPt}</p>
              )}
              <input
                value={adjudicatedNote}
                onChange={(e) => setAdjudicatedNote(e.target.value)}
                placeholder="Contexto / alvo da ativação para o log do Mestre (opcional)"
                className="w-full rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-2 text-[#f3e6d0]"
              />
            </div>
          )}
        </div>

        <footer className="flex items-center justify-end gap-2 border-t border-[#3a2a1c] bg-[#16100c] px-4 py-3 text-xs">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[#3a2a1c] px-3.5 py-2 text-[#b9a48a]"
          >
            Cancelar (não gasta)
          </button>
          {isSubstitute ? (
            <button
              type="button"
              disabled={busy || !chosenEntry || !chosenSpell || !chosenSpell.eligible}
              onClick={() => {
                if (!chosenEntry || !chosenSpell) return;
                const targetSpellInfo =
                  localDryRunData?.catalogSpells.find((s) => s.id === chosenSpell.id) ?? null;
                void onConfirmSubstitute({
                  instanceId: power.instanceId,
                  powerId: power.powerId,
                  sacrificedEntryId: chosenEntry.entryId,
                  targetSpellId: chosenSpell.id,
                  ...(selectedTargetId ? { targetId: selectedTargetId } : {}),
                  ...(defensive ? { defensive: true } : {}),
                  targetSpellInfo,
                });
              }}
              className="rounded-lg bg-[#c45c26] px-4 py-2 font-semibold text-white disabled:opacity-45"
            >
              Confirmar conjuração (gasta preparo + carga)
            </button>
          ) : (
            <button
              type="button"
              disabled={busy || !onConfirmAdjudicated}
              onClick={() =>
                void onConfirmAdjudicated?.({
                  instanceId: power.instanceId,
                  powerId: power.powerId,
                  ...(adjudicatedNote.trim() ? { note: adjudicatedNote.trim() } : {}),
                })
              }
              className="rounded-lg bg-[#c45c26] px-4 py-2 font-semibold text-white disabled:opacity-45"
            >
              Confirmar ativação
            </button>
          )}
        </footer>
      </div>
    </div>
  );
}
