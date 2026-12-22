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
type Inspect = {view:CameraView; pan:THREE.Vector3; pointerDownAt:unknown; orbit:unknown; mousePan:unknown; pickMini:()=>string|null; pickCell:()=>{x:number,y:number}|null;};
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
