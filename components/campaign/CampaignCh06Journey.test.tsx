/**
 * @vitest-environment jsdom
 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { CampaignClient } from "./CampaignClient";
import { CampaignJourneyPanel } from "./CampaignJourneyPanel";
import { Journey } from "@/components/coop/Journey";
import type { TableState } from "@/components/coop/shared";
import { DEFAULT_CAMPAIGN_SETTINGS } from "@/lib/campaign/adaptive";
import { CHAPTER06_DECISION_MEDIA, CHAPTER06_JOURNEY } from "@/lib/campaign/ch06";
import {
  advanceJourneyEncounter,
  advanceJourneyScene,
  chooseJourneyOption,
  journeyProgress,
  journeyStage,
} from "@/lib/campaign/journey";
import { buildPilotRoster } from "@/lib/campaign/party";
import {
  commitCampaignSave,
  configureCampaign,
  createInitialCampaignSave,
  openChapterIntro,
  resetCampaignStore,
  startChapterCombat,
  updateActiveCombat,
} from "@/lib/campaign/storage";
import type { CampaignSaveV1 } from "@/lib/campaign/types";
import { FIRST_CHAPTER_ID, getCampaignChapter } from "@/lib/campaign/valdoria";
import { initialSave, newHero, projectCoopStateForPlayer } from "@/lib/server/campaign/rules";

const CH2 = "ch02-moinho-abandonado";
const CH3 = "ch03-minas-de-cobre";
const CH4 = "ch04-cripta-sem-descanso";
const CH5 = "ch05-ponte-dos-exilados";
const CH6 = "ch06-floresta-esquecida";
const NOW = "2026-12-27T10:00:00.000Z";
const ch6 = getCampaignChapter(CH6)!;

function winCombat(save: CampaignSaveV1): CampaignSaveV1 {
  return updateActiveCombat(save, {
    ...save.activeCombat!,
    status: "party_won",
    combatants: save.activeCombat!.combatants.map((c) =>
      c.team === "monsters" ? { ...c, hp: 0, conditions: ["dead"] } : c,
    ),
  });
}

function buildCh6StageSaves() {
  const party = buildPilotRoster(4).slice(0, 4);
  const base = configureCampaign(createInitialCampaignSave(party), {
    version: 1,
    difficulty: "adventurer",
    startingLevel: 4,
  });
  const unlocked: CampaignSaveV1 = {
    ...base,
    prologueCompleted: true,
    completedChapterIds: [FIRST_CHAPTER_ID, CH2, CH3, CH4, CH5],
  };

  const arrival = openChapterIntro(unlocked, CH6);
  const approach = advanceJourneyScene(arrival);
  const scouts = chooseJourneyOption(approach, "flank-roots");
  const afterScouts = advanceJourneyEncounter(winCombat(startChapterCombat(scouts)));
  const rescue = chooseJourneyOption(afterScouts, "rescue-healer");
  const healer = advanceJourneyEncounter(winCombat(startChapterCombat(rescue)));
  const nestClue = advanceJourneyScene(healer);
  const predator = chooseJourneyOption(nestClue, "approach-high-roots");
  const ending = advanceJourneyEncounter(winCombat(startChapterCombat(predator)));

  return {
    "forest-approach": approach,
    "forest-scouts": scouts,
    "forest-choice": afterScouts,
    "forest-rescue": rescue,
    "forest-healer": healer,
    "forest-nest-clue": nestClue,
    "forest-predator": predator,
    "forest-ending": ending,
  } as const;
}

function buildCoopTableState(save: CampaignSaveV1): TableState {
  const host = newHero({ userId: "host-1", classId: "fighter", hero: null }, 4, "coop-ch06-host", 101);
  const seeded = initialSave(
    host,
    { ...DEFAULT_CAMPAIGN_SETTINGS, startingLevel: 4 },
    NOW,
  );
  const coopSave: CampaignSaveV1 = {
    ...seeded,
    ...save,
    party: [host],
  };
  const projected = projectCoopStateForPlayer(coopSave, "host-1");
  return {
    id: "camp-ch06-art",
    title: "Valdória Ch06 QA",
    you: "host-1",
    ownerId: "host-1",
    revision: coopSave.revision,
    session: {
      id: "sess-ch06-art",
      campaignId: "camp-ch06-art",
      openedBy: "host-1",
      openedAt: new Date(NOW),
      closedAt: null,
      turnSince: null,
      participants: ["host-1"],
    },
    members: [
      {
        userId: "host-1",
        cohost: false,
        alias: "Anfitrião",
        classId: "fighter",
        heroName: host.name,
        heroLevel: host.level,
      },
    ],
    reward: null,
    hero: host,
    progress: projected.progress,
    combatVision: projected.combatVision,
    currentActorHidden: projected.currentActorHidden,
    activeLightIds: projected.activeLightIds,
    campVision: projected.campVision,
    campCue: projected.campCue,
    party: coopSave.party,
    grimoireSyncPreview: null,
    serverNowMs: Date.parse(NOW),
  };
}

const CHOICE_EXPECTATIONS = [
  {
    stageId: "forest-approach",
    title: "Emboscada na trilha das raízes",
    bannerUrl: CHAPTER06_DECISION_MEDIA.approachRoots,
    options: [
      {
        id: "flank-roots",
        label: "Contornar pela crista de raízes ao norte (Flanco tático)",
        badge: "Flanco elevado · Terreno alto",
        imageUrl: CHAPTER06_DECISION_MEDIA.routeNorthRidge,
        nextStageId: "forest-scouts",
        event: "forest-scouts-flank",
      },
      {
        id: "safe-trail",
        label: "Avançar em formação firme pelo trilho oeste (Rota segura)",
        badge: "Trilho firme · Cobertura mútua",
        imageUrl: CHAPTER06_DECISION_MEDIA.routeWestTrail,
        nextStageId: "forest-scouts",
        event: "forest-scouts-safe",
      },
    ],
  },
  {
    stageId: "forest-choice",
    title: "Dara e o curandeiro isolado",
    bannerUrl: CHAPTER06_DECISION_MEDIA.daraCrossroads,
    options: [
      {
        id: "rescue-healer",
        label: "Seguir a marca da erva para resgatar Nilo (Missão opcional)",
        badge: "Opcional · Abrigo de Nilo",
        imageUrl: CHAPTER06_DECISION_MEDIA.routeNiloShelter,
        nextStageId: "forest-rescue",
        event: "forest-rescue-accepted",
      },
      {
        id: "follow-trail",
        label: "Seguir a marca da pedra direto rumo à saída da mata",
        badge: "Rota principal · Rumo à garganta",
        imageUrl: CHAPTER06_DECISION_MEDIA.routeStoneGorge,
        nextStageId: "forest-nest-clue",
        event: "forest-rescue-declined",
      },
    ],
  },
  {
    stageId: "forest-nest-clue",
    title: "À beira do ninho da Tecelã",
    bannerUrl: CHAPTER06_DECISION_MEDIA.nestClue,
    options: [
      {
        id: "approach-high-roots",
        label: "Entrar pelo terraço de raízes ao norte (Terreno alto e alcance)",
        badge: "Terraço norte · +1 terreno elevado",
        imageUrl: CHAPTER06_DECISION_MEDIA.routeNestRidge,
        nextStageId: "forest-predator",
        event: "forest-boss-approach-ridge",
      },
      {
        id: "approach-firm-flank",
        label: "Avançar pelo corredor firme ao sul (Interceptar ajudantes)",
        badge: "Corredor sul · Cobertura e flanco",
        imageUrl: CHAPTER06_DECISION_MEDIA.routeNestCorridor,
        nextStageId: "forest-predator",
        event: "forest-boss-approach-flank",
      },
    ],
  },
] as const;

const ENCOUNTER_AND_SCENE_EXPECTATIONS = [
  {
    stageId: "forest-scouts",
    title: "Trilha das raízes",
    bannerUrl: CHAPTER06_DECISION_MEDIA.approachRoots,
    primarySoloAction: "Iniciar combate",
  },
  {
    stageId: "forest-rescue",
    title: "Abrigo do curandeiro",
    bannerUrl: CHAPTER06_DECISION_MEDIA.routeNiloShelter,
    primarySoloAction: "Iniciar combate",
    optionalSoloAction: "Abandonar missão opcional",
  },
  {
    stageId: "forest-healer",
    title: "O relato de Nilo",
    bannerUrl: CHAPTER06_DECISION_MEDIA.routeNiloShelter,
    primarySoloAction: "Continuar história",
  },
  {
    stageId: "forest-predator",
    title: "A Tecelã das Raízes",
    bannerUrl: CHAPTER06_DECISION_MEDIA.nestClue,
    primarySoloAction: "Iniciar combate",
  },
  {
    stageId: "forest-ending",
    title: "A marca da garganta",
    bannerUrl: CHAPTER06_DECISION_MEDIA.routeStoneGorge,
    primarySoloAction: "Concluir Capítulo 6",
  },
] as const;

describe("Chapter 06 illustrations in Solo CampaignJourneyPanel and Co-op Journey", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    window.localStorage.clear();
    resetCampaignStore();
  });

  test.each(CHOICE_EXPECTATIONS)(
    "Solo CampaignJourneyPanel renders 3 distinct WebP arts, crop classes, badges, prose, and invariant choices for $stageId",
    (spec) => {
      const saves = buildCh6StageSaves();
      const save = saves[spec.stageId];
      const stage = journeyStage(save)!;
      const progress = journeyProgress(save)!;
      const onChoice = vi.fn();

      render(
        <CampaignJourneyPanel
          chapter={ch6}
          stage={stage}
          progress={progress}
          save={save}
          error={null}
          onAdvance={vi.fn()}
          onChoice={onChoice}
          onCombat={vi.fn()}
          onSkip={vi.fn()}
          onOverview={vi.fn()}
          onEquipment={vi.fn()}
        />,
      );

      expect(screen.getByRole("heading", { name: spec.title })).toBeTruthy();
      expect(screen.getByText(stage.prose[0]!)).toBeTruthy();

      const banner = screen.getByRole("img", { name: spec.title });
      expect(banner.getAttribute("src")).toBe(spec.bannerUrl);
      expect(banner.className).toContain("aspect-[21/9]");
      expect(banner.className).toContain("object-cover");

      const renderedSrcs = new Set<string>([banner.getAttribute("src")!]);

      for (const opt of spec.options) {
        const cardImg = screen.getByRole("img", { name: opt.label });
        expect(cardImg.getAttribute("src")).toBe(opt.imageUrl);
        expect(cardImg.className).toContain("object-cover");
        expect(cardImg.parentElement?.className).toContain("aspect-[16/9]");
        expect(screen.getByText(opt.badge)).toBeTruthy();
        renderedSrcs.add(cardImg.getAttribute("src")!);

        const optionButton = screen.getByRole("button", { name: new RegExp(opt.label.slice(0, 24)) });
        fireEvent.click(optionButton);
        expect(onChoice).toHaveBeenLastCalledWith(opt.id);

        // Choice transition remains strictly invariant (nextStageId, event, no spurious rewards)
        const nextSave = chooseJourneyOption(save, opt.id);
        expect(journeyStage(nextSave)?.id).toBe(opt.nextStageId);
        expect(journeyProgress(nextSave)?.events).toContain(opt.event);
        expect(nextSave.claimedRewards).toEqual(save.claimedRewards);
        expect(nextSave.party[0]?.xp).toBe(save.party[0]?.xp);
      }

      expect(renderedSrcs.size).toBe(3);
    },
  );

  test.each(CHOICE_EXPECTATIONS)(
    "Co-op Journey renders the same 3 distinct WebP arts and forwards choice actions for $stageId",
    (spec) => {
      const saves = buildCh6StageSaves();
      const state = buildCoopTableState(saves[spec.stageId]);
      const play = vi.fn(async () => {});

      render(<Journey state={state} admin play={play} busy={false} />);

      const banner = screen.getByRole("img", { name: spec.title });
      expect(banner.getAttribute("src")).toBe(spec.bannerUrl);

      const renderedSrcs = new Set<string>([banner.getAttribute("src")!]);
      for (const opt of spec.options) {
        const cardImg = screen.getByRole("img", { name: opt.label });
        expect(cardImg.getAttribute("src")).toBe(opt.imageUrl);
        expect(cardImg.parentElement?.className).toContain("aspect-[16/9]");
        renderedSrcs.add(cardImg.getAttribute("src")!);

        fireEvent.click(screen.getByRole("button", { name: new RegExp(opt.label.slice(0, 24)) }));
        expect(play).toHaveBeenLastCalledWith({ type: "choice", optionId: opt.id });
      }
      expect(renderedSrcs.size).toBe(3);

      // Verify chapter stage definition still has exactly 9 total stages
      expect(CHAPTER06_JOURNEY.stages).toHaveLength(9);
    },
  );

  test.each(ENCOUNTER_AND_SCENE_EXPECTATIONS)(
    "Solo CampaignJourneyPanel renders narrative WebP poster (never ground/map fallback) for $stageId",
    (spec) => {
      const saves = buildCh6StageSaves();
      const save = saves[spec.stageId];
      const stage = journeyStage(save)!;
      const progress = journeyProgress(save)!;
      const onCombat = vi.fn();
      const onAdvance = vi.fn();
      const onSkip = vi.fn();

      render(
        <CampaignJourneyPanel
          chapter={ch6}
          stage={stage}
          progress={progress}
          save={save}
          error={null}
          onAdvance={onAdvance}
          onChoice={vi.fn()}
          onCombat={onCombat}
          onSkip={onSkip}
          onOverview={vi.fn()}
          onEquipment={vi.fn()}
        />,
      );

      expect(screen.getByRole("heading", { name: spec.title })).toBeTruthy();
      const banner = screen.getByRole("img", { name: spec.title });
      const src = banner.getAttribute("src");
      expect(src).toBe(spec.bannerUrl);
      expect(src).not.toContain("/ground/");
      expect(src).not.toContain("/maps/");
      expect(banner.className).toContain("aspect-[21/9]");
      expect(banner.className).toContain("object-cover");

      fireEvent.click(screen.getByRole("button", { name: spec.primarySoloAction }));
      if (stage.kind === "encounter") {
        expect(onCombat).toHaveBeenCalledTimes(1);
      } else {
        expect(onAdvance).toHaveBeenCalledTimes(1);
      }

      if ("optionalSoloAction" in spec && spec.optionalSoloAction) {
        fireEvent.click(screen.getByRole("button", { name: spec.optionalSoloAction }));
        expect(onSkip).toHaveBeenCalledTimes(1);
      }
    },
  );

  test.each(ENCOUNTER_AND_SCENE_EXPECTATIONS)(
    "Co-op Journey renders narrative WebP poster (never ground/map fallback) for $stageId",
    (spec) => {
      const saves = buildCh6StageSaves();
      const state = buildCoopTableState(saves[spec.stageId]);
      const play = vi.fn(async () => {});

      render(<Journey state={state} admin play={play} busy={false} />);

      const banner = screen.getByRole("img", { name: spec.title });
      const src = banner.getAttribute("src");
      expect(src).toBe(spec.bannerUrl);
      expect(src).not.toContain("/ground/");
      expect(src).not.toContain("/maps/");
    },
  );

  test("CampaignClient entry point transitions from forest-choice to forest-rescue with Nilo shelter banner and survives reload", () => {
    const saves = buildCh6StageSaves();
    commitCampaignSave(saves["forest-choice"]);

    const view = render(<CampaignClient />);
    expect(screen.getByRole("heading", { name: "Dara e o curandeiro isolado" })).toBeTruthy();

    fireEvent.click(
      screen.getByRole("button", { name: /Seguir a marca da erva para resgatar Nilo/i }),
    );

    expect(screen.getByRole("heading", { name: "Abrigo do curandeiro" })).toBeTruthy();
    const banner = screen.getByRole("img", { name: "Abrigo do curandeiro" });
    expect(banner.getAttribute("src")).toBe(CHAPTER06_DECISION_MEDIA.routeNiloShelter);
    expect(banner.getAttribute("src")).not.toContain("forest-moss-trail");

    // Simulate reload directly on forest-rescue saved in localStorage
    view.unmount();
    render(<CampaignClient />);
    expect(screen.getByRole("heading", { name: "Abrigo do curandeiro" })).toBeTruthy();
    expect(screen.getByRole("img", { name: "Abrigo do curandeiro" }).getAttribute("src")).toBe(
      CHAPTER06_DECISION_MEDIA.routeNiloShelter,
    );
  });
});
