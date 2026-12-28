import { effectiveAbilityBreakdown, hasNoConScore } from "@/lib/rules/ability-breakdown";
import { abilityModifier } from "@/lib/rules/character";
import {
  applySharedSpellEffectToCompanion,
  canCastPersonalSpellOnCompanionAsTouch,
  canShareSpellWithCompanion,
  computeAnimalCompanionSheet,
  syncSharedSpellsDistance,
  type AnimalCompanionRecord,
} from "@/lib/rules/companions";
import {
  addCondition,
  hasCondition,
  removeCondition,
  syncVitalConditions,
} from "@/lib/rules/conditions";
import { classLevelOf } from "@/lib/game/multiclass";
import type {
  ActiveEffect,
  CharacterBuild,
  CombatState,
  Combatant,
} from "@/lib/rules/types";

export const COMPANION_SLICE_E_RULE_REFERENCES = [
  {
    id: "phb-con-hp-increase",
    topicPt: "Aumentos temporários de Constituição e PV reais reversíveis (não PV temporários)",
    sourcePt: "PHB 3.5 Cap. 8 — 'Aumentos de Constituição e Pontos de Vida Atuais' (livro p. 125 / PDF p. 129; EN p. 145) e Glossário (PDF p. 259)",
    localArtifactRef: "livros/.index/dnd35.sqlite (phb PDF pp. 129, 259)",
    summaryPt:
      "Aumento temporário de CON eleva PV máximos e atuais em +1 PV/DV por +1 de modificador de CON (ex.: +4 CON = +2 PV/DV reais). Não são PV temporários: não são absorvidos primeiro pelo dano e desaparecem integralmente de maxHp e hp ao encerrar/dissipar, podendo derrubar criatura ferida a <= 0 PV / morrendo.",
  },
  {
    id: "phb-bears-endurance",
    topicPt: "Vigor do Urso (individual e em Massa)",
    sourcePt: "PHB 3.5 Cap. 11 — 'Vigor do Urso' e 'Vigor do Urso em Massa' (PDF p. 256; EN p. 203)",
    localArtifactRef: "livros/.index/dnd35.sqlite (phb PDF p. 256) + lib/rules/spells/p6-mass-buffs/clock-and-effects.ts",
    summaryPt:
      "Concede +4 de melhoria em CON (1 min/NC); não acumula com outro bônus de melhoria em CON (ex.: Amuleto de Saúde ou outra conjuração individual/em massa). Individual tem alcance Toque (pode ser compartilhada com o companheiro a 5 pés ou conjurada diretamente no Dino); em Massa (Drd 6) afeta múltiplos alvos diretamente a até 9 m entre si.",
  },
  {
    id: "phb-share-spells-companion",
    topicPt: "Compartilhar Magias (Share Spells, Ext) do Companheiro Animal",
    sourcePt: "PHB 3.5 Cap. 3 — 'Companheiro Animal do Druida: Partilhar Magias' (livro p. 31 / PDF p. 33; EN p. 36)",
    localArtifactRef: "livros/.index/dnd35.sqlite (phb PDF p. 33) + lib/rules/companions.ts",
    summaryPt:
      "Escolha opcional do conjurador ao lançar magia em si estando o companheiro a até 5 pés (não se aplica a instantâneas). Se o companheiro se afastar além de 5 pés, o efeito compartilhado encerra definitivamente e não retorna ao se reaproximar. Magias de alcance Pessoal podem ser conjuradas no companheiro como magia de toque. Magias conjuradas diretamente no companheiro conservam duração independente da distância.",
  },
  {
    id: "phb-druid-companion-natural-bond",
    topicPt: "Progressão de PV por DV do companheiro e talento Vínculo Natural (Natural Bond)",
    sourcePt: "PHB 3.5 p. 31 / PDF p. 33 + Complete Adventurer ('Natural Bond', somente quando explicitamente presente em ownerBuild.feats)",
    localArtifactRef: "lib/rules/companions.ts (computeEffectiveDruidCompanionLevel / computeAnimalCompanionSheet)",
    summaryPt:
      "Metamorfo de Guerra não soma ao nível efetivo de Druida. Fleshraker (ajuste −3) com Druida 8 / Metamorfo 5 possui nível efetivo 5, 6 DV e 39 PV canônicos; somente quando o talento `natural-bond` está explicitamente na ficha do dono sobe para nível efetivo 8, 8 DV e 52 PV canônicos.",
  },
] as const;

