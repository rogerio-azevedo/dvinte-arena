/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  GmHeroBindingStatePayload,
  HeroBindingPreviewResult,
  TargetedBindingInvitePreviewResponse,
} from "@/lib/game/gm-campaign/hero-binding";
import type { GmCampaignOverview, GmRosterHero } from "@/lib/game/gm-campaign/organizer";
import { CampaignOverviewPanel } from "./CampaignOverviewPanel";
import { HeroBindingInviteAcceptClient } from "./HeroBindingInviteAcceptClient";
import type { CampaignJoinedMember } from "./RosterHeroDetailDrawer";

const pushMock = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock }),
}));

const CAMPAIGN_ID = "11111111-1111-4111-8111-111111111111";
const ROSTER_ID = "22222222-2222-4222-8222-222222222222";
const HERO_ID = "33333333-3333-4333-8333-333333333333";
const NOW = "2026-12-24T22:00:00.000Z";

const ROSTER_TARGET: GmRosterHero = {
  id: ROSTER_ID,
  campaignId: CAMPAIGN_ID,
  name: "Baltazar Fixture",
  playerLabel: "MacCrux",
  raceId: "human",
  classId: "wizard",
  level: 7,
  build: {
    id: ROSTER_ID,
    name: "Baltazar Fixture",
    raceId: "human",
    classId: "wizard",
    level: 7,
    alignment: "NB",
    baseScores: { str: 8, dex: 14, con: 14, int: 16, wis: 12, cha: 10 },
    skillRanks: { concentration: 10 },
    feats: ["toughness"],
    weaponId: "quarterstaff",
    armorId: "none",
    shieldId: null,
    bag: [],
    spells: [],
    xp: 21000,
    goldCp: 50000,
  },
  vitals: { currentHp: 42, maxHpSnapshot: 42, conditions: [], updatedAt: NOW },
  publicSummary: "Ficha pré-cadastrada completa.",
  claimedByUserId: null,
  linkedHeroId: null,
  revision: 2,
  archivedAt: null,
  createdAt: NOW,
  updatedAt: NOW,
};

function makeOverview(roster: GmRosterHero[]): GmCampaignOverview {
  return {
    profile: {
      campaignId: CAMPAIGN_ID,
      mode: "resumed",
      worldName: "Valdoria",
      rulesVariant: "D&D 3.5 SRD",
      progressionMethod: "milestone",
      startingLevel: 7,
      currentChapterId: null,
      currentWhereWeAre: "Acampamento.",
      nextSessionNote: "",
      narrativePending: [],
      revision: 1,
      updatedAt: NOW,
    },
    progress: { totalChapters: 0, notStarted: 0, inProgress: 0, completed: 0 },
    currentChapter: null,
    counts: {
      chapters: 0,
      locations: 0,
      npcs: 0,
      entries: 0,
      rosterHeroes: roster.length,
      joinedHeroes: 1,
      creatures: 0,
      encounters: 0,
      sessions: 0,
    },
    roster,
  };
}

