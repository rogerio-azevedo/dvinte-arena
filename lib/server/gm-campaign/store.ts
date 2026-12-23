import { createHash, randomBytes, randomInt, randomUUID } from "node:crypto";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { playAiUnitTurn, stepAiAction } from "@/lib/ai/tactics";
import { findCompendiumEntry } from "@/lib/data/compendium/query";
import { db } from "@/lib/db/client";
import {
  character,
  gmCampaign,
  gmCommand,
  gmCreature,
  gmEncounter,
  gmEncounterRevision,
  gmEncounterRun,
  gmEvent,
  gmHero,
  gmInvite,
  gmMember,
  gmSession,
} from "@/lib/db/schema";
import { generateCharacter } from "@/lib/game/generate-character";
import { evaluateEncounterDifficulty } from "@/lib/game/gm-campaign/difficulty";
import {
  applyGmIntervention,
  buildPublishedRevision,
  buildSessionSceneState,
  extractHeroVitals,
  initialHeroVitals,
  resolveAdHocCheck,
  startEncounterFromRevision,
  syncHpConditions,
  validateEncounterDraft,
} from "@/lib/game/gm-campaign/engine";
import { getGmMapPreset, hasGmMapPreset } from "@/lib/game/gm-campaign/presets";
import {
  applyGmGrantLootToBuild,
  applyGmIdentifyItemOnBuild,
  redactBuildForPlayer,
} from "@/lib/game/gm-campaign/loot";
import { projectSessionSnapshot } from "@/lib/game/gm-campaign/projection";
import {
  DEFAULT_GM_CAMPAIGN_SETTINGS,
  type GmCampaignSettings,
  type GmCreatureSpec,
  type GmEncounterDraft,
  type GmEncounterRunData,
  type GmEventEntry,
  type GmEventKind,
  type GmEventVisibility,
  type GmHeroMemberView,
  type GmMemberRole,
  type GmSessionCommand,
  type GmSessionPhase,
  type GmSessionSnapshot,
  type PlayerSessionSnapshot,
} from "@/lib/game/gm-campaign/types";
import { applyAction, currentActor, type ApplyActionOptions } from "@/lib/rules/combat/engine";
import { createRng, rollDice } from "@/lib/rules/dice";
import type { CharacterBuild, CombatAction } from "@/lib/rules/types";
import { ownsCharacter } from "@/lib/server/character-owner";
import { writeBuildAndSnapshot } from "@/lib/server/owned-build";
import {
  alertCampParty,
  buildSoundCueSpec,
  declarePerceived,
  fireSceneCue,
  moveSceneHero,
  resolveScenePerceptionCheck,
  setHeroStance,
} from "@/lib/tabletop/scene";
import { GmCampaignError } from "./errors";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function stableHash(payload: unknown): string {
  return sha256(JSON.stringify(payload));
}

async function requireActiveMember(tx: Tx, campaignId: string, userId: string) {
  const [member] = await tx
    .select()
    .from(gmMember)
    .where(
      and(
        eq(gmMember.campaignId, campaignId),
        eq(gmMember.userId, userId),
        eq(gmMember.status, "active"),
      ),
    );
  if (!member) throw new GmCampaignError("Acesso indisponível.", 404);
  return member;
}

async function requireGm(tx: Tx, campaignId: string, userId: string) {
  const member = await requireActiveMember(tx, campaignId, userId);
  if (member.role !== "gm") {
    throw new GmCampaignError("Apenas o mestre pode realizar esta ação.", 403);
  }
  return member;
}

async function loadHeroesWithMembers(tx: Tx, campaignId: string): Promise<GmHeroMemberView[]> {
  const rows = await tx
    .select({
      heroId: gmHero.id,
      userId: gmHero.ownerId,
      build: gmHero.build,
      vitals: gmHero.vitals,
      alias: gmMember.alias,
    })
    .from(gmHero)
    .innerJoin(
      gmMember,
      and(
        eq(gmMember.campaignId, gmHero.campaignId),
        eq(gmMember.userId, gmHero.ownerId),
        eq(gmMember.status, "active"),
      ),
    )
    .where(eq(gmHero.campaignId, campaignId));
  return rows;
}

async function loadCreaturesMap(tx: Tx, campaignId: string): Promise<Record<string, GmCreatureSpec>> {
  const rows = await tx
    .select()
    .from(gmCreature)
    .where(eq(gmCreature.campaignId, campaignId));
  const map: Record<string, GmCreatureSpec> = {};
  for (const row of rows) map[row.id] = row.spec;
  return map;
}

async function appendEvent(
  tx: Tx,
  input: {
    campaignId: string;
    sessionId: string;
    visibility: GmEventVisibility;
    audienceUserIds?: string[];
    kind: GmEventKind;
    actorUserId?: string;
    summary: string;
    payload?: Record<string, unknown>;
  },
): Promise<GmEventEntry> {
  const [latest] = await tx
    .select({ maxSeq: sql<number>`coalesce(max(${gmEvent.seq}), 0)` })
    .from(gmEvent)
    .where(eq(gmEvent.sessionId, input.sessionId));
  const nextSeq = Number(latest?.maxSeq ?? 0) + 1;
  const id = randomUUID();
  const now = new Date();
  await tx.insert(gmEvent).values({
    id,
    campaignId: input.campaignId,
    sessionId: input.sessionId,
    seq: nextSeq,
    visibility: input.visibility,
    audienceUserIds: input.audienceUserIds ?? null,
    kind: input.kind,
    actorUserId: input.actorUserId ?? null,
    summary: input.summary,
    payload: input.payload ?? null,
    createdAt: now,
  });
  return {
    id,
    seq: nextSeq,
    visibility: input.visibility,
    ...(input.audienceUserIds ? { audienceUserIds: input.audienceUserIds } : {}),
    kind: input.kind,
    ...(input.actorUserId ? { actorUserId: input.actorUserId } : {}),
    summary: input.summary,
    ...(input.payload ? { payload: input.payload } : {}),
    createdAt: now.toISOString(),
  };
}

// =========================================================================
// Campanhas
// =========================================================================

export async function listMyGmCampaigns(userId: string) {
  const rows = await db
    .select({
      id: gmCampaign.id,
      title: gmCampaign.title,
      description: gmCampaign.description,
      status: gmCampaign.status,
      role: gmMember.role,
      alias: gmMember.alias,
      updatedAt: gmCampaign.updatedAt,
      createdAt: gmCampaign.createdAt,
    })
    .from(gmMember)
    .innerJoin(gmCampaign, eq(gmCampaign.id, gmMember.campaignId))
    .where(and(eq(gmMember.userId, userId), eq(gmMember.status, "active")))
    .orderBy(desc(gmCampaign.updatedAt));

  const sessions = await db
    .select({
      id: gmSession.id,
      campaignId: gmSession.campaignId,
      title: gmSession.title,
      phase: gmSession.phase,
      updatedAt: gmSession.updatedAt,
    })
    .from(gmSession)
    .where(isNull(gmSession.closedAt))
    .orderBy(desc(gmSession.updatedAt));

  const openSessionByCampaign = new Map<
    string,
    { id: string; title: string; phase: GmSessionPhase; updatedAt: string }
  >();
  for (const s of sessions) {
    if (!openSessionByCampaign.has(s.campaignId)) {
      openSessionByCampaign.set(s.campaignId, {
        id: s.id,
        title: s.title,
        phase: s.phase,
        updatedAt: s.updatedAt.toISOString(),
      });
    }
  }

  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    description: row.description,
    status: row.status,
    role: row.role,
    alias: row.alias,
    updatedAt: row.updatedAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    activeSession: openSessionByCampaign.get(row.id) ?? null,
  }));
}

export async function createGmCampaign(
  userId: string,
  input: {
    title: string;
    description: string;
    privateNotes?: string;
    alias: string;
    settings?: GmCampaignSettings;
    idempotencyKey?: string;
  },
) {
  const settings = input.settings ?? DEFAULT_GM_CAMPAIGN_SETTINGS;
  return db.transaction(async (tx) => {
    if (input.idempotencyKey) {
      const [existing] = await tx
        .select({ id: gmCampaign.id })
        .from(gmCampaign)
        .where(
          and(
            eq(gmCampaign.ownerId, userId),
            eq(gmCampaign.creationKey, input.idempotencyKey),
          ),
        );
      if (existing) return { id: existing.id };
    }

    const id = randomUUID();
    const now = new Date();
    await tx.insert(gmCampaign).values({
      id,
      ownerId: userId,
      title: input.title,
      description: input.description,
      privateNotes: input.privateNotes ?? null,
      status: "active",
      settings,
      creationKey: input.idempotencyKey ?? null,
      revision: 1,
      createdAt: now,
      updatedAt: now,
    });
    await tx.insert(gmMember).values({
      campaignId: id,
      userId,
      role: "gm",
      status: "active",
      alias: input.alias,
      lastSeenAt: now,
      joinedAt: now,
    });
    return { id };
  });
}