export interface CompanionHpProgressionAudit {
  speciesId: string;
  druidLevel: number;
  warshaperIgnoredLevel: number;
  speciesAdjustment: number;
  hasExplicitNaturalBondFeat: boolean;
  naturalBondBonus: number;
  effectiveDruidLevel: number;
  baseHd: number;
  bonusHd: number;
  totalHd: number;
  conScore: number;
  conMod: number;
  canonicalMaxHp: number;
  /** PV extras caso Vigor do Urso (+4 melhoria CON) seja aplicado sem outro bônus de melhoria de CON. */
  bearsEnduranceProjectedHpGain: number;
  bearsEnduranceProjectedMaxHp: number;
}

/**
 * Audita a progressão canônica de DV e PV do companheiro animal a partir da ficha real/sintética
 * do dono sem jamais inflar PV, conceder Vínculo Natural implícito ou copiar bônus do dono.
 */
export function evaluateCompanionHpProgressionAudit(
  ownerBuild: Pick<CharacterBuild, "classId" | "level" | "classes" | "feats">,
  record: Pick<
    AnimalCompanionRecord,
    "speciesId" | "knownTricks" | "bonusTricks" | "feats" | "skillRanks" | "bardingArmorId" | "equipment" | "legacyAudit"
  >,
): CompanionHpProgressionAudit {
  const sheet = computeAnimalCompanionSheet(ownerBuild, record);
  const conMod = abilityModifier(sheet.abilities.con);
  const nextConMod = abilityModifier(sheet.abilities.con + 4);
  const projectedGain = Math.max(0, (nextConMod - conMod) * sheet.totalHd);

  return {
    speciesId: sheet.species.id,
    druidLevel: sheet.levelSummary.druidLevel,
    warshaperIgnoredLevel: classLevelOf(ownerBuild, "warshaper"),
    speciesAdjustment: sheet.levelSummary.speciesAdjustment,
    hasExplicitNaturalBondFeat: ownerBuild.feats.includes("natural-bond"),
    naturalBondBonus: sheet.levelSummary.naturalBondBonus,
    effectiveDruidLevel: sheet.levelSummary.effectiveDruidLevel,
    baseHd: sheet.baseHd,
    bonusHd: sheet.bonusHd,
    totalHd: sheet.totalHd,
    conScore: sheet.abilities.con,
    conMod,
    canonicalMaxHp: sheet.canonicalMaxHp,
    bearsEnduranceProjectedHpGain: projectedGain,
    bearsEnduranceProjectedMaxHp: sheet.canonicalMaxHp + projectedGain,
  };
}

/**
 * Estado isolado de rastreamento de PV derivados de aumento temporário de CON
 * (sem alterar `lib/rules/types.ts` nem disputar com o motor de magias).
 */
export interface CompanionConHpTrackingState {
  actorId: string;
  /** PV máximo base sem aumentos temporários de CON (ex.: 39 ou 52 no Fleshraker). */
  baseMaxHp: number;
  /** Valor de CON base da criatura sem buffs temporários de efeito/equipamento. */
  baseConScore: number;
  /** Quantidade autoritativa de DV da criatura (DV do companheiro, nunca nível do dono). */
  hitDice: number;
  /** Bônus de PV derivado de CON atualmente aplicado a `maxHp` e `hp` (sempre >= 0). */
  appliedConHpBonus: number;
}

