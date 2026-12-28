import {describe,expect,it} from "vitest";
import {BANE_DESIGNATIONS,BANE_PROPERTY_ID,BaneDesignationSchema,type BaneDesignation} from "@/lib/data/compendium/bane-designation";
import {parseLegacyComposedId} from "@/lib/data/compendium/aliases";
import {resolveComposedWeaponById} from "@/lib/data/compendium/query";
import {applyEconomyCommand, previewComposedPurchase, EconomyCommandSchema} from "@/lib/server/economy";
import {ShopCartOperationSchema,simulateCharacterShopCart} from "@/lib/server/shop-cart";
import {equipItemByInstance} from "@/lib/game/inventory";
import {combatantFromBuild} from "@/lib/game/build-character";
import {activeNegativeLevels} from "../negative-levels";
import {applyAction,currentActor,startCombat,buildCanonicalAttackSequenceSlots,getAttackSequenceSummary,getLegalActions} from "@/lib/rules/combat/engine";
import {makeCombatant} from "@/lib/rules/combat/factory";
import type {CharacterBuild,Combatant,CombatState} from "@/lib/rules/types";
import {applyTransformationToCombatant} from "@/lib/rules/transformation";
import {resolveCertifiedWeaponBane,resolveWeaponV2Hit,validWeaponV2Certificate} from "./weapon-v2-runtime";
import {BANE_CREATURE_SUBTYPES_V1} from "./bane-creature-facts-v1";

const base:CharacterBuild={id:"v5-test-user",name:"Arqueiro sintético",raceId:"human",classId:"fighter",level:13,
  alignment:"NB",baseScores:{str:16,dex:18,con:14,int:10,wis:12,cha:8},levelScores:{dex:3},skillRanks:{},
  feats:["rapid-shot","point-blank-shot","precise-shot"],weaponId:"longsword",armorId:"chain-shirt",shieldId:null,spells:[],gear:{},xp:78000,goldCp:20_000_000};
