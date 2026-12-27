/**
 * @vitest-environment jsdom
 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { DEFAULT_CAMPAIGN_SETTINGS } from "@/lib/campaign/adaptive";
import { advanceJourneyScene, chooseJourneyOption } from "@/lib/campaign/journey";
import { openChapterIntro, startChapterCombat } from "@/lib/campaign/storage";
import type { CampaignSaveV1 } from "@/lib/campaign/types";
import { CAMPAIGN_VALDORIA, FIRST_CHAPTER_ID } from "@/lib/campaign/valdoria";
import {
  initialSave,
  newHero,
  projectCoopStateForPlayer,
  transition,
} from "@/lib/server/campaign/rules";
import type { TableState } from "./shared";

vi.mock("@/components/ArenaClient", () => ({
  ArenaClient: ({
    title,
    scenePreset,
    vision,
    lightItems = [],
    onToggleLight,
  }: {
    title: string;
    scenePreset?: string;
    vision?: { enabled: boolean } | null;
    lightItems?: Array<{ id: "torch" | "lantern-hooded" | "lantern-bullseye" | "sunrod"; label: string; active: boolean }>;
    onToggleLight?: (id: "torch" | "lantern-hooded" | "lantern-bullseye" | "sunrod", active: boolean) => void;
  }) => (
    <div
      data-testid="mock-coop-arena"
      data-scene-preset={scenePreset ?? ""}
      data-vision-enabled={vision?.enabled ? "true" : "false"}
    >
      {title}
      {lightItems.map((item) => (
        <button key={item.id} type="button" onClick={() => onToggleLight?.(item.id, !item.active)}>
          {item.active ? `Apagar ${item.label}` : `Acender ${item.label}`}
        </button>
      ))}
    </div>
  ),
}));

import { Battle, Journey } from "./Journey";

const NOW = "2026-12-22T19:00:00.000Z";

function makeBaseSave(): CampaignSaveV1 {
  const hero = newHero(
    { userId: "host-1", classId: "fighter", hero: null },
    1,
    "hero-1",
    101,
  );
  return initialSave(hero, DEFAULT_CAMPAIGN_SETTINGS, NOW);
}

function makeTableState(save: CampaignSaveV1, you = "host-1"): TableState {
  const projected = projectCoopStateForPlayer(save, you);
  return {
    id: "camp-1",
    title: "Alecs Bora",
    you,
    ownerId: "host-1",
    revision: save.revision,
    session: {
      id: "sess-1",
      campaignId: "camp-1",
      openedBy: "host-1",
      openedAt: new Date(NOW),
      closedAt: null,
      turnSince: null,
      participants: ["host-1", "guest-2"],
    },
    members: [
      { userId: "host-1", cohost: false, alias: "Ney", classId: "fighter", heroName: save.party[0]?.name ?? null, heroLevel: save.party[0]?.level ?? null },
      { userId: "guest-2", cohost: false, alias: "Kronos", classId: "wizard", heroName: null, heroLevel: null },
    ],
    reward: null,
    hero: save.party[0] ?? null,
    progress: projected.progress,
    combatVision: projected.combatVision,
    currentActorHidden: projected.currentActorHidden,
    activeLightIds: projected.activeLightIds,
    campVision: projected.campVision,
    campCue: projected.campCue,
    party: save.party,
    grimoireSyncPreview: null,
    serverNowMs: Date.parse(NOW),
  };
}

describe("coop Journey media and scenes", () => {
  afterEach(() => {
    cleanup();
  });

  test("renders cover image on overview, prologue video for host and guest, and chapter 1 intro video", () => {
    const play = vi.fn().mockResolvedValue(undefined);
    const overviewSave = makeBaseSave();
    const { rerender } = render(
      <Journey
        state={makeTableState(overviewSave)}
        admin
        play={play}
        busy={false}
      />,
    );

    const cover = screen.getByRole("img", {
      name: CAMPAIGN_VALDORIA.title,
    }) as HTMLImageElement;
    expect(cover.getAttribute("src")).toBe("/campaign/valedoria/cover.webp");

    const prologueSave = transition(
      overviewSave,
      "host-1",
      true,
      { type: "advance" },
      NOW,
    );
    rerender(
      <Journey
        state={makeTableState(prologueSave, "guest-2")}
        admin={false}
        play={play}
        busy={false}
      />,
    );

    const prologueVideo = screen.getByLabelText(
      CAMPAIGN_VALDORIA.prologue.title,
    ) as HTMLVideoElement;
    expect(prologueVideo.tagName).toBe("VIDEO");
    expect(prologueVideo.controls).toBe(true);
    expect(prologueVideo.autoplay).toBe(false);
    expect(prologueVideo.getAttribute("poster")).toBe(
      "/campaign/valedoria/cover.webp",
    );
    expect(
      prologueVideo.querySelector("source")?.getAttribute("src"),
    ).toBe("/campaign/valedoria/prologue.mp4");
    expect(screen.getByText(/aguardando o anfitrião/i)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Avançar" })).toBeNull();

    const ch1IntroSave = transition(
      prologueSave,
      "host-1",
      true,
      { type: "advance" },
      NOW,
    );
    rerender(
      <Journey
        state={makeTableState(ch1IntroSave)}
        admin
        play={play}
        busy={false}
      />,
    );

    const ch1Video = screen.getByLabelText(
      "Capítulo 1 — A caravana perdida",
    ) as HTMLVideoElement;
    expect(ch1Video.getAttribute("poster")).toBe(
      "/campaign/valedoria/ch01-poster.webp",
    );
    expect(ch1Video.querySelector("source")?.getAttribute("src")).toBe(
      "/campaign/valedoria/ch01-intro.mp4",
    );
  });

  test("renders chapter 2 opening video after continuing from chapter 1 completion", () => {
    const play = vi.fn().mockResolvedValue(undefined);
    const ch1Done: CampaignSaveV1 = {
      ...makeBaseSave(),
      prologueCompleted: true,
      phase: "chapter_complete",
      activeChapterId: FIRST_CHAPTER_ID,
      completedChapterIds: [FIRST_CHAPTER_ID],
      claimedRewards: {
        [FIRST_CHAPTER_ID]: {
          chapterId: FIRST_CHAPTER_ID,
          grantedAt: NOW,
          storyXpEach: 300,
          milestoneTitle: "Resgate na Estrada da Clareira",
          clueItems: ["Pista"],
        },
      },
    };

    const { rerender } = render(
      <Journey
        state={makeTableState(ch1Done)}
        admin
        play={play}
        busy={false}
      />,
    );

    expect(
      (
        screen.getByRole("img", {
          name: /sobrevivente resgatado/i,
        }) as HTMLImageElement
      ).getAttribute("src"),
    ).toBe("/campaign/valedoria/ch01-poster.webp");
    expect(screen.getByText(/Alden · Carroceiro/i)).toBeTruthy();

    fireEvent.click(
      screen.getByRole("button", { name: /Continuar · Moinho abandonado/i }),
    );
    expect(play).toHaveBeenCalledWith({
      type: "chapter",
      chapterId: "ch02-moinho-abandonado",
    });

    const ch2Opening = transition(
      ch1Done,
      "host-1",
      true,
      { type: "chapter", chapterId: "ch02-moinho-abandonado" },
      NOW,
    );
    rerender(
      <Journey
        state={makeTableState(ch2Opening)}
        admin
        play={play}
        busy={false}
      />,
    );

    const ch2Video = screen.getByLabelText(
      "A trilha do moinho",
    ) as HTMLVideoElement;
    expect(ch2Video.tagName).toBe("VIDEO");
    expect(ch2Video.controls).toBe(true);
    expect(ch2Video.autoplay).toBe(false);
    expect(ch2Video.getAttribute("poster")).toBe(
      "/campaign/valedoria/ch02-poster.webp",
    );
    expect(ch2Video.querySelector("source")?.getAttribute("src")).toBe(
      "/campaign/valedoria/ch02-intro.mp4",
    );
  });

  test("falls back gracefully on video error and supports retry and hide/show", () => {
    const play = vi.fn().mockResolvedValue(undefined);
    const prologueSave = transition(
      makeBaseSave(),
      "host-1",
      true,
      { type: "advance" },
      NOW,
    );
    render(
      <Journey
        state={makeTableState(prologueSave)}
        admin
        play={play}
        busy={false}
      />,
    );

    const video = screen.getByLabelText(CAMPAIGN_VALDORIA.prologue.title);
    fireEvent.error(video);
    expect(screen.getByRole("status").textContent).toMatch(
      /vídeo indisponível/i,
    );

    fireEvent.click(
      screen.getAllByRole("button", { name: "Tentar vídeo novamente" })[0]!,
    );
    expect(
      screen.getByLabelText(CAMPAIGN_VALDORIA.prologue.title),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Ocultar vídeo" }));
    expect(
      screen.queryByLabelText(CAMPAIGN_VALDORIA.prologue.title),
    ).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Mostrar vídeo" }));
    expect(
      screen.getByLabelText(CAMPAIGN_VALDORIA.prologue.title),
    ).toBeTruthy();
  });

  test("passes chapter 2 battle scenery preset to ArenaClient in coop Battle", () => {
    const play = vi.fn().mockResolvedValue(undefined);
    const ch1Done: CampaignSaveV1 = {
      ...makeBaseSave(),
      prologueCompleted: true,
      phase: "chapter_complete",
      activeChapterId: FIRST_CHAPTER_ID,
      completedChapterIds: [FIRST_CHAPTER_ID],
      claimedRewards: {
        [FIRST_CHAPTER_ID]: {
          chapterId: FIRST_CHAPTER_ID,
          grantedAt: NOW,
          storyXpEach: 300,
          milestoneTitle: "Resgate na Estrada da Clareira",
          clueItems: ["Pista"],
        },
      },
    };
    const ch2Opening = openChapterIntro(
      ch1Done,
      "ch02-moinho-abandonado",
      NOW,
    );
    const ch2AmbushStage = advanceJourneyScene(ch2Opening, NOW);
    const ch2Combat = startChapterCombat(
      ch2AmbushStage,
      "ch02-moinho-abandonado",
      NOW,
    );

    render(
      <Battle
        state={makeTableState(ch2Combat)}
        admin
        play={play}
        busy={false}
        exit={() => {}}
      />,
    );

    expect(
      screen.getByTestId("mock-coop-arena").getAttribute("data-scene-preset"),
    ).toBe("valdoria-ch02-ambush");
  });

  test("passes chapter 5 Cloud of War vision and real light toggle command in coop Battle", () => {
    const play = vi.fn().mockResolvedValue(undefined);
    const ch1to4 = [
      FIRST_CHAPTER_ID,
      "ch02-moinho-abandonado",
      "ch03-minas-de-cobre",
      "ch04-cripta-sem-descanso",
    ];
    const ch4Done: CampaignSaveV1 = {
      ...makeBaseSave(),
      prologueCompleted: true,
      phase: "chapter_complete",
      activeChapterId: "ch04-cripta-sem-descanso",
      completedChapterIds: ch1to4,
      claimedRewards: Object.fromEntries(
        ch1to4.map((id) => [
          id,
          { chapterId: id, grantedAt: NOW, storyXpEach: 0, milestoneTitle: id, clueItems: [] },
        ]),
      ),
    };
    let s = openChapterIntro(ch4Done, "ch05-ponte-dos-exilados", NOW);
    s = {
      ...s,
      activeCamp: null,
      journeys: {
        ...s.journeys,
        "ch05-ponte-dos-exilados": {
          ...s.journeys!["ch05-ponte-dos-exilados"]!,
          stageId: "bridge-arrival",
          completedStageIds: ["bridge-camp"],
        },
      },
    };
    s = advanceJourneyScene(s, NOW);
    s = chooseJourneyOption(s, "route-gallery", NOW);
    s = startChapterCombat(s, "ch05-ponte-dos-exilados", NOW);

    render(
      <Battle
        state={makeTableState(s)}
        admin
        play={play}
        busy={false}
        exit={() => {}}
      />,
    );

    const arena = screen.getByTestId("mock-coop-arena");
    expect(arena.getAttribute("data-scene-preset")).toBe("valdoria-ch05-gallery");
    expect(arena.getAttribute("data-vision-enabled")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Acender Tocha" }));
    expect(play).toHaveBeenCalledWith({
      type: "light",
      itemId: "torch",
      active: true,
    });
  });

  test("renders Brena's Flow torch video and holder guidance in coop Journey for both host and guest", () => {
    const play = vi.fn().mockResolvedValue(undefined);
    const ch1to4 = [
      FIRST_CHAPTER_ID,
      "ch02-moinho-abandonado",
      "ch03-minas-de-cobre",
      "ch04-cripta-sem-descanso",
    ];
    const ch4Done: CampaignSaveV1 = {
      ...makeBaseSave(),
      prologueCompleted: true,
      phase: "chapter_complete",
      activeChapterId: "ch04-cripta-sem-descanso",
      completedChapterIds: ch1to4,
      claimedRewards: Object.fromEntries(
        ch1to4.map((id) => [
          id,
          { chapterId: id, grantedAt: NOW, storyXpEach: 0, milestoneTitle: id, clueItems: [] },
        ]),
      ),
    };
    let s = openChapterIntro(ch4Done, "ch05-ponte-dos-exilados", NOW);
    s = {
      ...s,
      activeCamp: null,
      journeys: {
        ...s.journeys,
        "ch05-ponte-dos-exilados": {
          ...s.journeys!["ch05-ponte-dos-exilados"]!,
          stageId: "bridge-arrival",
          completedStageIds: ["bridge-camp"],
        },
      },
    };
    s = advanceJourneyScene(s, NOW);
    s = chooseJourneyOption(s, "route-gallery", NOW);

    render(
      <Journey
        state={makeTableState(s, "guest-2")}
        admin={false}
        play={play}
        busy={false}
      />,
    );

    const video = screen.getByLabelText("Galeria das correntes") as HTMLVideoElement;
    expect(video.tagName).toBe("VIDEO");
    expect(video.getAttribute("poster")).toBe(
      "/campaign/valedoria/scenes/ch05-brena-torch-poster.webp",
    );
    expect(video.querySelector("source")?.getAttribute("src")).toBe(
      "/campaign/valedoria/ch05-brena-torch.mp4",
    );
    expect(screen.getByText(/Tocha de Brena recebida/i)).toBeTruthy();
    expect(screen.getByText(/Acender Tocha/i)).toBeTruthy();
    // A party that already had light did not receive Brena's loan.
    const chapterId = "ch05-ponte-dos-exilados";
    const journey = s.journeys![chapterId]!;
    const withoutLoan = {
      ...s,
      journeys: {
        ...s.journeys,
        [chapterId]: { ...journey, events: journey.events.filter((event) => event !== "bridge-brena-torch-lent") },
      },
    };
    cleanup();
    render(<Journey state={makeTableState(withoutLoan, "guest-2")} admin={false} play={play} busy={false} />);
    expect(document.querySelector("video")).toBeNull();
    expect(screen.queryByText(/Tocha de Brena recebida/i)).toBeNull();

  });
});
