/**
 * @vitest-environment jsdom
 */
import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  commitCampaignSave,
  getClientCampaignSnapshot,
  resetCampaignStore,
  updateActiveCombat,
} from "@/lib/campaign/storage";
import { CAMPAIGN_STORAGE_KEY } from "@/lib/campaign/types";
import type { CombatState } from "@/lib/rules/types";

vi.mock("@/components/ArenaClient", () => ({
  ArenaClient: ({
    combat,
    shell,
    topBanner,
    renderEndOverlay,
  }: {
    combat: CombatState;
    shell?: { onExit?: () => void; exitLabel?: string; stageLabel?: string; badge?: string };
    topBanner?: ReactNode;
    renderEndOverlay?: (args: {
      combat: CombatState;
      presenting: boolean;
      currentDamage: Record<string, number>;
      accumulatedDamage: Record<string, number>;
    }) => ReactNode;
  }) => (
    <div data-testid="mock-campaign-arena">
      <p>{shell?.stageLabel}</p>
      <p>{shell?.badge}</p>
      {topBanner}
      <button type="button" onClick={shell?.onExit}>
        {shell?.exitLabel ?? "Sair"}
      </button>
      <button
        type="button"
        onClick={() => {
          const latest = getClientCampaignSnapshot().save;
          commitCampaignSave(
            updateActiveCombat(latest, {
              ...combat,
              status: "party_won",
              combatants: combat.combatants.map((c) =>
                c.team === "monsters" ? { ...c, hp: 0, conditions: ["dead"] } : c,
              ),
            }),
          );
        }}
      >
        Simular vitória
      </button>
      <button
        type="button"
        onClick={() => {
          const latest = getClientCampaignSnapshot().save;
          commitCampaignSave(
            updateActiveCombat(latest, {
              ...combat,
              status: "party_lost",
            }),
          );
        }}
      >
        Simular derrota
      </button>
      {renderEndOverlay?.({
        combat,
        presenting: false,
        currentDamage: {},
        accumulatedDamage: {},
      })}
    </div>
  ),
}));

import { CampaignClient } from "./CampaignClient";

describe("CampaignClient vertical slice flow", () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetCampaignStore();
  });

  afterEach(() => {
    cleanup();
    window.localStorage.clear();
    resetCampaignStore();
  });

  test("walks through hub, prologue skip, chapter 1 intro, reload recovery, victory, and locked chapter 2", () => {
    const view = render(<CampaignClient />);

    expect(screen.getByRole("heading", { name: "O Último Sino de Valdória" })).toBeTruthy();
    expect(screen.getByText(/Piloto Local · Hotseat/i)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Capítulo 2 bloqueado" }).hasAttribute("disabled")).toBe(
      true,
    );

    // Iniciar campanha -> Prólogo
    fireEvent.click(screen.getByRole("button", { name: /Iniciar Campanha/i }));
    expect(screen.getByRole("heading", { name: /Prólogo — O 13º Toque/i })).toBeTruthy();

    // Pular prólogo -> Introdução do Capítulo 1
    fireEvent.click(screen.getAllByRole("button", { name: "Pular prólogo" })[0]!);
    expect(screen.getByRole("heading", { name: /Capítulo 1 — A caravana perdida/i })).toBeTruthy();

    // Pular introdução -> Combate
    fireEvent.click(screen.getAllByRole("button", { name: "Pular introdução" })[0]!);
    expect(screen.getByTestId("mock-campaign-arena")).toBeTruthy();
    expect(window.localStorage.getItem(CAMPAIGN_STORAGE_KEY)).toBeTruthy();

    // Simular reload (desmontar e remontar) — deve retomar direto no combate salvo
    view.unmount();
    render(<CampaignClient />);
    expect(screen.getByTestId("mock-campaign-arena")).toBeTruthy();

    // Vitória no combate -> overlay de resgate do sobrevivente -> concluir capítulo
    fireEvent.click(screen.getByRole("button", { name: "Simular vitória" }));
    expect(screen.getByText(/Sobrevivente resgatado na Estrada da Clareira/i)).toBeTruthy();
    expect(screen.getAllByText(/moinho abandonado/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/Marco registrado/i)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Concluir Capítulo 1" }));
    expect(screen.getByText(/Capítulo 1 concluído/i)).toBeTruthy();
    expect(screen.getByRole("heading", { name: /Capítulo 2: Moinho abandonado/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Capítulo 2 bloqueado" }).hasAttribute("disabled")).toBe(
      true,
    );

    // Repetição após vitória não gera recompensas duplicadas
    fireEvent.click(
      screen.getByRole("button", { name: /Rejogar Capítulo 1 \(sem recompensas duplicadas\)/i }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Simular vitória" }));
    expect(screen.getByText(/Repetição · sem recompensas duplicadas/i)).toBeTruthy();
  });

  test("defeat offers restarting from checkpoint without granting rewards", () => {
    render(<CampaignClient />);

    fireEvent.click(screen.getByRole("button", { name: /Iniciar Campanha/i }));
    fireEvent.click(screen.getAllByRole("button", { name: "Pular prólogo" })[0]!);
    fireEvent.click(screen.getAllByRole("button", { name: "Pular introdução" })[0]!);

    fireEvent.click(screen.getByRole("button", { name: "Simular derrota" }));
    expect(screen.getByText(/A matilha tomou a Estrada da Clareira/i)).toBeTruthy();
    expect(screen.getByText(/nenhum benefício ou recompensa foi concedido/i)).toBeTruthy();

    const beforeRestart = getClientCampaignSnapshot().save;
    expect(beforeRestart.claimedRewards).toEqual({});
    expect(beforeRestart.completedChapterIds).toEqual([]);

    fireEvent.click(screen.getByRole("button", { name: "Recomeçar do checkpoint" }));
    const afterRestart = getClientCampaignSnapshot().save;
    expect(afterRestart.phase).toBe("combat");
    expect(afterRestart.activeCombat?.status).toBe("active");
    expect(afterRestart.chapterAttempts["ch01-caravana-perdida"]).toBe(2);
    expect(afterRestart.claimedRewards).toEqual({});
  });
});
