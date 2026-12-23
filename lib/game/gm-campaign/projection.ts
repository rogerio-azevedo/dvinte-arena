import { currentActor, getLegalActions } from "@/lib/rules/combat/engine";
import { isOutOfFight } from "@/lib/rules/conditions";
import type { CombatAction, CombatState, Combatant, HeroVitals } from "@/lib/rules/types";
import { projectCueForViewer } from "@/lib/tabletop/scene";
import { redactBuildForPlayer } from "./loot";
import type {
  GmCampaignSettings,
  GmEncounterRunData,
  GmEventEntry,
  GmMemberRole,
  GmSessionPhase,
  GmSessionSceneState,
  GmSessionSnapshot,
  GmVitalityBand,
  PlayerSessionSnapshot,
  ProjectedSceneView,
  PublicEnemyVitality,
} from "./types";

const VITALITY_LABELS: Record<GmVitalityBand, string> = {
  unhurt: "Ileso",
  scratched: "Escoriado",
  bloodied: "Ferido",
  critical: "Crítico",
  down: "Caído",
};

const BAND_PROXY_HP: Record<GmVitalityBand, number> = {
  unhurt: 100,
  scratched: 75,
  bloodied: 45,
  critical: 15,
  down: 0,
};

export function vitalityBandOf(
  hp: number,
  maxHp: number,
  conditions: readonly Combatant["conditions"][number][],
): PublicEnemyVitality["band"] {
  if (conditions.includes("dead") || hp <= 0) return "down";
  const ratio = maxHp > 0 ? hp / maxHp : 0;
  if (ratio >= 0.99) return "unhurt";
  if (ratio > 0.5) return "scratched";
  if (ratio > 0.25) return "bloodied";
  return "critical";
}

function redactEnemyCombatant(
  c: Combatant,
  showExactHp: boolean,
): { combatant: Combatant; vitality: PublicEnemyVitality } {
  const band = vitalityBandOf(c.hp, c.maxHp, c.conditions);
  const vitality: PublicEnemyVitality = {
    combatantId: c.id,
    band,
    label: VITALITY_LABELS[band],
  };

  if (showExactHp) {
    return {
      combatant: {
        ...structuredClone(c),
        abilitiesSpec: undefined,
        spells: [],
        spellSlots: [],
        saveParts: undefined,
      },
      vitality,
    };
  }

  const proxyHp = isOutOfFight(c) || band === "down" ? Math.min(0, c.hp) : BAND_PROXY_HP[band];
  const redacted: Combatant = {
    id: c.id,
    name: c.name,
    team: c.team,
    kind: c.kind,
    miniId: c.miniId,
    size: c.size,
    reachFeet: c.reachFeet,
    abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
    hp: proxyHp,
    maxHp: 100,
    armorBonus: 0,
    shieldBonus: c.shieldBonus > 0 ? 1 : 0,
    naturalArmor: 0,
    deflection: 0,
    dodge: 0,
    maxDex: null,
    bab: 0,
    initiativeBonus: 0,
    saves: { fort: 0, ref: 0, will: 0 },
    speed: c.speed,
    attacks: [],
    weaponItemId: c.weaponItemId,
    weaponTwoHanded: c.weaponTwoHanded,
    shieldItemId: c.shieldItemId,
    position: { ...c.position },
    facing: c.facing,
    conditions: [...c.conditions],
    feats: [],
    sneakAttackDice: 0,
    spells: [],
    spellSlots: [],
    casterLevel: 0,
    spellcasting: "none",
    spellAbility: "int",
    creatureType: c.creatureType,
    level: 1,
    rageRemaining: 0,
    rageRounds: 0,
    rageHpBonus: 0,
    smiteRemaining: 0,
    smiteArmed: false,
    layOnHands: 0,
    uncannyDodge: false,
    intelligence: 10,
    cr: 0,
    damageReduction: 0,
    undead: c.undead,
    construct: c.construct,
    aooRemaining: 0,
    usedStandard: c.usedStandard,
    usedMove: c.usedMove,
    usedFullRound: c.usedFullRound,
    fiveFootStepUsed: c.fiveFootStepUsed,
    movedThisTurn: c.movedThisTurn,
    movedFeet: c.movedFeet,
    flatFooted: c.flatFooted,
  };

  return { combatant: redacted, vitality };
}

/**
 * Projeção estritamente por allowlist do CombatState para clientes de jogadores.
 * Nunca expõe seed, rngState, unidades ocultas, notas privadas, ficha detalhada de monstros
 * nem PV exato de inimigos quando showEnemyHpToPlayers === false.
 */
