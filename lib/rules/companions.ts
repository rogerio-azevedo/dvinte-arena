import { MONSTERS, type MonsterDef } from "@/lib/data/srd/monsters";
import { featBlockReason, featSlotsForBuild, hasAnimalCompanion } from "@/lib/game/feats";
import { classLevelOf, totalCharacterLevel } from "@/lib/game/multiclass";
import { abilityModifier } from "./character";
import {
  computeCompanionEquipmentEffects,
  resolveEffectiveCompanionBarding,
  type CompanionArmorCategory,
  type CompanionEquipmentEffects,
  type CompanionEquipmentState,
} from "./companion-equipment";
import { hasCondition, syncVitalConditions } from "./conditions";
import { inBounds, keyOf } from "./grid";
import { combatDistanceFeet, footprintCells, footprintSupported } from "./terrain";
import { makeCombatant } from "./combat/factory";
import { deriveTransformedAttacks, parseMonsterHitDiceCount } from "./transformation";
import type {
  AbilityScores,
  AbilitySpec,
  ActiveEffect,
  ArenaMap,
  AttackProfile,
  CharacterBuild,
  CombatAction,
  CombatState,
  Combatant,
  Condition,
  NaturalSlot,
  Position,
  Size,
} from "./types";

export type CompanionKind = "animal-companion" | "familiar" | "special-mount";
export type CompanionOwnerContext = "character" | "gm_hero";
export type CompanionLifecycleStatus = "active" | "dead" | "dismissed" | "bonding";

export type AnimalCompanionTrickId =
  | "attack"
  | "attack-all"
  | "come"
  | "defend"
  | "down"
  | "fetch"
  | "flank"
  | "guard"
  | "heel"
  | "perform"
  | "seek"
  | "stay"
  | "track"
  | "work";

export type CompanionSpecialAbilityId =
  | "link"
  | "share-spells"
  | "evasion"
  | "devotion"
  | "multiattack"
  | "improved-evasion";

export interface AnimalCompanionTrickDef {
  id: AnimalCompanionTrickId;
  labelPt: string;
  dc: number;
  combatRole: "offense" | "defense" | "positioning" | "utility";
  summaryPt: string;
}

export const ANIMAL_COMPANION_TRICKS: readonly AnimalCompanionTrickDef[] = [
  { id: "attack", labelPt: "Atacar", dc: 20, combatRole: "offense", summaryPt: "Ataca um alvo indicado (criaturas naturais comuns)." },
  { id: "attack-all", labelPt: "Atacar qualquer criatura", dc: 20, combatRole: "offense", summaryPt: "Permite atacar mortos-vivos, aberrações e criaturas não naturais (conta como 2º truque de ataque)." },
  { id: "come", labelPt: "Vir", dc: 15, combatRole: "positioning", summaryPt: "Aproxima-se do dono mesmo sob pressão." },
  { id: "defend", labelPt: "Defender", dc: 20, combatRole: "defense", summaryPt: "Protege o dono ou aliado designado e contra-ataca quem investir." },
  { id: "down", labelPt: "Recuar / Parar", dc: 15, combatRole: "defense", summaryPt: "Cessa o ataque imediatamente e recua." },
  { id: "fetch", labelPt: "Buscar", dc: 15, combatRole: "utility", summaryPt: "Recupera um objeto apontado pelo dono." },
  { id: "flank", labelPt: "Flanquear", dc: 20, combatRole: "offense", summaryPt: "Posiciona-se em flanco para apoiar ataques corpo a corpo." },
  { id: "guard", labelPt: "Guardar", dc: 20, combatRole: "defense", summaryPt: "Permanece de vigia e impede estranhos de avançar." },
  { id: "heel", labelPt: "Junto", dc: 15, combatRole: "positioning", summaryPt: "Acompanha o dono a curta distância (ideal para Compartilhar Magias a 5 pés)." },
  { id: "perform", labelPt: "Exibir", dc: 15, combatRole: "utility", summaryPt: "Executa truque simples não combativo." },
  { id: "seek", labelPt: "Procurar", dc: 15, combatRole: "utility", summaryPt: "Fareja ou rastreia alvo/objeto na área." },
  { id: "stay", labelPt: "Ficar", dc: 15, combatRole: "positioning", summaryPt: "Mantém a posição atual sem avançar." },
  { id: "track", labelPt: "Rastrear", dc: 20, combatRole: "utility", summaryPt: "Segue rastro por faro quando a espécie possui a aptidão." },
  { id: "work", labelPt: "Trabalhar", dc: 15, combatRole: "utility", summaryPt: "Puxa ou carrega carga leve." },
];

export interface AnimalCompanionSpeciesSpec {
  id: string;
  monsterId: string;
  labelPt: string;
  sourcePt: string;
  /** Nível mínimo efetivo de Druida para escolher esta espécie (1, 4, 7, 10, 13 ou 16). */
  minDruidLevel: number;
  /** Ajuste ao nível efetivo de Druida (0, -3, -6, -9, -12 ou -15). */
  levelAdjustment: number;
  /** ID visual próprio do companheiro (nunca compartilhar o mesmo miniId da forma de transformação quando houver variante). */
  companionMiniId: string;
  /** Restrições específicas da criatura que dependem de adjudicação manual do Mestre quando ainda não automatizadas. */
  manualNotesPt?: string[];
}

export const ANIMAL_COMPANION_SPECIES: readonly AnimalCompanionSpeciesSpec[] = [
  // Nível 1 (ajuste 0)
  { id: "wolf", monsterId: "wolf", labelPt: "Lobo", sourcePt: "SRD 3.5", minDruidLevel: 1, levelAdjustment: 0, companionMiniId: "wolf" },
  { id: "dog-riding", monsterId: "dog-riding", labelPt: "Cão de montaria", sourcePt: "SRD 3.5", minDruidLevel: 1, levelAdjustment: 0, companionMiniId: "dog-riding" },
  { id: "eagle", monsterId: "eagle", labelPt: "Águia", sourcePt: "SRD 3.5", minDruidLevel: 1, levelAdjustment: 0, companionMiniId: "eagle" },
  { id: "hawk", monsterId: "hawk", labelPt: "Falcão", sourcePt: "SRD 3.5", minDruidLevel: 1, levelAdjustment: 0, companionMiniId: "hawk" },
  { id: "owl", monsterId: "owl", labelPt: "Coruja", sourcePt: "SRD 3.5", minDruidLevel: 1, levelAdjustment: 0, companionMiniId: "owl" },
  { id: "badger", monsterId: "badger", labelPt: "Texugo", sourcePt: "SRD 3.5", minDruidLevel: 1, levelAdjustment: 0, companionMiniId: "badger" },
  { id: "dire-rat", monsterId: "dire-rat", labelPt: "Rato atroz", sourcePt: "SRD 3.5", minDruidLevel: 1, levelAdjustment: 0, companionMiniId: "dire-rat" },

  // Nível 4+ (ajuste -3)
  {
    id: "fleshraker",
    monsterId: "fleshraker",
    labelPt: "Fleshraker (Dinossauro)",
    sourcePt: "Monster Manual III pp. 40–41",
    minDruidLevel: 4,
    levelAdjustment: -3,
    companionMiniId: "fleshraker-dino",
    manualNotesPt: [
      "Investida com Bote/Salto (Leaping Pounce), Derrubar + Agarrar/Imobilizar em investida e Rasgar (Rake) exigem adjudicação manual do Mestre quando aplicados fora do ataque padrão.",
      "Veneno (Fort CD 10 + 1/2 DV + CON, 1d6 DES) aplica-se às garras e à cauda; a mordida base não é venenosa.",
    ],
  },
  { id: "ape", monsterId: "ape", labelPt: "Símios / Macaco grande", sourcePt: "SRD 3.5", minDruidLevel: 4, levelAdjustment: -3, companionMiniId: "ape" },
  { id: "bear-black", monsterId: "bear-black", labelPt: "Urso negro", sourcePt: "SRD 3.5", minDruidLevel: 4, levelAdjustment: -3, companionMiniId: "bear-black" },
  { id: "boar", monsterId: "boar", labelPt: "Javali", sourcePt: "SRD 3.5", minDruidLevel: 4, levelAdjustment: -3, companionMiniId: "boar" },
  { id: "cheetah", monsterId: "cheetah", labelPt: "Guepardo", sourcePt: "SRD 3.5", minDruidLevel: 4, levelAdjustment: -3, companionMiniId: "cheetah" },
  { id: "crocodile", monsterId: "crocodile", labelPt: "Crocodilo", sourcePt: "SRD 3.5", minDruidLevel: 4, levelAdjustment: -3, companionMiniId: "crocodile" },
  { id: "leopard", monsterId: "leopard", labelPt: "Leopardo", sourcePt: "SRD 3.5", minDruidLevel: 4, levelAdjustment: -3, companionMiniId: "leopard" },
  { id: "lizard-monitor", monsterId: "lizard-monitor", labelPt: "Lagarto-monitor", sourcePt: "SRD 3.5", minDruidLevel: 4, levelAdjustment: -3, companionMiniId: "lizard-monitor" },
  { id: "wolverine", monsterId: "wolverine", labelPt: "Carcaju", sourcePt: "SRD 3.5", minDruidLevel: 4, levelAdjustment: -3, companionMiniId: "wolverine" },

  // Nível 7+ (ajuste -6)
  { id: "bear-brown", monsterId: "bear-brown", labelPt: "Urso pardo", sourcePt: "SRD 3.5", minDruidLevel: 7, levelAdjustment: -6, companionMiniId: "bear-brown" },
  { id: "deinonychus", monsterId: "deinonychus", labelPt: "Deinonychus", sourcePt: "SRD 3.5 (errata Médio 4 DV)", minDruidLevel: 7, levelAdjustment: -6, companionMiniId: "deinonychus" },
  { id: "dire-wolf", monsterId: "dire-wolf", labelPt: "Lobo atroz", sourcePt: "SRD 3.5", minDruidLevel: 7, levelAdjustment: -6, companionMiniId: "dire-wolf" },
  { id: "lion", monsterId: "lion", labelPt: "Leão", sourcePt: "SRD 3.5", minDruidLevel: 7, levelAdjustment: -6, companionMiniId: "lion" },
  { id: "tiger", monsterId: "tiger", labelPt: "Tigre", sourcePt: "SRD 3.5", minDruidLevel: 7, levelAdjustment: -6, companionMiniId: "tiger" },

  // Nível 10+ (ajuste -9)
  { id: "bear-polar", monsterId: "bear-polar", labelPt: "Urso polar", sourcePt: "SRD 3.5", minDruidLevel: 10, levelAdjustment: -9, companionMiniId: "bear-polar" },
  { id: "dire-lion", monsterId: "dire-lion", labelPt: "Leão atroz", sourcePt: "SRD 3.5", minDruidLevel: 10, levelAdjustment: -9, companionMiniId: "dire-lion" },
  { id: "megaraptor", monsterId: "megaraptor", labelPt: "Megaraptor", sourcePt: "SRD 3.5 (errata Grande 8 DV)", minDruidLevel: 10, levelAdjustment: -9, companionMiniId: "megaraptor" },

  // Nível 13+ (ajuste -12)
  { id: "dire-bear", monsterId: "dire-bear", labelPt: "Urso atroz", sourcePt: "SRD 3.5", minDruidLevel: 13, levelAdjustment: -12, companionMiniId: "dire-bear" },
  { id: "elephant", monsterId: "elephant", labelPt: "Elefante", sourcePt: "SRD 3.5", minDruidLevel: 13, levelAdjustment: -12, companionMiniId: "elephant" },

  // Nível 16+ (ajuste -15)
  { id: "dire-tiger", monsterId: "dire-tiger", labelPt: "Tigre atroz", sourcePt: "SRD 3.5", minDruidLevel: 16, levelAdjustment: -15, companionMiniId: "dire-tiger" },
  { id: "triceratops", monsterId: "triceratops", labelPt: "Triceratops", sourcePt: "SRD 3.5", minDruidLevel: 16, levelAdjustment: -15, companionMiniId: "triceratops" },
  { id: "tyrannosaurus", monsterId: "tyrannosaurus", labelPt: "Tiranossauro", sourcePt: "SRD 3.5", minDruidLevel: 16, levelAdjustment: -15, companionMiniId: "tyrannosaurus" },
];

