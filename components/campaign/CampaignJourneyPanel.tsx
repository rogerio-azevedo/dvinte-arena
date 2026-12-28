"use client";

import { useState } from "react";
import { getNextChapter, canAccessChapter } from "@/lib/campaign/valdoria";
import { buildCampaignEpilogueVignettes } from "@/lib/campaign/ch12";
import { getCampaignStageMedia } from "@/lib/campaign/stage-media";
import { DIFFICULTIES } from "@/lib/campaign/adaptive";
import { hasPendingExplorationRoute } from "@/lib/campaign/exploration";
import { getCatalogItem } from "@/lib/data/srd";
import type { GrimoireSyncPreview } from "@/lib/campaign/grimoire-sync";
import type { OutOfCombatActionInput } from "@/lib/campaign/out-of-combat";
import type { CampaignChapter, CampaignJourneyProgress, CampaignSaveV1, CampaignStage } from "@/lib/campaign/types";
import { CampaignExploration, ExplorationJournalSummary } from "./CampaignExploration";
import { CampaignInventory, type CampaignEquipmentHandler, type CampaignTokenHandler } from "./CampaignInventory";
import { CampaignWorldMap } from "./CampaignWorldMap";
import { ChapterPathGraph } from "./ChapterPathGraph";
import { PartyResourcesPanel, type PartyCompanionReturnActions } from "./PartyResourcesPanel";
import { StoryVideoPlayer } from "./StoryVideoPlayer";

const primary = "rounded-full bg-[#c45c26] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#d46b2c]";
const secondary = "rounded-full border border-[#d4a054]/35 bg-[#221812] px-4 py-2 text-sm text-[#d4a054]";

