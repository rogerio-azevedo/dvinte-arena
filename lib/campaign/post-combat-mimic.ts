import { persistentRewardMonsters } from "@/lib/rules/spells/p3b-summoning/state-projection";
import { getMonster } from "@/lib/data/srd";
import { combatantFromBuild } from "@/lib/game/build-character";
import { startCombat } from "@/lib/rules/combat/engine";
import { makeCombatant } from "@/lib/rules/combat/factory";
import {
  buildCompanionCombatantsForParty,
  dedupeCombatantsByCompanion,
  type AnimalCompanionRecord,
} from "@/lib/rules/companions";
import { canAct, hasCondition, isOutOfFight } from "@/lib/rules/conditions";
import { chebyshevSquares, inBounds } from "@/lib/rules/grid";
import type { InteractiveRollConfig } from "@/lib/rules/interactive-rolls";
import { footprintCells, footprintSupported } from "@/lib/rules/terrain";
import type {
  ArenaMap,
  CharacterBuild,
  CombatState,
  Combatant,
  HeroVitals,
  Position,
} from "@/lib/rules/types";
import { CELL_VISION_CODE, type SessionVisionState } from "@/lib/rules/vision";
import {
  getActiveStoryCompanionsForParty,
  parseStoryCompanions,
  syncStoryCompanionsFromCombat,
} from "./companions";
import { recordFreshStoryCompanionDeaths } from "./companion-return/evaluator";
import {
  appendLedgerEntry,
  assertPartyCanEnterEncounter,
  canHeroActConsciously,
  clearAuthoritativePrepWindows,
  consolidateCombatVictoryResources,
  createInitialJourneyClock,
  createInitialJourneyResources,
  extractCanonicalStoryHeroVitals,
  applyStoryHeroVitalsToCombatant,
  JOURNEY_RESOURCES_VERSION,
  parseCanonicalPartyVitals,
  parseJourneyClock,
  parseJourneyResources,
  type JourneyClockState,
  type JourneyResourcesState,
} from "./journey-resources";
import { isValidCampaignHero } from "./party";
import type { CampaignSaveV1 } from "./types";
import {
  parseSessionVisionState,
  projectCampaignCombatForViewer,
  syncCampaignCombatVision,
} from "./vision";

export const CH05_CAPTAIN_ENCOUNTER_ID = "valdoria-ch05-captain" as const;
export const CH05_STRONGBOX_INTERACTABLE_ID = "ch05-toll-strongbox" as const;
export const CH05_STRONGBOX_MIMIC_ENCOUNTER_ID = "valdoria-ch05-strongbox-mimic" as const;
export const CH05_STRONGBOX_MIMIC_ENEMY_ID = "valdoria-ch05-strongbox-mimic-enemy-1" as const;
export const CH05_STRONGBOX_MIMIC_ENEMY_PREFIX = "valdoria-ch05-strongbox-mimic-enemy-" as const;
export const CH05_STRONGBOX_MIMIC_REWARD_KEY =
  "secondary-reward:valdoria-ch05-strongbox-mimic:ch05-toll-strongbox" as const;
export const CH05_STRONGBOX_MIMIC_TITLE = "Mímico do Cofre do Pedágio" as const;
export const CH05_STRONGBOX_MIMIC_OBJECTIVE =
  "Derrote o Mímico que se passava pelo Cofre do Pedágio!" as const;

export const CH05_STRONGBOX_MIMIC_REWARD = {
  goldPieces: 75,
  itemIds: ["potion-cure-light-wounds"] as readonly string[],
} as const;

export type PostCombatSecondaryEncounterStatus = "active" | "won" | "defeated";

export interface PostCombatSecondaryRetrySnapshot {
  party: CharacterBuild[];
  partyVitals?: Record<string, HeroVitals>;
  companions?: CampaignSaveV1["companions"];
  journeyClock?: JourneyClockState;
  journeyResources?: JourneyResourcesState;
  partyPositions: Record<string, { position: Position; facing: number }>;
  mimicPosition: Position;
  vision?: SessionVisionState | null;
}

export interface PostCombatSecondaryEncounterState {
  id: string;
  sourceEncounterId: string;
  sourceInteractableId: string;
  initiatorHeroId: string;
  status: PostCombatSecondaryEncounterStatus;
  attempt: number;
  seed: number;
  parentCombatSeed: number;
  revealedAt: string;
  resolvedAt?: string;
  rewardGranted?: boolean;
  /** Estado interno para retry exclusivo do Mímico; jamais projetado em DTO Co-op. */
  retrySnapshot?: PostCombatSecondaryRetrySnapshot;
}

function nowIso(timestamp?: string): string {
  return timestamp ?? new Date().toISOString();
}

function posKey(pos: Position): string {
  return `${pos.x},${pos.y}`;
}

function nextCombatEventSeq(combat: CombatState): number {
  let max = combat.log.length - 1;
  for (let i = 0; i < combat.log.length; i += 1) {
    const seq = combat.log[i]?.seq ?? i;
    if (seq > max) max = seq;
  }
  return max + 1;
}

function deterministicMimicSeed(
  parentSeed: number,
  seedCounter: number,
  attempt: number,
): number {
  let hash = ((parentSeed >>> 0) ^ 0x5c3a1f29) >>> 0;
  hash = (Math.imul(hash, 31) + Math.max(1, seedCounter) * 97) >>> 0;
  hash = (Math.imul(hash, 17) + Math.max(1, attempt) * 131) >>> 0;
  let candidate = (hash % 89999) + 10000;
  if (candidate === parentSeed) {
    candidate = candidate >= 99998 ? 10001 : candidate + 1;
  }
  return candidate;
}

