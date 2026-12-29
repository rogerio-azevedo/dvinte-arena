"use client";
import {startLocalHellfireWandPractice,restoreLocalHellfireWandPractice,commitLocalHellfireWandPractice,dispatchLocalHellfireWandPractice,localHellfireAcceptsOrdinaryAction,LOCAL_HELLFIRE_WAND_JOURNAL} from "@/lib/game/local-hellfire-wand-host";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { ArenaClient } from "./ArenaClient";
import {startLocalDancingPractice,restoreLocalDancingPractice,dispatchLocalDancingPractice,commitLocalDancingPractice,LOCAL_DANCING_JOURNAL} from "@/lib/game/local-dancing-practice";
import { createLocalRoundContext,continueLocalRoundContext,restoreLocalRoundContext,stripLocalRoundContext,LOCAL_ROUND_ITEM_JOURNAL } from "@/lib/game/local-round-items";
import { startLocalAlignWeaponPilot,restoreLocalAlignWeaponPilot,commitLocalEquipmentPilots,stripLocalAlignWeaponPilot,LOCAL_ALIGN_WEAPON_JOURNAL } from "@/lib/game/local-align-weapon";
import { CharacterAvatar } from "./CharacterAvatar";
import {
  AnyspellDomainSlotCard,
  type AnyspellPreparePayload,
} from "./sheet/AnyspellDomainSlotCard";
import { summarizeBuild } from "@/lib/game/build-character";
import { abilityModifier } from "@/lib/rules/character";
import { anyspellDomainEntryId, isAnyspellSpellId } from "@/lib/rules/anyspell";
import { effectiveCasterProgressions } from "@/lib/game/multiclass";
import {
  fetchPlayableCampaignHeroes,
  requestLocalSandboxSnapshots,
} from "@/lib/client/arena-sandbox";
import {
  EMPTY_CHARACTERS,
  ensureCharacters,
  loadCharacters,
  refreshCharacters,
  subscribeCharacters,
} from "@/lib/client/characters";
import type { ExtendedEquipmentCommand } from "@/lib/client/equipment";
import { stepMonsterAction } from "@/lib/ai/tactics";
import { DIFFICULTIES } from "@/lib/campaign/adaptive";
import { defaultPilotParty } from "@/lib/campaign/party";
import {
  SANDBOX_GLOBAL_NOTICE,
  SANDBOX_TRAINING_BADGE,
  deriveLobbyProgressionPolicy,
  heroRefKey,
  isMixedSandboxComposition,
  type PlayableHeroRef,
  type SelectableCampaignHeroSummary,
} from "@/lib/game/arena-sandbox";
import {
  applyPlayerAction,
  defaultAerialDemoParty,
  defaultHandholdDemoParty,
  expireArenaPendingRolls,
  startArenaCombat,
  startTacticalScenarioCombat,
  TACTICAL_SCENARIOS,
  type TacticalScenarioId,
} from "@/lib/game/arena-session";
import { hasBlockingPendingRolls } from "@/lib/rules/interactive-rolls";
import { mergeTally, tallyDamage, type DamageTally } from "@/lib/game/damage-meter";
import { applyInventoryEquipmentCommand } from "@/lib/game/inventory";
import { rollLoot } from "@/lib/game/loot";
import { formatClassSummaryPt } from "@/lib/game/multiclass";
import { MAX_PARTY_SIZE, MAX_STAGE, mergeProgress, partyXpGain } from "@/lib/game/progression";
import {
  parseArmorOfDragonshapeItemId,
  sanitizeDragonshapeChargeLedger,
  type DragonshapePersistenceCapabilities,
} from "@/lib/rules/armor-dragonshape";
import { currentActor } from "@/lib/rules/combat/engine";
import type { AnimalCompanionRecord } from "@/lib/rules/companions";
import { canAct } from "@/lib/rules/conditions";
import type { AiDifficulty, CharacterBuild, CombatAction, CombatState, StageReward } from "@/lib/rules/types";

const LOCAL_ARENA_DRAGONSHAPE_PERSISTENCE: DragonshapePersistenceCapabilities = {
  context: "arena-sandbox",
  persistsInstanceDailyLedger: true,
  hasAuthoritativeGameClock: true,
  hasAuthoritativeRestEpoch: true,
  enforcesRevisionCas: false,
  writesGlobalEconomy: false,
  isIsolatedSandbox: true,
};

function applyLocalDragonshapeTrainingFamiliarity(
  party: CharacterBuild[],
  confirmForArmorColor: boolean,
): CharacterBuild[] {
  if (!confirmForArmorColor) return party;
  return party.map((build) => {
    const color = parseArmorOfDragonshapeItemId(build.armorId);
    if (!color) return build;
    const existing = build.familiarDragonColors ?? [];
    if (existing.includes(color)) return build;
    return {
      ...build,
      familiarDragonColors: [...existing, color],
    };
  });
}

function carryDragonshapeChargesToBuilds(
  targetBuilds: CharacterBuild[],
  liveCombat: CombatState | null,
): CharacterBuild[] {
  if (!liveCombat) return targetBuilds;
  return targetBuilds.map((build) => {
    const unit = liveCombat.combatants.find((c) => c.id === build.id);
    const merged = sanitizeDragonshapeChargeLedger({
      ...(build.armorDragonshapeCharges ?? {}),
      ...(unit?.armorDragonshapeCharges ?? {}),
    });
    if (Object.keys(merged).length === 0) return build;
    return {
      ...build,
      armorDragonshapeCharges: merged,
    };
  });
}

const LOCAL_ARENA_SESSION_KEY = "dvinte.localArena.activeRun.v1";

interface PersistedLocalArenaRun {
  builds: CharacterBuild[];
  companions: AnimalCompanionRecord[];
  stage: number;
  title: string;
  combat: CombatState;
  damageHistory: DamageTally;
  tacticalMode: boolean;
  scenarioId: TacticalScenarioId | null;
  runIsSandbox: boolean;
  activeSandboxRefs: PlayableHeroRef[];
}

function monstersActing(combat: CombatState | null): boolean {
  if (
    !combat ||
    combat.status !== "active" ||
    combat.pendingAoo ||
    hasBlockingPendingRolls(combat)
  ) {
    return false;
  }
  if (combat.initiative.length === 0) return false;
  const actor = currentActor(combat);
  return actor.team === "monsters" && canAct(actor);
}

