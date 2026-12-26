import * as THREE from "three";
import type { BoardScenePreset } from "./caravan-scenery";
import type { ArenaMap } from "@/lib/rules/types";

export type CampaignGroundPreset = Exclude<BoardScenePreset, "camp-night">;
export const GROUND_ASSET_ROOT="/campaign/valedoria/ground";
export const CAMPAIGN_GROUND:Record<CampaignGroundPreset,{asset:string;width:number;height:number;tint:number;textureWidth?:number;textureHeight?:number}>= {
 "valdoria-caravan":{asset:"caravan-grass-road-extended.webp",width:16,height:12,textureWidth:32,textureHeight:24,tint:0xffffff},
 "valdoria-ch02-ambush":{asset:"mill-grass-road-extended.webp",width:16,height:11,textureWidth:32,textureHeight:22,tint:0xffffff},
 "valdoria-ch02-tome":{asset:"mill-yard-earth.webp",width:16,height:11,tint:0xece6d8},
 "valdoria-ch02-capataz":{asset:"mill-ochre-stone.webp",width:16,height:11,tint:0xffffff},
 "valdoria-ch03-patrol":{asset:"copper-stone.webp",width:16,height:11,tint:0xffffff},
 "valdoria-ch03-ronda":{asset:"copper-stone.webp",width:16,height:11,tint:0xe0d7cf},
 "valdoria-ch03-guardian":{asset:"copper-stone.webp",width:16,height:11,tint:0xd6d2c8},
 "valdoria-ch04-skeletons":{asset:"crypt-slate.webp",width:16,height:11,tint:0xffffff},
 "valdoria-ch04-ghouls":{asset:"crypt-slate.webp",width:16,height:11,tint:0xd7deed},
 "valdoria-ch05-gallery":{asset:"crypt-slate.webp",width:20,height:14,textureWidth:16,textureHeight:11,tint:0xb6c2d1},
 "valdoria-ch05-blockade":{asset:"mill-ochre-stone.webp",width:18,height:12,textureWidth:16,textureHeight:11,tint:0xb5bfc8},
 "valdoria-ch05-captain":{asset:"copper-stone.webp",width:18,height:12,textureWidth:16,textureHeight:11,tint:0xc4b8a8},
 "valdoria-ch06-scouts":{asset:"forest-moss-trail.webp",width:18,height:12,textureWidth:16,textureHeight:11,tint:0xd8e2cf},
 "valdoria-ch06-rescue":{asset:"forest-moss-trail.webp",width:18,height:12,textureWidth:16,textureHeight:11,tint:0xd9d4bd},
 "valdoria-ch06-predator":{asset:"forest-root-nest.webp",width:20,height:14,textureWidth:16,textureHeight:11,tint:0xcfd6c6},
 "valdoria-ch07-bats":{asset:"gorge-slate-pass.webp",width:18,height:12,textureWidth:16,textureHeight:11,tint:0xd3dae4},
 "valdoria-ch07-gargoyles":{asset:"gorge-slate-pass.webp",width:20,height:14,textureWidth:16,textureHeight:11,tint:0xc5cedb},
 "valdoria-ch08-orcs":{asset:"fortress-cobble-keep.webp",width:18,height:12,textureWidth:16,textureHeight:11,tint:0xd9cfc3},
 "valdoria-ch08-ogre":{asset:"fortress-cobble-keep.webp",width:20,height:14,textureWidth:16,textureHeight:11,tint:0xcfc2b4},
 "valdoria-ch09-ochre":{asset:"aqueduct-wet-stone.webp",width:18,height:12,textureWidth:16,textureHeight:11,tint:0xc8ded9},
 "valdoria-ch09-cube":{asset:"aqueduct-wet-stone.webp",width:20,height:14,textureWidth:16,textureHeight:11,tint:0xbcd6d0},
 "valdoria-ch10-gate":{asset:"valdoria-siege-square.webp",width:18,height:12,textureWidth:16,textureHeight:11,tint:0xcad2e0},
 "valdoria-ch10-spectres":{asset:"valdoria-siege-square.webp",width:20,height:14,textureWidth:16,textureHeight:11,tint:0xbdc8dc},
 "valdoria-ch11-bronze":{asset:"copper-stone.webp",width:18,height:12,textureWidth:16,textureHeight:11,tint:0xcbb797},
 "valdoria-ch11-sineiro":{asset:"crypt-slate.webp",width:20,height:14,textureWidth:16,textureHeight:11,tint:0xa9bed4},
 "valdoria-ch12-shades":{asset:"crypt-slate.webp",width:18,height:12,textureWidth:16,textureHeight:11,tint:0x9bb2cc},
 "valdoria-ch12-guardian":{asset:"valdoria-siege-square.webp",width:20,height:14,textureWidth:16,textureHeight:11,tint:0x91aac7},
};