export function isCh05StrongboxMimicTrigger(
  encounterId: string,
  interactableId: string,
): boolean {
  return (
    encounterId === CH05_CAPTAIN_ENCOUNTER_ID &&
    interactableId === CH05_STRONGBOX_INTERACTABLE_ID
  );
}

export function isKnownPostCombatSecondaryEncounter(
  secondary: PostCombatSecondaryEncounterState | null | undefined,
): secondary is PostCombatSecondaryEncounterState {
  return Boolean(
    secondary &&
      secondary.id === CH05_STRONGBOX_MIMIC_ENCOUNTER_ID &&
      secondary.sourceEncounterId === CH05_CAPTAIN_ENCOUNTER_ID &&
      secondary.sourceInteractableId === CH05_STRONGBOX_INTERACTABLE_ID,
  );
}

function combatHasOnlyMimicMonsters(combat: CombatState | null | undefined): boolean {
  if (!combat) return false;
  const monsters = persistentRewardMonsters(combat);
  return (
    monsters.length === 1 &&
    monsters[0]!.id === CH05_STRONGBOX_MIMIC_ENEMY_ID &&
    monsters[0]!.templateId === "mimic"
  );
}

/**
 * Adapter predicate chamado no início de `updateActiveCombat` e `updateJourneyCombat`
 * ANTES da validação de prefixo dos orcs do Capitão.
 */
export function isActivePostCombatSecondaryEncounter(save: CampaignSaveV1): boolean {
  const secondary = save.postCombat?.secondaryEncounter;
  return Boolean(
    save.phase === "combat" &&
      isKnownPostCombatSecondaryEncounter(secondary) &&
      secondary.status === "active" &&
      save.activeCombat &&
      save.activeCombat.status === "active" &&
      save.activeCombat.seed === secondary.seed &&
      combatHasOnlyMimicMonsters(save.activeCombat),
  );
}

export function isDefeatedPostCombatSecondaryEncounter(save: CampaignSaveV1): boolean {
  const secondary = save.postCombat?.secondaryEncounter;
  return Boolean(
    save.phase === "combat" &&
      isKnownPostCombatSecondaryEncounter(secondary) &&
      secondary.status === "defeated" &&
      save.activeCombat &&
      save.activeCombat.status === "party_lost" &&
      save.activeCombat.seed === secondary.seed &&
      combatHasOnlyMimicMonsters(save.activeCombat),
  );
}

export function isWonPostCombatSecondaryEncounter(save: CampaignSaveV1): boolean {
  const secondary = save.postCombat?.secondaryEncounter;
  return Boolean(
    isKnownPostCombatSecondaryEncounter(secondary) &&
      secondary.status === "won" &&
      save.postCombat?.encounterId === CH05_CAPTAIN_ENCOUNTER_ID,
  );
}

export function hasBlockingPostCombatSecondaryEncounter(save: CampaignSaveV1): boolean {
  const secondary = save.postCombat?.secondaryEncounter;
  return Boolean(
    isKnownPostCombatSecondaryEncounter(secondary) &&
      (secondary.status === "active" || secondary.status === "defeated"),
  );
}

/**
 * Helper somente para apresentação UI (Solo ou DTO projetado Co-op, onde monstros podem
 * estar ocultos por Cloud of War e `seed` é redactado para 0).
 */
export function getProjectedPostCombatSecondaryStatus(
  save: CampaignSaveV1,
): PostCombatSecondaryEncounterStatus | null {
  const secondary = save.postCombat?.secondaryEncounter;
  if (!isKnownPostCombatSecondaryEncounter(secondary)) return null;
  if (secondary.status === "active" && save.activeCombat?.status === "active") return "active";
  if (secondary.status === "defeated" && save.activeCombat?.status === "party_lost") return "defeated";
  if (secondary.status === "won" && save.activeCombat?.status === "party_won") return "won";
  return null;
}

/**
 * Valida se `activeCombat` + `postCombat.secondaryEncounter` representam um estado
 * secundário persistido consistente (usado por `storage.ts:parseCampaignSave` e `rules.ts:restore`).
 */
export function isValidPersistedPostCombatSecondaryCombat(
  stageEncounterId: string,
  combat: CombatState | null | undefined,
  postCombat: CampaignSaveV1["postCombat"],
): boolean {
  if (!combat || !postCombat) return false;
  if (stageEncounterId !== CH05_CAPTAIN_ENCOUNTER_ID) return false;
  if (postCombat.encounterId !== CH05_CAPTAIN_ENCOUNTER_ID) return false;
  const secondary = postCombat.secondaryEncounter;
  if (!isKnownPostCombatSecondaryEncounter(secondary)) return false;
  if (combat.seed !== secondary.seed) return false;
  if (!combatHasOnlyMimicMonsters(combat)) return false;
  if (secondary.status === "active") {
    return combat.status === "active" && postCombat.active === false;
  }
  if (secondary.status === "defeated") {
    return combat.status === "party_lost" && postCombat.active === false;
  }
  if (secondary.status === "won") {
    return (
      combat.status === "party_won" &&
      postCombat.active === true &&
      postCombat.lootedInteractableIds.includes(CH05_STRONGBOX_INTERACTABLE_ID)
    );
  }
  return false;
}

