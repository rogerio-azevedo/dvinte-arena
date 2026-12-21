import * as THREE from "three";
import { dressBody } from "../body";
import { add, geo, group, mat } from "../builder";
import { bone } from "../rig";

export function dressMago(rig: THREE.Object3D): void {
  dressBody(rig, { skin: 0xc4926e, cloth: 0x1b2450, accent: 0x3d6ad6, boot: 0x1a1420 });

  const robe = mat(0x1c2758, { rough: 0.86 });
  const trim = mat(0x6ea0ff, { rough: 0.4, emissive: 0x2a5cff, emit: 0.7 });
  const gold = mat(0xc9a227, { metal: 0.65, rough: 0.35 });
  const wood = mat(0x4a301c, { rough: 0.82 });
  const crystal = mat(0x7ad7ff, { metal: 0.2, rough: 0.2, emissive: 0x3ab4ff, emit: 1.6 });
  const page = mat(0xe8dcc0, { rough: 0.8 });

  add(bone(rig, "chest"), geo.cyl(0.18, 0.17, 0.32, 12), robe, [0, 0.06, 0.01]);
  add(bone(rig, "spine"), geo.cyl(0.16, 0.17, 0.22, 12), robe, [0, 0.08, 0.01]);
  add(bone(rig, "hips"), geo.cyl(0.17, 0.22, 0.28, 12), robe, [0, -0.04, 0.01]);
  add(bone(rig, "chest"), geo.torus(0.12, 0.012), trim, [0, 0.18, 0.02], [Math.PI / 2, 0, 0]);
  add(bone(rig, "chest"), geo.octa(0.035), crystal, [0, 0.1, 0.18]);

  const cape = group(bone(rig, "chest"), "Cape_Sway", [0, 0.12, -0.14]);
  add(cape, geo.box(0.34, 0.55, 0.03), robe, [0, -0.22, -0.02]);
  add(cape, geo.box(0.36, 0.04, 0.035), trim, [0, -0.48, -0.02]);

  for (const side of ["l", "r"] as const) {
    add(bone(rig, `upperarm.${side}`), geo.capsule(0.07, 0.14), robe, [0, 0.12, 0]);
    add(bone(rig, `lowerarm.${side}`), geo.cyl(0.07, 0.08, 0.18, 10), robe, [0, 0.12, 0]);
  }

  const head = bone(rig, "head");
  add(head, geo.cyl(0.15, 0.16, 0.04, 12), robe, [0, 0.2, 0]);
  add(head, geo.cone(0.13, 0.28, 10), robe, [0, 0.34, -0.01], [0.15, 0, 0]);
  add(head, geo.torus(0.12, 0.012), gold, [0, 0.22, 0.01], [Math.PI / 2, 0, 0]);

  const staff = group(bone(rig, "handslot.r"), "Cajado");
  add(staff, geo.cyl(0.018, 0.022, 0.95, 8), wood, [0, 0.28, 0]);
  add(staff, geo.torus(0.04, 0.01), gold, [0, 0.7, 0], [Math.PI / 2, 0, 0]);
  const origin = group(staff, "Spell_Origin", [0, 0.78, 0]);
  add(origin, geo.octa(0.055), crystal);
  add(origin, geo.sphere(0.03, 8), crystal, [0, 0.05, 0]);

  const book = group(bone(rig, "hips"), "Grimorio", [0.2, 0.08, 0.12]);
  add(book, geo.box(0.12, 0.16, 0.04), robe, [0, 0, 0]);
  add(book, geo.box(0.1, 0.14, 0.03), page, [0, 0, 0.02]);
  add(book, geo.box(0.02, 0.04, 0.05), gold, [0.05, 0, 0.01]);
}
