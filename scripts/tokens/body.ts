import * as THREE from "three";
import { add, geo, mat } from "./builder";
import { bone } from "./rig";

export interface BodyPalette {
  skin: number;
  cloth: number;
  accent: number;
  boot: number;
}

export function dressBody(rig: THREE.Object3D, palette: BodyPalette): void {
  const skin = mat(palette.skin, { rough: 0.62 });
  const cloth = mat(palette.cloth, { rough: 0.84 });
  const accent = mat(palette.accent, { rough: 0.7 });
  const boot = mat(palette.boot, { rough: 0.78 });
  const eyeWhite = mat(0xf2e6c9, { rough: 0.4 });
  const iris = mat(0x1a120e, { rough: 0.35 });

  add(bone(rig, "hips"), geo.cyl(0.13, 0.15, 0.16, 12), cloth, [0, 0.04, 0]);
  add(bone(rig, "spine"), geo.cyl(0.14, 0.13, 0.2, 12), cloth, [0, 0.08, 0.01]);
  add(bone(rig, "chest"), geo.cyl(0.16, 0.15, 0.28, 12), cloth, [0, 0.08, 0.01]);
  add(bone(rig, "chest"), geo.box(0.28, 0.08, 0.16), accent, [0, 0.18, 0.02]);

  const head = bone(rig, "head");
  add(head, geo.sphere(0.13, 14), skin, [0, 0.12, 0.02]);
  add(head, geo.sphere(0.028, 8), eyeWhite, [-0.045, 0.13, 0.13]);
  add(head, geo.sphere(0.028, 8), eyeWhite, [0.045, 0.13, 0.13]);
  add(head, geo.sphere(0.014, 8), iris, [-0.045, 0.13, 0.152]);
  add(head, geo.sphere(0.014, 8), iris, [0.045, 0.13, 0.152]);
  add(head, geo.box(0.03, 0.04, 0.04), skin, [0, 0.1, 0.14]);
  add(head, geo.sphere(0.03, 8), skin, [-0.12, 0.11, 0.02]);
  add(head, geo.sphere(0.03, 8), skin, [0.12, 0.11, 0.02]);

  for (const side of ["l", "r"] as const) {
    add(bone(rig, `upperarm.${side}`), geo.capsule(0.055, 0.14), cloth, [0, 0.12, 0]);
    add(bone(rig, `lowerarm.${side}`), geo.capsule(0.048, 0.14), cloth, [0, 0.12, 0]);
    add(bone(rig, `hand.${side}`), geo.box(0.07, 0.08, 0.05), skin, [0, 0.05, -0.01]);
    add(bone(rig, `upperleg.${side}`), geo.capsule(0.07, 0.12), cloth, [0, 0.1, 0]);
    add(bone(rig, `lowerleg.${side}`), geo.capsule(0.058, 0.1), cloth, [0, 0.08, 0]);
    add(bone(rig, `foot.${side}`), geo.box(0.09, 0.06, 0.16), boot, [0, 0.02, 0.04]);
  }
}