function parsePartyPositions(
  raw: unknown,
): Record<string, { position: Position; facing: number }> | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const out: Record<string, { position: Position; facing: number }> = {};
  for (const [id, entry] of Object.entries(raw)) {
    if (!id || !entry || typeof entry !== "object" || Array.isArray(entry)) continue;
    const e = entry as { position?: Partial<Position>; facing?: unknown };
    if (
      e.position &&
      Number.isInteger(e.position.x) &&
      Number.isInteger(e.position.y) &&
      typeof e.facing === "number" &&
      Number.isFinite(e.facing)
    ) {
      out[id] = {
        position: { x: e.position.x!, y: e.position.y! },
        facing: e.facing,
      };
    }
  }
  return out;
}

export function parsePostCombatSecondaryEncounter(
  raw: unknown,
): PostCombatSecondaryEncounterState | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Partial<PostCombatSecondaryEncounterState>;
  if (
    r.id !== CH05_STRONGBOX_MIMIC_ENCOUNTER_ID ||
    r.sourceEncounterId !== CH05_CAPTAIN_ENCOUNTER_ID ||
    r.sourceInteractableId !== CH05_STRONGBOX_INTERACTABLE_ID ||
    typeof r.initiatorHeroId !== "string" ||
    r.initiatorHeroId.length === 0 ||
    !(r.status === "active" || r.status === "won" || r.status === "defeated") ||
    typeof r.attempt !== "number" ||
    !Number.isSafeInteger(r.attempt) ||
    r.attempt < 1 ||
    typeof r.seed !== "number" ||
    !Number.isSafeInteger(r.seed) ||
    typeof r.parentCombatSeed !== "number" ||
    !Number.isSafeInteger(r.parentCombatSeed) ||
    typeof r.revealedAt !== "string"
  ) {
    return null;
  }

  let retrySnapshot: PostCombatSecondaryRetrySnapshot | undefined;
  if (r.retrySnapshot && typeof r.retrySnapshot === "object" && !Array.isArray(r.retrySnapshot)) {
    const snap = r.retrySnapshot as Partial<PostCombatSecondaryRetrySnapshot>;
    const party =
      Array.isArray(snap.party) && snap.party.length > 0 && snap.party.every(isValidCampaignHero)
        ? snap.party.map((h) => structuredClone(h))
        : null;
    const partyPositions = parsePartyPositions(snap.partyPositions);
    const mimicPos =
      snap.mimicPosition &&
      Number.isInteger(snap.mimicPosition.x) &&
      Number.isInteger(snap.mimicPosition.y)
        ? { x: snap.mimicPosition.x, y: snap.mimicPosition.y }
        : null;
    if (party && partyPositions && mimicPos) {
      const vitals = parseCanonicalPartyVitals(snap.partyVitals, party) ?? undefined;
      const companions = parseStoryCompanions(snap.companions, party) ?? undefined;
      const clock = parseJourneyClock(snap.journeyClock) ?? undefined;
      const resources = parseJourneyResources(snap.journeyResources) ?? undefined;
      retrySnapshot = {
        party,
        ...(vitals ? { partyVitals: vitals } : {}),
        ...(companions ? { companions } : {}),
        ...(clock ? { journeyClock: clock } : {}),
        ...(resources ? { journeyResources: resources } : {}),
        partyPositions,
        mimicPosition: mimicPos,
        ...(snap.vision !== undefined ? { vision: snap.vision ? structuredClone(snap.vision) : null } : {}),
      };
    }
  }

  return {
    id: r.id,
    sourceEncounterId: r.sourceEncounterId,
    sourceInteractableId: r.sourceInteractableId,
    initiatorHeroId: r.initiatorHeroId,
    status: r.status,
    attempt: r.attempt,
    seed: r.seed,
    parentCombatSeed: r.parentCombatSeed,
    revealedAt: r.revealedAt,
    ...(typeof r.resolvedAt === "string" ? { resolvedAt: r.resolvedAt } : {}),
    ...(typeof r.rewardGranted === "boolean" ? { rewardGranted: r.rewardGranted } : {}),
    ...(retrySnapshot ? { retrySnapshot } : {}),
  };
}

/**
 * Projeção Co-op estrita (allowlist):
 * - Antes da revelação (`!state`), retorna `undefined` (nenhum campo extra no DTO).
 * - Após revelação, omite `retrySnapshot`, `seed` e `parentCombatSeed`.
 */
export function projectPostCombatSecondaryForViewer(
  state: PostCombatSecondaryEncounterState | null | undefined,
): PostCombatSecondaryEncounterState | undefined {
  if (!isKnownPostCombatSecondaryEncounter(state)) return undefined;
  return {
    id: state.id,
    sourceEncounterId: state.sourceEncounterId,
    sourceInteractableId: state.sourceInteractableId,
    initiatorHeroId: state.initiatorHeroId,
    status: state.status,
    attempt: state.attempt,
    seed: 0,
    parentCombatSeed: 0,
    revealedAt: state.revealedAt,
    ...(state.resolvedAt ? { resolvedAt: state.resolvedAt } : {}),
    ...(state.rewardGranted ? { rewardGranted: state.rewardGranted } : {}),
  };
}

/**
 * Validação estrita para `lib/server/campaign/rules.ts:restore` (Co-op online).
 */
