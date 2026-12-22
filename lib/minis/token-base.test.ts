import { expect, test } from "vitest";
import * as T from "three";
import { softenBase } from "./token-base";
test.each([0.42, 0.84, 1.34])(
  "base %s retains geometry and picking",
  (radius) => {
    const disc = new T.Mesh(
      new T.CylinderGeometry(radius, radius * 1.04, 0.08, 40),
      new T.MeshStandardMaterial(),
    );
    const geometry = disc.geometry;
    const pick = () =>
      new T.Raycaster(
        new T.Vector3(radius - 0.001, 2, 0),
        new T.Vector3(0, -1, 0),
      )
        .intersectObject(disc, true)
        .map((h) => h.distance);
    const before = pick();
    softenBase(disc, 0xff0000);
    disc.updateMatrixWorld();
    expect(before.length).toBeGreaterThan(0);
    expect(pick()).toEqual(before);
    expect(disc.geometry).toBe(geometry);
    expect(disc.material).toMatchObject({
      opacity: 0.3,
      transparent: true,
      depthWrite: false,
    });
  },
);

// The gameplay board removes only fill; preview discs keep their original 0.3 opacity.
test.each([0.42,0.84,1.34])("invisible gameplay fill %s keeps all pick targets and team rim",radius=>{
  const disc=new T.Mesh(new T.CylinderGeometry(radius,radius*1.04,.08,40),new T.MeshStandardMaterial());
  const pick=()=>new T.Raycaster(new T.Vector3(radius-.001,2,0),new T.Vector3(0,-1,0)).intersectObject(disc,true).map(h=>h.distance);
  const before=pick();softenBase(disc,0x18a06c,0);disc.updateMatrixWorld();
  expect(disc.visible).toBe(true);expect(disc.material.visible).toBe(true);
  expect(disc.material).toMatchObject({opacity:0,transparent:true,depthWrite:false});
  expect(before.length).toBeGreaterThan(0);expect(pick()).toEqual(before);
  const rim=disc.children[0] as T.Mesh<T.TorusGeometry,T.MeshBasicMaterial>;
  expect(rim.visible).toBe(true);expect(rim.material.opacity).toBe(1);expect(rim.material.color.getHex()).toBe(0x18a06c);
  expect(rim.geometry.parameters.radius).toBe(radius);
});
