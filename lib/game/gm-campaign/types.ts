import type {SnaMesaPilotCommand,SnaMesaOwnerPilotView,SnaMesaGmPilotView} from "./sna-pilot-contract";
import type {SnaMesaPrivateRunV1} from "@/lib/server/gm-campaign/sna-host-pilot";
import type { DivineWordSpellId } from "@/lib/rules/spells/r4-divine-words";
import type {R4GmFactsInput,R4PersistedHostFacts,R4CapturedOrigin} from "@/lib/rules/spells/r4-scene-facts";
import type { BoardScenePreset } from "@/lib/minis/caravan-scenery";
import type { MusicSessionPresetId } from "@/lib/audio/music-catalog";
import type { DiceCustomization } from "@/lib/dice3d/styles";
import type {
  AiDifficulty,
  AnyspellSourceKind,
  ArenaMap,
  CatalogSupportStatus,
  CharacterBuild,
  CheckOutcome,
  CombatAction,
  CombatState,
  Condition,
  HeroVitals,
  Position,
  SaveType,
  Size,
  TacticalProfile,
  Team,
} from "@/lib/rules/types";
import type {
  AmbientLightLevel,
  FogVisionMode,
  LightSource,
  SessionVisionState,
  ViewerVisionProjection,
} from "@/lib/rules/vision";
import type {
  CueAudience,
  EphemeralCueBroadcast,
  HeroSceneStance,
  TableSceneState,
} from "@/lib/tabletop/scene";
import type {
  PlayerArtifactRevelationView,
  PlayerOwnedArtifactView,
} from "./artifacts";
import type { GmMapVisualSpec } from "./map-draft";
import type {
  GmProposedRewards,
  GmSceneClue,
  GmSceneCue,
  GmSceneTrap,
} from "./prep";
import type {
  PublicPeerDelegationInviteView,
  PublicPeerDelegationLeaseView,
} from "./peer-delegation";
import type {
  GmCampaignAbsencePolicy,
  GmMemberAbsencePreference,
  PublicPcControlLeaseView,
  ReclaimedPcControlNotice,
} from "./pc-control";
import type { VerifiedPrestigeAlignmentException } from "@/lib/game/alignment";
import type {
  GmPrestigeAlignmentExceptionRecord,
  GmPrestigeAlignmentExceptionSummary,
} from "./prestige-alignment-exception";
import type { GmSessionPresenceState } from "./presence";
import type {
  GmCampaignAbsenceRewardPolicy,
  GmLateArrivalNotice,
  PublicSessionParticipationView,
} from "./session-participation";

export const GM_CAMPAIGN_SCHEMA_VERSION = 1 as const;

export type GmMemberRole = "gm" | "player";
export type GmCampaignStatus = "draft" | "active" | "archived";
export type GmSessionPhase = "scene" | "combat" | "paused" | "closed";
export type GmUnitControl = "manual" | "auto";
export type GmCreatureKind = "monster-override" | "npc-class";
export type GmVitalityBand = "unhurt" | "scratched" | "bloodied" | "critical" | "down";
export type BlankMapMode = "theater" | "grid";
export type GmSceneMode = "tactical" | "theater";
export type GmSessionMusicPreset = MusicSessionPresetId;

export type GmMapRef =
  | { kind: "preset"; presetId: string }
  | {
      kind: "blank";
      mode: BlankMapMode;
      title?: string;
      width?: number;
      height?: number;
      floorColor?: string;
    }
  | {
      kind: "custom";
      mapId: string;
      revisionId?: string;
    };

export interface GmShopPolicySettings {
  /** Se false, bloqueia compras/vendas de loja para heróis desta campanha (consumo segue liberado). */
  shopEnabled: boolean;
  /** Rótulo da localidade atual (ex.: "Aldeia", "Vila", "Cidade Grande", "Livre"). */
  settlementLabel?: string;
  /** Teto de preço por item em PO (null/undefined = sem limite). */
  maxItemPriceGp?: number | null;
  allowMagicItems: boolean;
  allowScrolls: boolean;
  allowCustomForge: boolean;
  /** Fração de revenda (0 a 1; padrão SRD 3.5 = 0.5). */
  resaleRatio: number;
  /** Lista explícita de IDs canônicos restritos pelo mestre. */
  blockedItemIds: string[];
}

export const DEFAULT_GM_SHOP_POLICY: GmShopPolicySettings = {
  shopEnabled: true,
  settlementLabel: "Livre",
  maxItemPriceGp: null,
  allowMagicItems: true,
  allowScrolls: true,
  allowCustomForge: true,
  resaleRatio: 0.5,
  blockedItemIds: [],
};

