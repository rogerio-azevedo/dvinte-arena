import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { GmLocation } from "@/lib/game/gm-campaign/organizer";
import {
  ELATHAR_INITIAL_LOCATIONS_TEMPLATE,
  formatRouteMetricLabel,
  projectWorldMapDetailForViewer,
  projectWorldMapJourneyEventForViewer,
  projectWorldMapPartyStateForViewer,
  projectWorldMapPinForViewer,
  projectWorldMapRouteForViewer,
  resolvePinDisplayLabel,
  worldMapJourneyEventCreateSchema,
  worldMapPartyStateUpsertSchema,
  worldMapPinCreateSchema,
  worldMapPinPatchSchema,
  worldMapPinRevealSchema,
  worldMapRouteCreateSchema,
  type GmWorldMapDetail,
  type GmWorldMapJourneyEvent,
  type GmWorldMapPartyState,
  type GmWorldMapPin,
  type GmWorldMapRoute,
} from "@/lib/game/gm-campaign/world-map";
import {
  DEFAULT_WORLD_CAMERA,
  MAX_WORLD_ZOOM,
  MIN_WORLD_ZOOM,
  clampCamera,
  computeCoverZoom,
  computeRenderedRect,
  panCameraByPixels,
  resolveVisiblePinLabels,
  screenToWorld,
  worldToScreen,
  zoomCameraAtScreenPoint,
} from "@/lib/game/gm-campaign/world-map-math";
import {
  MAX_IMAGE_ASSET_BYTES,
  readImageDimensions,
  validateAssetBinary,
} from "@/lib/server/gm-campaign/asset-validation";

