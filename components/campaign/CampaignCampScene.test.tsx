/**
 * @vitest-environment jsdom
 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { createCampaignCampState } from "@/lib/campaign/camp";
import { buildPilotRoster } from "@/lib/campaign/party";
import type { CampaignCampStage } from "@/lib/campaign/types";
import { getCampaignChapter } from "@/lib/campaign/valdoria";

vi.mock("@/components/ArenaBoard3D", () => ({
  ArenaBoard3D: ({
    scenePreset,
    sceneMode,
    heroStances,
    vision,
  }: {
    scenePreset?: string;
    sceneMode?: string;
    heroStances?: Record<string, string>;
    vision?: { enabled?: boolean; observerSummary?: { badges?: string[] } } | null;
  }) => (
    <div
      data-testid="mock-camp-board"
      data-preset={scenePreset ?? ""}
      data-mode={sceneMode ?? ""}
      data-stances={JSON.stringify(heroStances ?? {})}
      data-vision={vision?.enabled ? (vision.observerSummary?.badges ?? []).join("|") : "off"}
    />
  ),
}));

import { CampaignCampScene } from "./CampaignCampScene";

afterEach(() => {
  cleanup();
});

const ch5 = getCampaignChapter("ch05-ponte-dos-exilados")!;
const stage = ch5.journey!.stages.find((s) => s.id === "bridge-camp") as CampaignCampStage;

describe("CampaignCampScene UI", () => {
  test("renders all 4 posture controls, individual vision pill, night watch, accessible perception modal, and fight/withdraw actions", () => {
    const party = buildPilotRoster(4).slice(0, 3);
    const camp = createCampaignCampState(stage, party, 1);
    const onSetStance = vi.fn();
    const onStartNightWatch = vi.fn();
    const onPerceive = vi.fn();
    const onStartCombat = vi.fn();
    const onEvade = vi.fn();

    const { rerender } = render(
      <CampaignCampScene
        mode="solo"
        chapter={ch5}
        stage={stage}
        camp={camp}
        party={party}
        exitLabel="Campanha"
        onExit={() => {}}
        onMoveHero={() => {}}
        onSetStance={onSetStance}
        onToggleLight={() => {}}
        onStartNightWatch={onStartNightWatch}
        onPerceive={onPerceive}
        onIgnoreCue={() => {}}
        onStartCombat={onStartCombat}
        onEvade={onEvade}
      />,
    );

    const board = screen.getByTestId("mock-camp-board");
    expect(board.getAttribute("data-preset")).toBe("camp-night");
    expect(board.getAttribute("data-mode")).toBe("exploration");
    expect(screen.getByTestId("camp-vision-pill")).toBeTruthy();

    // All 4 posture controls available
    fireEvent.click(screen.getByRole("button", { name: "Sentar" }));
    expect(onSetStance).toHaveBeenCalledWith(party[0]!.id, "seated");
    fireEvent.click(screen.getByRole("button", { name: "Deitar / Dormir" }));
    expect(onSetStance).toHaveBeenCalledWith(party[0]!.id, "sleeping");
    fireEvent.click(screen.getByRole("button", { name: "Levantar" }));
    expect(onSetStance).toHaveBeenCalledWith(party[0]!.id, "awake");
    fireEvent.click(screen.getByRole("button", { name: "Fazer guarda" }));
    expect(onSetStance).toHaveBeenCalledWith(party[0]!.id, "watch");

    fireEvent.click(screen.getByRole("button", { name: "Iniciar vigília da noite" }));
    expect(onStartNightWatch).toHaveBeenCalledTimes(1);

    // Watch cue phase -> Percebi algo! + accessible direct test alternative (no timer gate!)
    const watchCamp = {
      ...camp,
      phase: "watch_cue" as const,
      placements: {
        ...camp.placements,
        [party[0]!.id]: { ...camp.placements[party[0]!.id]!, stance: "watch" as const },
      },
      activeCue: {
        cueId: "camp-twig-snap",
        cueOccurrenceId: "bridge-camp:camp-twig-snap:1",
        firedAt: 1000,
        soundId: "twig-snap",
        origin: { x: 7, y: 1 },
        eligibleHeroIds: [party[0]!.id],
        accessibleAmbientText: "Um galho seco estala discretamente na orla norte.",
        quizChoices: [
          { id: "correct-stimulus", label: "Um galho seco estalando sob peso", isCorrect: true },
          { id: "d1", label: "Correntes arrastando", isCorrect: false },
        ],
        wrongAttempts: 0,
      },
    };

    rerender(
      <CampaignCampScene
        mode="solo"
        chapter={ch5}
        stage={stage}
        camp={watchCamp}
        party={party}
        exitLabel="Campanha"
        onExit={() => {}}
        onMoveHero={() => {}}
        onSetStance={onSetStance}
        onToggleLight={() => {}}
        onStartNightWatch={onStartNightWatch}
        onPerceive={onPerceive}
        onIgnoreCue={() => {}}
        onStartCombat={onStartCombat}
        onEvade={onEvade}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Percebi algo!" }));
    expect(screen.getByRole("dialog", { name: /Desafio de atenção/i })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Sem áudio\? Ir direto ao teste/i }));
    fireEvent.click(screen.getByRole("button", { name: /Rolar Ouvir/i }));
    expect(onPerceive).toHaveBeenCalledWith({
      heroId: party[0]!.id,
      skillId: "listen",
      accessibleBypass: true,
    });

    // Alerted phase -> both Fight and Evade (no XP) available
    const alertedCamp = {
      ...watchCamp,
      phase: "alerted" as const,
      partyAlerted: true,
      activeCue: null,
      outcomeNotice: "Grupo alertado!",
    };
    rerender(
      <CampaignCampScene
        mode="solo"
        chapter={ch5}
        stage={stage}
        camp={alertedCamp}
        party={party}
        exitLabel="Campanha"
        onExit={() => {}}
        onMoveHero={() => {}}
        onSetStance={onSetStance}
        onToggleLight={() => {}}
        onStartNightWatch={onStartNightWatch}
        onPerceive={onPerceive}
        onIgnoreCue={() => {}}
        onStartCombat={onStartCombat}
        onEvade={onEvade}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Recuar até a ponte/i }));
    expect(onEvade).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: /Enfrentar batedores/i }));
    expect(onStartCombat).toHaveBeenCalledTimes(1);
  });
});
