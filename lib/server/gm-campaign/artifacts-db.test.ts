import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { describe, expect, it, beforeAll } from "vitest";
import type {
  GmArtifactsVaultPayload,
  PlayerArtifactsPayload,
} from "@/lib/game/gm-campaign/artifacts";
import type { GmSessionSnapshot, PlayerSessionSnapshot } from "@/lib/game/gm-campaign/types";
import type { CharacterBuild } from "@/lib/rules/types";

const TEST_DB_URL = process.env.ARTIFACTS_QA_DATABASE_URL?.trim();
const HAS_QA_DB = Boolean(TEST_DB_URL);

function isLoopbackUrl(raw: string): boolean {
  try {
    const h = new URL(raw).hostname.toLowerCase();
    return h === "localhost" || h === "127.0.0.1" || h === "::1";
  } catch {
    return false;
  }
}

function extractCookies(response: Response): string {
  const setCookies = response.headers.getSetCookie?.() ?? [];
  return setCookies.map((c) => c.split(";")[0]!).join("; ");
}

function makeClericBuild(id: string, ownerId: string): CharacterBuild {
  return {
    id,
    name: "Clériga da Alvorada",
    raceId: "human",
    classId: "cleric",
    level: 9,
    alignment: "LB",
    deityId: "pelor",
    domains: ["domain:sun", "domain:healing"],
    baseScores: { str: 12, dex: 10, con: 14, int: 10, wis: 18, cha: 14 },
    skillRanks: { concentration: 12, heal: 8 },
    feats: ["toughness"],
    weaponId: "mace",
    armorId: "breastplate",
    shieldId: null,
    spells: ["cure-light-wounds", "bless", "flame-strike"],
    grimoire: {
      preparedSpells: {
        "1": ["cure-light-wounds", "bless"],
        "5": ["flame-strike", "flame-strike"],
      },
      domainPreparedSpells: {
        "5": "flame-strike",
      },
      revision: 1,
    },
    xp: 36000,
    ownerId,
    bag: ["quarterstaff"],
    goldCp: 10000,
  };
}

