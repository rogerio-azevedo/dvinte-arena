import type { EconomyLedgerEntry, InventoryItemInstance } from "@/lib/data/compendium/schema";
import type {
  CombatantEquipmentProfile,
  TransformationBaseEquipmentSnapshot,
  WildingClaspBinding,
  WildShapeEquipmentState,
} from "@/lib/rules/wild-shape-equipment";

export type Ability = "str" | "dex" | "con" | "int" | "wis" | "cha";

export type AbilityScores = Record<Ability, number>;

export type PointBuyBudget = 15 | 22 | 25 | 28 | 32;

export type AbilityGenerationMethod = "point-buy" | "rolled-4d6" | "gm-legacy-import";

export type LegacyPendingArea =
  | "abilities"
  | "hp"
  | "class-order"
  | "feats"
  | "skills"
  | "languages"
  | "spells"
  | "invocations"
  | "vestige"
  | "equipment"
  | "forms"
  | "companion"
  | "portrait"
  | "ruling"
  | "other";

export interface LegacyPendingReviewItem {
  area: LegacyPendingArea;
  summary: string;
  id?: string;
  candidateNotePt?: string;
  blockingPublish?: boolean;
}

export interface LegacyDivergenceRecord {
  field: string;
  observed: string;
  calculated: string;
  resolution: "preserved-historical" | "corrected-engine" | "requires-gm-ruling";
  notePt: string;
}

export interface LegacyHistoricalBuff {
  namePt: string;
  legacyNotationPt: string;
  activeByDefault: false;
  notePt: string;
}

/**
 * Contrato compartilhado de auditoria para importação controlada de fichas legadas por GM
 * (ex.: Summit Porter, Baltazar Magiceye). Nunca habilita bypass de pré-requisitos ou point-buy de jogadores.
 */
export interface LegacyImportAudit {
  schemaVersion: 1;
  sourceSystem: string;
  sourceRef?: string;
  sourceLabelPt?: string;
  authorizedByUserId: string;
  authorizedCampaignId: string;
  authorizedAt: string;
  playerLabel?: string;
  abilityPolicy: "rolled-4d6" | "legacy-declared";
  abilityAuditNote: string;
  canonicalMaxHp: number;
  /** PV histórico preservado sem sobrescrever destrutivamente (ex.: Baltazar 76, Summit 111). */
  historicalMaxHp?: number;
  /** Diferença fixa dos dados de vida rolados (historicalMaxHp - canonicalMaxHp no momento da importação). */
  hpDivergence?: number;
  hpDivergenceReason?: string;
  /** Patrimônio histórico autorizado explicitamente pelo Mestre quando supera WBL padrão. */
  gmApprovedWealthOverrideGp?: number;
  /** Observações legadas (ex.: XP "45" sem unidade confirmada, CA histórica 31, BBA anotado 10). */
  observedSnapshot?: {
    bab?: number;
    ac?: number;
    hp?: number;
    xpRaw?: string;
    fort?: number;
    ref?: number;
    will?: number;
    wealthGp?: number;
  };
  /** Buffs/efeitos ativos observados na ficha antiga apenas para registro histórico (não aplicados como bônus permanentes). */
  historicalBuffNotes?: string[];
  /** Buffs de cena/grupo que estavam cadastrados como equipamento no legado (NUNCA ativados por padrão). */
  historicalBuffs?: LegacyHistoricalBuff[];
  /** Itens ou anotações legadas não automatizadas ou aguardando confirmação de origem. */
  legacyAnnotations?: string[];
  /** Divergências explícitas observadas vs calculadas. */
  divergences?: LegacyDivergenceRecord[];
  /** Permite rascunho de importação legada sem preencher silenciosamente talentos/perícias ausentes no legado. */
  allowIncompleteChoices?: boolean;
  /** Pendências explícitas aguardando confirmação do jogador ou Mestre. */
  pendingReviewItems: LegacyPendingReviewItem[];
}

export interface BoundVestigePact {
  vestigeId: string;
  pactQuality: "good" | "poor";
  bindingCheckRoll: number;
  bindingCheckTotal: number;
  bindingDc: number;
  effectiveBinderLevel: number;
  boundAtIso?: string;
  expiresAtIso?: string;
  signShown: boolean;
  influenceActive: boolean;
}

export interface CharacterBinderState {
  activePacts: BoundVestigePact[];
  /** Vestígio candidato pendente de confirmação do jogador/mestre (nunca tratado como vinculado automaticamente). */
  candidateVestigeId?: string;
}

export interface DamageReductionEntry {
  amount: number;
  bypass?: string;
  sourceLabel?: string;
}

export interface RolledAbilityEntry {
  dice: [number, number, number, number];
  kept: [number, number, number];
  dropped: number;
  total: number;
}

export interface RolledAbilityPool {
  rolls: RolledAbilityEntry[];
  assignments?: Record<Ability, number>;
}

export interface CharacterPhysicalProfile {
  gender?: string;
  age?: number;
  heightCm?: number;
  weightKg?: number;
  eyes?: string;
  hair?: string;
  skin?: string;
  title?: string;
  distinguishingMarks?: string;
  biography?: string;
}

export interface PortraitCrop {
  x: number;
  y: number;
  zoom: number;
}

export type CharacterPortrait =
  | { kind: "gallery"; id: string; crop?: PortraitCrop }
  | { kind: "upload"; assetKey: string; mimeType: string; crop?: PortraitCrop }
  | { kind: "token-snapshot"; assetKey?: string; dataUrl?: string; crop?: PortraitCrop };

export type Size =
  | "fine"
  | "diminutive"
  | "tiny"
  | "small"
  | "medium"
  | "large"
  | "huge"
  | "gargantuan"
  | "colossal";

export type Alignment =
  | "LB"
  | "NB"
  | "CB"
  | "LN"
  | "N"
  | "CN"
  | "LM"
  | "NM"
  | "CM";

export type BabProgression = "full" | "three-quarter" | "half";
export type SaveProgression = "good" | "poor";

export type Position = { x: number; y: number };

export type Position3D = { x: number; y: number; elevationFeet: number };

export type FlightManeuverability =
  | "clumsy"
  | "poor"
  | "average"
  | "good"
  | "perfect";

export type FlightSourceKind =
  | "natural"
  | "spell"
  | "transformation"
  | "item"
  | "ability"
  | "gm-manual";

export interface FlightCapability {
  sourceKind: FlightSourceKind;
  /** Identificador estável da fonte (ex.: "natural", "spell:fly", "form:eagle"). */
  sourceId: string;
  labelPt?: string;
  /** Velocidade de voo em pés inteiros (>= 5). */
  speedFeet: number;
  maneuverability: FlightManeuverability;
  /** Reduz velocidade sob armadura ou carga média/pesada (SRD 3.5 magia Voo: 60 -> 40 pés). */
  affectedByMediumOrHeavyLoad?: boolean;
  /** Velocidade reduzida sob armadura/carga média ou pesada (padrão 40 pés para Voo). */
  encumberedSpeedFeet?: number;
  /** Permite investida, mas proíbe correr (SRD 3.5 magia Voo). */
  prohibitsRun?: boolean;
  /** Ao expirar ou ser dissipada, desce suavemente 60 pés/rodada por 1d6 rodadas (SRD 3.5 Voo). */
  gentleDescentOnEnd?: boolean;
  /** Suspensa por Campo Antimagia (magias/sobrenaturais); asas físicas naturais são false. */
  suppressedByAntimagic?: boolean;
  /** Concedido explicitamente por talento registrado na ficha (ex.: Pairar / Hover). */
  hoverFeatOverride?: boolean;
}

export type FlightMode =
  | "grounded"
  | "flying"
  | "gliding"
  | "stalled"
  | "gentle-descent";

/**
 * Estado autoritativo de voo e altitude discreta de um combatente.
 * Ausente = criatura no solo sobre `elevationAt(map, position)` (100% compatível com saves legados).
 *
 * INVARIANTE: `elevationFeet` é sempre a altura ABSOLUTA em pés inteiros da BASE do volume ocupado.
 */
export interface CombatantFlightState {
  schemaVersion: 1;
  mode: FlightMode;
  elevationFeet: number;
  /** Rumo discreto em múltiplos de 45° (0..315; 0° = +Y, 90° = +X, 180° = -Y, 270° = -X). */
  headingDeg: number;
  sourceKind?: FlightSourceKind;
  sourceId?: string;
  /** Distância linear voada para frente neste turno (para checagem de velocidade mínima). */
  forwardMovedThisTurnFeet: number;
  /** Distância horizontal voada nivelada desde a última descida (regra Between Down & Up). */
  levelFeetSinceDescent: number;
  /** Distância linear voada desde a última curva de 45° (regra Clumsy 45° / 10 pés). */
  straightFeetSinceTurn: number;
  /** Indica se houve descida que exige voo nivelado antes de voltar a subir. */
  needsLevelBeforeAscent?: boolean;
  /** Rodadas restantes de descenso controlado (ex.: magia Voo expirada/dissipada: 1d6 rodadas a 60 pés/rodada). */
  gentleDescentRoundsRemaining?: number;
  /** Estol pendente de teste de Reflexos CD 20 na próxima rodada para recuperar voo. */
  stalledPendingRecovery?: boolean;
  /** Queda Suave (Feather Fall) ativa no combatente. */
  featherFallActive?: boolean;
  /** Intervenção auditada explícita de Mestre sem fonte automática de voo. */
  gmManualOverride?: boolean;
}

export type GridSize = { width: number; height: number };

export type Team = "party" | "monsters";

export type Condition =
  | "flat-footed"
  | "prone"
  | "grappled"
  | "pinned"
  | "dying"
  | "stable"
  | "dead"
  | "disabled"
  | "staggered"
  | "unconscious"
  | "helpless"
  | "sleeping"
  | "blinded"
  | "deafened"
  | "diseased"
  | "confused"
  | "dazed"
  | "stunned"
  | "rebuked"
  | "laughing"
  | "paralyzed"
  | "petrified"
  | "engulfed"
  | "shaken"
  | "frightened"
  | "panicked"
  | "fatigued"
  | "exhausted"
  | "raging"
  | "entangled"
  | "charging"
  | "total-defense"
  | "withdrawing";

export type CombatRuleVersion = "legacy-v1" | "tactics-v2" | "checks-v3";

export type SaveType = "fort" | "ref" | "will";

export type CheckKind = "save" | "skill" | "opposed" | "special";

export type CheckStatus = "success" | "fail" | "immune" | "no-check" | "partial";

export type ArmorCategory = "none" | "light" | "medium" | "heavy";

export type CheckSpec =
  | {
      kind: "save";
      saveType: SaveType;
      dc: number;
      sourceLabel: string;
      halfOnSave?: boolean;
      evasionEligible?: boolean;
      naturalAuto?: boolean;
      school?: string;
      descriptor?: "fear" | "sleep" | "mind-affecting" | "paralysis" | "poison" | "disease";
      source?: "spell" | "trap" | "poison" | "ability" | "disease";
    }
  | {
      kind: "skill";
      skillId: string;
      dc: number;
      sourceLabel: string;
      requiresTrained?: boolean;
    }
  | {
      kind: "opposed";
      opposedKind: OpposedCheckSummary["kind"] | "skill";
      sourceLabel: string;
      actorSkillId?: string;
      targetSkillId?: string;
    }
  | {
      kind: "special";
      subkind: "dying-stabilize" | "spell-resistance" | "ability-check" | "custom";
      dc?: number;
      chancePercent?: number;
      sourceLabel: string;
    };

export interface CheckOutcome {
  id?: string;
  kind: CheckKind;
  subkind?: string;
  saveType?: SaveType;
  actorId: string;
  targetId?: string;
  sourceLabel: string;
  dice: DieRoll[];
  bonus?: number;
  modifiers?: RollModifier[];
  total: number;
  dc?: number;
  opposed?: OpposedCheckSummary;
  natural?: 1 | 20;
  status: CheckStatus;
  appliedSummary?: string;
  rulesVersion?: CombatRuleVersion;
}

export type EnergyProtectionType = "acid" | "cold" | "electricity" | "fire" | "sonic";

export type ActiveEffectBonusType =
  | "morale"
  | "luck"
  | "enhancement"
  | "resistance"
  | "deflection"
  | "size"
  | "circumstance"
  | "dodge"
  | "untyped";

export type ActiveEffectDurationKind =
  | "rounds"
  | "minutes"
  | "hours"
  | "hours-24"
  | "days"
  | "permanent"
  | "sustained"
  | "concentration"
  | "unknown-gm";

export type ActiveEffectVisibility = "public" | "owner-only" | "gm-only";

/** Optional condition timing only. Old effects keep target-turn semantics. */
export type ActiveEffectConditionClock =
  | { version:"condition-clock-v1"; mode:"caster-initiative"; casterActorId:string; castActionId:string;
      initiativeTotal:number; tieBeforeIds:string[]; tieAfterIds:string[]; lastBoundaryRound:number }
  | { version:"condition-clock-v1"; mode:"encounter-round"; casterActorId:string; castActionId:string; lastBoundaryRound:number }
  | { version:"condition-clock-v1"; mode:"game-time"; casterActorId:string; castActionId:string }
  | { version:"condition-clock-v1"; mode:"manual"; casterActorId:string; castActionId:string };

