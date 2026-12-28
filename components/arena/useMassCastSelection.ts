"use client";
import { useState } from "react";
import { getP1bMaxSpreadFeet,getP1bMaxTargets,isP1bMultiTargetSpell,validateMultiTargetPairwiseSpread } from "@/lib/rules/spells/p1b-rules";
import { effectiveSpellCasterLevel } from "@/lib/rules/combat/spell-cast-metrics";
import type { CombatAction,Combatant,CombatState } from "@/lib/rules/types";

interface MassCastInput {
  combat:CombatState|null;
  actor:Combatant|null;
  legal:readonly CombatAction[];
  visibleTargets:readonly {id:string;name:string}[];
  enabled:boolean;
  spellId:string|null;
  preparedEntryId:string|null;
  defensive:boolean;
  actionType?:"cast"|"convert-cleric-cure";
}
export interface MassCastSelection {
  eligible:readonly {id:string;name:string}[];
  selectedIds:readonly string[];
  maxTargets:number|null;
  maxSpreadFeet:number;
  blockedReason:(id:string)=>string|null;
  feedback:string|null;
  action:CombatAction|null;
  toggle:(id:string)=>void;
  clear:()=>void;
}
interface SelectionState {scope:string;ids:string[];feedback:string|null}

/** Never expand from the engine legal list to a hidden unit. Generic ordinary
 * casts can bind the explicitly chosen occurrence; special slots require the
 * exact action supplied by the engine. */
export function massCastContext(input:MassCastInput) {
  const {combat,actor,spellId,preparedEntryId,defensive,visibleTargets,actionType="cast"}=input;
  if(!input.enabled||!combat||!actor||!spellId||!isP1bMultiTargetSpell(spellId))return null;
  const entry=actor.preparedEntries?.find(e=>e.entryId===preparedEntryId&&(actionType==="convert-cleric-cure"||e.spellId===spellId)&&e.executable&&!e.spent);
  if(preparedEntryId&&!entry)return null;
  const visibleIds=new Set(visibleTargets.map(t=>t.id));
  const actions=input.legal.filter(a=>a.type===actionType&&!a.continueCast&&a.actorId===actor.id&&a.spellId===spellId&&
    !!a.targetId&&visibleIds.has(a.targetId)&&Boolean(a.defensive)===defensive&&
    (entry?(a.preparedEntryId===entry.entryId||(actionType==="cast"&&!a.preparedEntryId&&!entry.viaAnyspell&&!entry.preparedMetamagic)):!a.preparedEntryId));
  const eligible=visibleTargets.filter(t=>actions.some(a=>a.targetId===t.id));
  const casterLevel=effectiveSpellCasterLevel(actor,entry?.viaAnyspell?.casterLevel??actor.casterProgressions?.find(p=>p.listId===entry?.progressionId)?.casterLevel??actor.casterLevel);
  const maxTargets=getP1bMaxTargets(spellId,casterLevel);
  const maxSpreadFeet=getP1bMaxSpreadFeet(spellId);
  const scope=JSON.stringify([combat.round,combat.turnIndex,combat.actionLog.length,actor.id,spellId,preparedEntryId,defensive,actionType]);
  function blockedReason(ids:readonly string[],id:string):string|null {
    if(!eligible.some(t=>t.id===id))return "Alvo indisponível.";
    if(ids.includes(id))return null;
    if(maxTargets!==null&&ids.length>=maxTargets)return `Limite de ${maxTargets} alvos.`;
    const selected=[...ids,id].map(t=>combat!.combatants.find(c=>c.id===t)).filter((c):c is Combatant=>Boolean(c));
    if(selected.length!==ids.length+1)return "Alvo indisponível.";
    return validateMultiTargetPairwiseSpread(combat!,selected,maxSpreadFeet);
  }
  return {eligible,actions,maxTargets,maxSpreadFeet,scope,blockedReason};
}

export function useMassCastSelection(input:MassCastInput):{selection:MassCastSelection|null;clear:()=>void} {
  const [stored,setStored]=useState<SelectionState|null>(null);
  const context=massCastContext(input);
  const clear=()=>setStored(null);
  if(!context)return {selection:null,clear};
  const validIds=stored?.scope===context.scope?stored.ids.filter(id=>context.eligible.some(t=>t.id===id)):[];
  // If another legal revision invalidates a previously selected target, don't
  // silently submit a reduced list. The user must deliberately reselect.
  const changed=Boolean(stored?.scope===context.scope&&stored.ids.length!==validIds.length);
  const selectedIds=changed?[]:validIds;
  const first=context.actions.find(a=>a.targetId===selectedIds[0]);
  const action=first&&selectedIds.length>0&&!selectedIds.some((id,index)=>context.blockedReason(selectedIds.slice(0,index),id))
    ? {...first,...(input.preparedEntryId?{preparedEntryId:input.preparedEntryId}:{}),targetId:selectedIds[0],targetIds:[...selectedIds]}:null;
  return {clear,selection:{eligible:context.eligible,selectedIds,maxTargets:context.maxTargets,maxSpreadFeet:context.maxSpreadFeet,
    action,feedback:changed?"Alvos mudaram. Selecione novamente.":stored?.scope===context.scope?stored.feedback:null,
    blockedReason:(id)=>context.blockedReason(selectedIds,id),clear,
    toggle:(id)=>setStored(previous=>{
      const prev=previous?.scope===context.scope&&previous.ids.every(t=>context.eligible.some(e=>e.id===t))?previous.ids:[];
      if(prev.includes(id))return {scope:context.scope,ids:prev.filter(t=>t!==id),feedback:null};
      const reason=context.blockedReason(prev,id);
      return {scope:context.scope,ids:reason?prev:[...prev,id],feedback:reason};
    }),
  }};
}
