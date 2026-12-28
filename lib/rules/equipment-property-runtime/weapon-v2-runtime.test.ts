import {describe,expect,it} from "vitest";
import {applyEconomyCommand} from "@/lib/server/economy";
import {equipItemByInstance} from "@/lib/game/inventory";
import {combatantFromBuild} from "@/lib/game/build-character";
import {startCombat,applyAction,getLegalActions,buildCanonicalAttackSequenceSlots,getAttackSequenceSummary} from "@/lib/rules/combat/engine";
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
  it("duplicata atestada não soma nem duplica; portador Mal recebe Holy com penalidade de empunhadura contabilizada",()=>{
    const {build}=fixtureBuild();
    const f=fixture(7001,build);
    const profile=getCombatantEquipmentProfile(f.actor)!;
    const proof=profile.items.find(i=>i.slot==="weapon")!.weaponV2Evidence!;
    proof.propertyIds.push("ability-weap-flaming");
    const old=f.actor.attacks[0]!.equipmentWeaponV2!;
    f.actor.attacks[0]!.equipmentWeaponV2={...old,propertyIds:[...old.propertyIds,"ability-weap-flaming"]};
    expect(packets(attack(f.state,f.actor,f.enemy)).map(e=>e.tag)).toEqual(["equipment-v2-frost","equipment-v2-shock","equipment-v2-holy"]);
    const evil=fixture(7001,{...build,alignment:"CM"});
    expect(resolveWeaponV2Hit(evil.actor,evil.actor.attacks[0]!,evil.enemy)?.alignmentBypass).toEqual(["good"]);
    expect(packets(attack(evil.state,evil.actor,evil.enemy)).map(e=>e.tag)).toEqual(["equipment-v2-flaming","equipment-v2-frost","equipment-v2-shock","equipment-v2-holy"]);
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

describe("Velocidade em arma forjada: sequência canônica",()=>{
  const attackRolls=(state:CombatState,actorId:string)=>state.log.filter(ev=>["hit","miss"].includes(ev.type)&&ev.actorId===actorId&&ev.dice?.[0]?.sides===20);
  const origins=(f:ReturnType<typeof fixture>)=>buildCanonicalAttackSequenceSlots(f.state,f.actor,f.actor.attacks[0]!).slots.map(s=>[s.origin,s.penalty]);
  it("compõe 1 slot extra a BAB cheio, lote gasta a ação completa sem reabrir outro ataque",()=>{
    const {build}=fixtureBuild("club",["ability-weap-speed"]);
    const f=fixture(7001,build);
    expect(origins(f)).toEqual([["bab",0],["weapon-speed",0],["bab",-5]]);
    const full=attack(f.state,f.actor,f.enemy,"full-attack");
    expect(attackRolls(full,f.actor.id)).toHaveLength(3);
    expect(full.log.filter(e=>e.tag==="equipment-v3-weapon-speed")).toHaveLength(1);
    expect(full.combatants.find(c=>c.id===f.actor.id)?.usedFullRound).toBe(true);
    expect(getAttackSequenceSummary(full,full.combatants.find(c=>c.id===f.actor.id)!)).toBeNull();
    expect(getLegalActions(full,f.actor.id).filter(a=>a.type==="attack"||a.type==="full-attack")).toHaveLength(0);
  });
  it("BAB baixo ganha ataque total; um ataque padrão após movimento não ganha golpe extra",()=>{
    const {build}=fixtureBuild("club",["ability-weap-speed"]);
    const f=fixture(7001,build); f.actor.bab=1;
    expect(origins(f)).toEqual([["bab",0],["weapon-speed",0]]);
    const full=attack(f.state,f.actor,f.enemy,"full-attack");
    expect(attackRolls(full,f.actor.id)).toHaveLength(2);
    const moved=fixture(7001,build); moved.actor.bab=1;moved.actor.usedMove=true;moved.actor.movedFeet=10;moved.actor.movedThisTurn=true;
    expect(getLegalActions(moved.state,moved.actor.id).some(a=>a.type==="full-attack")).toBe(false);
    const r=attack(moved.state,moved.actor,moved.enemy);
    expect(attackRolls(r,moved.actor.id)).toHaveLength(1);
    expect(getAttackSequenceSummary(r,r.combatants.find(c=>c.id===moved.actor.id)!)).toBeNull();
  });
  it.each(["extraAttack","extraMeleeAttack"] as const)("não acumula com efeito equivalente %s",(field)=>{
    const {build}=fixtureBuild("club",["ability-weap-speed"]);
    const f=fixture(7001,build);
    f.actor.activeEffects=[{id:"haste-fixture",effectSpecId:"spell:haste",appliedRound:1,conditions:[],[field]:true}];
    expect(origins(f)).toEqual([["bab",0],["haste",0],["bab",-5]]);
    expect(attackRolls(attack(f.state,f.actor,f.enemy,"full-attack"),f.actor.id)).toHaveLength(3);
  });
  it("manual + serialização + conclusão em lote nunca duplica o slot de Velocidade",()=>{
    const {build}=fixtureBuild("club",["ability-weap-speed"]);
    const f=fixture(7001,build);
    const step=attack(f.state,f.actor,f.enemy);
    const owner=step.combatants.find(c=>c.id===f.actor.id)!;
    expect(getAttackSequenceSummary(step,owner)?.remainingSlots.map(s=>s.origin)).toEqual(["weapon-speed","bab"]);
    const restored=JSON.parse(JSON.stringify(step)) as CombatState;
    const rActor=restored.combatants.find(c=>c.id===owner.id)!;
    const rTarget=restored.combatants.find(c=>c.id===f.enemy.id)!;
    const second=attack(restored,rActor,rTarget);
    const sActor=second.combatants.find(c=>c.id===owner.id)!;
    expect(getAttackSequenceSummary(second,sActor)?.remainingSlots.map(s=>s.origin)).toEqual(["bab"]);
    const last=attack(second,sActor,second.combatants.find(c=>c.id===f.enemy.id)!,"full-attack");
    expect(attackRolls(last,owner.id)).toHaveLength(3);
    expect(last.log.filter(e=>e.tag==="equipment-v3-weapon-speed")).toHaveLength(1);
    expect(getLegalActions(last,owner.id).some(a=>a.type==="attack"||a.type==="full-attack")).toBe(false);
  });
  it("Campo Antimagia durante a sequência elimina só slot Speed restante, não golpes iterativos",()=>{
    const {build}=fixtureBuild("club",["ability-weap-speed"]);
    const f=fixture(7001,build);
    const step=attack(f.state,f.actor,f.enemy);
    const owner=step.combatants.find(c=>c.id===f.actor.id)!;
    owner.activeEffects=[{id:"amf",effectSpecId:"spell:antimagic-field",appliedRound:1,conditions:[],antimagicFieldRadiusFeet:10}];
    expect(getAttackSequenceSummary(step,owner)?.remainingSlots.map(s=>s.origin)).toEqual(["bab"]);
    const summary=getAttackSequenceSummary(step,owner)!;
    expect(summary.completedCount).toBe(1);expect(summary.totalCount).toBe(2);
    const last=attack(step,owner,step.combatants.find(c=>c.id===f.enemy.id)!,"full-attack");
    expect(attackRolls(last,owner.id)).toHaveLength(2);
    expect(getAttackSequenceSummary(last,last.combatants.find(c=>c.id===owner.id)!)).toBeNull();
  });
  it("instância inconsistente/antimagia inicial não criam slot adicional",()=>{
    const {build}=fixtureBuild("club",["ability-weap-speed"]);
    const f=fixture(7001,build);
    const profile=f.actor.attacks[0]!;
    profile.equipmentWeaponV2={...profile.equipmentWeaponV2!,instanceId:"inconsistente"};
    expect(origins(f)).toEqual([["bab",0],["bab",-5]]);
    const suppressed=fixture(7001,build);
    suppressed.actor.activeEffects=[{id:"amf",effectSpecId:"spell:antimagic-field",appliedRound:1,conditions:[],antimagicFieldRadiusFeet:10}];
    expect(origins(suppressed)).toEqual([["bab",0],["bab",-5]]);
  });
  it.each([true,"war-troll"] as const)("forma %s preserva arma fisicamente compatível",(form)=>{
    const {build}=fixtureBuild("club",["ability-weap-speed"]);
    const f=fixture(7001,build,{},form);
    const slots=origins(f);
    expect(slots.filter(([origin])=>origin==="weapon-speed")).toHaveLength(1);
    expect(slots.find(([origin])=>origin==="weapon-speed")?.[1]).toBe(0);
  });
});

describe("V4 alinhamentos restantes — instância, alvo e RD",()=>{
  it.each([
    {property:"unholy",opposed:"LB",bypass:"evil",wearerOpposed:"NB"},
    {property:"axiomatic",opposed:"CM",bypass:"lawful",wearerOpposed:"CB"},
    {property:"anarchic",opposed:"LN",bypass:"chaotic",wearerOpposed:"LB"},
  ] as const)("$property: tendência oposta +2d6, RD e empunhador incompatível",({property,opposed,bypass,wearerOpposed})=>{
    const {build:original}=fixtureBuild("club",["ability-weap-"+property,"ability-weap-flaming"]);
    const build={...original,alignment:"N" as const};
    const f=fixture(7001,build,{alignment:opposed,damageReduction:15,damageReductionBypass:bypass});
    expect(f.actor.attacks[0]?.equipmentWeaponV2?.version).toBe("equipped-melee-v4-alignment-riders");
    const r=attack(f.state,f.actor,f.enemy);
    const packet=packets(r).find(e=>e.tag==="equipment-v2-"+property);
    expect(packet?.dice?.map(d=>d.sides)).toEqual([6,6]);
    expect(packet?.dealt).toBe(packet?.total);
    const baseDamage=r.log.find(e=>e.type==="damage"&&!e.tag)!;
    expect(baseDamage.dealt).toBe(baseDamage.total);
    const neutral=fixture(7001,build,{alignment:"N",damageReduction:15,damageReductionBypass:bypass});
    const neutralResult=attack(neutral.state,neutral.actor,neutral.enemy);
    expect(packets(neutralResult).filter(e=>e.tag==="equipment-v2-"+property)).toHaveLength(0);
    const neutralBase=neutralResult.log.find(e=>e.type==="damage"&&!e.tag)!;
    expect(neutralBase.dealt).toBe(neutralBase.total); // RD is independent of target alignment
    const unknown=fixture(7001,build,{alignment:undefined,creatureType:"Undead"});
    expect(resolveWeaponV2Hit(unknown.actor,unknown.actor.attacks[0]!,unknown.enemy)?.adjudication).toContain("unknown-target-alignment:"+property);
    const wrong=fixture(7001,{...build,alignment:wearerOpposed},{alignment:opposed});
    const adjudication=resolveWeaponV2Hit(wrong.actor,wrong.actor.attacks[0]!,wrong.enemy);
    expect(adjudication?.adjudication).not.toContain("opposed-wielder-level-pending:"+property);
    expect(adjudication?.alignmentBypass).toEqual([bypass]);
    const wrongResult=attack(wrong.state,wrong.actor,wrong.enemy);
    expect(packets(wrongResult).map(e=>e.tag)).toEqual(["equipment-v2-"+property,"equipment-v2-flaming"]);
    expect(wrongResult.combatants.find(c=>c.id===wrong.actor.id)?.negativeLevels??0).toBe(0);
    expect(wrong.actor.weaponAlignmentSources).toEqual([{instanceId:wrong.actor.attacks[0]!.equipmentWeaponV2!.instanceId,property}]);
    // Old snapshots retain the earlier fail-closed compatibility behavior.
    const legacy=structuredClone(wrong.actor);delete legacy.weaponPropertyRuntimeVersion;delete legacy.weaponAlignmentSources;
    expect(resolveWeaponV2Hit(legacy,legacy.attacks[0]!,wrong.enemy)?.adjudication).toContain("opposed-wielder-level-pending:"+property);
  });
  it("dois eixos independentes e subtipo explícito do extraplanar, sem multiplicar no crítico",()=>{
    const {build}=fixtureBuild("club",["ability-weap-holy","ability-weap-axiomatic"]);
    const neutral={...build,alignment:"N" as const};
    let proved=false;
    for(let seed=1;seed<=150;seed++){
      const f=fixture(seed,neutral,{alignment:"N",creatureType:"Outsider (Evil, Chaotic)",damageReduction:15,damageReductionBypass:"good and lawful"});
      const r=attack(f.state,f.actor,f.enemy);
      if(!r.log.some(e=>e.type==="crit"))continue;
      expect(packets(r).map(e=>[e.tag,e.dice?.map(d=>d.sides)])).toEqual([["equipment-v2-holy",[6,6]],["equipment-v2-axiomatic",[6,6]]]);
      const baseDmg=r.log.find(e=>e.type==="damage"&&!e.tag)!;
      expect(baseDmg.dealt).toBe(baseDmg.total);
      proved=true;break;
    }
    expect(proved).toBe(true);
  });
  it.each([true,"war-troll"] as const)("forma %s conserva V4 sem duplicar extras",(form)=>{
    const {build}=fixtureBuild("club",["ability-weap-axiomatic","ability-weap-flaming-burst","ability-weap-speed"]);
    const f=fixture(7001,build,{alignment:"CM"},form);
    const r=attack(f.state,f.actor,f.enemy);
    expect(packets(r).filter(e=>e.tag==="equipment-v2-axiomatic")).toHaveLength(1);
    expect(packets(r).filter(e=>e.tag==="equipment-v2-flaming-burst"&&e.dice?.[0]?.sides===6)).toHaveLength(1);
    expect(buildCanonicalAttackSequenceSlots(f.state,f.actor,f.actor.attacks[0]!).slots.filter(s=>s.origin==="weapon-speed")).toHaveLength(1);
  });
  it("certificados históricos V2/V3 não promovem propriedade V4 nem perdem extras existentes",()=>{
    const {build}=fixtureBuild("club",["ability-weap-axiomatic","ability-weap-flaming","ability-weap-speed"]);
    for(const version of ["equipped-melee-v2-legacy-on","equipped-melee-v3-confirmed-riders"] as const){
      const f=fixture(7001,build,{alignment:"CM"});
      const p=f.actor.attacks[0]!;
      p.equipmentWeaponV2={...p.equipmentWeaponV2!,version,propertyIds:version==="equipped-melee-v2-legacy-on"?["ability-weap-flaming"]:["ability-weap-flaming","ability-weap-speed"]};
      expect(validWeaponV2Certificate(f.actor,p)).toBeTruthy();
      const r=attack(f.state,f.actor,f.enemy);
      expect(packets(r).map(x=>x.tag)).toEqual(["equipment-v2-flaming"]);
      expect(buildCanonicalAttackSequenceSlots(f.state,f.actor,p).slots.some(s=>s.origin==="weapon-speed")).toBe(version==="equipped-melee-v3-confirmed-riders");
    }
  });
});
