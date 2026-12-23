import { LOBBY_PRESENCE_TTL_MS } from "./lobby-presence";
import { sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { MAX_LOBBY_PLAYERS } from "./lobby-rules";
import { LobbyError } from "./lobby-input";

export type RoomSummary = {
  code: string;
  name: string;
  mode: "arena";
  difficulty: "standard";
  status: "open" | "full" | "running" | "closed";
  occupancy: number;
  onlineCount: number | null;
  capacity: number;
  protected: boolean;
  member: boolean;
  hostAlias?: string;
};
export type Directory = { rooms: RoomSummary[]; hasNext: boolean };
const PAGE_SIZE = 24;

export async function listRooms(
  userId: string,
  params: URLSearchParams,
): Promise<Directory> {
  const page = Number(params.get("page") ?? "1");
  const status = params.get("status") ?? "all";
  const occupancy = params.get("occupancy") ?? "all";
  const mode = params.get("mode") ?? "all";
  if (
    !Number.isInteger(page) ||
    page < 1 ||
    page > 100000 ||
    !["all", "open", "full", "running", "closed"].includes(status) ||
    !["all", "available", "full"].includes(occupancy) ||
    !["all", "arena", "coop"].includes(mode) ||
    !["all", "standard"].includes(params.get("difficulty") ?? "all")
  )
    throw new LobbyError("Filtro inválido.");
  if (mode === "coop") return { rooms: [], hasNext: false };

  const result = await db.execute<RoomSummary>(sql`
    with rooms as (
      select l.code, coalesce(l.name, 'Sala ' || l.code) as name,
        'arena' as mode, 'standard' as difficulty, l.updated_at,
        case when l.status = 'open' and count(p.user_id) >= ${MAX_LOBBY_PLAYERS}
          then 'full' else l.status end as status,
        count(p.user_id)::int as occupancy, ${MAX_LOBBY_PLAYERS}::int as capacity,
        case when l.status = 'open' then count(p.user_id) filter (where p.last_seen_at > now() - (${LOBBY_PRESENCE_TTL_MS} * interval '1 millisecond'))::int else null end as "onlineCount",
        l.password_hash is not null as protected,
        coalesce(bool_or(p.user_id = ${userId}),false) as member,
        case when l.password_hash is null then 'Guardião ' || l.code end as "hostAlias"
      from lobby l left join lobby_player p on p.lobby_id = l.id
      group by l.id
    )
    select code,name,mode,difficulty,status,occupancy,"onlineCount",capacity,protected,member,"hostAlias"
    from rooms
    where ${status === "all" ? sql`true` : sql`status = ${status}`}
    and ${occupancy === "available" ? sql`status = 'open'` : occupancy === "full" ? sql`occupancy >= capacity` : sql`true`}
    order by case status when 'open' then 1 when 'full' then 2 when 'running' then 3 else 4 end,
      updated_at desc, code
    limit ${PAGE_SIZE + 1} offset ${(page - 1) * PAGE_SIZE}
  `);
  return {
    rooms: result.rows
      .slice(0, PAGE_SIZE)
      .map((row) => ({ ...row, hostAlias: row.hostAlias ?? undefined })),
    hasNext: result.rows.length > PAGE_SIZE,
  };
}
