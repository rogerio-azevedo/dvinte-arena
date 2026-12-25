import { and, desc, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import { db } from "@/lib/db/client";
import {
  character,
  gmCampaign,
  gmCampaignRoster,
  gmHero,
  gmMember,
  user as userTable,
} from "@/lib/db/schema";
import { alignmentRestrictionForBuild } from "@/lib/game/alignment";
import {
  isSandboxInstanceId,
  type PlayableHeroRef,
  type SelectableCampaignHeroSummary,
} from "@/lib/game/arena-sandbox";
import type { CharacterBuild, HeroVitals } from "@/lib/rules/types";
import { ownsCharacter } from "../character-owner";
import {
  isArenaCampaignSandboxAllowedForUser,
  isArenaCampaignSandboxEnabled,
} from "./flag";
import {
  computeHeroSourceRevision,
  isCampaignHeroOfficiallyDead,
  sanitizeOfficialPlayableBuild,
} from "./snapshot";
import { logArenaSandboxEvent } from "./telemetry";

export type DbOrTx = Pick<typeof db, "select">;

export interface ResolvedPlayableHero {
  ref: PlayableHeroRef;
  build: CharacterBuild;
  sourceRevision: string;
  campaignTitle?: string;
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
      .select({ row: character, ownerName: userTable.name })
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
    return {
      ok: true,
      hero: {
        ref,
        build,
        sourceRevision: computeHeroSourceRevision(build),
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

  return {
    ok: true,
    hero: {
      ref,
      build,
      sourceRevision: computeHeroSourceRevision(build),
      campaignTitle: found.campaignTitle,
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
      sourceRevision: computeHeroSourceRevision(sanitized),
    });
  }

  return { enabled: true, heroes };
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
