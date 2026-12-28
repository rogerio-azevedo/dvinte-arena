import {describe,expect,it} from "vitest";
import {applyEconomyCommand} from "@/lib/server/economy";
import {equipItemByInstance} from "@/lib/game/inventory";
import {combatantFromBuild} from "@/lib/game/build-character";
import {startCombat,applyAction,getLegalActions} from "@/lib/rules/combat/engine";
import {makeCombatant} from "@/lib/rules/combat/factory";
import {applyTransformationToCombatant,revertTransformationOnCombatant} from "@/lib/rules/transformation";
import {validWeaponV2Certificate,resolveWeaponV2Hit,buildWeaponV2Certificate} from "./weapon-v2-runtime";
import type {CharacterBuild,CombatState,Combatant} from "@/lib/rules/types";
import {getCombatantEquipmentProfile} from "@/lib/rules/wild-shape-equipment";

const propertyIds=["ability-weap-flaming","ability-weap-frost","ability-weap-shock","ability-weap-holy"];
const base:CharacterBuild={id:"ramza-v2-synthetic",name:"Ramza sintético",raceId:"human",classId:"cleric",level:13,
  alignment:"NB",baseScores:{str:18,dex:10,con:14,int:10,wis:17,cha:14},levelScores:{wis:3},
  skillRanks:{concentration:16},feats:["toughness"],weaponId:"mace",armorId:"full-plate",shieldId:"heavy-steel",
  gear:{},spells:["polymorph"],xp:78000,goldCp:15000000};
function fixtureBuild(baseId="club",specialAbilityIds=propertyIds){
  const buyer:CharacterBuild=baseId==="club"?base:{...base,classId:"fighter",spells:[]};
  const bought=applyEconomyCommand(buyer,{action:"compose-buy",baseId,masterwork:true,enhancement:1,specialAbilityIds});
  if(!bought.ok||!bought.ledgerEntry?.instanceId)throw new Error(bought.ok?"missing fixture instance":bought.error);
  const equipped=equipItemByInstance(bought.build,{instanceId:bought.ledgerEntry.instanceId,slot:"weapon"});
  if(!equipped.ok)throw new Error(equipped.error);
  return {build:equipped.build,instanceId:bought.ledgerEntry.instanceId};
}
function fixture(seed:number,build:CharacterBuild,overrides:Partial<Combatant>={},transformed:false|true|"war-troll"=false){
  const hero=combatantFromBuild(build,{x:2,y:2});
  const target=makeCombatant({id:"evil-fixture",name:"Alvo",team:"monsters",position:{x:3,y:2},
    hp:1000,bab:1,abilities:{str:10,dex:10,con:10,int:10,wis:10,cha:10},attacks:[]});
  Object.assign(target,{alignment:"CM",damageReduction:15,damageReductionBypass:"good",...overrides});
  const state=startCombat({seed,party:[hero],monsters:[target],map:{width:16,height:16,walls:[]},
    rulesVersion:"tactics-v2",transformationAbilityVersion:"srd-ex-trigger-v1"});
  const actor=state.combatants.find(c=>c.id===hero.id)!;
  const enemy=state.combatants.find(c=>c.id===target.id)!;
  state.turnIndex=state.initiative.findIndex(i=>i.id===actor.id);
  if(transformed){
    enemy.position={x:4,y:2};
    const r=applyTransformationToCombatant(state,actor,{sourceKind:"polymorph",formId:transformed==="war-troll"?"war-troll":"cave-troll",casterLevel:13,verifiedSpellSource:true});
    if(!r.ok)throw new Error(r.error);
  }
  return {state,actor,enemy};
}
function attack(state:CombatState,actor:Combatant,enemy:Combatant,type:"attack"|"full-attack"="attack"){
  const attackId=actor.weaponItemId!;
  expect(getLegalActions(state,actor.id).some(a=>a.type===type&&a.attackId===attackId&&a.targetId===enemy.id)).toBe(true);
  return applyAction(state,{type,actorId:actor.id,attackId,targetId:enemy.id});
}
const packets=(s:CombatState)=>s.log.filter(e=>e.type==="damage"&&e.tag?.startsWith("equipment-v2-"));

