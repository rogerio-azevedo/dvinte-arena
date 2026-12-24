import { describe, expect, it } from "vitest";
import { combatantFromBuild, summarizeBuild } from "@/lib/game/build-character";
import { generateCharacter } from "@/lib/game/generate-character";
import { pointBuyTotal } from "@/lib/rules/character";
import {
  characterBlueprintSchema,
  compileAndValidateCharacterBlueprint,
  computeBuildPreviewHash,
} from "./character-build";
import { characterCatalogFilterSchema, queryCharacterCatalog } from "./character-catalog";

describe("Copiloto MCP — Catálogo e Motor de Fichas D&D 3.5", () => {
  it("expõe catálogo paginado com status honesto de suporte (incluindo Liderança unsupported)", () => {
    const overview = queryCharacterCatalog(characterCatalogFilterSchema.parse({}));
    expect(overview.rulesVersion).toBeTruthy();
    expect((overview.counts as { races: number }).races).toBeGreaterThanOrEqual(7);
    expect((overview.counts as { featsUnsupported: number }).featsUnsupported).toBeGreaterThan(0);

    const featsSearch = queryCharacterCatalog(
      characterCatalogFilterSchema.parse({
        category: "feats",
        search: "lideran",
      }),
    ) as { items: Array<{ id: string; supportStatus: string }> };
    const leadership = featsSearch.items.find((f) => f.id === "leadership");
    expect(leadership).toBeDefined();
    expect(leadership?.supportStatus).toBe("unsupported");

    const prestige = queryCharacterCatalog(
      characterCatalogFilterSchema.parse({
        category: "prestige_classes",
        limit: 40,
      }),
    ) as { items: Array<{ id: string }> };
    expect(prestige.items.some((p) => p.id === "dwarven-defender")).toBe(true);
    expect(prestige.items.some((p) => p.id === "eldritch-knight")).toBe(true);
  });

  it("gera Capitão Dário (Humano Guerreiro nv 8, 28 pts, espada + escudo + gear mágico) e sinaliza Liderança sem inventar", () => {
    const bp = characterBlueprintSchema.parse({
      name: "Capitão Dário",
      mode: "auto",
      raceId: "human",
      classId: "fighter",
      level: 8,
      alignment: "LM",
      pointBuyBudget: 28,
      role: "tank-leader",
      preferences: {
        melee: true,
        shield: true,
        magicGear: true,
        requestedFeatIds: ["leadership", "weapon-focus", "power-attack", "cleave"],
      },
    });

    const previewA = compileAndValidateCharacterBlueprint(bp, { seed: 202608 });
    const previewB = compileAndValidateCharacterBlueprint(bp, { seed: 202608 });

    expect(previewA.valid).toBe(true);
    expect(previewA.status).toBe("valid_with_warnings");
    expect(previewA.previewHash).toBe(previewB.previewHash);
    expect(previewA.build).not.toBeNull();

    const build = previewA.build!;
    expect(build.raceId).toBe("human");
    expect(build.classId).toBe("fighter");
    expect(build.level).toBe(8);
    expect(build.alignment).toBe("LM");
    expect(pointBuyTotal(build.baseScores)).toBe(28);
    expect(build.feats).not.toContain("leadership");
    expect(build.feats).toHaveLength(9); // 1,3,6 + human + fighter(1,2,4,6,8) = 9
    expect(
      previewA.supportBreakdown.unsupported.some((u) => u.id === "leadership"),
    ).toBe(true);
    expect(build.shieldId).toBeTruthy();
    expect(Object.keys(build.gear ?? {}).length).toBeGreaterThan(0);
    expect(build.secondaryWeaponId).toBeTruthy();
    expect(previewA.budget!.spentCp).toBeLessThanOrEqual(previewA.budget!.budgetCp);
    expect(previewA.combatantSmoke!.hp).toBeGreaterThan(50);
    expect(previewA.combatantSmoke!.ac).toBeGreaterThanOrEqual(20);
    expect(previewA.combatantSmoke!.bab).toBe(8);

    // Smoke de combate sem ownerId
    const combatant = combatantFromBuild(build, { x: 2, y: 2 });
    expect(combatant.ownerId).toBeUndefined();
    expect(combatant.maxHp).toBe(previewA.combatantSmoke!.hp);
  });

  it("gera Clérigo nível 12 (com domínios, grimório 0º–6º e gear mágico) e Feiticeiro nível 16 válidos", () => {
    const clericBp = characterBlueprintSchema.parse({
      name: "Sumo Sacerdote Malakor",
      mode: "auto",
      raceId: "dwarf",
      classId: "cleric",
      level: 12,
      alignment: "LM",
      pointBuyBudget: 28,
      domains: ["domain:war", "domain:destruction"],
      preferences: { shield: true, magicGear: true },
    });
    const cleric = compileAndValidateCharacterBlueprint(clericBp, { seed: 1212 });
    expect(cleric.valid).toBe(true);
    expect(cleric.build!.domains).toEqual(["domain:war", "domain:destruction"]);
    expect(cleric.build!.grimoire?.preparedSpells?.["6"]?.length).toBeGreaterThan(0);
    expect(cleric.combatantSmoke!.casterLevel).toBe(12);
    expect(cleric.supportBreakdown.executable.some((x) => x.kind === "spell")).toBe(true);

    const sorcBp = characterBlueprintSchema.parse({
      name: "Arquimaga Vespera",
      mode: "auto",
      raceId: "elf",
      classId: "sorcerer",
      level: 16,
      alignment: "NM",
      pointBuyBudget: 32,
      preferences: { magicGear: true },
    });
    const sorc = compileAndValidateCharacterBlueprint(sorcBp, { seed: 1616 });
    expect(sorc.valid).toBe(true);
    expect(sorc.build!.grimoire?.knownSpells?.length).toBeGreaterThan(10);
    expect(sorc.combatantSmoke!.casterLevel).toBe(16);
    expect(sorc.budget!.spentCp).toBeLessThanOrEqual(sorc.budget!.budgetCp);
  });

  it("valida multiclasse + classe de prestígio (Guerreiro 1 / Mago 5 / Cavaleiro Arcano 4 e Duelista) e rejeita pré-requisito não cumprido ou não suportado", () => {
    const eldritchKnight = characterBlueprintSchema.parse({
      name: "Kaelen Lâmina Arcana",
      mode: "auto",
      raceId: "elf",
      classId: "fighter",
      level: 10,
      classes: [
        { classId: "fighter", level: 1 },
        { classId: "wizard", level: 5 },
        { classId: "eldritch-knight", level: 4, advancesClassId: "wizard" },
      ],
      alignment: "LN",
      pointBuyBudget: 28,
      preferences: { magicGear: true },
    });
    const ekRes = compileAndValidateCharacterBlueprint(eldritchKnight, { seed: 777 });
    expect(ekRes.valid).toBe(true);
    expect(ekRes.combatantSmoke!.classSummary).toContain("Cavaleiro Arcano 4");
    expect(ekRes.combatantSmoke!.bab).toBe(7); // 1 + 2 + 4
    expect(ekRes.combatantSmoke!.casterLevel).toBe(8); // wizard 5 + EK(from 2nd = 3)

    const duelist = characterBlueprintSchema.parse({
      name: "Dama Sílvia",
      mode: "auto",
      raceId: "human",
      classId: "fighter",
      level: 10,
      classes: [
        { classId: "fighter", level: 7 },
        { classId: "duelist", level: 3 },
      ],
      alignment: "CN",
      pointBuyBudget: 28,
      role: "skirmisher",
      armorId: null,
      shieldId: null,
      preferences: { preferredWeaponId: "rapier", shield: false, magicGear: true },
    });
    const duelistRes = compileAndValidateCharacterBlueprint(duelist, { seed: 779 });
    expect(duelistRes.valid).toBe(true);
    expect(duelistRes.combatantSmoke!.classSummary).toContain("Duelista 3");
    const summary = summarizeBuild(duelistRes.build!);
    expect(summary.acParts.some((p) => p.label === "Defesa Astuta")).toBe(true);

    // Defensor Anão exige talento "endurance" (effect: none) — rejeitado honestamente sem inventar regra
    const unsupportedPrestige = characterBlueprintSchema.parse({
      name: "Thorek Bloqueado",
      mode: "auto",
      raceId: "dwarf",
      classId: "fighter",
      level: 10,
      classes: [
        { classId: "fighter", level: 7 },
        { classId: "dwarven-defender", level: 3 },
      ],
      alignment: "LN",
      pointBuyBudget: 28,
    });
    const blockedRes = compileAndValidateCharacterBlueprint(unsupportedPrestige, { seed: 778 });
    expect(blockedRes.valid).toBe(false);
    expect(blockedRes.errors.some((e) => e.code === "PRESTIGE_PREREQUISITE_FAILED")).toBe(true);
    expect(blockedRes.supportBreakdown.unsupported.some((u) => u.id === "endurance")).toBe(true);
  });

  it("rejeita builds impossíveis (atributos fora orçamento, talento sem pré-requisito, duas mãos + escudo, magia fora da lista, token inválido, campos proibidos)", () => {
    // Campo proibido ownerId / hp / xp rejeitado no schema estrito
    expect(() =>
      characterBlueprintSchema.parse({
        name: "Hack",
        raceId: "human",
        classId: "fighter",
        level: 5,
        ownerId: "user-123",
      }),
    ).toThrow();

    // URL ou HTML rejeitado
    expect(() =>
      characterBlueprintSchema.parse({
        name: "<script>alert(1)</script>",
        raceId: "human",
        classId: "fighter",
        level: 1,
      }),
    ).toThrow();

    // Custom build com múltiplos erros reais
    const badCustom = characterBlueprintSchema.parse({
      name: "Build Quebrada",
      mode: "custom",
      raceId: "human",
      classId: "wizard",
      level: 2,
      alignment: "N",
      pointBuyBudget: 25,
      baseScores: { str: 18, dex: 18, con: 18, int: 18, wis: 18, cha: 18 },
      feats: ["leadership", "cleave"], // leadership unsupported, cleave sem power-attack
      weaponId: "greatsword", // wizard não tem proficiência + duas mãos
      shieldId: "heavy-steel", // wizard não usa escudo + duas mãos com escudo
      spells: ["cure-light-wounds"], // magia de clérigo fora da lista do mago
      tokenId: "token-inexistente-xyz",
    });
    const res = compileAndValidateCharacterBlueprint(badCustom, { seed: 99 });
    expect(res.valid).toBe(false);
    const codes = new Set(res.errors.map((e) => e.code));
    expect(codes.has("POINT_BUY_MISMATCH")).toBe(true);
    expect(codes.has("UNSUPPORTED_FEAT")).toBe(true);
    expect(codes.has("WEAPON_NOT_PROFICIENT")).toBe(true);
    expect(codes.has("SHIELD_NOT_PROFICIENT")).toBe(true);
    expect(codes.has("SPELL_NOT_IN_CLASS_LIST")).toBe(true);
    expect(codes.has("INVALID_TOKEN")).toBe(true);
    expect(res.build).toBeNull();
    expect(res.previewHash).toBeNull();
  });

  it("generateCharacter com raceId fixado calcula perícias e talentos para a raça real sem quebrar seeds legadas", () => {
    const humanFtr = generateCharacter({
      classId: "fighter",
      raceId: "human",
      level: 8,
      pointBuyBudget: 28,
      alignment: "LM",
      name: "Dário Teste",
      seed: 42,
    });
    expect(humanFtr.raceId).toBe("human");
    expect(humanFtr.feats).toHaveLength(9);
    expect(pointBuyTotal(humanFtr.baseScores)).toBe(28);
    expect(computeBuildPreviewHash(humanFtr)).toHaveLength(64);
  });

  it("Justiciar (Complete Warrior): aceita entrada legal (ex.: Guerreiro 7 / Justiciar 6) e sinaliza pendências do caso legado Guerreiro 6 / Justiciar 7 sem inventar progressão", () => {
    // 1. Entrada legal: Guerreiro 7 / Justiciar 6 (nível 13) no modo auto
    const legalJusticiar = characterBlueprintSchema.parse({
      name: "Kael Validado",
      mode: "auto",
      raceId: "human",
      classId: "fighter",
      level: 13,
      classes: [
        { classId: "fighter", level: 7 },
        { classId: "justiciar", level: 6 },
      ],
      alignment: "LB",
      pointBuyBudget: 32,
      preferences: { preferredWeaponId: "greatsword", magicGear: true },
    });
    const legalRes = compileAndValidateCharacterBlueprint(legalJusticiar, { seed: 707 });
    expect(legalRes.valid).toBe(true);
    expect(legalRes.build?.skillFocusId).toBe("gather-information");
    expect(legalRes.build?.feats).toContain("track");
    expect(legalRes.build?.feats).toContain("skill-focus");
    expect(legalRes.combatantSmoke?.classSummary).toContain("Justiciar 6");
    expect(legalRes.supportBreakdown.sheetOnly.some((s) => s.id === "track")).toBe(true);
    expect(
      legalRes.supportBreakdown.sheetOnly.some(
        (s) => s.id === "justiciar" && s.note.includes("Manha Urbana +4") && s.note.includes("algemas"),
      ),
    ).toBe(true);

    // 2. Caso legado (Guerreiro 6 / Justiciar 7 — sem alterar composição nem inventar progressão):
    // deve reprovar honestamente a entrada pelo limite cruzado de Guerreiro 6 (4 < 5) e talentos faltantes.
    const legacyKaelFixture = characterBlueprintSchema.parse({
      name: "Kael Legado",
      mode: "custom",
      raceId: "human",
      classId: "fighter",
      level: 13,
      classes: [
        { classId: "fighter", level: 6 },
        { classId: "justiciar", level: 7 },
      ],
      alignment: "LB",
      pointBuyBudget: 32,
      baseScores: { str: 16, dex: 12, con: 16, int: 14, wis: 10, cha: 8 },
      levelScores: { str: 1, dex: 2 },
      feats: ["power-attack", "weapon-focus", "weapon-specialization"],
      weaponFocusId: "greatsword",
      skillRanks: {
        "gather-information": 5,
        search: 5,
        survival: 5,
      },
      weaponId: "greatsword",
      armorId: "full-plate",
      shieldId: null,
    });
    const legacyRes = compileAndValidateCharacterBlueprint(legacyKaelFixture, { seed: 708 });
    expect(legacyRes.valid).toBe(false);
    const prereqError = legacyRes.errors.find((e) => e.code === "PRESTIGE_PREREQUISITE_FAILED");
    expect(prereqError).toBeDefined();
    expect(prereqError!.message).toContain("máx. cruzada no nv 6: 4");
    expect(prereqError!.message).toContain("Rastrear");
    expect(prereqError!.message).toContain("Obter Informação");
  });
});
