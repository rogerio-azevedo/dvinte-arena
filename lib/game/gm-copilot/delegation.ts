import {isInvisibleInCombat} from "@/lib/rules/spells/invisibility-purge/runtime";
import { visionMagicSuppressedAt } from "@/lib/rules/vision-magic";
import { glitterdustHidePenalty } from "@/lib/rules/spells/p2-rules";
import { createHash } from "node:crypto";
import { z } from "zod";
import type { GmMapDoor } from "@/lib/game/gm-campaign/map-draft";
import { vitalityBandOf } from "@/lib/game/gm-campaign/projection";
import type { GmEncounterRunData } from "@/lib/game/gm-campaign/types";
import { isOutOfFight } from "@/lib/rules/conditions";
import { combatantVisionObserver } from "@/lib/rules/combat-vision";
import { abilityModifier } from "@/lib/rules/character";
import { effectiveAbilityScore } from "@/lib/rules/combat/maneuvers";
import {
  canCombatantMeleeReach,
  combatDistanceFeet,
  combatantElevationFeet,
  isCombatantAirborne,
} from "@/lib/rules/terrain";
import type {
  CombatAction,
  CombatState,
  Combatant,
  Position,
} from "@/lib/rules/types";
import {
  CELL_VISION_CODE,
  collectCombatSpellLightSources,
  computeLightField,
  computeObserverVision,
  getVisionOpaqueWalls,
  isTargetPreciselyDetected,
  type LightSource,
  type VisionObserver,
} from "@/lib/rules/vision";

// =========================================================================
// Schemas Zod estritos — Contrato e Diretiva de Delegação (Fatia 3C)
// =========================================================================

export const combatantDirectiveSchema = z
  .object({
    roleIntent: z.string().trim().min(2).max(240),
    tacticalGoals: z.array(z.string().trim().min(2).max(200)).max(8).default([]),
    restrictions: z.array(z.string().trim().min(2).max(200)).max(8).default([]),
    victoryConditions: z.array(z.string().trim().min(2).max(200)).max(6).default([]),
    defeatOrRetreatConditions: z
      .array(z.string().trim().min(2).max(200))
      .max(6)
      .default([]),
    narrativeLimits: z.string().trim().max(400).default(""),
  })
  .strict();

export type CombatantDirective = z.infer<typeof combatantDirectiveSchema>;

const booleanTriggerInputSchema = z.union([
  z.boolean().transform((enabled) => ({ enabled, pauseSessionOnTrigger: false })),
  z
    .object({
      enabled: z.boolean(),
      pauseSessionOnTrigger: z.boolean().default(false),
    })
    .strict(),
]);

const hpBelowTriggerSchema = z
  .object({
    combatantId: z.string().trim().min(1).max(80),
    thresholdPercent: z.number().int().min(1).max(99),
    pauseSessionOnTrigger: z.boolean().default(false),
  })
  .strict();

const pauseAtRoundTriggerSchema = z.union([
  z.null(),
  z
    .number()
    .int()
    .min(1)
    .max(100)
    .transform((round) => ({ round, pauseSessionOnTrigger: false })),
  z
    .object({
      round: z.number().int().min(1).max(100),
      pauseSessionOnTrigger: z.boolean().default(false),
    })
    .strict(),
]);

export const delegationStopConditionsSchema = z
  .object({
    pauseIfCombatantHpPercentBelow: z
      .array(hpBelowTriggerSchema)
      .max(12)
      .default([]),
    pauseIfAnyHeroDown: booleanTriggerInputSchema.default({
      enabled: false,
      pauseSessionOnTrigger: false,
    }),
    pauseAtRound: pauseAtRoundTriggerSchema.optional().default(null),
    pauseOnLastEnemy: booleanTriggerInputSchema.default({
      enabled: false,
      pauseSessionOnTrigger: false,
    }),
  })
  .strict();

export type DelegationStopConditions = z.infer<typeof delegationStopConditionsSchema>;

