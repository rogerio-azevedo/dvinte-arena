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

    // Em PvP, mascara modificadores detalhados de inimigos
    if (opts.pvpEnemyCombatantIds?.has(req.actorId) && !isOwner) {
      cloned.modifiers = [];
      cloned.bonus = 0;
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
        // Em PvP, não revela destreza ou modificador antes de o oponente rolar
        if (copy.status === "pending") {
          copy.bonus = 0;
          copy.dexScore = 10;
        }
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
  /** Em Mesa GM, se existe lease ativa para este combatente e qual o controlador. */
  activeLeaseController?: "gm_manual" | "game_ai" | null;
  /** Em MCP, se o combatente está explicitamente delegado para o copiloto. */
  mcpDelegatedAllowed?: boolean;
}): { ok: true; source: "manual" | "timeout" | "delegated" } | { ok: false; status: number; error: string } {
  const { request, requesterRole, requesterUserId } = input;

  if (requesterRole === "system-timeout") {
    return { ok: true, source: "timeout" };
  }

  if (input.isLocalSinglePlayer) {
    if (request.authorizedController === "ai") {
      return { ok: false, status: 403, error: "Esta rolagem pertence à IA." };
    }
    return { ok: true, source: "manual" };
  }

  if (requesterRole === "player") {
    if (!requesterUserId) {
      return { ok: false, status: 401, error: "Autenticação obrigatória para rolar." };
    }
    if (request.authorizedController !== "player") {
      return { ok: false, status: 403, error: "Esta rolagem não pertence a um jogador." };
    }
    if (!request.authorizedOwnerUserId || request.authorizedOwnerUserId !== requesterUserId) {
      return { ok: false, status: 403, error: "Apenas o dono do personagem pode rolar este dado." };
    }
    return { ok: true, source: "manual" };
  }

  if (requesterRole === "gm") {
    // GM pode rolar por NPCs sob controle do GM
    if (request.authorizedController === "gm") {
      return { ok: true, source: "manual" };
    }
    // GM pode rolar por PC ausente SOMENTE se houver lease ativa `gm_manual`
    if (request.authorizedController === "player" && input.activeLeaseController === "gm_manual") {
      return { ok: true, source: "delegated" };
    }
    return {
      ok: false,
      status: 403,
      error: "Aguardando rolagem do jogador dono do personagem (Mestre não pode forçar o dado sem delegação de ausência).",
    };
  }

  // mcp-copilot
  if (input.mcpDelegatedAllowed) {
    if (request.authorizedController === "player" && !input.activeLeaseController) {
      return {
        ok: false,
        status: 403,
        error: "MCP não pode assumir a rolagem de um jogador presente sem delegação de ausência ativa.",
      };
    }
    return { ok: true, source: "delegated" };
  }

  return {
    ok: false,
    status: 403,
    error: "Copiloto não possui autorização de delegação para resolver esta rolagem.",
  };
}
