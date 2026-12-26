/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { InteractiveRollPrompt } from "./InteractiveRollPrompt";
import {
  INTERACTIVE_ROLL_SCHEMA_VERSION,
  type InteractiveRollsState,
  type PendingRollRequest,
} from "@/lib/rules/interactive-rolls";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function makePending(overrides: Partial<PendingRollRequest> = {}): PendingRollRequest {
  const now = 1_700_000_000_000;
  return {
    id: overrides.id ?? "roll:initiative:hero-1:1",
    version: 1,
    schemaVersion: INTERACTIVE_ROLL_SCHEMA_VERSION,
    kind: overrides.kind ?? "initiative",
    actorId: overrides.actorId ?? "hero-1",
    actorName: overrides.actorName ?? "Beren",
    isCompanion: overrides.isCompanion,
    authorizedOwnerUserId: overrides.authorizedOwnerUserId ?? "u-1",
    authorizedController: overrides.authorizedController ?? "player",
    dieSides: overrides.dieSides ?? 20,
    dieCount: 1,
    bonus: overrides.bonus ?? 3,
    modifiers: overrides.modifiers ?? [{ label: "Des", value: 3 }],
    dc: overrides.dc,
    dcVisibility: overrides.dcVisibility ?? "public",
    chancePercent: overrides.chancePercent,
    sourceHiddenFromPlayers: overrides.sourceHiddenFromPlayers,
    title: overrides.title ?? "Iniciativa — Beren",
    narrative: overrides.narrative ?? "Role sua iniciativa para iniciar o combate.",
    createdAtMs: now,
    availableAtMs: now,
    deadlineAtMs: overrides.deadlineAtMs !== undefined ? overrides.deadlineAtMs : now + 10_000,
    timeoutMs: 10_000,
    visibility: "public",
    blocksTurnProgression: true,
    status: overrides.status ?? "pending",
    resolutionSource: overrides.resolutionSource,
    resolvedAtMs: overrides.resolvedAtMs,
    result: overrides.result,
    continuation: {
      kind: "initiative-entry",
      combatantId: overrides.actorId ?? "hero-1",
      initiativeBonus: overrides.bonus ?? 3,
      dexScore: 16,
    },
  };
}

