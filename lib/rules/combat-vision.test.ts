import { describe, expect, test } from "vitest";
import { resolveAiVisibleEnemyIds } from "@/lib/ai/tactics";
import { buildDelegatedPerceptionProjection, filterLegalActionsByPerception } from "@/lib/game/gm-copilot/delegation";
import type { GmEncounterRunData } from "@/lib/game/gm-campaign/types";
import { makeCombatant } from "./combat/factory";
import { startCombat } from "./combat/engine";
import { combatantVisionObserver } from "./combat-vision";
import { createInitialSessionVisionState } from "./vision";
import type { Combatant } from "./types";

function fixture() {
  const make = (id: string, team: Combatant["team"], x: number, y: number, templateId?: string) => makeCombatant({
    id, name: id, kind: "monster", team, position: { x, y }, templateId,
    abilities: { str: 12, dex: 10, con: 12, int: 10, wis: 10, cha: 10 }, hp: 20, bab: 2, attacks: [],
  });
  const a = make("actor", "monsters", 2, 2, "dire-bat");
  const grounded = make("hidden-ground", "party", 3, 2);
  const high = make("hidden-high", "party", 5, 2);
  high.flySpeed = 60; high.flyManeuverability = "good";
  high.flight = { schemaVersion: 1, mode: "flying", elevationFeet: 100, headingDeg: 0,
    forwardMovedThisTurnFeet: 0, levelFeetSinceDescent: 0, straightFeetSinceTurn: 0, sourceKind: "natural", sourceId: "natural" };
  const combat = startCombat({ seed: 1, party: [grounded, high], monsters: [a], map: { width: 12, height: 8, walls: [], ceilingFeet: 150 } });
  const actor = combat.combatants.find(c => c.id === "actor")!;
  const run: GmEncounterRunData = { schemaVersion: 1, encounterId: "fixture", revisionId: "rev", revisionNumber: 1,
    title: "Sentidos", mapPresetId: "blank:grid", combat, unitControl: {}, hiddenUnits: [], creatureSnapshots: {},
    vision: createInitialSessionVisionState({ enabled: true, mode: "party", ambientLight: "darkness" }) };
  const perceive = (policy: "combatant_perception" | "gm_tactical" = "combatant_perception") => buildDelegatedPerceptionProjection({ run, actor, visibilityPolicy: policy });
  return { combat, run, actor, perceive };
}

