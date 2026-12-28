import { describe, expect, test } from "vitest";
import { combatantFromBuild } from "@/lib/game/build-character";
import { effectiveAbilityBreakdown } from "@/lib/rules/ability-breakdown";
import { startCombat } from "@/lib/rules/combat/engine";
import { makeCombatant } from "@/lib/rules/combat/factory";
import {
  combatantFromAnimalCompanion,
  computeAnimalCompanionSheet,
  type AnimalCompanionRecord,
} from "@/lib/rules/companions";
import { hasCondition } from "@/lib/rules/conditions";
import type { ArenaMap, CharacterBuild, Combatant } from "@/lib/rules/types";
import {
  COMPANION_SLICE_E_RULE_REFERENCES,
  applyCompanionSpellDeliveryPlan,
  buildAuditedDruidBuffDescriptor,
  createCompanionConHpTrackingState,
  evaluateCompanionHpProgressionAudit,
  planCompanionSpellDelivery,
  reconcileCompanionConDerivedHp,
  removeEffectAndReconcileConHp,
  snapshotCompanionVitalsReconciled,
  sweepSharedSpellsAndReconcileConHp,
} from "./share-spells-con-hp";

function openMap(width = 16, height = 10): ArenaMap {
  return { width, height, walls: [] };
}

function makeSummitBuild(opts?: {
  druidLevel?: number;
  warshaperLevel?: number;
  withNaturalBond?: boolean;
}): CharacterBuild {
  const druidLevel = opts?.druidLevel ?? 8;
  const warshaperLevel = opts?.warshaperLevel ?? 5;
  return {
    id: "hero-summit-slice-e",
    name: "Summit Sintético",
    ownerId: "user-slice-e-1",
    raceId: "human",
    classId: "druid",
    level: druidLevel + warshaperLevel,
    classes: [
      { classId: "druid", level: druidLevel },
      ...(warshaperLevel > 0 ? [{ classId: "warshaper", level: warshaperLevel }] : []),
    ],
    alignment: "NB",
    baseScores: { str: 16, dex: 16, con: 14, int: 12, wis: 17, cha: 8 },
    levelScores: { wis: 1 },
    skillRanks: {},
    feats: opts?.withNaturalBond ? ["natural-bond"] : [],
    weaponId: "quarterstaff",
    armorId: "leather",
    shieldId: null,
    spells: [],
    xp: 0,
  };
}

