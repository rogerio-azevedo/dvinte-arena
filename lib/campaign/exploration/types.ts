import type { CheckOutcome, RollModifier, SaveType } from "@/lib/rules/types";
import type { PendingRollRequest } from "@/lib/rules/interactive-rolls/types";
import type { CampaignDifficulty } from "../types";

export const EXPLORATION_VERSION = 1 as const;

export const EXPLORATION_SKILLS = [
  "search",
  "spot",
  "listen",
  "knowledge",
  "spellcraft",
  "disable-device",
  "open-lock",
  "bluff",
  "diplomacy",
  "intimidate",
  "sense-motive",
] as const;

export type ExplorationSkill = (typeof EXPLORATION_SKILLS)[number];

export type ExplorationCategory = "exploration" | "social" | "interaction";

export type ExplorationEffect =
  | {
      kind: "discovery";
      eventId: string;
      journalTitle: string;
      text: string;
    }
  | {
      kind: "hint";
      clueId: string;
      journalTitle: string;
      text: string;
    }
  | {
      kind: "avoid-optional-encounter";
      encounterId: string;
      eventId: string;
      journalTitle: string;
      text: string;
      confirmLabel: string;
    }
  | {
      kind: "proceed-optional-encounter";
      encounterId: string;
      eventId: string;
      journalTitle: string;
      text: string;
      confirmLabel: string;
    }
  | {
      kind: "none";
      text: string;
    };

export type ExplorationCheckSpec =
  | {
      kind: "dc";
      base: number;
      revealBefore?: boolean;
      adaptationNote?: string;
    }
  | {
      kind: "opposed";
      opponentProfileId: string;
      opponentLabel: string;
      opponentBonus: number;
      adaptationNote?: string;
    };

export type ExplorationTrapSpec = {
  id: string;
  name: string;
  damageDice: string;
} & ({
  kind?: "save"; // snapshots/catalog legacy
  save: SaveType;
  dc: number;
  halfOnSave: boolean;
  evasionEligible?: boolean;
  targetScope: "actor" | "party";
} | {
  kind: "attack";
  attackBonus: number;
  attackRange: "melee" | "ranged";
  critRange: number;
  critMultiplier: number;
  damageType: "piercing" | "slashing" | "bludgeoning";
  targetScope: "actor";
});

export interface ExplorationTrapTrigger {
  /** Dispara quando a falha for igual ou superior a esta margem (ex.: Operar Mecanismo falha por 5+). */
  onFailureMargin?: number;
  /** Dispara em qualquer falha. */
  alwaysOnFailure?: boolean;
  trap: ExplorationTrapSpec;
}

export interface ExplorationTrapHeroOutcome {
  characterId: string;
  characterName: string;
  check: CheckOutcome;
  damageDealt: number;
  hpBefore: number;
  hpAfter: number;
  evasionApplied?: "evasion" | "improved-evasion";
  attack?: { hit: boolean; armorClass: number; trapSenseBonus: number; confirmation?: import("@/lib/rules/types").DieRoll; critical: boolean; fortificationRoll?: number };
}

export interface ExplorationTrapResolution {
  trapId: string;
  trapName: string;
  damageDice: string;
  baseDamage: number;
  outcomes: ExplorationTrapHeroOutcome[];
}

export interface ExplorationActionSpec {
  id: string;
  label: string;
  description: string;
  category: ExplorationCategory;
  skillId: ExplorationSkill;
  /** Explicit authored Search check to locate a trap; never a generic Search or Disable Device. */
  trapSearch?: true;
  requiresTrained?: boolean;
  requiresClue?: string;
  check: ExplorationCheckSpec;
  riskText?: string;
  trapTrigger?: ExplorationTrapTrigger;
  onSuccess: ExplorationEffect;
  onFailure: ExplorationEffect;
}

export type ExplorationUnlockCondition =
  | { kind: "story-event"; id: string }
  | { kind: "confirmed-signal"; id: string };

export type ExplorationStageFlag = "optional-encounter-ready";

export interface ExplorationTargetSpec {
  id: string;
  version: typeof EXPLORATION_VERSION;
  chapterId: string;
  stageId: string;
  label: string;
  intro: string;
  kind: "object" | "location" | "npc" | "symbol";
  attemptPolicy: "once-per-hero" | "once-per-party";
  visibility: "public" | "revealed";
  unlockCondition?: ExplorationUnlockCondition;
  requiredStageFlag?: ExplorationStageFlag;
  actions: ExplorationActionSpec[];
}

export interface PerceptionSignalOption {
  id: string;
  label: string;
}

export interface PerceptionSignalCue {
  kind: "visual" | "sound" | "mixed";
  presentationId: string;
  label: string;
  accessibleDescription: string;
}

export interface PerceptionSignalSpec {
  id: string;
  version: typeof EXPLORATION_VERSION;
  chapterId: string;
  stageId: string;
  cue: PerceptionSignalCue;
  confirmation: {
    prompt: string;
    options: PerceptionSignalOption[];
    correctOptionId: string;
    assistedModeAllowed: true;
  };
  eligibleSkills: ExplorationSkill[];
  noticeWindowMs: number;
  answerWindowMs: number;
  targetId: string;
  onMissed: {
    text: string;
  };
}

