// @vitest-environment jsdom
import { cleanup, render, fireEvent, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { ActionBar } from "./ActionBar";
import { combatantFromBuild } from "@/lib/game/build-character";
import { makeCombatant } from "@/lib/rules/combat/factory";
import { applyAction, getLegalActions, startCombat } from "@/lib/rules/combat/engine";
import type { CharacterBuild, CombatAction } from "@/lib/rules/types";

afterEach(cleanup);
test("Magia: seleção explícita do preparo, cura e alvo; clique aplica cura no mesmo turno",()=>{
  const abilities={str:12,dex:12,con:12,int:10,wis:18,cha:16};
  const build:CharacterBuild={id:"cura-ui",name:"Clérigo",raceId:"human",classId:"cleric",level:7,alignment:"NB",deityId:"pelor",
    domains:["domain:healing","domain:sun"],baseScores:abilities,levelScores:{wis:1},skillRanks:{concentration:8},feats:[],
    weaponId:"mace",armorId:"chain-shirt",shieldId:null,spells:["bless","bulls-strength"],
    grimoire:{preparedSpells:{"1":["bless"],"2":["bulls-strength"]},revision:1},xp:21000,goldCp:0};
  const hero=combatantFromBuild(build,{x:2,y:2});
  const ally=makeCombatant({id:"cura-aliado",name:"Aliado",team:"party",position:{x:3,y:2},hp:50,bab:1,attacks:[],abilities});
  ally.hp=5;
  const foe=makeCombatant({id:"enemy",name:"Inimigo",team:"monsters",position:{x:8,y:8},hp:50,bab:1,attacks:[],abilities});
  const state=startCombat({seed:12,party:[hero,ally],monsters:[foe],map:{width:12,height:12,walls:[]}});
  state.turnIndex=state.initiative.findIndex(i=>i.id===hero.id);
  const live=state.combatants.find(c=>c.id===hero.id)!;
  const source=live.preparedEntries!.find(e=>e.spellId==="bulls-strength")!;
  const click=vi.fn<(a:CombatAction)=>void>();
  render(<ActionBar actor={live} mode="cast" spellId={null} legal={getLegalActions(state)} hint="Escolha" disabled={false}
    phone combatantNames={{"cura-aliado":"Aliado"}} onMode={()=>{}} onSpell={()=>{}} onAction={click}/>);
  fireEvent.click(screen.getByRole("button",{name:/Magia/i}));
  expect(screen.getByText("Conversão espontânea de cura")).toBeTruthy();
  expect(screen.queryByRole("button",{name:"Curar Aliado"})).toBeNull();
  fireEvent.change(screen.getByLabelText("Preparação a perder"),{target:{value:source.entryId}});
  fireEvent.change(screen.getByLabelText("Cura a conjurar"),{target:{value:"cure-moderate-wounds"}});
  fireEvent.click(screen.getByRole("button",{name:"Curar Aliado"}));
  const act=click.mock.calls[0][0];
  expect(act).toEqual({type:"convert-cleric-cure",actorId:hero.id,spellId:"cure-moderate-wounds",preparedEntryId:source.entryId,targetId:ally.id});
  const next=applyAction(state,act);
  expect(next.combatants.find(c=>c.id===ally.id)!.hp).toBeGreaterThan(5);
  expect(next.combatants.find(c=>c.id===hero.id)?.preparedEntries?.find(e=>e.entryId===source.entryId)?.spent).toBe(true);
  expect(next.initiative[next.turnIndex].id).toBe(hero.id);
});
