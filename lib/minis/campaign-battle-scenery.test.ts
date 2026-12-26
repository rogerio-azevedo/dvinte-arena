import * as THREE from "three";
import { describe,expect,test } from "vitest";
import { readFileSync,existsSync } from "node:fs";
import { join } from "node:path";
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
import { CAMPAIGN_BATTLE_SCENERY,campaignBattlePreset } from "./campaign-battle-presets";
import { resolveBoardScenePreset } from "./caravan-scenery";
import { buildCampaignBattleScenery } from "./campaign-battle-scenery";
const encounters=[...CHAPTER02_JOURNEY.stages,...CHAPTER03_JOURNEY.stages,...CHAPTER04_JOURNEY.stages,...CHAPTER05_JOURNEY.stages,...CHAPTER06_JOURNEY.stages,...CHAPTER07_JOURNEY.stages,...CHAPTER08_JOURNEY.stages,...CHAPTER09_JOURNEY.stages,...CHAPTER10_JOURNEY.stages,...CHAPTER11_JOURNEY.stages,...CHAPTER12_JOURNEY.stages].flatMap(s=>s.kind==="encounter"?[s.encounter]:[]);
const root=join(process.cwd(),"public/campaign/valedoria/scenery");
describe("Scenery 3D for each Valdória journey battle",()=>{
 test("registry covers all 26 distinct fights from Chapters II–XII, exact current walls without spawn or playable-cell overlap",()=>{
  expect(encounters).toHaveLength(26);
  expect(new Set(encounters.map(encounter=>encounter.id)).size).toBe(26);
  expect(Object.keys(CAMPAIGN_BATTLE_SCENERY).sort()).toEqual(encounters.map(encounter=>encounter.id).sort());
  for(const encounter of encounters){
   const id=campaignBattlePreset(encounter.id)!;expect(id).toBe(encounter.id);
   const spec=CAMPAIGN_BATTLE_SCENERY[id];expect(resolveBoardScenePreset(encounter.map,id)).toBe(id);
   expect(resolveBoardScenePreset(encounter.map)).toBeUndefined();
   expect(resolveBoardScenePreset({...encounter.map,walls:[...encounter.map.walls,"0,0"]},id)).toBeUndefined();
   expect(resolveBoardScenePreset({...encounter.map,height:spec.height+1},id)).toBeUndefined();
   expect(spec.walls.map(p=>p.blockedCell).sort()).toEqual([...encounter.map.walls].sort());
   for(const p of spec.walls){const [x,y]=p.blockedCell!.split(",").map(Number);expect(p.x).toBe(x!+.5-spec.width/2);expect(p.z).toBe(y!+.5-spec.height/2);expect(p.width).toBeLessThan(1);expect(p.depth).toBeLessThan(1);expect([...encounter.partySpawns,...encounter.enemySpawns].some(s=>s.x===x&&s.y===y)).toBe(false);}
   for(const p of spec.decor){expect(p.blockedCell).toBeUndefined();expect(Math.abs(p.x)-p.width/2>=spec.width/2||Math.abs(p.z)-p.depth/2>=spec.height/2).toBe(true);}
  }
 });
 test("all referenced assets ship locally; glTF dependency paths exist",()=>{
   for(const spec of Object.values(CAMPAIGN_BATTLE_SCENERY))for(const p of [...spec.walls,...spec.decor]){
     if(p.asset.startsWith("procedural-"))continue;
     expect(existsSync(join(root,p.asset))).toBe(true);
     if(p.asset.endsWith(".gltf")){const doc=JSON.parse(readFileSync(join(root,p.asset),"utf8"));for(const resource of [...doc.buffers,...doc.images])expect(existsSync(join(root,resource.uri))).toBe(true);}
   }
 });
 test.each(encounters.map(e=>e.id))("%s fits all fallback and loaded props, and keeps primitive on load error",async id=>{
   const key=campaignBattlePreset(id)!;const spec=CAMPAIGN_BATTLE_SCENERY[key];const group=new THREE.Group();
   await buildCampaignBattleScenery(group,key,()=>true,async()=>{throw new Error("offline");});
   expect(group.children.length).toBe(3+spec.walls.length+spec.decor.length);
   function assertPropBounds(g:THREE.Group){for(const p of [...spec.walls,...spec.decor]){
     const model=g.children.find(c=>Math.abs(c.position.x-p.x)<1e-6&&Math.abs(c.position.z-p.z)<1e-6)!;expect(model).toBeTruthy();
     const dims=new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3());
     expect(dims.x).toBeLessThanOrEqual(p.width+1e-6);expect(dims.z).toBeLessThanOrEqual(p.depth+1e-6);expect(dims.y).toBeLessThanOrEqual(p.maxHeight+1e-6);
   }}assertPropBounds(group);
   const loaded=new THREE.Group();await buildCampaignBattleScenery(loaded,key,()=>true,async()=>new THREE.Mesh(new THREE.BoxGeometry(3,4,2),new THREE.MeshStandardMaterial()));assertPropBounds(loaded);
   const stale=new THREE.Group();await buildCampaignBattleScenery(stale,key,()=>false,async()=>new THREE.Mesh(new THREE.BoxGeometry(3,4,2),new THREE.MeshStandardMaterial()));assertPropBounds(stale);
 });
});
