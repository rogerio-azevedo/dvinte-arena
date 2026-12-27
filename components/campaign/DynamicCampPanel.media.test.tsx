/**
 * @vitest-environment jsdom
 */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { DynamicCampPanel } from "./DynamicCampPanel";
import { CHAPTER06_DECISION_MEDIA } from "@/lib/campaign/ch06";
import {
  confirmDynamicCampNight,
  openDynamicCamp,
  updateDynamicCampPlan,
} from "@/lib/campaign/dynamic-camp";
import {
  CAMP_NARRATIVE_MEDIA,
  QUIET_NIGHT_EVENT,
} from "@/lib/campaign/dynamic-camp-catalog";
import { createInitialCampaignSave, parseCampaignSave } from "@/lib/campaign/storage";
import type { CampaignSaveV1 } from "@/lib/campaign/types";
import { generateCharacter } from "@/lib/game/generate-character";
import { initialSave, projectCoopStateForPlayer, transition } from "@/lib/server/campaign/rules";

const T0 = "2026-12-27T18:00:00.000Z";
const T1 = "2026-12-27T21:00:00.000Z";

afterEach(() => {
  cleanup();
});

function makeParty() {
  const gunther = {
    ...generateCharacter({ level: 6, classId: "fighter", seed: 611 }),
    id: "hero-gunther",
    ownerId: "u1",
    name: "Gunther",
  };
  const ramza = {
    ...generateCharacter({ level: 6, classId: "cleric", seed: 612 }),
    id: "hero-ramza",
    ownerId: "u2",
    name: "Ramza",
  };
  return { gunther, ramza };
}

function renderPanel(save: CampaignSaveV1, mode: "solo" | "coop") {
  return render(
    <DynamicCampPanel
      mode={mode}
      save={save}
      camp={save.dynamicCamp!}
      you={mode === "coop" ? "u2" : null}
      controlledHeroId={mode === "coop" ? save.party[1]?.id ?? null : null}
      canLead={mode === "solo"}
      onUpdatePlan={vi.fn()}
      onToggleReady={vi.fn()}
      onConfirmNight={vi.fn()}
      onWatchCheck={vi.fn()}
      onChooseResolution={vi.fn()}
      onNightCombatAction={vi.fn()}
      onRetryNightCombat={vi.fn()}
      onResumeRest={vi.fn()}
      onCloseCamp={vi.fn()}
    />,
  );
}