type LocalRoundMode = "new-isolated" | "carry-isolated" | "disabled";
function trainingRoundContext(mode:LocalRoundMode,party:CharacterBuild[],previous:CombatState|null){
  if(mode==="disabled"||typeof window==="undefined")return undefined;
  try {
    const storage=window.sessionStorage;
    const encounterId=window.crypto.randomUUID();
    return mode==="new-isolated"
      ? createLocalRoundContext(party,storage,window.crypto.randomUUID(),encounterId)
      : continueLocalRoundContext(previous?.roundItemContext,storage,encounterId);
  } catch {return undefined;}
}
function commitLocalCombat(previous:CombatState,next:CombatState):CombatState{
  try {
    const equipment=commitLocalEquipmentPilots(previous,next,window.sessionStorage);
    return commitLocalHellfireWandPractice(previous,commitLocalDancingPractice(previous,equipment,window.sessionStorage),window.sessionStorage);
  } catch {return stripLocalAlignWeaponPilot(stripLocalRoundContext(previous));}
}
function startIsolatedAlignPilot(state:CombatState,builds:CharacterBuild[],newRun:boolean,hellfireOptIn=false){
  if(!newRun)return state;
  try{
    const infused=startLocalHellfireWandPractice(state,builds,window.sessionStorage,window.crypto.randomUUID(),hellfireOptIn);
    if(infused.localHellfireWandPractice)return infused;
    const aligned=startLocalAlignWeaponPilot(state,builds,window.sessionStorage,window.crypto.randomUUID());
    return startLocalDancingPractice(aligned,builds,window.sessionStorage,window.crypto.randomUUID(),true);
  }catch{return state;}
}

function nextCombatSeed(): number {
  return Date.now() % 100000;
}

function currentTimestampMs(): number {
  return Date.now();
}

