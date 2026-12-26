/** @vitest-environment jsdom */
import { afterEach,beforeEach,describe,expect,it,vi } from "vitest";
import * as THREE from "three";
import { CAMPAIGN_VALDORIA } from "@/lib/campaign/valdoria";
import type { CombatState, Position } from "@/lib/rules/types";
vi.mock("three",async(importOriginal)=>{
  const actual=await importOriginal<typeof import("three")>();
  class Renderer {
    domElement=document.createElement("canvas");
    shadowMap={enabled:false,type:0};
    capabilities={getMaxAnisotropy:()=>1};
    constructor(){
      const c=this.domElement, capture=new Set<number>();
      Object.defineProperty(c,"clientWidth",{value:1000});
      Object.defineProperty(c,"clientHeight",{value:700});
      c.getBoundingClientRect=()=>({x:0,y:0,left:0,right:1000,top:0,bottom:700,width:1000,height:700,toJSON:()=>({})});
      c.setPointerCapture=(id)=>{capture.add(id);};
      c.releasePointerCapture=(id)=>{capture.delete(id);};
      c.hasPointerCapture=(id)=>capture.has(id);
    }
    setPixelRatio(){}
    setClearColor(){}
    setSize(){}
    render(){}
    dispose(){}
  }
  return {...actual,WebGLRenderer:Renderer};
});
vi.mock("./caravan-scenery",async(importOriginal)=>{
 const actual=await importOriginal<typeof import("./caravan-scenery")>();
 return {...actual,buildCaravanScenery:vi.fn(async()=>{})};
});
import { BoardScene, type BoardSceneProps } from "./board-scene";
import type { CameraView } from "./camera-orbit";
type Inspect = {view:CameraView; pan:THREE.Vector3; pointerDownAt:unknown; drag:unknown; orbit:unknown; mousePan:unknown; pickMini:()=>string|null; pickCell:()=>{x:number,y:number}|null;};
let board:BoardScene,canvas:HTMLCanvasElement, state:Inspect;
let onSquare=vi.fn<(pos:Position)=>void>(),onToken=vi.fn<(id:string)=>void>();
function pointer(type:string,x:number,y:number,{id=1,kind="mouse",button=0,buttons=1}={}) {
 const e=new Event(type,{bubbles:true,cancelable:true});
 Object.assign(e,{clientX:x,clientY:y,pointerType:kind,pointerId:id,button,buttons});canvas.dispatchEvent(e);
}
beforeEach(()=>{
 vi.stubGlobal("ResizeObserver",class{observe(){}disconnect(){}});
 vi.stubGlobal("requestAnimationFrame",()=>1);vi.stubGlobal("cancelAnimationFrame",()=>{});
 const mount=document.createElement("div");document.body.append(mount);Object.defineProperty(mount,"clientWidth",{value:1000});Object.defineProperty(mount,"clientHeight",{value:700});
 const props:BoardSceneProps={combat:{map:CAMPAIGN_VALDORIA.chapters[0]!.encounter!.map,combatants:[]} as unknown as CombatState,scenePreset:"valdoria-caravan",highlights:[],canDragCurrent:false,fx:[],onSquare:onSquare=vi.fn<(pos:Position)=>void>(),onToken:onToken=vi.fn<(id:string)=>void>(),onDrop:()=>false};
 board=new BoardScene(mount,props);canvas=mount.querySelector("canvas")!;state=board as unknown as Inspect;
 vi.spyOn(state,"pickMini").mockReturnValue(null);vi.spyOn(state,"pickCell").mockReturnValue({x:2,y:3});
});
afterEach(()=>{board?.dispose();document.body.innerHTML="";vi.unstubAllGlobals();vi.restoreAllMocks();});
describe("scenery camera/pointer integration (real handlers, mocked renderer)",()=>{
 it("left short click selects a square, left drag orbits but does not click",()=>{
  const yaw=state.view.yaw;
  pointer("pointerdown",500,350);pointer("pointerup",502,351,{buttons:0});
  expect(onSquare).toHaveBeenCalledWith({x:2,y:3});
  pointer("pointerdown",500,350);pointer("pointermove",570,380);pointer("pointerup",570,380,{buttons:0});
  expect(state.view.yaw).not.toBe(yaw);expect(onSquare).toHaveBeenCalledTimes(1);expect(onToken).not.toHaveBeenCalled();expect(state.orbit).toBeNull();
 });
 it("right drag pans without orbiting or causing a combat action",()=>{
  const yaw=state.view.yaw,pan=state.pan.clone();
  pointer("pointerdown",500,350,{button:2,buttons:2});pointer("pointermove",550,360,{button:-1,buttons:2});pointer("pointerup",550,360,{button:2,buttons:0});
  expect(state.pan.distanceTo(pan)).toBeGreaterThan(.01);expect(state.view.yaw).toBe(yaw);expect(onSquare).not.toHaveBeenCalled();expect(state.mousePan).toBeNull();
 });
 it("two real touch-pointer events pinch without selecting, short tap still selects",()=>{
  const z=state.view.zoom;
  pointer("pointerdown",400,350,{kind:"touch",id:1});pointer("pointerdown",600,350,{kind:"touch",id:2});
  pointer("pointermove",640,350,{kind:"touch",id:2});pointer("pointerup",640,350,{kind:"touch",id:2,buttons:0});pointer("pointerup",400,350,{kind:"touch",id:1,buttons:0});
  expect(state.view.zoom).toBeLessThan(z);expect(onSquare).not.toHaveBeenCalled();
  pointer("pointerdown",500,350,{kind:"touch",id:3});pointer("pointerup",501,350,{kind:"touch",id:3,buttons:0});
  expect(onSquare).toHaveBeenCalledTimes(1);
 });
 it("wheel zoom keeps combat callbacks untouched",()=>{
  const zoom=state.view.zoom;canvas.dispatchEvent(new WheelEvent("wheel",{deltaY:-100,cancelable:true}));expect(state.view.zoom).toBeLessThan(zoom);expect(onSquare).not.toHaveBeenCalled();expect(onToken).not.toHaveBeenCalled();
 });
});