function QuestBadge({ progress }: { progress: CampaignJourneyProgress }) {
  if (progress.events.includes("abyss-truth-recorded")) return <p className="rounded-xl bg-[#22442c] px-4 py-3 text-sm text-[#9de6b1]">Fenda selada sob doze badaladas! Memorial aberto com a verdade e os nomes registrado em Valdória.</p>;
  if (progress.events.includes("abyss-vigil-recorded")) return <p className="rounded-xl bg-[#22442c] px-4 py-3 text-sm text-[#9de6b1]">Fenda selada sob doze badaladas! Registros completos confiados aos guardiões e às famílias.</p>;
  if (progress.events.includes("abyss-sealed")) return <p className="rounded-xl bg-[#22442c] px-4 py-3 text-sm text-[#9de6b1]">Doze toques executados por Luan! A fenda sob Valdória foi fechada por completo.</p>;
  if (progress.events.includes("abyss-guardian-defeated")) return <p className="rounded-xl bg-[#22442c] px-4 py-3 text-sm text-[#9de6b1]">Guardião do Abismo derrotado! O encaixe das doze marcas está livre para fechar a fenda.</p>;
  if (progress.events.includes("abyss-shades-ridge")) return <p className="rounded-xl bg-[#2a1d14] px-4 py-3 text-sm text-[#f0c36a]">Abordagem escolhida: Terraço dos Alicerces e Anel de Bronze elevado ao norte.</p>;
  if (progress.events.includes("abyss-shades-arch")) return <p className="rounded-xl bg-[#2a1d14] px-4 py-3 text-sm text-[#d4a054]">Abordagem escolhida: Arco Antigo coberto ao sul (teto de 6 metros contra espectros).</p>;
  if (progress.events.includes("bell-odran-heard")) return <p className="rounded-xl bg-[#22442c] px-4 py-3 text-sm text-[#9de6b1]">Depoimento de Odran registrado antes da custódia. Sequência das doze badaladas confirmada.</p>;
  if (progress.events.includes("bell-odran-secured")) return <p className="rounded-xl bg-[#2a1d14] px-4 py-3 text-sm text-[#d4a054]">Odran mantido sob vigilância imediata. Luan garantiu a fórmula completa dos doze toques.</p>;
  if (progress.events.includes("bell-sineiro-defeated")) return <p className="rounded-xl bg-[#22442c] px-4 py-3 text-sm text-[#9de6b1]">Influência da 13ª nota quebrada! O acesso aos alicerces sob Valdória pode ser estabilizado.</p>;
  if (progress.events.includes("bell-bronze-balcony")) return <p className="rounded-xl bg-[#2a1d14] px-4 py-3 text-sm text-[#f0c36a]">Abordagem escolhida: Galeria das Cordas / Coro de Bronze elevado ao norte.</p>;
  if (progress.events.includes("bell-bronze-hall")) return <p className="rounded-xl bg-[#2a1d14] px-4 py-3 text-sm text-[#d4a054]">Abordagem escolhida: avanço pelo piso principal com cobertura dos pilares.</p>;
  if (progress.events.includes("city-bellkeeper-testimony")) return <p className="rounded-xl bg-[#22442c] px-4 py-3 text-sm text-[#9de6b1]">Praça do Campanário liberada! Luan revelou que Mestre Odran estudava uma décima terceira nota.</p>;
  if (progress.events.includes("city-refuge-warned")) return <p className="rounded-xl bg-[#22442c] px-4 py-3 text-sm text-[#9de6b1]">Refugiados orientados por Capitã Maíra aos abrigos (sem XP adicional). Acesso pelos Degraus do Campanário ao norte.</p>;
  if (progress.events.includes("city-tower-prioritized")) return <p className="rounded-xl bg-[#2a1d14] px-4 py-3 text-sm text-[#d4a054]">Avanço direto pela avenida principal junto à Arcada do Mercado (teto 6 m).</p>;
  if (progress.events.includes("city-gate-balcony")) return <p className="rounded-xl bg-[#2a1d14] px-4 py-3 text-sm text-[#f0c36a]">Abordagem escolhida: passarela elevada dos guardas ao norte (1,5 m).</p>;
  if (progress.events.includes("city-gate-street")) return <p className="rounded-xl bg-[#2a1d14] px-4 py-3 text-sm text-[#d4a054]">Abordagem escolhida: formação firme atrás da barricada da avenida.</p>;
  if (progress.events.includes("aqueduct-tuning-slot-found")) return <p className="rounded-xl bg-[#22442c] px-4 py-3 text-sm text-[#9de6b1]">Cubo do Reservatório dissipado! Entalhe das doze marcas confirmado e escada para Valdória aberta.</p>;
  if (progress.events.includes("aqueduct-path-marked")) return <p className="rounded-xl bg-[#22442c] px-4 py-3 text-sm text-[#9de6b1]">Rota seca marcada com carvão para Tavio (sem XP adicional). Acesso pela passarela elevada norte.</p>;
  if (progress.events.includes("aqueduct-path-unmarked")) return <p className="rounded-xl bg-[#2a1d14] px-4 py-3 text-sm text-[#d4a054]">Avanço imediato pela passarela inferior do reservatório.</p>;
  if (progress.events.includes("aqueduct-ochre-catwalk")) return <p className="rounded-xl bg-[#2a1d14] px-4 py-3 text-sm text-[#f0c36a]">Abordagem escolhida: passarela seca elevada dos zeladores ao norte (1,5 m).</p>;
  if (progress.events.includes("aqueduct-ochre-floor")) return <p className="rounded-xl bg-[#2a1d14] px-4 py-3 text-sm text-[#d4a054]">Abordagem escolhida: corredor firme pelos pilares oeste.</p>;
  if (progress.events.includes("tower-stone-recovered")) return <p className="rounded-xl bg-[#22442c] px-4 py-3 text-sm text-[#9de6b1]">Racha-Pedra derrotado! Contrachave recuperada intacta e Manual de Afinação parcial encontrado.</p>;
  if (progress.events.includes("tower-manifest-kept")) return <p className="rounded-xl bg-[#22442c] px-4 py-3 text-sm text-[#9de6b1]">Manifesto de Silva recolhido (sem XP adicional). Acesso pela Galeria de Serviço ao norte.</p>;
  if (progress.events.includes("tower-manifest-left")) return <p className="rounded-xl bg-[#2a1d14] px-4 py-3 text-sm text-[#d4a054]">Avanço direto pelas portas principais da câmara de Racha-Pedra.</p>;
  if (progress.events.includes("tower-orcs-rampart")) return <p className="rounded-xl bg-[#2a1d14] px-4 py-3 text-sm text-[#f0c36a]">Abordagem escolhida: brecha lateral junto às rampas da muralha norte.</p>;
  if (progress.events.includes("tower-orcs-gate")) return <p className="rounded-xl bg-[#2a1d14] px-4 py-3 text-sm text-[#d4a054]">Abordagem escolhida: formação pelo portão principal com cobertura dos caixotes.</p>;
  if (progress.events.includes("gorge-key-purpose-found")) return <p className="rounded-xl bg-[#22442c] px-4 py-3 text-sm text-[#9de6b1]">Sentinela da Garganta derrotada. A inscrição confirmou: o bronze mantém a vigília, a pedra mantém a concordância.</p>;
  if (progress.events.includes("gorge-runes-copied")) return <p className="rounded-xl bg-[#22442c] px-4 py-3 text-sm text-[#9de6b1]">Doze runas copiadas com Eron (sem XP adicional). Acesso pelo Terraço dos Pedreiros ao norte.</p>;
  if (progress.events.includes("gorge-runes-skipped")) return <p className="rounded-xl bg-[#2a1d14] px-4 py-3 text-sm text-[#d4a054]">Avanço direto pelo vão seco coberto ao sul (teto 6 m contra ataques aéreos).</p>;
  if (progress.events.includes("gorge-bats-arch-cover")) return <p className="rounded-xl bg-[#2a1d14] px-4 py-3 text-sm text-[#d4a054]">Abordagem escolhida: Arco de Pedra ao sul (teto 6 m limitando voo inimigo).</p>;
  if (progress.events.includes("gorge-bats-high-shelf")) return <p className="rounded-xl bg-[#2a1d14] px-4 py-3 text-sm text-[#f0c36a]">Abordagem escolhida: patamar de ardósia e esporão escalável (3 m) ao norte.</p>;
  if (progress.events.includes("forest-gorge-route-found")) return <p className="rounded-xl bg-[#22442c] px-4 py-3 text-sm text-[#9de6b1]">A Tecelã das Raízes foi derrotada. A marca na rocha aponta para o Desfiladeiro e a Torre de Racha-Pedra.</p>;
  if (progress.events.includes("forest-boss-approach-ridge")) return <p className="rounded-xl bg-[#2a1d14] px-4 py-3 text-sm text-[#f0c36a]">Abordagem escolhida: terraço elevado de raízes ao norte (vantagem de terreno alto e linha de tiro).</p>;
  if (progress.events.includes("forest-boss-approach-flank")) return <p className="rounded-xl bg-[#2a1d14] px-4 py-3 text-sm text-[#d4a054]">Abordagem escolhida: corredor firme ao sul (cobertura contra teias para interceptar ajudantes).</p>;
  if (progress.events.includes("forest-healer-rescued")) return <p className="rounded-xl bg-[#22442c] px-4 py-3 text-sm text-[#9de6b1]">Missão opcional concluída: Nilo resgatado no abrigo. Ele revelou que a carga seguiu para a Torre de Racha-Pedra.</p>;
  if (progress.events.includes("forest-rescue-abandoned")) return <p className="rounded-xl bg-[#2a1d14] px-4 py-3 text-sm text-[#d4a054]">Resgate de Nilo abandonado sem recompensa adicional. A trilha principal segue para a saída da mata.</p>;
  if (progress.events.includes("forest-rescue-declined")) return <p className="rounded-xl bg-[#2a1d14] px-4 py-3 text-sm text-[#d4a054]">Rota direta escolhida pela marca da pedra; o caminho até a garganta permanece aberto.</p>;
  if (progress.events.includes("forest-rescue-accepted")) return <p className="rounded-xl bg-[#2a1d14] px-4 py-3 text-sm text-[#d4a054]">Missão opcional ativa: liberar o abrigo do curandeiro Nilo.</p>;
  if (progress.events.includes("forest-scouts-flank")) return <p className="rounded-xl bg-[#2a1d14] px-4 py-3 text-sm text-[#f0c36a]">Flanco tático escolhido: entrada junto às rampas da crista de raízes ao norte.</p>;
  if (progress.events.includes("forest-scouts-safe")) return <p className="rounded-xl bg-[#2a1d14] px-4 py-3 text-sm text-[#d4a054]">Rota segura escolhida: formação fechada pelo trilho firme a oeste.</p>;
  if (progress.events.includes("bridge-refugees-helped")) return <p className="rounded-xl bg-[#22442c] px-4 py-3 text-sm text-[#9de6b1]">Refugiados guiados por Brena até a passagem segura. Sem XP ou saque adicionais.</p>;
  if (progress.events.includes("bridge-trail-prioritized")) return <p className="rounded-xl bg-[#2a1d14] px-4 py-3 text-sm text-[#d4a054]">Trilha priorizada; o acesso ao arquivo do capitão permanece aberto.</p>;
  if (progress.events.includes("bridge-gallery-cleared")) return <p className="rounded-xl bg-[#22442c] px-4 py-3 text-sm text-[#9de6b1]">Galeria das correntes vencida. O grupo emergiu atrás do bloqueio da ponte.</p>;
  if (progress.events.includes("bridge-gallery-retreated")) return <p className="rounded-xl bg-[#2a1d14] px-4 py-3 text-sm text-[#d4a054]">Retirada da galeria subterrânea sem recompensa. A abordagem segue pelo posto da ponte.</p>;
  if (progress.events.includes("bridge-blockade-cleared")) return <p className="rounded-xl bg-[#22442c] px-4 py-3 text-sm text-[#9de6b1]">Posto da ponte rompido. Caminho aberto para a casa do arquivo.</p>;
  if (progress.events.includes("bridge-brena-torch-lent")) return <p className="rounded-xl bg-[#2a1d14] px-4 py-3 text-sm text-[#f0c36a]">Rota subterrânea escolhida. Brena emprestou uma tocha na mochila do líder do grupo.</p>;
  if (progress.events.includes("bridge-route-gallery")) return <p className="rounded-xl bg-[#2a1d14] px-4 py-3 text-sm text-[#d4a054]">Rota escolhida: Galeria das Correntes (subterrâneo sem luz).</p>;
  if (progress.events.includes("bridge-route-blockade")) return <p className="rounded-xl bg-[#2a1d14] px-4 py-3 text-sm text-[#d4a054]">Rota escolhida: Posto da Ponte (passarela sob penumbra).</p>;
  if (progress.events.includes("bridge-camp-evaded")) return <p className="rounded-xl bg-[#22442c] px-4 py-3 text-sm text-[#9de6b1]">Vigília bem-sucedida: o grupo percebeu os batedores no acampamento e recuou até a ponte sem combate nem XP adicional.</p>;
  if (progress.events.includes("bridge-camp-cleared")) return <p className="rounded-xl bg-[#22442c] px-4 py-3 text-sm text-[#9de6b1]">Batedores derrotados no acampamento antes da travessia.</p>;
  if (progress.events.includes("crypt-names-kept")) return <p className="rounded-xl bg-[#22442c] px-4 py-3 text-sm text-[#9de6b1]">Livro dos nomes preservado para Celina. Sem XP de combate.</p>;
  if (progress.events.includes("crypt-names-left")) return <p className="rounded-xl bg-[#2a1d14] px-4 py-3 text-sm text-[#d4a054]">Pedido opcional recusado; a pista do rio permanece disponível.</p>;
  if (progress.events.includes("copper-ronda-won")) return <p className="rounded-xl bg-[#22442c] px-4 py-3 text-sm text-[#9de6b1]">Ronda derrotada. O caminho está livre.</p>;
  if (progress.events.includes("copper-ronda-bluff-succeeded")) return <p className="rounded-xl bg-[#22442c] px-4 py-3 text-sm text-[#9de6b1]">Ronda contornada por Blefar. Passagem lateral liberada sem combate nem XP adicional.</p>;
  if (progress.events.includes("copper-ronda-parley-succeeded")) return <p className="rounded-xl bg-[#22442c] px-4 py-3 text-sm text-[#9de6b1]">Passagem negociada com a ronda por Diplomacia. Sem combate nem XP adicional.</p>;
  if (progress.events.includes("copper-ronda-intimidate-succeeded")) return <p className="rounded-xl bg-[#22442c] px-4 py-3 text-sm text-[#9de6b1]">Ronda recuou diante de Intimidar. Passagem lateral liberada sem combate nem XP adicional.</p>;
  if (progress.events.includes("copper-ronda-retreated")) return <p className="rounded-xl bg-[#2a1d14] px-4 py-3 text-sm text-[#d4a054]">Ronda contornada pelo túnel lateral. Sem recompensa adicional.</p>;
  if (progress.events.includes("copper-truce")) return <p className="rounded-xl bg-[#22442c] px-4 py-3 text-sm text-[#9de6b1]">Trégua negociada. Passagem segura, sem recompensa de combate.</p>;
  if (progress.events.includes("copper-force")) return <p className="rounded-xl bg-[#2a1d14] px-4 py-3 text-sm text-[#d4a054]">Passagem pela ronda escolhida.</p>;
  if (progress.events.includes("tome-rescued")) return <p className="rounded-xl bg-[#22442c] px-4 py-3 text-sm text-[#9de6b1]">Missão opcional concluída: Tomé resgatado.</p>;
  if (progress.events.includes("mara-abandoned")) return <p className="rounded-xl bg-[#2a1d14] px-4 py-3 text-sm text-[#d4a054]">Busca por Tomé abandonada. A missão principal continua.</p>;
  if (progress.events.includes("mara-declined")) return <p className="rounded-xl bg-[#2a1d14] px-4 py-3 text-sm text-[#d4a054]">Pedido de Mara recusado. A missão principal continua.</p>;
  if (progress.events.includes("mara-accepted")) return <p className="rounded-xl bg-[#2a1d14] px-4 py-3 text-sm text-[#d4a054]">Missão opcional ativa: encontrar Tomé.</p>;
  return null;
}

