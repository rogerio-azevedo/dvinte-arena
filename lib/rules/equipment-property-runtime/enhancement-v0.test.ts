import { describe, expect, it } from "vitest";
import { applyEconomyCommand } from "@/lib/server/economy";
import { equipItemByInstance } from "@/lib/game/inventory";
import { combatantFromBuild, summarizeBuild } from "@/lib/game/build-character";
import { resolveLoadout, instanceToCatalogItem } from "@/lib/data/srd/items";
import { typedBonusesToLegacyItemBonuses } from "@/lib/data/compendium/adapters";
import { startCombat } from "@/lib/rules/combat/engine";
import { applyTransformationToCombatant, revertTransformationOnCombatant } from "@/lib/rules/transformation";
import type { CharacterBuild } from "@/lib/rules/types";

const base:CharacterBuild={id:"v0-synth",name:"V0 synthetic",raceId:"human",classId:"cleric",level:13,
  alignment:"NB",baseScores:{str:18,dex:10,con:14,int:10,wis:17,cha:14},levelScores:{},
  skillRanks:{},feats:[],weaponId:"mace",armorId:"full-plate",shieldId:"heavy-steel",
  gear:{},spells:[],xp:78000,goldCp:15000000};
function forge(build:CharacterBuild,baseId:string,slot:"weapon"|"armor"|"shield",propertyIds:string[]){
  const bought=applyEconomyCommand(build,{action:"compose-buy",baseId,masterwork:true,enhancement:1,specialAbilityIds:propertyIds});
  if(!bought.ok||!bought.ledgerEntry?.instanceId)throw new Error(bought.ok?"missing fixture instance":bought.error);
  const instance=bought.build.inventoryInstances!.find(i=>i.instanceId===bought.ledgerEntry!.instanceId)!;
  const equipped=equipItemByInstance(bought.build,{instanceId:instance.instanceId,slot});
  if(!equipped.ok)throw new Error(equipped.error);
  return {build:equipped.build,instance,cost:build.goldCp!-bought.build.goldCp!};
}

