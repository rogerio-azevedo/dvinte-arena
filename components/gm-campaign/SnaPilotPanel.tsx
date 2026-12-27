"use client";
import {useState} from "react";
import type {GmSessionCommand} from "@/lib/game/gm-campaign/types";
import type {SnaMesaGmPilotView,SnaMesaOwnerPilotView} from "@/lib/game/gm-campaign/sna-pilot-contract";
type Props={busy:boolean;onSend:(command:GmSessionCommand)=>Promise<unknown>};
const box="min-w-0 space-y-3 rounded-xl border border-amber-800/70 bg-[#221812] p-3 text-sm text-[#f3e6d0]";
const button="min-h-10 w-full min-w-0 break-words rounded-lg border border-amber-700 bg-amber-950/40 px-3 py-2 text-sm font-semibold text-amber-200 disabled:opacity-50";
const status="text-sm leading-relaxed text-[#d6c3a9]";
/** The server emits these DTOs exclusively in a test runner. This component
 * cannot enable the pilot, supply auth, or bypass server feature flags. */
export function SnaGmPilotPanel({view,busy,onSend}:Props&{view:SnaMesaGmPilotView}){
 const [ack,setAck]=useState(false),[nature,setNature]=useState<string[]>([]),[sending,setSending]=useState(false),[error,setError]=useState(false);
 async function send(command:GmSessionCommand){
  setSending(true);setError(false);
  try{await onSend(command);}catch{setError(true);}finally{setSending(false);}
 }
 const disabled=busy||sending;
 return <section className={box} aria-label="Invocação de lobo — homologação da Mesa">
  <h3 className="font-semibold text-amber-200">Invocar Aliado da Natureza I · homologação</h3>
  <p className={status}>Um lobo, 1 rodada completa de conjuração, ações próprias na âncora de iniciativa do druida. Exclusivo deste piloto de teste; não altera Arena ou História.</p>
  {view.stage==="finished"&&<p role="status">Invocação concluída. A preparação gasta não foi devolvida.</p>}
  {view.enabled&&<button type="button" className={button} disabled={disabled} onClick={()=>void send({type:"gm_set_sna_scene_facts",facts:{allowWolfPilot:false}})}>Desativar novas invocações</button>}
  {!view.enabled&&view.canEnable&&<fieldset disabled={disabled} className="space-y-3">
    <legend className="font-semibold">Adjudicação do Mestre</legend>
    <p className={status}>O modo exige mapa público, plano, iluminado, solo seco, sem névoa ou outros segredos, e temporizadores de dados e AoO desligados. A cena permanece nessa política durante a invocação.</p>
    {view.natureCandidates.map(a=><label key={a.actorId} className="flex items-start gap-2 break-words"><input className="mt-1 shrink-0" type="checkbox" checked={nature.includes(a.actorId)} onChange={e=>{setAck(false);setNature(v=>e.target.checked?[...v,a.actorId]:v.filter(id=>id!==a.actorId));}}/>Confirmo devoção à natureza de {a.name}, se não registrada na ficha.</label>)}
    <label className="flex items-start gap-2"><input className="mt-1 shrink-0" type="checkbox" checked={ack} onChange={e=>setAck(e.target.checked)}/>Autorizo esta política pública e confirmo solo seco e plano. Não autorizo revelar fatos secretos de outras cenas.</label>
    <button type="button" className={button} disabled={!ack||disabled} onClick={()=>void send({type:"gm_set_sna_scene_facts",facts:{allowWolfPilot:true,terrain:"verified-dry-flat-ground",natureDevotionActorIds:nature}})}>Confirmar piloto de teste</button>
  </fieldset>}
  {!view.enabled&&!view.canEnable&&view.stage==="manual"&&<p role="status" className={status}>Cena fora do recorte de homologação. Use adjudicação manual.</p>}
  {view.stage==="ready"&&<p role="status" className={status}>Aguardando o druida escolher a preparação quando chegar seu turno.</p>}
  {view.stage==="placement"&&<p role="status" className={status}>Aguardando o dono selecionar uma célula válida.</p>}
  {view.canStep&&<button type="button" className={button} disabled={disabled} onClick={()=>void send({type:"sna_host_step"})}>Avançar etapa da invocação</button>}
  {view.canAbandon&&<><p className={status}>Abandonar a canalização não devolve a preparação já gasta.</p><button type="button" className={button} disabled={disabled} onClick={()=>void send({type:"sna_gm_abandon_cast"})}>Abandonar conjuração</button></>}
  {error&&<p role="alert">Operação indisponível. Recarregue a Mesa.</p>}
 </section>;
}
export function SnaOwnerPilotPanel({view,busy,onSend,onStarted}:Props&{view:SnaMesaOwnerPilotView;onStarted?:()=>void}){
 const [selected,setSelected]=useState(""),[sending,setSending]=useState(false),[error,setError]=useState(false);
 const cell=view.placements.find(p=>selected===p.x+","+p.y);
 async function send(command:GmSessionCommand){
  setSending(true);setError(false);
  try{const receipt=await onSend(command);if(receipt&&(command.type==="sna_cast_prepared"||command.type==="sna_complete_wolf"))onStarted?.();}catch{setError(true);}finally{setSending(false);}
 }
 const disabled=busy||sending;
 return <section className={box} aria-label="Invocar Aliado da Natureza I — homologação">
  <h3 className="font-semibold text-amber-200">Invocar Aliado da Natureza I · homologação</h3>
  {view.stage==="ready"&&<><p className={status}>1º círculo, preparação normal de druida. Gasta a preparação escolhida e uma rodada completa. O lobo só aparece na próxima âncora, após concentração e célula válidas.</p>
   {view.entries.map(e=><button type="button" key={e.preparedEntryId} className={button} disabled={disabled} onClick={()=>void send({type:"sna_cast_prepared",preparedEntryId:e.preparedEntryId})}>Tentar · Normal · 1º círculo · preparação {e.normalIndex}</button>)}</>}
  {view.stage==="casting"&&<p role="status" className={status}>Canalização em andamento. Encerre o turno quando permitido; a preparação já está gasta. Resolva as rolagens oficiais, se solicitadas.</p>}
  {view.stage==="placement"&&<>
   <label className="block space-y-1"><span>Escolha uma célula conhecida e válida</span>
    <select className="min-h-10 w-full min-w-0 rounded-lg border border-[#69513b] bg-[#140f0c] px-2 text-sm" value={cell?selected:""} onChange={e=>setSelected(e.target.value)} disabled={disabled}>
      <option value="">Escolher...</option>
      {view.placements.map(p=><option key={p.x+","+p.y} value={p.x+","+p.y}>Coluna {p.x+1} · linha {p.y+1}</option>)}
    </select></label>
   <button type="button" className={button} disabled={!cell||disabled} onClick={()=>{if(cell)void send({type:"sna_complete_wolf",cell});}}>Confirmar posição do lobo</button>
   <p className={status}>A Mesa valida novamente a posição antes de colocar o lobo.</p>
  </>}
  {view.stage==="host-managed"&&<p role="status" className={status}>Aguardando a etapa de invocação sob controle do Mestre.</p>}
  {view.stage==="manual"&&<p role="status" className={status}>Conjuração indisponível para execução automática; consulte o Mestre.</p>}
  {error&&<p role="alert">Operação indisponível. Recarregue a Mesa.</p>}
 </section>;
}
