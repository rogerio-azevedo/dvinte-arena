"use client";

import { useMemo, useState } from "react";
import { useCompendium } from "@/components/compendium/CompendiumContext";
import {
  ORIGIN_PRESETS,
  SoundboardPanel,
  type OriginPresetId,
  type SoundFireMode,
} from "@/components/tabletop/SoundboardPanel";
import { getRace } from "@/lib/data/srd/races";
import { setEffectVolume } from "@/lib/audio/scene-cues";
import {
  MUSIC_PRESET_LABELS,
  MUSIC_SESSION_PRESET_IDS,
  resolveSafeMusicSessionPreset,
  type MusicSessionPresetId,
} from "@/lib/audio/music-catalog";
import type { SoundCatalogEntry } from "@/lib/audio/sound-catalog";
import { listMonsterCatalog } from "@/lib/game/gm-campaign/creatures";
import type {
  GmEncounterOutcome,
  GmMapRef,
  GmSessionCommand,
  GmSessionSnapshot,
  GmUnitControl,
} from "@/lib/game/gm-campaign/types";
import type { Condition, Position, SaveType } from "@/lib/rules/types";
import {
  LIGHT_SOURCE_PRESETS,
  type AmbientLightLevel,
  type FogVisionMode,
} from "@/lib/rules/vision";
import type { CueAudience } from "@/lib/tabletop/scene";
import { MapRefPicker } from "./MapRefPicker";
import { SessionCopilotBar } from "./SessionCopilotBar";
import { SessionDelegationPanel } from "./SessionDelegationPanel";

const COMMON_CONDITIONS: Array<{ id: Condition; label: string }> = [
  { id: "prone", label: "Caído" },
  { id: "paralyzed", label: "Paralisado" },
  { id: "shaken", label: "Abalado" },
  { id: "frightened", label: "Assustado" },
  { id: "dazed", label: "Atordoado" },
  { id: "entangled", label: "Enredado" },
  { id: "fatigued", label: "Fatigado" },
  { id: "exhausted", label: "Exausto" },
  { id: "blinded", label: "Cego" },
  { id: "deafened", label: "Surdo" },
  { id: "diseased", label: "Doente" },
  { id: "confused", label: "Confuso" },
  { id: "sleeping", label: "Dormindo" },
];

const QUICK_SKILLS = [
  { id: "listen", label: "Ouvir" },
  { id: "spot", label: "Observar" },
  { id: "search", label: "Procurar" },
  { id: "sense-motive", label: "Sentir Motivação" },
  { id: "disable-device", label: "Operar Mecanismo" },
  { id: "climb", label: "Escalar" },
  { id: "hide", label: "Esconder-se" },
  { id: "move-silently", label: "Furtividade" },
  { id: "diplomacy", label: "Diplomacia" },
  { id: "heal", label: "Cura" },
];

export type GmVisionBoardTool =
  | null
  | { kind: "place-light"; lightKind: "campfire" | "torch" | "brazier" | "spell-light" }
  | { kind: "brush-reveal" }
  | { kind: "brush-hide" };

interface GmSessionControlPanelProps {
  snapshot: GmSessionSnapshot;
  busy: boolean;
  pickingMoveTargetId: string | null;
  onTogglePickMoveTarget: (combatantId: string | null) => void;
  pickingSoundOrigin: boolean;
  customSoundOrigin: Position;
  onTogglePickSoundOrigin: () => void;
  gmFogContour: boolean;
  onToggleGmFogContour: () => void;
  visionTool: GmVisionBoardTool;
  onSelectVisionTool: (tool: GmVisionBoardTool) => void;
  onInspectAsHero: (heroId: string | null) => void;
  onOpenWrapUp: () => void;
  proposalsSignal?: number;
  delegationSignal?: number;
  onPendingProposalsChange?: (count: number) => void;
  onProposalApproved?: () => void;
  onSend: (cmd: GmSessionCommand) => Promise<unknown>;
}

