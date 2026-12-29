import {carryWeaponElementCommands} from "@/lib/rules/equipment-property-runtime/weapon-lifecycle";
import { persistentRewardMonsters, persistentRewardRecipients } from "@/lib/rules/spells/p3b-summoning/state-projection";
import { playMonsterTurns } from "@/lib/ai/tactics";
import { buildEncounter, partyStartPositions } from "@/lib/ai/encounter";
import { getMonster } from "@/lib/data/srd";
import {
  applyAction,
  currentActor,
  expirePendingRolls,
  getLegalActions,
  startCombat,
  type ApplyActionOptions,
} from "@/lib/rules/combat/engine";
import {
  hasBlockingPendingRolls,
  type InteractiveRollConfig,
  type RollResolutionSource,
} from "@/lib/rules/interactive-rolls";
import { makeCombatant, numberedMonsterNames } from "@/lib/rules/combat/factory";
import {
  buildCompanionCombatantsForParty,
  computeAnimalCompanionSheet,
  dedupeCombatantsByCompanion,
  isCompanionOfficiallyDead,
  type AnimalCompanionRecord,
} from "@/lib/rules/companions";
import { hasCondition } from "@/lib/rules/conditions";
import { keyOf } from "@/lib/rules/grid";
import { footprintCells } from "@/lib/rules/terrain";
import type { AiDifficulty, CharacterBuild, CombatAction, CombatState } from "@/lib/rules/types";
import { combatantFromBuild } from "./build-character";
import { generateCharacter } from "./generate-character";
import { awardXp } from "./progression";
import {
  VERTICAL_ARENA_ENEMY_SPAWNS,
  VERTICAL_ARENA_MAP,
  VERTICAL_HANDHOLD_ARENA_MAP,
  VERTICAL_LONG_JUMP_ARENA_MAP,
  VERTICAL_ARENA_PARTY_SPAWNS,
} from "./arena-vertical-map";
import {
  AERIAL_ARENA_ENEMY_SPAWNS,
  AERIAL_ARENA_MAP,
  AERIAL_ARENA_PARTY_SPAWNS,
} from "./arena-aerial-map";

export type TacticalScenarioId =
  | "vertical-arena"
  | "vertical-hop"
  | "vertical-climb-practice"
  | "aerial-dragon"
  | "wolf-pack"
  | "ochre-jelly"
  | "otyugh-controller"
  | "mimic-adhesive";

export interface TacticalScenarioInfo {
  id: TacticalScenarioId;
  title: string;
  subtitle: string;
  monsterIds: string[];
}

export const TACTICAL_SCENARIOS: readonly TacticalScenarioInfo[] = [
  {
    id: "vertical-arena",
    title: "Arena Vertical (Caixotes, Patamar e Rampa)",
    subtitle: "Caixotes 1,2 m (Escalar CD 5), patamar 1,5 m com rampa caminhável e torre 3 m · +1 corpo a corpo elevado",
    monsterIds: ["wolf", "wolf", "goblin"],
  },
  {
    id: "aerial-dragon",
    title: "Arena Aérea (Dragão a 12 m)",
    subtitle: "Dragão Vermelho Jovem em voo a 12 m (40 pés) · alcance/LoE 3D, manobrabilidade SRD 3.5, teto 36 m e arco 6 m",
    monsterIds: ["red-dragon-young"],
  },
  {
    id: "wolf-pack",
    title: "Matilha de Lobos",
    subtitle: "Derrubar 3.5 sem BBA + flanco de matilha (sem agarrar falso)",
    monsterIds: ["wolf", "wolf"],
  },
  {
    id: "ochre-jelly",
    title: "Gelatina Ocre (Agarrar & Constrição)",
    subtitle: "Agarrar Melhorado + Constrição ácida + Soltar-se / Arte da Fuga",
    monsterIds: ["ochre-jelly"],
  },
  {
    id: "otyugh-controller",
    title: "Otyugh (Tentáculos Multi-Membro)",
    subtitle: "2 tentáculos (4,5 m) + Mordida: prende herói A (−20) e golpeia B",
    monsterIds: ["otyugh"],
  },
  {
    id: "mimic-adhesive",
    title: "Mímico de Caixote (Adesivo & Esmagar)",
    subtitle: "Adesivo ao acertar (Força CD 16 para se desprender) + Esmagar 1d8+4",
    monsterIds: ["mimic"],
  },
  {
    id: "vertical-hop",
    title: "Arena Vertical (Salto curto)",
    subtitle: "Degraus, descida voluntária da torre e salto horizontal de 3 m sobre solo irregular (CD 10 com corrida / 20 parado)",
    monsterIds: ["wolf", "wolf", "goblin"],
  },
  {
    id: "vertical-climb-practice",
    title: "Treino de escalada com apoios",
    subtitle: "Personagem fictício desarmado, sem escudo; escale patamares reais até 4,5 m (CD 15). Nenhuma ficha sua será alterada.",
    monsterIds: ["wolf"],
  },
];

