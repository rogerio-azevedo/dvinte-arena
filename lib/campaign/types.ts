import type { AnimalCompanionRecord } from "@/lib/rules/companions";
import type { CharacterBuild, CombatState, CombatZone, HeroVitals, Position, TerrainLayout } from "@/lib/rules/types";
import type { AmbientLightLevel, FogVisionMode, LightSource, SessionVisionState } from "@/lib/rules/vision";

export const CAMPAIGN_SAVE_VERSION = 1 as const;
export const CAMPAIGN_STORAGE_KEY = "dvinte.campaign.pilot.v1";

export type CampaignPhase =
  | "overview"
  | "prologue"
  | "chapter_intro"
  | "chapter_scene"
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

export interface CampaignInitialZone {
  id: string;
  kind: CombatZone["kind"];
  cells: string[];
  label?: string;
}

export interface CampaignMapSpec {
  width: number;
  height: number;
  walls: string[];
  /** Obstáculos baixos que bloqueiam movimento mas não bloqueiam luz ou visão (ex.: carroça, caixas, escombros). */
  transparentWalls?: string[];
  /** Override explícito das células opacas à visão/luz (quando distinto de walls \ transparentWalls). */
  visionWalls?: string[];
  /** Geometria vertical opt-in (plataformas, rampas, escalada e sólidos). */
  terrainLayout?: TerrainLayout;
  /** Teto explícito opcional do mapa em pés inteiros. */
  ceilingFeet?: number;
  /** Zonas iniciais de terreno difícil / teia aplicáveis ao iniciar o combate. */
  initialZones?: CampaignInitialZone[];
  background: string;
  scenarioName: string;
}

export interface CampaignEncounterVisionConfig {
  enabled: boolean;
  mode: FogVisionMode;
  ambientLight: AmbientLightLevel;
  lightSources: LightSource[];
  enforceConcealment?: boolean;
}

export interface CampaignPilotRewards {
  storyXpEach: number;
  appliedXpEach?: number;
  milestoneTitle: string;
  clueItems: string[];
}

export type CampaignEncounterStrategy =
  | "wolves-caravan-ch01"
  | "goblins-mill-ambush"
  | "goblins-mill-rescue"
  | "hobgoblin-mill-boss"
  | "kobolds-copper-patrol"
  | "kobolds-copper-ronda"
  | "kobolds-copper-guardian"
  | "undead-crypt-skeletons"
  | "undead-crypt-ghouls"
  | "orcs-bridge-camp"
  | "orcs-bridge-gallery"
  | "orcs-bridge-blockade"
  | "orcs-bridge-captain"
  | "spiders-forest-scouts"
  | "spiders-forest-rescue"
  | "spiders-forest-predator"
  | "bats-gorge-swarm"
  | "gargoyles-gorge-sentinels"
  | "orcs-tower-courtyard"
  | "ogre-tower-boss"
  | "oozes-aqueduct-ochre"
  | "oozes-aqueduct-cube"
  | "undead-city-gate"
  | "undead-city-spectres"
  | "constructs-bell-bronze"
  | "boss-bell-sineiro"
  | "undead-abyss-shades"
  | "boss-abyss-guardian";

export interface CampaignEncounterSpec {
  id: string;
  title: string;
  objective: string;
  recommendedLevel: number;
  map: CampaignMapSpec;
  /** Extensão opcional de Cloud of War / iluminação por encontro (default off em Cap. 1–4 e Arena). */
  vision?: CampaignEncounterVisionConfig;
  partySpawns: Position[];
  /** Formações alternativas de entrada desbloqueadas por decisões/eventos táticos prévios. */
  partySpawnsByEvent?: Record<string, Position[]>;
  enemySpawns: Position[];
  /** Altitude inicial opcional (em pés) para inimigos com deslocamento de voo válido. */
  enemyInitialElevationFeet?: number[];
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
  /** Coordenadas percentuais (0..100) do marco no mapa geral de Valdória. */
  mapCoords?: { x: number; y: number };
  recommendedLevel: number;
  summary: string;
  status: ChapterAvailability;
  lockReason?: string;
  posterUrl?: string;
  introScene?: CampaignSceneMedia;
  encounter?: CampaignEncounterSpec;
  journey?: CampaignJourneyDefinition;
  victoryResolution?: CampaignVictoryResolution;
  defeatResolution?: CampaignDefeatResolution;
}

