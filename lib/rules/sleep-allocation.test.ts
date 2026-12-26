import { describe, expect, test } from "vitest";
import { getMonster } from "@/lib/data/srd";
import { combatantFromBuild } from "@/lib/game/build-character";
import { defaultAerialDemoParty, startTacticalScenarioCombat, startArenaCombat } from "@/lib/game/arena-session";
import { projectCombatForPlayer } from "@/lib/game/gm-campaign/projection";
import { DEFAULT_GM_CAMPAIGN_SETTINGS } from "@/lib/game/gm-campaign/types";
import { evaluateMonsterActions, resolveAiVisibleEnemyIds } from "@/lib/ai/tactics";
import { applyAction, replayCombat, startCombat } from "./combat/engine";
import { makeCombatant } from "./combat/factory";
import { allocateSleepTargets, parseSrdHitDiceCount, srdSleepImmunity } from "./sleep-allocation";
import type { Combatant } from "./types";
import { createInitialSessionVisionState } from "./vision";

const map = { width: 14, height: 12, walls: [] };
const abilities = { str: 10, dex: 10, con: 10, int: 18, wis: 10, cha: 10 };
function mk(id: string, team: "party" | "monsters", x: number, y: number, hd: number, hp = 60): Combatant {
  return makeCombatant({ id, name: id, team, kind: "monster", position: { x,y }, abilities,
    hp, hitDiceCount: hd, bab: 1, attacks: [], intelligence: 16, creatureType: "Humanoid" });
}
function wizard() {
  const c = mk("wizard", "monsters", 1, 5, 3);
  c.spells = [{ id: "sleep", remaining: 1 }];
  c.spellSlots = [{ level: 1, max: 1, remaining: 1 }];
  c.spellcasting = "prepared";
  c.casterLevel = 3;
  return c;
}
function fixture(party: Combatant[], allies: Combatant[] = [], seed = 11) {
  const c = wizard();
  const s = startCombat({ seed, party, monsters: [c, ...allies], map, sleepAllocationVersion: "srd-hd-v1" });
  s.initiative.sort((a,b) => a.id === c.id ? -1 : b.id === c.id ? 1 : 0);
  return s;
}

