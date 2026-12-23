import { combatantFromBuild, summarizeBuild } from "@/lib/game/build-character";
import { resolveSavingThrow } from "@/lib/rules/checks";
import { applyAction, currentActor, startCombat } from "@/lib/rules/combat/engine";
import { cleanupInvalidHolds } from "@/lib/rules/combat/maneuvers";
import { addCondition, hasCondition, removeCondition } from "@/lib/rules/conditions";
import { createRng, parseDice, restoreRng, rollD20, rollDice } from "@/lib/rules/dice";
import {
  footprintCells,
  footprintSupported,
  occupiedTerrainKeys,
  validateTerrainLayout,
} from "@/lib/rules/terrain";
import { keyOf } from "@/lib/rules/grid";
import type {
  ActiveEffect,
  ArenaMap,
  CharacterBuild,
  CheckOutcome,
  CombatState,
  Combatant,
  Condition,
  HeroVitals,
  Position,
} from "@/lib/rules/types";
import {
  createCampSceneState,
  type TableSceneState,
} from "@/lib/tabletop/scene";
import { buildCombatantFromUnit, summarizeEncounterUnit } from "./creatures";
import { getGmMapPreset, hasGmMapPreset } from "./presets";
import type {
  GmAdHocCheckInput,
  GmAdHocCheckResult,
  GmCreatureSpec,
  GmEncounterDraft,
  GmEncounterRevisionData,
  GmEncounterRunData,
  GmHeroMemberView,
  GmIntervention,
  GmSessionSceneState,
  GmUnitControl,
} from "./types";

const PERSISTENT_OUT_OF_COMBAT_CONDITIONS = new Set<Condition>([
  "prone",
  "dying",
  "stable",
  "dead",
  "disabled",
  "unconscious",
  "fatigued",
  "paralyzed",
  "shaken",
  "entangled",
]);

export function initialHeroVitals(build: CharacterBuild, nowIso: string): HeroVitals {
  const c = combatantFromBuild(build, { x: 0, y: 0 });
  return {
    currentHp: c.maxHp,
    maxHpSnapshot: c.maxHp,
    conditions: [],
    activeEffects: [],
    updatedAt: nowIso,
  };
}

export function extractHeroVitals(combatant: Combatant, nowIso: string): HeroVitals {
  return {
    currentHp: combatant.hp,
    maxHpSnapshot: combatant.maxHp,
    conditions: combatant.conditions.filter((c) => PERSISTENT_OUT_OF_COMBAT_CONDITIONS.has(c)),
    activeEffects: structuredClone(combatant.activeEffects ?? []),
    updatedAt: nowIso,
  };
}

export function applyHeroVitalsToCombatant(combatant: Combatant, vitals?: HeroVitals | null): void {
  if (!vitals) return;
  combatant.hp = Math.min(combatant.maxHp, vitals.currentHp);
  for (const cond of vitals.conditions) {
    addCondition(combatant, cond);
  }
  if (vitals.activeEffects?.length) {
    combatant.activeEffects = structuredClone(vitals.activeEffects);
  }
  syncHpConditions(combatant);
}

export function syncHpConditions(combatant: Combatant): void {
  if (combatant.hp <= -10) {
    combatant.conditions = ["dead"];
    combatant.activeEffects = [];
    return;
  }
  removeCondition(combatant, "dead");
  if (combatant.hp < 0) {
    removeCondition(combatant, "disabled");
    addCondition(combatant, "unconscious");
    if (!hasCondition(combatant, "stable")) {
      addCondition(combatant, "dying");
    }
    return;
  }
  removeCondition(combatant, "dying");
  removeCondition(combatant, "stable");
  removeCondition(combatant, "unconscious");
  if (combatant.hp === 0) {
    addCondition(combatant, "disabled");
  } else {
    removeCondition(combatant, "disabled");
  }
}

function cellKeysFor(map: ArenaMap, anchor: Position, size: Combatant["size"]): string[] {
  return (map.terrainLayout ? footprintCells(anchor, size) : [anchor]).map(keyOf);
}

function canPlaceOnMap(
  map: ArenaMap,
  anchor: Position,
  size: Combatant["size"],
  occupied: ReadonlySet<string>,
): boolean {
  if (!footprintSupported(map, anchor, size)) return false;
  return cellKeysFor(map, anchor, size).every((cell) => !occupied.has(cell));
}

