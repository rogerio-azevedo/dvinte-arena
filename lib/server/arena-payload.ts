import type { ArenaRecord } from "./models";

export function arenaPayload(
  record: ArenaRecord,
  you: string | null,
  title = record.title,
) {
  return {
    id: record.id,
    title,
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
