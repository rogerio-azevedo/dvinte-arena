import {describe,expect,it} from "vitest";
import {projectPolymorphWeapon,projectPolymorphWornEquipment,mixedFullAttackNaturalCandidates,
  type FormEvidence,type WeaponEvidence,type EquipmentEvidence,type NaturalSlot} from "./polymorph-equipment";
const troll:FormEvidence={source:"polymorph",wearerId:"ramza-synthetic",formSize:"large",handSlots:["left","right"]};
const club:WeaponEvidence={instanceId:"club",wearerId:troll.wearerId,originalSize:"medium",originalEffort:"one-handed",
  activeEquipped:true,manufactured:true,melee:true,verifiedAttackProfileId:"club-attack",heldHands:["right"],damageDice:"1d6",
  propertyIds:["ability-weap-holy","ability-weap-flaming"]};
const worn=(kind:EquipmentEvidence["kind"],fit:EquipmentEvidence["fit"]):EquipmentEvidence=>({instanceId:kind,wearerId:troll.wearerId,
  kind,activeEquipped:true,fit});
describe("Polymorph compatible equipment mask",()=>{
  it("medium club in Large troll remains original dice/properties, becomes light with -2",()=>{
    expect(projectPolymorphWeapon(troll,club)).toEqual({kind:"retained",instanceId:"club",attackProfileId:"club-attack",weaponSize:"medium",
      effort:"light",sizeAttackPenalty:-2,damageDice:"1d6",propertyIds:club.propertyIds,heldHands:["right"]});
    expect(club.originalSize).toBe("medium");expect(club.originalEffort).toBe("one-handed");expect(club.heldHands).toEqual(["right"]);
  });
  it("same size, two-hand effort and unusable size are distinguished",()=>{
    expect(projectPolymorphWeapon({...troll,formSize:"medium"},club)).toMatchObject({kind:"retained",effort:"one-handed",sizeAttackPenalty:0});
    expect(projectPolymorphWeapon({...troll,formSize:"small"},{...club,heldHands:["left","right"]})).toMatchObject({kind:"retained",effort:"two-handed",sizeAttackPenalty:-2});
    expect(projectPolymorphWeapon({...troll,formSize:"huge"},club)).toMatchObject({kind:"melded",code:"weapon-size-unwieldable"});
    expect(projectPolymorphWeapon(troll,{...club,heldHands:["left","right"]})).toMatchObject({kind:"adjudication",code:"choose-valid-hands"});
    expect(projectPolymorphWeapon({...troll,handSlots:null},club)).toMatchObject({kind:"adjudication"});
    expect(projectPolymorphWeapon({...troll,handSlots:[]},club)).toMatchObject({kind:"melded"});
  });
  it("no weapon from other owner, natural/missing profile or inactive inventory",()=>{
    for(const override of [{wearerId:"other"},{manufactured:false},{activeEquipped:false},{verifiedAttackProfileId:""}])
      expect(projectPolymorphWeapon(troll,{...club,...override}).kind).toBe("adjudication");
  });
  it("incompatible armor merges; compatible magical clothing/jewelry retain, unknown shield fit adjudicated",()=>{
    expect(projectPolymorphWornEquipment(troll,worn("armor","incompatible"))).toMatchObject({kind:"melded"});
    for(const kind of ["magic-clothing","magic-jewelry"] as const)
      expect(projectPolymorphWornEquipment(troll,worn(kind,"compatible"))).toMatchObject({kind:"retained"});
    expect(projectPolymorphWornEquipment(troll,worn("shield","unknown"))).toMatchObject({kind:"adjudication"});
    expect(projectPolymorphWornEquipment(troll,{...worn("armor","compatible"),wearerId:"other"})).toMatchObject({kind:"adjudication"});
  });
  it("Wild Shape uses its own mask and cannot acquire polymorph retention",()=>{
    const wild={...troll,source:"wild-shape" as const};
    expect(projectPolymorphWeapon(wild,club)).toMatchObject({kind:"adjudication",code:"use-source-specific-equipment-mask"});
    expect(projectPolymorphWornEquipment(wild,worn("magic-clothing","compatible"))).toMatchObject({kind:"adjudication",code:"use-source-specific-equipment-mask"});
  });
  it("club right hand excludes right claw; bite and left claw secondary once",()=>{
    const slots:NaturalSlot[]=[
      {slotId:"claw-left",attackProfileId:"claw-left",limb:"hand",handId:"left"},
      {slotId:"claw-right",attackProfileId:"claw-right",limb:"hand",handId:"right"},
      {slotId:"bite",attackProfileId:"bite",limb:"other"},
    ];
    const input={manufacturedWeaponRetained:true,occupiedHands:["right"],naturalSlots:slots,hasMultiattack:false};
    expect(mixedFullAttackNaturalCandidates(input)).toEqual({kind:"ready",secondary:[
      {slotId:"claw-left",attackProfileId:"claw-left",attackPenalty:-5,strengthMultiplier:0.5},
      {slotId:"bite",attackProfileId:"bite",attackPenalty:-5,strengthMultiplier:0.5}]});
    expect(mixedFullAttackNaturalCandidates({...input,occupiedHands:["left","right"],hasMultiattack:true})).toEqual({kind:"ready",secondary:[
      {slotId:"bite",attackProfileId:"bite",attackPenalty:-2,strengthMultiplier:0.5}]});
    expect(mixedFullAttackNaturalCandidates({...input,naturalSlots:[...slots,slots[0]!]}).kind).toBe("adjudication");
  });
});
