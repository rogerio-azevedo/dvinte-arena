import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { hasCondition, isHelpless, tickActiveEffects } from "../../conditions";
import { SPELLS } from "../catalog";
import { SPELL_EFFECTS } from "../effects";
import { ALL_RUNTIME_SPELL_IDS } from "../runtime-contract";
import type { CombatState, Combatant } from "../../types";
import {
  P7_BLOCKED_SPECIAL_IDS,
  P7_CATALOG_SPELL_DEFS,
  P7_CONTROL_INTEGRATION_STATUS,
  P7_CONTROL_SPECS,
  P7_CONTROL_SPELL_IDS,
  P7_GENERIC_UNPERCEIVED_TARGET_ERROR,
  P7_SERIAL_INTEGRATION_MANIFEST,
  applyP7ControlResolutionToCombatState,
  awakenDeepSlumberTarget,
  buildHoldAnimalRepeatedSaveSpec,
  cancelChillTouchOnOtherSpell,
  computeAbilityScoreAfterPenaltyFloor1,
  consumeChillTouchCharge,
  evaluateBestowCurseTurnAction,
  evaluateFearEscalation,
  evaluateHaltUndeadBreakTrigger,
  evaluateP7RecoveryAction,
  getP7BlockedSpecialReason,
  planP7ControlCast,
  preflightP7ControlCast,
  projectP7PlanForViewer,
  projectP7ResolutionForViewer,
  resolveBlockedP7ControlSpell,
  resolveP7ControlCast,
  type P7CastPlan,
} from "./index";

const P6_INTEGRATED_SPELL_IDS = new Set([
  // P6-DANO (11)
  "polar-ray",
  "searing-light",
  "shout",
  "shout-greater",
  "sunburst",
  "delayed-blast-fireball",
  "horrid-wilting",
  "harm",
  "inflict-minor-wounds",
  "freezing-sphere",
  "blight",
  // P6-BUFFS (10)
  "bears-endurance-mass",
  "bulls-strength-mass",
  "cats-grace-mass",
  "eagles-splendor-mass",
  "foxs-cunning-mass",
  "owls-wisdom-mass",
  "good-hope",
  "crushing-despair",
  "heroism-greater",
  "virtue",
  // P6-DEFESA (10)
  "protection-from-arrows",
  "entropic-shield",
  "protection-from-chaos",
  "protection-from-good",
  "protection-from-law",
  "magic-circle-against-chaos",
  "magic-circle-against-good",
  "magic-circle-against-law",
  "spell-immunity-greater",
  "mind-blank",
]);

function makeCombatant(overrides: Partial<Combatant> = {}): Combatant {
  return {
    id: overrides.id ?? "unit-1",
    name: overrides.name ?? "Unidade",
    team: overrides.team ?? "party",
    kind: overrides.kind ?? "monster",
    size: overrides.size ?? "medium",
    reachFeet: overrides.reachFeet ?? 5,
    abilities: overrides.abilities ?? { str: 12, dex: 12, con: 12, int: 16, wis: 14, cha: 12 },
    hp: overrides.hp ?? 40,
    maxHp: overrides.maxHp ?? 40,
    hitDiceCount: overrides.hitDiceCount ?? 5,
    armorBonus: 0,
    shieldBonus: 0,
    naturalArmor: 0,
    deflection: 0,
    dodge: 0,
    maxDex: null,
    bab: overrides.bab ?? 5,
    initiativeBonus: 1,
    saves: overrides.saves ?? { fort: 3, ref: 2, will: 3 },
    speed: 30,
    attacks: [],
    position: overrides.position ?? { x: 2, y: 2 },
    conditions: overrides.conditions ? [...overrides.conditions] : [],
    feats: overrides.feats ? [...overrides.feats] : [],
    sneakAttackDice: 0,
    spells: [],
    spellSlots: overrides.spellSlots ?? [
      { level: 1, remaining: 4, max: 4 },
      { level: 2, remaining: 4, max: 4 },
      { level: 3, remaining: 4, max: 4 },
      { level: 4, remaining: 3, max: 3 },
      { level: 5, remaining: 3, max: 3 },
      { level: 6, remaining: 2, max: 2 },
      { level: 7, remaining: 2, max: 2 },
    ],
    casterLevel: overrides.casterLevel ?? 9,
    spellcasting: overrides.spellcasting ?? "prepared",
    spellAbility: overrides.spellAbility ?? "int",
    creatureType: overrides.creatureType ?? "Humanoid (human)",
    level: overrides.level ?? 9,
    rageRemaining: 0,
    rageRounds: 0,
    rageHpBonus: 0,
    smiteRemaining: 0,
    smiteArmed: false,
    layOnHands: 0,
    uncannyDodge: false,
    intelligence: overrides.intelligence ?? (overrides.abilities?.int ?? 16),
    cr: 5,
    damageReduction: 0,
    undead: overrides.undead ?? false,
    construct: overrides.construct ?? false,
    aooRemaining: 1,
    usedStandard: false,
    usedMove: false,
    usedFullRound: false,
    fiveFootStepUsed: false,
    movedThisTurn: false,
    movedFeet: 0,
    flatFooted: false,
    activeEffects: overrides.activeEffects ? [...overrides.activeEffects] : [],
    ...overrides,
  };
}

function makeState(combatants: Combatant[], walls: string[] = []): CombatState {
  return {
    seed: 1,
    rngState: 1,
    round: 1,
    turnIndex: 0,
    initiative: combatants.map((c, idx) => ({ id: c.id, total: 20 - idx, dex: c.abilities.dex })),
    combatants,
    map: { width: 20, height: 20, walls },
    log: [],
    status: "active",
    actionLog: [],
    rulesVersion: "checks-v3",
    sleepAllocationVersion: "srd-hd-wake-v2",
  };
}

function assertPlan(res: ReturnType<typeof planP7ControlCast>): P7CastPlan {
  expect(res.ok).toBe(true);
  if (!res.ok) throw new Error(`Expected plan ok, got ${res.code}: ${res.reasonPt}`);
  return res;
}

describe("P7-CONTROLE/DEBUFFS — Auditoria SRD local, zero duplicação e governança", () => {
  it("valida paridade de todos os 12 IDs + 3 bloqueadas contra spells.json local e zero colisão com main/P6", () => {
    expect(P7_CONTROL_SPELL_IDS).toHaveLength(12);
    expect(P7_BLOCKED_SPECIAL_IDS).toHaveLength(3);

    const existingCatalogIds = new Set(SPELLS.map((s) => s.id));
    const existingRuntimeIds = new Set<string>(ALL_RUNTIME_SPELL_IDS);
    const existingEffectIds = new Set(Object.keys(SPELL_EFFECTS));

    const shardPath = path.resolve(process.cwd(), "lib/data/compendium/generated/spells.json");
    const shardRaw = JSON.parse(fs.readFileSync(shardPath, "utf8")) as
      | Array<Record<string, unknown>>
      | { items?: Array<Record<string, unknown>>; spells?: Array<Record<string, unknown>> };
    const shardList = Array.isArray(shardRaw)
      ? shardRaw
      : (shardRaw.items ?? shardRaw.spells ?? []);
    const shardById = new Map(shardList.map((item) => [String(item.id), item]));

    for (const id of P7_CONTROL_SPELL_IDS) {
      expect(existingCatalogIds.has(id)).toBe(["hold-animal","hideous-laughter","waves-of-fatigue","waves-of-exhaustion","ray-of-exhaustion","touch-of-idiocy","enervation"].includes(id));
      expect(existingRuntimeIds.has(id)).toBe(["hold-animal","hideous-laughter","waves-of-fatigue","waves-of-exhaustion","ray-of-exhaustion","touch-of-idiocy","enervation"].includes(id));
      expect(existingEffectIds.has(id)).toBe(["hold-animal","hideous-laughter","waves-of-fatigue","waves-of-exhaustion","ray-of-exhaustion","touch-of-idiocy","enervation"].includes(id));
      expect(P6_INTEGRATED_SPELL_IDS.has(id)).toBe(false);

      const shard = shardById.get(id);
      expect(shard, `ID ${id} deve existir em spells.json`).toBeDefined();
      expect(shard?.support).toBe("reference");

      const spec = P7_CONTROL_SPECS[id];
      expect(spec.honestSupport).toBe("reference");
      expect(spec.school).toBe(shard?.school);
      expect(spec.spellResistance).toBe(
        Boolean((shard?.spellResistance as { applies?: boolean } | undefined)?.applies),
      );
      expect(spec.srdSource.anchor).toBe(id);
    }

    for (const blockedId of P7_BLOCKED_SPECIAL_IDS) {
      expect(existingCatalogIds.has(blockedId)).toBe(false);
      expect(P6_INTEGRATED_SPELL_IDS.has(blockedId)).toBe(false);
      expect(shardById.get(blockedId)?.support).toBe("reference");
    }

    // Governança: zero promoção de badge e zero registro no runtime compartilhado
    expect(P7_CONTROL_INTEGRATION_STATUS.runtimeRegistered).toBe(false);
    expect(P7_CONTROL_INTEGRATION_STATUS.catalogPromoted).toBe(false);
    expect(P7_CONTROL_INTEGRATION_STATUS.honestCatalogSupport).toBe("reference");
    expect(P7_CATALOG_SPELL_DEFS.every((d) => d.support === "reference")).toBe(true);
    expect(P7_SERIAL_INTEGRATION_MANIFEST.sharedFilesToWireSerially.length).toBeGreaterThanOrEqual(7);
  });

  it("bloqueia fail-closed ghoul-touch, eyebite e symbol-of-pain sem gastar slot nem ação", () => {
    const caster = makeCombatant({ id: "wiz", spellcasting: "spontaneous" });
    const foe = makeCombatant({ id: "foe", team: "monsters", position: { x: 3, y: 2 } });
    const state = makeState([caster, foe]);

    for (const blockedId of P7_BLOCKED_SPECIAL_IDS) {
      const diag = getP7BlockedSpecialReason(blockedId);
      expect(diag).not.toBeNull();
      expect(diag!.missingPrimitives.length).toBeGreaterThanOrEqual(3);

      const direct = resolveBlockedP7ControlSpell(blockedId);
      expect(direct.ok).toBe(false);
      expect(direct.code).toBe("SPELL_BLOCKED_MISSING_PRIMITIVES");
      expect(direct.consumesSlot).toBe(false);
      expect(direct.consumesAction).toBe(false);

      const preflight = preflightP7ControlCast({
        state,
        actorId: caster.id,
        spellId: blockedId,
        origin: { kind: "spontaneous", listId: "wizard", slotLevel: 6 },
        targetId: foe.id,
      });
      expect(preflight.ok).toBe(false);
      if (!preflight.ok) {
        expect(preflight.code).toBe("SPELL_BLOCKED_MISSING_PRIMITIVES");
        expect(preflight.consumesSlot).toBe(false);
      }
    }
  });
});

