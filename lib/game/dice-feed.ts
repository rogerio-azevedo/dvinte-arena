import { SAVE_LABEL } from "@/lib/rules/checks";
import type {
  CombatEvent,
  CombatPresentationGroup,
  CombatState,
  Combatant,
  DieRoll,
  OpposedCheckSummary,
  Position,
  Position3D,
  RollModifier,
  SaveType,
} from "@/lib/rules/types";
import { buildAttackFx, buildWhirlwindFxFromEvents, type AttackFx } from "./attack-fx";

export type DiceStageKind =
  | "attack"
  | "confirm"
  | "damage"
  | "sneak"
  | "heal"
  | "skill"
  | "save"
  | "opposed"
  | "sr"
  | "concentration"
  | "special";

export type DiceOutcome = "hit" | "miss" | "crit" | "success" | "fail" | "immune" | "partial";

export interface DiceStage {
  kind: DiceStageKind;
  dice: DieRoll[];
  bonus: number;
  total: number;
  dc?: number;
  outcome?: DiceOutcome;
  label: string;
  modifiers?: RollModifier[];
  cover?: number;
  attackId?: string;
  attackKind?: CombatEvent["attackKind"];
  opposed?: OpposedCheckSummary;
  natural?: 1 | 20;
  saveType?: SaveType;
  appliedSummary?: string;
  /** Dano efetivo após Redução de Dano, quando menor que o dano rolado. */
  dealt?: number;
  drLabel?: string;
  nonlethal?: boolean;
}

export interface DiceBatchPresentationGroup {
  id: string;
  kind: "whirlwind";
  /** Índice 1-based deste alvo dentro do lote de rolagens do Ataque Giratório. */
  index: number;
  /** Total de alvos visíveis no lote do Ataque Giratório. */
  total: number;
  /** Alcance real da arma em pés. */
  reachFeet: number;
}

export interface DiceBatch {
  id: string;
  actorId?: string;
  actorUserId?: string;
  targetId?: string;
  actorName: string;
  targetName: string;
  stages: DiceStage[];
  fx: AttackFx | null;
  presentationGroup?: DiceBatchPresentationGroup;
}

export interface TurnSegment {
  actorId?: string;
  batches: DiceBatch[];
}

export type PlaybackStep =
  | { kind: "move"; actorId: string; path: Position[]; flightPath?: Position3D[]; tag?: string }
  | { kind: "batch"; batch: DiceBatch };

function nameOf(combatants: Combatant[], id: string | undefined, fallback: string): string {
  if (!id) return fallback;
  return combatants.find((c) => c.id === id)?.name ?? fallback;
}

function sumDice(dice: DieRoll[]): number {
  return dice.reduce((sum, die) => sum + die.value, 0);
}

function formatDice(dice: DieRoll[]): string {
  if (dice.length === 0) return "";
  if (dice.length === 1 && dice[0]!.sides === 100) {
    const val = dice[0]!.value;
    const display = val === 100 ? "00 (100)" : String(val).padStart(2, "0");
    return `d% (${display})`;
  }
  const sides = dice[0]!.sides;
  const same = dice.every((die) => die.sides === sides);
  if (!same) return dice.map((die) => `d${die.sides} ${die.value}`).join(" + ");
  const values = dice.map((die) => die.value).join(", ");
  return `${dice.length}d${sides} (${values})`;
}

function formatSignedBonus(bonus: number): string {
  if (bonus === 0) return "";
  return bonus > 0 ? ` + ${bonus}` : ` − ${Math.abs(bonus)}`;
}

