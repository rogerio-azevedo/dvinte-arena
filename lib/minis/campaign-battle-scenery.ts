import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { CARAVAN_ASSET_ROOT,fitSceneryAsset } from "./caravan-scenery";
import { CAMPAIGN_BATTLE_SCENERY, type BattleSceneryProp,type CampaignBattlePreset } from "./campaign-battle-presets";
import { disposeObject } from "./figure";

const material=(color:number)=>new THREE.MeshStandardMaterial({color,roughness:.96});
function box(parent:THREE.Object3D,w:number,h:number,d:number,color:number,x:number,y:number,z:number){
 const mesh=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material(color));mesh.position.set(x,y,z);mesh.castShadow=mesh.receiveShadow=true;parent.add(mesh);return mesh;
}
function fallback(spec:BattleSceneryProp){
 const group=new THREE.Group();const w=spec.width,d=spec.depth,h=spec.maxHeight;
 if(spec.fallbackKind==="tree"){
   box(group,.15,h*.45,.15,0x73543a,0,h*.225,0);
   const canopy=new THREE.Mesh(new THREE.ConeGeometry(Math.min(w,d)*.48,h*.75,6),material(spec.fallbackColor));canopy.position.y=h*.62;canopy.castShadow=true;group.add(canopy);
 }else if(spec.fallbackKind==="building"){
   box(group,w*.78,h*.65,d*.78,spec.fallbackColor,0,h*.325,0);
   const roof=new THREE.Mesh(new THREE.ConeGeometry(Math.min(w,d)*.48,h*.42,4),material(0x584635));roof.rotation.y=Math.PI/4;roof.position.y=h*.79;roof.castShadow=true;group.add(roof);
 }else if(spec.fallbackKind==="rock"){
   const rock=new THREE.Mesh(new THREE.DodecahedronGeometry(.5,0),material(spec.fallbackColor));rock.scale.set(w,h,d);rock.position.y=h*.45;rock.castShadow=true;group.add(rock);
 }else if(spec.fallbackKind==="fence"){
   box(group,w*.86,h*.65,d*.43,spec.fallbackColor,0,h*.45,0);for(const x of [-.32,.32])box(group,w*.15,h,d*.42,spec.fallbackColor,x*w,h*.5,0);
 }else box(group,w*.87,h*.83,d*.87,spec.fallbackColor,0,h*.415,0);
 // Fit the primitive too, so a rotated fallback never exceeds its authored footprint.
 return fitSceneryAsset(group,spec)??group;
}
const palettes={road:[0x78805a,0x707a51,0x7b8057],yard:[0x88734f,0x907c56,0x7d6948],planks:[0x6f5239,0x785a3f,0x634b38,0x795d44]};
export function buildCampaignBattleScenery(group:THREE.Group,preset:CampaignBattlePreset,alive:()=>boolean,load:(url:string)=>Promise<THREE.Object3D>=async(url)=>(await new GLTFLoader().loadAsync(url)).scene):Promise<void>{
 const spec=CAMPAIGN_BATTLE_SCENERY[preset];const {width,height}=spec;
 box(group,width+9,.4,height+9,spec.floor==="road"?0x667452:spec.floor==="yard"?0x75684d:0x4f493f,0,-.25,0);
 const base=box(group,width,.06,height,0x544739,0,-.04,0);base.castShadow=false;
 const cell=new THREE.PlaneGeometry(.998,.998);cell.rotateX(-Math.PI/2);
 const floor=new THREE.InstancedMesh(cell,material(0xffffff),width*height);
 const matrix=new THREE.Matrix4();const random=(x:number,y:number)=>Math.abs(Math.imul(x+17,73856093)^Math.imul(y+19,19349663));
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
   const road=Math.abs(y-(5+Math.sin(x*.45)))<1.35;
   const palette=spec.floor==="road"&&road?[0xa28b64,0x9c835b,0x9f8b66]:palettes[spec.floor];
   floor.setMatrixAt(y*width+x,matrix.makeTranslation(x+.5-width/2,0,y+.5-height/2));
   floor.setColorAt(y*width+x,new THREE.Color(palette[random(x,y)%palette.length]));
 }
 floor.receiveShadow=true;group.add(floor);
 const entries=[...spec.walls,...spec.decor].map(prop=>({prop,fallback:fallback(prop)}));
 entries.forEach(e=>group.add(e.fallback));
 return Promise.all([...new Set(entries.map(e=>e.prop.asset))].map(async asset=>{
   try{const model=await load(CARAVAN_ASSET_ROOT+"/"+asset);if(!alive()){disposeObject(model);return;}
     for(const e of entries.filter(e=>e.prop.asset===asset)){
       const fitted=fitSceneryAsset(model.clone(true),e.prop);if(!fitted)continue;
       group.remove(e.fallback);disposeObject(e.fallback);group.add(fitted);
     }
   }catch{/* Keep fitted primitives; independent of logical walls, no blocking loader. */}
 })).then(()=>undefined);
}
