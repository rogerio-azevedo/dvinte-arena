import { describe, expect, it } from "vitest";
import { getSpellShard } from "@/lib/data/compendium/shards";
import {
  ALL_RUNTIME_SPELL_IDS,
  P1A_SPELL_IDS,
  P1B_SPELL_IDS,
  P2_SPELL_IDS,
  getSpellExecutionRoute,
} from "../runtime-contract";
import { P6_DEFENSE_RUNTIME_SPELL_IDS } from "./types";
import { DIVINE_WORD_SPELL_IDS } from "../r4-divine-words";
import { R1_ALL_SPELL_IDS } from "../r1-utility";
import { R2_SPELL_IDS } from "../r2-damage";
import {
  P6_DEFENSE_CONTRACT_VERSION,
  P6_DEFENSE_EXCLUDED_CANDIDATES,
  P6_DEFENSE_INTEGRATION_STATUS,
  P6_DEFENSE_PIPELINE_RACCORD,
  P6_DEFENSE_SPECS,
  P6_DEFENSE_SPELL_IDS,
  P6_DEFENSE_SRD_COMMIT,
  buildSpellImmunityCatalogIndex,
  canonicalizeP6DefenseSpellId,
  computeP6DefenseDuration,
  computeP6DefenseRangeFeet,
  computeProtectionFromArrowsPool,
  createAlignmentWardState,
  createEntropicShieldState,
  createGlobeOfInvulnerabilityState,
  createGreaterSpellImmunityState,
  createMindBlankState,
  createProtectionFromArrowsState,
  dispatchP6DefenseCommand,
  evaluateAlignmentWardBonuses,
  evaluateAlignmentWardMentalControl,
  evaluateAlignmentWardSummonedBarrier,
  evaluateEntropicShieldAttack,
  evaluateGlobeEffect,
  evaluateGreaterSpellImmunityEffect,
  evaluateMindBlankEffect,
  evaluateProtectionFromArrowsHit,
  getP6CostBlockedDefenseAudit,
  getP6DefenseSpec,
  greaterSpellImmunityMaxCount,
  isP6DefenseSpellId,
  markAlignmentWardBrokenAgainst,
  validateGreaterSpellImmunitySelection,
  validateP6DefenseCastEligibility,
  type SpellImmunityCatalogEntry,
} from "./index";

const REAL_SPELL_SHARD = getSpellShard();
const REAL_SHARD_BY_ID = new Map(REAL_SPELL_SHARD.map((s) => [s.id, s]));

const REAL_IMMUNITY_INDEX = buildSpellImmunityCatalogIndex(
  REAL_SPELL_SHARD.map((s): SpellImmunityCatalogEntry => {
    const circles = Object.values(s.levelsByList);
    return {
      id: s.id,
      namePt: s.namePt,
      minCircle: circles.length > 0 ? Math.min(...circles) : 99,
      allowsSpellResistance: Boolean(s.spellResistance?.applies),
    };
  }),
);

describe("P6-DEFESA — Auditoria SRD local, governança e ausência de duplicação", () => {
  it("mantém exatamente 12 IDs inéditos dentro do corte 8–12 e zero sobreposição com P0/P1/P2/R1/R2/R4/P5", () => {
    expect(P6_DEFENSE_SPELL_IDS).toHaveLength(12);
    expect(new Set(P6_DEFENSE_SPELL_IDS).size).toBe(12);

    const p6DefenseRuntimeSet = new Set<string>(P6_DEFENSE_RUNTIME_SPELL_IDS);
    const existingForbidden = new Set<string>([
      ...ALL_RUNTIME_SPELL_IDS.filter((id) => !p6DefenseRuntimeSet.has(id)),
      ...P1A_SPELL_IDS,
      ...P1B_SPELL_IDS,
      ...P2_SPELL_IDS,
      ...R1_ALL_SPELL_IDS,
      ...R2_SPELL_IDS,
      ...DIVINE_WORD_SPELL_IDS,
      "raise-dead",
      "resurrection",
      "true-resurrection",
    ]);

    for (const id of P6_DEFENSE_SPELL_IDS) {
      expect(existingForbidden.has(id)).toBe(false);
    }

    // 10 IDs integrados em runtime via `spell-effects`; 2 Globes permanecem em `reference-only` até ledger `castSequence`/Heighten.
    for (const id of P6_DEFENSE_RUNTIME_SPELL_IDS) {
      expect(getSpellExecutionRoute(id)).toBe("spell-effects");
    }
    expect(getSpellExecutionRoute("globe-of-invulnerability-lesser")).toBe("reference-only");
    expect(getSpellExecutionRoute("globe-of-invulnerability")).toBe("reference-only");
  });

  it("confirma governança pura sem registro no motor nem promoção de badges e raccord completo", () => {
    expect(P6_DEFENSE_INTEGRATION_STATUS.contractVersion).toBe(P6_DEFENSE_CONTRACT_VERSION);
    expect(P6_DEFENSE_INTEGRATION_STATUS.runtimeRegistered).toBe(false);
    expect(P6_DEFENSE_INTEGRATION_STATUS.catalogPromoted).toBe(false);
    expect(P6_DEFENSE_INTEGRATION_STATUS.persistsStateDirectly).toBe(false);
    expect(P6_DEFENSE_INTEGRATION_STATUS.modifiesSharedPipelineFiles).toBe(false);

    const raccordIds = P6_DEFENSE_PIPELINE_RACCORD.flatMap((entry) => entry.spellIds);
    expect(new Set(raccordIds)).toEqual(new Set(P6_DEFENSE_SPELL_IDS));
  });

  it("valida campo a campo todas as 12 specs contra lib/data/compendium/generated/spells.json", () => {
    for (const id of P6_DEFENSE_SPELL_IDS) {
      const shard = REAL_SHARD_BY_ID.get(id);
      const spec = getP6DefenseSpec(id);
      expect(shard, `ID ausente no shard local: ${id}`).toBeDefined();
      expect(shard!.support).toBe("reference");
      expect(shard!.school).toBe("abjuration");
      expect(shard!.source.commit).toBe(P6_DEFENSE_SRD_COMMIT);
      expect(spec.school).toBe(shard!.school);
      expect([...spec.descriptors]).toEqual([...shard!.descriptors]);
      expect(spec.levelsByList).toEqual(shard!.levelsByList);
      expect(spec.components.materialCostGp).toBe(0);
      expect(spec.components.focusCostGp).toBe(0);
      expect(spec.components.xpCost).toBe(false);
      expect(spec.honestCatalogSupport).toBe("reference");
      expect(spec.save.type).toBe(shard!.savingThrow.save);
      expect(spec.spellResistanceOnCast.applies).toBe(shard!.spellResistance.applies);

      if (id === "globe-of-invulnerability") {
        // Confirma deriva real do parser no shard local e correção fiel ao SRD 3.5 literal
        expect(shard!.range.kind).toBe("special");
        expect(shard!.duration.kind).toBe("special");
        expect(spec.rangeSpec).toEqual({ kind: "fixed", baseFeet: 10 });
        expect(spec.durationKind).toBe("rounds-per-level");
        expect(spec.components.material).toBe(true);
        expect(spec.srdSource.localShardDriftNotePt).toBeTruthy();
      } else {
        expect(spec.rangeSpec.kind).toBe(shard!.range.kind);
        expect(spec.components.verbal).toBe(shard!.components.verbal);
        expect(spec.components.somatic).toBe(shard!.components.somatic);
        expect(spec.components.material).toBe(shard!.components.material);
        expect(spec.components.focus).toBe(shard!.components.focus);
        expect(spec.components.divineFocus).toBe(shard!.components.divineFocus);
      }
    }
  });

  it("audita e exclui corretamente spell-immunity (P1A), protection-from-spells (custo bloqueado) e endure-elements (fora do corte)", () => {
    expect(P1A_SPELL_IDS).toContain("spell-immunity");
    expect(P6_DEFENSE_EXCLUDED_CANDIDATES["spell-immunity"].exclusionCategory).toBe("duplicate-p1a");

    const pfsShard = REAL_SHARD_BY_ID.get("protection-from-spells");
    expect(pfsShard?.descriptionEn).toContain("500 gp");
    expect(pfsShard?.descriptionEn).toContain("1,000 gp");
    const costAudit = getP6CostBlockedDefenseAudit("protection-from-spells");
    expect(costAudit?.exclusionCategory).toBe("mandatory-cost-blocked");
    expect(costAudit?.mandatoryCost?.materialCostGp).toBe(500);
    expect(costAudit?.mandatoryCost?.focusCostGpPerTarget).toBe(1000);

    expect(P6_DEFENSE_EXCLUDED_CANDIDATES["endure-elements"].exclusionCategory).toBe(
      "deferred-exploration-non-combat",
    );
    expect(isP6DefenseSpellId("spell-immunity")).toBe(false);
    expect(isP6DefenseSpellId("protection-from-spells")).toBe(false);
    expect(isP6DefenseSpellId("endure-elements")).toBe(false);
    expect(canonicalizeP6DefenseSpellId("Mente em Branco")).toBe("mind-blank");
    expect(canonicalizeP6DefenseSpellId("Escudo Entrópico")).toBe("entropic-shield");
  });
});

