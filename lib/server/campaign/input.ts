import { z } from "zod";
import type { CampaignRequest } from "./store";

const token = z.string().regex(/^[a-zA-Z0-9_:-]{1,128}$/);
const revisionToken = z.string().regex(/^[a-zA-Z0-9_.:-]{1,128}$/);
const alias = z
  .string()
  .trim()
  .min(2)
  .max(30)
  .regex(/^[\p{L}\p{N} .'-]+$/u);
const key = z.uuid();
const sessionId = z.uuid().nullable();
const coord = z.int().min(0).max(255);
const elevation = z.int().min(0).max(2000);
const pos = z.strictObject({ x: coord, y: coord });
const pos3d = z.strictObject({ x: coord, y: coord, elevationFeet: elevation });
const slot = z.enum([
  "weapon",
  "weapon2",
  "armor",
  "shield",
  "head",
  "neck",
  "shoulders",
  "arms",
  "hands",
  "ring1",
  "ring2",
  "feet",
]);
const sequenceStep = z.strictObject({
  slotId: token,
  attackId: token,
  targetId: token,
  grabIntent: z.enum(["normal", "member", "off"]).optional(),
});
const action = z.strictObject({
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
    "convert-cleric-cure",
    "rage",
    "smite",
    "lay-on-hands",
    "divine-wholeness",
    "turn-undead",
    "greater-turn-undead",
    "stabilize",
    "wake-ally",
    "stand-up",
    "face",
    "swap-weapon",
    "use-item",
    "grapple-start",
    "grapple-escape",
    "grapple-damage",
    "grapple-pin",
    "grapple-hog-tie",
    "grapple-release",
    "end-turn",
    "aoo",
    "decline-aoo",
    "power-attack",
    "combat-expertise",
    "transform",
    "revert-form",
    "morphic-weapon",
    "morphic-heal",
    "command-companion",
    "resolve-roll",
    "resolve-rolls-batch",
    "dominate-command",
  ]),
  actorId: token,
  actionId: token.optional(),
  path: z.array(pos).max(80).optional(),
  targetId: token.optional(),
  attackId: token.optional(),
  spellId: token.optional(),
  preparedEntryId: token.optional(),
  itemId: token.optional(),
  drop: z.boolean().optional(),
  destination: pos.optional(),
  facing: z.number().min(-360).max(360).optional(),
  amount: z.int().min(0).max(40).optional(),
  style: z.enum(["rapid-shot", "manyshot", "whirlwind"]).optional(),
  defensive: z.boolean().optional(),
  holdId: token.optional(),
  escapeMethod: z.enum(["grapple", "escape-artist", "strength"]).optional(),
  grabIntent: z.enum(["normal", "member", "off"]).optional(),
  damageMode: z.enum(["lethal", "nonlethal"]).optional(),
  restraintKind: z.enum(["rope", "silk-rope", "chain", "manacles", "manacles-masterwork"]).optional(),
  useRope: z.boolean().optional(),
  sequence: z.array(sequenceStep).max(16).optional(),
  sequenceCursor: z.int().min(0).max(16).optional(),
  edgeId: revisionToken.optional(),
  accelerated: z.boolean().optional(),
  expectedRevision: revisionToken.optional(),
  formId: token.optional(),
  transformationSource: z.enum(["wild-shape", "polymorph"]).optional(),
  transformationAnchor: pos.optional(),
  morphicWeaponKind: z.enum(["bite", "claw", "gore", "slam", "tail", "sting"]).optional(),
  trickId: token.optional(),
  shareWithCompanion: z.boolean().optional(),
  magicVestmentTarget: z.enum(["armor", "shield"]).optional(),
  energyType: z.enum(["acid", "cold", "electricity", "fire", "sonic"]).optional(),
  targetWeaponId: token.optional(),
  magicFangMode: z.enum(["single", "all"]).optional(),
  spellImmunityIds: z.array(token).min(1).max(5).optional(),
  targetIds: z.array(token).min(1).max(24).optional(),
  restorationAbility: z.enum(["str", "dex", "con", "int", "wis", "cha"]).optional(),
  restorationMode: z.enum(["cure-damage", "dispel-penalty"]).optional(),
  cleanseChoice: z.enum(["blinded", "deafened"]).optional(),
  blindnessDeafnessChoice: z.enum(["blinded", "deafened"]).optional(),
  dominateDirective: z.enum(["stand-still", "fight-for-caster", "retreat"]).optional(),
  dispelMode: z.enum(["targeted", "area"]).optional(),
  dispelEffectId: revisionToken.optional(),
  continueCast: z.boolean().optional(),
  destinationElevationFeet: elevation.optional(),
  flightPath: z.array(pos3d).max(80).optional(),
  flightHeadingDeg: z.int().min(0).max(315).optional(),
  flightIntent: z.enum(["takeoff", "fly", "land", "hover"]).optional(),
  rollRequestId: revisionToken.optional(),
  rollRequestIds: z.array(revisionToken).min(1).max(16).optional(),
  expectedRollVersion: z.int().min(1).max(10000).optional(),
});
export const createInput = z
  .strictObject({
    key,
    alias,
    title: alias,
    classId: token.optional(),
    characterId: token.optional(),
    settings: z.strictObject({
      version: z.literal(1),
      difficulty: z.enum(["explorer", "adventurer", "heroic", "nightmare"]),
      startingLevel: z.int().min(1).max(20),
    }),
  })
  .refine((data) => Boolean(data.characterId) !== Boolean(data.classId), {
    message: "Escolha um personagem salvo ou uma classe.",
  });
