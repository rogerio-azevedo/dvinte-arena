"use client";
import {useState} from "react";
import {distanceFeet} from "@/lib/rules/grid";
import type {GmSessionCommand} from "@/lib/game/gm-campaign/types";
import type {SnaMesaGmPilotView,SnaMesaOwnerPilotView} from "@/lib/game/gm-campaign/sna-pilot-contract";
type Props={busy:boolean;onSend:(command:GmSessionCommand)=>Promise<unknown>};
const box="min-w-0 space-y-3 rounded-xl border border-amber-800/70 bg-[#221812] p-3 text-sm text-[#f3e6d0]";
const button="min-h-10 w-full min-w-0 break-words rounded-lg border border-amber-700 bg-amber-950/40 px-3 py-2 text-sm font-semibold text-amber-200 disabled:opacity-50";
const subtleButton="min-h-8 rounded-lg border border-[#69513b] bg-[#140f0c] px-2.5 py-1 text-xs text-[#f3e6d0] disabled:opacity-50";
const selectClass="min-h-10 w-full min-w-0 rounded-lg border border-[#69513b] bg-[#140f0c] px-2 text-sm";
const status="text-sm leading-relaxed text-[#d6c3a9]";
const countLabel=(count:"one"|"d3"|"d4+1")=>count==="one"?"1 criatura":count==="d3"?"1d3 criaturas":"1d4+1 criaturas";
const cellKey=(p:{x:number;y:number})=>`${p.x},${p.y}`;

/** The server emits these DTOs exclusively in a test runner. This component
 * cannot enable the pilot, supply auth, or bypass server feature flags. */
