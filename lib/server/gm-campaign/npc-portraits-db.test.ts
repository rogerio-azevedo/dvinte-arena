import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { GmNpc } from "@/lib/game/gm-campaign/organizer";

const TEST_DB_URL = process.env.NPC_QA_DATABASE_URL?.trim();
const HAS_QA_DB = Boolean(TEST_DB_URL);

function isLoopbackUrl(raw: string): boolean {
  try {
    const h = new URL(raw).hostname.toLowerCase();
    return h === "localhost" || h === "127.0.0.1" || h === "::1";
  } catch {
    return false;
  }
}

function extractCookies(response: Response): string {
  const setCookies = response.headers.getSetCookie?.() ?? [];
  return setCookies.map((c) => c.split(";")[0]!).join("; ");
}

async function makeValidPngBytes(width: number, height: number): Promise<Uint8Array> {
  const buf = await sharp({
    create: {
      width,
      height,
      channels: 4,
      background: { r: 80, g: 52, b: 36, alpha: 1 },
    },
  })
    .png()
    .toBuffer();
  return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
}

describe.skipIf(!HAS_QA_DB)(
  "NPCs + Retratos API + Postgres descartável (ACL GM/jogador, visibilidade de retrato, miniaturas, optimistic lock e isolamento entre campanhas)",
  () => {
    const ORIGIN = "http://localhost:3000";
    const GM_EMAIL = `gm.npc.${randomUUID().slice(0, 8)}@dvinte.local`;
    const PLAYER_EMAIL = `player.npc.${randomUUID().slice(0, 8)}@dvinte.local`;
    const OUTSIDER_EMAIL = `outsider.npc.${randomUUID().slice(0, 8)}@dvinte.local`;
    const PASS = "NpcPortraitQa!2026";

    let tempStorageDir = "";
    let authRoutes: typeof import("@/app/api/auth/[...all]/route");
    let npcsRoute: typeof import("@/app/api/mesa/[campaignId]/npcs/route");
    let npcIdRoute: typeof import("@/app/api/mesa/[campaignId]/npcs/[npcId]/route");
    let assetsRoute: typeof import("@/app/api/mesa/[campaignId]/assets/route");
    let assetFileRoute: typeof import("@/app/api/mesa/[campaignId]/assets/[assetId]/file/route");
    let gmStore: typeof import("@/lib/server/gm-campaign/store");
    let organizerStore: typeof import("@/lib/server/gm-campaign/organizer-store");

    let gmUserId = "";
    let gmCookie = "";
    let playerUserId = "";
    let playerCookie = "";
    let outsiderUserId = "";
    let outsiderCookie = "";

    let campaignAId = "";
    let campaignBId = "";
    let secretLocationId = "";
    let publicLocationId = "";
    let creatureId = "";

    function req(
      urlPath: string,
      opts: { method?: string; cookie?: string; json?: unknown; body?: BodyInit } = {},
    ): Request {
      const headers = new Headers({
        host: "localhost:3000",
        origin: ORIGIN,
      });
      if (opts.cookie) headers.set("cookie", opts.cookie);
      let body = opts.body;
      if (opts.json !== undefined) {
        headers.set("content-type", "application/json");
        body = JSON.stringify(opts.json);
      }
      return new Request(`${ORIGIN}${urlPath}`, {
        method: opts.method ?? "GET",
        headers,
        body,
      });
    }

    beforeAll(async () => {
      if (!TEST_DB_URL || !isLoopbackUrl(TEST_DB_URL)) {
        throw new Error("NPC_QA_DATABASE_URL precisa apontar para Postgres loopback local.");
      }
      tempStorageDir = mkdtempSync(path.join(os.tmpdir(), "dvinte-npc-portraits-"));
      process.env.DATABASE_URL = TEST_DB_URL;
      process.env.BETTER_AUTH_URL = ORIGIN;
      process.env.BETTER_AUTH_SECRET =
        process.env.BETTER_AUTH_SECRET || "qa-npc-portrait-secret-at-least-32-chars-2026";
      process.env.GM_CAMPAIGN_ENABLED = "true";
      process.env.GM_LOCAL_ASSET_STORAGE_DIR = tempStorageDir;
      delete process.env.R2_ACCOUNT_ID;

      authRoutes = await import("@/app/api/auth/[...all]/route");
      npcsRoute = await import("@/app/api/mesa/[campaignId]/npcs/route");
      npcIdRoute = await import("@/app/api/mesa/[campaignId]/npcs/[npcId]/route");
      assetsRoute = await import("@/app/api/mesa/[campaignId]/assets/route");
      assetFileRoute = await import(
        "@/app/api/mesa/[campaignId]/assets/[assetId]/file/route"
      );
      gmStore = await import("@/lib/server/gm-campaign/store");
      organizerStore = await import("@/lib/server/gm-campaign/organizer-store");

      async function signUp(name: string, email: string) {
        const res = await authRoutes.POST(
          new Request(`${ORIGIN}/api/auth/sign-up/email`, {
            method: "POST",
            headers: {
              host: "localhost:3000",
              origin: ORIGIN,
              "content-type": "application/json",
            },
            body: JSON.stringify({ name, email, password: PASS }),
          }),
        );
        expect(res.status).toBe(200);
        const body = (await res.json()) as { user: { id: string } };
        return { userId: body.user.id, cookie: extractCookies(res) };
      }

      const gm = await signUp("Mestre NPC QA", GM_EMAIL);
      gmUserId = gm.userId;
      gmCookie = gm.cookie;

      const pl = await signUp("Jogador NPC QA", PLAYER_EMAIL);
      playerUserId = pl.userId;
      playerCookie = pl.cookie;

      const out = await signUp("Estranho NPC QA", OUTSIDER_EMAIL);
      outsiderUserId = out.userId;
      outsiderCookie = out.cookie;

      const campA = await gmStore.createGmCampaign(gmUserId, {
        title: "Campanha A — NPCs e Retratos",
        description: "QA automatizado de ACL",
        alias: "Mestre",
      });
      campaignAId = campA.id;

      const invite = await gmStore.createGmInvite(gmUserId, campaignAId, {
        expiresInHours: 24,
        maxUses: 5,
      });
      await gmStore.acceptGmInvite(playerUserId, "Jogador NPC QA", invite.token, {
        alias: "JogadorQA",
        quickClassId: "fighter",
        quickLevel: 3,
        quickName: "Ramza",
      });

      const campB = await gmStore.createGmCampaign(outsiderUserId, {
        title: "Campanha B — Isolada",
        description: "Outro mestre",
        alias: "OutroMestre",
      });
      campaignBId = campB.id;

      const pubLoc = await organizerStore.createCampaignLocation(gmUserId, campaignAId, {
        name: "Praça de Eldranor",
        kind: "settlement",
        visibility: "public",
        publicDescription: "Praça principal",
        tags: [],
      });
      publicLocationId = pubLoc.id;

      const secLoc = await organizerStore.createCampaignLocation(gmUserId, campaignAId, {
        name: "Cripta Secreta",
        kind: "dungeon",
        visibility: "gm-secret",
        publicDescription: "Local oculto",
        tags: [],
      });
      secretLocationId = secLoc.id;

      const creature = await gmStore.createGmCreature(gmUserId, campaignAId, {
        name: "Caelum Dravaryn",
        kind: "npc-class",
        teamDefault: "party",
        classSpec: { classId: "paladin", raceId: "human", level: 16 },
      });
      creatureId = creature.id;
    });

    afterAll(() => {
      if (tempStorageDir) rmSync(tempStorageDir, { recursive: true, force: true });
    });

    it("protege rotas anônimas, impede vazamento de segredos/fichas/retratos para jogador e isola campanhas", async () => {
      // 1. Anônimo -> 401
      const anonRes = await npcsRoute.GET(req(`/api/mesa/${campaignAId}/npcs`), {
        params: Promise.resolve({ campaignId: campaignAId }),
      });
      expect(anonRes.status).toBe(401);

      // 2. Upload de retrato como jogador -> 403
      const pngBytes = await makeValidPngBytes(512, 512);
      const playerForm = new FormData();
      playerForm.append(
        "file",
        new File([Buffer.from(pngBytes)], "caelum.png", { type: "image/png" }),
      );
      playerForm.append("kind", "npc-portrait");
      const playerUpload = await assetsRoute.POST(
        req(`/api/mesa/${campaignAId}/assets`, {
          method: "POST",
          cookie: playerCookie,
          body: playerForm,
        }),
        { params: Promise.resolve({ campaignId: campaignAId }) },
      );
      expect(playerUpload.status).toBe(403);

      // 3. Upload de retrato como GM -> 200
      const gmForm = new FormData();
      gmForm.append(
        "file",
        new File([Buffer.from(pngBytes)], "caelum.png", { type: "image/png" }),
      );
      gmForm.append("kind", "npc-portrait");
      gmForm.append("visibility", "gm-secret");
      const gmUpload = await assetsRoute.POST(
        req(`/api/mesa/${campaignAId}/assets`, {
          method: "POST",
          cookie: gmCookie,
          body: gmForm,
        }),
        { params: Promise.resolve({ campaignId: campaignAId }) },
      );
      expect(gmUpload.status).toBe(200);
      const portraitAsset = (await gmUpload.json()) as { id: string; url: string };

      // 4. Upload de retrato em Campanha B (outsider) -> cross-campaign bind deve falhar com 404
      const campBForm = new FormData();
      campBForm.append(
        "file",
        new File([Buffer.from(pngBytes)], "outro.png", { type: "image/png" }),
      );
      campBForm.append("kind", "npc-portrait");
      const campBUpload = await assetsRoute.POST(
        req(`/api/mesa/${campaignBId}/assets`, {
          method: "POST",
          cookie: outsiderCookie,
          body: campBForm,
        }),
        { params: Promise.resolve({ campaignId: campaignBId }) },
      );
      expect(campBUpload.status).toBe(200);
      const foreignAsset = (await campBUpload.json()) as { id: string };

      const crossAssetCreate = await npcsRoute.POST(
        req(`/api/mesa/${campaignAId}/npcs`, {
          method: "POST",
          cookie: gmCookie,
          json: {
            name: "Tentativa Cruzada",
            portraitAssetId: foreignAsset.id,
          },
        }),
        { params: Promise.resolve({ campaignId: campaignAId }) },
      );
      expect(crossAssetCreate.status).toBe(404);

      // 5. Cria NPC secreto com retrato + ficha + segredos
      const secretNpcRes = await npcsRoute.POST(
        req(`/api/mesa/${campaignAId}/npcs`, {
          method: "POST",
          cookie: gmCookie,
          json: {
            name: "Caelum Dravaryn",
            titleRole: "Escudo de Eldranor",
            faction: "Elandor",
            locationId: secretLocationId,
            creatureId,
            portraitAssetId: portraitAsset.id,
            attitude: "ally",
            status: "alive",
            visibility: "gm-secret",
            publicDescription: "Paladino restaurado.",
            secrets: "SEGREDO_TOTAL_CAELUM",
            goals: "OBJETIVO_SECRETO_CAELUM",
            inventoryNotes: "INVENTARIO_NARRATIVO_CAELUM",
          },
        }),
        { params: Promise.resolve({ campaignId: campaignAId }) },
      );
      expect(secretNpcRes.status).toBe(200);
      const secretNpc = (await secretNpcRes.json()) as GmNpc;
      expect(secretNpc.portraitAssetId).toBe(portraitAsset.id);
      expect(secretNpc.portraitThumbUrl).toContain("?variant=thumb");

      // GM consegue baixar original e miniatura WebP
      const gmThumbRes = await assetFileRoute.GET(
        req(`/api/mesa/${campaignAId}/assets/${portraitAsset.id}/file?variant=thumb`, {
          cookie: gmCookie,
        }),
        {
          params: Promise.resolve({
            campaignId: campaignAId,
            assetId: portraitAsset.id,
          }),
        },
      );
      expect(gmThumbRes.status).toBe(200);
      expect(gmThumbRes.headers.get("content-type")).toBe("image/webp");
      expect(gmThumbRes.headers.get("cache-control")).toBe("private, no-store");

      // Jogador NÃO vê NPC secreto na lista, nem por GET direto, nem baixa o arquivo de retrato
      const playerListHidden = await npcsRoute.GET(
        req(`/api/mesa/${campaignAId}/npcs`, { cookie: playerCookie }),
        { params: Promise.resolve({ campaignId: campaignAId }) },
      );
      expect(playerListHidden.status).toBe(200);
      expect((await playerListHidden.json()) as GmNpc[]).toHaveLength(0);

      const playerDirectHidden = await npcIdRoute.GET(
        req(`/api/mesa/${campaignAId}/npcs/${secretNpc.id}`, { cookie: playerCookie }),
        { params: Promise.resolve({ campaignId: campaignAId, npcId: secretNpc.id }) },
      );
      expect(playerDirectHidden.status).toBe(404);

      const playerHiddenFile = await assetFileRoute.GET(
        req(`/api/mesa/${campaignAId}/assets/${portraitAsset.id}/file`, {
          cookie: playerCookie,
        }),
        {
          params: Promise.resolve({
            campaignId: campaignAId,
            assetId: portraitAsset.id,
          }),
        },
      );
      expect(playerHiddenFile.status).toBe(404);

      // 6. GM revela NPC como "public" (ainda com local secreto, ficha, segredos, objetivos e notas)
      const revealRes = await npcIdRoute.PATCH(
        req(`/api/mesa/${campaignAId}/npcs/${secretNpc.id}`, {
          method: "PATCH",
          cookie: gmCookie,
          json: {
            visibility: "public",
            expectedRevision: secretNpc.revision,
          },
        }),
        { params: Promise.resolve({ campaignId: campaignAId, npcId: secretNpc.id }) },
      );
      expect(revealRes.status).toBe(200);
      const revealed = (await revealRes.json()) as GmNpc;
      expect(revealed.revision).toBe(secretNpc.revision + 1);

      // Optimistic lock: revisão obsoleta retorna 409
      const stalePatch = await npcIdRoute.PATCH(
        req(`/api/mesa/${campaignAId}/npcs/${secretNpc.id}`, {
          method: "PATCH",
          cookie: gmCookie,
          json: {
            titleRole: "Desatualizado",
            expectedRevision: secretNpc.revision,
          },
        }),
        { params: Promise.resolve({ campaignId: campaignAId, npcId: secretNpc.id }) },
      );
      expect(stalePatch.status).toBe(409);

      // Jogador agora vê apenas nome, título, retrato autorizado e descrição pública — ZERO segredos, ficha ou local secreto
      const playerPublicGet = await npcIdRoute.GET(
        req(`/api/mesa/${campaignAId}/npcs/${secretNpc.id}`, { cookie: playerCookie }),
        { params: Promise.resolve({ campaignId: campaignAId, npcId: secretNpc.id }) },
      );
      expect(playerPublicGet.status).toBe(200);
      const playerNpc = (await playerPublicGet.json()) as GmNpc;
      const rawJson = JSON.stringify(playerNpc);
      expect(playerNpc.name).toBe("Caelum Dravaryn");
      expect(playerNpc.publicDescription).toBe("Paladino restaurado.");
      expect(playerNpc.creatureId).toBeNull();
      expect(playerNpc.locationId).toBeNull(); // local secreto não vaza!
      expect(playerNpc.faction).toBe("");
      expect(playerNpc.attitude).toBe("unknown");
      expect(playerNpc.status).toBe("unknown");
      expect(rawJson).not.toContain("SEGREDO_TOTAL_CAELUM");
      expect(rawJson).not.toContain("OBJETIVO_SECRETO_CAELUM");
      expect(rawJson).not.toContain("INVENTARIO_NARRATIVO_CAELUM");
      expect(rawJson).not.toContain(creatureId);
      expect(rawJson).not.toContain("Elandor");

      // Jogador consegue acessar o retrato autorizado do NPC público
      const playerPublicFile = await assetFileRoute.GET(
        req(`/api/mesa/${campaignAId}/assets/${portraitAsset.id}/file`, {
          cookie: playerCookie,
        }),
        {
          params: Promise.resolve({
            campaignId: campaignAId,
            assetId: portraitAsset.id,
          }),
        },
      );
      expect(playerPublicFile.status).toBe(200);

      // Estranho de outra campanha continua bloqueado (404)
      const outsiderNpcGet = await npcIdRoute.GET(
        req(`/api/mesa/${campaignAId}/npcs/${secretNpc.id}`, { cookie: outsiderCookie }),
        { params: Promise.resolve({ campaignId: campaignAId, npcId: secretNpc.id }) },
      );
      expect(outsiderNpcGet.status).toBe(404);

      const outsiderFileGet = await assetFileRoute.GET(
        req(`/api/mesa/${campaignAId}/assets/${portraitAsset.id}/file`, {
          cookie: outsiderCookie,
        }),
        {
          params: Promise.resolve({
            campaignId: campaignAId,
            assetId: portraitAsset.id,
          }),
        },
      );
      expect(outsiderFileGet.status).toBe(404);

      // 7. Ao arquivar ou re-ocultar o NPC, o retrato volta imediatamente a 404 para o jogador
      const archiveRes = await npcIdRoute.DELETE(
        req(`/api/mesa/${campaignAId}/npcs/${secretNpc.id}`, {
          method: "DELETE",
          cookie: gmCookie,
        }),
        { params: Promise.resolve({ campaignId: campaignAId, npcId: secretNpc.id }) },
      );
      expect(archiveRes.status).toBe(200);

      const playerFileAfterArchive = await assetFileRoute.GET(
        req(`/api/mesa/${campaignAId}/assets/${portraitAsset.id}/file`, {
          cookie: playerCookie,
        }),
        {
          params: Promise.resolve({
            campaignId: campaignAId,
            assetId: portraitAsset.id,
          }),
        },
      );
      expect(playerFileAfterArchive.status).toBe(404);

      // 8. NPC legado sem retrato nem ficha continua funcionando normalmente
      const legacyNpcRes = await npcsRoute.POST(
        req(`/api/mesa/${campaignAId}/npcs`, {
          method: "POST",
          cookie: gmCookie,
          json: {
            name: "Capitão Dário",
            titleRole: "Capitão da guarda",
            locationId: publicLocationId,
            visibility: "public",
            publicDescription: "Veterano da guarda.",
          },
        }),
        { params: Promise.resolve({ campaignId: campaignAId }) },
      );
      expect(legacyNpcRes.status).toBe(200);
      const legacyNpc = (await legacyNpcRes.json()) as GmNpc;
      expect(legacyNpc.portraitAssetId).toBeNull();
      expect(legacyNpc.portraitUrl).toBeNull();
      expect(legacyNpc.creatureId).toBeNull();
    });
  },
);