export interface GmCampaignSettings {
  version: 1;
  showEnemyHpToPlayers: boolean;
  allowPlayerFreeRoll: boolean;
  defaultAiDifficulty: AiDifficulty;
  /** Modo padrão do Cloud of War em novas cenas/encontros (ausente = "off" para campanhas legadas). */
  fogOfWarDefaultMode?: FogVisionMode;
  /** Regra opcional D&D 3.5 (F3): aplica camuflagem 20% (penumbra) / 50% (escuridão) nos ataques. */
  enforceIlluminationConcealment?: boolean;
  /** Regra de casa DVinte, apenas para novos encontros; ausente equivale a desligado. */
  fallImpactEnabled?: boolean;
  /** Política de loja e disponibilidade de itens controlada pelo mestre (aditivo, Fase 6). */
  shopPolicy?: GmShopPolicySettings;
  /** Política de controle temporário de herói de jogador ausente (aditivo, fail-closed). */
  absenceControlPolicy?: GmCampaignAbsencePolicy;
  /** Política de recompensas (XP/ouro/itens) para ausentes e chegadas tardias. Ausente = não configurada (exige confirmação antes de liquidar). */
  absenceRewardPolicy?: GmCampaignAbsenceRewardPolicy;
  /** Modo de temporizador das rolagens interativas de jogadores (padrão 10s ou narrativo sem prazo). */
  rollTimerMode?: "timed-10s" | "narrative-no-deadline";
  /** Se verdadeiro, mascara CDs de resistências nas projeções dos jogadores em Mesa GM. */
  hideSaveDcFromPlayers?: boolean;
  /** Timer opcional (segundos) para Ataque de Oportunidade. Ausente/null = desligado (sem recusa automática). */
  aooTimerSeconds?: number | null;
  /**
   * Exceções individuais de tendência de classe de prestígio concedidas pelo Mestre.
   * Gerenciado EXCLUSIVAMENTE no servidor (ignorado em schemas de input, preservado em
   * `updateGmCampaign` e removido de projeções para jogadores).
   */
  prestigeAlignmentExceptions?: GmPrestigeAlignmentExceptionRecord[];
}

export const DEFAULT_GM_CAMPAIGN_SETTINGS: GmCampaignSettings = {
  version: 1,
  showEnemyHpToPlayers: false,
  allowPlayerFreeRoll: true,
  defaultAiDifficulty: "adventurer",
  shopPolicy: DEFAULT_GM_SHOP_POLICY,
  aooTimerSeconds: null,
};

export interface GmMonsterOverride {
  baseTemplateId: string;
  miniId?: string;
  cr?: number;
  hp?: number;
  armorBonus?: number;
  shieldBonus?: number;
  naturalArmor?: number;
  speed?: number;
  bab?: number;
  attackBonusDelta?: number;
  damageBonusDelta?: number;
  tacticalProfile?: TacticalProfile;
  intelligence?: number;
  size?: Size;
}

export interface GmCreatureSpec {
  id: string;
  name: string;
  kind: GmCreatureKind;
  teamDefault: Team;
  build?: CharacterBuild;
  monsterOverride?: GmMonsterOverride;
  privateNotes?: string;
  revision?: number;
  createdAt: string;
  updatedAt: string;
}

export type GmUnitSource =
  | { kind: "srd"; templateId: string }
  | { kind: "creature"; creatureId: string };

export interface GmEncounterUnitSpec {
  unitId: string;
  label: string;
  source: GmUnitSource;
  team: Team;
  position: Position;
  /** Altitude inicial absoluta em pés (múltiplo de 5, >= 0). Requer fonte de voo verificada ou override auditado do Mestre. */
  initialElevationFeet?: number;
  /** Intervenção explícita e auditada do Mestre para iniciar a unidade suspensa mesmo sem capacidade de voo natural. */
  initialFlightManualOverride?: boolean;
  control: GmUnitControl;
  hidden?: boolean;
  wave?: number;
  privateNotes?: string;
}

export interface GmEncounterDraft {
  schemaVersion: 1;
  title: string;
  objective: string;
  publicDescription: string;
  privateNotes?: string;
  /** Compatibilidade legada: presetId ou marcador sintético ("blank:grid", "custom:..."). */
  mapPresetId: string;
  /** Referência canônica de mapa (Onda A+). Opcional em rascunhos legados. */
  mapRef?: GmMapRef;
  aiDifficulty: AiDifficulty;
  units: GmEncounterUnitSpec[];
  partySpawns?: Position[];
}

export interface GmEncounterRevisionData {
  schemaVersion: 1;
  encounterId: string;
  revisionNumber: number;
  publishedAt: string;
  draft: GmEncounterDraft;
  mapRef?: GmMapRef;
  map: ArenaMap;
  scenePreset?: BoardScenePreset;
  customVisual?: GmMapVisualSpec;
  creatureSnapshots: Record<string, GmCreatureSpec>;
}

