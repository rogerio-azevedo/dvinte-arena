/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GmLocation, GmNpc } from "@/lib/game/gm-campaign/organizer";
import type { GmCreatureSpec } from "@/lib/game/gm-campaign/types";
import { NpcLocationPanel } from "./NpcLocationPanel";

const CAMPAIGN_ID = "11111111-1111-4111-8111-111111111111";
const NOW = "2026-12-24T12:00:00.000Z";

const LOCATIONS: GmLocation[] = [
  {
    id: "loc-1",
    campaignId: CAMPAIGN_ID,
    parentLocationId: null,
    name: "Cidadela de Eldranor",
    kind: "settlement",
    visibility: "public",
    publicDescription: "Fortaleza branca nas alturas.",
    tags: [],
    revision: 1,
    archivedAt: null,
    createdAt: NOW,
    updatedAt: NOW,
  },
];

const CREATURES: GmCreatureSpec[] = [
  {
    id: "cr-caelum",
    name: "Caelum Dravaryn",
    kind: "npc-class",
    teamDefault: "party",
    revision: 2,
    createdAt: NOW,
    updatedAt: NOW,
    build: {
      id: "cr-caelum",
      name: "Caelum Dravaryn",
      raceId: "human",
      classId: "paladin",
      level: 16,
      alignment: "LB",
      baseScores: { str: 18, dex: 10, con: 14, int: 10, wis: 14, cha: 16 },
      skillRanks: { diplomacy: 10 },
      feats: ["power-attack"],
      weaponId: "longsword",
      armorId: "full-plate",
      shieldId: "plus5-heavy-steel",
      gear: { neck: "amulet-natural-armor-1" },
      bag: ["potion-cure-light-wounds"],
      spells: [],
      xp: 0,
      goldCp: 25000,
    },
  },
  {
    id: "cr-gaspar",
    name: "Gaspar StrongHorn",
    kind: "npc-class",
    teamDefault: "party",
    revision: 1,
    createdAt: NOW,
    updatedAt: NOW,
    build: {
      id: "cr-gaspar",
      name: "Gaspar StrongHorn",
      raceId: "human",
      classId: "fighter",
      level: 14,
      classes: [
        { classId: "fighter", level: 8 },
        { classId: "dragon-disciple", level: 6 },
      ],
      alignment: "NB",
      baseScores: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 12 },
      skillRanks: {},
      feats: ["power-attack"],
      weaponId: "greatsword",
      armorId: "full-plate",
      shieldId: null,
      spells: [],
      xp: 0,
    },
  },
];

const GM_NPCS: GmNpc[] = [
  {
    id: "npc-caelum",
    campaignId: CAMPAIGN_ID,
    locationId: "loc-1",
    creatureId: "cr-caelum",
    name: "Caelum Dravaryn",
    titleRole: "Escudo de Eldranor",
    portraitAssetId: "asset-caelum",
    portraitUrl: `/api/mesa/${CAMPAIGN_ID}/assets/asset-caelum/file`,
    portraitThumbUrl: `/api/mesa/${CAMPAIGN_ID}/assets/asset-caelum/file?variant=thumb`,
    faction: "Elandor",
    attitude: "ally",
    status: "alive",
    visibility: "gm-secret",
    publicDescription: "Paladino meio-dragão de armadura prateada.",
    secrets: "SEGREDO_CAELUM_RESTAURADO",
    goals: "Proteger os inocentes e aliados.",
    inventoryNotes:
      "Nota narrativa: entregou o Refletor Divino a Ramza e não porta mais o artefato.",
    tags: [],
    revision: 3,
    archivedAt: null,
    createdAt: NOW,
    updatedAt: NOW,
  },
  {
    id: "npc-gaspar",
    campaignId: CAMPAIGN_ID,
    locationId: null,
    creatureId: "cr-gaspar",
    name: "Gaspar StrongHorn",
    titleRole: "Guerreiro veterano — Discípulo do Dragão",
    portraitAssetId: null,
    portraitUrl: null,
    portraitThumbUrl: null,
    faction: "Guarda de Aço",
    attitude: "unknown",
    status: "alive",
    visibility: "gm-secret",
    publicDescription: "Combatente humano de elite.",
    tags: [],
    revision: 1,
    archivedAt: null,
    createdAt: NOW,
    updatedAt: NOW,
  },
  {
    id: "npc-narrativo",
    campaignId: CAMPAIGN_ID,
    locationId: "loc-1",
    creatureId: null,
    name: "Irmã Miriel",
    titleRole: "Cronista da Biblioteca",
    portraitAssetId: null,
    portraitUrl: null,
    portraitThumbUrl: null,
    faction: "Elandor",
    attitude: "friendly",
    status: "missing",
    visibility: "public",
    publicDescription: "Guarda os tomos antigos das Cinzas.",
    secrets: "SEGREDO_MIRIEL",
    goals: "OBJETIVO_MIRIEL",
    inventoryNotes: "INVENTARIO_NARRATIVO_MIRIEL",
    tags: [],
    revision: 2,
    archivedAt: null,
    createdAt: NOW,
    updatedAt: NOW,
  },
];

