/**
 * @vitest-environment jsdom
 */
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { DEFAULT_CAMPAIGN_SETTINGS } from "@/lib/campaign/adaptive";
import { advanceJourneyEncounter, advanceJourneyScene, chooseJourneyOption } from "@/lib/campaign/journey";
import { buildPilotRoster, cloneCharacterForCampaign } from "@/lib/campaign/party";
import {
  commitCampaignSave,
  configureCampaign,
  createInitialCampaignSave,
  getClientCampaignSnapshot,
  openChapterIntro,
  resetCampaignStore,
  startChapterCombat,
  updateActiveCombat,
} from "@/lib/campaign/storage";
import { CAMPAIGN_STORAGE_KEY, type CampaignSaveV1 } from "@/lib/campaign/types";
import { FIRST_CHAPTER_ID } from "@/lib/campaign/valdoria";
import { resetCharactersCache } from "@/lib/client/characters";
import { generateCharacter } from "@/lib/game/generate-character";
import type { BoardSceneProps } from "@/lib/minis/board-scene";
import type { CharacterBuild } from "@/lib/rules/types";
import { initialSave, newHero, projectCoopStateForPlayer } from "@/lib/server/campaign/rules";
import type { TableState } from "@/components/coop/shared";

let mockPhone = false;

vi.mock("@/components/arena/usePhone", () => ({
  usePhone: () => mockPhone,
}));

vi.mock("@/components/TokenPreview", () => ({
  TokenPreview: ({ tokenId }: { tokenId: string }) => (
    <div data-testid="mock-token-preview">{tokenId}</div>
  ),
}));

vi.mock("next/dynamic", () => ({
  default: () =>
    function MockDynamicBoard(props: BoardSceneProps) {
      return (
        <div
          data-testid="mock-board-3d"
          data-scene-preset={props.scenePreset ?? ""}
        />
      );
    },
}));

vi.mock("@/components/ArenaBoard3D", () => ({
  ArenaBoard3D: (props: BoardSceneProps) => (
    <div
      data-testid="mock-board-3d"
      data-scene-preset={props.scenePreset ?? ""}
    />
  ),
}));

import { CampaignClient } from "./CampaignClient";
import { CombatGrimoireNoticeBanner } from "./CombatGrimoireNoticeBanner";
import { Battle } from "@/components/coop/Journey";

const CH2 = "ch02-moinho-abandonado";
const CH3 = "ch03-minas-de-cobre";
const CH4 = "ch04-cripta-sem-descanso";
const CH5 = "ch05-ponte-dos-exilados";
const CH6 = "ch06-floresta-esquecida";
const NOW = "2026-12-27T15:20:00.000Z";
const SAMPLE_NOTICE =
  "Nova preparação na ficha global de Summit Porter (Teste) (rev 5): a nova preparação entra após o encontro e em janela de preparo permitida.";

function winCombat(save: CampaignSaveV1): CampaignSaveV1 {
  return updateActiveCombat(save, {
    ...save.activeCombat!,
    status: "party_won",
    combatants: save.activeCombat!.combatants.map((c) =>
      c.team === "monsters" ? { ...c, hp: 0, conditions: ["dead"] } : c,
    ),
  });
}