export interface ActiveEffect {
  id: string;
  effectSpecId: string;
  /** Host-only ward receipt and observer saves, stripped from player projections. */
  hideWardPrivate?: import("./spells/hide-from-undead/runtime").HideWardPrivate;
  rulesVersion?: CombatRuleVersion;
  sourceActorId?: string;
  appliedRound: number;
  durationRounds?: number | null;
  remainingRounds?: number | null;
  /** Host-created timing for conditions only; never attached to ordinary legacy effects. */
  conditionClock?: ActiveEffectConditionClock;
  /** Isolated training: host-exposure initiative cursor for independent Fleshraker poison doses. */
  fleshrakerPoisonExposureTurnIndex?: number;
  /** Preserve a later raw condition application if its independent duration is not known. */
  untrackedConditionClaims?: Condition[];
  /** Semântica explícita de duração (evita interpretar `null` automaticamente como permanente). */
  durationKind?: ActiveEffectDurationKind;
  /** Duração total/restante em segundos de jogo (1 rodada = 6s), opcional para efeitos longos fora de combate. */
  durationSeconds?: number | null;
  remainingSeconds?: number | null;
  /** Rótulo de origem visível autorizado (ex.: "Magia", "Poção", "Mestre"). */
  sourceLabel?: string;
  /** Descrição curta do efeito para exibição no painel de Efeitos Ativos. */
  description?: string;
  /** Visibilidade do efeito na projeção para jogadores (padrão "public"). */
  visibility?: ActiveEffectVisibility;
  /** Marca efeito oculto dos jogadores (somente Mestre vê). */
  hiddenFromPlayers?: boolean;
  /** Marca origem do efeito como oculta aos jogadores (não vaza ID/nome de inimigo/NPC oculto). */
  sourceHiddenFromPlayers?: boolean;
  /** Indica explicitamente magia estendida para 24h por Persistent Spell legal/adjudicado (nunca inferido). */
  isPersistentSpell?: boolean;
  /** Metadado metamágico aditivo (alinhado ao plano futuro DMM Persistente / Estender Magia; somente leitura na Ficha Viva). */
  metamagic?: {
    featId: "persistent-spell" | "extend-spell";
    paidWithDmm?: boolean;
    turnUndeadSpent?: number;
  };
  conditions: Condition[];
  dc?: number;
  label?: string;
  /** Metadados opcionais para efeitos de magia / dissipação (Fase 5). */
  casterLevel?: number;
  dispellable?: boolean;
  school?: string;
  bonusType?: ActiveEffectBonusType;
  blocksMagicMissile?: boolean;
  attackBonus?: number;
  meleeAttackBonus?: number;
  meleeDamageBonus?: number;
  /** Dano de armas corpo a corpo/naturais e à distância, nunca dano de magia. */
  weaponDamageBonus?: number;
  /** Poder Divino: BBA efetivo equivale ao nivel de personagem. */
  baseAttackBonusEqualsLevel?: boolean;
  acBonus?: number;
  luckAcBonus?: number;
  deflectionBonus?: number;
  naturalArmorBonus?: number;
  /** Tipo de bônus de armadura natural do efeito (SRD 3.5: Pele de Árvore é melhoria/enhancement e soma com AN base, sem acumular com Amuleto). Ausente = enhancement por compatibilidade retroativa. */
  naturalArmorBonusType?: "enhancement" | "base";
  armorBonus?: number;
  shieldBonus?: number;
  armorEnhancementBonus?: number;
  shieldEnhancementBonus?: number;
  saveBonus?: number;
  fearSaveBonus?: number;
  refBonus?: number;
  speedBonus?: number;
  slowed?: boolean;
  extraAttack?: boolean;
  extraMeleeAttack?: boolean;
  fastHealing?: number;
  meleeAttackerPenalty?: number;
  sacrificeOnEnd?: { ability: Ability; dice: string };
  /** Scoped P7 mental penalty: AMF suppression does not reset duration. */
  idiocySuppressed?: boolean;
  /** Number of independent temporary Enervation levels from this cast. */
  enervationLevelCount?: number;
  doublesWeaponCritRange?: boolean;
  magicCircleAgainstEvilRadiusFeet?: number;
  abilityBonus?: Partial<AbilityScores>;
  dotDamageDice?: string;
  dotDamageType?: DamageType;
  escapeDc?: number;
  /** ID do dono quando este efeito foi compartilhado via Compartilhar Magias (encerra se sair de 5 pés). */
  sharedFromOwnerId?: string;
  /** Mente Escorregadia (Contemplativo 2+): marca se a tentativa extra contra este encantamento já foi consumida. */
  slipperyMindUsed?: boolean;
  /** Voo temporário concedido pelo efeito (ex.: magia Voo 60/40 pés boa). */
  grantsFlight?: FlightCapability;
  /** Raio de Campo Antimagia emanado por este efeito (suprime voo mágico/sobrenatural sem descenso suave). */
  antimagicFieldRadiusFeet?: number;
  /** Queda Suave ativa (desce 60 pés/rodada sem dano de queda). */
  featherFall?: boolean;
  /** Escopo de bônus de arma (Arma Mágica manufaturada vs Presa Mágica natural). */
  weaponEnhancementScope?: "manufactured" | "natural-single" | "natural-all";
  /** ID do perfil de ataque alvo para bônus de arma única (Arma Mágica / Presa Mágica). */
  weaponTargetAttackId?: string;
  /** Espinhos: receipt de uma arma de madeira física, não do ID do catálogo. */
  spikesWeaponInstanceId?: string;
  alignedWeapon?: {instanceId:string;alignment:import("./spells/align-weapon-runtime").WeaponAlignment};
  /** Torna o ataque afetado mágico para superar RD/mágico. */
  makesWeaponMagical?: boolean;
  /** Bônus de atributo do tipo tamanho (ex.: Força dos Justos +4 FOR / +2 CON — acumula com melhoria). */
  abilitySizeBonus?: Partial<AbilityScores>;
  /** Restringe `speedBonus` apenas à velocidade terrestre (ex.: Passos Longos). */
  speedBonusLandOnly?: boolean;
  /** Proteção contra o Mal em alvo único (+2 deflexão e +2 resistência vs Malignos + suprime controle mental). */
  protectionFromEvil?: boolean;
  /** Proteção/Círculo Mágico generalizado nos 4 polos de tendência (Caos/Mal/Bem/Ordem); modo inward bloqueado. */
  alignmentWard?: {
    pole: "chaos" | "evil" | "good" | "law";
    radiusFeet: 0 | 10;
  };
  /** Escudo Entrópico: 20% de chance de falha (Abjuração, não Ilusão) contra ataques à distância com jogada de ataque. */
  rangedAttackRollMissChancePercent?: 20;
  /** Mente em Branco: imunidade real (ignora RM) a efeitos [mind-affecting] e coleta de informação/vidência (P5). */
  grantsMindBlank?: boolean;
  /** Resistência elemental concedida pelo efeito (ex.: Resistir a Energia 10/20/30 — sobrepõe, nunca soma). */
  energyResistance?: { type: EnergyProtectionType; amount: number };
  /** Absorção elemental com descarga (ex.: Proteção contra Energia 12/NC máx. 120 — absorve antes de Resistir a Energia). */
  energyAbsorption?: { type: EnergyProtectionType; remaining: number; max: number };
  /** Redução de Dano temporária concedida pelo efeito (ex.: Pele Rochosa RD 10/adamante com reserva; Força dos Justos). */
  damageReductionEffect?: {
    amount: number;
    bypass?: string;
    remainingAbsorption?: number;
    maxAbsorption?: number;
    /** Escopo da RD: 'all' (padrão, ex.: Pele Rochosa) ou 'ranged-weapons-only' (Proteção contra Flechas). */
    scope?: "all" | "ranged-weapons-only";
  };
  /** Escudo no Outro: vínculo místico que transfere metade do dano de PV ao conjurador enquanto vivo e no alcance Curto. */
  shieldOtherLink?: {
    casterId: string;
    maxRangeFeet: number;
  };
  /** Proteção contra a Morte: imunidade a efeitos de morte, dreno de energia e energia negativa. */
  grantsDeathWard?: boolean;
  /** Heroísmo Maior: imunidade real a efeitos de medo. */
  grantsFearImmunity?: boolean;
  /** Bônus/penalidade em testes de perícia (ex.: Esperança Renovada +2, Heroísmo Maior +4, Desespero Esmagador −2). */
  skillBonus?: number;
  /** Melhoria apenas em testes de Saltar, nunca todas as perícias. */
  jumpEnhancementBonus?: number;
  /** Bônus/penalidade em testes de atributo genéricos (ex.: Esperança Renovada +2, Desespero Esmagador −2). */
  abilityCheckBonus?: number;
  /** PV reais reversíveis concedidos por aumento temporário de CON (ex.: Vigor do Urso em Massa; não são PV temporários). */
  conBonusHpGranted?: number;
  /** Movimentação Livre: imunidade a paralisia, enredamento, terreno difícil, lentidão e sucesso automático contra agarrar. */
  grantsFreedomOfMovement?: boolean;
  /** Imunidade à Magia: IDs canônicos (<= 4º círculo com RM: Sim) bloqueados com RM imbatível. */
  spellImmunitySpellIds?: string[];
  /** Resistência à Magia concedida pelo efeito (ex.: magia Resistência à Magia = 12 + NC; nunca acumula). */
  spellResistanceValue?: number;
  /** Círculo da magia que originou o efeito (usado por Quebrar Encantamento para limite ≤ 5º círculo em não dissipáveis). */
  spellLevel?: number;
  /** Tipo de teste de resistência que originou o efeito (usado por Remover Paralisia em 2–4 alvos). */
  saveType?: SaveType;
  /** Maldição (removível por Dissipar Magia Maior e Quebrar Encantamento mesmo quando não dissipável por Dissipar Magia). */
  isCurse?: boolean;
  /** Indica explicitamente efeito removível por Remover Maldição (elegível em Dissipar Magia Maior). */
  removableByRemoveCurse?: boolean;
  /** Efeito vindo de item mágico amaldiçoado (Quebrar Encantamento usa CD fixa 25 sem descarmaldiçoar o item). */
  isCursedItemEffect?: boolean;
  /** Doença ativa (curável por Remover Doença e Cura Completa em Massa). */
  isDisease?: boolean;
  /** CD de teste de NC exigido para doenças especiais em Remover Doença (ex.: Podridão da Múmia CD 20). */
  diseaseRemovalCheckDc?: number;
  /** Indica doença especial imune à remoção comum por Remover Doença. */
  diseaseUnremovableBySpell?: boolean;
  /** Aflição mental (confusão, insanidade, enfraquecimento mental — removível por Restauração Maior / Cura Completa em Massa). */
  isMentalAffliction?: boolean;
  /** Snapshot reversível de crescimento mágico de tamanho (ex.: Força dos Justos). */
  enlargePersonSuppressed?: boolean;
  /** Private staged Mesa carry proof; omit in viewer projections. */
  enlargeSelfCarryReceipt?: { sourceRunId:string; castId:string; entryId:string };
  /** Private Mesa Align Weapon origin, never passed to a viewer. */
  mesaAlignWeaponCarry?: { sourceRunId:string; entryId:string };
  /** Unverified carry cannot reactivate itself at action boundaries. */
  enlargePersonCarryBlocked?: boolean;
  sizeGrowthSnapshot?: {
    previousSize: Size;
    newSize: Size;
    previousReachFeet: number;
    newReachFeet: number;
    previousPosition: Position;
    constrainedSpace: boolean;
    bonusHpGranted?: number;
  };
  /** Lote P2: imagens ilusórias restantes de Imagem Espelhada (1–8; cada acerto destrói uma). */
  mirrorImagesRemaining?: number;
  /** Lote P2: chance de falha concedida por efeito ilusório (Nublar 20%, Deslocamento 50%). */
  concealmentPercent?: 20 | 50;
  /** Lote P2: marca camuflagem ilusória (anulada por Visão da Verdade/Visão às Cegas, mas não por Ver o Invisível). */
  illusionConcealment?: boolean;
  /** Lote P2: Piscar (Blink) ativo — 50% defensivo / 20% ofensivo, etéreo/material, metade área/queda, 3/4 velocidade. */
  blinking?: boolean;
  /** Lote P2: Poeira Ofuscante delineando visivelmente criatura invisível e impondo −40 em Esconder-se. */
  glitterdustOutlined?: boolean;
  /** Lote P2: penalidade explícita em testes de Esconder-se (ex.: −40 de Poeira Ofuscante). */
  hidePenalty?: number;
  /** Lote P2: especificação modular de resistência repetida (ex.: Imobilizar Monstro no turno do alvo; integrável a saves pendentes futuros sem pre-roll falso). */
  repeatedSave?: {
    save: SaveType;
    dc: number;
    timing: "on-turn-full-round";
    descriptor?: "fear" | "sleep" | "mind-affecting" | "paralysis" | "poison" | "disease";
    school?: string;
    sourceLabel: string;
    /** Chave determinística do último turno em que este TR foi tentado (garante no máx. 1 tentativa por turno). */
    lastAttemptedTurnKey?: string;
  };
  /** Lote P2: influência mental estruturada (Enfeitiçar / Dominar) — jamais altera `ownerId` nem sequestra PC real. */
  mentalInfluence?: {
    kind: "charm" | "dominate";
    controllerActorId: string;
    controllerTeam: Team;
    directive?: "stand-still" | "fight-for-caster" | "retreat";
    requiresGmArbitration?: boolean;
    brokenOnThreat?: boolean;
    suppressedByProtectionFromEvil?: boolean;
  };
}

export interface CombatConsumable {
  instanceId?: string;
  itemId: string;
  namePt: string;
  kind: "potion" | "scroll" | "wand" | "alchemical";
  spellId?: string;
  casterLevel?: number;
  charges: number;
  maxCharges: number;
}

export type CombatZoneKind =
  | "difficult-terrain"
  | "web"
  | "obscuring-mist"
  | "fog-cloud"
  | "solid-fog"
  | "sleet-storm"
  | "silence";

