import { describe, expect, test } from "vitest";
import { computeAnimalCompanionSheet, type AnimalCompanionRecord } from "@/lib/rules/companions";
import type { CharacterBuild } from "@/lib/rules/types";
import {
  CompanionServiceError,
  createCompanionForOwner,
  projectCompanionForViewer,
  validateArenaCompanionRoster,
} from "./store";

const summitBuild: CharacterBuild = {
  id: "hero-summit-synthetic",
  name: "Summit Sintético",
  ownerId: "player-jardel-synthetic",
  raceId: "human",
  classId: "druid",
  level: 13,
  classes: [
    { classId: "druid", level: 8 },
    { classId: "warshaper", level: 5 },
  ],
  alignment: "NB",
  baseScores: { str: 16, dex: 16, con: 14, int: 12, wis: 17, cha: 8 },
  levelScores: { wis: 1 },
  skillRanks: {},
  feats: [],
  weaponId: "quarterstaff",
  armorId: "leather",
  shieldId: null,
  spells: [],
  xp: 0,
};

const dinoRecord: AnimalCompanionRecord = {
  id: "comp-dino-sauro-1",
  ownerContext: "gm_hero",
  ownerEntityId: "hero-summit-synthetic",
  ownerUserId: "player-jardel-synthetic",
  campaignId: "camp-synthetic-1",
  kind: "animal-companion",
  name: "Dino Sauro",
  speciesId: "fleshraker",
  miniId: "fleshraker-dino",
  status: "active",
  knownTricks: ["attack", "defend", "heel", "stay", "down", "flank"],
  bonusTricks: ["guard", "track"],
  feats: [],
  skillRanks: {},
  notes: "SEGREDO DO MESTRE: encontro futuro na mata fechada.",
  vitals: {
    currentHp: 39,
    maxHp: 39,
    nonlethalDamage: 0,
    conditions: [],
    updatedAt: "2026-12-25T00:00:00.000Z",
  },
  revision: 1,
  createdAt: "2026-12-25T00:00:00.000Z",
  updatedAt: "2026-12-25T00:00:00.000Z",
};

describe("Companheiros Animais — Store fail-closed, Projeção Mestre/Jogador e Balanço de Arena", () => {
  test("bloqueia escrita fail-closed quando ANIMAL_COMPANIONS_ENABLED não está ativada", async () => {
    delete process.env.ANIMAL_COMPANIONS_ENABLED;
    await expect(
      createCompanionForOwner({
        actor: { userId: "player-jardel-synthetic", role: "player" },
        ownerContext: "gm_hero",
        ownerEntityId: "hero-summit-synthetic",
        ownerUserId: "player-jardel-synthetic",
        ownerBuild: summitBuild,
        name: "Dino Sauro",
        speciesId: "fleshraker",
      }),
    ).rejects.toMatchObject({
      name: "CompanionServiceError",
      code: "FEATURE_DISABLED",
      status: 503,
    } satisfies Partial<CompanionServiceError>);
  });

  test("projeção para o jogador nunca vaza notas privadas do Mestre, enquanto o Mestre as visualiza", () => {
    const sheet = computeAnimalCompanionSheet(summitBuild, dinoRecord);
    const playerView = projectCompanionForViewer(dinoRecord, sheet, "player");
    const gmView = projectCompanionForViewer(dinoRecord, sheet, "gm");

    expect(playerView.gmPrivateNotes).toBeUndefined();
    expect(JSON.stringify(playerView)).not.toContain("SEGREDO DO MESTRE");
    expect(playerView.miniId).toBe("fleshraker-dino");
    expect(playerView.totalHd).toBe(6);
    expect(playerView.abilities.str).toBe(18);
    expect(playerView.abilities.dex).toBe(20);
    expect(playerView.naturalArmor).toBe(8);

    expect(gmView.gmPrivateNotes).toContain("SEGREDO DO MESTRE");
  });

  test("validação de Arena PvP não consome slot extra de jogador e bloqueia companheiro órfão, morto ou duplicado", () => {
    // Companheiro com dono presente: 1 slot de jogador usado, não 2!
    expect(
      validateArenaCompanionRoster({
        playerHeroIds: ["hero-summit-synthetic"],
        companions: [dinoRecord],
      }),
    ).toEqual({ ok: true, playerSlotsUsed: 1 });

    // Companheiro sem dono na equipe -> bloqueado!
    expect(
      validateArenaCompanionRoster({
        playerHeroIds: ["hero-other"],
        companions: [dinoRecord],
      }).ok,
    ).toBe(false);

    // Companheiro morto -> bloqueado!
    expect(
      validateArenaCompanionRoster({
        playerHeroIds: ["hero-summit-synthetic"],
        companions: [{ ...dinoRecord, status: "dead" }],
      }).ok,
    ).toBe(false);

    // Dois companheiros para o mesmo dono -> bloqueado!
    expect(
      validateArenaCompanionRoster({
        playerHeroIds: ["hero-summit-synthetic"],
        companions: [dinoRecord, { ...dinoRecord, id: "comp-dup" }],
      }).ok,
    ).toBe(false);
  });
});