/** Larger than the entire permitted camera frustum on ground: play camera can
 * move <=128 world units from target, pan <=8 and clip at camera-space z=200.
 * This plane is visual only and does not extend grid/pick/rules. */
export const GROUND_EXTENT=768;
const FALLBACK:Record<CampaignGroundPreset,number>={
 "valdoria-caravan":0x69764b,"valdoria-ch02-ambush":0x707c53,
 "valdoria-ch02-tome":0x82714f,"valdoria-ch02-capataz":0x8c7555,
 "valdoria-ch03-patrol":0x76614e,"valdoria-ch03-ronda":0x695747,"valdoria-ch03-guardian":0x655747,
 "valdoria-ch04-skeletons":0x625e57,"valdoria-ch04-ghouls":0x5b5c61,
 "valdoria-ch05-gallery":0x4d5662,"valdoria-ch05-blockade":0x5f6870,"valdoria-ch05-captain":0x5c5247,
 "valdoria-ch06-scouts":0x39442f,"valdoria-ch06-rescue":0x434934,"valdoria-ch06-predator":0x2f3528,
 "valdoria-ch07-bats":0x49505a,"valdoria-ch07-gargoyles":0x424954,
 "valdoria-ch08-orcs":0x574e46,"valdoria-ch08-ogre":0x4c433c,
 "valdoria-ch09-ochre":0x394b49,"valdoria-ch09-cube":0x314240,
 "valdoria-ch10-gate":0x41495a,"valdoria-ch10-spectres":0x384052,
 "valdoria-ch11-bronze":0x5e503f,"valdoria-ch11-sineiro":0x455364,
 "valdoria-ch12-shades":0x364457,"valdoria-ch12-guardian":0x2e3b4e,
};
/** Extends the existing image at its exact texel/world-unit scale, mirrored at
 * the texture border. Original pixel density stays unchanged; expanded outdoors
 * have the playable board in the central half of the texture. */
export function groundUvTransform(width:number,height:number){
 const repeatX=GROUND_EXTENT/width,repeatY=GROUND_EXTENT/height;
 return {repeatX,repeatY,offsetX:(1-repeatX)/2,offsetY:(1-repeatY)/2};
}
/** One continuous floor under decor and board; no raycast or physics. The solid
 * fallback immediately covers both the old board base and any exposed slab. */
export async function addCampaignGround(
 group:THREE.Group,
 preset:BoardScenePreset,
 map:ArenaMap,
 alive:()=>boolean,
 load:(url:string)=>Promise<THREE.Texture>=url=>new THREE.TextureLoader().loadAsync(url),
):Promise<boolean>{
 if(preset==="camp-night")return false;
 const spec=CAMPAIGN_GROUND[preset];
 if(!spec||map.width!==spec.width||map.height!==spec.height||!alive())return false;
 const plane=new THREE.PlaneGeometry(GROUND_EXTENT,GROUND_EXTENT);plane.rotateX(-Math.PI/2);
 const material=new THREE.MeshStandardMaterial({color:FALLBACK[preset],roughness:.95,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
 const floor=new THREE.Mesh(plane,material);
 floor.name="campaign-ground-texture";floor.position.y=.002;floor.receiveShadow=true;floor.raycast=()=>{};group.add(floor);
 // Retain clear obstacle squares even when an individual 3D prop is low or loading.
 const markerGeometry=new THREE.PlaneGeometry(.985,.985);markerGeometry.rotateX(-Math.PI/2);
 const markerMaterial=new THREE.MeshBasicMaterial({color:0x231913,transparent:true,opacity:.29,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2});
 const markers=new THREE.InstancedMesh(markerGeometry,markerMaterial,map.walls.length);
 const matrix=new THREE.Matrix4();map.walls.forEach((cell,index)=>{const [x,y]=cell.split(",").map(Number);markers.setMatrixAt(index,matrix.makeTranslation(x!+.5-map.width/2,.004,y!+.5-map.height/2));});
 markers.name="campaign-ground-wall-markers";markers.raycast=()=>{};group.add(markers);
 try{
   const texture=await load(`${GROUND_ASSET_ROOT}/${spec.asset}`);
   if(!alive()){texture.dispose();return false;}
   texture.colorSpace=THREE.SRGBColorSpace;
   texture.wrapS=texture.wrapT=THREE.MirroredRepeatWrapping;
   const uv=groundUvTransform(spec.textureWidth??map.width,spec.textureHeight??map.height);
   texture.repeat.set(uv.repeatX,uv.repeatY);texture.offset.set(uv.offsetX,uv.offsetY);
   texture.anisotropy=4;texture.needsUpdate=true;
   material.map=texture;material.color.set(spec.tint);material.needsUpdate=true;
   return true;
 }catch{return false;}// Continuous tone covers the old slab even on texture 404.
}