export interface CompanionConHpReconciliationResult {
  actorId: string;
  hitDice: number;
  baseConScore: number;
  effectiveConScore: number | null;
  baseConMod: number;
  effectiveConMod: number | null;
  previousAppliedConHpBonus: number;
  nextAppliedConHpBonus: number;
  hpDelta: number;
  maxHpBefore: number;
  maxHpAfter: number;
  hpBefore: number;
  hpAfter: number;
  isTemporaryHp: false;
  droppedToDyingOrDead: boolean;
  tracking: CompanionConHpTrackingState;
}

export function createCompanionConHpTrackingState(
  combatant: Pick<Combatant, "id" | "maxHp" | "abilities" | "hitDiceCount" | "level">,
  options?: { baseMaxHp?: number; appliedConHpBonus?: number },
): CompanionConHpTrackingState {
  const applied = Math.max(0, Math.floor(options?.appliedConHpBonus ?? 0));
  const baseMaxHp = Math.max(1, Math.floor(options?.baseMaxHp ?? combatant.maxHp - applied));
  const hitDice = Math.max(1, Math.floor(combatant.hitDiceCount ?? combatant.level ?? 1));
  return {
    actorId: combatant.id,
    baseMaxHp,
    baseConScore: combatant.abilities.con,
    hitDice,
    appliedConHpBonus: applied,
  };
}

/**
 * Sincroniza condições vitais após alteração de PV por CON:
 * - Para PCs/monstros comuns delega a `syncVitalConditions`.
 * - Para Companheiro Animal (`companionMeta`) aplica a escala PHB 3.5 de aliado persistente
 *   (`0` = desabilitado, `-1..-9` = inconsciente + morrendo, `<= -10` = morto), pois na auditoria
 *   da Fatia E foi constatado que `syncVitalConditions` (`lib/rules/conditions.ts:238`) marca
 *   qualquer `kind === "monster"` como `dead` já em `hp <= 0` — bug catalogado para correção na
 *   integração serial da Fatia E.
 */
function syncConHpVitalConditions(combatant: Combatant): void {
  if (!combatant.companionMeta) {
    syncVitalConditions(combatant);
    return;
  }
  const nl = Math.max(0, Math.floor(combatant.nonlethalDamage ?? 0));
  combatant.nonlethalDamage = nl;

  if (hasCondition(combatant, "dead") || combatant.hp <= -10) {
    combatant.conditions = ["dead"];
    combatant.activeEffects = [];
    return;
  }
  if (combatant.hp < 0) {
    removeCondition(combatant, "disabled");
    removeCondition(combatant, "staggered");
    addCondition(combatant, "unconscious");
    if (!hasCondition(combatant, "stable")) {
      addCondition(combatant, "dying");
    }
    return;
  }
  removeCondition(combatant, "dying");
  removeCondition(combatant, "stable");
  if (combatant.hp === 0) {
    addCondition(combatant, "disabled");
    removeCondition(combatant, "staggered");
    if (nl > 0) {
      addCondition(combatant, "unconscious");
    } else if (!hasCondition(combatant, "sleeping")) {
      removeCondition(combatant, "unconscious");
    }
    return;
  }
  removeCondition(combatant, "disabled");
  if (nl > combatant.hp) {
    removeCondition(combatant, "staggered");
    addCondition(combatant, "unconscious");
  } else if (nl === combatant.hp && nl > 0) {
    addCondition(combatant, "staggered");
    if (!hasCondition(combatant, "sleeping")) {
      removeCondition(combatant, "unconscious");
    }
  } else {
    removeCondition(combatant, "staggered");
    if (!hasCondition(combatant, "sleeping")) {
      removeCondition(combatant, "unconscious");
    }
  }
}

/**
 * Reconcilia de forma idempotente e reversível os PV derivados de aumento temporário de Constituição
 * (PHB 3.5 p. 125 / Vigor do Urso p. 256):
 * - Respeita precedência de `enhancement` (item vs magia individual vs magia em massa — nunca empilha!).
 * - Usa estritamente os DV do próprio alvo (`tracking.hitDice`), nunca o nível do dono.
 * - Aumento eleva `maxHp` e `hp` pelo mesmo delta (preservando dano real sofrido).
 * - Remoção/expiração/dissipação/afastamento subtrai o mesmo delta de `maxHp` e `hp` —
 *   **ZERO cura grátis**, **ZERO dupla contagem em recarga**, e **pode derrubar criatura ferida a <= 0 PV / morrendo**.
 */
