import { redactAnyspellPreparationFromBuild } from "@/lib/rules/anyspell";
import { projectInteractiveRollsForViewer } from "@/lib/rules/interactive-rolls";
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

  const viewerControlledActorIds = new Set(
    combatants.filter((c) => c.ownerId === you).map((c) => c.id),
  );
  return {
    ...combat,
    ...(combat.interactiveRolls
      ? {
          interactiveRolls: projectInteractiveRollsForViewer(combat.interactiveRolls, {
            viewerRole: "player",
            viewerUserId: you,
            pvpEnemyCombatantIds: enemyIds,
            viewerControlledActorIds,
          }),
        }
      : {}),
    combatants: combatants.map((c) => {
      if (c.team === viewerTeam) return c;
      const redacted = {
        ...c,
        hp: maskEnemyHp(c.hp),
        maxHp: 1,
        tempHp: 0,
        tempHpSources: undefined,
        turnResistance: undefined,
        turnUndeadLevel: undefined,
        turnUndeadMode: undefined,
        clericCureConversionEnabled: undefined,
        turnUndeadReligionBonus: undefined,
        turnUndeadGlory: undefined,
        turnUndeadHasHolySymbol: undefined,
        greaterTurningMax: undefined,
        greaterTurningRemaining: undefined,
        greaterTurningSpent: undefined,
        activeEffects: [],
        attackSequence: undefined,
        spells: [],
        spellSlots: [],
        casterProgressions: undefined,
        nonlethalDamage: 0,
      };
      // Em PvP, não revelar preparações privadas (incluindo escolha de Anyspell) do oponente
      delete redacted.preparedEntries;
      return redacted;
    }),
    log: (combat.log ?? []).map((entry) => {
      const hidesTarget = entry.targetId && enemyIds.has(entry.targetId);
      const hidesActor = !entry.targetId && entry.actorId && enemyIds.has(entry.actorId);
      if (!hidesTarget && !hidesActor) return entry;
      const cleaned = entry.message.replace(HP_ANNOTATION, "");
      if (cleaned === entry.message && entry.nonlethalTotal === undefined && entry.hpHealed === undefined) return entry;
      const nextEntry = { ...entry, message: cleaned };
      delete nextEntry.nonlethalTotal;
      delete nextEntry.hpHealed;
      return nextEntry;
    }),
  };
}

export function arenaPayload(
  record: Omit<ArenaRecord, "progressionPolicy" | "participants"> & {
    progressionPolicy?: ArenaRecord["progressionPolicy"];
    participants?: ArenaRecord["participants"];
  },
  you: string | null,
  title = record.title,
) {
  const progressionPolicy = record.progressionPolicy ?? "legacy-persistent";
  const combat =
    record.mode === "pvp"
      ? projectPvpCombatForViewer(record.combat, you)
      : record.combat;
  const viewerTeam = record.mode === "pvp" && record.combat.status === "active" && you
    ? record.combat.combatants.find((unit) => unit.ownerId === you)?.team
    : undefined;
  const privateEnemyIds = viewerTeam
    ? new Set(record.combat.combatants.filter((unit) => unit.team !== viewerTeam).map((unit) => unit.id))
    : null;
  return {
    id: record.id,
    title,
    mode: record.mode,
    progressionPolicy,
    sandbox: progressionPolicy === "sandbox",
    lobbyId: record.lobbyId,
    stage: record.stage,
    builds: privateEnemyIds ? record.builds.map((build) => privateEnemyIds.has(build.id) ? redactAnyspellPreparationFromBuild(build) : build) : record.builds,
    combat,
    version: record.version,
    reward: record.reward,
    damageHistory: record.damageHistory,
    trades: progressionPolicy === "sandbox" ? [] : record.trades,
    diceStyles: record.diceStyles ?? {},
    you,
    serverNowMs: Date.now(),
  };
}
