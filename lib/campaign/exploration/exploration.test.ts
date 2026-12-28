import { describe, expect, test } from "vitest";
import { summarizeBuild } from "@/lib/game/build-character";
import { DEFAULT_CAMPAIGN_SETTINGS, DIFFICULTIES } from "../adaptive";
import {
  advanceJourneyEncounter,
  advanceJourneyScene,
  chooseJourneyOption,
  journeyProgress,
  journeyStage,
  skipOptionalEncounter,
} from "../journey";
import { buildPilotRoster } from "../party";
import {
  configureCampaign,
  createInitialCampaignSave,
  finishChapterScreen,
  openChapterIntro,
  parseCampaignSave,
  restartChapterFromCheckpoint,
  returnToCampaignOverview,
  startChapterCombat,
  updateActiveCombat,
} from "../storage";
import type { CampaignSaveV1 } from "../types";
import { FIRST_CHAPTER_ID } from "../valdoria";
import {
  applyExplorationOutcome,
  BASIC_ARROW_TRAP,
  resolveExplorationTrap,
  closeExpiredSignals,
  computeActionDc,
  confirmPerception,
  confirmPerceptionAssisted,
  emitPerceptionSignal,
  getActivePerceptionSignalView,
  getEligibleActions,
  getExplorationContext,
  getExplorationJournal,
  getExplorationTarget,
  getPerceptionSignal,
  openExplorationTarget,
  parseExplorationState,
  reportNoticed,
  resolveExplorationCheck,
  resolvePerceptionSkill,
  signalOccurrenceId,
} from "./index";

const CH2 = "ch02-moinho-abandonado";
const CH3 = "ch03-minas-de-cobre";
const CH4 = "ch04-cripta-sem-descanso";

const reload = (save: CampaignSaveV1) => parseCampaignSave(JSON.stringify(save)).save;

function win(save: CampaignSaveV1): CampaignSaveV1 {
  return updateActiveCombat(save, {
    ...save.activeCombat!,
    status: "party_won",
    combatants: save.activeCombat!.combatants.map((c) =>
      c.team === "monsters" ? { ...c, hp: 0, conditions: ["dead"] } : c,
    ),
  });
}

function lose(save: CampaignSaveV1): CampaignSaveV1 {
  return updateActiveCombat(save, { ...save.activeCombat!, status: "party_lost" });
}

function saveAfterCh1(adaptive = false): CampaignSaveV1 {
  let s = createInitialCampaignSave(undefined, "2026-12-22T12:00:00.000Z");
  if (adaptive) {
    s = configureCampaign(
      s,
      { ...DEFAULT_CAMPAIGN_SETTINGS, difficulty: "adventurer", startingLevel: 1 },
      "2026-12-22T12:00:01.000Z",
    );
  }
  s = startChapterCombat(s, FIRST_CHAPTER_ID, "2026-12-22T12:00:02.000Z");
  s = win(s);
  return finishChapterScreen(s, "2026-12-22T12:00:03.000Z");
}

function saveAtMillInvestigate(): CampaignSaveV1 {
  let s = saveAfterCh1(true);
  s = openChapterIntro(s, CH2);
  s = advanceJourneyScene(s); // mill-ambush
  s = startChapterCombat(s);
  s = advanceJourneyEncounter(win(s)); // mill-investigate
  return s;
}

function saveAtCh3Arrival(): CampaignSaveV1 {
  let s = saveAtMillInvestigate();
  s = advanceJourneyScene(s); // mara-choice
  s = chooseJourneyOption(s, "decline"); // mill-boss
  s = finishChapterScreen(advanceJourneyEncounter(win(startChapterCombat(s))));
  return openChapterIntro(s, CH3); // copper-arrival
}

function saveAtCh3Ronda(): CampaignSaveV1 {
  let s = saveAtCh3Arrival();
  s = advanceJourneyScene(s); // copper-patrol
  s = advanceJourneyEncounter(win(startChapterCombat(s))); // copper-parley
  return chooseJourneyOption(s, "force"); // copper-ronda
}

function saveAtCh4Riddle(): CampaignSaveV1 {
  let s = saveAtCh3Arrival();
  s = advanceJourneyScene(s); // copper-patrol
  s = advanceJourneyEncounter(win(startChapterCombat(s))); // copper-parley
  s = chooseJourneyOption(s, "truce"); // copper-safe-passage
  s = advanceJourneyScene(s); // copper-guardian
  s = finishChapterScreen(advanceJourneyEncounter(win(startChapterCombat(s))));
  s = openChapterIntro(s, CH4); // crypt-arrival
  s = advanceJourneyScene(s); // crypt-skeletons
  s = advanceJourneyEncounter(win(startChapterCombat(s))); // crypt-archive
  s = advanceJourneyScene(s); // crypt-choice
  s = chooseJourneyOption(s, "leave-names"); // crypt-hunter
  return advanceJourneyEncounter(win(startChapterCombat(s))); // crypt-riddle
}