/**
 * Diretiva completa do contrato de delegação.
 * Defaults travados pelo Mestre:
 * - aooPolicy: "auto_engine"
 * - visibilityPolicy: "combatant_perception"
 * - stopConditions: pausam apenas a delegação por padrão (pauseSessionOnTrigger=false)
 */
export const delegationDirectiveSchema = z
  .object({
    globalGoal: z.string().trim().min(4).max(600),
    combatantDirectives: z
      .record(z.string().min(1).max(80), combatantDirectiveSchema)
      .default({}),
    stopConditions: delegationStopConditionsSchema.default({
      pauseIfCombatantHpPercentBelow: [],
      pauseIfAnyHeroDown: { enabled: false, pauseSessionOnTrigger: false },
      pauseAtRound: null,
      pauseOnLastEnemy: { enabled: false, pauseSessionOnTrigger: false },
    }),
    aooPolicy: z.enum(["auto_engine", "copilot_prompt"]).default("auto_engine"),
    visibilityPolicy: z
      .enum(["combatant_perception", "gm_tactical"])
      .default("combatant_perception"),
    maxActionsPerTurn: z.number().int().min(1).max(8).default(6),
  })
  .strict();

export type DelegationDirective = z.infer<typeof delegationDirectiveSchema>;

// =========================================================================
// Schema estrito para seleção de CombatAction (proíbe campos fabricados)
// =========================================================================

const positionStrictSchema = z
  .object({
    x: z.number().int().min(0).max(60),
    y: z.number().int().min(0).max(60),
  })
  .strict();

const position3DStrictSchema = z
  .object({
    x: z.number().int().min(0).max(60),
    y: z.number().int().min(0).max(60),
    elevationFeet: z.number().int().min(0).max(2000),
  })
  .strict();

export const delegatedCombatActionSchema = z
  .object({
    type: z.enum([
      "move",
      "five-foot-step",
      "climb",
      "hop-up",
      "jump-down",
      "long-jump",
      "fly",
      "attack",
      "full-attack",
      "charge",
      "total-defense",
      "withdraw",
      "cast",
      "artifact-cast",
      "rage",
      "smite",
      "lay-on-hands",
      "divine-wholeness",
      "turn-undead",
      "greater-turn-undead",
      "stabilize",
      "wake-ally",
      "extinguish-brimstone",
      "stand-up",
      "face",
      "swap-weapon",
      "use-item",
      "grapple-start",
      "grapple-pin",
      "grapple-hog-tie",
      "grapple-escape",
      "grapple-damage",
      "grapple-release",
      "monster-ability",
      "end-turn",
      "aoo",
      "decline-aoo",
      "power-attack",
      "combat-expertise",
      "dominate-command",
    ]),
    actorId: z.string().trim().min(1).max(80),
    actionId: z.string().max(120).optional(),
    path: z.array(positionStrictSchema).max(40).optional(),
    targetId: z.string().max(80).optional(),
    attackId: z.string().max(80).optional(),
    spellId: z.string().max(80).optional(),
    preparedEntryId: z.string().max(250).optional(),
    magicVestmentTarget: z.enum(["armor", "shield"]).optional(),
    energyType: z.enum(["acid", "cold", "electricity", "fire", "sonic"]).optional(),
    targetWeaponId: z.string().max(120).optional(),
    magicFangMode: z.enum(["single", "all"]).optional(),
    spellImmunityIds: z.array(z.string().max(120)).min(1).max(5).optional(),
    targetIds: z.array(z.string().max(80)).min(1).max(24).optional(),
    restorationAbility: z.enum(["str", "dex", "con", "int", "wis", "cha"]).optional(),
    restorationMode: z.enum(["cure-damage", "dispel-penalty"]).optional(),
    cleanseChoice: z.enum(["blinded", "deafened"]).optional(),
    blindnessDeafnessChoice: z.enum(["blinded", "deafened"]).optional(),
    dominateDirective: z.enum(["stand-still", "fight-for-caster", "retreat"]).optional(),
    dispelMode: z.enum(["targeted", "area"]).optional(),
    dispelEffectId: z.string().max(120).optional(),
    continueCast: z.boolean().optional(),
    itemId: z.string().max(80).optional(),
    consumableInstanceId: z.string().max(80).optional(),
    abilityId: z.string().max(80).optional(),
    drop: z.boolean().optional(),
    destination: positionStrictSchema.optional(),
    destinationElevationFeet: z.number().int().min(0).max(2000).optional(),
    flightPath: z.array(position3DStrictSchema).min(1).max(60).optional(),
    flightIntent: z.enum(["takeoff", "fly", "land", "hover"]).optional(),
    flightHeadingDeg: z
      .number()
      .int()
      .min(0)
      .max(315)
      .refine((v) => v % 45 === 0)
      .optional(),
    facing: z.number().optional(),
    amount: z.number().int().optional(),
    style: z.enum(["rapid-shot", "manyshot", "whirlwind"]).optional(),
    damageMode: z.enum(["lethal", "nonlethal"]).optional(),
    restraintKind: z
      .enum(["rope", "silk-rope", "chain", "manacles", "manacles-masterwork"])
      .optional(),
    useRope: z.boolean().optional(),
    defensive: z.boolean().optional(),
    holdId: z.string().max(80).optional(),
    escapeMethod: z.enum(["grapple", "escape-artist", "strength"]).optional(),
    grabIntent: z.enum(["normal", "limb-only", "off"]).optional(),
    sequence: z
      .array(
        z
          .object({
            slotId: z.string().max(80),
            targetId: z.string().max(80),
          })
          .strict(),
      )
      .max(12)
      .optional(),
    sequenceCursor: z.number().int().min(0).max(16).optional(),
    edgeId: z.string().max(80).optional(),
    accelerated: z.boolean().optional(),
    expectedRevision: z.string().max(80).optional(),
    artifactInstanceId: z.string().max(80).optional(),
    artifactPowerId: z.string().max(80).optional(),
    sacrificedEntryId: z.string().max(80).optional(),
  })
  .strict();