describe("P6-DEFESA — Elegibilidade de conjuração, alcance, duração, metamagia e alinhamento", () => {
  it("calcula alcance e duração conforme SRD 3.5 e respeita elegibilidade de Estender / Persistente", () => {
    expect(computeP6DefenseRangeFeet("entropic-shield", 12)).toBe(0);
    expect(computeP6DefenseRangeFeet("protection-from-arrows", 12)).toBe(5);
    expect(computeP6DefenseRangeFeet("mind-blank", 15)).toBe(60); // 25 + 5 * floor(15/2)
    expect(computeP6DefenseRangeFeet("mind-blank", 20)).toBe(75);
    expect(computeP6DefenseRangeFeet("globe-of-invulnerability-lesser", 12)).toBe(10);
    expect(computeP6DefenseRangeFeet("globe-of-invulnerability", 12)).toBe(10);

    const pfaExtended = computeP6DefenseDuration("protection-from-arrows", 10, { extendSpell: true });
    expect(pfaExtended.seconds).toBe(20 * 3600);
    expect(pfaExtended.warningPt).toContain("NÃO é multiplicada");

    const entropicPersist = computeP6DefenseDuration("entropic-shield", 7, { persistentSpell: true });
    expect(entropicPersist.persistent).toBe(true);
    expect(entropicPersist.seconds).toBe(86_400);
    expect(entropicPersist.rounds).toBe(14_400);

    const mindBlankExtended = computeP6DefenseDuration("mind-blank", 15, { extendSpell: true });
    expect(mindBlankExtended.seconds).toBe(48 * 3600);
  });

  it("impõe restrição de lista/círculo, alvo Pessoal, alcance e alinhamento de Clérigo/Divindade", () => {
    // Paladino tem Protection from Chaos, mas NÃO Protection from Good nem Protection from Law
    const palChaos = validateP6DefenseCastEligibility({
      spellId: "protection-from-chaos",
      casterClassList: "paladin",
      preparedOrSlotCircle: 1,
      casterLevel: 6,
      casterActorId: "pal-1",
      targetActorId: "pal-1",
    });
    expect(palChaos.status).toBe("eligible");

    const palGood = validateP6DefenseCastEligibility({
      spellId: "protection-from-good",
      casterClassList: "paladin",
      preparedOrSlotCircle: 1,
      casterLevel: 6,
      casterActorId: "pal-1",
    });
    expect(palGood.status).toBe("ineligible");
    if (palGood.status === "ineligible") expect(palGood.code).toBe("spell-not-on-list");

    // Assassino pode conjurar Magic Circle Against Good no 3º círculo (SRD local)
    const assnMcg = validateP6DefenseCastEligibility({
      spellId: "magic-circle-against-good",
      casterClassList: "assassin",
      preparedOrSlotCircle: 3,
      casterLevel: 8,
      casterActorId: "assn-1",
      targetActorId: "assn-1",
    });
    expect(assnMcg.status).toBe("eligible");

    // Clérigo Caótico bloqueado em [lawful]; Clérigo Neutro com divindade Boa bloqueado em [evil]
    const clericOpposed = validateP6DefenseCastEligibility({
      spellId: "protection-from-chaos",
      casterClassList: "cleric",
      preparedOrSlotCircle: 1,
      casterLevel: 5,
      casterActorId: "clr-1",
      casterAlignment: "CN",
      deityAlignment: "CN",
    });
    expect(clericOpposed.status).toBe("ineligible");
    if (clericOpposed.status === "ineligible") expect(clericOpposed.code).toBe("cleric-alignment-opposed");

    const deityOpposed = validateP6DefenseCastEligibility({
      spellId: "magic-circle-against-good",
      casterClassList: "cleric",
      preparedOrSlotCircle: 3,
      casterLevel: 7,
      casterActorId: "clr-2",
      casterAlignment: "N",
      deityAlignment: "NB",
    });
    expect(deityOpposed.status).toBe("ineligible");
    if (deityOpposed.status === "ineligible") expect(deityOpposed.code).toBe("deity-alignment-opposed");

    // Clérigo sem alinhamento informado -> bloqueio explícito por estado ausente
    const clericMissing = validateP6DefenseCastEligibility({
      spellId: "protection-from-law",
      casterClassList: "cleric",
      preparedOrSlotCircle: 1,
      casterLevel: 5,
      casterActorId: "clr-3",
      casterAlignment: "unknown",
    });
    expect(clericMissing.status).toBe("blocked-missing-state");

    // Mago LB pode conjurar Protection from Good (restrição de descritor não bloqueia Mago/Feiticeiro)
    const wizardAllowed = validateP6DefenseCastEligibility({
      spellId: "protection-from-good",
      casterClassList: "wizard",
      preparedOrSlotCircle: 1,
      casterLevel: 5,
      casterActorId: "wiz-1",
      casterAlignment: "LB",
    });
    expect(wizardAllowed.status).toBe("eligible");

    // Entropic Shield Pessoal recusa outro alvo e aceita Persistent; Mind Blank recusa Persistent
    const entropicAlly = validateP6DefenseCastEligibility({
      spellId: "entropic-shield",
      casterClassList: "cleric",
      preparedOrSlotCircle: 1,
      casterLevel: 5,
      casterActorId: "clr-1",
      targetActorId: "ally-1",
    });
    expect(entropicAlly.status).toBe("ineligible");
    if (entropicAlly.status === "ineligible") expect(entropicAlly.code).toBe("personal-target-only");

    const mindBlankPersist = validateP6DefenseCastEligibility({
      spellId: "mind-blank",
      casterClassList: "wizard",
      preparedOrSlotCircle: 8,
      casterLevel: 15,
      casterActorId: "wiz-1",
      persistentSpell: true,
    });
    expect(mindBlankPersist.status).toBe("ineligible");
    if (mindBlankPersist.status === "ineligible") expect(mindBlankPersist.code).toBe("metamagic-ineligible");

    // Distância ausente em alvo distinto de Toque ou Curto -> bloqueio explícito
    const missingDist = validateP6DefenseCastEligibility({
      spellId: "mind-blank",
      casterClassList: "wizard",
      preparedOrSlotCircle: 8,
      casterLevel: 15,
      casterActorId: "wiz-1",
      targetActorId: "ally-1",
    });
    expect(missingDist.status).toBe("blocked-missing-state");

    const outOfRange = validateP6DefenseCastEligibility({
      spellId: "magic-circle-against-chaos",
      casterClassList: "wizard",
      preparedOrSlotCircle: 3,
      casterLevel: 7,
      casterActorId: "wiz-1",
      targetActorId: "ally-1",
      distanceToTargetFeet: 10,
    });
    expect(outOfRange.status).toBe("ineligible");
    if (outOfRange.status === "ineligible") expect(outOfRange.code).toBe("out-of-range");
  });
});

