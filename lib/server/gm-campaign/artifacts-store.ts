import {assertNoSnaMesaCampaignWritePolicyTx,assertNoSnaMesaWritePolicy} from "./sna-pilot-write-guard";
import { randomUUID } from "node:crypto";
import { and, desc, eq, inArray, isNull, ne } from "drizzle-orm";
import { findCompendiumEntry } from "@/lib/data/compendium/query";
import { db } from "@/lib/db/client";
import {
  gmArtifactCustodyLog,
  gmArtifactDefinition,
  gmArtifactInstance,
  gmArtifactRevelation,
  gmAsset,
  gmCampaign,
  gmCampaignRoster,
  gmEncounterRun,
  gmEvent,
  gmHero,
  gmMember,
  gmNpc,
  gmSession,
} from "@/lib/db/schema";
import { alignmentRestrictionForBuild } from "@/lib/game/alignment";
import { combatantFromBuild } from "@/lib/game/build-character";
import {
  attachArtifactToBuild,
  buildArtifactInventoryInstance,
  buildCombatantArtifactPowers,
  defaultSlotForCategory,
  detachArtifactFromBuild,
  initialPowerChargesForPowers,
  isEquippableArtifactSlot,
  projectOwnedArtifactForPlayer,
  projectPublicLoreForPlayer,
  projectRevelationForPlayer,
  rechargePowerCharges,
  resolveArtifactEquipStateFromBuild,
  syncPowerChargesWithDefinition,
  type ArtifactDefinitionCreateInput,
  type ArtifactDefinitionPatchInput,
  type ArtifactInstanceCreateInput,
  type ArtifactInstancePatchInput,
  type ArtifactRevelationCommandInput,
  type ArtifactSubstitutionPreviewInput,
  type ArtifactTransferInput,
  type GmArtifactCustodyAction,
  type GmArtifactCustodyEntry,
  type GmArtifactDefinition,
  type GmArtifactEquipState,
  type GmArtifactHolderKind,
  type GmArtifactInstance,
  type GmArtifactRevelation,
  type GmArtifactsVaultPayload,
  type PlayerArtifactsPayload,
  type PlayerOwnedArtifactView,
} from "@/lib/game/gm-campaign/artifacts";
import { applyHeroVitalsToCombatant } from "@/lib/game/gm-campaign/engine";
import { applyInventoryEquipmentCommand, isInventoryClaspCommand, type InventoryEquipmentCommand } from "@/lib/game/inventory";
import { lockGmCampaignEconomyTx } from "@/lib/server/economy-locks";
import {
  validateSpellSubstitution,
  type SpellSubstitutionValidationResult,
} from "@/lib/rules/combat/artifact-substitution";
import type {
  CharacterBuild,
  CombatantArtifactPowerSnapshot,
} from "@/lib/rules/types";
import {
  listCompendiumSpellsForSubstitution,
  resolveCompendiumSubstitutionSpell,
  type EligibleSubstitutionSpellItem,
} from "./artifact-spell-resolver";
import { GmCampaignError } from "./errors";
import { isGmArtifactsEnabled } from "./flag";
import { resolveVerifiedExceptionsForCampaignHero } from "./prestige-alignment-exception";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

function requireArtifactsEnabled(): void {
  if (!isGmArtifactsEnabled()) {
    throw new GmCampaignError("Artefatos personalizados de campanha indisponíveis.", 404);
  }
}

function pgErrorCode(err: unknown): string | undefined {
  if (!err || typeof err !== "object") return undefined;
  const code =
    (err as { code?: unknown; cause?: { code?: unknown } }).code ??
    (err as { cause?: { code?: unknown } }).cause?.code;
  return typeof code === "string" ? code : undefined;
}

export async function withArtifactsTx<T>(
  fn: (tx: Tx) => Promise<T>,
  opts?: Parameters<typeof db.transaction>[1],
): Promise<T> {
  requireArtifactsEnabled();
  try {
    return await db.transaction(fn, opts);
  } catch (err) {
    const code = pgErrorCode(err);
    if (code === "42P01") {
      throw new GmCampaignError(
        "Tabelas de Artefatos da campanha pendentes de migração (execute npm run db:migrate).",
        503,
      );
    }
    if (code === "23505") {
      throw new GmCampaignError(
        "Já existe uma instância ativa deste artefato único nesta campanha.",
        409,
      );
    }
    throw err;
  }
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
  if (!member) {
    throw new GmCampaignError("Acesso negado a esta campanha.", 403);
  }
  return member;
}

async function requireGm(tx: Tx, campaignId: string, userId: string) {
  const member = await requireActiveMember(tx, campaignId, userId);
  if (member.role !== "gm") {
    throw new GmCampaignError("Apenas o mestre pode gerenciar artefatos da campanha.", 403);
  }
  return member;
}

