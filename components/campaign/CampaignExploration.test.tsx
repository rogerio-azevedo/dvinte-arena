/**
 * @vitest-environment jsdom
 */
import type { ReactNode } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  advanceJourneyEncounter,
  advanceJourneyScene,
  chooseJourneyOption,
} from "@/lib/campaign/journey";
import {
  commitCampaignSave,
  createInitialCampaignSave,
  finishChapterScreen,
  getClientCampaignSnapshot,
  openChapterIntro,
  resetCampaignStore,
  startChapterCombat,
  updateActiveCombat,
} from "@/lib/campaign/storage";
import { CAMPAIGN_STORAGE_KEY, type CampaignSaveV1 } from "@/lib/campaign/types";
import { FIRST_CHAPTER_ID } from "@/lib/campaign/valdoria";
import {
  NEUTRAL_NO_ACTIONS_MESSAGE,
  NEUTRAL_NO_SIGNAL_MESSAGE,
  emitPerceptionSignal,
  getPerceptionSignal,
  resolveExplorationCheck,
} from "@/lib/campaign/exploration";
import type { CombatState } from "@/lib/rules/types";

vi.mock("@/components/ArenaClient", () => ({
  ArenaClient: ({
    combat,
    topBanner,
  }: {
    combat: CombatState;
    topBanner?: ReactNode;
  }) => (
    <div data-testid="mock-exploration-arena">
      {topBanner}
      <span data-testid="arena-round">{combat.round}</span>
    </div>
  ),
}));

import { CampaignClient } from "./CampaignClient";

const CH2 = "ch02-moinho-abandonado";
const CH3 = "ch03-minas-de-cobre";
const CH4 = "ch04-cripta-sem-descanso";

function win(save: CampaignSaveV1): CampaignSaveV1 {
  return updateActiveCombat(save, {
    ...save.activeCombat!,
    status: "party_won",
    combatants: save.activeCombat!.combatants.map((c) =>
      c.team === "monsters" ? { ...c, hp: 0, conditions: ["dead"] } : c,
    ),
  });
}

function makeCh1Complete(): CampaignSaveV1 {
  const s = startChapterCombat(createInitialCampaignSave(), FIRST_CHAPTER_ID);
  return finishChapterScreen(win(s));
}

function makeAtMaraChoice(): CampaignSaveV1 {
  let s = makeCh1Complete();
  s = openChapterIntro(s, CH2);
  s = advanceJourneyScene(s);
  s = advanceJourneyEncounter(win(startChapterCombat(s)));
  return advanceJourneyScene(s); // mara-choice
}

function makeAtCh3Arrival(): CampaignSaveV1 {
  let s = makeAtMaraChoice();
  s = chooseJourneyOption(s, "decline");
  s = finishChapterScreen(advanceJourneyEncounter(win(startChapterCombat(s))));
  return openChapterIntro(s, CH3);
}

function makeAtCh3Ronda(): CampaignSaveV1 {
  let s = makeAtCh3Arrival();
  s = advanceJourneyScene(s);
  s = advanceJourneyEncounter(win(startChapterCombat(s)));
  return chooseJourneyOption(s, "force");
}

function makeAtCh4Riddle(): CampaignSaveV1 {
  let s = makeAtCh3Arrival();
  s = advanceJourneyScene(s);
  s = advanceJourneyEncounter(win(startChapterCombat(s)));
  s = chooseJourneyOption(s, "truce");
  s = finishChapterScreen(advanceJourneyEncounter(win(startChapterCombat(advanceJourneyScene(s)))));
  s = openChapterIntro(s, CH4);
  s = advanceJourneyScene(s);
  s = advanceJourneyEncounter(win(startChapterCombat(s)));
  s = chooseJourneyOption(advanceJourneyScene(s), "leave-names");
  return advanceJourneyEncounter(win(startChapterCombat(s)));
}

