/**
 * Seed fictício para QA local do Copiloto MCP ("Campanha Piloto MCP").
 *
 * Segurança:
 * - Recusa executar contra banco remoto (ex.: Neon produção) a menos que
 *   DATABASE_URL aponte explicitamente para localhost/127.0.0.1.
 * - Cria apenas dados fictícios (GM, Player, Campanha Piloto MCP e Campanha Não Autorizada).
 *
 * Uso:
 *   DATABASE_URL="postgres://.../dvinte_mcp_qa" BETTER_AUTH_SECRET="..." npx tsx scripts/mcp/seed-pilot.ts
 */
import "dotenv/config";
import { eq } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db/client";
import {
  gmCampaign,
  gmMember,
  user,
} from "@/lib/db/schema";
import {
  createCampaignChapter,
  createCampaignLocation,
  createCampaignNpc,
  upsertCampaignProfile,
} from "@/lib/server/gm-campaign/organizer-store";
import { createGmCampaign } from "@/lib/server/gm-campaign/store";

function assertLoopbackDatabaseUrl(): void {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("Defina DATABASE_URL apontando para um Postgres local descartável.");
  }
  const host = new URL(url).hostname.toLowerCase();
  if (host !== "localhost" && host !== "127.0.0.1" && host !== "::1") {
    throw new Error(
      `Recusado: scripts/mcp/seed-pilot.ts só roda em banco local descartável (host atual: ${host}).`,
    );
  }
}

async function ensureUser(name: string, email: string, password: string): Promise<string> {
  const [existing] = await db.select({ id: user.id }).from(user).where(eq(user.email, email));
  if (existing) return existing.id;

  const created = await auth.api.signUpEmail({
    body: { name, email, password },
  });
  return created.user.id;
}

async function main() {
  assertLoopbackDatabaseUrl();

  const gmEmail = process.env.PILOT_GM_EMAIL ?? "mestre.piloto@dvinte.local";
  const gmPassword = process.env.PILOT_GM_PASSWORD ?? "PilotoMcp!2026";
  const playerEmail = process.env.PILOT_PLAYER_EMAIL ?? "jogador.piloto@dvinte.local";
  const playerPassword = process.env.PILOT_PLAYER_PASSWORD ?? "JogadorMcp!2026";

  const gmId = await ensureUser("Mestre Piloto", gmEmail, gmPassword);
  const playerId = await ensureUser("Jogador Piloto", playerEmail, playerPassword);

  const pilot = await createGmCampaign(gmId, {
    title: "Campanha Piloto MCP",
    description: "Campanha fictícia isolada para validar OAuth 2.1, revogação e rascunhos de mapa.",
    privateNotes: "SEGREDO DO MESTRE: O sino de bronze guarda um selo quebrado.",
    alias: "Mestre Piloto",
    idempotencyKey: "pilot-mcp-main",
  });

  const isolated = await createGmCampaign(gmId, {
    title: "Campanha Isolada Não Autorizada",
    description: "Segunda campanha do mesmo mestre — NUNCA deve aparecer nem ser acessível via MCP sem grant explícito.",
    privateNotes: "SEGREDO ISOLADO: Nunca deve vazar.",
    alias: "Mestre Piloto",
    idempotencyKey: "pilot-mcp-isolated",
  });

  // Garante jogador na Campanha Piloto MCP (role player, sem acesso GM)
  await db
    .insert(gmMember)
    .values({
      campaignId: pilot.id,
      userId: playerId,
      role: "player",
      status: "active",
      alias: "Aventureiro Piloto",
    })
    .onConflictDoNothing();

  await upsertCampaignProfile(gmId, pilot.id, {
    mode: "fresh",
    worldName: "Valdória Piloto",
    premisePrivate: "Segredo: cultistas planejam tocar o sino sob a cripta.",
    rulesVariant: "D&D 3.5 SRD",
    progressionMethod: "milestone",
    startingLevel: 3,
    currentWhereWeAre: "Diante da entrada selada das ruínas do sino.",
    nextSessionNote: "Explorar a Câmara do Sino.",
  });

  const existingCampaign = await db
    .select({ id: gmCampaign.id })
    .from(gmCampaign)
    .where(eq(gmCampaign.id, pilot.id));
  if (existingCampaign.length > 0) {
    await createCampaignChapter(gmId, pilot.id, {
      chapterNumber: 1,
      sortOrder: 0,
      title: "O Eco Sob as Pedras",
      status: "in_progress",
      visibility: "gm-secret",
      objective: "Descobrir a passagem secreta sob o campanário.",
      publicNotes: "Os aldeões ouviram badaladas vindas do subsolo.",
      privateNotes: "A segunda sala esconde um mímico disfarçado de baú.",
      approxDateLabel: "Sessão 1",
      recap: "",
      completedObjectives: [],
      branches: [],
      hooks: [],
      linkedEncounterIds: [],
    });

    const loc = await createCampaignLocation(gmId, pilot.id, {
      name: "Ruínas do Campanário",
      kind: "dungeon",
      visibility: "public",
      publicDescription: "Torre caída coberta de musgo com escada descendo à cripta.",
      privateNotes: "Entrada da Câmara do Sino.",
      tags: ["masmorra", "piloto"],
    });

    await createCampaignNpc(gmId, pilot.id, {
      name: "Irmã Mirela",
      titleRole: "Guardiã do Sino",
      locationId: loc.id,
      faction: "Ordem da Vigília",
      attitude: "friendly",
      status: "alive",
      visibility: "public",
      publicDescription: "Idosa que alerta os viajantes sobre o eco noturno.",
      secrets: "Ela mesma escondeu a chave da porta secreta no altar.",
      goals: "Impedir o ritual do sino.",
      tags: ["aliada"],
    });
  }

  console.log(
    JSON.stringify(
      {
        ok: true,
        gm: { id: gmId, email: gmEmail },
        player: { id: playerId, email: playerEmail },
        pilotCampaignId: pilot.id,
        isolatedCampaignId: isolated.id,
        nextSteps: [
          "Suba o servidor local com MCP_ENABLED=true e DATABASE_URL apontando para este Postgres local.",
          `Faça login em http://localhost:3000/entrar com ${gmEmail} / ${gmPassword}.`,
          "Abra http://localhost:3000/mesa/conexoes-ia para gerenciar conexões e revogação.",
        ],
      },
      null,
      2,
    ),
  );
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