export interface CombatZone {
  id: string;
  kind: CombatZoneKind;
  cells: string[];
  expiresRound: number;
  sourceActorId: string;
  dc?: number;
  label?: string;
  /** Metadados SRD 3.5 para dissipação, antimagia, visão e emanações móveis (Lote P2). */
  spellId?: string;
  casterLevel?: number;
  dispellable?: boolean;
  school?: string;
  origin?: Position;
  radiusFeet?: number;
  heightFeet?: number;
  /** Quando definido (ex.: Silêncio ancorado em criatura), a emanação acompanha o ator. */
  anchorActorId?: string;
  /** True quando a zona obstrui linha de visão mesmo contra Visão no Escuro e Visão da Verdade. */
  obscuresVision?: boolean;
  /** Distância máxima em pés de visão através da zona (5 para névoas, 0 para Tempestade de Saraiva). */
  blocksSightBeyondFeet?: number;
}

export type TransformationSourceKind =
  | "wild-shape"
  | "polymorph"
  | "draconic-polymorph"
  | "gm-adjudicated"
  | "armor-dragonshape";

export type MorphicWeaponKind = "bite" | "claw" | "gore" | "slam" | "tail" | "sting";

export interface MorphicWeaponSlotState {
  slotId: string;
  weaponKind: MorphicWeaponKind;
  kind: "new" | "upgraded";
  attackId: string;
  name: string;
  damage: string;
  damageType: DamageType;
}

/**
 * Snapshot imutável da forma natural do combatente capturado uma única vez ao iniciar a transformação.
 * Garante retorno exato sem drift de atributos, itens mesclados, ataques ou token base.
 */
export interface TransformationBaseSnapshot {
  miniId?: string;
  size: Size;
  reachFeet: number;
  speed: number;
  flySpeed?: number;
  flyManeuverability?: FlightManeuverability;
  creatureType?: string;
  abilities: AbilityScores;
  saves: { fort: number; ref: number; will: number };
  equipmentAbilityBonuses?: Partial<AbilityScores>;
  armorBonus: number;
  wornArmorBonus?: number;
  shieldBonus: number;
  wornShieldBonus?: number;
  wornDeflection?: number;
  naturalArmor: number;
  /** Bônus de melhoria em armadura natural de equipamento (ex.: Amuleto de Armadura Natural), separado da AN base. */
  naturalArmorEnhancement?: number;
  maxDex: number | null;
  armorCategory?: ArmorCategory;
  armorCheckPenalty?: number;
  attacks: AttackProfile[];
  naturalSlots?: NaturalSlot[];
  abilitiesSpec?: AbilitySpec[];
  weaponItemId?: string;
  weaponTwoHanded?: boolean;
  shieldItemId?: string | null;
  meldedEquipment?: boolean;
  /** Equipment before temporary shape; optional for old saves. */
  baseEquipmentSnapshot?: TransformationBaseEquipmentSnapshot;
}

/**
 * Estado autoritativo de forma temporária compartilhado por Forma Selvagem, Metamorfose e formas adjudicadas.
 * Nunca muta a ficha canônica nem substitui a identidade do combatente.
 */
export interface ActiveTransformation {
  /** Absent snapshots conserve pre-Fase-A derivation and trigger calculations. */
  extraordinaryAbilityVersion?: "srd-ex-trigger-v1";
  /** ID monotônico único da ativação (usado para FX 3D sem replay em F5/reconexão). */
  activationId: string;
  /** Versão da forma dentro da mesma ativação (incrementa no Multiforme sem novo uso nem cura extra). */
  formRevision: number;
  sourceKind: TransformationSourceKind;
  sourceLabelPt: string;
  formId: string;
  formNamePt: string;
  formType: string;
  formHd: number;
  catalogRevision: string;
  /** Duração em tempo de jogo (segundos de jogo; 1 rodada de combate = 6s). */
  totalDurationSeconds: number;
  remainingDurationSeconds: number;
  startedRound: number;
  lastTickedRound?: number;
  canVoluntarilyRevert: boolean;
  equipmentMelds: boolean;
  allowsNormalSpellcasting: boolean;
  /** Garante que a cura natural de entrada da Forma Selvagem ocorra no máximo uma vez por ativação. */
  initialHealApplied: boolean;
  /** Polymorph (magia) é dissipável; Forma Selvagem (Sob) não. */
  dispellable: boolean;
  sourceLevel: number;
  casterActorId?: string;
  /** Sinaliza honestamente se a forma tem asset GLB próprio ("unique") ou usa fallback visual ("fallback"). */
  visualAssetStatus: "unique" | "fallback";
  baseSnapshot: TransformationBaseSnapshot;
  /** Versioned, instance-based equipment mask (old saves remain conservative). */
  equipmentMaskVersion?: "ws-equip-v1";
  wildShapeEquipmentState?: WildShapeEquipmentState;
  /** Metadados opcionais da fonte dedicada Armadura da Forma Dracônica (Draconomicon p. 118). */
  armorInstanceId?: string;
  armorItemId?: string;
  dragonshapeColor?: import("./armor-dragonshape/types").DragonshapeColor;
  armorResistanceActiveWhileMelded?: boolean;
  /** Campos extensíveis usados pela Fatia C (Metamorfo de Guerra). */
  morphicBodyHpBonus?: number;
  morphicWeapons?: MorphicWeaponSlotState[];
}

export interface TemporaryHpSource {
  sourceId: string;
  remaining: number;
  effectId?: string;
}

export interface HeroVitals {
  currentHp: number;
  maxHpSnapshot?: number;
  /** PV temporários ativos (SRD 3.5 — sempre separados de `currentHp` e `maxHpSnapshot`). */
  tempHp?: number;
  /** Reservas por fonte e ordem de aquisicao; legado sem origem continua seguro. */
  tempHpSources?: TemporaryHpSource[];
  /** Reserva separada de dano não letal / contusão (SRD 3.5 — nunca retira PV). */
  nonlethalDamage?: number;
  conditions: Condition[];
  activeEffects?: ActiveEffect[];
  /** Identidades das preparações de magia já gastas desde o último descanso longo (aditivo). */
  spentPreparedEntryIds?: string[];
  /** Preparos arcanos ativos via Anyspell / Anyspell Maior neste dia (chaveados por `entryId` do slot de domínio). */
  anyspellPreparations?: Record<string, AnyspellPreparationMeta>;
  /** Slots gastos por círculo para conjuradores espontâneos desde o último descanso longo (aditivo). */
  spentSpontaneousSlots?: Record<string, number>;
  /** Recursos diários de classe restantes desde o último descanso longo (aditivo). */
  dailyClassResources?: {
    turnUndeadSpent?: number;
    greaterTurningSpent?: number;
    rageRemaining?: number;
    smiteRemaining?: number;
    layOnHands?: number;
    divineWholenessRemaining?: number;
    fiendishResilienceRemaining?: number;
    hellfireInfusionRemaining?: number;
  };
  /** Dano temporário de atributo persistido entre encontros até descanso/cura (ex.: Fogo Infernal). */
  abilityDamage?: Partial<AbilityScores>;
  /** Dreno permanente de atributo persistido até Restauração/Naberius 1/hora. */
  abilityDrain?: Partial<AbilityScores>;
  /** Níveis negativos temporários persistidos até remoção ou Restauração (SRD 3.5). */
  negativeLevels?: number;
  /** Delta efetivo de PV já contabilizado por arma de tendência empunhada. Reavaliado por instância. */
  weaponAlignmentHpDelta?: number;
  weaponAlignmentSources?: import("./equipment-property-runtime/weapon-property-state").WeaponAlignmentSource[];
  weaponElementCommands?: import("./equipment-property-runtime/weapon-property-state").WeaponElementCommand[];
  /** Níveis de experiência drenados permanentemente (elegíveis a Restauração / Restauração Maior dentro da janela temporal). */
  drainedLevels?: number;
  /** Dias decorridos desde a perda do(s) nível(is) drenado(s). */
  drainedLevelAgeDays?: number;
  /** Níveis perdidos por morte (SRD 3.5: Restauração e Restauração Maior não restauram níveis perdidos por morte). */
  deathLostLevels?: number;
  /** Pontos de Constituição perdidos por morte (nunca restaurados por Restauração / Restauração Maior). */
  deathLostCon?: number;
  /** Cursor idempotente interno para conciliar consumíveis gastos sem duplicar entre ações do mesmo encontro. */
  consumableSyncCursor?: {
    runKey: string;
    instances: number;
    legacy: number;
  };
  /** Época monotônica de descanso longo do herói para controle de recursos diários. */
  spellRestEpoch?: number;
  /** Usos diários de Forma Selvagem gastos desde o último descanso longo. */
  wildShapeUsesSpent?: number;
  /** Ledger diário por instância da Armadura da Forma Dracônica (separado de FS normal e de consumíveis). */
  armorDragonshapeCharges?: import("./armor-dragonshape/types").ArmorDragonshapeDailyChargeLedger;
  /** Transformação ativa persistida entre cenas e combates segundo tempo de jogo. */
  activeTransformation?: ActiveTransformation;
  updatedAt: string;
}

export type AiDifficulty = "explorer" | "adventurer" | "heroic" | "nightmare";

export type TacticalProfile =
  | "pack"
  | "soldier"
  | "brute"
  | "skirmisher"
  | "caster"
  | "controller"
  | "mindless";

export interface NaturalSlot {
  id: string;
  attackId: string;
  role: "primary" | "secondary";
  label?: string;
}

export type AbilityTrigger = "on-hit" | "active" | "on-grapple-check" | "passive";

export type AbilityCost = "free-on-hit" | "attack-slot" | "standard" | "move" | "full-round";

export interface ExtraDamageSpec {
  dice: string;
  type: DamageType;
  label?: string;
}

export interface AbilitySpec {
  id: string;
  name: string;
  trigger: AbilityTrigger;
  attackIds?: string[];
  cost: AbilityCost;
  target?: {
    maxRelativeSize?: number;
    maxAbsoluteSize?: Size;
    reachFeet?: number;
  };
  effect: {
    kind:
      | "trip"
      | "improved-grab"
      | "constrict"
      | "adhesive"
      | "save-effect"
      | "quickness"
      | "stability"
      | "pounce"
      | "leaping-pounce"
      | "rend"
      | "powerful-charge"
      | "trample"
      | "engulf"
      | "poison"
      | "breath-weapon"
      | "gaze"
      | "web"
      | "frightful-presence"
      | "regeneration"
      | "fast-healing";
    memberHoldAllowed?: boolean;
    memberHoldPenalty?: number;
    damage?: string;
    damageType?: DamageType;
    extraDamage?: ExtraDamageSpec;
    checkBonus?: number;
    blocksVerbal?: boolean;
    escapeDc?: number;
    save?: SaveType;
    saveDc?: number;
    onSave?: "negates" | "half" | "partial";
    onFail?: {
      condition?: Condition;
      durationDice?: string;
      damage?: string;
      damageType?: DamageType;
      immuneCreatureTypes?: string[];
      immuneRaces?: string[];
    };
    /** M2/M3: área/alcance de sopro, olhar, teia e presença aterradora. */
    shape?: "cone" | "line" | "burst";
    rangeFeet?: number;
    radiusFeet?: number;
    /** M2: Dilacerar (mínimo de acertos das garras) e Investida Poderosa. */
    minHits?: number;
    bonusAttack?: number;
    /** M2: Engolfar (ácido + paralisia recorrente). */
    engulfAcidDice?: string;
    engulfParalysisDc?: number;
    engulfParalysisDurationDice?: string;
    /** M3: Veneno (dano inicial de atributo). */
    ability?: Ability;
    abilityDamageDice?: string;
    /** M3: Medo / Presença Aterradora. */
    fearCondition?: "shaken" | "frightened" | "panicked";
    durationDice?: string;
    durationRounds?: number;
    maxTargetHd?: number;
    /** M3: Regeneração / Cura Acelerada. */
    healAmount?: number;
    bypassDamageTypes?: DamageType[];
    /** M3: Teia. */
    entangleEscapeDc?: number;
  };
  uses?: { max: number; refresh: "encounter" | "rest" };
  cooldownRounds?: number;
}

export type HoldMode = "normal" | "member" | "adhesive";

export type RestraintKind =
  | "rope"
  | "silk-rope"
  | "chain"
  | "manacles"
  | "manacles-masterwork";

export interface RestraintInventoryEntry {
  kind: RestraintKind;
  itemId: string;
  label: string;
  strengthDc: number;
  count: number;
  useRopeBonus?: number;
}

export interface ActiveRestraint {
  kind: RestraintKind;
  itemId: string;
  label: string;
  binderId: string;
  /** CD de Arte da Fuga definida pelo teste de Usar Cordas do captor (+10). */
  useRopeDc: number;
  /** CD de Força oficial (23 corda, 24 corda de seda, 26 corrente/algemas, 28 algemas obra-prima). */
  strengthDc: number;
  roundApplied: number;
}

export interface Hold {
  id: string;
  grapplerId: string;
  targetId: string;
  mode: HoldMode;
  sourceAbilityId: string;
  memberId?: string;
  initiatingAttackId: string;
  anchor: Position;
  escapeSquare?: Position;
  roundStarted: number;
  /** Verdadeiro quando o agarrador imobilizou o oponente no agarrar (condição oficial `pinned`). */
  pinned?: boolean;
}

export type GrappleIntent = "normal" | "member" | "off";

export interface FullAttackSequenceStep {
  slotId: string;
  attackId: string;
  targetId: string;
  grabIntent?: GrappleIntent;
}

export type AttackSequenceSource = "weapon-iterative" | "natural-multiattack";

