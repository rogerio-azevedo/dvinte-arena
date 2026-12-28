import {SnaMesaStartSchema,SnaMesaCompletionSchema,SnaMesaFactsCommandSchema,SnaMesaSystemStepSchema,SnaMesaAbandonSchema,isSnaMesaTestPilotEnabled,isSnaMesaPilotCommand} from "./sna-pilot-contract";
import { z } from "zod";
import { R4GmFactsInputSchema, R4DivineWordIdSchema } from "@/lib/rules/spells/r4-scene-facts";
import {
  DEFAULT_BLANK_GRID_MAP_REF,
  MAX_BLANK_MAP_DIMENSION,
  MIN_BLANK_MAP_DIMENSION,
  legacyMapPresetIdOf,
  normalizeMapRef,
} from "./map-ref";
import { gmCampaignAbsencePolicySchema } from "./pc-control";
import {
  gmCampaignAbsenceRewardPolicySchema,
  initialSessionParticipationItemSchema,
} from "./session-participation";
import type { GmEncounterDraft } from "./types";

export const gmSessionMusicPresetSchema = z.enum([
  "auto",
  "combat-common",
  "combat-dungeon",
  "combat-boss",
  "silence",
]);

export const positionSchema = z.object({
  x: z.number().int().min(0).max(40),
  y: z.number().int().min(0).max(40),
});

export const mapRefSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("preset"),
    presetId: z.string().trim().min(1).max(80),
  }),
  z.object({
    kind: z.literal("blank"),
    mode: z.enum(["theater", "grid"]),
    title: z.string().trim().min(1).max(80).optional(),
    width: z
      .number()
      .int()
      .min(MIN_BLANK_MAP_DIMENSION)
      .max(MAX_BLANK_MAP_DIMENSION)
      .optional(),
    height: z
      .number()
      .int()
      .min(MIN_BLANK_MAP_DIMENSION)
      .max(MAX_BLANK_MAP_DIMENSION)
      .optional(),
    floorColor: z
      .string()
      .regex(/^#[0-9a-fA-F]{6}$/)
      .optional(),
  }),
  z.object({
    kind: z.literal("custom"),
    mapId: z.string().trim().min(1).max(100),
    revisionId: z.string().trim().min(1).max(100).optional(),
  }),
]);

export const gmShopPolicySchema = z.object({
  shopEnabled: z.boolean().default(true),
  settlementLabel: z.string().trim().max(60).optional(),
  maxItemPriceGp: z.number().int().min(1).max(1_000_000).nullable().optional(),
  allowMagicItems: z.boolean().default(true),
  allowScrolls: z.boolean().default(true),
  allowCustomForge: z.boolean().default(true),
  resaleRatio: z.number().min(0).max(1).default(0.5),
  blockedItemIds: z.array(z.string().trim().min(1).max(100)).max(200).default([]),
});

export const gmCampaignSettingsSchema = z.object({
  version: z.literal(1).default(1),
  showEnemyHpToPlayers: z.boolean().default(false),
  allowPlayerFreeRoll: z.boolean().default(true),
  defaultAiDifficulty: z
    .enum(["explorer", "adventurer", "heroic", "nightmare"])
    .default("adventurer"),
  fogOfWarDefaultMode: z.enum(["off", "party", "individual"]).optional(),
  enforceIlluminationConcealment: z.boolean().optional(),
  fallImpactEnabled: z.boolean().optional(),
  shopPolicy: gmShopPolicySchema.optional(),
  absenceControlPolicy: gmCampaignAbsencePolicySchema.optional(),
  absenceRewardPolicy: gmCampaignAbsenceRewardPolicySchema.optional(),
  rollTimerMode: z.enum(["timed-10s", "narrative-no-deadline"]).optional(),
  hideSaveDcFromPlayers: z.boolean().optional(),
  aooTimerSeconds: z.number().int().min(3).max(120).nullable().optional(),
});

export const createCampaignInputSchema = z.object({
  title: z.string().trim().min(2).max(80),
  description: z.string().trim().max(600).default(""),
  privateNotes: z.string().max(4000).optional(),
  alias: z.string().trim().min(2).max(30).default("Mestre"),
  settings: gmCampaignSettingsSchema.optional(),
  idempotencyKey: z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/).optional(),
});

