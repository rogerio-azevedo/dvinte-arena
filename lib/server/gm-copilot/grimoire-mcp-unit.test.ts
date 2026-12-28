import { describe, expect, it } from "vitest";
import { equipItemByInstance } from "@/lib/game/inventory";
import { applyEconomyCommand } from "@/lib/server/economy";
import {
  CAMPAIGN_HERO_GRIMOIRE_SCOPES,
  CAMPAIGN_HERO_SHOP_SCOPES,
  CHARACTER_ECONOMY_SCOPES,
  CHARACTER_GRIMOIRE_SCOPES,
  GM_CAMPAIGN_TABLE_SCOPES,
  GM_COPILOT_OAUTH_SCOPES,
  GM_COPILOT_SCOPE_DESCRIPTORS,
  GM_COPILOT_SCOPES,
  MCP_ECONOMY_SCOPES,
  MCP_GRIMOIRE_SCOPES,
} from "@/lib/game/gm-copilot/scopes";
import type { CharacterBuild, HeroVitals } from "@/lib/rules/types";
import {
  buildMcpGrimoireViewPayload,
  computeCharacterGrimoireStateHash,
  GrimoireMcpOperationSchema,
  inspectGrimoireAmbiguities,
  listCharacterSpellOptions,
  simulateCharacterGrimoireChanges,
} from "@/lib/server/grimoire-mcp";
import {
  assertCharacterGrimoireInvariants,
  computeGrimoirePreviewHash,
} from "@/lib/server/grimoire-quote-exec";
import { executeCharacterGrimoireChangesInputSchema } from "./grimoire-tools";

function makeSyntheticClericRamza(): CharacterBuild {
  return {
    id: "synth-cleric-1",
    ownerId: "user-1",
    name: "Clérigo Sintético Teste",
    raceId: "human",
    classId: "cleric",
    level: 13,
    alignment: "LB",
    deityId: "pelor",
    classes: [
      { classId: "cleric", level: 7 },
      { classId: "church-inquisitor", level: 1, advancesClassId: "cleric" },
      { classId: "radiant-servant-of-pelor", level: 5, advancesClassId: "cleric" },
    ],
    domains: ["domain:healing", "domain:strength", "domain:sun", "domain:spell"],
    gmApprovedRituals: ["spell-domain-gm-approval"],
    // Base WIS 18 + 3 level + 6 periapt = 27 (+8 mod -> +2 bonus slots at 3rd circle)
    // Cleric effective table level 13 -> base 3rd circle slots = 5; 5 + 2 = 7 normal slots (or WIS 30 -> +3 -> 8 normal slots!)
    // Use base WIS 19 + 3 level + 6 periapt = 28 (+9 -> +2); wait: table GRIMOIRE_BONUS_SPELLS[9] = [3,2,2,...], [10] = [3,3,2,...], [11] = [3,3,3,...]!
    // At Cleric 15 (base 3rd=5) or Cleric 17 (base 3rd=5) + WIS mod +11 (WIS 32) -> 5 + 3 = 8 normal slots of 3rd!
    // Or Cleric 13 with base 3rd=5 + 3 bonus = 8 normal slots! Let's check exact WIS needed:
    // Cleric 13 base slots: let's check via buildGrimoireView in test!
    baseScores: { str: 14, dex: 10, con: 14, int: 10, wis: 18, cha: 16 },
    levelScores: { wis: 3 },
    skillRanks: { concentration: 16, spellcraft: 12 },
    feats: ["extra-turning", "extend-spell", "persistent-spell", "divine-metamagic"],
    divineMetamagicFeatId: "persistent-spell",
    weaponId: "mace",
    armorId: "chain-shirt",
    shieldId: "heavy-steel",
    gear: { neck: "periapt-wisdom-6" },
    spells: [],
    xp: 78_000,
    goldCp: 500_000,
    grimoire: {
      preparedSpells: {
        "1": ["divine-favor", "bless"],
        "3": ["dispel-magic"],
      },
      domainPreparedSpells: {
        "3": "anyspell",
        "6": "anyspell-greater",
      },
      revision: 2,
    },
  };
}

function makeSyntheticWizardSpecialist(): CharacterBuild {
  return {
    id: "synth-wiz-1",
    ownerId: "user-1",
    name: "Mago Evocador Sintético",
    raceId: "elf",
    classId: "wizard",
    level: 7,
    alignment: "NB",
    baseScores: { str: 8, dex: 14, con: 12, int: 18, wis: 10, cha: 10 },
    skillRanks: { concentration: 10, spellcraft: 10, "knowledge-arcana": 10 },
    feats: ["scribe-scroll", "extend-spell", "spell-focus"],
    spellFocusSchool: "evocation",
    wizardSpecialtySchool: "evocation",
    wizardProhibitedSchools: ["necromancy", "enchantment"],
    weaponId: "quarterstaff",
    armorId: null,
    shieldId: null,
    spells: [],
    xp: 21_000,
    goldCp: 100_000,
    grimoire: {
      spellbook: ["magic-missile", "fireball", "shield", "mage-armor"],
      preparedSpells: {
        "1": ["magic-missile"],
      },
      revision: 1,
    },
  };
}

function makeSyntheticSorcerer(): CharacterBuild {
  return {
    id: "synth-sorc-1",
    ownerId: "user-1",
    name: "Feiticeira Sintética",
    raceId: "human",
    classId: "sorcerer",
    level: 4,
    alignment: "CB",
    baseScores: { str: 8, dex: 14, con: 12, int: 10, wis: 10, cha: 18 },
    skillRanks: { concentration: 7, spellcraft: 7 },
    feats: ["improved-initiative", "toughness"],
    weaponId: "quarterstaff",
    armorId: null,
    shieldId: null,
    spells: [],
    xp: 6_000,
    goldCp: 10_000,
    grimoire: {
      knownSpells: ["magic-missile", "shield", "mage-armor"],
      revision: 0,
    },
  };
}

function makeSyntheticMulticlassSpontaneous(): CharacterBuild {
  return {
    id: "synth-multi-spont-1",
    ownerId: "user-1",
    name: "Feiticeiro Bardo Sintético",
    raceId: "human",
    classId: "sorcerer",
    level: 6,
    alignment: "CN",
    classes: [
      { classId: "sorcerer", level: 3 },
      { classId: "bard", level: 3 },
    ],
    baseScores: { str: 10, dex: 14, con: 12, int: 12, wis: 10, cha: 18 },
    skillRanks: { concentration: 9, spellcraft: 9 },
    feats: ["improved-initiative", "toughness"],
    weaponId: "quarterstaff",
    armorId: null,
    shieldId: null,
    spells: [],
    xp: 15_000,
    grimoire: {
      knownSpells: ["magic-missile", "grease"],
      revision: 1,
    },
  };
}

