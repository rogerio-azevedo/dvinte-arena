import {
  getArmorDailyChargeState,
  getArmorOfDragonshapeVariant,
  resolveArmorDragonshapeEnergyResistance,
} from "./armor-dragonshape";
import { effectiveBab } from "./base-attack";
import { applyAnyspellPreparationsToEntries } from "./anyspell";
import { getClass, SKILLS } from "@/lib/data/srd";
import {
  casterLevelForClass,
  combatantFromBuild,
  summarizeBuild,
  type BuildSummary,
} from "@/lib/game/build-character";
import { ABILITY_LABEL, formatSigned } from "@/lib/game/labels";
import { effectiveCasterProgressions } from "@/lib/game/multiclass";
import { abilityModifier, iterativePenalties } from "./character";
import {
  BONUS_TYPE_LABEL_PT,
  effectiveAbilityBreakdown,
  type BonusTypeTag,
  type ModifierContribution,
} from "./ability-breakdown";
import { effectiveSaveBreakdownDetailed } from "./checks";
import { formatDrLabel, hasCondition, isImmuneToCriticalHits, isImmuneToFlanking, isImmuneToNonlethal, isImmuneToStun } from "./conditions";
import { isInstantaneousOrExpiredEffect, p6ConHpReceipts, sanitizePersistedActiveEffects } from "./effect-duration";
import { getSpell } from "./spells/catalog";
import {
  ENERGY_PROTECTION_LABEL_PT,
  collectActiveEffectDamageReductions,
  collectEffectiveEnergyProtections,
  effectiveAttackDamageDice,
  hasDeathWardProtection,
  hasFreedomOfMovement,
} from "./spells/p1a-rules";
import { hydrateWeaponPropertyVitals } from "./equipment-property-runtime/weapon-lifecycle";
import { weaponAlignmentNegativeLevels } from "./negative-levels";
import { activeNegativeLevels, effectiveSpellResistance, syncNegativeLevelHpShift } from "./spells/p1b-rules";
import {
  combatantAcBreakdown,
  effectiveAttackProfileBreakdown,
  effectiveSpeedBreakdown,
  findActiveMagicCircleAgainstEvil,
  syncLegacyCombatantBuffFields,
} from "./stat-breakdowns";
import {
  COMBAT_ROUND_SECONDS,
  canCastSpellInCurrentForm,
  formatTransformationDurationPt,
  hydrateActiveTransformationOnCombatant,
} from "./transformation";
import {
  getWildShapeEquipmentState,
  type WildShapeEquipmentState,
} from "./wild-shape-equipment";
import { syncConHpFromAbilityShift } from "./ability-damage";
import { getVestige } from "./binder";
import type {
  Ability,
  ActiveEffect,
  ActiveEffectDurationKind,
  AttackKind,
  CharacterBuild,
  CombatState,
  Combatant,
  Condition,
  DamageType,
  ExtraDamageSpec,
  HeroVitals,
  SaveType,
  Size,
} from "./types";

export type EffectiveSheetContextKind =
  | "arena-pve"
  | "arena-local"
  | "arena-coop"
  | "arena-pvp"
  | "gm-combat"
  | "gm-scene"
  | "campaign-hub"
  | "story-combat"
  | "story-camp"
  | "global-sheet";

export type EffectiveSheetViewerRole = "owner" | "ally" | "gm" | "spectator" | "opponent";

export interface StatValueComparison {
  base: number;
  current: number;
  delta: number;
  contributions: ModifierContribution[];
  contextual: ModifierContribution[];
}

export interface EffectiveAbilityComparison {
  ability: Ability;
  label: string;
  baseScore: number | null;
  currentScore: number | null;
  scoreDelta: number;
  baseMod: number;
  currentMod: number;
  modDelta: number;
  contributions: ModifierContribution[];
  contextual: ModifierContribution[];
}

export interface EffectiveHpView {
  baseMaxHp: number;
  currentHp: number;
  currentMaxHp: number;
  maxHpDelta: number;
  /** Sempre separado de `currentHp` e `currentMaxHp` (SRD 3.5). */
  tempHp: number;
  /** Sempre separado dos PV letais (SRD 3.5). */
  nonlethalDamage: number;
  contributions: ModifierContribution[];
}

export interface EffectiveAttackView {
  id: string;
  name: string;
  kind: AttackKind;
  slotId?: string;
  naturalRole?: "primary" | "secondary";
  baseAttackBonus: number;
  currentAttackBonus: number;
  attackDelta: number;
  iterativeBonuses: number[];
  hasExtraAttack: boolean;
  extraAttackSourceLabel?: string;
  extraAttackSuppressedLabels: string[];
  attackContributions: ModifierContribution[];
  attackContextual: ModifierContribution[];
  damageDice: string;
  damageType: DamageType;
  baseDamageBonus: number;
  currentDamageBonus: number;
  damageDelta: number;
  baseDamageText: string;
  currentDamageText: string;
  extraDamage?: ExtraDamageSpec;
  damageContributions: ModifierContribution[];
  damageContextual: ModifierContribution[];
  baseCritRange: number;
  currentCritRange: number;
  critMultiplier: number;
  critText: string;
  critContributions: ModifierContribution[];
  reachFeet: number;
  baseReachFeet: number;
  reachDelta: number;
  rangeIncrement: number;
}

export interface EffectiveSpeedModeView {
  mode: "land" | "climb" | "swim" | "fly" | "burrow";
  labelPt: string;
  baseFeet: number;
  currentFeet: number;
  deltaFeet: number;
  contributions: ModifierContribution[];
}

export interface EffectiveSkillView {
  id: string;
  name: string;
  ability: Ability;
  ranks: number;
  classSkill: boolean;
  baseTotal: number;
  currentTotal: number;
  delta: number;
  contributions: ModifierContribution[];
  contextual: ModifierContribution[];
}

export interface EffectiveSpellProgressionView {
  listId: string;
  labelPt: string;
  caster: "arcane" | "divine";
  casting: "prepared" | "spontaneous";
  spellAbility: Ability;
  baseCasterLevel: number;
  currentCasterLevel: number;
  casterLevelDelta: number;
  baseAbilityMod: number;
  currentAbilityMod: number;
  abilityModDelta: number;
  dcByCircle: {
    circle: number;
    baseDc: number;
    currentDc: number;
    delta: number;
    canCastByAbility: boolean;
  }[];
  spellFocusSchool?: string;
  spellFocusBonus?: number;
  notesPt: string[];
}

export type EffectiveDurationDisplayKind = ActiveEffectDurationKind;

export interface EffectiveDurationInfo {
  kind: EffectiveDurationDisplayKind;
  remainingRounds: number | null;
  totalRounds: number | null;
  remainingSeconds: number | null;
  totalSeconds: number | null;
  labelPt: string;
  /** Rótulo da duração inicial quando conhecida (ex.: "24h", "13 min", "26 rod.") para leitura restante/inicial. */
  initialLabelPt: string | null;
  /** Chave crescente de expiração (menor expira antes; indefinido/permanente no final). */
  sortOrderSeconds: number;
  /** Alerta de expiração iminente (efeito finito com ≤ 3 rodadas / ≤ 18s restantes). */
  expiringSoon: boolean;
  /** Alerta crítico (efeito finito na última rodada: ≤ 1 rodada / ≤ 6s). */
  expiresNextRound: boolean;
  isLongDuration: boolean;
  isPermanent: boolean;
  isPersistent24h: boolean;
  /** Indica magia estendida (Estender Magia / DMM Estender) quando sinalizada no efeito. */
  isExtended: boolean;
  /** Badge opcional de origem metamágica (ex.: "Persistida (DMM)", "Persistida (24h)", "Estendida"). */
  metamagicBadgePt?: string;
}

export type EffectiveEffectCategory =
  | "buff"
  | "debuff"
  | "condition"
  | "transformation"
  | "aura"
  | "resource";

export interface EffectiveActiveEffectItem {
  id: string;
  effectSpecId: string;
  name: string;
  icon: string;
  category: EffectiveEffectCategory;
  polarity: "positive" | "negative" | "neutral";
  bonusTypeLabelPt?: string;
  originLabelPt: string;
  duration: EffectiveDurationInfo;
  dispellable: boolean;
  school?: string;
  casterLevel?: number;
  descriptionPt: string;
  affectedFields: string[];
  effectiveState: "applied" | "partial" | "suppressed" | "contextual" | "info";
  stackingNotesPt: string[];
  manualNotesPt: string[];
}

export interface EffectiveSheetCapabilities {
  hasLiveState: boolean;
  inCombat: boolean;
  isTransformed: boolean;
  transformationLabelPt?: string;
  equipmentMelded: boolean;
  canCastInCurrentForm: boolean;
  spellcastingBlockReasonPt?: string;
  immunitiesPt: string[];
  damageReductionsPt: string[];
  energyResistancesPt: string[];
  energyImmunitiesPt: string[];
  energyVulnerabilitiesPt: string[];
  spellResistance: number;
  limitationsPt: string[];
}

export interface EffectiveSheetView {
  schemaVersion: 1;
  actorId: string;
  actorName: string;
  context: EffectiveSheetContextKind;
  viewerRole: EffectiveSheetViewerRole;
  revision: string;
  round: number | null;
  hasLiveState: boolean;
  liveStateLabelPt: string;
  hasAnyDifference: boolean;
  size: { base: Size; current: Size; changed: boolean };
  creatureType: { base: string; current: string; changed: boolean };
  abilities: Record<Ability, EffectiveAbilityComparison>;
  hp: EffectiveHpView;
  ac: {
    normal: StatValueComparison;
    touch: StatValueComparison;
    flatFooted: StatValueComparison;
    currentlyFlatFooted: boolean;
    currentEffectiveAc: number;
  };
  initiative: StatValueComparison;
  saves: Record<SaveType, StatValueComparison>;
  bab: {
    base: number;
    current: number;
    delta: number;
    iterativeBonuses: number[];
  };
  attacks: EffectiveAttackView[];
  speed: {
    primary: EffectiveSpeedModeView;
    modes: EffectiveSpeedModeView[];
  };
  skills: EffectiveSkillView[];
  spellcasting: EffectiveSpellProgressionView[];
  activeEffects: EffectiveActiveEffectItem[];
  capabilities: EffectiveSheetCapabilities;
  /** Máscara autoritativa por instância de equipamento na forma ativa (Wild / Fecho Selvagem / Fundido / Compatível / Indisponível). */
  equipmentStatus?: WildShapeEquipmentState;
  redacted?: boolean;
}

const ALL_ABILITIES: readonly Ability[] = ["str", "dex", "con", "int", "wis", "cha"];

const DAMAGE_TYPE_LABEL: Record<DamageType, string> = {
  slashing: "cortante",
  piercing: "perfurante",
  bludgeoning: "concussão",
  fire: "fogo",
  cold: "frio",
  electricity: "eletricidade",
  acid: "ácido",
  sonic: "sônico",
  force: "energia",
  magic: "mágico",
  hellfire: "fogo infernal",
};
const HOURS_24_SECONDS = 24 * 3600;
const HOURS_24_ROUNDS = HOURS_24_SECONDS / COMBAT_ROUND_SECONDS; // 14400
const LONG_DURATION_THRESHOLD_SECONDS = 3600; // >= 1h

const CONDITION_META_PT: Record<
  Condition,
  { namePt: string; icon: string; polarity: "positive" | "negative" | "neutral"; descPt: string; fields: string[] }
