/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BoardSceneProps } from "@/lib/minis/board-scene";
import { EncounterBuilder, type SavedEncounterSummary } from "./EncounterBuilder";

let lastBoardProps: BoardSceneProps | null = null;

vi.mock("@/components/ArenaBoard3D", () => ({
  ArenaBoard3D: (props: BoardSceneProps) => {
    lastBoardProps = props;
    return <div data-testid="arena-board-3d" />;
  },
}));

describe("EncounterBuilder (Onda A)", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    fetchMock.mockReset();
    lastBoardProps = null;
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("inicia em quadro tático vazio (sem forçar Valdória/vertical-arena nem monstros hardcoded)", () => {
    render(
      <EncounterBuilder
        campaignId="11111111-1111-4111-8111-111111111111"
        partyBuilds={[]}
        creatures={[]}
        encounters={[]}
        onChanged={async () => {}}
      />,
    );

    const mapSelect = screen.getByLabelText(/Mapa do encontro/i) as HTMLSelectElement;
    expect(mapSelect.value).toBe("__blank_grid__");
    expect(screen.getByText(/Nenhuma unidade adicionada ainda/i)).toBeTruthy();
  });

  it("publica e ensaia sempre a edição atual do formulário (não um rascunho antigo no banco)", async () => {
    const savedEnc: SavedEncounterSummary = {
      id: "22222222-2222-4222-8222-222222222222",
      title: "Versão Antiga",
      draft: {
        schemaVersion: 1,
        title: "Versão Antiga",
        objective: "",
        publicDescription: "",
        mapPresetId: "blank:grid",
        mapRef: { kind: "blank", mode: "grid", width: 16, height: 12 },
        aiDifficulty: "heroic",
        units: [
          {
            unitId: "u-1",
            label: "Lobo 1",
            source: { kind: "srd", templateId: "wolf" },
            team: "monsters",
            position: { x: 10, y: 4 },
            control: "auto",
          },
        ],
      },
      latestRevisionId: null,
      latestRevisionNumber: 0,
      updatedAt: "2026-12-23T12:00:00.000Z",
    };

    const onChanged = vi.fn(async () => {});
    render(
      <EncounterBuilder
        campaignId="11111111-1111-4111-8111-111111111111"
        partyBuilds={[]}
        creatures={[]}
        encounters={[savedEnc]}
        onChanged={onChanged}
      />,
    );

    // Carrega o encontro salvo (editingId agora está preenchido)
    fireEvent.click(screen.getByRole("button", { name: /Versão Antiga/i }));

    // Altera o título no formulário SEM clicar em "Salvar rascunho"
    const titleInput = screen.getByLabelText(/Nome do encontro/i) as HTMLInputElement;
    fireEvent.change(titleInput, { target: { value: "Versão Editada Agora" } });
    expect(screen.getByText(/Alterações não salvas/i)).toBeTruthy();

    // 1) Publicar deve enviar o draft editado atual no body!
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ revisionNumber: 2 }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );

    fireEvent.click(screen.getByRole("button", { name: /Publicar revisão/i }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const [publishUrl, publishInit] = fetchMock.mock.calls[0]!;
    expect(String(publishUrl)).toBe(
      "/api/mesa/11111111-1111-4111-8111-111111111111/encontros/22222222-2222-4222-8222-222222222222",
    );
    const publishBody = JSON.parse(String(publishInit?.body)) as {
      action: string;
      draft?: { title: string };
    };
    expect(publishBody.action).toBe("publish");
    expect(publishBody.draft?.title).toBe("Versão Editada Agora");

    // 2) Edita novamente e clica em Ensaiar: deve enviar o novo draft no dry-run!
    fireEvent.change(titleInput, { target: { value: "Versão Para Ensaio" } });
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          simulatedParty: true,
          run: {
            title: "Versão Para Ensaio",
            combat: {
              seed: 1,
              rngState: 1,
              round: 1,
              turnIndex: 0,
              initiative: [{ id: "u-1", total: 10, dex: 12 }],
              combatants: [
                {
                  id: "u-1",
                  name: "Lobo 1",
                  team: "monsters",
                  hp: 13,
                  maxHp: 13,
                  position: { x: 10, y: 4 },
                  conditions: [],
                },
              ],
              map: { width: 16, height: 12, walls: [] },
              log: [],
              status: "active",
              actionLog: [],
            },
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );

    fireEvent.click(screen.getByRole("button", { name: /Ensaiar encontro/i }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    const [, dryRunInit] = fetchMock.mock.calls[1]!;
    const dryRunBody = JSON.parse(String(dryRunInit?.body)) as {
      action: string;
      draft?: { title: string };
    };
    expect(dryRunBody.action).toBe("dry-run");
    expect(dryRunBody.draft?.title).toBe("Versão Para Ensaio");
    expect(screen.getByText(/Ensaio \(Dry-run\) · Versão Para Ensaio/i)).toBeTruthy();
  });

  it("repassa customVisual e vision ao ArenaBoard3D, alterna Visão Mestre/Jogador, liga Fog local e opera Jogar ensaio sem gravar nada", async () => {
    const campaignId = "11111111-1111-4111-8111-111111111111";
    const mapId = "33333333-3333-4333-8333-333333333333";
    const revId = "44444444-4444-4444-8444-444444444444";

    const savedEnc: SavedEncounterSummary = {
      id: "22222222-2222-4222-8222-222222222222",
      title: "Pátio dos Guardas",
      draft: {
        schemaVersion: 1,
        title: "Pátio dos Guardas",
        objective: "",
        publicDescription: "",
        mapPresetId: `custom:${mapId}:${revId}`,
        mapRef: { kind: "custom", mapId, revisionId: revId },
        aiDifficulty: "heroic",
        units: [
          {
            unitId: "orc-1",
            label: "Guarda Orc 1",
            source: { kind: "srd", templateId: "orc" },
            team: "monsters",
            position: { x: 14, y: 5 },
            control: "auto",
          },
        ],
      },
      latestRevisionId: null,
      latestRevisionNumber: 0,
      updatedAt: "2026-12-23T12:00:00.000Z",
    };

    // 1) Carregamento da revisão do mapa customizado
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          id: revId,
          mapId,
          data: {
            schemaVersion: 1,
            mapId,
            revisionNumber: 2,
            publishedAt: "2026-12-23T12:00:00.000Z",
            draft: {
              schemaVersion: 1,
              title: "Pátio da Caravana",
              width: 18,
              height: 12,
              cellMeters: 1.5,
              floor: { color: "#4f4a43", style: "stone" },
              ambientLight: "darkness",
              walls: ["8,5"],
              doors: [],
              props: [
                {
                  id: "p-wagon",
                  kind: "wheelbarrow",
                  cell: "5,5",
                  scale: 1,
                  rotationDeg: 0,
                  blocksMovement: true,
                  blocksVision: false,
                  visibility: "public",
                },
                {
                  id: "p-secret",
                  kind: "chest",
                  cell: "13,2",
                  scale: 1,
                  rotationDeg: 0,
                  blocksMovement: true,
                  blocksVision: false,
                  visibility: "gm-secret",
                },
              ],
              elevations: [],
              spawns: [{ id: "sp-1", kind: "party", cell: "2,5" }],
              secretZones: [],
              notes: [],
            },
            compiledMap: { width: 18, height: 12, walls: ["5,5", "8,5", "13,2"], visionWalls: ["8,5"] },
            publicVisual: {
              width: 18,
              height: 12,
              floorColor: "#4f4a43",
              floorStyle: "stone",
              ambientLight: "darkness",
              walls: ["8,5"],
              doors: [],
              props: [],
              spawns: [],
            },
            partySpawns: [{ x: 2, y: 5 }],
            enemySpawns: [{ x: 14, y: 5 }],
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );

    render(
      <EncounterBuilder
        campaignId={campaignId}
        campaignSettings={{
          version: 1,
          showEnemyHpToPlayers: false,
          allowPlayerFreeRoll: true,
          defaultAiDifficulty: "heroic",
          fogOfWarDefaultMode: "off",
        }}
        partyBuilds={[]}
        creatures={[]}
        encounters={[savedEnc]}
        customMaps={[
          {
            id: mapId,
            campaignId,
            title: "Pátio da Caravana",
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
            latestRevisionId: revId,
            latestRevisionNumber: 2,
            revision: 2,
            archivedAt: null,
            updatedAt: "2026-12-23T12:00:00.000Z",
          },
        ]}
        onChanged={async () => {}}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Pátio dos Guardas/i }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

    // 2) Resposta do dry-run preservando customVisual e vision
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          simulatedParty: true,
          settings: {
            version: 1,
            showEnemyHpToPlayers: false,
            allowPlayerFreeRoll: true,
            defaultAiDifficulty: "heroic",
            fogOfWarDefaultMode: "off",
          },
          partyBuilds: [],
          run: {
            schemaVersion: 1,
            encounterId: savedEnc.id,
            revisionId: "dry-run",
            revisionNumber: 1,
            title: "Pátio dos Guardas",
            mapPresetId: `custom:${mapId}:${revId}`,
            mapRef: { kind: "custom", mapId, revisionId: revId },
            customVisual: {
              width: 18,
              height: 12,
              floorColor: "#4f4a43",
              floorStyle: "stone",
              ambientLight: "darkness",
              walls: ["8,5"],
              doors: [],
              props: [
                {
                  id: "p-wagon",
                  kind: "wheelbarrow",
                  cell: "5,5",
                  scale: 1,
                  rotationDeg: 0,
                  blocksMovement: true,
                  blocksVision: false,
                  visibility: "public",
                },
                {
                  id: "p-secret",
                  kind: "chest",
                  cell: "13,2",
                  scale: 1,
                  rotationDeg: 0,
                  blocksMovement: true,
                  blocksVision: false,
                  visibility: "gm-secret",
                },
              ],
              spawns: [{ id: "sp-1", kind: "party", cell: "2,5" }],
            },
            vision: {
              schemaVersion: 1,
              enabled: false,
              mode: "off",
              ambientLight: "darkness",
              lightSources: [],
              exploredByKey: {},
              gmOverride: { forcedVisible: [], forcedHidden: [] },
            },
            unitControl: { "orc-1": "auto" },
            hiddenUnits: [],
            creatureSnapshots: {},
            combat: {
              seed: 1,
              rngState: 1,
              round: 1,
              turnIndex: 0,
              initiative: [
                { id: "sim-1", total: 15, dex: 12 },
                { id: "orc-1", total: 8, dex: 10 },
              ],
              combatants: [
                {
                  id: "sim-1",
                  name: "Aldric",
                  raceId: "human",
                  team: "party",
                  kind: "hero",
                  size: "medium",
                  reachFeet: 5,
                  abilities: { str: 14, dex: 12, con: 12, int: 10, wis: 10, cha: 10 },
                  hp: 25,
                  maxHp: 25,
                  armorBonus: 4,
                  shieldBonus: 0,
                  naturalArmor: 0,
                  deflection: 0,
                  dodge: 0,
                  maxDex: null,
                  bab: 3,
                  initiativeBonus: 1,
                  saves: { fort: 4, ref: 2, will: 1 },
                  speed: 30,
                  attacks: [],
                  position: { x: 2, y: 5 },
                  conditions: [],
                  feats: [],
                  sneakAttackDice: 0,
                  spells: [],
                  spellSlots: [],
                  casterLevel: 0,
                  spellcasting: "none",
                  spellAbility: "int",
                  creatureType: "humanoid",
                  level: 3,
                  rageRemaining: 0,
                  rageRounds: 0,
                  rageHpBonus: 0,
                  smiteRemaining: 0,
                  smiteArmed: false,
                  layOnHands: 0,
                  uncannyDodge: false,
                  intelligence: 10,
                  cr: 3,
                  damageReduction: 0,
                  undead: false,
                  construct: false,
                  aooRemaining: 1,
                  usedStandard: false,
                  usedMove: false,
                  usedFullRound: false,
                  fiveFootStepUsed: false,
                  movedThisTurn: false,
                  movedFeet: 0,
                  flatFooted: false,
                },
                {
                  id: "orc-1",
                  name: "Guarda Orc 1",
                  team: "monsters",
                  kind: "monster",
                  size: "medium",
                  reachFeet: 5,
                  abilities: { str: 16, dex: 10, con: 12, int: 8, wis: 8, cha: 6 },
                  hp: 10,
                  maxHp: 10,
                  armorBonus: 2,
                  shieldBonus: 0,
                  naturalArmor: 0,
                  deflection: 0,
                  dodge: 0,
                  maxDex: null,
                  bab: 1,
                  initiativeBonus: 0,
                  saves: { fort: 2, ref: 0, will: -1 },
                  speed: 30,
                  attacks: [],
                  position: { x: 14, y: 5 },
                  conditions: [],
                  feats: [],
                  sneakAttackDice: 0,
                  spells: [],
                  spellSlots: [],
                  casterLevel: 0,
                  spellcasting: "none",
                  spellAbility: "int",
                  creatureType: "humanoid",
                  level: 1,
                  rageRemaining: 0,
                  rageRounds: 0,
                  rageHpBonus: 0,
                  smiteRemaining: 0,
                  smiteArmed: false,
                  layOnHands: 0,
                  uncannyDodge: false,
                  intelligence: 8,
                  cr: 0.5,
                  damageReduction: 0,
                  undead: false,
                  construct: false,
                  aooRemaining: 1,
                  usedStandard: false,
                  usedMove: false,
                  usedFullRound: false,
                  fiveFootStepUsed: false,
                  movedThisTurn: false,
                  movedFeet: 0,
                  flatFooted: false,
                },
              ],
              map: { width: 18, height: 12, walls: ["5,5", "8,5", "13,2"], visionWalls: ["8,5"] },
              log: [],
              status: "active",
              actionLog: [],
            },
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );

    fireEvent.click(screen.getByRole("button", { name: /Ensaiar encontro/i }));
    await waitFor(() => expect(screen.getByTestId("arena-board-3d")).toBeTruthy());

    // Visão Mestre: recebe customVisual completo (2 props + spawn) e ambos combatentes
    expect(lastBoardProps?.customVisual?.props).toHaveLength(2);
    expect(lastBoardProps?.customVisual?.spawns).toHaveLength(1);
    expect(lastBoardProps?.combat.combatants).toHaveLength(2);
    expect(lastBoardProps?.vision?.ambientLight).toBe("darkness");

    // Campanha está off: oferece botão local para testar fog no ensaio sem gravar nada
    fireEvent.click(screen.getByRole("button", { name: /Testar Fog no ensaio/i }));
    fireEvent.click(screen.getByRole("button", { name: /Como jogador/i }));

    // Vista Jogador com fog ligado no escuro: oculta prop secreto, spawns e Guarda Orc 1 fora de visão!
    expect(lastBoardProps?.customVisual?.props).toHaveLength(1);
    expect(lastBoardProps?.customVisual?.spawns).toEqual([]);
    expect(lastBoardProps?.vision?.enabled).toBe(true);
    expect(lastBoardProps?.combat.combatants.map((c) => c.id)).toEqual(["sim-1"]);

    // Alterna para "Jogar ensaio" e confirma highlights de movimento reais no tabuleiro 3D
    fireEvent.click(screen.getByRole("button", { name: /Jogar ensaio/i }));
    expect((lastBoardProps?.highlights.length ?? 0)).toBeGreaterThan(0);

    // Resetar e sair: ZERO chamadas extras de escrita ao servidor!
    fireEvent.click(screen.getByRole("button", { name: /Resetar ensaio/i }));
    fireEvent.click(screen.getByRole("button", { name: /^Sair$/i }));
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
