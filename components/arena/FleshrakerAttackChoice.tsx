"use client";
import {useState} from "react";
import type {CombatAction,Combatant,CombatState} from "@/lib/rules/types";
import {isFleshrakerMm3Actor} from "@/lib/rules/combat/fleshraker";

type Variant = "bite"|"tail"|"default";
type Option = {id:Variant;label:string;action:CombatAction};
export type FleshrakerRequest = {targetId:string;scope:string;variant:Variant};

function secondaryOnTarget(action:CombatAction,targetId:string):"bite"|"tail"|null{
 if(action.type==="full-attack"){
   const step=action.sequence?.find(s=>s.targetId===targetId&&(s.attackId==="bite"||s.attackId==="tail"));
   return step?.attackId==="bite"?"bite":step?.attackId==="tail"?"tail":null;
 }
 if(action.type==="charge")return action.attackId==="bite"?"bite":"tail";
 return action.attackId==="bite"?"bite":action.attackId==="tail"?"tail":null;
}

/** Only exact authority-provided actions; never synthesize a sequence/attack ID. */
export function fleshrakerAttackOptions(
 state:CombatState|null,actor:Combatant|null,legal:readonly CombatAction[],selected:CombatAction,targetId:string
):Option[]{
 if(!state||!actor||!isFleshrakerMm3Actor(state,actor)||selected.actorId!==actor.id||selected.targetId!==targetId)return [];
 if(!["attack","charge","full-attack"].includes(selected.type))return [];
 const same=legal.filter(a=>a.actorId===actor.id&&a.targetId===targetId&&a.type===selected.type&&
    a.style===selected.style&&(a.damageMode??"lethal")===(selected.damageMode??"lethal"));
 const bite=same.find(a=>secondaryOnTarget(a,targetId)==="bite");
 // Prefer the explicit tail action if the engine provides it. Other charge
 // actions are the canonical tail-variant Bote (not a fabricated attack).
 const tail=same.find(a=>secondaryOnTarget(a,targetId)==="tail"&&a.attackId==="tail")??
   same.find(a=>secondaryOnTarget(a,targetId)==="tail");
 if(!bite||!tail)return [];
 const prefix=selected.type==="charge"?"Bote · ":selected.type==="full-attack"?"Total · ":"";
 const choices:Option[]=[
  {id:"bite",label:prefix+"Mordida",action:bite},
  {id:"tail",label:prefix+"Cauda",action:tail},
 ];
 if(selected.type==="attack"&&!secondaryOnTarget(selected,targetId)){
   const name=actor.attacks.find(a=>a.id===selected.attackId)?.name??"Ataque normal";
   choices.unshift({id:"default",label:name,action:selected});
 }
 return choices;
}

type Pending={scope:string;targetId:string;selected:CombatAction};
type Inputs={state:CombatState|null;actor:Combatant|null;legal:CombatAction[];enabled:boolean;mode:string;attackChoice:string;damageMode:string;maneuver:string};
export function useFleshrakerAttackChoice(input:Inputs){
 const {state,actor,legal,enabled,mode,attackChoice,damageMode,maneuver}=input;
 const scope=enabled&&mode==="attack"&&state&&actor
   ? JSON.stringify([actor.id,state.round,state.turnIndex,state.log.length,actor.attackSequence?.cursor??0,actor.attackSequence?.revision??0,mode,attackChoice,damageMode,maneuver])
   : "";
 const [pending,setPending]=useState<Pending|null>(null);
 // Keep only the active scope, even when the player switches away and back.
 const [lastScope,setLastScope]=useState(scope);
 if(lastScope!==scope){setLastScope(scope);setPending(null);}
 const visible=pending&&scope&&pending.scope===scope;
 const available=visible?fleshrakerAttackOptions(state,actor,legal,pending.selected,pending.targetId):[];
 function resolve(selected:CombatAction,targetId:string,request?:FleshrakerRequest):CombatAction|null{
   const variants=fleshrakerAttackOptions(state,actor,legal,selected,targetId);
   if(request){
     if(!visible||request.scope!==scope||request.targetId!==targetId||pending.targetId!==targetId)return null;
     setPending(null);
     return variants.find(v=>v.id===request.variant)?.action??null;
   }
   if(variants.length){
     setPending({scope,targetId,selected});
     return null;
   }
   setPending(null);
   return selected;
 }
 return {resolve,prompt:visible&&available.length?{
   targetId:pending.targetId,scope,
   options:available.map(({id,label})=>({id,label})),cancel:()=>setPending(null)
 }:null};
}
export type FleshrakerPrompt = ReturnType<typeof useFleshrakerAttackChoice>["prompt"];

export function FleshrakerAttackPrompt({prompt,onChoose,disabled}:{prompt:FleshrakerPrompt;onChoose?:(request:FleshrakerRequest)=>void;disabled:boolean}){
 if(!prompt||!onChoose)return null;
 return <div role="group" aria-label="Escolher mordida ou cauda" className="pointer-events-auto flex max-w-full flex-wrap items-center gap-1.5 rounded-xl border border-[#d4a054]/50 bg-[#23170f] px-2 py-1 text-xs text-[#f3e6d0]">
   <span className="font-semibold">Escolha o golpe:</span>
   {prompt.options.map(option=><button key={option.id} type="button" disabled={disabled} className="min-h-10 rounded-lg border border-[#d4a054]/60 bg-[#753b20] px-3 text-sm font-medium hover:bg-[#a55328] disabled:opacity-50" onClick={()=>onChoose({scope:prompt.scope,targetId:prompt.targetId,variant:option.id})}>{option.label}</button>)}
   <button type="button" disabled={disabled} aria-label="Cancelar escolha de golpe" className="min-h-10 rounded-lg px-2 text-xs" onClick={prompt.cancel}>Cancelar</button>
 </div>;
}
