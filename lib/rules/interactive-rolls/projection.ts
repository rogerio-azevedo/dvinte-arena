import type { Combatant } from "@/lib/rules/types";
import type {
  InitiativeRollEntry,
  InteractiveRollsState,
  PendingRollRequest,
} from "./types";

export interface RollProjectionOptions {
  viewerRole: "player" | "gm";
  viewerUserId?: string | null;
  /** IDs dos combatentes visíveis ao viewer (pós-Fog of War / pós-hiddenUnits). */
  visibleCombatantIds?: ReadonlySet<string>;
  /** IDs ocultos do viewer (Fog of War, invisibilidade, hiddenUnits do Mestre). */
  hiddenCombatantIds?: ReadonlySet<string>;
  /** Nomes dos combatentes ocultos para sanitizar strings narrativas sem vazar identidade. */
  hiddenCombatantNames?: readonly string[];
  /** Em PvP, IDs de combatentes inimigos (esconde bônus/modificadores privados deles). */
  pvpEnemyCombatantIds?: ReadonlySet<string>;
  /** IDs de combatentes controláveis pelo viewer (para permitir ver seus próprios pedidos). */
  viewerControlledActorIds?: ReadonlySet<string>;
}

function sanitizeTextAgainstHidden(
  text: string,
  hiddenIds: ReadonlySet<string>,
  hiddenNames: readonly string[],
): string {
  let out = text;
  for (const id of hiddenIds) {
    if (id.length >= 3 && out.includes(id)) {
      out = out.split(id).join("origem oculta");
    }
  }
  for (const name of hiddenNames) {
    if (name.length >= 3 && out.includes(name)) {
      out = out.split(name).join("origem oculta");
    }
  }
  return out;
}

function isRequestOwnerViewer(
  req: PendingRollRequest,
  opts: RollProjectionOptions,
): boolean {
  if (opts.viewerRole === "gm") return true;
  if (opts.viewerControlledActorIds?.has(req.actorId)) return true;
  if (opts.viewerUserId && req.authorizedOwnerUserId === opts.viewerUserId) return true;
  return false;
}

function projectSingleRequest(
  req: PendingRollRequest,
  opts: RollProjectionOptions,
): PendingRollRequest | null {
  const hiddenIds = opts.hiddenCombatantIds ?? new Set<string>();
  const hiddenNames = opts.hiddenCombatantNames ?? [];

  // Nunca vaza pedido cujo ator está oculto do jogador
  if (opts.viewerRole === "player" && hiddenIds.has(req.actorId)) {
    return null;
  }
  if (
    opts.viewerRole === "player" &&
    opts.visibleCombatantIds &&
    !opts.visibleCombatantIds.has(req.actorId)
  ) {
    return null;
  }

  // Rolagem estritamente secreta do Mestre nunca aparece para jogadores
  if (opts.viewerRole === "player" && req.visibility === "gm-only") {
    return null;
  }

  const isOwner = isRequestOwnerViewer(req, opts);

  // Pedido privado ao dono+GM fica oculto de outros jogadores
  if (opts.viewerRole === "player" && req.visibility === "owner-and-gm" && !isOwner) {
    return null;
  }

  const cloned: PendingRollRequest = structuredClone(req);

  // Nunca expõe continuação interna rica ao cliente jogador (evita vazar dano base, CD secreta ou dados de inimigo)
  if (opts.viewerRole === "player") {
    cloned.continuation = {
      kind: req.continuation.kind,
    } as PendingRollRequest["continuation"];

    // Oculta origem se vier de unidade oculta / invisível / Fog of War
    const sourceHidden =
      Boolean(req.sourceHiddenFromPlayers) ||
      Boolean(req.sourceActorId && hiddenIds.has(req.sourceActorId));
    if (sourceHidden) {
      const namesToMask = req.sourceActorName
        ? [...hiddenNames, req.sourceActorName]
        : hiddenNames;
      const idsToMask = new Set(hiddenIds);
      if (req.sourceActorId) idsToMask.add(req.sourceActorId);
      cloned.sourceHiddenFromPlayers = true;
      delete cloned.sourceActorId;
      cloned.sourceActorName = "Origem oculta";
      cloned.narrative = sanitizeTextAgainstHidden(cloned.narrative, idsToMask, namesToMask);
      cloned.title = sanitizeTextAgainstHidden(cloned.title, idsToMask, namesToMask);
      if (cloned.result) {
        cloned.result.summaryPt = sanitizeTextAgainstHidden(
          cloned.result.summaryPt,
          idsToMask,
          namesToMask,
        );
      }
    }

    // Respeita confidencialidade de CD (Mesa GM / segredos)
    if (req.dcVisibility !== "public") {
      delete cloned.dc;
      if (cloned.result) {
        delete cloned.result.dc;
      }
    }

    // Em PvP, mascara modificadores, bônus, totais e resultados detalhados de inimigos (inclusive opostos)
    const isPvpEnemyActor = Boolean(opts.pvpEnemyCombatantIds?.has(req.actorId) && !isOwner);
    const isPvpEnemySource = Boolean(
      req.sourceActorId && opts.pvpEnemyCombatantIds?.has(req.sourceActorId),
    );
    if (isPvpEnemyActor) {
      cloned.modifiers = [];
      cloned.bonus = 0;
      delete cloned.tooltip;
      delete cloned.dc;
      if (cloned.result) {
        cloned.result = {
          naturalRolls: [],
          natural: 0,
          bonus: 0,
          total: 0,
          ...(cloned.result.passed !== undefined ? { passed: cloned.result.passed } : {}),
          ...(cloned.result.fallbackLabelPt
            ? { fallbackLabelPt: cloned.result.fallbackLabelPt }
            : {}),
          summaryPt: `${cloned.actorName}: rolagem resolvida.`,
        };
      }
    } else if (isPvpEnemySource && cloned.result) {
      // Em teste oposto contra inimigo PvP, preserva a própria rolagem mas nunca vaza bônus/total privado do oponente
      delete cloned.result.opponentBonus;
      delete cloned.result.opponentTotal;
      delete cloned.result.opponentRoll;
      if (req.kind === "opposed") {
        const bonusTxt =
          cloned.result.bonus >= 0
            ? `+ ${cloned.result.bonus}`
            : `− ${Math.abs(cloned.result.bonus)}`;
        cloned.result.summaryPt = `${cloned.actorName}: ${
          cloned.result.passed ? "venceu" : "falhou"
        } o teste oposto (d20 ${cloned.result.natural} ${bonusTxt} = ${cloned.result.total}).`;
      }
    }
  }

  return cloned;
}

