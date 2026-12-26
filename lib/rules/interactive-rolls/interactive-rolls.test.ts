import { describe, expect, it } from "vitest";
import { projectCombatForPlayer, projectEventsForViewer } from "@/lib/game/gm-campaign/projection";
import { DEFAULT_GM_CAMPAIGN_SETTINGS } from "@/lib/game/gm-campaign/types";
import { applyAction, currentActor, expirePendingRolls, getLegalActions, startCombat } from "@/lib/rules/combat/engine";
import { makeCombatant } from "@/lib/rules/combat/factory";
import { addCondition, hasCondition } from "@/lib/rules/conditions";
import { createRng } from "@/lib/rules/dice";
import type { ArenaMap, Combatant } from "@/lib/rules/types";
import {
  applyGmRollTimerControl,
  authorizeRollResolution,
  detectTamperedRollPayload,
  hasBlockingPendingRolls,
  isInitiativePending,
  projectInteractiveRollsForViewer,
  reconcilePendingRollsOnState,
  sortInitiativeEntriesSrd,
} from "./index";

const SIMPLE_MAP: ArenaMap = {
  width: 10,
  height: 10,
  walls: [],
};

function makeHero(overrides: Partial<Parameters<typeof makeCombatant>[0]> = {}): Combatant {
  return makeCombatant({
    id: overrides.id ?? "hero-1",
    name: overrides.name ?? "Aldric",
    team: overrides.team ?? "party",
    kind: overrides.kind ?? "pc",
    ownerId: overrides.ownerId ?? "user-1",
    position: overrides.position ?? { x: 2, y: 2 },
    abilities: overrides.abilities ?? { str: 16, dex: 14, con: 14, int: 10, wis: 12, cha: 10 },
    hp: overrides.hp ?? 24,
    bab: overrides.bab ?? 4,
    speed: overrides.speed ?? 30,
    attacks: overrides.attacks ?? [
      {
        id: "longsword",
        name: "Espada longa",
        kind: "melee",
        damage: "1d8",
        damageType: "slashing",
        critRange: 19,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: 0,
        damageBonus: 0,
      },
    ],
    ...overrides,
  });
}

function makeDino(ownerId = "user-1", ownerCombatantId = "hero-1"): Combatant {
  const unit = makeCombatant({
    id: "comp-dino-1",
    name: "Dino",
    team: "party",
    kind: "monster",
    ownerId,
    position: { x: 2, y: 3 },
    abilities: { str: 15, dex: 16, con: 15, int: 2, wis: 12, cha: 6 },
    hp: 26,
    bab: 2,
    speed: 50,
    attacks: [
      {
        id: "bite",
        name: "Mordida",
        kind: "natural",
        damage: "1d6",
        damageType: "piercing",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: 0,
        damageBonus: 0,
      },
    ],
    companionMeta: {
      companionId: "dino-rec-1",
      ownerCombatantId,
      kind: "animal-companion",
      speciesId: "fleshraker",
    },
  });
  unit.evasion = true;
  unit.saves = { fort: 5, ref: 6, will: 2 };
  return unit;
}

function makeWolf(id = "wolf-1", pos = { x: 3, y: 2 }): Combatant {
  const wolf = makeCombatant({
    id,
    name: "Lobo",
    team: "monsters",
    kind: "monster",
    position: pos,
    abilities: { str: 13, dex: 15, con: 15, int: 2, wis: 12, cha: 6 },
    hp: 13,
    bab: 1,
    speed: 50,
    attacks: [
      {
        id: "bite",
        name: "Mordida",
        kind: "natural",
        damage: "1d6",
        damageType: "piercing",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: 0,
        damageBonus: 0,
        trip: true,
      },
    ],
    abilitiesSpec: [
      {
        id: "wolf-trip",
        name: "Derrubar",
        trigger: "on-hit",
        attackIds: ["bite"],
        cost: "free-on-hit",
        effect: { kind: "trip" },
      },
    ],
  });
  wolf.saves = { fort: 5, ref: 5, will: 1 };
  return wolf;
}

