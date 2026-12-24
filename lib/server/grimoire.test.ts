import { describe, expect, test } from "vitest";
import { CLASSES, KNOWLEDGE_SKILL_IDS, SKILLS } from "@/lib/data/srd";
import {
  casterLevelForClass,
  combatantFromBuild,
  spellSlotsFor,
  spellsKnownFor,
  summarizeBuild,
  validateBuild,
} from "@/lib/game/build-character";
import { generateCharacter } from "@/lib/game/generate-character";
import type { CharacterBuild } from "@/lib/rules/types";
import { applyGrimoireCommand, dailyGrimoireSlots } from "./grimoire";

const baseStats = { str: 10, dex: 14, con: 12, int: 14, wis: 14, cha: 16 };

const valandil16: CharacterBuild = {
  id: "valandil-16",
  name: "Valandil Elarion",
  raceId: "elf",
  classId: "sorcerer",
  level: 16,
  alignment: "CB",
  baseScores: { str: 8, dex: 14, con: 12, int: 12, wis: 10, cha: 18 },
  levelScores: { cha: 4 }, // Car 22
  skillRanks: { concentration: 19, spellcraft: 19 },
  feats: ["combat-casting", "spell-focus", "improved-initiative", "iron-will", "dodge", "toughness"],
  spellFocusSchool: "evocation",
  weaponId: "quarterstaff",
  armorId: null,
  shieldId: null,
  spells: [],
  xp: 120_000,
};

