import {describe,it,expect} from "vitest";
import {makeCombatant} from "../combat/factory";
import {beginVerifiedR4HostCast,applyAction,expirePendingRolls,getLegalActions,currentActor,startCombat} from "../combat/engine";
import {createInteractiveRollsState} from "../interactive-rolls/core";
import {rollDie,restoreRng} from "../dice";
import {hasCondition,isHelpless} from "../conditions";
import {advanceConditionClocks,detachConditionClocks,activateCarriedConditionClocks} from "../condition-clock";
import {tickActiveEffectsGameTime} from "../effect-duration";
import {sanitizeActiveEffectsForViewer} from "../effective-sheet";
import {combatantFromBuild} from "@/lib/game/build-character";
import type {CharacterBuild,CombatState} from "../types";
import type {DivineWordSpellId} from "./r4-divine-words";
import {confirmR4EncounterBuildProof,deriveR4CanonicalSource} from "./r4-canonical-source";
import {preflightR4Host,type R4Preflight,type R4CanonicalDependencies} from "./r4-host-preflight";
import {canAnchorR4Duration,type R4RuntimeHostContext} from "./r4-host-runtime";
function setup(deaf=false,spellId:DivineWordSpellId="dictum"){
 const caster=makeCombatant({id:"caster",ownerId:"owner",name:"QA caster",kind:"pc",team:"party",position:{x:2,y:2},hp:50,hitDiceCount:15,abilities:{str:12,dex:12,con:12,int:10,wis:20,cha:10},bab:8,attacks:[],creatureType:"Humanoid",casterLevel:15,spellcasting:"prepared",spellAbility:"wis",spellResistance:40});
 caster.alignment=deaf?"LN":"N";caster.deityId="cause";
 caster.preparedEntries=[{entryId:"slot",spellId,progressionId:"cleric",circle:7,spent:false,executable:false,domainRestricted:false}];
 caster.casterProgressions=[{listId:"cleric",labelPt:"Clérigo",caster:"divine",casting:"prepared",spellAbility:"wis",casterLevel:15,effectiveTableLevel:15,maxUnlockedCircle:8,baseSlotsPerDay:[6,5,5,4,4,3,3,2,1]}];
 const target=makeCombatant({id:"target",name:"QA target",team:"monsters",kind:"monster",position:{x:5,y:2},hp:50,hitDiceCount:15,abilities:{str:12,dex:12,con:12,int:10,wis:10,cha:10},bab:0,attacks:[],creatureType:"Humanoid",spellResistance:1});target.alignment="CN";
 const state:CombatState={seed:1,rngState:1,round:1,turnIndex:0,initiative:[{id:"caster",total:20,dex:12},{id:"target",total:10,dex:12}],combatants:[caster,target],map:{width:20,height:20,walls:[]},log:[],actionLog:[],status:"active",interactiveRolls:createInteractiveRollsState({enabled:true,sessionId:"s",encounterId:"run"},"combat")};
 const deps:R4CanonicalDependencies={readCurrentRecord:()=>({sessionId:"s",currentRevision:4,state,actorAuthorized:true,plane:{currentPlaneId:"m",casterHomePlaneId:"m",currentPlaneIsTransitive:false},creatureFactsVerified:true,
  creatureFacts:Object.fromEntries(state.combatants.map(c=>[c.id,{subtypes:[],homePlaneId:"m",isExtraplanar:false,canHearNaturally:c.id!=="caster"||!deaf,canSpeakNaturally:true,perception:{knownToCaster:true}}]))}),
  deriveCastFacts:()=>({source:{kind:"cleric-list",listOrDomainId:"cleric"},deity:{status:"no-deity"},effectiveCasterLevel:15,casterLevelBeforeNegativeLevels:15,spellSaveDc:22,srPenetrationBonus:2,actionAndSlotAuthorized:true,casterLevelModifiersVerified:true}),
  verifyConditionTiming:(t,c,d)=>canAnchorR4Duration(state,caster.id,t,c,d)};
 const intent={actorId:"caster",preparedEntryId:"slot",spellId,actionId:"a",sessionId:"s",expectedRevision:4};
 return {state,caster,target,deps,intent};
}
const ctx=(r:number):R4RuntimeHostContext=>({sessionId:"s",runId:"run",currentRevision:r,nextRevision:r+1});
function ready(f=setup()):R4Preflight{const p=preflightR4Host(f.intent,f.deps);if(p.kind!=="preflight")throw Error(p.reason);return p;}
const u=(s:CombatState,id:string)=>s.combatants.find(c=>c.id===id)!;
function roll(s:CombatState,rev:number){const req=s.interactiveRolls!.pending[0]!;return applyAction(s,{type:"resolve-roll",actorId:"caster",rollRequestId:req.id},{r4HostContext:ctx(rev),nowMs:1000});}
describe("R4 host pilot runtime (not registered)",()=>{
 it("exact debit once, self SR skipped, SR request and canonical duration, source anchor; JSON reload/replay",()=>{
  const f=setup(),p=ready(f),original=structuredClone(f.state);
  expect(getLegalActions(f.state,"caster").some(a=>a.type==="cast"&&a.spellId==="dictum")).toBe(false);
  expect(()=>beginVerifiedR4HostCast(f.state,structuredClone(p),ctx(4),1000)).toThrow();
  let s=beginVerifiedR4HostCast(f.state,p,ctx(4),1000);
  expect(f.state).toEqual(original);expect(u(s,"caster").usedStandard).toBe(true);expect(u(s,"caster").preparedEntries![0]!.spent).toBe(true);
  expect(s.interactiveRolls?.pending).toHaveLength(1);
  expect(s.interactiveRolls?.pending[0]).toMatchObject({kind:"spell-resistance",sourceActorId:"target"});
  expect(s.interactiveRolls?.pendingR4Cast?.expectedRevision).toBe(5);
  expect(u(s,"caster").conditions).not.toContain("deafened");
  expect(()=>applyAction(s,{type:"end-turn",actorId:"caster"},{r4HostContext:ctx(5)})).toThrow(/pendente/);
  const request=s.interactiveRolls!.pending[0]!,loaded:CombatState=JSON.parse(JSON.stringify(s));
  s=roll(loaded,5);
  expect(s.interactiveRolls?.pendingR4Cast).toBeUndefined();
  expect(s.interactiveRolls?.settledR4Casts?.[0]).toMatchObject({status:"settled",slotSpent:true});
  expect(u(s,"caster").conditions).toContain("deafened");expect(u(s,"target").conditions).toContain("deafened");
  expect(u(s,"target").activeEffects?.[0]?.conditionClock?.mode).toBe("caster-initiative");
  const retry=applyAction(s,{type:"resolve-roll",actorId:"caster",rollRequestId:request.id},{r4HostContext:ctx(6),nowMs:1000});
  expect(retry.rngState).toBe(s.rngState);expect(u(retry,"target").activeEffects).toEqual(u(s,"target").activeEffects);
 });
 it("deaf gate failure spends once without SR or duration; success advances phase under next revision",()=>{
  for(const shouldFail of [true,false]){
   const f=setup(true),seed=Array.from({length:10000},(_,i)=>i+1).find(n=>(rollDie(restoreRng(n),100)<=20)===shouldFail)!;
   f.state.rngState=seed;
   let s=beginVerifiedR4HostCast(f.state,ready(f),ctx(4),1000);
   expect(s.interactiveRolls!.pending[0]).toMatchObject({dieSides:100,kind:"concentration"});
   s=roll(s,5);
   if(shouldFail){
    expect(s.interactiveRolls?.settledR4Casts?.[0]).toMatchObject({status:"verbal-failed",rolls:{srRolls:{},variableRolls:{}}});
    expect(u(s,"target").conditions).not.toContain("deafened");
   }else{
    expect(s.interactiveRolls?.pendingR4Cast?.expectedRevision).toBe(6);
    expect(s.interactiveRolls?.pending[0]).toMatchObject({dieSides:20,kind:"spell-resistance"});
    s=roll(s,6);expect(u(s,"target").conditions).toContain("deafened");
   }
  }
 });
 it("stale revision cancels no RNG/partial effect, timeout same canonical path, unsupported whole manual",()=>{
  const f=setup();let s=beginVerifiedR4HostCast(f.state,ready(f),ctx(4),1000);
  const rng=s.rngState;s=roll(s,8);expect(s.rngState).toBe(rng);
  expect(s.interactiveRolls?.settledR4Casts?.[0]?.status).toBe("interrupted");expect(u(s,"target").conditions).not.toContain("deafened");
  const g=setup();const pending=beginVerifiedR4HostCast(g.state,ready(g),ctx(4),1000);
  const timed=expirePendingRolls(pending,20000,{r4HostContext:ctx(5)});
  expect(timed.changed).toBe(true);expect(u(timed.combat,"target").conditions).toContain("deafened");
  const h=setup();h.target.hitDiceCount=10;
  expect(preflightR4Host(h.intent,h.deps).kind).toBe("manual");expect(h.caster.preparedEntries![0]!.spent).toBe(false);
 });
 it("Holy Word (<= CL-5): multi-condition paralyzed/blinded/deafened clocks, hearing immunity, helplessness, dispel/remove-paralysis, detach and private viewer projection",()=>{
  const f=setup(false,"holy-word");
  f.caster.alignment="LB";
  f.target.alignment="CM";f.target.hitDiceCount=10;f.target.spellResistance=1;
  const deafFoe=makeCombatant({id:"deaf-foe",name:"Deaf Foe",team:"monsters",kind:"monster",position:{x:6,y:2},hp:50,hitDiceCount:10,abilities:{str:12,dex:12,con:12,int:10,wis:10,cha:10},bab:0,attacks:[],creatureType:"Humanoid",spellResistance:25});
  deafFoe.alignment="CM";deafFoe.conditions=["deafened"];
  f.state.combatants.push(deafFoe);
  f.state.initiative.push({id:"deaf-foe",total:5,dex:10});
  const deps:R4CanonicalDependencies={...f.deps,readCurrentRecord:()=>({sessionId:"s",currentRevision:4,state:f.state,actorAuthorized:true,plane:{currentPlaneId:"m",casterHomePlaneId:"m",currentPlaneIsTransitive:false},creatureFactsVerified:true,
   creatureFacts:Object.fromEntries(f.state.combatants.map(c=>[c.id,{subtypes:[],homePlaneId:"m",isExtraplanar:false,canHearNaturally:c.id!=="deaf-foe",canSpeakNaturally:true,perception:{knownToCaster:true}}]))})};
  const pre=preflightR4Host(f.intent,deps);
  if(pre.kind!=="preflight")throw Error(pre.reason);
  // Deafened native foe is immune to Holy Word main effects -> NO SR request queued for deaf-foe!
  expect(pre.proposal.phasePlan.phase1SpellResistance.map(r=>r.targetActorId)).toEqual(["target"]);
  let s=beginVerifiedR4HostCast(f.state,pre,ctx(4),1000);
  s=roll(s,5);
  expect(s.interactiveRolls?.settledR4Casts?.[0]).toMatchObject({status:"settled",spellId:"holy-word",slotSpent:true});
  const t=u(s,"target");
  expect(t.conditions).toContain("paralyzed");expect(t.conditions).toContain("blinded");expect(t.conditions).toContain("deafened");
  expect(t.conditions).not.toContain("helpless");
  expect(isHelpless(t)).toBe(true);
  expect(u(s,"deaf-foe").conditions).toEqual(["deafened"]);
  const effects=t.activeEffects??[];
  expect(effects).toHaveLength(3);
  const para=effects.find(e=>e.effectSpecId==="spell:holy-word:paralyzed")!;
  const blind=effects.find(e=>e.effectSpecId==="spell:holy-word:blinded")!;
  const deafEff=effects.find(e=>e.effectSpecId==="spell:holy-word:deafened")!;
  expect(para.durationRounds).toBeGreaterThanOrEqual(10);expect(para.durationRounds).toBeLessThanOrEqual(100);
  expect(blind.durationRounds).toBeGreaterThanOrEqual(2);expect(blind.durationRounds).toBeLessThanOrEqual(8);
  expect(deafEff.durationRounds).toBeGreaterThanOrEqual(1);expect(deafEff.durationRounds).toBeLessThanOrEqual(4);
  expect(effects.every(e=>e.dispellable===false&&e.conditionClock?.mode==="caster-initiative")).toBe(true);

  // Private viewer sanitization strips anchor metadata while preserving remaining seconds.
  const sanitized=sanitizeActiveEffectsForViewer(effects,{viewerRole:"player",isOwner:false,hiddenActorIds:new Set(["caster"])});
  expect(sanitized.every(e=>e.conditionClock===undefined&&e.sourceActorId===undefined&&typeof e.remainingSeconds==="number")).toBe(true);

  // Advance through 4 full rounds: deafened (1-4r) expires while paralyzed (10-100r) survives!
  const endTurn=(st:CombatState)=>applyAction(st,{type:"end-turn",actorId:currentActor(st).id});
  for(let r=0;r<4;r++){
   const targetRound=s.round+1;
   for(let guard=0;guard<10&&!(s.round===targetRound&&currentActor(s).id==="caster");guard++)s=endTurn(s);
  }
  expect(hasCondition(u(s,"target"),"deafened")).toBe(false);
  expect(hasCondition(u(s,"target"),"paralyzed")).toBe(true);
  expect(isHelpless(u(s,"target"))).toBe(true);

  // Out-of-combat detach -> game-time -> carryover into new battle as encounter-round.
  const detached=detachConditionClocks(u(s,"target").activeEffects);
  const remainingParaSec=detached.find(e=>e.effectSpecId==="spell:holy-word:paralyzed")!.remainingSeconds!;
  expect(detached.every(e=>e.conditionClock?.mode==="game-time")).toBe(true);
  const afterRest=tickActiveEffectsGameTime(detached,6);
  expect(afterRest.next.find(e=>e.effectSpecId==="spell:holy-word:paralyzed")!.remainingSeconds).toBe(remainingParaSec-6);
  const carried=makeCombatant({id:"carried",name:"Carried",team:"monsters",kind:"monster",position:{x:5,y:2},hp:50,abilities:{str:12,dex:12,con:12,int:10,wis:10,cha:10},bab:0,attacks:[]});
  carried.activeEffects=structuredClone(afterRest.next);carried.conditions=["paralyzed"];
  const nextBattle=startCombat({party:[makeCombatant({id:"p",name:"P",team:"party",kind:"pc",position:{x:1,y:1},hp:50,abilities:{str:12,dex:12,con:12,int:10,wis:18,cha:10},bab:0,attacks:[]})],monsters:[carried],seed:1,map:{width:12,height:8,walls:[]},endPolicy:"manual-gm"});
  expect(nextBattle.combatants.find(c=>c.id==="carried")?.activeEffects?.find(e=>e.effectSpecId==="spell:holy-word:paralyzed")?.conditionClock?.mode).toBe("encounter-round");
  activateCarriedConditionClocks(nextBattle.combatants,1);

  // Nondispellable Holy Word paralysis survives Greater Dispel, but is removed by Remove Paralysis.
  const clericBuild:CharacterBuild={id:"caster",name:"QA caster",raceId:"human",classId:"cleric",level:15,alignment:"LB",deityId:"cause",domains:["domain:good","domain:strength"],baseScores:{str:12,dex:12,con:12,int:10,wis:20,cha:10},skillRanks:{},feats:[],weaponId:"mace",armorId:null,shieldId:null,spells:[],xp:0,grimoire:{preparedSpells:{"2":["remove-paralysis"],"6":["dispel-magic-greater"]}}};
  const allyTarget=u(s,"target");allyTarget.team="party";allyTarget.spellResistance=0;
  s.interactiveRolls=undefined;
  s.combatants=s.combatants.map(c=>c.id==="caster"?combatantFromBuild(clericBuild,c.position):c);
  const dispelEntry=u(s,"caster").preparedEntries!.find(e=>e.spellId==="dispel-magic-greater")!;
  s=applyAction(s,{type:"cast",actorId:"caster",targetId:"target",spellId:"dispel-magic-greater",preparedEntryId:dispelEntry.entryId,dispelMode:"targeted",dispelEffectId:para.id});
  expect(hasCondition(u(s,"target"),"paralyzed")).toBe(true);
  for(let guard=0;guard<10;guard++){s=endTurn(s);if(currentActor(s).id==="caster")break;}
  const removeEntry=u(s,"caster").preparedEntries!.find(e=>e.spellId==="remove-paralysis")!;
  s=applyAction(s,{type:"cast",actorId:"caster",targetId:"target",targetIds:["target"],spellId:"remove-paralysis",preparedEntryId:removeEntry.entryId});
  expect(hasCondition(u(s,"target"),"paralyzed")).toBe(false);
  expect(isHelpless(u(s,"target"))).toBe(false);
 });
 it("Blasphemy (= CL): fixed 1-round dazed with zero variable rolls, target before/after caster, alignment subtype [good], and neutral self-daze turn advance",()=>{
  // Target after caster (init 10 vs 20), LM target WITH [good] subtype -> affected by Blasphemy!
  const f=setup(false,"blasphemy");
  f.caster.alignment="LM";f.target.alignment="LM";f.target.hitDiceCount=15;f.target.spellResistance=0;
  const ally=makeCombatant({id:"early",name:"Early",team:"monsters",kind:"monster",position:{x:4,y:2},hp:50,hitDiceCount:15,abilities:{str:12,dex:12,con:12,int:10,wis:10,cha:10},bab:0,attacks:[],creatureType:"Humanoid"});
  ally.alignment="NB";
  f.state.combatants.push(ally);
  f.state.initiative=[{id:"early",total:25,dex:12},{id:"caster",total:20,dex:12},{id:"target",total:10,dex:12}];
  f.state.turnIndex=1;
  const deps:R4CanonicalDependencies={...f.deps,readCurrentRecord:()=>({sessionId:"s",currentRevision:4,state:f.state,actorAuthorized:true,plane:{currentPlaneId:"m",casterHomePlaneId:"m",currentPlaneIsTransitive:false},creatureFactsVerified:true,
   creatureFacts:{caster:{subtypes:[],homePlaneId:"m",isExtraplanar:false,canHearNaturally:true,canSpeakNaturally:true,perception:{knownToCaster:true}},
    target:{subtypes:["good"],homePlaneId:"m",isExtraplanar:false,canHearNaturally:true,canSpeakNaturally:true,perception:{knownToCaster:true}},
    early:{subtypes:[],homePlaneId:"m",isExtraplanar:false,canHearNaturally:true,canSpeakNaturally:true,perception:{knownToCaster:true}}}})};
  const pre=preflightR4Host(f.intent,deps);
  if(pre.kind!=="preflight")throw Error(pre.reason);
  // Zero SR, zero variable rolls -> settles immediately on beginVerifiedR4HostCast!
  let s=beginVerifiedR4HostCast(f.state,pre,ctx(4),1000);
  expect(s.interactiveRolls?.pendingR4Cast).toBeUndefined();
  expect(s.interactiveRolls?.settledR4Casts?.[0]).toMatchObject({status:"settled",spellId:"blasphemy",rolls:{srRolls:{},variableRolls:{}}});
  expect(hasCondition(u(s,"target"),"dazed")).toBe(true);
  expect(hasCondition(u(s,"early"),"dazed")).toBe(true);
  // End caster's turn -> target (after caster) loses its Round 1 turn, then early (before caster) loses its Round 2 turn,
  // and BOTH expire right before caster's Round 2 turn!
  s=applyAction(s,{type:"end-turn",actorId:"caster"});
  expect(s.round).toBe(2);expect(currentActor(s).id).toBe("caster");
  expect(s.log.filter(e=>e.type==="daze"&&e.actorId==="target")).toHaveLength(1);
  expect(s.log.filter(e=>e.type==="daze"&&e.actorId==="early")).toHaveLength(1);
  expect(hasCondition(u(s,"target"),"dazed")).toBe(false);
  expect(hasCondition(u(s,"early"),"dazed")).toBe(false);

  // Neutral caster casting Blasphemy (= CL) dazes self and auto-advances turn when no SR pending, expiring before Round 2 turn.
  const selfF=setup(false,"blasphemy");
  selfF.caster.alignment="N";selfF.target.alignment="LM";selfF.target.hitDiceCount=15;selfF.target.spellResistance=0;
  const selfPre=preflightR4Host(selfF.intent,selfF.deps);
  if(selfPre.kind!=="preflight")throw Error(selfPre.reason);
  let selfS=beginVerifiedR4HostCast(selfF.state,selfPre,ctx(4),1000);
  expect(hasCondition(u(selfS,"caster"),"dazed")).toBe(true);
  expect(currentActor(selfS).id).toBe("target");
  selfS=applyAction(selfS,{type:"end-turn",actorId:"target"});
  expect(selfS.round).toBe(2);expect(currentActor(selfS).id).toBe("caster");
  expect(hasCondition(u(selfS,"caster"),"dazed")).toBe(false);
 });
 it("Word of Chaos (<= CL-1): multi-target SR resist skips duration dice; surviving target gets stunned (1r) + deafened (1d4r) expiring independently even if caster dies",()=>{
  const f=setup(false,"word-of-chaos");
  f.state.endPolicy="manual-gm";
  f.caster.alignment="CB";
  f.target.alignment="LN";f.target.hitDiceCount=14;f.target.spellResistance=1;
  const highSr=makeCombatant({id:"high-sr",name:"High SR",team:"monsters",kind:"monster",position:{x:6,y:2},hp:50,hitDiceCount:14,abilities:{str:12,dex:12,con:12,int:10,wis:10,cha:10},bab:0,attacks:[],creatureType:"Humanoid",spellResistance:99});
  highSr.alignment="LB";
  f.state.combatants.push(highSr);
  f.state.initiative.push({id:"high-sr",total:5,dex:10});
  const deps:R4CanonicalDependencies={...f.deps,readCurrentRecord:()=>({sessionId:"s",currentRevision:4,state:f.state,actorAuthorized:true,plane:{currentPlaneId:"m",casterHomePlaneId:"m",currentPlaneIsTransitive:false},creatureFactsVerified:true,
   creatureFacts:Object.fromEntries(f.state.combatants.map(c=>[c.id,{subtypes:[],homePlaneId:"m",isExtraplanar:false,canHearNaturally:true,canSpeakNaturally:true,perception:{knownToCaster:true}}]))})};
  // Pick a deterministic seed where target's 1d4 deafened duration >= 2 so we verify staggered expiry after 1-round stun!
  const pre=preflightR4Host(f.intent,deps);
  if(pre.kind!=="preflight")throw Error(pre.reason);
  let s=beginVerifiedR4HostCast(f.state,pre,ctx(4),1000);
  expect(s.interactiveRolls?.pending).toHaveLength(1);
  s=roll(s,5);
  expect(s.interactiveRolls?.pending).toHaveLength(1);
  // Ensure surviving target's deafened roll is >= 2 by finding seed before final roll if needed:
  const baseMid=structuredClone(s);
  let settledState:CombatState|undefined;
  for(let seed=1;seed<=50;seed++){
   const trial=structuredClone(baseMid);trial.rngState=seed;
   const out=roll(trial,6);
   const d=u(out,"target").activeEffects?.find(e=>e.effectSpecId==="spell:word-of-chaos:deafened");
   if(d&&(d.remainingRounds??0)>=2){settledState=out;break;}
  }
  if(!settledState)throw Error("could not find deterministic duration >= 2");
  s=settledState;
  const receipt=s.interactiveRolls!.settledR4Casts![0]!;
  expect(receipt).toMatchObject({status:"settled",spellId:"word-of-chaos",slotSpent:true});
  // High-SR target resisted -> zero conditions and zero duration dice rolled for it!
  expect(u(s,"high-sr").conditions).toEqual([]);
  expect(receipt.rolls.variableRolls?.["dur:high-sr:deafened"]).toBeUndefined();
  // Surviving target has BOTH stunned (1r) and deafened (>=2r) anchored on caster initiative.
  expect(hasCondition(u(s,"target"),"stunned")).toBe(true);
  expect(hasCondition(u(s,"target"),"deafened")).toBe(true);
  const deafTotal=u(s,"target").activeEffects!.find(e=>e.effectSpecId==="spell:word-of-chaos:deafened")!.remainingRounds!;
  // Caster dies before Round 2: clocks MUST still advance on original initiative slot!
  u(s,"caster").hp=-10;u(s,"caster").conditions=["dead"];
  s=applyAction(s,{type:"end-turn",actorId:"caster"});
  // Target is stunned so skipped; high-sr acts; end high-sr turn -> Round 2 crosses caster's dead initiative slot!
  if(currentActor(s).id==="high-sr")s=applyAction(s,{type:"end-turn",actorId:"high-sr"});
  expect(s.round).toBe(2);
  expect(hasCondition(u(s,"target"),"stunned")).toBe(false);
  expect(hasCondition(u(s,"target"),"deafened")).toBe(true);
  expect(u(s,"target").activeEffects?.find(e=>e.effectSpecId==="spell:word-of-chaos:deafened")?.remainingRounds).toBe(deafTotal-1);
  // Advance remaining rounds -> deafened expires cleanly without caster alive.
  s.round+=deafTotal;advanceConditionClocks(s);
  expect(hasCondition(u(s,"target"),"deafened")).toBe(false);
 });
 it("Dictum canonical domain +1 CL shifts fractional HD boundary (15.5 HD <= CL 16)",()=>{
  const build:CharacterBuild={id:"caster",name:"QA Law",raceId:"human",classId:"cleric",level:15,alignment:"LN",deityId:"cause",domains:["domain:law","domain:strength"],baseScores:{str:10,dex:10,con:12,int:10,wis:20,cha:12},skillRanks:{},feats:["spell-penetration"],weaponId:"mace",armorId:null,shieldId:null,spells:[],xp:0,grimoire:{preparedSpells:{"7":["dictum"]}}};
  const caster=combatantFromBuild(build,{x:2,y:2});caster.ownerId="owner";
  const target=makeCombatant({id:"half-hd",name:"Fractional",team:"monsters",kind:"monster",position:{x:5,y:2},hp:50,hitDiceCount:15.5,abilities:{str:12,dex:12,con:12,int:10,wis:10,cha:10},bab:0,attacks:[],creatureType:"Humanoid"});
  target.alignment="CN";
  const state:CombatState={seed:1,rngState:1,round:1,turnIndex:0,initiative:[{id:caster.id,total:20,dex:12},{id:target.id,total:10,dex:12}],combatants:[caster,target],map:{width:20,height:20,walls:[]},log:[],actionLog:[],status:"active",interactiveRolls:createInteractiveRollsState({enabled:true,sessionId:"s",encounterId:"run"},"combat")};
  const entry=caster.preparedEntries!.find(e=>e.spellId==="dictum")!;
  const src=deriveR4CanonicalSource(state,"run",4,caster.id,entry.entryId,"dictum",confirmR4EncounterBuildProof({combatantId:caster.id,encounterId:"run",revision:4,build,grantsVerifiedByHost:true,casterLevelModifiersComplete:true}));
  if(src.kind!=="source")throw Error(src.reason);
  expect(src.facts.effectiveCasterLevel).toBe(16);
  const pre=preflightR4Host({actorId:caster.id,preparedEntryId:entry.entryId,spellId:"dictum",actionId:"law-cl",sessionId:"s",expectedRevision:4},{
   readCurrentRecord:()=>({sessionId:"s",currentRevision:4,state,actorAuthorized:true,plane:{currentPlaneId:"m",casterHomePlaneId:"m",currentPlaneIsTransitive:false},creatureFactsVerified:true,creatureFacts:{caster:{subtypes:[],homePlaneId:"m",isExtraplanar:false,canHearNaturally:true,canSpeakNaturally:true,perception:{knownToCaster:true}},"half-hd":{subtypes:[],homePlaneId:"m",isExtraplanar:false,canHearNaturally:true,canSpeakNaturally:true,perception:{knownToCaster:true}}}}),
   deriveCastFacts:()=>src.facts,verifyConditionTiming:(t,c,d)=>canAnchorR4Duration(state,caster.id,t,c,d),
  });
  if(pre.kind!=="preflight")throw Error(pre.reason);
  const after=beginVerifiedR4HostCast(state,pre,ctx(4),1000);
  expect(hasCondition(u(after,"half-hd"),"deafened")).toBe(true);
 });
});
