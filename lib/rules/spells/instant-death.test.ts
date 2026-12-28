import {isSpellEngineExecutable} from "../combat/artifact-substitution";
import {resolveCombatConsumableFromLegacyId} from "./consumables";
import {describe,expect,it} from "vitest";
import {generateCharacter} from "@/lib/game/generate-character";
import {combatantFromBuild} from "@/lib/game/build-character";
import {makeCombatant} from "../combat/factory";
import {startCombat,getLegalActions,applyAction} from "../combat/engine";
import {createInteractiveRollsState} from "../interactive-rolls/core";
import {abilityModifier} from "../character";
import {effectiveAbilityScoreFast} from "../ability-breakdown";
import {spellFocusBonus} from "../combat/feats";
import {restoreRng,rollD20} from "../dice";
import {projectInteractiveRollsForViewer} from "../interactive-rolls/projection";
import {getHonestCatalogSupportForSpell} from "./runtime-contract";
import {resolveCompendiumEntry} from "@/lib/data/compendium";

function fixture(spellId:"finger-of-death"|"power-word-kill",hp=100,fort=99,sr=0,playerTarget=true,cls:"wizard"|"druid"="wizard"){
 const circle=spellId==="power-word-kill"?9:cls==="druid"?8:7;
 const caster=combatantFromBuild({...generateCharacter({classId:cls,level:17,seed:781}),id:"caster",ownerId:"caster-owner",baseScores:{str:10,dex:14,con:14,int:24,wis:24,cha:10},
  grimoire:{preparedSpells:{[`${cls}:${circle}`]:[spellId,spellId]},revision:1}},{x:2,y:2});
 const victim=makeCombatant({id:"victim",name:"Victim",team:"monsters",kind:playerTarget?"pc":"monster",ownerId:playerTarget?"victim-owner":undefined,position:{x:5,y:2},hp,abilities:{str:10,dex:12,con:14,int:10,wis:10,cha:10},bab:2,attacks:[],speed:30,creatureType:"Humanoid"});
 victim.saves.fort=fort;victim.spellResistance=sr;
 const state=startCombat({seed:781,party:[caster],monsters:[victim],map:{width:14,height:10,walls:[]},rulesVersion:"checks-v3",endPolicy:"manual-gm"});
 state.turnIndex=state.initiative.findIndex(i=>i.id===caster.id);
 state.interactiveRolls=createInteractiveRollsState({enabled:true,defaultTimeoutMs:10000,nowMs:1000},"combat");
 for(let seed=1;seed<10000;seed++){const r=restoreRng(seed);const first=rollD20(r),second=rollD20(r);if(first>2&&first<19&&second>2&&second<19){state.rngState=seed;break;}}
 const entry=state.combatants.find(c=>c.id==="caster")!.preparedEntries!.find(e=>e.spellId===spellId&&e.circle===circle)!;
 const action={type:"cast" as const,actorId:"caster",targetId:"victim",spellId,preparedEntryId:entry.entryId};
 return {state,action,entry,circle};
}
const target=(state:ReturnType<typeof fixture>["state"])=>state.combatants.find(c=>c.id==="victim")!;
const spent=(state:ReturnType<typeof fixture>["state"],id:string)=>state.combatants.find(c=>c.id==="caster")!.preparedEntries!.filter(e=>e.spellId===id&&e.spent);
describe("magias de morte sem ataque de toque",()=>{
 it("SRD C7/8 e C9 Guerra, Selos honestos",()=>{
  expect(resolveCompendiumEntry("finger-of-death","spell")).toMatchObject({levelsByList:{wizard:7,sorcerer:7,druid:8},support:"reference"});
  expect(resolveCompendiumEntry("power-word-kill","spell")).toMatchObject({levelsByList:{wizard:9,sorcerer:9,"domain:war":9},support:"reference"});
  expect(getHonestCatalogSupportForSpell("finger-of-death")).toBe("reference");
  expect(getHonestCatalogSupportForSpell("power-word-kill")).toBe("reference");
 });
 it.each([99,-99])("Dedo da Morte: Fortitude humana, resultado %s, sem rolar dano antes do TR nem duplicar gasto",fort=>{
  const f=fixture("finger-of-death",150,fort);
  expect(getLegalActions(f.state,"caster").some(a=>a.spellId===f.action.spellId&&a.targetId===f.action.targetId)).toBe(true);
  const pending=applyAction(f.state,f.action,{nowMs:1000});
  const req=pending.interactiveRolls!.pending.find(r=>r.continuation.kind==="spell-instant-death-save")!;
  expect(req).toBeDefined();const caster=f.state.combatants.find(c=>c.id==="caster")!;
  expect(req.dc).toBe(10+7+abilityModifier(effectiveAbilityScoreFast(caster,"int")!)+spellFocusBonus(caster,"necromancy"));
  expect(target(pending).hp).toBe(150);expect(pending.log.some(e=>e.type==="damage")).toBe(false);
  expect(spent(pending,"finger-of-death").map(e=>e.entryId)).toEqual([f.entry.entryId]);
  const projected=projectInteractiveRollsForViewer(pending.interactiveRolls!,{viewerRole:"player",viewerUserId:"victim-owner",viewerControlledActorIds:new Set(["victim"])});
  expect(projected?.pending.find(r=>r.id===req.id)?.continuation).toEqual({kind:"spell-instant-death-save"});
  const done=applyAction(JSON.parse(JSON.stringify(pending)),{type:"resolve-roll",actorId:"victim",rollRequestId:req.id},{nowMs:2000});
  if(fort>0){
   const ev=done.log.find(e=>e.type==="damage"&&e.targetId==="victim")!;
   expect(ev.dice?.length).toBe(3);expect(ev.bonus).toBe(17);expect(target(done).hp).toBe(150-ev.dealt!);
  }else{
   expect(target(done).conditions).toContain("dead");expect(target(done).hp).toBeLessThanOrEqual(-10);
   expect(done.log.some(e=>e.type==="damage")).toBe(false);
  }
  const replay=applyAction(done,{type:"resolve-roll",actorId:"victim",rollRequestId:req.id},{nowMs:3000});
  expect(replay.rngState).toBe(done.rngState);expect(target(replay)).toEqual(target(done));expect(spent(replay,"finger-of-death").length).toBe(1);
 });
 it("Druida C8 usa CD nativa correta e proteção morte impede inclusive dano parcial",()=>{
  const f=fixture("finger-of-death",150,99,0,true,"druid");
  const pending=applyAction(f.state,f.action,{nowMs:1000});
  const req=pending.interactiveRolls!.pending.find(r=>r.continuation.kind==="spell-instant-death-save")!;
  const caster=f.state.combatants.find(c=>c.id==="caster")!;
  expect(req.dc).toBe(10+8+abilityModifier(effectiveAbilityScoreFast(caster,"wis")!)+spellFocusBonus(caster,"necromancy"));
  const ward=fixture("finger-of-death",150,99,10);
  target(ward.state).activeEffects=[{id:"ward",effectSpecId:"spell:death-ward",appliedRound:1,conditions:[],grantsDeathWard:true}];
  const done=applyAction(ward.state,ward.action,{nowMs:1000});
  expect(target(done).hp).toBe(150);expect(done.interactiveRolls!.pending.length).toBe(0);expect(spent(done,"finger-of-death").length).toBe(1);
 });
 it("Matar: 100 PV atuais vs 101 não muda legal actions ou pedido RM; temp HP não impede morte",()=>{
  const low=fixture("power-word-kill",100,0,10),high=fixture("power-word-kill",101,0,10);
  target(low.state).tempHp=100;
  expect(getLegalActions(low.state,"caster").filter(a=>a.spellId==="power-word-kill")).toEqual(getLegalActions(high.state,"caster").filter(a=>a.spellId==="power-word-kill"));
  for(const [f,dead] of [[low,true],[high,false]] as const){
   const pending=applyAction(f.state,f.action,{nowMs:1000});
   const req=pending.interactiveRolls!.pending.find(r=>r.kind==="spell-resistance")!;
   expect(req).toBeDefined();expect(target(pending).hp).toBe(dead?100:101);
   const done=applyAction(pending,{type:"resolve-roll",actorId:"caster",rollRequestId:req.id},{nowMs:2000});
   expect(target(done).conditions.includes("dead")).toBe(dead);expect(done.interactiveRolls!.pending.some(r=>r.status==="pending")).toBe(false);
   expect(spent(done,"power-word-kill").length).toBe(1);
   expect(done.log.some(e=>e.type==="damage"||e.type==="save")).toBe(false);
  }
 });
 it("Matar: imunidade mental/ward, RM falha e aliado legal; limiar não altera débito",()=>{
  for(const kind of ["mind","ward","sr"]){
   const f=fixture("power-word-kill",80,0,kind==="sr"?999:0);
   if(kind==="mind")target(f.state).activeEffects=[{id:"mind",effectSpecId:"spell:mind-blank",appliedRound:1,conditions:[],grantsMindBlank:true}];
   if(kind==="ward")target(f.state).deathAndNegativeEnergyImmune=true;
   const cast=applyAction(f.state,f.action,{nowMs:1000});
   const req=cast.interactiveRolls!.pending.find(r=>r.kind==="spell-resistance");
   const done=req?applyAction(cast,{type:"resolve-roll",actorId:"caster",rollRequestId:req.id},{nowMs:2000}):cast;
   expect(target(done).hp).toBe(80);expect(spent(done,"power-word-kill").length).toBe(1);
  }
  const f=fixture("power-word-kill",80);target(f.state).team="party";
  expect(getLegalActions(f.state,"caster").some(a=>a.spellId===f.action.spellId&&a.targetId===f.action.targetId)).toBe(true);
  expect(target(applyAction(f.state,f.action,{nowMs:1000})).conditions).toContain("dead");
 });
});

