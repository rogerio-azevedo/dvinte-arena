import { and, asc, desc, eq, gt, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db/client";
import { gmCopilotCombatDelegation, gmEvent, gmSession } from "@/lib/db/schema";
import { findSkillLine, summarizeBuild } from "@/lib/game/build-character";
import type { GmMapDoor } from "@/lib/game/gm-campaign/map-draft";
import type { GmSessionSnapshot } from "@/lib/game/gm-campaign/types";
import { currentActor, publicAc } from "@/lib/rules/combat/engine";
import type { ArenaMap, CombatState, Combatant } from "@/lib/rules/types";
import type { LightSource } from "@/lib/rules/vision";
import { readGmSessionSnapshot } from "@/lib/server/gm-campaign/store";
import { getCanonicalAppOrigin } from "./config";
import {
  requireAuthorizedCampaignGrant,
  writeCopilotAuditLog,
  type VerifiedMcpPrincipal,
} from "./grants";
import {
  assertLiveSessionReadEnabled,
  listLiveEnabledSessionsForCampaign,
} from "./session-config";
import {
  UNTRUSTED_DATA_NOTICE,
  handleToolException,
  truncateText,
  type ToolOutcome,
} from "./tools";

function sessionTableUrl(campaignId: string, sessionId: string) {
  const tableUrl = `/mesa/${campaignId}/sessao/${sessionId}`;
  return {
    tableUrl,
    absoluteTableUrl: `${getCanonicalAppOrigin()}${tableUrl}`,
  };
}

// =========================================================================
// Schemas Zod estritos — Fatia 3A (Condução Consultiva ao Vivo)
// =========================================================================

export const listActiveSessionsInputSchema = z
  .object({
    campaignId: z.uuid("campaignId deve ser um UUID válido."),
  })
  .strict();

export const getSessionStateInputSchema = z
  .object({
    campaignId: z.uuid("campaignId deve ser um UUID válido."),
    sessionId: z.uuid("sessionId deve ser um UUID válido."),
    view: z
      .enum(["overview", "combat", "events", "party_sheets"])
      .default("overview"),
    detail: z.enum(["compact", "standard"]).default("standard"),
    afterSeq: z.number().int().min(0).optional(),
    limit: z.number().int().min(1).max(50).default(25),
  })
  .strict();

// =========================================================================
// Renderizador puro de miniatura ASCII do combate (sem despejar JSON bruto)
// =========================================================================

export function renderCombatAsciiBoard(params: {
  map: ArenaMap;
  combatants: readonly Combatant[];
  doors?: readonly GmMapDoor[];
  lightSources?: readonly LightSource[];
}): { ascii: string; legend: string[] } {
  const width = Math.max(1, Math.min(40, params.map.width));
  const height = Math.max(1, Math.min(40, params.map.height));
  const grid: string[][] = Array.from({ length: height }, () =>
    Array.from({ length: width }, () => "."),
  );

  for (const wallKey of params.map.walls) {
    const [xs, ys] = wallKey.split(",");
    const x = Number(xs);
    const y = Number(ys);
    if (x >= 0 && x < width && y >= 0 && y < height) {
      grid[y]![x] = "#";
    }
  }

  for (const door of params.doors ?? []) {
    const [dxs, dys] = door.cell.split(",");
    const dx = Number(dxs);
    const dy = Number(dys);
    if (dx >= 0 && dx < width && dy >= 0 && dy < height) {
      if (door.visibility === "gm-secret" && door.state !== "open") {
        grid[dy]![dx] = "S";
      } else if (door.state === "open") {
        grid[dy]![dx] = "d";
      } else {
        grid[dy]![dx] = "D";
      }
    }
  }

  for (const light of params.lightSources ?? []) {
    if (!light.active || light.anchor.kind !== "cell") continue;
    const { x, y } = light.anchor.position;
    if (x >= 0 && x < width && y >= 0 && y < height && grid[y]![x] === ".") {
      grid[y]![x] = "*";
    }
  }

  const legend: string[] = [];
  let heroNum = 0;
  let allyNum = 0;
  let enemyNum = 0;

  for (const c of params.combatants) {
    let symbol: string;
    if (c.team === "party" && c.ownerId) {
      heroNum += 1;
      symbol = String(heroNum % 10);
    } else if (c.team === "party") {
      allyNum += 1;
      symbol = allyNum <= 26 ? String.fromCharCode(64 + allyNum) : "A";
    } else {
      enemyNum += 1;
      symbol = enemyNum <= 26 ? String.fromCharCode(96 + enemyNum) : "e";
    }
    const { x, y } = c.position;
    if (x >= 0 && x < width && y >= 0 && y < height) {
      grid[y]![x] = symbol;
    }
    const statusTag = c.hp <= 0 || c.conditions.includes("dead") ? " [caído]" : "";
    legend.push(`${symbol}=${c.name} (${c.team}${c.ownerId ? "/jogador" : ""}, ${x},${y}${statusTag})`);
  }

  const lines = grid.map((row, y) => `${String(y).padStart(2, " ")} ${row.join("")}`);
  return {
    ascii: lines.join("\n"),
    legend,
  };
}

// =========================================================================
// Projeções enxutas por visão (somente Mestre, sem dump bruto de legalActions)
// =========================================================================

function buildOverviewProjection(
  snapshot: GmSessionSnapshot,
  detail: "compact" | "standard",
) {
  const textLimit = detail === "compact" ? 160 : 500;
  const partyById = new Map(snapshot.scene.party.map((b) => [b.id, b]));

  const heroes = snapshot.members
    .filter((m) => m.heroId)
    .map((m) => {
      const build = m.heroId ? partyById.get(m.heroId) : undefined;
      const summary = build ? summarizeBuild(build) : null;
      const placement = m.heroId ? snapshot.scene.placements[m.heroId] : undefined;
      const spot = summary ? findSkillLine(summary.skills, "spot")?.total ?? null : null;
      const listen = summary ? findSkillLine(summary.skills, "listen")?.total ?? null : null;
      const search = summary ? findSkillLine(summary.skills, "search")?.total ?? null : null;

      return {
        heroId: m.heroId,
        name: m.heroName ?? build?.name ?? m.alias,
        playerAlias: m.alias,
        online: m.online,
        level: m.heroLevel ?? build?.level ?? null,
        classId: build?.classId ?? null,
        hp: m.vitals?.currentHp ?? summary?.hp ?? null,
        maxHp: m.vitals?.maxHpSnapshot ?? summary?.hp ?? null,
        conditions: m.vitals?.conditions ?? [],
        stance: placement?.stance ?? null,
        position: placement?.position ?? null,
        perception: { spot, listen, search },
        saves: summary?.saves ?? null,
      };
    });

  const recentEvents = snapshot.events.slice(-10).map((ev) => ({
    seq: ev.seq,
    visibility: ev.visibility,
    kind: ev.kind,
    summary: truncateText(ev.summary, 240),
    createdAt: ev.createdAt,
  }));

  const combatBrief = snapshot.encounter
    ? {
        inCombat: true,
        encounterId: snapshot.encounter.encounterId,
        title: snapshot.encounter.title,
        round: snapshot.encounter.combat.round,
        paused: snapshot.encounter.paused,
        currentActorId:
          snapshot.encounter.combat.initiative.length > 0
            ? currentActor(snapshot.encounter.combat).id
            : null,
        currentActorName:
          snapshot.encounter.combat.initiative.length > 0
            ? currentActor(snapshot.encounter.combat).name
            : null,
        combatantCount: snapshot.encounter.combat.combatants.length,
        hiddenUnitCount: snapshot.encounter.hiddenUnits.length,
        interactiveRollsPhase: snapshot.encounter.combat.interactiveRolls?.phase ?? "combat",
        pendingRollsCount: snapshot.encounter.combat.interactiveRolls?.pending.length ?? 0,
      }
    : { inCombat: false };

  return {
    scene: {
      activeSceneId: snapshot.scene.activeSceneId ?? null,
      title: snapshot.scene.title,
      sceneMode: snapshot.scene.sceneMode,
      mapRef: snapshot.scene.mapRef,
      publicDescription: truncateText(snapshot.scene.publicDescription, textLimit),
      gmSceneNotes: truncateText(snapshot.scene.gmSceneNotes, textLimit),
      partyAlerted: snapshot.scene.partyAlerted,
      activeAmbientLoops: snapshot.scene.activeAmbientLoops,
      ambientVolume: snapshot.scene.ambientVolume,
      ambientLight: snapshot.scene.gmVisionState?.ambientLight ?? "bright",
      fogMode: snapshot.scene.gmVisionState?.enabled
        ? snapshot.scene.gmVisionState.mode
        : "off",
      clues: snapshot.scene.sceneClues.map((c) => ({
        id: c.id,
        title: c.title,
        revealed: c.revealed,
        checkLabel: c.checkLabel ?? null,
        text: truncateText(c.text, detail === "compact" ? 120 : 350),
      })),
      traps: snapshot.scene.sceneTraps.map((t) => ({
        id: t.id,
        name: t.name,
        cell: t.cell ?? null,
        hidden: t.hidden,
        triggered: t.triggered,
        detectionDc: t.detectionDc,
        saveOrSkill: t.saveOrSkill,
        damageOrEffect: t.damageOrEffect,
      })),
      cues: (snapshot.scene.sceneCues ?? []).map((q) => ({
        id: q.id,
        label: q.label,
        kind: q.kind,
        text: truncateText(q.text, detail === "compact" ? 120 : 350),
      })),
      sceneNpcs: snapshot.scene.sceneNpcs.map((n) => ({
        id: n.id,
        name: n.name,
        team: n.team,
        position: n.position,
        hidden: n.hidden,
        npcId: n.npcId ?? null,
      })),
    },
    heroes,
    combat: combatBrief,
    planSnapshot: snapshot.planSnapshot
      ? {
          planId: snapshot.planSnapshot.planId,
          title: snapshot.planSnapshot.title,
          sceneCount: snapshot.planSnapshot.sceneIds.length,
        }
      : null,
    availableCounts: {
      publishedEncounters: snapshot.publishedEncounters.length,
      campaignScenes: snapshot.campaignScenes?.length ?? 0,
      campaignCreatures: snapshot.campaignCreatures?.length ?? 0,
    },
    recentEvents,
  };
}

function buildCombatProjection(
  snapshot: GmSessionSnapshot,
  detail: "compact" | "standard",
) {
  if (!snapshot.encounter) {
    return {
      inCombat: false,
      message: "Não há encontro de combate ativo nesta sessão no momento.",
    };
  }

  const enc = snapshot.encounter;
  const combat: CombatState = enc.combat;
  const actor = combat.initiative.length > 0 ? currentActor(combat) : null;
  const stealthedUnits = enc.visionState?.stealthedUnits ?? {};
  const combatantNameById = new Map(combat.combatants.map((c) => [c.id, c.name]));

  const combatants = combat.combatants.map((c) => {
    const remainingSlots = c.spellSlots
      .filter((s) => s.remaining > 0)
      .map((s) => ({ level: s.level, remaining: s.remaining, max: s.max }));
    return {
      id: c.id,
      name: c.name,
      team: c.team,
      kind: c.kind,
      isPlayerHero: Boolean(c.ownerId && c.team === "party"),
      hp: c.hp,
      maxHp: c.maxHp,
      tempHp: c.tempHp ?? 0,
      ac: publicAc(c, combat),
      position: c.position,
      size: c.size,
      speed: c.speed,
      conditions: c.conditions,
      unitControl: c.ownerId && c.team === "party" ? "player" : (enc.unitControl[c.id] ?? "auto"),
      stealthed: Boolean(stealthedUnits[c.id]),
      ...(detail === "standard"
        ? {
            saves: c.saves,
            bab: c.bab,
            aooRemaining: c.aooRemaining,
            usedStandard: c.usedStandard,
            usedMove: c.usedMove,
            fiveFootStepUsed: c.fiveFootStepUsed,
            remainingSpellSlots: remainingSlots,
            preparedSpellsCount: c.spells.filter((s) => s.remaining > 0).length,
          }
        : {}),
    };
  });

  const board = renderCombatAsciiBoard({
    map: combat.map,
    combatants: combat.combatants,
    doors: enc.customVisual?.doors,
    lightSources: enc.visionState?.lightSources,
  });

  return {
    inCombat: true,
    encounterId: enc.encounterId,
    revisionId: enc.revisionId,
    title: enc.title,
    paused: enc.paused,
    outcome: enc.outcome ?? null,
    round: combat.round,
    turnIndex: combat.turnIndex,
    combatStatus: combat.status,
    currentActor: actor
      ? {
          id: actor.id,
          name: actor.name,
          team: actor.team,
          isPlayerHero: Boolean(actor.ownerId && actor.team === "party"),
        }
      : null,
    pendingAoo: combat.pendingAoo
      ? {
          reactorId: combat.pendingAoo.reactorId,
          reactorName: combatantNameById.get(combat.pendingAoo.reactorId) ?? combat.pendingAoo.reactorId,
          moverId: combat.pendingAoo.moverId,
          moverName: combatantNameById.get(combat.pendingAoo.moverId) ?? combat.pendingAoo.moverId,
          reason: combat.pendingAoo.reason,
        }
      : null,
    ambientLight: enc.visionState?.ambientLight ?? "bright",
    fogMode: enc.visionState?.enabled ? enc.visionState.mode : "off",
    initiativeOrder: combat.initiative.map((init) => ({
      id: init.id,
      name: combatantNameById.get(init.id) ?? init.id,
      total: init.total,
    })),
    interactiveRollsPhase: combat.interactiveRolls?.phase ?? "combat",
    pendingRolls: (combat.interactiveRolls?.pending ?? []).map((req) => ({
      rollRequestId: req.id,
      kind: req.kind,
      actorId: req.actorId,
      actorName: req.actorName,
      title: req.title,
      dieSides: req.dieSides,
      dieLabel: req.dieSides === 100 ? "d%" : "d20",
      bonus: req.bonus,
      dc: req.dc ?? null,
      dcVisibility: req.dcVisibility,
      authorizedController: req.authorizedController,
      status: req.status,
      deadlineAtMs: req.deadlineAtMs ?? null,
      version: req.version,
    })),
    combatants,
    hiddenUnits: enc.hiddenUnits.map((u) => ({
      unitId: u.unitId,
      label: u.label,
      team: u.team,
      position: u.position,
      wave: u.wave ?? 1,
      control: u.control,
    })),
    asciiBoard: board.ascii,
    boardLegend: board.legend,
  };
}

function buildPartySheetsProjection(
  snapshot: GmSessionSnapshot,
  detail: "compact" | "standard",
) {
  const memberByHeroId = new Map(
    snapshot.members
      .filter((m) => m.heroId)
      .map((m) => [m.heroId!, m]),
  );

  const sheets = snapshot.scene.party.map((build) => {
    const summary = summarizeBuild(build);
    const member = memberByHeroId.get(build.id);

    const trainedOrNotableSkills = summary.skills
      .filter(
        (s) =>
          s.ranks > 0 ||
          s.id === "spot" ||
          s.id === "listen" ||
          s.id === "search" ||
          s.id === "sense-motive" ||
          s.id === "diplomacy" ||
          s.id === "spellcraft",
      )
      .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, "pt-BR"))
      .slice(0, detail === "compact" ? 8 : 20)
      .map((s) => ({
        id: s.id,
        name: s.name,
        ranks: s.ranks,
        total: s.total,
      }));

    const notableItems = (build.inventoryInstances ?? [])
      .slice(0, detail === "compact" ? 8 : 20)
      .map((inst) => ({
        itemId: inst.itemId,
        name: inst.resolved?.namePt ?? inst.itemId,
        charges: inst.charges ?? null,
        identified: inst.identified !== false,
      }));

    const preparedCircles = build.grimoire?.preparedSpells
      ? Object.entries(build.grimoire.preparedSpells)
          .filter(([, ids]) => ids.length > 0)
          .map(([circle, ids]) => ({ circle: Number(circle), spellIds: ids.slice(0, 12) }))
      : [];

    return {
      heroId: build.id,
      name: build.name,
      playerAlias: member?.alias ?? build.ownerName ?? null,
      raceId: build.raceId,
      classId: build.classId,
      classes: build.classes ?? [{ classId: build.classId, level: build.level }],
      level: build.level,
      alignment: build.alignment,
      hp: member?.vitals?.currentHp ?? summary.hp,
      maxHp: member?.vitals?.maxHpSnapshot ?? summary.hp,
      conditions: member?.vitals?.conditions ?? [],
      ac: summary.ac,
      touchAc: summary.touchAc,
      flatFootedAc: summary.flatFootedAc,
      bab: summary.bab,
      initiative: summary.initiative,
      speed: summary.speed,
      saves: summary.saves,
      abilities: summary.scores,
      equipment: {
        weapon: summary.weaponLabel,
        armor: summary.armorLabel,
        shield: summary.shieldLabel,
      },
      feats: build.feats,
      skills: trainedOrNotableSkills,
      combatSpells: build.spells,
      ...(preparedCircles.length > 0 ? { grimoirePrepared: preparedCircles } : {}),
      ...(build.grimoire?.knownSpells?.length
        ? { grimoireKnown: build.grimoire.knownSpells.slice(0, 24) }
        : {}),
      notableItems,
    };
  });

  return {
    partyCount: sheets.length,
    sheets,
  };
}