describe("P6-DEFESA — Protection From Arrows (RD 10/mágico à distância vs RM e sobreposição)", () => {
  it("escala reserva 10/NC até teto 100, não concede bypass ofensivo e descarrega no esgotamento", () => {
    expect(computeProtectionFromArrowsPool(3)).toBe(30);
    expect(computeProtectionFromArrowsPool(10)).toBe(100);
    expect(computeProtectionFromArrowsPool(18)).toBe(100);

    const s0 = createProtectionFromArrowsState(2); // reserva 20
    expect(s0.maxAbsorption).toBe(20);
    expect(s0.grantsDrBypassOnOwnAttacks).toBe(false);

    // 1º tiro: flecha mundana 14 dano -> previne 10, sofre 4, restam 10
    const r1 = evaluateProtectionFromArrowsHit({
      state: s0,
      rawDamage: 14,
      attackKind: "ranged-weapon",
      isMagicalWeapon: false,
    });
    expect(r1.status).toBe("resolved");
    if (r1.status !== "resolved") return;
    expect(r1.applied).toBe(true);
    expect(r1.damagePreventedBySpell).toBe(10);
    expect(r1.effectiveDamageTaken).toBe(4);
    expect(r1.nextState.remainingAbsorption).toBe(10);
    expect(r1.nextState.discharged).toBe(false);

    // 2º tiro: flecha mundana 6 dano -> previne 6, sofre 0, restam 4
    const r2 = evaluateProtectionFromArrowsHit({
      state: r1.nextState,
      rawDamage: 6,
      attackKind: "ranged-weapon",
      isMagicalWeapon: false,
    });
    if (r2.status !== "resolved") throw new Error("expected resolved");
    expect(r2.damagePreventedBySpell).toBe(6);
    expect(r2.effectiveDamageTaken).toBe(0);
    expect(r2.nextState.remainingAbsorption).toBe(4);

    // 3º tiro: flecha mundana 9 dano -> previne só os 4 restantes, sofre 5 e DESCARREGA
    const r3 = evaluateProtectionFromArrowsHit({
      state: r2.nextState,
      rawDamage: 9,
      attackKind: "ranged-weapon",
      isMagicalWeapon: false,
    });
    if (r3.status !== "resolved") throw new Error("expected resolved");
    expect(r3.damagePreventedBySpell).toBe(4);
    expect(r3.effectiveDamageTaken).toBe(5);
    expect(r3.nextState.remainingAbsorption).toBe(0);
    expect(r3.nextState.discharged).toBe(true);
    expect(r3.nextState.active).toBe(false);

    // 4º tiro após descarga -> 0 prevenido
    const r4 = evaluateProtectionFromArrowsHit({
      state: r3.nextState,
      rawDamage: 8,
      attackKind: "ranged-weapon",
      isMagicalWeapon: false,
    });
    if (r4.status !== "resolved") throw new Error("expected resolved");
    expect(r4.applied).toBe(false);
    expect(r4.effectiveDamageTaken).toBe(8);
  });

  it("rejeita flechas mágicas, corpo a corpo e raios/magias sem drenar a reserva", () => {
    const state = createProtectionFromArrowsState(5);

    for (const scenario of [
      { attackKind: "ranged-weapon" as const, isMagicalWeapon: true as const },
      { attackKind: "melee-weapon" as const, isMagicalWeapon: false as const },
      { attackKind: "natural-melee" as const, isMagicalWeapon: false as const },
      { attackKind: "ranged-touch-spell" as const, isMagicalWeapon: false as const },
      { attackKind: "spell-no-attack-roll" as const, isMagicalWeapon: false as const },
    ]) {
      const res = evaluateProtectionFromArrowsHit({
        state,
        rawDamage: 12,
        ...scenario,
      });
      expect(res.status).toBe("resolved");
      if (res.status !== "resolved") continue;
      expect(res.applied).toBe(false);
      expect(res.damagePreventedBySpell).toBe(0);
      expect(res.effectiveDamageTaken).toBe(12);
      expect(res.nextState.remainingAbsorption).toBe(50);
    }
  });

  it("respeita sobreposição de RD sem empilhar e preserva reserva quando outra RD permanente iguala/supera", () => {
    const state = createProtectionFromArrowsState(5);

    // RD 15/adamante permanente não superada por flecha comum vence -> reserva 50 intacta
    const betterOther = evaluateProtectionFromArrowsHit({
      state,
      rawDamage: 18,
      attackKind: "ranged-weapon",
      isMagicalWeapon: false,
      otherActiveDrs: [{ sourceLabel: "RD 15/adamante", amount: 15, bypassedByThisHit: false }],
    });
    if (betterOther.status !== "resolved") throw new Error("expected resolved");
    expect(betterOther.applied).toBe(false);
    expect(betterOther.damagePreventedByOtherDr).toBe(15);
    expect(betterOther.effectiveDamageTaken).toBe(3);
    expect(betterOther.nextState.remainingAbsorption).toBe(50);

    // Empate 10 vs 10 com RD permanente (sem reserva finita) -> preserva reserva
    const tiePermanent = evaluateProtectionFromArrowsHit({
      state,
      rawDamage: 12,
      attackKind: "ranged-weapon",
      isMagicalWeapon: false,
      otherActiveDrs: [{ sourceLabel: "RD 10/prata", amount: 10, bypassedByThisHit: false }],
    });
    if (tiePermanent.status !== "resolved") throw new Error("expected resolved");
    expect(tiePermanent.applied).toBe(false);
    expect(tiePermanent.damagePreventedByOtherDr).toBe(10);
    expect(tiePermanent.nextState.remainingAbsorption).toBe(50);

    // RD 5/prata menor -> Protection from Arrows 10/mágico vence sem somar (previne 10, não 15!)
    const weakerOther = evaluateProtectionFromArrowsHit({
      state,
      rawDamage: 18,
      attackKind: "ranged-weapon",
      isMagicalWeapon: false,
      otherActiveDrs: [{ sourceLabel: "RD 5/prata", amount: 5, bypassedByThisHit: false }],
    });
    if (weakerOther.status !== "resolved") throw new Error("expected resolved");
    expect(weakerOther.applied).toBe(true);
    expect(weakerOther.damagePreventedBySpell).toBe(10);
    expect(weakerOther.damagePreventedByOtherDr).toBe(0);
    expect(weakerOther.effectiveDamageTaken).toBe(8);
    expect(weakerOther.nextState.remainingAbsorption).toBe(40);
  });

  it("bloqueia explicitamente quando attackKind, isMagicalWeapon ou bypass de outra RD são desconhecidos", () => {
    const state = createProtectionFromArrowsState(5);

    const b1 = evaluateProtectionFromArrowsHit({
      state,
      rawDamage: 10,
      attackKind: "unknown",
      isMagicalWeapon: false,
    });
    expect(b1.status).toBe("blocked-missing-state");

    const b2 = evaluateProtectionFromArrowsHit({
      state,
      rawDamage: 10,
      attackKind: "ranged-weapon",
      isMagicalWeapon: "unknown",
    });
    expect(b2.status).toBe("blocked-missing-state");

    const b3 = evaluateProtectionFromArrowsHit({
      state,
      rawDamage: 10,
      attackKind: "ranged-weapon",
      isMagicalWeapon: false,
      otherActiveDrs: [{ sourceLabel: "RD 10/prata", amount: 10, bypassedByThisHit: "unknown" }],
    });
    expect(b3.status).toBe("blocked-missing-state");

    // Campo Antimagia suprime sem drenar a reserva
    const amf = evaluateProtectionFromArrowsHit({
      state,
      rawDamage: 12,
      attackKind: "ranged-weapon",
      isMagicalWeapon: false,
      suppressedByAntimagic: true,
    });
    if (amf.status !== "resolved") throw new Error("expected resolved");
    expect(amf.applied).toBe(false);
    expect(amf.effectiveDamageTaken).toBe(12);
    expect(amf.nextState.remainingAbsorption).toBe(50);

    // Outra RD 15/prata superada por flecha de prata -> Protection from Arrows 10/mágico atua normalmente
    const bypassedOther = evaluateProtectionFromArrowsHit({
      state,
      rawDamage: 14,
      attackKind: "ranged-weapon",
      isMagicalWeapon: false,
      otherActiveDrs: [{ sourceLabel: "RD 15/prata", amount: 15, bypassedByThisHit: true }],
    });
    if (bypassedOther.status !== "resolved") throw new Error("expected resolved");
    expect(bypassedOther.applied).toBe(true);
    expect(bypassedOther.damagePreventedBySpell).toBe(10);
    expect(bypassedOther.effectiveDamageTaken).toBe(4);
    expect(bypassedOther.nextState.remainingAbsorption).toBe(40);
  });
});

