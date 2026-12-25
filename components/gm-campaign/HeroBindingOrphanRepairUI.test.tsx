// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HeroBindingModal } from "./HeroBindingModal";
import type { GmRosterHero } from "@/lib/game/gm-campaign/organizer";
import type { CampaignJoinedMember } from "./RosterHeroDetailDrawer";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const MEMBER: CampaignJoinedMember = {
  userId: "user-player-1",
  alias: "Jogador Teste",
  role: "player",
  hero: {
    id: "hero-old-1",
    name: "Elly Teste",
    classId: "fighter",
    level: 5,
    revision: 1,
    vitals: { currentHp: 40, conditions: [] },
  },
};

const ROSTER: GmRosterHero = {
  id: "roster-new-1",
  campaignId: "11111111-2222-4333-8444-555555555555",
  name: "Novo Herói",
  playerLabel: "Jogador Teste",
  raceId: "human",
  classId: "warlock",
  level: 13,
  build: {
    id: "roster-new-1",
    name: "Novo Herói",
    raceId: "human",
    classId: "warlock",
    level: 13,
    alignment: "CB",
    baseScores: { str: 10, dex: 14, con: 14, int: 10, wis: 10, cha: 16 },
    skillRanks: {},
    feats: [],
    weaponId: "dagger",
    armorId: "leather",
    shieldId: null,
    spells: [],
    xp: 78000,
  },
  vitals: { currentHp: 76, maxHpSnapshot: 76, conditions: [], updatedAt: "2026-12-25T00:00:00.000Z" },
  publicSummary: "Resumo",
  claimedByUserId: null,
  linkedHeroId: null,
  revision: 1,
  archivedAt: null,
  createdAt: "2026-12-25T00:00:00.000Z",
  updatedAt: "2026-12-25T00:00:00.000Z",
};

describe("HeroBindingModal — reparo auditado de encontro órfão de sessão encerrada", () => {
  it("exibe botão de reparo quando preview reporta ACTIVE_ENCOUNTER_RUN órfão e desbloqueia após reparo", async () => {
    let repaired = false;
    const fetchMock = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? "{}"));
      if (body.action === "repair_orphaned_runs") {
        repaired = true;
        return new Response(
          JSON.stringify({
            ok: true,
            idempotentReplay: false,
            campaignId: ROSTER.campaignId,
            repairedCount: 1,
            clearedStaleSessionPointersCount: 0,
            repairedRuns: [],
            repairedAt: "2026-12-25T16:15:00.000Z",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(
        JSON.stringify({
          canProceed: repaired,
          requiresArtifactDecision: false,
          blockers: repaired
            ? []
            : [
                {
                  code: "ACTIVE_ENCOUNTER_RUN",
                  message:
                    "Existe um encontro em andamento ou pausado nesta campanha. Finalize-o antes de prosseguir.",
                },
              ],
          ...(repaired ? {} : { orphanedClosedSessionRunsCount: 1 }),
          member: {
            userId: MEMBER.userId,
            alias: MEMBER.alias,
            role: "player",
            joinedAt: "2026-12-20T00:00:00.000Z",
          },
          currentHero: {
            id: MEMBER.hero!.id,
            name: MEMBER.hero!.name,
            raceId: "human",
            classId: "fighter",
            classSummary: "Guerreiro 5",
            level: 5,
            currentHp: 40,
            maxHp: 40,
            xp: 10000,
            goldCp: 0,
            revision: 1,
            sourceCharacterId: null,
            sourceRosterId: null,
            heldArtifacts: [],
          },
          targetRoster: {
            id: ROSTER.id,
            name: ROSTER.name,
            playerLabel: ROSTER.playerLabel,
            raceId: ROSTER.raceId,
            classId: ROSTER.classId,
            classSummary: "Bruxo 13",
            level: 13,
            currentHp: 76,
            maxHp: 76,
            xp: 78000,
            goldCp: 0,
            revision: 1,
            originLabel: "Importação legada GM",
            publicSummary: ROSTER.publicSummary,
            legacyIncomplete: false,
            validationErrors: [],
            rosterArtifacts: [],
          },
          guarantees: ["Ficha global permanece intacta."],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <HeroBindingModal
        campaignId={ROSTER.campaignId}
        mode="bind"
        playerMembers={[MEMBER]}
        eligibleRoster={[ROSTER]}
        initialUserId={MEMBER.userId}
        initialRosterId={ROSTER.id}
        onClose={() => {}}
        onCompleted={async () => {}}
      />,
    );

    const repairBtn = await screen.findByRole("button", {
      name: /Reparar encontro órfão de sessão encerrada/i,
    });
    fireEvent.click(repairBtn);

    await waitFor(() => {
      expect(screen.getByText(/1 encontro\(s\) órfão\(s\) de sessão já encerrada finalizado\(s\)/i)).toBeTruthy();
    });
    expect(screen.queryByText(/Bloqueios encontrados/i)).toBeNull();
  });
});