export function stageSummary(stage: DiceStage): string {
  if (stage.outcome === "immune") {
    return stage.appliedSummary ? `Imune (${stage.appliedSummary})` : "Imune";
  }
  if (stage.kind === "opposed" && stage.opposed) {
    const o = stage.opposed;
    const left = `1d20 (${o.actorRoll})${formatSignedBonus(o.actorBonus)} = ${o.actorTotal}`;
    if (o.targetRoll !== undefined && o.targetTotal !== undefined) {
      const right = `1d20 (${o.targetRoll})${formatSignedBonus(o.targetBonus ?? 0)} = ${o.targetTotal}`;
      const rerollNote = o.rerolls ? ` (${o.rerolls} desempate${o.rerolls > 1 ? "s" : ""})` : "";
      return `${left} × ${right}${rerollNote}`;
    }
    if (o.dc !== undefined) {
      return `${left} vs CD ${o.dc}`;
    }
    return left;
  }
  if (stage.kind === "special" && stage.dice[0]?.sides === 100 && stage.dc !== undefined) {
    return `1d100 (${stage.dice[0].value}) · meta ≤ ${stage.dc}%`;
  }
  const rolled = formatDice(stage.dice);
  const bonus = formatSignedBonus(stage.bonus);
  const vsLabel =
    stage.kind === "skill" || stage.kind === "save" || stage.kind === "concentration"
      ? "CD"
      : stage.kind === "sr"
        ? "RM"
        : "CA";
  const vs = stage.dc !== undefined ? ` vs ${vsLabel} ${stage.dc}` : "";
  const nat =
    stage.natural === 20
      ? " · 20 natural"
      : stage.natural === 1
        ? " · 1 natural"
        : "";
  const drNote =
    stage.dealt !== undefined
      ? ` → ${stage.dealt} (${stage.drLabel ?? "RD"})`
      : "";
  return `${rolled}${bonus} = ${stage.total}${drNote}${vs}${nat}`.trim();
}

function attackLabel(actor: string, target: string): string {
  return `${actor} ataca ${target}`;
}

function opposedKindLabel(kind: OpposedCheckSummary["kind"], eventType: string): string {
  if (kind === "trip") return "Derrubar";
  if (kind === "escape-artist") return "Arte da Fuga";
  if (kind === "adhesive-break") return "Romper adesivo (Força)";
  if (kind === "pin") return "Imobilizar";
  if (kind === "hog-tie") return "Algemar";
  if (kind === "restraint-break") return "Escapar das amarras";
  if (eventType === "grapple-escape") return "Soltar-se (Agarrar)";
  if (eventType === "grapple-damage") return "Dano no agarrar";
  if (eventType === "grapple-pin") return "Imobilizar";
  if (eventType === "grapple-hog-tie") return "Algemar";
  return "Agarrar";
}

function isSpellFx(fx: AttackFx): boolean {
  return Boolean(fx.support || fx.attackKind === "touch" || fx.attackKind === "ranged-touch");
}

function finalizeWhirlwindGroups(
  batches: DiceBatch[],
  batchGroupMeta: ReadonlyMap<string, CombatPresentationGroup>,
  whirlwindEventsByGroup: ReadonlyMap<string, CombatEvent[]>,
  combatants: Combatant[],
): void {
  const indicesByGroup = new Map<string, number[]>();
  for (let i = 0; i < batches.length; i++) {
    const group = batchGroupMeta.get(batches[i]!.id);
    if (!group || group.kind !== "whirlwind") continue;
    const list = indicesByGroup.get(group.id) ?? [];
    list.push(i);
    indicesByGroup.set(group.id, list);
  }

  for (const [groupId, indices] of indicesByGroup) {
    if (indices.length === 0) continue;
    const groupEvents = whirlwindEventsByGroup.get(groupId) ?? [];
    const groupMeta = batchGroupMeta.get(batches[indices[0]!]!.id)!;
    const whirlwindFx = buildWhirlwindFxFromEvents(groupEvents, combatants);
    const total = indices.length;

    for (let pos = 0; pos < total; pos++) {
      const batch = batches[indices[pos]!]!;
      // Rola primeiro todos os dados individuais sem disparar animação por alvo;
      // só o último lote do grupo anexa a única animação 360° sincronizada.
      batch.fx = pos === total - 1 ? whirlwindFx : null;
      batch.presentationGroup = {
        id: groupId,
        kind: "whirlwind",
        index: pos + 1,
        total,
        reachFeet: groupMeta.reachFeet,
      };
    }
  }
}

