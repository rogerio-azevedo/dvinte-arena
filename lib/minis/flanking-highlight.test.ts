import { describe, expect, test } from "vitest";
import { makeCombatant } from "@/lib/rules/combat/factory";
import { getVisibleFlankingHints, startCombat, wouldFlank } from "@/lib/rules/combat/engine";
import { projectCombatForPlayer } from "@/lib/game/gm-campaign/projection";
import { DEFAULT_GM_CAMPAIGN_SETTINGS } from "@/lib/game/gm-campaign/types";
import { arenaPayload } from "@/lib/server/arena-payload";
import { projectCampaignCombatForViewer } from "@/lib/campaign/vision";
import type { ArenaMap, Combatant, CombatState, Team } from "@/lib/rules/types";
import { resolveBoardFlankedIds } from "./flanking-highlight";

const sword = { id: "sword", name: "Espada", kind: "melee" as const, damage: "1d8", damageType: "slashing" as const,
  critRange: 19, critMultiplier: 2, reachFeet: 5, rangeIncrement: 0, attackBonus: 0, damageBonus: 0 };
const make = (id: string, team: Team, x: number, y: number, extra?: Partial<Combatant>): Combatant => ({
  ...makeCombatant({ id, name: id, team, kind: team === "party" ? "pc" : "monster", position: { x, y },
    abilities: { str: 14, dex: 12, con: 14, int: 10, wis: 10, cha: 10 }, hp: 50, bab: 5, attacks: [sword], ownerId: team === "party" ? "player" : "opponent" }),
  ...extra,
});
const map: ArenaMap = { width: 14, height: 14, walls: [] };
const state = (units: Combatant[], m = map): CombatState => startCombat({
  seed: 7, party: units.filter(c => c.team === "party"), monsters: units.filter(c => c.team === "monsters"), map: m,
});
const targetIds = (s: CombatState, visible?: Set<string>) => new Set(getVisibleFlankingHints(s, visible).map(h => h.targetId));

describe("Aro de flanqueamento: física, condição e regra canônica", () => {
  test("qualquer lado pode ficar flanqueado antes do ataque e independe do turno", () => {
    const s = state([
      make("a", "party", 4, 5), make("b", "party", 6, 5), make("m", "monsters", 5, 5),
      make("h", "party", 10, 10), make("x", "monsters", 9, 10), make("y", "monsters", 11, 10),
    ]);
    expect(targetIds(s)).toEqual(new Set(["m", "h"]));
    for (const h of getVisibleFlankingHints(s)) {
      const a = s.combatants.find(c => c.id === h.attackerId)!;
      const t = s.combatants.find(c => c.id === h.targetId)!;
      expect(wouldFlank(s, a, a.position, t)).toBe(true);
    }
    s.turnIndex = (s.turnIndex + 1) % s.initiative.length;
    expect(targetIds(s)).toEqual(new Set(["m", "h"]));
    const b = s.combatants.find(c => c.id === "b")!;
    b.position = { x: 6, y: 6 };
    expect(targetIds(s)).toEqual(new Set(["h"]));
  });

  test("arqueiro, incapacitado, morto, amarrado e alvo imune não geram aro; recuperar/fim da condição restaura", () => {
    const s = state([make("a", "party", 4, 5), make("b", "party", 6, 5), make("m", "monsters", 5, 5)]);
    const b = s.combatants.find(c => c.id === "b")!, m = s.combatants.find(c => c.id === "m")!;
    expect(targetIds(s)).toEqual(new Set(["m"]));
    b.attacks = [{ ...sword, kind: "ranged", rangeIncrement: 60 }];
    expect(targetIds(s).size).toBe(0);
    b.attacks = [sword];
    b.conditions = ["stunned"];
    expect(targetIds(s).size).toBe(0);
    b.conditions = ["pinned"];
    expect(targetIds(s).size).toBe(0);
    b.conditions = [];
    expect(targetIds(s)).toEqual(new Set(["m"]));
    for (const imm of [{ creatureType: "Elemental" }, { swarm: true }, { amorphous: true }, { allAroundVision: true }, { improvedUncannyDodge: true, improvedUncannyDodgeLevel: 10 }]) {
      Object.assign(m, imm);
      expect(targetIds(s).size).toBe(0);
      for (const key of Object.keys(imm)) delete (m as unknown as Record<string, unknown>)[key];
    }
    m.creatureType = "Undead";
    expect(targetIds(s)).toEqual(new Set(["m"]));
    m.conditions = ["dead"]; m.hp = -10;
    expect(targetIds(s).size).toBe(0);
  });

  test("slots de pegada grande e elevação vêm do mesmo predicado do motor", () => {
    const terrainMap: ArenaMap = { ...map, terrainLayout: { version: 1, revision: "flank-qa", surfaces: [], solids: [], transitions: [] } };
    const s = state([
      make("a", "party", 4, 5), make("b", "party", 7, 5), make("big", "monsters", 5, 5, { size: "large", reachFeet: 10 }),
    ], terrainMap);
    const big = s.combatants.find(c => c.id === "big")!;
    const a = s.combatants.find(c => c.id === "a")!;
    const b = s.combatants.find(c => c.id === "b")!;
    // Across the footprint, the motor accepts or rejects; the preview must match precisely.
    expect(targetIds(s).has("big")).toBe(wouldFlank(s, a, a.position, big) || wouldFlank(s, b, b.position, big));
    b.position = { x: 10, y: 10 };
    expect(targetIds(s).has("big")).toBe(false);
    const largeAttackers = state([
      make("large", "party", 3, 5, { size: "large", reachFeet: 10 }),
      make("ally", "party", 6, 5),
      make("target", "monsters", 5, 5),
    ], terrainMap);
    expect(targetIds(largeAttackers)).toEqual(new Set(["target"]));
    const ally = largeAttackers.combatants.find(c => c.id === "ally")!;
    ally.flight = { schemaVersion: 1, mode: "flying", elevationFeet: 20, headingDeg: 0,
      sourceKind: "spell", sourceId: "fly", forwardMovedThisTurnFeet: 0,
      levelFeetSinceDescent: 0, straightFeetSinceTurn: 0 };
    expect(targetIds(largeAttackers).has("target")).toBe(false);
  });
});