describe("V0 enhancement is not a price equivalent or two independent bonuses",()=>{
  it("collapses typed attack/damage pair, not unrelated ability; magic replaces masterwork",()=>{
    expect(typedBonusesToLegacyItemBonuses([
      {target:"attack",bonusType:"enhancement",amount:1},
      {target:"damage",bonusType:"enhancement",amount:1},
      {target:"attack",bonusType:"masterwork",amount:1},
      {target:"ability",bonusType:"enhancement",ability:"str",amount:4},
    ])).toEqual([{kind:"ability",ability:"str",amount:4},{kind:"enhancement",amount:1}]);
  });
  it("+1 flaming costs +2 price only, adds +1 to sheet and concrete attack, not +2",()=>{
    const f=forge(base,"club","weapon",["ability-weap-flaming"]);
    expect(f.cost).toBe(830000); // club free, 300 masterwork, 8000 +2 equivalent
    expect(f.instance.resolved?.priceCp).toBe(f.cost);
    expect(f.instance.composition?.enhancement).toBe(1);
    expect(f.instance.resolved?.bonuses.filter(b=>b.bonusType==="enhancement").map(b=>b.amount)).toEqual([1,1]);
    const before=summarizeBuild(base);
    const after=summarizeBuild(f.build);
    expect(after.attack-before.attack).toBe(1);expect(after.damage-before.damage).toBe(1);
    const hero=combatantFromBuild(f.build,{x:2,y:2});
    expect(hero.attacks[0]?.enhancementBonus).toBe(1);
    expect(hero.attacks[0]?.extraDamage).toMatchObject({dice:"1d6",type:"fire"});
    const state=startCombat({seed:12,party:[hero],monsters:[],map:{width:12,height:12,walls:[]},rulesVersion:"tactics-v2",transformationAbilityVersion:"srd-ex-trigger-v1"});
    const actor=state.combatants.find(c=>c.id===hero.id)!;
    const r=applyTransformationToCombatant(state,actor,{sourceKind:"polymorph",formId:"cave-troll",casterLevel:13,verifiedSpellSource:true});
    expect(r.ok).toBe(true);
    expect(actor.attacks[0]?.enhancementBonus).toBe(1);
    expect(actor.attacks[0]?.extraDamage).toMatchObject({type:"fire"});
    revertTransformationOnCombatant(state,actor);
    expect(actor.attacks[0]?.enhancementBonus).toBe(1);
  });
  it("canonical identity corrects old snapshots at read time, without writing composition, price or property",()=>{
    const f=forge(base,"club","weapon",["ability-weap-flaming"]);
    const stale=structuredClone(f.build);
    const inst=stale.inventoryInstances!.find(i=>i.instanceId===f.instance.instanceId)!;
    inst.resolved!.bonuses=inst.resolved!.bonuses.map(b=>b.bonusType==="enhancement"?{...b,amount:2}:b);
    const frozen=JSON.stringify(stale);
    expect(resolveLoadout(stale).weaponDamage).toBe(1);
    expect(resolveLoadout(stale).weaponAttack).toBe(1);
    expect(JSON.stringify(stale)).toBe(frozen);
    // No composition for legacy save: exact ID and resolved base still prove enhancement.
    delete inst.composition;
    expect(resolveLoadout(stale).weaponDamage).toBe(1);
    // Absent recognized identity, use typed projection without deriving from price.
    const plain={...inst,itemId:"legacy-custom-mace"};
    expect(instanceToCatalogItem(plain)?.bonuses.filter(b=>b.kind==="enhancement")).toEqual([{kind:"enhancement",amount:2}]);
  });
  it("plain +5 and masterwork retain legacy values without requiring a composition",()=>{
    const bought=applyEconomyCommand(base,{action:"compose-buy",baseId:"club",masterwork:true,enhancement:5,specialAbilityIds:[]});
    if(!bought.ok||!bought.ledgerEntry?.instanceId)throw new Error("fixture");
    const equipped=equipItemByInstance(bought.build,{instanceId:bought.ledgerEntry.instanceId,slot:"weapon"});
    if(!equipped.ok)throw new Error(equipped.error);
    const inst=equipped.build.inventoryInstances!.find(i=>i.instanceId===bought.ledgerEntry!.instanceId)!;
    delete inst.composition;
    expect(resolveLoadout(equipped.build).weaponDamage).toBe(5);
    expect(resolveLoadout(equipped.build).weaponAttack).toBe(5);
    expect(resolveLoadout({...base,weaponId:"mw-longsword"}).weaponAttack).toBe(1);
    expect(resolveLoadout({...base,weaponId:"mw-longsword"}).weaponDamage).toBe(0);
  });
  it("armor +1 heavy fortification and shield +1 animated preserve physical base and real +1",()=>{
    const armor=forge(base,"full-plate","armor",["ability-prot-fortification-heavy"]);
    const shield=forge(armor.build,"heavy-steel","shield",["ability-prot-animated"]);
    const clean=resolveLoadout(base);const fit=resolveLoadout(shield.build);
    expect(fit.armorEnhancement).toBe(1);expect(fit.shieldEnhancement).toBe(1);
    expect(fit.armorBonus).toBe(clean.armorBonus+1);expect(fit.shieldBonus).toBe(clean.shieldBonus+1);
    const old=structuredClone(shield.build);
    const inst=old.inventoryInstances!.find(i=>i.instanceId===armor.instance.instanceId)!;
    // Old already-total precalculated armor bonus with erroneous equivalent +6.
    inst.resolved!.bonuses=inst.resolved!.bonuses.map(b=>b.bonusType==="enhancement"?{...b,amount:6}:b);
    inst.resolved!.armorStats!.armorBonus=clean.armor.armorBonus+6;
    expect(resolveLoadout(old).armorBonus).toBe(clean.armorBonus+1);
    expect(resolveLoadout(old).armorEnhancement).toBe(1);
    expect(old.inventoryInstances!.find(i=>i.instanceId===armor.instance.instanceId)?.resolved?.armorStats?.armorBonus).toBe(clean.armor.armorBonus+6);
  });
});
