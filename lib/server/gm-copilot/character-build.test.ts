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

    const nbEn = queryCharacterCatalog(
      characterCatalogFilterSchema.parse({
        category: "feats",
        search: "Natural Bond",
      }),
    ) as { items: Array<{ id: string; name: string; supportStatus: string }> };
    expect(nbEn.items.find((f) => f.id === "natural-bond")).toMatchObject({
      id: "natural-bond",
      name: "Vínculo Natural",
      supportStatus: "executable",
    });

    const nbPt = queryCharacterCatalog(
      characterCatalogFilterSchema.parse({
        category: "feats",
        search: "Vínculo Natural",
      }),
    ) as { items: Array<{ id: string; supportStatus: string }> };
    expect(nbPt.items.some((f) => f.id === "natural-bond")).toBe(true);

    const nbFighter = queryCharacterCatalog(
      characterCatalogFilterSchema.parse({
        category: "feats",
        classId: "fighter",
        search: "Natural Bond",
      }),
    ) as { items: Array<{ id: string }> };
    expect(nbFighter.items).toHaveLength(0);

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

  it("Metamorfo de Guerra + equipamentos compostos (Cinto da Força do Gigante +4 e Couro de Dragão): catálogo honesto e bloqueio de armadura metálica para Druida", () => {
    // 1. Catálogo expõe warshaper como sheet-only com bloqueios explícitos (e fora de onlyExecutable)
    const allPrestige = queryCharacterCatalog(
      characterCatalogFilterSchema.parse({
        category: "prestige_classes",
        limit: 40,
      }),
    ) as {
      items: Array<{ id: string; supportStatus: string; supportTier: string; blockers: string[] }>;
    };
    const ws = allPrestige.items.find((p) => p.id === "warshaper");
    expect(ws).toBeDefined();
    expect(ws?.supportStatus).toBe("executable");
    expect(ws?.supportTier).toBe("executable");
    expect(ws?.blockers).toEqual([]);

    const execOnly = queryCharacterCatalog(
      characterCatalogFilterSchema.parse({
        category: "prestige_classes",
        onlyExecutable: true,
        limit: 40,
      }),
    ) as { items: Array<{ id: string }> };
    expect(execOnly.items.some((p) => p.id === "warshaper")).toBe(true);
    expect(execOnly.items.some((p) => p.id === "justiciar")).toBe(true);

    // 2. Equipamento expõe Cinto da Força do Gigante +4 e armaduras de couro de dragão para Druida (filtrando metálicas)
    const waistItems = queryCharacterCatalog(
      characterCatalogFilterSchema.parse({
        category: "equipment",
        equipmentSlot: "waist",
        search: "gigante",
      }),
    ) as { items: Array<{ id: string; priceGp: number }> };
    expect(waistItems.items.some((i) => i.id === "belt-giant-strength-4" && i.priceGp === 16_000)).toBe(
      true,
    );

    const druidArmors = queryCharacterCatalog(
      characterCatalogFilterSchema.parse({
        category: "equipment",
        classId: "druid",
        level: 13,
        equipmentSlot: "armor",
        limit: 40,
      }),
    ) as { items: Array<{ id: string }> };
    expect(druidArmors.items.some((i) => i.id === "breastplate--mat-dragonhide")).toBe(true);
    expect(druidArmors.items.some((i) => i.id === "breastplate")).toBe(false);

    // 3. Druida tentando vestir armadura metálica comum é bloqueado; peitoral de couro de dragão + cinto +4 são aceitos!
    const metalDruid = characterBlueprintSchema.parse({
      name: "Druida Metal Bloqueado",
      mode: "auto",
      raceId: "human",
      classId: "druid",
      level: 8,
      alignment: "NB",
      pointBuyBudget: 28,
      armorId: "breastplate",
    });
    const metalRes = compileAndValidateCharacterBlueprint(metalDruid, { seed: 901 });
    expect(metalRes.valid).toBe(false);
    expect(metalRes.errors.some((e) => e.code === "DRUID_METAL_ARMOR_FORBIDDEN")).toBe(true);

    const dragonhideDruid = characterBlueprintSchema.parse({
      name: "Druida Metamorfo Auto",
      mode: "auto",
      raceId: "human",
      classId: "druid",
      level: 13,
      classes: [
        { classId: "druid", level: 8 },
        { classId: "warshaper", level: 5 },
      ],
      deityId: "ehlonna",
      alignment: "NB",
      pointBuyBudget: 32,
      armorId: "breastplate--mat-dragonhide",
      gear: { waist: "belt-giant-strength-4" },
    });
    const dhRes = compileAndValidateCharacterBlueprint(dragonhideDruid, { seed: 902 });
    expect(dhRes.valid).toBe(true);
    expect(dhRes.combatantSmoke?.bab).toBe(9);
    expect(dhRes.combatantSmoke?.casterLevel).toBe(8);
    expect(dhRes.combatantSmoke?.druidWildShapePerDay).toBe(3);
    expect(dhRes.build?.inventoryInstances?.some((i) => i.itemId === "breastplate--mat-dragonhide")).toBe(
      true,
    );
    expect(dhRes.supportBreakdown.sheetOnly.some((s) => s.id === "warshaper")).toBe(false);
    expect(dhRes.supportBreakdown.executable.some((s) => s.id === "warshaper")).toBe(true);
  });

  it("Contrato único de importação legada GM: bloqueia sem autorização, rejeita burla de pré-requisito e valida fixtures sintéticos (Summit e conjurador estilo Baltazar)", () => {
    const syntheticSummit = characterBlueprintSchema.parse({
      name: "Fixture Metamorfo Legado",
      mode: "custom",
      raceId: "human",
      classId: "druid",
      level: 13,
      classes: [
        { classId: "druid", level: 8 },
        { classId: "warshaper", level: 5 },
      ],
      deityId: "ehlonna",
      alignment: "NB",
      abilityMethod: "gm-legacy-import",
      baseScores: { str: 16, dex: 16, con: 14, int: 12, wis: 14, cha: 8 },
      levelScores: { wis: 3 },
      feats: [],
      skillRanks: {},
      weaponId: "quarterstaff",
      armorId: null,
      shieldId: null,
      gear: { waist: "belt-giant-strength-4" },
      legacyImport: {
        sourceSystem: "dvinte-legacy",
        sourceRef: "characterview/synthetic-fixture",
        abilityPolicy: "legacy-declared",
        abilityAuditNote: "Atributos rolados na campanha legada (acima de 32 pts); distribuição exata dos 3 aumentos pendente.",
        historicalMaxHp: 111,
        hpDivergenceReason: "PV rolados por nível no legado (111 PV vs. média SRD 94 PV).",
        historicalBuffNotes: [
          "Recitação (+2 ataque, CA e resistências)",
          "Vigor Menor em Massa",
          "Círculo Mágico contra o Mal (+2 legado)",
          "Ira Justa dos Fiéis (+3 ataque/dano)",
        ],
        allowIncompleteChoices: true,
        pendingReviewItems: [
          { area: "equipment", summary: "Armadura de Dragão (+6 CA, DES máx +4, pen 3, 12 kg) aguarda revisão do Mestre." },
          { area: "other", summary: "Origem do dano sônico (+1d6) em ataques naturais aguarda confirmação." },
          { area: "feats", summary: "Talentos originais não constam no snapshot legado." },
          { area: "skills", summary: "Graduações de perícias não constam no snapshot legado." },
          { area: "forms", summary: "Formas animais familiares e companheiro animal pendentes." },
        ],
      },
    });

    // 1. Sem autorização GM -> REJEITADO!
    const unauthorized = compileAndValidateCharacterBlueprint(syntheticSummit, { seed: 1301 });
    expect(unauthorized.valid).toBe(false);
    expect(unauthorized.errors.some((e) => e.code === "LEGACY_IMPORT_NOT_AUTHORIZED")).toBe(true);

    // 2. Com autorização GM -> ACEITO com auditoria, PV histórico 111 (canônico 94), buffs só em notas e previewHash determinístico!
    const authorizedA = compileAndValidateCharacterBlueprint(syntheticSummit, {
      seed: 1301,
      allowLegacyImport: true,
      legacyImportActor: {
        userId: "gm-user-1",
        campaignId: "camp-test-1",
        authorizedAt: "2026-12-24T18:00:00.000Z",
      },
    });
    const authorizedB = compileAndValidateCharacterBlueprint(syntheticSummit, {
      seed: 1301,
      allowLegacyImport: true,
      legacyImportActor: {
        userId: "gm-user-1",
        campaignId: "camp-test-1",
        authorizedAt: "2026-12-24T18:05:00.000Z",
      },
    });
    expect(authorizedA.valid).toBe(true);
    expect(authorizedA.status).toBe("valid_with_warnings");
    expect(authorizedA.previewHash).toBe(authorizedB.previewHash);
    // Contrato unificado legado: rascunho incompleto (`allowIncompleteChoices: true`) NÃO gera combatantSmoke executável
    expect(authorizedA.combatantSmoke).toBeNull();
    expect(authorizedA.summary?.hp).toBe(111);
    expect(authorizedA.summary?.canonicalHp).toBe(94);
    expect(authorizedA.summary?.hpDivergence).toBe(17);
    expect(authorizedA.summary?.bab).toBe(9);
    // Buffs históricos NÃO aumentam resistências/CA permanentes: Fort 10+2=12, Ref 3+3=6, Von 7+3=10
    expect(authorizedA.summary?.saves).toEqual({ fort: 12, ref: 6, will: 10 });
    const smokeCombatant = combatantFromBuild(authorizedA.build!, { x: 0, y: 0 });
    expect(smokeCombatant.maxHp).toBe(111);
    expect(smokeCombatant.casterLevel).toBe(8);
    expect(smokeCombatant.wildShapeUsesMax).toBe(3);
    // Talentos pendentes não foram preenchidos silenciosamente!
    expect(authorizedA.build?.feats).toEqual([]);
    expect(authorizedA.build?.legacyImport?.pendingReviewItems).toHaveLength(5);

    // 3. Mesmo autorizado, importação legada NUNCA burla pré-requisitos de PrC (Druida 4 / Metamorfo 1 falha!)
    const illegalPrC = characterBlueprintSchema.parse({
      ...syntheticSummit,
      level: 5,
      classes: [
        { classId: "druid", level: 4 },
        { classId: "warshaper", level: 1 },
      ],
      levelScores: { wis: 1 },
      legacyImport: {
        ...syntheticSummit.legacyImport!,
        historicalMaxHp: 40,
      },
    });
    const illegalRes = compileAndValidateCharacterBlueprint(illegalPrC, {
      seed: 1302,
      allowLegacyImport: true,
      legacyImportActor: { userId: "gm-user-1", campaignId: "camp-test-1" },
    });
    expect(illegalRes.valid).toBe(false);
    expect(illegalRes.errors.some((e) => e.code === "PRESTIGE_PREREQUISITE_FAILED")).toBe(true);

    // 4. Contrato único reutilizável para outro herói legado (ex.: conjurador arcano estilo Baltazar)
    const syntheticArcaneLegacy = characterBlueprintSchema.parse({
      name: "Fixture Arcano Legado",
      mode: "custom",
      raceId: "human",
      classId: "sorcerer",
      level: 13,
      alignment: "LN",
      abilityMethod: "gm-legacy-import",
      baseScores: { str: 10, dex: 14, con: 14, int: 14, wis: 12, cha: 18 },
      levelScores: { cha: 3 },
      feats: ["improved-initiative", "spell-focus"],
      spellFocusSchool: "evocation",
      skillRanks: { concentration: 16, spellcraft: 16 },
      weaponId: "quarterstaff",
      armorId: null,
      shieldId: null,
      legacyImport: {
        sourceSystem: "dvinte-legacy",
        sourceRef: "characterview/synthetic-arcane",
        abilityPolicy: "legacy-declared",
        abilityAuditNote: "Atributos rolados na mesa legada (conjurador arcano).",
        historicalMaxHp: 68,
        hpDivergenceReason: "PV rolados (68 PV vs. média SRD 66 PV).",
        allowIncompleteChoices: true,
        pendingReviewItems: [
          { area: "feats", summary: "4 talentos restantes aguardam confirmação do jogador." },
        ],
      },
    });
    const arcaneRes = compileAndValidateCharacterBlueprint(syntheticArcaneLegacy, {
      seed: 1303,
      allowLegacyImport: true,
      legacyImportActor: { userId: "gm-user-1", campaignId: "camp-test-1" },
    });
    expect(arcaneRes.valid).toBe(true);
    expect(arcaneRes.combatantSmoke).toBeNull();
    expect(arcaneRes.summary?.hp).toBe(68);
    expect(arcaneRes.summary?.canonicalHp).toBe(66);
    expect(arcaneRes.summary?.hpDivergence).toBe(2);
    expect(combatantFromBuild(arcaneRes.build!, { x: 0, y: 0 }).casterLevel).toBe(13);
  });
});
