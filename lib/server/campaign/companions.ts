import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/lib/db/client";
import {
  campaignEvent,
  character,
  heroCompanion,
  user as userTable,
} from "@/lib/db/schema";
import {
  createStoryCompanionSnapshot,
  storyMechanicalLegacyAudit,
  type StoryAuthorizedCompanionSource,
} from "@/lib/campaign/companions";
import type { CampaignSaveV1 } from "@/lib/campaign/types";
import { cloneCompanionEquipmentState } from "@/lib/rules/companion-equipment";
import {
  computeAnimalCompanionSheet,
  getAnimalCompanionSpecies,
  isCompanionOfficiallyDead,
  type AnimalCompanionRecord,
} from "@/lib/rules/companions";
import type { CharacterBuild } from "@/lib/rules/types";
import { isAnimalCompanionsAllowedForUser } from "../companions/flag";
import type { HeroOwner } from "./rules";

type DbOrTx = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];

function rowToCharacterCompanionRecord(
  row: typeof heroCompanion.$inferSelect,
): AnimalCompanionRecord {
  const cfg = row.config;
  return {
    id: row.id,
    ownerContext: "character",
    ownerEntityId: row.ownerEntityId,
    ownerUserId: row.ownerUserId,
    // Modo História nunca inclui `campaignId` nem `notes` (segredos de campanha GM).
    kind: row.kind,
    name: row.name,
    speciesId: row.speciesId,
    miniId: row.miniId,
    status: row.status,
    knownTricks: [...(cfg.knownTricks ?? [])],
    bonusTricks: [...(cfg.bonusTricks ?? [])],
    feats: [...(cfg.feats ?? [])],
    skillRanks: { ...(cfg.skillRanks ?? {}) },
    ...(cfg.bardingArmorId !== undefined ? { bardingArmorId: cfg.bardingArmorId } : {}),
    ...(cfg.equipment ? { equipment: cloneCompanionEquipmentState(cfg.equipment) } : {}),
    ...(storyMechanicalLegacyAudit(cfg.legacyAudit) ? { legacyAudit: storyMechanicalLegacyAudit(cfg.legacyAudit) } : {}),
    vitals: structuredClone(row.vitals),
    revision: row.revision,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/**
 * Lista EXCLUSIVAMENTE os companheiros animais ativos, vivos e autorizados pertencentes às
 * fichas globais `character` do próprio usuário autenticado.
 * - Fail-closed para `ANIMAL_COMPANIONS_ENABLED` e `ANIMAL_COMPANIONS_ALLOWLIST`.
 * - Jamais consulta `gm_hero` ou campanhas GM.
 * - Jamais retorna companheiros de outros usuários, mortos, dispensados ou inelegíveis.
 */
export async function listAuthorizedCharacterCompanionsForUser(
  txOrDb: DbOrTx,
  input: {
    userId: string;
    userEmail?: string | null;
    characterIds?: readonly string[];
  },
): Promise<StoryAuthorizedCompanionSource[]> {
  if (!isAnimalCompanionsAllowedForUser(input.userId, input.userEmail)) {
    return [];
  }

  const charWhere = [
    eq(character.ownerId, input.userId),
    isNull(character.deletedAt),
  ];
  if (input.characterIds && input.characterIds.length > 0) {
    charWhere.push(inArray(character.id, [...input.characterIds]));
  }

  const ownedChars = await txOrDb
    .select({ id: character.id, build: character.build })
    .from(character)
    .where(and(...charWhere));

  if (ownedChars.length === 0) return [];

  const buildById = new Map<string, CharacterBuild>(
    ownedChars.map((c) => [c.id, { ...c.build, id: c.id, ownerId: input.userId }]),
  );

  const compRows = await txOrDb
    .select()
    .from(heroCompanion)
    .where(
      and(
        eq(heroCompanion.ownerContext, "character"),
        eq(heroCompanion.kind, "animal-companion"),
        eq(heroCompanion.ownerUserId, input.userId),
        eq(heroCompanion.status, "active"),
        inArray(heroCompanion.ownerEntityId, [...buildById.keys()]),
      ),
    )
    .orderBy(desc(heroCompanion.updatedAt));

  const seenOwnerKind = new Set<string>();
  const results: StoryAuthorizedCompanionSource[] = [];

  for (const row of compRows) {
    if (row.ownerContext !== "character" || row.kind !== "animal-companion" || row.ownerUserId !== input.userId) continue;
    const ownerBuild = buildById.get(row.ownerEntityId);
    if (!ownerBuild) continue;
    const pairKey = `${row.ownerEntityId}:${row.kind}`;
    if (seenOwnerKind.has(pairKey)) continue;

    const record = rowToCharacterCompanionRecord(row);
    if (record.status !== "active" || isCompanionOfficiallyDead(record.vitals)) {
      continue;
    }

    let speciesLabelPt: string;
    try {
      const sheet = computeAnimalCompanionSheet(ownerBuild, record);
      speciesLabelPt =
        getAnimalCompanionSpecies(record.speciesId)?.labelPt ?? sheet.species.labelPt;
    } catch {
      continue;
    }

    seenOwnerKind.add(pairKey);
    results.push({
      sourceCharacterId: row.ownerEntityId,
      speciesLabelPt,
      companion: record,
    });
  }

  return results;
}

/**
 * Resolve e gera o snapshot isolado do companheiro ativo autorizado de uma ficha global
 * `character` específica para uso em uma aventura cooperativa do Modo História.
 * Estritamente isolado por `(userId, sourceCharacterId)` e `ownerContext = "character"`.
 */
export async function resolveAuthorizedCompanionForStoryHeroTx(
  tx: DbOrTx,
  input: {
    userId: string;
    userEmail?: string | null;
    sourceCharacterId: string;
    storyHero: CharacterBuild;
    timestamp?: string;
  },
): Promise<AnimalCompanionRecord | null> {
  const email =
    input.userEmail !== undefined
      ? input.userEmail
      : (
          await tx
            .select({ email: userTable.email })
            .from(userTable)
            .where(eq(userTable.id, input.userId))
            .limit(1)
        )[0]?.email ?? null;

  const list = await listAuthorizedCharacterCompanionsForUser(tx, {
    userId: input.userId,
    userEmail: email,
    characterIds: [input.sourceCharacterId],
  });
  const matched = list.find((entry) => entry.sourceCharacterId === input.sourceCharacterId);
  if (!matched) return null;

  return createStoryCompanionSnapshot({
    sourceCompanion: matched.companion,
    ownerHero: input.storyHero,
    ownerUserId: input.userId,
    timestamp: input.timestamp,
  });
}

function extractCharacterIdFromEventCommand(
  command: Record<string, unknown>,
): string | null {
  if (command.type === "create" && typeof command.characterId === "string" && command.characterId.trim()) {
    return command.characterId.trim();
  }
  const action = command.action;
  if (
    action &&
    typeof action === "object" &&
    !Array.isArray(action) &&
    (action as Record<string, unknown>).type === "accept" &&
    typeof (action as Record<string, unknown>).characterId === "string"
  ) {
    const id = ((action as Record<string, unknown>).characterId as string).trim();
    return id.length > 0 ? id : null;
  }
  return null;
}

/**
 * Hidratação segura em próxima transição para campanhas cooperativas legadas que começaram
 * antes do suporte a companheiros no Modo História:
 * - Jamais injeta no meio de combate ativo (`phase === "combat" && activeCombat.status === "active"`).
 * - Cada participante recebe exclusivamente o companheiro ativo autorizado de sua própria
 *   ficha global `character` (nunca `gm_hero`, nunca de outro participante).
 * - Nunca duplica nem ressuscita companheiros já registrados no save.
 */
export async function hydrateLegacyCoopCompanionsTx(
  tx: DbOrTx,
  input: {
    campaignId: string;
    save: CampaignSaveV1;
    members: readonly HeroOwner[];
    timestamp: string;
  },
): Promise<CampaignSaveV1> {
  const { save, members, campaignId, timestamp } = input;
  if (save.phase === "combat" && save.activeCombat?.status === "active") {
    return save;
  }

  const existingSources = save.companionSources ?? {};
  const existingCompanions = save.companions ?? [];
  const existingOwnerIds = new Set(existingCompanions.map((c) => c.ownerEntityId));

  const uncheckedMembers = members.filter(
    (m): m is HeroOwner & { hero: CharacterBuild } =>
      Boolean(m.hero && !existingSources[m.hero.id] && !existingOwnerIds.has(m.hero.id)),
  );
  if (uncheckedMembers.length === 0) {
    return save;
  }

  const uncheckedUserIds = Array.from(new Set(uncheckedMembers.map((m) => m.userId)));
  const [events, userRows] = await Promise.all([
    tx
      .select({
        actorId: campaignEvent.actorId,
        revision: campaignEvent.revision,
        command: campaignEvent.command,
      })
      .from(campaignEvent)
      .where(
        and(
          eq(campaignEvent.campaignId, campaignId),
          inArray(campaignEvent.actorId, uncheckedUserIds),
        ),
      )
      .orderBy(desc(campaignEvent.revision)),
    tx
      .select({ id: userTable.id, email: userTable.email })
      .from(userTable)
      .where(inArray(userTable.id, uncheckedUserIds)),
  ]);

  const emailByUserId = new Map(userRows.map((u) => [u.id, u.email]));
  const charIdByUserId = new Map<string, string>();
  for (const ev of events) {
    if (charIdByUserId.has(ev.actorId)) continue;
    const charId = extractCharacterIdFromEventCommand(ev.command);
    if (charId) charIdByUserId.set(ev.actorId, charId);
  }

  const nextCompanions = existingCompanions.map((c) => structuredClone(c));
  const nextSources: Record<string, string> = { ...existingSources };
  let changed = false;

  for (const member of uncheckedMembers) {
    const hero = member.hero;
    const sourceCharId = charIdByUserId.get(member.userId);
    if (!sourceCharId) {
      nextSources[hero.id] = "none";
      changed = true;
      continue;
    }
    const snap = await resolveAuthorizedCompanionForStoryHeroTx(tx, {
      userId: member.userId,
      userEmail: emailByUserId.get(member.userId) ?? null,
      sourceCharacterId: sourceCharId,
      storyHero: hero,
      timestamp,
    });
    nextSources[hero.id] = sourceCharId;
    if (snap) {
      nextCompanions.push(snap);
    }
    changed = true;
  }

  if (!changed) return save;
  return {
    ...save,
    ...(nextCompanions.length > 0 ? { companions: nextCompanions } : {}),
    companionSources: nextSources,
  };
}

