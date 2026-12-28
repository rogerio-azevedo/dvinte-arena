// @vitest-environment jsdom
import {afterEach,expect,test,vi} from "vitest";
import {act,cleanup,fireEvent,render,renderHook,screen,within} from "@testing-library/react";
import {getLegalActions,startCombat,applyAction} from "@/lib/rules/combat/engine";
import {makeCombatant} from "@/lib/rules/combat/factory";
import {getMonster} from "@/lib/data/srd";
import type {CombatAction,Combatant} from "@/lib/rules/types";
import {fleshrakerAttackOptions,useFleshrakerAttackChoice} from "./FleshrakerAttackChoice";
import {useTacticalControls} from "./useTacticalControls";
import {ActionBar} from "./ActionBar";
import {ArenaClient} from "@/components/ArenaClient";
vi.mock("@/components/ArenaBoard3D",()=>({ArenaBoard3D:()=> <div data-testid="mock-3d"/>}));
vi.mock("@/lib/client/dice-style",()=>({useMyDiceStyle:()=>({style:null})}));

afterEach(cleanup);
function monsterFromCatalog(id: string, position: { x: number; y: number }, customId?: string): Combatant {
  const def = getMonster(id);
  const unit = makeCombatant({
    id: customId ?? `m-${id}`,
    name: def.name,
    team: "monsters",
    kind: "monster",
    miniId: def.id,
    templateId: def.id,
    position,
    abilities: def.abilities,
    hp: def.hp,
    bab: def.bab,
    attacks: def.attacks,
    size: def.size,
    armorBonus: def.armorBonus,
    shieldBonus: def.shieldBonus,
    naturalArmor: def.naturalArmor,
    deflection: def.deflectionBonus,
    dodge: def.miscAcBonus,
    speed: def.speed,
    reachFeet: def.reachFeet || 5,
    intelligence: def.intelligence,
    cr: def.cr,
    damageReduction: def.damageReduction,
    spellResistance: def.spellResistance,
    undead: def.undead,
    construct: def.construct,
    creatureType: def.type,
    naturalSlots: def.naturalSlots,
    abilitiesSpec: def.abilitiesSpec,
    tacticalProfile: def.tacticalProfile,
    grappleBonus: def.grappleBonus,
    tripStabilityBonus: def.tripStabilityBonus,
    incorporeal: def.incorporeal,
    extraStandardPerRound: def.extraStandardPerRound,
    damageImmunities: def.damageImmunities,
    damageVulnerabilities: def.damageVulnerabilities,
    damageResistances: def.damageResistances,
  });
  unit.saves = { ...def.saves };
  return unit;
}


function fixture(charge=false){
 const dino=monsterFromCatalog("fleshraker",{x:2,y:2});
 dino.team="party";
 const target=makeCombatant({id:"target",name:"Alvo",kind:"monster",team:"monsters",position:{x:charge?6:3,y:2},abilities:{str:10,dex:6,con:10,int:10,wis:10,cha:10},hp:5000,bab:1,attacks:[]});
 const state=startCombat({seed:95,party:[dino],monsters:[target],map:{width:20,height:20,walls:[]},rulesVersion:"checks-v3"});
 state.turnIndex=state.initiative.findIndex(i=>i.id===dino.id);
 const actor=state.combatants.find(c=>c.id===dino.id)!;
 return {state,actor,target,legal:getLegalActions(state,actor.id)};
}

test.each([false,true])("official %s charge/full legal choice executes two claws plus chosen secondary, no other",charge=>{
 const {state,actor,target,legal}=fixture(charge);
 const defaultAction=legal.find(a=>a.targetId===target.id&&a.type===(charge?"charge":"full-attack")&&a.attackId!=="bite"&&(!a.style))!;
 expect(defaultAction).toBeDefined();
 const opts=fleshrakerAttackOptions(state,actor,legal,defaultAction,target.id);
 expect(opts.map(x=>x.id)).toEqual(["bite","tail"]);
 for(const option of opts){
   expect(legal).toContain(option.action);
   const after=applyAction(state,option.action);
   const attacks=after.log.slice(state.log.length).filter(e=>e.type==="hit"||e.type==="miss").map(e=>e.attackId);
   expect(attacks).toEqual(["claw-left","claw-right",option.id,...(charge?["fleshraker-rake"]:[])]);
 }
 expect(fleshrakerAttackOptions(state,actor,legal.filter(a=>a.attackId!=="bite"),defaultAction,target.id)).toEqual([]);
});

test("normal keeps the primary claw option, secondary variants are exact, no other species",()=>{
 const {state,actor,target,legal}=fixture();
 const claw=legal.find(a=>a.type==="attack"&&a.targetId===target.id&&a.attackId==="claw-left")!;
 const opts=fleshrakerAttackOptions(state,actor,legal,claw,target.id);
 expect(opts.map(x=>x.id)).toEqual(["default","bite","tail"]);
 expect(opts.find(x=>x.id==="default")?.action).toBe(claw);
 expect(fleshrakerAttackOptions(state,{...actor,templateId:"wolf"},legal,claw,target.id)).toEqual([]);
 expect(fleshrakerAttackOptions(state,actor,legal,claw,"other")).toEqual([]);
});