export function reconcileCompanionConDerivedHp(
  combatant: Combatant,
  tracking: CompanionConHpTrackingState,
): CompanionConHpReconciliationResult {
  const maxHpBefore = combatant.maxHp;
  const hpBefore = combatant.hp;
  const baseConMod = abilityModifier(tracking.baseConScore);

  if (hasNoConScore(combatant)) {
    const delta = -tracking.appliedConHpBonus;
    if (delta !== 0) {
      combatant.maxHp = Math.max(1, tracking.baseMaxHp);
      combatant.hp = Math.min(combatant.maxHp, combatant.hp + delta);
      syncConHpVitalConditions(combatant);
    }
    const nextTracking: CompanionConHpTrackingState = { ...tracking, appliedConHpBonus: 0 };
    return {
      actorId: combatant.id,
      hitDice: tracking.hitDice,
      baseConScore: tracking.baseConScore,
      effectiveConScore: null,
      baseConMod,
      effectiveConMod: null,
      previousAppliedConHpBonus: tracking.appliedConHpBonus,
      nextAppliedConHpBonus: 0,
      hpDelta: delta,
      maxHpBefore,
      maxHpAfter: combatant.maxHp,
      hpBefore,
      hpAfter: combatant.hp,
      isTemporaryHp: false,
      droppedToDyingOrDead: combatant.hp <= 0 || hasCondition(combatant, "dead"),
      tracking: nextTracking,
    };
  }

  // `effectiveAbilityBreakdown` já consolida `Math.max` para `enhancement` entre equipamento e todos os `activeEffects`
  const breakdown = effectiveAbilityBreakdown(combatant, "con");
  const effectiveConScore = breakdown.score ?? tracking.baseConScore;
  const effectiveConMod = abilityModifier(effectiveConScore);

  // Calcula apenas o bônus positivo de PV derivado de aumentos de CON sobre a CON base
  const positiveModGain = Math.max(0, effectiveConMod - baseConMod);
  const nextAppliedConHpBonus = positiveModGain * tracking.hitDice;
  const hpDelta = nextAppliedConHpBonus - tracking.appliedConHpBonus;

  if (hpDelta !== 0) {
    combatant.maxHp = Math.max(1, tracking.baseMaxHp + nextAppliedConHpBonus);
    combatant.hp = Math.min(combatant.maxHp, combatant.hp + hpDelta);
    syncConHpVitalConditions(combatant);
  }

  const nextTracking: CompanionConHpTrackingState = {
    ...tracking,
    appliedConHpBonus: nextAppliedConHpBonus,
  };

  return {
    actorId: combatant.id,
    hitDice: tracking.hitDice,
    baseConScore: tracking.baseConScore,
    effectiveConScore,
    baseConMod,
    effectiveConMod,
    previousAppliedConHpBonus: tracking.appliedConHpBonus,
    nextAppliedConHpBonus,
    hpDelta,
    maxHpBefore,
    maxHpAfter: combatant.maxHp,
    hpBefore,
    hpAfter: combatant.hp,
    isTemporaryHp: false,
    droppedToDyingOrDead: combatant.hp <= 0 || hasCondition(combatant, "dead"),
    tracking: nextTracking,
  };
}

/**
 * Extrai vitais limpos para persistência/snapshot sem vazar PV temporários de aumento de CON:
 * - Quando `stripTemporaryConBuffs === true` (ex.: fim do encontro/expiração/descanso), remove o delta
 *   de CON antes de gravar `currentHp` e `maxHp = baseMaxHp` (jamais infla `maxHp` persistido nem concede cura grátis).
 * - Quando `stripTemporaryConBuffs === false` (snapshot mid-combat ainda com buff ativo), registra
 *   explicitamente `appliedConHpBonus` para evitar reaplicação dupla no reload.
 */