export const updateCampaignInputSchema = z.object({
  title: z.string().trim().min(2).max(80).optional(),
  description: z.string().trim().max(600).optional(),
  privateNotes: z.string().max(4000).optional(),
  status: z.enum(["draft", "active", "archived"]).optional(),
  settings: gmCampaignSettingsSchema.optional(),
  expectedRevision: z.number().int().min(1).optional(),
});

export const createInviteInputSchema = z.object({
  expiresInHours: z.number().int().min(1).max(720).default(72),
  maxUses: z.number().int().min(1).max(12).default(6),
});

export const revokeInviteInputSchema = z.object({
  inviteId: z.string().min(1).max(100),
});

export const acceptInviteInputSchema = z.object({
  alias: z.string().trim().min(2).max(30).optional(),
  characterId: z.string().min(1).max(100).optional(),
  rosterId: z.uuid().optional(),
  quickClassId: z.string().min(1).max(40).optional(),
  quickLevel: z.number().int().min(1).max(20).optional(),
  quickName: z.string().trim().min(2).max(40).optional(),
  idempotencyKey: z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/).optional(),
});

export const monsterOverrideSchema = z.object({
  baseTemplateId: z.string().min(1).max(100),
  miniId: z.string().min(1).max(100).optional(),
  cr: z.number().min(0.125).max(30).optional(),
  hp: z.number().int().min(1).max(2000).optional(),
  armorBonus: z.number().int().min(0).max(30).optional(),
  shieldBonus: z.number().int().min(0).max(15).optional(),
  naturalArmor: z.number().int().min(0).max(40).optional(),
  speed: z.number().int().min(5).max(120).optional(),
  bab: z.number().int().min(0).max(40).optional(),
  attackBonusDelta: z.number().int().min(-15).max(20).optional(),
  damageBonusDelta: z.number().int().min(-15).max(30).optional(),
  tacticalProfile: z
    .enum(["pack", "soldier", "brute", "skirmisher", "caster", "controller", "mindless"])
    .optional(),
  intelligence: z.number().int().min(0).max(40).optional(),
  size: z
    .enum([
      "fine",
      "diminutive",
      "tiny",
      "small",
      "medium",
      "large",
      "huge",
      "gargantuan",
      "colossal",
    ])
    .optional(),
});

export const creatureInputSchema = z.object({
  name: z.string().trim().min(2).max(60),
  kind: z.enum(["monster-override", "npc-class"]),
  teamDefault: z.enum(["monsters", "party"]).default("monsters"),
  monsterOverride: monsterOverrideSchema.optional(),
  classSpec: z
    .object({
      classId: z.string().min(1).max(40),
      raceId: z.string().min(1).max(40).optional(),
      level: z.number().int().min(1).max(20),
      weaponId: z.string().min(1).max(60).optional(),
      armorId: z.string().min(1).max(60).nullable().optional(),
      shieldId: z.string().min(1).max(60).nullable().optional(),
      seed: z.number().int().optional(),
    })
    .optional(),
  build: z.record(z.string(), z.unknown()).optional(),
  privateNotes: z.string().max(4000).optional(),
});

export const encounterUnitSchema = z.object({
  unitId: z.string().min(1).max(80),
  label: z.string().trim().min(1).max(60),
  source: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("srd"), templateId: z.string().min(1).max(100) }),
    z.object({ kind: z.literal("creature"), creatureId: z.string().min(1).max(100) }),
  ]),
  team: z.enum(["monsters", "party"]).default("monsters"),
  position: positionSchema,
  initialElevationFeet: z
    .number()
    .int()
    .min(0)
    .max(500)
    .refine((v) => v % 5 === 0, "Altitude inicial deve ser múltiplo de 5 pés.")
    .optional(),
  initialFlightManualOverride: z.boolean().optional(),
  control: z.enum(["manual", "auto"]).default("auto"),
  hidden: z.boolean().optional(),
  wave: z.number().int().min(1).max(5).optional(),
  privateNotes: z.string().max(1000).optional(),
});