describe("UI de vínculo de herói, desvínculo do elenco e convite direcionado", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    fetchMock.mockReset();
    pushMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("exibe membro sem ficha como estado transitório válido, permite gerar convite de vinculação e desvincular com confirmação explícita", async () => {
    const onRefresh = vi.fn(async () => undefined);
    const bindingState: GmHeroBindingStatePayload = {
      enabled: true,
      invites: [
        {
          id: "44444444-4444-4444-8444-444444444444",
          campaignId: CAMPAIGN_ID,
          intendedUserId: "user-maccrux",
          intendedAlias: "MacCrux",
          rosterId: ROSTER_ID,
          rosterName: "Baltazar Fixture",
          expectedRosterRevision: 2,
          expectedActiveHeroId: HERO_ID,
          expectedActiveHeroName: "Elly",
          preservePreviousHeroAsRoster: true,
          previousHeroArtifactsPolicy: "block",
          status: "pending",
          effectiveStatus: "pending",
          expiresAt: "2026-12-27T22:00:00.000Z",
          revokedAt: null,
          acceptedAt: null,
          resultingHeroId: null,
          createdAt: NOW,
        },
      ],
      recentAudit: [],
      archivedHeroes: [],
      archivedRoster: [],
    };

    const previewPayload: HeroBindingPreviewResult = {
      canProceed: true,
      requiresArtifactDecision: false,
      blockers: [],
      member: {
        userId: "user-maccrux",
        alias: "MacCrux",
        role: "player",
        joinedAt: NOW,
      },
      currentHero: {
        id: HERO_ID,
        name: "Elly",
        raceId: "human",
        classId: "cleric",
        classSummary: "Clérigo 4",
        level: 4,
        currentHp: 30,
        maxHp: 30,
        xp: 6000,
        goldCp: 10000,
        revision: 1,
        sourceCharacterId: "global-elly",
        sourceRosterId: null,
        heldArtifacts: [],
      },
      targetRoster: {
        id: ROSTER_ID,
        name: "Baltazar Fixture",
        playerLabel: "MacCrux",
        raceId: "human",
        classId: "wizard",
        classSummary: "Mago 7",
        level: 7,
        currentHp: 42,
        maxHp: 42,
        xp: 21000,
        goldCp: 50000,
        revision: 2,
        originLabel: "Pré-cadastro da campanha (SRD 3.5)",
        publicSummary: "Ficha pré-cadastrada completa.",
        legacyIncomplete: false,
        validationErrors: [],
        rosterArtifacts: [],
      },
      guarantees: [
        "A ficha global da conta e demais campanhas deste jogador permanecem 100% intactas.",
      ],
    };

    let unlinkSubmitted: Record<string, unknown> | null = null;
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      if (url === `/api/mesa/${CAMPAIGN_ID}/hero-binding` && (!init?.method || init.method === "GET")) {
        return new Response(JSON.stringify(bindingState), { status: 200 });
      }
      if (url === `/api/mesa/${CAMPAIGN_ID}/hero-binding` && init?.method === "POST") {
        const body = JSON.parse(String(init.body)) as Record<string, unknown>;
        if (body.action === "preview") {
          return new Response(JSON.stringify(previewPayload), { status: 200 });
        }
        if (body.action === "unlink") {
          unlinkSubmitted = body;
          return new Response(
            JSON.stringify({
              ok: true,
              idempotentReplay: false,
              auditId: "audit-1",
              campaignId: CAMPAIGN_ID,
              targetUserId: "user-maccrux",
              unlinkedHeroId: HERO_ID,
              unlinkedHeroName: "Elly",
              preservedRosterId: "preserved-1",
              returnedArtifactInstanceIds: [],
              previousHeroArtifactsPolicy: "block",
            }),
            { status: 200 },
          );
        }
      }
      return new Response(JSON.stringify({}), { status: 200 });
    });

    const joinedMembers: CampaignJoinedMember[] = [
      {
        userId: "user-maccrux",
        role: "player",
        alias: "MacCrux",
        hero: {
          id: HERO_ID,
          name: "Elly",
          classId: "cleric",
          level: 4,
          revision: 1,
          vitals: { currentHp: 30, maxHpSnapshot: 30, conditions: [] },
        },
      },
      {
        userId: "user-sem-ficha",
        role: "player",
        alias: "Jogador Sem Ficha",
        hero: null,
      },
    ];

    render(
      <CampaignOverviewPanel
        campaignId={CAMPAIGN_ID}
        isGm={true}
        heroBindingEnabled={true}
        overview={makeOverview([ROSTER_TARGET])}
        joinedMembers={joinedMembers}
        onRefresh={onRefresh}
        onNavigate={vi.fn()}
      />,
    );

    // Mostra membro ativo sem ficha vinculada como estado transitório válido
    expect(screen.getByText(/Jogadores ativos sem ficha vinculada \(1\)/)).toBeTruthy();
    expect(screen.getByText("Jogador Sem Ficha")).toBeTruthy();
    expect(screen.getByText("Sem ficha vinculada")).toBeTruthy();

    // Carrega seção de convites pendentes
    await waitFor(() => expect(screen.getByText(/Convites de vinculação \(1\)/)).toBeTruthy());

    // Abre menu de Elly e clica em "Desvincular do elenco"
    fireEvent.click(screen.getByRole("button", { name: "Mais ações para Elly" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Desvincular do elenco" }));

    const dialog = screen.getByRole("dialog", { name: "Desvincular ficha do elenco ativo" });
    expect(within(dialog).getByText(/Ficha global do personagem e todas as outras campanhas/i)).toBeTruthy();

    const confirmBtn = within(dialog).getByRole("button", { name: "Confirmar desvinculação" }) as HTMLButtonElement;
    expect(confirmBtn.disabled).toBe(true);

    const checkboxes = within(dialog).getAllByRole("checkbox");
    fireEvent.click(checkboxes[checkboxes.length - 1]!);
    expect(confirmBtn.disabled).toBe(false);
    fireEvent.click(confirmBtn);

    await waitFor(() => expect(unlinkSubmitted).not.toBeNull());
    expect(unlinkSubmitted).toMatchObject({
      action: "unlink",
      targetUserId: "user-maccrux",
      expectedActiveHeroId: HERO_ID,
      expectedActiveHeroRevision: 1,
      preserveAsRoster: true,
      confirmUnlink: true,
    });
  });

  it("página /mesa/vincular/[token] exige confirmação explícita e executa aceite autenticado", async () => {
    const preview: TargetedBindingInvitePreviewResponse = {
      valid: true,
      alreadyAccepted: false,
      inviteId: "55555555-5555-4555-8555-555555555555",
      campaignId: CAMPAIGN_ID,
      campaignTitle: "As Cinzas QA",
      memberAlias: "MacCrux",
      expiresAt: "2026-12-27T22:00:00.000Z",
      preservePreviousHeroAsRoster: true,
      previousHeroArtifactsPolicy: "block",
      expectedRosterRevision: 2,
      expectedActiveHeroId: HERO_ID,
      canAccept: true,
      blockers: [],
      targetRoster: {
        id: ROSTER_ID,
        name: "Baltazar Fixture",
        raceId: "human",
        classId: "wizard",
        classSummary: "Mago 7",
        level: 7,
        currentHp: 42,
        maxHp: 42,
        xp: 21000,
        goldCp: 50000,
        publicSummary: "Pronto para a aventura.",
        originLabel: "Pré-cadastro da campanha (SRD 3.5)",
        artifacts: [],
      },
      currentHero: {
        id: HERO_ID,
        name: "Elly",
        classSummary: "Clérigo 4",
        level: 4,
        currentHp: 30,
        maxHp: 30,
        xp: 6000,
        goldCp: 10000,
        heldArtifactsCount: 0,
      },
      guarantees: [
        "A ficha global da conta e demais campanhas deste jogador permanecem 100% intactas.",
      ],
    };

    let acceptPayload: Record<string, unknown> | null = null;
    fetchMock.mockImplementation(async (input, init) => {
      if (String(input) === "/api/mesa/vincular/opaque-token-123" && !init?.method) {
        return new Response(JSON.stringify(preview), { status: 200 });
      }
      if (String(input) === "/api/mesa/vincular/opaque-token-123" && init?.method === "POST") {
        acceptPayload = JSON.parse(String(init.body)) as Record<string, unknown>;
        return new Response(
          JSON.stringify({
            ok: true,
            idempotentReplay: false,
            auditId: "audit-acc",
            campaignId: CAMPAIGN_ID,
            targetUserId: "user-maccrux",
            newHeroId: "new-hero-id",
            newHeroName: "Baltazar Fixture",
            sourceRosterId: ROSTER_ID,
            previousHeroId: HERO_ID,
            previousHeroName: "Elly",
            preservedRosterId: "pres-1",
            migratedArtifactInstanceIds: [],
            returnedArtifactInstanceIds: [],
            previousHeroArtifactsPolicy: "block",
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({}), { status: 404 });
    });

    render(<HeroBindingInviteAcceptClient token="opaque-token-123" />);

    await waitFor(() =>
      expect(screen.getByRole("heading", { name: "As Cinzas QA" })).toBeTruthy(),
    );
    expect(screen.getByRole("heading", { name: "Baltazar Fixture" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Elly" })).toBeTruthy();

    const submitBtn = screen.getByRole("button", {
      name: "Confirmar vinculação da ficha",
    }) as HTMLButtonElement;
    expect(submitBtn.disabled).toBe(true);

    fireEvent.click(screen.getByRole("checkbox"));
    expect(submitBtn.disabled).toBe(false);
    fireEvent.click(submitBtn);

    await waitFor(() => expect(acceptPayload).not.toBeNull());
    expect(acceptPayload).toMatchObject({
      expectedRosterRevision: 2,
      expectedActiveHeroId: HERO_ID,
      confirmAccept: true,
    });
    expect(pushMock).toHaveBeenCalledWith(`/mesa/${CAMPAIGN_ID}`);
  });

  it("página /mesa/vincular/[token] falha fechado para outra conta / token inválido sem vazar dados privados", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          valid: false,
          reason: "unavailable",
          message:
            "Este link de vinculação é inválido, não pertence à sua conta autenticada ou não está mais disponível.",
        }),
        { status: 200 },
      ),
    );

    render(<HeroBindingInviteAcceptClient token="wrong-user-token" />);

    await waitFor(() =>
      expect(screen.getByText("Convite de vinculação indisponível")).toBeTruthy(),
    );
    expect(screen.queryByText(/Baltazar/i)).toBeNull();
    expect(screen.queryByText(/As Cinzas/i)).toBeNull();
  });

  it("página /mesa/vincular/[token] exibe botão de login preservando next quando API retorna 401", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: "Entre novamente na sua conta." }), { status: 401 }),
    );

    render(<HeroBindingInviteAcceptClient token="auth-required-token" />);

    await waitFor(() =>
      expect(screen.getByText("Entre na sua conta para continuar")).toBeTruthy(),
    );
    const link = screen.getByRole("link", { name: "Entrar na conta" }) as HTMLAnchorElement;
    expect(link.getAttribute("href")).toContain("/entrar?next=");
    expect(link.getAttribute("href")).toContain("auth-required-token");
  });

  it("permite ao Mestre conceder exceção individual de tendência na tela de vínculo com motivo obrigatório e mantém demais erros bloqueados", async () => {
    const onRefresh = vi.fn(async () => undefined);
    const bindingState: GmHeroBindingStatePayload = {
      enabled: true,
      invites: [],
      recentAudit: [],
      archivedHeroes: [],
      archivedRoster: [],
      alignmentExceptions: [
        {
          id: "77777777-7777-4777-8777-777777777777",
          campaignId: CAMPAIGN_ID,
          targetUserId: "user-maccrux",
          rosterId: ROSTER_ID,
          heroId: HERO_ID,
          prestigeClassId: "church-inquisitor",
          prestigeClassName: "Inquisidor da Igreja",
          allowedAlignment: "NB",
          rosterRevision: 2,
          heroRevision: 1,
          sheetHash: "a".repeat(64),
          fullSheetHash: "b".repeat(64),
          reason: "Exceção ativa para inspeção na tabela",
          grantedByUserId: "gm-1",
          grantedAt: NOW,
          status: "active",
          revokedAt: null,
          revokedByUserId: null,
          revokeReason: null,
          boundAt: NOW,
          stale: false,
        },
      ],
    };

    let exceptionGranted = false;
    let grantedPayload: Record<string, unknown> | null = null;
    let bindSubmitted = false;

    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      if (url === `/api/mesa/${CAMPAIGN_ID}/hero-binding` && (!init?.method || init.method === "GET")) {
        return new Response(JSON.stringify(bindingState), { status: 200 });
      }
      if (url === `/api/mesa/${CAMPAIGN_ID}/hero-binding` && init?.method === "POST") {
        const body = JSON.parse(String(init.body)) as Record<string, unknown>;
        if (body.action === "grant_alignment_exception") {
          grantedPayload = body;
          exceptionGranted = true;
          return new Response(
            JSON.stringify({
              ok: true,
              idempotentReplay: false,
              exception: {
                id: "88888888-8888-4888-8888-888888888888",
                campaignId: CAMPAIGN_ID,
                targetUserId: "user-maccrux",
                rosterId: ROSTER_ID,
                heroId: null,
                prestigeClassId: "church-inquisitor",
                prestigeClassName: "Inquisidor da Igreja",
                allowedAlignment: "NB",
                rosterRevision: 2,
                heroRevision: null,
                sheetHash: "c".repeat(64),
                fullSheetHash: "d".repeat(64),
                reason: String(body.reason),
                grantedByUserId: "gm-1",
                grantedAt: NOW,
                status: "active",
                revokedAt: null,
                revokedByUserId: null,
                revokeReason: null,
                boundAt: null,
              },
            }),
            { status: 200 },
          );
        }
        if (body.action === "preview") {
          const preview: HeroBindingPreviewResult = {
            canProceed: exceptionGranted,
            requiresArtifactDecision: false,
            blockers: exceptionGranted
              ? []
              : [
                  {
                    code: "PRESTIGE_ALIGNMENT_CONFLICT:church-inquisitor",
                    message: "Inquisidor da Igreja exige tendência Leal e Bom ou Leal e Neutro.",
                  },
                ],
            member: {
              userId: "user-maccrux",
              alias: "Diego",
              role: "player",
              joinedAt: NOW,
            },
            currentHero: null,
            targetRoster: {
              id: ROSTER_ID,
              name: "Ramza QA",
              playerLabel: "Diego",
              raceId: "human",
              classId: "cleric",
              classSummary:
                "Clérigo 3 / Inquisidor da Igreja 3 / Servo Radiante de Pelor 6 / Contemplativo 1",
              level: 13,
              currentHp: 85,
              maxHp: 85,
              xp: 78000,
              goldCp: 10000,
              revision: 2,
              originLabel: "Pré-cadastro da campanha (SRD 3.5)",
              publicSummary: "Ficha QA",
              legacyIncomplete: false,
              validationErrors: exceptionGranted
                ? []
                : ["Inquisidor da Igreja exige tendência Leal e Bom ou Leal e Neutro."],
              sheetHash: "d".repeat(64),
              prestigeAlignmentConflicts: exceptionGranted
                ? []
                : [
                    {
                      prestigeClassId: "church-inquisitor",
                      prestigeClassName: "Inquisidor da Igreja",
                      requiredAlignment: "lawful-good-or-neutral",
                      actualAlignment: "NB",
                      message: "Inquisidor da Igreja exige tendência Leal e Bom ou Leal e Neutro.",
                    },
                  ],
              nonAlignmentErrors: [],
              appliedAlignmentExceptions: exceptionGranted
                ? [
                    {
                      id: "88888888-8888-4888-8888-888888888888",
                      campaignId: CAMPAIGN_ID,
                      targetUserId: "user-maccrux",
                      rosterId: ROSTER_ID,
                      heroId: null,
                      prestigeClassId: "church-inquisitor",
                      prestigeClassName: "Inquisidor da Igreja",
                      allowedAlignment: "NB",
                      rosterRevision: 2,
                      heroRevision: null,
                      sheetHash: "c".repeat(64),
                      fullSheetHash: "d".repeat(64),
                      reason: "Aprovação individual do Mestre para Ramza NB",
                      grantedByUserId: "gm-1",
                      grantedAt: NOW,
                      status: "active",
                      revokedAt: null,
                      revokedByUserId: null,
                      revokeReason: null,
                      boundAt: null,
                    },
                  ]
                : [],
              rosterArtifacts: [],
            },
            guarantees: [
              "A ficha global da conta e demais campanhas deste jogador permanecem 100% intactas.",
            ],
          };
          return new Response(JSON.stringify(preview), { status: 200 });
        }
        if (body.action === "bind") {
          bindSubmitted = true;
          return new Response(
            JSON.stringify({
              ok: true,
              idempotentReplay: false,
              auditId: "audit-ramza",
              campaignId: CAMPAIGN_ID,
              targetUserId: "user-maccrux",
              newHeroId: "new-ramza-hero",
              newHeroName: "Ramza QA",
              sourceRosterId: ROSTER_ID,
              previousHeroId: null,
              previousHeroName: null,
              preservedRosterId: null,
              migratedArtifactInstanceIds: [],
              returnedArtifactInstanceIds: [],
              previousHeroArtifactsPolicy: "block",
            }),
            { status: 200 },
          );
        }
      }
      return new Response(JSON.stringify({}), { status: 200 });
    });

    const joinedMembers: CampaignJoinedMember[] = [
      {
        userId: "user-maccrux",
        role: "player",
        alias: "Diego",
        hero: {
          id: HERO_ID,
          name: "Helena",
          classId: "cleric",
          level: 10,
          revision: 1,
          vitals: { currentHp: 60, maxHpSnapshot: 60, conditions: [] },
        },
      },
    ];

    render(
      <CampaignOverviewPanel
        campaignId={CAMPAIGN_ID}
        isGm={true}
        heroBindingEnabled={true}
        overview={makeOverview([ROSTER_TARGET])}
        joinedMembers={joinedMembers}
        onRefresh={onRefresh}
        onNavigate={vi.fn()}
      />,
    );

    // Badge de exceção ativa aparece ao GM na tabela do elenco
    await waitFor(() =>
      expect(screen.getAllByText("Exceção GM: tendência").length).toBeGreaterThan(0),
    );

    // Abre modal de vinculação
    fireEvent.click(screen.getByRole("button", { name: "Mais ações para Baltazar Fixture" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Vincular ficha ao jogador" }));

    const dialog = screen.getByRole("dialog", { name: "Vincular ficha pré-cadastrada ao jogador" });

    // Painel de exceção individual aparece e botão de confirmação segue bloqueado
    await waitFor(() =>
      expect(within(dialog).getByTestId("gm-alignment-exception-panel")).toBeTruthy(),
    );
    const submitBtn = within(dialog).getByRole("button", {
      name: "Confirmar vinculação",
    }) as HTMLButtonElement;
    expect(submitBtn.disabled).toBe(true);

    const grantBtn = within(dialog).getByRole("button", {
      name: /Permitir exceção: Inquisidor da Igreja/i,
    }) as HTMLButtonElement;
    expect(grantBtn.disabled).toBe(true);

    // Preenche motivo obrigatório e autoriza
    fireEvent.change(
      within(dialog).getByLabelText("Motivo da exceção individual de tendência"),
      { target: { value: "Aprovação individual do Mestre para Ramza NB" } },
    );
    expect(grantBtn.disabled).toBe(false);
    fireEvent.click(grantBtn);

    await waitFor(() => expect(grantedPayload).not.toBeNull());
    expect(grantedPayload).toMatchObject({
      action: "grant_alignment_exception",
      targetUserId: "user-maccrux",
      rosterId: ROSTER_ID,
      prestigeClassId: "church-inquisitor",
      allowedAlignment: "NB",
      expectedRosterRevision: 2,
      expectedSheetHash: "d".repeat(64),
      reason: "Aprovação individual do Mestre para Ramza NB",
    });

    // Prévia recarregada exibe exceção ativa e libera confirmação
    await waitFor(() =>
      expect(within(dialog).getByTestId("gm-alignment-exception-active")).toBeTruthy(),
    );
    const checkboxes = within(dialog).getAllByRole("checkbox");
    fireEvent.click(checkboxes[checkboxes.length - 1]!);
    expect(submitBtn.disabled).toBe(false);
    fireEvent.click(submitBtn);

    await waitFor(() => expect(bindSubmitted).toBe(true));
  });

  it("mantém botão de confirmação bloqueado quando existem erros não relacionados à tendência junto ao conflito de prestígio", async () => {
    const onRefresh = vi.fn(async () => undefined);
    const previewWithOtherErrors: HeroBindingPreviewResult = {
      canProceed: false,
      requiresArtifactDecision: false,
      blockers: [
        {
          code: "BUILD_VALIDATION_FAILED",
          message: "A compra de pontos deve somar exatamente 25.",
        },
        {
          code: "PRESTIGE_ALIGNMENT_CONFLICT:church-inquisitor",
          message: "Inquisidor da Igreja exige tendência Leal e Bom ou Leal e Neutro.",
        },
      ],
      member: {
        userId: "user-maccrux",
        alias: "Diego",
        role: "player",
        joinedAt: NOW,
      },
      currentHero: null,
      targetRoster: {
        id: ROSTER_ID,
        name: "Ramza Atributos Excedidos",
        playerLabel: "Diego",
        raceId: "human",
        classId: "cleric",
        classSummary: "Clérigo 3 / Inquisidor da Igreja 3",
        level: 6,
        currentHp: 45,
        maxHp: 45,
        xp: 15000,
        goldCp: 1000,
        revision: 1,
        originLabel: "Pré-cadastro da campanha (SRD 3.5)",
        publicSummary: "Ficha com atributos excedidos",
        legacyIncomplete: false,
        validationErrors: [
          "A compra de pontos deve somar exatamente 25.",
          "Inquisidor da Igreja exige tendência Leal e Bom ou Leal e Neutro.",
        ],
        sheetHash: "e".repeat(64),
        prestigeAlignmentConflicts: [
          {
            prestigeClassId: "church-inquisitor",
            prestigeClassName: "Inquisidor da Igreja",
            requiredAlignment: "lawful-good-or-neutral",
            actualAlignment: "NB",
            message: "Inquisidor da Igreja exige tendência Leal e Bom ou Leal e Neutro.",
          },
        ],
        nonAlignmentErrors: ["A compra de pontos deve somar exatamente 25."],
        appliedAlignmentExceptions: [],
        rosterArtifacts: [],
      },
      guarantees: [],
    };

    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      if (url === `/api/mesa/${CAMPAIGN_ID}/hero-binding` && (!init?.method || init.method === "GET")) {
        return new Response(
          JSON.stringify({
            enabled: true,
            invites: [],
            recentAudit: [],
            archivedHeroes: [],
            archivedRoster: [],
            alignmentExceptions: [],
          }),
          { status: 200 },
        );
      }
      if (url === `/api/mesa/${CAMPAIGN_ID}/hero-binding` && init?.method === "POST") {
        return new Response(JSON.stringify(previewWithOtherErrors), { status: 200 });
      }
      return new Response(JSON.stringify({}), { status: 200 });
    });

    const joinedMembers: CampaignJoinedMember[] = [
      { userId: "user-maccrux", role: "player", alias: "Diego", hero: null },
    ];

    render(
      <CampaignOverviewPanel
        campaignId={CAMPAIGN_ID}
        isGm={true}
        heroBindingEnabled={true}
        overview={makeOverview([ROSTER_TARGET])}
        joinedMembers={joinedMembers}
        onRefresh={onRefresh}
        onNavigate={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Mais ações para Baltazar Fixture" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Vincular ficha ao jogador" }));

    const dialog = screen.getByRole("dialog", { name: "Vincular ficha pré-cadastrada ao jogador" });
    await waitFor(() =>
      expect(
        within(dialog).getByText(/existem outros erros de validação nesta ficha que continuarão bloqueando/i),
      ).toBeTruthy(),
    );
    const submitBtn = within(dialog).getByRole("button", {
      name: "Confirmar vinculação",
    }) as HTMLButtonElement;
    expect(submitBtn.disabled).toBe(true);
  });
});