describe("Flanking hints: observer projection and board privacy", () => {
  const fixture = () => state([make("hero", "party", 5, 5),
    make("visible", "monsters", 4, 5), make("secret", "monsters", 6, 5)]);
  test("Mesa mostra flanco por inimigos visíveis mesmo com ataques redigidos; ocultar um elimina o aro e toda referência", () => {
    const s = fixture();
    const settings = { ...DEFAULT_GM_CAMPAIGN_SETTINGS, showEnemyHpToPlayers: false };
    const full = projectCombatForPlayer(s, settings, new Set(), ["hero"], "player").combat;
    expect(full.combatants.find(c => c.id === "visible")?.attacks).toEqual([]);
    expect(resolveBoardFlankedIds({ combat: full })).toEqual(new Set(["hero"]));
    const hidden = projectCombatForPlayer(s, settings, new Set(["secret"]), ["hero"], "player").combat;
    expect(hidden.flankingHints).toEqual([]);
    expect(resolveBoardFlankedIds({ combat: hidden }).size).toBe(0);
    expect(JSON.stringify(hidden.flankingHints)).not.toContain("secret");
    expect(s.flankingHints).toBeUndefined();
  });

  test("Arena PvP/PvE, História e Local: invisibilidade sem percepção nunca muda a cor de uma vítima", () => {
    const s = fixture();
    const hidden = s.combatants.find(c => c.id === "secret")!;
    const visibleBefore = resolveBoardFlankedIds({ combat: s });
    expect(visibleBefore).toEqual(new Set(["hero"]));
    hidden.activeEffects = [{ id: "secret-invis", effectSpecId: "spell:invisibility", appliedRound: 1, remainingRounds: 10, conditions: [], label: "Invisibilidade" }];
    expect(resolveBoardFlankedIds({ combat: s }).size).toBe(0);
    expect(resolveBoardFlankedIds({ combat: s, gm: true })).toEqual(new Set(["hero"]));
    for (const mode of ["pvp", "multiplayer"] as const) {
      const view = arenaPayload({ id: "a", title: "a", mode, stage: 1, seed: 7, builds: [], combat: s,
        log: [], version: 1, settledStage: 0, reward: null, updatedAt: new Date(0), damageHistory: {}, trades: [] }, "player").combat;
      expect(view.flankingHints).toEqual([]);
      expect(resolveBoardFlankedIds({ combat: view }).size).toBe(0);
      expect(JSON.stringify(view.flankingHints)).not.toContain("secret");
    }
    const story = projectCampaignCombatForViewer({ combat: s, vision: null, viewerHeroIds: ["hero"] }).combat;
    expect(story.flankingHints).toEqual([]);
    expect(resolveBoardFlankedIds({ combat: story }).size).toBe(0);
  });

  test("DTO legado parcial não trava nem inventa ameaça ou marcador", () => {
    const raw = fixture();
    const half = structuredClone(raw);
    delete (half.combatants.find(c => c.id === "secret") as Partial<Combatant>).attacks;
    expect(getVisibleFlankingHints(half)).toEqual([]);
    delete (half.combatants.find(c => c.id === "visible") as Partial<Combatant>).conditions;
    expect(getVisibleFlankingHints(half)).toEqual([]);
    expect(resolveBoardFlankedIds({ combat: half }).size).toBe(0);
  });

  test("animação/mudança de visibilidade ou morte remove testemunhos sem revelar informação nova", () => {
    const raw = fixture(), projected = { ...raw, flankingHints: getVisibleFlankingHints(raw) };
    expect(resolveBoardFlankedIds({ combat: projected })).toEqual(new Set(["hero"]));
    expect(resolveBoardFlankedIds({ combat: projected, movingId: "secret" }).size).toBe(0);
    expect(resolveBoardFlankedIds({ combat: projected, renderedVisibleIds: new Set(["hero", "visible"]) }).size).toBe(0);
    expect(resolveBoardFlankedIds({ combat: projected, defeatedIds: ["hero"] }).size).toBe(0);
  });
});
