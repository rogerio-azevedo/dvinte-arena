import {makeCombatant} from "@/lib/rules/combat/factory";
import {collectCombatSpellLightSources} from "@/lib/rules/vision";
import { describe,expect,test } from "vitest";
import {generateCharacter} from "@/lib/game/generate-character";
import {startArenaCombat} from "@/lib/game/arena-session";
import {buildCampaignChapterCombat} from "@/lib/campaign/encounter";
import {FIRST_CHAPTER_ID,getCampaignChapter} from "@/lib/campaign/valdoria";
import {JOURNEY_RESOURCES_VERSION,extractCanonicalStoryHeroVitals} from "@/lib/campaign/journey-resources";
import {arenaPayload} from "@/lib/server/arena-payload";
import type {ArenaRecord} from "@/lib/server/models";
import {sanitizeOfficialPlayableBuild,buildSandboxSnapshot} from "@/lib/server/arena-sandbox/snapshot";
import {SPELL_DOMAIN_GM_APPROVAL_ID} from "@/lib/data/compendium/glossary";
import {resolveCompendiumEntry} from "@/lib/data/compendium";
import {readySpells} from "@/components/arena/ActionBar";
import {applyAction,getLegalActions,publicAc} from "@/lib/rules/combat/engine";
import {activeEffectMeleeAttackerPenalty} from "@/lib/rules/combat/monster-specials";
import {projectEffectiveSheetView} from "@/lib/rules/effective-sheet";
import {advanceHeroVitalsGameTime} from "@/lib/game/gm-campaign/engine";
import {getSpellExecutionRoute,isSpellRuntimeExecutable} from "@/lib/rules/spells/runtime-contract";
import type {CharacterBuild,CombatState,AttackProfile} from "@/lib/rules/types";

