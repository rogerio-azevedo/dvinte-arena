"use client";

import { useMemo, useState } from "react";
import type { CampaignChapter, CampaignSaveV1 } from "@/lib/campaign/types";
import { CAMPAIGN_VALDORIA, canAccessChapter, isChapterPlayable } from "@/lib/campaign/valdoria";
import { journeyProgress, latestJourney } from "@/lib/campaign/journey";

const STORY_DECISION_LABELS: Record<string, string> = {
  "mara-accepted": "Cap. 2 · Aceitou procurar Tomé",
  "mara-declined": "Cap. 2 · Seguiu direto ao Moinho",
  "tome-rescued": "Cap. 2 · Tomé resgatado no galpão",
  "copper-truce": "Cap. 3 · Trégua com os mineiros",
  "copper-force": "Cap. 3 · Forçou passagem pela ronda",
  "copper-ronda-won": "Cap. 3 · Contramestre derrotado",
  "crypt-names-kept": "Cap. 4 · Livro dos nomes preservado",
  "crypt-names-left": "Cap. 4 · Seguiu direto pelo corredor oeste",
  "crypt-inscription-understood": "Cap. 4 · Inscrição das 12 marcas decifrada",
  "bridge-route-gallery": "Cap. 5 · Rota subterrânea (Galeria das Correntes)",
  "bridge-route-blockade": "Cap. 5 · Rota direta (Posto da Ponte)",
  "bridge-brena-torch-lent": "Cap. 5 · Tocha emprestada por Brena",
  "bridge-refugees-helped": "Cap. 5 · Refugiados escoltados por Brena",
  "bridge-trail-prioritized": "Cap. 5 · Priorizou a trilha do arquivo",
  "forest-scouts-flank": "Cap. 6 · Flanqueou pela crista de raízes",
  "forest-scouts-safe": "Cap. 6 · Avançou pelo trilho firme",
  "forest-healer-rescued": "Cap. 6 · Curandeiro Nilo resgatado",
  "forest-rescue-declined": "Cap. 6 · Seguiu direto pela marca da pedra",
  "forest-rescue-abandoned": "Cap. 6 · Resgate de Nilo abandonado",
  "forest-boss-approach-ridge": "Cap. 6 · Enfrentou a Tecelã pelo terraço norte",
  "forest-boss-approach-flank": "Cap. 6 · Flanqueou o ninho pelo corredor sul",
  "forest-gorge-route-found": "Cap. 6 · Tecelã derrotada e rota da garganta descoberta",
  "gorge-bats-arch-cover": "Cap. 7 · Atravessou sob o Arco de Pedra (teto 6 m)",
  "gorge-bats-high-shelf": "Cap. 7 · Dominou o patamar e esporão ao norte",
  "gorge-runes-copied": "Cap. 7 · Copiou as doze runas com Eron",
  "gorge-runes-skipped": "Cap. 7 · Avançou pelo vão seco coberto",
  "gorge-key-purpose-found": "Cap. 7 · Sentinela vencida e concordância revelada",
  "tower-orcs-rampart": "Cap. 8 · Assaltou o pátio pela brecha da muralha",
  "tower-orcs-gate": "Cap. 8 · Avançou pelo portão principal",
  "tower-manifest-kept": "Cap. 8 · Recolheu o manifesto de Silva (selo do campanário)",
  "tower-manifest-left": "Cap. 8 · Seguiu direto à câmara do ogro",
  "tower-stone-recovered": "Cap. 8 · Racha-Pedra vencido e contrachave recuperada!",
  "aqueduct-ochre-catwalk": "Cap. 9 · Avançou pela passarela seca dos zeladores",
  "aqueduct-ochre-floor": "Cap. 9 · Cruzou a câmara pelos pilares oeste",
  "aqueduct-path-marked": "Cap. 9 · Marcou rota seca para evacuados com Tavio",
  "aqueduct-path-unmarked": "Cap. 9 · Seguiu direto ao reservatório",
  "aqueduct-tuning-slot-found": "Cap. 9 · Cubo vencido e encaixe das 12 marcas confirmado",
  "city-gate-balcony": "Cap. 10 · Segurou a barricada pela passarela dos guardas",
  "city-gate-street": "Cap. 10 · Defendeu a avenida atrás da barricada",
  "city-refuge-warned": "Cap. 10 · Avisou os refugiados no pátio com Maíra",
  "city-tower-prioritized": "Cap. 10 · Avançou direto à Praça do Campanário",
  "city-bellkeeper-testimony": "Cap. 10 · Espectro vencido e depoimento de Luan obtido",
  "bell-bronze-balcony": "Cap. 11 · Dominou a Galeria das Cordas no campanário",
  "bell-bronze-hall": "Cap. 11 · Rompeu o salão dos autômatos pelo piso principal",
  "bell-odran-heard": "Cap. 11 · Registrou o depoimento de Mestre Odran sob custódia",
  "bell-odran-secured": "Cap. 11 · Manteve Odran sob vigilância imediata",
  "abyss-shades-ridge": "Cap. 12 · Dominou o Terraço dos Alicerces e o Anel de Bronze",
  "abyss-shades-arch": "Cap. 12 · Avançou sob o Arco Antigo (teto 6 m)",
  "abyss-sealed": "Cap. 12 · Doze badaladas selaram a fenda sob Valdória",
  "abyss-truth-recorded": "Cap. 12 · Memorial aberto com a verdade e os nomes",
  "abyss-vigil-recorded": "Cap. 12 · Vigília discreta com manual confiado às famílias",
};

