import { describe, it, expect, vi } from "vitest";
import { makeCombatant } from "@/lib/rules/combat/factory";
import {
  applyVerifiedSnaEngineHostAction,
  currentActor,
  isConfirmedSnaEnginePilotProposal,
  prepareVerifiedSnaEngineBoundary,
  prepareVerifiedSnaEngineEncounterClose,
  prepareVerifiedSnaEngineSystemTransition,
  type SnaCanonicalEngineHost,
} from "@/lib/rules/combat/engine";
import { arenaPayload } from "@/lib/server/arena-payload";
import { settleVictory } from "@/lib/game/arena-session";
import { getMonster } from "@/lib/data/srd/monsters";
import { isSpellRuntimeExecutable } from "@/lib/rules/spells/runtime-contract";
import type { CharacterBuild, CombatAction, CombatState, Combatant } from "@/lib/rules/types";
import { chooseVerifiedSnaAutomaticAction } from "./engine-pilot-ai";
import { getSummonHostRow } from "./state-reducer";
import {
  isTemporarySummonIdentity,
  persistentRewardMonsters,
  persistentRewardRecipients,
  stripPrivateSummonFields,
} from "./state-projection";
import type { SummonHostLocator, SummonHostRecord } from "./host-lifecycle";
import type { LockedSummonCastRecord } from "./cast-transaction";
import {
  canCasterDismissActiveSummon,
  isConfirmedP3bEngineProposal,
  prepareVerifiedP3bCountRoll,
  prepareVerifiedP3bEngineCompletion,
  prepareVerifiedP3bEngineDismiss,
  prepareVerifiedP3bEngineStart,
  type P3bCanonicalEngineHost,
} from "./p3b-engine-adapter";

const cells = Array.from({ length: 14 }, (_, y) => Array.from({ length: 14 }, (_, x) => `${x},${y}`)).flat();
const ns = "223e4567-e89b-42d3-a456-426614174000";

