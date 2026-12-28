// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { ActionBar, readySpells, matchesReadyPreparedSlot } from "./ActionBar";
import { combatantFromBuild } from "@/lib/game/build-character";
import { generateCharacter } from "@/lib/game/generate-character";
import { applyAction, getLegalActions, startCombat } from "@/lib/rules/combat/engine";
import { makeCombatant } from "@/lib/rules/combat/factory";

afterEach(cleanup);
function fixture() {
  const build = {
    ...generateCharacter({ classId: "cleric", level: 12, seed: 801, raceId: "human", alignment: "LB" }),
    id: "self-slot-cleric", name: "Clérigo QA", deityId: "pelor", domains: ["domain:strength", "domain:healing"],
    baseScores: { str: 14, dex: 14, con: 14, int: 14, wis: 20, cha: 12 },
    levelScores: {}, armorId: null, shieldId: null,
    grimoire: { preparedSpells: { "cleric:5": ["righteous-might"], "cleric:2": ["resist-energy", "resist-energy"] }, domainPreparedSpells: { "cleric:5": "righteous-might" }, revision: 1 },
  } as const;
  // Mutable copies, not a live character sheet.
  const unit = combatantFromBuild(structuredClone(build) as unknown as Parameters<typeof combatantFromBuild>[0], { x: 4, y: 4 });
  unit.initiativeBonus = 60;
  const foe = makeCombatant({ id: "foe", name: "Inimigo QA", team: "monsters", kind: "monster", position: {x:10,y:10}, abilities: {str:10,dex:10,con:10,int:8,wis:10,cha:8}, hp:100, bab:1, attacks: [] });
  const state = startCombat({ seed: 37, party: [unit], monsters: [foe], map: {width:14,height:14,walls:[]} });
  const actor = state.combatants.find(c=>c.id===unit.id)!;
  const entries = actor.preparedEntries!.filter(e=>e.spellId==="righteous-might");
  const normal = entries.find(e=>!e.domainRestricted)!;
  const domain = entries.find(e=>e.domainRestricted)!;
  expect(entries).toHaveLength(2);
  return {state, actor, entries, normal, domain};
}

test.each([false,true])("magia pessoal permite escolher Normal/Domínio ANTES de conjurar (phone=%s)", phone => {
  const {state,actor,normal,domain}=fixture();
  const legal=getLegalActions(state,actor.id);
  const onSpell=vi.fn();
  const {rerender}=render(<ActionBar actor={actor} legal={legal} mode="move" spellId={null} disabled={false} hint="QA" phone={phone} onMode={()=>{}} onSpell={onSpell} onAction={()=>{}}/>);
  fireEvent.click(screen.getByRole("button",{name:/^Magia/i}));
  fireEvent.change(screen.getByRole("searchbox",{name:"Buscar magia"}),{target:{value:"Força dos Justos"}});
  const domainBtn=screen.getByRole("button",{name:/Força dos Justos.*Domínio 5º/i});
  const normalBtn=screen.getByRole("button",{name:/Força dos Justos.*Normal 5º/i});
  expect(domainBtn.textContent).not.toMatch(/indisponível/i);
  expect(normalBtn.textContent).not.toMatch(/indisponível/i);
  expect(onSpell).not.toHaveBeenCalled();
  fireEvent.click(domainBtn);
  expect(onSpell).toHaveBeenCalledExactlyOnceWith("righteous-might",domain.entryId);
  onSpell.mockClear();
  // Re-render unchanged synthetic state and choose the other occurrence.
  rerender(<ActionBar actor={actor} legal={legal} mode="move" spellId={null} disabled={false} hint="QA" phone={phone} onMode={()=>{}} onSpell={onSpell} onAction={()=>{}}/>);
  fireEvent.click(screen.getByRole("button",{name:/^Magia/i}));
  fireEvent.change(screen.getByRole("searchbox",{name:"Buscar magia"}),{target:{value:"Força dos Justos"}});
  fireEvent.click(screen.getByRole("button",{name:/Força dos Justos.*Normal 5º/i}));
  expect(onSpell).toHaveBeenCalledExactlyOnceWith("righteous-might",normal.entryId);
});

test("preserva escolha explícita, rejeita ocorrência gasta e não desfaz agrupamento de magia direcionada",()=>{
  const {state,actor,normal,domain}=fixture();
  const spells=readySpells(actor);
  expect(spells.filter(e=>e.id==="righteous-might").map(e=>e.preparedEntryId).sort()).toEqual([normal.entryId,domain.entryId].sort());
  expect(spells.filter(e=>e.id==="resist-energy")).toMatchObject([{remaining:2}]);
  const generic=getLegalActions(state,actor.id).find(a=>a.type==="cast"&&a.spellId==="righteous-might"&&a.targetId===actor.id)!;
  expect(matchesReadyPreparedSlot(actor,domain.entryId,generic)).toBe(true);
  const result=applyAction(state,{...generic,preparedEntryId:domain.entryId});
  const after=result.combatants.find(c=>c.id===actor.id)!;
  expect(after.preparedEntries!.find(e=>e.entryId===domain.entryId)?.spent).toBe(true);
  expect(after.preparedEntries!.find(e=>e.entryId===normal.entryId)?.spent).toBe(false);
  const spent=structuredClone(state);const live=spent.combatants.find(c=>c.id===actor.id)!;
  live.preparedEntries!.find(e=>e.entryId===domain.entryId)!.spent=true;
  expect(matchesReadyPreparedSlot(live,domain.entryId,generic)).toBe(false);
  expect(readySpells(live).filter(e=>e.id==="righteous-might")).toHaveLength(1);
  expect(readySpells(live).find(e=>e.id==="righteous-might")?.preparedEntryId).toBeUndefined();
  expect(()=>applyAction(spent,{...generic,preparedEntryId:domain.entryId})).toThrow();
  expect(live.preparedEntries!.find(e=>e.entryId===normal.entryId)?.spent).toBe(false);
});
