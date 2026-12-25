// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RosterBlueprintImportModal } from "./RosterBlueprintImportModal";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const SAMPLE_ENVELOPE = JSON.stringify({
  campaignId: "11111111-2222-4333-8444-555555555555",
  seed: 777,
  roster: [
    {
      blueprint: {
        name: "Lyra Cinzenta",
        mode: "auto",
        raceId: "human",
        classId: "warlock",
        level: 6,
      },
      playerLabel: "Teste Jogador",
      idempotencyKey: "lyra-cinzenta-test-20261225",
      publicSummary: "Bruxa de teste",
      privateNotes: "Notas GM",
    },
    {
      blueprint: {
        name: "Bram Pedrafunda",
        mode: "auto",
        raceId: "dwarf",
        classId: "druid",
        level: 6,
      },
      playerLabel: "Outro Jogador",
      idempotencyKey: "bram-pedrafunda-test-20261225",
    },
  ],
});

describe("RosterBlueprintImportModal", () => {
  it("exige prévia no servidor antes de liberar commit e envia expectedPreviewHash real do servidor", async () => {
    const serverHash = "a".repeat(64);
    const fetchMock = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? "{}"));
      if (body.mode === "preview") {
        return new Response(
          JSON.stringify({
            ok: true,
            valid: true,
            incompleteDraft: false,
            status: "valid_with_warnings",
            seed: 777,
            previewHash: serverHash,
            rulesVersion: "phase-1c-full-srd-3.5-open-base",
            combatSummary: {
              hp: 42,
              canonicalHp: 38,
              hpDivergence: 4,
              ac: 16,
              touchAc: 12,
              flatFootedAc: 14,
              bab: 4,
              initiative: 2,
              speed: 30,
              saves: { fort: 4, ref: 4, will: 6 },
              casterLevel: 6,
              classSummary: "Bruxo 6",
              tacticalRole: "caster",
              tokenId: "mage",
            },
            budget: { budgetGp: 13000, spentGp: 9000, remainingGp: 4000 },
            errors: [],
            warnings: ["Aviso de revisão de teste"],
            supportBreakdown: { executable: [], sheetOnly: [], unsupported: [] },
            legacyReconciliation: null,
            previewText: "Prévia OK",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(
        JSON.stringify({
          ok: true,
          idempotentReplay: false,
          rosterHero: {
            id: "roster-new-1",
            campaignId: "11111111-2222-4333-8444-555555555555",
            name: "Lyra Cinzenta",
            playerLabel: "Teste Jogador",
            raceId: "human",
            classId: "warlock",
            level: 6,
            publicSummary: "Bruxa de teste",
            revision: 1,
          },
          seed: 777,
          previewHash: serverHash,
          rulesVersion: "phase-1c-full-srd-3.5-open-base",
          status: "valid_with_warnings",
          combatSummary: {
            hp: 42,
            ac: 16,
            touchAc: 12,
            flatFootedAc: 14,
            bab: 4,
            initiative: 2,
            speed: 30,
            saves: { fort: 4, ref: 4, will: 6 },
            casterLevel: 6,
            classSummary: "Bruxo 6",
            tacticalRole: "caster",
            tokenId: "mage",
          },
          budget: null,
          warnings: [],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    const onImported = vi.fn();
    render(
      <RosterBlueprintImportModal
        campaignId="11111111-2222-4333-8444-555555555555"
        onClose={() => {}}
        onImported={onImported}
      />,
    );

    const textarea = screen.getByLabelText(/JSON do blueprint/i);
    fireEvent.change(textarea, { target: { value: SAMPLE_ENVELOPE } });

    // Duas abas de fichas detectadas
    expect(screen.getByRole("button", { name: "Lyra Cinzenta" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Bram Pedrafunda" })).toBeTruthy();

    // Commit desabilitado antes da prévia no servidor
    const commitBtn = screen.getByRole("button", {
      name: /Confirmar e criar no elenco/i,
    }) as HTMLButtonElement;
    expect(commitBtn.disabled).toBe(true);

    // Passo 1: Prévia no servidor
    fireEvent.click(screen.getByRole("button", { name: /Validar prévia no servidor/i }));
    await waitFor(() => {
      expect(screen.getByText(/Prévia validada no servidor/i)).toBeTruthy();
    });
    expect(commitBtn.disabled).toBe(false);

    // Passo 2: Confirmar criação
    fireEvent.click(commitBtn);
    await waitFor(() => {
      expect(onImported).toHaveBeenCalledTimes(1);
    });

    // Verifica payload enviado no commit (expectedPreviewHash do servidor + idempotencyKey)
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const commitCallBody = JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body ?? "{}"));
    expect(commitCallBody.mode).toBe("commit");
    expect(commitCallBody.expectedPreviewHash).toBe(serverHash);
    expect(commitCallBody.idempotencyKey).toBe("lyra-cinzenta-test-20261225");
  });
});