test("stale pending UI request must not execute after actor, target, mode, or turn changes",()=>{
 const {state,actor,target,legal}=fixture();
 const chosen=legal.find(a=>a.type==="full-attack"&&a.targetId===target.id&&a.attackId!=="bite")!;
 const input={state,actor,legal,enabled:true,mode:"attack",attackChoice:"full",damageMode:"lethal",maneuver:"normal"};
 const {result,rerender}=renderHook((x:typeof input)=>useFleshrakerAttackChoice(x),{initialProps:input});
 act(()=>{expect(result.current.resolve(chosen,target.id)).toBeNull()});
 const request={scope:result.current.prompt!.scope,targetId:target.id,variant:"bite" as const};
 act(()=>{expect(result.current.resolve(chosen,"different",{...request,targetId:"different"})).toBeNull()});
 rerender({...input,state:{...state,round:state.round+1}});
 expect(result.current.prompt).toBeNull();
 act(()=>{expect(result.current.resolve(chosen,target.id,request)).toBeNull()});
 rerender(input);
 act(()=>{result.current.resolve(chosen,target.id)});
 rerender({...input,mode:"move"});
 rerender(input);
 expect(result.current.prompt).toBeNull();
});

for(const phone of [false,true]) for(const charge of [false,true]) test(`shared tactical ActionBar ${phone?"mobile":"desktop"} ${charge?"Bote":"Total"} explicit selection`,()=>{
 const {state,actor,target,legal}=fixture(charge);
 const onAction=vi.fn<(action:CombatAction)=>void>();
 function Harness(){
   const t=useTacticalControls({combat:state,actor,legal,ownTurn:true,canActNow:true,busy:false,presenting:false,phone,hasPendingAoo:false,canReactAoo:false,onAction});
   return <><button onClick={()=>{t.setMode("attack");t.setAttackChoice(charge?"normal":"full")}}>QA modo</button>
      <ActionBar actor={actor} mode={t.effectiveMode} spellId={null} legal={legal} hint="QA" disabled={false} phone={phone} accessibleTargets targets={t.targets}
      attackChoice={t.activeAttackChoice} fleshrakerPrompt={t.fleshrakerPrompt} onFleshrakerChoice={t.onFleshrakerChoice}
      onTarget={t.handleToken} onMode={t.setMode} onAttackChoice={t.setAttackChoice} onSpell={()=>{}} onAction={onAction}/></>;
 }
 render(<Harness/>);
 fireEvent.click(screen.getByRole("button",{name:"QA modo"}));
 fireEvent.click(screen.getByRole("button",{name:/Alvo/}));
 expect(onAction).not.toHaveBeenCalled();
 const group=screen.getByRole("group",{name:"Escolher mordida ou cauda"});
 expect(group.textContent).toContain("Cauda");
 fireEvent.click(screen.getByRole("button",{name:charge?"Bote · Mordida":"Total · Mordida"}));
 expect(onAction).toHaveBeenCalledTimes(1);
 const dispatched=onAction.mock.calls[0]![0];
 expect(dispatched.attackId).toBe("bite");
 expect(dispatched.targetId).toBe(target.id);
 const after=applyAction(state,dispatched);
 expect(after.log.slice(state.log.length).filter(e=>e.type==="hit"||e.type==="miss").map(e=>e.attackId)).toEqual(["claw-left","claw-right","bite",...(charge?["fleshraker-rake"]:[])]);
});

test.each(["Arena Local","Modo História"])("ArenaClient real %s honors cancel and exact chosen legal action",title=>{
 const {state,actor,target}=fixture();
 const onAction=vi.fn<(action:CombatAction)=>void>();
 render(<ArenaClient title={title} combat={state} builds={[]} stage={1} canControl={id=>id===actor.id}
    onAction={onAction} skipInitialPlayback accessibleTargets/>);
 fireEvent.click(screen.getByRole("button",{name:/^Atacar/i}));
 fireEvent.click(screen.getByRole("button",{name:"Total"}));
 const targetList=screen.getByLabelText("Alvos ao alcance");
 fireEvent.click(within(targetList).getByRole("button",{name:/Atacar: Alvo/i}));
 expect(onAction).not.toHaveBeenCalled();
 fireEvent.click(screen.getByRole("button",{name:"Cancelar escolha de golpe"}));
 expect(screen.queryByRole("group",{name:"Escolher mordida ou cauda"})).toBeNull();
 expect(onAction).not.toHaveBeenCalled();
 fireEvent.click(within(targetList).getByRole("button",{name:/Atacar: Alvo/i}));
 fireEvent.click(screen.getByRole("button",{name:"Total · Cauda"}));
 expect(onAction).toHaveBeenCalledTimes(1);
 const dispatched=onAction.mock.calls[0]![0];
 expect(dispatched.targetId).toBe(target.id);
 expect(dispatched.sequence?.map(s=>s.attackId)).toEqual(["claw-left","claw-right","tail"]);
 expect(dispatched.sequenceCursor).toBe(0);
});
