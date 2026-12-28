"use client";
import type { CombatAction } from "@/lib/rules/types";
import type { MassCastSelection } from "./useMassCastSelection";

export function MassCastPicker({selection,phone,disabled,onAction}:{selection:MassCastSelection;phone:boolean;disabled:boolean;onAction:(a:CombatAction)=>void}) {
  const {eligible,selectedIds,maxTargets,maxSpreadFeet,action}=selection;
  const count=selectedIds.length;
  return <div role="group" aria-label="Alvos múltiplos da magia" className={phone?"flex w-full min-w-0 flex-wrap items-start gap-1.5":"flex flex-wrap items-center gap-1.5"}>
    <div className={phone?"flex min-w-0 flex-1 flex-wrap gap-1 overflow-y-auto max-h-28 [scrollbar-width:thin]":"flex flex-wrap gap-1"}>
      {eligible.length===0&&<span className="text-xs text-[#b9a48a]">Nenhum alvo válido.</span>}
      {eligible.map(({id,name})=>{
        const chosen=selectedIds.includes(id),reason=selection.blockedReason(id);
        return <button key={id} type="button" disabled={disabled||Boolean(reason&&!chosen)} aria-pressed={chosen} title={reason??undefined}
          onClick={()=>selection.toggle(id)}
          className={`shrink-0 rounded-full border px-2 text-xs font-medium disabled:opacity-50 ${phone?"min-h-10 max-w-full whitespace-normal break-words":"py-1.5"} ${chosen?"border-emerald-400 bg-emerald-800/80 text-white":"border-[#d4a054]/30 bg-[#221812]/95 text-[#e6d7be]"}`}>
          {chosen?"✓ ":""}{name}
        </button>;
      })}
    </div>
    <button type="button" disabled={disabled||!action} title={`Distância máxima de ${Math.round(maxSpreadFeet*0.3)} m entre quaisquer dois alvos`}
      onClick={()=>{if(!disabled&&action){selection.clear();onAction(action);}}}
      className={`shrink-0 rounded-full border border-emerald-400 bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-45 ${phone?"min-h-11 self-start":"py-1.5"}`}>
      Conjurar ({count}{maxTargets!==null?`/${maxTargets}`:""})
    </button>
    {selection.feedback&&<p role="status" className="w-full text-xs text-amber-200">{selection.feedback}</p>}
  </div>;
}
