import { projectPendingHellfireShield } from "@/lib/rules/hellfire-shield-projection";
import { stripPrivateSummonFields, isTemporarySummon } from "@/lib/rules/spells/p3b-summoning/state-projection";
import { projectInteractiveRollsForViewer } from "@/lib/rules/interactive-rolls";
import { redactAnyspellPreparationFromBuild } from "@/lib/rules/anyspell";
import { computeHiddenEnemyIdsForTeam } from "@/lib/rules/combat-vision";
import { getVisibleFlankingHints } from "@/lib/rules/combat/engine";
import { sanitizeActiveEffectsForViewer } from "@/lib/rules/effective-sheet";
import { getEffectiveZoneCells } from "@/lib/rules/spells/p2-rules";
import { remapProjectedAttackSequence } from "@/lib/rules/combat/attack-sequence-projection";
import type { CharacterBuild, CombatAction, CombatState, Team } from "@/lib/rules/types";
import type { ArenaRecord } from "./models";
import { projectSandboxMajorCloakContext } from "./arena-sandbox/major-cloak";

const HP_ANNOTATION = /\s*\((?:PV|agora)\s*-?\d+\)|\s*\(Contusão\s+\d+[^)]*\)/g;

const NEUTRAL_PVP_SCORES = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 } as const;

/**
 * Redige detalhes táticos privados da ficha de um oponente VISÍVEL em PvP ativo
 * (grimório, preparos/Anyspell, atributos reais, talentos, perícias, mochila/inventário),
 * mantendo apenas metadados públicos necessários para HUD (nome, raça/classe/nível, retrato/token).
 */
function redactVisibleEnemyBuildForActivePvp(build: CharacterBuild): CharacterBuild {
  const base = redactAnyspellPreparationFromBuild(build);
  return {
    id: base.id,
    name: base.name,
    raceId: base.raceId,
    classId: base.classId,
    level: base.level,
    alignment: base.alignment,
    baseScores: { ...NEUTRAL_PVP_SCORES },
    skillRanks: {},
    feats: [],
    weaponId: base.weaponId,
    secondaryWeaponId: base.secondaryWeaponId,
    armorId: base.armorId,
    shieldId: base.shieldId,
    spells: [],
    xp: 0,
    ...(base.ownerId ? { ownerId: base.ownerId } : {}),
    ...(base.ownerName ? { ownerName: base.ownerName } : {}),
    ...(base.tokenId ? { tokenId: base.tokenId } : {}),
    ...(base.portrait ? { portrait: base.portrait } : {}),
    ...(base.profile ? { profile: base.profile } : {}),
  };
}

function maskEnemyHp(hp: number): number {
  if (hp > 0) return 1;
  if (hp === 0) return 0;
  if (hp > -10) return -1;
  return -10;
}

/**
 * Calcula canonicamente os IDs de oponentes não percebidos pelo time do usuário
 * (invisibilidade mágica SRD ou ocultos atrás de zonas de névoa/Sleet Storm sem detecção real).
 * Compartilhado entre projeção de payload PvP e validação pré-ação da rota de ação.
 */
export function computeHiddenEnemyIdsForArenaViewer(
  combat: CombatState,
  you: string | null,
): Set<string> {
  const hiddenEnemyIds = new Set<string>();
  if (combat.status !== "active" || !you) return hiddenEnemyIds;
  const combatants = combat.combatants ?? [];
  const viewerTeam: Team | null =
    combatants.find((c) => c.ownerId === you)?.team ?? null;
  if (!viewerTeam) return hiddenEnemyIds;

  return computeHiddenEnemyIdsForTeam(combat, viewerTeam);
}

/** Valida antes de aplicar/gastar recursos que nenhum alvo/sequência/reação mira um inimigo não percebido. */
export function arenaActionTargetsPerceived(
  combat: CombatState,
  action: CombatAction,
  hiddenEnemyIds: ReadonlySet<string>,
): boolean {
  if (hiddenEnemyIds.size === 0) return true;
  if (action.targetId && hiddenEnemyIds.has(action.targetId)) return false;
  if (action.targetIds?.some((tid) => hiddenEnemyIds.has(tid))) return false;
  if (action.sequence?.some((step) => hiddenEnemyIds.has(step.targetId))) return false;
  if (action.holdId) {
    const hold = combat.holds?.find((h) => h.id === action.holdId);
    if (hold && (hiddenEnemyIds.has(hold.grapplerId) || hiddenEnemyIds.has(hold.targetId))) {
      return false;
    }
  }
  if (action.type === "aoo" && combat.pendingAoo && hiddenEnemyIds.has(combat.pendingAoo.moverId)) {
    return false;
  }
  if (
    action.type === "hellfire-shield-react" &&
    combat.pendingHellfireShield &&
    hiddenEnemyIds.has(combat.pendingHellfireShield.attackerId)
  ) {
    return false;
  }
  return true;
}

