import * as THREE from "three";
import { dressBody } from "../body";
import { add, geo, group, mat } from "../builder";
import { bone } from "../rig";

export function dressLadino(rig: THREE.Object3D): void {
  dressBody(rig, { skin: 0xa56b48, cloth: 0x2a2420, accent: 0x4a3020, boot: 0x1c1612 });

  const leather = mat(0x3a2a20, { rough: 0.78 });
  const strap = mat(0x1f1712, { rough: 0.7 });
  const steel = mat(0xc5ced6, { metal: 0.7, rough: 0.28 });
  const hood = mat(0x241c18, { rough: 0.88 });

  add(bone(rig, "chest"), geo.box(0.3, 0.28, 0.18), leather, [0, 0.08, 0.02]);
  add(bone(rig, "chest"), geo.box(0.32, 0.04, 0.2), strap, [0, 0.16, 0.02]);
  add(bone(rig, "spine"), geo.box(0.26, 0.05, 0.16), strap, [0, 0.1, 0.01]);
  add(bone(rig, "hips"), geo.box(0.26, 0.08, 0.16), leather, [0, 0.02, 0.01]);
  add(bone(rig, "hips"), geo.box(0.08, 0.1, 0.06), strap, [0.14, 0.04, 0.08]);

  const head = bone(rig, "head");
  add(head, geo.sphere(0.15, 12), hood, [0, 0.14, -0.01], [0, 0, 0], [1.05, 1, 1.1]);
  add(head, geo.box(0.2, 0.08, 0.12), hood, [0, 0.08, 0.08]);
  add(head, geo.cone(0.08, 0.16, 8), hood, [0, 0.28, -0.04], [0.4, 0, 0]);

  for (const side of ["l", "r"] as const) {
    add(bone(rig, `upperarm.${side}`), geo.capsule(0.058, 0.14), leather, [0, 0.12, 0]);
    add(bone(rig, `lowerarm.${side}`), geo.cyl(0.05, 0.052, 0.14, 8), strap, [0, 0.12, 0]);
    add(bone(rig, `lowerleg.${side}`), geo.cyl(0.06, 0.062, 0.14, 8), leather, [0, 0.08, 0]);
  }

  const dagger = (slot: string, name: string) => {
    const blade = group(bone(rig, slot), name);
    add(blade, geo.box(0.02, 0.28, 0.008), steel, [0, 0.18, 0]);
    add(blade, geo.box(0.08, 0.02, 0.02), strap, [0, 0.04, 0]);
    add(blade, geo.cyl(0.014, 0.016, 0.08, 8), leather, [0, -0.02, 0]);
  };
  dagger("handslot.r", "Adaga_Direita");
  dagger("handslot.l", "Adaga_Esquerda");
}