export interface AttackSequenceSlot {
  /** Índice canônico 0-based na sequência completa derivada pelo motor. */
  index: number;
  /** Penalidade iterativa canônica do slot (0, -5, -10, -15). */
  penalty: number;
  /** Origem do golpe extra no motor SRD 3.5. */
  origin: "bab" | "haste" | "weapon-speed" | "rapid-shot" | "natural";
  /** ID do perfil de ataque associado ao slot. */
  attackId: string;
  /** Membro natural canônico quando `source === "natural-multiattack"`. */
  slotId?: string;
}

export interface CombatAttackSequence {
  /** Rodada em que a sequência foi iniciada. */
  round: number;
  /** Índice de turno em que a sequência foi iniciada. */
  turnIndex: number;
  /** Revisão monotônica incrementada a cada ataque consumido. */
  revision: number;
  source: AttackSequenceSource;
  /** Perfil de ataque principal vinculado à sequência. */
  attackId: string;
  /** Estilo de rodada completa já comprometido desde o início (ex.: Tiro Rápido). */
  style?: "rapid-shot";
  /** Penalidade fixa de estilo aplicada a cada golpe da sequência (ex.: -2 em Tiro Rápido). */
  stylePenalty: number;
  /** Slots canônicos da sequência completa derivados exclusivamente pelo motor. */
  slots: AttackSequenceSlot[];
  /** Próximo índice a resolver (`0..slots.length`). */
  cursor: number;
  /**
   * false após o 1º ataque normal (ainda permite optar por ação de movimento e encerrar os extras — SRD 3.5);
   * true a partir do 2º ataque ou estilo comprometido (trava rodada completa e bloqueia movimento normal).
   */
  committed: boolean;
  /** Membros naturais já gastos nesta sequência (cada membro ataca no máximo 1 vez). */
  usedNaturalSlotIds?: string[];
  /** Acertos acumulados por alvo para disparar Dilacerar (Rend) na sequência manual natural. */
  rendHitsByTarget?: Record<string, number>;
  /** Versioned transformed Rend: distinct canonical attack IDs per target, never count duplicated claw. */
  rendHitAttackIdsByTarget?: Record<string, string[]>;
  /** Alvos que já receberam dano de Dilacerar (Rend) nesta sequência. */
  rendTriggeredTargets?: string[];
  /** Verdadeiro quando um lote automático parou após derrubar o alvo deixando golpes remanescentes para escolha. */
  pausedAfterTargetDown?: boolean;
}

export interface AttackSequenceSlotPreview {
  index: number;
  penalty: number;
  origin: "bab" | "haste" | "weapon-speed" | "rapid-shot" | "natural";
  attackId: string;
  attackName: string;
  totalBonus: number;
  slotId?: string;
}

export interface AttackSequenceSummary {
  active: boolean;
  committed: boolean;
  source: AttackSequenceSource;
  style?: "rapid-shot";
  revision: number;
  completedCount: number;
  totalCount: number;
  remainingCount: number;
  nextSlot: AttackSequenceSlotPreview | null;
  remainingSlots: AttackSequenceSlotPreview[];
  canSwitchToMove: boolean;
  canFiveFootStep: boolean;
  pausedAfterTargetDown: boolean;
}

export type CatalogSupportStatus = "executable" | "partial" | "pending";

export interface MonsterAbilityBadge {
  id: string;
  label: string;
  status: CatalogSupportStatus;
  detail?: string;
}

export type DamageType =
  | "slashing"
  | "piercing"
  | "bludgeoning"
  | "fire"
  | "cold"
  | "electricity"
  | "acid"
  | "sonic"
  | "force"
  | "magic"
  | "hellfire";

export type WeaponMaterial = "cold-iron" | "adamantine" | "silver";

export type AttackKind = "melee" | "ranged" | "natural" | "touch" | "ranged-touch";

export interface DiceExpr {
  count: number;
  sides: number;
  bonus: number;
}

export interface AttackProfile {
  id: string;
  name: string;
  kind: AttackKind;
  damage: string;
  damageType: DamageType;
  critRange: number;
  critMultiplier: number;
  rangeIncrement: number;
  reachFeet: number;
  attackBonus: number;
  damageBonus: number;
  trip?: boolean;
  /** Arma leve ou rapieira: Acuidade com Arma pode usar Destreza. */
  finesse?: boolean;
  light?: boolean;
  twoHanded?: boolean;
  /** Besta: única arma à distância utilizável enquanto caído (SRD 3.5). */
  crossbow?: boolean;
  /** Bônus de melhoria mágico pré-existente da arma (para não empilhar com Espinhos/Arma Mágica). */
  enhancementBonus?: number;
  /** Physical instance evidence for owned wielded weapon spells. */
  equipmentPhysicalInstanceId?: string;
  /** Arma obra-prima (+1 ataque não acumulativo com bônus de melhoria de Arma Mágica). */
  masterwork?: boolean;
  /** Margem de ameaça já dobrada por Afiada ou Sucesso Decisivo Aprimorado (não acumula com Espinhos). */
  critRangeAlreadyDoubled?: boolean;
  /** Indica se a arma corpo a corpo é de madeira (elegível para Espinhos). */
  woodenWeapon?: boolean;
  /** Evidência exata de instância de madeira empunhada, inclusive mundana. */
  woodenWeaponInstanceId?: string;
  /** Identificador do membro natural (ex.: tentaculo-esq) quando curado. */
  slotId?: string;
  /** Primário (sem penalidade) ou secundário (-5 ou -2 com Multiattack). */
  naturalRole?: "primary" | "secondary";
  /** Multiplicador de Força no dano (1.5 ataque natural único, 0.5 secundário). */
  strMultiplier?: number;
  /** Dano elemental adicional da ficha (ex.: 1d4 ácido da Gelatina Ocre). */
  extraDamage?: ExtraDamageSpec;
  /** Snapshot certificado de propriedades melee por instancia. */
  equipmentWeaponV2?: import("./equipment-property-runtime/weapon-v2-runtime").EquipmentWeaponV2Certificate;
  equipmentWeaponV9?: import("./equipment-property-runtime/weapon-v9-runtime").WeaponV9Certificate;
  equipmentWeaponV7?: import("./equipment-property-runtime/weapon-v7-riders").EquipmentWeaponV7Certificate;
  /** Certificado independente Vicious / Disruption. */
  equipmentWeaponV8?: import("./equipment-property-runtime/weapon-v8-riders").EquipmentWeaponV8Certificate;
  equipmentWeaponV12?: import("./equipment-property-runtime/weapon-v12-throwing").WeaponThrowCertificate;
  equipmentWeaponV10?: import("./equipment-property-runtime/weapon-v10-riders").EquipmentWeaponV10Certificate;
  equipmentWeaponV11?: import("./equipment-property-runtime/weapon-v11-riders").EquipmentWeaponV11Certificate;
  weaponPhysicalV11Version?: typeof import("./equipment-property-runtime/weapon-v11-riders").PHYSICAL_V11;
  /** Arma natural/desarmada para fins de agarrar. */
  unarmed?: boolean;
  /** Ataque mágico (+1 ou superior) que supera RD/mágico. */
  magical?: boolean;
  /** Arma cujo dano padrão é não letal (ex.: porrete, chicote). */
  defaultNonlethal?: boolean;
  /** Propriedade elemental ativada por palavra de comando (ex.: Flamejante): dano elemental permanece letal salvo regra explícita. */
  elementalCommandWord?: boolean;
  /** Material especial da arma (ferro frio, adamante, prata) para superação de RD específica. */
  material?: WeaponMaterial;
}

export interface SpellSlotState {
  level: number;
  remaining: number;
  max: number;
}

export interface PreparedSpell {
  id: string;
  remaining: number;
}

export type TerrainSurfaceKind =
  | "ground"
  | "crate-top"
  | "ledge"
  | "stairs"
  | "ramp";

export type TerrainEdgeMode = "walk" | "stairs" | "ramp" | "climb" | "hop" | "drop" | "long-jump";

export interface TerrainSurface {
  /** Coordenada "x,y". */
  cell: string;
  /** Elevação discreta em pés inteiros (>= 0). */
  elevationFeet: number;
  kind: TerrainSurfaceKind;
  support: "walkable" | "blocked";
  /** Pegada máxima suportada em quadrados por lado (ex.: 1 para caixa 1×1). */
  maxFootprint?: number;
  /** Solo irregular apoiado, custo de caminhada de terreno difícil. */
  roughTerrain?: boolean;
}

export interface TerrainEdge {
  id: string;
  /** Coordenada de origem "x,y". */
  from: string;
  /** Coordenada de destino "x,y". */
  to: string;
  mode: TerrainEdgeMode;
  /** Distância geométrica da travessia em pés antes do multiplicador de escalada. */
  traverseFeet: number;
  /** CD do teste de Escalar (obrigatório quando mode === "climb"). */
  dc?: number;
  /** Tamanhos explicitamente permitidos na travessia (opcional). */
  allowedSizes?: Size[];
  /** Travessia apoiada de face com apoios: exige duas mãos livres; legado false. */
  requiresFreeHands?: boolean;
}

export interface TerrainSolid {
  /** Coordenada "x,y". */
  cell: string;
  bottomFeet: number;
  topFeet: number;
}

export interface TerrainCeilingZone {
  /** Coordenada "x,y". */
  cell: string;
  /** Altura máxima livre do teto em pés inteiros (> elevationAt da célula). */
  ceilingFeet: number;
}

export interface TerrainLayout {
  version: 1;
  revision: string;
  surfaces: TerrainSurface[];
  transitions: TerrainEdge[];
  solids: TerrainSolid[];
  /** Teto global opcional do terreno em pés inteiros (ex.: caverna/salão 25 pés). */
  defaultCeilingFeet?: number;
  /** Sobreposições de teto por célula (arcos, tetos inclinados, abóbadas). */
  ceilings?: TerrainCeilingZone[];
}

export type CombatActionType =
  | "move"
  | "five-foot-step"
  | "climb"
  | "hop-up"
  | "jump-down"
  | "long-jump"
  | "fly"
  | "attack"
  | "full-attack"
  | "charge"
  | "total-defense"
  | "withdraw"
  | "cast"
  | "convert-cleric-cure"
  | "convert-cleric-inflict"
  | "artifact-cast"
  | "rage"
  | "smite"
  | "lay-on-hands"
  | "turn-undead"
  | "greater-turn-undead"
  | "divine-wholeness"
  | "stabilize"
  | "wake-ally"
  | "extinguish-brimstone"
  | "stand-up"
  | "face"
  | "swap-weapon"
  | "use-item"
  | "major-cloak-command"
  | "throw-weapon"
  | "hellfire-practice-enlarge"
  | "hellfire-practice-stow"
  | "dancing-practice-launch"
  | "dancing-practice-retrieve"
  | "weapon-defending-allocation"
  | "weapon-element-command"
  | "grapple-start"
  | "grapple-pin"
  | "grapple-hog-tie"
  | "grapple-escape"
  | "grapple-damage"
  | "grapple-release"
  | "monster-ability"
  | "end-turn"
  | "aoo"
  | "decline-aoo"
  | "power-attack"
  | "combat-expertise"
  | "eldritch-blast"
  | "eldritch-glaive"
  | "warlock-invocation"
  | "fiendish-resilience"
  | "hellfire-infusion"
  | "toggle-hellfire-shield"
  | "hellfire-shield-react"
  | "decline-hellfire-shield"
  | "bind-vestige"
  | "transform"
  | "revert-form"
  | "morphic-weapon"
  | "morphic-heal"
  | "command-companion"
  | "resolve-roll"
  | "resolve-rolls-batch"
  | "dominate-command";

export type AttackStyle = "rapid-shot" | "manyshot" | "whirlwind";