export function validatePostCombatSecondaryForCoopRestore(
  save: CampaignSaveV1,
  allMemberHeroes: CharacterBuild[],
): boolean {
  const combat = save.activeCombat;
  const pc = save.postCombat;
  if (!combat || !pc?.secondaryEncounter) return false;
  if (
    !isValidPersistedPostCombatSecondaryCombat(
      save.checkpoint?.encounterId ?? "",
      combat,
      pc,
    )
  ) {
    return false;
  }
  const progress = save.journeys?.[save.activeChapterId];
  if (!progress?.rewards[CH05_CAPTAIN_ENCOUNTER_ID]) return false;
  const sec = pc.secondaryEncounter;
  if (sec.status === "active" || sec.status === "defeated") {
    const snap = sec.retrySnapshot;
    if (!snap) return false;
    if (snap.party.length !== save.party.length) return false;
    for (let i = 0; i < save.party.length; i += 1) {
      if (
        snap.party[i]?.id !== save.party[i]?.id ||
        snap.party[i]?.ownerId !== save.party[i]?.ownerId
      ) {
        return false;
      }
    }
    if (!inBounds(snap.mimicPosition, combat.map)) return false;
    if (
      snap.partyVitals !== undefined &&
      parseCanonicalPartyVitals(snap.partyVitals, allMemberHeroes, { strict: true }) === null
    ) {
      return false;
    }
    if (
      snap.companions !== undefined &&
      parseStoryCompanions(snap.companions, allMemberHeroes, {
        strict: true,
        requireOwnerUserMatch: true,
      }) === null
    ) {
      return false;
    }
    if (snap.journeyClock !== undefined && parseJourneyClock(snap.journeyClock, true) === null) {
      return false;
    }
    if (
      snap.journeyResources !== undefined &&
      parseJourneyResources(snap.journeyResources, true) === null
    ) {
      return false;
    }
    if (
      snap.vision !== undefined &&
      snap.vision !== null &&
      !parseSessionVisionState(snap.vision, combat.map)
    ) {
      return false;
    }
  }
  return true;
}

/**
 * Encontra um footprint 2×2 (Grande) válido próximo ao cofre sem sobrepor paredes,
 * obstáculos ou heróis/companheiros, e sem teletransportar o grupo.
 * Retorna `null` se o espaço não comportar a criatura.
 */
export function findValidMimicFootprint(
  map: ArenaMap,
  chestPos: Position,
  partyCombatants: readonly Combatant[],
): Position | null {
  const occupied = new Set<string>(map.walls);
  for (const unit of partyCombatants) {
    if (unit.team !== "party") continue;
    for (const cell of footprintCells(unit.position, unit.size)) {
      occupied.add(posKey(cell));
    }
  }

  const fits = (anchor: Position): boolean => {
    const cells = footprintCells(anchor, "large");
    for (const cell of cells) {
      if (!inBounds(cell, map)) return false;
      if (occupied.has(posKey(cell))) return false;
    }
    return footprintSupported(map, anchor, "large");
  };

  // Tier 1: âncoras 2×2 que contêm a própria célula do cofre (14,5)
  const tier1: Position[] = [
    { x: chestPos.x, y: chestPos.y },
    { x: chestPos.x, y: chestPos.y - 1 },
    { x: chestPos.x - 1, y: chestPos.y },
    { x: chestPos.x - 1, y: chestPos.y - 1 },
  ];
  for (const anchor of tier1) {
    if (fits(anchor)) return anchor;
  }

  // Tier 2: âncoras 2×2 adjacentes ao cofre (ao menos uma célula a distância Chebyshev <= 1 do cofre)
  const tier1Keys = new Set(tier1.map(posKey));
  const tier2: Array<{ anchor: Position; distSq: number }> = [];
  for (let dy = -2; dy <= 1; dy += 1) {
    for (let dx = -2; dx <= 1; dx += 1) {
      const anchor = { x: chestPos.x + dx, y: chestPos.y + dy };
      if (tier1Keys.has(posKey(anchor))) continue;
      const cells = footprintCells(anchor, "large");
      const touchesChest = cells.some((c) => chebyshevSquares(c, chestPos) <= 1);
      if (!touchesChest) continue;
      const cx = anchor.x + 0.5;
      const cy = anchor.y + 0.5;
      const distSq = (cx - chestPos.x) ** 2 + (cy - chestPos.y) ** 2;
      tier2.push({ anchor, distSq });
    }
  }
  tier2.sort((a, b) => a.distSq - b.distSq || a.anchor.y - b.anchor.y || a.anchor.x - b.anchor.x);
  for (const candidate of tier2) {
    if (fits(candidate.anchor)) return candidate.anchor;
  }
  return null;
}

function buildCanonicalMimicCombatant(position: Position): Combatant {
  const def = getMonster("mimic");
  const attacks = def.attacks.map((attack) => ({ ...attack }));
  const naturalSlots = def.naturalSlots?.map((slot) => ({ ...slot }));
  const abilitiesSpec = def.abilitiesSpec?.map((spec) => structuredClone(spec));
  const mimic = makeCombatant({
    id: CH05_STRONGBOX_MIMIC_ENEMY_ID,
    name: def.name,
    team: "monsters",
    kind: "monster",
    miniId: "mimic",
    templateId: def.id,
    hitDiceText: def.hitDice,
    specialQualitiesText: def.specialQualitiesText,
    position: { ...position },
    abilities: def.abilities,
    hp: def.hp,
    bab: def.bab,
    attacks,
    size: def.size,
    armorBonus: def.armorBonus,
    shieldBonus: def.shieldBonus,
    naturalArmor: def.naturalArmor,
    speed: def.speed,
    flySpeed: def.flySpeed,
    flyManeuverability: def.flyManeuverability,
    reachFeet: def.reachFeet || 10,
    intelligence: def.intelligence,
    cr: def.cr,
    damageReduction: def.damageReduction,
    damageReductionBypass: def.damageReductionBypass,
    spellResistance: def.spellResistance,
    undead: def.undead,
    construct: def.construct,
    swarm: def.swarm,
    amorphous: def.amorphous,
    allAroundVision: def.allAroundVision,
    critImmune: def.critImmune,
    creatureType: def.type,
    naturalSlots,
    abilitiesSpec,
    tacticalProfile: def.tacticalProfile,
    grappleBonus: def.grappleBonus,
    tripStabilityBonus: def.tripStabilityBonus,
    incorporeal: def.incorporeal,
    extraStandardPerRound: def.extraStandardPerRound,
    damageImmunities: def.damageImmunities,
    damageVulnerabilities: def.damageVulnerabilities,
    damageResistances: def.damageResistances,
  });
  mimic.saves = { ...def.saves };
  mimic.facing = 270;
  return mimic;
}

