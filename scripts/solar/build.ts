import { bowShot } from "./bow";
import * as T from "three";
import { createKaykitRig, bone } from "../tokens/rig";
import { mat, geo, add, group } from "../tokens/builder";
import { loadKaykitClipLibrary, pickClips } from "../tokens/clips";
import { exportGlb } from "../tokens/export";
import { dress } from "./heroes";
import { SOLAR_ROLES, type SolarRole as Role } from "../../lib/minis/solar-roles";
import { ball, ring, plate, star, sweep, leather, gold, mint, ivory, silver, dark } from "./shapes";

async function create(role: Role, f: boolean) {
  const staff = role === "wizard" || role === "sorcerer" || role === "druid" || role === "monk";
  const rig = createKaykitRig(),
    b = (s: string) => bone(rig, s);
  const { accentMat, chest } = dress(rig, role, f);
  const weapon = group(b(role === "ranger" ? "handslotl" : "handslotr"), "Weapon");
  add(weapon, geo.cyl(0.032, 0.032, 0.36), leather);
  add(weapon, geo.octa(0.068), gold, [0, -0.186, 0]);
  if (role === "fighter" || role === "paladin" || role === "rogue")
    weapon.rotation.z = role === "paladin" ? 0.9 : role === "rogue" ? 0.32 : 0.64;
  if (role === "ranger") {
    // Carry the bow diagonally so both tips clear the ground in idle.
    weapon.quaternion
      .setFromEuler(new T.Euler(0, 0, -Math.PI / 2))
      .multiply(new T.Quaternion().setFromEuler(new T.Euler(0.12, 2.73, 0, "YXZ")));
    const wood = mat(0xb35e2b);
    for (const sign of [-1, 1]) {
      const points = [
        [0, 0],
        [0.145, 0],
        [0.29, -0.036],
        [0.427, -0.127],
        [0.525, -0.255],
        [0.572, -0.318],
        [0.625, -0.32],
      ];
      for (let j = 1; j < points.length; j++) {
        const [y0, z0] = points[j - 1],
          [y, z] = points[j];
        const len = Math.hypot(y - y0, z - z0);
        add(
          weapon,
          geo.cyl(0.041 - 0.003 * j, 0.044 - 0.003 * j, len + 0.01, 8),
          j === 1 ? leather : j === 2 || j === 6 ? gold : wood,
          [0, (sign * (y + y0)) / 2, (z + z0) / 2],
          [Math.atan2(z - z0, sign * (y - y0)), 0, 0],
        );
      }
      add(weapon, geo.octa(0.046), mint, [0, sign * 0.208, -0.013]);
      add(weapon, geo.octa(0.032), gold, [0, sign * 0.625, -0.32]);
    }
    const quiver = group(chest, "Aljava", [-0.18, -0.055, -0.365]);
    quiver.rotation.z = f ? 0.58 : 0.47;
    ring(quiver, leather, 0, 0.143, 0.61, 0.82);
    ring(quiver, accentMat, 0.154, 0.146, 0.185);
    for (const y of [-0.27, 0.082, 0.278]) ring(quiver, gold, y, y < 0 ? 0.128 : 0.151, 0.034);
    for (let j = -1; j <= 1; j++) {
      const shaft = group(quiver, "Flecha" + (j + 1), [j * 0.067, 0.307, 0]);
      shaft.rotation.z = -j * 0.11;
      const len = 0.37 - j * j * 0.064;
      add(shaft, geo.cyl(0.012, 0.012, len, 6), ivory, [0, len / 2, 0]);
      add(shaft, geo.octa(0.084), j === 0 ? gold : mint, [0, len - 0.07, 0], [0, 0, 0], [0.48, 1, 0.32]);
    }
  } else if (staff || role === "cleric" || role === "barbarian") {
    add(weapon, geo.cyl(0.029, 0.036, staff ? 1.27 : 0.61), leather, [0, 0.21, 0]);
    weapon.rotation.z = staff ? 1.38 : role === "barbarian" ? 1.12 : 0.85;
    const h = staff ? 0.84 : 0.507;
    ring(weapon, gold, h - 0.083, 0.061, 0.098);
    if (role === "druid") {
      for (const s of [-1, 1]) {
        sweep(
          weapon,
          leather,
          [
            [0, h - 0.184, 0],
            [0, h, s * 0.092],
            [0, h + 0.149, s * 0.136],
            [0, h + 0.231, s * 0.056],
          ],
          [0.043, 0.041, 0.023, 0.005],
        );
        add(
          weapon,
          geo.octa(0.094),
          mat(0x92c239),
          [0, h - 0.041, s * 0.155],
          [s * 0.952, 0, 0],
          [0.371, 1.141, 0.442],
        );
      }
      ball(weapon, mint, [0, h + 0.075, 0], [0.093, 0.093, 0.093]);
    } else if (role === "monk") {
      ring(weapon, accentMat, h - 0.013, 0.039, 0.118);
      ring(weapon, gold, h + 0.049, 0.044, 0.026);
      ring(weapon, gold, -0.407, 0.039, 0.06);
    } else if (role === "sorcerer") {
      add(weapon, geo.octa(0.17), mint, [0, h + 0.063, 0], [0, 0, 0], [0.62, 1.32, 0.62]);
      for (const s of [-1, 1])
        add(weapon, geo.octa(0.138), accentMat, [0, h + 0.01, s * 0.101], [s * 0.414, 0, 0], [0.334, 1.24, 0.277]);
    } else if (staff) {
      add(weapon, geo.torus(0.133, 0.025), gold, [0, h + 0.062, 0], [0, -1.23, 0]);
      add(weapon, geo.octa(0.102), mint, [0, h + 0.063, 0]);
    } else if (role === "cleric") {
      ball(weapon, gold, [0, h, 0], [0.113, 0.122, 0.113]);
      for (let j = 0; j < 6; j++)
        add(weapon, geo.box(0.028, 0.154, 0.251), ivory, [0, h, 0], [0, (j * Math.PI) / 6, 0]);
    } else {
      const axe = group(weapon, "Machado", [0, h, 0]);
      axe.rotation.y = -1.04;
      add(axe, geo.box(0.109, 0.216, 0.117), dark);
      for (const s of [-1, 1]) {
        const edge = [
          [0, 0.061],
          [0.161, 0.119],
          [0.247, 0.213],
          [0.294, 0.052],
          [0.291, -0.091],
          [0.222, -0.244],
          [0.163, -0.104],
          [0, -0.059],
        ];
        plate(
          axe,
          silver,
          [0, 0, -0.032],
          edge.map(([x, y]) => [s * x, y]),
          0.064,
        );
        plate(
          axe,
          mat(0x4e637d),
          [0, 0, -0.041],
          edge.map(([x, y]) => [s * x * 0.79, y * 0.78]),
          0.082,
        );
        add(axe, geo.octa(0.059), gold, [0, 0, s * 0.061]);
      }
    }
  } else if (role === "bard") {
    weapon.rotation.z = 0.733;
    add(weapon, geo.cyl(0.004, 0.039, 0.749, 6), silver, [0, 0.527, 0]);
    ball(weapon, gold, [0, 0.143, 0], [0.129, 0.066, 0.129]);
    add(weapon, geo.torus(0.135, 0.017), gold, [0, 0, 0.067], [0, Math.PI / 2, 0]);
  } else if (role === "rogue") {
    const dagger = group(weapon, "Adaga");
    dagger.rotation.y = -0.76;
    plate(
      dagger,
      silver,
      [0, 0.142, -0.02],
      [
        [-0.062, 0],
        [-0.076, 0.164],
        [-0.04, 0.27],
        [0.093, 0.397],
        [0.048, 0.244],
        [0.065, 0],
      ],
    );
    add(dagger, geo.box(0.256, 0.048, 0.087), dark, [0, 0.148, 0]);
    add(dagger, geo.octa(0.063), accentMat, [0, 0.152, 0.036]);
  } else {
    const blade = group(weapon, "Espada");
    blade.rotation.y = -0.67;
    plate(
      blade,
      role === "fighter" ? dark : gold,
      [0, 0.174, -0.025],
      [
        [-0.218, 0.06],
        [-0.17, -0.035],
        [0.17, -0.035],
        [0.218, 0.06],
        [0, 0.012],
      ],
      0.05,
    );
    plate(
      blade,
      ivory,
      [0, 0.21, -0.018],
      [
        [-0.076, 0],
        [0.076, 0],
        [0.054, 0.572],
        [0, 0.697],
        [-0.054, 0.572],
      ],
    );
    plate(
      blade,
      silver,
      [0, 0.21, 0.027],
      [
        [0, 0],
        [0.067, 0],
        [0.049, 0.567],
        [0, 0.67],
      ],
    );
    add(blade, geo.octa(0.073), role === "fighter" ? accentMat : mint, [0, 0.192, 0]);
  }
  group(weapon, "Spell_Origin", [0, staff ? 0.9 : 0.53, 0]);
  if (role === "paladin" || role === "fighter" || role === "cleric") {
    const shield = group(b("handslotl"), "Escudo", [0.108, 0.14, 0.145]);
    shield.rotation.set(-1.26, 0, -Math.PI / 2);
    let outline = [
      [-0.245, 0.233],
      [0, 0.317],
      [0.245, 0.233],
      [0.214, -0.096],
      [0, -0.35],
      [-0.214, -0.096],
    ];
    if (role === "fighter") {
      outline = [
        [-0.256, 0.314],
        [0.256, 0.314],
        [0.256, -0.208],
        [0.167, -0.316],
        [-0.167, -0.316],
        [-0.256, -0.208],
      ];
    } else if (role === "cleric") {
      outline = Array.from({ length: 12 }, (_, j) => [
        0.29 * Math.cos((j * Math.PI) / 6),
        0.29 * Math.sin((j * Math.PI) / 6),
      ]);
    }
    plate(shield, role === "fighter" ? silver : gold, [0, 0, 0], outline, 0.054);
    plate(
      shield,
      accentMat,
      [0, 0, 0.058],
      outline.map((p) => p.map((x) => x * 0.88)),
    );
    if (role === "paladin") {
      add(shield, geo.torus(0.114, 0.014), ivory, [0, 0.023, 0.11]);
      star(shield, [0, 0.023, 0.112], 0.197);
    } else if (role === "cleric") {
      add(shield, geo.box(0.084, 0.402, 0.028), ivory, [0, 0, 0.112]);
      add(shield, geo.box(0.317, 0.083, 0.028), ivory, [0, 0.054, 0.114]);
      add(shield, geo.octa(0.066), gold, [0, 0.054, 0.137]);
    } else {
      for (const y of [-0.034, 0.137])
        plate(
          shield,
          silver,
          [0, y, 0.11],
          [
            [-0.187, 0],
            [0, -0.103],
            [0.187, 0],
            [0.187, 0.081],
            [0, -0.018],
            [-0.187, 0.081],
          ],
        );
    }
  }
  const POSTURE_CLIP_NAMES = [
    "Sit_Floor_Down",
    "Sit_Floor_Idle",
    "Sit_Floor_StandUp",
    "Lie_Down",
    "Lie_Idle",
    "Lie_StandUp",
  ] as const;
  const POSTURE_SET = new Set<string>(POSTURE_CLIP_NAMES);

  const clips = pickClips(await loadKaykitClipLibrary(), [
    "Idle_A",
    "Walking_A",
    "Melee_1H_Attack_Slice_Horizontal",
    "Melee_1H_Attack_Chop",
    "Hit_A",
    "Death_A",
    "Ranged_Magic_Shoot",
    "Ranged_Bow_Release",
    "Ranged_Bow_Draw",
    "Melee_1H_Attack_Stab",
    "Melee_2H_Attack_Chop",
    "Ranged_2H_Shoot",
    ...POSTURE_CLIP_NAMES,
  ]);
  for (const clip of clips) {
    clip.tracks = clip.tracks.filter((t) => !t.name.startsWith("root."));
    if (POSTURE_SET.has(clip.name)) {
      retargetPostureClip(rig, clip, role, weapon);
    }
    if ((clip.name.includes("Attack") || clip.name.includes("Ranged")) && role !== "ranger" && weapon.rotation.z) {
      const t = clip.duration,
        a = weapon.rotation.z;
      clip.tracks.push(
        new T.QuaternionKeyframeTrack(
          "Weapon.quaternion",
          [0, t * 0.26, t * 0.76, t],
          [a, 0, 0, a].flatMap((x) => [0, 0, Math.sin(x / 2), Math.cos(x / 2)]),
        ),
      );
    }
  }
  // Pose offsets in the parent joint's axes. Keep authored strikes, draw and release intact.
  for (const clip of clips) {
    if (clip.name === "Idle_A") {
      switch (role) {
        case "barbarian":
          turn(clip, "upperarmr", -0.168, -0.28, -0.184);
          turn(clip, "upperarml", -0.164, 0, 0.176);
          turn(clip, "chest", 0.105, 0, 0);
          break;
        case "fighter":
          turn(clip, "upperarmr", -0.327, -0.413, -0.144);
          turn(clip, "upperarml", -0.34, 0, -0.122);
          break;
        case "paladin":
          turn(clip, "upperarmr", -0.387, -0.194, -0.064);
          break;
        case "rogue":
          turn(clip, "spine", 0.218, 0.195, 0);
          turn(clip, "head", -0.14, -0.18, 0);
          turn(clip, "upperarmr", -0.657, -0.274, -0.21);
          turn(clip, "upperarml", 0.047, 0, 0.259);
          break;
        case "wizard":
          turn(clip, "upperarmr", -0.134, -0.211, -0.089);
          break;
        case "sorcerer":
          turn(clip, "upperarml", -1.067, -0.15, 0.46);
          turn(clip, "upperarmr", 0.098, -0.371, -0.137);
          break;
        case "druid":
          turn(clip, "upperarmr", -0.086, -0.307, -0.087);
          break;
        case "bard":
          turn(clip, "upperarmr", -0.186, -0.321, -0.163);
          turn(clip, "head", 0, 0.1, -0.121);
          break;
        case "monk":
          turn(clip, "upperarmr", 0.162, -0.425, -0.297);
          turn(clip, "upperarml", -1.104, 0.064, -0.124);
          turn(clip, "chest", 0, -0.171, 0);
          break;
        case "cleric":
          turn(clip, "upperarmr", -0.228, -0.222, 0);
          break;
      }
    }
    if (role === "ranger" && (clip.name === "Idle_A" || clip.name === "Walking_A"))
      turn(clip, "upperarml", 0, 0, 0.27);
  }
  if (role === "ranger") bowShot(rig, weapon, clips);
  rig.traverse((n) => {
    if (n instanceof T.Mesh) {
      n.geometry =
        n.geometry.toNonIndexed instanceof Function && n.geometry.index ? n.geometry.toNonIndexed() : n.geometry;
      n.geometry.computeVertexNormals();
    }
  });
  await exportGlb(rig, clips, "public/minis/solar/" + role + "-" + (f ? "f" : "m") + ".glb");
}
function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function isConstantVec3(values: ArrayLike<number>, target: T.Vector3, eps = 1e-4): boolean {
  for (let i = 0; i < values.length; i += 3) {
    if (
      Math.abs(values[i]! - target.x) > eps ||
      Math.abs(values[i + 1]! - target.y) > eps ||
      Math.abs(values[i + 2]! - target.z) > eps
    ) {
      return false;
    }
  }
  return true;
}