export interface CombatAction {
  type: CombatActionType;
  actorId: string;
  actionId?: string;
  path?: Position[];
  targetId?: string;
  attackId?: string;
  spellId?: string;
  /** Identificador exato da preparação para `cast` ou da origem consumida por `convert-cleric-cure`. */
  preparedEntryId?: string;
  metamagic?: import("./spells/metamagic").DurationMetamagic;
  itemId?: string;
  /** ID de instância de inventário ao usar consumível com cargas (poção/pergaminho/varinha). */
  consumableInstanceId?: string;
  /** ID da habilidade especial de monstro em ações `monster-ability`. */
  abilityId?: string;
  /** Na troca de arma: larga a arma atual no chão em vez de guardá-la. */
  drop?: boolean;
  destination?: Position;
  facing?: number;
  /** Valor da postura (Ataque Poderoso ou Especialização em Combate). */
  amount?: number;
  style?: AttackStyle;
  /** Seleção explícita de modo de dano na mesma arma: letal (padrão) ou não letal / Sob Custódia. */
  damageMode?: "lethal" | "nonlethal";
  /** Tipo de amarra usada na ação `grapple-hog-tie` (corda, corrente ou algemas possuídas). */
  restraintKind?: RestraintKind;
  /** Em `grapple-hog-tie`: força uso de Usar Cordas (true) ou Agarrar (false); omitido usa o maior modificador legal. */
  useRope?: boolean;
  /** Conjuração na defensiva: teste de Concentração para não provocar. */
  defensive?: boolean;
  /** Vínculo alvo em ações de agarrar/soltar/constrição. */
  holdId?: string;
  /** Método escolhido em Soltar-se: teste oposto de Agarrar, Arte da Fuga ou Força (adesivo). */
  escapeMethod?: "grapple" | "escape-artist" | "strength";
  /** Intenção para Improved Grab ao atacar: normal, apenas membro (-20) ou desligado. */
  grabIntent?: GrappleIntent;
  /** Sequência ordenada de ataques naturais por membro (Fase C). */
  sequence?: FullAttackSequenceStep[];
  /** Cursor esperado da sequência manual de ataque total para idempotência contra duplo clique/corrida. */
  sequenceCursor?: number;
  /** Identificador da aresta em ações de escalada (climb). */
  edgeId?: string;
  /** Alvo explícito de Vestimenta Mágica: armadura/roupa ou escudo. */
  magicVestmentTarget?: "armor" | "shield";
  /** Tipo de energia escolhido em Resistir a Energia / Proteção contra Energia. */
  energyType?: EnergyProtectionType;
  /** ID do perfil de ataque alvo em Arma Mágica / Presa Mágica. */
  targetWeaponId?: string;
  targetWeaponInstanceId?: string;
  weaponAlignment?: import("./spells/align-weapon-runtime").WeaponAlignment;
  /** Modo de Presa Mágica Maior: arma natural única (+1/4 NC, máx. +5) ou todas (+1). */
  magicFangMode?: "single" | "all";
  /** IDs canônicos escolhidos em Imunidade à Magia (até floor(NC/4), <= 4º círculo, RM: Sim). */
  spellImmunityIds?: string[];
  /** Seleção explícita de múltiplos alvos (Curar em Massa, Cura Completa em Massa, Remover Paralisia, Quebrar Encantamento). */
  targetIds?: string[];
  /** Atributo alvo em Restauração Menor / Restauração. */
  restorationAbility?: Ability;
  /** Modo de Restauração Menor: curar 1d4 de dano temporário ou dissipar penalidade mágica em 1 atributo. */
  restorationMode?: "cure-damage" | "dispel-penalty";
  /** Escolha explícita em Remover Cegueira/Surdez (cegueira OU surdez, nunca ambas numa conjuração). */
  cleanseChoice?: "blinded" | "deafened";
  /** Escolha explícita em Cegueira/Surdez (cegar OU ensurdecer, nunca ambos numa conjuração). */
  blindnessDeafnessChoice?: "blinded" | "deafened";
  /** Diretiva limitada emitida como ação de movimento a um humanoide NPC dominado (`dominate-command`). */
  dominateDirective?: "stand-still" | "fight-for-caster" | "retreat";
  /** Autorização explícita do Mestre (somente role === "gm" em comando explícito) para marcar controle mental (Enfeitiçar/Dominar) sobre PC real sob arbitragem de cena — jamais transfere posse/turno. */
  gmAuthorizePcMentalControl?: boolean;
  /** Modo de Dissipar Magia Maior: alvo único (criatura) ou explosão em área de 6 m (20 pés). */
  dispelMode?: "targeted" | "area";
  /** ID opcional de efeito específico em Dissipar Magia Maior direcionado. */
  dispelEffectId?: string;
  /** Continuação explícita de conjuração multi-rodada (ex.: Restauração Menor 3 rodadas, Quebrar Encantamento 1 min). */
  continueCast?: boolean;
  /** Escalada acelerada (metade do deslocamento terrestre, −5 no teste). */
  accelerated?: boolean;
  /** Revisão esperada do TerrainLayout para autoridade/concorrência. */
  expectedRevision?: string;
  /** Campos de ativação de poder de artefato em combate (`artifact-cast`). */
  artifactInstanceId?: string;
  artifactPowerId?: string;
  sacrificedEntryId?: string;
  /** Invocação de essência aplicada em Rajada Mística / Glaive Mística (ex.: brimstone-blast, hellrime-blast). */
  essenceId?: string;
  /** Invocação de forma aplicada em Rajada Mística (ex.: eldritch-spear). */
  shapeId?: string;
  /** Ativa Fogo Infernal (+2d6/nível Hellfire Warlock, custa 1 dano CON). */
  hellfire?: boolean;
  /** Arma/desarma consentimento explícito para Escudo Infernal reativo (ação imediata, custa 1 dano CON). */
  armed?: boolean;
  /** Revisão de encontro do comando de item por rodadas, enviada pelo cliente online. */
  roundItemEncounterId?: string;
  /** Efeito metamágico escolhido na Infusão Infernal (Hellfire Warlock 2). */
  infusionMetamagic?: "empower" | "enlarge" | "widen" | "energy-substitution";
  /** Vestígio escolhido no ritual de Pacto de Alma (Pactuante). */
  vestigeId?: string;
  /** Campos de transformação / forma temporária (`transform`). */
  formId?: string;
  transformationSource?: TransformationSourceKind;
  /** Chave idempotente opcional para consumo atômico da carga diária da Armadura da Forma Dracônica. */
  dragonshapeIdempotencyKey?: string;
  /** Campos de comando de companheiro animal (`command-companion`) e Compartilhar Magias (`cast`). */
  trickId?: string;
  shareWithCompanion?: boolean;
  transformationAnchor?: Position;
  /** Tipo de arma natural escolhida em Armas Mórficas (`morphic-weapon`). */
  morphicWeaponKind?: MorphicWeaponKind;
  /** Altitude absoluta de destino em pés inteiros (ações `fly`, `five-foot-step` aéreo ou `charge` aéreo). */
  destinationElevationFeet?: number;
  /** Trajetória 3D discreta validada passo a passo em ações aéreas (`fly`, `charge`). */
  flightPath?: Position3D[];
  /** Rumo discreto desejado (múltiplo de 45°, 0..315) em decolagem, curva no lugar ou pairar. */
  flightHeadingDeg?: number;
  /** Intenção explícita da ação aérea para UX, validação e log. */
  flightIntent?: "takeoff" | "fly" | "land" | "hover";
  /** ID imutável do pedido de rolagem pendente (`resolve-roll`). Cliente nunca informa resultado ou fórmula. */
  rollRequestId?: string;
  /** Lista de IDs de pedidos do mesmo dono para ação explícita "Rolar todos os meus" (`resolve-rolls-batch`). */
  rollRequestIds?: string[];
  /** Versão esperada do pedido de rolagem para controle otimista opcional. */
  expectedRollVersion?: number;
}

export interface DieRoll {
  sides: number;
  value: number;
}

export interface RollModifier {
  label: string;
  value: number;
}

export type SquareTone = "move" | "step" | "melee" | "charge" | "ranged" | "climb" | "fly";

export interface HighlightSquare extends Position {
  tone: SquareTone;
  elevationFeet?: number;
}

export interface OpposedCheckSummary {
  kind: "trip" | "grapple" | "pin" | "hog-tie" | "escape-artist" | "adhesive-break" | "restraint-break";
  actorRoll: number;
  actorBonus: number;
  actorTotal: number;
  targetRoll?: number;
  targetBonus?: number;
  targetTotal?: number;
  dc?: number;
  winner: "actor" | "target";
  rerolls?: number;
}

export interface CombatPresentationGroup {
  /** Identificador único e determinístico do grupo de apresentação (ex.: "whirlwind:r1:t0:a2:l5"). */
  id: string;
  kind: "whirlwind";
  actorId: string;
  attackId?: string;
  /** Alcance real da arma usada no Ataque Giratório, em pés (5 = 1,5m, 10 = 3m). */
  reachFeet: number;
}

export interface CombatEvent {
  /** Índice monotônico no log completo (evita replays quando o Fog of War oculta/revela eventos antigos). */
  seq?: number;
  type: string;
  message: string;
  actorId?: string;
  targetId?: string;
  dice?: DieRoll[];
  bonus?: number;
  dc?: number;
  total?: number;
  attackId?: string;
  attackKind?: AttackKind;
  path?: Position[];
  tag?: string;
  modifiers?: RollModifier[];
  cover?: number;
  dealt?: number;
  /** PV realmente recuperados (distintos do total da rolagem e da cura de contusão). */
  hpHealed?: number;
  /** Indica dano não letal (contusão) acumulado na reserva separada sem reduzir PV. */
  nonlethal?: boolean;
  /** Total acumulado de dano não letal do alvo após o evento. */
  nonlethalTotal?: number;
  /** Rótulo da Redução de Dano aplicada (ex.: "RD 10/mágico"). */
  drLabel?: string;
  holdId?: string;
  sourceAbilityId?: string;
  opposed?: OpposedCheckSummary;
  saveType?: SaveType;
  natural?: 1 | 20;
  check?: CheckOutcome;
  /** Indica magia ou poder de artefato que exige adjudicação manual do Mestre. */
  manualAdjudication?: boolean;
  /** Metadados monotônicos de transformação para FX 3D sem replay após reload. */
  transformationFormId?: string;
  transformationActivationId?: string;
  transformationRevision?: number;
  /** Referência ao pedido interativo de rolagem resolvido neste evento. */
  rollRequestId?: string;
  /** Origem auditável da resolução do dado (clique manual, fallback 10s, delegado ou IA). */
  resolutionSource?: "manual" | "timeout" | "delegated" | "auto-ai";
  /** Aviso explícito quando resolvido por fallback após 10s sem interação. */
  fallbackNoticePt?: string;
  /** Metadados 3D de altitude e trajeto aéreo para sincronia de log, replay e renderização. */
  elevationFeet?: number;
  fromElevationFeet?: number;
  flightPath?: Position3D[];
  /** Grupo explícito de apresentação visual (ex.: Ataque Giratório), emitido autoritativamente pelo motor. */
  presentationGroup?: CombatPresentationGroup;
}

export type AnyspellSpellId = "anyspell" | "anyspell-greater";

export type AnyspellSourceKind = "scroll" | "spellbook" | "gm-granted";

export type ArcaneSpellListId = "wizard" | "sorcerer" | "bard" | "assassin";

export interface AnyspellPreparationMeta {
  /** Identidade exata da entrada de domínio substituída (ex.: "prep:cleric:6:dom:anyspell-greater"). */
  entryId: string;
  /** Progressão conjuradora divina dona do slot (ex.: "cleric"). */
  progressionId: string;
  /** Magia de domínio consumida no preparo de 15 min ("anyspell" ou "anyspell-greater"). */
  anyspellSpellId: AnyspellSpellId;
  /** Círculo do espaço de domínio original ocupado (3 ou 6). */
  domainSlotCircle: 3 | 6;
  /** ID da magia arcana preparada no espaço de domínio. */
  arcaneSpellId: string;
  /** Nome em PT da magia arcana para UI/log sem depender do catálogo completo no cliente. */
  arcaneSpellNamePt: string;
  /** Lista de classe arcana selecionada explicitamente (nunca lista divina). */
  arcaneListId: ArcaneSpellListId;
  /** Círculo efetivo da magia arcana na lista escolhida (0–2 para Anyspell, 0–5 para Maior). */
  arcaneCircle: number;
  /** Escola da magia arcana (para Foco em Magia / dissipação / tooltips). */
  school: string;
  /** Nível de conjurador divino usado na conjuração posterior (Spell Compendium, p. 14). */
  casterLevel: number;
  /** Atributo de CD da magia resultante: sempre Sabedoria (Spell Compendium, p. 14). */
  spellAbility: "wis";
  /** Indica se a magia arcana possui componente gestual (sujeita a falha arcana por armadura). */
  hasSomaticComponent: boolean;
  /** Componentes formatados para log/UI (ex.: "V, G, FD"). */
  componentsLabelPt: string;
  /** Custo material em PC, se a magia possuir componente material custoso. */
  materialCostCp?: number;
  /** Descrição do componente material/foco, se aplicável. */
  materialTextPt?: string;
  /** Indica custo de XP da própria magia arcana. */
  xpCost?: boolean;
  /** Origem escrita verificada (pergaminho arcano próprio, grimório inscrito ou concessão GM). */
  sourceKind: AnyspellSourceKind;
  /** Rótulo legível da fonte escrita (nunca consumida no preparo). */
  sourceLabel: string;
  /** ID da instância de inventário usada como fonte escrita, quando aplicável. */
  sourceInstanceId?: string;
  /** ID do item usado como fonte escrita, quando aplicável. */
  sourceItemId?: string;
  /** Nota auditável obrigatória quando `sourceKind === "gm-granted"`. */
  gmAuditNote?: string;
  /** Tempo de preparo efetivo em minutos de exploração/pré-combate (sempre 15). */
  preparationMinutes: 15;
  /** Timestamp ISO do registro do preparo. */
  preparedAt: string;
  /** Época de descanso longa em campanha (expira ao descansar). */
  restEpoch?: number;
  /** Chave de idempotência aplicada no preparo, quando fornecida. */
  idempotencyKey?: string;
  /** Regra SpC p. 14: a magia resultante é arcana e não recebe Metamagia Divina (DMM). */
  isArcane: true;
  dmmEligible: false;
  /** True quando a magia arcana selecionada é legal mas não possui execução automatizada no motor. */
  requiresManualAdjudication: boolean;
  /** Metadados descritivos da magia arcana para log e arbitragem manual. */
  castingTimePt?: string;
  rangeTextPt?: string;
  durationTextPt?: string;
  saveTextPt?: string;
  srTextPt?: string;
  summaryPt?: string;
}

export interface CombatPreparedSpellEntry {
  entryId: string;
  spellId: string;
  progressionId: string;
  circle: number;
  domainRestricted: boolean;
  /** Circulo nativo no dominio, separado do espaco ocupado. */
  nativeDomainCircle?: number;
  spent: boolean;
  executable: boolean;
  /** Metadados presentes quando esta entrada de domínio foi substituída por magia arcana via Anyspell. */
  viaAnyspell?: AnyspellPreparationMeta;
  preparedMetamagic?: PreparedMetamagicTag;
}

export interface CombatCasterProgressionSnapshot {
  listId: string;
  labelPt: string;
  caster: "arcane" | "divine";
  casting: "prepared" | "spontaneous";
  spellAbility: Ability;
  casterLevel: number;
  effectiveTableLevel: number;
  maxUnlockedCircle: number;
  baseSlotsPerDay: number[];
}