// =========================================================================
// Implementações das ferramentas MCP — Fatia 3A (escopo session:read)
// =========================================================================

export async function runListActiveSessions(
  principal: VerifiedMcpPrincipal,
  input: z.infer<typeof listActiveSessionsInputSchema>,
): Promise<ToolOutcome<Record<string, unknown>>> {
  try {
    const grant = await requireAuthorizedCampaignGrant(
      principal,
      input.campaignId,
      "session:read",
      "read",
    );

    const sessions = await listLiveEnabledSessionsForCampaign(grant.campaignId);
    const items = sessions.map((s) => ({
      sessionId: s.sessionId,
      title: s.title,
      phase: s.phase,
      revision: s.revision,
      openedAt: s.openedAt,
      updatedAt: s.updatedAt,
      copilotEnabledAt: s.copilotEnabledAt,
      copilotExpiresAt: s.copilotExpiresAt,
      copilotCapabilities: { read: true, propose: s.proposeEnabled, delegate: false },
      ...sessionTableUrl(grant.campaignId, s.sessionId),
    }));

    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: grant.campaignId,
      action: "mcp.read.list_active_sessions",
      origin: principal.origin,
      resourceId: null,
      outcome: "ok",
    });

    return {
      text:
        items.length > 0
          ? `${items.length} sessão(ões) aberta(s) com Copiloto ao vivo habilitado em "${grant.campaignTitle}".`
          : `Nenhuma sessão aberta com o toggle "Copiloto ao vivo" habilitado em "${grant.campaignTitle}". O Mestre precisa ativar o toggle no painel da sessão.`,
      structuredContent: {
        ok: true,
        untrustedDataNotice: UNTRUSTED_DATA_NOTICE,
        campaignId: grant.campaignId,
        sessions: items,
      },
    };
  } catch (err) {
    const handled = handleToolException(err);
    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input.campaignId,
      action: "mcp.read.list_active_sessions",
      origin: principal.origin,
      resourceId: null,
      outcome: handled.auditOutcome,
      errorCode: handled.errorCode,
    });
    return handled.outcome;
  }
}