function makeSoloCh06RescueWithGlobalPrepNotice() {
  const globalSummit: CharacterBuild = {
    ...generateCharacter({ classId: "wizard", level: 4, seed: 604 }),
    id: "global-summit-porter",
    name: "Summit Porter (Teste)",
    bag: ["torch"],
    spells: ["magic-missile", "mage-armor", "shield", "grease"],
    grimoire: {
      spellbook: ["magic-missile", "mage-armor", "shield", "grease"],
      preparedSpells: {
        "1": ["magic-missile", "shield"],
      },
      revision: 5,
    },
  };
  const storySummit: CharacterBuild = {
    ...cloneCharacterForCampaign(globalSummit),
    grimoire: {
      spellbook: ["magic-missile", "mage-armor", "shield", "grease"],
      preparedSpells: {
        "1": ["magic-missile", "mage-armor"],
      },
      revision: 4,
    },
  };
  const party = [
    { ...storySummit, inventoryInstances: [] },
    ...buildPilotRoster(4)
      .slice(1, 4)
      .map((hero) => ({ ...hero, bag: [...(hero.bag ?? []), "torch"], inventoryInstances: [] })),
  ];
  const configured = configureCampaign(createInitialCampaignSave(party), {
    version: 1,
    difficulty: "adventurer",
    startingLevel: 4,
  });
  const unlocked: CampaignSaveV1 = {
    ...configured,
    companionSources: { [storySummit.id]: globalSummit.id },
    prologueCompleted: true,
    completedChapterIds: [FIRST_CHAPTER_ID, CH2, CH3, CH4, CH5],
  };

  let save = openChapterIntro(unlocked, CH6);
  save = advanceJourneyScene(save);
  save = chooseJourneyOption(save, "flank-roots");
  save = advanceJourneyEncounter(winCombat(startChapterCombat(save)));
  save = chooseJourneyOption(save, "rescue-healer");
  save = startChapterCombat(save);
  const summitTurnIdx = save.activeCombat!.initiative.findIndex((i) => i.id === storySummit.id);
  if (summitTurnIdx >= 0) {
    save = updateActiveCombat(save, { ...save.activeCombat!, turnIndex: summitTurnIdx });
  }

  return { save, globalSummit };
}