export function validateEncounterDraft(
  draft: GmEncounterDraft,
  creatures: Record<string, GmCreatureSpec>,
): string[] {
  const errors: string[] = [];
  if (!hasGmMapPreset(draft.mapPresetId)) {
    errors.push(`Preset de mapa desconhecido: ${draft.mapPresetId}`);
    return errors;
  }
  const preset = getGmMapPreset(draft.mapPresetId);
  const map = preset.map;
  const terrainErrors = validateTerrainLayout(map);
  errors.push(...terrainErrors);

  const seenIds = new Set<string>();
  const occupiedVisible = new Set<string>();

  for (const unit of draft.units) {
    if (seenIds.has(unit.unitId)) {
      errors.push(`Unidade duplicada: ${unit.unitId}`);
    }
    seenIds.add(unit.unitId);

    if (unit.source.kind === "creature" && !creatures[unit.source.creatureId]) {
      errors.push(`Criatura da campanha não encontrada para "${unit.label}".`);
      continue;
    }

    let size: Combatant["size"] = "medium";
    try {
      size = summarizeEncounterUnit(unit, creatures).size;
    } catch {
      errors.push(`Monstro do catálogo inválido para "${unit.label}".`);
      continue;
    }

    if (!canPlaceOnMap(map, unit.position, size, unit.hidden ? new Set() : occupiedVisible)) {
      errors.push(
        `Posição (${unit.position.x}, ${unit.position.y}) inválida ou ocupada para "${unit.label}" (${size}).`,
      );
      continue;
    }

    if (!unit.hidden) {
      for (const cell of cellKeysFor(map, unit.position, size)) {
        occupiedVisible.add(cell);
      }
    }
  }

  return errors;
}

export function buildPublishedRevision(input: {
  encounterId: string;
  revisionNumber: number;
  draft: GmEncounterDraft;
  creatures: Record<string, GmCreatureSpec>;
  publishedAt: string;
}): GmEncounterRevisionData {
  const errors = validateEncounterDraft(input.draft, input.creatures);
  if (errors.length > 0) {
    throw new Error(errors[0]);
  }
  const preset = getGmMapPreset(input.draft.mapPresetId);
  const referenced: Record<string, GmCreatureSpec> = {};
  for (const unit of input.draft.units) {
    if (unit.source.kind === "creature") {
      const c = input.creatures[unit.source.creatureId];
      if (c) referenced[c.id] = structuredClone(c);
    }
  }
  return {
    schemaVersion: 1,
    encounterId: input.encounterId,
    revisionNumber: input.revisionNumber,
    publishedAt: input.publishedAt,
    draft: structuredClone(input.draft),
    map: structuredClone(preset.map),
    ...(preset.scenePreset ? { scenePreset: preset.scenePreset } : {}),
    creatureSnapshots: referenced,
  };
}

export function buildSessionSceneState(
  mapPresetId: string,
  heroes: readonly GmHeroMemberView[],
  seed: number,
): GmSessionSceneState {
  const preset = getGmMapPreset(mapPresetId);
  const builds = heroes.map((h) => ({ ...structuredClone(h.build), id: h.heroId, ownerId: h.userId }));
  const baseScene = createCampSceneState(builds, seed);
  const placements: TableSceneState["placements"] = {};
  builds.forEach((hero, index) => {
    const existing = baseScene.placements[hero.id];
    const spawn =
      mapPresetId === "camp-night" && existing
        ? existing.position
        : preset.defaultPartySpawns[index] ?? { x: 2 + (index % 3), y: 2 + index };
    placements[hero.id] = {
      heroId: hero.id,
      position: { ...spawn },
      facing: existing?.facing ?? 90,
      stance: mapPresetId === "camp-night" ? (existing?.stance ?? "awake") : "awake",
    };
  });

  const sceneState: TableSceneState = {
    ...baseScene,
    sceneId: `scene-${mapPresetId}`,
    title: preset.name,
    map: structuredClone(preset.map),
    party: builds,
    placements,
  };

  return {
    schemaVersion: 1,
    mapPresetId: preset.id,
    ...(preset.scenePreset ? { scenePreset: preset.scenePreset } : {}),
    sceneState,
    activeAmbientLoops: mapPresetId === "camp-night" ? ["campfire-loop", "night-forest-loop"] : [],
    ambientVolume: 0.32,
  };
}

