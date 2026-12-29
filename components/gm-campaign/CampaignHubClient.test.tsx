/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CampaignHubClient } from "./CampaignHubClient";
import { computeAnimalCompanionSheet, type AnimalCompanionRecord } from "@/lib/rules/companions";
import { projectCompanionForViewer } from "@/lib/server/companions/store";
import type { CharacterBuild } from "@/lib/rules/types";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock("@/components/ArenaBoard3D", () => ({
  ArenaBoard3D: () => <div data-testid="arena-board-3d" />,
}));

vi.mock("@/components/TokenPreview", () => ({ TokenPreview: () => <div data-testid="token-preview" /> }));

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
  it("monta a ficha do Dino somente no herói próprio da campanha e respeita o bloqueio do servidor", async () => {
    const campaignId = "11111111-1111-4111-8111-111111111111";
    const heroId = "hero-campaign-summit-qa";
    const userId = "owner-campaign-summit-qa";
    const timestamp = "2026-12-29T14:00:00.000Z";
    const build: CharacterBuild = {
      id: heroId, name: "Summit QA", ownerId: userId, raceId: "human", classId: "druid", level: 13,
      classes: [{ classId: "druid", level: 8 }, { classId: "warshaper", level: 5 }], alignment: "NB",
      baseScores: { str: 16, dex: 16, con: 14, int: 12, wis: 17, cha: 8 }, levelScores: { wis: 1 },
      skillRanks: {}, feats: ["natural-bond"], weaponId: "quarterstaff", armorId: "leather", shieldId: null,
      spells: [], xp: 0, goldCp: 200_000, shopRevision: 1,
    };
    const record: AnimalCompanionRecord = {
      id: "dino-campaign-qa", ownerContext: "gm_hero", ownerEntityId: heroId, ownerUserId: userId,
      campaignId, kind: "animal-companion", name: "Dino Campanha QA", speciesId: "fleshraker",
      miniId: "fleshraker-dino", status: "active", knownTricks: ["attack"], bonusTricks: [],
      feats: [], skillRanks: {}, vitals: { currentHp: 52, maxHp: 52, nonlethalDamage: 0, conditions: [], updatedAt: timestamp },
      revision: 1, createdAt: timestamp, updatedAt: timestamp,
    };
    const view = projectCompanionForViewer(record, computeAnimalCompanionSheet(build, record), "player");
    const response = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
    const hero = { id: heroId, name: build.name, classId: build.classId, level: build.level, build,
      vitals: { currentHp: 94, maxHpSnapshot: 94, nonlethalDamage: 0, conditions: [], updatedAt: timestamp } };
    let allowCompanions = true;
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url === `/api/mesa/${campaignId}`) return response({
        id: campaignId, title: "Campanha teste de companheiro", description: "", status: "active", revision: 1,
        settings: { version: 1, showEnemyHpToPlayers: false, allowPlayerFreeRoll: true, defaultAiDifficulty: "adventurer" },
        role: "player", you: userId, myHero: hero, members: [{ userId, role: "player", alias: "Druida", joinedAt: timestamp, hero }],
        sessions: [], invites: [], creatures: [], encounters: [], artifactsEnabled: false,
      });
      if (url === `/api/mesa/${campaignId}/overview`) return response({ error: "Sem overview" }, 503);
      if (url === `/api/companions?ownerContext=gm_hero&ownerEntityId=${heroId}`) return allowCompanions
        ? response({ companions: [
          { ...view, id: "global-qa", ownerContext: "character", name: "Dino Global NÃO" },
          { ...view, id: "peer-qa", ownerUserId: "another-user", name: "Dino Outro NÃO" },
          view,
        ] }) : response({ error: "Desabilitado" }, 503);
      if (url === `/api/companions/${record.id}/equipment`) return response({ error: "Equipamento indisponível durante combate" }, 403);
      return response([]);
    });
    render(<CampaignHubClient campaignId={campaignId} initialSection="sessions" />);
    await screen.findByText("Campanha teste de companheiro");
    expect(fetchMock.mock.calls.some(([url]) => String(url).startsWith("/api/companions?"))).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: /Abrir minha ficha/i }));
    expect(await screen.findByRole("region", { name: "Companheiro animal: Dino Campanha QA" })).toBeTruthy();
    expect(screen.queryByText("Dino Global NÃO")).toBeNull();
    expect(screen.queryByText("Dino Outro NÃO")).toBeNull();
    fireEvent.click(screen.getByTestId("open-companion-sheet"));
    expect(await screen.findByText("Equipamento indisponível durante combate")).toBeTruthy();
    expect(fetchMock.mock.calls.some(([url]) => String(url) === `/api/companions/${record.id}/equipment`)).toBe(true);
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes("ownerContext=character"))).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: /Ocultar ficha/i }));
    allowCompanions = false;
    fireEvent.click(screen.getByRole("button", { name: /Abrir minha ficha/i }));
    await waitFor(() => expect(fetchMock.mock.calls.filter(([url]) => String(url).startsWith("/api/companions?")).length).toBe(2));
    expect(screen.queryByTestId("open-companion-sheet")).toBeNull();
  });

});
