/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GmLocation } from "@/lib/game/gm-campaign/organizer";
import type {
  GmWorldMapPayload,
  GmWorldMapPin,
  GmWorldMapRoute,
} from "@/lib/game/gm-campaign/world-map";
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

  it("renderiza camada de névoa leve, rotas editáveis, marcador do grupo e painel rico (capítulos, imagens, mapa tático e link compartilhável)", async () => {
    const campaignId = "11111111-1111-4111-8111-111111111111";
    const now = "2026-12-24T12:00:00.000Z";
    const pinId = "pin-lotharan";
    const routeActive: GmWorldMapRoute = {
      id: "route-neruun",
      campaignId,
      worldMapId: "22222222-2222-4222-8222-222222222222",
      name: "Lotharan → Pântano de Neruun",
      fromPinId: pinId,
      toPinId: null,
      waypoints: [
        { x: 0.63, y: 0.36 },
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
      publicNotes: "Três dias de viagem pela estrada sul.",
      privateHazards: "SEGREDO_PERIGO_NERUUN",
      isCurrentRoute: true,
      revision: 1,
      archivedAt: null,
      createdAt: now,
      updatedAt: now,
    };

    const routeDraft: GmWorldMapRoute = {
      ...routeActive,
      id: "route-tiraan",
      name: "Caminho até Tiraan",
      status: "draft",
      isCurrentRoute: false,
      privateHazards: "SEGREDO_TIRAAN",
    };

    const mockPayload: GmWorldMapPayload = {
      role: "gm",
      viewerUserId: "gm-1",
      campaignTitle: "As Cinzas do Primeiro Deus",
      activeMap: {
        id: "22222222-2222-4222-8222-222222222222",
        campaignId,
        name: "Atlas de Elathar",
        description: "",
        assetId: "33333333-3333-4333-8333-333333333333",
        imageUrl: `/api/mesa/${campaignId}/assets/33333333-3333-4333-8333-333333333333/file`,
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
        pinCount: 1,
        publicPinCount: 1,
        publishedAt: now,
        archivedAt: null,
        createdAt: now,
        updatedAt: now,
        pins: [
          {
            id: pinId,
            campaignId,
            worldMapId: "22222222-2222-4222-8222-222222222222",
            locationId: "loc-lotharan",
            linkedMapId: "tac-1",
            linkedMapVisibleToPlayers: true,
            linkedChapterIds: ["ch-1"],
            linkedAssetIds: ["img-1"],
            childWorldMapId: null,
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
            revision: 1,
            archivedAt: null,
            createdAt: now,
            updatedAt: now,
          },
        ],
        routes: [routeActive, routeDraft],
        partyState: {
          worldMapId: "22222222-2222-4222-8222-222222222222",
          campaignId,
          x: 0.54,
          y: 0.43,
          currentPinId: pinId,
          activeRouteId: routeActive.id,
          label: "Companhia de Caelum",
          statusNote: "Acampados no 2º dia",
          visibility: "public",
          revision: 1,
          updatedAt: now,
        },
        journeyEvents: [
          {
            id: "ev-1",
            campaignId,
            worldMapId: "22222222-2222-4222-8222-222222222222",
            routeId: routeActive.id,
            pinId,
            chapterId: "ch-1",
            kind: "camp",
            title: "Acampamento da Estrada Sul",
            dayLabel: "Dia 2",
            publicSummary: "Noite silenciosa sob a névoa.",
            privateNotes: "SEGREDO_ACAMPAMENTO",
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
          },
        ],
      },
      versions: [
        {
          id: "22222222-2222-4222-8222-222222222222",
          campaignId,
          name: "Atlas de Elathar",
          description: "",
          assetId: "33333333-3333-4333-8333-333333333333",
          imageUrl: `/api/mesa/${campaignId}/assets/33333333-3333-4333-8333-333333333333/file`,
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
          pinCount: 1,
          publicPinCount: 1,
          publishedAt: now,
          archivedAt: null,
          createdAt: now,
          updatedAt: now,
        },
      ],
      locations: [
        {
          id: "loc-lotharan",
          campaignId,
          parentLocationId: null,
          name: "Lotharan",
          kind: "settlement",
          visibility: "public",
          publicDescription: "Cidadela flutuante sobre as nuvens.",
          tags: [],
          revision: 1,
          archivedAt: null,
          createdAt: now,
          updatedAt: now,
        },
      ],
      npcs: [],
      chapters: [
        {
          id: "ch-1",
          chapterNumber: 1,
          title: "Partida de Lotharan",
          status: "in_progress",
          visibility: "public",
          objective: "Alcançar o Pântano de Neruun em três dias.",
          approxDateLabel: "Outono",
          sceneLocationIds: ["loc-lotharan"],
        },
      ],
      members: [
        { userId: "gm-1", alias: "Mestre", role: "gm" },
        { userId: "player-1", alias: "Kael", role: "player" },
      ],
      tacticalMaps: [
        {
          id: "tac-1",
          title: "Ponte das Nuvens",
          category: "city",
          status: "published",
        },
      ],
      availableAssets: [],
      pinAssets: [
        {
          id: "img-1",
          filename: "lotharan-vista.webp",
          mimeType: "image/webp",
          sizeBytes: 120_000,
          url: `/api/mesa/${campaignId}/assets/img-1/file`,
          kind: "handout-image",
          visibility: "public",
          createdAt: now,
        },
      ],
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

    // Névoa, rotas e marcador do grupo renderizam sobre o palco
    await waitFor(() => expect(screen.getByTestId("world-map-mist-overlay")).toBeTruthy());
    expect(screen.getByTestId("world-map-routes-overlay")).toBeTruthy();
    expect(screen.getByTestId("world-map-party-marker")).toBeTruthy();
    expect(screen.getByText(/Lotharan → Pântano de Neruun · 45 léguas · 3 dias/)).toBeTruthy();

    // Hover no pin NUNCA dispara chamadas de rede (nunca revela por hover)
    const callsBeforeHover = fetchMock.mock.calls.length;
    const pinButton = within(screen.getByTestId(`world-map-pin-${pinId}`)).getByRole("button");
    fireEvent.mouseEnter(pinButton);
    expect(fetchMock.mock.calls.length).toBe(callsBeforeHover);

    // Seleciona pin -> painel rico exibe capítulo, imagem, mapa tático, rota conectada e botão Copiar link
    fireEvent.pointerDown(pinButton, {
      button: 0,
      pointerId: 3,
      pointerType: "mouse",
      clientX: 300,
      clientY: 200,
    });
    fireEvent.pointerUp(pinButton, {
      button: 0,
      pointerId: 3,
      pointerType: "mouse",
      clientX: 300,
      clientY: 200,
    });
    expect((await screen.findAllByText(/Cap\. 1 · Partida de Lotharan/)).length).toBeGreaterThan(0);
    expect(screen.getAllByText("Ponte das Nuvens").length).toBeGreaterThan(0);
    expect(screen.getAllByText("lotharan-vista.webp").length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Copiar link do local" })).toBeTruthy();

    // Aba Jornada exibe onde o grupo parou + timeline
    fireEvent.click(screen.getByRole("tab", { name: /Jornada/i }));
    expect(await screen.findByText("Acampamento da Estrada Sul")).toBeTruthy();
    expect(screen.getByText(/SEGREDO_ACAMPAMENTO/)).toBeTruthy();

    // Prévia Como jogador remove rota rascunho e notas privadas da timeline!
    fireEvent.click(screen.getByRole("button", { name: "Como jogador" }));
    expect(screen.queryByText(/SEGREDO_ACAMPAMENTO/)).toBeNull();
    expect(screen.queryByText(/Caminho até Tiraan/)).toBeNull();
    expect(screen.getByText("Acampamento da Estrada Sul")).toBeTruthy();
  });

  it("abre automaticamente o pin autorizado via link interno ?pin=<id> sem iniciar combate", async () => {
    const campaignId = "11111111-1111-4111-8111-111111111111";
    const now = "2026-12-24T12:00:00.000Z";
    const pinId = "pin-deep-1";
    window.history.pushState({}, "", `/mesa/${campaignId}/mundo?pin=${pinId}`);

    const playerPayload: GmWorldMapPayload = {
      role: "player",
      viewerUserId: "player-1",
      campaignTitle: "Campanha Deep Link",
      activeMap: {
        id: "22222222-2222-4222-8222-222222222222",
        campaignId,
        name: "Atlas Publicado",
        description: "",
        assetId: "33333333-3333-4333-8333-333333333333",
        imageUrl: `/api/mesa/${campaignId}/assets/33333333-3333-4333-8333-333333333333/file`,
        imageWidth: 1920,
        imageHeight: 1080,
        status: "published",
        visibility: "public",
        mapScale: "world",
        fogEnabled: false,
        version: 1,
        revision: 1,
        needsAnchorReview: false,
        previousVersionId: null,
        pinCount: 1,
        publicPinCount: 1,
        publishedAt: now,
        archivedAt: null,
        createdAt: now,
        updatedAt: now,
        pins: [
          {
            id: pinId,
            campaignId,
            worldMapId: "22222222-2222-4222-8222-222222222222",
            locationId: "loc-1",
            linkedMapId: null,
            linkedMapVisibleToPlayers: false,
            linkedChapterIds: [],
            linkedAssetIds: [],
            childWorldMapId: null,
            x: 0.4,
            y: 0.23,
            labelOverride: null,
            pinStyle: "volcano",
            visibility: "public",
            revealScope: "public",
            revealedToUserIds: [],
            explorationStatus: "discovered",
            revealRadius: 0.12,
            discoveredAt: now,
            visitedAt: null,
            anchorStatus: "confirmed",
            revision: 1,
            archivedAt: null,
            createdAt: now,
            updatedAt: now,
          },
        ],
        routes: [],
        partyState: null,
        journeyEvents: [],
      },
      versions: [],
      locations: [
        {
          id: "loc-1",
          campaignId,
          parentLocationId: null,
          name: "Tiraan",
          kind: "dungeon",
          visibility: "public",
          publicDescription: "Ruínas vulcânicas ao norte.",
          tags: [],
          revision: 1,
          archivedAt: null,
          createdAt: now,
          updatedAt: now,
        },
      ],
      npcs: [],
      chapters: [],
      members: [],
      tacticalMaps: [],
      availableAssets: [],
      pinAssets: [],
      r2Configured: false,
      pilotArtAvailable: false,
      pilotArtInfo: null,
    };

    fetchMock.mockImplementation(async () =>
      new Response(JSON.stringify(playerPayload), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );

    render(<WorldMapPageClient campaignId={campaignId} />);
    expect(await screen.findByText("Ruínas vulcânicas ao norte.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Copiar link do local" })).toBeTruthy();
    window.history.pushState({}, "", "/");
  });

  it("Fatia 3: exibe marcador de encontro/acampamento do MCP no mapa para GM via ?event=<id> e oculta na prévia Como jogador", async () => {
    const campaignId = "11111111-1111-4111-8111-111111111111";
    const worldMapId = "22222222-2222-4222-8222-222222222222";
    const encId = "44444444-4444-4444-8444-444444444444";
    const evId = "55555555-5555-4555-8555-555555555555";
    const now = "2026-12-24T12:00:00.000Z";
    window.history.pushState({}, "", `/mesa/${campaignId}/mundo?worldMapId=${worldMapId}&event=${evId}`);

    const gmPayload: GmWorldMapPayload = {
      role: "gm",
      viewerUserId: "gm-1",
      campaignTitle: "Campanha Atlas MCP",
      activeMap: {
        id: worldMapId,
        campaignId,
        name: "Atlas de Elathar",
        description: "",
        assetId: "33333333-3333-4333-8333-333333333333",
        imageUrl: `/api/mesa/${campaignId}/assets/33333333-3333-4333-8333-333333333333/file`,
        imageWidth: 1920,
        imageHeight: 1080,
        status: "published",
        visibility: "public",
        mapScale: "world",
        fogEnabled: false,
        version: 1,
        revision: 1,
        needsAnchorReview: false,
        previousVersionId: null,
        pinCount: 0,
        publicPinCount: 0,
        publishedAt: now,
        archivedAt: null,
        createdAt: now,
        updatedAt: now,
        pins: [],
        routes: [],
        partyState: null,
        journeyEvents: [
          {
            id: evId,
            campaignId,
            worldMapId,
            routeId: null,
            pinId: null,
            chapterId: null,
            encounterId: encId,
            kind: "encounter",
            title: "Emboscada na Ponte de Neruun",
            dayLabel: "Noite 2",
            publicSummary: "Sinais suspeitos",
            privateNotes: "SEGREDO_EMBOSCADA",
            x: 0.5,
            y: 0.45,
            visibility: "gm-secret",
            revealScope: "gm-secret",
            revealedToUserIds: [],
            sortOrder: 1,
            occurredAt: now,
            revision: 1,
            archivedAt: null,
            createdAt: now,
            updatedAt: now,
          },
        ],
      },
      versions: [],
      locations: [],
      npcs: [],
      chapters: [],
      members: [],
      tacticalMaps: [],
      encounters: [
        {
          id: encId,
          title: "Emboscada na Ponte",
          draftRevision: 1,
          publishedVersion: 0,
          unitCount: 4,
        },
      ],
      availableAssets: [],
      pinAssets: [],
      r2Configured: false,
      pilotArtAvailable: false,
      pilotArtInfo: null,
    };

    fetchMock.mockImplementation(async () =>
      new Response(JSON.stringify(gmPayload), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );

    render(<WorldMapPageClient campaignId={campaignId} />);
    expect(await screen.findByText("Emboscada na Ponte de Neruun")).toBeTruthy();
    expect(screen.getByTestId(`world-map-journey-marker-${evId}`)).toBeTruthy();
    expect(screen.getByText(/Abrir encontro: Emboscada na Ponte/)).toBeTruthy();

    // Na prévia Como jogador, o marcador e o link desaparecem completamente
    fireEvent.click(screen.getByRole("button", { name: "Como jogador" }));
    expect(screen.queryByTestId(`world-map-journey-marker-${evId}`)).toBeNull();
    expect(screen.queryByText("Emboscada na Ponte de Neruun")).toBeNull();
    expect(screen.queryByText(/Abrir encontro:/)).toBeNull();
    window.history.pushState({}, "", "/");
  });
});
