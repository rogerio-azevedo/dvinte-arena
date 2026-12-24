"use client";

import type { GmNpc } from "@/lib/game/gm-campaign/organizer";
import { NpcPortraitAvatar } from "./NpcPortraitAvatar";

interface PlayerNpcGalleryProps {
  npcs: GmNpc[];
  onZoomPortrait: (target: { name: string; titleRole?: string; url: string }) => void;
}

/**
 * Apresentação separada e mínima para jogadores:
 * exibe apenas nome, título/papel (se revelado), retrato autorizado e descrição pública.
 * Nunca exibe fichas, inventários, classes/níveis, atitudes, estados, objetivos ou segredos.
 */
export function PlayerNpcGallery({ npcs, onZoomPortrait }: PlayerNpcGalleryProps) {
  if (npcs.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-[#3a2a1c] bg-[#1b130f] p-6 text-center text-xs text-[#8f7b65]">
        Nenhum personagem revelado pelo mestre até o momento.
      </div>
    );
  }

  return (
    <div className="grid gap-3 md:grid-cols-2" aria-label="Personagens conhecidos">
      {npcs.map((npc) => (
        <article
          key={npc.id}
          className="flex items-start gap-3.5 rounded-2xl border border-[#3a2a1c] bg-[#221812] p-4 text-xs"
        >
          <NpcPortraitAvatar
            name={npc.name}
            titleRole={npc.titleRole}
            thumbUrl={npc.portraitThumbUrl}
            fullUrl={npc.portraitUrl}
            size="md"
            onZoom={onZoomPortrait}
          />
          <div className="min-w-0 flex-1 space-y-1">
            <h4 className="text-sm font-semibold text-[#f3e6d0]">{npc.name}</h4>
            {npc.titleRole && (
              <p className="text-[11px] text-[#b9a48a]">{npc.titleRole}</p>
            )}
            {npc.publicDescription ? (
              <p className="leading-relaxed text-[#d6c3a9]">{npc.publicDescription}</p>
            ) : (
              <p className="italic text-[#8f7b65]">Sem descrição pública adicional.</p>
            )}
          </div>
        </article>
      ))}
    </div>
  );
}