export function projectCombatForPlayer(
  combat: CombatState,
  settings: GmCampaignSettings,
  hiddenUnitIds: ReadonlySet<string> = new Set(),
): { combat: CombatState; enemyVitality: Record<string, PublicEnemyVitality> } {
  const enemyVitality: Record<string, PublicEnemyVitality> = {};
  const visibleCombatants: Combatant[] = [];

  for (const c of combat.combatants) {
    if (hiddenUnitIds.has(c.id)) continue;
    if (c.team === "party") {
      visibleCombatants.push(structuredClone(c));
    } else {
      const { combatant, vitality } = redactEnemyCombatant(c, settings.showEnemyHpToPlayers);
      visibleCombatants.push(combatant);
      enemyVitality[c.id] = vitality;
    }
  }

  const visibleIds = new Set(visibleCombatants.map((c) => c.id));
  const initiative = combat.initiative
    .filter((entry) => visibleIds.has(entry.id))
    .map((entry) => ({ id: entry.id, total: entry.total, dex: entry.dex }));

  const currentId = combat.initiative[combat.turnIndex]?.id;
  const projectedTurnIndex = Math.max(
    0,
    initiative.findIndex((entry) => entry.id === currentId),
  );

  const safeLog = combat.log
    .filter((event) => {
      if (event.actorId && hiddenUnitIds.has(event.actorId)) return false;
      if (event.targetId && hiddenUnitIds.has(event.targetId)) return false;
      if (event.type === "end-advisory") return false;
      return true;
    })
    .map((event) => ({
      ...structuredClone(event),
      message: settings.showEnemyHpToPlayers
        ? event.message
        : event.message.replace(/\s*\(PV:\s*-?\d+\)/g, ""),
    }));

  const safePendingAoo =
    combat.pendingAoo &&
    visibleIds.has(combat.pendingAoo.reactorId) &&
    visibleIds.has(combat.pendingAoo.moverId)
      ? structuredClone(combat.pendingAoo)
      : undefined;

  return {
    combat: {
      seed: 0,
      rngState: 0,
      round: combat.round,
      turnIndex: projectedTurnIndex,
      initiative,
      combatants: visibleCombatants,
      map: structuredClone(combat.map),
      log: safeLog,
      status: combat.status,
      actionLog: [],
      ...(safePendingAoo ? { pendingAoo: safePendingAoo } : {}),
      ...(combat.lastMove && visibleIds.has(combat.lastMove.actorId)
        ? { lastMove: structuredClone(combat.lastMove) }
        : {}),
      rulesVersion: combat.rulesVersion,
      catalogRevision: combat.catalogRevision,
      holds: (combat.holds ?? []).filter(
        (h) => visibleIds.has(h.grapplerId) && visibleIds.has(h.targetId),
      ),
    },
    enemyVitality,
  };
}

function computeLegalActionsForViewer(
  combat: CombatState,
  viewerRole: GmMemberRole,
  viewerUserId: string,
  paused: boolean,
): CombatAction[] {
  if (paused || combat.status !== "active") return [];
  if (combat.pendingAoo) {
    const reactor = combat.combatants.find((c) => c.id === combat.pendingAoo!.reactorId);
    if (!reactor) return [];
    const allowed =
      viewerRole === "gm"
        ? !reactor.ownerId || reactor.team === "monsters"
        : reactor.ownerId === viewerUserId;
    if (!allowed) return [];
    return getLegalActions(combat, reactor.id);
  }
  const actor = currentActor(combat);
  if (viewerRole === "gm") {
    // GM pode operar unidades manuais (monstros/vilões/NPCs) e vê ações válidas de todos
    return getLegalActions(combat, actor.id);
  }
  if (actor.ownerId !== viewerUserId) return [];
  return getLegalActions(combat, actor.id);
}

export function projectSceneForViewer(
  sceneEnvelope: GmSessionSceneState,
  viewerRole: GmMemberRole,
  viewerHeroIds: readonly string[],
  nowMs: number,
  includeAmbientCaptions = false,
): ProjectedSceneView {
  const s = sceneEnvelope.sceneState;
  const liveCue =
    viewerRole === "gm"
      ? (s.activeCue?.broadcast ?? null)
      : projectCueForViewer(s.activeCue, viewerHeroIds, {
          includeAmbientCaptions,
          nowMs,
          maxReplayAgeMs: 25_000,
        });

  return {
    mapPresetId: sceneEnvelope.mapPresetId,
    ...(sceneEnvelope.scenePreset ? { scenePreset: sceneEnvelope.scenePreset } : {}),
    sceneId: s.sceneId,
    title: s.title,
    map: structuredClone(s.map),
    party:
      viewerRole === "gm"
        ? structuredClone(s.party)
        : s.party.map((memberBuild) => redactBuildForPlayer(memberBuild)),
    placements: structuredClone(s.placements),
    partyAlerted: s.partyAlerted,
    activeAmbientLoops: [...sceneEnvelope.activeAmbientLoops],
    ambientVolume: sceneEnvelope.ambientVolume,
    liveCue,
    ...(viewerRole === "gm" ? { gmActiveCue: structuredClone(s.activeCue) } : {}),
    checks: structuredClone(s.checks),
  };
}