function findNearestFreeSquare(
  map: ArenaMap,
  preferred: Position,
  size: Combatant["size"],
  occupied: Set<string>,
): Position {
  if (canPlaceOnMap(map, preferred, size, occupied)) return { ...preferred };
  for (let radius = 1; radius <= Math.max(map.width, map.height); radius += 1) {
    for (let dy = -radius; dy <= radius; dy += 1) {
      for (let dx = -radius; dx <= radius; dx += 1) {
        if (Math.abs(dx) !== radius && Math.abs(dy) !== radius) continue;
        const candidate = { x: preferred.x + dx, y: preferred.y + dy };
        if (canPlaceOnMap(map, candidate, size, occupied)) {
          return candidate;
        }
      }
    }
  }
  return { ...preferred };
}

/**
 * Inicia um encontro a partir de uma revisão publicada imutável.
 * Se `currentScene` for fornecida (e compatível ou com `fromCurrentScene: true`),
 * preserva posições exatas, `facing`, condição `prone` de quem estava dormindo e `HeroVitals`.
 */
export function startEncounterFromRevision(input: {
  revisionId: string;
  revision: GmEncounterRevisionData;
  heroes: readonly GmHeroMemberView[];
  seed: number;
  currentScene?: GmSessionSceneState | null;
  fromCurrentScene?: boolean;
}): GmEncounterRunData {
  const { revision, heroes, seed, currentScene, fromCurrentScene } = input;
  const preset = getGmMapPreset(revision.draft.mapPresetId);
  const useSceneMap = Boolean(fromCurrentScene && currentScene);
  const map = useSceneMap
    ? structuredClone(currentScene!.sceneState.map)
    : structuredClone(revision.map);
  const scenePreset = useSceneMap ? currentScene!.scenePreset : revision.scenePreset;
  const mapPresetId = useSceneMap ? currentScene!.mapPresetId : revision.draft.mapPresetId;

  const occupied = new Set<string>();
  const partyCombatants: Combatant[] = [];
  const sleepingIds = new Set<string>();

  heroes.forEach((member, index) => {
    const buildCopy: CharacterBuild = {
      ...structuredClone(member.build),
      id: member.heroId,
      ownerId: member.userId,
    };
    const scenePlacement = useSceneMap ? currentScene?.sceneState.placements[member.heroId] : undefined;
    const preferred =
      scenePlacement?.position ??
      revision.draft.partySpawns?.[index] ??
      preset.defaultPartySpawns[index] ??
      { x: 1 + (index % 3), y: 2 + index * 2 };
    const pos = findNearestFreeSquare(map, preferred, "medium", occupied);
    const combatant = combatantFromBuild(buildCopy, pos);
    combatant.ownerId = member.userId;
    if (scenePlacement) {
      combatant.facing = scenePlacement.facing;
      if (scenePlacement.stance === "sleeping") {
        sleepingIds.add(combatant.id);
      }
    }
    applyHeroVitalsToCombatant(combatant, member.vitals);
    for (const cell of cellKeysFor(map, combatant.position, combatant.size)) {
      occupied.add(cell);
    }
    partyCombatants.push(combatant);
  });

  const visibleMonsters: Combatant[] = [];
  const visibleAllies: Combatant[] = [];
  const hiddenUnits: GmEncounterRunData["hiddenUnits"] = [];
  const unitControl: Record<string, GmUnitControl> = {};

  for (const unit of revision.draft.units) {
    if (unit.hidden) {
      hiddenUnits.push(structuredClone(unit));
      continue;
    }
    const base = buildCombatantFromUnit(unit, revision.creatureSnapshots, unit.position);
    const pos = findNearestFreeSquare(map, unit.position, base.size, occupied);
    base.position = pos;
    for (const cell of cellKeysFor(map, base.position, base.size)) {
      occupied.add(cell);
    }
    unitControl[base.id] = unit.control;
    if (base.team === "party") {
      visibleAllies.push(base);
    } else {
      visibleMonsters.push(base);
    }
  }

  const combat = startCombat({
    seed,
    party: [...partyCombatants, ...visibleAllies],
    monsters: visibleMonsters,
    map,
    rulesVersion: "checks-v3",
    aiDifficulty: revision.draft.aiDifficulty,
    endPolicy: "manual-gm",
  });

  // Preservar facing e estado `prone` de heróis pegos dormindo na cena
  for (const combatant of combat.combatants) {
    if (useSceneMap) {
      const placement = currentScene?.sceneState.placements[combatant.id];
      if (placement) combatant.facing = placement.facing;
    }
    if (sleepingIds.has(combatant.id)) {
      addCondition(combatant, "prone");
    }
  }

  return {
    schemaVersion: 1,
    encounterId: revision.encounterId,
    revisionId: input.revisionId,
    revisionNumber: revision.revisionNumber,
    title: revision.draft.title,
    mapPresetId,
    ...(scenePreset ? { scenePreset } : {}),
    combat,
    unitControl,
    hiddenUnits,
    creatureSnapshots: structuredClone(revision.creatureSnapshots),
  };
}

