import {
  createAuthoritativeRollOutcome,
  createAuthoritativeSlotDebitLedger,
  type CreateAuthoritativeSlotDebitLedgerInput,
} from "./shared";
import type {
  R1AnySpellId,
  R1AuthoritativeClock,
  R1AuthoritativeRollOutcome,
  R1AuthoritativeSlotDebitLedger,
  R1CasterContext,
  R1RollRequest,
} from "./types";

/**
 * Fixtures 100% sintéticas equivalentes aos perfis de referência (Clérigo NC 13 e Druida NC 8),
 * sem qualquer dado, ID, ficha ou estado de personagens reais.
 */
export function makeSyntheticCleric13Caster(
  spellId: R1AnySpellId,
  overrides?: Partial<R1CasterContext>,
): R1CasterContext {
  const base: R1CasterContext = {
    casterId: "synth-cleric-13",
    casterName: "Clérigo Sintético (NC 13)",
    casterClassList: "cleric",
    castingOrigin: "prepared",
    casterLevel: 13,
    spellcastingAbilityMod: 5, // Sabedoria 20
    spellDcMiscBonus: 0,
    preparedOccurrenceId: `prep:synth-cleric-13:0:${spellId}:1`,
    preparedSpellId: spellId,
    preparedCircle: 0,
    isDomainSlot: false,
    hasSpellSlotAvailable: true,
    isIncapacitated: false,
    inAntimagicField: false,
    components: {
      canSpeak: true,
      canGesture: true,
      hasCrystalOrMineralPrismFocus: true,
      inWildShape: false,
      hasNaturalSpell: false,
    },
    skills: {
      spellcraftRanks: 10,
      spellcraftBonus: 12,
      spellcraftModifiers: [
        { label: "Graduações", value: 10 },
        { label: "INT", value: 2 },
      ],
      craftAlchemyRanks: 0,
      craftAlchemyBonus: 2,
      wisdomCheckBonus: 5,
    },
    knownInscriptionIds: [],
    position: { x: 2, y: 2, elevationFeet: 0 },
  };
  return {
    ...base,
    ...overrides,
    components: {
      ...base.components,
      ...(overrides?.components ?? {}),
    },
    skills: {
      ...base.skills,
      ...(overrides?.skills ?? {}),
    },
  };
}

export function makeSyntheticDruid8Caster(
  spellId: R1AnySpellId,
  overrides?: Partial<R1CasterContext>,
): R1CasterContext {
  const base: R1CasterContext = {
    casterId: "synth-druid-8",
    casterName: "Druida Sintético (NC 8)",
    casterClassList: "druid",
    castingOrigin: "prepared",
    casterLevel: 8,
    spellcastingAbilityMod: 4, // Sabedoria 18
    spellDcMiscBonus: 0,
    preparedOccurrenceId: `prep:synth-druid-8:0:${spellId}:1`,
    preparedSpellId: spellId,
    preparedCircle: 0,
    isDomainSlot: false,
    hasSpellSlotAvailable: true,
    isIncapacitated: false,
    inAntimagicField: false,
    components: {
      canSpeak: true,
      canGesture: true,
      hasCrystalOrMineralPrismFocus: true,
      inWildShape: false,
      hasNaturalSpell: false,
    },
    skills: {
      spellcraftRanks: 6,
      spellcraftBonus: 7,
      spellcraftModifiers: [
        { label: "Graduações", value: 6 },
        { label: "INT", value: 1 },
      ],
      craftAlchemyRanks: 4,
      craftAlchemyBonus: 5,
      wisdomCheckBonus: 4,
    },
    knownInscriptionIds: [],
    position: { x: 2, y: 2, elevationFeet: 0 },
  };
  return {
    ...base,
    ...overrides,
    components: {
      ...base.components,
      ...(overrides?.components ?? {}),
    },
    skills: {
      ...base.skills,
      ...(overrides?.skills ?? {}),
    },
  };
}

export function makeSyntheticPaladin6Caster(
  spellId: "read-magic" | "detect-poison" | "create-water",
  overrides?: Partial<R1CasterContext>,
): R1CasterContext {
  const base: R1CasterContext = {
    casterId: "synth-paladin-6",
    casterName: "Paladino Sintético (Nível 6, NC 3)",
    casterClassList: "paladin",
    castingOrigin: "prepared",
    casterLevel: 3,
    spellcastingAbilityMod: 2,
    spellDcMiscBonus: 0,
    preparedOccurrenceId: `prep:synth-paladin-6:1:${spellId}:1`,
    preparedSpellId: spellId,
    preparedCircle: 1,
    isDomainSlot: false,
    hasSpellSlotAvailable: true,
    isIncapacitated: false,
    inAntimagicField: false,
    components: {
      canSpeak: true,
      canGesture: true,
      hasCrystalOrMineralPrismFocus: true,
      inWildShape: false,
      hasNaturalSpell: false,
    },
    skills: {
      spellcraftRanks: 0,
      spellcraftBonus: 0,
      wisdomCheckBonus: 2,
    },
    knownInscriptionIds: [],
    position: { x: 1, y: 1, elevationFeet: 0 },
  };
  return {
    ...base,
    ...overrides,
    components: {
      ...base.components,
      ...(overrides?.components ?? {}),
    },
    skills: {
      ...base.skills,
      ...(overrides?.skills ?? {}),
    },
  };
}

export function makeAuthoritativeClock(
  gameSeconds: number,
  clockRevision = 1,
): R1AuthoritativeClock {
  return {
    gameSeconds,
    clockSource: "exploration-clock",
    clockRevision,
  };
}

let outcomeCounter = 0;

/**
 * Helper determinístico de teste para simular o retorno autoritativo selado do servidor de rolagens (P3).
 * Jamais usa RNG aleatório: o teste fixa explicitamente `naturalD20`.
 */
export function makeStubAuthoritativeRollOutcome(
  request: R1RollRequest,
  naturalD20: number,
  resolvedAtGameSeconds = 120,
  overrides?: Partial<{
    outcomeId: string;
    castId: string;
    requestId: string;
    actorId: string;
    bonus: number;
    total: number;
    expectedContextVersion: number;
    expectedHostRevision: number;
  }>,
): R1AuthoritativeRollOutcome {
  outcomeCounter += 1;
  const bonus = overrides?.bonus ?? request.bonus;
  return createAuthoritativeRollOutcome({
    outcomeId: overrides?.outcomeId ?? `srv-roll-outcome-${outcomeCounter}`,
    castId: overrides?.castId ?? request.castId,
    requestId: overrides?.requestId ?? request.requestId,
    actorId: overrides?.actorId ?? request.actorId,
    naturalD20,
    bonus,
    total: overrides?.total ?? naturalD20 + bonus,
    expectedContextVersion: overrides?.expectedContextVersion ?? request.expectedContextVersion,
    expectedHostRevision: overrides?.expectedHostRevision ?? request.hostRevision,
    resolutionSource: "manual",
    resolvedAtGameSeconds,
  });
}

export function makeStubSlotDebitLedger(
  input: CreateAuthoritativeSlotDebitLedgerInput,
): R1AuthoritativeSlotDebitLedger {
  return createAuthoritativeSlotDebitLedger(input);
}