> = {
  "flat-footed": {
    namePt: "Surpreso",
    icon: "⚡",
    polarity: "negative",
    descPt: "Perde bônus de Destreza e esquiva na CA até agir (salvo Esquiva Sobrenatural).",
    fields: ["CA"],
  },
  prone: {
    namePt: "Caído",
    icon: "↓",
    polarity: "negative",
    descPt: "−4 em ataques corpo a corpo; −4 CA vs corpo a corpo e +4 CA vs distância.",
    fields: ["CA", "Ataques"],
  },
  grappled: {
    namePt: "Agarrado",
    icon: "⛓",
    polarity: "negative",
    descPt: "Movimento bloqueado; sem Destreza na CA contra terceiros; ataques restritos.",
    fields: ["CA", "Ataques", "Deslocamento"],
  },
  pinned: {
    namePt: "Imobilizado",
    icon: "⛓",
    polarity: "negative",
    descPt: "−4 na CA e sem bônus de Destreza na CA; ações severamente limitadas.",
    fields: ["CA", "Ações"],
  },
  dying: {
    namePt: "Morrendo",
    icon: "☠",
    polarity: "negative",
    descPt: "Inconsciente com PV negativos; perde 1 PV/rodada até estabilizar.",
    fields: ["PV", "Ações"],
  },
  stable: {
    namePt: "Estável",
    icon: "✚",
    polarity: "neutral",
    descPt: "Inconsciente mas parou de perder PV.",
    fields: ["PV"],
  },
  dead: {
    namePt: "Morto",
    icon: "☠",
    polarity: "negative",
    descPt: "Fora de combate.",
    fields: ["PV"],
  },
  disabled: {
    namePt: "Incapacitado (0 PV)",
    icon: "⚠",
    polarity: "negative",
    descPt: "Apenas 1 ação padrão ou de movimento; ação extenuante causa 1 de dano.",
    fields: ["PV", "Ações"],
  },
  staggered: {
    namePt: "Cambaleante",
    icon: "⚠",
    polarity: "negative",
    descPt: "Dano não letal igual aos PV atuais; apenas 1 ação padrão ou de movimento.",
    fields: ["Ações"],
  },
  unconscious: {
    namePt: "Inconsciente",
    icon: "💤",
    polarity: "negative",
    descPt: "Indefeso e incapaz de agir.",
    fields: ["CA", "Ações"],
  },
  helpless: {
    namePt: "Indefeso",
    icon: "⚠",
    polarity: "negative",
    descPt: "Perde bônus de Destreza na CA; vulnerável a golpe de misericórdia.",
    fields: ["CA"],
  },
  sleeping: {
    namePt: "Dormindo",
    icon: "💤",
    polarity: "negative",
    descPt: "Indefeso até despertar.",
    fields: ["CA", "Ações"],
  },
  blinded: {
    namePt: "Cego",
    icon: "👁",
    polarity: "negative",
    descPt: "Perde Destreza na CA e sofre penalidades severas de percepção/ataque.",
    fields: ["CA", "Perícias"],
  },
  dazed: {
    namePt: "Pasmado",
    icon: "✦",
    polarity: "negative",
    descPt: "Não pode agir no turno, mas não sofre penalidades na CA.",
    fields: ["Ações"],
  },
  stunned: {
    namePt: "Atordoado",
    icon: "✦",
    polarity: "negative",
    descPt: "−2 na CA, perde bônus de Destreza na CA e não pode agir.",
    fields: ["CA", "Ações"],
  },
  laughing: {
    namePt: "Gargalhando",
    icon: "☺",
    polarity: "negative",
    descPt: "Gargalhada Histérica: não pode agir; fica prostrado, mas não indefeso.",
    fields: ["Ações"],
  },
  rebuked: {
    namePt: "Repreendido",
    icon: "✦",
    polarity: "negative",
    descPt: "Acovardado: não age nem ameaça, −2 na CA e perde o bônus de Destreza. Não é um efeito mental de medo.",
    fields: ["CA", "Ações"],
  },
  paralyzed: {
    namePt: "Paralisado",
    icon: "⛓",
    polarity: "negative",
    descPt: "Indefeso e incapaz de mover-se ou agir.",
    fields: ["CA", "Ações", "Deslocamento"],
  },
  petrified: {
    namePt: "Petrificado",
    icon: "🪨",
    polarity: "negative",
    descPt: "Transformado em pedra; inconsciente e indefeso.",
    fields: ["CA", "Ações"],
  },
  engulfed: {
    namePt: "Engolfado",
    icon: "🫧",
    polarity: "negative",
    descPt: "Preso no interior da criatura e sujeito a dano recorrente.",
    fields: ["PV", "Deslocamento"],
  },
  shaken: {
    namePt: "Abalado",
    icon: "😨",
    polarity: "negative",
    descPt: "−2 em testes de resistência (e em jogadas de ataque/perícia em mesa).",
    fields: ["TRs"],
  },
  frightened: {
    namePt: "Assustado",
    icon: "😨",
    polarity: "negative",
    descPt: "−2 em testes de resistência; foge da fonte de medo.",
    fields: ["TRs"],
  },
  panicked: {
    namePt: "Apavorado",
    icon: "😱",
    polarity: "negative",
    descPt: "−2 em testes de resistência; fuga desesperada.",
    fields: ["TRs"],
  },
  fatigued: {
    namePt: "Fatigado",
    icon: "😓",
    polarity: "negative",
    descPt: "−2 em Força e Destreza; não pode correr nem fazer investida.",
    fields: ["FOR", "DES", "CA", "Ref"],
  },
  exhausted: {
    namePt: "Exausto",
    icon: "🥵",
    polarity: "negative",
    descPt: "−6 em Força e Destreza; metade do deslocamento; não pode correr nem fazer investida.",
    fields: ["FOR", "DES", "CA", "Ref", "Desloc."],
  },
  deafened: {
    namePt: "Surdo",
    icon: "🔇",
    polarity: "negative",
    descPt: "−4 na iniciativa; 20% de chance de falha em magias com componente verbal.",
    fields: ["Inic.", "Magias (V)"],
  },
  diseased: {
    namePt: "Doente",
    icon: "☣",
    polarity: "negative",
    descPt: "Afligido por doença ativa (requer Remover Doença ou Cura Completa em Massa).",
    fields: ["Vitalidade"],
  },
  confused: {
    namePt: "Confuso",
    icon: "🌀",
    polarity: "negative",
    descPt: "Aflição mental que compromete ações coordenadas (removível por Restauração Maior / Cura Completa em Massa).",
    fields: ["Mental"],
  },
  raging: {
    namePt: "Fúria",
    icon: "🔥",
    polarity: "positive",
    descPt: "+4 FOR, +4 CON, +2 Vontade (moral), −2 CA e +2 PV/nível temporários de Fúria.",
    fields: ["FOR", "CON", "PV", "CA", "Fort", "Vont", "Ataques"],
  },
  entangled: {
    namePt: "Enredado",
    icon: "🕸",
    polarity: "negative",
    descPt: "−4 em Destreza e deslocamento reduzido à metade (salvo Movimentação Livre).",
    fields: ["DES", "CA", "Ref", "Deslocamento"],
  },
  charging: {
    namePt: "Investida",
    icon: "⚔",
    polarity: "neutral",
    descPt: "−2 na CA até o início do próximo turno após investir.",
    fields: ["CA"],
  },
  "total-defense": {
    namePt: "Defesa Total",
    icon: "🛡",
    polarity: "positive",
    descPt: "+4 de esquiva na CA até o início do próximo turno.",
    fields: ["CA"],
  },
  withdrawing: {
    namePt: "Retirada",
    icon: "🏃",
    polarity: "neutral",
    descPt: "Recuo tático evitando AoO no quadrado inicial.",
    fields: ["Deslocamento"],
  },
};

function formatDurationSecondsPt(seconds: number, rounds: number | null): string {
  const sec = Math.max(0, Math.floor(seconds));
  if (sec >= 3600) {
    const hours = Math.floor(sec / 3600);
    const mins = Math.floor((sec % 3600) / 60);
    return mins > 0 ? `${hours}h ${mins}min` : `${hours}h`;
  }
  if (sec >= 60) {
    const mins = Math.floor(sec / 60);
    const remSec = sec % 60;
    const remRounds = rounds ?? Math.ceil(sec / COMBAT_ROUND_SECONDS);
    if (remSec === 0) return `${mins} min (${remRounds} rod.)`;
    return `${mins} min ${remSec}s (${remRounds} rod.)`;
  }
  const r = rounds ?? Math.max(1, Math.ceil(sec / COMBAT_ROUND_SECONDS));
  return `${r} rod. (${sec}s)`;
}

const EXPIRING_SOON_SECONDS = 3 * COMBAT_ROUND_SECONDS; // <= 3 rodadas (18s)

function formatCompactDurationPt(seconds: number, rounds: number | null): string {
  const sec = Math.max(0, Math.floor(seconds));
  if (sec >= 3600) {
    const hours = Math.floor(sec / 3600);
    const mins = Math.floor((sec % 3600) / 60);
    return mins > 0 ? `${hours}h${mins}m` : `${hours}h`;
  }
  if (sec >= 60) {
    const mins = Math.floor(sec / 60);
    const remSec = sec % 60;
    return remSec === 0 ? `${mins} min` : `${mins}m ${remSec}s`;
  }
  const r = rounds ?? Math.max(1, Math.ceil(sec / COMBAT_ROUND_SECONDS));
  return `${r} rod.`;
}

function resolveMetamagicBadge(
  eff: ActiveEffect,
  isPersistent24h: boolean,
): { isExtended: boolean; metamagicBadgePt?: string } {
  const meta = eff.metamagic;
  const isExtended = meta?.featId === "extend-spell";
  if (isPersistent24h) {
    return {
      isExtended: false,
      metamagicBadgePt: meta?.paidWithDmm ? "Persistida (DMM)" : "Persistida (24h)",
    };
  }
  if (isExtended) {
    return {
      isExtended: true,
      metamagicBadgePt: meta?.paidWithDmm ? "Estendida (DMM)" : "Estendida",
    };
  }
  return { isExtended: false };
}

/**
 * Classifica rigorosamente a duração de um `ActiveEffect` sem jamais interpretar `null`
 * automaticamente como permanente.
 */
export function classifyEffectDuration(eff: ActiveEffect): EffectiveDurationInfo {
  const explicitKind = eff.durationKind;
  const remRounds = typeof eff.remainingRounds === "number" ? Math.max(0, eff.remainingRounds) : null;
  const totRounds = typeof eff.durationRounds === "number" ? Math.max(0, eff.durationRounds) : null;
  const remSeconds =
    typeof eff.remainingSeconds === "number"
      ? Math.max(0, Math.floor(eff.remainingSeconds))
      : remRounds !== null
        ? remRounds * COMBAT_ROUND_SECONDS
        : null;
  const totSeconds =
    typeof eff.durationSeconds === "number"
      ? Math.max(0, Math.floor(eff.durationSeconds))
      : totRounds !== null
        ? totRounds * COMBAT_ROUND_SECONDS
        : null;
  const initialLabelPt =
    totSeconds !== null && totSeconds > 0 ? formatCompactDurationPt(totSeconds, totRounds) : null;

  if (explicitKind === "permanent") {
    return {
      kind: "permanent",
      remainingRounds: null,
      totalRounds: null,
      remainingSeconds: null,
      totalSeconds: null,
      labelPt: "Permanente",
      initialLabelPt: null,
      sortOrderSeconds: Number.MAX_SAFE_INTEGER - 2,
      expiringSoon: false,
      expiresNextRound: false,
      isLongDuration: true,
      isPermanent: true,
      isPersistent24h: false,
      isExtended: false,
    };
  }

  if (explicitKind === "concentration") {
    const expiringSoon = remSeconds !== null && remSeconds > 0 && remSeconds <= EXPIRING_SOON_SECONDS;
    const expiresNextRound = remSeconds !== null && remSeconds > 0 && remSeconds <= COMBAT_ROUND_SECONDS;
    return {
      kind: "concentration",
      remainingRounds: remRounds,
      totalRounds: totRounds,
      remainingSeconds: remSeconds,
      totalSeconds: totSeconds,
      labelPt:
        remSeconds !== null
          ? `Concentração (até ${formatDurationSecondsPt(remSeconds, remRounds)})`
          : "Concentração",
      initialLabelPt,
      sortOrderSeconds: remSeconds ?? Number.MAX_SAFE_INTEGER - 4,
      expiringSoon,
      expiresNextRound,
      isLongDuration: Boolean(remSeconds && remSeconds >= LONG_DURATION_THRESHOLD_SECONDS),
      isPermanent: false,
      isPersistent24h: false,
      isExtended: false,
    };
  }

  if (explicitKind === "sustained") {
    const expiringSoon = remSeconds !== null && remSeconds > 0 && remSeconds <= EXPIRING_SOON_SECONDS;
    const expiresNextRound = remSeconds !== null && remSeconds > 0 && remSeconds <= COMBAT_ROUND_SECONDS;
    return {
      kind: "sustained",
      remainingRounds: remRounds,
      totalRounds: totRounds,
      remainingSeconds: remSeconds,
      totalSeconds: totSeconds,
      labelPt:
        remSeconds !== null
          ? `Mantido (${formatDurationSecondsPt(remSeconds, remRounds)})`
          : "Mantido",
      initialLabelPt,
      sortOrderSeconds: remSeconds ?? Number.MAX_SAFE_INTEGER - 3,
      expiringSoon,
      expiresNextRound,
      isLongDuration: true,
      isPermanent: false,
      isPersistent24h: false,
      isExtended: false,
    };
  }

  const isExplicitPersistent24h =
    explicitKind === "hours-24" ||
    Boolean(eff.isPersistentSpell) ||
    eff.metamagic?.featId === "persistent-spell" ||
    (totRounds === HOURS_24_ROUNDS && remSeconds !== null);

  if (isExplicitPersistent24h) {
    const sec = remSeconds ?? HOURS_24_SECONDS;
    const meta = resolveMetamagicBadge(eff, true);
    return {
      kind: "hours-24",
      remainingRounds: remRounds ?? Math.ceil(sec / COMBAT_ROUND_SECONDS),
      totalRounds: totRounds ?? HOURS_24_ROUNDS,
      remainingSeconds: sec,
      totalSeconds: totSeconds ?? HOURS_24_SECONDS,
      labelPt: `${formatDurationSecondsPt(sec, remRounds)} · Persistente 24h`,
      initialLabelPt: initialLabelPt ?? "24h",
      sortOrderSeconds: sec,
      expiringSoon: sec > 0 && sec <= EXPIRING_SOON_SECONDS,
      expiresNextRound: sec > 0 && sec <= COMBAT_ROUND_SECONDS,
      isLongDuration: true,
      isPermanent: false,
      isPersistent24h: true,
      isExtended: false,
      ...(meta.metamagicBadgePt ? { metamagicBadgePt: meta.metamagicBadgePt } : {}),
    };
  }

  if (explicitKind === "unknown-gm" || remSeconds === null) {
    return {
      kind: "unknown-gm",
      remainingRounds: null,
      totalRounds: totRounds,
      remainingSeconds: null,
      totalSeconds: totSeconds,
      labelPt: "Duração indefinida (Mestre)",
      initialLabelPt,
      sortOrderSeconds: Number.MAX_SAFE_INTEGER - 1,
      expiringSoon: false,
      expiresNextRound: false,
      isLongDuration: false,
      isPermanent: false,
      isPersistent24h: false,
      isExtended: false,
    };
  }

  const inferredKind: EffectiveDurationDisplayKind =
    explicitKind === "days"
      ? "days"
      : explicitKind === "hours" || remSeconds >= 3600
        ? "hours"
        : explicitKind === "minutes" || remSeconds >= 60
          ? "minutes"
          : "rounds";
  const meta = resolveMetamagicBadge(eff, false);

  const formatDaysLabel = (sec: number): string => {
    const days = Math.floor(sec / 86400);
    const remHours = Math.floor((sec % 86400) / 3600);
    if (days >= 1) {
      return remHours > 0 ? `${days}d ${remHours}h` : `${days}d`;
    }
    return formatDurationSecondsPt(sec, remRounds);
  };

  return {
    kind: inferredKind,
    remainingRounds: remRounds ?? Math.ceil(remSeconds / COMBAT_ROUND_SECONDS),
    totalRounds: totRounds,
    remainingSeconds: remSeconds,
    totalSeconds: totSeconds,
    labelPt: inferredKind === "days" ? formatDaysLabel(remSeconds) : formatDurationSecondsPt(remSeconds, remRounds),
    initialLabelPt:
      inferredKind === "days" && totSeconds !== null && totSeconds >= 86400
        ? formatDaysLabel(totSeconds)
        : initialLabelPt,
    sortOrderSeconds: remSeconds,
    expiringSoon: remSeconds > 0 && remSeconds <= EXPIRING_SOON_SECONDS,
    expiresNextRound: remSeconds > 0 && remSeconds <= COMBAT_ROUND_SECONDS,
    isLongDuration: remSeconds >= LONG_DURATION_THRESHOLD_SECONDS,
    isPermanent: false,
    isPersistent24h: false,
    isExtended: meta.isExtended,
    ...(meta.metamagicBadgePt ? { metamagicBadgePt: meta.metamagicBadgePt } : {}),
  };
}