function buildMimicCombatState(input: {
  map: ArenaMap;
  party: CharacterBuild[];
  partyVitals?: Record<string, HeroVitals>;
  journeyResourcesVersion?: CampaignSaveV1["journeyResourcesVersion"];
  companions?: AnimalCompanionRecord[];
  partyPositions: Record<string, { position: Position; facing: number }>;
  mimicPosition: Position;
  seed: number;
  difficulty?: NonNullable<CampaignSaveV1["settings"]>["difficulty"];
  interactiveRolls?: InteractiveRollConfig;
  revealLogMessage: string;
}): CombatState {
  const arenaMap: ArenaMap = structuredClone(input.map);
  const partyCombatants = input.party.map((build, index) => {
    const posRecord = input.partyPositions[build.id] ?? {
      position: { x: Math.max(1, input.mimicPosition.x - 2), y: Math.min(arenaMap.height - 1, 4 + index) },
      facing: 90,
    };
    const hero = combatantFromBuild(build, { ...posRecord.position });
    hero.facing = posRecord.facing;
    applyStoryHeroVitalsToCombatant(hero, input.partyVitals?.[build.id], {
      journeyResourcesVersion: input.journeyResourcesVersion,
    });
    return hero;
  });

  const mimic = buildCanonicalMimicCombatant(input.mimicPosition);
  const extraOccupied = new Set<string>(
    footprintCells(mimic.position, mimic.size).map(posKey),
  );

  const activeCompanions = getActiveStoryCompanionsForParty(input.companions, input.party);
  const companionBuilt = buildCompanionCombatantsForParty({
    partyCombatants,
    ownerBuilds: input.party,
    companions: activeCompanions,
    map: arenaMap,
    extraOccupied,
  });

  // Preserva posição exata de exploração dos companheiros quando livre (sem teletransporte)
  const occupiedForCompanions = new Set<string>([
    ...arenaMap.walls,
    ...extraOccupied,
    ...partyCombatants.flatMap((h) => footprintCells(h.position, h.size).map(posKey)),
  ]);
  for (const comp of companionBuilt.companions) {
    const savedPos = input.partyPositions[comp.id];
    if (savedPos) {
      const cells = footprintCells(savedPos.position, comp.size);
      const canKeep =
        cells.every((c) => inBounds(c, arenaMap) && !occupiedForCompanions.has(posKey(c))) &&
        footprintSupported(arenaMap, savedPos.position, comp.size);
      if (canKeep) {
        comp.position = { ...savedPos.position };
        comp.facing = savedPos.facing;
      }
    }
    for (const cell of footprintCells(comp.position, comp.size)) {
      occupiedForCompanions.add(posKey(cell));
    }
  }

  const fullParty = dedupeCombatantsByCompanion([
    ...partyCombatants,
    ...companionBuilt.companions,
  ]);

  const combat = startCombat({
    sleepAllocationVersion: "srd-hd-wake-v2",
    transformationAbilityVersion: "srd-ex-trigger-v1",
    seed: input.seed,
    party: fullParty,
    monsters: [mimic],
    aiDifficulty: input.difficulty,
    map: arenaMap,
    ...(input.interactiveRolls ? { interactiveRolls: input.interactiveRolls } : {}),
  });

  // Mantém a orientação exata do grupo e companheiros após inicialização do combate
  for (const unit of combat.combatants) {
    if (unit.team !== "party") continue;
    const saved = input.partyPositions[unit.id];
    if (saved) unit.facing = saved.facing;
  }

  for (const warning of companionBuilt.warnings) {
    combat.log.push({
      seq: nextCombatEventSeq(combat),
      type: "status",
      message: warning,
    });
  }
  combat.log.push({
    seq: nextCombatEventSeq(combat),
    type: "info",
    message: input.revealLogMessage,
  });

  return combat;
}

function heroCanSeeStrongbox(
  save: CampaignSaveV1,
  combat: CombatState,
  heroUnit: Combatant,
  chestPos: Position,
): boolean {
  if (hasCondition(heroUnit, "blinded")) {
    return false;
  }
  if (!save.activeCombatVision?.enabled) {
    return true;
  }
  const projected = projectCampaignCombatForViewer({
    combat,
    vision: { ...save.activeCombatVision, mode: "individual" },
    viewerHeroIds: [heroUnit.id],
  });
  const grid = projected.vision;
  if (!grid) return true;
  const idx = chestPos.y * combat.map.width + chestPos.x;
  const code = grid.cells[idx] ?? 0;
  return code >= CELL_VISION_CODE["visible-darkvision"];
}

/**
 * Transição atômica de Intocado -> Revelado dentro de `interactInPostCombat`
 * (chamada ANTES do ramo genérico de saque).
 */