/**
 * Projeção allowlist de `InteractiveRollsState` respeitando Fog of War, invisibilidade,
 * papéis, CD secreta de Mesa GM, privacidade de PvP e ACL por dono.
 */
export function projectInteractiveRollsForViewer(
  ir: InteractiveRollsState | undefined,
  opts: RollProjectionOptions,
): InteractiveRollsState | undefined {
  if (!ir) return undefined;
  if (opts.viewerRole === "gm") {
    return structuredClone(ir);
  }

  const hiddenIds = opts.hiddenCombatantIds ?? new Set<string>();
  const pending = ir.pending
    .map((req) => projectSingleRequest(req, opts))
    .filter((req): req is PendingRollRequest => req !== null);
  const recentResolved = ir.recentResolved
    .map((req) => projectSingleRequest(req, opts))
    .filter((req): req is PendingRollRequest => req !== null);

  let initiativeRolls: Record<string, InitiativeRollEntry> | undefined;
  if (ir.initiativeRolls) {
    initiativeRolls = {};
    for (const [combatantId, entry] of Object.entries(ir.initiativeRolls)) {
      if (hiddenIds.has(combatantId)) continue;
      if (opts.visibleCombatantIds && !opts.visibleCombatantIds.has(combatantId)) continue;
      const copy: InitiativeRollEntry = { ...entry };
      if (opts.pvpEnemyCombatantIds?.has(combatantId)) {
        // Em PvP, nunca revela destreza, modificador nem dado natural do oponente (evita derivar bônus via total - natural)
        copy.bonus = 0;
        copy.dexScore = 10;
        delete copy.natural;
      }
      initiativeRolls[combatantId] = copy;
    }
  }

  return {
    schemaVersion: ir.schemaVersion,
    enabled: ir.enabled,
    phase: ir.phase,
    timerMode: ir.timerMode,
    timerPaused: ir.timerPaused,
    defaultTimeoutMs: ir.defaultTimeoutMs,
    ...(ir.encounterId ? { encounterId: ir.encounterId } : {}),
    ...(ir.sessionId ? { sessionId: ir.sessionId } : {}),
    ...(ir.hideSaveDcFromPlayers ? { hideSaveDcFromPlayers: true } : {}),
    nextSeq: ir.nextSeq,
    revision: ir.revision,
    pending,
    recentResolved,
    ...(initiativeRolls ? { initiativeRolls } : {}),
  };
}

