import { describe, expect, it } from "vitest";
import {
  projectRecapForPlayer,
  projectSceneForPlayer,
  sceneCreateSchema,
  sessionPlanCreateSchema,
  sessionRecapCreateSchema,
  sessionSettlementCreateSchema,
  type GmScene,
  type GmSessionRecap,
} from "./prep";

describe("Onda D1 · Cenas, Sessões Planejadas, Recaps Versionados e Settlements", () => {
  it("projeta cena para jogador removendo notas privadas, pistas não reveladas e armadilhas ocultas", () => {
    const secretScene: GmScene = {
      id: "sc-1",
      campaignId: "camp-1",
      chapterId: null,
      locationId: null,
      title: "Câmara do Selo",
      kind: "exploration",
      sortOrder: 0,
      status: "ready",
      visibility: "gm-secret",
      mapRef: { kind: "blank", mode: "grid", width: 16, height: 12 },
      linkedEncounterId: null,
      npcIds: [],
      publicDescription: "Uma câmara de pedra fria.",
      gmNotes: "SEGREDO_MESTRE_NAO_VAZAR",
      clues: [],
      traps: [],
      cues: [],
      revision: 1,
      archivedAt: null,
      updatedAt: "2026-12-23T19:00:00.000Z",
    };
    expect(projectSceneForPlayer(secretScene)).toBeNull();

    const publicScene: GmScene = {
      ...secretScene,
      visibility: "public",
      clues: [
        { id: "c1", title: "Pista pública", text: "Marcas de cinza", revealed: true },
        { id: "c2", title: "PISTA_OCULTA", text: "SEGREDO_PISTA", revealed: false },
      ],
      traps: [
        {
          id: "t1",
          name: "ARMADILHA_OCULTA",
          cell: "4,5",
          trigger: "Placa de pressão",
          detectionDc: 18,
          saveOrSkill: "Reflexos CD 15",
          damageOrEffect: "2d6",
          hidden: true,
          triggered: false,
          notes: "NOTA_ARMADILHA",
        },
        {
          id: "t2",
          name: "Fosso Descoberto",
          cell: "6,5",
          trigger: "Queda",
          detectionDc: 12,
          saveOrSkill: "Reflexos CD 12",
          damageOrEffect: "1d6",
          hidden: false,
          triggered: true,
        },
      ],
      cues: [{ id: "q1", label: "CUE_SECRETA", kind: "cue", text: "Texto só do mestre" }],
    };

    const projected = projectSceneForPlayer(publicScene);
    expect(projected).not.toBeNull();
    const raw = JSON.stringify(projected);
    expect(raw).not.toContain("SEGREDO_MESTRE_NAO_VAZAR");
    expect(raw).not.toContain("PISTA_OCULTA");
    expect(raw).not.toContain("SEGREDO_PISTA");
    expect(raw).not.toContain("ARMADILHA_OCULTA");
    expect(raw).not.toContain("NOTA_ARMADILHA");
    expect(raw).not.toContain("CUE_SECRETA");
    expect(projected!.clues.map((c) => c.id)).toEqual(["c1"]);
    expect(projected!.traps.map((t) => t.id)).toEqual(["t2"]);
  });

  it("projeta recap versionado ocultando gmNotes do jogador", () => {
    const recap: GmSessionRecap = {
      id: "r1",
      campaignId: "camp-1",
      sessionId: "sess-1",
      version: 2,
      summaryPublic: "O grupo selou a fenda em segurança.",
      gmNotes: "VILOES_ESCONDIDOS_PROXIMA_SESSAO",
      decisions: ["Pouparam o guarda"],
      worldChanges: ["Ponte norte caiu"],
      nextSessionHook: "Seguir para o Santuário após 10/01/2027",
      chapterId: null,
      createdAt: "2026-12-23T20:00:00.000Z",
    };

    const view = projectRecapForPlayer(recap);
    expect(JSON.stringify(view)).not.toContain("VILOES_ESCONDIDOS_PROXIMA_SESSAO");
    expect(view.version).toBe(2);
    expect(view.summaryPublic).toBe("O grupo selou a fenda em segurança.");
  });

  it("valida schemas de criação de cena, plano de sessão, recap e settlement idempotente", () => {
    const scene = sceneCreateSchema.parse({
      title: "Ponte das Cinzas",
      kind: "combat",
      traps: [
        {
          id: "t1",
          name: "Lâmina",
          cell: "3,4",
          trigger: "Pisar",
          detectionDc: 15,
          saveOrSkill: "Reflexos CD 14",
          damageOrEffect: "1d6",
        },
      ],
    });
    expect(scene.mapRef.kind).toBe("blank");

    const plan = sessionPlanCreateSchema.parse({
      title: "Sessão 08 · O Retorno",
      scheduledForLabel: "Após 10/01/2027",
      proposedRewards: { xpEach: 400, goldGpEach: 150, items: ["Chave Rúnica"] },
    });
    expect(plan.status).toBe("draft");

    const recap = sessionRecapCreateSchema.parse({
      summaryPublic: "Resumo oficial da mesa.",
      markChapterStatus: "completed",
    });
    expect(recap.markChapterStatus).toBe("completed");

    const settlement = sessionSettlementCreateSchema.parse({
      settlementKey: "sess-08-recompensa-final",
      xpEach: 400,
      goldGpEach: 150,
    });
    expect(settlement.settlementKey).toBe("sess-08-recompensa-final");
  });
});