export interface CombatantArtifactPowerSnapshot {
  instanceId: string;
  definitionId: string;
  definitionRevision: number;
  artifactName: string;
  powerId: string;
  powerName: string;
  kind: "substitute-prepared-spell" | "narrative-revelation" | "gm-adjudicated";
  mode: "executable" | "gm-adjudicated";
  activation: string;
  equipState: "equipped" | "carried" | "stored";
  identified: boolean;
  requireEquipped: boolean;
  disableWhenMelded: boolean;
  requireIdentified: boolean;
  remainingUses: number | null;
  maxUses: number | null;
  recharge: "long-rest" | "encounter" | "manual" | null;
  homebrew: boolean;
  descriptionPublic: string;
  secret?: boolean;
  substituteConfig?: {
    allowedSpellListId: "cleric" | "druid" | "wizard" | "paladin" | "ranger";
    circleRule: "same-or-lower" | "same-only";
    allowDomainSlot: boolean;
    enforceAlignmentDescriptor: boolean;
    enforceAbilityMinimum: boolean;
  };
  adjudicatedConfig?: {
    ruleSummaryPt: string;
    rollExpr?: string;
    allowPlayerTrigger: boolean;
  };
}

/**
 * Metadados de vínculo de companheiro animal, familiar ou montaria especial como combatente independente.
 * Contrato compartilhado: companheiro nunca é segundo token do dono, nunca herda Forma Selvagem
 * nem bônus de Metamorfo de Guerra do dono, e sobrevive intacto às transformações/reversões do dono.
 */
export interface CombatantCompanionMeta {
  companionId: string;
  ownerCombatantId: string;
  kind: "animal-companion" | "familiar" | "special-mount";
  speciesId: string;
}

export interface PendingSpellCast {
  /** Private host-only reference spell pilot, never ordinary cast registration. */
  summonHostPilot?: true;
  spellId: string;
  preparedEntryId?: string;
  targetId?: string;
  targetIds?: string[];
  restorationAbility?: Ability;
  restorationMode?: "cure-damage" | "dispel-penalty";
  cleanseChoice?: "blinded" | "deafened";
  blindnessDeafnessChoice?: "blinded" | "deafened";
  destination?: Position;
  dispelMode?: "targeted" | "area";
  dispelEffectId?: string;
  casterLevel: number;
  spellAbility: Ability;
  spellLevel: number;
  startedRound: number;
  lastChanneledRound: number;
  roundsTotal: number;
  roundsCompleted: number;
  defensive?: boolean;
  viaAnyspell?: AnyspellPreparationMeta;
  /** Danos sofridos durante a canalização pendentes de teste de Concentração (CD 10 + dano + círculo). */
  pendingDamageChecks?: number[];
  /** Host-only one-round arcane self Enlarge Person. */
  arcaneEnlargeSelf?: import("./spells/enlarge-person/arcane-self").ArcaneEnlargeSelfPending;
  /** Verdadeiro somente quando a conjuração foi autorizada sob arbitragem explícita de Mesa GM (nunca sequestra PC). */
  allowGmArbitrationOnPc?: boolean;
}

