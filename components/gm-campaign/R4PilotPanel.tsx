"use client";
import {useState} from "react";
import type {GmSessionCommand,R4GmPilotView} from "@/lib/game/gm-campaign/types";
import {DIVINE_WORD_SPELL_IDS,type DivineWordSpellId} from "@/lib/rules/spells/r4-divine-words";
import {R4GmFactsInputSchema,type R4GmFactsInput} from "@/lib/rules/spells/r4-scene-facts";

type Props={busy:boolean;onSend:(command:GmSessionCommand)=>Promise<unknown>};
export type R4GmPanelView=R4GmPilotView&{
 preparedWordIds?:readonly DivineWordSpellId[];
 allowedWordIds?:readonly DivineWordSpellId[];
};
export type R4OwnerPilotEntry<TWord extends DivineWordSpellId=DivineWordSpellId>={
 actorId:string;preparedEntryId:string;spellId:TWord;domainRestricted:boolean;
};
export type R4OwnerPilotPanelView<TWord extends DivineWordSpellId=DivineWordSpellId>={
 entries:readonly R4OwnerPilotEntry<TWord>[];
 pending:boolean;
};
export type R4OwnerPilotCommand<TWord extends DivineWordSpellId=DivineWordSpellId>=
 |{type:"r4_cast_prepared";actorId:string;preparedEntryId:string;spellId:TWord}
 |{type:"r4_cancel_cast"};