describe("standard arena camera/pointer integration without scenePreset", () => {
 it("renders ground footprint as a separate non interactive hazard group and clears it", () => {
  board.dispose();
  const mount = document.createElement("div");
  document.body.append(mount);
  Object.defineProperty(mount, "clientWidth", { value: 1000 });
  Object.defineProperty(mount, "clientHeight", { value: 700 });
  const props: BoardSceneProps = {
   combat: { map: { width: 14, height: 10, walls: [] }, combatants: [] } as unknown as CombatState,
   highlights: [], canDragCurrent: false, fx: [], onSquare, onToken, onDrop: () => false,
  };
  board = new BoardScene(mount, props);
  const internal = board as unknown as { fallImpactPreviewGroup: THREE.Group; highlightGroup: THREE.Group; flightCellMeshes: THREE.Mesh[] };
  board.update({ ...props, fallImpactPreview: { ground: 0, cells: [{x:2,y:3},{x:3,y:3}], heightFeet:20, impactDice: 2 } });
  expect(internal.fallImpactPreviewGroup.children).toHaveLength(2);
  expect(internal.fallImpactPreviewGroup.children[0]?.position.x).toBe(-4.5);
  expect(internal.fallImpactPreviewGroup.children[0]?.position.y).toBeCloseTo(0.035);
  expect(internal.highlightGroup.children).toHaveLength(0);
  expect(internal.flightCellMeshes).toHaveLength(0);
  board.update({ ...props, fallImpactPreview: null });
  expect(internal.fallImpactPreviewGroup.children).toHaveLength(0);
 });

 it("supports left-drag orbit, right-drag pan, middle-drag orbit, and short clicks without scenePreset", () => {
  board.dispose();
  const mount = document.createElement("div");
  document.body.append(mount);
  Object.defineProperty(mount, "clientWidth", { value: 1000 });
  Object.defineProperty(mount, "clientHeight", { value: 700 });

  const arenaOnSquare = vi.fn<(pos: Position) => void>();
  const arenaOnToken = vi.fn<(id: string) => void>();
  const arenaOnDrop = vi.fn<(pos: Position) => boolean>(() => true);
  const arenaProps: BoardSceneProps = {
   combat: {
    map: { width: 14, height: 10, walls: ["5,5"] },
    combatants: [],
   } as unknown as CombatState,
   highlights: [],
   canDragCurrent: true,
   currentId: "hero-1",
   fx: [],
   onSquare: arenaOnSquare,
   onToken: arenaOnToken,
   onDrop: arenaOnDrop,
  };

  board = new BoardScene(mount, arenaProps);
  canvas = mount.querySelector("canvas")!;
  state = board as unknown as Inspect;
  const pickMiniSpy = vi.spyOn(state, "pickMini").mockReturnValue(null);
  vi.spyOn(state, "pickCell").mockReturnValue({ x: 3, y: 4 });

  // Left short click selects square
  pointer("pointerdown", 500, 350);
  pointer("pointerup", 502, 351, { buttons: 0 });
  expect(arenaOnSquare).toHaveBeenCalledWith({ x: 3, y: 4 });

  // Left drag on background/square orbits perspective without selecting square
  const yawBeforeLeft = state.view.yaw;
  const pitchBeforeLeft = state.view.pitch;
  pointer("pointerdown", 500, 350);
  pointer("pointermove", 580, 410);
  pointer("pointerup", 580, 410, { buttons: 0 });
  expect(state.view.yaw).not.toBe(yawBeforeLeft);
  expect(state.view.pitch).not.toBe(pitchBeforeLeft);
  expect(arenaOnSquare).toHaveBeenCalledTimes(1);
  expect(arenaOnToken).not.toHaveBeenCalled();
  expect(state.orbit).toBeNull();

  // Right drag pans around the map without orbiting or clicking
  const yawBeforeRight = state.view.yaw;
  const panBeforeRight = state.pan.clone();
  pointer("pointerdown", 500, 350, { button: 2, buttons: 2 });
  pointer("pointermove", 560, 380, { button: -1, buttons: 2 });
  pointer("pointerup", 560, 380, { button: 2, buttons: 0 });
  expect(state.pan.distanceTo(panBeforeRight)).toBeGreaterThan(0.01);
  expect(state.view.yaw).toBe(yawBeforeRight);
  expect(arenaOnSquare).toHaveBeenCalledTimes(1);
  expect(state.mousePan).toBeNull();

  // Middle drag orbits without panning
  const yawBeforeMiddle = state.view.yaw;
  const panBeforeMiddle = state.pan.clone();
  pointer("pointerdown", 500, 350, { button: 1, buttons: 4 });
  pointer("pointermove", 560, 350, { button: -1, buttons: 4 });
  pointer("pointerup", 560, 350, { button: 1, buttons: 0 });
  expect(state.view.yaw).not.toBe(yawBeforeMiddle);
  expect(state.pan.distanceTo(panBeforeMiddle)).toBe(0);
  expect(state.orbit).toBeNull();

  // Left drag on a non-active token orbits without triggering onToken
  pickMiniSpy.mockReturnValue("enemy-1");
  const yawBeforeEnemyDrag = state.view.yaw;
  pointer("pointerdown", 500, 350);
  pointer("pointermove", 570, 380);
  pointer("pointerup", 570, 380, { buttons: 0 });
  expect(state.view.yaw).not.toBe(yawBeforeEnemyDrag);
  expect(arenaOnToken).not.toHaveBeenCalled();

  // Short click on non-active token still selects/attacks token
  pointer("pointerdown", 500, 350);
  pointer("pointerup", 501, 351, { buttons: 0 });
  expect(arenaOnToken).toHaveBeenCalledWith("enemy-1");

  // Left drag on active draggable hero starts token drag instead of orbiting
  pickMiniSpy.mockReturnValue("hero-1");
  const yawBeforeHeroDrag = state.view.yaw;
  pointer("pointerdown", 500, 350);
  pointer("pointermove", 570, 380);
  expect(state.drag).not.toBeNull();
  expect(state.orbit).toBeNull();
  expect(state.view.yaw).toBe(yawBeforeHeroDrag);

  // Right-click during hero drag cancels drag and pans cleanly
  const panBeforeCancel = state.pan.clone();
  pointer("pointerdown", 570, 380, { button: 2, buttons: 2 });
  expect(state.drag).toBeNull();
  pointer("pointermove", 630, 410, { button: -1, buttons: 2 });
  pointer("pointerup", 630, 410, { button: 2, buttons: 0 });
  expect(state.pan.distanceTo(panBeforeCancel)).toBeGreaterThan(0.01);
  expect(state.mousePan).toBeNull();
 });
});
