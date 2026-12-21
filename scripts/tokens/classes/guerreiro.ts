import * as THREE from "three";
import { dressBody } from "../body";
import { add, geo, group, mat } from "../builder";
import { bone } from "../rig";

export function dressGuerreiro(rig: THREE.Object3D): void {
  dressBody(rig, { skin: 0xc48a62, cloth: 0x3a2a22, accent: 0x8a1f1f, boot: 0x2a211c });

  const steel = mat(0xb7c0c8, { metal: 0.72, rough: 0.32 });
  const dark = mat(0x4a5560, { metal: 0.55, rough: 0.4 });
  const gold = mat(0xc9a227, { metal: 0.7, rough: 0.35 });
  const tabard = mat(0x8a1f1f, { rough: 0.8 });
  const leather = mat(0x3b2718, { rough: 0.82 });

  add(bone(rig, "chest"), geo.box(0.34, 0.3, 0.22), steel, [0, 0.08, 0.02]);
  add(bone(rig, "chest"), geo.box(0.18, 0.34, 0.04), tabard, [0, 0.02, 0.14]);
  add(bone(rig, "chest"), geo.box(0.08, 0.08, 0.02), gold, [0, 0.1, 0.165]);
  add(bone(rig, "spine"), geo.box(0.26, 0.12, 0.16), dark, [0, 0.04, 0.01]);
  add(bone(rig, "hips"), geo.box(0.28, 0.1, 0.18), leather, [0, 0.02, 0.01]);

  for (const side of ["l", "r"] as const) {
    const sign = side === "l" ? 1 : -1;
    add(bone(rig, `upperarm.${side}`), geo.sphere(0.09, 10), steel, [sign * 0.02, 0.04, 0]);
    add(bone(rig, `lowerarm.${side}`), geo.cyl(0.06, 0.065, 0.18, 10), steel, [0, 0.12, 0]);
    add(bone(rig, `upperleg.${side}`), geo.box(0.12, 0.18, 0.12), dark, [0, 0.1, 0.01]);
    add(bone(rig, `lowerleg.${side}`), geo.cyl(0.065, 0.07, 0.16, 10), steel, [0, 0.08, 0]);
  }

  const head = bone(rig, "head");
  add(head, geo.sphere(0.145, 12), steel, [0, 0.13, 0.01], [0, 0, 0], [1, 0.9, 1.05]);
  add(head, geo.box(0.16, 0.04, 0.08), dark, [0, 0.1, 0.12]);
  add(head, geo.box(0.04, 0.12, 0.02), gold, [0, 0.22, 0.02]);

  const sword = group(bone(rig, "handslot.r"), "Espada_Longa");
  add(sword, geo.box(0.035, 0.62, 0.012), steel, [0, 0.34, 0]);
  add(sword, geo.box(0.16, 0.03, 0.03), gold, [0, 0.04, 0]);
  add(sword, geo.cyl(0.018, 0.02, 0.12, 8), leather, [0, -0.04, 0]);
  add(sword, geo.sphere(0.028, 8), gold, [0, -0.11, 0]);

  const shield = group(bone(rig, "handslot.l"), "Escudo_Heraldico");
  add(shield, geo.cyl(0.2, 0.2, 0.035, 16), steel, [0, 0.08, 0], [Math.PI / 2, 0, 0]);
  add(shield, geo.cyl(0.16, 0.16, 0.02, 16), tabard, [0, 0.08, 0.02], [Math.PI / 2, 0, 0]);
  add(shield, geo.box(0.04, 0.16, 0.02), gold, [0, 0.08, 0.035]);
  add(shield, geo.box(0.12, 0.04, 0.02), gold, [0, 0.08, 0.035]);
}