export function SnaGmPilotPanel({view,busy,onSend}:Props&{view:SnaMesaGmPilotView}){
 const [ack,setAck]=useState(false),[expanded,setExpanded]=useState(false),[nature,setNature]=useState<string[]>([]),[sending,setSending]=useState(false),[error,setError]=useState(false);
 async function send(command:GmSessionCommand){
  setSending(true);setError(false);
  try{await onSend(command);}catch{setError(true);}finally{setSending(false);}
 }
 const disabled=busy||sending;
 const title=view.expandedEnabled?"Invocações temporárias (SNA / SM) · homologação":"Invocar Aliado da Natureza I · homologação";
 return <section className={box} aria-label="Invocação temporária — homologação da Mesa">
  <h3 className="font-semibold text-amber-200">{title}</h3>
  <p className={status}>
   {view.expandedEnabled
    ?"Invocar Aliado da Natureza e Invocar Criaturas (1 rodada completa, subturnos próprios na âncora do conjurador, sem XP/saque). Exclusivo deste piloto opt-in."
    :"Um lobo, 1 rodada completa de conjuração, ações próprias na âncora de iniciativa do druida. Exclusivo deste piloto de teste; não altera Arena ou História."}
  </p>
  {view.activeSummary&&<p role="status" className={status}>
   Ativa: {view.activeSummary.spellNamePt} · {view.activeSummary.optionLabelPt} ({countLabel(view.activeSummary.countMode)}{view.activeSummary.activeCount>0?` · ${view.activeSummary.activeCount} em campo`:""}).
  </p>}
  {view.stage==="finished"&&<p role="status">Invocação concluída. A preparação gasta não foi devolvida.</p>}
  {view.enabled&&<button type="button" className={button} disabled={disabled} onClick={()=>void send({type:"gm_set_sna_scene_facts",facts:{allowWolfPilot:false}})}>Desativar novas invocações</button>}
  {!view.enabled&&view.canEnable&&<fieldset disabled={disabled} className="space-y-3">
    <legend className="font-semibold">Adjudicação do Mestre</legend>
    <p className={status}>O modo exige mapa público, plano, iluminado, solo seco, sem névoa ou outros segredos, e temporizadores de dados e AoO desligados. A cena permanece nessa política durante a invocação.</p>
    {view.natureCandidates.map(a=><label key={a.actorId} className="flex items-start gap-2 break-words"><input className="mt-1 shrink-0" type="checkbox" checked={nature.includes(a.actorId)} onChange={e=>{setAck(false);setNature(v=>e.target.checked?[...v,a.actorId]:v.filter(id=>id!==a.actorId));}}/>Confirmo devoção à natureza de {a.name}, se não registrada na ficha.</label>)}
    {view.expandedAvailable&&<label className="flex items-start gap-2 break-words"><input className="mt-1 shrink-0" type="checkbox" checked={expanded} onChange={e=>{setAck(false);setExpanded(e.target.checked);}}/>Autorizar seleção ampliada (Invocar Aliado da Natureza / Invocar Criaturas, inclui 1d3/1d4+1 e modelos celestial/infernal).</label>}
    <label className="flex items-start gap-2"><input className="mt-1 shrink-0" type="checkbox" checked={ack} onChange={e=>setAck(e.target.checked)}/>Autorizo esta política pública e confirmo solo seco e plano. Não autorizo revelar fatos secretos de outras cenas.</label>
    <button type="button" className={button} disabled={!ack||disabled} onClick={()=>void send({type:"gm_set_sna_scene_facts",facts:{allowWolfPilot:true,terrain:"verified-dry-flat-ground",natureDevotionActorIds:nature,...(expanded?{allowExpandedSummons:true}:{})}})}>Confirmar piloto de teste</button>
  </fieldset>}
  {!view.enabled&&!view.canEnable&&view.stage==="manual"&&<p role="status" className={status}>Cena fora do recorte de homologação. Use adjudicação manual.</p>}
  {view.stage==="ready"&&<p role="status" className={status}>Aguardando o conjurador escolher a magia e a criatura quando chegar seu turno.</p>}
  {view.stage==="placement"&&<p role="status" className={status}>Aguardando o dono concluir a rolagem/seleção de posição válida.</p>}
  {view.canStep&&<button type="button" className={button} disabled={disabled} onClick={()=>void send({type:"sna_host_step"})}>Avançar etapa da invocação</button>}
  {view.canAbandon&&<><p className={status}>Abandonar a canalização não devolve a preparação já gasta.</p><button type="button" className={button} disabled={disabled} onClick={()=>void send({type:"sna_gm_abandon_cast"})}>Abandonar conjuração</button></>}
  {error&&<p role="alert">Operação indisponível. Recarregue a Mesa.</p>}
 </section>;
}