/**
 * Intervenção explícita e auditada do Mestre (nunca forja ação normal para burlar invariantes).
 * Bloqueada enquanto houver reação (pendingAoo) em resolução.
 */
export function applyGmIntervention(
  run: GmEncounterRunData,
  intervention: GmIntervention,
  nowIso: string,
): { run: GmEncounterRunData; summary: string; before: Record<string, unknown>; after: Record<string, unknown> } {
  const next = structuredClone(run);
  const combat = next.combat;
  if (combat.pendingAoo) {
    throw new Error("Resolva ou recuse o Ataque de Oportunidade pendente antes de intervir.");
  }

  switch (intervention.kind) {
    case "adjust_hp": {
      const target = combat.combatants.find((c) => c.id === intervention.combatantId);
      if (!target) throw new Error("Combatente não encontrado.");
      const beforeHp = target.hp;
      const beforeConds = [...target.conditions];
      if (intervention.setHp !== undefined) {
        target.hp = Math.max(-20, Math.min(target.maxHp, intervention.setHp));
      } else if (intervention.delta !== undefined) {
        target.hp = Math.max(-20, Math.min(target.maxHp, target.hp + intervention.delta));
      } else {
        throw new Error("Informe delta ou setHp.");
      }
      syncHpConditions(target);
      cleanupInvalidHolds(combat);
      const summary = `[Mestre] PV de ${target.name}: ${beforeHp} → ${target.hp} (${intervention.reason})`;
      combat.log.push({
        type: "gm-intervention",
        targetId: target.id,
        message:
          target.team === "party"
            ? summary
            : `[Mestre] Ajustou a condição física de ${target.name} (${intervention.reason}).`,
      });
      return {
        run: next,
        summary,
        before: { hp: beforeHp, conditions: beforeConds },
        after: { hp: target.hp, conditions: [...target.conditions] },
      };
    }

    case "add_condition": {
      const target = combat.combatants.find((c) => c.id === intervention.combatantId);
      if (!target) throw new Error("Combatente não encontrado.");
      const beforeConds = [...target.conditions];
      addCondition(target, intervention.condition);
      if (intervention.durationRounds) {
        const eff: ActiveEffect = {
          id: `gm-eff-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          effectSpecId: `gm:${intervention.condition}`,
          rulesVersion: combat.rulesVersion,
          appliedRound: combat.round,
          durationRounds: intervention.durationRounds,
          remainingRounds: intervention.durationRounds,
          conditions: [intervention.condition],
          label: intervention.label ?? intervention.condition,
        };
        target.activeEffects = [...(target.activeEffects ?? []), eff];
      }
      cleanupInvalidHolds(combat);
      const summary = `[Mestre] Aplicou "${intervention.condition}" em ${target.name} (${intervention.reason}).`;
      combat.log.push({ type: "gm-intervention", targetId: target.id, message: summary });
      return {
        run: next,
        summary,
        before: { conditions: beforeConds },
        after: { conditions: [...target.conditions] },
      };
    }

    case "remove_condition": {
      const target = combat.combatants.find((c) => c.id === intervention.combatantId);
      if (!target) throw new Error("Combatente não encontrado.");
      const beforeConds = [...target.conditions];
      removeCondition(target, intervention.condition);
      if (target.activeEffects?.length) {
        target.activeEffects = target.activeEffects.filter(
          (eff) => !eff.conditions.includes(intervention.condition),
        );
      }
      const summary = `[Mestre] Removeu "${intervention.condition}" de ${target.name} (${intervention.reason}).`;
      combat.log.push({ type: "gm-intervention", targetId: target.id, message: summary });
      return {
        run: next,
        summary,
        before: { conditions: beforeConds },
        after: { conditions: [...target.conditions] },
      };
    }

    case "move_token": {
      const target = combat.combatants.find((c) => c.id === intervention.combatantId);
      if (!target) throw new Error("Combatente não encontrado.");
      const occupied = occupiedTerrainKeys(combat, target.id);
      if (!canPlaceOnMap(combat.map, intervention.position, target.size, occupied)) {
        throw new Error("Célula de destino bloqueada, sem apoio ou ocupada.");
      }
      const beforePos = { ...target.position };
      target.position = { ...intervention.position };
      cleanupInvalidHolds(combat);
      const summary = `[Mestre] Reposicionou ${target.name} para (${target.position.x}, ${target.position.y}) (${intervention.reason}).`;
      combat.log.push({ type: "gm-intervention", targetId: target.id, message: summary });
      return {
        run: next,
        summary,
        before: { position: beforePos },
        after: { position: { ...target.position } },
      };
    }

    case "set_initiative": {
      const entry = combat.initiative.find((item) => item.id === intervention.combatantId);
      if (!entry) throw new Error("Combatente não encontrado na iniciativa.");
      const activeId = combat.initiative[combat.turnIndex]?.id;
      const beforeInit = entry.total;
      entry.total = intervention.total;
      combat.initiative.sort((a, b) => b.total - a.total || b.dex - a.dex);
      const nextIndex = combat.initiative.findIndex((item) => item.id === activeId);
      if (nextIndex >= 0) combat.turnIndex = nextIndex;
      const target = combat.combatants.find((c) => c.id === entry.id);
      const summary = `[Mestre] Iniciativa de ${target?.name ?? entry.id}: ${beforeInit} → ${entry.total} (${intervention.reason}).`;
      combat.log.push({ type: "gm-intervention", targetId: entry.id, message: summary });
      return {
        run: next,
        summary,
        before: { initiative: beforeInit },
        after: { initiative: entry.total },
      };
    }

    case "reveal_unit": {
      const idx = next.hiddenUnits.findIndex((u) => u.unitId === intervention.unitId);
      if (idx < 0) throw new Error("Reforço oculto não encontrado.");
      const unit = next.hiddenUnits[idx]!;
      const occupied = occupiedTerrainKeys(combat);
      const base = buildCombatantFromUnit(unit, next.creatureSnapshots, intervention.position ?? unit.position);
      const pos = findNearestFreeSquare(
        combat.map,
        intervention.position ?? unit.position,
        base.size,
        occupied,
      );
      base.position = pos;
      base.flatFooted = true;
      const rng = restoreRng(combat.rngState);
      const roll = rollD20(rng);
      const total = roll + base.initiativeBonus;
      combat.rngState = rng.state();

      const activeId = combat.initiative[combat.turnIndex]?.id;
      combat.combatants.push(base);
      combat.initiative.push({ id: base.id, total, dex: base.abilities.dex });
      combat.initiative.sort((a, b) => b.total - a.total || b.dex - a.dex);
      const nextIndex = combat.initiative.findIndex((item) => item.id === activeId);
      if (nextIndex >= 0) combat.turnIndex = nextIndex;

      next.hiddenUnits.splice(idx, 1);
      next.unitControl[base.id] = unit.control;
      const summary = `[Reforço] ${base.name} surgiu no tabuleiro em (${pos.x}, ${pos.y}) com iniciativa ${total} (${intervention.reason}).`;
      combat.log.push({
        type: "reinforcement",
        actorId: base.id,
        dice: [{ sides: 20, value: roll }],
        bonus: base.initiativeBonus,
        total,
        message: summary,
      });
      return {
        run: next,
        summary,
        before: { hiddenUnitId: unit.unitId, revealed: false },
        after: { combatantId: base.id, position: pos, initiative: total, revealedAt: nowIso },
      };
    }

    case "skip_turn": {
      const actor = currentActor(combat);
      const advanced = applyAction(
        combat,
        { type: "end-turn", actorId: actor.id },
        { revealHpInLog: (t) => t.team === "party" },
      );
      const summary = `[Mestre] Encerrou o turno de ${actor.name} (${intervention.reason}).`;
      advanced.log.push({ type: "gm-intervention", actorId: actor.id, message: summary });
      next.combat = advanced;
      return {
        run: next,
        summary,
        before: { turnActorId: actor.id, round: combat.round },
        after: { turnActorId: currentActor(advanced).id, round: advanced.round },
      };
    }
  }
}

export function resolveAdHocCheck(input: {
  check: GmAdHocCheckInput;
  seed: number;
  combat?: CombatState | null;
  heroes: readonly GmHeroMemberView[];
}): GmAdHocCheckResult {
  const rng = createRng(input.seed);
  const { check } = input;

  if (check.mode === "dice") {
    const parsed = parseDice(check.expr);
    const rolled = rollDice(rng, check.expr);
    const dice = rolled.rolls.map((value) => ({ sides: parsed.sides, value }));
    const outcome: CheckOutcome = {
      kind: "special",
      subkind: "custom",
      actorId: "table",
      sourceLabel: check.label,
      dice,
      bonus: parsed.bonus,
      modifiers: parsed.bonus !== 0 ? [{ label: "bônus", value: parsed.bonus }] : [],
      total: rolled.total,
      status: "success",
      appliedSummary: `${check.expr} = ${rolled.total}`,
      rulesVersion: "checks-v3",
    };
    return {
      outcome,
      summary: `${check.label}: ${check.expr} → ${rolled.total} (${rolled.rolls.join(" + ")}${parsed.bonus ? ` ${parsed.bonus >= 0 ? "+" : ""}${parsed.bonus}` : ""})`,
    };
  }

  const combatTarget = input.combat?.combatants.find((c) => c.id === check.targetId);
  const heroTarget = input.heroes.find((h) => h.heroId === check.targetId);
  const combatant =
    combatTarget ??
    (heroTarget
      ? (() => {
          const c = combatantFromBuild({ ...heroTarget.build, id: heroTarget.heroId }, { x: 0, y: 0 });
          applyHeroVitalsToCombatant(c, heroTarget.vitals);
          return c;
        })()
      : null);

  if (!combatant) {
    throw new Error("Alvo do teste não encontrado na mesa.");
  }

  if (check.mode === "save") {
    const resolved = resolveSavingThrow(
      rng,
      combatant,
      check.saveType,
      check.dc,
      { sourceLabel: check.sourceLabel },
      { rulesVersion: "checks-v3" },
    );
    const appliedDamage = !resolved.passed && check.failDamage ? check.failDamage : undefined;
    if (appliedDamage) {
      resolved.outcome.appliedSummary = `Sofre ${appliedDamage} de dano`;
    } else if (!resolved.immune) {
      resolved.outcome.appliedSummary = resolved.passed ? "Sucesso" : "Falha";
    }
    const statusText = resolved.immune
      ? `Imune (${resolved.immuneReason})`
      : resolved.passed
        ? `Passou (${resolved.total} vs CD ${check.dc})`
        : `Falhou (${resolved.total} vs CD ${check.dc})${appliedDamage ? ` · ${appliedDamage} de dano` : ""}`;
    return {
      outcome: resolved.outcome,
      summary: `${combatant.name} — ${check.sourceLabel}: ${statusText}`,
      appliedDamage,
    };
  }

  // Skill check
  const summary = heroTarget ? summarizeBuild(heroTarget.build) : null;
  const skill = summary?.skills.find((s) => s.id === check.skillId);
  const bonus = skill?.total ?? 0;
  const skillName = skill?.name ?? check.skillId;
  const d20 = rollD20(rng);
  const total = d20 + bonus;
  const passed = total >= check.dc;
  const outcome: CheckOutcome = {
    kind: "skill",
    subkind: check.skillId,
    actorId: combatant.id,
    targetId: combatant.id,
    sourceLabel: `${check.sourceLabel} (${skillName})`,
    dice: [{ sides: 20, value: d20 }],
    bonus,
    modifiers: [{ label: skillName, value: bonus }],
    total,
    dc: check.dc,
    status: passed ? "success" : "fail",
    appliedSummary: passed ? "Sucesso" : "Falha",
    rulesVersion: "checks-v3",
  };
  return {
    outcome,
    summary: `${combatant.name} — ${check.sourceLabel} (${skillName}): d20 ${d20} ${bonus >= 0 ? "+" : ""}${bonus} = ${total} vs CD ${check.dc} (${passed ? "Sucesso" : "Falha"})`,
  };
}