describe("runtime V2 clava equipada de Ramza",()=>{
  it("normal, três elementos independentes + Holy, RD Bem supera 15, resistência e imunidade por pacote",()=>{
    const {build,instanceId}=fixtureBuild();
    const {state,actor,enemy}=fixture(7001,build,{damageResistances:{fire:10},damageImmunities:["cold"]});
    expect(actor.attacks[0]?.equipmentWeaponV2?.instanceId).toBe(instanceId);
    expect(actor.attacks[0]?.equipmentWeaponV2?.enhancement).toBe(1);
    expect(validWeaponV2Certificate(actor,actor.attacks[0]!)).toBeTruthy();
    const result=attack(state,actor,enemy);
    const damage=packets(result);
    expect(damage.map(e=>e.tag)).toEqual(["equipment-v2-flaming","equipment-v2-frost","equipment-v2-shock","equipment-v2-holy"]);
    expect(damage.map(e=>e.dice?.length)).toEqual([1,1,1,2]);
    expect(damage[0]?.dealt).toBe(0);expect(damage[1]?.dealt).toBe(0);
    expect(damage[2]?.dealt).toBe(damage[2]?.total);expect(damage[3]?.dealt).toBe(damage[3]?.total);
    const baseDmg=result.log.find(e=>e.type==="damage"&&!e.tag)!;
    expect(baseDmg.dealt).toBe(baseDmg.total);
    expect(result.log.filter(e=>e.type==="damage")).toHaveLength(5);
  });
  it("Ataque Total aplica quatro pacotes por acerto, crítico sem multiplicar extras",()=>{
    const {build}=fixtureBuild();
    // V0 fixes the +1 typed-pair inflation, so exact seed hit counts from V2
    // alone can differ. Require both mixed and all-hit outcomes within seeded runs.
    const outcomes=new Set<number>();
    for(let seed=1;seed<=100;seed++){
      const f=fixture(seed,build);
      const full=attack(f.state,f.actor,f.enemy,"full-attack");
      const hits=full.log.filter(e=>e.type==="hit"&&e.actorId===f.actor.id).length;
      expect(packets(full)).toHaveLength(hits*4);
      if(hits===1)expect(full.log.filter(e=>e.type==="miss")).toHaveLength(1);
      outcomes.add(hits);
      if(outcomes.has(1)&&outcomes.has(2))break;
    }
    expect(outcomes.has(1)).toBe(true);expect(outcomes.has(2)).toBe(true);
    // Search a bounded set of deterministic seeds for a natural-20 confirmation.
    let critical:CombatState|undefined;
    for(let seed=1;seed<=100;seed++){
      const x=fixture(seed,build);
      const r=attack(x.state,x.actor,x.enemy);
      if(r.log.some(e=>e.type==="crit")){critical=r;break;}
    }
    expect(critical).toBeDefined();
    expect(packets(critical!).map(e=>e.dice?.length)).toEqual([1,1,1,2]);
    expect(critical!.log.find(e=>e.type==="damage"&&!e.tag)?.dice?.length).toBe(2);
  });
  it("Holy condicional: neutro e desconhecido sem 2d6; subtipo explícito Mal ainda corresponde",()=>{
    const {build}=fixtureBuild();
    for(const alignment of ["N",undefined] as const){
      const f=fixture(7001,build,{alignment});
      expect(packets(attack(f.state,f.actor,f.enemy)).map(e=>e.tag)).toEqual(["equipment-v2-flaming","equipment-v2-frost","equipment-v2-shock"]);
    }
    const s=fixture(7001,build,{alignment:"N",creatureType:"Outsider (Evil)"});
    expect(packets(attack(s.state,s.actor,s.enemy)).some(e=>e.tag==="equipment-v2-holy")).toBe(true);
  });
  it("certificado inexato, stale ou outro item não aplica nem pacote legado duplicado",()=>{
    const {build}=fixtureBuild();
    const f=fixture(7001,build);
    expect(f.actor.attacks[0]?.equipmentWeaponV2).toBeTruthy();
    f.actor.attacks[0]!.equipmentWeaponV2={...f.actor.attacks[0]!.equipmentWeaponV2!,instanceId:"wrong"};
    expect(resolveWeaponV2Hit(f.actor,f.actor.attacks[0]!,f.enemy)).toBeNull();
    expect(packets(attack(f.state,f.actor,f.enemy))).toEqual([]);
    expect(buildWeaponV2Certificate({...build,inventoryInstances:build.inventoryInstances?.map(i=>({...i,boundSlot:undefined}))},build.weaponId,"melee")).toBeUndefined();
  });
  it("duplicata atestada não soma nem duplica; portador Mal não recebe Holy enquanto penalidade pendente",()=>{
    const {build}=fixtureBuild();
    const f=fixture(7001,build);
    const profile=getCombatantEquipmentProfile(f.actor)!;
    const proof=profile.items.find(i=>i.slot==="weapon")!.weaponV2Evidence!;
    proof.propertyIds.push("ability-weap-flaming");
    const old=f.actor.attacks[0]!.equipmentWeaponV2!;
    f.actor.attacks[0]!.equipmentWeaponV2={...old,propertyIds:[...old.propertyIds,"ability-weap-flaming"]};
    expect(packets(attack(f.state,f.actor,f.enemy)).map(e=>e.tag)).toEqual(["equipment-v2-frost","equipment-v2-shock","equipment-v2-holy"]);
    const evil=fixture(7001,{...build,alignment:"CM"});
    expect(resolveWeaponV2Hit(evil.actor,evil.actor.attacks[0]!,evil.enemy)?.alignmentBypass).toEqual([]);
    expect(packets(attack(evil.state,evil.actor,evil.enemy)).map(e=>e.tag)).toEqual(["equipment-v2-flaming","equipment-v2-frost","equipment-v2-shock"]);
  });
  it.each([true,"war-troll"] as const)("Forma %s após transformação conserva certificado e aplica três elementos + Holy uma vez",(form)=>{
    const {build}=fixtureBuild();
    const f=fixture(7001,build,{},form);
    expect(validWeaponV2Certificate(f.actor,f.actor.attacks[0]!)).toBeTruthy();
    const r=attack(f.state,f.actor,f.enemy);
    expect(packets(r).map(e=>e.tag)).toEqual(["equipment-v2-flaming","equipment-v2-frost","equipment-v2-shock","equipment-v2-holy"]);
    const actor=r.combatants.find(c=>c.id===f.actor.id)!;
    expect(revertTransformationOnCombatant(r,actor).reverted).toBe(true);
    expect(validWeaponV2Certificate(actor,actor.attacks[0]!)).toBeTruthy();
  });
});


