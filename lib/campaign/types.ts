import type { CharacterBuild, CombatState, Position } from "@/lib/rules/types";

export const CAMPAIGN_SAVE_VERSION = 1 as const;
export const CAMPAIGN_STORAGE_KEY = "dvinte.campaign.pilot.v1";

export type CampaignPhase =
  | "overview"
  | "prologue"
  | "chapter_intro"
  | "combat"
  | "chapter_complete";

export type ChapterAvailability = "playable" | "locked";

export interface CampaignSceneMedia {
  videoUrl: string;
  posterUrl: string;
  title: string;
  subtitle: string;
  /** Prosa em português usada como acompanhamento e fallback se o vídeo falhar ou estiver indisponível. */
  prose: string[];
}

export interface CampaignMapSpec {
  width: number;
  height: number;
  walls: string[];
  background: string;
  scenarioName: string;
}

export interface CampaignPilotRewards {
  storyXpEach: number;
  milestoneTitle: string;
  clueItems: string[];
}

export type CampaignEncounterStrategy = "wolves-caravan-ch01";

export interface CampaignEncounterSpec {
  id: string;
  title: string;
  objective: string;
  recommendedLevel: number;
  map: CampaignMapSpec;
  partySpawns: Position[];
  enemySpawns: Position[];
  rosterStrategy: CampaignEncounterStrategy;
  baseSeed: number;
  pilotRewards: CampaignPilotRewards;
}

export interface CampaignVictoryResolution {
  headline: string;
  survivorName: string;
  survivorRole: string;
  survivorQuote: string;
  prose: string[];
  nextHook: string;
  nextChapterId: string;
}

export interface CampaignDefeatResolution {
  headline: string;
  prose: string[];
}

export interface CampaignChapter {
  id: string;
  number: number;
  slug: string;
  title: string;
  location: string;
  recommendedLevel: number;
  summary: string;
  status: ChapterAvailability;
  lockReason?: string;
  posterUrl?: string;
  introScene?: CampaignSceneMedia;
  encounter?: CampaignEncounterSpec;
  victoryResolution?: CampaignVictoryResolution;
  defeatResolution?: CampaignDefeatResolution;
}

export interface CampaignDefinition {
  id: "valdoria";
  title: string;
  subtitle: string;
  tagline: string;
  coverUrl: string;
  loreSummary: string[];
  prologue: CampaignSceneMedia;
  chapters: CampaignChapter[];
}

export interface CampaignRewardLedgerEntry {
  chapterId: string;
  grantedAt: string;
  storyXpEach: number;
  milestoneTitle: string;
  clueItems: string[];
}

export interface CampaignCheckpoint {
  chapterId: string;
  partySnapshot: CharacterBuild[];
  attempt: number;
  savedAt: string;
}

export interface CampaignEncounterSummary {
  chapterId: string;
  status: "party_won" | "party_lost";
  rounds: number;
  defeatedEnemies: string[];
  rewardNewlyGranted: boolean;
}

export interface CampaignSaveV1 {
  schemaVersion: typeof CAMPAIGN_SAVE_VERSION;
  mode: "local-pilot";
  campaignId: CampaignDefinition["id"];
  revision: number;
  updatedAt: string;
  phase: CampaignPhase;
  activeChapterId: string;
  prologueCompleted: boolean;
  party: CharacterBuild[];
  completedChapterIds: string[];
  /** Registro idempotente de recompensas por capítulo: impede duplicação em reloads ou repetições. */
  claimedRewards: Record<string, CampaignRewardLedgerEntry>;
  checkpoint: CampaignCheckpoint | null;
  activeCombat: CombatState | null;
  chapterAttempts: Record<string, number>;
  lastEncounterSummary: CampaignEncounterSummary | null;
}

export interface CampaignSaveLoadResult {
  save: CampaignSaveV1;
  source: "fresh" | "restored" | "recovered";
  warning?: string;
}
