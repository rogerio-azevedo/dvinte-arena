import { z } from "zod";
import { SOUND_CATALOG } from "@/lib/audio/sound-catalog";
import type {
  GmCopilotProposalInvalidationPolicy,
  GmCopilotProposalKind,
  GmCopilotProposalStatus,
} from "@/lib/db/schema/gm-copilot";
import type {
  GmSessionCommand,
  GmSessionPhase,
  GmSessionSnapshot,
} from "@/lib/game/gm-campaign/types";

const positionStrictSchema = z
  .object({
    x: z.number().int().min(0).max(40),
    y: z.number().int().min(0).max(40),
  })
  .strict();

const cueAudienceStrictSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("watch_only") }).strict(),
  z.object({ kind: z.literal("awake_only") }).strict(),
  z.object({ kind: z.literal("all") }).strict(),
  z
    .object({
      kind: z.literal("specific_heroes"),
      heroIds: z.array(z.string().min(1).max(80)).min(1).max(8),
    })
    .strict(),
  z
    .object({
      kind: z.literal("within_radius"),
      radiusCells: z.number().min(1).max(30),
    })
    .strict(),
]);

const lightSourceStrictSchema = z
  .object({
    id: z.string().trim().min(1).max(80),
    label: z.string().trim().min(1).max(80),
    kind: z.enum([
      "campfire",
      "bonfire",
      "torch",
      "lantern-hooded",
      "lantern-bullseye",
      "sunrod",
      "brazier",
      "spell-light",
      "spell-daylight",
      "custom",
    ]),
    anchor: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("cell"), position: positionStrictSchema }).strict(),
      z
        .object({
          kind: z.literal("actor"),
          actorId: z.string().min(1).max(80),
        })
        .strict(),
    ]),
    brightFeet: z.number().int().min(0).max(240),
    dimFeet: z.number().int().min(0).max(480),
    active: z.boolean(),
    polarity: z.enum(["light", "darkness"]).optional(),
    colorHex: z.number().int().min(0).max(0xffffff).optional(),
    cone: z
      .object({
        facingDeg: z.number().min(-360).max(360),
        halfAngleDeg: z.number().min(5).max(180),
      })
      .strict()
      .optional(),
  })
  .strict();

/**
 * Allowlist estrita de ações que o Copiloto pode PROPOR (Fatia 3B).
 * - Proíbe explicitamente: start_encounter, finish_encounter, close_session,
 *   pause_session, resume_session, combat_action, ai_step_action, ai_play_unit_turn,
 *   gm_grant_loot, gm_identify_item, rest_party, gm_scene_trap_action(trigger),
 *   roll_check(failDamage) e gm_intervene fora de reveal_unit.
 */