export function snapshotCompanionVitalsReconciled(
  combatant: Combatant,
  tracking: CompanionConHpTrackingState,
  options: { stripTemporaryConBuffs: boolean },
): {
  baseMaxHp: number;
  persistedMaxHp: number;
  persistedCurrentHp: number;
  appliedConHpBonus: number;
  isDead: boolean;
} {
  if (options.stripTemporaryConBuffs) {
    const revertedHp = Math.min(
      tracking.baseMaxHp,
      combatant.hp - tracking.appliedConHpBonus,
    );
    return {
      baseMaxHp: tracking.baseMaxHp,
      persistedMaxHp: tracking.baseMaxHp,
      persistedCurrentHp: revertedHp,
      appliedConHpBonus: 0,
      isDead: revertedHp <= -10 || hasCondition(combatant, "dead"),
    };
  }
  return {
    baseMaxHp: tracking.baseMaxHp,
    persistedMaxHp: combatant.maxHp,
    persistedCurrentHp: Math.min(combatant.maxHp, combatant.hp),
    appliedConHpBonus: tracking.appliedConHpBonus,
    isDead: combatant.hp <= -10 || hasCondition(combatant, "dead"),
  };
}

export type CompanionSpellDeliveryMode =
  | "owner-only"
  | "share-with-companion"
  | "personal-as-touch-on-companion"
  | "direct-target-companion"
  | "mass-direct-both";

export type CompanionSpellRangeKind = "personal" | "touch" | "close" | "medium" | "long";

export interface CompanionBuffSpellDescriptor {
  spellId: string;
  labelPt: string;
  range: CompanionSpellRangeKind;
  isInstantaneous: boolean;
  isMass: boolean;
  durationRounds: number;
  abilityBonus?: ActiveEffect["abilityBonus"];
  naturalArmorBonus?: number;
  naturalArmorBonusType?: ActiveEffect["naturalArmorBonusType"];
  speedBonus?: number;
}

/** Constrói descritores canônicos D&D 3.5 das magias auditadas na Fatia E (Vigor do Urso single/massa, Força do Touro, Pele de Árvore, Passos Longos). */
export function buildAuditedDruidBuffDescriptor(
  spellId: "bears-endurance" | "bears-endurance-mass" | "bulls-strength" | "barkskin" | "longstrider",
  casterLevel: number,
): CompanionBuffSpellDescriptor {
  const cl = Math.max(1, Math.floor(casterLevel));
  switch (spellId) {
    case "bears-endurance":
      return {
        spellId,
        labelPt: "Vigor do Urso",
        range: "touch",
        isInstantaneous: false,
        isMass: false,
        durationRounds: cl * 10, // 1 min/NC
        abilityBonus: { con: 4 },
      };
    case "bears-endurance-mass":
      return {
        spellId,
        labelPt: "Vigor do Urso em Massa",
        range: "close",
        isInstantaneous: false,
        isMass: true,
        durationRounds: cl * 10, // 1 min/NC
        abilityBonus: { con: 4 },
      };
    case "bulls-strength":
      return {
        spellId,
        labelPt: "Força do Touro",
        range: "touch",
        isInstantaneous: false,
        isMass: false,
        durationRounds: cl * 10, // 1 min/NC
        abilityBonus: { str: 4 },
      };
    case "barkskin": {
      const bonus = Math.min(5, 2 + Math.floor(Math.max(0, cl - 3) / 3));
      return {
        spellId,
        labelPt: "Pele de Árvore",
        range: "touch",
        isInstantaneous: false,
        isMass: false,
        durationRounds: cl * 100, // 10 min/NC
        naturalArmorBonus: bonus,
        naturalArmorBonusType: "enhancement",
      };
    }
    case "longstrider":
      return {
        spellId,
        labelPt: "Passos Longos",
        range: "personal",
        isInstantaneous: false,
        isMass: false,
        durationRounds: cl * 600, // 1 h/NC
        speedBonus: 10,
      };
  }
}