describe("NpcLocationPanel — tabela administrativa, drawers, retratos e isolamento do jogador", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    window.sessionStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("renderiza tabela densa de NPCs para o Mestre, sincroniza contadores e abre drawers de História, Ficha e Inventário sem duplicar ficha", async () => {
    const onCountsSynced = vi.fn();
    const onOverviewChanged = vi.fn(async () => undefined);
    const onCreaturesChanged = vi.fn(async () => undefined);
    let patchedCreatureId: string | null = null;

    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      if (url === `/api/mesa/${CAMPAIGN_ID}/npcs`) {
        return new Response(JSON.stringify(GM_NPCS), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      if (url === `/api/mesa/${CAMPAIGN_ID}/locations`) {
        return new Response(JSON.stringify(LOCATIONS), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      if (
        url === `/api/mesa/${CAMPAIGN_ID}/npcs/npc-narrativo` &&
        init?.method === "PATCH"
      ) {
        const body = JSON.parse(String(init.body)) as { creatureId?: string | null };
        patchedCreatureId = body.creatureId ?? null;
        return new Response(
          JSON.stringify({
            ...GM_NPCS[2],
            creatureId: patchedCreatureId,
            revision: 3,
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      return new Response(JSON.stringify([]), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });

    render(
      <NpcLocationPanel
        campaignId={CAMPAIGN_ID}
        isGm={true}
        creatures={CREATURES}
        onCountsSynced={onCountsSynced}
        onOverviewChanged={onOverviewChanged}
        onCreaturesChanged={onCreaturesChanged}
      />,
    );

    await waitFor(() =>
      expect(screen.getAllByText("Caelum Dravaryn").length).toBeGreaterThan(0),
    );

    // Contador sincronizado com a fonte ativa (3 NPCs, 1 local)
    expect(onCountsSynced).toHaveBeenCalledWith({ npcs: 3, locations: 1 });

    // Segredos NÃO aparecem inline esticando a tabela antes de abrir o drawer
    expect(screen.queryByText("SEGREDO_CAELUM_RESTAURADO")).toBeNull();

    // Multiclasse de Gaspar StrongHorn exibida sem inventar níveis
    expect(screen.getAllByText(/Guerreiro 8 \/ Discípulo do Dragão 6/i).length).toBeGreaterThan(0);

    // NPC narrativo sem ficha permanece válido
    expect(screen.getAllByText("Narrativo").length).toBeGreaterThan(0);

    // Fallback neutro (monograma) para Gaspar sem retrato, e botão de zoom para Caelum com retrato
    expect(screen.getAllByText("GS").length).toBeGreaterThan(0);
    const zoomBtn = screen.getAllByRole("button", {
      name: /Ampliar retrato de Caelum Dravaryn/i,
    })[0]!;
    fireEvent.click(zoomBtn);
    expect(
      screen.getByRole("dialog", { name: /Retrato ampliado de Caelum Dravaryn/i }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Fechar retrato ampliado/i }));

    // Abre drawer de História de Caelum -> separa informação pública e segredos do mestre
    fireEvent.click(
      screen.getByRole("button", { name: /Abrir história de Caelum Dravaryn/i }),
    );
    const drawer = screen.getByRole("dialog", { name: /Detalhes de Caelum Dravaryn/i });
    expect(within(drawer).getByText("Informação pública")).toBeTruthy();
    expect(within(drawer).getByText("SEGREDO_CAELUM_RESTAURADO")).toBeTruthy();
    expect(within(drawer).getByText("Proteger os inocentes e aliados.")).toBeTruthy();

    // Troca para aba Ficha dentro do drawer (reutiliza ficha existente sem chamar POST /creatures)
    fireEvent.click(within(drawer).getByRole("tab", { name: /^Ficha$/i }));
    expect(within(drawer).getAllByText(/Paladino 16/i).length).toBeGreaterThan(0);
    expect(within(drawer).getByText("Testes de Resistência")).toBeTruthy();
    expect(
      fetchMock.mock.calls.some(
        ([u, init]) => String(u).includes("/creatures") && init?.method === "POST",
      ),
    ).toBe(false);

    // Troca para aba Inventário -> itens mecânicos separados das notas narrativas
    fireEvent.click(within(drawer).getByRole("tab", { name: /Inventário/i }));
    expect(
      within(drawer).getByText("Equipamento e itens da ficha vinculada"),
    ).toBeTruthy();
    expect(within(drawer).getByText(/Espada longa/i)).toBeTruthy();
    expect(within(drawer).getByText(/Escudo pesado de aço \+5/i)).toBeTruthy();
    expect(within(drawer).getByText(/Amuleto de Armadura Natural \+1/i)).toBeTruthy();
    expect(within(drawer).getByText("250 PO")).toBeTruthy();
    expect(
      within(drawer).getByText("Notas narrativas de inventário (Só Mestre)"),
    ).toBeTruthy();
    expect(
      within(drawer).getByText(/entregou o Refletor Divino a Ramza/i),
    ).toBeTruthy();
    fireEvent.click(within(drawer).getByRole("button", { name: /Fechar painel lateral/i }));

    // Abre Ficha de NPC narrativo -> permite vincular ficha existente sem duplicar
    fireEvent.click(
      screen.getByRole("button", { name: /Vincular ou criar ficha para Irmã Miriel/i }),
    );
    const mirielDrawer = screen.getByRole("dialog", { name: /Detalhes de Irmã Miriel/i });
    expect(
      within(mirielDrawer).getByText(/NPC narrativo — sem ficha combatente vinculada/i),
    ).toBeTruthy();
    fireEvent.change(
      within(mirielDrawer).getByLabelText(/Vincular ficha existente/i),
      { target: { value: "cr-gaspar" } },
    );
    fireEvent.click(
      within(mirielDrawer).getByRole("button", { name: /Vincular ficha selecionada/i }),
    );
    await waitFor(() => expect(patchedCreatureId).toBe("cr-gaspar"));
    fireEvent.click(
      within(mirielDrawer).getByRole("button", { name: /Fechar painel lateral/i }),
    );

    // Filtro por visibilidade + persistência em sessionStorage
    fireEvent.change(screen.getByLabelText(/Filtrar por visibilidade/i), {
      target: { value: "public" },
    });
    expect(screen.queryByText("Caelum Dravaryn")).toBeNull();
    expect(screen.getAllByText("Irmã Miriel").length).toBeGreaterThan(0);

    // Desmonta e remonta -> mantém o filtro selecionado
    cleanup();
    render(
      <NpcLocationPanel
        campaignId={CAMPAIGN_ID}
        isGm={true}
        creatures={CREATURES}
        onOverviewChanged={onOverviewChanged}
      />,
    );
    await waitFor(() =>
      expect(screen.getAllByText("Irmã Miriel").length).toBeGreaterThan(0),
    );
    expect(screen.queryByText("Caelum Dravaryn")).toBeNull();
  });

  it("exibe para jogador somente apresentação pública mínima sem tabela administrativa, drawers, classe/nível ou dados secretos", async () => {
    const playerNpcs: GmNpc[] = [
      {
        id: "npc-narrativo",
        campaignId: CAMPAIGN_ID,
        locationId: "loc-1",
        creatureId: null,
        name: "Irmã Miriel",
        titleRole: "Cronista da Biblioteca",
        portraitAssetId: "asset-miriel-public",
        portraitUrl: `/api/mesa/${CAMPAIGN_ID}/assets/asset-miriel-public/file`,
        portraitThumbUrl: `/api/mesa/${CAMPAIGN_ID}/assets/asset-miriel-public/file?variant=thumb`,
        faction: "",
        attitude: "unknown",
        status: "unknown",
        visibility: "public",
        publicDescription: "Guarda os tomos antigos das Cinzas.",
        tags: [],
        revision: 2,
        archivedAt: null,
        createdAt: NOW,
        updatedAt: NOW,
      },
    ];

    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url === `/api/mesa/${CAMPAIGN_ID}/npcs`) {
        return new Response(JSON.stringify(playerNpcs), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response(JSON.stringify([]), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });

    render(
      <NpcLocationPanel
        campaignId={CAMPAIGN_ID}
        isGm={false}
        creatures={[]}
        initialNpcId="npc-narrativo"
        onOverviewChanged={async () => undefined}
      />,
    );

    await waitFor(() => expect(screen.getByText("Irmã Miriel")).toBeTruthy());
    expect(screen.getByText("Cronista da Biblioteca")).toBeTruthy();
    expect(screen.getByText("Guarda os tomos antigos das Cinzas.")).toBeTruthy();

    // Nenhum controle administrativo, drawer, botão de ficha/inventário ou filtro GM existe
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("button", { name: /Ficha/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /Inventário/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /História/i })).toBeNull();
    expect(screen.queryByText(/Arquivados/i)).toBeNull();
    expect(screen.queryByText(/Só GM/i)).toBeNull();
  });

  it("permite criar uma ficha combatente diretamente dentro do drawer de um NPC narrativo e vinculá-la sem sair de NPCs e locais", async () => {
    const onCreaturesChanged = vi.fn(async () => undefined);
    const createdCreatureId = "99999999-9999-4999-8999-999999999999";
    let createdPayloadName: string | null = null;
    let linkedCreatureId: string | null = null;

    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      if (url === `/api/mesa/${CAMPAIGN_ID}/npcs`) {
        return new Response(JSON.stringify([GM_NPCS[2]]), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      if (url === `/api/mesa/${CAMPAIGN_ID}/locations`) {
        return new Response(JSON.stringify(LOCATIONS), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      if (url === `/api/mesa/${CAMPAIGN_ID}/creatures` && init?.method === "POST") {
        const body = JSON.parse(String(init.body)) as { name: string };
        createdPayloadName = body.name;
        return new Response(
          JSON.stringify({
            id: createdCreatureId,
            name: body.name,
            kind: "npc-class",
            teamDefault: "party",
            revision: 1,
            createdAt: NOW,
            updatedAt: NOW,
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (
        url === `/api/mesa/${CAMPAIGN_ID}/npcs/npc-narrativo` &&
        init?.method === "PATCH"
      ) {
        const body = JSON.parse(String(init.body)) as { creatureId?: string | null };
        linkedCreatureId = body.creatureId ?? null;
        return new Response(
          JSON.stringify({ ...GM_NPCS[2], creatureId: linkedCreatureId, revision: 3 }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      return new Response(JSON.stringify([]), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });

    render(
      <NpcLocationPanel
        campaignId={CAMPAIGN_ID}
        isGm={true}
        creatures={CREATURES}
        onCreaturesChanged={onCreaturesChanged}
        onOverviewChanged={async () => undefined}
      />,
    );

    await waitFor(() =>
      expect(screen.getAllByText("Irmã Miriel").length).toBeGreaterThan(0),
    );

    fireEvent.click(
      screen.getByRole("button", { name: /Vincular ou criar ficha para Irmã Miriel/i }),
    );
    const drawer = screen.getByRole("dialog", { name: /Detalhes de Irmã Miriel/i });
    fireEvent.click(
      within(drawer).getByRole("button", { name: /\+ Criar nova ficha aqui/i }),
    );
    fireEvent.click(
      within(drawer).getByRole("button", { name: /Criar e vincular ao NPC/i }),
    );

    await waitFor(() => {
      expect(createdPayloadName).toBe("Irmã Miriel");
      expect(linkedCreatureId).toBe(createdCreatureId);
      expect(onCreaturesChanged).toHaveBeenCalled();
    });
  });
});