export const mcpProposalPayloadSchema = z.discriminatedUnion("type", [
  z
    .object({
      type: z.literal("gm_read_aloud_card"),
      heading: z.string().trim().min(2).max(120),
      text: z.string().trim().min(2).max(2000),
      tone: z.enum(["narrative", "dialogue", "whisper", "warning"]).default("narrative"),
    })
    .strict(),
  z
    .object({
      type: z.literal("gm_log_manual_effect"),
      compendiumId: z.string().trim().min(1).max(120).optional(),
      title: z.string().trim().min(2).max(100),
      summary: z.string().trim().min(2).max(500),
      rollExpr: z
        .string()
        .trim()
        .regex(/^\d{1,2}d\d{1,3}([+-]\d{1,3})?$/i)
        .optional(),
      visibility: z.enum(["public", "gm-secret"]).default("gm-secret"),
    })
    .strict(),
  z
    .object({
      type: z.literal("soundboard_set_loops"),
      loops: z.array(z.string().min(1).max(60)).max(6),
      volume: z.number().min(0).max(1).optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal("soundboard_fire_cue"),
      soundId: z.string().min(1).max(80),
      fireMode: z.enum(["perception", "atmosphere"]).default("perception"),
      audience: cueAudienceStrictSchema.optional(),
      origin: positionStrictSchema.optional(),
      dcOverride: z.number().int().min(1).max(40).optional(),
      opacityOverride: z.number().min(0.06).max(0.45).optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal("vision_configure"),
      enabled: z.boolean().optional(),
      mode: z.enum(["off", "party", "individual"]).optional(),
      ambientLight: z.enum(["bright", "dim", "darkness"]).optional(),
      enforceConcealment: z.boolean().optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal("vision_upsert_light"),
      source: lightSourceStrictSchema,
    })
    .strict(),
  z
    .object({
      type: z.literal("vision_remove_light"),
      sourceId: z.string().trim().min(1).max(80),
    })
    .strict(),
  z
    .object({
      type: z.literal("vision_gm_brush"),
      action: z.enum(["reveal", "hide", "clear-override", "reset-explored"]),
      cells: z.array(positionStrictSchema).max(200).optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal("vision_set_stealth"),
      combatantId: z.string().trim().min(1).max(80),
      stealthed: z.boolean(),
      hideTotal: z.number().int().min(0).max(60).optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal("gm_scene_clue_reveal"),
      clueId: z.string().trim().min(1).max(100),
      revealed: z.boolean(),
    })
    .strict(),
  z
    .object({
      type: z.literal("gm_toggle_door"),
      cell: z.string().regex(/^\d+,\d+$/),
      state: z.enum(["open", "closed", "locked"]).optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal("gm_scene_npc_action"),
      npcTokenId: z.string().trim().min(1).max(100),
      action: z.enum(["toggle_hidden", "move", "remove"]),
      position: positionStrictSchema.optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal("gm_scene_trap_action"),
      trapId: z.string().trim().min(1).max(100),
      action: z.enum(["reveal", "reset"]),
    })
    .strict(),
  z
    .object({
      type: z.literal("scene_load_planned"),
      sceneId: z.uuid("sceneId deve ser um UUID válido."),
    })
    .strict(),
  z
    .object({
      type: z.literal("roll_check"),
      check: z.discriminatedUnion("mode", [
        z
          .object({
            mode: z.literal("save"),
            targetId: z.string().min(1).max(80),
            saveType: z.enum(["fort", "ref", "will"]),
            dc: z.number().int().min(1).max(50),
            sourceLabel: z.string().trim().min(1).max(100),
            visibility: z.enum(["public", "gm-secret"]).default("public"),
          })
          .strict(),
        z
          .object({
            mode: z.literal("skill"),
            targetId: z.string().min(1).max(80),
            skillId: z.string().min(1).max(40),
            dc: z.number().int().min(1).max(50),
            sourceLabel: z.string().trim().min(1).max(100),
            visibility: z.enum(["public", "gm-secret"]).default("public"),
          })
          .strict(),
        z
          .object({
            mode: z.literal("dice"),
            expr: z.string().trim().regex(/^\d{1,2}d\d{1,3}([+-]\d{1,3})?$/i),
            label: z.string().trim().min(1).max(100),
            visibility: z.enum(["public", "gm-secret"]).default("gm-secret"),
          })
          .strict(),
      ]),
    })
    .strict(),
  z
    .object({
      type: z.literal("gm_spawn_unit"),
      label: z.string().trim().min(1).max(80),
      source: z.discriminatedUnion("kind", [
        z.object({ kind: z.literal("srd"), templateId: z.string().min(1).max(100) }).strict(),
        z.object({ kind: z.literal("creature"), creatureId: z.uuid() }).strict(),
      ]),
      team: z.enum(["monsters", "party"]).default("monsters"),
      position: positionStrictSchema,
      control: z.enum(["manual", "auto"]).default("auto"),
      hidden: z.boolean().default(true),
      quantity: z.number().int().min(1).max(6).default(1),
      notes: z.string().max(500).optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal("gm_intervene"),
      intervention: z
        .object({
          kind: z.literal("reveal_unit"),
          unitId: z.string().min(1).max(80),
          position: positionStrictSchema.optional(),
          reason: z.string().trim().min(2).max(240),
        })
        .strict(),
    })
    .strict(),
]);

export type McpProposalPayload = z.infer<typeof mcpProposalPayloadSchema>;

export const mcpProposalItemInputSchema = z
  .object({
    command: mcpProposalPayloadSchema,
    safetySummary: z.string().trim().min(4).max(320),
  })
  .strict();

export type McpProposalItemInput = z.infer<typeof mcpProposalItemInputSchema>;

export const mcpSessionRecapDraftPayloadSchema = z
  .object({
    summaryPublic: z.string().trim().min(4).max(8000),
    gmNotes: z.string().max(8000).optional(),
    decisions: z.array(z.string().trim().min(1).max(300)).max(30).default([]),
    worldChanges: z.array(z.string().trim().min(1).max(300)).max(30).default([]),
    nextSessionHook: z.string().max(1000).default(""),
    chapterId: z.uuid("chapterId deve ser um UUID válido.").nullable().optional(),
    updateWhereWeAre: z.string().trim().max(600).optional(),
    updateNextSessionNote: z.string().trim().max(300).optional(),
  })
  .strict();

