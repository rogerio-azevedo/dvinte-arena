import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type {
  GmWorldMapDetail,
  GmWorldMapJourneyEvent,
  GmWorldMapPartyState,
  GmWorldMapPayload,
  GmWorldMapPin,
  GmWorldMapRoute,
} from "@/lib/game/gm-campaign/world-map";

const TEST_DB_URL = process.env.WORLD_MAP_QA_DATABASE_URL?.trim();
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

function makeSyntheticPng(width: number, height: number): Uint8Array {
  const buf = new Uint8Array(32);
  buf.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  buf.set([0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52], 8);
  const dv = new DataView(buf.buffer);
  dv.setUint32(16, width, false);
  dv.setUint32(20, height, false);
  return buf;
}

describe.skipIf(!HAS_QA_DB)(
  "World Map API + Postgres descartável (ACL, publicação/revogação, versões, pins, optimistic lock e isolamento multi-campanha)",
  () => {
    const ORIGIN = "http://localhost:3000";
    const GM_EMAIL = `gm.world.${randomUUID().slice(0, 8)}@dvinte.local`;
    const PLAYER_EMAIL = `player.world.${randomUUID().slice(0, 8)}@dvinte.local`;
    const PLAYER_B_EMAIL = `playerb.world.${randomUUID().slice(0, 8)}@dvinte.local`;
    const OUTSIDER_EMAIL = `outsider.world.${randomUUID().slice(0, 8)}@dvinte.local`;
    const PASS = "WorldMapQa!2026";

    let tempStorageDir = "";
    let authRoutes: typeof import("@/app/api/auth/[...all]/route");
    let worldMapRoute: typeof import("@/app/api/mesa/[campaignId]/world-map/route");
    let pinsRoute: typeof import("@/app/api/mesa/[campaignId]/world-map/pins/route");
    let pinIdRoute: typeof import("@/app/api/mesa/[campaignId]/world-map/pins/[pinId]/route");
    let pinRevealRoute: typeof import("@/app/api/mesa/[campaignId]/world-map/pins/[pinId]/reveal/route");
    let routesRoute: typeof import("@/app/api/mesa/[campaignId]/world-map/routes/route");
    let routeIdRoute: typeof import("@/app/api/mesa/[campaignId]/world-map/routes/[routeId]/route");
    let partyRoute: typeof import("@/app/api/mesa/[campaignId]/world-map/party/route");
    let journeyRoute: typeof import("@/app/api/mesa/[campaignId]/world-map/journey/route");
    let journeyIdRoute: typeof import("@/app/api/mesa/[campaignId]/world-map/journey/[eventId]/route");
    let importRoute: typeof import("@/app/api/mesa/[campaignId]/world-map/import-locations/route");
    let assetsRoute: typeof import("@/app/api/mesa/[campaignId]/assets/route");
    let assetFileRoute: typeof import("@/app/api/mesa/[campaignId]/assets/[assetId]/file/route");
    let gmStore: typeof import("@/lib/server/gm-campaign/store");
    let organizerStore: typeof import("@/lib/server/gm-campaign/organizer-store");
    let mapStore: typeof import("@/lib/server/gm-campaign/map-store");

    let gmUserId = "";
    let gmCookie = "";
    let playerUserId = "";
    let playerCookie = "";
    let playerBUserId = "";
    let playerBCookie = "";
    let outsiderCookie = "";

    let campaignAId = "";
    let campaignBId = "";
    let emptyCampaignId = "";

    let publicLocationId = "";
    let secretLocationId = "";
    let otherCampaignLocationId = "";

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
        throw new Error("WORLD_MAP_QA_DATABASE_URL precisa apontar para Postgres loopback local.");
      }
      tempStorageDir = mkdtempSync(path.join(os.tmpdir(), "dvinte-world-assets-"));
      process.env.DATABASE_URL = TEST_DB_URL;
      process.env.BETTER_AUTH_URL = ORIGIN;
      process.env.BETTER_AUTH_SECRET =
        process.env.BETTER_AUTH_SECRET || "qa-world-map-secret-at-least-32-chars-long-2026";
      process.env.GM_CAMPAIGN_ENABLED = "true";
      process.env.GM_LOCAL_ASSET_STORAGE_DIR = tempStorageDir;
      delete process.env.R2_ACCOUNT_ID;

      authRoutes = await import("@/app/api/auth/[...all]/route");
      worldMapRoute = await import("@/app/api/mesa/[campaignId]/world-map/route");
      pinsRoute = await import("@/app/api/mesa/[campaignId]/world-map/pins/route");
      pinIdRoute = await import("@/app/api/mesa/[campaignId]/world-map/pins/[pinId]/route");
      pinRevealRoute = await import(
        "@/app/api/mesa/[campaignId]/world-map/pins/[pinId]/reveal/route"
      );
      routesRoute = await import("@/app/api/mesa/[campaignId]/world-map/routes/route");
      routeIdRoute = await import(
        "@/app/api/mesa/[campaignId]/world-map/routes/[routeId]/route"
      );
      partyRoute = await import("@/app/api/mesa/[campaignId]/world-map/party/route");
      journeyRoute = await import("@/app/api/mesa/[campaignId]/world-map/journey/route");
      journeyIdRoute = await import(
        "@/app/api/mesa/[campaignId]/world-map/journey/[eventId]/route"
      );
      importRoute = await import(
        "@/app/api/mesa/[campaignId]/world-map/import-locations/route"
      );
      assetsRoute = await import("@/app/api/mesa/[campaignId]/assets/route");
      assetFileRoute = await import(
        "@/app/api/mesa/[campaignId]/assets/[assetId]/file/route"
      );
      gmStore = await import("@/lib/server/gm-campaign/store");
      organizerStore = await import("@/lib/server/gm-campaign/organizer-store");
      mapStore = await import("@/lib/server/gm-campaign/map-store");

      async function signUp(name: string, email: string) {
        const res = await authRoutes.POST(
          new Request(`${ORIGIN}/api/auth/sign-up/email`, {
            method: "POST",
            headers: { "content-type": "application/json", origin: ORIGIN },
            body: JSON.stringify({ name, email, password: PASS }),
          }),
        );
        expect(res.status).toBe(200);
        const body = (await res.json()) as { user: { id: string } };
        return { id: body.user.id, cookie: extractCookies(res) };
      }

      const gm = await signUp("Mestre Atlas", GM_EMAIL);
      gmUserId = gm.id;
      gmCookie = gm.cookie;

      const player = await signUp("Jogador Atlas", PLAYER_EMAIL);
      playerUserId = player.id;
      playerCookie = player.cookie;

      const playerB = await signUp("Jogador B Atlas", PLAYER_B_EMAIL);
      playerBUserId = playerB.id;
      playerBCookie = playerB.cookie;

      const outsider = await signUp("Estranho", OUTSIDER_EMAIL);
      outsiderCookie = outsider.cookie;

      // Campanha A (principal) com GM + Player A + Player B
      const campA = await gmStore.createGmCampaign(gmUserId, {
        title: "Campanha A · Atlas QA",
        description: "Fixture principal",
        alias: "Mestre",
      });
      campaignAId = campA.id;
      const invA = await gmStore.createGmInvite(gmUserId, campaignAId, {
        expiresInHours: 24,
        maxUses: 4,
      });
      await gmStore.acceptGmInvite(playerUserId, "Jogador Atlas", invA.token, {
        alias: "Kael",
        quickClassId: "fighter",
        quickLevel: 3,
        quickName: "Kael",
      });
      await gmStore.acceptGmInvite(playerBUserId, "Jogador B Atlas", invA.token, {
        alias: "Lyra",
        quickClassId: "wizard",
        quickLevel: 3,
        quickName: "Lyra",
      });

      // Campanha B (isolamento cross-tenant)
      const campB = await gmStore.createGmCampaign(gmUserId, {
        title: "Campanha B · Isolada",
        description: "Não deve receber mutações da Campanha A",
        alias: "Mestre",
      });
      campaignBId = campB.id;

      // Campanha vazia (sem atlas)
      const campEmpty = await gmStore.createGmCampaign(gmUserId, {
        title: "Campanha Sem Atlas",
        description: "",
        alias: "Mestre",
      });
      emptyCampaignId = campEmpty.id;

      const pubLoc = await organizerStore.createCampaignLocation(gmUserId, campaignAId, {
        name: "Thalenor",
        kind: "settlement",
        visibility: "public",
        publicDescription: "Cidade murada no norte.",
        privateNotes: "SEGREDO_DE_THALENOR",
        tags: [],
      });
      publicLocationId = pubLoc.id;

      const secLoc = await organizerStore.createCampaignLocation(gmUserId, campaignAId, {
        name: "Câmara Proibida",
        kind: "dungeon",
        visibility: "gm-secret",
        publicDescription: "Local secreto",
        privateNotes: "SEGREDO_CAMARA",
        tags: [],
      });
      secretLocationId = secLoc.id;

      const otherLoc = await organizerStore.createCampaignLocation(gmUserId, campaignBId, {
        name: "Local de Outra Campanha",
        kind: "settlement",
        visibility: "public",
        publicDescription: "",
        tags: [],
      });
      otherCampaignLocationId = otherLoc.id;
    });

    afterAll(() => {
      if (tempStorageDir) {
        rmSync(tempStorageDir, { recursive: true, force: true });
      }
      delete process.env.GM_LOCAL_ASSET_STORAGE_DIR;
    });

    it("impõe 401 anônimo, 403 não membro, 403 edição por jogador e estado vazio sem atlas", async () => {
      // 401 anônimo
      const anonRes = await worldMapRoute.GET(req(`/api/mesa/${campaignAId}/world-map`), {
        params: Promise.resolve({ campaignId: campaignAId }),
      });
      expect(anonRes.status).toBe(401);

      // 403 não membro
      const outsiderRes = await worldMapRoute.GET(
        req(`/api/mesa/${campaignAId}/world-map`, { cookie: outsiderCookie }),
        { params: Promise.resolve({ campaignId: campaignAId }) },
      );
      expect(outsiderRes.status).toBe(403);

      // Campanha sem atlas funciona sem forçar conteúdo de Elathar
      const emptyRes = await worldMapRoute.GET(
        req(`/api/mesa/${emptyCampaignId}/world-map`, { cookie: gmCookie }),
        { params: Promise.resolve({ campaignId: emptyCampaignId }) },
      );
      expect(emptyRes.status).toBe(200);
      const emptyPayload = (await emptyRes.json()) as GmWorldMapPayload;
      expect(emptyPayload.activeMap).toBeNull();
      expect(emptyPayload.versions).toHaveLength(0);

      // Jogador não pode criar atlas (403)
      const playerCreate = await worldMapRoute.POST(
        req(`/api/mesa/${campaignAId}/world-map`, {
          method: "POST",
          cookie: playerCookie,
          json: { mode: "pilot-elathar", name: "Invasão" },
        }),
        { params: Promise.resolve({ campaignId: campaignAId }) },
      );
      expect(playerCreate.status).toBe(403);
    });

    it("valida upload, rascunho privado, pins, optimistic locking, publicação/revogação, troca de versão e importação isolada", async () => {
      // 1) Upload de imagem world-map (rejeita SVG, aceita PNG)
      const badForm = new FormData();
      badForm.append(
        "file",
        new File(['<svg><script>x</script></svg>'], "evil.svg", { type: "image/svg+xml" }),
      );
      badForm.append("kind", "world-map");
      const badUpload = await assetsRoute.POST(
        req(`/api/mesa/${campaignAId}/assets`, {
          method: "POST",
          cookie: gmCookie,
          body: badForm,
        }),
        { params: Promise.resolve({ campaignId: campaignAId }) },
      );
      expect(badUpload.status).toBe(400);

      const pngBytes = makeSyntheticPng(1920, 1080);
      const okForm = new FormData();
      okForm.append(
        "file",
        new File([Buffer.from(pngBytes)], "atlas-v1.png", { type: "image/png" }),
      );
      okForm.append("kind", "world-map");
      const uploadV1 = await assetsRoute.POST(
        req(`/api/mesa/${campaignAId}/assets`, {
          method: "POST",
          cookie: gmCookie,
          body: okForm,
        }),
        { params: Promise.resolve({ campaignId: campaignAId }) },
      );
      expect(uploadV1.status).toBe(200);
      const assetV1 = (await uploadV1.json()) as {
        id: string;
        visibility: string;
        detectedDimensions: { width: number; height: number };
      };
      expect(assetV1.visibility).toBe("gm-secret");
      expect(assetV1.detectedDimensions).toEqual({ width: 1920, height: 1080 });

      // 2) Cria versão v1 em rascunho (nunca auto-publica!)
      const createV1 = await worldMapRoute.POST(
        req(`/api/mesa/${campaignAId}/world-map`, {
          method: "POST",
          cookie: gmCookie,
          json: { mode: "asset", name: "Atlas v1", assetId: assetV1.id },
        }),
        { params: Promise.resolve({ campaignId: campaignAId }) },
      );
      expect(createV1.status).toBe(200);
      const v1 = (await createV1.json()) as GmWorldMapDetail;
      expect(v1.status).toBe("draft");
      expect(v1.version).toBe(1);
      expect(v1.imageWidth).toBe(1920);
      expect(v1.imageHeight).toBe(1080);

      // Jogador NÃO vê rascunho nem consegue baixar o asset privado (404)!
      const playerDraftGet = await worldMapRoute.GET(
        req(`/api/mesa/${campaignAId}/world-map`, { cookie: playerCookie }),
        { params: Promise.resolve({ campaignId: campaignAId }) },
      );
      expect(playerDraftGet.status).toBe(200);
      const playerDraftData = (await playerDraftGet.json()) as GmWorldMapPayload;
      expect(playerDraftData.activeMap).toBeNull();
      expect(playerDraftData.versions).toHaveLength(0);
      expect(playerDraftData.availableAssets).toHaveLength(0);

      const playerPrivateFile = await assetFileRoute.GET(
        req(`/api/mesa/${campaignAId}/assets/${assetV1.id}/file`, { cookie: playerCookie }),
        { params: Promise.resolve({ campaignId: campaignAId, assetId: assetV1.id }) },
      );
      expect(playerPrivateFile.status).toBe(404);

      // 3) Rejeita coordenadas inválidas e cross-tenant locationId
      const badCoordPin = await pinsRoute.POST(
        req(`/api/mesa/${campaignAId}/world-map/pins`, {
          method: "POST",
          cookie: gmCookie,
          json: { worldMapId: v1.id, x: 1.4, y: 0.5 },
        }),
        { params: Promise.resolve({ campaignId: campaignAId }) },
      );
      expect(badCoordPin.status).toBe(400);

      const crossTenantPin = await pinsRoute.POST(
        req(`/api/mesa/${campaignAId}/world-map/pins`, {
          method: "POST",
          cookie: gmCookie,
          json: {
            worldMapId: v1.id,
            x: 0.5,
            y: 0.5,
            locationId: otherCampaignLocationId,
          },
        }),
        { params: Promise.resolve({ campaignId: campaignAId }) },
      );
      expect(crossTenantPin.status).toBe(404);

      // 4) Adiciona 3 pins: 1 público (Thalenor), 1 secreto, 1 público em local secreto
      const pinPubRes = await pinsRoute.POST(
        req(`/api/mesa/${campaignAId}/world-map/pins`, {
          method: "POST",
          cookie: gmCookie,
          json: {
            worldMapId: v1.id,
            x: 0.16,
            y: 0.32,
            locationId: publicLocationId,
            pinStyle: "city",
            visibility: "public",
            notes: "SEGREDO_PIN_PUBLICO",
          },
        }),
        { params: Promise.resolve({ campaignId: campaignAId }) },
      );
      expect(pinPubRes.status).toBe(200);
      const { pin: pinPub } = (await pinPubRes.json()) as { pin: GmWorldMapPin };

      const pinSecRes = await pinsRoute.POST(
        req(`/api/mesa/${campaignAId}/world-map/pins`, {
          method: "POST",
          cookie: gmCookie,
          json: {
            worldMapId: v1.id,
            x: 0.4,
            y: 0.23,
            labelOverride: "Forja Secreta",
            pinStyle: "secret",
            visibility: "gm-secret",
            notes: "SEGREDO_DA_FORJA",
          },
        }),
        { params: Promise.resolve({ campaignId: campaignAId }) },
      );
      expect(pinSecRes.status).toBe(200);

      const pinLeakTestRes = await pinsRoute.POST(
        req(`/api/mesa/${campaignAId}/world-map/pins`, {
          method: "POST",
          cookie: gmCookie,
          json: {
            worldMapId: v1.id,
            x: 0.76,
            y: 0.22,
            locationId: secretLocationId,
            pinStyle: "ruin",
            visibility: "public",
          },
        }),
        { params: Promise.resolve({ campaignId: campaignAId }) },
      );
      expect(pinLeakTestRes.status).toBe(200);

      // 5) Move pin + testa optimistic concurrency (409 em revisão obsoleta)
      const movedPinRes = await pinIdRoute.PATCH(
        req(`/api/mesa/${campaignAId}/world-map/pins/${pinPub.id}`, {
          method: "PATCH",
          cookie: gmCookie,
          json: { expectedRevision: 1, x: 0.2, y: 0.35 },
        }),
        { params: Promise.resolve({ campaignId: campaignAId, pinId: pinPub.id }) },
      );
      expect(movedPinRes.status).toBe(200);
      const movedPin = (await movedPinRes.json()) as GmWorldMapPin;
      expect(movedPin.x).toBe(0.2);
      expect(movedPin.revision).toBe(2);

      const staleMoveRes = await pinIdRoute.PATCH(
        req(`/api/mesa/${campaignAId}/world-map/pins/${pinPub.id}`, {
          method: "PATCH",
          cookie: gmCookie,
          json: { expectedRevision: 1, x: 0.8, y: 0.8 },
        }),
        { params: Promise.resolve({ campaignId: campaignAId, pinId: pinPub.id }) },
      );
      expect(staleMoveRes.status).toBe(409);

      // Jogador não pode mover pin (403)
      const playerMovePin = await pinIdRoute.PATCH(
        req(`/api/mesa/${campaignAId}/world-map/pins/${pinPub.id}`, {
          method: "PATCH",
          cookie: playerCookie,
          json: { expectedRevision: 2, x: 0.1, y: 0.1 },
        }),
        { params: Promise.resolve({ campaignId: campaignAId, pinId: pinPub.id }) },
      );
      expect(playerMovePin.status).toBe(403);

      // 6) Publicação explícita da v1
      const pubRes = await worldMapRoute.PATCH(
        req(`/api/mesa/${campaignAId}/world-map`, {
          method: "PATCH",
          cookie: gmCookie,
          json: { worldMapId: v1.id, expectedRevision: 1, action: "publish" },
        }),
        { params: Promise.resolve({ campaignId: campaignAId }) },
      );
      expect(pubRes.status).toBe(200);
      const v1Pub = (await pubRes.json()) as GmWorldMapDetail;
      expect(v1Pub.status).toBe("published");
      expect(v1Pub.revision).toBe(2);

      // Jogador agora recebe SOMENTE o atlas publicado + 1 pin público autorizado, sem segredos no payload!
      const playerPubGet = await worldMapRoute.GET(
        req(`/api/mesa/${campaignAId}/world-map`, { cookie: playerCookie }),
        { params: Promise.resolve({ campaignId: campaignAId }) },
      );
      expect(playerPubGet.status).toBe(200);
      const rawText = await playerPubGet.text();
      expect(rawText).not.toContain("SEGREDO_PIN_PUBLICO");
      expect(rawText).not.toContain("SEGREDO_DA_FORJA");
      expect(rawText).not.toContain("SEGREDO_DE_THALENOR");
      expect(rawText).not.toContain("Forja Secreta");
      expect(rawText).not.toContain("Câmara Proibida");

      const playerPubData = JSON.parse(rawText) as GmWorldMapPayload;
      expect(playerPubData.activeMap?.id).toBe(v1.id);
      expect(playerPubData.activeMap?.pins).toHaveLength(1);
      expect(playerPubData.activeMap?.pins[0]?.id).toBe(pinPub.id);

      // Asset publicado agora acessível ao jogador (200)
      const playerPubFile = await assetFileRoute.GET(
        req(`/api/mesa/${campaignAId}/assets/${assetV1.id}/file`, { cookie: playerCookie }),
        { params: Promise.resolve({ campaignId: campaignAId, assetId: assetV1.id }) },
      );
      expect(playerPubFile.status).toBe(200);

      // 7) Cria v2 em rascunho (ex.: outra arte) — v1 continua publicada para jogadores e v2 nasce com 0 pins!
      const pngV2Bytes = makeSyntheticPng(2560, 1440);
      const formV2 = new FormData();
      formV2.append(
        "file",
        new File([Buffer.from(pngV2Bytes)], "atlas-v2.png", { type: "image/png" }),
      );
      formV2.append("kind", "world-map");
      const uploadV2 = await assetsRoute.POST(
        req(`/api/mesa/${campaignAId}/assets`, {
          method: "POST",
          cookie: gmCookie,
          body: formV2,
        }),
        { params: Promise.resolve({ campaignId: campaignAId }) },
      );
      const assetV2 = (await uploadV2.json()) as { id: string };

      const createV2 = await worldMapRoute.POST(
        req(`/api/mesa/${campaignAId}/world-map`, {
          method: "POST",
          cookie: gmCookie,
          json: { mode: "asset", name: "Atlas v2", assetId: assetV2.id },
        }),
        { params: Promise.resolve({ campaignId: campaignAId }) },
      );
      expect(createV2.status).toBe(200);
      const v2 = (await createV2.json()) as GmWorldMapDetail;
      expect(v2.version).toBe(2);
      expect(v2.status).toBe("draft");
      expect(v2.pins).toHaveLength(0);

      // Não permite swap-asset direto na v1 publicada (400)
      const illegalSwap = await worldMapRoute.PATCH(
        req(`/api/mesa/${campaignAId}/world-map`, {
          method: "PATCH",
          cookie: gmCookie,
          json: {
            worldMapId: v1.id,
            expectedRevision: v1Pub.revision,
            action: "swap-asset",
            assetId: assetV2.id,
          },
        }),
        { params: Promise.resolve({ campaignId: campaignAId }) },
      );
      expect(illegalSwap.status).toBe(400);

      // 8) Importação em rascunho dos 18 locais em v2 com prévia de duplicatas (Thalenor já existe!)
      const previewRes = await importRoute.POST(
        req(`/api/mesa/${campaignAId}/world-map/import-locations`, {
          method: "POST",
          cookie: gmCookie,
          json: { mode: "preview", worldMapId: v2.id, preset: "elathar-initial-18" },
        }),
        { params: Promise.resolve({ campaignId: campaignAId }) },
      );
      expect(previewRes.status).toBe(200);
      const previewData = (await previewRes.json()) as {
        preview: {
          items: Array<{
            tempId: string;
            name: string;
            kind: string;
            pinStyle: string;
            x: number;
            y: number;
            matchStatus: string;
            existingLocationId: string | null;
            suggestedResolution: string;
          }>;
        };
      };
      expect(previewData.preview.items).toHaveLength(18);
      const thalenorPreview = previewData.preview.items.find((i) => i.name === "Thalenor");
      expect(thalenorPreview?.matchStatus).toBe("existing_location");
      expect(thalenorPreview?.existingLocationId).toBe(publicLocationId);

      const commitRes = await importRoute.POST(
        req(`/api/mesa/${campaignAId}/world-map/import-locations`, {
          method: "POST",
          cookie: gmCookie,
          json: {
            mode: "commit",
            worldMapId: v2.id,
            items: previewData.preview.items.slice(0, 3).map((i) => ({
              tempId: i.tempId,
              name: i.name,
              kind: i.kind,
              pinStyle: i.pinStyle,
              x: i.x,
              y: i.y,
              resolution: i.suggestedResolution,
              existingLocationId: i.existingLocationId,
            })),
          },
        }),
        { params: Promise.resolve({ campaignId: campaignAId }) },
      );
      expect(commitRes.status).toBe(200);
      const commitBody = (await commitRes.json()) as {
        createdLocationsCount: number;
        linkedLocationsCount: number;
        createdPinsCount: number;
      };
      expect(commitBody.createdPinsCount).toBe(3);
      expect(commitBody.linkedLocationsCount).toBe(1);
      expect(commitBody.createdLocationsCount).toBe(2);

      // Campanha B segue 100% intacta sem nenhum atlas nem locais extras!
      const campBGet = await worldMapRoute.GET(
        req(`/api/mesa/${campaignBId}/world-map`, { cookie: gmCookie }),
        { params: Promise.resolve({ campaignId: campaignBId }) },
      );
      const campBData = (await campBGet.json()) as GmWorldMapPayload;
      expect(campBData.activeMap).toBeNull();
      expect(campBData.locations).toHaveLength(1);

      // 9) Revogação de publicação da v1 oculta imediatamente o mapa e o asset do jogador
      const unpubRes = await worldMapRoute.PATCH(
        req(`/api/mesa/${campaignAId}/world-map`, {
          method: "PATCH",
          cookie: gmCookie,
          json: {
            worldMapId: v1.id,
            expectedRevision: v1Pub.revision,
            action: "unpublish",
          },
        }),
        { params: Promise.resolve({ campaignId: campaignAId }) },
      );
      expect(unpubRes.status).toBe(200);

      const playerAfterRevoke = await worldMapRoute.GET(
        req(`/api/mesa/${campaignAId}/world-map`, { cookie: playerCookie }),
        { params: Promise.resolve({ campaignId: campaignAId }) },
      );
      expect(((await playerAfterRevoke.json()) as GmWorldMapPayload).activeMap).toBeNull();

      const playerFileAfterRevoke = await assetFileRoute.GET(
        req(`/api/mesa/${campaignAId}/assets/${assetV1.id}/file`, { cookie: playerCookie }),
        { params: Promise.resolve({ campaignId: campaignAId, assetId: assetV1.id }) },
      );
      expect(playerFileAfterRevoke.status).toBe(404);
    });

    it("Fatia 2: valida revelação por grupo/membro, névoa, capítulos/imagens/mapa tático permitido, rotas, marcador do grupo, timeline e isolamento ACL", async () => {
      // Cria capítulos (1 público, 1 secreto), imagens (1 pública, 1 secreta) e mapa tático publicado
      const pubChapter = await organizerStore.createCampaignChapter(gmUserId, campaignAId, {
        chapterNumber: 1,
        title: "A Estrada para Neruun",
        status: "in_progress",
        visibility: "public",
        objective: "Chegar ao Pântano de Neruun em 3 dias",
        publicNotes: "Partindo de Lotharan",
        privateNotes: "SEGREDO_CAPITULO_PUB",
        approxDateLabel: "Outono",
        recap: "",
        completedObjectives: [],
        branches: [],
        hooks: [],
        linkedEncounterIds: [],
      });
      const secChapter = await organizerStore.createCampaignChapter(gmUserId, campaignAId, {
        chapterNumber: 2,
        title: "Segredo dos Elandor",
        status: "not_started",
        visibility: "gm-secret",
        objective: "Confidencial",
        publicNotes: "",
        privateNotes: "SEGREDO_CAPITULO_OCULTO",
        approxDateLabel: "",
        recap: "",
        completedObjectives: [],
        branches: [],
        hooks: [],
        linkedEncounterIds: [],
      });

      const pubTactical = await mapStore.createCampaignMap(gmUserId, campaignAId, {
        mode: "blank",
        title: "Ponte de Lotharan",
        description: "Mapa tático permitido",
        category: "town",
        tags: [],
      });
      await mapStore.publishCampaignMap(gmUserId, campaignAId, pubTactical.id);

      const draftTactical = await mapStore.createCampaignMap(gmUserId, campaignAId, {
        mode: "blank",
        title: "Masmorra Secreta Rascunho",
        description: "",
        category: "dungeon",
        tags: [],
      });

      // Sobe imagem de atlas + 1 handout público + 1 handout privado
      const makeUpload = async (name: string, kind: string, visibility: string) => {
        const f = new FormData();
        f.append(
          "file",
          new File([Buffer.from(makeSyntheticPng(1920, 1080))], name, { type: "image/png" }),
        );
        f.append("kind", kind);
        f.append("visibility", visibility);
        const r = await assetsRoute.POST(
          req(`/api/mesa/${campaignAId}/assets`, { method: "POST", cookie: gmCookie, body: f }),
          { params: Promise.resolve({ campaignId: campaignAId }) },
        );
        expect(r.status).toBe(200);
        return (await r.json()) as { id: string };
      };

      const atlasAsset = await makeUpload("atlas-f2.png", "world-map", "gm-secret");
      const pubHandout = await makeUpload("handout-pub.png", "handout-image", "public");
      const secHandout = await makeUpload("handout-sec.png", "handout-image", "gm-secret");

      // Cria mapa-múndi v3 com névoa habilitada e publica
      const createRes = await worldMapRoute.POST(
        req(`/api/mesa/${campaignAId}/world-map`, {
          method: "POST",
          cookie: gmCookie,
          json: { mode: "asset", name: "Atlas Elathar Fatia 2", assetId: atlasAsset.id },
        }),
        { params: Promise.resolve({ campaignId: campaignAId }) },
      );
      expect(createRes.status).toBe(200);
      const wm = (await createRes.json()) as GmWorldMapDetail;

      const fogRes = await worldMapRoute.PATCH(
        req(`/api/mesa/${campaignAId}/world-map`, {
          method: "PATCH",
          cookie: gmCookie,
          json: {
            worldMapId: wm.id,
            expectedRevision: wm.revision,
            action: "update",
            fogEnabled: true,
          },
        }),
        { params: Promise.resolve({ campaignId: campaignAId }) },
      );
      expect(fogRes.status).toBe(200);
      const wmFog = (await fogRes.json()) as GmWorldMapDetail;
      expect(wmFog.fogEnabled).toBe(true);

      const pubWmRes = await worldMapRoute.PATCH(
        req(`/api/mesa/${campaignAId}/world-map`, {
          method: "PATCH",
          cookie: gmCookie,
          json: { worldMapId: wm.id, expectedRevision: wmFog.revision, action: "publish" },
        }),
        { params: Promise.resolve({ campaignId: campaignAId }) },
      );
      expect(pubWmRes.status).toBe(200);

      // Cria 2 pins: Pin Lotharan (grupo) + Pin Câmara (inicialmente gm-secret)
      const p1Res = await pinsRoute.POST(
        req(`/api/mesa/${campaignAId}/world-map/pins`, {
          method: "POST",
          cookie: gmCookie,
          json: {
            worldMapId: wm.id,
            x: 0.63,
            y: 0.36,
            locationId: publicLocationId,
            linkedMapId: pubTactical.id,
            linkedMapVisibleToPlayers: true,
            linkedChapterIds: [pubChapter.id, secChapter.id],
            linkedAssetIds: [pubHandout.id, secHandout.id],
            labelOverride: "Lotharan",
            pinStyle: "floating",
            revealScope: "party",
            explorationStatus: "discovered",
            notes: "SEGREDO_LOTHARAN",
          },
        }),
        { params: Promise.resolve({ campaignId: campaignAId }) },
      );
      expect(p1Res.status).toBe(200);
      const { pin: pinLotharan } = (await p1Res.json()) as { pin: GmWorldMapPin };

      const p2Res = await pinsRoute.POST(
        req(`/api/mesa/${campaignAId}/world-map/pins`, {
          method: "POST",
          cookie: gmCookie,
          json: {
            worldMapId: wm.id,
            x: 0.46,
            y: 0.5,
            locationId: secretLocationId,
            linkedMapId: draftTactical.id,
            linkedMapVisibleToPlayers: true,
            labelOverride: "Câmara de Neruun",
            pinStyle: "swamp",
            revealScope: "gm-secret",
            explorationStatus: "unexplored",
            notes: "SEGREDO_NERUUN_PIN",
          },
        }),
        { params: Promise.resolve({ campaignId: campaignAId }) },
      );
      expect(p2Res.status).toBe(200);
      const { pin: pinNeruun } = (await p2Res.json()) as { pin: GmWorldMapPin };

      // Revelação explícita de Pin Neruun APENAS para Player A (Kael), registrando evento na timeline!
      const playerRevealForbidden = await pinRevealRoute.POST(
        req(`/api/mesa/${campaignAId}/world-map/pins/${pinNeruun.id}/reveal`, {
          method: "POST",
          cookie: playerCookie,
          json: { expectedRevision: 1, revealScope: "party" },
        }),
        { params: Promise.resolve({ campaignId: campaignAId, pinId: pinNeruun.id }) },
      );
      expect(playerRevealForbidden.status).toBe(403);

      const revealMemberRes = await pinRevealRoute.POST(
        req(`/api/mesa/${campaignAId}/world-map/pins/${pinNeruun.id}/reveal`, {
          method: "POST",
          cookie: gmCookie,
          json: {
            expectedRevision: pinNeruun.revision,
            revealScope: "members",
            revealedToUserIds: [playerUserId],
            explorationStatus: "discovered",
            recordDiscoveryEvent: true,
            dayLabel: "Dia 1",
          },
        }),
        { params: Promise.resolve({ campaignId: campaignAId, pinId: pinNeruun.id }) },
      );
      expect(revealMemberRes.status).toBe(200);

      // Cria 2 rotas: ativa (Lotharan → Neruun, 3 dias) + rascunho secreto (Tiraan)
      const rActiveRes = await routesRoute.POST(
        req(`/api/mesa/${campaignAId}/world-map/routes`, {
          method: "POST",
          cookie: gmCookie,
          json: {
            worldMapId: wm.id,
            name: "Estrada Lotharan → Pântano de Neruun",
            fromPinId: pinLotharan.id,
            toPinId: pinNeruun.id,
            waypoints: [
              { x: 0.63, y: 0.36 },
              { x: 0.54, y: 0.43 },
              { x: 0.46, y: 0.5 },
            ],
            distanceValue: 45,
            distanceUnit: "léguas",
            durationDays: 3,
            travelType: "road",
            status: "active",
            revealScope: "party",
            publicNotes: "Três dias de marcha pela estrada imperial.",
            privateHazards: "EMBOSCADA_PANTANO_SECRETA",
            privateNotes: "NOTA_PRIVADA_ROTA_ATIVA",
            isCurrentRoute: true,
          },
        }),
        { params: Promise.resolve({ campaignId: campaignAId }) },
      );
      expect(rActiveRes.status).toBe(200);
      const activeRoute = (await rActiveRes.json()) as GmWorldMapRoute;

      const rDraftRes = await routesRoute.POST(
        req(`/api/mesa/${campaignAId}/world-map/routes`, {
          method: "POST",
          cookie: gmCookie,
          json: {
            worldMapId: wm.id,
            name: "Caminho até Tiraan",
            waypoints: [
              { x: 0.46, y: 0.5 },
              { x: 0.4, y: 0.23 },
            ],
            durationDays: 5,
            travelType: "wilderness",
            status: "draft",
            revealScope: "party",
            privateHazards: "PERIGO_TIRAAN_SECRETO",
          },
        }),
        { params: Promise.resolve({ campaignId: campaignAId }) },
      );
      expect(rDraftRes.status).toBe(200);

      // Concorrência otimista na rota (409 com revisão obsoleta)
      const staleRoutePatch = await routeIdRoute.PATCH(
        req(`/api/mesa/${campaignAId}/world-map/routes/${activeRoute.id}`, {
          method: "PATCH",
          cookie: gmCookie,
          json: { expectedRevision: 99, durationDays: 4 },
        }),
        { params: Promise.resolve({ campaignId: campaignAId, routeId: activeRoute.id }) },
      );
      expect(staleRoutePatch.status).toBe(409);

      // Posiciona marcador do grupo (marca pinLotharan como visitado + registra histórico)
      const playerPartyForbidden = await partyRoute.PUT(
        req(`/api/mesa/${campaignAId}/world-map/party`, {
          method: "PUT",
          cookie: playerCookie,
          json: { worldMapId: wm.id, x: 0.5, y: 0.5 },
        }),
        { params: Promise.resolve({ campaignId: campaignAId }) },
      );
      expect(playerPartyForbidden.status).toBe(403);

      const partyUpsertRes = await partyRoute.PUT(
        req(`/api/mesa/${campaignAId}/world-map/party`, {
          method: "PUT",
          cookie: gmCookie,
          json: {
            worldMapId: wm.id,
            x: 0.63,
            y: 0.36,
            currentPinId: pinLotharan.id,
            activeRouteId: activeRoute.id,
            label: "Companhia de Elathar",
            statusNote: "Preparando suprimentos para 3 dias de estrada",
            visibility: "public",
            markPinVisited: true,
            recordHistory: true,
            historyDayLabel: "Dia 1",
          },
        }),
        { params: Promise.resolve({ campaignId: campaignAId }) },
      );
      expect(partyUpsertRes.status).toBe(200);
      const { partyState: savedParty } = (await partyUpsertRes.json()) as {
        partyState: GmWorldMapPartyState;
      };
      expect(savedParty.label).toBe("Companhia de Elathar");

      // Registra acampamento público com nota privada GM
      const campEvRes = await journeyRoute.POST(
        req(`/api/mesa/${campaignAId}/world-map/journey`, {
          method: "POST",
          cookie: gmCookie,
          json: {
            worldMapId: wm.id,
            routeId: activeRoute.id,
            pinId: pinLotharan.id,
            chapterId: pubChapter.id,
            kind: "camp",
            title: "Acampamento do 2º dia",
            dayLabel: "Dia 2",
            publicSummary: "Noite sob névoa densa.",
            privateNotes: "SEGREDO_EVENTO_ACAMPAMENTO",
            x: 0.54,
            y: 0.43,
            revealScope: "party",
          },
        }),
        { params: Promise.resolve({ campaignId: campaignAId }) },
      );
      expect(campEvRes.status).toBe(200);
      const campEv = (await campEvRes.json()) as GmWorldMapJourneyEvent;

      // Edição + concorrência otimista na timeline
      const staleEvPatch = await journeyIdRoute.PATCH(
        req(`/api/mesa/${campaignAId}/world-map/journey/${campEv.id}`, {
          method: "PATCH",
          cookie: gmCookie,
          json: { expectedRevision: 5, title: "Conflito" },
        }),
        { params: Promise.resolve({ campaignId: campaignAId, eventId: campEv.id }) },
      );
      expect(staleEvPatch.status).toBe(409);

      // Verifica payload de Player A (Kael — tem acesso ao pin de membro + pin do grupo)
      const playerAGet = await worldMapRoute.GET(
        req(`/api/mesa/${campaignAId}/world-map`, { cookie: playerCookie }),
        { params: Promise.resolve({ campaignId: campaignAId }) },
      );
      expect(playerAGet.status).toBe(200);
      const playerARaw = await playerAGet.text();
      expect(playerARaw).not.toContain("SEGREDO_LOTHARAN");
      expect(playerARaw).not.toContain("SEGREDO_NERUUN_PIN");
      expect(playerARaw).not.toContain("SEGREDO_CAMARA");
      expect(playerARaw).not.toContain("SEGREDO_CAPITULO_OCULTO");
      expect(playerARaw).not.toContain("Segredo dos Elandor");
      expect(playerARaw).not.toContain("EMBOSCADA_PANTANO_SECRETA");
      expect(playerARaw).not.toContain("PERIGO_TIRAAN_SECRETO");
      expect(playerARaw).not.toContain("Caminho até Tiraan");
      expect(playerARaw).not.toContain("SEGREDO_EVENTO_ACAMPAMENTO");
      expect(playerARaw).not.toContain("handout-sec.png");
      expect(playerARaw).not.toContain("Masmorra Secreta Rascunho");

      const playerAData = JSON.parse(playerARaw) as GmWorldMapPayload;
      expect(playerAData.activeMap?.fogEnabled).toBe(true);
      expect(playerAData.activeMap?.pins.map((p) => p.id).sort()).toEqual(
        [pinLotharan.id, pinNeruun.id].sort(),
      );
      const lotharanForA = playerAData.activeMap?.pins.find((p) => p.id === pinLotharan.id);
      expect(lotharanForA?.explorationStatus).toBe("visited");
      expect(lotharanForA?.linkedMapId).toBe(pubTactical.id);
      expect(lotharanForA?.linkedChapterIds).toEqual([pubChapter.id]);
      expect(lotharanForA?.linkedAssetIds).toEqual([pubHandout.id]);
      const neruunForA = playerAData.activeMap?.pins.find((p) => p.id === pinNeruun.id);
      expect(neruunForA?.linkedMapId).toBeNull(); // draft tactical map bloqueado
      expect(playerAData.activeMap?.routes).toHaveLength(1);
      expect(playerAData.activeMap?.routes?.[0]?.id).toBe(activeRoute.id);
      expect(playerAData.activeMap?.partyState?.label).toBe("Companhia de Elathar");
      expect(playerAData.activeMap?.journeyEvents?.length).toBe(3); // discovery + party_move + camp
      expect(playerAData.members).toEqual([]);

      // Verifica payload de Player B (Lyra — NÃO está em revealedToUserIds de pinNeruun!)
      const playerBGet = await worldMapRoute.GET(
        req(`/api/mesa/${campaignAId}/world-map`, { cookie: playerBCookie }),
        { params: Promise.resolve({ campaignId: campaignAId }) },
      );
      expect(playerBGet.status).toBe(200);
      const playerBRaw = await playerBGet.text();
      expect(playerBRaw).not.toContain("Câmara de Neruun");
      expect(playerBRaw).not.toContain("Câmara Proibida");
      expect(playerBRaw).not.toContain("EMBOSCADA_PANTANO_SECRETA");
      expect(playerBRaw).not.toContain("Caminho até Tiraan");

      const playerBData = JSON.parse(playerBRaw) as GmWorldMapPayload;
      expect(playerBData.activeMap?.pins.map((p) => p.id)).toEqual([pinLotharan.id]);
      expect(playerBData.activeMap?.routes?.[0]?.toPinId).toBeNull();
      expect(playerBData.activeMap?.journeyEvents?.length).toBe(2); // party_move + camp (sem discovery de Player A!)

      // Confirma que a viagem NÃO criou sessões, combates ou mudanças de inventário/XP
      const campSummary = await gmStore.getGmCampaignDetail(gmUserId, campaignAId);
      expect(campSummary.sessions).toHaveLength(0);
      expect("encounters" in campSummary ? campSummary.encounters : []).toHaveLength(0);
    });
  },
);
