import {describe,expect,it} from "vitest";
import {ROUND_ITEMS,activateRoundItem,tickRoundItem,stopRoundItem,resetRoundItemDay,displacementProjection,hasteBootsProjection,keenCompatibility,describeMissChanceRoll,resolveMissChanceRoll,type RoundItemLedger,type RoundItemEvidence,type RoundItemId,type RoundItemDecision} from "./round-items";
import items from "@/lib/data/compendium/generated/magic-items.json";
import spells from "@/lib/data/compendium/generated/spells.json";
import abilities from "@/lib/data/compendium/generated/equipment-abilities.json";
const ledger=(itemId:RoundItemId):RoundItemLedger=>({itemId,instanceId:"i",contextId:"story",dayId:"day-1",chargedRoundIds:[],active:false,activeWearerId:null});
const evidence=(itemId:RoundItemId,roundId="r1"):RoundItemEvidence=>({itemId,instanceId:"i",contextId:"story",wearerId:"actor",
  slot:ROUND_ITEMS[itemId].slot,activeEquipped:true,melded:false,equippedInstanceId:"i",dayId:"day-1",roundId,onOwnTurn:true,canAct:true,actionAvailable:"standard"});
function ready(d:RoundItemDecision){if(d.kind!=="ready")throw new Error(d.code);return d;}
describe("Ramza priority wondrous items pure contracts",()=>{
  it("prices, slots and daily duration tied to exact SRD sources; spells referenced",()=>{
    for(const [id,def] of Object.entries(ROUND_ITEMS)){
      const record=items.find(x=>x.id===id)!;
      expect(record.slot).toBe(def.slot);expect(record.price).toMatchObject({amountCp:def.priceCp});
      expect(record.descriptionEn).toContain(def.maxRounds+" rounds");
      expect(record.source.commit).toBe("c7f30a0ce11a579f75456746f278a4c75f67b4c1");
    }
    expect(spells.find(s=>s.id==="displacement")?.descriptionEn).toContain("50% miss chance");
    expect(spells.find(s=>s.id==="haste")?.descriptionEn).toContain("Multiple haste effects don’t stack");
  });
  it("boots free action, cloak standard command; exact owner slot and active equipment",()=>{
    expect(activateRoundItem(ledger("boots-of-speed"),{...evidence("boots-of-speed"),actionAvailable:"free"})).toMatchObject({kind:"ready",actionCost:"free",remaining:9});
    expect(activateRoundItem(ledger("cloak-of-displacement-major"),{...evidence("cloak-of-displacement-major"),actionAvailable:"free"})).toMatchObject({kind:"rejected",code:"action-unavailable"});
    expect(activateRoundItem(ledger("cloak-of-displacement-major"),evidence("cloak-of-displacement-major"))).toMatchObject({kind:"ready",actionCost:"standard",remaining:14});
    for(const override of [{melded:true},{activeEquipped:false},{equippedInstanceId:"spare"},{contextId:"arena"},{slot:"feet" as const},{onOwnTurn:false},{canAct:false}]){
      expect(activateRoundItem(ledger("cloak-of-displacement-major"),{...evidence("cloak-of-displacement-major"),...override}).kind).toBe("rejected");
    }
  });
  it("10/15 nonconsecutive round budgets, no double round charge, auto-stop next round",()=>{
    for(const id of ["boots-of-speed","cloak-of-displacement-major"] as const){
      const cap=ROUND_ITEMS[id].maxRounds;
      let first=ready(activateRoundItem(ledger(id),evidence(id)));
      expect(ready(tickRoundItem(first.ledger,evidence(id))).remaining).toBe(cap-1);
      expect(activateRoundItem(first.ledger,evidence(id)).kind).toBe("rejected");
      let l=stopRoundItem(first.ledger,"authorized-command")!;
      first=ready(activateRoundItem(l,evidence(id,"r4"))); // r2/r3 not used
      expect(first.remaining).toBe(cap-2);
      l=first.ledger;
      for(let n=3;n<=cap;n++)l=ready(tickRoundItem(l,evidence(id,"used-"+n))).ledger;
      expect(l.chargedRoundIds.length).toBe(cap);expect(l.active).toBe(true);
      const exhausted=ready(tickRoundItem(l,evidence(id,"last")));
      expect(exhausted).toMatchObject({remaining:0,effectThisRound:false,ledger:{active:false}});
      expect(activateRoundItem(exhausted.ledger,evidence(id,"last")).kind).toBe("rejected");
    }
  });
  it("turn ticks and reload preserve already charged round; unequip, transfer and meld don't reset",()=>{
    const id="boots-of-speed";
    const r=ready(activateRoundItem(ledger(id),evidence(id)));
    const restored=JSON.parse(JSON.stringify(r.ledger)) as RoundItemLedger;
    expect(ready(tickRoundItem(restored,{...evidence(id),onOwnTurn:false})).remaining).toBe(9);
    expect(tickRoundItem(restored,{...evidence(id),wearerId:"other"}).kind).toBe("rejected");
    for(const reason of ["transfer","melded","unequipped"] as const)expect(stopRoundItem(restored,reason)).toMatchObject({active:false,activeWearerId:null,chargedRoundIds:["r1"]});
    const stopped=stopRoundItem(restored,"authorized-command")!;
    expect(ready(activateRoundItem(stopped,evidence(id))).remaining).toBe(9);
    expect(resetRoundItemDay(stopped,{contextId:"story",oldDayId:"day-1",newDayId:"day-2",verifiedBoundary:false})).toBeNull();
    expect(resetRoundItemDay(stopped,{contextId:"arena",oldDayId:"day-1",newDayId:"day-2",verifiedBoundary:true})).toBeNull();
    expect(resetRoundItemDay(stopped,{contextId:"story",oldDayId:"day-1",newDayId:"day-2",verifiedBoundary:true})).toMatchObject({dayId:"day-2",chargedRoundIds:[],active:false});
  });
  it("displacement 50% not hidden, highest physical concealment, true seeing bypass only illusion",()=>{
    const p={cloakEffectActive:true,spellDisplacementActive:true,physicalConcealmentPercent:20 as const,trueSeeing:false};
    expect(displacementProjection(p)).toEqual({kind:"ready",missChance:50,displacementPercent:50,doesNotHideTarget:true});
    expect(displacementProjection({...p,trueSeeing:true})).toMatchObject({missChance:20,displacementPercent:0});
    expect(displacementProjection({...p,trueSeeing:null})).toEqual({kind:"adjudication"});
  });
  it("visible d100 threshold on confirmed attack only; no hidden source/target disclosure",()=>{
    const p={attackHit:true,publiclyTargetable:true,mayDiscloseChance:true,missChance:50 as const,attackActionId:"attack-1"};
    expect(describeMissChanceRoll(p)).toEqual({kind:"prompt",dieSides:100,threshold:50,attackActionId:"attack-1",titlePt:"Chance de erro",descriptionPt:"Role 1d100: 1–50 erra; 51–100 mantém o acerto."});
    expect(describeMissChanceRoll({...p,publiclyTargetable:false})).toEqual({kind:"private-host-resolution"});
    expect(describeMissChanceRoll({...p,mayDiscloseChance:false})).toEqual({kind:"private-host-resolution"});
    expect(describeMissChanceRoll({...p,attackHit:false})).toEqual({kind:"none"});
    expect(describeMissChanceRoll({...p,missChance:0})).toEqual({kind:"none"});
    for(const percentile of [1,50,51,100]){
      expect(resolveMissChanceRoll({...p,receipt:{attackActionId:"attack-1",verified:true,percentile}}).kind).toBe(percentile<=50?"miss":"hit");
    }
    expect(resolveMissChanceRoll({...p,attackHit:false,receipt:null})).toEqual({kind:"miss",cause:"attack"});
    expect(resolveMissChanceRoll({...p,missChance:0,receipt:null})).toEqual({kind:"hit",cause:"confirmed-attack"});
    expect(resolveMissChanceRoll({...p,receipt:{attackActionId:"wrong",verified:true,percentile:100}})).toEqual({kind:"adjudication"});
    expect(resolveMissChanceRoll({...p,receipt:{attackActionId:"attack-1",verified:false,percentile:100}})).toEqual({kind:"adjudication"});
  });
  it("haste and speed do not stack, movement 30ft capped double and highest typed source",()=>{
    const p={bootsEffectActive:true,spellHasteActive:true,speedWeaponExtraAttack:true,slowActive:false,dexterityBonusDenied:false,
      baseSpeeds:{land:30,fly:20,swim:5},existingEnhancement:{land:10,fly:40,swim:0}};
    expect(hasteBootsProjection(p)).toEqual({kind:"ready",attackBonus:1,dodgeAc:1,dodgeReflex:1,fullAttackAdditional:1,
      movementEnhancement:{land:30,fly:40,swim:5},grantsExtraAction:false});
    expect(hasteBootsProjection({...p,dexterityBonusDenied:true})).toMatchObject({dodgeAc:0,dodgeReflex:0,attackBonus:1});
    expect(hasteBootsProjection({...p,slowActive:true})).toMatchObject({kind:"adjudication"});
    expect(hasteBootsProjection({...p,bootsEffectActive:false,spellHasteActive:false})).toMatchObject({attackBonus:0,dodgeAc:0,fullAttackAdditional:1});
  });
  it("Keen clava contundente não é compatível; não substitui ou apaga propriedade",()=>{
    expect(abilities.find(x=>x.id==="ability-weap-keen")?.descriptionEn).toContain("Only piercing or slashing weapons");
    expect(keenCompatibility(["bludgeoning"])).toBe("incompatible");
    expect(keenCompatibility(["piercing"])).toBe("compatible");
    expect(keenCompatibility(["slashing","bludgeoning"])).toBe("compatible");
    expect(keenCompatibility(null)).toBe("adjudication");
  });
});
