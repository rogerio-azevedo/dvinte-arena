// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { ActionBar } from "./ActionBar";
import { applyAction, getLegalActions, startCombat } from "@/lib/rules/combat/engine";
import { makeCombatant } from "@/lib/rules/combat/factory";
import type { CombatAction } from "@/lib/rules/types";

afterEach(cleanup);
test("Táticas mostra saldo, só executa opção legal e despacha destruição",()=>{
  const abilities={str:10,dex:10,con:10,int:10,wis:16,cha:16};
  const caster=makeCombatant({id:"turner-ui",name:"Clérigo",team:"party",position:{x:2,y:2},hp:30,bab:1,attacks:[],abilities});
  Object.assign(caster,{turnUndeadLevel:9,turnUndeadMode:"turn",turnUndeadHasHolySymbol:true,
    turnUndeadMax:6,turnUndeadRemaining:6,turnUndeadSpent:0});
  const foe=makeCombatant({id:"skeleton-ui",name:"Esqueleto",team:"monsters",position:{x:4,y:2},hp:30,bab:1,
    attacks:[],abilities,undead:true,hitDiceCount:1,turnResistance:0});
  const state=startCombat({seed:90,party:[caster],monsters:[foe],map:{width:10,height:10,walls:[]}});
  state.turnIndex=state.initiative.findIndex(x=>x.id===caster.id);
  const live=state.combatants.find(c=>c.id===caster.id)!;
  const click=vi.fn<(a:CombatAction)=>void>();
  const props={actor:live,mode:"attack" as const,spellId:null,legal:getLegalActions(state),hint:"Escolha",disabled:false,
    phone:true,combatantNames:{"skeleton-ui":"Esqueleto"},onMode:()=>{},onSpell:()=>{},onAction:click};
  render(<ActionBar {...props}/>);
  fireEvent.click(screen.getByRole("button",{name:/Táticas/i}));
  expect(screen.getByText("6/6")).toBeTruthy();
  fireEvent.click(screen.getByRole("button",{name:/Expulsar — destruição/i}));
  const act=click.mock.calls[0][0];
  expect(act).toEqual({type:"turn-undead",actorId:caster.id});
  expect(applyAction(state,act).combatants.find(c=>c.id===foe.id)?.conditions).toContain("dead");
  cleanup();
  live.turnUndeadHasHolySymbol=false;
  render(<ActionBar {...props} legal={getLegalActions(state)}/>);
  fireEvent.click(screen.getByRole("button",{name:/Táticas/i}));
  expect(screen.queryByRole("button",{name:/Expulsar — destruição/i})).toBeNull();
  expect(screen.getByText(/Requer símbolo sagrado/)).toBeTruthy();
});

test("Táticas distingue Repreender da destruição e mostra condição no alvo vivo",()=>{
  const abilities={str:10,dex:10,con:10,int:10,wis:16,cha:16};
  const caster=makeCombatant({id:"rebuke-ui",name:"Clérigo negativo",team:"party",position:{x:2,y:2},hp:30,bab:1,attacks:[],abilities});
  Object.assign(caster,{turnUndeadLevel:7,turnUndeadMode:"rebuke",turnUndeadHasHolySymbol:true,
    turnUndeadMax:6,turnUndeadRemaining:6,turnUndeadSpent:0});
  const foe=makeCombatant({id:"ghoul-ui",name:"Carniçal",team:"monsters",position:{x:4,y:2},hp:30,bab:1,
    attacks:[],abilities,undead:true,hitDiceCount:2,turnResistance:2});
  const state=startCombat({seed:90,party:[caster],monsters:[foe],map:{width:10,height:10,walls:[]}});
  state.turnIndex=state.initiative.findIndex(x=>x.id===caster.id);
  const live=state.combatants.find(c=>c.id===caster.id)!;
  const click=vi.fn<(a:CombatAction)=>void>();
  render(<ActionBar actor={live} mode="attack" spellId={null} legal={getLegalActions(state)} hint="Escolha" disabled={false}
    phone combatantNames={{"ghoul-ui":"Carniçal"}} onMode={()=>{}} onSpell={()=>{}} onAction={click}/>);
  fireEvent.click(screen.getByRole("button",{name:/Táticas/i}));
  expect(screen.queryByRole("button",{name:/Expulsar — destruição/i})).toBeNull();
  fireEvent.click(screen.getByRole("button",{name:/Repreender — acovardar/i}));
  const act=click.mock.calls[0][0];
  const after=applyAction(state,act);
  expect(after.combatants.find(c=>c.id===foe.id)).toMatchObject({hp:30,conditions:expect.arrayContaining(["rebuked"])});
});

test("Expulsão Maior mostra uso solar separado e destrói alvo que expulsão normal não resolveria",()=>{
  const abilities={str:10,dex:10,con:10,int:10,wis:16,cha:16};
  const caster=makeCombatant({id:"sun-ui",name:"Solar",team:"party",position:{x:2,y:2},hp:30,bab:1,attacks:[],abilities});
  Object.assign(caster,{turnUndeadLevel:9,turnUndeadMode:"turn",turnUndeadHasHolySymbol:true,
    turnUndeadMax:6,turnUndeadRemaining:6,turnUndeadSpent:0,greaterTurningMax:1,greaterTurningRemaining:1,greaterTurningSpent:0});
  const foe=makeCombatant({id:"strong-undead",name:"Morto-vivo",team:"monsters",position:{x:4,y:2},hp:30,bab:1,
    attacks:[],abilities,undead:true,hitDiceCount:3,turnResistance:2});
  const state=startCombat({seed:90,party:[caster],monsters:[foe],map:{width:10,height:10,walls:[]}});
  state.turnIndex=state.initiative.findIndex(x=>x.id===caster.id);
  const live=state.combatants.find(c=>c.id===caster.id)!;
  const click=vi.fn<(a:CombatAction)=>void>();
  render(<ActionBar actor={live} mode="attack" spellId={null} legal={getLegalActions(state)} hint="Escolha" disabled={false}
    phone combatantNames={{"strong-undead":"Morto-vivo"}} onMode={()=>{}} onSpell={()=>{}} onAction={click}/>);
  fireEvent.click(screen.getByRole("button",{name:/Táticas/i}));
  expect(screen.getByText("6/6")).toBeTruthy();
  expect(screen.getByText("1/1")).toBeTruthy();
  expect(screen.queryByRole("button",{name:/Expulsar — destruição/i})).toBeNull();
  fireEvent.click(screen.getByRole("button",{name:/Expulsão Maior — destruir/i}));
  const act=click.mock.calls[0][0];
  expect(act.type).toBe("greater-turn-undead");
  expect(applyAction(state,act).combatants.find(c=>c.id===foe.id)?.conditions).toContain("dead");
});
