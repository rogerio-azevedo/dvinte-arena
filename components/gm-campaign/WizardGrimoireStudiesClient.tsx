"use client";

import {useCallback,useEffect,useState} from "react";
import Link from "next/link";
import {gmFetch} from "./client-api";

export interface WizardStudiesOverview {
 campaignId:string;
 campaignTitle:string;
 viewerRole:"gm"|"player";
 flags:{
  gmCampaignEnabled:boolean;
  downtimeEnabled:boolean;
  downtimeTasksEnabled:boolean;
  reconciliationEnabled:boolean;
  inscriptionEnabled:boolean;
 };
 openSessions:Array<{sessionId:string;title:string;phase:string;revision:number;clockSeconds:number|null}>;
 campaignClock:{clockRevision:number;totalGameSeconds:number;anchoredSessionId:string|null}|null;
 openWindow:{
  windowId:string;
  clockMode:"session"|"campaign";
  sessionId:string|null;
  windowRevision:number;
  startGameSeconds:number;
  cursorGameSeconds:number;
  budgetSeconds:number;
  tasks:Array<{
   taskId:string;
   heroId:string;
   spellId:string;
   status:string;
   studySeconds:number;
   writingSeconds:number;
   studyPassed:boolean|null;
   destinationBookInstanceId:string;
   sourceInstanceId:string;
  }>;
 }|null;
 pendingDowntimeQuotes:Array<{
  quoteId:string;
  confirmationKey:string;
  kind:string;
  windowId:string;
  clockMode:"session"|"campaign";
  expiresAt:string;
  requiredOwnerCount:number;
  partyAdvanceSeconds?:number;
  beforeGameSeconds?:number;
  afterGameSeconds?:number;
  budgetSeconds?:number|null;
  canExecute?:boolean;
  taskSummary?:{spellId:string;sourceInstanceId:string;destinationBookInstanceId:string}|null;
  ownRoles:Array<"gm-time"|"owner-time">;
 }>;
 wizardHeroes:Array<{heroId:string;name:string;ownerUserId:string;hasActiveHold:boolean}>;
 selectedHero:{
  heroId:string;
  name:string;
  ownerUserId:string;
  revision:number;
  goldCp:number;
  spellcraftRanks:number;
  wizardSpecialtySchool:string|null;
  wizardProhibitedSchools:string[];
  legacySpellbook:string[];
  activeHoldId:string|null;
  reconciled:boolean;
  ledgerRevision:number|null;
  volumes:Array<{
   bookInstanceId:string;
   bookItemId:"spellbook-wizards-blank"|"blessed-book";
   capacityPages:number;
   usedPages:number;
   entries:Array<{spellId:string;circle:number;firstPage:number;pageCount:number;provenanceKind:string}>;
  }>;
  identifiedBooks:Array<{instanceId:string;itemId:string;capacityPages:number;inkCostCpPerPage:number}>;
  identifiedScrolls:Array<{instanceId:string;itemId:string;labelPt:string}>;
  pendingReconciliations?:Array<{
   reconciliationId:string;confirmationKey:string;canExecute:boolean;expiresAt:string;
   layout:{books:Array<{bookInstanceId:string;entries:Array<{spellId:string;firstPage:number}>}>};
   ownRoles:Array<"owner-book"|"gm-book">;
  }>;
  evidence:Array<{
   id:string;taskId?:string|null;windowId?:string|null;kind:"decipher"|"study-check";method:string;spellId:string;wizardCircle:number;
   sourceInstanceId:string;dc:number;skillRank:number;totalResult:number|null;passed:boolean;campaignDay:number;createdAt:string;
  }>;
  pendingInscriptions:Array<{
   inscriptionId:string;confirmationKey:string;status:string;windowId:string;taskId:string;
   spellId:string;wizardCircle:number;pageCount:number;destinationBookItemId:string;
   firstPage:number;lastPage:number;inkCostCp:number;usesBlessedBook:boolean;
   ownRoles:Array<"owner-inscribe"|"gm-inscribe">;expiresAt:string;
  }>;
 }|null;
}

function formatGameDurationPt(seconds:number):string{
 const days=Math.floor(seconds/86400);
 const remAfterDays=seconds%86400;
 const hours=Math.floor(remAfterDays/3600);
 const mins=Math.floor((remAfterDays%3600)/60);
 const parts:string[]=[];
 if(days>0)parts.push(`${days}d`);
 if(hours>0)parts.push(`${hours}h`);
 if(mins>0||parts.length===0)parts.push(`${mins}min`);
 return parts.join(" ");
}

function formatGoldPt(cp:number):string{
 const gp=Math.floor(cp/100);
 const rem=cp%100;
 return rem===0?`${gp.toLocaleString("pt-BR")} PO`:`${gp.toLocaleString("pt-BR")} PO ${rem} PC`;
}

const TASK_STATUS_LABEL:Record<string,string>={
 studying:"Estudando (24h)",
 "awaiting-study-check":"Aguardando teste de Identificar Mágica",
 studied:"Estudo aprovado (pronto p/ escrita)",
 writing:"Escrevendo no grimório (24h)",
 "ready-to-inscribe":"Pronto para inscrição atômica",
 inscribed:"Inscrito no grimório",
 interrupted:"Interrompido",
 failed:"Falhou no estudo (pergaminho preservado)",
 cancelled:"Cancelado",
};

