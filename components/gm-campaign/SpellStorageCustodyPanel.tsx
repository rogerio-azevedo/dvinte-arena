"use client";
import {useState} from "react";
import type {SpellStorageCustodyView} from "@/lib/game/gm-campaign/types";
import type {PrivateSpellStorageCommand} from "@/lib/server/gm-campaign/spell-storage-pilot";
export function SpellStorageCustodyPanel({view,busy,onSend}:{view:SpellStorageCustodyView;busy:boolean;onSend:(cmd:PrivateSpellStorageCommand)=>Promise<unknown>}){
 const [selections,setSelections]=useState<Record<string,string>>({});
 const button="min-h-10 rounded-lg border border-[#a27134] bg-[#3b2819] px-3 py-2 text-left text-sm text-[#f8e4bd] disabled:opacity-45 break-words";
 return <section aria-label="Custódia de arma armazenadora" className="space-y-3 rounded-xl border border-[#785832] bg-[#211812] p-3 text-sm">
  <h3 className="font-semibold text-[#f0c36a]">Custódia de arma carregada</h3>
  {view.items.map(item=><div key={item.instanceId} className="space-y-2">
    <p className="break-words">{item.itemName} · {item.storedSpellNamePt}</p>
    {item.targets.length>0&&<><label className="block">Destinatário<select aria-label={"Destinatário "+item.itemName} className="block w-full bg-[#302217] p-2" value={selections[item.instanceId]??""}
      onChange={e=>setSelections(old=>({...old,[item.instanceId]:e.target.value}))}><option value="">Selecione um aliado</option>{item.targets.map(t=><option key={t.heroId} value={t.heroId}>{t.name}</option>)}</select></label>
      <button className={button} disabled={busy||!selections[item.instanceId]} onClick={()=>void onSend({type:"private_spell_storage_custody_request",instanceId:item.instanceId,operation:"transfer",targetHeroId:selections[item.instanceId],acknowledgeCustody:true})}>Pedir transferência com carga</button></>}
    <p className="text-xs text-[#b9a48a]">Vender ou destruir retira o item e sua carga da campanha após confirmação do Mestre. Transferir conserva a carga e exige aceite do destinatário.</p>
    <div className="flex flex-wrap gap-2"><button className={button} disabled={busy} onClick={()=>void onSend({type:"private_spell_storage_custody_request",instanceId:item.instanceId,operation:"sell",acknowledgeCustody:true})}>Pedir cotação de venda</button>
    <button className={button} disabled={busy} onClick={()=>void onSend({type:"private_spell_storage_custody_request",instanceId:item.instanceId,operation:"destroy",acknowledgeCustody:true})}>Pedir destruição sem recompensa</button>
    <button className={button} disabled={busy} onClick={()=>void onSend({type:"private_spell_storage_custody_request",instanceId:item.instanceId,operation:"account-removal",acknowledgeCustody:true})}>Preparar retirada definitiva do item</button></div>
    <p className="text-xs text-[#b9a48a]">Retirada definitiva é uma confirmação do titular para excluir a arma e carga sem recompensa; não exclui a conta/ficha automaticamente.</p>
  </div>)}
  {view.requests.map(req=><div key={req.requestId} className="space-y-2 border-t border-[#785832] pt-2">
    <p className="break-words">{req.sourceName}: {req.kind==="transfer"?"transferir para "+req.targetName:req.kind==="sell"?"vender":req.kind==="account-removal"?"retirar definitivamente":"destruir"} {req.itemName} (arma carregada).</p>
    {req.saleCp!==undefined&&<p>Preço autorizado a confirmar: {(req.saleCp/100).toLocaleString("pt-BR")} PO. Carga sai da campanha.</p>}
    {req.role==="requester"?<p className="text-xs text-[#b9a48a]">Aguardando consentimento. Nenhuma alteração realizada.</p>:<button className={button} disabled={busy} onClick={()=>void onSend({type:"private_spell_storage_custody_decide",requestId:req.requestId,approve:true})}>{req.kind==="transfer"?"Aceitar a arma carregada":req.kind==="sell"?"Confirmar venda e saída da carga":req.kind==="account-removal"?"Confirmo retirada definitiva sem recompensa":"Confirmar destruição"}</button>}
    <button className={button} disabled={busy} onClick={()=>void onSend({type:"private_spell_storage_custody_decide",requestId:req.requestId,approve:false})}>{req.role==="requester"||req.role==="self-removal"?"Cancelar pedido":"Recusar pedido"}</button>
  </div>)}
 </section>;
}