function sanitizeOnlineCombatBase(
  combat: CombatState,
  you: string | null,
  pvpEnemyIds?: ReadonlySet<string>,
  hiddenCombatantIds?: ReadonlySet<string>,
): CombatState {
  const combatants = combat.combatants ?? [];
  const viewerControlledActorIds = you
    ? new Set(combatants.filter((c) => c.ownerId === you).map((c) => c.id))
    : undefined;
  return {
    ...combat,
    flankingHints: viewerControlledActorIds?.size
      ? getVisibleFlankingHints(combat, new Set(combatants.filter(c => !hiddenCombatantIds?.has(c.id)).map(c => c.id)))
      : [],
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
            ...(hiddenCombatantIds ? { hiddenCombatantIds, hiddenCombatantNames: combatants.filter(c=>hiddenCombatantIds.has(c.id)).map(c=>c.name), visibleCombatantIds: new Set(combatants.filter(c=>!hiddenCombatantIds.has(c.id)).map(c=>c.id)) } : {}),
          }),
        }
      : {}),
  };
}

function redactPvpSpellResistanceLogForCaster(
  entry: CombatState["log"][number],
  nameById: ReadonlyMap<string, string>,
): CombatState["log"][number] {
  const nextEntry = structuredClone(entry);
  const isSpellImmunity =
    entry.check?.sourceLabel === "Imunidade à Magia" ||
    /Imunidade à Magia/i.test(entry.message);
  const actorName = (entry.actorId ? nameById.get(entry.actorId) : undefined) ?? "Conjurador";
  const targetName = (entry.targetId ? nameById.get(entry.targetId) : undefined) ?? "Oponente";
  const fallbackSuffix = entry.fallbackNoticePt ? ` [${entry.fallbackNoticePt}]` : "";

  if (isSpellImmunity) {
    nextEntry.message = `${targetName} é imune à magia.${fallbackSuffix}`;
  } else {
    const passed =
      entry.check?.status === "success" ||
      (entry.total !== undefined && entry.dc !== undefined
        ? entry.total >= entry.dc
        : !/resiste à magia/i.test(entry.message));
    const d20 = entry.dice?.[0]?.value;
    const bonusStr =
      entry.bonus !== undefined
        ? entry.bonus >= 0
          ? `+ ${entry.bonus}`
          : `− ${Math.abs(entry.bonus)}`
        : "";
    const rollPart =
      d20 !== undefined && entry.total !== undefined
        ? ` (d20 ${d20} ${bonusStr} = ${entry.total})`
        : entry.total !== undefined
          ? ` (total ${entry.total})`
          : "";
    nextEntry.message = passed
      ? `${actorName} vence a Resistência à Magia de ${targetName}${rollPart}.${fallbackSuffix}`
      : `${targetName} resiste à magia de ${actorName}${rollPart}.${fallbackSuffix}`;
  }

  delete nextEntry.dc;
  delete nextEntry.check;
  delete nextEntry.opposed;
  delete nextEntry.nonlethalTotal;
  delete nextEntry.hpHealed;
  return nextEntry;
}