function findSeedForRoll(
  save: CampaignSaveV1,
  targetId: string,
  actionId: string,
  characterId: string,
  predicate: (d20: number, success: boolean) => boolean,
): number {
  for (let seed = 1; seed <= 5000; seed += 1) {
    const next = resolveExplorationCheck(
      save,
      { targetId, actionId, characterId, seed },
      "2026-12-22T12:10:00.000Z",
    );
    const target = getExplorationTarget(targetId)!;
    const key = target.attemptPolicy === "once-per-party" ? "party" : characterId;
    const roll = next.exploration?.targets[targetId]?.rolls[key];
    if (roll && predicate(roll.d20, roll.success)) return seed;
  }
  throw new Error(`Não encontrou seed compatível para ${targetId}/${actionId}`);
}

describe("Armadilha de flecha SRD 3.5",()=>{
  const rng = (...values:number[]) => { let i=0; return {next:()=>{if(i>=values.length) throw new Error("Rolagem inesperada");return values[i++]!;},state:()=>i}; };
  test("ataque normal 1/20, crítico confirmado, sem Reflexos/Evasão, preserva recursos do herói",()=>{
    const party=buildPilotRoster(6),hero=party.find(h=>h.classId==="rogue")!;
    const save=createInitialCampaignSave(party);
    save.partyVitals={[hero.id]:{currentHp:30,conditions:[],updatedAt:"2026-12-26T12:00:00Z",dailyClassResources:{greaterTurningSpent:2},spentPreparedEntryIds:["test-slot"],abilityDamage:{str:2}}};
    const before=structuredClone(save);
    const miss=resolveExplorationTrap(save,BASIC_ARROW_TRAP,hero,rng(0));
    expect(miss.resolution.outcomes[0]).toMatchObject({attack:{hit:false,critical:false,trapSenseBonus:2},damageDealt:0,check:{natural:1,status:"fail"}});
    expect(miss.resolution.baseDamage).toBe(0);
    const critical=resolveExplorationTrap(save,BASIC_ARROW_TRAP,hero,rng(.99,.99,.99,.99,.99));
    const outcome=critical.resolution.outcomes[0]!;
    expect(outcome).toMatchObject({attack:{hit:true,critical:true,confirmation:{value:20}},check:{natural:20,kind:"special",subkind:"trap-attack"}});
    expect(outcome.check.saveType).toBeUndefined();
    expect(outcome.evasionApplied).toBeUndefined();
    expect(critical.resolution.baseDamage).toBe(18);
    expect(critical.partyVitals[hero.id]).toMatchObject({dailyClassResources:{greaterTurningSpent:2},spentPreparedEntryIds:["test-slot"],abilityDamage:{str:2}});
    expect(save).toEqual(before); // resolve puro; sem alteração no snapshot de entrada
    const falseCrit=resolveExplorationTrap(save,BASIC_ARROW_TRAP,hero,rng(.99,0,.99));
    expect(falseCrit.resolution.outcomes[0]).toMatchObject({attack:{hit:true,critical:false},damageDealt:6});
    save.partyVitals[hero.id]!.tempHp=6;
    const absorbed=resolveExplorationTrap(save,BASIC_ARROW_TRAP,hero,rng(.99,0,.99));
    expect(absorbed.resolution.outcomes[0]?.damageDealt).toBe(0);
    expect(absorbed.partyVitals[hero.id]?.tempHp).toBe(0);
  });
  test("ação real da cripta dispara por falha grave, persiste rolagem e não permite repetir",()=>{
    let s=saveAtCh3Arrival();
    s=advanceJourneyScene(s);
    s=advanceJourneyEncounter(win(startChapterCombat(s)));
    s=chooseJourneyOption(s,"truce");
    s=advanceJourneyScene(s);
    s=finishChapterScreen(advanceJourneyEncounter(win(startChapterCombat(s))));
    s=openChapterIntro(s,CH4);
    const hero=s.party.find(h=>h.classId==="rogue")!;
    expect(getExplorationContext(s).targets.some(t=>t.id==="crypt-arrow-trap")).toBe(true);
    const targetId="crypt-arrow-trap",actionId="disable-crypt-arrow-trap";
    let result:CampaignSaveV1|undefined;
    for(let seed=1;seed<=500;seed++) {
      const next=resolveExplorationCheck(s,{targetId,actionId,characterId:hero.id,seed});
      if(next.exploration?.targets[targetId]?.rolls.party?.trapResolution){result=next;break;}
    }
    expect(result).toBeDefined();
    const incapable=structuredClone(s);
    incapable.partyVitals={...(incapable.partyVitals??{}),[hero.id]:{currentHp:0,conditions:["disabled"],updatedAt:"2026-12-26T12:00:00Z"}};
    expect(getEligibleActions(incapable,targetId,hero.id)[0]?.allowed).toBe(false);
    expect(resolveExplorationCheck(incapable,{targetId,actionId,characterId:hero.id,seed:2})).toBe(incapable);
    const restored=reload(result!);
    const trap=restored.exploration?.targets[targetId]?.rolls.party?.trapResolution;
    expect(trap?.outcomes[0]?.attack).toBeDefined();
    expect(restored.partyVitals?.[hero.id]?.currentHp).toBe(trap?.outcomes[0]?.hpAfter);
    expect(resolveExplorationCheck(restored,{targetId,actionId,characterId:hero.id,seed:1})).toBe(restored);
    const fight=startChapterCombat(advanceJourneyScene(restored));
    expect(fight.activeCombat?.combatants.find(c=>c.id===hero.id)?.hp).toBe(trap?.outcomes[0]?.hpAfter);
  });
});