export interface CompanionProgressionTier {
  minEffectiveLevel: number;
  maxEffectiveLevel: number;
  bonusHd: number;
  naturalArmorBonus: number;
  strDexBonus: number;
  bonusTricks: number;
  specialAbilities: CompanionSpecialAbilityId[];
}

const PROGRESSION_TIERS: readonly CompanionProgressionTier[] = [
  { minEffectiveLevel: 1, maxEffectiveLevel: 2, bonusHd: 0, naturalArmorBonus: 0, strDexBonus: 0, bonusTricks: 1, specialAbilities: ["link", "share-spells"] },
  { minEffectiveLevel: 3, maxEffectiveLevel: 5, bonusHd: 2, naturalArmorBonus: 2, strDexBonus: 1, bonusTricks: 2, specialAbilities: ["link", "share-spells", "evasion"] },
  { minEffectiveLevel: 6, maxEffectiveLevel: 8, bonusHd: 4, naturalArmorBonus: 4, strDexBonus: 2, bonusTricks: 3, specialAbilities: ["link", "share-spells", "evasion", "devotion"] },
  { minEffectiveLevel: 9, maxEffectiveLevel: 11, bonusHd: 6, naturalArmorBonus: 6, strDexBonus: 3, bonusTricks: 4, specialAbilities: ["link", "share-spells", "evasion", "devotion", "multiattack"] },
  { minEffectiveLevel: 12, maxEffectiveLevel: 14, bonusHd: 8, naturalArmorBonus: 8, strDexBonus: 4, bonusTricks: 5, specialAbilities: ["link", "share-spells", "evasion", "devotion", "multiattack"] },
  { minEffectiveLevel: 15, maxEffectiveLevel: 17, bonusHd: 10, naturalArmorBonus: 10, strDexBonus: 5, bonusTricks: 6, specialAbilities: ["link", "share-spells", "evasion", "devotion", "multiattack", "improved-evasion"] },
  { minEffectiveLevel: 18, maxEffectiveLevel: 99, bonusHd: 12, naturalArmorBonus: 12, strDexBonus: 6, bonusTricks: 7, specialAbilities: ["link", "share-spells", "evasion", "devotion", "multiattack", "improved-evasion"] },
];

export interface CompanionLegacyAudit {
  authorizedByUserId: string;
  authorizedAt: string;
  sourceRef?: string;
  /** PV histórico auditado pelo Mestre (ex.: rolagem de mesa) — nunca importado sem autorização GM. */
  historicalMaxHp?: number;
  /** Anotações pendentes (ex.: talentos, perícias, armadura/barding, dano sônico ou Natural Bond aguardando confirmação). */
  pendingReviewNotesPt: string[];
}

export interface CompanionVitals {
  currentHp: number;
  maxHp: number;
  nonlethalDamage: number;
  conditions: Condition[];
  abilityDamage?: Partial<AbilityScores>;
  /** Preenchido quando o companheiro morre — impede ressuscitação/reposição grátis. */
  deathRecordedAt?: string;
  /** Horas restantes do ritual de 24h para vincular um novo companheiro após morte ou liberação. */
  bondingHoursRemaining?: number;
  updatedAt: string;
}

export interface AnimalCompanionRecord {
  id: string;
  ownerContext: CompanionOwnerContext;
  ownerEntityId: string;
  ownerUserId: string;
  campaignId?: string;
  kind: CompanionKind;
  name: string;
  speciesId: string;
  miniId: string;
  status: CompanionLifecycleStatus;
  /** Truques treinados via Adestrar Animais (limite base INT × 3). */
  knownTricks: AnimalCompanionTrickId[];
  /** Truques bônus concedidos pela tabela de Companheiro Animal do Druida. */
  bonusTricks: AnimalCompanionTrickId[];
  /** Talentos escolhidos exclusivamente pela contagem de DV animais (nunca níveis do dono). */
  feats: string[];
  /** Graduações de perícias calculadas pelos DV animais. */
  skillRanks: Record<string, number>;
  /** Armadura de montaria/animal (barding) legada somente leitura, quando presente em registros antigos. */
  bardingArmorId?: string | null;
  /** Inventário por instância, slot de barda e ledger isolado do companheiro (extensão JSONB sem DDL). */
  equipment?: CompanionEquipmentState;
  /** Itens permitidos (coleira, amuleto etc.); armas humanas/escudos são bloqueados. */
  allowedGearNotes?: string[];
  notes?: string;
  /** Auditoria opcional autorizada pelo Mestre; nunca sobrescreve progressão oficial sem flag explícita. */
  legacyAudit?: CompanionLegacyAudit;
  vitals: CompanionVitals;
  revision: number;
  createdAt: string;
  updatedAt: string;
}

export interface CompanionEffectiveLevelSummary {
  baseDruidCompanionLevel: number;
  druidLevel: number;
  rangerCompanionContribution: number;
  speciesAdjustment: number;
  naturalBondBonus: number;
  effectiveDruidLevel: number;
  eligible: boolean;
  reasonPt?: string;
}

export interface ComputedAnimalCompanionSheet {
  species: AnimalCompanionSpeciesSpec;
  baseMonster: MonsterDef;
  levelSummary: CompanionEffectiveLevelSummary;
  tier: CompanionProgressionTier;
  baseHd: number;
  bonusHd: number;
  totalHd: number;
  size: Size;
  speed: number;
  effectiveFlySpeed: number;
  reachFeet: number;
  abilities: AbilityScores;
  naturalArmor: number;
  bardingArmorBonus: number;
  bardingMaxDex: number | null;
  bardingArmorCheckPenalty: number;
  bardingEffectiveCategory: CompanionArmorCategory | null;
  bardingAttackPenalty: number;
  bardingInitiativePenalty: number;
  evasionActive: boolean;
  equipmentEffects: CompanionEquipmentEffects;
  ac: number;
  touchAc: number;
  flatFootedAc: number;
  bab: number;
  saves: { fort: number; ref: number; will: number };
  devotionEnchantmentSaveBonus: number;
  canonicalMaxHp: number;
  maxHp: number;
  hpDivergence: number;
  maxFeats: number;
  skillPointsBudget: number;
  maxBaseTricks: number;
  maxBonusTricks: number;
  maxTotalTricks: number;
  specialAbilities: CompanionSpecialAbilityId[];
  attacks: AttackProfile[];
  naturalSlots: NaturalSlot[];
  abilitiesSpec: AbilitySpec[];
  warningsPt: string[];
}

export const SANDBOX_COMPANION_PREFIX = "sbx_comp_" as const;

export function companionCombatantId(companionId: string): string {
  return companionId.startsWith("companion:") || companionId.startsWith(SANDBOX_COMPANION_PREFIX)
    ? companionId
    : `companion:${companionId}`;
}

export function getAnimalCompanionSpecies(speciesId: string): AnimalCompanionSpeciesSpec | undefined {
  return ANIMAL_COMPANION_SPECIES.find((s) => s.id === speciesId);
}

/**
 * Calcula o nível efetivo de Druida para progressão de Companheiro Animal (SRD 3.5).
 * - Usa níveis de Druida (1:1) e Ranger 4+ (floor(ranger/2)).
 * - Metamorfo de Guerra (Warshaper) e outras PrCs sem progressão de companheiro NÃO aumentam o nível.
 * - O talento opcional `natural-bond` (Complete Adventurer) só aplica +3 (limitado ao nível total do personagem)
 *   quando explicitamente presente em `ownerBuild.feats`.
 */
