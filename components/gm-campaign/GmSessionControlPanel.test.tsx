// @vitest-environment jsdom
import { render, screen, fireEvent } from "@testing-library/react";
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
