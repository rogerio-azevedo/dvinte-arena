import { describe, expect, test } from "vitest";
import { combatantFromBuild, summarizeBuild } from "@/lib/game/build-character";
import { generateCharacter } from "@/lib/game/generate-character";
import { createStoryCompanionSnapshot } from "@/lib/campaign/companions";
import { buildCampaignChapterCombat } from "@/lib/campaign/encounter";
import {
  advanceJourneyEncounter,
  advanceJourneyScene,
  chooseJourneyOption,
  startJourneyEncounter,
  updateJourneyCombat,
} from "@/lib/campaign/journey";
import {
  advanceJourneyGameTime,
  computeUnbuffedBaseMaxHp,
  createInitialJourneyClock,
  formatJourneyClockPt,
  JOURNEY_RESOURCES_VERSION,
  migrateLegacySaveToJourneyResources,
} from "@/lib/campaign/journey-resources";
import {
  createInitialCampaignSave,
  configureCampaign,
  finishChapterScreen,
  openChapterIntro,
  parseCampaignSave,
  recordChapterVictory,
  restartChapterFromCheckpoint,
  startChapterCombat,
  updateActiveCombat,
} from "@/lib/campaign/storage";
import type { CampaignSaveV1 } from "@/lib/campaign/types";
import { FIRST_CHAPTER_ID, getCampaignChapter } from "@/lib/campaign/valdoria";
import { DEFAULT_CAMPAIGN_SETTINGS } from "@/lib/campaign/adaptive";
import { isValidCampaignHero } from "@/lib/campaign/party";
import {
  computeAnimalCompanionSheet,
  type AnimalCompanionRecord,
} from "@/lib/rules/companions";
import { applyAction, currentActor, getLegalActions } from "@/lib/rules/combat/engine";
import { HOURS_24_ROUNDS, HOURS_24_SECONDS } from "@/lib/rules/effect-duration";
import type { CharacterBuild } from "@/lib/rules/types";
import {
  initialSave,
  projectCoopStateForPlayer,
  restore,
  selectRoster,
  snapshot,
  transition,
} from "@/lib/server/campaign/rules";

const CH2_ID = "ch02-moinho-abandonado";
const T0 = "2026-12-26T10:00:00.000Z";
const T1 = "2026-12-26T10:05:00.000Z";
const T2 = "2026-12-26T10:10:00.000Z";

function makeGunther(ownerId = "u-gunther"): CharacterBuild {
  const base = generateCharacter({ level: 13, classId: "fighter", seed: 1301 });
  return {
    ...base,
    id: "hero-gunther",
    ownerId,
    name: "Gunther",
    bag: ["potion-cure-light", "potion-cure-light"],
    inventoryInstances: [
      {
        instanceId: "inst-gunther-pot-1",
        itemId: "potion-cure-light",
        quantity: 1,
        identified: true,
        origin: "starting",
        rulesVersion: "1",
      },
      {
        instanceId: "inst-gunther-wand-1",
        itemId: "wand-cure-light-wounds",
        quantity: 1,
        charges: 10,
        maxCharges: 50,
        identified: true,
        origin: "starting",
        rulesVersion: "1",
      },
    ],
  };
}

function makeRamza(ownerId = "u-ramza"): CharacterBuild {
  const base = generateCharacter({ level: 13, classId: "cleric", seed: 1302 });
  const wantedFeats = ["extend-spell", "persistent-spell", "divine-metamagic", "extra-turning"];
  const feats = [...wantedFeats, ...base.feats.filter((f) => !wantedFeats.includes(f))].slice(
    0,
    base.feats.length,
  );
  return {
    ...base,
    id: "hero-ramza",
    ownerId,
    name: "Ramza",
    alignment: "NB",
    deityId: "pelor",
    domains: ["domain:sun", "domain:good"],
    feats,
    divineMetamagicFeatId: "persistent-spell",
    spells: ["bless", "cure-light-wounds", "aid", "shield-of-faith"],
    grimoire: {
      preparedSpells: {
        "1": ["bless", "shield-of-faith", "cure-light-wounds"],
        "2": ["aid"],
      },
      revision: 1,
    },
  };
}

function makeSummit(ownerId = "u-summit"): CharacterBuild {
  const base = generateCharacter({ level: 13, classId: "druid", seed: 1303 });
  return {
    ...base,
    id: "hero-summit",
    ownerId,
    name: "Summit",
    alignment: "NB",
    classes: [
      { classId: "druid", level: 8 },
      { classId: "warshaper", level: 5 },
    ],
    feats: ["natural-spell", "toughness", "iron-will", "combat-casting", "dodge"],
  };
}

