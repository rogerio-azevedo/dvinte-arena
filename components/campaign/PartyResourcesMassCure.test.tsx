/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { CompendiumProvider } from "@/components/compendium/CompendiumContext";
import { createInitialCampaignSave, parseCampaignSave } from "@/lib/campaign/storage";
import { executeOutOfCombatAction, listHeroOutOfCombatOptions, type OutOfCombatActionInput } from "@/lib/campaign/out-of-combat";
import { generateCharacter } from "@/lib/game/generate-character";
import { computeUnbuffedBaseMaxHp } from "@/lib/campaign/journey-resources";
import type { CampaignSaveV1 } from "@/lib/campaign/types";
import type { CharacterBuild } from "@/lib/rules/types";
import { PartyResourcesPanel } from "./PartyResourcesPanel";
vi.mock("@/components/TokenPreview",()=>({TokenPreview:()=> <div/>}));
afterEach(cleanup);
const now="2026-12-29T00:00:00Z";
function fixture(){
  const cleric:CharacterBuild={...generateCharacter({classId:"cleric",level:13,seed:1302}),id:"qa-cleric",name:"Clérigo QA",ownerId:"owner-qa",alignment:"NB",deityId:"pelor",domains:["domain:sun","domain:good"],spells:[],grimoire:{revision:1,preparedSpells:{"cleric:5":["flame-strike"],"cleric:7":["cure-serious-wounds-mass"]}}};
  const other=(id:string,name:string):CharacterBuild=>({...generateCharacter({classId:"fighter",level:13,seed:1301}),id,name,ownerId:id});
  const party=[cleric,other("qa-a","Aliado A"),other("qa-b","Aliado B")];
  const save:CampaignSaveV1={...createInitialCampaignSave(party,now),phase:"chapter_intro" as const,partyVitals:Object.fromEntries(party.map(h=>[h.id,{currentHp:10,maxHpSnapshot:computeUnbuffedBaseMaxHp(h),conditions:[],updatedAt:now}]))};
  return {cleric,party,save};
}
test.each([false,true])("preparação de cura em massa convertida=%s exige seleção, um gasto e preserva excluído",converted=>{
  const f=fixture();let save=f.save;
  const options=listHeroOutOfCombatOptions(save,f.cleric.id)!;
  const choice=converted?options.cureConversions.find(c=>c.cureSpellId==="cure-light-wounds-mass"&&c.sacrificedSpellNamePt==="Coluna de Chamas"):options.spells.find(c=>c.spellId==="cure-serious-wounds-mass");
  expect(choice).toBeTruthy(); expect(choice?.massSelection?.maxTargets).toBe(3);
  const label=choice&&("namePt" in choice ? choice.namePt : choice.cureNamePt);
  const entry=choice&&("sacrificedEntryId" in choice ? choice.sacrificedEntryId : choice.preparedEntryId);
  const callback=vi.fn((action:OutOfCombatActionInput)=>{save=executeOutOfCombatAction(save,action,now).save;});
  const panel=()=> <CompendiumProvider><PartyResourcesPanel save={save} controlledHeroId={f.cleric.id} onPrepareAction={callback}/></CompendiumProvider>;
  const {rerender}=render(panel());fireEvent.click(screen.getByRole("button",{name:"Preparar grupo"}));
  if(converted){const show=screen.queryByRole("button",{name:/Mostrar todas as .* conversões/});if(show)fireEvent.click(show);}
  const group=screen.getAllByRole("group",{name:`Alvos de ${label}`})[0]!;
  const row=group.parentElement!;
  const cast=within(row).getByRole("button",{name:converted?"Converter":"Conjurar"});
  expect((cast as HTMLButtonElement).disabled).toBe(true);
  const caster=within(group).getByRole("button",{name:/Clérigo QA/});const ally=within(group).getByRole("button",{name:/Aliado A/});const excluded=within(group).getByRole("button",{name:/Aliado B/});
  expect(caster.getAttribute("aria-pressed")).toBe("false");fireEvent.click(caster);fireEvent.click(ally);expect(excluded.getAttribute("aria-pressed")).toBe("false");
  fireEvent.click(cast);const confirm=screen.getByRole("region",{name:"Confirmar gasto de recurso"});
  expect(confirm.textContent).toContain("Clérigo QA, Aliado A");expect(confirm.textContent).not.toContain("Aliado B");expect(callback).not.toHaveBeenCalled();
  fireEvent.click(within(confirm).getByRole("button",{name:"Confirmar gasto"}));
  expect(callback).toHaveBeenCalledTimes(1);
  expect(callback).toHaveBeenCalledWith(expect.objectContaining({kind:converted?"convert-cleric-cure":"cast",actorId:f.cleric.id,targetId:f.cleric.id,targetIds:[f.cleric.id,"qa-a"],preparedEntryId:entry}));
  expect(save.partyVitals![f.cleric.id]!.currentHp).toBeGreaterThan(10);expect(save.partyVitals!["qa-a"]!.currentHp).toBeGreaterThan(10);expect(save.partyVitals!["qa-b"]!.currentHp).toBe(10);
  expect(save.partyVitals![f.cleric.id]!.spentPreparedEntryIds).toEqual([entry]);expect(save.journeyClock?.elapsedSeconds).toBe(6);expect(save.journeyResources?.recentCasts).toHaveLength(1);
  const restored=parseCampaignSave(JSON.stringify(save)).save;for(const id of f.party.map(h=>h.id))expect(restored.partyVitals?.[id]?.currentHp).toBe(save.partyVitals![id]!.currentHp);
  expect(restored.partyVitals?.[f.cleric.id]?.spentPreparedEntryIds).toEqual([entry]);
  expect(()=>executeOutOfCombatAction(restored,callback.mock.calls[0]![0],now)).toThrow();
  rerender(panel());
});
test("seleção em revisão antiga exige reconfirmação",()=>{
  const f=fixture();let save=f.save;
  const callback=vi.fn();const panel=()=> <CompendiumProvider><PartyResourcesPanel save={save} controlledHeroId={f.cleric.id} onPrepareAction={callback}/></CompendiumProvider>;
  const {rerender}=render(panel());fireEvent.click(screen.getByRole("button",{name:"Preparar grupo"}));
  const option=listHeroOutOfCombatOptions(save,f.cleric.id)!.spells.find(s=>s.spellId==="cure-serious-wounds-mass")!;
  const group=screen.getAllByRole("group",{name:`Alvos de ${option.namePt}`})[0]!;
  fireEvent.click(within(group).getByRole("button",{name:/Aliado A/}));fireEvent.click(within(group.parentElement!).getByRole("button",{name:"Conjurar"}));
  save={...save,revision:save.revision+1};rerender(panel());const confirm=screen.getByRole("region",{name:"Confirmar gasto de recurso"});
  expect(within(confirm).getByText(/O grupo mudou/)).toBeTruthy();expect((within(confirm).getByRole("button",{name:"Confirmar gasto"}) as HTMLButtonElement).disabled).toBe(true);expect(callback).not.toHaveBeenCalled();
});