describe("P0/P1/P2/P3 Interactive Rolls — Contrato, Iniciativa, Sobrevivência e Testes", () => {
  it("P0/P1: não consome RNG dos jogadores antes do clique, inclui Dino, suporta lote e preserva estado via JSON reload", () => {
    const t0 = 1_700_000_000_000;
    const hero = makeHero();
    const dino = makeDino();
    const wolf = makeWolf();

    const state = startCombat({
      seed: 4242,
      party: [hero, dino],
      monsters: [wolf],
      map: SIMPLE_MAP,
      rulesVersion: "checks-v3",
      interactiveRolls: { enabled: true, defaultTimeoutMs: 10_000, nowMs: t0 },
    });

    expect(isInitiativePending(state)).toBe(true);
    expect(hasBlockingPendingRolls(state)).toBe(true);
    // Nenhuma ação de turno legal antes de fechar iniciativa
    expect(getLegalActions(state, hero.id)).toEqual([]);
    // Monstro rolou via política IA; herói e Dino aguardam clique com result === undefined
    const pending = state.interactiveRolls!.pending;
    expect(pending.map((r) => r.actorId).sort()).toEqual(["comp-dino-1", "hero-1"]);
    for (const req of pending) {
      expect(req.status).toBe("pending");
      expect(req.result).toBeUndefined();
      expect(req.deadlineAtMs).toBe(t0 + 10_000);
    }
    expect(state.interactiveRolls!.initiativeRolls!["wolf-1"]!.status).toBe("rolled");
    expect(state.interactiveRolls!.initiativeRolls!["hero-1"]!.status).toBe("pending");
    expect(state.interactiveRolls!.initiativeRolls!["comp-dino-1"]!.status).toBe("pending");

    // Ações de combate bloqueadas enquanto iniciativa pendente
    expect(() =>
      applyAction(state, { type: "end-turn", actorId: hero.id }, { nowMs: t0 + 1000 }),
    ).toThrow(/rolagem pendente/i);

    // Simula reload/desconexão: serialização JSON pura preserva prazos e pedidos
    const reloaded = JSON.parse(JSON.stringify(state));
    const rngBeforeClick = reloaded.rngState;

    // Jogador clica para rolar iniciativa do herói
    const heroReq = reloaded.interactiveRolls.pending.find((r: { actorId: string }) => r.actorId === "hero-1")!;
    const afterHero = applyAction(
      reloaded,
      { type: "resolve-roll", actorId: "hero-1", rollRequestId: heroReq.id },
      { rollResolutionSource: "manual", rollResolvedByUserId: "user-1", nowMs: t0 + 2_000 },
    );
    expect(afterHero.rngState).not.toBe(rngBeforeClick);
    expect(isInitiativePending(afterHero)).toBe(true); // Dino ainda falta!
    expect(afterHero.interactiveRolls!.initiativeRolls!["hero-1"]!.status).toBe("rolled");
    expect(afterHero.interactiveRolls!.initiativeRolls!["hero-1"]!.natural).toBeGreaterThanOrEqual(1);
    expect(afterHero.interactiveRolls!.initiativeRolls!["hero-1"]!.natural).toBeLessThanOrEqual(20);

    // Clique duplicado no mesmo pedido é estritamente idempotente (zero RNG extra!)
    const rngAfterHero = afterHero.rngState;
    const afterDup = applyAction(
      afterHero,
      { type: "resolve-roll", actorId: "hero-1", rollRequestId: heroReq.id },
      { rollResolutionSource: "manual", rollResolvedByUserId: "user-1", nowMs: t0 + 2_100 },
    );
    expect(afterDup.rngState).toBe(rngAfterHero);
    expect(afterDup.log.length).toBe(afterHero.log.length);

    // Agora rola Dino -> fecha iniciativa e ordena combate!
    const dinoReq = afterHero.interactiveRolls!.pending.find((r) => r.actorId === "comp-dino-1")!;
    const started = applyAction(
      afterHero,
      { type: "resolve-roll", actorId: "comp-dino-1", rollRequestId: dinoReq.id },
      { rollResolutionSource: "manual", rollResolvedByUserId: "user-1", nowMs: t0 + 3_000 },
    );
    expect(isInitiativePending(started)).toBe(false);
    expect(hasBlockingPendingRolls(started)).toBe(false);
    expect(started.initiative.length).toBe(3);
  });

  it("P1: 'Rolar todos os meus' (resolve-rolls-batch) revela cada dado e respeita SRD 3.5 sem 20/1 crítico", () => {
    const t0 = 1_700_000_000_000;
    const state = startCombat({
      seed: 99,
      party: [makeHero(), makeDino()],
      monsters: [makeWolf()],
      map: SIMPLE_MAP,
      rulesVersion: "checks-v3",
      interactiveRolls: { enabled: true, defaultTimeoutMs: 10_000, nowMs: t0 },
    });
    const ids = state.interactiveRolls!.pending.map((r) => r.id);
    const afterBatch = applyAction(
      state,
      { type: "resolve-rolls-batch", actorId: "hero-1", rollRequestIds: ids },
      { rollResolutionSource: "manual", rollResolvedByUserId: "user-1", nowMs: t0 + 1500 },
    );
    expect(isInitiativePending(afterBatch)).toBe(false);
    expect(afterBatch.initiative.length).toBe(3);
    const initEvents = afterBatch.log.filter((e) => e.type === "initiative");
    expect(initEvents.length).toBe(3);

    // Verifica ordenação SRD 3.5: total desc -> bônus desc -> desempate auditável (sem 20/1 auto win/loss)
    const rng = createRng(777);
    const sorted = sortInitiativeEntriesSrd(
      [
        { combatantId: "nat20-low", name: "Lento", team: "party", bonus: -2, dexScore: 6, status: "rolled", natural: 20, total: 18 },
        { combatantId: "normal-high", name: "Veloz", team: "party", bonus: 8, dexScore: 18, status: "rolled", natural: 11, total: 19 },
        { combatantId: "tie-a", name: "A", team: "party", bonus: 4, dexScore: 18, status: "rolled", natural: 10, total: 14 },
        { combatantId: "tie-b", name: "B", team: "monsters", bonus: 4, dexScore: 18, status: "rolled", natural: 10, total: 14 },
        { combatantId: "tie-lower-bonus", name: "C", team: "party", bonus: 2, dexScore: 14, status: "rolled", natural: 12, total: 14 },
      ],
      rng,
    );
    // Total 19 vence natural 20 com total 18!
    expect(sorted.ordered[0]!.combatantId).toBe("normal-high");
    expect(sorted.ordered[1]!.combatantId).toBe("nat20-low");
    // Total 14: bônus +4 vem antes de bônus +2, e empate de (+4 vs +4) tem tieBreakerRoll auditável
    expect(sorted.ordered[4]!.combatantId).toBe("tie-lower-bonus");
    expect(sorted.ordered[2]!.tieBreakerRoll).toBeDefined();
    expect(sorted.ordered[3]!.tieBreakerRoll).toBeDefined();
    expect(sorted.ordered[2]!.tieBreakerRoll).toBeGreaterThan(sorted.ordered[3]!.tieBreakerRoll!);
  });

  it("P0: timeout exato de 10s, corrida clique vs timeout exatamente uma vez e rejeição de payload adulterado", () => {
    const t0 = 1_700_000_000_000;
    const state = startCombat({
      seed: 101,
      party: [makeHero()],
      monsters: [makeWolf()],
      map: SIMPLE_MAP,
      rulesVersion: "checks-v3",
      interactiveRolls: { enabled: true, defaultTimeoutMs: 10_000, nowMs: t0 },
    });

    // 9999ms NÃO expira
    const beforeExpiry = expirePendingRolls(state, t0 + 9_999);
    expect(beforeExpiry.changed).toBe(false);
    expect(isInitiativePending(beforeExpiry.combat)).toBe(true);

    // 10000ms expira com indicação explícita de fallback
    const atExpiry = expirePendingRolls(state, t0 + 10_000);
    expect(atExpiry.changed).toBe(true);
    expect(atExpiry.resolvedIds.length).toBe(1);
    expect(isInitiativePending(atExpiry.combat)).toBe(false);
    const resolved = atExpiry.combat.interactiveRolls!.recentResolved[0]!;
    expect(resolved.status).toBe("expired");
    expect(resolved.resolutionSource).toBe("timeout");
    expect(resolved.result!.fallbackLabelPt).toContain("10s");

    // Reenviar expiração ou clique tardio NÃO rola novamente nem altera rngState
    const rngAfter = atExpiry.combat.rngState;
    const lateClick = applyAction(
      atExpiry.combat,
      { type: "resolve-roll", actorId: "hero-1", rollRequestId: resolved.id },
      { rollResolutionSource: "manual", nowMs: t0 + 10_050 },
    );
    expect(lateClick.rngState).toBe(rngAfter);

    // Payload adulterado tentando fornecer valor de dado ou bônus é rejeitado
    expect(detectTamperedRollPayload({ type: "resolve-roll", actorId: "hero-1", rollRequestId: "x", dieValue: 20 })).toMatch(/proibido/i);
    expect(() =>
      applyAction(
        state,
        { type: "resolve-roll", actorId: "hero-1", rollRequestId: state.interactiveRolls!.pending[0]!.id, dieValue: 20 } as never,
      ),
    ).toThrow(/proibido/i);
  });

  it("P2: estabilização real 3.5 d% (10% chance, sem 5e) e cancelamento atômico ao ser curado enquanto pendente", () => {
    const t0 = 1_700_000_000_000;
    const dyingHero = makeHero({ id: "hero-dying", name: "Kael", hp: 20, abilities: { str: 10, dex: 24, con: 12, int: 10, wis: 10, cha: 10 } });
    dyingHero.hp = -3;
    addCondition(dyingHero, "dying");
    addCondition(dyingHero, "unconscious");
    const ally = makeHero({ id: "hero-ally", name: "Lyra", position: { x: 2, y: 3 }, abilities: { str: 10, dex: 8, con: 12, int: 10, wis: 14, cha: 10 } });
    const wolf = makeWolf("wolf-1", { x: 8, y: 8 });
    wolf.abilities.dex = 6;
    wolf.initiativeBonus = -2;

    const init = startCombat({
      seed: 303,
      party: [dyingHero, ally],
      monsters: [wolf],
      map: SIMPLE_MAP,
      rulesVersion: "checks-v3",
      interactiveRolls: { enabled: true, defaultTimeoutMs: 10_000, nowMs: t0 },
    });

    // Resolve iniciativa de ambos para iniciar rodada 1
    const afterInit = applyAction(
      init,
      { type: "resolve-rolls-batch", actorId: "hero-dying", rollRequestIds: init.interactiveRolls!.pending.map((p) => p.id) },
      { nowMs: t0 + 1000 },
    );

    // Avança até chegar na vez de Kael (se ainda não for)
    let state = afterInit;
    let guard = 0;
    while (
      state.status === "active" &&
      !state.interactiveRolls!.pending.some((p) => p.kind === "dying-stabilize") &&
      guard < 5
    ) {
      const cur = currentActor(state);
      state = applyAction(state, { type: "end-turn", actorId: cur.id }, { nowMs: t0 + 2000 + guard * 100 });
      guard += 1;
    }

    const stabReq = state.interactiveRolls!.pending.find((p) => p.kind === "dying-stabilize");
    expect(stabReq).toBeDefined();
    expect(stabReq!.dieSides).toBe(100);
    expect(stabReq!.chancePercent).toBe(10);
    expect(stabReq!.title).toContain("morrendo");
    expect(stabReq!.result).toBeUndefined();

    // Testa caminho 1: cura legal enquanto pendente -> cancela atomicamente sem rolar d%
    const healedClone = structuredClone(state);
    const healedHero = healedClone.combatants.find((c) => c.id === "hero-dying")!;
    healedHero.hp = 5;
    healedHero.conditions = [];
    const cancelledCount = reconcilePendingRollsOnState(healedClone, t0 + 3000);
    expect(cancelledCount).toBe(1);
    expect(healedClone.interactiveRolls!.pending.length).toBe(0);
    expect(healedClone.interactiveRolls!.recentResolved.find((r) => r.id === stabReq!.id)?.status).toBe("cancelled");

    // Testa caminho 2: jogador rola d% de verdade -> resultado 1..100, <=10 estabiliza ou >10 perde 1 PV
    const rngBefore = state.rngState;
    const afterRoll = applyAction(
      state,
      { type: "resolve-roll", actorId: "hero-dying", rollRequestId: stabReq!.id },
      { rollResolutionSource: "manual", nowMs: t0 + 4000 },
    );
    expect(afterRoll.rngState).not.toBe(rngBefore);
    const done = afterRoll.interactiveRolls!.recentResolved.find((r) => r.id === stabReq!.id)!;
    expect(done.status).toBe("resolved");
    expect(done.result!.natural).toBeGreaterThanOrEqual(1);
    expect(done.result!.natural).toBeLessThanOrEqual(100);
    const kaelAfter = afterRoll.combatants.find((c) => c.id === "hero-dying")!;
    if (done.result!.natural <= 10) {
      expect(hasCondition(kaelAfter, "stable")).toBe(true);
      expect(hasCondition(kaelAfter, "dying")).toBe(false);
      expect(kaelAfter.hp).toBe(-3);
    } else {
      expect(hasCondition(kaelAfter, "dying")).toBe(true);
      expect(kaelAfter.hp).toBe(-4);
    }
  });

  it("P3: Breath Weapon em área cria pedidos simultâneos de Reflexos para Herói + Dino (com Evasão), sem duplicar uso ou dano", () => {
    const t0 = 1_700_000_000_000;
    const hero = makeHero({ id: "hero-1", position: { x: 4, y: 4 } });
    hero.saves = { fort: 4, ref: 3, will: 2 };
    const dino = makeDino("user-1", "hero-1");
    dino.position = { x: 4, y: 5 };
    const dragon = makeCombatant({
      id: "dragon-1",
      name: "Dragão Jovem",
      team: "monsters",
      kind: "monster",
      position: { x: 2, y: 4 },
      abilities: { str: 19, dex: 20, con: 17, int: 12, wis: 13, cha: 12 },
      hp: 80,
      bab: 8,
      speed: 40,
      attacks: [
        { id: "bite", name: "Mordida", kind: "natural", damage: "1d8", damageType: "piercing", critRange: 20, critMultiplier: 2, rangeIncrement: 0, reachFeet: 5, attackBonus: 0, damageBonus: 0 },
      ],
      abilitiesSpec: [
        {
          id: "fire-breath",
          name: "Sopro de Fogo",
          trigger: "active",
          cost: "standard",
          effect: {
            kind: "breath-weapon",
            shape: "cone",
            rangeFeet: 30,
            save: "ref",
            saveDc: 15,
            onSave: "half",
            damage: "4d6",
            damageType: "fire",
          },
          uses: { max: 1, refresh: "encounter" },
        },
      ],
    });

    const init = startCombat({
      seed: 555,
      party: [hero, dino],
      monsters: [dragon],
      map: SIMPLE_MAP,
      rulesVersion: "checks-v3",
      interactiveRolls: { enabled: true, defaultTimeoutMs: 10_000, nowMs: t0 },
    });

    let state = applyAction(
      init,
      { type: "resolve-rolls-batch", actorId: "hero-1", rollRequestIds: init.interactiveRolls!.pending.map((p) => p.id) },
      { nowMs: t0 + 1000 },
    );

    // Avança até turno do dragão
    while (currentActor(state).id !== "dragon-1") {
      state = applyAction(state, { type: "end-turn", actorId: currentActor(state).id }, { nowMs: t0 + 1500 });
    }

    // Dragão usa Sopro de Fogo mirando em hero-1 (atinge hero-1 e dino simultaneamente)
    const afterBreath = applyAction(
      state,
      { type: "monster-ability", actorId: "dragon-1", abilityId: "fire-breath", targetId: "hero-1" },
      { aiAuto: true, nowMs: t0 + 2000 },
    );

    const saveRequests = afterBreath.interactiveRolls!.pending.filter((r) => r.kind === "save");
    expect(saveRequests.length).toBe(2);
    expect(saveRequests.map((r) => r.actorId).sort()).toEqual(["comp-dino-1", "hero-1"]);
    // Uso do sopro gasto exatamente uma vez
    const dragonAfter = afterBreath.combatants.find((c) => c.id === "dragon-1")!;
    expect(dragonAfter.abilityState?.["fire-breath"]?.usesRemaining).toBe(0);
    // Dano ainda NÃO aplicado antes de os jogadores rolarem!
    expect(afterBreath.combatants.find((c) => c.id === "hero-1")!.hp).toBe(24);
    expect(afterBreath.combatants.find((c) => c.id === "comp-dino-1")!.hp).toBe(26);

    // Resolve ambos os saves (hero manual, dino por timeout)
    const heroSave = saveRequests.find((r) => r.actorId === "hero-1")!;
    const afterHeroSave = applyAction(
      afterBreath,
      { type: "resolve-roll", actorId: "hero-1", rollRequestId: heroSave.id },
      { rollResolutionSource: "manual", nowMs: t0 + 4000 },
    );
    const expiredDino = expirePendingRolls(afterHeroSave, t0 + 12_000);
    expect(expiredDino.changed).toBe(true);
    expect(expiredDino.combat.interactiveRolls!.pending.length).toBe(0);
    expect(expiredDino.combat.log.filter((e) => e.type === "save").length).toBe(2);
    // Uso continua 0 (não duplicou)
    expect(expiredDino.combat.combatants.find((c) => c.id === "dragon-1")!.abilityState?.["fire-breath"]?.usesRemaining).toBe(0);
  });

  it("P0/P4: Projeção Fog/CD secreta/ACL e controles de timer do Mestre (pausar, estender, modo narrativo)", () => {
    const t0 = 1_700_000_000_000;
    const hero = makeHero({ id: "hero-1", ownerId: "user-1" });
    const wolf = makeWolf("hidden-wolf", { x: 8, y: 8 });
    const state = startCombat({
      seed: 808,
      party: [hero],
      monsters: [wolf],
      map: SIMPLE_MAP,
      rulesVersion: "checks-v3",
      interactiveRolls: {
        enabled: true,
        defaultTimeoutMs: 10_000,
        nowMs: t0,
        hideSaveDcFromPlayers: true,
      },
    });

    const ir = state.interactiveRolls!;
    // GM pausa timer -> deadline fica null e guarda remainingMsWhenPaused
    applyGmRollTimerControl(ir, { action: "pause" }, t0 + 3_000);
    expect(ir.timerPaused).toBe(true);
    expect(ir.pending[0]!.deadlineAtMs).toBeNull();
    expect(ir.pending[0]!.remainingMsWhenPaused).toBe(7_000);

    // GM estende +10s enquanto pausado e retoma
    applyGmRollTimerControl(ir, { action: "extend", extraMs: 10_000 }, t0 + 4_000);
    applyGmRollTimerControl(ir, { action: "resume" }, t0 + 5_000);
    expect(ir.pending[0]!.deadlineAtMs).toBe(t0 + 22_000);

    // GM alterna para modo narrativo sem prazo
    applyGmRollTimerControl(ir, { action: "set-mode", mode: "narrative-no-deadline" }, t0 + 6_000);
    expect(ir.pending[0]!.deadlineAtMs).toBeNull();

    // Projeção para jogador com hidden-wolf oculto no Fog of War não vaza iniciativa do lobo oculto
    const projected = projectInteractiveRollsForViewer(ir, {
      viewerRole: "player",
      viewerUserId: "user-1",
      hiddenCombatantIds: new Set(["hidden-wolf"]),
      hiddenCombatantNames: ["Lobo"],
    })!;
    expect(projected.initiativeRolls?.["hidden-wolf"]).toBeUndefined();
    expect(projected.initiativeRolls?.["hero-1"]).toBeDefined();

    // ACL: outro jogador não pode rolar por user-1; GM não pode forçar sem lease; MCP não pode assumir presente
    const req = ir.pending[0]!;
    expect(
      authorizeRollResolution({ request: req, requesterRole: "player", requesterUserId: "user-2" }).ok,
    ).toBe(false);
    expect(
      authorizeRollResolution({ request: req, requesterRole: "gm", requesterUserId: "gm-1" }).ok,
    ).toBe(false);
    expect(
      authorizeRollResolution({
        request: req,
        requesterRole: "gm",
        requesterUserId: "gm-1",
        activeLeaseController: "gm_manual",
      }).ok,
    ).toBe(true);
    expect(
      authorizeRollResolution({
        request: req,
        requesterRole: "mcp-copilot",
        requesterUserId: "gm-1",
        mcpDelegatedAllowed: true,
        activeLeaseController: null,
      }).ok,
    ).toBe(false);
  });

  it("Blocker (2): autorização dinâmica rejeita dono antigo, dono sob lease ativa (409) e GM controller congelado sem lease (403)", () => {
    const hero = makeHero({ id: "hero-dyn", name: "Aldric", ownerId: "owner-new" });
    const npc = makeWolf("npc-dyn");

    const staleOwnerReq = {
      schemaVersion: 1 as const,
      id: "roll:init:hero-dyn:1",
      seq: 1,
      kind: "initiative" as const,
      actorId: hero.id,
      actorName: hero.name,
      authorizedController: "player" as const,
      authorizedOwnerUserId: "owner-old",
      visibility: "public" as const,
      dcVisibility: "public" as const,
      dieSides: 20 as const,
      dieCount: 1,
      bonus: 2,
      modifiers: [],
      title: "Iniciativa",
      narrative: "Role!",
      status: "pending" as const,
      blocksTurnProgression: true,
      availableAtMs: 1000,
      createdAtMs: 1000,
      timeoutMs: 10_000,
      deadlineAtMs: 11_000,
      version: 1,
      continuation: { kind: "initiative-entry" as const, combatantId: hero.id, initiativeBonus: 2, dexScore: 14 },
    };

    // Dono antigo rejeitado (403), dono atual aceito (200)
    const oldOwnerRes = authorizeRollResolution({
      request: staleOwnerReq,
      actorCombatant: hero,
      requesterRole: "player",
      requesterUserId: "owner-old",
    });
    expect(oldOwnerRes.ok).toBe(false);
    if (!oldOwnerRes.ok) expect(oldOwnerRes.status).toBe(403);

    expect(
      authorizeRollResolution({
        request: staleOwnerReq,
        actorCombatant: hero,
        requesterRole: "player",
        requesterUserId: "owner-new",
      }),
    ).toEqual({ ok: true, source: "manual" });

    // Lease ativa (gm_manual ou game_ai) bloqueia o próprio dono (409)
    for (const leaseCtrl of ["gm_manual", "game_ai"] as const) {
      const blockedOwner = authorizeRollResolution({
        request: staleOwnerReq,
        actorCombatant: hero,
        requesterRole: "player",
        requesterUserId: "owner-new",
        activeLeaseController: leaseCtrl,
      });
      expect(blockedOwner.ok).toBe(false);
      if (!blockedOwner.ok) expect(blockedOwner.status).toBe(409);
    }

    // Pedido com controller congelado "gm" em PC NÃO autoriza GM sem lease ativa (403)
    const frozenGmReq = { ...staleOwnerReq, authorizedController: "gm" as const };
    const gmNoLease = authorizeRollResolution({
      request: frozenGmReq,
      actorCombatant: hero,
      requesterRole: "gm",
      requesterUserId: "gm-1",
      activeLeaseController: null,
    });
    expect(gmNoLease.ok).toBe(false);
    if (!gmNoLease.ok) expect(gmNoLease.status).toBe(403);

    // Com lease gm_manual ativa -> GM autorizado como delegated
    expect(
      authorizeRollResolution({
        request: frozenGmReq,
        actorCombatant: hero,
        requesterRole: "gm",
        requesterUserId: "gm-1",
        activeLeaseController: "gm_manual",
      }),
    ).toEqual({ ok: true, source: "delegated" });

    // NPC com controller congelado "gm" mas liveUnitControl trocado para "auto" -> GM rejeitado (403)
    const npcReq = {
      ...staleOwnerReq,
      actorId: npc.id,
      actorName: npc.name,
      authorizedController: "gm" as const,
      authorizedOwnerUserId: undefined,
    };
    expect(
      authorizeRollResolution({
        request: npcReq,
        actorCombatant: npc,
        requesterRole: "gm",
        requesterUserId: "gm-1",
        liveUnitControl: "auto",
      }).ok,
    ).toBe(false);
    expect(
      authorizeRollResolution({
        request: npcReq,
        actorCombatant: npc,
        requesterRole: "gm",
        requesterUserId: "gm-1",
        liveUnitControl: "manual",
      }),
    ).toEqual({ ok: true, source: "manual" });
  });

  it("Blocker (4): resolveInteractiveRollAction rejeita clique antes de availableAtMs e coage clique pós-deadline para fallback explícito exatamente uma vez", () => {
    const hero = makeHero({ id: "hero-time", name: "Lyra", ownerId: "u-time" });
    const monster = makeWolf("gob-time");
    const combat = startCombat({
      seed: 9090,
      party: [hero],
      monsters: [monster],
      map: SIMPLE_MAP,
      interactiveRolls: { enabled: true, defaultTimeoutMs: 10_000, nowMs: 10_000 },
    });

    const req = combat.interactiveRolls!.pending[0]!;
    // Simula janela futura (ex.: animação / bloqueio temporizado)
    req.availableAtMs = 15_000;
    req.deadlineAtMs = 25_000;
    const rngBefore = combat.rngState;

    // 1. Clique antes de availableAtMs DEVE falhar sem consumir RNG
    expect(() =>
      applyAction(
        combat,
        { type: "resolve-roll", actorId: hero.id, rollRequestId: req.id },
        { rollResolutionSource: "manual", rollResolvedByUserId: "u-time", nowMs: 12_000 },
      ),
    ).toThrow(/ainda não está disponível/);
    expect(combat.rngState).toBe(rngBefore);
    expect(combat.interactiveRolls!.pending[0]!.status).toBe("pending");

    // 2. Clique APÓS deadlineAtMs ANTES de qualquer GET/expirePendingRolls resolve explicitamente como timeout
    const afterLateClick = applyAction(
      combat,
      { type: "resolve-roll", actorId: hero.id, rollRequestId: req.id },
      { rollResolutionSource: "manual", rollResolvedByUserId: "u-time", nowMs: 26_500 },
    );
    const archived = afterLateClick.interactiveRolls!.recentResolved.find((r) => r.id === req.id)!;
    expect(archived.status).toBe("expired");
    expect(archived.resolutionSource).toBe("timeout");
    expect(archived.result?.fallbackLabelPt).toBe("Rolado automaticamente após 10s");
    expect(
      afterLateClick.log.some(
        (ev) =>
          ev.rollRequestId === req.id &&
          ev.resolutionSource === "timeout" &&
          ev.message.includes("Rolado automaticamente após 10s"),
      ),
    ).toBe(true);

    // 3. Expire posterior e clique duplicado são 100% no-op (RNG intacto, exatamente uma vez)
    const rngAfter = afterLateClick.rngState;
    const expAfter = expirePendingRolls(afterLateClick, 28_000);
    expect(expAfter.changed).toBe(false);
    expect(expAfter.combat.rngState).toBe(rngAfter);

    const dupClick = applyAction(
      afterLateClick,
      { type: "resolve-roll", actorId: hero.id, rollRequestId: req.id },
      { rollResolutionSource: "manual", rollResolvedByUserId: "u-time", nowMs: 29_000 },
    );
    expect(dupClick.rngState).toBe(rngAfter);
  });
});