function makeSourceDino(id: string, summit: CharacterBuild, ownerUserId: string): AnimalCompanionRecord {
  const draft = {
    speciesId: "deinonychus",
    knownTricks: ["attack", "defend", "heel"] as AnimalCompanionRecord["knownTricks"],
    bonusTricks: ["come"] as AnimalCompanionRecord["bonusTricks"],
    feats: [] as string[],
    skillRanks: {} as Record<string, number>,
  };
  const sheet = computeAnimalCompanionSheet(summit, draft);
  return {
    id,
    ownerContext: "character",
    ownerEntityId: summit.id,
    ownerUserId,
    kind: "animal-companion",
    name: "Dino",
    speciesId: "deinonychus",
    miniId: sheet.species.companionMiniId,
    status: "active",
    knownTricks: draft.knownTricks,
    bonusTricks: draft.bonusTricks,
    feats: draft.feats,
    skillRanks: draft.skillRanks,
    vitals: {
      currentHp: sheet.maxHp,
      maxHp: sheet.maxHp,
      nonlethalDamage: 0,
      conditions: [],
      updatedAt: T0,
    },
    revision: 1,
    createdAt: T0,
    updatedAt: T0,
  };
}

function reload(save: CampaignSaveV1): CampaignSaveV1 {
  const res = parseCampaignSave(JSON.stringify(save));
  expect(res.source).toBe("restored");
  return res.save;
}

