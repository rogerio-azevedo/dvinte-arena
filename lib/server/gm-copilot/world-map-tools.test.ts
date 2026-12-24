import { describe, expect, it } from "vitest";
import {
  GM_COPILOT_OAUTH_SCOPES,
  GM_COPILOT_SCOPES,
  GM_COPILOT_SCOPE_DESCRIPTORS,
} from "@/lib/game/gm-copilot/scopes";
import {
  createWorldMapJourneyDraftInputSchema,
  createWorldMapPinDraftInputSchema,
  createWorldMapRouteDraftInputSchema,
  reviseWorldMapJourneyDraftInputSchema,
  reviseWorldMapPinDraftInputSchema,
  reviseWorldMapRouteDraftInputSchema,
  worldMapEditUrl,
} from "./world-map-tools";

const CAMP_ID = "00000000-0000-4000-8000-000000000001";
const WM_ID = "00000000-0000-4000-8000-000000000002";
const PIN_ID = "00000000-0000-4000-8000-000000000003";
const ROUTE_ID = "00000000-0000-4000-8000-000000000004";
const EVENT_ID = "00000000-0000-4000-8000-000000000005";

describe("Atlas MCP (Fatia 3) — Contratos de escopo, invisibilidade e schemas estritos", () => {
  it("expõe escopos dedicados campaign:world:read e campaign:world:draft no catálogo OAuth", () => {
    expect(GM_COPILOT_SCOPES).toContain("campaign:world:read");
    expect(GM_COPILOT_SCOPES).toContain("campaign:world:draft");
    expect(GM_COPILOT_OAUTH_SCOPES).toContain("campaign:world:read");
    expect(GM_COPILOT_OAUTH_SCOPES).toContain("campaign:world:draft");

    const readDesc = GM_COPILOT_SCOPE_DESCRIPTORS.find((d) => d.scope === "campaign:world:read");
    const draftDesc = GM_COPILOT_SCOPE_DESCRIPTORS.find((d) => d.scope === "campaign:world:draft");
    expect(readDesc?.readOnly).toBe(true);
    expect(draftDesc?.readOnly).toBe(false);
  });

  it("rejeita campos de visibilidade/publicação em create/revise pin draft", () => {
    const baseCreate = {
      campaignId: CAMP_ID,
      worldMapId: WM_ID,
      idempotencyKey: "pin-test-001",
      x: 0.42,
      y: 0.58,
      labelOverride: "Ruína Oculta",
    };
    const valid = createWorldMapPinDraftInputSchema.safeParse(baseCreate);
    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(valid.data.anchorStatus).toBe("needs-review");
    }

    for (const forbidden of [
      { visibility: "public" },
      { revealScope: "party" },
      { revealedToUserIds: ["u1"] },
      { linkedMapVisibleToPlayers: true },
      { explorationStatus: "discovered" },
    ]) {
      expect(
        createWorldMapPinDraftInputSchema.safeParse({ ...baseCreate, ...forbidden }).success,
      ).toBe(false);
      expect(
        reviseWorldMapPinDraftInputSchema.safeParse({
          campaignId: CAMP_ID,
          pinId: PIN_ID,
          expectedRevision: 1,
          idempotencyKey: "pin-rev-001",
          ...forbidden,
        }).success,
      ).toBe(false);
    }

    // createLocation inline também não aceita visibility
    expect(
      createWorldMapPinDraftInputSchema.safeParse({
        ...baseCreate,
        createLocation: {
          name: "Gruta Secreta",
          visibility: "public",
        },
      }).success,
    ).toBe(false);
  });

  it("rejeita campos de visibilidade/ativação em create/revise route draft", () => {
    const baseRoute = {
      campaignId: CAMP_ID,
      worldMapId: WM_ID,
      idempotencyKey: "route-test-001",
      name: "Atalho de Neruun",
      waypoints: [
        { x: 0.2, y: 0.3 },
        { x: 0.5, y: 0.6 },
      ],
      durationDays: 3,
      travelType: "trail" as const,
      privateHazards: "Emboscada no passo da névoa",
    };
    expect(createWorldMapRouteDraftInputSchema.safeParse(baseRoute).success).toBe(true);

    for (const forbidden of [
      { visibility: "public" },
      { revealScope: "public" },
      { status: "active" },
      { status: "planned" },
      { isCurrentRoute: true },
    ]) {
      expect(
        createWorldMapRouteDraftInputSchema.safeParse({ ...baseRoute, ...forbidden }).success,
      ).toBe(false);
      expect(
        reviseWorldMapRouteDraftInputSchema.safeParse({
          campaignId: CAMP_ID,
          routeId: ROUTE_ID,
          expectedRevision: 1,
          idempotencyKey: "route-rev-001",
          ...forbidden,
        }).success,
      ).toBe(false);
    }
  });

  it("aceita apenas camp, encounter, event e note em journey draft e rejeita visibilidade/histórico forjado", () => {
    for (const allowedKind of ["camp", "encounter", "event", "note"] as const) {
      expect(
        createWorldMapJourneyDraftInputSchema.safeParse({
          campaignId: CAMP_ID,
          worldMapId: WM_ID,
          idempotencyKey: `ev-${allowedKind}-001`,
          kind: allowedKind,
          title: `Registro ${allowedKind}`,
          x: 0.33,
          y: 0.44,
        }).success,
      ).toBe(true);
    }

    for (const forbiddenKind of ["departure", "arrival", "discovery", "party_move"]) {
      expect(
        createWorldMapJourneyDraftInputSchema.safeParse({
          campaignId: CAMP_ID,
          worldMapId: WM_ID,
          idempotencyKey: "ev-forged-001",
          kind: forbiddenKind,
          title: "Histórico forjado",
        }).success,
      ).toBe(false);
    }

    for (const forbidden of [{ visibility: "public" }, { revealScope: "party" }]) {
      expect(
        createWorldMapJourneyDraftInputSchema.safeParse({
          campaignId: CAMP_ID,
          worldMapId: WM_ID,
          idempotencyKey: "ev-vis-001",
          kind: "camp",
          title: "Acampamento",
          ...forbidden,
        }).success,
      ).toBe(false);
      expect(
        reviseWorldMapJourneyDraftInputSchema.safeParse({
          campaignId: CAMP_ID,
          eventId: EVENT_ID,
          expectedRevision: 1,
          idempotencyKey: "ev-rev-001",
          ...forbidden,
        }).success,
      ).toBe(false);
    }
  });

  it("gera deep links internos corretos para pin, rota e evento no Atlas", () => {
    expect(worldMapEditUrl(CAMP_ID, { worldMapId: WM_ID, pinId: PIN_ID }).editUrl).toBe(
      `/mesa/${CAMP_ID}/mundo?worldMapId=${WM_ID}&pin=${PIN_ID}`,
    );
    expect(worldMapEditUrl(CAMP_ID, { worldMapId: WM_ID, routeId: ROUTE_ID }).editUrl).toBe(
      `/mesa/${CAMP_ID}/mundo?worldMapId=${WM_ID}&route=${ROUTE_ID}`,
    );
    expect(worldMapEditUrl(CAMP_ID, { worldMapId: WM_ID, eventId: EVENT_ID }).editUrl).toBe(
      `/mesa/${CAMP_ID}/mundo?worldMapId=${WM_ID}&event=${EVENT_ID}`,
    );
  });
});
