import { ArenaClient } from "@/components/ArenaClient";
import { getCatalogItem } from "@/lib/data/srd";
import { currentActor } from "@/lib/rules/combat/engine";
import {
  CAMPAIGN_VALDORIA,
  FIRST_CHAPTER_ID,
  getCampaignChapter,
  getNextChapter,
  canAccessChapter,
} from "@/lib/campaign/valdoria";
import type { TableState, Play } from "./shared";
import s from "./coop.module.css";

type Props = { state: TableState; admin: boolean; play: Play; busy: boolean };
function scene(state: TableState) {
  const progress = state.progress;
  const chapter = getCampaignChapter(progress.activeChapterId)!;
  const stage = chapter.journey?.stages.find(
    (st) => st.id === progress.journeys?.[chapter.id]?.stageId,
  );
  return { chapter, stage, progress };
}
export function Journey({ state, admin, play, busy }: Props) {
  const { chapter, stage, progress } = scene(state);
  const next = getNextChapter(chapter.id);
  const complete = progress.phase === "chapter_complete";
  const campaign = CAMPAIGN_VALDORIA;
  const story =
    progress.phase === "overview"
      ? { title: campaign.title, prose: campaign.loreSummary }
      : progress.phase === "prologue"
        ? campaign.prologue
        : complete
          ? {
              title: "Capítulo concluído",
              prose: chapter.victoryResolution?.prose ?? [chapter.title],
            }
          : (stage ?? chapter.introScene);
  const ready = state.party.every((h) =>
    state.session?.participants.includes(h.ownerId!),
  );
  return (
    <>
      <small>
        Capítulo {chapter.number} · {chapter.title}
      </small>
      <h2>{story?.title ?? chapter.title}</h2>
      {story?.prose.map((p, i) => (
        <p key={i}>{p}</p>
      ))}
      {!admin ? (
        <p>Aguardando o anfitrião conduzir a história.</p>
      ) : complete ? (
        next && canAccessChapter(next, progress.completedChapterIds) ? (
          <button
            disabled={busy}
            onClick={() => play({ type: "chapter", chapterId: next.id })}
          >
            Continuar · {next.title}
          </button>
        ) : (
          <p>
            Você concluiu os capítulos disponíveis. O progresso permanece salvo.
          </p>
        )
      ) : stage?.kind === "choice" ? (
        stage.options.map((option) => (
          <button
            key={option.id}
            disabled={busy}
            onClick={() => play({ type: "choice", optionId: option.id })}
          >
            {option.label} {option.description}
          </button>
        ))
      ) : stage?.kind === "encounter" || progress.phase === "chapter_intro" ? (
        <>
          <p>
            {stage?.kind === "encounter"
              ? stage.encounter.objective
              : chapter.encounter?.objective}
          </p>
          {!ready && (
            <p>Aguarde os demais heróis ou confirme uma nova formação.</p>
          )}
          <button
            disabled={busy || !ready}
            onClick={() => play({ type: "start" })}
          >
            Iniciar combate
          </button>
          {stage?.kind === "encounter" && stage.optional && (
            <button
              className={s.muted}
              disabled={busy}
              onClick={() => play({ type: "skip" })}
            >
              Pular encontro opcional
            </button>
          )}
        </>
      ) : (
        <button disabled={busy} onClick={() => play({ type: "advance" })}>
          Avançar
        </button>
      )}
    </>
  );
}
export function Battle({
  state,
  admin,
  play,
  busy,
  exit,
}: Props & { exit: () => void }) {
  const { chapter, stage, progress } = scene(state);
  const combat = progress.activeCombat!;
  const encounter =
    stage?.kind === "encounter" ? stage.encounter : chapter.encounter;
  const unit = combat.pendingAoo
    ? combat.combatants.find((c) => c.id === combat.pendingAoo!.reactorId)
    : combat.status === "active"
      ? currentActor(combat)
      : undefined;
  const won = combat.status === "party_won";
  const canRetry = state.party.every((h) =>
    state.session?.participants.includes(h.ownerId!),
  );
  return (
    <ArenaClient
      title={encounter?.title ?? chapter.title}
      combat={combat}
      builds={state.party}
      scenePreset={
        chapter.id === FIRST_CHAPTER_ID ? "valdoria-caravan" : undefined
      }
      stage={chapter.number}
      canControl={(id) =>
        state.party.some((h) => h.id === id && h.ownerId === state.you)
      }
      busy={busy}
      onAction={(action) => play({ type: "act", action })}
      canEditBuild={() => false}
      accessibleTargets
      shell={{
        exitLabel: "Grupo",
        onExit: exit,
        stageLabel: "Cap. " + chapter.number + " · " + chapter.title,
        badge: "Cooperativo · rev. " + state.revision,
      }}
      topBanner={
        <div
          data-testid="turn"
          className="rounded-xl bg-black/80 px-4 py-1 text-sm text-amber-100"
        >
          {unit?.ownerId === state.you
            ? "Sua vez"
            : unit
              ? "Vez de " + unit.name
              : "Fim do encontro"}{" "}
          · rev. {state.revision}
        </div>
      }
      renderEndOverlay={({ presenting }) =>
        presenting || combat.status === "active" ? null : (
          <div className={s.overlay}>
            <section className={s.end}>
              <h2>{won ? "Vitória" : "Derrota"}</h2>
              <p>
                {stage?.kind === "encounter"
                  ? won
                    ? stage.victoryText
                    : stage.defeatText
                  : won
                    ? chapter.victoryResolution?.headline
                    : chapter.defeatResolution?.headline}
              </p>
              {won && (
                <p>
                  {state.reward
                    ? "Seu herói recebeu " +
                      state.reward.xp +
                      " XP" +
                      state.reward.loot
                        .map((id) => " · " + (getCatalogItem(id)?.name ?? id))
                        .join("")
                    : "Você acompanhou este encontro como reserva."}
                </p>
              )}
              {admin ? (
                won ? (
                  <button
                    disabled={busy}
                    onClick={() => play({ type: "advance" })}
                  >
                    Continuar jornada
                  </button>
                ) : (
                  <>
                    {!canRetry && (
                      <p>Aguarde todos os heróis voltarem à sessão.</p>
                    )}
                    <button
                      disabled={busy || !canRetry}
                      onClick={() => play({ type: "retry" })}
                    >
                      Tentar novamente
                    </button>
                    {stage?.kind === "encounter" && stage.optional && (
                      <button
                        disabled={busy}
                        onClick={() => play({ type: "skip" })}
                      >
                        Pular encontro opcional
                      </button>
                    )}
                  </>
                )
              ) : (
                <p>Aguardando o anfitrião.</p>
              )}
              <button className={s.muted} onClick={exit}>
                Grupo
              </button>
            </section>
          </div>
        )
      }
    />
  );
}
