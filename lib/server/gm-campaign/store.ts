import {executePrivateSpellStorageCustodyTx} from "./spell-storage-custody";
import {beginVerifiedSpellStorageLoad,beginVerifiedSpellStorageStrike,decideVerifiedSpellStorageStrike,resolveVerifiedSpellStorageSr,projectVerifiedSpellStorageOwnerOptions} from "@/lib/rules/combat/engine";
import {openEmptySpellStoragePreview,projectSpellStoragePreviewForOwner,settleSpellStorageLoad,SpellStoragePreviewSchema,type SpellStorageAuthority} from "@/lib/rules/equipment-property-runtime/spell-storing-contract";
import {privateSpellStorageCommandSchema,isSpellStoragePilotEnvironmentEnabled,isSpellStorageCampaignOptInEnvironment,type PrivateSpellStorageCommand} from "./spell-storage-pilot";
import {captureSnaMesaOrigins,projectSnaMesaPilotOffers,authorSnaMesaFacts,canEnableSnaMesaPublicPolicy,prepareSnaMesaStart,prepareSnaMesaCompletion,prepareSnaMesaSystemStep,prepareSnaMesaGmAbandonCast,prepareSnaMesaTerminalRelease,isConfirmedSnaMesaRelease,prepareSnaMesaEncounterClose,prepareSnaMesaAuthorizedCombatAction,permitsSnaMesaPilotCombatAction,isSnaMesaPublicBrightFlatScene,type SnaMesaLockedSnapshot} from "./sna-host-pilot";
import {isConfirmedP3bEngineProposal} from "@/lib/rules/spells/p3b-summoning/p3b-engine-adapter";
import {isSnaMesaTestPilotEnabled,isSnaMesaPilotCommand} from "@/lib/game/gm-campaign/sna-pilot-contract";
import {assertNoSnaMesaWritePolicy,assertNoSnaMesaCampaignWritePolicyTx,isSnaMesaWritePolicyLocked} from "./sna-pilot-write-guard";
import {beginVerifiedInvisibilityPurgeSelfCast} from "@/lib/rules/combat/engine";
import {ENLARGE_SELF_D1,validCarryStructure} from "@/lib/rules/spells/enlarge-person/carry";
import {reconcileEnlargePersonSuppression} from "@/lib/rules/spells/enlarge-person/lifecycle";
import {configureMesaAlignWeapon,isMesaAlignWeaponPilotEnabled,verifyMesaAlignCarry,verifyMesaAlignCommand} from "./align-weapon-pilot";
import {captureArcaneEnlargeSelfOrigins,startArcaneEnlargeSelfFromRun,offerEnlargeSelfDomainAttempt,stagedEnlargeCommandSchema,verifyEnlargeSelfCarriedOrigin} from "./enlarge-self-host-store";
import { beginVerifiedHideWardSelfCast,cancelVerifiedEnlargeSelfCast,dismissVerifiedEnlargeSelf } from "@/lib/rules/combat/engine";
import { resetArmorDailyChargesOnLegitimateRest } from "@/lib/rules/armor-dragonshape";
import { cloneCompanionEquipmentState } from "@/lib/rules/companion-equipment";
import {isR4PublicScene,startR4PilotFromRun,buildR4GmPilotView,buildR4PlayerPilotView} from "./r4-host-runtime-store";
import {createMesaMajorCloakContext,isMesaMajorCloakPilotEnabled,verifyMesaMajorCloakCommand} from "./major-cloak-pilot";
import {cancelR4Runtime} from "@/lib/rules/spells/r4-host-runtime";
import {authorR4HostFacts,captureR4Origins} from "./r4-host-facts";
import { resolveSafeMusicSessionPreset } from "@/lib/audio/music-catalog";
import { createHash, randomBytes, randomInt, randomUUID } from "node:crypto";
import { and, asc, desc, eq, inArray, isNotNull, isNull, ne, sql } from "drizzle-orm";
import { chooseAiAooReaction, playAiUnitTurn, stepAiAction } from "@/lib/ai/tactics";
import { findCompendiumEntry } from "@/lib/data/compendium/query";
import { loadUserDiceStyles } from "@/lib/server/dice-styles";
import { lockGmCampaignEconomyTx } from "@/lib/server/economy-locks";
import { db } from "@/lib/db/client";
import {
  character,
  gmArtifactCustodyLog,
  gmArtifactDefinition,
  gmArtifactInstance,
  gmArtifactRevelation,
  gmAsset,
  gmCampaign,
  gmCampaignRoster,
  gmChapter,
  gmCommand,
  gmCopilotCombatDelegation,
  gmCopilotProposal,
  gmCreature,
  gmEncounter,
  gmEncounterRevision,
  gmEncounterRun,
  gmEvent,
  gmHero,
  gmWeaponSpellStorage,
  gmWeaponSpellStoragePolicy,
  gmWeaponSpellStorageCustodyRequest,
  gmImportBatch,
  gmInvite,
  gmMap,
  gmMember,
  gmNpc,
  gmPeerDelegationLease,
  gmScene,
  gmSession,
  gmSessionCopilotConfig,
  gmSessionPlan,
  heroCompanion,
  user as userTable,
} from "@/lib/db/schema";
import { alignmentRestrictionForBuild } from "@/lib/game/alignment";
import { combatantFromBuild, summarizeBuild } from "@/lib/game/build-character";
import { generateCharacter } from "@/lib/game/generate-character";
import {
  buildCombatantArtifactPowers,
  projectOwnedArtifactForPlayer,
  projectRevelationForPlayer,
  syncPowerChargesWithDefinition,
  type PlayerArtifactRevelationView,
  type PlayerOwnedArtifactView,
} from "@/lib/game/gm-campaign/artifacts";
import { LONG_REST_SECONDS } from "@/lib/rules/effect-duration";
import { sanitizeActiveEffectsForViewer } from "@/lib/rules/effective-sheet";
import { evaluateEncounterDifficulty } from "@/lib/game/gm-campaign/difficulty";
import {
  advanceHeroVitalsGameTime,
  applyGmIntervention,
  applyHeroVitalsToCombatant,
  applyVisionCommandToState,
  adjudicateObservedStealth,
  buildPublishedRevision,
  buildSessionSceneState,
  combatConcealmentForAttack,
  extractHeroVitals,
  initialHeroVitals,
  pauseRunClock,
  reconcileCombatConsumablesOnBuild,
  reconcileSessionSceneParty,
  resolveAdHocCheck,
  publicTrapSearchCheck,
  resolveCombatActionWithFogBump,
  resumeRunClock,
  spawnImprovisedNpcsInScene,
  spawnImprovisedUnitsInCombat,
  startEncounterFromRevision,
  syncHpConditions,
  syncRunAooClock,
  syncRunVisionMemory,
  syncSceneVisionMemory,
  toggleDoorOnMapAndVisual,
  toggleHeroLightInVision,
  validateEncounterDraft,
} from "@/lib/game/gm-campaign/engine";
import {
  applyGmGrantLootToBuild,
  applyGmIdentifyItemOnBuild,
  redactBuildForPlayer,
} from "@/lib/game/gm-campaign/loot";
import {
  DEFAULT_BLANK_GRID_MAP_REF,
  DEFAULT_THEATER_MAP_REF,
  MapResolutionError,
  normalizeMapRef,
  resolveMapRef,
  type CustomMapResolver,
} from "@/lib/game/gm-campaign/map-ref";
import {
  assertCombatActionAuthorized,
  evaluatePostActionLeaseCompletion,
  isActionPermittedByLease,
  normalizeCampaignAbsencePolicy,
  normalizeMemberAbsencePreference,
  PC_LEASE_CONTROLLER_LABELS,
  resolveActorControl,
} from "@/lib/game/gm-campaign/pc-control";
import {
  filterEffectiveSessionHeroes,
  hasSameHeroIdSet,
  type GmLateArrivalNotice,
} from "@/lib/game/gm-campaign/session-participation";
import {
  buildCombatRollEventPayload,
  projectSessionSnapshot,
} from "@/lib/game/gm-campaign/projection";
import { npcPortraitUrls } from "@/lib/game/gm-campaign/organizer";
import {
  DEFAULT_GM_CAMPAIGN_SETTINGS,
  type GmActiveHandout,
  type GmCampaignSettings,
  type GmCreatureSpec,
  type GmEncounterDraft,
  type GmEncounterRunData,
  type GmEventEntry,
  type GmEventKind,
  type GmEventVisibility,
  type GmHeroMemberView,
  type GmMapRef,
  type GmMemberRole,
  type GmPendingCheckRequest,
  type GmSceneNpcToken,
  type GmSessionCommand,
  type GmSessionHandoutOption,
  type GmSessionPhase,
  type GmSessionSceneState,
  type GmSessionSnapshot,
  type PlayerSessionSnapshot,
} from "@/lib/game/gm-campaign/types";
import {
  applyAction,
  isConfirmedSnaEnginePilotProposal,
  currentActor,
  expirePendingRolls,
  reconcileCombatPendingRolls,
  resolvePreparedSceneBuff,
  type ApplyActionOptions,
} from "@/lib/rules/combat/engine";
import {
  DEFAULT_INTERACTIVE_ROLL_TIMEOUT_MS,
  applyGmRollTimerControl,
  authorizeRollResolution,
  detectTamperedCombatActionPayload,
  detectTamperedRollPayload,
  findExpiredPendingRollIds,
  findRollRequest,
  formatFallbackNoticePt,
  hasBlockingPendingRolls,
  hasPendingCombatResolution,
} from "@/lib/rules/interactive-rolls";
import { validateSpellSubstitution } from "@/lib/rules/combat/artifact-substitution";
import { abilityModifier } from "@/lib/rules/character";
import { effectiveBinderProgression } from "@/lib/game/multiclass";
import {
  getVestige,
  maxBoundVestigesForBinderLevel,
  maxVestigeLevelForBinderLevel,
  resolveVestigeBindingCheck,
} from "@/lib/rules/binder";
import { resolveLoadout } from "@/lib/data/srd";
import { canAct } from "@/lib/rules/conditions";
import { createRng, parseDice, rollDice, rollDie } from "@/lib/rules/dice";
import type {
  CharacterBuild,
  CombatAction,
  CombatantArtifactPowerSnapshot,
  SaveType,
} from "@/lib/rules/types";
import { resolveCompendiumSubstitutionSpell } from "./artifact-spell-resolver";
import { applySessionAnyspellPrepareInTx } from "./anyspell-session";
import {
  loadCampaignHeroArtifactPowersInTx,
  loadHiddenArtifactInstanceIdsForPlayerInTx,
  lockAndSpendArtifactPowerChargeInTx,
  migrateRosterArtifactsToHeroInTx,
  rechargeCampaignArtifactsOnLongRestInTx,
  rowToArtifactDefinition,
  rowToArtifactInstance,
} from "./artifacts-store";
import {
  isGmArtifactsEnabled,
  isGmHeroBindingEnabledForCampaign,
  isGmPcTemporaryControlEnabled,
} from "./flag";
import { isIncompleteLegacyDraft } from "@/lib/rules/legacy-import";
import { ownsCharacter } from "@/lib/server/character-owner";
import {
  alertCampParty,
  buildPerceptionQuizChoices,
  buildSoundCueSpec,
  declarePerceived,
  fireSceneCue,
  moveSceneHero,
  resolveScenePerceptionCheck,
  setHeroStance,
} from "@/lib/tabletop/scene";
import { stripServerManagedCampaignSettings } from "@/lib/game/gm-campaign/prestige-alignment-exception";
import {
  computeAnimalCompanionSheet,
  extractCompanionVitals,
  isCompanionOfficiallyDead,
  reconcileCompanionVitalsForMaxHp,
  recordAnimalCompanionDeath,
  type AnimalCompanionRecord,
} from "@/lib/rules/companions";
import { isSandboxCompanionId } from "@/lib/server/arena-sandbox/snapshot";
import {
  isAnimalCompanionsAllowedForUser,
  isAnimalCompanionsEnabled,
} from "@/lib/server/companions/flag";
import { GmCampaignError } from "./errors";
import { resolveCampaignCustomMapTx } from "./map-store";
import {
  closeActivePcLeasesTx,
  createSessionTotalAbsenceLeaseTx,
  loadActivePcLeasesForRunTx,
  loadRecentReclaimedNoticesForOwnerTx,
  revokeActiveLeasesForOwnerInCampaignTx,
  revokeIncompatibleLeasesOnCampaignPolicyChangeTx,
  syncStalePcLeaseStatusTx,
} from "./pc-control-store";
import {
  clearDeferredExclusionsForRunTx,
  initializeSessionParticipationTx,
  loadSessionParticipationMapTx,
  type InitialSessionParticipationEntry,
} from "./participation-store";
import {
  assertPeerDelegatedCombatActionAuthorized,
  authorizePeerDelegatedRollResolution,
  buildPeerDelegationAttribution,
  evaluatePostActionPeerDelegationCompletion,
  formatPeerDelegatedEventSummary,
  type PeerDelegationLeaseRecord,
} from "@/lib/game/gm-campaign/peer-delegation";
import { isGmPeerDelegationEnabled } from "./peer-delegation-service";
import { isMcpAbsentPlayerCopilotEnabled } from "@/lib/server/gm-copilot/config";
import {
  closePeerDelegationsOnEncounterEndTx,
  closePeerDelegationsOnSessionCloseTx,
  loadActivePeerLeasesForSessionTx,
  loadPendingPeerInvitesForSessionTx,
  revokePeerDelegationsForScopeTx,
} from "./peer-delegation-store";
import {
  listCampaignPrestigeAlignmentExceptionsInTx,
  resolveVerifiedExceptionsForCampaignHero,
} from "./prestige-alignment-exception";
import { loadSessionPresenceMapTx } from "./presence-store";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Read only the bounded same-campaign source runs referenced by these heroes. */
export async function loadVerifiedEnlargeCarryForHeroesTx(tx:Tx,campaignId:string,heroes:readonly GmHeroMemberView[]){
  const carryRunIds=[...new Set(heroes.flatMap(h=>(h.vitals.activeEffects??[]).flatMap(e=>{
    const id=e.enlargeSelfCarryReceipt?.sourceRunId;
    return e.effectSpecId==="spell:enlarge-person"&&typeof id==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)?[id]:[];
  })))];
  const sources=carryRunIds.length?await tx.select().from(gmEncounterRun).where(and(eq(gmEncounterRun.campaignId,campaignId),eq(gmEncounterRun.status,"finished"),inArray(gmEncounterRun.id,carryRunIds))):[];
  const verifiedEnlargeCarry=new Map<string,string>();
  for(const hero of heroes){
    const effects=(hero.vitals.activeEffects??[]).filter(e=>e.effectSpecId==="spell:enlarge-person");
    if(effects.length!==1)continue;
    const effect=effects[0]!;
    if(verifyEnlargeSelfCarriedOrigin({campaignId,hero,effect,source:sources.find(r=>r.id===effect.enlargeSelfCarryReceipt?.sourceRunId)}))verifiedEnlargeCarry.set(hero.heroId,effect.id);
  }
  return verifiedEnlargeCarry;
}


function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function stableHash(payload: unknown): string {
  return sha256(JSON.stringify(payload));
}

async function requireActiveMember(tx: Tx, campaignId: string, userId: string) {
  const [member] = await tx
    .select()
    .from(gmMember)
    .where(
      and(
        eq(gmMember.campaignId, campaignId),
        eq(gmMember.userId, userId),
        eq(gmMember.status, "active"),
      ),
    );
  if (!member) throw new GmCampaignError("Acesso indisponível.", 404);
  return member;
}

async function requireGm(tx: Tx, campaignId: string, userId: string) {
  const member = await requireActiveMember(tx, campaignId, userId);
  if (member.role !== "gm") {
    throw new GmCampaignError("Apenas o mestre pode realizar esta ação.", 403);
  }
  return member;
}

export async function loadHeroesWithMembersTx(
  tx: Tx,
  campaignId: string,
): Promise<GmHeroMemberView[]> {
  return loadHeroesWithMembers(tx, campaignId);
}

export async function loadCampaignHeroCompanionsForHeroesTx(
  tx: Tx,
  campaignId: string,
  heroes: readonly GmHeroMemberView[],
): Promise<AnimalCompanionRecord[]> {
  return loadCampaignHeroCompanionsInTx(tx, campaignId, heroes);
}

async function loadHeroesWithMembers(tx: Tx, campaignId: string): Promise<GmHeroMemberView[]> {
  const rows = await tx
    .select({
      heroId: gmHero.id,
      userId: gmHero.ownerId,
      build: gmHero.build,
      vitals: gmHero.vitals,
      alias: gmMember.alias,
    })
    .from(gmHero)
    .innerJoin(
      gmMember,
      and(
        eq(gmMember.campaignId, gmHero.campaignId),
        eq(gmMember.userId, gmHero.ownerId),
        eq(gmMember.status, "active"),
      ),
    )
    .where(
      and(
        eq(gmHero.campaignId, campaignId),
        eq(gmHero.status, "active"),
        isNull(gmHero.archivedAt),
      ),
    );
  return rows;
}

/**
 * Carrega os companheiros animais ativos vinculados aos `gm_hero` desta campanha (fail-closed):
 * - Respeita `ANIMAL_COMPANIONS_ENABLED` + `ANIMAL_COMPANIONS_ALLOWLIST` por dono;
 * - Isola estritamente por `campaignId`, `ownerContext = "gm_hero"` e `status = "active"`;
 * - Omite notas privadas do Mestre (`notes`) para nunca vazar segredos no estado de combate;
 * - Ignora companheiros oficialmente mortos (`currentHp <= -10` ou condição `dead`).
 */
async function loadCampaignHeroCompanionsInTx(
  tx: Tx,
  campaignId: string,
  heroes: readonly GmHeroMemberView[],
): Promise<AnimalCompanionRecord[]> {
  if (!isAnimalCompanionsEnabled() || heroes.length === 0) return [];
  const userIds = Array.from(new Set(heroes.map((h) => h.userId)));
  const userRows = await tx
    .select({ id: userTable.id, email: userTable.email })
    .from(userTable)
    .where(inArray(userTable.id, userIds));
  const emailByUserId = new Map(userRows.map((u) => [u.id, u.email]));

  const eligibleHeroById = new Map<string, GmHeroMemberView>();
  for (const h of heroes) {
    if (!isAnimalCompanionsAllowedForUser(h.userId, emailByUserId.get(h.userId))) {
      continue;
    }
    eligibleHeroById.set(h.heroId, h);
  }
  const eligibleHeroIds = Array.from(eligibleHeroById.keys());
  if (eligibleHeroIds.length === 0) return [];

  const rows = await tx
    .select()
    .from(heroCompanion)
    .where(
      and(
        eq(heroCompanion.ownerContext, "gm_hero"),
        eq(heroCompanion.campaignId, campaignId),
        eq(heroCompanion.status, "active"),
        inArray(heroCompanion.ownerEntityId, eligibleHeroIds),
      ),
    )
    .orderBy(desc(heroCompanion.updatedAt));

  const seenOwnerKind = new Set<string>();
  const companions: AnimalCompanionRecord[] = [];
  for (const row of rows) {
    const hero = eligibleHeroById.get(row.ownerEntityId);
    if (!hero || row.ownerUserId !== hero.userId) continue;
    const key = `${row.ownerEntityId}:${row.kind}`;
    if (seenOwnerKind.has(key)) continue;
    const cfg = row.config;
    const record: AnimalCompanionRecord = {
      id: row.id,
      ownerContext: row.ownerContext,
      ownerEntityId: row.ownerEntityId,
      ownerUserId: row.ownerUserId,
      ...(row.campaignId ? { campaignId: row.campaignId } : {}),
      kind: row.kind,
      name: row.name,
      speciesId: row.speciesId,
      miniId: row.miniId,
      status: row.status,
      knownTricks: [...(cfg.knownTricks ?? [])],
      bonusTricks: [...(cfg.bonusTricks ?? [])],
      feats: [...(cfg.feats ?? [])],
      skillRanks: { ...(cfg.skillRanks ?? {}) },
      ...(cfg.bardingArmorId !== undefined ? { bardingArmorId: cfg.bardingArmorId } : {}),
      ...(cfg.equipment ? { equipment: cloneCompanionEquipmentState(cfg.equipment) } : {}),
      ...(cfg.allowedGearNotes ? { allowedGearNotes: [...cfg.allowedGearNotes] } : {}),
      // Nunca projeta `cfg.notes` (segredo do Mestre) no estado de combate
      ...(cfg.legacyAudit ? { legacyAudit: structuredClone(cfg.legacyAudit) } : {}),
      vitals: structuredClone(row.vitals),
      revision: row.revision,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
    if (isCompanionOfficiallyDead(record.vitals)) continue;
    seenOwnerKind.add(key);
    companions.push(record);
  }
  return companions;
}

async function loadCreaturesMap(tx: Tx, campaignId: string): Promise<Record<string, GmCreatureSpec>> {
  const rows = await tx
    .select()
    .from(gmCreature)
    .where(eq(gmCreature.campaignId, campaignId));
  const map: Record<string, GmCreatureSpec> = {};
  for (const row of rows) map[row.id] = { ...row.spec, revision: row.revision };
  return map;
}

async function buildCustomResolverTx(
  tx: Tx,
  campaignId: string,
  ref: GmMapRef,
): Promise<CustomMapResolver | undefined> {
  if (ref.kind !== "custom") return undefined;
  const resolved = await resolveCampaignCustomMapTx(tx, campaignId, ref.mapId, ref.revisionId);
  return (mapId, revisionId) =>
    mapId === ref.mapId && (!revisionId || revisionId === ref.revisionId) ? resolved : null;
}

async function buildSceneFromCampaignSceneTx(
  tx: Tx,
  campaignId: string,
  sceneRow: typeof gmScene.$inferSelect,
  heroes: GmHeroMemberView[],
  settings: GmCampaignSettings,
  planContext?: { planId?: string; plannedSceneOrder?: string[] },
): Promise<GmSessionSceneState> {
  const mapRef = normalizeMapRef({ mapRef: sceneRow.mapRef }, DEFAULT_THEATER_MAP_REF);
  const customResolver = await buildCustomResolverTx(tx, campaignId, mapRef);
  const baseScene = buildSessionSceneState(mapRef, heroes, randomInt(1, 2147483647), {
    customResolver,
    settings,
  });

  // Popula tokens de NPCs vinculados à cena em quadrados livres
  const npcTokens: GmSceneNpcToken[] = [];
  if (sceneRow.npcIds.length > 0) {
    const npcRows = await tx
      .select()
      .from(gmNpc)
      .where(
        and(
          eq(gmNpc.campaignId, campaignId),
          inArray(gmNpc.id, sceneRow.npcIds),
          isNull(gmNpc.archivedAt),
        ),
      );
    const occupied = new Set<string>([
      ...baseScene.sceneState.map.walls,
      ...Object.values(baseScene.sceneState.placements).map(
        (p) => `${p.position.x},${p.position.y}`,
      ),
    ]);
    let idx = 0;
    for (const npc of npcRows) {
      let pos = {
        x: Math.max(0, Math.min(baseScene.sceneState.map.width - 1, baseScene.sceneState.map.width - 3 - (idx % 3))),
        y: Math.max(0, Math.min(baseScene.sceneState.map.height - 1, 2 + idx)),
      };
      if (occupied.has(`${pos.x},${pos.y}`)) {
        outer: for (let y = 1; y < baseScene.sceneState.map.height - 1; y += 1) {
          for (let x = baseScene.sceneState.map.width - 2; x >= 1; x -= 1) {
            if (!occupied.has(`${x},${y}`)) {
              pos = { x, y };
              break outer;
            }
          }
        }
      }
      occupied.add(`${pos.x},${pos.y}`);
      npcTokens.push({
        id: `scene-npc-${npc.id.slice(0, 8)}-${idx}`,
        name: npc.name,
        team: npc.attitude === "hostile" ? "monsters" : "party",
        position: pos,
        size: "medium",
        hidden: npc.visibility === "gm-secret",
        npcId: npc.id,
        ...(npc.creatureId
          ? { source: { kind: "creature", creatureId: npc.creatureId } }
          : {}),
        ...(npc.secrets ? { notes: npc.secrets } : {}),
      });
      idx += 1;
    }
  }

  baseScene.sceneState.title = sceneRow.title;
  return syncSceneVisionMemory({
    ...baseScene,
    ...(planContext?.planId ? { planId: planContext.planId } : {}),
    ...(planContext?.plannedSceneOrder
      ? { plannedSceneOrder: [...planContext.plannedSceneOrder] }
      : {}),
    activeSceneId: sceneRow.id,
    publicDescription: sceneRow.data.publicDescription || undefined,
    gmSceneNotes: sceneRow.data.gmNotes || undefined,
    sceneNpcs: npcTokens,
    sceneClues: structuredClone(sceneRow.data.clues ?? []),
    sceneTraps: structuredClone(sceneRow.data.traps ?? []),
    sceneCues: structuredClone(sceneRow.data.cues ?? []),
  });
}

export async function appendGmSessionEventTx(
  tx: Tx,
  input: {
    campaignId: string;
    sessionId: string;
    visibility: GmEventVisibility;
    audienceUserIds?: string[];
    kind: GmEventKind;
    actorUserId?: string;
    summary: string;
    payload?: Record<string, unknown>;
  },
): Promise<GmEventEntry> {
  return appendEvent(tx, input);
}

async function appendEvent(
  tx: Tx,
  input: {
    campaignId: string;
    sessionId: string;
    visibility: GmEventVisibility;
    audienceUserIds?: string[];
    kind: GmEventKind;
    actorUserId?: string;
    summary: string;
    payload?: Record<string, unknown>;
  },
): Promise<GmEventEntry> {
  const [latest] = await tx
    .select({ maxSeq: sql<number>`coalesce(max(${gmEvent.seq}), 0)` })
    .from(gmEvent)
    .where(eq(gmEvent.sessionId, input.sessionId));
  const nextSeq = Number(latest?.maxSeq ?? 0) + 1;
  const id = randomUUID();
  const now = new Date();
  await tx.insert(gmEvent).values({
    id,
    campaignId: input.campaignId,
    sessionId: input.sessionId,
    seq: nextSeq,
    visibility: input.visibility,
    audienceUserIds: input.audienceUserIds ?? null,
    kind: input.kind,
    actorUserId: input.actorUserId ?? null,
    summary: input.summary,
    payload: input.payload ?? null,
    createdAt: now,
  });
  return {
    id,
    seq: nextSeq,
    visibility: input.visibility,
    ...(input.audienceUserIds ? { audienceUserIds: input.audienceUserIds } : {}),
    kind: input.kind,
    ...(input.actorUserId ? { actorUserId: input.actorUserId } : {}),
    summary: input.summary,
    ...(input.payload ? { payload: input.payload } : {}),
    createdAt: now.toISOString(),
  };
}

// =========================================================================
// Campanhas
// =========================================================================

export async function listMyGmCampaigns(userId: string) {
  const rows = await db
    .select({
      id: gmCampaign.id,
      title: gmCampaign.title,
      description: gmCampaign.description,
      status: gmCampaign.status,
      role: gmMember.role,
      alias: gmMember.alias,
      updatedAt: gmCampaign.updatedAt,
      createdAt: gmCampaign.createdAt,
    })
    .from(gmMember)
    .innerJoin(gmCampaign, eq(gmCampaign.id, gmMember.campaignId))
    .where(and(eq(gmMember.userId, userId), eq(gmMember.status, "active")))
    .orderBy(desc(gmCampaign.updatedAt));

  const sessions = await db
    .select({
      id: gmSession.id,
      campaignId: gmSession.campaignId,
      title: gmSession.title,
      phase: gmSession.phase,
      updatedAt: gmSession.updatedAt,
    })
    .from(gmSession)
    .where(isNull(gmSession.closedAt))
    .orderBy(desc(gmSession.updatedAt));

  const openSessionByCampaign = new Map<
    string,
    { id: string; title: string; phase: GmSessionPhase; updatedAt: string }
  >();
  for (const s of sessions) {
    if (!openSessionByCampaign.has(s.campaignId)) {
      openSessionByCampaign.set(s.campaignId, {
        id: s.id,
        title: s.title,
        phase: s.phase,
        updatedAt: s.updatedAt.toISOString(),
      });
    }
  }

  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    description: row.description,
    status: row.status,
    role: row.role,
    alias: row.alias,
    updatedAt: row.updatedAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    activeSession: openSessionByCampaign.get(row.id) ?? null,
  }));
}

export async function createGmCampaign(
  userId: string,
  input: {
    title: string;
    description: string;
    privateNotes?: string;
    alias: string;
    settings?: GmCampaignSettings;
    idempotencyKey?: string;
  },
) {
  const settings = input.settings ?? DEFAULT_GM_CAMPAIGN_SETTINGS;
  return db.transaction(async (tx) => {
    if (input.idempotencyKey) {
      const [existing] = await tx
        .select({ id: gmCampaign.id })
        .from(gmCampaign)
        .where(
          and(
            eq(gmCampaign.ownerId, userId),
            eq(gmCampaign.creationKey, input.idempotencyKey),
          ),
        );
      if (existing) return { id: existing.id };
    }

    const id = randomUUID();
    const now = new Date();
    await tx.insert(gmCampaign).values({
      id,
      ownerId: userId,
      title: input.title,
      description: input.description,
      privateNotes: input.privateNotes ?? null,
      status: "active",
      settings,
      creationKey: input.idempotencyKey ?? null,
      revision: 1,
      createdAt: now,
      updatedAt: now,
    });
    await tx.insert(gmMember).values({
      campaignId: id,
      userId,
      role: "gm",
      status: "active",
      alias: input.alias,
      lastSeenAt: now,
      joinedAt: now,
    });
    return { id };
  });
}

export async function getGmCampaignDetail(userId: string, campaignId: string) {
  return db.transaction(
    async (tx) => {
      const member = await requireActiveMember(tx, campaignId, userId);
      const [camp] = await tx
        .select()
        .from(gmCampaign)
        .where(eq(gmCampaign.id, campaignId));
      if (!camp) throw new GmCampaignError("Campanha indisponível.", 404);

      const members = await tx
        .select()
        .from(gmMember)
        .where(and(eq(gmMember.campaignId, campaignId), eq(gmMember.status, "active")));

      const heroes = await tx
        .select()
        .from(gmHero)
        .where(
          and(
            eq(gmHero.campaignId, campaignId),
            eq(gmHero.status, "active"),
            isNull(gmHero.archivedAt),
          ),
        );
      const heroByUser = new Map(heroes.map((h) => [h.ownerId, h]));

      const sessions = await tx
        .select({
          id: gmSession.id,
          title: gmSession.title,
          phase: gmSession.phase,
          revision: gmSession.revision,
          openedAt: gmSession.openedAt,
          updatedAt: gmSession.updatedAt,
          closedAt: gmSession.closedAt,
        })
        .from(gmSession)
        .where(eq(gmSession.campaignId, campaignId))
        .orderBy(desc(gmSession.openedAt))
        .limit(20);

      const publicMembers = members.map((m) => {
        const h = heroByUser.get(m.userId);
        return {
          userId: m.userId,
          role: m.role,
          alias: m.alias,
          joinedAt: m.joinedAt.toISOString(),
          ...(member.role === "gm" || m.userId === userId
            ? { absencePreference: normalizeMemberAbsencePreference(m.absencePreference) }
            : {}),
          hero: h
            ? {
                id: h.id,
                name: h.name,
                classId: h.classId,
                level: h.level,
                revision: h.revision,
                vitals:
                  member.role === "gm"
                    ? {...h.vitals,activeEffects:sanitizeActiveEffectsForViewer(h.vitals.activeEffects,{viewerRole:"gm"})}
                    : {
                        ...h.vitals,
                        activeEffects: sanitizeActiveEffectsForViewer(h.vitals.activeEffects, {
                          viewerRole: "player",
                          isOwner: m.userId === userId,
                        }),
                      },
                ...(member.role === "gm" ? { build: h.build } : {}),
              }
            : null,
        };
      });

      const base = {
        id: camp.id,
        title: camp.title,
        description: camp.description,
        status: camp.status,
        revision: camp.revision,
        settings: stripServerManagedCampaignSettings(camp.settings),
        artifactsEnabled: isGmArtifactsEnabled(),
        heroBindingEnabled: isGmHeroBindingEnabledForCampaign(camp.id),
        pcTemporaryControlEnabled: isGmPcTemporaryControlEnabled(),
        absentPcCopilotEnabled: isMcpAbsentPlayerCopilotEnabled(),
        peerDelegationEnabled: isGmPeerDelegationEnabled(),
        myAbsencePreference: normalizeMemberAbsencePreference(member.absencePreference),
        role: member.role,
        you: userId,
        members: publicMembers,
        sessions: sessions.map((s) => ({
          id: s.id,
          title: s.title,
          phase: s.phase,
          revision: s.revision,
          openedAt: s.openedAt.toISOString(),
          updatedAt: s.updatedAt.toISOString(),
          closedAt: s.closedAt ? s.closedAt.toISOString() : null,
        })),
      };

      if (member.role !== "gm") {
        const ownHero = heroByUser.get(userId);
        const hiddenOwnArtifactIds = ownHero
          ? await loadHiddenArtifactInstanceIdsForPlayerInTx(tx, campaignId, ownHero.id)
          : new Set<string>();
        const ownAlignmentExceptions = ownHero
          ? resolveVerifiedExceptionsForCampaignHero({
              settings: camp.settings,
              campaignId,
              ownerUserId: ownHero.ownerId,
              heroId: ownHero.id,
              build: ownHero.build,
            }).verified
          : [];
        return {
          ...base,
          myHero: ownHero
            ? {
                id: ownHero.id,
                name: ownHero.name,
                classId: ownHero.classId,
                level: ownHero.level,
                build: redactBuildForPlayer(ownHero.build, {
                  hiddenArtifactInstanceIds: hiddenOwnArtifactIds,
                }),
                vitals: {
                  ...ownHero.vitals,
                  activeEffects: sanitizeActiveEffectsForViewer(ownHero.vitals.activeEffects, {
                    viewerRole: "player",
                    isOwner: true,
                  }),
                },
                ...(ownAlignmentExceptions.length > 0
                  ? { approvedPrestigeAlignmentExceptions: ownAlignmentExceptions }
                  : {}),
              }
            : null,
        };
      }

      const alignmentExceptions = await listCampaignPrestigeAlignmentExceptionsInTx(
        tx,
        campaignId,
        camp.settings,
      );

      const invites = await tx
        .select({
          id: gmInvite.id,
          maxUses: gmInvite.maxUses,
          usesCount: gmInvite.usesCount,
          expiresAt: gmInvite.expiresAt,
          revokedAt: gmInvite.revokedAt,
          createdAt: gmInvite.createdAt,
        })
        .from(gmInvite)
        .where(eq(gmInvite.campaignId, campaignId))
        .orderBy(desc(gmInvite.createdAt))
        .limit(10);

      const creatures = await tx
        .select()
        .from(gmCreature)
        .where(eq(gmCreature.campaignId, campaignId))
        .orderBy(desc(gmCreature.updatedAt));

      const encounters = await tx
        .select()
        .from(gmEncounter)
        .where(eq(gmEncounter.campaignId, campaignId))
        .orderBy(desc(gmEncounter.updatedAt));

      return {
        ...base,
        privateNotes: camp.privateNotes ?? "",
        invites: invites.map((inv) => ({
          id: inv.id,
          maxUses: inv.maxUses,
          usesCount: inv.usesCount,
          expiresAt: inv.expiresAt.toISOString(),
          revokedAt: inv.revokedAt ? inv.revokedAt.toISOString() : null,
          createdAt: inv.createdAt.toISOString(),
        })),
        creatures: creatures.map((c) => ({ ...c.spec, revision: c.revision })),
        encounters: encounters.map((e) => ({
          id: e.id,
          title: e.title,
          draft: e.draft,
          draftRevision: e.draftRevision,
          latestRevisionId: e.latestRevisionId,
          latestRevisionNumber: e.latestRevisionNumber,
          updatedAt: e.updatedAt.toISOString(),
        })),
        alignmentExceptions,
      };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

export async function updateGmCampaign(
  userId: string,
  campaignId: string,
  input: {
    title?: string;
    description?: string;
    privateNotes?: string;
    status?: "draft" | "active" | "archived";
    settings?: GmCampaignSettings;
    expectedRevision?: number;
  },
) {
  return db.transaction(async (tx) => {
    // Serializa mudança de política/status ou revogação com cestas econômicas.
    await lockGmCampaignEconomyTx(tx, campaignId);
    await requireGm(tx, campaignId, userId);
    const [camp] = await tx
      .select()
      .from(gmCampaign)
      .where(eq(gmCampaign.id, campaignId))
      .for("update");
    if (!camp) throw new GmCampaignError("Campanha indisponível.", 404);
    if (
      input.expectedRevision !== undefined &&
      camp.revision !== input.expectedRevision
    ) {
      throw new GmCampaignError(
        "A campanha foi alterada em outra aba. Recarregue antes de salvar.",
        409,
        camp.revision,
      );
    }
    if(input.settings!==undefined||input.status!==undefined)await assertNoSnaMesaCampaignWritePolicyTx(tx,campaignId);
    const now = new Date();
    const nextRevision = camp.revision + 1;
    const nextSettings =
      input.settings !== undefined
        ? {
            ...stripServerManagedCampaignSettings(input.settings),
            ...(camp.settings.prestigeAlignmentExceptions?.length
              ? { prestigeAlignmentExceptions: camp.settings.prestigeAlignmentExceptions }
              : {}),
          }
        : undefined;
    await tx
      .update(gmCampaign)
      .set({
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.privateNotes !== undefined ? { privateNotes: input.privateNotes } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        ...(nextSettings !== undefined ? { settings: nextSettings } : {}),
        revision: nextRevision,
        updatedAt: now,
      })
      .where(eq(gmCampaign.id, campaignId));
    if (input.settings !== undefined) {
      await revokeIncompatibleLeasesOnCampaignPolicyChangeTx(tx, {
        campaignId,
        actorUserId: userId,
        nextPolicy: normalizeCampaignAbsencePolicy(input.settings.absenceControlPolicy),
        now,
      });
    }
    return { ok: true, revision: nextRevision };
  });
}

export async function revokeGmMember(
  gmUserId: string,
  campaignId: string,
  targetUserId: string,
) {
  return db.transaction(async (tx) => {
    // Serializa mudança de política/status ou revogação com cestas econômicas.
    await lockGmCampaignEconomyTx(tx, campaignId);
    await requireGm(tx, campaignId, gmUserId);
    if (targetUserId === gmUserId) {
      throw new GmCampaignError("O mestre proprietário não pode revogar a si mesmo.", 400);
    }
    const updated = await tx
      .update(gmMember)
      .set({ status: "revoked" })
      .where(
        and(
          eq(gmMember.campaignId, campaignId),
          eq(gmMember.userId, targetUserId),
          eq(gmMember.status, "active"),
        ),
      )
      .returning({ userId: gmMember.userId, alias: gmMember.alias });
    if (updated.length === 0) throw new GmCampaignError("Membro não encontrado.", 404);
    await revokeActiveLeasesForOwnerInCampaignTx(tx, {
      campaignId,
      ownerUserId: targetUserId,
      revokedByUserId: gmUserId,
      reason: "member_revoked",
      publicSummaryPrefix: `Acesso de ${updated[0]!.alias} foi revogado`,
      now: new Date(),
    });
    await revokePeerDelegationsForScopeTx(tx, {
      campaignId,
      userId: targetUserId,
      reason: "member_revoked",
      inviteReason: "owner_lost_control",
      actorUserId: gmUserId,
      now: new Date(),
    });
    return { ok: true };
  });
}

// =========================================================================
// Convites (token opaco com digest SHA-256)
// =========================================================================

export async function createGmInvite(
  userId: string,
  campaignId: string,
  input: { expiresInHours: number; maxUses: number },
) {
  return db.transaction(async (tx) => {
    await requireGm(tx, campaignId, userId);
    const rawToken = randomBytes(24).toString("base64url");
    const tokenDigest = sha256(rawToken);
    const id = randomUUID();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + input.expiresInHours * 3600 * 1000);
    await tx.insert(gmInvite).values({
      id,
      campaignId,
      tokenDigest,
      createdBy: userId,
      maxUses: input.maxUses,
      usesCount: 0,
      expiresAt,
      createdAt: now,
    });
    return {
      id,
      token: rawToken,
      expiresAt: expiresAt.toISOString(),
      maxUses: input.maxUses,
    };
  });
}

export async function revokeGmInvite(userId: string, campaignId: string, inviteId: string) {
  return db.transaction(async (tx) => {
    await requireGm(tx, campaignId, userId);
    const updated = await tx
      .update(gmInvite)
      .set({ revokedAt: new Date() })
      .where(
        and(
          eq(gmInvite.id, inviteId),
          eq(gmInvite.campaignId, campaignId),
          isNull(gmInvite.revokedAt),
        ),
      )
      .returning({ id: gmInvite.id });
    if (updated.length === 0) throw new GmCampaignError("Convite não encontrado.", 404);
    return { ok: true };
  });
}

/**
 * Preview seguro de convite: nunca vaza título/descrição para token inválido, revogado ou expirado.
 */
export async function previewGmInvite(rawToken: string) {
  const tokenDigest = sha256(rawToken);
  const [row] = await db
    .select({
      inviteId: gmInvite.id,
      campaignId: gmCampaign.id,
      campaignTitle: gmCampaign.title,
      campaignStatus: gmCampaign.status,
      maxUses: gmInvite.maxUses,
      usesCount: gmInvite.usesCount,
      expiresAt: gmInvite.expiresAt,
      revokedAt: gmInvite.revokedAt,
    })
    .from(gmInvite)
    .innerJoin(gmCampaign, eq(gmCampaign.id, gmInvite.campaignId))
    .where(eq(gmInvite.tokenDigest, tokenDigest));

  if (
    !row ||
    row.revokedAt ||
    row.expiresAt.getTime() <= Date.now() ||
    row.usesCount >= row.maxUses ||
    row.campaignStatus === "archived"
  ) {
    return { valid: false as const };
  }

  const openRosterRows = await db
    .select({
      id: gmCampaignRoster.id,
      name: gmCampaignRoster.name,
      classId: gmCampaignRoster.classId,
      level: gmCampaignRoster.level,
      expectedPlayerAlias: gmCampaignRoster.playerLabel,
      build: gmCampaignRoster.build,
    })
    .from(gmCampaignRoster)
    .where(
      and(
        eq(gmCampaignRoster.campaignId, row.campaignId),
        isNull(gmCampaignRoster.archivedAt),
        isNull(gmCampaignRoster.linkedHeroId),
      ),
    );
  const openRoster = openRosterRows
    .filter((r) => !isIncompleteLegacyDraft(r.build))
    .map((r) => ({
      id: r.id,
      name: r.name,
      classId: r.classId,
      level: r.level,
      expectedPlayerAlias: r.expectedPlayerAlias,
    }));

  return {
    valid: true as const,
    campaignTitle: row.campaignTitle,
    role: "player" as const,
    expiresAt: row.expiresAt.toISOString(),
    claimableRoster: openRoster,
  };
}

export async function acceptGmInvite(
  userId: string,
  userName: string,
  rawToken: string,
  input: {
    alias?: string;
    characterId?: string;
    rosterId?: string;
    quickClassId?: string;
    quickLevel?: number;
    quickName?: string;
  },
) {
  const tokenDigest = sha256(rawToken);
  return db.transaction(async (tx) => {
    const [inv] = await tx
      .select()
      .from(gmInvite)
      .where(eq(gmInvite.tokenDigest, tokenDigest))
      .for("update");
    if (!inv || inv.revokedAt || inv.expiresAt.getTime() <= Date.now()) {
      throw new GmCampaignError("Convite inválido ou expirado.", 404);
    }

    const [camp] = await tx
      .select()
      .from(gmCampaign)
      .where(eq(gmCampaign.id, inv.campaignId))
      .for("update");
    if (!camp || camp.status === "archived") {
      throw new GmCampaignError("Campanha indisponível.", 404);
    }

    // Reentrada idempotente: se já é membro ativo (GM ou jogador), não duplica personagem nem consome novo uso.
    const [existingMember] = await tx
      .select()
      .from(gmMember)
      .where(and(eq(gmMember.campaignId, camp.id), eq(gmMember.userId, userId)));
    if (existingMember?.status === "active") {
      return { campaignId: camp.id, role: existingMember.role, alreadyMember: true };
    }
    if (existingMember?.status === "revoked") {
      throw new GmCampaignError("Seu acesso a esta campanha foi revogado pelo mestre.", 403);
    }

    if (inv.usesCount >= inv.maxUses) {
      throw new GmCampaignError("Este convite atingiu o limite de usos.", 409);
    }

    const now = new Date();
    const nowIso = now.toISOString();
    const heroId = randomUUID();
    let heroBuild: CharacterBuild;
    let claimedVitals: ReturnType<typeof initialHeroVitals> | null = null;
    let sourceCharacterId: string | null = null;
    let claimedRosterId: string | null = null;

    if (input.rosterId) {
      const [rosterRow] = await tx
        .select()
        .from(gmCampaignRoster)
        .where(
          and(
            eq(gmCampaignRoster.id, input.rosterId),
            eq(gmCampaignRoster.campaignId, camp.id),
            isNull(gmCampaignRoster.archivedAt),
            isNull(gmCampaignRoster.linkedHeroId),
          ),
        )
        .for("update");
      if (!rosterRow) {
        throw new GmCampaignError(
          "Ficha pré-cadastrada indisponível ou já reivindicada por outro jogador.",
          409,
        );
      }
      if (isIncompleteLegacyDraft(rosterRow.build)) {
        throw new GmCampaignError(
          "Esta ficha pré-cadastrada ainda possui escolhas pendentes (LEGACY_DRAFT_INCOMPLETE) e não pode ser reivindicada até confirmação do mestre.",
          422,
          rosterRow.revision,
          "LEGACY_DRAFT_INCOMPLETE",
        );
      }
      claimedRosterId = rosterRow.id;
      heroBuild = {
        ...structuredClone(rosterRow.build),
        id: heroId,
        name: rosterRow.name,
        ownerId: userId,
      };
      claimedVitals = structuredClone(rosterRow.vitals);
    } else if (input.characterId) {
      const [owned] = await tx
        .select()
        .from(character)
        .where(and(eq(character.id, input.characterId), isNull(character.deletedAt)));
      if (!owned || !ownsCharacter(owned.ownerId, userId)) {
        throw new GmCampaignError("Personagem da conta indisponível.", 403);
      }
      sourceCharacterId = owned.id;
      heroBuild = {
        ...structuredClone(owned.build),
        id: heroId,
        ownerId: userId,
      };
    } else {
      const generated = generateCharacter({
        classId: input.quickClassId ?? "fighter",
        level: input.quickLevel ?? 1,
        seed: randomInt(1, 2147483647),
      });
      heroBuild = {
        ...generated,
        id: heroId,
        name: input.quickName?.trim() || generated.name,
        ownerId: userId,
      };
    }

    const vitals = claimedVitals ?? initialHeroVitals(heroBuild, nowIso);
    const alias = (input.alias?.trim() || userName || "Jogador").slice(0, 30);

    await tx.insert(gmMember).values({
      campaignId: camp.id,
      userId,
      role: "player",
      status: "active",
      alias,
      lastSeenAt: now,
      joinedAt: now,
    });

    await tx.insert(gmHero).values({
      id: heroId,
      campaignId: camp.id,
      ownerId: userId,
      sourceCharacterId,
      sourceRosterId: claimedRosterId,
      status: "active",
      revision: 1,
      name: heroBuild.name,
      classId: heroBuild.classId,
      level: heroBuild.level,
      build: heroBuild,
      vitals,
      createdAt: now,
      updatedAt: now,
    });

    if (claimedRosterId) {
      await tx
        .update(gmCampaignRoster)
        .set({
          linkedHeroId: heroId,
          claimedByUserId: userId,
          updatedAt: now,
        })
        .where(eq(gmCampaignRoster.id, claimedRosterId));
      await migrateRosterArtifactsToHeroInTx(tx, {
        campaignId: camp.id,
        rosterId: claimedRosterId,
        heroId,
        claimingUserId: userId,
        now,
      });
    }

    await tx
      .update(gmInvite)
      .set({ usesCount: inv.usesCount + 1 })
      .where(eq(gmInvite.id, inv.id));

    return { campaignId: camp.id, role: "player" as GmMemberRole, heroId, alreadyMember: false };
  });
}

// =========================================================================
// Biblioteca de Vilões e Monstros da Campanha (gm_creature)
// =========================================================================

export interface CreateGmCreatureInput {
  name: string;
  kind: "monster-override" | "npc-class";
  teamDefault: "monsters" | "party";
  monsterOverride?: GmCreatureSpec["monsterOverride"];
  classSpec?: {
    classId: string;
    raceId?: string;
    level: number;
    weaponId?: string;
    armorId?: string | null;
    shieldId?: string | null;
    seed?: number;
  };
  build?: CharacterBuild;
  privateNotes?: string;
}

export async function createGmCreatureTx(
  tx: Tx,
  userId: string,
  campaignId: string,
  input: CreateGmCreatureInput,
): Promise<GmCreatureSpec> {
  await requireGm(tx, campaignId, userId);
  const id = randomUUID();
  const now = new Date();
  const nowIso = now.toISOString();

  let build: CharacterBuild | undefined;
  if (input.kind === "npc-class") {
    if (input.build) {
      build = { ...structuredClone(input.build), id, name: input.name, ownerId: undefined };
    } else if (input.classSpec) {
      const gen = generateCharacter({
        classId: input.classSpec.classId,
        raceId: input.classSpec.raceId,
        level: input.classSpec.level,
        name: input.name,
        weaponId: input.classSpec.weaponId,
        armorId: input.classSpec.armorId,
        shieldId: input.classSpec.shieldId,
        seed: input.classSpec.seed ?? randomInt(1, 2147483647),
      });
      build = {
        ...gen,
        id,
        name: input.name,
        ownerId: undefined,
      };
    } else {
      throw new GmCampaignError("Informe classSpec ou build para vilão/NPC com classe.", 400);
    }
  } else if (!input.monsterOverride) {
    throw new GmCampaignError("Informe monsterOverride para monstro customizado.", 400);
  }

  const spec: GmCreatureSpec = {
    id,
    name: input.name,
    kind: input.kind,
    teamDefault: input.teamDefault,
    ...(build ? { build } : {}),
    ...(input.monsterOverride ? { monsterOverride: input.monsterOverride } : {}),
    ...(input.privateNotes ? { privateNotes: input.privateNotes } : {}),
    revision: 1,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  await tx.insert(gmCreature).values({
    id,
    campaignId,
    name: spec.name,
    kind: spec.kind,
    teamDefault: spec.teamDefault,
    spec,
    revision: 1,
    createdAt: now,
    updatedAt: now,
  });
  return spec;
}

export async function createGmCreature(
  userId: string,
  campaignId: string,
  input: CreateGmCreatureInput,
) {
  return db.transaction((tx) => createGmCreatureTx(tx, userId, campaignId, input));
}

export type UpdateGmCreaturePatch = Partial<
  Pick<GmCreatureSpec, "name" | "teamDefault" | "monsterOverride" | "build" | "privateNotes">
> & {
  expectedRevision?: number;
};

export async function updateGmCreatureTx(
  tx: Tx,
  userId: string,
  campaignId: string,
  creatureId: string,
  patch: UpdateGmCreaturePatch,
  options?: { requireExpectedRevision?: boolean },
): Promise<GmCreatureSpec> {
  await requireGm(tx, campaignId, userId);
  const [existing] = await tx
    .select()
    .from(gmCreature)
    .where(and(eq(gmCreature.id, creatureId), eq(gmCreature.campaignId, campaignId)))
    .for("update");
  if (!existing) throw new GmCampaignError("Criatura não encontrada.", 404);
  if (options?.requireExpectedRevision && patch.expectedRevision === undefined) {
    throw new GmCampaignError(
      "expectedRevision é obrigatório para atualizar esta criatura.",
      400,
    );
  }
  if (
    patch.expectedRevision !== undefined &&
    existing.revision !== patch.expectedRevision
  ) {
    throw new GmCampaignError(
      "Esta criatura foi modificada em outra aba. Recarregue antes de salvar.",
      409,
      existing.revision,
    );
  }
  const now = new Date();
  const nextRevision = existing.revision + 1;
  const nextName = patch.name ?? existing.spec.name;
  const normalizedBuild =
    patch.build !== undefined
      ? {
          ...structuredClone(patch.build),
          id: existing.id,
          name: nextName,
          ownerId: undefined,
        }
      : existing.spec.build
        ? {
            ...existing.spec.build,
            name: nextName,
            ownerId: undefined,
          }
        : undefined;

  const updatedSpec: GmCreatureSpec = {
    ...existing.spec,
    ...(patch.name !== undefined ? { name: patch.name } : {}),
    ...(patch.teamDefault !== undefined ? { teamDefault: patch.teamDefault } : {}),
    ...(patch.monsterOverride !== undefined ? { monsterOverride: patch.monsterOverride } : {}),
    ...(normalizedBuild !== undefined ? { build: normalizedBuild } : {}),
    ...(patch.privateNotes !== undefined ? { privateNotes: patch.privateNotes } : {}),
    revision: nextRevision,
    updatedAt: now.toISOString(),
  };
  await tx
    .update(gmCreature)
    .set({
      name: updatedSpec.name,
      teamDefault: updatedSpec.teamDefault,
      spec: updatedSpec,
      revision: nextRevision,
      updatedAt: now,
    })
    .where(eq(gmCreature.id, creatureId));
  return updatedSpec;
}

export async function updateGmCreature(
  userId: string,
  campaignId: string,
  creatureId: string,
  patch: UpdateGmCreaturePatch,
) {
  return db.transaction((tx) => updateGmCreatureTx(tx, userId, campaignId, creatureId, patch));
}

export async function deleteGmCreature(userId: string, campaignId: string, creatureId: string) {
  return db.transaction(async (tx) => {
    await requireGm(tx, campaignId, userId);
    const deleted = await tx
      .delete(gmCreature)
      .where(and(eq(gmCreature.id, creatureId), eq(gmCreature.campaignId, campaignId)))
      .returning({ id: gmCreature.id });
    if (deleted.length === 0) throw new GmCampaignError("Criatura não encontrada.", 404);
    return { ok: true };
  });
}

// =========================================================================
// Encontros (Rascunho -> Revisão Publicada Imutável -> Dry-Run)
// =========================================================================

export async function saveGmEncounterDraftTx(
  tx: Tx,
  userId: string,
  campaignId: string,
  draft: GmEncounterDraft,
  encounterId?: string,
  options?: {
    expectedDraftRevision?: number;
    requireExpectedDraftRevision?: boolean;
  },
) {
  await requireGm(tx, campaignId, userId);
  const creatures = await loadCreaturesMap(tx, campaignId);
  const ref = normalizeMapRef(
    { mapRef: draft.mapRef, mapPresetId: draft.mapPresetId },
    DEFAULT_BLANK_GRID_MAP_REF,
  );
  const customResolver = await buildCustomResolverTx(tx, campaignId, ref);
  const errors = validateEncounterDraft(draft, creatures, { customResolver });
  if (errors.length > 0) {
    throw new GmCampaignError(errors[0]!, 400);
  }

  const now = new Date();
  if (encounterId) {
    const [existing] = await tx
      .select()
      .from(gmEncounter)
      .where(and(eq(gmEncounter.id, encounterId), eq(gmEncounter.campaignId, campaignId)))
      .for("update");
    if (!existing) throw new GmCampaignError("Encontro não encontrado.", 404);
    if (
      options?.requireExpectedDraftRevision &&
      options.expectedDraftRevision === undefined
    ) {
      throw new GmCampaignError(
        "expectedDraftRevision é obrigatório para revisar este encontro.",
        400,
      );
    }
    if (
      options?.expectedDraftRevision !== undefined &&
      existing.draftRevision !== options.expectedDraftRevision
    ) {
      throw new GmCampaignError(
        "Este encontro foi modificado em outra aba. Recarregue antes de salvar.",
        409,
        existing.draftRevision,
      );
    }
    const nextDraftRevision = existing.draftRevision + 1;
    await tx
      .update(gmEncounter)
      .set({
        title: draft.title,
        draft,
        draftRevision: nextDraftRevision,
        updatedAt: now,
      })
      .where(eq(gmEncounter.id, encounterId));
    return {
      id: encounterId,
      title: draft.title,
      draft,
      draftRevision: nextDraftRevision,
      latestRevisionId: existing.latestRevisionId,
      latestRevisionNumber: existing.latestRevisionNumber,
    };
  }

  const id = randomUUID();
  await tx.insert(gmEncounter).values({
    id,
    campaignId,
    title: draft.title,
    draft,
    draftRevision: 1,
    latestRevisionId: null,
    latestRevisionNumber: 0,
    createdAt: now,
    updatedAt: now,
  });
  return {
    id,
    title: draft.title,
    draft,
    draftRevision: 1,
    latestRevisionId: null,
    latestRevisionNumber: 0,
  };
}

export async function saveGmEncounterDraft(
  userId: string,
  campaignId: string,
  draft: GmEncounterDraft,
  encounterId?: string,
) {
  return db.transaction((tx) =>
    saveGmEncounterDraftTx(tx, userId, campaignId, draft, encounterId),
  );
}

export async function publishGmEncounter(
  userId: string,
  campaignId: string,
  encounterId: string,
  draftOverride?: GmEncounterDraft,
) {
  return db.transaction(async (tx) => {
    await requireGm(tx, campaignId, userId);
    const [enc] = await tx
      .select()
      .from(gmEncounter)
      .where(and(eq(gmEncounter.id, encounterId), eq(gmEncounter.campaignId, campaignId)))
      .for("update");
    if (!enc) throw new GmCampaignError("Encontro não encontrado.", 404);
    const creatures = await loadCreaturesMap(tx, campaignId);
    const effectiveDraft = draftOverride ?? enc.draft;
    const ref = normalizeMapRef(
      { mapRef: effectiveDraft.mapRef, mapPresetId: effectiveDraft.mapPresetId },
      DEFAULT_BLANK_GRID_MAP_REF,
    );
    const customResolver = await buildCustomResolverTx(tx, campaignId, ref);
    const nextNumber = enc.latestRevisionNumber + 1;
    const now = new Date();
    let revisionData;
    try {
      revisionData = buildPublishedRevision({
        encounterId: enc.id,
        revisionNumber: nextNumber,
        draft: effectiveDraft,
        creatures,
        publishedAt: now.toISOString(),
        customResolver,
      });
    } catch (err) {
      throw new GmCampaignError(
        err instanceof Error ? err.message : "Encontro inválido para publicação.",
        400,
      );
    }

    const revisionId = randomUUID();
    await tx.insert(gmEncounterRevision).values({
      id: revisionId,
      campaignId,
      encounterId: enc.id,
      revisionNumber: nextNumber,
      data: revisionData,
      publishedAt: now,
    });
    await tx
      .update(gmEncounter)
      .set({
        title: revisionData.draft.title,
        draft: revisionData.draft,
        draftRevision: enc.draftRevision + 1,
        latestRevisionId: revisionId,
        latestRevisionNumber: nextNumber,
        updatedAt: now,
      })
      .where(eq(gmEncounter.id, enc.id));

    return {
      encounterId: enc.id,
      revisionId,
      revisionNumber: nextNumber,
      data: revisionData,
    };
  });
}

function buildDryRunResponse(input: {
  encounterId: string;
  revisionNumber: number;
  draft: GmEncounterDraft;
  creatures: Record<string, GmCreatureSpec>;
  heroes: GmHeroMemberView[];
  userId: string;
  settings: GmCampaignSettings;
  customResolver?: CustomMapResolver;
  simulatedPartyLevel?: number;
  simulatedPartySize?: number;
  artifactPowersByHeroId?: ReadonlyMap<string, CombatantArtifactPowerSnapshot[]>;
  companions?: readonly AnimalCompanionRecord[];
}) {
  const ref = normalizeMapRef(
    { mapRef: input.draft.mapRef, mapPresetId: input.draft.mapPresetId },
    DEFAULT_BLANK_GRID_MAP_REF,
  );
  let resolved;
  try {
    resolved = resolveMapRef(ref, {
      customResolver: input.customResolver,
      requireTactical: true,
    });
  } catch (err) {
    throw new GmCampaignError(
      err instanceof Error ? err.message : "Mapa inválido para ensaio.",
      400,
    );
  }

  // Se ainda não há jogadores na campanha, gera heróis sintéticos (nível 3 padrão ou informado no dry-run)
  const syntheticClassLabels: Record<
    "fighter" | "cleric" | "rogue" | "wizard" | "ranger" | "paladin",
    string
  > = {
    fighter: "Guerreiro",
    cleric: "Clérigo",
    rogue: "Ladino",
    wizard: "Mago",
    ranger: "Ranger",
    paladin: "Paladino",
  };
  const simLevel = Math.max(1, Math.min(20, Math.floor(input.simulatedPartyLevel ?? 3)));
  const simSize = Math.max(1, Math.min(6, Math.floor(input.simulatedPartySize ?? 4)));
  const simClasses = ["fighter", "cleric", "rogue", "wizard", "ranger", "paladin"] as const;
  const usedSyntheticNames = new Set<string>();
  const fallbackHeroes: GmHeroMemberView[] =
    input.heroes.length > 0
      ? input.heroes
      : simClasses.slice(0, simSize).map((cls, idx) => {
          const b = generateCharacter({ classId: cls, level: simLevel, seed: 500 + idx });
          const uniqueName = usedSyntheticNames.has(b.name)
            ? `${b.name} (${syntheticClassLabels[cls]})`
            : b.name;
          usedSyntheticNames.add(uniqueName);
          const buildWithUniqueName = uniqueName === b.name ? b : { ...b, name: uniqueName };
          return {
            heroId: `sim-hero-${idx + 1}`,
            userId: input.userId,
            alias: "Simulação",
            build: buildWithUniqueName,
            vitals: initialHeroVitals(buildWithUniqueName, new Date().toISOString()),
          };
        });

  let revData;
  try {
    revData = buildPublishedRevision({
      encounterId: input.encounterId,
      revisionNumber: input.revisionNumber,
      draft: input.draft,
      creatures: input.creatures,
      publishedAt: new Date().toISOString(),
      customResolver: input.customResolver,
    });
  } catch (err) {
    throw new GmCampaignError(
      err instanceof Error ? err.message : "Encontro inválido para ensaio.",
      400,
    );
  }

  const run = startEncounterFromRevision({
    revisionId: `dry-run-${input.encounterId}`,
    revision: revData,
    heroes: fallbackHeroes,
    ...(input.heroes.length > 0 && input.companions ? { companions: input.companions } : {}),
    seed: randomInt(1, 2147483647),
    settings: input.settings,
    ...(input.artifactPowersByHeroId
      ? { artifactPowersByHeroId: input.artifactPowersByHeroId }
      : {}),
  });
  // Snapshots de ensaio nunca vinculam posse real de ficha nem concedem controle sobre o PC oficial.
  for (const c of run.combat.combatants) {
    if (c.team === "party") {
      delete c.ownerId;
    }
  }
  const partyBuilds: CharacterBuild[] = fallbackHeroes.map((h) => ({
    ...structuredClone(h.build),
    id: h.heroId,
    ownerId: undefined,
  }));
  const difficulty = evaluateEncounterDifficulty(
    revData.draft,
    partyBuilds,
    input.creatures,
    resolved.map,
  );
  return {
    isSimulation: true as const,
    simulatedParty: input.heroes.length === 0,
    settings: structuredClone(input.settings),
    partyBuilds,
    difficulty,
    run,
    creatures: input.creatures,
    mapDimensions: { width: resolved.map.width, height: resolved.map.height },
  };
}

export async function buildGmEncounterDryRunTx(
  tx: Tx,
  userId: string,
  campaignId: string,
  input: {
    encounterId?: string;
    draft?: GmEncounterDraft;
    simulatedPartyLevel?: number;
    simulatedPartySize?: number;
  },
) {
  await requireGm(tx, campaignId, userId);
  const [camp] = await tx
    .select({ settings: gmCampaign.settings })
    .from(gmCampaign)
    .where(eq(gmCampaign.id, campaignId));
  if (!camp) throw new GmCampaignError("Campanha indisponível.", 404);
  let effectiveDraft = input.draft;
  let encounterId = input.encounterId ?? "preview";
  let revisionNumber = 0;

  if (input.encounterId) {
    const [enc] = await tx
      .select()
      .from(gmEncounter)
      .where(and(eq(gmEncounter.id, input.encounterId), eq(gmEncounter.campaignId, campaignId)));
    if (!enc) throw new GmCampaignError("Encontro não encontrado.", 404);
    effectiveDraft = effectiveDraft ?? enc.draft;
    encounterId = enc.id;
    revisionNumber = enc.latestRevisionNumber;
  }

  if (!effectiveDraft) {
    throw new GmCampaignError("Informe encounterId ou draft para simular o encontro.", 400);
  }

  const creatures = await loadCreaturesMap(tx, campaignId);
  const heroes = await loadHeroesWithMembers(tx, campaignId);
  const companions = await loadCampaignHeroCompanionsInTx(tx, campaignId, heroes);
  const artifactPowersByHeroId = await loadCampaignHeroArtifactPowersInTx(
    tx,
    campaignId,
    heroes.map((h) => h.heroId),
  );
  const ref = normalizeMapRef(
    { mapRef: effectiveDraft.mapRef, mapPresetId: effectiveDraft.mapPresetId },
    DEFAULT_BLANK_GRID_MAP_REF,
  );
  const customResolver = await buildCustomResolverTx(tx, campaignId, ref);
  return buildDryRunResponse({
    encounterId,
    revisionNumber,
    draft: effectiveDraft,
    creatures,
    heroes,
    companions,
    userId,
    settings: camp.settings ?? DEFAULT_GM_CAMPAIGN_SETTINGS,
    customResolver,
    artifactPowersByHeroId,
    simulatedPartyLevel: input.simulatedPartyLevel,
    simulatedPartySize: input.simulatedPartySize,
  });
}

export async function buildGmEncounterDryRun(
  userId: string,
  campaignId: string,
  encounterId: string,
  draftOverride?: GmEncounterDraft,
) {
  return db.transaction(
    async (tx) => {
      await requireGm(tx, campaignId, userId);
      const [camp] = await tx
        .select({ settings: gmCampaign.settings })
        .from(gmCampaign)
        .where(eq(gmCampaign.id, campaignId));
      if (!camp) throw new GmCampaignError("Campanha indisponível.", 404);
      const [enc] = await tx
        .select()
        .from(gmEncounter)
        .where(and(eq(gmEncounter.id, encounterId), eq(gmEncounter.campaignId, campaignId)));
      if (!enc) throw new GmCampaignError("Encontro não encontrado.", 404);
      const creatures = await loadCreaturesMap(tx, campaignId);
      const heroes = await loadHeroesWithMembers(tx, campaignId);
      const companions = await loadCampaignHeroCompanionsInTx(tx, campaignId, heroes);
      const artifactPowersByHeroId = await loadCampaignHeroArtifactPowersInTx(
        tx,
        campaignId,
        heroes.map((h) => h.heroId),
      );
      const effectiveDraft = draftOverride ?? enc.draft;
      const ref = normalizeMapRef(
        { mapRef: effectiveDraft.mapRef, mapPresetId: effectiveDraft.mapPresetId },
        DEFAULT_BLANK_GRID_MAP_REF,
      );
      const customResolver = await buildCustomResolverTx(tx, campaignId, ref);
      return buildDryRunResponse({
        encounterId: enc.id,
        revisionNumber: enc.latestRevisionNumber + 1,
        draft: effectiveDraft,
        creatures,
        heroes,
        companions,
        userId,
        settings: camp.settings,
        customResolver,
        artifactPowersByHeroId,
      });
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

export async function buildGmEncounterDryRunFromDraft(
  userId: string,
  campaignId: string,
  draft: GmEncounterDraft,
) {
  return db.transaction(
    async (tx) => {
      await requireGm(tx, campaignId, userId);
      const [camp] = await tx
        .select({ settings: gmCampaign.settings })
        .from(gmCampaign)
        .where(eq(gmCampaign.id, campaignId));
      if (!camp) throw new GmCampaignError("Campanha indisponível.", 404);
      const creatures = await loadCreaturesMap(tx, campaignId);
      const heroes = await loadHeroesWithMembers(tx, campaignId);
      const companions = await loadCampaignHeroCompanionsInTx(tx, campaignId, heroes);
      const artifactPowersByHeroId = await loadCampaignHeroArtifactPowersInTx(
        tx,
        campaignId,
        heroes.map((h) => h.heroId),
      );
      const ref = normalizeMapRef(
        { mapRef: draft.mapRef, mapPresetId: draft.mapPresetId },
        DEFAULT_BLANK_GRID_MAP_REF,
      );
      const customResolver = await buildCustomResolverTx(tx, campaignId, ref);
      return buildDryRunResponse({
        encounterId: "unsaved-draft",
        revisionNumber: 1,
        draft,
        creatures,
        heroes,
        companions,
        userId,
        settings: camp.settings,
        customResolver,
        artifactPowersByHeroId,
      });
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

// =========================================================================
// Sessões, Snapshots Projetados e Comandos Transacionais
// =========================================================================

export async function openGmSession(
  userId: string,
  campaignId: string,
  input: {
    title?: string;
    mapRef?: GmMapRef;
    mapPresetId?: string;
    sessionPlanId?: string;
    initialParticipation?: InitialSessionParticipationEntry[];
  },
) {
  return db.transaction(async (tx) => {
    await lockGmCampaignEconomyTx(tx, campaignId);
    await requireGm(tx, campaignId, userId);
    const [camp] = await tx
      .select()
      .from(gmCampaign)
      .where(eq(gmCampaign.id, campaignId));
    if (!camp || camp.status === "archived") {
      throw new GmCampaignError("Campanha arquivada ou indisponível.", 404);
    }
    const heroes = await loadHeroesWithMembers(tx, campaignId);
    const activeMembers = await tx
      .select({
        userId: gmMember.userId,
        alias: gmMember.alias,
        absencePreference: gmMember.absencePreference,
      })
      .from(gmMember)
      .where(and(eq(gmMember.campaignId, campaignId), eq(gmMember.status, "active")));
    const memberPrefsByUserId = new Map(
      activeMembers.map((m) => [
        m.userId,
        {
          alias: m.alias,
          absencePreference: normalizeMemberAbsencePreference(m.absencePreference),
        },
      ]),
    );
    const initialExcludedIds = new Set(
      (input.initialParticipation ?? [])
        .filter((p) => p.mode === "absent_excluded")
        .map((p) => p.heroId),
    );
    const effectiveOpeningHeroes = heroes.filter((h) => !initialExcludedIds.has(h.heroId));

    let planRow: typeof gmSessionPlan.$inferSelect | undefined;
    if (input.sessionPlanId) {
      const [foundPlan] = await tx
        .select()
        .from(gmSessionPlan)
        .where(
          and(
            eq(gmSessionPlan.id, input.sessionPlanId),
            eq(gmSessionPlan.campaignId, campaignId),
            isNull(gmSessionPlan.archivedAt),
          ),
        )
        .for("update");
      if (!foundPlan) {
        throw new GmCampaignError("Plano de sessão não encontrado nesta campanha.", 404);
      }
      if (foundPlan.linkedSessionId) {
        return { sessionId: foundPlan.linkedSessionId };
      }
      planRow = foundPlan;
    }

    let scene: GmSessionSceneState;
    try {
      let firstSceneRow: typeof gmScene.$inferSelect | undefined;
      if (planRow && planRow.data.sceneIds.length > 0) {
        const [foundScene] = await tx
          .select()
          .from(gmScene)
          .where(
            and(
              eq(gmScene.id, planRow.data.sceneIds[0]!),
              eq(gmScene.campaignId, campaignId),
              isNull(gmScene.archivedAt),
            ),
          );
        firstSceneRow = foundScene;
      }

      if (firstSceneRow) {
        scene = await buildSceneFromCampaignSceneTx(
          tx,
          campaignId,
          firstSceneRow,
          effectiveOpeningHeroes,
          camp.settings,
          {
            planId: planRow!.id,
            plannedSceneOrder: planRow!.data.sceneIds,
          },
        );
      } else {
        const mapRef = normalizeMapRef(
          { mapRef: input.mapRef, mapPresetId: input.mapPresetId },
          DEFAULT_THEATER_MAP_REF,
        );
        const customResolver = await buildCustomResolverTx(tx, campaignId, mapRef);
        scene = buildSessionSceneState(mapRef, effectiveOpeningHeroes, randomInt(1, 2147483647), {
          customResolver,
          settings: camp.settings,
        });
        if (planRow) {
          scene.planId = planRow.id;
          scene.plannedSceneOrder = [...planRow.data.sceneIds];
          if (planRow.data.startingPoint) {
            scene.publicDescription = planRow.data.startingPoint;
          }
        }
      }
    } catch (err) {
      throw new GmCampaignError(
        err instanceof MapResolutionError || err instanceof Error
          ? err.message
          : "Referência de mapa inválida.",
        400,
      );
    }

    const id = randomUUID();
    const now = new Date();
    const title = input.title?.trim() || planRow?.title || `Sessão · ${camp.title}`;

    await tx.insert(gmSession).values({
      id,
      campaignId,
      openedBy: userId,
      title,
      phase: "scene",
      revision: 1,
      scene,
      activeRunId: null,
      openedAt: now,
      updatedAt: now,
    });

    if (planRow) {
      await tx
        .update(gmSessionPlan)
        .set({
          status: "live",
          linkedSessionId: id,
          revision: planRow.revision + 1,
          updatedAt: now,
        })
        .where(eq(gmSessionPlan.id, planRow.id));
    }

    await appendEvent(tx, {
      campaignId,
      sessionId: id,
      visibility: "public",
      kind: "system",
      actorUserId: userId,
      summary: `Sessão "${title}" aberta em ${scene.sceneState.title}.`,
    });

    await initializeSessionParticipationTx(tx, {
      campaignId,
      sessionId: id,
      gmUserId: userId,
      heroes,
      initialParticipation: input.initialParticipation,
      campaignPolicy: normalizeCampaignAbsencePolicy(camp.settings?.absenceControlPolicy),
      memberPrefsByUserId,
      now,
    });

    if (planRow?.data.playerRecap?.trim()) {
      await appendEvent(tx, {
        campaignId,
        sessionId: id,
        visibility: "public",
        kind: "scene",
        actorUserId: userId,
        summary: `Recap: ${planRow.data.playerRecap.trim()}`,
      });
    }

    return { sessionId: id };
  });
}

export async function expireGmSessionPendingRollsIfDue(
  userId: string,
  campaignId: string,
  sessionId: string,
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const storagePilot=isSpellStoragePilotEnvironmentEnabled(campaignId);
    if(storagePilot)await lockGmCampaignEconomyTx(tx,campaignId);
    const member = await requireActiveMember(tx, campaignId, userId);
    void member;
    const [sess] = await tx
      .select()
      .from(gmSession)
      .where(and(eq(gmSession.id, sessionId), eq(gmSession.campaignId, campaignId)))
      .for("update");
    if (!sess || sess.phase === "paused" || sess.phase === "closed") return false;
    const [camp] = await tx
      .select({ settings: gmCampaign.settings })
      .from(gmCampaign)
      .where(eq(gmCampaign.id, campaignId));
    const campSettings = camp?.settings;
    const now = new Date();
    const nowMs = now.getTime();
    const nowIso = now.toISOString();
    let changed = false;

    // 1. Expirar rolagens pendentes de combate (iniciativa, d% morrendo, saves, opostos)
    if (sess.phase === "combat" && sess.activeRunId) {
      const [runRow] = await tx
        .select()
        .from(gmEncounterRun)
        .where(
          and(
            eq(gmEncounterRun.id, sess.activeRunId),
            eq(gmEncounterRun.sessionId, sess.id),
          ),
        )
        .for("update");
      if (runRow) {
        // Narrated pilot never auto-resolves an unverified timer.
        if(isSnaMesaWritePolicyLocked(runRow.data))return false;
        const dueIds = findExpiredPendingRollIds(runRow.data.combat.interactiveRolls, nowMs);
        const itemRoll=runRow.data.combat.interactiveRolls?.pending.find(r=>r.continuation.kind==="private-spell-storage-sr");
        // Emergency flag OFF prevents new commands, not settlement of an
        // already authenticated hold. Only existing authoritative private
        // run markers can enter this drain path; ordinary runs never query
        // the experimental tables before DDL is applied. We already hold
        // run/session rows in this case: try-lock instead of inverting tiers.
        const drainExisting=!!itemRoll||runRow.data.combat.privateSpellStorageDrainMarker===true;
        if(!storagePilot&&drainExisting){
          const locked=await tx.execute<{locked:boolean}>(sql`select pg_try_advisory_xact_lock(hashtext('dvinte:econ:target:v1'),hashtext(${"gm_campaign:"+campaignId})) as locked`);
          if(locked.rows[0]?.locked!==true)return false;
        }
        const canSettleStorage=storagePilot||drainExisting;
        if(itemRoll&&(!canSettleStorage||!dueIds.includes(itemRoll.id)))return false;
        if(canSettleStorage&&!itemRoll){
          const heldRows=await tx.select().from(gmWeaponSpellStorage).where(and(eq(gmWeaponSpellStorage.campaignId,campaignId),
            sql`${gmWeaponSpellStorage.state}->'pending'->>'runId'=${runRow.id}`));
          if(heldRows.length){
            const stored=heldRows[0]!,pending=stored.state.pending;
            if(heldRows.length!==1||!pending||pending.deadlineAtMs===undefined||nowMs<pending.deadlineAtMs)return false;
            const [hero]=await tx.select().from(gmHero).where(and(eq(gmHero.id,stored.heroId),eq(gmHero.campaignId,campaignId),eq(gmHero.ownerId,stored.ownerId),eq(gmHero.status,"active"),isNull(gmHero.archivedAt))).for("update");
            const [locked]=await tx.select().from(gmWeaponSpellStorage).where(eq(gmWeaponSpellStorage.id,stored.id)).for("update");
            if(!hero?.build.inventoryInstances||!locked||locked.revision!==stored.revision||!SpellStoragePreviewSchema.safeParse(locked.state).success||
              locked.revision!==locked.state.revision||!isR4PublicScene(runRow.data))return false;
            const result=decideVerifiedSpellStorageStrike(runRow.data.combat,{scopeId:campaignId,actorId:hero.id,authenticatedUserId:hero.ownerId,gmPilotEnabled:true,isolatedMesaPreview:true},locked.state,hero.build.inventoryInstances,
              {runId:runRow.id,hitId:pending.hitId,opId:"offer-timeout:"+pending.hitId,approve:false,nowMs});
            const rows=await tx.update(gmWeaponSpellStorage).set({revision:result.ledger.revision,state:result.ledger,updatedAt:now})
              .where(and(eq(gmWeaponSpellStorage.id,stored.id),eq(gmWeaponSpellStorage.revision,stored.revision))).returning({id:gmWeaponSpellStorage.id});
            if(rows.length!==1)throw new GmCampaignError("Oferta da arma armazenadora desatualizada.",409,sess.revision);
            const drainedRun={...runRow.data,combat:result.combat};
            await tx.update(gmEncounterRun).set({data:drainedRun,updatedAt:now}).where(eq(gmEncounterRun.id,runRow.id));
            await appendEvent(tx,{campaignId,sessionId,visibility:"actor-private",kind:"combat",actorUserId:stored.ownerId,summary:"Oferta de arma armazenadora expirou; a carga foi preservada."});
            changed=true;
          }
        }
        if (dueIds.length > 0) {
          const run = structuredClone(runRow.data);
          const prevLogLen = run.combat.log.length;
          let storageSettlement:{id:string;revision:number;ledger:import("@/lib/rules/equipment-property-runtime/spell-storing-contract").SpellStoragePreview;combat:import("@/lib/rules/types").CombatState}|undefined;
          if(itemRoll&&itemRoll.continuation.kind==="private-spell-storage-sr"){
            const hit=itemRoll.continuation,actorId=hit.casterId;
            const [hero]=await tx.select().from(gmHero).where(and(eq(gmHero.id,actorId),eq(gmHero.campaignId,campaignId),eq(gmHero.status,"active"),isNull(gmHero.archivedAt))).for("update");
            const [stored]=await tx.select().from(gmWeaponSpellStorage).where(and(eq(gmWeaponSpellStorage.campaignId,campaignId),eq(gmWeaponSpellStorage.instanceId,hit.instanceId),eq(gmWeaponSpellStorage.heroId,actorId))).for("update");
            if(!hero||!stored||hero.ownerId!==stored.ownerId||!hero.build.inventoryInstances||!SpellStoragePreviewSchema.safeParse(stored.state).success||
              stored.revision!==stored.state.revision||stored.state.pending?.runId!==runRow.id||!isR4PublicScene(run))return false;
            const result=resolveVerifiedSpellStorageSr(run.combat,{scopeId:campaignId,actorId,authenticatedUserId:hero.ownerId,gmPilotEnabled:true,isolatedMesaPreview:true},
              stored.state,hero.build.inventoryInstances,{runId:runRow.id,hitId:hit.hitId,rollId:itemRoll.id,opId:"timeout:"+itemRoll.id,nowMs,timeout:true});
            storageSettlement={id:stored.id,revision:stored.revision,ledger:result.ledger,combat:result.combat};
            await tx.execute(sql`select set_config('dvinte.spell_storage_hold_key',${hit.hitId},true)`);
          }
          const exp = storageSettlement?{changed:true,combat:storageSettlement.combat,resolvedIds:[itemRoll!.id]}:expirePendingRolls(run.combat, nowMs, {
            ...(run.combat.interactiveRolls?.pendingR4Cast&&isR4PublicScene(run)?{r4HostContext:{sessionId,runId:runRow.id,currentRevision:sess.revision,nextRevision:sess.revision+1}}:{}),
            aooMode: "prompt",
            shouldPromptAoo: (reactor) =>
              (reactor.team === "party" && Boolean(reactor.ownerId)) ||
              run.unitControl[reactor.id] === "manual",
            revealHpInLog: (target) =>
              target.team === "party" || Boolean(campSettings?.showEnemyHpToPlayers),
            enforceAdjudicatedInvisibility: Boolean(
              run.vision?.enabled &&
                run.vision.mode !== "off" &&
                (run.vision.enforceConcealment || campSettings?.enforceIlluminationConcealment),
            ),
            getConcealmentPercent: (attacker, target, current) =>
              combatConcealmentForAttack({ ...run, combat: current }, attacker, target, campSettings),
          });
          if (exp.changed) {
            run.combat = exp.combat;
            const syncedRun = syncRunVisionMemory(run);
            await tx
              .update(gmEncounterRun)
              .set({ data: syncedRun, updatedAt: now })
              .where(eq(gmEncounterRun.id, runRow.id));
            await syncCombatHeroVitals(tx, campaignId, syncedRun, nowIso);
            if(storageSettlement){
              const rows=await tx.update(gmWeaponSpellStorage).set({revision:storageSettlement.ledger.revision,state:storageSettlement.ledger,updatedAt:now})
                .where(and(eq(gmWeaponSpellStorage.id,storageSettlement.id),eq(gmWeaponSpellStorage.revision,storageSettlement.revision))).returning({id:gmWeaponSpellStorage.id});
              if(rows.length!==1)throw new GmCampaignError("RM de arma armazenadora desatualizada.",409,sess.revision);
            }
            const newEvents = syncedRun.combat.log.slice(prevLogLen);
            for (const ev of newEvents) {
              await appendEvent(tx, {
                campaignId,
                sessionId,
                visibility: "public",
                kind: "combat",
                summary: ev.message,
                payload: buildCombatRollEventPayload(ev, syncedRun.combat, {
                  resolutionSource: "timeout",
                }),
              });
            }
            await appendEvent(tx, {
              campaignId,
              sessionId,
              visibility: "gm-secret",
              kind: "system",
              summary: `[Timeout · 10s] ${exp.resolvedIds.length} rolagem(ns) expirada(s) e resolvida(s) automaticamente.`,
              payload: { resolvedRollIds: exp.resolvedIds, resolutionSource: "timeout" },
            });
            changed = true;
          }
        }
      }
    }

    // 2. Expirar pedidos de teste de cena/armadilha temporizados (`pendingCheckRequests`)
    const nextScene = structuredClone(sess.scene);
    const pendingReqs = nextScene.pendingCheckRequests ?? [];
    const dueCheckReqs = pendingReqs.filter(
      (req) => typeof req.deadlineAtMs === "number" && nowMs >= req.deadlineAtMs,
    );
    if (dueCheckReqs.length > 0) {
      const allHeroes = await loadHeroesWithMembers(tx, campaignId);
      const partMap = await loadSessionParticipationMapTx(tx, { campaignId, sessionId });
      const { effectiveHeroes } = filterEffectiveSessionHeroes(allHeroes, partMap);
      const [activeRunRow] = sess.activeRunId
        ? await tx
            .select()
            .from(gmEncounterRun)
            .where(eq(gmEncounterRun.id, sess.activeRunId))
            .for("update")
        : [];
      for (const req of dueCheckReqs) {
        const expectedIds =
          req.targetHeroIds === "all"
            ? effectiveHeroes.map((h) => h.heroId)
            : req.targetHeroIds;
        const missingIds = expectedIds.filter((hid) => !req.fulfilledHeroIds.includes(hid));
        for (const hid of missingIds) {
          const resolved = resolveAdHocCheck({
            check:
              req.mode === "save"
                ? {
                    mode: "save",
                    targetId: hid,
                    saveType: req.saveType ?? "ref",
                    dc: req.dc,
                    sourceLabel: req.label,
                    visibility: "public",
                    ...(req.failDamage ? { failDamage: req.failDamage } : {}),
                  }
                : {
                    mode: "skill",
                    targetId: hid,
                    skillId: req.skillId ?? "spot",
                    dc: req.dc,
                    sourceLabel: req.label,
                    visibility: "public",
                  },
            seed: randomInt(1, 2147483647),
            combat: activeRunRow?.data.combat ?? null,
            heroes: allHeroes,
            trapSearchVerified:req.trapSearch===true&&sess.phase==="scene"&&!activeRunRow,
          });
          if (req.mode === "save" && resolved.appliedDamage && resolved.appliedDamage > 0) {
            const hero = allHeroes.find((h) => h.heroId === hid);
            if (hero) {
              await tx
                .update(gmHero)
                .set({
                  vitals: {
                    ...hero.vitals,
                    currentHp: hero.vitals.currentHp - resolved.appliedDamage,
                    updatedAt: nowIso,
                  },
                  updatedAt: now,
                })
                .where(
                  and(
                    eq(gmHero.id, hero.heroId),
                    eq(gmHero.campaignId, campaignId),
                    eq(gmHero.status, "active"),
                    isNull(gmHero.archivedAt),
                  ),
                );
            }
          }
          req.fulfilledHeroIds.push(hid);
          const fallbackTag = formatFallbackNoticePt(DEFAULT_INTERACTIVE_ROLL_TIMEOUT_MS);
          const publicResult=req.trapSearch?publicTrapSearchCheck(resolved):resolved;
          if(req.trapSearch)await appendEvent(tx,{campaignId,sessionId,visibility:"gm-secret",kind:"check",summary:`${resolved.summary} [${fallbackTag}]`,payload:{check:resolved.outcome,requestId:req.id,resolutionSource:"timeout",fallbackNoticePt:fallbackTag}});
          await appendEvent(tx, {
            campaignId,
            sessionId,
            visibility: "public",
            kind: "check",
            summary: `${publicResult.summary} [${fallbackTag}]`,
            payload: {
              check: publicResult.outcome,
              requestId: req.id,
              resolutionSource: "timeout",
              fallbackNoticePt: fallbackTag,
            },
          });
        }
      }
      nextScene.pendingCheckRequests = pendingReqs.filter((req) => {
        const expectedIds =
          req.targetHeroIds === "all"
            ? effectiveHeroes.map((h) => h.heroId)
            : req.targetHeroIds;
        return !expectedIds.every((hid) => req.fulfilledHeroIds.includes(hid));
      });
      changed = true;
    }

    if (changed) {
      await tx
        .update(gmSession)
        .set({
          scene: nextScene,
          revision: sess.revision + 1,
          updatedAt: now,
        })
        .where(eq(gmSession.id, sess.id));
    }
    return changed;
  });
}

export async function readGmSessionSnapshot(
  userId: string,
  campaignId: string,
  sessionId: string,
  options?: { viewAsPlayer?: boolean; asHeroId?: string; includeAmbientCaptions?: boolean },
): Promise<GmSessionSnapshot | PlayerSessionSnapshot> {
  return db.transaction(
    async (tx) => {
      const member = await requireActiveMember(tx, campaignId, userId);
      const [camp] = await tx
        .select()
        .from(gmCampaign)
        .where(eq(gmCampaign.id, campaignId));
      const [sess] = await tx
        .select()
        .from(gmSession)
        .where(and(eq(gmSession.id, sessionId), eq(gmSession.campaignId, campaignId)));
      if (!camp || !sess) throw new GmCampaignError("Sessão indisponível.", 404);

      const members = await tx
        .select()
        .from(gmMember)
        .where(and(eq(gmMember.campaignId, campaignId), eq(gmMember.status, "active")));
      const heroes = await tx
        .select()
        .from(gmHero)
        .where(
          and(
            eq(gmHero.campaignId, campaignId),
            eq(gmHero.status, "active"),
            isNull(gmHero.archivedAt),
          ),
        );
      const heroByUser = new Map(heroes.map((h) => [h.ownerId, h]));

      let runData: GmEncounterRunData | null = null;
      if (sess.activeRunId) {
        const [runRow] = await tx
          .select()
          .from(gmEncounterRun)
          .where(
            and(
              eq(gmEncounterRun.id, sess.activeRunId),
              eq(gmEncounterRun.sessionId, sess.id),
            ),
          );
        if (runRow) runData = runRow.data;
      }

      const rawEvents = await tx
        .select()
        .from(gmEvent)
        .where(eq(gmEvent.sessionId, sess.id))
        .orderBy(gmEvent.seq)
        .limit(200);

      const events: GmEventEntry[] = rawEvents.map((e) => ({
        id: e.id,
        seq: e.seq,
        visibility: e.visibility,
        ...(e.audienceUserIds ? { audienceUserIds: e.audienceUserIds } : {}),
        kind: e.kind,
        ...(e.actorUserId ? { actorUserId: e.actorUserId } : {}),
        summary: e.summary,
        ...(e.payload ? { payload: e.payload } : {}),
        createdAt: e.createdAt.toISOString(),
      }));

      const participationMap = await loadSessionParticipationMapTx(tx, {
        campaignId: camp.id,
        sessionId: sess.id,
      });
      const sessionParticipationList = Array.from(participationMap.values());
      const activeCombatantIds = new Set(
        (runData?.combat.combatants ?? []).map((c) => c.id),
      );
      const memberAliasByUserId = new Map(members.map((m) => [m.userId, m.alias]));
      const lateArrivalNotices: GmLateArrivalNotice[] =
        member.role === "gm"
          ? heroes.flatMap((h) => {
              const rec = participationMap.get(h.id);
              if (!rec || rec.lateArrivalDetectedAtMs === null) return [];
              const pending =
                rec.lateArrivalAcknowledgedAtMs === null ||
                rec.lateArrivalDetectedAtMs > rec.lateArrivalAcknowledgedAtMs;
              if (!pending) return [];
              return [
                {
                  gmHeroId: h.id,
                  heroName: h.name,
                  ownerUserId: h.ownerId,
                  ownerAlias: memberAliasByUserId.get(h.ownerId) ?? "Jogador",
                  mode: rec.mode,
                  inActiveCombat: activeCombatantIds.has(h.id),
                  detectedAt: new Date(rec.lateArrivalDetectedAtMs).toISOString(),
                },
              ];
            })
          : [];

      const activeHeroEntries = heroes.filter((h) => memberAliasByUserId.has(h.ownerId));
      const fullRosterBuilds = activeHeroEntries.map((h) => ({
        ...h.build,
        id: h.id,
        ownerId: h.ownerId,
      }));
      const excludedHeroEntries = activeHeroEntries.filter(
        (h) => participationMap.get(h.id)?.mode === "absent_excluded",
      );
      const coveredHeroEntries = activeHeroEntries.filter(
        (h) => participationMap.get(h.id)?.mode === "absent_covered",
      );
      const effectivePartyBuilds = activeHeroEntries
        .filter((h) => participationMap.get(h.id)?.mode !== "absent_excluded")
        .map((h) => ({ ...h.build, id: h.id, ownerId: h.ownerId }));
      const excludedHeroIds = excludedHeroEntries.map((h) => h.id);
      const excludedHeroNames = excludedHeroEntries.map((h) => h.name);
      const coveredHeroIds = coveredHeroEntries.map((h) => h.id);
      const coveredHeroNames = coveredHeroEntries.map((h) => h.name);

      let publishedEncounters: GmSessionSnapshot["publishedEncounters"] = [];
      let customMaps: GmSessionSnapshot["customMaps"];
      let campaignScenes: GmSessionSnapshot["campaignScenes"];
      let campaignCreatures: GmSessionSnapshot["campaignCreatures"];
      let campaignChapters: GmSessionSnapshot["campaignChapters"];
      let campaignHandouts: GmSessionHandoutOption[] | undefined;
      let planSnapshot: GmSessionSnapshot["planSnapshot"];

      if (member.role === "gm") {
        const [encRows, mapRows, sceneRows, creatureRows, chapterRows, assetRows, npcRows] =
          await Promise.all([
            tx
              .select()
              .from(gmEncounter)
              .where(eq(gmEncounter.campaignId, campaignId))
              .orderBy(desc(gmEncounter.updatedAt)),
            tx
              .select({
                id: gmMap.id,
                title: gmMap.title,
                draft: gmMap.draft,
                latestRevisionId: gmMap.latestRevisionId,
                latestRevisionNumber: gmMap.latestRevisionNumber,
              })
              .from(gmMap)
              .where(and(eq(gmMap.campaignId, campaignId), isNull(gmMap.archivedAt)))
              .orderBy(desc(gmMap.updatedAt)),
            tx
              .select({
                id: gmScene.id,
                title: gmScene.title,
                kind: gmScene.kind,
                status: gmScene.status,
                chapterId: gmScene.chapterId,
              })
              .from(gmScene)
              .where(and(eq(gmScene.campaignId, campaignId), isNull(gmScene.archivedAt)))
              .orderBy(asc(gmScene.sortOrder), desc(gmScene.updatedAt)),
            tx
              .select({
                id: gmCreature.id,
                name: gmCreature.name,
                kind: gmCreature.kind,
                teamDefault: gmCreature.teamDefault,
              })
              .from(gmCreature)
              .where(eq(gmCreature.campaignId, campaignId))
              .orderBy(desc(gmCreature.updatedAt)),
            tx
              .select({
                id: gmChapter.id,
                chapterNumber: gmChapter.chapterNumber,
                title: gmChapter.title,
                status: gmChapter.status,
              })
              .from(gmChapter)
              .where(and(eq(gmChapter.campaignId, campaignId), isNull(gmChapter.archivedAt)))
              .orderBy(asc(gmChapter.sortOrder), asc(gmChapter.chapterNumber)),
            tx
              .select({
                id: gmAsset.id,
                kind: gmAsset.kind,
                filename: gmAsset.filename,
                mimeType: gmAsset.mimeType,
              })
              .from(gmAsset)
              .where(and(eq(gmAsset.campaignId, campaignId), isNull(gmAsset.archivedAt)))
              .orderBy(desc(gmAsset.updatedAt))
              .limit(40),
            tx
              .select({
                id: gmNpc.id,
                name: gmNpc.name,
                titleRole: gmNpc.titleRole,
                portraitAssetId: gmNpc.portraitAssetId,
                publicDescription: gmNpc.publicDescription,
              })
              .from(gmNpc)
              .where(and(eq(gmNpc.campaignId, campaignId), isNull(gmNpc.archivedAt)))
              .orderBy(desc(gmNpc.updatedAt))
              .limit(40),
          ]);

        const publishedRows = encRows.filter(
          (e) => e.latestRevisionId !== null && e.latestRevisionNumber > 0,
        );
        const latestRevIds = publishedRows.map((e) => e.latestRevisionId!);
        const revRows =
          latestRevIds.length > 0
            ? await tx
                .select({
                  id: gmEncounterRevision.id,
                  data: gmEncounterRevision.data,
                })
                .from(gmEncounterRevision)
                .where(
                  and(
                    eq(gmEncounterRevision.campaignId, campaignId),
                    inArray(gmEncounterRevision.id, latestRevIds),
                  ),
                )
            : [];
        const revById = new Map(revRows.map((r) => [r.id, r.data]));

        publishedEncounters = publishedRows.map((e) => {
          const revData = revById.get(e.latestRevisionId!);
          const effectiveDifficulty = revData
            ? evaluateEncounterDifficulty(
                revData.draft,
                effectivePartyBuilds,
                revData.creatureSnapshots,
                revData.map,
              )
            : undefined;
          const fullRosterDifficulty = revData
            ? evaluateEncounterDifficulty(
                revData.draft,
                fullRosterBuilds,
                revData.creatureSnapshots,
                revData.map,
              )
            : undefined;
          return {
            encounterId: e.id,
            revisionId: e.latestRevisionId!,
            revisionNumber: e.latestRevisionNumber,
            title: e.title,
            mapPresetId: e.draft.mapPresetId,
            mapRef: normalizeMapRef(
              { mapRef: e.draft.mapRef, mapPresetId: e.draft.mapPresetId },
              DEFAULT_BLANK_GRID_MAP_REF,
            ),
            unitCount: e.draft.units.length,
            ...(effectiveDifficulty ? { effectiveDifficulty } : {}),
            ...(fullRosterDifficulty ? { fullRosterDifficulty } : {}),
            excludedHeroIds,
            excludedHeroNames,
            coveredHeroIds,
            coveredHeroNames,
          };
        });
        customMaps = mapRows.map((m) => ({
          id: m.id,
          title: m.title,
          width: m.draft.width,
          height: m.draft.height,
          latestRevisionId: m.latestRevisionId,
          latestRevisionNumber: m.latestRevisionNumber,
        }));
        campaignScenes = sceneRows;
        campaignCreatures = creatureRows;
        campaignChapters = chapterRows;
        campaignHandouts = [
          ...assetRows
            .filter((a) => a.mimeType.startsWith("image/") && a.kind !== "npc-portrait")
            .map((a) => ({
              id: `asset:${a.id}`,
              kind: "asset" as const,
              title: a.filename,
              subtitle: a.kind === "handout-image" ? "Handout da campanha" : "Imagem da campanha",
              imageUrl: `/api/mesa/${campaignId}/assets/${a.id}/file`,
              assetId: a.id,
            })),
          ...npcRows.map((n) => {
            const urls = npcPortraitUrls(campaignId, n.portraitAssetId);
            return {
              id: `npc:${n.id}`,
              kind: "npc" as const,
              title: n.name,
              subtitle: n.titleRole || "NPC da campanha",
              ...(urls ? { imageUrl: urls.portraitUrl } : {}),
              ...(n.publicDescription ? { caption: n.publicDescription } : {}),
              npcId: n.id,
            };
          }),
        ];

        if (sess.scene.planId) {
          const [pl] = await tx
            .select()
            .from(gmSessionPlan)
            .where(
              and(
                eq(gmSessionPlan.id, sess.scene.planId),
                eq(gmSessionPlan.campaignId, campaignId),
              ),
            );
          if (pl) {
            planSnapshot = {
              planId: pl.id,
              title: pl.title,
              playerRecap: pl.data.playerRecap,
              proposedRewards: structuredClone(pl.data.proposedRewards),
              sceneIds: [...pl.data.sceneIds],
            };
          }
        }
      }

      const nowMs = Date.now();
      const presenceByUser = await loadSessionPresenceMapTx(tx, {
        campaignId: camp.id,
        sessionId: sess.id,
        sessionOpenedAt: sess.openedAt,
        memberUserIds: members.map((m) => m.userId),
        nowMs,
      });
      const activePcLeases = sess.activeRunId
        ? await loadActivePcLeasesForRunTx(tx, {
            campaignId: camp.id,
            sessionId: sess.id,
            encounterRunId: sess.activeRunId,
          })
        : [];
      const recentlyReclaimedNotices =
        member.role !== "gm"
          ? await loadRecentReclaimedNoticesForOwnerTx(tx, {
              campaignId: camp.id,
              sessionId: sess.id,
              ownerUserId: userId,
              nowMs,
            })
          : [];
      const artifactsEnabled = isGmArtifactsEnabled();
      const pcTemporaryControlEnabled = isGmPcTemporaryControlEnabled();
      let ownedArtifacts: PlayerOwnedArtifactView[] | undefined;
      let artifactRevelations: PlayerArtifactRevelationView[] | undefined;
      let campaignArtifacts: GmSessionSnapshot["campaignArtifacts"] | undefined;
      let hiddenOwnArtifactInstanceIds: Set<string> | undefined;

      if (artifactsEnabled) {
        try {
          const defRows = await tx
            .select()
            .from(gmArtifactDefinition)
            .where(
              and(
                eq(gmArtifactDefinition.campaignId, campaignId),
                isNull(gmArtifactDefinition.archivedAt),
              ),
            );
          const instRows = await tx
            .select()
            .from(gmArtifactInstance)
            .where(eq(gmArtifactInstance.campaignId, campaignId));
          const revRows = await tx
            .select()
            .from(gmArtifactRevelation)
            .where(eq(gmArtifactRevelation.campaignId, campaignId));
          const defById = new Map(defRows.map((d) => [d.id, rowToArtifactDefinition(d)]));
          const effectiveIsPlayer = member.role !== "gm" || Boolean(options?.viewAsPlayer);
          const inspectedHero =
            member.role === "gm" && options?.viewAsPlayer && options.asHeroId
              ? heroes.find((h) => h.id === options.asHeroId) ?? heroes[0]
              : heroByUser.get(userId);

          if (effectiveIsPlayer) {
            const viewerUid = inspectedHero?.ownerId ?? userId;
            hiddenOwnArtifactInstanceIds = inspectedHero
              ? await loadHiddenArtifactInstanceIdsForPlayerInTx(tx, campaignId, inspectedHero.id)
              : new Set<string>();
            ownedArtifacts = [];
            if (inspectedHero) {
              for (const instRow of instRows) {
                if (instRow.holderKind !== "hero" || instRow.holderId !== inspectedHero.id) continue;
                const def = defById.get(instRow.definitionId);
                if (!def) continue;
                const projected = projectOwnedArtifactForPlayer(def, rowToArtifactInstance(instRow));
                if (projected) ownedArtifacts.push(projected);
              }
            }
            const instById = new Map(instRows.map((r) => [r.id, r]));
            artifactRevelations = revRows
              .map((r) => {
                const inst = instById.get(r.instanceId);
                const def = inst ? defById.get(inst.definitionId) : undefined;
                const isOwned = Boolean(
                  inspectedHero &&
                    inst &&
                    inst.holderKind === "hero" &&
                    inst.holderId === inspectedHero.id,
                );
                const safeName =
                  def && (def.visibility === "public" || (isOwned && inst?.identified))
                    ? def.name
                    : "Relíquia revelada";
                return projectRevelationForPlayer(
                  {
                    id: r.id,
                    campaignId: r.campaignId,
                    instanceId: r.instanceId,
                    powerId: r.powerId,
                    createdBy: r.createdBy,
                    title: r.title,
                    draftText: r.draftText,
                    draftAssetId: r.draftAssetId,
                    status: r.status,
                    publishedTitle: r.publishedTitle,
                    publishedText: r.publishedText,
                    publishedAssetId: r.publishedAssetId,
                    audienceUserIds: r.audienceUserIds ?? [],
                    revokedUserIds: r.revokedUserIds ?? [],
                    revealedAt: r.revealedAt ? r.revealedAt.toISOString() : null,
                    revealedSessionId: r.revealedSessionId,
                    revokedAt: r.revokedAt ? r.revokedAt.toISOString() : null,
                    revision: r.revision,
                    createdAt: r.createdAt.toISOString(),
                    updatedAt: r.updatedAt.toISOString(),
                  },
                  viewerUid,
                  safeName,
                );
              })
              .filter((item): item is NonNullable<typeof item> => item !== null);
          } else {
            const heroNameById = new Map(heroes.map((h) => [h.id, h.name]));
            campaignArtifacts = instRows.map((instRow) => {
              const def = defById.get(instRow.definitionId);
              const charges = def
                ? syncPowerChargesWithDefinition(instRow.powerCharges ?? {}, def.powers)
                : (instRow.powerCharges ?? {});
              const powerSummary = (def?.powers ?? [])
                .map((p) => {
                  const ch = charges[p.id];
                  const uses =
                    ch && ch.max !== null && ch.remaining !== null
                      ? `${ch.remaining}/${ch.max}`
                      : "ilimitado";
                  return `${p.name} (${uses})`;
                })
                .join(" · ");
              const holderLabel =
                instRow.holderKind === "hero" && instRow.holderId
                  ? (heroNameById.get(instRow.holderId) ?? "Herói")
                  : instRow.holderKind === "vault"
                    ? "Cofre"
                    : instRow.holderKind;
              return {
                instanceId: instRow.id,
                definitionId: instRow.definitionId,
                name: def?.name ?? "Artefato",
                holderKind: instRow.holderKind,
                holderId: instRow.holderId,
                holderLabel,
                equipState: instRow.equipState,
                identified: instRow.identified,
                powerSummary,
                revelations: revRows
                  .filter((r) => r.instanceId === instRow.id)
                  .map((r) => ({
                    id: r.id,
                    powerId: r.powerId,
                    title: r.title,
                    status: r.status,
                    audienceUserIds: r.audienceUserIds ?? [],
                    revision: r.revision,
                  })),
              };
            });
          }
        } catch (err) {
          const code =
            err && typeof err === "object"
              ? ((err as { code?: unknown; cause?: { code?: unknown } }).code ??
                (err as { cause?: { code?: unknown } }).cause?.code)
              : undefined;
          if (code !== "42P01") throw err;
        }
      }

      const diceStyles = await loadUserDiceStyles(
        members.map((m) => m.userId),
        tx,
      );

      const effectivePlayerView = member.role !== "gm" || Boolean(options?.viewAsPlayer);
      const gmAlignmentExceptions = !effectivePlayerView
        ? await listCampaignPrestigeAlignmentExceptionsInTx(tx, campaignId, camp.settings)
        : undefined;
      const ownHeroForExceptions = effectivePlayerView
        ? member.role === "gm" && options?.viewAsPlayer && options.asHeroId
          ? heroes.find((h) => h.id === options.asHeroId) ?? heroes[0]
          : heroByUser.get(userId)
        : undefined;
      const myHeroAlignmentExceptions = ownHeroForExceptions
        ? resolveVerifiedExceptionsForCampaignHero({
            settings: camp.settings,
            campaignId,
            ownerUserId: ownHeroForExceptions.ownerId,
            heroId: ownHeroForExceptions.id,
            build: ownHeroForExceptions.build,
          }).verified
        : undefined;

      let hideWardPilot:import("@/lib/game/gm-campaign/types").PlayerSessionSnapshot["hideWardPilot"];
      // Offer only actor-owned exact occurrences. Do not inspect observers, threats or hidden scene facts.
      if(member.role==="player"&&runData&&sess.phase==="combat"&&runData.combat.status==="active"&&
        (process.env.DVINTE_HIDE_FROM_UNDEAD_PILOT_CAMPAIGNS??"").split(",").map(x=>x.trim()).filter(Boolean).includes(campaignId)){
        const hero=heroByUser.get(userId);
        const actor=hero&&runData.combat.combatants.find(c=>c.id===hero.id&&c.ownerId===userId);
        if(actor&&runData.combat.initiative[runData.combat.turnIndex]?.id===actor.id&&!actor.usedStandard&&!actor.usedFullRound){
          const entries=actor.preparedEntries?.filter(e=>!e.spent&&e.spellId==="hide-from-undead"&&e.circle===1&&e.progressionId==="cleric"&&
            !e.domainRestricted&&!e.viaAnyspell&&!e.preparedMetamagic).map(e=>({actorId:actor.id,preparedEntryId:e.entryId}))??[];
          if(entries.length)hideWardPilot={entries};
        }
      }
      const peerDelegationEnabled = isGmPeerDelegationEnabled();
      const [activePeerDelegationLeases, pendingPeerDelegationInvites] = await Promise.all([
        loadActivePeerLeasesForSessionTx(tx, {
          campaignId,
          sessionId: sess.id,
          activeRunId: sess.activeRunId,
          nowMs,
        }),
        loadPendingPeerInvitesForSessionTx(tx, {
          campaignId,
          sessionId: sess.id,
          nowMs,
        }),
      ]);

      let enlargeSelfPilot:import("@/lib/game/gm-campaign/types").PlayerSessionSnapshot["enlargeSelfPilot"];
      let r4PlayerPilot:import("@/lib/game/gm-campaign/types").R4PlayerPilotView|undefined;
      let r4GmPilot:import("@/lib/game/gm-campaign/types").R4GmPilotView|undefined;
      if(runData&&sess.activeRunId&&sess.phase==="combat"&&runData.combat.status==="active"){
        r4GmPilot=isSnaMesaWritePolicyLocked(runData)?undefined:buildR4GmPilotView({run:runData,campaignId,sessionId,runId:sess.activeRunId,
          revision:sess.revision,viewerRole:member.role,effectivePlayerView});
        if(member.role==="player"){
          const hero=heroByUser.get(userId);
          const hasActivePcLease=!!hero&&(activePcLeases.some(l=>l.combatantId===hero.id&&l.status==="active"&&l.expiresAtMs>nowMs)||
            activePeerDelegationLeases.some(l=>l.combatantId===hero.id&&l.status==="active"&&l.expiresAtMs>nowMs));
          let delegationActive=false;
          try{
            const [del]=await tx.select().from(gmCopilotCombatDelegation).where(and(eq(gmCopilotCombatDelegation.encounterRunId,sess.activeRunId),eq(gmCopilotCombatDelegation.status,"active"))).orderBy(desc(gmCopilotCombatDelegation.createdAt)).limit(1);
            delegationActive=!!del&&del.expiresAt.getTime()>nowMs;
          }catch(err){if(!isMissingCopilotRelationError(err))throw err;}
          r4PlayerPilot=isSnaMesaWritePolicyLocked(runData)?undefined:buildR4PlayerPilotView({run:runData,campaignId,sessionId,runId:sess.activeRunId,
            revision:sess.revision,viewerRole:member.role,userId,
            hero:hero?{heroId:hero.id,userId,alias:member.alias,build:hero.build,vitals:hero.vitals}:undefined,
            hasPendingCheckRequests:Boolean(sess.scene.pendingCheckRequests?.length),hasActivePcLease,delegationActive,nowMs});
          const actor=hero&&runData.combat.combatants.find(c=>c.id===hero.id&&c.ownerId===userId);
          if(hero&&actor&&runData.enlargeSelfPilotOptIn&&!sess.scene.pendingCheckRequests?.length&&!hasActivePcLease&&!delegationActive)
            enlargeSelfPilot=offerEnlargeSelfDomainAttempt({run:runData,captured:runData.enlargeSelfCapturedOrigins??[],campaignId,runId:sess.activeRunId,
              context:{sessionId,currentRevision:sess.revision,nextRevision:sess.revision+1,nowMs},hero:{heroId:hero.id,userId,alias:member.alias,build:hero.build,vitals:hero.vitals},
              actorId:actor.id,requesterUserId:userId,hostOwnerAuthorizationVerified:true,hostOptIn:true})??undefined;
        }
      }

      let snaOffers:ReturnType<typeof projectSnaMesaPilotOffers>={};
      if(isSnaMesaTestPilotEnabled()&&runData?.snaHost&&sess.activeRunId&&sess.phase==="combat"){
        const hero=heroByUser.get(userId);
        let activeDelegation=false;
        try{
          const [delegation]=await tx.select().from(gmCopilotCombatDelegation).where(and(eq(gmCopilotCombatDelegation.encounterRunId,sess.activeRunId),eq(gmCopilotCombatDelegation.status,"active"))).orderBy(desc(gmCopilotCombatDelegation.createdAt)).limit(1);
          activeDelegation=!!delegation&&delegation.expiresAt.getTime()>nowMs;
        }catch(err){if(!isMissingCopilotRelationError(err))throw err;}
        snaOffers=projectSnaMesaPilotOffers({identity:{campaignId,sessionId,runId:sess.activeRunId,revision:sess.revision},run:runData,privateRun:runData.snaHost,
         authority:{userId,role:member.role,activeMember:true,verifiedCampaignAccess:true,ownerGrantRevision:hero?member.joinedAt.toISOString()+":"+hero.id:undefined,
          activeDelegation,hasActiveDelegatedLease:activePcLeases.some(l=>l.status==="active"&&l.expiresAtMs>nowMs)||activePeerDelegationLeases.some(l=>l.status==="active"&&l.expiresAtMs>nowMs)},phase:sess.phase,runActive:true,paused:false,
         pendingSceneRequests:Boolean(sess.scene.pendingCheckRequests?.length),ownHero:hero?{heroId:hero.id,userId,alias:member.alias,build:hero.build,vitals:hero.vitals}:undefined,
         commandKey:"sna-read-only-offer",reservedActorNamespace:randomUUID()},
         {timerMode:camp.settings.rollTimerMode,aooTimerSeconds:camp.settings.aooTimerSeconds??null});
      }

      let spellStoragePilot:import("@/lib/game/gm-campaign/types").SpellStoragePilotView|undefined;
      const storageRequiresOptIn=isSpellStorageCampaignOptInEnvironment(campaignId);
      let storagePolicyEnabled=!storageRequiresOptIn;
      if(storageRequiresOptIn){
        const [policy]=await tx.select().from(gmWeaponSpellStoragePolicy).where(eq(gmWeaponSpellStoragePolicy.campaignId,campaignId));
        storagePolicyEnabled=policy?.enabled===true;
        if(member.role==="gm"&&!effectivePlayerView){
          const charges=await tx.select({id:gmWeaponSpellStorage.id}).from(gmWeaponSpellStorage).where(and(eq(gmWeaponSpellStorage.campaignId,campaignId),sql`${gmWeaponSpellStorage.state}->'charge'<>'null'::jsonb`));
          spellStoragePilot={kind:"gm",requests:[],policy:{enabled:storagePolicyEnabled,canEnable:(camp.settings.rollTimerMode??"timed-10s")==="timed-10s"&&sess.phase!=="closed",draining:!storagePolicyEnabled&&charges.length>0}};
        }
      }
      if(isSpellStoragePilotEnvironmentEnabled(campaignId)&&runData&&sess.activeRunId&&sess.phase==="combat"&&runData.combat.status==="active"&&isR4PublicScene(runData)&&
        !sess.scene.pendingCheckRequests?.length&&!activePcLeases.some(l=>l.status==="active"&&l.expiresAtMs>nowMs)&&!activePeerDelegationLeases.some(l=>l.status==="active"&&l.expiresAtMs>nowMs)){
        let storageDelegationActive=false;
        try{
          const [delegation]=await tx.select().from(gmCopilotCombatDelegation).where(and(eq(gmCopilotCombatDelegation.encounterRunId,sess.activeRunId),eq(gmCopilotCombatDelegation.status,"active"))).orderBy(desc(gmCopilotCombatDelegation.createdAt)).limit(1);
          storageDelegationActive=!!delegation&&delegation.expiresAt.getTime()>nowMs;
        }catch(err){if(!isMissingCopilotRelationError(err))throw err;}
        if(!storageDelegationActive&&member.role==="gm"&&!effectivePlayerView){
          const rows=await tx.select().from(gmWeaponSpellStorage).where(eq(gmWeaponSpellStorage.campaignId,campaignId));
          const requests=rows.flatMap(row=>row.request&&row.requestId&&row.request.sessionId===sess.id&&row.request.runId===sess.activeRunId&&row.request.expectedSessionRevision===sess.revision&&(participationMap.get(row.heroId)?.mode??"available")==="available"?
            [{requestId:row.requestId,heroName:heroes.find(h=>h.id===row.heroId)?.name??"Jogador"}]:[]);
          if(requests.length&&(storagePolicyEnabled||!storageRequiresOptIn))spellStoragePilot={kind:"gm",requests,...(spellStoragePilot?.kind==="gm"&&spellStoragePilot.policy?{policy:spellStoragePilot.policy}:{})};
        }else if(!storageDelegationActive&&member.role==="player"){
          const hero=heroByUser.get(userId),actor=hero&&runData.combat.combatants.find(c=>c.id===hero.id&&c.ownerId===userId);
          const items=hero?.build.inventoryInstances??[],bound=items.filter(i=>i.boundSlot==="weapon");
          if(hero&&actor&&bound.length===1&&!hero.wizardDowntimeHoldId&&(participationMap.get(hero.id)?.mode??"available")==="available"){
            const item=bound[0]!,authority:SpellStorageAuthority={scopeId:campaignId,actorId:actor.id,authenticatedUserId:userId,gmPilotEnabled:true,isolatedMesaPreview:true};
            const [row]=await tx.select().from(gmWeaponSpellStorage).where(and(eq(gmWeaponSpellStorage.campaignId,campaignId),eq(gmWeaponSpellStorage.instanceId,item.instanceId),eq(gmWeaponSpellStorage.heroId,hero.id),eq(gmWeaponSpellStorage.ownerId,userId)));
            const empty=row?undefined:openEmptySpellStoragePreview(authority,{actor,items},item.instanceId,true);
            const ledger=row?.state??(empty?.ok?empty.state:undefined);
            if(ledger&&SpellStoragePreviewSchema.safeParse(ledger).success&&(!row||row.revision===ledger.revision)&&(!ledger.pending||ledger.pending.runId===sess.activeRunId)){
              const offered=projectVerifiedSpellStorageOwnerOptions(runData.combat,authority,ledger,items);
              const requestPending=Boolean(row?.request&&row.request.sessionId===sess.id&&row.request.runId===sess.activeRunId&&row.request.expectedSessionRevision===sess.revision);
              if(offered){
                const preparedEntryIds=storagePolicyEnabled?offered.preparedEntryIds:[];
                if(offered.storedSpellNamePt||preparedEntryIds.length||(storagePolicyEnabled&&requestPending))
                  spellStoragePilot={kind:"owner",...offered,preparedEntryIds,requestPending:storagePolicyEnabled&&requestPending};
              }
            }
          }
        }
      }
      let spellStorageCustody:import("@/lib/game/gm-campaign/types").SpellStorageCustodyView|undefined;
      if(isSpellStoragePilotEnvironmentEnabled(campaignId)&&sess.phase==="scene"&&!runData&&!options?.viewAsPlayer){
        const own=member.role==="player"?heroByUser.get(userId):undefined;
        const items:import("@/lib/game/gm-campaign/types").SpellStorageCustodyView["items"]=[];
        if(own&&!own.wizardDowntimeHoldId){
          const rows=await tx.select().from(gmWeaponSpellStorage).where(and(eq(gmWeaponSpellStorage.campaignId,campaignId),eq(gmWeaponSpellStorage.heroId,own.id),eq(gmWeaponSpellStorage.ownerId,userId)));
          for(const row of rows){
            const item=own.build.inventoryInstances?.find(i=>i.instanceId===row.instanceId&&!i.boundSlot&&i.itemId===row.state.canonicalItemId);
            if(item&&row.state.charge&&!row.state.pending&&SpellStoragePreviewSchema.safeParse(row.state).success)
              items.push({instanceId:item.instanceId,itemName:item.resolved?.namePt??"Arma armazenadora",storedSpellNamePt:"Toque Chocante",
                targets:heroes.filter(h=>h.id!==own.id&&h.ownerId!==userId&&members.some(m=>m.userId===h.ownerId&&m.role==="player")&&!h.wizardDowntimeHoldId&&!h.build.inventoryInstances?.some(i=>i.instanceId===item.instanceId)).map(h=>({heroId:h.id,name:h.name}))});
          }
        }
        const rows=await tx.select().from(gmWeaponSpellStorageCustodyRequest).where(and(eq(gmWeaponSpellStorageCustodyRequest.campaignId,campaignId),eq(gmWeaponSpellStorageCustodyRequest.status,"pending"),sql`${gmWeaponSpellStorageCustodyRequest.expiresAt}>${new Date(nowMs)}`));
        const requests:import("@/lib/game/gm-campaign/types").SpellStorageCustodyView["requests"]=[];
        for(const row of rows){
          const role=row.fromOwnerId===userId?(row.kind==="account-removal"?"self-removal":"requester"):row.kind==="transfer"&&row.toOwnerId===userId?"recipient":row.kind!=="transfer"&&row.kind!=="account-removal"&&member.role==="gm"?"gm":undefined;
          if(!role)continue;requests.push({requestId:row.id,kind:row.kind,itemName:row.item.resolved?.namePt??"Arma armazenadora",role,
            sourceName:heroes.find(h=>h.id===row.fromHeroId)?.name??"Jogador",...(row.toHeroId?{targetName:heroes.find(h=>h.id===row.toHeroId)?.name??"Aliado"}:{}),...(row.saleCp!==null?{saleCp:row.saleCp}:{})});
        }
        if(items.length||requests.length)spellStorageCustody={items,requests};
      }
      const projected=projectSessionSnapshot({
        campaignId: camp.id,
        campaignTitle: camp.title,
        privateNotes: member.role === "gm" ? (camp.privateNotes ?? "") : undefined,
        snaPublicTurn:snaOffers.publicTurn,snaOwnerPilot:snaOffers.owner,snaGmPilot:effectivePlayerView?undefined:snaOffers.gm,
        r4PlayerPilot,r4GmPilot,hideWardPilot,enlargeSelfPilot,
        majorCloakPilotAvailable:isMesaMajorCloakPilotEnabled(),
        alignWeaponPilotAvailable:isMesaAlignWeaponPilotEnabled(),
        sessionId: sess.id,
        phase: sess.phase,
        revision: sess.revision,
        viewerRole: member.role,
        viewingAsPlayer: member.role === "gm" && Boolean(options?.viewAsPlayer),
        inspectHeroId:
          member.role === "gm" && options?.viewAsPlayer ? (options.asHeroId ?? null) : null,
        viewerUserId: userId,
        settings: camp.settings,
        artifactsEnabled,
        pcTemporaryControlEnabled,
        activeRunId: sess.activeRunId,
        activePcControlLeases: activePcLeases,
        recentlyReclaimedNotices,
        peerDelegationEnabled,
        activePeerDelegationLeases,
        pendingPeerDelegationInvites,
        sessionParticipation: sessionParticipationList,
        ...(lateArrivalNotices.length > 0 ? { lateArrivalNotices } : {}),
        ...(ownedArtifacts ? { ownedArtifacts } : {}),
        ...(artifactRevelations ? { artifactRevelations } : {}),
        ...(myHeroAlignmentExceptions && myHeroAlignmentExceptions.length > 0
          ? { myHeroAlignmentExceptions }
          : {}),
        ...(campaignArtifacts ? { campaignArtifacts } : {}),
        ...(gmAlignmentExceptions && gmAlignmentExceptions.length > 0
          ? { alignmentExceptions: gmAlignmentExceptions }
          : {}),
        ...(hiddenOwnArtifactInstanceIds ? { hiddenOwnArtifactInstanceIds } : {}),
        members: members.map((m) => {
          const h = heroByUser.get(m.userId);
          const presenceState = presenceByUser.get(m.userId) ?? "indeterminate";
          return {
            userId: m.userId,
            role: m.role,
            alias: m.alias,
            heroId: h?.id ?? null,
            heroName: h?.name ?? null,
            heroLevel: h?.level ?? null,
            vitals: h?.vitals ?? null,
            online: presenceState === "online",
            presenceState,
            diceStyle: diceStyles[m.userId] ?? null,
            absencePreference: normalizeMemberAbsencePreference(m.absencePreference),
          };
        }),
        scene: sess.scene,
        runId: sess.activeRunId,
        run: runData,
        publishedEncounters,
        customMaps,
        campaignScenes,
        campaignCreatures,
        campaignChapters,
        ...(campaignHandouts ? { campaignHandouts } : {}),
        planSnapshot,
        includeAmbientCaptions: Boolean(options?.includeAmbientCaptions),
        events,
        nowMs,
      });
      return {...projected,...(spellStoragePilot?{spellStoragePilot}:{}),...(spellStorageCustody?{spellStorageCustody}:{})};
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

export async function syncCombatHeroVitalsTx(
  tx: Tx,
  campaignId: string,
  run: GmEncounterRunData,
  nowIso: string,
) {
  return syncCombatHeroVitals(tx, campaignId, run, nowIso);
}

function isMissingCopilotRelationError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const code =
    (err as { code?: unknown; cause?: { code?: unknown } }).code ??
    (err as { cause?: { code?: unknown } }).cause?.code;
  return code === "42P01";
}

async function completeActiveDelegationsInTx(
  tx: Tx,
  filter: { encounterRunId?: string; sessionId?: string },
  now: Date,
) {
  const cond = filter.encounterRunId
    ? eq(gmCopilotCombatDelegation.encounterRunId, filter.encounterRunId)
    : eq(gmCopilotCombatDelegation.sessionId, filter.sessionId!);
  try {
    await tx
      .update(gmCopilotCombatDelegation)
      .set({ status: "completed", completedAt: now, updatedAt: now })
      .where(
        and(
          cond,
          inArray(gmCopilotCombatDelegation.status, ["active", "paused_for_gm"]),
        ),
      );
  } catch (err) {
    if (!isMissingCopilotRelationError(err)) throw err;
  }
}

async function syncCombatHeroVitals(
  tx: Tx,
  campaignId: string,
  run: GmEncounterRunData,
  nowIso: string,
) {
  const runKey = `${run.encounterId}:${run.revisionId}:${run.combat.seed}`;
  const updatedBuilds = new Map<string, CharacterBuild>();

  for (const c of run.combat.combatants) {
    if (c.team !== "party" || !c.ownerId || c.temporarySummon) continue;
    const [existingHero] = await tx
      .select({ vitals: gmHero.vitals, build: gmHero.build })
      .from(gmHero)
      .where(
        and(
          eq(gmHero.id, c.id),
          eq(gmHero.campaignId, campaignId),
          eq(gmHero.status, "active"),
          isNull(gmHero.archivedAt),
        ),
      );
    if (!existingHero) continue;

    const reconciled = reconcileCombatConsumablesOnBuild(
      existingHero.build,
      c,
      existingHero.vitals,
      runKey,
    );
    const vitals = extractHeroVitals(c, nowIso, existingHero.vitals);
    vitals.consumableSyncCursor = reconciled.nextCursor;

    await tx
      .update(gmHero)
      .set({
        vitals,
        ...(reconciled.changed ? { build: reconciled.build } : {}),
        updatedAt: new Date(nowIso),
      })
      .where(
        and(
          eq(gmHero.id, c.id),
          eq(gmHero.campaignId, campaignId),
          eq(gmHero.status, "active"),
          isNull(gmHero.archivedAt),
        ),
      );

    if (reconciled.changed) {
      updatedBuilds.set(c.id, reconciled.build);
    }
  }

  // Persiste vitais e morte legítimos dos companheiros animais oficiais da campanha na mesma transação (idempotente).
  // Jamais aceita IDs de Sandbox (`sbx_comp_*`) nem altera registros de outras campanhas.
  if (isAnimalCompanionsEnabled()) {
    for (const c of run.combat.combatants) {
      if (c.team !== "party" || !c.companionMeta) continue;
      const companionId = c.companionMeta.companionId;
      if (!companionId || isSandboxCompanionId(companionId)) continue;

      const [existingComp] = await tx
        .select()
        .from(heroCompanion)
        .where(
          and(
            eq(heroCompanion.id, companionId),
            eq(heroCompanion.ownerContext, "gm_hero"),
            eq(heroCompanion.campaignId, campaignId),
            eq(heroCompanion.status, "active"),
          ),
        )
        .limit(1);
      if (!existingComp) continue;

      const nextVitals = extractCompanionVitals(c, nowIso, existingComp.vitals);
      const sameVitals =
        nextVitals.currentHp === existingComp.vitals.currentHp &&
        nextVitals.maxHp === existingComp.vitals.maxHp &&
        nextVitals.nonlethalDamage === existingComp.vitals.nonlethalDamage &&
        Boolean(nextVitals.deathRecordedAt) === Boolean(existingComp.vitals.deathRecordedAt) &&
        JSON.stringify(nextVitals.conditions) === JSON.stringify(existingComp.vitals.conditions) &&
        JSON.stringify(nextVitals.abilityDamage ?? null) ===
          JSON.stringify(existingComp.vitals.abilityDamage ?? null);
      if (sameVitals) continue;

      if (nextVitals.deathRecordedAt) {
        const cfg = existingComp.config;
        const asRecord: AnimalCompanionRecord = {
          id: existingComp.id,
          ownerContext: existingComp.ownerContext,
          ownerEntityId: existingComp.ownerEntityId,
          ownerUserId: existingComp.ownerUserId,
          ...(existingComp.campaignId ? { campaignId: existingComp.campaignId } : {}),
          kind: existingComp.kind,
          name: existingComp.name,
          speciesId: existingComp.speciesId,
          miniId: existingComp.miniId,
          status: existingComp.status,
          knownTricks: [...(cfg.knownTricks ?? [])],
          bonusTricks: [...(cfg.bonusTricks ?? [])],
          feats: [...(cfg.feats ?? [])],
          skillRanks: { ...(cfg.skillRanks ?? {}) },
          vitals: nextVitals,
          revision: existingComp.revision,
          createdAt: existingComp.createdAt.toISOString(),
          updatedAt: existingComp.updatedAt.toISOString(),
        };
        const deadRecord = recordAnimalCompanionDeath(asRecord, nowIso);
        await tx
          .update(heroCompanion)
          .set({
            status: deadRecord.status,
            vitals: deadRecord.vitals,
            revision: deadRecord.revision,
            updatedAt: new Date(nowIso),
          })
          .where(
            and(
              eq(heroCompanion.id, existingComp.id),
              eq(heroCompanion.campaignId, campaignId),
              eq(heroCompanion.status, "active"),
            ),
          );
      } else {
        await tx
          .update(heroCompanion)
          .set({
            vitals: nextVitals,
            revision: existingComp.revision + 1,
            updatedAt: new Date(nowIso),
          })
          .where(
            and(
              eq(heroCompanion.id, existingComp.id),
              eq(heroCompanion.campaignId, campaignId),
              eq(heroCompanion.status, "active"),
            ),
          );
      }
    }
  }

  // Mantém a cópia de `scene.sceneState.party` na sessão aberta alinhada com consumíveis gastos
  if (updatedBuilds.size > 0) {
    const openSessions = await tx
      .select({ id: gmSession.id, scene: gmSession.scene })
      .from(gmSession)
      .where(
        and(
          eq(gmSession.campaignId, campaignId),
          inArray(gmSession.phase, ["scene", "combat", "paused"]),
        ),
      );
    for (const s of openSessions) {
      const nextParty = s.scene.sceneState.party.map((h) => updatedBuilds.get(h.id) ?? h);
      await tx
        .update(gmSession)
        .set({
          scene: {
            ...s.scene,
            sceneState: {
              ...s.scene.sceneState,
              party: nextParty,
            },
          },
          updatedAt: new Date(nowIso),
        })
        .where(eq(gmSession.id, s.id));
    }
  }
}

const stagedEnlargeAuthority=Symbol("private staged Enlarge command");
/** Explicit private server entry point for staged integration QA only. The
 * generic HTTP/MCP command store never accepts these commands, even if a
 * consumer is mistakenly changed to parse them in a future revision. */
export async function executeStagedEnlargeSelfCommand(userId:string,campaignId:string,sessionId:string,envelope:{expectedRevision:number;idempotencyKey:string;command: GmSessionCommand}){
  if(!stagedEnlargeCommandSchema.safeParse(envelope.command).success)throw new GmCampaignError("Comando privado indisponível.",400);
  return executeGmSessionCommandInternal(userId,campaignId,sessionId,envelope,stagedEnlargeAuthority);
}
type PrivatePurgeCommand={type:"private_invisibility_purge_cast_self";actorId:string;preparedEntryId:string;gmApprovedByUserId:string};
type SessionCommandEnvelope<C>={expectedRevision:number;idempotencyKey:string;command:C};
const privatePurgeAuthority=Symbol("private Mesa Purge host");
export async function executeGmSessionCommand(userId:string,campaignId:string,sessionId:string,envelope:SessionCommandEnvelope<GmSessionCommand>){
  return executeGmSessionCommandInternal(userId,campaignId,sessionId,envelope);
}
/** Private server-only boundary, no route, schema or MCP caller. The future host
 * must supply authenticated owner AND explicit authenticated GM approval, not
 * ids taken from a client payload. Present caller is disposable QA only. */
export async function executePrivateInvisibilityPurgeCast(userId:string,campaignId:string,sessionId:string,envelope:SessionCommandEnvelope<Omit<PrivatePurgeCommand,"type">>){
  return executeGmSessionCommandInternal(userId,campaignId,sessionId,{...envelope,command:{...envelope.command,type:"private_invisibility_purge_cast_self"}},privatePurgeAuthority);
}
const privateSpellStorageAuthority=Symbol("private synthetic Mesa spell storage");
/** Direct-store synthetic QA only. No public route or schema accepts these commands. */
export async function executePrivateSpellStorageCommand(userId:string,campaignId:string,sessionId:string,envelope:SessionCommandEnvelope<PrivateSpellStorageCommand>){
  if(!isSpellStoragePilotEnvironmentEnabled(campaignId)||!privateSpellStorageCommandSchema.safeParse(envelope.command).success)throw new GmCampaignError("Piloto privado indisponível.",403);
  return executeGmSessionCommandInternal(userId,campaignId,sessionId,envelope,privateSpellStorageAuthority);
}
async function executeGmSessionCommandInternal(userId:string,campaignId:string,sessionId:string,envelope:SessionCommandEnvelope<GmSessionCommand|PrivatePurgeCommand|PrivateSpellStorageCommand>,authority?:symbol){
  if(envelope.command.type.startsWith("private_spell_storage_")&&
    (authority!==privateSpellStorageAuthority||!isSpellStoragePilotEnvironmentEnabled(campaignId)||!privateSpellStorageCommandSchema.safeParse(envelope.command).success))throw new GmCampaignError("Piloto privado indisponível.",403);
  if(envelope.command.type==="private_invisibility_purge_cast_self"&&authority!==privatePurgeAuthority)throw new GmCampaignError("Conjuração indisponível.",403);
  if((envelope.command.type==="gm_enlarge_self_opt_in"||envelope.command.type==="enlarge_self_cast_prepared"||envelope.command.type==="enlarge_self_cancel"||envelope.command.type==="enlarge_self_dismiss")&&authority!==stagedEnlargeAuthority)
    throw new GmCampaignError("Comando privado indisponível.",400);
  const payloadHash = stableHash(envelope.command);

  return db.transaction(async (tx) => {
    const snaTestEnabled=isSnaMesaTestPilotEnabled();
    // Serialize session/hero/economy writers before row locks independently of pilot flags.
    await lockGmCampaignEconomyTx(tx, campaignId);
    const [sess] = await tx
      .select()
      .from(gmSession)
      .where(and(eq(gmSession.id, sessionId), eq(gmSession.campaignId, campaignId)))
      .for("update");
    if (!sess) throw new GmCampaignError("Sessão indisponível.", 404);

    const member = await requireActiveMember(tx, campaignId, userId);
    const isGm = member.role === "gm";
    if((envelope.command.type==="gm_set_r4_scene_facts"||envelope.command.type==="gm_disable_r4_pilot"||envelope.command.type==="gm_enlarge_self_opt_in")&&!isGm)throw new GmCampaignError("Apenas o mestre pode adjudicar fatos da cena.",403);
    const [camp] = await tx
      .select()
      .from(gmCampaign)
      .where(eq(gmCampaign.id, campaignId));
    if (!camp) throw new GmCampaignError("Campanha indisponível.", 404);

    // Idempotência: mesma chave + mesmo payload -> retorna recibo gravado
    const [prior] = await tx
      .select()
      .from(gmCommand)
      .where(
        and(
          eq(gmCommand.sessionId, sessionId),
          eq(gmCommand.actorId, userId),
          eq(gmCommand.idempotencyKey, envelope.idempotencyKey),
        ),
      );
    if (prior) {
      if (prior.payloadHash !== payloadHash) {
        throw new GmCampaignError(
          "Chave de idempotência reutilizada com comando diferente.",
          409,
          sess.revision,
        );
      }
      return prior.receipt;
    }

    if (sess.revision !== envelope.expectedRevision) {
      throw new GmCampaignError(
        "A mesa foi atualizada por outro participante. Recarregando estado atual.",
        409,
        sess.revision,
      );
    }

    if (sess.phase === "closed") {
      throw new GmCampaignError("Esta sessão já foi encerrada.", 409, sess.revision);
    }

    const cmd = envelope.command;
    // A private item offer suspends all other session commands until the
    // authenticated owner decides. Only the disposable synthetic campaign
    // ever queries this private migration/table.
    const requiresStorageOptIn=isSpellStorageCampaignOptInEnvironment(campaignId);
    let storagePolicyEnabled=false;
    if(requiresStorageOptIn&&cmd.type.startsWith("private_spell_storage_")){
      const [policy]=await tx.select().from(gmWeaponSpellStoragePolicy).where(eq(gmWeaponSpellStoragePolicy.campaignId,campaignId)).for("update");
      storagePolicyEnabled=policy?.enabled===true;
      if(!storagePolicyEnabled&&(cmd.type==="private_spell_storage_request"||(cmd.type==="private_spell_storage_decide"&&cmd.approve)))
        throw new GmCampaignError("O Mestre precisa habilitar a arma armazenadora nesta campanha.",403);
    }
    if(isSpellStoragePilotEnvironmentEnabled(campaignId)){
      const held=await tx.select({instanceId:gmWeaponSpellStorage.instanceId}).from(gmWeaponSpellStorage).where(and(
        eq(gmWeaponSpellStorage.campaignId,campaignId),
        sql`${gmWeaponSpellStorage.state}->'pending' <> 'null'::jsonb`));
      if(held.length&&((cmd.type!=="private_spell_storage_strike_decide"&&cmd.type!=="private_spell_storage_sr_roll")||held.length!==1||held[0]?.instanceId!==cmd.instanceId))
        throw new GmCampaignError("Aguardando decisão privada de arma armazenadora.",409,sess.revision);
    }
    if(isSnaMesaPilotCommand(cmd.type)&&!snaTestEnabled)throw new GmCampaignError("Piloto de invocação indisponível.",403);
    if((cmd.type==="gm_set_sna_scene_facts"||cmd.type==="sna_host_step"||cmd.type==="sna_gm_abandon_cast")&&!isGm)
      throw new GmCampaignError("Apenas o mestre pode adjudicar a invocação.",403);
    const now = new Date();
    const nowIso = now.toISOString();
    const nowMs = now.getTime();

    // Atualiza presença do membro ativo
    await tx
      .update(gmMember)
      .set({ lastSeenAt: now })
      .where(and(eq(gmMember.campaignId, campaignId), eq(gmMember.userId, userId)));

    // Bloqueio estrito quando pausado
    const allowedWhilePaused = new Set<GmSessionCommand["type"] | PrivatePurgeCommand["type"] | PrivateSpellStorageCommand["type"]>([
      "resume_session",
      "gm_intervene",
      "roll_check",
      "soundboard_set_loops",
      "session_set_music",
      "vision_configure",
      "vision_upsert_light",
      "vision_remove_light",
      "vision_gm_brush",
      "vision_set_stealth",
      "vision_set_spotted",
      "finish_encounter",
      "close_session",
    ]);
    if (sess.phase === "paused" && (!isGm || !allowedWhilePaused.has(cmd.type))) {
      throw new GmCampaignError(
        "A sessão está pausada pelo mestre. Aguarde a retomada.",
        409,
        sess.revision,
      );
    }

    const heroes = await loadHeroesWithMembers(tx, campaignId);
    const participationMap = await loadSessionParticipationMapTx(tx, {
      campaignId,
      sessionId,
    });
    const {
      effectiveHeroes,
      excludedHeroes,
      coveredHeroes,
    } = filterEffectiveSessionHeroes(heroes, participationMap);
    const excludedHeroIdSet = new Set(excludedHeroes.map((h) => h.heroId));
    const ownHero = heroes.find((h) => h.userId === userId);
    let nextPhase: GmSessionPhase = sess.phase;
    let nextScene = structuredClone(sess.scene);
    let nextActiveRunId = sess.activeRunId;
    let nextPausedReason = sess.pausedReason;

    // Carregar run ativa se existir
    let activeRunRow: typeof gmEncounterRun.$inferSelect | undefined;
    let activeDelegation: typeof gmCopilotCombatDelegation.$inferSelect | undefined;
    if (sess.activeRunId) {
      const [row] = await tx
        .select()
        .from(gmEncounterRun)
        .where(
          and(
            eq(gmEncounterRun.id, sess.activeRunId),
            eq(gmEncounterRun.sessionId, sess.id),
          ),
        )
        .for("update");
      activeRunRow = row;
      if (row) {
        try {
          const [delRow] = await tx
            .select()
            .from(gmCopilotCombatDelegation)
            .where(
              and(
                eq(gmCopilotCombatDelegation.encounterRunId, row.id),
                eq(gmCopilotCombatDelegation.status, "active"),
              ),
            )
            .orderBy(desc(gmCopilotCombatDelegation.createdAt))
            .limit(1);
          if (delRow && delRow.expiresAt.getTime() > now.getTime()) {
            activeDelegation = delRow;
          }
        } catch (err) {
          if (!isMissingCopilotRelationError(err)) throw err;
        }
      }
    }

    const snaPolicy=!!activeRunRow&&isSnaMesaWritePolicyLocked(activeRunRow.data);
    if(snaPolicy){
      if(!snaTestEnabled)assertNoSnaMesaWritePolicy(activeRunRow!.data,sess.revision);
      const allowed=isSnaMesaPilotCommand(cmd.type)||cmd.type==="combat_action"&&permitsSnaMesaPilotCombatAction(cmd.action)||
         ["pause_session","resume_session","finish_encounter","close_session"].includes(cmd.type);
      if(!allowed)assertNoSnaMesaWritePolicy(activeRunRow!.data,sess.revision);
    }

    if(activeRunRow?.data.combat.interactiveRolls?.pendingR4Cast&&cmd.type!=="r4_cancel_cast"&&
      !(cmd.type==="combat_action"&&(cmd.action.type==="resolve-roll"||cmd.action.type==="resolve-rolls-batch")))
      throw new GmCampaignError("Há uma conjuração pendente aguardando resolução.",409,sess.revision);

    let extraReceipt: Record<string, unknown> = {};

    const combatApplyOpts = (
      run: GmEncounterRunData,
      opts: { allowGmArbitrationOnPc?: boolean } = {},
    ): ApplyActionOptions => ({
      aooMode: "prompt",
      shouldPromptAoo: (reactor) => {
        if (reactor.team === "party" && reactor.ownerId) return true;
        if (
          activeDelegation &&
          activeDelegation.delegatedCombatantIds.includes(reactor.id)
        ) {
          const aooPolicy =
            (activeDelegation.directiveJson as { aooPolicy?: string })?.aooPolicy ??
            "auto_engine";
          return aooPolicy === "copilot_prompt";
        }
        return run.unitControl[reactor.id] === "manual";
      },
      revealHpInLog: (target) =>
        target.team === "party" || camp.settings.showEnemyHpToPlayers,
      // SRD 3.5: invisibilidade mágica e camuflagem de magias P2 operam independentemente do Fog de mapa estar ligado ou desligado.
      enforceAdjudicatedInvisibility: true,
      allowGmArbitrationOnPc: Boolean(opts.allowGmArbitrationOnPc),
      getConcealmentPercent: (attacker, target, current) =>
        combatConcealmentForAttack({ ...run, combat: current }, attacker, target, camp.settings),
    });

    const snaUnavailable=()=>new GmCampaignError("Conjuração indisponível para execução automática; consulte o Mestre.",409,sess.revision);
    const snaSnapshot=async(run:GmEncounterRunData,namespace?:string):Promise<SnaMesaLockedSnapshot>=>{
      if(!snaTestEnabled||!activeRunRow)throw snaUnavailable();
      // Campaign economy lock is already acquired before session/run. Lock
      // actual hero rows in stable order before refreshing build/vitals.
      await tx.select({id:gmHero.id}).from(gmHero).where(and(eq(gmHero.campaignId,campaignId),eq(gmHero.status,"active"))).orderBy(gmHero.id).for("update");
      const freshHeroes=await loadHeroesWithMembers(tx,campaignId);
      const freshOwn=freshHeroes.find(h=>h.userId===userId);
      const peerLeases=await loadActivePeerLeasesForSessionTx(tx,{campaignId,sessionId,activeRunId:activeRunRow.id,nowMs},{forUpdate:true});
      const leases=await loadActivePcLeasesForRunTx(tx,{campaignId,sessionId,encounterRunId:activeRunRow.id},{forUpdate:true});
      return{identity:{campaignId,sessionId,runId:activeRunRow.id,revision:sess.revision},run,privateRun:run.snaHost,
       authority:{userId,role:member.role,activeMember:true,verifiedCampaignAccess:true,
        ownerGrantRevision:freshOwn?member.joinedAt.toISOString()+":"+freshOwn.heroId:undefined,
        hasActiveDelegatedLease:leases.some(l=>l.status==="active"&&l.expiresAtMs>nowMs)||peerLeases.some(l=>l.status==="active"&&l.expiresAtMs>nowMs),activeDelegation:Boolean(activeDelegation)},
       phase:sess.phase,runActive:activeRunRow.status!=="finished",paused:sess.phase==="paused",
       pendingSceneRequests:Boolean(sess.scene.pendingCheckRequests?.length),ownHero:freshOwn,
       commandKey:envelope.idempotencyKey,reservedActorNamespace:namespace};
    };
    const snaState=(result:ReturnType<typeof prepareSnaMesaStart>)=>{
      if(result.kind!=="prepared-mesa-pilot"||!(isConfirmedSnaEnginePilotProposal(result.proposal)||isConfirmedP3bEngineProposal(result.proposal))||result.proposal.noOpReplay||
       result.proposal.expectedRevision!==sess.revision||result.proposal.nextRevision!==sess.revision+1)throw snaUnavailable();
      return structuredClone(result.proposal.state);
    };
    const applySnaOrNormal=async(run:GmEncounterRunData,action:CombatAction,opts:ApplyActionOptions)=>{
      if(!run.combat.temporarySummonsHost?.enginePilot)return applyAction(run.combat,action,opts);
      const snap=await snaSnapshot(run);
      // Both existing callsites are AFTER canonical roll/actor/lease authorization.
      // Bind the exact action again; no request-supplied callback exists.
      const digest=stableHash(action);
      return snaState(prepareSnaMesaAuthorizedCombatAction(action,{readLocked:()=>snap},{
       authorizeLockedAction:(locked,a)=>locked.identity.revision===sess.revision&&locked.authority.userId===userId&&stableHash(a)===digest,
      },opts));
    };
    const safeSnaPublicState=(run:GmEncounterRunData)=>{
      if(snaPolicy&&run.combat.status==="active"&&!isSnaMesaPublicBrightFlatScene(run))throw snaUnavailable();
    };
    const closeSnaRun=async(run:GmEncounterRunData)=>{
      if(!isSnaMesaWritePolicyLocked(run))return;
      if(!snaTestEnabled||!isGm)throw snaUnavailable();
      if(run.combat.temporarySummonsHost?.enginePilot){
        const snap=await snaSnapshot(run);run.combat=snaState(prepareSnaMesaEncounterClose({readLocked:()=>snap}));
      }
      // Explicit encounter closure never fabricates a combat outcome.
      delete run.snaHost?.facts;
    };

    switch (cmd.type) {
      case "scene_cast_buff": {
        if (sess.phase !== "scene" || activeRunRow) throw new GmCampaignError("Pré-buff exige exploração ativa, sem combate.", 409);
        if (nextScene.sceneMode === "theater") throw new GmCampaignError("Pré-buff exige cena tática com posições reais.", 409);
        // Só o dono decide consumir o próprio preparo e tentativas. Autoridade
        // de Mestre não é consentimento implícito para gastar recursos de PC.
        if (!ownHero || ownHero.heroId !== cmd.heroId) throw new GmCampaignError("Você só pode conjurar com seu próprio herói.", 403);
        if (excludedHeroIdSet.has(cmd.heroId) || excludedHeroIdSet.has(cmd.targetHeroId)) {
          throw new GmCampaignError("Herói marcado como fora da sessão não pode conjurar nem receber buffs de cena até ser reincluído.", 409);
        }
        // A revisão da sessão serializa comandos; trava os vitais/builds ativos
        // também contra alterações concorrentes da ficha/grimório de campanha.
        await tx.select({id:gmHero.id}).from(gmHero).where(and(
          eq(gmHero.campaignId,campaignId), eq(gmHero.status,"active"), isNull(gmHero.archivedAt),
        )).orderBy(asc(gmHero.id)).for("update");
        const current = await loadHeroesWithMembers(tx,campaignId);
        const caster = current.find(h => h.heroId === cmd.heroId && h.userId === userId);
        const target = current.find(h => h.heroId === cmd.targetHeroId);
        const placements = nextScene.sceneState.placements;
        if (!caster || !target || !placements[caster.heroId] || !placements[target.heroId]) {
          throw new GmCampaignError("Conjurador/alvo não está nesta cena.", 400);
        }
        if (placements[caster.heroId].stance === "sleeping") throw new GmCampaignError("Herói dormindo não pode conjurar.", 400);
        const elapsedSeconds = 6;
        const previousSeconds = nextScene.explorationClock?.elapsedSeconds ??
          Math.round((nextScene.explorationClock?.elapsedMinutes ?? 0) * 60);
        // Uma ação padrão toma uma rodada de exploração. Primeiro passam os
        // seis segundos para todos; só então inicia a duração da magia nova.
        const advanced = current.map(h => ({
          ...h, vitals: advanceHeroVitalsGameTime(h.vitals, elapsedSeconds, nowIso, { effectiveMaxHpSnapshot: true }),
        }));
        const party = advanced.flatMap(h => {
          const placement = placements[h.heroId];
          if (!placement) return [];
          const actor = combatantFromBuild({...h.build,id:h.heroId,ownerId:h.userId},placement.position);
          applyHeroVitalsToCombatant(actor,h.vitals);
          if (placement.stance === "sleeping" && !actor.conditions.includes("sleeping")) actor.conditions.push("sleeping");
          return [actor];
        });
        let resolved;
        try {
          resolved = resolvePreparedSceneBuff({
            map:nextScene.sceneState.map, party, actorId:caster.heroId,targetId:target.heroId,
            preparedEntryId:cmd.preparedEntryId,metamagic:cmd.metamagic,
            magicVestmentTarget:cmd.magicVestmentTarget,
            energyType:cmd.energyType,
            targetWeaponId:cmd.targetWeaponId,
            magicFangMode:cmd.magicFangMode,
            spellImmunityIds:cmd.spellImmunityIds,
            seed:randomInt(1,2147483647),elapsedRounds:Math.floor((previousSeconds+elapsedSeconds)/6),
          });
        } catch (error) {
          throw new GmCampaignError(error instanceof Error ? error.message : "Pré-buff inválido.",400);
        }
        for (const h of advanced) {
          const updated = resolved.party.find(c => c.id === h.heroId);
          // Não persiste postura visual de cena como condição de combate.
          if (updated && placements[h.heroId]?.stance === "sleeping" && !h.vitals.conditions.includes("sleeping")) {
            updated.conditions=updated.conditions.filter(c=>c!=="sleeping");
          }
          const vitals = updated ? extractHeroVitals(updated, nowIso, h.vitals) : h.vitals;
          await tx.update(gmHero).set({vitals,updatedAt:now}).where(and(eq(gmHero.id,h.heroId),eq(gmHero.campaignId,campaignId)));
        }
        const clockSeconds=previousSeconds+elapsedSeconds;
        nextScene.explorationClock={
          elapsedSeconds:clockSeconds,elapsedMinutes:clockSeconds/60,
          lastAdvanceLabel:"Conjuração de buff (+6 s)",updatedAt:nowIso,
        };
        for (const event of resolved.events) {
          await appendEvent(tx,{campaignId,sessionId,visibility:"public",kind:"scene",actorUserId:userId,
            summary:event.message ?? "Conjuração de buff",payload:{heroId:caster.heroId,targetHeroId:target.heroId,eventType:event.type}});
        }
        break;
      }
      case "scene_move_hero": {
        if (sess.phase !== "scene") {
          throw new GmCampaignError("Movimento de cena só é permitido fora de combate.", 409);
        }
        if (excludedHeroIdSet.has(cmd.heroId)) {
          throw new GmCampaignError(
            "Este herói está fora da sessão atual. Reinclua-o na formação antes de movê-lo.",
            409,
          );
        }
        if (!isGm && ownHero?.heroId !== cmd.heroId) {
          throw new GmCampaignError("Você só pode mover o seu próprio herói.", 403);
        }
        nextScene.sceneState = moveSceneHero(nextScene.sceneState, cmd.heroId, cmd.position);
        nextScene = syncSceneVisionMemory(nextScene);
        break;
      }

      case "scene_set_stance": {
        if (sess.phase !== "scene") {
          throw new GmCampaignError("Postura de cena só pode mudar fora de combate.", 409);
        }
        if (excludedHeroIdSet.has(cmd.heroId)) {
          throw new GmCampaignError(
            "Este herói está fora da sessão atual. Reinclua-o na formação antes de alterar sua postura.",
            409,
          );
        }
        if (!isGm && ownHero?.heroId !== cmd.heroId) {
          throw new GmCampaignError("Você só pode alterar a postura do seu herói.", 403);
        }
        nextScene.sceneState = setHeroStance(nextScene.sceneState, cmd.heroId, cmd.stance);
        nextScene = syncSceneVisionMemory(nextScene);
        break;
      }

      case "scene_set_map": {
        if (!isGm) throw new GmCampaignError("Apenas o mestre pode trocar o mapa da cena.", 403);
        if (sess.phase !== "scene") {
          throw new GmCampaignError("Finalize ou saia do combate antes de trocar o mapa da cena.", 409);
        }
        const targetRef = normalizeMapRef(
          { mapRef: cmd.mapRef, mapPresetId: cmd.mapPresetId },
          DEFAULT_THEATER_MAP_REF,
        );
        const preservedPlanId = nextScene.planId;
        const preservedOrder = nextScene.plannedSceneOrder;
        const preservedClock = nextScene.explorationClock;
        try {
          const customResolver = await buildCustomResolverTx(tx, campaignId, targetRef);
          nextScene = buildSessionSceneState(targetRef, effectiveHeroes, randomInt(1, 2147483647), {
            customResolver,
            settings: camp.settings,
          });
          if (preservedPlanId) nextScene.planId = preservedPlanId;
          if (preservedOrder) nextScene.plannedSceneOrder = preservedOrder;
          if (preservedClock) nextScene.explorationClock = preservedClock;
        } catch (err) {
          throw new GmCampaignError(
            err instanceof MapResolutionError || err instanceof Error
              ? err.message
              : "Referência de mapa inválida.",
            400,
          );
        }
        await appendEvent(tx, {
          campaignId,
          sessionId,
          visibility: "public",
          kind: "scene",
          actorUserId: userId,
          summary: `Cena alterada para ${nextScene.sceneState.title}.`,
        });
        break;
      }

      case "scene_load_planned": {
        if (!isGm) throw new GmCampaignError("Apenas o mestre pode alternar cenas.", 403);
        if (sess.phase !== "scene") {
          throw new GmCampaignError("Encerre o combate atual antes de trocar para outra cena.", 409);
        }
        const [sceneRow] = await tx
          .select()
          .from(gmScene)
          .where(
            and(
              eq(gmScene.id, cmd.sceneId),
              eq(gmScene.campaignId, campaignId),
              isNull(gmScene.archivedAt),
            ),
          );
        if (!sceneRow) throw new GmCampaignError("Cena não encontrada nesta campanha.", 404);
        const preservedClock = nextScene.explorationClock;
        try {
          nextScene = await buildSceneFromCampaignSceneTx(
            tx,
            campaignId,
            sceneRow,
            effectiveHeroes,
            camp.settings,
            {
              planId: nextScene.planId,
              plannedSceneOrder: nextScene.plannedSceneOrder,
            },
          );
          if (preservedClock) nextScene.explorationClock = preservedClock;
        } catch (err) {
          throw new GmCampaignError(
            err instanceof Error ? err.message : "Erro ao carregar cena.",
            400,
          );
        }
        await tx
          .update(gmScene)
          .set({ status: "played", updatedAt: now })
          .where(eq(gmScene.id, sceneRow.id));
        const descSnippet = sceneRow.data.publicDescription?.trim();
        await appendEvent(tx, {
          campaignId,
          sessionId,
          visibility: "public",
          kind: "scene",
          actorUserId: userId,
          summary: descSnippet
            ? `Nova cena: ${sceneRow.title} — ${descSnippet.slice(0, 280)}`
            : `Nova cena: ${sceneRow.title}.`,
        });
        break;
      }

      case "gm_spawn_unit": {
        if (!isGm) {
          throw new GmCampaignError("Apenas o mestre pode inserir NPCs ou monstros na mesa.", 403);
        }
        const creatures = await loadCreaturesMap(tx, campaignId);
        if (activeRunRow && activeRunRow.status !== "finished") {
          let spawned;
          try {
            spawned = spawnImprovisedUnitsInCombat({
              run: activeRunRow.data,
              label: cmd.label,
              source: cmd.source,
              team: cmd.team,
              position: cmd.position,
              control: cmd.control ?? "auto",
              hidden: Boolean(cmd.hidden),
              quantity: cmd.quantity ?? 1,
              notes: cmd.notes,
              creatures,
            });
          } catch (err) {
            throw new GmCampaignError(
              err instanceof Error ? err.message : "Não foi possível inserir unidade.",
              400,
            );
          }
          await tx
            .update(gmEncounterRun)
            .set({ data: spawned.run, updatedAt: now })
            .where(eq(gmEncounterRun.id, activeRunRow.id));
          extraReceipt = { summary: spawned.summary, spawnedIds: spawned.spawnedIds };
          await appendEvent(tx, {
            campaignId,
            sessionId,
            visibility: cmd.hidden ? "gm-secret" : "public",
            kind: "combat",
            actorUserId: userId,
            summary: spawned.summary,
          });
        } else {
          let spawned;
          try {
            spawned = spawnImprovisedNpcsInScene({
              scene: nextScene,
              label: cmd.label,
              source: cmd.source,
              team: cmd.team,
              position: cmd.position,
              hidden: Boolean(cmd.hidden),
              quantity: cmd.quantity ?? 1,
              notes: cmd.notes,
              creatures,
            });
          } catch (err) {
            throw new GmCampaignError(
              err instanceof Error ? err.message : "Não foi possível inserir NPC na cena.",
              400,
            );
          }
          nextScene = spawned.scene;
          extraReceipt = { summary: spawned.summary, spawnedIds: spawned.spawnedIds };
          await appendEvent(tx, {
            campaignId,
            sessionId,
            visibility: cmd.hidden ? "gm-secret" : "public",
            kind: "scene",
            actorUserId: userId,
            summary: spawned.summary,
          });
        }
        break;
      }

      case "gm_scene_npc_action": {
        if (!isGm) throw new GmCampaignError("Apenas o mestre controla NPCs da cena.", 403);
        const list = [...(nextScene.sceneNpcs ?? [])];
        const idx = list.findIndex((n) => n.id === cmd.npcTokenId);
        if (idx < 0) throw new GmCampaignError("Token de NPC não encontrado na cena.", 404);
        const target = list[idx]!;
        let summary = "";
        if (cmd.action === "remove") {
          list.splice(idx, 1);
          summary = `${target.name} saiu da cena.`;
        } else if (cmd.action === "toggle_hidden") {
          target.hidden = !target.hidden;
          summary = target.hidden
            ? `[Mestre] ${target.name} foi ocultado da cena.`
            : `${target.name} tornou-se visível na cena!`;
        } else if (cmd.action === "move" && cmd.position) {
          target.position = { ...cmd.position };
          summary = `${target.name} moveu-se para (${cmd.position.x}, ${cmd.position.y}).`;
        }
        nextScene.sceneNpcs = list;
        if (summary) {
          await appendEvent(tx, {
            campaignId,
            sessionId,
            visibility: target.hidden ? "gm-secret" : "public",
            kind: "scene",
            actorUserId: userId,
            summary,
          });
        }
        break;
      }

      case "gm_toggle_door": {
        if (!isGm) throw new GmCampaignError("Apenas o mestre interage com portas do mapa.", 403);
        let summary: string;
        try {
          if (activeRunRow && activeRunRow.status !== "finished") {
            const run = structuredClone(activeRunRow.data);
            const toggled = toggleDoorOnMapAndVisual({
              map: run.combat.map,
              customVisual: run.customVisual,
              cell: cmd.cell,
              targetState: cmd.state,
            });
            run.combat.map = toggled.map;
            run.customVisual = toggled.customVisual;
            const synced = syncRunVisionMemory(run);
            summary = toggled.summary;
            await tx
              .update(gmEncounterRun)
              .set({ data: synced, updatedAt: now })
              .where(eq(gmEncounterRun.id, activeRunRow.id));
          } else {
            const toggled = toggleDoorOnMapAndVisual({
              map: nextScene.sceneState.map,
              customVisual: nextScene.customVisual,
              cell: cmd.cell,
              targetState: cmd.state,
            });
            nextScene.sceneState.map = toggled.map;
            nextScene.customVisual = toggled.customVisual;
            nextScene = syncSceneVisionMemory(nextScene);
            summary = toggled.summary;
          }
        } catch (err) {
          throw new GmCampaignError(
            err instanceof Error ? err.message : "Erro ao alternar porta.",
            400,
          );
        }
        extraReceipt = { summary };
        await appendEvent(tx, {
          campaignId,
          sessionId,
          visibility: "public",
          kind: "scene",
          actorUserId: userId,
          summary,
        });
        break;
      }

      case "gm_scene_trap_action": {
        if (!isGm) throw new GmCampaignError("Apenas o mestre controla armadilhas.", 403);
        const traps = [...(nextScene.sceneTraps ?? [])];
        const trap = traps.find((t) => t.id === cmd.trapId);
        if (!trap) throw new GmCampaignError("Armadilha não encontrada nesta cena.", 404);
        let summary = "";
        let trapCheckOutcome: unknown;
        if (cmd.action === "reveal") {
          trap.hidden = false;
          summary = `Perigo detectado: ${trap.name}${trap.cell ? ` em (${trap.cell})` : ""}!`;
        } else if (cmd.action === "reset") {
          trap.triggered = false;
          summary = `[Mestre] Armadilha "${trap.name}" rearmada.`;
        } else {
          trap.hidden = false;
          trap.triggered = true;
          summary = `Armadilha disparada: ${trap.name} (${trap.damageOrEffect})!`;
          if (cmd.targetHeroId) {
            const lower = trap.saveOrSkill.toLowerCase();
            const saveType: SaveType = lower.includes("fort")
              ? "fort"
              : lower.includes("vont") || lower.includes("will")
                ? "will"
                : "ref";
            const dcMatch = /cd\s*(\d+)/i.exec(trap.saveOrSkill);
            const dc = dcMatch ? Number(dcMatch[1]) : trap.detectionDc;
            const timerMode = camp.settings?.rollTimerMode ?? "timed-10s";
            const trapReq: GmPendingCheckRequest = {
              id: `req-trap-${randomUUID().slice(0, 8)}`,
              mode: "save",
              saveType,
              dc,
              showDcToPlayers: !camp.settings?.hideSaveDcFromPlayers,
              label: trap.name,
              targetHeroIds: [cmd.targetHeroId],
              fulfilledHeroIds: [],
              createdAt: nowIso,
              deadlineAtMs:
                timerMode === "timed-10s" ? nowMs + DEFAULT_INTERACTIVE_ROLL_TIMEOUT_MS : null,
              sourceKind: "trap",
            };
            nextScene.pendingCheckRequests = [
              ...(nextScene.pendingCheckRequests ?? []),
              trapReq,
            ].slice(-10);
            const heroName =
              heroes.find((h) => h.heroId === cmd.targetHeroId)?.build.name ?? cmd.targetHeroId;
            const saveLabel =
              saveType === "fort" ? "Fortitude" : saveType === "will" ? "Vontade" : "Reflexos";
            summary = `${summary} ${heroName} deve rolar ${saveLabel} para escapar!`;
            trapCheckOutcome = { requestId: trapReq.id, pending: true };
          }
        }
        nextScene.sceneTraps = traps;
        extraReceipt = { summary, ...(trapCheckOutcome ? { check: trapCheckOutcome } : {}) };
        await appendEvent(tx, {
          campaignId,
          sessionId,
          visibility: cmd.action === "reset" ? "gm-secret" : "public",
          kind: "check",
          actorUserId: userId,
          summary,
          ...(trapCheckOutcome ? { payload: { check: trapCheckOutcome } } : {}),
        });
        break;
      }

      case "gm_scene_clue_reveal": {
        if (!isGm) throw new GmCampaignError("Apenas o mestre revela pistas.", 403);
        const clues = [...(nextScene.sceneClues ?? [])];
        const clue = clues.find((c) => c.id === cmd.clueId);
        if (!clue) throw new GmCampaignError("Pista não encontrada nesta cena.", 404);
        clue.revealed = cmd.revealed;
        nextScene.sceneClues = clues;
        await appendEvent(tx, {
          campaignId,
          sessionId,
          visibility: cmd.revealed ? "public" : "gm-secret",
          kind: "scene",
          actorUserId: userId,
          summary: cmd.revealed
            ? `Pista revelada — ${clue.title}: ${clue.text}`
            : `[Mestre] Pista "${clue.title}" ocultada novamente.`,
        });
        break;
      }

      case "scene_alert_party": {
        if (!isGm) throw new GmCampaignError("Apenas o mestre pode alertar o grupo.", 403);
        nextScene.sceneState = alertCampParty(nextScene.sceneState);
        nextScene = syncSceneVisionMemory(nextScene);
        await appendEvent(tx, {
          campaignId,
          sessionId,
          visibility: "public",
          kind: "scene",
          actorUserId: userId,
          summary: "O grupo foi acordado e colocado em alerta.",
        });
        break;
      }

      case "soundboard_set_loops": {
        if (!isGm) throw new GmCampaignError("Apenas o mestre controla a atmosfera sonora.", 403);
        nextScene.activeAmbientLoops = cmd.loops;
        if (cmd.volume !== undefined) nextScene.ambientVolume = cmd.volume;
        break;
      }

      case "session_set_music": {
        if (!isGm) {
          throw new GmCampaignError(
            "Apenas o mestre pode silenciar ou alterar a trilha musical da sessão.",
            403,
          );
        }
        const prevMuted = Boolean(nextScene.musicMutedForAll);
        const nextMuted =
          cmd.musicMutedForAll !== undefined ? cmd.musicMutedForAll : prevMuted;
        const prevPreset = resolveSafeMusicSessionPreset(nextScene.musicPreset);
        const nextPreset =
          cmd.musicPreset !== undefined ? cmd.musicPreset : prevPreset;

        nextScene.musicMutedForAll = nextMuted;
        nextScene.musicPreset = nextPreset;

        const parts: string[] = [];
        if (cmd.musicMutedForAll !== undefined && nextMuted !== prevMuted) {
          parts.push(
            nextMuted
              ? "Música silenciada pelo Mestre nesta sessão."
              : "Música reativada pelo Mestre nesta sessão.",
          );
        }
        if (cmd.musicPreset !== undefined && nextPreset !== prevPreset) {
          parts.push(`Preset público da trilha ajustado para ${nextPreset}.`);
        }
        if (parts.length > 0) {
          await appendEvent(tx, {
            campaignId,
            sessionId,
            visibility: "public",
            kind: "system",
            actorUserId: userId,
            summary: parts.join(" "),
            payload: {
              musicMutedForAll: nextMuted,
              musicPreset: nextPreset,
            },
          });
        }
        break;
      }

      case "soundboard_fire_cue": {
        if (!isGm) throw new GmCampaignError("Apenas o mestre dispara estímulos da cena.", 403);
        const spec = cmd.soundId
          ? buildSoundCueSpec(cmd.soundId, {
              origin: cmd.origin,
              audience: cmd.audience,
              dcOverride: cmd.dcOverride,
            })
          : cmd.cueId ?? null;
        if (!spec) throw new GmCampaignError("Estímulo ou som não encontrado.", 400);
        const fired = fireSceneCue(nextScene.sceneState, spec, nowMs, {
          audience: cmd.audience,
          originOverride: cmd.origin,
          opacityOverride: cmd.opacityOverride,
        });
        if (!fired.record) throw new GmCampaignError("Não foi possível disparar o estímulo.", 400);
        nextScene.sceneState = fired.state;
        await appendEvent(tx, {
          campaignId,
          sessionId,
          visibility: "gm-secret",
          kind: "cue",
          actorUserId: userId,
          summary: `[Soundboard] ${fired.record.spec.labelInternal} (${cmd.fireMode === "perception" ? "estímulo de percepção" : "impacto/clima"})`,
          payload: {
            cueOccurrenceId: fired.record.cueOccurrenceId,
            eligibleCount: fired.record.eligibleHeroIds.length,
          },
        });
        break;
      }

      case "scene_declare_perceived": {
        const targetHeroId = isGm ? cmd.heroId : ownHero?.heroId;
        if (!targetHeroId) {
          throw new GmCampaignError("Herói não vinculado à mesa.", 400);
        }
        const res = declarePerceived(
          nextScene.sceneState,
          {
            heroId: targetHeroId,
            clickedPos: cmd.clickedPos,
            source: "hud_button",
          },
          nowMs,
        );
        nextScene.sceneState = res.state;
        const activeCueRecord = nextScene.sceneState.activeCue;
        const quizChoices =
          res.matched && activeCueRecord
            ? buildPerceptionQuizChoices(activeCueRecord, nextScene.sceneState.seed)
            : [];
        extraReceipt = {
          matched: res.matched,
          message: res.message,
          ...(res.matched && activeCueRecord
            ? {
                cueOccurrenceId: activeCueRecord.cueOccurrenceId,
                quizChoices,
              }
            : {}),
        };
        if (res.matched) {
          await appendEvent(tx, {
            campaignId,
            sessionId,
            visibility: "actor-private",
            audienceUserIds: [userId],
            kind: "cue",
            actorUserId: userId,
            summary: `${ownHero?.build.name ?? "Herói"} notou um indício na cena.`,
          });
        }
        break;
      }

      case "scene_resolve_perception": {
        if (!isGm && ownHero?.heroId !== cmd.heroId) {
          throw new GmCampaignError("Você só pode rolar percepção pelo seu próprio herói.", 403);
        }
        const resolved = resolveScenePerceptionCheck(
          nextScene.sceneState,
          {
            heroId: cmd.heroId,
            skillId: cmd.skillId,
            cueOccurrenceId: cmd.cueOccurrenceId,
            dcOverride: isGm ? cmd.dcOverride : undefined,
          },
          nowMs,
        );
        if (resolved.error || !resolved.check) {
          throw new GmCampaignError(resolved.error ?? "Não foi possível resolver o teste.", 400);
        }
        nextScene.sceneState = resolved.state;
        extraReceipt = { check: resolved.check };
        await appendEvent(tx, {
          campaignId,
          sessionId,
          visibility: "public",
          kind: "check",
          actorUserId: userId,
          summary: `${resolved.check.heroName} rolou ${resolved.check.skillName}: ${resolved.check.total} (${resolved.check.success ? "Sucesso" : "Falha"})`,
          payload: { check: resolved.check },
        });
        break;
      }

      case "start_encounter": {
        if (!isGm) throw new GmCampaignError("Apenas o mestre pode iniciar iniciativa.", 403);
        const [revRow] = await tx
          .select()
          .from(gmEncounterRevision)
          .where(
            and(
              eq(gmEncounterRevision.id, cmd.revisionId),
              eq(gmEncounterRevision.campaignId, campaignId),
            ),
          );
        if (!revRow) {
          throw new GmCampaignError("Revisão publicada do encontro não encontrada.", 404);
        }
        if (heroes.length === 0) {
          throw new GmCampaignError(
            "Convide ao menos um jogador com herói vinculado antes de iniciar o encontro.",
            400,
          );
        }
        if (effectiveHeroes.length === 0) {
          throw new GmCampaignError(
            "Todos os heróis estão marcados como fora da sessão. Reinclua ao menos um herói antes de iniciar o encontro.",
            400,
          );
        }
        const excludedIds = excludedHeroes.map((h) => h.heroId);
        if (
          excludedIds.length > 0 &&
          !hasSameHeroIdSet(excludedIds, cmd.confirmExcludedHeroIds)
        ) {
          const names = excludedHeroes.map((h) => h.build.name).join(", ");
          throw new GmCampaignError(
            `Confirme a exclusão de ${names} (formação efetiva: ${effectiveHeroes.length}/${heroes.length} herói(s)) antes de iniciar o encontro.`,
            409,
            sess.revision,
            "EXCLUSION_CONFIRMATION_REQUIRED",
          );
        }
        for (const h of effectiveHeroes) {
          const resolvedEx = resolveVerifiedExceptionsForCampaignHero({
            settings: camp.settings,
            campaignId,
            ownerUserId: h.userId,
            heroId: h.heroId,
            build: h.build,
          });
          const alignErr = alignmentRestrictionForBuild(h.build, h.build.alignment, {
            approvedPrestigeAlignmentExceptions: resolvedEx.verified,
          });
          if (alignErr) {
            throw new GmCampaignError(
              `O herói "${h.build.name}" não atende à tendência exigida (${alignErr}) e precisa de exceção individual ativa do Mestre antes do combate.`,
              422,
              undefined,
              "PRESTIGE_ALIGNMENT_EXCEPTION_REQUIRED",
            );
          }
        }
        const artifactPowersByHeroId = await loadCampaignHeroArtifactPowersInTx(
          tx,
          campaignId,
          effectiveHeroes.map((h) => h.heroId),
        );
        const companions = await loadCampaignHeroCompanionsInTx(tx, campaignId, effectiveHeroes);
        // Carried Enlarge is accepted only from a finished run of this same
        // campaign; the original cast receipt and current exact D1 debt must agree.
        const verifiedEnlargeCarry=await loadVerifiedEnlargeCarryForHeroesTx(tx,campaignId,effectiveHeroes);
        const runData = startEncounterFromRevision({
          revisionId: revRow.id,
          revision: revRow.data,
          heroes: effectiveHeroes,
          companions,
          verifiedEnlargeCarry,
          seed: cmd.seed ?? randomInt(1, 2147483647),
          currentScene: nextScene,
          fromCurrentScene: cmd.fromCurrentScene,
          settings: camp.settings,
          artifactPowersByHeroId,
          interactiveRolls: {
            enabled: true,
            defaultTimeoutMs: DEFAULT_INTERACTIVE_ROLL_TIMEOUT_MS,
            timerMode: camp.settings?.rollTimerMode ?? "timed-10s",
            nowMs,
            encounterId: revRow.encounterId,
            sessionId,
            hideSaveDcFromPlayers: camp.settings?.hideSaveDcFromPlayers === true,
          },
        });
        const runId = randomUUID();
        // Paid carry uses only a finished source run, never the client or an unverified effect.
        const alignSourceIds=[...new Set(effectiveHeroes.flatMap(h=>(h.vitals.activeEffects??[]).flatMap(e=>{
          const id=e.mesaAlignWeaponCarry?.sourceRunId;return id&&/^[0-9a-f-]{36}$/i.test(id)?[id]:[];
        })))];
        const alignSources=alignSourceIds.length?await tx.select().from(gmEncounterRun).where(and(eq(gmEncounterRun.campaignId,campaignId),eq(gmEncounterRun.status,"finished"),inArray(gmEncounterRun.id,alignSourceIds))):[];
        const verifiedAlign:Record<string,string[]>={};
        for(const h of effectiveHeroes)for(const e of h.vitals.activeEffects??[]){
          if(verifyMesaAlignCarry(campaignId,h,e,alignSources.find(r=>r.id===e.mesaAlignWeaponCarry?.sourceRunId))) (verifiedAlign[h.heroId]??=[]).push(e.id);
        }
        if(cmd.alignWeaponPilot&&(!isMesaAlignWeaponPilotEnabled()||!isR4PublicScene(runData)))throw new GmCampaignError("Piloto Alinhar Arma exige cena pública homologável.",403);
        if(cmd.alignWeaponPilot||Object.keys(verifiedAlign).length)configureMesaAlignWeapon(runData,effectiveHeroes,runId,Boolean(cmd.alignWeaponPilot),verifiedAlign);
        if (cmd.majorCloakPilot) {
          if (!isMesaMajorCloakPilotEnabled()) throw new GmCampaignError("Piloto do manto indisponível.",403);
          const priorRuns=await tx.select({id:gmEncounterRun.id,status:gmEncounterRun.status,data:gmEncounterRun.data})
            .from(gmEncounterRun).where(and(eq(gmEncounterRun.campaignId,campaignId),
              sql`${gmEncounterRun.data}->'combat'->'roundItemContext' is not null`));
          try {
            const context=createMesaMajorCloakContext({campaignId,runId,combat:runData.combat,priorRuns});
            if (!context) throw new Error("Nenhuma instância de manto elegível no grupo.");
            runData.combat.roundItemContext=context;
          } catch (error) {
            throw new GmCampaignError(error instanceof Error?error.message:"Reserva do manto indisponível.",409);
          }
        }
        const r4Origins=captureR4Origins(runData,heroes,{campaignId,sessionId,runId,revision:sess.revision+1});
        if(r4Origins.length)runData.r4CapturedOrigins=r4Origins;
        const snaOrigins=captureSnaMesaOrigins(runData,heroes,{campaignId,sessionId,runId,revision:sess.revision+1});
        if(snaOrigins&&(snaOrigins.origins.length||snaOrigins.expandedOrigins?.length))runData.snaHost=snaOrigins;
        const enlargeOrigins=captureArcaneEnlargeSelfOrigins(runData,effectiveHeroes,{campaignId,sessionId,runId,revision:sess.revision+1});
        if(enlargeOrigins.length)runData.enlargeSelfCapturedOrigins=enlargeOrigins;
        await tx.insert(gmEncounterRun).values({
          id: runId,
          campaignId,
          sessionId,
          encounterId: revRow.encounterId,
          revisionId: revRow.id,
          status: "active",
          data: runData,
          createdAt: now,
          updatedAt: now,
        });
        nextActiveRunId = runId;
        nextPhase = "combat";
        nextPausedReason = null;

        // Revalida política, consentimento e presença para criar lease por encontro
        // para heróis em ausência total com cobertura autorizada (`absent_covered`).
        const createdCoverageLeaseIds: string[] = [];
        const skippedCoverageNotices: string[] = [];
        if (coveredHeroes.length > 0) {
          const campaignPolicy = normalizeCampaignAbsencePolicy(
            camp.settings?.absenceControlPolicy,
          );
          const ownerMemberRows = await tx
            .select()
            .from(gmMember)
            .where(
              and(
                eq(gmMember.campaignId, campaignId),
                inArray(
                  gmMember.userId,
                  coveredHeroes.map((h) => h.userId),
                ),
                eq(gmMember.status, "active"),
              ),
            );
          const ownerMemberByUserId = new Map(ownerMemberRows.map((m) => [m.userId, m]));

          for (const coveredHero of coveredHeroes) {
            const part = participationMap.get(coveredHero.heroId);
            const ownerRow = ownerMemberByUserId.get(coveredHero.userId);
            if (!part || part.mode !== "absent_covered" || !part.coverageController || !ownerRow) {
              continue;
            }
            const leaseResult = await createSessionTotalAbsenceLeaseTx(tx, {
              campaignId,
              sessionId,
              sessionOpenedAt: sess.openedAt,
              encounterRunId: runId,
              gmUserId: userId,
              heroId: coveredHero.heroId,
              heroName: coveredHero.build.name,
              ownerUserId: coveredHero.userId,
              ownerAlias: ownerRow.alias,
              campaignPolicy,
              ownerPref: normalizeMemberAbsencePreference(ownerRow.absencePreference),
              controller: part.coverageController,
              aiTactic: part.coverageAiTactic,
              allowedResources: part.coverageAllowedResources,
              reason: part.reason,
              startRound: runData.combat.round,
              startTurnIndex: runData.combat.turnIndex,
              now,
            });
            if (leaseResult.ok) {
              createdCoverageLeaseIds.push(leaseResult.lease.id);
            } else {
              skippedCoverageNotices.push(`${coveredHero.build.name}: ${leaseResult.message}`);
              await appendEvent(tx, {
                campaignId,
                sessionId,
                visibility: "public",
                kind: "system",
                actorUserId: userId,
                summary: `Cobertura automática não ativada para ${coveredHero.build.name} neste encontro: ${leaseResult.message}`,
                payload: {
                  source: "session_participation",
                  event: "session_coverage_skipped",
                  gmHeroId: coveredHero.heroId,
                  code: leaseResult.code,
                },
              });
            }
          }
        }

        const effectiveDifficulty = evaluateEncounterDifficulty(
          revRow.data.draft,
          effectiveHeroes.map((h) => ({ ...h.build, id: h.heroId, ownerId: h.userId })),
          revRow.data.creatureSnapshots,
          revRow.data.map,
        );
        extraReceipt = {
          runId,
          effectiveHeroIds: effectiveHeroes.map((h) => h.heroId),
          excludedHeroIds: excludedIds,
          createdCoverageLeaseIds,
          ...(skippedCoverageNotices.length > 0 ? { skippedCoverageNotices } : {}),
          effectiveDifficulty: {
            partyCount: effectiveDifficulty.partyCount,
            rating: effectiveDifficulty.rating,
            ratingLabel: effectiveDifficulty.ratingLabel,
            visibleEl: effectiveDifficulty.visibleEl,
            totalEl: effectiveDifficulty.totalEl,
          },
        };

        const excludedSuffix =
          excludedHeroes.length > 0
            ? ` (fora deste encontro: ${excludedHeroes.map((h) => h.build.name).join(", ")}; dificuldade efetiva: ${effectiveDifficulty.ratingLabel})`
            : "";
        await appendEvent(tx, {
          campaignId,
          sessionId,
          visibility: "public",
          kind: "combat",
          actorUserId: userId,
          summary: `Encontro "${runData.title}" iniciado com ${effectiveHeroes.length} herói(s)${excludedSuffix}! Aguardando rolagens de iniciativa.`,
          payload: {
            encounterRunId: runId,
            effectiveHeroIds: effectiveHeroes.map((h) => h.heroId),
            excludedHeroIds: excludedIds,
            createdCoverageLeaseIds,
          },
        });
        break;
      }

      case "combat_action": {
        if (sess.phase !== "combat" || !activeRunRow) {
          throw new GmCampaignError("Não há combate ativo no momento.", 409);
        }
        const run = structuredClone(activeRunRow.data);
        const action = cmd.action as unknown as CombatAction;
        if (!action || typeof action !== "object" || typeof action.type !== "string") {
          throw new GmCampaignError("Ação de combate inválida.", 400);
        }
        const tamperedAction = detectTamperedCombatActionPayload(action);
        if (tamperedAction) {
          throw new GmCampaignError(tamperedAction, 400);
        }

        // Resolução de rolagens interativas pendentes (P0/P1/P2/P3/P4)
        if (action.type === "resolve-roll" || action.type === "resolve-rolls-batch") {
          const tampered = detectTamperedRollPayload(action);
          if (tampered) throw new GmCampaignError(tampered, 400);
          const ir = run.combat.interactiveRolls;
          if (!ir?.enabled) {
            throw new GmCampaignError("Rolagens interativas não estão ativas neste encontro.", 400);
          }
          const reqIds =
            action.type === "resolve-rolls-batch"
              ? Array.from(new Set(action.rollRequestIds ?? []))
              : action.rollRequestId
                ? [action.rollRequestId]
                : [];
          if (reqIds.length === 0) {
            throw new GmCampaignError("Informe o identificador do pedido de rolagem.", 400);
          }

          const runLeases = await loadActivePcLeasesForRunTx(
            tx,
            { campaignId, sessionId: sess.id, encounterRunId: activeRunRow.id },
            { forUpdate: true },
          );
          const peerLeasesForRolls = await loadActivePeerLeasesForSessionTx(
            tx,
            { campaignId, sessionId: sess.id, activeRunId: activeRunRow.id, nowMs },
            { forUpdate: true },
          );
          let resolvedSource: "manual" | "delegated" = "manual";
          let anyPending = false;
          for (const reqId of reqIds) {
            const lookup = findRollRequest(ir, reqId);
            if (!lookup) {
              throw new GmCampaignError("Pedido de rolagem não encontrado.", 404);
            }
            const actorUnit = run.combat.combatants.find((c) => c.id === lookup.request.actorId);
            const activeLease = runLeases.find(
              (l) =>
                l.combatantId === lookup.request.actorId &&
                l.status === "active" &&
                l.expiresAtMs > nowMs &&
                (!actorUnit?.ownerId || l.ownerUserId === actorUnit.ownerId),
            );
            const activePeerRollLease = peerLeasesForRolls.find(
              (l) => l.combatantId === lookup.request.actorId,
            );
            if(lookup.request.continuation.kind==="enlarge-self-concentration"&&(isGm||activeLease||activePeerRollLease||activeDelegation||lookup.request.authorizedOwnerUserId!==userId))throw new GmCampaignError("A concentração pertence ao jogador autorizado.",403);
            if (!isGm && activePeerRollLease) {
              const peerRollAuth = authorizePeerDelegatedRollResolution({
                featureEnabled: isGmPeerDelegationEnabled(),
                encounterRunId: activeRunRow.id,
                nowMs,
                request: lookup.request,
                actorCombatant: actorUnit,
                requesterUserId: userId,
                requesterRole: member.role,
                activePeerLease: activePeerRollLease,
                hasOtherActiveTemporaryController: Boolean(activeLease),
              });
              if (!peerRollAuth.ok) {
                throw new GmCampaignError(
                  peerRollAuth.error,
                  peerRollAuth.status,
                  peerRollAuth.status === 409 ? sess.revision : undefined,
                );
              }
              if (peerRollAuth.source === "delegated") resolvedSource = "delegated";
            } else {
              const auth = authorizeRollResolution({
                request: lookup.request,
                actorCombatant: actorUnit,
                requesterRole: isGm ? "gm" : "player",
                requesterUserId: userId,
                activeLeaseController:
                  activeLease?.controller === "gm_manual" ||
                  activeLease?.controller === "game_ai"
                    ? activeLease.controller
                    : null,
                liveUnitControl: run.unitControl[lookup.request.actorId] ?? (actorUnit?.gmNpcClass ? undefined : "auto"),
              });
              if (!auth.ok) {
                throw new GmCampaignError(auth.error, auth.status);
              }
              if (auth.source === "delegated") resolvedSource = "delegated";
            }
            if (lookup.isPending) {
              if (
                action.expectedRollVersion !== undefined &&
                lookup.request.version !== action.expectedRollVersion
              ) {
                throw new GmCampaignError(
                  "Pedido de rolagem desatualizado.",
                  409,
                  sess.revision,
                );
              }
              if (nowMs < lookup.request.availableAtMs) {
                throw new GmCampaignError(
                  "A janela de rolagem ainda não está disponível.",
                  409,
                  sess.revision,
                );
              }
              anyPending = true;
            }
          }

          if (anyPending) {
            const prevLogLen = run.combat.log.length;
            try {
              run.combat = await applySnaOrNormal(run, action, {
                ...combatApplyOpts(run),
                ...(run.combat.interactiveRolls?.pendingR4Cast&&isR4PublicScene(run)?{r4HostContext:{sessionId,runId:activeRunRow.id,currentRevision:sess.revision,nextRevision:sess.revision+1}}:{}),
                rollResolutionSource: resolvedSource,
                rollResolvedByUserId: userId,
                nowMs,
              });
            } catch (err) {
              throw new GmCampaignError(
                err instanceof Error ? err.message : "Erro ao resolver rolagem.",
                400,
              );
            }
            safeSnaPublicState(run);
            const syncedRun = syncRunAooClock(syncRunVisionMemory(run), camp.settings, now);
            await tx
              .update(gmEncounterRun)
              .set({ data: syncedRun, updatedAt: now })
              .where(eq(gmEncounterRun.id, activeRunRow.id));
            await syncCombatHeroVitals(tx, campaignId, syncedRun, nowIso);
            const newEvents = syncedRun.combat.log.slice(prevLogLen);
            for (const ev of newEvents) {
              await appendEvent(tx, {
                campaignId,
                sessionId,
                visibility: "public",
                kind: "combat",
                actorUserId: userId,
                summary: ev.message,
                payload: buildCombatRollEventPayload(ev, syncedRun.combat, {
                  resolutionSource: ev.resolutionSource ?? resolvedSource,
                }),
              });
            }
          }
          break;
        }

        if (hasBlockingPendingRolls(run.combat)) {
          throw new GmCampaignError(
            "Há uma rolagem pendente aguardando resolução dos jogadores antes de continuar o combate.",
            409,
          );
        }
        if (action.gmAuthorizePcMentalControl && !isGm) {
          throw new GmCampaignError(
            "Apenas o Mestre pode autorizar arbitragem explícita de controle mental sobre personagem jogador (PC).",
            403,
          );
        }
        const explicitGmPcMentalAuth = Boolean(isGm && action.gmAuthorizePcMentalControl);
        // A resolução parcial atual depende de todos os mortos-vivos afetáveis.
        // Recuse antes de qualquer consulta de legalidade, sem inspecionar alvos ocultos.
        if (!isGm && (action.type === "turn-undead" || action.type === "greater-turn-undead") && run.vision?.enabled && run.vision.mode !== "off") {
          throw new GmCampaignError("Expulsão automática parcial indisponível com visão limitada; solicite ao Mestre.", 403);
        }

        let activePcLease: Awaited<ReturnType<typeof loadActivePcLeasesForRunTx>>[number] | null = null;
        let usedPeerLease: PeerDelegationLeaseRecord | null = null;
        let authz: ReturnType<typeof assertCombatActionAuthorized> | null = null;
        let targetCombatantForAuthz: (typeof run.combat.combatants)[number] | undefined;

        if (run.combat.pendingHellfireShield) {
          const defender = run.combat.combatants.find(
            (c) => c.id === run.combat.pendingHellfireShield!.defenderId,
          );
          if (!defender) throw new GmCampaignError("Reator de Escudo Infernal inválido.", 400);
          if (isGm) {
            if (defender.ownerId && defender.team === "party") {
              throw new GmCampaignError(
                "Aguardando a decisão explícita de Escudo Infernal do jogador dono do herói.",
                403,
              );
            }
          } else if (defender.ownerId !== userId) {
            throw new GmCampaignError("Esta reação de Escudo Infernal pertence a outro jogador.", 403);
          }
          if (action.actorId !== defender.id) {
            throw new GmCampaignError("Ator da reação não corresponde ao Escudo Infernal pendente.", 400);
          }
          if (
            action.type !== "hellfire-shield-react" &&
            action.type !== "decline-hellfire-shield"
          ) {
            throw new GmCampaignError(
              "Resolva primeiro a reação pendente de Escudo Infernal (ativar ou recusar).",
              400,
            );
          }
          targetCombatantForAuthz = defender;
        } else {
          const targetIdForAuthz = run.combat.pendingAoo
            ? run.combat.pendingAoo.reactorId
            : currentActor(run.combat).id;
          targetCombatantForAuthz = run.combat.combatants.find(
            (c) => c.id === targetIdForAuthz,
          );

          let ownerMemberCtx:
            | {
                userId: string;
                status: "active" | "revoked";
                presenceState: "online" | "absent" | "indeterminate";
                absencePreference: ReturnType<typeof normalizeMemberAbsencePreference>;
              }
            | null = null;

          if (targetCombatantForAuthz?.team === "party" && targetCombatantForAuthz.ownerId) {
            const [ownerRow] = await tx
              .select()
              .from(gmMember)
              .where(
                and(
                  eq(gmMember.campaignId, campaignId),
                  eq(gmMember.userId, targetCombatantForAuthz.ownerId),
                ),
              );
            const presenceMap = await loadSessionPresenceMapTx(tx, {
              campaignId,
              sessionId: sess.id,
              sessionOpenedAt: sess.openedAt,
              memberUserIds: [targetCombatantForAuthz.ownerId],
              nowMs,
            });
            ownerMemberCtx = ownerRow
              ? {
                  userId: ownerRow.userId,
                  status: ownerRow.status,
                  presenceState: presenceMap.get(ownerRow.userId) ?? "indeterminate",
                  absencePreference: normalizeMemberAbsencePreference(ownerRow.absencePreference),
                }
              : null;
            const runLeases = await loadActivePcLeasesForRunTx(
              tx,
              {
                campaignId,
                sessionId: sess.id,
                encounterRunId: activeRunRow.id,
              },
              { forUpdate: true },
            );
            activePcLease =
              runLeases.find((l) => l.combatantId === targetCombatantForAuthz!.id) ?? null;
          }

          const sessionPeerLeases =
            targetCombatantForAuthz?.team === "party" && targetCombatantForAuthz.ownerId
              ? await loadActivePeerLeasesForSessionTx(
                  tx,
                  {
                    campaignId,
                    sessionId: sess.id,
                    activeRunId: activeRunRow.id,
                    nowMs,
                  },
                  { forUpdate: true },
                )
              : [];
          const activePeerLease = targetCombatantForAuthz
            ? (sessionPeerLeases.find((l) => l.combatantId === targetCombatantForAuthz!.id) ??
              null)
            : null;

          if (!isGm && activePeerLease) {
            const peerAuthz = assertPeerDelegatedCombatActionAuthorized({
              featureEnabled: isGmPeerDelegationEnabled(),
              campaignId,
              sessionId: sess.id,
              sessionPhase: sess.phase,
              encounterRunId: activeRunRow.id,
              combat: run.combat,
              nowMs,
              requesterUserId: userId,
              requesterRole: member.role,
              ownerMember: ownerMemberCtx
                ? { userId: ownerMemberCtx.userId, status: ownerMemberCtx.status }
                : null,
              requesterMember: {
                userId,
                role: member.role,
                status: member.status,
              },
              activePeerLease,
              hasOtherActiveTemporaryController: Boolean(activePcLease),
              actingAsCombatantId: targetCombatantForAuthz!.id,
              action,
            });
            if (!peerAuthz.authorized) {
              throw new GmCampaignError(
                peerAuthz.message,
                peerAuthz.status,
                peerAuthz.status === 409 ? sess.revision : undefined,
              );
            }
            if (peerAuthz.mode === "peer_delegate") {
              usedPeerLease = peerAuthz.lease ?? null;
            }
          } else {
            authz = assertCombatActionAuthorized({
              featureEnabled: isGmPcTemporaryControlEnabled(),
              campaignId,
              sessionId: sess.id,
              sessionPhase: sess.phase,
              encounterRunId: activeRunRow.id,
              combat: run.combat,
              nowMs,
              requesterUserId: userId,
              requesterRole: member.role,
              campaignAbsencePolicy: normalizeCampaignAbsencePolicy(
                camp.settings?.absenceControlPolicy,
              ),
              ownerMember: ownerMemberCtx,
              activeLease: activePcLease,
              action,
            });

            if (!authz.authorized) {
              throw new GmCampaignError(
                authz.message,
                authz.status,
                authz.status === 409 ? sess.revision : undefined,
              );
            }

            // Se o dono agiu diretamente enquanto uma lease ainda constava ativa, revoga atomicamente.
            if (authz.mode === "owner" && authz.shouldAutoRevokeLeaseId) {
              await syncStalePcLeaseStatusTx(tx, {
                leaseId: authz.shouldAutoRevokeLeaseId,
                nextStatus: "revoked",
                reason: "owner_returned",
                revokedByUserId: userId,
                now,
              });
              await appendEvent(tx, {
                campaignId,
                sessionId,
                visibility: "public",
                kind: "system",
                actorUserId: userId,
                summary: `${member.alias} retomou o controle de ${targetCombatantForAuthz?.name ?? "seu herói"} ao agir no turno.`,
                payload: {
                  source: "pc_control_lease",
                  event: "owner_returned_on_action",
                  leaseId: authz.shouldAutoRevokeLeaseId,
                },
              });
            }
          }
        }

        const alignWeaponMesaOwner=action.type==="cast"&&action.spellId==="align-weapon"&&isR4PublicScene(run)
          ?verifyMesaAlignCommand(run,activeRunRow.id,action,userId):null;
        if(action.type==="cast"&&action.spellId==="align-weapon"&&(!alignWeaponMesaOwner||isGm||usedPeerLease||authz?.mode!=="owner"))
          throw new GmCampaignError("Piloto Alinhar Arma exige comando do próprio dono em cena pública.",403);
        const majorCloakMesaOwner = action.type==="major-cloak-command"
          ? verifyMesaMajorCloakCommand({combat:run.combat,campaignId,runId:activeRunRow.id,action,
            requesterId:userId,requesterIsGm:isGm}) : null;
        if(action.type==="major-cloak-command"&&(!majorCloakMesaOwner||usedPeerLease||authz?.mode!=="owner"))
          throw new GmCampaignError("Manto exige comando do próprio dono neste encontro.",403);
        const prevRound = run.combat.round;
        const prevTurnIndex = run.combat.turnIndex;
        const wasPendingAoo = Boolean(run.combat.pendingAoo);
        const prevLogLen = run.combat.log.length;
        try {
          const applied = run.combat.temporarySummonsHost?.enginePilot
            ? {combat:await applySnaOrNormal(run,action,combatApplyOpts(run,{allowGmArbitrationOnPc:explicitGmPcMentalAuth})),bumped:false,bumpedEnemyName:undefined}
            : resolveCombatActionWithFogBump({
            combat: run.combat,
            action,
            vision: run.vision,
            enforcePerceptionValidation: !isGm,
            partyBuilds: (await loadHeroesWithMembers(tx, campaignId)).map((hero) => ({ ...hero.build, id: hero.heroId })),
            applyOpts: {...combatApplyOpts(run, { allowGmArbitrationOnPc: explicitGmPcMentalAuth }),
              ...(majorCloakMesaOwner?{majorCloakMesaOwner}:{}),
              ...(alignWeaponMesaOwner?{alignWeaponMesaOwner}:{}),
            },
          });
          run.combat = applied.combat;
          if (
            run.vision?.stealthedUnits?.[action.actorId] &&
            (action.type === "attack" ||
              action.type === "full-attack" ||
              action.type === "charge" ||
              action.type === "cast" ||
              action.type === "convert-cleric-cure" ||
              action.type === "convert-cleric-inflict" ||
              action.type === "eldritch-blast" ||
              action.type === "eldritch-glaive" ||
              action.type === "grapple-start" ||
              action.type === "grapple-pin" ||
              action.type === "grapple-hog-tie")
          ) {
            delete run.vision.stealthedUnits[action.actorId];
          }
          if (applied.bumped) {
            extraReceipt = { bumped: true, bumpedEnemyName: applied.bumpedEnemyName };
          }
        } catch (err) {
          throw new GmCampaignError(
            err instanceof Error ? err.message : "Ação ilegal de combate.",
            400,
          );
        }

        safeSnaPublicState(run);
        const syncedRun = syncRunAooClock(syncRunVisionMemory(run), camp.settings, now);
        await tx
          .update(gmEncounterRun)
          .set({ data: syncedRun, updatedAt: now })
          .where(eq(gmEncounterRun.id, activeRunRow.id));
        await syncCombatHeroVitals(tx, campaignId, syncedRun, nowIso);
        if (syncedRun.combat.status !== "active") {
          await completeActiveDelegationsInTx(tx, { encounterRunId: activeRunRow.id }, now);
          await closeActivePcLeasesTx(tx, {
            campaignId,
            sessionId,
            encounterRunId: activeRunRow.id,
            status: "completed",
            reason: "encounter_ended",
            now,
          });
          await closePeerDelegationsOnEncounterEndTx(tx, {
            campaignId,
            sessionId,
            encounterRunId: activeRunRow.id,
            now,
          });
        } else if (usedPeerLease) {
          const postPeer = evaluatePostActionPeerDelegationCompletion({
            lease: usedPeerLease,
            prevRound,
            prevTurnIndex,
            wasPendingAoo,
            nextCombat: syncedRun.combat,
          });
          if (postPeer.shouldComplete) {
            await tx
              .update(gmPeerDelegationLease)
              .set({
                status: "completed",
                terminationReason: postPeer.reason ?? "turn_ended",
                completedAt: now,
                revision: usedPeerLease.revision + 1,
                updatedAt: now,
              })
              .where(eq(gmPeerDelegationLease.id, usedPeerLease.id));
            await appendEvent(tx, {
              campaignId,
              sessionId,
              visibility: "public",
              kind: "system",
              actorUserId: userId,
              summary: `Delegação voluntária de ${usedPeerLease.heroName} para ${usedPeerLease.recipientAlias} encerrada automaticamente (${postPeer.reason === "aoo_resolved" ? "reação resolvida" : postPeer.reason === "round_limit_reached" ? "limite de rodadas" : "fim do turno"}).`,
              payload: {
                source: "peer_delegation",
                event: "completed",
                leaseId: usedPeerLease.id,
                reason: postPeer.reason ?? "turn_ended",
              },
            });
          }
        } else if (authz?.authorized && authz.mode === "pc_lease_gm_manual" && authz.lease) {
          const post = evaluatePostActionLeaseCompletion({
            lease: authz.lease,
            prevRound,
            prevTurnIndex,
            wasPendingAoo,
            nextCombat: syncedRun.combat,
          });
          if (post.shouldComplete) {
            await syncStalePcLeaseStatusTx(tx, {
              leaseId: authz.lease.id,
              nextStatus: "completed",
              reason: post.reason ?? "turn_ended",
              now,
            });
            await appendEvent(tx, {
              campaignId,
              sessionId,
              visibility: "public",
              kind: "system",
              actorUserId: userId,
              summary: `Controle temporário de ${targetCombatantForAuthz?.name ?? "herói"} encerrado automaticamente (${post.reason === "aoo_resolved" ? "reação resolvida" : post.reason === "round_limit_reached" ? "limite de rodadas" : "fim do turno"}).`,
              payload: {
                source: "pc_control_lease",
                event: "completed",
                leaseId: authz.lease.id,
                reason: post.reason ?? "turn_ended",
              },
            });
          }
        }

        const newLogs = syncedRun.combat.log.slice(prevLogLen);
        const lastLog = newLogs[newLogs.length - 1];
        const summaryLine = lastLog?.tag==="major-cloak-command"
          ? lastLog.message.replace(/ \(restam \d+ rodadas de uso diario\)\./,".") : lastLog?.message;
        if (summaryLine) {
          const tempGmLease =
            authz?.authorized && authz.mode === "pc_lease_gm_manual" ? authz.lease : null;
          const baseActorPayload = {
            ...(lastLog?.actorId ? { actorId: lastLog.actorId } : {}),
            ...(lastLog?.targetId ? { targetId: lastLog.targetId } : {}),
          };
          const peerAttribution = usedPeerLease
            ? buildPeerDelegationAttribution(usedPeerLease)
            : null;
          const mergedPayload = tempGmLease
            ? {
                ...baseActorPayload,
                controlAttribution: {
                  mode: tempGmLease.controller,
                  leaseId: tempGmLease.id,
                  combatantId: tempGmLease.combatantId,
                  ownerUserId: tempGmLease.ownerUserId,
                  actingUserId: userId,
                  actionType: action.type,
                },
              }
            : peerAttribution
              ? {
                  ...baseActorPayload,
                  controlAttribution: {
                    ...peerAttribution,
                    actionType: action.type,
                  },
                }
              : Object.keys(baseActorPayload).length > 0
                ? baseActorPayload
                : undefined;
          await appendEvent(tx, {
            campaignId,
            sessionId,
            visibility: "public",
            kind: "combat",
            actorUserId: userId,
            summary: tempGmLease
              ? `[${PC_LEASE_CONTROLLER_LABELS[tempGmLease.controller]} · ${targetCombatantForAuthz?.name ?? "Herói"}] ${summaryLine}`
              : usedPeerLease
                ? formatPeerDelegatedEventSummary({
                    heroName: usedPeerLease.heroName,
                    actingUserAlias: usedPeerLease.recipientAlias,
                    summaryLine,
                  })
                : summaryLine,
            ...(mergedPayload ? { payload: mergedPayload } : {}),
          });
        }
        break;
      }

      case "ai_step_action":
      case "ai_play_unit_turn": {
        if (!isGm) throw new GmCampaignError("Apenas o mestre pode acionar a IA.", 403);
        if (sess.phase !== "combat" || !activeRunRow) {
          throw new GmCampaignError("Não há combate ativo.", 409);
        }
        const run = structuredClone(activeRunRow.data);
        if (run.combat.pendingHellfireShield) {
          throw new GmCampaignError(
            "Resolva a reação pendente de Escudo Infernal antes de acionar a IA.",
            409,
          );
        }

        // Liveness de rolagens pendentes sob lease `game_ai` (inclusive modo narrativo sem prazo!):
        // Quando há rolagem pendente, a IA local pode resolver EXCLUSIVAMENTE rolagens de PCs ausentes
        // com lease `game_ai` ativa e válida (ou NPCs em modo "auto"), NUNCA forçando jogador presente!
        if (hasBlockingPendingRolls(run.combat)) {
          const ir = run.combat.interactiveRolls!;
          const pendingRolls = ir.pending.filter((r) => r.status === "pending");
          const targetRolls = cmd.actorId
            ? pendingRolls.filter((r) => r.actorId === cmd.actorId)
            : pendingRolls;
          if (targetRolls.length === 0) {
            throw new GmCampaignError(
              "Nenhuma rolagem pendente encontrada para este combatente.",
              409,
              sess.revision,
            );
          }

          const runLeases = await loadActivePcLeasesForRunTx(
            tx,
            {
              campaignId,
              sessionId: sess.id,
              encounterRunId: activeRunRow.id,
            },
            { forUpdate: true },
          );

          const eligibleToResolve: Array<{
            req: (typeof pendingRolls)[number];
            unit: (typeof run.combat.combatants)[number];
            lease: (typeof runLeases)[number] | null;
          }> = [];
          let firstReject: { message: string; status: number } | null = null;

          for (const req of targetRolls) {
            const unit = run.combat.combatants.find((c) => c.id === req.actorId);
            if (!unit) continue;

            if (unit.team === "party" && unit.ownerId) {
              const activeLease =
                runLeases.find(
                  (l) =>
                    l.combatantId === unit.id &&
                    l.status === "active" &&
                    l.ownerUserId === unit.ownerId,
                ) ?? null;

              const [ownerRow] = await tx
                .select()
                .from(gmMember)
                .where(
                  and(
                    eq(gmMember.campaignId, campaignId),
                    eq(gmMember.userId, unit.ownerId),
                  ),
                );
              const presenceMap = await loadSessionPresenceMapTx(tx, {
                campaignId,
                sessionId: sess.id,
                sessionOpenedAt: sess.openedAt,
                memberUserIds: [unit.ownerId],
                nowMs,
              });
              const aiAuthz = resolveActorControl({
                featureEnabled: isGmPcTemporaryControlEnabled(),
                campaignId,
                sessionId: sess.id,
                sessionPhase: sess.phase,
                encounterRunId: activeRunRow.id,
                combat: run.combat,
                nowMs,
                requesterUserId: userId,
                requesterRole: member.role,
                intent: cmd.type,
                targetCombatant: unit,
                campaignAbsencePolicy: normalizeCampaignAbsencePolicy(
                  camp.settings?.absenceControlPolicy,
                ),
                ownerMember: ownerRow
                  ? {
                      userId: ownerRow.userId,
                      status: ownerRow.status,
                      presenceState: presenceMap.get(ownerRow.userId) ?? "indeterminate",
                      absencePreference: normalizeMemberAbsencePreference(
                        ownerRow.absencePreference,
                      ),
                    }
                  : null,
                activeLease,
              });

              if (!aiAuthz.authorized || aiAuthz.mode !== "pc_lease_game_ai" || !aiAuthz.lease) {
                if (!firstReject) {
                  firstReject = {
                    message: !aiAuthz.authorized
                      ? aiAuthz.message
                      : "Aguardando rolagem do jogador dono do personagem (requer delegação ativa de IA local).",
                    status: !aiAuthz.authorized ? aiAuthz.status : 403,
                  };
                }
                continue;
              }

              const rollAuth = authorizeRollResolution({
                request: req,
                actorCombatant: unit,
                requesterRole: "game-ai-lease",
                requesterUserId: userId,
                activeLeaseController: aiAuthz.lease.controller === "game_ai" ? "game_ai" : null,
                liveUnitControl: run.unitControl[unit.id] ?? (unit.gmNpcClass ? undefined : "auto"),
              });
              if (!rollAuth.ok) {
                if (!firstReject) {
                  firstReject = { message: rollAuth.error, status: rollAuth.status };
                }
                continue;
              }
              if (nowMs < req.availableAtMs) {
                if (!firstReject) {
                  firstReject = {
                    message: "A janela de rolagem ainda não está disponível.",
                    status: 409,
                  };
                }
                continue;
              }
              eligibleToResolve.push({ req, unit, lease: aiAuthz.lease });
            } else if (!unit.ownerId && (run.unitControl[unit.id] ?? "auto") === "auto") {
              const rollAuth = authorizeRollResolution({
                request: req,
                actorCombatant: unit,
                requesterRole: "game-ai-lease",
                requesterUserId: userId,
                activeLeaseController: null,
                liveUnitControl: run.unitControl[unit.id] ?? (unit.gmNpcClass ? undefined : "auto"),
              });
              if (rollAuth.ok && nowMs >= req.availableAtMs) {
                eligibleToResolve.push({ req, unit, lease: null });
              }
            } else if (cmd.actorId && !firstReject) {
              firstReject = {
                message: "Esta unidade não está sob controle automático da IA.",
                status: 403,
              };
            }
          }

          if (eligibleToResolve.length === 0) {
            throw new GmCampaignError(
              firstReject?.message ??
                "Há rolagem(ns) pendente(s) aguardando os jogadores (nenhuma delegação ativa de IA local).",
              firstReject?.status ?? 409,
              sess.revision,
            );
          }

          const toRun = cmd.type === "ai_step_action" ? eligibleToResolve.slice(0, 1) : eligibleToResolve;
          const prevLogLen = run.combat.log.length;
          for (const item of toRun) {
            const stillPending = run.combat.interactiveRolls?.pending.some(
              (p) => p.id === item.req.id && p.status === "pending",
            );
            if (!stillPending) continue;
            run.combat = applyAction(
              run.combat,
              { type: "resolve-roll", actorId: item.unit.id, rollRequestId: item.req.id },
              {
                ...combatApplyOpts(run),
                rollResolutionSource: "delegated",
                rollResolvedByUserId: userId,
                nowMs,
              },
            );
          }

          const syncedRun = syncRunAooClock(syncRunVisionMemory(run), camp.settings, now);
          await tx
            .update(gmEncounterRun)
            .set({ data: syncedRun, updatedAt: now })
            .where(eq(gmEncounterRun.id, activeRunRow.id));
          await syncCombatHeroVitals(tx, campaignId, syncedRun, nowIso);

          if (syncedRun.combat.status !== "active") {
            await completeActiveDelegationsInTx(tx, { encounterRunId: activeRunRow.id }, now);
            await closeActivePcLeasesTx(tx, {
              campaignId,
              sessionId,
              encounterRunId: activeRunRow.id,
              status: "completed",
              reason: "encounter_ended",
              now,
            });
          }

          const newEvents = syncedRun.combat.log.slice(prevLogLen);
          const leaseByActor = new Map(
            toRun
              .filter((t) => Boolean(t.lease))
              .map((t) => [t.unit.id, { lease: t.lease!, unitName: t.unit.name }]),
          );
          for (const ev of newEvents) {
            const leaseEntry = ev.actorId ? leaseByActor.get(ev.actorId) : undefined;
            await appendEvent(tx, {
              campaignId,
              sessionId,
              visibility: "public",
              kind: "combat",
              actorUserId: userId,
              summary: leaseEntry
                ? `[${PC_LEASE_CONTROLLER_LABELS[leaseEntry.lease.controller]} · ${leaseEntry.unitName}] ${ev.message}`
                : ev.message,
              payload: buildCombatRollEventPayload(ev, syncedRun.combat, {
                resolutionSource: ev.resolutionSource ?? "delegated",
                ...(leaseEntry
                  ? {
                      controlAttribution: {
                        mode: leaseEntry.lease.controller,
                        leaseId: leaseEntry.lease.id,
                        combatantId: leaseEntry.lease.combatantId,
                        ownerUserId: leaseEntry.lease.ownerUserId,
                        actingUserId: userId,
                        actionType: "resolve-roll",
                      },
                    }
                  : {}),
              }),
            });
          }
          break;
        }

        const isPendingAoo = Boolean(run.combat.pendingAoo);

        // Quando há pendingAoo, só permite IA se o reator for um PC ausente com lease `game_ai` ativa
        if (isPendingAoo) {
          const reactor = run.combat.combatants.find(
            (c) => c.id === run.combat.pendingAoo!.reactorId,
          );
          if (!reactor || !(reactor.team === "party" && reactor.ownerId)) {
            throw new GmCampaignError(
              "Resolva o Ataque de Oportunidade pendente primeiro.",
              409,
            );
          }
          if (cmd.actorId && cmd.actorId !== reactor.id) {
            throw new GmCampaignError(
              "O Ataque de Oportunidade pendente pertence a outro combatente.",
              409,
            );
          }

          const [ownerRow] = await tx
            .select()
            .from(gmMember)
            .where(
              and(
                eq(gmMember.campaignId, campaignId),
                eq(gmMember.userId, reactor.ownerId),
              ),
            );
          const presenceMap = await loadSessionPresenceMapTx(tx, {
            campaignId,
            sessionId: sess.id,
            sessionOpenedAt: sess.openedAt,
            memberUserIds: [reactor.ownerId],
            nowMs,
          });
          const runLeases = await loadActivePcLeasesForRunTx(
            tx,
            {
              campaignId,
              sessionId: sess.id,
              encounterRunId: activeRunRow.id,
            },
            { forUpdate: true },
          );
          const activePcLease =
            runLeases.find((l) => l.combatantId === reactor.id) ?? null;

          const aooAuthz = resolveActorControl({
            featureEnabled: isGmPcTemporaryControlEnabled(),
            campaignId,
            sessionId: sess.id,
            sessionPhase: sess.phase,
            encounterRunId: activeRunRow.id,
            combat: run.combat,
            nowMs,
            requesterUserId: userId,
            requesterRole: member.role,
            intent: "aoo_reaction",
            targetCombatant: reactor,
            campaignAbsencePolicy: normalizeCampaignAbsencePolicy(
              camp.settings?.absenceControlPolicy,
            ),
            ownerMember: ownerRow
              ? {
                  userId: ownerRow.userId,
                  status: ownerRow.status,
                  presenceState: presenceMap.get(ownerRow.userId) ?? "indeterminate",
                  absencePreference: normalizeMemberAbsencePreference(
                    ownerRow.absencePreference,
                  ),
                }
              : null,
            activeLease: activePcLease,
          });

          if (
            !aooAuthz.authorized ||
            aooAuthz.mode !== "pc_lease_game_ai" ||
            !aooAuthz.lease ||
            !aooAuthz.ownerPreference
          ) {
            throw new GmCampaignError(
              !aooAuthz.authorized
                ? aooAuthz.message
                : "Resolva o Ataque de Oportunidade pendente primeiro.",
              !aooAuthz.authorized ? aooAuthz.status : 409,
              sess.revision,
            );
          }

          const aooLease = aooAuthz.lease;
          const aooOwnerPref = aooAuthz.ownerPreference;
          const reactionAction = chooseAiAooReaction(run.combat, reactor.id, {
            pcPolicy: {
              tactic: aooLease.aiTactic,
              isActionAllowed: (act) =>
                isActionPermittedByLease(act, reactor, aooOwnerPref, aooLease).ok,
            },
          });
          if (!reactionAction) {
            throw new GmCampaignError("Nenhuma reação legal disponível para o AoO.", 409);
          }

          const prevRound = run.combat.round;
          const prevTurnIndex = run.combat.turnIndex;
          const prevLogLen = run.combat.log.length;
          const applied = resolveCombatActionWithFogBump({
            combat: run.combat,
            action: reactionAction,
            vision: run.vision,
            applyOpts: combatApplyOpts(run),
          });
          run.combat = applied.combat;

          const syncedRun = syncRunVisionMemory(run);
          await tx
            .update(gmEncounterRun)
            .set({ data: syncedRun, updatedAt: now })
            .where(eq(gmEncounterRun.id, activeRunRow.id));
          await syncCombatHeroVitals(tx, campaignId, syncedRun, nowIso);

          if (syncedRun.combat.status !== "active") {
            await completeActiveDelegationsInTx(tx, { encounterRunId: activeRunRow.id }, now);
            await closeActivePcLeasesTx(tx, {
              campaignId,
              sessionId,
              encounterRunId: activeRunRow.id,
              status: "completed",
              reason: "encounter_ended",
              now,
            });
          } else {
            const post = evaluatePostActionLeaseCompletion({
              lease: aooLease,
              prevRound,
              prevTurnIndex,
              wasPendingAoo: true,
              nextCombat: syncedRun.combat,
            });
            if (post.shouldComplete) {
              await syncStalePcLeaseStatusTx(tx, {
                leaseId: aooLease.id,
                nextStatus: "completed",
                reason: post.reason ?? "aoo_resolved",
                now,
              });
            }
          }

          const newLogs = syncedRun.combat.log.slice(prevLogLen);
          if (newLogs.length > 0) {
            await appendEvent(tx, {
              campaignId,
              sessionId,
              visibility: "public",
              kind: "combat",
              actorUserId: userId,
              summary: `[${PC_LEASE_CONTROLLER_LABELS[aooLease.controller]} · ${reactor.name} (controle temporário)] ${newLogs[newLogs.length - 1]!.message}`,
              payload: {
                controlAttribution: {
                  mode: aooLease.controller,
                  leaseId: aooLease.id,
                  combatantId: reactor.id,
                  ownerUserId: aooLease.ownerUserId,
                  actingUserId: userId,
                  actionType: reactionAction.type,
                },
              },
            });
          }
          break;
        }

        const actor = currentActor(run.combat);
        if (cmd.actorId && cmd.actorId !== actor.id) {
          throw new GmCampaignError("O turno atual já pertence a outro combatente.", 409);
        }

        let pcLeaseForAi:
          | {
              lease: NonNullable<ReturnType<typeof resolveActorControl> extends infer R
                ? R extends { authorized: true; lease?: infer L }
                  ? L
                  : never
                : never>;
              ownerPref: ReturnType<typeof normalizeMemberAbsencePreference>;
            }
          | null = null;

        if (actor.ownerId && actor.team === "party") {
          const [ownerRow] = await tx
            .select()
            .from(gmMember)
            .where(
              and(
                eq(gmMember.campaignId, campaignId),
                eq(gmMember.userId, actor.ownerId),
              ),
            );
          const presenceMap = await loadSessionPresenceMapTx(tx, {
            campaignId,
            sessionId: sess.id,
            sessionOpenedAt: sess.openedAt,
            memberUserIds: [actor.ownerId],
            nowMs,
          });
          const runLeases = await loadActivePcLeasesForRunTx(
            tx,
            {
              campaignId,
              sessionId: sess.id,
              encounterRunId: activeRunRow.id,
            },
            { forUpdate: true },
          );
          const activePcLease = runLeases.find((l) => l.combatantId === actor.id) ?? null;

          const aiAuthz = resolveActorControl({
            featureEnabled: isGmPcTemporaryControlEnabled(),
            campaignId,
            sessionId: sess.id,
            sessionPhase: sess.phase,
            encounterRunId: activeRunRow.id,
            combat: run.combat,
            nowMs,
            requesterUserId: userId,
            requesterRole: member.role,
            intent: cmd.type,
            targetCombatant: actor,
            campaignAbsencePolicy: normalizeCampaignAbsencePolicy(
              camp.settings?.absenceControlPolicy,
            ),
            ownerMember: ownerRow
              ? {
                  userId: ownerRow.userId,
                  status: ownerRow.status,
                  presenceState: presenceMap.get(ownerRow.userId) ?? "indeterminate",
                  absencePreference: normalizeMemberAbsencePreference(
                    ownerRow.absencePreference,
                  ),
                }
              : null,
            activeLease: activePcLease,
          });

          if (
            !aiAuthz.authorized ||
            aiAuthz.mode !== "pc_lease_game_ai" ||
            !aiAuthz.lease ||
            !aiAuthz.ownerPreference
          ) {
            throw new GmCampaignError(
              !aiAuthz.authorized
                ? aiAuthz.message
                : "Não é possível rodar IA no turno de um herói de jogador.",
              !aiAuthz.authorized ? aiAuthz.status : 400,
              !aiAuthz.authorized && aiAuthz.status === 409 ? sess.revision : undefined,
            );
          }

          pcLeaseForAi = {
            lease: aiAuthz.lease,
            ownerPref: aiAuthz.ownerPreference,
          };
        }

        const prevRound = run.combat.round;
        const prevTurnIndex = run.combat.turnIndex;
        const prevLogLen = run.combat.log.length;
        const aiOpts = {
          ...combatApplyOpts(run),
          difficulty: run.combat.aiDifficulty ?? camp.settings.defaultAiDifficulty,
          vision: run.vision ?? null,
          ...(pcLeaseForAi
            ? {
                pcPolicy: {
                  tactic: pcLeaseForAi.lease.aiTactic,
                  isActionAllowed: (act: CombatAction) =>
                    isActionPermittedByLease(
                      act,
                      actor,
                      pcLeaseForAi!.ownerPref,
                      pcLeaseForAi!.lease,
                    ).ok,
                },
              }
            : {}),
        };
        run.combat =
          cmd.type === "ai_step_action"
            ? stepAiAction(run.combat, actor.id, { ...aiOpts, singleAction: true })
            : playAiUnitTurn(run.combat, actor.id, aiOpts);

        const newAiLogs = run.combat.log.slice(prevLogLen);
        if (
          run.vision?.stealthedUnits?.[actor.id] &&
          newAiLogs.some((e) => e.type === "hit" || e.type === "miss" || e.type === "cast")
        ) {
          delete run.vision.stealthedUnits[actor.id];
        }

        const syncedRun = syncRunAooClock(syncRunVisionMemory(run), camp.settings, now);
        await tx
          .update(gmEncounterRun)
          .set({ data: syncedRun, updatedAt: now })
          .where(eq(gmEncounterRun.id, activeRunRow.id));
        await syncCombatHeroVitals(tx, campaignId, syncedRun, nowIso);
        if (syncedRun.combat.status !== "active") {
          await completeActiveDelegationsInTx(tx, { encounterRunId: activeRunRow.id }, now);
          await closeActivePcLeasesTx(tx, {
            campaignId,
            sessionId,
            encounterRunId: activeRunRow.id,
            status: "completed",
            reason: "encounter_ended",
            now,
          });
        } else if (pcLeaseForAi) {
          const post = evaluatePostActionLeaseCompletion({
            lease: pcLeaseForAi.lease,
            prevRound,
            prevTurnIndex,
            wasPendingAoo: false,
            nextCombat: syncedRun.combat,
          });
          if (post.shouldComplete) {
            await syncStalePcLeaseStatusTx(tx, {
              leaseId: pcLeaseForAi.lease.id,
              nextStatus: "completed",
              reason: post.reason ?? "turn_ended",
              now,
            });
            await appendEvent(tx, {
              campaignId,
              sessionId,
              visibility: "public",
              kind: "system",
              actorUserId: userId,
              summary: `Controle temporário (IA local) de ${actor.name} encerrado automaticamente (${post.reason === "round_limit_reached" ? "limite de rodadas" : "fim do turno"}).`,
              payload: {
                source: "pc_control_lease",
                event: "completed",
                leaseId: pcLeaseForAi.lease.id,
                reason: post.reason ?? "turn_ended",
              },
            });
          }
        }

        const newLogs = syncedRun.combat.log.slice(prevLogLen);
        if (newLogs.length > 0) {
          await appendEvent(tx, {
            campaignId,
            sessionId,
            visibility: "public",
            kind: "combat",
            actorUserId: userId,
            summary: pcLeaseForAi
              ? `[${PC_LEASE_CONTROLLER_LABELS[pcLeaseForAi.lease.controller]} · ${actor.name} (controle temporário)] ${newLogs[newLogs.length - 1]!.message}`
              : `[IA · ${actor.name}] ${newLogs[newLogs.length - 1]!.message}`,
            ...(pcLeaseForAi
              ? {
                  payload: {
                    controlAttribution: {
                      mode: pcLeaseForAi.lease.controller,
                      leaseId: pcLeaseForAi.lease.id,
                      combatantId: actor.id,
                      ownerUserId: pcLeaseForAi.lease.ownerUserId,
                      actingUserId: userId,
                      tactic: pcLeaseForAi.lease.aiTactic,
                    },
                  },
                }
              : {}),
          });
        }
        break;
      }

      case "set_unit_control": {
        if (!isGm) throw new GmCampaignError("Apenas o mestre altera o modo Manual/IA.", 403);
        if (!activeRunRow) throw new GmCampaignError("Não há encontro em andamento.", 409);
        const run = structuredClone(activeRunRow.data);
        const target = run.combat.combatants.find((c) => c.id === cmd.combatantId);
        if (!target) throw new GmCampaignError("Combatente não encontrado.", 404);
        if (target.ownerId && target.team === "party") {
          throw new GmCampaignError("Heróis de jogadores não podem ser trocados para IA.", 400);
        }
        run.unitControl[target.id] = cmd.control;
        await tx
          .update(gmEncounterRun)
          .set({ data: run, updatedAt: now })
          .where(eq(gmEncounterRun.id, activeRunRow.id));
        await appendEvent(tx, {
          campaignId,
          sessionId,
          visibility: "gm-secret",
          kind: "system",
          actorUserId: userId,
          summary: `${target.name} agora está em modo ${cmd.control === "manual" ? "Manual (Mestre)" : "Automático (IA)"}.`,
        });
        break;
      }

      case "gm_set_sna_scene_facts":
      case "sna_cast_prepared":
      case "sna_complete_wolf":
      case "sna_host_step":
      case "sna_gm_abandon_cast": {
        if(!activeRunRow||sess.phase!=="combat"||activeRunRow.status!=="active")throw snaUnavailable();
        const run=structuredClone(activeRunRow.data),prevLogLen=run.combat.log.length;
        const snapshot=await snaSnapshot(run,cmd.type==="sna_cast_prepared"?randomUUID():undefined);
        const host={readLocked:()=>snapshot};
        if(cmd.type==="gm_set_sna_scene_facts"){
          if(cmd.facts.allowWolfPilot&&!canEnableSnaMesaPublicPolicy({...snapshot,privateRun:snapshot.privateRun,timerMode:camp.settings.rollTimerMode,aooTimerSeconds:camp.settings.aooTimerSeconds??null}))throw snaUnavailable();
          const facts=authorSnaMesaFacts(run,run.snaHost,{...snapshot.identity,revision:sess.revision+1},snapshot.authority,cmd.facts);
          if(!facts)throw snaUnavailable();run.snaHost=facts;
          await appendEvent(tx,{campaignId,sessionId,visibility:"public",kind:"system",actorUserId:userId,summary:cmd.facts.allowWolfPilot?(cmd.facts.allowExpandedSummons?"Política pública de invocações temporárias (SNA/SM) em teste habilitada pelo Mestre.":"Política pública de invocação em teste habilitada pelo Mestre."):"Novas invocações em teste desativadas pelo Mestre."});
        }else if(cmd.type==="sna_cast_prepared")run.combat=snaState(prepareSnaMesaStart(cmd,host));
        else if(cmd.type==="sna_complete_wolf")run.combat=snaState(prepareSnaMesaCompletion(cmd,host));
        else if(cmd.type==="sna_gm_abandon_cast")run.combat=snaState(prepareSnaMesaGmAbandonCast(host));
        else {
          const release=prepareSnaMesaTerminalRelease(host);
          if(release){
            if(!isConfirmedSnaMesaRelease(release)||release.expectedRevision!==sess.revision||release.nextRevision!==sess.revision+1)throw snaUnavailable();
            run.combat=structuredClone(release.state);
          }else run.combat=snaState(prepareSnaMesaSystemStep(host,combatApplyOpts(run)));
        }
        // No raw host ledger, focus, owner grant, namespace or refusal reason in event/receipt.
        if(run.combat.status==="active"&&isSnaMesaWritePolicyLocked(run)&&!isSnaMesaPublicBrightFlatScene(run))throw snaUnavailable();
        const synced=syncRunAooClock(syncRunVisionMemory(run),camp.settings,now);
        await tx.update(gmEncounterRun).set({data:synced,updatedAt:now}).where(eq(gmEncounterRun.id,activeRunRow.id));
        await syncCombatHeroVitals(tx,campaignId,synced,nowIso);
        for(const ev of synced.combat.log.slice(prevLogLen))await appendEvent(tx,{campaignId,sessionId,visibility:"public",kind:"combat",actorUserId:userId,summary:ev.message,payload:buildCombatRollEventPayload(ev,synced.combat)});
        break;
      }

      case "enlarge_self_request": {
        // This is an owner intent, not a cast. Never interrogate hidden map
        // geometry or enemy threats in an owner-facing request.
        const unavailable=()=>new GmCampaignError("Pedido indisponível.",400);
        if(isGm||sess.phase!=="combat"||!activeRunRow||activeRunRow.status!=="active"||!ownHero||ownHero.heroId!==cmd.actorId)throw unavailable();
        const run=structuredClone(activeRunRow.data), actor=run.combat.combatants.find(c=>c.id===cmd.actorId&&c.ownerId===userId&&c.kind==="pc");
        if(!actor||run.enlargeOwnerRequest?.revision===sess.revision)throw unavailable();
        const operation=cmd.operation;
        if(operation.kind==="cast"){
          if(operation.preparedEntryId!==ENLARGE_SELF_D1||!actor.preparedEntries?.some(e=>e.entryId===ENLARGE_SELF_D1&&e.spellId==="enlarge-person"&&e.domainRestricted&&!e.spent&&!e.viaAnyspell&&!e.preparedMetamagic))throw unavailable();
        }else if(operation.kind==="cancel"){
          if(actor.pendingSpellCast?.arcaneEnlargeSelf?.ownerUserId!==userId)throw unavailable();
        }else if(operation.kind==="dismiss"){
          if(!actor.activeEffects?.some(e=>e.id===operation.effectId&&validCarryStructure(e,actor.id)))throw unavailable();
        }else throw unavailable();
        run.enlargeOwnerRequest={requestId:randomUUID(),actorId:actor.id,ownerUserId:userId,operation:structuredClone(operation),revision:sess.revision+1};
        await tx.update(gmEncounterRun).set({data:run,updatedAt:now}).where(eq(gmEncounterRun.id,activeRunRow.id));
        break;
      }
      case "enlarge_self_decide": {
        // Approval is the authenticated GM's decision, with fresh CAS and
        // server-owned origin/slot. No owner-provided approval or dice.
        const unavailable=()=>new GmCampaignError("Pedido expirado ou indisponível; recuse e arbitre manualmente.",400);
        if(!isGm||sess.phase!=="combat"||!activeRunRow||activeRunRow.status!=="active")throw unavailable();
        const run=structuredClone(activeRunRow.data), request=run.enlargeOwnerRequest;
        if(!request||request.requestId!==cmd.requestId||request.revision!==sess.revision)throw unavailable();
        if(!cmd.approve){
          delete run.enlargeOwnerRequest;
          await tx.update(gmEncounterRun).set({data:run,updatedAt:now}).where(eq(gmEncounterRun.id,activeRunRow.id));
          break;
        }
        if(sess.scene.pendingCheckRequests?.length||activeDelegation||excludedHeroIdSet.has(request.actorId)||(participationMap.get(request.actorId)?.mode??"available")!=="available")throw unavailable();
        const leases=await loadActivePcLeasesForRunTx(tx,{campaignId,sessionId:sess.id,encounterRunId:activeRunRow.id},{forUpdate:true});
        const peerLeases=await loadActivePeerLeasesForSessionTx(tx,{campaignId,sessionId:sess.id,activeRunId:activeRunRow.id,nowMs},{forUpdate:true});
        if(leases.some(l=>l.combatantId===request.actorId&&l.status==="active"&&l.expiresAtMs>nowMs)||peerLeases.some(l=>l.combatantId===request.actorId))throw unavailable();
        await tx.select({id:gmHero.id}).from(gmHero).where(and(eq(gmHero.campaignId,campaignId),eq(gmHero.id,request.actorId),eq(gmHero.status,"active"),isNull(gmHero.archivedAt))).for("update");
        const hero=(await loadHeroesWithMembers(tx,campaignId)).find(h=>h.heroId===request.actorId&&h.userId===request.ownerUserId);
        if(!hero||!run.combat.combatants.some(c=>c.id===request.actorId&&c.ownerId===request.ownerUserId&&c.kind==="pc"))throw unavailable();
        const prevLogLen=run.combat.log.length, operation=request.operation;
        let combat;
        if(operation.kind==="cast"){
          if(!isR4PublicScene(run)||operation.preparedEntryId!==ENLARGE_SELF_D1)throw unavailable();
          combat=startArcaneEnlargeSelfFromRun({run,captured:run.enlargeSelfCapturedOrigins??[],campaignId,runId:activeRunRow.id,
            context:{sessionId,currentRevision:sess.revision,nextRevision:sess.revision+1,nowMs},hero,actorId:request.actorId,requesterUserId:request.ownerUserId,
            actionId:request.requestId,preparedEntryId:operation.preparedEntryId,selfConsent:true,hostOwnerAuthorizationVerified:true,hostOptIn:true});
          if(!combat)throw unavailable();
        }else try{
          combat=operation.kind==="cancel"?cancelVerifiedEnlargeSelfCast(run.combat,request.actorId,request.ownerUserId,nowMs):
            dismissVerifiedEnlargeSelf(run.combat,request.actorId,request.ownerUserId,operation.effectId);
        }catch{throw unavailable();}
        delete run.enlargeOwnerRequest;
        run.combat=combat;
        const syncedRun=syncRunVisionMemory(run);
        await tx.update(gmEncounterRun).set({data:syncedRun,updatedAt:now}).where(eq(gmEncounterRun.id,activeRunRow.id));
        await syncCombatHeroVitals(tx,campaignId,syncedRun,nowIso);
        for(const ev of syncedRun.combat.log.slice(prevLogLen))await appendEvent(tx,{campaignId,sessionId,visibility:"public",kind:"combat",actorUserId:request.ownerUserId,summary:ev.message,payload:buildCombatRollEventPayload(ev,syncedRun.combat)});
        break;
      }
      case "purge_request": {
        // No threat/perception-dependent checks here: request is not a cast.
        const unavailable=()=>new GmCampaignError("Pedido indisponível.",400);
        if(isGm||sess.phase!=="combat"||!activeRunRow||activeRunRow.status!=="active"||!ownHero||ownHero.heroId!==cmd.actorId)throw unavailable();
        const run=structuredClone(activeRunRow.data),actor=run.combat.combatants.find(c=>c.id===cmd.actorId&&c.ownerId===userId);
        const entry=actor?.preparedEntries?.find(e=>e.entryId===cmd.preparedEntryId);
        if(!entry||entry.spent||entry.spellId!=="invisibility-purge"||entry.circle!==3||entry.progressionId!=="cleric"||entry.domainRestricted||entry.viaAnyspell||entry.preparedMetamagic)throw unavailable();
        if(run.purgeRequest?.revision===sess.revision)throw unavailable();
        run.purgeRequest={requestId:randomUUID(),actorId:cmd.actorId,ownerUserId:userId,preparedEntryId:cmd.preparedEntryId,revision:sess.revision+1};
        await tx.update(gmEncounterRun).set({data:run,updatedAt:now}).where(eq(gmEncounterRun.id,activeRunRow.id));
        break;
      }
      case "purge_decide": {
        // Only GM receives failed private adjudication, never a player-facing threat oracle.
        const unavailable=()=>new GmCampaignError("Pedido expirado ou conjuração indisponível; adjudique manualmente ou recuse.",400);
        if(!isGm||sess.phase!=="combat"||!activeRunRow||activeRunRow.status!=="active")throw unavailable();
        const run=structuredClone(activeRunRow.data),request=run.purgeRequest;
        if(!request||request.requestId!==cmd.requestId||request.revision!==sess.revision)throw unavailable();
        if(cmd.approve){
          if(sess.scene.pendingCheckRequests?.length||activeDelegation||excludedHeroIdSet.has(request.actorId)||!effectiveHeroes.some(h=>h.heroId===request.actorId&&h.userId===request.ownerUserId))throw unavailable();
          const leases=await loadActivePcLeasesForRunTx(tx,{campaignId,sessionId:sess.id,encounterRunId:activeRunRow.id},{forUpdate:true});
          if(leases.some(l=>l.combatantId===request.actorId&&l.status==="active"&&l.expiresAtMs>nowMs))throw unavailable();
          const actor=run.combat.combatants.find(c=>c.id===request.actorId&&c.ownerId===request.ownerUserId);if(!actor)throw unavailable();
          const prevLogLen=run.combat.log.length;
          try{run.combat=beginVerifiedInvisibilityPurgeSelfCast(run.combat,{actorId:actor.id,entryId:request.preparedEntryId,castId:request.requestId,authorizedHost:true});}catch{throw unavailable();}
          delete run.purgeRequest;
          const syncedRun=syncRunVisionMemory(run);
          await tx.update(gmEncounterRun).set({data:syncedRun,updatedAt:now}).where(eq(gmEncounterRun.id,activeRunRow.id));
          await syncCombatHeroVitals(tx,campaignId,syncedRun,nowIso);
          for(const ev of syncedRun.combat.log.slice(prevLogLen))await appendEvent(tx,{campaignId,sessionId,visibility:"public",kind:"combat",actorUserId:request.ownerUserId,summary:ev.message,payload:buildCombatRollEventPayload(ev,syncedRun.combat)});
        }else{
          delete run.purgeRequest;
          await tx.update(gmEncounterRun).set({data:run,updatedAt:now}).where(eq(gmEncounterRun.id,activeRunRow.id));
        }
        break;
      }
      // Synthetic-only Spell Storing loading, with two distinct authenticated
      // callers. Campaign/session/run locks and gmCommand receipt are provided
      // by this common transaction, not by the browser or MCP.
      case "private_spell_storage_custody_request":
      case "private_spell_storage_custody_decide": {
        if(authority!==privateSpellStorageAuthority||!isSpellStoragePilotEnvironmentEnabled(campaignId)||sess.phase!=="scene"||activeRunRow||activeDelegation||sess.scene.pendingCheckRequests?.length)throw new GmCampaignError("Custódia exige cena sem combate.",409,sess.revision);
        const result=await executePrivateSpellStorageCustodyTx(tx,{campaignId,sessionId,userId,isGm,now,settings:camp.settings,command:cmd});
        nextScene.sceneState.party=nextScene.sceneState.party.map(h=>result.updated.get(h.id)??h);
        extraReceipt={spellStorageCustodyRequestId:result.requestId};
        await appendEvent(tx,{campaignId,sessionId,kind:"system",visibility:"gm-secret",actorUserId:userId,summary:result.summary});
        break;
      }
      case "private_spell_storage_policy_set": {
        if(authority!==privateSpellStorageAuthority||!requiresStorageOptIn||!isGm||!cmd.acknowledgeRestrictions||
           (cmd.enabled&&(camp.settings.rollTimerMode??"timed-10s")!=="timed-10s"))
          throw new GmCampaignError("Piloto exige Mestre autorizado e rolagens temporizadas.",403);
        const [existing]=await tx.select().from(gmWeaponSpellStoragePolicy).where(eq(gmWeaponSpellStoragePolicy.campaignId,campaignId)).for("update");
        if(existing)await tx.update(gmWeaponSpellStoragePolicy).set({enabled:cmd.enabled,revision:existing.revision+1,updatedBy:userId,updatedAt:now}).where(eq(gmWeaponSpellStoragePolicy.campaignId,campaignId));
        else await tx.insert(gmWeaponSpellStoragePolicy).values({campaignId,enabled:cmd.enabled,revision:1,updatedBy:userId,updatedAt:now});
        await appendEvent(tx,{campaignId,sessionId,visibility:"gm-secret",kind:"system",actorUserId:userId,summary:cmd.enabled?"Piloto de arma armazenadora habilitado (NC12, ação padrão, temporizado).":"Piloto de arma armazenadora desativado para novas cargas; cargas existentes preservadas."});
        break;
      }
      case "private_spell_storage_request":
      case "private_spell_storage_decide": {
        const unavailable=()=>new GmCampaignError("Arma armazenadora: pedido ou conjuração indisponível.",409,sess.revision);
        if(authority!==privateSpellStorageAuthority||!isSpellStoragePilotEnvironmentEnabled(campaignId)||sess.phase!=="combat"||!activeRunRow||activeRunRow.status!=="active"||sess.scene.pendingCheckRequests?.length||activeDelegation||!isR4PublicScene(activeRunRow.data))throw unavailable();
        const run=structuredClone(activeRunRow.data);
        const scope=campaignId;
        const request=cmd.type==="private_spell_storage_request";
        if((request&&isGm)||(!request&&!isGm))throw unavailable();
        const [stored]=await tx.select().from(gmWeaponSpellStorage).where(and(eq(gmWeaponSpellStorage.campaignId,campaignId),
          request?eq(gmWeaponSpellStorage.instanceId,cmd.instanceId):eq(gmWeaponSpellStorage.requestId,cmd.requestId)));
        const pending=stored?.request;
        if(!request&&(!stored||!pending||pending.requestId!==cmd.requestId||pending.sessionId!==sessionId||pending.runId!==activeRunRow.id||pending.expectedSessionRevision!==sess.revision||pending.ownerId===userId))throw unavailable();
        const actorId=request?cmd.actorId:pending!.heroId;
        const ownerId=request?userId:pending!.ownerId;
        const instanceId=request?cmd.instanceId:pending!.instanceId;
        const entryId=request?cmd.preparedEntryId:pending!.entryId;
        if(excludedHeroIdSet.has(actorId)||(participationMap.get(actorId)?.mode??"available")!=="available"||!effectiveHeroes.some(h=>h.heroId===actorId&&h.userId===ownerId))throw unavailable();
        const [hero]=await tx.select().from(gmHero).where(and(eq(gmHero.id,actorId),eq(gmHero.campaignId,campaignId),eq(gmHero.ownerId,ownerId),eq(gmHero.status,"active"),isNull(gmHero.archivedAt))).for("update");
        const actor=run.combat.combatants.find(c=>c.id===actorId&&c.ownerId===ownerId&&c.kind==="pc");
        if(!hero||hero.wizardDowntimeHoldId||!actor||!hero.build.inventoryInstances?.length)throw unavailable();
        // Tier 7 hero row precedes the private ledger lock. The campaign
        // advisory lock already serializes record creation and all staged calls.
        if(stored){const [locked]=await tx.select().from(gmWeaponSpellStorage).where(eq(gmWeaponSpellStorage.id,stored.id)).for("update");
          if(!locked||locked.revision!==stored.revision||locked.requestId!==stored.requestId||locked.updatedAt.getTime()!==stored.updatedAt.getTime())throw unavailable();}
        const leases=await loadActivePcLeasesForRunTx(tx,{campaignId,sessionId,encounterRunId:activeRunRow.id},{forUpdate:true});
        const peerLeases=await loadActivePeerLeasesForSessionTx(tx,{campaignId,sessionId,activeRunId:activeRunRow.id,nowMs},{forUpdate:true});
        if(leases.some(l=>l.status==="active"&&l.expiresAtMs>nowMs)||peerLeases.some(l=>l.status==="active"&&l.expiresAtMs>nowMs))throw unavailable();
        const source={actor,items:hero.build.inventoryInstances};
        const authorization:SpellStorageAuthority={scopeId:scope,authenticatedUserId:ownerId,actorId,gmPilotEnabled:true,isolatedMesaPreview:true};
        let ledger=stored?.state;
        if(stored){
          if(stored.heroId!==actorId||stored.ownerId!==ownerId||stored.instanceId!==instanceId||stored.revision!==ledger?.revision||!SpellStoragePreviewSchema.safeParse(ledger).success||!ledger||ledger.charge||ledger.pending||!projectSpellStoragePreviewForOwner(ledger,authorization,source))throw unavailable();
        }else{
          const opened=openEmptySpellStoragePreview(authorization,source,instanceId,true);if(!opened.ok)throw unavailable();ledger=opened.state;
        }
        if(requiresStorageOptIn&&(request||(!request&&cmd.approve))&&
          (run.combat.interactiveRolls?.timerMode!=="timed-10s"||!projectVerifiedSpellStorageOwnerOptions(run.combat,authorization,ledger,source.items)?.preparedEntryIds.includes(entryId)))throw unavailable();
        if(request){
          // Refuse duplicate active requests. An expired request can be
          // replaced by the owner; no slot is debited at request time.
          if(pending?.expectedSessionRevision===sess.revision&&pending.sessionId===sessionId&&pending.runId===activeRunRow.id)throw unavailable();
          // Dry preflight on cloned state; open scene and deterministic
          // no-AoO/ASF constraints mean we need not roll any hidden information.
          try{beginVerifiedSpellStorageLoad(run.combat,{actorId,entryId,instanceId,authorizedHost:true});}catch{throw unavailable();}
          const requestId=randomUUID(),requestData={requestId,ownerId,heroId:actorId,instanceId,sessionId,runId:activeRunRow.id,entryId,expectedSessionRevision:sess.revision+1};
          if(stored){await tx.update(gmWeaponSpellStorage).set({requestId,request:requestData,updatedAt:now}).where(eq(gmWeaponSpellStorage.id,stored.id));}
          else await tx.insert(gmWeaponSpellStorage).values({id:randomUUID(),campaignId,heroId:actorId,ownerId,instanceId,revision:ledger.revision,state:ledger,requestId,request:requestData,updatedAt:now});
          extraReceipt={spellStorageRequestId:requestId};
        }else{
          if(!stored||!pending)throw unavailable();
          if(!cmd.approve){await tx.update(gmWeaponSpellStorage).set({requestId:null,request:null,updatedAt:now}).where(eq(gmWeaponSpellStorage.id,stored.id));break;}
          const prevLogLen=run.combat.log.length;
          try{run.combat=beginVerifiedSpellStorageLoad(run.combat,{actorId,entryId,instanceId,authorizedHost:true});}catch{throw unavailable();}
          const afterActor=run.combat.combatants.find(c=>c.id===actorId)!;
          const loaded=settleSpellStorageLoad(ledger,authorization,source,{opId:pending.requestId,expectedRevision:stored.revision},{castId:pending.requestId,entryId,spellId:"shocking-grasp",circle:1,time:"standard",targetInstanceId:instanceId,completedSuccessfully:true,componentsAndRestrictionsSettled:true,antimagicSuppressed:false,afterActor});
          if(!loaded.ok)throw unavailable();
          // All mutations below roll back together, including the outer session
          // revision/gmCommand receipt. Never accept forged afterActor input.
          const synced=syncRunVisionMemory(run);
          await tx.update(gmEncounterRun).set({data:synced,updatedAt:now}).where(eq(gmEncounterRun.id,activeRunRow.id));
          await syncCombatHeroVitals(tx,campaignId,synced,nowIso);
          const rows=await tx.update(gmWeaponSpellStorage).set({revision:loaded.state.revision,state:loaded.state,requestId:null,request:null,updatedAt:now}).where(and(eq(gmWeaponSpellStorage.id,stored.id),eq(gmWeaponSpellStorage.revision,stored.revision),eq(gmWeaponSpellStorage.requestId,pending.requestId))).returning({id:gmWeaponSpellStorage.id});
          if(rows.length!==1)throw unavailable();
          for(const ev of synced.combat.log.slice(prevLogLen))await appendEvent(tx,{campaignId,sessionId,visibility:"public",kind:"combat",actorUserId:ownerId,summary:ev.message,payload:buildCombatRollEventPayload(ev,synced.combat)});
        }
        break;
      }
      case "private_spell_storage_strike":
      case "private_spell_storage_strike_decide":
      case "private_spell_storage_sr_roll": {
        const unavailable=()=>new GmCampaignError("Arma armazenadora: ataque ou decisão indisponível.",409,sess.revision);
        if(authority!==privateSpellStorageAuthority||!isSpellStoragePilotEnvironmentEnabled(campaignId)||isGm||sess.phase!=="combat"||
          !activeRunRow||activeRunRow.status!=="active"||sess.scene.pendingCheckRequests?.length||activeDelegation||!isR4PublicScene(activeRunRow.data))throw unavailable();
        const run=structuredClone(activeRunRow.data);
        const [stored]=await tx.select().from(gmWeaponSpellStorage).where(and(eq(gmWeaponSpellStorage.campaignId,campaignId),
          eq(gmWeaponSpellStorage.instanceId,cmd.instanceId),eq(gmWeaponSpellStorage.ownerId,userId)));
        if(!stored||stored.requestId||!SpellStoragePreviewSchema.safeParse(stored.state).success||stored.revision!==stored.state.revision||
          (cmd.type==="private_spell_storage_strike"&&stored.heroId!==cmd.actorId)||
          excludedHeroIdSet.has(stored.heroId)||(participationMap.get(stored.heroId)?.mode??"available")!=="available"||!effectiveHeroes.some(h=>h.heroId===stored.heroId&&h.userId===userId))throw unavailable();
        if(requiresStorageOptIn&&(stored.state.charge?.loadCasterLevel!==12||
          (cmd.type==="private_spell_storage_strike"&&run.combat.interactiveRolls?.timerMode!=="timed-10s")))throw unavailable();
        const actorId=stored.heroId;
        const [hero]=await tx.select().from(gmHero).where(and(eq(gmHero.id,actorId),eq(gmHero.campaignId,campaignId),eq(gmHero.ownerId,userId),
          eq(gmHero.status,"active"),isNull(gmHero.archivedAt))).for("update");
        if(!hero||hero.wizardDowntimeHoldId||!hero.build.inventoryInstances?.length)throw unavailable();
        const [locked]=await tx.select().from(gmWeaponSpellStorage).where(eq(gmWeaponSpellStorage.id,stored.id)).for("update");
        if(!locked||locked.revision!==stored.revision||locked.updatedAt.getTime()!==stored.updatedAt.getTime())throw unavailable();
        const leases=await loadActivePcLeasesForRunTx(tx,{campaignId,sessionId,encounterRunId:activeRunRow.id},{forUpdate:true});
        const peerLeases=await loadActivePeerLeasesForSessionTx(tx,{campaignId,sessionId,activeRunId:activeRunRow.id,nowMs},{forUpdate:true});
        if(leases.some(l=>l.status==="active"&&l.expiresAtMs>nowMs)||peerLeases.some(l=>l.status==="active"&&l.expiresAtMs>nowMs))throw unavailable();
        const authorization:SpellStorageAuthority={scopeId:campaignId,authenticatedUserId:userId,actorId,gmPilotEnabled:true,isolatedMesaPreview:true};
        const opId=stableHash({sessionId,runId:activeRunRow.id,userId,key:envelope.idempotencyKey,command:cmd.type});
        const prevLogLen=run.combat.log.length;
        let result:ReturnType<typeof beginVerifiedSpellStorageStrike>;
        try{
          result=cmd.type==="private_spell_storage_strike"?
            beginVerifiedSpellStorageStrike(run.combat,authorization,locked.state,hero.build.inventoryInstances,{runId:activeRunRow.id,hitId:opId,targetId:cmd.targetId,nowMs}):
            cmd.type==="private_spell_storage_sr_roll"?
            resolveVerifiedSpellStorageSr(run.combat,authorization,locked.state,hero.build.inventoryInstances,{runId:activeRunRow.id,hitId:cmd.hitId,opId,rollId:cmd.rollId,nowMs}):
            decideVerifiedSpellStorageStrike(run.combat,authorization,locked.state,hero.build.inventoryInstances,{runId:activeRunRow.id,hitId:cmd.hitId,opId,approve:cmd.approve,nowMs});
        }catch{throw unavailable();}
        const storageHitMarker=result.ledger.pending?.hitId??locked.state.pending?.hitId;
        if(storageHitMarker)await tx.execute(sql`select set_config('dvinte.spell_storage_hold_key',${storageHitMarker},true)`);
        run.combat=result.combat;
        const synced=syncRunVisionMemory(run);
        await tx.update(gmEncounterRun).set({data:synced,updatedAt:now}).where(eq(gmEncounterRun.id,activeRunRow.id));
        await syncCombatHeroVitals(tx,campaignId,synced,nowIso);
        const rows=await tx.update(gmWeaponSpellStorage).set({revision:result.ledger.revision,state:result.ledger,updatedAt:now})
          .where(and(eq(gmWeaponSpellStorage.id,stored.id),eq(gmWeaponSpellStorage.revision,stored.revision))).returning({id:gmWeaponSpellStorage.id});
        if(rows.length!==1)throw unavailable();
        // Opaque pending id only to authenticated holder in private direct-store
        // receipt; no payload or projected target/charge/slot proof in snapshots.
        extraReceipt={spellStorageHitId:result.ledger.pending?.hitId??null};
        for(const ev of synced.combat.log.slice(prevLogLen))await appendEvent(tx,{campaignId,sessionId,visibility:"public",kind:"combat",actorUserId:userId,summary:ev.message,payload:buildCombatRollEventPayload(ev,synced.combat)});
        break;
      }
      case "private_invisibility_purge_cast_self": {
        const unavailable=()=>new GmCampaignError("Conjuração indisponível para execução automática; consulte o Mestre.",400);
        if(authority!==privatePurgeAuthority||isGm||sess.phase!=="combat"||!activeRunRow||activeRunRow.status!=="active"||sess.scene.pendingCheckRequests?.length||!ownHero||ownHero.heroId!==cmd.actorId||activeDelegation||excludedHeroIdSet.has(cmd.actorId)||cmd.gmApprovedByUserId===userId)throw unavailable();
        const gmApprover=await requireActiveMember(tx,campaignId,cmd.gmApprovedByUserId);
        if(gmApprover.role!=="gm")throw unavailable();
        const leases=await loadActivePcLeasesForRunTx(tx,{campaignId,sessionId:sess.id,encounterRunId:activeRunRow.id},{forUpdate:true});
        if(leases.some(l=>l.combatantId===cmd.actorId&&l.status==="active"&&l.expiresAtMs>nowMs))throw unavailable();
        const run=structuredClone(activeRunRow.data),actor=run.combat.combatants.find(c=>c.id===cmd.actorId&&c.ownerId===userId);
        if(!actor)throw unavailable();
        const prevLogLen=run.combat.log.length;
        try{run.combat=beginVerifiedInvisibilityPurgeSelfCast(run.combat,{actorId:actor.id,entryId:cmd.preparedEntryId,castId:stableHash({sessionId,runId:activeRunRow.id,userId,key:envelope.idempotencyKey}),authorizedHost:true});}catch{throw unavailable();}
        const syncedRun=syncRunVisionMemory(run);
        await tx.update(gmEncounterRun).set({data:syncedRun,updatedAt:now}).where(eq(gmEncounterRun.id,activeRunRow.id));
        await syncCombatHeroVitals(tx,campaignId,syncedRun,nowIso);
        // The cast log is about the bearer only, no enumeration of purged actors.
        for(const ev of syncedRun.combat.log.slice(prevLogLen))await appendEvent(tx,{campaignId,sessionId,visibility:"public",kind:"combat",actorUserId:userId,summary:ev.message,payload:buildCombatRollEventPayload(ev,syncedRun.combat)});
        break;
      }
      // Staged private-only pilot. Not in public HTTP discriminated union.
      case "gm_enlarge_self_opt_in": {
        if(!stagedEnlargeCommandSchema.safeParse(cmd).success||!isGm||sess.phase!=="combat"||!activeRunRow||activeRunRow.status!=="active")throw new GmCampaignError("Piloto indisponível.",403);
        const run=structuredClone(activeRunRow.data);
        if(run.combat.combatants.some(c=>c.pendingSpellCast?.arcaneEnlargeSelf))throw new GmCampaignError("Resolva a conjuração em andamento.",409);
        if(cmd.enabled){
          if(!isR4PublicScene(run)||!run.enlargeSelfCapturedOrigins?.length||hasBlockingPendingRolls(run.combat)||hasPendingCombatResolution(run.combat))throw new GmCampaignError("Piloto indisponível.",400);
          run.enlargeSelfPilotOptIn=true;
        }else delete run.enlargeSelfPilotOptIn;
        await tx.update(gmEncounterRun).set({data:run,updatedAt:now}).where(eq(gmEncounterRun.id,activeRunRow.id));
        break;
      }
      case "enlarge_self_cancel":
      case "enlarge_self_dismiss":
      case "enlarge_self_cast_prepared": {
        const unavailable=()=>new GmCampaignError("Conjuração indisponível para execução automática; consulte o Mestre.",400);
        if(!stagedEnlargeCommandSchema.safeParse(cmd).success||isGm||sess.phase!=="combat"||!activeRunRow||activeRunRow.status!=="active"||
          !ownHero||ownHero.heroId!==cmd.actorId||(participationMap.get(ownHero.heroId)?.mode??"available")!=="available"||
          sess.scene.pendingCheckRequests?.length||activeDelegation)throw unavailable();
        const leases=await loadActivePcLeasesForRunTx(tx,{campaignId,sessionId:sess.id,encounterRunId:activeRunRow.id},{forUpdate:true});
        const peerLeases=await loadActivePeerLeasesForSessionTx(tx,{campaignId,sessionId,activeRunId:activeRunRow.id,nowMs},{forUpdate:true});
        if(leases.some(l=>l.combatantId===cmd.actorId&&l.status==="active"&&l.expiresAtMs>nowMs)||peerLeases.some(l=>l.combatantId===cmd.actorId))throw unavailable();
        const run=structuredClone(activeRunRow.data);
        const prevLogLen=run.combat.log.length;
        let combat;
        if(cmd.type==="enlarge_self_cast_prepared"){
          if(!run.enlargeSelfPilotOptIn||!isR4PublicScene(run))throw unavailable();
          combat=startArcaneEnlargeSelfFromRun({run,captured:run.enlargeSelfCapturedOrigins??[],campaignId,runId:activeRunRow.id,
            context:{sessionId,currentRevision:sess.revision,nextRevision:sess.revision+1,nowMs},hero:ownHero,
            actorId:cmd.actorId,requesterUserId:userId,actionId:stableHash({sessionId,runId:activeRunRow.id,userId,key:envelope.idempotencyKey}),
            preparedEntryId:cmd.preparedEntryId,selfConsent:true,hostOwnerAuthorizationVerified:true,hostOptIn:true});
          if(!combat)throw unavailable();
        }else try{
          // A carried own effect remains dismissible after new-run opt-in reset.
          combat=cmd.type==="enlarge_self_cancel"?cancelVerifiedEnlargeSelfCast(run.combat,cmd.actorId,userId,nowMs):dismissVerifiedEnlargeSelf(run.combat,cmd.actorId,userId,cmd.effectId);
        }catch{throw unavailable();}
        run.combat=combat;
        const syncedRun=syncRunVisionMemory(run);
        await tx.update(gmEncounterRun).set({data:syncedRun,updatedAt:now}).where(eq(gmEncounterRun.id,activeRunRow.id));
        await syncCombatHeroVitals(tx,campaignId,syncedRun,nowIso);
        for(const ev of syncedRun.combat.log.slice(prevLogLen))await appendEvent(tx,{campaignId,sessionId,visibility:"public",kind:"combat",actorUserId:userId,summary:ev.message,payload:buildCombatRollEventPayload(ev,syncedRun.combat)});
        break;
      }

      case "hide_from_undead_cast_self": {
        const unavailable=()=>new GmCampaignError("Conjuração indisponível para execução automática; consulte o Mestre.",400);
        // Pilot explicit campaign allowlist, server-only, absent => no capability.
        const allowed=(process.env.DVINTE_HIDE_FROM_UNDEAD_PILOT_CAMPAIGNS ?? "").split(",").map(x=>x.trim()).filter(Boolean);
        if(!allowed.includes(campaignId)||sess.phase!=="combat"||!activeRunRow||activeRunRow.status!=="active"||
          sess.scene.pendingCheckRequests?.length||!ownHero||ownHero.heroId!==cmd.actorId||activeDelegation)throw unavailable();
        const leases=await loadActivePcLeasesForRunTx(tx,{campaignId,sessionId:sess.id,encounterRunId:activeRunRow.id},{forUpdate:true});
        if(leases.some(l=>l.combatantId===cmd.actorId&&l.status==="active"&&l.expiresAtMs>nowMs))throw unavailable();
        const run=structuredClone(activeRunRow.data);
        const actor=run.combat.combatants.find(c=>c.id===cmd.actorId && c.ownerId===userId);
        if(!actor)throw unavailable();
        const prevLogLen=run.combat.log.length;
        try {
          run.combat=beginVerifiedHideWardSelfCast(run.combat,{actorId:actor.id,entryId:cmd.preparedEntryId,
            castId:stableHash({sessionId,runId:activeRunRow.id,userId,key:envelope.idempotencyKey}),authorizedHost:true,nowMs});
        } catch { throw unavailable(); }
        const syncedRun=syncRunVisionMemory(run);
        await tx.update(gmEncounterRun).set({data:syncedRun,updatedAt:now}).where(eq(gmEncounterRun.id,activeRunRow.id));
        await syncCombatHeroVitals(tx,campaignId,syncedRun,nowIso);
        for(const ev of syncedRun.combat.log.slice(prevLogLen))await appendEvent(tx,{campaignId,sessionId,visibility:"public",kind:"combat",actorUserId:userId,summary:ev.message,payload:buildCombatRollEventPayload(ev,syncedRun.combat)});
        break;
      }
      case "r4_cast_prepared": {
        const unavailable=()=>new GmCampaignError("Conjuração indisponível para execução automática; consulte o Mestre.",400);
        if(sess.phase!=="combat"||!activeRunRow||activeRunRow.status!=="active"||sess.scene.pendingCheckRequests?.length||
          !ownHero||ownHero.heroId!==cmd.actorId||activeDelegation)throw unavailable();
        const leases=await loadActivePcLeasesForRunTx(tx,{campaignId,sessionId:sess.id,encounterRunId:activeRunRow.id},{forUpdate:true});
        if(leases.some(l=>l.combatantId===cmd.actorId&&l.status==="active"&&l.expiresAtMs>nowMs))throw unavailable();
        const peerLeases=await loadActivePeerLeasesForSessionTx(tx,{campaignId,sessionId:sess.id,activeRunId:activeRunRow.id,nowMs});
        if(peerLeases.some(l=>l.combatantId===cmd.actorId&&l.status==="active"&&l.expiresAtMs>nowMs))throw unavailable();
        const run=structuredClone(activeRunRow.data);
        const prevLogLen=run.combat.log.length;
        const combat=startR4PilotFromRun({run,campaignId,context:{sessionId,runId:activeRunRow.id,currentRevision:sess.revision,nextRevision:sess.revision+1},
          hero:ownHero,actorId:cmd.actorId,requesterUserId:userId,preparedEntryId:cmd.preparedEntryId,spellId:cmd.spellId,
          actionId:stableHash({sessionId,runId:activeRunRow.id,userId,key:envelope.idempotencyKey}),nowMs});
        if(!combat)throw unavailable();
        run.combat=combat;
        const syncedRun=syncRunVisionMemory(run);
        await tx.update(gmEncounterRun).set({data:syncedRun,updatedAt:now}).where(eq(gmEncounterRun.id,activeRunRow.id));
        await syncCombatHeroVitals(tx,campaignId,syncedRun,nowIso);
        for(const ev of syncedRun.combat.log.slice(prevLogLen))await appendEvent(tx,{campaignId,sessionId,visibility:"public",kind:"combat",actorUserId:userId,summary:ev.message,payload:buildCombatRollEventPayload(ev,syncedRun.combat)});
        break;
      }
      case "r4_cancel_cast": {
        if(!activeRunRow||sess.phase!=="combat")throw new GmCampaignError("Não há conjuração pendente.",409);
        const run=structuredClone(activeRunRow.data),pending=run.combat.interactiveRolls?.pendingR4Cast;
        if(!pending||!isGm&&ownHero?.heroId!==pending.intent.actorId)throw new GmCampaignError("Conjuração indisponível.",403);
        cancelR4Runtime(run.combat,{sessionId,runId:activeRunRow.id,currentRevision:sess.revision,nextRevision:sess.revision+1},nowMs,(s,ev)=>s.log.push(ev));
        await tx.update(gmEncounterRun).set({data:run,updatedAt:now}).where(eq(gmEncounterRun.id,activeRunRow.id));
        await syncCombatHeroVitals(tx,campaignId,run,nowIso);
        await appendEvent(tx,{campaignId,sessionId,visibility:"public",kind:"combat",actorUserId:userId,summary:"A conjuração foi interrompida."});
        break;
      }

      case "gm_disable_r4_pilot": {
        if(!isGm)throw new GmCampaignError("Apenas o mestre pode desativar o piloto.",403);
        if(sess.phase!=="combat"||!activeRunRow||activeRunRow.status!=="active")throw new GmCampaignError("Encontro ativo necessário.",409);
        const run=structuredClone(activeRunRow.data);
        if(run.combat.interactiveRolls?.pendingR4Cast)throw new GmCampaignError("Resolva ou interrompa a conjuração pendente.",409);
        delete run.r4HostFacts;
        await tx.update(gmEncounterRun).set({data:run,updatedAt:now}).where(eq(gmEncounterRun.id,activeRunRow.id));
        await appendEvent(tx,{campaignId,sessionId,visibility:"gm-secret",kind:"system",actorUserId:userId,summary:"Piloto Palavras Divinas desativado."});
        break;
      }

      case "gm_set_r4_scene_facts": {
        if(!isGm)throw new GmCampaignError("Apenas o mestre pode adjudicar fatos da cena.",403);
        if(sess.phase!=="combat"||!activeRunRow||activeRunRow.status!=="active"||activeRunRow.data.combat.status!=="active")
          throw new GmCampaignError("Encontro ativo necessário.",409);
        const run=structuredClone(activeRunRow.data);
        if(hasPendingCombatResolution(run.combat)||hasBlockingPendingRolls(run.combat))
          throw new GmCampaignError("Resolva as rolagens pendentes antes de adjudicar fatos da cena.",409);
        if(cmd.facts.publicPilotEligibilityConsent===true&&(!cmd.facts.allowWordPilot||!isR4PublicScene(run)))throw new GmCampaignError("Piloto disponível somente em cena pública homologável.",400);
        const facts=authorR4HostFacts(run,{campaignId,sessionId,runId:activeRunRow.id,revision:sess.revision+1},userId,cmd.facts);
        if(!facts)throw new GmCampaignError("Fatos da cena incompletos ou inconsistentes.",400);
        run.r4HostFacts=facts;
        await tx.update(gmEncounterRun).set({data:run,updatedAt:now}).where(eq(gmEncounterRun.id,activeRunRow.id));
        await appendEvent(tx,{campaignId,sessionId,visibility:"gm-secret",kind:"system",actorUserId:userId,
          summary:"Fatos da cena adjudicados pelo Mestre (Palavras Divinas; apenas referência)."});
        break;
      }

      case "gm_intervene": {
        if (!isGm) throw new GmCampaignError("Apenas o mestre pode realizar intervenções.", 403);
        if (!activeRunRow) throw new GmCampaignError("Não há encontro em andamento.", 409);
        let result;
        try {
          result = applyGmIntervention(activeRunRow.data, cmd.intervention, nowIso);
        } catch (err) {
          throw new GmCampaignError(
            err instanceof Error ? err.message : "Intervenção inválida.",
            400,
          );
        }
        const preReconcileLogLen = result.run.combat.log.length;
        reconcileEnlargePersonSuppression(result.run.combat,ev=>result.run.combat.log.push(ev));
        const reconciled = reconcileCombatPendingRolls(
          result.run.combat,
          nowMs,
          combatApplyOpts(result.run),
        );
        if (reconciled.changed) {
          result.run = { ...result.run, combat: reconciled.combat };
        }
        const syncedRun = syncRunAooClock(syncRunVisionMemory(result.run), camp.settings, now);
        await tx
          .update(gmEncounterRun)
          .set({ data: syncedRun, updatedAt: now })
          .where(eq(gmEncounterRun.id, activeRunRow.id));
        await syncCombatHeroVitals(tx, campaignId, syncedRun, nowIso);

        await appendEvent(tx, {
          campaignId,
          sessionId,
          visibility: "public",
          kind: "gm-intervention",
          actorUserId: userId,
          summary: result.summary,
          payload: {
            kind: cmd.intervention.kind,
            reason: cmd.intervention.reason,
          },
        });
        const settledEvents = syncedRun.combat.log.slice(preReconcileLogLen);
        for (const ev of settledEvents) {
          await appendEvent(tx, {
            campaignId,
            sessionId,
            visibility: "public",
            kind: "combat",
            actorUserId: userId,
            summary: ev.message,
            payload: buildCombatRollEventPayload(ev, syncedRun.combat),
          });
        }
        break;
      }

      case "roll_check": {
        let effectiveCheck = cmd.check;
        if (!isGm) {
          if (cmd.check.visibility !== "public") {
            throw new GmCampaignError("Jogadores só podem realizar rolagens públicas.", 403);
          }
          if (cmd.check.mode === "dice") {
            if (!camp.settings.allowPlayerFreeRoll) {
              throw new GmCampaignError(
                "Rolagem livre de dados está desabilitada pelo Mestre.",
                403,
              );
            }
          } else {
            if (!ownHero || cmd.check.targetId !== ownHero.heroId) {
              throw new GmCampaignError(
                "Você só pode rolar perícias e resistências da ficha do seu próprio herói.",
                403,
              );
            }
            // Jogador rola de forma aberta (sem forçar CD ou dano de falha)
            effectiveCheck =
              cmd.check.mode === "save"
                ? {
                    mode: "save",
                    targetId: ownHero.heroId,
                    saveType: cmd.check.saveType,
                    sourceLabel: cmd.check.sourceLabel,
                    visibility: "public",
                  }
                : {
                    mode: "skill",
                    targetId: ownHero.heroId,
                    skillId: cmd.check.skillId,
                    sourceLabel: cmd.check.sourceLabel,
                    visibility: "public",
                  };
          }
        }
        const resolved = resolveAdHocCheck({
          check: effectiveCheck,
          seed: randomInt(1, 2147483647),
          combat: activeRunRow?.data.combat ?? null,
          heroes,
        });

        // Se falhou em save com dano configurado pelo GM, aplica no combate ativo ou no HeroVitals
        const saveTargetId = cmd.check.mode === "save" ? cmd.check.targetId : null;
        if (
          isGm &&
          saveTargetId &&
          resolved.appliedDamage &&
          resolved.appliedDamage > 0
        ) {
          if (activeRunRow) {
            const run = structuredClone(activeRunRow.data);
            const target = run.combat.combatants.find((c) => c.id === saveTargetId);
            if (target) {
              target.hp -= resolved.appliedDamage;
              syncHpConditions(target);
              if (cmd.check.visibility === "public") {
                run.combat.log.push({
                  type: "save",
                  actorId: target.id,
                  targetId: target.id,
                  dice: resolved.outcome.dice,
                  bonus: resolved.outcome.bonus,
                  dc: resolved.outcome.dc,
                  total: resolved.outcome.total,
                  check: resolved.outcome,
                  message: resolved.summary,
                });
              }
              await tx
                .update(gmEncounterRun)
                .set({ data: run, updatedAt: now })
                .where(eq(gmEncounterRun.id, activeRunRow.id));
              await syncCombatHeroVitals(tx, campaignId, run, nowIso);
            }
          } else {
            const hero = heroes.find((h) => h.heroId === saveTargetId);
            if (hero) {
              const updatedVitals = {
                ...hero.vitals,
                currentHp: hero.vitals.currentHp - resolved.appliedDamage,
                updatedAt: nowIso,
              };
              await tx
                .update(gmHero)
                .set({ vitals: updatedVitals, updatedAt: now })
                .where(
                  and(
                    eq(gmHero.id, hero.heroId),
                    eq(gmHero.campaignId, campaignId),
                    eq(gmHero.status, "active"),
                    isNull(gmHero.archivedAt),
                  ),
                );
            }
          }
        } else if (activeRunRow && cmd.check.visibility === "public") {
          const run = structuredClone(activeRunRow.data);
          run.combat.log.push({
            type:
              cmd.check.mode === "save"
                ? "save"
                : cmd.check.mode === "dice"
                  ? "dice"
                  : "skill",
            actorId: resolved.outcome.actorId,
            targetId: resolved.outcome.targetId,
            dice: resolved.outcome.dice,
            bonus: resolved.outcome.bonus,
            dc: resolved.outcome.dc,
            total: resolved.outcome.total,
            check: resolved.outcome,
            message: resolved.summary,
          });
          await tx
            .update(gmEncounterRun)
            .set({ data: run, updatedAt: now })
            .where(eq(gmEncounterRun.id, activeRunRow.id));
        }

        extraReceipt = { check: resolved.outcome, summary: resolved.summary };
        await appendEvent(tx, {
          campaignId,
          sessionId,
          visibility: cmd.check.visibility,
          kind: "check",
          actorUserId: userId,
          summary: resolved.summary,
          payload: { check: resolved.outcome },
        });
        break;
      }

      case "pause_session": {
        if (!isGm) throw new GmCampaignError("Apenas o mestre pode pausar a sessão.", 403);
        nextPhase = "paused";
        nextPausedReason = cmd.reason ?? "Pausa solicitada pelo mestre";
        if (activeRunRow) {
          const run = pauseRunClock(activeRunRow.data, now);
          await tx
            .update(gmEncounterRun)
            .set({ status: "paused", data: run, updatedAt: now })
            .where(eq(gmEncounterRun.id, activeRunRow.id));
        }
        await closeActivePcLeasesTx(tx, {
          campaignId,
          sessionId,
          status: "revoked",
          reason: "session_paused",
          actorUserId: userId,
          now,
        });
        await appendEvent(tx, {
          campaignId,
          sessionId,
          visibility: "public",
          kind: "system",
          actorUserId: userId,
          summary: `Sessão pausada${cmd.reason ? `: ${cmd.reason}` : "."}`,
        });
        break;
      }

      case "resume_session": {
        if (!isGm) throw new GmCampaignError("Apenas o mestre pode retomar a sessão.", 403);
        nextPhase = activeRunRow && activeRunRow.status !== "finished" ? "combat" : "scene";
        nextPausedReason = null;
        if (activeRunRow && activeRunRow.status === "paused") {
          const run = resumeRunClock(activeRunRow.data, camp.settings, now);
          await tx
            .update(gmEncounterRun)
            .set({ status: "active", data: run, updatedAt: now })
            .where(eq(gmEncounterRun.id, activeRunRow.id));
        }
        await appendEvent(tx, {
          campaignId,
          sessionId,
          visibility: "public",
          kind: "system",
          actorUserId: userId,
          summary: "Sessão retomada pelo mestre.",
        });
        break;
      }

      case "finish_encounter": {
        if (!isGm) throw new GmCampaignError("Apenas o mestre pode encerrar o encontro.", 403);
        if (!activeRunRow) throw new GmCampaignError("Não há encontro ativo.", 409);
        const run = structuredClone(activeRunRow.data);
        await closeSnaRun(run);
        run.outcome = cmd.outcome;
        if (cmd.note) run.outcomeNote = cmd.note;
        if (cmd.outcome === "party_won") run.combat.status = "party_won";
        else if (cmd.outcome === "party_lost") run.combat.status = "party_lost";
        await syncCombatHeroVitals(tx, campaignId, run, nowIso);
        await tx
          .update(gmEncounterRun)
          .set({ status: "finished", data: run, updatedAt: now })
          .where(eq(gmEncounterRun.id, activeRunRow.id));
        await completeActiveDelegationsInTx(tx, { encounterRunId: activeRunRow.id }, now);
        await closeActivePcLeasesTx(tx, {
          campaignId,
          sessionId,
          encounterRunId: activeRunRow.id,
          status: "completed",
          reason: "encounter_ended",
          actorUserId: userId,
          now,
        });
        const prePartMap = await loadSessionParticipationMapTx(tx, {
          campaignId,
          sessionId,
        });
        const excludedAfterRun = Array.from(prePartMap.values())
          .filter(
            (p) =>
              p.mode === "absent_excluded" && p.deferredAfterRunId === activeRunRow.id,
          )
          .map((p) => p.gmHeroId);
        await closePeerDelegationsOnEncounterEndTx(tx, {
          campaignId,
          sessionId,
          encounterRunId: activeRunRow.id,
          excludedHeroIdsAfterRun: excludedAfterRun,
          now,
        });
        await clearDeferredExclusionsForRunTx(tx, {
          sessionId,
          runId: activeRunRow.id,
          now,
        });
        if (cmd.returnToScene) {
          nextActiveRunId = null;
          nextPhase = "scene";
          const freshHeroes = await loadHeroesWithMembers(tx, campaignId);
          const freshPartMap = await loadSessionParticipationMapTx(tx, {
            campaignId,
            sessionId,
          });
          const { effectiveHeroes: postEffective } = filterEffectiveSessionHeroes(
            freshHeroes,
            freshPartMap,
          );
          nextScene = reconcileSessionSceneParty(nextScene, postEffective);
        }
        await appendEvent(tx, {
          campaignId,
          sessionId,
          visibility: "public",
          kind: "combat",
          actorUserId: userId,
          summary: `Encontro "${run.title}" encerrado (${cmd.outcome})${cmd.note ? `: ${cmd.note}` : "."}`,
        });
        break;
      }

      case "rest_party": {
        if (!isGm) throw new GmCampaignError("Apenas o mestre concede descanso ao grupo.", 403);
        if (sess.phase === "combat") {
          throw new GmCampaignError("Encerre o combate antes de descansar o grupo.", 409);
        }
        // Preserva 100% de PV, magias, efeitos e artefatos de heróis marcados como fora da sessão (`absent_excluded`).
        for (const hero of effectiveHeroes) {
          const fresh = initialHeroVitals(hero.build, nowIso);
          // Avança 8h de tempo de jogo narrativo sobre efeitos ativos e transformações:
          // - rodadas/minutos/<=8h e concentração expiram naturalmente;
          // - buffs >8h (ex.: Vestimenta Mágica 12h ou Magia Persistente 24h) decrementam 8h;
          // - efeitos `durationKind: "permanent"` sobrevivem ao descanso comum.
          const afterRestTime = advanceHeroVitalsGameTime(
            hero.vitals,
            LONG_REST_SECONDS,
            nowIso,
            {
              isLongRest: true,
              effectiveMaxHpSnapshot: true,
              clearTemporaryConditions: Boolean(cmd.clearConditions),
              heroLevel: hero.build.level,
            },
          );
          // D&D 3.5: 1 noite de descanso recupera 1 ponto de dano de atributo por atributo danificado;
          // dreno permanente (`abilityDrain`) nunca é apagado automaticamente por descanso comum.
          let nextAbilityDamage: Partial<Record<"str" | "dex" | "con" | "int" | "wis" | "cha", number>> | undefined;
          if (hero.vitals.abilityDamage) {
            const healed: Partial<Record<"str" | "dex" | "con" | "int" | "wis" | "cha", number>> = {};
            for (const [ab, val] of Object.entries(hero.vitals.abilityDamage)) {
              const rem = Math.max(0, (val ?? 0) - 1);
              if (rem > 0) healed[ab as "str" | "dex" | "con" | "int" | "wis" | "cha"] = rem;
            }
            if (Object.keys(healed).length > 0) nextAbilityDamage = healed;
          }
          const nextRestEpoch = (hero.vitals.spellRestEpoch ?? 1) + 1;
          const heroInstanceIds = (hero.build.inventoryInstances ?? []).map((inst) => inst.instanceId);
          const rechargedDragon = resetArmorDailyChargesOnLegitimateRest(
            afterRestTime.armorDragonshapeCharges,
            {
              trigger: "long-rest-legitimate",
              nextClock: {
                restEpoch: nextRestEpoch,
                day: nextRestEpoch,
                elapsedSeconds: LONG_REST_SECONDS,
              },
              ...(heroInstanceIds.length > 0 ? { eligibleInstanceIds: heroInstanceIds } : {}),
            },
          );
          const updated = {
            ...afterRestTime,
            ...(cmd.fullHeal
              ? { currentHp: fresh.currentHp, maxHpSnapshot: fresh.maxHpSnapshot, nonlethalDamage: 0 }
              : {}),
            spentPreparedEntryIds: [],
            anyspellPreparations: undefined,
            spentSpontaneousSlots: undefined,
            dailyClassResources: undefined,
            abilityDamage: nextAbilityDamage,
            wildShapeUsesSpent: 0,
            ...(Object.keys(rechargedDragon.ledger).length > 0
              ? { armorDragonshapeCharges: rechargedDragon.ledger }
              : { armorDragonshapeCharges: undefined }),
            activeTransformation: undefined,
            spellRestEpoch: nextRestEpoch,
            updatedAt: nowIso,
          };
          const hasBuildAnyspell = Boolean(
            hero.build.grimoire?.anyspellPreparations &&
              Object.keys(hero.build.grimoire.anyspellPreparations).length > 0,
          );
          let nextHeroBuild: CharacterBuild | undefined;
          if (hasBuildAnyspell && hero.build.grimoire) {
            const nextGrimoire = structuredClone(hero.build.grimoire);
            delete nextGrimoire.anyspellPreparations;
            nextGrimoire.revision = (nextGrimoire.revision ?? 0) + 1;
            nextHeroBuild = { ...hero.build, grimoire: nextGrimoire };
            nextScene = {
              ...nextScene,
              sceneState: {
                ...nextScene.sceneState,
                party: nextScene.sceneState.party.map((p) =>
                  p.id === hero.heroId ? nextHeroBuild! : p,
                ),
              },
            };
          }
          await tx
            .update(gmHero)
            .set({
              vitals: updated,
              ...(nextHeroBuild ? { build: nextHeroBuild } : {}),
              updatedAt: now,
            })
            .where(
              and(
                eq(gmHero.id, hero.heroId),
                eq(gmHero.campaignId, campaignId),
                eq(gmHero.status, "active"),
                isNull(gmHero.archivedAt),
              ),
            );
        }
        if (isAnimalCompanionsEnabled() && effectiveHeroes.length > 0 && (cmd.fullHeal || cmd.clearConditions)) {
          const activeCompanions = await tx
            .select()
            .from(heroCompanion)
            .where(
              and(
                eq(heroCompanion.ownerContext, "gm_hero"),
                eq(heroCompanion.campaignId, campaignId),
                eq(heroCompanion.status, "active"),
                inArray(
                  heroCompanion.ownerEntityId,
                  effectiveHeroes.map((h) => h.heroId),
                ),
              ),
            );
          const effectiveHeroById = new Map(effectiveHeroes.map((h) => [h.heroId, h]));
          for (const comp of activeCompanions) {
            if (isCompanionOfficiallyDead(comp.vitals)) continue;
            const ownerHero = effectiveHeroById.get(comp.ownerEntityId);
            let targetMaxHp = comp.vitals.maxHp;
            if (ownerHero) {
              try {
                const cfg = comp.config;
                targetMaxHp = computeAnimalCompanionSheet(ownerHero.build, {
                  id: comp.id,
                  ownerContext: comp.ownerContext,
                  ownerEntityId: comp.ownerEntityId,
                  status: comp.status,
                  speciesId: comp.speciesId,
                  knownTricks: [...(cfg.knownTricks ?? [])],
                  bonusTricks: [...(cfg.bonusTricks ?? [])],
                  feats: [...(cfg.feats ?? [])],
                  skillRanks: { ...(cfg.skillRanks ?? {}) },
                  ...(cfg.bardingArmorId !== undefined ? { bardingArmorId: cfg.bardingArmorId } : {}),
                  ...(cfg.equipment ? { equipment: cloneCompanionEquipmentState(cfg.equipment) } : {}),
                  ...(cfg.legacyAudit ? { legacyAudit: structuredClone(cfg.legacyAudit) } : {}),
                }).maxHp;
              } catch {
                targetMaxHp = comp.vitals.maxHp;
              }
            }
            const reconciledBase = reconcileCompanionVitalsForMaxHp(comp.vitals, targetMaxHp, nowIso);
            let nextCompAbilityDmg:
              | Partial<Record<"str" | "dex" | "con" | "int" | "wis" | "cha", number>>
              | undefined;
            if (comp.vitals.abilityDamage) {
              const healed: Partial<Record<"str" | "dex" | "con" | "int" | "wis" | "cha", number>> = {};
              for (const [ab, val] of Object.entries(comp.vitals.abilityDamage)) {
                const rem = Math.max(0, (val ?? 0) - 1);
                if (rem > 0) healed[ab as "str" | "dex" | "con" | "int" | "wis" | "cha"] = rem;
              }
              if (Object.keys(healed).length > 0) nextCompAbilityDmg = healed;
            }
            const nextVitals = {
              ...reconciledBase.vitals,
              ...(cmd.fullHeal ? { currentHp: targetMaxHp, maxHp: targetMaxHp, nonlethalDamage: 0 } : {}),
              ...(cmd.clearConditions ? { conditions: [] } : {}),
              abilityDamage: nextCompAbilityDmg,
              updatedAt: nowIso,
            };
            await tx
              .update(heroCompanion)
              .set({
                vitals: nextVitals,
                revision: comp.revision + 1,
                updatedAt: now,
              })
              .where(
                and(
                  eq(heroCompanion.id, comp.id),
                  eq(heroCompanion.campaignId, campaignId),
                  eq(heroCompanion.status, "active"),
                ),
              );
          }
        }
        const restClockSeconds = (nextScene.explorationClock?.elapsedSeconds ??
          Math.round((nextScene.explorationClock?.elapsedMinutes ?? 0) * 60)) + LONG_REST_SECONDS;
        nextScene.explorationClock = {elapsedSeconds:restClockSeconds,elapsedMinutes:restClockSeconds/60,
          lastAdvanceLabel:"Descanso completo (+8 h)",updatedAt:nowIso};
        const rechargedArtifacts = await rechargeCampaignArtifactsOnLongRestInTx(tx, {
          campaignId,
          sessionId,
          actorUserId: userId,
          heroIds: effectiveHeroes.map((h) => h.heroId),
          now,
        });
        extraReceipt.rechargedArtifacts = rechargedArtifacts;
        await appendEvent(tx, {
          campaignId,
          sessionId,
          visibility: "public",
          kind: "scene",
          actorUserId: userId,
          summary:
            rechargedArtifacts > 0
              ? `O grupo realizou um descanso longo, recuperando PV, preparações diárias e ${rechargedArtifacts} artefato(s) elegível(is).`
              : "O grupo realizou um descanso longo e recuperou PV e preparações diárias.",
        });
        break;
      }

      case "vision_set_spotted": {
        if (!isGm) throw new GmCampaignError("Apenas o mestre adjudica detecção individual.",403);
        if (!activeRunRow || activeRunRow.status==="finished") throw new GmCampaignError("Adjudicação de percepção indisponível neste encontro.",409);
        const run=structuredClone(activeRunRow.data);
        let applied: ReturnType<typeof adjudicateObservedStealth>;
        try { applied=adjudicateObservedStealth(run,cmd); }
        catch (err) { throw new GmCampaignError(err instanceof Error ? err.message : "Adjudicação de percepção indisponível.",400); }
        run.vision=applied.vision;
        await tx.update(gmEncounterRun).set({data:syncRunVisionMemory(run),updatedAt:now})
          .where(eq(gmEncounterRun.id,activeRunRow.id));
        extraReceipt={summary:applied.summary};
        await appendEvent(tx,{campaignId,sessionId,visibility:"gm-secret",kind:"scene",actorUserId:userId,summary:applied.summary});
        break;
      }

      case "vision_configure":
      case "vision_upsert_light":
      case "vision_remove_light":
      case "vision_gm_brush":
      case "vision_set_stealth": {
        if (!isGm) throw new GmCampaignError("Apenas o mestre controla o Cloud of War e a iluminação.", 403);
        let summary: string;
        if (activeRunRow && activeRunRow.status !== "finished") {
          const run = structuredClone(activeRunRow.data);
          const applied = applyVisionCommandToState(run.vision, run.combat.map, cmd);
          run.vision = applied.vision;
          const synced = syncRunVisionMemory(run);
          summary = applied.summary;
          await tx
            .update(gmEncounterRun)
            .set({ data: synced, updatedAt: now })
            .where(eq(gmEncounterRun.id, activeRunRow.id));
        } else {
          const applied = applyVisionCommandToState(
            nextScene.vision,
            nextScene.sceneState.map,
            cmd,
          );
          nextScene.vision = applied.vision;
          nextScene = syncSceneVisionMemory(nextScene);
          summary = applied.summary;
        }
        extraReceipt = { summary };
        await appendEvent(tx, {
          campaignId,
          sessionId,
          visibility:
            cmd.type === "vision_gm_brush" || cmd.type === "vision_set_stealth"
              ? "gm-secret"
              : "public",
          kind: "scene",
          actorUserId: userId,
          summary,
        });
        break;
      }

      case "hero_toggle_light": {
        const targetHero = heroes.find((h) => h.heroId === cmd.heroId);
        if (!targetHero) {
          throw new GmCampaignError("Herói não encontrado na campanha.", 404);
        }
        if (!isGm && ownHero?.heroId !== cmd.heroId) {
          throw new GmCampaignError("Você só pode acender ou apagar luz do seu próprio herói.", 403);
        }
        if (!isGm && cmd.active && !(targetHero.build.bag ?? []).includes(cmd.itemId)) {
          throw new GmCampaignError("Seu herói não possui este item de iluminação na mochila.", 400);
        }
        let summary: string;
        if (activeRunRow && activeRunRow.status !== "finished") {
          const run = structuredClone(activeRunRow.data);
          const toggled = toggleHeroLightInVision(
            run.vision,
            targetHero.heroId,
            targetHero.build.name,
            cmd.itemId,
            cmd.active,
          );
          run.vision = toggled.vision;
          const synced = syncRunVisionMemory(run);
          summary = toggled.summary;
          await tx
            .update(gmEncounterRun)
            .set({ data: synced, updatedAt: now })
            .where(eq(gmEncounterRun.id, activeRunRow.id));
        } else {
          const toggled = toggleHeroLightInVision(
            nextScene.vision,
            targetHero.heroId,
            targetHero.build.name,
            cmd.itemId,
            cmd.active,
          );
          nextScene.vision = toggled.vision;
          nextScene = syncSceneVisionMemory(nextScene);
          summary = toggled.summary;
        }
        extraReceipt = { summary };
        await appendEvent(tx, {
          campaignId,
          sessionId,
          visibility: "public",
          kind: "scene",
          actorUserId: userId,
          summary,
        });
        break;
      }

      case "gm_grant_loot": {
        if (!isGm) throw new GmCampaignError("Apenas o mestre pode conceder saque ou ouro.", 403);
        const [heroRow] = await tx
          .select()
          .from(gmHero)
          .where(
            and(
              eq(gmHero.id, cmd.heroId),
              eq(gmHero.campaignId, campaignId),
              eq(gmHero.status, "active"),
              isNull(gmHero.archivedAt),
            ),
          );
        if (!heroRow) throw new GmCampaignError("Herói não encontrado nesta campanha.", 404);
        if (!cmd.itemId && !cmd.goldDeltaCp) {
          throw new GmCampaignError("Informe ouro ou um item do compêndio para conceder.", 400);
        }
        const entry = cmd.itemId ? findCompendiumEntry(cmd.itemId) : null;
        if (cmd.itemId && !entry) {
          throw new GmCampaignError(`Item desconhecido no compêndio: ${cmd.itemId}`, 400);
        }
        let granted;
        try {
          granted = applyGmGrantLootToBuild(heroRow.build, {
            campaignId,
            goldDeltaCp: cmd.goldDeltaCp,
            ...(entry ? { entry } : {}),
            quantity: cmd.quantity,
            identified: cmd.identified,
            note: cmd.note,
            nowIso,
          });
        } catch (err) {
          throw new GmCampaignError(
            err instanceof Error ? err.message : "Não foi possível conceder este item.",
            400,
          );
        }

        await tx
          .update(gmHero)
          .set({ build: granted.build, updatedAt: now })
          .where(and(eq(gmHero.id, heroRow.id), eq(gmHero.campaignId, campaignId)));

        // Isolamento 100% da ficha da campanha (gm_hero): nunca espelha saque para character global.

        nextScene = {
          ...nextScene,
          sceneState: {
            ...nextScene.sceneState,
            party: nextScene.sceneState.party.map((p) =>
              p.id === heroRow.id ? granted.build : p,
            ),
          },
        };

        await appendEvent(tx, {
          campaignId,
          sessionId,
          visibility: "public",
          kind: "gm-intervention",
          actorUserId: userId,
          summary: `${heroRow.name} recebeu ${granted.publicLabel}${cmd.note ? ` (${cmd.note})` : ""}.`,
          payload: {
            heroId: heroRow.id,
            goldDeltaCp: granted.goldDeltaCp,
            identified: cmd.identified !== false,
            grantedCount: granted.grantedInstances.length,
          },
        });
        if (cmd.identified === false && granted.grantedInstances.length > 0) {
          await appendEvent(tx, {
            campaignId,
            sessionId,
            visibility: "gm-secret",
            kind: "gm-intervention",
            actorUserId: userId,
            summary: `[Segredo] Item real concedido a ${heroRow.name}: ${granted.secretLabel}.`,
            payload: {
              heroId: heroRow.id,
              instanceIds: granted.grantedInstances.map((i) => i.instanceId),
              itemId: entry?.id,
            },
          });
        }
        extraReceipt.grantedInstanceIds = granted.grantedInstances.map((i) => i.instanceId);
        break;
      }

      case "gm_identify_item": {
        if (!isGm) throw new GmCampaignError("Apenas o mestre pode identificar itens.", 403);
        const [heroRow] = await tx
          .select()
          .from(gmHero)
          .where(
            and(
              eq(gmHero.id, cmd.heroId),
              eq(gmHero.campaignId, campaignId),
              eq(gmHero.status, "active"),
              isNull(gmHero.archivedAt),
            ),
          );
        if (!heroRow) throw new GmCampaignError("Herói não encontrado nesta campanha.", 404);

        const identified = applyGmIdentifyItemOnBuild(heroRow.build, cmd.instanceId);
        if (!identified.ok) throw new GmCampaignError(identified.error, 400);

        await tx
          .update(gmHero)
          .set({ build: identified.build, updatedAt: now })
          .where(and(eq(gmHero.id, heroRow.id), eq(gmHero.campaignId, campaignId)));

        // Isolamento 100% da ficha da campanha (gm_hero): nunca espelha identificação para character global.

        nextScene = {
          ...nextScene,
          sceneState: {
            ...nextScene.sceneState,
            party: nextScene.sceneState.party.map((p) =>
              p.id === heroRow.id ? identified.build : p,
            ),
          },
        };

        await appendEvent(tx, {
          campaignId,
          sessionId,
          visibility: "public",
          kind: "gm-intervention",
          actorUserId: userId,
          summary: `Item identificado em ${heroRow.name}: ${identified.itemNamePt}${cmd.note ? ` (${cmd.note})` : ""}.`,
          payload: {
            heroId: heroRow.id,
            instanceId: cmd.instanceId,
            itemNamePt: identified.itemNamePt,
          },
        });
        extraReceipt.itemNamePt = identified.itemNamePt;
        break;
      }

      case "gm_log_manual_effect": {
        if (!isGm) throw new GmCampaignError("Apenas o mestre pode registrar arbitragem manual.", 403);
        let rollSummary = "";
        let rollPayload: Record<string, unknown> | undefined;
        if (cmd.rollExpr) {
          const rng = createRng(randomInt(1, 2_147_483_647));
          const parsed = parseDice(cmd.rollExpr);
          const rolled = rollDice(rng, cmd.rollExpr);
          rollSummary = ` · Rolagem ${cmd.rollExpr} = ${rolled.total} [${rolled.rolls.join(", ")}]`;
          rollPayload = {
            expr: cmd.rollExpr,
            total: rolled.total,
            rolls: rolled.rolls,
            dice: rolled.rolls.map((value) => ({ sides: parsed.sides, value })),
          };
        }
        await appendEvent(tx, {
          campaignId,
          sessionId,
          visibility: cmd.visibility,
          kind: "gm-intervention",
          actorUserId: userId,
          summary: `[Arbitragem] ${cmd.title}: ${cmd.summary}${rollSummary}`,
          payload: {
            ...(cmd.compendiumId ? { compendiumId: cmd.compendiumId } : {}),
            ...(rollPayload ? { roll: rollPayload } : {}),
          },
        });
        if (rollPayload) extraReceipt.roll = rollPayload;
        break;
      }

      case "artifact_activate_power": {
        if (!isGmArtifactsEnabled()) {
          throw new GmCampaignError("Artefatos personalizados de campanha indisponíveis.", 404);
        }
        const [instRow] = await tx
          .select()
          .from(gmArtifactInstance)
          .where(
            and(
              eq(gmArtifactInstance.id, cmd.instanceId),
              eq(gmArtifactInstance.campaignId, campaignId),
            ),
          )
          .for("update");
        if (!instRow) throw new GmCampaignError("Instância de artefato não encontrada.", 404);
        if (cmd.expectedRevision !== undefined && instRow.revision !== cmd.expectedRevision) {
          throw new GmCampaignError(
            "Este artefato foi atualizado por outra ação. Sincronize e tente novamente.",
            409,
            instRow.revision,
          );
        }
        if (instRow.holderKind !== "hero" || !instRow.holderId) {
          throw new GmCampaignError("Este artefato não está sob posse de um herói.", 409);
        }
        const [heroRow] = await tx
          .select()
          .from(gmHero)
          .where(
            and(
              eq(gmHero.id, instRow.holderId),
              eq(gmHero.campaignId, campaignId),
              eq(gmHero.status, "active"),
              isNull(gmHero.archivedAt),
            ),
          )
          .for("update");
        if (!heroRow) throw new GmCampaignError("Herói portador não encontrado.", 404);
        if (!isGm && heroRow.ownerId !== userId) {
          throw new GmCampaignError("Você só pode ativar artefatos do seu próprio herói.", 403);
        }

        const [defRow] = await tx
          .select()
          .from(gmArtifactDefinition)
          .where(
            and(
              eq(gmArtifactDefinition.id, instRow.definitionId),
              eq(gmArtifactDefinition.campaignId, campaignId),
            ),
          );
        if (!defRow || defRow.state !== "active" || defRow.archivedAt) {
          throw new GmCampaignError("Este artefato não está ativo nesta campanha.", 409);
        }
        const definition = rowToArtifactDefinition(defRow);
        const instance = rowToArtifactInstance(instRow);
        const power = definition.powers.find((p) => p.id === cmd.powerId);
        if (!power) throw new GmCampaignError("Poder não encontrado no artefato.", 404);
        if (!isGm && (definition.visibility === "gm-secret" || power.visibility === "gm-secret")) {
          throw new GmCampaignError("Você não tem acesso a este poder.", 403);
        }

        if (power.kind === "narrative-revelation") {
          throw new GmCampaignError(
            "Revelações narrativas exigem preparação e confirmação explícita do Mestre.",
            400,
          );
        }

        if (power.kind === "substitute-prepared-spell") {
          if (!cmd.sacrificedEntryId || !cmd.targetSpellId) {
            throw new GmCampaignError(
              "Informe a preparação a sacrificar e a magia alternativa desejada.",
              400,
            );
          }
          const targetSpell = resolveCompendiumSubstitutionSpell(cmd.targetSpellId);
          if (!targetSpell) {
            throw new GmCampaignError(`Magia desconhecida no compêndio: ${cmd.targetSpellId}`, 400);
          }

          const defMap = new Map([[definition.id, definition]]);
          const freshPowers = buildCombatantArtifactPowers(defMap, [instance]);

          if (sess.phase === "combat" && activeRunRow) {
            const run = structuredClone(activeRunRow.data);
            if (run.combat.pendingAoo || run.combat.pendingHellfireShield) {
              throw new GmCampaignError("Resolva a reação pendente primeiro.", 409);
            }
            const active = currentActor(run.combat);
            if (active.id !== heroRow.id) {
              throw new GmCampaignError("Só é possível ativar este poder no turno do portador.", 409);
            }
            const actorIdx = run.combat.combatants.findIndex((c) => c.id === heroRow.id);
            if (actorIdx < 0) {
              throw new GmCampaignError("Herói portador não está neste combate.", 409);
            }
            // Garante snapshot autoritativo atualizado diretamente do banco antes de validar
            const otherPowers = (run.combat.combatants[actorIdx]!.artifactPowers ?? []).filter(
              (p) => p.instanceId !== instance.id,
            );
            run.combat.combatants[actorIdx]!.artifactPowers = [...otherPowers, ...freshPowers];

            const prevLogLen = run.combat.log.length;
            try {
              run.combat = applyAction(
                run.combat,
                {
                  type: "artifact-cast",
                  actorId: heroRow.id,
                  artifactInstanceId: instance.id,
                  artifactPowerId: power.id,
                  sacrificedEntryId: cmd.sacrificedEntryId,
                  spellId: cmd.targetSpellId,
                  ...(cmd.targetId ? { targetId: cmd.targetId } : {}),
                  ...(cmd.defensive ? { defensive: true } : {}),
                },
                {
                  ...combatApplyOpts(run),
                  resolveSubstitutionSpell: resolveCompendiumSubstitutionSpell,
                },
              );
            } catch (err) {
              throw new GmCampaignError(
                err instanceof Error ? err.message : "Não foi possível conjurar via artefato.",
                400,
              );
            }

            if (run.vision?.stealthedUnits?.[heroRow.id]) {
              delete run.vision.stealthedUnits[heroRow.id];
            }

            const newLogs = run.combat.log.slice(prevLogLen);
            const castSummary =
              newLogs.map((l) => l.message).join(" ") ||
              `${heroRow.name} ativou ${power.name} (${definition.name}).`;

            const spentResult = await lockAndSpendArtifactPowerChargeInTx(tx, {
              campaignId,
              sessionId,
              instanceId: instance.id,
              powerId: power.id,
              expectedHolderHeroId: heroRow.id,
              actorUserId: userId,
              summary: castSummary,
              payload: {
                sacrificedEntryId: cmd.sacrificedEntryId,
                targetSpellId: cmd.targetSpellId,
                inCombat: true,
              },
              now,
            });

            const syncedRun = syncRunAooClock(syncRunVisionMemory(run), camp.settings, now);
            await tx
              .update(gmEncounterRun)
              .set({ data: syncedRun, updatedAt: now })
              .where(eq(gmEncounterRun.id, activeRunRow.id));
            await syncCombatHeroVitals(tx, campaignId, syncedRun, nowIso);

            await appendEvent(tx, {
              campaignId,
              sessionId,
              visibility: "public",
              kind: "combat",
              actorUserId: userId,
              summary: castSummary,
              payload: {
                artifactInstanceId: instance.id,
                powerId: power.id,
                targetSpellId: cmd.targetSpellId,
                remainingUses: spentResult.remainingUses,
              },
            });
            extraReceipt.remainingUses = spentResult.remainingUses;
            extraReceipt.instanceRevision = spentResult.instance.revision;
            break;
          }

          // Ativação fora de combate (fase de cena)
          const simCombatant = combatantFromBuild(
            { ...structuredClone(heroRow.build), id: heroRow.id, ownerId: heroRow.ownerId },
            { x: 0, y: 0 },
          );
          applyHeroVitalsToCombatant(simCombatant, heroRow.vitals);
          simCombatant.artifactPowers = freshPowers;

          const val = validateSpellSubstitution({
            actor: simCombatant,
            artifactInstanceId: instance.id,
            artifactPowerId: power.id,
            sacrificedEntryId: cmd.sacrificedEntryId,
            targetSpell,
            inCombat: false,
          });
          if (!val.ok) {
            throw new GmCampaignError(val.error, 400);
          }

          const nextSpent = Array.from(
            new Set([...(heroRow.vitals.spentPreparedEntryIds ?? []), val.sacrificedEntry.entryId]),
          );
          await tx
            .update(gmHero)
            .set({
              vitals: {
                ...heroRow.vitals,
                spentPreparedEntryIds: nextSpent,
                updatedAt: nowIso,
              },
              updatedAt: now,
            })
            .where(
              and(
                eq(gmHero.id, heroRow.id),
                eq(gmHero.status, "active"),
                isNull(gmHero.archivedAt),
              ),
            );

          const summary = `${heroRow.name} ativa ${power.name} (${definition.name}): sacrifica preparação de ${val.sacrificedCircle}º círculo e conjura ${val.targetSpell.namePt} (${val.targetCircle}º círculo · CD ${val.spellDc} · NC ${val.casterLevel} · Comp.: ${val.componentsLabelPt})${val.requiresManualAdjudication ? " [Adjudicação manual do Mestre]" : ""}.`;
          const spentResult = await lockAndSpendArtifactPowerChargeInTx(tx, {
            campaignId,
            sessionId,
            instanceId: instance.id,
            powerId: power.id,
            expectedHolderHeroId: heroRow.id,
            actorUserId: userId,
            summary,
            payload: {
              sacrificedEntryId: val.sacrificedEntry.entryId,
              targetSpellId: val.targetSpell.id,
              targetCircle: val.targetCircle,
              spellDc: val.spellDc,
              inCombat: false,
              manualAdjudication: val.requiresManualAdjudication,
            },
            now,
          });

          await appendEvent(tx, {
            campaignId,
            sessionId,
            visibility: "public",
            kind: "scene",
            actorUserId: userId,
            summary,
            payload: {
              artifactInstanceId: instance.id,
              powerId: power.id,
              targetSpellId: val.targetSpell.id,
              remainingUses: spentResult.remainingUses,
              manualAdjudication: val.requiresManualAdjudication,
            },
          });
          extraReceipt.remainingUses = spentResult.remainingUses;
          extraReceipt.instanceRevision = spentResult.instance.revision;
          break;
        }

        // power.kind === "gm-adjudicated"
        if (!isGm && !power.payload.allowPlayerTrigger) {
          throw new GmCampaignError("Este poder de artefato exige ativação pelo Mestre.", 403);
        }
        if (power.conditions.requireIdentified && !instance.identified) {
          throw new GmCampaignError("Este artefato ainda não foi identificado.", 400);
        }
        if (power.conditions.requireEquipped && instance.equipState !== "equipped") {
          throw new GmCampaignError(`${definition.name} precisa estar equipado para usar ${power.name}.`, 400);
        }
        if (power.conditions.disableWhenMelded && activeRunRow) {
          const liveActor = activeRunRow.data.combat.combatants.find((c) => c.id === heroRow.id);
          if (liveActor?.meldedEquipment) {
            throw new GmCampaignError(
              `${power.name} está desativado enquanto o equipamento estiver fundido.`,
              400,
            );
          }
        }

        let rollSummary = "";
        let rollPayload: Record<string, unknown> | undefined;
        if (power.payload.rollExpr) {
          const rng = createRng(randomInt(1, 2_147_483_647));
          const rolled = rollDice(rng, power.payload.rollExpr);
          rollSummary = ` · Rolagem ${power.payload.rollExpr} = ${rolled.total} [${rolled.rolls.join(", ")}]`;
          rollPayload = { expr: power.payload.rollExpr, total: rolled.total, rolls: rolled.rolls };
        }

        const summary = `[Artefato · Arbitragem] ${heroRow.name} ativou ${power.name} (${definition.name}): ${power.payload.ruleSummaryPt}${rollSummary}${cmd.note ? ` — ${cmd.note}` : ""}`;
        const spentResult = await lockAndSpendArtifactPowerChargeInTx(tx, {
          campaignId,
          sessionId,
          instanceId: instance.id,
          powerId: power.id,
          expectedHolderHeroId: heroRow.id,
          actorUserId: userId,
          summary,
          payload: { ...(rollPayload ? { roll: rollPayload } : {}), ...(cmd.note ? { note: cmd.note } : {}) },
          now,
        });

        await appendEvent(tx, {
          campaignId,
          sessionId,
          visibility: "public",
          kind: "gm-intervention",
          actorUserId: userId,
          summary,
          payload: {
            artifactInstanceId: instance.id,
            powerId: power.id,
            remainingUses: spentResult.remainingUses,
            ...(rollPayload ? { roll: rollPayload } : {}),
          },
        });
        extraReceipt.remainingUses = spentResult.remainingUses;
        extraReceipt.instanceRevision = spentResult.instance.revision;
        if (rollPayload) extraReceipt.roll = rollPayload;
        break;
      }

      case "artifact_reveal": {
        if (!isGm) throw new GmCampaignError("Apenas o mestre pode revelar visões de artefatos.", 403);
        if (!isGmArtifactsEnabled()) {
          throw new GmCampaignError("Artefatos personalizados de campanha indisponíveis.", 404);
        }
        const [rev] = await tx
          .select()
          .from(gmArtifactRevelation)
          .where(
            and(
              eq(gmArtifactRevelation.id, cmd.revelationId),
              eq(gmArtifactRevelation.campaignId, campaignId),
              eq(gmArtifactRevelation.instanceId, cmd.instanceId),
            ),
          )
          .for("update");
        if (!rev) throw new GmCampaignError("Revelação não encontrada.", 404);
        if (cmd.expectedRevision !== undefined && rev.revision !== cmd.expectedRevision) {
          throw new GmCampaignError("Conflito de revisão na revelação.", 409, rev.revision);
        }
        const [instRow] = await tx
          .select()
          .from(gmArtifactInstance)
          .where(
            and(
              eq(gmArtifactInstance.id, cmd.instanceId),
              eq(gmArtifactInstance.campaignId, campaignId),
            ),
          );
        if (!instRow) throw new GmCampaignError("Instância de artefato não encontrada.", 404);

        const validMembers = await tx
          .select({ userId: gmMember.userId })
          .from(gmMember)
          .where(
            and(
              eq(gmMember.campaignId, campaignId),
              eq(gmMember.status, "active"),
              inArray(gmMember.userId, cmd.audienceUserIds),
            ),
          );
        const validIds = validMembers.map((m) => m.userId);
        if (validIds.length === 0) {
          throw new GmCampaignError("Selecione ao menos um destinatário ativo da campanha.", 400);
        }

        const mergedAudience = Array.from(new Set([...(rev.audienceUserIds ?? []), ...validIds]));
        const nextRevoked = (rev.revokedUserIds ?? []).filter((id) => !validIds.includes(id));

        await tx
          .update(gmArtifactRevelation)
          .set({
            status: "revealed",
            publishedTitle: rev.title,
            publishedText: rev.draftText,
            publishedAssetId: rev.draftAssetId,
            audienceUserIds: mergedAudience,
            revokedUserIds: nextRevoked,
            revealedAt: now,
            revealedSessionId: sessionId,
            revokedAt: null,
            revision: rev.revision + 1,
            updatedAt: now,
          })
          .where(eq(gmArtifactRevelation.id, rev.id));

        await tx.insert(gmArtifactCustodyLog).values({
          id: randomUUID(),
          campaignId,
          definitionId: instRow.definitionId,
          instanceId: instRow.id,
          sessionId,
          actorUserId: userId,
          action: "revelation_published",
          summary: `Revelação "${rev.title}" divulgada em sessão para ${validIds.length} destinatário(s).`,
          payload: { revelationId: rev.id, audienceUserIds: validIds },
          createdAt: now,
        });

        await appendEvent(tx, {
          campaignId,
          sessionId,
          visibility: "actor-private",
          audienceUserIds: validIds,
          kind: "scene",
          actorUserId: userId,
          summary: `[Visão / Revelação] ${rev.title}: ${rev.draftText}`,
          payload: {
            revelationId: rev.id,
            instanceId: instRow.id,
            powerId: rev.powerId,
            ...(rev.draftAssetId ? { assetId: rev.draftAssetId } : {}),
          },
        });
        extraReceipt.revelationId = rev.id;
        extraReceipt.audienceUserIds = validIds;
        break;
      }

      case "gm_request_check": {
        if (!isGm) throw new GmCampaignError("Apenas o mestre pode pedir testes aos jogadores.", 403);
        if (cmd.mode === "save" && !cmd.saveType) {
          throw new GmCampaignError("Informe o tipo de resistência (Fort/Ref/Vont).", 400);
        }
        if (cmd.mode === "skill" && !cmd.skillId) {
          throw new GmCampaignError("Informe a perícia do teste.", 400);
        }
        // An explicit GM context, never trap existence/identity in the player payload.
        if(cmd.trapSearch===true){
          if(cmd.mode!=="skill"||cmd.skillId!=="search"||cmd.showDcToPlayers||cmd.failDamage||cmd.targetHeroIds==="all"||cmd.targetHeroIds.length!==1||
            sess.phase!=="scene"||activeRunRow||nextScene.sceneMode==="theater")throw new GmCampaignError("Procurar armadilhas exige teste individual de Procurar em exploração tática, com CD secreta.",400);
          const targetId=cmd.targetHeroIds[0]!;
          const placement=nextScene.sceneState.placements[targetId];
          if(!effectiveHeroes.some(h=>h.heroId===targetId)||!placement||placement.stance==="sleeping")throw new GmCampaignError("Herói indisponível para Procurar.",400);
        }
        const timerMode = camp.settings?.rollTimerMode ?? "timed-10s";
        const req: GmPendingCheckRequest = {
          id: `req-${randomUUID().slice(0, 8)}`,
          mode: cmd.mode,
          ...(cmd.saveType ? { saveType: cmd.saveType } : {}),
          ...(cmd.skillId ? { skillId: cmd.skillId } : {}),
          dc: cmd.dc,
          ...(cmd.showDcToPlayers ? { showDcToPlayers: true } : {}),
          ...(cmd.failDamage && cmd.failDamage > 0 ? { failDamage: cmd.failDamage } : {}),
          label: cmd.trapSearch ? "Procurar armadilhas" : cmd.label,
          ...(cmd.trapSearch ? {trapSearch:true as const} : {}),
          targetHeroIds: cmd.targetHeroIds,
          fulfilledHeroIds: [],
          createdAt: nowIso,
          deadlineAtMs:
            timerMode === "timed-10s" ? nowMs + DEFAULT_INTERACTIVE_ROLL_TIMEOUT_MS : null,
          sourceKind: "gm-request",
        };
        const existing = [...(nextScene.pendingCheckRequests ?? []), req].slice(-10);
        nextScene.pendingCheckRequests = existing;
        const targetLabel =
          cmd.targetHeroIds === "all"
            ? "todo o grupo"
            : cmd.targetHeroIds
                .map((hid) => heroes.find((h) => h.heroId === hid)?.build.name ?? hid)
                .join(", ");
        const checkKindLabel =
          cmd.mode === "save"
            ? cmd.saveType === "fort"
              ? "Fortitude"
              : cmd.saveType === "ref"
                ? "Reflexos"
                : "Vontade"
            : (cmd.skillId ?? "Perícia");
        await appendEvent(tx, {
          campaignId,
          sessionId,
          visibility: "public",
          kind: "scene",
          actorUserId: userId,
          summary: `Mestre pediu teste de ${checkKindLabel} (${req.label}) para ${targetLabel}${req.showDcToPlayers ? ` · CD ${req.dc}` : ""}.`,
          payload: { requestId: req.id },
        });
        extraReceipt = { requestId: req.id };
        break;
      }

      case "player_fulfill_check": {
        const requests = [...(nextScene.pendingCheckRequests ?? [])];
        const reqIdx = requests.findIndex((r) => r.id === cmd.requestId);
        if (reqIdx < 0) {
          throw new GmCampaignError("Pedido de teste não encontrado ou já encerrado.", 404);
        }
        const req = structuredClone(requests[reqIdx]!);
        const targetHeroId = isGm && cmd.heroId ? cmd.heroId : ownHero?.heroId;
        if (!targetHeroId) {
          throw new GmCampaignError("Herói não vinculado para responder ao teste.", 400);
        }
        const activeLeases = activeRunRow
          ? (
              await loadActivePcLeasesForRunTx(
                tx,
                {
                  campaignId,
                  sessionId: sess.id,
                  encounterRunId: activeRunRow.id,
                },
                { forUpdate: true },
              )
            ).filter((l) => l.status === "active" && l.expiresAtMs > nowMs)
          : [];
        const activeHeroLease = activeLeases.find((l) => l.combatantId === targetHeroId);
        if (isGm && cmd.heroId && cmd.heroId !== ownHero?.heroId) {
          // GM só pode rolar pedido de teste por PC ausente se houver delegação temporária `gm_manual` ativa dentro do TTL
          if (activeHeroLease?.controller !== "gm_manual") {
            throw new GmCampaignError(
              "Aguardando rolagem do jogador dono do herói (Mestre não pode forçar dado sem delegação de ausência ativa).",
              403,
            );
          }
        } else if (
          !isGm &&
          (activeHeroLease?.controller === "gm_manual" ||
            activeHeroLease?.controller === "game_ai")
        ) {
          throw new GmCampaignError(
            "Controle temporário ativo neste personagem; retome o controle antes de rolar.",
            409,
          );
        }
        if (
          req.targetHeroIds === "all" &&
          excludedHeroIdSet.has(targetHeroId)
        ) {
          throw new GmCampaignError(
            "Este herói está fora da sessão atual e não participa deste teste coletivo.",
            403,
          );
        }
        if (
          req.targetHeroIds !== "all" &&
          !req.targetHeroIds.includes(targetHeroId)
        ) {
          throw new GmCampaignError("Este pedido de teste não é destinado a este herói.", 403);
        }
        if (req.fulfilledHeroIds.includes(targetHeroId)) {
          throw new GmCampaignError("Este herói já respondeu a este pedido de teste.", 409);
        }

        const resolved = resolveAdHocCheck({
          check:
            req.mode === "save"
              ? {
                  mode: "save",
                  targetId: targetHeroId,
                  saveType: req.saveType ?? "ref",
                  dc: req.dc,
                  sourceLabel: req.label,
                  visibility: "public",
                  ...(req.failDamage ? { failDamage: req.failDamage } : {}),
                }
              : {
                  mode: "skill",
                  targetId: targetHeroId,
                  skillId: req.skillId ?? "spot",
                  dc: req.dc,
                  sourceLabel: req.label,
                  visibility: "public",
                },
          seed: randomInt(1, 2147483647),
          combat: activeRunRow?.data.combat ?? null,
          heroes,
          trapSearchVerified:req.trapSearch===true&&sess.phase==="scene"&&!activeRunRow,
        });

        // Aplica dano de falha se configurado
        if (req.mode === "save" && resolved.appliedDamage && resolved.appliedDamage > 0) {
          if (activeRunRow) {
            const run = structuredClone(activeRunRow.data);
            const target = run.combat.combatants.find((c) => c.id === targetHeroId);
            if (target) {
              target.hp -= resolved.appliedDamage;
              syncHpConditions(target);
              run.combat.log.push({
                type: "save",
                actorId: target.id,
                targetId: target.id,
                dice: resolved.outcome.dice,
                bonus: resolved.outcome.bonus,
                dc: resolved.outcome.dc,
                total: resolved.outcome.total,
                check: resolved.outcome,
                message: resolved.summary,
              });
              await tx
                .update(gmEncounterRun)
                .set({ data: run, updatedAt: now })
                .where(eq(gmEncounterRun.id, activeRunRow.id));
              await syncCombatHeroVitals(tx, campaignId, run, nowIso);
            }
          } else {
            const hero = heroes.find((h) => h.heroId === targetHeroId);
            if (hero) {
              await tx
                .update(gmHero)
                .set({
                  vitals: {
                    ...hero.vitals,
                    currentHp: hero.vitals.currentHp - resolved.appliedDamage,
                    updatedAt: nowIso,
                  },
                  updatedAt: now,
                })
                .where(
                  and(
                    eq(gmHero.id, hero.heroId),
                    eq(gmHero.campaignId, campaignId),
                    eq(gmHero.status, "active"),
                    isNull(gmHero.archivedAt),
                  ),
                );
            }
          }
        } else if (activeRunRow&&!req.trapSearch) {
          const run = structuredClone(activeRunRow.data);
          run.combat.log.push({
            type: req.mode === "save" ? "save" : "skill",
            actorId: resolved.outcome.actorId,
            targetId: resolved.outcome.targetId,
            dice: resolved.outcome.dice,
            bonus: resolved.outcome.bonus,
            dc: resolved.outcome.dc,
            total: resolved.outcome.total,
            check: resolved.outcome,
            message: resolved.summary,
          });
          await tx
            .update(gmEncounterRun)
            .set({ data: run, updatedAt: now })
            .where(eq(gmEncounterRun.id, activeRunRow.id));
        }

        req.fulfilledHeroIds.push(targetHeroId);
        const expectedHeroIds =
          req.targetHeroIds === "all"
            ? effectiveHeroes.map((h) => h.heroId)
            : req.targetHeroIds;
        const allDone = expectedHeroIds.every((id) => req.fulfilledHeroIds.includes(id));
        if (allDone) {
          requests.splice(reqIdx, 1);
        } else {
          requests[reqIdx] = req;
        }
        nextScene.pendingCheckRequests = requests;

        const publicResult=req.trapSearch?publicTrapSearchCheck(resolved):resolved;
        if(req.trapSearch)await appendEvent(tx,{campaignId,sessionId,visibility:"gm-secret",kind:"check",actorUserId:userId,summary:resolved.summary,payload:{check:resolved.outcome,requestId:req.id}});
        await appendEvent(tx, {
          campaignId,
          sessionId,
          visibility: "public",
          kind: "check",
          actorUserId: userId,
          summary: publicResult.summary,
          payload: { check: publicResult.outcome, requestId: req.id },
        });
        extraReceipt = { check: publicResult.outcome, summary: publicResult.summary };
        break;
      }

      case "gm_cancel_check_request": {
        if (!isGm) throw new GmCampaignError("Apenas o mestre pode cancelar pedidos de teste.", 403);
        nextScene.pendingCheckRequests = (nextScene.pendingCheckRequests ?? []).filter(
          (r) => r.id !== cmd.requestId,
        );
        break;
      }

      case "gm_roll_control": {
        if (!isGm) throw new GmCampaignError("Apenas o mestre controla o temporizador de rolagens.", 403);
        if (sess.phase !== "combat" || !activeRunRow) {
          throw new GmCampaignError("Não há combate ativo para ajustar o temporizador de rolagens.", 409);
        }
        const run = structuredClone(activeRunRow.data);
        if (!run.combat.interactiveRolls?.enabled) {
          throw new GmCampaignError("Rolagens interativas não estão ativas neste encontro.", 400);
        }
        if (cmd.action === "set-mode") {
          applyGmRollTimerControl(
            run.combat.interactiveRolls,
            { action: "set-mode", mode: cmd.mode ?? "narrative-no-deadline" },
            nowMs,
          );
        } else if (cmd.action === "extend") {
          applyGmRollTimerControl(
            run.combat.interactiveRolls,
            { action: "extend", extraMs: cmd.extraMs ?? DEFAULT_INTERACTIVE_ROLL_TIMEOUT_MS },
            nowMs,
          );
        } else {
          applyGmRollTimerControl(run.combat.interactiveRolls, { action: cmd.action }, nowMs);
        }
        await tx
          .update(gmEncounterRun)
          .set({ data: run, updatedAt: now })
          .where(eq(gmEncounterRun.id, activeRunRow.id));
        const label =
          cmd.action === "pause"
            ? "Mestre pausou o temporizador de rolagens."
            : cmd.action === "resume"
              ? "Mestre retomou o temporizador de rolagens."
              : cmd.action === "extend"
                ? `Mestre estendeu o prazo de rolagens em +${Math.round((cmd.extraMs ?? 10_000) / 1000)}s.`
                : cmd.mode === "narrative-no-deadline"
                  ? "Mestre ativou modo narrativo (sem prazo automático de rolagem)."
                  : "Mestre ativou modo temporizado (10s por rolagem).";
        await appendEvent(tx, {
          campaignId,
          sessionId,
          visibility: "public",
          kind: "system",
          actorUserId: userId,
          summary: label,
        });
        break;
      }

      case "session_send_message": {
        if (!isGm && (cmd.style === "narration" || cmd.style === "npc" || cmd.visibility === "gm-secret")) {
          throw new GmCampaignError(
            "Apenas o mestre pode enviar narração oficial, fala de NPC ou nota secreta.",
            403,
          );
        }
        const speakerName =
          cmd.style === "narration"
            ? "Mestre"
            : cmd.style === "npc"
              ? cmd.speakerName?.trim() || "NPC"
              : cmd.style === "ic"
                ? ownHero?.build.name || member.alias
                : isGm
                  ? "Mestre"
                  : ownHero?.build.name || member.alias;

        const isGmSecret = isGm && cmd.visibility === "gm-secret";
        const isWhisper = !isGmSecret && cmd.style === "whisper";
        let audienceUserIds: string[] | undefined;
        if (isWhisper) {
          if (isGm) {
            const requested = cmd.audienceUserIds ?? [];
            const validRows =
              requested.length > 0
                ? await tx
                    .select({ userId: gmMember.userId })
                    .from(gmMember)
                    .where(
                      and(
                        eq(gmMember.campaignId, campaignId),
                        eq(gmMember.status, "active"),
                        inArray(gmMember.userId, requested),
                      ),
                    )
                : [];
            const valid = validRows.map((r) => r.userId);
            if (valid.length === 0) {
              throw new GmCampaignError("Selecione ao menos um jogador para o sussurro.", 400);
            }
            audienceUserIds = valid;
          } else {
            // Sussurro do jogador vai apenas para o próprio jogador + Mestre (GM vê todos actor-private)
            audienceUserIds = [userId];
          }
        }

        const safePortrait =
          cmd.style === "npc" &&
          cmd.speakerPortraitUrl &&
          cmd.speakerPortraitUrl.startsWith(`/api/mesa/${campaignId}/assets/`)
            ? cmd.speakerPortraitUrl
            : undefined;

        const prefix =
          cmd.style === "narration"
            ? "[Narração]"
            : cmd.style === "whisper"
              ? `[Sussurro · ${speakerName}]`
              : `${speakerName}:`;

        await appendEvent(tx, {
          campaignId,
          sessionId,
          visibility: isGmSecret ? "gm-secret" : isWhisper ? "actor-private" : "public",
          ...(audienceUserIds ? { audienceUserIds } : {}),
          kind: "narration",
          actorUserId: userId,
          summary: `${prefix} ${cmd.text}`,
          payload: {
            messageStyle: cmd.style,
            speakerName,
            text: cmd.text,
            ...(safePortrait ? { speakerPortraitUrl: safePortrait } : {}),
          },
        });
        break;
      }

      case "gm_present_handout": {
        if (!isGm) throw new GmCampaignError("Apenas o mestre pode projetar handouts.", 403);
        let imageUrl: string | undefined;
        let subtitle = cmd.subtitle?.trim() || undefined;
        let caption = cmd.caption?.trim() || undefined;
        let resolvedAssetId = cmd.assetId;

        if (cmd.assetId) {
          const [asset] = await tx
            .select()
            .from(gmAsset)
            .where(
              and(
                eq(gmAsset.id, cmd.assetId),
                eq(gmAsset.campaignId, campaignId),
                isNull(gmAsset.archivedAt),
              ),
            );
          if (!asset) throw new GmCampaignError("Arquivo de handout não encontrado.", 404);
          if (asset.visibility === "gm-secret") {
            await tx
              .update(gmAsset)
              .set({ visibility: "public", updatedAt: now })
              .where(eq(gmAsset.id, asset.id));
          }
          imageUrl = `/api/mesa/${campaignId}/assets/${asset.id}/file`;
        } else if (cmd.npcId) {
          const [npc] = await tx
            .select()
            .from(gmNpc)
            .where(
              and(
                eq(gmNpc.id, cmd.npcId),
                eq(gmNpc.campaignId, campaignId),
                isNull(gmNpc.archivedAt),
              ),
            );
          if (!npc) throw new GmCampaignError("NPC não encontrado.", 404);
          if (npc.visibility === "gm-secret") {
            await tx
              .update(gmNpc)
              .set({ visibility: "public", updatedAt: now })
              .where(eq(gmNpc.id, npc.id));
          }
          if (npc.portraitAssetId) {
            await tx
              .update(gmAsset)
              .set({ visibility: "public", updatedAt: now })
              .where(
                and(
                  eq(gmAsset.id, npc.portraitAssetId),
                  eq(gmAsset.campaignId, campaignId),
                ),
              );
            resolvedAssetId = npc.portraitAssetId;
            imageUrl = `/api/mesa/${campaignId}/assets/${npc.portraitAssetId}/file`;
          }
          if (!subtitle && npc.titleRole) subtitle = npc.titleRole;
          if (!caption && npc.publicDescription) caption = npc.publicDescription;
        }

        const audienceUserIds =
          cmd.audienceUserIds && cmd.audienceUserIds.length > 0
            ? (
                await tx
                  .select({ userId: gmMember.userId })
                  .from(gmMember)
                  .where(
                    and(
                      eq(gmMember.campaignId, campaignId),
                      eq(gmMember.status, "active"),
                      inArray(gmMember.userId, cmd.audienceUserIds),
                    ),
                  )
              ).map((r) => r.userId)
            : undefined;
        const handout: GmActiveHandout = {
          id: `ho-${randomUUID().slice(0, 8)}`,
          title: cmd.title,
          ...(subtitle ? { subtitle } : {}),
          ...(caption ? { caption } : {}),
          ...(imageUrl ? { imageUrl } : {}),
          ...(resolvedAssetId ? { assetId: resolvedAssetId } : {}),
          ...(cmd.npcId ? { npcId: cmd.npcId } : {}),
          ...(audienceUserIds && audienceUserIds.length > 0 ? { audienceUserIds } : {}),
          presentedAt: nowIso,
        };
        nextScene.activeHandout = handout;
        await appendEvent(tx, {
          campaignId,
          sessionId,
          visibility: audienceUserIds && audienceUserIds.length > 0 ? "actor-private" : "public",
          ...(audienceUserIds && audienceUserIds.length > 0 ? { audienceUserIds } : {}),
          kind: "scene",
          actorUserId: userId,
          summary: `Mestre projetou handout: "${handout.title}".`,
          payload: { handoutId: handout.id },
        });
        extraReceipt = { handout };
        break;
      }

      case "gm_dismiss_handout": {
        if (!isGm) throw new GmCampaignError("Apenas o mestre pode encerrar a projeção.", 403);
        nextScene.activeHandout = null;
        break;
      }

      case "gm_bind_vestige": {
        if (sess.phase === "combat" && activeRunRow) {
          throw new GmCampaignError(
            "Vinculação de vestígio exige ritual de 1 minuto fora de combate (Tome of Magic, p. 10).",
            409,
          );
        }
        const [heroRow] = await tx
          .select()
          .from(gmHero)
          .where(
            and(
              eq(gmHero.id, cmd.heroId),
              eq(gmHero.campaignId, campaignId),
              eq(gmHero.status, "active"),
              isNull(gmHero.archivedAt),
            ),
          )
          .for("update");
        if (!heroRow) throw new GmCampaignError("Herói não encontrado nesta campanha.", 404);
        if (!isGm && heroRow.ownerId !== userId) {
          throw new GmCampaignError("Você só pode realizar o ritual de pacto do seu próprio herói.", 403);
        }
        const binderProg = effectiveBinderProgression(heroRow.build);
        const ebl = binderProg?.effectiveBinderLevel ?? 0;
        if (ebl <= 0) {
          throw new GmCampaignError("Este herói não possui níveis de Pactuante (Binder).", 400);
        }
        const vestige = getVestige(cmd.vestigeId);
        if (!vestige) {
          throw new GmCampaignError(`Vestígio desconhecido no catálogo: ${cmd.vestigeId}.`, 400);
        }
        const maxLevel = maxVestigeLevelForBinderLevel(ebl);
        if (vestige.vestigeLevel > maxLevel) {
          throw new GmCampaignError(
            `${vestige.namePt} (nível ${vestige.vestigeLevel}) excede o nível máximo de vestígio (${maxLevel}) para NVE ${ebl}.`,
            400,
          );
        }
        const maxSimultaneous = maxBoundVestigesForBinderLevel(ebl);
        const summary = summarizeBuild(heroRow.build);
        const chaScore = summary.scores.cha;
        const chaMod = abilityModifier(chaScore);
        const rng = createRng(cmd.seed ?? randomInt(1, 2_147_483_647));
        // Fora de combate, re-vincular o mesmo vestígio ou renovar um ciclo de 24h libera o espaço anterior.
        const currentPacts = heroRow.build.binderState?.activePacts ?? [];
        const activeWithoutSame = currentPacts.filter((p) => p.vestigeId !== vestige.id);
        const pactsForCheck =
          activeWithoutSame.length >= maxSimultaneous ? [] : activeWithoutSame;
        const check = resolveVestigeBindingCheck({
          rng,
          effectiveBinderLevel: ebl,
          chaScore,
          vestigeId: vestige.id,
          activePacts: pactsForCheck,
          suppressSign: cmd.suppressSign,
          nowIso,
        });
        if (!check.ok) {
          throw new GmCampaignError(check.error, 400);
        }
        const nextPacts = [...pactsForCheck, check.pact].slice(-maxSimultaneous);
        const updatedBuild: CharacterBuild = {
          ...heroRow.build,
          binderState: {
            ...(heroRow.build.binderState?.candidateVestigeId
              ? { candidateVestigeId: heroRow.build.binderState.candidateVestigeId }
              : {}),
            activePacts: nextPacts,
          },
        };

        await tx
          .update(gmHero)
          .set({ build: updatedBuild, updatedAt: now })
          .where(and(eq(gmHero.id, heroRow.id), eq(gmHero.campaignId, campaignId)));

        nextScene = {
          ...nextScene,
          sceneState: {
            ...nextScene.sceneState,
            party: nextScene.sceneState.party.map((p) =>
              p.id === heroRow.id ? updatedBuild : p,
            ),
          },
        };

        const qualityLabel = check.pact.pactQuality === "good" ? "Pacto Bom" : "Pacto Ruim (sob influência)";
        const eventSummary =
          `[Pacto de Alma] ${heroRow.name} vinculou ${vestige.namePt} (NVE ${ebl}): ` +
          `1d20(${check.pact.bindingCheckRoll}) + NVE(${ebl}) + CAR(${chaMod >= 0 ? `+${chaMod}` : chaMod}) = ${check.pact.bindingCheckTotal} vs CD ${check.pact.bindingDc} → ${qualityLabel}` +
          `${check.pact.signShown ? " · sinal visível" : " · sinal ocultado"} · duração 24h.`;

        await appendEvent(tx, {
          campaignId,
          sessionId,
          visibility: "public",
          kind: "scene",
          actorUserId: userId,
          summary: eventSummary,
          payload: {
            heroId: heroRow.id,
            vestigeId: vestige.id,
            roll: check.pact.bindingCheckRoll,
            total: check.pact.bindingCheckTotal,
            dc: check.pact.bindingDc,
            pactQuality: check.pact.pactQuality,
            signShown: check.pact.signShown,
            expiresAtIso: check.pact.expiresAtIso,
          },
        });
        extraReceipt.vestigePact = check.pact;
        extraReceipt.bindingCheck = {
          roll: check.pact.bindingCheckRoll,
          total: check.pact.bindingCheckTotal,
          dc: check.pact.bindingDc,
          pactQuality: check.pact.pactQuality,
        };
        break;
      }

      case "anyspell_prepare": {
        const applied = await applySessionAnyspellPrepareInTx(tx, {
          campaignId,
          sessionRow: sess,
          actorUserId: userId,
          isGmActor: isGm,
          allowGmGrantedSource: isGm,
          command: {
            heroId: cmd.heroId,
            domainSlotCircle: cmd.domainSlotCircle,
            spellId: cmd.spellId,
            entryId: cmd.entryId,
            progressionId: cmd.progressionId,
            arcaneListId: cmd.arcaneListId,
            sourceKind: cmd.sourceKind,
            sourceInstanceId: cmd.sourceInstanceId,
            gmAuditNote: cmd.gmAuditNote,
          },
          idempotencyKey: envelope.idempotencyKey,
          now,
          nowIso,
          auditOrigin: "web",
        });
        nextScene = applied.nextScene;
        extraReceipt.anyspellPreparation = applied.preparation;
        extraReceipt.explorationClock = applied.explorationClock;
        break;
      }

      case "anyspell_cast_manual": {
        const rng = createRng(cmd.seed ?? randomInt(1, 2_147_483_647));
        if (sess.phase === "combat" && activeRunRow) {
          const run = structuredClone(activeRunRow.data);
          const combatant = run.combat.combatants.find((c) => c.id === cmd.heroId);
          if (!combatant || combatant.team !== "party") {
            throw new GmCampaignError("Combatente não encontrado neste combate.", 404);
          }
          if (!isGm && combatant.ownerId !== userId) {
            throw new GmCampaignError("Você só pode conjurar magias do seu próprio herói.", 403);
          }
          if (currentActor(run.combat).id !== combatant.id) {
            throw new GmCampaignError("Aguarde o turno deste herói para conjurar.", 409);
          }
          if (!canAct(combatant) || combatant.usedStandard || combatant.usedFullRound) {
            throw new GmCampaignError("Ação padrão indisponível neste turno.", 409);
          }
          const entry = (combatant.preparedEntries ?? []).find(
            (e) => e.entryId === cmd.entryId && Boolean(e.viaAnyspell),
          );
          if (!entry || !entry.viaAnyspell) {
            throw new GmCampaignError("Preparo arcano via Anyspell não encontrado nesta entrada.", 404);
          }
          if (!entry.viaAnyspell.requiresManualAdjudication) {
            throw new GmCampaignError(
              "Esta magia arcana possui execução automatizada no motor; conjure pela barra de ações.",
              400,
            );
          }
          if (entry.spent) {
            throw new GmCampaignError("Este espaço de domínio já foi gasto hoje.", 409);
          }

          const prep = entry.viaAnyspell;
          const wisDc = 10 + prep.arcaneCircle + abilityModifier(combatant.abilities.wis);
          const asfPercent = Math.max(0, Math.min(100, combatant.arcaneSpellFailurePercent ?? 0));
          let asfRoll: number | null = null;
          let asfFailed = false;

          entry.spent = true;
          combatant.usedStandard = true;

          if (prep.hasSomaticComponent && asfPercent > 0) {
            asfRoll = rollDie(rng, 100);
            asfFailed = asfRoll <= asfPercent;
            run.combat.log.push({
              type: asfFailed ? "miss" : "check",
              actorId: combatant.id,
              dice: [{ sides: 100, value: asfRoll }],
              dc: asfPercent,
              total: asfRoll,
              tag: "asf",
              message: asfFailed
                ? `Falha arcana (${asfPercent}%): d% ${asfRoll} ≤ ${asfPercent}% — ${combatant.name} perde ${prep.arcaneSpellNamePt} (Anyspell, domínio ${prep.domainSlotCircle}º gasto).`
                : `Falha arcana (${asfPercent}%): d% ${asfRoll} > ${asfPercent}% — ${combatant.name} supera a interferência de armadura.`,
            });
          }

          const manualSummary = asfFailed
            ? `[Adjudicação manual · Anyspell] ${combatant.name} falhou na falha arcana (${asfRoll}% ≤ ${asfPercent}%) ao tentar conjurar ${prep.arcaneSpellNamePt} (${prep.arcaneCircle}º arcano, Domínio ${prep.domainSlotCircle}º gasto).`
            : `[Adjudicação manual do Mestre · Anyspell] ${combatant.name} conjura ${prep.arcaneSpellNamePt} ` +
              `(${prep.arcaneCircle}º arcano · Domínio ${prep.domainSlotCircle}º gasto · NC ${prep.casterLevel} · CD ${wisDc} Sabedoria · Comp.: ${prep.componentsLabelPt})` +
              `${prep.rangeTextPt ? ` · Alcance ${prep.rangeTextPt}` : ""}` +
              `${prep.durationTextPt ? ` · Duração ${prep.durationTextPt}` : ""}` +
              `${prep.saveTextPt ? ` · Resistência ${prep.saveTextPt}` : ""}` +
              `${prep.srTextPt ? ` · RM ${prep.srTextPt}` : ""}` +
              `${cmd.note?.trim() ? ` · Nota: ${cmd.note.trim()}` : ""}.`;

          run.combat.log.push({
            type: "cast",
            actorId: combatant.id,
            dc: wisDc,
            manualAdjudication: true,
            message: manualSummary,
          });

          await tx
            .update(gmEncounterRun)
            .set({ data: run, updatedAt: now })
            .where(eq(gmEncounterRun.id, activeRunRow.id));
          await syncCombatHeroVitals(tx, campaignId, run, nowIso);
          await appendEvent(tx, {
            campaignId,
            sessionId,
            visibility: "public",
            kind: "combat",
            actorUserId: userId,
            summary: manualSummary,
            payload: {
              heroId: combatant.id,
              entryId: entry.entryId,
              arcaneSpellId: prep.arcaneSpellId,
              wisDc,
              asfPercent,
              asfRoll,
              asfFailed,
              manualAdjudication: true,
            },
          });
          extraReceipt.manualAnyspellCast = {
            entryId: entry.entryId,
            arcaneSpellId: prep.arcaneSpellId,
            wisDc,
            asfPercent,
            asfRoll,
            asfFailed,
          };
          break;
        }

        // Fora de combate (cena de exploração)
        const [heroRow] = await tx
          .select()
          .from(gmHero)
          .where(
            and(
              eq(gmHero.id, cmd.heroId),
              eq(gmHero.campaignId, campaignId),
              eq(gmHero.status, "active"),
              isNull(gmHero.archivedAt),
            ),
          )
          .for("update");
        if (!heroRow) throw new GmCampaignError("Herói não encontrado nesta campanha.", 404);
        if (!isGm && heroRow.ownerId !== userId) {
          throw new GmCampaignError("Você só pode conjurar magias do seu próprio herói.", 403);
        }
        const prep =
          heroRow.vitals.anyspellPreparations?.[cmd.entryId] ??
          heroRow.build.grimoire?.anyspellPreparations?.[cmd.entryId];
        if (!prep) {
          throw new GmCampaignError("Preparo arcano via Anyspell não encontrado nesta entrada.", 404);
        }
        if (!prep.requiresManualAdjudication) {
          throw new GmCampaignError(
            "Esta magia arcana possui execução automatizada no motor; utilize-a no combate.",
            400,
          );
        }
        if (heroRow.vitals.spentPreparedEntryIds?.includes(cmd.entryId)) {
          throw new GmCampaignError("Este espaço de domínio já foi gasto hoje.", 409);
        }
        const summary = summarizeBuild(heroRow.build);
        const wisDc = 10 + prep.arcaneCircle + abilityModifier(summary.scores.wis);
        const asfPercent = resolveLoadout(heroRow.build).arcaneSpellFailure;
        let asfRoll: number | null = null;
        let asfFailed = false;
        if (prep.hasSomaticComponent && asfPercent > 0) {
          asfRoll = rollDie(rng, 100);
          asfFailed = asfRoll <= asfPercent;
        }
        const updatedVitals = {
          ...heroRow.vitals,
          spentPreparedEntryIds: Array.from(
            new Set([...(heroRow.vitals.spentPreparedEntryIds ?? []), cmd.entryId]),
          ),
          updatedAt: nowIso,
        };
        await tx
          .update(gmHero)
          .set({ vitals: updatedVitals, updatedAt: now })
          .where(and(eq(gmHero.id, heroRow.id), eq(gmHero.campaignId, campaignId)));

        const sceneManualSummary = asfFailed
          ? `[Adjudicação manual · Anyspell] ${heroRow.name} falhou na falha arcana (${asfRoll}% ≤ ${asfPercent}%) ao tentar conjurar ${prep.arcaneSpellNamePt} fora de combate (Domínio ${prep.domainSlotCircle}º gasto).`
          : `[Adjudicação manual do Mestre · Anyspell] ${heroRow.name} conjura ${prep.arcaneSpellNamePt} fora de combate ` +
            `(${prep.arcaneCircle}º arcano · Domínio ${prep.domainSlotCircle}º gasto · NC ${prep.casterLevel} · CD ${wisDc} Sabedoria · Comp.: ${prep.componentsLabelPt})` +
            `${asfRoll !== null ? ` · Falha arcana superada (d% ${asfRoll} > ${asfPercent}%)` : ""}` +
            `${cmd.note?.trim() ? ` · Nota: ${cmd.note.trim()}` : ""}.`;

        await appendEvent(tx, {
          campaignId,
          sessionId,
          visibility: "public",
          kind: "scene",
          actorUserId: userId,
          summary: sceneManualSummary,
          payload: {
            heroId: heroRow.id,
            entryId: cmd.entryId,
            arcaneSpellId: prep.arcaneSpellId,
            wisDc,
            asfPercent,
            asfRoll,
            asfFailed,
            manualAdjudication: true,
          },
        });
        extraReceipt.manualAnyspellCast = {
          entryId: cmd.entryId,
          arcaneSpellId: prep.arcaneSpellId,
          wisDc,
          asfPercent,
          asfRoll,
          asfFailed,
        };
        break;
      }

      case "close_session": {
        if (!isGm) throw new GmCampaignError("Apenas o mestre pode encerrar a sessão.", 403);
        nextPhase = "closed";
        nextActiveRunId = null;
        nextPausedReason = null;

        // Finaliza transacionalmente qualquer encontro ativo/pausado desta sessão com desfecho
        // neutro ("custom"), preservando 100% do histórico sem inventar vitória/derrota/recompensa.
        const openSessionRuns = await tx
          .select()
          .from(gmEncounterRun)
          .where(
            and(
              eq(gmEncounterRun.campaignId, campaignId),
              eq(gmEncounterRun.sessionId, sessionId),
              ne(gmEncounterRun.status, "finished"),
            ),
          )
          .for("update");
        const closedEncounterRunIds: string[] = [];
        for (const runRow of openSessionRuns) {
          const run = structuredClone(runRow.data);
          if(runRow.id===activeRunRow?.id)await closeSnaRun(run);else assertNoSnaMesaWritePolicy(run,sess.revision);
          run.outcome = "custom";
          run.outcomeNote =
            run.outcomeNote?.trim() ||
            "Encontro encerrado pelo mestre ao fechar a sessão (sem conclusão de vitória/derrota nem recompensa automática).";
          await syncCombatHeroVitals(tx, campaignId, run, nowIso);
          await tx
            .update(gmEncounterRun)
            .set({ status: "finished", data: run, updatedAt: now })
            .where(eq(gmEncounterRun.id, runRow.id));
          await completeActiveDelegationsInTx(tx, { encounterRunId: runRow.id }, now);
          await closeActivePcLeasesTx(tx, {
            campaignId,
            sessionId,
            encounterRunId: runRow.id,
            status: "revoked",
            reason: "session_closed",
            actorUserId: userId,
            now,
          });
          closedEncounterRunIds.push(runRow.id);
          await appendEvent(tx, {
            campaignId,
            sessionId,
            visibility: "public",
            kind: "combat",
            actorUserId: userId,
            summary: `Encontro "${run.title}" encerrado pelo mestre ao fechar a sessão (desfecho: custom; histórico preservado, sem recompensa automática).`,
            payload: {
              encounterRunId: runRow.id,
              previousStatus: runRow.status,
              outcome: "custom",
              closedBySessionClose: true,
            },
          });
        }
        if (closedEncounterRunIds.length > 0) {
          extraReceipt.closedEncounterRunIds = closedEncounterRunIds;
        }

        await tx
          .update(gmSessionPlan)
          .set({ status: "closed", updatedAt: now })
          .where(
            and(
              eq(gmSessionPlan.campaignId, campaignId),
              eq(gmSessionPlan.linkedSessionId, sessionId),
            ),
          );
        await tx
          .update(gmSessionCopilotConfig)
          .set({ readEnabled: false, proposeEnabled: false, updatedAt: now })
          .where(eq(gmSessionCopilotConfig.sessionId, sessionId));
        await tx
          .update(gmCopilotProposal)
          .set({ status: "expired", updatedAt: now })
          .where(
            and(
              eq(gmCopilotProposal.sessionId, sessionId),
              eq(gmCopilotProposal.status, "pending"),
            ),
          );
        await completeActiveDelegationsInTx(tx, { sessionId }, now);
        await closeActivePcLeasesTx(tx, {
          campaignId,
          sessionId,
          status: "revoked",
          reason: "session_closed",
          actorUserId: userId,
          now,
        });
        await closePeerDelegationsOnSessionCloseTx(tx, {
          campaignId,
          sessionId,
          now,
        });
        await appendEvent(tx, {
          campaignId,
          sessionId,
          visibility: "public",
          kind: "system",
          actorUserId: userId,
          summary:
            closedEncounterRunIds.length > 0
              ? `Sessão encerrada pelo mestre (${closedEncounterRunIds.length} encontro(s) em andamento/pausado(s) encerrado(s) com histórico preservado).`
              : "Sessão encerrada pelo mestre. Progresso preservado.",
        });
        break;
      }
    }

    const nextRevision = sess.revision + 1;
    await tx
      .update(gmSession)
      .set({
        phase: nextPhase,
        revision: nextRevision,
        scene: nextScene,
        activeRunId: nextActiveRunId,
        pausedReason: nextPausedReason,
        updatedAt: now,
        ...(nextPhase === "closed" ? { closedAt: now } : {}),
      })
      .where(eq(gmSession.id, sessionId));

    const receipt: Record<string, unknown> = {
      ok: true,
      revision: nextRevision,
      phase: nextPhase,
      ...extraReceipt,
    };

    await tx.insert(gmCommand).values({
      id: randomUUID(),
      campaignId,
      sessionId,
      actorId: userId,
      idempotencyKey: envelope.idempotencyKey,
      payloadHash,
      resultingRevision: nextRevision,
      receipt,
      createdAt: now,
    });

    return receipt;
  });
}

export interface RepairedOrphanedRunSummary {
  runId: string;
  sessionId: string;
  sessionTitle: string;
  encounterTitle: string;
  previousStatus: string;
  clearedSessionActiveRunId: boolean;
}

export interface RepairOrphanedEncounterRunsReceipt {
  ok: true;
  idempotentReplay: boolean;
  campaignId: string;
  repairedCount: number;
  clearedStaleSessionPointersCount: number;
  repairedRuns: RepairedOrphanedRunSummary[];
  repairedAt: string;
}

/**
 * Reparo transacional, auditado e idempotente para `gm_encounter_run` órfãs legadas
 * vinculadas EXCLUSIVAMENTE a sessões comprovadamente encerradas (`phase = 'closed'` AND `closed_at IS NOT NULL`)
 * desta campanha.
 *
 * Invariantes de segurança:
 * - Nunca toca sessões abertas, em combate ou pausadas (não relaxa guarda de combate ativo).
 * - Nunca reabre sessão encerrada nem altera `closed_at`.
 * - Nunca exclui dados nem inventa vitória/derrota/recompensa (registra `outcome = 'custom'`).
 * - Isolamento estrito por `campaignId` (nunca afeta outras campanhas).
 */
export async function repairOrphanedEncounterRunsForCampaign(
  gmUserId: string,
  campaignId: string,
  input: {
    idempotencyKey: string;
    reason?: string;
  },
): Promise<RepairOrphanedEncounterRunsReceipt> {
  const scopedKey = `repair-orphaned-runs:${input.idempotencyKey}`;
  const reasonTrimmed = input.reason?.trim() || undefined;
  const payloadHash = sha256(
    JSON.stringify({
      action: "repair_orphaned_runs",
      campaignId,
      reason: reasonTrimmed ?? null,
    }),
  );

  try {
    return await db.transaction(async (tx) => {
      await requireGm(tx, campaignId, gmUserId);

      const [camp] = await tx
        .select({ id: gmCampaign.id, status: gmCampaign.status })
        .from(gmCampaign)
        .where(eq(gmCampaign.id, campaignId));
      if (!camp || camp.status === "archived") {
        throw new GmCampaignError("Campanha arquivada ou indisponível.", 404);
      }

      const [prior] = await tx
        .select()
        .from(gmImportBatch)
        .where(
          and(
            eq(gmImportBatch.campaignId, campaignId),
            eq(gmImportBatch.actorId, gmUserId),
            eq(gmImportBatch.idempotencyKey, scopedKey),
          ),
        );
      if (prior) {
        if (prior.payloadHash !== payloadHash) {
          throw new GmCampaignError(
            "Chave de idempotência de reparo reutilizada com parâmetros diferentes.",
            409,
            undefined,
            "IDEMPOTENCY_CONFLICT",
          );
        }
        return {
          ...(prior.receipt as unknown as RepairOrphanedEncounterRunsReceipt),
          idempotentReplay: true,
        };
      }

      const now = new Date();
      const nowIso = now.toISOString();

      // Seleciona EXCLUSIVAMENTE runs não finalizadas ligadas a sessões comprovadamente encerradas desta campanha
      const orphanedRows = await tx
        .select({
          run: gmEncounterRun,
          sessionId: gmSession.id,
          sessionTitle: gmSession.title,
          sessionActiveRunId: gmSession.activeRunId,
          sessionClosedAt: gmSession.closedAt,
        })
        .from(gmEncounterRun)
        .innerJoin(
          gmSession,
          and(
            eq(gmSession.id, gmEncounterRun.sessionId),
            eq(gmSession.campaignId, campaignId),
          ),
        )
        .where(
          and(
            eq(gmEncounterRun.campaignId, campaignId),
            ne(gmEncounterRun.status, "finished"),
            eq(gmSession.phase, "closed"),
            isNotNull(gmSession.closedAt),
          ),
        )
        .for("update");

      const repairedRuns: RepairedOrphanedRunSummary[] = [];
      const clearedSessionIds = new Set<string>();

      for (const row of orphanedRows) {
        assertNoSnaMesaWritePolicy(row.run.data);
        const nextData = structuredClone(row.run.data);
        const previousOutcome = nextData.outcome ?? null;
        nextData.outcome = "custom";
        nextData.outcomeNote =
          nextData.outcomeNote?.trim() ||
          "Reparo auditado de encontro órfão legado vinculado a sessão comprovadamente encerrada (sem vitória/derrota nem recompensa automática).";

        await tx
          .update(gmEncounterRun)
          .set({
            status: "finished",
            data: nextData,
            updatedAt: now,
          })
          .where(
            and(
              eq(gmEncounterRun.id, row.run.id),
              eq(gmEncounterRun.campaignId, campaignId),
            ),
          );

        let clearedPointer = false;
        if (row.sessionActiveRunId === row.run.id) {
          await tx
            .update(gmSession)
            .set({
              activeRunId: null,
              pausedReason: null,
              updatedAt: now,
            })
            .where(
              and(
                eq(gmSession.id, row.sessionId),
                eq(gmSession.campaignId, campaignId),
                eq(gmSession.phase, "closed"),
                isNotNull(gmSession.closedAt),
              ),
            );
          clearedPointer = true;
          clearedSessionIds.add(row.sessionId);
        }

        await completeActiveDelegationsInTx(tx, { encounterRunId: row.run.id }, now);
        await closeActivePcLeasesTx(tx, {
          campaignId,
          sessionId: row.sessionId,
          encounterRunId: row.run.id,
          status: "revoked",
          reason: "session_closed",
          actorUserId: gmUserId,
          now,
        });

        await appendEvent(tx, {
          campaignId,
          sessionId: row.sessionId,
          visibility: "public",
          kind: "system",
          actorUserId: gmUserId,
          summary: `Reparo auditado: encontro órfão "${nextData.title}" (status anterior: ${row.run.status}) vinculado à sessão encerrada "${row.sessionTitle}" foi finalizado com desfecho custom (histórico preservado, sem recompensa).`,
          payload: {
            auditKind: "repair_orphaned_encounter_runs",
            runId: row.run.id,
            encounterId: row.run.encounterId,
            previousStatus: row.run.status,
            previousOutcome,
            outcome: "custom",
            clearedSessionActiveRunId: clearedPointer,
            sessionClosedAt: row.sessionClosedAt ? row.sessionClosedAt.toISOString() : null,
            idempotencyKey: input.idempotencyKey,
            ...(reasonTrimmed ? { reason: reasonTrimmed } : {}),
          },
        });

        repairedRuns.push({
          runId: row.run.id,
          sessionId: row.sessionId,
          sessionTitle: row.sessionTitle,
          encounterTitle: nextData.title,
          previousStatus: row.run.status,
          clearedSessionActiveRunId: clearedPointer,
        });
      }

      // Limpa também eventuais ponteiros `active_run_id` residuais em sessões comprovadamente encerradas
      // que já apontam para uma run com status 'finished' (sem tocar sessões abertas).
      const staleClosedSessions = await tx
        .select({
          id: gmSession.id,
          title: gmSession.title,
          activeRunId: gmSession.activeRunId,
        })
        .from(gmSession)
        .innerJoin(
          gmEncounterRun,
          and(
            eq(gmEncounterRun.id, gmSession.activeRunId),
            eq(gmEncounterRun.campaignId, campaignId),
          ),
        )
        .where(
          and(
            eq(gmSession.campaignId, campaignId),
            eq(gmSession.phase, "closed"),
            isNotNull(gmSession.closedAt),
            isNotNull(gmSession.activeRunId),
            eq(gmEncounterRun.status, "finished"),
          ),
        )
        .for("update");

      let clearedStaleSessionPointersCount = 0;
      for (const stale of staleClosedSessions) {
        if (clearedSessionIds.has(stale.id)) continue;
        await tx
          .update(gmSession)
          .set({ activeRunId: null, pausedReason: null, updatedAt: now })
          .where(
            and(
              eq(gmSession.id, stale.id),
              eq(gmSession.campaignId, campaignId),
              eq(gmSession.phase, "closed"),
              isNotNull(gmSession.closedAt),
            ),
          );
        clearedStaleSessionPointersCount += 1;
      }

      const receipt: RepairOrphanedEncounterRunsReceipt = {
        ok: true,
        idempotentReplay: false,
        campaignId,
        repairedCount: repairedRuns.length,
        clearedStaleSessionPointersCount,
        repairedRuns,
        repairedAt: nowIso,
      };

      await tx.insert(gmImportBatch).values({
        id: randomUUID(),
        campaignId,
        actorId: gmUserId,
        idempotencyKey: scopedKey,
        payloadHash,
        receipt: receipt as unknown as Record<string, unknown>,
      });

      return receipt;
    });
  } catch (err) {
    const code =
      err && typeof err === "object"
        ? ((err as { code?: unknown; cause?: { code?: unknown } }).code ??
          (err as { cause?: { code?: unknown } }).cause?.code)
        : undefined;
    if (code === "23505") {
      const [existing] = await db
        .select()
        .from(gmImportBatch)
        .where(
          and(
            eq(gmImportBatch.campaignId, campaignId),
            eq(gmImportBatch.actorId, gmUserId),
            eq(gmImportBatch.idempotencyKey, scopedKey),
          ),
        );
      if (existing) {
        if (existing.payloadHash !== payloadHash) {
          throw new GmCampaignError(
            "Chave de idempotência de reparo reutilizada com parâmetros diferentes.",
            409,
            undefined,
            "IDEMPOTENCY_CONFLICT",
          );
        }
        return {
          ...(existing.receipt as unknown as RepairOrphanedEncounterRunsReceipt),
          idempotentReplay: true,
        };
      }
    }
    throw err;
  }
}
