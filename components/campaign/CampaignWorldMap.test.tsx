/**
 * @vitest-environment jsdom
 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { CAMPAIGN_VALDORIA, getCampaignChapter } from "@/lib/campaign/valdoria";
import { createInitialCampaignSave } from "@/lib/campaign/storage";
import { CampaignWorldMap } from "./CampaignWorldMap";
import { ChapterPathGraph, buildChapterFlowRows } from "./ChapterPathGraph";

afterEach(() => {
  cleanup();
});

describe("CampaignWorldMap and ChapterPathGraph", () => {
  test("renders all 12 Valdória chapter pins on the map and switches detail card on pin click", () => {
    const save = createInitialCampaignSave();
    const onSelect = vi.fn();
    render(<CampaignWorldMap save={save} onSelectChapter={onSelect} />);

    expect(screen.getByAltText(/Mapa ilustrado do Vale de Valdória/i)).toBeTruthy();
    expect(screen.getByRole("button", { name: /Capítulo 1: A caravana perdida/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Capítulo 5: Ponte dos exilados/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Capítulo 12: Coração do abismo/i })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Capítulo 5: Ponte dos exilados/i }));
    expect(screen.getByText(/Travessia do Rio Cinzento/i)).toBeTruthy();
  });

  test("buildChapterFlowRows splits choice stages into illustrated parallel branches", () => {
    const ch5 = getCampaignChapter("ch05-ponte-dos-exilados")!;
    const rows = buildChapterFlowRows(ch5, {
      chapterId: ch5.id,
      stageId: "bridge-gallery",
      completed: false,
      completedStageIds: ["bridge-arrival", "bridge-approach"],
      choices: { "bridge-approach": "route-gallery" },
      events: ["bridge-route-gallery", "bridge-brena-torch-lent"],
      encounterAttempts: {},
      rewards: {},
    });

    const forks = rows.filter((r) => r.kind === "fork");
    expect(forks).toHaveLength(2);
    expect(forks[0]!.choiceStage.id).toBe("bridge-approach");
    expect(forks[0]!.branches.map((b) => b.optionId)).toEqual(["route-gallery", "route-blockade"]);
    expect(forks[0]!.branches[0]!.chosen).toBe(true);
    expect(forks[0]!.branches[0]!.imageUrl).toContain("ch05-branch-gallery.webp");

    render(
      <ChapterPathGraph
        chapter={ch5}
        progress={{
          chapterId: ch5.id,
          stageId: "bridge-gallery",
          completed: false,
          completedStageIds: ["bridge-arrival", "bridge-approach"],
          choices: { "bridge-approach": "route-gallery" },
          events: ["bridge-route-gallery"],
          encounterAttempts: {},
          rewards: {},
        }}
      />,
    );
    expect(screen.getByText(/A passagem sem luz/i)).toBeTruthy();
    expect(screen.getByText(/★ Em curso/i)).toBeTruthy();
    expect(screen.getByText(/Rota alternativa/i)).toBeTruthy();
  });

  test("all playable chapters 1-5 have posterUrl and calibrated mapCoords", () => {
    for (const ch of CAMPAIGN_VALDORIA.chapters.slice(0, 5)) {
      expect(ch.posterUrl, `${ch.id} missing posterUrl`).toBeTruthy();
      expect(ch.mapCoords, `${ch.id} missing mapCoords`).toBeDefined();
    }
  });
});
