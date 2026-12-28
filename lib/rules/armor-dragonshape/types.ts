import type {
  AbilitySpec,
  ArmorCategory,
  DamageType,
  FlightManeuverability,
  Size,
} from "@/lib/rules/types";
import type {
  InventoryItemInstance,
  SpecialMaterialId,
  SupportLevel,
} from "@/lib/data/compendium/schema";

/**
 * 10 cores canônicas de dragões verdadeiros suportadas pela Armadura da Forma Dracônica
 * (Draconomicon D&D 3.5, pp. 117–118).
 */
export type DragonshapeColor =
  | "black"
  | "blue"
  | "brass"
  | "bronze"
  | "copper"
  | "gold"
  | "green"
  | "red"
  | "silver"
  | "white";

export type DragonshapeDragonFamily = "chromatic" | "metallic";

/** Tipos de energia elemental válidos para a resistência extraordinária 5 da armadura. */
export type DragonshapeEnergyType = Extract<DamageType, "acid" | "cold" | "electricity" | "fire">;

/** Portes permitidos pela exceção da Armadura da Forma Dracônica (Draconomicon p. 118). */
export type DragonshapeAllowedSize = Extract<Size, "small" | "medium">;

export type DragonshapeAgeCategory = "wyrmling" | "very-young" | "young" | "juvenile";

/** ID canônico imutável por variante de cor da armadura. */
export type ArmorDragonshapeItemId = `armor-dragonshape-${DragonshapeColor}`;

/**
 * Fonte de transformação dedicada e separada de `"wild-shape"`, `"polymorph"` e `"gm-adjudicated"`.
 * Não altera o union compartilhado em `lib/rules/types.ts` nesta fatia isolada; na integração
 * serial (Fase B), `TransformationSourceKind` passa a incluir esta literal.
 */
export const ARMOR_DRAGONSHAPE_SOURCE_KIND = "armor-dragonshape" as const;
export type ArmorDragonshapeSourceKind = typeof ARMOR_DRAGONSHAPE_SOURCE_KIND;

/** Clipes presentes nos 10 GLBs `dragao-codex*.glb` auditados no repositório. */
export type AllowedDragonshapeAnimationClip =
  | "Idle_A"
  | "Idle_B"
  | "Walking_A"
  | "Running_A"
  | "Hit_A"
  | "Death_A"
  | "Dodge_Backward"
  | "Dragon_Bite"
  | "Dragon_Claw";

/** Clipes presentes no GLB que NÃO podem ser acionados por formas Pequenas/Médias sem a habilidade. */
export type ForbiddenDragonshapeAnimationClip = "Dragon_Breath" | "Dragon_Tail_Slap";

export type DragonshapeGlbClip =
  | AllowedDragonshapeAnimationClip
  | ForbiddenDragonshapeAnimationClip;

/**
 * Propriedades mecânicas da base Dragoncraft Hide Armor +3 (Draconomicon pp. 117–118 + SRD 3.5).
 * Observação crítica de integração: `baseArmorBonus` (+3) e `enhancementBonus` (+3) ficam separados
 * para que `resolveLoadout` some `3 + 3 = +6` sem jamais aplicar o `+3` duas vezes.
 */