export const encounterDraftSchema = z
  .object({
    schemaVersion: z.literal(1).default(1),
    title: z.string().trim().min(2).max(80),
    objective: z.string().trim().max(300).default(""),
    publicDescription: z.string().trim().max(1000).default(""),
    privateNotes: z.string().max(4000).optional(),
    mapPresetId: z.string().trim().min(1).max(120).optional(),
    mapRef: mapRefSchema.optional(),
    aiDifficulty: z
      .enum(["explorer", "adventurer", "heroic", "nightmare"])
      .default("adventurer"),
    units: z.array(encounterUnitSchema).max(24),
    partySpawns: z.array(positionSchema).max(8).optional(),
  })
  .transform((raw): GmEncounterDraft => {
    const normalizedRef = normalizeMapRef(
      { mapRef: raw.mapRef, mapPresetId: raw.mapPresetId },
      DEFAULT_BLANK_GRID_MAP_REF,
    );
    return {
      schemaVersion: raw.schemaVersion,
      title: raw.title,
      objective: raw.objective,
      publicDescription: raw.publicDescription,
      ...(raw.privateNotes !== undefined ? { privateNotes: raw.privateNotes } : {}),
      mapRef: normalizedRef,
      mapPresetId: legacyMapPresetIdOf(normalizedRef),
      aiDifficulty: raw.aiDifficulty,
      units: raw.units,
      ...(raw.partySpawns ? { partySpawns: raw.partySpawns } : {}),
    };
  });

export const encounterActionSchema = z.object({
  action: z.enum(["publish", "dry-run"]),
  draft: encounterDraftSchema.optional(),
});

export const openSessionInputSchema = z.object({
  title: z.string().trim().max(120).optional(),
  mapRef: mapRefSchema.optional(),
  mapPresetId: z.string().trim().min(1).max(120).optional(),
  sessionPlanId: z.uuid().optional(),
  initialParticipation: z.array(initialSessionParticipationItemSchema).max(20).optional(),
});

const cueAudienceSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("watch_only") }),
  z.object({ kind: z.literal("awake_only") }),
  z.object({ kind: z.literal("all") }),
  z.object({ kind: z.literal("specific_heroes"), heroIds: z.array(z.string()).max(8) }),
  z.object({ kind: z.literal("within_radius"), radiusCells: z.number().min(1).max(30) }),
]);

const conditionEnum = z.enum([
  "flat-footed",
  "prone",
  "grappled",
  "pinned",
  "helpless",
  "staggered",
  "dying",
  "stable",
  "dead",
  "disabled",
  "unconscious",
  "sleeping",
  "blinded",
  "deafened",
  "diseased",
  "confused",
  "dazed",
  "stunned",
  "rebuked",
  "paralyzed",
  "petrified",
  "engulfed",
  "shaken",
  "frightened",
  "panicked",
  "fatigued",
  "exhausted",
  "raging",
  "entangled",
  "charging",
  "total-defense",
  "withdrawing",
]);

const gmInterventionSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("adjust_hp"),
    combatantId: z.string().min(1).max(80),
    delta: z.number().int().min(-500).max(500).optional(),
    setHp: z.number().int().min(-50).max(2000).optional(),
    nonlethalDelta: z.number().int().min(-500).max(500).optional(),
    setNonlethal: z.number().int().min(0).max(2000).optional(),
    reason: z.string().trim().min(2).max(240),
  }),
  z.object({
    kind: z.literal("add_condition"),
    combatantId: z.string().min(1).max(80),
    condition: conditionEnum,
    durationRounds: z.number().int().min(1).max(100).nullable().optional(),
    label: z.string().trim().max(80).optional(),
    reason: z.string().trim().min(2).max(240),
  }),
  z.object({
    kind: z.literal("remove_condition"),
    combatantId: z.string().min(1).max(80),
    condition: conditionEnum,
    reason: z.string().trim().min(2).max(240),
  }),
  z.object({
    kind: z.literal("move_token"),
    combatantId: z.string().min(1).max(80),
    position: positionSchema,
    elevationFeet: z.number().int().min(0).max(500).optional(),
    gmManualOverride: z.boolean().optional(),
    reason: z.string().trim().min(2).max(240),
  }),
  z.object({
    kind: z.literal("set_initiative"),
    combatantId: z.string().min(1).max(80),
    total: z.number().int().min(-20).max(60),
    reason: z.string().trim().min(2).max(240),
  }),
  z.object({
    kind: z.literal("reveal_unit"),
    unitId: z.string().min(1).max(80),
    position: positionSchema.optional(),
    reason: z.string().trim().min(2).max(240),
  }),
  z.object({
    kind: z.literal("skip_turn"),
    reason: z.string().trim().min(2).max(240),
  }),
  z.object({
    kind: z.literal("decline_pending_aoo"),
    reason: z.string().trim().min(2).max(240),
  }),
]);