export type McpSessionRecapDraftPayload = z.infer<
  typeof mcpSessionRecapDraftPayloadSchema
>;

export interface ProposalPreviewMeta {
  commandType: McpProposalPayload["type"];
  publicEffect: boolean;
  targetSummary: string;
  warnings: string[];
}

export interface SessionProposalDto {
  id: string;
  campaignId: string;
  sessionId: string;
  batchId: string | null;
  batchTitle: string | null;
  kind: GmCopilotProposalKind;
  title: string;
  command: McpProposalPayload;
  safetySummary: string;
  preview: ProposalPreviewMeta;
  baseRevision: number;
  basePhase: GmSessionPhase;
  invalidationPolicy: GmCopilotProposalInvalidationPolicy;
  status: GmCopilotProposalStatus;
  staleness: "fresh" | "soft_warn" | "stale_blocked" | "expired";
  staleReason: string | null;
  expiresAt: string;
  resolvedAt: string | null;
  createdAt: string;
}

export function classifyProposalMeta(payload: McpProposalPayload): {
  kind: GmCopilotProposalKind;
  invalidationPolicy: GmCopilotProposalInvalidationPolicy;
  title: string;
  publicEffect: boolean;
  targetSummary: string;
} {
  switch (payload.type) {
    case "gm_read_aloud_card":
      return {
        kind: "read_aloud_card",
        invalidationPolicy: "soft_warn",
        title: `Texto sugerido: ${payload.heading}`,
        publicEffect: false,
        targetSummary: "Cartão privado do Mestre (não envia aos jogadores)",
      };
    case "gm_log_manual_effect":
      return {
        kind: "engine_command",
        invalidationPolicy: "soft_warn",
        title: `Registro: ${payload.title}`,
        publicEffect: payload.visibility === "public",
        targetSummary:
          payload.visibility === "public"
            ? "Log público da mesa"
            : "Nota privada do Mestre no log",
      };
    case "soundboard_set_loops":
      return {
        kind: "engine_command",
        invalidationPolicy: "soft_warn",
        title:
          payload.loops.length > 0
            ? `Ambiente sonoro: ${payload.loops.join(", ")}`
            : "Silenciar loops de ambiente",
        publicEffect: true,
        targetSummary: "Áudio ambiente de todos na mesa",
      };
    case "soundboard_fire_cue":
      return {
        kind: "engine_command",
        invalidationPolicy: "soft_warn",
        title: `Estímulo sonoro: ${payload.soundId}`,
        publicEffect: true,
        targetSummary:
          payload.fireMode === "perception"
            ? `Percepção (${payload.audience?.kind ?? "watch_only"})`
            : "Impacto/atmosfera",
      };
    case "vision_configure":
      return {
        kind: "engine_command",
        invalidationPolicy: "phase_only",
        title: `Iluminação/Visão${payload.ambientLight ? ` (${payload.ambientLight})` : ""}`,
        publicEffect: true,
        targetSummary: "Configuração de luz e Cloud of War",
      };
    case "vision_upsert_light":
      return {
        kind: "engine_command",
        invalidationPolicy: "phase_only",
        title: `Fonte de luz: ${payload.source.label}`,
        publicEffect: true,
        targetSummary:
          payload.source.anchor.kind === "cell"
            ? `Célula (${payload.source.anchor.position.x},${payload.source.anchor.position.y})`
            : `Ator ${payload.source.anchor.actorId}`,
      };
    case "vision_remove_light":
      return {
        kind: "engine_command",
        invalidationPolicy: "phase_only",
        title: `Remover fonte de luz (${payload.sourceId})`,
        publicEffect: true,
        targetSummary: `Fonte ${payload.sourceId}`,
      };
    case "vision_gm_brush":
      return {
        kind: "engine_command",
        invalidationPolicy: "strict_revision",
        title: `Pincel de névoa (${payload.action})`,
        publicEffect: true,
        targetSummary: `${payload.cells?.length ?? 0} célula(s) no mapa`,
      };
    case "vision_set_stealth":
      return {
        kind: "engine_command",
        invalidationPolicy: "strict_revision",
        title: `Furtividade (${payload.stealthed ? "ocultar" : "revelar"})`,
        publicEffect: !payload.stealthed,
        targetSummary: `Combatente ${payload.combatantId}`,
      };
    case "gm_scene_clue_reveal":
      return {
        kind: "engine_command",
        invalidationPolicy: "strict_revision",
        title: payload.revealed ? "Revelar pista da cena" : "Ocultar pista da cena",
        publicEffect: payload.revealed,
        targetSummary: `Pista ${payload.clueId}`,
      };
    case "gm_toggle_door":
      return {
        kind: "engine_command",
        invalidationPolicy: "strict_revision",
        title: `Porta em (${payload.cell}) → ${payload.state ?? "alternar"}`,
        publicEffect: true,
        targetSummary: `Porta na célula (${payload.cell})`,
      };
    case "gm_scene_npc_action":
      return {
        kind: "engine_command",
        invalidationPolicy: "strict_revision",
        title: `NPC da cena (${payload.action})`,
        publicEffect: payload.action !== "remove",
        targetSummary: `Token ${payload.npcTokenId}`,
      };
    case "gm_scene_trap_action":
      return {
        kind: "engine_command",
        invalidationPolicy: "strict_revision",
        title: `Armadilha (${payload.action === "reveal" ? "revelar" : "rearmar"})`,
        publicEffect: payload.action === "reveal",
        targetSummary: `Armadilha ${payload.trapId}`,
      };
    case "scene_load_planned":
      return {
        kind: "engine_command",
        invalidationPolicy: "strict_revision",
        title: "Carregar cena planejada na mesa",
        publicEffect: true,
        targetSummary: `Cena ${payload.sceneId}`,
      };
    case "roll_check":
      return {
        kind: "engine_command",
        invalidationPolicy: "phase_only",
        title:
          payload.check.mode === "dice"
            ? `Rolagem do motor: ${payload.check.label} (${payload.check.expr})`
            : `Teste real (${payload.check.mode}): ${payload.check.sourceLabel} CD ${payload.check.dc}`,
        publicEffect: payload.check.visibility === "public",
        targetSummary:
          payload.check.mode === "dice"
            ? "Rolagem determinística no motor"
            : `Alvo ${payload.check.targetId}`,
      };
    case "gm_spawn_unit":
      return {
        kind: "engine_command",
        invalidationPolicy: "strict_revision",
        title: `Inserir ${payload.quantity}× ${payload.label}${payload.hidden ? " (oculto)" : ""}`,
        publicEffect: !payload.hidden,
        targetSummary: `Posição (${payload.position.x},${payload.position.y})`,
      };
    case "gm_intervene":
      return {
        kind: "engine_command",
        invalidationPolicy: "strict_revision",
        title: `Revelar unidade oculta (${payload.intervention.unitId})`,
        publicEffect: true,
        targetSummary: payload.intervention.position
          ? `Posição (${payload.intervention.position.x},${payload.intervention.position.y})`
          : `Unidade ${payload.intervention.unitId}`,
      };
  }
}

