/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GmLocation } from "@/lib/game/gm-campaign/organizer";
import type { GmWorldMapPayload, GmWorldMapPin } from "@/lib/game/gm-campaign/world-map";
import { WorldMapPageClient } from "./WorldMapPageClient";
import { WorldMapViewer } from "./WorldMapViewer";

describe("WorldMapViewer & WorldMapPageClient", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("renderiza visualizador responsivo com controles de zoom, alternar nomes, reset e seleção de pins", () => {
    const onSelectPin = vi.fn();
    const onAddPinAt = vi.fn();
    const now = "2026-12-24T05:00:00.000Z";

    const loc: GmLocation = {
      id: "loc-1",
      campaignId: "camp-1",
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
    };

    const pins: GmWorldMapPin[] = [
      {
        id: "pin-1",
        campaignId: "camp-1",
        worldMapId: "wm-1",
        locationId: "loc-1",
        linkedMapId: null,
        x: 0.63,
        y: 0.36,
        labelOverride: null,
        pinStyle: "floating",
        visibility: "public",
        anchorStatus: "confirmed",
        revision: 1,
        archivedAt: null,
        createdAt: now,
        updatedAt: now,
      },
    ];

    render(
      <div style={{ width: 1200, height: 700 }}>
        <WorldMapViewer
          imageUrl="/fake-atlas.webp"
          imageWidth={3840}
          imageHeight={2161}
          alt="Atlas de Teste"
          pins={pins}
          locationById={new Map([["loc-1", loc]])}
          selectedPinId={null}
          onSelectPin={onSelectPin}
          editable={true}
          addMode={false}
          onAddPinAt={onAddPinAt}
          isGmView={true}
        />
      </div>,
    );

    // Zoom inicial 100%, aproxima e reseta
    expect(screen.getByText("100%")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Aproximar zoom" }));
    expect(screen.getByText("135%")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Enquadrar mapa inteiro" }));
    expect(screen.getByText("100%")).toBeTruthy();

    // Rótulo visível e alternável
    expect(screen.getByText("Lotharan")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Alternar exibição de nomes" }));
    expect(screen.queryByText("Lotharan")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Alternar exibição de nomes" }));
    expect(screen.getByText("Lotharan")).toBeTruthy();

    // Teclado (+ / 0)
    const viewer = screen.getByRole("region", { name: /Atlas de Teste/i });
    fireEvent.keyDown(viewer, { key: "+" });
    expect(screen.getByText("135%")).toBeTruthy();
    fireEvent.keyDown(viewer, { key: "0" });
    expect(screen.getByText("100%")).toBeTruthy();

    // Clique no pin seleciona
    fireEvent.pointerDown(screen.getByRole("button", { name: /Lotharan/i }), {
      button: 0,
      pointerId: 1,
      pointerType: "mouse",
      clientX: 200,
      clientY: 200,
    });
    fireEvent.pointerUp(screen.getByRole("button", { name: /Lotharan/i }), {
      button: 0,
      pointerId: 1,
      pointerType: "mouse",
      clientX: 200,
      clientY: 200,
    });
    expect(onSelectPin).toHaveBeenCalledWith("pin-1");
  });

  it("permite ao mestre alternar 'Como jogador' ocultando rascunho e pins secretos", async () => {
    const campaignId = "11111111-1111-4111-8111-111111111111";
    const now = "2026-12-24T05:00:00.000Z";
    const mockPayload: GmWorldMapPayload = {
      role: "gm",
      campaignTitle: "Campanha Piloto",
      activeMap: {
        id: "22222222-2222-4222-8222-222222222222",
        campaignId,
        name: "Atlas de Teste",
        description: "",
        assetId: "33333333-3333-4333-8333-333333333333",
        imageUrl: `/api/mesa/${campaignId}/assets/33333333-3333-4333-8333-333333333333/file`,
        imageWidth: 3840,
        imageHeight: 2161,
        status: "published",
        visibility: "public",
        version: 1,
        revision: 2,
        needsAnchorReview: false,
        previousVersionId: null,
        pinCount: 2,
        publicPinCount: 1,
        publishedAt: now,
        archivedAt: null,
        createdAt: now,
        updatedAt: now,
        pins: [
          {
            id: "pin-public",
            campaignId,
            worldMapId: "22222222-2222-4222-8222-222222222222",
            locationId: "loc-pub",
            linkedMapId: null,
            x: 0.25,
            y: 0.35,
            labelOverride: null,
            pinStyle: "city",
            visibility: "public",
            anchorStatus: "confirmed",
            revision: 1,
            archivedAt: null,
            createdAt: now,
            updatedAt: now,
          },
          {
            id: "pin-secret",
            campaignId,
            worldMapId: "22222222-2222-4222-8222-222222222222",
            locationId: null,
            linkedMapId: null,
            x: 0.6433,
            y: 0.2769,
            labelOverride: "Santuário Oculto",
            pinStyle: "secret",
            visibility: "gm-secret",
            anchorStatus: "confirmed",
            notes: "Só GM vê isso",
            revision: 1,
            archivedAt: null,
            createdAt: now,
            updatedAt: now,
          },
        ],
      },
      versions: [
        {
          id: "22222222-2222-4222-8222-222222222222",
          campaignId,
          name: "Atlas de Teste",
          description: "",
          assetId: "33333333-3333-4333-8333-333333333333",
          imageUrl: `/api/mesa/${campaignId}/assets/33333333-3333-4333-8333-333333333333/file`,
          imageWidth: 3840,
          imageHeight: 2161,
          status: "published",
          visibility: "public",
          version: 1,
          revision: 2,
          needsAnchorReview: false,
          previousVersionId: null,
          pinCount: 2,
          publicPinCount: 1,
          publishedAt: now,
          archivedAt: null,
          createdAt: now,
          updatedAt: now,
        },
      ],
      locations: [
        {
          id: "loc-pub",
          campaignId,
          parentLocationId: null,
          name: "Thalenor",
          kind: "settlement",
          visibility: "public",
          publicDescription: "Cidade portuária.",
          tags: [],
          revision: 1,
          archivedAt: null,
          createdAt: now,
          updatedAt: now,
        },
      ],
      npcs: [],
      tacticalMaps: [],
      availableAssets: [],
      r2Configured: true,
      pilotArtAvailable: false,
      pilotArtInfo: null,
    };

    fetchMock.mockImplementation(async () =>
      new Response(JSON.stringify(mockPayload), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );

    render(<WorldMapPageClient campaignId={campaignId} />);

    await waitFor(() => expect(screen.getAllByText("Thalenor").length).toBeGreaterThan(0));
    expect(screen.getAllByText("Santuário Oculto").length).toBeGreaterThan(0);

    // Coordenadas criadas por clique/drag podem ter quatro casas; a validação HTML
    // deve permitir salvá-las sem arredondamento manual.
    const pin = screen.getByRole("button", { name: /Santuário Oculto.*oculto para jogadores/i });
    fireEvent.pointerDown(pin, { button: 0, pointerId: 2, pointerType: "mouse", clientX: 200, clientY: 200 });
    fireEvent.pointerUp(pin, { button: 0, pointerId: 2, pointerType: "mouse", clientX: 200, clientY: 200 });
    const x = await screen.findByRole("spinbutton", { name: "X (0..1)" }) as HTMLInputElement;
    const y = screen.getByRole("spinbutton", { name: "Y (0..1)" }) as HTMLInputElement;
    expect([x.value, y.value]).toEqual(["0.6433", "0.2769"]);
    expect(x.validity.stepMismatch).toBe(false);
    expect(y.validity.stepMismatch).toBe(false);
    expect(x.form?.checkValidity()).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Salvar ponto" }));
    await waitFor(() => expect(fetchMock.mock.calls.some(([url, init]) =>
      typeof url === "string" && url.endsWith("/pins/pin-secret") &&
      init?.method === "PATCH" && JSON.parse(init.body as string).x === 0.6433 &&
      JSON.parse(init.body as string).y === 0.2769,
    )).toBe(true));
    await screen.findByText("Ponto atualizado.");
    fireEvent.click(screen.getByRole("button", { name: "Fechar detalhes do ponto" }));

    // Ativa prévia "Como jogador" -> pin secreto desaparece imediatamente
    fireEvent.click(screen.getByRole("button", { name: "Como jogador" }));
    expect(screen.getByText(/Prévia: Como jogador/i)).toBeTruthy();
    expect(screen.queryByText("Santuário Oculto")).toBeNull();
    expect(screen.getAllByText("Thalenor").length).toBeGreaterThan(0);
  });
});