function makeHarness(caster: Combatant, enemy: Combatant, opts: { seed?: number; deityAlignment?: Combatant["alignment"]; divineNoDeity?: boolean; spontaneousKnown?: boolean } = {}) {
  const state: CombatState = {
    seed: opts.seed ?? 17,
    rngState: opts.seed ?? 17,
    round: 1,
    turnIndex: 0,
    initiative: [
      { id: caster.id, total: 20, dex: caster.abilities.dex },
      { id: enemy.id, total: 10, dex: enemy.abilities.dex },
    ],
    combatants: [caster, enemy],
    map: { width: 14, height: 14, walls: [] },
    log: [],
    actionLog: [],
    status: "active",
  };
  const r: SummonHostRecord = {
    sessionId: "s-p3b",
    encounterId: "e-p3b",
    revision: 1,
    state,
    casterTurn: 1,
    actorAuthorized: true,
    systemTransitionAuthorized: true,
    lease: { id: "lease-p3b", actorId: caster.id, controllerId: "owner", active: true },
    row: null,
  };
  let boundary: LockedSummonCastRecord["boundary"] = "normal-turn";
  let focusValid = true;
  const loc = (): SummonHostLocator => ({
    sessionId: "s-p3b",
    encounterId: "e-p3b",
    actionId: "cast-p3b",
    actorId: caster.id,
    expectedRevision: r.revision,
  });
  const p3bHost: P3bCanonicalEngineHost = {
    readLocked: () => ({
      record: r,
      boundary,
      visibilityPolicy: "host-full-disclosure",
      authorityValid: true,
      reservedActorNamespace: ns,
    }),
    verifySummonSourceAndFocus: () =>
      focusValid
        ? {
            focusOrComponentsVerified: true,
            ...(opts.deityAlignment ? { deityAlignment: opts.deityAlignment } : {}),
            ...(opts.divineNoDeity ? { divineNoDeity: true } : {}),
            ...(opts.spontaneousKnown ? { spontaneousSpellKnown: true } : {}),
          }
        : null,
    inspectGeometry: () => ({
      knownCells: cells,
      drySupportedCells: cells,
      environmentVerified: true,
      placementSupported: true,
      brightLightingVerified: true,
    }),
  };
  const engineHost: SnaCanonicalEngineHost = {
    readLocked: p3bHost.readLocked,
    verifyDruidFocusAndOrigin: () => null,
    inspectGeometry: p3bHost.inspectGeometry,
  };

  const commit = (p: ReturnType<typeof prepareVerifiedP3bEngineStart> | ReturnType<typeof applyVerifiedSnaEngineHostAction>) => {
    expect(p).not.toBeNull();
    if (!p) throw Error("expected verified proposal");
    expect(isConfirmedP3bEngineProposal(p) || isConfirmedSnaEnginePilotProposal(p)).toBe(true);
    expect(p.expectedRevision).toBe(r.revision);
    r.state = JSON.parse(JSON.stringify(p.state));
    r.revision = p.nextRevision;
    r.casterTurn = r.state.round;
    r.row = getSummonHostRow(r.state, loc());
    expect(r.state.initiative.map((i) => i.id)).toEqual([caster.id, enemy.id]);
    expect(persistentRewardMonsters(r.state).map((c) => c.id)).toEqual([enemy.id]);
  };
  const action = (a: CombatAction) => commit(applyVerifiedSnaEngineHostAction(r.state, loc(), engineHost, a));
  const end = () => action({ type: "end-turn", actorId: currentActor(r.state).id });
  const tickBoundary = () => commit(prepareVerifiedSnaEngineBoundary(r.state, loc(), engineHost));
  const systemTransition = () => commit(prepareVerifiedSnaEngineSystemTransition(r.state, loc(), engineHost));

  return {
    r,
    loc,
    p3bHost,
    engineHost,
    commit,
    action,
    end,
    tickBoundary,
    systemTransition,
    setBoundary: (b: typeof boundary) => {
      boundary = b;
    },
    setFocus: (v: boolean) => {
      focusValid = v;
    },
    caster: () => r.state.combatants.find((c) => c.id === caster.id)!,
    enemy: () => r.state.combatants.find((c) => c.id === enemy.id)!,
    summons: () => r.state.combatants.filter((c) => c.temporarySummon),
  };
}