export function segmentByTurn(events: CombatEvent[], combatants: Combatant[]): TurnSegment[] {
  const segments: TurnSegment[] = [];
  let current: TurnSegment = { batches: [] };
  let open: DiceBatch | null = null;
  let batchIndex = 0;
  let lastCaster: string | undefined;
  let gesturedThisCast = false;
  let sleepNoted = false;
  let batchGroupMeta = new Map<string, CombatPresentationGroup>();
  let whirlwindEventsByGroup = new Map<string, CombatEvent[]>();

  const present = (fx: AttackFx): AttackFx => {
    if (!isSpellFx(fx)) {
      gesturedThisCast = false;
      return fx;
    }
    if (gesturedThisCast) return { ...fx, gesture: false };
    gesturedThisCast = true;
    return fx;
  };

  const flushBatch = () => {
    if (!open) return;
    if (!open.fx) {
      const attack = open.stages.find((stage) => stage.kind === "attack");
      if (attack?.outcome === "miss" && open.actorId && open.targetId) {
        open.fx =
          buildAttackFx(
            [
              {
                type: "miss",
                actorId: open.actorId,
                targetId: open.targetId,
                ...(attack.attackId ? { attackId: attack.attackId } : {}),
                attackKind: attack.attackKind,
                dice: attack.dice,
                message: "",
              },
            ],
            combatants,
          )[0] ?? null;
      }
    }
    if (open.fx) open.fx = present(open.fx);
    if (open.stages.length > 0 || open.fx) current.batches.push(open);
    open = null;
  };

  const flushSegment = () => {
    flushBatch();
    finalizeWhirlwindGroups(current.batches, batchGroupMeta, whirlwindEventsByGroup, combatants);
    batchGroupMeta = new Map();
    whirlwindEventsByGroup = new Map();
    if (current.batches.length > 0 || current.actorId) segments.push(current);
  };

  const startBatch = (event: CombatEvent): DiceBatch => {
    flushBatch();
    batchIndex += 1;
    open = {
      id: `batch-${batchIndex}`,
      actorId: event.actorId,
      targetId: event.targetId,
      actorName: nameOf(combatants, event.actorId, "Alguém"),
      targetName: nameOf(combatants, event.targetId, "alvo"),
      stages: [],
      fx: null,
    };
    if (event.presentationGroup?.kind === "whirlwind") {
      batchGroupMeta.set(open.id, event.presentationGroup);
    }
    return open;
  };

  for (let index = 0; index < events.length; index++) {
    const event = events[index]!;
    if (event.type === "initiative") continue;

    if (event.presentationGroup?.kind === "whirlwind") {
      const list = whirlwindEventsByGroup.get(event.presentationGroup.id) ?? [];
      list.push(event);
      whirlwindEventsByGroup.set(event.presentationGroup.id, list);
    }

    if (event.type === "turn") {
      flushSegment();
      current = { actorId: event.actorId, batches: [] };
      gesturedThisCast = false;
      sleepNoted = false;
      continue;
    }

    if (event.type === "cast") {
      lastCaster = event.actorId ?? lastCaster;
      gesturedThisCast = false;
      sleepNoted = false;
      continue;
    }

    if (event.type === "buff" || event.type === "sleep") {
      if (event.type === "sleep" && sleepNoted) continue;
      if (event.type === "sleep") sleepNoted = true;
      const actorId = event.actorId ?? lastCaster;
      const batch = startBatch({ ...event, actorId });
      batch.fx = {
        actorId,
        targetId: event.targetId ?? actorId ?? "",
        outcome: "hit",
        killed: false,
        support: true,
        attackKind: "touch",
      };
      flushBatch();
      continue;
    }

    if (event.type === "initiative" && event.rollRequestId && event.dice && event.dice.length > 0) {
      const batch = startBatch(event);
      const fallbackSuffix = event.fallbackNoticePt ? ` · ${event.fallbackNoticePt}` : "";
      batch.stages.push({
        kind: "special",
        dice: event.dice,
        bonus: event.bonus ?? 0,
        total: event.total ?? sumDice(event.dice) + (event.bonus ?? 0),
        label: `${batch.actorName} · Iniciativa${fallbackSuffix}`,
        modifiers: event.modifiers,
        natural: event.natural,
      });
      flushBatch();
      continue;
    }

    if (event.type === "save") {
      const check = event.check;
      const isImmune = check?.status === "immune";
      if (!isImmune && (!event.dice || event.dice.length === 0)) continue;
      const targetName = nameOf(combatants, event.targetId, "Alvo");
      const saveType = event.saveType ?? check?.saveType;
      const saveLabel = saveType ? SAVE_LABEL[saveType] : "Resistência";
      const sourceNote =
        check?.sourceLabel && check.sourceLabel !== saveLabel
          ? ` (${check.sourceLabel})`
          : "";
      const resolvedDc = event.dc ?? check?.dc;
      const resolvedNatural = event.natural ?? check?.natural;
      const outcome: DiceOutcome | undefined = isImmune
        ? "immune"
        : check
          ? check.status === "success"
            ? "success"
            : check.status === "partial"
              ? "partial"
              : "fail"
          : resolvedDc !== undefined
            ? resolvedNatural === 1
              ? "fail"
              : resolvedNatural === 20 || (event.total ?? 0) >= resolvedDc
                ? "success"
                : "fail"
            : undefined;
      const batch = startBatch(event);
      batch.stages.push({
        kind: "save",
        dice: event.dice ?? [],
        bonus: event.bonus ?? check?.bonus ?? 0,
        total: event.total ?? check?.total ?? 0,
        ...(resolvedDc !== undefined ? { dc: resolvedDc } : {}),
        ...(outcome ? { outcome } : {}),
        label: `${targetName} · ${saveLabel}${sourceNote}`,
        modifiers: event.modifiers ?? check?.modifiers,
        natural: resolvedNatural,
        saveType,
        appliedSummary: check?.appliedSummary,
      });
      const next = events[index + 1];
      const hasFollowupDamage =
        next?.targetId === event.targetId &&
        (next?.type === "damage" ||
          (next?.type === "condition" &&
            next.tag === "poison" &&
            Boolean(next.dice && next.dice.length > 0)));
      if (!hasFollowupDamage) {
        flushBatch();
      }
      continue;
    }

    if (
      event.type === "condition" &&
      event.tag === "poison" &&
      event.dice &&
      event.dice.length > 0
    ) {
      if (!open) startBatch(event);
      const abilityMatch = event.message.match(/dano de\s+([A-ZÀ-Ú]{3})\b/i);
      const abilityCode = abilityMatch?.[1]?.toUpperCase();
      const ABILITY_PT: Record<string, string> = {
        STR: "FOR",
        DEX: "DES",
        CON: "CON",
        INT: "INT",
        WIS: "SAB",
        CHA: "CAR",
        FOR: "FOR",
        DES: "DES",
        SAB: "SAB",
        CAR: "CAR",
      };
      const abilityPt = abilityCode ? (ABILITY_PT[abilityCode] ?? abilityCode) : null;
      open!.stages.push({
        kind: "damage",
        dice: event.dice,
        bonus: event.bonus ?? 0,
        total: event.total ?? sumDice(event.dice) + (event.bonus ?? 0),
        label: abilityPt ? `Veneno (dano ${abilityPt})` : "Veneno (dano de atributo)",
      });
      flushBatch();
      continue;
    }

    if (
      (event.type === "spell-resistance" ||
        (event.type === "check" && event.tag === "spell-resistance")) &&
      event.dice &&
      event.dice.length > 0
    ) {
      const batch = startBatch(event);
      const resolvedDc = event.dc ?? event.check?.dc;
      const outcome: DiceOutcome | undefined = event.check
        ? event.check.status === "success"
          ? "success"
          : "fail"
        : resolvedDc !== undefined
          ? (event.total ?? 0) >= resolvedDc
            ? "success"
            : "fail"
          : undefined;
      batch.stages.push({
        kind: "sr",
        dice: event.dice,
        bonus: event.bonus ?? 0,
        total: event.total ?? sumDice(event.dice) + (event.bonus ?? 0),
        ...(resolvedDc !== undefined ? { dc: resolvedDc } : {}),
        ...(outcome ? { outcome } : {}),
        label: `${batch.actorName} · Resistência à Magia (${batch.targetName})`,
        modifiers: event.modifiers ?? event.check?.modifiers,
      });
      flushBatch();
      continue;
    }

    if (
      event.type === "check" &&
      (event.tag === "asf" || event.tag === "soul-binding") &&
      event.dice &&
      event.dice.length > 0
    ) {
      const batch = startBatch(event);
      const isAsf = event.tag === "asf";
      const total = event.total ?? sumDice(event.dice) + (event.bonus ?? 0);
      const outcome: DiceOutcome | undefined =
        event.dc !== undefined
          ? (isAsf ? total > event.dc : total >= event.dc)
            ? "success"
            : "fail"
          : undefined;
      batch.stages.push({
        kind: "special",
        dice: event.dice,
        bonus: event.bonus ?? 0,
        total,
        ...(event.dc !== undefined ? { dc: event.dc } : {}),
        ...(outcome ? { outcome } : {}),
        label: isAsf
          ? `${batch.actorName} · Falha Arcana`
          : `${batch.actorName} · Pacto de Alma`,
      });
      flushBatch();
      continue;
    }

    if (event.type === "concentration" && event.dice && event.dice.length > 0) {
      const batch = startBatch(event);
      const total = event.total ?? sumDice(event.dice) + (event.bonus ?? 0);
      const outcome: DiceOutcome | undefined =
        event.dc !== undefined
          ? total >= event.dc
            ? "success"
            : "fail"
          : undefined;
      batch.stages.push({
        kind: "concentration",
        dice: event.dice,
        bonus: event.bonus ?? 0,
        total,
        ...(event.dc !== undefined ? { dc: event.dc } : {}),
        ...(outcome ? { outcome } : {}),
        label: `${batch.actorName} · Concentração`,
        modifiers: event.modifiers ?? [{ label: "Concentração", value: event.bonus ?? 0 }],
      });
      flushBatch();
      continue;
    }

    if (
      (event.type === "trip" ||
        event.type === "trip-fail" ||
        event.type === "grapple-hold" ||
        event.type === "grapple-fail" ||
        event.type === "grapple-escape" ||
        event.type === "grapple-damage" ||
        event.type === "grapple-pin" ||
        event.type === "grapple-hog-tie") &&
      event.opposed
    ) {
      const batch = startBatch(event);
      const o = event.opposed;
      const won = o.winner === "actor";
      const kindLabel = opposedKindLabel(o.kind, event.type);
      batch.stages.push({
        kind: "opposed",
        dice: event.dice ?? [{ sides: 20, value: o.actorRoll }],
        bonus: o.actorBonus,
        total: o.actorTotal,
        dc: o.dc,
        outcome: won ? "success" : "fail",
        label: `${batch.actorName} · ${kindLabel} (${batch.targetName})`,
        opposed: o,
      });
      const next = events[index + 1];
      const hasFollowupDamage =
        won &&
        (next?.type === "damage" || next?.type === "constrict") &&
        next.targetId === event.targetId;
      if (!hasFollowupDamage) {
        flushBatch();
      }
      continue;
    }

    if ((event.type === "stabilize" || event.type === "dying") && event.dice && event.dice.length > 0) {
      const batch = startBatch(event);
      const isSkill = event.check?.kind === "skill";
      const passed = event.check
        ? event.check.status === "success"
        : event.type === "stabilize";
      batch.stages.push({
        kind: isSkill ? "skill" : "special",
        dice: event.dice,
        bonus: event.bonus ?? 0,
        total: event.total ?? sumDice(event.dice) + (event.bonus ?? 0),
        dc: event.dc,
        outcome: passed ? "success" : "fail",
        label:
          event.check?.sourceLabel ??
          `${batch.actorName} · ${event.type === "stabilize" ? "Estabilizar" : "Morrendo"}`,
        modifiers: event.modifiers ?? event.check?.modifiers,
        appliedSummary: event.check?.appliedSummary,
      });
      flushBatch();
      continue;
    }

    if ((event.type === "skill" || event.type === "dice") && event.dice && event.dice.length > 0) {
      const check = event.check;
      const isFreeDice = event.type === "dice" || check?.kind === "special";
      const batch = startBatch(event);
      const dc = event.dc ?? check?.dc;
      const bonus = event.bonus ?? check?.bonus ?? 0;
      const total = event.total ?? sumDice(event.dice) + bonus;
      const outcome: DiceOutcome | undefined =
        dc !== undefined
          ? check
            ? check.status === "success"
              ? "success"
              : "fail"
            : total >= dc
              ? "success"
              : "fail"
          : undefined;
      const actorLabel =
        event.actorId && event.actorId !== "table"
          ? nameOf(combatants, event.actorId, "")
          : "";
      const sourceLabel = check?.sourceLabel || event.message || "Teste";
      const label =
        actorLabel && !sourceLabel.startsWith(actorLabel)
          ? `${actorLabel} · ${sourceLabel}`
          : sourceLabel;
      batch.stages.push({
        kind: isFreeDice ? "special" : "skill",
        dice: event.dice,
        bonus,
        total,
        ...(dc !== undefined ? { dc } : {}),
        ...(outcome ? { outcome } : {}),
        label,
        modifiers: event.modifiers ?? check?.modifiers,
        natural: event.natural ?? check?.natural,
        appliedSummary: check?.appliedSummary,
      });
      flushBatch();
      continue;
    }

    if ((event.type === "climb" || event.type === "climb-fail" || event.type === "hop-up" || event.type === "hop-up-fail" || event.type === "jump-down" || event.type === "jump-down-fail" || event.type === "long-jump" || event.type === "long-jump-fail") && event.dice && event.dice.length > 0) {
      const batch = startBatch(event);
      batch.stages.push({
        kind: "skill",
        dice: event.dice,
        bonus: event.bonus ?? 0,
        total: event.total ?? sumDice(event.dice) + (event.bonus ?? 0),
        dc: event.dc,
        outcome: event.type === "climb" || event.type === "hop-up" || event.type === "jump-down" || event.type === "long-jump" ? "success" : "fail",
        label: `${batch.actorName} · ${event.type.startsWith("hop-up") || event.type.startsWith("jump-down") || event.type.startsWith("long-jump") ? "Saltar" : "Escalar"}`,
        modifiers: event.modifiers,
      });
      const next = events[index + 1];
      if (next?.type !== "fall") flushBatch();
      continue;
    }

    if ((event.type === "fall" || event.type === "fall-impact") && event.dice && event.dice.length > 0) {
      if (!open) startBatch(event);
      open!.stages.push({
        kind: "damage",
        dice: event.dice,
        bonus: 0,
        total: event.total ?? sumDice(event.dice),
        label: event.type === "fall-impact" ? "Impacto de queda (opcional)" : event.nonlethal ? "Dano de queda (não letal)" : "Dano de queda",
        ...(event.nonlethal ? { nonlethal: true } : {}),
        ...(event.dealt !== undefined && event.dealt !== event.total
          ? { dealt: event.dealt, ...(event.type === "fall-impact" ? { drLabel: "Reflexos/defesas" } : {}) }
          : {}),
      });
      if (event.type === "fall-impact" && event.targetId && (event.dealt ?? 0) > 0) {
        const victim = combatants.find(c => c.id === event.targetId);
        // Landing already has its own 3D movement. Only play the victim
        // reaction / damage number and release held HP at this impact.
        open!.fx = {
          actorId: event.actorId, targetId: event.targetId, outcome: "hit",
          damage: event.dealt, gesture: false,
          killed: Boolean(victim?.conditions.includes("dead")),
        };
      }
      flushBatch();
      continue;
    }

    if ((event.type === "hit" || event.type === "miss") && event.dice && event.dice.length > 0) {
      const batch = startBatch(event);
      batch.stages.push({
        kind: "attack",
        dice: event.dice,
        bonus: event.bonus ?? 0,
        total: event.total ?? sumDice(event.dice) + (event.bonus ?? 0),
        dc: event.dc,
        outcome: event.type,
        label: attackLabel(batch.actorName, batch.targetName),
        modifiers: event.modifiers,
        cover: event.cover,
        ...(event.attackId ? { attackId: event.attackId } : {}),
        attackKind: event.attackKind,
      });
      if (event.type === "miss") flushBatch();
      continue;
    }

    if ((event.type === "crit" || event.type === "crit-fail") && event.dice && event.dice.length > 0) {
      if (!open) startBatch(event);
      const confirmed = event.type === "crit";
      if (confirmed && open!.stages[0]) {
        open!.stages[0]!.outcome = "crit";
      }
      open!.stages.push({
        kind: "confirm",
        dice: event.dice,
        bonus: event.bonus ?? 0,
        total: event.total ?? sumDice(event.dice) + (event.bonus ?? 0),
        dc: event.dc,
        outcome: confirmed ? "crit" : "fail",
        label: confirmed ? "Crítico confirmado" : "Crítico não confirmado",
        natural: event.natural,
      });
      continue;
    }

    if ((event.type === "sneak" || event.type === "nonlethal-strike") && event.dice && event.dice.length > 0) {
      if (!open) startBatch(event);
      open!.stages.push({
        kind: "sneak",
        dice: event.dice,
        bonus: event.bonus ?? 0,
        total: event.total ?? sumDice(event.dice),
        label: event.type === "nonlethal-strike" ? "Exaurir (não letal)" : "Ataque furtivo",
        ...(event.nonlethal ? { nonlethal: true } : {}),
      });
      continue;
    }

    if ((event.type === "damage" || event.type === "constrict") && event.dice && event.dice.length > 0) {
      if (!open) startBatch(event);
      const sneakTotal =
        event.type === "constrict"
          ? 0
          : open!.stages
              .filter((stage) => stage.kind === "sneak")
              .reduce((sum, stage) => sum + stage.total, 0);
      const total = (event.total ?? 0) - sneakTotal;
      const drReduced =
        event.dealt !== undefined &&
        event.total !== undefined &&
        event.dealt < event.total;
      open!.stages.push({
        kind: "damage",
        dice: event.dice,
        bonus: (event.bonus ?? 0) - sneakTotal,
        total,
        label:
          event.type === "constrict"
            ? "Constrição"
            : event.nonlethal
              ? "Dano não letal"
              : "Dano",
        ...(event.nonlethal ? { nonlethal: true } : {}),
        ...(drReduced ? { dealt: event.dealt, drLabel: event.drLabel } : {}),
      });
      const fxEvents: CombatEvent[] = [];
      const attack = open!.stages.find((stage) => stage.kind === "attack");
      if (attack) {
        fxEvents.push({
          type: attack.outcome === "miss" ? "miss" : "hit",
          actorId: open!.actorId,
          targetId: open!.targetId,
          ...(attack.attackId ? { attackId: attack.attackId } : {}),
          attackKind: attack.attackKind,
          dice: attack.dice,
          message: "",
        });
        if (attack.outcome === "crit") {
          fxEvents.push({ type: "crit", actorId: open!.actorId, targetId: open!.targetId, message: "" });
        }
      }
      fxEvents.push({
        type: "damage",
        actorId: open!.actorId,
        targetId: open!.targetId,
        ...(event.attackId ?? attack?.attackId ? { attackId: event.attackId ?? attack?.attackId } : {}),
        attackKind: event.attackKind ?? attack?.attackKind,
        total: event.total,
        dealt: event.dealt,
        drLabel: event.drLabel,
        ...(event.nonlethal ? { nonlethal: true } : {}),
        message: "",
      });
      const next = events[index + 1];
      const moreSameWhirlwindDamage =
        event.presentationGroup?.kind === "whirlwind" &&
        next?.type === "damage" &&
        next.targetId === open!.targetId &&
        next.presentationGroup?.id === event.presentationGroup.id &&
        Boolean(next.dice && next.dice.length > 0);
      if (moreSameWhirlwindDamage) {
        continue;
      }
      if (next?.type === "down" && next.targetId === open!.targetId) {
        fxEvents.push(next);
      }
      open!.fx = buildAttackFx(fxEvents, combatants)[0] ?? null;
      flushBatch();
      continue;
    }

    if (event.type === "heal" && event.dice && event.dice.length > 0) {
      const batch = startBatch(event);
      batch.stages.push({
        kind: "heal",
        dice: event.dice,
        bonus: event.bonus ?? 0,
        total: event.total ?? sumDice(event.dice) + (event.bonus ?? 0),
        label: `${batch.actorName} cura ${batch.targetName}`,
      });
      const actorId = event.actorId ?? lastCaster;
      batch.fx = {
        actorId,
        targetId: event.targetId ?? actorId ?? "",
        outcome: "hit",
        killed: false,
        support: true,
        // Na Cura Mórfica, o total é Concentração; logs antigos não
        // têm a quantidade de PV recuperada, então não a confundimos com o d20.
        healed: event.hpHealed ?? (event.tag === "morphic-heal" ? undefined : event.total ?? sumDice(event.dice) + (event.bonus ?? 0)),
        attackKind: "touch",
      };
      flushBatch();
    }
  }

  flushSegment();
  return segments.filter((segment) => segment.batches.length > 0 || Boolean(segment.actorId));
}

