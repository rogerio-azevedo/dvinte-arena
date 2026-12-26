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

function sanitizeOnlineCombatBase(
  combat: CombatState,
  you: string | null,
  pvpEnemyIds?: ReadonlySet<string>,
): CombatState {
  const combatants = combat.combatants ?? [];
  const viewerControlledActorIds = you
    ? new Set(combatants.filter((c) => c.ownerId === you).map((c) => c.id))
    : undefined;
  return {
    ...combat,
    seed: 0,
    rngState: 0,
    actionLog: [],
    ...(combat.interactiveRolls
      ? {
          interactiveRolls: projectInteractiveRollsForViewer(combat.interactiveRolls, {
            viewerRole: "player",
            viewerUserId: you,
            ...(pvpEnemyIds && pvpEnemyIds.size > 0
              ? { pvpEnemyCombatantIds: pvpEnemyIds }
              : {}),
            viewerControlledActorIds,
          }),
        }
      : {}),
  };
}

function projectPvpCombatForViewer(
  combat: CombatState,
  you: string | null,
): CombatState {
  if (combat.status !== "active" || !you) {
    return sanitizeOnlineCombatBase(combat, you);
  }
  const combatants = combat.combatants ?? [];
  const viewerTeam: Team | null =
    combatants.find((c) => c.ownerId === you)?.team ?? null;
  if (!viewerTeam) return sanitizeOnlineCombatBase(combat, you);

  const enemyIds = new Set(
    combatants.filter((c) => c.team !== viewerTeam).map((c) => c.id),
  );
  if (enemyIds.size === 0) return sanitizeOnlineCombatBase(combat, you);

  const base = sanitizeOnlineCombatBase(combat, you, enemyIds);
  const nameById = new Map(combatants.map((c) => [c.id, c.name]));

  return {
    ...base,
    initiative: (combat.initiative ?? []).map((entry) =>
      enemyIds.has(entry.id)
        ? { id: entry.id, total: entry.total, dex: 10 }
        : { ...entry },
    ),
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
      delete redacted.pendingSpellCast;
      return redacted;
    }),
    log: (combat.log ?? []).map((entry) => {
      const enemyActor = Boolean(entry.actorId && enemyIds.has(entry.actorId));
      const enemyTarget = Boolean(entry.targetId && enemyIds.has(entry.targetId));
      const request = combat.interactiveRolls?.recentResolved.find(r => r.id === entry.rollRequestId);
      const enemyRequest = Boolean(request && enemyIds.has(request.actorId));

      // Em PvP, testes opostos nunca vazam bônus/total/dado privado do oponente (em nenhum dos lados)
      if (entry.opposed && (enemyActor || enemyTarget)) {
        const nextOpposed = { ...entry.opposed };
        if (enemyActor) {
          nextOpposed.actorRoll = 0;
          nextOpposed.actorBonus = 0;
          nextOpposed.actorTotal = 0;
        }
        if (enemyTarget) {
          if (nextOpposed.targetRoll !== undefined) nextOpposed.targetRoll = 0;
          if (nextOpposed.targetBonus !== undefined) nextOpposed.targetBonus = 0;
          if (nextOpposed.targetTotal !== undefined) nextOpposed.targetTotal = 0;
        }
        const viewerWon = enemyActor
          ? entry.opposed.winner !== "actor"
          : entry.opposed.winner === "actor";
        const viewerName = enemyActor
          ? (entry.targetId ? nameById.get(entry.targetId) : undefined) ?? "Defensor"
          : (entry.actorId ? nameById.get(entry.actorId) : undefined) ?? "Atacante";
        const nextEntry = {
          ...entry,
          opposed: nextOpposed,
          message: `${viewerName}: ${viewerWon ? "venceu" : "falhou"} o teste oposto.${entry.fallbackNoticePt ? ` [${entry.fallbackNoticePt}]` : ""}`,
        };
        if (enemyActor || enemyTarget) {
          delete nextEntry.dice;
          delete nextEntry.bonus;
          delete nextEntry.total;
          delete nextEntry.modifiers;
        }
        delete nextEntry.check;
        return nextEntry;
      }

      // Em PvP, rolagens interativas/iniciativa/saves de inimigos não vazam bônus/modificadores/totais privados
      if (
        (enemyRequest || enemyActor) &&
        (entry.rollRequestId || entry.type === "initiative" || entry.type === "save")
      ) {
        const actorName = nameById.get(request?.actorId ?? entry.actorId ?? "") ?? "Oponente";
        const nextEntry = {
          ...entry,
          message:
            entry.type === "initiative"
              ? `${actorName} rolou iniciativa.${entry.fallbackNoticePt ? ` [${entry.fallbackNoticePt}]` : ""}`
              : `${actorName}: teste resolvido.${entry.fallbackNoticePt ? ` [${entry.fallbackNoticePt}]` : ""}`,
        };
        delete nextEntry.dice;
        delete nextEntry.bonus;
        delete nextEntry.total;
        delete nextEntry.natural;
        delete nextEntry.modifiers;
        delete nextEntry.check;
        delete nextEntry.opposed;
        delete nextEntry.rollRequestId;
        delete nextEntry.nonlethalTotal;
        delete nextEntry.hpHealed;
        return nextEntry;
      }

      // Em teste onde o alvo é inimigo PvP e há rollRequestId/check, oculta detalhes privados do oponente
      if (!enemyActor && enemyTarget && entry.rollRequestId && entry.check) {
        const nextEntry = {
          ...entry,
          message: entry.message.replace(/\s*\(\d+\s*×\s*\d+\)|\s*×\s*[^.]+/g, ""),
        };
        delete nextEntry.check;
        return nextEntry;
      }

      const hidesTarget = enemyTarget;
      const hidesActor = !entry.targetId && enemyActor;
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
      : sanitizeOnlineCombatBase(record.combat, you);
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
