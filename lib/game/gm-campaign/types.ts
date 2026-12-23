import type { BoardScenePreset } from "@/lib/minis/caravan-scenery";
import type {
  AiDifficulty,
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
  CueAudience,
  EphemeralCueBroadcast,
  HeroSceneStance,
  TableSceneState,
} from "@/lib/tabletop/scene";

export const GM_CAMPAIGN_SCHEMA_VERSION = 1 as const;

export type GmMemberRole = "gm" | "player";
export type GmCampaignStatus = "draft" | "active" | "archived";
export type GmSessionPhase = "scene" | "combat" | "paused" | "closed";
export type GmUnitControl = "manual" | "auto";
export type GmCreatureKind = "monster-override" | "npc-class";
export type GmVitalityBand = "unhurt" | "scratched" | "bloodied" | "critical" | "down";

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
  /** Política de loja e disponibilidade de itens controlada pelo mestre (aditivo, Fase 6). */
  shopPolicy?: GmShopPolicySettings;
}

export const DEFAULT_GM_CAMPAIGN_SETTINGS: GmCampaignSettings = {
  version: 1,
  showEnemyHpToPlayers: false,
  allowPlayerFreeRoll: true,
  defaultAiDifficulty: "adventurer",
  shopPolicy: DEFAULT_GM_SHOP_POLICY,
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
  mapPresetId: string;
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
  map: ArenaMap;
  scenePreset?: BoardScenePreset;
  creatureSnapshots: Record<string, GmCreatureSpec>;
}

export interface GmSessionSceneState {
  schemaVersion: 1;
  mapPresetId: string;
  scenePreset?: BoardScenePreset;
  sceneState: TableSceneState;
  activeAmbientLoops: string[];
  ambientVolume: number;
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
}

export interface GmEncounterRunData {
  schemaVersion: 1;
  encounterId: string;
  revisionId: string;
  revisionNumber: number;
  title: string;
  mapPresetId: string;
  scenePreset?: BoardScenePreset;
  combat: CombatState;
  unitControl: Record<string, GmUnitControl>;
  hiddenUnits: GmEncounterUnitSpec[];
  creatureSnapshots: Record<string, GmCreatureSpec>;
  outcome?: GmEncounterOutcome;
  outcomeNote?: string;
  clock?: GmRunClock;
}

export type GmEventVisibility = "public" | "actor-private" | "gm-secret";

export type GmEventKind =
  | "combat"
  | "scene"
  | "cue"
  | "check"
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
  scenePreset?: BoardScenePreset;
  sceneId: string;
  title: string;
  map: ArenaMap;
  party: CharacterBuild[];
  placements: TableSceneState["placements"];
  partyAlerted: boolean;
  activeAmbientLoops: string[];
  ambientVolume: number;
  liveCue: EphemeralCueBroadcast | null;
  /** GM only: full active cue details & internal labels. */
  gmActiveCue?: TableSceneState["activeCue"];
  checks: TableSceneState["checks"];
}

export interface GmSessionSnapshotBase {
  campaignId: string;
  campaignTitle: string;
  sessionId: string;
  phase: GmSessionPhase;
  revision: number;
  viewerRole: GmMemberRole;
  viewingAsPlayer: boolean;
  you: string;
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
  }>;
  scene: ProjectedSceneView;
  events: GmEventEntry[];
}

export interface PlayerSessionSnapshot extends GmSessionSnapshotBase {
  viewerRole: "player";
  encounter: {
    title: string;
    mapPresetId: string;
    scenePreset?: BoardScenePreset;
    combat: CombatState;
    enemyVitality: Record<string, PublicEnemyVitality>;
    legalActions: CombatAction[];
    yourHeroId: string | null;
    paused: boolean;
    outcome?: GmEncounterOutcome;
    outcomeNote?: string;
  } | null;
}

export interface GmSessionSnapshot extends GmSessionSnapshotBase {
  viewerRole: "gm";
  privateNotes?: string;
  publishedEncounters: Array<{
    encounterId: string;
    revisionId: string;
    revisionNumber: number;
    title: string;
    mapPresetId: string;
    unitCount: number;
  }>;
  encounter: {
    encounterId: string;
    revisionId: string;
    revisionNumber: number;
    title: string;
    mapPresetId: string;
    scenePreset?: BoardScenePreset;
    combat: CombatState;
    unitControl: Record<string, GmUnitControl>;
    hiddenUnits: GmEncounterUnitSpec[];
    legalActions: CombatAction[];
    paused: boolean;
    outcome?: GmEncounterOutcome;
    outcomeNote?: string;
  } | null;
}

export type GmIntervention =
  | { kind: "adjust_hp"; combatantId: string; delta?: number; setHp?: number; reason: string }
  | {
      kind: "add_condition";
      combatantId: string;
      condition: Condition;
      durationRounds?: number | null;
      label?: string;
      reason: string;
    }
  | { kind: "remove_condition"; combatantId: string; condition: Condition; reason: string }
  | { kind: "move_token"; combatantId: string; position: Position; reason: string }
  | { kind: "set_initiative"; combatantId: string; total: number; reason: string }
  | { kind: "reveal_unit"; unitId: string; position?: Position; reason: string }
  | { kind: "skip_turn"; reason: string };

export type GmAdHocCheckInput =
  | {
      mode: "save";
      targetId: string;
      saveType: SaveType;
      dc: number;
      sourceLabel: string;
      visibility: "public" | "gm-secret";
      failDamage?: number;
    }
  | {
      mode: "skill";
      targetId: string;
      skillId: string;
      dc: number;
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
  | { type: "scene_move_hero"; heroId: string; position: Position }
  | { type: "scene_set_stance"; heroId: string; stance: HeroSceneStance }
  | { type: "scene_set_map"; mapPresetId: string }
  | { type: "scene_alert_party" }
  | { type: "soundboard_set_loops"; loops: string[]; volume?: number }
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
      fromCurrentScene?: boolean;
      seed?: number;
    }
  | { type: "combat_action"; action: CombatAction }
  | { type: "ai_step_action"; actorId?: string }
  | { type: "ai_play_unit_turn"; actorId?: string }
  | { type: "set_unit_control"; combatantId: string; control: GmUnitControl }
  | { type: "gm_intervene"; intervention: GmIntervention }
  | { type: "roll_check"; check: GmAdHocCheckInput }
  | { type: "pause_session"; reason?: string }
  | { type: "resume_session" }
  | { type: "finish_encounter"; outcome: GmEncounterOutcome; note?: string; returnToScene?: boolean }
  | { type: "rest_party"; fullHeal?: boolean; clearConditions?: boolean }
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
  | { type: "close_session" };

export interface GmAdHocCheckResult {
  outcome: CheckOutcome;
  summary: string;
  appliedDamage?: number;
}
