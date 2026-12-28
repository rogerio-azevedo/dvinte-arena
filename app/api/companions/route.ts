import { NextRequest } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db/client";
import { character, gmHero, gmMember, heroCompanion } from "@/lib/db/schema";
import {
  ANIMAL_COMPANION_TRICKS,
  computeAnimalCompanionSheet,
  type AnimalCompanionTrickId,
} from "@/lib/rules/companions";
import { isAnimalCompanionsAllowedForUser, isAnimalCompanionsEnabled } from "@/lib/server/companions/flag";
import {
  CompanionServiceError,
  createCompanionForOwner,
  dismissCompanionForOwner,
  listCompanionsForOwner,
  projectCompanionForViewer,
} from "@/lib/server/companions/store";
import { getSessionUser } from "@/lib/server/session";

const TRICK_IDS = ANIMAL_COMPANION_TRICKS.map((t) => t.id) as [
  AnimalCompanionTrickId,
  ...AnimalCompanionTrickId[],
];

const createCompanionSchema = z.strictObject({
  ownerContext: z.enum(["character", "gm_hero"]),
  ownerEntityId: z.string().min(1).max(120),
  campaignId: z.string().min(1).max(120).optional(),
  name: z.string().trim().min(1).max(80),
  speciesId: z.string().min(1).max(60),
  knownTricks: z.array(z.enum(TRICK_IDS)).max(12).optional(),
  bonusTricks: z.array(z.enum(TRICK_IDS)).max(10).optional(),
  feats: z.array(z.string().min(1).max(60)).max(10).optional(),
  skillRanks: z.record(z.string().min(1).max(60), z.number().int().min(0).max(30)).optional(),
  bardingArmorId: z.string().min(1).max(60).nullable().optional(),
  notes: z.string().max(2000).optional(),
  elapsedGameHoursSinceLastLoss: z.number().min(0).max(10000).optional(),
});

const dismissCompanionSchema = z.strictObject({
  companionId: z.string().min(1).max(120),
});

async function resolveOwnerEntity(input: {
  ownerContext: "character" | "gm_hero";
  ownerEntityId: string;
  actorUserId: string;
}) {
  if (input.ownerContext === "character") {
    const rows = await db
      .select()
      .from(character)
      .where(eq(character.id, input.ownerEntityId))
      .limit(1);
    const row = rows[0];
    if (!row || row.deletedAt) return null;
    const role: "gm" | "player" = "player";
    return {
      ownerUserId: row.ownerId,
      ownerBuild: row.build,
      campaignId: undefined as string | undefined,
      actorRole: role,
    };
  }

  const rows = await db
    .select()
    .from(gmHero)
    .where(eq(gmHero.id, input.ownerEntityId))
    .limit(1);
  const row = rows[0];
  if (!row) return null;

  const memberRows = await db
    .select()
    .from(gmMember)
    .where(
      and(
        eq(gmMember.campaignId, row.campaignId),
        eq(gmMember.userId, input.actorUserId),
        eq(gmMember.status, "active"),
      ),
    )
    .limit(1);
  const membership = memberRows[0];
  if (!membership) return null;

  return {
    ownerUserId: row.ownerId,
    ownerBuild: row.build,
    campaignId: row.campaignId,
    actorRole: membership.role,
  };
}

export async function GET(request: NextRequest) {
  if (!isAnimalCompanionsEnabled()) {
    return Response.json(
      { error: "Companheiros animais desabilitados neste ambiente.", code: "FEATURE_DISABLED" },
      { status: 503 },
    );
  }
  const user = await getSessionUser(request);
  if (!user) return Response.json({ error: "Não autenticado" }, { status: 401 });
  if (!isAnimalCompanionsAllowedForUser(user.id, user.email)) {
    return Response.json({ error: "Recurso em homologação restrita." }, { status: 403 });
  }

  const ownerContext = request.nextUrl.searchParams.get("ownerContext");
  const ownerEntityId = request.nextUrl.searchParams.get("ownerEntityId");
  if ((ownerContext !== "character" && ownerContext !== "gm_hero") || !ownerEntityId) {
    return Response.json({ error: "Parâmetros ownerContext e ownerEntityId são obrigatórios." }, { status: 400 });
  }

  const owner = await resolveOwnerEntity({
    ownerContext,
    ownerEntityId,
    actorUserId: user.id,
  });
  if (!owner) {
    return Response.json({ error: "Personagem não encontrado ou acesso negado." }, { status: 404 });
  }
  if (owner.actorRole !== "gm" && owner.ownerUserId !== user.id) {
    return Response.json({ error: "Sem permissão para consultar companheiro deste personagem." }, { status: 403 });
  }

  const records = await listCompanionsForOwner(ownerContext, ownerEntityId);
  const companions = records.map((rec) => {
    const sheet = computeAnimalCompanionSheet(owner.ownerBuild, rec);
    return projectCompanionForViewer(rec, sheet, owner.actorRole);
  });
  return Response.json({ companions });
}

