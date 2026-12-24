"use client";

import { useRef, useState } from "react";
import type {
  GmContentVisibility,
  GmLocation,
  GmNpc,
  GmNpcAttitude,
  GmNpcStatus,
} from "@/lib/game/gm-campaign/organizer";
import type { GmCreatureSpec } from "@/lib/game/gm-campaign/types";
import { describeCreatureClassLevel } from "./CreatureSheetView";
import { NpcPortraitAvatar } from "./NpcPortraitAvatar";
import { gmFetch } from "./client-api";

const ATTITUDE_LABELS: Record<GmNpcAttitude, string> = {
  ally: "Aliado",
  friendly: "Amigável",
  neutral: "Neutro",
  suspicious: "Desconfiado",
  hostile: "Hostil",
  unknown: "Desconhecida",
};

const NPC_STATUS_LABELS: Record<GmNpcStatus, string> = {
  alive: "Vivo",
  missing: "Desaparecido",
  dead: "Morto",
  unknown: "Desconhecido",
};

export interface NpcFormSubmitValues {
  name: string;
  titleRole: string;
  faction: string;
  locationId: string | null;
  creatureId: string | null;
  portraitAssetId: string | null;
  attitude: GmNpcAttitude;
  status: GmNpcStatus;
  visibility: GmContentVisibility;
  publicDescription: string;
  secrets?: string;
  goals?: string;
  inventoryNotes?: string;
}

interface NpcFormPanelProps {
  campaignId: string;
  editingNpc: GmNpc | null;
  locations: GmLocation[];
  creatures: GmCreatureSpec[];
  busy: boolean;
  onCancel: () => void;
  onSubmit: (values: NpcFormSubmitValues) => Promise<void>;
}