/**
 * Verificação canônica de autorização para resolver um `PendingRollRequest`.
 * NUNCA permite que um jogador role o dado de outro jogador, nem que o Mestre ou MCP
 * force o dado de um jogador presente sem delegação explícita.
 */
export function authorizeRollResolution(input: {
  request: PendingRollRequest;
  actorCombatant?: Combatant | null;
  requesterRole: "player" | "gm" | "system-timeout" | "mcp-copilot";
  requesterUserId?: string | null;
  /** Em modo local/solo sem autenticação multiusuário, o cliente local controla o grupo. */
  isLocalSinglePlayer?: boolean;
  /** Em Mesa GM, lease temporária ATIVA e dentro do TTL para este combatente. */
  activeLeaseController?: "gm_manual" | "game_ai" | null;
  /** Em Mesa GM, modo de controle atual ao vivo da unidade (`run.unitControl[actorId]`). */
  liveUnitControl?: "manual" | "auto" | "gm" | "ai" | null;
  /** Em MCP, se o combatente está explicitamente delegado para o copiloto. */
  mcpDelegatedAllowed?: boolean;
}): { ok: true; source: "manual" | "timeout" | "delegated" } | { ok: false; status: number; error: string } {
  const { request, requesterRole, requesterUserId } = input;
  const actor = input.actorCombatant ?? null;

  // Autorização dinâmica baseada no combatente ao vivo (nunca confiar cegamente em dono/controller congelado no pedido)
  const liveOwnerId = actor
    ? (actor.ownerId ?? null)
    : (request.authorizedOwnerUserId ?? null);
  const isLivePlayerOwned = actor
    ? Boolean(actor.ownerId || actor.kind === "pc" || actor.companionMeta)
    : request.authorizedController === "player";

  if (requesterRole === "system-timeout") {
    return { ok: true, source: "timeout" };
  }

  if (input.isLocalSinglePlayer) {
    if (request.authorizedController === "ai" || (actor && !isLivePlayerOwned && actor.team === "monsters")) {
      return { ok: false, status: 403, error: "Esta rolagem pertence à IA." };
    }
    return { ok: true, source: "manual" };
  }

  if (requesterRole === "player") {
    if (!requesterUserId) {
      return { ok: false, status: 401, error: "Autenticação obrigatória para rolar." };
    }
    if (!isLivePlayerOwned) {
      return { ok: false, status: 403, error: "Esta rolagem não pertence a um jogador." };
    }
    if (!liveOwnerId || liveOwnerId !== requesterUserId) {
      return { ok: false, status: 403, error: "Apenas o dono atual do personagem pode rolar este dado." };
    }
    // Enquanto houver lease temporária ativa (gm_manual ou game_ai), o dono precisa retomar o controle primeiro
    if (input.activeLeaseController === "gm_manual" || input.activeLeaseController === "game_ai") {
      return {
        ok: false,
        status: 409,
        error: "Controle temporário ativo neste personagem; retome o controle antes de rolar.",
      };
    }
    return { ok: true, source: "manual" };
  }

  if (requesterRole === "gm") {
    // Em PC/companheiro de jogador, GM SÓ pode rolar com lease temporária `gm_manual` ATIVA — nunca via controller congelado
    if (isLivePlayerOwned) {
      if (input.activeLeaseController === "gm_manual") {
        return { ok: true, source: "delegated" };
      }
      return {
        ok: false,
        status: 403,
        error: "Aguardando rolagem do jogador dono do personagem (Mestre não pode forçar o dado sem delegação de ausência ativa).",
      };
    }
    // Em NPCs/monstros, respeita o controle ao vivo da unidade quando informado
    if (input.liveUnitControl !== undefined) {
      if (input.liveUnitControl === "manual" || input.liveUnitControl === "gm") {
        return { ok: true, source: "manual" };
      }
      return {
        ok: false,
        status: 403,
        error: "Esta unidade não está sob controle manual do Mestre no momento.",
      };
    }
    if (request.authorizedController === "gm") {
      return { ok: true, source: "manual" };
    }
    return {
      ok: false,
      status: 403,
      error: "Mestre não está autorizado a resolver esta rolagem.",
    };
  }

  // mcp-copilot: nunca pode assumir personagem de jogador; NPCs exigem delegação ativa
  if (isLivePlayerOwned) {
    return {
      ok: false,
      status: 403,
      error: "MCP não pode assumir a rolagem de um personagem de jogador.",
    };
  }
  if (input.mcpDelegatedAllowed) {
    return { ok: true, source: "delegated" };
  }

  return {
    ok: false,
    status: 403,
    error: "Copiloto não possui autorização de delegação para resolver esta rolagem.",
  };
}