export interface GmSceneNpcToken {
  id: string;
  name: string;
  team: Team;
  position: Position;
  size: Size;
  miniId?: string;
  hidden: boolean;
  npcId?: string;
  source?: GmUnitSource;
  notes?: string;
}

export interface GmPendingCheckRequest {
  id: string;
  mode: "save" | "skill";
  saveType?: SaveType;
  skillId?: string;
  dc: number;
  showDcToPlayers?: boolean;
  failDamage?: number;
  label: string;
  targetHeroIds: string[] | "all";
  fulfilledHeroIds: string[];
  createdAt: string;
  /** Prazo opcional em ms (10s no modo temporizado, null no modo narrativo). */
  deadlineAtMs?: number | null;
  /** Origem opcional ("trap" para armadilhas de cena). */
  sourceKind?: "trap" | "gm-request";
  /** Contexto de Procurar armadilhas confirmado pelo Mestre. Sem identidade de armadilha; servidor-only. */
  trapSearch?: true;
}

export interface GmActiveHandout {
  id: string;
  title: string;
  subtitle?: string;
  caption?: string;
  imageUrl?: string;
  assetId?: string;
  npcId?: string;
  audienceUserIds?: string[];
  presentedAt: string;
}

export interface GmSessionHandoutOption {
  id: string;
  kind: "asset" | "npc";
  title: string;
  subtitle?: string;
  imageUrl?: string;
  caption?: string;
  assetId?: string;
  npcId?: string;
}

export interface GmExplorationClock {
  /** Minutos acumulados de exploração/preparo na sessão atual (relógio de jogo, nunca wall-clock). */
  elapsedMinutes: number;
  /** Segundos exatos (legado: derivar dos minutos). */
  elapsedSeconds?: number;
  lastAdvanceLabel?: string;
  updatedAt: string;
}

export interface GmSessionSceneState {
  schemaVersion: 1;
  mapPresetId: string;
  mapRef?: GmMapRef;
  sceneMode?: GmSceneMode;
  scenePreset?: BoardScenePreset;
  customVisual?: GmMapVisualSpec;
  planId?: string;
  activeSceneId?: string;
  publicDescription?: string;
  gmSceneNotes?: string;
  sceneNpcs?: GmSceneNpcToken[];
  sceneClues?: GmSceneClue[];
  sceneTraps?: GmSceneTrap[];
  sceneCues?: GmSceneCue[];
  plannedSceneOrder?: string[];
  pendingCheckRequests?: GmPendingCheckRequest[];
  activeHandout?: GmActiveHandout | null;
  explorationClock?: GmExplorationClock;
  sceneState: TableSceneState;
  activeAmbientLoops: string[];
  ambientVolume: number;
  /** Silenciamento global da trilha musical na sessão (somente Mestre). Ausente em saves antigos = false. */
  musicMutedForAll?: boolean;
  /** Preset público allowlist da trilha musical na sessão (opcional). Ausente = "auto". */
  musicPreset?: GmSessionMusicPreset;
  vision?: SessionVisionState;
}

export type GmEncounterOutcome =
  | "party_won"
  | "party_lost"
  | "retreat"
  | "surrender"
  | "custom";

export interface GmRunClock {
  deadlineAt?: string;
  remainingMs?: number;
  pausedAt?: string;
  /** Chave estável do pendingAoo atual para o timer opcional de AoO. */
  aooKey?: string;
  /** Prazo ISO do AoO quando timer opcional está ativo e a sessão não está pausada. */
  aooDeadlineAt?: string;
  /** Saldo congelado (ms) do timer de AoO durante pausa da sessão. */
  aooRemainingMs?: number;
}

export interface GmEncounterRunData {
  schemaVersion: 1;
  encounterId: string;
  revisionId: string;
  revisionNumber: number;
  title: string;
  mapPresetId: string;
  mapRef?: GmMapRef;
  scenePreset?: BoardScenePreset;
  customVisual?: GmMapVisualSpec;
  combat: CombatState;
  unitControl: Record<string, GmUnitControl>;
  hiddenUnits: GmEncounterUnitSpec[];
  creatureSnapshots: Record<string, GmCreatureSpec>;
  outcome?: GmEncounterOutcome;
  outcomeNote?: string;
  clock?: GmRunClock;
  vision?: SessionVisionState;
  /** Private, host-only R4 metadata; NEVER serialize through viewer projections. */
  r4HostFacts?: R4PersistedHostFacts;
  /** Private owner request; only the authenticated GM may decide. */
  purgeRequest?: {requestId:string;actorId:string;ownerUserId:string;preparedEntryId:string;revision:number};
  enlargeOwnerRequest?: {requestId:string;actorId:string;ownerUserId:string;operation:EnlargeOwnerOperation;revision:number};
  r4CapturedOrigins?: readonly R4CapturedOrigin[];
  /** Host-only SNA capture; authenticated projections must never copy this. */
  snaHost?: SnaMesaPrivateRunV1;
  /** Staged, server-only Enlarge pilot; never serialize these source receipts. */
  enlargeSelfCapturedOrigins?: readonly import("@/lib/server/gm-campaign/enlarge-self-host-store").ArcaneEnlargeSelfCapturedOrigin[];
  enlargeSelfPilotOptIn?: true;
}