export function triggerStrongboxMimicEncounter(
  save: CampaignSaveV1,
  heroId: string,
  chestPos: Position,
  timestamp?: string,
  options?: { interactiveRolls?: InteractiveRollConfig },
): CampaignSaveV1 {
  const combat = save.activeCombat;
  const pc = save.postCombat;
  if (save.phase !== "combat" || !combat || combat.status !== "party_won" || !pc?.active) {
    throw new Error("Exploração pós-combate não está ativa.");
  }
  if (pc.encounterId !== CH05_CAPTAIN_ENCOUNTER_ID) {
    throw new Error("Objeto não pertence ao encontro do Arquivo do Capitão.");
  }
  // Save legado já saqueado ou Mímico já vencido: terminal, nunca dispara nem repete prêmio.
  if (
    pc.lootedInteractableIds.includes(CH05_STRONGBOX_INTERACTABLE_ID) ||
    pc.secondaryEncounter?.status === "won"
  ) {
    return save;
  }
  if (pc.secondaryEncounter) {
    throw new Error("O encontro do Cofre do Pedágio já foi ativado.");
  }
  if (!pc.revealedInteractableIds.includes(CH05_STRONGBOX_INTERACTABLE_ID)) {
    throw new Error("Objeto não encontrado ou ainda oculto.");
  }

  const hero = save.party.find((h) => h.id === heroId);
  const unit = combat.combatants.find(
    (c) => c.id === heroId && c.team === "party" && !c.companionMeta,
  );
  if (!hero || !unit) {
    throw new Error("Herói não encontrado.");
  }

  // Herói vivo, consciente, capaz, visível e adjacente conforme interação existente
  if (
    !canHeroActConsciously(hero, save.partyVitals?.[hero.id]) ||
    unit.hp <= 0 ||
    isOutOfFight(unit) ||
    !canAct(unit)
  ) {
    throw new Error("Herói incapacitado não pode abrir este objeto.");
  }
  if (chebyshevSquares(unit.position, chestPos) > 2) {
    throw new Error("Aproxime-se para inspecionar este objeto.");
  }
  if (!heroCanSeeStrongbox(save, combat, unit, chestPos)) {
    throw new Error("Você precisa enxergar o cofre claramente para abri-lo.");
  }

  // Valida prontidão do grupo antes de construir combate (sem ressuscitar mortos)
  if (save.journeyResourcesVersion === JOURNEY_RESOURCES_VERSION) {
    const readiness = assertPartyCanEnterEncounter(save.party, save.partyVitals);
    if (!readiness.ok) {
      throw new Error(readiness.reason);
    }
  }

  // Valida espaço 2×2 (Grande) próximo ao cofre; se obstruído, recusa sem consumir/revelar
  const mimicPosition = findValidMimicFootprint(combat.map, chestPos, combat.combatants);
  if (!mimicPosition) {
    throw new Error(
      "Não há espaço livre ao redor do cofre para abri-lo agora; reposicione o grupo e tente novamente.",
    );
  }

  const at = nowIso(timestamp);

  // Garante vitais canônicos para TODOS os heróis (preserva PV/slots/condições/efeitos sem descanso)
  const preservedVitals: Record<string, HeroVitals> = save.partyVitals
    ? structuredClone(save.partyVitals)
    : {};
  for (const member of save.party) {
    if (!preservedVitals[member.id]) {
      const memberUnit = combat.combatants.find(
        (c) => c.id === member.id && c.team === "party" && !c.companionMeta,
      );
      if (memberUnit) {
        preservedVitals[member.id] = extractCanonicalStoryHeroVitals(memberUnit, member, at);
      }
    }
  }

  const partyPositions: Record<string, { position: Position; facing: number }> = {};
  for (const c of combat.combatants) {
    if (c.team !== "party") continue;
    partyPositions[c.id] = {
      position: { ...c.position },
      facing: c.facing ?? 90,
    };
  }

  const clearedResources = save.journeyResources
    ? {
        ...structuredClone(save.journeyResources),
        prepByHero: clearAuthoritativePrepWindows(save.journeyResources.prepByHero),
      }
    : undefined;

  const seed = deterministicMimicSeed(combat.seed, pc.seedCounter + 1, 1);
  const retrySnapshot: PostCombatSecondaryRetrySnapshot = {
    party: structuredClone(save.party),
    partyVitals: structuredClone(preservedVitals),
    ...(save.companions !== undefined ? { companions: structuredClone(save.companions) } : {}),
    ...(save.journeyClock !== undefined
      ? { journeyClock: structuredClone(save.journeyClock) }
      : {}),
    ...(clearedResources !== undefined
      ? { journeyResources: structuredClone(clearedResources) }
      : {}),
    partyPositions: structuredClone(partyPositions),
    mimicPosition: { ...mimicPosition },
    vision: save.activeCombatVision ? structuredClone(save.activeCombatVision) : null,
  };

  const mimicCombat = buildMimicCombatState({
    map: combat.map,
    party: save.party,
    partyVitals: preservedVitals,
    journeyResourcesVersion: save.journeyResourcesVersion,
    companions: save.companions,
    partyPositions,
    mimicPosition,
    seed,
    difficulty: save.settings?.difficulty,
    interactiveRolls: options?.interactiveRolls,
    revealLogMessage: `${hero.name} tenta abrir o Cofre do Pedágio — a tampa se escancara em presas e língua pegajosa: é um Mímico!`,
  });

  const nextVision = save.activeCombatVision
    ? syncCampaignCombatVision(save.activeCombatVision, mimicCombat)
    : save.activeCombatVision;

  const secondaryEncounter: PostCombatSecondaryEncounterState = {
    id: CH05_STRONGBOX_MIMIC_ENCOUNTER_ID,
    sourceEncounterId: CH05_CAPTAIN_ENCOUNTER_ID,
    sourceInteractableId: CH05_STRONGBOX_INTERACTABLE_ID,
    initiatorHeroId: hero.id,
    status: "active",
    attempt: 1,
    seed,
    parentCombatSeed: combat.seed,
    revealedAt: at,
    rewardGranted: false,
    retrySnapshot,
  };

  return {
    ...save,
    revision: save.revision + 1,
    updatedAt: at,
    partyVitals: preservedVitals,
    ...(clearedResources !== undefined ? { journeyResources: clearedResources } : {}),
    activeCombat: mimicCombat,
    ...(nextVision !== undefined ? { activeCombatVision: nextVision } : {}),
    lastEncounterSummary: null,
    postCombat: {
      ...pc,
      active: false,
      activeCue: null,
      seedCounter: pc.seedCounter + 1,
      secondaryEncounter,
    },
  };
}