function defaultCoords(index: number, total: number): { x: number; y: number } {
  const t = total <= 1 ? 0.5 : index / (total - 1);
  return {
    x: Math.round(10 + t * 80),
    y: Math.round(50 + Math.sin(t * Math.PI * 2.5) * 20),
  };
}

function curvePath(a: { x: number; y: number }, b: { x: number; y: number }): string {
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const cx = mx - dy * 0.14;
  const cy = my + dx * 0.14;
  return `M ${a.x} ${a.y} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${b.x} ${b.y}`;
}

export function CampaignWorldMap({
  chapters = CAMPAIGN_VALDORIA.chapters,
  save,
  worldMapUrl = CAMPAIGN_VALDORIA.worldMapUrl,
  onSelectChapter,
  compact = false,
}: {
  chapters?: CampaignChapter[];
  save: CampaignSaveV1;
  worldMapUrl?: string;
  onSelectChapter?: (chapterId: string) => void;
  compact?: boolean;
}) {
  const [selectedId, setSelectedId] = useState<string>(save.activeChapterId);
  const [imgFailed, setImgFailed] = useState(false);

  const playableChapters = useMemo(
    () => chapters.filter((chapter) => isChapterPlayable(chapter)),
    [chapters],
  );
  const completedCount = save.completedChapterIds.length;
  const completedPlayable = playableChapters.filter((chapter) =>
    save.completedChapterIds.includes(chapter.id),
  ).length;
  const latest = latestJourney(save);

  const nodes = useMemo(
    () =>
      chapters.map((chapter, index) => {
        const coords = chapter.mapCoords ?? defaultCoords(index, chapters.length);
        const done = save.completedChapterIds.includes(chapter.id);
        const current = save.activeChapterId === chapter.id;
        const progress = journeyProgress(save, chapter.id);
        const playable = isChapterPlayable(chapter);
        const accessible = canAccessChapter(chapter, save.completedChapterIds);
        const laterStarted = Boolean(
          latest &&
            (chapters.find((c) => c.id === latest.chapterId)?.number ?? 0) > chapter.number,
        );
        return {
          chapter,
          coords,
          done,
          current,
          progress,
          playable,
          accessible,
          laterStarted,
        };
      }),
    [chapters, save, latest],
  );

  const selected =
    nodes.find((node) => node.chapter.id === selectedId) ??
    nodes.find((node) => node.current) ??
    nodes[0]!;

  const recordedDecisions = useMemo(() => {
    const events = new Set<string>();
    for (const j of Object.values(save.journeys ?? {})) {
      for (const ev of j.events) events.add(ev);
    }
    return [...events]
      .filter((ev) => STORY_DECISION_LABELS[ev])
      .map((ev) => ({ id: ev, label: STORY_DECISION_LABELS[ev]! }));
  }, [save.journeys]);

  const progressPct = Math.round(
    (completedPlayable / Math.max(1, playableChapters.length)) * 100,
  );

  return (
    <section
      aria-label="Mapa geral e progressão de Valdória"
      className="overflow-hidden rounded-2xl border border-[#d4a054]/35 bg-[#1a120e] shadow-2xl"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#3a2a1c] px-4 py-3 sm:px-5">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#c45c26]">
            Mapa Geral · Vale de Valdória
          </p>
          <h3 className="text-lg font-semibold text-[#f3e6d0]">
            Progressão da Campanha
          </h3>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <span className="rounded-full border border-[#d4a054]/35 bg-[#241912] px-3 py-1 text-[#f0c36a]">
            {completedPlayable}/{playableChapters.length} capítulos jogáveis · {completedCount}/
            {chapters.length} no arco
          </span>
          <div className="h-2 w-28 overflow-hidden rounded-full bg-[#3a2a1c]">
            <div
              className="h-full bg-gradient-to-r from-[#c45c26] to-[#f0c36a] transition-all"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      </div>

      {/* Mapa Cartográfico Interativo */}
      <div
        className={`relative w-full overflow-hidden bg-[radial-gradient(circle_at_30%_30%,#382719,#150f0b_78%)] ${
          compact ? "aspect-[16/9] max-h-[340px]" : "aspect-[16/9] min-h-[260px]"
        }`}
      >
        {worldMapUrl && !imgFailed && (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            src={worldMapUrl}
            alt="Mapa ilustrado do Vale de Valdória"
            className="h-full w-full object-cover opacity-85"
            onError={() => setImgFailed(true)}
          />
        )}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#120d0a]/85 via-transparent to-[#120d0a]/35" />

        {/* Trilhas conectando os 12 marcos */}
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-0 h-full w-full"
          aria-hidden="true"
        >
          {nodes.slice(0, -1).map((from, index) => {
            const to = nodes[index + 1]!;
            const doneLeg = from.done && (to.done || to.current || to.accessible);
            const activeLeg = from.current || to.current;
            return (
              <path
                key={`${from.chapter.id}-${to.chapter.id}`}
                d={curvePath(from.coords, to.coords)}
                fill="none"
                stroke={
                  doneLeg
                    ? "#f0c36a"
                    : activeLeg
                      ? "#e0843c"
                      : "rgba(212, 160, 84, 0.28)"
                }
                strokeWidth={doneLeg || activeLeg ? 0.65 : 0.45}
                strokeDasharray={doneLeg ? undefined : "1.8 1.2"}
                strokeLinecap="round"
              />
            );
          })}
        </svg>

        {/* Pins clicáveis dos 12 capítulos */}
        {nodes.map((node) => {
          const isSelected = selected.chapter.id === node.chapter.id;
          const pinTone = node.done
            ? "border-[#9de6b1] bg-[#1e4d2e] text-[#dff5e6]"
            : node.current
              ? "border-[#ffd88a] bg-[#c45c26] text-white ring-4 ring-[#f0c36a]/35"
              : node.accessible
                ? "border-[#f0c36a] bg-[#3a2515] text-[#f3e6d0]"
                : "border-[#5a4534]/70 bg-[#1a1410]/85 text-[#8f7b65]";

          return (
            <button
              key={node.chapter.id}
              type="button"
              onClick={() => setSelectedId(node.chapter.id)}
              aria-pressed={isSelected}
              aria-label={`Capítulo ${node.chapter.number}: ${node.chapter.title}`}
              style={{ left: `${node.coords.x}%`, top: `${node.coords.y}%` }}
              className={`group absolute -translate-x-1/2 -translate-y-1/2 focus:outline-none ${
                isSelected ? "z-20" : "z-10 hover:z-20"
              }`}
            >
              <span
                className={`flex h-7 w-7 items-center justify-center rounded-full border-2 text-[11px] font-bold shadow-lg transition-transform sm:h-8 sm:w-8 sm:text-xs ${pinTone} ${
                  isSelected ? "scale-125" : "group-hover:scale-110"
                }`}
              >
                {node.done ? "✓" : node.chapter.number}
              </span>
              <span
                className={`pointer-events-none absolute left-1/2 top-full mt-1 -translate-x-1/2 whitespace-nowrap rounded-md px-1.5 py-0.5 text-[10px] font-medium shadow-md backdrop-blur-sm transition-opacity ${
                  isSelected || node.current
                    ? "bg-[#140f0c]/95 text-[#f3e6d0] opacity-100"
                    : "bg-[#140f0c]/85 text-[#d6c3ab] opacity-0 group-hover:opacity-100 sm:opacity-85"
                }`}
              >
                {node.chapter.number}. {node.chapter.title}
              </span>
            </button>
          );
        })}

        {/* Legenda discreta no canto inferior */}
        <div className="pointer-events-none absolute bottom-2 left-3 flex flex-wrap items-center gap-2 rounded-full bg-[#120d0a]/85 px-3 py-1 text-[10px] text-[#cbb699] backdrop-blur-sm">
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-[#3ea662]" /> Concluído
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-[#c45c26]" /> Atual
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-[#f0c36a]" /> Disponível
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-[#6d5b4b]" /> Em breve
          </span>
        </div>
      </div>

      {/* Cartão de detalhes do capítulo selecionado */}
      <div className="grid gap-4 p-4 sm:grid-cols-[200px_minmax(0,1fr)] sm:items-center sm:p-5">
        <div className="relative aspect-video overflow-hidden rounded-xl border border-[#3a2a1c] bg-[#120d0a]">
          {selected.chapter.posterUrl ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={selected.chapter.posterUrl}
              alt={selected.chapter.title}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center p-3 text-center text-xs text-[#8f7b65]">
              <span className="text-lg text-[#d4a054]">Cap. {selected.chapter.number}</span>
              <span>{selected.chapter.location}</span>
            </div>
          )}
        </div>

        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded-full bg-[#2b1e15] px-2.5 py-0.5 font-semibold text-[#f0c36a]">
              Capítulo {selected.chapter.number} · {selected.chapter.location}
            </span>
            <span
              className={`rounded-full px-2.5 py-0.5 font-medium ${
                selected.done
                  ? "bg-[#1f442a] text-[#9de6b1]"
                  : selected.current
                    ? "bg-[#5c2c12] text-[#ffd8a8]"
                    : selected.accessible
                      ? "bg-[#3a2a1c] text-[#f3e6d0]"
                      : "bg-[#241c16] text-[#8f7b65]"
              }`}
            >
              {selected.done
                ? "Concluído"
                : selected.current
                  ? "Capítulo atual"
                  : selected.accessible
                    ? "Disponível"
                    : selected.playable
                      ? "Bloqueado"
                      : `Planejado · Nv ${selected.chapter.recommendedLevel}`}
            </span>
          </div>
          <h4 className="text-base font-semibold text-[#f3e6d0]">{selected.chapter.title}</h4>
          <p className="text-xs leading-5 text-[#c9b79f]">{selected.chapter.summary}</p>
          {selected.progress && (
            <p className="text-[11px] text-[#d4a054]">
              Etapas concluídas neste capítulo: {selected.progress.completedStageIds.length}
            </p>
          )}
          {onSelectChapter && selected.playable && selected.accessible && !selected.laterStarted && (
            <button
              type="button"
              onClick={() => onSelectChapter(selected.chapter.id)}
              className="mt-1 rounded-full bg-[#c45c26] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#d46b2c]"
            >
              {selected.done
                ? `Ver desfecho do Capítulo ${selected.chapter.number}`
                : selected.progress
                  ? `Retomar Capítulo ${selected.chapter.number}`
                  : `Jogar Capítulo ${selected.chapter.number}`}
            </button>
          )}
        </div>
      </div>

      {/* Linha de decisões marcantes já tomadas */}
      {recordedDecisions.length > 0 && (
        <div className="border-t border-[#3a2a1c] bg-[#140f0c]/80 px-4 py-3 sm:px-5">
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#d4a054]">
            Decisões e caminhos registrados
          </p>
          <div className="flex flex-wrap gap-1.5">
            {recordedDecisions.map((item) => (
              <span
                key={item.id}
                className="rounded-full border border-[#d4a054]/25 bg-[#221812] px-2.5 py-1 text-[11px] text-[#e6d7be]"
              >
                {item.label}
              </span>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