export function computeEffectiveDruidCompanionLevel(
  ownerBuild: Pick<CharacterBuild, "classId" | "level" | "classes" | "feats">,
  speciesId: string,
): CompanionEffectiveLevelSummary {
  const species = getAnimalCompanionSpecies(speciesId);
  const druidLevel = classLevelOf(ownerBuild, "druid");
  const rangerLevel = classLevelOf(ownerBuild, "ranger");
  const rangerCompanionContribution = rangerLevel >= 4 ? Math.floor(rangerLevel / 2) : 0;
  const baseDruidCompanionLevel = druidLevel + rangerCompanionContribution;

  if (!species) {
    return {
      baseDruidCompanionLevel,
      druidLevel,
      rangerCompanionContribution,
      speciesAdjustment: 0,
      naturalBondBonus: 0,
      effectiveDruidLevel: 0,
      eligible: false,
      reasonPt: `Espécie de companheiro desconhecida: "${speciesId}".`,
    };
  }

  if (baseDruidCompanionLevel < 1) {
    return {
      baseDruidCompanionLevel,
      druidLevel,
      rangerCompanionContribution,
      speciesAdjustment: species.levelAdjustment,
      naturalBondBonus: 0,
      effectiveDruidLevel: 0,
      eligible: false,
      reasonPt: "Companheiro animal exige nível de classe Druida 1+ (ou Ranger 4+).",
    };
  }

  if (baseDruidCompanionLevel < species.minDruidLevel) {
    return {
      baseDruidCompanionLevel,
      druidLevel,
      rangerCompanionContribution,
      speciesAdjustment: species.levelAdjustment,
      naturalBondBonus: 0,
      effectiveDruidLevel: Math.max(0, baseDruidCompanionLevel + species.levelAdjustment),
      eligible: false,
      reasonPt: `${species.labelPt} exige nível efetivo de Druida ${species.minDruidLevel}+ (atual: ${baseDruidCompanionLevel}).`,
    };
  }

  const adjustedWithoutFeat = baseDruidCompanionLevel + species.levelAdjustment;
  const hasNaturalBond = ownerBuild.feats.includes("natural-bond");
  const totalHdCap = totalCharacterLevel(ownerBuild);
  const naturalBondBonus = hasNaturalBond
    ? Math.max(0, Math.min(3, totalHdCap - adjustedWithoutFeat))
    : 0;
  const effectiveDruidLevel = adjustedWithoutFeat + naturalBondBonus;

  if (effectiveDruidLevel < 1) {
    return {
      baseDruidCompanionLevel,
      druidLevel,
      rangerCompanionContribution,
      speciesAdjustment: species.levelAdjustment,
      naturalBondBonus,
      effectiveDruidLevel,
      eligible: false,
      reasonPt: `Nível efetivo resultante (${effectiveDruidLevel}) é insuficiente para ${species.labelPt}.`,
    };
  }

  return {
    baseDruidCompanionLevel,
    druidLevel,
    rangerCompanionContribution,
    speciesAdjustment: species.levelAdjustment,
    naturalBondBonus,
    effectiveDruidLevel,
    eligible: true,
  };
}

export function listEligibleAnimalCompanionSpecies(
  ownerBuild: Pick<CharacterBuild, "classId" | "level" | "classes" | "feats">,
): Array<AnimalCompanionSpeciesSpec & { effectiveDruidLevel: number }> {
  const out: Array<AnimalCompanionSpeciesSpec & { effectiveDruidLevel: number }> = [];
  for (const spec of ANIMAL_COMPANION_SPECIES) {
    const summary = computeEffectiveDruidCompanionLevel(ownerBuild, spec.id);
    if (summary.eligible) {
      out.push({ ...spec, effectiveDruidLevel: summary.effectiveDruidLevel });
    }
  }
  return out;
}

export function progressionTierForEffectiveDruidLevel(
  effectiveDruidLevel: number,
): CompanionProgressionTier {
  return (
    PROGRESSION_TIERS.find(
      (tier) =>
        effectiveDruidLevel >= tier.minEffectiveLevel &&
        effectiveDruidLevel <= tier.maxEffectiveLevel,
    ) ?? PROGRESSION_TIERS[0]!
  );
}

/**
 * Escala as habilidades especiais da espécie (ex.: veneno do Fleshraker) pelos DV animais totais e CON real.
 * Fórmula oficial SRD 3.5: CD = 10 + floor(totalHd / 2) + mod CON.
 */
function scaleCompanionAbilitiesSpec(
  baseMonster: MonsterDef,
  totalHd: number,
  conScore: number,
): AbilitySpec[] {
  if (!baseMonster.abilitiesSpec || baseMonster.abilitiesSpec.length === 0) return [];
  const conMod = abilityModifier(conScore);
  const scaledDc = 10 + Math.floor(totalHd / 2) + conMod;
  return baseMonster.abilitiesSpec.map((spec) => {
    const clone = structuredClone(spec);
    if (clone.effect.kind === "poison") {
      clone.effect.saveDc = scaledDc;
    }
    return clone;
  });
}

/**
 * Calcula a ficha completa, independente e autoritativa do Companheiro Animal a partir da ficha do dono
 * e do registro persistido do companheiro.
 * Reutiliza `deriveTransformedAttacks` do motor compartilhado de transformações sem duplicar lógica.
 */
export function computeAnimalCompanionSheet(
  ownerBuild: Pick<CharacterBuild, "classId" | "level" | "classes" | "feats">,
  record: Pick<
    AnimalCompanionRecord,
    "speciesId" | "knownTricks" | "bonusTricks" | "feats" | "skillRanks" | "bardingArmorId" | "equipment" | "legacyAudit"
  > & Partial<Pick<AnimalCompanionRecord, "id" | "ownerContext" | "ownerEntityId" | "status">>,
): ComputedAnimalCompanionSheet {
  const levelSummary = computeEffectiveDruidCompanionLevel(ownerBuild, record.speciesId);
  const species = getAnimalCompanionSpecies(record.speciesId);
  if (!species) {
    throw new Error(`Espécie de companheiro desconhecida: ${record.speciesId}`);
  }
  if (!levelSummary.eligible) {
    throw new Error(levelSummary.reasonPt ?? "Companheiro animal inelegível para este personagem.");
  }

  const baseMonster = MONSTERS.find((m) => m.id === species.monsterId);
  if (!baseMonster) {
    throw new Error(`Monstro-base ausente no catálogo para companheiro: ${species.monsterId}`);
  }

  const tier = progressionTierForEffectiveDruidLevel(levelSummary.effectiveDruidLevel);
  const baseHd = Math.max(1, Math.floor(parseMonsterHitDiceCount(baseMonster.hitDice, baseMonster.hp)));
  const bonusHd = tier.bonusHd;
  const totalHd = baseHd + bonusHd;

  // Atributos do companheiro: base da espécie + bônus de FOR/DES da tabela (sem bônus de Warshaper do dono!)
  const abilities: AbilityScores = {
    str: baseMonster.abilities.str + tier.strDexBonus,
    dex: baseMonster.abilities.dex + tier.strDexBonus,
    con: baseMonster.abilities.con,
    int: baseMonster.abilities.int,
    wis: baseMonster.abilities.wis,
    cha: baseMonster.abilities.cha,
  };

  const naturalArmor = baseMonster.naturalArmor + tier.naturalArmorBonus;
  const warningsPt: string[] = [];

  const dexMod = abilityModifier(abilities.dex);
  const conMod = abilityModifier(abilities.con);
  const wisMod = abilityModifier(abilities.wis);

  // Tipo Animal SRD 3.5: BBA 3/4, Fort/Ref bons (2 + floor(DV/2)), Von ruim (floor(DV/3))
  const bab = Math.floor(totalHd * 0.75);
  const saves = {
    fort: 2 + Math.floor(totalHd / 2) + conMod,
    ref: 2 + Math.floor(totalHd / 2) + dexMod,
    will: Math.floor(totalHd / 3) + wisMod,
  };
  const devotionEnchantmentSaveBonus = tier.specialAbilities.includes("devotion") ? 4 : 0;

  // PV canônico: PV base da criatura + DV bônus × (4,5 + mod CON), arredondado para baixo (SRD d8)
  const canonicalMaxHp = Math.max(
    1,
    Math.floor(baseMonster.hp + bonusHd * (4.5 + conMod)),
  );
  const hasGmHpOverride =
    record.legacyAudit?.historicalMaxHp !== undefined &&
    Boolean(record.legacyAudit.authorizedByUserId);
  const maxHp = hasGmHpOverride
    ? Math.max(1, Math.floor(record.legacyAudit!.historicalMaxHp!))
    : canonicalMaxHp;
  const hpDivergence = maxHp - canonicalMaxHp;

  // Talentos e perícias estritamente pelos DV animais (nunca níveis de classe do personagem!)
  const maxFeats = 1 + Math.floor(totalHd / 3);
  const skillPointsPerHd = Math.max(1, 2 + abilityModifier(abilities.int));
  const skillPointsBudget = skillPointsPerHd * (totalHd + 3);
  const maxBaseTricks = Math.max(1, abilities.int * 3);
  const maxBonusTricks = tier.bonusTricks;
  const maxTotalTricks = maxBaseTricks + maxBonusTricks;

  if (record.feats.length > maxFeats) {
    warningsPt.push(`Companheiro possui ${record.feats.length} talentos listados para ${maxFeats} permitidos pelos ${totalHd} DV animais.`);
  }
  const spentRanks = Object.values(record.skillRanks).reduce((acc, r) => acc + Math.max(0, r), 0);
  if (spentRanks > skillPointsBudget) {
    warningsPt.push(`Companheiro possui ${spentRanks} graduações para orçamento animal de ${skillPointsBudget} (${totalHd} DV).`);
  }
  if (record.knownTricks.length > maxBaseTricks) {
    warningsPt.push(`Truques treinados (${record.knownTricks.length}) excedem o teto de INT (${maxBaseTricks}).`);
  }
  if (record.bonusTricks.length > maxBonusTricks) {
    warningsPt.push(`Truques bônus (${record.bonusTricks.length}) excedem o teto do nível efetivo (${maxBonusTricks}).`);
  }

  // Ataques naturais derivados do catálogo (reusando deriveTransformedAttacks)
  const derived = deriveTransformedAttacks(baseMonster);
  const hasMultiattack = tier.specialAbilities.includes("multiattack");
  const attacks = derived.attacks.map((atk) => ({
    ...atk,
    // Multiattack (nível efetivo 9+): reduz penalidade de ataques secundários de -5 para -2
    attackBonus:
      atk.naturalRole === "secondary" && hasMultiattack
        ? Math.max(atk.attackBonus, -2)
        : atk.attackBonus,
  }));

  // Fonte única canônica de barda/carga/proficiência/CA/deslocamento/Evasão (Fatia A/D)
  const resolvedBarding = resolveEffectiveCompanionBarding({
    id: record.id ?? "companion-sheet",
    ownerContext: record.ownerContext ?? "character",
    speciesId: record.speciesId,
    bardingArmorId: record.bardingArmorId,
    equipment: record.equipment,
  });
  const equipmentEffects = computeCompanionEquipmentEffects(
    {
      speciesId: species.id,
      size: baseMonster.size,
      totalHd,
      abilities,
      naturalArmor,
      bab,
      speed: baseMonster.speed,
      ...(baseMonster.flySpeed !== undefined ? { flySpeed: baseMonster.flySpeed } : {}),
      feats: record.feats,
      specialAbilities: tier.specialAbilities,
      attacks,
    },
    resolvedBarding.barding,
    resolvedBarding.source,
  );
  const bardingArmorBonus = equipmentEffects.ac.armorBonus;
  const bardingMaxDex = equipmentEffects.effectiveMaxDex;
  const bardingArmorCheckPenalty = equipmentEffects.effectiveArmorCheckPenalty;
  const bardingEffectiveCategory = equipmentEffects.barding?.effectiveCategory ?? null;
  const bardingAttackPenalty = equipmentEffects.attackRollPenalty;
  const bardingInitiativePenalty = equipmentEffects.initiativePenalty;
  const ac = equipmentEffects.ac.totalAc;
  const touchAc = equipmentEffects.ac.touchAc;
  const flatFootedAc = equipmentEffects.ac.flatFootedAc;

  if (resolvedBarding.warningsPt.length > 0) {
    warningsPt.push(...resolvedBarding.warningsPt);
  }
  if (equipmentEffects.warningsPt.length > 0) {
    warningsPt.push(...equipmentEffects.warningsPt);
  }

  const abilitiesSpec = scaleCompanionAbilitiesSpec(baseMonster, totalHd, abilities.con);

  if (species.manualNotesPt?.length) {
    warningsPt.push(...species.manualNotesPt);
  }
  if (record.legacyAudit?.pendingReviewNotesPt?.length) {
    warningsPt.push(...record.legacyAudit.pendingReviewNotesPt);
  }

  return {
    species,
    baseMonster,
    levelSummary,
    tier,
    baseHd,
    bonusHd,
    totalHd,
    size: baseMonster.size,
    speed: equipmentEffects.effectiveSpeed,
    effectiveFlySpeed: equipmentEffects.effectiveFlySpeed,
    reachFeet: baseMonster.reachFeet,
    abilities,
    naturalArmor,
    bardingArmorBonus,
    bardingMaxDex,
    bardingArmorCheckPenalty,
    bardingEffectiveCategory,
    bardingAttackPenalty,
    bardingInitiativePenalty,
    evasionActive: equipmentEffects.evasionActive,
    equipmentEffects,
    ac,
    touchAc,
    flatFootedAc,
    bab,
    saves,
    devotionEnchantmentSaveBonus,
    canonicalMaxHp,
    maxHp,
    hpDivergence,
    maxFeats,
    skillPointsBudget,
    maxBaseTricks,
    maxBonusTricks,
    maxTotalTricks,
    specialAbilities: [...tier.specialAbilities],
    attacks,
    naturalSlots: derived.naturalSlots,
    abilitiesSpec,
    warningsPt,
  };
}

