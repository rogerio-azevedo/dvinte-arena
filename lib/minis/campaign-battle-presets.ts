/** Visual-only layouts: each authored prop corresponds to one existing blocked cell;
 * larger landmarks live outside the board. Never consulted by combat rules. */
import type { ArenaMap } from "@/lib/rules/types";
import type { SceneryProp } from "./caravan-scenery";

export type CampaignBattlePreset = "valdoria-ch02-ambush" | "valdoria-ch02-tome" | "valdoria-ch02-capataz";
export type BattleSceneryProp = SceneryProp & { fallbackColor: number; fallbackKind?: "tree" | "building" | "rock" | "fence" | "box" };
export interface BattleScenerySpec {
  width: number; height: number; walls: readonly BattleSceneryProp[];
  decor: readonly BattleSceneryProp[]; floor: "road" | "yard" | "planks";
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
};
export function campaignBattlePreset(encounterId?:string):CampaignBattlePreset|undefined {
 return encounterId&&Object.hasOwn(CAMPAIGN_BATTLE_SCENERY,encounterId)?encounterId as CampaignBattlePreset:undefined;
}
export function matchesCampaignBattlePreset(map:ArenaMap,preset:CampaignBattlePreset):boolean {
 const spec=CAMPAIGN_BATTLE_SCENERY[preset]; const keys=new Set(map.walls);
 return map.width===spec.width&&map.height===spec.height&&keys.size===spec.walls.length&&spec.walls.every(p=>keys.has(p.blockedCell!));
}
