import type {
  AbilityScores,
  AttackProfile,
  Size,
} from "@/lib/rules/types";
import type {
  AnimalCompanionRecord,
  CompanionOwnerContext,
  CompanionSpecialAbilityId,
} from "@/lib/rules/companions";

export const COMPANION_EQUIPMENT_SCHEMA_VERSION = 1 as const;
export const COMPANION_INSTANCE_ID_PREFIX = "comp_item_" as const;
export const SANDBOX_COMPANION_ITEM_PREFIX = "sbx_comp_item_" as const;

export type CompanionBodyForm = "nonhumanoid";
export type CompanionLocomotionPosture = "biped" | "quadruped";

export type CompanionAnatomyGroup =
  | "theropod-dinosaur"
  | "ceratopsian-dinosaur"
  | "canine"
  | "feline"
  | "ursine"
  | "avian"
  | "primate"
  | "mustelid"
  | "rodent"
  | "porcine"
  | "crocodilian"
  | "reptilian"
  | "pachyderm";

export type CompanionArmorCategory = "light" | "medium" | "heavy";

export type CompanionBaseArmorId =
  | "padded"
  | "leather"
  | "studded-leather"
  | "chain-shirt"
  | "armor-hide"
  | "scale-mail"
  | "chainmail"
  | "breastplate"
  | "splint-mail"
  | "banded-mail"
  | "half-plate"
  | "full-plate";

export type CompanionBardingMaterialId = "standard" | "mithral" | "dragonhide";

/** Espaços avaliados para companheiro animal — inicial ativo somente `armor`. */
export type CompanionEquipmentSlotId = "armor" | "neck";

/** Espaços humanoides explicitamente proibidos para companheiros animais. */
export type CompanionForbiddenSlotId =
  | "weapon"
  | "weapon2"
  | "shield"
  | "head"
  | "eyes"
  | "shoulders"
  | "body"
  | "torso"
  | "arms"
  | "hands"
  | "ring1"
  | "ring2"
  | "waist"
  | "feet";

export type CompanionSlotSupportStatus =
  | "homologated"
  | "planned-not-enabled"
  | "forbidden";

export interface CompanionSlotPolicy {
  slot: CompanionEquipmentSlotId | CompanionForbiddenSlotId;
  labelPt: string;
  status: CompanionSlotSupportStatus;
  anatomicallyCompatible: boolean;
  enabledInCurrentSlice: boolean;
  reasonPt: string;
  ruleRefIds: readonly string[];
}

export interface CompanionSpeciesAnatomySpec {
  speciesId: string;
  monsterId: string;
  labelPt: string;
  size: Size;
  bodyForm: CompanionBodyForm;
  posture: CompanionLocomotionPosture;
  anatomyGroup: CompanionAnatomyGroup;
  canFly: boolean;
  /** Barda corporal homologada no recorte atual. */
  allowsBarding: boolean;
  /** Anatomia comporta coleira/amuleto de pescoço (avaliado para fatia futura; não habilitado em A). */
  neckCollarAnatomicallyCompatible: boolean;
  /** Espécies como Fleshraker (MM III) têm prioridade explícita de QA e ficha. */
  prioritySpecies?: boolean;
  /** Notas de anatomia e restrições físicas (ex.: voo bloqueado em barda média/pesada). */
  anatomyNotesPt: readonly string[];
}

export interface CompanionBardingSizeModifier {
  size: Size;
  bodyForm: CompanionBodyForm;
  costMultiplier: number;
  weightMultiplier: number;
  /** PHB 3.5 Tabela 7-6 nota 1: criaturas Miúdas ou menores dividem o bônus de armadura por 2. */
  armorBonusDivisor: 1 | 2;
}

export interface CompanionBardingSpec {
  baseArmorId: CompanionBaseArmorId;
  size: Size;
  bodyForm: CompanionBodyForm;
  masterwork: boolean;
  materialId: CompanionBardingMaterialId;
}

export interface CompanionPriceBreakdownLine {
  labelPt: string;
  amountCp: number;
}

