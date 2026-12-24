import { LOBBY_PRESENCE_TTL_MS } from "./lobby-presence";
import { sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import {
  DEFAULT_ARENA_DIFFICULTY,
  isArenaDifficulty,
  type ArenaDifficulty,
} from "@/lib/game/arena-difficulty";
import { MAX_STAGE } from "@/lib/game/progression";
import { MAX_LOBBY_PLAYERS } from "./lobby-rules";
import { LobbyError } from "./lobby-input";
import { pruneOpenLobbies } from "./lobbies";

export type RoomStatus = "open" | "full" | "running" | "paused" | "closed";

export type RoomSummary = {
  code: string;
  name: string;
  mode: "arena";
  difficulty: ArenaDifficulty;
  status: RoomStatus;
  occupancy: number;
  onlineCount: number;
  capacity: number;
  protected: boolean;
  member: boolean;
  isHost: boolean;
  hostAlias?: string;
  partySize?: number;
  arenaMode?: "multiplayer" | "pvp";
  stage?: number;
  maxStage?: number;
  arenaStatus?: "active" | "party_won" | "party_lost";
};
export type Directory = { rooms: RoomSummary[]; hasNext: boolean };
const PAGE_SIZE = 24;

type DirectoryRow = {
  code: string;
  name: string;
  mode: "arena";
  difficulty: string;
  status: RoomStatus;
  occupancy: number;
  onlineCount: number;
  capacity: number;
  partySize: number | null;
  protected: boolean;
  member: boolean;
  isHost: boolean;
  hostAlias: string | null;
  arenaMode: "multiplayer" | "pvp" | null;
  stage: number | null;
  maxStage: number | null;
  arenaStatus: "active" | "party_won" | "party_lost" | null;
};

export function deriveRoomStatus(input: {
  rawStatus: "open" | "running" | "closed";
  activeCount: number;
  capacity?: number;
  arenaExists?: boolean;
  arenaMode?: "multiplayer" | "pvp" | null;
  arenaStatus?: "active" | "party_won" | "party_lost" | null;
  stage?: number | null;
  settledStage?: number | null;
}): RoomStatus {
  const capacity = input.capacity ?? MAX_LOBBY_PLAYERS;
  if (input.rawStatus === "open") {
    return input.activeCount >= capacity ? "full" : "open";
  }
  if (input.rawStatus !== "running") return "closed";
  if (input.activeCount > 0) return "running";
  if (!input.arenaExists) return "closed";
  const isFinishedCoop =
    input.arenaMode !== "pvp" &&
    (input.arenaStatus === "party_lost" ||
      (input.arenaStatus === "party_won" &&
        (input.stage ?? 0) >= MAX_STAGE &&
        input.settledStage === input.stage));
  return isFinishedCoop ? "closed" : "paused";
}

export function normalizeDirectoryRow(row: DirectoryRow): RoomSummary {
  const summary: RoomSummary = {
    code: row.code,
    name: row.name,
    mode: row.mode,
    difficulty: isArenaDifficulty(row.difficulty)
      ? row.difficulty
      : DEFAULT_ARENA_DIFFICULTY,
    status: row.status,
    occupancy: row.occupancy,
    onlineCount: row.onlineCount,
    capacity: row.capacity,
    protected: row.protected,
    member: row.member,
    isHost: row.isHost,
  };
  if (row.hostAlias) summary.hostAlias = row.hostAlias;
  if (row.partySize !== null) summary.partySize = row.partySize;
  if (row.arenaMode) summary.arenaMode = row.arenaMode;
  if (row.stage !== null) summary.stage = row.stage;
  if (row.maxStage !== null) summary.maxStage = row.maxStage;
  if (row.arenaStatus) summary.arenaStatus = row.arenaStatus;
  return summary;
}

export async function listRooms(
  userId: string,
  params: URLSearchParams,
): Promise<Directory> {
  const page = Number(params.get("page") ?? "1");
  const status = params.get("status") ?? "all";
  const occupancy = params.get("occupancy") ?? "all";
  const mode = params.get("mode") ?? "all";
  const rawDifficulty = params.get("difficulty") ?? "all";
  const difficulty =
    rawDifficulty === "standard" ? DEFAULT_ARENA_DIFFICULTY : rawDifficulty;
  if (
    !Number.isInteger(page) ||
    page < 1 ||
    page > 100000 ||
    !["all", "open", "full", "running", "paused", "closed"].includes(status) ||
    !["all", "available", "full"].includes(occupancy) ||
    !["all", "arena", "coop"].includes(mode) ||
    (difficulty !== "all" && !isArenaDifficulty(difficulty))
  )
    throw new LobbyError("Filtro inválido.");
  if (mode === "coop") return { rooms: [], hasNext: false };

  await pruneOpenLobbies();

  const result = await db.execute<DirectoryRow>(sql`
    with aggregated as (
      select l.code, coalesce(l.name, 'Sala ' || l.code) as name,
        'arena' as mode,
        coalesce(l.difficulty, ${DEFAULT_ARENA_DIFFICULTY}) as difficulty,
        greatest(l.updated_at, coalesce(a.updated_at, l.updated_at)) as updated_at,
        l.status as raw_status,
        count(p.user_id)::int as total_count,
        count(p.user_id) filter (where p.last_seen_at > clock_timestamp() - (${LOBBY_PRESENCE_TTL_MS} * interval '1 millisecond'))::int as active_count,
        l.password_hash is not null as protected,
        coalesce(bool_or(p.user_id = ${userId} and (l.status <> 'open' or p.last_seen_at > clock_timestamp() - (${LOBBY_PRESENCE_TTL_MS} * interval '1 millisecond'))), false) as member,
        (l.host_id = ${userId}) as "isHost",
        case when l.password_hash is null then 'Guardião ' || l.code end as "hostAlias",
        case
          when l.status = 'running' and a.mode in ('multiplayer', 'pvp') then a.mode
          when l.pvp_teams is not null then 'pvp'
          else null
        end as "arenaMode",
        case
          when l.status = 'running' and a.id is not null and a.mode <> 'pvp' then a.stage
          else null
        end as stage,
        case
          when l.status = 'running' and a.id is not null and a.mode <> 'pvp' then ${MAX_STAGE}::int
          else null
        end as "maxStage",
        case
          when l.status = 'running' and a.id is not null then a.status
          else null
        end as "arenaStatus",
        (
          l.status = 'running'
          and (
            a.id is null
            or (
              a.mode <> 'pvp'
              and (
                a.status = 'party_lost'
                or (a.status = 'party_won' and a.stage >= ${MAX_STAGE} and a.settled_stage = a.stage)
              )
            )
          )
        ) as arena_finished
      from lobby l
      left join lobby_player p on p.lobby_id = l.id
      left join arena a on a.id = l.arena_id
      group by l.id, a.id
    ),
    rooms as (
      select code, name, mode, difficulty, updated_at, raw_status, total_count,
        case
          when raw_status = 'open' and active_count >= ${MAX_LOBBY_PLAYERS} then 'full'
          when raw_status = 'open' then 'open'
          when raw_status = 'running' and active_count > 0 then 'running'
          when raw_status = 'running' and arena_finished then 'closed'
          when raw_status = 'running' then 'paused'
          else 'closed'
        end as status,
        case
          when raw_status = 'open' then active_count
          when raw_status = 'running' and not (arena_finished and active_count = 0) then active_count
          else 0
        end as occupancy,
        case
          when raw_status = 'open' then active_count
          when raw_status = 'running' and not (arena_finished and active_count = 0) then active_count
          else 0
        end as "onlineCount",
        ${MAX_LOBBY_PLAYERS}::int as capacity,
        case when raw_status = 'running' then total_count else null end as "partySize",
        protected, member, "isHost", "hostAlias", "arenaMode", stage, "maxStage", "arenaStatus"
      from aggregated
      where raw_status <> 'open' or active_count > 0
    )
    select code, name, mode, difficulty, status, occupancy, "onlineCount", capacity, "partySize",
      protected, member, "isHost", "hostAlias", "arenaMode", stage, "maxStage", "arenaStatus"
    from rooms
    where ${status === "all" ? sql`status <> 'closed'` : sql`status = ${status}`}
    and ${
      difficulty === "all"
        ? sql`true`
        : sql`difficulty = ${difficulty} and ("arenaMode" is null or "arenaMode" <> 'pvp')`
    }
    and ${
      occupancy === "available"
        ? sql`status = 'open'`
        : occupancy === "full"
          ? sql`(status = 'full' or (raw_status = 'running' and total_count >= capacity))`
          : sql`true`
    }
    order by case status when 'open' then 1 when 'full' then 2 when 'running' then 3 when 'paused' then 4 else 5 end,
      updated_at desc, code
    limit ${PAGE_SIZE + 1} offset ${(page - 1) * PAGE_SIZE}
  `);
  return {
    rooms: result.rows.slice(0, PAGE_SIZE).map(normalizeDirectoryRow),
    hasNext: result.rows.length > PAGE_SIZE,
  };
}
