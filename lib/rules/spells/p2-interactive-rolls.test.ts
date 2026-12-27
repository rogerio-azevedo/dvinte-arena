import { describe, expect, test } from "vitest";
import { combatantFromBuild } from "@/lib/game/build-character";
import { generateCharacter } from "@/lib/game/generate-character";
import { projectCampaignCombatForViewer } from "@/lib/campaign/vision";
import { projectEncounterRunForPlayer } from "@/lib/game/gm-campaign/projection";
import { DEFAULT_GM_CAMPAIGN_SETTINGS, type GmEncounterRunData } from "@/lib/game/gm-campaign/types";
import { applyAction, currentActor, startCombat } from "@/lib/rules/combat/engine";
import {
  authorizeRollResolution,
  createInteractiveRollsState,
  listExpiredRollActions,
  reconcilePendingRollsOnState,
} from "@/lib/rules/interactive-rolls";
import { createInitialSessionVisionState } from "@/lib/rules/vision";
import { arenaPayload } from "@/lib/server/arena-payload";
import type { CharacterBuild, CombatState } from "@/lib/rules/types";

function makeCaster(
  id: string,
  ownerId: string,
  classId: "wizard" | "cleric",
  preparedSpells: Record<string, string[]>,
  opts: { name?: string; seed?: number; pos?: { x: number; y: number } } = {},
) {
  const build: CharacterBuild = {
    ...generateCharacter({ classId, level: 12, seed: opts.seed ?? 801 }),
    id,
    ownerId,
    name: opts.name ?? `Conjurador ${id}`,
    baseScores:
      classId === "wizard"
        ? { str: 10, dex: 16, con: 14, int: 24, wis: 12, cha: 10 }
        : { str: 12, dex: 14, con: 14, int: 10, wis: 24, cha: 14 },
    spells: [],
    grimoire: { preparedSpells, revision: 1 },
  };
  return { build, combatant: combatantFromBuild(build, opts.pos ?? { x: 2, y: 2 }) };
}

function makeHumanTarget(
  id: string,
  ownerId: string,
  opts: { name?: string; seed?: number; pos?: { x: number; y: number }; wis?: number; con?: number; sr?: number } = {},
) {
  const build: CharacterBuild = {
    ...generateCharacter({ classId: "fighter", level: 10, seed: opts.seed ?? 802 }),
    id,
    ownerId,
    name: opts.name ?? `Alvo ${id}`,
    baseScores: {
      str: 16,
      dex: 14,
      con: opts.con ?? 10,
      int: 10,
      wis: opts.wis ?? 6,
      cha: 8,
    },
  };
  const combatant = combatantFromBuild(build, opts.pos ?? { x: 4, y: 2 });
  combatant.team = "monsters";
  if (opts.sr !== undefined) {
    combatant.spellResistance = opts.sr;
  }
  return { build, combatant };
}

function enableManualRolls(state: CombatState, nowMs = 50_000, timeoutMs = 10_000) {
  state.interactiveRolls = createInteractiveRollsState(
    { enabled: true, defaultTimeoutMs: timeoutMs, nowMs },
    "combat",
  );
}

function roundTripJson(state: CombatState): CombatState {
  return JSON.parse(JSON.stringify(state)) as CombatState;
}