export function evaluateProposalStaleness(params: {
  status: GmCopilotProposalStatus;
  baseRevision: number;
  basePhase: GmSessionPhase;
  invalidationPolicy: GmCopilotProposalInvalidationPolicy;
  expiresAt: Date;
  currentRevision: number;
  currentPhase: GmSessionPhase;
  nowMs?: number;
}): {
  staleness: "fresh" | "soft_warn" | "stale_blocked" | "expired";
  staleReason: string | null;
} {
  const nowMs = params.nowMs ?? Date.now();
  if (params.status === "expired" || params.expiresAt.getTime() <= nowMs) {
    return { staleness: "expired", staleReason: "Proposta expirada." };
  }
  if (params.currentPhase === "closed") {
    return { staleness: "stale_blocked", staleReason: "A sessão foi encerrada." };
  }
  if (params.currentRevision === params.baseRevision && params.currentPhase === params.basePhase) {
    return { staleness: "fresh", staleReason: null };
  }
  if (params.invalidationPolicy === "strict_revision") {
    return {
      staleness: "stale_blocked",
      staleReason: `A mesa avançou (rev ${params.baseRevision} → ${params.currentRevision}). Peça ao Copiloto para reavaliar antes de aplicar.`,
    };
  }
  if (params.invalidationPolicy === "phase_only") {
    if (params.currentPhase !== params.basePhase) {
      return {
        staleness: "stale_blocked",
        staleReason: `A fase da sessão mudou (${params.basePhase} → ${params.currentPhase}).`,
      };
    }
    return {
      staleness: "soft_warn",
      staleReason: `A mesa avançou (rev ${params.baseRevision} → ${params.currentRevision}), mas continua em "${params.currentPhase}".`,
    };
  }
  return {
    staleness: "soft_warn",
    staleReason: `A mesa avançou (rev ${params.baseRevision} → ${params.currentRevision}). Confirme se ainda faz sentido aplicar.`,
  };
}