describe("P3B isolated engine adapter integrated with canonical combat engine", () => {
  it("Summon Monster I (Cleric NB -> Celestial Dog): legal alignment, SRD Celestial template, anchored subturn, attack, expiry, zero XP/loot/leaks", () => {
    expect(isSpellRuntimeExecutable("summon-monster-i")).toBe(false);
    const cleric = makeCombatant({
      id: "cleric",
      name: "Clérigo QA",
      ownerId: "owner",
      team: "party",
      kind: "pc",
      position: { x: 2, y: 2 },
      abilities: { str: 12, dex: 10, con: 14, int: 10, wis: 18, cha: 12 },
      hp: 40,
      bab: 2,
      attacks: [],
      casterLevel: 2,
      spellcasting: "prepared",
      spellAbility: "wis",
    });
    cleric.alignment = "NB";
    cleric.preparedEntries = [
      { entryId: "cleric-sm1", spellId: "summon-monster-i", progressionId: "cleric", circle: 1, spent: false, executable: false, domainRestricted: false },
    ];
    cleric.casterProgressions = [
      { listId: "cleric", labelPt: "Clérigo", caster: "divine", casting: "prepared", spellAbility: "wis", casterLevel: 2, effectiveTableLevel: 2, maxUnlockedCircle: 1, baseSlotsPerDay: [4, 2] },
    ];
    const enemy = makeCombatant({
      id: "foe",
      name: "Goblin QA",
      team: "monsters",
      position: { x: 4, y: 2 },
      abilities: { str: 10, dex: 12, con: 10, int: 10, wis: 10, cha: 8 },
      hp: 60,
      bab: 1,
      attacks: [{ id: "club", name: "Clava", kind: "melee", damage: "1d4", damageType: "bludgeoning", critRange: 20, critMultiplier: 2, rangeIncrement: 0, reachFeet: 5, attackBonus: 1, damageBonus: 0 }],
    });

    enemy.alignment = "LM";
    const h = makeHarness(cleric, enemy, { deityAlignment: "NB" });

    // Good cleric cannot cast Fiendish (evil descriptor) creature!
    expect(
      prepareVerifiedP3bEngineStart(
        h.r.state,
        { ...h.loc(), spellId: "summon-monster-i", spellSource: "cleric", optionKey: "fiendish-dire-rat", optionTier: 1, preparedEntryId: "cleric-sm1", allowVerifiedTemplates: true },
        h.p3bHost,
      ),
    ).toBeNull();
    // Without allowVerifiedTemplates, celestial option stays manual.
    expect(
      prepareVerifiedP3bEngineStart(
        h.r.state,
        { ...h.loc(), spellId: "summon-monster-i", spellSource: "cleric", optionKey: "celestial-dog", optionTier: 1, preparedEntryId: "cleric-sm1", allowVerifiedTemplates: false },
        h.p3bHost,
      ),
    ).toBeNull();

    // Legal Celestial Dog start.
    const spy = vi.spyOn(Math, "random");
    const started = prepareVerifiedP3bEngineStart(
      h.r.state,
      { ...h.loc(), spellId: "summon-monster-i", spellSource: "cleric", optionKey: "celestial-dog", optionTier: 1, preparedEntryId: "cleric-sm1", allowVerifiedTemplates: true },
      h.p3bHost,
    );
    h.commit(started);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();

    expect(h.caster().preparedEntries![0]!.spent).toBe(true);
    expect(h.caster().pendingSpellCast).toMatchObject({ summonHostPilot: true, spellId: "summon-monster-i", spellLevel: 1 });
    expect(h.summons()).toHaveLength(0);

    // Advance 1 full round through REAL engine.ts!
    h.end();
    h.end();
    expect(h.r.state.round).toBe(2);
    expect(h.r.state.temporarySummonsHost?.enginePilot?.pendingBoundary).toMatchObject({ round: 2, turnIndex: 0, kind: "pre-turn" });
    h.setBoundary("before-anchor");

    // Complete with 1 legal cell adjacent to enemy.
    h.commit(prepareVerifiedP3bEngineCompletion(h.r.state, { ...h.loc(), positions: [{ x: 3, y: 2 }] }, h.p3bHost));
    expect(h.summons()).toHaveLength(1);
    const dog = h.summons()[0]!;
    expect(dog).toMatchObject({
      name: "Cão celestial",
      templateId: "dog",
      creatureType: "Magical Beast",
      alignment: "LB",
      damageResistances: { acid: 5, cold: 5, electricity: 5 },
      spellResistance: 6,
      temporarySummon: { appliedTemplate: "celestial", awardsXP: false, dropsLoot: false, initiativeRoll: false, companion: false, globalCharacter: false },
    });
    expect(dog.abilities.int).toBe(3);
    expect(dog.ownerId).toBeUndefined();
    const smiteOccurrence=dog.temporarySummon!.occurrenceId;
    const smite=()=>h.r.state.temporarySummonsHost?.occurrences[smiteOccurrence]?.templateSmites?.[dog.id];
    expect(smite()).toMatchObject({template:"celestial",hitDice:1,remaining:1});


    // Begin Celestial Dog subturn and run canonical AI attack!
    h.tickBoundary();
    expect(currentActor(h.r.state).id).toBe(dog.id);
    const chosen = chooseVerifiedSnaAutomaticAction(h.r.state, h.loc(), h.engineHost);
    expect(chosen).toMatchObject({ actorId: dog.id, targetId: "foe" });
    expect(chosen?.type).toBe("attack");
    // Two sealed proposals from the same RNG and authenticated snapshot.
    // The comparison fixture represents an already-spent daily use.
    const beforeSmite=structuredClone(h.r.state);
    const beforeLedger=h.r.state.temporarySummonsHost!;
    const beforeOccurrence=beforeLedger.occurrences[smiteOccurrence]!;
    h.r.state.temporarySummonsHost={...beforeLedger,occurrences:{...beforeLedger.occurrences,[smiteOccurrence]:{
      ...beforeOccurrence,templateSmites:{...beforeOccurrence.templateSmites,[dog.id]:{...smite()!,remaining:0,spentAttemptId:"previous-valid-attempt"}}
    }}};
    const withoutSmite=applyVerifiedSnaEngineHostAction(h.r.state,h.loc(),h.engineHost,chosen!);
    expect(withoutSmite).not.toBeNull();
    h.r.state=beforeSmite;
    h.action(chosen!);
    const hpWithout=withoutSmite!.state.combatants.find(c=>c.id==="foe")!.hp;
    // The deterministic attack is a successful non-critical delivery; only
    // the static HD bonus differs, through the canonical damage/DR path.
    expect(h.enemy().hp).toBe(hpWithout-1);
    expect(smite()).toMatchObject({remaining:0});
    expect(h.r.state.log.filter(e=>e.actorId===dog.id&&e.tag==="summon-template-smite")).toHaveLength(1);
    expect(JSON.stringify(stripPrivateSummonFields(h.r.state))).not.toContain("templateSmites");
    expect(h.r.state.log.some((e) => e.actorId === dog.id && ["attack", "hit", "miss", "damage"].includes(e.type))).toBe(true);
    h.end();
    // Returns to Cleric's normal turn on round 2 without extra initiative!
    expect(currentActor(h.r.state).id).toBe("cleric");
    expect(h.r.state.round).toBe(2);

    // Privacy & reward checks.
    const view = arenaPayload(
      { id: "a", title: "QA", mode: "pvp", stage: 1, seed: 1, combat: h.r.state, settledStage: 0, builds: [], version: 1, updatedAt: new Date(), trades: [] } as unknown as Parameters<typeof arenaPayload>[0],
      "owner",
    );
    expect(JSON.stringify(view.combat)).not.toContain("temporarySummon");
    expect(JSON.stringify(stripPrivateSummonFields(h.r.state))).not.toContain("temporarySummonsHost");

    const build: CharacterBuild = { id: "cleric", name: "Clérigo QA", raceId: "human", classId: "cleric", level: 2, alignment: "NB", baseScores: { str: 12, dex: 10, con: 14, int: 10, wis: 18, cha: 12 }, skillRanks: {}, feats: [], weaponId: "quarterstaff", armorId: null, shieldId: null, spells: [], xp: 1000 };
    expect(persistentRewardRecipients(h.r.state, [build, { ...build, id: dog.id }])).toEqual([build]);
    const victoryState = structuredClone(h.r.state);
    victoryState.status = "party_won";
    expect(settleVictory([build, { ...build, id: dog.id }], victoryState)).toEqual(
      settleVictory([build], { ...victoryState, combatants: victoryState.combatants.filter((c) => !c.temporarySummon) }),
    );

    // Round 3: dog acts again; Round 4: expires before caster turn (CL 2 -> expiresBeforeCasterTurn = 4).
    h.end();
    h.end();
    h.setBoundary("before-anchor");
    expect(h.r.state.round).toBe(3);
    h.tickBoundary();
    expect(currentActor(h.r.state).id).toBe(dog.id);
    h.end();
    expect(currentActor(h.r.state).id).toBe("cleric");
    h.end();
    h.end();
    h.setBoundary("before-anchor");
    expect(h.r.state.round).toBe(4);
    h.systemTransition();
    expect(h.summons()).toHaveLength(0);
    expect(isTemporarySummonIdentity(h.r.state, dog.id)).toBe(true);
    h.tickBoundary();
    expect(currentActor(h.r.state).id).toBe("cleric");
  });

  it("Summon Monster II (Sorcerer spontaneous 1d3 Fiendish Dire Rats): ASF block, authoritative 1d3 roll, multi-creature sequential subturns, individual death, and (D) dismissal", () => {
    const sorc = makeCombatant({
      id: "sorc",
      name: "Feiticeiro QA",
      ownerId: "owner",
      team: "party",
      kind: "pc",
      position: { x: 2, y: 2 },
      abilities: { str: 8, dex: 14, con: 12, int: 10, wis: 10, cha: 18 },
      hp: 35,
      bab: 2,
      attacks: [],
      casterLevel: 5,
      spellcasting: "spontaneous",
      spellAbility: "cha",
    });
    sorc.alignment = "CN";
    sorc.arcaneSpellFailurePercent = 15; // armored -> blocked before debit!
    sorc.spellSlots = [
      { level: 1, remaining: 6, max: 6 },
      { level: 2, remaining: 4, max: 4 },
    ];
    sorc.casterProgressions = [
      { listId: "sorcerer", labelPt: "Feiticeiro", caster: "arcane", casting: "spontaneous", spellAbility: "cha", casterLevel: 5, effectiveTableLevel: 5, maxUnlockedCircle: 2, baseSlotsPerDay: [6, 6, 4] },
    ];
    const enemy = makeCombatant({
      id: "ogre-qa",
      name: "Inimigo QA",
      team: "monsters",
      position: { x: 6, y: 2 },
      abilities: { str: 16, dex: 10, con: 14, int: 8, wis: 10, cha: 8 },
      hp: 80,
      bab: 20,
      attacks: [{ id: "greatclub", name: "Tacape", kind: "melee", damage: "1d10", damageType: "bludgeoning", critRange: 20, critMultiplier: 2, rangeIncrement: 0, reachFeet: 5, attackBonus: 20, damageBonus: 20 }],
    });

    // Pick a deterministic seed where 1d3 rolls >= 2 so multi-creature scheduling is exercised!
    let chosenSeed = 1;
    for (let s = 1; s < 50; s++) {
      const probe = makeHarness(structuredClone(sorc), structuredClone(enemy), { seed: s, spontaneousKnown: true });
      probe.caster().arcaneSpellFailurePercent = 0;
      const p = prepareVerifiedP3bEngineStart(
        probe.r.state,
        { ...probe.loc(), spellId: "summon-monster-ii", spellSource: "sorcerer", optionKey: "fiendish-dire-rat", optionTier: 1, spontaneousCircle: 2, allowVerifiedTemplates: true },
        probe.p3bHost,
      );
      probe.commit(p);
      probe.end();
      probe.end();
      probe.setBoundary("before-anchor");
      const rolled = prepareVerifiedP3bCountRoll(probe.r.state, probe.loc(), probe.p3bHost);
      if (rolled && rolled.state.temporarySummonsHost?.enginePilot?.countRoll && rolled.state.temporarySummonsHost.enginePilot.countRoll.count >= 2) {
        chosenSeed = s;
        break;
      }
    }

    const h = makeHarness(sorc, enemy, { seed: chosenSeed, spontaneousKnown: true });
    // ASF > 0 refuses without spending slot.
    expect(
      prepareVerifiedP3bEngineStart(
        h.r.state,
        { ...h.loc(), spellId: "summon-monster-ii", spellSource: "sorcerer", optionKey: "fiendish-dire-rat", optionTier: 1, spontaneousCircle: 2, allowVerifiedTemplates: true },
        h.p3bHost,
      ),
    ).toBeNull();
    expect(h.caster().spellSlots.find((s) => s.level === 2)?.remaining).toBe(4);

    // Clear ASF and start spontaneous cast.
    h.caster().arcaneSpellFailurePercent = 0;
    h.commit(
      prepareVerifiedP3bEngineStart(
        h.r.state,
        { ...h.loc(), spellId: "summon-monster-ii", spellSource: "sorcerer", optionKey: "fiendish-dire-rat", optionTier: 1, spontaneousCircle: 2, allowVerifiedTemplates: true },
        h.p3bHost,
      ),
    );
    expect(h.caster().spellSlots.find((s) => s.level === 2)?.remaining).toBe(3);
    expect(h.r.state.temporarySummonsHost?.enginePilot?.multiCreatureEnabled).toBe(true);

    // Advance to round 2 anchor.
    h.end();
    h.end();
    h.setBoundary("before-anchor");
    expect(h.r.state.round).toBe(2);

    // Cannot complete before authoritative count roll!
    expect(prepareVerifiedP3bEngineCompletion(h.r.state, { ...h.loc(), positions: [{ x: 3, y: 2 }, { x: 4, y: 2 }] }, h.p3bHost)).toBeNull();

    // Authoritative 1d3 roll on host.
    h.commit(prepareVerifiedP3bCountRoll(h.r.state, h.loc(), h.p3bHost));
    const countRoll = h.r.state.temporarySummonsHost!.enginePilot!.countRoll!;
    expect(countRoll.count).toBeGreaterThanOrEqual(2);
    expect(countRoll.count).toBeLessThanOrEqual(3);
    // Idempotent replay does not re-roll!
    const replayRoll = prepareVerifiedP3bCountRoll(h.r.state, h.loc(), h.p3bHost);
    expect(replayRoll).toMatchObject({ noOpReplay: true, nextRevision: h.r.revision });

    // Reject positions > 30 ft apart!
    const tooFar = Array.from({ length: countRoll.count }, (_, i) => (i === 0 ? { x: 0, y: 2 } : { x: 7 + i, y: 2 }));
    expect(prepareVerifiedP3bEngineCompletion(h.r.state, { ...h.loc(), positions: tooFar }, h.p3bHost)).toBeNull();

    // Place all N fiendish dire rats within 30 ft of each other and close range (35 ft).
    const validPositions = Array.from({ length: countRoll.count }, (_, i) => ({ x: 5, y: 1 + i }));
    h.commit(prepareVerifiedP3bEngineCompletion(h.r.state, { ...h.loc(), positions: validPositions }, h.p3bHost));
    expect(h.summons()).toHaveLength(countRoll.count);
    for (const rat of h.summons()) {
      expect(rat).toMatchObject({
        name: "Rato atroz infernal",
        creatureType: "Magical Beast",
        alignment: "LM",
        damageResistances: { cold: 5, fire: 5 },
        spellResistance: 6,
        temporarySummon: { appliedTemplate: "fiendish", awardsXP: false, dropsLoot: false },
      });
      expect(rat.abilities.int).toBe(3);
    }

    // Sequential subturns on Sorcerer's anchor!
    const ratIds = h.summons().map((s) => s.id);
    for (const ratId of ratIds) {
      h.setBoundary("before-anchor");
      h.tickBoundary();
      expect(currentActor(h.r.state).id).toBe(ratId);
      const act = chooseVerifiedSnaAutomaticAction(h.r.state, h.loc(), h.engineHost);
      expect(act).not.toBeNull();
      if (act && act.type !== "end-turn") h.action(act);
      if (currentActor(h.r.state).id === ratId) h.end();
    }
    // After ALL summoned rats finish, Sorcerer gets their normal turn once on round 2!
    expect(currentActor(h.r.state).id).toBe("sorc");
    expect(h.r.state.round).toBe(2);
    expect(h.r.state.initiative.map((i) => i.id)).toEqual(["sorc", "ogre-qa"]);

    // Sorcerer ends turn, enemy slays rat #0!
    h.end();
    expect(currentActor(h.r.state).id).toBe("ogre-qa");
    h.action({ type: "attack", actorId: "ogre-qa", attackId: "greatclub", targetId: ratIds[0]! });
    expect(h.r.state.combatants.find((c) => c.id === ratIds[0]!)!.hp).toBeLessThanOrEqual(0);
    expect(h.r.state.temporarySummonsHost?.enginePilot?.pendingBoundary).toMatchObject({ kind: "mid-turn" });
    h.setBoundary("before-anchor");
    h.systemTransition();
    // Only slain rat removed; surviving sibling(s) stay active!
    expect(h.r.state.combatants.some((c) => c.id === ratIds[0]!)).toBe(false);
    expect(h.summons()).toHaveLength(countRoll.count - 1);
    h.tickBoundary();
    expect(currentActor(h.r.state).id).toBe("ogre-qa");
    h.end();

    // Round 3: surviving rat(s) act, then Sorcerer voluntarily dismisses (D) with standard action!
    const survivingIds = h.summons().map((s) => s.id);
    expect(survivingIds.length).toBeGreaterThanOrEqual(1);
    for (const id of survivingIds) {
      h.setBoundary("before-anchor");
      h.tickBoundary();
      expect(currentActor(h.r.state).id).toBe(id);
      h.end();
    }
    expect(currentActor(h.r.state).id).toBe("sorc");
    expect(canCasterDismissActiveSummon(h.r.state, "sorc", "owner")).toBe(true);
    h.setBoundary("normal-turn");
    h.commit(prepareVerifiedP3bEngineDismiss(h.r.state, h.loc(), h.p3bHost));
    expect(h.summons()).toHaveLength(0);
    expect(h.caster().usedStandard).toBe(true);
    expect(h.caster().spellSlots.find((s) => s.level === 2)?.remaining).toBe(3); // no refund!
    expect(h.r.state.temporarySummonsHost?.enginePilot).toBeUndefined();
    for (const id of ratIds) expect(isTemporarySummonIdentity(h.r.state, id)).toBe(true);
  });

  it("Summon Nature's Ally II (Druid spontaneous conversion -> 1d3 Wolves): real concentration DC 10+dmg+2 failure settles without rolling 1d3 or refunding slot; Elemental direct option works", () => {
    const druid = makeCombatant({
      id: "druid",
      name: "Druida QA",
      ownerId: "owner",
      team: "party",
      kind: "pc",
      position: { x: 2, y: 2 },
      abilities: { str: 10, dex: 12, con: 10, int: 10, wis: 18, cha: 10 },
      hp: 100,
      bab: 3,
      attacks: [],
      casterLevel: 3,
      spellcasting: "prepared",
      spellAbility: "wis",
    });
    druid.alignment = "N";
    druid.concentration = 0;
    druid.preparedEntries = [
      { entryId: "prep-barkskin", spellId: "barkskin", progressionId: "druid", circle: 2, spent: false, executable: true, domainRestricted: false },
      { entryId: "prep-sna2", spellId: "summon-natures-ally-ii", progressionId: "druid", circle: 2, spent: false, executable: false, domainRestricted: false },
    ];
    druid.casterProgressions = [
      { listId: "druid", labelPt: "Druida", caster: "divine", casting: "prepared", spellAbility: "wis", casterLevel: 3, effectiveTableLevel: 3, maxUnlockedCircle: 2, baseSlotsPerDay: [4, 3, 2] },
    ];
    const enemy = makeCombatant({
      id: "foe",
      name: "Bruto QA",
      team: "monsters",
      position: { x: 4, y: 2 },
      abilities: { str: 14, dex: 10, con: 12, int: 10, wis: 10, cha: 10 },
      hp: 80,
      bab: 30,
      attacks: [{ id: "axe", name: "Machado", kind: "melee", damage: "1d8", damageType: "slashing", critRange: 20, critMultiplier: 3, rangeIncrement: 0, reachFeet: 5, attackBonus: 30, damageBonus: 30 }],
    });

    // Scenario A: Druid spontaneously converts prepared Barkskin (circle 2) into SNA II (1d3 wolves), takes heavy hit -> concentration fails with DC 10+dmg+2 -> no 1d3 roll, no wolf, barkskin remains spent!
    const hFail = makeHarness(structuredClone(druid), structuredClone(enemy), { divineNoDeity: true });
    hFail.commit(
      prepareVerifiedP3bEngineStart(
        hFail.r.state,
        {
          ...hFail.loc(),
          spellId: "summon-natures-ally-ii",
          spellSource: "druid",
          optionKey: "wolf",
          optionTier: 1,
          preparedEntryId: "prep-barkskin",
          spontaneousConversion: "druid-sna",
        },
        hFail.p3bHost,
      ),
    );
    expect(hFail.caster().preparedEntries!.find((e) => e.entryId === "prep-barkskin")!.spent).toBe(true);
    expect(hFail.caster().pendingSpellCast).toMatchObject({ summonHostPilot: true, spellId: "summon-natures-ally-ii", spellLevel: 2 });
    hFail.end();
    hFail.action({ type: "move", actorId: "foe", path: [{ x: 4, y: 2 }, { x: 3, y: 2 }] });
    hFail.action({ type: "attack", actorId: "foe", attackId: "axe", targetId: "druid" });
    const concLog = hFail.r.state.log.find((e) => e.type === "concentration" && e.actorId === "druid");
    expect(concLog).toBeDefined();
    expect(concLog!.dc).toBeGreaterThanOrEqual(10 + 30 + 2);
    expect(hFail.caster().pendingSpellCast).toBeUndefined();
    hFail.setBoundary("before-anchor");
    // Cannot roll 1d3 after failed concentration!
    expect(prepareVerifiedP3bCountRoll(hFail.r.state, hFail.loc(), hFail.p3bHost)).toBeNull();
    hFail.systemTransition();
    expect(hFail.summons()).toHaveLength(0);
    expect(hFail.caster().preparedEntries!.find((e) => e.entryId === "prep-barkskin")!.spent).toBe(true);

    // Scenario B: Direct Elemental (Fire Elemental Small) via SNA II + clean encounter close!
    const hElem = makeHarness(structuredClone(druid), structuredClone(enemy), { divineNoDeity: true });
    hElem.commit(
      prepareVerifiedP3bEngineStart(
        hElem.r.state,
        { ...hElem.loc(), spellId: "summon-natures-ally-ii", spellSource: "druid", optionKey: "fire-elemental-small", optionTier: 2, preparedEntryId: "prep-sna2" },
        hElem.p3bHost,
      ),
    );
    hElem.end();
    hElem.end();
    hElem.setBoundary("before-anchor");
    hElem.commit(prepareVerifiedP3bEngineCompletion(hElem.r.state, { ...hElem.loc(), positions: [{ x: 3, y: 2 }] }, hElem.p3bHost));
    expect(hElem.summons()).toHaveLength(1);
    expect(hElem.summons()[0]).toMatchObject({
      templateId: "fire-elemental-small",
      name: getMonster("fire-elemental-small").name,
      hp: getMonster("fire-elemental-small").hp,
    });
    hElem.tickBoundary();
    expect(currentActor(hElem.r.state).id).toBe(hElem.summons()[0]!.id);
    // Clean encounter close releases enginePilot and removes elemental without fake victory.
    hElem.setBoundary("encounter-ended");
    hElem.commit(prepareVerifiedSnaEngineEncounterClose(hElem.r.state, hElem.loc(), hElem.engineHost));
    expect(hElem.summons()).toHaveLength(0);
    expect(hElem.r.state.temporarySummonsHost?.enginePilot).toBeUndefined();
    expect(hElem.r.state.status).toBe("active");
  });
});