function projectPvpCombatForViewer(
  combat: CombatState,
  you: string | null,
): { combat: CombatState; currentActorHidden: boolean; hiddenEnemyIds: Set<string> } {
  const emptyHidden = new Set<string>();
  if (combat.status !== "active" || !you) {
    return { combat: sanitizeOnlineCombatBase(combat,you), currentActorHidden: false, hiddenEnemyIds: emptyHidden };
  }
  const combatants = combat.combatants ?? [];
  const viewerTeam: Team | null =
    combatants.find((c) => c.ownerId === you)?.team ?? null;
  if (!viewerTeam) {
    return { combat: sanitizeOnlineCombatBase(combat,you), currentActorHidden: false, hiddenEnemyIds: emptyHidden };
  }

  const enemyIds = new Set(
    combatants.filter((c) => c.team !== viewerTeam).map((c) => c.id),
  );
  if (enemyIds.size === 0 && !combatants.some(isTemporarySummon)) {
    return { combat: sanitizeOnlineCombatBase(combat,you), currentActorHidden: false, hiddenEnemyIds: emptyHidden };
  }

  // Lote P2: em PvP, oponentes invisíveis ou ocultos atrás de névoa/Sleet Storm sem detecção real
  // nunca vazam ID, coordenadas, iniciativa, log, actionLog, lastMove, reações ou efeitos aninhados.
  const hiddenEnemyIds = computeHiddenEnemyIdsForArenaViewer(combat, you);
  const base = sanitizeOnlineCombatBase(combat,you,enemyIds,hiddenEnemyIds);
  const nameById = new Map(combatants.map(c=>[c.id,c.name]));
  const hiddenUnits = combatants.filter((c) => hiddenEnemyIds.has(c.id));
  const visibleNames = new Set(
    combatants.filter((c) => !hiddenEnemyIds.has(c.id)).map((c) => c.name),
  );
  const referencesHidden = (value: string): boolean =>
    hiddenUnits.some(
      (u) =>
        value.includes(u.id) ||
        (u.name.length >= 3 && !visibleNames.has(u.name) && value.includes(u.name)),
    );

  const projectedCombatants = combatants
    .filter((c) => !hiddenEnemyIds.has(c.id))
    .map((c) => {
      if (c.team === viewerTeam) {
        const cloned = structuredClone(c);
        const isOwner = cloned.ownerId === you;
        if (cloned.activeEffects?.length) {
          cloned.activeEffects = sanitizeActiveEffectsForViewer(cloned.activeEffects, {
            viewerRole: "player",
            isOwner,
            hiddenActorIds: hiddenEnemyIds,
          }).map((effect, index) =>
            effect.sourceHiddenFromPlayers || referencesHidden(effect.id)
              ? {
                  ...effect,
                  id: `effect-oculto:${c.id}:${index}`,
                  ...(effect.label && referencesHidden(effect.label)
                    ? { label: "Efeito de origem oculta" }
                    : {}),
                  ...(effect.description && referencesHidden(effect.description)
                    ? { description: "Efeito de origem oculta" }
                    : {}),
                }
              : effect,
          );
        }
        if (
          cloned.pendingSpellCast &&
          ((!isOwner) ||
            (cloned.pendingSpellCast.targetId && hiddenEnemyIds.has(cloned.pendingSpellCast.targetId)) ||
            cloned.pendingSpellCast.targetIds?.some((id) => hiddenEnemyIds.has(id)) ||
            (cloned.pendingSpellCast.dispelEffectId &&
              referencesHidden(cloned.pendingSpellCast.dispelEffectId)))
        ) {
          delete cloned.pendingSpellCast;
        }
        if (
          cloned.activeTransformation?.casterActorId &&
          hiddenEnemyIds.has(cloned.activeTransformation.casterActorId)
        ) {
          delete cloned.activeTransformation.casterActorId;
          if (referencesHidden(cloned.activeTransformation.sourceLabelPt)) {
            cloned.activeTransformation.sourceLabelPt = "Origem oculta";
          }
        }
        if (cloned.companionMeta && hiddenEnemyIds.has(cloned.companionMeta.ownerCombatantId)) {
          delete cloned.companionMeta;
        }
        if (cloned.aooMovementFrom) {
          cloned.aooMovementFrom = cloned.aooMovementFrom.filter((id) => !hiddenEnemyIds.has(id));
        }
        if (cloned.springTargetId && hiddenEnemyIds.has(cloned.springTargetId)) {
          delete cloned.springTargetId;
        }
        if (
          cloned.activeCompanionCommand?.targetId &&
          hiddenEnemyIds.has(cloned.activeCompanionCommand.targetId)
        ) {
          delete cloned.activeCompanionCommand;
        }
        if (cloned.engulfedById && hiddenEnemyIds.has(cloned.engulfedById)) {
          delete cloned.engulfedById;
        }
        if (cloned.restraint && hiddenEnemyIds.has(cloned.restraint.binderId)) {
          cloned.restraint.binderId = "origem-oculta";
        }
        if (cloned.attackSequence?.rendHitsByTarget) {
          cloned.attackSequence.rendHitsByTarget = Object.fromEntries(
            Object.entries(cloned.attackSequence.rendHitsByTarget).filter(
              ([id]) => !hiddenEnemyIds.has(id),
            ),
          );
        }
        if (cloned.attackSequence?.rendHitAttackIdsByTarget) {
          cloned.attackSequence.rendHitAttackIdsByTarget = Object.fromEntries(
            Object.entries(cloned.attackSequence.rendHitAttackIdsByTarget).filter(([id]) => !hiddenEnemyIds.has(id)),
          );
        }
        if (cloned.attackSequence?.rendTriggeredTargets) {
          cloned.attackSequence.rendTriggeredTargets =
            cloned.attackSequence.rendTriggeredTargets.filter((id) => !hiddenEnemyIds.has(id));
        }
        if (cloned.tempHpSources) {
          cloned.tempHpSources = cloned.tempHpSources.filter(
            (source) => !referencesHidden(JSON.stringify(source)),
          );
        }
        return cloned;
      }
      const redacted = {
        ...c,
        hp: maskEnemyHp(c.hp),
        maxHp: 1,
        tempHp: 0,
        tempHpSources: undefined,
        weaponAlignmentSources: undefined,
        weaponAlignmentHpDeltaApplied: undefined,
        weaponElementCommands: undefined,
        weaponDefendingAllocation: undefined,
        spellResistance: 0,
        turnResistance: undefined,
        turnUndeadLevel: undefined,
        turnUndeadMode: undefined,
        clericCureConversionEnabled: undefined,
        clericInflictConversionEnabled: undefined,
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
        ...(c.aooMovementFrom
          ? { aooMovementFrom: c.aooMovementFrom.filter((id) => !hiddenEnemyIds.has(id)) }
          : {}),
        ...(c.springTargetId && hiddenEnemyIds.has(c.springTargetId)
          ? { springTargetId: undefined }
          : {}),
        ...(c.activeCompanionCommand?.targetId && hiddenEnemyIds.has(c.activeCompanionCommand.targetId)
          ? { activeCompanionCommand: undefined }
          : {}),
        ...(c.engulfedById && hiddenEnemyIds.has(c.engulfedById)
          ? { engulfedById: undefined }
          : {}),
        ...(c.restraint && hiddenEnemyIds.has(c.restraint.binderId)
          ? { restraint: { ...c.restraint, binderId: "origem-oculta" } }
          : {}),
        ...(c.companionMeta && hiddenEnemyIds.has(c.companionMeta.ownerCombatantId)
          ? { companionMeta: undefined }
          : {}),
      };
      // Em PvP, não revelar preparações privadas (incluindo escolha de Anyspell) do oponente
      delete redacted.preparedEntries;
      return redacted;
    });
  const visibleIds = new Set(projectedCombatants.map((c) => c.id));
  const projectedInitiative = (combat.initiative ?? []).filter((entry) => visibleIds.has(entry.id));
  const currentId = combat.initiative?.[combat.turnIndex]?.id;
  const currentActorHidden = Boolean(currentId && hiddenEnemyIds.has(currentId));
  const projectedTurnIndex = currentActorHidden
    ? -1
    : Math.max(0, projectedInitiative.findIndex((entry) => entry.id === currentId));

  if (hiddenEnemyIds.size > 0) {
    for (const unit of projectedCombatants) {
      if (!unit.attackSequence) continue;
      unit.attackSequence = remapProjectedAttackSequence(
        unit.attackSequence,
        combat.initiative,
        combat.turnIndex,
        projectedInitiative,
        projectedTurnIndex,
        currentActorHidden,
      );
    }
  }

  const safePendingAoo =
    combat.pendingAoo &&
    visibleIds.has(combat.pendingAoo.reactorId) &&
    visibleIds.has(combat.pendingAoo.moverId)
      ? {
          ...structuredClone(combat.pendingAoo),
          initiatorDamageBaseline:undefined,
          reason: referencesHidden(combat.pendingAoo.reason) ? "Reação" : combat.pendingAoo.reason,
          remainingReactorIds: combat.pendingAoo.remainingReactorIds.filter((id) => visibleIds.has(id)),
          remainingPath: [],
          remainingFlightPath: undefined,
          interrupted: { type: "end-turn" as const, actorId: combat.pendingAoo.moverId },
        }
      : undefined;

  const pending = combat.pendingHellfireShield;
  const safePendingHellfireShield = projectPendingHellfireShield(
    pending, visibleIds, pending ? Boolean(you && combat.combatants.find(c => c.id === pending.defenderId)?.ownerId === you): false,
  );

  return {
    currentActorHidden,
    hiddenEnemyIds,
    combat: {
      ...base,
      seed: 0,
      rngState: 0,
      // Jamais expõe actionLog/replay completo em PvP ativo (previne vazamento de ações/posições secretas)
      actionLog: [],
      turnIndex: hiddenEnemyIds.size > 0 ? projectedTurnIndex : combat.turnIndex,
      initiative: (hiddenEnemyIds.size > 0 ? projectedInitiative : (combat.initiative ?? [])).map(entry=>enemyIds.has(entry.id)?{id:entry.id,total:entry.total,dex:10}:{...entry}),
      combatants: projectedCombatants,
      lastMove:
        combat.lastMove && hiddenEnemyIds.has(combat.lastMove.actorId)
          ? undefined
          : combat.lastMove,
      pendingAoo: safePendingAoo,
      pendingHellfireShield: safePendingHellfireShield,
      holds: combat.holds?.filter(
        (h) => !hiddenEnemyIds.has(h.grapplerId) && !hiddenEnemyIds.has(h.targetId),
      ),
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
      log: (combat.log ?? [])
        .filter((entry) => {
          if (entry.actorId && hiddenEnemyIds.has(entry.actorId)) return false;
          if (entry.targetId && hiddenEnemyIds.has(entry.targetId)) return false;
          if (entry.presentationGroup && hiddenEnemyIds.has(entry.presentationGroup.actorId)) return false;
          if (hiddenEnemyIds.size > 0 && referencesHidden(JSON.stringify(entry))) return false;
          return true;
        })
        .map((entry) => {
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

      const isSpellResistanceLog =
        entry.type === "spell-resistance" || entry.check?.subkind === "spell-resistance";

      // Em PvP, rolagens interativas/iniciativa/saves/RM de inimigos não vazam bônus/modificadores/totais privados
      if (
        (enemyRequest || enemyActor) &&
        (entry.rollRequestId ||
          entry.type === "initiative" ||
          entry.type === "save" ||
          isSpellResistanceLog)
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
        delete nextEntry.dc;
        delete nextEntry.modifiers;
        delete nextEntry.check;
        delete nextEntry.opposed;
        delete nextEntry.rollRequestId;
        delete nextEntry.nonlethalTotal;
        delete nextEntry.hpHealed;
        return nextEntry;
      }

      // Em PvP, conjurador mantém seu próprio dado/bônus/total e desfecho de RM, mas NUNCA vê o valor de RM do oponente (inclusive logs legados)
      if (!enemyActor && enemyTarget && isSpellResistanceLog) {
        return redactPvpSpellResistanceLogForCaster(entry, nameById);
      }

      // Em teste onde o alvo é inimigo PvP e há rollRequestId/check, oculta detalhes privados do oponente
      if (!enemyActor && enemyTarget && entry.rollRequestId && entry.check) {
        const nextEntry = {
          ...entry,
          message: entry.message
            .replace(/\s*\(\d+\s*×\s*\d+\)|\s*×\s*[^.]+/g, "")
            .replace(/\s*contra\s+(?:Resistência(?:\s+à\s+Magia)?\s+|RM\s*|CD\s*)?\d+/gi, ""),
        };
        delete nextEntry.dc;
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
    },
  };
}

function projectPveCombatForViewer(
  combat: CombatState,
  you: string | null,
): { combat: CombatState; currentActorHidden: boolean; hiddenEnemyIds: Set<string> } {
  const hiddenEnemyIds = computeHiddenEnemyIdsForArenaViewer(combat, you);
  if (hiddenEnemyIds.size === 0) {
    return {
      combat: sanitizeOnlineCombatBase(combat, you),
      currentActorHidden: false,
      hiddenEnemyIds,
    };
  }
  const combatants = combat.combatants ?? [];
  const base = sanitizeOnlineCombatBase(combat, you, undefined, hiddenEnemyIds);
  const hiddenUnits = combatants.filter((c) => hiddenEnemyIds.has(c.id));
  const visibleNames = new Set(
    combatants.filter((c) => !hiddenEnemyIds.has(c.id)).map((c) => c.name),
  );
  const referencesHidden = (value: string): boolean =>
    hiddenUnits.some(
      (u) =>
        value.includes(u.id) ||
        (u.name.length >= 3 && !visibleNames.has(u.name) && value.includes(u.name)),
    );
  const hiddenSummonIds = new Set(hiddenUnits.filter(isTemporarySummon).map(c => c.id));
  const referencesHiddenSummon = (v: unknown) => {
    const json = JSON.stringify(v) ?? "";
    return [...hiddenSummonIds].some(id => json.includes(id));
  };
  const projectedCombatants = combatants.filter((c) => !hiddenEnemyIds.has(c.id)).map((c) => {
    const cloned = structuredClone(c);
    if (hiddenSummonIds.size) {
      cloned.activeEffects = sanitizeActiveEffectsForViewer(cloned.activeEffects, {
        viewerRole: "player", isOwner: cloned.ownerId === you, hiddenActorIds: hiddenSummonIds,
      }).map((effect, index) => referencesHiddenSummon(effect) ? {
        ...effect, id: `effect-oculto:${c.id}:${index}`, sourceActorId: undefined,
        sourceLabel: "Origem oculta", label: "Efeito de origem oculta", description: undefined,
      } : effect);
      if (referencesHiddenSummon(cloned.pendingSpellCast)) delete cloned.pendingSpellCast;
      if (referencesHiddenSummon(cloned.activeTransformation)) delete cloned.activeTransformation;
      if (referencesHiddenSummon(cloned.attackSequence)) delete cloned.attackSequence;
      if (referencesHiddenSummon(cloned.activeCompanionCommand)) delete cloned.activeCompanionCommand;
      if (referencesHiddenSummon(cloned.restraint)) delete cloned.restraint;
      if (referencesHiddenSummon(cloned.engulfedById)) delete cloned.engulfedById;
      if (referencesHiddenSummon(cloned.springTargetId)) delete cloned.springTargetId;
      cloned.aooMovementFrom = cloned.aooMovementFrom?.filter(id=>!hiddenSummonIds.has(id));
      cloned.tempHpSources = cloned.tempHpSources?.filter(source=>!referencesHiddenSummon(source));
    }
    if (cloned.attackSequence?.rendHitsByTarget) cloned.attackSequence.rendHitsByTarget = Object.fromEntries(
      Object.entries(cloned.attackSequence.rendHitsByTarget).filter(([id]) => !hiddenEnemyIds.has(id)));
    if (cloned.attackSequence?.rendHitAttackIdsByTarget) cloned.attackSequence.rendHitAttackIdsByTarget = Object.fromEntries(
      Object.entries(cloned.attackSequence.rendHitAttackIdsByTarget).filter(([id]) => !hiddenEnemyIds.has(id)));
    if (cloned.attackSequence?.rendTriggeredTargets) cloned.attackSequence.rendTriggeredTargets =
      cloned.attackSequence.rendTriggeredTargets.filter((id) => !hiddenEnemyIds.has(id));
    return cloned;
  });
  const visibleIds = new Set(projectedCombatants.map((c) => c.id));
  const projectedInitiative = (combat.initiative ?? []).filter((entry) => visibleIds.has(entry.id));
  const currentId = combat.initiative?.[combat.turnIndex]?.id;
  const currentActorHidden = Boolean(currentId && hiddenEnemyIds.has(currentId));
  const projectedTurnIndex = currentActorHidden
    ? -1
    : Math.max(0, projectedInitiative.findIndex((entry) => entry.id === currentId));
  for (const unit of projectedCombatants) {
    if (!unit.attackSequence) continue;
    unit.attackSequence = remapProjectedAttackSequence(
      unit.attackSequence,
      combat.initiative,
      combat.turnIndex,
      projectedInitiative,
      projectedTurnIndex,
      currentActorHidden,
    );
  }
  return {
    currentActorHidden,
    hiddenEnemyIds,
    combat: {
      ...base,
      turnIndex: projectedTurnIndex,
      initiative: projectedInitiative,
      combatants: projectedCombatants,
      ...(hiddenSummonIds.size ? {
        pendingAoo: referencesHiddenSummon(combat.pendingAoo) ? undefined : combat.pendingAoo,
        pendingHellfireShield: referencesHiddenSummon(combat.pendingHellfireShield) ? undefined : combat.pendingHellfireShield,
        zones: combat.zones?.filter(z=>!referencesHiddenSummon(z)),
      } : {}),
      lastMove:
        combat.lastMove && hiddenEnemyIds.has(combat.lastMove.actorId)
          ? undefined
          : combat.lastMove,
      holds: combat.holds?.filter(
        (h) => !hiddenEnemyIds.has(h.grapplerId) && !hiddenEnemyIds.has(h.targetId),
      ),
      log: (combat.log ?? []).filter((entry) => {
        if (entry.actorId && hiddenEnemyIds.has(entry.actorId)) return false;
        if (entry.targetId && hiddenEnemyIds.has(entry.targetId)) return false;
        if (entry.presentationGroup && hiddenEnemyIds.has(entry.presentationGroup.actorId)) return false;
        if (referencesHidden(JSON.stringify(entry))) return false;
        return true;
      }),
    },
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
  const projected =
    record.mode === "pvp"
      ? projectPvpCombatForViewer(record.combat, you)
      : projectPveCombatForViewer(record.combat, you);
  const combat = stripPrivateSummonFields(projected.combat);
  // A held/flying item receipt and exact landing coordinate are owner-only.
  // Other players retain ordinary public combat events, not custody payload.
  if(combat.weaponThrowingArena){
    combat.combatants=combat.combatants.map(c=>c.ownerId===you?c:{...c,weaponInFlight:undefined,
      droppedWeapons:c.droppedWeapons?.filter(w=>w.throwingInstanceId===undefined)});
  }
  // The base projection spreads CombatState; remove the authoritative journal
  // before returning anything to a viewer (including PvP or old contexts).
  const cloakContext = progressionPolicy === "sandbox" && record.mode === "multiplayer"
    ? projectSandboxMajorCloakContext(record.combat, you)
    : undefined;
  if (cloakContext) combat.roundItemContext = cloakContext;
  else delete combat.roundItemContext;
  if (record.combat.roundItemContext) {
    const ownerIds = new Set(record.combat.combatants.filter(c => you && c.ownerId === you).map(c => c.id));
    combat.log = (combat.log ?? []).map(entry => entry.tag === "major-cloak-command" && !ownerIds.has(entry.actorId ?? "")
      ? { ...entry, message: entry.message.replace(/ \(restam \d+ rodadas de uso diario\)\./, ".") }
      : entry);
  }
  const hiddenEnemyIds = projected.hiddenEnemyIds;
  const viewerTeam = record.mode === "pvp" && record.combat.status === "active" && you
    ? record.combat.combatants.find((unit) => unit.ownerId === you)?.team
    : undefined;
  const privateEnemyIds = viewerTeam
    ? new Set(record.combat.combatants.filter((unit) => unit.team !== viewerTeam).map((unit) => unit.id))
    : null;
  const projectedBuilds = privateEnemyIds
    ? record.builds
        .filter((build) => !hiddenEnemyIds.has(build.id))
        .map((build) =>
          privateEnemyIds.has(build.id) ? redactVisibleEnemyBuildForActivePvp(build) : build,
        )
    : record.builds;
  const projectedDamageHistory =
    hiddenEnemyIds.size > 0
      ? Object.fromEntries(
          Object.entries(record.damageHistory ?? {}).filter(([id]) => !hiddenEnemyIds.has(id)),
        )
      : record.damageHistory;
  const projectedTrades =
    progressionPolicy === "sandbox"
      ? []
      : hiddenEnemyIds.size > 0
        ? record.trades.filter(
            (trade) => !trade.sides.some((side) => hiddenEnemyIds.has(side.characterId)),
          )
        : record.trades;
  return {
    id: record.id,
    title,
    mode: record.mode,
    progressionPolicy,
    sandbox: progressionPolicy === "sandbox",
    lobbyId: record.lobbyId,
    stage: record.stage,
    builds: projectedBuilds,
    combat,
    ...(projected.currentActorHidden ? { currentActorHidden: true } : {}),
    version: record.version,
    reward: record.reward,
    damageHistory: projectedDamageHistory,
    trades: projectedTrades,
    diceStyles: record.diceStyles ?? {},
    you,
    serverNowMs: Date.now(),
  };
}