export interface CompanionBardingCatalogEntry {
  id: string;
  spec: CompanionBardingSpec;
  baseArmorId: CompanionBaseArmorId;
  baseNamePt: string;
  baseNameEn: string;
  namePt: string;
  nameEn: string;
  slot: "armor";
  size: Size;
  bodyForm: CompanionBodyForm;
  /** Categoria estrutural da armadura base (usada para requisito de proficiência). */
  baseCategory: CompanionArmorCategory;
  /** Categoria efetiva para deslocamento, Evasão, corrida e voo (Mithral reduz 1 degrau). */
  effectiveCategory: CompanionArmorCategory;
  /** Categoria exigida para evitar penalidade de falta de proficiência (conservador SRD/FAQ 3.5). */
  proficiencyCategory: CompanionArmorCategory;
  /** Indica se a peça contém metal (informativo; o juramento metálico do PHB aplica-se ao Druida, não ao animal). */
  isMetal: boolean;
  masterwork: boolean;
  materialId: CompanionBardingMaterialId;
  armorBonus: number;
  /** Bônus antes da divisão por tamanho Miúdo ou menor. */
  baseArmorBonus: number;
  maxDex: number | null;
  /** Penalidade de armadura (sempre <= 0). */
  checkPenalty: number;
  arcaneSpellFailure: number;
  /** Peso final em libras (lb.) após multiplicador de tamanho e eventual Mithral (1/2). */
  weightLb: number;
  /** Preço final de mercado em peças de cobre (1 PO = 100 PC). */
  priceCp: number;
  priceGp: number;
  priceBreakdown: readonly CompanionPriceBreakdownLine[];
  /** Tempo de vestir em minutos (PHB p. 111: 5× Tabela 7-7 para bardas). */
  donMinutes: number;
  /** Tempo de retirar em minutos (PHB p. 111: 5× Tabela 7-7 para bardas). */
  removeMinutes: number;
  notesPt: readonly string[];
  ruleRefIds: readonly string[];
}

export type CompanionLoadCategory = "light" | "medium" | "heavy" | "overloaded";

export interface CompanionCarryingCapacity {
  strength: number;
  size: Size;
  posture: CompanionLocomotionPosture;
  sizePostureMultiplier: number;
  lightMaxLb: number;
  mediumMaxLb: number;
  heavyMaxLb: number;
  liftOverHeadMaxLb: number;
  liftOffGroundMaxLb: number;
  dragMaxLb: number;
}

export interface CompanionEncumbranceEvaluation {
  capacity: CompanionCarryingCapacity;
  carriedWeightLb: number;
  loadCategory: CompanionLoadCategory;
  loadMaxDex: number | null;
  loadCheckPenalty: number;
  runMultiplier: 0 | 3 | 4 | 5;
  blocksFlight: boolean;
  losesDexToAc: boolean;
  warningsPt: readonly string[];
}

export interface CompanionProficiencyEvaluation {
  proficientCategories: readonly CompanionArmorCategory[];
  hasLightProficiency: boolean;
  hasMediumProficiency: boolean;
  hasHeavyProficiency: boolean;
  proficientWithCurrentBarding: boolean;
  requiredCategory: CompanionArmorCategory | null;
  /** Penalidade de falta de proficiência aplicada a jogadas de ataque (<= 0). */
  attackRollPenalty: number;
  /** Penalidade de falta de proficiência aplicada a testes de FOR/DES, incluindo Iniciativa (<= 0). */
  abilityAndInitiativePenalty: number;
  /** Penalidade de falta de proficiência aplicada a todas as perícias de FOR/DES (<= 0). */
  nonproficientSkillPenalty: number;
  warTrainedOverride: boolean;
  featBudget: number;
  invalidPrerequisiteFeats: readonly string[];
  notesPt: readonly string[];
}

export interface CompanionTypedAcBreakdown {
  base: 10;
  dexRaw: number;
  dexApplied: number;
  maxDexLimit: number | null;
  sizeMod: number;
  /** Bônus de armadura da barda (tipo `armor`; acumula com `natural`). */
  armorBonus: number;
  /** Bônus de armadura natural da espécie + progressão (tipo `natural`; acumula com `armor`). */
  naturalArmor: number;
  /** Bônus de aprimoramento de armadura natural externo opcional (ex.: Pele de Árvore — nunca empilha consigo mesmo). */
  naturalArmorEnhancement: number;
  deflection: number;
  dodge: number;
  totalAc: number;
  touchAc: number;
  flatFootedAc: number;
}