export async function runGetSessionState(
  principal: VerifiedMcpPrincipal,
  input: z.infer<typeof getSessionStateInputSchema>,
): Promise<ToolOutcome<Record<string, unknown>>> {
  try {
    const grant = await requireAuthorizedCampaignGrant(
      principal,
      input.campaignId,
      "session:read",
      "read",
    );

    const liveConfig = await assertLiveSessionReadEnabled(
      grant.campaignId,
      input.sessionId,
    );

    const snapshot = await readGmSessionSnapshot(
      principal.userId,
      grant.campaignId,
      input.sessionId,
    );
    if (snapshot.viewerRole !== "gm") {
      throw new Error("Projeção de sessão não corresponde ao papel de Mestre.");
    }

    // Consulta leve de activeRunId e delegação ativa para orientar clientes MCP sem cópia manual de UUID
    let activeRunId: string | null = null;
    let activeDelegationSummary: {
      delegationId: string;
      encounterRunId: string;
      status: string;
      delegatedCombatantIds: string[];
      aooPolicy: string;
      visibilityPolicy: string;
      pauseReason: string | null;
    } | null = null;

    const [sessMeta] = await db
      .select({ activeRunId: gmSession.activeRunId })
      .from(gmSession)
      .where(
        and(
          eq(gmSession.id, snapshot.sessionId),
          eq(gmSession.campaignId, grant.campaignId),
        ),
      );
    activeRunId = sessMeta?.activeRunId ?? null;

    if (activeRunId) {
      try {
        const [delRow] = await db
          .select()
          .from(gmCopilotCombatDelegation)
          .where(
            and(
              eq(gmCopilotCombatDelegation.encounterRunId, activeRunId),
              eq(gmCopilotCombatDelegation.sessionId, snapshot.sessionId),
              inArray(gmCopilotCombatDelegation.status, ["active", "paused_for_gm"]),
            ),
          )
          .orderBy(desc(gmCopilotCombatDelegation.createdAt))
          .limit(1);
        if (delRow && delRow.expiresAt.getTime() > Date.now()) {
          const dir = delRow.directiveJson as {
            aooPolicy?: string;
            visibilityPolicy?: string;
          };
          activeDelegationSummary = {
            delegationId: delRow.id,
            encounterRunId: delRow.encounterRunId,
            status: delRow.status,
            delegatedCombatantIds: [...delRow.delegatedCombatantIds],
            aooPolicy: dir.aooPolicy ?? "auto_engine",
            visibilityPolicy: dir.visibilityPolicy ?? "combatant_perception",
            pauseReason: delRow.pauseReason,
          };
        }
      } catch {
        // Ignora caso a migração 0024 ainda não tenha sido aplicada
      }
    }

    const base = {
      ok: true,
      untrustedDataNotice: UNTRUSTED_DATA_NOTICE,
      campaignId: grant.campaignId,
      sessionId: snapshot.sessionId,
      ...(activeRunId ? { encounterRunId: activeRunId } : {}),
      phase: snapshot.phase,
      revision: snapshot.revision,
      view: input.view,
      copilotCapabilities: {
        read: true,
        propose: liveConfig.proposeEnabled,
        delegate: activeDelegationSummary?.status === "active",
      },
      ...(activeDelegationSummary ? { delegation: activeDelegationSummary } : {}),
      copilotExpiresAt: liveConfig.expiresAt,
      ...sessionTableUrl(grant.campaignId, snapshot.sessionId),
    };

    let viewPayload: Record<string, unknown>;
    let summaryText: string;

    if (input.view === "overview") {
      const overview = buildOverviewProjection(snapshot, input.detail);
      viewPayload = overview;
      summaryText =
        `Sessão (${snapshot.phase}, rev ${snapshot.revision}) · cena "${overview.scene.title}": ` +
        `${overview.heroes.length} herói(s), ${overview.scene.clues.length} pista(s), ` +
        `${overview.scene.traps.length} armadilha(s)${overview.combat.inCombat ? ", em combate" : ""}.`;
    } else if (input.view === "combat") {
      const combat = buildCombatProjection(snapshot, input.detail);
      viewPayload = combat;
      summaryText = combat.inCombat
        ? `Combate "${String(combat.title)}" (Rodada ${String(combat.round)}, rev ${snapshot.revision}): ` +
          `vez de ${String((combat.currentActor as { name?: string } | null)?.name ?? "indefinido")}.`
        : `Sessão em fase "${snapshot.phase}" (rev ${snapshot.revision}): sem combate ativo.`;
    } else if (input.view === "events") {
      const afterSeq = input.afterSeq ?? 0;
      const rows = await db
        .select()
        .from(gmEvent)
        .where(
          and(
            eq(gmEvent.sessionId, snapshot.sessionId),
            eq(gmEvent.campaignId, grant.campaignId),
            gt(gmEvent.seq, afterSeq),
          ),
        )
        .orderBy(asc(gmEvent.seq))
        .limit(input.limit + 1);

      const visibleToGm = rows.filter(
        (r) =>
          r.visibility === "public" ||
          r.visibility === "gm-secret" ||
          (r.visibility === "actor-private" &&
            Array.isArray(r.audienceUserIds) &&
            r.audienceUserIds.includes(principal.userId)),
      );
      const hasMore = visibleToGm.length > input.limit;
      const pageItems = visibleToGm.slice(0, input.limit).map((r) => ({
        seq: r.seq,
        visibility: r.visibility,
        kind: r.kind,
        summary: truncateText(r.summary, 400),
        createdAt: r.createdAt.toISOString(),
      }));
      const latestSeq =
        pageItems.length > 0 ? pageItems[pageItems.length - 1]!.seq : afterSeq;

      viewPayload = {
        afterSeq,
        latestSeq,
        hasMore,
        nextAfterSeq: hasMore ? latestSeq : null,
        events: pageItems,
      };
      summaryText = `${pageItems.length} evento(s) após seq ${afterSeq} (último seq: ${latestSeq}).`;
    } else {
      const sheets = buildPartySheetsProjection(snapshot, input.detail);
      viewPayload = sheets;
      summaryText = `Resumo das fichas de ${sheets.partyCount} herói(s) da sessão (rev ${snapshot.revision}).`;
    }

    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: grant.campaignId,
      action: `mcp.read.get_session_state.${input.view}`,
      origin: principal.origin,
      resourceId: snapshot.sessionId,
      outcome: "ok",
    });

    return {
      text: summaryText,
      structuredContent: {
        ...base,
        ...viewPayload,
      },
    };
  } catch (err) {
    const handled = handleToolException(err);
    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input.campaignId,
      action: `mcp.read.get_session_state.${input.view}`,
      origin: principal.origin,
      resourceId: input.sessionId,
      outcome: handled.auditOutcome,
      errorCode: handled.errorCode,
    });
    return handled.outcome;
  }
}
