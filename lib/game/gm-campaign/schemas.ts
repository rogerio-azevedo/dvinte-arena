import { z } from "zod";

export const positionSchema = z.object({
  x: z.number().int().min(0).max(40),
  y: z.number().int().min(0).max(40),
});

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
  shopPolicy: gmShopPolicySchema.optional(),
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
  control: z.enum(["manual", "auto"]).default("auto"),
  hidden: z.boolean().optional(),
  wave: z.number().int().min(1).max(5).optional(),
  privateNotes: z.string().max(1000).optional(),
});

export const encounterDraftSchema = z.object({
  schemaVersion: z.literal(1).default(1),
  title: z.string().trim().min(2).max(80),
  objective: z.string().trim().max(300).default(""),
  publicDescription: z.string().trim().max(1000).default(""),
  privateNotes: z.string().max(4000).optional(),
  mapPresetId: z.string().min(1).max(80),
  aiDifficulty: z
    .enum(["explorer", "adventurer", "heroic", "nightmare"])
    .default("adventurer"),
  units: z.array(encounterUnitSchema).min(1).max(24),
  partySpawns: z.array(positionSchema).max(8).optional(),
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
  "dying",
  "stable",
  "dead",
  "disabled",
  "unconscious",
  "sleeping",
  "dazed",
  "paralyzed",
  "petrified",
  "engulfed",
  "shaken",
  "frightened",
  "panicked",
  "fatigued",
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
]);

const adHocCheckSchema = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("save"),
    targetId: z.string().min(1).max(80),
    saveType: z.enum(["fort", "ref", "will"]),
    dc: z.number().int().min(1).max(50),
    sourceLabel: z.string().trim().min(1).max(100),
    visibility: z.enum(["public", "gm-secret"]).default("public"),
    failDamage: z.number().int().min(0).max(500).optional(),
  }),
  z.object({
    mode: z.literal("skill"),
    targetId: z.string().min(1).max(80),
    skillId: z.string().min(1).max(40),
    dc: z.number().int().min(1).max(50),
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

export const gmSessionCommandSchema = z.discriminatedUnion("type", [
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
  z.object({
    type: z.literal("scene_set_map"),
    mapPresetId: z.string().min(1).max(80),
  }),
  z.object({ type: z.literal("scene_alert_party") }),
  z.object({
    type: z.literal("soundboard_set_loops"),
    loops: z.array(z.string().min(1).max(60)).max(6),
    volume: z.number().min(0).max(1).optional(),
  }),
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
    revisionId: z.string().min(1).max(100),
    fromCurrentScene: z.boolean().optional(),
    seed: z.number().int().min(1).max(2147483647).optional(),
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
    clearConditions: z.boolean().default(true),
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
  z.object({ type: z.literal("close_session") }),
]);

export const sessionCommandEnvelopeSchema = z.object({
  expectedRevision: z.number().int().min(1),
  idempotencyKey: z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/),
  command: gmSessionCommandSchema,
});