/**
 * Converte um Companheiro Animal em um `Combatant` 100% independente no combate:
 * - ID próprio, miniId próprio (ex.: `fleshraker-dino`), iniciativa, PV, dano, condições, veneno e turno próprios.
 * - NUNCA herda `warshaperLevel`, `druidLevel` nem `wildShapeUsesMax` do dono.
 */
export function combatantFromAnimalCompanion(
  sheet: ComputedAnimalCompanionSheet,
  record: AnimalCompanionRecord,
  ownerCombatant: Pick<Combatant, "id" | "team" | "ownerId">,
  position: Position,
): Combatant {
  const combatant = makeCombatant({
    id: companionCombatantId(record.id),
    name: record.name,
    team: ownerCombatant.team,
    ownerId: ownerCombatant.ownerId ?? record.ownerUserId,
    kind: "monster",
    miniId: record.miniId || sheet.species.companionMiniId,
    position,
    size: sheet.size,
    reachFeet: sheet.reachFeet,
    speed: sheet.speed,
    flySpeed: sheet.effectiveFlySpeed > 0 ? sheet.effectiveFlySpeed : undefined,
    flyManeuverability:
      sheet.effectiveFlySpeed > 0 ? sheet.baseMonster.flyManeuverability : undefined,
    level: sheet.totalHd,
    hitDiceCount: sheet.totalHd,
    bab: sheet.bab,
    hp: sheet.maxHp,
    armorBonus: sheet.bardingArmorBonus,
    maxDex: sheet.bardingMaxDex,
    armorCheckPenalty: sheet.bardingArmorCheckPenalty,
    armorCategory: sheet.bardingEffectiveCategory ?? "none",
    ...(sheet.bardingAttackPenalty < 0
      ? { nonproficientArmorAttackPenalty: sheet.bardingAttackPenalty }
      : {}),
    naturalArmor: sheet.naturalArmor,
    abilities: { ...sheet.abilities },
    attacks: sheet.attacks.map((a) => ({ ...a })),
    naturalSlots: sheet.naturalSlots.map((s) => ({ ...s })),
    abilitiesSpec: sheet.abilitiesSpec.map((s) => structuredClone(s)),
    feats: [...record.feats],
    creatureType: "Animal",
    evasion: sheet.specialAbilities.includes("evasion"),
    improvedEvasion: sheet.specialAbilities.includes("improved-evasion"),
    companionMeta: {
      companionId: record.id,
      ownerCombatantId: ownerCombatant.id,
      kind: record.kind,
      speciesId: record.speciesId,
    },
  });

  combatant.saves = { ...sheet.saves };
  if (sheet.bardingInitiativePenalty < 0) {
    combatant.initiativeBonus += sheet.bardingInitiativePenalty;
  }
  combatant.knownTricks = Array.from(new Set([...record.knownTricks, ...record.bonusTricks]));
  combatant.hasCompanionLink = sheet.specialAbilities.includes("link");
  combatant.hasShareSpells = sheet.specialAbilities.includes("share-spells");
  combatant.activeCompanionCommand = { trickId: "heel", issuedRound: 0 };

  applyCompanionVitalsToCombatant(combatant, record.vitals);
  return combatant;
}

export function extractCompanionVitals(
  combatant: Combatant,
  nowIso: string,
  previous?: CompanionVitals,
): CompanionVitals {
  const isDead = combatant.hp <= -10 || hasCondition(combatant, "dead");
  return {
    currentHp: combatant.hp,
    maxHp: combatant.maxHp,
    nonlethalDamage: Math.max(0, combatant.nonlethalDamage ?? 0),
    conditions: [...combatant.conditions],
    ...(combatant.abilityDamage ? { abilityDamage: { ...combatant.abilityDamage } } : {}),
    ...(isDead
      ? { deathRecordedAt: previous?.deathRecordedAt ?? nowIso }
      : {}),
    ...(previous?.bondingHoursRemaining !== undefined
      ? { bondingHoursRemaining: previous.bondingHoursRemaining }
      : {}),
    updatedAt: nowIso,
  };
}

export interface CompanionVitalsReconciliation {
  previousMaxHp: number;
  nextMaxHp: number;
  progressionDelta: number;
  preservedDamage: number;
  previousCurrentHp: number;
  nextCurrentHp: number;
  changed: boolean;
  vitals: CompanionVitals;
}

/**
 * Reconcilia `CompanionVitals` contra um novo teto autoritativo `nextMaxHp` (ex.: subida de nível
 * do Druida ou confirmação de `natural-bond`, 39 → 52 PV):
 * - Companheiro morto (`<= -10`, `dead` ou `deathRecordedAt`) JAMAIS é curado ou ressuscitado.
 * - Se `vitals.maxHp === nextMaxHp` (ex.: `39/52` já gravado com `maxHp: 52`), o delta é `0` e o
 *   dano real (`13`) é 100% preservado (ZERO cura grátis).
 * - Se `vitals.maxHp !== nextMaxHp` (ex.: `39/39` ou `30/39` antes da progressão para `52`),
 *   aplica o delta de progressão (`+13`) preservando exatamente o dano real sofrido (`0` → `52/52`;
 *   `9` → `43/52`), e na redução (`52 → 39`) preserva o dano real (`43/52` → `30/39`) sem cura grátis.
 */