function makeDinoRecord(overrides?: Partial<AnimalCompanionRecord>): AnimalCompanionRecord {
  const now = "2026-12-27T21:40:00.000Z";
  return {
    id: "comp-dino-slice-e",
    ownerContext: "character",
    ownerEntityId: "hero-summit-slice-e",
    ownerUserId: "user-slice-e-1",
    kind: "animal-companion",
    name: "Dino Sauro",
    speciesId: "fleshraker",
    miniId: "fleshraker-dino",
    status: "active",
    knownTricks: ["attack", "defend", "heel", "stay", "down", "flank"],
    bonusTricks: ["guard", "track"],
    feats: ["improved-initiative"],
    skillRanks: { listen: 4, spot: 5 },
    bardingArmorId: null,
    vitals: {
      currentHp: 39,
      maxHp: 39,
      nonlethalDamage: 0,
      conditions: [],
      updatedAt: now,
    },
    revision: 1,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function makeDummyEnemy(position = { x: 14, y: 4 }): Combatant {
  const enemy = makeCombatant({
    id: "enemy-slice-e",
    name: "Inimigo de Teste",
    team: "monsters",
    kind: "monster",
    miniId: "orc",
    position,
    hp: 100,
    bab: 3,
    abilities: { str: 14, dex: 10, con: 12, int: 8, wis: 10, cha: 8 },
    attacks: [
      {
        id: "club",
        name: "Clava",
        kind: "melee",
        damage: "1d6",
        damageType: "bludgeoning",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: 0,
        damageBonus: 0,
      },
    ],
  });
  enemy.initiativeBonus = -30;
  return enemy;
}

function setupBattle(opts?: {
  withNaturalBond?: boolean;
  ownerPos?: { x: number; y: number };
  dinoPos?: { x: number; y: number };
}) {
  const ownerBuild = makeSummitBuild({ withNaturalBond: opts?.withNaturalBond });
  const dinoRec = makeDinoRecord();
  const dinoSheet = computeAnimalCompanionSheet(ownerBuild, dinoRec);
  dinoRec.vitals.maxHp = dinoSheet.maxHp;
  dinoRec.vitals.currentHp = dinoSheet.maxHp;

  const ownerUnit = combatantFromBuild(ownerBuild, opts?.ownerPos ?? { x: 3, y: 4 });
  const dinoUnit = combatantFromAnimalCompanion(
    dinoSheet,
    dinoRec,
    ownerUnit,
    opts?.dinoPos ?? { x: 4, y: 4 },
  );
  const state = startCombat({
    seed: 555,
    party: [ownerUnit, dinoUnit],
    monsters: [makeDummyEnemy()],
    map: openMap(),
  });
  const owner = state.combatants.find((c) => c.id === ownerUnit.id)!;
  const dino = state.combatants.find((c) => c.id === dinoUnit.id)!;
  const ownerTracking = createCompanionConHpTrackingState(owner);
  const companionTracking = createCompanionConHpTrackingState(dino);

  return { ownerBuild, dinoRec, dinoSheet, state, owner, dino, ownerTracking, companionTracking };
}

describe("Fatia E — Progressão canônica (6 DV / 39 PV vs Vínculo Natural 8 DV / 52 PV) e PV por CON", () => {
  test("1. Summit Druida 8 / Metamorfo 5 + Fleshraker (-3): 6 DV / 39 PV sem Vínculo Natural e 8 DV / 52 PV somente com talento explícito", () => {
    expect(COMPANION_SLICE_E_RULE_REFERENCES.length).toBeGreaterThanOrEqual(4);

    // Sem `natural-bond`: efetivo 8 - 3 = 5 -> 6 DV -> 39 PV (Vigor do Urso +4 CON = +12 PV -> 51 PV)
    const baseAudit = evaluateCompanionHpProgressionAudit(
      makeSummitBuild({ withNaturalBond: false }),
      makeDinoRecord(),
    );
    expect(baseAudit.druidLevel).toBe(8);
    expect(baseAudit.warshaperIgnoredLevel).toBe(5);
    expect(baseAudit.speciesAdjustment).toBe(-3);
    expect(baseAudit.hasExplicitNaturalBondFeat).toBe(false);
    expect(baseAudit.naturalBondBonus).toBe(0);
    expect(baseAudit.effectiveDruidLevel).toBe(5);
    expect(baseAudit.totalHd).toBe(6);
    expect(baseAudit.conScore).toBe(15);
    expect(baseAudit.conMod).toBe(2);
    expect(baseAudit.canonicalMaxHp).toBe(39);
    expect(baseAudit.bearsEnduranceProjectedHpGain).toBe(12);
    expect(baseAudit.bearsEnduranceProjectedMaxHp).toBe(51);

    // Somente com `natural-bond` explicitamente na ficha do dono: efetivo 8 - 3 + 3 = 8 -> 8 DV -> 52 PV (+16 PV -> 68 PV)
    const bondAudit = evaluateCompanionHpProgressionAudit(
      makeSummitBuild({ withNaturalBond: true }),
      makeDinoRecord(),
    );
    expect(bondAudit.hasExplicitNaturalBondFeat).toBe(true);
    expect(bondAudit.naturalBondBonus).toBe(3);
    expect(bondAudit.effectiveDruidLevel).toBe(8);
    expect(bondAudit.totalHd).toBe(8);
    expect(bondAudit.canonicalMaxHp).toBe(52);
    expect(bondAudit.bearsEnduranceProjectedHpGain).toBe(16);
    expect(bondAudit.bearsEnduranceProjectedMaxHp).toBe(68);
  });

  test("2. Vigor do Urso (+4 CON): usa DV do Dino (39→51 em 6 DV; 52→68 em 8 DV), aplica/remove sem cura grátis e pode derrubar ferido", () => {
    // Caso A: Dino 6 DV (39/39) recebe Vigor do Urso diretamente -> 51/51
    const battle6 = setupBattle({ withNaturalBond: false });
    const bears = buildAuditedDruidBuffDescriptor("bears-endurance", 8);
    const directPlan = planCompanionSpellDelivery({
      state: battle6.state,
      owner: battle6.owner,
      companion: battle6.dino,
      spell: bears,
      deliveryMode: "direct-target-companion",
      effectInstanceKey: "cast-bears-direct-1",
    });
    expect(directPlan.ok).toBe(true);
    if (!directPlan.ok) return;

    const applied = applyCompanionSpellDeliveryPlan({
      state: battle6.state,
      owner: battle6.owner,
      companion: battle6.dino,
      plan: directPlan,
      ownerTracking: battle6.ownerTracking,
      companionTracking: battle6.companionTracking,
    });
    expect(applied.companionConReconciliation.hitDice).toBe(6);
    expect(applied.companionConReconciliation.hpDelta).toBe(12);
    expect(applied.companionConReconciliation.isTemporaryHp).toBe(false);
    expect(battle6.dino.maxHp).toBe(51);
    expect(battle6.dino.hp).toBe(51);
    expect(battle6.dino.tempHp ?? 0).toBe(0); // PV por CON NÃO são PV temporários
    // Dono não foi alvo e permanece completamente intacto
    expect(applied.ownerConReconciliation.hpDelta).toBe(0);

    // Reconciliação repetida (reload/re-avaliação) nunca dobra PV
    const repeat = reconcileCompanionConDerivedHp(
      battle6.dino,
      applied.companionConReconciliation.tracking,
    );
    expect(repeat.hpDelta).toBe(0);
    expect(battle6.dino.maxHp).toBe(51);
    expect(battle6.dino.hp).toBe(51);

    // Dino sofre 10 de dano real (51 -> 41/51); quando Vigor do Urso expira (-12), cai para 29/39 (ZERO cura grátis!)
    battle6.dino.hp = 41;
    const reverted = removeEffectAndReconcileConHp({
      combatant: battle6.dino,
      effectId: directPlan.companionEffect!.id,
      tracking: repeat.tracking,
    });
    expect(reverted.hpDelta).toBe(-12);
    expect(battle6.dino.maxHp).toBe(39);
    expect(battle6.dino.hp).toBe(29);
    expect(reverted.droppedToDyingOrDead).toBe(false);

    // Caso B: Dino muito ferido (sofreu 45 de dano com Vigor do Urso -> 6/51); ao perder o buff (-12), cai a -6/39 (morrendo!)
    const battleDrop = setupBattle({ withNaturalBond: false });
    const dropPlan = planCompanionSpellDelivery({
      state: battleDrop.state,
      owner: battleDrop.owner,
      companion: battleDrop.dino,
      spell: bears,
      deliveryMode: "direct-target-companion",
      effectInstanceKey: "cast-bears-drop-1",
    });
    expect(dropPlan.ok).toBe(true);
    if (!dropPlan.ok) return;
    const dropApplied = applyCompanionSpellDeliveryPlan({
      state: battleDrop.state,
      owner: battleDrop.owner,
      companion: battleDrop.dino,
      plan: dropPlan,
      ownerTracking: battleDrop.ownerTracking,
      companionTracking: battleDrop.companionTracking,
    });
    battleDrop.dino.hp = 6; // 45 de dano real acumulado
    const dropReverted = removeEffectAndReconcileConHp({
      combatant: battleDrop.dino,
      effectId: dropPlan.companionEffect!.id,
      tracking: dropApplied.companionConReconciliation.tracking,
    });
    expect(battleDrop.dino.maxHp).toBe(39);
    expect(battleDrop.dino.hp).toBe(-6);
    expect(dropReverted.droppedToDyingOrDead).toBe(true);
    expect(hasCondition(battleDrop.dino, "dying")).toBe(true);
    expect(hasCondition(battleDrop.dino, "unconscious")).toBe(true);

    // Caso C: Dino 8 DV com Vínculo Natural explícito (52 -> 68 PV)
    const battle8 = setupBattle({ withNaturalBond: true });
    const plan8 = planCompanionSpellDelivery({
      state: battle8.state,
      owner: battle8.owner,
      companion: battle8.dino,
      spell: bears,
      deliveryMode: "direct-target-companion",
      effectInstanceKey: "cast-bears-8hd",
    });
    expect(plan8.ok).toBe(true);
    if (!plan8.ok) return;
    applyCompanionSpellDeliveryPlan({
      state: battle8.state,
      owner: battle8.owner,
      companion: battle8.dino,
      plan: plan8,
      ownerTracking: battle8.ownerTracking,
      companionTracking: battle8.companionTracking,
    });
    expect(battle8.dino.maxHp).toBe(68);
    expect(battle8.dino.hp).toBe(68);
  });

  test("3. Precedência de enhancement em CON (item +2/+4/+6, individual + em massa sobrepostos) e snapshot sem persistência indevida", () => {
    const battle = setupBattle({ withNaturalBond: false });
    const bearsSingle = buildAuditedDruidBuffDescriptor("bears-endurance", 8);
    const bearsMass = buildAuditedDruidBuffDescriptor("bears-endurance-mass", 11);

    // 1) Aplica Vigor do Urso individual (+4 CON -> 39 -> 51)
    const planSingle = planCompanionSpellDelivery({
      state: battle.state,
      owner: battle.owner,
      companion: battle.dino,
      spell: bearsSingle,
      deliveryMode: "direct-target-companion",
      effectInstanceKey: "single-1",
    });
    expect(planSingle.ok).toBe(true);
    if (!planSingle.ok) return;
    let res = applyCompanionSpellDeliveryPlan({
      state: battle.state,
      owner: battle.owner,
      companion: battle.dino,
      plan: planSingle,
      ownerTracking: battle.ownerTracking,
      companionTracking: battle.companionTracking,
    });
    let track = res.companionConReconciliation.tracking;
    expect(battle.dino.maxHp).toBe(51);

    // 2) Sobrepõe Vigor do Urso em Massa (+4 CON mesmo tipo enhancement) -> NÃO soma +12 de novo!
    const planMass = planCompanionSpellDelivery({
      state: battle.state,
      owner: battle.owner,
      companion: battle.dino,
      spell: bearsMass,
      deliveryMode: "mass-direct-both",
      effectInstanceKey: "mass-1",
    });
    expect(planMass.ok).toBe(true);
    if (!planMass.ok) return;
    res = applyCompanionSpellDeliveryPlan({
      state: battle.state,
      owner: battle.owner,
      companion: battle.dino,
      plan: planMass,
      ownerTracking: res.ownerConReconciliation.tracking,
      companionTracking: track,
    });
    track = res.companionConReconciliation.tracking;
    expect(res.companionConReconciliation.hpDelta).toBe(0);
    expect(battle.dino.maxHp).toBe(51);
    // Dono recebeu +26 PV (13 DV × +2) via em massa
    expect(res.ownerConReconciliation.hpDelta).toBe(26);

    // 3) Snapshot mid-combat registra appliedConHpBonus=12; snapshot limpo ao fim do encontro volta a baseMaxHp=39 sem cura grátis
    battle.dino.hp = 45; // 6 de dano sofrido
    const midSnap = snapshotCompanionVitalsReconciled(battle.dino, track, {
      stripTemporaryConBuffs: false,
    });
    expect(midSnap).toMatchObject({
      baseMaxHp: 39,
      persistedMaxHp: 51,
      persistedCurrentHp: 45,
      appliedConHpBonus: 12,
    });
    const cleanSnap = snapshotCompanionVitalsReconciled(battle.dino, track, {
      stripTemporaryConBuffs: true,
    });
    expect(cleanSnap).toMatchObject({
      baseMaxHp: 39,
      persistedMaxHp: 39,
      persistedCurrentHp: 33, // 45 - 12 = 33 (preserva exatamente os 6 de dano real!)
      appliedConHpBonus: 0,
    });

    // 4) Expira o individual enquanto o em Massa continua ativo -> mantém +12 PV (51)
    const afterSingleExpires = removeEffectAndReconcileConHp({
      combatant: battle.dino,
      effectId: planSingle.companionEffect!.id,
      tracking: track,
    });
    expect(afterSingleExpires.hpDelta).toBe(0);
    expect(battle.dino.maxHp).toBe(51);

    // 5) Expira também o em Massa -> reverte exatamente -12 PV (51 -> 39, 45 -> 33)
    const afterMassExpires = removeEffectAndReconcileConHp({
      combatant: battle.dino,
      effectId: planMass.companionEffect!.id,
      tracking: afterSingleExpires.tracking,
    });
    expect(afterMassExpires.hpDelta).toBe(-12);
    expect(battle.dino.maxHp).toBe(39);
    expect(battle.dino.hp).toBe(33);

    // 6) Precedência com equipamento de melhoria de CON pré-existente (convenção canônica de Combatant:
    // `abilities.con` e `maxHp` já refletem o item equipado declarado em `equipmentAbilityBonuses`):
    // 6a) Amuleto de Saúde +4 (CON 15+4=19, maxHp 51) + Vigor do Urso (+4) => 0 ganho líquido extra!
    const battleEquip4 = setupBattle({ withNaturalBond: false });
    battleEquip4.dino.abilities.con = 19;
    battleEquip4.dino.equipmentAbilityBonuses = { con: 4 };
    battleEquip4.dino.maxHp = 51;
    battleEquip4.dino.hp = 51;
    const trackEquip4 = createCompanionConHpTrackingState(battleEquip4.dino);
    const planOverEquip4 = planCompanionSpellDelivery({
      state: battleEquip4.state,
      owner: battleEquip4.owner,
      companion: battleEquip4.dino,
      spell: bearsSingle,
      deliveryMode: "direct-target-companion",
      effectInstanceKey: "over-equip-4",
    });
    expect(planOverEquip4.ok).toBe(true);
    if (!planOverEquip4.ok) return;
    const overEquip4Res = applyCompanionSpellDeliveryPlan({
      state: battleEquip4.state,
      owner: battleEquip4.owner,
      companion: battleEquip4.dino,
      plan: planOverEquip4,
      ownerTracking: battleEquip4.ownerTracking,
      companionTracking: trackEquip4,
    });
    expect(overEquip4Res.companionConReconciliation.hpDelta).toBe(0);
    expect(battleEquip4.dino.maxHp).toBe(51);

    // 6b) Amuleto de Saúde +2 (CON 15+2=17, mod +3, maxHp 45) + Vigor do Urso (+4 -> CON 19, mod +4)
    // => ganho líquido de apenas +6 PV (+1 mod × 6 DV; total 51, jamais 57!)
    const battleEquip2 = setupBattle({ withNaturalBond: false });
    battleEquip2.dino.abilities.con = 17;
    battleEquip2.dino.equipmentAbilityBonuses = { con: 2 };
    battleEquip2.dino.maxHp = 45;
    battleEquip2.dino.hp = 45;
    const trackEquip2 = createCompanionConHpTrackingState(battleEquip2.dino);
    const planOverEquip2 = planCompanionSpellDelivery({
      state: battleEquip2.state,
      owner: battleEquip2.owner,
      companion: battleEquip2.dino,
      spell: bearsSingle,
      deliveryMode: "direct-target-companion",
      effectInstanceKey: "over-equip-2",
    });
    expect(planOverEquip2.ok).toBe(true);
    if (!planOverEquip2.ok) return;
    const overEquip2Res = applyCompanionSpellDeliveryPlan({
      state: battleEquip2.state,
      owner: battleEquip2.owner,
      companion: battleEquip2.dino,
      plan: planOverEquip2,
      ownerTracking: battleEquip2.ownerTracking,
      companionTracking: trackEquip2,
    });
    expect(overEquip2Res.companionConReconciliation.hpDelta).toBe(6);
    expect(battleEquip2.dino.maxHp).toBe(51);
    expect(battleEquip2.dino.hp).toBe(51);

    // 6c) Amuleto de Saúde +6 (CON 15+6=21, mod +5, maxHp 57) + Vigor do Urso (+4, suprimido por +6) => 0 ganho líquido
    const battleEquip6 = setupBattle({ withNaturalBond: false });
    battleEquip6.dino.abilities.con = 21;
    battleEquip6.dino.equipmentAbilityBonuses = { con: 6 };
    battleEquip6.dino.maxHp = 57;
    battleEquip6.dino.hp = 57;
    const trackEquip6 = createCompanionConHpTrackingState(battleEquip6.dino);
    const planOverEquip6 = planCompanionSpellDelivery({
      state: battleEquip6.state,
      owner: battleEquip6.owner,
      companion: battleEquip6.dino,
      spell: bearsSingle,
      deliveryMode: "direct-target-companion",
      effectInstanceKey: "over-equip-6",
    });
    expect(planOverEquip6.ok).toBe(true);
    if (!planOverEquip6.ok) return;
    const overEquip6Res = applyCompanionSpellDeliveryPlan({
      state: battleEquip6.state,
      owner: battleEquip6.owner,
      companion: battleEquip6.dino,
      plan: planOverEquip6,
      ownerTracking: battleEquip6.ownerTracking,
      companionTracking: trackEquip6,
    });
    expect(overEquip6Res.companionConReconciliation.hpDelta).toBe(0);
    expect(battleEquip6.dino.maxHp).toBe(57);
  });
});

describe("Fatia E — Compartilhar Magias (escolha explícita, 5 pés, perda definitiva) vs Alvo Direto e Buffs Distintos", () => {
  test("4. Escolha explícita: conjurar no dono (`owner-only`) NÃO copia para o Dino; `share-with-companion` a 5 pés compartilha e perde definitivamente ao afastar > 5 pés", () => {
    const battle = setupBattle({
      ownerPos: { x: 3, y: 4 },
      dinoPos: { x: 4, y: 4 }, // 5 pés
    });
    const bears = buildAuditedDruidBuffDescriptor("bears-endurance", 8);

    // 1) `owner-only`: Summit ganha +26 PV (13 DV), Dino NÃO recebe nada automaticamente (continua 39/39)
    const ownerOnlyPlan = planCompanionSpellDelivery({
      state: battle.state,
      owner: battle.owner,
      companion: battle.dino,
      spell: bears,
      deliveryMode: "owner-only",
      effectInstanceKey: "owner-only-bears",
    });
    expect(ownerOnlyPlan.ok).toBe(true);
    if (!ownerOnlyPlan.ok) return;
    const ownerOnlyRes = applyCompanionSpellDeliveryPlan({
      state: battle.state,
      owner: battle.owner,
      companion: battle.dino,
      plan: ownerOnlyPlan,
      ownerTracking: battle.ownerTracking,
      companionTracking: battle.companionTracking,
    });
    expect(ownerOnlyRes.ownerConReconciliation.hpDelta).toBe(26);
    expect(ownerOnlyRes.companionConReconciliation.hpDelta).toBe(0);
    expect(battle.dino.maxHp).toBe(39);
    expect(battle.dino.activeEffects).toHaveLength(0);

    // 2) `share-with-companion` a 5 pés em nova batalha: Dino recebe Vigor do Urso compartilhado (39 -> 51)
    const sharedBattle = setupBattle({
      ownerPos: { x: 3, y: 4 },
      dinoPos: { x: 4, y: 4 },
    });
    const sharePlan = planCompanionSpellDelivery({
      state: sharedBattle.state,
      owner: sharedBattle.owner,
      companion: sharedBattle.dino,
      spell: bears,
      deliveryMode: "share-with-companion",
      effectInstanceKey: "shared-bears",
    });
    expect(sharePlan.ok).toBe(true);
    if (!sharePlan.ok) return;
    const sharedRes = applyCompanionSpellDeliveryPlan({
      state: sharedBattle.state,
      owner: sharedBattle.owner,
      companion: sharedBattle.dino,
      plan: sharePlan,
      ownerTracking: sharedBattle.ownerTracking,
      companionTracking: sharedBattle.companionTracking,
    });
    expect(sharedRes.sharedApplied).toBe(true);
    expect(sharedBattle.dino.maxHp).toBe(51);
    expect(sharedBattle.dino.hp).toBe(51);

    // Dino leva 5 de dano (46/51) e se afasta para 15 pés (x: 6, y: 4) -> perde definitivamente o compartilhado e cai para 34/39
    sharedBattle.dino.hp = 46;
    sharedBattle.dino.position = { x: 6, y: 4 };
    const afterLeave = sweepSharedSpellsAndReconcileConHp({
      state: sharedBattle.state,
      companion: sharedBattle.dino,
      companionTracking: sharedRes.companionConReconciliation.tracking,
    });
    expect(afterLeave.expiredSharedEffects).toHaveLength(1);
    expect(afterLeave.companionConReconciliation.hpDelta).toBe(-12);
    expect(sharedBattle.dino.maxHp).toBe(39);
    expect(sharedBattle.dino.hp).toBe(34);
    expect(sharedBattle.dino.activeEffects).toHaveLength(0);
    // Summit mantém seu próprio Vigor do Urso ativo
    expect(sharedBattle.owner.activeEffects?.some((e) => e.effectSpecId === "spell:bears-endurance")).toBe(true);

    // Voltar para 5 pés NÃO restaura o efeito compartilhado perdido (perda definitiva PHB p. 31)
    sharedBattle.dino.position = { x: 4, y: 4 };
    const afterReturn = sweepSharedSpellsAndReconcileConHp({
      state: sharedBattle.state,
      companion: sharedBattle.dino,
      companionTracking: afterLeave.companionConReconciliation.tracking,
    });
    expect(afterReturn.companionConReconciliation.hpDelta).toBe(0);
    expect(sharedBattle.dino.maxHp).toBe(39);
    expect(sharedBattle.dino.hp).toBe(34);
    expect(sharedBattle.dino.activeEffects).toHaveLength(0);

    // Tentar compartilhar além de 5 pés ou magia instantânea é recusado
    const farBattle = setupBattle({
      ownerPos: { x: 3, y: 4 },
      dinoPos: { x: 5, y: 4 }, // 10 pés
    });
    const farShare = planCompanionSpellDelivery({
      state: farBattle.state,
      owner: farBattle.owner,
      companion: farBattle.dino,
      spell: bears,
      deliveryMode: "share-with-companion",
      effectInstanceKey: "far-share",
    });
    expect(farShare.ok).toBe(false);
    if (!farShare.ok) expect(farShare.code).toBe("COMPANION_OUT_OF_SHARE_RANGE");

    const instantShare = planCompanionSpellDelivery({
      state: sharedBattle.state,
      owner: sharedBattle.owner,
      companion: sharedBattle.dino,
      spell: { ...bears, isInstantaneous: true },
      deliveryMode: "share-with-companion",
      effectInstanceKey: "instant-share",
    });
    expect(instantShare.ok).toBe(false);
    if (!instantShare.ok) expect(instantShare.code).toBe("INSTANTANEOUS_NOT_SHAREABLE");
  });

  test("5. Magia Pessoal como toque no Dino, alvo direto conservando duração ao afastar, e buffs distintos (Força do Touro, Pele de Árvore, Vigor do Urso)", () => {
    const battle = setupBattle({
      ownerPos: { x: 3, y: 4 },
      dinoPos: { x: 4, y: 4 },
    });
    const longstrider = buildAuditedDruidBuffDescriptor("longstrider", 8);
    const bulls = buildAuditedDruidBuffDescriptor("bulls-strength", 8);
    const barkskin = buildAuditedDruidBuffDescriptor("barkskin", 8);
    const bears = buildAuditedDruidBuffDescriptor("bears-endurance", 8);

    // 1) Magia Pessoal (`longstrider`) lançada como toque exclusivamente no Dino
    const personalTouch = planCompanionSpellDelivery({
      state: battle.state,
      owner: battle.owner,
      companion: battle.dino,
      spell: longstrider,
      deliveryMode: "personal-as-touch-on-companion",
      effectInstanceKey: "touch-longstrider",
    });
    expect(personalTouch.ok).toBe(true);
    if (!personalTouch.ok) return;
    expect(personalTouch.applyToOwner).toBe(false);
    expect(personalTouch.applyToCompanion).toBe(true);
    expect(personalTouch.companionTetheredAtFiveFeet).toBe(false);
    let step = applyCompanionSpellDeliveryPlan({
      state: battle.state,
      owner: battle.owner,
      companion: battle.dino,
      plan: personalTouch,
      ownerTracking: battle.ownerTracking,
      companionTracking: battle.companionTracking,
    });
    expect(battle.owner.activeEffects?.some((e) => e.effectSpecId === "spell:longstrider")).toBe(false);
    expect(battle.dino.activeEffects?.some((e) => e.effectSpecId === "spell:longstrider")).toBe(true);

    // 2) Buffs aplicados separadamente:
    // - Summit recebe Força do Touro (+4 FOR) + Pele de Árvore (+3 NA enh) em `owner-only`
    // - Dino recebe Vigor do Urso (+4 CON -> 51 PV) + Força do Touro (+4 FOR -> 22) + Pele de Árvore (+3 NA enh) como alvos DIRETOS
    const ownerBulls = planCompanionSpellDelivery({
      state: battle.state,
      owner: battle.owner,
      companion: battle.dino,
      spell: bulls,
      deliveryMode: "owner-only",
      effectInstanceKey: "owner-bulls",
    });
    const dinoBears = planCompanionSpellDelivery({
      state: battle.state,
      owner: battle.owner,
      companion: battle.dino,
      spell: bears,
      deliveryMode: "direct-target-companion",
      effectInstanceKey: "dino-bears",
    });
    const dinoBulls = planCompanionSpellDelivery({
      state: battle.state,
      owner: battle.owner,
      companion: battle.dino,
      spell: bulls,
      deliveryMode: "direct-target-companion",
      effectInstanceKey: "dino-bulls",
    });
    const dinoBarkskin = planCompanionSpellDelivery({
      state: battle.state,
      owner: battle.owner,
      companion: battle.dino,
      spell: barkskin,
      deliveryMode: "direct-target-companion",
      effectInstanceKey: "dino-barkskin",
    });
    expect(ownerBulls.ok && dinoBears.ok && dinoBulls.ok && dinoBarkskin.ok).toBe(true);
    if (!ownerBulls.ok || !dinoBears.ok || !dinoBulls.ok || !dinoBarkskin.ok) return;

    for (const plan of [ownerBulls, dinoBears, dinoBulls, dinoBarkskin]) {
      step = applyCompanionSpellDeliveryPlan({
        state: battle.state,
        owner: battle.owner,
        companion: battle.dino,
        plan,
        ownerTracking: step.ownerConReconciliation.tracking,
        companionTracking: step.companionConReconciliation.tracking,
      });
    }

    // Verifica separação rigorosa dono vs companheiro
    expect(effectiveAbilityBreakdown(battle.owner, "str").score).toBe(20); // 16 + 4
    expect(effectiveAbilityBreakdown(battle.owner, "con").score).toBe(14); // Summit NÃO recebeu Vigor do Urso
    expect(battle.owner.activeEffects?.some((e) => e.effectSpecId === "spell:barkskin")).toBe(false);

    expect(effectiveAbilityBreakdown(battle.dino, "str").score).toBe(22); // 18 + 4
    expect(effectiveAbilityBreakdown(battle.dino, "con").score).toBe(19); // 15 + 4
    expect(battle.dino.maxHp).toBe(51); // 39 + 12 (6 DV)
    expect(
      battle.dino.activeEffects?.find((e) => e.effectSpecId === "spell:barkskin")?.naturalArmorBonus,
    ).toBe(3);

    // 3) Dino se afasta para 30 pés (x: 9, y: 4) — como TODOS esses buffs no Dino foram alvo direto ou toque pessoal (sem `sharedFromOwnerId`), TODOS conservam duração intacta!
    battle.dino.position = { x: 9, y: 4 };
    const afterFar = sweepSharedSpellsAndReconcileConHp({
      state: battle.state,
      companion: battle.dino,
      companionTracking: step.companionConReconciliation.tracking,
    });
    expect(afterFar.expiredSharedEffects).toHaveLength(0);
    expect(afterFar.companionConReconciliation.hpDelta).toBe(0);
    expect(battle.dino.maxHp).toBe(51);
    expect(battle.dino.activeEffects?.map((e) => e.effectSpecId).sort()).toEqual([
      "spell:barkskin",
      "spell:bears-endurance",
      "spell:bulls-strength",
      "spell:longstrider",
    ]);
  });
});
