/**
 * @vitest-environment jsdom
 */
import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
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
  confirmPerceptionAssisted,
  emitPerceptionSignal,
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

describe("CampaignExploration UI flows (narrative scenes without 3D board)", () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetCampaignStore();
  });

  afterEach(() => {
    cleanup();
    window.localStorage.clear();
    resetCampaignStore();
  });

  test("Ch1 post-victory explores wagon marks, shows skill breakdown, rolls d20, persists across reload", () => {
    commitCampaignSave(makeCh1Complete());
    const view = render(<CampaignClient />);

    // Perception controls do not appear outside the 3D tabletop
    expect(screen.queryByRole("button", { name: "Percebi algo!" })).toBeNull();
    expect(screen.queryByLabelText("Confirmação assistida")).toBeNull();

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

  test("scenes without public targets hide out-of-board exploration & perception controls completely", () => {
    // 1) Ch2 arrival video scene has no exploration targets -> clean UI, no dead buttons
    commitCampaignSave(openChapterIntro(makeCh1Complete(), CH2));
    const view0 = render(<CampaignClient />);
    expect(screen.queryByRole("button", { name: /Explorar/i })).toBeNull();
    expect(screen.queryByRole("button", { name: "Percebi algo!" })).toBeNull();
    view0.unmount();

    // 2) mara-choice has NO targets -> clean UI
    resetCampaignStore();
    commitCampaignSave(makeAtMaraChoice());
    const view1 = render(<CampaignClient />);
    expect(screen.queryByRole("button", { name: /Explorar/i })).toBeNull();
    expect(screen.queryByRole("button", { name: "Percebi algo!" })).toBeNull();
    view1.unmount();

    // 3) crypt-riddle before confirmation renders identical empty state (no secret leak)
    resetCampaignStore();
    commitCampaignSave(makeAtCh4Riddle());
    render(<CampaignClient />);
    expect(screen.queryByRole("button", { name: /Explorar/i })).toBeNull();
    expect(screen.queryByRole("button", { name: "Percebi algo!" })).toBeNull();
  });

  test("legacy saves with already-confirmed Ch4 target still render trained-only guard cleanly", () => {
    const base = makeAtCh4Riddle();
    const emitted = emitPerceptionSignal(base, "crypt-inscription-glint", 1000);
    const confirmed = confirmPerceptionAssisted(
      emitted,
      { occurrenceId: "sig:crypt-inscription-glint:v1" },
      2000,
    );
    commitCampaignSave(confirmed);
    render(<CampaignClient />);

    fireEvent.click(screen.getByRole("button", { name: /Explorar/i }));
    expect(
      screen.getByRole("heading", { name: "Sulcos antigos na lateral do registro" }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Analisar o resíduo do selo/i }));
    expect(screen.getAllByText("Requer graduação").length).toBeGreaterThanOrEqual(1);
  });

  test("Ch3 copper-ronda social Bluff success avoids combat and failure leads into real arena combat", () => {
    const atRonda = makeAtCh3Ronda();
    const hero = atRonda.party[0]!;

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
