"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { FEATS } from "@/lib/data/srd";
import { formatSigned } from "@/lib/game/labels";
import {
  DEFAULT_LOCAL_PARTICIPANT_ID,
  NEUTRAL_NO_ACTIONS_MESSAGE,
  NEUTRAL_NO_SIGNAL_MESSAGE,
  closeExpiredSignals,
  computeActionDc,
  confirmPerception,
  confirmPerceptionAssisted,
  emitPerceptionSignal,
  getActivePerceptionSignalView,
  getEligibleActions,
  getExplorationContext,
  getExplorationJournal,
  getPendingSignalsForCurrentLocation,
  getSkillName,
  openExplorationTarget,
  reportNoticed,
  resolveExplorationCheck,
  resolvePerceptionSkill,
  type ExplorationActionEligibility,
  type ExplorationCategory,
  type ExplorationJournalEntry,
  type ExplorationRoll,
  type ExplorationTargetSpec,
} from "@/lib/campaign/exploration";
import type { CampaignSaveV1 } from "@/lib/campaign/types";
import type { CharacterBuild } from "@/lib/rules/types";

const CATEGORY_LABEL: Record<ExplorationCategory, string> = {
  exploration: "Perícias de exploração",
  social: "Ações sociais",
  interaction: "Interações",
};

const CATEGORY_ORDER: ExplorationCategory[] = ["exploration", "social", "interaction"];
const EMPTY_CLICK_COOLDOWN_MS = 1200;
const SIGNAL_EMIT_DELAY_MS = 900;

function activeSkillFeats(hero: CharacterBuild, skillId: string): string[] {
  const names: string[] = [];
  for (const featId of hero.feats) {
    const feat = FEATS.find((item) => item.id === featId);
    if (!feat?.skillBonus) continue;
    if ("skillFocus" in feat.skillBonus) {
      if (hero.skillFocusId === skillId) names.push(`${feat.name} (+${feat.skillBonus.amount})`);
    } else if (feat.skillBonus.skills.includes(skillId)) {
      names.push(`${feat.name} (+${feat.skillBonus.amount})`);
    }
  }
  return names;
}

function playSubtleSignalTone(presentationId: string) {
  if (typeof window === "undefined") return;
  try {
    const AudioCtx =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = presentationId.includes("metal") ? "triangle" : "sine";
    osc.frequency.setValueAtTime(presentationId.includes("metal") ? 660 : 520, ctx.currentTime);
    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.045, ctx.currentTime + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.38);
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 450);
  } catch {
    // Áudio opcional: nunca falha nem bloqueia percepção se bloqueado pelo navegador.
  }
}

function targetCategories(target: ExplorationTargetSpec): ExplorationCategory {
  if (target.actions.some((action) => action.category === "social")) return "social";
  if (target.actions.some((action) => action.category === "interaction")) return "interaction";
  return "exploration";
}