describe("P6-DEFESA — Entropic Shield (20% abjuração em ataques à distância com jogada de ataque)", () => {
  it("aplica 20% a flechas/raios/toque à distância e ignora corpo a corpo e efeitos sem jogada de ataque", () => {
    const state = createEntropicShieldState("clr-1", 6);

    const ray = evaluateEntropicShieldAttack({
      state,
      attackDistanceKind: "ranged",
      requiresAttackRoll: true,
    });
    expect(ray.status).toBe("resolved");
    if (ray.status === "resolved") {
      expect(ray.entropicShieldApplies).toBe(true);
      expect(ray.effectiveMissChancePercent).toBe(20);
      expect(ray.stacked).toBe(false);
    }

    const melee = evaluateEntropicShieldAttack({
      state,
      attackDistanceKind: "melee",
      requiresAttackRoll: true,
    });
    if (melee.status !== "resolved") throw new Error("expected resolved");
    expect(melee.entropicShieldApplies).toBe(false);
    expect(melee.effectiveMissChancePercent).toBe(0);

    const magicMissile = evaluateEntropicShieldAttack({
      state,
      attackDistanceKind: "ranged",
      requiresAttackRoll: false,
    });
    if (magicMissile.status !== "resolved") throw new Error("expected resolved");
    expect(magicMissile.entropicShieldApplies).toBe(false);
    expect(magicMissile.effectiveMissChancePercent).toBe(0);
  });

  it("NÃO acumula com Nublar/Deslocamento, mas persiste 20% sob Visão da Verdade/Visão às Cegas", () => {
    const state = createEntropicShieldState("clr-1", 8);
    const displacement = {
      sourceLabel: "Deslocamento (50%)",
      percent: 50 as const,
      isIllusion: true,
      negatedByTrueSeeing: true,
      negatedBySeeInvisibility: false,
      negatedByBlindsight: true,
    };
    const blur = {
      sourceLabel: "Nublar (20%)",
      percent: 20 as const,
      isIllusion: true,
      negatedByTrueSeeing: true,
      negatedBySeeInvisibility: false,
      negatedByBlindsight: true,
    };

    // Sem Visão da Verdade: Deslocamento 50% vence sem somar (nunca 70%)
    const vsNormal = evaluateEntropicShieldAttack({
      state,
      attackDistanceKind: "ranged",
      requiresAttackRoll: true,
      otherConcealmentSources: [displacement],
    });
    if (vsNormal.status !== "resolved") throw new Error("expected resolved");
    expect(vsNormal.effectiveMissChancePercent).toBe(50);
    expect(vsNormal.winningSourceLabel).toBe("Deslocamento (50%)");

    // Com Nublar 20%: nunca soma para 40%
    const vsBlur = evaluateEntropicShieldAttack({
      state,
      attackDistanceKind: "ranged",
      requiresAttackRoll: true,
      otherConcealmentSources: [blur],
    });
    if (vsBlur.status !== "resolved") throw new Error("expected resolved");
    expect(vsBlur.effectiveMissChancePercent).toBe(20);

    // Com Visão da Verdade: Deslocamento (ilusão) cai para 0%, mas Entropic Shield (abjuração) mantém 20%!
    const vsTrueSeeing = evaluateEntropicShieldAttack({
      state,
      attackDistanceKind: "ranged",
      requiresAttackRoll: true,
      attackerHasTrueSeeing: true,
      attackerHasSeeInvisibility: true,
      attackerHasBlindsight: true,
      otherConcealmentSources: [displacement],
    });
    if (vsTrueSeeing.status !== "resolved") throw new Error("expected resolved");
    expect(vsTrueSeeing.entropicShieldApplies).toBe(true);
    expect(vsTrueSeeing.effectiveMissChancePercent).toBe(20);
    expect(vsTrueSeeing.winningSourceLabel).toBe("Entropic Shield (20%)");

    // Campo Antimagia suprime Entropic Shield
    const vsAmf = evaluateEntropicShieldAttack({
      state,
      attackDistanceKind: "ranged",
      requiresAttackRoll: true,
      suppressedByAntimagic: true,
    });
    if (vsAmf.status !== "resolved") throw new Error("expected resolved");
    expect(vsAmf.effectiveMissChancePercent).toBe(0);
  });

  it("bloqueia explicitamente se distância ou exigência de jogada de ataque forem desconhecidas", () => {
    const state = createEntropicShieldState("clr-1", 5);
    const blocked = evaluateEntropicShieldAttack({
      state,
      attackDistanceKind: "unknown",
      requiresAttackRoll: "unknown",
    });
    expect(blocked.status).toBe("blocked-missing-state");
    if (blocked.status === "blocked-missing-state") {
      expect(blocked.missingStateKeys).toEqual(["attackDistanceKind", "requiresAttackRoll"]);
    }
  });
});