describe("runtime V3 confirmação de propriedades em arma forjada",()=>{
  it.each([
    ["ability-weap-flaming-burst","flaming-burst"],
    ["ability-weap-icy-burst","icy-burst"],
    ["ability-weap-shocking-burst","shocking-burst"],
  ])("%s: +1d6 normal, +2d10 confirmado com machado x3, inclusive contra imunidade a crítico",(id,tag)=>{
    const {build}=fixtureBuild("greataxe",[id]);
    const outcomes=new Set<string>();
    for(let seed=1;seed<=160;seed++){
      const f=fixture(seed,build,{critImmune:true,creatureType:"Humanoid",damageReduction:0});
      const profile=f.actor.attacks[0]!;
      expect(profile.critMultiplier).toBe(3);
      expect(profile.equipmentWeaponV2?.version).toBe("equipped-melee-v3-confirmed-riders");
      const r=attack(f.state,f.actor,f.enemy);
      const hit=r.log.find(e=>e.type==="hit"&&e.actorId===f.actor.id);
      if(!hit)continue;
      const extra=packets(r).filter(e=>e.tag==="equipment-v2-"+tag);
      expect(extra[0]?.dice?.map(d=>d.sides)).toEqual([6]);
      if(hit.dice?.[0]?.value===20){
        const confirmation=r.log.find(e=>e.tag==="crit-immune")!;
        const confirmed=confirmation.dice?.[0]?.value!==1&&
          ((confirmation.dice?.[0]?.value===20)||(confirmation.total??0)>=(confirmation.dc??100));
        if(confirmed){
          expect(extra[1]?.dice?.map(d=>d.sides)).toEqual([10,10]);
          expect(r.log.find(e=>e.type==="damage"&&!e.tag)?.dice?.length).toBe(1);
          outcomes.add("confirmed");
        }else{
          expect(extra).toHaveLength(1);
          outcomes.add("failed");
        }
      }else{
        expect(extra).toHaveLength(1);
        outcomes.add("normal");
      }
      if(outcomes.size===3)break;
    }
    expect(outcomes.has("normal")).toBe(true);
    expect(outcomes.has("confirmed")).toBe(true);
  });
  it("propriedade Vorpal não pode ser forjada em clava",()=>{
    const r=applyEconomyCommand(base,{action:"compose-buy",baseId:"club",masterwork:true,enhancement:1,specialAbilityIds:["ability-weap-vorpal"]});
    expect(r.ok).toBe(false);
  });
  it("Vorpal: 20 natural confirmado elimina alvo humanoide, sem exigir dano crítico",()=>{
    const {build}=fixtureBuild("longsword",["ability-weap-vorpal"]);
    let confirmed=0, otherCrit=0;
    for(let seed=1;seed<=250;seed++){
      const f=fixture(seed,build,{creatureType:"Humanoid",critImmune:false,damageReduction:0});
      const r=attack(f.state,f.actor,f.enemy);
      const hit=r.log.find(e=>e.type==="hit"&&e.actorId===f.actor.id);
      const dead=r.combatants.find(c=>c.id===f.enemy.id)!.hp<=-10;
      const natural=hit?.dice?.[0]?.value;
      const critical=r.log.some(e=>e.type==="crit");
      if(natural===20&&critical){expect(dead).toBe(true);confirmed++;}
      else {expect(dead).toBe(false);if(critical)otherCrit++;}
      if(confirmed&&otherCrit)break;
    }
    expect(confirmed).toBeGreaterThan(0);
    expect(otherCrit).toBeGreaterThan(0);
    let failed=false;
    for(let seed=1;seed<=250;seed++){
      const f=fixture(seed,build,{creatureType:"Humanoid",armorBonus:100,damageReduction:0});
      const r=attack(f.state,f.actor,f.enemy);
      if(r.log.find(e=>e.type==="hit")?.dice?.[0]?.value!==20||r.log.some(e=>e.type==="crit"))continue;
      expect(r.combatants.find(c=>c.id===f.enemy.id)!.hp).toBeGreaterThan(0);
      failed=true;break;
    }
    expect(failed).toBe(true);
  });
  it.each([true,"war-troll"] as const)("Burst preserva instância na forma %s e não duplica pacote legado",(form)=>{
    const {build}=fixtureBuild("club",["ability-weap-flaming-burst","ability-weap-holy"]);
    const f=fixture(7001,build,{},form);
    const r=attack(f.state,f.actor,f.enemy);
    expect(packets(r).filter(e=>e.tag==="equipment-v2-flaming-burst").filter(e=>e.dice?.[0]?.sides===6)).toHaveLength(1);
    expect(packets(r).filter(e=>e.tag==="equipment-v2-holy")).toHaveLength(1);
  });
  it("Vorpal não elimina morto-vivo comum/constructo/limo e anatomia desconhecida fica em adjudicação",()=>{
    const {build}=fixtureBuild("longsword",["ability-weap-vorpal"]);
    for(const type of ["Undead","Construct","Ooze","Aberration"]){
      let saw20=false;
      for(let seed=1;seed<=250;seed++){
        const f=fixture(seed,build,{creatureType:type,damageReduction:0});
        const r=attack(f.state,f.actor,f.enemy);
        if(r.log.find(e=>e.type==="hit")?.dice?.[0]?.value!==20)continue;
        expect(r.combatants.find(c=>c.id===f.enemy.id)!.hp).toBeGreaterThan(0);
        saw20=true;break;
      }
      expect(saw20).toBe(true);
    }
  });
});


