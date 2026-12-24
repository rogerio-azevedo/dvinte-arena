/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CopilotConsentClient } from "./CopilotConsentClient";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () =>
    new URLSearchParams(
      "client_id=https%3A%2F%2Fchatgpt.com%2Foauth%2Fclient.json&sig=abc123&ba_param=client_id",
    ),
}));

vi.mock("@/lib/auth-client", () => ({
  authClient: {
    oauth2: {
      consent: vi.fn(),
    },
  },
}));

describe("CopilotConsentClient", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("carrega cliente verificado e exige seleção explícita de campanha (nenhuma marcada por padrão)", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          client: {
            clientId: "https://chatgpt.com/oauth/client.json",
            name: "ChatGPT Piloto",
            uri: "https://chatgpt.com",
          },
          resource: "https://www.dvinte.app.br/api/mcp",
          rawRequestedScopes: ["openid", "campaign:read", "campaign:draft"],
          requestedCopilotScopes: ["campaign:read", "campaign:draft"],
          availableScopes: [
            {
              scope: "campaign:read",
              label: "Ler campanha autorizada",
              description: "Apenas leitura.",
              readOnly: true,
            },
            {
              scope: "campaign:draft",
              label: "Criar e revisar rascunhos de mapa",
              description: "Apenas rascunhos privados.",
              readOnly: false,
            },
          ],
          gmCampaigns: [
            {
              id: "11111111-1111-4111-8111-111111111111",
              title: "Campanha Piloto MCP",
              status: "active",
              alreadyAuthorized: false,
              existingScopes: [],
              existingExpiresAt: null,
            },
            {
              id: "22222222-2222-4222-8222-222222222222",
              title: "As Cinzas do Primeiro Deus",
              status: "active",
              alreadyAuthorized: false,
              existingScopes: [],
              existingExpiresAt: null,
            },
          ],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );

    render(<CopilotConsentClient />);

    await waitFor(() => expect(screen.getByText("ChatGPT Piloto")).toBeTruthy());

    // Ambas campanhas presentes, mas NENHUMA marcada por padrão
    const pilotCheckbox = screen.getByLabelText(/Campanha Piloto MCP/i) as HTMLInputElement;
    const realCheckbox = screen.getByLabelText(/As Cinzas do Primeiro Deus/i) as HTMLInputElement;
    expect(pilotCheckbox.checked).toBe(false);
    expect(realCheckbox.checked).toBe(false);

    // Botão de autorizar permanece desabilitado enquanto 0 campanhas estiverem selecionadas
    const approveBtn = screen.getByRole("button", { name: /Autorizar \(0 campanhas\)/i }) as HTMLButtonElement;
    expect(approveBtn.disabled).toBe(true);

    // Ao selecionar apenas a campanha piloto, habilita exatamente para 1 campanha
    fireEvent.click(pilotCheckbox);
    expect(pilotCheckbox.checked).toBe(true);
    expect(realCheckbox.checked).toBe(false);
    const enabledBtn = screen.getByRole("button", { name: /Autorizar \(1 campanha\)/i }) as HTMLButtonElement;
    expect(enabledBtn.disabled).toBe(false);
  });
});