export function rowToArtifactDefinition(
  row: typeof gmArtifactDefinition.$inferSelect,
): GmArtifactDefinition {
  return {
    id: row.id,
    campaignId: row.campaignId,
    createdBy: row.createdBy,
    name: row.name,
    category: row.category,
    equipmentBase: row.equipmentBase ?? null,
    descriptionPublic: row.descriptionPublic,
    ...(row.notesGm !== null ? { notesGm: row.notesGm } : {}),
    artAssetId: row.artAssetId,
    uniqueInCampaign: row.uniqueInCampaign,
    visibility: row.visibility,
    state: row.state,
    powers: row.powers ?? [],
    homebrew: row.homebrew,
    revision: row.revision,
    publishedAt: row.publishedAt ? row.publishedAt.toISOString() : null,
    archivedAt: row.archivedAt ? row.archivedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function rowToArtifactInstance(
  row: typeof gmArtifactInstance.$inferSelect,
  holderLabel?: string,
): GmArtifactInstance {
  return {
    id: row.id,
    campaignId: row.campaignId,
    definitionId: row.definitionId,
    definitionRevision: row.definitionRevision,
    uniqueEnforced: row.uniqueEnforced,
    holderKind: row.holderKind,
    holderId: row.holderId,
    ...(holderLabel ? { holderLabel } : {}),
    equipState: row.equipState,
    identified: row.identified,
    powerCharges: row.powerCharges ?? {},
    restEpoch: row.restEpoch,
    provenance: row.provenance,
    ...(row.notesGm !== null ? { notesGm: row.notesGm } : {}),
    revision: row.revision,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function rowToCustodyEntry(
  row: typeof gmArtifactCustodyLog.$inferSelect,
): GmArtifactCustodyEntry {
  return {
    id: row.id,
    campaignId: row.campaignId,
    definitionId: row.definitionId,
    instanceId: row.instanceId,
    sessionId: row.sessionId,
    actorUserId: row.actorUserId,
    action: row.action,
    fromHolderKind: row.fromHolderKind,
    fromHolderId: row.fromHolderId,
    toHolderKind: row.toHolderKind,
    toHolderId: row.toHolderId,
    summary: row.summary,
    payload: row.payload ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

function rowToRevelation(
  row: typeof gmArtifactRevelation.$inferSelect,
): GmArtifactRevelation {
  return {
    id: row.id,
    campaignId: row.campaignId,
    instanceId: row.instanceId,
    powerId: row.powerId,
    createdBy: row.createdBy,
    title: row.title,
    draftText: row.draftText,
    draftAssetId: row.draftAssetId,
    status: row.status,
    publishedTitle: row.publishedTitle,
    publishedText: row.publishedText,
    publishedAssetId: row.publishedAssetId,
    audienceUserIds: row.audienceUserIds ?? [],
    revokedUserIds: row.revokedUserIds ?? [],
    revealedAt: row.revealedAt ? row.revealedAt.toISOString() : null,
    revealedSessionId: row.revealedSessionId,
    revokedAt: row.revokedAt ? row.revokedAt.toISOString() : null,
    revision: row.revision,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function appendCustodyLog(
  tx: Tx,
  entry: {
    campaignId: string;
    definitionId: string;
    instanceId?: string | null;
    sessionId?: string | null;
    actorUserId: string;
    action: GmArtifactCustodyAction;
    fromHolderKind?: GmArtifactHolderKind | null;
    fromHolderId?: string | null;
    toHolderKind?: GmArtifactHolderKind | null;
    toHolderId?: string | null;
    summary: string;
    payload?: Record<string, unknown> | null;
  },
): Promise<GmArtifactCustodyEntry> {
  const [inserted] = await tx
    .insert(gmArtifactCustodyLog)
    .values({
      id: randomUUID(),
      campaignId: entry.campaignId,
      definitionId: entry.definitionId,
      instanceId: entry.instanceId ?? null,
      sessionId: entry.sessionId ?? null,
      actorUserId: entry.actorUserId,
      action: entry.action,
      fromHolderKind: entry.fromHolderKind ?? null,
      fromHolderId: entry.fromHolderId ?? null,
      toHolderKind: entry.toHolderKind ?? null,
      toHolderId: entry.toHolderId ?? null,
      summary: entry.summary,
      payload: entry.payload ?? null,
      createdAt: new Date(),
    })
    .returning();
  return rowToCustodyEntry(inserted!);
}

async function validateCampaignAssetId(
  tx: Tx,
  campaignId: string,
  assetId: string | null | undefined,
): Promise<void> {
  if (!assetId) return;
  const [asset] = await tx
    .select({ id: gmAsset.id })
    .from(gmAsset)
    .where(
      and(
        eq(gmAsset.id, assetId),
        eq(gmAsset.campaignId, campaignId),
        isNull(gmAsset.archivedAt),
      ),
    );
  if (!asset) {
    throw new GmCampaignError("Imagem/asset informado não pertence a esta campanha.", 400);
  }
}

async function validateHolder(
  tx: Tx,
  campaignId: string,
  holderKind: GmArtifactHolderKind,
  holderId: string | null | undefined,
): Promise<{ holderId: string | null; holderLabel: string }> {
  if (holderKind === "vault") return { holderId: null, holderLabel: "Cofre da campanha (Mestre)" };
  if (holderKind === "lost") return { holderId: null, holderLabel: "Perdido no mundo" };
  if (holderKind === "destroyed") return { holderId: null, holderLabel: "Destruído" };

  if (!holderId) {
    throw new GmCampaignError("Informe o portador de destino (herói, elenco ou NPC).", 400);
  }

  if (holderKind === "hero") {
    const [hero] = await tx
      .select({ id: gmHero.id, name: gmHero.name })
      .from(gmHero)
      .where(
        and(
          eq(gmHero.id, holderId),
          eq(gmHero.campaignId, campaignId),
          eq(gmHero.status, "active"),
          isNull(gmHero.archivedAt),
        ),
      );
    if (!hero) throw new GmCampaignError("Herói de destino não pertence a esta campanha.", 404);
    return { holderId: hero.id, holderLabel: hero.name };
  }
  if (holderKind === "roster") {
    const [roster] = await tx
      .select({ id: gmCampaignRoster.id, name: gmCampaignRoster.name })
      .from(gmCampaignRoster)
      .where(
        and(
          eq(gmCampaignRoster.id, holderId),
          eq(gmCampaignRoster.campaignId, campaignId),
          isNull(gmCampaignRoster.archivedAt),
        ),
      );
    if (!roster) throw new GmCampaignError("Ficha do elenco não encontrada nesta campanha.", 404);
    return { holderId: roster.id, holderLabel: `${roster.name} (Elenco)` };
  }
  const [npc] = await tx
    .select({ id: gmNpc.id, name: gmNpc.name })
    .from(gmNpc)
    .where(
      and(
        eq(gmNpc.id, holderId),
        eq(gmNpc.campaignId, campaignId),
        isNull(gmNpc.archivedAt),
      ),
    );
  if (!npc) throw new GmCampaignError("NPC de destino não encontrado nesta campanha.", 404);
  return { holderId: npc.id, holderLabel: `${npc.name} (NPC)` };
}

function validateDistinctPowerIds(powers: readonly { id: string }[]): void {
  const seen = new Set<string>();
  for (const p of powers) {
    if (seen.has(p.id)) {
      throw new GmCampaignError(`ID de poder duplicado na definição do artefato: ${p.id}`, 400);
    }
    seen.add(p.id);
  }
}

async function syncHeroBuildToOpenSessions(
  tx: Tx,
  campaignId: string,
  heroId: string,
  nextBuild: CharacterBuild,
  now: Date,
): Promise<void> {
  const openSessions = await tx
    .select()
    .from(gmSession)
    .where(and(eq(gmSession.campaignId, campaignId), isNull(gmSession.closedAt)));

  for (const sess of openSessions) {
    const hasHero = sess.scene.sceneState.party.some((p) => p.id === heroId);
    if (!hasHero) continue;
    const nextScene = {
      ...sess.scene,
      sceneState: {
        ...sess.scene.sceneState,
        party: sess.scene.sceneState.party.map((p) =>
          p.id === heroId ? { ...structuredClone(nextBuild), id: heroId, ownerId: p.ownerId } : p,
        ),
      },
    };
    await tx
      .update(gmSession)
      .set({ scene: nextScene, revision: sess.revision + 1, updatedAt: now })
      .where(eq(gmSession.id, sess.id));
  }
}

async function syncActiveRunsArtifactPowersForHero(
  tx: Tx,
  campaignId: string,
  heroId: string,
  now: Date,
): Promise<void> {
  const activeRuns = await tx
    .select()
    .from(gmEncounterRun)
    .where(and(eq(gmEncounterRun.campaignId, campaignId), ne(gmEncounterRun.status, "finished")));
  if (activeRuns.length === 0) return;

  const powersByHero = await loadCampaignHeroArtifactPowersInTx(tx, campaignId, [heroId]);
  const updatedPowers = powersByHero.get(heroId) ?? [];

  for (const runRow of activeRuns) {
    assertNoSnaMesaWritePolicy(runRow.data);
    const idx = runRow.data.combat.combatants.findIndex((c) => c.id === heroId);
    if (idx < 0) continue;
    const nextData = structuredClone(runRow.data);
    nextData.combat.combatants[idx]!.artifactPowers = updatedPowers;
    await tx
      .update(gmEncounterRun)
      .set({ data: nextData, updatedAt: now })
      .where(eq(gmEncounterRun.id, runRow.id));
  }
}

async function detachInstanceFromHolderBuild(
  tx: Tx,
  campaignId: string,
  holderKind: GmArtifactHolderKind,
  holderId: string | null,
  instanceId: string,
  now: Date,
): Promise<void> {
  if (!holderId) return;
  if (holderKind === "hero") {
    const [hero] = await tx
      .select()
      .from(gmHero)
      .where(and(eq(gmHero.id, holderId), eq(gmHero.campaignId, campaignId)))
      .for("update");
    // Preserva imutabilidade histórica de `gm_hero` arquivado ao retirar custódia de artefato
    if (!hero || hero.status !== "active" || hero.archivedAt !== null) return;
    const nextBuild = detachArtifactFromBuild(hero.build, instanceId);
    await tx
      .update(gmHero)
      .set({ build: nextBuild, updatedAt: now })
      .where(eq(gmHero.id, hero.id));
    await syncHeroBuildToOpenSessions(tx, campaignId, hero.id, nextBuild, now);
    await syncActiveRunsArtifactPowersForHero(tx, campaignId, hero.id, now);
    return;
  }
  if (holderKind === "roster") {
    const [roster] = await tx
      .select()
      .from(gmCampaignRoster)
      .where(and(eq(gmCampaignRoster.id, holderId), eq(gmCampaignRoster.campaignId, campaignId)))
      .for("update");
    if (!roster) return;
    const nextBuild = detachArtifactFromBuild(roster.build, instanceId);
    await tx
      .update(gmCampaignRoster)
      .set({ build: nextBuild, updatedAt: now })
      .where(eq(gmCampaignRoster.id, roster.id));
  }
}

async function attachInstanceToHolderBuild(
  tx: Tx,
  campaignId: string,
  definition: GmArtifactDefinition,
  instance: Pick<GmArtifactInstance, "id" | "identified" | "equipState" | "powerCharges">,
  holderKind: GmArtifactHolderKind,
  holderId: string | null,
  desiredEquipState: GmArtifactEquipState,
  now: Date,
): Promise<{ actualEquipState: GmArtifactEquipState; equipWarning?: string }> {
  if (!holderId || (holderKind !== "hero" && holderKind !== "roster")) {
    return {
      actualEquipState:
        holderKind === "npc" ? desiredEquipState : "stored",
    };
  }

  const baseCompendiumEntry = definition.equipmentBase?.baseItemId
    ? findCompendiumEntry(definition.equipmentBase.baseItemId)
    : null;
  const invInstance = buildArtifactInventoryInstance({
    definition,
    instance,
    baseCompendiumEntry,
  });

  if (holderKind === "hero") {
    const [hero] = await tx
      .select()
      .from(gmHero)
      .where(and(eq(gmHero.id, holderId), eq(gmHero.campaignId, campaignId)))
      .for("update");
    if (!hero) throw new GmCampaignError("Herói não encontrado nesta campanha.", 404);
    const attached = attachArtifactToBuild({
      build: hero.build,
      inventoryInstance: invInstance,
      desiredEquipState,
    });
    // Nunca sincroniza artefatos de campanha para `character` global!
    await tx
      .update(gmHero)
      .set({ build: attached.build, updatedAt: now })
      .where(eq(gmHero.id, hero.id));
    await syncHeroBuildToOpenSessions(tx, campaignId, hero.id, attached.build, now);
    return {
      actualEquipState: attached.actualEquipState,
      ...(attached.equipWarning ? { equipWarning: attached.equipWarning } : {}),
    };
  }

  const [roster] = await tx
    .select()
    .from(gmCampaignRoster)
    .where(and(eq(gmCampaignRoster.id, holderId), eq(gmCampaignRoster.campaignId, campaignId)))
    .for("update");
  if (!roster) throw new GmCampaignError("Ficha do elenco não encontrada nesta campanha.", 404);
  const attached = attachArtifactToBuild({
    build: roster.build,
    inventoryInstance: invInstance,
    desiredEquipState,
  });
  await tx
    .update(gmCampaignRoster)
    .set({ build: attached.build, updatedAt: now })
    .where(eq(gmCampaignRoster.id, roster.id));
  return {
    actualEquipState: attached.actualEquipState,
    ...(attached.equipWarning ? { equipWarning: attached.equipWarning } : {}),
  };
}

// =========================================================================
// Query Payload (GM Vault vs Strict Player Allowlist)
// =========================================================================

export async function getCampaignArtifactsPayload(
  userId: string,
  campaignId: string,
): Promise<GmArtifactsVaultPayload | PlayerArtifactsPayload> {
  return withArtifactsTx(async (tx) => {
    const member = await requireActiveMember(tx, campaignId, userId);

    const defRows = await tx
      .select()
      .from(gmArtifactDefinition)
      .where(
        and(
          eq(gmArtifactDefinition.campaignId, campaignId),
          isNull(gmArtifactDefinition.archivedAt),
        ),
      )
      .orderBy(desc(gmArtifactDefinition.updatedAt));

    const definitions = defRows.map(rowToArtifactDefinition);
    const defById = new Map(definitions.map((d) => [d.id, d]));

    const instRows = await tx
      .select()
      .from(gmArtifactInstance)
      .where(eq(gmArtifactInstance.campaignId, campaignId))
      .orderBy(desc(gmArtifactInstance.updatedAt));

    const revRows = await tx
      .select()
      .from(gmArtifactRevelation)
      .where(eq(gmArtifactRevelation.campaignId, campaignId))
      .orderBy(desc(gmArtifactRevelation.updatedAt));

    if (member.role !== "gm") {
      const [ownHero] = await tx
        .select({ id: gmHero.id })
        .from(gmHero)
        .where(
          and(
            eq(gmHero.campaignId, campaignId),
            eq(gmHero.ownerId, userId),
            eq(gmHero.status, "active"),
            isNull(gmHero.archivedAt),
          ),
        );

      const ownedArtifacts: PlayerOwnedArtifactView[] = [];
      const ownedDefIds = new Set<string>();
      const instById = new Map(instRows.map((r) => [r.id, r]));

      if (ownHero) {
        for (const instRow of instRows) {
          if (instRow.holderKind !== "hero" || instRow.holderId !== ownHero.id) continue;
          const def = defById.get(instRow.definitionId);
          if (!def) continue;
          const projected = projectOwnedArtifactForPlayer(def, rowToArtifactInstance(instRow));
          if (projected) {
            ownedArtifacts.push(projected);
            ownedDefIds.add(def.id);
          }
        }
      }

      const revealedLore = definitions
        .filter((d) => !ownedDefIds.has(d.id))
        .map((d) => projectPublicLoreForPlayer(d))
        .filter((item): item is NonNullable<typeof item> => item !== null);

      const revelations = revRows
        .map((r) => {
          const inst = instById.get(r.instanceId);
          const def = inst ? defById.get(inst.definitionId) : undefined;
          const isOwned = Boolean(
            ownHero && inst && inst.holderKind === "hero" && inst.holderId === ownHero.id,
          );
          const safeName =
            def && (def.visibility === "public" || (isOwned && inst?.identified))
              ? def.name
              : "Relíquia revelada";
          return projectRevelationForPlayer(rowToRevelation(r), userId, safeName);
        })
        .filter((item): item is NonNullable<typeof item> => item !== null);

      return {
        viewerRole: "player",
        artifactsEnabled: true,
        ownedArtifacts,
        revealedLore,
        revelations,
      };
    }

    // --- Visão completa do Mestre (Cofre da Campanha) ---
    const members = await tx
      .select({ userId: gmMember.userId, alias: gmMember.alias, role: gmMember.role })
      .from(gmMember)
      .where(and(eq(gmMember.campaignId, campaignId), eq(gmMember.status, "active")));
    const heroes = await tx
      .select({
        id: gmHero.id,
        ownerId: gmHero.ownerId,
        name: gmHero.name,
        classId: gmHero.classId,
        level: gmHero.level,
        status: gmHero.status,
        archivedAt: gmHero.archivedAt,
      })
      .from(gmHero)
      .where(eq(gmHero.campaignId, campaignId));
    const activeHeroes = heroes.filter((h) => h.status === "active" && h.archivedAt === null);
    const roster = await tx
      .select({
        id: gmCampaignRoster.id,
        name: gmCampaignRoster.name,
        playerLabel: gmCampaignRoster.playerLabel,
        classId: gmCampaignRoster.classId,
        level: gmCampaignRoster.level,
        linkedHeroId: gmCampaignRoster.linkedHeroId,
      })
      .from(gmCampaignRoster)
      .where(
        and(
          eq(gmCampaignRoster.campaignId, campaignId),
          isNull(gmCampaignRoster.archivedAt),
          isNull(gmCampaignRoster.linkedHeroId),
        ),
      );
    const npcs = await tx
      .select({
        id: gmNpc.id,
        name: gmNpc.name,
        titleRole: gmNpc.titleRole,
        creatureId: gmNpc.creatureId,
      })
      .from(gmNpc)
      .where(and(eq(gmNpc.campaignId, campaignId), isNull(gmNpc.archivedAt)));
    const assets = await tx
      .select({ id: gmAsset.id, filename: gmAsset.filename, kind: gmAsset.kind })
      .from(gmAsset)
      .where(and(eq(gmAsset.campaignId, campaignId), isNull(gmAsset.archivedAt)));
    const logRows = await tx
      .select()
      .from(gmArtifactCustodyLog)
      .where(eq(gmArtifactCustodyLog.campaignId, campaignId))
      .orderBy(desc(gmArtifactCustodyLog.createdAt))
      .limit(120);

    const aliasByUser = new Map(members.map((m) => [m.userId, m.alias]));
    const heroNameById = new Map(
      heroes.map((h) => [
        h.id,
        h.status === "active" && h.archivedAt === null ? h.name : `${h.name} (Arquivado)`,
      ]),
    );
    const rosterNameById = new Map(roster.map((r) => [r.id, `${r.name} (Elenco)`]));
    const npcNameById = new Map(npcs.map((n) => [n.id, `${n.name} (NPC)`]));

    const resolveHolderLabel = (kind: GmArtifactHolderKind, id: string | null): string => {
      if (kind === "vault") return "Cofre da campanha";
      if (kind === "lost") return "Perdido";
      if (kind === "destroyed") return "Destruído";
      if (kind === "hero" && id) return heroNameById.get(id) ?? "Herói";
      if (kind === "roster" && id) return rosterNameById.get(id) ?? "Elenco";
      if (kind === "npc" && id) return npcNameById.get(id) ?? "NPC";
      return kind;
    };

    const instances = instRows.map((row) =>
      rowToArtifactInstance(row, resolveHolderLabel(row.holderKind, row.holderId)),
    );

    const imageAssets = assets.filter((a) =>
      ["handout-image", "portrait-image", "map-background", "world-map"].includes(a.kind),
    );

    return {
      viewerRole: "gm",
      artifactsEnabled: true,
      definitions,
      instances,
      custodyLog: logRows.map(rowToCustodyEntry),
      revelations: revRows.map(rowToRevelation),
      holders: {
        heroes: activeHeroes.map((h) => ({
          id: h.id,
          userId: h.ownerId,
          name: h.name,
          alias: aliasByUser.get(h.ownerId) ?? "Jogador",
          classId: h.classId,
          level: h.level,
        })),
        roster: roster.map((r) => ({
          id: r.id,
          name: r.name,
          playerLabel: r.playerLabel,
          classId: r.classId,
          level: r.level,
        })),
        npcs,
      },
      members,
      imageAssets,
    };
  });
}

// =========================================================================
// Definition Create & Update (GM Only)
// =========================================================================

export async function createCampaignArtifactDefinition(
  userId: string,
  campaignId: string,
  input: ArtifactDefinitionCreateInput,
): Promise<{ definition: GmArtifactDefinition; instance?: GmArtifactInstance; warning?: string }> {
  return withArtifactsTx(async (tx) => {
    await lockGmCampaignEconomyTx(tx,campaignId);
    await requireGm(tx, campaignId, userId);
    await assertNoSnaMesaCampaignWritePolicyTx(tx,campaignId);
    validateDistinctPowerIds(input.powers);
    await validateCampaignAssetId(tx, campaignId, input.artAssetId);

    if (input.equipmentBase?.baseItemId) {
      const base = findCompendiumEntry(input.equipmentBase.baseItemId);
      if (!base) {
        throw new GmCampaignError(
          `Equipamento base desconhecido no compêndio: ${input.equipmentBase.baseItemId}`,
          400,
        );
      }
    }

    const now = new Date();
    const defId = randomUUID();
    const [inserted] = await tx
      .insert(gmArtifactDefinition)
      .values({
        id: defId,
        campaignId,
        createdBy: userId,
        name: input.name,
        category: input.category,
        equipmentBase: input.equipmentBase ?? null,
        descriptionPublic: input.descriptionPublic,
        notesGm: input.notesGm ?? null,
        artAssetId: input.artAssetId ?? null,
        uniqueInCampaign: input.uniqueInCampaign,
        visibility: input.visibility,
        state: input.state,
        powers: input.powers,
        homebrew: input.homebrew,
        revision: 1,
        publishedAt: input.state === "active" ? now : null,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    const definition = rowToArtifactDefinition(inserted!);
    await appendCustodyLog(tx, {
      campaignId,
      definitionId: defId,
      actorUserId: userId,
      action: input.state === "active" ? "published" : "created",
      summary: `Artefato "${definition.name}" criado (${definition.state === "active" ? "ativo" : "rascunho"}).`,
      payload: { revision: 1, uniqueInCampaign: definition.uniqueInCampaign },
    });

    if (!input.initialInstance) {
      return { definition };
    }

    const created = await instantiateArtifactInTx(tx, {
      userId,
      campaignId,
      definition,
      input: {
        holderKind: input.initialInstance.holderKind,
        holderId: input.initialInstance.holderId ?? null,
        equipState: input.initialInstance.equipState,
        identified: input.initialInstance.identified,
        provenance: input.initialInstance.provenance,
      },
      now,
    });
    return {
      definition,
      instance: created.instance,
      ...(created.warning ? { warning: created.warning } : {}),
    };
  });
}

export async function updateCampaignArtifactDefinition(
  userId: string,
  campaignId: string,
  definitionId: string,
  input: ArtifactDefinitionPatchInput,
): Promise<{ definition: GmArtifactDefinition }> {
  return withArtifactsTx(async (tx) => {
    await lockGmCampaignEconomyTx(tx,campaignId);
    await requireGm(tx, campaignId, userId);
    await assertNoSnaMesaCampaignWritePolicyTx(tx,campaignId);

    const [row] = await tx
      .select()
      .from(gmArtifactDefinition)
      .where(
        and(
          eq(gmArtifactDefinition.id, definitionId),
          eq(gmArtifactDefinition.campaignId, campaignId),
        ),
      )
      .for("update");
    if (!row) throw new GmCampaignError("Artefato não encontrado nesta campanha.", 404);
    if (input.expectedRevision !== undefined && row.revision !== input.expectedRevision) {
      throw new GmCampaignError(
        "Este artefato foi alterado em outra aba. Recarregue antes de salvar.",
        409,
        row.revision,
      );
    }

    if (input.powers) validateDistinctPowerIds(input.powers);
    if (input.artAssetId !== undefined) {
      await validateCampaignAssetId(tx, campaignId, input.artAssetId);
    }
    if (input.equipmentBase?.baseItemId) {
      const base = findCompendiumEntry(input.equipmentBase.baseItemId);
      if (!base) {
        throw new GmCampaignError(
          `Equipamento base desconhecido no compêndio: ${input.equipmentBase.baseItemId}`,
          400,
        );
      }
    }

    const now = new Date();
    const nextState = input.state ?? row.state;
    const nextPowers = input.powers ?? row.powers;
    const nextRevision = row.revision + 1;

    const [updated] = await tx
      .update(gmArtifactDefinition)
      .set({
        name: input.name ?? row.name,
        category: input.category ?? row.category,
        equipmentBase:
          input.equipmentBase !== undefined ? input.equipmentBase : row.equipmentBase,
        descriptionPublic: input.descriptionPublic ?? row.descriptionPublic,
        notesGm: input.notesGm !== undefined ? input.notesGm : row.notesGm,
        artAssetId: input.artAssetId !== undefined ? input.artAssetId : row.artAssetId,
        uniqueInCampaign: input.uniqueInCampaign ?? row.uniqueInCampaign,
        visibility: input.visibility ?? row.visibility,
        state: nextState,
        powers: nextPowers,
        homebrew: input.homebrew ?? row.homebrew,
        revision: nextRevision,
        publishedAt:
          nextState === "active" && !row.publishedAt ? now : row.publishedAt,
        archivedAt:
          input.archive === true ? now : input.archive === false ? null : row.archivedAt,
        updatedAt: now,
      })
      .where(eq(gmArtifactDefinition.id, definitionId))
      .returning();

    const definition = rowToArtifactDefinition(updated!);

    // Sincroniza instâncias ativas preservando cargas já gastas (jamais recarrega ao editar)
    const activeInstances = await tx
      .select()
      .from(gmArtifactInstance)
      .where(
        and(
          eq(gmArtifactInstance.campaignId, campaignId),
          eq(gmArtifactInstance.definitionId, definitionId),
          ne(gmArtifactInstance.holderKind, "destroyed"),
        ),
      )
      .for("update");

    for (const instRow of activeInstances) {
      const syncedCharges = syncPowerChargesWithDefinition(
        instRow.powerCharges ?? {},
        definition.powers,
      );
      await tx
        .update(gmArtifactInstance)
        .set({
          definitionRevision: definition.revision,
          powerCharges: syncedCharges,
          updatedAt: now,
        })
        .where(eq(gmArtifactInstance.id, instRow.id));

      if (instRow.holderKind === "hero" || instRow.holderKind === "roster") {
        await attachInstanceToHolderBuild(
          tx,
          campaignId,
          definition,
          {
            id: instRow.id,
            identified: instRow.identified,
            equipState: instRow.equipState,
            powerCharges: syncedCharges,
          },
          instRow.holderKind,
          instRow.holderId,
          instRow.equipState,
          now,
        );
        if (instRow.holderKind === "hero" && instRow.holderId) {
          await syncActiveRunsArtifactPowersForHero(tx, campaignId, instRow.holderId, now);
        }
      }
    }

    const action: GmArtifactCustodyAction =
      nextState === "active" && row.state !== "active"
        ? "published"
        : nextState === "retired" && row.state !== "retired"
          ? "retired"
          : "updated";
    await appendCustodyLog(tx, {
      campaignId,
      definitionId,
      actorUserId: userId,
      action,
      summary: `Definição "${definition.name}" atualizada (rev. ${definition.revision}, estado: ${definition.state}).`,
      payload: { revision: definition.revision, state: definition.state },
    });

    return { definition };
  });
}

// =========================================================================
// Instance Instantiation & Atomic Transfer
// =========================================================================

async function instantiateArtifactInTx(
  tx: Tx,
  params: {
    userId: string;
    campaignId: string;
    definition: GmArtifactDefinition;
    input: ArtifactInstanceCreateInput;
    now: Date;
  },
): Promise<{ instance: GmArtifactInstance; warning?: string }> {
  const { userId, campaignId, definition, input, now } = params;

  if (definition.uniqueInCampaign) {
    const existingActive = await tx
      .select({ id: gmArtifactInstance.id })
      .from(gmArtifactInstance)
      .where(
        and(
          eq(gmArtifactInstance.campaignId, campaignId),
          eq(gmArtifactInstance.definitionId, definition.id),
          ne(gmArtifactInstance.holderKind, "destroyed"),
        ),
      );
    if (existingActive.length > 0) {
      throw new GmCampaignError(
        `Artefato único "${definition.name}" já possui uma instância ativa nesta campanha. Use Transferir em vez de duplicar.`,
        409,
      );
    }
  }

  const holder = await validateHolder(tx, campaignId, input.holderKind, input.holderId);
  const slot = definition.equipmentBase?.slot ?? defaultSlotForCategory(definition.category);
  const defaultEquipState: GmArtifactEquipState =
    input.holderKind === "hero" || input.holderKind === "roster" || input.holderKind === "npc"
      ? isEquippableArtifactSlot(slot)
        ? "equipped"
        : "carried"
      : "stored";
  const desiredEquipState = input.equipState ?? defaultEquipState;
  const charges = initialPowerChargesForPowers(definition.powers);
  const instanceId = randomUUID();

  const attached = await attachInstanceToHolderBuild(
    tx,
    campaignId,
    definition,
    {
      id: instanceId,
      identified: input.identified,
      equipState: desiredEquipState,
      powerCharges: charges,
    },
    input.holderKind,
    holder.holderId,
    desiredEquipState,
    now,
  );

  const [inserted] = await tx
    .insert(gmArtifactInstance)
    .values({
      id: instanceId,
      campaignId,
      definitionId: definition.id,
      definitionRevision: definition.revision,
      uniqueEnforced: definition.uniqueInCampaign,
      holderKind: input.holderKind,
      holderId: holder.holderId,
      equipState: attached.actualEquipState,
      identified: input.identified,
      powerCharges: charges,
      restEpoch: 1,
      provenance: input.provenance,
      notesGm: input.notesGm ?? null,
      revision: 1,
      createdAt: now,
      updatedAt: now,
    })
    .returning();

  if (input.holderKind === "hero" && holder.holderId) {
    await syncActiveRunsArtifactPowersForHero(tx, campaignId, holder.holderId, now);
  }

  await appendCustodyLog(tx, {
    campaignId,
    definitionId: definition.id,
    instanceId,
    actorUserId: userId,
    action: "instantiated",
    toHolderKind: input.holderKind,
    toHolderId: holder.holderId,
    summary: `Instância de "${definition.name}" criada em ${holder.holderLabel}.`,
    payload: {
      equipState: attached.actualEquipState,
      identified: input.identified,
      provenance: input.provenance,
    },
  });

  return {
    instance: rowToArtifactInstance(inserted!, holder.holderLabel),
    ...(attached.equipWarning ? { warning: attached.equipWarning } : {}),
  };
}

export async function createCampaignArtifactInstance(
  userId: string,
  campaignId: string,
  definitionId: string,
  input: ArtifactInstanceCreateInput,
): Promise<{ instance: GmArtifactInstance; warning?: string }> {
  return withArtifactsTx(async (tx) => {
    await lockGmCampaignEconomyTx(tx,campaignId);
    await requireGm(tx, campaignId, userId);
    await assertNoSnaMesaCampaignWritePolicyTx(tx,campaignId);

    const [defRow] = await tx
      .select()
      .from(gmArtifactDefinition)
      .where(
        and(
          eq(gmArtifactDefinition.id, definitionId),
          eq(gmArtifactDefinition.campaignId, campaignId),
          isNull(gmArtifactDefinition.archivedAt),
        ),
      )
      .for("update");
    if (!defRow) throw new GmCampaignError("Definição de artefato não encontrada.", 404);
    if (defRow.state === "retired") {
      throw new GmCampaignError("Reative o artefato antes de criar uma nova instância.", 400);
    }

    return instantiateArtifactInTx(tx, {
      userId,
      campaignId,
      definition: rowToArtifactDefinition(defRow),
      input,
      now: new Date(),
    });
  });
}

export async function transferCampaignArtifactInstance(
  userId: string,
  campaignId: string,
  instanceId: string,
  input: ArtifactTransferInput,
): Promise<{ instance: GmArtifactInstance; warning?: string }> {
  return withArtifactsTx(async (tx) => {
    await lockGmCampaignEconomyTx(tx,campaignId);
    await requireGm(tx, campaignId, userId);
    await assertNoSnaMesaCampaignWritePolicyTx(tx,campaignId);

    const [instRow] = await tx
      .select()
      .from(gmArtifactInstance)
      .where(
        and(
          eq(gmArtifactInstance.id, instanceId),
          eq(gmArtifactInstance.campaignId, campaignId),
        ),
      )
      .for("update");
    if (!instRow) throw new GmCampaignError("Instância de artefato não encontrada.", 404);
    if (input.expectedRevision !== undefined && instRow.revision !== input.expectedRevision) {
      throw new GmCampaignError(
        "Esta instância foi modificada em outra operação. Atualize antes de transferir.",
        409,
        instRow.revision,
      );
    }
    if (instRow.holderKind === "destroyed") {
      throw new GmCampaignError("Instâncias destruídas não podem ser transferidas.", 409);
    }

    const [defRow] = await tx
      .select()
      .from(gmArtifactDefinition)
      .where(eq(gmArtifactDefinition.id, instRow.definitionId));
    if (!defRow) throw new GmCampaignError("Definição de artefato não encontrada.", 404);
    const definition = rowToArtifactDefinition(defRow);

    const targetHolder = await validateHolder(
      tx,
      campaignId,
      input.toHolderKind,
      input.toHolderId,
    );
    const now = new Date();

    // 1. Remove do portador anterior (nunca duplica)
    const sameHolder =
      instRow.holderKind === input.toHolderKind && instRow.holderId === targetHolder.holderId;
    if (!sameHolder) {
      await detachInstanceFromHolderBuild(
        tx,
        campaignId,
        instRow.holderKind,
        instRow.holderId,
        instRow.id,
        now,
      );
    }

    // 2. Preserva EXATAMENTE as cargas, restEpoch e revisão da definição — transferir NUNCA recarrega!
    const nextIdentified = input.identified ?? instRow.identified;
    const slot = definition.equipmentBase?.slot ?? defaultSlotForCategory(definition.category);
    const desiredEquipState: GmArtifactEquipState =
      input.toHolderKind === "vault" ||
      input.toHolderKind === "lost" ||
      input.toHolderKind === "destroyed"
        ? "stored"
        : (input.equipState ?? (isEquippableArtifactSlot(slot) ? "equipped" : "carried"));

    const attached = await attachInstanceToHolderBuild(
      tx,
      campaignId,
      definition,
      {
        id: instRow.id,
        identified: nextIdentified,
        equipState: desiredEquipState,
        powerCharges: instRow.powerCharges ?? {},
      },
      input.toHolderKind,
      targetHolder.holderId,
      desiredEquipState,
      now,
    );

    const [updated] = await tx
      .update(gmArtifactInstance)
      .set({
        holderKind: input.toHolderKind,
        holderId: targetHolder.holderId,
        equipState: attached.actualEquipState,
        identified: nextIdentified,
        revision: instRow.revision + 1,
        updatedAt: now,
      })
      .where(eq(gmArtifactInstance.id, instRow.id))
      .returning();

    if (input.toHolderKind === "hero" && targetHolder.holderId) {
      await syncActiveRunsArtifactPowersForHero(tx, campaignId, targetHolder.holderId, now);
    }

    const action: GmArtifactCustodyAction =
      input.toHolderKind === "destroyed"
        ? "destroyed"
        : input.toHolderKind === "vault" || input.toHolderKind === "lost"
          ? "revoked"
          : "transferred";

    await appendCustodyLog(tx, {
      campaignId,
      definitionId: definition.id,
      instanceId: instRow.id,
      actorUserId: userId,
      action,
      fromHolderKind: instRow.holderKind,
      fromHolderId: instRow.holderId,
      toHolderKind: input.toHolderKind,
      toHolderId: targetHolder.holderId,
      summary: `"${definition.name}" → ${targetHolder.holderLabel}${input.reason ? ` (${input.reason})` : ""}.`,
      payload: {
        preservedCharges: instRow.powerCharges,
        restEpoch: instRow.restEpoch,
        equipState: attached.actualEquipState,
      },
    });

    return {
      instance: rowToArtifactInstance(updated!, targetHolder.holderLabel),
      ...(attached.equipWarning ? { warning: attached.equipWarning } : {}),
    };
  });
}

// =========================================================================
// Instance Patch (GM full control / Owning Hero equipState toggle only)
// =========================================================================

export async function patchCampaignArtifactInstance(
  userId: string,
  campaignId: string,
  instanceId: string,
  input: ArtifactInstancePatchInput,
): Promise<{ instance: GmArtifactInstance; warning?: string }> {
  return withArtifactsTx(async (tx) => {
    await lockGmCampaignEconomyTx(tx,campaignId);
    const member = await requireActiveMember(tx, campaignId, userId);
    await assertNoSnaMesaCampaignWritePolicyTx(tx,campaignId);
    const isGm = member.role === "gm";

    const [instRow] = await tx
      .select()
      .from(gmArtifactInstance)
      .where(
        and(
          eq(gmArtifactInstance.id, instanceId),
          eq(gmArtifactInstance.campaignId, campaignId),
        ),
      )
      .for("update");
    if (!instRow) throw new GmCampaignError("Instância de artefato não encontrada.", 404);
    if (input.expectedRevision !== undefined && instRow.revision !== input.expectedRevision) {
      throw new GmCampaignError(
        "Esta instância foi atualizada por outra ação. Recarregue e tente novamente.",
        409,
        instRow.revision,
      );
    }

    if (!isGm) {
      // Jogador só pode equipar/guardar o PRÓPRIO artefato — jamais identificar, editar notas ou recarregar!
      const [ownHero] = await tx
        .select({ id: gmHero.id })
        .from(gmHero)
        .where(
          and(
            eq(gmHero.campaignId, campaignId),
            eq(gmHero.ownerId, userId),
            eq(gmHero.status, "active"),
            isNull(gmHero.archivedAt),
          ),
        );
      if (!ownHero || instRow.holderKind !== "hero" || instRow.holderId !== ownHero.id) {
        throw new GmCampaignError("Você só pode manipular artefatos sob posse do seu próprio herói.", 403);
      }
      if (
        input.identified !== undefined ||
        input.provenance !== undefined ||
        input.notesGm !== undefined ||
        input.rechargePowerId !== undefined ||
        input.rechargeAll !== undefined
      ) {
        throw new GmCampaignError(
          "Apenas o mestre pode identificar, recarregar ou alterar metadados de artefatos.",
          403,
        );
      }
      if (!input.equipState || input.equipState === "stored") {
        throw new GmCampaignError("Informe 'equipped' ou 'carried' para alterar o estado de uso.", 400);
      }
    }

    const [defRow] = await tx
      .select()
      .from(gmArtifactDefinition)
      .where(eq(gmArtifactDefinition.id, instRow.definitionId));
    if (!defRow) throw new GmCampaignError("Definição de artefato não encontrada.", 404);
    const definition = rowToArtifactDefinition(defRow);

    const now = new Date();
    let nextCharges = syncPowerChargesWithDefinition(instRow.powerCharges ?? {}, definition.powers);
    let rechargedIds: string[] = [];
    if (isGm && (input.rechargeAll || input.rechargePowerId)) {
      const recharged = rechargePowerCharges(
        nextCharges,
        definition.powers,
        "all",
        input.rechargePowerId,
      );
      nextCharges = recharged.charges;
      rechargedIds = recharged.rechargedPowerIds;
    }

    const nextIdentified = isGm && input.identified !== undefined ? input.identified : instRow.identified;
    const desiredEquipState = input.equipState ?? instRow.equipState;

    const attached = await attachInstanceToHolderBuild(
      tx,
      campaignId,
      definition,
      {
        id: instRow.id,
        identified: nextIdentified,
        equipState: desiredEquipState,
        powerCharges: nextCharges,
      },
      instRow.holderKind,
      instRow.holderId,
      desiredEquipState,
      now,
    );

    const [updated] = await tx
      .update(gmArtifactInstance)
      .set({
        equipState: attached.actualEquipState,
        identified: nextIdentified,
        powerCharges: nextCharges,
        provenance: isGm && input.provenance !== undefined ? input.provenance : instRow.provenance,
        notesGm: isGm && input.notesGm !== undefined ? input.notesGm : instRow.notesGm,
        revision: instRow.revision + 1,
        updatedAt: now,
      })
      .where(eq(gmArtifactInstance.id, instRow.id))
      .returning();

    if (instRow.holderKind === "hero" && instRow.holderId) {
      await syncActiveRunsArtifactPowersForHero(tx, campaignId, instRow.holderId, now);
    }

    if (rechargedIds.length > 0) {
      await appendCustodyLog(tx, {
        campaignId,
        definitionId: definition.id,
        instanceId: instRow.id,
        actorUserId: userId,
        action: "recharged",
        toHolderKind: instRow.holderKind,
        toHolderId: instRow.holderId,
        summary: `Cargas de "${definition.name}" recarregadas pelo Mestre (${rechargedIds.join(", ")}).`,
        payload: { powerIds: rechargedIds },
      });
    } else if (nextIdentified !== instRow.identified) {
      await appendCustodyLog(tx, {
        campaignId,
        definitionId: definition.id,
        instanceId: instRow.id,
        actorUserId: userId,
        action: "identified",
        toHolderKind: instRow.holderKind,
        toHolderId: instRow.holderId,
        summary: `"${definition.name}" marcado como ${nextIdentified ? "identificado" : "não identificado"}.`,
      });
    } else if (attached.actualEquipState !== instRow.equipState) {
      await appendCustodyLog(tx, {
        campaignId,
        definitionId: definition.id,
        instanceId: instRow.id,
        actorUserId: userId,
        action: "equip_changed",
        toHolderKind: instRow.holderKind,
        toHolderId: instRow.holderId,
        summary: `"${definition.name}" agora está ${attached.actualEquipState === "equipped" ? "equipado" : "na mochila"}.`,
      });
    }

    return {
      instance: rowToArtifactInstance(updated!),
      ...(attached.equipWarning ? { warning: attached.equipWarning } : {}),
    };
  });
}

// =========================================================================
// Campaign Hero Equipment Command (Player Sheet Integration without Global Leakage)
// =========================================================================

export async function changeCampaignHeroEquipment(
  userId: string,
  campaignId: string,
  command: InventoryEquipmentCommand & { heroId?: string },
): Promise<{ build: CharacterBuild; heroId: string }> {
  return db.transaction(async (tx) => {
    await lockGmCampaignEconomyTx(tx, campaignId);
    const member = await requireActiveMember(tx, campaignId, userId);
    const isGm = member.role === "gm";

    const [combatSession] = await tx
      .select({ id: gmSession.id })
      .from(gmSession)
      .where(and(eq(gmSession.campaignId, campaignId), eq(gmSession.phase, "combat")));
    if (combatSession) {
      throw new GmCampaignError(
        "Não é possível trocar equipamento pela ficha durante combate ativo. Use Trocar arma no tabuleiro.",
        409,
      );
    }

    const [hero] =
      isGm && command.heroId
        ? await tx
            .select()
            .from(gmHero)
            .where(
              and(
                eq(gmHero.id, command.heroId),
                eq(gmHero.campaignId, campaignId),
                eq(gmHero.status, "active"),
                isNull(gmHero.archivedAt),
              ),
            )
            .for("update")
        : await tx
            .select()
            .from(gmHero)
            .where(
              and(
                eq(gmHero.campaignId, campaignId),
                eq(gmHero.ownerId, userId),
                eq(gmHero.status, "active"),
                isNull(gmHero.archivedAt),
              ),
            )
            .for("update");

    if (!hero) {
      throw new GmCampaignError("Herói não encontrado nesta campanha.", 404);
    }

    const [camp] = await tx
      .select({ settings: gmCampaign.settings })
      .from(gmCampaign)
      .where(eq(gmCampaign.id, campaignId));
    const verifiedExceptions = resolveVerifiedExceptionsForCampaignHero({
      settings: camp?.settings,
      campaignId,
      ownerUserId: hero.ownerId,
      heroId: hero.id,
      build: hero.build,
    });
    const alignErr = alignmentRestrictionForBuild(hero.build, hero.build.alignment, {
      approvedPrestigeAlignmentExceptions: verifiedExceptions.verified,
    });
    if (alignErr) {
      throw new GmCampaignError(
        `${alignErr} (exige exceção individual ativa do Mestre para esta ficha na campanha).`,
        422,
        hero.revision,
        "PRESTIGE_ALIGNMENT_EXCEPTION_REQUIRED",
      );
    }

    if (isInventoryClaspCommand(command) && command.heroId && command.heroId !== hero.id) {
      throw new GmCampaignError("Herói não encontrado nesta campanha.", 404);
    }
    const result = applyInventoryEquipmentCommand(hero.build, command, { isTransformed: Boolean(hero.vitals?.activeTransformation) });
    if (!result.ok) {
      throw new GmCampaignError(result.error, 400);
    }

    const nextBuild: CharacterBuild = {
      ...result.build,
      shopRevision: (hero.build.shopRevision ?? 0) + 1,
    };

    const now = new Date();
    await tx
      .update(gmHero)
      .set({ build: nextBuild, revision: hero.revision + 1, updatedAt: now })
      .where(eq(gmHero.id, hero.id));

    // Sincroniza automaticamente `equipState` de todos os artefatos portados por este herói!
    if (isGmArtifactsEnabled()) {
      try {
        const heldInstances = await tx
          .select()
          .from(gmArtifactInstance)
          .where(
            and(
              eq(gmArtifactInstance.campaignId, campaignId),
              eq(gmArtifactInstance.holderKind, "hero"),
              eq(gmArtifactInstance.holderId, hero.id),
            ),
          )
          .for("update");

        let changedAnyArtifact = false;
        for (const inst of heldInstances) {
          const nextEquipState = resolveArtifactEquipStateFromBuild(
            result.build,
            inst.id,
            inst.equipState,
          );
          if (nextEquipState !== inst.equipState) {
            changedAnyArtifact = true;
            await tx
              .update(gmArtifactInstance)
              .set({
                equipState: nextEquipState,
                revision: inst.revision + 1,
                updatedAt: now,
              })
              .where(eq(gmArtifactInstance.id, inst.id));
            await appendCustodyLog(tx, {
              campaignId,
              definitionId: inst.definitionId,
              instanceId: inst.id,
              actorUserId: userId,
              action: "equip_changed",
              toHolderKind: "hero",
              toHolderId: hero.id,
              summary: `Estado do artefato atualizado pela ficha: ${nextEquipState === "equipped" ? "equipado" : "na mochila"}.`,
            });
          }
        }
        if (changedAnyArtifact) {
          await syncActiveRunsArtifactPowersForHero(tx, campaignId, hero.id, now);
        }
      } catch (err) {
        if (pgErrorCode(err) !== "42P01") throw err;
      }
    }

    await syncHeroBuildToOpenSessions(tx, campaignId, hero.id, nextBuild, now);
    return { build: nextBuild, heroId: hero.id };
  });
}

// =========================================================================
// Narrative Revelations (Draft -> Confirm Publish -> Revoke Future Access)
// =========================================================================

export async function manageArtifactRevelation(
  userId: string,
  campaignId: string,
  instanceId: string,
  input: ArtifactRevelationCommandInput,
): Promise<{ revelation: GmArtifactRevelation }> {
  return withArtifactsTx(async (tx) => {
    await requireGm(tx, campaignId, userId);

    const [instRow] = await tx
      .select()
      .from(gmArtifactInstance)
      .where(
        and(
          eq(gmArtifactInstance.id, instanceId),
          eq(gmArtifactInstance.campaignId, campaignId),
        ),
      )
      .for("update");
    if (!instRow) throw new GmCampaignError("Instância de artefato não encontrada.", 404);

    const [defRow] = await tx
      .select()
      .from(gmArtifactDefinition)
      .where(eq(gmArtifactDefinition.id, instRow.definitionId));
    if (!defRow) throw new GmCampaignError("Definição de artefato não encontrada.", 404);

    const now = new Date();

    if (input.action === "upsert_draft") {
      await validateCampaignAssetId(tx, campaignId, input.draftAssetId);
      const power = (defRow.powers ?? []).find((p) => p.id === input.powerId);
      if (!power) {
        throw new GmCampaignError("Poder não encontrado nesta definição de artefato.", 400);
      }

      if (input.revelationId) {
        const [existing] = await tx
          .select()
          .from(gmArtifactRevelation)
          .where(
            and(
              eq(gmArtifactRevelation.id, input.revelationId),
              eq(gmArtifactRevelation.campaignId, campaignId),
              eq(gmArtifactRevelation.instanceId, instanceId),
            ),
          )
          .for("update");
        if (!existing) throw new GmCampaignError("Revelação não encontrada.", 404);
        if (
          input.expectedRevision !== undefined &&
          existing.revision !== input.expectedRevision
        ) {
          throw new GmCampaignError("Conflito de revisão na revelação.", 409, existing.revision);
        }
        const [updated] = await tx
          .update(gmArtifactRevelation)
          .set({
            title: input.title,
            draftText: input.draftText,
            draftAssetId: input.draftAssetId ?? null,
            audienceUserIds: input.audienceUserIds,
            revision: existing.revision + 1,
            updatedAt: now,
          })
          .where(eq(gmArtifactRevelation.id, existing.id))
          .returning();
        return { revelation: rowToRevelation(updated!) };
      }

      const revId = randomUUID();
      const [inserted] = await tx
        .insert(gmArtifactRevelation)
        .values({
          id: revId,
          campaignId,
          instanceId,
          powerId: input.powerId,
          createdBy: userId,
          title: input.title,
          draftText: input.draftText,
          draftAssetId: input.draftAssetId ?? null,
          status: "draft",
          audienceUserIds: input.audienceUserIds,
          revokedUserIds: [],
          revision: 1,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      await appendCustodyLog(tx, {
        campaignId,
        definitionId: defRow.id,
        instanceId,
        actorUserId: userId,
        action: "revelation_drafted",
        summary: `Rascunho privado de revelação preparado para "${defRow.name}": ${input.title}.`,
      });
      return { revelation: rowToRevelation(inserted!) };
    }

    if (input.action === "publish") {
      const [existing] = await tx
        .select()
        .from(gmArtifactRevelation)
        .where(
          and(
            eq(gmArtifactRevelation.id, input.revelationId),
            eq(gmArtifactRevelation.campaignId, campaignId),
            eq(gmArtifactRevelation.instanceId, instanceId),
          ),
        )
        .for("update");
      if (!existing) throw new GmCampaignError("Revelação não encontrada.", 404);
      if (
        input.expectedRevision !== undefined &&
        existing.revision !== input.expectedRevision
      ) {
        throw new GmCampaignError("Conflito de revisão na revelação.", 409, existing.revision);
      }

      const validMembers = await tx
        .select({ userId: gmMember.userId })
        .from(gmMember)
        .where(
          and(
            eq(gmMember.campaignId, campaignId),
            eq(gmMember.status, "active"),
            inArray(gmMember.userId, input.audienceUserIds),
          ),
        );
      const validIds = validMembers.map((m) => m.userId);
      if (validIds.length === 0) {
        throw new GmCampaignError("Selecione ao menos um destinatário ativo da campanha.", 400);
      }

      const mergedAudience = Array.from(new Set([...(existing.audienceUserIds ?? []), ...validIds]));
      const nextRevoked = (existing.revokedUserIds ?? []).filter((id) => !validIds.includes(id));

      const [updated] = await tx
        .update(gmArtifactRevelation)
        .set({
          status: "revealed",
          publishedTitle: existing.title,
          publishedText: existing.draftText,
          publishedAssetId: existing.draftAssetId,
          audienceUserIds: mergedAudience,
          revokedUserIds: nextRevoked,
          revealedAt: now,
          revealedSessionId: input.sessionId ?? existing.revealedSessionId,
          revokedAt: null,
          revision: existing.revision + 1,
          updatedAt: now,
        })
        .where(eq(gmArtifactRevelation.id, existing.id))
        .returning();

      // Se houver sessão informada, registra evento actor-private sem revelar a quem não foi selecionado
      if (input.sessionId) {
        const [sess] = await tx
          .select()
          .from(gmSession)
          .where(and(eq(gmSession.id, input.sessionId), eq(gmSession.campaignId, campaignId)))
          .for("update");
        if (sess) {
          const [lastEv] = await tx
            .select({ seq: gmEvent.seq })
            .from(gmEvent)
            .where(eq(gmEvent.sessionId, sess.id))
            .orderBy(desc(gmEvent.seq))
            .limit(1);
          await tx.insert(gmEvent).values({
            id: randomUUID(),
            campaignId,
            sessionId: sess.id,
            seq: (lastEv?.seq ?? 0) + 1,
            visibility: "actor-private",
            audienceUserIds: validIds,
            kind: "scene",
            actorUserId: userId,
            summary: `[Visão / Revelação] ${existing.title}: ${existing.draftText}`,
            payload: {
              revelationId: existing.id,
              instanceId,
              powerId: existing.powerId,
              ...(existing.draftAssetId ? { assetId: existing.draftAssetId } : {}),
            },
            createdAt: now,
          });
          await tx
            .update(gmSession)
            .set({ revision: sess.revision + 1, updatedAt: now })
            .where(eq(gmSession.id, sess.id));
        }
      }

      await appendCustodyLog(tx, {
        campaignId,
        definitionId: defRow.id,
        instanceId,
        sessionId: input.sessionId ?? null,
        actorUserId: userId,
        action: "revelation_published",
        summary: `Revelação "${existing.title}" divulgada a ${validIds.length} destinatário(s).`,
        payload: { revelationId: existing.id, audienceUserIds: validIds },
      });

      return { revelation: rowToRevelation(updated!) };
    }

    // action === "revoke": revoga leitura futura sem apagar histórico já divulgado em gm_event
    const [existing] = await tx
      .select()
      .from(gmArtifactRevelation)
      .where(
        and(
          eq(gmArtifactRevelation.id, input.revelationId),
          eq(gmArtifactRevelation.campaignId, campaignId),
          eq(gmArtifactRevelation.instanceId, instanceId),
        ),
      )
      .for("update");
    if (!existing) throw new GmCampaignError("Revelação não encontrada.", 404);
    if (
      input.expectedRevision !== undefined &&
      existing.revision !== input.expectedRevision
    ) {
      throw new GmCampaignError("Conflito de revisão na revelação.", 409, existing.revision);
    }

    const revokeAll = !input.userIds || input.userIds.length === 0;
    const nextRevoked = revokeAll
      ? [...(existing.audienceUserIds ?? [])]
      : Array.from(new Set([...(existing.revokedUserIds ?? []), ...input.userIds!]));
    const allRevoked =
      revokeAll ||
      (existing.audienceUserIds ?? []).every((uid) => nextRevoked.includes(uid));

    const [updated] = await tx
      .update(gmArtifactRevelation)
      .set({
        status: allRevoked ? "revoked" : existing.status,
        revokedUserIds: nextRevoked,
        revokedAt: allRevoked ? now : existing.revokedAt,
        revision: existing.revision + 1,
        updatedAt: now,
      })
      .where(eq(gmArtifactRevelation.id, existing.id))
      .returning();

    await appendCustodyLog(tx, {
      campaignId,
      definitionId: defRow.id,
      instanceId,
      actorUserId: userId,
      action: "revelation_revoked",
      summary: `Acesso futuro revogado para revelação "${existing.title}".`,
      payload: { revelationId: existing.id, revokedUserIds: nextRevoked },
    });

    return { revelation: rowToRevelation(updated!) };
  });
}

// =========================================================================
// Read-Only Substitution Preview (NEVER consumes any resources!)
// =========================================================================

export async function previewArtifactSpellSubstitution(
  userId: string,
  campaignId: string,
  instanceId: string,
  input: ArtifactSubstitutionPreviewInput,
): Promise<{
  preparedEntries: Array<{
    entryId: string;
    spellId: string;
    spellNamePt: string;
    progressionId: string;
    circle: number;
    domainRestricted: boolean;
    spent: boolean;
    executable: boolean;
  }>;
  eligibleSpells: EligibleSubstitutionSpellItem[];
  validation: SpellSubstitutionValidationResult | null;
  remainingUses: number | null;
  maxUses: number | null;
  equipState: GmArtifactEquipState;
  inCombat: boolean;
}> {
  return withArtifactsTx(async (tx) => {
    const member = await requireActiveMember(tx, campaignId, userId);
    const isGm = member.role === "gm";

    const [instRow] = await tx
      .select()
      .from(gmArtifactInstance)
      .where(
        and(
          eq(gmArtifactInstance.id, instanceId),
          eq(gmArtifactInstance.campaignId, campaignId),
        ),
      );
    if (!instRow) throw new GmCampaignError("Instância de artefato não encontrada.", 404);
    if (instRow.holderKind !== "hero" || !instRow.holderId) {
      throw new GmCampaignError("Este artefato não está sob posse de um herói.", 400);
    }

    const [heroRow] = await tx
      .select()
      .from(gmHero)
      .where(
        and(
          eq(gmHero.id, instRow.holderId),
          eq(gmHero.campaignId, campaignId),
          eq(gmHero.status, "active"),
          isNull(gmHero.archivedAt),
        ),
      );
    if (!heroRow) throw new GmCampaignError("Herói portador não encontrado.", 404);
    if (!isGm && heroRow.ownerId !== userId) {
      throw new GmCampaignError("Você não tem permissão para consultar artefatos de outro jogador.", 403);
    }

    const [defRow] = await tx
      .select()
      .from(gmArtifactDefinition)
      .where(eq(gmArtifactDefinition.id, instRow.definitionId));
    if (!defRow) throw new GmCampaignError("Definição de artefato não encontrada.", 404);
    const definition = rowToArtifactDefinition(defRow);
    const instance = rowToArtifactInstance(instRow);

    if (!isGm && (definition.visibility === "gm-secret" || !instance.identified)) {
      throw new GmCampaignError("Este artefato ainda não está disponível para ativação.", 403);
    }

    let combatant = combatantFromBuild(
      { ...structuredClone(heroRow.build), id: heroRow.id, ownerId: heroRow.ownerId },
      { x: 0, y: 0 },
    );
    applyHeroVitalsToCombatant(combatant, heroRow.vitals);
    let inCombat = false;

    if (input.sessionId) {
      const [sess] = await tx
        .select({ activeRunId: gmSession.activeRunId, phase: gmSession.phase })
        .from(gmSession)
        .where(and(eq(gmSession.id, input.sessionId), eq(gmSession.campaignId, campaignId)));
      if (sess?.phase === "combat" && sess.activeRunId) {
        const [run] = await tx
          .select({ data: gmEncounterRun.data })
          .from(gmEncounterRun)
          .where(eq(gmEncounterRun.id, sess.activeRunId));
        const live = run?.data.combat.combatants.find((c) => c.id === heroRow.id);
        if (live) {
          combatant = structuredClone(live);
          inCombat = true;
        }
      }
    }

    // Sempre sincroniza snapshot de poderes a partir da tabela autoritativa de artefatos
    const defMap = new Map([[definition.id, definition]]);
    combatant.artifactPowers = buildCombatantArtifactPowers(defMap, [instance]);

    const powerSnap = combatant.artifactPowers.find((p) => p.powerId === input.powerId);
    if (!powerSnap) {
      throw new GmCampaignError("Poder não encontrado ou artefato inativo.", 404);
    }

    const { spells } = listCompendiumSpellsForSubstitution({
      actor: combatant,
      artifactInstanceId: instance.id,
      artifactPowerId: input.powerId,
      sacrificedEntryId: input.sacrificedEntryId,
      search: input.search,
      maxCircle: input.maxCircle,
      inCombat,
    });

    const validation =
      input.sacrificedEntryId && input.targetSpellId
        ? validateSpellSubstitution({
            actor: combatant,
            artifactInstanceId: instance.id,
            artifactPowerId: input.powerId,
            sacrificedEntryId: input.sacrificedEntryId,
            targetSpell: resolveCompendiumSubstitutionSpell(input.targetSpellId),
            inCombat,
          })
        : null;

    const preparedEntries = (combatant.preparedEntries ?? []).map((entry) => {
      const spell = resolveCompendiumSubstitutionSpell(entry.spellId);
      return {
        ...entry,
        spellNamePt:
          spell?.namePt ??
          heroRow.build.grimoire?.spellSnapshots?.[entry.spellId]?.namePt ??
          entry.spellId,
      };
    });

    return {
      preparedEntries,
      eligibleSpells: spells,
      validation,
      remainingUses: powerSnap.remainingUses,
      maxUses: powerSnap.maxUses,
      equipState: instance.equipState,
      inCombat,
    };
  });
}

// =========================================================================
// Internal Transactional Helpers for Session Store & Roster Claim
// =========================================================================

export async function loadCampaignHeroArtifactPowersInTx(
  tx: Tx,
  campaignId: string,
  heroIds: readonly string[],
): Promise<Map<string, CombatantArtifactPowerSnapshot[]>> {
  const map = new Map<string, CombatantArtifactPowerSnapshot[]>();
  if (!isGmArtifactsEnabled() || heroIds.length === 0) return map;

  try {
    const instRows = await tx
      .select()
      .from(gmArtifactInstance)
      .where(
        and(
          eq(gmArtifactInstance.campaignId, campaignId),
          eq(gmArtifactInstance.holderKind, "hero"),
          inArray(gmArtifactInstance.holderId, [...heroIds]),
        ),
      );
    if (instRows.length === 0) return map;

    const defIds = Array.from(new Set(instRows.map((r) => r.definitionId)));
    const defRows = await tx
      .select()
      .from(gmArtifactDefinition)
      .where(
        and(
          eq(gmArtifactDefinition.campaignId, campaignId),
          inArray(gmArtifactDefinition.id, defIds),
        ),
      );
    const defMap = new Map(defRows.map((r) => [r.id, rowToArtifactDefinition(r)]));

    for (const heroId of heroIds) {
      const heroInsts = instRows
        .filter((r) => r.holderId === heroId)
        .map((r) => rowToArtifactInstance(r));
      const powers = buildCombatantArtifactPowers(defMap, heroInsts);
      if (powers.length > 0) map.set(heroId, powers);
    }
    return map;
  } catch (err) {
    if (pgErrorCode(err) === "42P01") return map;
    throw err;
  }
}

export async function loadHiddenArtifactInstanceIdsForPlayerInTx(
  tx: Tx,
  campaignId: string,
  heroId: string,
): Promise<Set<string>> {
  const hidden = new Set<string>();
  if (!isGmArtifactsEnabled()) return hidden;
  try {
    const rows = await tx
      .select({
        instanceId: gmArtifactInstance.id,
        visibility: gmArtifactDefinition.visibility,
        identified: gmArtifactInstance.identified,
      })
      .from(gmArtifactInstance)
      .innerJoin(
        gmArtifactDefinition,
        eq(gmArtifactDefinition.id, gmArtifactInstance.definitionId),
      )
      .where(
        and(
          eq(gmArtifactInstance.campaignId, campaignId),
          eq(gmArtifactInstance.holderKind, "hero"),
          eq(gmArtifactInstance.holderId, heroId),
        ),
      );
    for (const r of rows) {
      if (r.visibility === "gm-secret" && r.identified) {
        hidden.add(r.instanceId);
      }
    }
    return hidden;
  } catch (err) {
    if (pgErrorCode(err) === "42P01") return hidden;
    throw err;
  }
}

export interface HolderArtifactSummary {
  instanceId: string;
  definitionId: string;
  name: string;
  equipState: GmArtifactEquipState;
  identified: boolean;
}

export async function listHolderArtifactsInTx(
  tx: Tx,
  campaignId: string,
  holderKind: "hero" | "roster",
  holderId: string,
  options?: { forUpdate?: boolean },
): Promise<HolderArtifactSummary[]> {
  if (!isGmArtifactsEnabled()) return [];
  try {
    const baseQuery = tx
      .select({
        instanceId: gmArtifactInstance.id,
        definitionId: gmArtifactInstance.definitionId,
        equipState: gmArtifactInstance.equipState,
        identified: gmArtifactInstance.identified,
        name: gmArtifactDefinition.name,
      })
      .from(gmArtifactInstance)
      .innerJoin(
        gmArtifactDefinition,
        eq(gmArtifactDefinition.id, gmArtifactInstance.definitionId),
      )
      .where(
        and(
          eq(gmArtifactInstance.campaignId, campaignId),
          eq(gmArtifactInstance.holderKind, holderKind),
          eq(gmArtifactInstance.holderId, holderId),
        ),
      );
    const rows = options?.forUpdate ? await baseQuery.for("update") : await baseQuery;
    return rows.map((r) => ({
      instanceId: r.instanceId,
      definitionId: r.definitionId,
      name: r.name,
      equipState: r.equipState,
      identified: r.identified,
    }));
  } catch (err) {
    if (pgErrorCode(err) === "42P01") return [];
    throw err;
  }
}

export async function returnHeroArtifactsToVaultInTx(
  tx: Tx,
  params: {
    campaignId: string;
    heroId: string;
    actorUserId: string;
    reason: string;
    now: Date;
  },
): Promise<string[]> {
  if (!isGmArtifactsEnabled()) return [];
  try {
    const rows = await tx
      .select()
      .from(gmArtifactInstance)
      .where(
        and(
          eq(gmArtifactInstance.campaignId, params.campaignId),
          eq(gmArtifactInstance.holderKind, "hero"),
          eq(gmArtifactInstance.holderId, params.heroId),
        ),
      )
      .for("update");
    const returnedIds: string[] = [];
    for (const row of rows) {
      await tx
        .update(gmArtifactInstance)
        .set({
          holderKind: "vault",
          holderId: null,
          equipState: "stored",
          revision: row.revision + 1,
          updatedAt: params.now,
        })
        .where(eq(gmArtifactInstance.id, row.id));
      await appendCustodyLog(tx, {
        campaignId: params.campaignId,
        definitionId: row.definitionId,
        instanceId: row.id,
        actorUserId: params.actorUserId,
        action: "transferred",
        fromHolderKind: "hero",
        fromHolderId: params.heroId,
        toHolderKind: "vault",
        toHolderId: null,
        summary: `Artefato devolvido ao Cofre da campanha (${params.reason}).`,
        payload: { preservedCharges: row.powerCharges, restEpoch: row.restEpoch },
      });
      returnedIds.push(row.id);
    }
    return returnedIds;
  } catch (err) {
    if (pgErrorCode(err) === "42P01") return [];
    throw err;
  }
}

export async function migrateRosterArtifactsToHeroInTx(
  tx: Tx,
  params: {
    campaignId: string;
    rosterId: string;
    heroId: string;
    claimingUserId: string;
    now: Date;
  },
): Promise<string[]> {
  if (!isGmArtifactsEnabled()) return [];
  const migratedIds: string[] = [];
  try {
    const rows = await tx
      .select()
      .from(gmArtifactInstance)
      .where(
        and(
          eq(gmArtifactInstance.campaignId, params.campaignId),
          eq(gmArtifactInstance.holderKind, "roster"),
          eq(gmArtifactInstance.holderId, params.rosterId),
        ),
      )
      .for("update");
    for (const row of rows) {
      await tx
        .update(gmArtifactInstance)
        .set({
          holderKind: "hero",
          holderId: params.heroId,
          revision: row.revision + 1,
          updatedAt: params.now,
        })
        .where(eq(gmArtifactInstance.id, row.id));
      await appendCustodyLog(tx, {
        campaignId: params.campaignId,
        definitionId: row.definitionId,
        instanceId: row.id,
        actorUserId: params.claimingUserId,
        action: "claimed_from_roster",
        fromHolderKind: "roster",
        fromHolderId: params.rosterId,
        toHolderKind: "hero",
        toHolderId: params.heroId,
        summary: "Posse de artefato vinculada ao herói após reivindicação da ficha do elenco.",
        payload: { preservedCharges: row.powerCharges, restEpoch: row.restEpoch },
      });
      migratedIds.push(row.id);
    }
    return migratedIds;
  } catch (err) {
    if (pgErrorCode(err) !== "42P01") throw err;
    return migratedIds;
  }
}

export async function rechargeCampaignArtifactsOnLongRestInTx(
  tx: Tx,
  params: {
    campaignId: string;
    sessionId: string;
    actorUserId: string;
    heroIds: readonly string[];
    now: Date;
  },
): Promise<number> {
  if (!isGmArtifactsEnabled() || params.heroIds.length === 0) return 0;
  try {
    const instRows = await tx
      .select()
      .from(gmArtifactInstance)
      .where(
        and(
          eq(gmArtifactInstance.campaignId, params.campaignId),
          eq(gmArtifactInstance.holderKind, "hero"),
          inArray(gmArtifactInstance.holderId, [...params.heroIds]),
        ),
      )
      .for("update");
    if (instRows.length === 0) return 0;

    const defIds = Array.from(new Set(instRows.map((r) => r.definitionId)));
    const defRows = await tx
      .select()
      .from(gmArtifactDefinition)
      .where(
        and(
          eq(gmArtifactDefinition.campaignId, params.campaignId),
          inArray(gmArtifactDefinition.id, defIds),
        ),
      );
    const defMap = new Map(defRows.map((r) => [r.id, rowToArtifactDefinition(r)]));

    let rechargedInstances = 0;
    for (const instRow of instRows) {
      const def = defMap.get(instRow.definitionId);
      if (!def) continue;
      const recharged = rechargePowerCharges(
        instRow.powerCharges ?? {},
        def.powers,
        "long-rest",
      );
      if (recharged.rechargedPowerIds.length === 0) continue;

      rechargedInstances += 1;
      await tx
        .update(gmArtifactInstance)
        .set({
          powerCharges: recharged.charges,
          restEpoch: instRow.restEpoch + 1,
          revision: instRow.revision + 1,
          updatedAt: params.now,
        })
        .where(eq(gmArtifactInstance.id, instRow.id));

      // Atualiza o badge de cargas no build do herói sem alterar slots equipados
      if (instRow.holderId) {
        await attachInstanceToHolderBuild(
          tx,
          params.campaignId,
          def,
          {
            id: instRow.id,
            identified: instRow.identified,
            equipState: instRow.equipState,
            powerCharges: recharged.charges,
          },
          "hero",
          instRow.holderId,
          instRow.equipState,
          params.now,
        );
      }

      await appendCustodyLog(tx, {
        campaignId: params.campaignId,
        definitionId: def.id,
        instanceId: instRow.id,
        sessionId: params.sessionId,
        actorUserId: params.actorUserId,
        action: "recharged",
        toHolderKind: instRow.holderKind,
        toHolderId: instRow.holderId,
        summary: `Descanso longo recarregou "${def.name}" (${recharged.rechargedPowerIds.join(", ")}).`,
        payload: { restEpoch: instRow.restEpoch + 1, powerIds: recharged.rechargedPowerIds },
      });
    }
    return rechargedInstances;
  } catch (err) {
    if (pgErrorCode(err) === "42P01") return 0;
    throw err;
  }
}

export async function lockAndSpendArtifactPowerChargeInTx(
  tx: Tx,
  params: {
    campaignId: string;
    sessionId: string;
    instanceId: string;
    powerId: string;
    expectedHolderHeroId: string;
    actorUserId: string;
    summary: string;
    payload?: Record<string, unknown>;
    now: Date;
  },
): Promise<{
  definition: GmArtifactDefinition;
  instance: GmArtifactInstance;
  remainingUses: number | null;
}> {
  requireArtifactsEnabled();
  const [instRow] = await tx
    .select()
    .from(gmArtifactInstance)
    .where(
      and(
        eq(gmArtifactInstance.id, params.instanceId),
        eq(gmArtifactInstance.campaignId, params.campaignId),
      ),
    )
    .for("update");
  if (!instRow) throw new GmCampaignError("Instância de artefato não encontrada.", 404);
  if (instRow.holderKind !== "hero" || instRow.holderId !== params.expectedHolderHeroId) {
    throw new GmCampaignError("Este herói não porta mais este artefato.", 409);
  }

  const [defRow] = await tx
    .select()
    .from(gmArtifactDefinition)
    .where(eq(gmArtifactDefinition.id, instRow.definitionId));
  if (!defRow || defRow.state !== "active" || defRow.archivedAt) {
    throw new GmCampaignError("Este artefato não está ativo nesta campanha.", 409);
  }
  const definition = rowToArtifactDefinition(defRow);
  const power = definition.powers.find((p) => p.id === params.powerId);
  if (!power) throw new GmCampaignError("Poder não encontrado no artefato.", 404);

  const synced = syncPowerChargesWithDefinition(instRow.powerCharges ?? {}, definition.powers);
  const entry = synced[power.id];
  if (entry && entry.remaining !== null) {
    if (entry.remaining <= 0) {
      throw new GmCampaignError(
        `${power.name} não possui cargas restantes até o próximo descanso longo.`,
        409,
      );
    }
    synced[power.id] = {
      ...entry,
      remaining: entry.remaining - 1,
      lastUsedAt: params.now.toISOString(),
    };
  } else if (entry) {
    synced[power.id] = {
      ...entry,
      lastUsedAt: params.now.toISOString(),
    };
  }

  const [updated] = await tx
    .update(gmArtifactInstance)
    .set({
      powerCharges: synced,
      revision: instRow.revision + 1,
      updatedAt: params.now,
    })
    .where(eq(gmArtifactInstance.id, instRow.id))
    .returning();

  // Mantém o badge de cargas da ficha do herói sincronizado
  await attachInstanceToHolderBuild(
    tx,
    params.campaignId,
    definition,
    {
      id: instRow.id,
      identified: instRow.identified,
      equipState: instRow.equipState,
      powerCharges: synced,
    },
    "hero",
    params.expectedHolderHeroId,
    instRow.equipState,
    params.now,
  );

  await appendCustodyLog(tx, {
    campaignId: params.campaignId,
    definitionId: definition.id,
    instanceId: instRow.id,
    sessionId: params.sessionId,
    actorUserId: params.actorUserId,
    action: "power_activated",
    toHolderKind: instRow.holderKind,
    toHolderId: instRow.holderId,
    summary: params.summary,
    payload: {
      powerId: power.id,
      remainingUses: synced[power.id]?.remaining ?? null,
      ...(params.payload ?? {}),
    },
  });

  return {
    definition,
    instance: rowToArtifactInstance(updated!),
    remainingUses: synced[power.id]?.remaining ?? null,
  };
}