/**
 * Grupo de demonstração nível 6 pronto para o cenário "Arena Aérea (Dragão a 12 m)":
 * - Aldric (Guerreiro corpo a corpo com espada longa, armadura completa e escudo pesado)
 * - Theren (Ranger arqueiro com arco longo)
 * - Valandil (Mago com Voo, Mísseis Mágicos, Queda Suave e Dissipar Magia preparados)
 */
export function defaultAerialDemoParty(): CharacterBuild[] {
  const fighter = generateCharacter({
    level: 6,
    classId: "fighter",
    raceId: "human",
    name: "Aldric",
    tokenId: "solar-fighter-m",
    weaponId: "longsword",
    armorId: "full-plate",
    shieldId: "heavy-steel",
    seed: 6101,
  });
  const ranger = generateCharacter({
    level: 6,
    classId: "ranger",
    raceId: "elf",
    name: "Theren",
    tokenId: "solar-ranger-m",
    weaponId: "longbow",
    armorId: "studded-leather",
    shieldId: null,
    seed: 6202,
  });
  const wizard = generateCharacter({
    level: 6,
    classId: "wizard",
    raceId: "elf",
    name: "Valandil",
    tokenId: "solar-wizard-m",
    weaponId: "quarterstaff",
    armorId: null,
    shieldId: null,
    seed: 6303,
  });
  return [
    { ...fighter, id: "aerial-demo-fighter" },
    { ...ranger, id: "aerial-demo-archer" },
    {
      ...wizard,
      id: "aerial-demo-wizard",
      spells: Array.from(
        new Set(["fly", "magic-missile", "feather-fall", "dispel-magic", ...wizard.spells]),
      ),
    },
  ];
}

/** Demo isolada. Ataque desarmado SRD tem snapshot próprio, sem criar item/registro
 * de usuário, sem liberar arma empunhada em personagens reais. */
export function defaultHandholdDemoParty(): CharacterBuild[] {
  const build = generateCharacter({ level: 6, classId: "fighter", raceId: "human",
    name: "Lira · Escaladora de treino", tokenId: "solar-fighter-m", weaponId: "longsword",
    armorId: "leather", shieldId: null, seed: 7551 });
  return [{
    ...build, id: "handhold-demo", weaponId: "unarmed-strike", secondaryWeaponId: undefined,
    shieldId: null, bag: [], skillRanks: { ...build.skillRanks, climb: 9, swim: 3 },
    inventoryInstances: [{
      instanceId: "demo-unarmed-strike", itemId: "unarmed-strike", quantity: 1, identified: true,
      origin: "starting", boundSlot: "weapon", rulesVersion: "srd-3.5-v1",
      resolved: { namePt: "Ataque desarmado", slot: "weapon", summaryPt: "Ataque desarmado de treino (1d3 não letal)",
        magical: false, priceCp: null, weightLb: 0, support: "automated", bonuses: [],
        baseId: "unarmed-strike", twoHanded: false, proficiency: "simple",
        weaponStats: { kind: "melee", damageMedium: "1d3", damageSmall: "1d2", damageType: "bludgeoning",
          critRange: 20, critMultiplier: 2, rangeIncrement: 0, light: true } },
    }],
  }];
}