describe("WorldMap Math · transform screen ↔ world, zoom ancorado, clamp e resize", () => {
  const image4k = { width: 3840, height: 2161 };
  const image32 = { width: 1536, height: 1024 };

  it("mantém precisão < 1px na ida e volta screen → world → screen em múltiplos viewports, zooms e pans", () => {
    const viewports = [
      { width: 1440, height: 900 },
      { width: 1920, height: 1080 },
      { width: 3840, height: 2160 },
      { width: 390, height: 844 },
    ];
    const zooms = [1, 1.5, 2.5, 4, 6];
    const testWorldPoints = [
      { x: 0, y: 0 },
      { x: 0.08, y: 0.23 },
      { x: 0.5, y: 0.5 },
      { x: 0.63, y: 0.36 },
      { x: 0.93, y: 0.87 },
      { x: 1, y: 1 },
    ];

    for (const img of [image4k, image32]) {
      for (const vp of viewports) {
        for (const zoom of zooms) {
          const cam = clampCamera({ centerX: 0.37, centerY: 0.62, zoom }, vp, img);
          const rect = computeRenderedRect(cam, vp, img);

          for (const pt of testWorldPoints) {
            const screen = worldToScreen(pt.x, pt.y, rect);
            const roundTripWorld = screenToWorld(screen.x, screen.y, rect);
            const roundTripScreen = worldToScreen(roundTripWorld.x, roundTripWorld.y, rect);

            expect(Math.abs(roundTripScreen.x - screen.x)).toBeLessThan(0.001);
            expect(Math.abs(roundTripScreen.y - screen.y)).toBeLessThan(0.001);
            expect(Math.abs(roundTripWorld.x - pt.x)).toBeLessThan(1e-6);
            expect(Math.abs(roundTripWorld.y - pt.y)).toBeLessThan(1e-6);
          }
        }
      }
    }
  });

  it("ancora o zoom exatamente no cursor sem deslocar o ponto geográfico sob o ponteiro", () => {
    const vp = { width: 1440, height: 900 };
    const startCam = clampCamera({ centerX: 0.5, centerY: 0.5, zoom: 2 }, vp, image4k);
    const startRect = computeRenderedRect(startCam, vp, image4k);
    const cursorX = 960;
    const cursorY = 360;
    const worldBefore = screenToWorld(cursorX, cursorY, startRect);

    const zoomedCam = zoomCameraAtScreenPoint(startCam, 4, cursorX, cursorY, vp, image4k);
    const zoomedRect = computeRenderedRect(zoomedCam, vp, image4k);
    const screenAfter = worldToScreen(worldBefore.x, worldBefore.y, zoomedRect);

    expect(Math.abs(screenAfter.x - cursorX)).toBeLessThan(0.01);
    expect(Math.abs(screenAfter.y - cursorY)).toBeLessThan(0.01);
  });

  it("limita zoom [1..6] e pan para impedir perder o mapa fora da tela", () => {
    const vp = { width: 1440, height: 900 };
    const overZoom = clampCamera({ centerX: -10, centerY: 10, zoom: 99 }, vp, image4k);
    expect(overZoom.zoom).toBe(MAX_WORLD_ZOOM);

    const rectOver = computeRenderedRect(overZoom, vp, image4k);
    expect(rectOver.offsetX).toBeLessThanOrEqual(0.001);
    expect(rectOver.offsetX + rectOver.width).toBeGreaterThanOrEqual(vp.width - 0.001);
    expect(rectOver.offsetY).toBeLessThanOrEqual(0.001);
    expect(rectOver.offsetY + rectOver.height).toBeGreaterThanOrEqual(vp.height - 0.001);

    const underZoom = clampCamera({ centerX: 0.9, centerY: 0.1, zoom: 0.2 }, vp, image4k);
    expect(underZoom.zoom).toBe(MIN_WORLD_ZOOM);
    expect(underZoom.centerX).toBe(0.5);
    expect(underZoom.centerY).toBe(0.5);

    // Pan extremo mantém bordas coladas ao viewport
    const pannedFar = panCameraByPixels(
      { centerX: 0.5, centerY: 0.5, zoom: 3 },
      50_000,
      -50_000,
      vp,
      image4k,
    );
    const pannedRect = computeRenderedRect(pannedFar, vp, image4k);
    expect(pannedRect.offsetX).toBeLessThanOrEqual(0.001);
    expect(pannedRect.offsetY + pannedRect.height).toBeGreaterThanOrEqual(vp.height - 0.001);
  });

  it("calcula coverZoom proporcional sem distorcer a razão intrínseca da imagem", () => {
    const vpMobile = { width: 390, height: 844 };
    const coverZoom = computeCoverZoom(vpMobile, image4k);
    expect(coverZoom).toBeGreaterThan(1);
    const rect = computeRenderedRect(
      { ...DEFAULT_WORLD_CAMERA, zoom: coverZoom },
      vpMobile,
      image4k,
    );
    const expectedRatio = image4k.width / image4k.height;
    expect(Math.abs(rect.width / rect.height - expectedRatio)).toBeLessThan(0.001);
  });

  it("filtra sobreposição de rótulos em zoom baixo e libera todos ao aproximar", () => {
    const vp = { width: 1200, height: 700 };
    const closeItems = [
      { id: "a", screenX: 400, screenY: 300, label: "Lotharan", priority: 95 },
      { id: "b", screenX: 412, screenY: 304, label: "Posto Menor", priority: 50 },
      { id: "c", screenX: 900, screenY: 500, label: "Tir Na’khor", priority: 75 },
    ];
    const at1x = resolveVisiblePinLabels(closeItems, vp, 1);
    expect(at1x.has("a")).toBe(true);
    expect(at1x.has("b")).toBe(false);
    expect(at1x.has("c")).toBe(true);

    // Ao forçar seleção/hover no pin "b", ele permanece visível
    const withForce = resolveVisiblePinLabels(
      closeItems.map((it) => (it.id === "b" ? { ...it, forceVisible: true } : it)),
      vp,
      1,
    );
    expect(withForce.has("b")).toBe(true);
  });
});

