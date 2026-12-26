// @vitest-environment jsdom
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { GmSessionControlPanel } from "./GmSessionControlPanel";
import { DEFAULT_GM_CAMPAIGN_SETTINGS, type GmSessionSnapshot } from "@/lib/game/gm-campaign/types";
import { gmSessionCommandSchema } from "@/lib/game/gm-campaign/schemas";
vi.mock("@/components/compendium/CompendiumContext", () => ({
  useCompendium: () => ({openSearch: vi.fn()}),
}));
vi.mock("./SessionCopilotBar", () => ({SessionCopilotBar: () => null}));
vi.mock("./SessionDelegationPanel", () => ({SessionDelegationPanel: () => null}));
vi.mock("./MapRefPicker", () => ({MapRefPicker: () => null}));

test("descanso pela direção da Mesa GM preserva efeito duradouro e não equivale a limpeza forçada", () => {
  const snapshot = {
    campaignId:"qa-camp",campaignTitle:"QA",sessionId:"qa-session",phase:"scene", revision:1,
    you:"gm",viewerRole:"gm",settings:DEFAULT_GM_CAMPAIGN_SETTINGS,viewingAsPlayer:false,
    members:[],events:[],publishedEncounters:[],encounter:null,
    scene:{mapPresetId:"blank:grid",mapRef:{kind:"blank",mode:"grid",width:12,height:10},sceneMode:"tactical",
      sceneNpcs:[],sceneClues:[],sceneTraps:[],sceneId:"qa-scene",title:"QA",map:{width:12,height:10,walls:[]},
      party:[],placements:{},partyAlerted:true,activeAmbientLoops:[],ambientVolume:0.3,liveCue:null,checks:[]},
  } satisfies GmSessionSnapshot;
  const onSend=vi.fn(async()=>undefined);
  const noop=()=>undefined;
  render(<GmSessionControlPanel snapshot={snapshot} busy={false} pickingMoveTargetId={null}
    onTogglePickMoveTarget={noop} pickingSoundOrigin={false} customSoundOrigin={{x:2,y:2}}
    onTogglePickSoundOrigin={noop} gmFogContour={false} onToggleGmFogContour={noop}
    visionTool={null} onSelectVisionTool={noop} onInspectAsHero={noop} onOpenWrapUp={noop} onSend={onSend}/>);
  fireEvent.click(screen.getByRole("button",{name:/Descanso completo/}));
  expect(onSend).toHaveBeenCalledWith({type:"rest_party",fullHeal:true,clearConditions:false});
  expect(gmSessionCommandSchema.parse({type:"rest_party"})).toMatchObject({clearConditions:false});
  expect(gmSessionCommandSchema.parse({type:"rest_party",clearConditions:true})).toMatchObject({clearConditions:true});
});

test("controle de Visão permite marcar e revogar o observador, não força revelar a toda mesa", async () => {
  cleanup();
  const {makeCombatant}=await import("@/lib/rules/combat/factory");
  const {startCombat}=await import("@/lib/rules/combat/engine");
  const {createInitialSessionVisionState}=await import("@/lib/rules/vision");
  const {projectSessionSnapshot}=await import("@/lib/game/gm-campaign/projection");
  const {buildSessionSceneState}=await import("@/lib/game/gm-campaign/engine");
  const {DEFAULT_BLANK_GRID_MAP_REF}=await import("@/lib/game/gm-campaign/map-ref");
  const create=(id:string,name:string,team:"party"|"monsters",x:number)=>makeCombatant({id,name,team,position:{x,y:3},hp:20,bab:1,
      abilities:{str:10,dex:10,con:10,int:10,wis:10,cha:10},attacks:[]});
  const combat=startCombat({party:[create("hero-a","Alden","party",2),create("hero-b","Lyra","party",3)],
    monsters:[create("enemy","Furtivo","monsters",5)],seed:12,map:{width:12,height:10,walls:[]}});
  const vision=createInitialSessionVisionState({enabled:true,mode:"individual",ambientLight:"bright"});
  vision.stealthedUnits={enemy:{hideTotal:30,spottedByHeroIds:["hero-b"]}};
  const scene=buildSessionSceneState(DEFAULT_BLANK_GRID_MAP_REF,[],12);
  const snapshot=projectSessionSnapshot({campaignId:"qa",campaignTitle:"QA",sessionId:"qa",revision:1,phase:"combat",viewerRole:"gm",
    viewerUserId:"gm",settings:DEFAULT_GM_CAMPAIGN_SETTINGS,members:[],scene,
    run:{schemaVersion:1,encounterId:"enc",revisionId:"rev",revisionNumber:1,title:"QA",mapPresetId:"blank:grid",combat,
      unitControl:{},hiddenUnits:[],creatureSnapshots:{},vision},publishedEncounters:[],events:[],nowMs:1000});
  if(snapshot.viewerRole!=="gm") throw Error("fixture inválida");
  const noop=()=>undefined;const onSend=vi.fn(async()=>undefined);
  render(<GmSessionControlPanel snapshot={snapshot} busy={false} pickingMoveTargetId={null}
    onTogglePickMoveTarget={noop} pickingSoundOrigin={false} customSoundOrigin={{x:2,y:2}}
    onTogglePickSoundOrigin={noop} gmFogContour={false} onToggleGmFogContour={noop}
    visionTool={null} onSelectVisionTool={noop} onInspectAsHero={noop} onOpenWrapUp={noop} onSend={onSend}/>);
  fireEvent.click(screen.getByRole("button",{name:"Visão"}));
  const mark=screen.getByRole("button",{name:"Alden: marcar detecção de Furtivo"});
  const revoke=screen.getByRole("button",{name:"Lyra: revogar detecção de Furtivo"});
  expect(mark.getAttribute("aria-pressed")).toBe("false");
  expect(revoke.getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(mark);fireEvent.click(revoke);
  expect(onSend).toHaveBeenCalledWith({type:"vision_set_spotted",combatantId:"enemy",observerId:"hero-a",spotted:true});
  expect(onSend).toHaveBeenCalledWith({type:"vision_set_spotted",combatantId:"enemy",observerId:"hero-b",spotted:false});
});
