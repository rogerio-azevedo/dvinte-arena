// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ArenaClient } from "@/components/ArenaClient";
import { startArenaCombat } from "@/lib/game/arena-session";
import { generateCharacter } from "@/lib/game/generate-character";
import { equipItemByInstance } from "@/lib/game/inventory";
import { applyEconomyCommand } from "@/lib/server/economy";
import { buildSandboxSnapshot } from "@/lib/server/arena-sandbox/snapshot";
import { createSandboxMajorCloakContext } from "@/lib/server/arena-sandbox/major-cloak";
import { arenaPayload } from "@/lib/server/arena-payload";
import type { CombatAction } from "@/lib/rules/types";
import type { ArenaRecord } from "@/lib/server/models";

const env = vi.hoisted(() => ({phone: false}));
vi.mock("./usePhone", () => ({usePhone: () => env.phone}));
vi.mock("@/components/ArenaBoard3D", () => ({ArenaBoard3D: () => <div/>}));
vi.mock("@/lib/client/dice-style", () => ({useMyDiceStyle: () => ({style:null})}));
afterEach(()=>{cleanup();env.phone=false;});

function fixture() {
  const base={...generateCharacter({classId:"cleric",level:13,seed:4404}),goldCp:15_000_000};
  const purchase=applyEconomyCommand(base,{action:"buy",itemId:"cloak-of-displacement-major",quantity:1});
  if(!purchase.ok||!purchase.ledgerEntry?.instanceId)throw Error("Manto QA ausente.");
  const equipped=equipItemByInstance(purchase.build,{instanceId:purchase.ledgerEntry.instanceId,slot:"shoulders"});
  if(!equipped.ok)throw Error(equipped.error);
  const hero=buildSandboxSnapshot({ownerId:"owner-a", sourceBuild:equipped.build});
  const ally=buildSandboxSnapshot({ownerId:"owner-b",sourceBuild:generateCharacter({classId:"fighter",level:13,seed:4405})});
  const builds=[hero,ally];
  const contextId="arena-cloak-ui";
  const combat=startArenaCombat({builds,stage:1,seed:4404,autoMonsters:false,roundItemContext:createSandboxMajorCloakContext(contextId,builds)}).combat;
  combat.turnIndex=combat.initiative.findIndex(i=>i.id===hero.id);
  const record={id:contextId, mode:"multiplayer", progressionPolicy:"sandbox", stage:1, title:"QA", builds, combat,
    damageHistory:{},trades:[]} as unknown as ArenaRecord;
  return {hero,ally,record};
}

describe("Manto online — controles do ArenaClient",()=>{
  it.each([false,true])("desktop/mobile %s: controle em Sandbox Coop despacha instância e etapa do dono",phone=>{
    env.phone=phone;
    const {hero,record}=fixture();
    const ownerView=arenaPayload(record,"owner-a");
    const onAction=vi.fn<(a:CombatAction)=>void>();
    render(<ArenaClient title="QA Manto" combat={ownerView.combat} builds={ownerView.builds} stage={1}
      sandbox sheetContext="arena-coop" canControl={id=>id===hero.id} you="owner-a" onAction={onAction} skipInitialPlayback/>);
    expect(screen.getByTestId("major-cloak-control").textContent).toContain("15/15 rodadas");
    fireEvent.click(screen.getByRole("button",{name:"Ativar manto"}));
    expect(onAction).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      type:"major-cloak-command",actorId:hero.id,itemId:hero.inventoryInstances!.find(i=>i.boundSlot==="shoulders")!.instanceId,
      armed:true,roundItemEncounterId:"arena-cloak-ui:stage:1",
    }));
  });
  it("aliado não recebe controle nem saldo",()=>{
    const {ally,record}=fixture();
    const allyView=arenaPayload(record,"owner-b");
    render(<ArenaClient title="QA Manto" combat={allyView.combat} builds={allyView.builds} stage={1} sandbox
      sheetContext="arena-coop" canControl={id=>id===ally.id} you="owner-b" onAction={vi.fn()} skipInitialPlayback/>);
    expect(screen.queryByTestId("major-cloak-control")).toBeNull();
  });
});