export async function POST(request: NextRequest) {
  if (!isAnimalCompanionsEnabled()) {
    return Response.json(
      { error: "Companheiros animais desabilitados neste ambiente.", code: "FEATURE_DISABLED" },
      { status: 503 },
    );
  }
  const user = await getSessionUser(request);
  if (!user) return Response.json({ error: "Não autenticado" }, { status: 401 });
  if (!isAnimalCompanionsAllowedForUser(user.id, user.email)) {
    return Response.json({ error: "Recurso em homologação restrita." }, { status: 403 });
  }

  const parsed = createCompanionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json(
      { error: "Payload inválido para criação de companheiro animal.", issues: parsed.error.issues },
      { status: 400 },
    );
  }

  const owner = await resolveOwnerEntity({
    ownerContext: parsed.data.ownerContext,
    ownerEntityId: parsed.data.ownerEntityId,
    actorUserId: user.id,
  });
  if (!owner) {
    return Response.json({ error: "Personagem não encontrado ou acesso negado." }, { status: 404 });
  }

  try {
    const { record, sheet } = await createCompanionForOwner({
      actor: {
        userId: user.id,
        email: user.email,
        role: owner.actorRole,
      },
      ownerContext: parsed.data.ownerContext,
      ownerEntityId: parsed.data.ownerEntityId,
      ownerUserId: owner.ownerUserId,
      campaignId: owner.campaignId ?? parsed.data.campaignId,
      ownerBuild: owner.ownerBuild,
      name: parsed.data.name,
      speciesId: parsed.data.speciesId,
      knownTricks: parsed.data.knownTricks,
      bonusTricks: parsed.data.bonusTricks,
      feats: parsed.data.feats,
      skillRanks: parsed.data.skillRanks,
      // Repassado apenas para que `createCompanionForOwner` rejeite explicitamente criação gratuita (FREE_BARDING_FORBIDDEN).
      bardingArmorId: parsed.data.bardingArmorId,
      notes: parsed.data.notes,
      elapsedGameHoursSinceLastLoss: parsed.data.elapsedGameHoursSinceLastLoss,
    });
    return Response.json(
      { companion: projectCompanionForViewer(record, sheet, owner.actorRole) },
      { status: 201 },
    );
  } catch (err) {
    if (err instanceof CompanionServiceError) {
      return Response.json({ error: err.message, code: err.code }, { status: err.status });
    }
    throw err;
  }
}

export async function DELETE(request: NextRequest) {
  if (!isAnimalCompanionsEnabled()) {
    return Response.json(
      { error: "Companheiros animais desabilitados neste ambiente.", code: "FEATURE_DISABLED" },
      { status: 503 },
    );
  }
  const user = await getSessionUser(request);
  if (!user) return Response.json({ error: "Não autenticado" }, { status: 401 });
  if (!isAnimalCompanionsAllowedForUser(user.id, user.email)) {
    return Response.json({ error: "Recurso em homologação restrita." }, { status: 403 });
  }

  const parsed = dismissCompanionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: "companionId obrigatório." }, { status: 400 });
  }

  let actorRole: "gm" | "player" = "player";
  const compRows = await db
    .select({ campaignId: heroCompanion.campaignId })
    .from(heroCompanion)
    .where(eq(heroCompanion.id, parsed.data.companionId))
    .limit(1);
  if (compRows[0]?.campaignId) {
    const memberRows = await db
      .select({ role: gmMember.role })
      .from(gmMember)
      .where(
        and(
          eq(gmMember.campaignId, compRows[0].campaignId),
          eq(gmMember.userId, user.id),
          eq(gmMember.status, "active"),
        ),
      )
      .limit(1);
    if (memberRows[0]?.role === "gm") actorRole = "gm";
  }

  try {
    const dismissed = await dismissCompanionForOwner({
      actor: { userId: user.id, email: user.email, role: actorRole },
      companionId: parsed.data.companionId,
    });
    return Response.json({ companionId: dismissed.id, status: dismissed.status });
  } catch (err) {
    if (err instanceof CompanionServiceError) {
      return Response.json({ error: err.message, code: err.code }, { status: err.status });
    }
    throw err;
  }
}