// =========================================================================
// Invariante de servidor: somente combatentes sem dono jogador (!ownerId)
// =========================================================================

export function validateDelegatedCombatants(
  combatants: readonly Combatant[],
  delegatedCombatantIds: readonly string[],
): { ok: true; ids: string[] } | { ok: false; code: string; message: string } {
  const uniqueIds = Array.from(new Set(delegatedCombatantIds.map((s) => s.trim()).filter(Boolean)));
  if (uniqueIds.length === 0) {
    return {
      ok: false,
      code: "EMPTY_COMBATANTS",
      message: "Selecione ao menos um combatente não controlado por jogador para delegar.",
    };
  }
  if (uniqueIds.length > 16) {
    return {
      ok: false,
      code: "TOO_MANY_COMBATANTS",
      message: "Máximo de 16 combatentes delegados por encontro.",
    };
  }

  const byId = new Map(combatants.map((c) => [c.id, c]));
  for (const id of uniqueIds) {
    const c = byId.get(id);
    if (!c) {
      return {
        ok: false,
        code: "COMBATANT_NOT_FOUND",
        message: `Combatente "${id}" não existe no encontro ativo.`,
      };
    }
    if (c.ownerId) {
      return {
        ok: false,
        code: "PLAYER_HERO_DELEGATION_FORBIDDEN",
        message: `O herói "${c.name}" pertence a um jogador e NUNCA pode ser delegado ao Copiloto.`,
      };
    }
  }

  return { ok: true, ids: uniqueIds };
}

// =========================================================================
// Canonicalização e casamento estrito contra getLegalActions() do motor
// =========================================================================

function canonicalizeValue(value: unknown): unknown {
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map(canonicalizeValue);
  const obj = value as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(obj).sort()) {
    const v = obj[key];
    if (v !== undefined) {
      out[key] = canonicalizeValue(v);
    }
  }
  return out;
}

