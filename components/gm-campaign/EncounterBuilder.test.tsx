/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EncounterBuilder, type SavedEncounterSummary } from "./EncounterBuilder";

vi.mock("@/components/ArenaBoard3D", () => ({
  ArenaBoard3D: () => <div data-testid="arena-board-3d" />,
}));

describe("EncounterBuilder (Onda A)", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    fetchMock.mockReset();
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
});
