import { describe, expect, test } from "vitest";
import { combatantFromBuild, summarizeBuild } from "@/lib/game/build-character";
import {
  advanceHeroVitalsGameTime,
  applyHeroVitalsToCombatant,
  extractHeroVitals,
  initialHeroVitals,
} from "@/lib/game/gm-campaign/engine";
import { arenaPayload } from "@/lib/server/arena-payload";
import type { ArenaRecord } from "@/lib/server/models";
import { applyAction, startCombat } from "./combat/engine";
import { makeCombatant } from "./combat/factory";
import {
  HOURS_24_ROUNDS,
  HOURS_24_SECONDS,
  LONG_REST_SECONDS,
  isInstantaneousOrExpiredEffect,
  sanitizePersistedActiveEffects,
  tickActiveEffectsGameTime,
} from "./effect-duration";
import { classifyEffectDuration, projectAuthorizedEffectiveSheetView } from "./effective-sheet";
import type { ActiveEffect, ArenaMap, CharacterBuild } from "./types";

const OPEN_MAP: ArenaMap = { width: 12, height: 10, walls: [] };

function makeSyntheticCleric(): CharacterBuild {
  return {
    id: "synth-cleric-c",
    name: "Aurelio Persistência",
    raceId: "human",
    classId: "cleric",
    level: 13,
    classes: [
      { classId: "cleric", level: 7 },
      { classId: "radiant-servant-of-pelor", level: 6, advancesClassId: "cleric" },
    ],
    deityId: "pelor",
    domains: ["domain:sun", "domain:healing"],
    alignment: "LB",
    baseScores: { str: 14, dex: 12, con: 14, int: 10, wis: 17, cha: 14 },
    levelScores: { wis: 3 },
    skillRanks: { concentration: 16, heal: 10 },
    feats: ["extend-spell", "persistent-spell", "divine-metamagic", "extra-turning"],
    divineMetamagicFeatId: "persistent-spell",
    weaponId: "quarterstaff",
    armorId: "breastplate",
    shieldId: null,
    gear: {
      waist: "belt-giant-strength-4",
      neck: "amulet-natural-armor-1",
      shoulders: "cloak-resistance-1",
      ring1: "ring-protection-1",
    },
    spells: ["barkskin", "aid", "magic-vestment", "heroism", "cure-serious-wounds"],
    xp: 78_000,
  };
}