export function WizardGrimoireStudiesClient({campaignId}:{campaignId:string}){
 const [data,setData]=useState<WizardStudiesOverview|null>(null);
 const [heroId,setHeroId]=useState<string>("");
 const [loading,setLoading]=useState<boolean>(true);
 const [busy,setBusy]=useState<boolean>(false);
 const [error,setError]=useState<string|null>(null);
 const [notice,setNotice]=useState<string|null>(null);

 // Form controls for preview, decipher, study check, and downtime
 const [selectedScrollId,setSelectedScrollId]=useState<string>("");
 const [selectedBookId,setSelectedBookId]=useState<string>("");
 const [targetSpellId,setTargetSpellId]=useState<string>("");
 const [decipherMethod,setDecipherMethod]=useState<"read-magic"|"spellcraft-take10"|"spellcraft-adjudicated-roll">("read-magic");
 const [environmentSafe,setEnvironmentSafe]=useState(false);
 const [studyMethod,setStudyMethod]=useState<"spellcraft-take10"|"spellcraft-adjudicated-roll">("spellcraft-take10");
 const [d20Roll,setD20Roll]=useState<string>("12");
 const [budgetDays,setBudgetDays]=useState<string>("3");
 const [advanceHours,setAdvanceHours]=useState<string>("24");
 const [previewResult,setPreviewResult]=useState<Record<string,unknown>|null>(null);
 const [legacyLayout,setLegacyLayout]=useState<Record<string,{bookInstanceId:string;firstPage:string}>>({});


 const applyOverview=useCallback((res:WizardStudiesOverview)=>{
  setData(res);
  if(res.selectedHero){
   setHeroId(res.selectedHero.heroId);
   setSelectedBookId(prev=>res.selectedHero?.identifiedBooks.some(b=>b.instanceId===prev)?prev:res.selectedHero?.identifiedBooks[0]?.instanceId||"");
   setSelectedScrollId(prev=>res.selectedHero?.identifiedScrolls.some(b=>b.instanceId===prev)?prev:res.selectedHero?.identifiedScrolls[0]?.instanceId||"");
  }
 },[]);

 const load=useCallback(async(nextHeroId?:string)=>{
  setLoading(true);setError(null);
  try{
   const q=nextHeroId?`?heroId=${encodeURIComponent(nextHeroId)}`:"";
   const res=await gmFetch<WizardStudiesOverview>(`/api/mesa/${encodeURIComponent(campaignId)}/grimorio-estudos${q}`);
   applyOverview(res);
  }catch(err){
   setError(err instanceof Error?err.message:"Não foi possível carregar os estudos do grimório.");
  }finally{
   setLoading(false);
  }
 },[campaignId,applyOverview]);

 useEffect(()=>{
  let cancelled=false;
  void gmFetch<WizardStudiesOverview>(`/api/mesa/${encodeURIComponent(campaignId)}/grimorio-estudos`)
   .then(res=>{if(!cancelled){applyOverview(res);setError(null);}})
   .catch(err=>{if(!cancelled){setError(err instanceof Error?err.message:"Não foi possível carregar os estudos do grimório.");}})
   .finally(()=>{if(!cancelled)setLoading(false);});
  return ()=>{cancelled=true;};
 },[campaignId,applyOverview]);

 async function postAction(payload:Record<string,unknown>,successMessage:string){
  setBusy(true);setError(null);setNotice(null);
  try{
   const result=await gmFetch<Record<string,unknown>>(`/api/mesa/${encodeURIComponent(campaignId)}/grimorio-estudos`,{
    method:"POST",json:payload,
   });
   setNotice(successMessage);
   await load(heroId||undefined);
   return result;
  }catch(err){
   setError(err instanceof Error?err.message:"Ação indisponível; consulte o Mestre.");
   return null;
  }finally{
   setBusy(false);
  }
 }

 if(loading&&!data){
  return <div className="mx-auto max-w-5xl p-6 text-sm text-[#b9a48a]">Carregando volumes físicos, downtime e estudos...</div>;
 }

 if(!data){
  return (
   <div className="mx-auto max-w-3xl p-6">
    <div className="rounded-xl border border-red-800/60 bg-red-950/30 p-4 text-sm text-red-200">{error??"Painel indisponível."}</div>
   </div>
  );
 }

 const anyPilotEnabled=data.flags.downtimeEnabled||data.flags.reconciliationEnabled||data.flags.inscriptionEnabled;
 const hero=data.selectedHero;
 const activeScene=data.openSessions.find(s=>s.phase==="scene")??null;
 const decipherEvidence=hero?.evidence.find(ev=>ev.kind==="decipher"&&ev.passed&&ev.sourceInstanceId===selectedScrollId&&ev.spellId===targetSpellId.trim());
 const proposeTask=(command:Record<string,unknown>,label:string)=>void postAction({action:"downtime_prepare",sessionId:data.openWindow?.sessionId??null,command},label);


 return (
  <main className="mx-auto max-w-5xl space-y-6 p-4 text-[#f5ead6] sm:p-6">
   <header className="flex flex-col gap-3 rounded-2xl border border-[#5a4228]/70 bg-[#17110b] p-5 sm:flex-row sm:items-center sm:justify-between">
    <div>
     <p className="text-xs uppercase tracking-widest text-[#d4a054]">Mesa GM · SRD 3.5 · Grimório Físico &amp; Estudos</p>
     <h1 className="mt-1 text-xl font-semibold text-[#f8ecd4]">{data.campaignTitle}</h1>
     <p className="mt-1 text-xs text-[#b9a48a]">
      Papel atual: <span className="font-medium text-[#f0c36a]">{data.viewerRole==="gm"?"Mestre":"Jogador"}</span>
      {" · "}Ficha global preservada e isolada.
     </p>
    </div>
    <div className="flex flex-wrap items-center gap-2">
     {data.wizardHeroes.length>1&&(
      <select aria-label="Selecionar mago" value={heroId} onChange={e=>{const next=e.target.value;setHeroId(next);setLegacyLayout({});setPreviewResult(null);setTargetSpellId("");void load(next);}}
       className="rounded-lg border border-[#5a4228] bg-[#21180f] px-3 py-1.5 text-xs text-[#f5ead6]">
       {data.wizardHeroes.map(h=>(
        <option key={h.heroId} value={h.heroId}>{h.name}{h.hasActiveHold?" (reserva ativa)":""}</option>
       ))}
      </select>
     )}
     <Link href={`/mesa/${encodeURIComponent(campaignId)}`} className="rounded-lg border border-[#5a4228] px-3 py-1.5 text-xs text-[#e5cfb0] hover:bg-[#241a10]">
      Voltar à Mesa
     </Link>
    </div>
   </header>

   {!anyPilotEnabled&&(
    <section role="status" className="rounded-xl border border-amber-700/60 bg-amber-950/40 p-4 text-sm text-amber-200">
     <p className="font-semibold">Pilotos de grimório físico, downtime e inscrição estão desligados por padrão (fail-closed).</p>
     <p className="mt-1 text-xs text-amber-100/80">
      Nenhuma gravação automática é executada enquanto as flags de ambiente permanecerem desativadas. Acompanhe volumes, páginas e tempos manualmente com o Mestre.
     </p>
    </section>
   )}

   {error&&<div role="alert" className="rounded-xl border border-red-800/70 bg-red-950/40 p-3 text-sm text-red-200">{error}</div>}
   {notice&&<div role="status" className="rounded-xl border border-emerald-700/60 bg-emerald-950/40 p-3 text-sm text-emerald-200">{notice}</div>}

   {!hero?(
    <section className="rounded-xl border border-[#5a4228]/60 bg-[#17110b] p-5 text-sm text-[#c8b398]">
     Nenhum Mago preparado elegível encontrado para o seu acesso nesta campanha.
    </section>
   ):(
    <>
     {/* 1. Physical Spellbook Volumes & Pure Preview */}
     <section className="space-y-4 rounded-2xl border border-[#5a4228]/70 bg-[#17110b] p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
       <div>
        <h2 className="text-base font-semibold text-[#f0c36a]">1. Volumes Físicos &amp; Proveniência ({hero.name})</h2>
        <p className="text-xs text-[#b9a48a]">
         Saldo: <strong className="text-[#f5ead6]">{formatGoldPt(hero.goldCp)}</strong>
         {" · "}Identificar Mágica: <strong className="text-[#f5ead6]">{hero.spellcraftRanks} grad.</strong>
         {hero.wizardSpecialtySchool?` · Especialista em ${hero.wizardSpecialtySchool} (+2 aprender)`:""}
         {hero.activeHoldId?" · Reserva física ativa bloqueando alterações concorrentes":""}
        </p>
       </div>
       <span className={`rounded-full border px-2.5 py-0.5 text-xs ${hero.reconciled?"border-emerald-700/70 bg-emerald-950/50 text-emerald-200":"border-amber-700/70 bg-amber-950/50 text-amber-200"}`}>
        {hero.reconciled?`Reconciliado (rev. ${hero.ledgerRevision})`:"Reconciliação física pendente"}
       </span>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
       {hero.volumes.length>0?hero.volumes.map(v=>{
        const isBlessed=v.bookItemId==="blessed-book";
        const pct=Math.min(100,Math.round((v.usedPages/v.capacityPages)*100));
        return (
         <div key={v.bookInstanceId} className="rounded-xl border border-[#5a4228]/60 bg-[#1e160e] p-4">
          <div className="flex items-center justify-between gap-2">
           <span className="text-sm font-semibold text-[#f8ecd4]">{isBlessed?"Grimório Abençoado":"Livro de Magias Comum"}</span>
           <span className="text-xs text-[#d4a054]">{isBlessed?"0 PO/pág.":"100 PO/pág."}</span>
          </div>
          <p className="mt-1 text-xs text-[#b9a48a]">{v.usedPages} / {v.capacityPages} páginas ocupadas ({pct}%)</p>
          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[#2e2216]">
           <div className="h-full bg-[#d4a054]" style={{width:`${pct}%`}} />
          </div>
          <ul className="mt-3 space-y-1 text-xs text-[#e5cfb0]">
           {v.entries.length===0?<li className="text-[#8e7a62]">Volume vazio.</li>:v.entries.map(e=>(
            <li key={`${v.bookInstanceId}-${e.spellId}-${e.firstPage}`} className="flex justify-between gap-2">
             <span>{e.spellId} ({e.circle}º · {e.provenanceKind})</span>
             <span className="text-[#b9a48a]">pág. {e.firstPage}{e.pageCount>1?`–${e.firstPage+e.pageCount-1}`:""}</span>
            </li>
           ))}
          </ul>
         </div>
        );
       }):(
        <div className="rounded-xl border border-[#5a4228]/50 bg-[#1e160e] p-4 text-xs text-[#c8b398] md:col-span-2">
         Livros identificados no inventário: {hero.identifiedBooks.length}. Magias no repertório legado: {hero.legacySpellbook.length}.
         {data.flags.reconciliationEnabled?" Atestado conjunto (Dono + Mestre) necessário antes de iniciar inscrição.":" Reconciliação automática desativada por flag."}
        </div>
       )}
      </div>

      {data.flags.reconciliationEnabled&&!hero.reconciled&&hero.identifiedBooks.length>0&&(
       <div className="space-y-3 rounded-xl border border-[#5a4228]/50 bg-[#120d08] p-4 text-xs">
        <p>Informe somente a localização física já comprovada de cada magia. O Dono e o Mestre atestam; não há compra, aprendizagem nem débito nesta etapa. Encerre qualquer sessão aberta antes de reconciliar.</p>
        {hero.legacySpellbook.map((spellId)=>(
         <div key={spellId} className="grid gap-2 sm:grid-cols-3">
          <span>{spellId}</span>
          <select aria-label={`Livro de ${spellId}`} value={legacyLayout[spellId]?.bookInstanceId??""}
           onChange={e=>setLegacyLayout(prev=>({...prev,[spellId]:{bookInstanceId:e.target.value,firstPage:prev[spellId]?.firstPage??""}}))}
           className="min-w-0 rounded border border-[#5a4228] bg-[#1e160e] px-2 py-1">
           <option value="">Escolher livro comprovado</option>
           {hero.identifiedBooks.map((book,index)=><option key={book.instanceId} value={book.instanceId}>{book.itemId==="blessed-book"?"Abençoado":"Comum"} · Livro {index+1}</option>)}
          </select>
          <input aria-label={`Página inicial de ${spellId}`} value={legacyLayout[spellId]?.firstPage??""} type="number" min={1} max={1000}
           onChange={e=>setLegacyLayout(prev=>({...prev,[spellId]:{bookInstanceId:prev[spellId]?.bookInstanceId??"",firstPage:e.target.value}}))}
           className="min-w-0 rounded border border-[#5a4228] bg-[#1e160e] px-2 py-1"/>
         </div>
        ))}
        <button type="button" disabled={busy||data.openSessions.length>0||!hero.legacySpellbook.every(spell=>legacyLayout[spell]?.bookInstanceId&&Number.isInteger(Number(legacyLayout[spell]?.firstPage))&&Number(legacyLayout[spell]?.firstPage)>0)}
          onClick={()=>void postAction({action:"reconcile_prepare",heroId:hero.heroId,layout:{books:hero.identifiedBooks.map(b=>({bookInstanceId:b.instanceId,entries:hero.legacySpellbook.filter(spell=>legacyLayout[spell]?.bookInstanceId===b.instanceId).map(spellId=>({spellId,firstPage:Number(legacyLayout[spellId]?.firstPage)}))}))}},"Layout físico enviado para atestado do Dono e Mestre.")}
          className="rounded border border-[#d4a054]/70 bg-[#2a1e11] px-3 py-2 text-[#f0c36a] disabled:opacity-40">Propor reconciliação física</button>
        {(hero.pendingReconciliations??[]).map(q=>(
         <div key={q.reconciliationId} className="space-y-2 rounded border border-[#d4a054]/40 p-3">
          <p>Proposta de layout existente, sem custo ou aprendizagem:</p>
          <ul className="space-y-1">{q.layout.books.flatMap(b=>b.entries.map(e=><li key={`${b.bookInstanceId}-${e.spellId}`}>{e.spellId} · Livro {hero.identifiedBooks.findIndex(book=>book.instanceId===b.bookInstanceId)+1} · Página {e.firstPage}</li>))}</ul>
          <div className="flex flex-wrap gap-2">{q.ownRoles.map(role=><span key={role} className="flex flex-wrap gap-1">
           <button type="button" disabled={busy} onClick={()=>void postAction({action:"reconcile_approve",reconciliationId:q.reconciliationId,role,confirmationKey:q.confirmationKey,choice:"attest-existing"},"Atestado registrado.")} className="rounded border border-[#d4a054]/70 px-2 py-1 text-[#f0c36a] disabled:opacity-40">Atestar ({role==="gm-book"?"Mestre":"Dono"})</button>
           <button type="button" disabled={busy} onClick={()=>void postAction({action:"reconcile_approve",reconciliationId:q.reconciliationId,role,confirmationKey:q.confirmationKey,choice:"withdraw"},"Atestado retirado.")} className="rounded border border-zinc-600 px-2 py-1 disabled:opacity-40">Retirar atestado</button>
          </span>)}
          {q.canExecute&&<button type="button" disabled={busy} onClick={()=>void postAction({action:"reconcile_execute",reconciliationId:q.reconciliationId},"Reconciliação registrada.")} className="rounded border border-emerald-700 px-2 py-1 text-emerald-200 disabled:opacity-40">Concluir reconciliação</button>}</div>
         </div>
        ))}
       </div>
      )}
      {data.flags.reconciliationEnabled&&hero.reconciled&&hero.identifiedScrolls.length>0&&(
       <div className="space-y-3 rounded-xl border border-[#5a4228]/50 bg-[#120d08] p-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-[#d4a054]">Prévia física pura &amp; Decifração (somente pergaminhos identificados)</p>
        <div className="grid gap-2 sm:grid-cols-3">
         <select aria-label="Pergaminho identificado" value={selectedScrollId} onChange={e=>setSelectedScrollId(e.target.value)}
          className="rounded-lg border border-[#5a4228] bg-[#1e160e] px-2.5 py-1.5 text-xs">
          {hero.identifiedScrolls.map(s=><option key={s.instanceId} value={s.instanceId}>{s.labelPt}</option>)}
         </select>
         <select aria-label="Volume destino" value={selectedBookId} onChange={e=>setSelectedBookId(e.target.value)}
          className="rounded-lg border border-[#5a4228] bg-[#1e160e] px-2.5 py-1.5 text-xs">
          {hero.identifiedBooks.map(b=><option key={b.instanceId} value={b.instanceId}>{b.itemId==="blessed-book"?"Grimório Abençoado (0 PO)":"Livro Comum (100 PO/pág.)"}</option>)}
         </select>
         <input aria-label="ID da magia" placeholder="ex.: fireball" value={targetSpellId} onChange={e=>setTargetSpellId(e.target.value)}
          className="rounded-lg border border-[#5a4228] bg-[#1e160e] px-2.5 py-1.5 text-xs" />
        </div>
        <div className="flex flex-wrap items-center gap-2">
         <button type="button" disabled={busy||!selectedScrollId||!selectedBookId||!targetSpellId}
          onClick={async()=>{
           const r=await postAction({
            action:"preview_inscription",heroId:hero.heroId,sourceInstanceId:selectedScrollId,
            destinationBookInstanceId:selectedBookId,spellId:targetSpellId.trim(),allowOpenSession:Boolean(activeScene),
           },"Prévia física calculada (sem consumo ou débito).");
           if(r)setPreviewResult(r);
          }}
          className="rounded-lg border border-[#d4a054]/70 bg-[#2a1e11] px-3 py-1.5 text-xs font-medium text-[#f0c36a] disabled:opacity-40">
          Simular páginas e tinta
         </button>
         {data.flags.inscriptionEnabled&&(
          <>
           <select aria-label="Método de decifração" value={decipherMethod} onChange={e=>setDecipherMethod(e.target.value as typeof decipherMethod)}
            className="rounded-lg border border-[#5a4228] bg-[#1e160e] px-2.5 py-1.5 text-xs">
            <option value="read-magic">Ler Magia (registro de uso já realizado)</option>
            <option value="spellcraft-take10">Identificar Mágica — Tomar 10</option>
            {data.viewerRole==="gm"&&<option value="spellcraft-adjudicated-roll">Rolagem adjudicada pelo Mestre (d20)</option>}
           </select>
           {decipherMethod==="spellcraft-adjudicated-roll"&&(
            <input aria-label="d20 decifração" type="number" min={1} max={20} value={d20Roll} onChange={e=>setD20Roll(e.target.value)}
             className="w-16 rounded-lg border border-[#5a4228] bg-[#1e160e] px-2 py-1.5 text-xs" />
           )}
           {decipherMethod==="spellcraft-take10"&&<label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={environmentSafe} onChange={e=>setEnvironmentSafe(e.target.checked)}/> Ambiente seguro sem distrações</label>}
           <button type="button" disabled={busy||!selectedScrollId||!selectedBookId||!targetSpellId||(decipherMethod==="spellcraft-take10"&&!environmentSafe)}
            onClick={()=>void postAction({
             action:"decipher_record",heroId:hero.heroId,
             input:{
              sourceInstanceId:selectedScrollId,destinationBookInstanceId:selectedBookId,spellId:targetSpellId.trim(),
              method:decipherMethod,environmentSafe,
              ...(decipherMethod==="spellcraft-adjudicated-roll"?{d20Roll:Number(d20Roll)}:{}),
             },
            },"Evidência de decifração registrada.")}
            className="rounded-lg border border-sky-700/70 bg-sky-950/50 px-3 py-1.5 text-xs font-medium text-sky-200 disabled:opacity-40">
            Registrar decifração (CD 20+círculo)
           </button>
           {data.openWindow&&decipherEvidence&&!hero.activeHoldId&&<button type="button" disabled={busy||!selectedBookId}
             onClick={()=>proposeTask({kind:"begin-study",taskId:crypto.randomUUID(),heroId:hero.heroId,sourceInstanceId:selectedScrollId,destinationBookInstanceId:selectedBookId,spellId:targetSpellId.trim(),decipherReceiptId:decipherEvidence.id},"Estudo proposto: aguarda Dono e Mestre; 24h de estudo + 24h de escrita.")} className="rounded border border-[#d4a054]/70 px-3 py-1.5 text-[#f0c36a] disabled:opacity-40">
             Propor estudo (24h)
           </button>}

          </>
         )}
        </div>
        {previewResult&&(
         <pre className="overflow-x-auto rounded-lg bg-[#0d0905] p-3 text-[11px] text-[#e5cfb0]">{JSON.stringify(previewResult,null,2)}</pre>
        )}
       </div>
      )}
     </section>
    </>)}

     {/* 2. Downtime Window & Monotonic Campaign Clock */}
     <section className="space-y-4 rounded-2xl border border-[#5a4228]/70 bg-[#17110b] p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
       <div>
        <h2 className="text-base font-semibold text-[#f0c36a]">2. Downtime Autorizado &amp; Relógio Monotônico</h2>
        <p className="text-xs text-[#b9a48a]">
         Sem descanso longo · sem recuperação automática de PV, espaços ou recursos diários.
         {data.campaignClock?` Relógio da campanha: ${formatGameDurationPt(data.campaignClock.totalGameSeconds)} (rev. ${data.campaignClock.clockRevision}).`:""}
        </p>
       </div>
       {data.openWindow&&(
        <span className="rounded-full border border-sky-700/60 bg-sky-950/50 px-2.5 py-0.5 text-xs text-sky-200">
         Janela aberta ({data.openWindow.clockMode==="campaign"?"Relógio de campanha":"Sessão"}) · {formatGameDurationPt(data.openWindow.cursorGameSeconds-data.openWindow.startGameSeconds)} / {formatGameDurationPt(data.openWindow.budgetSeconds)}
        </span>
       )}
      </div>

      {data.flags.downtimeEnabled&&!data.openWindow&&(
       <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#5a4228]/50 bg-[#120d08] p-3 text-xs">
        <label className="text-[#c8b398]">Orçamento (dias):
         <input aria-label="Orçamento em dias" type="number" min={1} max={7} value={budgetDays} onChange={e=>setBudgetDays(e.target.value)}
          className="ml-2 w-16 rounded border border-[#5a4228] bg-[#1e160e] px-2 py-1" />
        </label>
        <button type="button" disabled={busy}
         onClick={()=>void postAction({
          action:"downtime_prepare",
          sessionId:activeScene?.sessionId??null,
          command:{kind:"open",budgetSeconds:Math.max(1,Number(budgetDays))*86400,...(data.flags.downtimeTasksEnabled?{clockMode:"campaign"}:{})},
         },"Proposta de abertura de downtime criada — aguarda aprovação do Mestre e dos donos.")}
         className="rounded-lg border border-[#d4a054]/70 bg-[#2a1e11] px-3 py-1.5 font-medium text-[#f0c36a] disabled:opacity-40">
         Propor abertura de janela
        </button>
       </div>
      )}

      {data.flags.downtimeEnabled&&data.openWindow&&(
       <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#5a4228]/50 bg-[#120d08] p-3 text-xs">
         <label className="text-[#c8b398]">Avançar (horas):
          <input aria-label="Horas para avançar" type="number" min={1} max={168} value={advanceHours} onChange={e=>setAdvanceHours(e.target.value)}
           className="ml-2 w-16 rounded border border-[#5a4228] bg-[#1e160e] px-2 py-1" />
         </label>
         <button type="button" disabled={busy}
          onClick={()=>void postAction({
           action:"downtime_prepare",sessionId:data.openWindow!.sessionId,
           command:{kind:"advance",seconds:Math.max(1,Number(advanceHours))*3600},
          },"Proposta de avanço de tempo criada (1 tick único para o grupo).")}
          className="rounded-lg border border-[#d4a054]/70 bg-[#2a1e11] px-3 py-1.5 font-medium text-[#f0c36a] disabled:opacity-40">
          Propor avanço
         </button>
         <button type="button" disabled={busy}
          onClick={()=>void postAction({
           action:"downtime_prepare",sessionId:data.openWindow!.sessionId,command:{kind:"close"},
          },"Proposta de encerramento de downtime criada.")}
          className="rounded-lg border border-zinc-600 bg-zinc-900 px-3 py-1.5 text-zinc-200 disabled:opacity-40">
          Propor encerramento
         </button>
        </div>

        {data.openWindow.tasks.length>0&&(
         <div className="space-y-2">
          {data.openWindow.tasks.map(t=>(
           <div key={t.taskId} className="rounded-xl border border-[#5a4228]/60 bg-[#1e160e] p-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
             <span className="font-semibold text-[#f8ecd4]">{t.spellId} · {TASK_STATUS_LABEL[t.status]??t.status}</span>
             <span className="text-[#b9a48a]">Estudo: {formatGameDurationPt(t.studySeconds)} / 1d · Escrita: {formatGameDurationPt(t.writingSeconds)} / 1d</span>
            </div>
            {data.flags.inscriptionEnabled&&t.status==="awaiting-study-check"&&t.heroId===hero?.heroId&&(
             <div className="mt-2 flex flex-wrap items-center gap-2">
              <select aria-label="Método do teste de estudo" value={studyMethod} onChange={e=>setStudyMethod(e.target.value as typeof studyMethod)}
               className="rounded border border-[#5a4228] bg-[#120d08] px-2 py-1">
               <option value="spellcraft-take10">Tomar 10 (ambiente seguro; Tomar 20 proibido)</option>
               {data.viewerRole==="gm"&&<option value="spellcraft-adjudicated-roll">Rolagem adjudicada pelo Mestre</option>}
              </select>
              {studyMethod==="spellcraft-adjudicated-roll"&&(
               <input aria-label="d20 estudo" type="number" min={1} max={20} value={d20Roll} onChange={e=>setD20Roll(e.target.value)}
                className="w-16 rounded border border-[#5a4228] bg-[#120d08] px-2 py-1" />
              )}
              {studyMethod==="spellcraft-take10"&&<label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={environmentSafe} onChange={e=>setEnvironmentSafe(e.target.checked)}/> Ambiente seguro sem distrações</label>}
              <button type="button" disabled={busy||(studyMethod==="spellcraft-take10"&&!environmentSafe)}
               onClick={()=>void postAction({
                action:"study_check_record",heroId:hero.heroId,
                input:{windowId:data.openWindow!.windowId,taskId:t.taskId,method:studyMethod,environmentSafe,...(studyMethod==="spellcraft-adjudicated-roll"?{d20Roll:Number(d20Roll)}:{})},
               },"Teste de Identificar Mágica (CD 15+círculo) registrado.")}
               className="rounded border border-sky-700/70 bg-sky-950/50 px-2.5 py-1 text-sky-200 disabled:opacity-40">
               Registrar teste de estudo
              </button>
             </div>
            )}
            {data.flags.inscriptionEnabled&&t.heroId===hero?.heroId&&(
             <div className="mt-2 flex flex-wrap gap-2">
              {t.status==="awaiting-study-check"&&hero.evidence.find(ev=>ev.kind==="study-check"&&ev.taskId===t.taskId&&ev.windowId===data.openWindow?.windowId)&&<button type="button" disabled={busy}
               onClick={()=>proposeTask({kind:"settle-study",taskId:t.taskId,studyReceiptId:hero.evidence.find(ev=>ev.kind==="study-check"&&ev.taskId===t.taskId&&ev.windowId===data.openWindow?.windowId)!.id},"Resultado de estudo proposto para aprovação.")}
               className="rounded border border-[#d4a054]/70 px-2 py-1 text-[#f0c36a] disabled:opacity-40">Liquidar teste de estudo</button>}
              {t.status==="studied"&&<button type="button" disabled={busy} onClick={()=>proposeTask({kind:"begin-writing",taskId:t.taskId},"Escrita de 24h proposta.")} className="rounded border border-[#d4a054]/70 px-2 py-1 text-[#f0c36a] disabled:opacity-40">Propor início da escrita (24h)</button>}
              {["studying","writing"].includes(t.status)&&<button type="button" disabled={busy} onClick={()=>proposeTask({kind:"interrupt",taskId:t.taskId},"Interrupção proposta para aprovação.")} className="rounded border border-zinc-600 px-2 py-1 disabled:opacity-40">Propor interrupção</button>}
              {t.status==="interrupted"&&<button type="button" disabled={busy} onClick={()=>proposeTask({kind:"resume",taskId:t.taskId},"Retomada proposta para aprovação.")} className="rounded border border-zinc-600 px-2 py-1 disabled:opacity-40">Propor retomada</button>}
              {!["failed","cancelled","inscribed"].includes(t.status)&&<button type="button" disabled={busy} onClick={()=>proposeTask({kind:"cancel-task",taskId:t.taskId},"Cancelamento proposto para aprovação.")} className="rounded border border-zinc-600 px-2 py-1 disabled:opacity-40">Propor cancelamento</button>}
             </div>
            )}
            {data.flags.inscriptionEnabled&&t.status==="ready-to-inscribe"&&t.heroId===hero?.heroId&&(
             <div className="mt-2">
              <button type="button" disabled={busy}
               onClick={()=>void postAction({
                action:"inscription_prepare",heroId:hero.heroId,windowId:data.openWindow!.windowId,taskId:t.taskId,
               },"Proposta final de inscrição física criada — aguarda dupla aprovação Dono + Mestre.")}
               className="rounded border border-emerald-700/70 bg-emerald-950/50 px-3 py-1 font-medium text-emerald-200 disabled:opacity-40">
               Preparar inscrição física atômica
              </button>
             </div>
            )}
           </div>
          ))}
         </div>
        )}
       </div>
      )}

      {data.pendingDowntimeQuotes.length>0&&(
       <div className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-[#d4a054]">Aprovações pendentes de downtime</p>
        {data.pendingDowntimeQuotes.map(q=>(
         <div key={q.quoteId} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#d4a054]/40 bg-[#1e160e] p-3 text-xs">
          <div className="space-y-1">
           <span>Comando: <strong>{q.kind}</strong> ({q.requiredOwnerCount} dono(s) + Mestre)</span>
           {q.partyAdvanceSeconds!==undefined&&<p>Avanço de tempo: {formatGameDurationPt(q.partyAdvanceSeconds)} · antes {formatGameDurationPt(q.beforeGameSeconds??0)} → depois {formatGameDurationPt(q.afterGameSeconds??0)}.</p>}
           {q.budgetSeconds!=null&&<p>Orçamento autorizado: {formatGameDurationPt(q.budgetSeconds)}.</p>}
           {q.taskSummary&&<p className="break-all">Estudar {q.taskSummary.spellId} (24h), fonte {q.taskSummary.sourceInstanceId}, livro {q.taskSummary.destinationBookInstanceId}.</p>}
          </div>
          <div className="flex flex-wrap gap-2">
           {q.ownRoles.map(role=>(
            <button key={role} type="button" disabled={busy}
             onClick={()=>void postAction({action:"downtime_approve",quoteId:q.quoteId,role,confirmationKey:q.confirmationKey,choice:"approve"},`Aprovação ${role} confirmada.`)}
             className="rounded border border-[#d4a054]/70 bg-[#2a1e11] px-2.5 py-1 text-[#f0c36a] disabled:opacity-40">
             Aprovar ({role==="gm-time"?"Mestre":"Dono"})
            </button>
           ))}
           {(q.canExecute??true)&&<button type="button" disabled={busy}
            onClick={()=>void postAction({action:"downtime_execute",quoteId:q.quoteId},"Comando de downtime executado atomicamente.")}
            className="rounded border border-emerald-700/70 bg-emerald-950/50 px-2.5 py-1 text-emerald-200 disabled:opacity-40">
            Executar
           </button>}
          </div>
         </div>
        ))}
       </div>
      )}
     </section>

     {/* 3. Pending Real Inscription Commits & Evidence Log */}
     {hero&&<section className="space-y-4 rounded-2xl border border-[#5a4228]/70 bg-[#17110b] p-5">
      <h2 className="text-base font-semibold text-[#f0c36a]">3. Inscrição Física Atômica &amp; Histórico Auditável (C2)</h2>
      {hero.pendingInscriptions.length>0?(
       <div className="space-y-3">
        {hero.pendingInscriptions.map(iq=>(
         <div key={iq.inscriptionId} className="space-y-2 rounded-xl border border-emerald-700/60 bg-emerald-950/20 p-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
           <span className="font-semibold text-emerald-100">
            Inscrição de {iq.spellId} ({iq.wizardCircle}º círculo) · págs. {iq.firstPage}–{iq.lastPage}
           </span>
           <span className="text-emerald-200">
            {iq.usesBlessedBook?"Grimório Abençoado — 0 PO":`Tinta: ${formatGoldPt(iq.inkCostCp)}`}
           </span>
          </div>
          <p className="text-[#c8b398]">
           Consome definitivamente o pergaminho fonte no commit · 24h estudo + 24h escrita comprovados · Dupla aprovação obrigatória (Dono + Mestre).
          </p>
          <div className="flex flex-wrap gap-2">
           {iq.ownRoles.map(role=>(
            <button key={role} type="button" disabled={busy}
             onClick={()=>void postAction({action:"inscription_approve",inscriptionId:iq.inscriptionId,role,confirmationKey:iq.confirmationKey,choice:"approve"},`Consentimento ${role} registrado.`)}
             className="rounded border border-[#d4a054]/70 bg-[#2a1e11] px-3 py-1.5 font-medium text-[#f0c36a] disabled:opacity-40">
             Confirmar ({role==="gm-inscribe"?"Mestre":"Dono da ficha"})
            </button>
           ))}
           <button type="button" disabled={busy}
            onClick={()=>void postAction({action:"inscription_execute",inscriptionId:iq.inscriptionId},"Magia inscrita fisicamente no grimório com sucesso!")}
            className="rounded border border-emerald-600 bg-emerald-900/60 px-3 py-1.5 font-semibold text-emerald-100 disabled:opacity-40">
            Concluir inscrição atômica
           </button>
          </div>
         </div>
        ))}
       </div>
      ):(
       <p className="text-xs text-[#b9a48a]">Nenhuma inscrição física pendente de aprovação neste momento.</p>
      )}

      {hero.evidence.length>0&&(
       <div className="overflow-x-auto">
        <table className="w-full text-left text-xs text-[#d6c2a8]">
         <thead className="border-b border-[#5a4228]/60 text-[11px] uppercase text-[#b9a48a]">
          <tr>
           <th className="py-2 pr-3">Tipo</th>
           <th className="py-2 pr-3">Magia</th>
           <th className="py-2 pr-3">Método</th>
           <th className="py-2 pr-3">Resultado / CD</th>
           <th className="py-2">Dia</th>
          </tr>
         </thead>
         <tbody className="divide-y divide-[#5a4228]/30">
          {hero.evidence.map(ev=>(
           <tr key={ev.id}>
            <td className="py-1.5 pr-3">{ev.kind==="decipher"?"Decifração":"Estudo"}</td>
            <td className="py-1.5 pr-3">{ev.spellId} ({ev.wizardCircle}º)</td>
            <td className="py-1.5 pr-3">{ev.method}</td>
            <td className="py-1.5 pr-3">
             <span className={ev.passed?"text-emerald-300":"text-red-300"}>
              {ev.passed?"Sucesso":"Falha"}
             </span>
             {ev.totalResult!==null?` (${ev.totalResult} vs CD ${ev.dc})`:` (CD ${ev.dc})`}
            </td>
            <td className="py-1.5">Dia {ev.campaignDay}</td>
           </tr>
          ))}
         </tbody>
        </table>
       </div>
      )}
     </section>}
  </main>
 );
}
