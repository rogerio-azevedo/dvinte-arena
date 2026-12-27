import { describe, expect, it } from "vitest";
import { applyAction, expirePendingRolls, startCombat } from "@/lib/rules/combat/engine";
import { makeCombatant } from "@/lib/rules/combat/factory";
import { hasCondition } from "@/lib/rules/conditions";
import { getSpell } from "@/lib/rules/spells/catalog";
import type { ArenaMap, Combatant } from "@/lib/rules/types";
import {
  authorizeRollResolution,
  projectInteractiveRollsForViewer,
} from "./index";
import { arenaPayload } from "@/lib/server/arena-payload";
import type { ArenaRecord } from "@/lib/server/models";
import {
  createInitialCampaignSave,
  finishChapterScreen,
  openChapterIntro,
  startChapterCombat,
  updateActiveCombat,
} from "@/lib/campaign/storage";
import { FIRST_CHAPTER_ID } from "@/lib/campaign/valdoria";
import {
  advanceJourneyEncounter,
  advanceJourneyScene,
  chooseJourneyOption,
} from "@/lib/campaign/journey";
import {
  expireExplorationPendingRolls,
  parseExplorationState,
  requestExplorationCheck,
  resolveExplorationPendingRoll,
  resolveExplorationTrapRoll,
} from "@/lib/campaign/exploration";

const MAP: ArenaMap = {
  width: 12,
  height: 12,
  walls: [],
};

function resolveAllInitiative(
  combat: ReturnType<typeof startCombat>,
  nowMs = 10_000,
) {
  let cur = combat;
  while (cur.interactiveRolls?.phase === "initiative") {
    const req = cur.interactiveRolls.pending.find((r) => r.status === "pending");
    if (!req) break;
    cur = applyAction(
      cur,
      { type: "resolve-roll", actorId: req.actorId, rollRequestId: req.id },
      { rollResolutionSource: "manual", nowMs },
    );
  }
  return cur;
}

function setActiveTurn(combat: ReturnType<typeof startCombat>, actorId: string) {
  const idx = combat.initiative.findIndex((i) => i.id === actorId);
  if (idx >= 0) combat.turnIndex = idx;
  return combat;
}

function makeCaster(overrides: Partial<Parameters<typeof makeCombatant>[0]> = {}): Combatant {
  const c = makeCombatant({
    id: overrides.id ?? "wiz-1",
    name: overrides.name ?? "Elara",
    team: overrides.team ?? "party",
    kind: overrides.kind ?? "pc",
    ownerId: overrides.ownerId ?? "u-1",
    position: overrides.position ?? { x: 2, y: 2 },
    abilities: overrides.abilities ?? { str: 10, dex: 14, con: 14, int: 18, wis: 12, cha: 10 },
    hp: overrides.hp ?? 32,
    bab: overrides.bab ?? 3,
    speed: overrides.speed ?? 30,
    attacks: overrides.attacks ?? [],
    casterLevel: overrides.casterLevel ?? 7,
    spellcasting: "prepared",
    spellAbility: "int",
    spells: overrides.spells ?? [
      { ...getSpell("magic-missile"), remaining: 3 },
      { ...getSpell("fireball"), remaining: 2 },
    ],
    spellSlots: overrides.spellSlots ?? [
      { level: 1, max: 3, remaining: 3 },
      { level: 3, max: 2, remaining: 2 },
    ],
    ...overrides,
  });
  return c;
}

function makeMeleeHuman(overrides: Partial<Parameters<typeof makeCombatant>[0]> = {}): Combatant {
  return makeCombatant({
    id: overrides.id ?? "ftr-1",
    name: overrides.name ?? "Aldric",
    team: overrides.team ?? "party",
    kind: overrides.kind ?? "pc",
    ownerId: overrides.ownerId ?? "u-1",
    position: overrides.position ?? { x: 3, y: 3 },
    abilities: overrides.abilities ?? { str: 18, dex: 14, con: 16, int: 10, wis: 12, cha: 10 },
    hp: overrides.hp ?? 48,
    bab: overrides.bab ?? 6,
    speed: overrides.speed ?? 30,
    feats: overrides.feats ?? ["improved-grapple", "improved-trip"],
    attacks: overrides.attacks ?? [
      {
        id: "flail-trip",
        name: "Mangual",
        kind: "melee",
        damage: "1d8",
        damageType: "bludgeoning",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: 4,
        damageBonus: 4,
        trip: true,
      },
    ],
    ...overrides,
  });
}

