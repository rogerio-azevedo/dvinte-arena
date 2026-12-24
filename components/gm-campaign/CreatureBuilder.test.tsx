/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GmNpc } from "@/lib/game/gm-campaign/organizer";
import type { GmCreatureSpec } from "@/lib/game/gm-campaign/types";
import { CreatureBuilder } from "./CreatureBuilder";

const CAMPAIGN_ID = "11111111-1111-4111-8111-111111111111";
const NOW = "2026-12-24T12:00:00.000Z";

const THARION_CREATURE: GmCreatureSpec = {
  id: "cr-tharion",
  name: "Tharion de Galdorim",
  kind: "npc-class",
  teamDefault: "party",
  revision: 3,
  createdAt: NOW,
  updatedAt: NOW,
  privateNotes:
    "NOTA_LONGA_ADJUDICACAO_THARION: Armadura completa exige respeitar falha arcana conforme regra do Mestre.",
  build: {
    id: "cr-tharion",
    name: "Tharion de Galdorim",
    raceId: "dwarf",
    classId: "fighter",
    level: 16,
    classes: [
      { classId: "fighter", level: 8 },
      { classId: "wizard", level: 5 },
      { classId: "eldritch-knight", level: 3 },
    ],
    alignment: "LB",
    baseScores: { str: 18, dex: 10, con: 16, int: 16, wis: 12, cha: 10 },
    skillRanks: {},
    feats: ["power-attack"],
    weaponId: "plus5-greatsword",
    armorId: "full-plate",
    shieldId: null,
    spells: [],
    xp: 0,
  },
};

const STANDALONE_MONSTER: GmCreatureSpec = {
  id: "cr-golem",
  name: "Sentinela das Cinzas",
  kind: "monster-override",
  teamDefault: "monsters",
  revision: 1,
  createdAt: NOW,
  updatedAt: NOW,
  privateNotes: "Guarda o portão leste em formação de falange.",
  monsterOverride: {
    baseTemplateId: "hobgoblin-1st-level-warrior",
    hp: 65,
    cr: 6,
    tacticalProfile: "soldier",
  },
};

const LINKED_NPCS: GmNpc[] = [
  {
    id: "npc-tharion",
    campaignId: CAMPAIGN_ID,
    locationId: null,
    creatureId: "cr-tharion",
    name: "Tharion de Galdorim",
    titleRole: "Mestre Forjador das Montanhas",
    portraitAssetId: "asset-tharion",
    portraitUrl: `/api/mesa/${CAMPAIGN_ID}/assets/asset-tharion/file`,
    portraitThumbUrl: `/api/mesa/${CAMPAIGN_ID}/assets/asset-tharion/file?variant=thumb`,
    faction: "Elandor",
    attitude: "friendly",
    status: "alive",
    visibility: "gm-secret",
    publicDescription: "Anão guerreiro e ferreiro.",
    tags: [],
    revision: 3,
    archivedAt: null,
    createdAt: NOW,
    updatedAt: NOW,
  },
];

describe("CreatureBuilder — tabela densa, separação de NPCs e drawer lateral", () => {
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

  it("oculta fichas vinculadas a NPCs por padrão, exibe tabela densa para monstros/tropas e permite revelar fichas de NPCs com multiclasse em português e drawer", async () => {
    const onOpenNpc = vi.fn();
    const onChanged = vi.fn(async () => undefined);

    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url === `/api/mesa/${CAMPAIGN_ID}/npcs?includeArchived=true`) {
        return new Response(JSON.stringify(LINKED_NPCS), {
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
      <CreatureBuilder
        campaignId={CAMPAIGN_ID}
        creatures={[THARION_CREATURE, STANDALONE_MONSTER]}
        onOpenNpc={onOpenNpc}
        onChanged={onChanged}
      />,
    );

    await waitFor(() =>
      expect(screen.getAllByText("Sentinela das Cinzas").length).toBeGreaterThan(0),
    );

    // Por padrão, Tharion (vinculado a NPC) não polui a tabela de Monstros & Tropas
    expect(screen.queryByText("Tharion de Galdorim")).toBeNull();
    expect(screen.getByText(/Mostrar fichas de NPCs \(1\)/i)).toBeTruthy();

    // Ativa o filtro opcional para ver fichas vinculadas a NPCs
    fireEvent.click(screen.getByLabelText(/Mostrar fichas de NPCs/i));
    expect(screen.getAllByText("Tharion de Galdorim").length).toBeGreaterThan(0);

    // Exibe multiclasse traduzida em português (nunca "fighter" cru)
    expect(screen.getAllByText(/Guerreiro 8 \/ Mago 5/i).length).toBeGreaterThan(0);
    expect(screen.queryByText(/Classe · fighter/i)).toBeNull();

    // Abre drawer de Notas sem esticar a tabela
    fireEvent.click(
      screen.getByRole("button", { name: /Abrir notas de Tharion de Galdorim/i }),
    );
    const drawer = screen.getByRole("dialog", { name: /Ficha de Tharion de Galdorim/i });
    expect(
      within(drawer).getByText(/NOTA_LONGA_ADJUDICACAO_THARION/i),
    ).toBeTruthy();

    // Troca para a aba Ficha combatente dentro do mesmo drawer
    fireEvent.click(within(drawer).getByRole("tab", { name: /Ficha combatente/i }));
    expect(within(drawer).getByText("Testes de Resistência")).toBeTruthy();

    // Botão "Abrir NPC →" navega direto para o NPC vinculado
    fireEvent.click(within(drawer).getByRole("button", { name: /Abrir NPC →/i }));
    expect(onOpenNpc).toHaveBeenCalledWith("npc-tharion");
  });

  it("mostra estado vazio orientativo quando todas as fichas pertencem a NPCs e abre deep link direto no drawer", async () => {
    const onOpenNpcsSection = vi.fn();

    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url === `/api/mesa/${CAMPAIGN_ID}/npcs?includeArchived=true`) {
        return new Response(JSON.stringify(LINKED_NPCS), {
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
      <CreatureBuilder
        campaignId={CAMPAIGN_ID}
        creatures={[THARION_CREATURE]}
        initialCreatureId="cr-tharion"
        onOpenNpcsSection={onOpenNpcsSection}
        onChanged={async () => undefined}
      />,
    );

    await waitFor(() =>
      expect(
        screen.getByText(/Nenhum monstro SRD customizado ou tropa genérica cadastrado ainda/i),
      ).toBeTruthy(),
    );

    // Deep link abre o drawer da ficha mesmo com showNpcSheets=false
    expect(
      screen.getByRole("dialog", { name: /Ficha de Tharion de Galdorim/i }),
    ).toBeTruthy();
  });
});
