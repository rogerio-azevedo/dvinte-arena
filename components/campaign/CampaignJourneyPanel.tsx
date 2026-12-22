"use client";

import { DIFFICULTIES } from "@/lib/campaign/adaptive";
import { getCatalogItem } from "@/lib/data/srd";
import type { CampaignEquipmentCommand } from "@/lib/campaign/journey";
import type { CampaignChapter, CampaignJourneyProgress, CampaignSaveV1, CampaignStage } from "@/lib/campaign/types";
import { CampaignInventory } from "./CampaignInventory";

const primary = "rounded-full bg-[#c45c26] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#d46b2c]";
const secondary = "rounded-full border border-[#d4a054]/35 bg-[#221812] px-4 py-2 text-sm text-[#d4a054]";

function QuestBadge({ progress }: { progress: CampaignJourneyProgress }) {
  if (progress.events.includes("tome-rescued")) return <p className="rounded-xl bg-[#22442c] px-4 py-3 text-sm text-[#9de6b1]">Missão opcional concluída: Tomé resgatado.</p>;
  if (progress.events.includes("mara-abandoned")) return <p className="rounded-xl bg-[#2a1d14] px-4 py-3 text-sm text-[#d4a054]">Busca por Tomé abandonada. A missão principal continua.</p>;
  if (progress.events.includes("mara-declined")) return <p className="rounded-xl bg-[#2a1d14] px-4 py-3 text-sm text-[#d4a054]">Pedido de Mara recusado. A missão principal continua.</p>;
  if (progress.events.includes("mara-accepted")) return <p className="rounded-xl bg-[#2a1d14] px-4 py-3 text-sm text-[#d4a054]">Missão opcional ativa: encontrar Tomé.</p>;
  return null;
}

export function CampaignJourneyPanel({ chapter, stage, progress, save, error, onAdvance, onChoice, onCombat, onSkip, onOverview, onEquipment }: {
  chapter: CampaignChapter; stage: CampaignStage; progress: CampaignJourneyProgress; save: CampaignSaveV1;
  error: string | null; onAdvance: () => void; onChoice: (id: string) => void; onCombat: () => void;
  onSkip: () => void; onOverview: () => void; onEquipment: (id: string, command: CampaignEquipmentCommand) => void;
}) {
  return (
    <main className="mx-auto max-w-4xl space-y-5 px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#d4a054]">
        <span>Capítulo {chapter.number} · {chapter.title} · {progress.completedStageIds.length} etapas concluídas</span>
        <span>{save.settings ? DIFFICULTIES.find(d=>d.id===save.settings?.difficulty)?.label+" · " : ""}Progresso local salvo neste navegador</span>
      </div>
      <article className="overflow-hidden rounded-3xl border border-[#d4a054]/35 bg-[#221812] shadow-xl">
        {stage.posterUrl && <img src={stage.posterUrl} alt="" className="aspect-[21/9] w-full object-cover" />}
        <div className="space-y-4 p-5 sm:p-7">
          <p className="text-xs uppercase tracking-[0.18em] text-[#c45c26]">
            {stage.kind === "choice" ? "Decisão de história" : stage.kind === "encounter" ? "Encontro tático" : stage.kind === "ending" ? "Desfecho" : "Cena narrativa"}
          </p>
          <h1 className="text-3xl font-semibold text-[#f3e6d0]">{stage.title}</h1>
          <div className="space-y-3 text-sm leading-7 text-[#e6d7be]">
            {stage.prose.map((line, index) => <p key={index}>{line}</p>)}
          </div>
          {stage.kind === "encounter" && <p className="rounded-xl border border-[#57402a] p-3 text-sm text-[#d4a054]">Objetivo: {stage.encounter.objective}</p>}
          {stage.kind === "choice" ? (
            <div className="grid gap-3 sm:grid-cols-2">{stage.options.map((option) => (
              <button key={option.id} type="button" onClick={() => onChoice(option.id)}
                className="rounded-xl border border-[#d4a054]/40 bg-[#1a120e] p-4 text-left hover:border-[#c45c26]">
                <span className="block text-sm font-semibold text-[#f3e6d0]">{option.label}</span>
                {option.description && <span className="mt-1 block text-xs text-[#b9a48a]">{option.description}</span>}
              </button>
            ))}</div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <button type="button" className={primary} onClick={stage.kind === "encounter" ? onCombat : onAdvance}>
                {stage.kind === "encounter" ? "Iniciar combate" : stage.kind === "ending" ? `Concluir Capítulo ${chapter.number}` : "Continuar história"}
              </button>
              {stage.kind === "encounter" && stage.optional && <button type="button" className={secondary} onClick={onSkip}>Abandonar missão opcional</button>}
            </div>
          )}
          <p className="text-xs text-[#8f7b65]">Cena em texto. O vídeo poderá ser acrescentado depois sem interromper a campanha.</p>
        </div>
      </article>
      {error && <p role="alert" className="rounded-xl bg-[#5c2017] px-4 py-3 text-sm text-[#f9d5c8]">{error}</p>}
      <QuestBadge progress={progress} />
      <CampaignInventory party={save.party} onChange={onEquipment} />
      <button type="button" className={secondary} onClick={onOverview}>Voltar à campanha</button>
    </main>
  );
}

