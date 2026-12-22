import * as THREE from "three";
import { expect,test,vi } from "vitest";
import { readFileSync } from "node:fs";
import sharp from "sharp";
import { getCampaignChapter,FIRST_CHAPTER_ID } from "@/lib/campaign/valdoria";
import { CHAPTER02_JOURNEY } from "@/lib/campaign/ch02";
import { CHAPTER03_JOURNEY } from "@/lib/campaign/ch03";
import { CHAPTER04_JOURNEY } from "@/lib/campaign/ch04";
import { campaignBattlePreset } from "./campaign-battle-presets";
import { addCampaignGround,CAMPAIGN_GROUND,GROUND_ASSET_ROOT } from "./campaign-ground";
import type { BoardScenePreset } from "./caravan-scenery";
const maps=[{preset:"valdoria-caravan" as BoardScenePreset,map:getCampaignChapter(FIRST_CHAPTER_ID)!.encounter!.map},...[...CHAPTER02_JOURNEY.stages,...CHAPTER03_JOURNEY.stages,...CHAPTER04_JOURNEY.stages].flatMap(s=>s.kind==="encounter"?[{preset:campaignBattlePreset(s.encounter.id)!,map:s.encounter.map}]:[])];
test("all nine boards have an unscaled matching ground-only WebP and shared compact assets",async()=>{
 expect(maps).toHaveLength(9);expect(Object.keys(CAMPAIGN_GROUND)).toHaveLength(9);const files=new Set<string>();
 for(const {preset,map} of maps){const spec=CAMPAIGN_GROUND[preset];expect(spec.width).toBe(map.width);expect(spec.height).toBe(map.height);
  const file=`public${GROUND_ASSET_ROOT}/${spec.asset}`;files.add(file);const img=await sharp(readFileSync(file)).metadata();expect(img.format).toBe("webp");expect(img.width! * map.height).toBe(img.height! * map.width);}
 expect(files.size).toBe(6);expect([...files].reduce((n,path)=>n+readFileSync(path).length,0)).toBeLessThan(650000);
});
test.each(maps.map(m=>[m.preset,m.map] as const))("%s preserves dimensions, blocker marker positions, fallback and picking",async(preset,map)=>{
 const group=new THREE.Group(),fallback=new THREE.Mesh(new THREE.PlaneGeometry(map.width,map.height));group.add(fallback);const texture=new THREE.Texture();const source=vi.fn(async()=>texture);const walls=[...map.walls];
 expect(await addCampaignGround(group,preset,map,()=>true,source)).toBe(true);
 expect(source).toHaveBeenCalledWith(`${GROUND_ASSET_ROOT}/${CAMPAIGN_GROUND[preset].asset}`);
 const floor=group.getObjectByName("campaign-ground-texture") as THREE.Mesh<THREE.PlaneGeometry,THREE.MeshStandardMaterial>;
 expect(floor.geometry.parameters.width).toBe(map.width);expect(floor.geometry.parameters.height).toBe(map.height);expect(floor.material.map).toBe(texture);expect(floor.position.y).toBeLessThan(.005);
 expect(texture.colorSpace).toBe(THREE.SRGBColorSpace);expect(texture.repeat.toArray()).toEqual([1,1]);
 expect(group.children).toContain(fallback);const markers=group.getObjectByName("campaign-ground-wall-markers") as THREE.InstancedMesh;
 expect(markers.count).toBe(walls.length);const matrix=new THREE.Matrix4();map.walls.forEach((cell,index)=>{markers.getMatrixAt(index,matrix);const [x,y]=cell.split(",").map(Number);const pos=new THREE.Vector3().setFromMatrixPosition(matrix);expect(pos.x).toBeCloseTo(x!+.5-map.width/2);expect(pos.z).toBeCloseTo(y!+.5-map.height/2);});
 const ray=new THREE.Raycaster(new THREE.Vector3(0,2,0),new THREE.Vector3(0,-1,0));expect(ray.intersectObjects([floor,markers],false)).toHaveLength(0);expect(map.walls).toEqual(walls);
 const offline=new THREE.Group();offline.add(new THREE.Group());expect(await addCampaignGround(offline,preset,map,()=>true,async()=>{throw new Error("404")})).toBe(false);expect(offline.children).toHaveLength(1);
 const stale=new THREE.Texture();const disposed=vi.spyOn(stale,"dispose");expect(await addCampaignGround(offline,preset,map,()=>false,async()=>stale)).toBe(false);expect(disposed).toHaveBeenCalledOnce();expect(offline.children).toHaveLength(1);
});
