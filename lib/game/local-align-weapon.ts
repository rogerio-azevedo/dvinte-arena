/** Write-ahead local-only journal: no account/GM/Story writes or free reload.
 * Pilot restricted to initial encounter of explicit isolated training run. */
import type { CharacterBuild, CombatState } from "../rules/types";
import { alignWeaponInstance } from "../rules/spells/align-weapon-runtime";
import { canonicalizeSpellId } from "../rules/spells/canonical-id";
import { applyAbilityBonusSlots, summarizeBuild } from "./build-character";
import {commitLocalRoundContext,stripLocalRoundContext,type LocalRoundStorage} from "./local-round-items";

export const LOCAL_ALIGN_WEAPON_JOURNAL="dvinte.localArena.alignWeapon.v1";

function stamp(state:CombatState):string{
  return JSON.stringify({runId:state.alignWeaponLocalRunId,eligible:state.alignWeaponLocalEligibleEntries,
    round:state.round,turn:state.turnIndex,status:state.status,actionCount:state.actionLog.length,
    actors:state.combatants.filter(c=>state.alignWeaponLocalEligibleEntries?.[c.id]).map(c=>({
      id:c.id,
      entries:c.preparedEntries?.filter(e=>state.alignWeaponLocalEligibleEntries?.[c.id]?.includes(e.entryId))
        .map(e=>({id:e.entryId,spent:e.spent})),
      effects:c.activeEffects?.filter(e=>e.alignedWeapon).map(e=>({id:e.id,remainingRounds:e.remainingRounds,remainingSeconds:e.remainingSeconds,alignedWeapon:e.alignedWeapon})),
    }))});
}
function write(storage:LocalRoundStorage,state:CombatState):boolean{
  const value=stamp(state);
  storage.setItem(LOCAL_ALIGN_WEAPON_JOURNAL,value);
  return storage.getItem(LOCAL_ALIGN_WEAPON_JOURNAL)===value;
}
export function stripLocalAlignWeaponPilot(state:CombatState):CombatState{
  const next={...state,combatants:state.combatants.map(c=>{
    if(!c.activeEffects?.some(e=>e.alignedWeapon))return c;
    return {...c,activeEffects:c.activeEffects.filter(e=>!e.alignedWeapon)};
  })};
  delete next.alignWeaponPilot;delete next.alignWeaponLocalRunId;delete next.alignWeaponLocalEligibleEntries;
  return next;
}
export function explicitAlignWeaponEntries(state:CombatState,builds:readonly CharacterBuild[]):Record<string,string[]>{
  const eligible:Record<string,string[]>={};
  const equippedIds=state.combatants.flatMap(c=>c.attacks.map(a=>a.equipmentPhysicalInstanceId).filter(Boolean));
  for(const actor of state.combatants){
    const build=builds.find(b=>b.id===actor.id);
    const item=alignWeaponInstance(actor,actor.attacks.find(a=>a.id===actor.weaponItemId));
    if(!build||actor.team!=="party"||!item?.instanceId||equippedIds.filter(id=>id===item.instanceId).length!==1)continue;
    const prog=actor.casterProgressions?.find(p=>p.listId==="cleric"&&p.caster==="divine"&&p.casting==="prepared");
    if(!prog||prog.maxUnlockedCircle<2)continue;
    // Only explicitly prepared normal Clérigo C2 entries, never suggested or domain.
    const raw=build.grimoire?.preparedSpells;
    if(!raw)continue;
    if(raw["cleric:2"]&&raw["2"])continue; // ambiguous duplicate selection
    const selected=raw["cleric:2"]??(build.classId==="cleric"?raw["2"]:undefined);
    const scores=summarizeBuild(build).scores;
    if(!selected||scores.wis<12)continue;
    const cap=applyAbilityBonusSlots(prog.baseSlotsPerDay,scores.wis)[2]??0;
    const valid=actor.preparedEntries?.filter(e=>{
      const index=selected.findIndex((id,i)=>canonicalizeSpellId(id)==="align-weapon"&&e.entryId===`prep:cleric:2:${i}:align-weapon`);
      return index>=0&&index<cap&&e.spellId==="align-weapon"&&!e.spent&&!e.domainRestricted&&!e.preparedMetamagic&&!e.viaAnyspell&&e.progressionId==="cleric"&&e.circle===2;
    }).map(e=>e.entryId)??[];
    if(valid.length)eligible[actor.id]=valid;
  }
  return eligible;
}
export function startLocalAlignWeaponPilot(state:CombatState,builds:readonly CharacterBuild[],storage:LocalRoundStorage,runId:string):CombatState{
  if(!runId)return state;
  const eligible=explicitAlignWeaponEntries(state,builds);
  if(!Object.keys(eligible).length)return state;
  const next:CombatState={...state,alignWeaponPilot:true,alignWeaponLocalRunId:runId,alignWeaponLocalEligibleEntries:eligible};
  try{return write(storage,next)?next:state;}catch{return state;}
}
export function restoreLocalAlignWeaponPilot(state:CombatState,storage:LocalRoundStorage,isolated:boolean):CombatState{
  if(!state.alignWeaponPilot)return state;
  if(!isolated||!state.alignWeaponLocalRunId||!state.alignWeaponLocalEligibleEntries)return stripLocalAlignWeaponPilot(state);
  try{return storage.getItem(LOCAL_ALIGN_WEAPON_JOURNAL)===stamp(state)?state:stripLocalAlignWeaponPilot(state);}
  catch{return stripLocalAlignWeaponPilot(state);}
}
export function commitLocalAlignWeaponPilot(previous:CombatState,next:CombatState,storage:LocalRoundStorage):CombatState{
  if(!previous.alignWeaponPilot)return next.alignWeaponPilot?stripLocalAlignWeaponPilot(previous):next;
  if(!next.alignWeaponPilot||!previous.alignWeaponLocalRunId||
    next.alignWeaponLocalRunId!==previous.alignWeaponLocalRunId||
    JSON.stringify(previous.alignWeaponLocalEligibleEntries)!==JSON.stringify(next.alignWeaponLocalEligibleEntries))return stripLocalAlignWeaponPilot(previous);
  try{
    // Journal is written before accepting any action that could consume a slot,
    // tick duration or benefit from a spell. Reject FULL proposed transition.
    const old=stamp(previous), proposed=stamp(next), current=storage.getItem(LOCAL_ALIGN_WEAPON_JOURNAL);
    if(current===proposed)return next;
    if(current!==old)return stripLocalAlignWeaponPilot(previous);
    for(const actor of previous.combatants){
      const after=next.combatants.find(c=>c.id===actor.id);
      if(actor.preparedEntries?.some(e=>previous.alignWeaponLocalEligibleEntries?.[actor.id]?.includes(e.entryId)&&e.spent&&
        after?.preparedEntries?.find(n=>n.entryId===e.entryId)?.spent!==true))return stripLocalAlignWeaponPilot(previous);
    }
    return write(storage,next)?next:stripLocalAlignWeaponPilot(previous);
  }catch{return stripLocalAlignWeaponPilot(previous);}
}

/** Two independent journals can share one isolated combat transition. If
 * either fails after the other wrote ahead, abandon both capabilities on the
 * old combat state (never accept a half-paid attack or reactivate a budget).
 * A paid-but-abandoned interval is deliberately not refunded in this run. */
export function commitLocalEquipmentPilots(previous:CombatState,next:CombatState,storage:LocalRoundStorage):CombatState{
  const both=Boolean(previous.roundItemContext&&previous.alignWeaponPilot);
  const abandon=()=>stripLocalAlignWeaponPilot(stripLocalRoundContext(previous));
  try{
    const round=previous.roundItemContext||next.roundItemContext?commitLocalRoundContext(previous,next,storage):next;
    if(both&&!round.roundItemContext)return abandon();
    const result=commitLocalAlignWeaponPilot(previous,round,storage);
    if(both&&!result.alignWeaponPilot)return abandon();
    return result;
  }catch{return abandon();}
}