/**
 * Sanitiza `ActiveEffect[]` na fronteira de projeção para jogadores:
 * - Remove efeitos marcados como `hiddenFromPlayers` ou `visibility === "gm-only"`.
 * - Remove efeitos `visibility === "owner-only"` se o visualizador não for dono nem Mestre.
 * - Oculta `sourceActorId` (e marca `sourceHiddenFromPlayers: true`) quando a origem é unidade oculta/secreta.
 */
export function sanitizeActiveEffectsForViewer(
  effects: readonly ActiveEffect[] | undefined,
  opts: {
    viewerRole: "gm" | "player";
    isOwner?: boolean;
    hiddenActorIds?: ReadonlySet<string>;
  },
): ActiveEffect[] {
  if (!effects || effects.length === 0) return [];
  if (opts.viewerRole === "gm") return structuredClone([...effects]).map(effect=>{delete effect.enlargeSelfCarryReceipt;delete effect.mesaAlignWeaponCarry;return effect;});
  const safe: ActiveEffect[] = [];
  for (const eff of effects) {
    if (eff.hiddenFromPlayers || eff.visibility === "gm-only") continue;
    if (eff.visibility === "owner-only" && !opts.isOwner) continue;
    const cloned = structuredClone(eff);
    // Internal clock carries caster/tied initiative IDs and cannot be exposed
    // in a player-facing sheet or fog projection; remaining seconds suffice.
    delete cloned.conditionClock;
    delete cloned.fleshrakerPoisonExposureTurnIndex;
    delete cloned.hideWardPrivate;
    delete cloned.enlargeSelfCarryReceipt;
    delete cloned.mesaAlignWeaponCarry;
    delete cloned.untrackedConditionClaims;
    const hiddenController = Boolean(
      cloned.mentalInfluence &&
        opts.hiddenActorIds?.has(cloned.mentalInfluence.controllerActorId),
    );
    const hiddenShieldCaster = Boolean(
      cloned.shieldOtherLink &&
        opts.hiddenActorIds?.has(cloned.shieldOtherLink.casterId),
    );
    const sourceHidden =
      Boolean(cloned.sourceHiddenFromPlayers) ||
      Boolean(cloned.sourceActorId && opts.hiddenActorIds?.has(cloned.sourceActorId)) ||
      hiddenController ||
      hiddenShieldCaster;
    if (sourceHidden) {
      delete cloned.sourceActorId;
      cloned.sourceHiddenFromPlayers = true;
      if (cloned.sourceLabel && !/^(Magia|Poção|Pergaminho|Varinha|Condição|Efeito)$/i.test(cloned.sourceLabel)) {
        cloned.sourceLabel = "Origem oculta";
      }
    }
    if (hiddenController && cloned.mentalInfluence) {
      cloned.mentalInfluence = {
        ...cloned.mentalInfluence,
        controllerActorId: "origem-oculta",
      };
    }
    if (hiddenShieldCaster && cloned.shieldOtherLink) {
      cloned.shieldOtherLink = {
        ...cloned.shieldOtherLink,
        casterId: "origem-oculta",
      };
    }
    if (!opts.isOwner && cloned.sizeGrowthSnapshot) {
      delete cloned.sizeGrowthSnapshot;
    }
    safe.push(cloned);
  }
  return safe;
}

/**
 * Reidrata um `Combatant` somente leitura a partir de `CharacterBuild` + `HeroVitals`
 * (ex.: mesa fora de combate / acampamento / hub de campanha) sem nenhuma escrita ou tick.
 */
export function hydrateReadOnlyCombatantFromVitals(
  build: CharacterBuild,
  vitals: HeroVitals,
): Combatant {
  const combatant = combatantFromBuild(build, { x: 0, y: 0 });
  combatant.flatFooted = false;
  if (combatant.turnUndeadMax !== undefined) {
    combatant.turnUndeadSpent = Math.max(0, Math.floor(vitals.dailyClassResources?.turnUndeadSpent ?? 0));
    combatant.turnUndeadRemaining = Math.max(0, combatant.turnUndeadMax - combatant.turnUndeadSpent);
  }
  if (combatant.greaterTurningMax !== undefined) {
    combatant.greaterTurningSpent = Math.max(0, Math.floor(vitals.dailyClassResources?.greaterTurningSpent ?? 0));
    combatant.greaterTurningRemaining = Math.max(0, combatant.greaterTurningMax - combatant.greaterTurningSpent);
  }
  if (vitals.abilityDamage && Object.keys(vitals.abilityDamage).length > 0) {
    combatant.abilityDamage = { ...vitals.abilityDamage };
  }
  if (vitals.abilityDrain && Object.keys(vitals.abilityDrain).length > 0) {
    combatant.abilityDrain = { ...vitals.abilityDrain };
  }
  if (combatant.abilityDamage?.con || combatant.abilityDrain?.con) {
    syncConHpFromAbilityShift(combatant);
  }
  if ((vitals.negativeLevels ?? 0) > 0) {
    combatant.negativeLevels = Math.max(0, Math.floor(vitals.negativeLevels!));
    syncNegativeLevelHpShift(combatant);
  }
  if ((vitals.drainedLevels ?? 0) > 0) {
    combatant.drainedLevels = Math.max(0, Math.floor(vitals.drainedLevels!));
    if (vitals.drainedLevelAgeDays !== undefined) {
      combatant.drainedLevelAgeDays = vitals.drainedLevelAgeDays;
    }
  }
  if ((vitals.deathLostLevels ?? 0) > 0) combatant.deathLostLevels = vitals.deathLostLevels;
  if ((vitals.deathLostCon ?? 0) > 0) combatant.deathLostCon = vitals.deathLostCon;
  if (vitals.activeTransformation) {
    hydrateActiveTransformationOnCombatant(combatant, vitals.activeTransformation);
  }
  const restoredEffects = sanitizePersistedActiveEffects(vitals.activeEffects);
  combatant.maxHp += p6ConHpReceipts(restoredEffects);
  combatant.hp = Math.min(combatant.maxHp, vitals.currentHp);
  combatant.tempHp = Math.max(0, Math.floor(vitals.tempHp ?? 0));
  combatant.tempHpSources = vitals.tempHpSources ? structuredClone(vitals.tempHpSources) : undefined;
  combatant.nonlethalDamage = Math.max(0, Math.floor(vitals.nonlethalDamage ?? 0));
  combatant.conditions = [...vitals.conditions];
  if (restoredEffects.length > 0) {
    combatant.activeEffects = restoredEffects;
  }
  syncLegacyCombatantBuffFields(combatant);
  hydrateWeaponPropertyVitals(combatant,vitals);
  if (vitals.anyspellPreparations && combatant.preparedEntries?.length) {
    combatant.preparedEntries = applyAnyspellPreparationsToEntries(combatant.preparedEntries, vitals.anyspellPreparations, { restEpoch: vitals.spellRestEpoch });
    // Keep legacy spell counters aligned to the source-of-truth entries before applying spent IDs.
    const spellIds = new Set(combatant.preparedEntries.filter((entry) => entry.viaAnyspell && entry.executable).map((entry) => entry.spellId));
    for (const spellId of spellIds) {
      const count = combatant.preparedEntries.filter((entry) => entry.spellId === spellId && entry.executable && !entry.spent).length;
      const legacy = combatant.spells.find((spell) => spell.id === spellId);
      if (legacy) legacy.remaining = Math.max(legacy.remaining, count);
      else if (count > 0) combatant.spells.push({ id: spellId, remaining: count });
    }
  }
  if (vitals.spentPreparedEntryIds?.length && combatant.preparedEntries?.length) {
    const spentSet = new Set(vitals.spentPreparedEntryIds);
    for (const entry of combatant.preparedEntries) {
      if (spentSet.has(entry.entryId)) entry.spent = true;
    }
    for (const spell of combatant.spells) {
      const unspent = combatant.preparedEntries.filter(
        (e) => e.spellId === spell.id && e.executable && !e.spent,
      ).length;
      spell.remaining = Math.min(spell.remaining, unspent);
    }
  }
  if (combatant.spellcasting === "spontaneous" && vitals.spentSpontaneousSlots) {
    for (const slot of combatant.spellSlots) {
      const spent = vitals.spentSpontaneousSlots[String(slot.level)] ?? 0;
      slot.remaining = Math.max(0, slot.max - spent);
    }
  }
  return combatant;
}

function formatCritText(critRange: number, critMultiplier: number): string {
  return critRange < 20 ? `${critRange}–20/×${critMultiplier}` : `20/×${critMultiplier}`;
}

function formatDamageText(dice: string, bonus: number): string {
  if (bonus === 0) return dice;
  return `${dice} ${formatSigned(bonus)}`;
}

function resolveEffectAffectedFields(eff: ActiveEffect): string[] {
  const fields: string[] = [];
  if (eff.abilityBonus) {
    for (const ab of ALL_ABILITIES) {
      if (eff.abilityBonus[ab]) fields.push(ABILITY_LABEL[ab]);
    }
  }
  if (
    eff.acBonus ||
    eff.luckAcBonus ||
    eff.deflectionBonus ||
    eff.naturalArmorBonus ||
    eff.armorBonus ||
    eff.shieldBonus ||
    eff.armorEnhancementBonus ||
    eff.shieldEnhancementBonus ||
    eff.slowed ||
    eff.magicCircleAgainstEvilRadiusFeet ||
    eff.protectionFromEvil ||
    eff.alignmentWard ||
    eff.rangedAttackRollMissChancePercent ||
    eff.meleeAttackerPenalty
  ) {
    fields.push("CA");
  }
  if (eff.abilitySizeBonus) {
    for (const ab of ALL_ABILITIES) {
      if (eff.abilitySizeBonus[ab]) fields.push(ABILITY_LABEL[ab]);
    }
  }
  if (eff.baseAttackBonusEqualsLevel) fields.push("BBA");
  if (eff.attackBonus || eff.meleeAttackBonus || eff.extraAttack || eff.extraMeleeAttack || eff.slowed) {
    fields.push("Ataques");
  }
  if (eff.meleeDamageBonus || eff.weaponDamageBonus || eff.doublesWeaponCritRange || eff.makesWeaponMagical) {
    fields.push("Dano/Crítico");
  }
  if (
    eff.saveBonus ||
    eff.fearSaveBonus ||
    eff.refBonus ||
    eff.slowed ||
    eff.magicCircleAgainstEvilRadiusFeet ||
    eff.protectionFromEvil ||
    eff.alignmentWard
  ) {
    fields.push("TRs");
  }
  if (eff.damageReductionEffect) fields.push("RD");
  if (eff.energyResistance || eff.energyAbsorption) fields.push("Resistência Elemental");
  if (eff.shieldOtherLink) fields.push("PV/Vínculo");
  if (
    eff.grantsDeathWard ||
    eff.grantsFreedomOfMovement ||
    eff.grantsFearImmunity ||
    eff.grantsMindBlank ||
    eff.spellImmunitySpellIds?.length
  ) {
    fields.push("Imunidades");
  }
  if (eff.skillBonus) fields.push("Perícias");
  if (eff.jumpEnhancementBonus) fields.push("Saltar");
  if (eff.abilityCheckBonus) fields.push("Testes de Atributo");
  if (eff.speedBonus || eff.slowed || eff.grantsFlight) {
    fields.push("Deslocamento");
  }
  if (eff.grantsFlight) {
    fields.push("Voo");
  }
  if (eff.featherFall) {
    fields.push("Queda Suave");
  }
  if (eff.antimagicFieldRadiusFeet) {
    fields.push("Antimagia");
  }
  if (eff.fastHealing || eff.dotDamageDice) {
    fields.push("PV");
  }
  if (eff.blocksMagicMissile) {
    fields.push("Bloqueia Mísseis Mágicos");
  }
  for (const cond of eff.conditions) {
    for (const f of CONDITION_META_PT[cond]?.fields ?? []) {
      if (!fields.includes(f)) fields.push(f);
    }
  }
  if (eff.effectSpecId.startsWith("spell:light") || eff.effectSpecId.startsWith("spell:daylight") || eff.effectSpecId.startsWith("spell:dark")) {
    fields.push("Visão/Luz");
  }
  if (eff.effectSpecId === "spell:see-invisibility" || eff.effectSpecId === "invocation:see-the-unseen") {
    fields.push("Percepção");
  }
  return Array.from(new Set(fields));
}

function inferEffectPolarity(eff: ActiveEffect): "positive" | "negative" | "neutral" {
  const hasNeg =
    Boolean(eff.slowed) ||
    Boolean(eff.dotDamageDice) ||
    (eff.attackBonus ?? 0) < 0 ||
    (eff.meleeAttackBonus ?? 0) < 0 ||
    (eff.meleeDamageBonus ?? 0) < 0 ||
    (eff.weaponDamageBonus ?? 0) < 0 ||
    (eff.acBonus ?? 0) < 0 ||
    (eff.saveBonus ?? 0) < 0 ||
    (eff.fearSaveBonus ?? 0) < 0 ||
    (eff.skillBonus ?? 0) < 0 ||
    (eff.abilityCheckBonus ?? 0) < 0 ||
    Object.values(eff.abilityBonus ?? {}).some((v) => (v ?? 0) < 0) ||
    eff.conditions.some((c) => CONDITION_META_PT[c]?.polarity === "negative");
  const hasPos =
    (eff.attackBonus ?? 0) > 0 ||
    (eff.meleeAttackBonus ?? 0) > 0 ||
    (eff.meleeDamageBonus ?? 0) > 0 ||
    (eff.weaponDamageBonus ?? 0) > 0 ||
    (eff.acBonus ?? 0) > 0 ||
    (eff.luckAcBonus ?? 0) > 0 ||
    (eff.deflectionBonus ?? 0) > 0 ||
    (eff.naturalArmorBonus ?? 0) > 0 ||
    (eff.armorBonus ?? 0) > 0 ||
    (eff.shieldBonus ?? 0) > 0 ||
    (eff.armorEnhancementBonus ?? 0) > 0 ||
    (eff.shieldEnhancementBonus ?? 0) > 0 ||
    (eff.saveBonus ?? 0) > 0 ||
    (eff.fearSaveBonus ?? 0) > 0 ||
    (eff.refBonus ?? 0) > 0 ||
    (eff.speedBonus ?? 0) > 0 ||
    Boolean(eff.extraAttack) ||
    Boolean(eff.extraMeleeAttack) ||
    (eff.fastHealing ?? 0) > 0 ||
    Boolean(eff.blocksMagicMissile) ||
    Boolean(eff.doublesWeaponCritRange) ||
    Boolean(eff.magicCircleAgainstEvilRadiusFeet) ||
    Boolean(eff.protectionFromEvil) ||
    Boolean(eff.alignmentWard) ||
    Boolean(eff.rangedAttackRollMissChancePercent) ||
    Boolean(eff.grantsMindBlank) ||
    Boolean(eff.energyResistance) ||
    Boolean(eff.energyAbsorption) ||
    Boolean(eff.damageReductionEffect) ||
    Boolean(eff.shieldOtherLink) ||
    Boolean(eff.grantsDeathWard) ||
    Boolean(eff.grantsFearImmunity) ||
    Boolean(eff.grantsFreedomOfMovement) ||
    (eff.skillBonus ?? 0) > 0 ||
    (eff.jumpEnhancementBonus ?? 0) > 0 ||
    (eff.abilityCheckBonus ?? 0) > 0 ||
    Boolean(eff.spellImmunitySpellIds?.length) ||
    Boolean(eff.makesWeaponMagical) ||
    Object.values(eff.abilitySizeBonus ?? {}).some((v) => (v ?? 0) > 0) ||
    Boolean(eff.grantsFlight) ||
    Boolean(eff.featherFall) ||
    (eff.meleeAttackerPenalty ?? 0) < 0 ||
    Object.values(eff.abilityBonus ?? {}).some((v) => (v ?? 0) > 0);
  if (hasNeg && !hasPos) return "negative";
  if (hasPos) return "positive";
  return "neutral";
}

