import {describe,expect,it} from "vitest";
import {createLocalAlignFixture} from "@/lib/game/local-align-weapon.test-fixture";
import {applyAction,getLegalActions} from "../combat/engine";
import {tickActiveEffectsGameTime} from "../effect-duration";
import {stageMesaAlignWeaponCast,verifyMesaAlignWeaponApplication,type MesaAlignWeaponApplication,type MesaAlignWeaponCastProof} from "./align-weapon-mesa-receipt";

function fixture(){
  const f=createLocalAlignFixture();
  f.actor.ownerId="owner-qa";f.state.alignWeaponPilot=true;
  const offered=getLegalActions(f.state,f.actor.id).find(a=>a.type==="cast"&&a.spellId==="align-weapon"&&a.weaponAlignment==="good");
  if(!offered?.preparedEntryId)throw Error("Missing real local cast");
  const out=applyAction(f.state,offered);
  const actor=out.combatants.find(c=>c.id===f.actor.id)!;
  const effect=actor.activeEffects!.find(e=>e.alignedWeapon)!;
  // A future Mesa host must read this proof from its own trusted cast ledger.
  // Here the existing real local engine generates the effect/paid slot for a
  // synthetic verifier fixture only; no test claims that a Mesa writer exists.
  const proof:MesaAlignWeaponCastProof={version:1,source:"scene-normal-cleric-c2",campaignId:"campaign-qa",sessionId:"session-qa",heroId:actor.id,ownerUserId:"owner-qa",
    castId:"cast-qa",preparedEntryId:offered.preparedEntryId,instanceId:f.instanceId,effectId:effect.id,alignment:"good",casterLevel:13,castAtSeconds:6,expiresAtSeconds:786};
  // Synthetic binding simulates the future atomic writer; never infer one
  // from the local effect alone or a foreign snapshot.
  Object.assign(effect,{mesaAlignWeaponReceipt:{version:1,campaignId:proof.campaignId,sessionId:proof.sessionId,castId:proof.castId,preparedEntryId:proof.preparedEntryId}});
  const input:MesaAlignWeaponApplication={campaignId:proof.campaignId,sessionId:proof.sessionId,heroId:proof.heroId,ownerUserId:proof.ownerUserId,actor,attack:actor.attacks.find(a=>a.id===actor.weaponItemId)!,elapsedSeconds:6,inAntimagic:false};
  return {input,proof,effect,out};
}
describe("private Mesa Align Weapon application receipt",()=>{
  it("actual paid effect+exact source produces only DR qualifier; no combat-pilot or cast authorization",()=>{
    const {input,proof,out}=fixture();
    const before=structuredClone(input);
    delete out.alignWeaponPilot;
    expect(verifyMesaAlignWeaponApplication(input,proof)).toEqual({ok:true,alignmentTags:["good"],remainingSeconds:780,castId:"cast-qa"});
    expect(input).toEqual(before);
    expect(getLegalActions(out,input.heroId).some(a=>a.spellId==="align-weapon")).toBe(false);
    expect(verifyMesaAlignWeaponApplication(input,undefined)).toMatchObject({ok:false,reason:"missing-authoritative-proof",alignmentTags:[]});
    const unbound=structuredClone(input);const e=unbound.actor.activeEffects!.find(e=>e.alignedWeapon)!;
    Reflect.deleteProperty(e,"mesaAlignWeaponReceipt");
    expect(verifyMesaAlignWeaponApplication(unbound,proof)).toMatchObject({ok:false,reason:"effect"});
  });
  it("denies fabricated/cross-context source, unknown receipt, wrong slot or actor",()=>{
    const {input,proof}=fixture();
    for(const patch of [{campaignId:"other"},{sessionId:"other"},{heroId:"other"},{ownerUserId:"other"},{castId:""},{castId:"other-real-cast"},{effectId:"other"},{preparedEntryId:"other"},{alignment:"lawful" as const},{expiresAtSeconds:9999}]){
      expect(verifyMesaAlignWeaponApplication(input,{...proof,...patch}).ok).toBe(false);
    }
    expect(verifyMesaAlignWeaponApplication({...input,sessionId:"other"},proof).ok).toBe(false);
    const unpaid=structuredClone(input);unpaid.actor.preparedEntries!.find(e=>e.entryId===proof.preparedEntryId)!.spent=false;
    expect(verifyMesaAlignWeaponApplication(unpaid,proof)).toMatchObject({ok:false,reason:"slot"});
  });
  it("requires exact active physical weapon, same legal pole, unique effect and no AMF",()=>{
    const {input,proof}=fixture();
    expect(verifyMesaAlignWeaponApplication({...input,inAntimagic:true},proof)).toMatchObject({ok:false,reason:"antimagic"});
    expect(verifyMesaAlignWeaponApplication({...input,attack:{...input.attack,equipmentPhysicalInstanceId:"other"}},proof)).toMatchObject({ok:false,reason:"instance"});
    const melded=structuredClone(input);melded.actor.meldedEquipment=true;
    expect(verifyMesaAlignWeaponApplication(melded,proof).ok).toBe(false);
    const duplicate=structuredClone(input);duplicate.actor.activeEffects!.push({...duplicate.actor.activeEffects!.find(e=>e.alignedWeapon)!,id:"duplicate"});
    expect(verifyMesaAlignWeaponApplication(duplicate,proof)).toMatchObject({ok:false,reason:"effect"});
  });
  it("no renewal by reload/rest/stale clock; advancing actual effect and clock preserves reduced duration",()=>{
    const {input,proof}=fixture();
    expect(verifyMesaAlignWeaponApplication({...input,elapsedSeconds:786},proof)).toMatchObject({ok:false,reason:"expired"});
    expect(verifyMesaAlignWeaponApplication({...input,elapsedSeconds:66},proof)).toMatchObject({ok:false,reason:"effect"});
    const updated=structuredClone(input);
    updated.elapsedSeconds=66;
    updated.actor.activeEffects=tickActiveEffectsGameTime(updated.actor.activeEffects,60).next;
    expect(verifyMesaAlignWeaponApplication(updated,proof)).toMatchObject({ok:true,remainingSeconds:720});
    expect(verifyMesaAlignWeaponApplication(JSON.parse(JSON.stringify(updated)),proof)).toMatchObject({ok:true,remainingSeconds:720});
    updated.actor.activeEffects=tickActiveEffectsGameTime(updated.actor.activeEffects,720).next;
    expect(verifyMesaAlignWeaponApplication(updated,proof)).toMatchObject({ok:false,reason:"effect"});
  });
});

