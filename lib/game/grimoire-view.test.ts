import { describe, expect, test } from "vitest";
import { searchCompendium } from "@/lib/data/compendium/query";
import { combatantFromBuild } from "@/lib/game/build-character";
import { projectCombatForPlayer } from "@/lib/game/gm-campaign/projection";
import { DEFAULT_GM_CAMPAIGN_SETTINGS } from "@/lib/game/gm-campaign/types";
import { buildGrimoireView } from "@/lib/game/grimoire-view";
import type { CharacterBuild, CombatState } from "@/lib/rules/types";
import { applyGrimoireCommand, dailyGrimoireSlots } from "@/lib/server/grimoire";

/**
 * Fixture sintética de Clérigo Nv 13 (Sab 24 -> mod +7: bônus +2 em 1º–3º, +1 em 4º–7º).
 * No 3º círculo: tabela base Clérigo Nv 13 = 5, bônus Sab +7 = 2 -> 7 normais + 1 domínio = 8 totais.
 */
function makeCleric13Fixture(overrides: Partial<CharacterBuild> = {}): CharacterBuild {
  return {
    id: "fixture-cleric-13",
    name: "Irmão Aldric (Teste)",
    raceId: "human",
    classId: "cleric",
    level: 13,
    alignment: "NB",
    deityId: "pelor",
    domains: ["domain:sun", "domain:healing"],
    baseScores: { str: 14, dex: 10, con: 14, int: 10, wis: 18, cha: 16 },
    levelScores: { wis: 3 }, // Sab 21
    // Amuleto/item de Sabedoria +4 não precisa existir na base; ajustamos via baseScores abaixo quando precisarmos Sab 24
    skillRanks: { concentration: 16, "knowledge-religion": 16, heal: 8 },
    feats: ["extra-turning", "extend-spell", "persistent-spell", "divine-metamagic", "iron-will"],
    divineMetamagicFeatId: "persistent-spell",
    weaponId: "mace",
    armorId: null,
    shieldId: null,
    spells: [],
    xp: 78_000,
    ...overrides,
  };
}

function makeCleric13Wis24(overrides: Partial<CharacterBuild> = {}): CharacterBuild {
  return makeCleric13Fixture({
    level: 15, // Clérigo Nv 15: 3º círculo base = 5; Sab 24 (+7) -> bônus = 2 -> 7 normais + 1 domínio = 8 totais
    baseScores: { str: 14, dex: 10, con: 14, int: 10, wis: 21, cha: 16 },
    levelScores: { wis: 3 },
    ...overrides,
  });
}

function makeTheurgeFixture(overrides: Partial<CharacterBuild> = {}): CharacterBuild {
  return {
    id: "fixture-theurge-13",
    name: "Thalindra (Teurga Teste)",
    raceId: "human",
    classId: "wizard",
    level: 13,
    alignment: "NB",
    deityId: "pelor",
    domains: ["domain:sun", "domain:good"],
    classes: [
      { classId: "wizard", level: 3 },
      { classId: "cleric", level: 3 },
      { classId: "mystic-theurge", level: 7 },
    ],
    baseScores: { str: 8, dex: 12, con: 12, int: 18, wis: 18, cha: 10 },
    skillRanks: { "knowledge-arcana": 10, "knowledge-religion": 10, concentration: 10 },
    feats: ["iron-will", "combat-casting", "spell-focus"],
    weaponId: "quarterstaff",
    armorId: null,
    shieldId: null,
    spells: [],
    xp: 78_000,
    ...overrides,
  };
}