it("P0 QA: hidden source and secret DC never leave request, result, combat log or public event", () => {
  const hero = makeHero();
  const hidden = makeWolf("secret-dragon", {x:8,y:8});
  hidden.name = "Dragão secreto";
  const combat = startCombat({seed:7, party:[hero], monsters:[hidden], map:SIMPLE_MAP, interactiveRolls:{enabled:true}});
  const ir = combat.interactiveRolls!;
  const req = {...ir.pending[0]!, kind:"save" as const, groupId:"secret-dragon:breath",
    sourceActorId:hidden.id, sourceActorName:hidden.name, sourceRef:"secret-breath",
    title:"Reflexos CD 22", narrative:"Contra Dragão secreto", tooltip:"Sopro de Dragão secreto",
    dc:22, dcVisibility:"gm-only" as const, result:{naturalRolls:[15], natural:15, bonus:2, total:17,
      dc:22, passed:false, summaryPt:"Herói falha (Reflexos 17 vs CD 22)."},
    status:"resolved" as const};
  ir.pending = []; ir.recentResolved = [req];
  combat.log = [{type:"save",actorId:hero.id,rollRequestId:req.id,dc:22,total:17,
    message:"Herói falha (Reflexos 17 vs CD 22)."}];
  const settings = {...DEFAULT_GM_CAMPAIGN_SETTINGS, hideSaveDcFromPlayers:true};
  const player = projectCombatForPlayer(combat, settings, new Set([hidden.id]), [hero.id], hero.ownerId).combat;
  const json = JSON.stringify(player);
  for (const secret of ["secret-dragon","secret-breath","Dragão secreto","CD 22",'"dc":22']) expect(json).not.toContain(secret);
  expect(player.interactiveRolls!.recentResolved[0]!.result?.natural).toBe(15);
  expect(player.interactiveRolls!.recentResolved[0]!.result?.passed).toBe(false);
  expect(player.log[0]!.message).toContain("teste resolvido");
  const events = [{id:"ev1",seq:1,visibility:"public" as const,kind:"combat" as const,
    summary:"Herói falha (Reflexos 17 vs CD 22).",payload:{rollRequestId:req.id,rollSourceSensitive:true},
    createdAt:"2026-12-26T00:00:00.000Z"}];
  expect(JSON.stringify(projectEventsForViewer(events,"player",hero.ownerId ?? "u",
    {hiddenCombatantIds:new Set([hidden.id]),hiddenCombatantNames:[hidden.name],hideSaveDcFromPlayers:true}))).not.toContain("CD 22");
  expect(projectEventsForViewer(events,"gm","gm")[0]!.summary).toContain("CD 22");
});
