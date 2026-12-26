/** Visual-only layouts: each authored prop corresponds to one existing blocked cell;
 * larger landmarks live outside the board. Never consulted by combat rules. */
import type { ArenaMap } from "@/lib/rules/types";
import type { SceneryProp } from "./caravan-scenery";

export type CampaignBattlePreset =
  | "valdoria-ch02-ambush"
  | "valdoria-ch02-tome"
  | "valdoria-ch02-capataz"
  | "valdoria-ch03-patrol"
  | "valdoria-ch03-ronda"
  | "valdoria-ch03-guardian"
  | "valdoria-ch04-skeletons"
  | "valdoria-ch04-ghouls"
  | "valdoria-ch05-gallery"
  | "valdoria-ch05-blockade"
  | "valdoria-ch05-captain"
  | "valdoria-ch06-scouts"
  | "valdoria-ch06-rescue"
  | "valdoria-ch06-predator"
  | "valdoria-ch07-bats"
  | "valdoria-ch07-gargoyles"
  | "valdoria-ch08-orcs"
  | "valdoria-ch08-ogre"
  | "valdoria-ch09-ochre"
  | "valdoria-ch09-cube"
  | "valdoria-ch10-gate"
  | "valdoria-ch10-spectres"
  | "valdoria-ch11-bronze"
  | "valdoria-ch11-sineiro"
  | "valdoria-ch12-shades"
  | "valdoria-ch12-guardian";
