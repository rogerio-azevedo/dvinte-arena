"use client";
import type {CombatAction,CombatState,Combatant} from "@/lib/rules/types";
import {projectMajorCloakOwnerView} from "@/lib/rules/equipment-property-runtime/major-cloak-runtime";

export function MajorCloakControl({combat,actor,legal,disabled,onAction}:{
  combat:CombatState;actor:Combatant;legal:readonly CombatAction[];disabled:boolean;onAction:(action:CombatAction)=>void;
}){
  const view=projectMajorCloakOwnerView(combat,actor);
  if(!view)return null;
  const action=legal.find(a=>a.type==="major-cloak-command"&&a.actorId===actor.id&&a.itemId===view.instanceId&&a.armed===!view.active);
  return <div data-testid="major-cloak-control" className="shrink-0 rounded-xl border border-violet-400/45 bg-violet-950/85 px-3 py-1.5 text-xs text-violet-100 shadow-lg">
    <div className="font-semibold text-violet-100">Manto do Deslocamento Maior</div>
    <div aria-live="polite" className="text-violet-200">
      {view.remaining===null?"Sem reserva diária verificada":`${view.remaining}/15 rodadas restantes · ${view.active?"Ativo (50% erro)":"Inativo"}`}
    </div>
    <button type="button" disabled={disabled||!action||!view.available} onClick={()=>{if(action&&!disabled&&view.available)onAction(action);}}
      title="Palavra de comando · ação padrão" className="mt-1 rounded border border-violet-300/50 px-2 py-1 font-semibold hover:bg-violet-700/60 disabled:opacity-45">
      {view.active?"Desativar manto":"Ativar manto"}
    </button>
    {combat.roundItemContext?.contextId.startsWith("mesa:")&&<div className="text-violet-200">Piloto: saldo preservado, sem recarga automática.</div>}
    {!view.available&&<span className="ml-2 text-violet-200">Indisponível neste contexto/forma</span>}
  </div>;
}