describe("Fatia C — Distinção rigorosa de durações, relógio de jogo e persistência", () => {
  test("distingue rodadas, minutos, horas, 24h persistente, permanente, concentração, mantido, instantâneo e indefinido (null ≠ permanente)", () => {
    const effects: ActiveEffect[] = [
      {
        id: "e-inst",
        effectSpecId: "spell:cure-light-wounds",
        appliedRound: 1,
        durationRounds: 0,
        remainingRounds: 0,
        conditions: [],
        label: "Curar Ferimentos Leves (instantâneo)",
      },
      {
        id: "e-rounds",
        effectSpecId: "spell:haste",
        appliedRound: 1,
        durationRounds: 13,
        remainingRounds: 13,
        durationKind: "rounds",
        conditions: [],
        label: "Velocidade",
        attackBonus: 1,
        acBonus: 1,
        speedBonus: 30,
      },
      {
        id: "e-mins",
        effectSpecId: "spell:barkskin",
        appliedRound: 1,
        durationRounds: 1300, // 130 min
        remainingRounds: 1300,
        durationKind: "minutes",
        bonusType: "enhancement",
        conditions: [],
        label: "Pele de Árvore",
        naturalArmorBonus: 5,
      },
      {
        id: "e-hours-12",
        effectSpecId: "spell:magic-vestment",
        appliedRound: 1,
        durationRounds: 7200, // 12h
        remainingRounds: 7200,
        durationKind: "hours",
        bonusType: "enhancement",
        conditions: [],
        label: "Vestimenta Mágica",
        armorEnhancementBonus: 3,
      },
      {
        id: "e-persist-24h",
        effectSpecId: "spell:righteous-wrath-of-the-faithful",
        appliedRound: 1,
        durationRounds: HOURS_24_ROUNDS,
        remainingRounds: HOURS_24_ROUNDS,
        durationKind: "hours-24",
        isPersistentSpell: true,
        bonusType: "morale",
        conditions: [],
        label: "Ira Justa dos Fiéis",
        meleeAttackBonus: 3,
        meleeDamageBonus: 3,
      },
      {
        id: "e-perm",
        effectSpecId: "spell:darkvision",
        appliedRound: 1,
        remainingRounds: null,
        durationKind: "permanent",
        conditions: [],
        label: "Visão no Escuro (Permanência)",
        dispellable: true,
      },
      {
        id: "e-conc",
        effectSpecId: "spell:detect-magic",
        appliedRound: 1,
        durationRounds: 130,
        remainingRounds: 130,
        durationKind: "concentration",
        conditions: [],
        label: "Detectar Magia",
      },
      {
        id: "e-sust",
        effectSpecId: "aura:protective",
        appliedRound: 1,
        remainingRounds: null,
        durationKind: "sustained",
        conditions: [],
        label: "Aura Mantida",
      },
      {
        id: "e-null-legacy",
        effectSpecId: "gm:shrine-blessing",
        appliedRound: 1,
        remainingRounds: null,
        conditions: [],
        label: "Bênção do Santuário",
        saveBonus: 1,
      },
    ];

    // Instantâneo (0 rodadas) é descartado e não listado
    expect(isInstantaneousOrExpiredEffect(effects[0]!)).toBe(true);
    const sanitized = sanitizePersistedActiveEffects(effects);
    expect(sanitized.some((e) => e.id === "e-inst")).toBe(false);
    expect(sanitized).toHaveLength(8);

    // Legado com `remainingRounds: null` vira `unknown-gm`, NUNCA `permanent`
    const legacy = sanitized.find((e) => e.id === "e-null-legacy")!;
    expect(legacy.durationKind).toBe("unknown-gm");
    const legacyClass = classifyEffectDuration(legacy);
    expect(legacyClass.isPermanent).toBe(false);
    expect(legacyClass.kind).toBe("unknown-gm");

    // Persistente 24h ≠ Permanente
    const persistClass = classifyEffectDuration(sanitized.find((e) => e.id === "e-persist-24h")!);
    expect(persistClass.kind).toBe("hours-24");
    expect(persistClass.isPersistent24h).toBe(true);
    expect(persistClass.isPermanent).toBe(false);
    expect(persistClass.remainingSeconds).toBe(HOURS_24_SECONDS);
    expect(persistClass.initialLabelPt).toBe("24h");
    expect(persistClass.metamagicBadgePt).toBe("Persistida (24h)");

    // Alinhamento DTO futuro (DMM Persistente + Estender Magia + alertas de expiração)
    const dmmPersist = classifyEffectDuration({
      id: "e-dmm-p",
      effectSpecId: "spell:divine-favor",
      appliedRound: 1,
      durationRounds: HOURS_24_ROUNDS,
      remainingRounds: 9600,
      durationKind: "hours-24",
      isPersistentSpell: true,
      metamagic: { featId: "persistent-spell", paidWithDmm: true, turnUndeadSpent: 7 },
      conditions: [],
      label: "Favor Divino",
    });
    expect(dmmPersist.metamagicBadgePt).toBe("Persistida (DMM)");
    expect(dmmPersist.initialLabelPt).toBe("24h");
    expect(dmmPersist.expiringSoon).toBe(false);

    const extendedBuff = classifyEffectDuration({
      id: "e-ext",
      effectSpecId: "spell:bulls-strength",
      appliedRound: 1,
      durationRounds: 260,
      remainingRounds: 260,
      durationKind: "minutes",
      metamagic: { featId: "extend-spell" },
      conditions: [],
      label: "Força do Touro",
    });
    expect(extendedBuff.isExtended).toBe(true);
    expect(extendedBuff.metamagicBadgePt).toBe("Estendida");
    expect(extendedBuff.initialLabelPt).toBe("26 min");

    const expiringLastRound = classifyEffectDuration({
      id: "e-last-round",
      effectSpecId: "spell:slow",
      appliedRound: 1,
      durationRounds: 10,
      remainingRounds: 1,
      durationKind: "rounds",
      conditions: [],
      label: "Lentidão",
    });
    expect(expiringLastRound.expiringSoon).toBe(true);
    expect(expiringLastRound.expiresNextRound).toBe(true);
    expect(expiringLastRound.initialLabelPt).toBe("1 min");

    const permClass = classifyEffectDuration(sanitized.find((e) => e.id === "e-perm")!);
    expect(permClass.kind).toBe("permanent");
    expect(permClass.isPermanent).toBe(true);
    expect(permClass.isPersistent24h).toBe(false);

    // Mesa pausada (elapsedSeconds = 0): ZERO expiração por relógio de parede
    const pausedTick = tickActiveEffectsGameTime(sanitized, 0);
    expect(pausedTick.expired).toHaveLength(0);
    expect(pausedTick.next).toHaveLength(8);

    // Avanço de 10 minutos de exploração (600s): Velocidade (78s) expira; Pele de Árvore (130m -> 120m) continua
    const after10m = tickActiveEffectsGameTime(sanitized, 600);
    expect(after10m.expired.map((e) => e.id)).toEqual(["e-rounds"]);
    expect(after10m.next.find((e) => e.id === "e-mins")?.remainingSeconds).toBe(1300 * 6 - 600);

    // Descanso longo (8h = 28.800s, sem limpeza forçada):
    // - Concentração expira (não se mantém dormindo)
    // - Pele de Árvore (120m restantes) expira
    // - Vestimenta Mágica (12h -> 3h50m restantes) continua!
    // - Persistente 24h (23h50m -> 15h50m restantes) continua!
    // - Permanente, Mantido e Indefinido sobrevivem!
    const afterRest = tickActiveEffectsGameTime(after10m.next, LONG_REST_SECONDS, {
      isLongRest: true,
    });
    expect(afterRest.expired.map((e) => e.id).sort()).toEqual(["e-conc", "e-mins"]);
    expect(afterRest.next.find((e) => e.id === "e-hours-12")?.remainingSeconds).toBe(
      7200 * 6 - 600 - LONG_REST_SECONDS,
    );
    expect(afterRest.next.find((e) => e.id === "e-persist-24h")?.remainingSeconds).toBe(
      HOURS_24_SECONDS - 600 - LONG_REST_SECONDS,
    );
    expect(afterRest.next.some((e) => e.id === "e-perm")).toBe(true);

    // Mais 16h de jogo: Vestimenta Mágica e Persistente 24h expiram, Permanente continua!
    const afterFullDay = tickActiveEffectsGameTime(afterRest.next, 16 * 3600);
    expect(afterFullDay.expired.map((e) => e.id).sort()).toEqual(["e-hours-12", "e-persist-24h"]);
    expect(afterFullDay.next.some((e) => e.id === "e-perm")).toBe(true);

    // Limpeza explícita de condições/efeitos temporários (clearConditions: true) preserva APENAS permanentes
    const afterClear = tickActiveEffectsGameTime(sanitized, LONG_REST_SECONDS, {
      isLongRest: true,
      clearTemporaryConditions: true,
    });
    expect(afterClear.next.map((e) => e.id)).toEqual(["e-perm"]);
  });

  test("ciclo completo de sessão GM: persistir vitais, reconectar (JSON round-trip), trocar de cena, avançar tempo e descansar sem tocar na ficha base", () => {
    const build = makeSyntheticCleric();
    const buildSnapshot = JSON.stringify(build);
    const hero = combatantFromBuild(build, { x: 2, y: 5 });
    hero.initiativeBonus = 20;
    hero.spells = [
      { id: "barkskin", remaining: 1 },
      { id: "aid", remaining: 1 },
      { id: "magic-vestment", remaining: 1 },
    ];
    hero.preparedEntries = hero.spells.map((s, idx) => ({
      entryId: `qa-dur:${idx}:${s.id}`,
      spellId: s.id,
      progressionId: "cleric",
      circle: s.id === "magic-vestment" ? 3 : 2,
      domainRestricted: false,
      spent: false,
      executable: true,
    }));
    const foe = makeCombatant({
      id: "orc-c",
      name: "Orc",
      team: "monsters",
      position: { x: 8, y: 5 },
      abilities: { str: 14, dex: 10, con: 14, int: 8, wis: 8, cha: 8 },
      hp: 80,
      bab: 3,
      attacks: [],
    });
    foe.initiativeBonus = -20;

    let state = startCombat({ seed: 901, party: [hero], monsters: [foe], map: OPEN_MAP });
    for (const spellId of ["barkskin", "aid", "magic-vestment"]) {
      while (state.initiative[state.turnIndex]?.id !== build.id) {
        state = applyAction(state, {
          type: "end-turn",
          actorId: state.initiative[state.turnIndex]!.id,
        });
      }
      state = applyAction(state, { type: "cast", actorId: build.id, spellId, targetId: build.id });
      state = applyAction(state, { type: "end-turn", actorId: build.id });
    }

    const afterCombatHero = state.combatants.find((c) => c.id === build.id)!;
    // Adiciona efeito permanente explícito (ex.: Visão no Escuro com Permanência autorizada pelo Mestre)
    afterCombatHero.activeEffects = [
      ...(afterCombatHero.activeEffects ?? []),
      {
        id: "perm-darkvision",
        effectSpecId: "spell:darkvision",
        appliedRound: 1,
        remainingRounds: null,
        durationKind: "permanent",
        conditions: [],
        label: "Visão no Escuro (Permanência)",
        dispellable: true,
      },
    ];

    const sheetInCombat = projectAuthorizedEffectiveSheetView({
      build,
      combatant: afterCombatHero,
      combat: state,
      context: "gm-combat",
      viewerRole: "owner",
      revision: "r1",
    })!;

    // 1. Sai do combate -> extrai HeroVitals e serializa em JSONB (simulando DB + reconexão F5)
    const vitals0 = initialHeroVitals(build, "2026-12-25T10:00:00Z");
    const persistedVitals = JSON.parse(
      JSON.stringify(extractHeroVitals(afterCombatHero, "2026-12-25T10:05:00Z", vitals0)),
    );
    expect(persistedVitals.tempHp).toBeGreaterThan(0);
    expect(persistedVitals.activeEffects.length).toBeGreaterThanOrEqual(4);

    // 2. Fora de combate (troca de cena / Hub de campanha): Ficha Viva projeta exatamente os mesmos valores de CA e PV temp
    const sheetInScene = projectAuthorizedEffectiveSheetView({
      build,
      vitals: persistedVitals,
      context: "gm-scene",
      viewerRole: "owner",
      revision: "r2",
    })!;
    expect(sheetInScene.ac.normal.current).toBe(sheetInCombat.ac.normal.current);
    expect(sheetInScene.hp.tempHp).toBe(sheetInCombat.hp.tempHp);

    // 3. Novo encontro após reconexão: applyHeroVitalsToCombatant restaura buffs e campos legados com paridade
    const rehydrated = combatantFromBuild(build, { x: 1, y: 1 });
    applyHeroVitalsToCombatant(rehydrated, persistedVitals);
    const sheetReconnected = projectAuthorizedEffectiveSheetView({
      build,
      combatant: rehydrated,
      context: "gm-combat",
      viewerRole: "owner",
      revision: "r3",
    })!;
    expect(sheetReconnected.ac.normal.current).toBe(sheetInCombat.ac.normal.current);
    expect(sheetReconnected.hp.tempHp).toBe(sheetInCombat.hp.tempHp);

    // 4. Sessão pausada (0s de tempo de jogo): nada expira
    const afterPause = advanceHeroVitalsGameTime(persistedVitals, 0, "2026-12-26T10:05:00Z");
    expect(afterPause.activeEffects?.length).toBe(persistedVitals.activeEffects.length);

    // 5. Exploração de 3 horas (10.800s): Ajuda (13min) e Pele de Árvore (130min) expiram;
    //    Vestimenta Mágica (13h -> ~10h) e Permanência sobrevivem; PV temporários de Ajuda somem!
    const after3h = advanceHeroVitalsGameTime(persistedVitals, 3 * 3600, "2026-12-25T13:05:00Z", {
      heroLevel: build.level,
    });
    expect(after3h.tempHp).toBeUndefined();
    const specIds3h = (after3h.activeEffects ?? []).map((e) => e.effectSpecId);
    expect(specIds3h).not.toContain("spell:aid");
    expect(specIds3h).not.toContain("spell:barkskin");
    expect(specIds3h).toContain("spell:magic-vestment:armor");
    expect(specIds3h).toContain("spell:darkvision");

    // 6. Descanso longo de 8h: Vestimenta Mágica ainda tem ~2h restantes (13h - 3h - 8h), Permanente intacto
    const afterRest = advanceHeroVitalsGameTime(after3h, LONG_REST_SECONDS, "2026-12-25T21:05:00Z", {
      isLongRest: true,
      heroLevel: build.level,
    });
    expect((afterRest.activeEffects ?? []).map((e) => e.effectSpecId)).toContain("spell:magic-vestment:armor");
    expect((afterRest.activeEffects ?? []).map((e) => e.effectSpecId)).toContain("spell:darkvision");

    // 7. Mais 3 horas: Vestimenta Mágica expira e CA volta exatamente à ficha base!
    const afterTotal14h = advanceHeroVitalsGameTime(afterRest, 3 * 3600, "2026-12-26T00:05:00Z");
    expect((afterTotal14h.activeEffects ?? []).map((e) => e.effectSpecId)).toEqual(["spell:darkvision"]);
    const sheetBackToBase = projectAuthorizedEffectiveSheetView({
      build,
      vitals: afterTotal14h,
      context: "campaign-hub",
      viewerRole: "owner",
      revision: "r4",
    })!;
    expect(sheetBackToBase.ac.normal.current).toBe(summarizeBuild(build).ac);
    expect(sheetBackToBase.ac.normal.delta).toBe(0);

    // 8. Ficha base (CharacterBuild) permanece 100% imutável
    expect(JSON.stringify(build)).toBe(buildSnapshot);
  });

  test("isolamento Arena Sandbox: buffs e PV de treino ficam restritos à cópia efêmera sem contaminar build global", () => {
    const globalBuild = makeSyntheticCleric();
    const globalBefore = JSON.stringify(globalBuild);

    const sandboxCopy = structuredClone(globalBuild);
    const sandboxHero = combatantFromBuild(sandboxCopy, { x: 2, y: 4 });
    sandboxHero.tempHp = 15;
    sandboxHero.activeEffects = [
      {
        id: "sbx-bark",
        effectSpecId: "spell:barkskin",
        appliedRound: 1,
        durationRounds: 1300,
        remainingRounds: 1300,
        durationKind: "minutes",
        bonusType: "enhancement",
        conditions: [],
        label: "Pele de Árvore",
        naturalArmorBonus: 5,
      },
    ];

    const record = {
      id: "arena_sbx_1",
      mode: "multiplayer",
      progressionPolicy: "sandbox",
      stage: 1,
      seed: 42,
      title: "Treino Sandbox",
      builds: [sandboxCopy],
      combat: {
        status: "active",
        round: 1,
        turnIndex: 0,
        initiative: [{ id: sandboxHero.id, total: 12, dex: 12 }],
        combatants: [sandboxHero],
        map: OPEN_MAP,
        log: [],
        actionLog: [],
        seed: 42,
        rngState: 42,
      },
      log: [],
      version: 2,
      damageHistory: {},
      trades: [],
      updatedAt: new Date(),
    } as unknown as ArenaRecord;

    const payload = arenaPayload(record, "user_1");
    expect(payload.sandbox).toBe(true);
    expect(payload.progressionPolicy).toBe("sandbox");
    expect(payload.trades).toEqual([]);

    const sandboxSheet = projectAuthorizedEffectiveSheetView({
      build: sandboxCopy,
      combatant: payload.combat.combatants[0]!,
      combat: payload.combat,
      context: "arena-local",
      viewerRole: "owner",
      revision: String(payload.version),
    })!;
    expect(sandboxSheet.ac.normal.delta).toBe(4); // +5 Pele de Árvore sobre Amuleto +1

    // Ficha global (fora da arena) não recebe nenhum buff da cópia Sandbox
    const globalSheet = projectAuthorizedEffectiveSheetView({
      build: globalBuild,
      context: "global-sheet",
      viewerRole: "owner",
    })!;
    expect(globalSheet.hasLiveState).toBe(false);
    expect(globalSheet.ac.normal.delta).toBe(0);
    expect(globalSheet.activeEffects).toHaveLength(0);
    expect(JSON.stringify(globalBuild)).toBe(globalBefore);
  });
});