export type CompanionShareSpellDecisionBlocker =
  | "COMPANION_OUT_OF_SHARE_RANGE"
  | "INSTANTANEOUS_NOT_SHAREABLE"
  | "NOT_PERSONAL_SPELL"
  | "COMPANION_OUT_OF_TOUCH_REACH"
  | "COMPANION_DEAD_OR_INVALID"
  | "NOT_MASS_SPELL";

export type CompanionShareSpellPlanResult =
  | {
      ok: true;
      deliveryMode: CompanionSpellDeliveryMode;
      applyToOwner: boolean;
      applyToCompanion: boolean;
      companionTetheredAtFiveFeet: boolean;
      ownerEffect?: ActiveEffect;
      companionEffect?: ActiveEffect;
    }
  | {
      ok: false;
      code: CompanionShareSpellDecisionBlocker;
      errorPt: string;
    };

function makeSpellActiveEffect(input: {
  id: string;
  spell: CompanionBuffSpellDescriptor;
  casterId: string;
  appliedRound: number;
  sharedFromOwnerId?: string;
}): ActiveEffect {
  return {
    id: input.id,
    effectSpecId: `spell:${input.spell.spellId}`,
    sourceActorId: input.casterId,
    ...(input.sharedFromOwnerId ? { sharedFromOwnerId: input.sharedFromOwnerId } : {}),
    appliedRound: input.appliedRound,
    durationRounds: input.spell.durationRounds,
    remainingRounds: input.spell.durationRounds,
    conditions: [],
    label: input.spell.labelPt,
    ...(input.spell.abilityBonus ? { abilityBonus: { ...input.spell.abilityBonus } } : {}),
    ...(input.spell.naturalArmorBonus !== undefined
      ? {
          naturalArmorBonus: input.spell.naturalArmorBonus,
          naturalArmorBonusType: input.spell.naturalArmorBonusType ?? "enhancement",
        }
      : {}),
    ...(input.spell.speedBonus !== undefined ? { speedBonus: input.spell.speedBonus } : {}),
    dispellable: true,
  };
}

/**
 * Contrato puro e explícito de Compartilhar Magias (PHB 3.5 p. 31) e entrega direta ao companheiro:
 * - Escolha explícita (`deliveryMode`): conjurar no dono (`owner-only`) JAMAIS copia buff ao Dino automaticamente.
 * - `share-with-companion`: exige magia não instantânea e companheiro vivo a <= 5 pés (`canShareSpellWithCompanion`),
 *   aplicando `sharedFromOwnerId` para encerramento definitivo ao afastar > 5 pés.
 * - `personal-as-touch-on-companion`: permite conjurar magia de alcance Pessoal diretamente no Dino como toque
 *   (`canCastPersonalSpellOnCompanionAsTouch`), sem vínculo de 5 pés após conjuração e sem afetar o dono.
 * - `direct-target-companion` / `mass-direct-both`: entrega direta ao Dino sem vínculo de 5 pés (duração preservada ao afastar).
 */
