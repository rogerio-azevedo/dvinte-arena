import { createHash } from "node:crypto";
import { and, desc, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import { db } from "@/lib/db/client";
import {
  character,
  gmCampaign,
  gmCampaignRoster,
  gmHero,
  gmMember,
  heroCompanion,
  user as userTable,
} from "@/lib/db/schema";
import { alignmentRestrictionForBuild } from "@/lib/game/alignment";
import {
  isSandboxInstanceId,
  type ArenaProgressionPolicy,
  type PlayableHeroRef,
  type SelectableCampaignHeroSummary,
} from "@/lib/game/arena-sandbox";
import {
  computeAnimalCompanionSheet,
  getAnimalCompanionSpecies,
  isCompanionOfficiallyDead,
  type AnimalCompanionRecord,
} from "@/lib/rules/companions";
import type { CharacterBuild, HeroVitals } from "@/lib/rules/types";
import { ownsCharacter } from "../character-owner";
import { isAnimalCompanionsAllowedForUser } from "../companions/flag";
import type { ArenaParticipantRecord } from "../models";
import {
  isArenaCampaignSandboxAllowedForUser,
  isArenaCampaignSandboxEnabled,
} from "./flag";
import {
  buildSandboxCompanionSnapshot,
  computeHeroSourceRevision,
  isCampaignHeroOfficiallyDead,
  sanitizeCompanionForArena,
  sanitizeOfficialPlayableBuild,
} from "./snapshot";
import { logArenaSandboxEvent } from "./telemetry";

export type DbOrTx = Pick<typeof db, "select">;

export interface ResolvedPlayableHero {
  ref: PlayableHeroRef;
  build: CharacterBuild;
  sourceRevision: string;
  campaignTitle?: string;
  /** Companheiro animal ativo validado no servidor (presente apenas quando flag/allowlist/regra permitem). */
  activeCompanion?: AnimalCompanionRecord;
}

function companionRowToRecord(
  row: typeof heroCompanion.$inferSelect,
): AnimalCompanionRecord {
  const cfg = row.config;
  return {
    id: row.id,
    ownerContext: row.ownerContext,
    ownerEntityId: row.ownerEntityId,
    ownerUserId: row.ownerUserId,
    ...(row.campaignId ? { campaignId: row.campaignId } : {}),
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
    ...(cfg.allowedGearNotes ? { allowedGearNotes: [...cfg.allowedGearNotes] } : {}),
    ...(cfg.notes ? { notes: cfg.notes } : {}),
    ...(cfg.legacyAudit ? { legacyAudit: structuredClone(cfg.legacyAudit) } : {}),
    vitals: structuredClone(row.vitals),
    revision: row.revision,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function combineHeroAndCompanionRevision(
  heroRevision: string,
  companion: AnimalCompanionRecord | undefined,
): string {
  if (!companion) return heroRevision;
  return createHash("sha256")
    .update(
      `${heroRevision}:comp:${companion.id}:${companion.revision}:${companion.speciesId}:${companion.status}:${companion.vitals.maxHp}`,
    )
    .digest("hex")
    .slice(0, 24);
}

/**
 * Resolve o companheiro animal ativo de um herói diretamente no banco dentro da transação atual,
 * validando flag/allowlist (`ANIMAL_COMPANIONS_ENABLED` + `ANIMAL_COMPANIONS_ALLOWLIST`),
 * ownership (`ownerUserId`), contexto/campanha, estado vivo e elegibilidade mecânica.
 * Jamais confia em IDs enviados pelo cliente.
 */
async function resolveActiveCompanionForHeroTx(
  tx: DbOrTx,
  input: {
    userId: string;
    ownerEmail?: string | null;
    ref: PlayableHeroRef;
    build: CharacterBuild;
    lockShare?: boolean;
  },
): Promise<AnimalCompanionRecord | undefined> {
  if (!isAnimalCompanionsAllowedForUser(input.userId, input.ownerEmail)) {
    return undefined;
  }
  const ownerContext = input.ref.kind === "campaign-hero" ? "gm_hero" : "character";
  const ownerEntityId =
    input.ref.kind === "campaign-hero" ? input.ref.heroId : input.ref.characterId;

  const whereClauses = [
    eq(heroCompanion.ownerContext, ownerContext),
    eq(heroCompanion.ownerEntityId, ownerEntityId),
    eq(heroCompanion.ownerUserId, input.userId),
    eq(heroCompanion.status, "active"),
  ];
  if (input.ref.kind === "campaign-hero") {
    whereClauses.push(eq(heroCompanion.campaignId, input.ref.campaignId));
  }

  const baseQuery = tx
    .select()
    .from(heroCompanion)
    .where(and(...whereClauses))
    .orderBy(desc(heroCompanion.updatedAt))
    .limit(1);
  const [row] = await (input.lockShare ? baseQuery.for("share") : baseQuery);
  if (!row) return undefined;

  const record = companionRowToRecord(row);
  if (isCompanionOfficiallyDead(record.vitals)) return undefined;

  try {
    computeAnimalCompanionSheet(input.build, record);
  } catch {
    return undefined;
  }
  return record;
}

export type ResolvePlayableHeroResult =
  | { ok: true; hero: ResolvedPlayableHero }
  | { ok: false; status: number; error: string; reason: string };

/**
 * Resolver único de autoridade no servidor para personagens jogáveis na Arena.
 * Valida acesso e propriedade pelo `userId` autenticado, jamais por e-mail/nome ou snapshot do cliente.
 */
export async function resolvePlayableHero(
  tx: DbOrTx,
  userId: string,
  ref: PlayableHeroRef,
  options?: { lockShare?: boolean; surface?: string },
): Promise<ResolvePlayableHeroResult> {
  const surface = options?.surface ?? "resolve_playable_hero";

  if (ref.kind === "account-character") {
    if (isSandboxInstanceId(ref.characterId)) {
      logArenaSandboxEvent({
        event: "access_denied",
        surface,
        reason: "sandbox_instance_id_as_character_ref",
      });
      return {
        ok: false,
        status: 400,
        error: "Identificador de personagem inválido.",
        reason: "sandbox_instance_id_as_character_ref",
      };
    }

    const baseQuery = tx
      .select({ row: character, ownerName: userTable.name, ownerEmail: userTable.email })
      .from(character)
      .innerJoin(userTable, eq(character.ownerId, userTable.id))
      .where(and(eq(character.id, ref.characterId), isNull(character.deletedAt)));
    const [found] = await (options?.lockShare ? baseQuery.for("share") : baseQuery);

    if (!found || !ownsCharacter(found.row.ownerId, userId)) {
      return {
        ok: false,
        status: 404,
        error: "Personagem não encontrado.",
        reason: "account_character_not_found_or_not_owned",
      };
    }

    const build = sanitizeOfficialPlayableBuild(
      { ...found.row.build, id: found.row.id },
      found.row.ownerId,
      found.ownerName ?? undefined,
    );
    if (alignmentRestrictionForBuild(build, build.alignment) !== null) {
      logArenaSandboxEvent({
        event: "access_denied",
        surface,
        reason: "alignment_restriction_arena_blocked",
      });
      return {
        ok: false,
        status: 403,
        error: "Este personagem não atende às regras globais de tendência exigidas na Arena.",
        reason: "alignment_restriction_arena_blocked",
      };
    }
    const activeCompanion = await resolveActiveCompanionForHeroTx(tx, {
      userId,
      ownerEmail: found.ownerEmail,
      ref,
      build,
      lockShare: options?.lockShare,
    });
    const baseRevision = computeHeroSourceRevision(build);
    return {
      ok: true,
      hero: {
        ref,
        build,
        sourceRevision: combineHeroAndCompanionRevision(baseRevision, activeCompanion),
        ...(activeCompanion ? { activeCompanion } : {}),
      },
    };
  }

  // kind === "campaign-hero"
  if (!isArenaCampaignSandboxEnabled()) {
    logArenaSandboxEvent({
      event: "flag_blocked",
      surface,
    });
    return {
      ok: false,
      status: 403,
      error: "Personagens de campanha na Arena estão desativados no momento.",
      reason: "sandbox_flag_disabled",
    };
  }

  if (isSandboxInstanceId(ref.heroId) || isSandboxInstanceId(ref.campaignId)) {
    logArenaSandboxEvent({
      event: "access_denied",
      surface,
      reason: "sandbox_instance_id_as_campaign_ref",
    });
    return {
      ok: false,
      status: 400,
      error: "Identificador de personagem de campanha inválido.",
      reason: "sandbox_instance_id_as_campaign_ref",
    };
  }

  const baseQuery = tx
    .select({
      hero: gmHero,
      campaignTitle: gmCampaign.title,
      campaignStatus: gmCampaign.status,
      memberStatus: gmMember.status,
      ownerName: userTable.name,
      ownerEmail: userTable.email,
    })
    .from(gmHero)
    .innerJoin(gmCampaign, eq(gmCampaign.id, gmHero.campaignId))
    .innerJoin(
      gmMember,
      and(
        eq(gmMember.campaignId, gmHero.campaignId),
        eq(gmMember.userId, userId),
      ),
    )
    .innerJoin(userTable, eq(gmHero.ownerId, userTable.id))
    .where(
      and(
        eq(gmHero.id, ref.heroId),
        eq(gmHero.campaignId, ref.campaignId),
        eq(gmHero.ownerId, userId),
      ),
    );
  const [found] = await (options?.lockShare ? baseQuery.for("share") : baseQuery);

  if (!found) {
    logArenaSandboxEvent({
      event: "access_denied",
      surface,
      reason: "campaign_hero_not_found_or_not_owner",
    });
    return {
      ok: false,
      status: 404,
      error: "Personagem de campanha indisponível.",
      reason: "campaign_hero_not_found_or_not_owner",
    };
  }

  if (!isArenaCampaignSandboxAllowedForUser(userId, found.ownerEmail)) {
    logArenaSandboxEvent({
      event: "flag_blocked",
      surface,
    });
    return {
      ok: false,
      status: 403,
      error: "Personagens de campanha na Arena estão em homologação restrita no momento.",
      reason: "sandbox_allowlist_blocked",
    };
  }

  if (found.memberStatus !== "active") {
    logArenaSandboxEvent({
      event: "access_denied",
      surface,
      reason: "campaign_member_revoked",
    });
    return {
      ok: false,
      status: 403,
      error: "Personagem de campanha indisponível.",
      reason: "campaign_member_revoked",
    };
  }

  if (found.campaignStatus !== "active") {
    logArenaSandboxEvent({
      event: "access_denied",
      surface,
      reason: "campaign_not_active",
    });
    return {
      ok: false,
      status: 404,
      error: "Personagem de campanha indisponível.",
      reason: "campaign_not_active",
    };
  }

  if (found.hero.status !== "active" || found.hero.archivedAt !== null) {
    logArenaSandboxEvent({
      event: "access_denied",
      surface,
      reason: "campaign_hero_archived",
    });
    return {
      ok: false,
      status: 404,
      error: "Personagem de campanha indisponível.",
      reason: "campaign_hero_archived",
    };
  }

  // Checa se a ficha de elenco vinculada foi arquivada pelo mestre
  const [archivedRoster] = await tx
    .select({ id: gmCampaignRoster.id })
    .from(gmCampaignRoster)
    .where(
      and(
        eq(gmCampaignRoster.campaignId, ref.campaignId),
        eq(gmCampaignRoster.linkedHeroId, ref.heroId),
        isNotNull(gmCampaignRoster.archivedAt),
      ),
    );
  if (archivedRoster) {
    logArenaSandboxEvent({
      event: "access_denied",
      surface,
      reason: "campaign_hero_archived",
    });
    return {
      ok: false,
      status: 404,
      error: "Personagem de campanha indisponível.",
      reason: "campaign_hero_archived",
    };
  }

  if (isCampaignHeroOfficiallyDead(found.hero.vitals)) {
    logArenaSandboxEvent({
      event: "access_denied",
      surface,
      reason: "campaign_hero_dead",
    });
    return {
      ok: false,
      status: 409,
      error:
        "Este personagem está morto na campanha oficial e indisponível para treino.",
      reason: "campaign_hero_dead",
    };
  }

  const build = sanitizeOfficialPlayableBuild(
    {
      ...found.hero.build,
      id: found.hero.id,
      name: found.hero.name,
      classId: found.hero.classId,
      level: found.hero.level,
    },
    found.hero.ownerId,
    found.ownerName ?? undefined,
  );

  // Exceções individuais de tendência são exclusivas da campanha — nunca liberam a Arena / Sandbox
  if (alignmentRestrictionForBuild(build, build.alignment) !== null) {
    logArenaSandboxEvent({
      event: "access_denied",
      surface,
      reason: "campaign_alignment_exception_arena_blocked",
    });
    return {
      ok: false,
      status: 403,
      error:
        "Este herói utiliza exceção individual de tendência exclusiva da campanha e não pode entrar na Arena.",
      reason: "campaign_alignment_exception_arena_blocked",
    };
  }

  const activeCompanion = await resolveActiveCompanionForHeroTx(tx, {
    userId,
    ownerEmail: found.ownerEmail,
    ref,
    build,
    lockShare: options?.lockShare,
  });
  const baseRevision = computeHeroSourceRevision(build);

  return {
    ok: true,
    hero: {
      ref,
      build,
      sourceRevision: combineHeroAndCompanionRevision(baseRevision, activeCompanion),
      campaignTitle: found.campaignTitle,
      ...(activeCompanion ? { activeCompanion } : {}),
    },
  };
}

/**
 * Lista somente os heróis de campanha ativamente vinculados ao próprio `userId`.
 * Nunca retorna fichas do elenco pré-claim, NPCs, monstros, heróis arquivados/mortos
 * nem heróis de outros jogadores (mesmo quando o usuário é Mestre).
 */
export async function listSelectableCampaignHeroes(
  userId: string,
  tx: DbOrTx = db,
  userEmail?: string | null,
): Promise<{ enabled: boolean; heroes: SelectableCampaignHeroSummary[] }> {
  if (!isArenaCampaignSandboxAllowedForUser(userId, userEmail)) {
    return { enabled: false, heroes: [] };
  }

  const rows = await tx
    .select({
      heroId: gmHero.id,
      campaignId: gmHero.campaignId,
      name: gmHero.name,
      classId: gmHero.classId,
      level: gmHero.level,
      build: gmHero.build,
      vitals: gmHero.vitals,
      campaignTitle: gmCampaign.title,
      updatedAt: gmHero.updatedAt,
    })
    .from(gmHero)
    .innerJoin(gmCampaign, eq(gmCampaign.id, gmHero.campaignId))
    .innerJoin(
      gmMember,
      and(
        eq(gmMember.campaignId, gmHero.campaignId),
        eq(gmMember.userId, userId),
        eq(gmMember.status, "active"),
      ),
    )
    .where(
      and(
        eq(gmHero.ownerId, userId),
        eq(gmCampaign.status, "active"),
        eq(gmHero.status, "active"),
        isNull(gmHero.archivedAt),
      ),
    )
    .orderBy(desc(gmHero.updatedAt));

  if (rows.length === 0) {
    return { enabled: true, heroes: [] };
  }

  const heroIds = rows.map((row) => row.heroId);
  const archivedRows = await tx
    .select({ linkedHeroId: gmCampaignRoster.linkedHeroId })
    .from(gmCampaignRoster)
    .where(
      and(
        inArray(gmCampaignRoster.linkedHeroId, heroIds),
        isNotNull(gmCampaignRoster.archivedAt),
      ),
    );
  const archivedHeroIds = new Set(
    archivedRows
      .map((row) => row.linkedHeroId)
      .filter((id): id is string => Boolean(id)),
  );

  const companionsAllowed = isAnimalCompanionsAllowedForUser(userId, userEmail);
  const activeCompanionByHeroId = new Map<string, AnimalCompanionRecord>();
  if (companionsAllowed && heroIds.length > 0) {
    const compRows = await tx
      .select()
      .from(heroCompanion)
      .where(
        and(
          eq(heroCompanion.ownerContext, "gm_hero"),
          eq(heroCompanion.ownerUserId, userId),
          eq(heroCompanion.status, "active"),
          inArray(heroCompanion.ownerEntityId, heroIds),
        ),
      )
      .orderBy(desc(heroCompanion.updatedAt));
    for (const row of compRows) {
      if (activeCompanionByHeroId.has(row.ownerEntityId)) continue;
      const rec = companionRowToRecord(row);
      if (isCompanionOfficiallyDead(rec.vitals)) continue;
      activeCompanionByHeroId.set(row.ownerEntityId, rec);
    }
  }

  const heroes: SelectableCampaignHeroSummary[] = [];
  for (const row of rows) {
    if (archivedHeroIds.has(row.heroId)) continue;
    if (isCampaignHeroOfficiallyDead(row.vitals as HeroVitals)) continue;
    const sanitized = sanitizeOfficialPlayableBuild(
      {
        ...row.build,
        id: row.heroId,
        name: row.name,
        classId: row.classId,
        level: row.level,
      },
      userId,
    );
    if (alignmentRestrictionForBuild(sanitized, sanitized.alignment) !== null) {
      continue;
    }
    const companion = activeCompanionByHeroId.get(row.heroId);
    let activeCompanionSummary: SelectableCampaignHeroSummary["activeCompanion"];
    let revisionCompanion: AnimalCompanionRecord | undefined;
    if (companion && companion.campaignId === row.campaignId) {
      try {
        const sheet = computeAnimalCompanionSheet(sanitized, companion);
        const species = getAnimalCompanionSpecies(companion.speciesId);
        activeCompanionSummary = {
          name: companion.name,
          speciesId: companion.speciesId,
          speciesLabelPt: species?.labelPt ?? sheet.species.labelPt,
          miniId: companion.miniId || sheet.species.companionMiniId,
        };
        revisionCompanion = companion;
      } catch {
        // Companheiro inelegível é omitido sem bloquear o herói
      }
    }
    const baseRevision = computeHeroSourceRevision(sanitized);
    heroes.push({
      ref: {
        kind: "campaign-hero",
        campaignId: row.campaignId,
        heroId: row.heroId,
      },
      name: sanitized.name,
      raceId: sanitized.raceId,
      classId: sanitized.classId,
      ...(sanitized.classes ? { classes: sanitized.classes } : {}),
      level: sanitized.level,
      campaignTitle: row.campaignTitle,
      ...(sanitized.tokenId ? { tokenId: sanitized.tokenId } : {}),
      ...(sanitized.portrait ? { portrait: sanitized.portrait } : {}),
      sourceRevision: combineHeroAndCompanionRevision(baseRevision, revisionCompanion),
      ...(activeCompanionSummary ? { activeCompanion: activeCompanionSummary } : {}),
    });
  }

  return { enabled: true, heroes };
}

/**
 * Reidrata (somente leitura, zero write-back) os companheiros animais ativos dos participantes
 * de uma Arena online ao avançar de etapa (`POST /api/arena/[id]/next`), mantendo isolamento
 * estrito de Sandbox (`sbx_comp_*`) e fail-closed caso a flag seja desligada ou o companheiro morra.
 */
export async function resolveCompanionsForArenaParticipants(
  tx: DbOrTx,
  participants: readonly ArenaParticipantRecord[],
  progressionPolicy: ArenaProgressionPolicy,
): Promise<AnimalCompanionRecord[]> {
  const userIds = Array.from(new Set(participants.map((p) => p.userId)));
  if (userIds.length === 0) return [];
  const userRows = await tx
    .select({ id: userTable.id, email: userTable.email })
    .from(userTable)
    .where(inArray(userTable.id, userIds));
  const emailByUserId = new Map(userRows.map((u) => [u.id, u.email]));

  const companions: AnimalCompanionRecord[] = [];
  for (const participant of participants) {
    const ref: PlayableHeroRef | null =
      participant.sourceKind === "campaign-hero" &&
      participant.sourceCampaignId &&
      participant.sourceGmHeroId
        ? {
            kind: "campaign-hero",
            campaignId: participant.sourceCampaignId,
            heroId: participant.sourceGmHeroId,
          }
        : participant.sourceKind === "account-character" &&
            (participant.sourceCharacterId ?? participant.characterId)
          ? {
              kind: "account-character",
              characterId: (participant.sourceCharacterId ?? participant.characterId)!,
            }
          : null;
    if (!ref) continue;

    const active = await resolveActiveCompanionForHeroTx(tx, {
      userId: participant.userId,
      ownerEmail: emailByUserId.get(participant.userId),
      ref,
      build: participant.buildSnapshot,
    });
    if (!active) continue;

    if (progressionPolicy === "sandbox") {
      const snap = buildSandboxCompanionSnapshot({
        sourceCompanion: active,
        sandboxOwnerId: participant.instanceId,
        ownerId: participant.userId,
        ownerBuild: participant.buildSnapshot,
      });
      companions.push(snap.companion);
    } else {
      companions.push(
        sanitizeCompanionForArena(
          active,
          participant.instanceId,
          participant.userId,
          participant.buildSnapshot,
        ),
      );
    }
  }
  return companions;
}

/**
 * Verifica durante um run ativo de Arena Sandbox se o participante de campanha
 * ainda possui acesso válido (membro ativo, campanha ativa, dono oficial, não arquivado).
 */
export async function assertCampaignParticipantStillAuthorized(
  tx: DbOrTx,
  input: {
    userId: string;
    campaignId: string;
    heroId: string;
    surface: string;
  },
): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const [found] = await tx
    .select({
      campaignStatus: gmCampaign.status,
      memberStatus: gmMember.status,
      heroOwnerId: gmHero.ownerId,
      heroStatus: gmHero.status,
      heroArchivedAt: gmHero.archivedAt,
    })
    .from(gmHero)
    .innerJoin(gmCampaign, eq(gmCampaign.id, gmHero.campaignId))
    .innerJoin(
      gmMember,
      and(
        eq(gmMember.campaignId, gmHero.campaignId),
        eq(gmMember.userId, input.userId),
      ),
    )
    .where(
      and(
        eq(gmHero.id, input.heroId),
        eq(gmHero.campaignId, input.campaignId),
      ),
    );

  if (
    !found ||
    found.heroOwnerId !== input.userId ||
    found.memberStatus !== "active" ||
    found.campaignStatus !== "active"
  ) {
    logArenaSandboxEvent({
      event: "access_denied",
      surface: input.surface,
      reason: "active_run_campaign_access_revoked",
    });
    return {
      ok: false,
      status: 403,
      error: "Seu acesso a esta campanha foi revogado ou a campanha está indisponível.",
    };
  }

  if (found.heroStatus !== "active" || found.heroArchivedAt !== null) {
    logArenaSandboxEvent({
      event: "access_denied",
      surface: input.surface,
      reason: "active_run_campaign_hero_archived",
    });
    return {
      ok: false,
      status: 403,
      error: "Seu personagem de campanha não está mais ativo para este treino.",
    };
  }

  const [archivedRoster] = await tx
    .select({ id: gmCampaignRoster.id })
    .from(gmCampaignRoster)
    .where(
      and(
        eq(gmCampaignRoster.campaignId, input.campaignId),
        eq(gmCampaignRoster.linkedHeroId, input.heroId),
        isNotNull(gmCampaignRoster.archivedAt),
      ),
    );
  if (archivedRoster) {
    logArenaSandboxEvent({
      event: "access_denied",
      surface: input.surface,
      reason: "active_run_campaign_hero_archived",
    });
    return {
      ok: false,
      status: 403,
      error: "Seu personagem de campanha não está mais ativo para este treino.",
    };
  }

  return { ok: true };
}