export interface DragonshapeArmorMechanics {
  readonly baseArmorId: "armor-hide";
  readonly baseArmorCategory: Extract<ArmorCategory, "medium">;
  /** Dragoncraft trata a armadura como uma categoria mais leve para deslocamento/limitações (Média -> Leve). */
  readonly effectiveArmorCategory: Extract<ArmorCategory, "light">;
  /** Proficiência base da armadura de referência (Gibão de Peles = Média; Druidas já possuem Leve e Média). */
  readonly proficiencyCategory: Extract<ArmorCategory, "medium">;
  readonly baseArmorBonus: 3;
  readonly enhancementBonus: 3;
  readonly totalArmorBonus: 6;
  readonly maxDex: 4;
  readonly baseCheckPenalty: -3;
  /** Draconomicon p. 117: redução total de 2 pontos na ACP (já incluindo o ponto de obra-prima). */
  readonly dragoncraftCheckPenaltyReduction: 2;
  readonly effectiveCheckPenalty: -1;
  readonly spellFailure: 20;
  readonly speed30Feet: 30;
  readonly speed20Feet: 20;
  readonly weightLb: 25;
  readonly materialId: Extract<SpecialMaterialId, "dragonhide">;
  readonly isMetal: false;
  readonly includesMasterwork: true;
  /** Armor of Dragonshape NÃO herda automaticamente a propriedade SRD Wild (+3). */
  readonly inheritsWildProperty: false;
  readonly casterLevel: 7;
  readonly auraStrength: "moderate";
  readonly auraSchool: "transmutation";
  readonly priceGp: 23_165;
  readonly priceCp: 2_316_500;
  readonly energyResistanceAmount: 5;
  readonly energyResistanceOrigin: "extraordinary";
  readonly usesPerDay: 1;
  readonly maxDurationHours: 7;
  readonly maxDurationSeconds: 25_200;
  readonly maxDurationRounds: 4_200;
}

export interface ArmorOfDragonshapeVariant {
  readonly itemId: ArmorDragonshapeItemId;
  readonly color: DragonshapeColor;
  readonly family: DragonshapeDragonFamily;
  readonly colorLabelPt: string;
  readonly colorLabelEn: string;
  readonly namePt: string;
  readonly nameEn: string;
  readonly aliases: readonly string[];
  readonly energyType: DragonshapeEnergyType;
  readonly energyLabelPt: string;
  readonly tokenId: string;
  readonly tokenUrl: string;
  readonly mechanics: DragonshapeArmorMechanics;
}

export interface DragonshapeCandidateForm {
  readonly formId: string;
  readonly color: DragonshapeColor;
  readonly family: DragonshapeDragonFamily;
  readonly ageCategory: DragonshapeAgeCategory;
  readonly size: DragonshapeAllowedSize;
  readonly hd: number;
  readonly namePt: string;
  readonly nameEn: string;
  readonly tokenId: string;
  readonly tokenUrl: string;
  /** Armas naturais canônicas segundo Livro dos Monstros 3.5 p. 69 (Pequeno: mordida+2 garras; Médio: mordida+2 garras+2 asas). */
  readonly expectedNaturalWeapons: readonly ("bite" | "claw" | "wing")[];
  readonly allowedAnimationClips: readonly AllowedDragonshapeAnimationClip[];
  readonly forbiddenAnimationClips: readonly ForbiddenDragonshapeAnimationClip[];
}

export type DragonshapeHitDiceCapMode =
  | "druid-level"
  | "character-hd"
  | "unrestricted-by-item";

export type DragonshapeFamiliarityMode =
  | "require-familiar-dragon"
  | "exempt-same-color";

export type DragonshapeActionCost = "standard" | "move" | "full-round" | "free";

export type DragonshapeInitialHealPolicy = "none" | "wild-shape-rest-heal";

export type DragonshapeEquipmentMeldPolicy = "meld-all-except-preserved";

export type DragonshapeMeldedResistancePolicy =
  | "suppressed-while-melded"
  | "remains-active-while-dragonshaped";

export type DragonshapeMultimorphPolicy =
  | "blocked"
  | "same-color-small-medium-only";

export type DragonshapeDispelPolicy =
  | "su-like-not-dispellable"
  | "magic-item-suppressible-1d4-rounds";

/**
 * Política explícita e conservadora de adjudicação para todos os pontos abertos da p. 118 do Draconomicon.
 * O padrão do módulo NUNCA libera capacidades não comprovadas nem inventa sopro/talentos/curas.
 */
