/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GM_COPILOT_SCOPE_DESCRIPTORS } from "@/lib/game/gm-copilot/scopes";
import { CopilotConsentClient } from "./CopilotConsentClient";

const oauthConsentMock = vi.fn();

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
      consent: (...args: unknown[]) => oauthConsentMock(...args),
    },
  },
}));

describe("CopilotConsentClient", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    fetchMock.mockReset();
    oauthConsentMock.mockReset();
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

  it("exibe novos escopos do Atlas como opcionais DESMARCADOS quando cliente envia apenas os 6 legados, exigindo marcação explícita", async () => {
    const legacySix = [
      "campaign:read",
      "campaign:draft",
      "campaign:npc:read",
      "campaign:npc:draft",
      "campaign:roster:draft",
      "campaign:encounter:draft",
    ] as const;

    fetchMock
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            client: {
              clientId: "https://chatgpt.com/oauth/client.json",
              name: "ChatGPT",
              uri: "https://chatgpt.com",
            },
            resource: "https://www.dvinte.app.br/api/mcp",
            rawRequestedScopes: [
              "openid",
              "offline_access",
              ...legacySix,
              "campaign:world:read",
              "campaign:world:draft",
            ],
            requestedCopilotScopes: [...legacySix],
            previouslyConsentedScopes: [],
            optionalAdditionalScopes: ["campaign:world:read", "campaign:world:draft"],
            existingOAuthConsentScopes: [],
            hasExistingOAuthConsent: false,
            availableScopes: GM_COPILOT_SCOPE_DESCRIPTORS,
            gmCampaigns: [
              {
                id: "11111111-1111-4111-8111-111111111111",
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
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: true,
            acceptedScopeString:
              "openid offline_access campaign:read campaign:draft campaign:npc:read campaign:npc:draft campaign:roster:draft campaign:encounter:draft campaign:world:read campaign:world:draft",
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      );

    oauthConsentMock.mockResolvedValueOnce({ data: {}, error: null });

    render(<CopilotConsentClient />);

    await waitFor(() => expect(screen.getByText("ChatGPT")).toBeTruthy());

    // Os 2 escopos do Atlas aparecem como opcionais e nascem DESMARCADOS (zero concessão implícita!)
    const worldReadCb = screen.getByLabelText(/campaign:world:read/i) as HTMLInputElement;
    const worldDraftCb = screen.getByLabelText(/campaign:world:draft/i) as HTMLInputElement;
    const campaignReadCb = screen.getByLabelText(/campaign:read/i) as HTMLInputElement;
    expect(campaignReadCb.checked).toBe(true);
    expect(worldReadCb.checked).toBe(false);
    expect(worldDraftCb.checked).toBe(false);

    // Mestre marca explicitamente ambos os escopos do Atlas + seleciona a campanha
    fireEvent.click(worldReadCb);
    fireEvent.click(worldDraftCb);
    fireEvent.click(screen.getByLabelText(/As Cinzas do Primeiro Deus/i));

    fireEvent.click(screen.getByRole("button", { name: /Autorizar \(1 campanha\)/i }));

    await waitFor(() => expect(oauthConsentMock).toHaveBeenCalledTimes(1));

    const consentCall = fetchMock.mock.calls[1]!;
    const consentBody = JSON.parse(String(consentCall[1]?.body)) as {
      campaignIds: string[];
      scopes: string[];
    };
    expect(consentBody.campaignIds).toEqual(["11111111-1111-4111-8111-111111111111"]);
    expect(consentBody.scopes).toEqual([
      ...legacySix,
      "campaign:world:read",
      "campaign:world:draft",
    ]);
    expect(oauthConsentMock).toHaveBeenCalledWith(
      expect.objectContaining({
        accept: true,
        scope: expect.stringContaining("campaign:world:read campaign:world:draft"),
      }),
    );
  });

  it("em reautorização incremental preserva escopos anteriores, mantém opcional desmarcado e permite recusar sem gravar grants", async () => {
    const legacySix = [
      "campaign:read",
      "campaign:draft",
      "campaign:npc:read",
      "campaign:npc:draft",
      "campaign:roster:draft",
      "campaign:encounter:draft",
    ] as const;

    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          client: {
            clientId: "https://chatgpt.com/oauth/client.json",
            name: "ChatGPT",
            uri: "https://chatgpt.com",
          },
          resource: "https://www.dvinte.app.br/api/mcp",
          rawRequestedScopes: [
            "openid",
            "offline_access",
            ...legacySix,
            "campaign:world:read",
            "campaign:world:draft",
          ],
          requestedCopilotScopes: ["campaign:world:read"],
          previouslyConsentedScopes: [...legacySix],
          optionalAdditionalScopes: ["campaign:world:draft"],
          existingOAuthConsentScopes: [...legacySix],
          hasExistingOAuthConsent: true,
          availableScopes: GM_COPILOT_SCOPE_DESCRIPTORS,
          gmCampaigns: [
            {
              id: "11111111-1111-4111-8111-111111111111",
              title: "As Cinzas do Primeiro Deus",
              status: "active",
              alreadyAuthorized: true,
              existingScopes: [...legacySix],
              existingExpiresAt: "2027-01-20T00:00:00.000Z",
            },
          ],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );
    oauthConsentMock.mockResolvedValueOnce({ data: {}, error: null });

    render(<CopilotConsentClient />);

    await waitFor(() =>
      expect(screen.getByText(/Reautorização incremental de conexão ativa/i)).toBeTruthy(),
    );

    // Escopo solicitado agora + 6 anteriores preservados estão marcados; opcional world:draft desmarcado
    expect((screen.getByLabelText(/Ler Atlas do Mundo da campanha/i) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByLabelText(/Ler campanha autorizada/i) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByLabelText(/Criar e revisar rascunhos privados no Atlas/i) as HTMLInputElement).checked).toBe(false);
    // Campanha existente exibe contagem atual mas continua desmarcada por padrão
    expect(screen.getByText(/Escopos atuais \(6\)/i)).toBeTruthy();
    expect((screen.getByLabelText(/As Cinzas do Primeiro Deus/i) as HTMLInputElement).checked).toBe(false);

    // Clicar em Recusar chama oauth2.consent({ accept: false }) sem chamar /api/mesa/conexoes-ia/consent
    fireEvent.click(screen.getByRole("button", { name: /^Recusar$/i }));
    await waitFor(() => expect(oauthConsentMock).toHaveBeenCalledTimes(1));
    expect(oauthConsentMock).toHaveBeenCalledWith(
      expect.objectContaining({ accept: false }),
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("permite conceder opt-in explícito de economia/inventário para personagem global e herói de campanha separados", async () => {
    fetchMock
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            client: {
              clientId: "https://chatgpt.com/oauth/client.json",
              name: "ChatGPT Economia",
              uri: "https://chatgpt.com",
            },
            resource: "https://www.dvinte.app.br/api/mcp",
            rawRequestedScopes: [
              "openid",
              "character:read",
              "character:shop:write",
              "campaign:shop:read",
            ],
            requestedCopilotScopes: [
              "character:read",
              "character:shop:write",
              "campaign:shop:read",
            ],
            previouslyConsentedScopes: [],
            optionalAdditionalScopes: ["campaign:shop:write"],
            existingOAuthConsentScopes: [],
            hasExistingOAuthConsent: false,
            availableScopes: GM_COPILOT_SCOPE_DESCRIPTORS,
            gmCampaigns: [],
            globalCharacters: [
              {
                id: "char-summit-global",
                name: "Summit Porter",
                level: 16,
                classSummary: "Druida 16",
                goldCp: 9_570_000,
                alreadyAuthorized: false,
                existingScopes: [],
                existingExpiresAt: null,
              },
            ],
            campaignHeroes: [
              {
                campaignId: "11111111-1111-4111-8111-111111111111",
                campaignTitle: "Campanha Piloto",
                campaignStatus: "active",
                heroId: "hero-summit-camp",
                heroName: "Summit Porter",
                level: 16,
                classSummary: "Druida 16",
                goldCp: 3_300_000,
                accessMode: "owner",
                canGrantWrite: true,
                maxCartGp: null,
                alreadyAuthorized: false,
                existingScopes: [],
                existingExpiresAt: null,
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: true,
            acceptedScopeString: "openid character:read character:shop:write campaign:shop:read",
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      );

    oauthConsentMock.mockResolvedValueOnce({ data: {}, error: null });

    render(<CopilotConsentClient />);

    await waitFor(() => expect(screen.getByText("ChatGPT Economia")).toBeTruthy());

    // Escopo opcional campaign:shop:write nasce desmarcado
    expect((screen.getByLabelText(/campaign:shop:write/i) as HTMLInputElement).checked).toBe(false);

    // Ambos os alvos "Summit Porter" nascem desmarcados e claramente separados por contexto
    const checkboxes = screen.getAllByLabelText(/Summit Porter/i) as HTMLInputElement[];
    expect(checkboxes).toHaveLength(2);
    expect(checkboxes[0]!.checked).toBe(false);
    expect(checkboxes[1]!.checked).toBe(false);

    // Seleção explícita separada dos dois contextos solicitados.
    fireEvent.click(checkboxes[0]!);
    fireEvent.click(checkboxes[1]!);
    fireEvent.click(screen.getByRole("button", { name: /Autorizar \(2 alvos\)/i }));

    await waitFor(() => expect(oauthConsentMock).toHaveBeenCalledTimes(1));
    const consentBody = JSON.parse(String(fetchMock.mock.calls[1]![1]?.body)) as {
      globalCharacterIds: string[];
      campaignHeroTargets: Array<{ campaignId: string; heroId: string }>;
      scopes: string[];
    };
    expect(consentBody.globalCharacterIds).toEqual(["char-summit-global"]);
    expect(consentBody.campaignHeroTargets).toEqual([{ campaignId: "11111111-1111-4111-8111-111111111111", heroId: "hero-summit-camp" }]);
    expect(consentBody.scopes).toEqual([
      "character:read",
      "character:shop:write",
      "campaign:shop:read",
    ]);
  });

  it("exibe escopos de grimório como opcionais DESMARCADOS em reautorização de economia e exige seleção explícita de alvos", async () => {
    fetchMock
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            client: {
              clientId: "https://chatgpt.com/oauth/client.json",
              name: "ChatGPT Grimório",
              uri: "https://chatgpt.com",
            },
            resource: "https://www.dvinte.app.br/api/mcp",
            rawRequestedScopes: [
              "openid",
              "character:read",
              "character:shop:write",
              "character:grimoire:read",
              "character:grimoire:write",
              "campaign:grimoire:read",
              "campaign:grimoire:write",
            ],
            requestedCopilotScopes: ["character:read", "character:shop:write"],
            previouslyConsentedScopes: ["character:read", "character:shop:write"],
            optionalAdditionalScopes: [
              "character:grimoire:read",
              "character:grimoire:write",
              "campaign:grimoire:read",
              "campaign:grimoire:write",
            ],
            existingOAuthConsentScopes: ["character:read", "character:shop:write"],
            hasExistingOAuthConsent: true,
            availableScopes: GM_COPILOT_SCOPE_DESCRIPTORS,
            gmCampaigns: [],
            globalCharacters: [
              {
                id: "char-alaric-global",
                name: "Alaric Solari",
                level: 17,
                classSummary: "Clérigo 17",
                goldCp: 10_000_000,
                alreadyAuthorized: true,
                existingScopes: ["character:read", "character:shop:write"],
                existingExpiresAt: "2027-01-20T00:00:00.000Z",
              },
            ],
            campaignHeroes: [
              {
                campaignId: "11111111-1111-4111-8111-111111111111",
                campaignTitle: "Crônicas da Alvorada",
                campaignStatus: "active",
                heroId: "hero-alaric-camp",
                heroName: "Alaric Solari",
                level: 17,
                classSummary: "Clérigo 17",
                goldCp: 10_000_000,
                accessMode: "owner",
                canGrantWrite: true,
                maxCartGp: null,
                alreadyAuthorized: false,
                existingScopes: [],
                existingExpiresAt: null,
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: true,
            acceptedScopeString:
              "openid character:read character:shop:write character:grimoire:read character:grimoire:write campaign:grimoire:read",
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      );

    oauthConsentMock.mockResolvedValueOnce({ data: {}, error: null });

    render(<CopilotConsentClient />);

    await waitFor(() => expect(screen.getByText("ChatGPT Grimório")).toBeTruthy());

    // Todos os 4 escopos de grimório nascem DESMARCADOS
    const charGrimRead = screen.getByLabelText(/character:grimoire:read/i) as HTMLInputElement;
    const charGrimWrite = screen.getByLabelText(/character:grimoire:write/i) as HTMLInputElement;
    const campGrimRead = screen.getByLabelText(/campaign:grimoire:read/i) as HTMLInputElement;
    const campGrimWrite = screen.getByLabelText(/campaign:grimoire:write/i) as HTMLInputElement;
    expect(charGrimRead.checked).toBe(false);
    expect(charGrimWrite.checked).toBe(false);
    expect(campGrimRead.checked).toBe(false);
    expect(campGrimWrite.checked).toBe(false);

    // Usuário opta por leitura/escrita global + apenas leitura de campanha
    fireEvent.click(charGrimRead);
    fireEvent.click(charGrimWrite);
    fireEvent.click(campGrimRead);

    // Seção de heróis de campanha aparece e ambos os alvos Alaric nascem desmarcados
    const alaricTargets = screen.getAllByLabelText(/Alaric Solari/i) as HTMLInputElement[];
    expect(alaricTargets).toHaveLength(2);
    expect(alaricTargets[0]!.checked).toBe(false);
    expect(alaricTargets[1]!.checked).toBe(false);

    fireEvent.click(alaricTargets[0]!);
    fireEvent.click(alaricTargets[1]!);

    fireEvent.click(screen.getByRole("button", { name: /Autorizar \(2 alvos\)/i }));

    await waitFor(() => expect(oauthConsentMock).toHaveBeenCalledTimes(1));
    const consentBody = JSON.parse(String(fetchMock.mock.calls[1]![1]?.body)) as {
      globalCharacterIds: string[];
      campaignHeroTargets: Array<{ campaignId: string; heroId: string }>;
      scopes: string[];
    };
    expect(consentBody.globalCharacterIds).toEqual(["char-alaric-global"]);
    expect(consentBody.campaignHeroTargets).toEqual([
      {
        campaignId: "11111111-1111-4111-8111-111111111111",
        heroId: "hero-alaric-camp",
      },
    ]);
    expect(consentBody.scopes).toEqual([
      "character:read",
      "character:shop:write",
      "character:grimoire:read",
      "character:grimoire:write",
      "campaign:grimoire:read",
    ]);
  });
  const noHeroScopes = ["campaign:shop:read", "campaign:shop:write", "campaign:grimoire:read", "campaign:grimoire:write"];
  const globalOnlyContext = {
    client: { clientId: "synthetic", name: "Cliente QA", uri: null },
    resource: "https://example.invalid/api/mcp",
    rawRequestedScopes: ["openid", "character:read", "character:shop:write", ...noHeroScopes, "campaign:read"],
    requestedCopilotScopes: ["character:read", "character:shop:write", ...noHeroScopes.slice(0, 3), "campaign:read"],
    optionalAdditionalScopes: [noHeroScopes[3]],
    previouslyConsentedScopes: [],
    existingOAuthConsentScopes: [],
    hasExistingOAuthConsent: false,
    availableScopes: GM_COPILOT_SCOPE_DESCRIPTORS,
    gmCampaigns: [],
    campaignHeroes: [],
    globalCharacters: [{
      id: "synthetic-global", name: "Personagem QA", level: 1, classSummary: "Clérigo 1",
      goldCp: 0, alreadyAuthorized: false, existingScopes: [], existingExpiresAt: null,
    }],
  };
  function respond(data: unknown, status = 200) {
    return new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
  }

  it("desabilita escopos NOVOS sem alvos elegíveis e autoriza somente a ficha global escolhida", async () => {
    fetchMock.mockResolvedValueOnce(respond(globalOnlyContext)).mockResolvedValueOnce(respond({
      ok: true, acceptedScopeString: "openid character:read character:shop:write",
    }));
    oauthConsentMock.mockResolvedValueOnce({ data: {}, error: null });
    render(<CopilotConsentClient />);
    await screen.findByText("Cliente QA");
    for (const scope of [...noHeroScopes, "campaign:read"]) {
      const checkbox = screen.getByLabelText(new RegExp(scope)) as HTMLInputElement;
      expect(checkbox.disabled).toBe(true);
      expect(checkbox.checked).toBe(false);
      fireEvent.click(checkbox);
      expect(checkbox.checked).toBe(false);
    }
    expect(screen.getAllByText(/Nenhum herói de campanha elegível/)).toHaveLength(4);
    fireEvent.click(screen.getByLabelText(/Personagem QA/));
    fireEvent.click(screen.getByRole("button", { name: /Autorizar \(1 alvo\)/i }));
    await waitFor(() => expect(oauthConsentMock).toHaveBeenCalledTimes(1));
    expect(JSON.parse(String(fetchMock.mock.calls[1]![1]?.body))).toMatchObject({
      campaignIds: [], campaignHeroTargets: [], globalCharacterIds: ["synthetic-global"],
      scopes: ["character:read", "character:shop:write"],
    });
    expect(oauthConsentMock).toHaveBeenCalledWith(expect.objectContaining({
      accept: true, scope: "openid character:read character:shop:write",
    }));
  });

  it("preserva escopo anterior sem elegibilidade atual e deixa servidor negar contexto obsoleto", async () => {
    fetchMock.mockResolvedValueOnce(respond({
      ...globalOnlyContext,
      existingOAuthConsentScopes: ["campaign:shop:read"],
      previouslyConsentedScopes: ["campaign:grimoire:write"],
      optionalAdditionalScopes: [],
      hasExistingOAuthConsent: true,
    })).mockResolvedValueOnce(respond({ error: "Alvo deixou de ser elegível. Reinicie a autorização." }, 400));
    render(<CopilotConsentClient />);
    await screen.findByText("Cliente QA");
    for (const scope of ["campaign:shop:read", "campaign:grimoire:write"]) {
      const checkbox = screen.getByLabelText(new RegExp(scope)) as HTMLInputElement;
      expect(checkbox.checked).toBe(true);
      expect(checkbox.disabled).toBe(false);
    }
    expect((screen.getByLabelText(/campaign:shop:write/) as HTMLInputElement).disabled).toBe(true);
    fireEvent.click(screen.getByLabelText(/Personagem QA/));
    fireEvent.click(screen.getByRole("button", { name: /Autorizar \(1 alvo\)/i }));
    await screen.findByText(/Alvo deixou de ser elegível/);
    expect(oauthConsentMock).not.toHaveBeenCalled();
    expect(JSON.parse(String(fetchMock.mock.calls[1]![1]?.body)).scopes).toEqual([
      "character:read", "character:shop:write", "campaign:shop:read", "campaign:grimoire:write",
    ]);
  });

});
