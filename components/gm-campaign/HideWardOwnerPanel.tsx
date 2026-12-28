"use client";
import { useState } from "react";
import type { GmSessionCommand, PlayerSessionSnapshot } from "@/lib/game/gm-campaign/types";

export function HideWardOwnerPanel({ view, busy, onSend }: {
  view: NonNullable<PlayerSessionSnapshot["hideWardPilot"]>;
  busy: boolean;
  onSend: (command: GmSessionCommand) => Promise<unknown>;
}) {
  const [sending,setSending]=useState(false);
  if(!view.entries.length)return null;
  return <section aria-label="Piloto de Esconder-se dos Mortos-Vivos" className="rounded-lg border border-cyan-700/60 p-3 text-xs text-cyan-100">
    <p className="font-semibold">Esconder-se dos Mortos-Vivos · piloto Mesa</p>
    <p>Somente em si · ação padrão · preparação normal de 1º círculo. O Mestre pode precisar adjudicar. Não protege de criaturas vivas.</p>
    {view.entries.map((e,index)=><button type="button" key={e.preparedEntryId} disabled={busy||sending} className="mt-2 block rounded border border-cyan-700 px-3 py-2" onClick={async()=>{
      setSending(true);try{await onSend({type:"hide_from_undead_cast_self",actorId:e.actorId,preparedEntryId:e.preparedEntryId});}finally{setSending(false);}
    }}>Tentar conjurar · preparação {index+1}</button>)}
  </section>;
}