export type GmEventVisibility = "public" | "actor-private" | "gm-secret";

export type GmEventKind =
  | "combat"
  | "scene"
  | "cue"
  | "check"
  | "narration"
  | "gm-intervention"
  | "system";

export interface GmEventEntry {
  id: string;
  seq: number;
  visibility: GmEventVisibility;
  audienceUserIds?: string[];
  kind: GmEventKind;
  actorUserId?: string;
  summary: string;
  payload?: Record<string, unknown>;
  createdAt: string;
}

export interface GmDifficultyWarning {
  code:
    | "action-economy"
    | "reinforcements"
    | "verticality"
    | "casters"
    | "special-control"
    | "incomplete-cr"
    | "partial-support";
  severity: "info" | "warn";
  message: string;
}

export interface GmDifficultyAssessment {
  partyCount: number;
  averagePartyLevel: number;
  partyPower: number;
  visibleEnemyCount: number;
  hiddenEnemyCount: number;
  visibleEl: number | null;
  totalEl: number | null;
  elDelta: number | null;
  rating: "trivial" | "favorable" | "challenging" | "hard" | "deadly" | "incomplete";
  ratingLabel: string;
  warnings: GmDifficultyWarning[];
}

export interface GmUnitSummary {
  name: string;
  cr: number | null;
  size: Size;
  hp: number;
  ac: number;
  supportStatus: CatalogSupportStatus;
  supportLabel: string;
  tokenStatus: "unique" | "generic" | "missing";
  tacticalProfile?: TacticalProfile;
  isCaster: boolean;
  hasSaveEffect: boolean;
  hasGrapple: boolean;
}

export interface GmHeroMemberView {
  heroId: string;
  userId: string;
  alias: string;
  build: CharacterBuild;
  vitals: HeroVitals;
}

export interface PublicEnemyVitality {
  combatantId: string;
  band: GmVitalityBand;
  label: string;
}

export interface ProjectedSceneView {
  mapPresetId: string;
  mapRef: GmMapRef;
  sceneMode: GmSceneMode;
  scenePreset?: BoardScenePreset;
  customVisual?: GmMapVisualSpec;
  activeSceneId?: string;
  publicDescription?: string;
  /** GM only */
  gmSceneNotes?: string;
  sceneNpcs: GmSceneNpcToken[];
  sceneClues: GmSceneClue[];
  sceneTraps: GmSceneTrap[];
  /** GM only */
  sceneCues?: GmSceneCue[];
  /** Pedidos de teste pendentes (para jogadores: apenas os aplicáveis ao próprio herói e sem CD quando oculto). */
  pendingCheckRequests?: GmPendingCheckRequest[];
  /** Handout / retrato atualmente projetado na mesa (respeita audienceUserIds). */
  activeHandout?: GmActiveHandout | null;
  /** Relógio de exploração da sessão (minutos acumulados em preparos/rituais fora de combate). */
  explorationClock?: GmExplorationClock;
  sceneId: string;
  title: string;
  map: ArenaMap;
  party: CharacterBuild[];
  placements: TableSceneState["placements"];
  partyAlerted: boolean;
  activeAmbientLoops: string[];
  ambientVolume: number;
  /** Estado público de silenciamento global da trilha musical desta sessão (default false). */
  musicMutedForAll?: boolean;
  /** Preset público allowlist da trilha musical desta sessão (default "auto"). */
  musicPreset?: GmSessionMusicPreset;
  liveCue: EphemeralCueBroadcast | null;
  /** GM only: full active cue details & internal labels. */
  gmActiveCue?: TableSceneState["activeCue"];
  checks: TableSceneState["checks"];
  vision?: ViewerVisionProjection;
  /** GM only: estado completo de iluminação/fog/overrides da cena. */
  gmVisionState?: SessionVisionState;
}