describe("Sentidos canônicos em IA e Copiloto", () => {
  test("Blindsense não fornece alvo exato mesmo adjacente; Blindsight só vê a entidade no alcance físico, não o alvo muito alto", () => {
    const { combat, run, actor, perceive } = fixture();
    expect(combatantVisionObserver(combat.map, actor).profile.blindsenseFeet).toBe(40);
    expect(resolveAiVisibleEnemyIds(combat, actor, run.vision)).toEqual(new Set());
    expect(perceive().perceivedCombatantIds).toEqual(new Set([actor.id]));
    expect(JSON.stringify(perceive().combatants)).not.toContain("hidden-ground");
    actor.templateId = "grimlock";
    actor.conditions = [];
    expect(combatantVisionObserver(combat.map, actor).profile.blinded).toBe(true);
    run.vision!.ambientLight = "bright";
    expect(resolveAiVisibleEnemyIds(combat, actor, run.vision)).toEqual(new Set(["hidden-ground"]));
    expect(perceive().perceivedCombatantIds).toEqual(new Set([actor.id, "hidden-ground"]));
    expect(filterLegalActionsByPerception([
      { type: "attack", actorId: actor.id, targetId: "hidden-ground" },
      { type: "attack", actorId: actor.id, targetId: "hidden-high" },
    ], actor.id, perceive()).map(a => a.targetId)).toEqual(["hidden-ground"]);
    expect(perceive("gm_tactical").perceivedCombatantIds.has("hidden-high")).toBe(true);
    actor.templateId = "gelatinous-cube";
    expect(combatantVisionObserver(combat.map, actor).profile.blinded).toBe(true);
    expect(combatantVisionObserver(combat.map, actor).profile.blindsightFeet).toBe(60);
  });

  test("IA e MCP não recebem ID ou ação contra invisível em luz plena sem sentido apropriado", () => {
    const { combat, run, actor, perceive } = fixture();
    run.vision!.ambientLight = "bright";
    const target = combat.combatants.find(c => c.id === "hidden-ground")!;
    target.activeEffects = [{ id: "synthetic-invisibility", effectSpecId: "spell:invisibility", appliedRound: 1, conditions: [] }];
    expect(resolveAiVisibleEnemyIds(combat, actor, run.vision)?.has(target.id)).toBe(false);
    expect(perceive().perceivedCombatantIds.has(target.id)).toBe(false);
    expect(JSON.stringify(perceive().combatants)).not.toContain(target.id);
    actor.activeEffects = [{ id: "synthetic-see", effectSpecId: "spell:see-invisibility", appliedRound: 1, conditions: [] }];
    expect(resolveAiVisibleEnemyIds(combat, actor, run.vision)?.has(target.id)).toBe(true);
    expect(perceive().perceivedCombatantIds.has(target.id)).toBe(true);
    expect(perceive("gm_tactical").perceivedCombatantIds.has(target.id)).toBe(true);
  });

  test("IA e MCP respeitam supressão de Ver o Invisível, recuperam fora do campo; Blindsight natural permanece", () => {
    const { combat, run, actor, perceive } = fixture();
    run.vision!.ambientLight = "bright";
    const target = combat.combatants.find(c => c.id === "hidden-ground")!;
    const emitter = combat.combatants.find(c => c.id === "hidden-high")!;
    emitter.flight = undefined;
    emitter.position = { x: 0, y: 2 };
    // Campo afeta observador a 10 pés, mas não o invisível a 15 pés.
    emitter.activeEffects = [{ id:"field",effectSpecId:"spell:antimagic-field",antimagicFieldRadiusFeet:10,remainingRounds:5,appliedRound:1,conditions:[] }];
    target.activeEffects = [{ id:"hidden",effectSpecId:"spell:invisibility",appliedRound:1,remainingRounds:5,conditions:[] }];
    actor.activeEffects = [{ id:"detector",effectSpecId:"spell:see-invisibility",appliedRound:1,remainingRounds:5,conditions:[] }];
    expect(resolveAiVisibleEnemyIds(combat,actor,run.vision)?.has(target.id)).toBe(false);
    expect(perceive().perceivedCombatantIds.has(target.id)).toBe(false);
    actor.position={x:4,y:2};
    expect(resolveAiVisibleEnemyIds(combat,actor,run.vision)?.has(target.id)).toBe(true);
    expect(perceive().perceivedCombatantIds.has(target.id)).toBe(true);
    actor.position={x:2,y:2}; actor.templateId="grimlock";
    expect(resolveAiVisibleEnemyIds(combat,actor,run.vision)?.has(target.id)).toBe(true);
    expect(perceive().perceivedCombatantIds.has(target.id)).toBe(true);
    expect(actor.activeEffects?.[0]?.remainingRounds).toBe(5);
  });

  test("sentido canônico de animal aliado/companheiro vem da espécie, nunca do miniId visual", () => {
    const { combat, actor } = fixture();
    actor.templateId = undefined;
    actor.miniId = "dire-bat"; // aparência não é origem de habilidade
    expect(combatantVisionObserver(combat.map, actor).profile.blindsenseFeet).toBeUndefined();
    actor.companionMeta = { companionId: "c1", ownerCombatantId: "owner", kind: "animal-companion", speciesId: "owl" };
    expect(combatantVisionObserver(combat.map, actor).profile.lowLightMultiplier).toBe(2);
  });
});