const ids=["light","read-magic","detect-magic","purify-food-and-drink","magic-weapon","summon-monster-i","hide-from-undead","hold-person","align-weapon","sound-burst","magic-circle-against-evil","dispel-magic","magic-circle-against-chaos","recitation","luminous-armor-greater","spikes","magic-vestment","righteous-wrath-of-the-faithful","flame-strike","vigorous-circle","cure-serious-wounds-mass","enlarge-person","bulls-strength","anyspell","cure-critical-wounds","righteous-might","anyspell-greater","dictum"];
const missing=["align-weapon","dictum","enlarge-person","hide-from-undead","summon-monster-i","anyspell","anyspell-greater","read-magic","detect-magic","purify-food-and-drink"].sort();
const buffId="luminous-armor-greater";
function fixture():CharacterBuild {
 // Synthetic coverage fixture: deliberately one per distinct spell and two
 // Vestimenta occurrences. Not a copy of a player's 47-entry spellbook.
 return {...generateCharacter({classId:"cleric",raceId:"human",level:13,seed:1302}),id:"ramza-audit-qa",ownerId:"owner-qa",name:"Clérigo QA",alignment:"NB",deityId:"pelor",
   classes:[{classId:"cleric",level:3},{classId:"church-inquisitor",level:3},{classId:"radiant-servant-of-pelor",level:6},{classId:"contemplative",level:1}],
   domains:["domain:healing","domain:strength","domain:sun","domain:spell"],gmApprovedRituals:[SPELL_DOMAIN_GM_APPROVAL_ID],
   baseScores:{str:14,dex:10,con:14,int:10,wis:20,cha:14},levelScores:{},armorId:"chain-shirt",shieldId:null,gear:{},weaponId:"quarterstaff",feats:["extend-spell","persistent-spell","divine-metamagic","extra-turning"],divineMetamagicFeatId:"persistent-spell",
   spells:["shield-of-faith"],grimoire:{revision:1,
    preparedSpells:{"cleric:0":["light","read-magic","detect-magic","purify-food-and-drink"],"cleric:1":["magic-weapon","summon-monster-i","hide-from-undead"],"cleric:2":["hold-person","align-weapon","sound-burst"],"cleric:3":["magic-circle-against-evil","dispel-magic","magic-circle-against-chaos"],"cleric:4":["recitation","spikes","magic-vestment","magic-vestment"],"cleric:5":[buffId,"righteous-wrath-of-the-faithful","flame-strike"],"cleric:6":["vigorous-circle"],"cleric:7":["cure-serious-wounds-mass"]},
    preparedMetamagic:{"cleric:4":[null,{spellId:"spikes",featId:"extend-spell",nativeCircle:3},{spellId:"magic-vestment",featId:"extend-spell",nativeCircle:3},{spellId:"magic-vestment",featId:"extend-spell",nativeCircle:3}],"cleric:5":[{spellId:buffId,featId:"extend-spell",nativeCircle:4}]},
    domainPreparedSpells:{"cleric:1":"enlarge-person","cleric:2":"bulls-strength","cleric:3":"anyspell","cleric:4":"cure-critical-wounds","cleric:5":"righteous-might","cleric:6":"anyspell-greater","cleric:7":"dictum"}}};
}
const chapter=getCampaignChapter(FIRST_CHAPTER_ID)!;
function start(mode:"local"|"online"|"story-solo"|"story-coop",build:CharacterBuild,vitals?:ReturnType<typeof extractCanonicalStoryHeroVitals>):CombatState {
 if(mode==="story-solo"||mode==="story-coop")return buildCampaignChapterCombat({chapter,party:[build],storyMode:mode,journeyResourcesVersion:JOURNEY_RESOURCES_VERSION,
   ...(vitals?{partyVitals:{[build.id]:vitals}}:{})}).combat;
 return startArenaCombat({builds:[mode==="online"?sanitizeOfficialPlayableBuild(build,build.ownerId!):build],stage:1,seed:31,autoMonsters:false}).combat;
}
function turn(state:CombatState,id:string){state.turnIndex=state.initiative.findIndex(i=>i.id===id);return state;}
function own(state:CombatState,build:CharacterBuild){return state.combatants.find(c=>c.id===build.id)!;}
const attack=(kind:"melee"|"ranged"):AttackProfile=>({id:kind,name:"Ataque QA",kind,damage:"1d1",damageType:"piercing",critRange:20,critMultiplier:2,rangeIncrement:kind==="ranged"?60:0,reachFeet:5,attackBonus:0,damageBonus:0});
describe("auditoria sintética Ramza — 28 IDs, 7 domínios e Estender",()=>{
 test("todas as preparações permanecem; exatamente 18 IDs executáveis no combate e 10 com rota distinta/referência",()=>{
  for(const id of ids)expect(resolveCompendiumEntry(id,"spell").id).toBe(id);
  expect(ids.filter(id=>!isSpellRuntimeExecutable(id)).sort()).toEqual(missing);
  expect(ids.filter(isSpellRuntimeExecutable)).toHaveLength(18);
  const b=fixture();
  for(const mode of ["local","online","story-solo","story-coop"] as const){
    const state=start(mode,b);const actor=own(state,b);
    expect([...new Set(actor.preparedEntries!.map(e=>e.spellId))].sort()).toEqual([...ids].sort());
    expect(actor.preparedEntries!.filter(e=>e.domainRestricted).map(e=>e.spellId)).toEqual(Object.values(b.grimoire!.domainPreparedSpells!));
    expect([...new Set(readySpells(actor).map(s=>s.id))].sort()).toEqual(ids.filter(isSpellRuntimeExecutable).sort());
    expect(actor.preparedEntries!.filter(e=>e.preparedMetamagic).map(e=>[e.spellId,e.circle,e.executable])).toEqual([["spikes",4,true],["magic-vestment",4,true],["magic-vestment",4,true],[buffId,5,true]]);
  }
  const sbx=buildSandboxSnapshot({sourceBuild:b,ownerId:b.ownerId!,instanceId:"sbx_ramza_audit"});
  expect(sbx.grimoire).toEqual(b.grimoire);
  expect(getSpellExecutionRoute("anyspell")).toBe("anyspell-preparation");
  expect(getSpellExecutionRoute("anyspell-greater")).toBe("anyspell-preparation");
 });
 test.each(["local","online","story-solo","story-coop"] as const)("%s: Luminosa Estendida C5, −4 melee, zero ranged, CA contextual, duração e reload", mode=>{
  const b=fixture();let state=start(mode,b);let actor=own(state,b);
  // Place enemy far enough for the self-cast and later attack at a clean
  // adjacent cell. Fixture-only geometry; actual cast/action use the engine.
  state.combatants.filter(c=>c.team==="monsters").forEach((u,i)=>{u.position={x:Math.min(state.map.width-1,9+i),y:Math.min(state.map.height-1,5)};});
  actor.position={x:3,y:3};
  turn(state,actor.id);
  const entry=actor.preparedEntries!.find(e=>e.spellId===buffId)!;
  expect(entry).toMatchObject({circle:5,executable:true,preparedMetamagic:{featId:"extend-spell",nativeCircle:4}});
  const beforeAc=publicAc(actor,state);const beforeArmor=actor.armorBonus;
  const cast=getLegalActions(state,actor.id).find(a=>a.type==="cast"&&a.targetId===actor.id&&a.preparedEntryId===entry.entryId)!;
  expect(cast).toBeTruthy();state=applyAction(state,cast);actor=own(state,b);
  const glowing=actor.activeEffects!.find(e=>e.effectSpecId==="spell:"+buffId)!;
  expect(glowing).toMatchObject({armorBonus:8,meleeAttackerPenalty:-4,durationRounds:13*600*2});
  expect(publicAc(actor,state)-beforeAc).toBe(Math.max(0,8-beforeArmor));
  expect(actor.preparedEntries!.filter(e=>e.spent).map(e=>e.entryId)).toEqual([entry.entryId]);
  if(mode==="online"){
    const payload={id:"qa-arena",mode:"multiplayer",stage:1,seed:31,builds:[b],combat:state,title:"QA",log:[],version:1,reward:null,damageHistory:{},trades:[],updatedAt:new Date()} as unknown as ArenaRecord;
    const projected=arenaPayload(payload,b.ownerId!);
    expect(activeEffectMeleeAttackerPenalty(own(projected.combat,b))).toBe(-4);
  }
  if(mode==="story-solo"||mode==="story-coop") {
    const vitals=extractCanonicalStoryHeroVitals(actor,b,"2026-12-27T00:00:00Z");
    const carried=advanceHeroVitalsGameTime(vitals,3600,"2026-12-27T01:00:00Z");
    state=start(mode,b,JSON.parse(JSON.stringify(carried)));actor=own(state,b);
    const resumed=actor.activeEffects!.find(e=>e.effectSpecId==="spell:"+buffId)!;
    expect(resumed).toMatchObject({meleeAttackerPenalty:-4,armorBonus:8,remainingSeconds:(glowing.remainingSeconds??glowing.remainingRounds!*6)-3600});
    expect(actor.preparedEntries!.find(e=>e.entryId===entry.entryId)?.spent).toBe(true);
  }
  const view=projectEffectiveSheetView({build:b,combatant:actor,combat:state,context:mode==="online"?"arena-pve":mode==="local"?"arena-local":"story-combat",viewerRole:"owner"});
  expect(view.ac.normal.contextual).toContainEqual(expect.objectContaining({label:expect.stringContaining("ataque do inimigo"),value:-4,bonusType:"penalty",status:"contextual",reasonPt:expect.stringContaining("corpo a corpo")}));
  expect(view.activeEffects.find(e=>e.effectSpecId==="spell:"+buffId)).toBeTruthy();
  for(const kind of ["melee","ranged"] as const){
    const copy=structuredClone(state);const hero=own(copy,b);hero.position={x:3,y:3};
    const enemy=copy.combatants.find(c=>c.team==="monsters")!;
    enemy.position={x:kind==="melee"?4:6,y:3};enemy.attacks=[attack(kind)];
    enemy.usedStandard=enemy.usedMove=enemy.usedFullRound=false;
    turn(copy,enemy.id);
    const previous=copy.log.length;
    const result=applyAction(copy,{type:"attack",actorId:enemy.id,targetId:hero.id,attackId:kind});
    const event=result.log.slice(previous).find(e=>(e.type==="hit"||e.type==="miss")&&e.actorId===enemy.id&&e.targetId===hero.id);
    expect(event).toBeTruthy();
    expect(event?.modifiers?.some(m=>m.label.includes("brilho")&&m.value===-4)??false).toBe(kind==="melee");
  }
 });
 test.each(["local","online","story-solo","story-coop"] as const)("%s: Luminosa/Vestimenta explícita sob AMF — CA, brilho e relógio",mode=>{
   const b={...fixture(),weaponId:"mace",shieldId:"heavy-steel"};
   let state=start(mode,b);
   state.map={width:20,height:20,walls:[]};
   const initial=own(state,b);initial.position={x:5,y:3};initial.flatFooted=false;
   const oldEnemy=state.combatants.find(c=>c.team==="monsters")!;
   const fieldCaster=makeCombatant({id:oldEnemy.id,name:"Mago AMF QA",team:"monsters",kind:"monster",position:{x:8,y:3},hp:200,bab:8,abilities:{str:10,dex:10,con:14,int:18,wis:10,cha:10},attacks:[attack("melee")],casterLevel:13,spellcasting:"prepared",spellAbility:"int",spells:[{id:"antimagic-field",remaining:1}]});
   state.combatants=state.combatants.map((c,i)=>c.id===oldEnemy.id?fieldCaster:c.team==="monsters"?{...c,position:{x:18,y:i+2}}:c);
   const clearTurn=(st:CombatState,id:string)=>{turn(st,id);const c=st.combatants.find(x=>x.id===id)!;c.usedStandard=c.usedMove=c.usedFullRound=false;c.flatFooted=false;return c;};
   const before=publicAc(initial,state);
   const luminousEntry=initial.preparedEntries!.find(e=>e.spellId===buffId)!;
   const vestments=initial.preparedEntries!.filter(e=>e.spellId==="magic-vestment");
   expect(vestments).toHaveLength(2);
   for(const [entry,slot] of [[luminousEntry,undefined],[vestments[0],"armor"],[vestments[1],"shield"]] as const){
     const c=clearTurn(state,b.id);
     state=applyAction(state,{type:"cast",actorId:c.id,targetId:c.id,spellId:entry!.spellId,preparedEntryId:entry!.entryId,...(slot?{magicVestmentTarget:slot}: {})});
   }
   let actor=own(state,b);
   const effectIds=actor.activeEffects!.filter(e=>e.effectSpecId==="spell:"+buffId||e.effectSpecId.startsWith("spell:magic-vestment:")).map(e=>e.id);
   expect(effectIds).toHaveLength(3);
   expect(actor.preparedEntries!.filter(e=>e.spent).map(e=>e.entryId).sort()).toEqual([luminousEntry.entryId,...vestments.map(e=>e.entryId)].sort());
   const outsideAc=publicAc(actor,state);
   expect(outsideAc).toBeGreaterThan(before);
   expect(activeEffectMeleeAttackerPenalty(actor,state)).toBe(-4);
   expect(collectCombatSpellLightSources(state).some(e=>e.anchor.kind==="actor"&&e.anchor.actorId===actor.id)).toBe(true);
   clearTurn(state,fieldCaster.id);
   state=applyAction(state,{type:"cast",actorId:fieldCaster.id,spellId:"antimagic-field",targetId:fieldCaster.id});
   actor=own(state,b);expect(publicAc(actor,state)).toBe(outsideAc);
   // Enter the actual field by the ordinary movement action; no clock/mutation
   // may occur as a side effect of merely deriving CA or light.
   clearTurn(state,actor.id);
   const path=[{x:6,y:3}];
   state=applyAction(state,{type:"move",actorId:actor.id,path,destination:path[0]});
   actor=own(state,b);
   expect(actor.position).toEqual(path[0]);
   const insideEffects=structuredClone(actor.activeEffects);
   const beforeAbility=actor.abilityDamage?.str??0;
   expect(publicAc(actor,state)).toBe(before);
   expect(activeEffectMeleeAttackerPenalty(actor,state)).toBe(0);
   expect(collectCombatSpellLightSources(state).some(e=>e.anchor.kind==="actor"&&e.anchor.actorId===actor.id)).toBe(false);
   const view=projectEffectiveSheetView({build:b,combatant:actor,combat:state,context:mode==="online"?"arena-pve":mode==="local"?"arena-local":"story-combat",viewerRole:"owner"});
   expect(view.ac.normal.current).toBe(before);
   for(const id of effectIds)expect(view.ac.normal.contributions.some(x=>x.sourceEffectId===id&&x.status==="suppressed"&&x.effectiveValue===0)).toBe(true);
   for(const id of effectIds)expect(view.activeEffects.find(e=>e.id===id)).toMatchObject({effectiveState:"suppressed",stackingNotesPt:expect.arrayContaining([expect.stringContaining("Campo Antimagia")])});
   expect(view.ac.normal.contextual.some(x=>x.sourceEffectId===effectIds[0]&&x.status==="suppressed"&&x.effectiveValue===0)).toBe(true);
   // Stone separation: the same radius is harmless where line of effect
   // does not reach the bearer. Extinguishing the source also reactivates
   // the defense without recasting.
   const wall=structuredClone(state);wall.map.walls=["7,3"];
   expect(publicAc(own(wall,b),wall)).toBe(outsideAc);
   expect(activeEffectMeleeAttackerPenalty(own(wall,b),wall)).toBe(-4);
   const ended=structuredClone(state);
   const field=ended.combatants.find(c=>c.id===fieldCaster.id)!.activeEffects!.find(e=>e.antimagicFieldRadiusFeet)!;
   field.remainingRounds=0;field.remainingSeconds=0;
   expect(publicAc(own(ended,b),ended)).toBe(outsideAc);
   expect(activeEffectMeleeAttackerPenalty(own(ended,b),ended)).toBe(-4);

   expect(actor.activeEffects).toEqual(insideEffects);
   expect(actor.abilityDamage?.str??0).toBe(beforeAbility);
   // Real melee attack log agrees with the CA/vision predicate.
   for(const [x,glare] of [[6,false],[5,true]] as const){
     const copy=structuredClone(state),hero=own(copy,b);hero.position={x,y:3};
     const enemy=copy.combatants.find(c=>c.id===fieldCaster.id)!;
     // A distinct melee NPC adjacent to the hero; AMF source remains x=8.
     const attacker=makeCombatant({id:"qa-attacker",name:"Atacante QA",team:"monsters",kind:"monster",position:{x,y:4},hp:80,bab:6,abilities:{str:10,dex:10,con:14,int:10,wis:10,cha:10},attacks:[attack("melee")]});
     copy.combatants.push(attacker);copy.initiative.push({...copy.initiative.find(i=>i.id===enemy.id)!,id:attacker.id});clearTurn(copy,attacker.id);
     const startLog=copy.log.length;const next=applyAction(copy,{type:"attack",actorId:attacker.id,targetId:hero.id,attackId:"melee"});
     const ev=next.log.slice(startLog).find(e=>["hit","miss"].includes(e.type)&&e.actorId===attacker.id);
     expect(ev).toBeTruthy();expect(ev?.modifiers?.some(m=>m.label.includes("brilho")&&m.value===-4)??false).toBe(glare);
   }
   // Reload inside AMF, then leave; defense returns with the same IDs and no
   // second cast, new slot, sacrifice, or duration reset.
   state=JSON.parse(JSON.stringify(state));clearTurn(state,b.id);
   state=applyAction(state,{type:"move",actorId:b.id,path:[{x:5,y:3}],destination:{x:5,y:3}});
   actor=own(state,b);
   expect(publicAc(actor,state)).toBe(outsideAc);
   expect(activeEffectMeleeAttackerPenalty(actor,state)).toBe(-4);
   expect(actor.activeEffects).toEqual(insideEffects);
   expect(actor.abilityDamage?.str??0).toBe(beforeAbility);
   expect(actor.preparedEntries!.filter(e=>e.spent)).toHaveLength(3);
   // Natural expiry while suppressed still settles the mandatory sacrifice
   // exactly once; no expiration is inferred by merely entering the field.
   if(mode==="local"){
     actor.position={x:6,y:3};
     const luminous=actor.activeEffects!.find(e=>e.effectSpecId==="spell:"+buffId)!;
     luminous.remainingRounds=1;luminous.remainingSeconds=6;
     let expired=state;
     for(let i=0;i<expired.initiative.length+2;i++){
       const id=expired.initiative[expired.turnIndex]!.id;
       expired=applyAction(expired,{type:"end-turn",actorId:id});
       if(!own(expired,b).activeEffects!.some(e=>e.id===luminous.id))break;
     }
     expect(own(expired,b).activeEffects!.some(e=>e.id===luminous.id)).toBe(false);
     expect(own(expired,b).abilityDamage?.str??0).toBeGreaterThanOrEqual(beforeAbility+1);
     expect(own(expired,b).abilityDamage?.str??0).toBeLessThanOrEqual(beforeAbility+3);
     expect(expired.log.filter(e=>e.tag==="sanctified-sacrifice"&&e.actorId===b.id)).toHaveLength(1);
   }
 });

});