/** Synthetic-only Mesa UI projection, never a production capability. */
export type SpellStoragePilotView=
 | {kind:"owner";actorId:string;instanceId:string;storedSpellNamePt:string|null;preparedEntryIds:string[];targets:{id:string;name:string}[];
    requestPending:boolean;hitId?:string;rollId?:string;offerDeadlineMs?:number}
 | {kind:"gm";requests:{requestId:string;heroName:string}[];policy?:{enabled:boolean;canEnable:boolean;draining:boolean}};
export interface SpellStorageCustodyView {
  items:{instanceId:string;itemName:string;storedSpellNamePt:string;targets:{heroId:string;name:string}[]}[];
  requests:{requestId:string;kind:"transfer"|"sell"|"destroy"|"account-removal";itemName:string;role:"requester"|"recipient"|"gm"|"self-removal";sourceName:string;targetName?:string;saleCp?:number}[];
}
export interface GmSessionSnapshotBase {
  spellStoragePilot?:SpellStoragePilotView;
  spellStorageCustody?:SpellStorageCustodyView;
  campaignId: string;
  campaignTitle: string;
  sessionId: string;
  phase: GmSessionPhase;
  revision: number;
  viewerRole: GmMemberRole;
  viewingAsPlayer: boolean;
  viewingAsHeroId?: string | null;
  you: string;
  artifactsEnabled?: boolean;
  pcTemporaryControlEnabled?: boolean;
  activePcControlLeases?: PublicPcControlLeaseView[];
  recentlyReclaimedNotices?: ReclaimedPcControlNotice[];
  peerDelegation?: {
    featureEnabled: boolean;
    pendingInvites: PublicPeerDelegationInviteView[];
    activeLeases: PublicPeerDelegationLeaseView[];
  };
  sessionParticipation?: PublicSessionParticipationView[];
  /** Apenas GM: avisos de chegada tardia aguardando revisão/reinclusão. */
  lateArrivalNotices?: GmLateArrivalNotice[];
  settings: GmCampaignSettings;
  members: Array<{
    userId: string;
    role: GmMemberRole;
    alias: string;
    heroId: string | null;
    heroName: string | null;
    heroLevel: number | null;
    vitals: HeroVitals | null;
    online: boolean;
    presenceState?: GmSessionPresenceState;
    /** Decisão explícita de participação na sessão para o herói deste membro (separada da presença instantânea). */
    participation?: PublicSessionParticipationView | null;
    /** Personalização de dados 3D do usuário (visível para toda a mesa). */
    diceStyle?: DiceCustomization | null;
    /** Exposto apenas ao próprio jogador (sua preferência) e ao Mestre; nunca vazado a terceiros. */
    absencePreference?: GmMemberAbsencePreference;
  }>;
  scene: ProjectedSceneView;
  events: GmEventEntry[];
  /** Timestamp confiável do servidor em ms para sincronizar contagens regressivas de rolagens interativas. */
  serverNowMs?: number;
}

/** Minimal pilot availability. No scene facts, target lists or private ledger. */
export interface R4PlayerPilotView {
  entries: {actorId:string;preparedEntryId:string;spellId:DivineWordSpellId;domainRestricted:boolean}[];
  pending: boolean;
}
export interface R4GmPilotView {
  status:"manual"|"confirmed"|"pending";
  publicScene:boolean;
  preparedWordIds?: readonly DivineWordSpellId[];
  allowedWordIds?: readonly DivineWordSpellId[];
  /** Only values independently canonical in combat, never inferred defaults. */
  actors:{actorId:string;name:string;alignment?:string;hitDiceCount?:number;creatureType?:string}[];
}
export type EnlargeOwnerOperation={kind:"cast";preparedEntryId:"prep:cleric:1:dom:enlarge-person"}|{kind:"cancel"}|{kind:"dismiss";effectId:string};
export interface PlayerSessionSnapshot extends GmSessionSnapshotBase {
  viewerRole: "player";
  r4Pilot?:R4PlayerPilotView;
  /** Test-only SNA pilot offer, own sources only. */
  snaPilot?:SnaMesaOwnerPilotView;
  /** Owner-only attempt options; never lists observers or results. */
  hideWardPilot?: { entries: { actorId:string; preparedEntryId:string }[] };
  purgePilot?: {entries:{actorId:string;preparedEntryId:string}[];pending:boolean};
  enlargeSelfPilot?: { entries: { actorId:string; preparedEntryId:string }[]; pending:boolean };
  enlargeOwnerPilot?: {actorId:string;canRequestCast:boolean;canRequestCancel:boolean;dismissEffectIds:string[];requestPending:boolean};
  ownedArtifacts?: PlayerOwnedArtifactView[];
  artifactRevelations?: PlayerArtifactRevelationView[];
  /** Somente pares mínimos `{ prestigeClassId, allowedAlignment }` ativos para o herói do próprio jogador. */
  myHeroAlignmentExceptions?: VerifiedPrestigeAlignmentException[];
  encounter: {
    runId?: string;
    title: string;
    mapPresetId: string;
    mapRef: GmMapRef;
    scenePreset?: BoardScenePreset;
    customVisual?: GmMapVisualSpec;
    combat: CombatState;
    /** Public test-only temporary subturn display, independent of initiative. */
    displayCurrentActorId?:string;
    summonManagedTurn?:boolean;
    enemyVitality: Record<string, PublicEnemyVitality>;
    legalActions: CombatAction[];
    yourHeroId: string | null;
    currentActorHidden?: boolean;
    paused: boolean;
    clock?: GmRunClock;
    outcome?: GmEncounterOutcome;
    outcomeNote?: string;
    vision?: ViewerVisionProjection;
  } | null;
}

