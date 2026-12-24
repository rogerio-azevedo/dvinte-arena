"use client";

import { useEffect } from "react";
import type { GmNpc } from "@/lib/game/gm-campaign/organizer";
import type { GmCreatureSpec } from "@/lib/game/gm-campaign/types";
import { CreatureSheetView, describeCreatureClassLevel } from "./CreatureSheetView";
import { NpcPortraitAvatar } from "./NpcPortraitAvatar";

export type CreatureDrawerTab = "sheet" | "notes";

interface CreatureDetailDrawerProps {
  campaignId: string;
  creature: GmCreatureSpec | null;
  linkedNpc: GmNpc | null;
  activeTab: CreatureDrawerTab;
  startEditing?: boolean;
  onTabChange: (tab: CreatureDrawerTab) => void;
  onStartEditSheet: () => void;
  onChanged: () => Promise<void>;
  onClose: () => void;
  onOpenNpc?: (npcId: string) => void;
  onZoomPortrait: (target: { name: string; titleRole?: string; url: string }) => void;
}

export function CreatureDetailDrawer({
  campaignId,
  creature,
  linkedNpc,
  activeTab,
  startEditing = false,
  onTabChange,
  onStartEditSheet,
  onChanged,
  onClose,
  onOpenNpc,
  onZoomPortrait,
}: CreatureDetailDrawerProps) {
  useEffect(() => {
    if (!creature) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [creature, onClose]);

  if (!creature) return null;

  const classInfo = describeCreatureClassLevel(creature);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Ficha de ${creature.name}`}
      className="fixed inset-0 z-40 flex justify-end bg-black/70 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <aside
        className="flex h-full w-full flex-col border-l border-[#3a2a1c] bg-[#18110d] shadow-2xl sm:max-w-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex items-start justify-between gap-3 border-b border-[#3a2a1c] bg-[#211711] px-4 py-4 sm:px-5">
          <div className="flex min-w-0 items-start gap-3">
            {linkedNpc ? (
              <NpcPortraitAvatar
                name={linkedNpc.name}
                titleRole={linkedNpc.titleRole}
                thumbUrl={linkedNpc.portraitThumbUrl}
                fullUrl={linkedNpc.portraitUrl}
                size="lg"
                onZoom={onZoomPortrait}
              />
            ) : (
              <div
                aria-hidden="true"
                className="flex h-[72px] w-[72px] shrink-0 items-center justify-center rounded-xl border border-[#4a3624] bg-gradient-to-br from-[#2d1d14] to-[#160f0b] text-xl text-[#d4a054]"
              >
                {creature.kind === "monster-override" ? "❖" : "⚔"}
              </div>
            )}

            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <h3 className="text-base font-semibold text-[#f3e6d0] sm:text-lg">
                  {creature.name}
                </h3>
                <span
                  className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                    creature.teamDefault === "party"
                      ? "border-emerald-800/60 bg-emerald-950/45 text-emerald-200"
                      : "border-red-800/60 bg-red-950/45 text-red-200"
                  }`}
                >
                  {creature.teamDefault === "party" ? "★ Aliado" : "⚔ Adversário"}
                </span>
              </div>
              <p className="text-xs text-[#d6c3a9]">{classInfo.fullLabel}</p>
              <p className="text-[11px] text-[#8f7b65]">
                {linkedNpc
                  ? `Vinculado ao NPC: ${linkedNpc.name}${linkedNpc.titleRole ? ` · ${linkedNpc.titleRole}` : ""}`
                  : "Ficha reutilizável da biblioteca tática (Encontros & Ensaio)"}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {linkedNpc && onOpenNpc && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenNpc(linkedNpc.id);
                }}
                className="rounded-lg border border-[#d4a054]/55 px-2.5 py-1 text-xs font-medium text-[#f0c36a] hover:bg-[#d4a054]/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4a054]"
              >
                Abrir NPC →
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar painel da ficha"
              className="rounded-lg border border-[#3a2a1c] px-2.5 py-1 text-xs text-[#b9a48a] hover:border-[#d4a054] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4a054]"
            >
              ✕
            </button>
          </div>
        </header>

        <div
          role="tablist"
          aria-label="Seções da ficha combatente"
          className="flex items-center gap-1 border-b border-[#3a2a1c] bg-[#1c140f] px-4 sm:px-5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "sheet"}
            onClick={() => onTabChange("sheet")}
            className={`-mb-px border-b-2 px-3 py-2.5 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#d4a054] ${
              activeTab === "sheet"
                ? "border-[#c45c26] text-[#f0c36a]"
                : "border-transparent text-[#b9a48a] hover:border-[#3a2a1c] hover:text-[#f3e6d0]"
            }`}
          >
            Ficha combatente
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "notes"}
            onClick={() => onTabChange("notes")}
            className={`-mb-px inline-flex items-center gap-1.5 border-b-2 px-3 py-2.5 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#d4a054] ${
              activeTab === "notes"
                ? "border-[#c45c26] text-[#f0c36a]"
                : "border-transparent text-[#b9a48a] hover:border-[#3a2a1c] hover:text-[#f3e6d0]"
            }`}
          >
            <span>Notas do mestre</span>
            {creature.privateNotes?.trim() && (
              <span
                aria-hidden="true"
                className="h-1.5 w-1.5 rounded-full bg-purple-400"
              />
            )}
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-5 sm:px-5">
          {activeTab === "sheet" && (
            <CreatureSheetView
              campaignId={campaignId}
              creature={creature}
              compactHeader={true}
              startEditing={startEditing}
              onChanged={onChanged}
            />
          )}

          {activeTab === "notes" && (
            <div className="space-y-4 text-xs">
              <section className="space-y-3 rounded-xl border border-purple-900/50 bg-purple-950/20 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-semibold text-purple-200">
                      Notas privadas da ficha (Só Mestre)
                    </h4>
                    <p className="text-[11px] text-purple-300/75">
                      Tática, adjudicação de regras, poderes narrativos e observações de combate.
                    </p>
                  </div>
                  {creature.build && (
                    <button
                      type="button"
                      onClick={() => {
                        onTabChange("sheet");
                        onStartEditSheet();
                      }}
                      className="rounded-lg border border-purple-800/60 px-2.5 py-1 text-[11px] text-purple-200 hover:bg-purple-900/30"
                    >
                      Editar notas na ficha
                    </button>
                  )}
                </div>

                {creature.privateNotes?.trim() ? (
                  <p className="whitespace-pre-wrap leading-relaxed text-purple-100">
                    {creature.privateNotes}
                  </p>
                ) : (
                  <p className="italic text-purple-300/60">
                    Nenhuma nota privada registrada nesta ficha.
                  </p>
                )}
              </section>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