function retargetPostureClip(rig: T.Group, clip: T.AnimationClip, role: Role, weapon: T.Group) {
  const restUnit = new T.Vector3(1, 1, 1);
  // Prune redundant constant scale and constant rest-position tracks to keep GLBs compact.
  clip.tracks = clip.tracks.filter((track) => {
    const dot = track.name.indexOf(".");
    if (dot < 0) return true;
    const nodeName = track.name.slice(0, dot);
    const prop = track.name.slice(dot + 1);
    if (prop === "scale") {
      return !isConstantVec3(track.values, restUnit, 1e-3);
    }
    if (prop === "position" && nodeName !== "hips") {
      const node = rig.getObjectByName(nodeName);
      if (node && isConstantVec3(track.values, node.position, 1e-3)) {
        return false;
      }
    }
    return true;
  });

  const hipsPos = clip.tracks.find((t) => t.name === "hips.position");
  const hipsRot = clip.tracks.find((t) => t.name === "hips.quaternion");
  if (!hipsPos || !hipsRot) return;

  const isLie = clip.name.startsWith("Lie_");
  const times = Array.from(hipsPos.times);
  const up = new T.Vector3();
  const qTmp = new T.Quaternion();

  // Compute continuous sitWeight (0=standing, 1=sitting low) & lieWeight (0=upright, 1=lying horizontal)
  // directly from hips kinematics so Down end === Idle === StandUp start with zero pop.
  const sitWeights: number[] = [];
  const lieWeights: number[] = [];
  for (let i = 0; i < times.length; i += 1) {
    const y = hipsPos.values[i * 3 + 1]!;
    // Sample hips quaternion at matching time (closest index)
    const qi = Math.min(
      Math.floor(hipsRot.values.length / 4) - 1,
      Math.round((i / Math.max(1, times.length - 1)) * (hipsRot.times.length - 1)),
    );
    qTmp.fromArray(hipsRot.values, qi * 4);
    up.set(0, 1, 0).applyQuaternion(qTmp);
    const lieW = isLie ? clamp01((0.68 - Math.abs(up.y)) / 0.52) : 0;
    const sitW = clamp01((0.36 - y) / (0.36 - 0.085)) * (1 - lieW * 0.6);
    lieWeights.push(lieW);
    sitWeights.push(sitW);
    if (lieW > 0) {
      // Lift lying torso slightly so chunky Solar pauldrons, sleeves, hats, and robes rest flush on the bedroll/ground.
      const lift = role === "wizard" || role === "druid" || role === "barbarian" ? 0.14 : 0.11;
      hipsPos.values[i * 3 + 1] = y + lift * lieW;
    }
  }

  // Smoothly compress/drape floor-length robes and tabards when sitting on the floor.
  const skirt = rig.getObjectByName("RobeSkirt");
  if (skirt) {
    const minScaleY =
      role === "wizard"
        ? 0.35
        : role === "cleric"
          ? 0.48
          : role === "druid"
            ? 0.54
            : role === "paladin"
              ? 0.64
              : 0.74;
    const scaleVals: number[] = [];
    for (let i = 0; i < times.length; i += 1) {
      const s = sitWeights[i]!;
      scaleVals.push(1 + 0.08 * s, 1 - (1 - minScaleY) * s, 1 + 0.14 * s);
    }
    clip.tracks.push(new T.VectorKeyframeTrack("RobeSkirt.scale", times, scaleVals));
  }

  // Drape back capes/mantles so they rest behind the hero instead of piercing the ground.
  const mantleNode = rig.getObjectByName("Mantle");
  if (mantleNode) {
    const scaleVals: number[] = [];
    const rotVals: number[] = [];
    const restQ = mantleNode.quaternion.clone();
    const targetQ = new T.Quaternion();
    for (let i = 0; i < times.length; i += 1) {
      const s = sitWeights[i]!;
      const l = lieWeights[i]!;
      const compress = Math.max(s * 0.34, l * 0.25);
      scaleVals.push(1, 1 - compress, 1);
      targetQ.copy(restQ).multiply(new T.Quaternion().setFromEuler(new T.Euler(-0.32 * s + 0.18 * l, 0, 0)));
      rotVals.push(targetQ.x, targetQ.y, targetQ.z, targetQ.w);
    }
    clip.tracks.push(new T.VectorKeyframeTrack("Mantle.scale", times, scaleVals));
    clip.tracks.push(new T.QuaternionKeyframeTrack("Mantle.quaternion", times, rotVals));
  }

  // Sorcerer split coat tails
  for (const side of [-1, 1]) {
    const tail = rig.getObjectByName(`Casaca${side}`);
    if (!tail) continue;
    const scaleVals: number[] = [];
    for (let i = 0; i < times.length; i += 1) {
      const w = Math.max(sitWeights[i]! * 0.5, lieWeights[i]! * 0.44);
      scaleVals.push(1, 1 - w, 1);
    }
    clip.tracks.push(new T.VectorKeyframeTrack(`${tail.name}.scale`, times, scaleVals));
  }

  // Rogue trailing scarf
  const scarf = rig.getObjectByName("Scarf");
  if (scarf && isLie) {
    const restQ = scarf.quaternion.clone();
    const scaleVals: number[] = [];
    const rotVals: number[] = [];
    const q = new T.Quaternion();
    for (let i = 0; i < times.length; i += 1) {
      const l = lieWeights[i]!;
      q.copy(restQ).multiply(new T.Quaternion().setFromEuler(new T.Euler(0, -1.45 * l, 0.65 * l)));
      rotVals.push(q.x, q.y, q.z, q.w);
      scaleVals.push(1 - 0.58 * l, 1, 1);
    }
    clip.tracks.push(new T.QuaternionKeyframeTrack("Scarf.quaternion", times, rotVals));
    clip.tracks.push(new T.VectorKeyframeTrack("Scarf.scale", times, scaleVals));
  }

  // Bard lute slung across torso: tuck neatly along chest while lying down
  const lute = rig.getObjectByName("Alaude");
  if (lute && isLie) {
    const restPos = lute.position.clone();
    const restQ = lute.quaternion.clone();
    const posVals: number[] = [];
    const rotVals: number[] = [];
    const q = new T.Quaternion();
    for (let i = 0; i < times.length; i += 1) {
      const l = lieWeights[i]!;
      posVals.push(restPos.x + 0.08 * l, restPos.y + 0.18 * l, restPos.z - 0.34 * l);
      q.copy(restQ).multiply(new T.Quaternion().setFromEuler(new T.Euler(0.35 * l, 0, 0.65 * l)));
      rotVals.push(q.x, q.y, q.z, q.w);
    }
    clip.tracks.push(new T.VectorKeyframeTrack("Alaude.position", times, posVals));
    clip.tracks.push(new T.QuaternionKeyframeTrack("Alaude.quaternion", times, rotVals));
  }

  // Shield on left arm: rotate flat parallel to the floor and rest on top of the forearm while lying down.
  const shield = rig.getObjectByName("Escudo");
  if (shield && isLie) {
    const restQ = shield.quaternion.clone();
    const restPos = shield.position.clone();
    const rotVals: number[] = [];
    const posVals: number[] = [];
    const q = new T.Quaternion();
    for (let i = 0; i < times.length; i += 1) {
      const l = lieWeights[i]!;
      q.copy(restQ).multiply(new T.Quaternion().setFromEuler(new T.Euler(-0.35 * l, 1.35 * l, 0)));
      rotVals.push(q.x, q.y, q.z, q.w);
      posVals.push(restPos.x - 0.18 * l, restPos.y + 0.04 * l, restPos.z + 0.06 * l);
    }
    clip.tracks.push(new T.QuaternionKeyframeTrack("Escudo.quaternion", times, rotVals));
    clip.tracks.push(new T.VectorKeyframeTrack("Escudo.position", times, posVals));
  }

  // Weapons (bow / long staff): angle gently parallel to the ground while lying down
  if (isLie && (role === "ranger" || role === "wizard" || role === "sorcerer" || role === "druid" || role === "monk")) {
    const restQ = weapon.quaternion.clone();
    const restPos = weapon.position.clone();
    const rotVals: number[] = [];
    const posVals: number[] = [];
    const q = new T.Quaternion();
    const delta = role === "ranger" ? new T.Euler(-0.75, -0.7, -0.5) : new T.Euler(0, 0, -0.65);
    for (let i = 0; i < times.length; i += 1) {
      const l = lieWeights[i]!;
      q.copy(restQ).multiply(new T.Quaternion().setFromEuler(new T.Euler(delta.x * l, delta.y * l, delta.z * l)));
      rotVals.push(q.x, q.y, q.z, q.w);
      if (role === "ranger") {
        posVals.push(restPos.x - 0.18 * l, restPos.y + 0.08 * l, restPos.z + 0.05 * l);
      }
    }
    clip.tracks.push(new T.QuaternionKeyframeTrack("Weapon.quaternion", times, rotVals));
    if (role === "ranger") {
      clip.tracks.push(new T.VectorKeyframeTrack("Weapon.position", times, posVals));
    }
  }

  // Keep posture clips lightweight by removing near-identical interior keyframes.
  downsamplePostureTracks(clip);
  clip.optimize();
}