describe("WorldMap Schema, Projeções Anti-Vazamento e Validação Binária", () => {
  const campaignId = "11111111-1111-4111-8111-111111111111";
  const worldMapId = "22222222-2222-4222-8222-222222222222";
  const publicLocId = "33333333-3333-4333-8333-333333333333";
  const secretLocId = "44444444-4444-4444-8444-444444444444";

  it("rejeita coordenadas inválidas (NaN, Infinity, negativas ou > 1)", () => {
    for (const bad of [-0.01, 1.01, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(
        worldMapPinCreateSchema.safeParse({
          worldMapId,
          x: bad,
          y: 0.5,
        }).success,
      ).toBe(false);

      expect(
        worldMapPinPatchSchema.safeParse({
          expectedRevision: 1,
          y: bad,
        }).success,
      ).toBe(false);
    }

    expect(
      worldMapPinCreateSchema.safeParse({
        worldMapId,
        x: 0,
        y: 1,
      }).success,
    ).toBe(true);
  });

  it("bloqueia qualquer vazamento de rascunho, pin secreto, local secreto e notas GM para jogadores", () => {
    const now = "2026-12-24T05:00:00.000Z";
    const locMap = new Map<string, GmLocation>([
      [
        publicLocId,
        {
          id: publicLocId,
          campaignId,
          parentLocationId: null,
          name: "Lotharan",
          kind: "settlement",
          visibility: "public",
          publicDescription: "Cidadela flutuante.",
          privateNotes: "SEGREDO_LOCAL_PUBLICO",
          tags: [],
          revision: 1,
          archivedAt: null,
          createdAt: now,
          updatedAt: now,
        },
      ],
      [
        secretLocId,
        {
          id: secretLocId,
          campaignId,
          parentLocationId: null,
          name: "Cofre dos Elandor",
          kind: "dungeon",
          visibility: "gm-secret",
          publicDescription: "Não deve vazar.",
          privateNotes: "SEGREDO_ARTEFATO",
          tags: [],
          revision: 1,
          archivedAt: null,
          createdAt: now,
          updatedAt: now,
        },
      ],
    ]);

    const pins: GmWorldMapPin[] = [
      {
        id: "pin-public",
        campaignId,
        worldMapId,
        locationId: publicLocId,
        linkedMapId: "55555555-5555-4555-8555-555555555555",
        x: 0.63,
        y: 0.36,
        labelOverride: null,
        pinStyle: "floating",
        visibility: "public",
        anchorStatus: "confirmed",
        notes: "NOTA_PRIVADA_DO_PIN",
        revision: 1,
        archivedAt: null,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: "pin-secret",
        campaignId,
        worldMapId,
        locationId: null,
        linkedMapId: null,
        x: 0.4,
        y: 0.23,
        labelOverride: "Tiraan Secreto",
        pinStyle: "secret",
        visibility: "gm-secret",
        anchorStatus: "confirmed",
        notes: "SEGREDO_PIN",
        revision: 1,
        archivedAt: null,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: "pin-public-on-secret-loc",
        campaignId,
        worldMapId,
        locationId: secretLocId,
        linkedMapId: null,
        x: 0.76,
        y: 0.22,
        labelOverride: null,
        pinStyle: "ruin",
        visibility: "public",
        anchorStatus: "confirmed",
        revision: 1,
        archivedAt: null,
        createdAt: now,
        updatedAt: now,
      },
    ];

    const draftMap: GmWorldMapDetail = {
      id: worldMapId,
      campaignId,
      name: "Atlas de Elathar",
      description: "",
      assetId: "66666666-6666-4666-8666-666666666666",
      imageUrl: `/api/mesa/${campaignId}/assets/66666666-6666-4666-8666-666666666666/file`,
      imageWidth: 3840,
      imageHeight: 2161,
      status: "draft",
      visibility: "gm-secret",
      version: 1,
      revision: 1,
      needsAnchorReview: true,
      previousVersionId: null,
      pinCount: 3,
      publicPinCount: 1,
      publishedAt: null,
      archivedAt: null,
      createdAt: now,
      updatedAt: now,
      pins,
    };

    // Rascunho nunca chega ao jogador
    expect(projectWorldMapDetailForViewer(draftMap, locMap, "player")).toBeNull();

    // Publicado entrega somente o pin realmente autorizado e sem campos privados
    const publishedMap: GmWorldMapDetail = {
      ...draftMap,
      status: "published",
      visibility: "public",
      publishedAt: now,
    };
    const projected = projectWorldMapDetailForViewer(publishedMap, locMap, "player");
    expect(projected).not.toBeNull();
    expect(projected!.pins).toHaveLength(1);
    expect(projected!.pins[0]!.id).toBe("pin-public");
    expect(projected!.pins[0]!.notes).toBeUndefined();
    expect(projected!.pins[0]!.linkedMapId).toBeNull();
    expect(resolvePinDisplayLabel(projected!.pins[0]!, locMap)).toBe("Lotharan");

    // Pin público vinculado a local secreto é barrado para jogador
    expect(projectWorldMapPinForViewer(pins[2]!, locMap, "player")).toBeNull();

    // Template opcional contém exatamente os 18 locais transcritos
    expect(ELATHAR_INITIAL_LOCATIONS_TEMPLATE).toHaveLength(18);
  });

  it("aplica ACL Fatia 2: revelação por grupo/membro, mapa tático permitido, rotas rascunho/perigos, marcador do grupo e timeline", () => {
    const now = "2026-12-24T12:00:00.000Z";
    const playerA = "user-player-a";
    const playerB = "user-player-b";
    const pubChapterId = "77777777-7777-4777-8777-777777777771";
    const secChapterId = "77777777-7777-4777-8777-777777777772";
    const pubAssetId = "88888888-8888-4888-8888-888888888881";
    const secAssetId = "88888888-8888-4888-8888-888888888882";
    const pubTacticalId = "99999999-9999-4999-8999-999999999991";
    const draftTacticalId = "99999999-9999-4999-8999-999999999992";
    const pubSubmapId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
    const draftSubmapId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2";

    const locMap = new Map<string, GmLocation>([
      [
        publicLocId,
        {
          id: publicLocId,
          campaignId,
          parentLocationId: null,
          name: "Lotharan",
          kind: "settlement",
          visibility: "public",
          publicDescription: "Cidadela flutuante.",
          tags: [],
          revision: 1,
          archivedAt: null,
          createdAt: now,
          updatedAt: now,
        },
      ],
      [
        secretLocId,
        {
          id: secretLocId,
          campaignId,
          parentLocationId: null,
          name: "Refúgio de Elenwë",
          kind: "landmark",
          visibility: "gm-secret",
          publicDescription: "Descoberto apenas por batedor.",
          privateNotes: "SEGREDO_REFUGIO",
          tags: [],
          revision: 1,
          archivedAt: null,
          createdAt: now,
          updatedAt: now,
        },
      ],
    ]);

    const partyPin: GmWorldMapPin = {
      id: "pin-party",
      campaignId,
      worldMapId,
      locationId: publicLocId,
      linkedMapId: pubTacticalId,
      linkedMapVisibleToPlayers: true,
      linkedChapterIds: [pubChapterId, secChapterId],
      linkedAssetIds: [pubAssetId, secAssetId],
      childWorldMapId: pubSubmapId,
      x: 0.63,
      y: 0.36,
      labelOverride: null,
      pinStyle: "floating",
      visibility: "public",
      revealScope: "party",
      revealedToUserIds: [],
      explorationStatus: "visited",
      revealRadius: 0.14,
      discoveredAt: now,
      visitedAt: now,
      anchorStatus: "confirmed",
      notes: "SEGREDO_PIN_PARTY",
      revision: 2,
      archivedAt: null,
      createdAt: now,
      updatedAt: now,
    };

    const memberOnlyPin: GmWorldMapPin = {
      id: "pin-member-a",
      campaignId,
      worldMapId,
      locationId: secretLocId,
      linkedMapId: draftTacticalId,
      linkedMapVisibleToPlayers: true,
      linkedChapterIds: [],
      linkedAssetIds: [],
      childWorldMapId: draftSubmapId,
      x: 0.45,
      y: 0.5,
      labelOverride: "Santuário Secreto",
      pinStyle: "secret",
      visibility: "public",
      revealScope: "members",
      revealedToUserIds: [playerA],
      explorationStatus: "discovered",
      revealRadius: 0.1,
      discoveredAt: now,
      visitedAt: null,
      anchorStatus: "confirmed",
      notes: "SEGREDO_MEMBRO",
      revision: 1,
      archivedAt: null,
      createdAt: now,
      updatedAt: now,
    };

    const activeRoute: GmWorldMapRoute = {
      id: "route-active",
      campaignId,
      worldMapId,
      name: "Estrada Lotharan → Pântano de Neruun",
      fromPinId: partyPin.id,
      toPinId: memberOnlyPin.id,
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
      visibility: "public",
      revealScope: "party",
      revealedToUserIds: [],
      color: "#e0a958",
      publicNotes: "Estrada imperial parcialmente alagada no trecho sul.",
      privateHazards: "EMBOSCADA_NO_PANTANO",
      privateNotes: "NOTA_MESTRE_ROTA",
      isCurrentRoute: true,
      revision: 1,
      archivedAt: null,
      createdAt: now,
      updatedAt: now,
    };

    const draftRoute: GmWorldMapRoute = {
      ...activeRoute,
      id: "route-draft",
      name: "Caminho até Tiraan (rascunho)",
      status: "draft",
      isCurrentRoute: false,
      privateHazards: "PERIGO_TIRAAN",
    };

    const partyState: GmWorldMapPartyState = {
      worldMapId,
      campaignId,
      x: 0.54,
      y: 0.43,
      currentPinId: memberOnlyPin.id,
      activeRouteId: activeRoute.id,
      label: "Grupo",
      statusNote: "Acampados no 2º dia",
      visibility: "public",
      revision: 1,
      updatedAt: now,
    };

    const publicEvent: GmWorldMapJourneyEvent = {
      id: "ev-camp",
      campaignId,
      worldMapId,
      routeId: activeRoute.id,
      pinId: partyPin.id,
      chapterId: secChapterId,
      kind: "camp",
      title: "Acampamento sob a névoa",
      dayLabel: "Dia 2",
      publicSummary: "Fogueira protegida entre as ruínas da estrada.",
      privateNotes: "ESPIRITO_OBSERVANDO",
      x: 0.54,
      y: 0.43,
      visibility: "public",
      revealScope: "party",
      revealedToUserIds: [],
      sortOrder: 1,
      occurredAt: now,
      revision: 1,
      archivedAt: null,
      createdAt: now,
      updatedAt: now,
    };

    const memberOnlyEvent: GmWorldMapJourneyEvent = {
      ...publicEvent,
      id: "ev-member-a",
      title: "Visão de Elenwë",
      revealScope: "members",
      revealedToUserIds: [playerA],
    };

    const fullMap: GmWorldMapDetail = {
      id: worldMapId,
      campaignId,
      name: "Atlas de Elathar",
      description: "",
      assetId: "66666666-6666-4666-8666-666666666666",
      imageUrl: `/api/mesa/${campaignId}/assets/66666666-6666-4666-8666-666666666666/file`,
      imageWidth: 3840,
      imageHeight: 2161,
      status: "published",
      visibility: "public",
      mapScale: "world",
      fogEnabled: true,
      version: 1,
      revision: 3,
      needsAnchorReview: false,
      previousVersionId: null,
      pinCount: 2,
      publicPinCount: 2,
      publishedAt: now,
      archivedAt: null,
      createdAt: now,
      updatedAt: now,
      pins: [partyPin, memberOnlyPin],
      routes: [activeRoute, draftRoute],
      partyState,
      journeyEvents: [publicEvent, memberOnlyEvent],
    };

    const ctxBase = {
      permittedTacticalMapIds: new Set([pubTacticalId]),
      visibleSubmapIds: new Set([pubSubmapId]),
      visibleChapterIds: new Set([pubChapterId]),
      visibleAssetIds: new Set([pubAssetId]),
    };

    // Player A vê pin-party + pin-member-a (mas sem notas privadas, sem capítulos/assets/submapas/mapas táticos não autorizados!)
    const projA = projectWorldMapDetailForViewer(fullMap, locMap, "player", {
      ...ctxBase,
      viewerUserId: playerA,
    })!;
    expect(projA.pins.map((p) => p.id)).toEqual(["pin-party", "pin-member-a"]);
    expect(projA.pins[0]!.linkedMapId).toBe(pubTacticalId);
    expect(projA.pins[0]!.linkedChapterIds).toEqual([pubChapterId]);
    expect(projA.pins[0]!.linkedAssetIds).toEqual([pubAssetId]);
    expect(projA.pins[0]!.childWorldMapId).toBe(pubSubmapId);
    expect(projA.pins[0]!.notes).toBeUndefined();
    expect(projA.pins[1]!.linkedMapId).toBeNull(); // draft tactical map bloqueado!
    expect(projA.pins[1]!.childWorldMapId).toBeNull(); // draft submap bloqueado!
    expect(projA.pins[1]!.revealedToUserIds).toEqual([]); // lista de membros ocultada!
    expect(projA.routes?.map((r) => r.id)).toEqual(["route-active"]); // draftRoute ocultada!
    expect(projA.routes?.[0]?.privateHazards).toBeUndefined();
    expect(projA.routes?.[0]?.privateNotes).toBeUndefined();
    expect(projA.journeyEvents?.map((e) => e.id)).toEqual(["ev-camp", "ev-member-a"]);
    expect(projA.journeyEvents?.[0]?.privateNotes).toBeUndefined();
    expect(projA.journeyEvents?.[0]?.chapterId).toBeNull(); // secChapterId filtrado!

    // Player B NÃO vê pin-member-a, NÃO vê ev-member-a, e partyState/route zeram ponteiros para pin-member-a!
    const projB = projectWorldMapDetailForViewer(fullMap, locMap, "player", {
      ...ctxBase,
      viewerUserId: playerB,
    })!;
    expect(projB.pins.map((p) => p.id)).toEqual(["pin-party"]);
    expect(projB.routes?.[0]?.toPinId).toBeNull();
    expect(projB.partyState?.currentPinId).toBeNull();
    expect(projB.journeyEvents?.map((e) => e.id)).toEqual(["ev-camp"]);

    // Party state secreto não chega ao jogador
    expect(
      projectWorldMapPartyStateForViewer(
        { ...partyState, visibility: "gm-secret" },
        "player",
        new Set(["pin-party"]),
        new Set(["route-active"]),
      ),
    ).toBeNull();

    // Formatação narrativa da rota (nunca inferida por pixels)
    expect(formatRouteMetricLabel(activeRoute)).toBe("45 léguas · 3 dias");
    expect(
      formatRouteMetricLabel({ distanceValue: null, distanceUnit: "", durationDays: 1 }),
    ).toBe("1 dia");

    // Validação Zod rejeita rota com < 2 waypoints ou coords fora de [0..1]
    expect(
      worldMapRouteCreateSchema.safeParse({
        worldMapId,
        name: "Curta",
        waypoints: [{ x: 0.5, y: 0.5 }],
      }).success,
    ).toBe(false);
    expect(
      worldMapRouteCreateSchema.safeParse({
        worldMapId,
        name: "Invalida",
        waypoints: [
          { x: -0.2, y: 0.5 },
          { x: 0.8, y: 0.5 },
        ],
      }).success,
    ).toBe(false);
    expect(
      worldMapPinRevealSchema.safeParse({
        expectedRevision: 1,
        revealScope: "party",
        explorationStatus: "discovered",
      }).success,
    ).toBe(true);
    expect(
      worldMapPartyStateUpsertSchema.safeParse({
        worldMapId,
        x: 0.5,
        y: 0.5,
      }).success,
    ).toBe(true);
    expect(
      worldMapJourneyEventCreateSchema.safeParse({
        worldMapId,
        title: "Acampamento",
        kind: "camp",
      }).success,
    ).toBe(true);

    // Projeções individuais também preservam segurança direta
    expect(
      projectWorldMapRouteForViewer(draftRoute, "player", new Set(["pin-party"]), playerA),
    ).toBeNull();
    expect(
      projectWorldMapJourneyEventForViewer(
        memberOnlyEvent,
        "player",
        new Set(["pin-party"]),
        new Set(["route-active"]),
        new Set([pubChapterId]),
        playerB,
      ),
    ).toBeNull();
  });

  it("Fatia 3: projeção de jogador omite linkedEncounterIds em pins e encounterId em eventos (mesmo revelados)", () => {
    const encId = "00000000-0000-4000-8000-00000000e001";
    const locMap = new Map([
      ["loc-pub", { id: "loc-pub", visibility: "public" as const, archivedAt: null }],
    ]);
    const pubPinWithEncounter: GmWorldMapPin = {
      id: "pin-enc",
      campaignId: "camp-1",
      worldMapId: "wm-1",
      locationId: "loc-pub",
      linkedMapId: null,
      linkedMapVisibleToPlayers: false,
      linkedChapterIds: [],
      linkedAssetIds: [],
      linkedEncounterIds: [encId],
      childWorldMapId: null,
      x: 0.4,
      y: 0.4,
      labelOverride: "Torre Velha",
      pinStyle: "ruin",
      visibility: "public",
      revealScope: "party",
      revealedToUserIds: [],
      explorationStatus: "discovered",
      revealRadius: 0.12,
      discoveredAt: "2026-12-24T12:00:00.000Z",
      visitedAt: null,
      anchorStatus: "confirmed",
      notes: "Emboscada preparada",
      revision: 2,
      archivedAt: null,
      createdAt: "2026-12-24T12:00:00.000Z",
      updatedAt: "2026-12-24T12:00:00.000Z",
    };

    const gmPin = projectWorldMapPinForViewer(pubPinWithEncounter, locMap, "gm");
    expect(gmPin?.linkedEncounterIds).toEqual([encId]);

    const playerPin = projectWorldMapPinForViewer(pubPinWithEncounter, locMap, "player");
    expect(playerPin).not.toBeNull();
    expect(playerPin?.linkedEncounterIds).toBeUndefined();
    expect(playerPin?.notes).toBeUndefined();

    const secretEncounterEvent: GmWorldMapJourneyEvent = {
      id: "ev-enc-secret",
      campaignId: "camp-1",
      worldMapId: "wm-1",
      routeId: null,
      pinId: "pin-enc",
      chapterId: null,
      encounterId: encId,
      kind: "encounter",
      title: "Emboscada dos Gnolls",
      dayLabel: "Dia 2",
      publicSummary: "Pegadas na lama.",
      privateNotes: "4 gnolls escondidos no barranco",
      x: 0.42,
      y: 0.41,
      visibility: "gm-secret",
      revealScope: "gm-secret",
      revealedToUserIds: [],
      sortOrder: 1,
      occurredAt: "2026-12-24T12:00:00.000Z",
      revision: 1,
      archivedAt: null,
      createdAt: "2026-12-24T12:00:00.000Z",
      updatedAt: "2026-12-24T12:00:00.000Z",
    };

    expect(
      projectWorldMapJourneyEventForViewer(
        secretEncounterEvent,
        "player",
        new Set(["pin-enc"]),
        new Set(),
      ),
    ).toBeNull();

    // Mesmo se o mestre revelar o evento narrativo depois, encounterId e privateNotes nunca vazam
    const revealedEncounterEvent: GmWorldMapJourneyEvent = {
      ...secretEncounterEvent,
      visibility: "public",
      revealScope: "party",
    };
    const playerEv = projectWorldMapJourneyEventForViewer(
      revealedEncounterEvent,
      "player",
      new Set(["pin-enc"]),
      new Set(),
    );
    expect(playerEv).not.toBeNull();
    expect(playerEv?.encounterId).toBeUndefined();
    expect(playerEv?.privateNotes).toBeUndefined();
    expect(playerEv?.title).toBe("Emboscada dos Gnolls");
  });

  it("valida asset world-map (PNG/WebP/tamanho/SVG bloqueado) e lê dimensões 3840×2161 da arte piloto", async () => {
    // PNG sintético 1600×900
    const png = new Uint8Array(24);
    png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
    png.set([0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52], 8);
    const dv = new DataView(png.buffer);
    dv.setUint32(16, 1600, false);
    dv.setUint32(20, 900, false);

    const validatedPng = validateAssetBinary({
      kind: "world-map",
      filename: "continente.png",
      bytes: png,
    });
    expect(validatedPng.mimeType).toBe("image/png");
    expect(validatedPng.dimensions).toEqual({ width: 1600, height: 900 });

    // Rejeita SVG e > 4 MB
    const svg = new TextEncoder().encode("<svg><script>alert(1)</script></svg>");
    expect(() =>
      validateAssetBinary({ kind: "world-map", filename: "mapa.svg", bytes: svg }),
    ).toThrow(/não autorizado/i);

    const huge = new Uint8Array(MAX_IMAGE_ASSET_BYTES + 1);
    huge.set(png);
    expect(() =>
      validateAssetBinary({ kind: "world-map", filename: "enorme.png", bytes: huge }),
    ).toThrow(/4 MB/i);

    // Se a arte piloto local existir no workspace, confirma dimensões exatas 3840×2161
    const pilotPath = path.resolve(
      process.cwd(),
      "assets",
      "world",
      "elathar",
      "elathar-atlas-4k.webp",
    );
    if (existsSync(pilotPath)) {
      const bytes = new Uint8Array(await readFile(pilotPath));
      expect(readImageDimensions(bytes)).toEqual({ width: 3840, height: 2161 });
      const res = validateAssetBinary({
        kind: "world-map",
        filename: "elathar-atlas-4k.webp",
        bytes,
      });
      expect(res.mimeType).toBe("image/webp");
      expect(res.dimensions).toEqual({ width: 3840, height: 2161 });
    }
  });
});