export function LocalArena() {
  const router = useRouter();
  const roster = useSyncExternalStore(
    subscribeCharacters,
    loadCharacters,
    () => EMPTY_CHARACTERS,
  );
  const [campaignHeroes, setCampaignHeroes] = useState<
    SelectableCampaignHeroSummary[]
  >([]);
  const [accountCompanions, setAccountCompanions] = useState<
    AnimalCompanionRecord[]
  >([]);
  const [sandboxEnabled, setSandboxEnabled] = useState(false);
  const [selectedRefs, setSelectedRefs] = useState<PlayableHeroRef[]>([]);
  const [activeSandboxRefs, setActiveSandboxRefs] = useState<PlayableHeroRef[]>([]);
  const [runIsSandbox, setRunIsSandbox] = useState(false);
  const [builds, setBuilds] = useState<CharacterBuild[]>([]);
  const [companions, setCompanions] = useState<AnimalCompanionRecord[]>([]);
  const [placementWarnings, setPlacementWarnings] = useState<string[]>([]);
  const [stage, setStage] = useState(1);
  const [title, setTitle] = useState("");
  const [combat, setCombat] = useState<CombatState | null>(null);
  const [reward, setReward] = useState<StageReward | null>(null);
  const [damageHistory, setDamageHistory] = useState<DamageTally>({});
  const [error, setError] = useState<string | null>(null);
  const [loadingSandbox, setLoadingSandbox] = useState(false);
  const [precombatOverrides, setPrecombatOverrides] = useState<Record<string, CharacterBuild>>({});
  const [sandboxPreloaded, setSandboxPreloaded] = useState<{
    key: string;
    builds: CharacterBuild[];
    companions: AnimalCompanionRecord[];
  } | null>(null);
  const [presenting, setPresenting] = useState(false);
  const [labDifficulty, setLabDifficulty] = useState<AiDifficulty>("heroic");
  const [fallImpactEnabled, setFallImpactEnabled] = useState(false);
  const [tacticalMode, setTacticalMode] = useState(false);
  const [dragonshapeLocalFamiliarity, setDragonshapeLocalFamiliarity] = useState(false);
  const [trainingSetupOpen, setTrainingSetupOpen] = useState(false);
  const [hellfireWandOptIn,setHellfireWandOptIn]=useState(false);
  const [trainingDemoAccepted, setTrainingDemoAccepted] = useState(false);
  const [scenarioId, setScenarioId] = useState<TacticalScenarioId | null>(null);
  const [sessionId, setSessionId] = useState(0);
  const busy = monstersActing(combat);
  const claimed = useRef<string | null>(null);
  const sessionHydratedRef = useRef(false);

  useEffect(() => {
    void ensureCharacters();
    void fetchPlayableCampaignHeroes()
      .then((res) => {
        setSandboxEnabled(res.sandboxEnabled);
        setCampaignHeroes(res.campaignHeroes);
        setAccountCompanions(res.accountCompanions ?? []);
      })
      .catch(() => {
        setSandboxEnabled(false);
        setCampaignHeroes([]);
        setAccountCompanions([]);
      });
    // Preserva combate ativo no reload (inclusive rolagens pendentes sem reiniciar prazo de 10s)
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (cancelled || typeof window === "undefined") return;
      try {
        const raw = window.sessionStorage.getItem(LOCAL_ARENA_SESSION_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as PersistedLocalArenaRun;
          if (parsed?.combat && parsed.combat.status === "active" && Array.isArray(parsed.builds)) {
            const isolated=Boolean(parsed.runIsSandbox||parsed.tacticalMode);
            const custodyRestored=restoreLocalDancingPractice(restoreLocalHellfireWandPractice(parsed.combat,window.sessionStorage,isolated),window.sessionStorage,isolated);
            const restored=restoreLocalAlignWeaponPilot(restoreLocalRoundContext(custodyRestored,window.sessionStorage,isolated),window.sessionStorage,isolated);
            const exp = expireArenaPendingRolls(restored, currentTimestampMs());
            setBuilds(parsed.builds);
            setCompanions(parsed.companions ?? []);
            setStage(parsed.stage ?? 1);
            setTitle(parsed.title ?? "Arena Local");
            setDamageHistory(parsed.damageHistory ?? {});
            setTacticalMode(Boolean(parsed.tacticalMode));
            setScenarioId(parsed.scenarioId ?? null);
            setRunIsSandbox(Boolean(parsed.runIsSandbox));
            setActiveSandboxRefs(parsed.activeSandboxRefs ?? []);
            setCombat(exp.changed ? commitLocalCombat(restored,exp.combat) : restored);
          }
        }
      } catch {
        // Ignora snapshot corrompido
      } finally {
        sessionHydratedRef.current = true;
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (typeof window === "undefined" || !sessionHydratedRef.current) return;
    try {
      if (!combat || combat.status !== "active") {
        window.sessionStorage.removeItem(LOCAL_ARENA_SESSION_KEY);
        return;
      }
      const snapshot: PersistedLocalArenaRun = {
        builds,
        companions,
        stage,
        title,
        combat,
        damageHistory,
        tacticalMode,
        scenarioId,
        runIsSandbox,
        activeSandboxRefs,
      };
      window.sessionStorage.setItem(LOCAL_ARENA_SESSION_KEY, JSON.stringify(snapshot));
    } catch {
      // Ignora limite de quota do sessionStorage
    }
  }, [
    combat,
    builds,
    companions,
    stage,
    title,
    damageHistory,
    tacticalMode,
    scenarioId,
    runIsSandbox,
    activeSandboxRefs,
  ]);

  const selectionIsSandbox =
    deriveLobbyProgressionPolicy(selectedRefs) === "sandbox";
  const selectionIsMixed = isMixedSandboxComposition(selectedRefs);
  const selectionKey = selectedRefs.map(heroRefKey).join("|");
  const activePreloadedSandbox =
    sandboxPreloaded && sandboxPreloaded.key === selectionKey ? sandboxPreloaded : null;

  const selectedAccountBuildsForPrep = selectedRefs
    .filter(
      (ref): ref is { kind: "account-character"; characterId: string } =>
        ref.kind === "account-character",
    )
    .map((ref) => {
      const base = roster.find((c) => c.id === ref.characterId);
      if (!base) return null;
      return precombatOverrides[base.id] ?? base;
    })
    .filter((b): b is CharacterBuild => Boolean(b));

  const precombatAnyspellCandidates: CharacterBuild[] = (
    selectionIsSandbox
      ? (activePreloadedSandbox?.builds ?? [])
      : selectedAccountBuildsForPrep
  ).filter((b) =>
    Object.values(b.grimoire?.domainPreparedSpells ?? {}).some((id) => isAnyspellSpellId(id)),
  );

  async function preloadSandboxForAnyspell() {
    if (!selectionIsSandbox || selectedRefs.length === 0 || loadingSandbox) return;
    setLoadingSandbox(true);
    setError(null);
    try {
      const snapshot = await requestLocalSandboxSnapshots(selectedRefs);
      setSandboxPreloaded({
        key: selectionKey,
        builds: snapshot.builds,
        companions: snapshot.companions ?? [],
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Não foi possível carregar a cópia isolada para preparo pré-combate.",
      );
    } finally {
      setLoadingSandbox(false);
    }
  }

  async function runLocalPrecombatAnyspell(
    targetBuild: CharacterBuild,
    command:
      | ({ action: "prepare-anyspell" } & AnyspellPreparePayload)
      | { action: "clear-anyspell"; domainSlotCircle: 3 | 6; entryId: string; progressionId?: string },
  ): Promise<boolean> {
    const res = await fetch("/api/arena/local/anyspell-prepare", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ build: targetBuild, command }),
    });
    const body = (await res.json()) as { build?: CharacterBuild; error?: string };
    if (!res.ok || !body.build) {
      throw new Error(body.error ?? "Não foi possível preparar Anyspell pré-combate.");
    }
    const nextBuild = body.build;
    if (selectionIsSandbox) {
      setSandboxPreloaded((prev) =>
        prev && prev.key === selectionKey
          ? {
              ...prev,
              builds: prev.builds.map((b) => (b.id === targetBuild.id ? nextBuild : b)),
            }
          : prev,
      );
    } else {
      setPrecombatOverrides((prev) => ({
        ...prev,
        [targetBuild.id]: nextBuild,
      }));
    }
    return true;
  }

  function isSelected(ref: PlayableHeroRef): boolean {
    const key = heroRefKey(ref);
    return selectedRefs.some((item) => heroRefKey(item) === key);
  }

  function toggleRef(ref: PlayableHeroRef) {
    const key = heroRefKey(ref);
    setSelectedRefs((current) => {
      if (current.some((item) => heroRefKey(item) === key)) {
        return current.filter((item) => heroRefKey(item) !== key);
      }
      if (current.length >= MAX_PARTY_SIZE) return current;
      return [...current, ref];
    });
  }

  function resetPresentation() {
    setPresenting(false);
    setSessionId((id) => id + 1);
  }

  function returnToSelection() {
    if (typeof window !== "undefined") {
      try {
        window.sessionStorage.removeItem(LOCAL_ARENA_SESSION_KEY);
        window.sessionStorage.removeItem(LOCAL_ROUND_ITEM_JOURNAL);
        window.sessionStorage.removeItem(LOCAL_ALIGN_WEAPON_JOURNAL);
        window.sessionStorage.removeItem(LOCAL_DANCING_JOURNAL);
        window.sessionStorage.removeItem(LOCAL_HELLFIRE_WAND_JOURNAL);
      } catch {
        // ignore
      }
    }
    setCombat(null);
    setReward(null);
    setError(null);
    setStage(1);
    setDamageHistory({});
    setTacticalMode(false);
    setTrainingSetupOpen(false);
    setTrainingDemoAccepted(false);
    setHellfireWandOptIn(false);
    setFallImpactEnabled(false);
    setScenarioId(null);
    setRunIsSandbox(false);
    setActiveSandboxRefs([]);
    setPrecombatOverrides({});
    setSandboxPreloaded(null);
    setBuilds([]);
    setCompanions([]);
    setPlacementWarnings([]);
    claimed.current = null;
    resetPresentation();
  }

  function returnToLobby() {
    returnToSelection();
    router.push("/lobby");
  }

  function start(
    nextStage = 1,
    party = builds,
    partyCompanions: AnimalCompanionRecord[] = companions,
    roundMode:LocalRoundMode="disabled",
  ) {
    const seed = nextCombatSeed();
    const preparedParty = applyLocalDragonshapeTrainingFamiliarity(
      party,
      dragonshapeLocalFamiliarity,
    );
    const started = startArenaCombat({
      builds: preparedParty,
      companions: partyCompanions,
      stage: nextStage,
      seed,
      autoMonsters: false,
      interactiveRolls: {
        enabled: true,
        defaultTimeoutMs: 10_000,
        nowMs: currentTimestampMs(),
      },
      dragonshapePersistence: LOCAL_ARENA_DRAGONSHAPE_PERSISTENCE,
      dragonshapeClock: { restEpoch: 1, day: 1, elapsedSeconds: 0 },
      ...(roundMode!=="disabled"?{weaponThrowingPractice:true as const,fleshrakerPoisonPractice:true as const,fleshrakerPounceTripPractice:true as const,fleshrakerPounceGrapplePractice:true as const,fleshrakerPinnedRakePractice:true as const}:{}),
      roundItemContext:trainingRoundContext(roundMode,preparedParty,combat),
      ...((nextStage>1||roundMode==="carry-isolated")&&combat?{previousWeaponCommandCombat:combat}:{}),
    });
    setStage(nextStage);
    setTitle(started.title);
    setError(null);
    setPlacementWarnings(started.warnings);
    setReward(null);
    setTacticalMode(false);
    setScenarioId(null);
    claimed.current = null;
    resetPresentation();
    setCombat(startIsolatedAlignPilot(started.combat,preparedParty,roundMode==="new-isolated",hellfireWandOptIn));
  }

  async function begin() {
    if (selectedRefs.length === 0 || loadingSandbox) return;
    if (selectionIsSandbox) {
      if (activePreloadedSandbox) {
        setActiveSandboxRefs(selectedRefs);
        setRunIsSandbox(true);
        setBuilds(activePreloadedSandbox.builds);
        setCompanions(activePreloadedSandbox.companions);
        setDamageHistory({});
        start(1, activePreloadedSandbox.builds, activePreloadedSandbox.companions,"new-isolated");
        return;
      }
      setLoadingSandbox(true);
      setError(null);
      try {
        const snapshot = await requestLocalSandboxSnapshots(selectedRefs);
        const snapCompanions = snapshot.companions ?? [];
        setActiveSandboxRefs(selectedRefs);
        setRunIsSandbox(true);
        setBuilds(snapshot.builds);
        setCompanions(snapCompanions);
        setDamageHistory({});
        start(1, snapshot.builds, snapCompanions,"new-isolated");
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Não foi possível preparar a instância de treino.",
        );
      } finally {
        setLoadingSandbox(false);
      }
      return;
    }

    const selectedAccountIds = new Set(
      selectedRefs
        .filter(
          (ref): ref is { kind: "account-character"; characterId: string } =>
            ref.kind === "account-character",
        )
        .map((ref) => ref.characterId),
    );
    const party = roster
      .filter((c) => selectedAccountIds.has(c.id))
      .map((c) => structuredClone(precombatOverrides[c.id] ?? c));
    if (party.length === 0) return;
    const partyCompanions = accountCompanions.filter((c) =>
      selectedAccountIds.has(c.ownerEntityId),
    );
    setRunIsSandbox(false);
    setActiveSandboxRefs([]);
    setBuilds(party);
    setCompanions(partyCompanions);
    setDamageHistory({});
    start(1, party, partyCompanions);
  }

  async function startTactical(
    targetScenarioId: TacticalScenarioId,
    retryParty?: CharacterBuild[],
    retryCompanions?: AnimalCompanionRecord[],
  ) {
    if (loadingSandbox || (!retryParty && selectedRefs.length === 0 && !trainingDemoAccepted)) return;
    let party = retryParty;
    let partyCompanions: AnimalCompanionRecord[] = retryCompanions ?? companions;
    let nextSandbox = runIsSandbox;
    if (targetScenarioId === "vertical-climb-practice") {
      // Treino deliberadamente fictício: nunca carrega ou altera ficha de conta/campanha.
      party = defaultHandholdDemoParty();
      partyCompanions = [];
      nextSandbox = false;
      setActiveSandboxRefs([]);
    }
    if (!party) {
      if (selectionIsSandbox) {
        if (activePreloadedSandbox) {
          party = activePreloadedSandbox.builds;
          partyCompanions = activePreloadedSandbox.companions;
          nextSandbox = true;
          setActiveSandboxRefs(selectedRefs);
        } else {
          setLoadingSandbox(true);
          setError(null);
          try {
            const snapshot = await requestLocalSandboxSnapshots(selectedRefs);
            party = snapshot.builds;
            partyCompanions = snapshot.companions ?? [];
            nextSandbox = true;
            setActiveSandboxRefs(selectedRefs);
          } catch (err) {
            setError(
              err instanceof Error
                ? err.message
                : "Não foi possível preparar a instância de treino.",
            );
            setLoadingSandbox(false);
            return;
          } finally {
            setLoadingSandbox(false);
          }
        }
      } else {
        const selectedAccountIds = new Set(
          selectedRefs
            .filter(
              (ref): ref is { kind: "account-character"; characterId: string } =>
                ref.kind === "account-character",
            )
            .map((ref) => ref.characterId),
        );
        const chosen = roster
          .filter((c) => selectedAccountIds.has(c.id))
          .map((c) => structuredClone(precombatOverrides[c.id] ?? c));
        if (chosen.length > 0) {
          party = chosen;
        } else if (targetScenarioId === "aerial-dragon") {
          party = defaultAerialDemoParty();
        } else {
          party = defaultPilotParty().slice(0, 2);
        }
        partyCompanions =
          chosen.length > 0
            ? accountCompanions.filter((c) => selectedAccountIds.has(c.ownerEntityId))
            : [];
        nextSandbox = false;
        setActiveSandboxRefs([]);
      }
    }

    const seed = retryParty
      ? ((combat?.seed ?? 0) + 1) % 100000
      : 4201 + TACTICAL_SCENARIOS.findIndex((s) => s.id === targetScenarioId) * 17;
    try {
      const preparedParty = applyLocalDragonshapeTrainingFamiliarity(
        party,
        dragonshapeLocalFamiliarity,
      );
      const started = startTacticalScenarioCombat({
        scenarioId: targetScenarioId,
        builds: preparedParty,
        companions: partyCompanions,
        seed,
        difficulty: labDifficulty,
        fallImpactEnabled,
        autoMonsters: false,
        interactiveRolls: {
          enabled: true,
          defaultTimeoutMs: 10_000,
          nowMs: currentTimestampMs(),
        },
        dragonshapePersistence: LOCAL_ARENA_DRAGONSHAPE_PERSISTENCE,
        dragonshapeClock: { restEpoch: 1, day: 1, elapsedSeconds: 0 },
        weaponThrowingPractice:true,
        fleshrakerPoisonPractice:true,
        fleshrakerPounceTripPractice:true,
        fleshrakerPounceGrapplePractice:true,
        fleshrakerPinnedRakePractice:true,
        roundItemContext:trainingRoundContext(retryParty?"carry-isolated":"new-isolated",preparedParty,combat),
        ...(retryParty&&combat?{previousWeaponCommandCombat:combat}:{}),
      });
      setRunIsSandbox(nextSandbox);
      setBuilds(party);
      setCompanions(partyCompanions);
      setPlacementWarnings(started.warnings);
      setDamageHistory({});
      setStage(1);
      setTitle(started.title);
      setError(null);
      setReward(null);
      setTacticalMode(true);
      setScenarioId(targetScenarioId);
      claimed.current = null;
      resetPresentation();
      setCombat(startIsolatedAlignPilot(started.combat,preparedParty,!retryParty,hellfireWandOptIn));
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Não foi possível iniciar o cenário tático.",
      );
    }
  }

  async function rematch() {
    if (!combat || combat.status !== "party_lost") return;
    if (runIsSandbox && activeSandboxRefs.length > 0) {
      setLoadingSandbox(true);
      setError(null);
      try {
        const fresh = await requestLocalSandboxSnapshots(activeSandboxRefs);
        const freshCompanions = fresh.companions ?? [];
        setBuilds(fresh.builds);
        setCompanions(freshCompanions);
        setDamageHistory({});
        if (scenarioId) {
          await startTactical(scenarioId, fresh.builds, freshCompanions);
        } else {
          start(1, fresh.builds, freshCompanions,"carry-isolated");
        }
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Não foi possível reiniciar a cópia de treino.",
        );
      } finally {
        setLoadingSandbox(false);
      }
      return;
    }
    if (scenarioId) {
      await startTactical(scenarioId, builds, companions);
    } else {
      setDamageHistory({});
      start(1, builds, companions);
    }
  }

  function handleAction(action: CombatAction) {
    if (!combat) return;
    const reacting =
      action.type === "aoo" ||
      action.type === "decline-aoo" ||
      action.type === "resolve-roll" ||
      action.type === "resolve-rolls-batch";
    if (busy && !reacting) return;
    try {
      const privateHellfire=action.type==="hellfire-practice-enlarge"||action.type==="hellfire-practice-stow";
      if(!privateHellfire&&!localHellfireAcceptsOrdinaryAction(combat,action))throw Error("Guarde a varinha ou use a Infusão pelo treino.");
      setCombat(commitLocalCombat(combat,
        privateHellfire?dispatchLocalHellfireWandPractice(combat,action):action.type==="dancing-practice-launch"||action.type==="dancing-practice-retrieve"?dispatchLocalDancingPractice(combat,action):applyPlayerAction(combat, action, {
          autoMonsters: false,
          rollResolutionSource: "manual",
          nowMs: Date.now(),
        })),
      );
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ação ilegal");
    }
  }

  function handleExpirePendingRolls() {
    setCombat((current) => {
      if (!current) return current;
      const expired = expireArenaPendingRolls(current, Date.now());
      return expired.changed ? commitLocalCombat(current,expired.combat) : current;
    });
  }

  async function handleLocalSandboxEquipment(
    buildId: string,
    command: ExtendedEquipmentCommand,
  ): Promise<CharacterBuild> {
    const current = builds.find((b) => b.id === buildId);
    if (!current) {
      throw new Error("Instância não encontrada.");
    }
    if (combat?.status === "active") throw new Error("Ajuste de equipamento só é permitido entre etapas.");
    const result = applyInventoryEquipmentCommand(current, command, {
      isTransformed: Boolean(combat?.combatants.find((actor) => actor.id === buildId)?.activeTransformation),
    });
    if (!result.ok) throw new Error(result.error);
    const next = { ...result.build, id: current.id, ownerId: current.ownerId };
    setBuilds((list) => list.map((item) => (item.id === buildId ? next : item)));
    return next;
  }

  useEffect(() => {
    if (!combat || !monstersActing(combat) || presenting) return;
    const delay = 700;
    const timer = window.setTimeout(() => {
      setCombat((current) =>
        current === combat && monstersActing(current)
          ? commitLocalCombat(current,stepMonsterAction(current, { aooMode: "prompt" }))
          : current,
      );
    }, delay);
    return () => window.clearTimeout(timer);
  }, [combat, presenting]);

  useEffect(() => {
    if (!combat || combat.status !== "party_won" || tacticalMode) return;
    const key = `${stage}:${combat.seed}`;
    if (claimed.current === key) return;
    claimed.current = key;

    // Arena Sandbox local: calcula recompensa e consumo EXCLUSIVAMENTE em memória
    // sobre os snapshots sbx_*. Nunca chama /api/arena/local/settle nem refreshCharacters().
    if (runIsSandbox) {
      let cancelled = false;
      let applied = false;
      void Promise.resolve().then(() => {
        if (cancelled) return;
        const monsters = combat.combatants.filter((c) => c.team === "monsters");
        const xpEach = partyXpGain(
          builds.map((build) => build.level),
          monsters.map((monster) => monster.cr),
        );
        const seed = combat.seed ?? 1;
        const items: Record<string, string[]> = {};
        const nextBuilds = builds.map((build, index) => {
          const loot = rollLoot({ build, stage, seed, index });
          items[build.id] = loot;
          const unit = combat.combatants.find((c) => c.id === build.id);
          const carriedCharges = sanitizeDragonshapeChargeLedger({
            ...(build.armorDragonshapeCharges ?? {}),
            ...(unit?.armorDragonshapeCharges ?? {}),
          });
          return {
            ...mergeProgress(
              build,
              xpEach,
              loot,
              unit?.usedItems ?? [],
              unit?.usedItemInstances ?? [],
            ),
            ...(Object.keys(carriedCharges).length > 0
              ? { armorDragonshapeCharges: carriedCharges }
              : {}),
            id: build.id,
            ownerId: build.ownerId,
          };
        });
        applied = true;
        setBuilds(nextBuilds);
        setReward({ stage, xpEach, items });
      });
      return () => {
        cancelled = true;
        if (!applied) claimed.current = null;
      };
    }

    let cancelled = false;
    let applied = false;
    void (async () => {
      const res = await fetch("/api/arena/local/settle", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ builds, combat, stage }),
      });
      const body = (await res.json()) as {
        builds?: CharacterBuild[];
        reward?: StageReward;
        error?: string;
      };
      if (cancelled) return;
      if (!res.ok || !body.builds || !body.reward) {
        claimed.current = null;
        setError(body.error ?? "Não foi possível salvar a progressão.");
        return;
      }
      applied = true;
      setBuilds(carryDragonshapeChargesToBuilds(body.builds, combat));
      setReward(body.reward);
      await refreshCharacters();
    })();
    return () => {
      cancelled = true;
      if (!applied) claimed.current = null;
    };
  }, [builds, combat, runIsSandbox, stage, tacticalMode]);

  function nextStage() {
    if (!reward || !combat || stage >= MAX_STAGE) return;
    setDamageHistory((history) =>
      mergeTally(
        history,
        tallyDamage(
          combat.log,
          builds.map((build) => build.id),
          combat.combatants,
        ),
      ),
    );
    start(stage + 1, carryDragonshapeChargesToBuilds(builds, combat), companions,runIsSandbox?"carry-isolated":"disabled");
  }

  if (!combat && trainingSetupOpen) {
    const canStartTraining = selectedRefs.length > 0 || trainingDemoAccepted;
    return (
      <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-10">
        <button
          type="button"
          disabled={loadingSandbox}
          onClick={() => {
            setTrainingSetupOpen(false);
            setTrainingDemoAccepted(false);
            setFallImpactEnabled(false);
            setError(null);
          }}
          className="rounded-full border border-[#3a2a1c] px-4 py-2 text-sm text-[#d4a054] disabled:opacity-50"
        >
          ← Voltar à Arena Local
        </button>
        <div className="mt-6 flex flex-wrap items-center gap-2">
          <h1 className="text-3xl text-[#d4a054]">Treino Tático</h1>
          <span className="rounded-full border border-amber-500/35 bg-amber-950/40 px-2.5 py-0.5 text-xs text-amber-200">Sem progressão</span>
        </div>
        <p className="mt-2 text-sm text-[#b9a48a]">
          Escolha um desafio para experimentar as regras de combate. XP, saque e alterações de ficha não serão gravados.
        </p>
        <label className="mt-4 flex items-start gap-3 rounded-xl border border-[#d4a054]/35 p-3 text-sm text-[#f3e6d0]">
          <input type="checkbox" checked={hellfireWandOptIn} onChange={e=>setHellfireWandOptIn(e.target.checked)} />
          <span>Treino isolado de Infusão Infernal (Enlarge / Take 10)<span className="block text-xs text-[#b9a48a]">Um único Bruxo elegível com varinha Mísseis Mágicos NC5 identificada. Não altera ficha oficial.</span></span>
        </label>
        <section className="mt-6 rounded-2xl border border-[#3a2a1c] bg-[#1a120e] p-4">
          <h2 className="text-base font-semibold text-[#f3e6d0]">Seu grupo</h2>
          {selectedRefs.length > 0 ? (
            <p className="mt-2 text-sm text-[#b9a48a]">
              {selectedRefs.length} {selectedRefs.length === 1 ? "herói selecionado" : "heróis selecionados"} na Arena Local. {selectionIsSandbox && "Os personagens de campanha serão copiados para o Sandbox."}
            </p>
          ) : (
            <>
              <p className="mt-2 text-sm text-[#b9a48a]">Nenhum personagem foi selecionado. Você pode voltar e escolher seus personagens ou experimentar o cenário com um grupo pronto, sem criar fichas na conta.</p>
              <label className="mt-3 flex cursor-pointer items-start gap-3 rounded-xl border border-[#d4a054]/35 bg-[#221812] p-3 text-sm text-[#f3e6d0]">
                <input type="checkbox" className="mt-1 accent-amber-600" checked={trainingDemoAccepted} onChange={(event) => setTrainingDemoAccepted(event.target.checked)} />
                <span>Usar grupo de demonstração<span className="mt-1 block text-xs text-[#b9a48a]">Dois aventureiros; na Arena Aérea, três personagens preparados para o combate em altitude.</span></span>
              </label>
            </>
          )}
        </section>
        <section className="mt-5 rounded-2xl border border-[#3a2a1c] bg-[#1a120e] p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-[#f3e6d0]">Configuração do desafio</h2>
            <label className="flex items-center gap-2 text-sm text-[#b9a48a]">
              Dificuldade
              <select value={labDifficulty} onChange={(event) => setLabDifficulty(event.target.value as AiDifficulty)} className="rounded-lg border border-[#3a2a1c] bg-[#221812] px-2 py-2 text-sm text-[#f3e6d0]">
                {DIFFICULTIES.map((diff) => <option key={diff.id} value={diff.id}>{diff.label}</option>)}
              </select>
            </label>
          </div>
          <label className="mt-4 flex items-start gap-3 rounded-xl border border-amber-800/50 p-3 text-sm text-amber-200">
            <input type="checkbox" checked={fallImpactEnabled} onChange={(event) => setFallImpactEnabled(event.target.checked)} className="mt-1 accent-amber-600" />
            <span>Impacto de criaturas em queda<span className="mt-1 block text-xs text-[#b9a48a]">Regra opcional do DVinte (fogo amigo e Reflexos), só neste treino. Desligada por padrão.</span></span>
          </label>
        </section>
        <section className="mt-6">
          <h2 className="font-semibold text-[#f3e6d0]">Escolha um cenário</h2>
          {!canStartTraining && <p className="mt-1 text-xs text-[#b9a48a]">Selecione seu grupo ou habilite a demonstração acima para começar.</p>}
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {TACTICAL_SCENARIOS.map((scenario) => (
              <button
                key={scenario.id}
                type="button"
                disabled={loadingSandbox || !canStartTraining}
                onClick={() => void startTactical(scenario.id)}
                className="rounded-xl border border-[#3a2a1c] bg-[#221812] p-4 text-left transition hover:border-[#d4a054] disabled:opacity-50"
              >
                <p className="text-sm font-semibold text-[#f3e6d0]">{scenario.title}</p>
                <p className="mt-1 text-xs text-[#b9a48a]">{scenario.subtitle}</p>
              </button>
            ))}
          </div>
          {loadingSandbox && <p role="status" className="mt-3 text-sm text-[#b9a48a]">Preparando cópia isolada…</p>}
          {error && <p role="alert" className="mt-3 text-sm text-red-400">{error}</p>}
        </section>
      </main>
    );
  }

  if (!combat) {
    const hasAnyHero = roster.length > 0 || (sandboxEnabled && campaignHeroes.length > 0);
    return (
      <main className="mx-auto max-w-3xl px-6 py-10">
        <h1 className="text-3xl text-[#d4a054]">Arena local</h1>
        <p className="mt-2 text-[#b9a48a]">
          Escolha até seis personagens. Todos jogam no mesmo navegador, em hotseat.
        </p>

        {selectionIsSandbox && (
          <section
            role="status"
            aria-label="Aviso de Arena Sandbox"
            className="mt-5 rounded-2xl border border-amber-500/45 bg-amber-950/40 p-4 text-amber-100"
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-amber-500/20 px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wider text-amber-200">
                Arena Sandbox
              </span>
              {selectionIsMixed && (
                <span className="rounded-full border border-amber-400/35 px-2.5 py-0.5 text-xs text-amber-200">
                  Grupo misto · modo isolado para todos
                </span>
              )}
            </div>
            <p className="mt-2 text-sm">{SANDBOX_GLOBAL_NOTICE}</p>
          </section>
        )}

        <section className="mt-6">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#b9a48a]">
            Meus personagens
          </h2>
          <ul className="mt-3 space-y-2">
            {roster.map((character) => {
              const ref: PlayableHeroRef = {
                kind: "account-character",
                characterId: character.id,
              };
              return (
                <li key={character.id}>
                  <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-[#3a2a1c] bg-[#221812] px-4 py-3 text-[#f3e6d0] transition hover:border-[#d4a054] has-checked:border-[#d4a054] has-checked:bg-[#2a1c12]">
                    <input
                      type="checkbox"
                      checked={isSelected(ref)}
                      onChange={() => toggleRef(ref)}
                    />
                    <span>
                      {character.name} · nv {character.level}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
          {!hasAnyHero && (
            <p className="mt-4 text-sm text-[#c45c26]">
              Crie um personagem antes de entrar.
            </p>
          )}
        </section>

        {sandboxEnabled && campaignHeroes.length > 0 && (
          <section className="mt-8 border-t border-[#3a2a1c] pt-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-amber-200">
                Personagens de campanha
              </h2>
              <span className="rounded-full border border-amber-500/35 bg-amber-950/40 px-2.5 py-0.5 text-[11px] text-amber-200">
                {SANDBOX_TRAINING_BADGE}
              </span>
            </div>
            <ul className="mt-3 space-y-2">
              {campaignHeroes.map((hero) => {
                const classSummary = formatClassSummaryPt({
                  classId: hero.classId,
                  level: hero.level,
                  classes: hero.classes,
                });
                return (
                  <li key={`${hero.ref.campaignId}:${hero.ref.heroId}`}>
                    <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-[#3a2a1c] bg-[#221812] px-4 py-3 text-[#f3e6d0] transition hover:border-amber-400 has-checked:border-amber-400 has-checked:bg-amber-950/40">
                      <input
                        type="checkbox"
                        checked={isSelected(hero.ref)}
                        onChange={() => toggleRef(hero.ref)}
                      />
                      <CharacterAvatar
                        name={hero.name}
                        portrait={hero.portrait}
                        tokenId={hero.tokenId}
                        size="xs"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium">
                          {hero.name} · {classSummary} · nv {hero.level}
                        </span>
                        <span className="block text-xs text-amber-200/85">
                          {hero.campaignTitle} · {SANDBOX_TRAINING_BADGE}
                        </span>
                        {hero.activeCompanion && (
                          <span className="mt-0.5 block text-xs text-emerald-300/90">
                            + Companheiro: {hero.activeCompanion.name} ({hero.activeCompanion.speciesLabelPt})
                          </span>
                        )}
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {selectionIsSandbox && selectedRefs.length > 0 && !activePreloadedSandbox && (
          <section className="mt-5 rounded-2xl border border-[#4a3522] bg-[#1a120e] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-xs font-semibold uppercase tracking-wider text-[#f0c36a]">
                  Preparo pré-combate (Anyspell · 15 min)
                </h2>
                <p className="mt-1 text-xs text-[#b9a48a]">
                  Se o personagem de campanha tiver Anyspell ou Anyspell Maior preparada, carregue a cópia isolada para escolher a magia arcana antes do combate sem alterar a campanha.
                </p>
              </div>
              <button
                type="button"
                disabled={loadingSandbox}
                onClick={() => void preloadSandboxForAnyspell()}
                className="min-h-10 rounded-full border border-[#d4a054]/70 bg-[#2a1d12] px-3.5 py-1.5 text-xs font-medium text-[#f0c36a] hover:border-[#f0c36a] disabled:opacity-45"
              >
                {loadingSandbox ? "Carregando cópia..." : "Preparar Anyspell pré-combate"}
              </button>
            </div>
          </section>
        )}

        {precombatAnyspellCandidates.length > 0 && (
          <section
            data-testid="local-arena-anyspell-precombat"
            className="mt-5 grid gap-3 rounded-2xl border border-violet-500/40 bg-[#1a1320] p-4"
          >
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-wider text-violet-200">
                Preparo pré-combate — Anyspell / Anyspell Maior (15 min · isolado)
              </h2>
              <p className="mt-1 text-xs text-[#c8b6d4]">
                Escolha a magia arcana a partir de pergaminho arcano ou grimório próprio antes de iniciar o combate. Não altera a ficha global nem consome itens.
              </p>
            </div>
            {precombatAnyspellCandidates.map((heroBuild) => {
              const summary = summarizeBuild(heroBuild);
              const wisMod = abilityModifier(summary.scores.wis);
              const progressions = effectiveCasterProgressions(heroBuild);
              const clericProg =
                progressions.find((p) => p.listId === "cleric") ?? progressions[0];
              const domainEntries = Object.entries(heroBuild.grimoire?.domainPreparedSpells ?? {}).filter(
                ([, spellId]) => isAnyspellSpellId(spellId),
              );
              return (
                <div key={heroBuild.id} className="grid gap-1.5">
                  <p className="text-xs font-semibold text-[#f0c36a]">{heroBuild.name}</p>
                  <ul className="grid gap-2">
                    {domainEntries.map(([circleKey, spellId]) => {
                      if (!isAnyspellSpellId(spellId)) return null;
                      const parts = circleKey.split(":");
                      const progId = parts.length > 1 ? parts[0]! : (clericProg?.listId ?? "cleric");
                      const entryId = anyspellDomainEntryId(progId, spellId);
                      return (
                        <AnyspellDomainSlotCard
                          key={`${heroBuild.id}-${circleKey}-${spellId}`}
                          build={heroBuild}
                          anyspellSpellId={spellId}
                          progressionId={progId}
                          wisdomMod={wisMod}
                          casterLevel={clericProg?.casterLevel ?? heroBuild.level}
                          preparation={heroBuild.grimoire?.anyspellPreparations?.[entryId]}
                          editable={false}
                          inCombat={false}
                          allowGmGrantedSource={false}
                          allowClearPrecombat
                          surface="arena-sandbox"
                          onPrepare={(payload) =>
                            runLocalPrecombatAnyspell(heroBuild, {
                              action: "prepare-anyspell",
                              ...payload,
                            })
                          }
                          onClear={(eId, circle) =>
                            runLocalPrecombatAnyspell(heroBuild, {
                              action: "clear-anyspell",
                              domainSlotCircle: circle,
                              entryId: eId,
                              progressionId: progId,
                            })
                          }
                        />
                      );
                    })}
                  </ul>
                </div>
              );
            })}
          </section>
        )}

        {(selectionIsSandbox
          ? (activePreloadedSandbox?.builds ?? [])
          : selectedAccountBuildsForPrep
        ).some((b) => Boolean(parseArmorOfDragonshapeItemId(b.armorId))) && (
          <section
            data-testid="local-arena-dragonshape-panel"
            className="mt-5 rounded-2xl border border-orange-500/40 bg-orange-950/25 p-4 text-orange-100"
          >
            <h2 className="text-xs font-semibold uppercase tracking-wider text-orange-300">
              Armadura da Forma Dracônica — Regras conservadoras (Arena Local)
            </h2>
            <p className="mt-1 text-xs text-orange-100/85">
              1/dia por instância (7h, sem gastar Forma Selvagem), DV ≤ nível de Druida, cura inicial 0, resistência 5 (Ext) suprimida se fundida, sem sopro e sem Multiforme. A carga gasta persiste no snapshot/reload da Arena Local e nunca altera fichas globais.
            </p>
            <label className="mt-3 flex cursor-pointer items-center gap-2.5 text-xs text-orange-100">
              <input
                type="checkbox"
                checked={dragonshapeLocalFamiliarity}
                onChange={(e) => setDragonshapeLocalFamiliarity(e.target.checked)}
              />
              <span>
                Confirmar familiaridade dracônica para a cor da armadura neste treino local (padrão desmarcado = exige familiaridade registrada na ficha)
              </span>
            </label>
          </section>
        )}

        <label className="mt-3 flex items-start gap-3 rounded-xl border border-[#d4a054]/35 p-3 text-sm text-[#f3e6d0]">
          <input type="checkbox" checked={hellfireWandOptIn} onChange={e=>setHellfireWandOptIn(e.target.checked)} />
          <span>Treino isolado de Infusão Infernal (Enlarge / Take 10)<span className="block text-xs text-[#b9a48a]">Um único Bruxo elegível com varinha Mísseis Mágicos NC5 identificada. Não altera ficha oficial; o piloto só funciona em Sandbox/Treino e encerra após o encontro.</span></span>
        </label>
        {error && <p className="mt-4 text-sm text-red-400">{error}</p>}
        <button
          className="mt-6 rounded-full bg-[#c45c26] px-5 py-2 text-white disabled:opacity-50"
          disabled={loadingSandbox || selectedRefs.length === 0}
          onClick={() => void begin()}
        >
          {loadingSandbox ? "Preparando cópia isolada…" : "Entrar na arena"}
        </button>

        <section className="mt-6 rounded-2xl border border-[#3a2a1c] bg-[#1a120e]/85 p-4 sm:p-5">
          <h2 className="text-base font-semibold text-[#d4a054]">Treino Tático</h2>
          <p className="mt-1 text-sm text-[#b9a48a]">
            Pratique estratégias em cenários especiais, sem alterar suas fichas ou o progresso da campanha.
          </p>
          <button
            type="button"
            disabled={loadingSandbox}
            onClick={() => {
              setError(null);
              setFallImpactEnabled(false);
              setTrainingDemoAccepted(false);
              setTrainingSetupOpen(true);
            }}
            className="mt-3 rounded-full border border-[#d4a054]/60 px-5 py-2 font-semibold text-[#f0c36a] transition hover:bg-[#3a2a1c] disabled:opacity-50"
          >
            Abrir Treino Tático
          </button>
        </section>
      </main>
    );
  }

  return (
    <>
      {error && <p className="px-4 pt-4 text-sm text-[#e08a7a]">{error}</p>}
      <ArenaClient
        key={sessionId}
        sheetContext="arena-local"
        shell={{
          exitLabel: "Voltar à seleção",
          onExit: returnToSelection,
          badge: tacticalMode ? "Treino Tático" : runIsSandbox ? "Arena Sandbox" : undefined,
        }}
        topBanner={
          placementWarnings.length > 0 ? (
            <div
              role="status"
              className="pointer-events-auto rounded-xl border border-amber-500/45 bg-amber-950/90 px-3 py-1.5 text-xs text-amber-100 shadow-lg"
            >
              {placementWarnings.join(" · ")}
            </div>
          ) : undefined
        }
        onReturn={returnToLobby}
        onRematch={() => void rematch()}
        title={title}
        combat={combat}
        builds={builds}
        stage={stage}
        damageHistory={damageHistory}
        canControl={() => true}
        busy={busy}
        onAction={handleAction}
        onExpirePendingRolls={handleExpirePendingRolls}
        reward={tacticalMode && combat.status === "party_won" ? { stage, xpEach: 0, items: {} } : reward}
        sandbox={runIsSandbox || tacticalMode}
        canEditBuild={() => true}
        onSandboxEquipment={runIsSandbox || tacticalMode ? handleLocalSandboxEquipment : undefined}
        onBuildChange={(next) =>
          setBuilds((current) => current.map((build) => (build.id === next.id ? next : build)))
        }
        onNextStage={!tacticalMode && !combat.localHellfireWandPractice && stage < MAX_STAGE ? nextStage : undefined}
        onPresentingChange={setPresenting}
        accessibleTargets
      />
    </>
  );
}
