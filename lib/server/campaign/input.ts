import { z } from "zod";
import { ANIMAL_COMPANION_TRICKS, type AnimalCompanionTrickId } from "@/lib/rules/companions";
import type { CampaignRequest } from "./store";

const companionTrickId = z.enum(
  ANIMAL_COMPANION_TRICKS.map((t) => t.id) as [AnimalCompanionTrickId, ...AnimalCompanionTrickId[]],
);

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
const dmm = z.strictObject({
  featId: z.enum(["persistent-spell", "extend-spell"]),
  paidWithDmm: z.literal(true),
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
    "convert-cleric-inflict",
    "rage",
    "smite",
    "lay-on-hands",
    "divine-wholeness",
    "turn-undead",
    "greater-turn-undead",
    "stabilize",
    "wake-ally",
    "extinguish-brimstone",
    "eldritch-blast",
    "eldritch-glaive",
    "warlock-invocation",
    "fiendish-resilience",
    "stand-up",
    "face",
    "swap-weapon",
    "weapon-defending-allocation",
    "weapon-element-command",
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
  metamagic: dmm.optional(),
  itemId: token.optional(),
  abilityId: token.optional(),
  armed: z.boolean().optional(),
  // Only choose a known executable essence/shape. The combat engine matches
  // this intent against its canonical legal actions; no client damage/DC/CON.
  essenceId: z.enum(["brimstone-blast", "hellrime-blast", "frightful-blast", "vitriolic-blast"]).optional(),
  shapeId: z.literal("eldritch-spear").optional(),
  hellfire: z.boolean().optional(),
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
  transformationSource: z.enum(["wild-shape", "polymorph", "draconic-polymorph"]).optional(),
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
}).refine((a) => {
  const blast = a.type === "eldritch-blast" || a.type === "eldritch-glaive";
  return ((a.essenceId === undefined && a.hellfire === undefined) || blast) &&
    (a.shapeId === undefined || a.type === "eldritch-blast");
}, { message: "Essência e forma só pertencem à Rajada/Glaive correspondente." });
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
const outOfCombatAction = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("cast"),
    actorId: token,
    spellId: token,
    targetId: token,
    preparedEntryId: token.optional(),
    metamagic: dmm.optional(),
    targetIds: z.array(token).min(1).max(24).optional(),
    magicVestmentTarget: z.enum(["armor", "shield"]).optional(),
    energyType: z.enum(["acid", "cold", "electricity", "fire", "sonic"]).optional(),
    targetWeaponId: token.optional(),
    magicFangMode: z.enum(["single", "all"]).optional(),
    spellImmunityIds: z.array(token).min(1).max(5).optional(),
    restorationAbility: z.enum(["str", "dex", "con", "int", "wis", "cha"]).optional(),
    restorationMode: z.enum(["cure-damage", "dispel-penalty"]).optional(),
    cleanseChoice: z.enum(["blinded", "deafened"]).optional(),
  }),
  z.strictObject({
    kind: z.literal("convert-cleric-cure"),
    actorId: token,
    spellId: token,
    preparedEntryId: token,
    targetId: token,
    targetIds: z.array(token).min(1).max(24).optional(),
  }),
  z.strictObject({
    kind: z.literal("use-item"),
    actorId: token,
    itemId: token,
    consumableInstanceId: token.optional(),
    targetId: token,
  }),
  z.strictObject({
    kind: z.literal("lay-on-hands"),
    actorId: token,
    targetId: token,
    amount: z.int().min(1).max(200).optional(),
  }),
  z.strictObject({
    kind: z.literal("divine-wholeness"),
    actorId: token,
    amount: z.int().min(1).max(200).optional(),
  }),
  z.strictObject({
    kind: z.literal("stabilize"),
    actorId: token,
    targetId: token,
  }),
  z.strictObject({
    kind: z.literal("transform"),
    actorId: token,
    formId: token,
    transformationSource: z.literal("wild-shape"),
  }),
  z.strictObject({
    kind: z.literal("revert-form"),
    actorId: token,
  }),
  z.strictObject({
    kind: z.literal("morphic-heal"),
    actorId: token,
  }),
  z.strictObject({
    kind: z.literal("prepare-anyspell"),
    actorId: token,
    domainSlotCircle: z.union([z.literal(3), z.literal(6)]),
    arcaneSpellId: token,
    sourceKind: z.enum(["scroll", "spellbook"]),
    sourceInstanceId: token.optional(),
    arcaneListId: z.enum(["wizard", "sorcerer", "bard", "assassin"]).optional(),
  }),
]);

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
      "dcamp-open",
      "dcamp-confirm",
      "dcamp-retry",
      "dcamp-accept-defeat",
      "dcamp-resume-rest",
      "dcamp-close",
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
    type: z.literal("utility-detect-magic-start"),
    preparedEntryId: revisionToken.optional(),
    coneFacingDeg: z.number().finite().min(-360).max(360),
  }),
  z.strictObject({
    type: z.literal("utility-detect-magic-advance"),
    expectedStateVersion: z.int().min(1).max(100_000),
    coneFacingDeg: z.number().finite().min(-360).max(360),
  }),
  z.strictObject({
    type: z.literal("utility-detect-magic-cancel"),
    expectedStateVersion: z.int().min(1).max(100_000),
  }),
  z.strictObject({
    type: z.literal("utility-read-magic-start"),
    preparedEntryId: revisionToken.optional(),
  }),
  z.strictObject({
    type: z.literal("utility-read-magic-evaluate"),
    inscriptionId: revisionToken.optional(),
    explicitInteractionConfirmed: z.boolean().optional(),
  }),
  z.strictObject({
    type: z.literal("utility-purify-food"),
    preparedEntryId: revisionToken.optional(),
    targetId: revisionToken.optional(),
    allowPartialVolume: z.boolean().optional(),
  }),
  z.strictObject({
    type: z.literal("utility-detect-poison"),
    preparedEntryId: revisionToken,
    targetId: revisionToken,
  }),
  z.strictObject({
    type: z.literal("utility-resolve-roll"),
    rollRequestId: z.string().regex(/^[a-zA-Z0-9_.:-]{1,220}$/),
    expectedRollVersion: z.int().min(1).max(10_000).optional(),
  }),
  z.strictObject({
    type: z.literal("prepare-action"),
    action: outOfCombatAction,
  }),
  z.strictObject({
    type: z.literal("companion-return-validate-legacy"),
    companionId: token,
    deathAtElapsedSeconds: z.int().min(0).max(1_000_000_000),
    deathCause: z.enum(["hp-damage", "death-effect", "disintegrate", "turned-undead", "old-age"]),
    bodyState: z.enum(["whole", "partial", "destroyed", "left-behind"]),
    explicitUserConfirmed: z.literal(true),
    notePt: z.string().trim().max(240).optional(),
  }),
  z.strictObject({
    type: z.literal("companion-return-coop-consent"),
    companionId: token,
    spellId: z.enum(["raise-dead", "resurrection", "true-resurrection"]),
  }),
  z.strictObject({
    type: z.literal("companion-return-coop-ready"),
    companionId: token,
    actionKind: z.enum(["druid-ritual-24h", "temple-travel"]),
  }),
  z.strictObject({
    type: z.literal("companion-return-cleric-resurrect"),
    companionId: token,
    casterHeroId: token,
    spellId: z.enum(["raise-dead", "resurrection", "true-resurrection"]),
    selectedSource: z
      .discriminatedUnion("kind", [
        z.strictObject({ kind: z.literal("prepared"), preparedEntryId: revisionToken }),
        z.strictObject({ kind: z.literal("scroll"), instanceId: revisionToken, ownerHeroId: token }),
      ])
      .optional(),
  }),
  z.strictObject({
    type: z.literal("companion-return-temple-service"),
    companionId: token,
    serviceKind: z.enum(["raise-dead", "gentle-repose"]),
    paymentMode: z.enum(["gold-only", "own-diamonds-plus-fee"]),
  }),
  z.strictObject({
    type: z.literal("companion-return-buy-diamond"),
    buyerHeroId: token,
    diamondItemId: z.enum(["diamond-500gp", "diamond-1000gp", "diamond-5000gp", "diamond-10000gp"]),
    quantity: z.int().min(1).max(20),
  }),
  z.strictObject({
    type: z.literal("companion-return-druid-ritual"),
    companionId: token,
    ownerHeroId: token,
    newSpeciesId: token,
    newName: z.string().trim().min(2).max(60),
    knownTricks: z.array(companionTrickId).max(12),
    bonusTricks: z.array(companionTrickId).max(10),
    confirmedSeparateNewAnimal: z.literal(true),
    confirmedDuplicateNameIsNewAnimal: z.boolean().optional(),
  }),
  z.strictObject({
    type: z.literal("sync-grimoire"),
    expectedSourceRevision: z.int().min(0).max(1_000_000),
  }),
  z.strictObject({
    type: z.literal("dcamp-plan"),
    patch: z.strictObject({
      mode: z.enum(["night-8h", "bed-rest-24h"]).optional(),
      campfireLit: z.boolean().optional(),
      watchHeroIds: z.array(token).max(6).optional(),
      longTermCareHealerId: token.nullable().optional(),
      includeSpellPreparation: z.boolean().optional(),
      retreatedToSafety: z.boolean().optional(),
    }),
  }),
  z.strictObject({
    type: z.literal("dcamp-ready"),
    ready: z.boolean(),
  }),
  z.strictObject({
    type: z.literal("dcamp-watch-check"),
    skillId: z.enum(["listen", "spot"]),
  }),
  z.strictObject({
    type: z.literal("dcamp-choice"),
    choiceId: token,
  }),
  z.strictObject({
    type: z.literal("dcamp-resolve-roll"),
    rollRequestId: revisionToken,
    expectedRollVersion: z.int().min(1).max(10000).optional(),
  }),
  z.strictObject({
    type: z.literal("dcamp-act"),
    action,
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
      z.strictObject({
        action: z.literal("attach-clasp"),
        claspInstanceId: token.optional(),
        targetInstanceId: token.optional(),
        targetSlot: slot.optional(),
      }).refine((cmd) => Boolean(cmd.targetInstanceId || cmd.targetSlot), "Indique o item equipado."),
      z.strictObject({
        action: z.literal("detach-clasp"),
        claspInstanceId: token.optional(),
        targetInstanceId: token.optional(),
        targetSlot: slot.optional(),
      }).refine((cmd) => Boolean(cmd.claspInstanceId || cmd.targetInstanceId || cmd.targetSlot), "Indique o Fecho ou item equipado."),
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