const orcs={type:"humanoid",subtype:"orc"} as const;
const giants={type:"giant"} as const;
const weaponBuy={action:"compose-buy" as const,baseId:"longsword",masterwork:true,enhancement:1,specialAbilityIds:[BANE_PROPERTY_ID]};
function equip(designation:BaneDesignation|undefined,baseId="longsword",extra:string[]=[],enhancement=1){
  const bought=applyEconomyCommand(base,{...weaponBuy,baseId,enhancement,specialAbilityIds:[...(designation?[BANE_PROPERTY_ID]:[]),...extra],
    ...(designation?{baneDesignation:designation}:{})});
  if(!bought.ok||!bought.ledgerEntry?.instanceId)throw new Error(bought.ok?"missing instance":bought.error);
  const equipped=equipItemByInstance(bought.build,{instanceId:bought.ledgerEntry.instanceId,slot:"weapon"});
  if(!equipped.ok)throw new Error(equipped.error);
  return equipped.build;
}
function fixture(build:CharacterBuild,overrides:Partial<Combatant>={},seed=7001){
  const actor=combatantFromBuild(build,{x:2,y:2});
  const enemy=makeCombatant({id:"canonical-orc",name:"Inimigo",team:"monsters",position:{x:3,y:2},
    creatureType:"Humanoid",templateId:"orc-1st-level-warrior",hp:10000,bab:1,
    abilities:{str:10,dex:10,con:10,int:10,wis:10,cha:10},attacks:[]});
  Object.assign(enemy,overrides);
  if(actor.attacks[0]?.kind==="ranged")enemy.position={x:5,y:2};
  const state=startCombat({seed,party:[actor],monsters:[enemy],map:{width:16,height:16,walls:[]},rulesVersion:"tactics-v2"});
  state.turnIndex=state.initiative.findIndex(i=>i.id===actor.id);
  return {state,actor:state.combatants.find(c=>c.id===actor.id)!,enemy:state.combatants.find(c=>c.id===enemy.id)!};
}
function act(f:ReturnType<typeof fixture>,type:"attack"|"full-attack"="attack"){
  const actorId=f.actor.id,attackId=f.actor.attacks[0]!.id,targetId=f.enemy.id;
  expect(getLegalActions(f.state,actorId).some(a=>a.type===type&&a.attackId===attackId&&a.targetId===targetId)).toBe(true);
  return applyAction(f.state,{type,actorId,attackId,targetId});
}
const strikes=(s:CombatState)=>s.log.filter(e=>e.actorId===base.id&&["hit","miss"].includes(e.type));
const bane=(s:CombatState)=>s.log.filter(e=>e.tag==="equipment-v5-bane");
const physical=(s:CombatState)=>s.log.find(e=>e.type==="damage"&&!e.tag);
describe("Bane — schema/forja/economia",()=>{
  it("requer designação antes da compra e preço +1 equivalente não é bônus base",()=>{
    expect(applyEconomyCommand(base,weaponBuy).ok).toBe(false);
    expect(previewComposedPurchase({...weaponBuy,mode:"equipment"}).ok).toBe(false);
    expect(EconomyCommandSchema.safeParse({...weaponBuy,baneDesignation:{type:"humanoid",subtype:"banana"}}).success).toBe(false);
    expect(EconomyCommandSchema.safeParse({...weaponBuy,baneDesignation:{type:"dragon",subtype:"orc"}}).success).toBe(false);
    expect(applyEconomyCommand(base,{...weaponBuy,specialAbilityIds:[],baneDesignation:orcs}).ok).toBe(false);
    expect(applyEconomyCommand(base,{...weaponBuy,specialAbilityIds:[BANE_PROPERTY_ID,BANE_PROPERTY_ID],baneDesignation:orcs}).ok).toBe(false);
    const preview=previewComposedPurchase({...weaponBuy,mode:"equipment",baneDesignation:orcs});
    expect(preview.ok).toBe(true);
    if(!preview.ok)throw new Error(preview.error);
    expect(preview.result).toMatchObject({enhancement:1,equivalentBonus:2,baneDesignation:orcs,totalPriceCp:831_500});
    expect(preview.result.composedId).toContain("--bane-humanoid-orc");
    expect(parseLegacyComposedId(preview.result.composedId)).toMatchObject({baneDesignation:orcs,enhancement:1,specialAbilityIds:[BANE_PROPERTY_ID]});
    expect(resolveComposedWeaponById(preview.result.composedId)?.namePt).toContain("Orcs");
    expect(applyEconomyCommand(base,{action:"buy",itemId:preview.result.composedId,quantity:1}).ok).toBe(false);
    expect(resolveComposedWeaponById("longsword--plus1--ab-ability-weap-bane")?.baneDesignation).toBeUndefined();
  });
  it("carrinho MCP mantém a designação na simulação/instância e marca propriedade parcial",()=>{
    const op=ShopCartOperationSchema.parse({...weaponBuy,baneDesignation:orcs,equipAfterBuy:true,equipSlot:"weapon"});
    const cart=simulateCharacterShopCart(base,[op]);
    expect(cart.valid).toBe(true);
    expect(cart.finalBuild.inventoryInstances?.find(i=>i.boundSlot==="weapon")?.composition?.baneDesignation).toEqual(orcs);
    expect(cart.effectsAndLimitations.some(e=>e.support==="partial")).toBe(true);
    expect(simulateCharacterShopCart(base,[ShopCartOperationSchema.parse(weaponBuy)]).valid).toBe(false);
    expect(base.goldCp).toBe(20_000_000);
  });
  it("todos os IDs designados roundtrip, sem permitir desvio de origem nem adotar alvo em legado",()=>{
    for(const d of BANE_DESIGNATIONS){
      expect(BaneDesignationSchema.safeParse(d.designation).success).toBe(true);
      const r=previewComposedPurchase({...weaponBuy,mode:"equipment",baneDesignation:d.designation});
      expect(r.ok).toBe(true);
      if(r.ok)expect(parseLegacyComposedId(r.result.composedId)?.baneDesignation).toEqual(d.designation);
    }
    expect(parseLegacyComposedId("longsword--plus1--bane-humanoid-orc")).toBeNull();
    expect(parseLegacyComposedId("longsword--plus1--ab-ability-weap-bane--bane-humanoid-orc--bane-giant")).toBeNull();
    const a=equip(orcs), b=equip(giants);
    expect(a.weaponId).not.toBe(b.weaponId);
    expect(a.goldCp).toBe(b.goldCp);
    expect(a.inventoryInstances?.find(i=>i.boundSlot==="weapon")?.composition?.baneDesignation).toEqual(orcs);
    expect(b.inventoryInstances?.find(i=>i.boundSlot==="weapon")?.composition?.baneDesignation).toEqual(giants);
  });
});
describe("Bane — ataque, alvo, redução de dano e crítico",()=>{
  it("tipo/subtipo explícito, independentemente do nome, +2 no acerto e 2d6 na única aplicação de RD",()=>{
    const build=equip(orcs);
    const f=fixture(build,{name:"Dragão renomeado",damageReduction:10,damageReductionBypass:"silver"});
    expect(f.actor.attacks[0]?.equipmentWeaponV2?.version).toBe("equipped-melee-v5-bane");
    expect(resolveCertifiedWeaponBane(f.actor,f.actor.attacks[0]!,f.enemy)).toBe(2);
    const g=fixture(build,{name:"Orc falso",templateId:"not-an-orc",creatureType:"Humanoid",damageReduction:10,damageReductionBypass:"silver"});
    expect(resolveCertifiedWeaponBane(g.actor,g.actor.attacks[0]!,g.enemy)).toBe(0);
    const positive=act(f),negative=act(g);
    expect(strikes(positive)[0]?.bonus).toBe(strikes(negative)[0]!.bonus!+2);
    expect(bane(positive)).toHaveLength(1);
    expect(bane(negative)).toHaveLength(0);
    expect(bane(positive)[0]?.dice?.map(d=>d.sides)).toEqual([6,6]);
    expect(physical(positive)?.dealt).toBe(Math.max(0,physical(positive)!.total!-10));
    expect(physical(positive)?.total).toBe(physical(negative)!.total!+2+bane(positive)[0]!.total!);
  });
  it("confirmação usa o mesmo +2, crítico multiplica bônus numérico mas nunca os 2d6",()=>{
    const build=equip(orcs);
    let result:CombatState|undefined;
    for(let seed=1;seed<=150;seed++){
      const tryResult=act(fixture(build,{},seed));
      if(tryResult.log.some(e=>e.type==="crit")){result=tryResult;break;}
    }
    expect(result).toBeTruthy();
    expect(result!.log.find(e=>e.type==="crit")?.bonus).toBe(strikes(result!)[0]?.bonus);
    expect(bane(result!)).toHaveLength(1);
    expect(physical(result!)?.dice?.map(d=>d.sides)).toEqual([8,8,6,6]);
    expect(bane(result!)[0]?.dice).toHaveLength(2);
  });
  it("Arma Mágica Maior +5 não acumula com +1 Bane (+3 contra alvo), preserva dados extras",()=>{
    const build=equip(orcs);
    const f=fixture(build);
    f.actor.activeEffects=[{id:"gmw",effectSpecId:"spell:greater-magic-weapon",appliedRound:1,conditions:[],bonusType:"enhancement",attackBonus:5,weaponDamageBonus:5,weaponEnhancementScope:"manufactured"}];
    const g=fixture(build,{templateId:"unknown"});
    g.actor.activeEffects=structuredClone(f.actor.activeEffects);
    const positive=act(f),negative=act(g);
    expect(strikes(positive)[0]?.bonus).toBe(strikes(negative)[0]?.bonus);
    expect(physical(positive)?.total).toBe(physical(negative)!.total!+bane(positive)[0]!.total!);
  });
  it("subtipos do SRD: 127+ registros exatos, kobold é reptiliano, outsiders pelo subtipo e não pela tendência",()=>{
    expect(Object.keys(BANE_CREATURE_SUBTYPES_V1).length).toBeGreaterThan(125);
    expect(BANE_CREATURE_SUBTYPES_V1["kobold-1st-level-warrior"]).toEqual(["humanoid",["reptilian"]]);
    const f=fixture(equip({type:"outsider",subtype:"evil"}),{creatureType:"Outsider",templateId:"tiefling-1st-level-warrior",alignment:"CM"});
    expect(resolveCertifiedWeaponBane(f.actor,f.actor.attacks[0]!,f.enemy)).toBe(0);
    f.enemy.templateId="balor";f.enemy.alignment="N";
    expect(resolveCertifiedWeaponBane(f.actor,f.actor.attacks[0]!,f.enemy)).toBe(2);
  });
  it("polimorfia muda o alvo; a origem antiga, nome ou token não recupera subtipo perdido",()=>{
    const f=fixture(equip(giants),{raceId:"human",templateId:"orc-1st-level-warrior",hitDiceCount:13,level:13});
    expect(resolveCertifiedWeaponBane(f.actor,f.actor.attacks[0]!,f.enemy)).toBe(0);
    f.enemy.position={x:5,y:2};
    const transformed=applyTransformationToCombatant(f.state,f.enemy,{sourceKind:"polymorph",formId:"cave-troll",casterLevel:13,verifiedSpellSource:true});
    if(!transformed.ok)throw new Error(transformed.error);
    expect(resolveCertifiedWeaponBane(f.actor,f.actor.attacks[0]!,f.enemy)).toBe(2);
  });
  it("certificado incorreto ou antimagia suprime Bane sem duplicar pacotes",()=>{
    const a=fixture(equip(orcs));a.actor.attacks[0]!.equipmentWeaponV2!.baneDesignation=giants;
    expect(validWeaponV2Certificate(a.actor,a.actor.attacks[0]!)).toBeUndefined();
    expect(bane(act(a))).toHaveLength(0);
    const b=fixture(equip(orcs));b.actor.activeEffects=[{id:"amf",effectSpecId:"spell:antimagic-field",appliedRound:1,conditions:[],antimagicFieldRadiusFeet:10}];
    expect(bane(act(b))).toHaveLength(0);
  });
});
describe("Speed em arcos — recibo exato",()=>{
  it("compõe arcos com Bane e Speed; manual, reload e lote restante usam 1 slot extra, mais 2d6 por acerto",()=>{
    const f=fixture(equip(orcs,"longbow",["ability-weap-speed"]));
    expect(f.actor.attacks[0]!.equipmentWeaponV2?.version).toBe("equipped-bow-v5-bane-speed");
    expect(buildCanonicalAttackSequenceSlots(f.state,f.actor,f.actor.attacks[0]!).slots.map(x=>x.origin)).toEqual(["bab","weapon-speed","bab","bab"]);
    const first=act(f);
    const saved=JSON.parse(JSON.stringify(first)) as CombatState;
    const actor=saved.combatants.find(c=>c.id===f.actor.id)!;
    expect(getAttackSequenceSummary(saved,actor)?.remainingSlots.map(s=>s.origin)).toEqual(["weapon-speed","bab","bab"]);
    const r=act({...f,state:saved,actor,enemy:saved.combatants.find(c=>c.id===f.enemy.id)!},"full-attack");
    expect(strikes(r)).toHaveLength(4);
    expect(r.log.filter(e=>e.tag==="equipment-v3-weapon-speed")).toHaveLength(1);
    expect(bane(r)).toHaveLength(strikes(r).filter(s=>s.type==="hit").length);
    expect(getLegalActions(r,actor.id).filter(a=>a.type==="attack"||a.type==="full-attack")).toHaveLength(0);
  });
  it("não acumula com Velocidade, mas Tiro Rápido continua distinto; após movimento não ganha ataque extra",()=>{
    const f=fixture(equip(undefined,"shortbow",["ability-weap-speed"]));
    f.actor.activeEffects=[{id:"haste",effectSpecId:"spell:haste",appliedRound:1,conditions:[],extraAttack:true}];
    expect(buildCanonicalAttackSequenceSlots(f.state,f.actor,f.actor.attacks[0]!,{style:"rapid-shot"}).slots.map(s=>s.origin)).toEqual(["bab","haste","bab","bab","rapid-shot"]);
    f.actor.usedMove=true;f.actor.movedThisTurn=true;f.actor.movedFeet=10;
    expect(getLegalActions(f.state,f.actor.id).some(a=>a.type==="full-attack")).toBe(false);
    expect(strikes(act(f))).toHaveLength(1);
  });
  it("bestas não ganham Speed automaticamente sem host de recarga; V5 de arco resta inerte na antimagia",()=>{
    const crossbow=fixture(equip(undefined,"light-crossbow",["ability-weap-speed"]));
    expect(crossbow.actor.attacks[0]?.equipmentWeaponV2).toBeUndefined();
    const crossbowBane=fixture(equip(orcs,"light-crossbow",["ability-weap-speed"]));
    expect(crossbowBane.actor.attacks[0]?.equipmentWeaponV2?.version).toBe("equipped-ranged-v5-bane");
    expect(buildCanonicalAttackSequenceSlots(crossbowBane.state,crossbowBane.actor,crossbowBane.actor.attacks[0]!).slots.map(s=>s.origin)).toEqual(["bab","bab","bab"]);
    expect(bane(act(crossbowBane))).toHaveLength(1);
    const f=fixture(equip(undefined,"longbow",["ability-weap-speed"]));
    f.actor.activeEffects=[{id:"amf",effectSpecId:"spell:antimagic-field",appliedRound:1,conditions:[],antimagicFieldRadiusFeet:10}];
    expect(buildCanonicalAttackSequenceSlots(f.state,f.actor,f.actor.attacks[0]!).slots.map(s=>s.origin)).toEqual(["bab","bab","bab"]);
  });
});


