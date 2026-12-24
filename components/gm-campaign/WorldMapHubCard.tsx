"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { GmWorldMapPayload } from "@/lib/game/gm-campaign/world-map";
import { gmFetch } from "./client-api";

export function WorldMapHubCard({
  campaignId,
  isGm,
}: {
  campaignId: string;
  isGm: boolean;
}) {
  const [data, setData] = useState<GmWorldMapPayload | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    gmFetch<GmWorldMapPayload>(`/api/mesa/${campaignId}/world-map`)
      .then((res) => {
        if (!active) return;
        if (res && typeof res === "object" && "activeMap" in res) {
          setData(res);
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [campaignId]);

  const activeMap = data?.activeMap ?? null;
  const activeRoute = activeMap?.routes?.find((r) => r.isCurrentRoute) ?? null;
  const partyStop = activeMap?.partyState ?? null;

  return (
    <section
      aria-label="Atlas do Mundo da Campanha"
      className="flex flex-col gap-4 rounded-2xl border border-[#d4a054]/35 bg-gradient-to-br from-[#211711] via-[#19120d] to-[#121a1e] p-4 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative h-24 w-40 shrink-0 overflow-hidden rounded-xl border border-[#3a2a1c] bg-[#0c1419]">
          {activeMap ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={activeMap.imageUrl}
              alt={activeMap.name}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center gap-1 text-center text-[11px] text-[#8f7b65]">
              <span aria-hidden="true" className="text-lg text-[#d4a054]/70">
                ✦
              </span>
              <span>{loaded ? "Sem atlas" : "Carregando..."}</span>
            </div>
          )}
        </div>

        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-[#f0c36a]">
              {activeMap ? activeMap.name : "Mapa-múndi da Campanha"}
            </h3>
            {activeMap && (
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                  activeMap.status === "published"
                    ? "bg-emerald-950/70 text-emerald-200"
                    : "bg-amber-950/70 text-amber-200"
                }`}
              >
                {activeMap.status === "published"
                  ? `v${activeMap.version} · Publicado`
                  : `v${activeMap.version} · Rascunho`}
              </span>
            )}
          </div>
          <p className="max-w-xl text-xs text-[#b9a48a]">
            {activeMap
              ? `${activeMap.imageWidth}×${activeMap.imageHeight} px · ${activeMap.pinCount} ${
                  activeMap.pinCount === 1 ? "ponto marcado" : "pontos marcados"
                }${
                  isGm && activeMap.status !== "published"
                    ? " (visível apenas para o mestre até você publicar)"
                    : ""
                }`
              : isGm
                ? "Configure um mapa-múndi panorâmico exclusivo desta campanha com zoom, tela cheia e marcadores conectados aos seus locais e NPCs."
                : "O mestre ainda não publicou um mapa-múndi para esta campanha."}
          </p>
          {activeMap && (activeRoute || partyStop) && (
            <p className="max-w-xl text-[11px] text-[#d4a054]">
              {[
                partyStop
                  ? `⚑ ${partyStop.label}${partyStop.statusNote ? `: ${partyStop.statusNote}` : ""}`
                  : null,
                activeRoute ? `Rota atual: ${activeRoute.name}` : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          )}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <Link
          href={`/mesa/${campaignId}/mundo`}
          className="inline-flex items-center justify-center rounded-xl bg-[#c45c26] px-4 py-2 text-xs font-semibold text-white shadow hover:bg-[#d9692f]"
        >
          {activeMap ? "Abrir Mapa-múndi →" : isGm ? "Configurar Mapa-múndi →" : "Ver Mapa-múndi →"}
        </Link>
      </div>
    </section>
  );
}
