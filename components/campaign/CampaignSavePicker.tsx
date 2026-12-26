"use client";

import { useCallback, useEffect, useState, useSyncExternalStore, type FormEvent } from "react";
import { CampaignClient } from "./CampaignClient";
import { STORY_SHELL, StoryModeHeader } from "./StoryModeHeader";
import { createCampaignStore, type CampaignStore } from "@/lib/campaign/storage";
import { createCampaignSlot, deleteCampaignSlot, listCampaignSlots, type CampaignSlot } from "@/lib/campaign/slots";
import { DIFFICULTIES } from "@/lib/campaign/adaptive";
import { getCampaignChapter } from "@/lib/campaign/valdoria";

export function CampaignSavePicker() {
  const [slots, setSlots] = useState<CampaignSlot[]>();
  const [active, setActive] = useState<{slot: CampaignSlot; store: CampaignStore}>();
  const [name, setName] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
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
      setCreateOpen(false);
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

  return <main className={STORY_SHELL}>
    <StoryModeHeader mode="solo" />
    {error && <p role="alert" className="rounded-xl border border-[#d4a054]/30 p-3">{error}</p>}
    <section aria-labelledby="solo-saves-title" className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="solo-saves-title" className="text-xl font-semibold">Minhas aventuras solo</h2>
          <p className="mt-1 text-sm text-[#b9a48a]">Salvas neste navegador · um jogador controla todos os heróis.</p>
        </div>
        <button type="button" aria-expanded={createOpen} aria-controls="new-solo-adventure" onClick={() => setCreateOpen(open => !open)} className="w-full rounded-xl bg-[#c45c26] px-4 py-3 text-center font-semibold text-white hover:bg-[#d46b2c] sm:w-auto">＋ Nova aventura solo</button>
      </div>
      {createOpen && <form id="new-solo-adventure" onSubmit={create} className="flex flex-col gap-3 rounded-xl border border-[#d4a054]/30 bg-[#221812] p-4 sm:flex-row sm:items-end">
        <label className="min-w-0 flex-1 text-sm">Nome da aventura
          <input required maxLength={80} value={name} onChange={e=>setName(e.target.value)} placeholder="Ex.: Guardiões de Valdória" className="mt-1 block w-full rounded-lg border border-[#d4a054]/30 bg-[#140f0c] px-3 py-2"/>
        </label>
        <button disabled={!slots || !name.trim()} className="rounded-lg bg-[#c45c26] px-4 py-2.5 font-semibold text-white disabled:opacity-50">Começar aventura</button>
        <button type="button" onClick={() => setCreateOpen(false)} className="rounded-lg border border-[#d4a054]/30 px-4 py-2.5 text-[#d4a054]">Cancelar</button>
      </form>}
      {!slots ? <p role="status" className="rounded-xl border border-[#d4a054]/25 p-5 text-[#b9a48a]">Carregando aventuras…</p> : slots.length === 0 ?
        <div className="rounded-xl border border-dashed border-[#d4a054]/30 p-6 text-center">
          <h3 className="font-semibold">Nenhuma aventura solo ainda</h3>
          <p className="mt-1 text-sm text-[#b9a48a]">Comece uma nova aventura para encontrar seu grupo em Valdória.</p>
        </div> :
        <div className="overflow-hidden rounded-xl border border-[#d4a054]/25 bg-[#1a120e]">
          <div aria-hidden="true" className="hidden border-b border-[#d4a054]/20 bg-[#251b14] px-4 py-3 text-xs font-semibold uppercase tracking-wide text-[#b9a48a] lg:grid lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)_minmax(0,1.35fr)_minmax(0,.85fr)_9.75rem] lg:gap-4">
            <span>Aventura</span><span>Progresso</span><span>Grupo</span><span>Atualizado</span><span className="text-right">Ações</span>
          </div>
          <ul aria-label="Lista de aventuras solo" className="divide-y divide-[#d4a054]/20">{slots.map(slot => {
            const save = slot.snapshot.save;
            const chapter = getCampaignChapter(save.activeChapterId);
            const difficulty = DIFFICULTIES.find(d=>d.id===save.settings?.difficulty)?.label ?? "Aventureiro (legado)";
            const date = new Date(save.updatedAt);
            return <li key={slot.key} className="grid min-w-0 gap-2 px-4 py-4 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)_minmax(0,1.35fr)_minmax(0,.85fr)_9.75rem] lg:items-center lg:gap-4">
              <div className="min-w-0">
                <h3 className="break-words font-semibold">{slot.name}</h3>
                <p className="mt-1 break-words text-xs text-[#b9a48a]">Cap. {chapter?.number ?? 1} · {chapter?.title}</p>
                {slot.snapshot.warning && <p className="mt-1 text-xs text-[#e08a7a]">{slot.snapshot.warning}</p>}
              </div>
              <div className="min-w-0 text-sm">
                <p className="text-[#e2b576]">{difficulty}</p>
                <p className="text-xs text-[#b9a48a]">{save.completedChapterIds.length} capítulo(s) concluído(s)</p>
              </div>
              <p className="min-w-0 break-words text-xs leading-relaxed text-[#b9a48a]">{save.party.map(h=>h.name+" (nv "+h.level+")").join(" · ") || "Grupo a definir"}</p>
              <p className="text-xs text-[#b9a48a]"><span className="lg:hidden">Atualizado: </span>{Number.isFinite(date.getTime()) ? date.toLocaleString("pt-BR") : "Data indisponível"}</p>
              <div className="flex min-w-0 items-center gap-2 lg:justify-end">
                <button type="button" onClick={()=>open(slot)} aria-label={`Continuar ${slot.name}`} className="min-h-11 flex-1 rounded-lg bg-[#c45c26] px-4 py-2 text-sm font-semibold text-white hover:bg-[#d46b2c] lg:flex-none">Continuar</button>
                <button type="button" onClick={()=>remove(slot)} aria-label={`Excluir partida ${slot.name}`} title={`Excluir partida ${slot.name}`} className="flex size-11 shrink-0 items-center justify-center rounded-lg border border-[#d4a054]/25 text-[#e08a7a] hover:border-[#e08a7a] hover:bg-[#e08a7a]/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e08a7a]">
                  <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18M8 6V3h8v3M19 6l-1 15H6L5 6M10 10v7M14 10v7"/></svg>
                </button>
              </div>
            </li>;
          })}</ul>
        </div>}
    </section>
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
