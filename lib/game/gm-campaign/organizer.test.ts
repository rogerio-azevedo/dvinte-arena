import { describe, expect, it } from "vitest";
import {
  buildManualImportPreview,
  computeEntryContentHash,
  manualImportCommitInputSchema,
} from "./import";
import {
  npcPatchSchema,
  projectChapterForViewer,
  projectEntryForViewer,
  projectLocationForViewer,
  projectNpcForViewer,
  projectProfileForViewer,
  projectRosterHeroForViewer,
  type GmCampaignEntry,
  type GmCampaignProfile,
  type GmChapter,
  type GmLocation,
  type GmNpc,
  type GmRosterHero,
} from "./organizer";

describe("Onda B · Organizador de Campanha (projeção anti-vazamento)", () => {
  const now = "2026-12-23T18:00:00.000Z";

  it("nunca vaza premissa privada, notas secretas, ramificações, segredos de NPC ou itens arquivados para jogadores", () => {
    const profile: GmCampaignProfile = {
      campaignId: "camp-1",
      mode: "resumed",
      worldName: "Terras Cinzentas",
      premisePrivate: "SEGREDO_PREMISSA_PRIMEIRO_DEUS",
      rulesVariant: "D&D 3.5 SRD",
      progressionMethod: "milestone",
      startingLevel: 5,
      currentChapterId: "ch-3",
      currentWhereWeAre: "Diante do Santuário Partido",
      nextSessionNote: "Após 10/01/2027",
      narrativePending: [
        { id: "h1", text: "GANCHO_PUBLICO", resolved: false, visibility: "public" },
        { id: "h2", text: "GANCHO_SECRETO_GM", resolved: false, visibility: "gm-secret" },
      ],
      revision: 2,
      updatedAt: now,
    };

    const playerProfile = projectProfileForViewer(profile, "player");
    expect(JSON.stringify(playerProfile)).not.toContain("SEGREDO_PREMISSA_PRIMEIRO_DEUS");
    expect(JSON.stringify(playerProfile)).not.toContain("GANCHO_SECRETO_GM");
    expect(playerProfile.narrativePending.map((h) => h.text)).toEqual(["GANCHO_PUBLICO"]);

    const publicChapter: GmChapter = {
      id: "ch-3",
      campaignId: "camp-1",
      chapterNumber: 3,
      sortOrder: 2,
      title: "O Santuário das Cinzas",
      status: "in_progress",
      visibility: "public",
      objective: "Investigar o selo quebrado",
      publicNotes: "As chamas frias ainda ardem.",
      privateNotes: "SEGREDO_CAPITULO_999",
      approxDateLabel: "Sessão 7",
      recap: "O grupo chegou à entrada.",
      completedObjectives: ["Cruzar o vale"],
      branches: [{ id: "b1", label: "RAMO_SECRETO_TRAICAO" }],
      hooks: [
        { id: "hk1", text: "PISTA_PUBLICA", resolved: false, visibility: "public" },
        { id: "hk2", text: "ARMADILHA_SECRETA", resolved: false, visibility: "gm-secret" },
      ],
      linkedEncounterIds: ["11111111-1111-4111-8111-111111111111"],
      isCurrent: true,
      revision: 1,
      archivedAt: null,
      createdAt: now,
      updatedAt: now,
    };

    const secretChapter: GmChapter = { ...publicChapter, id: "ch-4", visibility: "gm-secret" };
    expect(projectChapterForViewer(secretChapter, "player")).toBeNull();

    const playerChapter = projectChapterForViewer(publicChapter, "player")!;
    const chJson = JSON.stringify(playerChapter);
    expect(chJson).not.toContain("SEGREDO_CAPITULO_999");
    expect(chJson).not.toContain("RAMO_SECRETO_TRAICAO");
    expect(chJson).not.toContain("ARMADILHA_SECRETA");
    expect(chJson).not.toContain("11111111-1111-4111-8111-111111111111");
    expect(playerChapter.hooks.map((h) => h.text)).toEqual(["PISTA_PUBLICA"]);

    const loc: GmLocation = {
      id: "loc-1",
      campaignId: "camp-1",
      parentLocationId: null,
      name: "Cidadela de Cinza",
      kind: "settlement",
      visibility: "public",
      publicDescription: "Muralhas escurecidas.",
      privateNotes: "PASSAGEM_SECRETA_NORTE",
      tags: ["cidade"],
      revision: 1,
      archivedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    expect(JSON.stringify(projectLocationForViewer(loc, "player"))).not.toContain(
      "PASSAGEM_SECRETA_NORTE",
    );
    expect(
      projectLocationForViewer({ ...loc, visibility: "gm-secret" }, "player"),
    ).toBeNull();

    const npc: GmNpc = {
      id: "npc-1",
      campaignId: "camp-1",
      locationId: "loc-1",
      creatureId: "22222222-2222-4222-8222-222222222222",
      name: "Irmã Calista",
      titleRole: "Guardiã",
      portraitTokenId: "cleric-female",
      portraitAssetId: "99999999-9999-4999-8999-999999999999",
      portraitUrl: "/api/mesa/camp-1/assets/99999999-9999-4999-8999-999999999999/file",
      portraitThumbUrl:
        "/api/mesa/camp-1/assets/99999999-9999-4999-8999-999999999999/file?variant=thumb",
      faction: "Ordem da Cinza",
      attitude: "friendly",
      status: "alive",
      visibility: "public",
      publicDescription: "Veste manto cinzento.",
      secrets: "TRAIDORA_DO_CONSELHO",
      goals: "ROUBAR_A_CHAVE",
      inventoryNotes: "ADAGA_ENVENENADA",
      tags: ["conselho", "sigilo"],
      revision: 1,
      archivedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    const playerNpc = projectNpcForViewer(npc, "player")!;
    const npcJson = JSON.stringify(playerNpc);
    expect(npcJson).not.toContain("TRAIDORA_DO_CONSELHO");
    expect(npcJson).not.toContain("ROUBAR_A_CHAVE");
    expect(npcJson).not.toContain("ADAGA_ENVENENADA");
    expect(npcJson).not.toContain("Ordem da Cinza");
    expect(npcJson).not.toContain("cleric-female");
    expect(npcJson).not.toContain("sigilo");
    expect(playerNpc.creatureId).toBeNull();
    expect(playerNpc.faction).toBe("");
    expect(playerNpc.attitude).toBe("unknown");
    expect(playerNpc.status).toBe("unknown");
    expect(playerNpc.tags).toEqual([]);
    expect(playerNpc.portraitAssetId).toBe("99999999-9999-4999-8999-999999999999");
    expect(projectNpcForViewer({ ...npc, visibility: "gm-secret" }, "player")).toBeNull();

    // PATCH parcial nunca deve sobrescrever campos não enviados com defaults do Zod v4
    const partialPatch = npcPatchSchema.parse({
      portraitAssetId: "99999999-9999-4999-8999-999999999999",
      expectedRevision: 2,
    });
    expect(partialPatch.publicDescription).toBeUndefined();
    expect(partialPatch.titleRole).toBeUndefined();
    expect(partialPatch.faction).toBeUndefined();
    expect(partialPatch.attitude).toBeUndefined();
    expect(partialPatch.status).toBeUndefined();
    expect(partialPatch.visibility).toBeUndefined();
    expect(partialPatch.tags).toBeUndefined();

    const entry: GmCampaignEntry = {
      id: "ent-1",
      campaignId: "camp-1",
      chapterId: "ch-3",
      kind: "handout",
      title: "Prólogo",
      approxDateLabel: "Início",
      visibility: "public",
      body: "Texto visível aos jogadores.",
      privateNotes: "NOTA_OCULTA_MESTRE",
      sourceFormat: "markdown",
      tags: [],
      contentHash: computeEntryContentHash("Prólogo", "Texto visível aos jogadores."),
      revision: 1,
      archivedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    expect(JSON.stringify(projectEntryForViewer(entry, "player"))).not.toContain(
      "NOTA_OCULTA_MESTRE",
    );
    expect(
      projectEntryForViewer({ ...entry, visibility: "gm-secret" }, "player"),
    ).toBeNull();
    expect(projectEntryForViewer({ ...entry, archivedAt: now }, "player")).toBeNull();

    const roster: GmRosterHero = {
      id: "ros-1",
      campaignId: "camp-1",
      name: "Kael",
      playerLabel: "João",
      raceId: "human",
      classId: "fighter",
      level: 5,
      build: {
        id: "ros-1",
        name: "Kael",
        raceId: "human",
        classId: "fighter",
        level: 5,
        alignment: "NB",
        baseScores: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 },
        skillRanks: {},
        feats: [],
        weaponId: "longsword",
        armorId: null,
        shieldId: null,
        spells: [],
        xp: 0,
      },
      vitals: { currentHp: 42, maxHpSnapshot: 42, conditions: [], updatedAt: now },
      publicSummary: "Veterano do cerco",
      privateNotes: "MALDICAO_SECRETA_DE_KAEL",
      claimedByUserId: null,
      linkedHeroId: null,
      revision: 1,
      archivedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    expect(JSON.stringify(projectRosterHeroForViewer(roster, "player"))).not.toContain(
      "MALDICAO_SECRETA_DE_KAEL",
    );
    expect(projectRosterHeroForViewer({ ...roster, archivedAt: now }, "player")).toBeNull();
  });
});

describe("Onda B · Importação manual e deduplicação assistida (sem LLM)", () => {
  it("importa Markdown da campanha em andamento (Capítulos 1-2 concluídos, 3 atual, Prólogo, NPCs, Locais e Ganchos) e detecta duplicatas", () => {
    const markdown = `
## Prólogo
As cinzas do Primeiro Deus cobriram o vale há três gerações.

## Capítulo 1 - A Queda do Sino [concluído]
O grupo escapou da vigília e salvou o mapa antigo.

## Capítulo 2 - Travessia do Pântano [concluído]
Negociaram passagem com os barqueiros sem combate.

## Capítulo 3 - Santuário das Cinzas [atual]
Diante dos portões rachados do templo esquecido.

## NPCs
- Irmã Calista — Guardiã sobrevivente da Ordem da Cinza
- Barqueiro Corvo — Guia reservado do pântano

## Locais
- Santuário das Cinzas — Ruína subterrânea sobre a falha vulcânica

## Ganchos
- Descobrir quem rompeu o primeiro selo
`;

    const firstPreview = buildManualImportPreview({
      format: "markdown",
      rawText: markdown,
      filename: "cinzas-primeiro-deus.md",
      defaultVisibility: "gm-secret",
      existing: { chapters: [], locations: [], npcs: [], entries: [], roster: [] },
    });

    expect(firstPreview.chapters).toHaveLength(3);
    expect(firstPreview.chapters[0]!.payload.chapterNumber).toBe(1);
    expect(firstPreview.chapters[0]!.payload.status).toBe("completed");
    expect(firstPreview.chapters[1]!.payload.status).toBe("completed");
    expect(firstPreview.chapters[2]!.payload.chapterNumber).toBe(3);
    expect(firstPreview.chapters[2]!.payload.status).toBe("in_progress");
    expect(firstPreview.chapters[2]!.payload.markAsCurrent).toBe(true);
    expect(firstPreview.chapters.every((c) => c.duplicateStatus === "new")).toBe(true);

    expect(firstPreview.entries).toHaveLength(1);
    expect(firstPreview.entries[0]!.payload.kind).toBe("prologue");
    expect(firstPreview.npcs).toHaveLength(2);
    expect(firstPreview.locations).toHaveLength(1);
    expect(firstPreview.hooks).toHaveLength(1);

    // Segunda passagem detecta duplicatas exatas e sugere "skip" automaticamente
    const secondPreview = buildManualImportPreview({
      format: "markdown",
      rawText: markdown,
      defaultVisibility: "gm-secret",
      existing: {
        chapters: [
          { id: "11111111-1111-4111-8111-111111111111", title: "A Queda do Sino", chapterNumber: 1 },
        ],
        locations: [
          { id: "22222222-2222-4222-8222-222222222222", name: "Santuário das Cinzas" },
        ],
        npcs: [
          { id: "33333333-3333-4333-8333-333333333333", name: "Irmã Calista" },
        ],
        entries: [
          {
            id: "44444444-4444-4444-8444-444444444444",
            title: "Prólogo",
            contentHash: firstPreview.entries[0]!.contentHash,
          },
        ],
        roster: [],
      },
    });

    expect(secondPreview.chapters[0]!.duplicateStatus).toBe("exact_duplicate");
    expect(secondPreview.chapters[0]!.resolution).toBe("skip");
    expect(secondPreview.npcs[0]!.duplicateStatus).toBe("exact_duplicate");
    expect(secondPreview.npcs[0]!.resolution).toBe("skip");
    expect(secondPreview.npcs[1]!.duplicateStatus).toBe("new");
    expect(secondPreview.locations[0]!.duplicateStatus).toBe("exact_duplicate");
    expect(secondPreview.entries[0]!.duplicateStatus).toBe("exact_duplicate");
  });

  it("valida pacote JSON em lote e payload de commit idempotente", () => {
    const bundleJson = JSON.stringify({
      schemaVersion: 1,
      profile: {
        mode: "resumed",
        worldName: "Terras Cinzentas",
        startingLevel: 5,
      },
      chapters: [
        { chapterNumber: 1, title: "Prólogo Concluído", status: "completed", visibility: "public" },
      ],
      roster: [
        { name: "Lyra", playerLabel: "Ana", raceId: "elf", classId: "rogue", level: 5 },
      ],
    });

    const preview = buildManualImportPreview({
      format: "json",
      rawText: bundleJson,
      existing: { chapters: [], locations: [], npcs: [], entries: [], roster: [] },
    });
    expect(preview.profilePatch?.mode).toBe("resumed");
    expect(preview.roster).toHaveLength(1);
    expect(preview.roster[0]!.payload.level).toBe(5);

    const commitValid = manualImportCommitInputSchema.safeParse({
      mode: "commit",
      idempotencyKey: "imp_fixture_01",
      profilePatch: preview.profilePatch,
      hooks: preview.hooks,
      chapters: preview.chapters.map((c) => ({ resolution: c.resolution, payload: c.payload })),
      locations: [],
      npcs: [],
      entries: [],
      roster: preview.roster.map((r) => ({ resolution: r.resolution, payload: r.payload })),
    });
    expect(commitValid.success).toBe(true);
  });
});
