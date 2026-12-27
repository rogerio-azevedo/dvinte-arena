"use client";

import { useState } from "react";
import { combatantFromBuild } from "@/lib/game/build-character";
import { applyHeroVitalsToCombatant } from "@/lib/game/gm-campaign/engine";
import type { GmSessionCommand } from "@/lib/game/gm-campaign/types";
import type { CharacterBuild, CombatAction, EnergyProtectionType, HeroVitals } from "@/lib/rules/types";
import { getSpell } from "@/lib/rules/spells/catalog";
import { metamagicCost, validateDivineMetamagic, validateSceneBuffEntry } from "@/lib/rules/spells/metamagic";
import { spellMandatoryResourceBlockReason } from "@/lib/rules/spells/runtime-contract";
import {
  ENERGY_PROTECTION_LABEL_PT,
  ENERGY_PROTECTION_TYPES,
  listEligibleManufacturedWeapons,
  listEligibleNaturalWeapons,
  spellImmunityMaxCount,
} from "@/lib/rules/spells/p1a-rules";

const COMMON_IMMUNITY_SPELLS: readonly { id: string; label: string }[] = [
  { id: "magic-missile", label: "Mísseis Mágicos (1º)" },
  { id: "burning-hands", label: "Mãos Flamejantes (1º)" },
  { id: "inflict-light-wounds", label: "Infligir Ferimentos Leves (1º)" },
  { id: "cause-fear", label: "Causar Medo (1º)" },
  { id: "scorching-ray", label: "Raio Ardente (2º)" },
  { id: "hold-person", label: "Imobilizar Pessoa (2º/3º)" },
  { id: "sound-burst", label: "Explosão Sonora (2º)" },
  { id: "fireball", label: "Bola de Fogo (3º)" },
  { id: "lightning-bolt", label: "Relâmpago (3º)" },
  { id: "slow", label: "Lentidão (3º)" },
  { id: "fear", label: "Medo (4º)" },
  { id: "inflict-critical-wounds", label: "Infligir Ferimentos Críticos (4º)" },
];