function buildEffectDescriptionPt(eff: ActiveEffect): string {
  if (eff.description?.trim()) return eff.description.trim();
  const parts: string[] = [];
  if (eff.abilityBonus) {
    for (const ab of ALL_ABILITIES) {
      const v = eff.abilityBonus[ab];
      if (v) parts.push(`${ABILITY_LABEL[ab]} ${formatSigned(v)}`);
    }
  }
  if (eff.abilitySizeBonus) {
    for (const ab of ALL_ABILITIES) {
      const v = eff.abilitySizeBonus[ab];
      if (v) parts.push(`${ABILITY_LABEL[ab]} ${formatSigned(v)} (tamanho)`);
    }
  }
  if (eff.armorBonus) parts.push(`CA +${eff.armorBonus} armadura`);
  if (eff.shieldBonus) parts.push(`CA +${eff.shieldBonus} escudo`);
  if (eff.armorEnhancementBonus) parts.push(`armadura +${eff.armorEnhancementBonus} melhoria`);
  if (eff.shieldEnhancementBonus) parts.push(`escudo +${eff.shieldEnhancementBonus} melhoria`);
  if (eff.naturalArmorBonus) {
    parts.push(
      `armadura natural +${eff.naturalArmorBonus} (${eff.naturalArmorBonusType === "base" ? "base" : "melhoria"})`,
    );
  }
  if (eff.deflectionBonus) parts.push(`CA +${eff.deflectionBonus} deflexão`);
  if (eff.luckAcBonus) parts.push(`CA +${eff.luckAcBonus} sorte`);
  if (eff.acBonus) parts.push(`CA ${formatSigned(eff.acBonus)}${eff.acBonus > 0 ? " esquiva" : ""}`);
  if (eff.attackBonus) parts.push(`ataque ${formatSigned(eff.attackBonus)}`);
  if (eff.meleeAttackBonus) parts.push(`ataque corpo a corpo ${formatSigned(eff.meleeAttackBonus)}`);
  if (eff.baseAttackBonusEqualsLevel) parts.push("BBA = nível de personagem");
  if (eff.weaponDamageBonus) parts.push(`dano de arma ${formatSigned(eff.weaponDamageBonus)}`);
  if (eff.meleeDamageBonus) parts.push(`dano corpo a corpo ${formatSigned(eff.meleeDamageBonus)}`);
  if (eff.doublesWeaponCritRange) parts.push("dobra margem de ameaça da arma de madeira");
  if(eff.effectSpecId==="spell:spikes")parts.push(eff.spikesWeaponInstanceId?"vinculado à arma física encantada":"legado sem arma física certificada");
  if (eff.saveBonus) parts.push(`TRs ${formatSigned(eff.saveBonus)}`);
  if (eff.fearSaveBonus) parts.push(`TRs vs medo ${formatSigned(eff.fearSaveBonus)}`);
  if (eff.refBonus) parts.push(`Reflexos ${formatSigned(eff.refBonus)}`);
  if (eff.speedBonus) {
    parts.push(`deslocamento ${eff.speedBonusLandOnly ? "terrestre " : ""}+${eff.speedBonus} pés`);
  }
  if (eff.makesWeaponMagical) parts.push("arma mágica (supera RD/mágico)");
  if (eff.protectionFromEvil) parts.push("+2 deflexão e +2 resistência vs Mal; suprime controle mental");
  if (eff.alignmentWard) {
    const polePt =
      eff.alignmentWard.pole === "chaos"
        ? "Caos"
        : eff.alignmentWard.pole === "good"
          ? "Bem"
          : eff.alignmentWard.pole === "law"
            ? "Ordem"
            : "Mal";
    parts.push(
      eff.alignmentWard.radiusFeet > 0
        ? `aura ${Math.round(eff.alignmentWard.radiusFeet * 0.3)} m: +2 deflexão e +2 resistência vs ${polePt}; suprime controle mental`
        : `+2 deflexão e +2 resistência vs ${polePt}; suprime controle mental`,
    );
  }
  if (eff.rangedAttackRollMissChancePercent) {
    parts.push(`${eff.rangedAttackRollMissChancePercent}% falha à distância (abjuração)`);
  }
  if (eff.grantsMindBlank) {
    parts.push("imune a efeitos mentais e adivinhação/vidência (Mente em Branco)");
  }
  if (eff.energyResistance) {
    parts.push(
      `resistência ${eff.energyResistance.amount} a ${ENERGY_PROTECTION_LABEL_PT[eff.energyResistance.type].toLowerCase()}`,
    );
  }
  if (eff.energyAbsorption) {
    parts.push(
      `absorve ${ENERGY_PROTECTION_LABEL_PT[eff.energyAbsorption.type].toLowerCase()} (restam ${eff.energyAbsorption.remaining}/${eff.energyAbsorption.max} PV)`,
    );
  }
  if (eff.damageReductionEffect) {
    const drBase = formatDrLabel(eff.damageReductionEffect.amount, eff.damageReductionEffect.bypass);
    const scopeSuffix =
      eff.damageReductionEffect.scope === "ranged-weapons-only"
        ? " [apenas armas à distância não-mágicas]"
        : "";
    parts.push(
      eff.damageReductionEffect.remainingAbsorption !== undefined
        ? `${drBase}${scopeSuffix} (restam ${eff.damageReductionEffect.remainingAbsorption}/${eff.damageReductionEffect.maxAbsorption ?? eff.damageReductionEffect.remainingAbsorption} PV)`
        : `${drBase}${scopeSuffix}`,
    );
  }
  if (eff.shieldOtherLink) {
    parts.push(`divide metade do dano de PV com conjurador até ${Math.round(eff.shieldOtherLink.maxRangeFeet * 0.3)} m`);
  }
  if (eff.grantsDeathWard) parts.push("imune a efeitos de morte, dreno e energia negativa");
  if (eff.grantsFearImmunity) parts.push("imune a efeitos de medo");
  if (eff.skillBonus) parts.push(`perícias ${formatSigned(eff.skillBonus)}`);
  if (eff.jumpEnhancementBonus) parts.push(`Saltar ${formatSigned(eff.jumpEnhancementBonus)} (melhoria; não acumula)`);
  if (eff.abilityCheckBonus) parts.push(`testes de atributo ${formatSigned(eff.abilityCheckBonus)}`);
  if (eff.conBonusHpGranted) parts.push(`+${eff.conBonusHpGranted} PV reais por CON (reversíveis)`);
  if (eff.grantsFreedomOfMovement) parts.push("movimentação livre (imune a paralisia, teia, lentidão e agarrar)");
  if (eff.spellImmunitySpellIds?.length) {
    parts.push(`RM imbatível contra: ${eff.spellImmunitySpellIds.join(", ")}`);
  }
  if (eff.grantsFlight) parts.push(`voo ${eff.grantsFlight.speedFeet} pés`);
  if (eff.featherFall) parts.push("queda suave (evita dano de queda)");
  if (eff.antimagicFieldRadiusFeet) {
    parts.push(`campo antimagia (raio ${eff.antimagicFieldRadiusFeet} pés)`);
  }
  if (eff.extraAttack) parts.push("+1 ataque extra no Ataque Total");
  else if (eff.extraMeleeAttack) parts.push("+1 ataque corpo a corpo extra no Ataque Total");
  if (eff.fastHealing) parts.push(`Cura Acelerada ${eff.fastHealing}/rodada`);
  if (eff.blocksMagicMissile) parts.push("bloqueia Mísseis Mágicos");
  if (eff.magicCircleAgainstEvilRadiusFeet) {
    parts.push(`aura ${Math.round(eff.magicCircleAgainstEvilRadiusFeet * 0.3)} m: +2 deflexão e +2 resistência vs Mal`);
  }
  if (eff.meleeAttackerPenalty) {
    parts.push(`${eff.meleeAttackerPenalty} em ataques corpo a corpo contra o portador`);
  }
  if (eff.slowed) parts.push("−1 ataque/CA/Ref, metade do deslocamento, 1 ação por turno");
  if (eff.dotDamageDice) {
    parts.push(`dano contínuo ${eff.dotDamageDice} (${eff.dotDamageType ? DAMAGE_TYPE_LABEL[eff.dotDamageType] : "energia"})`);
  }
  if (eff.sacrificeOnEnd) {
    parts.push(`sacrifício ao encerrar: ${eff.sacrificeOnEnd.dice} dano em ${ABILITY_LABEL[eff.sacrificeOnEnd.ability]}`);
  }
  if (eff.conditions.length > 0) {
    parts.push(`condição: ${eff.conditions.map((c) => CONDITION_META_PT[c]?.namePt ?? c).join(", ")}`);
  }
  if (parts.length === 0 && eff.effectSpecId.startsWith("spell:")) {
    const rawSpellId = eff.effectSpecId.replace(/^spell:/, "").split(":")[0]!;
    try {
      return getSpell(rawSpellId).description;
    } catch {
      return "Efeito mágico ativo.";
    }
  }
  return parts.join(" · ") || "Efeito ativo.";
}

function resolveOriginLabelPt(
  eff: ActiveEffect,
  combat: CombatState | null | undefined,
  viewerRole: EffectiveSheetViewerRole,
  hiddenActorIds?: ReadonlySet<string>,
): string {
  const isPlayer = viewerRole !== "gm";
  if (
    isPlayer &&
    (eff.sourceHiddenFromPlayers ||
      (eff.sourceActorId && hiddenActorIds?.has(eff.sourceActorId)))
  ) {
    return "Origem oculta";
  }
  const sourceActor =
    eff.sourceActorId && combat
      ? combat.combatants.find((c) => c.id === eff.sourceActorId)
      : undefined;
  const baseKind =
    eff.sourceLabel ??
    (eff.effectSpecId.startsWith("spell:")
      ? "Magia"
      : eff.effectSpecId.startsWith("gm:")
        ? "Mestre"
        : eff.effectSpecId.startsWith("poison:")
          ? "Veneno"
          : "Efeito");
  if (sourceActor) {
    return `${baseKind} · ${sourceActor.name}`;
  }
  return baseKind;
}

function iconForEffect(eff: ActiveEffect, category: EffectiveEffectCategory): string {
  if (category === "transformation") return "🐺";
  if (category === "aura") return "⭕";
  if (category === "debuff") return "⚠";
  if (eff.fastHealing) return "✚";
  if (eff.armorBonus || eff.shieldBonus || eff.deflectionBonus || eff.naturalArmorBonus || eff.armorEnhancementBonus || eff.shieldEnhancementBonus) {
    return "🛡";
  }
  if (eff.attackBonus || eff.meleeAttackBonus || eff.meleeDamageBonus || eff.weaponDamageBonus || eff.doublesWeaponCritRange) {
    return "⚔";
  }
  if (eff.speedBonus || eff.extraAttack) return "⚡";
  if (eff.abilityBonus) return "✦";
  return "✨";
}