function makeCoopBattleStateWithNotice(combatStatus: "active" | "party_won" = "active"): TableState {
  const host = {
    ...newHero({ userId: "host-1", classId: "wizard", hero: null }, 4, "coop-summit", 404),
    name: "Summit Porter (Teste)",
    bag: ["torch"],
  };
  const base = initialSave(
    host,
    { ...DEFAULT_CAMPAIGN_SETTINGS, startingLevel: 4 },
    NOW,
  );
  const unlocked: CampaignSaveV1 = {
    ...base,
    prologueCompleted: true,
    completedChapterIds: [FIRST_CHAPTER_ID, CH2, CH3, CH4, CH5],
  };
  let save = openChapterIntro(unlocked, CH6);
  save = advanceJourneyScene(save);
  save = chooseJourneyOption(save, "flank-roots");
  save = advanceJourneyEncounter(winCombat(startChapterCombat(save)));
  save = chooseJourneyOption(save, "rescue-healer");
  save = startChapterCombat(save);
  if (combatStatus === "party_won") {
    save = winCombat(save);
  }
  const projected = projectCoopStateForPlayer(save, "host-1");
  return {
    id: "camp-hud-stack",
    title: "Valdória HUD QA",
    you: "host-1",
    ownerId: "host-1",
    revision: save.revision,
    session: {
      id: "sess-hud-stack",
      campaignId: "camp-hud-stack",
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
        classId: "wizard",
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
    party: save.party,
    grimoireSyncPreview: {
      heroId: host.id,
      heroName: host.name,
      sourceCharacterId: "global-summit-porter",
      sourceCharacterName: host.name,
      sourceRevision: 5,
      storyRevision: 4,
      eligibility: {
        allowed: false,
        blockCode: "combat-in-progress",
        messagePt: "Em combate ativo.",
      },
      windowMode: "open-slots-only",
      windowModeByProgression: {},
      windowLabelPt: "Em combate",
      clockDeltaMinutes: 0,
      hasApplicableChanges: false,
      hasDeferredChanges: true,
      hasSourceNewerRevision: true,
      combatNoticePt: SAMPLE_NOTICE,
      circles: [],
      anyspellAdded: [],
      anyspellRejected: [],
      warningsPt: [],
      summaryPt: SAMPLE_NOTICE,
    },
    serverNowMs: Date.parse(NOW),
  };
}

function setViewport(width: number, height: number) {
  mockPhone = width < 768;
  Object.defineProperty(window, "innerWidth", { writable: true, configurable: true, value: width });
  Object.defineProperty(window, "innerHeight", { writable: true, configurable: true, value: height });
}

describe("Combat HUD stack (Objetivo + Ambiente/Tocha + Aviso de Grimório)", () => {
  beforeEach(() => {
    setViewport(2048, 1055);
    window.localStorage.clear();
    resetCampaignStore();
    resetCharactersCache();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ characters: [] }), { status: 200 })),
    );
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    window.localStorage.clear();
    resetCampaignStore();
    resetCharactersCache();
  });

  test.each([
    { label: "desktop 2048x1055", width: 2048, height: 1055 },
    { label: "desktop 1280x720", width: 1280, height: 720 },
    { label: "mobile 390x844", width: 390, height: 844 },
  ])(
    "Solo CampaignClient renders Objective, Vision HUD, and Grimoire Notice in one non-overlapping HUD stack ($label)",
    ({ width, height }) => {
      setViewport(width, height);
      const { save, globalSummit } = makeSoloCh06RescueWithGlobalPrepNotice();
      window.localStorage.setItem("dvinte.characters", JSON.stringify([globalSummit]));
      commitCampaignSave(save);

      const { container } = render(<CampaignClient />);

      const stack = screen.getByTestId("arena-top-hud-stack");
      expect(stack.className).toContain("pointer-events-none");
      expect(stack.className).toContain("flex-col");
      expect(stack.className).toContain("items-center");
      expect(stack.className).toContain("gap-1.5");
      expect(stack.className).toContain("lg:left-[272px]");
      expect(stack.className).toContain("lg:right-[416px]");

      const objective = within(stack).getByTestId("combat-objective-banner");
      const visionHud = within(stack).getByTestId("vision-hud");
      const notice = within(stack).getByTestId("combat-grimoire-notice");

      // Exact single-stack vertical order: Objective -> Environment/Torch -> Grimoire Notice
      const directChildren = Array.from(stack.children);
      expect(directChildren.indexOf(objective)).toBe(0);
      expect(directChildren.indexOf(visionHud)).toBe(1);
      expect(directChildren.indexOf(notice)).toBe(2);

      // None of the three stacked banners uses independent fixed/absolute overlays
      for (const el of [objective, visionHud, notice]) {
        expect(el.className).not.toMatch(/\b(fixed|absolute)\b/);
        expect(el.className).toContain("max-w-full");
      }

      // No legacy rogue `fixed left-1/2 top-14` overlay anywhere in the tree
      expect(container.querySelector(".fixed.top-14")).toBeNull();

      // All three HUD elements are simultaneously readable and responsive
      expect(objective.textContent).toContain("Objetivo:");
      expect(objective.textContent).toContain("Libere o abrigo de Nilo");
      expect(visionHud.textContent).toContain("Ambiente: Penumbra");
      expect(within(visionHud).getByRole("button", { name: "Acender Tocha" })).toBeTruthy();
      expect(notice.textContent).toContain("Nova preparação na ficha global de Summit Porter (Teste) (rev 5)");
      expect(notice.className).toContain("pointer-events-auto");
      expect(notice.className).toContain("min-w-0");
      expect(notice.firstElementChild?.className).toContain("max-h-20");
      expect(notice.firstElementChild?.className).toContain("overflow-y-auto");
      expect(notice.firstElementChild?.className).toContain("break-words");

      // Torch control remains interactive alongside the notice
      fireEvent.click(within(visionHud).getByRole("button", { name: "Acender Tocha" }));
      expect(within(visionHud).getByRole("button", { name: "Apagar Tocha" })).toBeTruthy();

      // Dismissing the notice hides only the notice without mutating save, revision, or spells
      const snapshotBefore = getClientCampaignSnapshot().save;
      const rawStorageBefore = window.localStorage.getItem(CAMPAIGN_STORAGE_KEY);
      fireEvent.click(within(notice).getByRole("button", { name: "Ocultar aviso de preparação" }));

      expect(screen.queryByTestId("combat-grimoire-notice")).toBeNull();
      expect(within(stack).getByTestId("combat-objective-banner")).toBeTruthy();
      expect(within(stack).getByTestId("vision-hud")).toBeTruthy();
      expect(getClientCampaignSnapshot().save.revision).toBe(snapshotBefore.revision);
      expect(window.localStorage.getItem(CAMPAIGN_STORAGE_KEY)).toBe(rawStorageBefore);
      expect(getClientCampaignSnapshot().save.party[0]?.grimoire?.preparedSpells?.["1"]).toEqual([
        "magic-missile",
        "mage-armor",
      ]);
    },
  );

  test.each([
    { label: "desktop 2048x1055", width: 2048, height: 1055 },
    { label: "mobile 390x844", width: 390, height: 844 },
  ])(
    "Co-op Battle renders Turn banner, Vision HUD, and Grimoire Notice in the same single HUD stack without triggering server commands on dismiss ($label)",
    ({ width, height }) => {
      setViewport(width, height);
      const state = makeCoopBattleStateWithNotice("active");
      const play = vi.fn(async () => {});

      const { container } = render(
        <Battle state={state} admin play={play} busy={false} exit={vi.fn()} />,
      );

      const stack = screen.getByTestId("arena-top-hud-stack");
      const turnBanner = within(stack).getByTestId("turn");
      const visionHud = within(stack).getByTestId("vision-hud");
      const notice = within(stack).getByTestId("combat-grimoire-notice");

      const directChildren = Array.from(stack.children);
      expect(directChildren.indexOf(turnBanner)).toBe(0);
      expect(directChildren.indexOf(visionHud)).toBe(1);
      expect(directChildren.indexOf(notice)).toBe(2);
      expect(turnBanner.className).toContain("max-w-full");
      expect(turnBanner.className).toContain("break-words");
      expect(container.querySelector(".fixed.top-14")).toBeNull();
      expect(notice.textContent).toContain("Summit Porter (Teste) (rev 5)");

      fireEvent.click(within(notice).getByRole("button", { name: "Ocultar aviso de preparação" }));
      expect(screen.queryByTestId("combat-grimoire-notice")).toBeNull();
      expect(within(stack).getByTestId("turn")).toBeTruthy();
      expect(within(stack).getByTestId("vision-hud")).toBeTruthy();
      expect(play).not.toHaveBeenCalled();
    },
  );

  test("Co-op Battle omits grimoire combat notice after combat is won", () => {
    const state = makeCoopBattleStateWithNotice("party_won");
    render(<Battle state={state} admin play={vi.fn(async () => {})} busy={false} exit={vi.fn()} />);
    expect(screen.queryByTestId("combat-grimoire-notice")).toBeNull();
  });

  test("CombatGrimoireNoticeBanner reappears when global revision changes or scope changes, and deduplicates multiple notices", () => {
    const rev5 = SAMPLE_NOTICE;
    const rev6 =
      "Nova preparação na ficha global de Summit Porter (Teste) (rev 6): a nova preparação entra após o encontro e em janela de preparo permitida.";

    const { rerender } = render(
      <CombatGrimoireNoticeBanner notices={[rev5, rev5]} scopeKey="combat-a" />,
    );
    expect(screen.getAllByText(/Summit Porter \(Teste\) \(rev 5\)/)).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: "Ocultar aviso de preparação" }));
    expect(screen.queryByTestId("combat-grimoire-notice")).toBeNull();

    // Newer global revision re-surfaces the notice automatically
    rerender(<CombatGrimoireNoticeBanner notices={[rev6]} scopeKey="combat-a" />);
    expect(screen.getByTestId("combat-grimoire-notice").textContent).toContain("(rev 6)");

    // Dismissing again still reappears on a different encounter scope
    fireEvent.click(screen.getByRole("button", { name: "Ocultar aviso de preparação" }));
    expect(screen.queryByTestId("combat-grimoire-notice")).toBeNull();

    rerender(<CombatGrimoireNoticeBanner notices={[rev6]} scopeKey="combat-b" />);
    expect(screen.getByTestId("combat-grimoire-notice")).toBeTruthy();
  });
});