export function projectEventsForViewer(
  events: readonly GmEventEntry[],
  viewerRole: GmMemberRole,
  viewerUserId: string,
): GmEventEntry[] {
  if (viewerRole === "gm") {
    return events.map((e) => structuredClone(e));
  }
  // Renumera seq densamente para jogadores para não deixar lacunas que denunciem eventos secretos
  const visible: GmEventEntry[] = [];
  for (const event of events) {
    if (event.visibility === "gm-secret") continue;
    if (
      event.visibility === "actor-private" &&
      !event.audienceUserIds?.includes(viewerUserId)
    ) {
      continue;
    }
    visible.push({
      id: event.id,
      seq: visible.length + 1,
      visibility: event.visibility,
      kind: event.kind,
      summary: event.summary,
      ...(event.payload ? { payload: structuredClone(event.payload) } : {}),
      createdAt: event.createdAt,
    });
  }
  return visible;
}

export function projectSessionSnapshot(input: {
  campaignId: string;
  campaignTitle: string;
  privateNotes?: string;
  sessionId: string;
  phase: GmSessionPhase;
  revision: number;
  viewerRole: GmMemberRole;
  viewingAsPlayer?: boolean;
  viewerUserId: string;
  settings: GmCampaignSettings;
  members: Array<{
    userId: string;
    role: GmMemberRole;
    alias: string;
    heroId: string | null;
    heroName: string | null;
    heroLevel: number | null;
    vitals: HeroVitals | null;
    online: boolean;
  }>;
  scene: GmSessionSceneState;
  run: GmEncounterRunData | null;
  publishedEncounters: GmSessionSnapshot["publishedEncounters"];
  events: readonly GmEventEntry[];
  nowMs: number;
}): GmSessionSnapshot | PlayerSessionSnapshot {
  const effectiveRole: GmMemberRole =
    input.viewerRole === "gm" && input.viewingAsPlayer ? "player" : input.viewerRole;
  const paused = input.phase === "paused";
  const yourMember = input.members.find((m) => m.userId === input.viewerUserId);
  const viewerHeroIds = yourMember?.heroId ? [yourMember.heroId] : [];

  const projectedScene = projectSceneForViewer(
    input.scene,
    effectiveRole,
    viewerHeroIds,
    input.nowMs,
  );
  const projectedEvents = projectEventsForViewer(
    input.events,
    effectiveRole,
    input.viewerUserId,
  );

  if (effectiveRole === "player") {
    let encounter: PlayerSessionSnapshot["encounter"] = null;
    if (input.run) {
      const hiddenIds = new Set(input.run.hiddenUnits.map((u) => u.unitId));
      const { combat, enemyVitality } = projectCombatForPlayer(
        input.run.combat,
        input.settings,
        hiddenIds,
      );
      const legalActions = computeLegalActionsForViewer(
        input.run.combat,
        "player",
        input.viewerUserId,
        paused,
      );
      encounter = {
        title: input.run.title,
        mapPresetId: input.run.mapPresetId,
        ...(input.run.scenePreset ? { scenePreset: input.run.scenePreset } : {}),
        combat,
        enemyVitality,
        legalActions,
        yourHeroId: yourMember?.heroId ?? null,
        paused,
        ...(input.run.outcome ? { outcome: input.run.outcome } : {}),
        ...(input.run.outcomeNote ? { outcomeNote: input.run.outcomeNote } : {}),
      };
    }

    return {
      campaignId: input.campaignId,
      campaignTitle: input.campaignTitle,
      sessionId: input.sessionId,
      phase: input.phase,
      revision: input.revision,
      viewerRole: "player",
      viewingAsPlayer: Boolean(input.viewingAsPlayer),
      you: input.viewerUserId,
      settings: structuredClone(input.settings),
      members: structuredClone(input.members),
      scene: projectedScene,
      events: projectedEvents,
      encounter,
    };
  }

  let gmEncounter: GmSessionSnapshot["encounter"] = null;
  if (input.run) {
    const legalActions = computeLegalActionsForViewer(
      input.run.combat,
      "gm",
      input.viewerUserId,
      paused,
    );
    gmEncounter = {
      encounterId: input.run.encounterId,
      revisionId: input.run.revisionId,
      revisionNumber: input.run.revisionNumber,
      title: input.run.title,
      mapPresetId: input.run.mapPresetId,
      ...(input.run.scenePreset ? { scenePreset: input.run.scenePreset } : {}),
      combat: structuredClone(input.run.combat),
      unitControl: { ...input.run.unitControl },
      hiddenUnits: structuredClone(input.run.hiddenUnits),
      legalActions,
      paused,
      ...(input.run.outcome ? { outcome: input.run.outcome } : {}),
      ...(input.run.outcomeNote ? { outcomeNote: input.run.outcomeNote } : {}),
    };
  }

  return {
    campaignId: input.campaignId,
    campaignTitle: input.campaignTitle,
    privateNotes: input.privateNotes,
    sessionId: input.sessionId,
    phase: input.phase,
    revision: input.revision,
    viewerRole: "gm",
    viewingAsPlayer: false,
    you: input.viewerUserId,
    settings: structuredClone(input.settings),
    members: structuredClone(input.members),
    scene: projectedScene,
    events: projectedEvents,
    publishedEncounters: structuredClone(input.publishedEncounters),
    encounter: gmEncounter,
  };
}