export interface DragonshapeAdjudicationPolicy {
  /** Limite de DV: padrão conservador usa exclusivamente o nível efetivo de Druida (nunca nível total 13 nem NC 7). */
  readonly hitDiceCapMode: DragonshapeHitDiceCapMode;
  /** Familiaridade: padrão conservador exige familiaridade explícita com a forma/cor dracônica. */
  readonly familiarityMode: DragonshapeFamiliarityMode;
  /** Ação de ativação: padrão ação padrão (standard). */
  readonly activationAction: DragonshapeActionCost;
  /** Ação para reverter voluntariamente: padrão ação padrão (standard). */
  readonly revertAction: DragonshapeActionCost;
  /** Cura de entrada: padrão conservador `"none"` (não inventar cura grátis sem adjudicação). */
  readonly initialHealPolicy: DragonshapeInitialHealPolicy;
  /** Equipamento na forma dracônica: padrão conservador mescla itens (exceto preservados por Wild/Clasp compatíveis). */
  readonly equipmentMeldPolicy: DragonshapeEquipmentMeldPolicy;
  /** Resistência 5 (Ex) enquanto a armadura está fundida na forma dracônica: padrão conservador `"suppressed-while-melded"`. */
  readonly meldedArmorResistancePolicy: DragonshapeMeldedResistancePolicy;
  /** Multiforme (Metamorfo de Guerra Nv 5): padrão conservador `"blocked"` nesta fonte de item. */
  readonly multimorphPolicy: DragonshapeMultimorphPolicy;
  /** Dissipação da transformação: padrão `"su-like-not-dispellable"` (AMF sempre suprime magia/Su). */
  readonly dispelPolicy: DragonshapeDispelPolicy;
  /** Registro opcional de adjudicação da mesa/Mestre quando algum default conservador for relaxado. */
  readonly adjudicationRecordId?: string;
  readonly notesPt?: string;
}

export type DragonshapeGateKind =
  | "persistence"
  | "actor"
  | "wild-shape-feature"
  | "equipment"
  | "color"
  | "size"
  | "allowlist"
  | "hit-dice"
  | "familiarity"
  | "daily-charge"
  | "space"
  | "action"
  | "multimorph"
  | "meld"
  | "abilities";

export type DragonshapeBlockerCode =
  | "unsafe-persistence-context"
  | "companion-forbidden"
  | "actor-incapacitated"
  | "missing-wild-shape-feature"
  | "armor-not-equipped"
  | "invalid-armor-instance"
  | "unknown-or-disallowed-form"
  | "color-mismatch"
  | "size-not-allowed"
  | "hit-dice-exceeded"
  | "unfamiliar-dragon-form"
  | "daily-charge-exhausted"
  | "duplicate-idempotency-key"
  | "no-space-for-size"
  | "already-in-same-form"
  | "multimorph-blocked"
  | "multimorph-invalid-swap"
  | "armor-removal-blocked-while-transformed";

export interface DragonshapeBlocker {
  readonly code: DragonshapeBlockerCode;
  readonly gate: DragonshapeGateKind;
  readonly reasonPt: string;
}

export interface DragonshapeFormEligibilityResult {
  readonly eligible: boolean;
  readonly formId: string;
  readonly candidate: DragonshapeCandidateForm | null;
  readonly hd: number | null;
  readonly maxAllowedHd: number | null;
  readonly hitDiceCapBasisPt: string;
  readonly primaryBlocker: DragonshapeBlocker | null;
  readonly blockers: readonly DragonshapeBlocker[];
  readonly adjudicationNotesPt: readonly string[];
}

export interface DragonshapeExcludedAbilityEntry {
  readonly id: string;
  readonly labelPt: string;
  readonly category:
    | "supernatural"
    | "spell-like"
    | "ex-special-quality"
    | "spellcasting"
    | "feat-not-granted"
    | "racial-defense"
    | "unknown-denied";
  readonly reasonPt: string;
}

export interface DragonshapeAbilityFilterResult {
  readonly formId: string;
  readonly grantedSpecs: readonly AbilitySpec[];
  readonly excludedEntries: readonly DragonshapeExcludedAbilityEntry[];
  readonly grantsDragonWildShapeFeat: false;
  readonly grantsBreathWeapon: false;
  readonly grantsDragonSpellcasting: false;
  readonly grantsRacialImmunities: false;
  readonly grantsRacialVulnerabilities: false;
}

