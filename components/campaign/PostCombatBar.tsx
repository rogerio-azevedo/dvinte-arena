"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  getPostCombatQuizForViewer,
  getPostCombatSpec,
  postCombatInteractableAppearance,
  postCombatInteractableLabel,
  type PostCombatInteractableSpec,
  type PostCombatSense,
  type PostCombatState,
} from "@/lib/campaign/post-combat";
import type { OutOfCombatActionInput } from "@/lib/campaign/out-of-combat";
import type { CampaignSaveV1 } from "@/lib/campaign/types";
import { summarizeBuild } from "@/lib/game/build-character";
import { chebyshevSquares } from "@/lib/rules/grid";
import type { CharacterBuild, CombatState } from "@/lib/rules/types";
import { PartyResourcesPanel, type PartyCompanionReturnActions } from "./PartyResourcesPanel";

function formatMod(n: number): string {
  return n >= 0 ? `+${n}` : `−${Math.abs(n)}`;
}

export function PostCombatBar({
  save,
  combat,
  postCombat,
  builds,
  activeHeroId,
  onSelectHero,
  canSwitchHero = false,
  muted = false,
  busy = false,
  onSense,
  onSearch,
  onInteract,
  onPrepareAction,
  companionReturnActions,
  controlledHeroId = null,
  prepFeedback = null,
  prepError = null,
  onOpenCamp,
}: {
  save: CampaignSaveV1;
  combat: CombatState;
  postCombat: PostCombatState;
  builds: CharacterBuild[];
  activeHeroId: string;
  onSelectHero?: (heroId: string) => void;
  canSwitchHero?: boolean;
  muted?: boolean;
  busy?: boolean;
  onSense: (heroId: string, sense: PostCombatSense, choiceId?: string) => void;
  onSearch: (heroId: string) => void;
  onInteract: (heroId: string, interactableId: string) => void;
  onPrepareAction?: (action: OutOfCombatActionInput) => void;
  companionReturnActions?: PartyCompanionReturnActions;
  controlledHeroId?: string | null;
  prepFeedback?: string | null;
  prepError?: string | null;
  onOpenCamp?: () => void;
}) {
  const [confirming, setConfirming] = useState<{sense:PostCombatSense;occurrenceId:string} | null>(null);
  const confirmingSense = confirming?.sense ?? null;
  const [accessibleCaptions, setAccessibleCaptions] = useState(false);
  const [prepDrawerOpen, setPrepDrawerOpen] = useState(false);
  const playedOccurrenceRef = useRef<string | null>(null);

  const spec = useMemo(
    () => getPostCombatSpec(postCombat.encounterId, combat.map),
    [postCombat.encounterId, combat.map],
  );

  // Reproduz o áudio real da pista quando um novo estímulo dispara no tabuleiro
  useEffect(() => {
    const active = postCombat.activeCue;
    if (!active || muted) return;
    if (playedOccurrenceRef.current === active.occurrenceId) return;
    playedOccurrenceRef.current = active.occurrenceId;
    if (typeof Audio === "undefined") return;
    const audio = new Audio(`/audio/cues/${active.soundId}.mp3`);
    audio.volume = 0.72;
    void audio.play().catch(() => {});
  }, [postCombat.activeCue, muted]);

  const activeHero =
    builds.find((h) => h.id === activeHeroId) ?? builds[0] ?? null;
  const activeUnit = activeHero
    ? combat.combatants.find((c) => c.id === activeHero.id)
    : null;

  const skillSummary = useMemo(() => {
    if (!activeHero) return { listen: 0, spot: 0, search: 0 };
    const summary = summarizeBuild(activeHero);
    const get = (id: string) => summary.skills.find((s) => s.id === id)?.total ?? 0;
    return { listen: get("listen"), spot: get("spot"), search: get("search") };
  }, [activeHero]);

  const revealedItems = useMemo(() => {
    const revealed = new Set(postCombat.revealedInteractableIds);
    const looted = new Set(postCombat.lootedInteractableIds);
    return spec.interactables
      .filter((item) => revealed.has(item.id) && !looted.has(item.id))
      .map((item) => ({
        item,
        distance: activeUnit ? chebyshevSquares(activeUnit.position, item.position) : 99,
      }));
  }, [spec.interactables, postCombat.revealedInteractableIds, postCombat.lootedInteractableIds, activeUnit]);

  const nearbyItems = revealedItems.filter((entry) => entry.distance <= 2);
  const distantCount = revealedItems.length - nearbyItems.length;

  const activeCueSpec = useMemo(() => {
    if (!postCombat.activeCue) return null;
    return spec.cues.find((c) => c.id === postCombat.activeCue!.cueId) ?? null;
  }, [postCombat.activeCue, spec.cues]);

  const confirmingCue = useMemo(() => {
    if (!confirming) return null;
    const quiz = getPostCombatQuizForViewer(save, confirming.sense);
    return quiz?.occurrenceId === confirming.occurrenceId ? quiz : null;
  }, [confirming, save]);

  const latestEntry = postCombat.entries[postCombat.entries.length - 1] ?? null;

  function handleSenseClick(sense: PostCombatSense) {
    if (!activeHero || busy) return;
    const matched = getPostCombatQuizForViewer(save, sense);
    if (matched) {
      setConfirming({sense, occurrenceId:matched.occurrenceId});
      return;
    }
    onSense(activeHero.id, sense);
  }

  function handleConfirmOption(choiceId: string) {
    if (!activeHero || !confirmingSense || !confirmingCue) return;
    const sense = confirmingSense;
    setConfirming(null);
    onSense(activeHero.id, sense, choiceId);
  }

  function iconFor(item: PostCombatInteractableSpec): string {
    if (postCombatInteractableAppearance(item) === "chest") return "🧰";
    if (item.kind === "secret") return "🗝";
    if (item.kind === "mechanism") return "⚙";
    return "📜";
  }

  return (
    <>
      {/* Modal de confirmação rápida quando o jogador clica Ouvi/Vi durante um estímulo ativo */}
      {confirmingSense && confirmingCue && (
        <div
          role="dialog"
          aria-label="Confirmação de percepção"
          className="pointer-events-auto absolute bottom-32 left-1/2 z-50 w-[min(440px,calc(100vw-24px))] -translate-x-1/2 space-y-3 rounded-2xl border border-[#d4a054]/60 bg-[#140f0c]/95 p-4 text-xs text-[#e6d7be] shadow-2xl backdrop-blur-md"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-semibold text-[#f3e6d0]">
              {confirmingSense === "listen" ? "👂 " : "👁 "}
              {confirmingCue.prompt}
            </p>
            <button
              type="button"
              onClick={() => setConfirming(null)}
              className="rounded-full bg-[#3a2a1c] px-2 py-0.5 text-[11px] text-[#f3e6d0]"
            >
              ×
            </button>
          </div>
          <div className="grid gap-2">
            {confirmingCue.choices.map((opt) => (
              <button
                key={opt.id}
                type="button"
                disabled={busy}
                onClick={() => handleConfirmOption(opt.id)}
                className="rounded-xl border border-[#57402a] bg-[#1e1510] px-3 py-2 text-left text-xs text-[#f3e6d0] transition hover:border-[#d4a054] hover:bg-[#2a1d14] disabled:opacity-50"
              >
                {opt.label}
              </button>
            ))}
          </div>
          <p className="text-[10px] text-[#8f7b65]">
            Se confirmar o que percebeu, {activeHero?.name} rolará{" "}
            {confirmingSense === "listen"
              ? `Ouvir (${formatMod(skillSummary.listen)})`
              : `Observar (${formatMod(skillSummary.spot)})`}{" "}
            no dado 3D da mesa.
          </p>
        </div>
      )}

      {/* Drawer flutuante de preparação fora de combate (não encobre o mapa enquanto fechado) */}
      {prepDrawerOpen && onPrepareAction && (
        <div
          role="dialog"
          aria-label="Preparar grupo pós-combate"
          className="pointer-events-auto absolute bottom-24 left-1/2 z-40 max-h-[62vh] w-[min(640px,calc(100vw-24px))] -translate-x-1/2 overflow-auto rounded-2xl shadow-2xl"
        >
          <div className="mb-1 flex justify-end">
            <button
              type="button"
              onClick={() => setPrepDrawerOpen(false)}
              className="rounded-full border border-[#d4a054]/40 bg-[#1a120e]/95 px-2.5 py-0.5 text-[11px] text-[#f3e6d0]"
            >
              Fechar painel ×
            </button>
          </div>
          <PartyResourcesPanel
            save={save}
            controlledHeroId={controlledHeroId}
            busy={busy}
            compact
            lastFeedback={prepFeedback}
            error={prepError}
            onPrepareAction={onPrepareAction}
            companionReturnActions={companionReturnActions}
            onOpenCamp={onOpenCamp}
          />
        </div>
      )}

      {/* Barra inferior de exploração livre pós-combate */}
      <div className="pointer-events-none absolute inset-x-0 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-30 flex min-w-0 flex-col items-center gap-2 px-3 phone:relative phone:inset-auto phone:w-full phone:gap-1.5 phone:px-2 phone:pb-1">
        {accessibleCaptions && activeCueSpec && postCombat.activeCue && (
          <div
            role="status"
            aria-label="Legenda sensorial"
            className="pointer-events-auto max-h-[min(14dvh,5rem)] max-w-full overflow-y-auto overscroll-contain rounded-xl border border-[#d4a054]/60 bg-[#1b1410] px-3.5 py-1.5 text-center text-sm leading-relaxed text-[#ffe1a6] shadow-lg break-words sm:max-w-xl sm:text-[15px]"
          >
            Legenda sensorial: {activeCueSpec.accessibleLabel}
          </div>
        )}

        {latestEntry && (
          <div
            role="status"
            aria-label="Resultado da exploração"
            tabIndex={0}
            className="pointer-events-auto max-h-[min(25dvh,9rem)] w-fit max-w-full overflow-y-auto overscroll-contain rounded-xl border border-[#d4a054]/45 bg-[#140f0c] px-3.5 py-2 text-center text-sm leading-relaxed text-[#fff1d9] shadow-lg break-words focus-visible:outline-2 focus-visible:outline-[#f0c36a] sm:max-w-3xl sm:text-base"
          >
            {latestEntry.roll && (
              <span
                className={`mr-1.5 inline-block rounded px-1.5 py-0.5 text-xs font-semibold ${
                  latestEntry.roll.success
                    ? "bg-[#1f442a] text-[#9de6b1]"
                    : "bg-[#4a1e18] text-[#fecaca]"
                }`}
              >
                {latestEntry.roll.skillName} d20 {latestEntry.roll.d20}{" "}
                {formatMod(latestEntry.roll.bonus)} = {latestEntry.roll.total} / CD{" "}
                {latestEntry.roll.dc}
              </span>
            )}
            <span>{latestEntry.text}</span>
          </div>
        )}

        <div className="pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-1.5 rounded-2xl border border-[#d4a054]/30 bg-[#1a120e]/92 px-3 py-2 shadow-2xl backdrop-blur-md">
          {canSwitchHero && builds.length > 1 && onSelectHero && (
            <div className="mr-1 flex max-w-full flex-wrap items-center gap-1 border-r border-[#3a2a1c] pr-2">
              {builds.map((hero) => (
                <button
                  key={hero.id}
                  type="button"
                  onClick={() => onSelectHero(hero.id)}
                  className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
                    hero.id === activeHero?.id
                      ? "bg-[#c45c26] text-white"
                      : "bg-[#2a1e16] text-[#c9b79f] hover:text-[#f3e6d0]"
                  }`}
                >
                  {hero.name}
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            disabled={busy || !activeHero}
            onClick={() => handleSenseClick("listen")}
            title={`Declarar que ouviu algo (${formatMod(skillSummary.listen)} em Ouvir)`}
            className="rounded-xl border border-[#d4a054]/40 bg-[#261a12] px-3 py-1.5 text-xs font-semibold text-[#f3e6d0] transition hover:border-[#f0c36a] hover:bg-[#332217] disabled:opacity-50"
          >
            👂 Ouvi algo!{" "}
            <span className="text-[10px] text-[#d4a054]">{formatMod(skillSummary.listen)}</span>
          </button>

          <button
            type="button"
            disabled={busy || !activeHero}
            onClick={() => handleSenseClick("spot")}
            title={`Declarar que viu algo (${formatMod(skillSummary.spot)} em Observar)`}
            className="rounded-xl border border-[#d4a054]/40 bg-[#261a12] px-3 py-1.5 text-xs font-semibold text-[#f3e6d0] transition hover:border-[#f0c36a] hover:bg-[#332217] disabled:opacity-50"
          >
            👁 Vi algo!{" "}
            <span className="text-[10px] text-[#d4a054]">{formatMod(skillSummary.spot)}</span>
          </button>

          <button
            type="button"
            disabled={busy || !activeHero}
            onClick={() => activeHero && onSearch(activeHero.id)}
            title={`Vasculhar ao redor em busca de tesouros ou segredos (${formatMod(skillSummary.search)} em Procurar)`}
            className="rounded-xl border border-[#d4a054]/40 bg-[#261a12] px-3 py-1.5 text-xs font-semibold text-[#f3e6d0] transition hover:border-[#f0c36a] hover:bg-[#332217] disabled:opacity-50"
          >
            🔍 Procurar{" "}
            <span className="text-[10px] text-[#d4a054]">{formatMod(skillSummary.search)}</span>
          </button>

          {nearbyItems.map(({ item }) => (
            <button
              key={item.id}
              type="button"
              disabled={busy || !activeHero}
              onClick={() => activeHero && onInteract(activeHero.id, item.id)}
              className="rounded-xl border border-[#f0c36a] bg-[#4a2e12] px-3 py-1.5 text-xs font-semibold text-[#fff1d9] shadow transition hover:bg-[#5e3a17] disabled:opacity-50"
            >
              {iconFor(item)} {postCombatInteractableLabel(item)}
              {item.unlockCheck ? ` (${item.unlockCheck.label})` : ""}
            </button>
          ))}

          {onPrepareAction && (
            <button
              type="button"
              disabled={busy}
              onClick={() => setPrepDrawerOpen((open) => !open)}
              className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition disabled:opacity-50 ${
                prepDrawerOpen
                  ? "border-emerald-400 bg-emerald-950/80 text-emerald-100"
                  : "border-emerald-600/60 bg-[#17281e] text-[#9de6b1] hover:border-emerald-400"
              }`}
            >
              🩹 Preparar grupo
            </button>
          )}

          {onOpenCamp && (
            <button
              type="button"
              disabled={busy}
              onClick={onOpenCamp}
              className="rounded-xl border border-[#d4a054]/55 bg-[#2a1d12] px-3 py-1.5 text-xs font-semibold text-[#f0c36a] transition hover:border-[#f0c36a] disabled:opacity-50"
            >
              ⛺ Acampar
            </button>
          )}

          <button
            type="button"
            onClick={() => setAccessibleCaptions((v) => !v)}
            aria-pressed={accessibleCaptions}
            title="Ativar legendas textuais para estímulos sonoros/visuais"
            className={`rounded-xl border px-2.5 py-1.5 text-[11px] transition ${
              accessibleCaptions
                ? "border-[#9de6b1]/60 bg-[#1a3322] text-[#9de6b1]"
                : "border-[#3a2a1c] bg-[#1a120e] text-[#9e8a73] hover:text-[#e6d7be]"
            }`}
          >
            CC
          </button>
        </div>

        <p className="pointer-events-none max-w-full break-words text-center text-[11px] text-[#cbb699]">
          Clique em qualquer quadrado ou arraste {activeHero?.name ?? "seu herói"} para andar livremente
          {distantCount > 0
            ? ` · ${distantCount} ${distantCount === 1 ? "ponto de interesse visível" : "pontos de interesse visíveis"} no mapa`
            : ""}
        </p>
      </div>
    </>
  );
}