const FLIGHT_MOVE_EVENT_TYPES = new Set<CombatEvent["type"]>([
  "fly-takeoff",
  "fly",
  "fly-land",
  "fly-descent",
  "fly-stall",
  "fall",
]);

function eventFlightPath(event: CombatEvent): Position3D[] | null {
  if (event.flightPath && event.flightPath.length > 1) return event.flightPath;
  return null;
}

export function playbackSteps(events: CombatEvent[], combatants: Combatant[]): PlaybackStep[] {
  const steps: PlaybackStep[] = [];
  let chunk: CombatEvent[] = [];
  const flush = () => {
    if (chunk.length === 0) return;
    for (const segment of segmentByTurn(chunk, combatants)) {
      for (const batch of segment.batches) steps.push({ kind: "batch", batch });
    }
    chunk = [];
  };
  for (const event of events) {
    const fp = eventFlightPath(event);
    if (event.type === "move" && event.actorId && ((event.path && event.path.length > 1) || fp)) {
      flush();
      const path = event.path && event.path.length > 1 ? event.path : fp!.map((p) => ({ x: p.x, y: p.y }));
      steps.push({ kind: "move", actorId: event.actorId, path, ...(fp ? { flightPath: fp } : {}), tag: event.tag });
      continue;
    }
    if (FLIGHT_MOVE_EVENT_TYPES.has(event.type) && event.actorId && fp) {
      if (event.dice && event.dice.length > 0) {
        chunk.push(event);
      }
      flush();
      const path = fp.map((p) => ({ x: p.x, y: p.y }));
      const tag =
        event.tag ??
        (event.type === "fall" || event.type === "fly-stall" ? "fall" : "fly");
      steps.push({ kind: "move", actorId: event.actorId, path, flightPath: fp, tag });
      continue;
    }
    if ((event.type === "climb" || event.type === "climb-fail" || event.type === "hop-up" || event.type === "hop-up-fail" || event.type === "jump-down" || event.type === "jump-down-fail" || event.type === "long-jump" || event.type === "long-jump-fail") && event.actorId && event.path && event.path.length > 1) {
      // Primeiro rola o d20 de Escalar/Saltar; depois anima a ação autorizada no 3D.
      chunk.push(event);
      flush();
      steps.push({ kind: "move", actorId: event.actorId, path: event.path, tag: event.tag ?? "climb" });
      continue;
    }
    chunk.push(event);
  }
  flush();
  return steps;
}