export function reconcileCompanionVitalsForMaxHp(
  vitals: CompanionVitals,
  nextMaxHp: number,
  nowIso?: string,
): CompanionVitalsReconciliation {
  const previousMaxHp = Math.max(1, Math.floor(vitals.maxHp));
  const targetMaxHp = Math.max(1, Math.floor(nextMaxHp));
  const previousCurrentHp = Math.floor(vitals.currentHp);
  const preservedDamage = Math.max(0, previousMaxHp - previousCurrentHp);

  if (isCompanionOfficiallyDead(vitals)) {
    const changed = targetMaxHp !== previousMaxHp;
    const nextVitals: CompanionVitals = {
      ...structuredClone(vitals),
      maxHp: targetMaxHp,
      ...(changed && nowIso ? { updatedAt: nowIso } : {}),
    };
    return {
      previousMaxHp,
      nextMaxHp: targetMaxHp,
      progressionDelta: 0,
      preservedDamage,
      previousCurrentHp,
      nextCurrentHp: previousCurrentHp,
      changed,
      vitals: nextVitals,
    };
  }

  if (targetMaxHp === previousMaxHp) {
    const clamped = Math.min(targetMaxHp, previousCurrentHp);
    const changed = clamped !== previousCurrentHp;
    const nextVitals: CompanionVitals = {
      ...structuredClone(vitals),
      currentHp: clamped,
      maxHp: targetMaxHp,
      ...(changed && nowIso ? { updatedAt: nowIso } : {}),
    };
    return {
      previousMaxHp,
      nextMaxHp: targetMaxHp,
      progressionDelta: 0,
      preservedDamage,
      previousCurrentHp,
      nextCurrentHp: clamped,
      changed,
      vitals: nextVitals,
    };
  }

  const progressionDelta = targetMaxHp - previousMaxHp;
  const nextCurrentHp = Math.min(targetMaxHp, previousCurrentHp + progressionDelta);
  let nextConditions = [...vitals.conditions];
  const nonlethal = Math.max(0, Math.floor(vitals.nonlethalDamage ?? 0));
  if (nextCurrentHp > 0 && previousCurrentHp <= 0) {
    nextConditions = nextConditions.filter(
      (c) =>
        c !== "dying" &&
        c !== "disabled" &&
        c !== "stable" &&
        !(c === "unconscious" && nonlethal <= nextCurrentHp && !nextConditions.includes("sleeping")),
    );
  }

  const nextVitals: CompanionVitals = {
    ...structuredClone(vitals),
    currentHp: nextCurrentHp,
    maxHp: targetMaxHp,
    conditions: nextConditions,
    ...(nowIso ? { updatedAt: nowIso } : {}),
  };

  return {
    previousMaxHp,
    nextMaxHp: targetMaxHp,
    progressionDelta,
    preservedDamage,
    previousCurrentHp,
    nextCurrentHp,
    changed: true,
    vitals: nextVitals,
  };
}

export function applyCompanionVitalsToCombatant(
  combatant: Combatant,
  vitals: CompanionVitals | null | undefined,
): void {
  if (!vitals) return;
  const reconciled = reconcileCompanionVitalsForMaxHp(vitals, combatant.maxHp);
  combatant.hp = reconciled.nextCurrentHp;
  combatant.nonlethalDamage = Math.max(0, reconciled.vitals.nonlethalDamage ?? 0);
  if (reconciled.vitals.abilityDamage) {
    combatant.abilityDamage = { ...reconciled.vitals.abilityDamage };
  }
  for (const cond of reconciled.vitals.conditions) {
    if (!combatant.conditions.includes(cond)) {
      combatant.conditions.push(cond);
    }
  }
  syncVitalConditions(combatant);
}

/**
 * Ciclo de vida do companheiro animal (SRD 3.5):
 * - Nenhuma reposição ou ressuscitação grátis após morte.
 * - Novo vínculo após morte ou dispensa exige ritual ininterrupto de 24 horas de tempo de jogo.
 */
export function recordAnimalCompanionDeath(
  record: AnimalCompanionRecord,
  nowIso: string,
): AnimalCompanionRecord {
  return {
    ...structuredClone(record),
    status: "dead",
    vitals: {
      ...structuredClone(record.vitals),
      currentHp: Math.min(-10, record.vitals.currentHp),
      conditions: Array.from(new Set([...record.vitals.conditions, "dead"])),
      deathRecordedAt: record.vitals.deathRecordedAt ?? nowIso,
      bondingHoursRemaining: 24,
      updatedAt: nowIso,
    },
    revision: record.revision + 1,
    updatedAt: nowIso,
  };
}

export function dismissAnimalCompanion(
  record: AnimalCompanionRecord,
  nowIso: string,
): AnimalCompanionRecord {
  return {
    ...structuredClone(record),
    status: "dismissed",
    vitals: {
      ...structuredClone(record.vitals),
      bondingHoursRemaining: 24,
      updatedAt: nowIso,
    },
    revision: record.revision + 1,
    updatedAt: nowIso,
  };
}

export function canStartNewCompanionBond(
  existingRecords: readonly AnimalCompanionRecord[],
  elapsedGameHoursSinceLossOrDismissal: number,
): { allowed: boolean; reasonPt?: string } {
  const active = existingRecords.find((r) => r.status === "active");
  if (active) {
    return {
      allowed: false,
      reasonPt: `O personagem já possui o companheiro ativo "${active.name}". Libere-o antes de vincular outro.`,
    };
  }
  const bonding = existingRecords.find((r) => r.status === "bonding");
  if (bonding) {
    return {
      allowed: false,
      reasonPt: "Já existe um ritual de vínculo de companheiro animal em andamento.",
    };
  }
  const latestLost = [...existingRecords]
    .filter((r) => r.status === "dead" || r.status === "dismissed")
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
  if (latestLost && elapsedGameHoursSinceLossOrDismissal < 24) {
    const remaining = Math.ceil(24 - elapsedGameHoursSinceLossOrDismissal);
    return {
      allowed: false,
      reasonPt: `A substituição de um companheiro animal exige ritual de 24 horas de tempo de jogo (restam ~${remaining}h).`,
    };
  }
  return { allowed: true };
}

/**
 * Elo (Link Ex) + Adestrar Animais (Handle Animal, SRD 3.5):
 * - Truque conhecido: ação livre com Elo (ação de movimento sem Elo), CD 10 (CD 12 se ferido).
 * - Forçar truque desconhecido ("push"): ação de movimento com Elo (rodada completa sem Elo), CD 25 (CD 27 se ferido).
 * - Elo concede +4 de bônus de circunstância nos testes de Adestrar Animais com o companheiro.
 */
export interface CompanionCommandEvaluation {
  knownTrick: boolean;
  actionCost: "free" | "move" | "full-round";
  dc: number;
  linkBonus: number;
  totalBonus: number;
  roll: number;
  total: number;
  succeeded: boolean;
  summaryPt: string;
}

export function evaluateCompanionCommand(input: {
  owner: Pick<Combatant, "name" | "abilities" | "handleAnimal">;
  companion: Pick<Combatant, "name" | "hp" | "maxHp" | "knownTricks" | "hasCompanionLink">;
  trickId: AnimalCompanionTrickId;
  d20: number;
}): CompanionCommandEvaluation {
  const knownTrick = Boolean(input.companion.knownTricks?.includes(input.trickId));
  const hasLink = Boolean(input.companion.hasCompanionLink);
  const wounded = input.companion.hp < input.companion.maxHp;
  const actionCost: "free" | "move" | "full-round" = knownTrick
    ? hasLink
      ? "free"
      : "move"
    : hasLink
      ? "move"
      : "full-round";
  const baseDc = knownTrick ? 10 : 25;
  const dc = baseDc + (wounded ? 2 : 0);
  const linkBonus = hasLink ? 4 : 0;
  const baseHandle = input.owner.handleAnimal ?? abilityModifier(input.owner.abilities.cha);
  const totalBonus = baseHandle + linkBonus;
  const total = input.d20 + totalBonus;
  const succeeded = total >= dc;
  const trickLabel =
    ANIMAL_COMPANION_TRICKS.find((t) => t.id === input.trickId)?.labelPt ?? input.trickId;
  const costPt =
    actionCost === "free"
      ? "ação livre"
      : actionCost === "move"
        ? "ação de movimento"
        : "ação de rodada completa";

  return {
    knownTrick,
    actionCost,
    dc,
    linkBonus,
    totalBonus,
    roll: input.d20,
    total,
    succeeded,
    summaryPt: `${input.owner.name} comanda ${input.companion.name} (${trickLabel}, ${costPt}${hasLink ? ", Elo +4" : ""}): d20(${input.d20})+${totalBonus}=${total} vs CD ${dc} → ${succeeded ? "obedecido" : "hesitou"}.`,
  };
}

/**
 * Compartilhar Magias (Share Spells Ex, SRD 3.5):
 * - O companheiro precisa estar a até 5 pés (1 quadrado) do dono no momento da conjuração.
 * - Efeitos não instantâneos compartilhados encerram-se se o companheiro se afastar além de 5 pés.
 * - Magias de alcance Pessoal podem ser conjuradas diretamente sobre o companheiro como toque.
 */
export function canShareSpellWithCompanion(
  state: CombatState,
  owner: Combatant,
  companion: Combatant,
): boolean {
  if (!companion.hasShareSpells) return false;
  if (companion.companionMeta?.ownerCombatantId !== owner.id) return false;
  if (hasCondition(companion, "dead") || companion.hp <= -10) return false;
  return combatDistanceFeet(state, owner, companion) <= 5;
}

export function canCastPersonalSpellOnCompanionAsTouch(
  state: CombatState,
  owner: Combatant,
  companion: Combatant,
): boolean {
  if (!companion.hasShareSpells) return false;
  if (companion.companionMeta?.ownerCombatantId !== owner.id) return false;
  if (hasCondition(companion, "dead") || companion.hp <= -10) return false;
  return combatDistanceFeet(state, owner, companion) <= Math.max(5, owner.reachFeet);
}

export function applySharedSpellEffectToCompanion(
  state: CombatState,
  owner: Combatant,
  companion: Combatant,
  ownerEffect: ActiveEffect,
): boolean {
  if (!canShareSpellWithCompanion(state, owner, companion)) return false;
  const shared: ActiveEffect = {
    ...structuredClone(ownerEffect),
    id: `${ownerEffect.id}:shared:${companion.id}`,
    sourceActorId: owner.id,
    sharedFromOwnerId: owner.id,
  };
  companion.activeEffects = [
    ...(companion.activeEffects ?? []).filter((e) => e.id !== shared.id),
    shared,
  ];
  return true;
}

/**
 * Reavalia a distância (<= 5 pés) de todos os efeitos compartilhados via Share Spells.
 * Qualquer efeito não instantâneo compartilhado termina assim que o companheiro sai de 5 pés do dono.
 */