export function canonicalActionJson(action: CombatAction): string {
  return JSON.stringify(canonicalizeValue(action));
}

export function computeLegalActionKey(action: CombatAction): string {
  const hash = createHash("sha256")
    .update(canonicalActionJson(action))
    .digest("hex")
    .slice(0, 14);
  return `${action.type}:${hash}`;
}

export function describeLegalAction(
  action: CombatAction,
  combatants: readonly Combatant[],
): string {
  const targetName = action.targetId
    ? combatants.find((c) => c.id === action.targetId)?.name ?? action.targetId
    : null;
  const dest =
    action.destination ??
    (action.path && action.path.length > 0
      ? action.path[action.path.length - 1]
      : undefined);
  const destStr = dest ? `(${dest.x},${dest.y})` : "";

  switch (action.type) {
    case "move":
      return `Mover até ${destStr}`;
    case "five-foot-step":
      return `Passo de 1,5 m até ${destStr}`;
    case "long-jump":
      return `Salto horizontal${destStr ? ` até ${destStr}` : ""}`;
    case "jump-down":
      return `Descida por salto${destStr ? ` até ${destStr}` : ""}`;
    case "hop-up":
      return `Salto curto${destStr ? ` até ${destStr}` : ""}`;
    case "climb":
      return `Escalar${action.accelerated ? " (acelerado)" : ""}${destStr ? ` até ${destStr}` : ""}`;
    case "attack":
      return `Atacar ${targetName ?? ""}${action.attackId ? ` [${action.attackId}]` : ""}${action.damageMode === "nonlethal" ? " (não letal)" : ""}`.trim();
    case "full-attack":
      return `Ataque total em ${targetName ?? "alvo"}${action.style ? ` (${action.style})` : ""}${action.damageMode === "nonlethal" ? " (não letal)" : ""}`;
    case "charge":
      return `Investida em ${targetName ?? "alvo"}${destStr ? ` via ${destStr}` : ""}`;
    case "cast":
      return `Conjurar ${action.spellId ?? "magia"}${targetName ? ` em ${targetName}` : ""}${action.defensive ? " (defensiva)" : ""}`;
    case "monster-ability":
      return `Usar habilidade ${action.abilityId ?? ""}${targetName ? ` em ${targetName}` : ""}`.trim();
    case "use-item":
      return `Usar item ${action.itemId ?? ""}${targetName ? ` em ${targetName}` : ""}`.trim();
    case "aoo":
      return `Ataque de Oportunidade em ${targetName ?? "alvo"}`;
    case "decline-aoo":
      return "Recusar Ataque de Oportunidade";
    case "total-defense":
      return "Defesa total";
    case "withdraw":
      return `Retirada até ${destStr}`;
    case "stand-up":
      return "Levantar-se";
    case "rage":
      return "Entrar em Fúria";
    case "smite":
      return "Preparar Destruir o Mal";
    case "lay-on-hands":
      return `Impor Mãos em ${targetName ?? "alvo"}`;
    case "greater-turn-undead":
      return "Expulsão Maior (destruição por poder solar)";
    case "turn-undead":
      return "Expulsar/Repreender mortos-vivos (destruição ou cower quando elegível)";
    case "divine-wholeness":
      return "Plenitude Divina (cura própria)";
    case "stabilize":
      return `Estabilizar ${targetName ?? "alvo"}`;
    case "extinguish-brimstone":
      return "Apagar Chamas de Enxofre (rodada completa)";
    case "wake-ally":
      return `Despertar ${targetName ?? "aliado"} do Sono`;
    case "grapple-start":
      return `Iniciar Agarrar em ${targetName ?? "alvo"}`;
    case "grapple-pin":
      return `Imobilizar (Pin) ${targetName ?? "alvo"}`;
    case "grapple-hog-tie":
      return `Amarrar/Algemar ${targetName ?? "alvo"}${action.restraintKind ? ` (${action.restraintKind})` : ""}`;
    case "grapple-escape":
      return `Tentar soltar-se (${action.escapeMethod ?? "grapple"})`;
    case "grapple-damage":
      return "Causar dano no agarrar";
    case "grapple-release":
      return "Soltar alvo agarrado";
    case "swap-weapon":
      return `Trocar arma${action.itemId ? ` (${action.itemId})` : ""}`;
    case "power-attack":
      return `Ataque Poderoso (${action.amount ?? 0})`;
    case "combat-expertise":
      return `Especialização em Combate (${action.amount ?? 0})`;
    case "end-turn":
      return "Encerrar turno";
    default:
      return `${action.type}${targetName ? ` → ${targetName}` : ""}`;
  }
}

