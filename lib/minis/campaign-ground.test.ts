import * as THREE from "three";
import { expect,test,vi } from "vitest";
import { readFileSync } from "node:fs";
import sharp from "sharp";
import { getCampaignChapter,FIRST_CHAPTER_ID } from "@/lib/campaign/valdoria";
import { CHAPTER02_JOURNEY } from "@/lib/campaign/ch02";
import { CHAPTER03_JOURNEY } from "@/lib/campaign/ch03";
import { CHAPTER04_JOURNEY } from "@/lib/campaign/ch04";
import { CHAPTER05_JOURNEY } from "@/lib/campaign/ch05";
import { CHAPTER06_JOURNEY } from "@/lib/campaign/ch06";
import { CHAPTER07_JOURNEY } from "@/lib/campaign/ch07";
import { CHAPTER08_JOURNEY } from "@/lib/campaign/ch08";
import { CHAPTER09_JOURNEY } from "@/lib/campaign/ch09";
import { CHAPTER10_JOURNEY } from "@/lib/campaign/ch10";
import { CHAPTER11_JOURNEY } from "@/lib/campaign/ch11";
import { CHAPTER12_JOURNEY } from "@/lib/campaign/ch12";
import { campaignBattlePreset } from "./campaign-battle-presets";
import { addCampaignGround,CAMPAIGN_GROUND,GROUND_ASSET_ROOT,GROUND_EXTENT,groundUvTransform,type CampaignGroundPreset } from "./campaign-ground";
const maps=[{preset:"valdoria-caravan" as CampaignGroundPreset,map:getCampaignChapter(FIRST_CHAPTER_ID)!.encounter!.map},...[...CHAPTER02_JOURNEY.stages,...CHAPTER03_JOURNEY.stages,...CHAPTER04_JOURNEY.stages,...CHAPTER05_JOURNEY.stages,...CHAPTER06_JOURNEY.stages,...CHAPTER07_JOURNEY.stages,...CHAPTER08_JOURNEY.stages,...CHAPTER09_JOURNEY.stages,...CHAPTER10_JOURNEY.stages,...CHAPTER11_JOURNEY.stages,...CHAPTER12_JOURNEY.stages].flatMap(s=>s.kind==="encounter"?[{preset:campaignBattlePreset(s.encounter.id)! as CampaignGroundPreset,map:s.encounter.map}]:[])];
test("all twenty-seven boards have an unscaled matching ground-only WebP and shared compact assets",async()=>{
 expect(maps).toHaveLength(27);expect(Object.keys(CAMPAIGN_GROUND)).toHaveLength(27);const files=new Set<string>();
 for(const {preset,map} of maps){const spec=CAMPAIGN_GROUND[preset];expect(spec.width).toBe(map.width);expect(spec.height).toBe(map.height);
  const file=`public${GROUND_ASSET_ROOT}/${spec.asset}`;files.add(file);const img=await sharp(readFileSync(file)).metadata();expect(img.format).toBe("webp");expect(img.width! * (spec.textureHeight??map.height)).toBe(img.height! * (spec.textureWidth??map.width));expect(img.width!/(spec.textureWidth??map.width)).toBe(64);expect(img.height!/(spec.textureHeight??map.height)).toBe(64);}
 expect(files.size).toBe(12);expect([...files].reduce((n,path)=>n+readFileSync(path).length,0)).toBeLessThan(1500000);
});
test.each(maps.map(m=>[m.preset,m.map] as const))("%s preserves dimensions, blocker marker positions, fallback and picking",async(preset,map)=>{
 const group=new THREE.Group(),fallback=new THREE.Mesh(new THREE.PlaneGeometry(map.width,map.height));group.add(fallback);const texture=new THREE.Texture();const source=vi.fn(async()=>texture);const walls=[...map.walls];
 expect(await addCampaignGround(group,preset,map,()=>true,source)).toBe(true);
 expect(source).toHaveBeenCalledWith(`${GROUND_ASSET_ROOT}/${CAMPAIGN_GROUND[preset].asset}`);
 const floor=group.getObjectByName("campaign-ground-texture") as THREE.Mesh<THREE.PlaneGeometry,THREE.MeshStandardMaterial>;
 expect(floor.geometry.parameters.width).toBe(GROUND_EXTENT);expect(floor.geometry.parameters.height).toBe(GROUND_EXTENT);expect(floor.material.map).toBe(texture);expect(floor.position.y).toBeLessThan(.005);
 expect(texture.colorSpace).toBe(THREE.SRGBColorSpace);expect(texture.wrapS).toBe(THREE.MirroredRepeatWrapping);expect(texture.wrapT).toBe(THREE.MirroredRepeatWrapping);
 const spec=CAMPAIGN_GROUND[preset];const tw=spec.textureWidth??map.width,th=spec.textureHeight??map.height;const uv=groundUvTransform(tw,th);
 const mapUV=(x:number,z:number)=>new THREE.Vector2((x+GROUND_EXTENT/2)/GROUND_EXTENT,(z+GROUND_EXTENT/2)/GROUND_EXTENT).multiply(texture.repeat).add(texture.offset);
 expect(mapUV(-map.width/2,-map.height/2).x).toBeCloseTo(.5-map.width/(2*tw),10);expect(mapUV(-map.width/2,-map.height/2).y).toBeCloseTo(.5-map.height/(2*th),10);
 expect(mapUV(map.width/2,map.height/2).x).toBeCloseTo(.5+map.width/(2*tw),10);expect(mapUV(map.width/2,map.height/2).y).toBeCloseTo(.5+map.height/(2*th),10);
 expect(uv.repeatX).toBeCloseTo(GROUND_EXTENT/tw);expect(uv.repeatY).toBeCloseTo(GROUND_EXTENT/th);
 const exterior=mapUV(map.width/2+2,0);expect(exterior.x).toBeGreaterThan(mapUV(map.width/2,0).x);
 expect(group.children).toContain(fallback);const markers=group.getObjectByName("campaign-ground-wall-markers") as THREE.InstancedMesh;
 expect(markers.count).toBe(walls.length);const matrix=new THREE.Matrix4();map.walls.forEach((cell,index)=>{markers.getMatrixAt(index,matrix);const [x,y]=cell.split(",").map(Number);const pos=new THREE.Vector3().setFromMatrixPosition(matrix);expect(pos.x).toBeCloseTo(x!+.5-map.width/2);expect(pos.z).toBeCloseTo(y!+.5-map.height/2);});
 const ray=new THREE.Raycaster(new THREE.Vector3(0,2,0),new THREE.Vector3(0,-1,0));expect(ray.intersectObjects([floor,markers],false)).toHaveLength(0);
 const outside=new THREE.Raycaster(new THREE.Vector3(map.width/2+3,2,0),new THREE.Vector3(0,-1,0));expect(outside.intersectObjects([floor,markers],false)).toHaveLength(0);expect(map.walls).toEqual(walls);
 const offline=new THREE.Group();offline.add(new THREE.Group());expect(await addCampaignGround(offline,preset,map,()=>true,async()=>{throw new Error("404")})).toBe(false);expect(offline.children).toHaveLength(3);const plain=offline.getObjectByName("campaign-ground-texture") as THREE.Mesh<THREE.PlaneGeometry,THREE.MeshStandardMaterial>;expect(plain.geometry.parameters.width).toBe(GROUND_EXTENT);expect(plain.material.map).toBeNull();
 const stale=new THREE.Texture();const disposed=vi.spyOn(stale,"dispose");let active=true;const staleGroup=new THREE.Group();expect(await addCampaignGround(staleGroup,preset,map,()=>active,async()=>{active=false;return stale})).toBe(false);expect(disposed).toHaveBeenCalledOnce();expect((staleGroup.getObjectByName("campaign-ground-texture") as THREE.Mesh<THREE.PlaneGeometry,THREE.MeshStandardMaterial>).material.map).toBeNull();
});

