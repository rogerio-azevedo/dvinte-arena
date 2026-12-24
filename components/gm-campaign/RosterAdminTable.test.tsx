/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GmCampaignOverview, GmRosterHero } from "@/lib/game/gm-campaign/organizer";
import { CampaignOverviewPanel } from "./CampaignOverviewPanel";
import type { CampaignJoinedMember } from "./RosterHeroDetailDrawer";

const CAMPAIGN_ID = "11111111-1111-4111-8111-111111111111";
const ROSTER_HERO_ID = "22222222-2222-4222-8222-222222222222";
const LINKED_ROSTER_ID = "33333333-3333-4333-8333-333333333333";
const LINKED_HERO_ID = "44444444-4444-4444-8444-444444444444";
const NOW = "2026-12-24T15:00:00.000Z";

const JUSTICIAR_ROSTER: GmRosterHero = {
  id: ROSTER_HERO_ID,
  campaignId: CAMPAIGN_ID,
  name: "Valen Pedraforte",
  playerLabel: "Jogador A",
  raceId: "human",
  classId: "fighter",
  level: 13,
  build: {
    id: ROSTER_HERO_ID,
    name: "Valen Pedraforte",
    raceId: "human",
    classId: "fighter",
    level: 13,
    classes: [
      { classId: "fighter", level: 7 },
      { classId: "justiciar", level: 6 },
    ],
    deityId: "pelor",
    alignment: "LB",
    pointBuyBudget: 32,
    baseScores: { str: 16, dex: 12, con: 16, int: 14, wis: 10, cha: 8 },
    levelScores: { str: 1, dex: 2 },
    skillRanks: {
      "gather-information": 8,
      survival: 6,
      "search": 5,
    },
    feats: [
      "power-attack",
      "weapon-focus",
      "weapon-specialization",
      "track",
      "skill-focus",
      "improved-critical",
    ],
    weaponFocusId: "greatsword",
    skillFocusId: "gather-information",
    weaponId: "plus1-greatsword",
    armorId: "plus1-full-plate",
    shieldId: null,
    bag: ["manacles-masterwork", "rope-silk-50-ft"],
    spells: [],
    xp: 78000,
    goldCp: 12500,
  },
  vitals: {
    currentHp: 121,
    maxHpSnapshot: 121,
    nonlethalDamage: 8,
    conditions: [],
    updatedAt: NOW,
  },
  publicSummary: "Caçador de recompensas leal especializado em captura não letal.",
  privateNotes: "NOTA_CONFIDENCIAL_APENAS_MESTRE_XYZ",
  claimedByUserId: null,
  linkedHeroId: null,
  revision: 3,
  archivedAt: null,
  createdAt: NOW,
  updatedAt: NOW,
};

const LINKED_ROSTER: GmRosterHero = {
  id: LINKED_ROSTER_ID,
  campaignId: CAMPAIGN_ID,
  name: "Lyra Alvorada",
  playerLabel: "Jogadora B",
  raceId: "elf",
  classId: "cleric",
  level: 12,
  build: {
    id: LINKED_ROSTER_ID,
    name: "Lyra Alvorada",
    raceId: "elf",
    classId: "cleric",
    level: 12,
    alignment: "NB",
    baseScores: { str: 10, dex: 12, con: 12, int: 12, wis: 16, cha: 14 },
    skillRanks: { concentration: 12 },
    feats: ["toughness"],
    weaponId: "heavy-mace",
    armorId: "chain-shirt",
    shieldId: "heavy-steel",
    spells: ["cure-light-wounds"],
    xp: 66000,
  },
  vitals: {
    currentHp: 80,
    maxHpSnapshot: 84,
    conditions: [],
    updatedAt: NOW,
  },
  publicSummary: "Sacerdotisa da luz conectada à mesa.",
  privateNotes: "SEGREDO_LYRA_GM",
  claimedByUserId: "user-b",
  linkedHeroId: LINKED_HERO_ID,
  revision: 2,
  archivedAt: null,
  createdAt: NOW,
  updatedAt: NOW,
};