describe("P0 — MCP Grimório: Escopos, Leitura Canônica, Opções e Preview Puro", () => {
  it("expõe os 4 novos escopos de grimório estritamente separados de economia e campanha", () => {
    expect(CHARACTER_GRIMOIRE_SCOPES).toEqual([
      "character:grimoire:read",
      "character:grimoire:write",
    ]);
    expect(CAMPAIGN_HERO_GRIMOIRE_SCOPES).toEqual([
      "campaign:grimoire:read",
      "campaign:grimoire:write",
    ]);

    for (const s of MCP_GRIMOIRE_SCOPES) {
      expect(GM_COPILOT_SCOPES).toContain(s);
      expect(GM_COPILOT_OAUTH_SCOPES).toContain(s);
      expect(MCP_ECONOMY_SCOPES).not.toContain(s);
      expect(CHARACTER_ECONOMY_SCOPES).not.toContain(s);
      expect(CAMPAIGN_HERO_SHOP_SCOPES).not.toContain(s);
      expect(GM_CAMPAIGN_TABLE_SCOPES).not.toContain(s);
      expect(GM_COPILOT_SCOPE_DESCRIPTORS.some((d) => d.scope === s)).toBe(true);
    }
  });

  it("rejeita ações proibidas no discriminador MCP (set-domains, rest, clear-anyspell, forget)", () => {
    expect(
      GrimoireMcpOperationSchema.safeParse({
        action: "set-domains",
        domains: ["domain:fire"],
      }).success,
    ).toBe(false);
    expect(
      GrimoireMcpOperationSchema.safeParse({
        action: "rest",
        clearPrepared: true,
      }).success,
    ).toBe(false);
    expect(
      GrimoireMcpOperationSchema.safeParse({
        action: "clear-anyspell",
        domainSlotCircle: 3,
      }).success,
    ).toBe(false);
    expect(
      GrimoireMcpOperationSchema.safeParse({
        action: "forget",
        spellId: "magic-missile",
      }).success,
    ).toBe(false);
    // unprepare normal exige occurrenceIndex exato
    expect(
      GrimoireMcpOperationSchema.safeParse({
        action: "unprepare",
        spellId: "bless",
        slotCircle: 1,
        slotKind: "normal",
        storageKey: "1",
      }).success,
    ).toBe(false);
  });

  it("leitura global não inventa consumo diário; leitura gm_hero projeta espaços gastos reais", () => {
    const cleric = makeSyntheticClericRamza();
    const globalView = buildMcpGrimoireViewPayload({
      build: cleric,
      contextType: "global",
      vitals: null,
    });
    expect(globalView.runtimeState.mode).toBe("global_snapshot_only");
    expect(globalView.runtimeState.hasDailyConsumptionClock).toBe(false);
    const circle1 = globalView.progressions[0]!.circles.find((c) => c.circle === 1)!;
    expect(circle1.normal.spent).toBeNull();
    expect(circle1.normal.occurrences[0]!.entryId).toBe("prep:cleric:1:0:divine-favor");
    expect(circle1.normal.occurrences[0]!.storageKey).toBe("1");
    expect(circle1.normal.occurrences[0]!.occurrenceIndex).toBe(0);

    const vitals: HeroVitals = {
      currentHp: 100,
      conditions: [],
      spentPreparedEntryIds: ["prep:cleric:1:0:divine-favor"],
      spellRestEpoch: 3,
      updatedAt: "2026-12-26T20:00:00.000Z",
    };
    const heroView = buildMcpGrimoireViewPayload({
      build: cleric,
      contextType: "gm_hero",
      vitals,
    });
    expect(heroView.runtimeState.mode).toBe("campaign_hero_vitals");
    expect(heroView.runtimeState.hasDailyConsumptionClock).toBe(true);
    const heroCircle1 = heroView.progressions[0]!.circles.find((c) => c.circle === 1)!;
    expect(heroCircle1.normal.spent).toBe(1);
    expect(heroCircle1.normal.remaining).toBe(1);
    expect(heroCircle1.normal.occurrences[0]!.spent).toBe(true);
    expect(heroCircle1.normal.occurrences[1]!.spent).toBe(false);
  });

  it("detecta ambiguidade de knownSpells em multiclasse espontânea e bloqueia learn no preview", () => {
    const multi = makeSyntheticMulticlassSpontaneous();
    const ambiguities = inspectGrimoireAmbiguities(multi);
    expect(ambiguities.some((a) => a.code === "AMBIGUOUS_MULTI_SPONTANEOUS_KNOWN")).toBe(true);

    // listCharacterSpellOptions exige listId explícito quando há 2+ progressões
    const noList = listCharacterSpellOptions(multi, {
      slotKind: "all",
      onlyEligible: false,
      onlyInSpellbook: false,
      onlyRuntimeExecutable: false,
      page: 1,
      pageSize: 20,
    });
    expect(noList.ok).toBe(false);
    if (!noList.ok) expect(noList.code).toBe("AMBIGUOUS_PROGRESSION");

    // preview bloqueia learn em multiclasse espontânea ambígua
    const sim = simulateCharacterGrimoireChanges(
      multi,
      [{ action: "learn", spellId: "charm-person", listId: "sorcerer" }],
      { contextType: "global" },
    );
    expect(sim.valid).toBe(false);
    expect(sim.errors[0]?.code).toBe("AMBIGUOUS_MULTI_SPONTANEOUS_KNOWN");
  });

  it("list_character_spell_options filtra por nome PT/EN/acentos, círculo, escola e bloqueia descritor [Mau] em Clérigo Bondoso", () => {
    const cleric = makeSyntheticClericRamza();
    const res = listCharacterSpellOptions(cleric, {
      circle: 3,
      query: "dissipar",
      slotKind: "all",
      onlyEligible: false,
      onlyInSpellbook: false,
      onlyRuntimeExecutable: false,
      page: 1,
      pageSize: 20,
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.items.some((i) => i.spellId === "dispel-magic")).toBe(true);

    // Magia com descritor [Mau] (animate-dead) marcada como inelegível para Clérigo LB de Pelor
    const evilRes = listCharacterSpellOptions(cleric, {
      circle: 3,
      query: "animate-dead",
      slotKind: "all",
      onlyEligible: false,
      onlyInSpellbook: false,
      onlyRuntimeExecutable: false,
      page: 1,
      pageSize: 20,
    });
    expect(evilRes.ok).toBe(true);
    if (!evilRes.ok) return;
    const animDead = evilRes.items.find((i) => i.spellId === "animate-dead");
    expect(animDead).toBeDefined();
    expect(animDead!.eligibleToPrepareNormal).toBe(false);
    expect(animDead!.ineligibleReasons.some((r) => /\[Mau\]/i.test(r))).toBe(true);

    // Preview também bloqueia preparar magia [Mau] em Clérigo Bondoso
    const simEvil = simulateCharacterGrimoireChanges(
      cleric,
      [{ action: "prepare", spellId: "animate-dead", slotCircle: 3, slotKind: "normal", quantity: 1 }],
      { contextType: "global" },
    );
    expect(simEvil.valid).toBe(false);
    expect(simEvil.errors[0]?.message).toMatch(/\[Mau\]/i);
  });

  it("Mago especialista bloqueia escola proibida e bloqueia learn gratuito no preview", () => {
    const wiz = makeSyntheticWizardSpecialist();
    const wizBeforeJson = JSON.stringify(wiz);

    // Bloqueia learn gratuito
    const freeLearn = simulateCharacterGrimoireChanges(
      wiz,
      [{ action: "learn", spellId: "haste" }],
      { contextType: "global" },
    );
    expect(freeLearn.valid).toBe(false);
    expect(freeLearn.errors[0]?.code).toBe("WIZARD_LEARN_REQUIRES_INSCRIPTION");

    // Bloqueia escola proibida (enchantment: sleep / charm-person) mesmo se estivesse no spellbook
    const wizWithProhibitedInBook: CharacterBuild = {
      ...wiz,
      grimoire: {
        ...wiz.grimoire,
        spellbook: [...(wiz.grimoire?.spellbook ?? []), "charm-person"],
      },
    };
    const prepProhibited = simulateCharacterGrimoireChanges(
      wizWithProhibitedInBook,
      [{ action: "prepare", spellId: "charm-person", slotCircle: 1, slotKind: "normal", quantity: 1 }],
      { contextType: "global" },
    );
    expect(prepProhibited.valid).toBe(false);
    expect(prepProhibited.errors[0]?.message).toMatch(/escola proibida/i);

    // Prepara magia inscrita de escola permitida com sucesso e sem mutar objeto original
    const prepOk = simulateCharacterGrimoireChanges(
      wiz,
      [{ action: "prepare", spellId: "fireball", slotCircle: 3, slotKind: "normal", quantity: 1 }],
      { contextType: "global" },
    );
    expect(prepOk.valid).toBe(true);
    expect(prepOk.grimoireRevisionAfter).toBe(2);
    expect(JSON.stringify(wiz)).toBe(wizBeforeJson);
  });

  it("Clérigo com 5 domínios mantém normal e domínio separados e não extrapola capacidade", () => {
    // Clérigo efetivo 17 com SAB 32 (+11 -> +3 bônus no 3º círculo): 5 base + 3 bônus = 8 espaços normais + 1 domínio
    const highClericRaw: CharacterBuild = {
      ...makeSyntheticClericRamza(),
      level: 17,
      classes: [
        { classId: "cleric", level: 11 },
        { classId: "church-inquisitor", level: 1, advancesClassId: "cleric" },
        { classId: "radiant-servant-of-pelor", level: 5, advancesClassId: "cleric" },
      ],
      baseScores: { str: 14, dex: 10, con: 14, int: 10, wis: 22, cha: 16 },
      levelScores: { wis: 4 },
      gear: {},
      goldCp: 10_000_000,
      grimoire: {
        preparedSpells: {},
        domainPreparedSpells: {},
        revision: 0,
      },
    };
    const bought = applyEconomyCommand(highClericRaw, {
      action: "buy",
      itemId: "periapt-wisdom-6",
      quantity: 1,
    });
    if (!bought.ok) throw new Error(bought.error);
    const periaptInst = bought.build.inventoryInstances!.at(-1)!;
    const eq = equipItemByInstance(bought.build, {
      instanceId: periaptInst.instanceId,
      slot: "neck",
    });
    if (!eq.ok) throw new Error(eq.error);
    const highCleric = eq.build; // SAB 22 + 4 + 6 = 32 (+11 -> +3 bônus 3º -> 5 + 3 = 8 normais + 1 domínio)

    const view = buildMcpGrimoireViewPayload({
      build: highCleric,
      contextType: "global",
      vitals: null,
    });
    expect(view.activeDomains).toEqual(
      expect.arrayContaining([
        "domain:healing",
        "domain:strength",
        "domain:sun",
        "domain:spell",
        "domain:inquisition",
      ]),
    );
    const c3 = view.progressions[0]!.circles.find((c) => c.circle === 3)!;
    expect(c3.normal.cap).toBe(8);
    expect(c3.domain.cap).toBe(1);

    // 8 slots normais + 1 domínio cabem exatamente
    const ok8 = simulateCharacterGrimoireChanges(
      highCleric,
      [
        { action: "prepare", spellId: "dispel-magic", slotCircle: 3, slotKind: "normal", quantity: 8 },
        { action: "prepare", spellId: "anyspell", slotCircle: 3, slotKind: "domain", quantity: 1 },
      ],
      { contextType: "global" },
    );
    expect(ok8.valid).toBe(true);
    expect(ok8.circleDiffs[0]?.normalAfter).toHaveLength(8);
    expect(ok8.circleDiffs[0]?.domainAfter).toBe("anyspell");

    // 9º slot normal falha
    const over9 = simulateCharacterGrimoireChanges(
      highCleric,
      [{ action: "prepare", spellId: "dispel-magic", slotCircle: 3, slotKind: "normal", quantity: 9 }],
      { contextType: "global" },
    );
    expect(over9.valid).toBe(false);
  });

  it("bloqueia remoção/substituição/reordenação de slot gasto e permite preencher vaga livre posterior", () => {
    const cleric = makeSyntheticClericRamza();
    const vitals: HeroVitals = {
      currentHp: 100,
      conditions: [],
      spentPreparedEntryIds: ["prep:cleric:1:1:bless"],
      updatedAt: "2026-12-26T20:00:00.000Z",
    };

    // Remover o índice 1 (gasto) falha
    const removeSpent = simulateCharacterGrimoireChanges(
      cleric,
      [
        {
          action: "unprepare",
          spellId: "bless",
          slotCircle: 1,
          slotKind: "normal",
          storageKey: "1",
          occurrenceIndex: 1,
        },
      ],
      { contextType: "gm_hero", vitals },
    );
    expect(removeSpent.valid).toBe(false);
    expect(removeSpent.errors[0]?.code).toBe("SPENT_SLOT_MUTATION_BLOCKED");

    // Remover o índice 0 (antes do gasto no índice 1!) deslocaria o índice do gasto -> também falha!
    const shiftSpent = simulateCharacterGrimoireChanges(
      cleric,
      [
        {
          action: "unprepare",
          spellId: "divine-favor",
          slotCircle: 1,
          slotKind: "normal",
          storageKey: "1",
          occurrenceIndex: 0,
        },
      ],
      { contextType: "gm_hero", vitals },
    );
    expect(shiftSpent.valid).toBe(false);
    expect(shiftSpent.errors[0]?.code).toBe("SPENT_SLOT_MUTATION_BLOCKED");

    // Preencher vaga livre posterior no mesmo círculo (índice 2) continua legal!
    const fillTrailing = simulateCharacterGrimoireChanges(
      cleric,
      [
        {
          action: "prepare",
          spellId: "shield-of-faith",
          slotCircle: 1,
          slotKind: "normal",
          quantity: 1,
        },
      ],
      { contextType: "gm_hero", vitals },
    );
    expect(fillTrailing.valid).toBe(true);
  });

  it("Feiticeiro aprende conhecida dentro do limite e rejeita acima do limite", () => {
    const sorc = makeSyntheticSorcerer();
    // Nível 4 Feiticeiro conhece 3 de 1º círculo (já tem 3) e 1 de 2º círculo (tem 0)
    const over1 = simulateCharacterGrimoireChanges(
      sorc,
      [{ action: "learn", spellId: "grease" }],
      { contextType: "global" },
    );
    expect(over1.valid).toBe(false);

    const ok2 = simulateCharacterGrimoireChanges(
      sorc,
      [{ action: "learn", spellId: "mirror-image" }],
      { contextType: "global" },
    );
    expect(ok2.valid).toBe(true);
    expect(ok2.finalBuild.grimoire?.knownSpells).toContain("mirror-image");
  });

  it("stateFingerprint muda com equipamento, domínios, grimório, pergaminhos ou vitals gastos", () => {
    const cleric = makeSyntheticClericRamza();
    const baseHash = computeCharacterGrimoireStateHash({
      build: cleric,
      contextType: "gm_hero",
      heroRevision: 1,
      vitals: { currentHp: 90, conditions: [], spentPreparedEntryIds: [], updatedAt: "2026-12-26T00:00:00Z" },
      sessionSnapshot: null,
      policySnapshotHash: "pol-1",
    });

    const changedGearHash = computeCharacterGrimoireStateHash({
      build: { ...cleric, gear: { neck: "periapt-wisdom-4" } },
      contextType: "gm_hero",
      heroRevision: 1,
      vitals: { currentHp: 90, conditions: [], spentPreparedEntryIds: [], updatedAt: "2026-12-26T00:00:00Z" },
      sessionSnapshot: null,
      policySnapshotHash: "pol-1",
    });
    expect(changedGearHash).not.toBe(baseHash);

    const changedVitalsHash = computeCharacterGrimoireStateHash({
      build: cleric,
      contextType: "gm_hero",
      heroRevision: 1,
      vitals: {
        currentHp: 90,
        conditions: [],
        spentPreparedEntryIds: ["prep:cleric:1:0:divine-favor"],
        updatedAt: "2026-12-26T00:00:00Z",
      },
      sessionSnapshot: null,
      policySnapshotHash: "pol-1",
    });
    expect(changedVitalsHash).not.toBe(baseHash);
  });

  it("P1 — rejeita boolean arbitrário 'confirmed: true' no schema estrito de execução", () => {
    const parsed = executeCharacterGrimoireChangesInputSchema.safeParse({
      quoteId: "11111111-1111-4111-8111-111111111111",
      previewHash: "a".repeat(64),
      idempotencyKey: "grim-key-001",
      contextType: "global",
      characterId: "synth-cleric-1",
      expectedRevision: 2,
      confirmed: true,
    });
    expect(parsed.success).toBe(false);
  });

  it("P1 — invariantes pré-commit bloqueiam qualquer alteração em ouro, XP, equipamento ou domínios", () => {
    const cleric = makeSyntheticClericRamza();
    const sim = simulateCharacterGrimoireChanges(
      cleric,
      [{ action: "prepare", spellId: "shield-of-faith", slotCircle: 1, slotKind: "normal", quantity: 1 }],
      { contextType: "global" },
    );
    expect(sim.valid).toBe(true);
    expect(() => assertCharacterGrimoireInvariants(cleric, sim.finalBuild)).not.toThrow();

    // Alteração indevida em ouro
    expect(() =>
      assertCharacterGrimoireInvariants(cleric, {
        ...sim.finalBuild,
        goldCp: (cleric.goldCp ?? 0) - 100,
      }),
    ).toThrow(/goldCp/);

    // Alteração indevida em domínios
    expect(() =>
      assertCharacterGrimoireInvariants(cleric, {
        ...sim.finalBuild,
        domains: ["domain:fire"],
      }),
    ).toThrow(/domains/);

    // Hash de prévia é determinístico e muda quando a ordem das operações muda
    const h1 = computeGrimoirePreviewHash({
      userId: "u1",
      clientId: "c1",
      contextType: "global",
      characterId: cleric.id,
      campaignId: null,
      targetOwnerUserId: "u1",
      expectedRevision: 2,
      expectedGrimoireRevision: 2,
      stateFingerprint: "fp1",
      policySnapshotHash: "pol1",
      operations: [
        { action: "prepare", spellId: "bless", slotCircle: 1, slotKind: "normal", quantity: 1 },
        { action: "prepare", spellId: "shield-of-faith", slotCircle: 1, slotKind: "normal", quantity: 1 },
      ],
    });
    const h2 = computeGrimoirePreviewHash({
      userId: "u1",
      clientId: "c1",
      contextType: "global",
      characterId: cleric.id,
      campaignId: null,
      targetOwnerUserId: "u1",
      expectedRevision: 2,
      expectedGrimoireRevision: 2,
      stateFingerprint: "fp1",
      policySnapshotHash: "pol1",
      operations: [
        { action: "prepare", spellId: "shield-of-faith", slotCircle: 1, slotKind: "normal", quantity: 1 },
        { action: "prepare", spellId: "bless", slotCircle: 1, slotKind: "normal", quantity: 1 },
      ],
    });
    expect(h1).not.toBe(h2);
  });

  it("P1 — Druida prepara diretamente sem learn e rejeita learn", () => {
    const druid: CharacterBuild = {
      id: "synth-druid-1",
      ownerId: "user-1",
      name: "Druida Sintética",
      raceId: "human",
      classId: "druid",
      level: 7,
      alignment: "NB",
      baseScores: { str: 12, dex: 12, con: 14, int: 10, wis: 18, cha: 10 },
      skillRanks: { concentration: 10 },
      feats: ["natural-spell", "toughness"],
      weaponId: "quarterstaff",
      armorId: "leather",
      shieldId: null,
      spells: [],
      xp: 21_000,
      grimoire: { preparedSpells: {}, revision: 0 },
    };
    const badLearn = simulateCharacterGrimoireChanges(
      druid,
      [{ action: "learn", spellId: "barkskin" }],
      { contextType: "global" },
    );
    expect(badLearn.valid).toBe(false);
    expect(badLearn.errors[0]?.code).toBe("PREPARED_CLASS_NO_LEARN");

    const okPrep = simulateCharacterGrimoireChanges(
      druid,
      [{ action: "prepare", spellId: "barkskin", slotCircle: 2, slotKind: "normal", quantity: 1 }],
      { contextType: "global" },
    );
    expect(okPrep.valid).toBe(true);
    expect(okPrep.finalBuild.grimoire?.preparedSpells?.["2"]).toEqual(["barkskin"]);
  });

  it("P2 — Inscrição legítima de Mago (compra de pergaminho separada, tinta 100 PO/pág, Take-10, Grimório Abençoado, falhas atômicas)", () => {
    const wizBase = makeSyntheticWizardSpecialist();
    // 1. Comprar pergaminho arcano de Velocidade (haste, 3º círculo) via Loja NÃO inscreve a magia!
    const bought = applyEconomyCommand(wizBase, {
      action: "scroll-buy",
      spellId: "haste",
      tradition: "arcane",
    });
    expect(bought.ok).toBe(true);
    if (!bought.ok) return;
    const scrollInst = bought.build.inventoryInstances!.at(-1)!;
    expect(bought.build.grimoire?.spellbook).not.toContain("haste");

    // 2. Prévia informativa de inscrição de haste (P2 honesto sem relógio de downtime / capacidade de páginas):
    // valida regras/custo/páginas/Tomar 10, mas NÃO executa via MCP, NÃO debita PO, NÃO consome pergaminho e NÃO muta spellbook!
    const goldBefore = bought.build.goldCp ?? 0;
    const simOk = simulateCharacterGrimoireChanges(
      bought.build,
      [{ action: "inscribe", spellId: "haste", sourceInstanceId: scrollInst.instanceId }],
      { contextType: "global" },
    );
    expect(simOk.valid).toBe(true);
    expect(simOk.executableViaMcp).toBe(false);
    expect(simOk.totalCostCp).toBe(0); // zero débito executável pelo MCP
    expect(simOk.consumedResources[0]?.inkCostCp).toBe(30_000); // estimativa manual: 3 páginas × 100 PO = 300 PO
    expect(simOk.consumedResources[0]?.pagesRequired).toBe(3);
    expect(simOk.consumedResources[0]?.studyHours).toBe(24);
    expect(simOk.finalBuild.goldCp).toBe(goldBefore);
    expect(simOk.finalBuild.grimoire?.spellbook).not.toContain("haste");
    // Pergaminho permanece intacto (zero consumo sem relógio confiável)
    expect(
      simOk.finalBuild.inventoryInstances?.some((i) => i.instanceId === scrollInst.instanceId),
    ).toBe(true);

    // 3. Grimório Abençoado (blessed-book) projeta custo de tinta 0 PO (ainda preview-only sem relógio/páginas)
    const withBlessed: CharacterBuild = {
      ...bought.build,
      goldCp: 0,
      inventoryInstances: [
        ...(bought.build.inventoryInstances ?? []),
        {
          instanceId: "inst-blessed-1",
          itemId: "blessed-book",
          quantity: 1,
          identified: true,
          origin: "loot",
          rulesVersion: "srd-3.5-dvinte-v1",
        },
      ],
    };
    const simBlessed = simulateCharacterGrimoireChanges(
      withBlessed,
      [{ action: "inscribe", spellId: "haste", sourceInstanceId: scrollInst.instanceId }],
      { contextType: "global" },
    );
    expect(simBlessed.valid).toBe(true);
    expect(simBlessed.executableViaMcp).toBe(false);
    expect(simBlessed.totalCostCp).toBe(0);
    expect(simBlessed.finalBuild.goldCp).toBe(0);
    expect(simBlessed.consumedResources[0]?.usesBlessedBook).toBe(true);
    expect(simBlessed.consumedResources[0]?.inkCostCp).toBe(0);
    expect(simBlessed.finalBuild.grimoire?.spellbook).not.toContain("haste");

    // 4. Ouro insuficiente falha fechado (nunca saldo negativo!)
    const brokeWiz: CharacterBuild = { ...bought.build, goldCp: 10_000 }; // só 100 PO, precisa 300 PO
    const simBroke = simulateCharacterGrimoireChanges(
      brokeWiz,
      [{ action: "inscribe", spellId: "haste", sourceInstanceId: scrollInst.instanceId }],
      { contextType: "global" },
    );
    expect(simBroke.valid).toBe(false);
    expect(simBroke.errors[0]?.code).toBe("INSUFFICIENT_GOLD");

    // 5. Tomar 10 insuficiente (Identificar Mágica baixo) -> manual, nunca rola RNG no MCP!
    const lowSkillWiz: CharacterBuild = {
      ...bought.build,
      baseScores: { ...bought.build.baseScores, int: 12 }, // +1 INT + 1 rank = +2 -> Take 10 = 12 < DC 18
      skillRanks: { concentration: 10, spellcraft: 1 },
    };
    const simManual = simulateCharacterGrimoireChanges(
      lowSkillWiz,
      [{ action: "inscribe", spellId: "haste", sourceInstanceId: scrollInst.instanceId }],
      { contextType: "global" },
    );
    expect(simManual.valid).toBe(false);
    expect(simManual.executableViaMcp).toBe(false);
    expect(simManual.errors[0]?.code).toBe("INSCRIPTION_REQUIRES_ROLL_MANUAL");

    // 6. Pergaminho de escola proibida (enchantment: charm-person) é bloqueado
    const boughtProhibited = applyEconomyCommand(wizBase, {
      action: "scroll-buy",
      spellId: "charm-person",
      tradition: "arcane",
    });
    expect(boughtProhibited.ok).toBe(true);
    if (!boughtProhibited.ok) return;
    const prohibScroll = boughtProhibited.build.inventoryInstances!.at(-1)!;
    const simProhib = simulateCharacterGrimoireChanges(
      boughtProhibited.build,
      [{ action: "inscribe", spellId: "charm-person", sourceInstanceId: prohibScroll.instanceId }],
      { contextType: "global" },
    );
    expect(simProhib.valid).toBe(false);
    expect(simProhib.errors[0]?.code).toBe("PROHIBITED_SCHOOL");

    // 7. Pergaminho divino ou ID errado rejeitado
    const simWrongId = simulateCharacterGrimoireChanges(
      bought.build,
      [{ action: "inscribe", spellId: "haste", sourceInstanceId: "inst-inexistente" }],
      { contextType: "global" },
    );
    expect(simWrongId.valid).toBe(false);
    expect(simWrongId.errors[0]?.code).toBe("SCROLL_NOT_FOUND");
  });

  it("P2 — Anyspell 3º e Anyspell Maior 6º: global executável sem consumir pergaminho; gm_hero retorna orientação para fluxo de 15 min; gm-granted proibido", () => {
    // gm-granted rejeitado no schema MCP
    expect(
      GrimoireMcpOperationSchema.safeParse({
        action: "prepare-anyspell",
        domainSlotCircle: 3,
        spellId: "shield",
        sourceKind: "gm-granted",
      }).success,
    ).toBe(false);

    // scroll sem sourceInstanceId rejeitado
    expect(
      GrimoireMcpOperationSchema.safeParse({
        action: "prepare-anyspell",
        domainSlotCircle: 3,
        spellId: "shield",
        sourceKind: "scroll",
      }).success,
    ).toBe(false);

    const clericBase = makeSyntheticClericRamza();
    const withShieldScroll = applyEconomyCommand(clericBase, {
      action: "scroll-buy",
      spellId: "shield",
      tradition: "arcane",
    });
    expect(withShieldScroll.ok).toBe(true);
    if (!withShieldScroll.ok) return;
    const shieldScroll = withShieldScroll.build.inventoryInstances!.at(-1)!;

    const withPolyScroll = applyEconomyCommand(withShieldScroll.build, {
      action: "scroll-buy",
      spellId: "polymorph",
      tradition: "arcane",
    });
    expect(withPolyScroll.ok).toBe(true);
    if (!withPolyScroll.ok) return;
    const polyScroll = withPolyScroll.build.inventoryInstances!.at(-1)!;
    const clericWithScrolls = withPolyScroll.build;

    // 1. Global: Anyspell 3º (shield 1º arcano <= 2º) e Anyspell Maior 6º (polymorph 4º arcano <= 5º)
    // isoladamente — sem relógio confiável de 15 min no global -> preview/fluxo dedicado (executableViaMcp = false, sem gravação)
    const simGlobal3 = simulateCharacterGrimoireChanges(
      clericWithScrolls,
      [
        {
          action: "prepare-anyspell",
          domainSlotCircle: 3,
          spellId: "shield",
          sourceKind: "scroll",
          sourceInstanceId: shieldScroll.instanceId,
        },
      ],
      { contextType: "global" },
    );
    expect(simGlobal3.valid).toBe(true);
    expect(simGlobal3.executableViaMcp).toBe(false);
    expect(simGlobal3.anyspellDiffs).toHaveLength(1);
    expect(simGlobal3.anyspellDiffs[0]?.executableViaMcp).toBe(false);
    expect(simGlobal3.finalBuild.grimoire?.anyspellPreparations).toBeUndefined();
    expect(
      simGlobal3.finalBuild.inventoryInstances?.some((i) => i.instanceId === shieldScroll.instanceId),
    ).toBe(true);
    // ASF avisado (chain-shirt + heavy-steel tem ASF > 0)
    expect(simGlobal3.warnings.some((w) => /Falha Arcana/i.test(w))).toBe(true);

    const simGlobal6 = simulateCharacterGrimoireChanges(
      clericWithScrolls,
      [
        {
          action: "prepare-anyspell",
          domainSlotCircle: 6,
          spellId: "polymorph",
          sourceKind: "scroll",
          sourceInstanceId: polyScroll.instanceId,
        },
      ],
      { contextType: "global" },
    );
    expect(simGlobal6.valid).toBe(true);
    expect(simGlobal6.executableViaMcp).toBe(false);
    expect(simGlobal6.anyspellDiffs).toHaveLength(1);
    expect(simGlobal6.anyspellDiffs[0]?.executableViaMcp).toBe(false);
    expect(simGlobal6.finalBuild.grimoire?.anyspellPreparations).toBeUndefined();
    expect(
      simGlobal6.finalBuild.inventoryInstances?.some((i) => i.instanceId === polyScroll.instanceId),
    ).toBe(true);

    // Misturar prepare-anyspell com outra operação (ou 2 prepare-anyspell juntos) falha fechado (A2)!
    const simMixed = simulateCharacterGrimoireChanges(
      clericWithScrolls,
      [
        {
          action: "prepare-anyspell",
          domainSlotCircle: 3,
          spellId: "shield",
          sourceKind: "scroll",
          sourceInstanceId: shieldScroll.instanceId,
        },
        {
          action: "prepare",
          spellId: "bless",
          slotCircle: 1,
          slotKind: "normal",
          quantity: 1,
        },
      ],
      { contextType: "gm_hero" },
    );
    expect(simMixed.valid).toBe(false);
    expect(simMixed.executableViaMcp).toBe(false);
    expect(simMixed.errors[0]?.code).toBe("ANYSPELL_MUST_BE_EXCLUSIVE");

    // 2. Scroll com ID errado (tentar usar scroll de shield para polymorph) falha fechado!
    const simWrongScroll = simulateCharacterGrimoireChanges(
      clericWithScrolls,
      [
        {
          action: "prepare-anyspell",
          domainSlotCircle: 6,
          spellId: "polymorph",
          sourceKind: "scroll",
          sourceInstanceId: shieldScroll.instanceId,
        },
      ],
      { contextType: "global" },
    );
    expect(simWrongScroll.valid).toBe(false);
    expect(simWrongScroll.errors[0]?.code).toBe("ANYSPELL_SCROLL_SPELL_MISMATCH");

    // 3. Em campanha (gm_hero): valida regras, mas NÃO executa via MCP (orienta abrir fluxo dedicado de 15 min)
    const simHero = simulateCharacterGrimoireChanges(
      clericWithScrolls,
      [
        {
          action: "prepare-anyspell",
          domainSlotCircle: 3,
          spellId: "shield",
          sourceKind: "scroll",
          sourceInstanceId: shieldScroll.instanceId,
        },
      ],
      { contextType: "gm_hero" },
    );
    expect(simHero.valid).toBe(true);
    expect(simHero.executableViaMcp).toBe(false);
    expect(simHero.anyspellDiffs[0]?.dedicatedSessionFlowGuidancePt).toMatch(/15 minutos/i);
  });

  it("P2 — Metamagia normal e de domínio (Estender +1, Persistente +6) sem gastar expulsões no preparo", () => {
    const cleric = makeSyntheticClericRamza();
    // Clérigo 13 com SAB 21 (base 18 + 3): acessa até 7º círculo (1 + 1 bônus normal + 1 domínio)
    const simMeta = simulateCharacterGrimoireChanges(
      cleric,
      [
        {
          action: "prepare",
          spellId: "divine-favor", // 1º + 6 (Persistente) = 7º normal
          slotCircle: 7,
          slotKind: "normal",
          quantity: 1,
          metamagicFeatId: "persistent-spell",
        },
        {
          action: "prepare",
          spellId: "magic-vestment", // 3º domain:strength + 1 (Estender) = 4º domínio
          slotCircle: 4,
          slotKind: "domain",
          quantity: 1,
          metamagicFeatId: "extend-spell",
        },
      ],
      { contextType: "global" },
    );
    expect(simMeta.valid).toBe(true);
    expect(simMeta.operations[0]?.metamagic?.slotAdjustment).toBe(6);
    expect(simMeta.operations[0]?.metamagic?.projectedDurationPt).toBe("24h");
    expect(simMeta.operations[1]?.metamagic?.slotAdjustment).toBe(1);
    expect(simMeta.warnings.some((w) => /24h \(não é permanente\)/i.test(w))).toBe(true);

    // Magia inelegível para Persistente (toque: bulls-strength) falha fechado
    const badPersist = simulateCharacterGrimoireChanges(
      cleric,
      [
        {
          action: "prepare",
          spellId: "bulls-strength",
          slotCircle: 8,
          slotKind: "normal",
          quantity: 1,
          metamagicFeatId: "persistent-spell",
        },
      ],
      { contextType: "global" },
    );
    expect(badPersist.valid).toBe(false);
  });

  it("AUDIT — privacidade de pergaminhos não identificados: redige payload e bloqueia oráculo por tentativa", () => {
    const boughtArcane = applyEconomyCommand(makeSyntheticWizardSpecialist(), {
      action: "scroll-buy",
      spellId: "haste",
      tradition: "arcane",
    });
    expect(boughtArcane.ok).toBe(true);
    if (!boughtArcane.ok) return;
    const boughtDivine = applyEconomyCommand(boughtArcane.build, {
      action: "scroll-buy",
      spellId: "cure-light-wounds",
      tradition: "divine",
    });
    expect(boughtDivine.ok).toBe(true);
    if (!boughtDivine.ok) return;

    const build: CharacterBuild = {
      ...boughtDivine.build,
      inventoryInstances: boughtDivine.build.inventoryInstances!.map((i) => ({
        ...i,
        identified: false,
      })),
    };
    const arcaneUnidInst = build.inventoryInstances!.find((i) => i.itemId.includes("haste"))!;
    const divineUnidInst = build.inventoryInstances!.find((i) =>
      i.itemId.includes("cure-light-wounds"),
    )!;

    // 1. Payload inteiro do grimório não vaza spellId, itemId nem tradição de nenhum pergaminho não identificado
    const view = buildMcpGrimoireViewPayload({ build, contextType: "gm_hero", vitals: null });
    const serialized = JSON.stringify(view);
    expect(serialized).not.toContain("haste");
    expect(serialized).not.toContain("cure-light-wounds");
    expect(view.writtenSources.unidentifiedWrittenSourcesCount).toBe(2);
    expect(view.writtenSources.unidentifiedSourcesNoticePt).toMatch(/2 fonte\(s\) escrita\(s\) não identificada\(s\)/i);
    expect("unidentifiedArcaneScrollSpellIds" in view.writtenSources).toBe(false);

    // 2. Oráculo por tentativa no inscribe: haste vs fireball vs scroll divino retornam EXATAMENTE o mesmo erro genérico
    const probeMatch = simulateCharacterGrimoireChanges(
      build,
      [{ action: "inscribe", spellId: "haste", sourceInstanceId: arcaneUnidInst.instanceId }],
      { contextType: "gm_hero" },
    );
    const probeMiss = simulateCharacterGrimoireChanges(
      build,
      [{ action: "inscribe", spellId: "fireball", sourceInstanceId: arcaneUnidInst.instanceId }],
      { contextType: "gm_hero" },
    );
    const probeDivine = simulateCharacterGrimoireChanges(
      build,
      [{ action: "inscribe", spellId: "haste", sourceInstanceId: divineUnidInst.instanceId }],
      { contextType: "gm_hero" },
    );
    expect(probeMatch.valid).toBe(false);
    expect(probeMiss.valid).toBe(false);
    expect(probeDivine.valid).toBe(false);
    expect(probeMatch.errors[0]?.message).toBe(probeMiss.errors[0]?.message);
    expect(probeMatch.errors[0]?.message).toBe(probeDivine.errors[0]?.message);
    expect(probeMatch.errors[0]?.message).not.toMatch(/haste|velocidade|arcano|divino/i);

    // 3. Oráculo por tentativa no prepare-anyspell: Clérigo com pergaminho não identificado de shield
    const clericWithUnid = applyEconomyCommand(makeSyntheticClericRamza(), {
      action: "scroll-buy",
      spellId: "shield",
      tradition: "arcane",
    });
    expect(clericWithUnid.ok).toBe(true);
    if (!clericWithUnid.ok) return;
    const unidClericBuild: CharacterBuild = {
      ...clericWithUnid.build,
      inventoryInstances: clericWithUnid.build.inventoryInstances!.map((i) =>
        i.itemId.includes("shield") ? { ...i, identified: false } : i,
      ),
    };
    const shieldUnidInst = unidClericBuild.inventoryInstances!.find((i) =>
      i.itemId.includes("shield"),
    )!;
    const anyProbeMatch = simulateCharacterGrimoireChanges(
      unidClericBuild,
      [
        {
          action: "prepare-anyspell",
          domainSlotCircle: 3,
          spellId: "shield",
          sourceKind: "scroll",
          sourceInstanceId: shieldUnidInst.instanceId,
        },
      ],
      { contextType: "gm_hero" },
    );
    const anyProbeMiss = simulateCharacterGrimoireChanges(
      unidClericBuild,
      [
        {
          action: "prepare-anyspell",
          domainSlotCircle: 3,
          spellId: "mage-armor",
          sourceKind: "scroll",
          sourceInstanceId: shieldUnidInst.instanceId,
        },
      ],
      { contextType: "gm_hero" },
    );
    expect(anyProbeMatch.valid).toBe(false);
    expect(anyProbeMiss.valid).toBe(false);
    expect(anyProbeMatch.errors[0]?.message).toBe(anyProbeMiss.errors[0]?.message);
    expect(anyProbeMatch.errors[0]?.message).not.toMatch(/shield|escudo arcano/i);
  });

  it("AUDIT — inscrição e Anyspell sem relógio confiável (campanha e global) ficam preview/manual-only, sem mutação", () => {
    const bought = applyEconomyCommand(makeSyntheticWizardSpecialist(), {
      action: "scroll-buy",
      spellId: "haste",
      tradition: "arcane",
    });
    expect(bought.ok).toBe(true);
    if (!bought.ok) return;
    const scrollId = bought.build.inventoryInstances!.at(-1)!.instanceId;

    for (const contextType of ["gm_hero", "global"] as const) {
      const sim = simulateCharacterGrimoireChanges(
        bought.build,
        [{ action: "inscribe", spellId: "haste", sourceInstanceId: scrollId }],
        { contextType, vitals: null, nowIso: "2026-12-26T18:00:00.000Z" },
      );
      expect(sim.valid).toBe(true);
      expect(sim.executableViaMcp).toBe(false);
      expect(sim.totalCostCp).toBe(0);
      expect(sim.finalBuild.goldCp).toBe(bought.build.goldCp);
      expect(sim.finalBuild.grimoire?.spellbook).not.toContain("haste");
      expect(sim.finalBuild.inventoryInstances?.some((i) => i.instanceId === scrollId)).toBe(true);
    }
  });

  it("AUDIT — preserva círculo exato de domínio sem metamagia (incl. Anyspell 3/6), metamagia ajustada exata e selo reference honesto", () => {
    const base = makeSyntheticClericRamza();

    // 1. Searing Light (domain:sun 3º) em espaço de domínio de 4º SEM metamagia -> REJEITADO!
    const badDomUpcast = simulateCharacterGrimoireChanges(
      base,
      [{ action: "prepare", spellId: "searing-light", slotCircle: 4, listId: "cleric", slotKind: "domain", quantity: 1 }],
      { contextType: "global" },
    );
    expect(badDomUpcast.valid).toBe(false);
    expect(badDomUpcast.executableViaMcp).toBe(false);
    expect(badDomUpcast.finalBuild.grimoire?.domainPreparedSpells?.["4"]).toBeUndefined();

    // 2. Anyspell (domain:spell 3º) no 4º domínio ou Anyspell Maior (6º) no 7º domínio -> REJEITADO!
    const badAnyspell4 = simulateCharacterGrimoireChanges(
      base,
      [{ action: "prepare", spellId: "anyspell", slotCircle: 4, listId: "cleric", slotKind: "domain", quantity: 1 }],
      { contextType: "global" },
    );
    expect(badAnyspell4.valid).toBe(false);

    const badGreaterAnyspell7 = simulateCharacterGrimoireChanges(
      base,
      [{ action: "prepare", spellId: "anyspell-greater", slotCircle: 7, listId: "cleric", slotKind: "domain", quantity: 1 }],
      { contextType: "global" },
    );
    expect(badGreaterAnyspell7.valid).toBe(false);

    // 3. Metamagia em domínio exige círculo ajustado EXATO (3 + 1 = 4 OK; 3 + 1 em 5 FALHA!)
    const okMetaDom4 = simulateCharacterGrimoireChanges(
      base,
      [
        {
          action: "prepare",
          spellId: "magic-vestment",
          slotCircle: 4,
          listId: "cleric",
          slotKind: "domain",
          quantity: 1,
          metamagicFeatId: "extend-spell",
        },
      ],
      { contextType: "global" },
    );
    expect(okMetaDom4.valid).toBe(true);
    expect(okMetaDom4.executableViaMcp).toBe(true);

    const badMetaDom5 = simulateCharacterGrimoireChanges(
      base,
      [
        {
          action: "prepare",
          spellId: "magic-vestment",
          slotCircle: 5,
          listId: "cleric",
          slotKind: "domain",
          quantity: 1,
          metamagicFeatId: "extend-spell",
        },
      ],
      { contextType: "global" },
    );
    expect(badMetaDom5.valid).toBe(false);

    // 4. Preparo de magia de domínio no círculo EXATO (searing-light no 3º após liberar 3º domínio).
    // P6 registra Luz Abrasadora no runtime; o selo continua reference até QA real.
    const baseWithoutDom3: CharacterBuild = {
      ...base,
      grimoire: {
        ...base.grimoire!,
        domainPreparedSpells: { "6": "anyspell-greater" },
      },
    };
    const exactRefDom3 = simulateCharacterGrimoireChanges(
      baseWithoutDom3,
      [{ action: "prepare", spellId: "searing-light", slotCircle: 3, listId: "cleric", slotKind: "domain", quantity: 1 }],
      { contextType: "global" },
    );
    expect(exactRefDom3.valid).toBe(true);
    expect(exactRefDom3.operations[0]?.support).toBe("reference");
    expect(exactRefDom3.operations[0]?.runtimeExecutable).toBe(true);
    expect(exactRefDom3.warnings.some((w) => /reference/i.test(w))).toBe(true);

    // Sunbeam, do mesmo domínio, ainda não possui rota de execução P6.
    const exactRefDom7 = simulateCharacterGrimoireChanges(
      base,
      [{ action: "prepare", spellId: "sunbeam", slotCircle: 7, listId: "cleric", slotKind: "domain", quantity: 1 }],
      { contextType: "global" },
    );
    expect(exactRefDom7.valid).toBe(true);
    expect(exactRefDom7.operations[0]?.support).toBe("reference");
    expect(exactRefDom7.operations[0]?.runtimeExecutable).toBe(false);
    expect(exactRefDom7.warnings.some((w) => /sem automação/i.test(w))).toBe(true);

    // 5. listCharacterSpellOptions para domínio 4º NÃO retorna searing-light (3º domínio)
    const dom4Options = listCharacterSpellOptions(base, {
      listId: "cleric",
      slotKind: "domain",
      circle: 4,
      onlyEligible: false,
      onlyInSpellbook: false,
      onlyRuntimeExecutable: false,
      page: 1,
      pageSize: 50,
    });
    expect(dom4Options.ok).toBe(true);
    if (dom4Options.ok) {
      expect(dom4Options.items.some((i) => i.spellId === "searing-light")).toBe(false);
    }
  });

  it("A2 — Anyspell na Mesa GM: executável somente com sessão elegível, sem mutar build/grimoireRevision, preservando manual/auto honestos e global bloqueado", () => {
    const clericBase = makeSyntheticClericRamza();
    const withShield = applyEconomyCommand(clericBase, {
      action: "scroll-buy",
      spellId: "shield",
      tradition: "arcane",
    });
    expect(withShield.ok).toBe(true);
    if (!withShield.ok) return;
    const shieldScrollId = withShield.build.inventoryInstances!.at(-1)!.instanceId;

    const withRopeTrick = applyEconomyCommand(withShield.build, {
      action: "scroll-buy",
      spellId: "rope-trick",
      tradition: "arcane",
    });
    expect(withRopeTrick.ok).toBe(true);
    if (!withRopeTrick.ok) return;
    const ropeTrickScrollId = withRopeTrick.build.inventoryInstances!.at(-1)!.instanceId;
    const build = withRopeTrick.build;

    const fakeImpact = {
      elapsedSeconds: 900,
      elapsedMinutes: 15,
      clockBeforeSeconds: 600,
      clockAfterSeconds: 1500,
      activePartyHeroCount: 2,
      otherHeroesCount: 1,
      casterExpiringEffectLabels: ["Escudo da Fé"],
      casterTransformationExpires: false,
      otherHeroesAffectedCount: 1,
      otherHeroesExpiringEffectsTotal: 1,
      otherHeroesExpiringTransformationsTotal: 0,
    };

    // 1. gm_hero + sessão Mesa elegível + magia automatizada (shield)
    const simMesaAuto = simulateCharacterGrimoireChanges(
      build,
      [
        {
          action: "prepare-anyspell",
          domainSlotCircle: 3,
          spellId: "shield",
          sourceKind: "scroll",
          sourceInstanceId: shieldScrollId,
        },
      ],
      {
        contextType: "gm_hero",
        mesaAnyspellSession: {
          enabled: true,
          sessionId: "11111111-1111-4111-8111-111111111111",
          sessionRevision: 4,
          clockBeforeSeconds: 600,
          partyImpact: fakeImpact,
        },
      },
    );
    expect(simMesaAuto.valid).toBe(true);
    expect(simMesaAuto.executableViaMcp).toBe(true);
    expect(simMesaAuto.grimoireRevisionAfter).toBe(simMesaAuto.grimoireRevisionBefore);
    expect(simMesaAuto.finalBuild.grimoire?.anyspellPreparations).toBeUndefined();
    expect(simMesaAuto.anyspellDiffs[0]?.executableViaMcp).toBe(true);
    expect(simMesaAuto.anyspellDiffs[0]?.requiresGmTimeApproval).toBe(true);
    expect(simMesaAuto.anyspellDiffs[0]?.clockBeforeSeconds).toBe(600);
    expect(simMesaAuto.anyspellDiffs[0]?.clockAfterSeconds).toBe(1500);
    expect(simMesaAuto.anyspellDiffs[0]?.runtimeExecutable).toBe(true);
    expect(simMesaAuto.anyspellDiffs[0]?.partyImpact?.casterExpiringEffectLabels).toEqual([
      "Escudo da Fé",
    ]);

    // 2. gm_hero + sessão Mesa elegível + magia manual (rope-trick): executável o preparo, mas runtimeExecutable=false e aviso honesto!
    const simMesaManual = simulateCharacterGrimoireChanges(
      build,
      [
        {
          action: "prepare-anyspell",
          domainSlotCircle: 3,
          spellId: "rope-trick",
          sourceKind: "scroll",
          sourceInstanceId: ropeTrickScrollId,
        },
      ],
      {
        contextType: "gm_hero",
        mesaAnyspellSession: {
          enabled: true,
          sessionId: "11111111-1111-4111-8111-111111111111",
          sessionRevision: 4,
          clockBeforeSeconds: 600,
          partyImpact: fakeImpact,
        },
      },
    );
    expect(simMesaManual.valid).toBe(true);
    expect(simMesaManual.executableViaMcp).toBe(true);
    expect(simMesaManual.anyspellDiffs[0]?.runtimeExecutable).toBe(false);
    expect(simMesaManual.operations[0]?.runtimeExecutable).toBe(false);
    expect(simMesaManual.warnings.some((w) => /adjudicação manual/i.test(w))).toBe(true);

    // 3. Mesmo passando mesaAnyspellSession em contextType="global", global JAMAIS fica executável!
    const simGlobalStillBlocked = simulateCharacterGrimoireChanges(
      build,
      [
        {
          action: "prepare-anyspell",
          domainSlotCircle: 3,
          spellId: "shield",
          sourceKind: "scroll",
          sourceInstanceId: shieldScrollId,
        },
      ],
      {
        contextType: "global",
        mesaAnyspellSession: {
          enabled: true,
          sessionId: "11111111-1111-4111-8111-111111111111",
          sessionRevision: 4,
          clockBeforeSeconds: 600,
          partyImpact: fakeImpact,
        },
      },
    );
    expect(simGlobalStillBlocked.valid).toBe(true);
    expect(simGlobalStillBlocked.executableViaMcp).toBe(false);
  });
});
