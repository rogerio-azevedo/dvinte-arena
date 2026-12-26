import { redactAnyspellPreparationFromBuild } from "@/lib/rules/anyspell";
import { projectInteractiveRollsForViewer } from "@/lib/rules/interactive-rolls";
import { combatantVisionObserver } from "@/lib/rules/combat-vision";
import { getEffectiveZoneCells, glitterdustHidePenalty } from "@/lib/rules/spells/p2-rules";
import { combatantElevationFeet } from "@/lib/rules/terrain";
import { isCombatantInvisible, isTargetPreciselyDetected } from "@/lib/rules/vision";
import { visionMagicSuppressedAt } from "@/lib/rules/vision-magic";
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

  // Lote P2: em PvP, oponentes invisíveis ou ocultos atrás de névoa/Sleet Storm sem detecção real
  // nunca vazam ID, coordenadas, iniciativa, log, lastMove ou pendingSpellCast no payload do adversário.
  const viewerAllies = combatants.filter((c) => c.team === viewerTeam);
  const hiddenEnemyIds = new Set<string>();
  const hasSpatialMap = Boolean(
    combat.map &&
      typeof combat.map.width === "number" &&
      typeof combat.map.height === "number" &&
      viewerAllies.every((ally) => Boolean(ally.position)),
  );
  const hasFogZones = Boolean(combat.zones?.some((z) => z.expiresRound >= combat.round && z.obscuresVision));
  const hasPotentiallyHiddenEnemy =
    hasFogZones ||
    combatants.some(
      (enemy) =>
        enemy.team !== viewerTeam &&
        Boolean(enemy.activeEffects?.length) &&
        isCombatantInvisible(enemy, false),
    );
  if (hasSpatialMap && hasPotentiallyHiddenEnemy) {
    const observers = viewerAllies.map((ally) =>
      combatantVisionObserver(combat.map, ally, undefined, combat),
    );
    const allOpen = {
      enabled: false,
      width: combat.map.width,
      height: combat.map.height,
      cells: new Uint8Array(combat.map.width * combat.map.height).fill(4),
    };
    const emptyOverride = { forcedVisible: [], forcedHidden: [] };
    for (const enemy of combatants) {
      if (enemy.team === viewerTeam || !enemy.position) continue;
      const suppressed = visionMagicSuppressedAt(combat, enemy);
      const inv = isCombatantInvisible(enemy, suppressed);
      if (!inv && !hasFogZones) continue;
      const target = {
        position: enemy.position,
        size: enemy.size ?? "medium",
        elevationFeet: combatantElevationFeet(combat.map, enemy),
        invisible: inv,
      };
      const detected = observers.some((observer) =>
        isTargetPreciselyDetected({
          map: combat.map,
          observer,
          visualProjection: allOpen,
          target,
          gmOverride: emptyOverride,
          combat,
          hidePenalty: glitterdustHidePenalty(enemy, suppressed),
        }),
      );
      if (!detected) hiddenEnemyIds.add(enemy.id);
    }
  }

  const projectedCombatants = combatants
    .filter((c) => !hiddenEnemyIds.has(c.id))
    .map((c) => {
      if (c.team === viewerTeam) {
        if (
          c.pendingSpellCast &&
          ((c.pendingSpellCast.targetId && hiddenEnemyIds.has(c.pendingSpellCast.targetId)) ||
            c.pendingSpellCast.targetIds?.some((id) => hiddenEnemyIds.has(id)))
        ) {
          const safeAlly = { ...c };
          delete safeAlly.pendingSpellCast;
          return safeAlly;
        }
        return c;
      }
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
        pendingSpellCast: undefined,
        spells: [],
        spellSlots: [],
        casterProgressions: undefined,
        nonlethalDamage: 0,
      };
      // Em PvP, não revelar preparações privadas (incluindo escolha de Anyspell) do oponente
      delete redacted.preparedEntries;
      delete redacted.pendingSpellCast;
      return redacted;
    });
  const visibleIds = new Set(projectedCombatants.map((c) => c.id));
  const projectedInitiative = (combat.initiative ?? []).filter((entry) => visibleIds.has(entry.id));
  const currentId = combat.initiative?.[combat.turnIndex]?.id;
  const projectedTurnIndex = Math.max(
    0,
    projectedInitiative.findIndex((entry) => entry.id === currentId),
  );

  return {
    ...base,
    turnIndex: hiddenEnemyIds.size > 0 ? projectedTurnIndex : combat.turnIndex,
    initiative: (hiddenEnemyIds.size > 0 ? projectedInitiative : combat.initiative).map(entry => enemyIds.has(entry.id) ? { id: entry.id, total: entry.total, dex: 10 } : {...entry}),
    combatants: projectedCombatants,
    lastMove:
      combat.lastMove && hiddenEnemyIds.has(combat.lastMove.actorId)
        ? undefined
        : combat.lastMove,
    pendingAoo:
      combat.pendingAoo &&
      (hiddenEnemyIds.has(combat.pendingAoo.reactorId) || hiddenEnemyIds.has(combat.pendingAoo.moverId))
        ? undefined
        : combat.pendingAoo,
    holds: combat.holds?.filter((h) => !hiddenEnemyIds.has(h.grapplerId) && !hiddenEnemyIds.has(h.targetId)),
    zones: combat.zones?.map((zone, idx) => {
      const hidesOrigin =
        hiddenEnemyIds.has(zone.sourceActorId) ||
        Boolean(zone.anchorActorId && hiddenEnemyIds.has(zone.anchorActorId));
      const cells = getEffectiveZoneCells(combat, zone);
      if (!hidesOrigin) return { ...zone, cells };
      return {
        ...zone,
        id: `zona-oculta:${idx}`,
        sourceActorId: "origem-oculta",
        anchorActorId: undefined,
        origin: undefined,
        cells,
        label: zone.kind === "silence" ? "Silêncio mágico" : "Área afetada",
      };
    }),
    log: (combat.log ?? []).filter(entry =>
      !(entry.actorId && hiddenEnemyIds.has(entry.actorId)) &&
      !(entry.targetId && hiddenEnemyIds.has(entry.targetId))
    ).map((entry) => {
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
