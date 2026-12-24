import { describe, expect, it } from "vitest";
import { SOUND_CATALOG } from "@/lib/audio/sound-catalog";
import {
  classifyProposalMeta,
  evaluateProposalStaleness,
  isEngineSessionCommand,
  mcpProposalPayloadSchema,
} from "@/lib/game/gm-copilot/proposals";
import {
  GM_COPILOT_OAUTH_SCOPES,
  GM_COPILOT_SCOPES,
} from "@/lib/game/gm-copilot/scopes";

describe("Fatia 3B — Propostas Assistidas (schemas, allowlist e staleness)", () => {
  const sampleAmbienceId =
    SOUND_CATALOG.find((s) => s.layer === "ambience")?.id ?? "loop-campfire";
  const sampleCueId =
    SOUND_CATALOG.find((s) => s.layer === "perception")?.id ?? "twig-snap";

  it("registra o escopo session:propose em GM_COPILOT_SCOPES e GM_COPILOT_OAUTH_SCOPES", () => {
    expect(GM_COPILOT_SCOPES).toContain("session:propose");
    expect(GM_COPILOT_OAUTH_SCOPES).toContain("session:propose");
  });

  it("aceita todos os 17 subtipos permitidos pela allowlist da Fatia 3B", () => {
    const validPayloads: unknown[] = [
      {
        type: "gm_read_aloud_card",
        heading: "Sussurro nas cinzas",
        text: "Uma brisa quente sopra da fenda central.",
      },
      {
        type: "gm_log_manual_effect",
        title: "Terreno instável",
        summary: "Pedras soltas exigem Equilíbrio CD 12.",
      },
      {
        type: "soundboard_set_loops",
        loops: [sampleAmbienceId],
        volume: 0.6,
      },
      {
        type: "soundboard_fire_cue",
        soundId: sampleCueId,
        fireMode: "perception",
        audience: { kind: "watch_only" },
        origin: { x: 4, y: 3 },
      },
      {
        type: "vision_configure",
        enabled: true,
        mode: "party",
        ambientLight: "dim",
      },
      {
        type: "vision_upsert_light",
        source: {
          id: "torch-1",
          label: "Tocha no altar",
          kind: "torch",
          anchor: { kind: "cell", position: { x: 5, y: 5 } },
          brightFeet: 20,
          dimFeet: 40,
          active: true,
        },
      },
      {
        type: "vision_remove_light",
        sourceId: "torch-1",
      },
      {
        type: "vision_gm_brush",
        action: "reveal",
        cells: [{ x: 2, y: 2 }],
      },
      {
        type: "vision_set_stealth",
        combatantId: "enemy-1",
        stealthed: true,
        hideTotal: 18,
      },
      {
        type: "gm_scene_clue_reveal",
        clueId: "clue-1",
        revealed: true,
      },
      {
        type: "gm_toggle_door",
        cell: "5,3",
        state: "open",
      },
      {
        type: "gm_scene_npc_action",
        npcTokenId: "npc-tok-1",
        action: "move",
        position: { x: 3, y: 4 },
      },
      {
        type: "gm_scene_trap_action",
        trapId: "trap-1",
        action: "reveal",
      },
      {
        type: "gm_scene_trap_action",
        trapId: "trap-1",
        action: "reset",
      },
      {
        type: "scene_load_planned",
        sceneId: "11111111-1111-4111-8111-111111111111",
      },
      {
        type: "roll_check",
        check: {
          mode: "skill",
          targetId: "hero-1",
          skillId: "spot",
          dc: 15,
          sourceLabel: "Runas ocultas",
        },
      },
      {
        type: "roll_check",
        check: {
          mode: "save",
          targetId: "hero-1",
          saveType: "ref",
          dc: 14,
          sourceLabel: "Laje que cede",
        },
      },
      {
        type: "roll_check",
        check: {
          mode: "dice",
          expr: "1d20+4",
          label: "Sorte do ambiente",
        },
      },
      {
        type: "gm_spawn_unit",
        label: "Batedor oculto",
        source: { kind: "srd", templateId: "wolf" },
        position: { x: 7, y: 6 },
        hidden: true,
      },
      {
        type: "gm_intervene",
        intervention: {
          kind: "reveal_unit",
          unitId: "u-hidden-1",
          reason: "Emboscada sai das sombras",
        },
      },
    ];

    for (const payload of validPayloads) {
      const parsed = mcpProposalPayloadSchema.safeParse(payload);
      expect(parsed.success, `Falhou para ${JSON.stringify(payload)}`).toBe(true);
    }
  });

  it("rejeita categoricamente comandos proibidos (combate, saque, encerrar sessão, armadilha trigger, failDamage e intervenção de HP)", () => {
    const forbidden: unknown[] = [
      { type: "start_encounter", revisionId: "11111111-1111-4111-8111-111111111111" },
      { type: "finish_encounter", outcome: "party_won" },
      { type: "close_session" },
      { type: "pause_session" },
      { type: "resume_session" },
      { type: "combat_action", action: { type: "end-turn", actorId: "a1" } },
      { type: "ai_step_action" },
      { type: "ai_play_unit_turn" },
      { type: "gm_grant_loot", heroId: "h1", goldGp: 500 },
      { type: "gm_identify_item", heroId: "h1", instanceId: "i1" },
      { type: "rest_party", mode: "full" },
      {
        type: "gm_scene_trap_action",
        trapId: "trap-1",
        action: "trigger",
      },
      {
        type: "roll_check",
        check: {
          mode: "save",
          targetId: "hero-1",
          saveType: "ref",
          dc: 15,
          sourceLabel: "Lança",
          failDamage: 12,
        },
      },
      {
        type: "gm_intervene",
        intervention: {
          kind: "adjust_hp",
          combatantId: "hero-1",
          delta: -10,
          reason: "Teste proibido",
        },
      },
      {
        type: "gm_intervene",
        intervention: {
          kind: "add_condition",
          combatantId: "hero-1",
          condition: "prone",
          reason: "Teste proibido",
        },
      },
      {
        type: "gm_intervene",
        intervention: {
          kind: "skip_turn",
          reason: "Teste proibido",
        },
      },
    ];

    for (const payload of forbidden) {
      const parsed = mcpProposalPayloadSchema.safeParse(payload);
      expect(parsed.success, `Deveria rejeitar ${JSON.stringify(payload)}`).toBe(false);
    }
  });

  it("classifica corretamente efeito público/privado, política de invalidação e cartão narrativo vs comando do motor", () => {
    const card = mcpProposalPayloadSchema.parse({
      type: "gm_read_aloud_card",
      heading: "Abertura",
      text: "O sino ressoa ao longe.",
    });
    expect(isEngineSessionCommand(card)).toBe(false);
    const cardMeta = classifyProposalMeta(card);
    expect(cardMeta.kind).toBe("read_aloud_card");
    expect(cardMeta.publicEffect).toBe(false);
    expect(cardMeta.invalidationPolicy).toBe("soft_warn");

    const secretNote = mcpProposalPayloadSchema.parse({
      type: "gm_log_manual_effect",
      title: "Nota",
      summary: "Anotação secreta do mestre.",
    });
    expect(isEngineSessionCommand(secretNote)).toBe(true);
    expect(classifyProposalMeta(secretNote).publicEffect).toBe(false);

    const clue = mcpProposalPayloadSchema.parse({
      type: "gm_scene_clue_reveal",
      clueId: "c1",
      revealed: true,
    });
    expect(classifyProposalMeta(clue).invalidationPolicy).toBe("strict_revision");
    expect(classifyProposalMeta(clue).publicEffect).toBe(true);
  });

  it("avalia staleness corretamente para strict_revision, phase_only, soft_warn, sessão fechada e expiração", () => {
    const now = Date.now();
    const future = new Date(now + 10 * 60 * 1000);
    const past = new Date(now - 1000);

    expect(
      evaluateProposalStaleness({
        status: "pending",
        baseRevision: 5,
        basePhase: "scene",
        invalidationPolicy: "strict_revision",
        expiresAt: future,
        currentRevision: 5,
        currentPhase: "scene",
        nowMs: now,
      }).staleness,
    ).toBe("fresh");

    expect(
      evaluateProposalStaleness({
        status: "pending",
        baseRevision: 5,
        basePhase: "scene",
        invalidationPolicy: "strict_revision",
        expiresAt: future,
        currentRevision: 6,
        currentPhase: "scene",
        nowMs: now,
      }).staleness,
    ).toBe("stale_blocked");

    expect(
      evaluateProposalStaleness({
        status: "pending",
        baseRevision: 5,
        basePhase: "scene",
        invalidationPolicy: "phase_only",
        expiresAt: future,
        currentRevision: 6,
        currentPhase: "scene",
        nowMs: now,
      }).staleness,
    ).toBe("soft_warn");

    expect(
      evaluateProposalStaleness({
        status: "pending",
        baseRevision: 5,
        basePhase: "scene",
        invalidationPolicy: "phase_only",
        expiresAt: future,
        currentRevision: 6,
        currentPhase: "combat",
        nowMs: now,
      }).staleness,
    ).toBe("stale_blocked");

    expect(
      evaluateProposalStaleness({
        status: "pending",
        baseRevision: 5,
        basePhase: "scene",
        invalidationPolicy: "soft_warn",
        expiresAt: future,
        currentRevision: 8,
        currentPhase: "combat",
        nowMs: now,
      }).staleness,
    ).toBe("soft_warn");

    expect(
      evaluateProposalStaleness({
        status: "pending",
        baseRevision: 5,
        basePhase: "scene",
        invalidationPolicy: "soft_warn",
        expiresAt: future,
        currentRevision: 8,
        currentPhase: "closed",
        nowMs: now,
      }).staleness,
    ).toBe("stale_blocked");

    expect(
      evaluateProposalStaleness({
        status: "pending",
        baseRevision: 5,
        basePhase: "scene",
        invalidationPolicy: "soft_warn",
        expiresAt: past,
        currentRevision: 5,
        currentPhase: "scene",
        nowMs: now,
      }).staleness,
    ).toBe("expired");
  });
});