function InlineStageMedia({
  title,
  videoUrl,
  posterUrl,
}: {
  title: string;
  videoUrl?: string;
  posterUrl?: string;
}) {
  const [videoFailed, setVideoFailed] = useState(false);
  const [hidden, setHidden] = useState(false);

  if (videoUrl && !videoFailed && !hidden) {
    return (
      <div className="bg-[#0c0908]">
        <div className="relative aspect-video w-full bg-black">
          <video
            key={videoUrl}
            controls
            playsInline
            preload="metadata"
            poster={posterUrl}
            aria-label={title}
            className="h-full w-full object-cover"
            onError={() => setVideoFailed(true)}
          >
            <source src={videoUrl} type="video/mp4" onError={() => setVideoFailed(true)} />
          </video>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#3a2a1c] bg-[#1a120e] px-4 py-2 text-xs text-[#b9a48a]">
          <span>Cena em vídeo · Use os controles para assistir ou siga direto para o encontro.</span>
          <button
            type="button"
            onClick={() => setHidden(true)}
            className="rounded-full border border-[#3a2a1c] bg-[#221812] px-3 py-1 text-xs text-[#d4a054] hover:border-[#d4a054]/60"
          >
            Ocultar vídeo
          </button>
        </div>
      </div>
    );
  }

  return (
    <>
      {posterUrl && (
        /* eslint-disable-next-line @next/next/no-img-element */
        <img src={posterUrl} alt={title} className="aspect-[21/9] w-full object-cover" />
      )}
      {videoUrl && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#3a2a1c] bg-[#1a120e] px-4 py-2 text-xs text-[#b9a48a]">
          <span>{videoFailed ? "Vídeo indisponível — exibindo imagem e narração em prosa." : "Vídeo oculto."}</span>
          <button
            type="button"
            onClick={() => {
              setVideoFailed(false);
              setHidden(false);
            }}
            className="rounded-full border border-[#3a2a1c] bg-[#221812] px-3 py-1 text-xs text-[#d4a054] hover:border-[#d4a054]/60"
          >
            {videoFailed ? "Tentar vídeo novamente" : "Mostrar vídeo"}
          </button>
        </div>
      )}
    </>
  );
}