export interface ExplorationRoll {
  targetId: string;
  targetVersion: typeof EXPLORATION_VERSION;
  actionId: string;
  skillId: ExplorationSkill;
  characterId: string;
  characterName: string;
  seed: number;
  d20: number;
  bonus: number;
  total: number;
  dc: number;
  success: boolean;
  rolledAt: string;
  difficulty: CampaignDifficulty;
  adaptationNote?: string;
  opponentRoll?: number;
  opponentBonus?: number;
  opposedWinner?: "actor" | "target";
  opposedRerolls?: number;
  trapResolution?: ExplorationTrapResolution;
}

export interface ExplorationTargetRoute {
  kind: "avoid" | "encounter";
  encounterId: string;
  eventId: string;
  confirmLabel: string;
  applied: boolean;
  appliedAt?: string;
}

export interface ExplorationTargetRecord {
  targetId: string;
  chapterId: string;
  stageId: string;
  version: typeof EXPLORATION_VERSION;
  dcSnapshot: Record<string, number>;
  rolls: Record<string, ExplorationRoll>;
  resolved: boolean;
  resolvedEventIds: string[];
  route?: ExplorationTargetRoute;
}

export type ObserverSignalStatus =
  | "noticed"
  | "confirmed"
  | "not-confirmed"
  | "expired"
  | "resolved";

export interface ObserverSignalState {
  status: ObserverSignalStatus;
  noticedAt: number;
  answerClosesAt?: number;
  optionOrder?: string[];
  selectedOptionId?: string;
  confirmedAt?: number;
  confirmationMethod?: "choice" | "assisted";
  actorId?: string;
  rollRef?: string;
  outcomeApplied?: boolean;
}

export interface SignalOccurrence {
  occurrenceId: string;
  signalId: string;
  specVersion: typeof EXPLORATION_VERSION;
  chapterId: string;
  stageId: string;
  issuedAt: number;
  noticeClosesAt: number;
  status: "scheduled" | "open" | "closed";
  seed: number;
  sharedEffectApplied?: boolean;
  observers: Record<string, ObserverSignalState>;
}

export interface CampaignExplorationState {
  version: typeof EXPLORATION_VERSION;
  campaignSeed: number;
  targets: Record<string, ExplorationTargetRecord>;
  signals?: Record<string, SignalOccurrence>;
  /** Pedidos pendentes de perícias ativas e testes opostos em exploração (P3 Solo/Coop). */
  pendingRolls?: PendingRollRequest[];
  /** Pedidos de perícias/opostos já resolvidos ou expirados para idempotência e reload. */
  resolvedRolls?: PendingRollRequest[];
  /** Pedidos pendentes de resistência contra armadilhas disparadas em exploração (P3). */
  pendingTrapRolls?: PendingRollRequest[];
  /** Pedidos de armadilhas já resolvidos/expirados para idempotência e reload. */
  resolvedTrapRolls?: PendingRollRequest[];
  /** Estado aditivo das magias utilitárias de exploração R1 (Detectar Magia, Ler Magias, Purificar Alimentos). */
  utilitySpells?: import("./utility-spells-types").ExplorationUtilityState;
}

export interface ExplorationLocation {
  chapterId: string;
  stageId: string;
}

export interface ExplorationActionEligibility {
  actionId: string;
  skillId: ExplorationSkill;
  skillName: string;
  allowed: boolean;
  reason?: string;
  skillTotal?: number;
  ranks?: number;
  classSkill?: boolean;
  skillParts?: RollModifier[];
  dc?: number;
  revealDc: boolean;
}

export interface PublicPerceptionSignalView {
  occurrenceId: string;
  signalId: string;
  cue: PerceptionSignalCue;
  status: SignalOccurrence["status"];
  issuedAt: number;
  noticeClosesAt: number;
  targetId: string;
  assistedModeAllowed: true;
  prompt: string;
  observer?: {
    status: ObserverSignalStatus;
    noticedAt: number;
    answerClosesAt?: number;
    options?: PerceptionSignalOption[];
    selectedOptionId?: string;
    confirmationMethod?: "choice" | "assisted";
    actorId?: string;
    rollRef?: string;
  };
}

export interface ExplorationJournalEntry {
  id: string;
  chapterId: string;
  stageId: string;
  targetId: string;
  targetLabel: string;
  title: string;
  text: string;
  characterId: string;
  characterName: string;
  skillId: ExplorationSkill;
  skillName: string;
  d20: number;
  bonus: number;
  total: number;
  dc: number;
  success: boolean;
  eventId?: string;
  rolledAt: string;
  viaSignal: boolean;
  adaptationNote?: string;
  trapResolution?: ExplorationTrapResolution;
}

export interface ExplorationContextView {
  location: ExplorationLocation | null;
  targets: ExplorationTargetSpec[];
  records: Record<string, ExplorationTargetRecord>;
  pendingRouteTargetId: string | null;
  journal: ExplorationJournalEntry[];
}