export function SnaOwnerPilotPanel({view,busy,onSend,onStarted}:Props&{view:SnaMesaOwnerPilotView;onStarted?:()=>void}){
 const [selected,setSelected]=useState(""),[selectedMulti,setSelectedMulti]=useState<string[]>([]),[pendingMultiCell,setPendingMultiCell]=useState("");
 const [sourceKey,setSourceKey]=useState(""),[optionSpec,setOptionSpec]=useState("");
 const [sending,setSending]=useState(false),[error,setError]=useState(false);

 const validCellMap=new Map(view.placements.map(p=>[cellKey(p),p]));
 const singleCell=validCellMap.get(selected);
 const requiredPlacements=view.activeCast?.requiredPlacements??1;
 const isMultiPlacement=requiredPlacements>1;
 const activeMultiCells=selectedMulti.map(k=>validCellMap.get(k)).filter((p):p is {x:number;y:number}=>Boolean(p));
 const multiCandidateCells=view.placements.filter(p=>!selectedMulti.includes(cellKey(p))&&activeMultiCells.every(chosen=>distanceFeet(chosen,p)<=30));

 const activeSource=view.sources?.find(s=>s.sourceKey===sourceKey);
 const activeOption=activeSource?.options.find(o=>`${o.optionTier}:${o.optionKey}`===optionSpec);

 async function send(command:GmSessionCommand){
  setSending(true);setError(false);
  try{
   const receipt=await onSend(command);
   const isCountRoll=command.type==="sna_complete_wolf"&&command.rollCount===true;
   if(receipt&&(command.type==="sna_cast_prepared"||(command.type==="sna_complete_wolf"&&!isCountRoll)))onStarted?.();
  }catch{setError(true);}finally{setSending(false);}
 }
 const disabled=busy||sending;
 const title=view.expandedEnabled?"Invocações temporárias (SNA / SM) · homologação":"Invocar Aliado da Natureza I · homologação";
 return <section className={box} aria-label="Invocação temporária — homologação">
  <h3 className="font-semibold text-amber-200">{title}</h3>
  {view.stage==="ready"&&!view.expandedEnabled&&<><p className={status}>1º círculo, preparação normal de druida. Gasta a preparação escolhida e uma rodada completa. O lobo só aparece na próxima âncora, após concentração e célula válidas.</p>
   {view.entries.map(e=><button type="button" key={e.preparedEntryId} className={button} disabled={disabled} onClick={()=>void send({type:"sna_cast_prepared",preparedEntryId:e.preparedEntryId})}>Tentar · Normal · 1º círculo · preparação {e.normalIndex}</button>)}</>}

  {view.stage==="ready"&&view.expandedEnabled&&<div className="space-y-2.5">
   <p className={status}>Escolha a fonte legal e a criatura oficial (1 rodada completa). A quantidade de 1d3/1d4+1 só é rolada pelo servidor após a conjuração terminar.</p>
   <label className="block space-y-1"><span>Fonte de conjuração</span>
    <select aria-label="Fonte de conjuração" className={selectClass} value={activeSource?sourceKey:""} onChange={e=>{setSourceKey(e.target.value);setOptionSpec("");}} disabled={disabled}>
     <option value="">Escolher fonte...</option>
     {(view.sources??[]).map(s=><option key={s.sourceKey} value={s.sourceKey}>{s.labelPt}</option>)}
    </select></label>
   {activeSource&&<label className="block space-y-1"><span>Criatura da lista oficial</span>
    <select aria-label="Criatura da lista oficial" className={selectClass} value={activeOption?optionSpec:""} onChange={e=>setOptionSpec(e.target.value)} disabled={disabled}>
     <option value="">Escolher criatura...</option>
     {activeSource.options.map(o=><option key={`${o.optionTier}:${o.optionKey}`} value={`${o.optionTier}:${o.optionKey}`}>{o.labelPt} ({countLabel(o.count)} · lista {o.optionTier}º)</option>)}
    </select></label>}
   <button type="button" className={button} disabled={!activeSource||!activeOption||disabled} onClick={()=>{
    if(!activeSource||!activeOption)return;
    void send({
     type:"sna_cast_prepared",
     spellId:activeSource.spellId,
     optionKey:activeOption.optionKey,
     optionTier:activeOption.optionTier,
     ...(activeSource.mode==="spontaneous-slot"?{spontaneousCircle:activeSource.spontaneousCircle}:{preparedEntryId:activeSource.preparedEntryId}),
     ...(activeSource.mode==="druid-sna-conversion"?{spontaneousConversion:"druid-sna" as const}:{}),
    });
   }}>Iniciar conjuração (1 rodada completa)</button>
  </div>}

  {view.stage==="casting"&&<p role="status" className={status}>
   Canalização em andamento{view.activeCast?` (${view.activeCast.spellNamePt} · ${view.activeCast.optionLabelPt})`:""}. Encerre o turno quando permitido; a preparação/espaço já está gasto. Resolva as rolagens oficiais, se solicitadas.
  </p>}

  {view.stage==="placement"&&view.activeCast?.needsCountRoll&&<>
   <p className={status}>Canalização concluída ({view.activeCast.spellNamePt} · {view.activeCast.optionLabelPt}). O servidor rola a quantidade oficial ({countLabel(view.activeCast.count)}) antes do posicionamento.</p>
   <button type="button" className={button} disabled={disabled} onClick={()=>void send({type:"sna_complete_wolf",rollCount:true})}>Concluir conjuração e rolar quantidade</button>
  </>}

  {view.stage==="placement"&&!view.activeCast?.needsCountRoll&&!isMultiPlacement&&<>
   <label className="block space-y-1"><span>Escolha uma célula conhecida e válida</span>
    <select className={selectClass} value={singleCell?selected:""} onChange={e=>setSelected(e.target.value)} disabled={disabled}>
      <option value="">Escolher...</option>
      {view.placements.map(p=><option key={cellKey(p)} value={cellKey(p)}>Coluna {p.x+1} · linha {p.y+1}</option>)}
    </select></label>
   <button type="button" className={button} disabled={!singleCell||disabled} onClick={()=>{if(singleCell)void send({type:"sna_complete_wolf",cell:singleCell});}}>
    {view.expandedEnabled?"Confirmar posição da invocação":"Confirmar posição do lobo"}
   </button>
   <p className={status}>A Mesa valida novamente a posição antes de colocar a criatura.</p>
  </>}

  {view.stage==="placement"&&!view.activeCast?.needsCountRoll&&isMultiPlacement&&<div className="space-y-2">
   <p className={status}>Escolha exatamente {requiredPlacements} células distintas (todas a até 9 m / 30 pés entre si) para {view.activeCast?.optionLabelPt??"as invocações"} ({activeMultiCells.length}/{requiredPlacements}).</p>
   {activeMultiCells.length>0&&<div className="flex flex-wrap gap-1.5">
    {activeMultiCells.map(p=><button key={cellKey(p)} type="button" className={subtleButton} disabled={disabled} onClick={()=>setSelectedMulti(prev=>prev.filter(k=>k!==cellKey(p)))}>Col {p.x+1}·Lin {p.y+1} ×</button>)}
   </div>}
   {activeMultiCells.length<requiredPlacements&&<div className="flex gap-2">
    <select aria-label="Adicionar célula válida" className={selectClass} value={multiCandidateCells.some(p=>cellKey(p)===pendingMultiCell)?pendingMultiCell:""} onChange={e=>setPendingMultiCell(e.target.value)} disabled={disabled}>
     <option value="">Escolher célula...</option>
     {multiCandidateCells.map(p=><option key={cellKey(p)} value={cellKey(p)}>Coluna {p.x+1} · linha {p.y+1}</option>)}
    </select>
    <button type="button" className={subtleButton} disabled={!pendingMultiCell||disabled} onClick={()=>{
     if(!pendingMultiCell||!multiCandidateCells.some(p=>cellKey(p)===pendingMultiCell))return;
     setSelectedMulti(prev=>[...prev,pendingMultiCell]);setPendingMultiCell("");
    }}>Adicionar</button>
   </div>}
   <button type="button" className={button} disabled={activeMultiCells.length!==requiredPlacements||disabled} onClick={()=>{
    if(activeMultiCells.length===requiredPlacements)void send({type:"sna_complete_wolf",cells:activeMultiCells});
   }}>Confirmar posições das invocações</button>
   <p className={status}>A Mesa valida novamente alcance, linha de efeito, ocupação e separação máxima de 9 m.</p>
  </div>}

  {view.stage==="host-managed"&&<p role="status" className={status}>Aguardando a etapa de invocação sob controle do Mestre.</p>}
  {view.stage==="manual"&&!view.canDismiss&&<p role="status" className={status}>Conjuração indisponível para execução automática; consulte o Mestre.</p>}
  {view.canDismiss&&<div className="space-y-1.5 border-t border-amber-800/50 pt-2">
   <p className={status}>Dispensa (D): gasta sua ação padrão para encerrar a invocação ativa sem devolver o espaço.</p>
   <button type="button" className={button} disabled={disabled} onClick={()=>void send({type:"sna_complete_wolf",dismiss:true})}>Dispensar invocação (ação padrão)</button>
  </div>}
  {error&&<p role="alert">Operação indisponível. Recarregue a Mesa.</p>}
 </section>;
}
