/**
 * @vitest-environment jsdom
 */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_GM_CAMPAIGN_ABSENCE_POLICY,
  DEFAULT_GM_MEMBER_ABSENCE_PREFERENCE,
} from "@/lib/game/gm-campaign/pc-control";
import { PcTemporaryControlModal } from "./PcTemporaryControlModal";

afterEach(() => cleanup());

describe("PcTemporaryControlModal — Copiloto MCP (1 turno)", () => {
  it("habilita envio quando apenas Copiloto MCP está autorizado e seleciona cliente OAuth assíncrono", async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    const props = {
      heroId: "hero-summit",
      heroName: "Summit",
      ownerAlias: "Dono Summit",
      campaignPolicy: {
        ...DEFAULT_GM_CAMPAIGN_ABSENCE_POLICY,
        allowTemporaryControl: true,
        allowGmManual: false,
        allowLocalAi: false,
        allowExternalCopilot: true,
      },
      ownerPreference: {
        ...DEFAULT_GM_MEMBER_ABSENCE_PREFERENCE,
        allowGmManual: false,
        allowLocalAi: false,
        allowExternalCopilot: true,
      },
      absentPcCopilotEnabled: true,
      onConfirm,
      onClose: vi.fn(),
    };

    const { rerender } = render(
      <PcTemporaryControlModal {...props} authorizedAbsentPcClients={[]} />,
    );
    const submitBefore = screen.getByRole("button", {
      name: /Confirmar controle temporário/i,
    }) as HTMLButtonElement;
    expect(submitBefore.disabled).toBe(true);

    rerender(
      <PcTemporaryControlModal
        {...props}
        authorizedAbsentPcClients={[
          {
            clientId: "client-pc-1",
            clientName: "Copiloto PC QA",
            grantId: "grant-1",
            expiresAt: "2027-01-01T00:00:00.000Z",
          },
        ]}
      />,
    );

    const copilotBtn = screen.getByRole("button", { name: /Copiloto MCP \(1 turno\)/i });
    fireEvent.click(copilotBtn);
    const submitAfter = screen.getByRole("button", {
      name: /Confirmar controle temporário/i,
    }) as HTMLButtonElement;
    expect(submitAfter.disabled).toBe(false);

    fireEvent.click(submitAfter);
    await waitFor(() => expect(onConfirm).toHaveBeenCalledTimes(1));
    expect(onConfirm).toHaveBeenCalledWith(
      expect.objectContaining({
        combatantId: "hero-summit",
        controller: "copilot",
        authorizedClientId: "client-pc-1",
        scopeKind: "single_turn",
      }),
    );
  });
});