export function CampaignJourneyPanel({ chapter, stage, progress, save, error, onAdvance, onChoice, onCombat, onSkip, onOverview, onEquipment, onToken, onExploreCommit, onApplyExplorationOutcome, onPrepareAction, companionReturnActions, prepFeedback, grimoireSyncPreviews, onSyncGrimoire, onRefreshGrimoirePreview, onOpenCamp, campDisabledReason }: {
  chapter: CampaignChapter; stage: CampaignStage; progress: CampaignJourneyProgress; save: CampaignSaveV1;
  error: string | null; onAdvance: () => void; onChoice: (id: string) => void; onCombat: () => void;
  onSkip: () => void; onOverview: () => void; onEquipment: CampaignEquipmentHandler; onToken?: CampaignTokenHandler;
  onExploreCommit?: (transform: (current: CampaignSaveV1) => CampaignSaveV1) => void;
  onApplyExplorationOutcome?: (targetId: string) => void;
  onPrepareAction?: (action: OutOfCombatActionInput) => void;
  companionReturnActions?: PartyCompanionReturnActions;
  prepFeedback?: string | null;
  grimoireSyncPreviews?: Record<string, GrimoireSyncPreview>;
  onSyncGrimoire?: (heroId: string, expectedSourceRevision: number) => void;
  onRefreshGrimoirePreview?: () => void;
  onOpenCamp?: () => void;
  campDisabledReason?: string | null;
}) {
  const [mapOpen, setMapOpen] = useState(false);
  const pendingSocialRoute = hasPendingExplorationRoute(save);
  const media = getCampaignStageMedia(stage, progress.events);
  if (stage.kind === "scene" && media.videoUrl && media.posterUrl) {
    return <main>
      <StoryVideoPlayer
        key={stage.id}
        media={{ videoUrl: media.videoUrl, posterUrl: media.posterUrl, title: stage.title,
          subtitle: `Capítulo ${chapter.number} · ${chapter.title}`, prose: stage.prose }}
        primaryActionLabel="Continuar história"
        skipLabel="Pular vídeo"
        onPrimaryAction={onAdvance}
        onSkip={onAdvance}
        onBack={onOverview}
        metaSlot={<>
          <p className="text-xs text-[#d4a054]">{progress.completedStageIds.length} {progress.completedStageIds.length === 1 ? "etapa concluída" : "etapas concluídas"} · Progresso local salvo neste navegador</p>
          {error && <p role="alert" className="rounded-xl bg-[#5c2017] px-4 py-3 text-sm text-[#f9d5c8]">{error}</p>}
          <QuestBadge progress={progress} />
          <PartyResourcesPanel
            save={save}
            lastFeedback={prepFeedback}
            error={error}
            onPrepareAction={onPrepareAction}
            companionReturnActions={companionReturnActions}
            grimoireSyncPreviews={grimoireSyncPreviews}
            onSyncGrimoire={onSyncGrimoire}
            onRefreshGrimoirePreview={onRefreshGrimoirePreview}
            onOpenCamp={onOpenCamp}
            campDisabledReason={campDisabledReason}
          />
          {onExploreCommit && onApplyExplorationOutcome && (
            <CampaignExploration save={save} onCommit={onExploreCommit} onApplyOutcome={onApplyExplorationOutcome} />
          )}
          <CampaignInventory party={save.party} onChange={onEquipment} onChangeToken={onToken} />
        </>}
      />
    </main>;
  }
  return (
    <main className="mx-auto max-w-4xl space-y-5 px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#d4a054]">
        <span>Capítulo {chapter.number} · {chapter.title} · {progress.completedStageIds.length} {progress.completedStageIds.length === 1 ? "etapa concluída" : "etapas concluídas"}</span>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setMapOpen((current) => !current)}
            className="rounded-full border border-[#d4a054]/40 bg-[#221812] px-3 py-1 text-xs text-[#f0c36a] hover:border-[#d4a054]"
          >
            {mapOpen ? "Ocultar mapa e trilha" : "Mapa geral e caminhos"}
          </button>
          <span>{(save.settings || chapter.number >= 3) ? DIFFICULTIES.find(d=>d.id===(save.settings?.difficulty ?? "adventurer"))?.label+" · " : ""}Progresso local salvo</span>
        </div>
      </div>
      {mapOpen && (
        <div className="space-y-4">
          <CampaignWorldMap save={save} compact />
          <ChapterPathGraph chapter={chapter} progress={progress} />
        </div>
      )}
      <article className="overflow-hidden rounded-3xl border border-[#d4a054]/35 bg-[#221812] shadow-xl">
        <InlineStageMedia
          key={`${stage.id}:${media.videoUrl ?? ""}`}
          title={stage.title}
          videoUrl={media.videoUrl}
          posterUrl={media.posterUrl}
        />
        <div className="space-y-4 p-5 sm:p-7">
          <p className="text-xs uppercase tracking-[0.18em] text-[#c45c26]">
            {stage.kind === "choice" ? "Decisão de história" : stage.kind === "encounter" ? "Encontro tático" : stage.kind === "ending" ? "Desfecho" : "Cena narrativa"}
          </p>
          <h1 className="text-3xl font-semibold text-[#f3e6d0]">{stage.title}</h1>
          <div className="space-y-3 text-sm leading-7 text-[#e6d7be]">
            {stage.prose.map((line, index) => <p key={index}>{line}</p>)}
          </div>
          {stage.id === "bridge-gallery" && progress.events.includes("bridge-brena-torch-lent") && (
            <p className="rounded-xl border border-[#d4a054]/45 bg-[#2a1d14] px-4 py-3 text-sm text-[#f0c36a]">
              🔥 <strong>Tocha de Brena recebida:</strong> guardada na mochila de{" "}
              <strong>{save.party[0]?.name ?? "líder do grupo"}</strong>. Durante o combate, clique em{" "}
              <strong>Acender Tocha</strong> na barra do tabuleiro para iluminar o breu da galeria.
            </p>
          )}
          {stage.kind === "encounter" && <p className="rounded-xl border border-[#57402a] p-3 text-sm text-[#d4a054]">Objetivo: {stage.encounter.objective}</p>}
          {stage.kind === "choice" ? (
            <div className="grid gap-3 sm:grid-cols-2">{stage.options.map((option) => (
              <button
                key={option.id}
                type="button"
                onClick={() => onChoice(option.id)}
                className="group overflow-hidden rounded-xl border border-[#d4a054]/40 bg-[#1a120e] text-left transition hover:border-[#c45c26]"
              >
                {option.imageUrl && (
                  <div className="relative aspect-[16/9] w-full overflow-hidden bg-[#120d0a]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={option.imageUrl}
                      alt={option.label}
                      className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
                    />
                    {option.routeBadge && (
                      <span className="absolute left-2.5 top-2.5 rounded-full bg-[#140f0c]/85 px-2.5 py-0.5 text-[10px] font-semibold text-[#f0c36a] backdrop-blur-sm">
                        {option.routeBadge}
                      </span>
                    )}
                  </div>
                )}
                <div className="p-4">
                  {!option.imageUrl && option.routeBadge && (
                    <span className="mb-1 inline-block rounded-full bg-[#2a1d14] px-2 py-0.5 text-[10px] font-semibold text-[#f0c36a]">
                      {option.routeBadge}
                    </span>
                  )}
                  <span className="block text-sm font-semibold text-[#f3e6d0]">{option.label}</span>
                  {option.description && <span className="mt-1 block text-xs text-[#b9a48a]">{option.description}</span>}
                </div>
              </button>
            ))}</div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={stage.kind === "encounter" && pendingSocialRoute}
                className={stage.kind === "encounter" && pendingSocialRoute ? "cursor-not-allowed rounded-full border border-[#3a2a1c] bg-[#140f0c] px-5 py-2.5 text-sm text-[#8f7b65]" : primary}
                onClick={stage.kind === "encounter" ? onCombat : onAdvance}
              >
                {stage.kind === "encounter" ? "Iniciar combate" : stage.kind === "ending" ? `Concluir Capítulo ${chapter.number}` : "Continuar história"}
              </button>
              {stage.kind === "encounter" && stage.optional && (
                <button
                  type="button"
                  disabled={pendingSocialRoute}
                  className={pendingSocialRoute ? "cursor-not-allowed rounded-full border border-[#3a2a1c] bg-[#140f0c] px-4 py-2 text-sm text-[#8f7b65]" : secondary}
                  onClick={onSkip}
                >
                  Abandonar missão opcional
                </button>
              )}
            </div>
          )}
          {stage.kind === "encounter" && pendingSocialRoute && (
            <p className="text-xs text-[#f0c36a]">
              Confirme o desfecho da abordagem social no painel Explorar abaixo para continuar.
            </p>
          )}
          {!media.videoUrl && !media.posterUrl && (
            <p className="text-xs text-[#8f7b65]">Cena em texto. O vídeo poderá ser acrescentado depois sem interromper a campanha.</p>
          )}
        </div>
      </article>
      {error && <p role="alert" className="rounded-xl bg-[#5c2017] px-4 py-3 text-sm text-[#f9d5c8]">{error}</p>}
      <QuestBadge progress={progress} />
      <PartyResourcesPanel
        save={save}
        lastFeedback={prepFeedback}
        error={error}
        onPrepareAction={onPrepareAction}
        companionReturnActions={companionReturnActions}
        grimoireSyncPreviews={grimoireSyncPreviews}
        onSyncGrimoire={onSyncGrimoire}
        onRefreshGrimoirePreview={onRefreshGrimoirePreview}
        onOpenCamp={stage.kind === "ending" ? undefined : onOpenCamp}
        campDisabledReason={campDisabledReason}
      />
      {onExploreCommit && onApplyExplorationOutcome && (
        <CampaignExploration save={save} onCommit={onExploreCommit} onApplyOutcome={onApplyExplorationOutcome} />
      )}
      <CampaignInventory party={save.party} onChange={onEquipment} onChangeToken={onToken} />
      <button type="button" className={secondary} onClick={onOverview}>Voltar à campanha</button>
    </main>
  );
}

