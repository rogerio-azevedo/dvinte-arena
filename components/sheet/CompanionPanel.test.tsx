// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { computeAnimalCompanionSheet, type AnimalCompanionRecord } from "@/lib/rules/companions";
import type { CharacterBuild } from "@/lib/rules/types";
import { projectCompanionForViewer } from "@/lib/server/companions/store";
import { CompanionPanel } from "./CompanionPanel";

afterEach(cleanup);

const summitBuild: CharacterBuild = {
  id: "hero-summit-ui",
  name: "Summit Sintético",
  ownerId: "player-jardel",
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
  id: "comp-dino-ui",
  ownerContext: "gm_hero",
  ownerEntityId: "hero-summit-ui",
  ownerUserId: "player-jardel",
  kind: "animal-companion",
  name: "Dino Sauro",
  speciesId: "fleshraker",
  miniId: "fleshraker-dino",
  status: "active",
  knownTricks: ["attack", "defend", "heel"],
  bonusTricks: ["guard", "track"],
  feats: [],
  skillRanks: {},
  notes: "SEGREDO_GM_UI: revisão pendente de barding.",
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

describe("CompanionPanel", () => {
  test("exibe ficha própria de Dino Sauro (6 DV, fleshraker-dino) e oculta notas privadas do Mestre na visão do jogador", () => {
    const sheet = computeAnimalCompanionSheet(summitBuild, dinoRecord);
    const playerView = projectCompanionForViewer(dinoRecord, sheet, "player");

    render(<CompanionPanel companion={playerView} />);
    expect(screen.getByText(/Dino Sauro/)).toBeTruthy();
    expect(screen.getByText(/fleshraker-dino/)).toBeTruthy();
    expect(screen.getByText(/6 DV · Druida efetivo 5/)).toBeTruthy();
    expect(screen.getByText(/FOR 18 · DES 20 · CON 15/)).toBeTruthy();
    expect(screen.getByText(/Armadura Natural \+8/)).toBeTruthy();
    expect(screen.getByText(/Elo \(\+4 Adestrar, ação livre\)/)).toBeTruthy();
    expect(screen.getByText(/Compartilhar Magias \(5 pés\)/)).toBeTruthy();
    expect(screen.queryByText(/SEGREDO_GM_UI/)).toBeNull();
  });

  test("exibe notas privadas na visão do Mestre", () => {
    const sheet = computeAnimalCompanionSheet(summitBuild, dinoRecord);
    const gmView = projectCompanionForViewer(dinoRecord, sheet, "gm");

    render(<CompanionPanel companion={gmView} />);
    expect(screen.getByText(/SEGREDO_GM_UI/)).toBeTruthy();
  });
});