const COMMON_GREATER_IMMUNITY_SPELLS: readonly { id: string; label: string }[] = [
  ...COMMON_IMMUNITY_SPELLS,
  { id: "flame-strike", label: "Coluna de Chamas (5º)" },
  { id: "cone-of-cold", label: "Cone Glacial (5º)" },
  { id: "hold-monster", label: "Imobilizar Monstro (5º)" },
  { id: "harm", label: "Doença Plena (6º)" },
  { id: "chain-lightning", label: "Relâmpago em Cadeia (6º)" },
  { id: "polar-ray", label: "Raio Polar (8º)" },
  { id: "horrid-wilting", label: "Murchar Horrendo (8º)" },
  { id: "sunburst", label: "Explosão Solar (8º)" },
];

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
  const blockedEntries=(actor.preparedEntries??[]).filter(e=>!e.spent && Boolean(spellMandatoryResourceBlockReason(e.spellId)));
  const [entryId,setEntryId]=useState("");
  const [targetId,setTargetId]=useState(build.id);
  const [vestment,setVestment]=useState<"armor"|"shield">("armor");
  const [energyType,setEnergyType]=useState<EnergyProtectionType>("fire");
  const [targetWeaponId,setTargetWeaponId]=useState("");
  const [magicFangMode,setMagicFangMode]=useState<"single"|"all">("single");
  const [spellImmunityIds,setSpellImmunityIds]=useState<string[]>(["magic-missile"]);
  if (!actor.casterProgressions?.some(p=>p.caster==="divine"&&p.casting==="prepared")) return null;
  const selected=entries.find(e=>e.entryId===entryId)??entries[0];
  if (!selected) return <div className="space-y-1.5 rounded-xl border border-[#3a2a1c] p-2 text-xs text-[#b9a48a]">
    <p>Pré-buffs: nenhum preparo divino homologado disponível.</p>
    {blockedEntries.length>0&&<ul className="space-y-1 text-[11px] text-amber-200">{blockedEntries.map(e=><li key={e.entryId}><strong>{getSpell(e.spellId).name}:</strong> {spellMandatoryResourceBlockReason(e.spellId)}</li>)}</ul>}
  </div>;
  const spell=getSpell(selected.spellId);
  const availableTargets =
    spell.target==="self"
      ? targets.filter(t=>t.id===build.id)
      : spell.id==="shield-other"
        ? targets.filter(t=>t.id!==build.id)
        : targets;
  const target =
    spell.target==="self"
      ? build.id
      : availableTargets.some(t=>t.id===targetId)
        ? targetId
        : (availableTargets[0]?.id ?? build.id);
  const feat=actor.divineMetamagicFeatId;
  const meta=feat==="persistent-spell"||feat==="extend-spell"?{featId:feat,paidWithDmm:true} as const:undefined;
  const reason=meta ? validateDivineMetamagic(actor,selected,meta) : undefined;
  const progression = actor.casterProgressions?.find(p=>p.listId===selected.progressionId);
  const cl = progression?.casterLevel ?? actor.casterLevel;
  const isEnergySpell = spell.id==="resist-energy" || spell.id==="protection-from-energy";
  const isMagicWeaponSpell = spell.id==="magic-weapon" || spell.id==="magic-weapon-greater";
  const isMagicFangSpell = spell.id==="magic-fang" || spell.id==="magic-fang-greater";
  const isSpellImmunity = spell.id==="spell-immunity" || spell.id==="spell-immunity-greater";
  const isGreaterSpellImmunity = spell.id==="spell-immunity-greater";
  const maxImmunity = Math.max(1, spellImmunityMaxCount(cl));
  const selfWeapons =
    target===build.id
      ? isMagicWeaponSpell
        ? listEligibleManufacturedWeapons(actor)
        : isMagicFangSpell
          ? listEligibleNaturalWeapons(actor)
          : []
      : [];
  const noEligibleTarget = availableTargets.length===0;

  function toggleImmunitySpell(id: string) {
    setSpellImmunityIds((prev) => {
      if (prev.includes(id)) {
        return prev.length > 1 ? prev.filter((item) => item !== id) : prev;
      }
      if (prev.length >= maxImmunity) {
        return [...prev.slice(1), id];
      }
      return [...prev, id];
    });
  }

  function cast(metamagic?:CombatAction["metamagic"]) {
    if(busy || noEligibleTarget)return;
    void onSend({type:"scene_cast_buff",heroId:build.id,targetHeroId:target,preparedEntryId:selected.entryId,
      ...(metamagic?{metamagic}:{}),
      ...(spell.id==="magic-vestment"?{magicVestmentTarget:vestment}:{}),
      ...(isEnergySpell?{energyType}:{}),
      ...((isMagicWeaponSpell || (isMagicFangSpell && magicFangMode!=="all")) && targetWeaponId ? {targetWeaponId}:{}),
      ...(spell.id==="magic-fang-greater"?{magicFangMode}:{}),
      ...(isSpellImmunity?{spellImmunityIds:spellImmunityIds.slice(0, maxImmunity)}:{}),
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
      <select aria-label="Alvo de pré-buff" className="w-full rounded border border-[#3a2a1c] bg-[#140f0c] p-1.5" value={target} onChange={e=>setTargetId(e.target.value)} disabled={busy||spell.target==="self"||noEligibleTarget}>
        {noEligibleTarget
          ? <option value="">Nenhum aliado elegível na cena</option>
          : availableTargets.map(t=><option key={t.id} value={t.id}>{t.name}{t.id===build.id?" (eu)":""}</option>)}
      </select>
    </label>
    {spell.id==="magic-vestment"&&<label className="block">Vestimenta
      <select aria-label="Alvo de Vestimenta Mágica" value={vestment} onChange={e=>setVestment(e.target.value==="shield"?"shield":"armor")} disabled={busy} className="w-full rounded border border-[#3a2a1c] bg-[#140f0c] p-1.5">
        <option value="armor">Armadura/roupa</option><option value="shield">Escudo</option>
      </select>
    </label>}
    {isEnergySpell&&<label className="block">Energia
      <select aria-label="Tipo de energia" value={energyType} onChange={e=>setEnergyType(e.target.value as EnergyProtectionType)} disabled={busy} className="w-full rounded border border-[#3a2a1c] bg-[#140f0c] p-1.5">
        {ENERGY_PROTECTION_TYPES.map(type=><option key={type} value={type}>{ENERGY_PROTECTION_LABEL_PT[type]}</option>)}
      </select>
    </label>}
    {spell.id==="magic-fang-greater"&&<label className="block">Modo de Presa Mágica Maior
      <select aria-label="Modo de Presa Mágica Maior" value={magicFangMode} onChange={e=>setMagicFangMode(e.target.value==="all"?"all":"single")} disabled={busy} className="w-full rounded border border-[#3a2a1c] bg-[#140f0c] p-1.5">
        <option value="single">1 arma natural (+{Math.min(5, Math.floor(cl / 4))} melhoria)</option>
        <option value="all">Todas as armas naturais (+1 melhoria)</option>
      </select>
    </label>}
    {selfWeapons.length > 0 && (!isMagicFangSpell || magicFangMode !== "all") && (
      <label className="block">Arma alvo
        <select aria-label="Arma alvo" value={targetWeaponId} onChange={e=>setTargetWeaponId(e.target.value)} disabled={busy} className="w-full rounded border border-[#3a2a1c] bg-[#140f0c] p-1.5">
          <option value="">Padrão ({selfWeapons[0]!.name})</option>
          {selfWeapons.map(w=><option key={w.id} value={w.id}>{w.name}</option>)}
        </select>
      </label>
    )}
    {isSpellImmunity&&(
      <div className="space-y-1">
        <p className="text-[11px] text-[#d6c3a9]">Magias protegidas (até {maxImmunity}, ≤ {isGreaterSpellImmunity ? 8 : 4}º círculo, RM: Sim):</p>
        <div className="flex flex-wrap gap-1">
          {(isGreaterSpellImmunity ? COMMON_GREATER_IMMUNITY_SPELLS : COMMON_IMMUNITY_SPELLS).map(item => {
            const active = spellImmunityIds.includes(item.id);
            return (
              <button
                key={item.id}
                type="button"
                disabled={busy}
                onClick={() => toggleImmunitySpell(item.id)}
                className={`rounded border px-2 py-1 text-[11px] ${active ? "border-emerald-400 bg-emerald-900/60 text-emerald-100" : "border-[#3a2a1c] bg-[#140f0c] text-[#b9a48a]"}`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>
    )}
    <button type="button" disabled={busy||noEligibleTarget} onClick={()=>cast()} className="w-full rounded-lg border border-emerald-600 bg-emerald-900/40 p-2 font-semibold text-emerald-100 disabled:opacity-50">
      Conjurar{selected.preparedMetamagic?(selected.preparedMetamagic.featId==="persistent-spell"?" · Persistente":" · Estendida"):" normal"}
    </button>
    {meta&&!selected.preparedMetamagic&&<>
      <p>Expulsões restantes: {actor.turnUndeadRemaining??0}/{actor.turnUndeadMax??0}</p>
      <button type="button" disabled={busy||noEligibleTarget||Boolean(reason)} onClick={()=>cast(meta)} className="w-full rounded-lg border border-[#d4a054]/60 bg-[#2a2012] p-2 font-semibold text-[#f0c36a] disabled:opacity-50">
        {meta.featId==="persistent-spell"?"Persistir (24h)":"Estender (×2)"} · {metamagicCost(meta.featId)} expulsões
      </button>
      {reason&&<p className="text-[11px] text-[#b9a48a]">{reason}</p>}
    </>}
    {blockedEntries.length>0&&<div className="space-y-1 rounded-lg border border-amber-600/40 bg-amber-950/30 p-2 text-[11px] text-amber-200">
      <p className="font-semibold">Bloqueadas por componente/XP obrigatório:</p>
      {blockedEntries.map(e=><p key={e.entryId}><strong>{getSpell(e.spellId).name}:</strong> {spellMandatoryResourceBlockReason(e.spellId)}</p>)}
    </div>}
  </section>;
}