describe("Fase 4A — 11 Classes Base, 36 Perícias e Grimório SRD 3.5 (0º–9º)", () => {
  test("Cenário Valandil Nv 16 vs Nv 18: 8º círculo no Nv 16, bloqueia 9º e lista errada; libera 9º no Nv 18", () => {
    expect(spellsKnownFor("sorcerer", 16)).toEqual([9, 5, 5, 4, 4, 4, 3, 2, 1]);
    expect(spellsKnownFor("sorcerer", 18)).toEqual([9, 5, 5, 4, 4, 4, 3, 3, 2, 1]);

    // Nível 16: pode aprender 1 magia de 8º círculo (ex.: sunburst)
    const learn8 = applyGrimoireCommand(valandil16, { action: "learn", spellId: "sunburst" });
    expect(learn8.ok).toBe(true);
    if (!learn8.ok) return;
    expect(learn8.build.grimoire?.knownSpells).toContain("sunburst");
    expect(learn8.build.grimoire?.spellSnapshots?.sunburst?.circle).toBe(8);

    // Nível 16: NÃO pode aprender 2ª magia de 8º círculo (limite 1/1)
    const second8 = applyGrimoireCommand(learn8.build, { action: "learn", spellId: "horrid-wilting" });
    expect(second8.ok).toBe(false);
    if (!second8.ok) expect(second8.error).toMatch(/Limite de magias conhecidas/i);

    // Nível 16: NÃO pode aprender 9º círculo (wish)
    const forbidden9 = applyGrimoireCommand(learn8.build, { action: "learn", spellId: "wish" });
    expect(forbidden9.ok).toBe(false);
    if (!forbidden9.ok) expect(forbidden9.error).toMatch(/9º círculo/i);

    // Lista errada (Curar Ferimentos Leves não pertence a Feiticeiro)
    const wrongList = applyGrimoireCommand(learn8.build, {
      action: "learn",
      spellId: "cure-light-wounds",
    });
    expect(wrongList.ok).toBe(false);
    if (!wrongList.ok) expect(wrongList.error).toMatch(/não pertence à lista/i);

    // Ao atingir nível 18: 9º círculo desbloqueado!
    const valandil18: CharacterBuild = { ...learn8.build, level: 18 };
    const learn9 = applyGrimoireCommand(valandil18, { action: "learn", spellId: "wish" });
    expect(learn9.ok).toBe(true);
    if (!learn9.ok) return;
    expect(learn9.build.grimoire?.knownSpells).toContain("wish");
    expect(learn9.build.grimoire?.spellSnapshots?.wish?.support).toBe("reference");
  });

  test("Mago (grimório + preparo em círculo superior), Clérigo + Domínios, Druida, Bardo, Paladino e Ranger", () => {
    // 1. Mago Nv 7 (Int 18 -> +4 -> 4º círculo liberado)
    const wizard: CharacterBuild = {
      ...valandil16,
      id: "wiz-7",
      classId: "wizard",
      level: 7,
      baseScores: { str: 8, dex: 14, con: 12, int: 18, wis: 10, cha: 10 },
      levelScores: undefined,
      spells: [],
    };
    // Tentar preparar Bola de Fogo antes de inscrever no grimório falha
    expect(applyGrimoireCommand(wizard, { action: "prepare", spellId: "fireball" }).ok).toBe(false);

    const scribed = applyGrimoireCommand(wizard, { action: "learn", spellId: "fireball" });
    expect(scribed.ok).toBe(true);
    if (!scribed.ok) return;

    // Pode preparar Bola de Fogo (3º) em espaço de 4º círculo (regra SRD 3.5)
    const prepHigher = applyGrimoireCommand(scribed.build, {
      action: "prepare",
      spellId: "fireball",
      slotCircle: 4,
    });
    expect(prepHigher.ok).toBe(true);
    if (!prepHigher.ok) return;
    expect(prepHigher.build.grimoire?.preparedSpells?.["4"]).toEqual(["fireball"]);

    // Descanso limpa preparo quando solicitado
    const rested = applyGrimoireCommand(prepHigher.build, { action: "rest", clearPrepared: true });
    expect(rested.ok).toBe(true);
    if (!rested.ok) return;
    expect(rested.build.grimoire?.preparedSpells).toEqual({});

    // 2. Clérigo Nv 5 com Domínio do Fogo prepara Mãos Flamejantes (1º via domain:fire) + ganha +1 espaço de domínio
    const cleric: CharacterBuild = {
      ...wizard,
      id: "clr-5",
      classId: "cleric",
      level: 5,
      baseScores: { str: 14, dex: 10, con: 12, int: 10, wis: 16, cha: 12 },
    };
    const slotsWithoutDomains = dailyGrimoireSlots(cleric);
    const withDomains = applyGrimoireCommand(cleric, {
      action: "set-domains",
      domains: ["domain:fire", "domain:healing"],
    });
    expect(withDomains.ok).toBe(true);
    if (!withDomains.ok) return;
    const slotsWithDomains = dailyGrimoireSlots(withDomains.build);
    expect(slotsWithDomains[3]).toBe((slotsWithoutDomains[3] ?? 0) + 1);

    const prepDomainBurningHands = applyGrimoireCommand(withDomains.build, {
      action: "prepare",
      spellId: "burning-hands",
    });
    expect(prepDomainBurningHands.ok).toBe(true);
    // Bola de Fogo NÃO pertence ao Domínio do Fogo no SRD 3.5 -> rejeitado corretamente!
    expect(
      applyGrimoireCommand(withDomains.build, { action: "prepare", spellId: "fireball" }).ok,
    ).toBe(false);

    // Clérigo com divindade patrona só pode selecionar domínios concedidos por ela e compatíveis com a tendência
    const pelorCleric: CharacterBuild = {
      ...cleric,
      alignment: "NB",
      deityId: "pelor",
    };
    expect(
      applyGrimoireCommand(pelorCleric, {
        action: "set-domains",
        domains: ["domain:sun", "domain:healing"],
      }).ok,
    ).toBe(true);
    const badDeityDomain = applyGrimoireCommand(pelorCleric, {
      action: "set-domains",
      domains: ["domain:sun", "domain:travel"],
    });
    expect(badDeityDomain.ok).toBe(false);
    if (!badDeityDomain.ok) expect(badDeityDomain.error).toContain("Pelor");

    const badAlignDomain = applyGrimoireCommand(
      { ...cleric, alignment: "LN", deityId: "heironeous" },
      { action: "set-domains", domains: ["domain:good", "domain:war"] },
    );
    expect(badAlignDomain.ok).toBe(false);
    if (!badAlignDomain.ok) expect(badAlignDomain.error).toContain("Domínio do Bem");

    // 3. Druida Nv 5 prepara Entangle (1º) e Call Lightning (3º), exige tendência com Neutro
    const druid: CharacterBuild = {
      ...cleric,
      id: "drd-5",
      classId: "druid",
      alignment: "NB",
    };
    expect(applyGrimoireCommand(druid, { action: "prepare", spellId: "entangle" }).ok).toBe(true);
    expect(applyGrimoireCommand(druid, { action: "prepare", spellId: "call-lightning" }).ok).toBe(true);
    expect(validateBuild({ ...druid, alignment: "LB" })).toContain(
      "Druida precisa ter componente Neutro na tendência.",
    );

    // 4. Bardo Nv 4 conhece 2 magias de 2º círculo (ex.: glitterdust), não pode ser Leal
    const bard: CharacterBuild = {
      ...valandil16,
      id: "brd-4",
      classId: "bard",
      level: 4,
      alignment: "CN",
      baseScores: { str: 10, dex: 14, con: 12, int: 12, wis: 10, cha: 16 },
      levelScores: undefined,
    };
    expect(applyGrimoireCommand(bard, { action: "learn", spellId: "glitterdust" }).ok).toBe(true);
    expect(validateBuild({ ...bard, alignment: "LN" })).toContain("Bardo não pode ser Leal.");

    // 5. Paladino e Ranger: NC 0 até 3º nível; NC = floor(nível/2) no 4º+ e bônus de Sabedoria
    expect(casterLevelForClass("paladin", 3)).toBe(0);
    expect(casterLevelForClass("paladin", 4)).toBe(2);
    expect(casterLevelForClass("ranger", 10)).toBe(5);
    expect(spellSlotsFor("paladin", 4, 10)).toEqual([0, 0]); // Sab 10: 0 espaços
    expect(spellSlotsFor("paladin", 4, 14)).toEqual([0, 1]); // Sab 14: 1 espaço de 1º círculo

    const pal3: CharacterBuild = {
      ...cleric,
      id: "pal-3",
      classId: "paladin",
      level: 3,
      alignment: "LB",
      baseScores: baseStats,
    };
    expect(applyGrimoireCommand(pal3, { action: "prepare", spellId: "bless" }).ok).toBe(false);
    const pal4: CharacterBuild = { ...pal3, level: 4 };
    expect(applyGrimoireCommand(pal4, { action: "prepare", spellId: "bless" }).ok).toBe(true);

    const rgr4: CharacterBuild = {
      ...pal4,
      id: "rgr-4",
      classId: "ranger",
      favoredEnemy: "humanoid",
    };
    expect(applyGrimoireCommand(rgr4, { action: "prepare", spellId: "entangle" }).ok).toBe(true);
  });

  test("Monge sem armadura (CA Sab + nível/5, movimento rápido, evasão), 36 perícias e gerador para todas as 11 classes", () => {
    const monk: CharacterBuild = {
      id: "monk-10",
      name: "Shen",
      raceId: "human",
      classId: "monk",
      level: 10,
      alignment: "LN",
      baseScores: { str: 12, dex: 14, con: 12, int: 10, wis: 16, cha: 8 },
      skillRanks: { balance: 8, tumble: 8, "speak-language": 2 },
      feats: ["dodge", "improved-initiative", "iron-will", "toughness", "weapon-finesse"],
      weaponId: "quarterstaff",
      armorId: null,
      shieldId: null,
      spells: [],
      xp: 45_000,
    };

    expect(validateBuild({ ...monk, alignment: "CB" })).toContain("Monge precisa ser Leal.");

    const summary = summarizeBuild(monk);
    // CA: 10 + 2 (Des) + 1 (Esquiva) + 3 (Sab) + 2 (Nv 10/5) = 18
    expect(summary.ac).toBe(18);
    expect(summary.touchAc).toBe(18);
    expect(summary.speed).toBe(60); // 30 + floor(10/3)*10 = 60 pés

    // Falar Idioma não soma modificador de atributo
    const speakLang = summary.skills.find((s) => s.id === "speak-language")!;
    expect(speakLang.total).toBe(2);

    const combatant = combatantFromBuild(monk, { x: 1, y: 1 });
    expect(combatant.evasion).toBe(true);
    expect(combatant.improvedEvasion).toBe(true);

    // Todas as perícias core + 10 especialidades oficiais de Conhecimento (36 - 1 + 10 = 45)
    expect(SKILLS).toHaveLength(45);
    for (const knowledgeId of KNOWLEDGE_SKILL_IDS) {
      expect(SKILLS.some((s) => s.id === knowledgeId)).toBe(true);
    }
    expect(SKILLS.some((s) => s.id === "survival")).toBe(true);
    expect(SKILLS.some((s) => s.id === "use-magic-device")).toBe(true);
    expect(SKILLS.some((s) => s.id === "perform")).toBe(true);

    // Todas as 11 classes geram personagens 100% válidos nos níveis 1 e 5
    expect(CLASSES).toHaveLength(11);
    for (const cls of CLASSES) {
      for (const level of [1, 5]) {
        const built = generateCharacter({ classId: cls.id, level, seed: 42 });
        expect(validateBuild(built)).toEqual([]);
      }
    }
  });
});