export interface DragonshapeWarshaperFeatureStatus {
  readonly featureId:
    | "morphic-immunities"
    | "morphic-weapons"
    | "morphic-body"
    | "morphic-reach"
    | "morphic-healing"
    | "multimorph";
  readonly labelPt: string;
  readonly minLevel: number;
  readonly unlocked: boolean;
  readonly allowedInDragonshape: boolean;
  readonly reasonPt: string;
}

export interface DragonshapeWarshaperEvaluation {
  readonly warshaperLevel: number;
  readonly isCompanion: boolean;
  readonly morphicBodyStrBonus: number;
  readonly morphicBodyConBonus: number;
  readonly morphicBodyHpBonusPerHd: number;
  readonly morphicReachBonusFeet: number;
  readonly morphicFastHealing: number;
  readonly allowsMorphicWeapons: boolean;
  readonly allowsMultimorphSwap: boolean;
  readonly features: readonly DragonshapeWarshaperFeatureStatus[];
}

export interface DragonshapeEquipmentMeldEvaluation {
  readonly equipmentMelds: true;
  readonly armorItselfMelds: true;
  readonly armorItselfInheritsWild: false;
  readonly canAttachWildingClaspToArmorSlot: false;
  readonly canRemoveOrSwapArmorWhileTransformed: false;
  readonly preservesCompatibleClaspItems: true;
  readonly armorResistanceActiveWhileMelded: boolean;
  readonly armorAcBonusActiveWhileMelded: false;
  readonly reasonPt: string;
}

export interface DragonshapeResistanceEvaluation {
  readonly energyType: DragonshapeEnergyType | null;
  readonly energyLabelPt: string | null;
  readonly origin: "extraordinary";
  readonly sourceKind: "equipment-dragoncraft-armor";
  readonly armorInstanceId: string | null;
  readonly armorItemId: ArmorDragonshapeItemId | null;
  readonly baseAmount: 0 | 5;
  readonly effectiveAmount: 0 | 5;
  readonly status: "active" | "suppressed" | "inactive";
  readonly affectedByAntimagic: false;
  readonly dispellable: false;
  readonly stacksWithOtherEnergyResistance: false;
  readonly appliesToSavingThrows: false;
  readonly appliesToPhysicalDamage: false;
  readonly reasonPt: string;
}

export interface DragonshapeResistanceSourceContribution {
  readonly sourceId: string;
  readonly sourceLabelPt: string;
  readonly origin: "innate" | "spell" | "extraordinary-equipment";
  readonly amount: number;
  readonly status: "active" | "suppressed" | "inactive";
}

export interface DragonshapeEffectiveResistanceResolution {
  readonly damageType: DamageType;
  readonly effectiveAmount: number;
  readonly winningSourceId: string | null;
  readonly winningSourceLabelPt: string | null;
  readonly stacked: false;
  readonly contributions: readonly DragonshapeResistanceSourceContribution[];
}

export type DragonshapePersistenceContext =
  | "gm-campaign"
  | "story-solo"
  | "story-coop"
  | "arena-persistent"
  | "arena-sandbox"
  | "global-sheet"
  | "local-unpersisted";

export interface DragonshapePersistenceCapabilities {
  readonly context: DragonshapePersistenceContext;
  readonly persistsInstanceDailyLedger: boolean;
  readonly hasAuthoritativeGameClock: boolean;
  readonly hasAuthoritativeRestEpoch: boolean;
  readonly enforcesRevisionCas: boolean;
  readonly writesGlobalEconomy: boolean;
  readonly isIsolatedSandbox: boolean;
}

export interface DragonshapeGameClockSnapshot {
  readonly restEpoch: number;
  readonly day: number;
  readonly elapsedSeconds: number;
}