export function CampaignJourneySummary({ chapter, progress, save, error, onOverview, onEquipment }: {
  chapter: CampaignChapter; progress: CampaignJourneyProgress; save: CampaignSaveV1; error: string | null;
  onOverview: () => void; onEquipment: (id: string, command: CampaignEquipmentCommand) => void;
}) {
  const rewards = Object.values(progress.rewards);
  const xp = rewards.reduce((sum, reward) => sum + reward.xpEach, 0);
  return <main className="mx-auto max-w-4xl space-y-5 px-4 py-10 sm:px-6">
    <article className="space-y-4 rounded-3xl border border-[#d4a054]/35 bg-[#221812] p-6">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#9de6b1]">Capítulo {chapter.number} concluído</p>
      <h1 className="text-2xl font-semibold text-[#f3e6d0]">A pista das minas de cobre</h1>
      <p className="text-sm leading-7 text-[#e6d7be]">O moinho está seguro. O livro de carga aponta para as antigas galerias de cobre. O próximo capítulo continuará essa jornada.</p>
      <p className="rounded-xl border border-[#57402a] p-3 text-[#d4a054]">Recompensas: +{xp} XP por herói, aplicados uma única vez às fichas locais.</p>
      <div className="grid gap-2 sm:grid-cols-2">
        {save.party.map((hero) => <div key={hero.id} className="rounded-xl bg-[#1a120e] p-3 text-sm text-[#e6d7be]">
          <span className="font-semibold">{hero.name} · Nv {hero.level} · XP {hero.xp}</span>
          <p className="mt-1 text-xs text-[#b9a48a]">{rewards.flatMap((reward) => reward.itemsByHero[hero.id] ?? []).map((id) => getCatalogItem(id)?.name ?? id).join(" · ") || "Sem itens adicionais"}</p>
        </div>)}
      </div>
    </article>
    {error && <p role="alert" className="rounded-xl bg-[#5c2017] p-3 text-sm">{error}</p>}
    <QuestBadge progress={progress} />
    <CampaignInventory party={save.party} onChange={onEquipment} />
    <section className="rounded-xl border border-[#57402a] p-4 text-[#d4a054]">
      <h2 className="font-semibold">Capítulo {chapter.number + 1}: Minas de cobre</h2>
      <p className="mt-1 text-sm text-[#b9a48a]">Próximo capítulo em desenvolvimento.</p>
      <button type="button" disabled className="mt-2 cursor-not-allowed rounded-full border border-[#57402a] px-4 py-2 text-xs text-[#8f7b65]">Capítulo {chapter.number + 1} bloqueado</button>
    </section>
    <button type="button" className={primary} onClick={onOverview}>Voltar ao mapa da campanha</button>
  </main>;
}
