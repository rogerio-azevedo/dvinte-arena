import { describe, expect, test } from "vitest";
import { combatantFromBuild } from "@/lib/game/build-character";
import { extractHeroVitals, applyHeroVitalsToCombatant } from "@/lib/game/gm-campaign/engine";
import { makeCombatant } from "../combat/factory";
import { applyAction, startCombat } from "../combat/engine";
import type { CharacterBuild, CombatState } from "../types";
import { validateDivineMetamagic, metamagicDuration } from "./metamagic";

const scores = { str: 14, dex: 12, con: 14, int: 10, wis: 18, cha: 18 };
const persistent = { featId: "persistent-spell", paidWithDmm: true } as const;
const extend = { featId: "extend-spell", paidWithDmm: true } as const;
function build(featId = "persistent-spell"): CharacterBuild {
  return {
    id:"meta-fixture", name:"Clérigo teste", raceId:"human", classId:"cleric", level:13,
    alignment:"NB", deityId:"pelor", domains:["domain:sun"], baseScores:scores,
    levelScores:{wis:3}, skillRanks:{concentration:16}, feats:["extend-spell","persistent-spell","divine-metamagic","extra-turning","extra-turning"],
    divineMetamagicFeatId:featId, weaponId:"mace", armorId:"full-plate", shieldId:"heavy-steel",
    spells:["bless","bulls-strength"], xp:78000, goldCp:0, ownerId:"fixture",
    grimoire:{preparedSpells:{"1":["bless","bless","bless"],"2":["bulls-strength"]},domainPreparedSpells:{},revision:1},
  };
}
function fixture(featId?: string) {
  const hero = combatantFromBuild(build(featId),{x:2,y:2});
  const foe = makeCombatant({id:"foe",name:"Alvo",team:"monsters",kind:"monster",position:{x:10,y:10},abilities:scores,bab:0,hp:100,attacks:[]});
  const state = startCombat({seed:101, party:[hero],monsters:[foe],map:{width:18,height:12,walls:[]}});
  return {hero,state:advance(state,hero.id)};
}
function advance(state: CombatState, id: string) {
  let next = state;
  for(let i=0;i<5;i++) {
    const actorId = next.initiative[next.turnIndex].id;
    if(actorId === id && !next.combatants.find(c=>c.id===id)?.usedStandard) return next;
    next = applyAction(next,{type:"end-turn",actorId});
  }
  throw new Error("Turno não encontrado");
}
describe("Metamagia Divina no motor",()=>{
  test("persistente cobra 7, ocupa preparação exata, dura 24h, rejeita terceiro gasto e preserva saldo entre encontros",()=>{
    const {hero,state} = fixture();
    expect(hero.turnUndeadRemaining).toBe(15);
    let next=state;
    for(let i=0;i<2;i++) {
      const actor=next.combatants.find(c=>c.id===hero.id)!;
      const entry=actor.preparedEntries!.find(e=>e.spellId==="bless"&&!e.spent)!;
      next=applyAction(next,{type:"cast",actorId:hero.id,targetId:hero.id,spellId:"bless",preparedEntryId:entry.entryId,metamagic:persistent});
      const updated=next.combatants.find(c=>c.id===hero.id)!;
      expect(updated.turnUndeadRemaining).toBe(15-(i+1)*7);
      expect(updated.activeEffects?.find(e=>e.effectSpecId==="spell:bless")).toMatchObject({durationRounds:14400,durationKind:"hours-24",isPersistentSpell:true,metamagic:{turnUndeadSpent:7}});
      next=advance(next,hero.id);
    }
    const actor=next.combatants.find(c=>c.id===hero.id)!;
    const finalEntry=actor.preparedEntries!.find(e=>e.spellId==="bless"&&!e.spent)!;
    expect(()=>applyAction(next,{type:"cast",actorId:hero.id,targetId:hero.id,spellId:"bless",preparedEntryId:finalEntry.entryId,metamagic:persistent})).toThrow(/insuficientes/);
    expect(actor.turnUndeadRemaining).toBe(1);
    const vitals=extractHeroVitals(actor,"2026-12-26T00:00:00Z");
    const recreated=combatantFromBuild(build(),{x:2,y:2});
    applyHeroVitalsToCombatant(recreated,vitals);
    expect(recreated.turnUndeadRemaining).toBe(1);
    expect(recreated.turnUndeadSpent).toBe(14);
  });
  test("Estender permite toque, dobra duração e cobra 2; DMM não aceita troca de talento",()=>{
    const {hero,state}=fixture("extend-spell");
    const actor=state.combatants.find(c=>c.id===hero.id)!;
    const entry=actor.preparedEntries!.find(e=>e.spellId==="bulls-strength")!;
    expect(validateDivineMetamagic(actor,entry,persistent)).toMatch(/escolhido/);
    const next=applyAction(state,{type:"cast",actorId:hero.id,targetId:hero.id,spellId:"bulls-strength",preparedEntryId:entry.entryId,metamagic:extend});
    const updated=next.combatants.find(c=>c.id===hero.id)!;
    expect(updated.turnUndeadRemaining).toBe(13);
    expect(updated.activeEffects?.find(e=>e.effectSpecId==="spell:bulls-strength")).toMatchObject({durationRounds:260,metamagic:{featId:"extend-spell",turnUndeadSpent:2}});
  });
  test("persistente rejeita toque, arcana e magia não homologada; tempo não se torna permanente",()=>{
    const {hero}=fixture();
    const entry=hero.preparedEntries!.find(e=>e.spellId==="bulls-strength")!;
    expect(validateDivineMetamagic(hero,entry,persistent)).toMatch(/alcance/);
    expect(validateDivineMetamagic({...hero,casterProgressions:hero.casterProgressions!.map(p=>({...p,caster:"arcane"}))},entry,persistent)).toMatch(/divina/);
    expect(metamagicDuration(10,"rounds",persistent)).toMatchObject({durationKind:"hours-24",durationRounds:14400});
  });
});
