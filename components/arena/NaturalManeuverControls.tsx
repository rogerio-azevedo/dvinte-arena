"use client";

import { useMemo, useState } from "react";
import type { CombatAction, Combatant } from "@/lib/rules/types";

export type NaturalManeuverChoice = "normal" | "off" | "member";

function isAttack(action: CombatAction): boolean {
  return action.type === "attack" || action.type === "full-attack" || action.type === "charge";
}

function sameAttack(a: CombatAction, b: CombatAction): boolean {
  return a.type === b.type && a.actorId === b.actorId && a.targetId === b.targetId &&
    a.attackId === b.attackId && a.style === b.style &&
    (a.damageMode ?? "lethal") === (b.damageMode ?? "lethal") &&
    JSON.stringify(a.sequence?.map(s => [s.slotId,s.attackId,s.targetId]) ?? []) ===
      JSON.stringify(b.sequence?.map(s => [s.slotId,s.attackId,s.targetId]) ?? []) &&
    JSON.stringify(a.path ?? []) === JSON.stringify(b.path ?? []);
}

/** Filter official legal actions only; never synthesize a different maneuver on a click. */
export function filterNaturalManeuverActions(
  legal: CombatAction[],
  versioned: boolean,
  choice: NaturalManeuverChoice,
): CombatAction[] {
  if (!versioned) return legal;
  const optional = legal.filter(a=>isAttack(a)&&a.grabIntent==="off");
  const normal = legal.filter(a=>!isAttack(a)||!a.grabIntent||a.grabIntent==="normal");
  if(choice==="normal") return normal;
  if(choice==="member") return legal.filter(a=>!isAttack(a)||a.grabIntent==="member");
  // Preserve original targeting/attack preference and position: substitute the
  // exact host-issued off variant in place, rather than moving it to the end.
  // Otherwise the ordinary bite could unexpectedly replace the selected claw.
  return normal.map(a=>isAttack(a)?optional.find(b=>sameAttack(a,b))??a:a);
}

export function useNaturalManeuverControls(actor: Combatant | null, legal: CombatAction[]) {
  const active = actor?.activeTransformation;
  const versioned = active?.extraordinaryAbilityVersion === "srd-ex-trigger-v1";
  const key = versioned ? `${actor?.id}:${active?.activationId}:${active?.formRevision}` : "";
  const [selection,setSelection] = useState<{key:string;choice:NaturalManeuverChoice}>({key:"",choice:"normal"});
  const choice = selection.key===key ? selection.choice : "normal";
  const hasOff = versioned && legal.some(a=>isAttack(a)&&a.grabIntent==="off");
  const hasMember = versioned && legal.some(a=>isAttack(a)&&a.grabIntent==="member");
  const filteredLegal = useMemo(()=>filterNaturalManeuverActions(legal,Boolean(versioned),choice),[legal,versioned,choice]);
  return {
    choice, hasOff: Boolean(hasOff), hasMember:Boolean(hasMember),
    show: Boolean(versioned && (hasOff || hasMember || choice!=="normal")),
    filteredLegal,
    setChoice: (next:NaturalManeuverChoice)=>setSelection({key,choice:next}),
  };
}

export function NaturalManeuverControls({choice,hasOff,hasMember,onChange,disabled,phone}:{
  choice:NaturalManeuverChoice;hasOff:boolean;hasMember:boolean;
  onChange:(choice:NaturalManeuverChoice)=>void;disabled?:boolean;phone?:boolean;
}) {
  return <label className="inline-flex shrink-0 items-center gap-1 text-xs text-[#f3e6d0]">
    <span className="sr-only">Manobras naturais</span>
    <select aria-label="Manobras naturais" disabled={disabled} value={choice}
      onChange={e=>onChange(e.target.value as NaturalManeuverChoice)}
      title="Derrubar ou Agarrar após acerto: normal, declinar ou manter com membro (-20) quando legal"
      className={`max-w-[11rem] shrink-0 rounded-full border border-[#d4a054]/45 bg-[#221812]/95 px-2.5 text-xs text-[#f3e6d0] ${phone?"h-9":"py-1.5"}`}>
      <option value="normal">Manobra: normal</option>
      <option value="off" disabled={!hasOff&&choice!=="off"}>Manobra: declinar</option>
      <option value="member" disabled={!hasMember&&choice!=="member"}>Agarrar: membro (−20)</option>
    </select>
  </label>;
}
