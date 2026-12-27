import { describe, expect, it } from "vitest";
import {
  applyAction,
  collectAreaDamageSpellVictims,
  expirePendingRolls,
  reconcileCombatPendingRolls,
  startCombat,
} from "@/lib/rules/combat/engine";
import { makeCombatant } from "@/lib/rules/combat/factory";
import { addCondition, hasCondition } from "@/lib/rules/conditions";
import { getSpell } from "@/lib/rules/spells/catalog";
import type { ArenaMap, Combatant } from "@/lib/rules/types";
import {
  authorizeRollResolution,
  enqueuePendingRoll,
  projectInteractiveRollsForViewer,
  reconcilePendingRollsOnState,
} from "./index";
import { arenaPayload } from "@/lib/server/arena-payload";
import type { ArenaRecord } from "@/lib/server/models";
import {
  buildCombatRollEventPayload,
  projectCombatForPlayer,
  projectEventsForViewer,
} from "@/lib/game/gm-campaign/projection";
import {
  DEFAULT_GM_CAMPAIGN_SETTINGS,
  type GmEventEntry,
} from "@/lib/game/gm-campaign/types";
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
  applyExplorationOutcome,
  expireExplorationPendingRolls,
  getEligibleActions,
  hasPendingExplorationTrapRolls,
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

  it("Regressão 1 (PvP RM 37): arenaPayload redige spellResistance, builds, efeitos e logs novos/legados sem vazar 37 no JSON completo, preservando dado/bônus/total/resultado do conjurador", () => {
    const caster = makeCaster({
      id: "qa-caster-cl10",
      name: "QaCaster",
      ownerId: "u-caster",
      casterLevel: 10,
      position: { x: 2, y: 2 },
    });
    const enemy = makeMeleeHuman({
      id: "qa-enemy",
      name: "QaEnemy",
      team: "monsters",
      ownerId: "u-enemy",
      position: { x: 6, y: 2 },
      hp: 80,
      spellResistance: 37,
    });
    enemy.activeEffects = [
      {
        id: "eff-sr-high",
        effectSpecId: "spell:spell-resistance",
        appliedRound: 1,
        conditions: [],
        label: "Resistência à Magia (37)",
        spellResistanceValue: 37,
        dispellable: true,
      },
    ];

    let combat = startCombat({
      seed: 7071,
      party: [caster],
      monsters: [enemy],
      map: MAP,
      interactiveRolls: { enabled: true, defaultTimeoutMs: 10_000, nowMs: 10_000 },
    });
    combat = resolveAllInitiative(combat, 10_000);
    setActiveTurn(combat, caster.id);

    const afterCast = applyAction(
      combat,
      { type: "cast", actorId: caster.id, spellId: "magic-missile", targetId: enemy.id },
      { nowMs: 11_000 },
    );
    const srReq = afterCast.interactiveRolls!.pending.find((r) => r.kind === "spell-resistance")!;
    expect(srReq).toBeDefined();
    expect(srReq.dc).toBe(37);

    const afterSr = applyAction(
      afterCast,
      { type: "resolve-roll", actorId: caster.id, rollRequestId: srReq.id },
      { rollResolutionSource: "manual", rollResolvedByUserId: "u-caster", nowMs: 11_500 },
    );

    // Adiciona também um log legado de RM (sem rollRequestId) para provar redação de dados antigos!
    afterSr.log.push({
      type: "spell-resistance",
      actorId: caster.id,
      targetId: enemy.id,
      dice: [{ sides: 20, value: 3 }],
      bonus: 10,
      dc: 37,
      total: 13,
      check: {
        kind: "special",
        subkind: "spell-resistance",
        actorId: caster.id,
        targetId: enemy.id,
        sourceLabel: "Resistência à Magia",
        dice: [{ sides: 20, value: 3 }],
        bonus: 10,
        modifiers: [{ label: "nível de conjurador", value: 10 }],
        total: 13,
        dc: 37,
        status: "fail",
        appliedSummary: "Magia resistida",
        rulesVersion: "checks-v3",
      },
      message: "QaEnemy resiste à magia (13 contra Resistência 37).",
    });

    const record = {
      id: "arena-pvp-sr-test",
      mode: "pvp",
      stage: 1,
      seed: 7071,
      title: "PvP RM Oculta",
      builds: [
        { id: enemy.id, name: "QaEnemy", spellResistance: 37 } as unknown as ArenaRecord["builds"][number],
      ],
      combat: afterSr,
      log: [],
      version: 5,
      damageHistory: {},
      trades: [],
      updatedAt: new Date(),
    } as unknown as ArenaRecord;

    const payload = arenaPayload(record, "u-caster");
    const foeProjected = payload.combat.combatants.find((c) => c.id === enemy.id)!;
    expect(foeProjected.spellResistance).toBe(0);
    expect(foeProjected.activeEffects).toEqual([]);

    const srLogs = payload.combat.log.filter((l) => l.type === "spell-resistance");
    expect(srLogs).toHaveLength(2);
    for (const logEntry of srLogs) {
      expect(logEntry.dc).toBeUndefined();
      expect(logEntry.check).toBeUndefined();
      // Preserva próprio dado, bônus, total e resultado do conjurador
      expect(logEntry.dice?.[0]?.value).toBeGreaterThanOrEqual(1);
      expect(logEntry.bonus).toBe(10);
      expect(logEntry.total).toBeGreaterThanOrEqual(11);
      expect(logEntry.message).not.toMatch(/37|Resistência\s*37|CD\s*37/i);
      expect(logEntry.message).toMatch(/resiste à magia|vence a Resistência à Magia/i);
    }

    // Auditoria completa do JSON serializado enviado ao cliente do conjurador: ZERO ocorrência de RM 37!
    const { serverNowMs: _ignoredTs, ...stablePayload } = payload;
    void _ignoredTs;
    const fullJson = JSON.stringify(stablePayload);
    expect(fullJson).not.toContain("Resistência 37");
    expect(fullJson).not.toContain('"dc":37');
    expect(fullJson).not.toContain('"spellResistance":37');
    expect(fullJson).not.toContain('"spellResistanceValue":37');
    expect(fullJson).not.toContain("37");
  });

  it("RM de fonte oculta preserva DC canônica e esconde o limiar do jogador mesmo com DC pública", () => {
    const caster = makeCaster({ id: "hero", ownerId: "owner", casterLevel: 10 });
    const target = makeCombatant({
      id: "hidden-enemy", name: "Alvo oculto QA", team: "monsters", kind: "monster",
      position: { x: 6, y: 2 }, abilities: { str: 12, dex: 12, con: 12, int: 10, wis: 10, cha: 10 },
      hp: 80, bab: 4, speed: 30, attacks: [], spellResistance: 37,
    });
    let combat = startCombat({ seed: 100, party: [caster], monsters: [target], map: MAP,
      interactiveRolls: { enabled: true, nowMs: 10_000, hideSaveDcFromPlayers: false },
    });
    combat = resolveAllInitiative(combat, 10_000);
    setActiveTurn(combat, caster.id);
    const afterCast = applyAction(combat, { type: "cast", actorId: caster.id, spellId: "magic-missile", targetId: target.id }, { nowMs: 11_000 });
    const ir = afterCast.interactiveRolls!;
    const req = ir.pending.find(r => r.kind === "spell-resistance")!;
    expect(req.dc).toBe(37);
    req.dcVisibility = "public";
    const opts = { viewerRole: "player" as const, viewerUserId: "owner", hiddenCombatantIds: new Set([target.id]) };
    const visible = projectInteractiveRollsForViewer(ir, { ...opts, hiddenCombatantIds: new Set() })!;
    expect(visible.pending.find(r => r.id === req.id)?.dc).toBe(37);
    const projected = projectInteractiveRollsForViewer(ir, opts)!.pending.find(r => r.id === req.id)!;
    expect(projected.dc).toBeUndefined();
    expect(projected.dcVisibility).toBe("hidden");
    expect(projected.sourceActorId).toBeUndefined();
    expect(projected.sourceActorName).toBe("Origem oculta");
    expect(projectInteractiveRollsForViewer(ir, { ...opts, viewerUserId: "other" })!.pending.some(r => r.id === req.id)).toBe(false);
    expect(projectInteractiveRollsForViewer(ir, { viewerRole: "gm" })!.pending.find(r => r.id === req.id)?.dc).toBe(37);
    const resolved = applyAction(afterCast, { type: "resolve-roll", actorId: caster.id, rollRequestId: req.id }, { nowMs: 11_500, rollResolutionSource: "manual" });
    const history = projectInteractiveRollsForViewer(resolved.interactiveRolls, opts)!.recentResolved.find(r => r.id === req.id)!;
    expect(history.result?.dc).toBeUndefined();
    expect(history.result?.natural).toBeGreaterThan(0);
    expect(history.result?.summaryPt).not.toContain(target.name);
  });

  it("Regressão 2 (Mesa GM hideSaveDcFromPlayers + gm-only + game_ai + Fog 2 viewers + reaparecimento): zero vazamento de dc=37, fonte oculta, sidecars ou contagem de alvos secretos; log do Mestre preservado", () => {
    const caster = makeCaster({
      id: "gm-hero-a",
      name: "Elara",
      ownerId: "u-viewer-a",
      casterLevel: 10,
      position: { x: 2, y: 2 },
    });
    const viewerBHero = makeMeleeHuman({
      id: "gm-hero-b",
      name: "Bram",
      ownerId: "u-viewer-b",
      position: { x: 10, y: 10 },
    });
    const qaEnemy = makeCombatant({
      id: "npc-qa-enemy",
      name: "QaEnemy",
      team: "monsters",
      kind: "monster",
      position: { x: 6, y: 2 },
      abilities: { str: 12, dex: 12, con: 12, int: 10, wis: 10, cha: 10 },
      hp: 80,
      bab: 4,
      speed: 30,
      attacks: [],
      spellResistance: 37,
    });
    const hiddenExtra = makeCombatant({
      id: "npc-secret-shadow",
      name: "Vulto Secreto",
      team: "monsters",
      kind: "monster",
      position: { x: 7, y: 2 },
      abilities: { str: 12, dex: 12, con: 12, int: 10, wis: 10, cha: 10 },
      hp: 80,
      bab: 4,
      speed: 30,
      attacks: [],
      spellResistance: 37,
    });

    let combat = startCombat({
      seed: 8081,
      party: [caster, viewerBHero],
      monsters: [qaEnemy, hiddenExtra],
      map: MAP,
      interactiveRolls: {
        enabled: true,
        defaultTimeoutMs: 10_000,
        nowMs: 10_000,
        hideSaveDcFromPlayers: true,
      },
    });
    combat = resolveAllInitiative(combat, 10_000);
    setActiveTurn(combat, caster.id);

    const afterCast = applyAction(
      combat,
      { type: "cast", actorId: caster.id, spellId: "magic-missile", targetId: qaEnemy.id },
      { nowMs: 11_000 },
    );
    const srReq = afterCast.interactiveRolls!.pending.find((r) => r.kind === "spell-resistance")!;
    expect(srReq.dcVisibility).toBe("gm-only");

    const prevLogLen = afterCast.log.length;
    const afterSr = applyAction(
      afterCast,
      { type: "resolve-roll", actorId: caster.id, rollRequestId: srReq.id },
      { rollResolutionSource: "delegated", rollResolvedByUserId: "u-gm", nowMs: 11_500 },
    );

    // Adiciona um pedido/log estritamente `gm-only` (visibilidade do Mestre) + um save contra fonte oculta!
    const gmOnlyReq = enqueuePendingRoll(afterSr.interactiveRolls!, {
      kind: "spell-resistance",
      actor: caster,
      dieSides: 20,
      bonus: 10,
      modifiers: [{ label: "NC", value: 10 }],
      dc: 37,
      dcVisibility: "gm-only",
      visibility: "gm-only",
      sourceActorId: hiddenExtra.id,
      sourceActorName: hiddenExtra.name,
      title: "RM Secreta GM",
      narrative: "Segredo do Mestre",
      nowMs: 11_600,
      continuation: {
        kind: "spell-resistance-check",
        groupId: "sr:gm-only",
        casterId: caster.id,
        targetId: hiddenExtra.id,
        targetName: hiddenExtra.name,
        spellId: "magic-missile",
        spellName: "Mísseis Mágicos",
        sr: 37,
        effectiveCl: 10,
        action: { type: "cast", actorId: caster.id, spellId: "magic-missile", targetId: hiddenExtra.id },
      },
    });
    afterSr.log.push({
      type: "spell-resistance",
      actorId: caster.id,
      targetId: qaEnemy.id,
      dc: 37,
      total: 13,
      rollRequestId: gmOnlyReq.id,
      message: "QaEnemy resiste à magia (13 contra Resistência 37).",
    });

    // 1) Log do Mestre permanece intacto com dc=37 e mensagem completa
    const rawSrLog = afterSr.log.find((l) => l.rollRequestId === srReq.id)!;
    expect(rawSrLog.dc).toBe(37);
    expect(rawSrLog.check?.dc).toBe(37);
    expect(rawSrLog.message).toContain("37");

    const settingsHideDc = {
      ...DEFAULT_GM_CAMPAIGN_SETTINGS,
      hideSaveDcFromPlayers: true,
      showEnemyHpToPlayers: true,
    };

    // 2) Viewer A vê QaEnemy mas NÃO vê hiddenExtra -> ZERO vazamento de dc=37, check.dc=37, Resistência 37, spellResistance=37 ou gm-only!
    const projA = projectCombatForPlayer(
      afterSr,
      settingsHideDc,
      new Set([hiddenExtra.id]),
      [caster.id],
      "u-viewer-a",
    );
    const jsonA = JSON.stringify(projA.combat);
    expect(jsonA).not.toContain("Resistência 37");
    expect(jsonA).not.toContain('"dc":37');
    expect(jsonA).not.toContain('"spellResistance":37');
    expect(jsonA).not.toContain("Vulto Secreto");
    expect(jsonA).not.toContain(hiddenExtra.id);
    expect(projA.combat.log.some((l) => l.rollRequestId === gmOnlyReq.id)).toBe(false);
    expect(projA.combat.interactiveRolls!.pending.some((r) => r.id === gmOnlyReq.id)).toBe(false);

    // 3) Eventos delegados (`game_ai`) usando buildCombatRollEventPayload:
    const newLogs = afterSr.log.slice(prevLogLen);
    const gmEvents: GmEventEntry[] = newLogs.map((ev, idx) => ({
      id: `ev-${idx + 1}`,
      seq: idx + 1,
      visibility: "public",
      kind: "combat",
      summary: `[IA local · Elara] ${ev.message}`,
      payload: buildCombatRollEventPayload(ev, afterSr, {
        resolutionSource: "delegated",
        controlAttribution: {
          mode: "game_ai",
          leaseId: "lease-1",
          combatantId: caster.id,
          ownerUserId: "u-viewer-a",
          actingUserId: "u-gm",
          actionType: "resolve-roll",
        },
      }),
      createdAt: "2026-12-26T20:00:00.000Z",
    }));
    // Evento adicional onde alvo é o inimigo oculto `hiddenExtra` (não pode vazar presença/contagem para Viewer B!)
    gmEvents.push({
      id: "ev-hidden-target-1",
      seq: gmEvents.length + 1,
      visibility: "public",
      kind: "combat",
      summary: "[IA local · Elara] Vulto Secreto resiste à magia (12 contra Resistência 37).",
      payload: buildCombatRollEventPayload(
        {
          type: "spell-resistance",
          actorId: caster.id,
          targetId: hiddenExtra.id,
          dc: 37,
          total: 12,
          message: "Vulto Secreto resiste à magia (12 contra Resistência 37).",
        },
        afterSr,
      ),
      createdAt: "2026-12-26T20:00:01.000Z",
    });

    // Mestre vê TODOS os eventos completos com 37 e Vulto Secreto
    const gmViewEvents = projectEventsForViewer(gmEvents, "gm", "u-gm");
    expect(gmViewEvents).toHaveLength(gmEvents.length);
    expect(gmViewEvents[0]!.summary).toContain("37");

    // Viewer A vê QaEnemy (sem 37 e sem gm-only), NÃO vê evento de hiddenExtra!
    const eventsA = projectEventsForViewer(gmEvents, "player", "u-viewer-a", {
      hiddenCombatantIds: new Set([hiddenExtra.id]),
      hiddenCombatantNames: [hiddenExtra.name],
      visibleCombatantNames: new Set([caster.name, viewerBHero.name, qaEnemy.name]),
      hideSaveDcFromPlayers: true,
    });
    const eventsAJson = JSON.stringify(eventsA);
    expect(eventsAJson).not.toContain("37");
    expect(eventsAJson).not.toContain("Vulto Secreto");
    expect(eventsAJson).not.toContain(hiddenExtra.id);
    expect(eventsAJson).not.toContain(gmOnlyReq.id);

    // Viewer B NÃO vê nem QaEnemy nem hiddenExtra -> ZERO eventos de alvos ocultos (não vaza contagem!)
    const eventsBHidden = projectEventsForViewer(gmEvents, "player", "u-viewer-b", {
      hiddenCombatantIds: new Set([qaEnemy.id, hiddenExtra.id]),
      hiddenCombatantNames: [qaEnemy.name, hiddenExtra.name],
      visibleCombatantNames: new Set([caster.name, viewerBHero.name]),
      hideSaveDcFromPlayers: true,
    });
    expect(eventsBHidden).toHaveLength(0);

    // Reaparecimento: QaEnemy sai do Fog para Viewer B -> novo evento visível (sem DC secreta) aparece normalmente, enquanto evento de hiddenExtra continua oculto!
    gmEvents.push({
      id: "ev-reappeared",
      seq: gmEvents.length + 1,
      visibility: "public",
      kind: "combat",
      summary: "QaEnemy avança 15 pés.",
      payload: { actorId: qaEnemy.id },
      createdAt: "2026-12-26T20:01:00.000Z",
    });
    const eventsBReappear = projectEventsForViewer(gmEvents, "player", "u-viewer-b", {
      hiddenCombatantIds: new Set([hiddenExtra.id]),
      hiddenCombatantNames: [hiddenExtra.name],
      visibleCombatantNames: new Set([caster.name, viewerBHero.name, qaEnemy.name]),
      hideSaveDcFromPlayers: true,
    });
    expect(eventsBReappear.some((e) => e.summary.includes("QaEnemy avança"))).toBe(true);
    expect(JSON.stringify(eventsBReappear)).not.toContain("37");
    expect(JSON.stringify(eventsBReappear)).not.toContain("Vulto Secreto");
  });

  it("Regressão 3 (Corrente de Relâmpagos NC15 shape undefined): seleção canônica compartilhada chainSecondaryRadiusFeet (ordem/limite/LoE), zero RM para não-alvo e zero RM síncrona sem rollRequestId", () => {
    const bigMap: ArenaMap = { width: 24, height: 14, walls: [] };
    const caster = makeCaster({
      id: "cl-caster",
      name: "Arquimaga",
      ownerId: "u-cl",
      casterLevel: 15,
      position: { x: 2, y: 2 },
      spells: [{ ...getSpell("chain-lightning"), remaining: 2 }],
      spellSlots: [{ level: 6, max: 2, remaining: 2 }],
    });
    const makeSrTarget = (id: string, name: string, pos: { x: number; y: number }) =>
      makeCombatant({
        id,
        name,
        team: "monsters",
        kind: "monster",
        position: pos,
        abilities: { str: 10, dex: 10, con: 14, int: 10, wis: 10, cha: 10 },
        hp: 120,
        bab: 4,
        speed: 30,
        attacks: [],
        spellResistance: 1,
      });

    const focus = makeSrTarget("focus", "Alvo Foco", { x: 6, y: 2 });
    const secondaryBehind = makeSrTarget("secondary-behind", "Secundário Atrás", { x: 6, y: 7 }); // 25ft <= 30ft
    const farInCone = makeSrTarget("far-in-cone", "Longe no Cone", { x: 17, y: 2 }); // 55ft > 30ft
    const secondaryNearCaster = makeSrTarget("secondary-near-caster", "Secundário Perto", { x: 4, y: 2 }); // 10ft <= 30ft

    let combat = startCombat({
      seed: 9191,
      party: [caster],
      monsters: [focus, secondaryBehind, farInCone, secondaryNearCaster],
      map: bigMap,
      interactiveRolls: { enabled: true, defaultTimeoutMs: 10_000, nowMs: 10_000 },
    });
    combat = resolveAllInitiative(combat, 10_000);
    setActiveTurn(combat, caster.id);

    const usesBefore = combat.combatants
      .find((c) => c.id === caster.id)!
      .spells.find((s) => s.id === "chain-lightning")!.remaining;

    const afterCast = applyAction(
      combat,
      { type: "cast", actorId: caster.id, spellId: "chain-lightning", targetId: focus.id },
      { nowMs: 11_000 },
    );

    // Slot gasto 1x; ZERO pre-RNG de RM antes dos cliques!
    expect(
      afterCast.combatants.find((c) => c.id === caster.id)!.spells.find((s) => s.id === "chain-lightning")!.remaining,
    ).toBe(usesBefore - 1);
    expect(afterCast.log.some((e) => e.type === "spell-resistance")).toBe(false);

    // Exatamente 3 pedidos de RM na ordem canônica: focus, secondary-near-caster (10ft), secondary-behind (25ft); ZERO para far-in-cone!
    const srReqs = afterCast.interactiveRolls!.pending;
    expect(srReqs).toHaveLength(3);
    const srTargets = srReqs.map((r) =>
      r.continuation.kind === "spell-resistance-check" ? r.continuation.targetId : "",
    );
    expect(srTargets).toEqual(["focus", "secondary-near-caster", "secondary-behind"]);
    expect(srTargets).not.toContain("far-in-cone");

    let cur = afterCast;
    for (const r of srReqs) {
      cur = applyAction(
        cur,
        { type: "resolve-roll", actorId: caster.id, rollRequestId: r.id },
        { rollResolutionSource: "manual", rollResolvedByUserId: "u-cl", nowMs: 11_500 },
      );
    }

    // Todos os 3 alvos legais levaram dano; far-in-cone ficou intacto (HP 120); TODA entrada de RM tem rollRequestId!
    expect(cur.combatants.find((c) => c.id === "focus")!.hp).toBeLessThan(120);
    expect(cur.combatants.find((c) => c.id === "secondary-near-caster")!.hp).toBeLessThan(120);
    expect(cur.combatants.find((c) => c.id === "secondary-behind")!.hp).toBeLessThan(120);
    expect(cur.combatants.find((c) => c.id === "far-in-cone")!.hp).toBe(120);
    expect(
      cur.combatants.find((c) => c.id === caster.id)!.spells.find((s) => s.id === "chain-lightning")!.remaining,
    ).toBe(usesBefore - 1);

    const srLogs = cur.log.filter((e) => e.type === "spell-resistance");
    expect(srLogs).toHaveLength(3);
    expect(srLogs.every((e) => Boolean(e.rollRequestId))).toBe(true);

    // LoE: parede entre focus (6,2) e secondary-behind (6,7) bloqueia o arco secundário em AMBOS (helper e efeito)!
    const walledMap: ArenaMap = {
      width: 24,
      height: 14,
      walls: ["5,4", "6,4", "7,4"],
    };
    const walledCombat = startCombat({
      seed: 9192,
      party: [caster],
      monsters: [focus, secondaryBehind, secondaryNearCaster],
      map: walledMap,
    });
    const walledVictims = collectAreaDamageSpellVictims(
      walledCombat,
      walledCombat.combatants.find((c) => c.id === caster.id)!,
      walledCombat.combatants.find((c) => c.id === focus.id)!,
      getSpell("chain-lightning"),
      15,
    );
    expect(walledVictims.map((v) => v.id)).toEqual(["focus", "secondary-near-caster"]);

    // IA automática (`aiAuto: true`) resolve sem criar pedidos pendentes
    let aiCombat = startCombat({
      seed: 9193,
      party: [caster],
      monsters: [focus, secondaryBehind, farInCone],
      map: bigMap,
      interactiveRolls: { enabled: true, defaultTimeoutMs: 10_000, nowMs: 10_000 },
    });
    aiCombat = resolveAllInitiative(aiCombat, 10_000);
    setActiveTurn(aiCombat, caster.id);
    const afterAi = applyAction(
      aiCombat,
      { type: "cast", actorId: caster.id, spellId: "chain-lightning", targetId: focus.id },
      { aiAuto: true, nowMs: 11_000 },
    );
    expect(afterAi.interactiveRolls!.pending).toHaveLength(0);
    expect(afterAi.combatants.find((c) => c.id === "secondary-behind")!.hp).toBeLessThan(120);
    expect(afterAi.combatants.find((c) => c.id === "far-in-cone")!.hp).toBe(120);
  });

  it("Regressão 4 (Exploração ensureExplorationState + exclusividade + 2 heróis + snapshot congelado + anti-bypass de armadilha)", () => {
    const win = (s: ReturnType<typeof createInitialCampaignSave>) =>
      updateActiveCombat(s, {
        ...s.activeCombat!,
        status: "party_won",
        combatants: s.activeCombat!.combatants.map((c) =>
          c.team === "monsters" ? { ...c, hp: 0, conditions: ["dead"] } : c,
        ),
      });
    const cap1Done = finishChapterScreen(win(startChapterCombat(createInitialCampaignSave(), FIRST_CHAPTER_ID)));
    const heroA = cap1Done.party[0]!;
    const heroB = cap1Done.party[1]!;

    // 1) Repro exata: Aldric solicita `inspect-caravan-seal` em t0 e tenta `spot-wagon-tracks` em t0+4000 antes de resolver
    const t0 = 100_000;
    const req1 = requestExplorationCheck(
      cap1Done,
      {
        targetId: "caravan-wagon-marks",
        actionId: "inspect-caravan-seal",
        characterId: heroA.id,
        interactiveTraps: true,
        nowMs: t0,
      },
      new Date(t0).toISOString(),
    );
    expect(req1.exploration?.pendingRolls).toHaveLength(1);
    const firstPending = req1.exploration!.pendingRolls![0]!;
    expect(firstPending.id).toBe(`roll:explore:caravan-wagon-marks:${heroA.id}:inspect-caravan-seal`);
    expect(firstPending.deadlineAtMs).toBe(t0 + 10_000);

    // Tentativa concorrente no mesmo (targetId, actorKey) NÃO apaga o 1º pedido nem renova o prazo!
    const afterConcurrent = requestExplorationCheck(
      req1,
      {
        targetId: "caravan-wagon-marks",
        actionId: "spot-wagon-tracks",
        characterId: heroA.id,
        interactiveTraps: true,
        nowMs: t0 + 4_000,
      },
      new Date(t0 + 4_000).toISOString(),
    );
    expect(afterConcurrent.exploration?.pendingRolls).toHaveLength(1);
    expect(afterConcurrent.exploration!.pendingRolls![0]!.id).toBe(firstPending.id);
    expect(afterConcurrent.exploration!.pendingRolls![0]!.deadlineAtMs).toBe(t0 + 10_000);

    // Projeção sanitizada do cliente Coop (continuation reduzida a `{ kind }`): getEligibleActions bloqueia opção concorrente na UI!
    const sanitizedForClient = structuredClone(req1);
    sanitizedForClient.exploration!.pendingRolls = sanitizedForClient.exploration!.pendingRolls!.map((r) => ({
      ...r,
      continuation: { kind: r.continuation.kind } as typeof r.continuation,
    }));
    const clientElig = getEligibleActions(sanitizedForClient, "caravan-wagon-marks", heroA.id);
    expect(clientElig.every((e) => !e.allowed && e.reason === "Já há uma rolagem pendente neste alvo.")).toBe(true);

    // 2) Dois heróis simultâneos em alvo `once-per-hero` coexistem; armadilha pendente também sobrevive!
    const withBoth = requestExplorationCheck(
      afterConcurrent,
      {
        targetId: "caravan-wagon-marks",
        actionId: "spot-wagon-tracks",
        characterId: heroB.id,
        interactiveTraps: true,
        nowMs: t0 + 4_500,
      },
      new Date(t0 + 4_500).toISOString(),
    );
    expect(withBoth.exploration?.pendingRolls).toHaveLength(2);

    // Injeta uma armadilha pendente + histórico prévio para provar que `resolveExplorationPendingRoll` preserva TODAS as filas/históricos
    const withTrap = structuredClone(withBoth);
    withTrap.exploration!.pendingTrapRolls = [
      {
        id: `roll:trap:caravan-wagon-marks:${heroB.id}:needle:${heroB.id}`,
        groupId: `trap:caravan-wagon-marks:needle`,
        version: 1,
        schemaVersion: 1,
        kind: "save",
        subkind: "trap-save",
        actorId: heroB.id,
        actorName: heroB.name,
        authorizedController: "player",
        dieSides: 20,
        dieCount: 1,
        bonus: 2,
        modifiers: [{ label: "Reflexos", value: 2 }],
        dc: 15,
        dcVisibility: "public",
        saveType: "ref",
        title: "Reflexos — Armadilha!",
        narrative: "Role Reflexos!",
        createdAtMs: t0 + 5_000,
        availableAtMs: t0 + 5_000,
        deadlineAtMs: t0 + 15_000,
        timeoutMs: 10_000,
        visibility: "public",
        blocksTurnProgression: true,
        status: "pending",
        continuation: {
          kind: "exploration-trap-save",
          targetId: "caravan-wagon-marks",
          actorKey: heroB.id,
          trapId: "needle",
          trapName: "Agulha",
          characterId: heroB.id,
          saveType: "ref",
          dc: 15,
          halfOnSave: true,
          evasionEligible: true,
          damageDice: "1d6",
          groupKey: "trap:caravan-wagon-marks:needle",
          seed: 5555,
        },
      },
    ];

    // 3) Anti-bypass: avançar capítulo/combate/desfecho com armadilha pendente é BLOQUEADO!
    expect(hasPendingExplorationTrapRolls(withTrap)).toBe(true);
    expect(openChapterIntro(withTrap, "ch02-moinho-abandonado")).toBe(withTrap);
    expect(() => startChapterCombat(withTrap, FIRST_CHAPTER_ID)).toThrow(/armadilha/i);
    expect(applyExplorationOutcome(withTrap, { targetId: "caravan-wagon-marks" })).toBe(withTrap);

    // 4) Snapshot congelado + preservação de fila: resolve pedido de Hero A e confirma que
    //    `pendingTrapRolls` permanece intacta e pedido de Hero B continua pendente (ou cancelado explicitamente com histórico se alvo foi resolvido)!
    const afterResolveA = resolveExplorationPendingRoll(
      withTrap,
      { rollRequestId: firstPending.id, nowMs: t0 + 6_000 },
      new Date(t0 + 6_000).toISOString(),
    );
    expect(afterResolveA.exploration?.pendingTrapRolls).toHaveLength(1);
    const totalAccountedB =
      (afterResolveA.exploration?.pendingRolls ?? []).filter((r) => r.actorId === heroB.id).length +
      (afterResolveA.exploration?.resolvedRolls ?? []).filter(
        (r) => r.actorId === heroB.id && r.status === "cancelled",
      ).length;
    expect(totalAccountedB).toBe(1);
    expect(
      afterResolveA.exploration?.resolvedRolls?.some((r) => r.id === firstPending.id && r.status === "resolved"),
    ).toBe(true);

    // Reload preserva armadilha e histórico
    const reloaded = parseExplorationState(structuredClone(afterResolveA.exploration));
    expect(reloaded?.pendingTrapRolls).toHaveLength(1);
    expect(reloaded?.resolvedRolls?.length).toBeGreaterThanOrEqual(1);
  });

  it("Regressão 5 (Bola de Fogo: foco RM15 morre durante espera -> alvo sem RM HP120 ainda sofre a magia 1x; morte do conjurador cancela lote; múltiplos alvos e timeout idempotente)", () => {
    const caster = makeCaster({
      id: "fb-caster",
      name: "Ignis",
      ownerId: "u-ignis",
      casterLevel: 10,
      position: { x: 1, y: 5 },
      spells: [{ ...getSpell("fireball"), remaining: 2 }],
      spellSlots: [{ level: 3, max: 2, remaining: 2 }],
    });
    const focusSr15 = makeCombatant({
      id: "fb-focus-sr15",
      name: "Foco RM15",
      team: "monsters",
      kind: "monster",
      position: { x: 6, y: 5 },
      abilities: { str: 12, dex: 10, con: 14, int: 10, wis: 10, cha: 10 },
      hp: 80,
      bab: 3,
      speed: 30,
      attacks: [],
      spellResistance: 15,
    });
    const otherNoSr = makeCombatant({
      id: "fb-other-nosr",
      name: "Ogro Sem RM",
      team: "monsters",
      kind: "monster",
      position: { x: 7, y: 5 },
      abilities: { str: 16, dex: 10, con: 14, int: 8, wis: 10, cha: 8 },
      hp: 120,
      bab: 4,
      speed: 30,
      attacks: [],
      spellResistance: 0,
    });

    // Cenário A: Último alvo com RM (o foco!) morre durante a espera -> lote conclui 1x e Ogro Sem RM leva dano!
    let combat = startCombat({
      seed: 6161,
      party: [caster],
      monsters: [focusSr15, otherNoSr],
      map: MAP,
      interactiveRolls: { enabled: true, defaultTimeoutMs: 10_000, nowMs: 10_000 },
    });
    combat = resolveAllInitiative(combat, 10_000);
    setActiveTurn(combat, caster.id);

    const afterCast = applyAction(
      combat,
      { type: "cast", actorId: caster.id, spellId: "fireball", targetId: focusSr15.id },
      { nowMs: 11_000 },
    );
    expect(
      afterCast.combatants.find((c) => c.id === caster.id)!.spells.find((s) => s.id === "fireball")!.remaining,
    ).toBe(1);
    expect(afterCast.interactiveRolls!.pending).toHaveLength(1);
    expect(afterCast.combatants.find((c) => c.id === otherNoSr.id)!.hp).toBe(120);

    // Simula adjudicação do Mestre matando o foco durante a espera de RM
    const mutated = structuredClone(afterCast);
    const mutFocus = mutated.combatants.find((c) => c.id === focusSr15.id)!;
    mutFocus.hp = -10;
    addCondition(mutFocus, "dead");

    const cancelledCount = reconcilePendingRollsOnState(mutated, 12_000);
    expect(cancelledCount).toBe(1);
    expect(mutated.interactiveRolls!.pending).toHaveLength(0);
    expect(
      mutated.interactiveRolls!.recentResolved.some(
        (r) => r.status === "cancelled" && r.cancelReason === "target-dead",
      ),
    ).toBe(true);
    expect(mutated.interactiveRolls!.pendingSpellSrBatches ?? {}).toEqual({});
    // Ogro Sem RM sofreu a Bola de Fogo exatamente 1x e o slot continuou em 1!
    const hpAfterSettle = mutated.combatants.find((c) => c.id === otherNoSr.id)!.hp;
    expect(hpAfterSettle).toBeLessThan(120);
    expect(
      mutated.combatants.find((c) => c.id === caster.id)!.spells.find((s) => s.id === "fireball")!.remaining,
    ).toBe(1);

    // Re-chamar reconcile / expirePendingRolls após reload é 100% idempotente (zero dano/gasto duplicado!)
    expect(reconcilePendingRollsOnState(mutated, 12_500)).toBe(0);
    const afterExp = expirePendingRolls(mutated, 25_000);
    expect(afterExp.changed).toBe(false);
    expect(afterExp.combat.combatants.find((c) => c.id === otherNoSr.id)!.hp).toBe(hpAfterSettle);

    // Cenário B: 2 alvos com RM + 1 sem RM -> 1º alvo RM morre (cancela só ele); 2º alvo RM expira por timeout 10s -> conclui 1x nos dois sobreviventes!
    const secondSr = makeCombatant({
      id: "fb-second-sr12",
      name: "Drow RM12",
      team: "monsters",
      kind: "monster",
      position: { x: 6, y: 6 },
      abilities: { str: 10, dex: 12, con: 12, int: 12, wis: 10, cha: 10 },
      hp: 120,
      bab: 3,
      speed: 30,
      attacks: [],
      spellResistance: 12,
    });
    let combatB = startCombat({
      seed: 6162,
      party: [caster],
      monsters: [focusSr15, secondSr, otherNoSr],
      map: MAP,
      interactiveRolls: { enabled: true, defaultTimeoutMs: 10_000, nowMs: 10_000 },
    });
    combatB = resolveAllInitiative(combatB, 10_000);
    setActiveTurn(combatB, caster.id);
    const afterCastB = applyAction(
      combatB,
      { type: "cast", actorId: caster.id, spellId: "fireball", targetId: focusSr15.id },
      { nowMs: 11_000 },
    );
    expect(afterCastB.interactiveRolls!.pending).toHaveLength(2);
    const fB = afterCastB.combatants.find((c) => c.id === focusSr15.id)!;
    fB.hp = -10;
    addCondition(fB, "dead");
    const recB = reconcileCombatPendingRolls(afterCastB, 12_000);
    expect(recB.changed).toBe(true);
    // Ainda aguarda o 2º alvo com RM; Ogro ainda em HP 120!
    expect(recB.combat.interactiveRolls!.pending).toHaveLength(1);
    expect(recB.combat.combatants.find((c) => c.id === otherNoSr.id)!.hp).toBe(120);
    // Timeout de 10s no 2º alvo -> conclui o lote exatamente 1x!
    const expB = expirePendingRolls(recB.combat, 22_000);
    expect(expB.changed).toBe(true);
    expect(expB.combat.interactiveRolls!.pending).toHaveLength(0);
    expect(expB.combat.combatants.find((c) => c.id === otherNoSr.id)!.hp).toBeLessThan(120);

    // Cenário C: Conjurador morre durante a espera de RM -> cancela TODOS os pedidos e descarta o lote sem causar dano!
    let combatC = startCombat({
      seed: 6163,
      party: [caster],
      monsters: [focusSr15, otherNoSr],
      map: MAP,
      interactiveRolls: { enabled: true, defaultTimeoutMs: 10_000, nowMs: 10_000 },
    });
    combatC = resolveAllInitiative(combatC, 10_000);
    setActiveTurn(combatC, caster.id);
    const afterCastC = applyAction(
      combatC,
      { type: "cast", actorId: caster.id, spellId: "fireball", targetId: focusSr15.id },
      { nowMs: 11_000 },
    );
    const deadCaster = afterCastC.combatants.find((c) => c.id === caster.id)!;
    deadCaster.hp = -10;
    addCondition(deadCaster, "dead");
    reconcilePendingRollsOnState(afterCastC, 12_000);
    expect(afterCastC.interactiveRolls!.pending).toHaveLength(0);
    expect(afterCastC.interactiveRolls!.pendingSpellSrBatches ?? {}).toEqual({});
    expect(afterCastC.combatants.find((c) => c.id === otherNoSr.id)!.hp).toBe(120);
  });
});