export interface GmSessionSnapshot extends GmSessionSnapshotBase {
  viewerRole: "gm";
  majorCloakPilotAvailable?: boolean;
  alignWeaponPilotAvailable?:boolean;
  r4Pilot?:R4GmPilotView;
  /** Test-only GM SNA pilot panel, no raw host facts. */
  snaPilot?:SnaMesaGmPilotView;
  purgeRequest?: {requestId:string;actorName:string;preparedEntryId:string};
  enlargeOwnerRequest?: {requestId:string;actorName:string;operation:EnlargeOwnerOperation};
  privateNotes?: string;
  publishedEncounters: Array<{
    encounterId: string;
    revisionId: string;
    revisionNumber: number;
    title: string;
    mapPresetId: string;
    mapRef: GmMapRef;
    unitCount: number;
    effectiveDifficulty?: GmDifficultyAssessment;
    fullRosterDifficulty?: GmDifficultyAssessment;
    excludedHeroIds?: string[];
    excludedHeroNames?: string[];
    coveredHeroIds?: string[];
    coveredHeroNames?: string[];
  }>;
  customMaps?: Array<{
    id: string;
    title: string;
    width: number;
    height: number;
    latestRevisionId: string | null;
    latestRevisionNumber: number;
  }>;
  campaignScenes?: Array<{
    id: string;
    title: string;
    kind: string;
    status: string;
    chapterId: string | null;
  }>;
  campaignCreatures?: Array<{
    id: string;
    name: string;
    kind: GmCreatureKind;
    teamDefault: Team;
  }>;
  campaignChapters?: Array<{
    id: string;
    chapterNumber: number;
    title: string;
    status: string;
  }>;
  campaignHandouts?: GmSessionHandoutOption[];
  planSnapshot?: {
    planId: string;
    title: string;
    playerRecap: string;
    proposedRewards: GmProposedRewards;
    sceneIds: string[];
  };
  campaignArtifacts?: Array<{
    instanceId: string;
    definitionId: string;
    name: string;
    holderKind: string;
    holderId: string | null;
    holderLabel: string;
    equipState: string;
    identified: boolean;
    powerSummary: string;
    revelations: Array<{
      id: string;
      powerId: string;
      title: string;
      status: string;
      audienceUserIds: string[];
      revision: number;
    }>;
  }>;
  /** GM only: exceções individuais de tendência ativas/históricas desta campanha (sem digest interno). */
  alignmentExceptions?: GmPrestigeAlignmentExceptionSummary[];
  encounter: {
    runId?: string;
    encounterId: string;
    revisionId: string;
    revisionNumber: number;
    title: string;
    mapPresetId: string;
    mapRef: GmMapRef;
    scenePreset?: BoardScenePreset;
    customVisual?: GmMapVisualSpec;
    combat: CombatState;
    displayCurrentActorId?:string;
    summonManagedTurn?:boolean;
    unitControl: Record<string, GmUnitControl>;
    hiddenUnits: GmEncounterUnitSpec[];
    legalActions: CombatAction[];
    paused: boolean;
    clock?: GmRunClock;
    outcome?: GmEncounterOutcome;
    outcomeNote?: string;
    vision?: ViewerVisionProjection;
    visionState?: SessionVisionState;
  } | null;
}

export type GmIntervention =
  | {
      kind: "adjust_hp";
      combatantId: string;
      delta?: number;
      setHp?: number;
      nonlethalDelta?: number;
      setNonlethal?: number;
      reason: string;
    }
  | {
      kind: "add_condition";
      combatantId: string;
      condition: Condition;
      durationRounds?: number | null;
      label?: string;
      reason: string;
    }
  | { kind: "remove_condition"; combatantId: string; condition: Condition; reason: string }
  | {
      kind: "move_token";
      combatantId: string;
      position: Position;
      elevationFeet?: number;
      gmManualOverride?: boolean;
      reason: string;
    }
  | { kind: "set_initiative"; combatantId: string; total: number; reason: string }
  | { kind: "reveal_unit"; unitId: string; position?: Position; reason: string }
  | { kind: "skip_turn"; reason: string }
  | { kind: "decline_pending_aoo"; reason: string };

