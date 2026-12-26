"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, useSyncExternalStore, type FormEvent } from "react";
import { CampaignClient } from "./CampaignClient";
import { createCampaignStore, type CampaignStore } from "@/lib/campaign/storage";
import { createCampaignSlot, deleteCampaignSlot, listCampaignSlots, type CampaignSlot } from "@/lib/campaign/slots";
import { DIFFICULTIES } from "@/lib/campaign/adaptive";
import { getCampaignChapter } from "@/lib/campaign/valdoria";

export function CampaignSavePicker() {
  const [slots, setSlots] = useState<CampaignSlot[]>();
  const [active, setActive] = useState<{slot: CampaignSlot; store: CampaignStore}>();
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const refresh = useCallback(() => {
    try {
      const next = listCampaignSlots(window.localStorage);
      setSlots(next);
      setError("");
    }
    catch { setError("Não foi possível abrir os saves locais. Verifique o armazenamento do navegador."); }
  }, []);
  useEffect(() => {
    const timer = window.setTimeout(refresh, 0);
    window.addEventListener("storage", refresh);
    return () => { window.clearTimeout(timer); window.removeEventListener("storage", refresh); };
  }, [refresh]);

  useEffect(() => {
    if (!active) return;
    const onDeleted = (event: StorageEvent) => {
      if ((event.key === active.slot.key && event.newValue === null) || event.key === null) {
        try {
          if (window.localStorage.getItem(active.slot.key) !== null) return;
          setActive(undefined);
          setError("Esta partida foi excluída em outra aba.");
        } catch { /* Storage unavailable; keep the session open. */ }
      }
    };
    window.addEventListener("storage", onDeleted);
    return () => window.removeEventListener("storage", onDeleted);
  }, [active]);

  function open(slot: CampaignSlot) {
    setActive({slot, store:createCampaignStore(slot.key)});
    setError("");
  }
  function create(event: FormEvent) {
    event.preventDefault();
    try {
      open(createCampaignSlot(window.localStorage, name, crypto.randomUUID()));
      setName("");
    } catch { setError("Não foi possível criar a partida. Confira o nome e o espaço disponível."); }
  }
  function remove(slot: CampaignSlot) {
    if (!window.confirm(`Excluir a partida local "${slot.name}"? Todo o progresso desta partida será perdido. Esta ação não pode ser desfeita.`)) return;
    try {
      deleteCampaignSlot(window.localStorage, slot.key);
      refresh();
    } catch {
      setError("Não foi possível excluir esta partida. Verifique o armazenamento e tente novamente.");
    }
  }
  function leave() {
    if (active?.store.hasUnsavedChanges()) {
      active.store.retrySave();
      if (active.store.hasUnsavedChanges()) {
        setError("O progresso ainda não foi salvo. Libere espaço e tente voltar novamente.");
        return;
      }
    }
    setActive(undefined);
    refresh();
  }

  if (active) return <>
    {error && <p role="alert" className="fixed bottom-3 left-4 right-4 z-[100] rounded-xl bg-[#2a1210] p-3 text-sm text-[#f3d4ce]">{error}</p>}
    <ActiveCampaign key={active.slot.key} store={active.store} onSelectSave={leave}/>
  </>;

  return <main className="mx-auto max-w-5xl space-y-8 px-4 py-8 text-[#f3e6d0] sm:px-8">
    <nav className="flex flex-wrap gap-4 text-sm text-[#d4a054]"><Link href="/">← Início</Link></nav>
    <header className="rounded-3xl border border-[#d4a054]/30 bg-[#1a120e] p-6 sm:p-9">
      <p className="text-xs uppercase tracking-[.2em] text-[#d4a054]">Modo História · Valdória</p>
      <h1 className="mt-2 text-3xl font-semibold">Suas partidas</h1>
      <p className="mt-3 text-[#b9a48a]">Continue uma aventura salva ou comece uma nova. Cada partida tem seu próprio grupo, dificuldade e progresso.</p>
    </header>
    <section aria-label="Modo História cooperativo" className="grid gap-5 rounded-2xl border border-[#d4a054]/45 bg-[#221812] p-5 sm:grid-cols-[1fr_auto] sm:items-center sm:p-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-widest text-[#d4a054]">Online · 1 a 6 jogadores</p>
        <h2 className="mt-2 text-xl font-semibold text-[#f3e6d0]">Aventura cooperativa</h2>
        <p className="mt-2 text-sm leading-relaxed text-[#b9a48a]">Explore Valdória com seus amigos. Crie uma mesa privada, compartilhe o link de convite e retome a aventura salva no servidor. Suas partidas locais ficam separadas.</p>
      </div>
      <div className="grid gap-3 sm:min-w-[15rem]">
        <Link href="/lobby/campanhas?criar=1" className="rounded-xl bg-[#c45c26] px-4 py-3 text-center font-semibold text-white hover:bg-[#d46b2c] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d4a054]">Começar aventura cooperativa</Link>
        <Link href="/lobby/campanhas" className="rounded-xl border border-[#d4a054]/45 px-4 py-3 text-center font-semibold text-[#f3e6d0] hover:bg-[#35271d] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d4a054]">Minhas campanhas e convites →</Link>
      </div>
    </section>
    {error && <p role="alert" className="rounded-xl border border-[#d4a054]/30 p-3">{error}</p>}
    <section aria-label="Partidas locais" className="space-y-4">
      <h2 className="text-xl font-semibold text-[#d4a054]">Partidas locais</h2>
      <p className="text-sm text-[#b9a48a]">Salvas apenas neste navegador.</p>
      {!slots ? <p>Carregando partidas…</p> : slots.length === 0 ? <p>Nenhuma partida local ainda.</p> :
        <div className="grid gap-4 sm:grid-cols-2">{slots.map(slot => {
          const save = slot.snapshot.save;
          const chapter = getCampaignChapter(save.activeChapterId);
          const difficulty = DIFFICULTIES.find(d=>d.id===save.settings?.difficulty)?.label ?? "Aventureiro (legado)";
          const date = new Date(save.updatedAt);
          return <article key={slot.key} className="space-y-3 rounded-2xl border border-[#d4a054]/30 bg-[#221812] p-5">
            <div className="flex items-start justify-between gap-2">
              <h3 className="min-w-0 break-words text-lg font-semibold">{slot.name}</h3>
              <button type="button" onClick={()=>remove(slot)} aria-label={`Excluir partida ${slot.name}`} title={`Excluir partida ${slot.name}`} className="flex size-11 shrink-0 items-center justify-center rounded-lg border border-[#d4a054]/25 text-[#e08a7a] hover:border-[#e08a7a] hover:bg-[#e08a7a]/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e08a7a]">
                <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18M8 6V3h8v3M19 6l-1 15H6L5 6M10 10v7M14 10v7"/></svg>
              </button>
            </div>
            <p className="text-sm">Capítulo {chapter?.number ?? 1} · {chapter?.title}</p>
            <p className="text-sm text-[#d4a054]">{difficulty} · {save.completedChapterIds.length} capítulo(s) concluído(s)</p>
            <p className="break-words text-sm text-[#b9a48a]">{save.party.map(h=>h.name+" (nv "+h.level+")").join(" · ")}</p>
            <p className="text-xs text-[#b9a48a]">Atualizado: {Number.isFinite(date.getTime()) ? date.toLocaleString("pt-BR") : "data indisponível"}</p>
            {slot.snapshot.warning && <p className="text-xs text-[#e08a7a]">{slot.snapshot.warning}</p>}
            <button type="button" onClick={()=>open(slot)} className="w-full rounded-xl bg-[#c45c26] px-4 py-3 font-semibold text-white">Continuar {slot.name}</button>
          </article>;
        })}</div>}
    </section>
    <form onSubmit={create} className="space-y-4 rounded-2xl border border-[#d4a054]/30 bg-[#1a120e] p-5">
      <h2 className="text-xl text-[#d4a054]">Nova partida</h2>
      <label className="block text-sm">Nome da partida<input required maxLength={80} value={name} onChange={e=>setName(e.target.value)} placeholder="Ex.: Guardiões de Valdória" className="mt-2 block w-full rounded-lg border border-[#d4a054]/30 bg-[#140f0c] px-3 py-2"/></label>
      <button disabled={!slots || !name.trim()} className="rounded-xl bg-[#c45c26] px-5 py-3 font-semibold text-white disabled:opacity-50">Começar nova partida</button>
    </form>
  </main>;
}

function ActiveCampaign({store,onSelectSave}:{store:CampaignStore;onSelectSave:()=>void}) {
  const snapshot = useSyncExternalStore(store.subscribeCampaignStore, store.getClientCampaignSnapshot, store.getServerCampaignSnapshot);
  const pending = store.hasUnsavedChanges();
  useEffect(()=>{
    if (!pending) return;
    const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue="";};
    window.addEventListener("beforeunload",warn);
    return ()=>window.removeEventListener("beforeunload",warn);
  },[pending]);
  return <>
    {pending && <aside role="alert" className="fixed bottom-3 left-4 right-4 z-[100] rounded-xl bg-[#2a1210] p-3 text-sm text-[#f3d4ce]">{snapshot.warning} <button className="underline" onClick={()=>store.retrySave()}>Tentar salvar novamente</button></aside>}
    <CampaignClient store={store} onSelectSave={onSelectSave}/>
  </>;
}