export function matchActionAgainstLegal(
  legalActions: readonly CombatAction[],
  selector: { actionKey?: string; action?: CombatAction },
): { matched: CombatAction; actionKey: string } | null {
  if (selector.actionKey) {
    for (const candidate of legalActions) {
      const key = computeLegalActionKey(candidate);
      if (key === selector.actionKey) {
        return { matched: candidate, actionKey: key };
      }
    }
    return null;
  }
  if (selector.action) {
    const { sequenceCursor, ...actionWithoutCursor } = selector.action;
    const targetCanonical = canonicalActionJson(actionWithoutCursor);
    for (const candidate of legalActions) {
      const candWithoutCursor = { ...candidate };
      delete candWithoutCursor.sequenceCursor;
      if (canonicalActionJson(candWithoutCursor) === targetCanonical) {
        return {
          matched:
            sequenceCursor !== undefined
              ? { ...candidate, sequenceCursor }
              : candidate,
          actionKey: computeLegalActionKey(candidate),
        };
      }
    }
    return null;
  }
  return null;
}

// =========================================================================
// Projeção de percepção do combatente (combatant_perception vs gm_tactical)
// =========================================================================

const DARKVISION_CREATURE_TYPES = new Set([
  "undead",
  "construct",
  "elemental",
  "aberration",
  "dragon",
  "outsider",
  "magical beast",
  "monstrous humanoid",
  "ooze",
]);

function inferCombatantVisionObserver(combat: CombatState, combatant: Combatant) {
  const lowerType = combatant.creatureType?.trim().toLowerCase() ?? "";
  const inferredQualities =
    !combatant.raceId &&
    combatant.kind === "monster" &&
    DARKVISION_CREATURE_TYPES.has(lowerType)
      ? "Darkvision 60 ft."
      : undefined;
  return combatantVisionObserver(combat.map, combatant, inferredQualities, combat);
}

export interface DelegatedPerceivedCombatant {
  id: string;
  name: string;
  team: "party" | "monsters";
  isPlayerHero: boolean;
  position: Position;
  elevationFeet: number;
  airborne: boolean;
  size: Combatant["size"];
  distanceFeet: number;
  inMeleeReach: boolean;
  conditions: Combatant["conditions"];
  vitalityBand: string;
  hp?: number;
  maxHp?: number;
}

export interface DelegatedPerceptionProjection {
  visibilityPolicy: "combatant_perception" | "gm_tactical";
  perceivedCombatantIds: Set<string>;
  combatants: DelegatedPerceivedCombatant[];
  asciiBoard: string;
  boardLegend: string[];
}