export function GmSessionControlPanel({
  snapshot,
  busy,
  pickingMoveTargetId,
  onTogglePickMoveTarget,
  pickingSoundOrigin,
  customSoundOrigin,
  onTogglePickSoundOrigin,
  gmFogContour,
  onToggleGmFogContour,
  visionTool,
  onSelectVisionTool,
  onInspectAsHero,
  onOpenWrapUp,
  proposalsSignal,
  delegationSignal,
  onPendingProposalsChange,
  onProposalApproved,
  onSend,
}: GmSessionControlPanelProps) {
  const { openSearch } = useCompendium();
  const [subTab, setSubTab] = useState<
    "director" | "improv" | "vision" | "intervene" | "checks" | "loot" | "sound"
  >("director");

  // Improv spawn state (gm_spawn_unit)
  const monsterCatalog = useMemo(() => listMonsterCatalog(), []);
  const [spawnSearch, setSpawnSearch] = useState("");
  const [spawnSourceKind, setSpawnSourceKind] = useState<"srd" | "creature">("srd");
  const [spawnTemplateId, setSpawnTemplateId] = useState("wolf");
  const [spawnCreatureId, setSpawnCreatureId] = useState(
    snapshot.campaignCreatures?.[0]?.id ?? "",
  );
  const [spawnLabel, setSpawnLabel] = useState("");
  const [spawnTeam, setSpawnTeam] = useState<"monsters" | "party">("monsters");
  const [spawnControl, setSpawnControl] = useState<GmUnitControl>("auto");
  const [spawnHidden, setSpawnHidden] = useState(false);
  const [spawnQty, setSpawnQty] = useState(1);
  const [spawnX, setSpawnX] = useState(6);
  const [spawnY, setSpawnY] = useState(4);
  const [trapTargetHeroId, setTrapTargetHeroId] = useState(
    snapshot.scene.party[0]?.id ?? "",
  );

  const filteredCatalog = useMemo(() => {
    const q = spawnSearch.trim().toLowerCase();
    const list = q
      ? monsterCatalog.filter(
          (m) => m.name.toLowerCase().includes(q) || m.id.toLowerCase().includes(q),
        )
      : monsterCatalog;
    return list.slice(0, 45);
  }, [monsterCatalog, spawnSearch]);
  const [placeLightKind, setPlaceLightKind] = useState<
    "campfire" | "torch" | "brazier" | "spell-light"
  >("torch");
  const [heroLightItem, setHeroLightItem] = useState<
    "torch" | "lantern-hooded" | "lantern-bullseye" | "sunrod"
  >("torch");
  const [stealthHideTotal, setStealthHideTotal] = useState(15);

  // Loot / Identify / Manual arbitration state (Fase 6)
  const partyMembersWithHero = snapshot.members.filter((m) => Boolean(m.heroId));
  const [lootHeroId, setLootHeroId] = useState(partyMembersWithHero[0]?.heroId ?? "");
  const effectiveLootHeroId = partyMembersWithHero.some((m) => m.heroId === lootHeroId)
    ? lootHeroId
    : (partyMembersWithHero[0]?.heroId ?? "");
  const [lootGoldGp, setLootGoldGp] = useState("50");
  const [lootItemId, setLootItemId] = useState("");
  const [lootIdentified, setLootIdentified] = useState(true);
  const [lootNote, setLootNote] = useState("");
  const [manualTitle, setManualTitle] = useState("");
  const [manualSummary, setManualSummary] = useState("");
  const [manualRollExpr, setManualRollExpr] = useState("");
  const [manualVisibility, setManualVisibility] = useState<"public" | "gm-secret">("public");

  const unidentifiedPartyItems = snapshot.scene.party.flatMap((hero) =>
    (hero.inventoryInstances ?? [])
      .filter((inst) => inst.identified === false)
      .map((inst) => ({
        heroId: hero.id,
        heroName: hero.name,
        instanceId: inst.instanceId,
        realName: inst.resolved?.namePt ?? inst.itemId,
      })),
  );

  // Director state
  const [selectedRevId, setSelectedRevId] = useState(
    snapshot.publishedEncounters[0]?.revisionId ?? "",
  );
  const [confirmedExclusionKey, setConfirmedExclusionKey] = useState("");
  const [draftMapRef, setDraftMapRef] = useState<GmMapRef | null>(null);
  const effectiveMapRef = draftMapRef ?? snapshot.scene.mapRef;
  const mapRefChanged =
    draftMapRef !== null &&
    JSON.stringify(draftMapRef) !== JSON.stringify(snapshot.scene.mapRef);
  const [fromScene, setFromScene] = useState(true);
  const [majorCloakPilot,setMajorCloakPilot]=useState(false);
  const [alignWeaponPilot,setAlignWeaponPilot]=useState(false);
  const [finishOutcome, setFinishOutcome] = useState<GmEncounterOutcome>("party_won");
  const [finishNote, setFinishNote] = useState("");

  // Intervention state
  const combatants = snapshot.encounter?.combat.combatants ?? [];
  const [targetId, setTargetId] = useState(combatants[0]?.id ?? "");
  const effectiveTargetId = combatants.some((c) => c.id === targetId)
    ? targetId
    : (combatants[0]?.id ?? "");
  const [hpDelta, setHpDelta] = useState("-5");
  const [condPick, setCondPick] = useState<Condition>("prone");
  const [condRounds, setCondRounds] = useState("");
  const [initValue, setInitValue] = useState("15");
  const [reason, setReason] = useState("Arbitragem do mestre");

  // Check / Roll state
  const allTargets =
    combatants.length > 0
      ? combatants.map((c) => ({ id: c.id, name: c.name }))
      : snapshot.members
          .filter((m) => m.heroId)
          .map((m) => ({ id: m.heroId!, name: m.heroName ?? m.alias }));
  const [checkMode, setCheckMode] = useState<"save" | "skill" | "dice">("save");
  const [checkTargetId, setCheckTargetId] = useState(allTargets[0]?.id ?? "");
  const effectiveCheckTarget = allTargets.some((t) => t.id === checkTargetId)
    ? checkTargetId
    : (allTargets[0]?.id ?? "");
  const [saveType, setSaveType] = useState<SaveType>("ref");
  const [skillId, setSkillId] = useState("listen");
  const [checkDc, setCheckDc] = useState(14);
  const [failDamage, setFailDamage] = useState(0);
  const [checkLabel, setCheckLabel] = useState("Armadilha / Perigo");
  const [diceExpr, setDiceExpr] = useState("1d20");
  const [checkVisibility, setCheckVisibility] = useState<"public" | "gm-secret">("public");
  const [requestTargetScope, setRequestTargetScope] = useState<"all" | "single">("all");
  const [requestShowDc, setRequestShowDc] = useState(false);
  const [requestTrapSearch,setRequestTrapSearch]=useState(false);
  const canRequestTrapSearch=checkMode==="skill"&&skillId==="search"&&requestTargetScope==="single"&&snapshot.phase==="scene"&&!snapshot.encounter&&snapshot.scene.sceneMode!=="theater";
  const trapSearchRequest=canRequestTrapSearch&&requestTrapSearch;

  // Handout / Retrato de NPC state
  const [selectedHandoutId, setSelectedHandoutId] = useState("");
  const [customHandoutTitle, setCustomHandoutTitle] = useState("");
  const [customHandoutCaption, setCustomHandoutCaption] = useState("");
  const [handoutAudience, setHandoutAudience] = useState<"all" | string>("all");

  // Soundboard state
  const [fireMode, setFireMode] = useState<SoundFireMode>("perception");
  const [originPreset, setOriginPreset] = useState<OriginPresetId>("north");
  const [effectVolume, setEffects] = useState(1);
  const [audienceKind, setAudienceKind] = useState<"watch_only" | "awake_only" | "all">(
    "watch_only",
  );

  const activeLoops = new Set(snapshot.scene.activeAmbientLoops);
  const effectiveOrigin: Position =
    originPreset === "custom" ? customSoundOrigin : ORIGIN_PRESETS[originPreset].pos;
  const audience: CueAudience = { kind: audienceKind };

  function handleFireSound(entry: SoundCatalogEntry) {
    void onSend({
      type: "soundboard_fire_cue",
      soundId: entry.id,
      fireMode,
      audience,
      origin: effectiveOrigin,
    });
  }

  const activeVisionState = snapshot.encounter
    ? snapshot.encounter.visionState
    : snapshot.scene.gmVisionState;
  const activeLightSources = activeVisionState?.lightSources ?? [];
  const activeFogMode: FogVisionMode =
    activeVisionState?.enabled ? activeVisionState.mode : "off";
  const activeAmbientLight: AmbientLightLevel = activeVisionState?.ambientLight ?? "bright";
  const activeConcealment = Boolean(
    activeVisionState?.enforceConcealment ?? snapshot.settings.enforceIlluminationConcealment,
  );
  const stealthedUnits = activeVisionState?.stealthedUnits ?? {};
  const enemyCombatants = combatants.filter((c) => c.team !== "party");
  const isTheaterScene = !snapshot.encounter && snapshot.scene.sceneMode === "theater";
  const activeCustomVisual = snapshot.encounter
    ? snapshot.encounter.customVisual
    : snapshot.scene.customVisual;
  const activeDoors = activeCustomVisual?.doors ?? [];
  const plannedSceneIds = snapshot.planSnapshot?.sceneIds ?? [];
  const orderedScenes = [
    ...plannedSceneIds
      .map((id) => (snapshot.campaignScenes ?? []).find((s) => s.id === id))
      .filter((s): s is NonNullable<typeof s> => Boolean(s)),
    ...(snapshot.campaignScenes ?? []).filter((s) => !plannedSceneIds.includes(s.id)),
  ];

  return (
    <div className="space-y-3 text-xs">
      <div className="flex items-center justify-between gap-2 rounded-lg border border-[#3a2a1c] bg-[#1a120e] px-2.5 py-1.5">
        <span className="text-[11px] text-[#b9a48a]">Consulta rápida SRD 3.5</span>
        <button
          type="button"
          onClick={() => openSearch({ kind: "rule" })}
          className="rounded-full border border-[#a67c37]/70 bg-[#2a1d12] px-2.5 py-0.5 text-[11px] font-medium text-[#f0c36a] hover:border-[#f0c36a]"
        >
          Compêndio ↗
        </button>
      </div>
      <SessionCopilotBar
        campaignId={snapshot.campaignId}
        sessionId={snapshot.sessionId}
        phase={snapshot.phase}
        revision={snapshot.revision}
        proposalsSignal={proposalsSignal}
        onPendingProposalsChange={onPendingProposalsChange}
        onProposalApproved={onProposalApproved}
      />
      <SessionDelegationPanel
        campaignId={snapshot.campaignId}
        sessionId={snapshot.sessionId}
        phase={snapshot.phase}
        revision={snapshot.revision}
        hasEncounter={Boolean(snapshot.encounter)}
        delegationSignal={delegationSignal}
        onMutated={onProposalApproved}
      />
      <div className="grid grid-cols-4 gap-1 rounded-lg border border-[#3a2a1c] bg-[#140f0c] p-1">
        {(
          [
            ["director", "Direção"],
            ["improv", "Improviso"],
            ["vision", "Visão"],
            ["intervene", "Intervir"],
            ["checks", "Testes"],
            ["loot", "Saque"],
            ["sound", "Sons"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setSubTab(id)}
            className={`rounded-md py-1.5 text-[11px] font-medium ${
              subTab === id ? "bg-[#c45c26] text-white" : "text-[#b9a48a] hover:text-[#f3e6d0]"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {subTab === "director" && (
        <div className="space-y-3">
          {snapshot.phase === "scene" && (
            <>
              <div className="space-y-2 rounded-xl border border-[#3a2a1c] bg-[#1a120e] p-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-semibold text-[#f0c36a]">Cena Atual</p>
                  <span className="rounded-full bg-[#2a1f18] px-2 py-0.5 text-[10px] text-[#d4a054]">
                    {snapshot.scene.sceneMode === "theater" ? "Espaço livre" : "Mapa tático"}
                  </span>
                </div>
                <MapRefPicker
                  value={effectiveMapRef}
                  customMaps={snapshot.customMaps}
                  onChange={(next) => {
                    setDraftMapRef(next);
                    if (!(next.kind === "blank" && next.mode === "grid")) {
                      void onSend({ type: "scene_set_map", mapRef: next }).then(() =>
                        setDraftMapRef(null),
                      );
                    }
                  }}
                  allowTheater={true}
                  disabled={busy}
                  compact={true}
                  label="Trocar espaço / mapa da cena"
                />
                {mapRefChanged && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void onSend({ type: "scene_set_map", mapRef: effectiveMapRef }).then(() =>
                        setDraftMapRef(null),
                      )
                    }
                    className="w-full rounded-lg bg-[#c45c26] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#d9692f] disabled:opacity-50"
                  >
                    Aplicar quadro tático
                  </button>
                )}
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void onSend({ type: "scene_alert_party" })}
                    className="rounded-lg border border-[#d4a054]/50 px-2.5 py-1.5 text-[11px] text-[#f0c36a]"
                  >
                    Acordar / Alertar grupo
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void onSend({ type: "rest_party", fullHeal: true, clearConditions: false })
                    }
                    className="rounded-lg border border-emerald-700/60 bg-emerald-950/30 px-2.5 py-1.5 text-[11px] text-emerald-200"
                  >
                    Descanso completo (8h, curar PV)
                  </button>
                </div>
              </div>

              {/* Roteiro de cenas da campanha (pode pular, improvisar e voltar) */}
              {orderedScenes.length > 0 && (
                <div className="space-y-2 rounded-xl border border-[#3a2a1c] bg-[#1a120e] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-semibold text-[#f0c36a]">
                      {snapshot.planSnapshot
                        ? `Cenas do Plano (${orderedScenes.length})`
                        : `Cenas da Campanha (${orderedScenes.length})`}
                    </p>
                    <span className="text-[10px] text-[#8f7b65]">Ordem livre</span>
                  </div>
                  <div className="max-h-40 space-y-1.5 overflow-y-auto pr-1">
                    {orderedScenes.map((sc) => {
                      const isCurrent = snapshot.scene.activeSceneId === sc.id;
                      const isPlanned = plannedSceneIds.includes(sc.id);
                      return (
                        <div
                          key={sc.id}
                          className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 ${
                            isCurrent
                              ? "border-[#d4a054] bg-[#2e2012]"
                              : "border-[#3a2a1c] bg-[#140f0c]"
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="truncate font-medium text-[#f3e6d0]">
                              {isPlanned ? "★ " : ""}
                              {sc.title}
                            </p>
                            <p className="text-[10px] text-[#8f7b65]">
                              {sc.kind} · {isCurrent ? "Ativa agora" : sc.status}
                            </p>
                          </div>
                          <button
                            type="button"
                            disabled={busy || isCurrent}
                            onClick={() =>
                              void onSend({ type: "scene_load_planned", sceneId: sc.id })
                            }
                            className="shrink-0 rounded bg-[#3a2a1c] px-2 py-1 text-[10px] font-medium text-[#f0c36a] hover:bg-[#4f3825] disabled:opacity-40"
                          >
                            {isCurrent ? "Ativa" : "Carregar"}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Notas privadas, Pistas, Armadilhas e Falas da cena ativa */}
              {(snapshot.scene.publicDescription ||
                snapshot.scene.gmSceneNotes ||
                snapshot.scene.sceneClues.length > 0 ||
                snapshot.scene.sceneTraps.length > 0 ||
                (snapshot.scene.sceneCues?.length ?? 0) > 0) && (
                <div className="space-y-2.5 rounded-xl border border-purple-900/50 bg-[#1a120e] p-3">
                  <p className="font-semibold text-purple-200">Escudo da Cena Ativa (GM)</p>
                  {snapshot.scene.publicDescription && (
                    <div className="space-y-1 rounded-lg border border-[#3a2a1c] bg-[#140f0c] p-2 text-[11px]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] uppercase tracking-wider text-[#d4a054]">
                          Descrição da Cena
                        </span>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void onSend({
                              type: "session_send_message",
                              style: "narration",
                              text: snapshot.scene.publicDescription!,
                            })
                          }
                          className="rounded bg-[#3a2a1c] px-2 py-0.5 text-[10px] font-medium text-[#f0c36a] hover:bg-[#4c3826] disabled:opacity-50"
                        >
                          Enviar à mesa
                        </button>
                      </div>
                      <p className="line-clamp-3 whitespace-pre-line text-[#d6c3a9]">
                        {snapshot.scene.publicDescription}
                      </p>
                    </div>
                  )}
                  {snapshot.scene.gmSceneNotes && (
                    <p className="whitespace-pre-line rounded-lg bg-purple-950/25 p-2 text-[11px] text-purple-200">
                      {snapshot.scene.gmSceneNotes}
                    </p>
                  )}
                  {(snapshot.scene.sceneCues?.length ?? 0) > 0 && (
                    <div className="space-y-1">
                      <p className="text-[10px] uppercase tracking-wider text-[#d4a054]">
                        Falas / Cues
                      </p>
                      {snapshot.scene.sceneCues!.map((cue) => (
                        <div
                          key={cue.id}
                          className="space-y-1 rounded border border-[#3a2a1c] bg-[#140f0c] p-2 text-[11px]"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <p className="min-w-0 flex-1">
                              <strong className="text-[#f0c36a]">{cue.label}:</strong>{" "}
                              <span className="text-[#d6c3a9]">{cue.text}</span>
                            </p>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void onSend({
                                  type: "session_send_message",
                                  style: cue.kind === "read-aloud" ? "narration" : "npc",
                                  speakerName: cue.label,
                                  text: cue.text,
                                })
                              }
                              className="shrink-0 rounded bg-[#c45c26] px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-[#d9692f] disabled:opacity-50"
                            >
                              Enviar à mesa
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                  {snapshot.scene.sceneClues.length > 0 && (
                    <div className="space-y-1">
                      <p className="text-[10px] uppercase tracking-wider text-[#d4a054]">Pistas</p>
                      {snapshot.scene.sceneClues.map((clue) => (
                        <div
                          key={clue.id}
                          className="flex items-center justify-between gap-2 rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-medium text-[#f3e6d0]">{clue.title}</p>
                            {clue.checkLabel && (
                              <p className="text-[10px] text-[#8f7b65]">{clue.checkLabel}</p>
                            )}
                          </div>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void onSend({
                                type: "gm_scene_clue_reveal",
                                clueId: clue.id,
                                revealed: !clue.revealed,
                              })
                            }
                            className={`shrink-0 rounded px-2 py-0.5 text-[10px] font-medium ${
                              clue.revealed
                                ? "bg-emerald-900/70 text-emerald-100"
                                : "bg-[#3a2a1c] text-[#f0c36a]"
                            }`}
                          >
                            {clue.revealed ? "Revelada" : "Revelar"}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                  {snapshot.scene.sceneTraps.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-[10px] uppercase tracking-wider text-amber-300">
                          Armadilhas (Onda E)
                        </p>
                        {snapshot.scene.party.length > 0 && (
                          <select
                            value={trapTargetHeroId || snapshot.scene.party[0]!.id}
                            onChange={(e) => setTrapTargetHeroId(e.target.value)}
                            className="rounded border border-[#3a2a1c] bg-[#140f0c] px-1.5 py-0.5 text-[10px] text-[#f3e6d0]"
                          >
                            {snapshot.scene.party.map((h) => (
                              <option key={h.id} value={h.id}>
                                Alvo: {h.name}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                      {snapshot.scene.sceneTraps.map((trap) => (
                        <div
                          key={trap.id}
                          className="space-y-1 rounded border border-amber-900/50 bg-[#140f0c] p-2"
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-medium text-[#f3e6d0]">
                              {trap.name} {trap.cell ? `(${trap.cell})` : ""}
                            </span>
                            <span className="text-[10px] text-[#8f7b65]">
                              {trap.triggered
                                ? "Disparada"
                                : trap.hidden
                                  ? "Oculta"
                                  : "Detectada"}
                            </span>
                          </div>
                          <p className="text-[10px] text-[#b9a48a]">
                            CD {trap.detectionDc} · {trap.saveOrSkill} · {trap.damageOrEffect}
                          </p>
                          <div className="flex gap-1 pt-0.5">
                            {trap.hidden && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  void onSend({
                                    type: "gm_scene_trap_action",
                                    trapId: trap.id,
                                    action: "reveal",
                                  })
                                }
                                className="rounded bg-[#3a2a1c] px-2 py-0.5 text-[10px] text-[#f0c36a]"
                              >
                                Revelar
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void onSend({
                                  type: "gm_scene_trap_action",
                                  trapId: trap.id,
                                  action: "trigger",
                                  targetHeroId:
                                    trapTargetHeroId || snapshot.scene.party[0]?.id || undefined,
                                })
                              }
                              className="rounded bg-[#c45c26] px-2 py-0.5 text-[10px] font-medium text-white"
                            >
                              Disparar (+Teste)
                            </button>
                            {trap.triggered && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  void onSend({
                                    type: "gm_scene_trap_action",
                                    trapId: trap.id,
                                    action: "reset",
                                  })
                                }
                                className="rounded border border-[#3a2a1c] px-2 py-0.5 text-[10px] text-[#b9a48a]"
                              >
                                Rearmar
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="space-y-2 rounded-xl border border-[#d4a054]/40 bg-[#1a120e] p-3">
                <p className="font-semibold text-[#f0c36a]">Iniciar Encontro Publicado</p>
                {snapshot.publishedEncounters.length === 0 ? (
                  <p className="text-[11px] text-[#8f7b65]">
                    Publique um encontro na aba <strong>Encontros & Ensaio</strong> da campanha para iniciar iniciativa aqui.
                  </p>
                ) : (() => {
                  const activeRevId =
                    selectedRevId || snapshot.publishedEncounters[0]!.revisionId;
                  const selectedEnc =
                    snapshot.publishedEncounters.find((e) => e.revisionId === activeRevId) ??
                    snapshot.publishedEncounters[0]!;
                  const excludedIds = selectedEnc.excludedHeroIds ?? [];
                  const excludedNames = selectedEnc.excludedHeroNames ?? [];
                  const coveredNames = selectedEnc.coveredHeroNames ?? [];
                  const effDiff = selectedEnc.effectiveDifficulty;
                  const fullDiff = selectedEnc.fullRosterDifficulty;
                  const exclusionKey = `${selectedEnc.revisionId}:${[...excludedIds].sort().join(",")}`;
                  const needsExclusionConfirm = excludedIds.length > 0;
                  const exclusionConfirmed =
                    !needsExclusionConfirm || confirmedExclusionKey === exclusionKey;
                  const noEffectiveHeroes = effDiff !== undefined && effDiff.partyCount === 0;

                  return (
                    <>
                      <select
                        value={activeRevId}
                        onChange={(e) => setSelectedRevId(e.target.value)}
                        className="w-full rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-xs text-[#f3e6d0]"
                      >
                        {snapshot.publishedEncounters.map((enc) => (
                          <option key={enc.revisionId} value={enc.revisionId}>
                            {enc.title} (v{enc.revisionNumber} · {enc.unitCount} un.)
                          </option>
                        ))}
                      </select>

                      {effDiff && (
                        <div className="space-y-1 rounded-lg border border-[#3a2a1c] bg-[#140f0c] p-2.5 text-[11px]">
                          <div className="flex flex-wrap items-center justify-between gap-1">
                            <span className="font-medium text-[#d4a054]">
                              Formação efetiva: {effDiff.partyCount} herói(s)
                              {fullDiff && fullDiff.partyCount !== effDiff.partyCount
                                ? ` (de ${fullDiff.partyCount} no roster)`
                                : ""}
                            </span>
                            <span className="rounded-full border border-[#d4a054]/50 bg-[#261a12] px-2 py-0.5 text-[10px] font-semibold text-[#f0c36a]">
                              {effDiff.ratingLabel}
                              {effDiff.visibleEl !== null ? ` · NE ${effDiff.visibleEl}` : ""}
                            </span>
                          </div>
                          {fullDiff &&
                            excludedIds.length > 0 &&
                            (fullDiff.rating !== effDiff.rating ||
                              fullDiff.elDelta !== effDiff.elDelta) && (
                              <p className="text-[10px] text-amber-200">
                                Com grupo completo: <strong>{fullDiff.ratingLabel}</strong> → Sem{" "}
                                {excludedNames.join(", ")}: <strong>{effDiff.ratingLabel}</strong>.
                              </p>
                            )}
                          {coveredNames.length > 0 && (
                            <p className="text-[10px] text-sky-200">
                              Cobertura autorizada neste encontro: {coveredNames.join(", ")}.
                            </p>
                          )}
                          {effDiff.warnings.slice(0, 2).map((w) => (
                            <p key={w.code} className="text-[10px] text-[#b9a48a]">
                              • {w.message}
                            </p>
                          ))}
                        </div>
                      )}

                      {needsExclusionConfirm && (
                        <label className="flex items-start gap-2 rounded-lg border border-amber-700/60 bg-amber-950/30 p-2 text-[11px] text-amber-100">
                          <input
                            type="checkbox"
                            checked={confirmedExclusionKey === exclusionKey}
                            onChange={(e) =>
                              setConfirmedExclusionKey(e.target.checked ? exclusionKey : "")
                            }
                            className="mt-0.5 accent-[#c45c26]"
                          />
                          <span>
                            Confirmo iniciar esta luta sem{" "}
                            <strong>{excludedNames.join(", ")}</strong> (ficha, PV e recursos
                            preservados no roster).
                          </span>
                        </label>
                      )}

                      {snapshot.scene.sceneMode !== "theater" && (
                        <label className="flex items-center gap-2 text-[11px] text-[#d6c3a9]">
                          <input
                            type="checkbox"
                            checked={fromScene}
                            onChange={(e) => setFromScene(e.target.checked)}
                            className="accent-[#c45c26]"
                          />
                          Transicionar direto da cena atual (preserva posições e dormindo → caído)
                        </label>
                      )}
                      {snapshot.alignWeaponPilotAvailable&&<label className="flex items-start gap-2 text-xs text-cyan-200"><input type="checkbox" checked={alignWeaponPilot} onChange={e=>setAlignWeaponPilot(e.target.checked)}/>Alinhar Arma: piloto do dono, arma própria, cena pública.</label>}
                      {snapshot.majorCloakPilotAvailable&&<label className="flex items-start gap-2 text-xs text-violet-200">
                        <input type="checkbox" checked={majorCloakPilot} onChange={e=>setMajorCloakPilot(e.target.checked)}/>
                        Manto do Deslocamento Maior: piloto do dono, 15 rodadas por instância sem recarga automática.
                      </label>}
                      <button
                        type="button"
                        disabled={busy || !exclusionConfirmed || noEffectiveHeroes}
                        onClick={() =>
                          void onSend({
                            type: "start_encounter",
                            revisionId: selectedEnc.revisionId,
                            ...(snapshot.majorCloakPilotAvailable&&majorCloakPilot?{majorCloakPilot:true}:{}),
                            ...(snapshot.alignWeaponPilotAvailable&&alignWeaponPilot?{alignWeaponPilot:true}:{}),
                            fromCurrentScene:
                              snapshot.scene.sceneMode === "theater" ? false : fromScene,
                            ...(excludedIds.length > 0
                              ? { confirmExcludedHeroIds: excludedIds }
                              : {}),
                          })
                        }
                        className="w-full rounded-lg bg-[#c45c26] px-3 py-2 text-xs font-semibold text-white hover:bg-[#d9692f] disabled:opacity-50"
                      >
                        {noEffectiveHeroes
                          ? "Sem heróis na formação efetiva"
                          : "Rolar Iniciativa e Começar Combate"}
                      </button>
                    </>
                  );
                })()}
              </div>
            </>
          )}

          {snapshot.encounter && (
            <div className="space-y-2 rounded-xl border border-[#3a2a1c] bg-[#1a120e] p-3">
              <p className="font-semibold text-[#f0c36a]">
                Encerrar Encontro ({snapshot.encounter.title})
              </p>
              <select
                value={finishOutcome}
                onChange={(e) => setFinishOutcome(e.target.value as GmEncounterOutcome)}
                className="w-full rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-xs text-[#f3e6d0]"
              >
                <option value="party_won">Vitória do grupo</option>
                <option value="retreat">Fuga / Retirada</option>
                <option value="surrender">Rendição / Negociação</option>
                <option value="party_lost">Derrota do grupo</option>
                <option value="custom">Outro desfecho</option>
              </select>
              <input
                value={finishNote}
                onChange={(e) => setFinishNote(e.target.value)}
                placeholder="Resumo do desfecho (opcional)"
                className="w-full rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-xs text-[#f3e6d0]"
              />
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void onSend({
                    type: "finish_encounter",
                    outcome: finishOutcome,
                    note: finishNote.trim() || undefined,
                    returnToScene: true,
                  })
                }
                className="w-full rounded-lg border border-amber-600/60 bg-amber-950/40 px-3 py-2 text-xs font-semibold text-amber-200 hover:bg-amber-900/50"
              >
                Confirmar desfecho e voltar à Cena 3D
              </button>
            </div>
          )}

          {snapshot.encounter && snapshot.encounter.hiddenUnits.length > 0 && (
            <div className="space-y-2 rounded-xl border border-purple-700/50 bg-purple-950/25 p-3">
              <p className="font-semibold text-purple-200">
                Reforços Ocultos ({snapshot.encounter.hiddenUnits.length})
              </p>
              {snapshot.encounter.hiddenUnits.map((u) => (
                <div key={u.unitId} className="flex items-center justify-between gap-2">
                  <span className="text-[#e6d7be]">
                    {u.label} ({u.position.x},{u.position.y})
                  </span>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void onSend({
                        type: "gm_intervene",
                        intervention: {
                          kind: "reveal_unit",
                          unitId: u.unitId,
                          reason: "Reforço revelado pelo mestre",
                        },
                      })
                    }
                    className="rounded bg-purple-700 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-purple-600"
                  >
                    Revelar agora
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Portas Interativas do mapa customizado (funciona em exploração e combate!) */}
          {activeDoors.length > 0 && (
            <div className="space-y-2 rounded-xl border border-[#d4a054]/40 bg-[#1a120e] p-3">
              <p className="font-semibold text-[#f0c36a]">
                Portas do Mapa ({activeDoors.length}) · Atualiza Visão &amp; Colisão
              </p>
              <div className="space-y-1.5">
                {activeDoors.map((door) => (
                  <div
                    key={door.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-[#f3e6d0]">
                        {door.label || `Porta (${door.cell})`}
                      </p>
                      <p className="text-[10px] text-[#8f7b65]">
                        ({door.cell}) ·{" "}
                        {door.state === "open"
                          ? "Aberta"
                          : door.state === "locked"
                            ? "Trancada"
                            : door.state === "secret"
                              ? "Secreta (GM)"
                              : "Fechada"}
                      </p>
                    </div>
                    <div className="flex shrink-0 gap-1">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void onSend({
                            type: "gm_toggle_door",
                            cell: door.cell,
                            state: door.state === "open" ? "closed" : "open",
                          })
                        }
                        className={`rounded px-2 py-0.5 text-[10px] font-medium ${
                          door.state === "open"
                            ? "bg-amber-800/80 text-amber-100"
                            : "bg-emerald-800/80 text-emerald-100"
                        }`}
                      >
                        {door.state === "open"
                          ? "Fechar"
                          : door.state === "secret"
                            ? "Revelar & Abrir"
                            : "Abrir"}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Pós-sessão / Recap / Encerrar */}
          <div className="rounded-xl border border-[#3a2a1c] bg-[#1a120e] p-3">
            <button
              type="button"
              onClick={onOpenWrapUp}
              className="w-full rounded-lg border border-[#d4a054]/60 bg-[#2a1d14] px-3 py-2 text-xs font-semibold text-[#f0c36a] hover:bg-[#3a271b]"
            >
              Pós-sessão: Recap, Recompensas &amp; Encerrar
            </button>
          </div>
        </div>
      )}

      {subTab === "improv" && (
        <div className="space-y-3">
          <div className="space-y-2.5 rounded-xl border border-[#d4a054]/40 bg-[#1a120e] p-3">
            <p className="font-semibold text-[#f0c36a]">
              Inserir NPC / Monstro ao Vivo ({snapshot.encounter ? "Combate" : "Cena"})
            </p>
            <div className="grid grid-cols-2 gap-1">
              <button
                type="button"
                onClick={() => setSpawnSourceKind("srd")}
                className={`rounded py-1 text-[11px] ${
                  spawnSourceKind === "srd"
                    ? "bg-[#3a2a1c] text-[#f0c36a]"
                    : "bg-[#140f0c] text-[#8f7b65]"
                }`}
              >
                Bestiário SRD
              </button>
              <button
                type="button"
                onClick={() => setSpawnSourceKind("creature")}
                className={`rounded py-1 text-[11px] ${
                  spawnSourceKind === "creature"
                    ? "bg-[#3a2a1c] text-[#f0c36a]"
                    : "bg-[#140f0c] text-[#8f7b65]"
                }`}
              >
                Da Campanha ({snapshot.campaignCreatures?.length ?? 0})
              </button>
            </div>

            {spawnSourceKind === "srd" ? (
              <div className="space-y-1.5">
                <input
                  value={spawnSearch}
                  onChange={(e) => setSpawnSearch(e.target.value)}
                  placeholder="Buscar monstro no SRD..."
                  className="w-full rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1 text-xs text-[#f3e6d0]"
                />
                <select
                  value={spawnTemplateId}
                  onChange={(e) => setSpawnTemplateId(e.target.value)}
                  className="w-full rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-xs text-[#f3e6d0]"
                >
                  {filteredCatalog.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} (ND {m.cr})
                    </option>
                  ))}
                </select>
              </div>
            ) : (snapshot.campaignCreatures?.length ?? 0) === 0 ? (
              <p className="text-[11px] text-[#8f7b65]">
                Nenhuma criatura customizada criada ainda nesta campanha.
              </p>
            ) : (
              <select
                value={spawnCreatureId || snapshot.campaignCreatures![0]!.id}
                onChange={(e) => setSpawnCreatureId(e.target.value)}
                className="w-full rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-xs text-[#f3e6d0]"
              >
                {snapshot.campaignCreatures!.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.kind})
                  </option>
                ))}
              </select>
            )}

            <input
              value={spawnLabel}
              onChange={(e) => setSpawnLabel(e.target.value)}
              placeholder="Nome na mesa (opcional — usa nome do monstro)"
              className="w-full rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1 text-xs text-[#f3e6d0]"
            />

            <div className="grid grid-cols-3 gap-1.5">
              <label className="flex flex-col gap-0.5 text-[10px] text-[#b9a48a]">
                Qtd (1–6)
                <input
                  type="number"
                  min={1}
                  max={6}
                  value={spawnQty}
                  onChange={(e) => setSpawnQty(Math.max(1, Math.min(6, Number(e.target.value) || 1)))}
                  className="rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1 text-xs text-[#f3e6d0]"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-[10px] text-[#b9a48a]">
                X
                <input
                  type="number"
                  min={0}
                  max={39}
                  value={spawnX}
                  onChange={(e) => setSpawnX(Math.max(0, Number(e.target.value) || 0))}
                  className="rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1 text-xs text-[#f3e6d0]"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-[10px] text-[#b9a48a]">
                Y
                <input
                  type="number"
                  min={0}
                  max={39}
                  value={spawnY}
                  onChange={(e) => setSpawnY(Math.max(0, Number(e.target.value) || 0))}
                  className="rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1 text-xs text-[#f3e6d0]"
                />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <select
                value={spawnTeam}
                onChange={(e) => setSpawnTeam(e.target.value as "monsters" | "party")}
                className="rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1 text-[11px] text-[#f3e6d0]"
              >
                <option value="monsters">Hostil / Inimigo</option>
                <option value="party">Aliado / Neutro</option>
              </select>
              <select
                value={spawnControl}
                onChange={(e) => setSpawnControl(e.target.value as GmUnitControl)}
                className="rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1 text-[11px] text-[#f3e6d0]"
              >
                <option value="auto">Controle IA</option>
                <option value="manual">Controle Manual GM</option>
              </select>
            </div>

            <label className="flex items-center gap-2 text-[11px] text-[#d6c3a9]">
              <input
                type="checkbox"
                checked={spawnHidden}
                onChange={(e) => setSpawnHidden(e.target.checked)}
                className="accent-purple-600"
              />
              Inserir oculto (invisível aos jogadores até revelar)
            </label>

            <button
              type="button"
              disabled={
                busy ||
                (spawnSourceKind === "creature" &&
                  (snapshot.campaignCreatures?.length ?? 0) === 0)
              }
              onClick={() => {
                const selectedCreature = snapshot.campaignCreatures?.find(
                  (c) => c.id === (spawnCreatureId || snapshot.campaignCreatures?.[0]?.id),
                );
                const selectedMonster = monsterCatalog.find((m) => m.id === spawnTemplateId);
                const effectiveLabel =
                  spawnLabel.trim() ||
                  (spawnSourceKind === "creature"
                    ? selectedCreature?.name ?? "NPC"
                    : selectedMonster?.name ?? "Criatura");
                const source =
                  spawnSourceKind === "creature" && selectedCreature
                    ? ({ kind: "creature", creatureId: selectedCreature.id } as const)
                    : ({ kind: "srd", templateId: spawnTemplateId } as const);
                void onSend({
                  type: "gm_spawn_unit",
                  label: effectiveLabel,
                  source,
                  team: spawnTeam,
                  position: { x: spawnX, y: spawnY },
                  control: spawnControl,
                  hidden: spawnHidden,
                  quantity: spawnQty,
                });
              }}
              className="w-full rounded-lg bg-[#c45c26] px-3 py-2 text-xs font-semibold text-white hover:bg-[#d9692f] disabled:opacity-50"
            >
              {snapshot.encounter
                ? spawnHidden
                  ? "Adicionar reforço oculto"
                  : "Inserir no combate (+Iniciativa)"
                : "Colocar token na cena"}
            </button>
          </div>

          {/* Lista de tokens de NPC na cena de exploração */}
          {!snapshot.encounter && snapshot.scene.sceneNpcs.length > 0 && (
            <div className="space-y-1.5 rounded-xl border border-[#3a2a1c] bg-[#1a120e] p-3">
              <p className="font-semibold text-[#f0c36a]">
                NPCs / Criaturas na Cena ({snapshot.scene.sceneNpcs.length})
              </p>
              {snapshot.scene.sceneNpcs.map((npc) => (
                <div
                  key={npc.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium text-[#f3e6d0]">{npc.name}</p>
                    <p className="text-[10px] text-[#8f7b65]">
                      ({npc.position.x},{npc.position.y}) ·{" "}
                      {npc.hidden ? "Oculto (GM)" : "Visível"}
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void onSend({
                          type: "gm_scene_npc_action",
                          npcTokenId: npc.id,
                          action: "toggle_hidden",
                        })
                      }
                      className={`rounded px-2 py-0.5 text-[10px] ${
                        npc.hidden
                          ? "bg-purple-800/80 text-purple-100"
                          : "bg-[#2a221c] text-[#b9a48a]"
                      }`}
                    >
                      {npc.hidden ? "Revelar" : "Ocultar"}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void onSend({
                          type: "gm_scene_npc_action",
                          npcTokenId: npc.id,
                          action: "remove",
                        })
                      }
                      className="rounded px-1.5 py-0.5 text-[10px] text-red-300"
                    >
                      ✕
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {subTab === "intervene" && (
        <div className="space-y-3 rounded-xl border border-[#3a2a1c] bg-[#1a120e] p-3">
          <p className="font-semibold text-[#f0c36a]">Intervenção Auditada do Mestre</p>
          {!snapshot.encounter ? (
            <p className="text-[11px] text-[#8f7b65]">
              Intervenções de combate ficam disponíveis durante um encontro ativo ou pausado.
            </p>
          ) : (
            <>
              <label className="flex flex-col gap-1 text-[11px] text-[#b9a48a]">
                Combatente alvo
                <select
                  value={effectiveTargetId}
                  onChange={(e) => setTargetId(e.target.value)}
                  className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-xs text-[#f3e6d0]"
                >
                  {combatants.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.hp}/{c.maxHp} PV)
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1 text-[11px] text-[#b9a48a]">
                Motivo (registrado no histórico)
                <input
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-xs text-[#f3e6d0]"
                />
              </label>

              {/* PV */}
              <div className="space-y-1.5 border-t border-[#3a2a1c] pt-2">
                <p className="text-[11px] text-[#b9a48a]">Ajustar PV (+/-)</p>
                <div className="flex gap-1.5">
                  <input
                    type="number"
                    value={hpDelta}
                    onChange={(e) => setHpDelta(e.target.value)}
                    className="w-20 rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1 text-xs text-[#f3e6d0]"
                  />
                  <button
                    type="button"
                    disabled={busy || !effectiveTargetId}
                    onClick={() =>
                      void onSend({
                        type: "gm_intervene",
                        intervention: {
                          kind: "adjust_hp",
                          combatantId: effectiveTargetId,
                          delta: Number(hpDelta) || 0,
                          reason: reason.trim() || "Ajuste de PV",
                        },
                      })
                    }
                    className="flex-1 rounded bg-[#c45c26] px-2.5 py-1 text-xs font-medium text-white"
                  >
                    Aplicar Δ PV
                  </button>
                </div>
              </div>

              {/* Condição */}
              <div className="space-y-1.5 border-t border-[#3a2a1c] pt-2">
                <p className="text-[11px] text-[#b9a48a]">Condição / ActiveEffect</p>
                <div className="flex gap-1.5">
                  <select
                    value={condPick}
                    onChange={(e) => setCondPick(e.target.value as Condition)}
                    className="flex-1 rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1 text-xs text-[#f3e6d0]"
                  >
                    {COMMON_CONDITIONS.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={condRounds}
                    onChange={(e) => setCondRounds(e.target.value)}
                    placeholder="Rod."
                    className="w-16 rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1 text-xs text-[#f3e6d0]"
                  />
                </div>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    disabled={busy || !effectiveTargetId}
                    onClick={() =>
                      void onSend({
                        type: "gm_intervene",
                        intervention: {
                          kind: "add_condition",
                          combatantId: effectiveTargetId,
                          condition: condPick,
                          durationRounds: condRounds ? Number(condRounds) : null,
                          reason: reason.trim() || "Aplicar condição",
                        },
                      })
                    }
                    className="flex-1 rounded bg-[#3a2a1c] px-2 py-1 text-xs text-[#f3e6d0]"
                  >
                    + Aplicar
                  </button>
                  <button
                    type="button"
                    disabled={busy || !effectiveTargetId}
                    onClick={() =>
                      void onSend({
                        type: "gm_intervene",
                        intervention: {
                          kind: "remove_condition",
                          combatantId: effectiveTargetId,
                          condition: condPick,
                          reason: reason.trim() || "Remover condição",
                        },
                      })
                    }
                    className="flex-1 rounded border border-[#3a2a1c] px-2 py-1 text-xs text-[#b9a48a]"
                  >
                    − Remover
                  </button>
                </div>
              </div>

              {/* Reposicionar / Iniciativa / Pular turno */}
              <div className="space-y-1.5 border-t border-[#3a2a1c] pt-2">
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      onTogglePickMoveTarget(
                        pickingMoveTargetId === effectiveTargetId ? null : effectiveTargetId,
                      )
                    }
                    className={`flex-1 rounded px-2.5 py-1.5 text-xs font-medium ${
                      pickingMoveTargetId === effectiveTargetId
                        ? "bg-amber-600 text-white"
                        : "bg-[#3a2a1c] text-[#f3e6d0]"
                    }`}
                  >
                    {pickingMoveTargetId === effectiveTargetId
                      ? "Clique no tabuleiro 3D..."
                      : "Mover token livremente"}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void onSend({
                        type: "gm_intervene",
                        intervention: {
                          kind: "skip_turn",
                          reason: reason.trim() || "Jogador ausente / avançar turno",
                        },
                      })
                    }
                    className="rounded border border-[#3a2a1c] px-2.5 py-1.5 text-xs text-[#b9a48a]"
                  >
                    Pular turno
                  </button>
                </div>
                <div className="flex gap-1.5 pt-1">
                  <input
                    type="number"
                    value={initValue}
                    onChange={(e) => setInitValue(e.target.value)}
                    className="w-20 rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1 text-xs text-[#f3e6d0]"
                  />
                  <button
                    type="button"
                    disabled={busy || !effectiveTargetId}
                    onClick={() =>
                      void onSend({
                        type: "gm_intervene",
                        intervention: {
                          kind: "set_initiative",
                          combatantId: effectiveTargetId,
                          total: Number(initValue) || 10,
                          reason: reason.trim() || "Ajuste de iniciativa",
                        },
                      })
                    }
                    className="flex-1 rounded border border-[#3a2a1c] px-2 py-1 text-xs text-[#d6c3a9]"
                  >
                    Definir iniciativa
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {subTab === "checks" && (
        <div className="space-y-3 rounded-xl border border-[#3a2a1c] bg-[#1a120e] p-3">
          <div className="flex items-center justify-between gap-2">
            <p className="font-semibold text-[#f0c36a]">Testes checks-v3 & Dados</p>
            <div className="inline-flex rounded border border-[#3a2a1c] bg-[#140f0c] p-0.5 text-[10px]">
              <button
                type="button"
                onClick={() => setCheckVisibility("public")}
                className={`rounded px-2 py-0.5 ${
                  checkVisibility === "public" ? "bg-[#c45c26] text-white" : "text-[#b9a48a]"
                }`}
              >
                Público
              </button>
              <button
                type="button"
                onClick={() => setCheckVisibility("gm-secret")}
                className={`rounded px-2 py-0.5 ${
                  checkVisibility === "gm-secret" ? "bg-purple-700 text-white" : "text-[#b9a48a]"
                }`}
              >
                Secreto GM
              </button>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-1">
            {(
              [
                ["save", "Resistência"],
                ["skill", "Perícia"],
                ["dice", "Dado Livre"],
              ] as const
            ).map(([m, lbl]) => (
              <button
                key={m}
                type="button"
                onClick={() => setCheckMode(m)}
                className={`rounded py-1 text-[11px] ${
                  checkMode === m ? "bg-[#3a2a1c] text-[#f0c36a]" : "bg-[#140f0c] text-[#8f7b65]"
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          {checkMode !== "dice" && (
            <label className="flex flex-col gap-1 text-[11px] text-[#b9a48a]">
              Personagem
              <select
                value={effectiveCheckTarget}
                onChange={(e) => setCheckTargetId(e.target.value)}
                className="rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-xs text-[#f3e6d0]"
              >
                {allTargets.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
          )}

          {checkMode === "save" && (
            <div className="grid grid-cols-3 gap-2">
              <select
                value={saveType}
                onChange={(e) => setSaveType(e.target.value as SaveType)}
                className="rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-xs text-[#f3e6d0]"
              >
                <option value="fort">Fortitude</option>
                <option value="ref">Reflexos</option>
                <option value="will">Vontade</option>
              </select>
              <input
                type="number"
                min={1}
                max={50}
                value={checkDc}
                onChange={(e) => setCheckDc(Number(e.target.value) || 10)}
                placeholder="CD"
                className="rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-xs text-[#f3e6d0]"
              />
              <input
                type="number"
                min={0}
                max={500}
                value={failDamage}
                onChange={(e) => setFailDamage(Number(e.target.value) || 0)}
                placeholder="Dano falha"
                className="rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-xs text-[#f3e6d0]"
              />
            </div>
          )}

          {checkMode === "skill" && (
            <div className="grid grid-cols-2 gap-2">
              <select
                value={skillId}
                onChange={(e) => setSkillId(e.target.value)}
                className="rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-xs text-[#f3e6d0]"
              >
                {QUICK_SKILLS.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
              <input
                type="number"
                min={1}
                max={50}
                value={checkDc}
                onChange={(e) => setCheckDc(Number(e.target.value) || 10)}
                placeholder="CD"
                className="rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-xs text-[#f3e6d0]"
              />
            </div>
          )}

          {checkMode === "dice" && (
            <input
              value={diceExpr}
              onChange={(e) => setDiceExpr(e.target.value)}
              placeholder="Ex.: 1d20+5 ou 2d6"
              className="w-full rounded border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-xs text-[#f3e6d0]"
            />
          )}

          <input
            value={checkLabel}
            onChange={(e) => setCheckLabel(e.target.value)}
            placeholder="Descrição do teste"
            className="w-full rounded border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-xs text-[#f3e6d0]"
          />

          <button
            type="button"
            disabled={busy || (checkMode !== "dice" && !effectiveCheckTarget)}
            onClick={() => {
              if (checkMode === "dice") {
                void onSend({
                  type: "roll_check",
                  check: {
                    mode: "dice",
                    expr: diceExpr.trim() || "1d20",
                    label: checkLabel.trim() || "Rolagem livre",
                    visibility: checkVisibility,
                  },
                });
              } else if (checkMode === "save") {
                void onSend({
                  type: "roll_check",
                  check: {
                    mode: "save",
                    targetId: effectiveCheckTarget,
                    saveType,
                    dc: checkDc,
                    sourceLabel: checkLabel.trim() || "Resistência",
                    visibility: checkVisibility,
                    ...(failDamage > 0 ? { failDamage } : {}),
                  },
                });
              } else {
                void onSend({
                  type: "roll_check",
                  check: {
                    mode: "skill",
                    targetId: effectiveCheckTarget,
                    skillId,
                    dc: checkDc,
                    sourceLabel: checkLabel.trim() || "Teste de Perícia",
                    visibility: checkVisibility,
                  },
                });
              }
            }}
            className="w-full rounded-lg bg-[#c45c26] px-3 py-2 text-xs font-semibold text-white hover:bg-[#d9692f] disabled:opacity-50"
          >
            Rolar agora ({checkVisibility === "gm-secret" ? "Secreto GM" : "Público"})
          </button>

          {/* Pedido interativo de teste ao(s) jogador(es) */}
          {checkMode !== "dice" && partyMembersWithHero.length > 0 && (
            <div className="space-y-2 border-t border-[#3a2a1c] pt-3">
              <p className="text-[11px] font-semibold text-[#d4a054]">
                Pedir teste interativo aos jogadores
              </p>
              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <select
                  value={requestTargetScope}
                  onChange={(e) => setRequestTargetScope(e.target.value as "all" | "single")}
                  className="flex-1 rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1 text-xs text-[#f3e6d0]"
                >
                  <option value="all">Todo o grupo ({partyMembersWithHero.length})</option>
                  <option value="single">Apenas o personagem selecionado acima</option>
                </select>
                <label className="flex items-center gap-1.5 text-[11px] text-[#b9a48a]">
                  <input
                    type="checkbox"
                    checked={!trapSearchRequest&&requestShowDc}
                    disabled={trapSearchRequest}
                    onChange={(e) => setRequestShowDc(e.target.checked)}
                    className="accent-[#c45c26]"
                  />
                  Mostrar CD
                </label>
              </div>
              {canRequestTrapSearch&&<label className="flex gap-2 text-[11px] text-[#b9a48a]">
                <input type="checkbox" checked={trapSearchRequest} onChange={e=>setRequestTrapSearch(e.target.checked)} className="accent-[#c45c26]"/>
                Procurar armadilhas (o Mestre confirma o contexto; CD e resultado ficam secretos). Aplica Encontrar Armadilhas se vigente.
              </label>}
              <button
                type="button"
                disabled={
                  busy ||
                  (requestTargetScope === "single" &&
                    !partyMembersWithHero.some((m) => m.heroId === effectiveCheckTarget))
                }
                onClick={() => {
                  void onSend({
                    type: "gm_request_check",
                    mode: checkMode,
                    ...(checkMode === "save" ? { saveType } : { skillId }),
                    dc: checkDc,
                    showDcToPlayers: trapSearchRequest?false:requestShowDc,
                    ...(trapSearchRequest?{trapSearch:true as const}:{}),
                    ...(checkMode === "save" && failDamage > 0 ? { failDamage } : {}),
                    label: trapSearchRequest?"Procurar armadilhas":checkLabel.trim() || (checkMode === "save" ? "Resistência" : "Perícia"),
                    targetHeroIds:
                      requestTargetScope === "all" ? "all" : [effectiveCheckTarget],
                  });
                  setRequestTrapSearch(false);
                }}
                className="w-full rounded-lg border border-[#d4a054]/60 bg-[#2a1d12] px-3 py-2 text-xs font-semibold text-[#f0c36a] hover:bg-[#3a2818] disabled:opacity-50"
              >
                Enviar pedido de teste à mesa
              </button>
            </div>
          )}

          {/* Fila de pedidos pendentes (com fallback do Mestre para jogador ausente) */}
          {(snapshot.scene.pendingCheckRequests?.length ?? 0) > 0 && (
            <div className="space-y-1.5 border-t border-[#3a2a1c] pt-3">
              <p className="text-[11px] font-semibold text-amber-300">
                Pedidos pendentes ({snapshot.scene.pendingCheckRequests!.length})
              </p>
              {snapshot.scene.pendingCheckRequests!.map((req) => {
                const pendingHeroes = partyMembersWithHero.filter(
                  (m) =>
                    m.heroId &&
                    (req.targetHeroIds === "all" || req.targetHeroIds.includes(m.heroId)) &&
                    !req.fulfilledHeroIds.includes(m.heroId),
                );
                return (
                  <div
                    key={req.id}
                    className="space-y-1.5 rounded-lg border border-amber-800/60 bg-[#140f0c] p-2 text-[11px]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#f0c36a]">{req.label}</span>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void onSend({ type: "gm_cancel_check_request", requestId: req.id })
                        }
                        className="text-[10px] text-[#8f7b65] hover:text-red-300"
                      >
                        Cancelar
                      </button>
                    </div>
                    <p className="text-[10px] text-[#b9a48a]">
                      {req.mode === "save" ? `Resistência (${req.saveType})` : `Perícia (${req.skillId})`} · CD {req.dc}
                      {req.failDamage ? ` · Falha: ${req.failDamage} dano` : ""}
                    </p>
                    {pendingHeroes.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        {pendingHeroes.map((m) => {
                          const hasManualLease = (snapshot.activePcControlLeases ?? []).some(
                            (l) => l.combatantId === m.heroId && l.controller === "gm_manual",
                          );
                          const canGmRollForAbsent = !m.online || hasManualLease;
                          return canGmRollForAbsent ? (
                            <button
                              key={m.heroId!}
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void onSend({
                                  type: "player_fulfill_check",
                                  requestId: req.id,
                                  heroId: m.heroId!,
                                })
                              }
                              className="rounded border border-[#3a2a1c] bg-[#221812] px-2 py-0.5 text-[10px] text-[#e6d7be] hover:border-[#d4a054]"
                            >
                              Rolar por {m.heroName ?? m.alias} (ausente)
                            </button>
                          ) : (
                            <span
                              key={m.heroId!}
                              className="rounded border border-[#3a2a1c]/60 bg-[#1a130e] px-2 py-0.5 text-[10px] text-[#b9a48a]"
                            >
                              Aguardando {m.heroName ?? m.alias}
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Projeção rápida de Handout / Retrato de NPC na tela dos jogadores */}
          <div className="space-y-2 border-t border-[#3a2a1c] pt-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-semibold text-[#d4a054]">
                Projetar Handout / Retrato de NPC
              </p>
              {snapshot.scene.activeHandout && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void onSend({ type: "gm_dismiss_handout" })}
                  className="rounded bg-red-900/60 px-2 py-0.5 text-[10px] text-red-100 hover:bg-red-800"
                >
                  Fechar projeção
                </button>
              )}
            </div>
            {(snapshot.campaignHandouts?.length ?? 0) > 0 && (
              <select
                value={selectedHandoutId}
                onChange={(e) => {
                  const id = e.target.value;
                  setSelectedHandoutId(id);
                  const found = snapshot.campaignHandouts?.find((h) => h.id === id);
                  if (found) {
                    setCustomHandoutTitle(found.title);
                    setCustomHandoutCaption(found.caption ?? "");
                  }
                }}
                className="w-full rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-xs text-[#f3e6d0]"
              >
                <option value="">Handout livre (somente texto / título)</option>
                {snapshot.campaignHandouts!.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.kind === "npc" ? `NPC · ${h.title}` : `Arquivo · ${h.title}`}
                  </option>
                ))}
              </select>
            )}
            <input
              value={customHandoutTitle}
              onChange={(e) => setCustomHandoutTitle(e.target.value)}
              placeholder="Título do handout ou NPC"
              className="w-full rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-xs text-[#f3e6d0]"
            />
            <textarea
              rows={2}
              value={customHandoutCaption}
              onChange={(e) => setCustomHandoutCaption(e.target.value)}
              placeholder="Legenda ou texto visível na projeção (opcional)"
              className="w-full rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1 text-xs text-[#f3e6d0]"
            />
            <div className="flex gap-1.5">
              <select
                value={handoutAudience}
                onChange={(e) => setHandoutAudience(e.target.value)}
                className="flex-1 rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1 text-xs text-[#f3e6d0]"
              >
                <option value="all">Toda a mesa</option>
                {partyMembersWithHero.map((m) => (
                  <option key={m.userId} value={m.userId}>
                    Apenas {m.heroName ?? m.alias}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={busy || !customHandoutTitle.trim()}
                onClick={() => {
                  const chosen = snapshot.campaignHandouts?.find((h) => h.id === selectedHandoutId);
                  void onSend({
                    type: "gm_present_handout",
                    title: customHandoutTitle.trim(),
                    ...(chosen?.subtitle ? { subtitle: chosen.subtitle } : {}),
                    ...(customHandoutCaption.trim()
                      ? { caption: customHandoutCaption.trim() }
                      : {}),
                    ...(chosen?.assetId ? { assetId: chosen.assetId } : {}),
                    ...(chosen?.npcId ? { npcId: chosen.npcId } : {}),
                    ...(handoutAudience !== "all" ? { audienceUserIds: [handoutAudience] } : {}),
                  });
                }}
                className="rounded-lg bg-[#c45c26] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#d9692f] disabled:opacity-50"
              >
                Projetar
              </button>
            </div>
          </div>
        </div>
      )}

      {subTab === "loot" && (
        <div className="space-y-3">
          <div className="space-y-2 rounded-xl border border-[#3a2a1c] bg-[#1a120e] p-3">
            <div className="flex items-center justify-between">
              <p className="font-semibold text-[#f0c36a]">Conceder Saque / Ouro</p>
              <button
                type="button"
                onClick={() => openSearch({ kind: "magic-item" })}
                className="text-[11px] text-[#d4a054] hover:underline"
              >
                Consultar itens ↗
              </button>
            </div>
            {partyMembersWithHero.length === 0 ? (
              <p className="text-[11px] text-[#8f7b65]">Nenhum herói ativo na mesa.</p>
            ) : (
              <>
                <select
                  value={effectiveLootHeroId}
                  onChange={(e) => setLootHeroId(e.target.value)}
                  className="w-full rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-xs text-[#f3e6d0]"
                >
                  {partyMembersWithHero.map((m) => (
                    <option key={m.heroId!} value={m.heroId!}>
                      {m.heroName ?? m.alias}
                    </option>
                  ))}
                </select>
                <div className="grid grid-cols-2 gap-2">
                  <label className="flex flex-col gap-1 text-[11px] text-[#b9a48a]">
                    Ouro (PO, ±)
                    <input
                      type="number"
                      value={lootGoldGp}
                      onChange={(e) => setLootGoldGp(e.target.value)}
                      className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-xs text-[#f3e6d0]"
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-[11px] text-[#b9a48a]">
                    ID do item (opcional)
                    <input
                      value={lootItemId}
                      onChange={(e) => setLootItemId(e.target.value)}
                      placeholder="ex.: ring-protection-1"
                      className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-xs text-[#f3e6d0]"
                    />
                  </label>
                </div>
                <label className="flex items-center gap-2 text-[11px] text-[#d6c3a9]">
                  <input
                    type="checkbox"
                    checked={!lootIdentified}
                    onChange={(e) => setLootIdentified(!e.target.checked)}
                    className="accent-[#c45c26]"
                  />
                  Ocultar propriedades mágicas (Não identificado para jogadores)
                </label>
                <input
                  value={lootNote}
                  onChange={(e) => setLootNote(e.target.value)}
                  placeholder="Nota opcional (ex.: Baú da cripta)"
                  className="w-full rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-xs text-[#f3e6d0]"
                />
                <button
                  type="button"
                  disabled={busy || !effectiveLootHeroId}
                  onClick={() => {
                    const gp = Number(lootGoldGp);
                    const goldDeltaCp =
                      Number.isFinite(gp) && gp !== 0 ? Math.round(gp * 100) : undefined;
                    const trimmedItem = lootItemId.trim() || undefined;
                    if (!goldDeltaCp && !trimmedItem) return;
                    void onSend({
                      type: "gm_grant_loot",
                      heroId: effectiveLootHeroId,
                      ...(goldDeltaCp ? { goldDeltaCp } : {}),
                      ...(trimmedItem ? { itemId: trimmedItem, quantity: 1 } : {}),
                      identified: lootIdentified,
                      ...(lootNote.trim() ? { note: lootNote.trim() } : {}),
                    });
                    setLootItemId("");
                  }}
                  className="w-full rounded-lg bg-[#c45c26] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#d9692f] disabled:opacity-50"
                >
                  Conceder agora
                </button>
              </>
            )}
          </div>

          <div className="space-y-2 rounded-xl border border-[#3a2a1c] bg-[#1a120e] p-3">
            <p className="font-semibold text-[#f0c36a]">
              Itens Não Identificados ({unidentifiedPartyItems.length})
            </p>
            {unidentifiedPartyItems.length === 0 ? (
              <p className="text-[11px] text-[#8f7b65]">
                Nenhum item oculto aguardando identificação na mesa.
              </p>
            ) : (
              <div className="space-y-1.5">
                {unidentifiedPartyItems.map((entry) => (
                  <div
                    key={entry.instanceId}
                    className="flex items-center justify-between gap-2 rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-[#f3e6d0]">{entry.realName}</p>
                      <p className="text-[10px] text-[#8f7b65]">Com {entry.heroName}</p>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void onSend({
                          type: "gm_identify_item",
                          heroId: entry.heroId,
                          instanceId: entry.instanceId,
                        })
                      }
                      className="shrink-0 rounded border border-emerald-700/60 bg-emerald-950/40 px-2 py-1 text-[10px] font-medium text-emerald-200 hover:bg-emerald-900/50"
                    >
                      Identificar
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-2 rounded-xl border border-[#3a2a1c] bg-[#1a120e] p-3">
            <p className="font-semibold text-[#f0c36a]">Registrar Efeito / Regra Manual</p>
            <input
              value={manualTitle}
              onChange={(e) => setManualTitle(e.target.value)}
              placeholder="Título (ex.: Desejo, Armadilha de Fosso)"
              className="w-full rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-xs text-[#f3e6d0]"
            />
            <textarea
              rows={2}
              value={manualSummary}
              onChange={(e) => setManualSummary(e.target.value)}
              placeholder="Resultado arbitrado pelo mestre..."
              className="w-full rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-xs text-[#f3e6d0]"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                value={manualRollExpr}
                onChange={(e) => setManualRollExpr(e.target.value)}
                placeholder="Rolagem opcional (2d6+3)"
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-xs text-[#f3e6d0]"
              />
              <select
                value={manualVisibility}
                onChange={(e) => setManualVisibility(e.target.value as "public" | "gm-secret")}
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-xs text-[#f3e6d0]"
              >
                <option value="public">Visível a todos</option>
                <option value="gm-secret">Segredo do mestre</option>
              </select>
            </div>
            <button
              type="button"
              disabled={busy || manualTitle.trim().length < 2 || manualSummary.trim().length < 2}
              onClick={() => {
                void onSend({
                  type: "gm_log_manual_effect",
                  title: manualTitle.trim(),
                  summary: manualSummary.trim(),
                  ...(manualRollExpr.trim() ? { rollExpr: manualRollExpr.trim() } : {}),
                  visibility: manualVisibility,
                });
                setManualTitle("");
                setManualSummary("");
                setManualRollExpr("");
              }}
              className="w-full rounded-lg border border-[#d4a054]/60 bg-[#261b14] px-3 py-1.5 text-xs font-medium text-[#f0c36a] hover:bg-[#332418] disabled:opacity-50"
            >
              Registrar no histórico da sessão
            </button>
          </div>

          {snapshot.artifactsEnabled !== false &&
            snapshot.campaignArtifacts &&
            snapshot.campaignArtifacts.length > 0 && (
              <div className="space-y-2 rounded-xl border border-[#d4a054]/45 bg-[#1a120e] p-3">
                <p className="font-semibold text-[#f0c36a]">
                  Artefatos & Revelações ({snapshot.campaignArtifacts.length})
                </p>
                <div className="space-y-2">
                  {snapshot.campaignArtifacts.map((art) => {
                    const playerIds = snapshot.members
                      .filter((m) => m.role === "player")
                      .map((m) => m.userId);
                    return (
                      <div
                        key={art.instanceId}
                        className="space-y-1.5 rounded-lg border border-[#3a2a1c] bg-[#140f0c] p-2.5 text-[11px]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[#f0c36a]">{art.name}</span>
                          <span className="text-[10px] text-[#9b866e]">
                            {art.holderLabel} · {art.equipState}
                          </span>
                        </div>
                        {art.powerSummary && (
                          <p className="text-[10px] text-[#b9a48a]">{art.powerSummary}</p>
                        )}
                        {art.revelations.length > 0 && (
                          <div className="space-y-1 border-t border-[#2a1f16] pt-1.5">
                            {art.revelations.map((rev) => (
                              <div
                                key={rev.id}
                                className="flex items-center justify-between gap-2"
                              >
                                <span className="truncate text-[#e6d7be]">
                                  {rev.title}{" "}
                                  <span className="text-[10px] text-[#8f7b65]">({rev.status})</span>
                                </span>
                                {rev.status !== "revealed" && (
                                  <button
                                    type="button"
                                    disabled={
                                      busy ||
                                      (rev.audienceUserIds.length === 0 && playerIds.length === 0)
                                    }
                                    onClick={() =>
                                      void onSend({
                                        type: "artifact_reveal",
                                        instanceId: art.instanceId,
                                        revelationId: rev.id,
                                        audienceUserIds:
                                          rev.audienceUserIds.length > 0
                                            ? rev.audienceUserIds
                                            : playerIds,
                                        expectedRevision: rev.revision,
                                      })
                                    }
                                    className="shrink-0 rounded bg-emerald-700 px-2 py-0.5 text-[10px] font-medium text-white disabled:opacity-40"
                                  >
                                    Revelar agora
                                  </button>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
        </div>
      )}

      {subTab === "sound" && (
        <div className="space-y-3">
          {/* Trilha musical dinâmica da sessão (controle global do Mestre, separado de SFX/ambiência) */}
          <div className="space-y-2 rounded-xl border border-[#d4a054]/35 bg-[#1d140f] p-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-semibold text-[#f0c36a]">
                Trilha musical da sessão
              </p>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                  snapshot.scene.musicMutedForAll
                    ? "border border-amber-500/60 bg-amber-950/60 text-amber-200"
                    : "border border-emerald-700/50 bg-emerald-950/40 text-emerald-300"
                }`}
              >
                {snapshot.scene.musicMutedForAll ? "Silenciada p/ todos" : "Ativa"}
              </span>
            </div>
            <button
              type="button"
              disabled={busy}
              aria-pressed={Boolean(snapshot.scene.musicMutedForAll)}
              onClick={() =>
                void onSend({
                  type: "session_set_music",
                  musicMutedForAll: !snapshot.scene.musicMutedForAll,
                })
              }
              className={`w-full rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition disabled:opacity-50 ${
                snapshot.scene.musicMutedForAll
                  ? "border-amber-400/70 bg-amber-800/70 text-amber-50 hover:bg-amber-700/80"
                  : "border-[#d4a054]/50 bg-[#2a1d14] text-[#f3e6d0] hover:border-[#d4a054]"
              }`}
            >
              {snapshot.scene.musicMutedForAll
                ? "Reativar música da sessão"
                : "Silenciar música para todos"}
            </button>
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="gm-panel-music-preset"
                className="text-[10px] text-[#b9a48a]"
              >
                Contexto em combate
              </label>
              <select
                id="gm-panel-music-preset"
                disabled={busy}
                value={resolveSafeMusicSessionPreset(snapshot.scene.musicPreset)}
                onChange={(e) =>
                  void onSend({
                    type: "session_set_music",
                    musicPreset: e.target.value as MusicSessionPresetId,
                  })
                }
                className="rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-0.5 text-[11px] text-[#f3e6d0]"
              >
                {MUSIC_SESSION_PRESET_IDS.map((id) => (
                  <option key={id} value={id}>
                    {MUSIC_PRESET_LABELS[id]}
                  </option>
                ))}
              </select>
            </div>
            <p className="text-[10px] leading-snug text-[#8f7b65]">
              Controla apenas a trilha musical desta sessão. Não altera dados, SFX,
              ambiência nem o mudo pessoal dos jogadores.
            </p>
          </div>

          <div className="space-y-2 rounded-xl border border-[#3a2a1c] bg-[#1a120e] p-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-[#d4a054]">Audiência do estímulo</span>
              <select
                value={audienceKind}
                onChange={(e) =>
                  setAudienceKind(e.target.value as "watch_only" | "awake_only" | "all")
                }
                className="rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-0.5 text-[11px] text-[#f3e6d0]"
              >
                <option value="watch_only">Só vigia</option>
                <option value="awake_only">Acordados</option>
                <option value="all">Todos</option>
              </select>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void onSend({
                    type: "soundboard_fire_cue",
                    cueId: "camp-shadow-pass",
                    fireMode: "perception",
                    audience,
                  })
                }
                className="rounded border border-[#d4a054]/50 bg-[#261b14] px-2.5 py-1 text-[10px] text-[#f0c36a]"
              >
                Disparar vulto tênue
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void onSend({
                    type: "soundboard_fire_cue",
                    cueId: "camp-bush-rustle",
                    fireMode: "perception",
                    audience,
                  })
                }
                className="rounded border border-[#d4a054]/50 bg-[#261b14] px-2.5 py-1 text-[10px] text-[#f0c36a]"
              >
                Disparar arbusto mexendo
              </button>
            </div>
          </div>

          <SoundboardPanel
            effectVolume={effectVolume}
            onEffectVolumeChange={(value) => {
              setEffects(value);
              setEffectVolume(value);
            }}
            activeLoops={activeLoops}
            ambientVolume={snapshot.scene.ambientVolume}
            onToggleLoop={(soundId) => {
              const next = new Set(activeLoops);
              if (next.has(soundId)) next.delete(soundId);
              else next.add(soundId);
              void onSend({
                type: "soundboard_set_loops",
                loops: Array.from(next),
                volume: snapshot.scene.ambientVolume,
              });
            }}
            onAmbientVolumeChange={(vol) =>
              void onSend({
                type: "soundboard_set_loops",
                loops: Array.from(activeLoops),
                volume: vol,
              })
            }
            onStopAllLoops={() =>
              void onSend({
                type: "soundboard_set_loops",
                loops: [],
                volume: snapshot.scene.ambientVolume,
              })
            }
            fireMode={fireMode}
            onFireModeChange={setFireMode}
            originPreset={originPreset}
            customOrigin={customSoundOrigin}
            pickingOrigin={pickingSoundOrigin}
            onSelectOriginPreset={(preset) => setOriginPreset(preset)}
            onTogglePickOrigin={() => {
              setOriginPreset("custom");
              onTogglePickSoundOrigin();
            }}
            onFireSound={(entry) => handleFireSound(entry)}
          />
        </div>
      )}

      {subTab === "vision" && (
        <div className="space-y-3">
          {isTheaterScene ? (
            <div className="rounded-xl border border-[#3a2a1c] bg-[#1a120e] p-3 text-[11px] text-[#b9a48a]">
              Cloud of War atua em mapas táticos 3D. Troque o espaço livre por um mapa na aba{" "}
              <strong className="text-[#f0c36a]">Direção</strong> ou inicie um encontro para
              controlar visão e iluminação.
            </div>
          ) : (
            <>
              {/* Modo Cloud of War + Iluminação Ambiente */}
              <div className="space-y-2.5 rounded-xl border border-[#4a668a]/50 bg-[#121925] p-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-semibold text-[#d7e6fa]">Cloud of War (D&amp;D 3.5)</p>
                  <span className="rounded-full bg-[#1d2b40] px-2 py-0.5 text-[10px] text-[#9fc1eb]">
                    {activeFogMode === "off"
                      ? "Desligado"
                      : activeFogMode === "individual"
                        ? "Individual"
                        : "Compartilhado"}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-1">
                  {(
                    [
                      ["off", "Desligado"],
                      ["individual", "Individual"],
                      ["party", "Grupo todo"],
                    ] as const
                  ).map(([mode, label]) => (
                    <button
                      key={mode}
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void onSend({
                          type: "vision_configure",
                          enabled: mode !== "off",
                          mode,
                        })
                      }
                      className={`rounded-lg border px-2 py-1.5 text-[11px] font-medium transition ${
                        activeFogMode === mode
                          ? "border-[#7aa6df] bg-[#1f314a] text-white"
                          : "border-[#2a374a] bg-[#141c28] text-[#9eb2cc] hover:border-[#7aa6df]/60"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div className="space-y-1">
                  <p className="text-[10px] font-medium uppercase tracking-wider text-[#8ea8c9]">
                    Iluminação ambiente
                  </p>
                  <div className="grid grid-cols-3 gap-1">
                    {(
                      [
                        ["bright", "☀️ Dia"],
                        ["dim", "🌙 Luar"],
                        ["darkness", "🌑 Breu"],
                      ] as const
                    ).map(([level, label]) => (
                      <button
                        key={level}
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void onSend({
                            type: "vision_configure",
                            ambientLight: level,
                          })
                        }
                        className={`rounded-lg border px-2 py-1.5 text-[11px] font-medium transition ${
                          activeAmbientLight === level
                            ? "border-[#d4a054] bg-[#2a1f14] text-[#f6d38f]"
                            : "border-[#2a374a] bg-[#141c28] text-[#9eb2cc]"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 border-t border-[#243247] pt-2">
                  <span className="text-[11px] text-[#a9bdd6]">Contorno da visão na tela do GM</span>
                  <button
                    type="button"
                    aria-pressed={gmFogContour}
                    onClick={onToggleGmFogContour}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium ${
                      gmFogContour
                        ? "border-[#7aa6df] bg-[#1f314a] text-[#eef5ff]"
                        : "border-[#2a374a] bg-[#141c28] text-[#8ea0b8]"
                    }`}
                  >
                    {gmFogContour ? "Ativo" : "Livre"}
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2 border-t border-[#243247] pt-2">
                  <span className="text-[11px] text-[#a9bdd6]">
                    Camuflagem 3.5 (20% penumbra / 50% breu)
                  </span>
                  <button
                    type="button"
                    disabled={busy}
                    aria-pressed={activeConcealment}
                    onClick={() =>
                      void onSend({
                        type: "vision_configure",
                        enforceConcealment: !activeConcealment,
                      })
                    }
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium ${
                      activeConcealment
                        ? "border-amber-500 bg-amber-950/60 text-amber-100"
                        : "border-[#2a374a] bg-[#141c28] text-[#8ea0b8]"
                    }`}
                  >
                    {activeConcealment ? "Ligada" : "Desligada"}
                  </button>
                </div>
              </div>

              {/* Ver pelos olhos de um herói específico */}
              <div className="space-y-2 rounded-xl border border-[#3a2a1c] bg-[#1a120e] p-3">
                <p className="font-semibold text-[#f0c36a]">Ver pelos olhos do jogador</p>
                <p className="text-[11px] text-[#b9a48a]">
                  Usa a projeção real do servidor — você vê exatamente o fog e os inimigos que aquele
                  herói recebe.
                </p>
                {snapshot.scene.party.length === 0 ? (
                  <p className="text-[11px] text-[#8f7b65]">Nenhum herói na mesa ainda.</p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {snapshot.scene.party.map((hero) => {
                      let senseTag = "";
                      try {
                        const race = getRace(hero.raceId);
                        senseTag =
                          race.vision.darkvisionFeet > 0
                            ? " · Escuro 18m"
                            : race.vision.lowLightMultiplier >= 2
                              ? " · Penumbra ×2"
                              : "";
                      } catch {
                        senseTag = "";
                      }
                      return (
                        <button
                          key={hero.id}
                          type="button"
                          onClick={() => onInspectAsHero(hero.id)}
                          className="rounded-lg border border-sky-700/60 bg-sky-950/40 px-2.5 py-1.5 text-[11px] font-medium text-sky-100 hover:border-sky-400"
                        >
                          👁 {hero.name}
                          {senseTag}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Fontes de luz da cena */}
              <div className="space-y-2 rounded-xl border border-[#3a2a1c] bg-[#1a120e] p-3">
                <p className="font-semibold text-[#f0c36a]">
                  Fontes de luz ({activeLightSources.length})
                </p>
                <div className="flex gap-1.5">
                  <select
                    value={placeLightKind}
                    onChange={(e) =>
                      setPlaceLightKind(
                        e.target.value as "campfire" | "torch" | "brazier" | "spell-light",
                      )
                    }
                    className="min-w-0 flex-1 rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2 py-1 text-[11px] text-[#f3e6d0]"
                  >
                    <option value="torch">Tocha (6m / 12m)</option>
                    <option value="campfire">Fogueira (4,5m / 7,5m)</option>
                    <option value="brazier">Braseiro (4,5m / 9m)</option>
                    <option value="spell-light">Magia: Luz (6m / 12m)</option>
                  </select>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      onSelectVisionTool(
                        visionTool?.kind === "place-light"
                          ? null
                          : { kind: "place-light", lightKind: placeLightKind },
                      )
                    }
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                      visionTool?.kind === "place-light"
                        ? "bg-amber-600 text-white"
                        : "border border-[#d4a054]/60 bg-[#2b1e14] text-[#f0c36a]"
                    }`}
                  >
                    {visionTool?.kind === "place-light" ? "Clique no mapa…" : "+ Colocar"}
                  </button>
                </div>

                {activeLightSources.length > 0 && (
                  <div className="space-y-1.5">
                    {activeLightSources.map((src) => (
                      <div
                        key={src.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-medium text-[#f3e6d0]">{src.label}</p>
                          <p className="text-[10px] text-[#8f7b65]">
                            {src.brightFeet}/{src.dimFeet} pés ·{" "}
                            {src.anchor.kind === "cell"
                              ? `(${src.anchor.position.x},${src.anchor.position.y})`
                              : "Segue herói"}
                          </p>
                        </div>
                        <div className="flex shrink-0 gap-1">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void onSend({
                                type: "vision_upsert_light",
                                source: { ...src, active: !src.active },
                              })
                            }
                            className={`rounded px-2 py-0.5 text-[10px] font-medium ${
                              src.active
                                ? "bg-amber-700/80 text-amber-50"
                                : "bg-[#2a221c] text-[#8f7b65]"
                            }`}
                          >
                            {src.active ? "Acesa" : "Apagada"}
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void onSend({ type: "vision_remove_light", sourceId: src.id })
                            }
                            className="rounded bg-[#3a1f1b] px-1.5 py-0.5 text-[10px] text-red-200 hover:bg-[#572922]"
                            title="Remover fonte de luz"
                          >
                            ✕
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Atalho para dar/tirar fonte de luz móvel (tocha/lanternas/pedra solar) em cada herói */}
                {snapshot.scene.party.length > 0 && (
                  <div className="space-y-1.5 border-t border-[#2a1f16] pt-2">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[10px] text-[#b9a48a]">Luz móvel em herói:</p>
                      <select
                        value={heroLightItem}
                        onChange={(e) =>
                          setHeroLightItem(
                            e.target.value as
                              | "torch"
                              | "lantern-hooded"
                              | "lantern-bullseye"
                              | "sunrod",
                          )
                        }
                        className="rounded border border-[#3a2a1c] bg-[#140f0c] px-1.5 py-0.5 text-[10px] text-[#f3e6d0]"
                      >
                        <option value="torch">Tocha (6m/12m)</option>
                        <option value="lantern-hooded">Lanterna coberta (9m/18m)</option>
                        <option value="lantern-bullseye">Furta-fogo (cone 18m)</option>
                        <option value="sunrod">Pedra solar (9m/18m)</option>
                      </select>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {snapshot.scene.party.map((hero) => {
                        const lightId = `hero-light:${hero.id}:${heroLightItem}`;
                        const lit = activeLightSources.some((s) => s.id === lightId && s.active);
                        return (
                          <button
                            key={hero.id}
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void onSend({
                                type: "hero_toggle_light",
                                heroId: hero.id,
                                itemId: heroLightItem,
                                active: !lit,
                              })
                            }
                            className={`rounded border px-2 py-0.5 text-[10px] ${
                              lit
                                ? "border-[#d97736] bg-[#361d10] text-[#ffd4ad]"
                                : "border-[#3a2a1c] bg-[#140f0c] text-[#9eb2cc]"
                            }`}
                          >
                            🔥 {hero.name} ({LIGHT_SOURCE_PRESETS[heroLightItem].brightFeet}/
                            {LIGHT_SOURCE_PRESETS[heroLightItem].dimFeet}p)
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Furtividade (Observar vs. Esconder-se 3.5) em combate */}
              {enemyCombatants.length > 0 && (
                <div className="space-y-2 rounded-xl border border-[#3a2a1c] bg-[#1a120e] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-semibold text-[#f0c36a]">Furtividade (Esconder-se)</p>
                    <label className="flex items-center gap-1 text-[10px] text-[#b9a48a]">
                      CD
                      <input
                        type="number"
                        min={1}
                        max={50}
                        value={stealthHideTotal}
                        onChange={(e) => setStealthHideTotal(Math.max(1, Number(e.target.value) || 15))}
                        className="w-12 rounded border border-[#3a2a1c] bg-[#140f0c] px-1.5 py-0.5 text-center text-[11px] text-[#f3e6d0]"
                      />
                    </label>
                  </div>
                  <p className="text-[10px] text-[#8f7b65]">
                    Inimigos furtivos só aparecem para heróis cujo Observar passivo (com −1/3 m)
                    vence a CD, ou quando atacam. Após um teste ativo de Observar, marque quem detectou; a visão individual permanece restrita ao observador. Em visão compartilhada, o grupo recebe a união das detecções.
                  </p>
                  <div className="space-y-1">
                    {enemyCombatants.map((enemy) => {
                      const entry = stealthedUnits[enemy.id];
                      return (
                        <div
                          key={enemy.id}
                          className="space-y-2 rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-[11px] text-[#f3e6d0]">
                            {enemy.name}
                            {entry ? (
                              <span className="ml-1.5 text-[10px] text-purple-300">
                                (Esconder-se {entry.hideTotal})
                              </span>
                            ) : null}
                          </span>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void onSend({
                                type: "vision_set_stealth",
                                combatantId: enemy.id,
                                stealthed: !entry,
                                hideTotal: stealthHideTotal,
                              })
                            }
                            className={`rounded px-2 py-0.5 text-[10px] font-medium ${
                              entry
                                ? "bg-purple-800/80 text-purple-100"
                                : "bg-[#2a221c] text-[#b9a48a] hover:text-white"
                            }`}
                          >
                            {entry ? "Remover furtividade" : "Ocultar"}
                          </button>
                          </div>
                          {entry && activeFogMode !== "off" && (
                            <div className="space-y-1.5 border-t border-[#3a2a1c] pt-2">
                              <p className="text-[10px] font-medium text-[#b9a48a]">Adjudicar Observar · quem detectou?</p>
                              <div className="flex flex-wrap gap-1">
                                {combatants.filter(c=>c.team==="party").map(observer=>{
                                  const spotted=entry.spottedByHeroIds?.includes(observer.id)??false;
                                  return <button key={observer.id} type="button" disabled={busy}
                                    aria-pressed={spotted} aria-label={`${observer.name}: ${spotted?"revogar detecção":"marcar detecção"} de ${enemy.name}`}
                                    onClick={()=>void onSend({type:"vision_set_spotted",combatantId:enemy.id,observerId:observer.id,spotted:!spotted})}
                                    className={`min-h-8 rounded-md border px-2 py-1 text-[11px] ${spotted?"border-emerald-600 bg-emerald-950 text-emerald-200":"border-[#3a2a1c] text-[#b9a48a] hover:border-[#f0c36a]"}`}>
                                    {spotted?"✓ ":""}{observer.name}
                                  </button>;
                                })}
                              </div>
                              <p className="text-[10px] text-[#8f7b65]">Registra a decisão do Mestre, sem rolar dados nem gastar ações. Revogar a marcação não anula Observar passivo. Não ignora paredes, invisibilidade ou ocultação manual.</p>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Pincel manual do Mestre */}
              <div className="space-y-2 rounded-xl border border-[#3a2a1c] bg-[#1a120e] p-3">
                <p className="font-semibold text-[#f0c36a]">Pincel manual &amp; Memória</p>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      onSelectVisionTool(
                        visionTool?.kind === "brush-reveal" ? null : { kind: "brush-reveal" },
                      )
                    }
                    className={`rounded-lg border py-1.5 text-[11px] font-medium ${
                      visionTool?.kind === "brush-reveal"
                        ? "border-emerald-400 bg-emerald-900/60 text-emerald-100"
                        : "border-[#3a2a1c] bg-[#140f0c] text-[#d6c3a9]"
                    }`}
                  >
                    {visionTool?.kind === "brush-reveal" ? "Clique p/ revelar…" : "Revelar área"}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      onSelectVisionTool(
                        visionTool?.kind === "brush-hide" ? null : { kind: "brush-hide" },
                      )
                    }
                    className={`rounded-lg border py-1.5 text-[11px] font-medium ${
                      visionTool?.kind === "brush-hide"
                        ? "border-red-400 bg-red-950/70 text-red-100"
                        : "border-[#3a2a1c] bg-[#140f0c] text-[#d6c3a9]"
                    }`}
                  >
                    {visionTool?.kind === "brush-hide" ? "Clique p/ esconder…" : "Esconder área"}
                  </button>
                </div>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void onSend({ type: "vision_gm_brush", action: "clear-override" })
                    }
                    className="flex-1 rounded-lg border border-[#3a2a1c] bg-[#140f0c] py-1 text-[10px] text-[#b9a48a] hover:text-white"
                  >
                    Limpar pincel (
                    {(activeVisionState?.gmOverride.forcedVisible.length ?? 0) +
                      (activeVisionState?.gmOverride.forcedHidden.length ?? 0)}
                    )
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void onSend({ type: "vision_gm_brush", action: "reset-explored" })
                    }
                    className="flex-1 rounded-lg border border-[#3a2a1c] bg-[#140f0c] py-1 text-[10px] text-[#b9a48a] hover:text-white"
                  >
                    Resetar memória
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
