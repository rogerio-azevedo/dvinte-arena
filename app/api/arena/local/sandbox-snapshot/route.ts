import { db } from "@/lib/db/client";
import {
  deriveLobbyProgressionPolicy,
  heroRefKey,
  parsePlayableHeroRef,
  type PlayableHeroRef,
} from "@/lib/game/arena-sandbox";
import { MAX_PARTY_SIZE } from "@/lib/game/progression";
import type { AnimalCompanionRecord } from "@/lib/rules/companions";
import { isArenaCampaignSandboxAllowedForUser } from "@/lib/server/arena-sandbox/flag";
import { resolvePlayableHero } from "@/lib/server/arena-sandbox/resolver";
import {
  buildSandboxCompanionSnapshot,
  buildSandboxSnapshot,
} from "@/lib/server/arena-sandbox/snapshot";
import { logArenaSandboxEvent } from "@/lib/server/arena-sandbox/telemetry";
import { getSessionUser } from "@/lib/server/session";

export async function POST(request: Request) {
  const user = await getSessionUser(request);
  if (!user) return Response.json({ error: "Não autenticado" }, { status: 401 });

  if (!isArenaCampaignSandboxAllowedForUser(user.id, user.email)) {
    logArenaSandboxEvent({
      event: "flag_blocked",
      surface: "local_sandbox_snapshot",
    });
    return Response.json(
      { error: "Personagens de campanha na Arena estão desativados no momento." },
      { status: 403 },
    );
  }

  const rawBody = (await request.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;
  if (
    !rawBody ||
    typeof rawBody !== "object" ||
    Array.isArray(rawBody) ||
    Object.keys(rawBody).some((k) => k !== "heroRefs") ||
    !Array.isArray(rawBody.heroRefs)
  ) {
    return Response.json({ error: "Pedido inválido." }, { status: 400 });
  }

  if (
    rawBody.heroRefs.length === 0 ||
    rawBody.heroRefs.length > MAX_PARTY_SIZE
  ) {
    return Response.json(
      { error: `Escolha entre 1 e ${MAX_PARTY_SIZE} personagens.` },
      { status: 400 },
    );
  }

  const refs: PlayableHeroRef[] = [];
  const seenKeys = new Set<string>();
  for (const item of rawBody.heroRefs) {
    const parsed = parsePlayableHeroRef(item);
    if (!parsed.ok) {
      return Response.json({ error: parsed.error }, { status: 400 });
    }
    const key = heroRefKey(parsed.ref);
    if (seenKeys.has(key)) {
      return Response.json(
        { error: "Não repita o mesmo personagem no grupo." },
        { status: 400 },
      );
    }
    seenKeys.add(key);
    refs.push(parsed.ref);
  }

  const policy = deriveLobbyProgressionPolicy(refs);
  if (policy !== "sandbox") {
    return Response.json(
      { error: "Selecione ao menos um personagem de campanha para o modo sandbox." },
      { status: 400 },
    );
  }

  const snapshots = [];
  const companions: AnimalCompanionRecord[] = [];
  let campaignHeroCount = 0;
  let accountHeroCount = 0;

  for (const ref of refs) {
    const resolved = await resolvePlayableHero(db, user.id, ref, {
      surface: "local_sandbox_snapshot",
    });
    if (!resolved.ok) {
      return Response.json({ error: resolved.error }, { status: resolved.status });
    }
    if (ref.kind === "campaign-hero") campaignHeroCount += 1;
    else accountHeroCount += 1;

    const heroSnapshot = buildSandboxSnapshot({
      sourceBuild: resolved.hero.build,
      ownerId: user.id,
      ownerName: resolved.hero.build.ownerName ?? user.name,
    });
    snapshots.push(heroSnapshot);

    if (resolved.hero.activeCompanion) {
      const companionSnap = buildSandboxCompanionSnapshot({
        sourceCompanion: resolved.hero.activeCompanion,
        sandboxOwnerId: heroSnapshot.id,
        ownerId: user.id,
        ownerBuild: heroSnapshot,
      });
      companions.push(companionSnap.companion);
    }
  }

  logArenaSandboxEvent({
    event: "policy_decided",
    mode: "hotseat",
    policy: "sandbox",
    campaignHeroCount,
    accountHeroCount,
  });

  return Response.json(
    {
      progressionPolicy: "sandbox" as const,
      builds: snapshots,
      companions,
    },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