export function syncSharedSpellsDistance(state: CombatState): Array<{ companionId: string; effectLabel: string }> {
  const expired: Array<{ companionId: string; effectLabel: string }> = [];
  for (const unit of state.combatants) {
    if (!unit.activeEffects || unit.activeEffects.length === 0) continue;
    const kept: ActiveEffect[] = [];
    for (const eff of unit.activeEffects) {
      if (!eff.sharedFromOwnerId) {
        kept.push(eff);
        continue;
      }
      const owner = state.combatants.find((c) => c.id === eff.sharedFromOwnerId);
      const stillWithinFiveFeet =
        owner !== undefined &&
        !hasCondition(owner, "dead") &&
        owner.hp > -10 &&
        combatDistanceFeet(state, owner, unit) <= 5;
      if (stillWithinFiveFeet) {
        kept.push(eff);
      } else {
        expired.push({ companionId: unit.id, effectLabel: eff.label ?? eff.effectSpecId });
      }
    }
    if (kept.length !== unit.activeEffects.length) {
      unit.activeEffects = kept;
    }
  }
  return expired;
}

/**
 * IA local conservadora para Companheiro Animal:
 * Obedece estritamente ao comando ativo (`attack`, `flank`, `defend`, `guard`, `heel`, `stay`, `down`).
 * Jamais inventa telepatia, truques não treinados ou recursos mágicos grátis.
 */
export function chooseCompanionAction(
  state: CombatState,
  companion: Combatant,
): CombatAction {
  const cmd = companion.activeCompanionCommand?.trickId ?? "defend";
  const enemies = state.combatants.filter(
    (c) => c.team !== companion.team && !hasCondition(c, "dead") && c.hp > -10,
  );
  const owner = companion.companionMeta
    ? state.combatants.find((c) => c.id === companion.companionMeta!.ownerCombatantId)
    : undefined;

  // Comandos de contenção/posição: não avança em inimigos
  if (cmd === "stay" || cmd === "down" || cmd === "heel") {
    return { type: "end-turn", actorId: companion.id };
  }

  // Ataque / Flanco / Defesa: só ataca alvos dentro do alcance natural atual (conservador)
  const inReach = enemies.filter(
    (enemy) => combatDistanceFeet(state, companion, enemy) <= companion.reachFeet,
  );

  if (cmd === "defend" || cmd === "guard") {
    // Em defesa, prioriza inimigo adjacente ao dono ou ao próprio companheiro
    const threateningOwner = owner
      ? inReach.find((e) => combatDistanceFeet(state, owner, e) <= Math.max(5, e.reachFeet))
      : undefined;
    const target = threateningOwner ?? inReach[0];
    if (target && !companion.usedStandard && companion.attacks[0]) {
      return {
        type: "attack",
        actorId: companion.id,
        targetId: target.id,
        attackId: companion.attacks[0].id,
      };
    }
    return { type: "end-turn", actorId: companion.id };
  }

  // `attack` / `attack-all` / `flank`
  const prioritized =
    (companion.activeCompanionCommand?.targetId
      ? inReach.find((e) => e.id === companion.activeCompanionCommand!.targetId)
      : undefined) ?? inReach[0];
  if (prioritized && !companion.usedStandard && companion.attacks[0]) {
    return {
      type: "attack",
      actorId: companion.id,
      targetId: prioritized.id,
      attackId: companion.attacks[0].id,
    };
  }

  return { type: "end-turn", actorId: companion.id };
}

export interface CompanionAuthDecision {
  allowed: boolean;
  code?: "FORBIDDEN" | "GM_ONLY" | "CAMPAIGN_POLICY_BLOCKED";
  reasonPt?: string;
}

/**
 * Validação de autorização servidor para mutações de companheiro animal:
 * - Dono ou Mestre podem selecionar/comandar companheiro dentro das regras SRD.
 * - Customizações fora do padrão (PV histórico, override manual) exigem explicitamente Mestre.
 * - Qualquer outro jogador é bloqueado (`FORBIDDEN`).
 */
export function authorizeCompanionMutation(input: {
  actorUserId: string;
  actorRole: "gm" | "player";
  ownerUserId: string;
  requiresGmOverride?: boolean;
  allowCompanionsInCampaign?: boolean;
}): CompanionAuthDecision {
  if (input.allowCompanionsInCampaign === false && input.actorRole !== "gm") {
    return {
      allowed: false,
      code: "CAMPAIGN_POLICY_BLOCKED",
      reasonPt: "A política desta campanha exige aprovação do Mestre para vincular companheiros animais.",
    };
  }
  const isGm = input.actorRole === "gm";
  const isOwner = input.actorUserId === input.ownerUserId;
  if (!isGm && !isOwner) {
    return {
      allowed: false,
      code: "FORBIDDEN",
      reasonPt: "Apenas o dono do personagem ou o Mestre pode gerenciar este companheiro animal.",
    };
  }
  if (input.requiresGmOverride && !isGm) {
    return {
      allowed: false,
      code: "GM_ONLY",
      reasonPt: "Ajustes históricos ou customizados de companheiro animal exigem autorização explícita do Mestre.",
    };
  }
  return { allowed: true };
}

/**
 * Deduplicação idempotente por `companionMeta.companionId` e `id`:
 * impede duplicação de companheiro em retry, reload, reentrada, transferência de dono ou encontros sequenciais.
 */
export function dedupeCombatantsByCompanion(combatants: readonly Combatant[]): Combatant[] {
  const seenIds = new Set<string>();
  const seenCompanionIds = new Set<string>();
  const seenOwnerCompanionPair = new Set<string>();
  const result: Combatant[] = [];

  for (const unit of combatants) {
    if (seenIds.has(unit.id)) continue;
    if (unit.companionMeta) {
      const pairKey = `${unit.companionMeta.ownerCombatantId}:${unit.companionMeta.kind}`;
      if (
        seenCompanionIds.has(unit.companionMeta.companionId) ||
        seenOwnerCompanionPair.has(pairKey)
      ) {
        continue;
      }
      seenCompanionIds.add(unit.companionMeta.companionId);
      seenOwnerCompanionPair.add(pairKey);
    }
    seenIds.add(unit.id);
    result.push(unit);
  }
  return result;
}

export function isCompanionOfficiallyDead(
  vitals: CompanionVitals | null | undefined,
): boolean {
  if (!vitals) return false;
  return (
    vitals.currentHp <= -10 ||
    Boolean(vitals.deathRecordedAt) ||
    (Array.isArray(vitals.conditions) && vitals.conditions.includes("dead"))
  );
}

/**
 * Encontra a casa legal adjacente mais próxima do dono para posicionar o companheiro animal.
 * Respeita limites do mapa, paredes, terreno/elevação (`footprintSupported`), footprint do tamanho
 * e casas já ocupadas. Tenta anel adjacente (distância 1) e fallback até distância 2; se não houver
 * nenhuma casa legal livre, retorna `null` para que o chamador sinalize o motivo explicitamente.
 */
export function findLegalAdjacentCompanionCell(
  map: ArenaMap,
  ownerPos: Position,
  occupied: ReadonlySet<string>,
  size: Size = "medium",
): Position | null {
  const grid = { width: map.width, height: map.height };
  const walls = new Set(map.walls);
  const centerX = (map.width - 1) / 2;
  const centerY = (map.height - 1) / 2;

  const isLegalAnchor = (anchor: Position): boolean => {
    const cells = footprintCells(anchor, size);
    for (const cell of cells) {
      if (!inBounds(cell, grid)) return false;
      const k = keyOf(cell);
      if (walls.has(k) || occupied.has(k)) return false;
    }
    return footprintSupported(map, anchor, size);
  };

  for (const radius of [1, 2] as const) {
    const candidates: Position[] = [];
    for (let dy = -radius; dy <= radius; dy += 1) {
      for (let dx = -radius; dx <= radius; dx += 1) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== radius) continue;
        candidates.push({ x: ownerPos.x + dx, y: ownerPos.y + dy });
      }
    }
    candidates.sort((a, b) => {
      const aManhattan = Math.abs(a.x - ownerPos.x) + Math.abs(a.y - ownerPos.y);
      const bManhattan = Math.abs(b.x - ownerPos.x) + Math.abs(b.y - ownerPos.y);
      if (aManhattan !== bManhattan) return aManhattan - bManhattan;
      const aCenter = Math.hypot(a.x - centerX, a.y - centerY);
      const bCenter = Math.hypot(b.x - centerX, b.y - centerY);
      if (Math.abs(aCenter - bCenter) > 1e-6) return aCenter - bCenter;
      return a.y - b.y || a.x - b.x;
    });
    for (const candidate of candidates) {
      if (isLegalAnchor(candidate)) return candidate;
    }
  }
  return null;
}

export interface BuiltPartyCompanionsResult {
  companions: Combatant[];
  warnings: string[];
  /** Pesos conservadores de poder para balanceamento de encontros (sem contar como slot de jogador). */
  companionPowerLevels: number[];
}

/**
 * Converte companheiros ativos do grupo em `Combatant` independentes e posicionados em casas legais
 * adjacentes aos seus donos, deduplicados e sem herdar classes/poderes do dono.
 */