const WORD_LABELS:Readonly<Record<DivineWordSpellId,string>>={
 dictum:"Dictum",
 "holy-word":"Palavra Sagrada",
 blasphemy:"Blasfêmia",
 "word-of-chaos":"Palavra do Caos",
};
type DraftActor={actorId:string;type:string;alignment:string;hd:string;home:string;extraplanar:string;hears:string;speaks:string;strength:string;subtypes:string;subtypesConfirmed:boolean;immunities:string[];reviewed:boolean};
const types=["aberration","animal","construct","dragon","elemental","fey","giant","humanoid","magical-beast","monstrous-humanoid","ooze","outsider","plant","undead","vermin"] as const;
const labels=["Aberração","Animal","Construto","Dragão","Elemental","Fada","Gigante","Humanoide","Besta mágica","Humanoide monstruoso","Limo","Extra-planar","Planta","Morto-vivo","Verme"];
const fields={
 immuneToSonic:"Som",immuneToDeafness:"Surdez",immuneToSlow:"Lentidão",immuneToBlindness:"Cegueira",immuneToDaze:"Pasmo",immuneToWeakened:"Fraqueza",immuneToStun:"Atordoamento",immuneToParalysis:"Paralisia",immuneToMindAffecting:"Efeitos mentais",immuneToConfusion:"Confusão",immuneToBanishment:"Banimento",immuneToInstantKill:"Morte instantânea",mindless:"Sem mente",sightless:"Sem visão",
} as const;
const control="w-full min-w-0 rounded-lg border border-[#69513b] bg-[#140f0c] px-2 py-2 text-sm text-[#f3e6d0]";
const button="w-full rounded-lg border border-amber-700 bg-amber-950/40 px-3 py-2 text-sm font-semibold text-amber-200 disabled:opacity-50";
const box="min-w-0 space-y-3 rounded-xl border border-amber-800/70 bg-[#221812] p-3 text-xs";
function Flag({label,value,change}:{label:string;value:string;change:(v:string)=>void}){
 return <label className="block space-y-1"><span>{label}</span><select className={control} value={value} onChange={e=>change(e.target.value)}><option value="">Não verificado</option><option value="yes">Sim</option><option value="no">Não</option></select></label>;
}
function makeActor(a:R4GmPilotView["actors"][number]):DraftActor{
 return {actorId:a.actorId,type:a.creatureType??"",alignment:a.alignment??"",hd:a.hitDiceCount===undefined?"":String(a.hitDiceCount),home:"",extraplanar:"",hears:"",speaks:"",strength:"",subtypes:"",subtypesConfirmed:false,immunities:[],reviewed:false};
}
function encode(plane:string,transitive:string,actors:DraftActor[],enable:boolean,publicConsent:boolean,selectedWords:readonly DivineWordSpellId[]):R4GmFactsInput|null{
 if(!plane.trim()||!transitive||actors.some(a=>!a.type||!a.alignment||!a.hd||!a.home.trim()||!a.extraplanar||!a.hears||!a.speaks||!a.strength||!a.subtypesConfirmed||!a.reviewed))return null;
 const canonicalWords=DIVINE_WORD_SPELL_IDS.filter(id=>selectedWords.includes(id));
 if(enable&&(!publicConsent||!canonicalWords.length))return null;
 const raw={currentPlaneId:plane.trim(),currentPlaneIsTransitive:transitive==="yes",allowWordPilot:enable,publicPilotEligibilityConsent:enable&&publicConsent,...(enable&&publicConsent?{allowedWordIds:canonicalWords}:{}),actors:actors.map(a=>({
 actorId:a.actorId,creatureType:a.type,alignment:a.alignment,hitDiceCount:Number(a.hd),homePlaneId:a.home.trim(),isExtraplanar:a.extraplanar==="yes",canHearNaturally:a.hears==="yes",canSpeakNaturally:a.speaks==="yes",
 subtypes:a.subtypes.split(",").map(s=>s.trim().toLowerCase()).filter(Boolean),
 intrinsicImmunities:{...Object.fromEntries(Object.keys(fields).map(k=>[k,a.immunities.includes(k)])),hasStrengthScore:a.strength==="yes"},
 }))};
 const parsed=R4GmFactsInputSchema.safeParse(raw);return parsed.success?parsed.data:null;
}
export function R4GmPilotPanel({view,revision,busy,onSend}:Props&{view:R4GmPanelView;revision:number}){
 // Parent keys this editor by encounter + exact revision: no stale draft submit.
 const defaultWords:DivineWordSpellId[]=view.preparedWordIds===undefined?["dictum"]:[];
 const [open,setOpen]=useState(false),[plane,setPlane]=useState(""),[transitive,setTransitive]=useState(""),[actors,setActors]=useState(()=>view.actors.map(makeActor)),[enable,setEnable]=useState(false),[publicConsent,setPublicConsent]=useState(false),[selectedWords,setSelectedWords]=useState<DivineWordSpellId[]>(defaultWords),[ack,setAck]=useState(false),[saving,setSaving]=useState(false);
 const update=(id:string,patch:Partial<DraftActor>)=>{setAck(false);setActors(rows=>rows.map(a=>a.actorId===id?{...a,...patch}:a));};
 const toggleWord=(wordId:DivineWordSpellId,checked:boolean)=>{
  setAck(false);
  setSelectedWords(prev=>checked?DIVINE_WORD_SPELL_IDS.filter(id=>id===wordId||prev.includes(id)):prev.filter(id=>id!==wordId));
 };
 const facts=encode(plane,transitive,actors,enable,publicConsent,selectedWords),disabled=busy||saving;
 async function submit(cmd:GmSessionCommand){setSaving(true);try{await onSend(cmd);}finally{setSaving(false);}}
 const availableWords=view.preparedWordIds?.length?view.preparedWordIds:DIVINE_WORD_SPELL_IDS;
 const confirmedWords=view.allowedWordIds?.length?view.allowedWordIds.map(id=>WORD_LABELS[id]).join(", "):undefined;
 return <section className={box} aria-label="Piloto GM de Palavras Divinas">
  <h3 className="font-semibold text-amber-200">Palavras Divinas · piloto da Mesa</h3>
  <p className="text-[#d6c3a9]">Dictum e família de Palavras Divinas: adjudicação expressa do Mestre, válida somente nesta revisão ({revision}). Não vale na Arena ou História.</p>
  {view.status==="pending"?<><p role="status">Conjuração em resolução. Aguarde os dados oficiais ou interrompa (slot já gasto).</p><button className={button} disabled={disabled} onClick={()=>void submit({type:"r4_cancel_cast"})}>Interromper conjuração</button></>:<>
  {view.status==="confirmed"&&<><p role="status" className="text-emerald-300">Fatos confirmados nesta revisão.{confirmedWords?` Autorizadas: ${confirmedWords}.`:""} A tentativa do jogador depende de sua preparação; o resultado permanece sob validação do Mestre e do motor.</p><button className={button} disabled={disabled} onClick={()=>void submit({type:"gm_disable_r4_pilot"})}>Desativar piloto agora</button></>}
  {!view.publicScene?<p role="status">Cena fora do recorte de homologação. Use adjudicação manual, sem alterar a névoa ou o mapa por causa deste piloto.</p>:<button type="button" className={button} aria-expanded={open} disabled={disabled} onClick={()=>setOpen(v=>!v)}>{open?"Fechar editor":"Adjudicar fatos da cena"}</button>}
  {open&&view.publicScene&&<fieldset disabled={disabled} className="space-y-3">
    <legend className="font-semibold">Somente fatos confirmados</legend>
    <p>Consulte a fonte ou adjudique cada fato. Se houver dúvida, não envie. Uma alteração da Mesa invalida esta revisão.</p>
    <label className="block space-y-1">Plano atual (identificador estável)<input className={control} value={plane} onChange={e=>{setPlane(e.target.value);setAck(false);}} maxLength={180}/></label>
    <Flag label="Plano transitivo?" value={transitive} change={v=>{setTransitive(v);setAck(false);}}/>
    {actors.map((a,i)=>{const canonical=view.actors[i]!;return <details className="rounded-lg border border-[#69513b] p-2" key={a.actorId}>
      <summary className="cursor-pointer break-words font-semibold">{canonical.name}</summary>
      <div className="space-y-2 pt-2">
      <label className="block space-y-1">Tipo de criatura<select className={control} value={a.type} disabled={!!canonical.creatureType} onChange={e=>update(a.actorId,{type:e.target.value})}><option value="">Não verificado</option>{types.map((t,j)=><option key={t} value={t}>{labels[j]}</option>)}</select></label>
      <label className="block space-y-1">Tendência<select className={control} value={a.alignment} disabled={!!canonical.alignment} onChange={e=>update(a.actorId,{alignment:e.target.value})}><option value="">Não verificada</option>{["LB","NB","CB","LN","N","CN","LM","NM","CM"].map(t=><option key={t}>{t}</option>)}</select></label>
      <label className="block space-y-1">Dados de vida<input className={control} type="number" min="0.1" step="any" value={a.hd} disabled={canonical.hitDiceCount!==undefined} onChange={e=>update(a.actorId,{hd:e.target.value})}/></label>
      <label className="block space-y-1">Plano natal<input className={control} maxLength={180} value={a.home} onChange={e=>update(a.actorId,{home:e.target.value})}/></label>
      <Flag label="Extraplanar aqui?" value={a.extraplanar} change={v=>update(a.actorId,{extraplanar:v})}/>
      <Flag label="Ouve naturalmente?" value={a.hears} change={v=>update(a.actorId,{hears:v})}/>
      <Flag label="Fala naturalmente?" value={a.speaks} change={v=>update(a.actorId,{speaks:v})}/>
      <Flag label="Possui atributo Força?" value={a.strength} change={v=>update(a.actorId,{strength:v})}/>
      <label className="block space-y-1">Subtipos (separados por vírgula)<input className={control} value={a.subtypes} onChange={e=>update(a.actorId,{subtypes:e.target.value,subtypesConfirmed:false})}/></label>
      <label className="flex gap-2"><input type="checkbox" checked={a.subtypesConfirmed} onChange={e=>update(a.actorId,{subtypesConfirmed:e.target.checked})}/>Confirmei a lista de subtipos, inclusive se vazia.</label>
      <fieldset className="space-y-1"><legend>Imunidades e características intrínsecas (marque as presentes)</legend>{Object.entries(fields).map(([k,label])=><label className="flex items-center gap-2 py-1" key={k}><input type="checkbox" checked={a.immunities.includes(k)} onChange={e=>update(a.actorId,{immunities:e.target.checked?[...a.immunities,k]:a.immunities.filter(v=>v!==k),reviewed:false})}/>{label}</label>)}</fieldset>
      <label className="flex gap-2"><input type="checkbox" checked={a.reviewed} onChange={e=>update(a.actorId,{reviewed:e.target.checked})}/>Verifiquei todos os itens acima; os desmarcados não se aplicam.</label>
      </div></details>;})}
    <label className="flex gap-2"><input type="checkbox" checked={enable} onChange={e=>{setEnable(e.target.checked);setPublicConsent(false);setAck(false);}}/>Habilitar piloto de Palavras Divinas nesta revisão (somente condições suportadas; demais efeitos permanecem manuais).</label>
    {enable&&<fieldset className="space-y-1 rounded-lg border border-[#69513b] p-2">
      <legend className="font-semibold">Palavras autorizadas nesta revisão (opt-in explícito)</legend>
      {availableWords.map(wordId=><label className="flex items-center gap-2 py-0.5" key={wordId}><input type="checkbox" checked={selectedWords.includes(wordId)} onChange={e=>toggleWord(wordId,e.target.checked)}/>{WORD_LABELS[wordId]}</label>)}
    </fieldset>}
    {enable&&<label className="flex gap-2"><input type="checkbox" checked={publicConsent} onChange={e=>{setPublicConsent(e.target.checked);setAck(false);}}/>Autorizo a elegibilidade pública do piloto nesta cena: o proprietário poderá tentar as palavras autorizadas e receber uma recusa genérica se os fatos privados impedirem a execução. Não há divulgação de fatos individuais nem promessa de resultado.</label>}
    <label className="flex gap-2"><input type="checkbox" checked={ack} onChange={e=>setAck(e.target.checked)}/>Como Mestre, confirmo os fatos da cena e de todas as criaturas.</label>
    <button className={button} type="button" disabled={!facts||!ack||enable&&(!publicConsent||!selectedWords.length)||disabled} onClick={()=>{if(facts)void submit({type:"gm_set_r4_scene_facts",facts});}}>Confirmar adjudicação</button>
  </fieldset>}
  </>}
 </section>;
}
export function R4OwnerPilotPanel<TWord extends DivineWordSpellId="dictum">({view,busy,onSend,onStarted}:{
 view:R4OwnerPilotPanelView<TWord>;busy:boolean;onSend:(command:R4OwnerPilotCommand<TWord>)=>Promise<unknown>;onStarted?:()=>void;
}){
 const [sending,setSending]=useState(false);
 async function submit(command:R4OwnerPilotCommand<TWord>){setSending(true);try{const result=await onSend(command);if(result&&command.type==="r4_cast_prepared")onStarted?.();}finally{setSending(false);}}
 const perSpellCount=new Map<DivineWordSpellId,number>();
 return <section className={box} aria-label="Palavras Divinas — piloto da Mesa">
  <h3 className="font-semibold text-amber-200">Palavras Divinas · piloto da Mesa</h3>
  {view.pending?<><p role="status">Conjuração pendente. Resolva os dados oficiais; interromper não devolve o slot.</p><button className={button} disabled={busy||sending} onClick={()=>void submit({type:"r4_cancel_cast"})}>Interromper conjuração</button></>:view.entries.length?<><p>7º círculo · se aprovada pelo motor, usa ação padrão e uma preparação. O Mestre pode precisar adjudicar; a resolução pode exigir dados.</p>{view.entries.map(e=>{const n=(perSpellCount.get(e.spellId)??0)+1;perSpellCount.set(e.spellId,n);return <button key={e.preparedEntryId} className={button} disabled={busy||sending} onClick={()=>void submit({type:"r4_cast_prepared",actorId:e.actorId,preparedEntryId:e.preparedEntryId,spellId:e.spellId})}>Tentar {WORD_LABELS[e.spellId]} · {e.domainRestricted?"Domínio":"Normal"} · preparação {n}</button>;})}</>:<p role="status">Conjuração indisponível para execução automática; consulte o Mestre.</p>}
 </section>;
}
