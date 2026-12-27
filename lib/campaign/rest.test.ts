import { describe, expect, test } from "vitest";
import { createStoryCompanionSnapshot } from "@/lib/campaign/companions";
import {
  buildClockFromElapsed,
  computeUnbuffedBaseMaxHp,
} from "@/lib/campaign/journey-resources";
import {
  applyCompletedJourneyRest,
  applyInterruptedRestElapsedTime,
  computeRestDurationMinutes,
  previewJourneyRest,
} from "@/lib/campaign/rest";
import { createInitialCampaignSave } from "@/lib/campaign/storage";
import type { CampaignSaveV1 } from "@/lib/campaign/types";
import { generateCharacter } from "@/lib/game/generate-character";
import { computeAnimalCompanionSheet, type AnimalCompanionRecord } from "@/lib/rules/companions";
import { HOURS_24_ROUNDS, HOURS_24_SECONDS } from "@/lib/rules/effect-duration";
import type { CharacterBuild } from "@/lib/rules/types";

const T0 = "2026-12-26T21:00:00.000Z";
const T1 = "2026-12-27T07:00:00.000Z";

function makeParty() {
  const gunther: CharacterBuild = {
    ...generateCharacter({ level: 13, classId: "fighter", seed: 1301 }),
    id: "hero-gunther",
    name: "Gunther",
  };
  const ramza: CharacterBuild = {
    ...generateCharacter({ level: 13, classId: "cleric", seed: 1302 }),
    id: "hero-ramza",
    name: "Ramza",
    alignment: "NB",
    deityId: "pelor",
    domains: ["domain:sun", "domain:good"],
    skillRanks: { heal: 16, concentration: 16 },
    spells: ["bless", "cure-light-wounds", "aid"],
    grimoire: {
      preparedSpells: {
        "1": ["bless", "cure-light-wounds"],
        "2": ["aid"],
      },
      revision: 1,
    },
  };
  const lirael: CharacterBuild = {
    ...generateCharacter({ level: 13, classId: "wizard", seed: 1304 }),
    id: "hero-lirael",
    name: "Lirael",
    spells: ["mage-armor", "shield", "magic-missile"],
    grimoire: {
      preparedSpells: {
        "1": ["mage-armor", "shield", "magic-missile"],
      },
      revision: 1,
    },
  };
  const summit: CharacterBuild = {
    ...generateCharacter({ level: 13, classId: "druid", seed: 1303 }),
    id: "hero-summit",
    name: "Summit",
    alignment: "NB",
    classes: [
      { classId: "druid", level: 8 },
      { classId: "warshaper", level: 5 },
    ],
  };

  const draft = {
    speciesId: "deinonychus",
    knownTricks: ["attack", "defend", "heel"] as AnimalCompanionRecord["knownTricks"],
    bonusTricks: ["come"] as AnimalCompanionRecord["bonusTricks"],
    feats: [] as string[],
    skillRanks: {} as Record<string, number>,
  };
  const sheet = computeAnimalCompanionSheet(summit, draft);
  const dino = createStoryCompanionSnapshot({
    sourceCompanion: {
      id: "comp-dino-rest",
      ownerContext: "character",
      ownerEntityId: summit.id,
      ownerUserId: "u-summit",
      kind: "animal-companion",
      name: "Dino",
      speciesId: "deinonychus",
      miniId: sheet.species.companionMiniId,
      status: "active",
      knownTricks: draft.knownTricks,
      bonusTricks: draft.bonusTricks,
      feats: [],
      skillRanks: {},
      vitals: {
        currentHp: 10,
        maxHp: sheet.maxHp,
        nonlethalDamage: 0,
        conditions: [],
        updatedAt: T0,
      },
      revision: 1,
      createdAt: T0,
      updatedAt: T0,
    },
    ownerHero: summit,
    ownerUserId: "u-summit",
    timestamp: T0,
  })!;

  return { gunther, ramza, lirael, summit, dino, dinoHd: sheet.totalHd };
}