export function CampaignJourneySummary({ chapter, progress, save, error, onOverview, onEquipment, onToken, onNext }: {
  chapter: CampaignChapter; progress: CampaignJourneyProgress; save: CampaignSaveV1; error: string | null;
  onOverview: () => void; onEquipment: CampaignEquipmentHandler; onToken?: CampaignTokenHandler; onNext: (id:string)=>void;
}) {
  const ending = chapter.journey?.stages.find(s=>s.id===progress.stageId && s.kind==="ending");
  const next = getNextChapter(chapter.id);
  const nextAvailable = canAccessChapter(next,save.completedChapterIds);
  const rewards = Object.values(progress.rewards);
  const xp = rewards.reduce((sum, reward) => sum + reward.xpEach, 0);
  const epilogueVignettes = chapter.id === "ch12-coracao-do-abismo" ? buildCampaignEpilogueVignettes(save) : [];
  return <main className="mx-auto max-w-4xl space-y-5 px-4 py-10 sm:px-6">
    <article className="space-y-4 rounded-3xl border border-[#d4a054]/35 bg-[#221812] p-6">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#9de6b1]">
        {chapter.id === "ch12-coracao-do-abismo" ? "Campanha concluída · O Último Sino de Valdória" : `Capítulo ${chapter.number} concluído`}
      </p>
      <h1 className="text-2xl font-semibold text-[#f3e6d0]">{ending?.title ?? chapter.title}</h1>
      {ending?.prose.map((line,index)=><p key={index} className="text-sm leading-7 text-[#e6d7be]">{line}</p>)}
      <p className="rounded-xl border border-[#57402a] p-3 text-[#d4a054]">Recompensas: +{xp} XP por herói, aplicados uma única vez às fichas locais.</p>
      <div className="grid gap-2 sm:grid-cols-2">
        {save.party.map((hero) => <div key={hero.id} className="rounded-xl bg-[#1a120e] p-3 text-sm text-[#e6d7be]">
          <span className="font-semibold">{hero.name} · Nv {hero.level} · XP {hero.xp}</span>
          <p className="mt-1 text-xs text-[#b9a48a]">{rewards.flatMap((reward) => reward.itemsByHero[hero.id] ?? []).map((id) => getCatalogItem(id)?.name ?? id).join(" · ") || "Sem itens adicionais"}</p>
        </div>)}
      </div>
    </article>
    {epilogueVignettes.length > 0 && (
      <section aria-label="Epílogo condicional da campanha" className="space-y-3 rounded-3xl border border-[#d4a054]/35 bg-[#1a120e] p-6">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#f0c36a]">Epílogo · Consequências da sua jornada</p>
        <div className="grid gap-3 sm:grid-cols-2">
          {epilogueVignettes.map((vignette) => (
            <div key={vignette.id} className="rounded-xl border border-[#3a2a1c] bg-[#221812] p-3.5">
              <p className="text-xs font-semibold text-[#f0c36a]">{vignette.title}</p>
              <p className="mt-1 text-xs leading-5 text-[#e6d7be]">{vignette.text}</p>
            </div>
          ))}
        </div>
      </section>
    )}
    {error && <p role="alert" className="rounded-xl bg-[#5c2017] p-3 text-sm">{error}</p>}
    <QuestBadge progress={progress} />
    <ExplorationJournalSummary save={save} />
    <CampaignInventory party={save.party} onChange={onEquipment} onChangeToken={onToken} />
    {next && <section className="rounded-xl border border-[#57402a] p-4 text-[#d4a054]">
      <h2 className="font-semibold">Capítulo {next.number}: {next.title}</h2>
      <p className="mt-1 text-sm text-[#b9a48a]">{nextAvailable ? next.summary : "Próximo capítulo em desenvolvimento."}</p>
      <button type="button" disabled={!nextAvailable} onClick={()=>onNext(next.id)} className={nextAvailable ? primary+" mt-2" : "mt-2 cursor-not-allowed rounded-full border border-[#57402a] px-4 py-2 text-xs text-[#8f7b65]"}>{nextAvailable ? `Jogar Capítulo ${next.number}` : `Capítulo ${next.number} bloqueado`}</button>
    </section>}
    <button type="button" className={primary} onClick={onOverview}>Voltar ao mapa da campanha</button>
  </main>;
}