describe("V3 conservação da confirmação e instância",()=>{
  it("Vorpal confirmado conserva efeito contra fortificação sem multiplicador e alvo humanoide imune a crítico",()=>{
    const {build}=fixtureBuild("longsword",["ability-weap-vorpal"]);
    for(const overrides of [{fortificationPercent:100},{critImmune:true}]){
      let proved=false;
      for(let seed=1;seed<=250;seed++){
        const f=fixture(seed,build,{creatureType:"Humanoid",damageReduction:0,...overrides});
        const r=attack(f.state,f.actor,f.enemy);
        if(r.log.find(e=>e.type==="hit")?.dice?.[0]?.value!==20)continue;
        const check=r.log.find(e=>e.type==="crit-fail"&&e.dice?.[0]?.sides===20);
        if(!check||check.dice?.[0]?.value===1)continue;
        expect(r.log.some(e=>e.type==="crit")).toBe(false);
        expect(r.log.find(e=>e.type==="damage"&&!e.tag)?.dice?.length).toBe(1);
        expect(r.combatants.find(c=>c.id===f.enemy.id)!.hp).toBeLessThanOrEqual(-10);
        proved=true;break;
      }
      expect(proved).toBe(true);
    }
  });
  it("Campo Antimagia suprime extras e rider de morte sem remover arma da ficha",()=>{
    const {build}=fixtureBuild("longsword",["ability-weap-flaming-burst","ability-weap-vorpal"]);
    let proved=false;
    for(let seed=1;seed<=250;seed++){
      const f=fixture(seed,build,{creatureType:"Humanoid",damageReduction:0,activeEffects:[
        {id:"amf",effectSpecId:"spell:antimagic-field",appliedRound:1,conditions:[],antimagicFieldRadiusFeet:10},
      ]});
      const r=attack(f.state,f.actor,f.enemy);
      if(r.log.find(e=>e.type==="hit")?.dice?.[0]?.value!==20)continue;
      expect(packets(r)).toHaveLength(0);
      expect(r.combatants.find(c=>c.id===f.enemy.id)!.hp).toBeGreaterThan(0);
      expect(r.combatants.find(c=>c.id===f.actor.id)?.weaponItemId).toBe(f.actor.weaponItemId);
      proved=true;break;
    }
    expect(proved).toBe(true);
  });
  it("certificado adulterado não produz Burst nem libera fallback de dano",()=>{
    const {build}=fixtureBuild("club",["ability-weap-flaming-burst"]);
    const f=fixture(7001,build);
    const profile=f.actor.attacks[0]!;
    profile.equipmentWeaponV2={...profile.equipmentWeaponV2!,instanceId:"inconsistente"};
    expect(resolveWeaponV2Hit(f.actor,profile,f.enemy)).toBeNull();
    const r=attack(f.state,f.actor,f.enemy);
    expect(packets(r)).toHaveLength(0);
    expect(r.log.filter(e=>e.type==="damage")).toHaveLength(1);
  });
});