describe("P6-DEFESA — Proteção e Círculo Mágico contra Caos / Bem / Ordem (6 magias)", () => {
  it("diferencia alvo único (Proteção) de emanação 10 pés (Círculo Mágico), degrada sujeito > 20 pés e bloqueia modo invertido", () => {
    const protChaos = createAlignmentWardState({
      spellId: "protection-from-chaos",
      subjectActorId: "hero-1",
      casterLevel: 6,
    });
    if (protChaos.status !== "created") throw new Error("expected created");
    expect(protChaos.state.mode).toBe("single-target");

    // Aliado adjacente NÃO recebe proteção de alvo único
    const adjProt = evaluateAlignmentWardBonuses({
      ward: protChaos.state,
      beneficiaryActorId: "ally-1",
      distanceToSubjectFeet: 5,
      hasLineOfEffect: true,
      attackerAlignment: "CM",
    });
    if (adjProt.status !== "resolved") throw new Error("expected resolved");
    expect(adjProt.beneficiaryCovered).toBe(false);
    expect(adjProt.deflectionBonusGranted).toBe(0);

    // Círculo Mágico cobre aliado a 10 pés com LoE, mas NÃO a 15 pés ou sem LoE
    const circleGood = createAlignmentWardState({
      spellId: "magic-circle-against-good",
      subjectActorId: "villain-1",
      casterLevel: 8,
    });
    if (circleGood.status !== "created") throw new Error("expected created");
    expect(circleGood.state.mode).toBe("outward-emanation");
    expect(circleGood.state.radiusFeet).toBe(10);

    const allyInside = evaluateAlignmentWardBonuses({
      ward: circleGood.state,
      beneficiaryActorId: "minion-1",
      distanceToSubjectFeet: 10,
      hasLineOfEffect: true,
      attackerAlignment: "LB",
      existingDeflectionBonus: 1,
      existingResistanceBonus: 3,
    });
    if (allyInside.status !== "resolved") throw new Error("expected resolved");
    expect(allyInside.beneficiaryCovered).toBe(true);
    expect(allyInside.deflectionBonusGranted).toBe(2);
    expect(allyInside.deflectionNetDelta).toBe(1); // +2 sobre +1 = +1 líquido (sem empilhar)
    expect(allyInside.resistanceBonusGranted).toBe(2);
    expect(allyInside.resistanceNetDelta).toBe(0); // +2 sobre +3 = +0 líquido

    const allyNoLoe = evaluateAlignmentWardBonuses({
      ward: circleGood.state,
      beneficiaryActorId: "minion-1",
      distanceToSubjectFeet: 5,
      hasLineOfEffect: false,
      attackerAlignment: "LB",
    });
    if (allyNoLoe.status !== "resolved") throw new Error("expected resolved");
    expect(allyNoLoe.beneficiaryCovered).toBe(false);

    // Sujeito Colossal (30 pés > 20 pés de diâmetro) degrada Círculo Mágico para alvo único
    const colossalCircle = createAlignmentWardState({
      spellId: "magic-circle-against-law",
      subjectActorId: "titan-1",
      casterLevel: 12,
      subjectFootprintFeet: 30,
    });
    if (colossalCircle.status !== "created") throw new Error("expected created");
    expect(colossalCircle.state.mode).toBe("single-target");
    expect(colossalCircle.state.degradedFromLargeSubject).toBe(true);

    // Modo invertido (armadilha planar binding) bloqueado explicitamente em todos os 3 círculos
    for (const id of [
      "magic-circle-against-chaos",
      "magic-circle-against-good",
      "magic-circle-against-law",
    ] as const) {
      const inward = createAlignmentWardState({
        spellId: id,
        subjectActorId: "caster-1",
        casterLevel: 9,
        circleMode: "inward",
      });
      expect(inward.status).toBe("blocked-missing-state");
      if (inward.status === "blocked-missing-state") {
        expect(inward.missingStateKeys).toContain("planarBindingTrapState");
        expect(inward.missingStateKeys).toContain("spellcraftDc20DiagramState");
      }
    }
  });

  it("aplica subtipo de alinhamento, não empilha bônus, suprime controle mental independente de tendência e separa nova vs prévia possessão", () => {
    const protLaw = createAlignmentWardState({
      spellId: "protection-from-law",
      subjectActorId: "hero-1",
      casterLevel: 7,
    });
    if (protLaw.status !== "created") throw new Error("expected created");

    // Criatura Neutra mas com subtipo [lawful] ativa o bônus contra Ordem
    const subtypeHit = evaluateAlignmentWardBonuses({
      ward: protLaw.state,
      beneficiaryActorId: "hero-1",
      attackerAlignment: "N",
      attackerAlignmentSubtypes: ["lawful"],
      existingDeflectionBonus: 2, // já tem Proteção contra o Mal ou Anel +2 -> delta 0
    });
    if (subtypeHit.status !== "resolved") throw new Error("expected resolved");
    expect(subtypeHit.attackerMatchesOpposedPole).toBe(true);
    expect(subtypeHit.deflectionNetDelta).toBe(0);
    expect(subtypeHit.resistanceNetDelta).toBe(2);

    // Função 2: suprime Dominar Pessoa mesmo se o controlador for Caótico (mesma tendência do descritor!)
    const dominate = evaluateAlignmentWardMentalControl({
      ward: protLaw.state,
      beneficiaryActorId: "hero-1",
      effectKind: "ongoing-compulsion-control",
      controllerAlignment: "CB",
    });
    if (dominate.status !== "resolved") throw new Error("expected resolved");
    expect(dominate.outcome).toBe("suppressed-ongoing-control");
    expect(dominate.dispelled).toBe(false);
    expect(dominate.appliesRegardlessOfControllerAlignment).toBe(true);

    // Possessão nova é bloqueada; possessão pré-existente NÃO é expulsa; medo não é suprimido
    const newPoss = evaluateAlignmentWardMentalControl({
      ward: protLaw.state,
      beneficiaryActorId: "hero-1",
      effectKind: "possession",
      alreadyPossessingBeforeWardCast: false,
    });
    if (newPoss.status !== "resolved") throw new Error("expected resolved");
    expect(newPoss.outcome).toBe("blocked-new-possession");

    const oldPoss = evaluateAlignmentWardMentalControl({
      ward: protLaw.state,
      beneficiaryActorId: "hero-1",
      effectKind: "possession",
      alreadyPossessingBeforeWardCast: true,
    });
    if (oldPoss.status !== "resolved") throw new Error("expected resolved");
    expect(oldPoss.outcome).toBe("not-expelled-preexisting-possession");

    const fear = evaluateAlignmentWardMentalControl({
      ward: protLaw.state,
      beneficiaryActorId: "hero-1",
      effectKind: "other-mind-affecting",
    });
    if (fear.status !== "resolved") throw new Error("expected resolved");
    expect(fear.outcome).toBe("unaffected-not-mental-control");
  });

  it("impõe barreira contra invocadas com RM obrigatória, quebra por ataque e bloqueios de estado ausente", () => {
    const circleChaos = createAlignmentWardState({
      spellId: "magic-circle-against-chaos",
      subjectActorId: "pal-1",
      casterLevel: 10,
    });
    if (circleChaos.status !== "created") throw new Error("expected created");

    // Demônio invocado (CM) com RM 20: sem rolagem de NC -> bloqueia estado ausente
    const pendingSr = evaluateAlignmentWardSummonedBarrier({
      ward: circleChaos.state,
      beneficiaryActorId: "pal-1",
      attackerActorId: "demon-1",
      attackerOriginKind: "summoned",
      attackerAlignment: "CM",
      requiresBodilyContactOrAreaEntry: true,
      attackerSpellResistance: 20,
    });
    expect(pendingSr.status).toBe("blocked-missing-state");
    if (pendingSr.status === "blocked-missing-state") {
      expect(pendingSr.missingStateKeys).toEqual(["casterSrCheckTotal"]);
    }

    // Teste de NC 19 vs RM 20 -> demônio supera barreira!
    const srBypass = evaluateAlignmentWardSummonedBarrier({
      ward: circleChaos.state,
      beneficiaryActorId: "pal-1",
      attackerActorId: "demon-1",
      attackerOriginKind: "summoned",
      attackerAlignment: "CM",
      requiresBodilyContactOrAreaEntry: true,
      attackerSpellResistance: 20,
      casterSrCheckTotal: 19,
    });
    if (srBypass.status !== "resolved") throw new Error("expected resolved");
    expect(srBypass.blocked).toBe(false);
    expect(srBypass.reasonCode).toBe("bypassed-by-sr");

    // Teste de NC 20 vs RM 20 -> barreira segura!
    const srHeld = evaluateAlignmentWardSummonedBarrier({
      ward: circleChaos.state,
      beneficiaryActorId: "pal-1",
      attackerActorId: "demon-1",
      attackerOriginKind: "summoned",
      attackerAlignment: "CM",
      requiresBodilyContactOrAreaEntry: true,
      attackerSpellResistance: 20,
      casterSrCheckTotal: 20,
    });
    if (srHeld.status !== "resolved") throw new Error("expected resolved");
    expect(srHeld.blocked).toBe(true);
    expect(srHeld.reasonCode).toBe("blocked-summoned-area-entry");

    // Após o protegido atacar demon-1, a barreira se quebra contra demon-1
    const brokenWard = markAlignmentWardBrokenAgainst(circleChaos.state, "demon-1");
    const afterBreak = evaluateAlignmentWardSummonedBarrier({
      ward: brokenWard,
      beneficiaryActorId: "pal-1",
      attackerActorId: "demon-1",
      attackerOriginKind: "summoned",
      attackerAlignment: "CM",
      requiresBodilyContactOrAreaEntry: true,
      attackerSpellResistance: 0,
    });
    if (afterBreak.status !== "resolved") throw new Error("expected resolved");
    expect(afterBreak.blocked).toBe(false);
    expect(afterBreak.reasonCode).toBe("barrier-broken-by-warded");

    // Criatura chamada (called) ou invocada Leal (polo imune) ou Neutra (SRD literal) não é bloqueada
    const calledCreature = evaluateAlignmentWardSummonedBarrier({
      ward: circleChaos.state,
      beneficiaryActorId: "pal-1",
      attackerActorId: "balor-called",
      attackerOriginKind: "called",
      attackerAlignment: "CM",
      requiresBodilyContactOrAreaEntry: true,
      attackerSpellResistance: 0,
    });
    if (calledCreature.status !== "resolved") throw new Error("expected resolved");
    expect(calledCreature.reasonCode).toBe("not-summoned-creature");

    const lawfulSummon = evaluateAlignmentWardSummonedBarrier({
      ward: circleChaos.state,
      beneficiaryActorId: "pal-1",
      attackerActorId: "archon-1",
      attackerOriginKind: "summoned",
      attackerAlignment: "LB",
      requiresBodilyContactOrAreaEntry: true,
      attackerSpellResistance: 0,
    });
    if (lawfulSummon.status !== "resolved") throw new Error("expected resolved");
    expect(lawfulSummon.reasonCode).toBe("summoned-alignment-immune");

    const neutralSummon = evaluateAlignmentWardSummonedBarrier({
      ward: circleChaos.state,
      beneficiaryActorId: "pal-1",
      attackerActorId: "wolf-1",
      attackerOriginKind: "summoned",
      attackerAlignment: "N",
      requiresBodilyContactOrAreaEntry: true,
      attackerSpellResistance: 0,
    });
    if (neutralSummon.status !== "resolved") throw new Error("expected resolved");
    expect(neutralSummon.reasonCode).toBe("summoned-alignment-neutral-literal-srd");

    // Estado ausente: tendência do atacante desconhecida bloqueia explicitamente
    const missingAlign = evaluateAlignmentWardBonuses({
      ward: circleChaos.state,
      beneficiaryActorId: "pal-1",
      attackerAlignment: "unknown",
    });
    expect(missingAlign.status).toBe("blocked-missing-state");

    // Confirma cobertura explícita para protection-from-good e magic-circle-against-law
    const protGood = createAlignmentWardState({
      spellId: "protection-from-good",
      subjectActorId: "evil-1",
      casterLevel: 5,
    });
    if (protGood.status !== "created") throw new Error("expected created");
    const goodSummonBlocked = evaluateAlignmentWardSummonedBarrier({
      ward: protGood.state,
      beneficiaryActorId: "evil-1",
      attackerActorId: "celestial-dog",
      attackerOriginKind: "summoned",
      attackerAlignment: "NB",
      requiresBodilyContactOrAreaEntry: true,
      attackerSpellResistance: 0,
    });
    if (goodSummonBlocked.status !== "resolved") throw new Error("expected resolved");
    expect(goodSummonBlocked.blocked).toBe(true);
    expect(goodSummonBlocked.reasonCode).toBe("blocked-summoned-contact");

    const circleLaw = createAlignmentWardState({
      spellId: "magic-circle-against-law",
      subjectActorId: "anarch-1",
      casterLevel: 9,
    });
    if (circleLaw.status !== "created") throw new Error("expected created");
    const lawfulAttack = evaluateAlignmentWardBonuses({
      ward: circleLaw.state,
      beneficiaryActorId: "ally-2",
      distanceToSubjectFeet: 10,
      hasLineOfEffect: true,
      attackerAlignment: "LN",
    });
    if (lawfulAttack.status !== "resolved") throw new Error("expected resolved");
    expect(lawfulAttack.beneficiaryCovered).toBe(true);
    expect(lawfulAttack.deflectionBonusGranted).toBe(2);
    expect(lawfulAttack.resistanceBonusGranted).toBe(2);
  });
});