export function planCompanionSpellDelivery(input: {
  state: CombatState;
  owner: Combatant;
  companion: Combatant;
  spell: CompanionBuffSpellDescriptor;
  deliveryMode: CompanionSpellDeliveryMode;
  effectInstanceKey: string;
}): CompanionShareSpellPlanResult {
  const { state, owner, companion, spell, deliveryMode, effectInstanceKey } = input;
  const round = state.round;

  if (deliveryMode === "owner-only") {
    return {
      ok: true,
      deliveryMode,
      applyToOwner: true,
      applyToCompanion: false,
      companionTetheredAtFiveFeet: false,
      ownerEffect: makeSpellActiveEffect({
        id: `${effectInstanceKey}:owner`,
        spell,
        casterId: owner.id,
        appliedRound: round,
      }),
    };
  }

  if (deliveryMode === "share-with-companion") {
    if (spell.isInstantaneous) {
      return {
        ok: false,
        code: "INSTANTANEOUS_NOT_SHAREABLE",
        errorPt: "Magias instantâneas não podem ser compartilhadas continuamente via Compartilhar Magias.",
      };
    }
    if (!canShareSpellWithCompanion(state, owner, companion)) {
      const deadOrWrong =
        !companion.hasShareSpells ||
        companion.companionMeta?.ownerCombatantId !== owner.id ||
        hasCondition(companion, "dead") ||
        companion.hp <= -10;
      return {
        ok: false,
        code: deadOrWrong ? "COMPANION_DEAD_OR_INVALID" : "COMPANION_OUT_OF_SHARE_RANGE",
        errorPt: deadOrWrong
          ? "Companheiro indisponível ou sem Compartilhar Magias ativo."
          : "Compartilhar Magias exige que o companheiro esteja a até 5 pés (1 quadrado) do dono na conjuração.",
      };
    }
    const ownerEffect = makeSpellActiveEffect({
      id: `${effectInstanceKey}:owner`,
      spell,
      casterId: owner.id,
      appliedRound: round,
    });
    const companionEffect = makeSpellActiveEffect({
      id: `${ownerEffect.id}:shared:${companion.id}`,
      spell,
      casterId: owner.id,
      appliedRound: round,
      sharedFromOwnerId: owner.id,
    });
    return {
      ok: true,
      deliveryMode,
      applyToOwner: true,
      applyToCompanion: true,
      companionTetheredAtFiveFeet: true,
      ownerEffect,
      companionEffect,
    };
  }

  if (deliveryMode === "personal-as-touch-on-companion") {
    if (spell.range !== "personal") {
      return {
        ok: false,
        code: "NOT_PERSONAL_SPELL",
        errorPt: "Este modo aplica-se somente a magias de alcance Pessoal lançadas como toque no companheiro.",
      };
    }
    if (!canCastPersonalSpellOnCompanionAsTouch(state, owner, companion)) {
      const deadOrWrong =
        !companion.hasShareSpells ||
        companion.companionMeta?.ownerCombatantId !== owner.id ||
        hasCondition(companion, "dead") ||
        companion.hp <= -10;
      return {
        ok: false,
        code: deadOrWrong ? "COMPANION_DEAD_OR_INVALID" : "COMPANION_OUT_OF_TOUCH_REACH",
        errorPt: deadOrWrong
          ? "Companheiro indisponível ou sem Compartilhar Magias ativo."
          : "O companheiro precisa estar dentro do alcance de toque do dono para receber magia Pessoal como toque.",
      };
    }
    return {
      ok: true,
      deliveryMode,
      applyToOwner: false,
      applyToCompanion: true,
      companionTetheredAtFiveFeet: false,
      companionEffect: makeSpellActiveEffect({
        id: `${effectInstanceKey}:touch:${companion.id}`,
        spell,
        casterId: owner.id,
        appliedRound: round,
      }),
    };
  }

  if (deliveryMode === "direct-target-companion") {
    if (hasCondition(companion, "dead") || companion.hp <= -10) {
      return {
        ok: false,
        code: "COMPANION_DEAD_OR_INVALID",
        errorPt: "Companheiro morto não pode ser alvo de magia de buff.",
      };
    }
    return {
      ok: true,
      deliveryMode,
      applyToOwner: false,
      applyToCompanion: true,
      companionTetheredAtFiveFeet: false,
      companionEffect: makeSpellActiveEffect({
        id: `${effectInstanceKey}:direct:${companion.id}`,
        spell,
        casterId: owner.id,
        appliedRound: round,
      }),
    };
  }

  // `mass-direct-both`: magia em massa (ex.: Vigor do Urso em Massa) — ambos são alvos diretos independentes
  if (!spell.isMass) {
    return {
      ok: false,
      code: "NOT_MASS_SPELL",
      errorPt: "Entrega múltipla direta exige uma magia em massa (ex.: Vigor do Urso em Massa).",
    };
  }
  if (hasCondition(companion, "dead") || companion.hp <= -10) {
    return {
      ok: false,
      code: "COMPANION_DEAD_OR_INVALID",
      errorPt: "Companheiro morto não pode ser incluído como alvo de magia em massa.",
    };
  }
  return {
    ok: true,
    deliveryMode,
    applyToOwner: true,
    applyToCompanion: true,
    companionTetheredAtFiveFeet: false,
    ownerEffect: makeSpellActiveEffect({
      id: `${effectInstanceKey}:mass:${owner.id}`,
      spell,
      casterId: owner.id,
      appliedRound: round,
    }),
    companionEffect: makeSpellActiveEffect({
      id: `${effectInstanceKey}:mass:${companion.id}`,
      spell,
      casterId: owner.id,
      appliedRound: round,
    }),
  };
}