describe("Exploration engine — core rules, guards, and persistence", () => {
  test("uses real summarizeBuild skill total, freezes DC, and follows d20 rules without auto-1/20", () => {
    const base = saveAfterCh1(true);
    const milo = base.party.find((h) => h.classId === "rogue")!;
    const expectedSearch = summarizeBuild(milo).skills.find((s) => s.id === "search")!.total;

    // 1) Natural 20 can STILL fail when DC > 20 + bonus
    const hardParty = base.party.map((h) => ({
      ...h,
      baseScores: { str: 10, dex: 10, con: 10, int: 8, wis: 8, cha: 8 },
      skillRanks: {},
      feats: [],
      level: 20,
    }));
    const hardSave: CampaignSaveV1 = {
      ...base,
      settings: { version: 1, difficulty: "nightmare", startingLevel: 20 },
      party: hardParty,
    };
    const lowIntHero = hardParty[0]!;
    const lowSearchBonus = summarizeBuild(lowIntHero).skills.find((s) => s.id === "search")!.total;
    expect(lowSearchBonus).toBeLessThan(0);
    const seedNat20 = findSeedForRoll(
      hardSave,
      "caravan-wagon-marks",
      "inspect-caravan-seal",
      lowIntHero.id,
      (d20) => d20 === 20,
    );
    const nat20Result = resolveExplorationCheck(
      hardSave,
      {
        targetId: "caravan-wagon-marks",
        actionId: "inspect-caravan-seal",
        characterId: lowIntHero.id,
        seed: seedNat20,
      },
      "2026-12-22T12:10:00.000Z",
    );
    const nat20Roll = nat20Result.exploration!.targets["caravan-wagon-marks"]!.rolls[lowIntHero.id]!;
    expect(nat20Roll.d20).toBe(20);
    expect(nat20Roll.bonus).toBe(lowSearchBonus);
    expect(nat20Roll.total).toBe(20 + lowSearchBonus);
    expect(nat20Roll.dc).toBeGreaterThan(nat20Roll.total);
    expect(nat20Roll.success).toBe(false);

    // 2) Natural 1 can STILL succeed when 1 + bonus >= DC
    const expertHero = {
      ...milo,
      level: 10,
      skillRanks: { ...milo.skillRanks, search: 13 },
      feats: ["investigator", "skill-focus"],
      skillFocusId: "search",
    };
    const easySave: CampaignSaveV1 = {
      ...base,
      settings: { version: 1, difficulty: "explorer", startingLevel: 1 },
      party: [expertHero, ...base.party.slice(1)],
    };
    const seedNat1 = findSeedForRoll(
      easySave,
      "caravan-wagon-marks",
      "inspect-caravan-seal",
      expertHero.id,
      (d20) => d20 === 1,
    );
    const nat1Result = resolveExplorationCheck(
      easySave,
      {
        targetId: "caravan-wagon-marks",
        actionId: "inspect-caravan-seal",
        characterId: expertHero.id,
        seed: seedNat1,
      },
      "2026-12-22T12:10:00.000Z",
    );
    const nat1Roll = nat1Result.exploration!.targets["caravan-wagon-marks"]!.rolls[expertHero.id]!;
    expect(nat1Roll.d20).toBe(1);
    expect(nat1Roll.bonus).toBe(summarizeBuild(expertHero).skills.find((s) => s.id === "search")!.total);
    expect(nat1Roll.total).toBeGreaterThanOrEqual(nat1Roll.dc);
    expect(nat1Roll.success).toBe(true);

    // 3) DC snapshot freezes on first open even if settings/level change later
    const opened = openExplorationTarget(base, "caravan-wagon-marks", 42);
    const frozenDc = opened.exploration!.targets["caravan-wagon-marks"]!.dcSnapshot["inspect-caravan-seal"]!;
    const mutatedDifficulty: CampaignSaveV1 = {
      ...opened,
      settings: { version: 1, difficulty: "nightmare", startingLevel: 1 },
    };
    const rolled = resolveExplorationCheck(mutatedDifficulty, {
      targetId: "caravan-wagon-marks",
      actionId: "inspect-caravan-seal",
      characterId: milo.id,
    });
    const roll = rolled.exploration!.targets["caravan-wagon-marks"]!.rolls[milo.id]!;
    expect(roll.dc).toBe(frozenDc);
    expect(roll.bonus).toBe(expectedSearch);
  });

  test("enforces context guards, no combat exploration, and identical neutral output with or without hidden secrets", () => {
    // Active combat blocks all exploration
    const inCombat = startChapterCombat(createInitialCampaignSave(), FIRST_CHAPTER_ID);
    expect(getExplorationContext(inCombat).location).toBeNull();
    expect(getExplorationContext(inCombat).targets).toEqual([]);
    expect(
      resolveExplorationCheck(inCombat, {
        targetId: "caravan-wagon-marks",
        actionId: "inspect-caravan-seal",
        characterId: inCombat.party[0]!.id,
      }),
    ).toBe(inCombat);

    // Scene with NO hidden secrets (mara-choice) vs scene WITH locked hidden secret (crypt-riddle)
    const maraChoice = advanceJourneyScene(saveAtMillInvestigate());
    expect(journeyStage(maraChoice)?.id).toBe("mara-choice");
    const cryptRiddle = saveAtCh4Riddle();
    expect(journeyStage(cryptRiddle)?.id).toBe("crypt-riddle");

    const maraCtx = getExplorationContext(maraChoice);
    const cryptCtx = getExplorationContext(cryptRiddle);
    expect(maraCtx.targets).toEqual([]);
    expect(cryptCtx.targets).toEqual([]);
    expect(maraCtx.pendingRouteTargetId).toBeNull();
    expect(cryptCtx.pendingRouteTargetId).toBeNull();

    // Hidden target cannot be rolled before unlock
    expect(
      resolveExplorationCheck(cryptRiddle, {
        targetId: "crypt-inscription-alcove",
        actionId: "spot-crypt-grooves",
        characterId: cryptRiddle.party[0]!.id,
      }),
    ).toBe(cryptRiddle);

    // Non-party hero, unknown target, unknown action, wrong scene all return save untouched
    const ch1Done = saveAfterCh1(true);
    expect(
      resolveExplorationCheck(ch1Done, {
        targetId: "mill-cargo-traces",
        actionId: "spot-mill-scrape",
        characterId: ch1Done.party[0]!.id,
      }),
    ).toBe(ch1Done);
    expect(
      resolveExplorationCheck(ch1Done, {
        targetId: "caravan-wagon-marks",
        actionId: "inspect-caravan-seal",
        characterId: "ghost-hero",
      }),
    ).toBe(ch1Done);
    expect(
      resolveExplorationCheck(ch1Done, {
        targetId: "caravan-wagon-marks",
        actionId: "nonexistent-action",
        characterId: ch1Done.party[0]!.id,
      }),
    ).toBe(ch1Done);
  });

  test("attempt policy prevents same-hero skill switching/reloading while allowing another hero until resolved", () => {
    const ch1Done = saveAfterCh1(true);
    const heroA = ch1Done.party[0]!;
    const heroB = ch1Done.party[1]!;

    // Pick a seed where heroA fails search
    const failSeed = findSeedForRoll(
      ch1Done,
      "caravan-wagon-marks",
      "inspect-caravan-seal",
      heroA.id,
      (_d20, success) => !success,
    );
    const afterFailA = resolveExplorationCheck(ch1Done, {
      targetId: "caravan-wagon-marks",
      actionId: "inspect-caravan-seal",
      characterId: heroA.id,
      seed: failSeed,
    });
    expect(afterFailA.exploration!.targets["caravan-wagon-marks"]!.resolved).toBe(false);

    // Hero A CANNOT retry by switching to another skill (spot) or reloading
    const reloaded = reload(afterFailA);
    const switchedAttempt = resolveExplorationCheck(reloaded, {
      targetId: "caravan-wagon-marks",
      actionId: "spot-wagon-tracks",
      characterId: heroA.id,
    });
    expect(switchedAttempt).toBe(reloaded);
    expect(switchedAttempt.revision).toBe(reloaded.revision);

    // Hero B CAN attempt while unresolved
    const eligB = getEligibleActions(reloaded, "caravan-wagon-marks", heroB.id);
    expect(eligB.some((a) => a.allowed)).toBe(true);

    // Pick a fresh save where heroA succeeds -> target closes and heroB can no longer roll
    const winSeed = findSeedForRoll(
      ch1Done,
      "caravan-wagon-marks",
      "inspect-caravan-seal",
      heroA.id,
      (_d20, success) => success,
    );
    const afterWinA = resolveExplorationCheck(ch1Done, {
      targetId: "caravan-wagon-marks",
      actionId: "inspect-caravan-seal",
      characterId: heroA.id,
      seed: winSeed,
    });
    expect(afterWinA.exploration!.targets["caravan-wagon-marks"]!.resolved).toBe(true);
    expect(afterWinA.exploration!.targets["caravan-wagon-marks"]!.resolvedEventIds).toContain(
      "caravan-copper-mark-found",
    );
    expect(
      resolveExplorationCheck(afterWinA, {
        targetId: "caravan-wagon-marks",
        actionId: "spot-wagon-tracks",
        characterId: heroB.id,
      }),
    ).toBe(afterWinA);
  });

  test("preserves legacy V1 saves and recovers cleanly from malformed exploration payloads without losing progress", () => {
    const legacy = saveAfterCh1(false);
    expect(legacy.exploration).toBeUndefined();
    const restoredLegacy = parseCampaignSave(JSON.stringify(legacy));
    expect(restoredLegacy.source).toBe("restored");
    expect(restoredLegacy.save.exploration).toBeUndefined();
    expect(restoredLegacy.save.completedChapterIds).toEqual([FIRST_CHAPTER_ID]);

    // Corrupted exploration payload + prototype pollution + tampered roll/route
    const tampered = {
      ...legacy,
      exploration: {
        version: 1,
        campaignSeed: 12345,
        targets: {
          __proto__: { evil: true },
          "unknown-target": { targetId: "unknown-target" },
          "caravan-wagon-marks": {
            targetId: "caravan-wagon-marks",
            chapterId: FIRST_CHAPTER_ID,
            stageId: "ch01-complete",
            version: 1,
            dcSnapshot: { "inspect-caravan-seal": 13 },
            rolls: {
              [legacy.party[0]!.id]: {
                targetId: "caravan-wagon-marks",
                targetVersion: 1,
                actionId: "inspect-caravan-seal",
                skillId: "search",
                characterId: legacy.party[0]!.id,
                characterName: legacy.party[0]!.name,
                seed: 99,
                d20: 99, // INVALID d20 > 20 -> must be discarded
                bonus: 2,
                total: 101,
                dc: 13,
                success: true,
                rolledAt: "2026-12-22T12:10:00.000Z",
                difficulty: "adventurer",
              },
            },
            resolved: true,
            resolvedEventIds: ["caravan-copper-mark-found", "forged-event"],
          },
          "copper-ronda-outpost": {
            targetId: "copper-ronda-outpost",
            chapterId: CH3,
            stageId: "copper-ronda",
            version: 1,
            dcSnapshot: {},
            rolls: {}, // Forged route with NO roll -> must be discarded!
            resolved: true,
            resolvedEventIds: [],
            route: {
              kind: "avoid",
              encounterId: "valdoria-ch03-ronda",
              eventId: "copper-ronda-bluff-succeeded",
              confirmLabel: "Passar sem combate",
              applied: false,
            },
          },
        },
      },
    };
    const parsed = parseCampaignSave(JSON.stringify(tampered));
    expect(parsed.save.completedChapterIds).toEqual([FIRST_CHAPTER_ID]);
    expect(parsed.save.claimedRewards).toEqual(legacy.claimedRewards);
    expect(parsed.save.exploration?.targets["unknown-target"]).toBeUndefined();
    expect(parsed.save.exploration?.targets["copper-ronda-outpost"]).toBeUndefined();
    const cleanCaravan = parsed.save.exploration?.targets["caravan-wagon-marks"];
    expect(Object.keys(cleanCaravan?.rolls ?? {})).toHaveLength(0);
    expect(cleanCaravan?.resolvedEventIds).toEqual(["caravan-copper-mark-found"]);

    // Totally malformed root returns undefined cleanly
    expect(parseExplorationState("not-an-object")).toBeUndefined();
    expect(parseExplorationState({ version: 99, campaignSeed: 1, targets: {} })).toBeUndefined();
  });

  test("Ch3 copper-ronda social Bluff success avoids ONLY optional ronda with zero XP/loot and survives reload", () => {
    const atRonda = saveAtCh3Ronda();
    expect(journeyStage(atRonda)?.id).toBe("copper-ronda");
    const partyBefore = structuredClone(atRonda.party);
    const rewardsBefore = structuredClone(journeyProgress(atRonda)!.rewards);

    const hero = atRonda.party[0]!;
    const winSeed = findSeedForRoll(
      atRonda,
      "copper-ronda-outpost",
      "bluff-ronda",
      hero.id,
      (_d20, success) => success,
    );

    const rolled = resolveExplorationCheck(
      atRonda,
      {
        targetId: "copper-ronda-outpost",
        actionId: "bluff-ronda",
        characterId: hero.id,
        seed: winSeed,
      },
      "2026-12-22T12:20:00.000Z",
    );

    // Once-per-party: second hero CANNOT attempt another social skill
    const secondHero = atRonda.party[1]!;
    expect(
      resolveExplorationCheck(rolled, {
        targetId: "copper-ronda-outpost",
        actionId: "diplomacy-ronda",
        characterId: secondHero.id,
      }),
    ).toBe(rolled);

    // Pending social route blocks bypassing via skipOptionalEncounter or startChapterCombat directly
    expect(skipOptionalEncounter(rolled)).toBe(rolled);
    expect(startChapterCombat(rolled, CH3)).toBe(rolled);

    // Reloading or going to hub preserves pending social outcome without trapping user
    const reloaded = reload(returnToCampaignOverview(rolled));
    const resumed = openChapterIntro(reloaded, CH3);
    expect(getExplorationContext(resumed).pendingRouteTargetId).toBe("copper-ronda-outpost");

    // Apply outcome -> moves safely to copper-retreat, zero XP/loot/attempts, persists social event
    const applied = reload(applyExplorationOutcome(resumed, { targetId: "copper-ronda-outpost" }));
    expect(journeyStage(applied)?.id).toBe("copper-retreat");
    expect(journeyProgress(applied)!.events).toContain("copper-ronda-bluff-succeeded");
    expect(journeyProgress(applied)!.events).toContain("copper-ronda-retreated");
    expect(journeyProgress(applied)!.encounterAttempts["valdoria-ch03-ronda"]).toBeUndefined();
    expect(journeyProgress(applied)!.rewards).toEqual(rewardsBefore);
    expect(applied.party).toEqual(partyBefore);

    // Idempotent re-application changes nothing
    expect(applyExplorationOutcome(applied, { targetId: "copper-ronda-outpost" })).toBe(applied);

    // Required boss (Guardião Kobold) still cannot be skipped and completes chapter normally
    const atGuardian = advanceJourneyScene(applied);
    expect(journeyStage(atGuardian)?.id).toBe("copper-guardian");
    expect(getExplorationContext(atGuardian).targets).toEqual([]);
    const finished = finishChapterScreen(
      advanceJourneyEncounter(win(startChapterCombat(atGuardian))),
    );
    expect(finished.completedChapterIds).toContain(CH3);
  });

  test("Ch3 copper-ronda social failure launches real combat checkpoint and prevents Bluff retry after defeat", () => {
    const atRonda = saveAtCh3Ronda();
    const hero = atRonda.party[0]!;
    const failSeed = findSeedForRoll(
      atRonda,
      "copper-ronda-outpost",
      "bluff-ronda",
      hero.id,
      (_d20, success) => !success,
    );

    const failed = resolveExplorationCheck(atRonda, {
      targetId: "copper-ronda-outpost",
      actionId: "bluff-ronda",
      characterId: hero.id,
      seed: failSeed,
    });
    expect(failed.exploration!.targets["copper-ronda-outpost"]!.route?.kind).toBe("encounter");

    // Confirming failure starts the real ronda encounter
    const inRondaCombat = applyExplorationOutcome(failed, { targetId: "copper-ronda-outpost" });
    expect(inRondaCombat.phase).toBe("combat");
    expect(inRondaCombat.checkpoint?.encounterId).toBe("valdoria-ch03-ronda");
    expect(journeyProgress(inRondaCombat)!.encounterAttempts["valdoria-ch03-ronda"]).toBe(1);

    // Defeat allows normal retry or retreat, never retrying Bluff
    const lost = lose(inRondaCombat);
    const retried = restartChapterFromCheckpoint(lost);
    expect(retried.phase).toBe("combat");
    expect(journeyProgress(retried)!.encounterAttempts["valdoria-ch03-ronda"]).toBe(2);

    const retreated = reload(skipOptionalEncounter(lost));
    expect(journeyStage(retreated)?.id).toBe("copper-retreat");
    expect(journeyProgress(retreated)!.events).toContain("copper-ronda-retreated");
  });

  test("calibration matrix scales DCs monotonically across levels 1/3/10/20 × party sizes 1/4/6 × 4 difficulties", () => {
    const target = getExplorationTarget("caravan-wagon-marks")!;
    const action = target.actions[0]!;

    for (const level of [1, 3, 10, 20]) {
      for (const size of [1, 4, 6]) {
        const party = buildPilotRoster(level).slice(0, size);
        const dcs = DIFFICULTIES.map((diff) => {
          const save = {
            ...createInitialCampaignSave(party),
            settings: { version: 1 as const, difficulty: diff.id, startingLevel: level },
          };
          return computeActionDc(action, save);
        });
        expect(dcs).toEqual([...dcs].sort((a, b) => a - b));
        expect(dcs[0]!).toBeGreaterThanOrEqual(5);
        expect(dcs[dcs.length - 1]!).toBeLessThanOrEqual(30);
      }
    }

    // Level tier increases monotonically from Lv1 to Lv20
    const levelDcs = [1, 3, 10, 20].map((level) =>
      computeActionDc(action, {
        ...createInitialCampaignSave(buildPilotRoster(level).slice(0, 4)),
        settings: { version: 1, difficulty: "adventurer", startingLevel: level },
      }),
    );
    expect(levelDcs).toEqual([13, 13, 17, 19]);
  });
});

