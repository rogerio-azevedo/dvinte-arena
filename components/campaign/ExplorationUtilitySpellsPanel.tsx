"use client";

import { useMemo, useState } from "react";
import { InteractiveRollPrompt } from "@/components/arena/InteractiveRollPrompt";
import {
  advanceExplorationDetectMagic,
  canUseExplorationUtilitySpells,
  cancelExplorationDetectMagic,
  castExplorationPurifyFood,
  castExplorationDetectPoison,
  evaluateExplorationReadMagic,
  expireExplorationUtilityRolls,
  listExplorationUtilitySpellOptions,
  projectExplorationUtilityForViewer,
  resolveExplorationUtilityRoll,
  startExplorationDetectMagic,
  startExplorationReadMagic,
  type ExplorationUtilityPendingRoll,
} from "@/lib/campaign/exploration";
import type { CampaignSaveV1 } from "@/lib/campaign/types";
import {
  INTERACTIVE_ROLL_SCHEMA_VERSION,
  type PendingRollRequest,
} from "@/lib/rules/interactive-rolls";
import type { GameCommand } from "@/lib/server/campaign/rules";

export type UtilityCoopCommand = Extract<
  GameCommand,
  | { type: "utility-detect-magic-start" }
  | { type: "utility-detect-magic-advance" }
  | { type: "utility-detect-magic-cancel" }
  | { type: "utility-read-magic-start" }
  | { type: "utility-read-magic-evaluate" }
  | { type: "utility-purify-food" }
  | { type: "utility-detect-poison" }
  | { type: "utility-resolve-roll" }
>;

export interface ExplorationUtilityCoopBridge {
  viewerUserId: string;
  serverNowMs?: number | null;
  busy?: boolean;
  onUtilityCommand: (command: UtilityCoopCommand) => void | Promise<unknown>;
  onTimeoutCheck?: () => void | Promise<unknown>;
}

const CONE_DIRECTIONS: ReadonlyArray<{ deg: number; labelPt: string; shortPt: string }> = [
  { deg: 0, labelPt: "Leste (0°)", shortPt: "Leste" },
  { deg: 90, labelPt: "Sul (90°)", shortPt: "Sul" },
  { deg: 180, labelPt: "Oeste (180°)", shortPt: "Oeste" },
  { deg: 270, labelPt: "Norte (270°)", shortPt: "Norte" },
];

const SCHOOL_LABEL_PT: Readonly<Record<string, string>> = {
  abjuration: "Abjuração",
  conjuration: "Conjuração",
  divination: "Adivinhação",
  enchantment: "Encantamento",
  evocation: "Evocação",
  illusion: "Ilusão",
  necromancy: "Necromancia",
  transmutation: "Transmutação",
  universal: "Universal",
};

function formatGameDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  if (safe < 60) return `${safe}s`;
  const mins = Math.floor(safe / 60);
  const rem = safe % 60;
  return rem > 0 ? `${mins} min ${rem}s` : `${mins} min`;
}

/**
 * Adaptador exclusivamente visual para renderizar pedidos de rolagem R1 no
 * componente canônico `<InteractiveRollPrompt>` sem alterar `interactive-rolls/types.ts`.
 * Jamais expõe `dc` quando `dcVisibility !== "public"`.
 */
function adaptUtilityRollForPrompt(roll: ExplorationUtilityPendingRoll): PendingRollRequest {
  const mappedKind: PendingRollRequest["kind"] =
    roll.kind === "save"
      ? "save"
      : roll.kind === "spell-resistance"
        ? "spell-resistance"
        : "skill";
  return {
    id: roll.id,
    version: roll.version,
    schemaVersion: INTERACTIVE_ROLL_SCHEMA_VERSION,
    kind: mappedKind,
    subkind: roll.subkind,
    actorId: roll.actorId,
    actorName: roll.actorName,
    ...(roll.authorizedOwnerUserId ? { authorizedOwnerUserId: roll.authorizedOwnerUserId } : {}),
    authorizedController: roll.authorizedController,
    dieSides: 20,
    dieCount: 1,
    bonus: roll.bonus,
    modifiers: roll.modifiers.map((m) => ({ ...m })),
    ...(roll.dc !== undefined && roll.dcVisibility === "public" ? { dc: roll.dc } : {}),
    dcVisibility: roll.dcVisibility,
    ...(roll.saveType ? { saveType: roll.saveType } : {}),
    title: roll.title,
    narrative: roll.narrative,
    createdAtMs: roll.createdAtMs,
    availableAtMs: roll.availableAtMs,
    deadlineAtMs: roll.deadlineAtMs,
    timeoutMs: roll.timeoutMs,
    visibility: roll.visibility,
    blocksTurnProgression: false,
    status: roll.status,
    ...(roll.resolutionSource ? { resolutionSource: roll.resolutionSource } : {}),
    ...(roll.resolvedAtMs !== undefined ? { resolvedAtMs: roll.resolvedAtMs } : {}),
    ...(roll.resolvedByUserId ? { resolvedByUserId: roll.resolvedByUserId } : {}),
    ...(roll.cancelReason ? { cancelReason: roll.cancelReason } : {}),
    ...(roll.result ? { result: { ...roll.result } } : {}),
    continuation: {
      kind: "exploration-skill-check",
      targetId: roll.id,
      actionId: "r1-utility-roll",
      characterId: roll.actorId,
      actorKey: roll.actorId,
      skillId: "spellcraft",
      checkKind: "dc",
      interactiveTraps: false,
      seed: 0,
    },
  };
}