function RollOutcomeCard({
  roll,
  target,
}: {
  roll: ExplorationRoll;
  target: ExplorationTargetSpec;
}) {
  const action = target.actions.find((item) => item.id === roll.actionId);
  const effect = action ? (roll.success ? action.onSuccess : action.onFailure) : null;
  const skillName = getSkillName(roll.skillId);

  return (
    <div
      className={`rounded-xl border p-3.5 text-sm ${
        roll.success
          ? "border-[#4b8a5b]/60 bg-[#172b1e] text-[#dff5e6]"
          : "border-[#7a4b35]/60 bg-[#261712] text-[#f0d8c8]"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold">
          <span aria-hidden="true">{roll.success ? "✓ " : "✕ "}</span>
          {roll.characterName} · {skillName}
        </p>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#d4a054]/40 bg-[#120d0a] px-2.5 py-0.5 text-xs font-medium text-[#f3e6d0]">
          <span>d20 {roll.d20}</span>
          <span>{formatSigned(roll.bonus)}</span>
          <span>= {roll.total}</span>
          <span className="text-[#d4a054]">· CD {roll.dc}</span>
        </span>
      </div>
      <p className="mt-1.5 text-xs font-medium uppercase tracking-[0.14em] opacity-90">
        {roll.success ? "Sucesso" : "Sem descoberta"}
      </p>
      {effect && <p className="mt-1.5 leading-6">{effect.text}</p>}
      {roll.adaptationNote && (
        <p className="mt-1.5 text-xs text-[#b9a48a]">{roll.adaptationNote}</p>
      )}
    </div>
  );
}

export function ExplorationJournalSummary({
  save,
  defaultOpen = false,
}: {
  save: CampaignSaveV1;
  defaultOpen?: boolean;
}) {
  const entries = useMemo(() => getExplorationJournal(save), [save]);
  const [expanded, setExpanded] = useState(defaultOpen);

  if (entries.length === 0) return null;

  return (
    <section
      aria-label="Diário de exploração"
      className="rounded-2xl border border-[#3a2a1c] bg-[#1a120e] p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs uppercase tracking-[0.18em] text-[#d4a054]">
            Diário de exploração
          </p>
          <p className="text-xs text-[#b9a48a]">
            {entries.length}{" "}
            {entries.length === 1 ? "registro salvo na campanha" : "registros salvos na campanha"}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setExpanded((current) => !current)}
          aria-expanded={expanded}
          className="min-h-[36px] rounded-full border border-[#d4a054]/35 bg-[#221812] px-3 py-1 text-xs text-[#d4a054] hover:border-[#d4a054]"
        >
          {expanded ? "Ocultar registros" : "Ver registros"}
        </button>
      </div>
      {expanded && (
        <ul className="mt-3 space-y-2.5">
          {entries.map((entry: ExplorationJournalEntry) => (
            <li
              key={entry.id}
              className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-3 text-xs text-[#e6d7be]"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-[#f3e6d0]">
                  <span aria-hidden="true">{entry.success ? "✓ " : "• "}</span>
                  {entry.title}
                </span>
                <span className="text-[#d4a054]">
                  {entry.characterName} · {entry.skillName} (d20 {entry.d20}{" "}
                  {formatSigned(entry.bonus)} = {entry.total} / CD {entry.dc})
                </span>
              </div>
              <p className="mt-1 leading-5 text-[#c9b79f]">{entry.text}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function currentSceneClock(): number {
  return Date.now();
}

export function CampaignExploration({
  save,
  onCommit,
  onApplyOutcome,
}: {
  save: CampaignSaveV1;
  onCommit: (transform: (current: CampaignSaveV1) => CampaignSaveV1) => void;
  onApplyOutcome: (targetId: string) => void;
}) {
  const context = useMemo(() => getExplorationContext(save), [save]);
  const [assistedMode, setAssistedMode] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);

  if (!context.location) return null;
  const locationKey = `${context.location.chapterId}:${context.location.stageId}`;

  return (
    <CampaignExplorationScene
      key={locationKey}
      locationKey={locationKey}
      save={save}
      context={context}
      assistedMode={assistedMode}
      soundEnabled={soundEnabled}
      onAssistedModeChange={setAssistedMode}
      onSoundEnabledChange={setSoundEnabled}
      onCommit={onCommit}
      onApplyOutcome={onApplyOutcome}
    />
  );
}

function CampaignExplorationScene({
  locationKey,
  save,
  context,
  assistedMode,
  soundEnabled,
  onAssistedModeChange,
  onSoundEnabledChange,
  onCommit,
  onApplyOutcome,
}: {
  locationKey: string;
  save: CampaignSaveV1;
  context: ReturnType<typeof getExplorationContext>;
  assistedMode: boolean;
  soundEnabled: boolean;
  onAssistedModeChange: (value: boolean) => void;
  onSoundEnabledChange: (value: boolean) => void;
  onCommit: (transform: (current: CampaignSaveV1) => CampaignSaveV1) => void;
  onApplyOutcome: (targetId: string) => void;
}) {
  const activeSignal = useMemo(() => getActivePerceptionSignalView(save), [save]);
  const pendingSignals = useMemo(() => getPendingSignalsForCurrentLocation(save), [save]);

  const [open, setOpen] = useState(Boolean(context.pendingRouteTargetId));
  const [selectedTargetId, setSelectedTargetId] = useState<string | null>(
    context.pendingRouteTargetId,
  );
  const [selectedActionId, setSelectedActionId] = useState<string | null>(null);
  const [selectedHeroId, setSelectedHeroId] = useState<string | null>(null);
  const [expandedBreakdownHeroId, setExpandedBreakdownHeroId] = useState<string | null>(null);
  const [showQuiz, setShowQuiz] = useState(false);
  const [liveStatus, setLiveStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const lastEmptyClickRef = useRef(0);
  const playedToneRef = useRef<string | null>(null);
  const onCommitRef = useRef(onCommit);

  useEffect(() => {
    onCommitRef.current = onCommit;
  }, [onCommit]);

  const effectiveOpen = open || Boolean(context.pendingRouteTargetId);
  const pendingSignalId = pendingSignals[0]?.id ?? null;

  // Emite sinal roteirizado discretamente quando a cena elegível está ativa e visível.
  useEffect(() => {
    if (!pendingSignalId) return;
    const timer = window.setTimeout(() => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      onCommitRef.current((current) =>
        emitPerceptionSignal(current, pendingSignalId, currentSceneClock()),
      );
    }, SIGNAL_EMIT_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [locationKey, pendingSignalId]);

  // Toca um tom muito suave opcional quando um sinal sonoro/misto abre.
  useEffect(() => {
    if (!activeSignal || activeSignal.status !== "open" || !soundEnabled) return;
    if (activeSignal.cue.kind === "visual") return;
    if (playedToneRef.current === activeSignal.occurrenceId) return;
    playedToneRef.current = activeSignal.occurrenceId;
    playSubtleSignalTone(activeSignal.cue.presentationId);
  }, [activeSignal, soundEnabled]);

  // Encerra janelas expiradas sem penalizar quem já confirmou a percepção.
  const signalExpiryTarget =
    activeSignal?.observer?.status === "noticed" &&
    activeSignal.observer.answerClosesAt !== undefined
      ? activeSignal.observer.answerClosesAt
      : activeSignal?.status === "open"
        ? activeSignal.noticeClosesAt
        : null;

  useEffect(() => {
    if (signalExpiryTarget === null) return;
    const remaining = Math.max(0, signalExpiryTarget - currentSceneClock()) + 150;
    const timer = window.setTimeout(() => {
      onCommitRef.current((current) => closeExpiredSignals(current, currentSceneClock()));
    }, remaining);
    return () => window.clearTimeout(timer);
  }, [signalExpiryTarget]);

  // Atalho de teclado X para alternar o painel Explorar (ignora campos editáveis e modificadores).
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key.toLowerCase() !== "x") return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      event.preventDefault();
      setOpen((current) => !current);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // Resolve alvo selecionado efetivo dentro dos alvos disponíveis na cena.
  const activeTarget = useMemo(() => {
    if (context.targets.length === 0) return null;
    const preferredId = context.pendingRouteTargetId ?? selectedTargetId;
    if (preferredId) {
      const found = context.targets.find((item) => item.id === preferredId);
      if (found) return found;
    }
    return context.targets[0] ?? null;
  }, [context.targets, context.pendingRouteTargetId, selectedTargetId]);

  const activeAction = useMemo(() => {
    if (!activeTarget) return null;
    if (selectedActionId) {
      const found = activeTarget.actions.find((item) => item.id === selectedActionId);
      if (found) return found;
    }
    return activeTarget.actions[0] ?? null;
  }, [activeTarget, selectedActionId]);

  // Calcula elegibilidade real por herói para a ação selecionada (usando summarizeBuild).
  const heroEligibility = useMemo(() => {
    if (!activeTarget || !activeAction) return [];
    return save.party.map((hero) => {
      const list = getEligibleActions(save, activeTarget.id, hero.id);
      const entry = list.find((item) => item.actionId === activeAction.id);
      return { hero, entry };
    });
  }, [save, activeTarget, activeAction]);

  const bestBonus = useMemo(() => {
    const eligibleTotals = heroEligibility
      .filter((item) => item.entry?.allowed && item.entry.skillTotal !== undefined)
      .map((item) => item.entry!.skillTotal!);
    return eligibleTotals.length > 0 ? Math.max(...eligibleTotals) : null;
  }, [heroEligibility]);

  const effectiveHeroId = useMemo(() => {
    if (selectedHeroId && save.party.some((hero) => hero.id === selectedHeroId)) {
      return selectedHeroId;
    }
    return save.party[0]?.id ?? null;
  }, [selectedHeroId, save.party]);

  const selectedHeroEntry: ExplorationActionEligibility | undefined = useMemo(
    () => heroEligibility.find((item) => item.hero.id === effectiveHeroId)?.entry,
    [heroEligibility, effectiveHeroId],
  );

  const activeRecord = activeTarget ? context.records[activeTarget.id] : undefined;
  const rollsList = activeRecord ? Object.values(activeRecord.rolls) : [];
  const canAnotherHeroTry = Boolean(
    activeTarget &&
      activeTarget.attemptPolicy === "once-per-hero" &&
      activeRecord &&
      !activeRecord.resolved &&
      save.party.some((hero) => !activeRecord.rolls[hero.id]),
  );

  function handleSelectTarget(targetId: string) {
    setSelectedTargetId(targetId);
    setSelectedActionId(null);
    setExpandedBreakdownHeroId(null);
    onCommit((current) => openExplorationTarget(current, targetId));
  }

  function handleToggleOpen() {
    setOpen((current) => {
      const next = !current;
      if (next && activeTarget && !context.records[activeTarget.id]) {
        onCommit((saved) => openExplorationTarget(saved, activeTarget.id));
      }
      return next;
    });
  }

  function handleRoll() {
    if (!activeTarget || !activeAction || !effectiveHeroId || !selectedHeroEntry?.allowed || busy) {
      return;
    }
    setBusy(true);
    try {
      const useSignalSkill =
        activeSignal &&
        activeSignal.targetId === activeTarget.id &&
        activeSignal.observer?.status === "confirmed";

      let rolledSummary: string | null = null;
      onCommit((current) => {
        const next = useSignalSkill
          ? resolvePerceptionSkill(current, {
              occurrenceId: activeSignal.occurrenceId,
              actorId: effectiveHeroId,
              actionId: activeAction.id,
              participantId: DEFAULT_LOCAL_PARTICIPANT_ID,
            })
          : resolveExplorationCheck(current, {
              targetId: activeTarget.id,
              actionId: activeAction.id,
              characterId: effectiveHeroId,
            });
        const record = next.exploration?.targets[activeTarget.id];
        const actorKey =
          activeTarget.attemptPolicy === "once-per-party" ? "party" : effectiveHeroId;
        const roll = record?.rolls[actorKey];
        if (roll) {
          rolledSummary = `${roll.characterName} rolou ${getSkillName(roll.skillId)}: d20 ${roll.d20} ${formatSigned(roll.bonus)} = ${roll.total} contra CD ${roll.dc}. ${roll.success ? "Sucesso." : "Sem descoberta conclusiva."}`;
        }
        return next;
      });
      if (rolledSummary) {
        setLiveStatus(rolledSummary);
      }
    } finally {
      setBusy(false);
    }
  }

  function handlePerceivedClick() {
    const now = currentSceneClock();
    const observer = activeSignal?.observer;

    if (
      !activeSignal ||
      observer?.status === "not-confirmed" ||
      observer?.status === "resolved" ||
      observer?.status === "confirmed" ||
      observer?.status === "expired"
    ) {
      if (now - lastEmptyClickRef.current < EMPTY_CLICK_COOLDOWN_MS) return;
      lastEmptyClickRef.current = now;
      setShowQuiz(false);
      setLiveStatus(NEUTRAL_NO_SIGNAL_MESSAGE);
      return;
    }

    if (assistedMode) {
      setShowQuiz(true);
      return;
    }

    if (activeSignal.status !== "open" && observer?.status !== "noticed") {
      if (now - lastEmptyClickRef.current < EMPTY_CLICK_COOLDOWN_MS) return;
      lastEmptyClickRef.current = now;
      setShowQuiz(false);
      setLiveStatus(NEUTRAL_NO_SIGNAL_MESSAGE);
      return;
    }

    if (!observer) {
      onCommit((current) =>
        reportNoticed(
          current,
          { occurrenceId: activeSignal.occurrenceId, participantId: DEFAULT_LOCAL_PARTICIPANT_ID },
          now,
        ),
      );
    }
    setShowQuiz(true);
  }

  function handleChooseOption(optionId: string) {
    if (!activeSignal) return;
    const now = currentSceneClock();
    let confirmed = false;
    onCommit((current) => {
      const next = confirmPerception(
        current,
        {
          occurrenceId: activeSignal.occurrenceId,
          optionId,
          participantId: DEFAULT_LOCAL_PARTICIPANT_ID,
        },
        now,
      );
      const status =
        next.exploration?.signals?.[activeSignal.occurrenceId]?.observers[
          DEFAULT_LOCAL_PARTICIPANT_ID
        ]?.status;
      confirmed = status === "confirmed";
      return next;
    });
    setShowQuiz(false);
    if (confirmed) {
      setOpen(true);
      setSelectedTargetId(activeSignal.targetId);
      setLiveStatus(`Você percebeu o acontecimento. Agora pode investigar no painel Explorar.`);
    } else {
      setLiveStatus("Não confirmou esse acontecimento. A cena continua.");
    }
  }

  function handleAssistedConfirm() {
    if (!activeSignal) return;
    const now = currentSceneClock();
    let confirmed = false;
    onCommit((current) => {
      const next = confirmPerceptionAssisted(
        current,
        { occurrenceId: activeSignal.occurrenceId, participantId: DEFAULT_LOCAL_PARTICIPANT_ID },
        now,
      );
      const status =
        next.exploration?.signals?.[activeSignal.occurrenceId]?.observers[
          DEFAULT_LOCAL_PARTICIPANT_ID
        ]?.status;
      confirmed = status === "confirmed";
      return next;
    });
    setShowQuiz(false);
    if (confirmed) {
      setOpen(true);
      setSelectedTargetId(activeSignal.targetId);
      setLiveStatus("Percepção confirmada em modo assistido. Agora pode investigar no painel Explorar.");
    } else {
      setLiveStatus(NEUTRAL_NO_SIGNAL_MESSAGE);
    }
  }

  const showSubtleCue = Boolean(
    activeSignal &&
      activeSignal.status === "open" &&
      !activeSignal.observer,
  );
  const showAsyncRecentOption = Boolean(
    activeSignal &&
      activeSignal.status === "closed" &&
      !activeSignal.observer,
  );
  const quizVisible = Boolean(
    activeSignal &&
      showQuiz &&
      (assistedMode || activeSignal.observer?.status === "noticed"),
  );

  const groupedTargets = CATEGORY_ORDER.map((category) => ({
    category,
    label: CATEGORY_LABEL[category],
    targets: context.targets.filter((target) => targetCategories(target) === category),
  })).filter((group) => group.targets.length > 0);

  return (
    <section
      aria-label="Exploração da cena"
      className="space-y-3 rounded-2xl border border-[#3a2a1c] bg-[#1a120e] p-4"
    >
      {/* Barra fixa e consistente: o estado visual nunca denuncia presença de segredo oculto */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleToggleOpen}
            aria-expanded={effectiveOpen}
            aria-controls="campaign-exploration-panel"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-[#d4a054]/45 bg-[#221812] px-4 py-2 text-sm font-medium text-[#f3e6d0] hover:border-[#d4a054] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d4a054]"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 20 20"
              fill="none"
              className="h-4 w-4 text-[#d4a054]"
            >
              <circle cx="9" cy="9" r="5.5" stroke="currentColor" strokeWidth="1.8" />
              <path
                d="M13.5 13.5L17 17"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
              />
            </svg>
            <span>Explorar</span>
            <kbd className="hidden rounded border border-[#57402a] bg-[#140f0c] px-1.5 py-0.5 text-[10px] text-[#b9a48a] sm:inline">
              X
            </kbd>
          </button>

          <button
            type="button"
            onClick={handlePerceivedClick}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-[#57402a] bg-[#221812] px-4 py-2 text-sm font-medium text-[#e6d7be] hover:border-[#d4a054]/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d4a054]"
          >
            <span>Percebi algo!</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs text-[#b9a48a]">
          <label className="inline-flex cursor-pointer items-center gap-1.5">
            <input
              type="checkbox"
              checked={assistedMode}
              onChange={(event) => onAssistedModeChange(event.target.checked)}
              className="h-4 w-4 accent-[#c45c26]"
            />
            <span>Confirmação assistida</span>
          </label>
          <label className="inline-flex cursor-pointer items-center gap-1.5">
            <input
              type="checkbox"
              checked={soundEnabled}
              onChange={(event) => onSoundEnabledChange(event.target.checked)}
              className="h-4 w-4 accent-[#c45c26]"
            />
            <span>Som de sinais</span>
          </label>
        </div>
      </div>

      {/* Estímulo discreto e acessível na cena (descreve apenas o estímulo, nunca a causa/segredo) */}
      {showSubtleCue && activeSignal && (
        <div
          role="note"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#57402a] bg-[#140f0c] px-3.5 py-2.5 text-xs text-[#e6d7be] motion-safe:transition-opacity"
        >
          <p className="leading-5">
            <span className="sr-only">{activeSignal.cue.accessibleDescription}</span>
            <span aria-hidden="true">{activeSignal.cue.label}</span>
          </p>
        </div>
      )}

      {/* Alternativa assíncrona no hotseat local para quem estava lendo ou pausou (§14.3) */}
      {showAsyncRecentOption && activeSignal && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#3a2a1c] bg-[#140f0c] px-3.5 py-2.5 text-xs text-[#b9a48a]">
          <span>{activeSignal.cue.label}</span>
          <button
            type="button"
            onClick={handleAssistedConfirm}
            className="min-h-[36px] rounded-full border border-[#d4a054]/40 bg-[#221812] px-3 py-1 text-xs text-[#d4a054] hover:border-[#d4a054]"
          >
            Investigar acontecimento recente
          </button>
        </div>
      )}

      {/* Painel curto de confirmação de percepção ("O que você percebeu?" ou modo assistido) */}
      {quizVisible && activeSignal && (
        <div
          role="region"
          aria-label="Confirmação de percepção"
          className="space-y-3 rounded-xl border border-[#d4a054]/40 bg-[#140f0c] p-4"
        >
          {assistedMode ? (
            <>
              <p className="text-sm font-semibold text-[#f3e6d0]">Confirmação assistida</p>
              <p className="text-xs leading-6 text-[#e6d7be]">
                {activeSignal.cue.accessibleDescription}
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleAssistedConfirm}
                  className="min-h-[44px] rounded-full bg-[#c45c26] px-4 py-2 text-xs font-semibold text-white hover:bg-[#d46b2c]"
                >
                  Confirmar que percebi
                </button>
                <button
                  type="button"
                  onClick={() => setShowQuiz(false)}
                  className="min-h-[44px] rounded-full border border-[#57402a] bg-[#221812] px-4 py-2 text-xs text-[#b9a48a]"
                >
                  Desistir
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="text-sm font-semibold text-[#f3e6d0]">{activeSignal.prompt}</p>
              <div className="grid gap-2 sm:grid-cols-2">
                {(activeSignal.observer?.options ?? []).map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => handleChooseOption(option.id)}
                    className="min-h-[44px] rounded-xl border border-[#57402a] bg-[#1a120e] px-3.5 py-2.5 text-left text-xs text-[#f3e6d0] hover:border-[#d4a054] focus-visible:outline-2 focus-visible:outline-[#d4a054]"
                  >
                    {option.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setShowQuiz(false)}
                className="min-h-[36px] rounded-full border border-[#3a2a1c] px-3 py-1 text-xs text-[#b9a48a] hover:text-[#f3e6d0]"
              >
                Desistir sem penalidade
              </button>
            </>
          )}
        </div>
      )}

      {/* Feedback acessível em aria-live */}
      <div aria-live="polite" aria-atomic="true" className={liveStatus ? "block" : "sr-only"}>
        {liveStatus && (
          <p className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] px-3.5 py-2.5 text-xs text-[#e6d7be]">
            {liveStatus}
          </p>
        )}
      </div>

      {/* Painel expansível Explorar */}
      {effectiveOpen && (
        <div
          id="campaign-exploration-panel"
          className="space-y-4 border-t border-[#3a2a1c] pt-4"
        >
          {context.targets.length === 0 ? (
            <p className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-4 text-sm text-[#c9b79f]">
              {NEUTRAL_NO_ACTIONS_MESSAGE}
            </p>
          ) : (
            <div className="space-y-4">
              {/* Lista de alvos contextuais agrupados por categoria */}
              <div className="space-y-3">
                {groupedTargets.map((group) => (
                  <div key={group.category} className="space-y-2">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#d4a054]">
                      {group.label}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {group.targets.map((target) => {
                        const rec = context.records[target.id];
                        const isSelected = activeTarget?.id === target.id;
                        const statusText = rec?.route && !rec.route.applied
                          ? "Aguardando confirmação"
                          : rec?.resolved
                            ? "Investigado"
                            : "Disponível";
                        return (
                          <button
                            key={target.id}
                            type="button"
                            onClick={() => handleSelectTarget(target.id)}
                            aria-pressed={isSelected}
                            className={`min-h-[44px] rounded-xl border px-3.5 py-2 text-left text-xs transition ${
                              isSelected
                                ? "border-[#d4a054] bg-[#2a1d14] text-[#f3e6d0]"
                                : "border-[#3a2a1c] bg-[#140f0c] text-[#e6d7be] hover:border-[#d4a054]/50"
                            }`}
                          >
                            <span className="block font-semibold">{target.label}</span>
                            <span className="mt-0.5 block text-[11px] text-[#b9a48a]">
                              {statusText}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>

              {/* Detalhes do alvo ativo */}
              {activeTarget && (
                <div className="space-y-4 rounded-2xl border border-[#3a2a1c] bg-[#140f0c] p-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="text-base font-semibold text-[#f3e6d0]">
                        {activeTarget.label}
                      </h2>
                      <span className="rounded-full border border-[#3a2a1c] bg-[#1a120e] px-2.5 py-0.5 text-[11px] text-[#b9a48a]">
                        {activeTarget.attemptPolicy === "once-per-party"
                          ? "1 tentativa para o grupo"
                          : "1 tentativa por herói"}
                      </span>
                    </div>
                    <p className="text-xs leading-6 text-[#c9b79f]">{activeTarget.intro}</p>
                  </div>

                  {/* Ações pertinentes do alvo */}
                  <div className="space-y-2">
                    <p className="text-xs font-medium text-[#d4a054]">Escolha a abordagem</p>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {activeTarget.actions.map((action) => {
                        const isSelected = activeAction?.id === action.id;
                        const skillName = getSkillName(action.skillId);
                        const dcFromRecord = activeRecord?.dcSnapshot[action.id];
                        const revealDc =
                          (action.check.kind === "dc" && Boolean(action.check.revealBefore)) ||
                          rollsList.length > 0;
                        const displayDc =
                          dcFromRecord ??
                          (action.check.kind === "dc" ? computeActionDc(action, save) : undefined);
                        return (
                          <button
                            key={action.id}
                            type="button"
                            onClick={() => setSelectedActionId(action.id)}
                            aria-pressed={isSelected}
                            className={`min-h-[44px] rounded-xl border p-3 text-left text-xs transition ${
                              isSelected
                                ? "border-[#c45c26] bg-[#241610] text-[#f3e6d0]"
                                : "border-[#3a2a1c] bg-[#1a120e] text-[#e6d7be] hover:border-[#d4a054]/50"
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-1.5">
                              <span className="font-semibold">{action.label}</span>
                              <span className="rounded-full bg-[#2a1c14] px-2 py-0.5 text-[10px] text-[#d4a054]">
                                {skillName}
                              </span>
                            </div>
                            <p className="mt-1 text-[11px] leading-5 text-[#b9a48a]">
                              {action.description}
                            </p>
                            <div className="mt-1.5 flex flex-wrap gap-2 text-[10px] text-[#c9b79f]">
                              <span>
                                {revealDc && displayDc !== undefined
                                  ? `CD ${displayDc}`
                                  : "CD oculta até tentar"}
                              </span>
                              {action.requiresTrained && (
                                <span className="text-[#f0c36a]">Exige graduação</span>
                              )}
                              {action.check.adaptationNote && (
                                <span className="text-[#d4a054]">Adaptação DVinte</span>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Aviso explícito de risco antes de rolar */}
                  {activeAction?.riskText && !activeRecord?.route && (
                    <p className="rounded-xl border border-[#8a5a2b]/60 bg-[#261a10] px-3.5 py-2.5 text-xs leading-5 text-[#f0c36a]">
                      <strong>Risco declarado:</strong> {activeAction.riskText}
                    </p>
                  )}

                  {/* Seleção de herói (destaca maior bônus sem forçar seleção) */}
                  {activeAction && !activeRecord?.resolved && !activeRecord?.route && (
                    <div className="space-y-2">
                      <p className="text-xs font-medium text-[#d4a054]">
                        Selecione o herói ({getSkillName(activeAction.skillId)})
                      </p>
                      <div className="space-y-2">
                        {heroEligibility.map(({ hero, entry }) => {
                          const isChosen = effectiveHeroId === hero.id;
                          const isBest =
                            bestBonus !== null &&
                            entry?.allowed &&
                            entry.skillTotal === bestBonus;
                          const showBreakdown = expandedBreakdownHeroId === hero.id;
                          const featTags = activeSkillFeats(hero, activeAction.skillId);

                          return (
                            <div
                              key={hero.id}
                              className={`rounded-xl border p-3 text-xs ${
                                isChosen
                                  ? "border-[#d4a054] bg-[#221812]"
                                  : "border-[#3a2a1c] bg-[#1a120e]"
                              }`}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <button
                                  type="button"
                                  onClick={() => setSelectedHeroId(hero.id)}
                                  aria-pressed={isChosen}
                                  className="min-h-[36px] flex-1 text-left"
                                >
                                  <span className="font-semibold text-[#f3e6d0]">
                                    {hero.name}
                                  </span>
                                  <span className="ml-2 text-[#d4a054]">
                                    {getSkillName(activeAction.skillId)}{" "}
                                    {entry?.skillTotal !== undefined
                                      ? formatSigned(entry.skillTotal)
                                      : "—"}
                                  </span>
                                  {isBest && (
                                    <span className="ml-2 rounded-full bg-[#22442c] px-2 py-0.5 text-[10px] font-medium text-[#9de6b1]">
                                      Maior bônus
                                    </span>
                                  )}
                                  {!entry?.allowed && entry?.reason && (
                                    <span className="ml-2 rounded-full bg-[#3d1f18] px-2 py-0.5 text-[10px] text-[#f3c3b5]">
                                      {entry.reason}
                                    </span>
                                  )}
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedBreakdownHeroId(showBreakdown ? null : hero.id)
                                  }
                                  aria-expanded={showBreakdown}
                                  className="min-h-[32px] rounded-full border border-[#3a2a1c] px-2.5 py-1 text-[11px] text-[#b9a48a] hover:border-[#d4a054]/50 hover:text-[#f3e6d0]"
                                >
                                  {showBreakdown ? "Ocultar detalhes" : "Composição"}
                                </button>
                              </div>

                              {showBreakdown && entry?.skillParts && (
                                <div className="mt-2 border-t border-[#3a2a1c] pt-2 text-[11px] text-[#b9a48a]">
                                  <p>
                                    {entry.skillParts
                                      .filter((part) => part.value !== 0)
                                      .map((part) => `${part.label} ${formatSigned(part.value)}`)
                                      .join(" · ") || "sem modificadores ativos"}
                                    {entry.ranks !== undefined ? ` (graduações: ${entry.ranks})` : ""}
                                  </p>
                                  {featTags.length > 0 && (
                                    <p className="mt-1 text-[#d4a054]">
                                      Talentos passivos: {featTags.join(", ")}
                                    </p>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      <div className="flex flex-wrap items-center gap-3 pt-1">
                        <button
                          type="button"
                          disabled={busy || !selectedHeroEntry?.allowed}
                          onClick={handleRoll}
                          className={`min-h-[44px] rounded-full px-5 py-2.5 text-sm font-semibold transition ${
                            !busy && selectedHeroEntry?.allowed
                              ? "bg-[#c45c26] text-white hover:bg-[#d46b2c]"
                              : "cursor-not-allowed border border-[#3a2a1c] bg-[#1a120e] text-[#8f7b65]"
                          }`}
                        >
                          Rolar d20
                        </button>
                        {!selectedHeroEntry?.allowed && selectedHeroEntry?.reason && (
                          <span className="text-xs text-[#e08a7a]">
                            {selectedHeroEntry.reason}
                          </span>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Resultados persistidos desta cena */}
                  {rollsList.length > 0 && (
                    <div className="space-y-2.5">
                      <p className="text-xs font-medium text-[#d4a054]">
                        Tentativas registradas neste alvo
                      </p>
                      {rollsList.map((roll) => (
                        <RollOutcomeCard
                          key={`${roll.targetId}:${roll.characterId}:${roll.rolledAt}`}
                          roll={roll}
                          target={activeTarget}
                        />
                      ))}
                      {canAnotherHeroTry && (
                        <p className="text-xs text-[#b9a48a]">
                          Outro herói do grupo ainda pode tentar este alvo.
                        </p>
                      )}
                    </div>
                  )}

                  {/* Confirmação de desfecho social pendente (ex.: Passar sem combate / Enfrentar a ronda) */}
                  {activeRecord?.route && !activeRecord.route.applied && (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#d4a054]/50 bg-[#241911] p-4">
                      <div className="space-y-1 text-xs">
                        <p className="font-semibold text-[#f3e6d0]">
                          {activeRecord.route.kind === "avoid"
                            ? "Passagem liberada pela abordagem social"
                            : "A ronda fechou a galeria para o combate"}
                        </p>
                        <p className="text-[#b9a48a]">
                          {activeRecord.route.kind === "avoid"
                            ? "Confirmar segue pelo túnel lateral sem combate e sem XP ou saque adicionais."
                            : "Confirmar inicia o encontro da ronda com checkpoint normal."}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onApplyOutcome(activeTarget.id)}
                        className="min-h-[44px] rounded-full bg-[#c45c26] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#d46b2c]"
                      >
                        {activeRecord.route.confirmLabel}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          <ExplorationJournalSummary save={save} />
        </div>
      )}
    </section>
  );
}
