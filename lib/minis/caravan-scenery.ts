import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { ArenaMap } from "@/lib/rules/types";
import { disposeObject } from "./figure";

import { matchesCampaignBattlePreset, type CampaignBattlePreset } from "./campaign-battle-presets";
import { matchesCampNightPreset, type CAMP_NIGHT_PRESET } from "./camp-scenery";

export type BoardScenePreset = "valdoria-caravan" | CampaignBattlePreset | typeof CAMP_NIGHT_PRESET;
const WALLS = ["7,4", "8,4", "7,5", "5,8", "10,8", "9,2"] as const;
export const CARAVAN_ASSET_ROOT = "/campaign/valedoria/scenery";
export function resolveBoardScenePreset(map: ArenaMap, preset?: BoardScenePreset): BoardScenePreset | undefined {
  if (preset === "camp-night") return matchesCampNightPreset(map) ? preset : undefined;
  if (preset && preset !== "valdoria-caravan") return matchesCampaignBattlePreset(map,preset) ? preset : undefined;
  if (preset !== "valdoria-caravan" || map.width !== 16 || map.height !== 12) return undefined;
  const keys = new Set(map.walls);
  return keys.size === WALLS.length && WALLS.every(key => keys.has(key)) ? preset : undefined;
}
export const CARAVAN_OBSTACLE_CELLS = WALLS;
export type SceneryProp = { asset: string; x: number; z: number; width: number; depth: number; maxHeight: number; yaw: number; blockedCell?: string };
const world = (x: number,y: number) => ({ x: x - 7.5, z: y - 5.5 });
const obstacle = (asset: string, x: number,y: number, size: number, maxHeight: number, yaw=0):SceneryProp => ({asset,...world(x,y),width:size,depth:size,maxHeight,yaw,blockedCell:x+","+y});
export const CARAVAN_PROPS = [
  obstacle("crate_A_big.gltf",5,8,.86,.8,.1), obstacle("rock_single_A.gltf",10,8,.88,.73,.3), obstacle("rock_single_B.gltf",9,2,.88,.72,.2),
] as const;
const paint = (color:number) => new THREE.MeshStandardMaterial({color,roughness:.9});
function meshBox(parent: THREE.Object3D,w:number,h:number,d:number,color:number,x:number,y:number,z:number) {
  const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),paint(color));m.position.set(x,y,z);m.castShadow=m.receiveShadow=true;parent.add(m);return m;
}
function tire(radius:number) {
  const wheel=new THREE.Group();
  const rim=new THREE.Mesh(new THREE.TorusGeometry(radius,.037,6,16),paint(0x424343));rim.castShadow=true;wheel.add(rim);
  const hub=new THREE.Mesh(new THREE.CylinderGeometry(.085,.085,.09,8),paint(0x442d20));hub.rotation.x=Math.PI/2;wheel.add(hub);
  for(let i=0;i<4;i++){const spoke=meshBox(wheel,radius*1.75,.052,.06,0x785039,0,0,0);spoke.rotation.z=i*Math.PI/4;}
  return wheel;
}
/** Author-created low-poly wreck; centered on the horizontal 7,4 and 8,4 cells. Detached wheel at 7,5. */
export function caravanWreck() {
  const group=new THREE.Group(),wagon=new THREE.Group(),p=world(7.5,4);
  wagon.position.set(p.x,.38,p.z);wagon.rotation.x=.34;wagon.scale.setScalar(.94);group.add(wagon);
  meshBox(wagon,1.72,.12,.68,0x785039,0,0,0);
  for(let i=0;i<7;i++)meshBox(wagon,.21,.09,.69,i%2?0x8d6244:0x9a7150,-.73+i*.245,.08,0);
  for(const z of [-.32,.32]){meshBox(wagon,1.70,.29,.07,0x785039,0,.20,z);meshBox(wagon,1.72,.055,.08,0x442d20,0,.37,z);for(let i=0;i<5;i++)meshBox(wagon,.055,.40,.08,0x442d20,-.7+i*.35,.22,z);}
  for(const x of [-.76,.76])meshBox(wagon,.075,.28,.68,0x785039,x,.20,0);
  for(const x of [-.55,.55]){meshBox(wagon,.07,.075,.75,0x442d20,x,-.085,0);const w=tire(.28);w.position.set(x,-.13,-.35);wagon.add(w);}
  const attached=tire(.28);attached.position.set(.55,-.13,.35);wagon.add(attached);
  const broken=tire(.35),q=world(7,5);broken.position.set(q.x,.17,q.z);broken.rotation.x=1.15;broken.rotation.z=.21;group.add(broken);
  meshBox(group,.6,.1,.17,0x785039,q.x,.07,q.z-.24).rotation.y=.5;
  return group;
}
function random(seed:number) { return () => ((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296); }
export function caravanFoliage(): SceneryProp[] {
  const out:SceneryProp[]=[],rnd=random(9901);
  for(let i=0;i<32;i++) {
    const side=i%4;let x:number,z:number;
    if(side<2){x=-10.6+Math.floor(i/4)*3+(rnd()-.5)*.8;z=(side===0?-7.7:7.7)-(side===0?1:-1)*rnd()*.9;}
    else{x=side===2?-9.7:9.7;z=-6.5+Math.floor(i/4)*1.85+(rnd()-.5)*.7;}
    // Max horizontal width keeps every tree outside the logical board.
    out.push({asset:i%2?"tree_single_A.gltf":"tree_single_B.gltf",x,z,width:1.8,depth:1.8,maxHeight:2.8+rnd()*.6,yaw:rnd()*Math.PI*2});
  }
  return out;
}
function fallback(spec:SceneryProp) {
  const group=new THREE.Group();
  if(spec.blockedCell)meshBox(group,spec.width,.52,spec.depth,spec.asset.startsWith("crate")?0x785039:0x7b8070,0,.26,0);
  else { meshBox(group,.17,.85,.17,0x775236,0,.425,0);const top=new THREE.Mesh(new THREE.ConeGeometry(.65,1.45,6),paint(0x355f34));top.position.y=1.33;top.castShadow=true;group.add(top); }
  group.position.set(spec.x,0,spec.z);
  group.userData.fogWorldPos={x:spec.x,z:spec.z};
  group.userData.fogPerimeter=!spec.blockedCell;
  return group;
}
export function fitSceneryAsset(model:THREE.Object3D,spec:SceneryProp) {
  // Fit in world-space *after* rotation, not just the original local bbox.
  const pivot=new THREE.Group();pivot.add(model);model.rotation.y+=spec.yaw;pivot.updateMatrixWorld(true);
  const box=new THREE.Box3().setFromObject(pivot),size=box.getSize(new THREE.Vector3()),center=box.getCenter(new THREE.Vector3());
  if(size.x<=0||size.y<=0||size.z<=0||![size.x,size.y,size.z].every(Number.isFinite))return null;
  const scale=Math.min(spec.width/size.x,spec.depth/size.z,spec.maxHeight/size.y);
  if(!Number.isFinite(scale)||scale<=0)return null;
  const group=new THREE.Group();pivot.position.set(-center.x,-box.min.y,-center.z);group.add(pivot);group.scale.setScalar(scale);group.position.set(spec.x,.018,spec.z);
  group.userData.fogWorldPos={x:spec.x,z:spec.z};
  group.userData.fogPerimeter=!spec.blockedCell;
  model.traverse(child=>{if(child instanceof THREE.Mesh){child.castShadow=true;child.receiveShadow=true;}});
  return group;
}
type LoadProp = (url:string)=>Promise<THREE.Object3D>;
export function buildCaravanScenery(
  group:THREE.Group,
  alive:()=>boolean,
  load:LoadProp = async(url)=> (await new GLTFLoader().loadAsync(url)).scene,
):Promise<void> {
  meshBox(group,25,.4,21,0x667e44,0,-.25,0);
  const base=meshBox(group,16,.06,12,0x5c5033,0,-.04,0);base.castShadow=false;
  const g=new THREE.PlaneGeometry(.998,.998);g.rotateX(-Math.PI/2);
  const ground=new THREE.InstancedMesh(g,new THREE.MeshStandardMaterial({roughness:.96}),192);
  const rnd=random(4841),grass=[0x627944,0x697d46,0x617641,0x6f8149,0x697d48,0x637540,0x6d7f44],road=[0xa28c60,0x99835a,0xa78b5d,0x9b855e,0xb09465];
  for(let y=0;y<12;y++)for(let x=0;x<16;x++){const p=world(x,y);ground.setMatrixAt(y*16+x,new THREE.Matrix4().makeTranslation(p.x,0,p.z));const palette=Math.abs(y-(6+Math.sin(x*.4)*1.5))<1.75?road:grass;ground.setColorAt(y*16+x,new THREE.Color(palette[Math.floor(rnd()*palette.length)]));}
  ground.receiveShadow=true;group.add(ground,caravanWreck());
  const entries=[...CARAVAN_PROPS,...caravanFoliage()].map(spec=>({spec,fallback:fallback(spec)}));
  for(const entry of entries)group.add(entry.fallback);
  const urls=[...new Set(entries.map(e=>e.spec.asset))];
  return Promise.all(urls.map(async(asset)=>{
    try{
      const source=await load(CARAVAN_ASSET_ROOT+"/"+asset);
      if(!alive()){disposeObject(source);return;}
      for(const entry of entries.filter(e=>e.spec.asset===asset)){
        const clone=source.clone(true);
        const fitted=fitSceneryAsset(clone,entry.spec);
        if(!fitted)continue;
        fitted.visible=entry.fallback.visible;
        group.remove(entry.fallback);disposeObject(entry.fallback);group.add(fitted);
      }
      // Clones share the loaded mesh resources. Owned by this scenery group, disposed with it.
    }catch{/* Keep visible primitive fallback. Combat/cell state is independent of any asset. */}
  })).then(()=>undefined);
}