describe("Integração V5 + fonte de empunhadura/ordem elemental",()=>{
  it("mesma instância Bane/Speed/Flaming burst/Holy, portador oposto, desligar base sem perder demais riders, reload",()=>{
    const build={...equip(orcs,"longsword",["ability-weap-holy","ability-weap-flaming-burst","ability-weap-speed"]),alignment:"CM" as const};
    const f=fixture(build,{alignment:"CM"});
    const cert=f.actor.attacks[0]!.equipmentWeaponV2!;
    expect(cert.version).toBe("equipped-melee-v5-bane");
    expect(activeNegativeLevels(f.actor)).toBe(1);
    expect(f.actor.weaponAlignmentSources).toEqual([{instanceId:cert.instanceId,property:"holy"}]);
    expect(resolveCertifiedWeaponBane(f.actor,f.actor.attacks[0]!,f.enemy)).toBe(2);
    const command=getLegalActions(f.state,f.actor.id).find(c=>c.type==="weapon-element-command"&&c.abilityId==="ability-weap-flaming-burst")!;
    expect(command).toMatchObject({itemId:cert.instanceId,armed:false});
    let state=applyAction(f.state,command);
    state=JSON.parse(JSON.stringify(state)) as CombatState;
    let actor=state.combatants.find(c=>c.id===f.actor.id)!;
    const rider=resolveWeaponV2Hit(actor,actor.attacks[0]!,f.enemy,"confirmed")!;
    expect(rider.alignmentBypass).toEqual(["good"]);
    expect(rider.extraDamage.map(d=>[d.property,d.dice.sides])).toEqual([["bane",6],["holy",6],["flaming-burst",10]]);
    expect(rider.adjudication).toEqual([]);
    // Standard command consumes the action; use real end-turn transitions.
    state=applyAction(state,{type:"end-turn",actorId:currentActor(state).id});
    for(let i=0;i<2&&currentActor(state).id!==actor.id;i++)state=applyAction(state,{type:"end-turn",actorId:currentActor(state).id});
    actor=state.combatants.find(c=>c.id===f.actor.id)!;
    expect(currentActor(state).id).toBe(actor.id);
    const attacked=act({state,actor,enemy:state.combatants.find(c=>c.id===f.enemy.id)!},"full-attack");
    expect(strikes(attacked)).toHaveLength(4);
    expect(attacked.log.filter(e=>e.tag==="equipment-v3-weapon-speed")).toHaveLength(1);
    expect(attacked.log.some(e=>e.tag==="equipment-v5-bane")).toBe(true);
    expect(attacked.log.some(e=>e.tag==="equipment-v2-holy")).toBe(true);
    expect(attacked.log.filter(e=>e.tag==="equipment-v2-flaming-burst").every(e=>e.dice?.every(d=>d.sides===10))).toBe(true);
    expect(activeNegativeLevels(attacked.combatants.find(c=>c.id===actor.id)!)).toBe(1);
  });
});
