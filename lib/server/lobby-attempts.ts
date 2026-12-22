import { sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { LobbyError } from "./lobby-input";

// Lock the account bucket first. Throwing rolls back both reservations.
// Commit before doing any CPU work so a failed password still consumes a try.
export async function reserveAttempt(userId: string, roomId?: string) {
  const scopes: [string, number][] = roomId
    ? [
        ["join", 20],
        ["room:" + roomId, 5],
      ]
    : [["create", 10]];
  await db.transaction(async (tx) => {
    for (const [scope, limit] of scopes) {
      const result = await tx.execute(sql`
        insert into lobby_attempt (user_id, scope, window_start, attempts)
        values (${userId}, ${scope}, to_timestamp(floor(extract(epoch from now()) / 300) * 300), 1)
        on conflict (user_id, scope) do update set
          window_start = greatest(lobby_attempt.window_start, excluded.window_start),
          attempts = case when lobby_attempt.window_start < excluded.window_start
            then 1 else lobby_attempt.attempts + 1 end
        returning attempts, ceil(extract(epoch from window_start + interval '5 minutes' - now()))::int as wait
      `);
      const row = result.rows[0];
      if (Number(row.attempts) > limit)
        throw new LobbyError(
          "Limite de tentativas atingido.",
          429,
          Number(row.wait),
        );
    }
  });
}