describe("P2 — Continuações serializáveis dedicadas de TRs interativos (agência do jogador)", () => {
  test("Hold Monster inicial + repetido: zero RNG antes do clique, serialização JSON, clique/timeout, consumo único e exatamente 1 tick por turno", () => {
    const caster = makeCaster("hm-caster", "u-caster", "wizard", { "wizard:5": ["hold-monster"] });
    const target = makeHumanTarget("hm-target", "u-target", { wis: 4 });
    const state = startCombat({
      seed: 101,
      party: [caster.combatant],
      monsters: [target.combatant],
      map: { width: 10, height: 8, walls: [] },
      rulesVersion: "checks-v3",
    });
    state.turnIndex = state.initiative.findIndex((i) => i.id === caster.combatant.id);
    enableManualRolls(state, 10_000, 10_000);
    const prep = state.combatants
      .find((c) => c.id === caster.combatant.id)!
      .preparedEntries!.find((e) => e.spellId === "hold-monster")!;

    const rngBeforeCast = state.rngState;
    const afterCast = applyAction(
      state,
      {
        type: "cast",
        actorId: caster.combatant.id,
        targetId: target.combatant.id,
        spellId: "hold-monster",
        preparedEntryId: prep.entryId,
      },
      { nowMs: 10_000 },
    );

    // 1. Pendente enfileirado sem RNG prévio, sem resultado, sem paralisia, slot gasto 1x
    const pendingInitial = afterCast.interactiveRolls!.pending;
    expect(pendingInitial).toHaveLength(1);
    expect(pendingInitial[0]!.continuation.kind).toBe("p2-hold-monster-save");
    expect(pendingInitial[0]!.result).toBeUndefined();
    expect(afterCast.rngState).toBe(rngBeforeCast);
    expect(afterCast.combatants.find((c) => c.id === target.combatant.id)!.conditions).not.toContain("paralyzed");
    expect(
      afterCast.combatants
        .find((c) => c.id === caster.combatant.id)!
        .preparedEntries!.find((e) => e.entryId === prep.entryId)!.spent,
    ).toBe(true);

    // Bloqueia end-turn enquanto save pendente
    expect(() =>
      applyAction(afterCast, { type: "end-turn", actorId: caster.combatant.id }, { nowMs: 11_000 }),
    ).toThrow(/rolagem pendente/i);

    // Simula reload (round-trip JSON completo) e escolhe seed que garante falha no save inicial para testar o repetido
    const reloaded = roundTripJson(afterCast);
    const reqInit = reloaded.interactiveRolls!.pending[0]!;
    // Garante CD alta o bastante para falhar deterministicamente (exceto 20 natural)
    if (reqInit.continuation.kind === "p2-hold-monster-save") {
      reqInit.continuation.dc = 35;
      reqInit.dc = 35;
    }

    // 2. Clique manual do dono resolve o save inicial
    const afterInitResolve = applyAction(
      reloaded,
      { type: "resolve-roll", actorId: target.combatant.id, rollRequestId: reqInit.id },
      { nowMs: 12_000, rollResolutionSource: "manual", rollResolvedByUserId: "u-target" },
    );
    expect(afterInitResolve.interactiveRolls!.pending).toHaveLength(0);
    const heldTarget = afterInitResolve.combatants.find((c) => c.id === target.combatant.id)!;
    expect(heldTarget.conditions).toContain("paralyzed");
    const holdEffBeforeTurn = heldTarget.activeEffects!.find((e) => e.effectSpecId === "spell:hold-monster")!;
    expect(holdEffBeforeTurn.remainingRounds).toBe(12);
    const saveLogsAfterInit = afterInitResolve.log.filter((e) => e.type === "save").length;
    expect(saveLogsAfterInit).toBe(1);

    // 3. Clique duplicado é estritamente idempotente (zero re-rolagem, zero RNG extra, zero evento extra)
    const rngAfterInit = afterInitResolve.rngState;
    const afterDupClick = applyAction(
      afterInitResolve,
      { type: "resolve-roll", actorId: target.combatant.id, rollRequestId: reqInit.id },
      { nowMs: 12_100, rollResolutionSource: "manual", rollResolvedByUserId: "u-target" },
    );
    expect(afterDupClick.rngState).toBe(rngAfterInit);
    expect(afterDupClick.log.filter((e) => e.type === "save")).toHaveLength(saveLogsAfterInit);

    // 4. Encerra turno do conjurador -> turno do alvo paralisado PAUSA no TR repetido sem RNG/log/tick antecipado!
    const rngBeforeRepeatTurn = afterDupClick.rngState;
    const onParalyzedTurn = applyAction(
      afterDupClick,
      { type: "end-turn", actorId: caster.combatant.id },
      { nowMs: 13_000 },
    );
    expect(onParalyzedTurn.rngState).toBe(rngBeforeRepeatTurn);
    expect(currentActor(onParalyzedTurn).id).toBe(target.combatant.id);
    const pendingRepeat = onParalyzedTurn.interactiveRolls!.pending;
    expect(pendingRepeat).toHaveLength(1);
    expect(pendingRepeat[0]!.continuation.kind).toBe("p2-hold-repeated-save");
    expect(pendingRepeat[0]!.result).toBeUndefined();
    expect(onParalyzedTurn.log.filter((e) => e.type === "save")).toHaveLength(saveLogsAfterInit);
    // Duração NÃO foi descontada antes da rolagem humana!
    expect(
      onParalyzedTurn.combatants
        .find((c) => c.id === target.combatant.id)!
        .activeEffects!.find((e) => e.effectSpecId === "spell:hold-monster")!.remainingRounds,
    ).toBe(12);

    // 5. Timeout de 10s resolve o TR repetido: consome exatamente 1 tick (12 -> 11) e avança de volta ao conjurador!
    const reloadedRepeat = roundTripJson(onParalyzedTurn);
    const repeatReq = reloadedRepeat.interactiveRolls!.pending[0]!;
    if (repeatReq.continuation.kind === "p2-hold-repeated-save") {
      repeatReq.continuation.dc = 35;
      repeatReq.dc = 35;
    }
    const expiredActions = listExpiredRollActions(reloadedRepeat, 24_000);
    expect(expiredActions).toHaveLength(1);
    const afterTimeoutRepeat = applyAction(reloadedRepeat, expiredActions[0]!, {
      nowMs: 24_000,
      rollResolutionSource: "timeout",
    });
    expect(afterTimeoutRepeat.interactiveRolls!.pending).toHaveLength(0);
    expect(afterTimeoutRepeat.log.filter((e) => e.type === "save")).toHaveLength(saveLogsAfterInit + 1);
    expect(afterTimeoutRepeat.log.at(-2)?.message ?? "").not.toMatch(/duplicado/);
    // Exatamente 1 tick de duração (12 -> 11) e turno avançou de volta ao conjurador!
    expect(
      afterTimeoutRepeat.combatants
        .find((c) => c.id === target.combatant.id)!
        .activeEffects!.find((e) => e.effectSpecId === "spell:hold-monster")!.remainingRounds,
    ).toBe(11);
    expect(currentActor(afterTimeoutRepeat).id).toBe(caster.combatant.id);

    // 6. Reconciliação cancela p2-hold-repeated-save se alvo ficar atordoado antes da rolagem
    const stunnedCopy = roundTripJson(onParalyzedTurn);
    stunnedCopy.combatants.find((c) => c.id === target.combatant.id)!.conditions.push("stunned");
    expect(reconcilePendingRollsOnState(stunnedCopy, 14_000)).toBe(1);
    expect(stunnedCopy.interactiveRolls!.pending).toHaveLength(0);
  });

  test("Glitterdust com 2 alvos humanos: delineamento imediato (inclusive invisível) sem RNG, 2 saves independentes com ACL e sem duplicar ActiveEffect", () => {
    const caster = makeCaster("gd-caster", "u-caster", "wizard", { "wizard:2": ["glitterdust"] }, { pos: { x: 1, y: 2 } });
    const pc1 = makeHumanTarget("gd-pc1", "u-pc1", { name: "PC Invisivel", pos: { x: 5, y: 2 }, wis: 4 });
    const pc2 = makeHumanTarget("gd-pc2", "u-pc2", { name: "PC Aliado", pos: { x: 6, y: 2 }, wis: 4 });
    pc1.combatant.activeEffects = [
      {
        id: "eff-invis-pc1",
        effectSpecId: "spell:invisibility",
        appliedRound: 1,
        durationKind: "minutes",
        durationRounds: 50,
        remainingRounds: 50,
        conditions: [],
        label: "Invisibilidade",
      },
    ];
    const state = startCombat({
      seed: 202,
      party: [caster.combatant],
      monsters: [pc1.combatant, pc2.combatant],
      map: { width: 10, height: 8, walls: [] },
      rulesVersion: "checks-v3",
    });
    state.turnIndex = state.initiative.findIndex((i) => i.id === caster.combatant.id);
    enableManualRolls(state, 20_000, 10_000);
    const prep = state.combatants
      .find((c) => c.id === caster.combatant.id)!
      .preparedEntries!.find((e) => e.spellId === "glitterdust")!;

    const rngBefore = state.rngState;
    const afterCast = applyAction(
      state,
      {
        type: "cast",
        actorId: caster.combatant.id,
        spellId: "glitterdust",
        destination: { x: 5, y: 2 },
        preparedEntryId: prep.entryId,
      },
      { nowMs: 20_000 },
    );

    // Zero RNG antes dos cliques; ambos delineados imediatamente; nenhum cego ainda; 2 pendentes no mesmo grupo
    expect(afterCast.rngState).toBe(rngBefore);
    expect(afterCast.interactiveRolls!.pending).toHaveLength(2);
    expect(afterCast.interactiveRolls!.pending.every((r) => r.continuation.kind === "p2-glitterdust-save")).toBe(true);
    const groupIds = new Set(afterCast.interactiveRolls!.pending.map((r) => r.groupId));
    expect(groupIds.size).toBe(1);

    for (const id of [pc1.combatant.id, pc2.combatant.id]) {
      const u = afterCast.combatants.find((c) => c.id === id)!;
      expect(u.activeEffects?.filter((e) => e.effectSpecId === "spell:glitterdust")).toHaveLength(1);
      expect(u.activeEffects?.some((e) => e.glitterdustOutlined && e.hidePenalty === -40)).toBe(true);
      expect(u.conditions).not.toContain("blinded");
    }

    const req1 = afterCast.interactiveRolls!.pending.find((r) => r.actorId === pc1.combatant.id)!;
    const req2 = afterCast.interactiveRolls!.pending.find((r) => r.actorId === pc2.combatant.id)!;

    // ACL cruzada: u-pc1 NÃO pode rolar o save de pc2
    expect(
      authorizeRollResolution({
        request: req2,
        actorCombatant: afterCast.combatants.find((c) => c.id === pc2.combatant.id),
        requesterRole: "player",
        requesterUserId: "u-pc1",
      }).ok,
    ).toBe(false);

    // Força CD 35 em req1 (falha) e CD 1 em req2 (passa, exceto nat 1) após round-trip JSON
    const reloaded = roundTripJson(afterCast);
    const r1 = reloaded.interactiveRolls!.pending.find((r) => r.id === req1.id)!;
    const r2 = reloaded.interactiveRolls!.pending.find((r) => r.id === req2.id)!;
    if (r1.continuation.kind === "p2-glitterdust-save") {
      r1.continuation.dc = 35;
      r1.dc = 35;
    }
    if (r2.continuation.kind === "p2-glitterdust-save") {
      r2.continuation.dc = -10;
      r2.dc = -10;
    }

    // Resolve PC1: fica cego sobre o MESMO ActiveEffect (sem duplicar!), PC2 segue pendente
    const afterPc1 = applyAction(
      reloaded,
      { type: "resolve-roll", actorId: pc1.combatant.id, rollRequestId: r1.id },
      { nowMs: 21_000, rollResolutionSource: "manual", rollResolvedByUserId: "u-pc1" },
    );
    expect(afterPc1.interactiveRolls!.pending).toHaveLength(1);
    const u1 = afterPc1.combatants.find((c) => c.id === pc1.combatant.id)!;
    expect(u1.conditions).toContain("blinded");
    expect(u1.activeEffects?.filter((e) => e.effectSpecId === "spell:glitterdust")).toHaveLength(1);

    // Resolve PC2: resiste à cegueira, mas segue delineado (−40 Esconder-se)
    const afterPc2 = applyAction(
      afterPc1,
      { type: "resolve-roll", actorId: pc2.combatant.id, rollRequestId: r2.id },
      { nowMs: 22_000, rollResolutionSource: "manual", rollResolvedByUserId: "u-pc2" },
    );
    expect(afterPc2.interactiveRolls!.pending).toHaveLength(0);
    const u2 = afterPc2.combatants.find((c) => c.id === pc2.combatant.id)!;
    expect(u2.conditions).not.toContain("blinded");
    expect(u2.activeEffects?.some((e) => e.glitterdustOutlined && e.hidePenalty === -40)).toBe(true);
  });

  test("Silence em alvo hostil humano aguarda Vontade antes de criar zona ancorada; em ponto cria imediatamente sem save", () => {
    const caster = makeCaster("sil-caster", "u-caster", "cleric", { "cleric:2": ["silence", "silence"] });
    const target = makeHumanTarget("sil-target", "u-target", { wis: 4 });
    const state = startCombat({
      seed: 303,
      party: [caster.combatant],
      monsters: [target.combatant],
      map: { width: 10, height: 8, walls: [] },
      rulesVersion: "checks-v3",
    });
    state.turnIndex = state.initiative.findIndex((i) => i.id === caster.combatant.id);
    enableManualRolls(state, 30_000, 10_000);
    const preps = state.combatants
      .find((c) => c.id === caster.combatant.id)!
      .preparedEntries!.filter((e) => e.spellId === "silence");

    // 1. Alvo hostil humano: enfileira p2-silence-save, zero RNG, zero zona criada ainda!
    const rngBefore = state.rngState;
    const afterTargetCast = applyAction(
      state,
      {
        type: "cast",
        actorId: caster.combatant.id,
        targetId: target.combatant.id,
        spellId: "silence",
        preparedEntryId: preps[0]!.entryId,
      },
      { nowMs: 30_000 },
    );
    expect(afterTargetCast.rngState).toBe(rngBefore);
    expect(afterTargetCast.zones ?? []).toHaveLength(0);
    expect(afterTargetCast.interactiveRolls!.pending).toHaveLength(1);
    expect(afterTargetCast.interactiveRolls!.pending[0]!.continuation.kind).toBe("p2-silence-save");

    // 1a. Se o alvo PASSAR no save -> nenhuma zona é criada
    const passBranch = roundTripJson(afterTargetCast);
    const passReq = passBranch.interactiveRolls!.pending[0]!;
    if (passReq.continuation.kind === "p2-silence-save") {
      passReq.continuation.dc = -10;
      passReq.dc = -10;
    }
    const afterPass = applyAction(
      passBranch,
      { type: "resolve-roll", actorId: target.combatant.id, rollRequestId: passReq.id },
      { nowMs: 31_000, rollResolutionSource: "manual", rollResolvedByUserId: "u-target" },
    );
    expect(afterPass.zones ?? []).toHaveLength(0);

    // 1b. Se o alvo FALHAR no save -> cria zona de Silêncio móvel ancorada no alvo!
    const failBranch = roundTripJson(afterTargetCast);
    const failReq = failBranch.interactiveRolls!.pending[0]!;
    if (failReq.continuation.kind === "p2-silence-save") {
      failReq.continuation.dc = 35;
      failReq.dc = 35;
    }
    const afterFail = applyAction(
      failBranch,
      { type: "resolve-roll", actorId: target.combatant.id, rollRequestId: failReq.id },
      { nowMs: 31_000, rollResolutionSource: "manual", rollResolvedByUserId: "u-target" },
    );
    expect(afterFail.zones).toHaveLength(1);
    expect(afterFail.zones![0]!.kind).toBe("silence");
    expect(afterFail.zones![0]!.anchorActorId).toBe(target.combatant.id);

    // 2. Silêncio em ponto (`destination`): SRD 3.5 sem TR/RM -> cria zona estacionária imediatamente!
    const afterPointCast = applyAction(
      state,
      {
        type: "cast",
        actorId: caster.combatant.id,
        spellId: "silence",
        destination: { x: 6, y: 4 },
        preparedEntryId: preps[1]!.entryId,
      },
      { nowMs: 30_000 },
    );
    expect(afterPointCast.interactiveRolls!.pending).toHaveLength(0);
    expect(afterPointCast.zones).toHaveLength(1);
    expect(afterPointCast.zones![0]!.anchorActorId).toBeUndefined();
  });

  test("Blindness/Deafness preserva escolha explícita (deafened vs blinded) na continuação e respeita RM antes do save", () => {
    const caster = makeCaster("bd-caster", "u-caster", "wizard", { "wizard:2": ["blindness-deafness"] });
    const target = makeHumanTarget("bd-target", "u-target", { con: 4 });
    const state = startCombat({
      seed: 404,
      party: [caster.combatant],
      monsters: [target.combatant],
      map: { width: 10, height: 8, walls: [] },
      rulesVersion: "checks-v3",
    });
    state.turnIndex = state.initiative.findIndex((i) => i.id === caster.combatant.id);
    enableManualRolls(state, 40_000, 10_000);
    const prep = state.combatants
      .find((c) => c.id === caster.combatant.id)!
      .preparedEntries!.find((e) => e.spellId === "blindness-deafness")!;

    const rngBefore = state.rngState;
    const afterCast = applyAction(
      state,
      {
        type: "cast",
        actorId: caster.combatant.id,
        targetId: target.combatant.id,
        spellId: "blindness-deafness",
        blindnessDeafnessChoice: "deafened",
        preparedEntryId: prep.entryId,
      },
      { nowMs: 40_000 },
    );
    expect(afterCast.rngState).toBe(rngBefore);
    const req = afterCast.interactiveRolls!.pending[0]!;
    expect(req.continuation.kind).toBe("p2-blindness-deafness-save");
    expect(req.saveType).toBe("fort");
    if (req.continuation.kind === "p2-blindness-deafness-save") {
      expect(req.continuation.chosenCondition).toBe("deafened");
    }

    const reloaded = roundTripJson(afterCast);
    const r = reloaded.interactiveRolls!.pending[0]!;
    if (r.continuation.kind === "p2-blindness-deafness-save") {
      r.continuation.dc = 35;
      r.dc = 35;
    }
    const afterFail = applyAction(
      reloaded,
      { type: "resolve-roll", actorId: target.combatant.id, rollRequestId: r.id },
      { nowMs: 41_000, rollResolutionSource: "manual", rollResolvedByUserId: "u-target" },
    );
    const u = afterFail.combatants.find((c) => c.id === target.combatant.id)!;
    expect(u.conditions).toContain("deafened");
    expect(u.conditions).not.toContain("blinded");
    expect(u.activeEffects?.some((e) => e.effectSpecId === "spell:blindness-deafness:deafened" && e.durationKind === "permanent")).toBe(true);

    // RM imbatível impede enfileirar save (magia resistida antes de pedir dado ao alvo)
    const srState = roundTripJson(state);
    srState.combatants.find((c) => c.id === target.combatant.id)!.spellResistance = 50;
    const afterSrBlock = applyAction(
      srState,
      {
        type: "cast",
        actorId: caster.combatant.id,
        targetId: target.combatant.id,
        spellId: "blindness-deafness",
        blindnessDeafnessChoice: "blinded",
        preparedEntryId: prep.entryId,
      },
      { nowMs: 40_000 },
    );
    expect(afterSrBlock.interactiveRolls!.pending).toHaveLength(0);
    expect(afterSrBlock.log.some((e) => e.type === "spell-resistance")).toBe(true);
  });

  test("Charm Person (+5 ameaçado) e Dominate Person (1 rodada) exigem autorização explícita GM em PC, enfileiram save sem RNG e preservam ownerId", () => {
    const caster = makeCaster("mc-caster", "u-caster", "wizard", {
      "wizard:1": ["charm-person"],
      "wizard:5": ["dominate-person"],
    }, { pos: { x: 1, y: 2 } });
    const target = makeHumanTarget("mc-target", "u-target", { wis: 4, pos: { x: 4, y: 2 } });
    // Aliado do conjurador ameaça o alvo em corpo a corpo (+5 em Enfeitiçar sem provocar AoO contra o conjurador!)
    const ally = makeHumanTarget("mc-ally", "u-ally", { name: "Aliado Escolta", pos: { x: 5, y: 2 } });
    ally.combatant.team = "party";
    const state = startCombat({
      seed: 505,
      party: [caster.combatant, ally.combatant],
      monsters: [target.combatant],
      map: { width: 10, height: 8, walls: [] },
      rulesVersion: "checks-v3",
    });
    state.turnIndex = state.initiative.findIndex((i) => i.id === caster.combatant.id);
    enableManualRolls(state, 50_000, 10_000);
    const charmPrep = state.combatants
      .find((c) => c.id === caster.combatant.id)!
      .preparedEntries!.find((e) => e.spellId === "charm-person")!;
    const domPrep = state.combatants
      .find((c) => c.id === caster.combatant.id)!
      .preparedEntries!.find((e) => e.spellId === "dominate-person")!;

    // 1. Sem autorização explícita GM -> fail-closed sem gastar slot nem enfileirar save
    expect(() =>
      applyAction(
        state,
        {
          type: "cast",
          actorId: caster.combatant.id,
          targetId: target.combatant.id,
          spellId: "charm-person",
          preparedEntryId: charmPrep.entryId,
        },
        { nowMs: 50_000 },
      ),
    ).toThrow(/Mestre|PC/i);
    expect(state.interactiveRolls!.pending).toHaveLength(0);

    // 2. Charm Person COM autorização explícita GM: enfileira p2-charm-person-save com +5 ameaçado visível nos modificadores!
    const rngBeforeCharm = state.rngState;
    const afterCharmCast = applyAction(
      state,
      {
        type: "cast",
        actorId: caster.combatant.id,
        targetId: target.combatant.id,
        spellId: "charm-person",
        preparedEntryId: charmPrep.entryId,
      },
      { nowMs: 50_000, allowGmArbitrationOnPc: true },
    );
    expect(afterCharmCast.rngState).toBe(rngBeforeCharm);
    const charmReq = afterCharmCast.interactiveRolls!.pending[0]!;
    expect(charmReq.continuation.kind).toBe("p2-charm-person-save");
    expect(charmReq.modifiers.some((m) => m.value === 5 && m.label.includes("Enfeitiçar"))).toBe(true);
    if (charmReq.continuation.kind === "p2-charm-person-save") {
      expect(charmReq.continuation.threatenedBonus).toBe(true);
      expect(charmReq.continuation.gmAuthorizedPcControl).toBe(true);
    }
    const charmReloaded = roundTripJson(afterCharmCast);
    const cr = charmReloaded.interactiveRolls!.pending[0]!;
    if (cr.continuation.kind === "p2-charm-person-save") {
      cr.continuation.dc = 40;
      cr.dc = 40;
    }
    const afterCharmFail = applyAction(
      charmReloaded,
      { type: "resolve-roll", actorId: target.combatant.id, rollRequestId: cr.id },
      { nowMs: 51_000, rollResolutionSource: "manual", rollResolvedByUserId: "u-target" },
    );
    const charmedPc = afterCharmFail.combatants.find((c) => c.id === target.combatant.id)!;
    expect(charmedPc.ownerId).toBe("u-target");
    expect(charmedPc.activeEffects?.some((e) => e.effectSpecId === "spell:charm-person" && e.mentalInfluence?.requiresGmArbitration)).toBe(true);

    // 3. Dominate Person (1 rodada completa) COM autorização explícita GM:
    // Rodada 1 inicia pendingSpellCast (sem save ainda); Rodada 2 conclui e enfileira p2-dominate-person-save sem RNG!
    const domStart = applyAction(
      state,
      {
        type: "cast",
        actorId: caster.combatant.id,
        targetId: target.combatant.id,
        spellId: "dominate-person",
        preparedEntryId: domPrep.entryId,
      },
      { nowMs: 50_000, allowGmArbitrationOnPc: true },
    );
    expect(domStart.interactiveRolls!.pending).toHaveLength(0);
    expect(domStart.combatants.find((c) => c.id === caster.combatant.id)!.pendingSpellCast?.spellId).toBe("dominate-person");
    expect(domStart.combatants.find((c) => c.id === caster.combatant.id)!.pendingSpellCast?.allowGmArbitrationOnPc).toBe(true);

    // Avança turno do caster, do aliado (se vier antes) e do target até voltar ao início do próximo turno do caster -> completa e enfileira p2-dominate-person-save!
    let cur = domStart;
    for (let step = 0; step < 4; step += 1) {
      const act = currentActor(cur);
      const rngBefore = cur.rngState;
      const next = applyAction(cur, { type: "end-turn", actorId: act.id }, { nowMs: 51_000 + step * 500 });
      if (next.interactiveRolls!.pending.length > 0) {
        expect(next.rngState).toBe(rngBefore);
        cur = next;
        break;
      }
      cur = next;
    }
    const afterTargetEnd = cur;
    expect(afterTargetEnd.combatants.find((c) => c.id === caster.combatant.id)!.pendingSpellCast).toBeUndefined();
    expect(afterTargetEnd.interactiveRolls!.pending).toHaveLength(1);
    const domReq = afterTargetEnd.interactiveRolls!.pending[0]!;
    expect(domReq.continuation.kind).toBe("p2-dominate-person-save");

    const domReloaded = roundTripJson(afterTargetEnd);
    const dr = domReloaded.interactiveRolls!.pending[0]!;
    if (dr.continuation.kind === "p2-dominate-person-save") {
      dr.continuation.dc = 40;
      dr.dc = 40;
    }
    const afterDomFail = applyAction(
      domReloaded,
      { type: "resolve-roll", actorId: target.combatant.id, rollRequestId: dr.id },
      { nowMs: 53_000, rollResolutionSource: "manual", rollResolvedByUserId: "u-target" },
    );
    const domPc = afterDomFail.combatants.find((c) => c.id === target.combatant.id)!;
    expect(domPc.ownerId).toBe("u-target");
    expect(
      domPc.activeEffects?.some(
        (e) =>
          e.effectSpecId === "spell:dominate-person" &&
          e.durationKind === "days" &&
          e.mentalInfluence?.requiresGmArbitration,
      ),
    ).toBe(true);
  });

  test("Privacidade Fog / Invisibilidade Maior: pending save de conjurador oculto redige origem em PvP, Mesa GM e História sem vazar ID/nome", () => {
    const caster = makeCaster("invis-lich", "u-caster", "wizard", { "wizard:5": ["hold-monster"] }, { name: "Lich Oculto" });
    const target = makeHumanTarget("hero-vis", "u-target", { name: "Heroi Visivel", wis: 4 });
    // Conjurador sob Invisibilidade Maior (não quebra ao conjurar hostil!)
    caster.combatant.activeEffects = [
      {
        id: "eff-gi-lich",
        effectSpecId: "spell:invisibility-greater",
        appliedRound: 1,
        durationKind: "rounds",
        durationRounds: 12,
        remainingRounds: 12,
        conditions: [],
        label: "Invisibilidade Maior",
      },
    ];
    // Em Story/Mesa GM, party é o alvo e monsters é o conjurador oculto
    const targetParty = { ...target.combatant, team: "party" as const };
    const casterEnemy = { ...caster.combatant, team: "monsters" as const };
    const state = startCombat({
      seed: 606,
      party: [targetParty],
      monsters: [casterEnemy],
      map: { width: 10, height: 8, walls: [] },
      rulesVersion: "checks-v3",
    });
    state.turnIndex = state.initiative.findIndex((i) => i.id === casterEnemy.id);
    enableManualRolls(state, 60_000, 10_000);
    const prep = state.combatants
      .find((c) => c.id === casterEnemy.id)!
      .preparedEntries!.find((e) => e.spellId === "hold-monster")!;

    const afterCast = applyAction(
      state,
      {
        type: "cast",
        actorId: casterEnemy.id,
        targetId: targetParty.id,
        spellId: "hold-monster",
        preparedEntryId: prep.entryId,
      },
      { nowMs: 60_000 },
    );

    // 1. Projeção PvP (arenaPayload) para o alvo: pending save aparece redigido e ZERO vazamento de "invis-lich"/"Lich Oculto"
    const pvpView = arenaPayload(
      {
        id: "arena-invis-p2",
        title: "PvP Invis Save",
        mode: "pvp",
        stage: 1,
        settledStage: 0,
        seed: 606,
        builds: [target.build, caster.build],
        combat: afterCast,
        log: [],
        version: 1,
        reward: null,
        damageHistory: {},
        trades: [],
        updatedAt: new Date(),
      },
      "u-target",
    );
    expect(pvpView.combat.interactiveRolls?.pending).toHaveLength(1);
    expect(pvpView.combat.interactiveRolls!.pending[0]!.sourceHiddenFromPlayers).toBe(true);
    expect(pvpView.combat.interactiveRolls!.pending[0]!.sourceActorName).toBe("Origem oculta");
    expect(pvpView.combat.interactiveRolls!.pending[0]!.title).toBe("Role seu teste");
    expect(JSON.stringify(pvpView)).not.toContain("invis-lich");
    expect(JSON.stringify(pvpView)).not.toContain("Lich Oculto");

    // 2. Projeção Mesa GM para o alvo (mesmo com Fog OFF!)
    const run: GmEncounterRunData = {
      schemaVersion: 1,
      encounterId: "enc-invis-p2",
      revisionId: "rev-1",
      revisionNumber: 1,
      title: "Mesa Invis Save",
      mapPresetId: "arena-open",
      combat: afterCast,
      unitControl: {},
      hiddenUnits: [],
      creatureSnapshots: {},
      vision: createInitialSessionVisionState({ enabled: false, mode: "off", ambientLight: "bright" }),
    };
    const gmProj = projectEncounterRunForPlayer({
      run,
      settings: DEFAULT_GM_CAMPAIGN_SETTINGS,
      viewerUserId: "u-target",
      viewerHeroIds: [targetParty.id],
      yourHeroId: targetParty.id,
      partyBuilds: [target.build],
      paused: false,
    });
    expect(gmProj.encounter.combat.interactiveRolls?.pending).toHaveLength(1);
    expect(gmProj.encounter.combat.interactiveRolls!.pending[0]!.sourceHiddenFromPlayers).toBe(true);
    expect(JSON.stringify(gmProj.encounter.combat)).not.toContain("invis-lich");
    expect(JSON.stringify(gmProj.encounter.combat)).not.toContain("Lich Oculto");

    // 3. Projeção Story/Co-op para o alvo
    const storyProj = projectCampaignCombatForViewer({
      combat: afterCast,
      vision: null,
      viewerHeroIds: [targetParty.id],
      viewerUserId: "u-target",
      stripSecrets: true,
    });
    expect(storyProj.combat.interactiveRolls?.pending).toHaveLength(1);
    expect(storyProj.combat.interactiveRolls!.pending[0]!.sourceHiddenFromPlayers).toBe(true);
    expect(JSON.stringify(storyProj.combat)).not.toContain("invis-lich");
    expect(JSON.stringify(storyProj.combat)).not.toContain("Lich Oculto");
  });
});
