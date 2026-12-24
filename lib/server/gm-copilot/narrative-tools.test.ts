import { describe, expect, it } from "vitest";
import {
  GM_COPILOT_OAUTH_SCOPES,
  GM_COPILOT_SCOPES,
  GM_COPILOT_SCOPE_DESCRIPTORS,
} from "@/lib/game/gm-copilot/scopes";
import {
  getCompendiumEntryInputSchema,
  getSoundCatalogInputSchema,
  searchCompendiumInputSchema,
} from "./compendium-tools";
import {
  chapterEditUrl,
  createChapterDraftInputSchema,
  createLocationDraftInputSchema,
  createNotePrivateInputSchema,
  createSceneDraftInputSchema,
  createSessionPlanDraftInputSchema,
  entryEditUrl,
  locationEditUrl,
  reviseChapterDraftInputSchema,
  reviseLocationDraftInputSchema,
  reviseNotePrivateInputSchema,
  reviseSceneDraftInputSchema,
  reviseSessionPlanDraftInputSchema,
  sceneEditUrl,
  sessionPlanEditUrl,
} from "./narrative-tools";

const CAMP_ID = "00000000-0000-4000-8000-000000000001";
const CHAP_ID = "00000000-0000-4000-8000-000000000002";
const LOC_ID = "00000000-0000-4000-8000-000000000003";
const SCENE_ID = "00000000-0000-4000-8000-000000000004";
const PLAN_ID = "00000000-0000-4000-8000-000000000005";
const ENTRY_ID = "00000000-0000-4000-8000-000000000006";