export function buildDelegatedPerceptionProjection(params: {
  run: GmEncounterRunData;
  actor: Combatant;
  visibilityPolicy: "combatant_perception" | "gm_tactical";
  doors?: readonly GmMapDoor[];
}): DelegatedPerceptionProjection {
  const { run, actor, visibilityPolicy } = params;
  const combat = run.combat;
  const map = combat.map;
  const width = Math.max(1, Math.min(40, map.width));
  const height = Math.max(1, Math.min(40, map.height));
  const opaqueWalls = getVisionOpaqueWalls(map);
  const stealthedUnits = run.vision?.stealthedUnits ?? {};

  // Computa grade de visão do combatente quando em combatant_perception
  let observerGrid: Uint8Array | null = null;
  let visualGrid: Uint8Array | null = null;
  let observer: VisionObserver | null = null;
  const gmOverride = actor.team === "party" && run.vision?.enabled && run.vision.mode !== "off"
    ? run.vision.gmOverride : { forcedVisible: [], forcedHidden: [] };
  if (visibilityPolicy === "combatant_perception") {
    const actorPositions = new Map<string, Position>();
    const actorElevations = new Map<string, number>();
    const actorFacings = new Map<string, number>();
    for (const c of combat.combatants) {
      actorPositions.set(c.id, c.position);
      actorElevations.set(c.id, combatantElevationFeet(map, c));
      if (c.facing !== undefined) actorFacings.set(c.id, c.facing);
    }
    const allSources: LightSource[] = [
      ...(run.vision?.lightSources ?? []),
      ...collectCombatSpellLightSources(combat),
    ];
    const ambientLight = run.vision?.enabled
      ? run.vision.ambientLight
      : "bright";
    const lightField = computeLightField(map, allSources, {
      actorPositions,
      actorElevations,
      actorFacings,
      opaqueWalls,
    });
    observer = inferCombatantVisionObserver(combat, actor);
    observerGrid = computeObserverVision(map, observer, { ambientLight, lightField, opaqueWalls, gmOverride });
    visualGrid = observer.profile.blindsightFeet > 0
      ? computeObserverVision(map, { ...observer, profile: { ...observer.profile, blindsightFeet: 0 } },
          { ambientLight, lightField, opaqueWalls, gmOverride })
      : observerGrid;
  }

  const perceivedCombatantIds = new Set<string>([actor.id]);
  const perceivedList: DelegatedPerceivedCombatant[] = [];

  for (const c of combat.combatants) {
    if (c.id === actor.id) continue;

    let visible = true;
    if (visibilityPolicy === "combatant_perception") {
      visible = Boolean(observer && visualGrid && isTargetPreciselyDetected({
        map, observer, visualProjection: { enabled: true, width: map.width, height: map.height, cells: visualGrid },
        target: { position: c.position, size: c.size, elevationFeet: combatantElevationFeet(map, c), invisible: isInvisibleInCombat(combat,c) },
        gmOverride, stealth: c.team !== actor.team ? stealthedUnits[c.id] : undefined,
        spotBonus: abilityModifier(effectiveAbilityScore(actor, "wis")),
        combat,
        hidePenalty: glitterdustHidePenalty(c, visionMagicSuppressedAt(combat, c)),
      }));
    }

    if (!visible) continue;
    perceivedCombatantIds.add(c.id);

    const dist = combatDistanceFeet(combat, actor, c);
    const reachFeet = Math.max(5, actor.reachFeet);
    const band = vitalityBandOf(c.hp, c.maxHp, c.conditions);
    const elevationFeet = combatantElevationFeet(map, c);
    const airborne = isCombatantAirborne(map, c);
    perceivedList.push({
      id: c.id,
      name: c.name,
      team: c.team,
      isPlayerHero: Boolean(c.ownerId && c.team === "party"),
      position: { ...c.position },
      elevationFeet,
      airborne,
      size: c.size,
      distanceFeet: dist,
      inMeleeReach: canCombatantMeleeReach(combat, actor, c, reachFeet),
      conditions: [...c.conditions],
      vitalityBand: band,
      ...(visibilityPolicy === "gm_tactical" ? { hp: c.hp, maxHp: c.maxHp } : {}),
    });
  }

  // Miniatura ASCII respeitando a percepção do combatente (células não vistas = '?')
  const grid: string[][] = Array.from({ length: height }, (_, y) =>
    Array.from({ length: width }, (_, x) => {
      if (observerGrid) {
        const code = observerGrid[y * map.width + x] ?? 0;
        if (code < CELL_VISION_CODE["visible-darkvision"]) return "?";
      }
      return ".";
    }),
  );

  for (const wallKey of map.walls) {
    const [xs, ys] = wallKey.split(",");
    const x = Number(xs);
    const y = Number(ys);
    if (x >= 0 && x < width && y >= 0 && y < height && grid[y]![x] !== "?") {
      grid[y]![x] = "#";
    }
  }

  for (const door of params.doors ?? []) {
    const [dxs, dys] = door.cell.split(",");
    const dx = Number(dxs);
    const dy = Number(dys);
    if (dx < 0 || dx >= width || dy < 0 || dy >= height) continue;
    if (grid[dy]![dx] === "?") continue;
    if (door.visibility === "gm-secret" && door.state !== "open") {
      if (visibilityPolicy === "gm_tactical") {
        grid[dy]![dx] = "S";
      }
    } else {
      grid[dy]![dx] = door.state === "open" ? "d" : "D";
    }
  }

  const legend: string[] = [];
  // O próprio combatente delegado aparece sempre como '@'
  if (
    actor.position.x >= 0 &&
    actor.position.x < width &&
    actor.position.y >= 0 &&
    actor.position.y < height
  ) {
    grid[actor.position.y]![actor.position.x] = "@";
  }
  legend.push(`@=${actor.name} [VOCÊ] (${actor.position.x},${actor.position.y})`);

  let allyIdx = 0;
  let foeIdx = 0;
  for (const c of perceivedList) {
    let symbol: string;
    if (c.team === actor.team) {
      allyIdx += 1;
      symbol = allyIdx <= 26 ? String.fromCharCode(64 + allyIdx) : "A";
    } else {
      foeIdx += 1;
      symbol = foeIdx <= 9 ? String(foeIdx) : String.fromCharCode(96 + ((foeIdx - 9) % 26 || 1));
    }
    if (
      c.position.x >= 0 &&
      c.position.x < width &&
      c.position.y >= 0 &&
      c.position.y < height
    ) {
      grid[c.position.y]![c.position.x] = symbol;
    }
    const statusTag = c.vitalityBand === "down" ? " [caído]" : ` [${c.vitalityBand}]`;
    legend.push(`${symbol}=${c.name} (${c.team}, ${c.position.x},${c.position.y}${statusTag})`);
  }

  const lines = grid.map((row, y) => `${String(y).padStart(2, " ")} ${row.join("")}`);
  return {
    visibilityPolicy,
    perceivedCombatantIds,
    combatants: perceivedList,
    asciiBoard: lines.join("\n"),
    boardLegend: legend,
  };
}