describe("Perception signals (§14) — anti-spam, stable quiz, assisted mode, and multi-observer", () => {
  test("20 clicks outside open signal produce no roll, no XP, and no secret leak", () => {
    let state = saveAtCh4Riddle();
    const initialRevision = state.revision;
    for (let i = 0; i < 20; i += 1) {
      state = reportNoticed(state, { occurrenceId: "sig:crypt-inscription-glint:v1" }, 1000 + i * 50);
    }
    expect(state.revision).toBe(initialRevision);
    expect(getExplorationContext(state).targets).toEqual([]);
  });

  test("emits signal once, persists deterministic 4-option shuffle across reload, blocks second chance on wrong option", () => {
    const base = saveAtCh3Arrival();
    const spec = getPerceptionSignal("mine-metal-echo")!;
    const occId = signalOccurrenceId(spec);

    const emitted = emitPerceptionSignal(base, spec.id, 1000, "2026-12-22T12:30:00.000Z", 9001);
    expect(emitted.exploration?.signals?.[occId]?.status).toBe("open");
    // Re-emitting is strictly idempotent
    expect(emitPerceptionSignal(emitted, spec.id, 2000)).toBe(emitted);

    const noticed = reportNoticed(emitted, { occurrenceId: occId }, 2500);
    const view1 = getActivePerceptionSignalView(noticed)!;
    expect(view1.observer?.status).toBe("noticed");
    expect(view1.observer?.options).toHaveLength(4);
    expect((view1 as unknown as Record<string, unknown>).correctOptionId).toBeUndefined();

    // Reload preserves exact option order without reshuffling
    const reloaded = reload(noticed);
    const viewAfterReload = getActivePerceptionSignalView(reloaded)!;
    expect(viewAfterReload.observer?.options).toEqual(view1.observer?.options);

    // Picking wrong option marks not-confirmed with no retry and no target unlock
    const wrongOption = spec.confirmation.options.find(
      (opt) => opt.id !== spec.confirmation.correctOptionId,
    )!;
    const failed = confirmPerception(reloaded, { occurrenceId: occId, optionId: wrongOption.id }, 4000);
    expect(getActivePerceptionSignalView(failed)?.observer?.status).toBe("not-confirmed");
    expect(getExplorationContext(failed).targets.some((t) => t.id === spec.targetId)).toBe(false);
    // Cannot retry with correct option after failing
    expect(
      confirmPerception(
        failed,
        { occurrenceId: occId, optionId: spec.confirmation.correctOptionId },
        4500,
      ),
    ).toBe(failed);
  });

  test("confirming stimulus alone does not roll d20; assisted mode unlocks trained and untrained checks cleanly", () => {
    const atRiddle = saveAtCh4Riddle();
    const spec = getPerceptionSignal("crypt-inscription-glint")!;
    const occId = signalOccurrenceId(spec);

    // Before confirmation: target is hidden
    const emitted = emitPerceptionSignal(atRiddle, spec.id, 1000, undefined, 777);
    expect(getExplorationContext(emitted).targets).toEqual([]);

    // Assisted confirmation works without quiz even after timed notice window closed
    const closed = closeExpiredSignals(emitted, 40_000);
    expect(getActivePerceptionSignalView(closed)?.status).toBe("closed");

    const confirmed = confirmPerceptionAssisted(closed, { occurrenceId: occId }, 41_000);
    expect(getActivePerceptionSignalView(confirmed)?.observer?.status).toBe("confirmed");
    expect(getActivePerceptionSignalView(confirmed)?.observer?.confirmationMethod).toBe("assisted");

    // Confirmation alone NEVER produces a d20 roll or discovery
    expect(getExplorationJournal(confirmed)).toEqual([]);
    expect(confirmed.exploration?.targets[spec.targetId]).toBeUndefined();

    // Target is now visible, and trained-only skill enforces "Requer graduação"
    const ctx = getExplorationContext(confirmed);
    expect(ctx.targets.map((t) => t.id)).toEqual(["crypt-inscription-alcove"]);

    const fighter = confirmed.party.find((h) => h.classId === "fighter")!;
    const wizard = confirmed.party.find((h) => h.classId === "wizard")!;
    const fighterActions = getEligibleActions(confirmed, spec.targetId, fighter.id);
    const wizardActions = getEligibleActions(confirmed, spec.targetId, wizard.id);

    expect(fighterActions.find((a) => a.actionId === "spellcraft-crypt-seal")?.allowed).toBe(false);
    expect(fighterActions.find((a) => a.actionId === "spellcraft-crypt-seal")?.reason).toBe(
      "Requer graduação",
    );
    expect(fighterActions.find((a) => a.actionId === "spot-crypt-grooves")?.allowed).toBe(true);
    expect(wizardActions.find((a) => a.actionId === "spellcraft-crypt-seal")?.allowed).toBe(true);

    // Resolving via signal skill records the roll and links rollRef
    const resolved = resolvePerceptionSkill(confirmed, {
      occurrenceId: occId,
      actorId: wizard.id,
      actionId: "spellcraft-crypt-seal",
    });
    const occAfter = resolved.exploration!.signals![occId]!;
    expect(occAfter.observers["local-player"]?.status).toBe("resolved");
    expect(occAfter.observers["local-player"]?.rollRef).toBe(`crypt-inscription-alcove:${wizard.id}`);
    expect(getExplorationJournal(resolved)).toHaveLength(1);
  });

  test("multi-observer independence: Alice and Bob confirm separately, both roll, shared discovery deduped once", () => {
    const base = saveAtCh4Riddle();
    const spec = getPerceptionSignal("crypt-inscription-glint")!;
    const occId = signalOccurrenceId(spec);
    const wizard = base.party.find((h) => h.classId === "wizard")!;
    const cleric = base.party.find((h) => h.classId === "cleric")!;

    // Give both high ranks so both succeed deterministically on any d20 >= 1
    const buffedBase: CampaignSaveV1 = {
      ...base,
      party: base.party.map((h) =>
        h.id === wizard.id || h.id === cleric.id
          ? { ...h, skillRanks: { ...h.skillRanks, spot: 15, knowledge: 15 } }
          : h,
      ),
    };

    let s = emitPerceptionSignal(buffedBase, spec.id, 1000, undefined, 321);
    s = reportNoticed(s, { occurrenceId: occId, participantId: "alice" }, 2000);
    s = reportNoticed(s, { occurrenceId: occId, participantId: "bob" }, 2500);

    // Alice confirms first -> Bob STILL does not see unlocked target before Bob confirms
    s = confirmPerception(
      s,
      { occurrenceId: occId, optionId: spec.confirmation.correctOptionId, participantId: "alice" },
      3000,
    );
    expect(getExplorationContext(s, "alice").targets.map((t) => t.id)).toEqual([spec.targetId]);
    expect(getExplorationContext(s, "bob").targets).toEqual([]);

    // Bob confirms independently; notice window expires -> both confirmed observers STILL finish rolling
    s = confirmPerception(
      s,
      { occurrenceId: occId, optionId: spec.confirmation.correctOptionId, participantId: "bob" },
      4000,
    );
    s = closeExpiredSignals(s, 30_000);
    expect(s.exploration!.signals![occId]!.status).toBe("closed");
    expect(s.exploration!.signals![occId]!.observers.alice?.status).toBe("confirmed");
    expect(s.exploration!.signals![occId]!.observers.bob?.status).toBe("confirmed");

    // Alice rolls with wizard and succeeds
    s = resolvePerceptionSkill(s, {
      occurrenceId: occId,
      actorId: wizard.id,
      actionId: "spot-crypt-grooves",
      participantId: "alice",
    });
    // Bob rolls independently with cleric and succeeds too
    s = resolvePerceptionSkill(s, {
      occurrenceId: occId,
      actorId: cleric.id,
      actionId: "spot-crypt-grooves",
      participantId: "bob",
    });

    const record = s.exploration!.targets[spec.targetId]!;
    expect(Object.keys(record.rolls)).toEqual([wizard.id, cleric.id]);
    // Shared event is strictly deduplicated once
    expect(record.resolvedEventIds).toEqual(["crypt-rune-hint"]);
    expect(
      journeyProgress(s)!.events.filter((event) => event === "crypt-rune-hint"),
    ).toHaveLength(1);
    expect(s.exploration!.signals![occId]!.sharedEffectApplied).toBe(true);
  });
});