describe("Fatia A/P0 — Canonical vitals, resources, clock, retry, legacy & Co-op", () => {
  test("Gunther ending Chapter 1 at 2 HP carries exact 2 HP, spent slots, Turn Undead, Wild Shape, active 24h buff and Dino into Chapter 2 across reload", () => {
    const gunther = makeGunther();
    const ramza = makeRamza();
    const summit = makeSummit();
    expect(isValidCampaignHero(gunther)).toBe(true);
    expect(isValidCampaignHero(ramza)).toBe(true);
    expect(isValidCampaignHero(summit)).toBe(true);
    const guntherMax = computeUnbuffedBaseMaxHp(gunther);
    expect(guntherMax).toBeGreaterThan(80);

    const sourceDino = makeSourceDino("comp-dino-global", summit, "u-summit");
    const storyDino = createStoryCompanionSnapshot({
      sourceCompanion: sourceDino,
      ownerHero: summit,
      ownerUserId: "u-summit",
      timestamp: T0,
    })!;

    let save = createInitialCampaignSave([gunther, ramza, summit], T0);
    save = configureCampaign(
      save,
      { ...DEFAULT_CAMPAIGN_SETTINGS, difficulty: "adventurer", startingLevel: 13 },
      T0,
    );
    save = { ...save, party: [gunther, ramza, summit], companions: [storyDino] };
    expect(save.journeyResourcesVersion).toBe(JOURNEY_RESOURCES_VERSION);
    expect(save.journeyClock?.elapsedSeconds).toBe(0);

    // Inicia Capítulo 1
    save = startChapterCombat(save, FIRST_CHAPTER_ID, T0);
    const combat1 = structuredClone(save.activeCombat!);
    combat1.round = 4; // 4 rodadas = 24 segundos exatos

    // DMM é restaurada somente no modo contínuo com os recursos reais.
    const ramzaUnit = combat1.combatants.find((c) => c.id === ramza.id)!;
    expect(ramzaUnit.divineMetamagicFeatId).toBe("persistent-spell");
    expect(ramzaUnit.turnUndeadRemaining).toBeGreaterThan(0);

    // Simula estado real de fim de combate:
    // - Gunther cai a 2 PV e bebe 1 poção + usa 1 carga de varinha
    // - Ramza gasta 1 slot preparado de bless, 2 usos de Turn Undead, e carrega buff 24h + PV temp
    // - Summit gasta 1 uso de Forma Selvagem e Dino sofre 12 de dano
    const guntherUnit = combat1.combatants.find((c) => c.id === gunther.id)!;
    guntherUnit.hp = 2;
    guntherUnit.usedItems = ["potion-cure-light"];
    guntherUnit.usedItemInstances = [
      { instanceId: "inst-gunther-pot-1", itemId: "potion-cure-light", chargesSpent: 1 },
      { instanceId: "inst-gunther-wand-1", itemId: "wand-cure-light-wounds", chargesSpent: 1 },
    ];

    const blessEntry = ramzaUnit.preparedEntries!.find((e) => e.spellId === "bless")!;
    blessEntry.spent = true;
    ramzaUnit.turnUndeadSpent = 2;
    ramzaUnit.turnUndeadRemaining = Math.max(0, (ramzaUnit.turnUndeadMax ?? 3) - 2);
    ramzaUnit.tempHp = 11;
    ramzaUnit.tempHpSources = [{ sourceId: "spell:aid", remaining: 11, effectId: "eff-aid-1" }];
    ramzaUnit.activeEffects = [
      {
        id: "eff-bless-24h",
        effectSpecId: "spell:bless",
        appliedRound: 1,
        durationRounds: HOURS_24_ROUNDS,
        remainingRounds: HOURS_24_ROUNDS - 3,
        durationSeconds: HOURS_24_SECONDS,
        remainingSeconds: HOURS_24_SECONDS - 18,
        durationKind: "hours-24",
        isPersistentSpell: true,
        conditions: [],
        attackBonus: 1,
        bonusType: "morale",
        label: "Bênção (24h)",
      },
      {
        id: "eff-aid-1",
        effectSpecId: "spell:aid",
        appliedRound: 1,
        durationRounds: 130,
        remainingRounds: 127,
        durationKind: "minutes",
        conditions: [],
        attackBonus: 1,
        bonusType: "morale",
        label: "Auxílio",
      },
    ];

    const summitUnit = combat1.combatants.find((c) => c.id === summit.id)!;
    const initialWildShape = summitUnit.wildShapeUsesRemaining ?? summitUnit.wildShapeUsesMax ?? 3;
    summitUnit.wildShapeUsesRemaining = Math.max(0, initialWildShape - 1);

    const dinoUnit = combat1.combatants.find((c) => c.companionMeta?.companionId === storyDino.id)!;
    const expectedDinoHp = dinoUnit.hp - 12;
    dinoUnit.hp = expectedDinoHp;

    combat1.status = "party_won";
    combat1.combatants = combat1.combatants.map((c) =>
      c.team === "monsters" ? { ...c, hp: 0, conditions: ["dead"] } : c,
    );

    // Liquida vitória do Cap. 1 (caminho storage.ts:recordChapterVictory)
    save = updateActiveCombat(save, combat1, T1);
    expect(save.partyVitals?.[gunther.id]?.currentHp).toBe(2);
    expect(save.partyVitals?.[gunther.id]?.maxHpSnapshot).toBe(guntherMax);
    expect(save.partyVitals?.[ramza.id]?.spentPreparedEntryIds).toContain(blessEntry.entryId);
    expect(save.partyVitals?.[ramza.id]?.dailyClassResources?.turnUndeadSpent).toBe(2);
    expect(save.partyVitals?.[ramza.id]?.tempHp).toBe(11);
    expect(save.partyVitals?.[ramza.id]?.activeEffects).toHaveLength(2);
    expect(save.partyVitals?.[summit.id]?.wildShapeUsesSpent).toBe(1);
    expect(save.companions?.[0]?.vitals.currentHp).toBe(expectedDinoHp);
    expect(save.journeyClock?.elapsedSeconds).toBe(24);

    // Consumíveis conciliados exatamente uma vez (poção removida, varinha 10 -> 9 cargas)
    const guntherAfter1 = save.party.find((h) => h.id === gunther.id)!;
    expect(guntherAfter1.bag?.filter((id) => id === "potion-cure-light")).toHaveLength(1);
    expect(
      guntherAfter1.inventoryInstances?.find((i) => i.instanceId === "inst-gunther-wand-1")?.charges,
    ).toBe(9);
    expect(
      guntherAfter1.inventoryInstances?.find((i) => i.instanceId === "inst-gunther-pot-1"),
    ).toBeUndefined();

    // Chamada redundante não duplica consumo nem relógio nem recompensa
    expect(updateActiveCombat(save, combat1, T2)).toBe(save);

    // Simula fechamento do navegador e reload 48h depois na parede: relógio de jogo e buffs NÃO expiram!
    save = reload(finishChapterScreen(save, "2026-12-28T10:05:00.000Z"));
    expect(save.partyVitals?.[gunther.id]?.currentHp).toBe(2);
    expect(save.partyVitals?.[ramza.id]?.spentPreparedEntryIds).toContain(blessEntry.entryId);
    expect(save.partyVitals?.[ramza.id]?.dailyClassResources?.turnUndeadSpent).toBe(2);
    expect(save.partyVitals?.[ramza.id]?.activeEffects?.find((e) => e.id === "eff-bless-24h")?.remainingSeconds).toBe(
      HOURS_24_SECONDS - 18,
    );
    expect(save.journeyClock?.elapsedSeconds).toBe(24);

    // Abre Capítulo 2 e entra no primeiro combate: Gunther DEVE entrar com 2 PV e sem preencher slots!
    save = openChapterIntro(save, CH2_ID, T2);
    save = advanceJourneyScene(save, T2);
    save = startJourneyEncounter(save, T2);

    const combat2 = save.activeCombat!;
    const guntherInCh2 = combat2.combatants.find((c) => c.id === gunther.id)!;
    const ramzaInCh2 = combat2.combatants.find((c) => c.id === ramza.id)!;
    const summitInCh2 = combat2.combatants.find((c) => c.id === summit.id)!;
    const dinoInCh2 = combat2.combatants.find((c) => c.companionMeta?.companionId === storyDino.id)!;

    expect(guntherInCh2.hp).toBe(2);
    expect(guntherInCh2.maxHp).toBe(guntherMax);
    expect(ramzaInCh2.preparedEntries?.find((e) => e.entryId === blessEntry.entryId)?.spent).toBe(true);
    expect(ramzaInCh2.turnUndeadSpent).toBe(2);
    expect(ramzaInCh2.turnUndeadRemaining).toBe(Math.max(0, (ramzaInCh2.turnUndeadMax ?? 3) - 2));
    expect(ramzaInCh2.divineMetamagicFeatId).toBe("persistent-spell");
    expect(ramzaInCh2.tempHp).toBe(11);
    expect(ramzaInCh2.activeEffects?.some((e) => e.id === "eff-bless-24h")).toBe(true);
    expect(summitInCh2.wildShapeUsesRemaining).toBe(Math.max(0, initialWildShape - 1));
    expect(dinoInCh2.hp).toBe(expectedDinoHp);

    // Vence combate 1 do Cap. 2 em 6 rodadas (36s -> total 60s = 1 minuto exato!) com Gunther ainda em 2 PV
    const combat2Won = structuredClone(combat2);
    combat2Won.round = 6;
    combat2Won.status = "party_won";
    combat2Won.combatants = combat2Won.combatants.map((c) =>
      c.team === "monsters" ? { ...c, hp: 0, conditions: ["dead"] } : c,
    );
    save = reload(updateJourneyCombat(save, combat2Won, T2));
    expect(save.journeyClock?.elapsedSeconds).toBe(60);
    expect(save.journeyClock?.totalMinutes).toBe(1);
    expect(formatJourneyClockPt(save.journeyClock!)).toBe("Dia 1 · 08:01 · Manhã");
    expect(save.partyVitals?.[gunther.id]?.currentHp).toBe(2);

    // Avança para o encontro seguinte do Cap. 2 (recusa missão opcional -> chefe do moinho)
    save = advanceJourneyEncounter(save, T2);
    save = advanceJourneyScene(save, T2);
    save = chooseJourneyOption(save, "decline", T2);
    save = startJourneyEncounter(save, T2);
    expect(save.activeCombat!.combatants.find((c) => c.id === gunther.id)?.hp).toBe(2);
    expect(
      save.activeCombat!.combatants
        .find((c) => c.id === ramza.id)
        ?.preparedEntries?.find((e) => e.entryId === blessEntry.entryId)?.spent,
    ).toBe(true);
  });

  test("removes artificial 1 HP resurrection fallback in continuous journey mode and preserves dead heroes", () => {
    const gunther = makeGunther();
    const ramza = makeRamza();
    let save = createInitialCampaignSave([gunther], T0);
    save = {
      ...save,
      partyVitals: {
        [gunther.id]: {
          currentHp: -4,
          maxHpSnapshot: computeUnbuffedBaseMaxHp(gunther),
          conditions: ["stable", "unconscious"],
          updatedAt: T0,
        },
      },
    };
    // Grupo totalmente caído NÃO pode entrar em combate com 1 PV mágico
    expect(() => startChapterCombat(save, FIRST_CHAPTER_ID, T1)).toThrow(/Nenhum herói está consciente/i);

    // Grupo onde todos estão mortos também é bloqueado honestamente
    const deadSave: CampaignSaveV1 = {
      ...save,
      partyVitals: {
        [gunther.id]: {
          currentHp: -12,
          maxHpSnapshot: computeUnbuffedBaseMaxHp(gunther),
          conditions: ["dead"],
          updatedAt: T0,
        },
      },
    };
    expect(() => startChapterCombat(deadSave, FIRST_CHAPTER_ID, T1)).toThrow(/morto/i);

    // Quando 1 aliado sobrevive e outro está morto, o morto permanece morto (sem ressurreição!)
    let mixedSave = createInitialCampaignSave([gunther, ramza], T0);
    mixedSave = {
      ...mixedSave,
      partyVitals: {
        [gunther.id]: {
          currentHp: -10,
          maxHpSnapshot: computeUnbuffedBaseMaxHp(gunther),
          conditions: ["dead"],
          updatedAt: T0,
        },
        [ramza.id]: {
          currentHp: 20,
          maxHpSnapshot: computeUnbuffedBaseMaxHp(ramza),
          conditions: [],
          updatedAt: T0,
        },
      },
    };
    mixedSave = reload(mixedSave);
    expect(mixedSave.partyVitals?.[gunther.id]?.conditions).toContain("dead");
    expect(mixedSave.partyVitals?.[gunther.id]?.currentHp).toBe(-10);

    const entered = startChapterCombat(mixedSave, FIRST_CHAPTER_ID, T1);
    const deadGunther = entered.activeCombat!.combatants.find((c) => c.id === gunther.id)!;
    expect(deadGunther.hp).toBe(-10);
    expect(deadGunther.conditions).toContain("dead");
    expect(entered.activeCombat!.combatants.find((c) => c.id === ramza.id)?.hp).toBe(20);
  });

  test("does not save buffed maxHp as base, ends Rage on combat victory, and preserves level-up without free healing", () => {
    const barbBase = generateCharacter({ level: 1, classId: "barbarian", seed: 777 });
    const barb: CharacterBuild = {
      ...barbBase,
      id: "hero-barb",
      name: "Krag",
      xp: 950, // a 50 XP do nível 2
    };
    const baseMaxLvl1 = computeUnbuffedBaseMaxHp(barb);

    let save = createInitialCampaignSave([barb], T0);
    save = configureCampaign(
      save,
      { ...DEFAULT_CAMPAIGN_SETTINGS, difficulty: "adventurer", startingLevel: 1 },
      T0,
    );
    save = { ...save, party: [barb] };
    save = startChapterCombat(save, FIRST_CHAPTER_ID, T0);

    const combat = structuredClone(save.activeCombat!);
    const unit = combat.combatants.find((c) => c.id === barb.id)!;
    // Simula Fúria ativa (+2 PV no nv1) + dano real -> 7 PV em fúria significa 5 PV reais ao acabar a fúria
    unit.conditions.push("raging");
    unit.rageHpBonus = 2;
    unit.maxHp += 2;
    unit.hp = 7;
    unit.rageRemaining = Math.max(0, unit.rageRemaining - 1);
    // Simula também um efeito com bonusHpGranted (ex.: Força dos Justos) que inflou maxHp
    unit.maxHp += 1;
    unit.activeEffects = [
      {
        id: "eff-rm-1",
        effectSpecId: "spell:righteous-might",
        appliedRound: 1,
        durationRounds: 10,
        remainingRounds: 8,
        durationKind: "rounds",
        conditions: [],
        sizeGrowthSnapshot: {
          previousSize: "medium",
          newSize: "large",
          previousReachFeet: 5,
          newReachFeet: 10,
          previousPosition: unit.position,
          constrainedSpace: false,
          bonusHpGranted: 1,
        },
      },
    ];

    combat.status = "party_won";
    combat.combatants = combat.combatants.map((c) =>
      c.team === "monsters" ? { ...c, hp: 0, conditions: ["dead"] } : c,
    );

    const won = recordChapterVictory(save, FIRST_CHAPTER_ID, combat, T1);
    const updatedBarb = won.party.find((h) => h.id === barb.id)!;
    const baseMaxLvl2 = computeUnbuffedBaseMaxHp(updatedBarb);

    // Subiu de nível (1 -> 2), novo teto base refletido em maxHpSnapshot, SEM cura gratuita e Fúria encerrada!
    expect(updatedBarb.level).toBe(2);
    expect(baseMaxLvl2).toBeGreaterThan(baseMaxLvl1);
    expect(won.partyVitals?.[barb.id]?.maxHpSnapshot).toBe(baseMaxLvl2);
    expect(won.partyVitals?.[barb.id]?.currentHp).toBe(5); // 7 - 2 (fim da fúria), sem cura de subida de nível!
    expect(won.partyVitals?.[barb.id]?.conditions).toContain("fatigued");
    expect(won.partyVitals?.[barb.id]?.conditions).not.toContain("raging");
  });

  test("defeat + retry restores pre-fight snapshot/clock/vitals/companions exactly; post-victory replay does not restore resources", () => {
    const gunther = makeGunther();
    const summit = makeSummit();
    const sourceDino = makeSourceDino("comp-dino-retry", summit, "u-summit");
    const storyDino = createStoryCompanionSnapshot({
      sourceCompanion: sourceDino,
      ownerHero: summit,
      ownerUserId: "u-summit",
      timestamp: T0,
    })!;

    let save = createInitialCampaignSave([gunther, summit], T0);
    save = {
      ...save,
      companions: [storyDino],
      journeyClock: { ...createInitialJourneyClock(), elapsedSeconds: 300, totalMinutes: 5, minuteOfDay: 485 },
      partyVitals: {
        [gunther.id]: {
          currentHp: 18,
          maxHpSnapshot: computeUnbuffedBaseMaxHp(gunther),
          conditions: [],
          updatedAt: T0,
        },
      },
    };
    save = startChapterCombat(save, FIRST_CHAPTER_ID, T0);
    const cpVitalsBefore = structuredClone(save.checkpoint?.partyVitalsSnapshot);
    const cpClockBefore = structuredClone(save.checkpoint?.journeyClockSnapshot);

    // Derrota no combate após gastar recursos e matar o Dino na luta
    const lostCombat = structuredClone(save.activeCombat!);
    lostCombat.round = 5;
    lostCombat.status = "party_lost";
    for (const c of lostCombat.combatants) {
      if (c.team === "party") {
        c.hp = -10;
        c.conditions = ["dead"];
      }
    }
    save = reload(updateActiveCombat(save, lostCombat, T1));
    expect(save.claimedRewards).toEqual({});
    expect(save.journeyClock?.elapsedSeconds).toBe(300);

    // Retry restaura exatamente o checkpoint pré-luta (18 PV em Gunther, Dino vivo, relógio 300s)
    const retried = restartChapterFromCheckpoint(save, T2);
    expect(retried.partyVitals).toEqual(cpVitalsBefore);
    expect(retried.journeyClock).toEqual(cpClockBefore);
    expect(retried.activeCombat!.combatants.find((c) => c.id === gunther.id)?.hp).toBe(18);
    expect(
      retried.activeCombat!.combatants.find((c) => c.companionMeta?.companionId === storyDino.id)?.hp,
    ).toBe(storyDino.vitals.currentHp);

    // Agora vence com Gunther em 4 PV -> replay pós-vitória NÃO pode restaurar Gunther para 18 nem 121!
    const wonCombat = structuredClone(retried.activeCombat!);
    wonCombat.round = 2;
    wonCombat.status = "party_won";
    wonCombat.combatants.find((c) => c.id === gunther.id)!.hp = 4;
    wonCombat.combatants = wonCombat.combatants.map((c) =>
      c.team === "monsters" ? { ...c, hp: 0, conditions: ["dead"] } : c,
    );
    let afterWin = updateActiveCombat(retried, wonCombat, T2);
    afterWin = finishChapterScreen(afterWin, T2);
    const replayed = restartChapterFromCheckpoint(afterWin, T2);
    expect(replayed.activeCombat!.combatants.find((c) => c.id === gunther.id)?.hp).toBe(4);
    expect(replayed.journeyClock?.elapsedSeconds).toBe(312);
  });

  test("legacy save migrates cleanly without inventing historical spends, preserves mid-combat state, and rollback does not duplicate consumptions", () => {
    const gunther = makeGunther();
    // Constrói um save estritamente legado (sem journeyResourcesVersion, journeyClock, journeyResources)
    const modern = startChapterCombat(createInitialCampaignSave([gunther], T0), FIRST_CHAPTER_ID, T0);
    const legacyRaw = JSON.parse(JSON.stringify(modern));
    delete legacyRaw.journeyResourcesVersion;
    delete legacyRaw.journeyClock;
    delete legacyRaw.journeyResources;
    delete legacyRaw.checkpoint.journeyClockSnapshot;
    delete legacyRaw.checkpoint.journeyResourcesSnapshot;

    const loaded = parseCampaignSave(JSON.stringify(legacyRaw));
    expect(loaded.source).toBe("restored");
    expect(loaded.save.journeyResourcesVersion).toBeUndefined();
    expect(loaded.save.activeCombat?.rngState).toBe(modern.activeCombat!.rngState);

    // Migração durante combate ativo não altera RNG, turno ou inventa gastos
    const migrated = migrateLegacySaveToJourneyResources(loaded.save, T1);
    expect(migrated.journeyResourcesVersion).toBe(JOURNEY_RESOURCES_VERSION);
    expect(migrated.activeCombat?.rngState).toBe(modern.activeCombat!.rngState);
    expect(migrated.journeyResources?.legacyBaseline?.source).toBe("active-combat");
    expect(migrated.journeyResources?.legacyBaseline?.unknownHistoryHeroIds).toContain(gunther.id);

    // Migração é estritamente idempotente
    expect(migrateLegacySaveToJourneyResources(migrated, T2)).toBe(migrated);

    // Simula vitória após migração consumindo 1 poção -> depois rollback (removendo journeyResourcesVersion)
    const wonCombat = structuredClone(migrated.activeCombat!);
    wonCombat.status = "party_won";
    wonCombat.combatants.find((c) => c.id === gunther.id)!.hp = 12;
    wonCombat.combatants.find((c) => c.id === gunther.id)!.usedItems = ["potion-cure-light"];
    wonCombat.combatants = wonCombat.combatants.map((c) =>
      c.team === "monsters" ? { ...c, hp: 0, conditions: ["dead"] } : c,
    );
    const afterWin = updateActiveCombat(migrated, wonCombat, T1);
    const potionsAfterWin = afterWin.party[0]!.bag!.filter((i) => i === "potion-cure-light").length;
    expect(potionsAfterWin).toBe(1);

    const rolledBackRaw = JSON.parse(JSON.stringify(afterWin));
    delete rolledBackRaw.journeyResourcesVersion;
    const rolledBack = parseCampaignSave(JSON.stringify(rolledBackRaw)).save;
    expect(rolledBack.party[0]!.bag!.filter((i) => i === "potion-cure-light")).toHaveLength(1);
    expect(rolledBack.partyVitals?.[gunther.id]?.currentHp).toBe(12);
    // Re-migrar após rollback também não duplica consumo
    const remigrated = migrateLegacySaveToJourneyResources(rolledBack, T2);
    expect(remigrated.party[0]!.bag!.filter((i) => i === "potion-cure-light")).toHaveLength(1);
  });

  test("advanceJourneyGameTime expires short buffs, ticks 24h buffs without expiring them at 8h, keeps permanent buffs, and is idempotent", () => {
    const ramza = makeRamza();
    let save = createInitialCampaignSave([ramza], T0);
    save = {
      ...save,
      partyVitals: {
        [ramza.id]: {
          currentHp: 50,
          maxHpSnapshot: computeUnbuffedBaseMaxHp(ramza),
          conditions: [],
          activeEffects: [
            {
              id: "eff-short-1m",
              effectSpecId: "spell:divine-favor",
              appliedRound: 1,
              durationRounds: 10,
              remainingRounds: 10,
              durationSeconds: 60,
              remainingSeconds: 60,
              durationKind: "minutes",
              conditions: [],
              attackBonus: 3,
            },
            {
              id: "eff-persist-24h",
              effectSpecId: "spell:bless",
              appliedRound: 1,
              durationRounds: HOURS_24_ROUNDS,
              remainingRounds: HOURS_24_ROUNDS,
              durationSeconds: HOURS_24_SECONDS,
              remainingSeconds: HOURS_24_SECONDS,
              durationKind: "hours-24",
              isPersistentSpell: true,
              conditions: [],
              attackBonus: 1,
            },
            {
              id: "eff-perm",
              effectSpecId: "gm:blessing",
              appliedRound: 1,
              durationRounds: null,
              remainingRounds: null,
              durationKind: "permanent",
              conditions: [],
              saveBonus: 1,
            },
          ],
          updatedAt: T0,
        },
      },
    };

    const after8h = advanceJourneyGameTime(save, 8 * 3600, T1, {
      ledgerKey: "travel:8h",
      summaryPt: "Marcha de 8 horas.",
    });
    expect(after8h.journeyClock?.elapsedSeconds).toBe(8 * 3600);
    expect(after8h.journeyClock?.minuteOfDay).toBe(16 * 60); // 08:00 + 8h = 16:00
    expect(after8h.journeyClock?.phase).toBe("afternoon");
    const effects = after8h.partyVitals?.[ramza.id]?.activeEffects ?? [];
    expect(effects.find((e) => e.id === "eff-short-1m")).toBeUndefined();
    expect(effects.find((e) => e.id === "eff-persist-24h")?.remainingSeconds).toBe(16 * 3600);
    expect(effects.find((e) => e.id === "eff-perm")).toBeDefined();

    // Idempotência via ledgerKey
    expect(
      advanceJourneyGameTime(after8h, 8 * 3600, T2, { ledgerKey: "travel:8h" }),
    ).toBe(after8h);
  });

  test("Co-op snapshot/restore/projection validates canonical vitals and clock strictly and preserves wounded heroes across late-join", () => {
    const gunther = makeGunther("u1");
    const ramza = makeRamza("u2");
    const summit = makeSummit("u3");

    let save: CampaignSaveV1 = {
      ...initialSave(
        gunther,
        { version: 1, difficulty: "explorer", startingLevel: 13 },
        T0,
        { allowAnyLevel: true },
      ),
      party: [gunther, ramza],
      phase: "chapter_intro",
    };

    // Inicia combate em Co-op
    save = transition(save, "u1", true, { type: "start" }, T0);
    // Simula Gunther ferido para 2 PV e vitória na última ação
    const active = structuredClone(save.activeCombat!);
    active.combatants.find((c) => c.id === gunther.id)!.hp = 2;
    const enemies = active.combatants.filter((c) => c.team === "monsters");
    for (const m of enemies) {
      m.hp = 1;
    }
    const actor = currentActor(active);
    const acted = applyAction(active, { type: "end-turn", actorId: actor.id });
    expect(acted.combatants.find((c) => c.id === gunther.id)?.hp).toBe(2);

    // Verifica que projeção remove cópias privadas do checkpoint e preserva vitais públicos
    const projected = projectCoopStateForPlayer(save, "u1");
    expect(projected.progress.checkpoint?.partyVitalsSnapshot).toBeUndefined();
    expect(projected.progress.checkpoint?.journeyClockSnapshot).toBeUndefined();
    expect(projected.progress.journeyResourcesVersion).toBe(JOURNEY_RESOURCES_VERSION);

    // Força vitória direta para testar restore/late-join com Gunther 2 PV
    const won = recordChapterVictory(
      save,
      FIRST_CHAPTER_ID,
      {
        ...active,
        status: "party_won",
        combatants: active.combatants.map((c) =>
          c.team === "monsters" ? { ...c, hp: 0, conditions: ["dead"] } : c,
        ),
      },
      T1,
    );
    const afterCh1 = transition(won, "u1", true, { type: "advance" }, T1);
    const rawSnap = JSON.parse(JSON.stringify(snapshot(afterCh1)));
    const restored = restore(rawSnap, afterCh1.revision, [
      { userId: "u1", classId: "fighter", hero: afterCh1.party[0]! },
      { userId: "u2", classId: "cleric", hero: afterCh1.party[1]! },
    ]);
    expect(restored.partyVitals?.[gunther.id]?.currentHp).toBe(2);

    // Restore estrito rejeita versão desconhecida ou vitais corrompidos
    expect(() =>
      restore(
        { ...rawSnap, progress: { ...rawSnap.progress, journeyResourcesVersion: 99 } },
        afterCh1.revision,
        [
          { userId: "u1", classId: "fighter", hero: afterCh1.party[0]! },
          { userId: "u2", classId: "cleric", hero: afterCh1.party[1]! },
        ],
      ),
    ).toThrow("incompatible");
    expect(() =>
      restore(
        {
          ...rawSnap,
          progress: {
            ...rawSnap.progress,
            journeyClock: { elapsedSeconds: -10 },
          },
        },
        afterCh1.revision,
        [
          { userId: "u1", classId: "fighter", hero: afterCh1.party[0]! },
          { userId: "u2", classId: "cleric", hero: afterCh1.party[1]! },
        ],
      ),
    ).toThrow("incompatible");

    // Late join de Summit entre encontros não restaura os 2 PV de Gunther
    const withSummit = selectRoster(
      restored,
      [
        { userId: "u1", classId: "fighter", hero: restored.party[0]! },
        { userId: "u2", classId: "cleric", hero: restored.party[1]! },
        { userId: "u3", classId: "druid", hero: summit },
      ],
      () => summit,
    );
    expect(withSummit.partyVitals?.[gunther.id]?.currentHp).toBe(2);
    const ch2Open = transition(withSummit, "u1", true, { type: "chapter", chapterId: CH2_ID }, T2);
    const ch2Ready = transition(ch2Open, "u1", true, { type: "advance" }, T2);
    const ch2Combat = transition(ch2Ready, "u1", true, { type: "start" }, T2);
    expect(ch2Combat.activeCombat!.combatants.find((c) => c.id === gunther.id)?.hp).toBe(2);
    expect(ch2Combat.activeCombat!.combatants.find((c) => c.id === summit.id)?.hp).toBe(
      summarizeBuild(summit).hp,
    );
  });

  test("continuous Story combat really casts Ramza DMM, keeps exact slot and pool, restores old active save without a reset", () => {
    const base=makeRamza();
    const ramza={...base,bag:[...(base.bag??[]),"nightstick"],
      spells:["divine-favor","bless"],grimoire:{preparedSpells:{"1":["divine-favor","bless"]},revision:1}};
    expect(isValidCampaignHero(ramza)).toBe(true);
    let save=createInitialCampaignSave([ramza],T0);
    save={...save,party:[ramza],settings:{...DEFAULT_CAMPAIGN_SETTINGS,startingLevel:13}};
    save=startChapterCombat(save,FIRST_CHAPTER_ID,T0);
    const active=structuredClone(save.activeCombat!);
    const hero=active.combatants.find(c=>c.id===ramza.id)!;
    const pool=hero.turnUndeadRemaining!;
    expect(pool).toBeGreaterThanOrEqual(7);
    const entry=hero.preparedEntries!.find(e=>e.spellId==="divine-favor")!;
    expect(entry.executable).toBe(true);
    // Historical continuous save omitted only DMM selection.
    delete hero.divineMetamagicFeatId;
    const loaded=parseCampaignSave(JSON.stringify({...save,activeCombat:active})).save;
    const restored=loaded.activeCombat!.combatants.find(c=>c.id===ramza.id)!;
    expect(restored.divineMetamagicFeatId).toBe("persistent-spell");
    expect(restored.turnUndeadRemaining).toBe(pool);
    expect(loaded.activeCombat!.rngState).toBe(active.rngState);
    expect(loaded.activeCombat!.turnIndex).toBe(active.turnIndex);
    const fight=structuredClone(loaded.activeCombat!);
    // Fixture sets the already rolled initiative turn, not actor resources.
    fight.turnIndex=fight.initiative.findIndex(i=>i.id===ramza.id);
    const action=getLegalActions(fight,ramza.id).find(a=>a.type==="cast"&&a.spellId==="divine-favor");
    expect(action).toBeTruthy();
    const dmm={...action!,preparedEntryId:entry.entryId,metamagic:{featId:"persistent-spell" as const,paidWithDmm:true}};
    const result=applyAction(fight,dmm);
    const after=result.combatants.find(c=>c.id===ramza.id)!;
    expect(after.turnUndeadRemaining).toBe(pool-7);
    expect(after.turnUndeadSpent).toBe(7);
    expect(after.preparedEntries?.find(e=>e.entryId===entry.entryId)?.spent).toBe(true);
    expect(after.activeEffects?.find(e=>e.effectSpecId==="spell:divine-favor")).toMatchObject({durationKind:"hours-24",durationRounds:HOURS_24_ROUNDS,metamagic:{featId:"persistent-spell",paidWithDmm:true,turnUndeadSpent:7}});
    const replayed=parseCampaignSave(JSON.stringify({...loaded,activeCombat:result})).save.activeCombat!;
    expect(replayed.combatants.find(c=>c.id===ramza.id)?.turnUndeadSpent).toBe(7);
    expect(replayed.combatants.find(c=>c.id===ramza.id)?.preparedEntries?.find(e=>e.entryId===entry.entryId)?.spent).toBe(true);
    expect(()=>applyAction(replayed,dmm)).toThrow();
    // The same active snapshot is restored through the strict online host.
    const online=restore(JSON.parse(JSON.stringify(snapshot({...save,activeCombat:active}))),save.revision,[
      {userId:ramza.ownerId!,classId:"cleric",hero:ramza},
    ]);
    const onlineFight=structuredClone(online.activeCombat!);
    onlineFight.turnIndex=onlineFight.initiative.findIndex(i=>i.id===ramza.id);
    const onlineReady={...online,activeCombat:onlineFight};
    expect(()=>transition(onlineReady,"not-the-owner",false,{type:"act",action:dmm},T1)).toThrow("denied");
    const onlineCast=transition(onlineReady,ramza.ownerId!,true,{type:"act",action:dmm},T1);
    expect(onlineCast.activeCombat?.combatants.find(c=>c.id===ramza.id)?.turnUndeadSpent).toBe(7);
    expect(()=>transition(onlineCast,ramza.ownerId!,true,{type:"act",action:dmm},T1)).toThrow();

  });

  test("direct buildCampaignChapterCombat without journeyResourcesVersion preserves legacy DMM guard", () => {
    const ramza = makeRamza();
    const legacyCombat = buildCampaignChapterCombat({
      chapter: getCampaignChapter(FIRST_CHAPTER_ID)!,
      party: [ramza],
      attempt: 1,
    });
    const unit = legacyCombat.combat.combatants.find((c) => c.id === ramza.id)!;
    expect(unit.divineMetamagicFeatId).toBeUndefined();
    expect(unit.turnUndeadRemaining).toBeUndefined();
    // Sanity: combatantFromBuild itself has turnUndeadRemaining, proving continuous mode preserves it
    expect(combatantFromBuild(ramza, { x: 0, y: 0 }).turnUndeadRemaining).toBeGreaterThan(0);
  });
});