export type BattleSceneryProp = SceneryProp & {
  fallbackColor: number;
  fallbackKind?: "tree" | "building" | "rock" | "fence" | "box" | "urn" | "rails" | "wagon" | "root";
};
export interface BattleScenerySpec {
  width: number; height: number; walls: readonly BattleSceneryProp[];
  decor: readonly BattleSceneryProp[];
  floor:
    | "road"
    | "yard"
    | "planks"
    | "mine"
    | "mineWorks"
    | "vault"
    | "crypt"
    | "cryptCorridor"
    | "galleryStone"
    | "bridgeDeck"
    | "archiveStone"
    | "forestTrail"
    | "forestNest"
    | "gorgeSlate"
    | "fortressKeep"
    | "aqueductStone"
    | "citySquare"
    | "bellTower"
    | "abyssCavern";
}
const blockedAt=(w:number,h:number,asset:string,x:number,y:number,color:number,kind:BattleSceneryProp["fallbackKind"]="box",yaw=0,maxHeight=.65):BattleSceneryProp=>({asset,x:x+.5-w/2,z:y+.5-h/2,width:.88,depth:.88,maxHeight,yaw,blockedCell:`${x},${y}`,fallbackColor:color,fallbackKind:kind});
const blocked=(asset:string,x:number,y:number,color:number,kind:BattleSceneryProp["fallbackKind"]="box",yaw=0,maxHeight=.65):BattleSceneryProp=>blockedAt(16,11,asset,x,y,color,kind,yaw,maxHeight);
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
 "valdoria-ch05-gallery":{
   width:20,height:14,floor:"galleryStone",
   walls:[
     // Moldura oeste da entrada e corredor estreito até x=7 (paredes opacas altas)
     blockedAt(20,14,"wall_broken.gltf.glb",1,4,0x6e737b,"fence",0,1.2),
     blockedAt(20,14,"wall_broken.gltf.glb",2,4,0x6e737b,"fence",0,1.2),
     blockedAt(20,14,"wall_broken.gltf.glb",3,4,0x6e737b,"fence",0,1.2),
     blockedAt(20,14,"pillar.gltf.glb",4,4,0x757b84,"box",0,1.28),
     blockedAt(20,14,"wall_broken.gltf.glb",4,5,0x6e737b,"fence",0,1.2),
     blockedAt(20,14,"wall_broken.gltf.glb",5,5,0x6e737b,"fence",0,1.2),
     blockedAt(20,14,"wall_broken.gltf.glb",1,9,0x6e737b,"fence",0,1.2),
     blockedAt(20,14,"wall_broken.gltf.glb",2,9,0x6e737b,"fence",0,1.2),
     blockedAt(20,14,"wall_broken.gltf.glb",3,9,0x6e737b,"fence",0,1.2),
     blockedAt(20,14,"pillar.gltf.glb",4,9,0x757b84,"box",0,1.28),
     blockedAt(20,14,"wall_broken.gltf.glb",4,8,0x6e737b,"fence",0,1.2),
     blockedAt(20,14,"wall_broken.gltf.glb",5,8,0x6e737b,"fence",0,1.2),
     // Curvas em L norte/sul em x=6
     blockedAt(20,14,"pillar.gltf.glb",6,2,0x757b84,"box",0,1.28),
     blockedAt(20,14,"wall_broken.gltf.glb",6,3,0x6e737b,"fence",Math.PI/2,1.2),
     blockedAt(20,14,"wall_broken.gltf.glb",6,4,0x6e737b,"fence",Math.PI/2,1.2),
     blockedAt(20,14,"pillar.gltf.glb",6,5,0x757b84,"box",0,1.28),
     blockedAt(20,14,"pillar.gltf.glb",6,8,0x757b84,"box",0,1.28),
     blockedAt(20,14,"wall_broken.gltf.glb",6,9,0x6e737b,"fence",Math.PI/2,1.2),
     blockedAt(20,14,"wall_broken.gltf.glb",6,10,0x6e737b,"fence",Math.PI/2,1.2),
     blockedAt(20,14,"pillar.gltf.glb",6,11,0x757b84,"box",0,1.28),
     // Paredão central opaco em x=8
     blockedAt(20,14,"pillar.gltf.glb",8,4,0x757b84,"box",0,1.3),
     blockedAt(20,14,"wall_arched.gltf.glb",8,5,0x6e737b,"fence",Math.PI/2,1.24),
     blockedAt(20,14,"wall_broken.gltf.glb",8,6,0x6e737b,"fence",Math.PI/2,1.24),
     blockedAt(20,14,"wall_broken.gltf.glb",8,7,0x6e737b,"fence",Math.PI/2,1.24),
     blockedAt(20,14,"wall_arched.gltf.glb",8,8,0x6e737b,"fence",Math.PI/2,1.24),
     blockedAt(20,14,"pillar.gltf.glb",8,9,0x757b84,"box",0,1.3),
     // Pilares internos da câmara central (x=9..13)
     blockedAt(20,14,"column.gltf.glb",10,5,0x7e838b,"box",0,1.28),
     blockedAt(20,14,"column.gltf.glb",10,8,0x7e838b,"box",0,1.28),
     // Divisória em arcos entre câmara central e câmara leste (x=14)
     blockedAt(20,14,"pillar.gltf.glb",14,2,0x757b84,"box",0,1.28),
     blockedAt(20,14,"wall_broken.gltf.glb",14,3,0x6e737b,"fence",Math.PI/2,1.2),
     blockedAt(20,14,"wall_broken.gltf.glb",14,4,0x6e737b,"fence",Math.PI/2,1.2),
     blockedAt(20,14,"pillar_decorated.gltf.glb",14,5,0x7e838b,"box",0,1.3),
     blockedAt(20,14,"pillar_decorated.gltf.glb",14,8,0x7e838b,"box",0,1.3),
     blockedAt(20,14,"wall_broken.gltf.glb",14,9,0x6e737b,"fence",Math.PI/2,1.2),
     blockedAt(20,14,"wall_broken.gltf.glb",14,10,0x6e737b,"fence",Math.PI/2,1.2),
     blockedAt(20,14,"pillar.gltf.glb",14,11,0x757b84,"box",0,1.28),
     // Paredes da segunda câmara rumo à saída leste
     blockedAt(20,14,"wall_broken.gltf.glb",15,4,0x6e737b,"fence",0,1.2),
     blockedAt(20,14,"wall_broken.gltf.glb",16,4,0x6e737b,"fence",0,1.2),
     blockedAt(20,14,"pillar.gltf.glb",17,4,0x757b84,"box",0,1.28),
     blockedAt(20,14,"wall_broken.gltf.glb",15,9,0x6e737b,"fence",0,1.2),
     blockedAt(20,14,"wall_broken.gltf.glb",16,9,0x6e737b,"fence",0,1.2),
     blockedAt(20,14,"pillar.gltf.glb",17,9,0x757b84,"box",0,1.28),
     // Obstáculos baixos (transparentes à visão e luz)
     blockedAt(20,14,"rubble_half.gltf.glb",11,4,0x727479,"rock",.25,.5),
     blockedAt(20,14,"crates_stacked.gltf.glb",12,6,0x7c5d41,"box",.15,.58),
     blockedAt(20,14,"barrel_small_stack.gltf.glb",11,9,0x6c4f36,"box",.3,.56),
   ],
   decor:[
     ...[-8,-5,-2,1,4,7].map(x=>decor("wall_arched.gltf.glb",x,-8.1,2.2,.85,1.3,0x696e77,"fence")),
     ...[-8,-5,-2,1,4,7].map(x=>decor("wall_arched.gltf.glb",x,8.1,2.2,.85,1.3,0x696e77,"fence")),
     decor("mountain_A.gltf",-11.8,-4.5,2.4,2.4,1.9,0x585d66,"rock",.4),
     decor("mountain_A.gltf",-11.8,4.5,2.4,2.4,1.9,0x585d66,"rock",1.1),
     decor("rubble_large.gltf.glb",11.4,-4.2,1.6,1.6,1.1,0x676b73,"rock",.2),
     decor("rubble_large.gltf.glb",11.4,4.2,1.6,1.6,1.1,0x676b73,"rock",.8),
     decor("barrel.gltf",-11.1,-1.5,1.0,1.0,.9,0x6d5036,"box"),
     decor("candle_triple.gltf.glb",11.1,1.6,.65,.65,.6,0xc9b37a,"box"),
   ],
 },
 "valdoria-ch05-blockade":{
   width:18,height:12,floor:"bridgeDeck",
   walls:[
     // Pilares de pedra e guaritas da passarela da ponte (opacos)
     blockedAt(18,12,"pillar_decorated.gltf.glb",6,2,0x7f8288,"box",0,1.26),
     blockedAt(18,12,"pillar_decorated.gltf.glb",6,9,0x7f8288,"box",0,1.26),
     blockedAt(18,12,"wall_broken.gltf.glb",8,2,0x777b82,"fence",Math.PI/2,1.22),
     blockedAt(18,12,"pillar.gltf.glb",8,3,0x7f8288,"box",0,1.26),
     blockedAt(18,12,"pillar.gltf.glb",8,8,0x7f8288,"box",0,1.26),
     blockedAt(18,12,"wall_broken.gltf.glb",8,9,0x777b82,"fence",Math.PI/2,1.22),
     blockedAt(18,12,"column.gltf.glb",13,2,0x82868c,"box",0,1.26),
     blockedAt(18,12,"column.gltf.glb",13,9,0x82868c,"box",0,1.26),
     // Carroça parada com cobertura baixa e suprimentos (transparentWalls)
     blockedAt(18,12,"procedural-wagon-north",10,5,0x7a573a,"wagon",0,.72),
     blockedAt(18,12,"procedural-wagon-south",10,6,0x7a573a,"wagon",Math.PI,.72),
     blockedAt(18,12,"crates_stacked.gltf.glb",10,4,0x846243,"box",.15,.58),
     blockedAt(18,12,"barrel_small_stack.gltf.glb",11,7,0x6e4f34,"box",.25,.56),
     blockedAt(18,12,"wheelbarrow.gltf",5,8,0x805d3f,"box",.5,.58),
   ],
   decor:[
     // Parapeitos de pedra da ponte ao longo do Rio Cinzento (fora da grade 18x12)
     ...[-7.5,-4.5,-1.5,1.5,4.5,7.5].map(x=>decor("fence_stone_straight.gltf",x,-6.85,2.4,.7,.95,0x7b7e84,"fence",0)),
     ...[-7.5,-4.5,-1.5,1.5,4.5,7.5].map(x=>decor("fence_stone_straight.gltf",x,6.85,2.4,.7,.95,0x7b7e84,"fence",0)),
     decor("wall_arched.gltf.glb",-10.3,-3.6,2.1,.85,1.25,0x767a80,"fence",Math.PI/2),
     decor("wall_arched.gltf.glb",-10.3,3.6,2.1,.85,1.25,0x767a80,"fence",Math.PI/2),
     decor("wall_arched.gltf.glb",10.3,-3.6,2.1,.85,1.25,0x767a80,"fence",Math.PI/2),
     decor("wall_arched.gltf.glb",10.3,3.6,2.1,.85,1.25,0x767a80,"fence",Math.PI/2),
     decor("rock_single_A.gltf",-10.6,-6.2,1.6,1.6,1.15,0x686e75,"rock",.3),
     decor("rock_single_B.gltf",10.6,6.2,1.6,1.6,1.15,0x686e75,"rock",.7),
     decor("tree_single_A.gltf",11.4,-4.8,1.5,1.5,2.1,0x3c5244,"tree",.2),
     decor("tree_single_B.gltf",11.4,4.8,1.5,1.5,2.1,0x3c5244,"tree",.9),
   ],
 },
 "valdoria-ch05-captain":{
   width:18,height:12,floor:"archiveStone",
   walls:[
     // Colunas do vestíbulo
     blockedAt(18,12,"column.gltf.glb",4,2,0x807970,"box",0,1.28),
     blockedAt(18,12,"column.gltf.glb",4,9,0x807970,"box",0,1.28),
     // Parede maciça central separando corredores norte e sul
     blockedAt(18,12,"pillar.gltf.glb",6,5,0x777067,"box",0,1.3),
     blockedAt(18,12,"pillar.gltf.glb",6,6,0x777067,"box",0,1.3),
     blockedAt(18,12,"wall_broken.gltf.glb",7,5,0x726b62,"fence",0,1.25),
     blockedAt(18,12,"wall_broken.gltf.glb",7,6,0x726b62,"fence",0,1.25),
     blockedAt(18,12,"wall_broken.gltf.glb",8,5,0x726b62,"fence",0,1.25),
     blockedAt(18,12,"wall_broken.gltf.glb",8,6,0x726b62,"fence",0,1.25),
     blockedAt(18,12,"pillar.gltf.glb",9,5,0x777067,"box",0,1.3),
     blockedAt(18,12,"pillar.gltf.glb",9,6,0x777067,"box",0,1.3),
     // Divisória da sala do arquivo com entrada central e flancos abertos
     blockedAt(18,12,"pillar_decorated.gltf.glb",11,3,0x82796e,"box",0,1.3),
     blockedAt(18,12,"wall_arched.gltf.glb",11,4,0x756e65,"fence",Math.PI/2,1.25),
     blockedAt(18,12,"wall_arched.gltf.glb",11,7,0x756e65,"fence",Math.PI/2,1.25),
     blockedAt(18,12,"pillar_decorated.gltf.glb",11,8,0x82796e,"box",0,1.3),
     // Mobiliário baixo e caixotes do arquivo (transparentWalls)
     blockedAt(18,12,"table_medium_broken.gltf.glb",13,4,0x78563a,"box",.15,.58),
     blockedAt(18,12,"crates_stacked.gltf.glb",13,7,0x826042,"box",.2,.58),
     blockedAt(18,12,"barrel_small_stack.gltf.glb",15,3,0x6e4f34,"box",.35,.56),
     blockedAt(18,12,"crate_A_big.gltf",15,8,0x7f5d3e,"box",.1,.6),
   ],
   decor:[
     ...[-6,-3,0,3,6].map(x=>decor("wall_arched.gltf.glb",x,-7.05,2.25,.85,1.28,0x746d64,"fence")),
     ...[-6,-3,0,3,6].map(x=>decor("wall_broken.gltf.glb",x,7.05,2.2,.8,1.1,0x746d64,"fence")),
     decor("shelf_small_candles.gltf.glb",10.1,-2.6,1.05,1.75,1.05,0x7c6345,"box",Math.PI/2),
     decor("shelf_small_candles.gltf.glb",10.1,2.6,1.05,1.75,1.05,0x7c6345,"box",Math.PI/2),
     decor("chest.glb",10.1,0,1.2,1.1,.85,0x8a6b43,"box",Math.PI/2),
     decor("candle_triple.gltf.glb",-10.0,-2.4,.65,.65,.6,0xc9b37a,"box"),
     decor("sack.gltf",-10.0,2.5,.9,.9,.65,0x918061,"box",.3),
   ],
 },
 "valdoria-ch06-scouts":{
   width:18,height:12,floor:"forestTrail",
   walls:[
     // Troncos maciços e raízes altas opacas
     blockedAt(18,12,"procedural-root-nw1",5,3,0x493524,"root",.2,1.25),
     blockedAt(18,12,"procedural-root-nw2",6,3,0x4f3a27,"root",-.3,1.28),
     blockedAt(18,12,"procedural-root-ne1",11,3,0x493524,"root",.4,1.26),
     blockedAt(18,12,"procedural-root-ne2",12,3,0x4f3a27,"root",-.15,1.22),
     blockedAt(18,12,"procedural-root-sw1",6,8,0x4a3624,"root",.1,1.25),
     blockedAt(18,12,"procedural-root-sw2",7,8,0x4f3b28,"root",-.4,1.24),
     blockedAt(18,12,"procedural-root-se1",12,8,0x493524,"root",.35,1.26),
     blockedAt(18,12,"procedural-root-se2",13,8,0x4f3a27,"root",-.2,1.22),
     // Cobertura baixa transparente à visão/luz
     blockedAt(18,12,"rock_single_A.gltf",5,6,0x5f6458,"rock",.3,.58),
     blockedAt(18,12,"procedural-root-mid1",9,5,0x5a432d,"root",.6,.54),
     blockedAt(18,12,"rock_single_B.gltf",9,6,0x5b6154,"rock",-.4,.56),
     blockedAt(18,12,"rock_single_C.gltf",10,9,0x616658,"rock",.2,.56),
   ],
   decor:[
     ...[-8.5,-5.2,-2.0,1.6,5.0,8.4].map((x,i)=>decor(i%2===0?"tree_single_A.gltf":"tree_single_B.gltf",x,-7.4,1.9,1.9,2.7+(i%3)*.25,0x2b452c,"tree",i*.7)),
     ...[-8.4,-4.8,-1.2,2.4,6.0,8.8].map((x,i)=>decor(i%2===1?"tree_single_A.gltf":"tree_single_B.gltf",x,7.4,1.9,1.9,2.6+(i%2)*.35,0x29422b,"tree",i*.9)),
     ...[-4.5,-1.2,2.2,5.0].map((z,i)=>decor(i%2===0?"tree_single_B.gltf":"tree_single_A.gltf",-10.6,z,1.8,1.8,2.65,0x2b452c,"tree",i*.6)),
     ...[-4.5,-1.2,2.2,5.0].map((z,i)=>decor(i%2===1?"tree_single_B.gltf":"tree_single_A.gltf",10.6,z,1.8,1.8,2.75,0x29422b,"tree",i*.8)),
     decor("sack.gltf",-9.9,0.5,.88,.88,.58,0x8a7554,"box",.35),
     decor("rock_single_A.gltf",10.1,-5.8,1.5,1.5,1.0,0x595e54,"rock",.4),
   ],
 },
 "valdoria-ch06-rescue":{
   width:18,height:12,floor:"forestTrail",
   walls:[
     // Tronco colossal central separando a passarela norte da baixada sul
     blockedAt(18,12,"procedural-root-c1",6,5,0x493524,"root",0,1.28),
     blockedAt(18,12,"procedural-root-c2",7,5,0x4f3a27,"root",.25,1.3),
     blockedAt(18,12,"procedural-root-c3",8,5,0x493524,"root",-.2,1.32),
     blockedAt(18,12,"procedural-root-c4",9,5,0x4f3a27,"root",.15,1.3),
     blockedAt(18,12,"procedural-root-c5",10,5,0x493524,"root",-.3,1.26),
     // Paredes laterais do abrigo de madeira/pedra a leste
     blockedAt(18,12,"fence_wood_straight.gltf",13,2,0x735237,"fence",Math.PI/2,1.18),
     blockedAt(18,12,"fence_wood_straight.gltf",13,3,0x735237,"fence",Math.PI/2,1.18),
     blockedAt(18,12,"procedural-root-sh1",13,8,0x4c3725,"root",.4,1.22),
     blockedAt(18,12,"rock_single_A.gltf",13,9,0x62665c,"rock",.3,1.18),
     // Cobertura baixa de ervas e rochas (transparentWalls)
     blockedAt(18,12,"rock_single_B.gltf",5,8,0x5f6458,"rock",.2,.56),
     blockedAt(18,12,"rock_single_C.gltf",9,8,0x5b6054,"rock",-.3,.55),
     blockedAt(18,12,"barrel_small_stack.gltf.glb",11,6,0x705136,"box",.2,.58),
     blockedAt(18,12,"crates_stacked.gltf.glb",15,4,0x7e5e3e,"box",.15,.58),
   ],
   decor:[
     // Abrigo de ervas de Nilo além da borda leste
     decor("building_lumbermill_green.gltf",10.9,0.2,3.4,3.1,2.25,0x6e543d,"building",-Math.PI/2),
     decor("sack.gltf",10.1,-2.2,.9,.9,.6,0x8d7957,"box",.4),
     decor("barrel.gltf",10.1,2.4,.95,.95,.88,0x6e4f34,"box",.15),
     ...[-8.2,-4.6,-1.0,2.6,6.2].map((x,i)=>decor(i%2===0?"tree_single_A.gltf":"tree_single_B.gltf",x,-7.4,1.9,1.9,2.75,0x2c472d,"tree",i*.65)),
     ...[-8.2,-4.6,-1.0,2.6,6.2,9.2].map((x,i)=>decor(i%2===1?"tree_single_A.gltf":"tree_single_B.gltf",x,7.4,1.9,1.9,2.65,0x2a442b,"tree",i*.85)),
     ...[-4.2,-0.8,2.8,5.2].map((z,i)=>decor(i%2===0?"tree_single_B.gltf":"tree_single_A.gltf",-10.6,z,1.8,1.8,2.7,0x2c472d,"tree",i*.7)),
   ],
 },
 "valdoria-ch06-predator":{
   width:20,height:14,floor:"forestNest",
   walls:[
     // Raízes maciças sustentando o terraço norte
     blockedAt(20,14,"procedural-root-tn1",6,3,0x453121,"root",.15,1.3),
     blockedAt(20,14,"procedural-root-tn2",7,3,0x4b3624,"root",-.25,1.32),
     blockedAt(20,14,"procedural-root-tn3",11,3,0x453121,"root",.3,1.32),
     blockedAt(20,14,"procedural-root-tn4",12,3,0x4b3624,"root",-.2,1.28),
     // Pilares centrais do salão da Tecelã (cobertura real contra Teia 15 m)
     blockedAt(20,14,"procedural-root-p1",7,6,0x473322,"root",.5,1.38),
     blockedAt(20,14,"procedural-root-p2",11,6,0x4c3724,"root",-.45,1.38),
     // Raízes divisórias do corredor de patrulha sul
     blockedAt(20,14,"procedural-root-s1",5,9,0x453121,"root",.2,1.26),
     blockedAt(20,14,"procedural-root-s2",6,9,0x4a3523,"root",-.15,1.28),
     blockedAt(20,14,"procedural-root-s3",10,9,0x453121,"root",.35,1.28),
     blockedAt(20,14,"procedural-root-s4",11,9,0x4a3523,"root",-.2,1.26),
     blockedAt(20,14,"procedural-root-s5",15,9,0x473322,"root",.1,1.3),
     // Cobertura baixa no oco (transparentWalls)
     blockedAt(20,14,"rock_single_A.gltf",5,5,0x555b50,"rock",.35,.58),
     blockedAt(20,14,"procedural-root-low1",9,5,0x57402b,"root",.7,.52),
     blockedAt(20,14,"procedural-root-low2",9,8,0x57402b,"root",-.6,.52),
     blockedAt(20,14,"rock_single_B.gltf",13,10,0x565c50,"rock",.2,.56),
     blockedAt(20,14,"rock_single_C.gltf",8,11,0x595e52,"rock",-.4,.56),
   ],
   decor:[
     // Escarpa rochosa leste anunciando a subida para o Desfiladeiro (Cap. 07)
     decor("mountain_A.gltf",12.2,-4.6,2.8,2.6,2.1,0x525754,"rock",.3),
     decor("mountain_A.gltf",12.2,4.4,2.8,2.6,2.2,0x4e5450,"rock",1.2),
     decor("rock_single_A.gltf",11.4,0.2,1.7,1.6,1.25,0x595e58,"rock",.5),
     // Anel denso de árvores ancestrais ao redor do oco 20×14
     ...[-9.5,-6.0,-2.5,1.0,4.5,8.0].map((x,i)=>decor(i%2===0?"tree_single_A.gltf":"tree_single_B.gltf",x,-8.4,2.0,2.0,2.9+(i%3)*.25,0x243b26,"tree",i*.6)),
     ...[-9.5,-6.0,-2.5,1.0,4.5,8.0].map((x,i)=>decor(i%2===1?"tree_single_A.gltf":"tree_single_B.gltf",x,8.4,2.0,2.0,2.8+(i%2)*.35,0x223824,"tree",i*.85)),
     ...[-5.4,-1.8,1.8,5.4].map((z,i)=>decor(i%2===0?"tree_single_B.gltf":"tree_single_A.gltf",-11.8,z,1.9,1.9,2.85,0x243b26,"tree",i*.7)),
     decor("crates_stacked.gltf.glb",10.8,-2.1,1.1,1.1,.85,0x73563a,"box",.3),
   ],
 },
 "valdoria-ch07-bats":{
   width:18,height:12,floor:"gorgeSlate",
   walls:[
     // Contrafortes de ardósia sob o patamar elevado norte
     blockedAt(18,12,"pillar.gltf.glb",5,3,0x676e78,"box",0,1.28),
     blockedAt(18,12,"wall_broken.gltf.glb",6,3,0x606771,"fence",0,1.24),
     blockedAt(18,12,"wall_broken.gltf.glb",11,3,0x606771,"fence",0,1.24),
     blockedAt(18,12,"pillar.gltf.glb",12,3,0x676e78,"box",0,1.28),
     // Pilares e arcos de pedra do Arco Sul (enquadram o teto baixo de 20 pés)
     blockedAt(18,12,"pillar_decorated.gltf.glb",6,8,0x707782,"box",0,1.34),
     blockedAt(18,12,"wall_arched.gltf.glb",7,8,0x656c77,"fence",0,1.32),
     blockedAt(18,12,"wall_arched.gltf.glb",10,8,0x656c77,"fence",0,1.32),
     blockedAt(18,12,"pillar_decorated.gltf.glb",11,8,0x707782,"box",0,1.34),
     // Blocos baixos de ardósia tombada (cobertura transparente à visão/luz)
     blockedAt(18,12,"rock_single_A.gltf",4,6,0x666d76,"rock",.25,.56),
     blockedAt(18,12,"rubble_half.gltf.glb",9,5,0x636a73,"rock",-.3,.52),
     blockedAt(18,12,"rock_single_B.gltf",10,6,0x616872,"rock",.4,.54),
     blockedAt(18,12,"rock_single_C.gltf",13,8,0x686f78,"rock",-.2,.56),
   ],
   decor:[
     // Escarpas de montanha envolvendo a garganta estreita (fora da grade 18×12)
     ...[-8.2,-4.6,-0.8,3.0,6.8].map((x,i)=>decor("mountain_A.gltf",x,-7.8,2.9,2.6,2.35+(i%2)*.3,0x4c535d,"rock",i*.55)),
     ...[-7.8,-4.0,0.0,4.0,7.8].map((x,i)=>decor("mountain_A.gltf",x,8.0,2.8,2.6,2.15+(i%2)*.25,0x49505a,"rock",i*.8)),
     ...[-4.2,0.5,4.8].map((z,i)=>decor("rock_single_A.gltf",-10.8,z,1.8,1.7,1.45,0x5a616c,"rock",i*.6)),
     ...[-4.0,0.4,4.6].map((z,i)=>decor("rock_single_B.gltf",10.8,z,1.8,1.7,1.5,0x5a616c,"rock",i*.75)),
     // Arcos visuais reforçando a leitura do Arco de Pedra sul fora da borda
     decor("wall_arched.gltf.glb",-1.5,6.85,2.2,.85,1.25,0x69707a,"fence"),
     decor("wall_arched.gltf.glb",1.5,6.85,2.2,.85,1.25,0x69707a,"fence"),
     decor("crates_stacked.gltf.glb",10.0,-2.0,1.0,1.0,.78,0x76583d,"box",.3),
   ],
 },
 "valdoria-ch07-gargoyles":{
   width:20,height:14,floor:"gorgeSlate",
   walls:[
     // Contrafortes sob o Terraço dos Pedreiros ao norte
     blockedAt(20,14,"pillar_decorated.gltf.glb",5,3,0x727984,"box",0,1.32),
     blockedAt(20,14,"wall_broken.gltf.glb",6,3,0x666d78,"fence",0,1.26),
     blockedAt(20,14,"wall_broken.gltf.glb",11,3,0x666d78,"fence",0,1.26),
     blockedAt(20,14,"pillar_decorated.gltf.glb",12,3,0x727984,"box",0,1.32),
     // Monólitos centrais de cobertura
     blockedAt(20,14,"column.gltf.glb",7,6,0x777e89,"box",0,1.38),
     blockedAt(20,14,"column.gltf.glb",11,6,0x777e89,"box",0,1.38),
     // Arcos da Galeria Coberta ao sul (teto baixo 20 pés)
     blockedAt(20,14,"pillar_decorated.gltf.glb",6,9,0x707782,"box",0,1.36),
     blockedAt(20,14,"wall_arched.gltf.glb",7,9,0x666d78,"fence",0,1.34),
     blockedAt(20,14,"wall_arched.gltf.glb",11,9,0x666d78,"fence",0,1.34),
     blockedAt(20,14,"pillar_decorated.gltf.glb",12,9,0x707782,"box",0,1.36),
     // Pedestais quebrados e cobertura baixa (transparentWalls)
     blockedAt(20,14,"rubble_half.gltf.glb",5,5,0x646b75,"rock",.2,.54),
     blockedAt(20,14,"rock_single_A.gltf",9,5,0x686f79,"rock",-.35,.55),
     blockedAt(20,14,"rock_single_B.gltf",9,8,0x636a74,"rock",.3,.54),
     blockedAt(20,14,"rubble_half.gltf.glb",14,9,0x666d77,"rock",-.25,.54),
     blockedAt(20,14,"rock_single_C.gltf",9,12,0x616872,"rock",.15,.54),
   ],
   decor:[
     // Escarpas monumentais e silhueta de fortaleza além da borda leste (Torre de Racha-Pedra)
     ...[-9.0,-5.0,-1.0,3.0,7.0].map((x,i)=>decor("mountain_A.gltf",x,-8.8,3.1,2.7,2.45+(i%2)*.35,0x49505a,"rock",i*.6)),
     ...[-8.5,-4.5,-0.5,3.5,7.5].map((x,i)=>decor("mountain_A.gltf",x,9.0,3.0,2.7,2.25+(i%2)*.3,0x464d57,"rock",i*.75)),
     ...[-3.0,0.0,3.0].map(x=>decor("wall_arched.gltf.glb",x,7.9,2.3,.88,1.32,0x6b727d,"fence")),
     decor("mountain_A.gltf",12.6,-4.4,3.0,2.8,2.5,0x4c535e,"rock",.4),
     decor("mountain_A.gltf",12.6,4.4,3.0,2.8,2.5,0x4c535e,"rock",1.1),
     decor("wall_arched.gltf.glb",11.4,0,2.4,.95,1.6,0x6f7681,"fence",Math.PI/2),
     decor("chest.glb",11.1,-2.2,1.1,1.0,.8,0x856a46,"box",Math.PI/2),
     decor("rock_single_A.gltf",-11.8,-3.5,1.9,1.8,1.5,0x59606b,"rock",.3),
     decor("rock_single_B.gltf",-11.8,3.5,1.9,1.8,1.5,0x59606b,"rock",.9),
   ],
 },
 "valdoria-ch08-orcs":{
   width:18,height:12,floor:"fortressKeep",
   walls:[
     // Contrafortes de pedra sob a muralha elevada norte
     blockedAt(18,12,"pillar_decorated.gltf.glb",5,3,0x7c746a,"box",0,1.32),
     blockedAt(18,12,"wall_broken.gltf.glb",6,3,0x736b61,"fence",0,1.26),
     blockedAt(18,12,"wall_broken.gltf.glb",11,3,0x736b61,"fence",0,1.26),
     blockedAt(18,12,"pillar_decorated.gltf.glb",12,3,0x7c746a,"box",0,1.32),
     // Baluartes de pedra no sul do pátio
     blockedAt(18,12,"pillar.gltf.glb",6,8,0x787066,"box",0,1.3),
     blockedAt(18,12,"wall_arched.gltf.glb",7,8,0x70685f,"fence",0,1.28),
     blockedAt(18,12,"wall_arched.gltf.glb",11,8,0x70685f,"fence",0,1.28),
     blockedAt(18,12,"pillar.gltf.glb",12,8,0x787066,"box",0,1.3),
     // Caixotes de carga e paliçadas baixas (transparentWalls — cobertura contra flechas)
     blockedAt(18,12,"crates_stacked.gltf.glb",4,5,0x856343,"box",.15,.58),
     blockedAt(18,12,"barrel_small_stack.gltf.glb",9,5,0x6e4f34,"box",.25,.56),
     blockedAt(18,12,"crate_A_big.gltf",9,7,0x805e3e,"box",-.2,.58),
     blockedAt(18,12,"crates_stacked.gltf.glb",14,6,0x856343,"box",.3,.58),
   ],
   decor:[
     // Muralhas externas e torre da fortaleza além da grade 18×12
     ...[-7.2,-4.0,-0.8,2.4,5.6].map(x=>decor("wall_arched.gltf.glb",x,-7.1,2.4,.9,1.45,0x736b61,"fence")),
     ...[-7.2,-4.0,-0.8,2.4,5.6].map(x=>decor("wall_broken.gltf.glb",x,7.1,2.4,.9,1.25,0x6f675d,"fence")),
     decor("building_mine_green.gltf",11.4,0,3.6,3.4,2.55,0x6e6459,"building",-Math.PI/2),
     decor("mountain_A.gltf",11.8,-5.2,2.8,2.6,2.2,0x585552,"rock",.3),
     decor("mountain_A.gltf",11.8,5.2,2.8,2.6,2.2,0x585552,"rock",1.0),
     decor("crate_A_big.gltf",-10.2,-2.2,1.15,1.15,.85,0x805e3e,"box",.2),
     decor("barrel.gltf",-10.2,2.4,1.0,1.0,.9,0x6d4e34,"box",.4),
     decor("wheelbarrow.gltf",-10.4,0.2,1.3,1.0,.72,0x7d5b3e,"box",.5),
   ],
 },
 "valdoria-ch08-ogre":{
   width:20,height:14,floor:"fortressKeep",
   walls:[
     // Contrafortes sob a Galeria de Serviço Norte
     blockedAt(20,14,"pillar_decorated.gltf.glb",5,3,0x7d7469,"box",0,1.34),
     blockedAt(20,14,"wall_broken.gltf.glb",6,3,0x736a60,"fence",0,1.28),
     blockedAt(20,14,"wall_broken.gltf.glb",11,3,0x736a60,"fence",0,1.28),
     blockedAt(20,14,"pillar_decorated.gltf.glb",12,3,0x7d7469,"box",0,1.34),
     // Pilares monumentais do salão abobadado de Racha-Pedra
     blockedAt(20,14,"column.gltf.glb",7,6,0x82796e,"box",0,1.42),
     blockedAt(20,14,"column.gltf.glb",11,6,0x82796e,"box",0,1.42),
     // Arcos da Alcova de Guarda ao sul
     blockedAt(20,14,"pillar_decorated.gltf.glb",6,9,0x7a7166,"box",0,1.34),
     blockedAt(20,14,"wall_arched.gltf.glb",7,9,0x71685e,"fence",0,1.32),
     blockedAt(20,14,"wall_arched.gltf.glb",11,9,0x71685e,"fence",0,1.32),
     blockedAt(20,14,"pillar_decorated.gltf.glb",12,9,0x7a7166,"box",0,1.34),
     // Caixas de carga, bancadas e arcas baixas (transparentWalls)
     blockedAt(20,14,"crates_stacked.gltf.glb",5,5,0x856343,"box",.2,.58),
     blockedAt(20,14,"table_medium_broken.gltf.glb",9,5,0x765438,"box",.15,.56),
     blockedAt(20,14,"barrel_small_stack.gltf.glb",9,8,0x6e4f34,"box",-.2,.56),
     blockedAt(20,14,"crate_A_big.gltf",14,9,0x805e3e,"box",.25,.58),
     blockedAt(20,14,"rubble_half.gltf.glb",9,11,0x6e675e,"rock",.3,.54),
   ],
   decor:[
     // Interior abobadado da torre com arcos de pedra, estantes e arca do pedestal a leste
     ...[-8.0,-4.5,-1.0,2.5,6.0].map(x=>decor("wall_arched.gltf.glb",x,-8.2,2.4,.9,1.5,0x72695f,"fence")),
     ...[-8.0,-4.5,-1.0,2.5,6.0].map(x=>decor("wall_arched.gltf.glb",x,8.2,2.4,.9,1.45,0x6e655c,"fence")),
     decor("wall_arched.gltf.glb",11.4,-3.0,2.3,.95,1.55,0x756c62,"fence",Math.PI/2),
     decor("wall_arched.gltf.glb",11.4,3.0,2.3,.95,1.55,0x756c62,"fence",Math.PI/2),
     decor("chest.glb",11.0,0,1.3,1.15,.9,0x947242,"box",Math.PI/2),
     decor("shelf_small_candles.gltf.glb",11.1,-5.0,1.05,1.7,1.05,0x7d6245,"box",Math.PI/2),
     decor("shelf_small_candles.gltf.glb",11.1,5.0,1.05,1.7,1.05,0x7d6245,"box",Math.PI/2),
     decor("crates_stacked.gltf.glb",-11.2,-2.6,1.15,1.15,.85,0x815f40,"box",.2),
     decor("barrel.gltf",-11.2,2.6,1.05,1.05,.9,0x6e4f34,"box",.5),
   ],
 },
 "valdoria-ch09-ochre":{
   width:18,height:12,floor:"aqueductStone",
   walls:[
     // Pilares de alvenaria úmida sob a Passarela Seca Norte
     blockedAt(18,12,"pillar.gltf.glb",5,3,0x576b68,"box",0,1.3),
     blockedAt(18,12,"wall_broken.gltf.glb",6,3,0x4f6260,"fence",0,1.25),
     blockedAt(18,12,"wall_broken.gltf.glb",11,3,0x4f6260,"fence",0,1.25),
     blockedAt(18,12,"pillar.gltf.glb",12,3,0x576b68,"box",0,1.3),
     // Contrafortes das comportas sul
     blockedAt(18,12,"pillar_decorated.gltf.glb",6,8,0x5b6f6c,"box",0,1.32),
     blockedAt(18,12,"wall_arched.gltf.glb",7,8,0x526562,"fence",0,1.3),
     blockedAt(18,12,"wall_arched.gltf.glb",11,8,0x526562,"fence",0,1.3),
     blockedAt(18,12,"pillar_decorated.gltf.glb",12,8,0x5b6f6c,"box",0,1.32),
     // Grades baixas e caixas de ferramentas dos zeladores (transparentWalls)
     blockedAt(18,12,"barrel_small_stack.gltf.glb",4,6,0x65503b,"box",.2,.56),
     blockedAt(18,12,"rubble_half.gltf.glb",9,5,0x556664,"rock",-.25,.54),
     blockedAt(18,12,"crates_stacked.gltf.glb",10,6,0x70563c,"box",.2,.56),
     blockedAt(18,12,"rubble_half.gltf.glb",13,8,0x556664,"rock",.3,.54),
   ],
   decor:[
     // Arcos abobadados dos aquedutos ao longo das bordas norte/sul
     ...[-7.5,-4.5,-1.5,1.5,4.5,7.5].map(x=>decor("wall_arched.gltf.glb",x,-7.05,2.3,.9,1.4,0x4d605d,"fence")),
     ...[-7.5,-4.5,-1.5,1.5,4.5,7.5].map(x=>decor("wall_arched.gltf.glb",x,7.05,2.3,.9,1.35,0x495b59,"fence")),
     decor("wall_arched.gltf.glb",-10.4,-2.5,2.2,.9,1.4,0x4e615e,"fence",Math.PI/2),
     decor("wall_arched.gltf.glb",-10.4,2.5,2.2,.9,1.4,0x4e615e,"fence",Math.PI/2),
     decor("wall_arched.gltf.glb",10.4,-2.5,2.2,.9,1.4,0x4e615e,"fence",Math.PI/2),
     decor("wall_arched.gltf.glb",10.4,2.5,2.2,.9,1.4,0x4e615e,"fence",Math.PI/2),
     decor("barrel.gltf",-10.0,0,1.0,1.0,.88,0x664d36,"box",.3),
     decor("chest.glb",10.0,0,1.15,1.05,.82,0x7d6545,"box",Math.PI/2),
   ],
 },
 "valdoria-ch09-cube":{
   width:20,height:14,floor:"aqueductStone",
   walls:[
     // Pilares sob a Passarela Seca Norte (brecha larga x=7..11)
     blockedAt(20,14,"pillar_decorated.gltf.glb",5,3,0x596d6a,"box",0,1.34),
     blockedAt(20,14,"wall_broken.gltf.glb",6,3,0x506360,"fence",0,1.28),
     blockedAt(20,14,"wall_broken.gltf.glb",12,3,0x506360,"fence",0,1.28),
     blockedAt(20,14,"pillar_decorated.gltf.glb",13,3,0x596d6a,"box",0,1.34),
     // Duas colunas espaçadas no grande reservatório (corredores largos >= 3×3 para o Cubo Enorme!)
     blockedAt(20,14,"column.gltf.glb",7,7,0x607470,"box",0,1.42),
     blockedAt(20,14,"column.gltf.glb",11,10,0x607470,"box",0,1.42),
     // Muro das comportas sul
     blockedAt(20,14,"pillar.gltf.glb",5,10,0x576b68,"box",0,1.32),
     blockedAt(20,14,"wall_arched.gltf.glb",6,10,0x4f6260,"fence",0,1.3),
     blockedAt(20,14,"wall_arched.gltf.glb",15,10,0x4f6260,"fence",0,1.3),
     blockedAt(20,14,"pillar.gltf.glb",16,10,0x576b68,"box",0,1.32),
     // Tampas de escotilha e pedras baixas (transparentWalls)
     blockedAt(20,14,"rubble_half.gltf.glb",4,6,0x546664,"rock",.2,.54),
     blockedAt(20,14,"barrel_small_stack.gltf.glb",9,5,0x654d38,"box",-.25,.56),
     blockedAt(20,14,"rubble_half.gltf.glb",10,9,0x546664,"rock",.35,.54),
     blockedAt(20,14,"crates_stacked.gltf.glb",13,12,0x72573c,"box",.15,.56),
   ],
   decor:[
     // Arcadas monumentais do reservatório sob Valdória
     ...[-8.2,-4.6,-1.0,2.6,6.2].map(x=>decor("wall_arched.gltf.glb",x,-8.2,2.4,.92,1.52,0x4c5f5c,"fence")),
     ...[-8.2,-4.6,-1.0,2.6,6.2].map(x=>decor("wall_arched.gltf.glb",x,8.2,2.4,.92,1.48,0x485b58,"fence")),
     decor("wall_arched.gltf.glb",11.4,-3.2,2.4,.95,1.55,0x526562,"fence",Math.PI/2),
     decor("wall_arched.gltf.glb",11.4,3.2,2.4,.95,1.55,0x526562,"fence",Math.PI/2),
     decor("chest.glb",11.0,0,1.2,1.1,.85,0x846a44,"box",Math.PI/2),
     decor("wall_arched.gltf.glb",-11.4,-3.0,2.3,.92,1.45,0x4e615e,"fence",Math.PI/2),
     decor("wall_arched.gltf.glb",-11.4,3.0,2.3,.92,1.45,0x4e615e,"fence",Math.PI/2),
     decor("barrel.gltf",-11.0,0,1.0,1.0,.9,0x674e36,"box",.4),
   ],
 },
 "valdoria-ch10-gate":{
   width:18,height:12,floor:"citySquare",
   walls:[
     // Fachadas sob a passarela dos guardas ao norte
     blockedAt(18,12,"pillar_decorated.gltf.glb",5,3,0x6a7284,"box",0,1.32),
     blockedAt(18,12,"wall_broken.gltf.glb",6,3,0x60687a,"fence",0,1.26),
     blockedAt(18,12,"wall_broken.gltf.glb",11,3,0x60687a,"fence",0,1.26),
     blockedAt(18,12,"pillar_decorated.gltf.glb",12,3,0x6a7284,"box",0,1.32),
     // Esquinas de casas fechadas ao sul
     blockedAt(18,12,"pillar.gltf.glb",6,8,0x666e7f,"box",0,1.3),
     blockedAt(18,12,"wall_arched.gltf.glb",7,8,0x5e6677,"fence",0,1.28),
     blockedAt(18,12,"wall_arched.gltf.glb",11,8,0x5e6677,"fence",0,1.28),
     blockedAt(18,12,"pillar.gltf.glb",12,8,0x666e7f,"box",0,1.3),
     // Barricadas baixas de barris e caixotes (transparentWalls)
     blockedAt(18,12,"barrel_small_stack.gltf.glb",4,5,0x6c4f35,"box",.2,.56),
     blockedAt(18,12,"crates_stacked.gltf.glb",9,5,0x7e5d3e,"box",-.2,.58),
     blockedAt(18,12,"wheelbarrow.gltf",9,7,0x7c5a3c,"box",.4,.56),
     blockedAt(18,12,"barrel_small_stack.gltf.glb",14,6,0x6c4f35,"box",-.3,.56),
   ],
   decor:[
     // Casas medievais fechadas e barricadas em torno da praça baixa 18×12
     ...[-7.2,-4.0,-0.8,2.4,5.6].map(x=>decor("wall_arched.gltf.glb",x,-7.1,2.3,.9,1.42,0x5e6678,"fence")),
     ...[-7.2,-4.0,-0.8,2.4,5.6].map(x=>decor("wall_broken.gltf.glb",x,7.1,2.3,.9,1.25,0x5a6274,"fence")),
     decor("building_lumbermill_green.gltf",-11.2,-3.2,3.2,2.8,2.3,0x5f5549,"building",Math.PI/2),
     decor("building_lumbermill_green.gltf",11.2,3.2,3.2,2.8,2.3,0x5f5549,"building",-Math.PI/2),
     decor("crates_stacked.gltf.glb",-10.1,2.2,1.1,1.1,.85,0x7a593c,"box",.3),
     decor("barrel.gltf",10.1,-2.2,1.0,1.0,.9,0x6a4d34,"box",.4),
   ],
 },
 "valdoria-ch10-spectres":{
   width:20,height:14,floor:"citySquare",
   walls:[
     // Contrafortes dos Degraus do Campanário ao norte
     blockedAt(20,14,"pillar_decorated.gltf.glb",5,3,0x6c7588,"box",0,1.34),
     blockedAt(20,14,"wall_broken.gltf.glb",6,3,0x626b7e,"fence",0,1.28),
     blockedAt(20,14,"wall_broken.gltf.glb",11,3,0x626b7e,"fence",0,1.28),
     blockedAt(20,14,"pillar_decorated.gltf.glb",12,3,0x6c7588,"box",0,1.34),
     // Monumentos centrais da Praça do Campanário
     blockedAt(20,14,"column.gltf.glb",7,6,0x747d90,"box",0,1.42),
     blockedAt(20,14,"column.gltf.glb",11,6,0x747d90,"box",0,1.42),
     // Arcos da Arcada Coberta do Mercado ao sul (teto baixo 20 pés)
     blockedAt(20,14,"pillar_decorated.gltf.glb",6,9,0x687184,"box",0,1.36),
     blockedAt(20,14,"wall_arched.gltf.glb",7,9,0x60697c,"fence",0,1.34),
     blockedAt(20,14,"wall_arched.gltf.glb",11,9,0x60697c,"fence",0,1.34),
     blockedAt(20,14,"pillar_decorated.gltf.glb",12,9,0x687184,"box",0,1.36),
     // Bancos de pedra tombados e barricadas baixas (transparentWalls)
     blockedAt(20,14,"rubble_half.gltf.glb",5,5,0x606879,"rock",.2,.54),
     blockedAt(20,14,"crates_stacked.gltf.glb",9,5,0x7d5d3f,"box",-.25,.58),
     blockedAt(20,14,"barrel_small_stack.gltf.glb",9,8,0x6a4d34,"box",.3,.56),
     blockedAt(20,14,"rubble_half.gltf.glb",14,9,0x606879,"rock",-.2,.54),
     blockedAt(20,14,"crate_A_big.gltf",9,12,0x7c5c3e,"box",.15,.58),
   ],
   decor:[
     // Praça monumental de Valdória e base da Torre do Sino a leste
     ...[-8.0,-4.5,-1.0,2.5,6.0].map(x=>decor("wall_arched.gltf.glb",x,-8.2,2.4,.9,1.5,0x60697c,"fence")),
     ...[-8.0,-4.5,-1.0,2.5,6.0].map(x=>decor("wall_arched.gltf.glb",x,8.2,2.4,.9,1.45,0x5a6375,"fence")),
     decor("wall_arched.gltf.glb",11.4,-3.0,2.4,.95,1.65,0x6a7386,"fence",Math.PI/2),
     decor("wall_arched.gltf.glb",11.4,3.0,2.4,.95,1.65,0x6a7386,"fence",Math.PI/2),
     decor("chest.glb",11.0,0,1.25,1.1,.86,0x8d7247,"box",Math.PI/2),
     decor("candle_triple.gltf.glb",11.1,-1.8,.65,.65,.62,0xc7b47b,"box"),
     decor("candle_triple.gltf.glb",11.1,1.8,.65,.65,.62,0xc7b47b,"box"),
     decor("barrel.gltf",-11.1,-2.4,1.0,1.0,.9,0x684b34,"box",.3),
     decor("crates_stacked.gltf.glb",-11.1,2.4,1.15,1.15,.85,0x7a593c,"box",.5),
   ],
 },
 "valdoria-ch11-bronze":{
   width:18,height:12,floor:"bellTower",
   walls:[
     blockedAt(18,12,"pillar_decorated.gltf.glb",5,3,0x8d7656,"box",0,1.34),
     blockedAt(18,12,"wall_broken.gltf.glb",6,3,0x7c684e,"fence",0,1.28),
     blockedAt(18,12,"wall_broken.gltf.glb",11,3,0x7c684e,"fence",0,1.28),
     blockedAt(18,12,"pillar_decorated.gltf.glb",12,3,0x8d7656,"box",0,1.34),
     blockedAt(18,12,"column.gltf.glb",6,8,0x907a5a,"box",0,1.36),
     blockedAt(18,12,"wall_arched.gltf.glb",7,8,0x7e6a4f,"fence",0,1.32),
     blockedAt(18,12,"wall_arched.gltf.glb",11,8,0x7e6a4f,"fence",0,1.32),
     blockedAt(18,12,"column.gltf.glb",12,8,0x907a5a,"box",0,1.36),
     blockedAt(18,12,"crates_stacked.gltf.glb",4,6,0x846444,"box",.2,.56),
     blockedAt(18,12,"rubble_half.gltf.glb",9,5,0x766654,"rock",-.25,.54),
     blockedAt(18,12,"barrel_small_stack.gltf.glb",10,6,0x6e5136,"box",.2,.56),
     blockedAt(18,12,"rubble_half.gltf.glb",13,8,0x766654,"rock",.3,.54),
   ],
   decor:[
     ...[-7.2,-4.0,-0.8,2.4,5.6].map(x=>decor("wall_arched.gltf.glb",x,-7.1,2.3,.9,1.48,0x7e6a4f,"fence")),
     ...[-7.2,-4.0,-0.8,2.4,5.6].map(x=>decor("wall_arched.gltf.glb",x,7.1,2.3,.9,1.42,0x77644b,"fence")),
     decor("shelf_small_candles.gltf.glb",-10.1,-2.2,1.05,1.75,1.0,0x846a49,"box",Math.PI/2),
     decor("chest.glb",10.1,0,1.2,1.1,.85,0x967746,"box",Math.PI/2),
     decor("candle_triple.gltf.glb",10.1,-2.4,.65,.65,.62,0xd4be82,"box"),
     decor("candle_triple.gltf.glb",10.1,2.4,.65,.65,.62,0xd4be82,"box"),
   ],
 },
 "valdoria-ch11-sineiro":{
   width:20,height:14,floor:"bellTower",
   walls:[
     blockedAt(20,14,"pillar_decorated.gltf.glb",5,3,0x8e795a,"box",0,1.36),
     blockedAt(20,14,"wall_broken.gltf.glb",6,3,0x7d6b52,"fence",0,1.3),
     blockedAt(20,14,"wall_broken.gltf.glb",11,3,0x7d6b52,"fence",0,1.3),
     blockedAt(20,14,"pillar_decorated.gltf.glb",12,3,0x8e795a,"box",0,1.36),
     blockedAt(20,14,"column.gltf.glb",7,6,0x968162,"box",0,1.46),
     blockedAt(20,14,"column.gltf.glb",11,6,0x968162,"box",0,1.46),
     blockedAt(20,14,"pillar_decorated.gltf.glb",6,9,0x8a7558,"box",0,1.36),
     blockedAt(20,14,"wall_arched.gltf.glb",7,9,0x7b6850,"fence",0,1.34),
     blockedAt(20,14,"wall_arched.gltf.glb",11,9,0x7b6850,"fence",0,1.34),
     blockedAt(20,14,"pillar_decorated.gltf.glb",12,9,0x8a7558,"box",0,1.36),
     blockedAt(20,14,"rubble_half.gltf.glb",5,5,0x746555,"rock",.2,.54),
     blockedAt(20,14,"table_medium_broken.gltf.glb",9,5,0x7a593c,"box",-.2,.56),
     blockedAt(20,14,"crates_stacked.gltf.glb",9,8,0x846343,"box",.3,.58),
     blockedAt(20,14,"rubble_half.gltf.glb",14,9,0x746555,"rock",-.25,.54),
     blockedAt(20,14,"barrel_small_stack.gltf.glb",9,11,0x6e5136,"box",.15,.56),
   ],
   decor:[
     ...[-8.0,-4.5,-1.0,2.5,6.0].map(x=>decor("wall_arched.gltf.glb",x,-8.2,2.4,.92,1.58,0x7e6b52,"fence")),
     ...[-8.0,-4.5,-1.0,2.5,6.0].map(x=>decor("wall_arched.gltf.glb",x,8.2,2.4,.92,1.54,0x77654d,"fence")),
     decor("wall_arched.gltf.glb",11.4,-3.0,2.4,.95,1.7,0x8c7758,"fence",Math.PI/2),
     decor("wall_arched.gltf.glb",11.4,3.0,2.4,.95,1.7,0x8c7758,"fence",Math.PI/2),
     decor("chest.glb",11.0,0,1.3,1.15,.9,0x9e7d47,"box",Math.PI/2),
     decor("shelf_small_candles.gltf.glb",11.1,-5.0,1.05,1.7,1.05,0x846949,"box",Math.PI/2),
     decor("shelf_small_candles.gltf.glb",11.1,5.0,1.05,1.7,1.05,0x846949,"box",Math.PI/2),
     decor("candle_triple.gltf.glb",-11.0,-2.4,.65,.65,.62,0xd4be82,"box"),
     decor("candle_triple.gltf.glb",-11.0,2.4,.65,.65,.62,0xd4be82,"box"),
   ],
 },
 "valdoria-ch12-shades":{
   width:18,height:12,floor:"abyssCavern",
   walls:[
     blockedAt(18,12,"pillar_decorated.gltf.glb",5,3,0x647892,"box",0,1.36),
     blockedAt(18,12,"wall_broken.gltf.glb",6,3,0x586b84,"fence",0,1.3),
     blockedAt(18,12,"wall_broken.gltf.glb",11,3,0x586b84,"fence",0,1.3),
     blockedAt(18,12,"pillar_decorated.gltf.glb",12,3,0x647892,"box",0,1.36),
     blockedAt(18,12,"pillar_decorated.gltf.glb",6,8,0x687c96,"box",0,1.36),
     blockedAt(18,12,"wall_arched.gltf.glb",7,8,0x5a6d87,"fence",0,1.34),
     blockedAt(18,12,"wall_arched.gltf.glb",10,8,0x5a6d87,"fence",0,1.34),
     blockedAt(18,12,"pillar_decorated.gltf.glb",11,8,0x687c96,"box",0,1.36),
     blockedAt(18,12,"rubble_half.gltf.glb",4,6,0x57677d,"rock",.2,.54),
     blockedAt(18,12,"rock_single_A.gltf",9,5,0x5b6c82,"rock",-.25,.54),
     blockedAt(18,12,"rubble_half.gltf.glb",10,6,0x57677d,"rock",.3,.54),
     blockedAt(18,12,"rock_single_B.gltf",13,8,0x5b6c82,"rock",-.2,.54),
   ],
   decor:[
     ...[-7.5,-4.5,-1.5,1.5,4.5,7.5].map(x=>decor("wall_arched.gltf.glb",x,-7.1,2.3,.9,1.48,0x52647c,"fence")),
     ...[-7.5,-4.5,-1.5,1.5,4.5,7.5].map(x=>decor("wall_arched.gltf.glb",x,7.1,2.3,.9,1.42,0x4c5e75,"fence")),
     decor("mountain_A.gltf",11.4,-4.2,2.7,2.5,2.2,0x3d4d61,"rock",.4),
     decor("mountain_A.gltf",11.4,4.2,2.7,2.5,2.2,0x3d4d61,"rock",1.1),
     decor("chest.glb",10.2,0,1.2,1.1,.85,0x8c734b,"box",Math.PI/2),
     decor("candle_triple.gltf.glb",-10.0,-2.0,.65,.65,.62,0xc7b47b,"box"),
   ],
 },
 "valdoria-ch12-guardian":{
   width:20,height:14,floor:"abyssCavern",
   walls:[
     // Contrafortes sob o Anel de Bronze Norte
     blockedAt(20,14,"pillar_decorated.gltf.glb",5,3,0x708299,"box",0,1.38),
     blockedAt(20,14,"wall_broken.gltf.glb",6,3,0x61738a,"fence",0,1.32),
     blockedAt(20,14,"wall_broken.gltf.glb",12,3,0x61738a,"fence",0,1.32),
     blockedAt(20,14,"pillar_decorated.gltf.glb",13,3,0x708299,"box",0,1.38),
     // Duas colunas monumentais espaçadas (corredores largos >= 3×3 para porte Enorme!)
     blockedAt(20,14,"column.gltf.glb",7,7,0x82735a,"box",0,1.5),
     blockedAt(20,14,"column.gltf.glb",11,10,0x82735a,"box",0,1.5),
     // Contrafortes da galeria sul
     blockedAt(20,14,"pillar.gltf.glb",5,10,0x63758c,"box",0,1.36),
     blockedAt(20,14,"wall_arched.gltf.glb",6,10,0x586980,"fence",0,1.34),
     blockedAt(20,14,"wall_arched.gltf.glb",15,10,0x586980,"fence",0,1.34),
     blockedAt(20,14,"pillar.gltf.glb",16,10,0x63758c,"box",0,1.36),
     // Fragmentos baixos de bronze partido (transparentWalls)
     blockedAt(20,14,"rubble_half.gltf.glb",4,6,0x5c6a7d,"rock",.2,.54),
     blockedAt(20,14,"rock_single_A.gltf",9,5,0x606e82,"rock",-.25,.54),
     blockedAt(20,14,"rubble_half.gltf.glb",10,9,0x5c6a7d,"rock",.35,.54),
     blockedAt(20,14,"rock_single_B.gltf",13,12,0x606e82,"rock",-.15,.54),
   ],
   decor:[
     // Caverna ancestral sob o campanário de Valdória
     ...[-8.4,-4.8,-1.2,2.4,6.0].map(x=>decor("wall_arched.gltf.glb",x,-8.3,2.4,.95,1.6,0x556780,"fence")),
     ...[-8.4,-4.8,-1.2,2.4,6.0].map(x=>decor("wall_arched.gltf.glb",x,8.3,2.4,.95,1.55,0x4f6078,"fence")),
     decor("mountain_A.gltf",12.6,-4.6,3.0,2.8,2.5,0x3a495e,"rock",.3),
     decor("mountain_A.gltf",12.6,4.6,3.0,2.8,2.5,0x3a495e,"rock",1.1),
     decor("wall_arched.gltf.glb",11.4,0,2.5,.95,1.75,0x827258,"fence",Math.PI/2),
     decor("chest.glb",11.0,0,1.3,1.15,.9,0x9e7d47,"box",Math.PI/2),
     decor("mountain_A.gltf",-12.2,-4.0,2.8,2.6,2.3,0x3c4b60,"rock",.7),
     decor("mountain_A.gltf",-12.2,4.0,2.8,2.6,2.3,0x3c4b60,"rock",1.4),
   ],
 },
};
export function campaignBattlePreset(encounterId?:string):CampaignBattlePreset|undefined {
 return encounterId&&Object.hasOwn(CAMPAIGN_BATTLE_SCENERY,encounterId)?encounterId as CampaignBattlePreset:undefined;
}
export function matchesCampaignBattlePreset(map:ArenaMap,preset:CampaignBattlePreset):boolean {
 const spec=CAMPAIGN_BATTLE_SCENERY[preset]; const keys=new Set(map.walls);
 return map.width===spec.width&&map.height===spec.height&&keys.size===spec.walls.length&&spec.walls.every(p=>keys.has(p.blockedCell!));
}
