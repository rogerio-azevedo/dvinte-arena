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
  ]);
  for (const clip of clips) {
    clip.tracks = clip.tracks.filter((t) => !t.name.startsWith("root."));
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
function turn(clip: T.AnimationClip, joint: string, x: number, y: number, z: number) {
  const track = clip.tracks.find((t) => t.name === joint + ".quaternion")!;
  const rotation = new T.Quaternion().setFromEuler(new T.Euler(x, y, z));
  for (let j = 0; j < track.values.length; j += 4) {
    new T.Quaternion().fromArray(track.values, j).premultiply(rotation).normalize().toArray(track.values, j);
  }
}
async function main() {
  for (const { id: role } of SOLAR_ROLES.slice(0, Number(process.argv[2] || SOLAR_ROLES.length)))
    for (const f of [true, false]) await create(role, f);
}
void main();