describe("Família A — deep-slumber, hold-animal, hideous-laughter e halt-undead", () => {
  it("deep-slumber: 10 DV menor DV primeiro, elfo consome orçamento sem realocar, aviso fogo amigo e despertar limpo", () => {
    const caster = makeCombatant({
      id: "bard",
      name: "Bardo",
      team: "party",
      position: { x: 0, y: 0 },
      casterLevel: 6,
      spellAbility: "cha",
      abilities: { str: 10, dex: 12, con: 12, int: 12, wis: 10, cha: 18 },
      spellcasting: "spontaneous",
    });
    const goblinA = makeCombatant({ id: "gob-a", name: "Goblin A", team: "monsters", hitDiceCount: 2, position: { x: 4, y: 0 } });
    const elfEnemy = makeCombatant({
      id: "elf-e",
      name: "Elfo Inimigo",
      team: "monsters",
      raceId: "elf",
      hitDiceCount: 3,
      position: { x: 4, y: 1 },
    });
    const allyFighter = makeCombatant({
      id: "ally-1",
      name: "Aliado",
      team: "party",
      kind: "pc",
      ownerId: "player-2",
      hitDiceCount: 4,
      position: { x: 5, y: 0 },
    });
    // 2 + 3 + 4 = 9 DV; ogre 4 DV não cabe no 1 DV restante (desperdiçado)
    const ogre = makeCombatant({ id: "ogre", name: "Ogro", team: "monsters", hitDiceCount: 4, position: { x: 5, y: 1 } });
    const undead = makeCombatant({ id: "skel", name: "Esqueleto", team: "monsters", undead: true, creatureType: "Undead", hitDiceCount: 1, position: { x: 4, y: 0 } });

    const state = makeState([caster, goblinA, elfEnemy, allyFighter, ogre, undead]);

    const plan = assertPlan(
      planP7ControlCast({
        state,
        actorId: caster.id,
        spellId: "deep-slumber",
        origin: { kind: "spontaneous", listId: "bard", slotLevel: 3 },
        destination: { x: 4, y: 0 },
        pcControlConsent: { consentedTargetPcIds: [allyFighter.id] },
      }),
    );

    expect(plan.slotDebit.completesNextTurn).toBe(true);
    expect(plan.slotDebit.requiresFullRoundAction).toBe(true);
    expect(plan.friendlyFireWarning).toBe(true);
    expect(plan.friendlyFireAllyIds).toEqual([allyFighter.id]);
    expect(plan.targets.map((t) => t.targetId)).toEqual(["gob-a", "elf-e", "ally-1"]);
    expect(plan.hdAllocationSummary).toEqual({
      totalBudget: 10,
      spentHd: 9,
      remainingHd: 1,
      includesHiddenTarget: false,
    });
    // Elfo imune consumiu 3 DV sem realocar para o ogro!
    const elfPlanned = plan.targets.find((t) => t.targetId === "elf-e")!;
    expect(elfPlanned.immunity.immune).toBe(true);
    expect(elfPlanned.immunity.code).toBe("sleep-immune-elf");
    expect(elfPlanned.immunity.consumesHdBudget).toBe(true);

    // Aliado PC exige rolagem de TR humana
    const allyRollReq = plan.rollRequirements.find((r) => r.kind === "save" && r.targetId === "ally-1");
    expect(allyRollReq && allyRollReq.kind === "save" && allyRollReq.requiresHumanPlayerRoll).toBe(true);

    const resolved = resolveP7ControlCast({
      plan,
      state,
      authoritativeRolls: [
        { rollKey: "save:gob-a", value: 2 },
        { rollKey: "save:ally-1", value: 19 },
      ],
    });
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;

    const next = applyP7ControlResolutionToCombatState(state, resolved);
    const gobAfter = next.combatants.find((c) => c.id === "gob-a")!;
    expect(hasCondition(gobAfter, "sleeping")).toBe(true);
    expect(isHelpless(gobAfter)).toBe(true);
    expect(hasCondition(next.combatants.find((c) => c.id === "ally-1")!, "sleeping")).toBe(false);

    // Despertar remove sono mágico mantendo estado saudável
    expect(awakenDeepSlumberTarget(gobAfter)).toBe(true);
    expect(hasCondition(gobAfter, "sleeping")).toBe(false);
    expect(isHelpless(gobAfter)).toBe(false);
  });

  it("hold-animal: aceita apenas Animal estrito (rejeita Druida humanoide em Forma Selvagem), suporta TR repetido e Movimentação Livre", () => {
    const druid = makeCombatant({
      id: "drd",
      name: "Druida",
      team: "party",
      casterLevel: 5,
      spellAbility: "wis",
      abilities: { str: 10, dex: 12, con: 12, int: 10, wis: 16, cha: 10 },
      preparedEntries: [
        { entryId: "e-ha-1", progressionId: "druid", circle: 2, spellId: "hold-animal", domainRestricted: false, spent: false, executable: true },
      ],
    });
    const wolf = makeCombatant({
      id: "wolf",
      name: "Lobo",
      team: "monsters",
      creatureType: "Animal",
      position: { x: 6, y: 2 },
    });
    const wildShapedEnemyDruid = makeCombatant({
      id: "enemy-drd",
      name: "Druida em Forma de Urso",
      team: "monsters",
      creatureType: "Humanoid (human)", // SRD 3.5 Alternate Form mantém tipo Humanoid!
      position: { x: 5, y: 2 },
    });
    const owlbear = makeCombatant({
      id: "owl",
      name: "Urso-Coruja",
      team: "monsters",
      creatureType: "Magical Beast",
      position: { x: 5, y: 3 },
    });

    const state = makeState([druid, wolf, wildShapedEnemyDruid, owlbear]);

    // Rejeita Druida em Forma Selvagem e Fera Mágica antes de gastar slot
    const failWild = preflightP7ControlCast({
      state,
      actorId: druid.id,
      spellId: "hold-animal",
      origin: { kind: "prepared", preparedEntryId: "e-ha-1" },
      targetId: wildShapedEnemyDruid.id,
    });
    expect(failWild.ok).toBe(false);
    if (!failWild.ok) expect(failWild.code).toBe("INVALID_CREATURE_TYPE");

    const failBeast = preflightP7ControlCast({
      state,
      actorId: druid.id,
      spellId: "hold-animal",
      origin: { kind: "prepared", preparedEntryId: "e-ha-1" },
      targetId: owlbear.id,
    });
    expect(failBeast.ok).toBe(false);

    // Aceita Animal verdadeiro
    const plan = assertPlan(
      planP7ControlCast({
        state,
        actorId: druid.id,
        spellId: "hold-animal",
        origin: { kind: "prepared", preparedEntryId: "e-ha-1" },
        targetId: wolf.id,
      }),
    );
    const resolved = resolveP7ControlCast({
      plan,
      state,
      authoritativeRolls: [{ rollKey: "save:wolf", value: 3 }],
    });
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;

    const next = applyP7ControlResolutionToCombatState(state, resolved);
    const wolfAfter = next.combatants.find((c) => c.id === "wolf")!;
    expect(hasCondition(wolfAfter, "paralyzed")).toBe(true);
    expect(isHelpless(wolfAfter)).toBe(true);
    expect(next.combatants.find((c) => c.id === "drd")!.preparedEntries![0]!.spent).toBe(true);

    // TR repetido de rodada completa pronto para turno do lobo
    const rep = buildHoldAnimalRepeatedSaveSpec(wolfAfter);
    expect(rep.eligible).toBe(true);
    expect(rep.checkSpec?.kind).toBe("save");

    // Movimentação Livre torna o animal imune à paralisia
    const fomWolf = makeCombatant({ ...wolf, id: "wolf-fom", freedomOfMovement: true });
    const fomState = makeState([druid, fomWolf]);
    const fomPlan = assertPlan(
      planP7ControlCast({
        state: fomState,
        actorId: druid.id,
        spellId: "hold-animal",
        origin: { kind: "prepared", preparedEntryId: "e-ha-1" },
        targetId: fomWolf.id,
      }),
    );
    expect(fomPlan.targets[0]!.immunity.code).toBe("paralysis-immune-freedom-of-movement");
  });

  it("hideous-laughter: imune INT <= 2, +4 TR se tipo diferente, cai prone sem ficar helpless nem dazed", () => {
    const caster = makeCombatant({
      id: "wiz",
      name: "Mago",
      creatureType: "Humanoid (human)",
      spellcasting: "spontaneous",
      casterLevel: 5,
    });
    const dumbBeast = makeCombatant({
      id: "boar",
      name: "Javali",
      team: "monsters",
      creatureType: "Animal",
      abilities: { str: 14, dex: 10, con: 14, int: 2, wis: 12, cha: 4 },
      intelligence: 2,
      position: { x: 4, y: 2 },
    });
    const giant = makeCombatant({
      id: "giant",
      name: "Gigante",
      team: "monsters",
      creatureType: "Giant",
      abilities: { str: 20, dex: 10, con: 18, int: 8, wis: 10, cha: 8 },
      intelligence: 8,
      saves: { fort: 8, ref: 2, will: 3 },
      position: { x: 4, y: 3 },
    });

    const state = makeState([caster, dumbBeast, giant]);

    // INT <= 2 é imune
    const planDumb = assertPlan(
      planP7ControlCast({
        state,
        actorId: caster.id,
        spellId: "hideous-laughter",
        origin: { kind: "spontaneous", listId: "wizard", slotLevel: 2 },
        targetId: dumbBeast.id,
      }),
    );
    expect(planDumb.targets[0]!.immunity.code).toBe("intelligence-too-low");

    // Tipo diferente (Humanoid vs Giant) recebe +4 no TR de Vontade
    const planGiant = assertPlan(
      planP7ControlCast({
        state,
        actorId: caster.id,
        spellId: "hideous-laughter",
        origin: { kind: "spontaneous", listId: "wizard", slotLevel: 2 },
        targetId: giant.id,
      }),
    );
    expect(planGiant.targets[0]!.contextualSaveBonus).toEqual({
      label: "tipo de criatura diferente",
      value: 4,
    });

    // CD = 10 + 2 + 3 = 15; Gigante Will base +3 +4 tipo diferente = +7; rolagem 8 => total 15 (passa!)
    const passRes = resolveP7ControlCast({
      plan: planGiant,
      state,
      authoritativeRolls: [{ rollKey: "save:giant", value: 8 }],
    });
    expect(passRes.ok && passRes.outcomes[0]!.status).toBe("resisted-save");

    // Rolagem 4 => total 11 < 15 (falha => prone + bloqueio de ações SEM helpless nem dazed)
    const failRes = resolveP7ControlCast({
      plan: planGiant,
      state,
      authoritativeRolls: [{ rollKey: "save:giant", value: 4 }],
    });
    expect(failRes.ok).toBe(true);
    if (!failRes.ok) return;
    expect(failRes.outcomes[0]!.incapacitatedWithoutHelpless).toBe(true);
    const next = applyP7ControlResolutionToCombatState(state, failRes);
    const giantAfter = next.combatants.find((c) => c.id === "giant")!;
    expect(hasCondition(giantAfter, "prone")).toBe(true);
    expect(hasCondition(giantAfter, "dazed")).toBe(false);
    expect(isHelpless(giantAfter)).toBe(false);
  });

  it("halt-undead: até 3 mortos-vivos <= 9 m, sem mente sem TR, inteligente com TR, e quebra ao ser atacado/ferido", () => {
    const wiz = makeCombatant({ id: "wiz", spellcasting: "spontaneous", casterLevel: 6 });
    const skeleton = makeCombatant({
      id: "skel",
      name: "Esqueleto",
      team: "monsters",
      undead: true,
      creatureType: "Undead",
      abilities: { str: 12, dex: 12, con: 10, int: 0, wis: 10, cha: 1 },
      intelligence: 0,
      tacticalProfile: "mindless",
      position: { x: 5, y: 2 },
    });
    const vampire = makeCombatant({
      id: "vamp",
      name: "Vampiro",
      team: "monsters",
      undead: true,
      creatureType: "Undead",
      abilities: { str: 18, dex: 16, con: 10, int: 14, wis: 14, cha: 16 },
      intelligence: 14,
      saves: { fort: 4, ref: 6, will: 7 },
      position: { x: 6, y: 2 },
    });
    const farZombie = makeCombatant({
      id: "zomb-far",
      name: "Zumbi Distante",
      team: "monsters",
      undead: true,
      creatureType: "Undead",
      intelligence: 0,
      position: { x: 14, y: 2 }, // > 30 ft de skel!
    });

    const state = makeState([wiz, skeleton, vampire, farZombie]);

    // Dispersão > 30 pés rejeitada
    const badSpread = preflightP7ControlCast({
      state,
      actorId: wiz.id,
      spellId: "halt-undead",
      origin: { kind: "spontaneous", listId: "wizard", slotLevel: 3 },
      targetIds: [skeleton.id, farZombie.id],
    });
    expect(badSpread.ok).toBe(false);
    if (!badSpread.ok) expect(badSpread.code).toBe("PAIRWISE_SPREAD_EXCEEDED");

    const plan = assertPlan(
      planP7ControlCast({
        state,
        actorId: wiz.id,
        spellId: "halt-undead",
        origin: { kind: "spontaneous", listId: "wizard", slotLevel: 3 },
        targetIds: [skeleton.id, vampire.id],
      }),
    );
    expect(plan.targets.find((t) => t.targetId === "skel")!.requiresSave).toBe(false);
    expect(plan.targets.find((t) => t.targetId === "vamp")!.requiresSave).toBe(true);

    const res = resolveP7ControlCast({
      plan,
      state,
      authoritativeRolls: [{ rollKey: "save:vamp", value: 2 }],
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    const next = applyP7ControlResolutionToCombatState(state, res);
    expect(hasCondition(next.combatants.find((c) => c.id === "skel")!, "paralyzed")).toBe(true);
    expect(hasCondition(next.combatants.find((c) => c.id === "vamp")!, "paralyzed")).toBe(true);

    // Quebra imediata quando atacado ou ferido (per-target vs all-from-cast)
    const breakPerTarget = evaluateHaltUndeadBreakTrigger({
      combatants: next.combatants,
      attackedOrDamagedTargetId: "skel",
      policy: "per-target",
    });
    expect(breakPerTarget.broken).toBe(true);
    expect(breakPerTarget.freedCombatantIds).toEqual(["skel"]);

    const breakAll = evaluateHaltUndeadBreakTrigger({
      combatants: next.combatants,
      attackedOrDamagedTargetId: "skel",
      policy: "all-from-cast",
    });
    expect(breakAll.freedCombatantIds.sort()).toEqual(["skel", "vamp"]);
  });
});

describe("Família B — scare e bestow-curse", () => {
  it("scare: 1 alvo/3 NC, < 6 DV, parcial 1 rod/NC vs 1 rod, escalada de medo e imunidade de Heroísmo Maior", () => {
    const wiz = makeCombatant({ id: "wiz", spellcasting: "spontaneous", casterLevel: 6 });
    const banditA = makeCombatant({
      id: "bandit-a",
      name: "Bandido Abalado",
      team: "monsters",
      hitDiceCount: 4,
      conditions: ["shaken"],
      position: { x: 5, y: 2 },
    });
    const boss6Hd = makeCombatant({
      id: "boss-6",
      name: "Chefe 6 DV",
      team: "monsters",
      hitDiceCount: 6,
      position: { x: 6, y: 2 },
    });
    const banditC = makeCombatant({ id: "bandit-c", team: "monsters", hitDiceCount: 3, position: { x: 6, y: 3 } });

    const state = makeState([wiz, banditA, boss6Hd, banditC]);

    // NC 6 => máx 2 alvos; 3 alvos rejeitado
    const tooMany = preflightP7ControlCast({
      state,
      actorId: wiz.id,
      spellId: "scare",
      origin: { kind: "spontaneous", listId: "wizard", slotLevel: 2 },
      targetIds: [banditA.id, boss6Hd.id, banditC.id],
    });
    expect(tooMany.ok).toBe(false);
    if (!tooMany.ok) expect(tooMany.code).toBe("TOO_MANY_TARGETS");

    const plan = assertPlan(
      planP7ControlCast({
        state,
        actorId: wiz.id,
        spellId: "scare",
        origin: { kind: "spontaneous", listId: "wizard", slotLevel: 2 },
        targetIds: [banditA.id, boss6Hd.id],
      }),
    );
    expect(plan.targets.find((t) => t.targetId === "boss-6")!.immunity.code).toBe("hd-too-high");

    // Bandido já estava shaken e falhou => escalona para panicked!
    const res = resolveP7ControlCast({
      plan,
      state,
      authoritativeRolls: [{ rollKey: "save:bandit-a", value: 2 }],
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.outcomes[0]!.conditionsApplied).toEqual(["panicked"]);
    expect(res.outcomes[0]!.conditionsRemoved).toEqual(["shaken"]);
    expect(res.outcomes[0]!.effectToApply?.remainingRounds).toBe(6);

    // Escalonamento SRD 3.5 verificado diretamente
    expect(evaluateFearEscalation("shaken", "shaken").resulting).toBe("frightened");
    expect(evaluateFearEscalation("shaken", "frightened").resulting).toBe("panicked");
    expect(evaluateFearEscalation("frightened", "frightened").resulting).toBe("panicked");
  });

  it("bestow-curse: 3 modos canônicos, piso 1, 50% inação determinística, recusa custom, coexistência de modos distintos e não-dissipável", () => {
    const cleric = makeCombatant({
      id: "clr",
      name: "Clérigo",
      casterLevel: 7,
      spellAbility: "wis",
      abilities: { str: 14, dex: 10, con: 14, int: 10, wis: 18, cha: 12 },
      preparedEntries: [
        { entryId: "bc-1", progressionId: "cleric", circle: 3, spellId: "bestow-curse", domainRestricted: false, spent: false, executable: true },
        { entryId: "bc-2", progressionId: "cleric", circle: 3, spellId: "bestow-curse", domainRestricted: false, spent: false, executable: true },
      ],
    });
    const foe = makeCombatant({
      id: "foe",
      name: "Alvo",
      team: "monsters",
      abilities: { str: 4, dex: 12, con: 12, int: 10, wis: 10, cha: 10 },
      position: { x: 3, y: 2 },
    });
    const state = makeState([cleric, foe]);

    // Maldição inventada livremente exige Mestre
    const customFail = preflightP7ControlCast({
      state,
      actorId: cleric.id,
      spellId: "bestow-curse",
      origin: { kind: "prepared", preparedEntryId: "bc-1" },
      targetId: foe.id,
      curseChoice: { mode: "custom", customDescriptionPt: "Maldição narrativa" },
    });
    expect(customFail.ok).toBe(false);
    if (!customFail.ok) {
      expect(customFail.code).toBe("CUSTOM_CURSE_REQUIRES_GM");
      expect(customFail.requiresGmArbitration).toBe(true);
    }

    // Modo 1: −6 FOR com piso estrito 1 (FOR 4 − 6 = 1, jamais 0)
    expect(computeAbilityScoreAfterPenaltyFloor1(4, 6)).toEqual({ afterScore: 1, effectiveDrop: 3 });

    const plan1 = assertPlan(
      planP7ControlCast({
        state,
        actorId: cleric.id,
        spellId: "bestow-curse",
        origin: { kind: "prepared", preparedEntryId: "bc-1" },
        targetId: foe.id,
        curseChoice: { mode: "ability-decrease", ability: "str" },
      }),
    );
    const res1 = resolveP7ControlCast({
      plan: plan1,
      state,
      authoritativeRolls: [
        { rollKey: "touch:foe", value: 15 },
        { rollKey: "save:foe", value: 3 },
      ],
    });
    expect(res1.ok).toBe(true);
    if (!res1.ok) return;
    expect(res1.outcomes[0]!.effectToApply?.dispellable).toBe(false);
    expect(res1.outcomes[0]!.effectToApply?.isCurse).toBe(true);
    expect(res1.outcomes[0]!.abilityPenalty?.minimumScoreFloor).toBe(1);
    expect(res1.outcomes[0]!.abilityPenalty?.isAbilityDamage).toBe(false);

    const stateAfter1 = applyP7ControlResolutionToCombatState(state, res1);
    stateAfter1.combatants.find((c) => c.id === "clr")!.usedStandard = false;

    // Modo 3 (distinto): 50% sem ação coexiste com −6 FOR
    const plan2 = assertPlan(
      planP7ControlCast({
        state: stateAfter1,
        actorId: cleric.id,
        spellId: "bestow-curse",
        origin: { kind: "prepared", preparedEntryId: "bc-2" },
        targetId: foe.id,
        curseChoice: { mode: "inaction-chance" },
      }),
    );
    const res2 = resolveP7ControlCast({
      plan: plan2,
      state: stateAfter1,
      authoritativeRolls: [
        { rollKey: "touch:foe", value: 16 },
        { rollKey: "save:foe", value: 2 },
      ],
    });
    expect(res2.ok).toBe(true);
    if (!res2.ok) return;

    const stateAfter2 = applyP7ControlResolutionToCombatState(stateAfter1, res2);
    const cursedFoe = stateAfter2.combatants.find((c) => c.id === "foe")!;
    expect(cursedFoe.activeEffects?.length).toBe(2);
    expect(evaluateBestowCurseTurnAction(cursedFoe, 50).canActThisTurn).toBe(true);
    expect(evaluateBestowCurseTurnAction(cursedFoe, 51).canActThisTurn).toBe(false);

    // Recuperação: Dissipar Magia falha; Remover Maldição, Quebrar Encantamento e Dissipar Maior removem
    expect(evaluateP7RecoveryAction("spell:bestow-curse:ability-str", "dispel-magic").canRemoveOrAlleviate).toBe(false);
    expect(evaluateP7RecoveryAction("spell:bestow-curse:ability-str", "remove-curse").canRemoveOrAlleviate).toBe(true);
    expect(evaluateP7RecoveryAction("spell:bestow-curse:ability-str", "break-enchantment").canRemoveOrAlleviate).toBe(true);
    expect(evaluateP7RecoveryAction("spell:bestow-curse:ability-str", "dispel-magic-greater").canRemoveOrAlleviate).toBe(true);
  });
});

describe("Família C — ray-of-exhaustion, waves-of-fatigue e waves-of-exhaustion", () => {
  it("ray-of-exhaustion: já fatigado vira exausto mesmo passando em Fortitude; expira preservando fadiga prévia; sem efeito em exausto", () => {
    const wiz = makeCombatant({ id: "wiz", spellcasting: "spontaneous", casterLevel: 5 });
    const fatiguedFoe = makeCombatant({
      id: "fat-foe",
      name: "Bárbaro Fatigado",
      team: "monsters",
      conditions: ["fatigued"], // fadiga pré-existente de outra fonte
      position: { x: 5, y: 2 },
    });
    const exhaustedFoe = makeCombatant({
      id: "exh-foe",
      name: "Exausto",
      team: "monsters",
      conditions: ["exhausted"],
      position: { x: 5, y: 3 },
    });

    const state = makeState([wiz, fatiguedFoe, exhaustedFoe]);

    // Já exausto -> imune/sem efeito
    const planExh = assertPlan(
      planP7ControlCast({
        state,
        actorId: wiz.id,
        spellId: "ray-of-exhaustion",
        origin: { kind: "spontaneous", listId: "wizard", slotLevel: 3 },
        targetId: exhaustedFoe.id,
      }),
    );
    expect(planExh.targets[0]!.immunity.code).toBe("already-exhausted");

    // Já fatigado -> passa em Fortitude (nat 20!), mas AINDA vira exausto!
    const planFat = assertPlan(
      planP7ControlCast({
        state,
        actorId: wiz.id,
        spellId: "ray-of-exhaustion",
        origin: { kind: "spontaneous", listId: "wizard", slotLevel: 3 },
        targetId: fatiguedFoe.id,
      }),
    );
    const res = resolveP7ControlCast({
      plan: planFat,
      state,
      authoritativeRolls: [
        { rollKey: "touch:fat-foe", value: 20 }, // nat 20 não exige crit-confirm pois canCrit=false
        { rollKey: "save:fat-foe", value: 20 },
      ],
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.outcomes[0]!.conditionsApplied).toEqual(["exhausted"]);
    expect(res.outcomes[0]!.effectToApply?.remainingRounds).toBe(50);

    const next = applyP7ControlResolutionToCombatState(state, res);
    const targetAfter = next.combatants.find((c) => c.id === "fat-foe")!;
    expect(hasCondition(targetAfter, "exhausted")).toBe(true);

    // Ao expirar as 50 rodadas, remove exhausted e preserva fatigued pré-existente!
    targetAfter.activeEffects![0]!.remainingRounds = 1;
    tickActiveEffects(targetAfter);
    expect(hasCondition(targetAfter, "exhausted")).toBe(false);
    expect(hasCondition(targetAfter, "fatigued")).toBe(true);
  });

  it("ray-of-exhaustion puro: acerto de toque sem dano/crítico, RM antes de Fortitude parcial e nenhuma mutação enquanto falta rolagem", () => {
    const wiz = makeCombatant({ id: "wiz", spellcasting: "spontaneous", casterLevel: 5 });
    const foe = makeCombatant({ id: "foe", team: "monsters", position: { x: 5, y: 2 }, spellResistance: 15 });
    const state = makeState([wiz, foe]);
    const frozen = structuredClone(state);
    const plan = assertPlan(planP7ControlCast({
      state, actorId: wiz.id, spellId: "ray-of-exhaustion",
      origin: { kind: "spontaneous", listId: "wizard", slotLevel: 3 }, targetId: foe.id,
    }));
    const touch = { rollKey: "touch:foe", value: 20 };
    const sr = { rollKey: "sr:foe", value: 20 };
    expect(plan.targets[0]?.requiresTouchAttack).toBe(true);
    expect(plan.targets[0]?.requiresSrCheck).toBe(true);
    expect(plan.targets[0]?.saveType).toBe("fort");
    expect(resolveP7ControlCast({ plan, state, authoritativeRolls: [touch] }).ok).toBe(false);
    expect(resolveP7ControlCast({ plan, state, authoritativeRolls: [touch, sr] }).ok).toBe(false);
    expect(state).toEqual(frozen);
    for (const [rolls, expectedStatus, expectedCondition] of [
      [[{ rollKey: "touch:foe", value: 1 }], "missed-touch", undefined],
      [[touch, { rollKey: "sr:foe", value: 1 }], "resisted-sr", undefined],
      [[touch, sr, { rollKey: "save:foe", value: 20 }], "partial", "fatigued"],
      [[touch, sr, { rollKey: "save:foe", value: 1 }], "affected", "exhausted"],
    ] as const) {
      const result = resolveP7ControlCast({ plan, state, authoritativeRolls: [...rolls] });
      expect(result.ok).toBe(true);
      if (!result.ok) throw new Error("resolução P7 inválida");
      expect(result.outcomes[0]?.status).toBe(expectedStatus);
      expect(result.outcomes[0]?.conditionsApplied).toEqual(expectedCondition ? [expectedCondition] : []);
      expect(result.outcomes[0]?.hpDamageDealt ?? 0).toBe(0);
      expect(result.events.some(event => event.type === "damage")).toBe(false);
      const applied = applyP7ControlResolutionToCombatState(state, result);
      const target = applied.combatants.find(unit => unit.id === foe.id)!;
      expect(target.hp).toBe(foe.hp);
      expect(target.conditions).toEqual(expectedCondition ? [expectedCondition] : []);
      if (expectedCondition) {
        expect(target.activeEffects?.[0]).toMatchObject({sourceActorId:wiz.id,dispellable:true,remainingRounds:50,remainingSeconds:300});
        target.activeEffects![0]!.remainingRounds = 1;
        tickActiveEffects(target);
        expect(target.conditions).toEqual([]);
      }
      expect(applied.combatants.find(unit => unit.id === wiz.id)!.spellSlots.find(slot => slot.level === 3)!.remaining).toBe(3);
      expect(state).toEqual(frozen);
    }
  });

  it("waves-of-fatigue & waves-of-exhaustion: cones 3D com aviso fogo amigo, bloqueio por Proteção contra a Morte, Instantânea e sem escalada em waves-of-fatigue", () => {
    const wiz = makeCombatant({
      id: "wiz",
      spellcasting: "spontaneous",
      casterLevel: 13,
      abilities: { str: 10, dex: 12, con: 12, int: 18, wis: 12, cha: 12 },
      position: { x: 2, y: 2 },
    });
    const lowIntWiz = makeCombatant({
      id: "low-int-wiz",
      spellcasting: "spontaneous",
      casterLevel: 13,
      abilities: { str: 10, dex: 12, con: 12, int: 16, wis: 12, cha: 12 }, // INT 16 < 17 (10+7)
      position: { x: 2, y: 2 },
    });
    const allyInCone = makeCombatant({ id: "ally", name: "Aliado", team: "party", position: { x: 4, y: 2 } });
    const alreadyFatigued = makeCombatant({
      id: "fat",
      name: "Fatigado",
      team: "monsters",
      conditions: ["fatigued"],
      position: { x: 5, y: 2 },
    });
    const wardedEnemy = makeCombatant({
      id: "warded",
      name: "Protegido da Morte",
      team: "monsters",
      activeEffects: [
        {
          id: "dw-1",
          effectSpecId: "spell:death-ward",
          appliedRound: 1,
          conditions: [],
          grantsDeathWard: true,
        },
      ],
      position: { x: 6, y: 2 },
    });
    const flyingHigh = makeCombatant({
      id: "flyer",
      name: "Voando Alto",
      team: "monsters",
      position: { x: 4, y: 2 },
      flight: {
        schemaVersion: 1,
        mode: "flying",
        elevationFeet: 35, // fora do cone 3D horizontal a 10 pés!
        headingDeg: 0,
        forwardMovedThisTurnFeet: 0,
        levelFeetSinceDescent: 0,
        straightFeetSinceTurn: 0,
      },
    });

    const state = makeState([wiz, lowIntWiz, allyInCone, alreadyFatigued, wardedEnemy, flyingHigh]);

    // INT 16 não conjura 7º círculo (exige >= 17)
    const lowStatFail = preflightP7ControlCast({
      state,
      actorId: lowIntWiz.id,
      spellId: "waves-of-exhaustion",
      origin: { kind: "spontaneous", listId: "wizard", slotLevel: 7 },
      destination: { x: 6, y: 2 },
    });
    expect(lowStatFail.ok).toBe(false);
    if (!lowStatFail.ok) expect(lowStatFail.code).toBe("CASTING_ABILITY_TOO_LOW");

    // Waves of Fatigue: 30 ft cone, no save, death-ward blocks, already fatigued is NOT escalated!
    const planFat = assertPlan(
      planP7ControlCast({
        state,
        actorId: wiz.id,
        spellId: "waves-of-fatigue",
        origin: { kind: "spontaneous", listId: "wizard", slotLevel: 5 },
        destination: { x: 6, y: 2 },
      }),
    );
    expect(planFat.friendlyFireWarning).toBe(true);
    expect(planFat.targets.map((t) => t.targetId)).not.toContain("flyer");
    expect(planFat.targets.find((t) => t.targetId === "fat")!.immunity.code).toBe("already-fatigued");
    expect(planFat.targets.find((t) => t.targetId === "warded")!.immunity.code).toBe("death-ward-negative-energy");
    expect(planFat.rollRequirements).toHaveLength(0);

    const resFat = resolveP7ControlCast({ plan: planFat, state, authoritativeRolls: [] });
    expect(resFat.ok).toBe(true);
    if (!resFat.ok) return;
    const afterFat = applyP7ControlResolutionToCombatState(state, resFat);
    expect(hasCondition(afterFat.combatants.find((c) => c.id === "ally")!, "fatigued")).toBe(true);
    expect(hasCondition(afterFat.combatants.find((c) => c.id === "fat")!, "exhausted")).toBe(false);

    // Waves of Exhaustion: promove fatigued -> exhausted sem somar penalidade, e não é dissipável
    const planExh = assertPlan(
      planP7ControlCast({
        state,
        actorId: wiz.id,
        spellId: "waves-of-exhaustion",
        origin: { kind: "spontaneous", listId: "wizard", slotLevel: 7 },
        destination: { x: 6, y: 2 },
      }),
    );
    const resExh = resolveP7ControlCast({ plan: planExh, state, authoritativeRolls: [] });
    expect(resExh.ok).toBe(true);
    if (!resExh.ok) return;
    const afterExh = applyP7ControlResolutionToCombatState(state, resExh);
    const fatPromoted = afterExh.combatants.find((c) => c.id === "fat")!;
    expect(hasCondition(fatPromoted, "exhausted")).toBe(true);
    expect(hasCondition(fatPromoted, "fatigued")).toBe(false);

    expect(evaluateP7RecoveryAction("spell:waves-of-exhaustion", "dispel-magic").canRemoveOrAlleviate).toBe(false);
    expect(evaluateP7RecoveryAction("spell:waves-of-exhaustion", "rest-1-hour").action).toBe("downgrade-exhausted-to-fatigued");
    expect(evaluateP7RecoveryAction("spell:waves-of-exhaustion", "restoration-lesser").action).toBe("downgrade-exhausted-to-fatigued");
  });
});

describe("Família D — Dano de Atributo vs Penalidade (touch-of-idiocy, chill-touch) e enervation", () => {
  it("touch-of-idiocy: penalidade 1d6 com piso 1 bloqueia círculos de conjuração, não é dano e não empilha consigo mesma", () => {
    const wiz = makeCombatant({ id: "wiz", spellcasting: "spontaneous", casterLevel: 6, position: { x: 2, y: 2 } });
    const enemyWiz = makeCombatant({
      id: "e-wiz",
      name: "Mago Inimigo",
      team: "monsters",
      abilities: { str: 10, dex: 12, con: 12, int: 14, wis: 10, cha: 4 },
      spellAbility: "int",
      spellSlots: [
        { level: 1, remaining: 2, max: 2 },
        { level: 2, remaining: 2, max: 2 },
        { level: 3, remaining: 2, max: 2 },
        { level: 4, remaining: 1, max: 1 },
      ],
      position: { x: 3, y: 2 },
    });
    const state = makeState([wiz, enemyWiz]);

    const plan = assertPlan(
      planP7ControlCast({
        state,
        actorId: wiz.id,
        spellId: "touch-of-idiocy",
        origin: { kind: "spontaneous", listId: "wizard", slotLevel: 2 },
        targetId: enemyWiz.id,
      }),
    );
    expect(plan.targets[0]!.requiresSave).toBe(false);

    const res1 = resolveP7ControlCast({
      plan,
      state,
      authoritativeRolls: [
        { rollKey: "touch:e-wiz", value: 15 },
        { rollKey: "effect:e-wiz:idiocy-penalty", value: 5 },
      ],
    });
    expect(res1.ok).toBe(true);
    if (!res1.ok) return;
    // INT 14 − 5 = 9 (< 10 => todos os círculos 1..4 bloqueados!); CAR 4 − 5 => piso 1!
    expect(res1.outcomes[0]!.abilityPenalty?.isAbilityDamage).toBe(false);
    expect(res1.outcomes[0]!.abilityPenalty?.minimumScoreFloor).toBe(1);
    expect(res1.outcomes[0]!.abilityPenalty?.blockedSpellCircles).toEqual([1, 2, 3, 4]);
    expect(computeAbilityScoreAfterPenaltyFloor1(4, 5).afterScore).toBe(1);

    const after1 = applyP7ControlResolutionToCombatState(state, res1);
    after1.combatants.find((c) => c.id === "wiz")!.usedStandard = false;

    // 2ª conjuração com rolagem menor (3) NÃO empilha e mantém −5 (maior penalidade)
    const plan2 = assertPlan(
      planP7ControlCast({
        state: after1,
        actorId: wiz.id,
        spellId: "touch-of-idiocy",
        origin: { kind: "spontaneous", listId: "wizard", slotLevel: 2 },
        targetId: enemyWiz.id,
      }),
    );
    const res2 = resolveP7ControlCast({
      plan: plan2,
      state: after1,
      authoritativeRolls: [
        { rollKey: "touch:e-wiz", value: 16 },
        { rollKey: "effect:e-wiz:idiocy-penalty", value: 3 },
      ],
    });
    expect(res2.ok).toBe(true);
    if (!res2.ok) return;
    expect(res2.outcomes[0]!.abilityPenalty?.penalties.int).toBe(5);
    expect(res2.outcomes[0]!.effectsToRemoveIds?.length).toBe(1);
  });

  it("chill-touch: DANO REAL de FOR pode zerar FOR → paralisado+indefeso (contraste com penalidade); morto-vivo foge apavorado; pool de cargas 1/NC", () => {
    const wiz = makeCombatant({ id: "wiz", spellcasting: "spontaneous", casterLevel: 3, position: { x: 2, y: 2 } });
    const weakGob = makeCombatant({
      id: "weak",
      name: "Goblin Fraco",
      team: "monsters",
      abilities: { str: 2, dex: 12, con: 12, int: 10, wis: 10, cha: 8 },
      hp: 30,
      maxHp: 30,
      position: { x: 3, y: 2 },
    });
    const zombie = makeCombatant({
      id: "zomb",
      name: "Zumbi",
      team: "monsters",
      undead: true,
      creatureType: "Undead",
      position: { x: 2, y: 3 },
    });

    const state = makeState([wiz, weakGob, zombie]);

    // Crítico confirmado contra vivo com FOR 2 => 2d6 energia negativa + 2 DANO REAL de FOR => FOR 0 => paralisado + indefeso!
    const planLiving = assertPlan(
      planP7ControlCast({
        state,
        actorId: wiz.id,
        spellId: "chill-touch",
        origin: { kind: "spontaneous", listId: "wizard", slotLevel: 1 },
        targetId: weakGob.id,
      }),
    );
    const resLiving = resolveP7ControlCast({
      plan: planLiving,
      state,
      authoritativeRolls: [
        { rollKey: "touch:weak", value: 20, natural: 20 },
        { rollKey: "crit-confirm:weak", value: 15 },
        { rollKey: "save:weak", value: 2 },
        { rollKey: "effect:weak:chill-damage", value: 9 },
      ],
    });
    expect(resLiving.ok).toBe(true);
    if (!resLiving.ok) return;
    expect(resLiving.outcomes[0]!.touchCritical).toBe(true);
    expect(resLiving.outcomes[0]!.abilityDamage?.isAbilityDamage).toBe(true);
    expect(resLiving.outcomes[0]!.abilityDamage?.amount).toBe(2);
    expect(resLiving.chillTouchChargePool?.totalTouches).toBe(3);
    expect(resLiving.chillTouchChargePool?.remainingTouches).toBe(2);

    const afterLiving = applyP7ControlResolutionToCombatState(state, resLiving);
    const weakAfter = afterLiving.combatants.find((c) => c.id === "weak")!;
    expect(weakAfter.hp).toBe(21);
    expect(weakAfter.abilityDamage?.str).toBe(2);
    expect(hasCondition(weakAfter, "paralyzed")).toBe(true);
    expect(hasCondition(weakAfter, "helpless")).toBe(true);

    // Ciclo de cargas do pool de toques (cancela ao conjurar outra magia)
    const step2 = consumeChillTouchCharge(resLiving.chillTouchChargePool!);
    expect(step2.consumed).toBe(true);
    expect(step2.nextPool.remainingTouches).toBe(1);
    const cancelled = cancelChillTouchOnOtherSpell(step2.nextPool);
    expect(cancelled.active).toBe(false);
    expect(cancelled.remainingTouches).toBe(0);

    // Morto-vivo: 0 dano, falha em Vontade => apavorado por 1d4 + NC rodadas
    const planUndead = assertPlan(
      planP7ControlCast({
        state,
        actorId: wiz.id,
        spellId: "chill-touch",
        origin: { kind: "spontaneous", listId: "wizard", slotLevel: 1 },
        targetId: zombie.id,
      }),
    );
    const resUndead = resolveP7ControlCast({
      plan: planUndead,
      state,
      authoritativeRolls: [
        { rollKey: "touch:zomb", value: 15 },
        { rollKey: "save:zomb", value: 2 },
        { rollKey: "effect:zomb:undead-panic-d4", value: 3 },
      ],
    });
    expect(resUndead.ok).toBe(true);
    if (!resUndead.ok) return;
    expect(resUndead.outcomes[0]!.hpDamageDealt).toBeUndefined();
    expect(resUndead.outcomes[0]!.conditionsApplied).toEqual(["panicked"]);
    expect(resUndead.outcomes[0]!.effectToApply?.remainingRounds).toBe(6); // 3 + CL 3
  });

  it("enervation: acumula níveis negativos (máx 15h, sem dreno permanente, morte se >= DV) e concede 1d4×5 PV temp a morto-vivo", () => {
    const wiz = makeCombatant({ id: "wiz", spellcasting: "spontaneous", casterLevel: 18, position: { x: 2, y: 2 } });
    const victim = makeCombatant({
      id: "vic",
      name: "Mago 4 DV",
      team: "monsters",
      hitDiceCount: 4,
      hp: 30,
      maxHp: 30,
      negativeLevels: 1,
      preparedEntries: [
        { entryId: "p1", progressionId: "wizard", circle: 2, spellId: "web", domainRestricted: false, spent: false, executable: true },
        { entryId: "p2", progressionId: "wizard", circle: 2, spellId: "invisibility", domainRestricted: false, spent: false, executable: true },
      ],
      position: { x: 5, y: 2 },
    });
    const lich = makeCombatant({
      id: "lich",
      name: "Lich",
      team: "monsters",
      undead: true,
      creatureType: "Undead",
      position: { x: 5, y: 3 },
    });
    const state = makeState([wiz, victim, lich]);

    // Vivo: 1 nível negativo existente + 3 novos = 4 >= 4 DV => morte instantânea, teto 15h, sinaliza escolha de slot
    const planLiving = assertPlan(
      planP7ControlCast({
        state,
        actorId: wiz.id,
        spellId: "enervation",
        origin: { kind: "spontaneous", listId: "wizard", slotLevel: 4 },
        targetId: victim.id,
      }),
    );
    const resLiving = resolveP7ControlCast({
      plan: planLiving,
      state,
      authoritativeRolls: [
        { rollKey: "touch:vic", value: 15 },
        { rollKey: "effect:vic:enervation-neg-levels", value: 3 },
      ],
    });
    expect(resLiving.ok).toBe(true);
    if (!resLiving.ok) return;
    expect(resLiving.outcomes[0]!.negativeLevels?.durationHours).toBe(15); // teto 15h mesmo em NC 18
    expect(resLiving.outcomes[0]!.negativeLevels?.risksPermanentDrain).toBe(false);
    expect(resLiving.outcomes[0]!.negativeLevels?.causesInstantDeath).toBe(true);
    expect(resLiving.outcomes[0]!.negativeLevels?.requiresPlayerSlotChoice).toBe(true);

    const afterLiving = applyP7ControlResolutionToCombatState(state, resLiving);
    expect(hasCondition(afterLiving.combatants.find((c) => c.id === "vic")!, "dead")).toBe(true);

    // Morto-vivo: ganha 1d4 × 5 PV temp por 1h (sem dobrar em nat 20)
    const planLich = assertPlan(
      planP7ControlCast({
        state,
        actorId: wiz.id,
        spellId: "enervation",
        origin: { kind: "spontaneous", listId: "wizard", slotLevel: 4 },
        targetId: lich.id,
      }),
    );
    const resLich = resolveP7ControlCast({
      plan: planLich,
      state,
      authoritativeRolls: [
        { rollKey: "touch:lich", value: 20, natural: 20 },
        { rollKey: "effect:lich:enervation-undead-d4", value: 4 },
      ],
    });
    expect(resLich.ok).toBe(true);
    if (!resLich.ok) return;
    expect(resLich.outcomes[0]!.tempHpGrant?.amount).toBe(20);
    expect(resLich.outcomes[0]!.tempHpGrant?.durationHours).toBe(1);

    const afterLich = applyP7ControlResolutionToCombatState(state, resLich);
    expect(afterLich.combatants.find((c) => c.id === "lich")!.tempHp).toBe(20);
  });
});

describe("Consentimento PvP sobre PCs, TR humano, impedimentos e zero vazamento de inimigo oculto", () => {
  it("bloqueia PvP de controle mental sobre PC de outro jogador sem consentimento/GM; libera com consentimento preservando ownerId e TR humano", () => {
    const pcCaster = makeCombatant({
      id: "pc-1",
      name: "Mago Jogador 1",
      team: "party",
      kind: "pc",
      ownerId: "user-1",
      spellcasting: "spontaneous",
      position: { x: 2, y: 2 },
    });
    const pcOther = makeCombatant({
      id: "pc-2",
      name: "Guerreiro Jogador 2",
      team: "party",
      kind: "pc",
      ownerId: "user-2",
      hitDiceCount: 4,
      position: { x: 4, y: 2 },
    });
    const state = makeState([pcCaster, pcOther]);

    // Sem consentimento => bloqueado fail-closed
    const blocked = preflightP7ControlCast({
      state,
      actorId: pcCaster.id,
      spellId: "hideous-laughter",
      origin: { kind: "spontaneous", listId: "wizard", slotLevel: 2 },
      targetId: pcOther.id,
    });
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.code).toBe("PC_MENTAL_CONTROL_CONSENT_REQUIRED");
      expect(blocked.consumesSlot).toBe(false);
    }

    // Com consentimento explícito => permitido, exige TR humano e preserva ownerId intacto
    const allowedPlan = assertPlan(
      planP7ControlCast({
        state,
        actorId: pcCaster.id,
        spellId: "hideous-laughter",
        origin: { kind: "spontaneous", listId: "wizard", slotLevel: 2 },
        targetId: pcOther.id,
        pcControlConsent: { consentedTargetPcIds: [pcOther.id] },
      }),
    );
    expect(allowedPlan.targets[0]!.requiresHumanPlayerSave).toBe(true);
    expect(allowedPlan.targets[0]!.pcControlPolicy.preservesOriginalOwnerId).toBe(true);

    const res = resolveP7ControlCast({
      plan: allowedPlan,
      state,
      authoritativeRolls: [{ rollKey: "save:pc-2", value: 2 }],
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const next = applyP7ControlResolutionToCombatState(state, res);
    expect(next.combatants.find((c) => c.id === "pc-2")!.ownerId).toBe("user-2");
    // Input state permanece completamente imutável
    expect(state.combatants.find((c) => c.id === "pc-2")!.conditions).toEqual([]);
  });

  it("impede oráculo de inimigo oculto em alvo direto, deep-slumber (orçamento DV redigido) e cone waves-of-fatigue", () => {
    const caster = makeCombatant({
      id: "wiz",
      name: "Mago",
      team: "party",
      kind: "pc",
      ownerId: "user-1",
      spellcasting: "spontaneous",
      casterLevel: 10,
      position: { x: 2, y: 2 },
    });
    const hiddenAssassin = makeCombatant({
      id: "hidden-1",
      name: "Assassino Invisível",
      team: "monsters",
      hitDiceCount: 3,
      spellResistance: 18,
      position: { x: 5, y: 2 },
    });
    const state = makeState([caster, hiddenAssassin]);

    // 1. Alvo direto não percebido retorna erro byte-idêntico a alvo inexistente
    const hiddenDirect = preflightP7ControlCast({
      state,
      actorId: caster.id,
      spellId: "hideous-laughter",
      origin: { kind: "spontaneous", listId: "wizard", slotLevel: 2 },
      targetId: hiddenAssassin.id,
      perception: { perceivedCombatantIds: [caster.id] },
    });
    const missingDirect = preflightP7ControlCast({
      state,
      actorId: caster.id,
      spellId: "hideous-laughter",
      origin: { kind: "spontaneous", listId: "wizard", slotLevel: 2 },
      targetId: "does-not-exist",
      perception: { perceivedCombatantIds: [caster.id] },
    });
    expect(hiddenDirect.ok).toBe(false);
    expect(missingDirect.ok).toBe(false);
    if (!hiddenDirect.ok && !missingDirect.ok) {
      expect(hiddenDirect.reasonPt).toBe(P7_GENERIC_UNPERCEIVED_TARGET_ERROR);
      expect(hiddenDirect.reasonPt).toBe(missingDirect.reasonPt);
    }

    // 2. deep-slumber em área sobre inimigo oculto: host resolve, projeção do jogador omite alvo, rolagens E orçamento de DV!
    const sleepPlan = assertPlan(
      planP7ControlCast({
        state,
        actorId: caster.id,
        spellId: "deep-slumber",
        origin: { kind: "spontaneous", listId: "wizard", slotLevel: 3 },
        destination: { x: 5, y: 2 },
        perception: { perceivedCombatantIds: [caster.id] },
      }),
    );
    expect(sleepPlan.hdAllocationSummary?.includesHiddenTarget).toBe(true);

    const playerPolicy = {
      viewerRole: "player" as const,
      viewerActorId: caster.id,
      viewerPerceivedCombatantIds: [caster.id],
      hideDcFromPlayers: true,
    };
    const playerPlan = projectP7PlanForViewer(sleepPlan, playerPolicy);
    expect(playerPlan.visibleTargetIds).toEqual([]);
    expect(playerPlan.rollRequirements).toEqual([]);
    expect(playerPlan.hasOnlyHiddenPendingRolls).toBe(true);
    expect(playerPlan.hdAllocationSummary).toBeUndefined(); // ZERO vazamento de DV oculto!

    const gmPlan = projectP7PlanForViewer(sleepPlan, { viewerRole: "gm" });
    expect(gmPlan.visibleTargetIds).toEqual(["hidden-1"]);
    expect(gmPlan.hdAllocationSummary?.spentHd).toBe(3);

    // 3. Resolução redigida para jogador vs íntegra para GM
    const sleepRes = resolveP7ControlCast({
      plan: sleepPlan,
      state,
      authoritativeRolls: [
        { rollKey: "sr:hidden-1", value: 12 },
        { rollKey: "save:hidden-1", value: 2 },
      ],
    });
    expect(sleepRes.ok).toBe(true);
    if (!sleepRes.ok) return;

    const playerRes = projectP7ResolutionForViewer(sleepRes, playerPolicy);
    expect(playerRes.outcomes).toEqual([]);
    expect(playerRes.events).toEqual([]);

    const gmRes = projectP7ResolutionForViewer(sleepRes, { viewerRole: "gm" });
    expect(gmRes.outcomes).toHaveLength(1);
    expect(gmRes.outcomes[0]!.targetId).toBe("hidden-1");

    // 4. Cone waves-of-fatigue atingindo apenas inimigo oculto com RM: zero vazamento na visão jogador
    const wavePlan = assertPlan(
      planP7ControlCast({
        state,
        actorId: caster.id,
        spellId: "waves-of-fatigue",
        origin: { kind: "spontaneous", listId: "wizard", slotLevel: 5 },
        destination: { x: 5, y: 2 },
        perception: { perceivedCombatantIds: [caster.id] },
      }),
    );
    const wavePlayerPlan = projectP7PlanForViewer(wavePlan, playerPolicy);
    expect(wavePlayerPlan.visibleTargetIds).toEqual([]);
    expect(wavePlayerPlan.rollRequirements).toEqual([]);
    expect(wavePlayerPlan.hasOnlyHiddenPendingRolls).toBe(true);
  });

  it("valida Surdez 20% miscast, Silêncio, slot exato preparado sem fallback e fingerprint congelado", () => {
    const wiz = makeCombatant({
      id: "wiz",
      conditions: ["deafened"],
      preparedEntries: [
        { entryId: "only-1", progressionId: "wizard", circle: 2, spellId: "hideous-laughter", domainRestricted: false, spent: false, executable: true },
      ],
      position: { x: 2, y: 2 },
    });
    const foe = makeCombatant({ id: "foe", team: "monsters", position: { x: 4, y: 2 } });
    const state = makeState([wiz, foe]);

    // preparedEntryId inválido falha sem fallback legado
    const badEntry = preflightP7ControlCast({
      state,
      actorId: wiz.id,
      spellId: "hideous-laughter",
      origin: { kind: "prepared", preparedEntryId: "wrong-id" },
      targetId: foe.id,
    });
    expect(badEntry.ok).toBe(false);
    if (!badEntry.ok) expect(badEntry.code).toBe("PREPARED_ENTRY_NOT_FOUND");

    // Surdez 20%: rolagem <= 20 perde a magia sem afetar o alvo
    const deafPlan = assertPlan(
      planP7ControlCast({
        state,
        actorId: wiz.id,
        spellId: "hideous-laughter",
        origin: { kind: "prepared", preparedEntryId: "only-1" },
        targetId: foe.id,
      }),
    );
    expect(deafPlan.deafnessMiscastCheckRequired).toBe(true);

    const badFp = resolveP7ControlCast({
      plan: deafPlan,
      state,
      authoritativeRolls: [{ rollKey: "deafness-miscast", value: 15 }],
      expectedReplayFingerprint: "tampered",
    });
    expect(badFp.ok).toBe(false);
    if (!badFp.ok) expect(badFp.code).toBe("FROZEN_PLAN_MISMATCH");

    const miscastRes = resolveP7ControlCast({
      plan: deafPlan,
      state,
      authoritativeRolls: [{ rollKey: "deafness-miscast", value: 15 }],
    });
    expect(miscastRes.ok).toBe(true);
    if (miscastRes.ok) {
      expect(miscastRes.miscastByDeafness).toBe(true);
      expect(miscastRes.outcomes[0]!.status).toBe("miscast");
    }
  });

  it("cobre RM resistida, Proteção contra a Morte em enervation/chill-touch, Mente em Branco, Anyspell, DMM Estender e Silêncio/AMF", () => {
    const druid = makeCombatant({
      id: "drd",
      casterLevel: 5,
      spellAbility: "wis",
      abilities: { str: 10, dex: 12, con: 12, int: 10, wis: 16, cha: 12 },
      feats: ["extend-spell"],
      turnUndeadRemaining: 4,
      preparedEntries: [
        { entryId: "ha-dmm", progressionId: "druid", circle: 2, spellId: "hold-animal", domainRestricted: false, spent: false, executable: true },
      ],
      position: { x: 2, y: 2 },
    });
    const wolfSr = makeCombatant({
      id: "wolf-sr",
      name: "Lobo com RM",
      team: "monsters",
      creatureType: "Animal",
      spellResistance: 22,
      position: { x: 4, y: 2 },
    });
    const wardedTarget = makeCombatant({
      id: "warded",
      team: "monsters",
      deathAndNegativeEnergyImmune: true,
      position: { x: 3, y: 2 },
    });
    const mindBlankTarget = makeCombatant({
      id: "mb-target",
      team: "monsters",
      activeEffects: [
        { id: "mb-1", effectSpecId: "spell:mind-blank", appliedRound: 1, conditions: [] },
      ],
      position: { x: 4, y: 3 },
    });
    const clericAnyspell = makeCombatant({
      id: "clr-any",
      casterLevel: 7,
      spellAbility: "wis",
      abilities: { str: 10, dex: 10, con: 12, int: 12, wis: 18, cha: 12 },
      feats: ["extend-spell"],
      turnUndeadRemaining: 4,
      preparedEntries: [
        {
          entryId: "any-hl",
          progressionId: "cleric",
          circle: 3,
          spellId: "hideous-laughter",
          domainRestricted: true,
          spent: false,
          executable: true,
          viaAnyspell: {
            entryId: "any-hl",
            progressionId: "cleric",
            anyspellSpellId: "anyspell",
            domainSlotCircle: 3,
            arcaneSpellId: "hideous-laughter",
            arcaneSpellNamePt: "Gargalhada Histérica",
            arcaneListId: "wizard",
            arcaneCircle: 2,
            school: "enchantment",
            casterLevel: 7,
            spellAbility: "wis",
            hasSomaticComponent: true,
            componentsLabelPt: "V, G, M",
            sourceItemId: "scroll-hl",
            sourceKind: "scroll",
            sourceLabel: "Pergaminho de Gargalhada Histérica",
            preparationMinutes: 15,
            preparedAt: "2026-12-27T16:00:00.000Z",
            isArcane: true,
            dmmEligible: false,
            requiresManualAdjudication: false,
          },
        },
      ],
      position: { x: 2, y: 3 },
    });

    const state = makeState([druid, wolfSr, wardedTarget, mindBlankTarget, clericAnyspell]);

    // DMM Estender em hold-animal dobra duração (5 -> 10 rodadas) e cobra 2 Expulsar; RM 22 resiste
    const dmmPlan = assertPlan(
      planP7ControlCast({
        state,
        actorId: druid.id,
        spellId: "hold-animal",
        origin: {
          kind: "prepared",
          preparedEntryId: "ha-dmm",
          metamagic: { featId: "extend-spell", paidWithDmm: true },
        },
        targetId: wolfSr.id,
      }),
    );
    expect(dmmPlan.durationSchedule.durationRounds).toBe(10);
    expect(dmmPlan.slotDebit.turnUndeadCost).toBe(2);
    const srRes = resolveP7ControlCast({
      plan: dmmPlan,
      state,
      authoritativeRolls: [{ rollKey: "sr:wolf-sr", value: 5 }], // 5 + CL 5 = 10 < 22
    });
    expect(srRes.ok && srRes.outcomes[0]!.status).toBe("resisted-sr");

    // Anyspell bloqueia DMM mas permite conjuração arcana normal; Mente em Branco bloqueia hideous-laughter
    const anyspellDmmFail = preflightP7ControlCast({
      state,
      actorId: clericAnyspell.id,
      spellId: "hideous-laughter",
      origin: {
        kind: "anyspell",
        preparedEntryId: "any-hl",
        metamagic: { featId: "extend-spell", paidWithDmm: true },
      },
      targetId: mindBlankTarget.id,
    });
    expect(anyspellDmmFail.ok).toBe(false);

    const mbPlan = assertPlan(
      planP7ControlCast({
        state,
        actorId: clericAnyspell.id,
        spellId: "hideous-laughter",
        origin: { kind: "anyspell", preparedEntryId: "any-hl" },
        targetId: mindBlankTarget.id,
      }),
    );
    expect(mbPlan.targets[0]!.immunity.code).toBe("mind-blank");

    // Soulfire / Death Ward bloqueia enervation e chill-touch
    const wiz = makeCombatant({ id: "w", spellcasting: "spontaneous", position: { x: 2, y: 2 } });
    const dwState = makeState([wiz, wardedTarget]);
    const enervPlan = assertPlan(
      planP7ControlCast({
        state: dwState,
        actorId: wiz.id,
        spellId: "enervation",
        origin: { kind: "spontaneous", listId: "wizard", slotLevel: 4 },
        targetId: wardedTarget.id,
      }),
    );
    expect(enervPlan.targets[0]!.immunity.code).toBe("death-ward-negative-energy");

    const chillPlan = assertPlan(
      planP7ControlCast({
        state: dwState,
        actorId: wiz.id,
        spellId: "chill-touch",
        origin: { kind: "spontaneous", listId: "wizard", slotLevel: 1 },
        targetId: wardedTarget.id,
      }),
    );
    expect(chillPlan.targets[0]!.immunity.code).toBe("death-ward-negative-energy");

    // Silêncio bloqueia conjuração verbal antes de gastar slot
    const silencedState: CombatState = {
      ...dwState,
      zones: [
        {
          id: "sil-1",
          kind: "silence",
          cells: ["2,2"],
          expiresRound: 10,
          sourceActorId: "warded",
        },
      ],
    };
    const silFail = preflightP7ControlCast({
      state: silencedState,
      actorId: wiz.id,
      spellId: "enervation",
      origin: { kind: "spontaneous", listId: "wizard", slotLevel: 4 },
      targetId: wardedTarget.id,
    });
    expect(silFail.ok).toBe(false);
    if (!silFail.ok) expect(silFail.code).toBe("CASTING_IMPEDED_SILENCE");
  });
});