describe("Fatia C/P2 — Descanso legal D&D 3.5, relógio e recarga por classe", () => {
  test("Level 13 Gunther at 2 HP heals exactly +13 HP (to 15) on 8h night, +26 HP (to 28) on 24h bed rest or Long-Term Care DC 15", () => {
    const { gunther, ramza, summit, dino, dinoHd } = makeParty();
    const guntherMax = computeUnbuffedBaseMaxHp(gunther);
    const save: CampaignSaveV1 = {
      ...createInitialCampaignSave([gunther, ramza, summit], T0),
      companions: [dino],
      // Começa às 22:00 do Dia 1 (elapsed = 14h desde 08:00)
      journeyClock: buildClockFromElapsed(14 * 3600, 8 * 60, 1),
      partyVitals: {
        [gunther.id]: {
          currentHp: 2,
          maxHpSnapshot: guntherMax,
          nonlethalDamage: 20,
          abilityDamage: { str: 3 },
          abilityDrain: { con: 2 },
          negativeLevels: 1,
          conditions: ["fatigued", "blinded"],
          activeEffects: [
            {
              id: "eff-persist-24h",
              effectSpecId: "spell:bless",
              appliedRound: 1,
              durationRounds: HOURS_24_ROUNDS,
              remainingRounds: HOURS_24_ROUNDS,
              durationSeconds: HOURS_24_SECONDS,
              remainingSeconds: HOURS_24_SECONDS,
              durationKind: "hours-24" as const,
              isPersistentSpell: true,
              conditions: [],
            },
            {
              id: "eff-conc",
              effectSpecId: "spell:detect-magic",
              appliedRound: 1,
              durationRounds: 100,
              remainingRounds: 100,
              durationKind: "concentration" as const,
              conditions: [],
            },
          ],
          updatedAt: T0,
        },
        [ramza.id]: {
          currentHp: computeUnbuffedBaseMaxHp(ramza),
          maxHpSnapshot: computeUnbuffedBaseMaxHp(ramza),
          conditions: [],
          updatedAt: T0,
        },
      },
    };

    // 1) Prévia de noite normal 8h (sem preparo extra -> exatas 8h)
    const preview8h = previewJourneyRest(save, {
      mode: "night-8h",
      includeSpellPreparation: false,
    });
    expect(preview8h.totalMinutes).toBe(480);
    expect(preview8h.heroes.find((h) => h.heroId === gunther.id)).toMatchObject({
      hpBefore: 2,
      hpAfter: 15,
      hpHealed: 13,
    });

    // Efetiva noite normal 8h (22:00 Dia 1 -> 06:00 Dia 2)
    const after8h = applyCompletedJourneyRest(
      save,
      { mode: "night-8h", includeSpellPreparation: false, ledgerKey: "rest:night-1" },
      T1,
    );
    const gVitals = after8h.save.partyVitals![gunther.id]!;
    expect(gVitals.currentHp).toBe(15); // 2 + 13 (1 PV/nível!)
    expect(gVitals.nonlethalDamage ?? 0).toBe(0); // 13/h * 8h >= 20
    expect(gVitals.abilityDamage).toEqual({ str: 2 }); // recuperou 1 ponto
    expect(gVitals.abilityDrain).toEqual({ con: 2 }); // dreno permanente NÃO apagado!
    expect(gVitals.negativeLevels).toBe(1); // nível negativo NÃO apagado!
    expect(gVitals.conditions).not.toContain("fatigued"); // fadiga curada em 8h
    expect(gVitals.conditions).toContain("blinded"); // cegueira NÃO curada por sono!
    expect(gVitals.activeEffects?.find((e) => e.id === "eff-persist-24h")?.remainingSeconds).toBe(
      16 * 3600,
    );
    expect(gVitals.activeEffects?.find((e) => e.id === "eff-conc")).toBeUndefined();

    // Dino cura 1 PV/DV (não cura total!)
    expect(after8h.save.companions![0]!.vitals.currentHp).toBe(10 + dinoHd);

    // Idempotência via ledgerKey: chamar novamente não cura de novo nem avança relógio
    const dup = applyCompletedJourneyRest(
      after8h.save,
      { mode: "night-8h", includeSpellPreparation: false, ledgerKey: "rest:night-1" },
      T1,
    );
    expect(dup.save).toBe(after8h.save);

    // 2) Repouso completo de 24h: Gunther 2 -> 28 (+26 PV) e 2 pontos de dano de atributo
    const after24h = applyCompletedJourneyRest(
      save,
      { mode: "bed-rest-24h", ledgerKey: "rest:bed-24h" },
      T1,
    );
    expect(after24h.save.partyVitals![gunther.id]!.currentHp).toBe(28);
    expect(after24h.save.partyVitals![gunther.id]!.abilityDamage).toEqual({ str: 1 });

    // 3) Noite de 8h + Cuidados Prolongados (Ramza rola Cura CD 15 sucesso): dobra para +26 PV (28) e 2 de dano de FOR
    const afterCare = applyCompletedJourneyRest(
      save,
      {
        mode: "night-8h",
        includeSpellPreparation: false,
        longTermCareHealerId: ramza.id,
        healRollD20Override: 15,
        ledgerKey: "rest:care-1",
      },
      T1,
    );
    expect(afterCare.longTermCareCheck?.success).toBe(true);
    expect(afterCare.save.partyVitals![gunther.id]!.currentHp).toBe(28);
    expect(afterCare.save.partyVitals![gunther.id]!.abilityDamage).toEqual({ str: 1 });
  });

  test("divine casters follow fixed daily prayer window (no double recharge same day), arcane casters follow 8h sleep + Recent Casting Limit", () => {
    const { ramza, lirael } = makeParty();
    // 08:00 Dia 1: Ramza (divino, oração 06:00) e Lirael (arcana) gastaram espaços
    let save: CampaignSaveV1 = {
      ...createInitialCampaignSave([ramza, lirael], T0),
      journeyClock: buildClockFromElapsed(0, 8 * 60, 1), // 08:00 Dia 1
      partyVitals: {
        [ramza.id]: {
          currentHp: computeUnbuffedBaseMaxHp(ramza),
          maxHpSnapshot: computeUnbuffedBaseMaxHp(ramza),
          conditions: [],
          spentPreparedEntryIds: ["prep:cleric:1:0:bless"],
          dailyClassResources: { turnUndeadSpent: 3 },
          spellRestEpoch: 1,
          updatedAt: T0,
        },
        [lirael.id]: {
          currentHp: computeUnbuffedBaseMaxHp(lirael),
          maxHpSnapshot: computeUnbuffedBaseMaxHp(lirael),
          conditions: [],
          spentPreparedEntryIds: ["prep:wizard:1:0:mage-armor", "prep:wizard:1:1:shield"],
          spellRestEpoch: 1,
          updatedAt: T0,
        },
      },
      journeyResources: {
        actionSeq: 2,
        settledKeys: [],
        // `mage-armor` foi conjurada às 08:00 (há 9h quando terminar às 17:00 → libera)
        // `shield` foi conjurada às 14:00 (há 3h quando terminar às 17:00 → RETIDA pela regra de 8h!)
        recentCasts: [
          {
            heroId: lirael.id,
            castAtSeconds: 0,
            circle: 1,
            progressionId: "wizard",
            entryId: "prep:wizard:1:0:mage-armor",
          },
          {
            heroId: lirael.id,
            castAtSeconds: 6 * 3600,
            circle: 1,
            progressionId: "wizard",
            entryId: "prep:wizard:1:1:shield",
          },
        ],
        prepByHero: {},
        ledger: [],
      },
    };

    // Descanso diurno 08:00 -> 17:00 Dia 1 (8h sono + 1h preparo = 9h; NÃO cruza 06:00 Alvorada!):
    // - Ramza (divino): NÃO recarrega espaços divinos!
    // - Lirael (arcana): recarrega `mage-armor` (>8h atrás), mas `shield` (<8h atrás) fica RETIDA!
    const dayRest = applyCompletedJourneyRest(
      save,
      { mode: "night-8h", includeSpellPreparation: true, ledgerKey: "rest:day-1" },
      T1,
    );
    expect(dayRest.save.partyVitals![ramza.id]!.spentPreparedEntryIds).toEqual([
      "prep:cleric:1:0:bless",
    ]);
    expect(dayRest.save.partyVitals![lirael.id]!.spentPreparedEntryIds).toEqual([
      "prep:wizard:1:1:shield",
    ]);

    // Agora descansa durante a noite 17:00 Dia 1 -> 06:00+ Dia 2 (4 turnos de vigília de 2h = 10h + 1h preparo = 11h -> 04:00? Vamos avançar para 21:00 -> 08:00 Dia 2!)
    save = {
      ...dayRest.save,
      journeyClock: buildClockFromElapsed(13 * 3600, 8 * 60, 2), // 21:00 Dia 1
    };
    expect(computeRestDurationMinutes({ mode: "night-8h", watchShiftCount: 4, watchShiftHours: 2 })).toEqual({
      totalMinutes: 11 * 60,
      sleepMinutesPerHero: 8 * 60,
      prepMinutes: 60,
    });
    const nightRest = applyCompletedJourneyRest(
      save,
      {
        mode: "night-8h",
        watchShiftCount: 4,
        watchShiftHours: 2,
        includeSpellPreparation: true,
        ledgerKey: "rest:night-day2",
      },
      T1,
    );
    // 21:00 + 11h = 08:00 Dia 2 -> cruzou 06:00 Alvorada! Ramza recarrega magias divinas + Expulsar!
    expect(nightRest.save.journeyClock?.day).toBe(2);
    expect(nightRest.save.partyVitals![ramza.id]!.spentPreparedEntryIds).toEqual([]);
    expect(nightRest.save.partyVitals![ramza.id]!.dailyClassResources).toBeUndefined();
    expect(nightRest.save.partyVitals![lirael.id]!.spentPreparedEntryIds).toEqual([]);

    // Gasta `bless` de novo às 08:05 Dia 2 e tenta descansar de novo no mesmo Dia 2 -> NÃO recarrega divino nem recursos diários!
    const spentAgain = {
      ...nightRest.save,
      partyVitals: {
        ...nightRest.save.partyVitals,
        [ramza.id]: {
          ...nightRest.save.partyVitals![ramza.id]!,
          spentPreparedEntryIds: ["prep:cleric:1:0:bless"],
          dailyClassResources: { turnUndeadSpent: 2 },
        },
      },
    };
    const sameDaySecondRest = applyCompletedJourneyRest(
      spentAgain,
      { mode: "night-8h", includeSpellPreparation: true, ledgerKey: "rest:same-day-2" },
      T1,
    );
    expect(sameDaySecondRest.save.journeyClock?.day).toBe(2);
    expect(sameDaySecondRest.save.partyVitals![ramza.id]!.spentPreparedEntryIds).toEqual([
      "prep:cleric:1:0:bless",
    ]);
    expect(sameDaySecondRest.save.partyVitals![ramza.id]!.dailyClassResources?.turnUndeadSpent).toBe(2);
  });

  test("interrupted rest grants zero premature HP/slot recovery; dead/dying heroes never illegally heal", () => {
    const { gunther, ramza, summit, dino } = makeParty();
    const deadDino = {
      ...dino,
      status: "dead" as const,
      vitals: { ...dino.vitals, currentHp: -12, conditions: ["dead" as const], deathRecordedAt: T0 },
    };
    const save: CampaignSaveV1 = {
      ...createInitialCampaignSave([gunther, ramza, summit], T0),
      companions: [deadDino],
      journeyClock: buildClockFromElapsed(14 * 3600, 8 * 60, 1), // 22:00 Dia 1
      partyVitals: {
        [gunther.id]: {
          currentHp: 2,
          maxHpSnapshot: computeUnbuffedBaseMaxHp(gunther),
          conditions: [],
          updatedAt: T0,
        },
        [ramza.id]: {
          currentHp: -12,
          maxHpSnapshot: computeUnbuffedBaseMaxHp(ramza),
          conditions: ["dead"],
          spentPreparedEntryIds: ["prep:cleric:1:0:bless"],
          updatedAt: T0,
        },
        [summit.id]: {
          currentHp: -3,
          maxHpSnapshot: computeUnbuffedBaseMaxHp(summit),
          conditions: ["dying", "unconscious"],
          updatedAt: T0,
        },
      },
    };

    // Interrupção na 3ª hora (180 min): Gunther DEVE continuar em 2 PV (jamais 15 PV!) e slots gastos intactos!
    const interrupted = applyInterruptedRestElapsedTime(save, 180, "camp:1:interrupt", T1);
    expect(interrupted.journeyClock?.elapsedSeconds).toBe(17 * 3600);
    expect(interrupted.partyVitals![gunther.id]!.currentHp).toBe(2);
    expect(interrupted.partyVitals![ramza.id]!.spentPreparedEntryIds).toEqual([
      "prep:cleric:1:0:bless",
    ]);

    // Mesmo completando 8h depois, morto (Ramza) e moribundo não estabilizado (Summit) e Dino morto NÃO curam!
    const completed = applyCompletedJourneyRest(
      interrupted,
      { mode: "night-8h", includeSpellPreparation: false, ledgerKey: "camp:1:finish" },
      T1,
    );
    expect(completed.save.partyVitals![gunther.id]!.currentHp).toBe(15);
    expect(completed.save.partyVitals![ramza.id]!.currentHp).toBe(-12);
    expect(completed.save.partyVitals![ramza.id]!.conditions).toContain("dead");
    expect(completed.save.partyVitals![summit.id]!.currentHp).toBe(-3);
    expect(completed.save.companions![0]!.status).toBe("dead");
    expect(completed.save.companions![0]!.vitals.currentHp).toBe(-12);
  });
});
