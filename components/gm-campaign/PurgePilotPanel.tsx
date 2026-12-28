"use client";
import type {GmSessionCommand,GmSessionSnapshot,PlayerSessionSnapshot} from "@/lib/game/gm-campaign/types";
export function PurgeOwnerPanel({view,busy,onSend}:{view:NonNullable<PlayerSessionSnapshot["purgePilot"]>;busy:boolean;onSend:(command:GmSessionCommand)=>Promise<unknown>}){
 return <section aria-label="Purga de Invisibilidade — jogador" className="rounded-lg border border-cyan-700/60 p-3 text-xs text-cyan-100">
  <p className="font-semibold">Purga de Invisibilidade · piloto Mesa</p><p>Preparação normal C3, pessoal. Solicite ao Mestre; nenhum espaço é gasto até a aprovação. Conjuração defensiva, ameaças ou interrupções ainda exigem adjudicação manual.</p>
  {view.pending?<p role="status" className="mt-2">Pedido aguardando o Mestre. Expira se a mesa avançar.</p>:view.entries.map((entry,i)=><button type="button" key={entry.preparedEntryId} className="mt-2 block rounded border border-cyan-700 px-3 py-2" disabled={busy} onClick={()=>void onSend({type:"purge_request",...entry})}>Solicitar · preparação {i+1}</button>)}
 </section>;
}
export function PurgeGmPanel({request,busy,onSend}:{request:NonNullable<GmSessionSnapshot["purgeRequest"]>;busy:boolean;onSend:(command:GmSessionCommand)=>Promise<unknown>}){
 return <section aria-label="Purga de Invisibilidade — Mestre" className="rounded-lg border border-amber-700/60 p-3 text-xs text-amber-100">
  <p className="font-semibold">Pedido de {request.actorName}: Purga de Invisibilidade</p><p>Aprove somente no turno do dono, com ação padrão livre e sem ameaça, interrupção, antimagia ou impedimento. Se houver necessidade de concentração ou ataque de oportunidade, recuse e adjudique manualmente.</p>
  <div className="mt-2 flex flex-wrap gap-2"><button disabled={busy} className="rounded border border-amber-600 px-3 py-2" onClick={()=>void onSend({type:"purge_decide",requestId:request.requestId,approve:true})}>Aprovar conjuração</button><button disabled={busy} className="rounded border border-amber-600 px-3 py-2" onClick={()=>void onSend({type:"purge_decide",requestId:request.requestId,approve:false})}>Recusar pedido</button></div>
 </section>;
}