function buildEffectiveSkills(
  summary: BuildSummary | null,
  combatant: Combatant | null,
  abilities: Record<Ability, EffectiveAbilityComparison>,
): EffectiveSkillView[] {
  if (!summary) return [];
  const baseAcp = summary.skills.reduce((worst, sk) => {
    const arm = sk.parts.find((p) => p.label === "armadura");
    return arm && arm.value < worst ? arm.value : worst;
  }, 0);
  const currentAcp = combatant ? (combatant.armorCheckPenalty ?? 0) : baseAcp;
  const acpDelta = combatant ? currentAcp - baseAcp : 0;
  const wsEq = combatant ? getWildShapeEquipmentState(combatant) : undefined;
  const skillDefById = new Map(SKILLS.map((s) => [s.id, s]));

  // Bônus/penalidades contextuais de perícias em D&D 3.5 que afetam testes de mesa (ex.: Heroísmo +2/+4 moral, Esperança Renovada +2 moral, Oração +1/-1 sorte, Desespero Esmagador -2, Medo -2)
  const activeEffects = combatant?.activeEffects ?? [];
  const hasHeroismGreater = activeEffects.some((e) => e.effectSpecId === "spell:heroism-greater");
  const hasGoodHope = activeEffects.some((e) => e.effectSpecId === "spell:good-hope");
  const hasHeroism = activeEffects.some((e) => e.effectSpecId === "spell:heroism");
  const hasCrushingDespair = activeEffects.some((e) => e.effectSpecId === "spell:crushing-despair");
  const hasPrayerBuff = activeEffects.some((e) => e.effectSpecId === "spell:prayer");
  const hasPrayerDebuff = activeEffects.some((e) => e.effectSpecId === "spell:prayer:debuff");
  const hasFear = Boolean(
    combatant &&
      (hasCondition(combatant, "shaken") ||
        hasCondition(combatant, "frightened") ||
        hasCondition(combatant, "panicked")),
  );

  return summary.skills.map((skill) => {
    const def = skillDefById.get(skill.id);
    const noAbilityMod = Boolean(def?.noAbilityMod);
    const abDelta = noAbilityMod || !combatant ? 0 : abilities[skill.ability].modDelta;
    const armorMultiplier = def?.armorCheck ?? 0;
    const skillAcpDelta = combatant && armorMultiplier > 0 ? acpDelta * armorMultiplier : 0;
    const baseItemSkillBonus = skill.parts.find((p) => p.label === "item")?.value ?? 0;
    const activeItemSkillBonus = !combatant
      ? baseItemSkillBonus
      : wsEq
        ? (wsEq.preservedSkills[skill.id] ?? 0)
        : combatant.meldedEquipment
          ? 0
          : baseItemSkillBonus;
    const itemSkillDelta = activeItemSkillBonus - baseItemSkillBonus;

    const contributions: ModifierContribution[] = skill.parts
      .filter((p) => p.value !== 0)
      .map((p) => ({
        label: p.label,
        value: p.value,
        bonusType:
          p.label === "graduação"
            ? "base"
            : p.label === "raça"
              ? "racial"
              : p.label === "item"
                ? "item"
                : p.label === "talento"
                  ? "feat"
                  : p.label === "armadura"
                    ? "penalty"
                    : "ability",
        status: "applied",
      }));

    if (abDelta !== 0) {
      contributions.push({
        label: `Delta de ${ABILITY_LABEL[skill.ability]}`,
        value: abDelta,
        bonusType: abDelta > 0 ? "ability" : "penalty",
        status: "applied",
      });
    }
    if (skillAcpDelta !== 0) {
      contributions.push({
        label: combatant?.meldedEquipment
          ? "Armadura mesclada (sem penalidade)"
          : "Ajuste de penalidade de armadura",
        value: skillAcpDelta,
        bonusType: "armor",
        status: "applied",
      });
    }
    if (itemSkillDelta !== 0) {
      contributions.push({
        label: "Item de perícia mesclado",
        value: itemSkillDelta,
        bonusType: "item",
        status: "applied",
        reasonPt: "Bônus de perícia do item suspenso enquanto fundido na forma temporária.",
      });
    }

    const contextual: ModifierContribution[] = [];
    if (hasHeroismGreater) {
      contextual.push({
        label: "Heroísmo Maior (mesa/perícias)",
        value: 4,
        bonusType: "morale",
        status: "contextual",
        reasonPt: "SRD 3.5: Heroísmo Maior concede +4 de moral em testes de perícia (não acumula com outros bônus de moral).",
      });
    } else if (hasGoodHope) {
      contextual.push({
        label: "Esperança Renovada (mesa/perícias)",
        value: 2,
        bonusType: "morale",
        status: "contextual",
        reasonPt: "SRD 3.5: Esperança Renovada concede +2 de moral em testes de perícia e testes de atributo.",
      });
    } else if (hasHeroism) {
      contextual.push({
        label: "Heroísmo (mesa/perícias)",
        value: 2,
        bonusType: "morale",
        status: "contextual",
        reasonPt: "SRD 3.5: Heroísmo concede +2 de moral em testes de perícia.",
      });
    }
    if (hasCrushingDespair) {
      contextual.push({
        label: "Desespero Esmagador (mesa/perícias)",
        value: -2,
        bonusType: "penalty",
        status: "contextual",
        reasonPt: "SRD 3.5: Desespero Esmagador impõe −2 em testes de perícia e testes de atributo (não acumula consigo mesma).",
      });
    }
    if (hasPrayerBuff) {
      contextual.push({
        label: "Oração (mesa/perícias)",
        value: 1,
        bonusType: "luck",
        status: "contextual",
        reasonPt: "SRD 3.5: Oração concede +1 de sorte em testes de perícia.",
      });
    }
    if (hasPrayerDebuff) {
      contextual.push({
        label: "Oração — penalidade (mesa/perícias)",
        value: -1,
        bonusType: "penalty",
        status: "contextual",
        reasonPt: "SRD 3.5: Oração impõe −1 em testes de perícia para inimigos.",
      });
    }
    if (hasFear) {
      contextual.push({
        label: "Medo (abalado/assustado/apavorado)",
        value: -2,
        bonusType: "penalty",
        status: "contextual",
        reasonPt: "SRD 3.5: condição de medo impõe −2 em testes de perícia.",
      });
    }

    const weaponPenalty=-weaponAlignmentNegativeLevels(combatant);
    if(weaponPenalty)contributions.push({label:"Tendência da arma empunhada",value:weaponPenalty,bonusType:"penalty",status:"applied"});
    const currentTotal = skill.total + abDelta + skillAcpDelta + itemSkillDelta+weaponPenalty;
    return {
      id: skill.id,
      name: skill.name,
      ability: skill.ability,
      ranks: skill.ranks,
      classSkill: skill.classSkill,
      baseTotal: skill.total,
      currentTotal,
      delta: currentTotal - skill.total,
      contributions,
      contextual,
    };
  });
}

function buildEffectiveSpellcasting(
  build: CharacterBuild | null | undefined,
  summary: BuildSummary | null,
  combatant: Combatant | null,
  abilities: Record<Ability, EffectiveAbilityComparison>,
): EffectiveSpellProgressionView[] {
  const progressions = build
    ? effectiveCasterProgressions(build)
    : (combatant?.casterProgressions ?? []).map((p) => ({ ...p }));

  if (progressions.length === 0 && build && summary) {
    const cls = getClass(build.classId);
    if (cls.caster !== "none" && cls.casting && cls.spellAbility) {
      const cl = casterLevelForClass(cls.id, build.level);
      if (cl > 0) {
        progressions.push({
          listId: cls.id,
          labelPt: cls.name,
          caster: cls.caster,
          casting: cls.casting,
          spellAbility: cls.spellAbility,
          casterLevel: cl,
          effectiveTableLevel: build.level,
          maxUnlockedCircle: Math.max(
            0,
            (cls.spellsPerDay[build.level] ?? []).reduce(
              (best, slots, circle) => (slots > 0 ? circle : best),
              0,
            ),
          ),
          baseSlotsPerDay: cls.spellsPerDay[build.level] ?? [],
        });
      }
    }
  }

  const formCastCheck = combatant ? canCastSpellInCurrentForm(combatant) : { allowed: true };
  const spellFocusSchool = build?.spellFocusSchool ?? combatant?.spellFocusSchool;

  return progressions.map((prog) => {
    const abComp = abilities[prog.spellAbility];
    const baseMod = abComp.baseMod;
    const currentMod = abComp.currentMod;
    const currentScore = abComp.currentScore ?? 10;
    const liveProg = combatant?.casterProgressions?.find((p) => p.listId === prog.listId);
    const currentCl = liveProg?.casterLevel ?? prog.casterLevel;
    const maxCircle = Math.min(9, Math.max(0, prog.maxUnlockedCircle));
    const dcByCircle = [];
    for (let circle = 0; circle <= maxCircle; circle += 1) {
      const baseDc = 10 + circle + baseMod;
      const currentDc = 10 + circle + currentMod;
      dcByCircle.push({
        circle,
        baseDc,
        currentDc,
        delta: currentDc - baseDc,
        canCastByAbility: currentScore >= 10 + circle,
      });
    }
    const notesPt: string[] = [];
    if (!formCastCheck.allowed && formCastCheck.reason) {
      notesPt.push(formCastCheck.reason);
    }
    if (spellFocusSchool) {
      notesPt.push(`Foco em Magia (${spellFocusSchool}): +1 na CD de magias dessa escola.`);
    }
    return {
      listId: prog.listId,
      labelPt: prog.labelPt,
      caster: prog.caster,
      casting: prog.casting,
      spellAbility: prog.spellAbility,
      baseCasterLevel: prog.casterLevel,
      currentCasterLevel: currentCl,
      casterLevelDelta: currentCl - prog.casterLevel,
      baseAbilityMod: baseMod,
      currentAbilityMod: currentMod,
      abilityModDelta: currentMod - baseMod,
      dcByCircle,
      ...(spellFocusSchool ? { spellFocusSchool, spellFocusBonus: 1 } : {}),
      notesPt,
    };
  });
}

export interface ProjectEffectiveSheetInput {
  build?: CharacterBuild | null;
  combatant?: Combatant | null;
  vitals?: HeroVitals | null;
  combat?: CombatState | null;
  context: EffectiveSheetContextKind;
  viewerRole: EffectiveSheetViewerRole;
  revision?: string;
  hiddenActorIds?: ReadonlySet<string>;
}

function liveStateLabelForContext(context: EffectiveSheetContextKind, hasLive: boolean): string {
  if (!hasLive) return "Sem combate ou sessão ativa — exibindo Ficha base";
  switch (context) {
    case "arena-pve":
      return "Estado vivo · Arena PvE";
    case "arena-local":
      return "Estado vivo · Arena Local (treino efêmero)";
    case "arena-coop":
      return "Estado vivo · Arena Cooperativa";
    case "arena-pvp":
      return "Estado vivo · Arena PvP";
    case "gm-combat":
      return "Estado vivo · Combate da Mesa GM";
    case "gm-scene":
      return "Estado vivo · Sessão de Campanha (fora de combate)";
    case "campaign-hub":
      return "Estado persistido · Campanha (entre sessões)";
    case "story-combat":
      return "Estado vivo · Combate do Modo História";
    case "story-camp":
      return "Estado da Jornada · Acampamento";
    default:
      return "Ficha base global";
  }
}

/**
 * Projetor puro e somente leitura `EffectiveSheetView` (zero escrita, zero tick).
 * Usa exclusivamente as funções canônicas de `stat-breakdowns.ts`, `ability-breakdown.ts` e `checks.ts`
 * para garantir que Ficha Viva == Motor de Combate na mesma revisão.
 */
