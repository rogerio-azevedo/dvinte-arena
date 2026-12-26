"use client";

import { useState } from "react";
import { combatantFromBuild } from "@/lib/game/build-character";
import { applyHeroVitalsToCombatant } from "@/lib/game/gm-campaign/engine";
import type { GmSessionCommand } from "@/lib/game/gm-campaign/types";
import type { CharacterBuild, CombatAction, HeroVitals } from "@/lib/rules/types";
import { getSpell } from "@/lib/rules/spells/catalog";
import { metamagicCost, validateDivineMetamagic, validateSceneBuffEntry } from "@/lib/rules/spells/metamagic";

export function SceneBuffPanel({build,vitals,targets,busy,onSend}:{
  build:CharacterBuild;
  vitals:HeroVitals;
  targets:readonly {id:string;name:string}[];
  busy:boolean;
  onSend:(command:GmSessionCommand)=>Promise<unknown>;
}) {
  const actor=combatantFromBuild(build,{x:0,y:0});
  applyHeroVitalsToCombatant(actor,vitals);
  const entries=(actor.preparedEntries??[]).filter(e=>!validateSceneBuffEntry(actor,e));
  const [entryId,setEntryId]=useState("");
  const [targetId,setTargetId]=useState(build.id);
  const [vestment,setVestment]=useState<"armor"|"shield">("armor");
  if (!actor.casterProgressions?.some(p=>p.caster==="divine"&&p.casting==="prepared")) return null;
  const selected=entries.find(e=>e.entryId===entryId)??entries[0];
  if (!selected) return <div className="rounded-xl border border-[#3a2a1c] p-2 text-xs text-[#b9a48a]">Pré-buffs: nenhum preparo divino homologado disponível.</div>;
  const spell=getSpell(selected.spellId);
  const target=spell.target==="self" ? build.id : targets.some(t=>t.id===targetId)?targetId:build.id;
  const feat=actor.divineMetamagicFeatId;
  const meta=feat==="persistent-spell"||feat==="extend-spell"?{featId:feat,paidWithDmm:true} as const:undefined;
  const reason=meta ? validateDivineMetamagic(actor,selected,meta) : undefined;
  function cast(metamagic?:CombatAction["metamagic"]) {
    if(busy)return;
    void onSend({type:"scene_cast_buff",heroId:build.id,targetHeroId:target,preparedEntryId:selected.entryId,
      ...(metamagic?{metamagic}:{}),
      ...(spell.id==="magic-vestment"?{magicVestmentTarget:vestment}:{}),
    });
  }
  return <section className="space-y-2 rounded-xl border border-emerald-700/50 bg-emerald-950/20 p-2.5 text-xs">
    <p className="font-semibold text-emerald-200">Pré-buffs · exploração</p>
    <p className="text-[11px] text-[#d6c3a9]">Conjuração imediata em cena tática, gasta o preparo e 6 s de jogo. O motor confirma alcance e efeito.</p>
    <label className="block">Preparo
      <select aria-label="Preparo de pré-buff" className="w-full rounded border border-[#3a2a1c] bg-[#140f0c] p-1.5" value={selected.entryId} onChange={e=>setEntryId(e.target.value)} disabled={busy}>
        {entries.map((e,i)=><option key={e.entryId} value={e.entryId}>{getSpell(e.spellId).name} · {e.circle}º · #{i+1}{e.preparedMetamagic ? (e.preparedMetamagic.featId==="persistent-spell"?" · Persistente":" · Estendida"):""}</option>)}
      </select>
    </label>
    <label className="block">Alvo
      <select aria-label="Alvo de pré-buff" className="w-full rounded border border-[#3a2a1c] bg-[#140f0c] p-1.5" value={target} onChange={e=>setTargetId(e.target.value)} disabled={busy||spell.target==="self"}>
        {targets.filter(t=>spell.target!=="self"||t.id===build.id).map(t=><option key={t.id} value={t.id}>{t.name}{t.id===build.id?" (eu)":""}</option>)}
      </select>
    </label>
    {spell.id==="magic-vestment"&&<label className="block">Vestimenta
      <select aria-label="Alvo de Vestimenta Mágica" value={vestment} onChange={e=>setVestment(e.target.value==="shield"?"shield":"armor")} disabled={busy} className="w-full rounded border border-[#3a2a1c] bg-[#140f0c] p-1.5">
        <option value="armor">Armadura/roupa</option><option value="shield">Escudo</option>
      </select>
    </label>}
    <button type="button" disabled={busy} onClick={()=>cast()} className="w-full rounded-lg border border-emerald-600 bg-emerald-900/40 p-2 font-semibold text-emerald-100 disabled:opacity-50">
      Conjurar{selected.preparedMetamagic?(selected.preparedMetamagic.featId==="persistent-spell"?" · Persistente":" · Estendida"):" normal"}
    </button>
    {meta&&!selected.preparedMetamagic&&<>
      <p>Expulsões restantes: {actor.turnUndeadRemaining??0}/{actor.turnUndeadMax??0}</p>
      <button type="button" disabled={busy||Boolean(reason)} onClick={()=>cast(meta)} className="w-full rounded-lg border border-[#d4a054]/60 bg-[#2a2012] p-2 font-semibold text-[#f0c36a] disabled:opacity-50">
        {meta.featId==="persistent-spell"?"Persistir (24h)":"Estender (×2)"} · {metamagicCost(meta.featId)} expulsões
      </button>
      {reason&&<p className="text-[11px] text-[#b9a48a]">{reason}</p>}
    </>}
  </section>;
}