export async function getGmCampaignDetail(userId: string, campaignId: string) {
  return db.transaction(
    async (tx) => {
      const member = await requireActiveMember(tx, campaignId, userId);
      const [camp] = await tx
        .select()
        .from(gmCampaign)
        .where(eq(gmCampaign.id, campaignId));
      if (!camp) throw new GmCampaignError("Campanha indisponível.", 404);

      const members = await tx
        .select()
        .from(gmMember)
        .where(and(eq(gmMember.campaignId, campaignId), eq(gmMember.status, "active")));

      const heroes = await tx
        .select()
        .from(gmHero)
        .where(eq(gmHero.campaignId, campaignId));
      const heroByUser = new Map(heroes.map((h) => [h.ownerId, h]));

      const sessions = await tx
        .select({
          id: gmSession.id,
          title: gmSession.title,
          phase: gmSession.phase,
          revision: gmSession.revision,
          openedAt: gmSession.openedAt,
          updatedAt: gmSession.updatedAt,
          closedAt: gmSession.closedAt,
        })
        .from(gmSession)
        .where(eq(gmSession.campaignId, campaignId))
        .orderBy(desc(gmSession.openedAt))
        .limit(20);

      const publicMembers = members.map((m) => {
        const h = heroByUser.get(m.userId);
        return {
          userId: m.userId,
          role: m.role,
          alias: m.alias,
          joinedAt: m.joinedAt.toISOString(),
          hero: h
            ? {
                id: h.id,
                name: h.name,
                classId: h.classId,
                level: h.level,
                vitals: h.vitals,
              }
            : null,
        };
      });

      const base = {
        id: camp.id,
        title: camp.title,
        description: camp.description,
        status: camp.status,
        settings: camp.settings,
        role: member.role,
        you: userId,
        members: publicMembers,
        sessions: sessions.map((s) => ({
          id: s.id,
          title: s.title,
          phase: s.phase,
          revision: s.revision,
          openedAt: s.openedAt.toISOString(),
          updatedAt: s.updatedAt.toISOString(),
          closedAt: s.closedAt ? s.closedAt.toISOString() : null,
        })),
      };

      if (member.role !== "gm") {
        const ownHero = heroByUser.get(userId);
        return {
          ...base,
          myHero: ownHero
            ? {
                id: ownHero.id,
                name: ownHero.name,
                classId: ownHero.classId,
                level: ownHero.level,
                build: redactBuildForPlayer(ownHero.build),
                vitals: ownHero.vitals,
              }
            : null,
        };
      }

      const invites = await tx
        .select({
          id: gmInvite.id,
          maxUses: gmInvite.maxUses,
          usesCount: gmInvite.usesCount,
          expiresAt: gmInvite.expiresAt,
          revokedAt: gmInvite.revokedAt,
          createdAt: gmInvite.createdAt,
        })
        .from(gmInvite)
        .where(eq(gmInvite.campaignId, campaignId))
        .orderBy(desc(gmInvite.createdAt))
        .limit(10);

      const creatures = await tx
        .select()
        .from(gmCreature)
        .where(eq(gmCreature.campaignId, campaignId))
        .orderBy(desc(gmCreature.updatedAt));

      const encounters = await tx
        .select()
        .from(gmEncounter)
        .where(eq(gmEncounter.campaignId, campaignId))
        .orderBy(desc(gmEncounter.updatedAt));

      return {
        ...base,
        privateNotes: camp.privateNotes ?? "",
        invites: invites.map((inv) => ({
          id: inv.id,
          maxUses: inv.maxUses,
          usesCount: inv.usesCount,
          expiresAt: inv.expiresAt.toISOString(),
          revokedAt: inv.revokedAt ? inv.revokedAt.toISOString() : null,
          createdAt: inv.createdAt.toISOString(),
        })),
        creatures: creatures.map((c) => c.spec),
        encounters: encounters.map((e) => ({
          id: e.id,
          title: e.title,
          draft: e.draft,
          latestRevisionId: e.latestRevisionId,
          latestRevisionNumber: e.latestRevisionNumber,
          updatedAt: e.updatedAt.toISOString(),
        })),
      };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

export async function updateGmCampaign(
  userId: string,
  campaignId: string,
  input: {
    title?: string;
    description?: string;
    privateNotes?: string;
    status?: "draft" | "active" | "archived";
    settings?: GmCampaignSettings;
  },
) {
  return db.transaction(async (tx) => {
    await requireGm(tx, campaignId, userId);
    const [camp] = await tx
      .select()
      .from(gmCampaign)
      .where(eq(gmCampaign.id, campaignId))
      .for("update");
    if (!camp) throw new GmCampaignError("Campanha indisponível.", 404);
    const now = new Date();
    await tx
      .update(gmCampaign)
      .set({
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.privateNotes !== undefined ? { privateNotes: input.privateNotes } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        ...(input.settings !== undefined ? { settings: input.settings } : {}),
        revision: camp.revision + 1,
        updatedAt: now,
      })
      .where(eq(gmCampaign.id, campaignId));
    return { ok: true };
  });
}

export async function revokeGmMember(
  gmUserId: string,
  campaignId: string,
  targetUserId: string,
) {
  return db.transaction(async (tx) => {
    await requireGm(tx, campaignId, gmUserId);
    if (targetUserId === gmUserId) {
      throw new GmCampaignError("O mestre proprietário não pode revogar a si mesmo.", 400);
    }
    const updated = await tx
      .update(gmMember)
      .set({ status: "revoked" })
      .where(
        and(
          eq(gmMember.campaignId, campaignId),
          eq(gmMember.userId, targetUserId),
          eq(gmMember.status, "active"),
        ),
      )
      .returning({ userId: gmMember.userId });
    if (updated.length === 0) throw new GmCampaignError("Membro não encontrado.", 404);
    return { ok: true };
  });
}

// =========================================================================
// Convites (token opaco com digest SHA-256)
// =========================================================================

export async function createGmInvite(
  userId: string,
  campaignId: string,
  input: { expiresInHours: number; maxUses: number },
) {
  return db.transaction(async (tx) => {
    await requireGm(tx, campaignId, userId);
    const rawToken = randomBytes(24).toString("base64url");
    const tokenDigest = sha256(rawToken);
    const id = randomUUID();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + input.expiresInHours * 3600 * 1000);
    await tx.insert(gmInvite).values({
      id,
      campaignId,
      tokenDigest,
      createdBy: userId,
      maxUses: input.maxUses,
      usesCount: 0,
      expiresAt,
      createdAt: now,
    });
    return {
      id,
      token: rawToken,
      expiresAt: expiresAt.toISOString(),
      maxUses: input.maxUses,
    };
  });
}

export async function revokeGmInvite(userId: string, campaignId: string, inviteId: string) {
  return db.transaction(async (tx) => {
    await requireGm(tx, campaignId, userId);
    const updated = await tx
      .update(gmInvite)
      .set({ revokedAt: new Date() })
      .where(
        and(
          eq(gmInvite.id, inviteId),
          eq(gmInvite.campaignId, campaignId),
          isNull(gmInvite.revokedAt),
        ),
      )
      .returning({ id: gmInvite.id });
    if (updated.length === 0) throw new GmCampaignError("Convite não encontrado.", 404);
    return { ok: true };
  });
}

/**
 * Preview seguro de convite: nunca vaza título/descrição para token inválido, revogado ou expirado.
 */
export async function previewGmInvite(rawToken: string) {
  const tokenDigest = sha256(rawToken);
  const [row] = await db
    .select({
      inviteId: gmInvite.id,
      campaignId: gmCampaign.id,
      campaignTitle: gmCampaign.title,
      campaignStatus: gmCampaign.status,
      maxUses: gmInvite.maxUses,
      usesCount: gmInvite.usesCount,
      expiresAt: gmInvite.expiresAt,
      revokedAt: gmInvite.revokedAt,
    })
    .from(gmInvite)
    .innerJoin(gmCampaign, eq(gmCampaign.id, gmInvite.campaignId))
    .where(eq(gmInvite.tokenDigest, tokenDigest));

  if (
    !row ||
    row.revokedAt ||
    row.expiresAt.getTime() <= Date.now() ||
    row.usesCount >= row.maxUses ||
    row.campaignStatus === "archived"
  ) {
    return { valid: false as const };
  }

  return {
    valid: true as const,
    campaignTitle: row.campaignTitle,
    role: "player" as const,
    expiresAt: row.expiresAt.toISOString(),
  };
}

export async function acceptGmInvite(
  userId: string,
  userName: string,
  rawToken: string,
  input: {
    alias?: string;
    characterId?: string;
    quickClassId?: string;
    quickLevel?: number;
    quickName?: string;
  },
) {
  const tokenDigest = sha256(rawToken);
  return db.transaction(async (tx) => {
    const [inv] = await tx
      .select()
      .from(gmInvite)
      .where(eq(gmInvite.tokenDigest, tokenDigest))
      .for("update");
    if (!inv || inv.revokedAt || inv.expiresAt.getTime() <= Date.now()) {
      throw new GmCampaignError("Convite inválido ou expirado.", 404);
    }

    const [camp] = await tx
      .select()
      .from(gmCampaign)
      .where(eq(gmCampaign.id, inv.campaignId))
      .for("update");
    if (!camp || camp.status === "archived") {
      throw new GmCampaignError("Campanha indisponível.", 404);
    }

    // Reentrada idempotente: se já é membro ativo (GM ou jogador), não duplica personagem nem consome novo uso.
    const [existingMember] = await tx
      .select()
      .from(gmMember)
      .where(and(eq(gmMember.campaignId, camp.id), eq(gmMember.userId, userId)));
    if (existingMember?.status === "active") {
      return { campaignId: camp.id, role: existingMember.role, alreadyMember: true };
    }
    if (existingMember?.status === "revoked") {
      throw new GmCampaignError("Seu acesso a esta campanha foi revogado pelo mestre.", 403);
    }

    if (inv.usesCount >= inv.maxUses) {
      throw new GmCampaignError("Este convite atingiu o limite de usos.", 409);
    }

    const now = new Date();
    const nowIso = now.toISOString();
    const heroId = randomUUID();
    let heroBuild: CharacterBuild;
    let sourceCharacterId: string | null = null;

    if (input.characterId) {
      const [owned] = await tx
        .select()
        .from(character)
        .where(and(eq(character.id, input.characterId), isNull(character.deletedAt)));
      if (!owned || !ownsCharacter(owned.ownerId, userId)) {
        throw new GmCampaignError("Personagem da conta indisponível.", 403);
      }
      sourceCharacterId = owned.id;
      heroBuild = {
        ...structuredClone(owned.build),
        id: heroId,
        ownerId: userId,
      };
    } else {
      const generated = generateCharacter({
        classId: input.quickClassId ?? "fighter",
        level: input.quickLevel ?? 1,
        seed: randomInt(1, 2147483647),
      });
      heroBuild = {
        ...generated,
        id: heroId,
        name: input.quickName?.trim() || generated.name,
        ownerId: userId,
      };
    }

    const vitals = initialHeroVitals(heroBuild, nowIso);
    const alias = (input.alias?.trim() || userName || "Jogador").slice(0, 30);

    await tx.insert(gmMember).values({
      campaignId: camp.id,
      userId,
      role: "player",
      status: "active",
      alias,
      lastSeenAt: now,
      joinedAt: now,
    });

    await tx.insert(gmHero).values({
      id: heroId,
      campaignId: camp.id,
      ownerId: userId,
      sourceCharacterId,
      name: heroBuild.name,
      classId: heroBuild.classId,
      level: heroBuild.level,
      build: heroBuild,
      vitals,
      createdAt: now,
      updatedAt: now,
    });

    await tx
      .update(gmInvite)
      .set({ usesCount: inv.usesCount + 1 })
      .where(eq(gmInvite.id, inv.id));

    return { campaignId: camp.id, role: "player" as GmMemberRole, heroId, alreadyMember: false };
  });
}

// =========================================================================
// Biblioteca de Vilões e Monstros da Campanha (gm_creature)
// =========================================================================

export async function createGmCreature(
  userId: string,
  campaignId: string,
  input: {
    name: string;
    kind: "monster-override" | "npc-class";
    teamDefault: "monsters" | "party";
    monsterOverride?: GmCreatureSpec["monsterOverride"];
    classSpec?: {
      classId: string;
      raceId?: string;
      level: number;
      weaponId?: string;
      armorId?: string | null;
      shieldId?: string | null;
      seed?: number;
    };
    build?: CharacterBuild;
    privateNotes?: string;
  },
) {
  return db.transaction(async (tx) => {
    await requireGm(tx, campaignId, userId);
    const id = randomUUID();
    const now = new Date();
    const nowIso = now.toISOString();

    let build: CharacterBuild | undefined;
    if (input.kind === "npc-class") {
      if (input.build) {
        build = { ...structuredClone(input.build), id, name: input.name, ownerId: undefined };
      } else if (input.classSpec) {
        const gen = generateCharacter({
          classId: input.classSpec.classId,
          level: input.classSpec.level,
          seed: input.classSpec.seed ?? randomInt(1, 2147483647),
        });
        build = {
          ...gen,
          id,
          name: input.name,
          ownerId: undefined,
          ...(input.classSpec.raceId ? { raceId: input.classSpec.raceId } : {}),
          ...(input.classSpec.weaponId ? { weaponId: input.classSpec.weaponId } : {}),
          ...(input.classSpec.armorId !== undefined ? { armorId: input.classSpec.armorId } : {}),
          ...(input.classSpec.shieldId !== undefined ? { shieldId: input.classSpec.shieldId } : {}),
        };
      } else {
        throw new GmCampaignError("Informe classSpec ou build para vilão/NPC com classe.", 400);
      }
    } else if (!input.monsterOverride) {
      throw new GmCampaignError("Informe monsterOverride para monstro customizado.", 400);
    }

    const spec: GmCreatureSpec = {
      id,
      name: input.name,
      kind: input.kind,
      teamDefault: input.teamDefault,
      ...(build ? { build } : {}),
      ...(input.monsterOverride ? { monsterOverride: input.monsterOverride } : {}),
      ...(input.privateNotes ? { privateNotes: input.privateNotes } : {}),
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    await tx.insert(gmCreature).values({
      id,
      campaignId,
      name: spec.name,
      kind: spec.kind,
      teamDefault: spec.teamDefault,
      spec,
      createdAt: now,
      updatedAt: now,
    });
    return spec;
  });
}

export async function updateGmCreature(
  userId: string,
  campaignId: string,
  creatureId: string,
  patch: Partial<Pick<GmCreatureSpec, "name" | "teamDefault" | "monsterOverride" | "build" | "privateNotes">>,
) {
  return db.transaction(async (tx) => {
    await requireGm(tx, campaignId, userId);
    const [existing] = await tx
      .select()
      .from(gmCreature)
      .where(and(eq(gmCreature.id, creatureId), eq(gmCreature.campaignId, campaignId)))
      .for("update");
    if (!existing) throw new GmCampaignError("Criatura não encontrada.", 404);
    const now = new Date();
    const updatedSpec: GmCreatureSpec = {
      ...existing.spec,
      ...(patch.name !== undefined ? { name: patch.name } : {}),
      ...(patch.teamDefault !== undefined ? { teamDefault: patch.teamDefault } : {}),
      ...(patch.monsterOverride !== undefined ? { monsterOverride: patch.monsterOverride } : {}),
      ...(patch.build !== undefined ? { build: patch.build } : {}),
      ...(patch.privateNotes !== undefined ? { privateNotes: patch.privateNotes } : {}),
      updatedAt: now.toISOString(),
    };
    await tx
      .update(gmCreature)
      .set({
        name: updatedSpec.name,
        teamDefault: updatedSpec.teamDefault,
        spec: updatedSpec,
        updatedAt: now,
      })
      .where(eq(gmCreature.id, creatureId));
    return updatedSpec;
  });
}

export async function deleteGmCreature(userId: string, campaignId: string, creatureId: string) {
  return db.transaction(async (tx) => {
    await requireGm(tx, campaignId, userId);
    const deleted = await tx
      .delete(gmCreature)
      .where(and(eq(gmCreature.id, creatureId), eq(gmCreature.campaignId, campaignId)))
      .returning({ id: gmCreature.id });
    if (deleted.length === 0) throw new GmCampaignError("Criatura não encontrada.", 404);
    return { ok: true };
  });
}

// =========================================================================
// Encontros (Rascunho -> Revisão Publicada Imutável -> Dry-Run)
// =========================================================================

export async function saveGmEncounterDraft(
  userId: string,
  campaignId: string,
  draft: GmEncounterDraft,
  encounterId?: string,
) {
  return db.transaction(async (tx) => {
    await requireGm(tx, campaignId, userId);
    const creatures = await loadCreaturesMap(tx, campaignId);
    const errors = validateEncounterDraft(draft, creatures);
    if (errors.length > 0) {
      throw new GmCampaignError(errors[0]!, 400);
    }

    const now = new Date();
    if (encounterId) {
      const [existing] = await tx
        .select()
        .from(gmEncounter)
        .where(and(eq(gmEncounter.id, encounterId), eq(gmEncounter.campaignId, campaignId)))
        .for("update");
      if (!existing) throw new GmCampaignError("Encontro não encontrado.", 404);
      await tx
        .update(gmEncounter)
        .set({
          title: draft.title,
          draft,
          updatedAt: now,
        })
        .where(eq(gmEncounter.id, encounterId));
      return {
        id: encounterId,
        title: draft.title,
        draft,
        latestRevisionId: existing.latestRevisionId,
        latestRevisionNumber: existing.latestRevisionNumber,
      };
    }

    const id = randomUUID();
    await tx.insert(gmEncounter).values({
      id,
      campaignId,
      title: draft.title,
      draft,
      latestRevisionId: null,
      latestRevisionNumber: 0,
      createdAt: now,
      updatedAt: now,
    });
    return {
      id,
      title: draft.title,
      draft,
      latestRevisionId: null,
      latestRevisionNumber: 0,
    };
  });
}

export async function publishGmEncounter(
  userId: string,
  campaignId: string,
  encounterId: string,
) {
  return db.transaction(async (tx) => {
    await requireGm(tx, campaignId, userId);
    const [enc] = await tx
      .select()
      .from(gmEncounter)
      .where(and(eq(gmEncounter.id, encounterId), eq(gmEncounter.campaignId, campaignId)))
      .for("update");
    if (!enc) throw new GmCampaignError("Encontro não encontrado.", 404);
    const creatures = await loadCreaturesMap(tx, campaignId);
    const nextNumber = enc.latestRevisionNumber + 1;
    const now = new Date();
    let revisionData;
    try {
      revisionData = buildPublishedRevision({
        encounterId: enc.id,
        revisionNumber: nextNumber,
        draft: enc.draft,
        creatures,
        publishedAt: now.toISOString(),
      });
    } catch (err) {
      throw new GmCampaignError(
        err instanceof Error ? err.message : "Encontro inválido para publicação.",
        400,
      );
    }

    const revisionId = randomUUID();
    await tx.insert(gmEncounterRevision).values({
      id: revisionId,
      campaignId,
      encounterId: enc.id,
      revisionNumber: nextNumber,
      data: revisionData,
      publishedAt: now,
    });
    await tx
      .update(gmEncounter)
      .set({
        latestRevisionId: revisionId,
        latestRevisionNumber: nextNumber,
        updatedAt: now,
      })
      .where(eq(gmEncounter.id, enc.id));

    return { revisionId, revisionNumber: nextNumber, data: revisionData };
  });
}

export async function buildGmEncounterDryRun(
  userId: string,
  campaignId: string,
  encounterId: string,
) {
  return db.transaction(
    async (tx) => {
      await requireGm(tx, campaignId, userId);
      const [enc] = await tx
        .select()
        .from(gmEncounter)
        .where(and(eq(gmEncounter.id, encounterId), eq(gmEncounter.campaignId, campaignId)));
      if (!enc) throw new GmCampaignError("Encontro não encontrado.", 404);
      const creatures = await loadCreaturesMap(tx, campaignId);
      const heroes = await loadHeroesWithMembers(tx, campaignId);
      const preset = getGmMapPreset(enc.draft.mapPresetId);

      // Se ainda não há jogadores na campanha, gera 4 heróis sintéticos nível 3 para ensaio!
      const fallbackHeroes: GmHeroMemberView[] =
        heroes.length > 0
          ? heroes
          : (["fighter", "cleric", "rogue", "wizard"] as const).map((cls, idx) => {
              const b = generateCharacter({ classId: cls, level: 3, seed: 500 + idx });
              return {
                heroId: `sim-hero-${idx + 1}`,
                userId: userId,
                alias: "Simulação",
                build: b,
                vitals: initialHeroVitals(b, new Date().toISOString()),
              };
            });

      const revData = buildPublishedRevision({
        encounterId: enc.id,
        revisionNumber: enc.latestRevisionNumber + 1,
        draft: enc.draft,
        creatures,
        publishedAt: new Date().toISOString(),
      });
      const run = startEncounterFromRevision({
        revisionId: `dry-run-${enc.id}`,
        revision: revData,
        heroes: fallbackHeroes,
        seed: randomInt(1, 2147483647),
      });
      const difficulty = evaluateEncounterDifficulty(
        enc.draft,
        fallbackHeroes.map((h) => h.build),
        creatures,
        preset.map,
      );
      return {
        simulatedParty: heroes.length === 0,
        difficulty,
        run,
      };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

// =========================================================================
// Sessões, Snapshots Projetados e Comandos Transacionais
// =========================================================================

export async function openGmSession(
  userId: string,
  campaignId: string,
  input: { title?: string; mapPresetId?: string },
) {
  return db.transaction(async (tx) => {
    await requireGm(tx, campaignId, userId);
    const [camp] = await tx
      .select()
      .from(gmCampaign)
      .where(eq(gmCampaign.id, campaignId));
    if (!camp || camp.status === "archived") {
      throw new GmCampaignError("Campanha arquivada ou indisponível.", 404);
    }
    const heroes = await loadHeroesWithMembers(tx, campaignId);
    const presetId =
      input.mapPresetId && hasGmMapPreset(input.mapPresetId)
        ? input.mapPresetId
        : "camp-night";
    const scene = buildSessionSceneState(presetId, heroes, randomInt(1, 2147483647));
    const id = randomUUID();
    const now = new Date();
    const title = input.title?.trim() || `Sessão · ${camp.title}`;

    await tx.insert(gmSession).values({
      id,
      campaignId,
      openedBy: userId,
      title,
      phase: "scene",
      revision: 1,
      scene,
      activeRunId: null,
      openedAt: now,
      updatedAt: now,
    });

    await appendEvent(tx, {
      campaignId,
      sessionId: id,
      visibility: "public",
      kind: "system",
      actorUserId: userId,
      summary: `Sessão "${title}" aberta na cena ${scene.sceneState.title}.`,
    });

    return { sessionId: id };
  });
}

export async function readGmSessionSnapshot(
  userId: string,
  campaignId: string,
  sessionId: string,
  options?: { viewAsPlayer?: boolean },
): Promise<GmSessionSnapshot | PlayerSessionSnapshot> {
  return db.transaction(
    async (tx) => {
      const member = await requireActiveMember(tx, campaignId, userId);
      const [camp] = await tx
        .select()
        .from(gmCampaign)
        .where(eq(gmCampaign.id, campaignId));
      const [sess] = await tx
        .select()
        .from(gmSession)
        .where(and(eq(gmSession.id, sessionId), eq(gmSession.campaignId, campaignId)));
      if (!camp || !sess) throw new GmCampaignError("Sessão indisponível.", 404);

      const members = await tx
        .select()
        .from(gmMember)
        .where(and(eq(gmMember.campaignId, campaignId), eq(gmMember.status, "active")));
      const heroes = await tx
        .select()
        .from(gmHero)
        .where(eq(gmHero.campaignId, campaignId));
      const heroByUser = new Map(heroes.map((h) => [h.ownerId, h]));

      let runData: GmEncounterRunData | null = null;
      if (sess.activeRunId) {
        const [runRow] = await tx
          .select()
          .from(gmEncounterRun)
          .where(
            and(
              eq(gmEncounterRun.id, sess.activeRunId),
              eq(gmEncounterRun.sessionId, sess.id),
            ),
          );
        if (runRow) runData = runRow.data;
      }

      const rawEvents = await tx
        .select()
        .from(gmEvent)
        .where(eq(gmEvent.sessionId, sess.id))
        .orderBy(gmEvent.seq)
        .limit(200);

      const events: GmEventEntry[] = rawEvents.map((e) => ({
        id: e.id,
        seq: e.seq,
        visibility: e.visibility,
        ...(e.audienceUserIds ? { audienceUserIds: e.audienceUserIds } : {}),
        kind: e.kind,
        ...(e.actorUserId ? { actorUserId: e.actorUserId } : {}),
        summary: e.summary,
        ...(e.payload ? { payload: e.payload } : {}),
        createdAt: e.createdAt.toISOString(),
      }));

      let publishedEncounters: GmSessionSnapshot["publishedEncounters"] = [];
      if (member.role === "gm") {
        const encRows = await tx
          .select()
          .from(gmEncounter)
          .where(eq(gmEncounter.campaignId, campaignId))
          .orderBy(desc(gmEncounter.updatedAt));
        publishedEncounters = encRows
          .filter((e) => e.latestRevisionId !== null && e.latestRevisionNumber > 0)
          .map((e) => ({
            encounterId: e.id,
            revisionId: e.latestRevisionId!,
            revisionNumber: e.latestRevisionNumber,
            title: e.title,
            mapPresetId: e.draft.mapPresetId,
            unitCount: e.draft.units.length,
          }));
      }

      const nowMs = Date.now();
      return projectSessionSnapshot({
        campaignId: camp.id,
        campaignTitle: camp.title,
        privateNotes: member.role === "gm" ? (camp.privateNotes ?? "") : undefined,
        sessionId: sess.id,
        phase: sess.phase,
        revision: sess.revision,
        viewerRole: member.role,
        viewingAsPlayer: member.role === "gm" && Boolean(options?.viewAsPlayer),
        viewerUserId: userId,
        settings: camp.settings,
        members: members.map((m) => {
          const h = heroByUser.get(m.userId);
          return {
            userId: m.userId,
            role: m.role,
            alias: m.alias,
            heroId: h?.id ?? null,
            heroName: h?.name ?? null,
            heroLevel: h?.level ?? null,
            vitals: h?.vitals ?? null,
            online: Boolean(m.lastSeenAt && nowMs - m.lastSeenAt.getTime() < 120_000),
          };
        }),
        scene: sess.scene,
        run: runData,
        publishedEncounters,
        events,
        nowMs,
      });
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

async function syncCombatHeroVitals(
  tx: Tx,
  campaignId: string,
  run: GmEncounterRunData,
  nowIso: string,
) {
  for (const c of run.combat.combatants) {
    if (c.team !== "party" || !c.ownerId) continue;
    const vitals = extractHeroVitals(c, nowIso);
    await tx
      .update(gmHero)
      .set({ vitals, updatedAt: new Date(nowIso) })
      .where(and(eq(gmHero.id, c.id), eq(gmHero.campaignId, campaignId)));
  }
}

export async function executeGmSessionCommand(
  userId: string,
  campaignId: string,
  sessionId: string,
  envelope: {
    expectedRevision: number;
    idempotencyKey: string;
    command: GmSessionCommand;
  },
) {
  const payloadHash = stableHash(envelope.command);

  return db.transaction(async (tx) => {
    const [sess] = await tx
      .select()
      .from(gmSession)
      .where(and(eq(gmSession.id, sessionId), eq(gmSession.campaignId, campaignId)))
      .for("update");
    if (!sess) throw new GmCampaignError("Sessão indisponível.", 404);

    const member = await requireActiveMember(tx, campaignId, userId);
    const isGm = member.role === "gm";
    const [camp] = await tx
      .select()
      .from(gmCampaign)
      .where(eq(gmCampaign.id, campaignId));
    if (!camp) throw new GmCampaignError("Campanha indisponível.", 404);

    // Idempotência: mesma chave + mesmo payload -> retorna recibo gravado
    const [prior] = await tx
      .select()
      .from(gmCommand)
      .where(
        and(
          eq(gmCommand.sessionId, sessionId),
          eq(gmCommand.actorId, userId),
          eq(gmCommand.idempotencyKey, envelope.idempotencyKey),
        ),
      );
    if (prior) {
      if (prior.payloadHash !== payloadHash) {
        throw new GmCampaignError(
          "Chave de idempotência reutilizada com comando diferente.",
          409,
          sess.revision,
        );
      }
      return prior.receipt;
    }

    if (sess.revision !== envelope.expectedRevision) {
      throw new GmCampaignError(
        "A mesa foi atualizada por outro participante. Recarregando estado atual.",
        409,
        sess.revision,
      );
    }

    if (sess.phase === "closed") {
      throw new GmCampaignError("Esta sessão já foi encerrada.", 409, sess.revision);
    }

    const cmd = envelope.command;
    const now = new Date();
    const nowIso = now.toISOString();
    const nowMs = now.getTime();

    // Atualiza presença do membro ativo
    await tx
      .update(gmMember)
      .set({ lastSeenAt: now })
      .where(and(eq(gmMember.campaignId, campaignId), eq(gmMember.userId, userId)));

    // Bloqueio estrito quando pausado
    const allowedWhilePaused = new Set<GmSessionCommand["type"]>([
      "resume_session",
      "gm_intervene",
      "roll_check",
      "soundboard_set_loops",
      "finish_encounter",
      "close_session",
    ]);
    if (sess.phase === "paused" && (!isGm || !allowedWhilePaused.has(cmd.type))) {
      throw new GmCampaignError(
        "A sessão está pausada pelo mestre. Aguarde a retomada.",
        409,
        sess.revision,
      );
    }

    const heroes = await loadHeroesWithMembers(tx, campaignId);
    const ownHero = heroes.find((h) => h.userId === userId);
    let nextPhase: GmSessionPhase = sess.phase;
    let nextScene = structuredClone(sess.scene);
    let nextActiveRunId = sess.activeRunId;
    let nextPausedReason = sess.pausedReason;

    // Carregar run ativa se existir
    let activeRunRow: typeof gmEncounterRun.$inferSelect | undefined;
    if (sess.activeRunId) {
      const [row] = await tx
        .select()
        .from(gmEncounterRun)
        .where(
          and(
            eq(gmEncounterRun.id, sess.activeRunId),
            eq(gmEncounterRun.sessionId, sess.id),
          ),
        )
        .for("update");
      activeRunRow = row;
    }

    let extraReceipt: Record<string, unknown> = {};

    const combatApplyOpts = (run: GmEncounterRunData): ApplyActionOptions => ({
      aooMode: "prompt",
      shouldPromptAoo: (reactor) => {
        if (reactor.team === "party" && reactor.ownerId) return true;
        return run.unitControl[reactor.id] === "manual";
      },
      revealHpInLog: (target) =>
        target.team === "party" || camp.settings.showEnemyHpToPlayers,
    });

    switch (cmd.type) {
      case "scene_move_hero": {
        if (sess.phase !== "scene") {
          throw new GmCampaignError("Movimento de cena só é permitido fora de combate.", 409);
        }
        if (!isGm && ownHero?.heroId !== cmd.heroId) {
          throw new GmCampaignError("Você só pode mover o seu próprio herói.", 403);
        }
        nextScene.sceneState = moveSceneHero(nextScene.sceneState, cmd.heroId, cmd.position);
        break;
      }

      case "scene_set_stance": {
        if (sess.phase !== "scene") {
          throw new GmCampaignError("Postura de cena só pode mudar fora de combate.", 409);
        }
        if (!isGm && ownHero?.heroId !== cmd.heroId) {
          throw new GmCampaignError("Você só pode alterar a postura do seu herói.", 403);
        }
        nextScene.sceneState = setHeroStance(nextScene.sceneState, cmd.heroId, cmd.stance);
        break;
      }

      case "scene_set_map": {
        if (!isGm) throw new GmCampaignError("Apenas o mestre pode trocar o mapa da cena.", 403);
        if (sess.phase !== "scene") {
          throw new GmCampaignError("Finalize ou saia do combate antes de trocar o mapa da cena.", 409);
        }
        if (!hasGmMapPreset(cmd.mapPresetId)) {
          throw new GmCampaignError("Preset de mapa inválido.", 400);
        }
        nextScene = buildSessionSceneState(cmd.mapPresetId, heroes, randomInt(1, 2147483647));
        await appendEvent(tx, {
          campaignId,
          sessionId,
          visibility: "public",
          kind: "scene",
          actorUserId: userId,
          summary: `Cena alterada para ${nextScene.sceneState.title}.`,
        });
        break;
      }

      case "scene_alert_party": {
        if (!isGm) throw new GmCampaignError("Apenas o mestre pode alertar o grupo.", 403);
        nextScene.sceneState = alertCampParty(nextScene.sceneState);
        await appendEvent(tx, {
          campaignId,
          sessionId,
          visibility: "public",
          kind: "scene",
          actorUserId: userId,
          summary: "O grupo foi acordado e colocado em alerta.",
        });
        break;
      }

      case "soundboard_set_loops": {
        if (!isGm) throw new GmCampaignError("Apenas o mestre controla a atmosfera sonora.", 403);
        nextScene.activeAmbientLoops = cmd.loops;
        if (cmd.volume !== undefined) nextScene.ambientVolume = cmd.volume;
        break;
      }

      case "soundboard_fire_cue": {
        if (!isGm) throw new GmCampaignError("Apenas o mestre dispara estímulos da cena.", 403);
        const spec = cmd.soundId
          ? buildSoundCueSpec(cmd.soundId, {
              origin: cmd.origin,
              audience: cmd.audience,
              dcOverride: cmd.dcOverride,
            })
          : cmd.cueId ?? null;
        if (!spec) throw new GmCampaignError("Estímulo ou som não encontrado.", 400);
        const fired = fireSceneCue(nextScene.sceneState, spec, nowMs, {
          audience: cmd.audience,
          originOverride: cmd.origin,
          opacityOverride: cmd.opacityOverride,
        });
        if (!fired.record) throw new GmCampaignError("Não foi possível disparar o estímulo.", 400);
        nextScene.sceneState = fired.state;
        await appendEvent(tx, {
          campaignId,
          sessionId,
          visibility: "gm-secret",
          kind: "cue",
          actorUserId: userId,
          summary: `[Soundboard] ${fired.record.spec.labelInternal} (${cmd.fireMode === "perception" ? "estímulo de percepção" : "impacto/clima"})`,
          payload: {
            cueOccurrenceId: fired.record.cueOccurrenceId,
            eligibleCount: fired.record.eligibleHeroIds.length,
          },
        });
        break;
      }

      case "scene_declare_perceived": {
        const targetHeroId = isGm ? cmd.heroId : ownHero?.heroId;
        if (!targetHeroId) {
          throw new GmCampaignError("Herói não vinculado à mesa.", 400);
        }
        const res = declarePerceived(
          nextScene.sceneState,
          {
            heroId: targetHeroId,
            clickedPos: cmd.clickedPos,
            source: "hud_button",
          },
          nowMs,
        );
        nextScene.sceneState = res.state;
        extraReceipt = { matched: res.matched, message: res.message };
        if (res.matched) {
          await appendEvent(tx, {
            campaignId,
            sessionId,
            visibility: "actor-private",
            audienceUserIds: [userId],
            kind: "cue",
            actorUserId: userId,
            summary: `${ownHero?.build.name ?? "Herói"} notou um indício na cena.`,
          });
        }
        break;
      }

      case "scene_resolve_perception": {
        if (!isGm && ownHero?.heroId !== cmd.heroId) {
          throw new GmCampaignError("Você só pode rolar percepção pelo seu próprio herói.", 403);
        }
        const resolved = resolveScenePerceptionCheck(
          nextScene.sceneState,
          {
            heroId: cmd.heroId,
            skillId: cmd.skillId,
            cueOccurrenceId: cmd.cueOccurrenceId,
            dcOverride: isGm ? cmd.dcOverride : undefined,
          },
          nowMs,
        );
        if (resolved.error || !resolved.check) {
          throw new GmCampaignError(resolved.error ?? "Não foi possível resolver o teste.", 400);
        }
        nextScene.sceneState = resolved.state;
        extraReceipt = { check: resolved.check };
        await appendEvent(tx, {
          campaignId,
          sessionId,
          visibility: "public",
          kind: "check",
          actorUserId: userId,
          summary: `${resolved.check.heroName} rolou ${resolved.check.skillName}: ${resolved.check.total} (${resolved.check.success ? "Sucesso" : "Falha"})`,
          payload: { check: resolved.check },
        });
        break;
      }

      case "start_encounter": {
        if (!isGm) throw new GmCampaignError("Apenas o mestre pode iniciar iniciativa.", 403);
        const [revRow] = await tx
          .select()
          .from(gmEncounterRevision)
          .where(
            and(
              eq(gmEncounterRevision.id, cmd.revisionId),
              eq(gmEncounterRevision.campaignId, campaignId),
            ),
          );
        if (!revRow) {
          throw new GmCampaignError("Revisão publicada do encontro não encontrada.", 404);
        }
        if (heroes.length === 0) {
          throw new GmCampaignError(
            "Convide ao menos um jogador com herói vinculado antes de iniciar o encontro.",
            400,
          );
        }
        const runData = startEncounterFromRevision({
          revisionId: revRow.id,
          revision: revRow.data,
          heroes,
          seed: cmd.seed ?? randomInt(1, 2147483647),
          currentScene: nextScene,
          fromCurrentScene: cmd.fromCurrentScene,
        });
        const runId = randomUUID();
        await tx.insert(gmEncounterRun).values({
          id: runId,
          campaignId,
          sessionId,
          encounterId: revRow.encounterId,
          revisionId: revRow.id,
          status: "active",
          data: runData,
          createdAt: now,
          updatedAt: now,
        });
        nextActiveRunId = runId;
        nextPhase = "combat";
        nextPausedReason = null;
        await appendEvent(tx, {
          campaignId,
          sessionId,
          visibility: "public",
          kind: "combat",
          actorUserId: userId,
          summary: `Encontro "${runData.title}" iniciado! Iniciativa rolada (Rodada 1).`,
        });
        break;
      }

      case "combat_action": {
        if (sess.phase !== "combat" || !activeRunRow) {
          throw new GmCampaignError("Não há combate ativo no momento.", 409);
        }
        const run = structuredClone(activeRunRow.data);
        const action = cmd.action as unknown as CombatAction;

        if (run.combat.pendingAoo) {
          const reactor = run.combat.combatants.find(
            (c) => c.id === run.combat.pendingAoo!.reactorId,
          );
          if (!reactor) throw new GmCampaignError("Reator de AoO inválido.", 400);
          if (isGm) {
            if (reactor.ownerId && reactor.team === "party") {
              throw new GmCampaignError("Aguardando a reação do jogador dono do herói.", 403);
            }
          } else if (reactor.ownerId !== userId) {
            throw new GmCampaignError("Este Ataque de Oportunidade pertence a outro jogador.", 403);
          }
          if (action.actorId !== reactor.id) {
            throw new GmCampaignError("Ator da reação não corresponde ao AoO pendente.", 400);
          }
        } else {
          const actor = currentActor(run.combat);
          if (action.actorId !== actor.id) {
            throw new GmCampaignError("Não é o turno deste combatente.", 409);
          }
          if (isGm) {
            if (actor.ownerId && actor.team === "party") {
              throw new GmCampaignError(
                "Aguardando o turno do jogador (use Intervenção do Mestre se precisar pular ausente).",
                403,
              );
            }
          } else if (actor.ownerId !== userId) {
            throw new GmCampaignError("Você só pode agir no turno do seu próprio herói.", 403);
          }
        }

        const prevLogLen = run.combat.log.length;
        try {
          run.combat = applyAction(run.combat, action, combatApplyOpts(run));
        } catch (err) {
          throw new GmCampaignError(
            err instanceof Error ? err.message : "Ação ilegal de combate.",
            400,
          );
        }

        await tx
          .update(gmEncounterRun)
          .set({ data: run, updatedAt: now })
          .where(eq(gmEncounterRun.id, activeRunRow.id));
        await syncCombatHeroVitals(tx, campaignId, run, nowIso);

        const newLogs = run.combat.log.slice(prevLogLen);
        const summaryLine = newLogs[newLogs.length - 1]?.message;
        if (summaryLine) {
          await appendEvent(tx, {
            campaignId,
            sessionId,
            visibility: "public",
            kind: "combat",
            actorUserId: userId,
            summary: summaryLine,
          });
        }
        break;
      }

      case "ai_step_action":
      case "ai_play_unit_turn": {
        if (!isGm) throw new GmCampaignError("Apenas o mestre pode acionar a IA.", 403);
        if (sess.phase !== "combat" || !activeRunRow) {
          throw new GmCampaignError("Não há combate ativo.", 409);
        }
        const run = structuredClone(activeRunRow.data);
        if (run.combat.pendingAoo) {
          throw new GmCampaignError("Resolva o Ataque de Oportunidade pendente primeiro.", 409);
        }
        const actor = currentActor(run.combat);
        if (cmd.actorId && cmd.actorId !== actor.id) {
          throw new GmCampaignError("O turno atual já pertence a outro combatente.", 409);
        }
        if (actor.ownerId && actor.team === "party") {
          throw new GmCampaignError("Não é possível rodar IA no turno de um herói de jogador.", 400);
        }

        const prevLogLen = run.combat.log.length;
        const aiOpts = {
          ...combatApplyOpts(run),
          difficulty: run.combat.aiDifficulty ?? camp.settings.defaultAiDifficulty,
        };
        run.combat =
          cmd.type === "ai_step_action"
            ? stepAiAction(run.combat, actor.id, { ...aiOpts, singleAction: true })
            : playAiUnitTurn(run.combat, actor.id, aiOpts);

        await tx
          .update(gmEncounterRun)
          .set({ data: run, updatedAt: now })
          .where(eq(gmEncounterRun.id, activeRunRow.id));
        await syncCombatHeroVitals(tx, campaignId, run, nowIso);

        const newLogs = run.combat.log.slice(prevLogLen);
        if (newLogs.length > 0) {
          await appendEvent(tx, {
            campaignId,
            sessionId,
            visibility: "public",
            kind: "combat",
            actorUserId: userId,
            summary: `[IA · ${actor.name}] ${newLogs[newLogs.length - 1]!.message}`,
          });
        }
        break;
      }

      case "set_unit_control": {
        if (!isGm) throw new GmCampaignError("Apenas o mestre altera o modo Manual/IA.", 403);
        if (!activeRunRow) throw new GmCampaignError("Não há encontro em andamento.", 409);
        const run = structuredClone(activeRunRow.data);
        const target = run.combat.combatants.find((c) => c.id === cmd.combatantId);
        if (!target) throw new GmCampaignError("Combatente não encontrado.", 404);
        if (target.ownerId && target.team === "party") {
          throw new GmCampaignError("Heróis de jogadores não podem ser trocados para IA.", 400);
        }
        run.unitControl[target.id] = cmd.control;
        await tx
          .update(gmEncounterRun)
          .set({ data: run, updatedAt: now })
          .where(eq(gmEncounterRun.id, activeRunRow.id));
        await appendEvent(tx, {
          campaignId,
          sessionId,
          visibility: "gm-secret",
          kind: "system",
          actorUserId: userId,
          summary: `${target.name} agora está em modo ${cmd.control === "manual" ? "Manual (Mestre)" : "Automático (IA)"}.`,
        });
        break;
      }

      case "gm_intervene": {
        if (!isGm) throw new GmCampaignError("Apenas o mestre pode realizar intervenções.", 403);
        if (!activeRunRow) throw new GmCampaignError("Não há encontro em andamento.", 409);
        let result;
        try {
          result = applyGmIntervention(activeRunRow.data, cmd.intervention, nowIso);
        } catch (err) {
          throw new GmCampaignError(
            err instanceof Error ? err.message : "Intervenção inválida.",
            400,
          );
        }
        await tx
          .update(gmEncounterRun)
          .set({ data: result.run, updatedAt: now })
          .where(eq(gmEncounterRun.id, activeRunRow.id));
        await syncCombatHeroVitals(tx, campaignId, result.run, nowIso);

        await appendEvent(tx, {
          campaignId,
          sessionId,
          visibility: "public",
          kind: "gm-intervention",
          actorUserId: userId,
          summary: result.summary,
          payload: {
            kind: cmd.intervention.kind,
            reason: cmd.intervention.reason,
          },
        });
        break;
      }

      case "roll_check": {
        if (!isGm) {
          if (
            !camp.settings.allowPlayerFreeRoll ||
            cmd.check.mode !== "dice" ||
            cmd.check.visibility !== "public"
          ) {
            throw new GmCampaignError("Jogadores só podem realizar rolagens públicas livres.", 403);
          }
        }
        const resolved = resolveAdHocCheck({
          check: cmd.check,
          seed: randomInt(1, 2147483647),
          combat: activeRunRow?.data.combat ?? null,
          heroes,
        });

        // Se falhou em save com dano configurado pelo GM, aplica no combate ativo ou no HeroVitals
        const saveTargetId = cmd.check.mode === "save" ? cmd.check.targetId : null;
        if (
          isGm &&
          saveTargetId &&
          resolved.appliedDamage &&
          resolved.appliedDamage > 0
        ) {
          if (activeRunRow) {
            const run = structuredClone(activeRunRow.data);
            const target = run.combat.combatants.find((c) => c.id === saveTargetId);
            if (target) {
              target.hp -= resolved.appliedDamage;
              syncHpConditions(target);
              run.combat.log.push({
                type: "save",
                actorId: target.id,
                targetId: target.id,
                dice: resolved.outcome.dice,
                bonus: resolved.outcome.bonus,
                dc: resolved.outcome.dc,
                total: resolved.outcome.total,
                check: resolved.outcome,
                message: resolved.summary,
              });
              await tx
                .update(gmEncounterRun)
                .set({ data: run, updatedAt: now })
                .where(eq(gmEncounterRun.id, activeRunRow.id));
              await syncCombatHeroVitals(tx, campaignId, run, nowIso);
            }
          } else {
            const hero = heroes.find((h) => h.heroId === saveTargetId);
            if (hero) {
              const updatedVitals = {
                ...hero.vitals,
                currentHp: hero.vitals.currentHp - resolved.appliedDamage,
                updatedAt: nowIso,
              };
              await tx
                .update(gmHero)
                .set({ vitals: updatedVitals, updatedAt: now })
                .where(and(eq(gmHero.id, hero.heroId), eq(gmHero.campaignId, campaignId)));
            }
          }
        } else if (activeRunRow && cmd.check.visibility === "public") {
          const run = structuredClone(activeRunRow.data);
          run.combat.log.push({
            type: cmd.check.mode === "save" ? "save" : "skill",
            actorId: resolved.outcome.actorId,
            targetId: resolved.outcome.targetId,
            dice: resolved.outcome.dice,
            bonus: resolved.outcome.bonus,
            dc: resolved.outcome.dc,
            total: resolved.outcome.total,
            check: resolved.outcome,
            message: resolved.summary,
          });
          await tx
            .update(gmEncounterRun)
            .set({ data: run, updatedAt: now })
            .where(eq(gmEncounterRun.id, activeRunRow.id));
        }

        extraReceipt = { check: resolved.outcome, summary: resolved.summary };
        await appendEvent(tx, {
          campaignId,
          sessionId,
          visibility: cmd.check.visibility,
          kind: "check",
          actorUserId: userId,
          summary: resolved.summary,
          payload: { check: resolved.outcome },
        });
        break;
      }

      case "pause_session": {
        if (!isGm) throw new GmCampaignError("Apenas o mestre pode pausar a sessão.", 403);
        nextPhase = "paused";
        nextPausedReason = cmd.reason ?? "Pausa solicitada pelo mestre";
        if (activeRunRow) {
          const run = structuredClone(activeRunRow.data);
          run.clock = { ...(run.clock ?? {}), pausedAt: nowIso };
          await tx
            .update(gmEncounterRun)
            .set({ status: "paused", data: run, updatedAt: now })
            .where(eq(gmEncounterRun.id, activeRunRow.id));
        }
        await appendEvent(tx, {
          campaignId,
          sessionId,
          visibility: "public",
          kind: "system",
          actorUserId: userId,
          summary: `Sessão pausada${cmd.reason ? `: ${cmd.reason}` : "."}`,
        });
        break;
      }

      case "resume_session": {
        if (!isGm) throw new GmCampaignError("Apenas o mestre pode retomar a sessão.", 403);
        nextPhase = activeRunRow && activeRunRow.status !== "finished" ? "combat" : "scene";
        nextPausedReason = null;
        if (activeRunRow && activeRunRow.status === "paused") {
          const run = structuredClone(activeRunRow.data);
          if (run.clock) delete run.clock.pausedAt;
          await tx
            .update(gmEncounterRun)
            .set({ status: "active", data: run, updatedAt: now })
            .where(eq(gmEncounterRun.id, activeRunRow.id));
        }
        await appendEvent(tx, {
          campaignId,
          sessionId,
          visibility: "public",
          kind: "system",
          actorUserId: userId,
          summary: "Sessão retomada pelo mestre.",
        });
        break;
      }

      case "finish_encounter": {
        if (!isGm) throw new GmCampaignError("Apenas o mestre pode encerrar o encontro.", 403);
        if (!activeRunRow) throw new GmCampaignError("Não há encontro ativo.", 409);
        const run = structuredClone(activeRunRow.data);
        run.outcome = cmd.outcome;
        if (cmd.note) run.outcomeNote = cmd.note;
        if (cmd.outcome === "party_won") run.combat.status = "party_won";
        else if (cmd.outcome === "party_lost") run.combat.status = "party_lost";
        await syncCombatHeroVitals(tx, campaignId, run, nowIso);
        await tx
          .update(gmEncounterRun)
          .set({ status: "finished", data: run, updatedAt: now })
          .where(eq(gmEncounterRun.id, activeRunRow.id));
        if (cmd.returnToScene) {
          nextActiveRunId = null;
          nextPhase = "scene";
        }
        await appendEvent(tx, {
          campaignId,
          sessionId,
          visibility: "public",
          kind: "combat",
          actorUserId: userId,
          summary: `Encontro "${run.title}" encerrado (${cmd.outcome})${cmd.note ? `: ${cmd.note}` : "."}`,
        });
        break;
      }

      case "rest_party": {
        if (!isGm) throw new GmCampaignError("Apenas o mestre concede descanso ao grupo.", 403);
        if (sess.phase === "combat") {
          throw new GmCampaignError("Encerre o combate antes de descansar o grupo.", 409);
        }
        for (const hero of heroes) {
          const fresh = initialHeroVitals(hero.build, nowIso);
          const updated = {
            ...hero.vitals,
            ...(cmd.fullHeal ? { currentHp: fresh.currentHp, maxHpSnapshot: fresh.maxHpSnapshot } : {}),
            ...(cmd.clearConditions ? { conditions: [], activeEffects: [] } : {}),
            updatedAt: nowIso,
          };
          await tx
            .update(gmHero)
            .set({ vitals: updated, updatedAt: now })
            .where(and(eq(gmHero.id, hero.heroId), eq(gmHero.campaignId, campaignId)));
        }
        await appendEvent(tx, {
          campaignId,
          sessionId,
          visibility: "public",
          kind: "scene",
          actorUserId: userId,
          summary: "O grupo descansou e recuperou seus pontos de vida.",
        });
        break;
      }

      case "gm_grant_loot": {
        if (!isGm) throw new GmCampaignError("Apenas o mestre pode conceder saque ou ouro.", 403);
        const [heroRow] = await tx
          .select()
          .from(gmHero)
          .where(and(eq(gmHero.id, cmd.heroId), eq(gmHero.campaignId, campaignId)));
        if (!heroRow) throw new GmCampaignError("Herói não encontrado nesta campanha.", 404);
        if (!cmd.itemId && !cmd.goldDeltaCp) {
          throw new GmCampaignError("Informe ouro ou um item do compêndio para conceder.", 400);
        }
        const entry = cmd.itemId ? findCompendiumEntry(cmd.itemId) : null;
        if (cmd.itemId && !entry) {
          throw new GmCampaignError(`Item desconhecido no compêndio: ${cmd.itemId}`, 400);
        }
        let granted;
        try {
          granted = applyGmGrantLootToBuild(heroRow.build, {
            campaignId,
            goldDeltaCp: cmd.goldDeltaCp,
            ...(entry ? { entry } : {}),
            quantity: cmd.quantity,
            identified: cmd.identified,
            note: cmd.note,
            nowIso,
          });
        } catch (err) {
          throw new GmCampaignError(
            err instanceof Error ? err.message : "Não foi possível conceder este item.",
            400,
          );
        }

        await tx
          .update(gmHero)
          .set({ build: granted.build, updatedAt: now })
          .where(and(eq(gmHero.id, heroRow.id), eq(gmHero.campaignId, campaignId)));

        if (heroRow.sourceCharacterId) {
          const [sourceChar] = await tx
            .select()
            .from(character)
            .where(and(eq(character.id, heroRow.sourceCharacterId), isNull(character.deletedAt)));
          if (sourceChar) {
            await writeBuildAndSnapshot(tx, {
              ...granted.build,
              id: sourceChar.id,
              ownerId: sourceChar.ownerId,
            });
          }
        }

        nextScene = {
          ...nextScene,
          sceneState: {
            ...nextScene.sceneState,
            party: nextScene.sceneState.party.map((p) =>
              p.id === heroRow.id ? granted.build : p,
            ),
          },
        };

        await appendEvent(tx, {
          campaignId,
          sessionId,
          visibility: "public",
          kind: "gm-intervention",
          actorUserId: userId,
          summary: `${heroRow.name} recebeu ${granted.publicLabel}${cmd.note ? ` (${cmd.note})` : ""}.`,
          payload: {
            heroId: heroRow.id,
            goldDeltaCp: granted.goldDeltaCp,
            identified: cmd.identified !== false,
            grantedCount: granted.grantedInstances.length,
          },
        });
        if (cmd.identified === false && granted.grantedInstances.length > 0) {
          await appendEvent(tx, {
            campaignId,
            sessionId,
            visibility: "gm-secret",
            kind: "gm-intervention",
            actorUserId: userId,
            summary: `[Segredo] Item real concedido a ${heroRow.name}: ${granted.secretLabel}.`,
            payload: {
              heroId: heroRow.id,
              instanceIds: granted.grantedInstances.map((i) => i.instanceId),
              itemId: entry?.id,
            },
          });
        }
        extraReceipt.grantedInstanceIds = granted.grantedInstances.map((i) => i.instanceId);
        break;
      }

      case "gm_identify_item": {
        if (!isGm) throw new GmCampaignError("Apenas o mestre pode identificar itens.", 403);
        const [heroRow] = await tx
          .select()
          .from(gmHero)
          .where(and(eq(gmHero.id, cmd.heroId), eq(gmHero.campaignId, campaignId)));
        if (!heroRow) throw new GmCampaignError("Herói não encontrado nesta campanha.", 404);

        const identified = applyGmIdentifyItemOnBuild(heroRow.build, cmd.instanceId);
        if (!identified.ok) throw new GmCampaignError(identified.error, 400);

        await tx
          .update(gmHero)
          .set({ build: identified.build, updatedAt: now })
          .where(and(eq(gmHero.id, heroRow.id), eq(gmHero.campaignId, campaignId)));

        if (heroRow.sourceCharacterId) {
          const [sourceChar] = await tx
            .select()
            .from(character)
            .where(and(eq(character.id, heroRow.sourceCharacterId), isNull(character.deletedAt)));
          if (sourceChar) {
            await writeBuildAndSnapshot(tx, {
              ...identified.build,
              id: sourceChar.id,
              ownerId: sourceChar.ownerId,
            });
          }
        }

        nextScene = {
          ...nextScene,
          sceneState: {
            ...nextScene.sceneState,
            party: nextScene.sceneState.party.map((p) =>
              p.id === heroRow.id ? identified.build : p,
            ),
          },
        };

        await appendEvent(tx, {
          campaignId,
          sessionId,
          visibility: "public",
          kind: "gm-intervention",
          actorUserId: userId,
          summary: `Item identificado em ${heroRow.name}: ${identified.itemNamePt}${cmd.note ? ` (${cmd.note})` : ""}.`,
          payload: {
            heroId: heroRow.id,
            instanceId: cmd.instanceId,
            itemNamePt: identified.itemNamePt,
          },
        });
        extraReceipt.itemNamePt = identified.itemNamePt;
        break;
      }

      case "gm_log_manual_effect": {
        if (!isGm) throw new GmCampaignError("Apenas o mestre pode registrar arbitragem manual.", 403);
        let rollSummary = "";
        let rollPayload: Record<string, unknown> | undefined;
        if (cmd.rollExpr) {
          const rng = createRng(randomInt(1, 2_147_483_647));
          const rolled = rollDice(rng, cmd.rollExpr);
          rollSummary = ` · Rolagem ${cmd.rollExpr} = ${rolled.total} [${rolled.rolls.join(", ")}]`;
          rollPayload = { expr: cmd.rollExpr, total: rolled.total, rolls: rolled.rolls };
        }
        await appendEvent(tx, {
          campaignId,
          sessionId,
          visibility: cmd.visibility,
          kind: "gm-intervention",
          actorUserId: userId,
          summary: `[Arbitragem] ${cmd.title}: ${cmd.summary}${rollSummary}`,
          payload: {
            ...(cmd.compendiumId ? { compendiumId: cmd.compendiumId } : {}),
            ...(rollPayload ? { roll: rollPayload } : {}),
          },
        });
        if (rollPayload) extraReceipt.roll = rollPayload;
        break;
      }

      case "close_session": {
        if (!isGm) throw new GmCampaignError("Apenas o mestre pode encerrar a sessão.", 403);
        nextPhase = "closed";
        await appendEvent(tx, {
          campaignId,
          sessionId,
          visibility: "public",
          kind: "system",
          actorUserId: userId,
          summary: "Sessão encerrada pelo mestre. Progresso preservado.",
        });
        break;
      }
    }

    const nextRevision = sess.revision + 1;
    await tx
      .update(gmSession)
      .set({
        phase: nextPhase,
        revision: nextRevision,
        scene: nextScene,
        activeRunId: nextActiveRunId,
        pausedReason: nextPausedReason,
        updatedAt: now,
        ...(nextPhase === "closed" ? { closedAt: now } : {}),
      })
      .where(eq(gmSession.id, sessionId));

    const receipt: Record<string, unknown> = {
      ok: true,
      revision: nextRevision,
      phase: nextPhase,
      ...extraReceipt,
    };

    await tx.insert(gmCommand).values({
      id: randomUUID(),
      campaignId,
      sessionId,
      actorId: userId,
      idempotencyKey: envelope.idempotencyKey,
      payloadHash,
      resultingRevision: nextRevision,
      receipt,
      createdAt: now,
    });

    return receipt;
  });
}
