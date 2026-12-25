"use client";

import { useState } from "react";
import {
  parseRosterBlueprintImportJson,
  type RosterBlueprintCommitResponse,
  type RosterBlueprintImportDraftItem,
  type RosterBlueprintPreviewResponse,
} from "@/lib/game/gm-campaign/roster-blueprint-import";
import { gmFetch } from "./client-api";

interface RosterBlueprintImportModalProps {
  campaignId: string;
  onClose: () => void;
  onImported: (receipt: RosterBlueprintCommitResponse) => Promise<void> | void;
}

export function RosterBlueprintImportModal({
  campaignId,
  onClose,
  onImported,
}: RosterBlueprintImportModalProps) {
  const [rawJson, setRawJson] = useState("");
  const [parseError, setParseError] = useState<string | null>(null);
  const [sourceCampaignId, setSourceCampaignId] = useState<string | undefined>(undefined);
  const [items, setItems] = useState<RosterBlueprintImportDraftItem[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(0);

  // Campos editáveis da ficha selecionada
  const [playerLabel, setPlayerLabel] = useState("");
  const [publicSummary, setPublicSummary] = useState("");
  const [privateNotes, setPrivateNotes] = useState("");
  const [seedInput, setSeedInput] = useState("");
  const [idempotencyKey, setIdempotencyKey] = useState("");

  const [preview, setPreview] = useState<RosterBlueprintPreviewResponse | null>(null);
  const [committedByIdx, setCommittedByIdx] = useState<Record<number, RosterBlueprintCommitResponse>>({});
  const [busy, setBusy] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  const selectedItem = items[selectedIndex] ?? null;
  const committedReceipt = committedByIdx[selectedIndex] ?? null;

  function applySelectedItem(nextItems: RosterBlueprintImportDraftItem[], idx: number) {
    const item = nextItems[idx];
    setSelectedIndex(idx);
    setPreview(null);
    setApiError(null);
    if (!item) return;
    setPlayerLabel(item.playerLabel);
    setPublicSummary(item.publicSummary);
    setPrivateNotes(item.privateNotes);
    setSeedInput(item.seed !== undefined ? String(item.seed) : "");
    setIdempotencyKey(item.idempotencyKey);
  }

  function handleParseText(text: string) {
    setRawJson(text);
    setPreview(null);
    setApiError(null);
    if (!text.trim()) {
      setParseError(null);
      setItems([]);
      setSourceCampaignId(undefined);
      return;
    }
    const parsed = parseRosterBlueprintImportJson(text);
    if (!parsed.ok) {
      setParseError(parsed.error);
      setItems([]);
      setSourceCampaignId(undefined);
      return;
    }
    setParseError(null);
    setSourceCampaignId(parsed.data.sourceCampaignId);
    setItems(parsed.data.items);
    setCommittedByIdx({});
    applySelectedItem(parsed.data.items, 0);
  }

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const content = await file.text();
      handleParseText(content);
    } catch {
      setParseError("Não foi possível ler o arquivo selecionado.");
    }
  }

  function parsedSeed(): number | undefined {
    const trimmed = seedInput.trim();
    if (!trimmed) return undefined;
    const n = Number(trimmed);
    return Number.isInteger(n) && n >= 1 && n <= 2_147_483_647 ? n : undefined;
  }

  async function handlePreview() {
    if (!selectedItem) return;
    setBusy(true);
    setApiError(null);
    setPreview(null);
    try {
      const res = await gmFetch<RosterBlueprintPreviewResponse>(
        `/api/mesa/${campaignId}/roster/blueprint`,
        {
          method: "POST",
          json: {
            mode: "preview",
            blueprint: selectedItem.blueprint,
            ...(parsedSeed() !== undefined ? { seed: parsedSeed() } : {}),
            playerLabel: playerLabel.trim(),
            publicSummary: publicSummary.trim(),
            ...(privateNotes.trim() ? { privateNotes: privateNotes.trim() } : {}),
          },
        },
      );
      setPreview(res);
    } catch (err) {
      setApiError(err instanceof Error ? err.message : "Erro ao validar ficha no servidor.");
    } finally {
      setBusy(false);
    }
  }

  async function handleCommit() {
    if (!selectedItem || !preview || !preview.ok || !preview.previewHash) return;
    const key = idempotencyKey.trim();
    if (key.length < 6) {
      setApiError("Informe uma idempotencyKey válida (mínimo 6 caracteres).");
      return;
    }
    setBusy(true);
    setApiError(null);
    try {
      const receipt = await gmFetch<RosterBlueprintCommitResponse>(
        `/api/mesa/${campaignId}/roster/blueprint`,
        {
          method: "POST",
          json: {
            mode: "commit",
            blueprint: selectedItem.blueprint,
            seed: preview.seed,
            expectedPreviewHash: preview.previewHash,
            idempotencyKey: key,
            playerLabel: playerLabel.trim(),
            publicSummary: publicSummary.trim(),
            ...(privateNotes.trim() ? { privateNotes: privateNotes.trim() } : {}),
          },
        },
      );
      setCommittedByIdx((prev) => ({ ...prev, [selectedIndex]: receipt }));
      await onImported(receipt);
    } catch (err) {
      setApiError(err instanceof Error ? err.message : "Erro ao gravar ficha no elenco.");
    } finally {
      setBusy(false);
    }
  }

  const campaignMismatch = Boolean(sourceCampaignId && sourceCampaignId !== campaignId);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Importar ficha JSON para o elenco"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
    >
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#d4a054]/50 bg-[#1a130e] p-5 text-xs text-[#f3e6d0] shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-[#3a2a1c] pb-3">
          <div>
            <h3 className="text-base font-semibold text-[#f0c36a]">
              Importar ficha JSON no elenco (GM)
            </h3>
            <p className="mt-0.5 text-[11px] text-[#a58e74]">
              Compila e valida no motor oficial D&amp;D 3.5 com prévia obrigatória,{" "}
              <code>previewHash</code> do servidor e chave de idempotência (sem dono inicial).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[#3a2a1c] px-2.5 py-1 text-xs text-[#b9a48a] hover:text-white"
          >
            Fechar
          </button>
        </div>

        <div className="mt-4 space-y-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="roster-json-input" className="font-medium text-[#d4a054]">
                JSON do blueprint (único ou lista <code>roster</code>)
              </label>
              <label className="cursor-pointer rounded-lg border border-[#d4a054]/50 px-2.5 py-1 text-[11px] text-[#f0c36a] hover:bg-[#d4a054]/10">
                Carregar arquivo .json
                <input
                  type="file"
                  accept=".json,application/json"
                  onChange={(e) => void handleFileChange(e)}
                  className="sr-only"
                />
              </label>
            </div>
            <textarea
              id="roster-json-input"
              rows={6}
              value={rawJson}
              onChange={(e) => handleParseText(e.target.value)}
              placeholder='Cole aqui `{ "blueprint": { ... } }` ou `{ "seed": 123, "roster": [ ... ] }`'
              className="w-full rounded-xl border border-[#3a2a1c] bg-[#120d0a] p-2.5 font-mono text-[11px] text-[#f3e6d0] placeholder:text-[#6e5c4a] focus:border-[#d4a054] focus:outline-none"
            />
            {parseError && (
              <p className="rounded-lg border border-red-700/60 bg-red-950/40 px-3 py-2 text-[11px] text-red-200">
                {parseError}
              </p>
            )}
            {campaignMismatch && (
              <p className="rounded-lg border border-amber-700/60 bg-amber-950/40 px-3 py-2 text-[11px] text-amber-200">
                Atenção: o JSON informa <code>campaignId</code> diferente desta campanha (
                <code>{sourceCampaignId}</code>). A importação gravará apenas na campanha aberta.
              </p>
            )}
          </div>

          {items.length > 0 && selectedItem && (
            <>
              {items.length > 1 && (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-medium text-[#a58e74]">
                    Fichas detectadas ({items.length}) — valide e confirme uma por vez:
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {items.map((item, idx) => {
                      const done = Boolean(committedByIdx[idx]);
                      const active = idx === selectedIndex;
                      return (
                        <button
                          key={`${item.label}-${idx}`}
                          type="button"
                          onClick={() => applySelectedItem(items, idx)}
                          className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                            active
                              ? "border-[#d4a054] bg-[#2c1f14] text-[#f0c36a]"
                              : "border-[#3a2a1c] bg-[#140f0c] text-[#b9a48a] hover:border-[#6e553b]"
                          }`}
                        >
                          {item.label}
                          {done ? " ✓" : ""}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="grid gap-2.5 rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] text-[#a58e74]">
                    Jogador previsto (playerLabel)
                  </label>
                  <input
                    value={playerLabel}
                    onChange={(e) => {
                      setPlayerLabel(e.target.value);
                      setPreview(null);
                    }}
                    maxLength={40}
                    className="w-full rounded-lg border border-[#3a2a1c] bg-[#1a130e] px-2.5 py-1.5 text-xs text-[#f3e6d0]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-[#a58e74]">
                    Seed (opcional)
                  </label>
                  <input
                    value={seedInput}
                    onChange={(e) => {
                      setSeedInput(e.target.value);
                      setPreview(null);
                    }}
                    placeholder="Automático"
                    className="w-full rounded-lg border border-[#3a2a1c] bg-[#1a130e] px-2.5 py-1.5 text-xs text-[#f3e6d0]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-[11px] text-[#a58e74]">
                    Chave de idempotência (evita duplicatas em reenvio)
                  </label>
                  <input
                    value={idempotencyKey}
                    onChange={(e) => setIdempotencyKey(e.target.value)}
                    maxLength={100}
                    className="w-full rounded-lg border border-[#3a2a1c] bg-[#1a130e] px-2.5 py-1.5 font-mono text-[11px] text-[#f3e6d0]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-[11px] text-[#a58e74]">
                    Resumo público
                  </label>
                  <input
                    value={publicSummary}
                    onChange={(e) => {
                      setPublicSummary(e.target.value);
                      setPreview(null);
                    }}
                    maxLength={500}
                    className="w-full rounded-lg border border-[#3a2a1c] bg-[#1a130e] px-2.5 py-1.5 text-xs text-[#f3e6d0]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-[11px] text-[#a58e74]">
                    Notas privadas do Mestre
                  </label>
                  <textarea
                    rows={2}
                    value={privateNotes}
                    onChange={(e) => {
                      setPrivateNotes(e.target.value);
                      setPreview(null);
                    }}
                    maxLength={4000}
                    className="w-full rounded-lg border border-purple-900/50 bg-[#1a130e] px-2.5 py-1.5 text-xs text-[#f3e6d0]"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handlePreview()}
                  className="rounded-lg border border-[#d4a054] px-3.5 py-1.5 text-xs font-semibold text-[#f0c36a] hover:bg-[#d4a054]/10 disabled:opacity-50"
                >
                  {busy ? "Validando..." : "1. Validar prévia no servidor"}
                </button>
                <button
                  type="button"
                  disabled={busy || !preview || !preview.ok || !preview.previewHash}
                  onClick={() => void handleCommit()}
                  className="rounded-lg bg-[#c45c26] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#d9692f] disabled:opacity-40"
                >
                  2. Confirmar e criar no elenco
                </button>
              </div>
            </>
          )}

          {apiError && (
            <div className="rounded-xl border border-red-700/60 bg-red-950/40 px-3.5 py-2.5 text-xs text-red-200">
              {apiError}
            </div>
          )}

          {preview && (
            <div className="space-y-2.5 rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-[#f0c36a]">
                  Prévia validada no servidor ({preview.status})
                </span>
                {preview.previewHash && (
                  <span className="font-mono text-[10px] text-[#8f7b65]">
                    hash {preview.previewHash.slice(0, 16)}… · seed {preview.seed}
                  </span>
                )}
              </div>

              {preview.combatSummary && (
                <div className="grid grid-cols-2 gap-2 text-[11px] sm:grid-cols-4">
                  <div className="rounded-lg bg-[#1d1510] p-2">
                    <span className="block text-[10px] text-[#8f7b65]">PV</span>
                    <strong>{preview.combatSummary.hp}</strong>
                    {preview.combatSummary.canonicalHp !== undefined && (
                      <span className="ml-1 text-[10px] text-[#a58e74]">
                        (SRD {preview.combatSummary.canonicalHp})
                      </span>
                    )}
                  </div>
                  <div className="rounded-lg bg-[#1d1510] p-2">
                    <span className="block text-[10px] text-[#8f7b65]">CA / Toque / Surp</span>
                    <strong>
                      {preview.combatSummary.ac} / {preview.combatSummary.touchAc} /{" "}
                      {preview.combatSummary.flatFootedAc}
                    </strong>
                  </div>
                  <div className="rounded-lg bg-[#1d1510] p-2">
                    <span className="block text-[10px] text-[#8f7b65]">BBA / Inic / NC</span>
                    <strong>
                      +{preview.combatSummary.bab} /{" "}
                      {preview.combatSummary.initiative >= 0
                        ? `+${preview.combatSummary.initiative}`
                        : preview.combatSummary.initiative}{" "}
                      / NC {preview.combatSummary.casterLevel}
                    </strong>
                  </div>
                  <div className="rounded-lg bg-[#1d1510] p-2">
                    <span className="block text-[10px] text-[#8f7b65]">Classes</span>
                    <strong className="line-clamp-2">{preview.combatSummary.classSummary}</strong>
                  </div>
                </div>
              )}

              {preview.incompleteDraft && (
                <p className="rounded-lg border border-amber-700/60 bg-amber-950/40 px-3 py-2 text-[11px] text-amber-200">
                  Rascunho marcado como incompleto (<code>allowIncompleteChoices: true</code>):
                  apenas prévia permitida; gravação no elenco permanece bloqueada.
                </p>
              )}

              {preview.errors.length > 0 && (
                <ul className="space-y-1 rounded-lg border border-red-700/60 bg-red-950/40 p-2.5 text-[11px] text-red-200">
                  {preview.errors.map((err, i) => (
                    <li key={`${err.field}-${i}`}>
                      <strong>[{err.field}]</strong> {err.message}
                      {err.suggestion ? ` — ${err.suggestion}` : ""}
                    </li>
                  ))}
                </ul>
              )}

              {preview.warnings.length > 0 && (
                <ul className="space-y-1 rounded-lg border border-amber-700/40 bg-amber-950/30 p-2.5 text-[11px] text-amber-200">
                  {preview.warnings.map((w, i) => (
                    <li key={i}>• {w}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {committedReceipt && (
            <div className="rounded-xl border border-emerald-700/60 bg-emerald-950/40 px-3.5 py-2.5 text-xs text-emerald-200">
              <strong>{committedReceipt.rosterHero.name}</strong>{" "}
              {committedReceipt.idempotentReplay
                ? "já havia sido gravado com esta chave de idempotência (replay seguro, sem duplicata)."
                : "criado no elenco pré-cadastrado (sem dono inicial — pronto para revisão e vínculo)."}
              <span className="ml-2 font-mono text-[10px] opacity-80">
                rosterId: {committedReceipt.rosterHero.id}
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
