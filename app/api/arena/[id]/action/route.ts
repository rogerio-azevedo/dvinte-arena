import {arenaThrowingScopeMatches,validateArenaThrowingCustody} from "@/lib/server/arena-sandbox/throwing";
import { applyPlayerAction } from "@/lib/game/arena-session";
import { areCombatActionsIdempotentMatch, currentActor } from "@/lib/rules/combat/engine";
import {
  authorizeRollResolution,
  detectTamperedCombatActionPayload,
  detectTamperedRollPayload,
  findRollRequest,
  hasBlockingPendingRolls,
} from "@/lib/rules/interactive-rolls";
import type { CombatAction } from "@/lib/rules/types";
import {
  arenaActionTargetsPerceived,
  arenaPayload,
  computeHiddenEnemyIdsForArenaViewer,
} from "@/lib/server/arena-payload";
import { authorizeArenaParticipant, loadArena, saveArena } from "@/lib/server/arenas";
import { validSandboxMajorCloakEncounter } from "@/lib/server/arena-sandbox/major-cloak";
import { getSessionUser } from "@/lib/server/session";

const VALID_FLIGHT_INTENTS = new Set(["takeoff", "fly", "land", "hover"]);

function validateFlightActionPayload(action: CombatAction): string | null {
  if (action.destinationElevationFeet !== undefined) {
    if (
      typeof action.destinationElevationFeet !== "number" ||
      !Number.isInteger(action.destinationElevationFeet) ||
      action.destinationElevationFeet < 0 ||
      action.destinationElevationFeet > 2000
    ) {
      return "Altitude de destino inválida";
    }
  }
  if (action.flightHeadingDeg !== undefined) {
    if (
      typeof action.flightHeadingDeg !== "number" ||
      !Number.isInteger(action.flightHeadingDeg) ||
      action.flightHeadingDeg < 0 ||
      action.flightHeadingDeg >= 360 ||
      action.flightHeadingDeg % 45 !== 0
    ) {
      return "Orientação de voo inválida";
    }
  }
  if (action.flightIntent !== undefined && !VALID_FLIGHT_INTENTS.has(action.flightIntent)) {
    return "Intenção de voo inválida";
  }
  if (action.flightPath !== undefined) {
    if (!Array.isArray(action.flightPath) || action.flightPath.length === 0 || action.flightPath.length > 60) {
      return "Trajeto aéreo inválido";
    }
    for (const step of action.flightPath) {
      if (
        !step ||
        typeof step !== "object" ||
        !Number.isInteger(step.x) ||
        !Number.isInteger(step.y) ||
        !Number.isInteger(step.elevationFeet) ||
        step.x < 0 ||
        step.y < 0 ||
        step.elevationFeet < 0 ||
        step.elevationFeet > 2000
      ) {
        return "Ponto 3D de voo inválido";
      }
    }
  }
  return null;
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await getSessionUser(request);
  if (!user) return Response.json({ error: "Não autenticado" }, { status: 401 });
  const { id } = await context.params;
  const action = (await request.json().catch(() => null)) as CombatAction | null;
  if (!action || typeof action.actorId !== "string" || typeof action.type !== "string")
    return Response.json({ error: "Ação inválida" }, { status: 400 });
  const tamperedAction = detectTamperedCombatActionPayload(action);
  if (tamperedAction) return Response.json({ error: tamperedAction }, { status: 400 });
  if (
    action.actionId !== undefined &&
    (typeof action.actionId !== "string" ||
      action.actionId.trim().length === 0 ||
      action.actionId.length > 128)
  ) {
    return Response.json({ error: "Identificador de ação inválido" }, { status: 400 });
  }
  if (action.type === "resolve-roll" || action.type === "resolve-rolls-batch") {
    const tampered = detectTamperedRollPayload(action);
    if (tampered) return Response.json({ error: tampered }, { status: 400 });
  }
  if (
    action.sequenceCursor !== undefined &&
    (typeof action.sequenceCursor !== "number" ||
      !Number.isInteger(action.sequenceCursor) ||
      action.sequenceCursor < 0 ||
      action.sequenceCursor > 16)
  ) {
    return Response.json({ error: "Cursor de sequência de ataque inválido" }, { status: 400 });
  }
  const flightPayloadErr = validateFlightActionPayload(action);
  if (flightPayloadErr) return Response.json({ error: flightPayloadErr }, { status: 400 });
  if (action.targetIds !== undefined) {
    if (
      !Array.isArray(action.targetIds) ||
      action.targetIds.length === 0 ||
      action.targetIds.length > 24 ||
      action.targetIds.some((tid) => typeof tid !== "string" || tid.length === 0 || tid.length > 80)
    ) {
      return Response.json({ error: "Lista de alvos inválida" }, { status: 400 });
    }
  }
  if (
    action.cleanseChoice !== undefined &&
    action.cleanseChoice !== "blinded" &&
    action.cleanseChoice !== "deafened"
  ) {
    return Response.json({ error: "Escolha de limpeza inválida" }, { status: 400 });
  }
  if (
    action.blindnessDeafnessChoice !== undefined &&
    action.blindnessDeafnessChoice !== "blinded" &&
    action.blindnessDeafnessChoice !== "deafened"
  ) {
    return Response.json({ error: "Escolha de Cegueira/Surdez inválida" }, { status: 400 });
  }
  if (
    action.dominateDirective !== undefined &&
    action.dominateDirective !== "stand-still" &&
    action.dominateDirective !== "fight-for-caster" &&
    action.dominateDirective !== "retreat"
  ) {
    return Response.json({ error: "Diretiva de dominação inválida" }, { status: 400 });
  }
  if (
    action.dispelMode !== undefined &&
    action.dispelMode !== "targeted" &&
    action.dispelMode !== "area"
  ) {
    return Response.json({ error: "Modo de dissipação inválido" }, { status: 400 });
  }
  const found = await loadArena(id);
  const access = await authorizeArenaParticipant(found, user.id, {
    mutate: true,
    surface: "arena_action",
  });
  if (!access.ok || !found) {
    return Response.json(
      { error: access.ok ? "Arena não encontrada" : access.error },
      { status: access.ok ? 404 : access.status },
    );
  }
  if (!validSandboxMajorCloakEncounter({ action, combat: found.combat, arenaId: found.id, stage: found.stage,
    sandbox: found.progressionPolicy === "sandbox", multiplayer: found.mode === "multiplayer" })) {
    return Response.json({ error: "Comando do manto não corresponde a esta etapa do treino." }, { status: 409 });
  }
  if(action.type==="throw-weapon"&&!arenaThrowingScopeMatches(found,found.combat))return Response.json({error:"Arremesso indisponível nesta arena."},{status:409});
  if (action.actionId) {
    const recordedByActionId = found.combat.actionLog.find(
      (prev) => prev.actionId === action.actionId,
    );
    if (recordedByActionId) {
      const incomingUnit = found.combat.combatants.find((c) => c.id === action.actorId);
      if (!incomingUnit || incomingUnit.ownerId !== user.id) {
        return Response.json({ error: "Não é o seu personagem" }, { status: 403 });
      }
      const recordedUnit = found.combat.combatants.find(
        (c) => c.id === recordedByActionId.actorId,
      );
      if (
        !recordedUnit ||
        recordedUnit.ownerId !== user.id ||
        !areCombatActionsIdempotentMatch(recordedByActionId, action)
      ) {
        return Response.json(
          {
            error:
              "Identificador de ação (actionId) já utilizado com payload ou ator divergente.",
          },
          { status: 409 },
        );
      }
      // Idempotência estrita: mesma chave, mesmo ator e mesmo payload canônico retornam o recibo sem re-aplicar.
      return Response.json(arenaPayload(found, user.id));
    }
  }
  if (found.combat.status !== "active") return Response.json({ error: "Partida encerrada" }, { status: 409 });

  const isRollResolve =
    action.type === "resolve-roll" || action.type === "resolve-rolls-batch";
  if (isRollResolve) {
    const maxAttempts = 3;
    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      const current = attempt === 0 ? found : await loadArena(id);
      if (!current) return Response.json({ error: "Arena não encontrada" }, { status: 404 });
      if (current.combat.status !== "active") {
        return Response.json(arenaPayload(current, user.id));
      }
      const ir = current.combat.interactiveRolls;
      if (!ir?.enabled) {
        return Response.json({ error: "Rolagens interativas indisponíveis nesta arena" }, { status: 400 });
      }
      const reqIds =
        action.type === "resolve-rolls-batch"
          ? Array.from(new Set(action.rollRequestIds ?? []))
          : action.rollRequestId
            ? [action.rollRequestId]
            : [];
      if (reqIds.length === 0) {
        return Response.json({ error: "Pedido de rolagem não informado" }, { status: 400 });
      }
      let anyPending = false;
      const nowMs = Date.now();
      for (const reqId of reqIds) {
        const lookup = findRollRequest(ir, reqId);
        if (!lookup) {
          return Response.json({ error: "Pedido de rolagem não encontrado" }, { status: 404 });
        }
        const actorUnit = current.combat.combatants.find((c) => c.id === lookup.request.actorId);
        const auth = authorizeRollResolution({
          request: lookup.request,
          actorCombatant: actorUnit,
          requesterRole: "player",
          requesterUserId: user.id,
        });
        if (!auth.ok) {
          return Response.json({ error: auth.error }, { status: auth.status });
        }
        if (lookup.isPending) {
          if (
            action.expectedRollVersion !== undefined &&
            lookup.request.version !== action.expectedRollVersion
          ) {
            return Response.json(
              { error: "Pedido de rolagem desatualizado." },
              { status: 409 },
            );
          }
          if (nowMs < lookup.request.availableAtMs) {
            return Response.json(
              { error: "A janela de rolagem ainda não está disponível." },
              { status: 409 },
            );
          }
          anyPending = true;
        }
      }
      // Idempotência estrita: se já foi resolvido (clique duplo ou timeout venceu), retorna estado atual sem re-rolar
      if (!anyPending) {
        return Response.json(arenaPayload(current, user.id));
      }
      try {
        current.combat = applyPlayerAction(current.combat, action, {
          autoMonsters: current.mode !== "pvp",
          revealHpInLog: current.mode === "pvp" ? () => false : undefined,
          rollResolutionSource: "manual",
          rollResolvedByUserId: user.id,
          nowMs,
        });
        current.log.push(action);
      } catch (error) {
        return Response.json(
          { error: error instanceof Error ? error.message : "Rolagem ilegal" },
          { status: 400 },
        );
      }
      const saved = await saveArena(current);
      if (saved.ok) {
        return Response.json(arenaPayload(saved.arena, user.id));
      }
      // Concorrência simultânea (ex.: dois jogadores rolando iniciativa ao mesmo tempo): tenta novamente sobre revisão fresca
    }
    return Response.json({ error: "A arena mudou, tente novamente" }, { status: 409 });
  }

  if (hasBlockingPendingRolls(found.combat)) {
    const targetActor = found.combat.combatants.find((c) => c.id === action.actorId);
    if (targetActor && targetActor.ownerId && targetActor.ownerId !== user.id) {
      return Response.json({ error: "Não é o seu personagem" }, { status: 403 });
    }
    return Response.json(
      { error: "Há uma rolagem pendente aguardando resolução" },
      { status: 400 },
    );
  }

  const pendingShield = found.combat.pendingHellfireShield;
  const reactingShield =
    action.type === "hellfire-shield-react" || action.type === "decline-hellfire-shield";
  const pending = found.combat.pendingAoo;
  const reacting = action.type === "aoo" || action.type === "decline-aoo";
  if (pendingShield) {
    const defender = found.combat.combatants.find((c) => c.id === pendingShield.defenderId);
    if (!reactingShield) {
      return Response.json(
        { error: "Há uma reação pendente de Escudo Infernal" },
        { status: 400 },
      );
    }
    if (!defender || defender.ownerId !== user.id) {
      return Response.json({ error: "Não é a sua reação" }, { status: 403 });
    }
    if (action.actorId !== defender.id) {
      return Response.json({ error: "Ação de outro token" }, { status: 400 });
    }
  } else if (reactingShield) {
    const defender = found.combat.combatants.find((c) => c.id === action.actorId);
    if (!defender || defender.ownerId !== user.id) {
      return Response.json({ error: "Não é a sua reação" }, { status: 403 });
    }
    return Response.json(arenaPayload(found, user.id));
  } else if (pending) {
    const reactor = found.combat.combatants.find((c) => c.id === pending.reactorId);
    if (!reacting) {
      return Response.json({ error: "Há um ataque de oportunidade pendente" }, { status: 400 });
    }
    if (!reactor || reactor.ownerId !== user.id) {
      return Response.json({ error: "Não é a sua reação" }, { status: 403 });
    }
    if (action.actorId !== reactor.id) {
      return Response.json({ error: "Ação de outro token" }, { status: 400 });
    }
  } else if (reacting) {
    const reactor = found.combat.combatants.find((c) => c.id === action.actorId);
    if (!reactor || reactor.ownerId !== user.id) {
      return Response.json({ error: "Não é a sua reação" }, { status: 403 });
    }
    return Response.json(arenaPayload(found, user.id));
  } else {
    const actor = currentActor(found.combat);
    if (actor.ownerId !== user.id) {
      return Response.json({ error: "Não é o seu turno" }, { status: 403 });
    }
    if (action.actorId !== actor.id) {
      return Response.json({ error: "Ação de outro token" }, { status: 400 });
    }
  }
  if (action.gmAuthorizePcMentalControl) {
    return Response.json(
      { error: "Autorização de controle mental em PC é exclusiva de arbitragem de Mestre em Mesa GM." },
      { status: 403 },
    );
  }
  // Validação canônica de percepção real ANTES de aplicar/consumir qualquer ação ou espaço de magia
  const hiddenEnemyIds = computeHiddenEnemyIdsForArenaViewer(found.combat, user.id);
  if (!arenaActionTargetsPerceived(found.combat, action, hiddenEnemyIds)) {
    return Response.json(
      { error: "Alvo não percebido ou indisponível para esta ação." },
      { status: 400 },
    );
  }
  try {
    found.combat = applyPlayerAction(found.combat, action, {
      autoMonsters: found.mode !== "pvp",
      revealHpInLog: found.mode === "pvp" ? () => false : undefined,
      ...(hiddenEnemyIds.size > 0
        ? { isTargetDetectable: (_attacker, target) => !hiddenEnemyIds.has(target.id) }
        : {}),
    });
    found.log.push(action);
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Ação ilegal" },
      { status: 400 },
    );
  }
  if(!validateArenaThrowingCustody(found,found.combat,found.builds))return Response.json({error:"Recupere a arma arremessada antes de alterar sua forma ou custódia."},{status:409});
  const saved = await saveArena(found);
  if (!saved.ok) {
    return Response.json({ error: "A arena mudou, recarregue" }, { status: 409 });
  }
  return Response.json(arenaPayload(saved.arena, user.id));
}
