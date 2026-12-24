import type { ArenaDifficulty } from "@/lib/game/arena-difficulty";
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
  readyIds: string[];
  status: "open" | "running" | "closed";
  arenaId?: string;
  startsAt?: number;
  version: number;
}

export interface ArenaRecord {
  id: string;
  mode: "hotseat" | "multiplayer" | "pvp";
  lobbyId?: string;
  stage: number;
  seed: number;
  builds: CharacterBuild[];
  combat: CombatState;
  title: string;
  log: CombatAction[];
  version: number;
  settledStage: number | null;
  reward: StageReward | null;
  damageHistory: DamageTally;
  trades: ArenaTrade[];
  updatedAt: Date;
}