export function buildCompanionCombatantsForParty(input: {
  partyCombatants: readonly Combatant[];
  ownerBuilds: readonly CharacterBuild[];
  companions: readonly AnimalCompanionRecord[];
  map: ArenaMap;
  extraOccupied?: ReadonlySet<string>;
}): BuiltPartyCompanionsResult {
  const warnings: string[] = [];
  const companionPowerLevels: number[] = [];
  if (input.companions.length === 0) {
    return { companions: [], warnings, companionPowerLevels };
  }

  const occupied = new Set<string>(input.map.walls);
  if (input.extraOccupied) {
    for (const key of input.extraOccupied) occupied.add(key);
  }
  for (const unit of input.partyCombatants) {
    for (const cell of footprintCells(unit.position, unit.size)) {
      occupied.add(keyOf(cell));
    }
  }

  const ownerCombatantById = new Map(input.partyCombatants.map((c) => [c.id, c]));
  const ownerBuildById = new Map(input.ownerBuilds.map((b) => [b.id, b]));
  const seenCompanionIds = new Set<string>();
  const seenOwnerKind = new Set<string>();
  const built: Combatant[] = [];

  for (const record of input.companions) {
    if (record.status !== "active" || isCompanionOfficiallyDead(record.vitals)) {
      continue;
    }
    const ownerCombatant = ownerCombatantById.get(record.ownerEntityId);
    const ownerBuild = ownerBuildById.get(record.ownerEntityId);
    if (!ownerCombatant || !ownerBuild) {
      continue;
    }
    const pairKey = `${ownerCombatant.id}:${record.kind}`;
    if (seenCompanionIds.has(record.id) || seenOwnerKind.has(pairKey)) {
      continue;
    }

    let sheet: ComputedAnimalCompanionSheet;
    try {
      sheet = computeAnimalCompanionSheet(ownerBuild, record);
    } catch (err) {
      warnings.push(
        `Companheiro ${record.name} não entrou no combate: ${
          err instanceof Error ? err.message : "ficha inelegível."
        }`,
      );
      continue;
    }

    const pos = findLegalAdjacentCompanionCell(
      input.map,
      ownerCombatant.position,
      occupied,
      sheet.size,
    );
    if (!pos) {
      warnings.push(
        `Não foi possível posicionar ${record.name} ao lado de ${ownerCombatant.name}: nenhuma casa livre adjacente disponível no mapa.`,
      );
      continue;
    }

    const combatant = combatantFromAnimalCompanion(sheet, record, ownerCombatant, pos);
    for (const cell of footprintCells(combatant.position, combatant.size)) {
      occupied.add(keyOf(cell));
    }
    seenCompanionIds.add(record.id);
    seenOwnerKind.add(pairKey);
    built.push(combatant);
    companionPowerLevels.push(Math.max(1, Math.round(sheet.totalHd * 0.5)));
  }

  const deduped = dedupeCombatantsByCompanion([...input.partyCombatants, ...built]).filter((c) =>
    Boolean(c.companionMeta),
  );
  return { companions: deduped, warnings, companionPowerLevels };
}

export const NATURAL_BOND_FEAT_ID = "natural-bond" as const;

const NATURAL_BOND_LEGACY_TEXT_RE = /\b(?:natural[\s_-]*bond|v[ií]nculo[\s_-]*natural)\b/i;

export type NaturalBondAuditStatus =
  | "canonical-present"
  | "legacy-noncanonical-feat-id"
  | "legacy-only-mention"
  | "absent";

export interface NaturalBondLegacyEvidence {
  source:
    | "owner-feats-noncanonical"
    | "legacy-pending-review"
    | "legacy-annotation"
    | "legacy-divergence"
    | "companion-legacy-audit"
    | "profile-notes";
  rawText: string;
}

export interface NaturalBondCompanionSnapshotNumbers {
  effectiveDruidLevel: number;
  totalHd: number;
  canonicalMaxHp: number;
  maxHp: number;
  str: number;
  dex: number;
  naturalArmor: number;
  hasDevotion: boolean;
  devotionEnchantmentSaveBonus: number;
  /** PV máximo projetado com Vigor do Urso (+4 CON melhoria, sem outro bônus de melhoria em CON). */
  bearsEnduranceMaxHp: number;
}

export interface NaturalBondCompanionDivergence {
  speciesId: string;
  current: NaturalBondCompanionSnapshotNumbers;
  withNaturalBond: NaturalBondCompanionSnapshotNumbers;
  persistedVitals: {
    currentHp: number;
    maxHp: number;
    preservedDamage: number;
    progressionDeltaNow: number;
    reconciledCurrentHpNow: number;
    reconciledMaxHpNow: number;
    progressionDeltaIfApplied: number;
    reconciledCurrentHpIfApplied: number;
    reconciledMaxHpIfApplied: number;
    /** True quando os vitais persistidos refletem o teto pré-talento (ex.: 39/39) em vez do teto com Vínculo Natural (52). */
    looksLikeStaleUnreconciledPreBondHp: boolean;
  };
}

export interface OwnerNaturalBondAuditReport {
  status: NaturalBondAuditStatus;
  hasCanonicalFeat: boolean;
  eligibleForFeat: boolean;
  prereqBlockReason: string | null;
  featSlots: {
    used: number;
    max: number;
    freeSlots: number;
  };
  nonCanonicalFeatEntries: string[];
  legacyEvidence: NaturalBondLegacyEvidence[];
  companionDivergence: NaturalBondCompanionDivergence | null;
  requiresExplicitConfirmation: boolean;
  summaryPt: string;
}

function toCompanionSnapshotNumbers(
  sheet: ComputedAnimalCompanionSheet,
): NaturalBondCompanionSnapshotNumbers {
  const conMod = abilityModifier(sheet.abilities.con);
  const bearsConMod = abilityModifier(sheet.abilities.con + 4);
  const bearsGain = Math.max(0, (bearsConMod - conMod) * sheet.totalHd);
  return {
    effectiveDruidLevel: sheet.levelSummary.effectiveDruidLevel,
    totalHd: sheet.totalHd,
    canonicalMaxHp: sheet.canonicalMaxHp,
    maxHp: sheet.maxHp,
    str: sheet.abilities.str,
    dex: sheet.abilities.dex,
    naturalArmor: sheet.naturalArmor,
    hasDevotion: sheet.specialAbilities.includes("devotion"),
    devotionEnchantmentSaveBonus: sheet.devotionEnchantmentSaveBonus,
    bearsEnduranceMaxHp: sheet.maxHp + bearsGain,
  };
}

/**
 * Auditoria somente-leitura do talento `natural-bond` (Vínculo Natural, Complete Adventurer p. 111)
 * na ficha do dono e no companheiro animal:
 * - Jamais muta a ficha real, jamais inventa alias nem concede talento grátis.
 * - Detecta quando o talento está apenas em pendências/notas legadas ou como entrada não canônica.
 * - Mostra divergência exata de progressão (DV, PV, FOR, DES, AN, Devoção, Vigor do Urso) e de
 *   vitais persistidos (ex.: 39/39 pré-talento vs 39/52 com 13 de dano real preservado).
 */
export function auditOwnerNaturalBondStatus(
  ownerBuild: CharacterBuild,
  companionRecord?: AnimalCompanionRecord,
): OwnerNaturalBondAuditReport {
  const hasCanonicalFeat = ownerBuild.feats.includes(NATURAL_BOND_FEAT_ID);
  const eligibleForFeat = hasAnimalCompanion(ownerBuild);
  const prereqBlockReason = featBlockReason(ownerBuild, NATURAL_BOND_FEAT_ID, ownerBuild.feats);
  const maxSlots = featSlotsForBuild(ownerBuild);
  const usedSlots = ownerBuild.feats.length;
  const freeSlots = Math.max(0, maxSlots - usedSlots);

  const nonCanonicalFeatEntries: string[] = [];
  const legacyEvidence: NaturalBondLegacyEvidence[] = [];

  for (const rawFeat of ownerBuild.feats) {
    if (rawFeat !== NATURAL_BOND_FEAT_ID && NATURAL_BOND_LEGACY_TEXT_RE.test(rawFeat)) {
      nonCanonicalFeatEntries.push(rawFeat);
      legacyEvidence.push({ source: "owner-feats-noncanonical", rawText: rawFeat });
    }
  }
  for (const item of ownerBuild.legacyImport?.pendingReviewItems ?? []) {
    if (NATURAL_BOND_LEGACY_TEXT_RE.test(item.summary) || (item.candidateNotePt && NATURAL_BOND_LEGACY_TEXT_RE.test(item.candidateNotePt))) {
      legacyEvidence.push({ source: "legacy-pending-review", rawText: item.summary });
    }
  }
  for (const ann of ownerBuild.legacyImport?.legacyAnnotations ?? []) {
    if (NATURAL_BOND_LEGACY_TEXT_RE.test(ann)) {
      legacyEvidence.push({ source: "legacy-annotation", rawText: ann });
    }
  }
  for (const div of ownerBuild.legacyImport?.divergences ?? []) {
    const joined = `${div.field} ${div.observed} ${div.calculated} ${div.notePt}`;
    if (NATURAL_BOND_LEGACY_TEXT_RE.test(joined)) {
      legacyEvidence.push({ source: "legacy-divergence", rawText: div.notePt });
    }
  }
  for (const note of companionRecord?.legacyAudit?.pendingReviewNotesPt ?? []) {
    if (NATURAL_BOND_LEGACY_TEXT_RE.test(note)) {
      legacyEvidence.push({ source: "companion-legacy-audit", rawText: note });
    }
  }
  if (
    ownerBuild.profile?.biography &&
    NATURAL_BOND_LEGACY_TEXT_RE.test(ownerBuild.profile.biography)
  ) {
    legacyEvidence.push({ source: "profile-notes", rawText: ownerBuild.profile.biography });
  }

  const status: NaturalBondAuditStatus = hasCanonicalFeat
    ? "canonical-present"
    : nonCanonicalFeatEntries.length > 0
      ? "legacy-noncanonical-feat-id"
      : legacyEvidence.length > 0
        ? "legacy-only-mention"
        : "absent";

  let companionDivergence: NaturalBondCompanionDivergence | null = null;
  if (companionRecord) {
    const currentEff = computeEffectiveDruidCompanionLevel(ownerBuild, companionRecord.speciesId);
    if (currentEff.eligible) {
      const currentSheet = computeAnimalCompanionSheet(ownerBuild, companionRecord);
      const projectedOwner: CharacterBuild = hasCanonicalFeat
        ? ownerBuild
        : { ...ownerBuild, feats: [...ownerBuild.feats, NATURAL_BOND_FEAT_ID] };
      const projectedSheet = computeAnimalCompanionSheet(projectedOwner, companionRecord);

      const recNow = reconcileCompanionVitalsForMaxHp(companionRecord.vitals, currentSheet.maxHp);
      const recApplied = reconcileCompanionVitalsForMaxHp(
        companionRecord.vitals,
        projectedSheet.maxHp,
      );

      companionDivergence = {
        speciesId: companionRecord.speciesId,
        current: toCompanionSnapshotNumbers(currentSheet),
        withNaturalBond: toCompanionSnapshotNumbers(projectedSheet),
        persistedVitals: {
          currentHp: companionRecord.vitals.currentHp,
          maxHp: companionRecord.vitals.maxHp,
          preservedDamage: recNow.preservedDamage,
          progressionDeltaNow: recNow.progressionDelta,
          reconciledCurrentHpNow: recNow.nextCurrentHp,
          reconciledMaxHpNow: recNow.nextMaxHp,
          progressionDeltaIfApplied: recApplied.progressionDelta,
          reconciledCurrentHpIfApplied: recApplied.nextCurrentHp,
          reconciledMaxHpIfApplied: recApplied.nextMaxHp,
          looksLikeStaleUnreconciledPreBondHp:
            !isCompanionOfficiallyDead(companionRecord.vitals) &&
            companionRecord.vitals.maxHp < projectedSheet.maxHp,
        },
      };
    }
  }

  const summaryPt =
    status === "canonical-present"
      ? companionDivergence && companionDivergence.persistedVitals.progressionDeltaNow !== 0
        ? `Talento canônico "${NATURAL_BOND_FEAT_ID}" presente na ficha; vitais persistidos do companheiro (${companionDivergence.persistedVitals.currentHp}/${companionDivergence.persistedVitals.maxHp}) divergem do teto calculado (${companionDivergence.current.maxHp}) e reconciliam para ${companionDivergence.persistedVitals.reconciledCurrentHpNow}/${companionDivergence.persistedVitals.reconciledMaxHpNow} preservando ${companionDivergence.persistedVitals.preservedDamage} de dano real.`
        : `Talento canônico "${NATURAL_BOND_FEAT_ID}" já está ativo na ficha.`
      : status === "legacy-noncanonical-feat-id"
        ? `Entrada legada não canônica detectada em feats (${nonCanonicalFeatEntries.join(", ")}); requer normalização explícita 1-para-1 para "${NATURAL_BOND_FEAT_ID}" (sem adicionar espaço grátis).`
        : status === "legacy-only-mention"
          ? `Vínculo Natural aparece apenas em notas/pendências legadas (${legacyEvidence.length} referência(s)), ausente de ownerBuild.feats; requer confirmação explícita ocupando espaço de talento real.`
          : `Talento "${NATURAL_BOND_FEAT_ID}" ausente da ficha e sem menções legadas.`;

  return {
    status,
    hasCanonicalFeat,
    eligibleForFeat,
    prereqBlockReason,
    featSlots: { used: usedSlots, max: maxSlots, freeSlots },
    nonCanonicalFeatEntries,
    legacyEvidence,
    companionDivergence,
    requiresExplicitConfirmation: status !== "canonical-present",
    summaryPt,
  };
}