const SOUND_BY_ID = new Map(SOUND_CATALOG.map((s) => [s.id, s]));

/**
 * Dry-run puro contra o snapshot atual da sessão:
 * retorna erros bloqueantes (que impedem enfileirar proposta quebrada) e avisos informativos.
 */
export function dryRunProposalAgainstSnapshot(
  payload: McpProposalPayload,
  snapshot: GmSessionSnapshot,
  extra: {
    validMonsterTemplateIds?: ReadonlySet<string>;
    validCampaignCreatureIds?: ReadonlySet<string>;
    validCompendiumEntryCheck?: (id: string) => boolean;
  } = {},
): { errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];
  const activeMap = snapshot.encounter?.combat.map ?? snapshot.scene.map;
  const inBounds = (p: { x: number; y: number }) =>
    p.x >= 0 && p.x < activeMap.width && p.y >= 0 && p.y < activeMap.height;

  switch (payload.type) {
    case "gm_read_aloud_card":
      break;
    case "gm_log_manual_effect":
      if (
        payload.compendiumId &&
        extra.validCompendiumEntryCheck &&
        !extra.validCompendiumEntryCheck(payload.compendiumId)
      ) {
        errors.push(`compendiumId "${payload.compendiumId}" não encontrado no Compêndio SRD.`);
      }
      if (payload.visibility === "public") {
        warnings.push("Este registro aparecerá no log público dos jogadores quando aprovado.");
      }
      break;
    case "soundboard_set_loops":
      for (const loopId of payload.loops) {
        const entry = SOUND_BY_ID.get(loopId);
        if (!entry) {
          errors.push(`Som de loop "${loopId}" não existe no catálogo do DVinte.`);
        } else if (entry.layer !== "ambience") {
          warnings.push(`"${loopId}" não é classificado como loop ambience (layer: ${entry.layer}).`);
        }
      }
      break;
    case "soundboard_fire_cue": {
      const entry = SOUND_BY_ID.get(payload.soundId);
      if (!entry) {
        errors.push(`soundId "${payload.soundId}" não existe no catálogo do DVinte.`);
      }
      if (payload.origin && !inBounds(payload.origin)) {
        errors.push(
          `Origem sonora (${payload.origin.x},${payload.origin.y}) fora dos limites do mapa (${activeMap.width}×${activeMap.height}).`,
        );
      }
      break;
    }
    case "vision_configure":
      break;
    case "vision_upsert_light":
      if (payload.source.anchor.kind === "cell" && !inBounds(payload.source.anchor.position)) {
        errors.push(
          `Posição da luz (${payload.source.anchor.position.x},${payload.source.anchor.position.y}) fora dos limites do mapa.`,
        );
      } else if (payload.source.anchor.kind === "actor") {
        const actorIds = new Set<string>([
          ...snapshot.scene.party.map((h) => h.id),
          ...(snapshot.encounter?.combat.combatants.map((c) => c.id) ?? []),
        ]);
        if (!actorIds.has(payload.source.anchor.actorId)) {
          errors.push(`Ator "${payload.source.anchor.actorId}" não encontrado nesta sessão.`);
        }
      }
      break;
    case "vision_remove_light": {
      const visionState = snapshot.encounter
        ? snapshot.encounter.visionState
        : snapshot.scene.gmVisionState;
      const hasLight = (visionState?.lightSources ?? []).some(
        (s) => s.id === payload.sourceId,
      );
      if (!hasLight) {
        errors.push(`Fonte de luz "${payload.sourceId}" não encontrada na sessão.`);
      }
      break;
    }
    case "vision_gm_brush":
      for (const c of payload.cells ?? []) {
        if (!inBounds(c)) {
          errors.push(`Célula (${c.x},${c.y}) fora dos limites do mapa.`);
          break;
        }
      }
      break;
    case "vision_set_stealth": {
      const exists = (snapshot.encounter?.combat.combatants ?? []).some(
        (c) => c.id === payload.combatantId,
      );
      if (!exists) {
        errors.push(`Combatente "${payload.combatantId}" não encontrado no combate ativo.`);
      }
      break;
    }
    case "gm_scene_clue_reveal": {
      const exists = snapshot.scene.sceneClues.some((c) => c.id === payload.clueId);
      if (!exists) {
        errors.push(`Pista "${payload.clueId}" não encontrada na cena ativa.`);
      }
      break;
    }
    case "gm_toggle_door": {
      const [xs, ys] = payload.cell.split(",");
      const pos = { x: Number(xs), y: Number(ys) };
      if (!inBounds(pos)) {
        errors.push(`Porta em (${payload.cell}) está fora dos limites do mapa.`);
      } else {
        const doors = (snapshot.encounter?.customVisual ?? snapshot.scene.customVisual)?.doors ?? [];
        if (doors.length > 0 && !doors.some((d) => d.cell === payload.cell)) {
          warnings.push(`Nenhuma porta customizada cadastrada exatamente na célula (${payload.cell}).`);
        }
      }
      break;
    }
    case "gm_scene_npc_action": {
      const exists = snapshot.scene.sceneNpcs.some((n) => n.id === payload.npcTokenId);
      if (!exists) {
        errors.push(`Token de NPC "${payload.npcTokenId}" não encontrado na cena ativa.`);
      }
      if (payload.action === "move") {
        if (!payload.position) {
          errors.push('Ação "move" em NPC da cena exige position.');
        } else if (!inBounds(payload.position)) {
          errors.push(
            `Posição (${payload.position.x},${payload.position.y}) fora dos limites do mapa.`,
          );
        }
      }
      break;
    }
    case "gm_scene_trap_action": {
      const exists = snapshot.scene.sceneTraps.some((t) => t.id === payload.trapId);
      if (!exists) {
        errors.push(`Armadilha "${payload.trapId}" não encontrada na cena ativa.`);
      }
      break;
    }
    case "scene_load_planned": {
      const exists = (snapshot.campaignScenes ?? []).some((s) => s.id === payload.sceneId);
      if (!exists) {
        errors.push(`Cena "${payload.sceneId}" não encontrada nesta campanha.`);
      }
      if (snapshot.encounter) {
        warnings.push("Há um combate em andamento; avalie finalizar o encontro antes de trocar de cena.");
      }
      break;
    }
    case "roll_check":
      if (payload.check.mode !== "dice") {
        const validTargetIds = new Set<string>([
          ...snapshot.scene.party.map((h) => h.id),
          ...(snapshot.encounter?.combat.combatants.map((c) => c.id) ?? []),
        ]);
        if (!validTargetIds.has(payload.check.targetId)) {
          errors.push(`Alvo "${payload.check.targetId}" não encontrado nesta sessão.`);
        }
      }
      break;
    case "gm_spawn_unit":
      if (!inBounds(payload.position)) {
        errors.push(
          `Posição de spawn (${payload.position.x},${payload.position.y}) fora dos limites do mapa (${activeMap.width}×${activeMap.height}).`,
        );
      } else if (activeMap.walls.includes(`${payload.position.x},${payload.position.y}`)) {
        warnings.push(`A célula (${payload.position.x},${payload.position.y}) contém parede no mapa atual.`);
      }
      if (
        payload.source.kind === "srd" &&
        extra.validMonsterTemplateIds &&
        !extra.validMonsterTemplateIds.has(payload.source.templateId)
      ) {
        errors.push(`Monstro SRD "${payload.source.templateId}" não encontrado no catálogo.`);
      }
      if (
        payload.source.kind === "creature" &&
        extra.validCampaignCreatureIds &&
        !extra.validCampaignCreatureIds.has(payload.source.creatureId)
      ) {
        errors.push(`Criatura "${payload.source.creatureId}" não encontrada nesta campanha.`);
      }
      break;
    case "gm_intervene":
      if (!snapshot.encounter) {
        errors.push("Não há encontro de combate ativo para revelar unidade oculta.");
      } else {
        const exists = snapshot.encounter.hiddenUnits.some(
          (u) => u.unitId === payload.intervention.unitId,
        );
        if (!exists) {
          errors.push(
            `Unidade oculta "${payload.intervention.unitId}" não encontrada no encontro ativo.`,
          );
        }
        if (payload.intervention.position && !inBounds(payload.intervention.position)) {
          errors.push(
            `Posição (${payload.intervention.position.x},${payload.intervention.position.y}) fora dos limites do mapa.`,
          );
        }
      }
      break;
  }

  return { errors, warnings };
}

export function isEngineSessionCommand(
  payload: McpProposalPayload,
): payload is Extract<GmSessionCommand, McpProposalPayload> {
  return payload.type !== "gm_read_aloud_card";
}
