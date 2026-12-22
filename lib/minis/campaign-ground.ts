import * as THREE from "three";
import type { BoardScenePreset } from "./caravan-scenery";
import type { ArenaMap } from "@/lib/rules/types";

export const GROUND_ASSET_ROOT="/campaign/valedoria/ground";
export const CAMPAIGN_GROUND:Record<BoardScenePreset,{asset:string;width:number;height:number;tint:number}>= {
 "valdoria-caravan":{asset:"caravan-grass-road.webp",width:16,height:12,tint:0xffffff},
 "valdoria-ch02-ambush":{asset:"mill-grass-road.webp",width:16,height:11,tint:0xffffff},
 "valdoria-ch02-tome":{asset:"mill-yard-earth.webp",width:16,height:11,tint:0xece6d8},
 "valdoria-ch02-capataz":{asset:"mill-ochre-stone.webp",width:16,height:11,tint:0xffffff},
 "valdoria-ch03-patrol":{asset:"copper-stone.webp",width:16,height:11,tint:0xffffff},
 "valdoria-ch03-ronda":{asset:"copper-stone.webp",width:16,height:11,tint:0xe0d7cf},
 "valdoria-ch03-guardian":{asset:"copper-stone.webp",width:16,height:11,tint:0xd6d2c8},
 "valdoria-ch04-skeletons":{asset:"crypt-slate.webp",width:16,height:11,tint:0xffffff},
 "valdoria-ch04-ghouls":{asset:"crypt-slate.webp",width:16,height:11,tint:0xd7deed},
};

/** Attach one continuous floor texture above the flat, already-rendered fallback.
 * This mesh is decorative only: the original cell meshes and logical walls own all picking/rules. */
export async function addCampaignGround(
 group:THREE.Group,
 preset:BoardScenePreset,
 map:ArenaMap,
 alive:()=>boolean,
 load:(url:string)=>Promise<THREE.Texture>=url=>new THREE.TextureLoader().loadAsync(url),
):Promise<boolean>{
 const spec=CAMPAIGN_GROUND[preset];
 if(!spec||map.width!==spec.width||map.height!==spec.height)return false;
 try{
   const texture=await load(`${GROUND_ASSET_ROOT}/${spec.asset}`);
   if(!alive()){texture.dispose();return false;}
   texture.colorSpace=THREE.SRGBColorSpace;
   texture.wrapS=texture.wrapT=THREE.ClampToEdgeWrapping;
   texture.anisotropy=4;
   const plane=new THREE.PlaneGeometry(map.width,map.height);plane.rotateX(-Math.PI/2);
   const floor=new THREE.Mesh(plane,new THREE.MeshStandardMaterial({map:texture,color:spec.tint,roughness:.95,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1}));
   floor.name="campaign-ground-texture";floor.position.y=.002;floor.receiveShadow=true;floor.raycast=()=>{};group.add(floor);
   // Retain clear obstacle squares even when an individual 3D prop is low or loading.
   const markerGeometry=new THREE.PlaneGeometry(.985,.985);markerGeometry.rotateX(-Math.PI/2);
   const markerMaterial=new THREE.MeshBasicMaterial({color:0x231913,transparent:true,opacity:.29,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2});
   const markers=new THREE.InstancedMesh(markerGeometry,markerMaterial,map.walls.length);
   const matrix=new THREE.Matrix4();map.walls.forEach((cell,index)=>{const [x,y]=cell.split(",").map(Number);markers.setMatrixAt(index,matrix.makeTranslation(x!+.5-map.width/2,.004,y!+.5-map.height/2));});
   markers.name="campaign-ground-wall-markers";markers.raycast=()=>{};group.add(markers);
   return true;
 }catch{return false;}// Flat fallback is already visible and never discarded.
}
