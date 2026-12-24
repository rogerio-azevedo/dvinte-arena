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
  | "valdoria-ch05-captain";
export type BattleSceneryProp = SceneryProp & {
  fallbackColor: number;
  fallbackKind?: "tree" | "building" | "rock" | "fence" | "box" | "urn" | "rails" | "wagon";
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
    | "archiveStone";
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
};
export function campaignBattlePreset(encounterId?:string):CampaignBattlePreset|undefined {
 return encounterId&&Object.hasOwn(CAMPAIGN_BATTLE_SCENERY,encounterId)?encounterId as CampaignBattlePreset:undefined;
}
export function matchesCampaignBattlePreset(map:ArenaMap,preset:CampaignBattlePreset):boolean {
 const spec=CAMPAIGN_BATTLE_SCENERY[preset]; const keys=new Set(map.walls);
 return map.width===spec.width&&map.height===spec.height&&keys.size===spec.walls.length&&spec.walls.every(p=>keys.has(p.blockedCell!));
}