export function startTacticalScenarioCombat(input: {
  scenarioId: TacticalScenarioId;
  builds: CharacterBuild[];
  companions?: AnimalCompanionRecord[];
  seed: number;
  difficulty?: AiDifficulty;
  autoMonsters?: boolean;
  fallImpactEnabled?: boolean;
  interactiveRolls?: InteractiveRollConfig;
  dragonshapePersistence?: CombatState["dragonshapePersistence"];
  dragonshapeClock?: CombatState["dragonshapeClock"];
  roundItemContext?: CombatState["roundItemContext"];
  weaponThrowingPractice?: true;
  fleshrakerPoisonPractice?: true;
  fleshrakerPounceTripPractice?: true;
  fleshrakerPounceGrapplePractice?: true;
  fleshrakerPinnedRakePractice?: true;
  previousWeaponCommandCombat?: CombatState;
}): { combat: CombatState; title: string; warnings: string[] } {
  const scenario =
    TACTICAL_SCENARIOS.find((s) => s.id === input.scenarioId) ?? TACTICAL_SCENARIOS[0]!;
  const isHop = scenario.id === "vertical-hop";
  const isHandhold = scenario.id === "vertical-climb-practice";
  const isVertical = scenario.id === "vertical-arena" || isHop || isHandhold;
  const isAerial = scenario.id === "aerial-dragon";
  const partyPositions = isHandhold ? [{ x: 10, y: 5 }] : isAerial
    ? AERIAL_ARENA_PARTY_SPAWNS
    : isVertical
      ? VERTICAL_ARENA_PARTY_SPAWNS
      : [
          { x: 5, y: 5 },
          { x: 5, y: 7 },
          { x: 4, y: 4 },
          { x: 4, y: 8 },
          { x: 3, y: 5 },
          { x: 3, y: 7 },
        ];
  const enemyPositions = isHandhold ? [{ x: 1, y: 1 }] : isAerial
    ? AERIAL_ARENA_ENEMY_SPAWNS.map((s) => s.position)
    : isVertical
      ? VERTICAL_ARENA_ENEMY_SPAWNS
      : [
          { x: 7, y: 6 },
          { x: 8, y: 4 },
          { x: 8, y: 8 },
        ];
  const map = isAerial
    ? structuredClone(AERIAL_ARENA_MAP)
    : isVertical
      ? structuredClone(isHandhold ? VERTICAL_HANDHOLD_ARENA_MAP : isHop ? VERTICAL_LONG_JUMP_ARENA_MAP : VERTICAL_ARENA_MAP)
      : {
          width: 14,
          height: 11,
          walls: ["6,2", "6,8"],
          scenarioName: scenario.title,
        };
  const scenarioBuilds = isHandhold ? defaultHandholdDemoParty() : input.builds;
  const party = scenarioBuilds.map((build, index) => {
    const combatant = combatantFromBuild(build, partyPositions[index] ?? { x: 2, y: 2 + index });
    if (isHandhold) {
      // Este perfil somente da demonstração não é uma arma empunhada.
      combatant.attacks = combatant.attacks.map(a => ({ ...a, unarmed: true, defaultNonlethal: true }));
    }
    return combatant;
  });
  const monsterDefs = scenario.monsterIds.map((monsterId) => getMonster(monsterId));
  const monsterNames = numberedMonsterNames(monsterDefs.map((def) => def.name));
  const monsters = monsterDefs.map((def, index) => {
    const unit = makeCombatant({
      id: `lab-${scenario.id}-${index + 1}`,
      name: monsterNames[index]!,
      team: "monsters",
      kind: "monster",
      miniId: def.id,
      templateId: def.id,
      hitDiceText: def.hitDice,
      specialQualitiesText: def.specialQualitiesText,
      position: enemyPositions[index] ?? { x: 9, y: 5 + index },
      abilities: def.abilities,
      hp: def.hp,
      bab: def.bab,
      attacks: def.attacks,
      size: def.size,
      armorBonus: def.armorBonus,
      shieldBonus: def.shieldBonus,
      naturalArmor: def.naturalArmor,
      deflection: def.deflectionBonus,
      dodge: def.miscAcBonus,
      speed: def.speed,
      flySpeed: def.flySpeed,
      flyManeuverability: def.flyManeuverability,
      reachFeet: def.reachFeet || 5,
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
      naturalSlots: def.naturalSlots,
      abilitiesSpec: def.abilitiesSpec,
      tacticalProfile: def.tacticalProfile,
      grappleBonus: def.grappleBonus,
      tripStabilityBonus: def.tripStabilityBonus,
      incorporeal: def.incorporeal,
      extraStandardPerRound: def.extraStandardPerRound,
      damageImmunities: def.damageImmunities,
      damageVulnerabilities: def.damageVulnerabilities,
      damageResistances: def.damageResistances,
    });
    unit.saves = { ...def.saves };
    if (isAerial) {
      const aerialSpawn = AERIAL_ARENA_ENEMY_SPAWNS[index];
      if (aerialSpawn?.initialElevationFeet && aerialSpawn.initialElevationFeet > 0 && def.flySpeed && def.flyManeuverability) {
        unit.flight = {
          schemaVersion: 1,
          mode: "flying",
          elevationFeet: aerialSpawn.initialElevationFeet,
          headingDeg: aerialSpawn.headingDeg ?? 270,
          sourceKind: "natural",
          sourceId: "natural",
          forwardMovedThisTurnFeet: 0,
          levelFeetSinceDescent: 0,
          straightFeetSinceTurn: 10,
        };
      }
    }
    return unit;
  });
  const monsterOccupied = new Set<string>();
  for (const m of monsters) {
    for (const cell of footprintCells(m.position, m.size)) {
      monsterOccupied.add(keyOf(cell));
    }
  }
  const companionBuilt = buildCompanionCombatantsForParty({
    partyCombatants: party,
    ownerBuilds: scenarioBuilds,
    companions: isHandhold ? [] : input.companions ?? [],
    map,
    extraOccupied: monsterOccupied,
  });
  const fullParty = dedupeCombatantsByCompanion([
    ...party,
    ...companionBuilt.companions,
  ]);
  carryWeaponElementCommands(input.previousWeaponCommandCombat,fullParty);
  let combat = startCombat({
    sleepAllocationVersion: "srd-hd-wake-v2",
    transformationAbilityVersion: "srd-ex-trigger-v1",
    ...(input.fleshrakerPoisonPractice === true ? { fleshrakerPoisonPractice: true as const } : {}),
    ...(input.fleshrakerPounceTripPractice === true ? { fleshrakerPounceTripPractice: true as const } : {}),
    ...(input.fleshrakerPounceGrapplePractice === true ? { fleshrakerPounceGrapplePractice: true as const } : {}),
    ...(input.fleshrakerPinnedRakePractice === true ? {fleshrakerPinnedRakePractice:true as const}:{}),
    seed: input.seed,
    party: fullParty,
    monsters,
    rulesVersion: "tactics-v2",
    fallImpactEnabled: input.fallImpactEnabled === true,
    aiDifficulty: input.difficulty ?? "heroic",
    map,
    ...(input.interactiveRolls ? { interactiveRolls: input.interactiveRolls } : {}),
    ...(input.dragonshapePersistence ? { dragonshapePersistence: input.dragonshapePersistence } : {}),
    ...(input.dragonshapeClock ? { dragonshapeClock: input.dragonshapeClock } : {}),
    ...(input.roundItemContext ? {roundItemContext:input.roundItemContext} : {}),
  });
  if(input.weaponThrowingPractice===true)combat.weaponThrowingPractice=true;
  if (
    input.autoMonsters !== false &&
    combat.status === "active" &&
    !hasBlockingPendingRolls(combat) &&
    currentActor(combat).team === "monsters"
  ) {
    combat = playMonsterTurns(combat, 40, { aooMode: "prompt", difficulty: input.difficulty ?? "heroic" });
  }
  return {
    combat,
    title: `Arena Tática · ${scenario.title}`,
    warnings: companionBuilt.warnings,
  };
}