describe("P6-DEFESA — Spell Immunity, Greater (RM imbatível <= 8º círculo e exclusão mútua)", () => {
  it("valida seleção real contra spells.json: aceita <= 8º com RM:Sim, rejeita 9º, RM:Não, categorias e excesso por NC", () => {
    expect(greaterSpellImmunityMaxCount(3)).toBe(0);
    expect(greaterSpellImmunityMaxCount(15)).toBe(3);
    expect(greaterSpellImmunityMaxCount(16)).toBe(4);
    expect(greaterSpellImmunityMaxCount(20)).toBe(5);

    const valid = validateGreaterSpellImmunitySelection(
      ["disintegrate", "finger-of-death", "horrid-wilting", "disintegrate"],
      15,
      REAL_IMMUNITY_INDEX,
    );
    expect(valid.status).toBe("valid");
    if (valid.status === "valid") {
      expect(valid.canonicalSpellIds).toEqual(["disintegrate", "finger-of-death", "horrid-wilting"]);
      expect(valid.maxAllowedSpells).toBe(3);
    }

    // Excede teto floor(15/4) = 3
    const tooMany = validateGreaterSpellImmunitySelection(
      ["disintegrate", "finger-of-death", "horrid-wilting", "power-word-stun"],
      15,
      REAL_IMMUNITY_INDEX,
    );
    expect(tooMany.status).toBe("invalid");
    if (tooMany.status === "invalid") expect(tooMany.code).toBe("exceeds-cl-limit");

    // Rejeita 9º círculo (Chuva de Meteoros / Palavra de Poder: Matar)
    const ninth = validateGreaterSpellImmunitySelection(["meteor-swarm"], 17, REAL_IMMUNITY_INDEX);
    expect(ninth.status).toBe("invalid");
    if (ninth.status === "invalid") expect(ninth.code).toBe("exceeds-circle-8");

    // Rejeita RM: Não (Flecha Ácida, Muralha de Pedra, Dissipar Magia Maior)
    for (const noSrId of ["acid-arrow", "wall-of-stone", "dispel-magic-greater"]) {
      const noSr = validateGreaterSpellImmunitySelection([noSrId], 16, REAL_IMMUNITY_INDEX);
      expect(noSr.status).toBe("invalid");
      if (noSr.status === "invalid") expect(noSr.code).toBe("spell-does-not-allow-sr");
    }

    // Rejeita escola/domínio/descritor/grupo
    for (const cat of ["evocation", "domain:fire", "mind-affecting", "all-fire-spells"]) {
      const badCat = validateGreaterSpellImmunitySelection([cat], 16, REAL_IMMUNITY_INDEX);
      expect(badCat.status).toBe("invalid");
      if (badCat.status === "invalid") expect(badCat.code).toBe("category-not-allowed");
    }
  });

  it("declara exclusão mútua com spell-immunity, protege contra magia/SLA/item-SLA, ignora Su/Ex e bloqueia estado ausente", () => {
    const state = createGreaterSpellImmunityState({
      targetActorId: "clr-1",
      casterLevel: 16,
      validatedSpellIds: ["disintegrate", "dictum", "horrid-wilting"],
    });
    expect(state.supersedesActiveSpellIds).toEqual(["spell-immunity", "spell-immunity-greater"]);

    // Protege contra magia, SLA inata e item mágico SLA
    for (const provenance of ["spell", "innate-sla", "magic-item-sla"] as const) {
      const res = evaluateGreaterSpellImmunityEffect({
        state,
        incomingProvenance: provenance,
        incomingSpellId: "disintegrate",
        incomingAllowsSpellResistance: true,
      });
      expect(res.status).toBe("resolved");
      if (res.status === "resolved") {
        expect(res.immune).toBe(true);
        expect(res.unbeatableSrTriggered).toBe(true);
      }
    }

    // NÃO protege contra Sobrenatural (sopro/gaze), Extraordinária ou magia sem RM
    const su = evaluateGreaterSpellImmunityEffect({
      state,
      incomingProvenance: "supernatural",
      incomingSpellId: "disintegrate",
      incomingAllowsSpellResistance: true,
    });
    if (su.status !== "resolved") throw new Error("expected resolved");
    expect(su.immune).toBe(false);
    expect(su.reasonCode).toBe("non-spell-ability-not-blocked");

    const srNo = evaluateGreaterSpellImmunityEffect({
      state,
      incomingProvenance: "spell",
      incomingSpellId: "disintegrate",
      incomingAllowsSpellResistance: false,
    });
    if (srNo.status !== "resolved") throw new Error("expected resolved");
    expect(srNo.immune).toBe(false);
    expect(srNo.reasonCode).toBe("sr-does-not-apply");

    // Estado ausente bloqueia explicitamente
    const missingProv = evaluateGreaterSpellImmunityEffect({
      state,
      incomingProvenance: "unknown",
      incomingSpellId: "disintegrate",
      incomingAllowsSpellResistance: true,
    });
    expect(missingProv.status).toBe("blocked-missing-state");

    const missingSrFlag = evaluateGreaterSpellImmunityEffect({
      state,
      incomingProvenance: "spell",
      incomingSpellId: "disintegrate",
      incomingAllowsSpellResistance: "unknown",
    });
    expect(missingSrFlag.status).toBe("blocked-missing-state");
  });
});

