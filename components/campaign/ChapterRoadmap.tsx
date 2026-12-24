"use client";

import type { CampaignChapter, CampaignSaveV1 } from "@/lib/campaign/types";
import { canAccessChapter, isChapterPlayable } from "@/lib/campaign/valdoria";
import { hasJourneyProgress, journeyProgress, latestJourney } from "@/lib/campaign/journey";
import { CampaignWorldMap } from "./CampaignWorldMap";

export function ChapterRoadmap({
  chapters,
  save,
  onPlayChapter,
  onResumeCombat,
  onViewCompletion,
}: {
  chapters: CampaignChapter[];
  save: CampaignSaveV1;
  onPlayChapter: (chapterId: string) => void;
  onResumeCombat: () => void;
  onViewCompletion: () => void;
}) {
  const ch1 = chapters[0]!;
  const ch2 = chapters[1]!;
  const remaining = chapters.slice(2);

  const ch1Done = save.completedChapterIds.includes(ch1.id);
  const ch1ActiveCombat =
    save.activeChapterId === ch1.id &&
    save.activeCombat !== null &&
    save.activeCombat.status === "active";
  const ch1Attempts = save.chapterAttempts[ch1.id] ?? 0;
  const journeyLocked = hasJourneyProgress(save);
  const latest = latestJourney(save);
  const laterStarted = Boolean(latest && latest.chapterId !== ch2.id);
  const ch2Available = canAccessChapter(ch2, save.completedChapterIds);
  const ch2Progress = journeyProgress(save, ch2.id);
  const ch2Done = save.completedChapterIds.includes(ch2.id);

  return (
    <section aria-labelledby="campaign-chapters-heading" className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="text-xs uppercase tracking-[0.22em] text-[#c45c26]">
            Estrutura da campanha · 12 capítulos
          </p>
          <h2 id="campaign-chapters-heading" className="mt-1 text-2xl font-semibold text-[#d4a054]">
            Capítulos de Valdória
          </h2>
        </div>
        <p className="text-xs text-[#b9a48a]">
          Concluídos no piloto: {save.completedChapterIds.length} / {chapters.length}
        </p>
      </div>

      {/* Mapa Geral Interativo e Progressão de Valdória */}
      <CampaignWorldMap
        chapters={chapters}
        save={save}
        onSelectChapter={(chapterId) => {
          if (chapterId === ch1.id && ch1ActiveCombat) onResumeCombat();
          else if (chapterId === ch1.id && ch1Done && !journeyLocked) onViewCompletion();
          else onPlayChapter(chapterId);
        }}
      />

      {/* Capítulo 1 — Piloto Jogável */}
      <article className="overflow-hidden rounded-2xl border border-[#c45c26]/60 bg-[#221812] shadow-xl">
        <div className="grid gap-0 md:grid-cols-[280px_minmax(0,1fr)]">
          <div className="relative aspect-video bg-[#120d0a] md:aspect-auto md:min-h-[210px]">
            {ch1.posterUrl && (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={ch1.posterUrl}
                alt={`Ilustração do Capítulo 1: ${ch1.title}`}
                className="h-full w-full object-cover"
              />
            )}
            <span className="absolute left-3 top-3 rounded-full bg-[#140f0c]/85 px-3 py-1 text-xs font-medium text-[#d4a054] backdrop-blur-sm">
              Capítulo {ch1.number} · Desafio adaptável
            </span>
          </div>

          <div className="flex flex-col justify-between gap-4 p-5 sm:p-6">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                    ch1Done
                      ? "bg-[#22442c] text-[#9de6b1]"
                      : ch1ActiveCombat
                        ? "bg-[#5c3614] text-[#f3c677]"
                        : "bg-[#c45c26]/20 text-[#f09b6c]"
                  }`}
                >
                  {ch1Done
                    ? "Concluído"
                    : ch1ActiveCombat
                      ? `Em andamento · Rodada ${save.activeCombat!.round}`
                      : "Jogável no piloto"}
                </span>
                <span className="text-xs text-[#b9a48a]">{ch1.location}</span>
                {ch1Attempts > 0 && (
                  <span className="text-xs text-[#b9a48a]">
                    · {ch1Attempts} {ch1Attempts === 1 ? "tentativa" : "tentativas"}
                  </span>
                )}
              </div>
              <h3 className="text-xl font-semibold text-[#f3e6d0]">{ch1.title}</h3>
              <p className="text-sm leading-6 text-[#b9a48a]">{ch1.summary}</p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {ch1ActiveCombat ? (
                <button
                  type="button"
                  onClick={onResumeCombat}
                  className="rounded-full bg-[#c45c26] px-5 py-2 text-sm font-semibold text-white hover:bg-[#d46b2c]"
                >
                  Retomar combate do Capítulo 1
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!isChapterPlayable(ch1) || journeyLocked || Boolean(save.settings && ch1Done)}
                  onClick={() => onPlayChapter(ch1.id)}
                  className="rounded-full bg-[#c45c26] px-5 py-2 text-sm font-semibold text-white hover:bg-[#d46b2c]"
                >
                  {ch1Done ? (save.settings ? "Capítulo 1 concluído" : "Rejogar Capítulo 1") : "Jogar Capítulo 1"}
                </button>
              )}

              {ch1Done && !journeyLocked && (
                <button
                  type="button"
                  onClick={onViewCompletion}
                  className="rounded-full border border-[#d4a054]/40 bg-[#1a120e] px-4 py-2 text-sm text-[#d4a054] hover:border-[#d4a054]"
                >
                  Ver desfecho e pista
                </button>
              )}
            </div>
          </div>
        </div>
      </article>

      {/* Capítulo 2 — Próximo Capítulo Bloqueado */}
      <article
        aria-label={`Capítulo ${ch2.number}: ${ch2.title} (${ch2Available ? "Disponível" : "Bloqueado"})`}
        className={`rounded-2xl border p-5 ${
          ch1Done
            ? "border-[#d4a054]/45 bg-[#1e1510]"
            : "border-[#3a2a1c] bg-[#1a120e]/80 opacity-85"
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-[#3a2a1c] px-2.5 py-0.5 text-xs font-medium text-[#d4a054]">
                {ch2Done ? "Concluído" : ch2Progress ? "Em andamento" : ch2Available ? "Desbloqueado" : "Próximo capítulo · Bloqueado"}
              </span>
              <span className="text-xs text-[#b9a48a]">
                Capítulo {ch2.number} · {ch2.location} · Desafio adaptável
              </span>
            </div>
            <h3 className="text-lg font-semibold text-[#f3e6d0]">{ch2.title}</h3>
            <p className="text-sm text-[#b9a48a]">{ch2.summary}</p>
            {ch1Done && ch1.victoryResolution && (
              <p className="pt-1 text-xs text-[#d4a054]">
                Pista obtida de {ch1.victoryResolution.survivorName}: {ch1.victoryResolution.nextHook}
              </p>
            )}
          </div>
          <button
            type="button"
            disabled={!ch2Available || laterStarted}
            onClick={() => onPlayChapter(ch2.id)}
            className={ch2Available ? "shrink-0 rounded-full bg-[#c45c26] px-5 py-2 text-sm font-semibold text-white" : "shrink-0 cursor-not-allowed rounded-full border border-[#3a2a1c] bg-[#140f0c] px-4 py-2 text-xs text-[#8f7b65]"}
          >
            {ch2Done ? (laterStarted ? "Capítulo 2 concluído" : "Ver desfecho do Capítulo 2") : ch2Progress ? "Retomar Capítulo 2" : ch2Available ? "Jogar Capítulo 2" : "Capítulo 2 bloqueado"}
          </button>
        </div>
      </article>

      {/* Capítulos 3 a 12 — Roteiro Declarativo */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {remaining.map((chapter) => {
          const accessible=canAccessChapter(chapter,save.completedChapterIds);
          const progress=journeyProgress(save,chapter.id);
          const done=save.completedChapterIds.includes(chapter.id);
          const newer=Boolean(latest && chapters.find(c=>c.id===latest.chapterId)!.number>chapter.number);
          return (
          <article
            key={chapter.id}
            className="flex flex-col justify-between gap-2 overflow-hidden rounded-xl border border-[#3a2a1c]/80 bg-[#1a120e]/70 opacity-85"
          >
            <div>
              {chapter.posterUrl && (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={chapter.posterUrl}
                  alt={`Ilustração do Capítulo ${chapter.number}: ${chapter.title}`}
                  className="aspect-[16/7] w-full object-cover"
                />
              )}
              <div className="p-4">
              <div className="flex items-center justify-between gap-2 text-xs text-[#8f7b65]">
                <span>
                  Cap. {chapter.number} · {isChapterPlayable(chapter) ? "Desafio adaptável" : `Nv guia ${chapter.recommendedLevel}`}
                </span>
                <span className="rounded-full border border-[#3a2a1c] px-2 py-0.5 text-[11px]">
                  {done ? "Concluído" : progress ? "Em andamento" : accessible ? "Disponível" : "Bloqueado"}
                </span>
              </div>
              <h3 className="mt-1.5 text-base font-medium text-[#e6d7be]">{chapter.title}</h3>
              <p className="mt-0.5 text-xs text-[#8f7b65]">{chapter.location}</p>
              <p className="mt-2 text-xs leading-5 text-[#b9a48a]">{chapter.summary}</p>
              </div>
            </div>
            {isChapterPlayable(chapter)&&<div className="px-4 pb-4"><button type="button" disabled={!accessible||newer} onClick={()=>onPlayChapter(chapter.id)} className={accessible&&!newer?"self-start rounded-full bg-[#c45c26] px-4 py-2 text-xs text-white":"self-start rounded-full border border-[#57402a] px-4 py-2 text-xs text-[#8f7b65]"}>{done ? (newer ? `Capítulo ${chapter.number} concluído` : `Ver desfecho do Capítulo ${chapter.number}`) : progress ? `Retomar Capítulo ${chapter.number}` : accessible ? `Jogar Capítulo ${chapter.number}` : `Capítulo ${chapter.number} bloqueado`}</button></div>}
          </article>
        );})}
      </div>
    </section>
  );
}