describe("CampaignExploration UI flows", () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetCampaignStore();
  });

  afterEach(() => {
    vi.useRealTimers();
    cleanup();
    window.localStorage.clear();
    resetCampaignStore();
  });

  test("Ch1 post-victory explores wagon marks, shows skill breakdown, rolls d20, persists across reload", () => {
    commitCampaignSave(makeCh1Complete());
    const view = render(<CampaignClient />);

    // Shortcut X opens Explorar panel
    fireEvent.keyDown(window, { key: "x" });
    expect(screen.getByRole("heading", { name: "Vestígios na madeira da carroça" })).toBeTruthy();

    // Breakdown toggle shows real parts
    fireEvent.click(screen.getAllByRole("button", { name: "Composição" })[0]!);
    expect(screen.getByText(/graduações:/i)).toBeTruthy();

    // Roll d20 persists result immediately
    fireEvent.click(screen.getByRole("button", { name: "Rolar d20" }));
    expect(screen.getByText(/Tentativas registradas neste alvo/i)).toBeTruthy();
    expect(screen.getByText(/Diário de exploração/i)).toBeTruthy();

    const persisted = window.localStorage.getItem(CAMPAIGN_STORAGE_KEY)!;
    const beforeReloadRev = getClientCampaignSnapshot().save.revision;
    view.unmount();
    resetCampaignStore();
    window.localStorage.setItem(CAMPAIGN_STORAGE_KEY, persisted);

    render(<CampaignClient />);
    fireEvent.click(screen.getByRole("button", { name: /Explorar/i }));
    expect(screen.getByText(/Tentativas registradas neste alvo/i)).toBeTruthy();
    expect(getClientCampaignSnapshot().save.revision).toBe(beforeReloadRev);
  });

  test("empty scene and scene with unconfirmed hidden signal render identical neutral feedback", () => {
    // 1) mara-choice has NO hidden targets at all
    commitCampaignSave(makeAtMaraChoice());
    const view1 = render(<CampaignClient />);
    fireEvent.click(screen.getByRole("button", { name: /Explorar/i }));
    expect(screen.getByText(NEUTRAL_NO_ACTIONS_MESSAGE)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Percebi algo!" }));
    expect(screen.getByText(NEUTRAL_NO_SIGNAL_MESSAGE)).toBeTruthy();
    view1.unmount();

    // 2) crypt-riddle has a locked hidden target (before signal confirmation)
    resetCampaignStore();
    commitCampaignSave(makeAtCh4Riddle());
    render(<CampaignClient />);
    fireEvent.click(screen.getByRole("button", { name: /Explorar/i }));
    expect(screen.getByText(NEUTRAL_NO_ACTIONS_MESSAGE)).toBeTruthy();
  });

  test("Ch3 copper-arrival emits scripted signal, confirms stimulus via 4 choices, unlocks hidden target", () => {
    vi.useFakeTimers();
    commitCampaignSave(makeAtCh3Arrival());
    render(<CampaignClient />);

    // Advance past signal emission delay
    act(() => {
      vi.advanceTimersByTime(1000);
    });

    const spec = getPerceptionSignal("mine-metal-echo")!;
    expect(screen.getAllByText(spec.cue.label).length).toBeGreaterThanOrEqual(1);

    // Click "Percebi algo!" -> opens 4-option confirmation quiz
    fireEvent.click(screen.getByRole("button", { name: "Percebi algo!" }));
    expect(screen.getByText(spec.confirmation.prompt)).toBeTruthy();

    // Pick correct stimulus -> unlocks lateral echo target in Explorar
    const correctOption = spec.confirmation.options.find(
      (opt) => opt.id === spec.confirmation.correctOptionId,
    )!;
    fireEvent.click(screen.getByRole("button", { name: correctOption.label }));
    expect(
      screen.getByRole("heading", { name: "Corredor lateral de onde veio o eco metálico" }),
    ).toBeTruthy();

    // Roll Listen on unlocked target
    fireEvent.click(screen.getByRole("button", { name: "Rolar d20" }));
    expect(screen.getByText(/Tentativas registradas neste alvo/i)).toBeTruthy();
  });

  test("Ch4 crypt-riddle assisted confirmation unlocks target and shows trained-only guard", () => {
    const base = makeAtCh4Riddle();
    const withSignal = emitPerceptionSignal(base, "crypt-inscription-glint", Date.now());
    commitCampaignSave(withSignal);
    render(<CampaignClient />);

    // Turn on Confirmação assistida
    fireEvent.click(screen.getByLabelText("Confirmação assistida"));
    fireEvent.click(screen.getByRole("button", { name: "Percebi algo!" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirmar que percebi" }));

    expect(
      screen.getByRole("heading", { name: "Sulcos antigos na lateral do registro" }),
    ).toBeTruthy();
    // Choose trained-only action (Identificar Magia)
    fireEvent.click(screen.getByRole("button", { name: /Analisar o resíduo do selo/i }));
    expect(screen.getAllByText("Requer graduação").length).toBeGreaterThanOrEqual(1);
  });

  test("Ch3 copper-ronda social Bluff success avoids combat and failure leads into real arena combat", () => {
    const atRonda = makeAtCh3Ronda();
    const hero = atRonda.party[0]!;

    // Find a deterministic winning seed and losing seed for Bluff
    let winSeed = 1;
    let loseSeed = 1;
    for (let s = 1; s <= 500; s += 1) {
      const next = resolveExplorationCheck(atRonda, {
        targetId: "copper-ronda-outpost",
        actionId: "bluff-ronda",
        characterId: hero.id,
        seed: s,
      });
      const roll = next.exploration?.targets["copper-ronda-outpost"]?.rolls.party;
      if (roll?.success) {
        winSeed = s;
        break;
      }
    }
    for (let s = 1; s <= 500; s += 1) {
      const next = resolveExplorationCheck(atRonda, {
        targetId: "copper-ronda-outpost",
        actionId: "bluff-ronda",
        characterId: hero.id,
        seed: s,
      });
      const roll = next.exploration?.targets["copper-ronda-outpost"]?.rolls.party;
      if (roll && !roll.success) {
        loseSeed = s;
        break;
      }
    }

    // 1) Success path: pending route locks encounter buttons; confirming skips to copper-retreat
    const wonBluff = resolveExplorationCheck(atRonda, {
      targetId: "copper-ronda-outpost",
      actionId: "bluff-ronda",
      characterId: hero.id,
      seed: winSeed,
    });
    commitCampaignSave(wonBluff);
    const view1 = render(<CampaignClient />);
    expect(screen.getByRole("button", { name: "Iniciar combate" }).hasAttribute("disabled")).toBe(true);
    expect(
      screen.getByRole("button", { name: "Abandonar missão opcional" }).hasAttribute("disabled"),
    ).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Passar sem combate" }));
    expect(screen.getByRole("heading", { name: "O túnel lateral" })).toBeTruthy();
    expect(screen.getByText(/Ronda contornada por Blefar/i)).toBeTruthy();
    view1.unmount();

    // 2) Failure path: confirming failure enters real combat arena
    resetCampaignStore();
    const lostBluff = resolveExplorationCheck(atRonda, {
      targetId: "copper-ronda-outpost",
      actionId: "bluff-ronda",
      characterId: hero.id,
      seed: loseSeed,
    });
    commitCampaignSave(lostBluff);
    render(<CampaignClient />);
    fireEvent.click(screen.getByRole("button", { name: "Enfrentar a ronda" }));
    expect(screen.getByTestId("mock-exploration-arena")).toBeTruthy();
  });
});