function downsamplePostureTracks(clip: T.AnimationClip): void {
  const isIdle = clip.name.endsWith("_Idle");
  const stride = isIdle ? 3 : 2;
  for (const track of clip.tracks) {
    const count = track.times.length;
    if (count <= 4) continue;
    const itemSize = track.getValueSize();
    const keep: number[] = [0];
    for (let i = stride; i < count - 1; i += stride) {
      keep.push(i);
    }
    keep.push(count - 1);
    const nextTimes = new Float32Array(keep.length);
    const nextValues = new Float32Array(keep.length * itemSize);
    for (let k = 0; k < keep.length; k += 1) {
      const src = keep[k]!;
      nextTimes[k] = track.times[src]!;
      for (let c = 0; c < itemSize; c += 1) {
        nextValues[k * itemSize + c] = track.values[src * itemSize + c]!;
      }
    }
    track.times = nextTimes;
    track.values = nextValues;
  }
}

function turn(clip: T.AnimationClip, joint: string, x: number, y: number, z: number) {
  const track = clip.tracks.find((t) => t.name === joint + ".quaternion")!;
  const rotation = new T.Quaternion().setFromEuler(new T.Euler(x, y, z));
  for (let j = 0; j < track.values.length; j += 4) {
    new T.Quaternion().fromArray(track.values, j).premultiply(rotation).normalize().toArray(track.values, j);
  }
}
async function main() {
  const args = process.argv.slice(2);
  const selected =
    args.length > 0 && args.every((arg) => Number.isNaN(Number(arg)))
      ? SOLAR_ROLES.filter((entry) => args.includes(entry.id))
      : SOLAR_ROLES.slice(0, Number(args[0] || SOLAR_ROLES.length));
  for (const { id: role } of selected)
    for (const f of [true, false]) await create(role, f);
}
void main();