const command = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.enum([
      "open",
      "join",
      "close",
      "advance",
      "start",
      "retry",
      "skip",
      "pass",
      "explore-start",
      "explore-search",
      "camp-watch",
      "camp-ignore-cue",
      "camp-evade",
    ]),
  }),
  z.strictObject({
    type: z.literal("camp-move"),
    destination: pos,
  }),
  z.strictObject({
    type: z.literal("camp-stance"),
    stance: z.enum(["awake", "seated", "sleeping", "watch"]),
  }),
  z.strictObject({
    type: z.literal("camp-light"),
    itemId: z.enum(["torch", "lantern-hooded", "lantern-bullseye", "sunrod"]),
    active: z.boolean(),
  }),
  z.strictObject({
    type: z.literal("camp-perceive"),
    skillId: z.enum(["listen", "spot"]),
    stimulusChoiceId: token.optional(),
    accessibleBypass: z.boolean().optional(),
  }),
  z.strictObject({
    type: z.literal("explore-move"),
    destination: pos,
  }),
  z.strictObject({
    type: z.literal("explore-sense"),
    sense: z.enum(["listen", "spot"]),
    choiceId: token.optional(),
  }),
  z.strictObject({
    type: z.literal("explore-interact"),
    targetId: token,
  }),
  z.strictObject({
    type: z.literal("explore-check"),
    targetId: token,
    actionId: token,
  }),
  z.strictObject({
    type: z.literal("explore-resolve-roll"),
    rollRequestId: z.string().regex(/^[a-zA-Z0-9_:-]{1,200}$/),
    expectedRollVersion: z.int().min(1).max(1000).optional(),
  }),
  z.strictObject({
    type: z.literal("explore-apply-outcome"),
    targetId: token,
  }),
  z.strictObject({
    type: z.enum(["invite", "revoke"]),
    userId: token,
    requestId: z.uuid(),
  }),
  z.strictObject({
    type: z.literal("accept"),
    inviteId: z.uuid(),
    classId: token.optional(),
    characterId: token.optional(),
  }),
  z.strictObject({
    type: z.literal("delegate"),
    userId: token,
    cohost: z.boolean(),
  }),
  z.strictObject({
    type: z.literal("roster"),
    userIds: z.array(token).min(1).max(6),
  }),
  z.strictObject({ type: z.literal("chapter"), chapterId: token }),
  z.strictObject({ type: z.literal("choice"), optionId: token }),
  z.strictObject({ type: z.literal("act"), action }),
  z.strictObject({
    type: z.literal("equipment"),
    equipment: z.union([
      z.strictObject({
        action: z.literal("equip"),
        itemId: token,
        slot: slot.optional(),
      }),
      z.strictObject({ action: z.literal("unequip"), slot }),
    ]),
  }),
  z.strictObject({
    type: z.literal("token"),
    tokenId: token,
  }),
  z.strictObject({
    type: z.literal("light"),
    itemId: z.enum(["torch", "lantern-hooded", "lantern-bullseye", "sunrod"]),
    active: z.boolean(),
  }),
])
  .refine(
    (cmd) =>
      cmd.type !== "accept" || Boolean(cmd.characterId) !== Boolean(cmd.classId),
    { message: "Escolha um personagem salvo ou uma classe." },
  ) satisfies z.ZodType<CampaignRequest["command"]>;
export const onlineInput = z.union([
  z.strictObject({ type: z.literal("request"), alias }),
  z.strictObject({ type: z.literal("presence"), sessionId }),
  z.strictObject({
    key,
    expectedRevision: z.int().positive(),
    sessionId,
    command,
  }),
]);