// Bound actual perspective corners at the camera extrema, not only the default orbit.
test("exterior ground covers all visible corner rays at allowed pan, zoom and pitch, desktop to phone",()=>{
 for(const aspect of [.46,1,16/9,3.2])for(const pitch of [Math.PI*.255,Math.PI*.325,88*Math.PI/180])for(const yaw of [0,Math.PI/4,Math.PI/2,Math.PI])for(const target of [new THREE.Vector3(-8,0,-6),new THREE.Vector3(8,0,6)]){
   const camera=new THREE.PerspectiveCamera(38,aspect,.1,200);const dir=new THREE.Vector3(Math.cos(pitch)*Math.cos(yaw),Math.sin(pitch),Math.cos(pitch)*Math.sin(yaw));camera.position.copy(target).addScaledVector(dir,128);camera.lookAt(target);camera.updateMatrixWorld(true);camera.updateProjectionMatrix();
   for(const x of [-1,1])for(const y of [-1,1]){const ray=new THREE.Raycaster();ray.setFromCamera(new THREE.Vector2(x,y),camera);const p=ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0,1,0),-.002),new THREE.Vector3());expect(p).not.toBeNull();expect(Math.abs(p!.x)).toBeLessThan(GROUND_EXTENT/2);expect(Math.abs(p!.z)).toBeLessThan(GROUND_EXTENT/2);expect(p!.clone().project(camera).z).toBeLessThan(1);}
 }
});
