import { describe, expect, test } from "vitest";
import { generateCharacter } from "@/lib/game/generate-character";
import { equipItemByInstance } from "@/lib/game/inventory";
import { applyEconomyCommand } from "@/lib/server/economy";
import { combatantFromBuild } from "@/lib/game/build-character";
import { startCombat } from "@/lib/rules/combat/engine";
import { createMesaMajorCloakContext } from "./major-cloak-pilot";
import { makeCombatant } from "@/lib/rules/combat/factory";

function fixture() {
  const base={...generateCharacter({classId:"cleric",level:13,seed:4404}),id:"pc-a",ownerId:"owner-a",goldCp:15_000_000};
  const p=applyEconomyCommand(base,{action:"buy",itemId:"cloak-of-displacement-major",quantity:1});
  if(!p.ok||!p.ledgerEntry?.instanceId)throw Error("Item fixture ausente");
  const equipped=equipItemByInstance(p.build,{instanceId:p.ledgerEntry.instanceId,slot:"shoulders"});
  if(!equipped.ok)throw Error(equipped.error);
  const actor=combatantFromBuild(equipped.build,{x:2,y:2});
  const foe=makeCombatant({id:"orc",name:"Orc",team:"monsters",position:{x:5,y:2},hp:20,bab:1,
    abilities:{str:10,dex:10,con:10,int:10,wis:10,cha:10},attacks:[]});
  const combat=startCombat({party:[actor],monsters:[foe],map:{width:12,height:10,walls:[]},seed:4404});
  const campaignId="campaign-a";
  const first=createMesaMajorCloakContext({campaignId,runId:"run-a",combat,priorRuns:[]})!;
  const instance=p.ledgerEntry.instanceId;
  first.ledgers[instance]!.chargedRoundIds=["run-a:pc-a:1"];
  combat.roundItemContext=first;
  const priorA={id:"run-a",status:"finished" as const,data:{combat}};
  return {campaignId,instance,combat,priorA};
}
describe("Histórico autoritativo do piloto Mesa do manto",()=>{
  test("reaproveita só prefixo monotônico, conserva uso se portador mudou, recusa bifurcação e run pausado",()=>{
    const {campaignId,instance,combat,priorA}=fixture();
    const next=structuredClone(combat);
    const nextActor=next.combatants.find(c=>c.id==="pc-a")!;
    nextActor.id="pc-b";nextActor.ownerId="owner-b"; // mesma instância física foi transferida entre encontros
    const newContext=createMesaMajorCloakContext({campaignId,runId:"run-b",combat:next,priorRuns:[priorA]})!;
    expect(newContext.ledgers[instance]!.chargedRoundIds).toEqual(["run-a:pc-a:1"]);
    expect(newContext.ledgers[instance]!.active).toBe(false);
    newContext.ledgers[instance]!.chargedRoundIds=["run-a:pc-a:1","run-b:pc-b:1"];
    next.roundItemContext=newContext;
    const priorB={id:"run-b",status:"finished" as const,data:{combat:next}};
    const resume=createMesaMajorCloakContext({campaignId,runId:"run-c",combat:next,priorRuns:[priorB,priorA]})!;
    expect(resume.ledgers[instance]!.chargedRoundIds).toEqual(["run-a:pc-a:1","run-b:pc-b:1"]);
    expect(()=>createMesaMajorCloakContext({campaignId,runId:"run-c",combat:next,priorRuns:[{...priorB,status:"paused"},priorA]})).toThrow(/ativo/);
    priorB.data.combat.roundItemContext!.ledgers[instance]!.chargedRoundIds=["forged"];
    expect(()=>createMesaMajorCloakContext({campaignId,runId:"run-c",combat:next,priorRuns:[priorB,priorA]})).toThrow(/divergente/);
  });
});
