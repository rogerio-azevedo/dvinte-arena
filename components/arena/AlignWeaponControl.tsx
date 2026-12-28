"use client";
import {useState} from "react";
import type {CombatAction,Combatant,CombatState} from "@/lib/rules/types";
import {ALIGN_WEAPON_LABELS,alignWeaponInstance,type WeaponAlignment} from "@/lib/rules/spells/align-weapon-runtime";
export function AlignWeaponControl({combat,actor,legal,disabled,onAction,hostLabel="Piloto de treino"}:{
  combat:CombatState;actor:Combatant;legal:readonly CombatAction[];disabled:boolean;onAction:(action:CombatAction)=>void;hostLabel?:string;
}){
  const [weapon,setWeapon]=useState("");
  const [slot,setSlot]=useState("");
  const [pole,setPole]=useState<WeaponAlignment|"">("");
  const entries=combat.alignWeaponLocalEligibleEntries?.[actor.id];
  if(!combat.alignWeaponPilot||!combat.alignWeaponLocalRunId||!entries?.length)return null;
  const item=alignWeaponInstance(actor,actor.attacks.find(a=>a.id===actor.weaponItemId));
  const choices=legal.filter(a=>a.type==="cast"&&a.spellId==="align-weapon"&&a.actorId===actor.id&&a.targetWeaponInstanceId===item?.instanceId);
  const effect=actor.activeEffects?.find(e=>e.alignedWeapon?.instanceId===item?.instanceId&&e.alignedWeapon);
  const selected=choices.find(a=>a.preparedEntryId===slot&&a.targetWeaponInstanceId===weapon&&a.weaponAlignment===pole);
  return <div data-testid="align-weapon-control" className="rounded-xl border border-cyan-400/45 bg-cyan-950/90 px-3 py-2 text-xs text-cyan-100 shadow-lg">
    <div className="font-semibold text-sm">Alinhar Arma · {hostLabel}</div>
    <p className="text-cyan-200">Clérigo 2 · ação padrão · só RD de tendência</p>
    {effect?.alignedWeapon ? <p role="status">{ALIGN_WEAPON_LABELS[effect.alignedWeapon.alignment]} · {effect.remainingRounds} rodadas restantes</p> : !choices.length ? <p role="status">Sem preparo ou arma elegível neste turno.</p> : <div className="grid gap-1.5 pt-1">
      <label>Arma empunhada<select aria-label="Arma empunhada" value={weapon} onChange={e=>{setWeapon(e.target.value);setSlot("");setPole("");}} disabled={disabled}
        className="ml-1 rounded border border-cyan-500/50 bg-cyan-950 px-1 py-1">
        <option value="">Selecione a arma</option>
        {item?.instanceId&&<option value={item.instanceId}>{item.namePt}</option>}
      </select></label>
      <label>Preparo Normal<select aria-label="Preparo Normal" value={slot} onChange={e=>{setSlot(e.target.value);setPole("");}} disabled={disabled||!weapon}
        className="ml-1 rounded border border-cyan-500/50 bg-cyan-950 px-1 py-1">
        <option value="">Selecione o espaço</option>
        {entries.map((id,i)=>choices.some(a=>a.preparedEntryId===id)?<option key={id} value={id}>Clérigo C2 · Normal {Number(id.match(/^prep:cleric:2:(\d+):/)?.[1]??i)+1}</option>:null)}
      </select></label>
      <label>Tendência<select aria-label="Tendência da arma" value={pole} onChange={e=>setPole(e.target.value as WeaponAlignment|"")} disabled={disabled||!slot}
        className="ml-1 rounded border border-cyan-500/50 bg-cyan-950 px-1 py-1">
        <option value="">Selecione a tendência</option>
        {[...new Set(choices.filter(a=>a.preparedEntryId===slot).map(a=>a.weaponAlignment!))].map(p=><option key={p} value={p}>{ALIGN_WEAPON_LABELS[p]}</option>)}
      </select></label>
      <button type="button" disabled={!selected||disabled} onClick={()=>{if(selected&&!disabled)onAction(selected);}}
        className="rounded border border-cyan-300/50 px-2 py-1 font-semibold hover:bg-cyan-700/60 disabled:opacity-45">Conjurar Alinhar Arma</button>
    </div>}
  </div>;
}
