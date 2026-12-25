import type { DiceBatch, DiceOutcome, DiceStage } from "@/lib/game/dice-feed";
import { parseDice } from "@/lib/rules/dice";
import type { CheckOutcome, DieRoll, Position, RollModifier } from "@/lib/rules/types";
import type { SceneCheckRecord } from "@/lib/tabletop/scene";
import type { GmEventEntry } from "./types";

function isCheckOutcome(raw: unknown): raw is CheckOutcome {
  if (!raw || typeof raw !== "object") return false;
  const obj = raw as Record<string, unknown>;
  return (
    typeof obj.rulesVersion === "string" &&
    Array.isArray(obj.dice) &&
    typeof obj.total === "number"
  );
}

function isSceneCheckRecord(raw: unknown): raw is SceneCheckRecord {
  if (!raw || typeof raw !== "object") return false;
  const obj = raw as Record<string, unknown>;
  return (
    typeof obj.d20 === "number" &&
    typeof obj.skillName === "string" &&
    typeof obj.heroName === "string" &&
    typeof obj.total === "number"
  );
}

interface ManualRollPayload {
  expr: string;
  total: number;
  rolls: number[];
  dice?: DieRoll[];
}

function isManualRollPayload(raw: unknown): raw is ManualRollPayload {
  if (!raw || typeof raw !== "object") return false;
  const obj = raw as Record<string, unknown>;
  return (
    typeof obj.expr === "string" &&
    typeof obj.total === "number" &&
    Array.isArray(obj.rolls)
  );
}

function diceFromManualRoll(roll: ManualRollPayload): DieRoll[] {
  if (Array.isArray(roll.dice) && roll.dice.length > 0) {
    return roll.dice;
  }
  try {
    const parsed = parseDice(roll.expr);
    return roll.rolls.map((value) => ({ sides: parsed.sides, value }));
  } catch {
    return roll.rolls.map((value) => ({ sides: 20, value }));
  }
}

function naturalD20(dice: readonly DieRoll[]): 1 | 20 | undefined {
  if (dice.length === 1 && dice[0]!.sides === 20) {
    if (dice[0]!.value === 20) return 20;
    if (dice[0]!.value === 1) return 1;
  }
  return undefined;
}

function outcomeFromCheck(check: CheckOutcome, hasDc: boolean): DiceOutcome | undefined {
  if (!hasDc) return undefined;
  if (check.status === "immune") return "immune";
  if (check.status === "partial") return "partial";
  return check.status === "success" ? "success" : "fail";
}

function extractActorName(summary: string, fallback: string): string {
  const dashIdx = summary.indexOf(" — ");
  if (dashIdx > 0 && dashIdx < 50) return summary.slice(0, dashIdx).trim();
  const colonIdx = summary.indexOf(":");
  if (colonIdx > 0 && colonIdx < 50) return summary.slice(0, colonIdx).trim();
  return fallback;
}

/**
 * Converte um `GmEventEntry` já projetado para o espectador (respeitando `gm-secret` e
 * `actor-private`) em um `DiceBatch` consumível pelo `ArenaBoard3D` e `DiceResultCard`.
 * Nunca inventa RNG no cliente — apenas espelha os dados autoritativos gravados no payload.
 */
export function eventToDiceBatch(event: GmEventEntry): DiceBatch | null {
  const payload = event.payload;
  if (!payload) return null;

  // 1) CheckOutcome (roll_check, gm_scene_trap_action, player_fulfill_check)
  if (isCheckOutcome(payload.check)) {
    const check = payload.check;
    if (check.dice.length === 0) return null;
    const isSave = check.kind === "save";
    const hasDc = typeof check.dc === "number" && check.dc > 0;
    const bonus = check.bonus ?? 0;
    const nat = naturalD20(check.dice);
    const outcome = outcomeFromCheck(check, hasDc);
    const stage: DiceStage = {
      kind: isSave ? "save" : check.kind === "skill" ? "skill" : "special",
      dice: check.dice,
      bonus,
      total: check.total,
      ...(hasDc ? { dc: check.dc } : {}),
      ...(outcome ? { outcome } : {}),
      label: check.sourceLabel || (isSave ? "Teste de resistência" : "Teste"),
      ...(check.modifiers?.length ? { modifiers: check.modifiers } : {}),
      ...(nat ? { natural: nat } : {}),
      ...(check.saveType ? { saveType: check.saveType } : {}),
      ...(check.appliedSummary ? { appliedSummary: check.appliedSummary } : {}),
    };

    const secretTag = event.visibility === "gm-secret" ? " [Secreto GM]" : "";
    const actorName = `${extractActorName(event.summary, "Mesa")}${secretTag}`;
    return {
      id: `evt:${event.id}`,
      actorId: check.actorId,
      ...(event.actorUserId ? { actorUserId: event.actorUserId } : {}),
      targetId: check.targetId,
      actorName,
      targetName: check.sourceLabel || "",
      stages: [stage],
      fx: null,
    };
  }

  // 2) SceneCheckRecord (scene_resolve_perception)
  if (isSceneCheckRecord(payload.check)) {
    const check = payload.check;
    const totalMod = check.sheetBonus + check.stancePenalty;
    const modifiers: RollModifier[] = [];
    if (check.sheetBonus !== 0) {
      modifiers.push({ label: check.skillName, value: check.sheetBonus });
    }
    if (check.stancePenalty !== 0) {
      modifiers.push({ label: "Postura", value: check.stancePenalty });
    }
    const dice: DieRoll[] = [{ sides: 20, value: check.d20 }];
    const nat = naturalD20(dice);
    const stage: DiceStage = {
      kind: "skill",
      dice,
      bonus: totalMod,
      total: check.total,
      dc: check.dc,
      outcome: check.success ? "success" : "fail",
      label: check.skillName,
      ...(modifiers.length > 0 ? { modifiers } : {}),
      ...(nat ? { natural: nat } : {}),
      appliedSummary: check.success ? "Sucesso" : "Falha",
    };
    return {
      id: `evt:${event.id}`,
      actorId: check.heroId,
      ...(event.actorUserId ? { actorUserId: event.actorUserId } : {}),
      actorName: check.heroName,
      targetName: check.skillName,
      stages: [stage],
      fx: null,
    };
  }

  // 3) Arbitragem manual com rolagem (gm_log_manual_effect)
  if (isManualRollPayload(payload.roll)) {
    const dice = diceFromManualRoll(payload.roll);
    if (dice.length === 0) return null;
    const diceSum = dice.reduce((acc, d) => acc + d.value, 0);
    const bonus = payload.roll.total - diceSum;
    const nat = naturalD20(dice);
    const secretTag = event.visibility === "gm-secret" ? " [Secreto GM]" : "";
    const stage: DiceStage = {
      kind: "special",
      dice,
      bonus,
      total: payload.roll.total,
      label: payload.roll.expr,
      ...(bonus !== 0 ? { modifiers: [{ label: "bônus", value: bonus }] } : {}),
      ...(nat ? { natural: nat } : {}),
    };
    return {
      id: `evt:${event.id}`,
      ...(event.actorUserId ? { actorUserId: event.actorUserId } : {}),
      actorName: `Mestre${secretTag}`,
      targetName: payload.roll.expr,
      stages: [stage],
      fx: null,
    };
  }

  return null;
}

/** Interpreta uma chave de célula "x,y" para coordenadas do tabuleiro 3D. */
export function parseCellString(cell?: string | null): Position | null {
  if (!cell) return null;
  const match = /^(\d+),(\d+)$/.exec(cell.trim());
  if (!match) return null;
  return { x: Number(match[1]), y: Number(match[2]) };
}