export function positionsBeforePlayback(
  _combatants: Combatant[],
  events: CombatEvent[],
): Record<string, Position> {
  const held: Record<string, Position> = {};
  const seen = new Set<string>();
  for (const event of events) {
    const fp = eventFlightPath(event);
    const isMoveLike =
      event.type === "move" ||
      event.type === "climb" ||
      event.type === "climb-fail" ||
      event.type === "hop-up" ||
      event.type === "jump-down" ||
      event.type === "jump-down-fail" ||
      event.type === "long-jump" ||
      event.type === "long-jump-fail" ||
      FLIGHT_MOVE_EVENT_TYPES.has(event.type);
    if (!isMoveLike || !event.actorId) continue;
    const startPos =
      fp?.[0]
        ? { x: fp[0].x, y: fp[0].y }
        : event.path && event.path.length >= 2
          ? event.path[0]
          : null;
    if (!startPos) continue;
    if (seen.has(event.actorId)) continue;
    seen.add(event.actorId);
    held[event.actorId] = { ...startPos };
  }
  return held;
}

export function elevationsBeforePlayback(
  _combatants: Combatant[],
  events: CombatEvent[],
): Record<string, number> {
  const held: Record<string, number> = {};
  const seen = new Set<string>();
  for (const event of events) {
    const fp = eventFlightPath(event);
    if (!fp || !event.actorId || seen.has(event.actorId)) continue;
    seen.add(event.actorId);
    held[event.actorId] = fp[0]!.elevationFeet;
  }
  return held;
}

