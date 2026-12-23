import type { ArenaRecord } from "./models";

export function arenaPayload(
  record: ArenaRecord,
  you: string | null,
  title = record.title,
) {
  return {
    id: record.id,
    title,
    mode: record.mode,
    lobbyId: record.lobbyId,
    stage: record.stage,
    builds: record.builds,
    combat: record.combat,
    version: record.version,
    reward: record.reward,
    damageHistory: record.damageHistory,
    trades: record.trades,
    you,
  };
}
