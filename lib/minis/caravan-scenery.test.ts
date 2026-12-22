import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import { CAMPAIGN_VALDORIA } from "@/lib/campaign/valdoria";
import { buildCaravanScenery, CARAVAN_OBSTACLE_CELLS, CARAVAN_PROPS, caravanFoliage, caravanWreck, fitSceneryAsset, resolveBoardScenePreset } from "./caravan-scenery";

const map = CAMPAIGN_VALDORIA.chapters[0]!.encounter!.map;
describe("caravan visual scenery",()=>{
  it("activates only explicit exact ch01 layout, independent of save/render state",()=>{
    expect(resolveBoardScenePreset(map)).toBeUndefined();
    expect(resolveBoardScenePreset(map,"valdoria-caravan")).toBe("valdoria-caravan");
    expect([...CARAVAN_OBSTACLE_CELLS].sort()).toEqual([...map.walls].sort());
    expect(resolveBoardScenePreset({...map, walls:[...map.walls,"0,0"]},"valdoria-caravan")).toBeUndefined();
    expect(resolveBoardScenePreset({...map,width:15},"valdoria-caravan")).toBeUndefined();
  });
  it("keeps every scenery prop on a blocked cell or outside the playable rect",()=>{
    expect(CARAVAN_PROPS.map(p=>p.blockedCell)).toEqual(["5,8","10,8","9,2"]);
    for(const p of caravanFoliage()) expect(Math.abs(p.x)-p.width/2>=8 || Math.abs(p.z)-p.depth/2>=6).toBe(true);
    const group=caravanWreck();
    const wagon=new THREE.Box3().setFromObject(group.children[0]!);
    expect(wagon.min.x).toBeGreaterThanOrEqual(-1);
    expect(wagon.max.x).toBeLessThanOrEqual(1);
    expect(wagon.min.z).toBeGreaterThanOrEqual(-2);
    expect(wagon.max.z).toBeLessThanOrEqual(-1);
    for(const child of group.children.slice(1)){
      const b=new THREE.Box3().setFromObject(child);
      expect(b.min.x).toBeGreaterThanOrEqual(-1);
      expect(b.max.x).toBeLessThanOrEqual(0);
      expect(b.min.z).toBeGreaterThanOrEqual(-1);
      expect(b.max.z).toBeLessThanOrEqual(0);
    }
  });
  it("normalizes the rotated bounding box, including the base",()=>{
    const p=CARAVAN_PROPS[0]!;
    const m=new THREE.Mesh(new THREE.BoxGeometry(6,9,2),new THREE.MeshStandardMaterial());
    const obj=fitSceneryAsset(m,p)!;
    const b=new THREE.Box3().setFromObject(obj);
    const size=b.getSize(new THREE.Vector3());
    expect(size.x).toBeLessThanOrEqual(p.width+1e-6);
    expect(size.z).toBeLessThanOrEqual(p.depth+1e-6);
    expect(size.y).toBeLessThanOrEqual(p.maxHeight+1e-6);
    expect(b.min.y).toBeCloseTo(.018,5);
  });
  it("dedupes five model URLs, retains fallbacks on network errors, never mutates logical walls",async()=>{
    const g=new THREE.Group(),before=JSON.stringify(map);
    const load=vi.fn().mockRejectedValue(new Error("404"));
    const pending=buildCaravanScenery(g,()=>true,load);
    const count=g.children.length;
    await pending;
    expect(load).toHaveBeenCalledTimes(5);
    expect(g.children.length).toBe(count);
    expect(JSON.stringify(map)).toBe(before);
    expect(count).toBe(39);
  });
  it("does not attach late GLTFs to a disposed/rebuilt board",async()=>{
    const g=new THREE.Group(),load=vi.fn(async()=>new THREE.Mesh(new THREE.BoxGeometry(1,1,1),new THREE.MeshStandardMaterial()));
    const pending=buildCaravanScenery(g,()=>false,load);
    const original=[...g.children];
    await pending;expect(g.children).toEqual(original);
  });
});
