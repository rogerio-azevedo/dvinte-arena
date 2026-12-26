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
 if(spec.fallbackKind==="urn"){
   // Original low-poly terracotta funeral urn, deliberately not a treasure chest.
   const pts=[[.0,0],[.28,0],[.32,.08],[.48,.42],[.43,.66],[.24,.83],[.24,.93],[.32,.96],[.32,1],[.0,1]].map(([x,y])=>new THREE.Vector2(x!*Math.min(w,d),y!*h));
   const urn=new THREE.Mesh(new THREE.LatheGeometry(pts,10),material(spec.fallbackColor));urn.castShadow=true;group.add(urn);
   const rim=new THREE.Mesh(new THREE.TorusGeometry(.37*Math.min(w,d),.025,4,10),material(0x664939));rim.rotation.x=Math.PI/2;rim.position.y=.66*h;group.add(rim);
 }else if(spec.fallbackKind==="rails"){
   for(let x=-w*.42;x<=w*.44;x+=w*.14)box(group,w*.07,h*.5,d*.9,spec.fallbackColor,x,h*.25,0);
   for(const z of [-d*.23,d*.23])box(group,w*.9,h*.45,d*.08,0x65625c,0,h*.75,z);
 }else if(spec.fallbackKind==="tree"){
   box(group,.15,h*.45,.15,0x73543a,0,h*.225,0);
   const canopy=new THREE.Mesh(new THREE.ConeGeometry(Math.min(w,d)*.48,h*.75,6),material(spec.fallbackColor));canopy.position.y=h*.62;canopy.castShadow=true;group.add(canopy);
 }else if(spec.fallbackKind==="building"){
   box(group,w*.78,h*.65,d*.78,spec.fallbackColor,0,h*.325,0);
   const roof=new THREE.Mesh(new THREE.ConeGeometry(Math.min(w,d)*.48,h*.42,4),material(0x584635));roof.rotation.y=Math.PI/4;roof.position.y=h*.79;roof.castShadow=true;group.add(roof);
 }else if(spec.fallbackKind==="rock"){
   const rock=new THREE.Mesh(new THREE.DodecahedronGeometry(.5,0),material(spec.fallbackColor));rock.scale.set(w,h,d);rock.position.y=h*.45;rock.castShadow=true;group.add(rock);
 }else if(spec.fallbackKind==="wagon"){
   // Carroça de carga parada na ponte (cobertura baixa transparente à visão)
   box(group,w*.78,h*.36,d*.88,spec.fallbackColor,0,h*.36,0);
   box(group,w*.74,h*.28,d*.82,0x9b8e78,0,h*.66,0);
   for(const sx of [-.38,.38]){
     const wheel=new THREE.Mesh(new THREE.TorusGeometry(Math.min(w,d)*.24,.035,6,12),material(0x433b35));
     wheel.rotation.y=Math.PI/2;wheel.position.set(sx*w,h*.25,0);wheel.castShadow=true;group.add(wheel);
   }
 }else if(spec.fallbackKind==="fence"){
   box(group,w*.86,h*.65,d*.43,spec.fallbackColor,0,h*.45,0);for(const x of [-.32,.32])box(group,w*.15,h,d*.42,spec.fallbackColor,x*w,h*.5,0);
 }else if(spec.fallbackKind==="root"){
   // Raízes retorcidas e contrafortes de árvore ancestral com musgo no topo
   const trunk=new THREE.Mesh(new THREE.CylinderGeometry(Math.min(w,d)*.24,Math.min(w,d)*.42,h*.92,7),material(spec.fallbackColor));
   trunk.position.y=h*.46;trunk.castShadow=trunk.receiveShadow=true;group.add(trunk);
   for(let i=0;i<3;i++){
     const ang=(i*Math.PI*2)/3+.35;
     const spur=new THREE.Mesh(new THREE.CylinderGeometry(Math.min(w,d)*.09,Math.min(w,d)*.16,h*.68,6),material(spec.fallbackColor));
     spur.position.set(Math.cos(ang)*w*.24,h*.28,Math.sin(ang)*d*.24);
     spur.rotation.z=Math.cos(ang)*.42;spur.rotation.x=-Math.sin(ang)*.42;
     spur.castShadow=spur.receiveShadow=true;group.add(spur);
   }
   const moss=new THREE.Mesh(new THREE.DodecahedronGeometry(Math.min(w,d)*.22,0),material(0x3a5233));
   moss.scale.set(1.2,.45,1.1);moss.position.set(0,h*.9,0);moss.receiveShadow=true;group.add(moss);
 }else box(group,w*.87,h*.83,d*.87,spec.fallbackColor,0,h*.415,0);
 // Fit the primitive too, so a rotated fallback never exceeds its authored footprint.
 const fitted=fitSceneryAsset(group,spec)??group;
 fitted.userData.fogWorldPos={x:spec.x,z:spec.z};
 fitted.userData.fogPerimeter=!spec.blockedCell;
 return fitted;
}
const palettes={road:[0x78805a,0x707a51,0x7b8057],yard:[0x88734f,0x907c56,0x7d6948],planks:[0x6f5239,0x785a3f,0x634b38,0x795d44],mine:[0x77614e,0x806957,0x715b48,0x80624c],mineWorks:[0x645548,0x715e4a,0x7a6652],vault:[0x6b6254,0x74695a,0x645849],crypt:[0x655f58,0x7b7164,0x6c645b],cryptCorridor:[0x575960,0x666169,0x605b60],galleryStone:[0x4e5662,0x57606d,0x49515c],bridgeDeck:[0x646b73,0x6e757d,0x5c636b],archiveStone:[0x5f574e,0x685f55,0x575047],forestTrail:[0x465239,0x4e5b40,0x3f4a34],forestNest:[0x38402e,0x414936,0x323929],gorgeSlate:[0x585e68,0x626872,0x4f555f],fortressKeep:[0x685e54,0x72675c,0x5d544b],aqueductStone:[0x465957,0x4f6360,0x3d4e4c],citySquare:[0x4e5668,0x586175,0x454d5d],bellTower:[0x695b49,0x756652,0x5e5141],abyssCavern:[0x3d4b5e,0x47576d,0x354254]};
export function buildCampaignBattleScenery(group:THREE.Group,preset:CampaignBattlePreset,alive:()=>boolean,load:(url:string)=>Promise<THREE.Object3D>=async(url)=>(await new GLTFLoader().loadAsync(url)).scene):Promise<void>{
 const spec=CAMPAIGN_BATTLE_SCENERY[preset];const {width,height}=spec;
 const surroundColor=spec.floor==="road"?0x667452:spec.floor==="yard"?0x75684d:spec.floor==="bridgeDeck"?0x22303c:spec.floor==="galleryStone"?0x2c323b:spec.floor==="forestTrail"?0x2d3824:spec.floor==="forestNest"?0x22291d:spec.floor==="gorgeSlate"?0x343a42:spec.floor==="fortressKeep"?0x3f3831:spec.floor==="aqueductStone"?0x243332:spec.floor==="citySquare"?0x282f3d:spec.floor==="bellTower"?0x383028:spec.floor==="abyssCavern"?0x1c2533:0x4f493f;
 box(group,width+9,.4,height+9,surroundColor,0,-.25,0);
 const base=box(group,width,.06,height,0x544739,0,-.04,0);base.castShadow=false;
 const cell=new THREE.PlaneGeometry(.998,.998);cell.rotateX(-Math.PI/2);
 const floor=new THREE.InstancedMesh(cell,material(0xffffff),width*height);
 const matrix=new THREE.Matrix4();const random=(x:number,y:number)=>Math.abs(Math.imul(x+17,73856093)^Math.imul(y+19,19349663));
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
   const road=Math.abs(y-(5+Math.sin(x*.45)))<1.35;
   const palette=spec.floor==="road"&&road?[0xa28b64,0x9c835b,0x9f8b66]:palettes[spec.floor];
   floor.setMatrixAt(y*width+x,matrix.makeTranslation(x+.5-width/2,0,y+.5-height/2));
   const tone=new THREE.Color(palette[random(x,y)%palette.length]);
   // Subtle dark base under every real wall makes low props read as blocked cells.
   if(spec.walls.some(p=>p.blockedCell===`${x},${y}`))tone.multiplyScalar(.68);
   floor.setColorAt(y*width+x,tone);
 }
 floor.receiveShadow=true;group.add(floor);
 const entries=[...spec.walls,...spec.decor].map(prop=>({prop,fallback:fallback(prop)}));
 entries.forEach(e=>group.add(e.fallback));
 return Promise.all([...new Set(entries.map(e=>e.prop.asset).filter(asset=>!asset.startsWith("procedural-")))].map(async asset=>{
   try{const model=await load(CARAVAN_ASSET_ROOT+"/"+asset);if(!alive()){disposeObject(model);return;}
     for(const e of entries.filter(e=>e.prop.asset===asset)){
       const fitted=fitSceneryAsset(model.clone(true),e.prop);if(!fitted)continue;
       fitted.userData.fogWorldPos={x:e.prop.x,z:e.prop.z};
       fitted.userData.fogPerimeter=!e.prop.blockedCell;
       fitted.visible=e.fallback.visible;
       group.remove(e.fallback);disposeObject(e.fallback);group.add(fitted);
     }
   }catch{/* Keep fitted primitives; independent of logical walls, no blocking loader. */}
 })).then(()=>undefined);
}
