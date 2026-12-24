import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { GmLocation } from "@/lib/game/gm-campaign/organizer";
import {
  ELATHAR_INITIAL_LOCATIONS_TEMPLATE,
  projectWorldMapDetailForViewer,
  projectWorldMapPinForViewer,
  resolvePinDisplayLabel,
  worldMapPinCreateSchema,
  worldMapPinPatchSchema,
  type GmWorldMapDetail,
  type GmWorldMapPin,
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