export interface CompanionAttackEquipmentProjection {
  id: string;
  name: string;
  naturalRole?: "primary" | "secondary";
  baseAttackBonus: number;
  nonproficientBardingPenalty: number;
  effectiveAttackBonus: number;
  damage: string;
}

export interface CompanionEquipmentEffects {
  speciesId: string;
  size: Size;
  posture: CompanionLocomotionPosture;
  barding: CompanionBardingCatalogEntry | null;
  bardingSource: "none" | "instance" | "legacy-readonly";
  proficiency: CompanionProficiencyEvaluation;
  encumbrance: CompanionEncumbranceEvaluation;
  ac: CompanionTypedAcBreakdown;
  /** Penalidade efetiva de armadura/carga para perícias de movimento (pior entre barda e carga, sem acumular). */
  effectiveArmorCheckPenalty: number;
  /** Penalidade efetiva para Natação (2× penalidade de armadura/carga). */
  swimCheckPenalty: number;
  /** DES máxima efetiva combinando barda e carga (menor limite, sem acumular). */
  effectiveMaxDex: number | null;
  /** Penalidade aplicada às jogadas de ataque natural por falta de proficiência com a barda (<= 0). */
  attackRollPenalty: number;
  /** Penalidade aplicada à Iniciativa e demais testes de habilidade FOR/DES por falta de proficiência (<= 0). */
  initiativePenalty: number;
  baseSpeed: number;
  effectiveSpeed: number;
  baseFlySpeed: number;
  effectiveFlySpeed: number;
  flightBlockedReasonPt?: string;
  runMultiplier: 0 | 3 | 4 | 5;
  evasionBase: boolean;
  improvedEvasionBase: boolean;
  evasionActive: boolean;
  evasionDisabledReasonPt?: string;
  /** Alerta PHB p. 104 / p. 111 sobre fadiga ao dormir de barda média/pesada ou cuidado com fricção. */
  sleepFatigueRisk: boolean;
  attacks: readonly CompanionAttackEquipmentProjection[];
  warningsPt: readonly string[];
}

export interface CompanionEquipmentComparisonMetric {
  id:
    | "ac"
    | "touch-ac"
    | "flat-footed-ac"
    | "max-dex"
    | "acp"
    | "attack-penalty"
    | "initiative-penalty"
    | "speed"
    | "fly-speed"
    | "weight"
    | "evasion";
  labelPt: string;
  from: number | string | null;
  to: number | string | null;
  delta: number | null;
  sentiment: "gain" | "loss" | "neutral";
  formattedFromPt: string;
  formattedToPt: string;
}

export interface CompanionEquipmentComparison {
  before: CompanionEquipmentEffects;
  after: CompanionEquipmentEffects;
  metrics: readonly CompanionEquipmentComparisonMetric[];
  ownerCopperBefore?: number;
  ownerCopperAfter?: number;
  priceCp?: number;
  warningsPt: readonly string[];
}

export type CompanionInventoryOrigin =
  | "owner-purchase"
  | "gm-grant"
  | "legacy-readonly"
  | "sandbox-clone";

export interface CompanionInventoryInstance {
  instanceId: string;
  itemId: string;
  slot: "armor";
  companionId: string;
  ownerContext: CompanionOwnerContext;
  spec: CompanionBardingSpec;
  resolved: CompanionBardingCatalogEntry;
  /** Presente somente quando equipada em um espaço homologado. */
  boundSlot?: "armor";
  origin: CompanionInventoryOrigin;
  /** Itens legados migrados em leitura jamais geram revenda ou PO grátis. */
  sellable: boolean;
  purchasePriceCp: number;
  purchasedAt: string;
  rulesVersion: string;
}

export interface CompanionEquipmentLedgerEntry {
  id: string;
  at: string;
  action: "buy" | "sell" | "equip" | "unequip";
  companionId: string;
  ownerEntityId: string;
  ownerContext: CompanionOwnerContext;
  instanceId: string;
  itemId: string;
  /** Delta no saldo do DONO em PC (negativo na compra, positivo na revenda, 0 em equip/unequip). */
  ownerCopperDelta: number;
  idempotencyKey?: string;
  notePt: string;
}