test("P8 Find Traps: preparo Story, duração, bônus apenas Search de armadilha, slot e P3 congelados",async()=>{
  const {executeOutOfCombatAction,listHeroOutOfCombatOptions}=await import("../out-of-combat");
  const {generateCharacter}=await import("@/lib/game/generate-character");
  const {requestExplorationCheck}=await import("./index");
  const {advanceHeroVitalsGameTime}=await import("@/lib/game/gm-campaign/engine");
  let s=saveAtCh3Arrival();
  s=advanceJourneyScene(s);
  s=advanceJourneyEncounter(win(startChapterCombat(s)));
  s=chooseJourneyOption(s,"truce");
  s=advanceJourneyScene(s);
  s=finishChapterScreen(advanceJourneyEncounter(win(startChapterCombat(s))));
  s=openChapterIntro(s,CH4);
  const base=generateCharacter({level:13,classId:"cleric",seed:1313});
  const hero={...base,id:"p8-cleric",name:"Clérigo sintético",grimoire:{preparedSpells:{"cleric:2":["find-traps","find-traps"]},revision:1}};
  s={...s,party:[hero],partyVitals:{}};
  const target="crypt-stair-trap", action="search-crypt-stair-trap";
  const before=getEligibleActions(s,target,hero.id).find(a=>a.actionId===action)!;
  const beforeDisable=getEligibleActions(s,target,hero.id).find(a=>a.actionId==="disable-crypt-stair-trap")!;
  const opt=listHeroOutOfCombatOptions(s,hero.id)!.spells.find(a=>a.spellId==="find-traps")!;
  expect(opt).toBeDefined();
  expect(opt.eligibleTargetIds).toEqual([hero.id]);
  const oldTime=s.journeyClock?.elapsedSeconds??0;
  s=executeOutOfCombatAction(s,{kind:"cast",actorId:hero.id,targetId:hero.id,spellId:"find-traps",preparedEntryId:opt.preparedEntryId}).save;
  expect(s.partyVitals![hero.id]!.spentPreparedEntryIds).toContain(opt.preparedEntryId);
  expect(s.journeyClock?.elapsedSeconds).toBe(oldTime+6);
  const eff=s.partyVitals![hero.id]!.activeEffects!.find(e=>e.effectSpecId==="spell:find-traps")!;
  expect(eff.remainingSeconds).toBe(13*60);
  expect(eff.casterLevel).toBe(13);
  const restored=reload(s);
  const mill=saveAtMillInvestigate();
  const millBefore={...mill,party:[hero],partyVitals:{}};
  const millAfter={...millBefore,partyVitals:restored.partyVitals};
  const plainSearch=(save:CampaignSaveV1)=>getEligibleActions(save,"mill-cargo-traces",hero.id).find(a=>a.actionId==="search-mill-sacks");
  // A separate authored Search on the mill must not receive the bonus.
  expect(getExplorationTarget("mill-cargo-traces")?.actions.find(a=>a.id==="search-mill-sacks")?.trapSearch).toBeUndefined();
  expect(plainSearch(millBefore)?.skillTotal).toBeDefined();
  expect(plainSearch(millAfter)?.skillTotal).toBe(plainSearch(millBefore)?.skillTotal);
  const after=getEligibleActions(restored,target,hero.id).find(a=>a.actionId===action)!;
  expect(after.skillTotal).toBe(before.skillTotal!+6);
  expect(after.skillParts).toContainEqual({label:"Encontrar Armadilhas (intuição)",value:6});
  expect(getEligibleActions(restored,target,hero.id).find(a=>a.actionId==="disable-crypt-stair-trap")!.skillTotal).toBe(beforeDisable.skillTotal);
  const pending=requestExplorationCheck(restored,{targetId:target,actionId:action,characterId:hero.id,seed:123,nowMs:Date.parse("2026-12-27T12:00:00Z")},"2026-12-27T12:00:00Z");
  expect(pending.exploration?.pendingRolls?.some(r=>r.bonus===after.skillTotal&&r.modifiers.some(m=>m.label==="Encontrar Armadilhas (intuição)"))).toBe(true);
  const expired={...restored,partyVitals:{...restored.partyVitals,[hero.id]:advanceHeroVitalsGameTime(restored.partyVitals![hero.id]!,13*60,new Date().toISOString())}};
  expect(getEligibleActions(expired,target,hero.id).find(a=>a.actionId===action)!.skillTotal).toBe(before.skillTotal);
});