interface CampaignStageBase {
  id: string;
  title: string;
  prose: string[];
  posterUrl?: string;
  /** Optional film; the stage prose and navigation remain authoritative if unavailable. */
  videoUrl?: string;
  /** Only present this cinematic if its narrative event actually happened. */
  videoRequiresEvent?: string;
  videoPosterUrl?: string;
}
export interface CampaignNarrativeStage extends CampaignStageBase {
  kind: "scene";
  nextStageId: string;
  event?: string;
}
export interface CampaignChoiceStage extends CampaignStageBase {
  kind: "choice";
  options: {
    id: string;
    label: string;
    description?: string;
    /** Ilustração 16:9 opcional para representar visualmente este caminho/bifurcação. */
    imageUrl?: string;
    /** Etiqueta curta opcional (ex.: "Subterrâneo · Escuridão total"). */
    routeBadge?: string;
    nextStageId: string;
    event?: string;
    /** Item mundano emprestado (ex.: tocha de Brena) persistido na mochila somente se nenhum herói carregar luz. */
    lendLightIfNone?: { itemId: "torch"; event?: string };
  }[];
}
export interface CampaignEncounterStage extends CampaignStageBase {
  kind: "encounter";
  encounter: CampaignEncounterSpec;
  nextStageId: string;
  victoryText: string;
  defeatText: string;
  victoryEvent?: string;
  optional?: { skipToStageId: string; event: string };
  lootStage: number;
}
export interface CampaignCampStage extends CampaignStageBase {
  kind: "camp";
  encounter: CampaignEncounterSpec;
  nextStageId: string;
  lootStage: number;
  victoryText: string;
  defeatText: string;
  victoryEvent: string;
  avoidEvent: string;
  alertedEvent: string;
  ambushedEvent: string;
}
export interface CampaignEndingStage extends CampaignStageBase {
  kind: "ending";
}
export type CampaignStage =
  | CampaignNarrativeStage
  | CampaignChoiceStage
  | CampaignEncounterStage
  | CampaignCampStage
  | CampaignEndingStage;
export interface CampaignJourneyDefinition {
  firstStageId: string;
  stages: CampaignStage[];
  requiredEncounterIds: string[];
}
export interface CampaignEncounterReward {
  encounterId: string;
  grantedAt: string;
  xpEach: number;
  itemsByHero: Record<string, string[]>;
  usedItemsByHero: Record<string, string[]>;
}
export interface CampaignJourneyProgress {
  chapterId: string;
  stageId: string;
  completed: boolean;
  completedStageIds: string[];
  choices: Record<string, string>;
  events: string[];
  encounterAttempts: Record<string, number>;
  rewards: Record<string, CampaignEncounterReward>;
}

export interface CampaignDefinition {
  id: "valdoria";
  title: string;
  subtitle: string;
  tagline: string;
  coverUrl: string;
  worldMapUrl?: string;
  loreSummary: string[];
  prologue: CampaignSceneMedia;
  chapters: CampaignChapter[];
}

export interface CampaignRewardLedgerEntry {
  chapterId: string;
  grantedAt: string;
  storyXpEach: number;
  appliedXpEach?: number;
  milestoneTitle: string;
  clueItems: string[];
}

