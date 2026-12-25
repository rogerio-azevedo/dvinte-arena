import type { ArenaDifficulty } from "@/lib/game/arena-difficulty";
import type { DiceCustomization } from "@/lib/dice3d/styles";
import type {
  ArenaParticipantSourceKind,
  ArenaProgressionPolicy,
  PlayableHeroRef,
} from "@/lib/game/arena-sandbox";
import type { DamageTally } from "@/lib/game/damage-meter";
import type { ArenaTrade } from "@/lib/game/trade";
import type { CharacterBuild, CombatAction, CombatState, StageReward } from "@/lib/rules/types";

export interface LobbyRecord {
  pvpTeams?: import("@/lib/game/pvp").PvpTeams;
  lastSeenAt?: Record<string, number>;
  id: string;
  code: string;
  name?: string;
  difficulty?: ArenaDifficulty;
  protected?: boolean;
  hostId: string;
  playerIds: string[];
  characterIds: Record<string, string>;
  heroRefs?: Record<string, PlayableHeroRef>;
  heroRevisions?: Record<string, string>;
  readyIds: string[];
  status: "open" | "running" | "closed";
  arenaId?: string;
  startsAt?: number;
  version: number;
}

export interface ArenaParticipantRecord {
  userId: string;
  instanceId: string;
  sourceKind: ArenaParticipantSourceKind;
  characterId: string | null;
  sourceCharacterId: string | null;
  sourceCampaignId: string | null;
  sourceGmHeroId: string | null;
  sourceRevision: string | null;
  buildSnapshot: CharacterBuild;
  initialBuildSnapshot?: CharacterBuild | null;
}

export interface ArenaRecord {
  id: string;
  mode: "hotseat" | "multiplayer" | "pvp";
  progressionPolicy: ArenaProgressionPolicy;
  lobbyId?: string;
  stage: number;
  seed: number;
  builds: CharacterBuild[];
  participants: ArenaParticipantRecord[];
  combat: CombatState;
  title: string;
  log: CombatAction[];
  version: number;
  settledStage: number | null;
  reward: StageReward | null;
  damageHistory: DamageTally;
  trades: ArenaTrade[];
  diceStyles?: Record<string, DiceCustomization>;
  updatedAt: Date;
}