export function hasExplorationUtilityPanelContent(save: CampaignSaveV1, viewerUserId?: string): boolean {
  if (!save.journeyClock) return false;
  const party = viewerUserId
    ? save.party.filter((h) => h.ownerId === viewerUserId)
    : save.party;
  if (party.some((h) => listExplorationUtilitySpellOptions(save, h.id).length > 0)) {
    return true;
  }
  const util = save.exploration?.utilitySpells;
  if (!util) return false;
  if (util.pendingRolls.length > 0 || util.resolvedRolls.length > 0) return true;
  if (Object.values(util.activeDetectMagicByHero).some((s) => s.state.active)) return true;
  if (Object.values(util.activeReadMagicByHero).some((s) => s.active)) return true;
  if (util.manualAdjudications.length > 0 || util.journal.length > 0) return true;
  return false;
}

export function ExplorationUtilitySpellsPanel({
  save,
  onCommit,
  coop,
}: {
  save: CampaignSaveV1;
  onCommit?: (transform: (current: CampaignSaveV1) => CampaignSaveV1) => void;
  coop?: ExplorationUtilityCoopBridge;
}) {
  const defaultHeroId = useMemo(() => {
    if (coop) {
      return save.party.find((h) => h.ownerId === coop.viewerUserId)?.id ?? null;
    }
    const caster = save.party.find(
      (h) => listExplorationUtilitySpellOptions(save, h.id).length > 0,
    );
    return caster?.id ?? save.party[0]?.id ?? null;
  }, [coop, save]);

  const [selectedHeroId, setSelectedHeroId] = useState<string | null>(defaultHeroId);
  const effectiveHeroId = useMemo(() => {
    if (coop) return defaultHeroId;
    if (selectedHeroId && save.party.some((h) => h.id === selectedHeroId)) {
      return selectedHeroId;
    }
    return defaultHeroId;
  }, [coop, defaultHeroId, selectedHeroId, save.party]);

  const activeHero = useMemo(
    () => save.party.find((h) => h.id === effectiveHeroId) ?? null,
    [save.party, effectiveHeroId],
  );

  const projection = useMemo(
    () =>
      projectExplorationUtilityForViewer(save, {
        viewerRole: "player",
        viewerUserId: coop?.viewerUserId ?? activeHero?.ownerId ?? null,
        viewerHeroId: effectiveHeroId,
      }),
    [save, coop?.viewerUserId, activeHero?.ownerId, effectiveHeroId],
  );

  const spellOptions = useMemo(
    () => (effectiveHeroId ? listExplorationUtilitySpellOptions(save, effectiveHeroId) : []),
    [save, effectiveHeroId],
  );

  const gate = useMemo(
    () => (effectiveHeroId ? canUseExplorationUtilitySpells(save, effectiveHeroId) : null),
    [save, effectiveHeroId],
  );

  const hasLiveFocus = Boolean(
    projection.activeDetectMagic?.active ||
      projection.activeReadMagic?.active ||
      projection.pendingRolls.length > 0,
  );
  const [open, setOpen] = useState(hasLiveFocus);
  const effectiveOpen = open || hasLiveFocus;

  const [coneFacingDeg, setConeFacingDeg] = useState<number>(
    projection.activeDetectMagic?.coneFacingDeg ?? 0,
  );
  const [selectedInscriptionId, setSelectedInscriptionId] = useState<string>("");
  const [explicitRuneConfirm, setExplicitRuneConfirm] = useState(false);
  const [selectedSupplyId, setSelectedSupplyId] = useState<string>("");
  const [selectedPoisonTargetId,setSelectedPoisonTargetId]=useState("");
  const [allowPartialVolume, setAllowPartialVolume] = useState(true);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [localBusy, setLocalBusy] = useState(false);

  const effectiveInscriptionId = useMemo(() => {
    if (
      selectedInscriptionId &&
      projection.readableInscriptions.some((i) => i.inscriptionId === selectedInscriptionId)
    ) {
      return selectedInscriptionId;
    }
    return projection.readableInscriptions[0]?.inscriptionId ?? "";
  }, [selectedInscriptionId, projection.readableInscriptions]);

  const effectiveSupplyId = useMemo(() => {
    if (
      selectedSupplyId &&
      projection.purifyTargets.some((t) => t.targetId === selectedSupplyId)
    ) {
      return selectedSupplyId;
    }
    return projection.purifyTargets[0]?.targetId ?? "";
  }, [selectedSupplyId, projection.purifyTargets]);

  const selectedInscription = projection.readableInscriptions.find(
    (i) => i.inscriptionId === effectiveInscriptionId,
  );
  const selectedSupply = projection.purifyTargets.find(
    (t) => t.targetId === effectiveSupplyId,
  );

  const detectOpt = spellOptions.find((o) => o.spellId === "detect-magic");
  const readOpt = spellOptions.find((o) => o.spellId === "read-magic");
  const purifyOpt = spellOptions.find((o) => o.spellId === "purify-food-and-drink");
  const poisonOpt=spellOptions.find(o=>o.spellId==="detect-poison");
  const poisonTarget=projection.purifyTargets.find(t=>t.targetId===selectedPoisonTargetId);

  const adaptedPendingRolls = useMemo(
    () => projection.pendingRolls.map(adaptUtilityRollForPrompt),
    [projection.pendingRolls],
  );
  const adaptedResolvedRolls = useMemo(
    () => projection.resolvedRolls.slice(-4).map(adaptUtilityRollForPrompt),
    [projection.resolvedRolls],
  );

  if (!hasExplorationUtilityPanelContent(save, coop?.viewerUserId)) {
    return null;
  }

  const busy = localBusy || Boolean(coop?.busy);

  async function runSoloOrCoop(
    coopCommand: UtilityCoopCommand,
    soloTransform: (current: CampaignSaveV1) => CampaignSaveV1,
    successHint?: string,
  ) {
    setFeedback(null);
    setLocalBusy(true);
    try {
      if (coop) {
        await coop.onUtilityCommand(coopCommand);
      } else if (onCommit) {
        onCommit((current) => soloTransform(current));
      }
      if (successHint) setFeedback(successHint);
    } catch (err) {
      setFeedback(
        err instanceof Error && err.message
          ? err.message
          : "Não foi possível executar a magia utilitária agora.",
      );
    } finally {
      setLocalBusy(false);
    }
  }

  const dm = projection.activeDetectMagic;
  const rm = projection.activeReadMagic;

  return (
    <section
      aria-label="Magias utilitárias de exploração"
      className="space-y-3 rounded-2xl border border-[#3a2a1c] bg-[#16100c] p-4"
    >
      {(adaptedPendingRolls.length > 0 || adaptedResolvedRolls.length > 0) && (
        <InteractiveRollPrompt
          standalonePending={adaptedPendingRolls}
          standaloneRecentResolved={adaptedResolvedRolls}
          serverNowMs={coop?.serverNowMs ?? null}
          canResolveRequest={(req) => {
            if (!coop) return true;
            if (req.authorizedOwnerUserId) return req.authorizedOwnerUserId === coop.viewerUserId;
            const ownerHero = save.party.find((h) => h.id === req.actorId);
            return ownerHero?.ownerId === coop.viewerUserId;
          }}
          onResolveRoll={(req) => {
            void runSoloOrCoop(
              {
                type: "utility-resolve-roll",
                rollRequestId: req.id,
                expectedRollVersion: req.version,
              },
              (current) =>
                resolveExplorationUtilityRoll(current, {
                  rollRequestId: req.id,
                  requesterUserId: activeHero?.ownerId,
                  expectedRollVersion: req.version,
                  source: "manual",
                  nowMs: Date.now(),
                }),
            );
          }}
          onTimeoutCheck={() => {
            if (coop) {
              void coop.onTimeoutCheck?.();
              return;
            }
            if (!onCommit) return;
            onCommit((current) => expireExplorationUtilityRolls(current, Date.now()).save);
          }}
          busy={busy}
        />
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setOpen((cur) => !cur)}
          aria-expanded={effectiveOpen}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-[#d4a054]/50 bg-[#221710] px-4 py-2 text-sm font-semibold text-[#f3e6d0] hover:border-[#d4a054]"
        >
          <span>Magias Utilitárias (Exploração)</span>
          <span className="rounded-full bg-[#3a2a1c] px-2 py-0.5 text-[11px] font-medium text-[#d4a054]">
            {spellOptions.length} disp.
          </span>
          <span aria-hidden="true" className="text-xs text-[#d4a054]">
            {effectiveOpen ? "▴" : "▾"}
          </span>
        </button>

        <div className="flex flex-wrap items-center gap-2 text-xs text-[#b9a48a]">
          {save.journeyClock && (
            <span className="rounded-full border border-[#3a2a1c] bg-[#120c09] px-2.5 py-1 text-[#f3e6d0]">
              Relógio oficial: {formatGameDuration(save.journeyClock.elapsedSeconds)}
            </span>
          )}
          {dm?.active && (
            <span className="rounded-full border border-sky-500/40 bg-sky-950/60 px-2.5 py-1 text-sky-200">
              Detectar Magia · {dm.studyRound}ª rod. ({formatGameDuration(dm.remainingSeconds)})
            </span>
          )}
          {rm?.active && (
            <span className="rounded-full border border-amber-500/40 bg-amber-950/60 px-2.5 py-1 text-amber-200">
              Ler Magias · {formatGameDuration(rm.remainingSeconds)}
            </span>
          )}
        </div>
      </div>

      {effectiveOpen && (
        <div className="space-y-4 pt-1">
          <p className="text-xs leading-5 text-[#8f7b65]">
            Exploração SRD 3.5 com origem espacial e relógio oficial do host (sem promoção de
            catálogo antes da integração serial completa).
          </p>

          {!coop && save.party.length > 1 && (
            <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Selecionar conjurador">
              <span className="text-xs font-medium text-[#d4a054]">Conjurador:</span>
              {save.party.map((hero) => {
                const selected = hero.id === effectiveHeroId;
                return (
                  <button
                    key={hero.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => {
                      setSelectedHeroId(hero.id);
                      setFeedback(null);
                    }}
                    className={`min-h-[36px] rounded-full border px-3 py-1 text-xs font-medium transition ${
                      selected
                        ? "border-[#d4a054] bg-[#2c1f15] text-[#f3e6d0]"
                        : "border-[#3a2a1c] bg-[#120d0a] text-[#b9a48a] hover:border-[#d4a054]/50"
                    }`}
                  >
                    {hero.name}
                  </button>
                );
              })}
            </div>
          )}

          {gate && !gate.allowed && (
            <div
              role="status"
              className="rounded-xl border border-amber-500/40 bg-amber-950/30 p-3 text-xs text-amber-200"
            >
              {gate.reasonPt}
            </div>
          )}

          {feedback && (
            <div
              role="status"
              className="rounded-xl border border-[#d4a054]/40 bg-[#221710] p-3 text-xs text-[#f3e6d0]"
            >
              {feedback}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
            {/* 1. Detectar Magia */}
            <article className="flex flex-col justify-between space-y-3 rounded-xl border border-[#3a2a1c] bg-[#120c09] p-3.5">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <h3 className="text-sm font-semibold text-[#f3e6d0]">Detectar Magia</h3>
                  <span className="rounded-full bg-[#241911] px-2 py-0.5 text-[11px] text-[#d4a054]">
                    {detectOpt ? detectOpt.costLabelPt : "Não preparada"}
                  </span>
                </div>
                <p className="text-xs leading-5 text-[#b9a48a]">
                  Cone de 60 pés a partir da posição oficial da cena/ator (1ª–3ª rodadas de
                  concentração; +6s/rodada).
                </p>

                <div className="space-y-1.5">
                  <span className="block text-[11px] font-medium uppercase tracking-[0.12em] text-[#8f7b65]">
                    Direção do cone
                  </span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {CONE_DIRECTIONS.map((dir) => (
                      <button
                        key={dir.deg}
                        type="button"
                        aria-pressed={coneFacingDeg === dir.deg}
                        onClick={() => setConeFacingDeg(dir.deg)}
                        className={`min-h-[36px] rounded-lg border px-2 py-1 text-xs font-medium transition ${
                          coneFacingDeg === dir.deg
                            ? "border-[#d4a054] bg-[#2a1d13] text-[#f3e6d0]"
                            : "border-[#3a2a1c] bg-[#17100c] text-[#b9a48a] hover:border-[#d4a054]/40"
                        }`}
                      >
                        {dir.labelPt}
                      </button>
                    ))}
                  </div>
                </div>

                {dm && (
                  <div className="space-y-1.5 rounded-lg border border-sky-500/30 bg-sky-950/20 p-2.5 text-xs">
                    <p className="font-medium text-sky-200">{dm.playerView.summaryPt}</p>
                    {dm.invalidatedReasonPt && (
                      <p className="text-[11px] text-amber-200">{dm.invalidatedReasonPt}</p>
                    )}
                    {dm.playerView.auras && dm.playerView.auras.length > 0 && (
                      <ul className="space-y-1 pt-1">
                        {dm.playerView.auras.map((aura) => (
                          <li
                            key={aura.auraHandle}
                            className="rounded border border-[#3a2a1c] bg-[#16100c] px-2 py-1 text-[11px] text-[#f3e6d0]"
                          >
                            <span className="font-semibold text-[#d4a054]">{aura.strengthLabelPt}</span>{" "}
                            · {aura.locationSummaryPt}
                            {aura.identifiedSchool ? (
                              <span className="block text-emerald-300">
                                Escola: {SCHOOL_LABEL_PT[aura.identifiedSchool] ?? aura.identifiedSchool}
                              </span>
                            ) : aura.schoolStatus === "not-in-line-of-sight" ? (
                              <span className="block text-[#8f7b65]">
                                Sem linha de visão (escola indisponível)
                              </span>
                            ) : aura.schoolStatus === "awaiting-spellcraft-roll" ? (
                              <span className="block text-amber-200">
                                Aguardando teste de Identificar Magia acima
                              </span>
                            ) : aura.schoolStatus === "failed-check" ? (
                              <span className="block text-[#b9a48a]">
                                Escola não identificada
                              </span>
                            ) : null}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}

                {detectOpt?.blockedReasonPt && (
                  <p className="text-[11px] text-[#e08a7a]">{detectOpt.blockedReasonPt}</p>
                )}
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                {!dm?.active ? (
                  <button
                    type="button"
                    disabled={busy || !activeHero || !detectOpt?.eligible}
                    onClick={() => {
                      if (!activeHero) return;
                      void runSoloOrCoop(
                        {
                          type: "utility-detect-magic-start",
                          preparedEntryId: detectOpt?.preparedEntryId,
                          coneFacingDeg,
                        },
                        (current) =>
                          startExplorationDetectMagic(current, {
                            heroId: activeHero.id,
                            preparedEntryId: detectOpt?.preparedEntryId,
                            coneFacingDeg,
                            nowMs: Date.now(),
                          }).save,
                      );
                    }}
                    className="min-h-[42px] flex-1 rounded-full bg-[#c45c26] px-4 py-2 text-xs font-semibold text-white hover:bg-[#d46b2c] disabled:cursor-not-allowed disabled:bg-[#2a1f18] disabled:text-[#8f7b65]"
                  >
                    Conjurar Detectar Magia
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={busy || !activeHero}
                      onClick={() => {
                        if (!activeHero || !dm) return;
                        void runSoloOrCoop(
                          {
                            type: "utility-detect-magic-advance",
                            expectedStateVersion: dm.stateVersion,
                            coneFacingDeg,
                          },
                          (current) =>
                            advanceExplorationDetectMagic(current, {
                              heroId: activeHero.id,
                              expectedStateVersion: dm.stateVersion,
                              coneFacingDeg,
                              nowMs: Date.now(),
                            }).save,
                        );
                      }}
                      className="min-h-[42px] flex-1 rounded-full bg-[#c45c26] px-3 py-2 text-xs font-semibold text-white hover:bg-[#d46b2c] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Concentrar (+6s)
                    </button>
                    <button
                      type="button"
                      disabled={busy || !activeHero}
                      onClick={() => {
                        if (!activeHero || !dm) return;
                        void runSoloOrCoop(
                          {
                            type: "utility-detect-magic-cancel",
                            expectedStateVersion: dm.stateVersion,
                          },
                          (current) =>
                            cancelExplorationDetectMagic(current, {
                              heroId: activeHero.id,
                              expectedStateVersion: dm.stateVersion,
                              nowMs: Date.now(),
                            }).save,
                        );
                      }}
                      className="min-h-[42px] rounded-full border border-[#d4a054]/40 bg-[#1f1610] px-3 py-2 text-xs font-semibold text-[#d4a054] hover:border-[#d4a054] disabled:opacity-50"
                    >
                      Dissipar (D)
                    </button>
                  </>
                )}
              </div>
            </article>

            {/* 2. Ler Magias */}
            <article className="flex flex-col justify-between space-y-3 rounded-xl border border-[#3a2a1c] bg-[#120c09] p-3.5">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <h3 className="text-sm font-semibold text-[#f3e6d0]">Ler Magias</h3>
                  <span className="rounded-full bg-[#241911] px-2 py-0.5 text-[11px] text-[#d4a054]">
                    {readOpt ? readOpt.costLabelPt : "Não preparada"}
                  </span>
                </div>
                <p className="text-xs leading-5 text-[#b9a48a]">
                  Decifra inscrições acessíveis ou pergaminhos próprios (foco prisma obrigatório;
                  não aprende magias nem concede Anyspell).
                </p>

                {projection.readableInscriptions.length > 0 ? (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="r1-read-magic-target"
                      className="block text-[11px] font-medium uppercase tracking-[0.12em] text-[#8f7b65]"
                    >
                      Inscrição acessível
                    </label>
                    <select
                      id="r1-read-magic-target"
                      value={effectiveInscriptionId}
                      onChange={(e) => {
                        setSelectedInscriptionId(e.target.value);
                        setExplicitRuneConfirm(false);
                      }}
                      className="min-h-[40px] w-full rounded-lg border border-[#3a2a1c] bg-[#1a120e] px-2.5 py-1.5 text-xs text-[#f3e6d0]"
                    >
                      {projection.readableInscriptions.map((insc) => (
                        <option key={insc.inscriptionId} value={insc.inscriptionId}>
                          {insc.objectLabelPt}
                          {insc.source === "own-inventory" ? " (seu inventário)" : ""}
                          {insc.alreadyFamiliar ? " · já familiar" : ""}
                        </option>
                      ))}
                    </select>
                    {selectedInscription?.requiresExplicitInteraction && (
                      <label className="flex items-start gap-2 pt-1 text-[11px] text-amber-200">
                        <input
                          type="checkbox"
                          checked={explicitRuneConfirm}
                          onChange={(e) => setExplicitRuneConfirm(e.target.checked)}
                          className="mt-0.5"
                        />
                        <span>Confirmar leitura direta de runa desconhecida</span>
                      </label>
                    )}
                  </div>
                ) : (
                  <p className="text-[11px] text-[#8f7b65]">
                    Nenhuma inscrição modelada acessível nesta cena (fluxo manual disponível).
                  </p>
                )}

                {rm?.lastPlayerView && (
                  <div className="rounded-lg border border-amber-500/30 bg-amber-950/20 p-2.5 text-xs text-amber-100">
                    <p>{rm.lastPlayerView.decipheredSummaryPt ?? rm.lastPlayerView.summaryPt}</p>
                  </div>
                )}

                {readOpt?.blockedReasonPt && (
                  <p className="text-[11px] text-[#e08a7a]">{readOpt.blockedReasonPt}</p>
                )}
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                {!rm?.active && (
                  <button
                    type="button"
                    disabled={busy || !activeHero || !readOpt?.eligible}
                    onClick={() => {
                      if (!activeHero) return;
                      void runSoloOrCoop(
                        {
                          type: "utility-read-magic-start",
                          preparedEntryId: readOpt?.preparedEntryId,
                        },
                        (current) =>
                          startExplorationReadMagic(current, {
                            heroId: activeHero.id,
                            preparedEntryId: readOpt?.preparedEntryId,
                          }).save,
                      );
                    }}
                    className="min-h-[42px] flex-1 rounded-full bg-[#c45c26] px-4 py-2 text-xs font-semibold text-white hover:bg-[#d46b2c] disabled:cursor-not-allowed disabled:bg-[#2a1f18] disabled:text-[#8f7b65]"
                  >
                    Conjurar Ler Magias
                  </button>
                )}
                {(rm?.active || selectedInscription?.alreadyFamiliar) && (
                  <button
                    type="button"
                    disabled={busy || !activeHero}
                    onClick={() => {
                      if (!activeHero) return;
                      void runSoloOrCoop(
                        {
                          type: "utility-read-magic-evaluate",
                          ...(effectiveInscriptionId ? { inscriptionId: effectiveInscriptionId } : {}),
                          ...(explicitRuneConfirm ? { explicitInteractionConfirmed: true } : {}),
                        },
                        (current) =>
                          evaluateExplorationReadMagic(current, {
                            heroId: activeHero.id,
                            ...(effectiveInscriptionId ? { inscriptionId: effectiveInscriptionId } : {}),
                            ...(explicitRuneConfirm ? { explicitInteractionConfirmed: true } : {}),
                            nowMs: Date.now(),
                          }).save,
                      );
                    }}
                    className="min-h-[42px] flex-1 rounded-full border border-[#d4a054]/50 bg-[#241911] px-4 py-2 text-xs font-semibold text-[#f3e6d0] hover:border-[#d4a054] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Decifrar inscrição
                  </button>
                )}
              </div>
            </article>

            {/* 3. Purificar Alimentos e Bebidas */}
            <article className="flex flex-col justify-between space-y-3 rounded-xl border border-[#3a2a1c] bg-[#120c09] p-3.5">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <h3 className="text-sm font-semibold text-[#f3e6d0]">
                    Purificar Alimentos e Bebidas
                  </h3>
                  <span className="rounded-full bg-[#241911] px-2 py-0.5 text-[11px] text-[#d4a054]">
                    {purifyOpt ? purifyOpt.costLabelPt : "Não preparada"}
                  </span>
                </div>
                <p className="text-xs leading-5 text-[#b9a48a]">
                  1 pé cúbico/NC sobre alimentos/água reais; não cura criaturas nem altera poções.
                  Sem volume/contaminação modelados, segue para fluxo manual sem gastar espaço.
                </p>

                {projection.purifyTargets.length > 0 ? (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="r1-purify-target"
                      className="block text-[11px] font-medium uppercase tracking-[0.12em] text-[#8f7b65]"
                    >
                      Alvo real
                    </label>
                    <select
                      id="r1-purify-target"
                      value={effectiveSupplyId}
                      onChange={(e) => setSelectedSupplyId(e.target.value)}
                      className="min-h-[40px] w-full rounded-lg border border-[#3a2a1c] bg-[#1a120e] px-2.5 py-1.5 text-xs text-[#f3e6d0]"
                    >
                      {projection.purifyTargets.map((sup) => {
                        const statusLabel = sup.purified
                          ? " · purificado"
                          : sup.spoiled
                            ? " · estragado"
                            : sup.partiallyPurified && sup.remainingUntreatedCubicFeet !== undefined
                              ? ` · restam ${sup.remainingUntreatedCubicFeet} pés³`
                              : !sup.modelPresent
                                ? " · manual/não modelado"
                                : sup.volumeCubicFeet !== undefined
                                  ? ` · ${sup.volumeCubicFeet} pés³`
                                  : " · sem volume (manual)";
                        return (
                          <option key={sup.targetId} value={sup.targetId}>
                            {sup.labelPt}
                            {statusLabel}
                          </option>
                        );
                      })}
                    </select>

                    {selectedSupply && !selectedSupply.purified && !selectedSupply.spoiled && (
                      <label className="flex items-start gap-2 pt-1 text-[11px] text-[#b9a48a]">
                        <input
                          type="checkbox"
                          checked={allowPartialVolume}
                          onChange={(e) => setAllowPartialVolume(e.target.checked)}
                          className="mt-0.5"
                        />
                        <span>Permitir purificação parcial até 1 pé³/NC</span>
                      </label>
                    )}
                  </div>
                ) : (
                  <p className="text-[11px] text-[#8f7b65]">
                    Nenhum suprimento modelado nesta cena (fluxo manual sem gastar espaço).
                  </p>
                )}

                {purifyOpt?.blockedReasonPt && (
                  <p className="text-[11px] text-[#e08a7a]">{purifyOpt.blockedReasonPt}</p>
                )}
              </div>

              <div className="pt-1">
                <button
                  type="button"
                  disabled={
                    busy ||
                    !activeHero ||
                    !purifyOpt?.eligible ||
                    Boolean(selectedSupply?.purified || selectedSupply?.spoiled)
                  }
                  onClick={() => {
                    if (!activeHero) return;
                    void runSoloOrCoop(
                      {
                        type: "utility-purify-food",
                        preparedEntryId: purifyOpt?.preparedEntryId,
                        ...(effectiveSupplyId ? { targetId: effectiveSupplyId } : {}),
                        allowPartialVolume,
                      },
                      (current) =>
                        castExplorationPurifyFood(current, {
                          heroId: activeHero.id,
                          preparedEntryId: purifyOpt?.preparedEntryId,
                          ...(effectiveSupplyId ? { targetId: effectiveSupplyId } : {}),
                          allowPartialVolume,
                          nowMs: Date.now(),
                        }).save,
                    );
                  }}
                  className="min-h-[42px] w-full rounded-full bg-[#c45c26] px-4 py-2 text-xs font-semibold text-white hover:bg-[#d46b2c] disabled:cursor-not-allowed disabled:bg-[#2a1f18] disabled:text-[#8f7b65]"
                >
                  {selectedSupply?.partiallyPurified
                    ? `Purificar restante (${selectedSupply.remainingUntreatedCubicFeet ?? 0} pés³)`
                    : "Conjurar Purificar Alimentos"}
                </button>
              </div>
            </article>
            {poisonOpt && (
              <article className="space-y-3 rounded-xl border border-[#3a2a1c] bg-[#120c09] p-3.5">
                <h3 className="text-sm font-semibold text-[#f3e6d0]">Detectar Veneno</h3>
                <p className="text-xs text-[#b9a48a]">Piloto de exploração: verifica presença de veneno em suprimento conhecido. Tipo exato, criaturas e alvos sem fatos modelados exigem o Mestre. {poisonOpt.costLabelPt}.</p>
                <label htmlFor="r1-poison-target" className="block text-xs text-[#b9a48a]">Suprimento a examinar</label>
                <select id="r1-poison-target" value={poisonTarget?.targetId??""} onChange={e=>setSelectedPoisonTargetId(e.target.value)}
                  className="min-h-[40px] w-full rounded-lg border border-[#3a2a1c] bg-[#1a120e] px-2.5 py-1.5 text-xs text-[#f3e6d0]">
                  <option value="">Escolher suprimento</option>
                  {projection.purifyTargets.map(t=><option key={t.targetId} value={t.targetId}>{t.labelPt}</option>)}
                </select>
                {poisonOpt.blockedReasonPt&&<p className="text-xs text-[#e08a7a]">{poisonOpt.blockedReasonPt}</p>}
                <button type="button" disabled={busy||!activeHero||!poisonOpt.eligible||!poisonTarget}
                  onClick={()=>{if(!activeHero||!poisonTarget)return;const cmd={preparedEntryId:poisonOpt.preparedEntryId,targetId:poisonTarget.targetId};
                    void runSoloOrCoop({type:"utility-detect-poison",...cmd},current=>castExplorationDetectPoison(current,{heroId:activeHero.id,...cmd}).save);}}
                  className="min-h-[42px] w-full rounded-full bg-[#c45c26] px-4 py-2 text-xs font-semibold text-white disabled:bg-[#2a1f18] disabled:text-[#8f7b65]">
                  Conjurar Detectar Veneno
                </button>
              </article>
            )}
          </div>

          {projection.manualAdjudications.length > 0 && (
            <div className="space-y-1.5 rounded-xl border border-amber-500/35 bg-amber-950/20 p-3 text-xs">
              <p className="font-semibold text-amber-200">Avisos de fluxo manual / adjudicação</p>
              <ul className="space-y-1 text-amber-100/90">
                {projection.manualAdjudications.slice(-3).map((item) => (
                  <li key={item.id}>• {item.playerNoticePt}</li>
                ))}
              </ul>
            </div>
          )}

          {projection.journal.length > 0 && (
            <div className="space-y-1.5 rounded-xl border border-[#3a2a1c] bg-[#120c09] p-3 text-xs">
              <p className="font-semibold text-[#d4a054]">Registro de utilitárias na cena</p>
              <ul className="space-y-1 text-[#b9a48a]">
                {projection.journal.slice(-5).map((entry) => (
                  <li key={entry.id}>
                    <span className="text-[#f3e6d0]">{entry.actorName}:</span> {entry.summaryPt}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