describe("Grimório V2 — Fatia A (modelo canônico, capacidade independente, multiclasse e busca)", () => {
  test("separa estritamente normalCap e domainCap (7 normais + 1 domínio = 8 no 3º círculo) e impede sobreocupação do slot reservado", () => {
    let cleric = makeCleric13Wis24();
    const view0 = buildGrimoireView(cleric);
    const prog = view0.progressions[0]!;
    const c3 = prog.circles[3]!;

    expect(c3.capacity.baseSlots).toBe(5);
    expect(c3.capacity.abilityBonusSlots).toBe(2);
    expect(c3.capacity.normalCap).toBe(7);
    expect(c3.capacity.domainCap).toBe(1);
    expect(c3.capacity.totalCap).toBe(8);
    expect(dailyGrimoireSlots(cleric, "cleric")[3]).toBe(8);
    expect(c3.dc).toBe(10 + 3 + 7); // CD 20

    // Prepara 7 magias normais no 3º círculo (com repetições + batch quantity)
    const r1 = applyGrimoireCommand(cleric, {
      action: "prepare",
      spellId: "magic-circle-against-evil",
      slotCircle: 3,
      listId: "cleric",
      slotKind: "normal",
      quantity: 3,
    });
    expect(r1.ok).toBe(true);
    if (!r1.ok) return;
    cleric = r1.build;

    const r2 = applyGrimoireCommand(cleric, {
      action: "prepare",
      spellId: "dispel-magic",
      slotCircle: 3,
      listId: "cleric",
      slotKind: "normal",
      quantity: 4,
    });
    expect(r2.ok).toBe(true);
    if (!r2.ok) return;
    cleric = r2.build;

    // 8ª magia normal DEVE ser rejeitada mesmo com o espaço de domínio vazio!
    const overflowNormal = applyGrimoireCommand(cleric, {
      action: "prepare",
      spellId: "prayer",
      slotCircle: 3,
      listId: "cleric",
      slotKind: "normal",
    });
    expect(overflowNormal.ok).toBe(false);
    if (!overflowNormal.ok) {
      expect(overflowNormal.error).toMatch(/7\/7/);
    }

    // Batch atômico que excede saldo não altera nada
    const beforeRev = cleric.grimoire?.revision ?? 0;
    const unprepOne = applyGrimoireCommand(cleric, {
      action: "unprepare",
      spellId: "dispel-magic",
      slotCircle: 3,
      listId: "cleric",
      slotKind: "normal",
      quantity: 1,
    });
    expect(unprepOne.ok).toBe(true);
    if (!unprepOne.ok) return;
    cleric = unprepOne.build;

    const batchTooMany = applyGrimoireCommand(cleric, {
      action: "prepare",
      spellId: "prayer",
      slotCircle: 3,
      listId: "cleric",
      slotKind: "normal",
      quantity: 2, // só existe 1 vaga livre
    });
    expect(batchTooMany.ok).toBe(false);
    expect(cleric.grimoire?.preparedSpells?.["3"]).toHaveLength(6);
    expect(cleric.grimoire?.revision).toBe(beforeRev + 1);

    // Espaço de domínio funciona independentemente dos espaços normais
    const prepDom = applyGrimoireCommand(cleric, {
      action: "prepare",
      spellId: "searing-light",
      slotCircle: 3,
      listId: "cleric",
      slotKind: "domain",
    });
    expect(prepDom.ok).toBe(true);
    if (!prepDom.ok) return;
    cleric = prepDom.build;

    // Não permite preparar 2ª magia no espaço de domínio
    const secondDom = applyGrimoireCommand(cleric, {
      action: "prepare",
      spellId: "cure-serious-wounds",
      slotCircle: 3,
      listId: "cleric",
      slotKind: "domain",
    });
    expect(secondDom.ok).toBe(false);

    // Magia exclusiva de domínio rejeitada quando slotKind === "normal"
    const clericFire = makeCleric13Wis24({
      deityId: undefined,
      domains: ["domain:fire", "domain:healing"],
    });
    const domOnlyInNormal = applyGrimoireCommand(clericFire, {
      action: "prepare",
      spellId: "burning-hands",
      slotCircle: 1,
      listId: "cleric",
      slotKind: "normal",
    });
    expect(domOnlyInNormal.ok).toBe(false);
    if (!domOnlyInNormal.ok) expect(domOnlyInNormal.error).toMatch(/exclusiva de domínio/i);

    const viewAfter = buildGrimoireView(cleric);
    const c3After = viewAfter.progressions[0]!.circles[3]!;
    expect(c3After.normalPrepared).toBe(6);
    expect(c3After.normalFree).toBe(1);
    expect(c3After.domainPrepared).toBe(1);
    expect(c3After.domainFree).toBe(0);
    expect(c3After.totalPrepared).toBe(7);
    expect(c3After.totalFree).toBe(1);
    expect(c3After.occupancyState).toBe("partial");
    expect(c3After.normalGroups).toHaveLength(2);
    expect(
      c3After.normalGroups.find((g) => g.spellId === "magic-circle-against-evil")?.count,
    ).toBe(3);
  });

  test("preserva sobreocupação legada sem truncar, projeta alerta e permite reparação manual", () => {
    // Simula ficha legada gravada antes do fix (8 normais num círculo de 7 normais + 1 domínio)
    const legacyOverbooked = makeCleric13Wis24({
      grimoire: {
        preparedSpells: {
          "3": [
            "dispel-magic",
            "dispel-magic",
            "magic-circle-against-evil",
            "magic-circle-against-evil",
            "prayer",
            "prayer",
            "searing-light",
            "daylight",
          ],
        },
        domainPreparedSpells: { "3": "searing-light" },
        revision: 4,
      },
    });

    const view = buildGrimoireView(legacyOverbooked);
    const c3 = view.progressions[0]!.circles[3]!;
    expect(c3.overbooked).toBe(true);
    expect(c3.normalPrepared).toBe(8);
    expect(c3.normalOverbookedBy).toBe(1);
    expect(c3.normalFree).toBe(0);
    expect(c3.domainPrepared).toBe(1);
    expect(c3.occupancyState).toBe("overbooked");
    expect(view.progressions[0]!.totalOverbookedCircles).toBe(1);

    // Bloqueia novo preparo normal até reparar
    const blocked = applyGrimoireCommand(legacyOverbooked, {
      action: "prepare",
      spellId: "prayer",
      slotCircle: 3,
      listId: "cleric",
      slotKind: "normal",
    });
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.error).toMatch(/sobreocupado/i);

    // Permite remover exatamente 1 ocorrência sem perder as demais
    const repaired = applyGrimoireCommand(legacyOverbooked, {
      action: "unprepare",
      spellId: "daylight",
      slotCircle: 3,
      listId: "cleric",
      slotKind: "normal",
      storageKey: "3",
      occurrenceIndex: 7,
    });
    expect(repaired.ok).toBe(true);
    if (!repaired.ok) return;

    const viewRepaired = buildGrimoireView(repaired.build);
    expect(viewRepaired.progressions[0]!.circles[3]!.overbooked).toBe(false);
    expect(viewRepaired.progressions[0]!.circles[3]!.normalPrepared).toBe(7);
    expect(viewRepaired.progressions[0]!.circles[3]!.occupancyState).toBe("full");
  });

  test("multiclasse (Teurgo Místico) isola mesma magia no mesmo círculo por listId e rejeita remoção ambígua sem listId", () => {
    let hero = makeTheurgeFixture();
    // Inscreve Círculo Mágico contra o Mal no grimório do Mago
    const scribed = applyGrimoireCommand(hero, {
      action: "learn",
      spellId: "magic-circle-against-evil",
      listId: "wizard",
    });
    expect(scribed.ok).toBe(true);
    if (!scribed.ok) return;
    hero = scribed.build;

    // Prepara 2x no Mago (3º) e 1x no Clérigo (3º)
    const pWiz = applyGrimoireCommand(hero, {
      action: "prepare",
      spellId: "magic-circle-against-evil",
      slotCircle: 3,
      listId: "wizard",
      slotKind: "normal",
      quantity: 2,
    });
    expect(pWiz.ok).toBe(true);
    if (!pWiz.ok) return;
    hero = pWiz.build;

    const pClr = applyGrimoireCommand(hero, {
      action: "prepare",
      spellId: "magic-circle-against-evil",
      slotCircle: 3,
      listId: "cleric",
      slotKind: "normal",
    });
    expect(pClr.ok).toBe(true);
    if (!pClr.ok) return;
    hero = pClr.build;

    // Sem listId, unprepare falha por ambiguidade (não remove da classe errada!)
    const ambiguous = applyGrimoireCommand(hero, {
      action: "unprepare",
      spellId: "magic-circle-against-evil",
      slotCircle: 3,
      slotKind: "normal",
    });
    expect(ambiguous.ok).toBe(false);
    if (!ambiguous.ok) expect(ambiguous.error).toMatch(/múltiplas classes/i);

    // Com listId: "wizard", remove exatamente 1 cópia do Mago e deixa Clérigo intacto
    const unprepWiz = applyGrimoireCommand(hero, {
      action: "unprepare",
      spellId: "magic-circle-against-evil",
      slotCircle: 3,
      listId: "wizard",
      slotKind: "normal",
      occurrenceIndex: 1,
    });
    expect(unprepWiz.ok).toBe(true);
    if (!unprepWiz.ok) return;
    hero = unprepWiz.build;

    const view = buildGrimoireView(hero);
    const wizProg = view.progressions.find((p) => p.listId === "wizard")!;
    const clrProg = view.progressions.find((p) => p.listId === "cleric")!;
    expect(wizProg.circles[3]!.normalPrepared).toBe(1);
    expect(clrProg.circles[3]!.normalPrepared).toBe(1);
    expect(wizProg.hasDomainSlots).toBe(false);
    expect(clrProg.hasDomainSlots).toBe(true);
  });

  test("replace atômico, revisão otimista 409 e preparo em círculo superior (upcast)", () => {
    let cleric = makeCleric13Wis24();
    const prepDom = applyGrimoireCommand(cleric, {
      action: "prepare",
      spellId: "searing-light",
      slotCircle: 3,
      listId: "cleric",
      slotKind: "domain",
    });
    expect(prepDom.ok).toBe(true);
    if (!prepDom.ok) return;
    cleric = prepDom.build;

    // Substituição ilegal (magia fora dos domínios) falha atomicamente sem remover searing-light
    const badReplace = applyGrimoireCommand(cleric, {
      action: "replace",
      removeSpellId: "searing-light",
      addSpellId: "prayer",
      slotCircle: 3,
      listId: "cleric",
      slotKind: "domain",
      expectedRevision: cleric.grimoire?.revision,
    });
    expect(badReplace.ok).toBe(false);
    expect(cleric.grimoire?.domainPreparedSpells?.["3"]).toBe("searing-light");

    // Substituição legal por outra magia de domínio no 3º círculo (Cura de Ferimentos Graves — Domínio da Cura)
    const okReplace = applyGrimoireCommand(cleric, {
      action: "replace",
      removeSpellId: "searing-light",
      addSpellId: "cure-serious-wounds",
      slotCircle: 3,
      listId: "cleric",
      slotKind: "domain",
      expectedRevision: cleric.grimoire?.revision,
    });
    expect(okReplace.ok).toBe(true);
    if (!okReplace.ok) return;
    const staleRevision = cleric.grimoire?.revision ?? 0;
    cleric = okReplace.build;
    expect(cleric.grimoire?.domainPreparedSpells?.["3"]).toBe("cure-serious-wounds");

    // Revisão desatualizada retorna 409 Conflict
    const conflict = applyGrimoireCommand(cleric, {
      action: "prepare",
      spellId: "bless",
      slotCircle: 1,
      listId: "cleric",
      slotKind: "normal",
      expectedRevision: staleRevision,
    });
    expect(conflict.ok).toBe(false);
    if (!conflict.ok) expect(conflict.status).toBe(409);

    // Upcast: preparar Bênção (1º) num espaço normal de 3º círculo
    const upcast = applyGrimoireCommand(cleric, {
      action: "prepare",
      spellId: "bless",
      slotCircle: 3,
      listId: "cleric",
      slotKind: "normal",
    });
    expect(upcast.ok).toBe(true);
    if (!upcast.ok) return;

    const view = buildGrimoireView(upcast.build);
    const occ = view.progressions[0]!.circles[3]!.normalOccurrences[0]!;
    expect(occ.nativeCircle).toBe(1);
    expect(occ.slotCircle).toBe(3);
    expect(occ.upcastSlot).toBe(true);
  });

  test("projeção em combate não inventa gasto fora de sessão e reflete gastos exatos quando runtime está presente", () => {
    let cleric = makeCleric13Wis24();
    cleric = (
      applyGrimoireCommand(cleric, {
        action: "prepare",
        spellId: "magic-circle-against-evil",
        slotCircle: 3,
        listId: "cleric",
        slotKind: "normal",
        quantity: 2,
      }) as { ok: true; build: CharacterBuild }
    ).build;
    cleric = (
      applyGrimoireCommand(cleric, {
        action: "prepare",
        spellId: "searing-light",
        slotCircle: 3,
        listId: "cleric",
        slotKind: "domain",
      }) as { ok: true; build: CharacterBuild }
    ).build;

    // Fora de combate: spent === null, hasRuntimeSnapshot === false
    const offlineView = buildGrimoireView(cleric, null);
    expect(offlineView.hasRuntimeSnapshot).toBe(false);
    expect(offlineView.progressions[0]!.circles[3]!.totalSpent).toBeNull();
    expect(offlineView.progressions[0]!.circles[3]!.normalOccurrences[0]!.spent).toBeNull();

    // Em combate: 1 das 2 cópias normais gasta, domínio ainda disponível
    const combatant = combatantFromBuild(cleric, { x: 1, y: 1 });
    const entries = structuredClone(combatant.preparedEntries ?? []);
    const firstNormal = entries.find((e) => !e.domainRestricted && e.circle === 3)!;
    firstNormal.spent = true;

    const combatView = buildGrimoireView(cleric, {
      source: "combat",
      round: 2,
      preparedEntries: entries,
    });
    const c3 = combatView.progressions[0]!.circles[3]!;
    expect(combatView.hasRuntimeSnapshot).toBe(true);
    expect(c3.normalSpent).toBe(1);
    expect(c3.normalRemaining).toBe(1);
    expect(c3.domainSpent).toBe(0);
    expect(c3.domainRemaining).toBe(1);
    expect(c3.totalSpent).toBe(1);
    expect(c3.totalRemaining).toBe(2);
    expect(c3.normalGroups[0]!.availableCount).toBe(1);
    expect(c3.normalGroups[0]!.spentCount).toBe(1);
  });

  test("busca do compêndio suporta múltiplos domínios (spellLists), maxSpellLevel, escola, função e spellMeta", () => {
    const domRes = searchCompendium({
      kinds: ["spell"],
      spellLists: ["domain:sun", "domain:healing", "domain:spell"],
      spellLevel: 3,
      sort: "name",
      pageSize: 50,
    });
    const ids = domRes.items.map((i) => i.id);
    expect(ids).toContain("searing-light"); // domain:sun 3
    expect(ids).toContain("cure-serious-wounds"); // domain:healing 3
    expect(ids).toContain("anyspell"); // domain:spell 3
    expect(domRes.items.every((i) => Boolean(i.spellMeta?.school && i.spellMeta?.castingTimePt))).toBe(true);

    // Upcast: até 3º círculo no Clérigo (inclui 0º, 1º, 2º, 3º) ordenando pelo círculo mais alto
    const upcastRes = searchCompendium({
      kinds: ["spell"],
      spellList: "cleric",
      minSpellLevel: 1,
      maxSpellLevel: 3,
      spellSchools: ["abjuration"],
      sort: "spell-level-desc",
      pageSize: 100,
    });
    expect(upcastRes.total).toBeGreaterThan(5);
    expect(
      upcastRes.items.every(
        (i) =>
          (i.spellLevels?.cleric ?? 99) >= 1 &&
          (i.spellLevels?.cleric ?? 99) <= 3 &&
          i.spellMeta?.school === "abjuration",
      ),
    ).toBe(true);

    // Filtro por função (heal)
    const healRes = searchCompendium({
      kinds: ["spell"],
      spellList: "cleric",
      spellLevel: 1,
      spellRoles: ["heal"],
      pageSize: 50,
    });
    expect(healRes.items.some((i) => i.id === "cure-light-wounds")).toBe(true);
  });

  test("separa recursos sem espaços (Bruxo/Pactuante), bloqueia círculo por atributo baixo e protege privacidade de inimigos", () => {
    // 1. Bruxo puro: não mistura invocações com círculos de magia
    const warlock: CharacterBuild = {
      id: "fixture-warlock-6",
      name: "Vex (Bruxo Teste)",
      raceId: "human",
      classId: "warlock",
      level: 6,
      alignment: "CN",
      baseScores: { str: 10, dex: 14, con: 14, int: 10, wis: 10, cha: 16 },
      skillRanks: { concentration: 9 },
      feats: ["point-blank-shot"],
      warlockInvocations: ["see-the-unseen", "spiderwalk"],
      weaponId: "quarterstaff",
      armorId: null,
      shieldId: null,
      spells: [],
      xp: 15_000,
    };
    const warlockView = buildGrimoireView(warlock);
    expect(warlockView.progressions).toHaveLength(0);
    expect(warlockView.separateResources?.warlockLevel).toBe(6);
    expect(warlockView.separateResources?.warlockInvocations).toEqual([
      "see-the-unseen",
      "spiderwalk",
    ]);

    // 2. Clérigo com Sab 12 não acessa 3º círculo (requer Sab 13)
    const lowWisCleric = makeCleric13Fixture({
      level: 5,
      baseScores: { str: 14, dex: 10, con: 14, int: 10, wis: 12, cha: 12 },
      levelScores: undefined,
    });
    const lowWisView = buildGrimoireView(lowWisCleric);
    const c3Low = lowWisView.progressions[0]!.circles[3]!;
    expect(c3Low.capacity.abilityEligible).toBe(false);
    expect(c3Low.capacity.totalCap).toBe(0);
    expect(c3Low.occupancyState).toBe("locked");
    expect(c3Low.capacity.blockedReasonPt).toMatch(/13/);

    // 3. Privacidade: projeção de jogador com showEnemyHpToPlayers=true nunca vaza preparedEntries de inimigo
    let enemyCleric = makeCleric13Wis24({ id: "enemy-cleric-1", name: "Cultista" });
    enemyCleric = (
      applyGrimoireCommand(enemyCleric, {
        action: "prepare",
        spellId: "dispel-magic",
        slotCircle: 3,
        listId: "cleric",
        slotKind: "normal",
      }) as { ok: true; build: CharacterBuild }
    ).build;
    const enemyToken = {
      ...combatantFromBuild(enemyCleric, { x: 4, y: 4 }),
      team: "monsters" as const,
    };
    expect(enemyToken.preparedEntries?.length).toBeGreaterThan(0);

    const combatState: CombatState = {
      seed: 1,
      rngState: 1,
      round: 1,
      turnIndex: 0,
      initiative: [{ id: enemyToken.id, total: 10, dex: 10 }],
      combatants: [enemyToken],
      map: { width: 8, height: 8, walls: [] },
      log: [],
      status: "active",
      actionLog: [],
    };
    const projected = projectCombatForPlayer(combatState, {
      ...DEFAULT_GM_CAMPAIGN_SETTINGS,
      showEnemyHpToPlayers: true,
    });
    const projectedEnemy = projected.combat.combatants.find((c) => c.id === enemyToken.id)!;
    expect(projectedEnemy.preparedEntries).toBeUndefined();
    expect(projectedEnemy.casterProgressions).toBeUndefined();
    expect(projectedEnemy.spells).toEqual([]);
    expect(projectedEnemy.spellSlots).toEqual([]);
  });

  test("cobre 0º círculo sem domínio, domínio 1º–9º, bloqueio de downcast e descanso manter vs limpar por classe", () => {
    // Clérigo Nv 17 com Sab 28 (+9 -> +1 bônus no 9º círculo): 9º = 1 base + 1 bônus = 2 normais + 1 domínio = 3
    const cleric17 = makeCleric13Fixture({
      level: 17,
      domains: ["domain:sun", "domain:healing"],
      baseScores: { str: 12, dex: 10, con: 14, int: 10, wis: 24, cha: 14 },
      levelScores: { wis: 4 }, // Sab 28 (+9)
    });
    const view17 = buildGrimoireView(cleric17);
    const prog17 = view17.progressions[0]!;
    // 0º círculo: nunca tem domínio nem bônus de atributo
    expect(prog17.circles[0]!.capacity.domainCap).toBe(0);
    expect(prog17.circles[0]!.capacity.abilityBonusSlots).toBe(0);
    expect(prog17.circles[0]!.capacity.normalCap).toBe(6);
    // 1º ao 9º: todos com exatamente 1 espaço reservado de domínio (nunca multiplicado pelos 2 domínios)
    for (let c = 1; c <= 9; c += 1) {
      expect(prog17.circles[c]!.capacity.domainCap).toBe(1);
    }
    expect(prog17.circles[9]!.capacity.normalCap).toBe(2);
    expect(prog17.circles[9]!.capacity.totalCap).toBe(3);

    // Preparo em 9º de domínio (Heal, Mass — Domínio da Cura 9º)
    const prepDom9 = applyGrimoireCommand(cleric17, {
      action: "prepare",
      spellId: "heal-mass",
      slotCircle: 9,
      listId: "cleric",
      slotKind: "domain",
    });
    expect(prepDom9.ok).toBe(true);

    // Downcast (preparar magia de 3º círculo em espaço de 2º) deve ser bloqueado
    const downcast = applyGrimoireCommand(cleric17, {
      action: "prepare",
      spellId: "dispel-magic",
      slotCircle: 2,
      listId: "cleric",
      slotKind: "normal",
    });
    expect(downcast.ok).toBe(false);
    if (!downcast.ok) expect(downcast.error).toMatch(/não pode ser preparada em espaço de 2º/i);

    // Descanso: manter preparo preserva tudo; limpar com listId em multiclasse limpa apenas a classe escolhida
    let theurge = makeTheurgeFixture();
    theurge = (applyGrimoireCommand(theurge, { action: "learn", spellId: "magic-circle-against-evil", listId: "wizard" }) as { ok: true; build: CharacterBuild }).build;
    theurge = (applyGrimoireCommand(theurge, { action: "prepare", spellId: "magic-circle-against-evil", slotCircle: 3, listId: "wizard", slotKind: "normal" }) as { ok: true; build: CharacterBuild }).build;
    theurge = (applyGrimoireCommand(theurge, { action: "prepare", spellId: "magic-circle-against-evil", slotCircle: 3, listId: "cleric", slotKind: "normal" }) as { ok: true; build: CharacterBuild }).build;

    const restKeep = applyGrimoireCommand(theurge, { action: "rest", clearPrepared: false });
    expect(restKeep.ok).toBe(true);
    if (!restKeep.ok) return;
    expect(restKeep.build.grimoire?.preparedSpells?.["wizard:3"]).toEqual(["magic-circle-against-evil"]);
    expect(restKeep.build.grimoire?.preparedSpells?.["cleric:3"]).toEqual(["magic-circle-against-evil"]);

    const restClearCleric = applyGrimoireCommand(restKeep.build, {
      action: "rest",
      clearPrepared: true,
      listId: "cleric",
    });
    expect(restClearCleric.ok).toBe(true);
    if (!restClearCleric.ok) return;
    expect(restClearCleric.build.grimoire?.preparedSpells?.["cleric:3"]).toBeUndefined();
    expect(restClearCleric.build.grimoire?.preparedSpells?.["wizard:3"]).toEqual(["magic-circle-against-evil"]);
  });
});