export interface CampaignCheckpoint {
  chapterId: string;
  partySnapshot: CharacterBuild[];
  /** PV e condições carregados antes do encontro para restaurar em caso de retry. */
  partyVitalsSnapshot?: Record<string, HeroVitals>;
  /** Snapshot dos companheiros antes do encontro para restaurar em caso de retry (sem ressuscitar mortos). */
  companionsSnapshot?: AnimalCompanionRecord[];
  /** Snapshot dos metadados de morte/retorno antes do encontro para retry consistente. */
  companionReturnStateSnapshot?: import("./companion-return").StoryCompanionReturnState;
  /** Relógio de jogo capturado antes do encontro para retry determinístico sem salto temporal. */
  journeyClockSnapshot?: import("./journey-resources").JourneyClockState;
  /** Estado de recursos/ledger capturado antes do encontro para retry idempotente. */
  journeyResourcesSnapshot?: import("./journey-resources").JourneyResourcesState;
  plan?: import("./encounter").CampaignEncounterPlan;
  /** Presentes em capítulos com múltiplos encontros; saves antigos continuam legíveis. */
  stageId?: string;
  encounterId?: string;
  /** Formação tática inicial preservada para retry determinístico após escolha de abordagem. */
  partyPositionsSnapshot?: Record<string, { position: Position; facing: number; prone?: boolean }>;
  /** Formação e estado de alerta preservados quando o combate nasceu de um acampamento jogável. */
  campSnapshot?: {
    placements: Record<string, import("@/lib/tabletop/scene").TableHeroPlacement>;
    partyAlerted: boolean;
    enemySpawns: Position[];
  };
  attempt: number;
  savedAt: string;
}

export interface CampaignEncounterSummary {
  chapterId: string;
  status: "party_won" | "party_lost";
  rounds: number;
  encounterId?: string;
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
  /** Extensão retrocompatível do save v1; ausência significa nenhum capítulo encadeado iniciado. */
  journeys?: Record<string, CampaignJourneyProgress>;
  /** Extensão retrocompatível do save v1 para exploração contextual e sinais de percepção. */
  exploration?: import("./exploration/types").CampaignExplorationState;
  /** Extensão versionada (P0+) que ativa persistência contínua de recursos, relógio e vitais canônicos. */
  journeyResourcesVersion?: import("./journey-resources").JourneyResourcesVersion;
  /** Relógio autoritativo de tempo de jogo em segundos/minutos/dia/fase (jamais relógio de parede). */
  journeyClock?: import("./journey-resources").JourneyClockState;
  /** Ledger idempotente de recursos, conjurações recentes (8h) e janelas de preparo por herói. */
  journeyResources?: import("./journey-resources").JourneyResourcesState;
  /** PV atual/total e condições carregadas entre cenas e encontros (inspirado em health/health_now). */
  partyVitals?: Record<string, HeroVitals>;
  /** Snapshots isolados de companheiros animais desta aventura (nunca alteram fichas globais). */
  companions?: AnimalCompanionRecord[];
  /** Metadados autoritativos de morte, validação legada (D4), penalidades (D5) e consentimentos Co-op. */
  companionReturnState?: import("./companion-return").StoryCompanionReturnState;
  /** Mapa de heróis já reconciliados com sua ficha global `character` (impede duplicação/ressuscitação). */
  companionSources?: Record<string, string>;
  /** Estado de exploração livre pós-combate na mesma masmorra 3D (movimento livre, tesouros e pistas Ouvi/Vi). */
  postCombat?: import("./post-combat").PostCombatState | null;
  /** Estado autoritativo do acampamento jogável (ex.: noite antes da Ponte dos Exilados). */
  activeCamp?: import("./camp").CampaignCampState | null;
  /** Estado autoritativo do acampamento dinâmico opcional (Fatias D/E — não substitui Cap. 5). */
  dynamicCamp?: import("./dynamic-camp").DynamicCampState | null;
  settings?: CampaignSettings;
  setupStarted?: true;
  checkpoint: CampaignCheckpoint | null;
  activeCombat: CombatState | null;
  /** Estado autoritativo de visão e iluminação do encontro ativo (ausente/null quando desligado). */
  activeCombatVision?: SessionVisionState | null;
  chapterAttempts: Record<string, number>;
  lastEncounterSummary: CampaignEncounterSummary | null;
}

export interface CampaignSaveLoadResult {
  save: CampaignSaveV1;
  source: "fresh" | "restored" | "recovered";
  warning?: string;
}

export type CampaignDifficulty = "explorer" | "adventurer" | "heroic" | "nightmare";
export interface CampaignSettings { version: 1; difficulty: CampaignDifficulty; startingLevel: number; }
