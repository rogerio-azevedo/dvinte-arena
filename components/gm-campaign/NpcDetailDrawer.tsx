"use client";

import { useEffect, useState } from "react";
import type {
  GmLocation,
  GmNpc,
  GmNpcAttitude,
  GmNpcStatus,
} from "@/lib/game/gm-campaign/organizer";
import type { GmCreatureSpec } from "@/lib/game/gm-campaign/types";
import { CreatureCreateForm } from "./CreatureCreateForm";
import {
  CreatureInventoryView,
  CreatureSheetView,
  describeCreatureClassLevel,
} from "./CreatureSheetView";
import { NpcPortraitAvatar } from "./NpcPortraitAvatar";

export type NpcDrawerTab = "story" | "sheet" | "inventory";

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

interface NpcDetailDrawerProps {
  campaignId: string;
  npc: GmNpc | null;
  activeTab: NpcDrawerTab;
  onTabChange: (tab: NpcDrawerTab) => void;
  location: GmLocation | null;
  creature: GmCreatureSpec | null;
  creatures: GmCreatureSpec[];
  busy?: boolean;
  onClose: () => void;
  onEditNpc: (npc: GmNpc) => void;
  onLinkCreature: (npc: GmNpc, creatureId: string | null) => Promise<void>;
  onOpenCreatureLibrary?: (creatureId?: string) => void;
  onCreaturesChanged: () => Promise<void>;
  onZoomPortrait: (target: { name: string; titleRole?: string; url: string }) => void;
}

