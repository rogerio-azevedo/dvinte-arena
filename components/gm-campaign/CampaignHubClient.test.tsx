/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CampaignHubClient } from "./CampaignHubClient";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock("@/components/ArenaBoard3D", () => ({
  ArenaBoard3D: () => <div data-testid="arena-board-3d" />,
}));

vi.mock("./MapPreview3D", () => ({
  MapPreview3D: () => <div data-testid="map-preview-3d" />,
}));

describe("CampaignHubClient (Onda B)", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("exibe navegação agrupada, Visão Geral de campanha retomada (0 mapas / 0 sessões) e permite abrir sessão em Espaço livre", async () => {
    const campaignId = "11111111-1111-4111-8111-111111111111";

    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url === `/api/mesa/${campaignId}`) {
        return new Response(
          JSON.stringify({
            id: campaignId,
            title: "As Cinzas do Primeiro Deus (fixture)",
            description: "Campanha retomada sem mapas iniciais.",
            status: "active",
            revision: 1,
            settings: {
              version: 1,
              showEnemyHpToPlayers: false,
              allowPlayerFreeRoll: true,
              defaultAiDifficulty: "heroic",
            },
            role: "gm",
            you: "gm-1",
            members: [
              {
                userId: "gm-1",
                role: "gm",
                alias: "Mestre",
                joinedAt: "2026-12-23T12:00:00.000Z",
                hero: null,
              },
            ],
            sessions: [],
            invites: [],
            creatures: [],
            encounters: [],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (url === `/api/mesa/${campaignId}/overview`) {
        return new Response(
          JSON.stringify({
            profile: {
              campaignId,
              mode: "resumed",
              worldName: "Terras Cinzentas",
              premisePrivate: "Premissa secreta do GM",
              rulesVariant: "D&D 3.5 SRD",
              progressionMethod: "milestone",
              startingLevel: 5,
              currentChapterId: "33333333-3333-4333-8333-333333333333",
              currentWhereWeAre: "Diante do Santuário das Cinzas",
              nextSessionNote: "Após 10/01/2027",
              narrativePending: [
                {
                  id: "h1",
                  text: "Descobrir quem rompeu o selo",
                  resolved: false,
                  visibility: "gm-secret",
                },
              ],
              revision: 2,
              updatedAt: "2026-12-23T18:00:00.000Z",
            },
            progress: {
              totalChapters: 3,
              notStarted: 0,
              inProgress: 1,
              completed: 2,
            },
            currentChapter: {
              id: "33333333-3333-4333-8333-333333333333",
              chapterNumber: 3,
              title: "Santuário das Cinzas",
              status: "in_progress",
              objective: "Investigar o altar",
              approxDateLabel: "Sessão 7",
            },
            counts: {
              chapters: 3,
              locations: 1,
              npcs: 2,
              entries: 1,
              rosterHeroes: 0,
              joinedHeroes: 0,
              creatures: 0,
              encounters: 0,
              sessions: 0,
            },
            roster: [],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      return new Response(JSON.stringify([]), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });

    render(<CampaignHubClient campaignId={campaignId} />);

    await waitFor(() =>
      expect(screen.getByText("As Cinzas do Primeiro Deus (fixture)")).toBeTruthy(),
    );

    // Visão Geral carrega com progresso e capítulo atual
    expect(screen.getByText(/Cap\. 3/i)).toBeTruthy();
    expect(screen.getByText("Santuário das Cinzas")).toBeTruthy();
    expect(screen.getByText(/2\/3 \(67%\)/)).toBeTruthy();
    expect(screen.getByText(/Descobrir quem rompeu o selo/)).toBeTruthy();

    // Navegação em abas hierárquicas (sem 12 abas comprimidas)
    const mesaTab = screen.getByRole("tab", { name: "Mesa & Visão Geral" });
    expect(screen.getByRole("link", { name: /Mesa 3D · Ensaio de ambientação/ }).getAttribute("href")).toBe(`/mesa/${campaignId}/acampamento`);
    const storyTab = screen.getByRole("tab", { name: "História & Mundo" });
    const prepTab = screen.getByRole("tab", { name: "Tático & Preparo" });
    expect(mesaTab.getAttribute("aria-selected")).toBe("true");
    expect(storyTab.getAttribute("aria-selected")).toBe("false");
    expect(prepTab.getAttribute("aria-selected")).toBe("false");

    // Teclado (ArrowRight) troca entre abas principais
    fireEvent.keyDown(mesaTab, { key: "ArrowRight" });
    expect(screen.getByRole("tab", { name: "História & Mundo" }).getAttribute("aria-selected")).toBe(
      "true",
    );
    fireEvent.keyDown(screen.getByRole("tab", { name: "História & Mundo" }), {
      key: "ArrowLeft",
    });

    // Vai para Sessões & Grupo e confirma que espaço padrão é "Espaço livre (sem mapa)"
    fireEvent.click(screen.getByRole("tab", { name: /Sessões & Grupo/i }));
    const select = screen.getByLabelText(/Espaço inicial/i) as HTMLSelectElement;
    expect(select.value).toBe("__blank_theater__");
  });

  it("abre diretamente a aba Mapas e Cenas quando recebe initialSection/initialMapId e atualiza quando as props mudam", async () => {
    const campaignId = "11111111-1111-4111-8111-111111111111";
    const mapId = "44444444-4444-4444-8444-444444444444";

    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url === `/api/mesa/${campaignId}`) {
        return new Response(
          JSON.stringify({
            id: campaignId,
            title: "Campanha Link Mapa",
            description: "",
            status: "active",
            revision: 1,
            settings: {
              version: 1,
              showEnemyHpToPlayers: false,
              allowPlayerFreeRoll: true,
              defaultAiDifficulty: "heroic",
            },
            role: "gm",
            you: "gm-1",
            members: [],
            sessions: [],
            creatures: [],
            encounters: [],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (url === `/api/mesa/${campaignId}/overview`) {
        return new Response(
          JSON.stringify({
            profile: {
              campaignId,
              mode: "fresh",
              worldName: "",
              premisePrivate: "",
              rulesVariant: "D&D 3.5 SRD",
              progressionMethod: "milestone",
              startingLevel: 1,
              currentChapterId: null,
              currentWhereWeAre: "",
              nextSessionNote: "",
              narrativePending: [],
              revision: 1,
              updatedAt: "2026-12-23T12:00:00.000Z",
            },
            progress: { totalChapters: 0, notStarted: 0, inProgress: 0, completed: 0 },
            currentChapter: null,
            counts: {
              chapters: 0,
              locations: 0,
              npcs: 0,
              entries: 0,
              rosterHeroes: 0,
              joinedHeroes: 0,
              creatures: 0,
              encounters: 0,
              sessions: 0,
            },
            roster: [],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (url === `/api/mesa/${campaignId}/maps/${mapId}`) {
        return new Response(
          JSON.stringify({
            id: mapId,
            campaignId,
            title: "Pátio Deep Link",
            description: "",
            category: "ruin",
            status: "published",
            favorite: false,
            sourcePresetId: null,
            tags: [],
            width: 18,
            height: 12,
            hasVerticality: false,
            thumbnailSvg: null,
            latestRevisionId: "55555555-5555-4555-8555-555555555555",
            latestRevisionNumber: 2,
            revision: 2,
            archivedAt: null,
            updatedAt: "2026-12-23T12:00:00.000Z",
            createdAt: "2026-12-23T12:00:00.000Z",
            draft: {
              schemaVersion: 1,
              title: "Pátio Deep Link",
              width: 18,
              height: 12,
              cellMeters: 1.5,
              floor: { color: "#4f4a43", style: "stone" },
              ambientLight: "dim",
              walls: [],
              doors: [],
              props: [],
              elevations: [],
              spawns: [],
              secretZones: [],
              notes: [],
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      return new Response(JSON.stringify([]), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });

    const { rerender } = render(
      <CampaignHubClient
        campaignId={campaignId}
        initialSection="maps"
        initialMapId={mapId}
      />,
    );

    await waitFor(() =>
      expect((screen.getByLabelText(/Título do mapa/i) as HTMLInputElement).value).toBe(
        "Pátio Deep Link",
      ),
    );

    // Navegação por prop para Encontros & Ensaio sincroniza a aba corretamente
    rerender(
      <CampaignHubClient
        campaignId={campaignId}
        initialSection="encounters"
      />,
    );
    await waitFor(() =>
      expect(screen.getByText(/Adicionar unidades ao encontro/i)).toBeTruthy(),
    );
  });

  it("abre diretamente o editor da cena quando recebe initialSceneId (deep link Fatia 2B)", async () => {
    const campaignId = "11111111-1111-4111-8111-111111111111";
    const sceneId = "66666666-6666-4666-8666-666666666666";

    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url === `/api/mesa/${campaignId}`) {
        return new Response(
          JSON.stringify({
            id: campaignId,
            title: "Campanha Deep Link Cena",
            description: "",
            status: "active",
            revision: 1,
            settings: {
              version: 1,
              showEnemyHpToPlayers: false,
              allowPlayerFreeRoll: true,
              defaultAiDifficulty: "heroic",
            },
            role: "gm",
            you: "gm-1",
            members: [],
            sessions: [],
            creatures: [],
            encounters: [],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (url === `/api/mesa/${campaignId}/overview`) {
        return new Response(
          JSON.stringify({
            profile: {
              campaignId,
              mode: "fresh",
              worldName: "",
              premisePrivate: "",
              rulesVariant: "D&D 3.5 SRD",
              progressionMethod: "milestone",
              startingLevel: 1,
              currentChapterId: null,
              currentWhereWeAre: "",
              nextSessionNote: "",
              narrativePending: [],
              revision: 1,
              updatedAt: "2026-12-24T12:00:00.000Z",
            },
            progress: { totalChapters: 0, notStarted: 0, inProgress: 0, completed: 0 },
            currentChapter: null,
            counts: {
              chapters: 0,
              locations: 0,
              npcs: 0,
              entries: 0,
              rosterHeroes: 0,
              joinedHeroes: 0,
              creatures: 0,
              encounters: 0,
              sessions: 0,
            },
            roster: [],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (url === `/api/mesa/${campaignId}/scenes`) {
        return new Response(
          JSON.stringify([
            {
              id: sceneId,
              campaignId,
              chapterId: null,
              locationId: null,
              title: "Nave do Sino Rachado",
              kind: "exploration",
              sortOrder: 0,
              status: "draft",
              visibility: "gm-secret",
              mapRef: { kind: "blank", mode: "theater", title: "Espaço livre" },
              linkedEncounterId: null,
              npcIds: [],
              publicDescription: "Salão abobadado",
              gmNotes: "Notas secretas",
              clues: [],
              traps: [],
              cues: [],
              revision: 1,
              archivedAt: null,
              updatedAt: "2026-12-24T12:00:00.000Z",
            },
          ]),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      return new Response(JSON.stringify([]), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });

    render(
      <CampaignHubClient
        campaignId={campaignId}
        initialSection="maps"
        initialView="scenes"
        initialSceneId={sceneId}
      />,
    );

    await waitFor(() =>
      expect(screen.getByDisplayValue("Nave do Sino Rachado")).toBeTruthy(),
    );
  });
});