it("Domínio Guerra C9 exato, não fornece slot normal, alvo protegido por Fog não gasta",()=>{
 const f=fixture("power-word-kill",80);
 const cleric=combatantFromBuild({...generateCharacter({classId:"cleric",level:17,seed:701}),id:"caster",ownerId:"caster-owner",alignment:"LB",
  domains:["domain:war","domain:strength"],baseScores:{str:14,dex:10,con:14,int:10,wis:24,cha:10},grimoire:{preparedSpells:{"cleric:9":["heal-mass"]},domainPreparedSpells:{"cleric:9":"power-word-kill"},revision:1}},{x:2,y:2});
 f.state.combatants=f.state.combatants.map(c=>c.id==="caster"?cleric:c);
 const entry=cleric.preparedEntries?.find(e=>e.spellId==="power-word-kill");
 if(!entry)throw Error("Preparo de domínio ausente");
 expect(entry).toMatchObject({circle:9,domainRestricted:true,executable:true});
 const action={...f.action,preparedEntryId:entry.entryId};
 expect(getLegalActions(f.state,"caster")).toContainEqual(action);
 const frozen=structuredClone(f.state);
 expect(()=>applyAction(f.state,action,{nowMs:1000,isTargetDetectable:()=>false})).toThrow();expect(f.state).toEqual(frozen);
 const done=applyAction(f.state,action,{nowMs:1000});
 expect(target(done).conditions).toContain("dead");
 expect(spent(done,"power-word-kill").map(e=>e.entryId)).toEqual([entry.entryId]);
 expect(done.combatants.find(c=>c.id==="caster")!.preparedEntries!.find(e=>e.spellId==="heal-mass")?.spent).not.toBe(true);
});
it("Arena Local sem prompt, escolha explícita entre ocorrências; morte não estabiliza nem transfere dano",()=>{
 const f=fixture("power-word-kill",80,0,0,false);
 f.state.endPolicy="auto";f.state.interactiveRolls=undefined;
 const caster=f.state.combatants.find(c=>c.id==="caster")!;
 const entries=caster.preparedEntries!.filter(e=>e.spellId==="power-word-kill"&&e.executable&&!e.spent);
 expect(entries.length).toBeGreaterThanOrEqual(2);
 expect(()=>applyAction(f.state,{...f.action,preparedEntryId:undefined})).toThrow(/espaço/i);
 const done=applyAction(f.state,{...f.action,preparedEntryId:entries[1].entryId});
 expect(spent(done,"power-word-kill").map(e=>e.entryId)).toEqual([entries[1].entryId]);
 expect(target(done).conditions).toEqual(["dead"]);expect(target(done).hp).toBeLessThanOrEqual(-10);
 expect(done.log.some(e=>e.type==="damage")).toBe(false);
});
it("Dedo da Morte: após RM, timeout de Fortitude e retry sem repetir dano",()=>{
 const f=fixture("finger-of-death",150,99,5);
 const srState=applyAction(f.state,f.action,{nowMs:1000});
 const sr=srState.interactiveRolls!.pending.find(r=>r.kind==="spell-resistance")!;
 expect(sr).toBeDefined();expect(srState.interactiveRolls!.pending.some(r=>r.kind==="save")).toBe(false);
 const saveState=applyAction(srState,{type:"resolve-roll",actorId:"caster",rollRequestId:sr.id},{nowMs:2000});
 const req=saveState.interactiveRolls!.pending.find(r=>r.continuation.kind==="spell-instant-death-save")!;
 expect(req).toBeDefined();expect(target(saveState).hp).toBe(150);
 const done=applyAction(saveState,{type:"resolve-roll",actorId:"victim",rollRequestId:req.id},{nowMs:20000});
 expect(done.interactiveRolls?.recentResolved.find(r=>r.id===req.id)?.resolutionSource).toBe("timeout");
 expect(target(done).hp).toBeLessThan(150);
 const again=applyAction(done,{type:"resolve-roll",actorId:"victim",rollRequestId:req.id},{nowMs:21000});
 expect(again.rngState).toBe(done.rngState);expect(target(again)).toEqual(target(done));
});