describe("P6-DEFESA — Mind Blank (imunidade real mental, adivinhação/vidência e Wish/Miracle)", () => {
  it("concede imunidade real a [mind-affecting], coleta de informação, vidência e Wish/Miracle mental/info", () => {
    const state = createMindBlankState({ targetActorId: "wiz-1", casterLevel: 15 });
    expect(state.durationSeconds).toBe(86_400);
    expect(state.dispellable).toBe(true);

    // Efeito [mind-affecting] (inclusive RM: Não como Detect Thoughts) -> imune
    const mindEff = evaluateMindBlankEffect({
      state,
      incomingSpellId: "detect-thoughts",
      isMindAffecting: true,
      divinationKind: "info-gathering",
    });
    if (mindEff.status !== "resolved") throw new Error("expected resolved");
    expect(mindEff.protected).toBe(true);
    expect(mindEff.outcome).toBe("immune-mind-affecting");

    // Vidência direcionada falha por completo; vidência de área (Olho Arcano) funciona sem detectar o alvo
    const scryTargeted = evaluateMindBlankEffect({
      state,
      incomingSpellId: "scrying-greater",
      isMindAffecting: false,
      divinationKind: "scrying-targeted",
    });
    if (scryTargeted.status !== "resolved") throw new Error("expected resolved");
    expect(scryTargeted.outcome).toBe("foiled-scrying-targeted");

    const scryArea = evaluateMindBlankEffect({
      state,
      incomingSpellId: "arcane-eye",
      isMindAffecting: false,
      divinationKind: "scrying-area",
    });
    if (scryArea.status !== "resolved") throw new Error("expected resolved");
    expect(scryArea.outcome).toBe("area-scrying-works-subject-undetected");

    // Wish/Miracle/Limited Wish: frustrado para mente ou info; permitido para efeito físico/dano direto
    const wishInfo = evaluateMindBlankEffect({
      state,
      incomingSpellId: "wish",
      isMindAffecting: false,
      divinationKind: "none",
      wishOrMiracleIntent: "gather-information",
    });
    if (wishInfo.status !== "resolved") throw new Error("expected resolved");
    expect(wishInfo.outcome).toBe("foiled-wish-or-miracle");

    const wishDamage = evaluateMindBlankEffect({
      state,
      incomingSpellId: "wish",
      isMindAffecting: false,
      divinationKind: "none",
      wishOrMiracleIntent: "other-direct-effect",
    });
    if (wishDamage.status !== "resolved") throw new Error("expected resolved");
    expect(wishDamage.protected).toBe(false);

    // Efeitos não-mentais (Dedo da Morte, Labirinto, Ataque Certeiro) NÃO são bloqueados
    const finger = evaluateMindBlankEffect({
      state,
      incomingSpellId: "finger-of-death",
      isMindAffecting: false,
      divinationKind: "none",
    });
    if (finger.status !== "resolved") throw new Error("expected resolved");
    expect(finger.protected).toBe(false);

    // Fronteira honesta SRD/FAQ: Visão da Verdade / Ver o Invisível -> adjudication-required
    const trueSeeing = evaluateMindBlankEffect({
      state,
      incomingSpellId: "true-seeing",
      isMindAffecting: false,
      divinationKind: "sensory-pierce-concealment",
    });
    expect(trueSeeing.status).toBe("adjudication-required");

    // Estado ausente (Wish sem intenção, ou flags desconhecidas) -> blocked-missing-state
    const wishMissing = evaluateMindBlankEffect({
      state,
      incomingSpellId: "miracle",
      isMindAffecting: false,
      divinationKind: "none",
    });
    expect(wishMissing.status).toBe("blocked-missing-state");

    const unknownMeta = evaluateMindBlankEffect({
      state,
      isMindAffecting: "unknown",
      divinationKind: "unknown",
    });
    expect(unknownMeta.status).toBe("blocked-missing-state");
  });
});

