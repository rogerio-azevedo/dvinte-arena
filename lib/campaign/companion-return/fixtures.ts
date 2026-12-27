import { recordAnimalCompanionDeath, type AnimalCompanionRecord } from "@/lib/rules/companions";
import {
  createPhysicalDiamondInstance,
  HOLY_WATER_ITEM_ID,
  type DeathMetadataRecord,
} from "@/lib/rules/spells/p5-resurrection";
import type { CharacterBuild } from "@/lib/rules/types";
import { createInitialCampaignSave } from "../storage";
import { buildClockFromElapsed } from "../journey-resources";
import type { CampaignSaveV1 } from "../types";
import {
  createInitialStoryCompanionReturnState,
  type StoryCompanionReturnState,
} from "./types";

/**
 * Fixture 100% sintética espelhando o grupo de teste (Summit Porter + Ramza + Gunther + Dino Sauro morto),
 * sem jamais ler nem alterar saves reais ou fichas de produção.
 */
export function buildSyntheticDeadDinoStoryFixture(options?: {
  chapterId?: string;
  elapsedSeconds?: number;
  legacyUnverifiedDeath?: boolean;
  deathMetadata?: DeathMetadataRecord;
  ramzaPreparedCircle5?: string[];
  ramzaPreparedCircle7?: string[];
  ramzaDiamonds?: CharacterBuild["inventoryInstances"];
  ramzaHasHolyWater?: boolean;
  ramzaGoldCp?: number;
  summitGoldCp?: number;
  guntherGoldCp?: number;
}): {
  save: CampaignSaveV1;
  returnState: StoryCompanionReturnState;
  summitId: string;
  ramzaId: string;
  guntherId: string;
  dinoId: string;
} {
  const summit: CharacterBuild = {
    id: "synth-story-summit",
    name: "Summit Porter (Sintético)",
    raceId: "human",
    classId: "druid",
    level: 13,
    classes: [
      { classId: "druid", level: 8 },
      { classId: "warshaper", level: 5 },
    ],
    alignment: "N",
    baseScores: { str: 14, dex: 12, con: 14, int: 10, wis: 18, cha: 10 },
    skillRanks: { "handle-animal": 11, heal: 8 },
    feats: ["natural-spell"],
    weaponId: "quarterstaff",
    armorId: "leather",
    shieldId: null,
    spells: [],
    xp: 78_000,
    ownerId: "user-summit-synth",
    goldCp: options?.summitGoldCp ?? 100_000, // 1.000 PO
    inventoryInstances: [],
    bag: [],
  };

  const ramza: CharacterBuild = {
    id: "synth-story-ramza",
    name: "Ramza (Sintético)",
    raceId: "human",
    classId: "cleric",
    level: 13,
    classes: [{ classId: "cleric", level: 13 }],
    alignment: "NB",
    baseScores: { str: 14, dex: 10, con: 14, int: 12, wis: 20, cha: 14 },
    skillRanks: { heal: 12, concentration: 14 },
    feats: [],
    weaponId: "mace",
    armorId: "full-plate",
    shieldId: null,
    spells: [],
    grimoire: {
      preparedSpells: {
        "1": ["cure-light-wounds", "bless"],
        "5": options?.ramzaPreparedCircle5 ?? ["raise-dead"],
        "7": options?.ramzaPreparedCircle7 ?? ["resurrection"],
      },
      revision: 1,
    },
    xp: 78_000,
    ownerId: "user-ramza-synth",
    goldCp: options?.ramzaGoldCp ?? 600_000, // 6.000 PO
    inventoryInstances: options?.ramzaDiamonds ?? [],
    bag: options?.ramzaHasHolyWater ? [HOLY_WATER_ITEM_ID] : [],
  };

  const gunther: CharacterBuild = {
    id: "synth-story-gunther",
    name: "Gunther (Sintético)",
    raceId: "human",
    classId: "fighter",
    level: 13,
    classes: [{ classId: "fighter", level: 13 }],
    alignment: "LB",
    baseScores: { str: 18, dex: 12, con: 16, int: 10, wis: 10, cha: 10 },
    skillRanks: { climb: 10 },
    feats: ["power-attack"],
    weaponId: "greatsword",
    armorId: "full-plate",
    shieldId: null,
    spells: [],
    xp: 78_000,
    ownerId: "user-gunther-synth",
    goldCp: options?.guntherGoldCp ?? 50_000, // 500 PO
    inventoryInstances: [],
    bag: [],
  };

  const aliveDino: AnimalCompanionRecord = {
    id: "story_comp_synth_dino_01",
    ownerContext: "character",
    ownerEntityId: summit.id,
    ownerUserId: summit.ownerId!,
    kind: "animal-companion",
    name: "Dino Sauro (Sintético)",
    speciesId: "fleshraker",
    miniId: "fleshraker-dino",
    status: "active",
    knownTricks: ["attack", "defend", "heel"],
    bonusTricks: ["flank", "guard"],
    feats: ["improved-initiative"],
    skillRanks: { spot: 4, listen: 4 },
    vitals: {
      currentHp: 39,
      maxHp: 39,
      nonlethalDamage: 0,
      conditions: [],
      updatedAt: "2026-12-27T12:00:00.000Z",
    },
    revision: 1,
    createdAt: "2026-12-27T10:00:00.000Z",
    updatedAt: "2026-12-27T12:00:00.000Z",
  };
  const deadDino = recordAnimalCompanionDeath(aliveDino, "2026-12-27T12:10:00.000Z");

  const baseSave = createInitialCampaignSave(
    [summit, ramza, gunther],
    "2026-12-27T12:15:00.000Z",
  );
  const elapsedSeconds = options?.elapsedSeconds ?? 7_200; // 2h de jornada
  const save: CampaignSaveV1 = {
    ...baseSave,
    phase: "chapter_scene",
    activeChapterId: options?.chapterId ?? "ch05-ponte-dos-exilados",
    journeyClock: buildClockFromElapsed(elapsedSeconds, 480, 1),
    companions: [deadDino],
    partyVitals: {
      [summit.id]: {
        currentHp: 85,
        maxHpSnapshot: 97,
        conditions: [],
        activeEffects: [
          {
            id: "eff-barkskin-summit",
            effectSpecId: "spell:barkskin",
            label: "Pele de Árvore",
            sourceActorId: summit.id,
            appliedRound: 1,
            conditions: [],
            durationKind: "minutes",
            durationSeconds: 4_800,
            remainingSeconds: 4_800,
            naturalArmorBonus: 3,
          },
        ],
        updatedAt: "2026-12-27T12:15:00.000Z",
      },
      [ramza.id]: {
        currentHp: 90,
        maxHpSnapshot: 105,
        conditions: [],
        spentPreparedEntryIds: ["cleric:1:0"], // 1 slot de 1º já gasto — nunca deve ser resetado!
        updatedAt: "2026-12-27T12:15:00.000Z",
      },
      [gunther.id]: {
        currentHp: 62,
        maxHpSnapshot: 121,
        conditions: [],
        updatedAt: "2026-12-27T12:15:00.000Z",
      },
    },
  };

  const returnState = createInitialStoryCompanionReturnState();
  if (!options?.legacyUnverifiedDeath) {
    returnState.deathMetadataByCompanionId[deadDino.id] = options?.deathMetadata ?? {
      deathAtElapsedSeconds: Math.max(0, elapsedSeconds - 3_600),
      deathCause: "hp-damage",
      bodyState: "whole",
    };
  }

  return {
    save,
    returnState,
    summitId: summit.id,
    ramzaId: ramza.id,
    guntherId: gunther.id,
    dinoId: deadDino.id,
  };
}

export function syntheticResurrectionDiamonds5k() {
  return [
    createPhysicalDiamondInstance({
      instanceId: "synth-diamond-5k",
      itemId: "diamond-5000gp",
      quantity: 1,
    }),
  ];
}