describe("InteractiveRollPrompt", () => {
  it("renderiza fase de iniciativa com herói + companheiro (Dino), botão em lote, nat 20/1 e badge de fallback 10s", async () => {
    const heroReq = makePending({
      id: "roll:init:hero-1:1",
      actorId: "hero-1",
      actorName: "Lyra",
      bonus: 4,
    });
    const dinoReq = makePending({
      id: "roll:init:dino-1:2",
      actorId: "dino-1",
      actorName: "Dino",
      isCompanion: true,
      bonus: 2,
    });

    const ir: InteractiveRollsState = {
      schemaVersion: INTERACTIVE_ROLL_SCHEMA_VERSION,
      enabled: true,
      phase: "initiative",
      timerMode: "timed-10s",
      timerPaused: false,
      defaultTimeoutMs: 10_000,
      nextSeq: 3,
      revision: 2,
      pending: [heroReq, dinoReq],
      recentResolved: [],
      initiativeRolls: {
        "hero-1": {
          combatantId: "hero-1",
          name: "Lyra",
          team: "party",
          ownerId: "u-1",
          bonus: 4,
          dexScore: 18,
          status: "pending",
          rollRequestId: heroReq.id,
        },
        "dino-1": {
          combatantId: "dino-1",
          name: "Dino",
          team: "party",
          ownerId: "u-1",
          isCompanion: true,
          bonus: 2,
          dexScore: 14,
          status: "pending",
          rollRequestId: dinoReq.id,
        },
        "goblin-1": {
          combatantId: "goblin-1",
          name: "Goblin Batedor",
          team: "monsters",
          bonus: 1,
          dexScore: 12,
          status: "rolled",
          natural: 20,
          total: 21,
          resolutionSource: "auto-ai",
        },
        "orc-1": {
          combatantId: "orc-1",
          name: "Orc Lento",
          team: "monsters",
          bonus: 0,
          dexScore: 10,
          status: "rolled",
          natural: 1,
          total: 1,
          resolutionSource: "timeout",
        },
      },
    };

    const onResolveRoll = vi.fn();
    const onResolveBatch = vi.fn();

    render(
      <InteractiveRollPrompt
        interactiveRolls={ir}
        serverNowMs={1_700_000_002_000}
        canResolveRequest={() => true}
        onResolveRoll={onResolveRoll}
        onResolveBatch={onResolveBatch}
      />,
    );

    expect(screen.getByTestId("interactive-initiative-prompt")).toBeTruthy();
    expect(screen.getByText("Role sua iniciativa!")).toBeTruthy();
    expect(screen.getByTestId("roll-all-mine-btn").textContent).toContain("Rolar todos os meus (2)");
    expect(screen.getByTestId("nat20-badge").textContent).toContain("20 natural!");
    expect(screen.getByTestId("nat1-badge").textContent).toContain("1 natural!");
    expect(screen.getByTestId("timeout-fallback-badge").textContent).toContain(
      "Rolado automaticamente após 10s",
    );

    // Clique individual no Dino
    await act(async () => {
      fireEvent.click(screen.getByTestId(`roll-btn-${dinoReq.id}`));
    });
    expect(onResolveRoll).toHaveBeenCalledWith(dinoReq);

    // Clique em lote ("Rolar todos os meus")
    await act(async () => {
      fireEvent.click(screen.getByTestId("roll-all-mine-btn"));
    });
    expect(onResolveBatch).toHaveBeenCalledWith([heroReq, dinoReq]);
  });

  it("renderiza estabilização de moribundo D&D 3.5 real em d% (10%, 01-10) sem menção a 5e", () => {
    const dyingReq = makePending({
      id: "roll:dying:hero-1:5",
      kind: "dying-stabilize",
      dieSides: 100,
      bonus: 0,
      modifiers: [],
      chancePercent: 10,
      title: "Estabilização — Você está morrendo!",
      narrative: "Beren está em −3 PV. Role d% para tentar estabilizar.",
    });

    const ir: InteractiveRollsState = {
      schemaVersion: INTERACTIVE_ROLL_SCHEMA_VERSION,
      enabled: true,
      phase: "combat",
      timerMode: "timed-10s",
      timerPaused: false,
      defaultTimeoutMs: 10_000,
      nextSeq: 6,
      revision: 5,
      pending: [dyingReq],
      recentResolved: [],
    };

    const onResolveRoll = vi.fn();
    render(
      <InteractiveRollPrompt
        interactiveRolls={ir}
        serverNowMs={1_700_000_001_000}
        canResolveRequest={() => true}
        onResolveRoll={onResolveRoll}
        phone
      />,
    );

    const dialog = screen.getByTestId("interactive-roll-prompt");
    expect(dialog.getAttribute("data-roll-kind")).toBe("dying-stabilize");
    expect(dialog.textContent).toContain("Estabilização · D&D 3.5 (d%)");
    expect(dialog.textContent).toContain("01–10 estabiliza");
    expect(dialog.textContent).not.toMatch(/death save|3 sucessos|3 falhas/i);

    const btn = screen.getByTestId(`roll-btn-${dyingReq.id}`);
    expect(btn.textContent).toContain("Rolar d%");
    fireEvent.click(btn);
    expect(onResolveRoll).toHaveBeenCalledTimes(1);
  });

  it("respeita CD secreta, origem oculta, atalho de teclado R, controles do Mestre e fallback de 10s", () => {
    vi.useFakeTimers();
    const baseNow = 1_700_000_000_000;
    vi.setSystemTime(baseNow);

    const saveReq = makePending({
      id: "roll:save:hero-1:7",
      kind: "save",
      title: "Vontade — Resistir a efeito arcano",
      narrative: "Algo oculto tenta dominar sua mente.",
      dc: undefined,
      dcVisibility: "gm-only",
      sourceHiddenFromPlayers: true,
      deadlineAtMs: baseNow + 10_000,
    });

    const ir: InteractiveRollsState = {
      schemaVersion: INTERACTIVE_ROLL_SCHEMA_VERSION,
      enabled: true,
      phase: "combat",
      timerMode: "timed-10s",
      timerPaused: false,
      defaultTimeoutMs: 10_000,
      nextSeq: 8,
      revision: 7,
      pending: [saveReq],
      recentResolved: [],
    };

    const onResolveRoll = vi.fn();
    const onTimeoutCheck = vi.fn();
    const onGmRollControl = vi.fn();

    render(
      <div>
        <input aria-label="Chat" />
        <InteractiveRollPrompt
          interactiveRolls={ir}
          serverNowMs={baseNow}
          canResolveRequest={() => true}
          onResolveRoll={onResolveRoll}
          onTimeoutCheck={onTimeoutCheck}
          isGm
          onGmRollControl={onGmRollControl}
        />
      </div>,
    );

    const prompt = screen.getByTestId("interactive-roll-prompt");
    expect(prompt.textContent).toContain("CD secreta (Mestre)");
    expect(prompt.textContent).toContain("Origem oculta");

    // Tecla R em input não dispara rolagem
    const input = screen.getByLabelText("Chat");
    fireEvent.keyDown(input, { key: "r" });
    expect(onResolveRoll).not.toHaveBeenCalled();

    // Controles do Mestre
    fireEvent.click(screen.getByTestId("gm-roll-pause-toggle"));
    expect(onGmRollControl).toHaveBeenCalledWith({ action: "pause" });
    fireEvent.click(screen.getByTestId("gm-roll-extend-10s"));
    expect(onGmRollControl).toHaveBeenCalledWith({ action: "extend", extraMs: 10_000 });
    fireEvent.click(screen.getByTestId("gm-roll-mode-toggle"));
    expect(onGmRollControl).toHaveBeenCalledWith({
      action: "set-mode",
      mode: "narrative-no-deadline",
    });

    // Avança 10s -> aciona onTimeoutCheck
    act(() => {
      vi.advanceTimersByTime(10_200);
    });
    expect(onTimeoutCheck).toHaveBeenCalledTimes(1);

    // Tecla R fora de input dispara rolagem
    fireEvent.keyDown(window, { key: "r" });
    expect(onResolveRoll).toHaveBeenCalledTimes(1);
  });

  it("exibe toast não-bloqueante de fallback explícito após resolução por timeout", () => {
    const timedOut = makePending({
      id: "roll:save:hero-1:9",
      kind: "save",
      status: "expired",
      resolutionSource: "timeout",
      resolvedAtMs: Date.now(),
      result: {
        naturalRolls: [12],
        natural: 12,
        bonus: 4,
        total: 16,
        dc: 15,
        passed: true,
        summaryPt: "Beren resistiu à armadilha (16 vs CD 15).",
        fallbackLabelPt: "Rolado automaticamente após 10s",
      },
    });

    render(
      <InteractiveRollPrompt
        standalonePending={[]}
        standaloneRecentResolved={[timedOut]}
        canResolveRequest={() => true}
        onResolveRoll={vi.fn()}
      />,
    );

    const toast = screen.getByTestId("interactive-roll-fallback-toast");
    expect(toast.textContent).toContain("Rolado automaticamente após 10s");
    expect(toast.textContent).toContain("Beren resistiu à armadilha");
  });
});