describe("DynamicCampPanel — renderização do banner narrativo (Solo, Co-op, F5 legado, recuo e eventos)", () => {
  test("Cap. 6 Solo com save legado (/maps/clareira.jpg após F5) exibe camp-forest.webp sem alterar save nem spoilar evento", () => {
    const { gunther, ramza } = makeParty();
    const base: CampaignSaveV1 = {
      ...createInitialCampaignSave([gunther, ramza], T0),
      activeChapterId: "ch06-floresta-esquecida",
      phase: "chapter_intro",
    };
    const opened = openDynamicCamp(base, T0);
    const legacyJson = JSON.stringify({
      ...opened,
      dynamicCamp: {
        ...opened.dynamicCamp!,
        sceneImageUrl: "/maps/clareira.jpg",
        secretDraw: {
          rollPercent: 5,
          encounterChancePct: 30,
          triggeredEventId: "camp-storm",
          interruptAfterMinutes: 180,
        },
      },
    });
    const reloaded = parseCampaignSave(legacyJson).save;
    expect(reloaded.dynamicCamp?.sceneImageUrl).toBe("/maps/clareira.jpg");

    renderPanel(reloaded, "solo");
    const banner = screen.getByRole("img", { name: /Trilha da Floresta Esquecida/i });
    expect(banner.getAttribute("src")).toBe(CAMP_NARRATIVE_MEDIA.forest);
    expect(banner.getAttribute("src")).not.toContain("/maps/");
    expect(reloaded.dynamicCamp?.sceneImageUrl).toBe("/maps/clareira.jpg");
  });

  test("Cap. 6 Co-op projetado com save legado exibe camp-forest.webp e recuo para Nilo exibe routeNiloShelter", () => {
    const { gunther, ramza } = makeParty();
    let coop: CampaignSaveV1 = {
      ...initialSave(
        gunther,
        { version: 1, difficulty: "adventurer", startingLevel: 6 },
        T0,
        { allowAnyLevel: true },
      ),
      party: [gunther, ramza],
      activeChapterId: "ch06-floresta-esquecida",
      phase: "chapter_intro",
    };
    coop = transition(coop, "u1", true, { type: "dcamp-open" }, T0);
    const legacyProjected = projectCoopStateForPlayer(
      {
        ...coop,
        dynamicCamp: { ...coop.dynamicCamp!, sceneImageUrl: "/maps/clareira.jpg" },
      },
      "u2",
    );

    const legacyCoopSave: CampaignSaveV1 = {
      ...legacyProjected.progress,
      mode: "local-pilot",
      revision: coop.revision,
      party: coop.party,
    };
    const { rerender } = renderPanel(legacyCoopSave, "coop");
    expect(
      screen.getByRole("img", { name: /Trilha da Floresta Esquecida/i }).getAttribute("src"),
    ).toBe(CAMP_NARRATIVE_MEDIA.forest);

    // Recuo para o abrigo de Nilo
    const retreated = updateDynamicCampPlan(coop, { retreatedToSafety: true }, T0);
    const retreatedProjected = projectCoopStateForPlayer(retreated, "u2");
    const retreatedCoopSave: CampaignSaveV1 = {
      ...retreatedProjected.progress,
      mode: "local-pilot",
      revision: retreated.revision,
      party: retreated.party,
    };
    rerender(
      <DynamicCampPanel
        mode="coop"
        save={retreatedCoopSave}
        camp={retreatedCoopSave.dynamicCamp!}
        you="u2"
        controlledHeroId={ramza.id}
        canLead={false}
        onUpdatePlan={vi.fn()}
        onToggleReady={vi.fn()}
        onConfirmNight={vi.fn()}
        onWatchCheck={vi.fn()}
        onChooseResolution={vi.fn()}
        onNightCombatAction={vi.fn()}
        onRetryNightCombat={vi.fn()}
        onResumeRest={vi.fn()}
        onCloseCamp={vi.fn()}
      />,
    );
    expect(
      screen.getByRole("img", { name: /abrigo de Nilo/i }).getAttribute("src"),
    ).toBe(CHAPTER06_DECISION_MEDIA.routeNiloShelter);
  });

  test("evento revelado exibe arte do evento após sorteio e noite tranquila preserva arte do local", () => {
    const { gunther, ramza } = makeParty();
    const base: CampaignSaveV1 = {
      ...createInitialCampaignSave([gunther, ramza], T0),
      activeChapterId: "ch06-floresta-esquecida",
      phase: "chapter_intro",
    };
    const opened = openDynamicCamp(base, T0);
    const storm = confirmDynamicCampNight(opened, T1, { forcedEventId: "camp-storm" });

    renderPanel(storm, "solo");
    expect(
      screen.getByRole("img", { name: /Tempestade na Encosta/i }).getAttribute("src"),
    ).toBe(CAMP_NARRATIVE_MEDIA.storm);
    cleanup();

    const retreatedQuiet = confirmDynamicCampNight(
      updateDynamicCampPlan(opened, { retreatedToSafety: true }, T0),
      T1,
      { forcedEventId: QUIET_NIGHT_EVENT.id },
    );
    renderPanel(retreatedQuiet, "solo");
    expect(
      screen.getByRole("img", { name: /Noite tranquila sob vigília/i }).getAttribute("src"),
    ).toBe(CHAPTER06_DECISION_MEDIA.routeNiloShelter);
  });
});