export function projectEffectiveSheetView(input: ProjectEffectiveSheetInput): EffectiveSheetView {
  const { build, combat, context, viewerRole, hiddenActorIds } = input;
  const summary = build ? summarizeBuild(build) : null;

  const hasExplicitLiveCombatant = Boolean(input.combatant);
  const hasHydratableVitals = Boolean(!input.combatant && build && input.vitals);
  const liveCombatantRaw: Combatant | null = input.combatant
    ? input.combatant
    : hasHydratableVitals && build && input.vitals
      ? hydrateReadOnlyCombatantFromVitals(build, input.vitals)
      : null;

  // Sanitiza activeEffects se visualizador não for GM (defesa em profundidade mesmo em leitura pura)
  const liveCombatant: Combatant | null = liveCombatantRaw
    ? {
        ...liveCombatantRaw,
        activeEffects: sanitizeActiveEffectsForViewer(liveCombatantRaw.activeEffects, {
          viewerRole: viewerRole === "gm" ? "gm" : "player",
          isOwner: viewerRole === "owner",
          hiddenActorIds,
        }),
      }
    : null;

  const hasLiveState = Boolean(liveCombatant);
  const inCombat = Boolean(
    hasExplicitLiveCombatant &&
      (context === "arena-pve" ||
        context === "arena-local" ||
        context === "arena-coop" ||
        context === "arena-pvp" ||
        context === "gm-combat" ||
        context === "story-combat"),
  );

  // Baseline de combate não buffado (para comparar forma/buffs com a build sem duplicar lógica)
  const unbuffedCombatant: Combatant | null = build
    ? (() => {
        const c = combatantFromBuild(build, { x: 0, y: 0 });
        c.flatFooted = false;
        return c;
      })()
    : null;

  const evalCombatant: Combatant | null = liveCombatant ?? unbuffedCombatant;
  const actorId = liveCombatant?.id ?? build?.id ?? "unknown";
  const actorName = liveCombatant?.name ?? build?.name ?? "Desconhecido";
  const round = combat ? combat.round : null;
  const revision =
    input.revision ??
    (combat
      ? `r${combat.round}:l${combat.log.length}`
      : input.vitals?.updatedAt
        ? `vitals:${input.vitals.updatedAt}`
        : `build:${build?.shopRevision ?? 0}`);

  const baseSize: Size = summary?.race.size ?? liveCombatant?.activeTransformation?.baseSnapshot.size ?? liveCombatant?.size ?? "medium";
  const currentSize: Size = liveCombatant?.size ?? baseSize;
  const baseCreatureType =
    summary?.creatureType ??
    liveCombatant?.activeTransformation?.baseSnapshot.creatureType ??
    liveCombatant?.creatureType ??
    "Humanoid";
  const currentCreatureType = liveCombatant?.creatureType ?? baseCreatureType;

  // 1. Seis atributos + modificadores
  const abilities = {} as Record<Ability, EffectiveAbilityComparison>;
  for (const ab of ALL_ABILITIES) {
    const baseScoreRaw =
      ab === "con" && (summary?.hasNoConScore || (evalCombatant && evalCombatant.hasNoConScore))
        ? null
        : (summary?.scores[ab] ??
          liveCombatant?.activeTransformation?.baseSnapshot.abilities[ab] ??
          liveCombatant?.abilities[ab] ??
          10);
    const baseMod = baseScoreRaw === null ? 0 : abilityModifier(baseScoreRaw);
    if (liveCombatant) {
      const br = effectiveAbilityBreakdown(liveCombatant, ab);
      abilities[ab] = {
        ability: ab,
        label: ABILITY_LABEL[ab],
        baseScore: baseScoreRaw,
        currentScore: br.score,
        scoreDelta:
          br.score !== null && baseScoreRaw !== null ? br.score - baseScoreRaw : 0,
        baseMod,
        currentMod: br.modifier,
        modDelta: br.modifier - baseMod,
        contributions: br.contributions,
        contextual: br.contextual,
      };
    } else {
      abilities[ab] = {
        ability: ab,
        label: ABILITY_LABEL[ab],
        baseScore: baseScoreRaw,
        currentScore: baseScoreRaw,
        scoreDelta: 0,
        baseMod,
        currentMod: baseMod,
        modDelta: 0,
        contributions:
          baseScoreRaw === null
            ? [
                {
                  label: "Sem Constituição",
                  value: 0,
                  bonusType: "base",
                  status: "info",
                },
              ]
            : [{ label: "Base da ficha", value: baseScoreRaw, bonusType: "base", status: "applied" }],
        contextual: [],
      };
    }
  }

  // 2. Pontos de Vida (PV atual, máximo, PV temporários e contusão separados)
  const baseMaxHp = summary?.hp ?? liveCombatant?.maxHp ?? 1;
  const currentMaxHp = liveCombatant?.maxHp ?? baseMaxHp;
  const currentHp = liveCombatant?.hp ?? baseMaxHp;
  const tempHp = Math.max(0, liveCombatant?.tempHp ?? 0);
  const nonlethalDamage = Math.max(0, liveCombatant?.nonlethalDamage ?? 0);
  const hpContributions: ModifierContribution[] = [
    { label: "PV máximos base", value: baseMaxHp, bonusType: "base", status: "applied" },
  ];
  if (liveCombatant) {
    if ((liveCombatant.rageHpBonus ?? 0) > 0) {
      hpContributions.push({
        label: "Fúria (+2 PV/nível)",
        value: liveCombatant.rageHpBonus,
        bonusType: "condition",
        status: "applied",
      });
    }
    if ((liveCombatant.activeTransformation?.morphicBodyHpBonus ?? 0) > 0) {
      hpContributions.push({
        label: "Corpo Mórfico (+2 PV/DV)",
        value: liveCombatant.activeTransformation!.morphicBodyHpBonus!,
        bonusType: "class",
        status: "applied",
      });
    }
    if ((liveCombatant.conHpDeltaApplied ?? 0) !== 0) {
      hpContributions.push({
        label: "Dano/dreno de Constituição",
        value: liveCombatant.conHpDeltaApplied!,
        bonusType: "ability-damage",
        status: "applied",
      });
    }
    if (tempHp > 0) {
      hpContributions.push({
        label: "PV temporários (reserva separada)",
        value: tempHp,
        bonusType: "untyped",
        status: "info",
        reasonPt: "Absorvidos antes dos PV reais; não somam aos PV máximos.",
      });
    }
    if (nonlethalDamage > 0) {
      hpContributions.push({
        label: "Dano não letal / contusão (reserva separada)",
        value: -nonlethalDamage,
        bonusType: "penalty",
        status: "info",
        reasonPt: "Não subtrai PV reais; causa Cambaleante/Inconsciente ao alcançar PV atuais.",
      });
    }
  }

  // 3. CA (Normal, Toque e Surpreso) — usa `combatantAcBreakdown` diretamente!
  const limitationsPt: string[] = [];
  const baseAcNormal = unbuffedCombatant
    ? combatantAcBreakdown(unbuffedCombatant, null, "normal", 0).total
    : (summary?.ac ?? (liveCombatant ? combatantAcBreakdown(liveCombatant, null, "normal", 0).total : 10));
  const baseAcTouch = unbuffedCombatant
    ? combatantAcBreakdown(unbuffedCombatant, null, "touch", 0).total
    : (summary?.touchAc ?? (liveCombatant ? combatantAcBreakdown(liveCombatant, null, "touch", 0).total : 10));
  const baseAcFlat = unbuffedCombatant
    ? combatantAcBreakdown(unbuffedCombatant, null, "flat", 0).total
    : (summary?.flatFootedAc ?? (liveCombatant ? combatantAcBreakdown(liveCombatant, null, "flat", 0).total : 10));

  if (summary && unbuffedCombatant && summary.ac !== baseAcNormal) {
    limitationsPt.push(
      `CA passiva da ficha (${summary.ac}) inclui bônus sem armadura (ex.: Monge/Prestígio) ainda não aplicado automaticamente no motor de combate (${baseAcNormal}).`,
    );
  }

  const evalForAc: Combatant | null = liveCombatant
    ? { ...liveCombatant, flatFooted: false }
    : unbuffedCombatant;
  const normalAcBr = evalForAc
    ? combatantAcBreakdown(evalForAc, null, "normal", 0, { state: combat ?? undefined })
    : { total: baseAcNormal, deniedDex: false, contributions: [], contextual: [] };
  const touchAcBr = evalCombatant
    ? combatantAcBreakdown(evalCombatant, null, "touch", 0, { state: combat ?? undefined })
    : { total: baseAcTouch, deniedDex: false, contributions: [], contextual: [] };
  const flatAcBr = evalCombatant
    ? combatantAcBreakdown(evalCombatant, null, "flat", 0, { state: combat ?? undefined })
    : { total: baseAcFlat, deniedDex: false, contributions: [], contextual: [] };

  const currentlyFlatFooted = Boolean(
    liveCombatant &&
      (liveCombatant.flatFooted || hasCondition(liveCombatant, "flat-footed")) &&
      !liveCombatant.uncannyDodge,
  );
  const currentEffectiveAc = liveCombatant
    ? combatantAcBreakdown(
        liveCombatant,
        null,
        liveCombatant.flatFooted ? "flat" : "normal",
        0,
        { state: combat ?? undefined },
      ).total
    : normalAcBr.total;

  // 4. Iniciativa (bônus — nunca rolagem)
  const baseInit = summary?.initiative ?? liveCombatant?.initiativeBonus ?? 0;
  const dexModDelta = abilities.dex.modDelta;
  const deafInitPenalty = liveCombatant && hasCondition(liveCombatant, "deafened") ? -4 : 0;
  const weaponInitPenalty=-weaponAlignmentNegativeLevels(liveCombatant);
  const currentInit = baseInit + (liveCombatant ? dexModDelta + deafInitPenalty + weaponInitPenalty : 0);
  const initContributions: ModifierContribution[] = [
    { label: "Destreza", value: abilities.dex.currentMod, bonusType: "ability", status: "applied" },
  ];
  if(weaponInitPenalty) initContributions.push({label:"Tendência da arma empunhada",value:weaponInitPenalty,bonusType:"penalty",status:"applied"});
  if (deafInitPenalty !== 0) {
    initContributions.push({
      label: "Surdo",
      value: deafInitPenalty,
      bonusType: "penalty",
      status: "applied",
      ruleNotePt: "SRD 3.5: criatura surda sofre −4 na iniciativa.",
    });
  }
  const impInitFeat = Boolean(
    (build?.feats ?? liveCombatant?.feats ?? []).includes("improved-initiative"),
  );
  if (impInitFeat) {
    initContributions.push({ label: "Iniciativa Aprimorada", value: 4, bonusType: "feat", status: "applied" });
  }
  const miscInit = currentInit - (abilities.dex.currentMod + (impInitFeat ? 4 : 0));
  if (miscInit !== 0) {
    initContributions.push({ label: "Outros", value: miscInit, bonusType: "untyped", status: "applied" });
  }
  const initContextual: ModifierContribution[] = inCombat
    ? [
        {
          label: "Bônus de iniciativa (não altera rolagem já feita)",
          value: currentInit,
          bonusType: "base",
          status: "info",
          reasonPt: "A ordem de turno deste encontro foi rolada no início do combate.",
        },
      ]
    : [];

  // 5. Testes de Resistência (Fort / Ref / Vont) — via `effectiveSaveBreakdownDetailed`
  const magicCircleAura = liveCombatant
    ? findActiveMagicCircleAgainstEvil(combat ?? undefined, liveCombatant).active
    : false;
  const saves = {} as Record<SaveType, StatValueComparison>;
  for (const saveType of ["fort", "ref", "will"] as const) {
    const baseSaveVal =
      summary?.saves[saveType] ??
      liveCombatant?.activeTransformation?.baseSnapshot.saves[saveType] ??
      liveCombatant?.saves[saveType] ??
      0;
    if (evalCombatant) {
      const det = effectiveSaveBreakdownDetailed(
        evalCombatant,
        saveType,
        {},
        { includeContextualWhenUnscoped: true, magicCircleAuraActive: magicCircleAura },
      );
      saves[saveType] = {
        base: baseSaveVal,
        current: det.total,
        delta: det.total - baseSaveVal,
        contributions: det.contributions,
        contextual: det.contextual,
      };
    } else {
      saves[saveType] = {
        base: baseSaveVal,
        current: baseSaveVal,
        delta: 0,
        contributions: [{ label: "Base", value: baseSaveVal, bonusType: "base", status: "applied" }],
        contextual: [],
      };
    }
  }

  // 6. BBA base e efetivo (Poder Divino é temporário)
  const baseBab = summary?.bab ?? liveCombatant?.bab ?? 0;
  const currentBab = liveCombatant ? effectiveBab(liveCombatant) : baseBab;

  // 7. Ataques (armas e naturais)
  const isTactics = combat ? (combat.rulesVersion ?? "checks-v3") !== "legacy-v1" : true;
  const attacks: EffectiveAttackView[] = [];
  if (evalCombatant) {
    const baseAttacksMap = new Map(
      (unbuffedCombatant?.attacks ?? liveCombatant?.activeTransformation?.baseSnapshot.attacks ?? []).map(
        (atk) => [atk.id, atk],
      ),
    );
    const primaryBaseAttack =
      unbuffedCombatant?.attacks[0] ?? liveCombatant?.activeTransformation?.baseSnapshot.attacks[0];
    const primaryBasePreview =
      unbuffedCombatant && primaryBaseAttack
        ? effectiveAttackProfileBreakdown(unbuffedCombatant, primaryBaseAttack, { isTacticsV2: isTactics })
        : null;

    for (const atk of evalCombatant.attacks) {
      const cur = effectiveAttackProfileBreakdown(evalCombatant, atk, { isTacticsV2: isTactics,state:combat??undefined });
      const matchingBaseAtk = baseAttacksMap.get(atk.id);
      const basePreview =
        unbuffedCombatant && matchingBaseAtk
          ? effectiveAttackProfileBreakdown(unbuffedCombatant, matchingBaseAtk, { isTacticsV2: isTactics })
          : !liveCombatant?.activeTransformation
            ? primaryBasePreview
            : null;

      const baseAtkBonus = basePreview ? basePreview.attackBonus : cur.attackBonus;
      const baseDmgBonus = basePreview ? basePreview.damageBonus : cur.damageBonus;
      const baseCritRange = matchingBaseAtk?.critRange ?? atk.critRange;
      const baseReachFeet = matchingBaseAtk?.reachFeet ?? (liveCombatant?.activeTransformation?.baseSnapshot.reachFeet ?? atk.reachFeet);

      attacks.push({
        id: atk.id,
        name: atk.name,
        kind: atk.kind,
        ...(atk.slotId ? { slotId: atk.slotId } : {}),
        ...(atk.naturalRole ? { naturalRole: atk.naturalRole } : {}),
        baseAttackBonus: baseAtkBonus,
        currentAttackBonus: cur.attackBonus,
        attackDelta: cur.attackBonus - baseAtkBonus,
        iterativeBonuses: cur.iterativeBonuses,
        hasExtraAttack: cur.hasExtraAttack,
        ...(cur.extraAttackSourceLabel ? { extraAttackSourceLabel: cur.extraAttackSourceLabel } : {}),
        extraAttackSuppressedLabels: cur.extraAttackSuppressedLabels,
        attackContributions: cur.attackContributions,
        attackContextual: cur.attackContextual,
        damageDice: effectiveAttackDamageDice(evalCombatant, atk),
        damageType: atk.damageType,
        baseDamageBonus: baseDmgBonus,
        currentDamageBonus: cur.damageBonus,
        damageDelta: cur.damageBonus - baseDmgBonus,
        baseDamageText: formatDamageText(matchingBaseAtk?.damage ?? atk.damage, baseDmgBonus),
        currentDamageText: formatDamageText(effectiveAttackDamageDice(evalCombatant, atk), cur.damageBonus),
        ...(atk.extraDamage ? { extraDamage: atk.extraDamage } : {}),
        damageContributions: cur.damageContributions,
        damageContextual: cur.damageContextual,
        baseCritRange,
        currentCritRange: cur.critRange,
        critMultiplier: cur.critMultiplier,
        critText: formatCritText(cur.critRange, cur.critMultiplier),
        critContributions: cur.critContributions,
        reachFeet: cur.reachFeet,
        baseReachFeet,
        reachDelta: cur.reachFeet - baseReachFeet,
        rangeIncrement: cur.rangeIncrement,
      });
    }
  }

  // 8. Deslocamento por modo
  const speedBr = evalCombatant
    ? effectiveSpeedBreakdown(evalCombatant)
    : {
        totalFeet: summary?.speed ?? 30,
        baseFeet: summary?.speed ?? 30,
        deltaFeet: 0,
        contributions: [{ label: "Base", value: summary?.speed ?? 30, bonusType: "base" as BonusTypeTag, status: "applied" as const }],
        modes: [
          {
            mode: "land" as const,
            labelPt: "Terrestre",
            baseFeet: summary?.speed ?? 30,
            currentFeet: summary?.speed ?? 30,
            deltaFeet: 0,
            contributions: [{ label: "Base", value: summary?.speed ?? 30, bonusType: "base" as BonusTypeTag, status: "applied" as const }],
          },
        ],
      };

  // 9. Perícias
  const skills = buildEffectiveSkills(summary, liveCombatant, abilities);

  // 10. Conjuração (NC e CD por círculo)
  const spellcasting = buildEffectiveSpellcasting(build, summary, liveCombatant, abilities);

  // 11. Painel de Efeitos Ativos (correlacionando supressões de todas as áreas)
  const allContributions: ModifierContribution[] = [
    ...ALL_ABILITIES.flatMap((ab) => abilities[ab].contributions),
    ...normalAcBr.contributions,
    ...normalAcBr.contextual,
    ...saves.fort.contributions,
    ...saves.ref.contributions,
    ...saves.will.contributions,
    ...saves.fort.contextual,
    ...saves.ref.contextual,
    ...saves.will.contextual,
    ...attacks.flatMap((a) => [...a.attackContributions, ...a.damageContributions, ...a.critContributions]),
    ...speedBr.contributions,
  ];

  const activeEffects: EffectiveActiveEffectItem[] = [];
  const conditionsCoveredByEffects = new Set<Condition>();

  if (liveCombatant) {
    // 11a. Transformação ativa
    if (liveCombatant.activeTransformation) {
      const tr = liveCombatant.activeTransformation;
      const trEq = getWildShapeEquipmentState(liveCombatant);
      const preservedItems = (trEq?.items ?? []).filter(
        (item) => item.status === "preserved-wild" || item.status === "preserved-clasp",
      );
      const unavailableItems = (trEq?.items ?? []).filter((item) => item.status === "unavailable");
      const meldedItems = (trEq?.items ?? []).filter((item) => item.status === "melded");
      const eqSummaryNote = !tr.equipmentMelds
        ? meldedItems.length > 0 || unavailableItems.length > 0
          ? `Equipamento compatível preservado (${meldedItems.length > 0 ? `${meldedItems.length} fundido(s)` : ""}${meldedItems.length > 0 && unavailableItems.length > 0 ? ", " : ""}${unavailableItems.length > 0 ? `${unavailableItems.length} suspenso(s)` : ""}).`
          : "Equipamento compatível preservado."
        : preservedItems.length > 0
          ? `Equipamento mesclado (${preservedItems.length} preservado(s): ${preservedItems.map((i) => i.namePt).join(", ")}).`
          : "Equipamento mesclado.";
      const eqStackingNotes: string[] = [];
      if (tr.equipmentMelds || meldedItems.length > 0 || unavailableItems.length > 0) {
        if (preservedItems.length > 0) {
          eqStackingNotes.push(
            `Ativos na forma: ${preservedItems
              .map(
                (i) =>
                  `${i.namePt} (${i.status === "preserved-wild" ? "Selvagem/Wild" : "Fecho Selvagem"})`,
              )
              .join(" · ")}.`,
          );
        }
        if (unavailableItems.length > 0) {
          eqStackingNotes.push(
            `Indisponíveis nesta forma: ${unavailableItems.map((i) => `${i.namePt} (${i.slotLabelPt})`).join(" · ")}.`,
          );
        }
        if (meldedItems.length > 0) {
          eqStackingNotes.push(
            `Fundidos e inativos: ${meldedItems.map((i) => i.namePt).join(" · ")}.`,
          );
        } else if (tr.equipmentMelds && preservedItems.length === 0 && unavailableItems.length === 0) {
          eqStackingNotes.push(
            "Equipamentos físicos (armadura, escudo, amuletos, cintos) ficam mesclados e inativos nesta forma.",
          );
        }
      }
      const durInfo: EffectiveDurationInfo = {
        kind: tr.remainingDurationSeconds >= 3600 ? "hours" : tr.remainingDurationSeconds >= 60 ? "minutes" : "rounds",
        remainingRounds: Math.ceil(tr.remainingDurationSeconds / COMBAT_ROUND_SECONDS),
        totalRounds: Math.ceil(tr.totalDurationSeconds / COMBAT_ROUND_SECONDS),
        remainingSeconds: tr.remainingDurationSeconds,
        totalSeconds: tr.totalDurationSeconds,
        labelPt: formatTransformationDurationPt(tr.remainingDurationSeconds),
        initialLabelPt: formatTransformationDurationPt(tr.totalDurationSeconds),
        sortOrderSeconds: tr.remainingDurationSeconds,
        expiringSoon: tr.remainingDurationSeconds > 0 && tr.remainingDurationSeconds <= EXPIRING_SOON_SECONDS,
        expiresNextRound: tr.remainingDurationSeconds > 0 && tr.remainingDurationSeconds <= COMBAT_ROUND_SECONDS,
        isLongDuration: tr.remainingDurationSeconds >= LONG_DURATION_THRESHOLD_SECONDS,
        isPermanent: false,
        isPersistent24h: false,
        isExtended: false,
      };
      activeEffects.push({
        id: `tr:${tr.activationId}`,
        effectSpecId: `transformation:${tr.formId}`,
        name: `${tr.sourceLabelPt}: ${tr.formNamePt}`,
        icon: "🐺",
        category: "transformation",
        polarity: "positive",
        bonusTypeLabelPt: "Transformação",
        originLabelPt: tr.sourceLabelPt,
        duration: durInfo,
        dispellable: tr.dispellable,
        casterLevel: tr.sourceLevel,
        descriptionPt: [
          `Forma ${tr.formNamePt} (${tr.formType}, ${tr.formHd} DV).`,
          eqSummaryNote,
          tr.morphicBodyHpBonus ? `Corpo Mórfico: +${tr.morphicBodyHpBonus} PV máx./atuais.` : null,
        ]
          .filter(Boolean)
          .join(" "),
        affectedFields: ["FOR", "DES", "CON", "CA", "Ataques", "Deslocamento", "Tamanho"],
        effectiveState: "applied",
        stackingNotesPt: eqStackingNotes,
        manualNotesPt: !tr.allowsNormalSpellcasting && !liveCombatant.feats.includes("natural-spell")
          ? ["Conjuração bloqueada nesta forma sem o talento Magia Natural."]
          : [],
      });
    }

    // 11b. ActiveEffects explícitos (ignora efeitos instantâneos ou já expirados)
    for (const eff of liveCombatant.activeEffects ?? []) {
      if (isInstantaneousOrExpiredEffect(eff)) continue;
      for (const c of eff.conditions) conditionsCoveredByEffects.add(c);
      const related = allContributions.filter((c) => c.sourceEffectId === eff.id);
      const appliedCount = related.filter((c) => c.status === "applied").length;
      const suppressedItems = related.filter((c) => c.status === "suppressed");
      const contextualItems = related.filter((c) => c.status === "contextual");

      const effectiveState: EffectiveActiveEffectItem["effectiveState"] =
        appliedCount > 0 && suppressedItems.length > 0
          ? "partial"
          : appliedCount > 0
            ? "applied"
            : suppressedItems.length > 0
              ? "suppressed"
              : contextualItems.length > 0
                ? "contextual"
                : "info";

      const stackingNotesPt = Array.from(
        new Set(
          [...suppressedItems, ...related.filter((c) => Boolean(c.reasonPt))]
            .map((c) => c.reasonPt)
            .filter((s): s is string => Boolean(s)),
        ),
      );

      const polarity = inferEffectPolarity(eff);
      const category: EffectiveEffectCategory = eff.magicCircleAgainstEvilRadiusFeet
        ? "aura"
        : polarity === "negative"
          ? "debuff"
          : "buff";

      const manualNotesPt: string[] = [];
      if (eff.effectSpecId === "spell:heroism" || eff.effectSpecId === "spell:prayer") {
        manualNotesPt.push("Bônus em testes de perícia indicado como contextual na aba Perícias.");
      }

      activeEffects.push({
        id: eff.id,
        effectSpecId: eff.effectSpecId,
        name: eff.label?.trim() || eff.effectSpecId,
        icon: iconForEffect(eff, category),
        category,
        polarity,
        ...(eff.bonusType ? { bonusTypeLabelPt: BONUS_TYPE_LABEL_PT[eff.bonusType] } : {}),
        originLabelPt: resolveOriginLabelPt(eff, combat, viewerRole, hiddenActorIds),
        duration: classifyEffectDuration(eff),
        dispellable: Boolean(eff.dispellable),
        ...(eff.school ? { school: eff.school } : {}),
        ...(eff.casterLevel ? { casterLevel: eff.casterLevel } : {}),
        descriptionPt: buildEffectDescriptionPt(eff),
        affectedFields: resolveEffectAffectedFields(eff),
        effectiveState,
        stackingNotesPt,
        manualNotesPt,
      });
    }

    // 11c. Condições ativas sem ActiveEffect proprietário (ex.: Fúria, Fatigado, Caído, Agarrado, Surpreso)
    for (const cond of liveCombatant.conditions) {
      if (conditionsCoveredByEffects.has(cond)) continue;
      const meta = CONDITION_META_PT[cond];
      const isRage = cond === "raging";
      const durInfo: EffectiveDurationInfo =
        isRage && liveCombatant.rageRounds > 0
          ? {
              kind: "rounds",
              remainingRounds: liveCombatant.rageRounds,
              totalRounds: null,
              remainingSeconds: liveCombatant.rageRounds * COMBAT_ROUND_SECONDS,
              totalSeconds: null,
              labelPt: formatDurationSecondsPt(
                liveCombatant.rageRounds * COMBAT_ROUND_SECONDS,
                liveCombatant.rageRounds,
              ),
              initialLabelPt: null,
              sortOrderSeconds: liveCombatant.rageRounds * COMBAT_ROUND_SECONDS,
              expiringSoon: liveCombatant.rageRounds <= 3,
              expiresNextRound: liveCombatant.rageRounds <= 1,
              isLongDuration: false,
              isPermanent: false,
              isPersistent24h: false,
              isExtended: false,
            }
          : {
              kind: "sustained",
              remainingRounds: null,
              totalRounds: null,
              remainingSeconds: null,
              totalSeconds: null,
              labelPt: cond === "fatigued" ? "Até descansar" : "Enquanto persistir",
              initialLabelPt: null,
              sortOrderSeconds: Number.MAX_SAFE_INTEGER - 3,
              expiringSoon: false,
              expiresNextRound: false,
              isLongDuration: false,
              isPermanent: false,
              isPersistent24h: false,
              isExtended: false,
            };

      activeEffects.push({
        id: `cond:${cond}`,
        effectSpecId: `condition:${cond}`,
        name: meta?.namePt ?? cond,
        icon: meta?.icon ?? "⚠",
        category: "condition",
        polarity: meta?.polarity ?? "neutral",
        originLabelPt: isRage ? "Habilidade de classe" : "Condição",
        duration: durInfo,
        dispellable: false,
        descriptionPt: meta?.descPt ?? cond,
        affectedFields: meta?.fields ?? [],
        effectiveState: "applied",
        stackingNotesPt: [],
        manualNotesPt: [],
      });
    }

    // 11d. PV temporários, Dano/Dreno de atributo, Resiliência Infernal, Glaive Mística, Vestígios
    if (tempHp > 0) {
      activeEffects.push({
        id: "resource:temp-hp",
        effectSpecId: "resource:temp-hp",
        name: `PV Temporários (+${tempHp})`,
        icon: "♥",
        category: "resource",
        polarity: "positive",
        originLabelPt: "Efeito ativo",
        duration: {
          kind: "unknown-gm",
          remainingRounds: null,
          totalRounds: null,
          remainingSeconds: null,
          totalSeconds: null,
          labelPt: "Até absorver ou expirar",
          initialLabelPt: null,
          sortOrderSeconds: Number.MAX_SAFE_INTEGER - 5,
          expiringSoon: false,
          expiresNextRound: false,
          isLongDuration: false,
          isPermanent: false,
          isPersistent24h: false,
          isExtended: false,
        },
        dispellable: false,
        descriptionPt: `${tempHp} pontos de vida temporários absorvidos antes dos PV reais.`,
        affectedFields: ["PV"],
        effectiveState: "applied",
        stackingNotesPt: ["D&D 3.5: fontes diferentes somam; a mesma fonte usa o maior saldo; dano consome a fonte mais antiga primeiro."],
        manualNotesPt: [],
      });
    }

    const dmgList = ALL_ABILITIES.filter((ab) => (liveCombatant.abilityDamage?.[ab] ?? 0) > 0);
    if (dmgList.length > 0) {
      activeEffects.push({
        id: "resource:ability-damage",
        effectSpecId: "resource:ability-damage",
        name: "Dano de Atributo",
        icon: "🩸",
        category: "debuff",
        polarity: "negative",
        originLabelPt: "Dano temporário",
        duration: {
          kind: "sustained",
          remainingRounds: null,
          totalRounds: null,
          remainingSeconds: null,
          totalSeconds: null,
          labelPt: "Até descanso (1/noite) ou Restauração",
          initialLabelPt: null,
          sortOrderSeconds: Number.MAX_SAFE_INTEGER - 3,
          expiringSoon: false,
          expiresNextRound: false,
          isLongDuration: true,
          isPermanent: false,
          isPersistent24h: false,
          isExtended: false,
        },
        dispellable: false,
        descriptionPt: dmgList
          .map((ab) => `${ABILITY_LABEL[ab]} −${liveCombatant.abilityDamage![ab]}`)
          .join(" · "),
        affectedFields: dmgList.map((ab) => ABILITY_LABEL[ab]),
        effectiveState: "applied",
        stackingNotesPt: [],
        manualNotesPt: [],
      });
    }

    const drainList = ALL_ABILITIES.filter((ab) => (liveCombatant.abilityDrain?.[ab] ?? 0) > 0);
    if (drainList.length > 0) {
      activeEffects.push({
        id: "resource:ability-drain",
        effectSpecId: "resource:ability-drain",
        name: "Dreno de Atributo",
        icon: "☠",
        category: "debuff",
        polarity: "negative",
        originLabelPt: "Dreno permanente",
        duration: {
          kind: "permanent",
          remainingRounds: null,
          totalRounds: null,
          remainingSeconds: null,
          totalSeconds: null,
          labelPt: "Permanente (exige Restauração)",
          initialLabelPt: null,
          sortOrderSeconds: Number.MAX_SAFE_INTEGER - 2,
          expiringSoon: false,
          expiresNextRound: false,
          isLongDuration: true,
          isPermanent: true,
          isPersistent24h: false,
          isExtended: false,
        },
        dispellable: false,
        descriptionPt: drainList
          .map((ab) => `${ABILITY_LABEL[ab]} −${liveCombatant.abilityDrain![ab]}`)
          .join(" · "),
        affectedFields: drainList.map((ab) => ABILITY_LABEL[ab]),
        effectiveState: "applied",
        stackingNotesPt: [],
        manualNotesPt: [],
      });
    }

    const activeNeg = activeNegativeLevels(liveCombatant);
    if (activeNeg > 0) {
      activeEffects.push({
        id: "resource:negative-levels",
        effectSpecId: "resource:negative-levels",
        name: `Níveis Negativos (${activeNeg})`,
        icon: "💀",
        category: "debuff",
        polarity: "negative",
        originLabelPt: weaponAlignmentNegativeLevels(liveCombatant)>0 ? "Arma de tendência incompatível"+(activeNeg>weaponAlignmentNegativeLevels(liveCombatant)?" e dreno de energia":"") : "Dreno de energia",
        duration: {
          kind: "sustained",
          remainingRounds: null,
          totalRounds: null,
          remainingSeconds: null,
          totalSeconds: null,
          labelPt: weaponAlignmentNegativeLevels(liveCombatant)>0 ? "Enquanto empunhar (Restauração não remove esta fonte)" : "Exige Restauração",
          initialLabelPt: null,
          sortOrderSeconds: Number.MAX_SAFE_INTEGER - 2,
          expiringSoon: false,
          expiresNextRound: false,
          isLongDuration: true,
          isPermanent: false,
          isPersistent24h: false,
          isExtended: false,
        },
        dispellable: false,
        descriptionPt: `−${activeNeg} em ataques, TRs, perícias e NC; −${activeNeg * 5} PV efetivos.`,
        affectedFields: ["Ataque", "TRs", "NC", "PV"],
        effectiveState: "applied",
        stackingNotesPt: [],
        manualNotesPt: [],
      });
    }

    if ((liveCombatant.fiendishResilienceRounds ?? 0) > 0) {
      const r = liveCombatant.fiendishResilienceRounds!;
      activeEffects.push({
        id: "resource:fiendish-resilience",
        effectSpecId: "class:fiendish-resilience",
        name: `Resiliência Infernal (Cura ${liveCombatant.fiendishResilienceHeal ?? 1}/rod.)`,
        icon: "✦",
        category: "buff",
        polarity: "positive",
        originLabelPt: "Habilidade de Bruxo",
        duration: {
          kind: r >= 10 ? "minutes" : "rounds",
          remainingRounds: r,
          totalRounds: null,
          remainingSeconds: r * COMBAT_ROUND_SECONDS,
          totalSeconds: null,
          labelPt: formatDurationSecondsPt(r * COMBAT_ROUND_SECONDS, r),
          initialLabelPt: null,
          sortOrderSeconds: r * COMBAT_ROUND_SECONDS,
          expiringSoon: r <= 3,
          expiresNextRound: r <= 1,
          isLongDuration: false,
          isPermanent: false,
          isPersistent24h: false,
          isExtended: false,
        },
        dispellable: false,
        descriptionPt: `Cura acelerada ${liveCombatant.fiendishResilienceHeal ?? 1} PV por rodada.`,
        affectedFields: ["PV"],
        effectiveState: "applied",
        stackingNotesPt: [],
        manualNotesPt: [],
      });
    }

    for (const pact of liveCombatant.boundVestiges ?? []) {
      const v = getVestige(pact.vestigeId);
      activeEffects.push({
        id: `vestige:${pact.vestigeId}`,
        effectSpecId: `vestige:${pact.vestigeId}`,
        name: `Pacto: ${v?.namePt ?? pact.vestigeId}`,
        icon: "✦",
        category: "buff",
        polarity: "positive",
        originLabelPt: `Pactuante (${pact.pactQuality === "good" ? "Pacto Bom" : "Pacto Ruim"})`,
        duration: {
          kind: "hours-24",
          remainingRounds: null,
          totalRounds: HOURS_24_ROUNDS,
          remainingSeconds: HOURS_24_SECONDS,
          totalSeconds: HOURS_24_SECONDS,
          labelPt: "24h (Pacto de Vestígio)",
          initialLabelPt: "24h",
          sortOrderSeconds: HOURS_24_SECONDS,
          expiringSoon: false,
          expiresNextRound: false,
          isLongDuration: true,
          isPermanent: false,
          isPersistent24h: false,
          isExtended: false,
        },
        dispellable: false,
        descriptionPt: `Vestígio vinculado em NVE ${pact.effectiveBinderLevel}.`,
        affectedFields: ["Habilidades especiais"],
        effectiveState: "applied",
        stackingNotesPt: [],
        manualNotesPt: ["Sinal físico, influência e poderes sociais ficam sob arbitragem em mesa."],
      });
    }

    // Ordenação padrão por expiração (menor tempo restante primeiro)
    activeEffects.sort(
      (a, b) =>
        a.duration.sortOrderSeconds - b.duration.sortOrderSeconds ||
        a.name.localeCompare(b.name, "pt-BR"),
    );
  }

  // 12. Capacidades, imunidades e limitações
  const immunitiesPt: string[] = [];
  if (evalCombatant) {
    const critImm = isImmuneToCriticalHits(evalCombatant);
    if (critImm.immune) immunitiesPt.push(`Imune a críticos (${critImm.reasonPt})`);
    const flankImm = isImmuneToFlanking(evalCombatant);
    if (flankImm.immune) immunitiesPt.push(`Imune a flanqueamento (${flankImm.reasonPt})`);
    const stunImm = isImmuneToStun(evalCombatant);
    if (stunImm.immune) immunitiesPt.push(`Imune a atordoamento (${stunImm.reasonPt})`);
    if (isImmuneToNonlethal(evalCombatant)) immunitiesPt.push("Imune a dano não letal");
    if (hasFreedomOfMovement(evalCombatant)) immunitiesPt.push("Movimentação Livre");
    const deathWard = hasDeathWardProtection(evalCombatant);
    if (deathWard.fromSoulfire) immunitiesPt.push("Soulfire (morte/energia negativa)");
    if (deathWard.fromSpell) immunitiesPt.push("Proteção contra a Morte (morte/energia negativa)");
    if ((evalCombatant.activeEffects ?? []).some((e) => e.grantsFearImmunity)) {
      immunitiesPt.push("Imune a medo (Heroísmo Maior)");
    }
    if ((evalCombatant.activeEffects ?? []).some((e) => e.grantsMindBlank)) {
      immunitiesPt.push("Mente em Branco (imune a efeitos mentais e adivinhação/vidência)");
    }
    for (const eff of evalCombatant.activeEffects ?? []) {
      if (eff.spellImmunitySpellIds?.length) {
        immunitiesPt.push(`Imunidade à Magia (${eff.spellImmunitySpellIds.join(", ")})`);
      }
    }
    if (evalCombatant.diseaseImmune) immunitiesPt.push("Saúde Divina (doenças)");
    if (evalCombatant.poisonImmune) immunitiesPt.push("Corpo Divino (venenos)");
    if (evalCombatant.blindnessImmune) immunitiesPt.push("Imune a cegueira");
    if ((evalCombatant.fearAuraSuppressRadiusFeet ?? 0) > 0) immunitiesPt.push("Suprime medo (aura)");
    if (evalCombatant.slipperyMind) immunitiesPt.push("Mente Escorregadia");
    if (evalCombatant.improvedEvasion) immunitiesPt.push("Evasão Aprimorada");
    else if (evalCombatant.evasion) immunitiesPt.push("Evasão");
  }

  const damageReductionsPt: string[] = [];
  if (evalCombatant) {
    if (evalCombatant.damageReduction > 0) {
      damageReductionsPt.push(
        formatDrLabel(evalCombatant.damageReduction, evalCombatant.damageReductionBypass),
      );
    }
    for (const dr of evalCombatant.damageReductions ?? []) {
      if (dr.amount > 0) damageReductionsPt.push(formatDrLabel(dr.amount, dr.bypass));
    }
    for (const effDr of collectActiveEffectDamageReductions(evalCombatant)) {
      const baseLabel = formatDrLabel(effDr.amount, effDr.bypass);
      damageReductionsPt.push(
        effDr.remainingAbsorption !== undefined
          ? `${baseLabel} (restam ${effDr.remainingAbsorption}/${effDr.maxAbsorption ?? effDr.remainingAbsorption})`
          : baseLabel,
      );
    }
  }

  const effEnergy = evalCombatant
    ? collectEffectiveEnergyProtections(evalCombatant)
    : { resistances: {}, absorptions: [] };
  const armorDragonEval = evalCombatant?.armorDragonshapeInstance
    ? resolveArmorDragonshapeEnergyResistance({
        equippedArmorInstance: evalCombatant.armorDragonshapeInstance,
        isArmorEquippedInArmorSlot: true,
        isArmorMelded: Boolean(evalCombatant.meldedEquipment),
        activeTransformationSourceKind: evalCombatant.activeTransformation?.sourceKind ?? null,
        policy: evalCombatant.dragonshapePolicy,
      })
    : null;
  if (armorDragonEval && armorDragonEval.energyLabelPt) {
    const dragonVariant = getArmorOfDragonshapeVariant(armorDragonEval.armorItemId);
    const chargeState = evalCombatant?.armorDragonshapeInstance
      ? getArmorDailyChargeState(
          evalCombatant.armorDragonshapeCharges,
          evalCombatant.armorDragonshapeInstance,
        )
      : null;
    if (armorDragonEval.status === "suppressed") {
      limitationsPt.push(armorDragonEval.reasonPt);
    } else if (armorDragonEval.status === "active" && dragonVariant) {
      limitationsPt.push(
        `${dragonVariant.namePt}: resistência extraordinária 5 a ${armorDragonEval.energyLabelPt.toLowerCase()} ativa · uso dracônico ${chargeState ? `${chargeState.remaining}/${chargeState.max}` : "1/1"} (7h, não consome Forma Selvagem).`,
      );
    }
  }
  const energyResistancesPt = [
    ...Object.entries(effEnergy.resistances)
      .filter(([, v]) => (v ?? 0) > 0)
      .map(([k, v]) => {
        const isFromDragonArmor =
          armorDragonEval?.status === "active" &&
          armorDragonEval.energyType === k &&
          (v ?? 0) === armorDragonEval.effectiveAmount;
        return `${DAMAGE_TYPE_LABEL[k as DamageType] ?? k} ${v}${isFromDragonArmor ? " (Ext · Armadura Dracônica)" : ""}`;
      }),
    ...effEnergy.absorptions.map(
      (abs) => `Absorção ${ENERGY_PROTECTION_LABEL_PT[abs.type]} ${abs.remaining}/${abs.max}`,
    ),
  ];
  const energyImmunitiesPt = (evalCombatant?.damageImmunities ?? []).map(
    (k) => DAMAGE_TYPE_LABEL[k] ?? k,
  );
  const energyVulnerabilitiesPt = (evalCombatant?.damageVulnerabilities ?? []).map(
    (k) => DAMAGE_TYPE_LABEL[k] ?? k,
  );

  const formCastCheck = liveCombatant ? canCastSpellInCurrentForm(liveCombatant) : { allowed: true };

  // Detecta se existe qualquer diferença viva em relação à ficha base
  const hasAnyDifference = Boolean(
    hasLiveState &&
      (ALL_ABILITIES.some((ab) => abilities[ab].scoreDelta !== 0) ||
        currentHp !== baseMaxHp ||
        currentMaxHp !== baseMaxHp ||
        tempHp > 0 ||
        nonlethalDamage > 0 ||
        normalAcBr.total !== baseAcNormal ||
        touchAcBr.total !== baseAcTouch ||
        flatAcBr.total !== baseAcFlat ||
        currentlyFlatFooted ||
        currentInit !== baseInit ||
        saves.fort.delta !== 0 ||
        saves.ref.delta !== 0 ||
        saves.will.delta !== 0 ||
        attacks.some((a) => a.attackDelta !== 0 || a.damageDelta !== 0 || a.currentCritRange !== a.baseCritRange || a.reachDelta !== 0 || a.hasExtraAttack) ||
        speedBr.deltaFeet !== 0 ||
        activeEffects.length > 0 ||
        currentSize !== baseSize),
  );

  return {
    schemaVersion: 1,
    actorId,
    actorName,
    context,
    viewerRole,
    revision,
    round,
    hasLiveState,
    liveStateLabelPt: liveStateLabelForContext(context, hasLiveState),
    hasAnyDifference,
    size: { base: baseSize, current: currentSize, changed: currentSize !== baseSize },
    creatureType: {
      base: baseCreatureType,
      current: currentCreatureType,
      changed: currentCreatureType !== baseCreatureType,
    },
    abilities,
    hp: {
      baseMaxHp,
      currentHp,
      currentMaxHp,
      maxHpDelta: currentMaxHp - baseMaxHp,
      tempHp,
      nonlethalDamage,
      contributions: hpContributions,
    },
    ac: {
      normal: {
        base: baseAcNormal,
        current: normalAcBr.total,
        delta: normalAcBr.total - baseAcNormal,
        contributions: normalAcBr.contributions,
        contextual: normalAcBr.contextual,
      },
      touch: {
        base: baseAcTouch,
        current: touchAcBr.total,
        delta: touchAcBr.total - baseAcTouch,
        contributions: touchAcBr.contributions,
        contextual: touchAcBr.contextual,
      },
      flatFooted: {
        base: baseAcFlat,
        current: flatAcBr.total,
        delta: flatAcBr.total - baseAcFlat,
        contributions: flatAcBr.contributions,
        contextual: flatAcBr.contextual,
      },
      currentlyFlatFooted,
      currentEffectiveAc,
    },
    initiative: {
      base: baseInit,
      current: currentInit,
      delta: currentInit - baseInit,
      contributions: initContributions,
      contextual: initContextual,
    },
    saves,
    bab: {
      base: baseBab,
      current: currentBab,
      delta: currentBab - baseBab,
      iterativeBonuses: iterativePenalties(currentBab).map((p) => currentBab + p),
    },
    attacks,
    speed: {
      primary: speedBr.modes[0]!,
      modes: speedBr.modes,
    },
    skills,
    spellcasting,
    activeEffects,
    capabilities: {
      hasLiveState,
      inCombat,
      isTransformed: Boolean(liveCombatant?.activeTransformation),
      ...(liveCombatant?.activeTransformation
        ? { transformationLabelPt: liveCombatant.activeTransformation.formNamePt }
        : {}),
      equipmentMelded: Boolean(liveCombatant?.meldedEquipment),
      canCastInCurrentForm: formCastCheck.allowed,
      ...(formCastCheck.reason ? { spellcastingBlockReasonPt: formCastCheck.reason } : {}),
      immunitiesPt,
      damageReductionsPt,
      energyResistancesPt,
      energyImmunitiesPt,
      energyVulnerabilitiesPt,
      spellResistance: evalCombatant
        ? effectiveSpellResistance(evalCombatant)
        : (summary?.spellResistance ?? 0),
      limitationsPt,
    },
    ...(liveCombatant && getWildShapeEquipmentState(liveCombatant)
      ? { equipmentStatus: getWildShapeEquipmentState(liveCombatant) }
      : {}),
  };
}

/**
 * Projeção autorizada fail-closed de `EffectiveSheetView`:
 * - Oponentes (PvP ativo) e jogadores tentando ler inimigos/NPCs recebem `null` (nunca vaza stats nem efeitos).
 * - Jogadores lendo própria ficha ou de aliado nunca recebem efeitos `gm-only`/`hiddenFromPlayers` nem IDs/rótulos de fontes ocultas.
 */
export function projectAuthorizedEffectiveSheetView(
  input: ProjectEffectiveSheetInput,
): EffectiveSheetView | null {
  if (input.viewerRole === "opponent") {
    return null;
  }
  if (input.viewerRole !== "gm" && input.combatant && input.combatant.team === "monsters") {
    return null;
  }
  if (input.viewerRole === "spectator" && input.context === "arena-pvp" && input.combat?.status === "active") {
    return null;
  }
  return projectEffectiveSheetView(input);
}