export function startArenaCombat(input: {
  builds: CharacterBuild[];
  companions?: AnimalCompanionRecord[];
  stage: number;
  seed: number;
  difficulty?: AiDifficulty;
  autoMonsters?: boolean;
  interactiveRolls?: InteractiveRollConfig;
  dragonshapePersistence?: CombatState["dragonshapePersistence"];
  dragonshapeClock?: CombatState["dragonshapeClock"];
  roundItemContext?: CombatState["roundItemContext"];
  weaponThrowingPractice?: true;
  fleshrakerPoisonPractice?: true;
  fleshrakerPounceTripPractice?: true;
  fleshrakerPounceGrapplePractice?: true;
  fleshrakerPinnedRakePractice?: true;
  previousWeaponCommandCombat?: CombatState;
}): { combat: CombatState; title: string; warnings: string[] } {
  const difficulty = input.difficulty ?? "adventurer";
  const companionPowerLevels: number[] = [];
  if (input.companions && input.companions.length > 0) {
    const buildById = new Map(input.builds.map((b) => [b.id, b]));
    const seenOwnerKind = new Set<string>();
    for (const comp of input.companions) {
      if (comp.status !== "active" || isCompanionOfficiallyDead(comp.vitals)) continue;
      const ownerBuild = buildById.get(comp.ownerEntityId);
      const key = `${comp.ownerEntityId}:${comp.kind}`;
      if (!ownerBuild || seenOwnerKind.has(key)) continue;
      try {
        const sheet = computeAnimalCompanionSheet(ownerBuild, comp);
        seenOwnerKind.add(key);
        companionPowerLevels.push(Math.max(1, Math.round(sheet.totalHd * 0.5)));
      } catch {
        // Ignorado no cálculo de poder; aviso real será emitido ao tentar montar o combatente
      }
    }
  }
  const encounter = buildEncounter({
    partyLevels: input.builds.map((b) => b.level),
    stage: input.stage,
    seed: input.seed,
    difficulty,
    companionPowerLevels,
  });
  const spots = partyStartPositions(input.builds.length);
  const party = input.builds.map((build, index) =>
    combatantFromBuild(build, spots[index]),
  );
  const monsterOccupied = new Set<string>();
  for (const m of encounter.monsters) {
    for (const cell of footprintCells(m.position, m.size)) {
      monsterOccupied.add(keyOf(cell));
    }
  }
  const companionBuilt = buildCompanionCombatantsForParty({
    partyCombatants: party,
    ownerBuilds: input.builds,
    companions: input.companions ?? [],
    map: encounter.map,
    extraOccupied: monsterOccupied,
  });
  const fullParty = dedupeCombatantsByCompanion([
    ...party,
    ...companionBuilt.companions,
  ]);
  carryWeaponElementCommands(input.previousWeaponCommandCombat,fullParty);
  let combat = startCombat({
    sleepAllocationVersion: "srd-hd-wake-v2",
    transformationAbilityVersion: "srd-ex-trigger-v1",
    ...(input.fleshrakerPoisonPractice === true ? { fleshrakerPoisonPractice: true as const } : {}),
    ...(input.fleshrakerPounceTripPractice === true ? { fleshrakerPounceTripPractice: true as const } : {}),
    ...(input.fleshrakerPounceGrapplePractice === true ? { fleshrakerPounceGrapplePractice: true as const } : {}),
    ...(input.fleshrakerPinnedRakePractice === true ? {fleshrakerPinnedRakePractice:true as const}:{}),
    seed: input.seed,
    party: fullParty,
    monsters: encounter.monsters,
    map: encounter.map,
    aiDifficulty: difficulty,
    ...(input.interactiveRolls ? { interactiveRolls: input.interactiveRolls } : {}),
    ...(input.dragonshapePersistence ? { dragonshapePersistence: input.dragonshapePersistence } : {}),
    ...(input.dragonshapeClock ? { dragonshapeClock: input.dragonshapeClock } : {}),
    ...(input.roundItemContext ? {roundItemContext:input.roundItemContext} : {}),
  });
  if(input.weaponThrowingPractice===true)combat.weaponThrowingPractice=true;
  if (
    input.autoMonsters !== false &&
    combat.status === "active" &&
    !hasBlockingPendingRolls(combat) &&
    currentActor(combat).team === "monsters"
  ) {
    combat = playMonsterTurns(combat, 40, { aooMode: "prompt", difficulty });
  }
  return { combat, title: encounter.title, warnings: companionBuilt.warnings };
}