/**
 * Liquidação do combate secundário do Mímico (chamada por `updateActiveCombat` e `updateJourneyCombat`
 * ANTES da validação de prefixo dos orcs).
 */
export function updatePostCombatSecondaryCombat(
  save: CampaignSaveV1,
  combat: CombatState,
  timestamp?: string,
): CampaignSaveV1 {
  if (!isActivePostCombatSecondaryEncounter(save)) return save;
  const pc = save.postCombat!;
  const secondary = pc.secondaryEncounter!;
  if (combat.seed !== secondary.seed || !combatHasOnlyMimicMonsters(combat)) {
    return save;
  }

  const settledAt = nowIso(timestamp);
  const nextVision = syncCampaignCombatVision(save.activeCombatVision, combat);

  if (combat.status === "active") {
    return {
      ...save,
      revision: save.revision + 1,
      updatedAt: settledAt,
      activeCombat: combat,
      ...(nextVision !== undefined ? { activeCombatVision: nextVision } : {}),
    };
  }

  if (combat.status === "party_lost") {
    const defeatedMonsters = combat.combatants
      .filter((u) => u.team === "monsters" && (u.hp <= 0 || u.conditions.includes("dead")))
      .map((u) => u.name);
    return {
      ...save,
      revision: save.revision + 1,
      updatedAt: settledAt,
      activeCombat: combat,
      ...(nextVision !== undefined ? { activeCombatVision: nextVision } : {}),
      postCombat: {
        ...pc,
        active: false,
        activeCue: null,
        secondaryEncounter: {
          ...secondary,
          status: "defeated",
        },
      },
      lastEncounterSummary: {
        chapterId: save.activeChapterId,
        encounterId: secondary.id,
        status: "party_lost",
        rounds: combat.round,
        defeatedEnemies: defeatedMonsters,
        rewardNewlyGranted: false,
      },
    };
  }

  // Vitória sobre o Mímico:
  // 1) Consolidar recursos e relógio exatamente uma vez com chave de combate distinta.
  const combatKey = `secondary:${secondary.id}:seed:${combat.seed}:attempt:${secondary.attempt}`;
  const consolidated = consolidateCombatVictoryResources({
    save,
    combat,
    rewardedParty: save.party,
    combatKey,
    timestamp: settledAt,
  });

  // 2) Premiar 75 PO e 1 Poção de Curar Ferimentos Leves exatamente uma vez (ledger + lootedInteractableIds).
  const alreadyRewarded =
    Boolean(secondary.rewardGranted) ||
    pc.lootedInteractableIds.includes(CH05_STRONGBOX_INTERACTABLE_ID) ||
    consolidated.journeyResources.settledKeys.includes(CH05_STRONGBOX_MIMIC_REWARD_KEY);

  const recipient =
    consolidated.party.find((h) => h.id === secondary.initiatorHeroId) ?? consolidated.party[0];

  const finalParty =
    alreadyRewarded || !recipient
      ? consolidated.party
      : consolidated.party.map((member) =>
          member.id !== recipient.id
            ? member
            : {
                ...member,
                goldCp: (member.goldCp ?? 0) + CH05_STRONGBOX_MIMIC_REWARD.goldPieces * 100,
                bag: [...(member.bag ?? []), ...CH05_STRONGBOX_MIMIC_REWARD.itemIds],
              },
        );

  const finalResources = alreadyRewarded
    ? consolidated.journeyResources
    : appendLedgerEntry(consolidated.journeyResources, {
        key: CH05_STRONGBOX_MIMIC_REWARD_KEY,
        atSeconds: consolidated.journeyClock.elapsedSeconds,
        kind: "combat-settle",
        summaryPt: `Mímico do Cofre do Pedágio derrotado: +${CH05_STRONGBOX_MIMIC_REWARD.goldPieces} po e 1 Poção de Curar Ferimentos Leves para ${recipient?.name ?? "o grupo"}.`,
      });

  const syncedCompanions = syncStoryCompanionsFromCombat(
    save.companions,
    finalParty,
    combat,
    settledAt,
  );
  const nextReturnState = recordFreshStoryCompanionDeaths(
    save.companions, syncedCompanions, save.companionReturnState,
    consolidated.journeyClock.elapsedSeconds,
  );

  const treasureNarrative = `Entre os restos do Mímico que se passava pelo Cofre do Pedágio, ${recipient?.name ?? "o grupo"} recupera o verdadeiro tesouro da Casa de Pedágio: ${CH05_STRONGBOX_MIMIC_REWARD.goldPieces} po e uma Poção de Curar Ferimentos Leves.`;

  const settledCombat: CombatState = {
    ...combat,
    log: [
      ...combat.log,
      {
        seq: nextCombatEventSeq(combat),
        type: "info",
        ...(recipient ? { actorId: recipient.id } : {}),
        message: treasureNarrative,
      },
    ],
  };

  const lootedInteractableIds = pc.lootedInteractableIds.includes(CH05_STRONGBOX_INTERACTABLE_ID)
    ? pc.lootedInteractableIds
    : [...pc.lootedInteractableIds, CH05_STRONGBOX_INTERACTABLE_ID];

  const defeatedMonsters = combat.combatants
    .filter((u) => u.team === "monsters")
    .map((u) => u.name);

  return {
    ...save,
    revision: save.revision + 1,
    updatedAt: settledAt,
    party: finalParty,
    partyVitals: consolidated.partyVitals,
    ...(save.journeyResourcesVersion === JOURNEY_RESOURCES_VERSION ||
    save.journeyClock ||
    save.journeyResources
      ? {
          journeyClock: consolidated.journeyClock,
          journeyResources: finalResources,
        }
      : {
          journeyClock: consolidated.journeyClock ?? createInitialJourneyClock(),
          journeyResources: finalResources ?? createInitialJourneyResources(),
        }),
    ...(syncedCompanions !== undefined ? { companions: syncedCompanions } : {}),
    ...(nextReturnState !== undefined ? { companionReturnState: nextReturnState } : {}),
    activeCombat: settledCombat,
    ...(nextVision !== undefined ? { activeCombatVision: nextVision } : {}),
    postCombat: {
      ...pc,
      active: true,
      activeCue: null,
      lootedInteractableIds,
      entries: [
        ...pc.entries.slice(-24),
        {
          id: `mimic-won-${pc.seedCounter + 1}`,
          at: settledAt,
          heroId: recipient?.id ?? save.party[0]?.id ?? "party",
          heroName: recipient?.name ?? "Grupo",
          kind: "interact",
          text: treasureNarrative,
        },
      ],
      seedCounter: pc.seedCounter + 1,
      secondaryEncounter: {
        ...secondary,
        status: "won",
        resolvedAt: settledAt,
        rewardGranted: true,
        retrySnapshot: undefined,
      },
    },
    lastEncounterSummary: {
      chapterId: save.activeChapterId,
      encounterId: secondary.id,
      status: "party_won",
      rounds: combat.round,
      defeatedEnemies: defeatedMonsters,
      rewardNewlyGranted: false,
    },
  };
}

