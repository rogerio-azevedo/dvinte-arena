// @vitest-environment jsdom
import {render,screen,fireEvent} from "@testing-library/react";
import {expect,test,vi} from "vitest";
import type {CharacterBuild,HeroVitals} from "@/lib/rules/types";
import {SceneBuffPanel} from "./SceneBuffPanel";
const build:CharacterBuild={
  id:"qa-hero",ownerId:"qa-user",name:"Clérigo QA",raceId:"human",classId:"cleric",level:13,alignment:"NB",
  domains:["domain:sun"],deityId:"pelor",baseScores:{str:14,dex:12,con:14,int:10,wis:18,cha:18},levelScores:{wis:3},skillRanks:{concentration:16},
  feats:["extend-spell","persistent-spell","divine-metamagic","extra-turning"],divineMetamagicFeatId:"persistent-spell",
  weaponId:"mace",armorId:null,shieldId:null,spells:["bless","bulls-strength"],xp:78000,
  grimoire:{preparedSpells:{"1":["bless"],"2":["bulls-strength"]},revision:1},
};
const vitals:HeroVitals={currentHp:70,maxHpSnapshot:70,conditions:[],updatedAt:"2026-12-26T00:00:00Z"};
test("seleciona preparação e DMM no painel de pré-buff, impede Persistente de toque e respeita saldo",()=>{
  const onSend=vi.fn(async()=>undefined);
  const props={build,vitals,busy:false,targets:[{id:build.id,name:build.name}],onSend};
  const {rerender}=render(<SceneBuffPanel {...props}/>);
  fireEvent.click(screen.getByRole("button",{name:/Persistir \(24h\)/}));
  expect(onSend).toHaveBeenCalledWith(expect.objectContaining({type:"scene_cast_buff",heroId:"qa-hero",targetHeroId:"qa-hero",preparedEntryId:expect.stringContaining("bless"),metamagic:{featId:"persistent-spell",paidWithDmm:true}}));
  const select=screen.getByRole("combobox",{name:"Preparo de pré-buff"}) as HTMLSelectElement;
  const bull=Array.from(select.options).find(o=>o.value.includes("bulls-strength"))!;
  fireEvent.change(select,{target:{value:bull.value}});
  expect((screen.getByRole("button",{name:/Persistir \(24h\)/}) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(screen.getByRole("button",{name:"Conjurar normal"}));
  expect(onSend).toHaveBeenLastCalledWith(expect.objectContaining({preparedEntryId:bull.value,type:"scene_cast_buff"}));
  rerender(<SceneBuffPanel {...props} vitals={{...vitals,spentPreparedEntryIds:[bull.value],dailyClassResources:{turnUndeadSpent:8}}}/>);
  expect((screen.getByRole("button",{name:/Persistir \(24h\)/}) as HTMLButtonElement).disabled).toBe(true);
  expect(screen.getByText("Tentativas de expulsão insuficientes")).toBeTruthy();
});