export function applyPlayerAction(
  combat: CombatState,
  action: CombatAction,
  options?: {
    autoMonsters?: boolean;
    revealHpInLog?: ApplyActionOptions["revealHpInLog"];
    rollResolutionSource?: RollResolutionSource;
    rollResolvedByUserId?: string;
    nowMs?: number;
    isTargetDetectable?: ApplyActionOptions["isTargetDetectable"];
  },
): CombatState {
  let next = applyAction(combat, action, {
    aooMode: "prompt",
    ...(options?.revealHpInLog ? { revealHpInLog: options.revealHpInLog } : {}),
    ...(options?.rollResolutionSource ? { rollResolutionSource: options.rollResolutionSource } : {}),
    ...(options?.rollResolvedByUserId ? { rollResolvedByUserId: options.rollResolvedByUserId } : {}),
    ...(options?.nowMs !== undefined ? { nowMs: options.nowMs } : {}),
    ...(options?.isTargetDetectable ? { isTargetDetectable: options.isTargetDetectable } : {}),
  });
  if (
    options?.autoMonsters !== false &&
    next.status === "active" &&
    !next.pendingAoo &&
    !next.pendingHellfireShield &&
    !hasBlockingPendingRolls(next) &&
    currentActor(next).team === "monsters"
  ) {
    next = playMonsterTurns(next, 40, { aooMode: "prompt" });
  }
  return next;
}

