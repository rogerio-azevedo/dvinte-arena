import { describe, expect, test } from "vitest";
import { buildPreparedSpellEntries, combatantFromBuild } from "@/lib/game/build-character";
import { startArenaCombat } from "@/lib/game/arena-session";
import { buildCampaignChapterCombat } from "@/lib/campaign/encounter";
import { FIRST_CHAPTER_ID, getCampaignChapter } from "@/lib/campaign/valdoria";
import { buildSandboxSnapshot } from "@/lib/server/arena-sandbox/snapshot";
import type { CharacterBuild, Combatant } from "@/lib/rules/types";

function cleric(): CharacterBuild {
  return {
    id: "qa-global", ownerId: "qa-owner", name: "Clérigo QA",
    raceId: "human", classId: "cleric", level: 13, alignment: "NB",
    deityId: "pelor", domains: ["domain:healing", "domain:sun"],
    baseScores: { str: 14, dex: 12, con: 14, int: 10, wis: 18, cha: 14 },
    skillRanks: { concentration: 16 }, feats: [], weaponId: "mace",
    armorId: null, shieldId: null, spells: ["bless", "divine-favor"], xp: 78000,
    grimoire: {
      preparedSpells: { "2": ["aid", "aid"] },
      domainPreparedSpells: { "1": "cure-light-wounds" }, revision: 2,
    },
  };
}

function charges(unit: Combatant) {
  return unit.spells.map(({ id, remaining }) => [id, remaining]).sort();
}

function arenaUnit(build: CharacterBuild) {
  const {combat} = startArenaCombat({ builds: [build], seed: 327, stage: 0, autoMonsters: false });
  return combat.combatants.find((c) => c.id === build.id)!;
}

describe("a ficha escolhida é a única origem de magias da partida", () => {
  test("Arena Local/online: não injeta sugestões ou legado sobre preparações explícitas", () => {
    const build = cleric();
    const before = structuredClone(build);
    const unit = arenaUnit(build);
    expect(charges(unit)).toEqual([["aid", 2], ["cure-light-wounds", 1]]);
    expect(unit.preparedEntries?.map(e => [e.spellId, e.circle, e.domainRestricted])).toEqual([
      ["cure-light-wounds", 1, true], ["aid", 2, false], ["aid", 2, false],
    ]);
    expect(build).toEqual(before);
  });

  test("um preparo explicitamente vazio não reintroduz magia antiga/sugerida", () => {
    const build = { ...cleric(), grimoire: { preparedSpells: {}, domainPreparedSpells: {}, revision: 3 } };
    expect(buildPreparedSpellEntries(build)).toEqual([]);
    expect(charges(arenaUnit(build))).toEqual([]);
  });

  test("ficha global e cópia sandbox de origem GM mantêm grimórios distintos", () => {
    const global = cleric();
    const campaign: CharacterBuild = { ...cleric(), id: "qa-campaign", grimoire: {
      preparedSpells: { "1": ["divine-favor"] }, domainPreparedSpells: {}, revision: 9,
    }};
    const snapshot = buildSandboxSnapshot({sourceBuild: campaign, ownerId: "qa-owner"});
    expect(snapshot.id).not.toBe(campaign.id);
    expect(charges(arenaUnit(global))).toEqual([["aid", 2], ["cure-light-wounds", 1]]);
    expect(charges(arenaUnit(snapshot))).toEqual([["divine-favor", 1]]);
    snapshot.grimoire!.preparedSpells!["1"]!.push("bless");
    expect(campaign.grimoire!.preparedSpells!["1"]).toEqual(["divine-favor"]);
    expect(global.grimoire!.preparedSpells!["2"]).toEqual(["aid", "aid"]);
  });

  test("História utiliza o preparo vindo da ficha global, sem sugeridas", () => {
    const build = cleric();
    const {combat} = buildCampaignChapterCombat({chapter: getCampaignChapter(FIRST_CHAPTER_ID)!, party: [build]});
    const unit = combat.combatants.find((c) => c.id === build.id)!;
    expect(charges(unit)).toEqual([["aid", 2], ["cure-light-wounds", 1]]);
  });

  test("repertório explícito do feiticeiro não recebe as magias sugeridas", () => {
    const build: CharacterBuild = { ...cleric(), classId: "sorcerer", level: 5, domains: [],
      deityId: undefined, spells: ["magic-missile"], grimoire: { knownSpells: ["ray-of-frost"], revision: 1 }};
    expect(charges(combatantFromBuild(build, {x: 1, y: 1}))).toEqual([["ray-of-frost", 1]]);
    expect(charges(combatantFromBuild({ ...build, grimoire: { knownSpells: [], revision: 2 }}, {x: 1, y: 1}))).toEqual([]);
  });
});