it("Feiticeiro C7 espontâneo gasta somente a reserva do círculo, sem slot preparado fictício",()=>{
 const f=fixture("finger-of-death",150,99,0,false);
 const sorcerer=combatantFromBuild({...generateCharacter({classId:"sorcerer",level:17,seed:702}),id:"caster",ownerId:"caster-owner",
  baseScores:{str:10,dex:14,con:14,int:10,wis:10,cha:24},grimoire:{knownSpells:["finger-of-death"],revision:1}},{x:2,y:2});
 f.state.combatants=f.state.combatants.map(c=>c.id==="caster"?sorcerer:c);f.state.endPolicy="auto";f.state.interactiveRolls=undefined;
 const action={...f.action,preparedEntryId:undefined};
 expect(getLegalActions(f.state,"caster")).toContainEqual(action);
 const before=sorcerer.spellSlots.find(s=>s.level===7)!.remaining;
 const done=applyAction(f.state,action);
 expect(done.combatants.find(c=>c.id==="caster")!.spellSlots.find(s=>s.level===7)!.remaining).toBe(before-1);
 expect(target(done).hp).toBeLessThan(150);
});
it("Matar um alvo moribundo produz morte, não um novo pedido de estabilização",()=>{
 const f=fixture("power-word-kill",100);
 target(f.state).hp=-4;target(f.state).conditions=["dying","unconscious"];
 const done=applyAction(f.state,f.action,{nowMs:1000});
 expect(target(done).conditions).toEqual(["dead"]);
 expect(done.interactiveRolls!.pending.some(r=>r.actorId==="victim"&&r.status==="pending")).toBe(false);
});