export function logUsesExplicitSeq(log: readonly CombatEvent[]): boolean {
  return log.some((event) => event.seq !== undefined);
}

/**
 * Retorna apenas os eventos ainda não processados pelo playback visual.
 * Quando o log usa `seq` explícito (projeções filtradas por Fog of War), filtra por `seq > seqSeen`
 * para que eventos antigos re-revelados ao acender/apagar luz nunca rebobinem posições já concluídas.
 */
export function unseenEventsForPlayback(
  log: readonly CombatEvent[],
  logSeen: number,
  seqSeen: number,
): CombatEvent[] {
  if (logUsesExplicitSeq(log)) {
    return log.filter((event, index) => (event.seq ?? index) > seqSeen);
  }
  return log.slice(logSeen);
}

export function initialSeenLog(combat: Pick<CombatState, "round" | "log">): number {
  return combat.round <= 1 ? 0 : combat.log.length;
}

export function turnPassedSinceDice(log: CombatEvent[]): boolean {
  for (let index = log.length - 1; index >= 0; index--) {
    const event = log[index]!;
    if (event.type === "turn") return true;
    if (event.dice && event.dice.length > 0) return false;
  }
  return false;
}

export function batchNeedsDamagePause(batch: DiceBatch): boolean {
  const attack = batch.stages.find((stage) => stage.kind === "attack");
  if (!attack) return false;
  if (attack.outcome === "miss") return false;
  return batch.stages.some((stage) => stage.kind === "damage" || stage.kind === "sneak" || stage.kind === "confirm");
}