/**
 * Executa um plano de entrega de magia sobre `owner` e/ou `companion` e reconcilia PV de CON
 * em ambos de forma independente (reutilizando `applySharedSpellEffectToCompanion` quando compartilhada).
 */
export function applyCompanionSpellDeliveryPlan(input: {
  state: CombatState;
  owner: Combatant;
  companion: Combatant;
  plan: Extract<CompanionShareSpellPlanResult, { ok: true }>;
  ownerTracking: CompanionConHpTrackingState;
  companionTracking: CompanionConHpTrackingState;
}): {
  ownerConReconciliation: CompanionConHpReconciliationResult;
  companionConReconciliation: CompanionConHpReconciliationResult;
  sharedApplied: boolean;
} {
  const { state, owner, companion, plan } = input;
  let sharedApplied = false;

  if (plan.applyToOwner && plan.ownerEffect) {
    owner.activeEffects = [
      ...(owner.activeEffects ?? []).filter((e) => e.id !== plan.ownerEffect!.id),
      structuredClone(plan.ownerEffect),
    ];
  }

  if (plan.applyToCompanion) {
    if (plan.companionTetheredAtFiveFeet && plan.ownerEffect) {
      sharedApplied = applySharedSpellEffectToCompanion(state, owner, companion, plan.ownerEffect);
    } else if (plan.companionEffect) {
      companion.activeEffects = [
        ...(companion.activeEffects ?? []).filter((e) => e.id !== plan.companionEffect!.id),
        structuredClone(plan.companionEffect),
      ];
    }
  }

  const ownerConReconciliation = reconcileCompanionConDerivedHp(owner, input.ownerTracking);
  const companionConReconciliation = reconcileCompanionConDerivedHp(
    companion,
    input.companionTracking,
  );

  return {
    ownerConReconciliation,
    companionConReconciliation,
    sharedApplied,
  };
}

/**
 * Varre a distância de Compartilhar Magias (`syncSharedSpellsDistance`) e reconcilia imediatamente
 * os PV derivados de CON caso um efeito compartilhado (ex.: Vigor do Urso) tenha expirado por afastamento > 5 pés.
 * Efeitos compartilhados perdidos nunca retornam se o companheiro voltar a 5 pés.
 */
export function sweepSharedSpellsAndReconcileConHp(input: {
  state: CombatState;
  companion: Combatant;
  companionTracking: CompanionConHpTrackingState;
}): {
  expiredSharedEffects: Array<{ companionId: string; effectLabel: string }>;
  companionConReconciliation: CompanionConHpReconciliationResult;
} {
  const expiredSharedEffects = syncSharedSpellsDistance(input.state);
  const companionConReconciliation = reconcileCompanionConDerivedHp(
    input.companion,
    input.companionTracking,
  );
  return { expiredSharedEffects, companionConReconciliation };
}

/**
 * Remove/expira um efeito específico (duração zerada ou Dissipar Magia) e reconcilia imediatamente
 * os PV derivados de CON sem cura grátis e respeitando outros buffs ainda ativos (ex.: individual vs em massa).
 */
export function removeEffectAndReconcileConHp(input: {
  combatant: Combatant;
  effectId: string;
  tracking: CompanionConHpTrackingState;
}): CompanionConHpReconciliationResult {
  input.combatant.activeEffects = (input.combatant.activeEffects ?? []).filter(
    (e) => e.id !== input.effectId,
  );
  return reconcileCompanionConDerivedHp(input.combatant, input.tracking);
}
