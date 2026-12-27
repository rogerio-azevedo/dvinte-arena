/**
 * @vitest-environment jsdom
 */
import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { DEFAULT_CAMPAIGN_SETTINGS } from "@/lib/campaign/adaptive";
import { startCampNightWatch } from "@/lib/campaign/camp";
import { advanceJourneyEncounter, advanceJourneyScene, chooseJourneyOption } from "@/lib/campaign/journey";
import { interactInPostCombat, moveHeroInPostCombat } from "@/lib/campaign/post-combat";
import { CH05_STRONGBOX_INTERACTABLE_ID } from "@/lib/campaign/post-combat-mimic";
import { openChapterIntro, startChapterCombat, updateActiveCombat } from "@/lib/campaign/storage";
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
    topBanner,
    postCombatMode,
    renderEndOverlay,
  }: {
    title: string;
    scenePreset?: string;
    vision?: { enabled: boolean } | null;
    lightItems?: Array<{ id: "torch" | "lantern-hooded" | "lantern-bullseye" | "sunrod"; label: string; active: boolean }>;
    onToggleLight?: (id: "torch" | "lantern-hooded" | "lantern-bullseye" | "sunrod", active: boolean) => void;
    topBanner?: ReactNode;
    postCombatMode?: { activeHeroId: string; bar: ReactNode } | null;
    renderEndOverlay?: (args: {
      combat: unknown;
      presenting: boolean;
      currentDamage: Record<string, number>;
      accumulatedDamage: Record<string, number>;
    }) => ReactNode;
  }) => (
    <div
      data-testid="mock-coop-arena"
      data-scene-preset={scenePreset ?? ""}
      data-vision-enabled={vision?.enabled ? "true" : "false"}
      data-post-combat-active={postCombatMode ? "true" : "false"}
    >
      {title}
      {topBanner}
      {lightItems.map((item) => (
        <button key={item.id} type="button" onClick={() => onToggleLight?.(item.id, !item.active)}>
          {item.active ? `Apagar ${item.label}` : `Acender ${item.label}`}
        </button>
      ))}
      {renderEndOverlay?.({
        combat: null,
        presenting: false,
        currentDamage: {},
        accumulatedDamage: {},
      })}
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

  test("Fatia 0 Co-op Battle: victory auto-explores with compact non-modal notice, legacy won offers Explore, fallback camp does not auto-explore, defeat keeps overlay", () => {
    const play = vi.fn().mockResolvedValue(undefined);
    const ch1Combat = startChapterCombat(
      { ...makeBaseSave(), prologueCompleted: true, phase: "chapter_intro" },
      FIRST_CHAPTER_ID,
      NOW,
    );
    const wonCombat = {
      ...structuredClone(ch1Combat.activeCombat!),
      status: "party_won" as const,
      combatants: ch1Combat.activeCombat!.combatants.map((c) =>
        c.team === "monsters" ? { ...c, hp: -10, conditions: ["dead" as const] } : c,
      ),
    };
    const autoWon = updateActiveCombat(ch1Combat, wonCombat, NOW);
    expect(autoWon.postCombat?.active).toBe(true);

    // 1) Host sees compact non-modal victory + active exploration + explicit Continuar jornada (no Explorar prompt)
    const hostState = {
      ...makeTableState(autoWon, "host-1"),
      reward: { xp: 300, loot: ["potion-cure-light-wounds"] },
    };
    const { rerender } = render(
      <Battle state={hostState} admin play={play} busy={false} exit={() => {}} />,
    );
    expect(screen.getByTestId("mock-coop-arena").getAttribute("data-post-combat-active")).toBe("true");
    expect(screen.queryByRole("button", { name: "Explorar a masmorra" })).toBeNull();
    expect(screen.getByRole("region", { name: /Vitória e exploração pós-combate/i })).toBeTruthy();
    expect(screen.getByText(/\+300 XP/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Continuar jornada" }));
    expect(play).toHaveBeenCalledWith({ type: "advance" });

    // 2) Guest sees compact notice without advance button
    const guestState = makeTableState(autoWon, "guest-2");
    rerender(
      <Battle state={guestState} admin={false} play={play} busy={false} exit={() => {}} />,
    );
    expect(screen.queryByRole("button", { name: "Continuar jornada" })).toBeNull();
    expect(screen.getByText(/Aguardando anfitrião avançar/i)).toBeTruthy();

    // 3) Legacy won save without postCombat lets host opt into exploration compatibly
    const legacyWon = { ...autoWon, postCombat: null };
    rerender(
      <Battle state={makeTableState(legacyWon, "host-1")} admin play={play} busy={false} exit={() => {}} />,
    );
    expect(screen.getByTestId("mock-coop-arena").getAttribute("data-post-combat-active")).toBe("false");
    fireEvent.click(screen.getByRole("button", { name: "Explorar a masmorra" }));
    expect(play).toHaveBeenCalledWith({ type: "explore-start" });

    // 4) Fallback encounter without legitimate spec (valdoria-ch05-camp) never auto-explores and never shows Explorar a masmorra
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
    const campFight = startChapterCombat(
      startCampNightWatch(openChapterIntro(ch4Done, "ch05-ponte-dos-exilados", NOW), NOW),
      "ch05-ponte-dos-exilados",
      NOW,
    );
    const wonCamp = updateActiveCombat(
      campFight,
      {
        ...structuredClone(campFight.activeCombat!),
        status: "party_won",
        combatants: campFight.activeCombat!.combatants.map((c) =>
          c.team === "monsters" ? { ...c, hp: -10, conditions: ["dead"] } : c,
        ),
      },
      NOW,
    );
    rerender(
      <Battle state={makeTableState(wonCamp, "host-1")} admin play={play} busy={false} exit={() => {}} />,
    );
    expect(screen.getByTestId("mock-coop-arena").getAttribute("data-post-combat-active")).toBe("false");
    expect(screen.queryByRole("button", { name: "Explorar a masmorra" })).toBeNull();
    expect(screen.getByRole("region", { name: /Resumo da vitória/i })).toBeTruthy();

    // 5) Defeat keeps defeat overlay and never activates postCombat
    const lost = updateActiveCombat(ch1Combat, { ...structuredClone(ch1Combat.activeCombat!), status: "party_lost" }, NOW);
    rerender(
      <Battle state={makeTableState(lost, "host-1")} admin play={play} busy={false} exit={() => {}} />,
    );
    expect(screen.getByTestId("mock-coop-arena").getAttribute("data-post-combat-active")).toBe("false");
    expect(screen.getByRole("heading", { name: "Derrota" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Tentar novamente" })).toBeTruthy();
  });

  test("Cap. 5 Strongbox Mimic Co-op Battle UI: active ambush banner, Mimic-specific defeat/retry, and Mimic victory compact notice", () => {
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
    const win = (s: CampaignSaveV1) =>
      updateActiveCombat(
        s,
        {
          ...structuredClone(s.activeCombat!),
          status: "party_won",
          combatants: s.activeCombat!.combatants.map((c) =>
            c.team === "monsters" ? { ...c, hp: -10, conditions: ["dead"] } : c,
          ),
        },
        NOW,
      );
    let s = openChapterIntro(ch4Done, "ch05-ponte-dos-exilados", NOW);
    s = advanceJourneyEncounter(win(startChapterCombat(startCampNightWatch(s, NOW), "ch05-ponte-dos-exilados", NOW)), NOW);
    s = chooseJourneyOption(advanceJourneyScene(s, NOW), "route-blockade", NOW);
    s = chooseJourneyOption(advanceJourneyEncounter(win(startChapterCombat(s, "ch05-ponte-dos-exilados", NOW)), NOW), "prioritize-trail", NOW);
    s = win(startChapterCombat(s, "ch05-ponte-dos-exilados", NOW));
    s = moveHeroInPostCombat(s, s.party[0]!.id, { x: 13, y: 5 }, Date.parse(NOW), NOW);

    // Revela Mímico
    const activeMimic = interactInPostCombat(s, s.party[0]!.id, CH05_STRONGBOX_INTERACTABLE_ID, NOW, {
      interactiveRolls: { enabled: true, defaultTimeoutMs: 10_000, nowMs: Date.parse(NOW) },
    });
    const { rerender } = render(
      <Battle state={makeTableState(activeMimic, "host-1")} admin play={play} busy={false} exit={() => {}} />,
    );
    expect(screen.getByTestId("mock-coop-arena").getAttribute("data-post-combat-active")).toBe("false");
    expect(screen.getByTestId("turn").textContent).toMatch(/Emboscada · Mímico do Cofre/i);
    expect(screen.getByTestId("turn").textContent).toMatch(/Rolagem de iniciativa/i);

    // Derrota pelo Mímico -> botão específico de retry do Mímico
    const defeatedMimic = updateActiveCombat(
      activeMimic,
      { ...structuredClone(activeMimic.activeCombat!), status: "party_lost" },
      NOW,
    );
    rerender(
      <Battle state={makeTableState(defeatedMimic, "host-1")} admin play={play} busy={false} exit={() => {}} />,
    );
    expect(screen.getByRole("heading", { name: "Derrota diante do Mímico" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente (Mímico)" }));
    expect(play).toHaveBeenCalledWith({ type: "retry" });

    // Vitória sobre o Mímico -> retoma exploração com aviso compacto de +75 po
    const wonMimic = win(activeMimic);
    rerender(
      <Battle state={makeTableState(wonMimic, "host-1")} admin play={play} busy={false} exit={() => {}} />,
    );
    expect(screen.getByTestId("mock-coop-arena").getAttribute("data-post-combat-active")).toBe("true");
    expect(screen.getByText(/Mímico derrotado · Exploração livre/i)).toBeTruthy();
    expect(screen.getByText(/\+75 po/)).toBeTruthy();
  });
});
