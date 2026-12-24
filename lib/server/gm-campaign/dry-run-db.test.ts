import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createBlankMapDraft,
  type GmMapDraft,
} from "@/lib/game/gm-campaign/map-draft";
import type { GmEncounterDraft } from "@/lib/game/gm-campaign/types";

const TEST_DB_URL = process.env.DRY_RUN_QA_DATABASE_URL?.trim();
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

describe.skipIf(!HAS_QA_DB)(
  "Dry-run API + DB descartável (read-only, custom map v2 vs draft, settings de fog e zero efeitos persistentes)",
  () => {
    const ORIGIN = "http://localhost:3000";
    const GM_EMAIL = `gm.dryrun.${randomUUID().slice(0, 8)}@dvinte.local`;
    const GM_PASS = "DryRunQa!2026";
    const PLAYER_EMAIL = `player.dryrun.${randomUUID().slice(0, 8)}@dvinte.local`;
    const PLAYER_PASS = "DryRunPlayer!2026";

    let db: typeof import("@/lib/db/client").db;
    let schema: typeof import("@/lib/db/schema");
    let authRoutes: typeof import("@/app/api/auth/[...all]/route");
    let dryRunDraftRoute: typeof import("@/app/api/mesa/[campaignId]/encontros/dry-run/route");
    let encounterRoute: typeof import("@/app/api/mesa/[campaignId]/encontros/[encounterId]/route");
    let gmStore: typeof import("@/lib/server/gm-campaign/store");
    let mapStore: typeof import("@/lib/server/gm-campaign/map-store");

    let gmUserId = "";
    let gmCookie = "";
    let playerUserId = "";
    let campaignId = "";
    let emptyPartyCampaignId = "";
    let mapId = "";
    let publishedV2RevId = "";
    let savedEncounterId = "";

    beforeAll(async () => {
      if (!TEST_DB_URL || !isLoopbackUrl(TEST_DB_URL)) {
        throw new Error("DRY_RUN_QA_DATABASE_URL precisa apontar para Postgres loopback local.");
      }
      process.env.DATABASE_URL = TEST_DB_URL;
      process.env.BETTER_AUTH_URL = ORIGIN;
      process.env.BETTER_AUTH_SECRET =
        process.env.BETTER_AUTH_SECRET || "qa-dry-run-secret-at-least-32-chars-long-2026";
      process.env.GM_CAMPAIGN_ENABLED = "true";

      db = (await import("@/lib/db/client")).db;
      schema = await import("@/lib/db/schema");
      authRoutes = await import("@/app/api/auth/[...all]/route");
      dryRunDraftRoute = await import(
        "@/app/api/mesa/[campaignId]/encontros/dry-run/route"
      );
      encounterRoute = await import(
        "@/app/api/mesa/[campaignId]/encontros/[encounterId]/route"
      );
      gmStore = await import("@/lib/server/gm-campaign/store");
      mapStore = await import("@/lib/server/gm-campaign/map-store");

      // Cria GM e Jogador no banco descartável
      const signUpGm = await authRoutes.POST(
        new Request(`${ORIGIN}/api/auth/sign-up/email`, {
          method: "POST",
          headers: { "content-type": "application/json", origin: ORIGIN },
          body: JSON.stringify({
            name: "Mestre DryRun",
            email: GM_EMAIL,
            password: GM_PASS,
          }),
        }),
      );
      expect(signUpGm.status).toBe(200);
      const gmBody = (await signUpGm.json()) as { user: { id: string } };
      gmUserId = gmBody.user.id;
      gmCookie = extractCookies(signUpGm);

      const signUpPlayer = await authRoutes.POST(
        new Request(`${ORIGIN}/api/auth/sign-up/email`, {
          method: "POST",
          headers: { "content-type": "application/json", origin: ORIGIN },
          body: JSON.stringify({
            name: "Jogador Real",
            email: PLAYER_EMAIL,
            password: PLAYER_PASS,
          }),
        }),
      );
      expect(signUpPlayer.status).toBe(200);
      const playerBody = (await signUpPlayer.json()) as { user: { id: string } };
      playerUserId = playerBody.user.id;

      // Campanha 1: com fog individual + camuflagem + 1 herói real vinculado
      const created = await gmStore.createGmCampaign(gmUserId, {
        title: "Campanha QA Ensaio 3D",
        description: "Fixture descartável",
        alias: "Mestre",
        settings: {
          version: 1,
          showEnemyHpToPlayers: false,
          allowPlayerFreeRoll: true,
          defaultAiDifficulty: "heroic",
          fogOfWarDefaultMode: "individual",
          enforceIlluminationConcealment: true,
        },
      });
      campaignId = created.id;

      const inv = await gmStore.createGmInvite(gmUserId, campaignId, {
        expiresInHours: 24,
        maxUses: 2,
      });
      await gmStore.acceptGmInvite(playerUserId, "Jogador Real", inv.token, {
        alias: "Aldric",
        quickClassId: "fighter",
        quickLevel: 4,
        quickName: "Aldric Real",
      });

      // Campanha 2: sem membros (testa grupo sintético + fog off na campanha)
      const createdEmpty = await gmStore.createGmCampaign(gmUserId, {
        title: "Campanha QA Sem Jogadores",
        description: "Fixture descartável sem jogadores",
        alias: "Mestre",
        settings: {
          version: 1,
          showEnemyHpToPlayers: false,
          allowPlayerFreeRoll: true,
          defaultAiDifficulty: "heroic",
          fogOfWarDefaultMode: "off",
        },
      });
      emptyPartyCampaignId = createdEmpty.id;

      // Cria mapa próprio 18x12 -> publica v1 -> atualiza para v2 (penumbra + carroça + caixotes + pilares + parapeitos) -> publica v2 -> edita rascunho não publicado!
      const mapCreated = await mapStore.createCampaignMap(gmUserId, campaignId, {
        mode: "blank",
        title: "Pátio da Caravana 18×12",
        description: "Mapa fixture",
        category: "ruin",
        tags: ["qa"],
        width: 18,
        height: 12,
        floorStyle: "stone",
        ambientLight: "bright",
      });
      mapId = mapCreated.id;
      await mapStore.publishCampaignMap(gmUserId, campaignId, mapId, {});

      const v2Draft: GmMapDraft = {
        ...createBlankMapDraft({
          title: "Pátio da Caravana 18×12 (v2)",
          width: 18,
          height: 12,
          floorStyle: "stone",
          ambientLight: "dim",
        }),
        walls: ["8,0", "8,1", "8,2", "8,10", "8,11"],
        doors: [
          {
            id: "d-pub",
            cell: "8,5",
            orientation: "v",
            state: "closed",
            visibility: "public",
          },
          {
            id: "d-sec",
            cell: "8,3",
            orientation: "v",
            state: "secret",
            label: "SEGREDO_V2",
            visibility: "gm-secret",
          },
        ],
        props: [
          {
            id: "p-wagon",
            kind: "wheelbarrow",
            label: "Carroça",
            cell: "5,5",
            scale: 1,
            rotationDeg: 0,
            blocksMovement: true,
            blocksVision: false,
            visibility: "public",
          },
          {
            id: "p-crate",
            kind: "crate",
            label: "Caixote",
            cell: "5,6",
            scale: 1,
            rotationDeg: 0,
            blocksMovement: true,
            blocksVision: false,
            visibility: "public",
          },
          {
            id: "p-pillar",
            kind: "pillar",
            label: "Pilar",
            cell: "10,4",
            scale: 1,
            rotationDeg: 0,
            blocksMovement: true,
            blocksVision: true,
            visibility: "public",
          },
          {
            id: "p-parapet",
            kind: "fence-stone",
            label: "Parapeito",
            cell: "10,7",
            scale: 1,
            rotationDeg: 0,
            blocksMovement: true,
            blocksVision: false,
            visibility: "public",
          },
        ],
        elevations: [
          { cell: "11,6", elevationFeet: 5, kind: "ledge" },
          { cell: "11,5", elevationFeet: 0, kind: "ramp", rampDirection: "s" },
        ],
        spawns: [
          { id: "sp-p1", kind: "party", cell: "2,5" },
          { id: "sp-e1", kind: "enemy", cell: "14,5" },
        ],
      };
      const v2Pub = await mapStore.publishCampaignMap(gmUserId, campaignId, mapId, {
        draft: v2Draft,
      });
      publishedV2RevId = v2Pub.revisionId;

      // Salva rascunho NÃO publicado v3 (bright + prop extra "RASCUNHO_NAO_PUBLICADO") para garantir que dry-run use v2 publicada!
      const dirtyDraft: GmMapDraft = {
        ...structuredClone(v2Draft),
        title: "RASCUNHO_NAO_PUBLICADO",
        ambientLight: "bright",
        props: [
          ...v2Draft.props,
          {
            id: "p-unpub",
            kind: "barrel",
            label: "BARRIL_NAO_PUBLICADO",
            cell: "3,3",
            scale: 1,
            rotationDeg: 0,
            blocksMovement: true,
            blocksVision: false,
            visibility: "public",
          },
        ],
      };
      await mapStore.updateCampaignMap(gmUserId, campaignId, mapId, {
        draft: dirtyDraft,
      });

      const savedEnc = await gmStore.saveGmEncounterDraft(gmUserId, campaignId, {
        schemaVersion: 1,
        title: "Guarnição da Caravana",
        objective: "Romper a defesa",
        publicDescription: "Quatro guardas vigiam a caravana.",
        mapRef: { kind: "custom", mapId, revisionId: publishedV2RevId },
        mapPresetId: `custom:${mapId}:${publishedV2RevId}`,
        aiDifficulty: "heroic",
        units: [
          {
            unitId: "g-1",
            label: "Guarda 1",
            source: { kind: "srd", templateId: "orc" },
            team: "monsters",
            position: { x: 13, y: 4 },
            control: "auto",
          },
          {
            unitId: "g-2",
            label: "Guarda 2",
            source: { kind: "srd", templateId: "orc" },
            team: "monsters",
            position: { x: 13, y: 6 },
            control: "auto",
          },
          {
            unitId: "g-3",
            label: "Guarda 3",
            source: { kind: "srd", templateId: "orc" },
            team: "monsters",
            position: { x: 15, y: 4 },
            control: "auto",
          },
          {
            unitId: "g-4",
            label: "Guarda 4",
            source: { kind: "srd", templateId: "orc" },
            team: "monsters",
            position: { x: 15, y: 6 },
            control: "auto",
          },
        ],
      });
      savedEncounterId = savedEnc.id;
    });

    afterAll(async () => {
      // Nenhum estado precisa permanecer, mas o banco inteiro já é descartável.
    });

    it("rotas saved e unsaved dry-run retornam mapa v2 publicado (sem vazar draft não publicado), settings da campanha e zero mutações no banco", async () => {
      const [heroBefore] = await db
        .select()
        .from(schema.gmHero)
        .where(eq(schema.gmHero.campaignId, campaignId));
      const [campBefore] = await db
        .select()
        .from(schema.gmCampaign)
        .where(eq(schema.gmCampaign.id, campaignId));
      const [mapBefore] = await db
        .select()
        .from(schema.gmMap)
        .where(eq(schema.gmMap.id, mapId));
      const [encBefore] = await db
        .select()
        .from(schema.gmEncounter)
        .where(eq(schema.gmEncounter.id, savedEncounterId));

      const draftPayload: GmEncounterDraft = {
        schemaVersion: 1,
        title: "Guarnição Editada no Formulário",
        objective: "Testar ensaio",
        publicDescription: "",
        mapRef: { kind: "custom", mapId, revisionId: publishedV2RevId },
        mapPresetId: `custom:${mapId}:${publishedV2RevId}`,
        aiDifficulty: "heroic",
        units: encBefore!.draft.units,
      };

      // 1) Dry-run de encontro SALVO
      const savedRes = await encounterRoute.POST(
        new Request(`${ORIGIN}/api/mesa/${campaignId}/encontros/${savedEncounterId}`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            cookie: gmCookie,
            host: "localhost:3000",
            origin: ORIGIN,
          },
          body: JSON.stringify({ action: "dry-run", draft: draftPayload }),
        }),
        { params: Promise.resolve({ campaignId, encounterId: savedEncounterId }) },
      );
      expect(savedRes.status).toBe(200);
      const savedJson = (await savedRes.json()) as {
        simulatedParty: boolean;
        settings: { fogOfWarDefaultMode?: string; enforceIlluminationConcealment?: boolean };
        partyBuilds: Array<{ id: string; name: string }>;
        run: {
          title: string;
          customVisual?: { ambientLight: string; props: Array<{ id: string }>; doors: Array<{ id: string }> };
          vision?: { enabled: boolean; mode: string; ambientLight: string; enforceConcealment?: boolean };
          combat: { map: { width: number; height: number; terrainLayout?: unknown }; combatants: Array<{ name: string; team: string }> };
        };
      };

      expect(savedJson.simulatedParty).toBe(false);
      expect(savedJson.settings.fogOfWarDefaultMode).toBe("individual");
      expect(savedJson.settings.enforceIlluminationConcealment).toBe(true);
      expect(savedJson.partyBuilds).toHaveLength(1);
      expect(savedJson.partyBuilds[0]?.name).toBe("Aldric Real");
      expect(savedJson.run.title).toBe("Guarnição Editada no Formulário");
      expect(savedJson.run.combat.map.width).toBe(18);
      expect(savedJson.run.combat.map.height).toBe(12);
      expect(savedJson.run.combat.map.terrainLayout).toBeTruthy();
      // Usa exatamente a revisão v2 publicada (4 props + penumbra), NÃO o rascunho não publicado (5 props + bright)!
      expect(savedJson.run.customVisual?.ambientLight).toBe("dim");
      expect(savedJson.run.customVisual?.props.map((p) => p.id)).toEqual([
        "p-wagon",
        "p-crate",
        "p-pillar",
        "p-parapet",
      ]);
      expect(savedJson.run.vision?.enabled).toBe(true);
      expect(savedJson.run.vision?.mode).toBe("individual");
      expect(savedJson.run.vision?.ambientLight).toBe("dim");
      expect(savedJson.run.vision?.enforceConcealment).toBe(true);

      // 2) Dry-run de rascunho NÃO salvo (também com referência sem revisionId explícito -> resolve latestRevisionId = v2, nunca o draft não publicado!)
      const unsavedRes = await dryRunDraftRoute.POST(
        new Request(`${ORIGIN}/api/mesa/${campaignId}/encontros/dry-run`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            cookie: gmCookie,
            host: "localhost:3000",
            origin: ORIGIN,
          },
          body: JSON.stringify({
            ...draftPayload,
            mapRef: { kind: "custom", mapId },
            mapPresetId: `custom:${mapId}`,
          }),
        }),
        { params: Promise.resolve({ campaignId }) },
      );
      expect(unsavedRes.status).toBe(200);
      const unsavedJson = (await unsavedRes.json()) as typeof savedJson;
      expect(unsavedJson.run.customVisual?.ambientLight).toBe("dim");
      expect(unsavedJson.run.customVisual?.props).toHaveLength(4);
      expect(unsavedJson.run.vision?.enabled).toBe(true);
      expect(unsavedJson.run.vision?.mode).toBe("individual");

      // 3) Dry-run em campanha sem membros (grupo sintético 4 heróis + fog off)
      const emptyRes = await dryRunDraftRoute.POST(
        new Request(`${ORIGIN}/api/mesa/${emptyPartyCampaignId}/encontros/dry-run`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            cookie: gmCookie,
            host: "localhost:3000",
            origin: ORIGIN,
          },
          body: JSON.stringify({
            schemaVersion: 1,
            title: "Ensaio Sintético",
            objective: "",
            publicDescription: "",
            mapRef: { kind: "blank", mode: "grid", width: 16, height: 12 },
            mapPresetId: "blank:grid",
            aiDifficulty: "heroic",
            units: [
              {
                unitId: "u-1",
                label: "Orc",
                source: { kind: "srd", templateId: "orc" },
                team: "monsters",
                position: { x: 10, y: 5 },
                control: "auto",
              },
            ],
          }),
        }),
        { params: Promise.resolve({ campaignId: emptyPartyCampaignId }) },
      );
      expect(emptyRes.status).toBe(200);
      const emptyJson = (await emptyRes.json()) as typeof savedJson;
      expect(emptyJson.simulatedParty).toBe(true);
      expect(emptyJson.partyBuilds).toHaveLength(4);
      expect(emptyJson.settings.fogOfWarDefaultMode).toBe("off");
      expect(emptyJson.run.vision?.enabled).toBe(false);

      // 4) Verificação estrita de ZERO efeitos persistentes no banco!
      const sessionsAfter = await db
        .select()
        .from(schema.gmSession)
        .where(eq(schema.gmSession.campaignId, campaignId));
      const runsAfter = await db
        .select()
        .from(schema.gmEncounterRun)
        .where(eq(schema.gmEncounterRun.campaignId, campaignId));
      const [heroAfter] = await db
        .select()
        .from(schema.gmHero)
        .where(eq(schema.gmHero.campaignId, campaignId));
      const [campAfter] = await db
        .select()
        .from(schema.gmCampaign)
        .where(eq(schema.gmCampaign.id, campaignId));
      const [mapAfter] = await db
        .select()
        .from(schema.gmMap)
        .where(eq(schema.gmMap.id, mapId));
      const [encAfter] = await db
        .select()
        .from(schema.gmEncounter)
        .where(eq(schema.gmEncounter.id, savedEncounterId));

      expect(sessionsAfter).toHaveLength(0);
      expect(runsAfter).toHaveLength(0);
      expect(heroAfter?.vitals).toEqual(heroBefore?.vitals);
      expect(heroAfter?.build).toEqual(heroBefore?.build);
      expect(campAfter?.revision).toBe(campBefore?.revision);
      expect(campAfter?.settings).toEqual(campBefore?.settings);
      expect(mapAfter?.revision).toBe(mapBefore?.revision);
      expect(mapAfter?.latestRevisionId).toBe(mapBefore?.latestRevisionId);
      expect(encAfter?.title).toBe(encBefore?.title);
      expect(encAfter?.latestRevisionNumber).toBe(encBefore?.latestRevisionNumber);
    });
  },
);
