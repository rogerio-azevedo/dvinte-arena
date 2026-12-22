/** Visual-only layouts: each authored prop corresponds to one existing blocked cell;
 * larger landmarks live outside the board. Never consulted by combat rules. */
import type { ArenaMap } from "@/lib/rules/types";
import type { SceneryProp } from "./caravan-scenery";

export type CampaignBattlePreset = "valdoria-ch02-ambush" | "valdoria-ch02-tome" | "valdoria-ch02-capataz" | "valdoria-ch03-patrol" | "valdoria-ch03-ronda" | "valdoria-ch03-guardian" | "valdoria-ch04-skeletons" | "valdoria-ch04-ghouls";
export type BattleSceneryProp = SceneryProp & { fallbackColor: number; fallbackKind?: "tree" | "building" | "rock" | "fence" | "box" | "urn" | "rails" };
export interface BattleScenerySpec {
  width: number; height: number; walls: readonly BattleSceneryProp[];
  decor: readonly BattleSceneryProp[]; floor: "road" | "yard" | "planks" | "mine" | "mineWorks" | "vault" | "crypt" | "cryptCorridor";
}
const blocked=(asset:string,x:number,y:number,color:number,kind:BattleSceneryProp["fallbackKind"]="box",yaw=0,maxHeight=.65):BattleSceneryProp=>({asset,x:x-7.5,z:y-5,width:.88,depth:.88,maxHeight,yaw,blockedCell:`${x},${y}`,fallbackColor:color,fallbackKind:kind});
const decor=(asset:string,x:number,z:number,width:number,depth:number,maxHeight:number,color:number,kind:BattleSceneryProp["fallbackKind"],yaw=0):BattleSceneryProp=>({asset,x,z,width,depth,maxHeight,yaw,fallbackColor:color,fallbackKind:kind});
const rock=(x:number,y:number)=>blocked("rock_single_B.gltf",x,y,0x767769,"rock",.2);
const stone=(x:number,y:number)=>blocked("fence_stone_straight.gltf",x,y,0x7c7763,"fence",Math.PI/2,.64);
const crate=(x:number,y:number)=>blocked("crates_stacked.gltf.glb",x,y,0x8a6745,"box",.1,.82);
const barrel=(x:number,y:number)=>blocked("barrel_small_stack.gltf.glb",x,y,0x725336,"box",.2,.74);
const pillar=(x:number,y:number)=>blocked("pillar.gltf.glb",x,y,0x827c70,"box",0,.86);
const broken=(x:number,y:number)=>blocked("wall_broken.gltf.glb",x,y,0x867f71,"fence",Math.PI/2,.65);
const tree=(x:number,z:number,yaw=0)=>decor("tree_single_A.gltf",x,z,1.5,1.5,2.2,0x456440,"tree",yaw);
const rubble=(x:number,y:number,yaw=0)=>blocked("rubble_large.gltf.glb",x,y,0x7c6351,"rock",yaw,.64);
const support=(x:number,y:number)=>blocked("wall_scaffold.gltf.glb",x,y,0x846342,"fence",Math.PI/2,.9);
const column=(x:number,y:number)=>blocked("column.gltf.glb",x,y,0x8d8981,"box",0,.86);
const urn=(x:number,y:number)=>blocked("procedural-urn",x,y,0xa66e46,"urn",0,.79);
const cave=(x:number,z:number,yaw=0)=>decor("mountain_A.gltf",x,z,2.7,2.5,1.8,0x6f6052,"rock",yaw);
const arches=(xs:number[],z:number)=>xs.map(x=>decor("wall_arched.gltf.glb",x,z,2.25,.85,1.18,0x7e7870,"fence"));
const rails=()=>decor("procedural-rails",0,6.7,5,.9,.16,0x624d3a,"rails");
export const CAMPAIGN_BATTLE_SCENERY: Record<CampaignBattlePreset,BattleScenerySpec> = {
 "valdoria-ch02-ambush":{width:16,height:11,floor:"road",walls:[stone(7,3),stone(7,4),stone(7,6),stone(7,7),rock(9,2),rock(9,8)],decor:[
   decor("building_windmill_green.gltf",3.8,-8.9,3.3,2.8,2.65,0x786b4d,"building",.3),
   tree(-10,-5),tree(-10,-1,.5),tree(-10,4,.2),tree(-5,-7.5),tree(-2,-7.5,.7),tree(8.9,-5,.5),tree(9.3,-.7),tree(9.6,4),tree(-5,7.6),tree(3,7.6),
   decor("wheelbarrow.gltf",7.9,-6.4,1.05,.85,.64,0x846144,"box",.5),
 ]},
 "valdoria-ch02-tome":{width:16,height:11,floor:"yard",walls:[crate(5,2),barrel(5,3),barrel(5,7),crate(5,8),blocked("fence_wood_straight.gltf",8,3,0x876344,"fence",Math.PI/2),blocked("fence_wood_straight.gltf",8,4,0x876344,"fence",Math.PI/2),blocked("fence_wood_straight.gltf",8,6,0x876344,"fence",Math.PI/2),blocked("fence_wood_straight.gltf",8,7,0x876344,"fence",Math.PI/2)],decor:[
   decor("building_lumbermill_green.gltf",-.8,-8.5,4.3,3.2,2.35,0x826147,"building",0),
   tree(-10,-3,.3),tree(10,-3,.5),tree(-10,3,.2),tree(10,3,.8),
   decor("crate_A_big.gltf",-4.5,-6.3,1.1,1.1,.9,0x85613e,"box"),decor("barrel.gltf",4.6,-6.5,1.05,1.05,1.0,0x76502b,"box"),
   decor("wheelbarrow.gltf",5.8,6.7,1.65,1.2,.85,0x876144,"box",-.8),
 ]},
 "valdoria-ch02-capataz":{width:16,height:11,floor:"planks",walls:[pillar(6,2),broken(6,3),pillar(6,8),pillar(9,2),broken(9,3),barrel(9,8),blocked("table_medium_broken.gltf.glb",10,5,0x745237,"box",.25,.72)],decor:[
   ...[-6,-3,0,3,6].map(x=>decor("wall_broken.gltf.glb",x,-6.5,2.4,.75,.95,0x827c70,"fence")),
   decor("building_windmill_green.gltf",-10.7,-1.8,3.8,3.5,2.45,0x786b4d,"building",1.57),
   decor("sack.gltf",-3.4,6.3,.9,.9,.62,0x9c8c65,"box"),decor("sack.gltf",-2,6.3,.9,.9,.62,0x9c8c65,"box",.55),
   decor("crates_stacked.gltf.glb",6.6,6.45,1.1,1.1,.9,0x755238,"box"),decor("barrel.gltf",8.9,3,1.05,1.05,1.05,0x795532,"box"),
 ]},
 "valdoria-ch03-patrol":{width:16,height:11,floor:"mine",walls:[support(5,2),support(5,3),support(5,7),support(5,8),blocked("resource_stone.gltf",8,4,0x76624e,"rock",.25),rubble(8,6,.5),rubble(10,2),rubble(10,8,.3)],decor:[
   decor("building_mine_green.gltf",-10.7,-2.8,3.5,3.5,2.2,0x665440,"building",1.57),
   cave(-6,-7.8,.3),cave(-3,-7.8,.4),cave(0,-7.8,.6),cave(4,-7.8,.7),cave(7.8,-7.8),cave(10,3,.5),
   rails(),decor("wheelbarrow.gltf",-5.2,6.5,1.5,1.2,.8,0x866343,"box",.35),
 ]},
 "valdoria-ch03-ronda":{width:16,height:11,floor:"mineWorks",walls:[support(6,2),crate(6,3),barrel(6,7),support(6,8),rubble(9,4,.5),blocked("rock_single_C.gltf",9,6,0x7a6955,"rock",.3,.74)],decor:[
   cave(-9.8,-3),cave(-9.8,2,.3),cave(10,3,.7),
   ...[-5,-2,1,4,7].map(x=>decor("wall_scaffold.gltf.glb",x,-6.5,1.8,.9,1.1,0x705237,"fence")),
   decor("resource_stone.gltf",-4.5,6.4,1.3,1.1,.8,0x75624b,"rock"),
   decor("crate_A_big.gltf",5.5,6.4,1.3,1.1,.8,0x886449,"box"),rails(),
 ]},
 "valdoria-ch03-guardian":{width:16,height:11,floor:"vault",walls:[pillar(6,2),rubble(6,3),support(6,8),pillar(9,2),pillar(9,8),blocked("table_medium_broken.gltf.glb",10,5,0x78553b,"box",.2,.7)],decor:[
   ...[-6,-3,0,3,6].map(x=>decor("wall_scaffold.gltf.glb",x,-6.55,2.2,.85,1.1,0x846441,"fence")),
   decor("wall_scaffold.gltf.glb",10,-1.8,2.4,3.6,1.75,0x765138,"fence",Math.PI/2),
   decor("chest.glb",10,1,1.4,1.3,.85,0x927246,"box"),decor("crate_A_big.gltf",-4.6,6.4,1.2,1.1,.88,0x88644a,"box"),rails(),
 ]},
 "valdoria-ch04-skeletons":{width:16,height:11,floor:"crypt",walls:[column(5,2),urn(5,3),urn(5,7),column(5,8),urn(8,3),urn(8,7),blocked("pillar_decorated.gltf.glb",10,2,0x8f8170,"box",0,.88),blocked("pillar_decorated.gltf.glb",10,8,0x8f8170,"box",0,.88)],decor:[
   ...arches([-6,-3,0,3,6],-6.5),
   ...[-5,-2,1,4,7].map(x=>decor("procedural-urn",x,6.5,.75,.75,.9,0xa26c4b,"urn")),
   decor("shelf_small_candles.gltf.glb",-9.2,-2,1.1,1.8,.95,0x866d4d,"box",Math.PI/2),
   decor("candle_triple.gltf.glb",9.2,2,.65,.65,.6,0xc7b47b,"box"),
 ]},
 "valdoria-ch04-ghouls":{width:16,height:11,floor:"cryptCorridor",walls:[broken(5,2),broken(5,8),column(7,3),column(7,7),urn(9,2),urn(9,8),blocked("rubble_half.gltf.glb",10,5,0x78746d,"rock",.3,.56)],decor:[
   ...arches([-6,-3,0,3,6],-6.5),
   ...[-6,-3,0,3,6].map(x=>decor("wall_broken.gltf.glb",x,6.65,2.1,.8,.8,0x77716a,"fence")),
   decor("shelf_small_candles.gltf.glb",9.2,-2.2,1.05,1.7,.95,0x846b4d,"box",Math.PI/2),
   decor("chest.glb",9.2,2.5,1.2,1.1,.83,0x7e6242,"box",Math.PI/2),
 ]},
};
export function campaignBattlePreset(encounterId?:string):CampaignBattlePreset|undefined {
 return encounterId&&Object.hasOwn(CAMPAIGN_BATTLE_SCENERY,encounterId)?encounterId as CampaignBattlePreset:undefined;
}
export function matchesCampaignBattlePreset(map:ArenaMap,preset:CampaignBattlePreset):boolean {
 const spec=CAMPAIGN_BATTLE_SCENERY[preset]; const keys=new Set(map.walls);
 return map.width===spec.width&&map.height===spec.height&&keys.size===spec.walls.length&&spec.walls.every(p=>keys.has(p.blockedCell!));
}
