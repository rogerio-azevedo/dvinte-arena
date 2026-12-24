import type { CombatState, Team } from "@/lib/rules/types";
import type { ArenaRecord } from "./models";

const HP_ANNOTATION = /\s*\((?:PV|agora)\s*-?\d+\)|\s*\(Contusão\s+\d+[^)]*\)/g;

function maskEnemyHp(hp: number): number {
  if (hp > 0) return 1;
  if (hp === 0) return 0;
  if (hp > -10) return -1;
  return -10;
}

function projectPvpCombatForViewer(
  combat: CombatState,
  you: string | null,
): CombatState {
  if (combat.status !== "active" || !you) return combat;
  const combatants = combat.combatants ?? [];
  const viewerTeam: Team | null =
    combatants.find((c) => c.ownerId === you)?.team ?? null;
  if (!viewerTeam) return combat;

  const enemyIds = new Set(
    combatants.filter((c) => c.team !== viewerTeam).map((c) => c.id),
  );
  if (enemyIds.size === 0) return combat;

  return {
    ...combat,
    combatants: combatants.map((c) =>
      c.team === viewerTeam
        ? c
        : {
            ...c,
            hp: maskEnemyHp(c.hp),
            maxHp: 1,
            nonlethalDamage: 0,
          },
    ),
    log: (combat.log ?? []).map((entry) => {
      const hidesTarget = entry.targetId && enemyIds.has(entry.targetId);
      const hidesActor = !entry.targetId && entry.actorId && enemyIds.has(entry.actorId);
      if (!hidesTarget && !hidesActor) return entry;
      const cleaned = entry.message.replace(HP_ANNOTATION, "");
      if (cleaned === entry.message && entry.nonlethalTotal === undefined) return entry;
      const nextEntry = { ...entry, message: cleaned };
      delete nextEntry.nonlethalTotal;
      return nextEntry;
    }),
  };
}

export function arenaPayload(
  record: ArenaRecord,
  you: string | null,
  title = record.title,
) {
  const combat =
    record.mode === "pvp"
      ? projectPvpCombatForViewer(record.combat, you)
      : record.combat;
  return {
    id: record.id,
    title,
    mode: record.mode,
    lobbyId: record.lobbyId,
    stage: record.stage,
    builds: record.builds,
    combat,
    version: record.version,
    reward: record.reward,
    damageHistory: record.damageHistory,
    trades: record.trades,
    you,
  };
}
