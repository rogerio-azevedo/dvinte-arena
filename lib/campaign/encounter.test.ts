import { describe, expect, test } from "vitest";
import { stepMonsterAction } from "@/lib/ai/tactics";
import { generateCharacter } from "@/lib/game/generate-character";
import { applyAction, currentActor, getLegalActions } from "@/lib/rules/combat/engine";
import { applyGrimoireCommand } from "@/lib/server/grimoire";
import type {CharacterBuild} from "@/lib/rules/types";
import { canAct } from "@/lib/rules/conditions";
import {
  buildCampaignChapterCombat,
  planCampaignEncounter,
  planChapter01Wolves,
  validateEncounterLayout,
} from "./encounter";
import { buildPilotRoster, defaultPilotParty } from "./party";
import { FIRST_CHAPTER_ID, getCampaignChapter } from "./valdoria";

describe("Campaign Chapter 1 encounter builder", () => {
  const ch1 = getCampaignChapter(FIRST_CHAPTER_ID)!;

  test("chapter 1 layout has valid bounds, obstacles, non-overlapping spawns and full connectivity", () => {
    const result = validateEncounterLayout(ch1.encounter!);
    expect(result).toEqual({ valid: true, errors: [] });
    expect(ch1.encounter!.map.background).toBe("/maps/clareira.jpg");
  });

  test("validateEncounterLayout flags spawns on walls, duplicates and isolated positions", () => {
    const base = ch1.encounter!;
    const bad = validateEncounterLayout({
      ...base,
      partySpawns: [{ x: 7, y: 4 }],
      enemySpawns: [{ x: 7, y: 4 }, { x: 99, y: 0 }],
    });
    expect(bad.valid).toBe(false);
    expect(bad.errors.length).toBeGreaterThanOrEqual(3);

    const walledOff = validateEncounterLayout({
      ...base,
      map: {
        ...base.map,
        width: 4,
        height: 4,
        walls: ["1,0", "1,1", "1,2", "1,3"],
      },
      partySpawns: [{ x: 0, y: 1 }],
      enemySpawns: [{ x: 2, y: 1 }],
    });
    expect(walledOff.valid).toBe(false);
    expect(walledOff.errors.some((e) => e.includes("isolado"))).toBe(true);
  });

  test("scales wolves deterministically for party sizes 1..6 and higher levels", () => {
    const roster = buildPilotRoster();
    expect(planChapter01Wolves(roster.slice(0, 1))).toHaveLength(1);
    expect(planChapter01Wolves(roster.slice(0, 2))).toHaveLength(2);
    expect(planChapter01Wolves(roster.slice(0, 4))).toHaveLength(2);
    expect(planChapter01Wolves(roster.slice(0, 6))).toHaveLength(3);

    const highLevelParty = [
      generateCharacter({ level: 3, classId: "fighter", seed: 11 }),
      generateCharacter({ level: 3, classId: "cleric", seed: 22 }),
      generateCharacter({ level: 3, classId: "wizard", seed: 33 }),
    ];
    const scaled = planChapter01Wolves(highLevelParty);
    expect(scaled[0]?.templateId).toBe("dire-wolf");
    expect(scaled).toHaveLength(3);
  });

  test("is strictly deterministic for identical party and attempt", () => {
    const party = defaultPilotParty();
    const first = buildCampaignChapterCombat({ chapter: ch1, party, attempt: 1 });
    const second = buildCampaignChapterCombat({ chapter: ch1, party, attempt: 1 });

    expect(first.plan).toEqual(second.plan);
    expect(first.combat.seed).toBe(second.combat.seed);
    expect(first.combat.initiative).toEqual(second.combat.initiative);
    expect(first.combat.combatants.map((c) => ({ id: c.id, name: c.name, pos: c.position, hp: c.hp }))).toEqual(
      second.combat.combatants.map((c) => ({ id: c.id, name: c.name, pos: c.position, hp: c.hp })),
    );
  });

  test("refuses to start a locked chapter", () => {
    const locked = {
      ...ch1,
      id: "ch-locked-fixture",
      status: "locked" as const,
      encounter: undefined,
      journey: undefined,
    };
    expect(() =>
      buildCampaignChapterCombat({ chapter: locked, party: defaultPilotParty(), attempt: 1 }),
    ).toThrow(/bloqueado/i);
  });

  test("chapter 1 wolf encounter runs cleanly with combat engine and monster AI", () => {
    const party = defaultPilotParty();
    const plan = planCampaignEncounter(ch1, party, 1);
    expect(plan.units.every((u) => u.templateId === "wolf")).toBe(true);

    let { combat } = buildCampaignChapterCombat({ chapter: ch1, party, attempt: 1 });
    let guard = 0;
    while (combat.status === "active" && guard < 120) {
      guard += 1;
      if (combat.pendingAoo) {
        combat = applyAction(
          combat,
          { type: "decline-aoo", actorId: combat.pendingAoo.reactorId },
          { aooMode: "prompt" },
        );
        continue;
      }
      const actor = currentActor(combat);
      if (actor.team === "monsters" && canAct(actor)) {
        combat = stepMonsterAction(combat, { aooMode: "prompt" });
        continue;
      }
      const legal = getLegalActions(combat, actor.id);
      const action =
        legal.find((a) => a.type === "attack" || a.type === "charge") ??
        legal.find((a) => a.type === "move") ??
        legal.find((a) => a.type === "end-turn")!;
      combat = applyAction(combat, action, { aooMode: "prompt" });
    }

    expect(["party_won", "party_lost", "active"]).toContain(combat.status);
    expect(combat.log.length).toBeGreaterThan(0);
    expect(combat.combatants.filter((c) => c.team === "monsters").every((m) => m.miniId === "wolf")).toBe(true);
  });
});

test("História não reabre Metamagia Divina nem preparo convencional a cada encontro",()=>{
  const cleric:CharacterBuild={
    id:"story-qa",ownerId:"qa",name:"Clérigo QA",raceId:"human",classId:"cleric", level:13,
    alignment:"NB",deityId:"pelor",domains:["domain:sun"],baseScores:{str:14,dex:12,con:14,int:10,wis:18,cha:18},
    levelScores:{wis:3},skillRanks:{concentration:16},weaponId:"mace",armorId:null,shieldId:null,xp:78000,
    feats:["extend-spell","persistent-spell","divine-metamagic","extra-turning"],divineMetamagicFeatId:"persistent-spell",
    spells:["bless"],grimoire:{preparedSpells:{"1":["bless"]},revision:1},
  };
  const prepared=applyGrimoireCommand(cleric,{action:"prepare",spellId:"bless",slotCircle:7,metamagicFeatId:"persistent-spell"});
  if(!prepared.ok) throw new Error(prepared.error);
  const result=buildCampaignChapterCombat({chapter:getCampaignChapter(FIRST_CHAPTER_ID)!,party:[prepared.build],attempt:1});
  const hero=result.combat.combatants.find(c=>c.id===cleric.id)!;
  expect(hero.divineMetamagicFeatId).toBeUndefined();
  expect(hero.turnUndeadRemaining).toBeUndefined();
  expect(hero.preparedEntries?.find(e=>e.preparedMetamagic)).toMatchObject({executable:false});
  expect(hero.preparedEntries?.find(e=>e.circle===1)).toMatchObject({executable:true,spent:false});
  expect(hero.spells.find(s=>s.id==="bless")?.remaining).toBe(1);
});