export function NpcDetailDrawer({
  campaignId,
  npc,
  activeTab,
  onTabChange,
  location,
  creature,
  creatures,
  busy = false,
  onClose,
  onEditNpc,
  onLinkCreature,
  onOpenCreatureLibrary,
  onCreaturesChanged,
  onZoomPortrait,
}: NpcDetailDrawerProps) {
  const [pendingCreatureId, setPendingCreatureId] = useState("");
  const [showInlineCreate, setShowInlineCreate] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [linking, setLinking] = useState(false);

  const [syncedNpcId, setSyncedNpcId] = useState<string | null>(npc?.id ?? null);
  if ((npc?.id ?? null) !== syncedNpcId) {
    setSyncedNpcId(npc?.id ?? null);
    setPendingCreatureId(npc?.creatureId ?? "");
    setShowInlineCreate(false);
    setLinkError(null);
  }

  useEffect(() => {
    if (!npc) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [npc, onClose]);

  if (!npc) return null;

  const classInfo = describeCreatureClassLevel(creature);

  async function handleConfirmLink(e: React.FormEvent) {
    e.preventDefault();
    if (!npc || !pendingCreatureId) return;
    setLinking(true);
    setLinkError(null);
    try {
      await onLinkCreature(npc, pendingCreatureId);
    } catch (err) {
      setLinkError(err instanceof Error ? err.message : "Falha ao vincular ficha.");
    } finally {
      setLinking(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Detalhes de ${npc.name}`}
      className="fixed inset-0 z-40 flex justify-end bg-black/70 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <aside
        className="flex h-full w-full flex-col border-l border-[#3a2a1c] bg-[#18110d] shadow-2xl sm:max-w-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Cabeçalho do Drawer */}
        <header className="flex items-start justify-between gap-3 border-b border-[#3a2a1c] bg-[#211711] px-4 py-4 sm:px-5">
          <div className="flex min-w-0 items-start gap-3">
            <NpcPortraitAvatar
              name={npc.name}
              titleRole={npc.titleRole}
              thumbUrl={npc.portraitThumbUrl}
              fullUrl={npc.portraitUrl}
              size="lg"
              onZoom={onZoomPortrait}
            />
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <h3 className="text-base font-semibold text-[#f3e6d0] sm:text-lg">
                  {npc.name}
                </h3>
                {npc.archivedAt && (
                  <span className="rounded-full bg-stone-800 px-2 py-0.5 text-[10px] text-stone-300">
                    Arquivado
                  </span>
                )}
              </div>
              {npc.titleRole && (
                <p className="text-xs text-[#d6c3a9]">{npc.titleRole}</p>
              )}
              <p className="text-[11px] text-[#8f7b65]">
                {[
                  npc.faction || null,
                  location ? `Local: ${location.name}` : null,
                  classInfo.hasSheet ? classInfo.fullLabel : "NPC narrativo",
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => onEditNpc(npc)}
              className="rounded-lg border border-[#d4a054]/55 px-2.5 py-1 text-xs font-medium text-[#f0c36a] hover:bg-[#d4a054]/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4a054]"
            >
              Editar
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar painel lateral"
              className="rounded-lg border border-[#3a2a1c] px-2.5 py-1 text-xs text-[#b9a48a] hover:border-[#d4a054] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4a054]"
            >
              ✕
            </button>
          </div>
        </header>

        {/* Sub-abas do Drawer */}
        <div
          role="tablist"
          aria-label="Seções do NPC"
          className="flex items-center gap-1 border-b border-[#3a2a1c] bg-[#1c140f] px-4 sm:px-5"
        >
          {(
            [
              ["story", "História"],
              ["sheet", creature ? "Ficha" : "Ficha (sem vínculo)"],
              ["inventory", "Inventário"],
            ] as const
          ).map(([id, label]) => {
            const selected = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => onTabChange(id)}
                className={`-mb-px border-b-2 px-3 py-2.5 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#d4a054] ${
                  selected
                    ? "border-[#c45c26] text-[#f0c36a]"
                    : "border-transparent text-[#b9a48a] hover:border-[#3a2a1c] hover:text-[#f3e6d0]"
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        {/* Corpo rolável */}
        <div className="flex-1 overflow-y-auto px-4 py-5 sm:px-5">
          {activeTab === "story" && (
            <div className="space-y-4 text-xs">
              <div className="flex flex-wrap gap-2">
                <span className="rounded-full border border-[#3a2a1c] bg-[#221812] px-2.5 py-1 text-[#f0c36a]">
                  Atitude: <strong>{ATTITUDE_LABELS[npc.attitude]}</strong>
                </span>
                <span className="rounded-full border border-[#3a2a1c] bg-[#221812] px-2.5 py-1 text-[#d6c3a9]">
                  Estado: <strong>{NPC_STATUS_LABELS[npc.status]}</strong>
                </span>
                <span
                  className={`rounded-full border px-2.5 py-1 ${
                    npc.visibility === "public"
                      ? "border-emerald-800/60 bg-emerald-950/30 text-emerald-200"
                      : "border-purple-800/60 bg-purple-950/40 text-purple-200"
                  }`}
                >
                  {npc.visibility === "public" ? "Visível para jogadores" : "Oculto (Só Mestre)"}
                </span>
              </div>

              {/* Bloco 1: Informação pública / conhecida */}
              <section className="space-y-2 rounded-xl border border-[#3a2a1c] bg-[#201610] p-4">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-sm font-semibold text-[#f0c36a]">
                    Informação pública
                  </h4>
                  <span className="text-[10px] uppercase tracking-wider text-[#8f7b65]">
                    {npc.visibility === "public"
                      ? "Exibida aos jogadores"
                      : "Aguardando revelação"}
                  </span>
                </div>
                {npc.publicDescription?.trim() ? (
                  <p className="whitespace-pre-wrap leading-relaxed text-[#e6d7c1]">
                    {npc.publicDescription}
                  </p>
                ) : (
                  <p className="italic text-[#8f7b65]">
                    Nenhuma descrição pública cadastrada.
                  </p>
                )}
              </section>

              {/* Bloco 2: Objetivos e Segredos exclusivos do Mestre */}
              <section className="space-y-3 rounded-xl border border-purple-900/55 bg-purple-950/20 p-4">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-sm font-semibold text-purple-200">
                    Segredos e notas privadas (Só Mestre)
                  </h4>
                  <span className="rounded-full bg-purple-950/80 px-2 py-0.5 text-[10px] font-medium text-purple-200">
                    Confidencial
                  </span>
                </div>

                <div className="space-y-1">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-purple-300/80">
                    Objetivos
                  </p>
                  {npc.goals?.trim() ? (
                    <p className="whitespace-pre-wrap leading-relaxed text-purple-100">
                      {npc.goals}
                    </p>
                  ) : (
                    <p className="italic text-purple-300/60">Nenhum objetivo registrado.</p>
                  )}
                </div>

                <div className="space-y-1 border-t border-purple-900/40 pt-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-purple-300/80">
                    Segredos
                  </p>
                  {npc.secrets?.trim() ? (
                    <p className="whitespace-pre-wrap leading-relaxed text-purple-100">
                      {npc.secrets}
                    </p>
                  ) : (
                    <p className="italic text-purple-300/60">Nenhum segredo registrado.</p>
                  )}
                </div>
              </section>
            </div>
          )}

          {activeTab === "sheet" && (
            <div className="space-y-4">
              {creature ? (
                <CreatureSheetView
                  campaignId={campaignId}
                  creature={creature}
                  compactHeader={true}
                  onChanged={onCreaturesChanged}
                  onOpenFullLibrary={
                    onOpenCreatureLibrary
                      ? (id) => {
                          onClose();
                          onOpenCreatureLibrary(id);
                        }
                      : undefined
                  }
                />
              ) : (
                <div className="space-y-4">
                  <div className="space-y-4 rounded-xl border border-dashed border-[#3a2a1c] bg-[#1e1510] p-5 text-xs">
                    <div className="space-y-1">
                      <h4 className="text-sm font-semibold text-[#f0c36a]">
                        NPC narrativo — sem ficha combatente vinculada
                      </h4>
                      <p className="text-[#b9a48a]">
                        Você pode manter este NPC apenas narrativo, criar uma ficha de
                        combate direto aqui ou vincular uma ficha já existente da campanha
                        (sem duplicar).
                      </p>
                    </div>

                    {linkError && (
                      <div className="rounded-lg border border-red-700/60 bg-red-950/40 px-3 py-2 text-red-200">
                        {linkError}
                      </div>
                    )}

                    {creatures.length > 0 && (
                      <form onSubmit={handleConfirmLink} className="space-y-2.5">
                        <label className="flex flex-col gap-1 text-[#b9a48a]">
                          Vincular ficha existente da campanha
                          <select
                            name="linkExistingCreature"
                            value={pendingCreatureId}
                            onChange={(e) => setPendingCreatureId(e.target.value)}
                            className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-2 text-xs text-[#f3e6d0]"
                          >
                            <option value="">Selecione uma ficha combatente...</option>
                            {creatures.map((cr) => {
                              const info = describeCreatureClassLevel(cr);
                              return (
                                <option key={cr.id} value={cr.id}>
                                  {cr.name} · {info.compactLabel}
                                </option>
                              );
                            })}
                          </select>
                        </label>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="submit"
                            disabled={!pendingCreatureId || linking || busy}
                            className="rounded-lg bg-[#c45c26] px-3.5 py-1.5 font-semibold text-white hover:bg-[#d9692f] disabled:opacity-50"
                          >
                            {linking ? "Vinculando..." : "Vincular ficha selecionada"}
                          </button>
                          <button
                            type="button"
                            onClick={() => setShowInlineCreate((v) => !v)}
                            className="rounded-lg border border-[#d4a054]/60 bg-[#251a12] px-3.5 py-1.5 font-medium text-[#f0c36a] hover:bg-[#312217]"
                          >
                            {showInlineCreate
                              ? "Ocultar formulário"
                              : "+ Criar nova ficha aqui"}
                          </button>
                        </div>
                      </form>
                    )}

                    {creatures.length === 0 && (
                      <button
                        type="button"
                        onClick={() => setShowInlineCreate((v) => !v)}
                        className="rounded-lg bg-[#c45c26] px-3.5 py-1.5 font-semibold text-white hover:bg-[#d9692f]"
                      >
                        {showInlineCreate
                          ? "Ocultar formulário"
                          : "+ Criar ficha combatente aqui"}
                      </button>
                    )}
                  </div>

                  {showInlineCreate && (
                    <CreatureCreateForm
                      campaignId={campaignId}
                      defaultKind="npc-class"
                      defaultName={npc.name}
                      defaultTeam={
                        npc.attitude === "ally" || npc.attitude === "friendly"
                          ? "party"
                          : "monsters"
                      }
                      title={`Criar ficha combatente para ${npc.name}`}
                      submitLabel="Criar e vincular ao NPC"
                      onCancel={() => setShowInlineCreate(false)}
                      onCreated={async (created) => {
                        setLinkError(null);
                        try {
                          await onLinkCreature(npc, created.id);
                          await onCreaturesChanged();
                          setShowInlineCreate(false);
                        } catch (err) {
                          setLinkError(
                            err instanceof Error
                              ? err.message
                              : "Ficha criada, mas falhou ao vincular ao NPC.",
                          );
                        }
                      }}
                    />
                  )}
                </div>
              )}
            </div>
          )}

          {activeTab === "inventory" && (
            <CreatureInventoryView
              creature={creature}
              narrativeInventoryNotes={npc.inventoryNotes}
              onEditNpc={() => onEditNpc(npc)}
              onOpenSheet={() => onTabChange("sheet")}
            />
          )}
        </div>
      </aside>
    </div>
  );
}
