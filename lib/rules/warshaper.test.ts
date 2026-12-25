import { describe, expect, test } from "vitest";
import { combatantFromBuild } from "@/lib/game/build-character";
import { applyHeroVitalsToCombatant, extractHeroVitals } from "@/lib/game/gm-campaign/engine";
import { applyAction, getLegalActions, moveActionRemainingFeet, startCombat } from "@/lib/rules/combat/engine";
import { makeCombatant } from "@/lib/rules/combat/factory";
import { hasCondition, isImmuneToCriticalHits, isImmuneToStun } from "@/lib/rules/conditions";
import {
  buildLegacyImportAudit,
  legacyImportBlueprintSchema,
} from "@/lib/rules/legacy-import";
import {
  WARSHAPER_MVP_MAX_MORPHIC_SLOTS,
  morphicBodyAbilityBonuses,
  morphicFastHealingAmount,
  morphicReachBonusFeet,
  stepUpNaturalDamageDie,
} from "@/lib/rules/warshaper";
import type { ArenaMap, CharacterBuild, Combatant } from "@/lib/rules/types";

function openMap(width = 12, height = 12): ArenaMap {
  return { width, height, walls: [] };
}

function makeSummitLikeBuild(opts?: { concentrationRanks?: number }): CharacterBuild {
  const audit = buildLegacyImportAudit(
    legacyImportBlueprintSchema.parse({
      sourceSystem: "dvinte-legacy",
      sourceRef: "characterview/synthetic-9",
      abilityPolicy: "legacy-declared",
      abilityAuditNote: "Fixture sintética equivalente a Druida 8 / Metamorfo de Guerra 5.",
      historicalMaxHp: 111,
      hpDivergenceReason: "PV históricos rolados (111 vs. média SRD 94).",
      allowIncompleteChoices: true,
      pendingReviewItems: [
        { area: "feats", summary: "Talentos pendentes de revisão sintética." },
      ],
    }),
    { userId: "gm-1", campaignId: "camp-1", authorizedAt: "2026-12-24T18:00:00.000Z" },
    94,
  );
  return {
    id: "hero-warshaper",
    name: "Metamorfo Sintético",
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
    skillRanks: { concentration: opts?.concentrationRanks ?? 16 },
    feats: [],
    weaponId: "quarterstaff",
    armorId: "leather",
    shieldId: null,
    gear: { waist: "belt-giant-strength-4" },
    spells: [],
    xp: 78_000,
    legacyImport: audit,
  };
}

function makeEnemy(overrides: Partial<Combatant> = {}): Combatant {
  const base = makeCombatant({
    id: "enemy-1",
    name: "Inimigo Teste",
    team: "monsters",
    kind: "monster",
    miniId: "orc",
    position: { x: 4, y: 4 },
    hp: 150,
    bab: 12,
    armorBonus: 0,
    naturalArmor: 0,
    abilities: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 },
    attacks: [
      {
        id: "greataxe",
        name: "Machado Grande",
        kind: "melee",
        damage: "1d12",
        damageType: "slashing",
        critRange: 2, // ameaça 2-20 para testar crítico determinístico!
        critMultiplier: 3,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: 20,
        damageBonus: 0,
      },
    ],
  });
  base.initiativeBonus = -20;
  return Object.assign(base, overrides);
}