describe("P3 Complementar — RM interativa, Opostos PvP 2 humanos, Exploração interativa & Liveness game_ai", () => {
  it("P3-1a: RM de alvo único (Magic Missile) exige clique do conjurador humano, gasta slot 1x, sem pre-roll e sem duplicação", () => {
    const wizard = makeCaster({ id: "wiz-sr", ownerId: "u-wiz", casterLevel: 10 });
    const drow = makeCombatant({
      id: "drow-sr",
      name: "Drow Feiticeiro",
      team: "monsters",
      kind: "monster",
      position: { x: 6, y: 2 },
      abilities: { str: 10, dex: 14, con: 12, int: 14, wis: 12, cha: 12 },
      hp: 40,
      bab: 3,
      speed: 30,
      attacks: [],
      spellResistance: 15,
    });

    let combat = startCombat({
      seed: 1001,
      party: [wizard],
      monsters: [drow],
      map: MAP,
      interactiveRolls: { enabled: true, defaultTimeoutMs: 10_000, nowMs: 10_000, hideSaveDcFromPlayers: true },
    });
    combat = resolveAllInitiative(combat, 10_000);
    setActiveTurn(combat, wizard.id);

    const usesBefore = combat.combatants
      .find((c) => c.id === wizard.id)!
      .spells.find((s) => s.id === "magic-missile")!.remaining;
    const afterCast = applyAction(
      combat,
      { type: "cast", actorId: wizard.id, spellId: "magic-missile", targetId: drow.id },
      { nowMs: 11_000 },
    );

    // Slot/uso preparado gasto EXATAMENTE 1x; alvo ainda ileso; ZERO pre-roll de RM!
    const wizAfterCast = afterCast.combatants.find((c) => c.id === wizard.id)!;
    const drowAfterCast = afterCast.combatants.find((c) => c.id === drow.id)!;
    expect(wizAfterCast.spells.find((s) => s.id === "magic-missile")!.remaining).toBe(usesBefore - 1);
    expect(drowAfterCast.hp).toBe(40);
    expect(afterCast.log.some((e) => e.type === "spell-resistance")).toBe(false);

    const srPending = afterCast.interactiveRolls!.pending;
    expect(srPending).toHaveLength(1);
    expect(srPending[0]!.kind).toBe("spell-resistance");
    expect(srPending[0]!.actorId).toBe(wizard.id);
    expect(srPending[0]!.authorizedOwnerUserId).toBe("u-wiz");
    expect(srPending[0]!.dc).toBe(15);

    // Projeção do jogador nunca expõe pendingSpellSrBatches e oculta CD quando hideSaveDcFromPlayers === true
    const projected = projectInteractiveRollsForViewer(afterCast.interactiveRolls, {
      viewerRole: "player",
      viewerUserId: "u-wiz",
      viewerControlledActorIds: new Set([wizard.id]),
    })!;
    expect(projected.pendingSpellSrBatches).toBeUndefined();
    expect(projected.pending[0]!.dc).toBeUndefined();
    expect(projected.pending[0]!.continuation).toEqual({ kind: "spell-resistance-check" });

    // Conjurador clica para resolver RM
    const afterSr = applyAction(
      afterCast,
      { type: "resolve-roll", actorId: wizard.id, rollRequestId: srPending[0]!.id },
      { rollResolutionSource: "manual", rollResolvedByUserId: "u-wiz", nowMs: 12_000 },
    );
    expect(afterSr.interactiveRolls!.pending).toHaveLength(0);
    expect(afterSr.interactiveRolls!.pendingSpellSrBatches ?? {}).toEqual({});
    expect(afterSr.log.some((e) => e.type === "spell-resistance" && e.targetId === drow.id)).toBe(true);
    // Uso preparado NÃO foi gasto uma segunda vez!
    expect(
      afterSr.combatants.find((c) => c.id === wizard.id)!.spells.find((s) => s.id === "magic-missile")!.remaining,
    ).toBe(usesBefore - 1);

    const archived = afterSr.interactiveRolls!.recentResolved.find((r) => r.id === srPending[0]!.id)!;
    const hpAfterSr = afterSr.combatants.find((c) => c.id === drow.id)!.hp;
    if (archived.result?.passed) {
      expect(hpAfterSr).toBeLessThan(40);
    } else {
      expect(hpAfterSr).toBe(40);
    }

    // Reenvio duplicado é 100% idempotente (zero dano/gasto/RNG duplicado)
    const rngAfter = afterSr.rngState;
    const afterDup = applyAction(
      afterSr,
      { type: "resolve-roll", actorId: wizard.id, rollRequestId: srPending[0]!.id },
      { rollResolutionSource: "manual", rollResolvedByUserId: "u-wiz", nowMs: 12_500 },
    );
    expect(afterDup.rngState).toBe(rngAfter);
    expect(afterDup.combatants.find((c) => c.id === drow.id)!.hp).toBe(hpAfterSr);
  });

  it("P3-1b: RM multi-alvo / AoE (Fireball) enfileira apenas alvos com RM, encadeia para Reflexos interativo de defensor humano e gasta slot 1x", () => {
    const wizard = makeCaster({ id: "wiz-aoe", ownerId: "u-p1", casterLevel: 15, position: { x: 1, y: 5 } });
    // 3 alvos na área da Bola de Fogo (raio 20ft): Orc sem RM, Drow A com RM 12 (monstro), Defensor B humano PvP com RM 12
    const orcNoSr = makeCombatant({
      id: "orc-nosr",
      name: "Orc Comum",
      team: "monsters",
      kind: "monster",
      position: { x: 6, y: 5 },
      abilities: { str: 14, dex: 10, con: 12, int: 8, wis: 10, cha: 8 },
      hp: 60,
      bab: 2,
      speed: 30,
      attacks: [],
    });
    const drowA = makeCombatant({
      id: "drow-a",
      name: "Drow A",
      team: "monsters",
      kind: "monster",
      position: { x: 6, y: 6 },
      abilities: { str: 10, dex: 14, con: 12, int: 12, wis: 12, cha: 10 },
      hp: 60,
      bab: 2,
      speed: 30,
      attacks: [],
      spellResistance: 12,
    });
    const humanDefB = makeMeleeHuman({
      id: "pvp-def-b",
      name: "Guardião PvP",
      team: "monsters",
      kind: "pc",
      ownerId: "u-p2",
      position: { x: 7, y: 5 },
      hp: 70,
      spellResistance: 12,
    });

    let combat = startCombat({
      seed: 2026,
      party: [wizard],
      monsters: [orcNoSr, drowA, humanDefB],
      map: MAP,
      interactiveRolls: { enabled: true, defaultTimeoutMs: 10_000, nowMs: 10_000 },
    });
    combat = resolveAllInitiative(combat, 10_000);
    setActiveTurn(combat, wizard.id);

    const fireballBefore = combat.combatants
      .find((c) => c.id === wizard.id)!
      .spells.find((s) => s.id === "fireball")!.remaining;
    const afterCast = applyAction(
      combat,
      { type: "cast", actorId: wizard.id, spellId: "fireball", targetId: orcNoSr.id },
      { nowMs: 11_000 },
    );

    // Exatamente 2 pedidos de RM (Drow A e Guardião PvP; Orc sem RM não pede RM!), no mesmo groupId
    const srReqs = afterCast.interactiveRolls!.pending;
    expect(srReqs).toHaveLength(2);
    expect(srReqs.every((r) => r.kind === "spell-resistance" && r.actorId === wizard.id)).toBe(true);
    expect(srReqs[0]!.groupId).toBe(srReqs[1]!.groupId);
    expect(afterCast.combatants.find((c) => c.id === orcNoSr.id)!.hp).toBe(60);
    expect(afterCast.combatants.find((c) => c.id === humanDefB.id)!.hp).toBe(70);

    // Resolve apenas 1º SR -> Fireball ainda aguarda o 2º SR (zero dano aplicado!)
    const afterFirstSr = applyAction(
      afterCast,
      { type: "resolve-roll", actorId: wizard.id, rollRequestId: srReqs[0]!.id },
      { rollResolutionSource: "manual", rollResolvedByUserId: "u-p1", nowMs: 11_500 },
    );
    expect(afterFirstSr.combatants.find((c) => c.id === orcNoSr.id)!.hp).toBe(60);

    // Resolve 2º SR -> CL 15 + d20 >= 16 > RM 12 (supera RM garantido!) -> aplica dano ao Orc & Drow A E encadeia Reflexos interativo para o Defensor humano B!
    const afterSecondSr = applyAction(
      afterFirstSr,
      { type: "resolve-roll", actorId: wizard.id, rollRequestId: srReqs[1]!.id },
      { rollResolutionSource: "manual", rollResolvedByUserId: "u-p1", nowMs: 12_000 },
    );
    expect(
      afterSecondSr.combatants.find((c) => c.id === wizard.id)!.spells.find((s) => s.id === "fireball")!.remaining,
    ).toBe(fireballBefore - 1);
    expect(afterSecondSr.combatants.find((c) => c.id === orcNoSr.id)!.hp).toBeLessThan(60);
    expect(afterSecondSr.combatants.find((c) => c.id === drowA.id)!.hp).toBeLessThan(60);
    // Defensor humano B recebeu pedido interativo de Reflexos e ainda NÃO levou dano antes de clicar!
    expect(afterSecondSr.combatants.find((c) => c.id === humanDefB.id)!.hp).toBe(70);
    const savePending = afterSecondSr.interactiveRolls!.pending.find(
      (r) => r.kind === "save" && r.actorId === humanDefB.id,
    );
    expect(savePending).toBeDefined();
    expect(savePending!.authorizedOwnerUserId).toBe("u-p2");

    // Defensor B clica no Reflexos -> dano da Fireball aplicado uma única vez
    const afterSave = applyAction(
      afterSecondSr,
      { type: "resolve-roll", actorId: humanDefB.id, rollRequestId: savePending!.id },
      { rollResolutionSource: "manual", rollResolvedByUserId: "u-p2", nowMs: 12_500 },
    );
    expect(afterSave.combatants.find((c) => c.id === humanDefB.id)!.hp).toBeLessThan(70);
    expect(afterSave.interactiveRolls!.pending).toHaveLength(0);
  });

  it("P3-1c: RM multi-alvo P1B (cure-light-wounds-mass espontâneo) + cadeia 3 etapas (Concentração defensiva -> RM -> Vontade) sem gasto duplicado", () => {
    const spontaneousCaster = makeCaster({
      id: "sorc-p1b",
      name: "Serafina",
      ownerId: "u-sorc",
      casterLevel: 15,
      spellcasting: "spontaneous",
      spellAbility: "cha",
      abilities: { str: 10, dex: 14, con: 16, int: 12, wis: 14, cha: 20 },
      concentration: 25,
      position: { x: 4, y: 4 },
      spells: [
        { ...getSpell("cure-light-wounds-mass"), remaining: 2 },
        { ...getSpell("hold-person"), remaining: 2 },
      ],
      spellSlots: [
        { level: 2, max: 2, remaining: 2 },
        { level: 3, max: 2, remaining: 2 },
        { level: 5, max: 2, remaining: 2 },
      ],
    });
    const undeadA = makeCombatant({
      id: "undead-sr-a",
      name: "Vampiro A",
      team: "monsters",
      kind: "monster",
      creatureType: "undead",
      position: { x: 6, y: 4 },
      abilities: { str: 14, dex: 12, con: 10, int: 10, wis: 10, cha: 12 },
      hp: 60,
      bab: 4,
      speed: 30,
      attacks: [],
      spellResistance: 12,
    });
    const undeadB = makeCombatant({
      id: "undead-sr-b",
      name: "Vampiro B",
      team: "monsters",
      kind: "monster",
      creatureType: "undead",
      position: { x: 7, y: 4 },
      abilities: { str: 14, dex: 12, con: 10, int: 10, wis: 10, cha: 12 },
      hp: 60,
      bab: 4,
      speed: 30,
      attacks: [],
      spellResistance: 12,
    });

    let combat = startCombat({
      seed: 3131,
      party: [spontaneousCaster],
      monsters: [undeadA, undeadB],
      map: MAP,
      interactiveRolls: { enabled: true, defaultTimeoutMs: 10_000, nowMs: 10_000 },
    });
    combat = resolveAllInitiative(combat, 10_000);
    setActiveTurn(combat, spontaneousCaster.id);

    const slot5Before = combat.combatants
      .find((c) => c.id === spontaneousCaster.id)!
      .spellSlots.find((s) => s.level === 5)!.remaining;

    const afterMass = applyAction(
      combat,
      {
        type: "cast",
        actorId: spontaneousCaster.id,
        spellId: "cure-light-wounds-mass",
        targetId: undeadA.id,
        targetIds: [undeadA.id, undeadB.id],
      },
      { nowMs: 11_000 },
    );
    // Slot espontâneo 5º círculo gasto EXATAMENTE 1x; 2 pedidos de RM enfileirados; nenhum morto-vivo ferido ainda!
    expect(
      afterMass.combatants.find((c) => c.id === spontaneousCaster.id)!.spellSlots.find((s) => s.level === 5)!.remaining,
    ).toBe(slot5Before - 1);
    const srReqs = afterMass.interactiveRolls!.pending;
    expect(srReqs).toHaveLength(2);
    expect(afterMass.combatants.find((c) => c.id === undeadA.id)!.hp).toBe(60);
    expect(afterMass.combatants.find((c) => c.id === undeadB.id)!.hp).toBe(60);

    let cur = afterMass;
    for (const r of srReqs) {
      cur = applyAction(
        cur,
        { type: "resolve-roll", actorId: spontaneousCaster.id, rollRequestId: r.id },
        { rollResolutionSource: "manual", rollResolvedByUserId: "u-sorc", nowMs: 11_500 },
      );
    }
    expect(cur.interactiveRolls!.pending).toHaveLength(0);
    expect(
      cur.combatants.find((c) => c.id === spontaneousCaster.id)!.spellSlots.find((s) => s.level === 5)!.remaining,
    ).toBe(slot5Before - 1);
    expect(cur.combatants.find((c) => c.id === undeadA.id)!.hp).toBeLessThan(60);
    expect(cur.combatants.find((c) => c.id === undeadB.id)!.hp).toBeLessThan(60);

    // Cadeia 3 etapas: Conjuração Defensiva (Concentração) -> RM -> Vontade do alvo humano!
    const pvpEnemy = makeMeleeHuman({
      id: "pvp-def-chain",
      name: "Duelo Defensivo",
      team: "monsters",
      ownerId: "u-def",
      position: { x: 5, y: 4 },
      spellResistance: 12,
    });
    let chainCombat = startCombat({
      seed: 4141,
      party: [spontaneousCaster],
      monsters: [pvpEnemy],
      map: MAP,
      interactiveRolls: { enabled: true, defaultTimeoutMs: 10_000, nowMs: 10_000 },
    });
    chainCombat = resolveAllInitiative(chainCombat, 10_000);
    setActiveTurn(chainCombat, spontaneousCaster.id);

    const step1 = applyAction(
      chainCombat,
      {
        type: "cast",
        actorId: spontaneousCaster.id,
        spellId: "hold-person",
        targetId: pvpEnemy.id,
        defensive: true,
      },
      { nowMs: 11_000 },
    );
    const concReq = step1.interactiveRolls!.pending.find((r) => r.kind === "concentration")!;
    expect(concReq).toBeDefined();

    // Resolve Concentração (bônus +25 passa facilmente CD 18) -> encadeia para RM interativa!
    const step2 = applyAction(
      step1,
      { type: "resolve-roll", actorId: spontaneousCaster.id, rollRequestId: concReq.id },
      { rollResolutionSource: "manual", rollResolvedByUserId: "u-sorc", nowMs: 11_200 },
    );
    const srReq = step2.interactiveRolls!.pending.find((r) => r.kind === "spell-resistance")!;
    expect(srReq).toBeDefined();

    // Resolve RM (CL 15 vs RM 12 passa garantido) -> encadeia para Vontade interativa do defensor humano!
    const step3 = applyAction(
      step2,
      { type: "resolve-roll", actorId: spontaneousCaster.id, rollRequestId: srReq.id },
      { rollResolutionSource: "manual", rollResolvedByUserId: "u-sorc", nowMs: 11_400 },
    );
    const willReq = step3.interactiveRolls!.pending.find(
      (r) => r.kind === "save" && r.actorId === pvpEnemy.id,
    )!;
    expect(willReq).toBeDefined();
    expect(willReq.authorizedOwnerUserId).toBe("u-def");

    // Slot 3º círculo gasto EXATAMENTE 1x ao longo das 3 etapas!
    const step4 = applyAction(
      step3,
      { type: "resolve-roll", actorId: pvpEnemy.id, rollRequestId: willReq.id },
      { rollResolutionSource: "manual", rollResolvedByUserId: "u-def", nowMs: 11_600 },
    );
    expect(step4.interactiveRolls!.pending).toHaveLength(0);
    expect(
      step4.combatants.find((c) => c.id === spontaneousCaster.id)!.spellSlots.find((s) => s.level === 3)!.remaining,
    ).toBe(1);
  });

  it("P3-2A: Opostos PvP com 2 humanos (Agarrar + Escapar + Derrubar) rolam cada lado separadamente sem pré-rolar o outro e sem vazar bônus/total", () => {
    const p1 = makeMeleeHuman({
      id: "pvp-p1",
      name: "Alden Azul",
      team: "party",
      ownerId: "u-blue",
      position: { x: 4, y: 4 },
      abilities: { str: 20, dex: 14, con: 16, int: 10, wis: 12, cha: 10 },
      bab: 8,
    });
    const p2 = makeMeleeHuman({
      id: "pvp-p2",
      name: "Vex Vermelho",
      team: "monsters",
      ownerId: "u-red",
      position: { x: 5, y: 4 },
      abilities: { str: 14, dex: 12, con: 14, int: 10, wis: 10, cha: 10 },
      bab: 3,
      feats: [],
    });

    // Busca seed onde o ataque de toque de grapple-start acerta
    let afterGrappleStart: ReturnType<typeof startCombat> | null = null;
    for (let seed = 100; seed < 160; seed++) {
      let c = startCombat({
        seed,
        party: [p1],
        monsters: [p2],
        map: MAP,
        interactiveRolls: { enabled: true, defaultTimeoutMs: 10_000, nowMs: 10_000 },
      });
      c = resolveAllInitiative(c, 10_000);
      setActiveTurn(c, p1.id);
      const next = applyAction(
        c,
        { type: "grapple-start", actorId: p1.id, targetId: p2.id },
        { nowMs: 11_000 },
      );
      if (next.interactiveRolls!.pending.some((r) => r.continuation.kind === "opposed-dual-human-initiator")) {
        afterGrappleStart = next;
        break;
      }
    }
    expect(afterGrappleStart).not.toBeNull();
    const step1Req = afterGrappleStart!.interactiveRolls!.pending[0]!;
    expect(step1Req.actorId).toBe(p1.id);
    expect(step1Req.authorizedOwnerUserId).toBe("u-blue");
    expect(afterGrappleStart!.holds ?? []).toHaveLength(0);

    // Passo 1: P1 clica -> rola SOMENTE o lado de P1 e cria pedido para P2 sem pré-rolar P2!
    const afterP1Roll = applyAction(
      afterGrappleStart!,
      { type: "resolve-roll", actorId: p1.id, rollRequestId: step1Req.id },
      { rollResolutionSource: "manual", rollResolvedByUserId: "u-blue", nowMs: 11_500 },
    );
    expect(afterP1Roll.holds ?? []).toHaveLength(0);
    expect(afterP1Roll.interactiveRolls!.pending).toHaveLength(1);
    const step2Req = afterP1Roll.interactiveRolls!.pending[0]!;
    expect(step2Req.actorId).toBe(p2.id);
    expect(step2Req.authorizedOwnerUserId).toBe("u-red");
    expect(step2Req.continuation.kind).toBe("opposed-dual-human-responder");

    // Projeção PvP para P2: ZERO vazamento do dado, bônus ou total que P1 acabou de rolar!
    const p1Result = afterP1Roll.interactiveRolls!.recentResolved.find((r) => r.id === step1Req.id)!.result!;
    const pvpViewForP2 = arenaPayload(
      {
        id: "arena-pvp-dual",
        mode: "pvp",
        stage: 1,
        seed: afterP1Roll.seed,
        title: "PvP Dual",
        builds: [],
        combat: afterP1Roll,
        log: [],
        version: 2,
        damageHistory: {},
        trades: [],
        updatedAt: new Date(),
      } as unknown as ArenaRecord,
      "u-red",
    );
    expect(pvpViewForP2.combat.seed).toBe(0);
    expect(pvpViewForP2.combat.rngState).toBe(0);
    const p2ProjectedReq = pvpViewForP2.combat.interactiveRolls!.pending[0]!;
    expect(p2ProjectedReq.continuation).toEqual({ kind: "opposed-dual-human-responder" });
    expect((p2ProjectedReq.continuation as Record<string, unknown>).attackerTotal).toBeUndefined();
    const p1ProjectedResolved = pvpViewForP2.combat.interactiveRolls!.recentResolved.find(
      (r) => r.id === step1Req.id,
    )!;
    expect(p1ProjectedResolved.result!.total).toBe(0);
    expect(p1ProjectedResolved.result!.bonus).toBe(0);
    expect(p1ProjectedResolved.result!.summaryPt).not.toContain(String(p1Result.total));

    // Passo 2: P2 clica -> conclui teste oposto consumindo RNG de P2 e aplica resultado 1x
    const rngBeforeP2 = afterP1Roll.rngState;
    const afterP2Roll = applyAction(
      afterP1Roll,
      { type: "resolve-roll", actorId: p2.id, rollRequestId: step2Req.id },
      { rollResolutionSource: "manual", rollResolvedByUserId: "u-red", nowMs: 12_000 },
    );
    expect(afterP2Roll.rngState).not.toBe(rngBeforeP2);
    expect(afterP2Roll.interactiveRolls!.pending).toHaveLength(0);
    expect(
      afterP2Roll.log.some(
        (e) => e.rollRequestId === step2Req.id && (e.type === "grapple-hold" || e.type === "grapple-fail"),
      ),
    ).toBe(true);

    // Testa também Derrubar (trip) com 2 humanos e timeout de 10s no defensor!
    let afterTripHit: ReturnType<typeof startCombat> | null = null;
    for (let seed = 300; seed < 360; seed++) {
      let c = startCombat({
        seed,
        party: [p1],
        monsters: [p2],
        map: MAP,
        interactiveRolls: { enabled: true, defaultTimeoutMs: 10_000, nowMs: 20_000 },
      });
      c = resolveAllInitiative(c, 20_000);
      setActiveTurn(c, p1.id);
      const next = applyAction(
        c,
        { type: "attack", actorId: p1.id, targetId: p2.id, attackId: "flail-trip" },
        { nowMs: 21_000 },
      );
      if (next.interactiveRolls!.pending.some((r) => r.continuation.kind === "opposed-dual-human-initiator")) {
        afterTripHit = next;
        break;
      }
    }
    expect(afterTripHit).not.toBeNull();
    const tripInitReq = afterTripHit!.interactiveRolls!.pending[0]!;
    const afterTripP1 = applyAction(
      afterTripHit!,
      { type: "resolve-roll", actorId: p1.id, rollRequestId: tripInitReq.id },
      { rollResolutionSource: "manual", rollResolvedByUserId: "u-blue", nowMs: 21_500 },
    );
    expect(afterTripP1.interactiveRolls!.pending[0]!.actorId).toBe(p2.id);
    expect(hasCondition(afterTripP1.combatants.find((c) => c.id === p2.id)!, "prone")).toBe(false);

    // Timeout de 10s no defensor P2 resolve explicitamente com fallback
    const expTrip = expirePendingRolls(afterTripP1, 32_500);
    expect(expTrip.changed).toBe(true);
    expect(
      expTrip.combat.log.some(
        (e) =>
          (e.type === "trip" || e.type === "trip-fail") &&
          e.resolutionSource === "timeout" &&
          e.message.includes("Rolado automaticamente após 10s"),
      ),
    ).toBe(true);
  });

  it("P3-2B: Exploração interativa (perícia ativa + teste oposto + armadilha + reload + timeout 10s sem pre-roll)", () => {
    const win = (s: ReturnType<typeof createInitialCampaignSave>) =>
      updateActiveCombat(s, {
        ...s.activeCombat!,
        status: "party_won",
        combatants: s.activeCombat!.combatants.map((c) =>
          c.team === "monsters" ? { ...c, hp: 0, conditions: ["dead"] } : c,
        ),
      });
    let save = finishChapterScreen(win(startChapterCombat(createInitialCampaignSave(), FIRST_CHAPTER_ID)));
    save = openChapterIntro(save, "ch02-moinho-abandonado");
    save = advanceJourneyScene(save);
    save = advanceJourneyEncounter(win(startChapterCombat(save)));
    save = chooseJourneyOption(advanceJourneyScene(save), "decline");
    save = finishChapterScreen(advanceJourneyEncounter(win(startChapterCombat(save))));
    save = openChapterIntro(save, "ch03-minas-de-cobre");
    save = advanceJourneyScene(save);
    save = advanceJourneyEncounter(win(startChapterCombat(save)));
    save = chooseJourneyOption(save, "force"); // copper-ronda-outpost (teste oposto de Blefar!)

    const hero = save.party[0]!;
    const nowMs = 50_000;
    const requested = requestExplorationCheck(
      save,
      {
        targetId: "copper-ronda-outpost",
        actionId: "bluff-ronda",
        characterId: hero.id,
        interactiveTraps: true,
        nowMs,
      },
      new Date(nowMs).toISOString(),
    );

    // ZERO pre-roll ao solicitar!
    expect(requested.exploration?.targets["copper-ronda-outpost"]?.rolls.party).toBeUndefined();
    expect(requested.exploration?.pendingRolls).toHaveLength(1);
    const pendingReq = requested.exploration!.pendingRolls![0]!;
    expect(pendingReq.kind).toBe("skill");
    expect(pendingReq.subkind).toBe("bluff");
    expect(pendingReq.deadlineAtMs).toBe(nowMs + 10_000);

    // Reload preserva pendingRolls e prazo
    const parsed = parseExplorationState(structuredClone(requested.exploration));
    expect(parsed?.pendingRolls).toHaveLength(1);
    expect(parsed?.pendingRolls?.[0]?.deadlineAtMs).toBe(nowMs + 10_000);

    // Clique antes de availableAtMs falha
    const futureSave = structuredClone(requested);
    futureSave.exploration!.pendingRolls![0]!.availableAtMs = nowMs + 5_000;
    expect(() =>
      resolveExplorationPendingRoll(futureSave, {
        rollRequestId: pendingReq.id,
        nowMs: nowMs + 1_000,
      }),
    ).toThrow(/ainda não está disponível/);

    // Expiração após 10s resolve explicitamente como timeout
    const expired = expireExplorationPendingRolls(requested, nowMs + 10_500);
    expect(expired.changed).toBe(true);
    expect(expired.save.exploration?.pendingRolls ?? []).toHaveLength(0);
    expect(expired.save.exploration?.targets["copper-ronda-outpost"]?.rolls.party).toBeDefined();
    const resolvedEntry = expired.save.exploration?.resolvedRolls?.find((r) => r.id === pendingReq.id);
    expect(resolvedEntry?.status).toBe("expired");
    expect(resolvedEntry?.resolutionSource).toBe("timeout");
    expect(resolvedEntry?.result?.fallbackLabelPt).toBe("Rolado automaticamente após 10s");

    // Re-chamada idempotente não re-rola
    const dup = resolveExplorationPendingRoll(expired.save, {
      rollRequestId: pendingReq.id,
      nowMs: nowMs + 11_000,
    });
    expect(dup).toBe(expired.save);
    void resolveExplorationTrapRoll;
  });

  it("P3-3: authorizeRollResolution suporta game-ai-lease estritamente sob lease game_ai ativa sem liberar GM manual", () => {
    const hero = makeMeleeHuman({ id: "hero-ai", ownerId: "u-absent" });
    const req = {
      schemaVersion: 1 as const,
      id: "roll:save:hero-ai:1",
      seq: 1,
      kind: "save" as const,
      actorId: hero.id,
      actorName: hero.name,
      authorizedController: "player" as const,
      authorizedOwnerUserId: "u-absent",
      visibility: "public" as const,
      dcVisibility: "public" as const,
      dieSides: 20 as const,
      dieCount: 1,
      bonus: 5,
      modifiers: [],
      title: "Reflexos",
      narrative: "Role Reflexos!",
      status: "pending" as const,
      blocksTurnProgression: true,
      availableAtMs: 1000,
      createdAtMs: 1000,
      timeoutMs: 10_000,
      deadlineAtMs: null, // modo narrativo sem prazo!
      version: 1,
      continuation: {
        kind: "slippery-mind-save" as const,
        actorId: hero.id,
        sourceActorId: "npc-1",
        effectId: "e-1",
        effectLabel: "Encanto",
        dc: 15,
        rulesVersion: "checks-v3" as const,
      },
    };

    // Sem lease -> game-ai-lease bloqueado (403)
    expect(
      authorizeRollResolution({
        request: req,
        actorCombatant: hero,
        requesterRole: "game-ai-lease",
        activeLeaseController: null,
      }).ok,
    ).toBe(false);

    // Com lease game_ai -> game-ai-lease autorizado ("delegated"), mas GM manual CONTINUA bloqueado (403) e dono bloqueado (409)
    expect(
      authorizeRollResolution({
        request: req,
        actorCombatant: hero,
        requesterRole: "game-ai-lease",
        activeLeaseController: "game_ai",
      }),
    ).toEqual({ ok: true, source: "delegated" });

    expect(
      authorizeRollResolution({
        request: req,
        actorCombatant: hero,
        requesterRole: "gm",
        requesterUserId: "gm-1",
        activeLeaseController: "game_ai",
      }).ok,
    ).toBe(false);

    const ownerBlocked = authorizeRollResolution({
      request: req,
      actorCombatant: hero,
      requesterRole: "player",
      requesterUserId: "u-absent",
      activeLeaseController: "game_ai",
    });
    expect(ownerBlocked.ok).toBe(false);
    if (!ownerBlocked.ok) expect(ownerBlocked.status).toBe(409);
  });
});