export interface Combatant {
  id: string;
  name: string;
  team: Team;
  ownerId?: string;
  /** Identidade opcional quando o combatente é um companheiro/familiar independente vinculado a outro combatente. */
  companionMeta?: CombatantCompanionMeta;
  /** Host-only temporary summon marker; never a global/companion identity. Absent in legacy combatants. */
  temporarySummon?: import("./spells/p3b-summoning/state-types").TemporarySummonCombatantMeta;
  kind: "pc" | "monster";
  /** Proveniência de unidade NPC de classe construída pela Mesa GM (não altera regras de PV/kind). */
  gmNpcClass?: true;
  miniId?: string;
  portrait?: CharacterPortrait;
  size: Size;
  reachFeet: number;
  abilities: AbilityScores;
  hp: number;
  maxHp: number;
  /** Dados de Vida reais (inclui DV fracionários); ausente quando a ficha não informa. */
  hitDiceCount?: number;
  /** Extra DV para expulsão/repreensão; desconhecido quando não houver dados confiáveis. */
  turnResistance?: number;
  /** Reserva de dano não letal / contusão (SRD 3.5 — separada dos PV; >= 0). */
  nonlethalDamage?: number;
  /** Imunidade explícita a dano não letal (além de mortos-vivos e constructos). */
  nonlethalImmune?: boolean;
  /** Nível na classe de prestígio Justiciar (Complete Warrior) para Sob Custódia, Exaurir, Ataque Incapacitante e Algemar. */
  justiciarLevel?: number;
  /** Nível efetivo na classe Druida (usado para limites de Forma Selvagem; nunca o nível total multiclasse). */
  druidLevel?: number;
  /** Authoritative native monk Ki Strike source, set only by build adapter. */
  kiStrikeMonkLevel?: number;
  /** Nível na classe de prestígio Metamorfo de Guerra (Complete Warrior, 1–5). */
  warshaperLevel?: number;
  /** Verdadeiro apenas para fontes ilimitadas de mudança de forma (habilita Forma Instantânea no Nv 5). */
  unlimitedShapeshiftSource?: boolean;
  /** Usos restantes e máximos diários de Forma Selvagem. */
  wildShapeUsesRemaining?: number;
  wildShapeUsesMax?: number;
  /** Formas familiares explícitas do personagem (quando definido, restringe seleção de Forma Selvagem). */
  familiarWildShapeFormIds?: string[];
  /** Formas ou cores dracônicas familiares registradas para Armadura da Forma Dracônica. */
  familiarDragonFormIds?: string[];
  familiarDragonColors?: import("./armor-dragonshape/types").DragonshapeColor[];
  /** Instância equipada da Armadura da Forma Dracônica (Draconomicon p. 118). */
  armorDragonshapeInstance?: InventoryItemInstance;
  /** Ledger diário por instância da Armadura da Forma Dracônica (separado de FS normal). */
  armorDragonshapeCharges?: import("./armor-dragonshape/types").ArmorDragonshapeDailyChargeLedger;
  /** Política explícita de adjudicação da Armadura da Forma Dracônica (ausente = conservadora padrão). */
  dragonshapePolicy?: import("./armor-dragonshape/types").DragonshapeAdjudicationPolicy;
  /** Bônus de atributo vindos de itens equipados (ex.: Cinto +4 FOR), desativados quando o equipamento mescla. */
  equipmentAbilityBonuses?: Partial<AbilityScores>;
  /** Estado autoritativo da transformação ativa (Forma Selvagem, Metamorfose, etc.). */
  activeTransformation?: ActiveTransformation;
  /** Imported invalid growth geometry; lock actions until GM repair, never teleport. */
  sizeGrowthRepairRequired?: {previousSize:Size;previousReachFeet:number};
  /** Campos de companheiro animal / Elo / Compartilhar Magias. */
  knownTricks?: string[];
  hasCompanionLink?: boolean;
  hasShareSpells?: boolean;
  handleAnimal?: number;
  activeCompanionCommand?: {
    trickId: string;
    targetId?: string;
    issuedRound: number;
  };
  /** Modificador real de Usar Cordas da ficha (para Algemar e CD de Arte da Fuga +10). */
  useRope?: number;
  /** Amarras possuídas em inventário para Algemar (corda, corrente, algemas). */
  restraints?: RestraintInventoryEntry[];
  /** Estado ativo quando a criatura foi algemada/amarrada (presa e indefesa). */
  restraint?: ActiveRestraint;
  /** Amarra já empunhada pelo combatente. */
  drawnRestraint?: RestraintKind;
  armorBonus: number;
  shieldBonus: number;
  naturalArmor: number;
  /** Bônus de melhoria em armadura natural vindo de equipamento (ex.: Amuleto +1..+5); soma com AN base mas não acumula com Pele de Árvore. */
  naturalArmorEnhancement?: number;
  deflection: number;
  dodge: number;
  maxDex: number | null;
  bab: number;
  initiativeBonus: number;
  saves: { fort: number; ref: number; will: number };
  speed: number;
  /** Bônus de melhoria terrestre vindo de equipamento (ex.: Botas de Passos Largos +10 pés — não acumula com Passos Longos). */
  equipmentSpeedBonus?: number;
  /** Decomposição do bônus de itens já incluído em jump; ausente em snapshot legado. */
  equipmentJumpBonuses?: import("./spells/self-utility").JumpItemBonusBreakdown;
  attacks: AttackProfile[];
  weaponItemId?: string;
  weaponTwoHanded?: boolean;
  weaponInFlight?: import("./equipment-property-runtime/weapon-v12-throwing").InFlightWeapon;
  weaponThrownEmptyHand?: boolean;
  /** Private local Dancing release: actual empty hand without forbidding ordinary unarmed attacks. */
  weaponDancingEmptyHand?: true;
  spareWeapons?: { itemId: string; attack: AttackProfile; twoHanded: boolean; ready?: boolean }[];
  /** Armas largadas no chão durante a luta. */
  droppedWeapons?: {
    itemId: string;
    attack: AttackProfile;
    twoHanded: boolean;
    position: Position;
    /** Exact physical object that fell from a V12 launch (distinct from normal swap/disarm). */
    throwingInstanceId?: string;
  }[];
  shieldItemId?: string | null;
  wornArmorBonus?: number;
  wornArmorEnhancement?: number;
  wornShieldBonus?: number;
  wornShieldEnhancement?: number;
  wornDeflection?: number;
  spellShieldBonus?: number;
  consumables?: string[];
  usedItems?: string[];
  /** Consumíveis instanciados com cargas (poções, pergaminhos, varinhas, alquímicos). */
  consumableInstances?: CombatConsumable[];
  /** Registro detalhado de cargas consumidas durante o combate para reconciliação pós-luta. */
  usedItemInstances?: { instanceId?: string; itemId: string; chargesSpent: number }[];
  /** Dano temporário em atributos (venenos, Fogo Infernal) — reduz modificadores e pode incapacitar/matar em 0. */
  abilityDamage?: Partial<AbilityScores>;
  /** Dreno permanente de atributos (separado de abilityDamage; Naberius recupera 1/hora, não 1/rodada). */
  abilityDrain?: Partial<AbilityScores>;
  /** Delta de PV atualmente aplicado por variação de modificador de CON (garante recálculo idempotente sem drift). */
  conHpDeltaApplied?: number;
  /** Níveis negativos temporários ativos (SRD 3.5: −1 ataques/TRs/perícias/NC e −5 PV efetivos por nível). */
  negativeLevels?: number;
  /** Fonte não restaurável de penalidade, independente do dreno de energia. */
  weaponPropertyRuntimeVersion?: typeof import("./equipment-property-runtime/weapon-property-state").WEAPON_PROPERTY_RUNTIME_VERSION;
  weaponAlignmentSources?: import("./equipment-property-runtime/weapon-property-state").WeaponAlignmentSource[];
  weaponAlignmentHpDeltaApplied?: number;
  weaponElementCommands?: import("./equipment-property-runtime/weapon-property-state").WeaponElementCommand[];
  /** Delta de PV atualmente aplicado por níveis negativos (garante recálculo idempotente sem drift). */
  negativeLevelHpDeltaApplied?: number;
  /** Níveis de experiência drenados permanentemente (restauráveis por Restauração / Restauração Maior dentro da janela temporal). */
  drainedLevels?: number;
  /** Dias decorridos desde a perda dos níveis drenados. */
  drainedLevelAgeDays?: number;
  /** Níveis perdidos por morte (não restaurados por Restauração / Restauração Maior). */
  deathLostLevels?: number;
  /** Pontos de CON perdidos por morte (não restaurados por Restauração / Restauração Maior). */
  deathLostCon?: number;
  /** Conjuração multi-rodada em andamento (ex.: Restauração Menor 3 rodadas, Quebrar Encantamento 10 rodadas). */
  pendingSpellCast?: PendingSpellCast;
  /** Criatura sem valor de Constituição (constructos, mortos-vivos, Adepto da Estrela Verde 10) — bloqueia custos de CON. */
  hasNoConScore?: boolean;
  /** Imunidade explícita a dano de atributo — bloqueia custos voluntários de dano de CON (Fiendish Codex II). */
  immuneToAbilityDamage?: boolean;
  /** Múltiplas entradas de Redução de Dano (ex.: RD 2/ferro frio e RD 1/adamantina — nunca somadas). */
  damageReductions?: DamageReductionEntry[];
  /** Imunidades/proteções de equipamento e classe (Movimentação Livre, Soulfire, Sol Dourado, Olho da Tempestade). */
  freedomOfMovement?: boolean;
  deathAndNegativeEnergyImmune?: boolean;
  blindnessImmune?: boolean;
  fearAuraSuppressRadiusFeet?: number;
  fortificationPercent?: number;
  /** Falha arcana de equipamento ativo (% para invocações/magias com componente gestual). */
  arcaneSpellFailurePercent?: number;
  /** Falha arcana específica aplicável a invocações de Bruxo (ignora armadura leve; mantém escudo/média/pesada e política da Pele Ectoplásmica). */
  warlockInvocationAsfPercent?: number;
  /** Metadados de Bruxo, Invocações, Hellfire Warlock, Pactuante e Adepto da Estrela Verde. */
  warlockClassLevel?: number;
  effectiveInvokingLevel?: number;
  invocationCasterLevel?: number;
  warlockInvocations?: string[];
  eldritchBlastDice?: number;
  fiendishResilienceRemaining?: number;
  fiendishResilienceRounds?: number;
  fiendishResilienceHeal?: number;
  /** Glaive Mística ativa até o início do próximo turno do Bruxo (ameaça 3 m e permite AoO de toque). */
  eldritchGlaiveActive?: {
    reachFeet: number;
    essenceId?: string;
    hellfireOnAoo?: boolean;
  };
  hellfireWarlockLevel?: number;
  hellfireInfusionRemaining?: number;
  hellfireShieldArmed?: boolean;
  /** Política explícita do Mestre para custo de CON do Fogo Infernal com Glaive (padrão: per-activation). */
  hellfireGlaiveCostPolicy?: "per-activation" | "per-attack";
  /** Ação imediata/rápida já gasta no ciclo atual (Escudo Infernal consome ação rápida do próximo turno). */
  usedSwiftAction?: boolean;
  usedImmediateAction?: boolean;
  /** Estado de Pactuante em combate (snapshot isolado). */
  binderLevel?: number;
  boundVestiges?: BoundVestigePact[];
  /** Última rodada em que Naberius curou dano de atributo (impede cura dupla em reload/skip/múltiplas ações). */
  naberiusLastHealedRound?: number;
  /** Nível de Adepto da Estrela Verde para Unnatural Metabolism / Fortification / Emerald Perfection. */
  greenStarAdeptLevel?: number;
  /** Nível e capacidades de Contemplativo (Complete Divine, pp. 30–32). */
  contemplativeLevel?: number;
  /** Imunidade a doenças naturais e mágicas (ex.: Saúde Divina do Contemplativo nv 1). */
  diseaseImmune?: boolean;
  /** Imunidade a venenos de todos os tipos (ex.: Corpo Divino do Contemplativo nv 5). */
  poisonImmune?: boolean;
  /** Mente Escorregadia (Contemplativo nv 2): 1 nova resistência 1 rodada após falhar contra encantamento. */
  slipperyMind?: boolean;
  /** Reserva diária de Plenitude Divina (Contemplativo nv 3: 4 × níveis de Contemplativo PV/dia, somente cura própria). */
  divineWholenessRemaining?: number;
  divineWholenessMax?: number;
  /** Corpo Eterno (Contemplativo nv 9): sem futuras penalidades de idade ou envelhecimento mágico (ficha/mesa). */
  eternalBody?: boolean;
  /** Pontos de vida temporários (Ajuda, Toque Vampírico, etc.), absorvidos antes dos PV reais. */
  tempHp?: number;
  /** Reservas por fonte e ordem de aquisicao; legado sem origem continua seguro. */
  tempHpSources?: TemporaryHpSource[];
  /** Imunidades, vulnerabilidades (+50%) e resistências elementais (Fase 5). */
  damageImmunities?: DamageType[];
  damageVulnerabilities?: DamageType[];
  damageResistances?: Partial<Record<DamageType, number>>;
  /** Rodada até a qual Regeneração está suprimida por fogo/ácido. */
  regenSuppressedUntilRound?: number;
  /** ID da criatura que engolfou este combatente (ex.: Cubo Gelatinoso). */
  engulfedById?: string;
  burning?: number;
  position: Position;
  /** Direção visual em graus. 0 olha para +Y do mapa. */
  facing?: number;
  conditions: Condition[];
  feats: string[];
  divineMetamagicFeatId?: string;
  /** Nível de expulsão real, distinto de nível de personagem/conjurador. */
  turnUndeadLevel?: number;
  turnUndeadMode?: import("./turn-undead").TurningMode;
  /** Conversão clerical explícita de cura (não usa domínio/Anyspell); somente superfícies homologadas. */
  clericCureConversionEnabled?: boolean;
  /** Conversão clerical explícita de infligir (exclusiva de Clérigo que repreende mortos-vivos, não Bondoso). */
  clericInflictConversionEnabled?: boolean;
  turnUndeadReligionBonus?: number;
  turnUndeadGlory?: boolean;
  turnUndeadHasHolySymbol?: boolean;
  turnUndeadMax?: number;
  turnUndeadRemaining?: number;
  turnUndeadSpent?: number;
  /** Limite suplementar do Domínio do Sol/Servo Radiante: cada uso também custa uma expulsão normal. */
  greaterTurningMax?: number;
  greaterTurningRemaining?: number;
  greaterTurningSpent?: number;
  sneakAttackDice: number;
  spells: PreparedSpell[];
  spellSlots: SpellSlotState[];
  casterLevel: number;
  /** Preparadas gastam a carga da magia; espontâneas gastam o espaço do nível. */
  spellcasting: "prepared" | "spontaneous" | "none";
  spellAbility: Ability;
  abilityBonus?: Partial<AbilityScores>;
  /** Tipo de criatura, como no livro: Humanoid, Undead, Animal. */
  creatureType?: string;
  level: number;
  favoredEnemy?: string;
  rageRemaining: number;
  rageRounds: number;
  rageHpBonus: number;
  smiteRemaining: number;
  smiteArmed: boolean;
  layOnHands: number;
  uncannyDodge: boolean;
  /** Esquiva Sobrenatural Aprimorada (SRD 3.5): não pode ser flanqueado exceto por Ladino 4+ níveis acima. */
  improvedUncannyDodge?: boolean;
  /** Nível efetivo empilhado das classes de Esquiva Sobrenatural para limiar de flanqueamento. */
  improvedUncannyDodgeLevel?: number;
  /** Nível de Ladino do combatente para superar Esquiva Sobrenatural Aprimorada ao flanquear. */
  rogueLevel?: number;
  /** Sentir Armadilhas: bônus por níveis reais de Ladino e Bárbaro (acumulam). */
  trapSenseBonus?: number;
  intelligence: number;
  cr: number;
  damageReduction: number;
  damageReductionBypass?: string;
  undead: boolean;
  construct: boolean;
  /** Subtipo enxame (SRD 3.5): imune a críticos, precisão e flanqueamento; não ameaça nem flanqueia. */
  swarm?: boolean;
  /** Qualidade especial Amorfo (SRD 3.5): imune a críticos, precisão e flanqueamento. */
  amorphous?: boolean;
  /** Qualidade especial Visão em 360° (SRD 3.5): não pode ser flanqueado. */
  allAroundVision?: boolean;
  /** Qualidade especial explícita de imunidade a críticos (ex.: Fera do Caos). */
  critImmune?: boolean;
  /** Resistência à Magia. Ausente ou 0: sem resistência. */
  spellResistance?: number;
  spellFocusSchool?: string;
  spellPenetration?: number;
  concentration?: number;
  weaponDefendingAllocation?: import("./equipment-property-runtime/weapon-v9-runtime").DefendingAllocation;
  powerAttack?: number;
  combatExpertise?: number;
  cleavesUsed?: number;
  springTargetId?: string;
  aooRemaining: number;
  aooMovementFrom?: string[];
  usedStandard: boolean;
  usedMove: boolean;
  usedFullRound: boolean;
  fiveFootStepUsed: boolean;
  movedThisTurn: boolean;
  movedFeet: number;
  /** Diagonais já percorridas no turno (para alternar 5 / 10 pés entre movimentos em etapas). */
  diagonalsMoved?: number;
  /** Bloqueia o restante do movimento quando uma ação padrão foi feita após já andar (sem Ataque em Movimento). */
  moveLockedAfterStandard?: boolean;
  /** A ação padrão foi consumida como segundo movimento (movimento duplo). */
  standardSpentByMove?: boolean;
  flatFooted: boolean;
  /** Saque combinado com o deslocamento neste turno. */
  drewWeapon?: boolean;
  /** A troca de arma gastou a ação de movimento sem o herói ter andado. */
  swapSpentMove?: boolean;
  /** Estado serializável da sequência de Ataque Total manual/remanescente em andamento neste turno. */
  attackSequence?: CombatAttackSequence;
  /** ID canônico da ficha de monstro (nunca o ID do token). */
  templateId?: string;
  /** Membros naturais curados para ataque total e retenção por membro. */
  naturalSlots?: NaturalSlot[];
  /** Habilidades especiais estruturadas e executáveis da criatura. */
  abilitiesSpec?: AbilitySpec[];
  /** Perfil tático curado da espécie. */
  tacticalProfile?: TacticalProfile;
  /** Bônus racial/especial em testes de Agarrar (ex.: Choker +4 racial). */
  grappleBonus?: number;
  /** Bônus de estabilidade contra Derrubar (quadrúpede +4, anão +4). */
  tripStabilityBonus?: number;
  /** Modificador real de Arte da Fuga (graduação + DES + penalidade de armadura + talentos). */
  escapeArtist?: number;
  /** Modificador real de Escalar da ficha (graduação + FOR base + raça + item + talento + penalidade armadura/escudo). */
  climb?: number;
  /** Saltar da ficha, sem modificador de velocidade; ranks distinguem pouso destreinado. */
  jump?: number;
  jumpRanks?: number;
  /** Deslocamento de escalada natural em pés (ex.: aranha, choker — V2). */
  climbSpeed?: number;
  /** Substituição explícita de capacidade de escalar arestas verticais (default: PCs/humanoides/climbSpeed). */
  canClimb?: boolean;
  /** Deslocamento de voo natural/da forma atual em pés inteiros (ex.: Dragão 150, Águia 80). */
  flySpeed?: number;
  /** Categoria de manobrabilidade SRD 3.5 associada ao `flySpeed`. */
  flyManeuverability?: FlightManeuverability;
  /** Fontes adicionais estruturadas de voo (itens, habilidades raciais/de classe, concessão GM). */
  flightCapabilities?: FlightCapability[];
  /** Estado autoritativo de voo e altitude discreta. Ausente = criatura no solo. */
  flight?: CombatantFlightState;
  /** Penalidade de armadura e escudo ativa. */
  armorCheckPenalty?: number;
  /** Penalidade de falta de proficiência com armadura/barda aplicada às jogadas de ataque (<= 0). */
  nonproficientArmorAttackPenalty?: number;
  /** Criatura incorpórea: imune a agarrar/derrubar físicos comuns. */
  incorporeal?: boolean;
  /** Estado de usos/recarga por habilidade. */
  abilityState?: Record<string, { usesRemaining?: number; cooldownUntilRound?: number }>;
  /** Ações padrão extras por rodada (ex.: Rapidez do Choker). */
  extraStandardPerRound?: number;
  extraStandardRemaining?: number;
  /** Metadados da ficha para traços raciais, Evasão e detalhamento de resistências (checks-v3). */
  raceId?: string;
  classId?: string;
  armorCategory?: ArmorCategory;
  saveParts?: Record<SaveType, RollModifier[]>;
  heal?: number;
  evasion?: boolean;
  improvedEvasion?: boolean;
  /** Efeitos duradouros com contagem de rodadas e origem (ex.: paralisia de Carniçal). */
  activeEffects?: ActiveEffect[];
  /** Preparações individuais identificáveis por progressão, círculo e domínio (aditivo). */
  preparedEntries?: CombatPreparedSpellEntry[];
  /** Progressões de conjuração efetivas (suporte a multiclasse e classes de prestígio). */
  casterProgressions?: CombatCasterProgressionSnapshot[];
  /** Tendência e divindade do combatente para restrições de descritores divinos. */
  alignment?: Alignment;
  deityId?: string;
  /** Equipamento fundido em forma alternativa (ex.: Forma Selvagem): desativa artefatos sensíveis. */
  meldedEquipment?: boolean;
  equipmentProfile?: CombatantEquipmentProfile;
  wildShapeEquipmentState?: WildShapeEquipmentState;
  naturalAttackEnhancement?: number;
  /** Snapshot autoritativo de poderes de artefatos de campanha portados pelo combatente. */
  artifactPowers?: CombatantArtifactPowerSnapshot[];
}

export interface ArenaMap {
  width: number;
  height: number;
  walls: string[];
  /** Células em walls que bloqueiam movimento mas NÃO bloqueiam visão/luz (ex.: fogueira, barril baixo). */
  transparentWalls?: string[];
  /** Override explícito das células opacas à visão/luz (quando distinto de walls). */
  visionWalls?: string[];
  background?: string;
  scenarioName?: string;
  /** Geometria vertical opt-in versionada. Ausente em mapas planos legados. */
  terrainLayout?: TerrainLayout;
  /** Teto explícito opcional do mapa em pés inteiros (ex.: interior 20 pés, arena aberta 120 pés). */
  ceilingFeet?: number;
}

export type AooMode = "auto" | "prompt";

export interface PendingAoo {
  reactorId: string;
  moverId: string;
  from: Position;
  fromElevationFeet?: number;
  reason: string;
  remainingPath: Position[];
  remainingFlightPath?: Position3D[];
  remainingReactorIds: string[];
  interrupted: CombatAction;
  moveOpts: { withdraw?: boolean; step?: boolean; charge?: boolean; fly?: boolean };
  skipProvoke?: boolean;
  /** Autoridade interna: ingresso externo com retomada de essencia validada; nunca definido pelo cliente. */
  warlockEssencePauseAllowed?: true;
  /** PV do iniciador antes do AoO, para cancelar grapple-start caso sofra dano. */
  initiatorHpBefore?: number;
  /** Baseline privado para contar tambem PV temporarios e dano nao letal. */
  initiatorDamageBaseline?: {tempHp:number;nonlethal:number};
}

export interface LastMove {
  actorId: string;
  /** Movimento normal comprovado neste turno, somente layouts de salto horizontal. */
  runUpTurn?: string;
  path: Position[];
  flightPath?: Position3D[];
  tag?: string;
}

export interface PendingHellfireShield {
  defenderId: string;
  attackerId: string;
  /** Projection-only receipt: permits decline but exposes no hidden attacker. */
  attackerUnperceived?: boolean;
  triggerReason: string;
  saveDc: number;
  damageDice: string;
  conCost: 1;
}

/** Visible witnesses of a positional flanking bonus. Derived from a viewer projection;
 * never a combat action, persisted rule, or source of attack modifiers. */
export interface FlankingHint {
  targetId: string;
  attackerId: string;
  allyId: string;
}