export type GmAdHocCheckInput =
  | {
      mode: "save";
      targetId: string;
      saveType: SaveType;
      dc?: number;
      sourceLabel: string;
      visibility: "public" | "gm-secret";
      failDamage?: number;
    }
  | {
      mode: "skill";
      targetId: string;
      skillId: string;
      dc?: number;
      sourceLabel: string;
      visibility: "public" | "gm-secret";
    }
  | {
      mode: "dice";
      expr: string;
      label: string;
      visibility: "public" | "gm-secret";
    };

export type GmSessionCommand =
  | SnaMesaPilotCommand
  | {
      type: "scene_cast_buff";
      heroId: string;
      targetHeroId: string;
      preparedEntryId: string;
      metamagic?: CombatAction["metamagic"];
      magicVestmentTarget?: CombatAction["magicVestmentTarget"];
      energyType?: CombatAction["energyType"];
      targetWeaponId?: CombatAction["targetWeaponId"];
      magicFangMode?: CombatAction["magicFangMode"];
      spellImmunityIds?: CombatAction["spellImmunityIds"];
    }
  | { type: "scene_move_hero"; heroId: string; position: Position }
  | { type: "scene_set_stance"; heroId: string; stance: HeroSceneStance }
  | { type: "scene_set_map"; mapRef?: GmMapRef; mapPresetId?: string }
  | { type: "scene_alert_party" }
  | { type: "soundboard_set_loops"; loops: string[]; volume?: number }
  | {
      type: "session_set_music";
      musicMutedForAll?: boolean;
      musicPreset?: GmSessionMusicPreset;
    }
  | {
      type: "soundboard_fire_cue";
      cueId?: string;
      soundId?: string;
      fireMode: "perception" | "atmosphere";
      audience?: CueAudience;
      origin?: Position;
      dcOverride?: number;
      opacityOverride?: number;
    }
  | { type: "scene_declare_perceived"; heroId?: string; clickedPos?: Position }
  | {
      type: "scene_resolve_perception";
      heroId: string;
      skillId: "listen" | "spot" | "search";
      cueOccurrenceId?: string;
      dcOverride?: number;
    }
  | {
      type: "start_encounter";
      revisionId: string;
      /** Opt-in explícito do Mestre para piloto sem rollover diário. */
      majorCloakPilot?: boolean;
      alignWeaponPilot?:boolean;
      fromCurrentScene?: boolean;
      seed?: number;
      /** Obrigatório quando há heróis excluídos da sessão: confirma o conjunto exato que ficará de fora desta luta. */
      confirmExcludedHeroIds?: string[];
    }
  | { type: "combat_action"; action: CombatAction }
  | { type: "ai_step_action"; actorId?: string }
  | { type: "ai_play_unit_turn"; actorId?: string }
  | { type: "set_unit_control"; combatantId: string; control: GmUnitControl }
  | { type: "gm_intervene"; intervention: GmIntervention }
  | { type: "gm_set_r4_scene_facts"; facts:R4GmFactsInput }
  | { type:"enlarge_self_request";actorId:string;operation:EnlargeOwnerOperation }
  | { type:"enlarge_self_decide";requestId:string;approve:boolean }
  | { type:"purge_request";actorId:string;preparedEntryId:string }
  | { type:"purge_decide";requestId:string;approve:boolean }
  | { type:"hide_from_undead_cast_self";actorId:string;preparedEntryId:string }
  /** Staged internal commands. Intentionally absent from HTTP sessionCommandEnvelopeSchema. */
  | { type:"gm_enlarge_self_opt_in";enabled:boolean }
  | { type:"enlarge_self_cast_prepared";actorId:string;preparedEntryId:string;selfConsent:true }
  | { type:"enlarge_self_cancel";actorId:string }
  | { type:"enlarge_self_dismiss";actorId:string;effectId:string }
  | { type:"r4_cast_prepared";actorId:string;preparedEntryId:string;spellId:DivineWordSpellId }
  | { type:"r4_cancel_cast" }
  | { type:"gm_disable_r4_pilot" }
  | { type: "roll_check"; check: GmAdHocCheckInput }
  | { type: "pause_session"; reason?: string }
  | { type: "resume_session" }
  | { type: "finish_encounter"; outcome: GmEncounterOutcome; note?: string; returnToScene?: boolean }
  | { type: "rest_party"; fullHeal?: boolean; clearConditions?: boolean }
  | {
      type: "vision_configure";
      enabled?: boolean;
      mode?: FogVisionMode;
      ambientLight?: AmbientLightLevel;
      enforceConcealment?: boolean;
    }
  | { type: "vision_upsert_light"; source: LightSource }
  | { type: "vision_remove_light"; sourceId: string }
  | {
      type: "vision_gm_brush";
      action: "reveal" | "hide" | "clear-override" | "reset-explored";
      cells?: Position[];
    }
  | {
      type: "vision_set_stealth";
      combatantId: string;
      stealthed: boolean;
      hideTotal?: number;
    }
  | {
      /** Mestre adjudica o resultado de um teste de Observar que já aconteceu. */
      type: "vision_set_spotted";
      combatantId: string;
      observerId: string;
      spotted: boolean;
    }
  | {
      type: "hero_toggle_light";
      heroId: string;
      itemId: "torch" | "lantern-hooded" | "lantern-bullseye" | "sunrod";
      active: boolean;
    }
  | { type: "scene_load_planned"; sceneId: string }
  | {
      type: "gm_spawn_unit";
      label: string;
      source: GmUnitSource;
      team: Team;
      position: Position;
      control?: GmUnitControl;
      hidden?: boolean;
      quantity?: number;
      notes?: string;
    }
  | {
      type: "gm_scene_npc_action";
      npcTokenId: string;
      action: "toggle_hidden" | "move" | "remove";
      position?: Position;
    }
  | {
      type: "gm_toggle_door";
      cell: string;
      state?: "open" | "closed" | "locked";
    }
  | {
      type: "gm_scene_trap_action";
      trapId: string;
      action: "reveal" | "trigger" | "reset";
      targetHeroId?: string;
    }
  | {
      type: "gm_scene_clue_reveal";
      clueId: string;
      revealed: boolean;
    }
  | {
      type: "gm_grant_loot";
      heroId: string;
      goldDeltaCp?: number;
      itemId?: string;
      quantity?: number;
      identified?: boolean;
      note?: string;
    }
  | {
      type: "gm_identify_item";
      heroId: string;
      instanceId: string;
      note?: string;
    }
  | {
      type: "gm_log_manual_effect";
      compendiumId?: string;
      title: string;
      summary: string;
      rollExpr?: string;
      visibility: "public" | "gm-secret";
    }
  | {
      type: "artifact_activate_power";
      instanceId: string;
      powerId: string;
      sacrificedEntryId?: string;
      targetSpellId?: string;
      targetId?: string;
      defensive?: boolean;
      note?: string;
      expectedRevision?: number;
    }
  | {
      type: "artifact_reveal";
      instanceId: string;
      revelationId: string;
      audienceUserIds: string[];
      expectedRevision?: number;
    }
  | {
      type: "gm_request_check";
      mode: "save" | "skill";
      saveType?: SaveType;
      skillId?: string;
      trapSearch?: true;
      dc: number;
      showDcToPlayers?: boolean;
      failDamage?: number;
      label: string;
      targetHeroIds: string[] | "all";
    }
  | {
      type: "player_fulfill_check";
      requestId: string;
      heroId?: string;
    }
  | {
      type: "gm_cancel_check_request";
      requestId: string;
    }
  | {
      type: "gm_roll_control";
      action: "pause" | "resume" | "extend" | "set-mode";
      extraMs?: number;
      mode?: "timed-10s" | "narrative-no-deadline";
    }
  | {
      type: "session_send_message";
      style: "narration" | "npc" | "ic" | "whisper" | "chat";
      text: string;
      visibility?: "public" | "gm-secret";
      speakerName?: string;
      speakerPortraitUrl?: string;
      audienceUserIds?: string[];
    }
  | {
      type: "gm_present_handout";
      title: string;
      subtitle?: string;
      caption?: string;
      assetId?: string;
      npcId?: string;
      audienceUserIds?: string[];
    }
  | { type: "gm_dismiss_handout" }
  | {
      type: "gm_bind_vestige";
      heroId: string;
      vestigeId: string;
      suppressSign?: boolean;
      seed?: number;
    }
  | {
      type: "anyspell_prepare";
      heroId: string;
      domainSlotCircle: 3 | 6;
      spellId: string;
      entryId?: string;
      progressionId?: string;
      arcaneListId?: string;
      sourceKind: AnyspellSourceKind;
      sourceInstanceId?: string;
      gmAuditNote?: string;
    }
  | {
      type: "anyspell_cast_manual";
      heroId: string;
      entryId: string;
      note?: string;
      seed?: number;
    }
  | { type: "close_session" };

export interface GmAdHocCheckResult {
  outcome: CheckOutcome;
  summary: string;
  appliedDamage?: number;
}
