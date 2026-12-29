"use client";
import type {SpellStoragePilotView} from "@/lib/game/gm-campaign/types";
import type {PrivateSpellStorageCommand} from "@/lib/server/gm-campaign/spell-storage-pilot";

export function SpellStoragePilotPanel({view,busy,onSend}:{view:SpellStoragePilotView;busy:boolean;onSend:(command:PrivateSpellStorageCommand)=>Promise<unknown>}){
 const button="min-h-10 w-full rounded-lg border border-[#a27134] bg-[#3b2819] px-3 py-2 text-left text-sm text-[#f8e4bd] disabled:opacity-45 break-words";
 return <section aria-label="Arma armazenadora (piloto)" className="space-y-2 rounded-xl border border-[#785832] bg-[#211812] p-3 text-sm">
  <h3 className="font-semibold text-[#f0c36a]">Arma armazenadora <span className="text-xs text-[#b9a48a]">· Piloto isolado</span></h3>
  {view.kind==="gm"?<>
   {view.policy&&<div className="space-y-2">
     <p>{view.policy.enabled?"Piloto habilitado nesta campanha.":view.policy.draining?"Piloto desativado para novas cargas; as guardadas permanecem.":"Piloto desativado nesta campanha."}</p>
     <p className="text-xs text-[#b9a48a]">Exclusivo para Toque Chocante C1, NC12, ataque padrão e janela de 10s. Sem escolha, a carga fica guardada.</p>
     <button className={button} disabled={busy||(!view.policy.enabled&&!view.policy.canEnable)} onClick={()=>void onSend({type:"private_spell_storage_policy_set",enabled:!view.policy!.enabled,acknowledgeRestrictions:true})}>
       {view.policy.enabled?"Desativar novas cargas":"Habilitar piloto nesta campanha"}
     </button>
   </div>}
   {view.requests.map(req=><div key={req.requestId} className="space-y-2">
    <p className="break-words">{req.heroName}: guardar Toque Chocante (C1) na arma equipada. Gasta uma preparação e ação padrão após aprovação.</p>
    <button className={button} disabled={busy} onClick={()=>void onSend({type:"private_spell_storage_decide",requestId:req.requestId,approve:true})}>Autorizar carga</button>
    <button className={button} disabled={busy} onClick={()=>void onSend({type:"private_spell_storage_decide",requestId:req.requestId,approve:false})}>Recusar carga</button>
  </div>)}</>:<>
    <p>{view.storedSpellNamePt?"Carga: "+view.storedSpellNamePt:"Sem magia armazenada."}</p>
    {view.requestPending?<p className="text-[#f0c36a]">Aguardando autorização do Mestre.</p>:view.hitId?
      view.rollId?<button disabled={busy} className={button} onClick={()=>void onSend({type:"private_spell_storage_sr_roll",instanceId:view.instanceId,hitId:view.hitId!,rollId:view.rollId!})}>Rolar RM da arma</button>:<>
        <p>Golpe confirmado. Descarregar agora é uma ação livre, sem outro ataque ou slot.</p>{view.offerDeadlineMs!==undefined&&<p className="text-xs text-[#f0c36a]">Janela de 10s; sem decisão, a carga será preservada.</p>}
        <button disabled={busy} className={button} onClick={()=>void onSend({type:"private_spell_storage_strike_decide",instanceId:view.instanceId,hitId:view.hitId!,approve:true})}>Descarregar Toque Chocante</button>
        <button disabled={busy} className={button} onClick={()=>void onSend({type:"private_spell_storage_strike_decide",instanceId:view.instanceId,hitId:view.hitId!,approve:false})}>Manter carga</button>
      </>:<>
        {view.preparedEntryIds.map((entryId,i)=><button disabled={busy} className={button} key={entryId} onClick={()=>void onSend({type:"private_spell_storage_request",actorId:view.actorId,instanceId:view.instanceId,preparedEntryId:entryId})}>Pedir carga de Toque Chocante · C1 #{i+1}</button>)}
        {view.targets.map(target=><button disabled={busy} className={button} key={target.id} onClick={()=>void onSend({type:"private_spell_storage_strike",actorId:view.actorId,instanceId:view.instanceId,targetId:target.id})}>Atacar com arma armazenadora: {target.name}</button>)}
        {view.storedSpellNamePt&&!view.targets.length&&<p className="text-xs text-[#b9a48a]">Este piloto exige ataque padrão único no turno próprio e alvo adjacente elegível.</p>}
      </>}
  </>}
 </section>;
}