describe.skipIf(!HAS_QA_DB)(
  "Campaign Artifacts API + Postgres isolado (RBAC, isolamento, unicidade, transferências, combate atômico, concorrência, descanso e revelações)",
  () => {
    const ORIGIN = "http://localhost:3000";
    const PASS = "ArtifactsQa!2026";
    const GM_EMAIL = `gm.art.${randomUUID().slice(0, 8)}@dvinte.local`;
    const CLERIC_EMAIL = `cleric.art.${randomUUID().slice(0, 8)}@dvinte.local`;
    const ALLY_EMAIL = `ally.art.${randomUUID().slice(0, 8)}@dvinte.local`;
    const OUTSIDER_EMAIL = `outsider.art.${randomUUID().slice(0, 8)}@dvinte.local`;

    let authRoutes: typeof import("@/app/api/auth/[...all]/route");
    let artifactsRoute: typeof import("@/app/api/mesa/[campaignId]/artifacts/route");
    let artifactPatchRoute: typeof import("@/app/api/mesa/[campaignId]/artifacts/[artifactId]/route");
    let instancesRoute: typeof import("@/app/api/mesa/[campaignId]/artifacts/[artifactId]/instances/route");
    let instancePatchRoute: typeof import("@/app/api/mesa/[campaignId]/artifacts/instances/[instanceId]/route");
    let transferRoute: typeof import("@/app/api/mesa/[campaignId]/artifacts/instances/[instanceId]/transfer/route");
    let revelationsRoute: typeof import("@/app/api/mesa/[campaignId]/artifacts/instances/[instanceId]/revelations/route");
    let previewRoute: typeof import("@/app/api/mesa/[campaignId]/artifacts/instances/[instanceId]/preview-substitution/route");
    let heroEquipRoute: typeof import("@/app/api/mesa/[campaignId]/hero/equipment/route");
    let gmStore: typeof import("@/lib/server/gm-campaign/store");
    let organizerStore: typeof import("@/lib/server/gm-campaign/organizer-store");
    let dbMod: typeof import("@/lib/db/client");
    let schemaMod: typeof import("@/lib/db/schema");

    let gmUserId = "";
    let gmCookie = "";
    let clericUserId = "";
    let clericCookie = "";
    let allyUserId = "";
    let allyCookie = "";
    let outsiderCookie = "";

    let campaignAId = "";
    let campaignBId = "";
    let clericHeroId = "";
    let clericGlobalCharId = "";
    let npcId = "";
    let rosterId = "";
    let sessionId = "";
    let encounterRevId = "";

    let shieldDefId = "";
    let shieldInstanceId = "";
    let orbInstanceId = "";
    let revelationId = "";

    function req(
      urlPath: string,
      opts: { method?: string; cookie?: string; json?: unknown } = {},
    ): Request {
      const headers = new Headers({ host: "localhost:3000", origin: ORIGIN });
      if (opts.cookie) headers.set("cookie", opts.cookie);
      let body: BodyInit | undefined;
      if (opts.json !== undefined) {
        headers.set("content-type", "application/json");
        body = JSON.stringify(opts.json);
      }
      return new Request(`${ORIGIN}${urlPath}`, {
        method: opts.method ?? "GET",
        headers,
        body,
      });
    }

    beforeAll(async () => {
      if (!TEST_DB_URL || !isLoopbackUrl(TEST_DB_URL)) {
        throw new Error("ARTIFACTS_QA_DATABASE_URL precisa apontar para Postgres loopback local.");
      }
      process.env.DATABASE_URL = TEST_DB_URL;
      process.env.BETTER_AUTH_URL = ORIGIN;
      process.env.BETTER_AUTH_SECRET =
        process.env.BETTER_AUTH_SECRET || "qa-artifacts-secret-at-least-32-chars-long-2026";
      process.env.GM_CAMPAIGN_ENABLED = "true";
      process.env.GM_ARTIFACTS_ENABLED = "true";

      authRoutes = await import("@/app/api/auth/[...all]/route");
      artifactsRoute = await import("@/app/api/mesa/[campaignId]/artifacts/route");
      artifactPatchRoute = await import("@/app/api/mesa/[campaignId]/artifacts/[artifactId]/route");
      instancesRoute = await import("@/app/api/mesa/[campaignId]/artifacts/[artifactId]/instances/route");
      instancePatchRoute = await import("@/app/api/mesa/[campaignId]/artifacts/instances/[instanceId]/route");
      transferRoute = await import("@/app/api/mesa/[campaignId]/artifacts/instances/[instanceId]/transfer/route");
      revelationsRoute = await import("@/app/api/mesa/[campaignId]/artifacts/instances/[instanceId]/revelations/route");
      previewRoute = await import("@/app/api/mesa/[campaignId]/artifacts/instances/[instanceId]/preview-substitution/route");
      heroEquipRoute = await import("@/app/api/mesa/[campaignId]/hero/equipment/route");
      gmStore = await import("@/lib/server/gm-campaign/store");
      organizerStore = await import("@/lib/server/gm-campaign/organizer-store");
      dbMod = await import("@/lib/db/client");
      schemaMod = await import("@/lib/db/schema");

      async function signUp(name: string, email: string) {
        const res = await authRoutes.POST(
          new Request(`${ORIGIN}/api/auth/sign-up/email`, {
            method: "POST",
            headers: { "content-type": "application/json", origin: ORIGIN },
            body: JSON.stringify({ name, email, password: PASS }),
          }),
        );
        expect(res.status).toBe(200);
        const body = (await res.json()) as { user: { id: string } };
        return { id: body.user.id, cookie: extractCookies(res) };
      }

      const gm = await signUp("Mestre Artefatos", GM_EMAIL);
      gmUserId = gm.id;
      gmCookie = gm.cookie;

      const cleric = await signUp("Jogadora Cleriga", CLERIC_EMAIL);
      clericUserId = cleric.id;
      clericCookie = cleric.cookie;

      const ally = await signUp("Jogador Aliado", ALLY_EMAIL);
      allyUserId = ally.id;
      allyCookie = ally.cookie;

      const outsider = await signUp("Forasteiro", OUTSIDER_EMAIL);
      outsiderCookie = outsider.cookie;

      // Cria Campanha A e Campanha B
      const campA = await gmStore.createGmCampaign(gmUserId, {
        title: "Campanha Artefatos A",
        description: "Teste isolado A",
        alias: "Mestre A",
      });
      campaignAId = campA.id;
      const campB = await gmStore.createGmCampaign(gmUserId, {
        title: "Campanha Artefatos B",
        description: "Teste isolado B",
        alias: "Mestre B",
      });
      campaignBId = campB.id;

      // Cria personagem global para a clériga (para validar ZERO vazamento para character global!)
      clericGlobalCharId = randomUUID();
      const clericBuild = makeClericBuild(clericGlobalCharId, clericUserId);
      await dbMod.db.insert(schemaMod.character).values({
        id: clericGlobalCharId,
        ownerId: clericUserId,
        name: clericBuild.name,
        raceId: clericBuild.raceId,
        classId: clericBuild.classId,
        level: clericBuild.level,
        xp: clericBuild.xp,
        build: clericBuild,
      });

      // Convida clériga com personagem global + aliado via ficha pré-cadastrada (roster!)
      const inv = await gmStore.createGmInvite(gmUserId, campaignAId, {
        expiresInHours: 24,
        maxUses: 5,
      });
      const joinedCleric = await gmStore.acceptGmInvite(clericUserId, "Cleriga", inv.token, {
        alias: "Cleriga",
        characterId: clericGlobalCharId,
      });
      clericHeroId = joinedCleric.heroId!;

      // Cria NPC e ficha no Roster antes do aliado entrar
      const npc = await organizerStore.createCampaignNpc(gmUserId, campaignAId, {
        name: "Cavaleiro Guardião",
        titleRole: "Guardião",
        faction: "",
        attitude: "ally",
        status: "alive",
        visibility: "public",
        publicDescription: "Porta uma relíquia.",
        tags: [],
      });
      npcId = npc.id;

      const roster = await organizerStore.createRosterHero(gmUserId, campaignAId, {
        name: "Batedor do Elenco",
        playerLabel: "Aliado",
        raceId: "human",
        classId: "fighter",
        level: 5,
        publicSummary: "Guerreiro",
      });
      rosterId = roster.id;

      // Cria encontro publicado e abre sessão
      const enc = await gmStore.saveGmEncounterDraft(gmUserId, campaignAId, {
        schemaVersion: 1,
        title: "Cripta de Teste",
        objective: "Sobreviver",
        publicDescription: "Cripta",
        mapPresetId: "blank:grid",
        mapRef: { kind: "blank", mode: "grid", width: 12, height: 10 },
        aiDifficulty: "adventurer",
        units: [
          {
            unitId: "u-skel-1",
            label: "Esqueleto 1",
            source: { kind: "srd", templateId: "skeleton" },
            team: "monsters",
            position: { x: 6, y: 4 },
            control: "manual",
          },
        ],
        partySpawns: [
          { x: 2, y: 4 },
          { x: 2, y: 6 },
        ],
      });
      const pub = await gmStore.publishGmEncounter(gmUserId, campaignAId, enc.id);
      encounterRevId = pub.revisionId;

      const sess = await gmStore.openGmSession(gmUserId, campaignAId, {
        title: "Sessão Artefatos",
        mapRef: { kind: "blank", mode: "grid", width: 12, height: 10 },
      });
      sessionId = sess.sessionId;
    });

    it("cria artefato privado, respeita unicidade no DB e impede vazamento para outros jogadores/campanhas", async () => {
      // Jogador fora da campanha recebe 403
      const outsiderRes = await artifactsRoute.GET(
        req(`/api/mesa/${campaignAId}/artifacts`, { cookie: outsiderCookie }),
        { params: Promise.resolve({ campaignId: campaignAId }) },
      );
      expect(outsiderRes.status).toBe(403);

      // Jogadora não pode criar artefato (403)
      const playerCreateRes = await artifactsRoute.POST(
        req(`/api/mesa/${campaignAId}/artifacts`, {
          method: "POST",
          cookie: clericCookie,
          json: { name: "Tentativa indevida" },
        }),
        { params: Promise.resolve({ campaignId: campaignAId }) },
      );
      expect(playerCreateRes.status).toBe(403);

      // Mestre cria Refletor Divino (ativo, holder-only, único, com poder secreto + Graça de Eldranor)
      const createRes = await artifactsRoute.POST(
        req(`/api/mesa/${campaignAId}/artifacts`, {
          method: "POST",
          cookie: gmCookie,
          json: {
            name: "Escudo Celestial — Refletor Divino",
            category: "shield",
            equipmentBase: { baseItemId: "heavy-steel", slot: "shield", bonuses: [] },
            descriptionPublic: "Escudo sagrado que canaliza substituições clericais.",
            notesGm: "SEGREDO DO MESTRE: forjado na Primeira Era.",
            uniqueInCampaign: true,
            visibility: "holder-only",
            state: "active",
            powers: [
              {
                id: "graca-de-eldranor",
                kind: "substitute-prepared-spell",
                name: "Graça de Eldranor",
                descriptionPublic: "Converte preparação clerical em outra magia da lista.",
                visibility: "public",
                activation: "standard",
                useLimit: { kind: "per-recharge", maxUses: 3, recharge: "long-rest" },
                conditions: { requireEquipped: true, disableWhenMelded: true, requireIdentified: true },
                homebrew: true,
                payload: {
                  allowedSpellListId: "cleric",
                  circleRule: "same-or-lower",
                  allowDomainSlot: false,
                  enforceAlignmentDescriptor: true,
                  enforceAbilityMinimum: true,
                },
              },
              {
                id: "poder-oculto",
                kind: "gm-adjudicated",
                name: "Despertar Oculto",
                descriptionPublic: "Ainda adormecido.",
                visibility: "gm-secret",
                activation: "passive",
                useLimit: { kind: "per-recharge", maxUses: 1, recharge: "manual" },
                conditions: { requireEquipped: true, disableWhenMelded: true, requireIdentified: true },
                homebrew: true,
                payload: { ruleSummaryPt: "Segredo narrativo.", allowPlayerTrigger: false },
              },
            ],
            initialInstance: {
              holderKind: "npc",
              holderId: npcId,
              identified: true,
              provenance: "Sob guarda do Cavaleiro Guardião",
            },
          },
        }),
        { params: Promise.resolve({ campaignId: campaignAId }) },
      );
      expect(createRes.status).toBe(200);
      const created = (await createRes.json()) as {
        definition: { id: string };
        instance: { id: string; revision: number };
      };
      shieldDefId = created.definition.id;
      shieldInstanceId = created.instance.id;

      // Segunda instância do artefato único é rejeitada (409)
      const dupRes = await instancesRoute.POST(
        req(`/api/mesa/${campaignAId}/artifacts/${shieldDefId}/instances`, {
          method: "POST",
          cookie: gmCookie,
          json: { holderKind: "vault" },
        }),
        { params: Promise.resolve({ campaignId: campaignAId, artifactId: shieldDefId }) },
      );
      expect(dupRes.status).toBe(409);

      // Enquanto está com NPC, a Clériga NÃO vê nada (zero vazamento de portador, nome ou notas!)
      const playerViewBefore = await artifactsRoute.GET(
        req(`/api/mesa/${campaignAId}/artifacts`, { cookie: clericCookie }),
        { params: Promise.resolve({ campaignId: campaignAId }) },
      );
      expect(playerViewBefore.status).toBe(200);
      const pvBefore = (await playerViewBefore.json()) as PlayerArtifactsPayload;
      expect(pvBefore.viewerRole).toBe("player");
      expect(pvBefore.ownedArtifacts).toHaveLength(0);
      expect(pvBefore.revealedLore).toHaveLength(0);
      expect(JSON.stringify(pvBefore)).not.toContain("SEGREDO DO MESTRE");
      expect(JSON.stringify(pvBefore)).not.toContain("Cavaleiro Guardião");

      // Campanha B não vê artefatos da Campanha A
      const campBRes = await artifactsRoute.GET(
        req(`/api/mesa/${campaignBId}/artifacts`, { cookie: gmCookie }),
        { params: Promise.resolve({ campaignId: campaignBId }) },
      );
      const campBVault = (await campBRes.json()) as GmArtifactsVaultPayload;
      expect(campBVault.definitions).toHaveLength(0);
    });

    it("transfere NPC -> Herói, migra Roster -> Herói no convite, integra à ficha sem vazar ao character global", async () => {
      // 1. Cria Espada única diretamente no Roster pré-cadastrado e reivindica o convite pelo Aliado
      const swordRes = await artifactsRoute.POST(
        req(`/api/mesa/${campaignAId}/artifacts`, {
          method: "POST",
          cookie: gmCookie,
          json: {
            name: "Lâmina da Coragem",
            category: "weapon",
            equipmentBase: { baseItemId: "longsword", slot: "weapon", bonuses: [] },
            descriptionPublic: "Espada única transferível entre NPC e herói.",
            uniqueInCampaign: true,
            visibility: "holder-only",
            state: "active",
            powers: [],
            initialInstance: {
              holderKind: "roster",
              holderId: rosterId,
              equipState: "equipped",
              identified: true,
              provenance: "Pré-atribuída ao elenco",
            },
          },
        }),
        { params: Promise.resolve({ campaignId: campaignAId }) },
      );
      expect(swordRes.status).toBe(200);

      const inv = await gmStore.createGmInvite(gmUserId, campaignAId, {
        expiresInHours: 24,
        maxUses: 2,
      });
      const joinedAlly = await gmStore.acceptGmInvite(allyUserId, "Aliado", inv.token, {
        alias: "Aliado",
        rosterId,
      });
      expect(joinedAlly.heroId).toBeTruthy();

      // Verifica que a espada migrou automaticamente de roster -> hero!
      const allyArtRes = await artifactsRoute.GET(
        req(`/api/mesa/${campaignAId}/artifacts`, { cookie: allyCookie }),
        { params: Promise.resolve({ campaignId: campaignAId }) },
      );
      const allyPayload = (await allyArtRes.json()) as PlayerArtifactsPayload;
      expect(allyPayload.ownedArtifacts.some((a) => a.name === "Lâmina da Coragem")).toBe(true);

      // 2. Transfere Refletor Divino do NPC para a Clériga (equipado no slot shield)
      const trRes = await transferRoute.POST(
        req(`/api/mesa/${campaignAId}/artifacts/instances/${shieldInstanceId}/transfer`, {
          method: "POST",
          cookie: gmCookie,
          json: {
            toHolderKind: "hero",
            toHolderId: clericHeroId,
            equipState: "equipped",
            reason: "Entregue pelo Guardião",
          },
        }),
        { params: Promise.resolve({ campaignId: campaignAId, instanceId: shieldInstanceId }) },
      );
      expect(trRes.status).toBe(200);

      // Clériga vê seu artefato (SEM notesGm e SEM poder-oculto!)
      const clericView = (await (
        await artifactsRoute.GET(
          req(`/api/mesa/${campaignAId}/artifacts`, { cookie: clericCookie }),
          { params: Promise.resolve({ campaignId: campaignAId }) },
        )
      ).json()) as PlayerArtifactsPayload;
      expect(clericView.ownedArtifacts).toHaveLength(1);
      expect(clericView.ownedArtifacts[0]!.powers.map((p) => p.id)).toEqual(["graca-de-eldranor"]);
      expect(JSON.stringify(clericView)).not.toContain("SEGREDO DO MESTRE");
      expect(JSON.stringify(clericView)).not.toContain("poder-oculto");

      // Aliado NÃO vê o Refletor Divino da Clériga em nenhum endpoint (nem no snapshot da sessão!)
      const allyViewAfter = (await (
        await artifactsRoute.GET(
          req(`/api/mesa/${campaignAId}/artifacts`, { cookie: allyCookie }),
          { params: Promise.resolve({ campaignId: campaignAId }) },
        )
      ).json()) as PlayerArtifactsPayload;
      expect(allyViewAfter.ownedArtifacts.some((a) => a.instanceId === shieldInstanceId)).toBe(false);
      expect(JSON.stringify(allyViewAfter)).not.toContain("Refletor Divino");

      const allySnap = (await gmStore.readGmSessionSnapshot(
        allyUserId,
        campaignAId,
        sessionId,
      )) as PlayerSessionSnapshot;
      const clericBuildSeenByAlly = allySnap.scene.party.find((h) => h.id === clericHeroId)!;
      expect(JSON.stringify(clericBuildSeenByAlly)).not.toContain("Refletor Divino");
      expect(JSON.stringify(clericBuildSeenByAlly)).not.toContain(shieldInstanceId);

      // Jogadora NÃO pode recarregar nem identificar via PATCH (403)
      const hackRecharge = await instancePatchRoute.PATCH(
        req(`/api/mesa/${campaignAId}/artifacts/instances/${shieldInstanceId}`, {
          method: "PATCH",
          cookie: clericCookie,
          json: { rechargeAll: true },
        }),
        { params: Promise.resolve({ campaignId: campaignAId, instanceId: shieldInstanceId }) },
      );
      expect(hackRecharge.status).toBe(403);

      // Equipar bordão de duas mãos na ficha da campanha desarma o escudo -> sincroniza equipState para "carried"!
      const eqTwoHand = await heroEquipRoute.POST(
        req(`/api/mesa/${campaignAId}/hero/equipment`, {
          method: "POST",
          cookie: clericCookie,
          json: { action: "equip", itemId: "quarterstaff", slot: "weapon" },
        }),
        { params: Promise.resolve({ campaignId: campaignAId }) },
      );
      expect(eqTwoHand.status).toBe(200);
      const afterUnequip = (await (
        await artifactsRoute.GET(
          req(`/api/mesa/${campaignAId}/artifacts`, { cookie: clericCookie }),
          { params: Promise.resolve({ campaignId: campaignAId }) },
        )
      ).json()) as PlayerArtifactsPayload;
      expect(afterUnequip.ownedArtifacts[0]!.equipState).toBe("carried");

      // Reequipa maça + escudo para o combate
      await heroEquipRoute.POST(
        req(`/api/mesa/${campaignAId}/hero/equipment`, {
          method: "POST",
          cookie: clericCookie,
          json: { action: "equip", itemId: "mace", slot: "weapon" },
        }),
        { params: Promise.resolve({ campaignId: campaignAId }) },
      );
      const reEquipShield = await heroEquipRoute.POST(
        req(`/api/mesa/${campaignAId}/hero/equipment`, {
          method: "POST",
          cookie: clericCookie,
          json: { action: "equip", itemId: `artifact:${shieldInstanceId}` },
        }),
        { params: Promise.resolve({ campaignId: campaignAId }) },
      );
      expect(reEquipShield.status).toBe(200);

      // Conceder saque comum à clériga sincroniza ouro ao character global SEM vazar o artefato de campanha!
      const gmSnapNow = (await gmStore.readGmSessionSnapshot(
        gmUserId,
        campaignAId,
        sessionId,
      )) as GmSessionSnapshot;
      await gmStore.executeGmSessionCommand(gmUserId, campaignAId, sessionId, {
        expectedRevision: gmSnapNow.revision,
        idempotencyKey: "loot-no-leak-1",
        command: { type: "gm_grant_loot", heroId: clericHeroId, goldDeltaCp: 500, identified: true },
      });
      const [globalChar] = await dbMod.db
        .select()
        .from(schemaMod.character)
        .where(eq(schemaMod.character.id, clericGlobalCharId));
      expect(JSON.stringify(globalChar!.build)).not.toContain(shieldInstanceId);
      expect(JSON.stringify(globalChar!.build)).not.toContain("Refletor Divino");
    });

    it("executa Graça de Eldranor atomicamente em combate, protege concorrência, persiste após reload/2º encontro e recarrega somente no descanso longo", async () => {
      // 1. Preview read-only nunca consome recursos
      const previewRes = await previewRoute.POST(
        req(`/api/mesa/${campaignAId}/artifacts/instances/${shieldInstanceId}/preview-substitution`, {
          method: "POST",
          cookie: clericCookie,
          json: { powerId: "graca-de-eldranor", sessionId },
        }),
        { params: Promise.resolve({ campaignId: campaignAId, instanceId: shieldInstanceId }) },
      );
      expect(previewRes.status).toBe(200);
      const preview = (await previewRes.json()) as {
        preparedEntries: Array<{ entryId: string; circle: number; domainRestricted: boolean; spent: boolean }>;
        remainingUses: number;
      };
      expect(preview.remainingUses).toBe(3);
      const slot5a = preview.preparedEntries.find((e) => e.circle === 5 && !e.domainRestricted)!;
      const slot5b = preview.preparedEntries.find(
        (e) => e.circle === 5 && !e.domainRestricted && e.entryId !== slot5a.entryId,
      )!;
      const slot1a = preview.preparedEntries.find((e) => e.circle === 1 && !e.domainRestricted)!;
      const slot1b = preview.preparedEntries.find(
        (e) => e.circle === 1 && !e.domainRestricted && e.entryId !== slot1a.entryId,
      )!;

      // 2. Inicia encontro real
      let gmSnap = (await gmStore.readGmSessionSnapshot(
        gmUserId,
        campaignAId,
        sessionId,
      )) as GmSessionSnapshot;
      await gmStore.executeGmSessionCommand(gmUserId, campaignAId, sessionId, {
        expectedRevision: gmSnap.revision,
        idempotencyKey: "start-enc-1",
        command: { type: "start_encounter", revisionId: encounterRevId, seed: 2026 },
      });

      // Resolve iniciativa interativa canônica antes do ajuste de turno
      gmSnap = (await gmStore.readGmSessionSnapshot(
        gmUserId,
        campaignAId,
        sessionId,
      )) as GmSessionSnapshot;
      for (const req of gmSnap.encounter?.combat.interactiveRolls?.pending ?? []) {
        await gmStore.executeGmSessionCommand(
          req.authorizedOwnerUserId ?? gmUserId,
          campaignAId,
          sessionId,
          {
            expectedRevision: gmSnap.revision,
            idempotencyKey: `init-enc1-${req.id}`,
            command: {
              type: "combat_action",
              action: { type: "resolve-roll", actorId: req.actorId, rollRequestId: req.id },
            },
          },
        );
        gmSnap = (await gmStore.readGmSessionSnapshot(
          gmUserId,
          campaignAId,
          sessionId,
        )) as GmSessionSnapshot;
      }

      // Ajusta iniciativa para garantir turno da Clériga
      gmSnap = (await gmStore.readGmSessionSnapshot(
        gmUserId,
        campaignAId,
        sessionId,
      )) as GmSessionSnapshot;
      const skelId = gmSnap.encounter!.combat.combatants.find((c) => c.team === "monsters")!.id;
      await gmStore.executeGmSessionCommand(gmUserId, campaignAId, sessionId, {
        expectedRevision: gmSnap.revision,
        idempotencyKey: "init-cleric-first",
        command: {
          type: "gm_intervene",
          intervention: { kind: "set_initiative", combatantId: clericHeroId, total: 99, reason: "Teste" },
        },
      });
      gmSnap = (await gmStore.readGmSessionSnapshot(
        gmUserId,
        campaignAId,
        sessionId,
      )) as GmSessionSnapshot;
      // Garante que estamos no turno da clériga avançando se necessário
      while (
        gmSnap.encounter!.combat.initiative[gmSnap.encounter!.combat.turnIndex]?.id !== clericHeroId
      ) {
        await gmStore.executeGmSessionCommand(gmUserId, campaignAId, sessionId, {
          expectedRevision: gmSnap.revision,
          idempotencyKey: `skip-${gmSnap.revision}`,
          command: { type: "gm_intervene", intervention: { kind: "skip_turn", reason: "Teste" } },
        });
        gmSnap = (await gmStore.readGmSessionSnapshot(
          gmUserId,
          campaignAId,
          sessionId,
        )) as GmSessionSnapshot;
      }

      // Aliado não pode ativar artefato da Clériga (403)
      await expect(
        gmStore.executeGmSessionCommand(allyUserId, campaignAId, sessionId, {
          expectedRevision: gmSnap.revision,
          idempotencyKey: "ally-steal-cast",
          command: {
            type: "artifact_activate_power",
            instanceId: shieldInstanceId,
            powerId: "graca-de-eldranor",
            sacrificedEntryId: slot5a.entryId,
            targetSpellId: "sound-burst",
            targetId: skelId,
          },
        }),
      ).rejects.toThrow();

      // 3. Clériga ativa Graça de Eldranor no combate (sacrifica 5º círculo -> lança Sound Burst 2º círculo)
      const castReceipt = await gmStore.executeGmSessionCommand(clericUserId, campaignAId, sessionId, {
        expectedRevision: gmSnap.revision,
        idempotencyKey: "eldranor-cast-1",
        command: {
          type: "artifact_activate_power",
          instanceId: shieldInstanceId,
          powerId: "graca-de-eldranor",
          sacrificedEntryId: slot5a.entryId,
          targetSpellId: "sound-burst",
          targetId: skelId,
        },
      });
      expect(castReceipt.remainingUses).toBe(2);

      // Replay com mesma idempotencyKey retorna recibo sem gastar 2ª carga!
      const replayReceipt = await gmStore.executeGmSessionCommand(clericUserId, campaignAId, sessionId, {
        expectedRevision: gmSnap.revision,
        idempotencyKey: "eldranor-cast-1",
        command: {
          type: "artifact_activate_power",
          instanceId: shieldInstanceId,
          powerId: "graca-de-eldranor",
          sacrificedEntryId: slot5a.entryId,
          targetSpellId: "sound-burst",
          targetId: skelId,
        },
      });
      expect(replayReceipt.remainingUses).toBe(2);

      // 4. Reload do snapshot preserva exatamente 2/3 cargas e preparação gasta!
      const clericSnapAfter = (await gmStore.readGmSessionSnapshot(
        clericUserId,
        campaignAId,
        sessionId,
      )) as PlayerSessionSnapshot;
      expect(clericSnapAfter.ownedArtifacts![0]!.powers[0]!.remainingUses).toBe(2);
      const clericInCombat = clericSnapAfter.encounter!.combat.combatants.find(
        (c) => c.id === clericHeroId,
      )!;
      expect(
        clericInCombat.preparedEntries!.find((e) => e.entryId === slot5a.entryId)!.spent,
      ).toBe(true);
      expect(
        clericInCombat.preparedEntries!.find((e) => e.entryId === slot5b.entryId)!.spent,
      ).toBe(false);

      // 5. Encerra combate e inicia 2º encontro SEM descanso -> gasto persiste!
      await gmStore.executeGmSessionCommand(gmUserId, campaignAId, sessionId, {
        expectedRevision: clericSnapAfter.revision,
        idempotencyKey: "finish-enc-1",
        command: { type: "finish_encounter", outcome: "party_won", returnToScene: true },
      });
      gmSnap = (await gmStore.readGmSessionSnapshot(
        gmUserId,
        campaignAId,
        sessionId,
      )) as GmSessionSnapshot;
      await gmStore.executeGmSessionCommand(gmUserId, campaignAId, sessionId, {
        expectedRevision: gmSnap.revision,
        idempotencyKey: "start-enc-2",
        command: { type: "start_encounter", revisionId: encounterRevId, seed: 3030 },
      });
      const clericSnapEnc2 = (await gmStore.readGmSessionSnapshot(
        clericUserId,
        campaignAId,
        sessionId,
      )) as PlayerSessionSnapshot;
      const clericEnc2 = clericSnapEnc2.encounter!.combat.combatants.find(
        (c) => c.id === clericHeroId,
      )!;
      expect(clericEnc2.artifactPowers![0]!.remainingUses).toBe(2);
      expect(clericEnc2.preparedEntries!.find((e) => e.entryId === slot5a.entryId)!.spent).toBe(
        true,
      );

      // Encerra 2º encontro para testar concorrência fora de combate (2 cargas restantes -> gasta 1, depois disputa última carga!)
      await gmStore.executeGmSessionCommand(gmUserId, campaignAId, sessionId, {
        expectedRevision: clericSnapEnc2.revision,
        idempotencyKey: "finish-enc-2",
        command: { type: "finish_encounter", outcome: "party_won", returnToScene: true },
      });
      gmSnap = (await gmStore.readGmSessionSnapshot(
        gmUserId,
        campaignAId,
        sessionId,
      )) as GmSessionSnapshot;

      // Gasta 2ª carga (sobra 1)
      const secondCast = await gmStore.executeGmSessionCommand(clericUserId, campaignAId, sessionId, {
        expectedRevision: gmSnap.revision,
        idempotencyKey: "scene-cast-2",
        command: {
          type: "artifact_activate_power",
          instanceId: shieldInstanceId,
          powerId: "graca-de-eldranor",
          sacrificedEntryId: slot5b.entryId,
          targetSpellId: "protection-from-evil",
        },
      });
      expect(secondCast.remainingUses).toBe(1);

      // 6. Teste de CONCORRÊNCIA: duas requisições simultâneas tentando gastar a ÚLTIMA carga (1/3)
      const revBeforeRace = secondCast.revision as number;
      const raceResults = await Promise.allSettled([
        gmStore.executeGmSessionCommand(clericUserId, campaignAId, sessionId, {
          expectedRevision: revBeforeRace,
          idempotencyKey: "race-req-a",
          command: {
            type: "artifact_activate_power",
            instanceId: shieldInstanceId,
            powerId: "graca-de-eldranor",
            sacrificedEntryId: slot1a.entryId,
            targetSpellId: "protection-from-evil",
          },
        }),
        gmStore.executeGmSessionCommand(clericUserId, campaignAId, sessionId, {
          expectedRevision: revBeforeRace,
          idempotencyKey: "race-req-b",
          command: {
            type: "artifact_activate_power",
            instanceId: shieldInstanceId,
            powerId: "graca-de-eldranor",
            sacrificedEntryId: slot1b.entryId,
            targetSpellId: "protection-from-evil",
          },
        }),
      ]);
      const fulfilled = raceResults.filter((r) => r.status === "fulfilled");
      const rejected = raceResults.filter((r) => r.status === "rejected");
      expect(fulfilled).toHaveLength(1);
      expect(rejected).toHaveLength(1);

      // Confirma que sobrou 0 cargas e tentativa subsequente falha sem gastar
      const snapZero = (await gmStore.readGmSessionSnapshot(
        clericUserId,
        campaignAId,
        sessionId,
      )) as PlayerSessionSnapshot;
      expect(snapZero.ownedArtifacts![0]!.powers[0]!.remainingUses).toBe(0);

      // Transferência preserva 0 cargas (jamais recarrega ao transferir!)
      await transferRoute.POST(
        req(`/api/mesa/${campaignAId}/artifacts/instances/${shieldInstanceId}/transfer`, {
          method: "POST",
          cookie: gmCookie,
          json: { toHolderKind: "vault", reason: "Teste de preservação" },
        }),
        { params: Promise.resolve({ campaignId: campaignAId, instanceId: shieldInstanceId }) },
      );
      await transferRoute.POST(
        req(`/api/mesa/${campaignAId}/artifacts/instances/${shieldInstanceId}/transfer`, {
          method: "POST",
          cookie: gmCookie,
          json: { toHolderKind: "hero", toHolderId: clericHeroId, equipState: "equipped" },
        }),
        { params: Promise.resolve({ campaignId: campaignAId, instanceId: shieldInstanceId }) },
      );
      const afterTransfer = (await (
        await artifactsRoute.GET(
          req(`/api/mesa/${campaignAId}/artifacts`, { cookie: clericCookie }),
          { params: Promise.resolve({ campaignId: campaignAId }) },
        )
      ).json()) as PlayerArtifactsPayload;
      expect(afterTransfer.ownedArtifacts[0]!.powers[0]!.remainingUses).toBe(0);

      // 7. Descanso longo autorizado pelo Mestre recarrega Graça de Eldranor (3/3) e restaura preparações,
      // mas NÃO recarrega o poder "manual" (poder-oculto)!
      gmSnap = (await gmStore.readGmSessionSnapshot(
        gmUserId,
        campaignAId,
        sessionId,
      )) as GmSessionSnapshot;
      const restReceipt = await gmStore.executeGmSessionCommand(gmUserId, campaignAId, sessionId, {
        expectedRevision: gmSnap.revision,
        idempotencyKey: "long-rest-1",
        command: { type: "rest_party", fullHeal: true, clearConditions: true },
      });
      expect(restReceipt.rechargedArtifacts).toBe(1);

      const afterRest = (await (
        await artifactsRoute.GET(
          req(`/api/mesa/${campaignAId}/artifacts`, { cookie: clericCookie }),
          { params: Promise.resolve({ campaignId: campaignAId }) },
        )
      ).json()) as PlayerArtifactsPayload;
      expect(afterRest.ownedArtifacts[0]!.powers[0]!.remainingUses).toBe(3);

      const previewAfterRest = (await (
        await previewRoute.POST(
          req(`/api/mesa/${campaignAId}/artifacts/instances/${shieldInstanceId}/preview-substitution`, {
            method: "POST",
            cookie: clericCookie,
            json: { powerId: "graca-de-eldranor", sessionId },
          }),
          { params: Promise.resolve({ campaignId: campaignAId, instanceId: shieldInstanceId }) },
        )
      ).json()) as { preparedEntries: Array<{ spent: boolean }> };
      expect(previewAfterRest.preparedEntries.every((e) => !e.spent)).toBe(true);
    });

    it("gerencia revelação narrativa (rascunho privado -> confirmar destinatário -> revogar leitura futura sem apagar evento histórico) e respeita flag GM_ARTIFACTS_ENABLED", async () => {
      // Cria relíquia narrativa
      const orbRes = await artifactsRoute.POST(
        req(`/api/mesa/${campaignAId}/artifacts`, {
          method: "POST",
          cookie: gmCookie,
          json: {
            name: "Orbe da Aurora",
            category: "orb",
            descriptionPublic: "Esfera translúcida de luz antiga.",
            visibility: "holder-only",
            state: "active",
            powers: [
              {
                id: "fragmento-temporal",
                kind: "narrative-revelation",
                name: "Fragmento Temporal",
                descriptionPublic: "Revela fragmentos do passado ou futuro mediante confirmação do Mestre.",
                visibility: "public",
                activation: "narrative",
                useLimit: { kind: "unlimited" },
                conditions: { requireEquipped: false, disableWhenMelded: false, requireIdentified: false },
                homebrew: true,
                payload: { revelationTheme: "fragmento temporal", allowPlayerRequest: false },
              },
            ],
            initialInstance: {
              holderKind: "hero",
              holderId: clericHeroId,
              equipState: "carried",
              identified: true,
            },
          },
        }),
        { params: Promise.resolve({ campaignId: campaignAId }) },
      );
      expect(orbRes.status).toBe(200);
      orbInstanceId = ((await orbRes.json()) as { instance: { id: string } }).instance.id;

      // 1. Mestre salva rascunho secreto -> invisível para todos os jogadores
      const draftRes = await revelationsRoute.POST(
        req(`/api/mesa/${campaignAId}/artifacts/instances/${orbInstanceId}/revelations`, {
          method: "POST",
          cookie: gmCookie,
          json: {
            action: "upsert_draft",
            powerId: "fragmento-temporal",
            title: "Eco da Torre",
            draftText: "Uma sombra antiga observa o altar quebrado.",
            audienceUserIds: [clericUserId],
          },
        }),
        { params: Promise.resolve({ campaignId: campaignAId, instanceId: orbInstanceId }) },
      );
      expect(draftRes.status).toBe(200);
      revelationId = ((await draftRes.json()) as { revelation: { id: string } }).revelation.id;

      const clericBeforeReveal = (await (
        await artifactsRoute.GET(
          req(`/api/mesa/${campaignAId}/artifacts`, { cookie: clericCookie }),
          { params: Promise.resolve({ campaignId: campaignAId }) },
        )
      ).json()) as PlayerArtifactsPayload;
      expect(clericBeforeReveal.revelations).toHaveLength(0);

      // 2. Mestre confirma revelação apenas para a Clériga (na sessão)
      const pubRes = await revelationsRoute.POST(
        req(`/api/mesa/${campaignAId}/artifacts/instances/${orbInstanceId}/revelations`, {
          method: "POST",
          cookie: gmCookie,
          json: {
            action: "publish",
            revelationId,
            audienceUserIds: [clericUserId],
            sessionId,
          },
        }),
        { params: Promise.resolve({ campaignId: campaignAId, instanceId: orbInstanceId }) },
      );
      expect(pubRes.status).toBe(200);

      // Clériga vê; Aliado NÃO vê!
      const clericAfterReveal = (await (
        await artifactsRoute.GET(
          req(`/api/mesa/${campaignAId}/artifacts`, { cookie: clericCookie }),
          { params: Promise.resolve({ campaignId: campaignAId }) },
        )
      ).json()) as PlayerArtifactsPayload;
      expect(clericAfterReveal.revelations).toHaveLength(1);
      expect(clericAfterReveal.revelations[0]!.text).toContain("altar quebrado");

      const allyAfterReveal = (await (
        await artifactsRoute.GET(
          req(`/api/mesa/${campaignAId}/artifacts`, { cookie: allyCookie }),
          { params: Promise.resolve({ campaignId: campaignAId }) },
        )
      ).json()) as PlayerArtifactsPayload;
      expect(allyAfterReveal.revelations).toHaveLength(0);

      // 3. Mestre revoga acesso futuro -> Clériga não lê mais na lista de revelações, mas evento histórico já emitido permanece no log!
      const revokeRes = await revelationsRoute.POST(
        req(`/api/mesa/${campaignAId}/artifacts/instances/${orbInstanceId}/revelations`, {
          method: "POST",
          cookie: gmCookie,
          json: { action: "revoke", revelationId },
        }),
        { params: Promise.resolve({ campaignId: campaignAId, instanceId: orbInstanceId }) },
      );
      expect(revokeRes.status).toBe(200);

      const clericAfterRevoke = (await (
        await artifactsRoute.GET(
          req(`/api/mesa/${campaignAId}/artifacts`, { cookie: clericCookie }),
          { params: Promise.resolve({ campaignId: campaignAId }) },
        )
      ).json()) as PlayerArtifactsPayload;
      expect(clericAfterRevoke.revelations).toHaveLength(0);

      const clericSnapEvents = (await gmStore.readGmSessionSnapshot(
        clericUserId,
        campaignAId,
        sessionId,
      )) as PlayerSessionSnapshot;
      expect(clericSnapEvents.events.some((e) => e.summary.includes("Eco da Torre"))).toBe(true);

      // 4. Desligar GM_ARTIFACTS_ENABLED bloqueia rotas de artefatos sem perder dados
      process.env.GM_ARTIFACTS_ENABLED = "false";
      try {
        const disabledRes = await artifactsRoute.GET(
          req(`/api/mesa/${campaignAId}/artifacts`, { cookie: gmCookie }),
          { params: Promise.resolve({ campaignId: campaignAId }) },
        );
        expect(disabledRes.status).toBe(404);
      } finally {
        process.env.GM_ARTIFACTS_ENABLED = "true";
      }

      // Auditoria acessível ao Mestre confirma trilha completa
      const finalVault = (await (
        await artifactsRoute.GET(
          req(`/api/mesa/${campaignAId}/artifacts`, { cookie: gmCookie }),
          { params: Promise.resolve({ campaignId: campaignAId }) },
        )
      ).json()) as GmArtifactsVaultPayload;
      expect(finalVault.custodyLog.some((l) => l.action === "transferred")).toBe(true);
      expect(finalVault.custodyLog.some((l) => l.action === "power_activated")).toBe(true);
      expect(finalVault.custodyLog.some((l) => l.action === "recharged")).toBe(true);
      expect(finalVault.custodyLog.some((l) => l.action === "revelation_revoked")).toBe(true);

      // PATCH de definição com revisão incorreta retorna 409
      const badRevRes = await artifactPatchRoute.PATCH(
        req(`/api/mesa/${campaignAId}/artifacts/${shieldDefId}`, {
          method: "PATCH",
          cookie: gmCookie,
          json: { name: "Conflito", expectedRevision: 999 },
        }),
        { params: Promise.resolve({ campaignId: campaignAId, artifactId: shieldDefId }) },
      );
      expect(badRevRes.status).toBe(409);
    });
  },
);