export interface ArmorDragonshapeDailyChargeRecord {
  readonly version: 1;
  readonly instanceId: string;
  readonly armorItemId: ArmorDragonshapeItemId;
  readonly color: DragonshapeColor;
  readonly usesPerDay: 1;
  readonly usesSpentInCurrentDay: 0 | 1;
  readonly lastUsedRestEpoch: number | null;
  readonly lastUsedDay: number | null;
  readonly lastUsedAtGameSeconds: number | null;
  readonly lastUsedContext: DragonshapePersistenceContext | null;
  readonly lastActivationId: string | null;
  readonly lastIdempotencyKey: string | null;
  readonly transferredWhileSpent: boolean;
}

/** Ledger por instância (chaveado estritamente por `instanceId`), separado de `wildShapeUsesSpent` e de consumíveis destrutivos. */
export type ArmorDragonshapeDailyChargeLedger = Readonly<
  Record<string, ArmorDragonshapeDailyChargeRecord>
>;

export type DragonshapeRestResetTrigger =
  | "long-rest-legitimate"
  | "new-game-day-authoritative"
  | "reload"
  | "reconnect"
  | "combat-start"
  | "combat-end"
  | "arena-entry"
  | "interrupted-rest"
  | "short-rest"
  | "transfer"
  | "equip-toggle"
  | "sell-rebuy";

export interface ArmorDragonshapeChargeAvailability {
  readonly available: boolean;
  readonly remaining: 0 | 1;
  readonly max: 1;
  readonly spent: 0 | 1;
  readonly instanceId: string;
  readonly color: DragonshapeColor;
  readonly reasonPt: string;
  readonly nextResetRulePt: string;
  readonly record: ArmorDragonshapeDailyChargeRecord | null;
}

export interface ArmorDragonshapeActiveTransformationContract {
  readonly contractVersion: "armor-dragonshape-v1";
  readonly activationId: string;
  readonly formRevision: number;
  readonly sourceKind: ArmorDragonshapeSourceKind;
  readonly sourceLabelPt: string;
  readonly armorInstanceId: string;
  readonly armorItemId: ArmorDragonshapeItemId;
  readonly color: DragonshapeColor;
  readonly energyType: DragonshapeEnergyType;
  readonly formId: string;
  readonly formNamePt: string;
  readonly formSize: DragonshapeAllowedSize;
  readonly formHd: number;
  readonly tokenId: string;
  readonly tokenUrl: string;
  readonly totalDurationSeconds: 25_200;
  readonly remainingDurationSeconds: number;
  readonly activationAction: DragonshapeActionCost;
  readonly revertAction: DragonshapeActionCost;
  readonly consumesWildShapeUse: false;
  readonly consumesArmorDailyCharge: true;
  readonly initialHealApplied: boolean;
  readonly equipmentMelds: true;
  readonly armorItselfInheritsWild: false;
  readonly armorResistanceActiveWhileMelded: boolean;
  readonly allowsNormalSpellcasting: false;
  readonly canVoluntarilyRevert: true;
  readonly dispellable: boolean;
  readonly suppressedInAntimagicField: true;
  readonly isSuppressedByAntimagic: boolean;
  readonly allowedAnimationClips: readonly AllowedDragonshapeAnimationClip[];
  readonly forbiddenAnimationClips: readonly ForbiddenDragonshapeAnimationClip[];
  readonly grantedAbilities: readonly AbilitySpec[];
  readonly speedFeet: number;
  readonly flySpeedFeet?: number;
  readonly flyManeuverability?: FlightManeuverability;
  readonly reachFeet: number;
  readonly naturalArmor: number;
  readonly morphicBodyHpBonusApplied: number;
  readonly policySnapshot: DragonshapeAdjudicationPolicy;
}

export interface ArmorDragonshapeInstanceValidation {
  readonly valid: boolean;
  readonly variant: ArmorOfDragonshapeVariant | null;
  readonly instanceId: string | null;
  readonly errorsPt: readonly string[];
}

export interface ArmorDragonshapeInventoryBuildInput {
  readonly instanceId: string;
  readonly color: DragonshapeColor;
  readonly origin: InventoryItemInstance["origin"];
  readonly boundSlot?: "armor";
  readonly paidCp?: number;
  readonly campaignId?: string;
  readonly support?: SupportLevel;
}