export function NpcFormPanel({
  campaignId,
  editingNpc,
  locations,
  creatures,
  busy,
  onCancel,
  onSubmit,
}: NpcFormPanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [npcName, setNpcName] = useState(editingNpc?.name ?? "");
  const [npcRole, setNpcRole] = useState(editingNpc?.titleRole ?? "");
  const [npcFaction, setNpcFaction] = useState(editingNpc?.faction ?? "");
  const [npcLocationId, setNpcLocationId] = useState(editingNpc?.locationId ?? "");
  const [npcCreatureId, setNpcCreatureId] = useState(editingNpc?.creatureId ?? "");
  const [npcPortraitAssetId, setNpcPortraitAssetId] = useState<string | null>(
    editingNpc?.portraitAssetId ?? null,
  );
  const [npcPortraitPreviewUrl, setNpcPortraitPreviewUrl] = useState<string | null>(
    editingNpc?.portraitThumbUrl ?? editingNpc?.portraitUrl ?? null,
  );
  const [npcAttitude, setNpcAttitude] = useState<GmNpcAttitude>(
    editingNpc?.attitude ?? "neutral",
  );
  const [npcStatus, setNpcStatus] = useState<GmNpcStatus>(editingNpc?.status ?? "alive");
  const [npcVisibility, setNpcVisibility] = useState<GmContentVisibility>(
    editingNpc?.visibility ?? "public",
  );
  const [npcPublicDesc, setNpcPublicDesc] = useState(
    editingNpc?.publicDescription ?? "",
  );
  const [npcSecrets, setNpcSecrets] = useState(editingNpc?.secrets ?? "");
  const [npcGoals, setNpcGoals] = useState(editingNpc?.goals ?? "");
  const [npcInventory, setNpcInventory] = useState(editingNpc?.inventoryNotes ?? "");

  const [uploadingPortrait, setUploadingPortrait] = useState(false);
  const [portraitError, setPortraitError] = useState<string | null>(null);

  async function handlePortraitFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPortrait(true);
    setPortraitError(null);
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("kind", "npc-portrait");
      form.append("visibility", npcVisibility);

      const uploaded = await gmFetch<{ id: string; url: string }>(
        `/api/mesa/${campaignId}/assets`,
        {
          method: "POST",
          body: form,
        },
      );
      setNpcPortraitAssetId(uploaded.id);
      setNpcPortraitPreviewUrl(`${uploaded.url}?variant=thumb`);
    } catch (err) {
      setPortraitError(
        err instanceof Error ? err.message : "Falha ao enviar retrato do NPC.",
      );
    } finally {
      setUploadingPortrait(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!npcName.trim()) return;
    await onSubmit({
      name: npcName.trim(),
      titleRole: npcRole.trim(),
      faction: npcFaction.trim(),
      locationId: npcLocationId || null,
      creatureId: npcCreatureId || null,
      portraitAssetId: npcPortraitAssetId,
      attitude: npcAttitude,
      status: npcStatus,
      visibility: npcVisibility,
      publicDescription: npcPublicDesc,
      secrets: npcSecrets.trim() || undefined,
      goals: npcGoals.trim() || undefined,
      inventoryNotes: npcInventory.trim() || undefined,
    });
  }

  return (
    <form
      onSubmit={handleFormSubmit}
      className="space-y-4 rounded-2xl border border-[#d4a054]/50 bg-[#221812] p-5 text-xs"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-[#f0c36a]">
          {editingNpc ? `Editar NPC · ${editingNpc.name}` : "Novo NPC"}
        </h3>
        <button
          type="button"
          onClick={onCancel}
          aria-label="Fechar formulário de NPC"
          className="rounded px-2 py-0.5 text-[#8f7b65] hover:text-white"
        >
          ✕
        </button>
      </div>

      {/* Retrato individual autorizado */}
      <div className="flex flex-wrap items-center gap-4 rounded-xl border border-[#3a2a1c] bg-[#18110d] p-3.5">
        <NpcPortraitAvatar
          name={npcName || editingNpc?.name || "NPC"}
          thumbUrl={npcPortraitPreviewUrl}
          size="lg"
        />
        <div className="min-w-0 flex-1 space-y-1.5">
          <p className="font-medium text-[#f3e6d0]">Retrato do NPC (opcional)</p>
          <p className="text-[11px] text-[#8f7b65]">
            PNG, JPEG ou WebP até 4 MB. Armazenado de forma privada na campanha e
            protegido pela visibilidade do NPC.
          </p>
          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => void handlePortraitFileChange(e)}
              className="hidden"
              aria-label="Enviar imagem de retrato do NPC"
            />
            <button
              type="button"
              disabled={uploadingPortrait || busy}
              onClick={() => fileInputRef.current?.click()}
              className="rounded-lg border border-[#d4a054]/60 bg-[#251a12] px-3 py-1.5 text-xs font-medium text-[#f0c36a] hover:bg-[#312217] disabled:opacity-50"
            >
              {uploadingPortrait
                ? "Enviando retrato..."
                : npcPortraitAssetId
                  ? "Substituir retrato"
                  : "Adicionar retrato"}
            </button>
            {npcPortraitAssetId && (
              <button
                type="button"
                disabled={uploadingPortrait || busy}
                onClick={() => {
                  setNpcPortraitAssetId(null);
                  setNpcPortraitPreviewUrl(null);
                  setPortraitError(null);
                }}
                className="rounded-lg border border-red-900/50 px-3 py-1.5 text-xs text-red-300 hover:bg-red-950/40 disabled:opacity-50"
              >
                Remover retrato
              </button>
            )}
          </div>
          {portraitError && <p className="text-[11px] text-red-300">{portraitError}</p>}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <label className="flex flex-col gap-1 text-[#b9a48a]">
          Nome *
          <input
            required
            minLength={2}
            value={npcName}
            onChange={(e) => setNpcName(e.target.value)}
            placeholder="Ex.: Irmã Calista"
            className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-[#f3e6d0]"
          />
        </label>
        <label className="flex flex-col gap-1 text-[#b9a48a]">
          Papel / Título
          <input
            value={npcRole}
            onChange={(e) => setNpcRole(e.target.value)}
            placeholder="Ex.: Guardiã da Relíquia"
            className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-[#f3e6d0]"
          />
        </label>
        <label className="flex flex-col gap-1 text-[#b9a48a]">
          Facção
          <input
            value={npcFaction}
            onChange={(e) => setNpcFaction(e.target.value)}
            placeholder="Ex.: Ordem da Cinza"
            className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-[#f3e6d0]"
          />
        </label>
      </div>

      <div className="grid gap-3 sm:grid-cols-4">
        <label className="flex flex-col gap-1 text-[#b9a48a]">
          Localização
          <select
            value={npcLocationId}
            onChange={(e) => setNpcLocationId(e.target.value)}
            className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-[#f3e6d0]"
          >
            <option value="">Sem local fixo</option>
            {locations
              .filter((l) => !l.archivedAt)
              .map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-[#b9a48a]">
          Atitude
          <select
            value={npcAttitude}
            onChange={(e) => setNpcAttitude(e.target.value as GmNpcAttitude)}
            className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-[#f3e6d0]"
          >
            {Object.entries(ATTITUDE_LABELS).map(([k, lbl]) => (
              <option key={k} value={k}>
                {lbl}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-[#b9a48a]">
          Estado
          <select
            value={npcStatus}
            onChange={(e) => setNpcStatus(e.target.value as GmNpcStatus)}
            className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-[#f3e6d0]"
          >
            {Object.entries(NPC_STATUS_LABELS).map(([k, lbl]) => (
              <option key={k} value={k}>
                {lbl}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-[#b9a48a]">
          Visibilidade
          <select
            value={npcVisibility}
            onChange={(e) => setNpcVisibility(e.target.value as GmContentVisibility)}
            className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-[#f3e6d0]"
          >
            <option value="public">Visível para jogadores</option>
            <option value="gm-secret">Oculto (Só Mestre)</option>
          </select>
        </label>
      </div>

      <label className="flex flex-col gap-1 text-[#b9a48a]">
        Ficha tática associada (opcional — reutiliza Vilões &amp; Monstros sem duplicar)
        <select
          value={npcCreatureId}
          onChange={(e) => setNpcCreatureId(e.target.value)}
          className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-[#f3e6d0]"
        >
          <option value="">Apenas NPC narrativo (sem ficha de combate)</option>
          {creatures.map((c) => {
            const info = describeCreatureClassLevel(c);
            return (
              <option key={c.id} value={c.id}>
                {c.name} ({info.compactLabel})
              </option>
            );
          })}
        </select>
      </label>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-[#b9a48a]">
          Descrição pública
          <textarea
            rows={3}
            value={npcPublicDesc}
            onChange={(e) => setNpcPublicDesc(e.target.value)}
            className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-[#f3e6d0]"
          />
        </label>
        <label className="flex flex-col gap-1 text-[#b9a48a]">
          Segredos (só GM)
          <textarea
            rows={3}
            value={npcSecrets}
            onChange={(e) => setNpcSecrets(e.target.value)}
            className="rounded-lg border border-purple-900/50 bg-[#140f0c] px-2.5 py-1.5 text-[#f3e6d0]"
          />
        </label>
        <label className="flex flex-col gap-1 text-[#b9a48a]">
          Objetivos (só GM)
          <input
            value={npcGoals}
            onChange={(e) => setNpcGoals(e.target.value)}
            className="rounded-lg border border-purple-900/50 bg-[#140f0c] px-2.5 py-1.5 text-[#f3e6d0]"
          />
        </label>
        <label className="flex flex-col gap-1 text-[#b9a48a]">
          Notas narrativas de inventário (só GM)
          <input
            value={npcInventory}
            onChange={(e) => setNpcInventory(e.target.value)}
            className="rounded-lg border border-purple-900/50 bg-[#140f0c] px-2.5 py-1.5 text-[#f3e6d0]"
          />
        </label>
      </div>

      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="rounded-lg border border-[#3a2a1c] px-3 py-1.5 text-[#b9a48a]"
        >
          Cancelar
        </button>
        <button
          type="submit"
          disabled={busy || uploadingPortrait}
          className="rounded-lg bg-[#c45c26] px-4 py-1.5 font-semibold text-white hover:bg-[#d9692f] disabled:opacity-50"
        >
          {busy ? "Salvando..." : editingNpc ? "Salvar NPC" : "Criar NPC"}
        </button>
      </div>
    </form>
  );
}