export function expireArenaPendingRolls(
  combat: CombatState,
  nowMs: number,
  options?: {
    autoMonsters?: boolean;
    revealHpInLog?: ApplyActionOptions["revealHpInLog"];
  },
): { combat: CombatState; changed: boolean; resolvedIds: string[] } {
  const res = expirePendingRolls(combat, nowMs, {
    aooMode: "prompt",
    ...(options?.revealHpInLog ? { revealHpInLog: options.revealHpInLog } : {}),
  });
  if (!res.changed) return res;
  let next = res.combat;
  if (
    options?.autoMonsters !== false &&
    next.status === "active" &&
    !next.pendingAoo &&
    !next.pendingHellfireShield &&
    !hasBlockingPendingRolls(next) &&
    currentActor(next).team === "monsters"
  ) {
    next = playMonsterTurns(next, 40, { aooMode: "prompt" });
  }
  return { combat: next, changed: true, resolvedIds: res.resolvedIds };
}

export const AOO_TIMEOUT_MS = 60_000;

export function expiredAooDecline(
  combat: CombatState,
  pendingSinceMs: number,
  nowMs: number,
): CombatAction | null {
  const pending = combat.pendingAoo;
  if (!pending || nowMs - pendingSinceMs < AOO_TIMEOUT_MS) return null;
  return { type: "decline-aoo", actorId: pending.reactorId };
}

export function expiredHellfireShieldDecline(
  combat: CombatState,
  pendingSinceMs: number,
  nowMs: number,
): CombatAction | null {
  const pending = combat.pendingHellfireShield;
  if (!pending || nowMs - pendingSinceMs < AOO_TIMEOUT_MS) return null;
  return { type: "decline-hellfire-shield", actorId: pending.defenderId };
}

export function expiredDisabledTurn(
  combat: CombatState,
  pendingSinceMs: number,
  nowMs: number,
): CombatAction | null {
  if (combat.status !== "active" || combat.pendingAoo || combat.pendingHellfireShield || hasBlockingPendingRolls(combat)) return null;
  if (nowMs - pendingSinceMs < AOO_TIMEOUT_MS) return null;
  const actor = currentActor(combat);
  if (actor.team !== "party" || !hasCondition(actor, "disabled")) return null;
  return { type: "end-turn", actorId: actor.id };
}

export const IDLE_END_TURN_MS = 5_000;

const NON_BLOCKING_IDLE_ACTIONS = new Set<CombatAction["type"]>([
  "end-turn",
  "swap-weapon",
  "grapple-release",
  "power-attack",
  "combat-expertise",
  "rage",
  "smite",
  "toggle-hellfire-shield",
]);

export function onlyEndTurnRemains(combat: CombatState, actorId: string): boolean {
  const legal = getLegalActions(combat, actorId);
  return legal.length > 0 && legal.every((action) => NON_BLOCKING_IDLE_ACTIONS.has(action.type));
}

export function expiredIdleTurn(
  combat: CombatState,
  pendingSinceMs: number,
  nowMs: number,
): CombatAction | null {
  if (combat.status !== "active" || combat.pendingAoo || combat.pendingHellfireShield || hasBlockingPendingRolls(combat)) return null;
  if (nowMs - pendingSinceMs < IDLE_END_TURN_MS) return null;
  const actor = currentActor(combat);
  if (actor.team !== "party") return null;
  if (!onlyEndTurnRemains(combat, actor.id)) return null;
  return { type: "end-turn", actorId: actor.id };
}

export function settleVictory(
  builds: CharacterBuild[],
  combat: CombatState,
): CharacterBuild[] {
  if (combat.status !== "party_won") return builds;
  const monsters = persistentRewardMonsters(combat);
  const eligibleBuilds = persistentRewardRecipients(combat, builds);
  const each = awardXp(eligibleBuilds, monsters);
  return each.map((build, index) => {
    const used = combat.combatants.find((combatant) => combatant.id === eligibleBuilds[index]?.id)?.usedItems ?? [];
    if (used.length === 0) return build;
    const bag = [...(build.bag ?? [])];
    for (const id of used) {
      const at = bag.indexOf(id);
      if (at >= 0) bag.splice(at, 1);
    }
    return { ...build, bag };
  });
}