const adHocCheckSchema = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("save"),
    targetId: z.string().min(1).max(80),
    saveType: z.enum(["fort", "ref", "will"]),
    dc: z.number().int().min(1).max(50).optional(),
    sourceLabel: z.string().trim().min(1).max(100),
    visibility: z.enum(["public", "gm-secret"]).default("public"),
    failDamage: z.number().int().min(0).max(500).optional(),
  }),
  z.object({
    mode: z.literal("skill"),
    targetId: z.string().min(1).max(80),
    skillId: z.string().min(1).max(40),
    dc: z.number().int().min(1).max(50).optional(),
    sourceLabel: z.string().trim().min(1).max(100),
    visibility: z.enum(["public", "gm-secret"]).default("public"),
  }),
  z.object({
    mode: z.literal("dice"),
    expr: z.string().trim().regex(/^\d{1,2}d\d{1,3}([+-]\d{1,3})?$/i),
    label: z.string().trim().min(1).max(100),
    visibility: z.enum(["public", "gm-secret"]).default("public"),
  }),
]);

const lightSourceSchema = z.object({
  id: z.string().trim().min(1).max(80),
  label: z.string().trim().min(1).max(80),
  kind: z.enum([
    "campfire",
    "bonfire",
    "torch",
    "lantern-hooded",
    "lantern-bullseye",
    "sunrod",
    "brazier",
    "spell-light",
    "spell-daylight",
    "custom",
  ]),
  anchor: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("cell"), position: positionSchema }),
    z.object({ kind: z.literal("actor"), actorId: z.string().min(1).max(80) }),
  ]),
  brightFeet: z.number().int().min(0).max(240),
  dimFeet: z.number().int().min(0).max(480),
  active: z.boolean(),
  polarity: z.enum(["light", "darkness"]).optional(),
  colorHex: z.number().int().min(0).max(0xffffff).optional(),
  cone: z
    .object({
      facingDeg: z.number().min(-360).max(360),
      halfAngleDeg: z.number().min(5).max(180),
    })
    .optional(),
});