describe("P6-DEFESA — Globe of Invulnerability / Lesser (esfera imóvel <= 3º / <= 4º)", () => {
  it("aplica tetos <= 3º e <= 4º independente de RM, usa nível de classe + Elevar Magia (ignorando espaço metamágico comum)", () => {
    const origin = { x: 5, y: 5, elevationFeet: 0 };
    const lesser = createGlobeOfInvulnerabilityState({
      spellId: "globe-of-invulnerability-lesser",
      casterId: "wiz-1",
      casterLevel: 10,
      origin,
      castSequence: 10,
    });
    const normal = createGlobeOfInvulnerabilityState({
      spellId: "globe-of-invulnerability",
      casterId: "wiz-1",
      casterLevel: 12,
      origin,
      castSequence: 10,
    });

    // Flecha Ácida (2º, RM: Não) -> excluída por Menor (suprimida, nunca dissipada!)
    const acidArrow = evaluateGlobeEffect({
      globes: [lesser],
      incomingProvenance: "spell",
      incomingSpellId: "acid-arrow",
      casterClassSpellLevel: 2,
      targetPosition: { x: 6, y: 5, elevationFeet: 0 }, // 5 pés
      alreadyInEffectWhenGlobeCast: false,
    });
    if (acidArrow.status !== "resolved") throw new Error("expected resolved");
    expect(acidArrow.outcome).toBe("excluded-suppressed");
    expect(acidArrow.dispelledIncomingEffect).toBe(false);
    expect(acidArrow.ignoresSpellResistance).toBe(true);

    // Bola de Fogo Maximizada (círculo base 3, espaço metamágico 6) AINDA é excluída pelo Globo Menor!
    const maximizedFireball = evaluateGlobeEffect({
      globes: [lesser],
      incomingProvenance: "spell",
      incomingSpellId: "fireball",
      casterClassSpellLevel: 3,
      metamagicSlotLevel: 6,
      targetPosition: { x: 7, y: 5, elevationFeet: 0 }, // 10 pés (borda inclusa)
      alreadyInEffectWhenGlobeCast: false,
    });
    if (maximizedFireball.status !== "resolved") throw new Error("expected resolved");
    expect(maximizedFireball.outcome).toBe("excluded-suppressed");
    expect(maximizedFireball.effectiveEvaluatedSpellLevel).toBe(3);

    // Bola de Fogo com Elevar Magia para 4º penetra Menor, mas é excluída pelo Normal!
    const heightenedVsLesser = evaluateGlobeEffect({
      globes: [lesser],
      incomingProvenance: "spell",
      incomingSpellId: "fireball",
      casterClassSpellLevel: 3,
      heightenedSpellLevel: 4,
      targetPosition: origin,
      alreadyInEffectWhenGlobeCast: false,
    });
    if (heightenedVsLesser.status !== "resolved") throw new Error("expected resolved");
    expect(heightenedVsLesser.outcome).toBe("penetrates-level-above-cap");

    const heightenedVsNormal = evaluateGlobeEffect({
      globes: [normal],
      incomingProvenance: "spell",
      incomingSpellId: "fireball",
      casterClassSpellLevel: 3,
      heightenedSpellLevel: 4,
      targetPosition: origin,
      alreadyInEffectWhenGlobeCast: false,
    });
    if (heightenedVsNormal.status !== "resolved") throw new Error("expected resolved");
    expect(heightenedVsNormal.outcome).toBe("excluded-suppressed");

    // Nível por classe: Dominar Pessoa de Bardo (4º) bloqueado pelo Normal; de Mago (5º) penetra!
    const bardDom = evaluateGlobeEffect({
      globes: [normal],
      incomingProvenance: "spell",
      incomingSpellId: "dominate-person",
      casterClassSpellLevel: 4,
      targetPosition: origin,
      alreadyInEffectWhenGlobeCast: false,
    });
    if (bardDom.status !== "resolved") throw new Error("expected resolved");
    expect(bardDom.outcome).toBe("excluded-suppressed");

    const wizDom = evaluateGlobeEffect({
      globes: [normal],
      incomingProvenance: "spell",
      incomingSpellId: "dominate-person",
      casterClassSpellLevel: 5,
      targetPosition: origin,
      alreadyInEffectWhenGlobeCast: false,
    });
    if (wizDom.status !== "resolved") throw new Error("expected resolved");
    expect(wizDom.outcome).toBe("penetrates-level-above-cap");
  });

  it("respeita pré-existência, conjuração para fora/através, imobilidade, Dissipar direcionado vs área, sobreposição sem soma e bloqueios", () => {
    const origin = { x: 0, y: 0, elevationFeet: 0 };
    const lesser = createGlobeOfInvulnerabilityState({
      spellId: "globe-of-invulnerability-lesser",
      casterId: "wiz-1",
      casterLevel: 10,
      origin,
      castSequence: 10,
    });
    const normal = createGlobeOfInvulnerabilityState({
      spellId: "globe-of-invulnerability",
      casterId: "wiz-2",
      casterLevel: 12,
      origin,
      castSequence: 12,
    });

    // Efeito já ativo antes da conjuração do globo (seq 5 < 10) não é excluído
    const preexisting = evaluateGlobeEffect({
      globes: [lesser],
      incomingProvenance: "spell",
      incomingSpellId: "haste",
      casterClassSpellLevel: 3,
      targetPosition: origin,
      alreadyInEffectWhenGlobeCast: "unknown",
      incomingCastSequence: 5,
    });
    if (preexisting.status !== "resolved") throw new Error("expected resolved");
    expect(preexisting.outcome).toBe("penetrates-preexisting-effect");

    // Qualquer magia pode ser conjurada para fora ou através do globo
    const castOut = evaluateGlobeEffect({
      globes: [normal],
      incomingProvenance: "spell",
      incomingSpellId: "magic-missile",
      casterClassSpellLevel: 1,
      targetingOutsideGlobe: true,
      alreadyInEffectWhenGlobeCast: false,
    });
    if (castOut.status !== "resolved") throw new Error("expected resolved");
    expect(castOut.outcome).toBe("allowed-cast-out-or-through");

    // Alvo a 15 pés fora da esfera imóvel não é afetado
    const outside = evaluateGlobeEffect({
      globes: [normal],
      incomingProvenance: "spell",
      incomingSpellId: "fireball",
      casterClassSpellLevel: 3,
      targetPosition: { x: 3, y: 0, elevationFeet: 0 }, // 15 pés
      alreadyInEffectWhenGlobeCast: false,
    });
    if (outside.status !== "resolved") throw new Error("expected resolved");
    expect(outside.outcome).toBe("unaffected-target-outside-globe");

    // Sobrenatural (sopro) não é bloqueado pelo globo
    const breath = evaluateGlobeEffect({
      globes: [normal],
      incomingProvenance: "supernatural",
      targetPosition: origin,
      alreadyInEffectWhenGlobeCast: false,
    });
    if (breath.status !== "resolved") throw new Error("expected resolved");
    expect(breath.outcome).toBe("unaffected-non-spell-effect");

    // Dissipar Magia direcionado PODE derrubar o globo; em área NÃO derruba!
    const dispelTargeted = evaluateGlobeEffect({
      globes: [lesser],
      incomingProvenance: "spell",
      incomingSpellId: "dispel-magic",
      casterClassSpellLevel: 3,
      alreadyInEffectWhenGlobeCast: false,
      dispelAttempt: { spellId: "dispel-magic", mode: "targeted" },
    });
    if (dispelTargeted.status !== "resolved") throw new Error("expected resolved");
    expect(dispelTargeted.outcome).toBe("dispel-targeted-can-bring-down-globe");

    const dispelArea = evaluateGlobeEffect({
      globes: [lesser],
      incomingProvenance: "spell",
      incomingSpellId: "dispel-magic",
      casterClassSpellLevel: 3,
      alreadyInEffectWhenGlobeCast: false,
      dispelAttempt: { spellId: "dispel-magic", mode: "area" },
    });
    if (dispelArea.status !== "resolved") throw new Error("expected resolved");
    expect(dispelArea.outcome).toBe("dispel-area-blocked-by-globe");

    // Dois globos sobrepostos (3 + 4) mantêm teto máximo 4 (nunca 7!): magia de 5º penetra
    const overlap5th = evaluateGlobeEffect({
      globes: [lesser, normal],
      incomingProvenance: "spell",
      incomingSpellId: "cone-of-cold",
      casterClassSpellLevel: 5,
      targetPosition: origin,
      alreadyInEffectWhenGlobeCast: false,
    });
    if (overlap5th.status !== "resolved") throw new Error("expected resolved");
    expect(overlap5th.highestActiveCap).toBe(4);
    expect(overlap5th.outcome).toBe("penetrates-level-above-cap");

    // Estado ausente bloqueia explicitamente (posição, nível de classe, modo dispel, ordem temporal)
    expect(
      evaluateGlobeEffect({
        globes: [normal],
        incomingProvenance: "spell",
        casterClassSpellLevel: 3,
        alreadyInEffectWhenGlobeCast: false,
      }).status,
    ).toBe("blocked-missing-state");

    expect(
      evaluateGlobeEffect({
        globes: [normal],
        incomingProvenance: "spell",
        targetPosition: origin,
        alreadyInEffectWhenGlobeCast: false,
      }).status,
    ).toBe("blocked-missing-state");

    expect(
      evaluateGlobeEffect({
        globes: [normal],
        incomingProvenance: "spell",
        casterClassSpellLevel: 3,
        targetPosition: origin,
        alreadyInEffectWhenGlobeCast: "unknown",
      }).status,
    ).toBe("blocked-missing-state");

    expect(
      evaluateGlobeEffect({
        globes: [normal],
        incomingProvenance: "spell",
        alreadyInEffectWhenGlobeCast: false,
        dispelAttempt: { spellId: "dispel-magic", mode: "unknown" },
      }).status,
    ).toBe("blocked-missing-state");
  });
});

describe("P6-DEFESA — Despachante puro de adapter (dispatchP6DefenseCommand)", () => {
  it("despacha comandos puros sem mutar estado ou registrar no runtime", () => {
    const pfa = dispatchP6DefenseCommand({
      kind: "protection-from-arrows:create",
      casterLevel: 6,
    });
    expect("maxAbsorption" in pfa && pfa.maxAbsorption).toBe(60);

    const mb = dispatchP6DefenseCommand({
      kind: "mind-blank:create",
      targetActorId: "hero-1",
      casterLevel: 15,
    });
    expect("durationSeconds" in mb && mb.durationSeconds).toBe(86_400);

    const specCount = Object.keys(P6_DEFENSE_SPECS).length;
    expect(specCount).toBe(12);
  });
});