describe("Sono — alocação SRD por DV reais", () => {
  test("extrai frações, dados compostos e falha fechada sem DV explícitos", () => {
    expect(parseSrdHitDiceCount("1/4 d8 (1 hp)")).toBe(.25);
    expect(parseSrdHitDiceCount("7d8 + 7d10 + 28 (103 hp)")).toBe(14);
    expect(parseSrdHitDiceCount("8d10+7d8+75 (155 hp)")).toBe(15);
    expect(parseSrdHitDiceCount("As master's HD")).toBeUndefined();
    expect(parseSrdHitDiceCount(getMonster("cave-troll").hitDice)).toBe(9);
    const build = {...defaultAerialDemoParty()[0], level: 13 };
    expect(combatantFromBuild(build, {x:1,y:1}).hitDiceCount).toBe(13);
  });

  test("aloca DV em ordem crescente, depois por distância; inclui aliado, exclui não alvos", () => {
    const focus = mk("focus", "party", 6,5, 2, 1);
    const ally = mk("ally", "monsters", 6,6, 1, 100);
    const low = mk("low", "party", 7,5, .5, 200);
    const tie = mk("tie", "party", 8,5, 2, 3);
    const undead = mk("undead", "party", 5,5, .25); undead.undead = true;
    const sleeping = mk("sleeping", "party", 5,6, .25); sleeping.conditions = ["unconscious"];
    const unknown = mk("unknown", "party", 5,4, .25); delete unknown.hitDiceCount;
    const high = mk("high", "party", 6,4, 8, 1);
    const state = fixture([focus, low, tie, undead, sleeping, unknown, high], [ally]);
    const selected = allocateSleepTargets(state, focus);
    expect(selected.map(c => c.id)).toEqual(["low","ally","focus"]);
    expect(selected.reduce((sum,c) => sum+c.hitDiceCount!,0)).toBe(3.5);
    const walled = { ...state, map: {...map, walls:["7,5"]} };
    expect(allocateSleepTargets(walled, focus).map(c => c.id)).not.toContain("tie");
  });

  test("save bem-sucedido ou RM não liberam DV para outras vítimas", () => {
    const resistant = mk("resistant", "party", 6,5, 3);
    resistant.spellResistance = 100;
    const overflow = mk("overflow", "party", 7,5, 3);
    let state = fixture([resistant, overflow]);
    const action = {type:"cast", actorId:"wizard", spellId:"sleep",targetId:"resistant"} as const;
    let next = applyAction(state, action);
    expect(next.log.some(e=>e.type==="spell-resistance" && e.targetId==="resistant")).toBe(true);
    expect(next.log.some(e=>e.type==="save" && e.targetId==="overflow")).toBe(false);
    expect(next.combatants.find(c=>c.id==="overflow")?.conditions).not.toContain("sleeping");
    resistant.spellResistance=0;
    resistant.saves.will=100;
    for(let seed=1;seed<30;seed++) {
      state=fixture([resistant,overflow],[],seed);
      next=applyAction(state,action);
      if(next.log.some(e=>e.type==="save" && e.targetId==="resistant" && e.check?.status==="success")) {
        expect(next.log.some(e=>e.type==="save" && e.targetId==="overflow")).toBe(false);
        expect(JSON.parse(JSON.stringify(next)).sleepAllocationVersion).toBe("srd-hd-v1");
        return;
      }
    }
    throw new Error("Nenhum save bem-sucedido");
  });

  test("imunidade de elfo não consome RNG nem retargeta; dragão, planta e limo são imunes", () => {
    const elf = mk("elf", "party", 6,5, 3); elf.raceId="elf";
    const overflow=mk("overflow","party",7,5,3);
    const state=fixture([elf,overflow]);
    const next=applyAction(state,{type:"cast",actorId:"wizard",spellId:"sleep",targetId:"elf"});
    expect(next.rngState).toBe(state.rngState);
    expect(next.log.find(e=>e.type==="save" && e.targetId==="elf")?.check?.status).toBe("immune");
    expect(next.log.some(e=>e.type==="save" && e.targetId==="overflow")).toBe(false);
    for(const type of ["Dragon","Plant","Ooze","Vermin"]) expect(srdSleepImmunity({...elf,raceId:"human",creatureType:type})).toBeTruthy();
  });

  test("IA usa a alocação percebida e penaliza atingir aliado sem consultar inimigo oculto", () => {
    const a=mk("a","party",6,5,3), b=mk("b","party",7,5,1), ally=mk("ally","monsters",6,6,2);
    a.saves.will=b.saves.will=ally.saves.will=-100;
    const state=fixture([a,b]);
    const score=(visibleEnemyIds: Set<string>)=>evaluateMonsterActions(state,{difficulty:"heroic",visibleEnemyIds}).candidates.find(c=>c.action.spellId==="sleep" && c.action.targetId==="a")!.score;
    const before=JSON.stringify(state);
    const single=score(new Set(["a"]));
    expect(single).toBeGreaterThan(0);
    expect(score(new Set(["a","b"]))).toBeGreaterThan(single);
    expect(JSON.stringify(state)).toBe(before);
    state.combatants.find(c=>c.id==="b")!.hitDiceCount=.25;
    state.combatants.find(c=>c.id==="b")!.saves.will=100;
    expect(score(new Set(["a"]))).toBe(single);
    state.combatants.push(ally);
    expect(score(new Set(["a"]))).toBe(0);
  });

  test("integra invisibilidade adjudicada: Sono não pontua alvo oculto até Ver o Invisível", () => {
    const a=mk("visible","party",6,5,3), b=mk("hidden","party",7,5,1);
    a.saves.will=b.saves.will=-100;
    b.activeEffects=[{id:"inv",effectSpecId:"spell:invisibility",appliedRound:1,conditions:[]}];
    const state=fixture([a,b]);
    const actor=state.combatants.find(c=>c.id==="wizard")!;
    const vision=createInitialSessionVisionState({enabled:true,mode:"party",ambientLight:"bright"});
    const score=()=>evaluateMonsterActions(state,{difficulty:"heroic",vision}).candidates.find(c=>c.action.spellId==="sleep" && c.action.targetId==="visible")!.score;
    expect([...resolveAiVisibleEnemyIds(state,actor,vision)!]).toEqual(["visible"]);
    const before=score();
    const hidden=state.combatants.find(c=>c.id==="hidden")!;
    hidden.hitDiceCount=.25;
    expect(score()).toBe(before);
    actor.activeEffects=[{id:"see",effectSpecId:"spell:see-invisibility",appliedRound:1,conditions:[]}];
    expect(resolveAiVisibleEnemyIds(state,actor,vision)).toEqual(new Set(["visible","hidden"]));
    expect(score()).toBeGreaterThan(before);
  });

  test("Arena padrão e Treino Tático entram com DV do catálogo; Mesa não revela DV de inimigo", () => {
    const builds = defaultAerialDemoParty();
    const normal = startArenaCombat({builds,stage:1,seed:41,autoMonsters:false}).combat;
    const tactical = startTacticalScenarioCombat({builds,scenarioId:"aerial-dragon",seed:41,autoMonsters:false}).combat;
    for (const combat of [normal,tactical]) {
      expect(combat.sleepAllocationVersion).toBe("srd-hd-wake-v2");
      for (const c of combat.combatants) {
        if (c.team==="party") expect(c.hitDiceCount).toBe(c.level);
        else expect(c.hitDiceCount).toBe(parseSrdHitDiceCount(getMonster(c.templateId!).hitDice));
      }
    }
    const projected=projectCombatForPlayer(tactical,{...DEFAULT_GM_CAMPAIGN_SETTINGS,showEnemyHpToPlayers:true});
    expect(projected.combat.combatants.find(c=>c.team==="monsters")?.hitDiceCount).toBeUndefined();
    expect(projected.combat.combatants.find(c=>c.team==="party")?.hitDiceCount).toBeDefined();
  });

  test("replay mantém marcador da regra; estados legados continuam sem marcador", () => {
    const party=[mk("a","party",6,5,3)];
    const input={seed:3,party,monsters:[wizard()],map,actions:[]};
    expect(replayCombat(input).sleepAllocationVersion).toBeUndefined();
    expect(replayCombat({...input,sleepAllocationVersion:"srd-hd-v1"}).sleepAllocationVersion).toBe("srd-hd-v1");
  });
});
