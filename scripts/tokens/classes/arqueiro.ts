import * as THREE from "three";
import { dressBody } from "../body";
import { add, geo, group, mat } from "../builder";
import { bone } from "../rig";

export function dressArqueiro(rig: THREE.Object3D): void {
  dressBody(rig, { skin: 0xb9845c, cloth: 0x2f4a32, accent: 0x6b4a28, boot: 0x2a2118 });

  const leather = mat(0x4a3424, { rough: 0.8 });
  const cloth = mat(0x2f4a32, { rough: 0.84 });
  const wood = mat(0x6b4423, { rough: 0.7 });
  const string = mat(0xe8dcc0, { rough: 0.4 });
  const steel = mat(0xb7c0c8, { metal: 0.55, rough: 0.35 });
  const fletch = mat(0x8a1f1f, { rough: 0.7 });

  add(bone(rig, "chest"), geo.box(0.3, 0.28, 0.18), leather, [0, 0.08, 0.02]);
  add(bone(rig, "hips"), geo.box(0.26, 0.1, 0.16), leather, [0, 0.02, 0.01]);

  const cape = group(bone(rig, "chest"), "Cape_Sway", [0, 0.14, -0.13]);
  add(cape, geo.box(0.32, 0.5, 0.025), cloth, [0, -0.2, -0.02]);

  const quiver = group(bone(rig, "chest"), "Aljava", [-0.16, 0.06, -0.12]);
  quiver.rotation.z = 0.35;
  add(quiver, geo.cyl(0.045, 0.05, 0.32, 8), leather);
  for (let i = 0; i < 4; i++) {
    const x = (i - 1.5) * 0.018;
    add(quiver, geo.cyl(0.006, 0.006, 0.28, 6), wood, [x, 0.22, 0]);
    add(quiver, geo.cone(0.016, 0.05, 6), fletch, [x, 0.36, 0]);
  }

  add(bone(rig, "head"), geo.cyl(0.13, 0.14, 0.06, 10), cloth, [0, 0.2, 0.01]);

  const bow = group(bone(rig, "handslot.l"), "Arco");
  add(bow, geo.torus(0.28, 0.016), wood, [0, 0.12, 0], [0, Math.PI / 2, 0], [1, 1.15, 1]);
  add(bow, geo.cyl(0.012, 0.012, 0.12, 8), leather, [0, 0.12, 0]);
  const bowString = group(bow, "BowString", [0.02, 0.12, 0]);
  add(bowString, geo.cyl(0.004, 0.004, 0.52, 6), string);

  const knife = group(bone(rig, "handslot.r"), "Faca");
  add(knife, geo.box(0.018, 0.2, 0.008), steel, [0, 0.12, 0]);
  add(knife, geo.cyl(0.012, 0.014, 0.07, 8), leather, [0, -0.02, 0]);
}