/**
 * Filtra ações legais direcionadas a alvos não percebidos pelo combatente quando
 * `visibilityPolicy === "combatant_perception"` (impede metagaming sobre furtivos/escondidos).
 */
export function filterLegalActionsByPerception(
  legalActions: readonly CombatAction[],
  actorId: string,
  perception: DelegatedPerceptionProjection,
): CombatAction[] {
  if (perception.visibilityPolicy === "gm_tactical") {
    return legalActions.filter(
      (action) => action.type !== "convert-cleric-cure" && action.type !== "convert-cleric-inflict" && action.spellId!=="enervation",
    );
  }
  return legalActions.filter((action) => {
    if (action.type === "convert-cleric-cure" || action.type === "convert-cleric-inflict") return false; // MCP ainda não aceita origem exata de preparo.
    // Destruição parcial de mortos-vivos depende da lista completa de candidatos.
    // Não permita que o botão sem targetId sinalize presença/força de criatura oculta.
    if (action.type === "turn-undead" || action.type === "greater-turn-undead" || action.spellId==="enervation") return false;
    if (action.targetId && action.targetId !== actorId) {
      if (!perception.perceivedCombatantIds.has(action.targetId)) {
        return false;
      }
    }
    if (action.targetIds?.some(id => id !== actorId && !perception.perceivedCombatantIds.has(id))) return false;
    if (action.sequence && action.sequence.length > 0) {
      for (const step of action.sequence) {
        if (
          step.targetId !== actorId &&
          !perception.perceivedCombatantIds.has(step.targetId)
        ) {
          return false;
        }
      }
    }
    return true;
  });
}

