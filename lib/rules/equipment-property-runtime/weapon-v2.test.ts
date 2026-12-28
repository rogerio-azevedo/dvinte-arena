import { describe,expect,it } from "vitest";
import { evaluateAlignmentWielding,evaluateSpeedAttack,evaluateWeaponAttack,WEAPON_V2_EQUIVALENTS,type WeaponAttackEvidence,type WeaponInstance,type WeaponProperty } from "./weapon-v2";
import abilities from "@/lib/data/compendium/generated/equipment-abilities.json";

function weapon(properties:WeaponProperty[], overrides:Partial<WeaponInstance>={}):WeaponInstance {
  return {instanceId:"a",activeEquipped:true,wielded:true,manufacturedMelee:true,properties,...overrides};
}
function attack(properties:WeaponProperty[],overrides:Partial<WeaponAttackEvidence>={}):WeaponAttackEvidence {
  return {weapon:weapon(properties),attackInstanceId:"a",effectiveEnhancement:1,hit:true,critical:"not-confirmed",multiplier:2,
    target:{alignment:["evil","lawful"],creature:{type:"outsider",subtypes:["evil","lawful"]}},...overrides};
}
describe("weapon property V2 pure",()=>{
  it("matches local SRD equivalent prices including Speed and burst",()=>{
    for(const [id,price] of Object.entries(WEAPON_V2_EQUIVALENTS)) {
      expect(abilities.find(a=>a.id==="ability-weap-"+id)?.pricing).toEqual({kind:"bonus-equivalent",bonusEquivalent:price});
    }
  });
  it("alignment bypass independent of alignment damage; opposed tags add separate packets",()=>{
    const r=evaluateWeaponAttack(attack([{id:"holy"},{id:"anarchic"},{id:"axiomatic"}]));
    expect(r.alignmentBypass).toEqual(["good","chaotic","lawful"]);
    expect(r.extraDamage.map(p=>[p.property,p.dice.count,p.dice.sides,p.multiplyOnCritical])).toEqual([
      ["holy",2,6,false],["anarchic",2,6,false]]);
    expect(evaluateWeaponAttack(attack([{id:"unholy"}])).extraDamage).toEqual([]);
    expect(evaluateWeaponAttack(attack([{id:"unholy"}],{target:{alignment:["good"],creature:null}})).extraDamage[0]?.dice.count).toBe(2);
    expect(evaluateWeaponAttack(attack([{id:"axiomatic"}],{target:{alignment:["chaotic"],creature:null}})).extraDamage[0]?.dice.count).toBe(2);
  });
  it("never infers alignment from type and distinguishes verified neutral",()=>{
    expect(evaluateWeaponAttack(attack([{id:"holy"}],{target:{alignment:null,creature:{type:"undead",subtypes:[]}}})).adjudication).toContain("unknown-target-alignment:holy");
    expect(evaluateWeaponAttack(attack([{id:"holy"}],{target:{alignment:[],creature:null}})).adjudication).toEqual([]);
  });
  it("only current held exact instance contributes; no melded or other hand attack bonuses",()=>{
    for(const w of [weapon([{id:"holy"}],{wielded:false}),weapon([{id:"holy"}],{activeEquipped:false}),weapon([{id:"holy"}],{manufacturedMelee:false}),weapon([{id:"holy"}],{instanceId:"b"})]) {
      const r=evaluateWeaponAttack(attack([],{weapon:w})); expect(r.extraDamage).toEqual([]);expect(r.alignmentBypass).toEqual([]);
    }
  });
  it("opposed held alignments produce temporary source-specific negative level candidates",()=>{
    expect(evaluateAlignmentWielding([weapon([{id:"holy"},{id:"axiomatic"}]),weapon([{id:"holy"}],{instanceId:"melded",wielded:false})],["evil","chaotic"]).negativeLevelSources).toEqual([
      {instanceId:"a",property:"holy"},{instanceId:"a",property:"axiomatic"}]);
    expect(evaluateAlignmentWielding([weapon([{id:"holy"}])],null).adjudication).not.toEqual([]);
  });
  it("Bane +2 enhancement before hit (also confirmation), separate 2d6 damage only on hit",()=>{
    const props=[{id:"bane",designation:{type:"outsider",subtype:"evil"}}] as const;
    const r=evaluateWeaponAttack(attack([...props],{hit:false,effectiveEnhancement:5}));
    expect(r.baneEnhancementDelta).toBe(2);expect(r.extraDamage).toEqual([]);
    expect(evaluateWeaponAttack(attack([...props])).extraDamage[0]?.dice).toEqual({count:2,sides:6});
    expect(evaluateWeaponAttack(attack([{id:"bane",designation:{type:"dragon"}}])).baneEnhancementDelta).toBe(0);
    expect(evaluateWeaponAttack(attack([{id:"bane",designation:{type:"humanoid",subtype:"orc"}}],{target:{alignment:null,creature:{type:"humanoid",subtypes:["orc"]}}})).baneEnhancementDelta).toBe(2);
    expect(evaluateWeaponAttack(attack([{id:"bane",designation:{type:"humanoid",subtype:"orc"}}],{target:{alignment:null,creature:{type:"humanoid",subtypes:["human"]}}})).baneEnhancementDelta).toBe(0);
    expect(evaluateWeaponAttack(attack([{id:"bane",designation:null}])).adjudication).toContain("unknown-bane-designation-or-target");
  });
  it("independent elements and burst dice; base off does not suppress confirmed burst",()=>{
    for(const multiplier of [2,3,4] as const) {
      const r=evaluateWeaponAttack(attack([{id:"flaming-burst",command:"off"},{id:"icy-burst",command:"on"},{id:"shock",command:"on"}],{critical:"confirmed",multiplier}));
      expect(r.extraDamage.map(p=>[p.type,p.dice.count,p.dice.sides])).toEqual([
        ["fire",multiplier-1,10],["cold",1,6],["cold",multiplier-1,10],["electricity",1,6]]);
      expect(r.extraDamage.every(p=>p.multiplyOnCritical===false)).toBe(true);
    }
  });
  it("burst not applied on miss/failed confirm; no inferred command/ambiguous crit",()=>{
    expect(evaluateWeaponAttack(attack([{id:"shocking-burst",command:"on"}],{critical:"failed"})).extraDamage).toEqual([
      {property:"shocking-burst",type:"electricity",dice:{count:1,sides:6},multiplyOnCritical:false}]);
    expect(evaluateWeaponAttack(attack([{id:"shocking-burst",command:"on"}],{hit:false,critical:"confirmed"})).extraDamage).toEqual([]);
    const r=evaluateWeaponAttack(attack([{id:"shocking-burst",command:"unknown"}],{critical:"negated"}));
    expect(r.extraDamage).toEqual([]);expect(r.adjudication).toEqual(["unknown-command:shocking-burst","unknown-critical:shocking-burst"]);
  });
  it("same element base+burst configuration and duplicate property fail closed",()=>{
    const r=evaluateWeaponAttack(attack([{id:"flaming",command:"on"},{id:"flaming-burst",command:"on"},{id:"holy"},{id:"holy"}],{critical:"confirmed"}));
    expect(r.extraDamage).toEqual([]);expect(r.alignmentBypass).toEqual([]);
    expect(r.adjudication).toContain("overlapping-element:fire");expect(r.adjudication).toContain("duplicate:holy");
  });
  it("Speed only on full attack with same chosen instance and receipt; never cumulative",()=>{
    const a={weapon:weapon([{id:"speed"}]),chosenAttackInstanceId:"a",fullAttack:true,fullAttackReceiptId:"full-1",equivalentExtraAttackAlreadyGranted:false};
    expect(evaluateSpeedAttack(a)).toEqual({kind:"extra",instanceId:"a",fullAttackReceiptId:"full-1",useFullBab:true});
    expect(evaluateSpeedAttack({...a,equivalentExtraAttackAlreadyGranted:true}).kind).toBe("none");
    expect(evaluateSpeedAttack({...a,fullAttack:false}).kind).toBe("none");
    expect(evaluateSpeedAttack({...a,chosenAttackInstanceId:"b"}).kind).toBe("none");
    expect(evaluateSpeedAttack({...a,equivalentExtraAttackAlreadyGranted:null}).kind).toBe("adjudication");
    expect(evaluateSpeedAttack({...a,fullAttackReceiptId:""}).kind).toBe("adjudication");
  });
});
