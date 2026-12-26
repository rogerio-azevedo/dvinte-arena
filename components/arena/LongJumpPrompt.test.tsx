// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { VERTICAL_LONG_JUMP_ARENA_MAP } from "@/lib/game/arena-vertical-map";
import { playbackSteps, positionsBeforePlayback } from "@/lib/game/dice-feed";
import { applyAction, currentActor, getLegalActions, startCombat } from "@/lib/rules/combat/engine";
import { makeCombatant } from "@/lib/rules/combat/factory";
import { ClimbPrompt, groupClimbActions } from "./ClimbPrompt";
afterEach(cleanup);

describe("Salto horizontal — preview fiel e replay", () => {
  it.each([false, true])("CD e custo de pista (mobile=%s)", (phone) => {
    const hero = makeCombatant({ id:"pc",name:"Saltador",team:"party",position:{x:0,y:3},hp:30,speed:30,bab:3,
      abilities:{str:12,dex:12,con:12,int:10,wis:10,cha:10},jump:100,jumpRanks:4,attacks:[] });
    hero.initiativeBonus=100;
    const foe=makeCombatant({ id:"foe",name:"Oponente",team:"monsters",position:{x:12,y:8},hp:20,bab:1,
      abilities:{str:12,dex:10,con:12,int:10,wis:10,cha:10},attacks:[] });
    foe.initiativeBonus=-100;
    const initial=startCombat({ seed:9,party:[hero],monsters:[foe],map:VERTICAL_LONG_JUMP_ARENA_MAP,rulesVersion:"tactics-v2" });
    const run=getLegalActions(initial,"pc").find(a=>a.type==="move"&&a.destination?.x===4&&a.destination.y===3)!;
    const state=applyAction(initial,run);
    const before=structuredClone(state), actor=currentActor(state);
    const groups=groupClimbActions(state,getLegalActions(state,actor.id));
    const group=groups.find(g=>g.actions[0]?.type==="long-jump")!;
    const onConfirm=vi.fn();
    render(<ClimbPrompt actor={actor} combat={state} groups={groups} selectedEdgeId={group.edgeId} phone={phone}
      onSelectEdge={()=>{}} onConfirm={onConfirm} onCancel={()=>{}} />);
    const dialog=screen.getByRole("dialog",{name:"Confirmar Salto horizontal"});
    expect(dialog.textContent).toContain("Corrida reta de 6 m comprovada");
    expect(dialog.textContent).toContain("CD 10");
    expect(dialog.textContent).toContain("Custo 3 m");
    expect(dialog.textContent).toContain("pouso curto");
    expect(state).toEqual(before);
    fireEvent.click(screen.getByRole("button",{name:/Confirmar salto horizontal/}));
    expect(onConfirm).toHaveBeenCalledExactlyOnceWith(group.actions[0]);
    const after=applyAction(state,group.actions[0]!);
    const events=after.log.slice(state.log.length);
    expect(positionsBeforePlayback(after.combatants,events)[actor.id]).toEqual({x:4,y:3});
    expect(playbackSteps(events,after.combatants)).toMatchObject([
      {kind:"batch",batch:{stages:[{kind:"skill",dc:10,outcome:"success",label:"Saltador · Saltar"}]}},
      {kind:"move",tag:"long-jump",path:[{x:4,y:3},{x:6,y:3}]},
    ]);
  });
});
