"use client";
import type {GmSessionCommand,GmSessionSnapshot,PlayerSessionSnapshot} from "@/lib/game/gm-campaign/types";
const d1="prep:cleric:1:dom:enlarge-person" as const;
const btn="mt-2 block rounded border border-cyan-700 px-3 py-2 disabled:opacity-50";
export function EnlargeSelfOwnerPanel({view,busy,onSend}:{view:NonNullable<PlayerSessionSnapshot["enlargeOwnerPilot"]>;busy:boolean;onSend:(command:GmSessionCommand)=>Promise<unknown>}){
 return <section aria-label="Aumentar Pessoa — jogador" className="rounded-lg border border-cyan-700/60 p-3 text-xs text-cyan-100">
  <p className="font-semibold">Aumentar Pessoa · Domínio da Força (C1)</p>
  <p>Conjuração pessoal de 1 rodada inteira. Solicite ao Mestre; nenhum espaço é gasto até a aprovação. Em mapa aberto, aumenta uma categoria por 1 min/NC. Interromper não devolve a preparação.</p>
  {view.requestPending?<p role="status">Pedido aguardando o Mestre. Expira se a mesa avançar.</p>:<>
   {view.canRequestCast&&<button type="button" disabled={busy} className={btn} onClick={()=>void onSend({type:"enlarge_self_request",actorId:view.actorId,operation:{kind:"cast",preparedEntryId:d1}})}>Solicitar conjuração</button>}
   {view.canRequestCancel&&<button type="button" disabled={busy} className={btn} onClick={()=>void onSend({type:"enlarge_self_request",actorId:view.actorId,operation:{kind:"cancel"}})}>Solicitar interrupção</button>}
   {view.dismissEffectIds.map(id=><button key={id} type="button" disabled={busy} className={btn} onClick={()=>void onSend({type:"enlarge_self_request",actorId:view.actorId,operation:{kind:"dismiss",effectId:id}})}>Solicitar dispensa · ação padrão</button>)}
  </>}
 </section>;
}
export function EnlargeSelfGmPanel({request,busy,onSend}:{request:NonNullable<GmSessionSnapshot["enlargeOwnerRequest"]>;busy:boolean;onSend:(command:GmSessionCommand)=>Promise<unknown>}){
 const label=request.operation.kind==="cast"?"conjuração C1":request.operation.kind==="cancel"?"interrupção":"dispensa";
 return <section aria-label="Aumentar Pessoa — Mestre" className="rounded-lg border border-amber-700/60 p-3 text-xs text-amber-100">
  <p className="font-semibold">Pedido de {request.actorName}: Aumentar Pessoa ({label})</p>
  <p>Aprove uma conjuração pessoal somente no turno do dono, em mapa aberto, com rodada inteira livre e sem ameaça, interrupção ou impedimento. Outros casos exigem arbitragem manual.</p>
  <div className="mt-2 flex flex-wrap gap-2"><button type="button" disabled={busy} className="rounded border border-amber-600 px-3 py-2" onClick={()=>void onSend({type:"enlarge_self_decide",requestId:request.requestId,approve:true})}>Aprovar {label}</button><button type="button" disabled={busy} className="rounded border border-amber-600 px-3 py-2" onClick={()=>void onSend({type:"enlarge_self_decide",requestId:request.requestId,approve:false})}>Recusar pedido</button></div>
 </section>;
}
