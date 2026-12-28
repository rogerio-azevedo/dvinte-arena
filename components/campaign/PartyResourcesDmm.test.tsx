/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { CompendiumProvider } from "@/components/compendium/CompendiumContext";
import { createInitialCampaignSave } from "@/lib/campaign/storage";
import { executeOutOfCombatAction, type OutOfCombatActionInput } from "@/lib/campaign/out-of-combat";
import { generateCharacter } from "@/lib/game/generate-character";
import type { CharacterBuild } from "@/lib/rules/types";
import { PartyResourcesPanel } from "./PartyResourcesPanel";

vi.mock("@/components/TokenPreview", () => ({TokenPreview: () => <div />}));
afterEach(cleanup);

test("Preparar Grupo oferece Persistir separado, confirma 7 expulsões, usa entrada exata e desaparece após gasto",()=>{
  const base=generateCharacter({classId:"cleric",level:13,seed:1302});
  const required=["extend-spell","persistent-spell","divine-metamagic","extra-turning"];
  const ramza:CharacterBuild={...base,id:"hero-ramza",ownerId:"u-ramza",name:"Ramza (QA)",alignment:"NB",
    deityId:"pelor",domains:["domain:sun","domain:good"],bag:["nightstick"],
    feats:[...required,...base.feats.filter(f=>!required.includes(f))].slice(0,base.feats.length),
    divineMetamagicFeatId:"persistent-spell",spells:["divine-favor"],
    grimoire:{preparedSpells:{"1":["divine-favor"]},revision:1}};
  let save={...createInitialCampaignSave([ramza],"2026-12-27T00:00:00Z"),phase:"chapter_intro" as const};
  const onPrepare=vi.fn((action:OutOfCombatActionInput)=>{save={...executeOutOfCombatAction(save,action,"2026-12-27T00:00:06Z").save,phase:"chapter_intro"}});
  const panel=()=> <CompendiumProvider><PartyResourcesPanel save={save} onPrepareAction={onPrepare}/></CompendiumProvider>;
  const {rerender}=render(panel());
  fireEvent.click(screen.getByRole("button",{name:"Preparar grupo"}));
  expect(screen.getByRole("button",{name:"Conjurar"})).toBeTruthy();
  const persist=screen.getByRole("button",{name:"Persistir (24h)"});
  fireEvent.click(persist);
  const confirm=screen.getByRole("region",{name:"Confirmar gasto de recurso"});
  expect(confirm.textContent).toContain("7 expulsões");
  expect(confirm.textContent).toContain("24h");
  expect(onPrepare).not.toHaveBeenCalled();
  fireEvent.click(within(confirm).getByRole("button",{name:"Confirmar gasto"}));
  expect(onPrepare).toHaveBeenCalledWith(expect.objectContaining({kind:"cast",actorId:ramza.id,targetId:ramza.id,spellId:"divine-favor",
    preparedEntryId:expect.stringContaining("divine-favor"),metamagic:{featId:"persistent-spell",paidWithDmm:true}}));
  expect(save.partyVitals![ramza.id]!.dailyClassResources?.turnUndeadSpent).toBe(7);
  rerender(panel());
  expect(screen.queryByRole("button",{name:"Persistir (24h)"})).toBeNull();
});
