/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createBlankMapDraft, type GmCustomMapDetail } from "@/lib/game/gm-campaign/map-draft";
import { MapEditor } from "./MapEditor";

vi.mock("./MapPreview3D", () => ({
  MapPreview3D: () => <div data-testid="map-preview-3d" />,
}));

describe("MapEditor (Onda C1)", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("permite pintar paredes, desfazer/refazer e publicar revisão imutável com o rascunho atual", async () => {
    const initialDraft = createBlankMapDraft({
      title: "Masmorra Fixture",
      width: 8,
      height: 6,
    });
    const initialMap: GmCustomMapDetail = {
      id: "44444444-4444-4444-8444-444444444444",
      campaignId: "11111111-1111-4111-8111-111111111111",
      title: "Masmorra Fixture",
      description: "",
      category: "dungeon",
      status: "draft",
      favorite: false,
      sourcePresetId: null,
      tags: [],
      width: 8,
      height: 6,
      hasVerticality: false,
      thumbnailSvg: null,
      latestRevisionId: null,
      latestRevisionNumber: 0,
      revision: 1,
      archivedAt: null,
      createdAt: "2026-12-23T18:00:00.000Z",
      updatedAt: "2026-12-23T18:00:00.000Z",
      draft: initialDraft,
    };

    render(
      <MapEditor
        campaignId={initialMap.campaignId}
        initialMap={initialMap}
        onBack={() => {}}
        onSaved={async () => {}}
      />,
    );

    // Pinta uma parede em (1,1) e (2,1)
    fireEvent.pointerDown(screen.getByTitle("(1,1)"));
    fireEvent.pointerDown(screen.getByTitle("(2,1)"));
    expect(screen.getByText(/2 paredes/)).toBeTruthy();

    // Desfazer remove a última parede (fica 1 parede)
    fireEvent.click(screen.getByRole("button", { name: /Desfazer/i }));
    expect(screen.getByText(/1 paredes/)).toBeTruthy();

    // Refazer restaura as 2 paredes
    fireEvent.click(screen.getByRole("button", { name: /Refazer/i }));
    expect(screen.getByText(/2 paredes/)).toBeTruthy();

    // Publicar revisão envia action: "publish" com as 2 paredes atuais
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          map: {
            ...initialMap,
            status: "published",
            latestRevisionId: "55555555-5555-4555-8555-555555555555",
            latestRevisionNumber: 1,
            revision: 2,
            draft: { ...initialDraft, walls: ["1,1", "2,1"] },
          },
          revisionId: "55555555-5555-4555-8555-555555555555",
          revisionNumber: 1,
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );

    fireEvent.click(screen.getByRole("button", { name: /Publicar revisão/i }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const [, init] = fetchMock.mock.calls[0]!;
    const body = JSON.parse(String(init?.body)) as {
      action: string;
      draft: { walls: string[] };
    };
    expect(body.action).toBe("publish");
    expect(body.draft.walls).toEqual(["1,1", "2,1"]);
  });
});