export const gmSessionCommandSchema = z.discriminatedUnion("type", [
  SnaMesaStartSchema,SnaMesaCompletionSchema,SnaMesaFactsCommandSchema,SnaMesaSystemStepSchema,SnaMesaAbandonSchema,
  z.object({type:z.literal("enlarge_self_request"),actorId:z.string().min(1).max(180),operation:z.discriminatedUnion("kind",[
    z.object({kind:z.literal("cast"),preparedEntryId:z.literal("prep:cleric:1:dom:enlarge-person")}).strict(),
    z.object({kind:z.literal("cancel")}).strict(),
    z.object({kind:z.literal("dismiss"),effectId:z.string().min(1).max(300)}).strict(),
  ])}).strict(),
  z.object({type:z.literal("enlarge_self_decide"),requestId:z.string().min(1).max(180),approve:z.boolean()}).strict(),
  z.object({type:z.literal("purge_request"),actorId:z.string().min(1).max(180),preparedEntryId:z.string().min(1).max(180)}).strict(),
  z.object({type:z.literal("purge_decide"),requestId:z.string().min(1).max(180),approve:z.boolean()}).strict(),
  z.object({type:z.literal("gm_set_r4_scene_facts"),facts:R4GmFactsInputSchema}).strict(),
  z.object({type:z.literal("hide_from_undead_cast_self"),actorId:z.string().min(1).max(180),preparedEntryId:z.string().min(1).max(180)}).strict(),
  z.object({type:z.literal("r4_cast_prepared"),actorId:z.string().min(1).max(180),preparedEntryId:z.string().min(1).max(180),spellId:R4DivineWordIdSchema}).strict(),
  z.object({type:z.literal("r4_cancel_cast")}).strict(),
  z.object({type:z.literal("gm_disable_r4_pilot")}).strict(),
  z.object({
    type: z.literal("scene_cast_buff"),
    heroId: z.string().min(1).max(100),
    targetHeroId: z.string().min(1).max(100),
    preparedEntryId: z.string().min(1).max(250),
    metamagic: z.object({
      featId: z.enum(["extend-spell", "persistent-spell"]),
      paidWithDmm: z.literal(true),
    }).strict().optional(),
    magicVestmentTarget: z.enum(["armor","shield"]).optional(),
    energyType: z.enum(["acid", "cold", "electricity", "fire", "sonic"]).optional(),
    targetWeaponId: z.string().min(1).max(120).optional(),
    magicFangMode: z.enum(["single", "all"]).optional(),
    spellImmunityIds: z.array(z.string().min(1).max(120)).min(1).max(5).optional(),
  }).strict(),
  z.object({
    type: z.literal("scene_move_hero"),
    heroId: z.string().min(1).max(80),
    position: positionSchema,
  }),
  z.object({
    type: z.literal("scene_set_stance"),
    heroId: z.string().min(1).max(80),
    stance: z.enum(["watch", "awake", "sleeping"]),
  }),
  z
    .object({
      type: z.literal("scene_set_map"),
      mapRef: mapRefSchema.optional(),
      mapPresetId: z.string().trim().min(1).max(120).optional(),
    })
    .refine((val) => Boolean(val.mapRef || val.mapPresetId), {
      message: "Informe mapRef ou mapPresetId.",
    }),
  z.object({ type: z.literal("scene_alert_party") }),
  z.object({
    type: z.literal("soundboard_set_loops"),
    loops: z.array(z.string().min(1).max(60)).max(6),
    volume: z.number().min(0).max(1).optional(),
  }),
  z
    .object({
      type: z.literal("session_set_music"),
      musicMutedForAll: z.boolean().optional(),
      musicPreset: gmSessionMusicPresetSchema.optional(),
    })
    .strict()
    .refine(
      (val) => val.musicMutedForAll !== undefined || val.musicPreset !== undefined,
      { message: "Informe musicMutedForAll ou musicPreset." },
    ),
  z.object({
    type: z.literal("soundboard_fire_cue"),
    cueId: z.string().min(1).max(80).optional(),
    soundId: z.string().min(1).max(80).optional(),
    fireMode: z.enum(["perception", "atmosphere"]).default("perception"),
    audience: cueAudienceSchema.optional(),
    origin: positionSchema.optional(),
    dcOverride: z.number().int().min(1).max(40).optional(),
    opacityOverride: z.number().min(0.06).max(0.45).optional(),
  }),
  z.object({
    type: z.literal("scene_declare_perceived"),
    heroId: z.string().min(1).max(80).optional(),
    clickedPos: positionSchema.optional(),
  }),
  z.object({
    type: z.literal("scene_resolve_perception"),
    heroId: z.string().min(1).max(80),
    skillId: z.enum(["listen", "spot", "search"]),
    cueOccurrenceId: z.string().min(1).max(120).optional(),
    dcOverride: z.number().int().min(1).max(40).optional(),
  }),
  z.object({
    type: z.literal("start_encounter"),
    majorCloakPilot: z.boolean().optional(),
    alignWeaponPilot:z.boolean().optional(),
    revisionId: z.string().min(1).max(100),
    fromCurrentScene: z.boolean().optional(),
    seed: z.number().int().min(1).max(2147483647).optional(),
    confirmExcludedHeroIds: z.array(z.string().min(1).max(100)).max(20).optional(),
  }),
  z.object({
    type: z.literal("combat_action"),
    action: z.record(z.string(), z.unknown()),
  }),
  z.object({
    type: z.literal("ai_step_action"),
    actorId: z.string().min(1).max(80).optional(),
  }),
  z.object({
    type: z.literal("ai_play_unit_turn"),
    actorId: z.string().min(1).max(80).optional(),
  }),
  z.object({
    type: z.literal("set_unit_control"),
    combatantId: z.string().min(1).max(80),
    control: z.enum(["manual", "auto"]),
  }),
  z.object({
    type: z.literal("gm_intervene"),
    intervention: gmInterventionSchema,
  }),
  z.object({
    type: z.literal("roll_check"),
    check: adHocCheckSchema,
  }),
  z.object({
    type: z.literal("pause_session"),
    reason: z.string().trim().max(200).optional(),
  }),
  z.object({ type: z.literal("resume_session") }),
  z.object({
    type: z.literal("finish_encounter"),
    outcome: z.enum(["party_won", "party_lost", "retreat", "surrender", "custom"]),
    note: z.string().trim().max(400).optional(),
    returnToScene: z.boolean().default(true),
  }),
  z.object({
    type: z.literal("rest_party"),
    fullHeal: z.boolean().default(true),
    clearConditions: z.boolean().default(false),
  }),
  z.object({
    type: z.literal("vision_configure"),
    enabled: z.boolean().optional(),
    mode: z.enum(["off", "party", "individual"]).optional(),
    ambientLight: z.enum(["bright", "dim", "darkness"]).optional(),
    enforceConcealment: z.boolean().optional(),
  }),
  z.object({
    type: z.literal("vision_upsert_light"),
    source: lightSourceSchema,
  }),
  z.object({
    type: z.literal("vision_remove_light"),
    sourceId: z.string().trim().min(1).max(80),
  }),
  z.object({
    type: z.literal("vision_gm_brush"),
    action: z.enum(["reveal", "hide", "clear-override", "reset-explored"]),
    cells: z.array(positionSchema).max(200).optional(),
  }),
  z.object({
    type: z.literal("vision_set_stealth"),
    combatantId: z.string().trim().min(1).max(80),
    stealthed: z.boolean(),
    hideTotal: z.number().int().min(0).max(60).optional(),
  }),
  z.object({
    type: z.literal("vision_set_spotted"),
    combatantId: z.string().trim().min(1).max(80),
    observerId: z.string().trim().min(1).max(80),
    spotted: z.boolean(),
  }).strict(),
  z.object({
    type: z.literal("hero_toggle_light"),
    heroId: z.string().min(1).max(80),
    itemId: z.enum(["torch", "lantern-hooded", "lantern-bullseye", "sunrod"]),
    active: z.boolean(),
  }),
  z.object({
    type: z.literal("scene_load_planned"),
    sceneId: z.uuid(),
  }),
  z.object({
    type: z.literal("gm_spawn_unit"),
    label: z.string().trim().min(1).max(80),
    source: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("srd"), templateId: z.string().min(1).max(100) }),
      z.object({ kind: z.literal("creature"), creatureId: z.string().min(1).max(100) }),
    ]),
    team: z.enum(["monsters", "party"]).default("monsters"),
    position: positionSchema,
    control: z.enum(["manual", "auto"]).optional(),
    hidden: z.boolean().optional(),
    quantity: z.number().int().min(1).max(6).optional(),
    notes: z.string().max(500).optional(),
  }),
  z.object({
    type: z.literal("gm_scene_npc_action"),
    npcTokenId: z.string().trim().min(1).max(100),
    action: z.enum(["toggle_hidden", "move", "remove"]),
    position: positionSchema.optional(),
  }),
  z.object({
    type: z.literal("gm_toggle_door"),
    cell: z.string().regex(/^\d+,\d+$/),
    state: z.enum(["open", "closed", "locked"]).optional(),
  }),
  z.object({
    type: z.literal("gm_scene_trap_action"),
    trapId: z.string().trim().min(1).max(100),
    action: z.enum(["reveal", "trigger", "reset"]),
    targetHeroId: z.string().trim().min(1).max(100).optional(),
  }),
  z.object({
    type: z.literal("gm_scene_clue_reveal"),
    clueId: z.string().trim().min(1).max(100),
    revealed: z.boolean(),
  }),
  z.object({
    type: z.literal("gm_grant_loot"),
    heroId: z.string().min(1).max(80),
    goldDeltaCp: z.number().int().min(-100_000_000).max(100_000_000).optional(),
    itemId: z.string().trim().min(1).max(120).optional(),
    quantity: z.number().int().min(1).max(50).default(1),
    identified: z.boolean().default(true),
    note: z.string().trim().max(240).optional(),
  }),
  z.object({
    type: z.literal("gm_identify_item"),
    heroId: z.string().min(1).max(80),
    instanceId: z.string().min(1).max(120),
    note: z.string().trim().max(240).optional(),
  }),
  z.object({
    type: z.literal("gm_log_manual_effect"),
    compendiumId: z.string().trim().min(1).max(120).optional(),
    title: z.string().trim().min(2).max(100),
    summary: z.string().trim().min(2).max(500),
    rollExpr: z.string().trim().regex(/^\d{1,2}d\d{1,3}([+-]\d{1,3})?$/i).optional(),
    visibility: z.enum(["public", "gm-secret"]).default("public"),
  }),
  z.object({
    type: z.literal("artifact_activate_power"),
    instanceId: z.uuid(),
    powerId: z.string().trim().min(1).max(80),
    sacrificedEntryId: z.string().trim().min(1).max(180).optional(),
    targetSpellId: z.string().trim().min(1).max(120).optional(),
    targetId: z.string().trim().min(1).max(100).optional(),
    defensive: z.boolean().optional(),
    note: z.string().trim().max(300).optional(),
    expectedRevision: z.number().int().min(1).optional(),
  }),
  z.object({
    type: z.literal("artifact_reveal"),
    instanceId: z.uuid(),
    revelationId: z.uuid(),
    audienceUserIds: z.array(z.string().min(1)).min(1).max(16),
    expectedRevision: z.number().int().min(1).optional(),
  }),
  z.object({
    type: z.literal("gm_request_check"),
    mode: z.enum(["save", "skill"]),
    saveType: z.enum(["fort", "ref", "will"]).optional(),
    skillId: z.string().trim().min(1).max(40).optional(),
    trapSearch: z.literal(true).optional(),
    dc: z.number().int().min(1).max(50),
    showDcToPlayers: z.boolean().default(false),
    failDamage: z.number().int().min(0).max(500).optional(),
    label: z.string().trim().min(1).max(120),
    targetHeroIds: z.union([z.literal("all"), z.array(z.string().min(1).max(80)).min(1).max(16)]),
  }),
  z.object({
    type: z.literal("player_fulfill_check"),
    requestId: z.string().trim().min(1).max(80),
    heroId: z.string().trim().min(1).max(80).optional(),
  }),
  z.object({
    type: z.literal("gm_cancel_check_request"),
    requestId: z.string().trim().min(1).max(80),
  }),
  z.object({
    type: z.literal("gm_roll_control"),
    action: z.enum(["pause", "resume", "extend", "set-mode"]),
    extraMs: z.number().int().min(1_000).max(120_000).optional(),
    mode: z.enum(["timed-10s", "narrative-no-deadline"]).optional(),
  }).strict(),
  z.object({
    type: z.literal("session_send_message"),
    style: z.enum(["narration", "npc", "ic", "whisper", "chat"]),
    text: z.string().trim().min(1).max(2000),
    visibility: z.enum(["public", "gm-secret"]).optional(),
    speakerName: z.string().trim().max(100).optional(),
    speakerPortraitUrl: z.string().trim().max(300).optional(),
    audienceUserIds: z.array(z.string().min(1)).max(16).optional(),
  }),
  z.object({
    type: z.literal("gm_present_handout"),
    title: z.string().trim().min(1).max(140),
    subtitle: z.string().trim().max(160).optional(),
    caption: z.string().trim().max(2000).optional(),
    assetId: z.string().trim().min(1).max(100).optional(),
    npcId: z.string().trim().min(1).max(100).optional(),
    audienceUserIds: z.array(z.string().min(1)).max(16).optional(),
  }),
  z.object({ type: z.literal("gm_dismiss_handout") }),
  z.object({
    type: z.literal("gm_bind_vestige"),
    heroId: z.string().min(1).max(80),
    vestigeId: z.string().trim().min(1).max(60),
    suppressSign: z.boolean().optional(),
    seed: z.number().int().min(1).max(2147483647).optional(),
  }),
  z.object({
    type: z.literal("anyspell_prepare"),
    heroId: z.string().min(1).max(80),
    domainSlotCircle: z.union([z.literal(3), z.literal(6)]),
    spellId: z.string().trim().min(1).max(120),
    entryId: z.string().trim().min(1).max(180).optional(),
    progressionId: z.string().trim().min(1).max(60).optional(),
    arcaneListId: z.string().trim().min(1).max(40).optional(),
    sourceKind: z.enum(["scroll", "spellbook", "gm-granted"]),
    sourceInstanceId: z.string().trim().min(1).max(120).optional(),
    gmAuditNote: z.string().trim().max(240).optional(),
  }),
  z.object({
    type: z.literal("anyspell_cast_manual"),
    heroId: z.string().min(1).max(80),
    entryId: z.string().trim().min(1).max(180),
    note: z.string().trim().max(300).optional(),
    seed: z.number().int().min(1).max(2147483647).optional(),
  }),
  z.object({ type: z.literal("close_session") }),
]).superRefine((cmd,ctx)=>{if(isSnaMesaPilotCommand(cmd.type)&&!isSnaMesaTestPilotEnabled())ctx.addIssue({code:"custom",message:"Piloto de invocação indisponível."});});

export const sessionCommandEnvelopeSchema = z.object({
  expectedRevision: z.number().int().min(1),
  idempotencyKey: z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/),
  command: gmSessionCommandSchema,
});