function makeOverview(roster: GmRosterHero[]): GmCampaignOverview {
  return {
    profile: {
      campaignId: CAMPAIGN_ID,
      mode: "resumed",
      worldName: "Terras Cinzentas",
      rulesVariant: "D&D 3.5 SRD",
      progressionMethod: "milestone",
      startingLevel: 12,
      currentChapterId: null,
      currentWhereWeAre: "Acampamento antes das ruínas.",
      nextSessionNote: "",
      narrativePending: [],
      revision: 1,
      updatedAt: NOW,
    },
    progress: { totalChapters: 0, notStarted: 0, inProgress: 0, completed: 0 },
    currentChapter: null,
    counts: {
      chapters: 0,
      locations: 0,
      npcs: 0,
      entries: 0,
      rosterHeroes: roster.length,
      joinedHeroes: 1,
      creatures: 0,
      encounters: 0,
      sessions: 0,
    },
    roster,
  };
}

describe("Elenco da Campanha — tabela administrativa e drawer lateral (padrão NPCs)", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("exibe tabela densa com multiclasse, raça traduzida e sem bloco inline de notas privadas; abre drawer com História, Ficha (Justiciar) e Inventário", async () => {
    const onRefresh = vi.fn(async () => undefined);
    const joinedMembers: CampaignJoinedMember[] = [
      {
        userId: "user-b",
        role: "player",
        alias: "Beatriz",
        hero: {
          id: LINKED_HERO_ID,
          name: "Lyra Alvorada",
          classId: "cleric",
          level: 12,
          vitals: { currentHp: 74, maxHpSnapshot: 84, conditions: [] },
          build: LINKED_ROSTER.build,
        },
      },
    ];

    render(
      <CampaignOverviewPanel
        campaignId={CAMPAIGN_ID}
        isGm={true}
        overview={makeOverview([JUSTICIAR_ROSTER, LINKED_ROSTER])}
        joinedMembers={joinedMembers}
        onRefresh={onRefresh}
        onNavigate={vi.fn()}
      />,
    );

    // Unifica Lyra (roster linkedHeroId + joinedMembers) sem duplicar: total = 2
    expect(screen.getByText("Elenco da Campanha (2)")).toBeTruthy();

    const table = screen.getByRole("table");
    const rows = within(table).getAllByRole("row");
    expect(rows).toHaveLength(3); // thead + 2 heróis (sem duplicação)

    // Mostra classe multiclasse e raça em português, nunca slug cru nem nota privada inline
    expect(within(table).getByText("Guerreiro 7 / Justiciar 6")).toBeTruthy();
    expect(within(table).getByText(/Humano · Nível 13 · Multiclasse/)).toBeTruthy();
    expect(within(table).getByText("Conectado")).toBeTruthy();
    expect(within(table).getByText("Beatriz")).toBeTruthy();
    expect(within(table).queryByText(/NOTA_CONFIDENCIAL_APENAS_MESTRE_XYZ/)).toBeNull();
    expect(within(table).queryByText(/human · fighter/)).toBeNull();

    // Abre Drawer na aba História
    const storyBtn = within(table).getByRole("button", {
      name: "Abrir história e notas de Valen Pedraforte",
    });
    fireEvent.click(storyBtn);

    const dialog = screen.getByRole("dialog", { name: "Detalhes de Valen Pedraforte" });
    expect(within(dialog).getByText(/Informação pública/)).toBeTruthy();
    expect(within(dialog).getByText(/Caçador de recompensas leal/)).toBeTruthy();
    expect(within(dialog).getByText(/Notas privadas do Mestre/)).toBeTruthy();
    expect(within(dialog).getByText(/NOTA_CONFIDENCIAL_APENAS_MESTRE_XYZ/)).toBeTruthy();

    // Troca para aba Ficha e verifica capacidades do Justiciar + talentos contextualizados
    fireEvent.click(within(dialog).getByRole("tab", { name: "Ficha" }));
    expect(within(dialog).getByText(/Capacidades do Justiciar \(nv 6\)/)).toBeTruthy();
    expect(within(dialog).getByText(/Nv 1 · Sob Custódia \(Ext\)/)).toBeTruthy();
    expect(within(dialog).getByText(/Nv 2 · Ataque Incapacitante/)).toBeTruthy();
    expect(within(dialog).getByText(/Foco em Arma \(Espada larga\)/i)).toBeTruthy();
    expect(within(dialog).getByText(/Foco em Perícia \(Obter Informação\)/i)).toBeTruthy();

    // Troca para aba Inventário e verifica equipamento e mochila estruturados
    fireEvent.click(within(dialog).getByRole("tab", { name: "Inventário" }));
    expect(within(dialog).getByText(/Equipamento principal/)).toBeTruthy();
    expect(within(dialog).getByText(/Espada larga \+1/i)).toBeTruthy();
    expect(within(dialog).getByText(/Algemas obra-prima/i)).toBeTruthy();
    expect(within(dialog).getByText(/Corda de seda/i)).toBeTruthy();
  });

  it("permite edição inline pelo Mestre via PATCH preservando a ficha multiclasse e abre automaticamente com initialRosterId", async () => {
    const onRefresh = vi.fn(async () => undefined);
    let capturedBody: Record<string, unknown> | null = null;

    fetchMock.mockImplementation(async (input, init) => {
      if (
        String(input) === `/api/mesa/${CAMPAIGN_ID}/roster/${ROSTER_HERO_ID}` &&
        init?.method === "PATCH"
      ) {
        capturedBody = JSON.parse(String(init.body)) as Record<string, unknown>;
        return new Response(JSON.stringify({ ...JUSTICIAR_ROSTER, revision: 4 }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response(JSON.stringify({}), { status: 200 });
    });

    render(
      <CampaignOverviewPanel
        campaignId={CAMPAIGN_ID}
        isGm={true}
        overview={makeOverview([JUSTICIAR_ROSTER])}
        joinedMembers={[]}
        initialRosterId={ROSTER_HERO_ID}
        onRefresh={onRefresh}
        onNavigate={vi.fn()}
      />,
    );

    // Drawer abre automaticamente pelo deep-link initialRosterId
    const dialog = screen.getByRole("dialog", { name: "Detalhes de Valen Pedraforte" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Editar" }));

    const playerInput = within(dialog).getByLabelText("Jogador responsável") as HTMLInputElement;
    fireEvent.change(playerInput, { target: { value: "André" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Salvar alterações" }));

    await waitFor(() => expect(onRefresh).toHaveBeenCalledTimes(1));
    expect(capturedBody).toMatchObject({
      name: "Valen Pedraforte",
      playerLabel: "André",
      expectedRevision: 3,
    });
    // Nunca envia classId/raceId/level para não sobrescrever a ficha multiclasse
    expect(capturedBody).not.toHaveProperty("classId");
    expect(capturedBody).not.toHaveProperty("raceId");
    expect(capturedBody).not.toHaveProperty("level");
  });

  it("isola notas privadas e controles de Mestre quando isGm é false", () => {
    const joinedWithoutBuild: CampaignJoinedMember[] = [
      {
        userId: "user-c",
        role: "player",
        alias: "Carlos",
        hero: {
          id: "55555555-5555-4555-8555-555555555555",
          name: "Theron",
          classId: "ranger",
          level: 10,
          vitals: { currentHp: 82, maxHpSnapshot: 82, conditions: [] },
        },
      },
    ];

    render(
      <CampaignOverviewPanel
        campaignId={CAMPAIGN_ID}
        isGm={false}
        overview={makeOverview([JUSTICIAR_ROSTER])}
        joinedMembers={joinedWithoutBuild}
        onRefresh={vi.fn(async () => undefined)}
        onNavigate={vi.fn()}
      />,
    );

    expect(screen.queryByRole("button", { name: /\+ Pré-cadastrar herói/ })).toBeNull();
    expect(screen.queryByText(/NOTA_CONFIDENCIAL_APENAS_MESTRE_XYZ/)).toBeNull();

    const table = screen.getByRole("table");
    // Abre Valen como jogador: vê informação pública, nunca notas privadas nem botão Editar
    fireEvent.click(
      within(table).getByRole("button", {
        name: "Abrir história e notas de Valen Pedraforte",
      }),
    );
    const dialog = screen.getByRole("dialog", { name: "Detalhes de Valen Pedraforte" });
    expect(within(dialog).getByText(/Caçador de recompensas leal/)).toBeTruthy();
    expect(within(dialog).queryByText(/NOTA_CONFIDENCIAL_APENAS_MESTRE_XYZ/)).toBeNull();
    expect(within(dialog).queryByText(/Notas privadas do Mestre/)).toBeNull();
    expect(within(dialog).queryByRole("button", { name: "Editar" })).toBeNull();

    // Fecha e abre Theron (outro jogador sem build enviada): exibe mensagem de ficha restrita
    fireEvent.click(within(dialog).getByRole("button", { name: "Fechar painel lateral" }));
    fireEvent.click(within(table).getByRole("button", { name: "Abrir ficha de Theron" }));
    const theronDialog = screen.getByRole("dialog", { name: "Detalhes de Theron" });
    expect(
      within(theronDialog).getByText(/Ficha mecânica completa visível apenas para o Mestre/),
    ).toBeTruthy();
  });
});