/**
 * Retry exclusivo do Mímico a partir do checkpoint pré-Mímico (jamais ressuscita o Capitão Orc
 * nem retorna ao cofre intocado).
 */
export function retryPostCombatSecondaryCombat(
  save: CampaignSaveV1,
  timestamp?: string,
  interactiveRolls?: InteractiveRollConfig,
): CampaignSaveV1 {
  if (!isDefeatedPostCombatSecondaryEncounter(save)) return save;
  const pc = save.postCombat!;
  const secondary = pc.secondaryEncounter!;
  const snap = secondary.retrySnapshot;
  if (!snap) return save;

  const restoredParty = structuredClone(snap.party);
  const restoredVitals = snap.partyVitals ? structuredClone(snap.partyVitals) : undefined;
  const restoredCompanions =
    snap.companions !== undefined ? structuredClone(snap.companions) : save.companions;
  const restoredClock =
    snap.journeyClock !== undefined ? structuredClone(snap.journeyClock) : save.journeyClock;
  const restoredResources =
    snap.journeyResources !== undefined
      ? structuredClone(snap.journeyResources)
      : save.journeyResources;

  if (save.journeyResourcesVersion === JOURNEY_RESOURCES_VERSION) {
    const readiness = assertPartyCanEnterEncounter(restoredParty, restoredVitals);
    if (!readiness.ok) {
      throw new Error(readiness.reason);
    }
  }

  const nextAttempt = secondary.attempt + 1;
  const nextSeed = deterministicMimicSeed(
    secondary.parentCombatSeed,
    pc.seedCounter + nextAttempt,
    nextAttempt,
  );
  const at = nowIso(timestamp);

  const mimicCombat = buildMimicCombatState({
    map: save.activeCombat!.map,
    party: restoredParty,
    partyVitals: restoredVitals,
    journeyResourcesVersion: save.journeyResourcesVersion,
    companions: restoredCompanions,
    partyPositions: snap.partyPositions,
    mimicPosition: snap.mimicPosition,
    seed: nextSeed,
    difficulty: save.settings?.difficulty,
    interactiveRolls,
    revealLogMessage: `Nova tentativa (${nextAttempt}) contra o Mímico do Cofre do Pedágio!`,
  });

  const baseVision = snap.vision !== undefined ? structuredClone(snap.vision) : save.activeCombatVision;
  const nextVision = baseVision
    ? syncCampaignCombatVision(baseVision, mimicCombat)
    : baseVision;

  return {
    ...save,
    revision: save.revision + 1,
    updatedAt: at,
    party: restoredParty,
    ...(restoredVitals !== undefined ? { partyVitals: restoredVitals } : {}),
    ...(restoredCompanions !== undefined ? { companions: restoredCompanions } : {}),
    ...(restoredClock !== undefined ? { journeyClock: restoredClock } : {}),
    ...(restoredResources !== undefined ? { journeyResources: restoredResources } : {}),
    activeCombat: mimicCombat,
    ...(nextVision !== undefined ? { activeCombatVision: nextVision } : {}),
    lastEncounterSummary: null,
    postCombat: {
      ...pc,
      active: false,
      activeCue: null,
      seedCounter: pc.seedCounter + 1,
      secondaryEncounter: {
        ...secondary,
        status: "active",
        attempt: nextAttempt,
        seed: nextSeed,
        retrySnapshot: structuredClone(snap),
      },
    },
  };
}