describe("Copiloto MCP (Fatia 2B) — Escopos, compêndio, invisibilidade e schemas estritos", () => {
  it("expõe campaign:narrative:read e campaign:narrative:draft no catálogo OAuth sem ampliar escopos antigos", () => {
    expect(GM_COPILOT_SCOPES).toContain("campaign:narrative:read");
    expect(GM_COPILOT_SCOPES).toContain("campaign:narrative:draft");
    expect(GM_COPILOT_OAUTH_SCOPES).toContain("campaign:narrative:read");
    expect(GM_COPILOT_OAUTH_SCOPES).toContain("campaign:narrative:draft");

    const readDesc = GM_COPILOT_SCOPE_DESCRIPTORS.find(
      (d) => d.scope === "campaign:narrative:read",
    );
    const draftDesc = GM_COPILOT_SCOPE_DESCRIPTORS.find(
      (d) => d.scope === "campaign:narrative:draft",
    );
    expect(readDesc?.readOnly).toBe(true);
    expect(draftDesc?.readOnly).toBe(false);
  });

  it("valida schemas estritos do Compêndio SRD e Catálogo de Sons", () => {
    expect(
      searchCompendiumInputSchema.safeParse({
        campaignId: CAMP_ID,
        query: "bola de fogo",
        kinds: ["spell"],
        spellLevel: 3,
      }).success,
    ).toBe(true);
    expect(
      searchCompendiumInputSchema.safeParse({
        campaignId: CAMP_ID,
        extraField: "nope",
      }).success,
    ).toBe(false);
    expect(
      getCompendiumEntryInputSchema.safeParse({
        campaignId: CAMP_ID,
        id: "fireball",
        kind: "spell",
      }).success,
    ).toBe(true);
    expect(
      getSoundCatalogInputSchema.safeParse({
        campaignId: CAMP_ID,
        category: "dungeon",
        layer: "perception",
      }).success,
    ).toBe(true);
  });

  it("rejeita campos de exposição/publicação em create/revise chapter draft", () => {
    const base = {
      campaignId: CAMP_ID,
      idempotencyKey: "chap-test-001",
      title: "A Cripta sob o Sino",
      objective: "Descobrir o selo quebrado",
      hooks: [{ id: "h1", text: "Sussurros sob o altar" }],
    };
    expect(createChapterDraftInputSchema.safeParse(base).success).toBe(true);

    for (const forbidden of [
      { visibility: "public" },
      { status: "in_progress" },
      { markAsCurrent: true },
      { archivedAt: "2026-12-24T00:00:00Z" },
      { hooks: [{ id: "h1", text: "Segredo", visibility: "public" }] },
    ]) {
      expect(createChapterDraftInputSchema.safeParse({ ...base, ...forbidden }).success).toBe(
        false,
      );
      expect(
        reviseChapterDraftInputSchema.safeParse({
          campaignId: CAMP_ID,
          chapterId: CHAP_ID,
          expectedRevision: 1,
          idempotencyKey: "chap-rev-001",
          ...forbidden,
        }).success,
      ).toBe(false);
    }
  });

  it("rejeita visibility em create/revise location draft", () => {
    const base = {
      campaignId: CAMP_ID,
      idempotencyKey: "loc-test-001",
      name: "Ponte das Cinzas",
      kind: "landmark" as const,
    };
    expect(createLocationDraftInputSchema.safeParse(base).success).toBe(true);

    for (const forbidden of [{ visibility: "public" }, { visibility: "gm-secret" }]) {
      expect(createLocationDraftInputSchema.safeParse({ ...base, ...forbidden }).success).toBe(
        false,
      );
      expect(
        reviseLocationDraftInputSchema.safeParse({
          campaignId: CAMP_ID,
          locationId: LOC_ID,
          expectedRevision: 1,
          idempotencyKey: "loc-rev-001",
          ...forbidden,
        }).success,
      ).toBe(false);
    }
  });

  it("rejeita visibility, status, revealed=true e trap hidden/triggered em create/revise scene draft", () => {
    const base = {
      campaignId: CAMP_ID,
      idempotencyKey: "scene-test-001",
      title: "Câmara do Sino Silencioso",
      clues: [{ id: "c1", title: "Marca de cinza", text: "Pegadas rumo ao altar" }],
      traps: [
        {
          id: "t1",
          name: "Laje basculante",
          cell: "4,5",
          trigger: "Pressão no degrau",
          detectionDc: 16,
          saveOrSkill: "Reflexos CD 15",
          damageOrEffect: "2d6 de queda",
        },
      ],
      cues: [{ id: "q1", label: "Abertura", kind: "read-aloud" as const, text: "O vento cessa." }],
    };
    expect(createSceneDraftInputSchema.safeParse(base).success).toBe(true);

    for (const forbidden of [
      { visibility: "public" },
      { status: "ready" },
      { status: "played" },
      { clues: [{ id: "c1", title: "Pista", text: "Texto", revealed: true }] },
      {
        traps: [
          {
            id: "t1",
            name: "Armadilha",
            trigger: "Passo",
            saveOrSkill: "Ref CD 14",
            damageOrEffect: "1d6",
            hidden: false,
          },
        ],
      },
      {
        traps: [
          {
            id: "t1",
            name: "Armadilha",
            trigger: "Passo",
            saveOrSkill: "Ref CD 14",
            damageOrEffect: "1d6",
            triggered: true,
          },
        ],
      },
    ]) {
      expect(createSceneDraftInputSchema.safeParse({ ...base, ...forbidden }).success).toBe(
        false,
      );
      expect(
        reviseSceneDraftInputSchema.safeParse({
          campaignId: CAMP_ID,
          sceneId: SCENE_ID,
          expectedRevision: 1,
          idempotencyKey: "scene-rev-001",
          ...forbidden,
        }).success,
      ).toBe(false);
    }
  });

  it("rejeita status e linkedSessionId em create/revise session plan draft", () => {
    const base = {
      campaignId: CAMP_ID,
      idempotencyKey: "plan-test-001",
      title: "Sessão 08 — Travessia do Sino",
      sceneIds: [SCENE_ID],
      objectives: ["Encontrar a passagem selada"],
    };
    expect(createSessionPlanDraftInputSchema.safeParse(base).success).toBe(true);

    for (const forbidden of [
      { status: "ready" },
      { status: "live" },
      { linkedSessionId: "00000000-0000-4000-8000-000000000099" },
    ]) {
      expect(createSessionPlanDraftInputSchema.safeParse({ ...base, ...forbidden }).success).toBe(
        false,
      );
      expect(
        reviseSessionPlanDraftInputSchema.safeParse({
          campaignId: CAMP_ID,
          planId: PLAN_ID,
          expectedRevision: 1,
          idempotencyKey: "plan-rev-001",
          ...forbidden,
        }).success,
      ).toBe(false);
    }
  });

  it("rejeita visibility, sourceFormat e kind=past_session em create/revise note private", () => {
    const base = {
      campaignId: CAMP_ID,
      idempotencyKey: "note-test-001",
      kind: "lore" as const,
      title: "Origem do Primeiro Sino",
      body: "Registros antigos da ordem.",
    };
    expect(createNotePrivateInputSchema.safeParse(base).success).toBe(true);

    for (const forbidden of [
      { visibility: "public" },
      { sourceFormat: "json" },
      { kind: "past_session" },
    ]) {
      expect(createNotePrivateInputSchema.safeParse({ ...base, ...forbidden }).success).toBe(
        false,
      );
      expect(
        reviseNotePrivateInputSchema.safeParse({
          campaignId: CAMP_ID,
          entryId: ENTRY_ID,
          expectedRevision: 1,
          idempotencyKey: "note-rev-001",
          ...forbidden,
        }).success,
      ).toBe(false);
    }
  });

  it("gera deep links internos corretos para todas as entidades narrativas", () => {
    expect(chapterEditUrl(CAMP_ID, CHAP_ID).editUrl).toBe(
      `/mesa/${CAMP_ID}?section=chapters&chapterId=${CHAP_ID}`,
    );
    expect(locationEditUrl(CAMP_ID, LOC_ID).editUrl).toBe(
      `/mesa/${CAMP_ID}?section=world&locationId=${LOC_ID}`,
    );
    expect(sceneEditUrl(CAMP_ID, SCENE_ID).editUrl).toBe(
      `/mesa/${CAMP_ID}?section=maps&view=scenes&sceneId=${SCENE_ID}`,
    );
    expect(sessionPlanEditUrl(CAMP_ID, PLAN_ID).editUrl).toBe(
      `/mesa/${CAMP_ID}?section=session-prep&planId=${PLAN_ID}`,
    );
    expect(entryEditUrl(CAMP_ID, ENTRY_ID).editUrl).toBe(
      `/mesa/${CAMP_ID}?section=journal&entryId=${ENTRY_ID}`,
    );
  });
});