describe("Fatia C — Metamorfo de Guerra (Complete Warrior pp. 79–81, Nv 1–5)", () => {
  test("Forma natural: NENHUM bônus mórfico, imunidade, alcance ou cura ativa; sofre crítico e atordoamento normalmente", () => {
    const hero = combatantFromBuild(makeSummitLikeBuild(), { x: 3, y: 4 });
    hero.initiativeBonus = -10;
    hero.saves.fort = -10; // força falha no teste contra Explosão Sonora

    expect(hero.maxHp).toBe(111);
    expect(hero.abilities.str).toBe(20); // 16 base + 4 Cinto
    expect(hero.abilities.con).toBe(14);
    expect(hero.reachFeet).toBe(5);
    expect(morphicBodyAbilityBonuses(hero)).toEqual({ str: 0, con: 0 });
    expect(morphicReachBonusFeet(hero)).toBe(0);
    expect(morphicFastHealingAmount(hero)).toBe(0);
    expect(isImmuneToCriticalHits(hero).immune).toBe(false);
    expect(isImmuneToStun(hero).immune).toBe(false);

    // Sem estar transformado: ações mórficas bloqueadas
    const enemy = makeEnemy({
      position: { x: 4, y: 4 },
      initiativeBonus: 25,
      spellcasting: "prepared",
      casterLevel: 10,
      spells: [{ id: "sound-burst", remaining: 2 }],
    });
    let state = startCombat({
      seed: 11,
      party: [hero],
      monsters: [enemy],
      map: openMap(),
    });

    // Inimigo lança Explosão Sonora (Sound Burst) -> atordoa na forma natural!
    const afterBurst = applyAction(state, {
      type: "cast",
      actorId: "enemy-1",
      spellId: "sound-burst",
      targetId: "hero-warshaper",
    });
    const naturalAfterBurst = afterBurst.combatants.find((c) => c.id === "hero-warshaper")!;
    expect(hasCondition(naturalAfterBurst, "stunned")).toBe(true);

    // Inimigo ataca na forma natural com ameaça ampla (2–20) -> confirma acerto crítico!
    let critConfirmed = false;
    for (let seed = 1; seed <= 15; seed += 1) {
      const s = startCombat({ seed, party: [hero], monsters: [enemy], map: openMap() });
      const res = applyAction(s, {
        type: "attack",
        actorId: "enemy-1",
        targetId: "hero-warshaper",
        attackId: "greataxe",
      });
      if (res.log.some((e) => e.type === "crit")) {
        critConfirmed = true;
        break;
      }
    }
    expect(critConfirmed).toBe(true);

    // Na vez do herói na forma natural: não há morphic-weapon nem morphic-heal
    state = applyAction(state, { type: "end-turn", actorId: "enemy-1" });
    const legalNatural = getLegalActions(state, "hero-warshaper");
    expect(legalNatural.some((a) => a.type === "morphic-weapon")).toBe(false);
    expect(legalNatural.some((a) => a.type === "morphic-heal")).toBe(false);
  });

  test("Nv 1 Imunidade Mórfica: imune a atordoamento (Explosão Sonora) e acertos críticos enquanto transformado", () => {
    const hero = combatantFromBuild(makeSummitLikeBuild(), { x: 3, y: 4 });
    hero.initiativeBonus = 25;
    hero.saves.fort = -20; // falharia no teste se não fosse imune!
    const enemy = makeEnemy({
      position: { x: 4, y: 4 },
      initiativeBonus: -10,
      spellcasting: "prepared",
      casterLevel: 10,
      spells: [{ id: "sound-burst", remaining: 2 }],
    });

    let state = startCombat({ seed: 3, party: [hero], monsters: [enemy], map: openMap() });
    state = applyAction(state, {
      type: "transform",
      actorId: "hero-warshaper",
      formId: "fleshraker",
      transformationSource: "wild-shape",
    });
    state = applyAction(state, { type: "end-turn", actorId: "hero-warshaper" });

    // Explosão Sonora causa dano sônico mas NÃO atordoa por Imunidade Mórfica
    const afterBurst = applyAction(state, {
      type: "cast",
      actorId: "enemy-1",
      spellId: "sound-burst",
      targetId: "hero-warshaper",
    });
    const afterBurstHero = afterBurst.combatants.find((c) => c.id === "hero-warshaper")!;
    expect(hasCondition(afterBurstHero, "stunned")).toBe(false);
    expect(afterBurst.log.some((e) => /imune a atordoamento/i.test(e.message))).toBe(true);

    // Ataque com ameaça 2–20 contra forma transformada NUNCA confirma crítico
    for (let seed = 1; seed <= 10; seed += 1) {
      let s = startCombat({ seed, party: [hero], monsters: [enemy], map: openMap() });
      s = applyAction(s, {
        type: "transform",
        actorId: "hero-warshaper",
        formId: "fleshraker",
        transformationSource: "wild-shape",
      });
      s = applyAction(s, { type: "end-turn", actorId: "hero-warshaper" });
      s = applyAction(s, {
        type: "attack",
        actorId: "enemy-1",
        targetId: "hero-warshaper",
        attackId: "greataxe",
      });
      expect(s.log.some((e) => e.type === "crit")).toBe(false);
      if (s.log.some((e) => e.type === "hit")) {
        expect(s.log.some((e) => /imune a acertos críticos/i.test(e.message))).toBe(true);
      }
    }
  });

  test("Nv 1 Armas Mórficas: ação de movimento para aprimorar (+1 passo) ou criar arma (Tabela 5-1), com limite explícito MVP de 1 slot", () => {
    expect(WARSHAPER_MVP_MAX_MORPHIC_SLOTS).toBe(1);
    expect(stepUpNaturalDamageDie("1d6")).toBe("1d8");
    expect(stepUpNaturalDamageDie("1d8")).toBe("2d6");

    const hero = combatantFromBuild(makeSummitLikeBuild(), { x: 3, y: 4 });
    hero.initiativeBonus = 25;
    let state = startCombat({
      seed: 14,
      party: [hero],
      monsters: [makeEnemy({ position: { x: 5, y: 4 } })], // a 2 quadrados (10 pés = alcance mórfico!)
      map: openMap(),
    });
    state = applyAction(state, {
      type: "transform",
      actorId: "hero-warshaper",
      formId: "fleshraker",
      transformationSource: "wild-shape",
    });
    // Avança para o turno seguinte para ter movimento + padrão livres
    state = applyAction(state, { type: "end-turn", actorId: "hero-warshaper" });
    state = applyAction(state, { type: "end-turn", actorId: "enemy-1" });

    // 1) Aprimora Mordida já existente no Fleshraker (1d6 -> 1d8) como ação de movimento
    state = applyAction(state, {
      type: "morphic-weapon",
      actorId: "hero-warshaper",
      morphicWeaponKind: "bite",
    });
    let ws = state.combatants.find((c) => c.id === "hero-warshaper")!;
    expect(moveActionRemainingFeet(ws)).toBe(0);
    expect(ws.movedThisTurn).toBe(true);
    expect(ws.usedStandard).toBe(false); // ainda pode atacar no mesmo turno!
    expect(getLegalActions(state, "hero-warshaper").some((a) => a.type === "morphic-weapon")).toBe(false);
    expect(getLegalActions(state, "hero-warshaper").some((a) => a.type === "full-attack")).toBe(false);
    expect(ws.attacks.find((a) => a.id === "bite")?.damage).toBe("1d8");
    expect(ws.activeTransformation?.morphicWeapons).toHaveLength(1);

    // Ataca no mesmo turno com a mordida ampliada a 10 pés (Alcance Mórfico!)
    state = applyAction(state, {
      type: "attack",
      actorId: "hero-warshaper",
      targetId: "enemy-1",
      attackId: "bite",
    });
    expect(state.combatants.find((c) => c.id === "hero-warshaper")!.usedStandard).toBe(true);

    // Próximo turno: desenvolve Chifrada nova (gore, Médio Tabela 5-1 = 1d6) -> substitui o slot anterior (limite MVP = 1)
    state = applyAction(state, { type: "end-turn", actorId: "hero-warshaper" });
    state = applyAction(state, { type: "end-turn", actorId: "enemy-1" });
    state = applyAction(state, {
      type: "morphic-weapon",
      actorId: "hero-warshaper",
      morphicWeaponKind: "gore",
    });
    ws = state.combatants.find((c) => c.id === "hero-warshaper")!;
    expect(ws.activeTransformation?.morphicWeapons).toHaveLength(1);
    expect(ws.attacks.find((a) => a.id === "bite")?.damage).toBe("1d6"); // mordida voltou ao base (sem empilhar 2 slots!)
    const gore = ws.attacks.find((a) => a.id === "morphic-gore");
    expect(gore).toBeDefined();
    expect(gore!.damage).toBe("1d6");
    expect(gore!.reachFeet).toBe(10); // inclui Alcance Mórfico (+5 pés)!
    expect(ws.naturalSlots?.some((s) => s.attackId === "morphic-gore")).toBe(true);
  });

  test("Nv 2 Corpo Mórfico (+4 FOR/+4 CON e +2 PV atuais/máximos por DV) sem cura infinita e sem tempHp comum; reload preserva sem duplicar", () => {
    const build = makeSummitLikeBuild();
    const hero = combatantFromBuild(build, { x: 3, y: 4 });
    hero.initiativeBonus = 25;
    expect(hero.maxHp).toBe(111);

    // Começa com 20 de dano (91 / 111)
    hero.hp = 91;
    let state = startCombat({
      seed: 21,
      party: [hero],
      monsters: [makeEnemy({ position: { x: 10, y: 10 } })],
      map: openMap(),
    });

    // Entra em Fleshraker (base STR 17, CON 15) + Corpo Mórfico (+4 STR, +4 CON, +26 PV atuais e máximos)
    state = applyAction(state, {
      type: "transform",
      actorId: "hero-warshaper",
      formId: "fleshraker",
      transformationSource: "wild-shape",
    });
    const ws = state.combatants.find((c) => c.id === "hero-warshaper")!;
    expect(ws.abilities.str).toBe(21); // 17 + 4
    expect(ws.abilities.con).toBe(19); // 15 + 4
    expect(ws.tempHp ?? 0).toBe(0); // NÃO é tempHp comum!
    expect(ws.activeTransformation?.morphicBodyHpBonus).toBe(26);
    expect(ws.maxHp).toBe(137); // 111 + 26
    // 91 + 13 (cura natural de 1ª entrada = 1 PV/nível) + 26 (Corpo Mórfico) = 130
    expect(ws.hp).toBe(130);

    // Sofre 30 de dano real enquanto transformado -> 100 / 137
    ws.hp = 100;

    // Reload (F5 / troca de encontro) preserva 100 / 137 SEM duplicar +26 nem curar de novo!
    const vitals = extractHeroVitals(ws, "2026-12-25T00:00:00Z");
    const reloaded = combatantFromBuild(build, { x: 3, y: 4 });
    applyHeroVitalsToCombatant(reloaded, vitals);
    expect(reloaded.maxHp).toBe(137);
    expect(reloaded.hp).toBe(100);
    expect(reloaded.abilities.str).toBe(21);
    expect(reloaded.abilities.con).toBe(19);

    // Reverte para forma natural -> remove 26 dos PV atuais E máximos -> 74 / 111 (ZERO cura infinita!)
    state = applyAction(state, { type: "end-turn", actorId: "hero-warshaper" });
    state = applyAction(state, { type: "end-turn", actorId: "enemy-1" });
    // Nota: início do turno curou +2 de Cura Acelerada 2 (100 -> 102)
    expect(state.combatants.find((c) => c.id === "hero-warshaper")!.hp).toBe(102);
    state = applyAction(state, { type: "revert-form", actorId: "hero-warshaper" });
    const reverted = state.combatants.find((c) => c.id === "hero-warshaper")!;
    expect(reverted.maxHp).toBe(111);
    expect(reverted.hp).toBe(76); // 102 - 26 = 76!
    expect(reverted.abilities.str).toBe(20); // voltou ao Cinto +4 FOR
    expect(reverted.abilities.con).toBe(14);

    // Se estava com 20 / 137 e reverte -> 20 - 26 = -6 / 111 (cai morrendo/inconsciente!)
    const lowHero = combatantFromBuild(build, { x: 3, y: 4 });
    lowHero.initiativeBonus = 25;
    let dangerState = startCombat({
      seed: 22,
      party: [lowHero],
      monsters: [makeEnemy({ position: { x: 10, y: 10 } })],
      map: openMap(),
    });
    dangerState = applyAction(dangerState, {
      type: "transform",
      actorId: "hero-warshaper",
      formId: "fleshraker",
      transformationSource: "wild-shape",
    });
    dangerState = applyAction(dangerState, { type: "end-turn", actorId: "hero-warshaper" });
    dangerState = applyAction(dangerState, { type: "end-turn", actorId: "enemy-1" });
    dangerState.combatants.find((c) => c.id === "hero-warshaper")!.hp = 20;
    dangerState = applyAction(dangerState, { type: "revert-form", actorId: "hero-warshaper" });
    const dyingHero = dangerState.combatants.find((c) => c.id === "hero-warshaper")!;
    expect(dyingHero.maxHp).toBe(111);
    expect(dyingHero.hp).toBe(-6);
    expect(hasCondition(dyingHero, "dying")).toBe(true);
    expect(hasCondition(dyingHero, "unconscious")).toBe(true);
  });

  test("Nv 3 Alcance Mórfico (+1,5 m sem mudar tamanho) e Nv 4 Cura Mórfica (Cura Acelerada 2 + Concentração 10 PV)", () => {
    const hero = combatantFromBuild(makeSummitLikeBuild({ concentrationRanks: 20 }), { x: 3, y: 4 });
    hero.initiativeBonus = 25;
    let state = startCombat({
      seed: 44,
      party: [hero],
      monsters: [makeEnemy({ position: { x: 5, y: 4 } })], // 10 pés de distância
      map: openMap(),
    });

    // Forma natural: 5 pés -> não alcança inimigo a 10 pés
    expect(getLegalActions(state, "hero-warshaper").some((a) => a.type === "attack")).toBe(false);

    // Transforma em Fleshraker (Médio 1×1, alcance base 5 pés + 5 pés Alcance Mórfico = 10 pés!)
    state = applyAction(state, {
      type: "transform",
      actorId: "hero-warshaper",
      formId: "fleshraker",
      transformationSource: "wild-shape",
    });
    let ws = state.combatants.find((c) => c.id === "hero-warshaper")!;
    expect(ws.size).toBe("medium"); // tamanho/footprint inalterados!
    expect(ws.reachFeet).toBe(10);
    expect(ws.attacks.every((a) => a.reachFeet === 10)).toBe(true);

    // Simula 20 de dano letal + 4 contusão (117 / 137)
    ws.hp = 117;
    ws.nonlethalDamage = 4;
    state = applyAction(state, { type: "end-turn", actorId: "hero-warshaper" });
    state = applyAction(state, { type: "end-turn", actorId: "enemy-1" });

    // Início do turno: Cura Acelerada 2 recuperou 2 PV e limpou 2 contusão (117->119, nl 4->2)
    ws = state.combatants.find((c) => c.id === "hero-warshaper")!;
    expect(ws.hp).toBe(119);
    expect(ws.nonlethalDamage).toBe(2);
    expect(state.log.some((e) => /Cura Mórfica \(Cura Acelerada 2/i.test(e.message))).toBe(true);

    // Pode atacar corpo a corpo a 10 pés sem andar!
    const legal = getLegalActions(state, "hero-warshaper");
    expect(legal.some((a) => a.type === "attack" && a.targetId === "enemy-1")).toBe(true);
    // E pode usar Cura Mórfica ativa (ação de rodada completa, CD = (137 - 119) + 2 = 20; Conc +24 -> sucesso garantido!)
    expect(legal.some((a) => a.type === "morphic-heal")).toBe(true);
    state = applyAction(state, { type: "morphic-heal", actorId: "hero-warshaper" });
    ws = state.combatants.find((c) => c.id === "hero-warshaper")!;
    expect(ws.hp).toBe(129); // +10 PV!
    expect(ws.nonlethalDamage).toBe(0); // +10 também limpou os 2 de contusão!
    expect(ws.usedFullRound).toBe(true);
  });

  test("Nv 5 Multiforme (ação padrão, mesma ativação, sem gasto/cura extra) vs Forma Instantânea (fonte ilimitada, ação de movimento)", () => {
    const hero = combatantFromBuild(makeSummitLikeBuild(), { x: 4, y: 4 });
    hero.initiativeBonus = 25;
    hero.wildShapeUsesRemaining = 1; // último uso diário!
    let state = startCombat({
      seed: 77,
      party: [hero],
      monsters: [makeEnemy({ position: { x: 10, y: 10 } })],
      map: openMap(),
    });

    // Ativação inicial consome o último uso (1 -> 0)
    state = applyAction(state, {
      type: "transform",
      actorId: "hero-warshaper",
      formId: "fleshraker",
      transformationSource: "wild-shape",
    });
    const firstForm = state.combatants.find((c) => c.id === "hero-warshaper")!;
    const activationId = firstForm.activeTransformation!.activationId;
    expect(firstForm.wildShapeUsesRemaining).toBe(0);
    expect(firstForm.usedStandard).toBe(true); // Summit usa ação padrão (Multiforme, NÃO Flashmorph!)
    expect(firstForm.usedMove).toBe(false);

    // Sofre 20 de dano para verificar que Multiforme NUNCA cura novamente
    firstForm.hp = 110;
    state = applyAction(state, { type: "end-turn", actorId: "hero-warshaper" });
    state = applyAction(state, { type: "end-turn", actorId: "enemy-1" });
    const hpBeforeSwap = state.combatants.find((c) => c.id === "hero-warshaper")!.hp; // 112 (Cura Acel. 2)
    const remainingBeforeSwap = state.combatants.find((c) => c.id === "hero-warshaper")!
      .activeTransformation!.remainingDurationSeconds;

    // Mesmo com wildShapeUsesRemaining === 0, Multiforme permite trocar para Megaraptor (Grande 2×2)!
    state = applyAction(state, {
      type: "transform",
      actorId: "hero-warshaper",
      formId: "megaraptor",
      transformationSource: "wild-shape",
    });
    const swapped = state.combatants.find((c) => c.id === "hero-warshaper")!;
    expect(swapped.activeTransformation?.formId).toBe("megaraptor");
    expect(swapped.activeTransformation?.activationId).toBe(activationId);
    expect(swapped.activeTransformation?.formRevision).toBe(2);
    expect(swapped.activeTransformation?.remainingDurationSeconds).toBe(remainingBeforeSwap);
    expect(swapped.activeTransformation?.morphicBodyHpBonus).toBe(26);
    expect(swapped.maxHp).toBe(137); // NÃO empilhou +26!
    expect(swapped.hp).toBe(hpBeforeSwap); // NÃO curou +13 de novo!
    expect(swapped.wildShapeUsesRemaining).toBe(0); // NÃO gastou uso novo!
    expect(swapped.size).toBe("large");
    expect(swapped.abilities.str).toBe(25); // Megaraptor 21 + 4 Corpo Mórfico
    expect(swapped.abilities.con).toBe(25); // Megaraptor 21 + 4 Corpo Mórfico
    expect(swapped.reachFeet).toBe(10); // Megaraptor 5 + 5 Alcance Mórfico

    // Reverter encerra a ativação -> sem usos restantes, nova transformação é bloqueada!
    state = applyAction(state, { type: "end-turn", actorId: "hero-warshaper" });
    state = applyAction(state, { type: "end-turn", actorId: "enemy-1" });
    state = applyAction(state, { type: "revert-form", actorId: "hero-warshaper" });
    state = applyAction(state, { type: "end-turn", actorId: "hero-warshaper" });
    state = applyAction(state, { type: "end-turn", actorId: "enemy-1" });
    expect(() =>
      applyAction(state, {
        type: "transform",
        actorId: "hero-warshaper",
        formId: "fleshraker",
        transformationSource: "wild-shape",
      }),
    ).toThrow(/não possui usos restantes/i);

    // Teste separado de Forma Instantânea (Flashmorph): apenas com fonte ilimitada (`unlimitedShapeshiftSource: true`)
    const flashHero = combatantFromBuild(makeSummitLikeBuild(), { x: 4, y: 4 });
    flashHero.initiativeBonus = 25;
    flashHero.unlimitedShapeshiftSource = true;
    let flashState = startCombat({
      seed: 88,
      party: [flashHero],
      monsters: [makeEnemy({ position: { x: 6, y: 4 } })],
      map: openMap(),
    });
    flashState = applyAction(flashState, {
      type: "transform",
      actorId: "hero-warshaper",
      formId: "fleshraker",
      transformationSource: "wild-shape",
    });
    const flashed = flashState.combatants.find((c) => c.id === "hero-warshaper")!;
    expect(moveActionRemainingFeet(flashed)).toBe(0);
    expect(flashed.movedThisTurn).toBe(true);
    expect(flashed.usedStandard).toBe(false); // ainda tem ação padrão livre no mesmo turno!
    // Pode atacar imediatamente no mesmo turno com ação padrão!
    flashState = applyAction(flashState, {
      type: "attack",
      actorId: "hero-warshaper",
      targetId: "enemy-1",
      attackId: "claw-left",
    });
    expect(flashState.combatants.find((c) => c.id === "hero-warshaper")!.usedStandard).toBe(true);
  });
});
