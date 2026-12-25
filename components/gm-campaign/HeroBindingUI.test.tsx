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
});