/**
 * Extensão retrocompatível prevista para `HeroCompanionConfigJson.equipment` na Fatia B (sem DDL).
 * Companheiros nunca possuem saldo próprio de PO nem XP independente.
 */
export interface CompanionEquipmentState {
  schemaVersion: typeof COMPANION_EQUIPMENT_SCHEMA_VERSION;
  instances: CompanionInventoryInstance[];
  equippedSlots: Partial<Record<"armor", string>>;
  ledger: CompanionEquipmentLedgerEntry[];
  processedIdempotencyKeys: string[];
}

export type CompanionEquipmentBlockerCode =
  | "UNSUPPORTED_HOST"
  | "COMPANION_INACTIVE"
  | "COMPANION_DEAD"
  | "COMPANION_BONDING"
  | "COMPANION_DISMISSED"
  | "IN_ACTIVE_COMBAT"
  | "UNKNOWN_SPECIES"
  | "FORBIDDEN_SLOT"
  | "SLOT_NOT_ENABLED"
  | "UNSUPPORTED_ITEM"
  | "MAGIC_BARDING_UNSUPPORTED"
  | "UNSUPPORTED_MATERIAL"
  | "MATERIAL_INCOMPATIBLE_WITH_ARMOR"
  | "SIZE_MISMATCH"
  | "INSUFFICIENT_OWNER_FUNDS"
  | "SHOP_DISABLED"
  | "ITEM_BLOCKED_BY_POLICY"
  | "EXCEEDS_MAX_PRICE_POLICY"
  | "INSTANCE_NOT_FOUND"
  | "INSTANCE_ALREADY_OWNED_BY_OWNER"
  | "INSTANCE_NOT_SELLABLE"
  | "SLOT_EMPTY"
  | "OVERLOADED_WEIGHT"
  | "INVALID_LEGACY_STATE";

export interface CompanionEquipmentBlocker {
  code: CompanionEquipmentBlockerCode;
  messagePt: string;
}

export type CompanionEquipmentHostId =
  | "global-sheet"
  | "gm-mesa"
  | "story-solo"
  | "story-coop"
  | "arena-online"
  | "arena-local-sandbox"
  | "mcp";

export interface CompanionEquipmentHostSupportEntry {
  host: CompanionEquipmentHostId;
  labelPt: string;
  readSupported: boolean;
  mutationSupported: boolean;
  persistenceMode: "db-companion-jsonb" | "campaign-save-snapshot" | "ephemeral-sandbox" | "none";
  status: "planned-not-integrated" | "partial" | "verified";
  notesPt: string;
}

export interface CompanionEquipmentSheetInput {
  speciesId: string;
  size: Size;
  totalHd: number;
  abilities: AbilityScores;
  naturalArmor: number;
  bab: number;
  speed: number;
  flySpeed?: number;
  feats: readonly string[];
  specialAbilities: readonly CompanionSpecialAbilityId[];
  attacks: readonly AttackProfile[];
  /** Peso adicional carregado pelo companheiro além da barda equipada (em lb.). */
  additionalCarriedWeightLb?: number;
  /** Bônus de aprimoramento de armadura natural externo (ex.: Pele de Árvore), para checagem de empilhamento. */
  externalNaturalArmorEnhancement?: number;
  /** Bônus de deflexão externo (opcional). */
  externalDeflectionBonus?: number;
  /** Bônus de esquiva externo (opcional). */
  externalDodgeBonus?: number;
  /** Flag explícita e auditada (padrão `false`) para montaria treinada para guerra; nunca presumida. */
  warTrained?: boolean;
}

export type CompanionRecordEquipmentInput = Pick<
  AnimalCompanionRecord,
  "id" | "ownerContext" | "ownerEntityId" | "speciesId" | "status" | "bardingArmorId" | "feats"
> & {
  equipment?: CompanionEquipmentState;
};

export interface CompanionRuleReference {
  id: string;
  topicPt: string;
  sourcePt: string;
  localArtifactRef: string;
  summaryPt: string;
}