export interface CombatState {
  /** Private Mesa host drain marker; never projected to viewers. */
  privateSpellStorageDrainMarker?:true;
  seed: number;
  rngState: number;
  round: number;
  turnIndex: number;
  initiative: { id: string; total: number; dex: number; bonus?: number; natural?: number; tieBreakerRoll?: number }[];
  combatants: Combatant[];
  /** Visual-only safe hints for redacted combatants. Recomputed on every projection. */
  flankingHints?: FlankingHint[];
  map: ArenaMap;
  log: CombatEvent[];
  status: "active" | "party_won" | "party_lost";
  actionLog: CombatAction[];
  pendingAoo?: PendingAoo;
  pendingHellfireShield?: PendingHellfireShield;
  /** Estado serializável e idempotente das rolagens interativas pendentes (P0–P4). */
  interactiveRolls?: import("./interactive-rolls/types").InteractiveRollsState;
  lastMove?: LastMove;
  /** Versão das regras fixada no início do combate. Ausente em saves antigos => legacy-v1. */
  rulesVersion?: CombatRuleVersion;
  /** Revisão do catálogo curado de habilidades/táticas fixada no início do encontro. */
  catalogRevision?: string;
  /** Versão da alocação de Sono: ausente mantém o algoritmo de snapshots antigos. */
  sleepAllocationVersion?: "srd-hd-v1" | "srd-hd-wake-v2";
  /** Only new battles opt in; absence preserves historical replay. */
  transformationAbilityVersion?: "srd-ex-trigger-v1";
  /** Dificuldade tática opcional para modulação da IA (sem alterar dados). */
  aiDifficulty?: AiDifficulty;
  /** Relações ativas de agarrar/adesão. Fonte única da verdade para condição grappled. */
  holds?: Hold[];
  /** Contador monotônico determinístico para IDs de vínculo. */
  nextHoldSeq?: number;
  /** Política de encerramento: "auto" (padrão Arena/História) ou "manual-gm" (Mestre encerra). */
  endPolicy?: "auto" | "manual-gm";
  /** Regra opcional DVinte de impacto de criaturas em queda, fixada ao iniciar o combate. */
  fallImpactEnabled?: true;
  /** Zonas ativas no grid (ex.: terreno difícil de Tempestade Glacial, zona de Teia). */
  zones?: CombatZone[];
  /** Optional host-only lifecycle ledger; absent on legacy saves. Strip before every viewer projection. */
  temporarySummonsHost?: import("./spells/p3b-summoning/state-types").TemporarySummonStateV1;
  /** Garantias explícitas de persistência do host para Armadura da Forma Dracônica (ausente = fail-closed). */
  dragonshapePersistence?: import("./armor-dragonshape/types").DragonshapePersistenceCapabilities;
  /** Relógio autoritativo de jogo (`restEpoch`, `day`, `elapsedSeconds`) para o ledger da Armadura da Forma Dracônica. */
  dragonshapeClock?: import("./armor-dragonshape/types").DragonshapeGameClockSnapshot;
  /** Explicit host-provided durable day ledger; never initialized by combat entry. */
  weaponThrowingPractice?: true;
  /** Server-owned scope for a fresh Arena Sandbox PvE stage, not a local practice flag. */
  weaponThrowingArena?: import("./equipment-property-runtime/weapon-v12-throwing").ArenaThrowingScope;
  /** Only fresh isolated local training encounters; never carried across encounters. */
  fleshrakerPoisonPractice?: true;
  /** First opposed trip of MM III Bote, in newly created isolated practice only. */
  fleshrakerPounceTripPractice?: true;
  /** Server-authoritative fresh Story main encounter, P1A only. */
  fleshrakerStoryTrip?: true;
  /** DTO-only visible overlap geometry; never admissible to applyAction. */
  fleshrakerOverlapView?: import("./combat/fleshraker-overlap-view").FleshrakerOverlapView[];
  /** Fresh isolated local P1B host only; never copied into public combat payloads. */
  fleshrakerPounceGrapplePractice?: true;
  fleshrakerPinnedRakePractice?: true;
  fleshrakerPounceGrappleLedger?: import("./combat/fleshraker-pounce-grapple-private").PounceGrappleLedger;
  /** Local isolated journal only; never initialized or accepted by server modes. */
  localDancingPractice?: import("../game/local-dancing-practice").LocalDancingPracticeHost;
  /** Local-only explicit Hellfire training resource/custody journal. */
  localHellfireWandPractice?: import("../game/local-hellfire-wand-host").LocalHellfireWandPracticeHost;
  roundItemContext?: import("./equipment-property-runtime/major-cloak-runtime").RoundItemCombatContext;
  /** Host opt-in only; no general UI/API ingress until daily/transfer QA. */
  alignWeaponPilot?: true;
  /** Server-owned run id: separates the host from local training. */
  alignWeaponMesaRunId?:string;
  /** Authoritative per-actor effect bindings, including verified carry. */
  alignWeaponMesaVerifiedEffects?:Record<string,string[]>;
  alignWeaponLocalRunId?: string;
  alignWeaponLocalEligibleEntries?: Record<string,string[]>;
  /** Settlement replay guard for host-only Enlarge Person lifecycle. */
  enlargePersonSettlementReceipts?: string[];
  enlargeSelfStartedIds?: string[];
}

export type GearKey =
  | "head"
  | "eyes"
  | "neck"
  | "shoulders"
  | "body"
  | "torso"
  | "arms"
  | "hands"
  | "ring1"
  | "ring2"
  | "waist"
  | "feet";

export type EquipSlot = "weapon" | "weapon2" | "armor" | "shield" | GearKey;

export interface StageReward {
  stage: number;
  xpEach: number;
  items: Record<string, string[]>;
}

export interface ClassLevelEntry {
  classId: string;
  level: number;
  /** Para classes de prestígio que avançam "+1 nível de classe conjuradora existente". */
  advancesClassId?: string;
}

export interface GrimoireSpellSnapshot {
  id: string;
  namePt: string;
  nameEn: string;
  school: string;
  circle: number;
  support: "automated" | "partial" | "manual" | "reference";
  summaryPt: string;
  castingTimePt: string;
  rangeTextPt: string;
  saveTextPt: string;
  srTextPt: string;
}

export interface PreparedMetamagicTag {
  spellId: string;
  featId: import("./spells/metamagic").DurationMetamagicFeat;
  nativeCircle: number;
}

export interface PreparedDomainMetamagicTag extends PreparedMetamagicTag {
  domainId:string;
}

export interface CharacterGrimoire {
  /** Magias inscritas no grimório (Mago). */
  spellbook?: string[];
  /** Magias conhecidas (Feiticeiro, Bardo e conjuradores espontâneos). */
  knownSpells?: string[];
  /** Magias preparadas por círculo ("0".."9") para conjuradores preparados (Mago, Clérigo, Druida, Paladino, Ranger). */
  preparedSpells?: Record<string, string[]>;
  /** Metamagia convencional por ocorrência, alinhada ao array de preparedSpells. */
  preparedMetamagic?: Record<string, (PreparedMetamagicTag | null)[]>;
  /** Magias preparadas especificamente em espaços reservados de domínio por círculo ("1".."9" ou "cleric:1".."cleric:9"). */
  domainPreparedSpells?: Record<string, string>;
  /** Preparo convencional no unico espaco reservado de dominio do circulo. */
  domainPreparedMetamagic?: Record<string, PreparedDomainMetamagicTag>;
  /** Preparos arcanos ativos via Anyspell / Anyspell Maior (substituição atômica do slot de domínio, sem aprender a magia). */
  anyspellPreparations?: Record<string, AnyspellPreparationMeta>;
  /** Snapshots leves certificados pelo servidor (evita empacotar 608 magias no bundle cliente). */
  spellSnapshots?: Record<string, GrimoireSpellSnapshot>;
  /** Revisão monotônica do grimório. */
  revision?: number;
}

export interface CharacterBuild {
  id: string;
  name: string;
  raceId: string;
  classId: string;
  level: number;
  /** Pilha de classes para multiclasse e classes de prestígio (aditivo e retrocompatível com classId/level). */
  classes?: ClassLevelEntry[];
  /** Divindade patrona escolhida (ID do catálogo PHB 3.5 ou "cause" para Clérigo devotado a uma causa/ideal). Ausente em fichas antigas ou sem religião. */
  deityId?: string;
  /** Domínios escolhidos (Clérigo — até 2 domínios SRD 3.5, ex.: ["domain:fire", "domain:healing"]). */
  domains?: string[];
  /** Grimório completo 0º–9º círculo (todas as 608 magias SRD 3.5). */
  grimoire?: CharacterGrimoire;
  alignment: Alignment;
  /** Orçamento de compra de pontos por nível de campanha (15, 22, 25, 28 ou 32). Ausente nas fichas antigas (= 25). */
  pointBuyBudget?: PointBuyBudget;
  /** Método de geração dos atributos base: compra de pontos (padrão) ou rolagem 4d6 descarta menor. */
  abilityMethod?: AbilityGenerationMethod;
  /** Registro das 6 rolagens 4d6 quando abilityMethod === "rolled-4d6". */
  rolledAbilityPool?: RolledAbilityPool;
  baseScores: AbilityScores;
  skillRanks: Record<string, number>;
  feats: string[];
  weaponId: string;
  /** Arma na bainha. Ausente nas fichas antigas. */
  secondaryWeaponId?: string | null;
  armorId: string | null;
  shieldId: string | null;
  spells: string[];
  xp: number;
  ownerId?: string;
  /** Nome de exibição do jogador dono da ficha (preenchido pelo servidor a partir da conta). */
  ownerName?: string;
  tokenId?: string;
  /** Características físicas e biográficas do personagem (idade, gênero, altura, peso, olhos, cabelo, pele, história). */
  profile?: CharacterPhysicalProfile;
  /** Retrato 2D do personagem (galeria DVinte, upload customizado no R2 ou captura da miniatura 3D). */
  portrait?: CharacterPortrait;
  bag?: string[];
  gear?: Partial<Record<GearKey, string>>;
  weaponFocusId?: string;
  /** Escola escolhida para Foco em Magia. */
  spellFocusSchool?: string;
  /** Escola especialista de Mago (opcional, aditivo). */
  wizardSpecialtySchool?: string;
  /** Escolas proibidas de Mago especialista (opcional, aditivo — bloqueia preparo/inscrição nessas escolas). */
  wizardProhibitedSchools?: string[];
  /** Perícia escolhida para Foco em Perícia. */
  skillFocusId?: string;
  /** Talento metamágico escolhido para Metamagia Divina. */
  divineMetamagicFeatId?: string;
  favoredEnemy?: string;
  /** Troco da criação ou saldo atual, em peças de cobre. Ausente nas fichas antigas. */
  goldCp?: number;
  /** Aumentos de atributo ganhos nos níveis 4, 8, 12, 16 e 20. */
  levelScores?: Partial<AbilityScores>;
  /** Instâncias individuais de inventário (cargas, composição, preço pago, snapshot resolvido). Aditivo e retrocompatível. */
  inventoryInstances?: InventoryItemInstance[];
  /** Fecho Selvagem: vínculo 1:1 entre instâncias, validado no contexto da ficha. */
  wildingClaspBindings?: WildingClaspBinding[];
  /** Ledger diário por instância da Armadura da Forma Dracônica (preservado em snapshots/transfers). */
  armorDragonshapeCharges?: import("./armor-dragonshape/types").ArmorDragonshapeDailyChargeLedger;
  /** Formas ou cores dracônicas familiares registradas na ficha. */
  familiarDragonFormIds?: string[];
  familiarDragonColors?: import("./armor-dragonshape/types").DragonshapeColor[];
  /** Revisão monotônica da economia para proteção contra corrida (optimistic locking). */
  shopRevision?: number;
  /** Chaves de idempotência já aplicadas (buffer circular no servidor). */
  processedEconomyKeys?: string[];
  /** Histórico de transações econômicas (compra, venda, consumo, ajuste do mestre). */
  economyLog?: EconomyLedgerEntry[];
  /** Versão das regras do compêndio fixada para esta ficha. */
  rulesVersion?: string;
  /** Idiomas conhecidos (ex.: ["common", "infernal"]). */
  languages?: string[];
  /** Invocações conhecidas do Bruxo (IDs validados do catálogo de invocações). */
  warlockInvocations?: string[];
  /** Estado de pactos do Pactuante (vestígios vinculados / candidato pendente). */
  binderState?: CharacterBinderState;
  /** Rituais/aprovações especiais reconhecidas pelo Mestre (ex.: "starmetal-infusion" para Adepto da Estrela Verde). */
  gmApprovedRituals?: string[];
  /** Itens mágicos slotless (sem ocupar slot corporal, ex.: skin-of-ectoplasmic-armor, tooth-of-dahlver-nar). */
  slotlessGear?: string[];
  /** Política explícita do Mestre para regras controversas de suplementos (opcional). */
  supplementRulings?: {
    /** Se Adepto da Estrela Verde soma NC às invocações de Bruxo (candidato NC 12; default true). */
    gsaAdvancesWarlockCasterLevel?: boolean;
    /** Se Pele de Armadura Ectoplásmica sofre 25% de falha arcana em invocações de Bruxo (default true). */
    ectoplasmicSkinAsfAppliesToWarlock?: boolean;
    /** Custo de CON do Fogo Infernal em Glaive Mística (por ativação completa vs por ataque individual). */
    hellfireGlaiveCostPolicy?: "per-activation" | "per-attack";
  };
  /** Auditoria explícita de importação legada autorizada pelo Mestre (nunca mutável por jogador). */
  legacyImport?: LegacyImportAudit;
}
