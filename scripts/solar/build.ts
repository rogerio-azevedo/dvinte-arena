import { bowShot } from "./bow";
import * as T from "three";
import { createKaykitRig, bone } from "../tokens/rig";
import { mat, geo, add, group } from "../tokens/builder";
import { loadKaykitClipLibrary, pickClips } from "../tokens/clips";
import { exportGlb } from "../tokens/export";
const classes = [
  "paladin",
  "cleric",
  "fighter",
  "ranger",
  "rogue",
  "barbarian",
  "wizard",
  "sorcerer",
];
async function create(role: string, f: boolean) {
  const i = classes.indexOf(role),
    alt = f !== Boolean(i % 2);
  const mage = i >= 6,
    light = i >= 3;
  const rig = createKaykitRig(),
    b = (s: string) => bone(rig, s);
  const steel = mat(
      [
        0xbadbe1, 0xf4e3bc, 0x8999b2, 0x704635, 0x463858, 0x864d3a, 0x3e4783,
        0x813655,
      ][i],
      { metal: 0.25 },
    ),
    gold = mat(0xffb740, { metal: 0.24 }),
    dark = mat(0x23203b),
    sea = mat(
      [
        0x067276, 0x8e3240, 0x883227, 0x295540, 0x27263b, 0x383649, 0x272255,
        0x472240,
      ][i],
    ),
    mint = mat(0x33daca, { emissive: 0x086060 }),
    ivory = mat(0xfff2cb),
    skin = mat([0xad603d, 0xe3a275, 0x78432f, 0xc47a56][(i + Number(f)) % 4]),
    leather = mat(0x572d35);
  type P = [number, number, number];
  function ball(n: T.Object3D, m: T.Material, p: P, r: P) {
    return add(n, geo.sphere(1, 10), m, p, [0, 0, 0], r);
  }
  function ring(
    n: T.Object3D,
    m: T.Material,
    y: number,
    r: number,
    h: number,
    k = 1,
  ) {
    return add(
      n,
      geo.cyl(r, r * k, h, 12),
      m,
      [0, y, 0],
      [0, 0, 0],
      [1, 1, 0.83],
    );
  }
  function plate(
    n: T.Object3D,
    m: T.Material,
    p: P,
    points: number[][],
    depth = 0.035,
  ) {
    const shape = new T.Shape(points.map(([x, y]) => new T.Vector2(x, y)));
    return add(
      n,
      new T.ExtrudeGeometry(shape, {
        depth,
        bevelThickness: 0.006,
        bevelSize: 0.006,
        bevelSegments: 1,
      }),
      m,
      p,
    );
  }
  function star(n: T.Object3D, p: P, r: number) {
    plate(
      n,
      gold,
      p,
      Array.from({ length: 16 }, (_, i) => {
        const a = (i * Math.PI) / 8,
          l = r * (i % 2 ? 0.36 : i % 4 ? 0.69 : 1);
        return [l * Math.sin(a), l * Math.cos(a)];
      }),
    );
    add(n, geo.octa(r * 0.37), mint, [p[0], p[1], p[2] + 0.048]);
  }
  const head = b("head"),
    chest = b("chest"),
    hips = b("hips"),
    sp = b("spine");
  if (mage) ring(hips, steel, -0.063, 0.215, 0.49, 1.68);
  if (alt) ring(sp, sea, 0.207, 0.3, 0.107, 0.87);
  ring(hips, sea, 0.126, 0.246, 0.23, 1.22);
  ring(hips, gold, 0.024, 0.287, 0.031);
  ring(sp, steel, 0.225, 0.293, 0.37, 0.75);
  ring(sp, leather, 0.065, 0.266, 0.108);
  ring(sp, gold, 0.12, 0.266, 0.022);
  add(sp, geo.box(0.14, 0.095, 0.04), gold, [0, 0.063, 0.218]);
  plate(
    hips,
    ivory,
    [0, 0.17, 0.237],
    [
      [-0.121, 0.04],
      [0.121, 0.04],
      [0.102, -0.17],
      [0, -0.258],
      [-0.102, -0.17],
    ],
  );
  star(hips, [0, 0.083, 0.244], 0.072);
  ring(chest, steel, 0.04, 0.319, 0.236, 0.9);
  ring(chest, sea, 0.194, 0.278, 0.115, 1.19);
  ring(chest, gold, 0.144, 0.331, 0.025);
  star(chest, [0, 0.036, 0.267], 0.136);
  plate(
    chest,
    sea,
    [0, 0.13, -0.28],
    [
      [-0.26, 0],
      [0.26, 0],
      [0.37, -0.74],
      [0, -0.86],
      [-0.37, -0.74],
    ],
    0.056,
  ).rotation.x = 0.19;
  ball(head, skin, [0, 0.247, 0.03], [0.315, 0.308, 0.31]);
  ball(head, steel, [0, 0.33, -0.05], [0.373, 0.36, 0.346]);
  if (role === "sorcerer") {
    for (const sign of [-1, 1])
      add(
        head,
        geo.octa(0.19),
        mint,
        [sign * 0.28, 0.57, 0],
        [0, 0, -sign * 0.39],
        [0.43, 1.2, 0.45],
      );
  } else if (mage) {
    ring(head, steel, 0.452, 0.5, 0.061);
    add(
      head,
      geo.cone(0.345, 0.56, 9),
      sea,
      [0.044, 0.728, -0.04],
      [0, 0, alt ? -0.23 : 0.16],
    );
    ring(head, gold, 0.511, 0.328, 0.056);
  } else if (role === "barbarian") {
    ring(head, leather, 0.414, 0.372, 0.112);
  } else if (role === "ranger" || role === "rogue") {
    ball(head, sea, [0, 0.392, -0.086], [0.403, 0.372, 0.37]);
    ring(head, sea, 0.485, 0.36, 0.129);
    if (role === "rogue")
      ball(head, dark, [0, 0.117, 0.158], [0.297, 0.113, 0.19]);
  } else {
    ring(head, gold, 0.432, 0.377, 0.057);
    ring(head, steel, 0.488, 0.329, 0.07, 1.09);
  }
  if (!alt && light) {
    for (const sign of [-1, 1])
      plate(
        chest,
        ivory,
        [sign * 0.22, 0.1, 0.092],
        [
          [0, 0],
          [sign * 0.201, 0.124],
          [sign * 0.183, -0.126],
          [0, -0.173],
        ],
      );
  }
  if (alt) {
    for (let j = 0; j < 5; j++)
      ball(
        head,
        sea,
        [0, 0.66 - j * j * 0.013, -j * 0.091],
        [0.106, 0.149, 0.123],
      );
  } else {
    for (const side of [-1, 1])
      add(
        head,
        geo.octa(0.11),
        gold,
        [side * 0.321, 0.301, 0.101],
        [0, 0, 0],
        [0.52, 1.63, 0.87],
      );
  }
  star(head, [0, 0.462, 0.322], 0.102);
  for (const s of [-1, 1]) {
    const side = s === 1 ? "l" : "r";
    ball(head, dark, [s * 0.106, 0.242, 0.316], [0.039, 0.065, 0.029]);
    ball(head, ivory, [s * 0.1, 0.263, 0.34], [0.013, 0.015, 0.01]);
    add(
      head,
      geo.box(0.116, 0.027, 0.024),
      dark,
      [s * 0.113, 0.339, 0.31],
      [0, 0, s * 0.24],
    );
    if (!light)
      plate(
        head,
        steel,
        [0, 0, 0.204],
        [
          [s * 0.232, 0.42],
          [s * 0.341, 0.41],
          [s * 0.328, 0.125],
          [s * 0.232, 0.063],
          [s * 0.2, 0.167],
        ],
      );
    if (role === "barbarian")
      add(
        head,
        geo.cone(0.117, 0.394),
        ivory,
        [s * 0.384, 0.525, 0],
        [0, 0, -s * 0.57],
      );
    if (role === "ranger")
      plate(
        head,
        ivory,
        [s * 0.282, 0.452, 0],
        [
          [0, 0],
          [s * 0.13, 0.05],
          [s * 0.198, 0.299],
          [0, 0.147],
        ],
      );
    if (role === "paladin")
      for (let j = 0; j < (alt ? 3 : 2); j++) {
        const x = s * (0.29 + j * 0.018),
          y = 0.316 + j * 0.045;
        plate(
          head,
          j === 0 ? gold : ivory,
          [x, y, 0.129 - j * 0.06],
          [
            [0, 0],
            [s * 0.11, 0.026],
            [s * (0.236 - j * 0.04), 0.193 + j * 0.083],
            [s * 0.062, 0.121],
            [0, 0.071],
          ],
        );
      }
    const upper = b("upperarm" + side),
      lower = b("lowerarm" + side);
    ring(upper, dark, 0.143, 0.118, 0.266);
    if (alt) ring(upper, sea, 0.175, 0.157, 0.063);
    if (role === "barbarian" || role === "fighter")
      add(
        upper,
        geo.cone(0.08, 0.168),
        ivory,
        [0, 0.036, 0.196],
        [Math.PI / 2, 0, 0],
      );
    ball(upper, steel, [0, 0.071, 0], [0.18, 0.184, 0.178]);
    ring(upper, gold, 0.133, 0.19, 0.048);
    ring(lower, steel, 0.149, 0.122, 0.282, 0.85);
    ring(lower, gold, 0.242, 0.124, 0.045);
    ball(b("hand" + side), leather, [0, 0.07, 0], [0.104, 0.113, 0.106]);
    ring(b("upperleg" + side), dark, 0.11, 0.119, 0.258);
    ring(b("lowerleg" + side), steel, 0.09, 0.138, 0.211, 0.88);
    ring(b("lowerleg" + side), gold, 0.05, 0.14, 0.036);
    const foot = group(b("foot" + side), "Boot" + side);
    foot.rotation.x = -2.38;
    ball(foot, dark, [0, -0.068, 0.062], [0.143, 0.091, 0.203]);
    ball(foot, steel, [0, -0.043, 0.118], [0.14, 0.096, 0.164]);
  }
  const sword = group(
    b(role === "ranger" ? "handslotl" : "handslotr"),
    "Weapon",
  );
  add(sword, geo.cyl(0.032, 0.032, 0.36), leather);
  add(sword, geo.octa(0.068), gold, [0, -0.186, 0]);
  if (role === "fighter" || role === "paladin" || role === "rogue")
    sword.rotation.z = 0.62;
  if (role === "ranger") {
    // Carry the bow diagonally so both tips clear the ground in idle.
    sword.quaternion
      .setFromEuler(new T.Euler(0, 0, -Math.PI / 2))
      .multiply(
        new T.Quaternion().setFromEuler(new T.Euler(0.12, 2.73, 0, "YXZ")),
      );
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
          sword,
          geo.cyl(0.041 - 0.003 * j, 0.044 - 0.003 * j, len + 0.01, 8),
          j === 1 ? leather : j === 2 || j === 6 ? gold : wood,
          [0, (sign * (y + y0)) / 2, (z + z0) / 2],
          [Math.atan2(z - z0, sign * (y - y0)), 0, 0],
        );
      }
      add(sword, geo.octa(0.046), mint, [0, sign * 0.208, -0.013]);
      add(sword, geo.octa(0.032), gold, [0, sign * 0.625, -0.32]);
    }
    const quiver = group(chest, "Aljava", [-0.18, -0.055, -0.365]);
    quiver.rotation.z = f ? 0.58 : 0.47;
    ring(quiver, leather, 0, 0.143, 0.61, 0.82);
    ring(quiver, sea, 0.154, 0.146, 0.185);
    for (const y of [-0.27, 0.082, 0.278])
      ring(quiver, gold, y, y < 0 ? 0.128 : 0.151, 0.034);
    for (let j = -1; j <= 1; j++) {
      const shaft = group(quiver, "Flecha" + (j + 1), [j * 0.067, 0.307, 0]);
      shaft.rotation.z = -j * 0.11;
      const len = 0.37 - j * j * 0.064;
      add(shaft, geo.cyl(0.012, 0.012, len, 6), ivory, [0, len / 2, 0]);
      add(
        shaft,
        geo.octa(0.084),
        j === 0 ? gold : mint,
        [0, len - 0.07, 0],
        [0, 0, 0],
        [0.48, 1, 0.32],
      );
    }
  } else if (mage || role === "cleric" || role === "barbarian") {
    add(
      sword,
      geo.cyl(0.029, 0.036, mage ? 1.27 : 0.61),
      leather,
      [0, 0.21, 0],
    );
    sword.rotation.z = mage ? 1.38 : 0.85;
    const h = mage ? 0.84 : 0.507;
    ring(sword, gold, h - 0.083, 0.061, 0.098);
    if (mage) {
      add(sword, geo.torus(0.133, 0.025), gold, [0, h + 0.062, 0]);
      add(sword, geo.octa(0.102), mint, [0, h + 0.063, 0]);
    } else if (role === "cleric") {
      ball(sword, gold, [0, h, 0], [0.113, 0.122, 0.113]);
      for (let j = 0; j < 6; j++)
        add(
          sword,
          geo.box(0.028, 0.154, 0.251),
          ivory,
          [0, h, 0],
          [0, (j * Math.PI) / 6, 0],
        );
    } else {
      for (const k of [-1, 1])
        plate(
          sword,
          steel,
          [0, h, -0.033],
          [
            [0, 0.05],
            [k * 0.208, 0.158],
            [k * 0.246, -0.165],
            [0, -0.052],
          ],
          0.066,
        );
    }
  } else {
    if (role === "rogue") sword.scale.y = 0.62;
    plate(
      sword,
      gold,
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
      sword,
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
      sword,
      steel,
      [0, 0.21, 0.027],
      [
        [0, 0],
        [0.067, 0],
        [0.049, 0.567],
        [0, 0.67],
      ],
    );
    add(sword, geo.octa(0.073), mint, [0, 0.192, 0]);
  }
  group(sword, "Spell_Origin", [0, mage ? 0.9 : 0.53, 0]);
  if (i <= 2) {
    const shield = group(b("handslotl"), "Escudo", [0.108, 0.14, 0.145]);
    shield.rotation.set(-1.26, 0, -Math.PI / 2);
    const outline = [
      [-0.245, 0.233],
      [0, 0.317],
      [0.245, 0.233],
      [0.214, -0.096],
      [0, -0.35],
      [-0.214, -0.096],
    ];
    if (!alt)
      outline.splice(
        0,
        6,
        ...Array.from({ length: 12 }, (_, j) => [
          0.279 * Math.cos((j * Math.PI) / 6),
          0.279 * Math.sin((j * Math.PI) / 6),
        ]),
      );
    plate(shield, gold, [0, 0, 0], outline, 0.054);
    plate(
      shield,
      sea,
      [0, 0, 0.058],
      outline.map((p) => p.map((x) => x * 0.88)),
    );
    add(shield, geo.torus(0.114, 0.014), ivory, [0, 0.023, 0.11]);
    star(shield, [0, 0.023, 0.112], 0.197);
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
    if (
      (clip.name.includes("Attack") || clip.name.includes("Ranged")) &&
      role !== "ranger" &&
      sword.rotation.z
    ) {
      const t = clip.duration,
        a = sword.rotation.z;
      clip.tracks.push(
        new T.QuaternionKeyframeTrack(
          "Weapon.quaternion",
          [0, t * 0.26, t * 0.76, t],
          [a, 0, 0, a].flatMap((x) => [0, 0, Math.sin(x / 2), Math.cos(x / 2)]),
        ),
      );
    }
  }
  if (role === "ranger") {
    // Open the bow arm away from the cape. Keep the drawn pose untouched.
    for (const clip of clips.filter(
      (c) => c.name === "Idle_A" || c.name === "Walking_A",
    )) {
      const arm = clip.tracks.find((t) => t.name === "upperarml.quaternion")!;
      const carry = new T.Quaternion().setFromAxisAngle(
        new T.Vector3(0, 0, 1),
        0.27,
      );
      for (let j = 0; j < arm.values.length; j += 4) {
        new T.Quaternion()
          .fromArray(arm.values, j)
          .premultiply(carry)
          .normalize()
          .toArray(arm.values, j);
      }
    }
    bowShot(rig, sword, clips);
  }
  rig.traverse((n) => {
    if (n instanceof T.Mesh) {
      n.geometry =
        n.geometry.toNonIndexed instanceof Function && n.geometry.index
          ? n.geometry.toNonIndexed()
          : n.geometry;
      n.geometry.computeVertexNormals();
    }
  });
  await exportGlb(
    rig,
    clips,
    "public/minis/solar/" + role + "-" + (f ? "f" : "m") + ".glb",
  );
}
async function main() {
  for (const role of classes.slice(0, Number(process.argv[2] || 8)))
    for (const f of [true, false]) await create(role, f);
}
void main();