it("Campo Antimagia e Imunidade à Magia Maior bloqueiam Dedo da Morte sem Fortitude",()=>{
 for(const mode of ["amf","immunity"]){
  const f=fixture("finger-of-death",150,99,10);
  target(f.state).activeEffects=[mode==="amf"?{id:"amf",effectSpecId:"spell:antimagic-field",appliedRound:1,conditions:[],antimagicFieldRadiusFeet:10}:
   {id:"immune",effectSpecId:"spell:spell-immunity-greater",appliedRound:1,conditions:[],spellImmunitySpellIds:["finger-of-death"]}];
  const done=applyAction(f.state,f.action,{nowMs:1000});
  expect(target(done).hp).toBe(150);expect(done.interactiveRolls!.pending.some(r=>r.status==="pending")).toBe(false);
  expect(spent(done,"finger-of-death").length).toBe(1);
 }
});

it("alvo invisível sem detecção precisa não recebe legal action nem gasta preparo forjado",()=>{
 const f=fixture("power-word-kill",80);
 target(f.state).activeEffects=[{id:"invis",effectSpecId:"spell:invisibility",appliedRound:1,conditions:[],remainingRounds:30}];
 expect(getLegalActions(f.state,"caster").some(a=>a.spellId==="power-word-kill"&&a.targetId==="victim")).toBe(false);
 const frozen=structuredClone(f.state);expect(()=>applyAction(f.state,f.action,{nowMs:1000})).toThrow();expect(f.state).toEqual(frozen);
});

it("pergaminho antigo/instância e substituição de artefato ficam sem CTA até homologação",()=>{
 const f=fixture("power-word-kill",80),caster=f.state.combatants.find(c=>c.id==="caster")!;
 caster.consumableInstances=[{instanceId:"scroll-proof",itemId:"scroll-arcane-power-word-kill-cl17",namePt:"Pergaminho",kind:"scroll",spellId:"power-word-kill",casterLevel:17,charges:1,maxCharges:1}];
 expect(resolveCombatConsumableFromLegacyId("scroll-arcane-power-word-kill-cl17")).toBeNull();
 expect(isSpellEngineExecutable("power-word-kill")).toBe(false);
 expect(isSpellEngineExecutable("finger-of-death")).toBe(false);
 expect(getLegalActions(f.state,"caster").some(a=>a.type==="use-item"&&a.consumableInstanceId==="scroll-proof")).toBe(false);
 const before=structuredClone(f.state);
 expect(()=>applyAction(f.state,{type:"use-item",actorId:"caster",targetId:"victim",consumableInstanceId:"scroll-proof",itemId:"scroll-arcane-power-word-kill-cl17"})).toThrow();
 expect(f.state).toEqual(before);
});