// =========================================================================
// Avaliação estritamente pós-ação de stopConditions (NUNCA desfaz ação)
// =========================================================================

export interface StopConditionsEvaluation {
  shouldComplete: boolean;
  triggered: boolean;
  pauseSession: boolean;
  reasons: string[];
  newlyTriggeredKeys: string[];
}

export function evaluateDelegationStopConditions(params: {
  combat: CombatState;
  directive: DelegationDirective;
  acknowledgedTriggers?: readonly string[];
}): StopConditionsEvaluation {
  const { combat, directive } = params;
  if (combat.status !== "active") {
    return {
      shouldComplete: true,
      triggered: false,
      pauseSession: false,
      reasons: [],
      newlyTriggeredKeys: [],
    };
  }

  const already = new Set(params.acknowledgedTriggers ?? []);
  const reasons: string[] = [];
  const newlyTriggeredKeys: string[] = [];
  let pauseSession = false;

  const sc = directive.stopConditions;

  // 1) PV de combatentes específicos abaixo do limiar percentual
  for (const rule of sc.pauseIfCombatantHpPercentBelow) {
    const key = `hp_below:${rule.combatantId}:${rule.thresholdPercent}`;
    if (already.has(key)) continue;
    const c = combat.combatants.find((item) => item.id === rule.combatantId);
    if (!c || c.maxHp <= 0) continue;
    const pct = Math.round((Math.max(0, c.hp) / c.maxHp) * 100);
    if (c.hp <= 0 || pct <= rule.thresholdPercent) {
      newlyTriggeredKeys.push(key);
      reasons.push(
        `${c.name} atingiu ${c.hp}/${c.maxHp} PV (${pct}% ≤ ${rule.thresholdPercent}%).`,
      );
      if (rule.pauseSessionOnTrigger) pauseSession = true;
    }
  }

  // 2) Qualquer herói de jogador caído / inconsciente / morrendo / morto
  if (sc.pauseIfAnyHeroDown.enabled) {
    for (const c of combat.combatants) {
      if (c.team !== "party" || !c.ownerId) continue;
      const isDown =
        c.hp <= 0 ||
        c.conditions.includes("unconscious") ||
        c.conditions.includes("dying") ||
        c.conditions.includes("dead");
      if (!isDown) continue;
      const key = `hero_down:${c.id}`;
      if (already.has(key)) continue;
      newlyTriggeredKeys.push(key);
      reasons.push(`Herói de jogador caído: ${c.name} (${c.hp}/${c.maxHp} PV).`);
      if (sc.pauseIfAnyHeroDown.pauseSessionOnTrigger) pauseSession = true;
    }
  }

  // 3) Rodada específica atingida
  if (sc.pauseAtRound) {
    const key = `round:${sc.pauseAtRound.round}`;
    if (!already.has(key) && combat.round >= sc.pauseAtRound.round) {
      newlyTriggeredKeys.push(key);
      reasons.push(`Rodada ${combat.round} atingida (gatilho configurado: rodada ${sc.pauseAtRound.round}).`);
      if (sc.pauseAtRound.pauseSessionOnTrigger) pauseSession = true;
    }
  }

  // 4) Resta apenas 1 inimigo consciente
  if (sc.pauseOnLastEnemy.enabled) {
    const key = "last_enemy";
    if (!already.has(key)) {
      const consciousEnemies = combat.combatants.filter(
        (c) => c.team === "monsters" && !isOutOfFight(c),
      );
      if (consciousEnemies.length === 1) {
        newlyTriggeredKeys.push(key);
        reasons.push(`Resta apenas 1 inimigo de pé: ${consciousEnemies[0]!.name}.`);
        if (sc.pauseOnLastEnemy.pauseSessionOnTrigger) pauseSession = true;
      }
    }
  }

  return {
    shouldComplete: false,
    triggered: newlyTriggeredKeys.length > 0,
    pauseSession,
    reasons,
    newlyTriggeredKeys,
  };
}