export type NaturalBondCorrectionStrategy =
  | "already-canonical"
  | "normalize-noncanonical-entry"
  | "use-open-slot"
  | "swap-existing-feat";

export type NaturalBondCorrectionErrorCode =
  | "CONFIRMATION_REQUIRED"
  | "PREREQUISITE_FAILED"
  | "NO_FREE_FEAT_SLOT"
  | "REPLACE_FEAT_NOT_FOUND"
  | "SWAP_BREAKS_PREREQUISITE";

export type ExplicitNaturalBondCorrectionPlan =
  | {
      ok: true;
      strategy: NaturalBondCorrectionStrategy;
      auditBefore: OwnerNaturalBondAuditReport;
      nextOwnerBuild: CharacterBuild;
      removedFeatId?: string;
      nextCompanionRecord?: AnimalCompanionRecord;
      companionVitalsReconciliation?: CompanionVitalsReconciliation;
      resolvedPendingReviewSummaries: string[];
      summaryPt: string;
    }
  | {
      ok: false;
      code: NaturalBondCorrectionErrorCode;
      auditBefore: OwnerNaturalBondAuditReport;
      errorPt: string;
    };

/**
 * Planeja (de forma pura e imutável) a correção explícita de `natural-bond` (Vínculo Natural)
 * sem jamais mutar as entradas, sem criar alias mágico e sem conceder espaço de talento grátis.
 */
export function planExplicitNaturalBondCorrection(input: {
  ownerBuild: CharacterBuild;
  companionRecord?: AnimalCompanionRecord;
  confirmApply: boolean;
  replaceFeatId?: string;
  nowIso?: string;
}): ExplicitNaturalBondCorrectionPlan {
  const auditBefore = auditOwnerNaturalBondStatus(input.ownerBuild, input.companionRecord);

  if (!input.confirmApply) {
    return {
      ok: false,
      code: "CONFIRMATION_REQUIRED",
      auditBefore,
      errorPt:
        "Correção de Vínculo Natural exige confirmação explícita (`confirmApply: true`); nenhuma ficha é alterada automaticamente.",
    };
  }

  if (!auditBefore.eligibleForFeat || auditBefore.prereqBlockReason) {
    return {
      ok: false,
      code: "PREREQUISITE_FAILED",
      auditBefore,
      errorPt:
        auditBefore.prereqBlockReason ??
        "Personagem não cumpre o pré-requisito Companheiro Animal (Druida 1º nível ou Ranger 4º nível).",
    };
  }

  const nextOwnerBuild: CharacterBuild = structuredClone(input.ownerBuild);
  let strategy: NaturalBondCorrectionStrategy;
  let removedFeatId: string | undefined;

  if (auditBefore.hasCanonicalFeat) {
    strategy = "already-canonical";
  } else if (auditBefore.nonCanonicalFeatEntries.length > 0) {
    const firstNonCanonical = auditBefore.nonCanonicalFeatEntries[0]!;
    const idx = nextOwnerBuild.feats.indexOf(firstNonCanonical);
    nextOwnerBuild.feats[idx] = NATURAL_BOND_FEAT_ID;
    removedFeatId = firstNonCanonical;
    strategy = "normalize-noncanonical-entry";
  } else if (auditBefore.featSlots.freeSlots > 0) {
    nextOwnerBuild.feats.push(NATURAL_BOND_FEAT_ID);
    strategy = "use-open-slot";
  } else {
    if (!input.replaceFeatId) {
      return {
        ok: false,
        code: "NO_FREE_FEAT_SLOT",
        auditBefore,
        errorPt: `Todos os ${auditBefore.featSlots.max} espaços de talento já estão ocupados; informe \`replaceFeatId\` explicitamente para trocar um talento existente (nenhum talento é concedido gratuitamente).`,
      };
    }
    const replaceIdx = nextOwnerBuild.feats.lastIndexOf(input.replaceFeatId);
    if (replaceIdx < 0) {
      return {
        ok: false,
        code: "REPLACE_FEAT_NOT_FOUND",
        auditBefore,
        errorPt: `Talento "${input.replaceFeatId}" não encontrado em ownerBuild.feats para substituição.`,
      };
    }
    nextOwnerBuild.feats[replaceIdx] = NATURAL_BOND_FEAT_ID;
    removedFeatId = input.replaceFeatId;
    strategy = "swap-existing-feat";

    for (const remainingId of nextOwnerBuild.feats) {
      const reason = featBlockReason(nextOwnerBuild, remainingId, nextOwnerBuild.feats);
      if (reason) {
        return {
          ok: false,
          code: "SWAP_BREAKS_PREREQUISITE",
          auditBefore,
          errorPt: `Substituir "${input.replaceFeatId}" invalida o talento "${remainingId}": ${reason}`,
        };
      }
    }
  }

  const resolvedPendingReviewSummaries: string[] = [];
  if (nextOwnerBuild.legacyImport) {
    const remainingPending = [];
    for (const item of nextOwnerBuild.legacyImport.pendingReviewItems ?? []) {
      const matches =
        NATURAL_BOND_LEGACY_TEXT_RE.test(item.summary) ||
        Boolean(item.candidateNotePt && NATURAL_BOND_LEGACY_TEXT_RE.test(item.candidateNotePt));
      if (matches) {
        resolvedPendingReviewSummaries.push(item.summary);
      } else {
        remainingPending.push(item);
      }
    }
    nextOwnerBuild.legacyImport.pendingReviewItems = remainingPending;
  }

  let nextCompanionRecord: AnimalCompanionRecord | undefined;
  let companionVitalsReconciliation: CompanionVitalsReconciliation | undefined;
  if (input.companionRecord) {
    nextCompanionRecord = structuredClone(input.companionRecord);
    const nextSheet = computeAnimalCompanionSheet(nextOwnerBuild, nextCompanionRecord);
    companionVitalsReconciliation = reconcileCompanionVitalsForMaxHp(
      nextCompanionRecord.vitals,
      nextSheet.maxHp,
      input.nowIso,
    );
    nextCompanionRecord.vitals = companionVitalsReconciliation.vitals;
    if (nextCompanionRecord.legacyAudit) {
      nextCompanionRecord.legacyAudit.pendingReviewNotesPt =
        nextCompanionRecord.legacyAudit.pendingReviewNotesPt.filter(
          (note) => !NATURAL_BOND_LEGACY_TEXT_RE.test(note),
        );
    }
  }

  const summaryPt = companionVitalsReconciliation
    ? `Vínculo Natural (${NATURAL_BOND_FEAT_ID}) preparado via ${strategy}; companheiro reconciliado para ${companionVitalsReconciliation.nextCurrentHp}/${companionVitalsReconciliation.nextMaxHp} PV (dano real preservado: ${companionVitalsReconciliation.preservedDamage}, delta de progressão: ${companionVitalsReconciliation.progressionDelta >= 0 ? "+" : ""}${companionVitalsReconciliation.progressionDelta}).`
    : `Vínculo Natural (${NATURAL_BOND_FEAT_ID}) preparado via ${strategy}.`;

  return {
    ok: true,
    strategy,
    auditBefore,
    nextOwnerBuild,
    ...(removedFeatId ? { removedFeatId } : {}),
    ...(nextCompanionRecord ? { nextCompanionRecord } : {}),
    ...(companionVitalsReconciliation ? { companionVitalsReconciliation } : {}),
    resolvedPendingReviewSummaries,
    summaryPt,
  };
}
