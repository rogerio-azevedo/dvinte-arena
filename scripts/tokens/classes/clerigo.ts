import * as THREE from "three";
import { dressBody } from "../body";
import { add, geo, group, mat } from "../builder";
import { bone } from "../rig";

export function dressClerigo(rig: THREE.Object3D): void {
  dressBody(rig, { skin: 0xb57a55, cloth: 0xd9d0b8, accent: 0xc9a227, boot: 0x3a2a1c });

  const mail = mat(0x9aa3ad, { metal: 0.6, rough: 0.42 });
  const cloth = mat(0xf0e6cc, { rough: 0.86 });
  const gold = mat(0xd4af37, { metal: 0.75, rough: 0.3, emissive: 0x6a4e10, emit: 0.35 });
  const holy = mat(0xffe08a, { metal: 0.4, rough: 0.25, emissive: 0xffcc55, emit: 1.4 });
  const wood = mat(0x5a3a22, { rough: 0.8 });

  add(bone(rig, "chest"), geo.cyl(0.175, 0.165, 0.3, 12), mail, [0, 0.08, 0.01]);
  add(bone(rig, "chest"), geo.box(0.22, 0.4, 0.05), cloth, [0, 0.0, 0.14]);
  add(bone(rig, "chest"), geo.box(0.05, 0.28, 0.02), gold, [0, 0.02, 0.17]);
  add(bone(rig, "hips"), geo.cyl(0.16, 0.18, 0.16, 12), cloth, [0, 0.02, 0.01]);

  const symbol = group(bone(rig, "chest"), "Simbolo_Sagrado", [0, 0.12, 0.19]);
  add(symbol, geo.torus(0.045, 0.01), gold);
  add(symbol, geo.box(0.018, 0.08, 0.018), holy);
  add(symbol, geo.box(0.06, 0.018, 0.018), holy, [0, 0.012, 0]);

  for (const side of ["l", "r"] as const) {
    add(bone(rig, `upperarm.${side}`), geo.capsule(0.062, 0.14), mail, [0, 0.12, 0]);
    add(bone(rig, `lowerarm.${side}`), geo.cyl(0.055, 0.058, 0.16, 10), mail, [0, 0.12, 0]);
  }

  add(bone(rig, "head"), geo.cyl(0.14, 0.145, 0.08, 12), cloth, [0, 0.2, 0.01]);
  add(bone(rig, "head"), geo.box(0.08, 0.02, 0.02), gold, [0, 0.2, 0.14]);

  const mace = group(bone(rig, "handslot.r"), "Maca");
  add(mace, geo.cyl(0.02, 0.022, 0.42, 8), wood, [0, 0.2, 0]);
  add(mace, geo.sphere(0.07, 10), mail, [0, 0.44, 0]);
  add(mace, geo.box(0.12, 0.03, 0.03), gold, [0, 0.44, 0]);
  add(mace, geo.box(0.03, 0.03, 0.12), gold, [0, 0.44, 0]);

  const shield = group(bone(rig, "handslot.l"), "Escudo_Clerigo");
  add(shield, geo.cyl(0.18, 0.18, 0.03, 16), mail, [0, 0.08, 0], [Math.PI / 2, 0, 0]);
  add(shield, geo.torus(0.05, 0.012), gold, [0, 0.08, 0.02]);
}