describe("private staging of the exact paid cast transition",()=>{
  it("binds a new real engine effect to a private receipt only for one exact payment and six seconds",()=>{
    const f=createLocalAlignFixture();f.actor.ownerId="owner-qa";f.state.alignWeaponPilot=true;
    const action=getLegalActions(f.state,f.actor.id).find(a=>a.type==="cast"&&a.spellId==="align-weapon"&&a.weaponAlignment==="good")!;
    const before=structuredClone(f.actor);
    const after=applyAction(f.state,action).combatants.find(c=>c.id===before.id)!;
    const args={campaignId:"campaign-qa",sessionId:"session-qa",ownerUserId:"owner-qa",castId:"cast-qa",before,after,action,previousSeconds:0,elapsedSeconds:6};
    const result=stageMesaAlignWeaponCast(args);
    expect(result?.proof).toMatchObject({source:"scene-normal-cleric-c2",castAtSeconds:6,expiresAtSeconds:786,preparedEntryId:action.preparedEntryId,instanceId:f.instanceId});
    expect(after.activeEffects?.find(e=>e.alignedWeapon)).not.toHaveProperty("mesaAlignWeaponReceipt");
    expect(stageMesaAlignWeaponCast({...args,elapsedSeconds:0})).toBeNull();
    expect(stageMesaAlignWeaponCast({...args,ownerUserId:"other"})).toBeNull();
    expect(stageMesaAlignWeaponCast({...args,after:before})).toBeNull();
    expect(stageMesaAlignWeaponCast({...args,before:after})).toBeNull();
    const extra=structuredClone(after);extra.preparedEntries!.find(e=>e.entryId!==action.preparedEntryId&&!e.spent)!.spent=true;
    expect(stageMesaAlignWeaponCast({...args,after:extra})).toBeNull();
    const restored=structuredClone(after);restored.preparedEntries!.find(e=>e.entryId===action.preparedEntryId)!.spent=false;
    expect(stageMesaAlignWeaponCast({...args,after:restored})).toBeNull();
    const tampered=structuredClone(after);tampered.activeEffects!.find(e=>e.alignedWeapon)!.remainingSeconds=10;
    expect(stageMesaAlignWeaponCast({...args,after:tampered})).toBeNull();
  });
});
