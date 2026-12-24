import * as T from "three";
import { mergeGeometries, mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import type { Elandor } from "../../../lib/minis/elandor";
import { group, mat, geo, add } from "../../../scripts/tokens/builder";
import { ball, ring, plate, form, sweep, type Point } from "../../../scripts/solar/shapes";
const gold = mat(0xf3bc63, { metal: 0.28 }),
  bronze = mat(0x996036),
  iron = mat(0x364259),
  silver = mat(0xbdd5e7, { metal: 0.22 }),
  pearl = mat(0xf4f5ed),
  ink = mat(0x141725),
  leather = mat(0x4c2924),
  hair = mat(0xc1cadc),
  shadow = mat(0x707c98),
  beard = mat(0x683221),
  ice = mat(0x62deff),
  jade = mat(0x4ae1ad);
const sides = [-1, 1];
function gem(n: T.Group, m: T.Material, p: Point, r: number) {
  add(n, geo.octa(r), m, p, [0, 0, 0], [0.64, 1, 0.45]);
}
function chevron(n: T.Group, m: T.Material, y: number, z: number, w: number, h: number) {
  plate(
    n,
    m,
    [0, y, z],
    [
      [-w, h],
      [0, 0],
      [w, h],
      [w, h - 0.04],
      [0, -0.065],
      [-w, h - 0.04],
    ],
    0.018,
  );
}

// The twins share this entire group, including side locks, temples and expression.
function portrait(head: T.Group, elf: boolean, dwarf: boolean, skin: T.Material) {
  const brow = elf ? shadow : dwarf ? leather : iron;
  const face = group(head, "Face");
  form(face, skin, [
    [-0.035, 0.116, 0.139, 0, 0.076],
    [0.045, 0.217, 0.215, 0, 0.065],
    [0.162, 0.291, 0.263, 0, 0.044],
    [0.32, 0.303, 0.275, 0, 0.028],
    [0.486, 0.266, 0.246],
    [0.559, 0.166, 0.177],
  ]);
  for (const s of sides) {
    const x = 0.118 * s;
    ball(face, ink, [x, 0.224, 0.291], [0.069, 0.052, 0.028]);
    ball(face, elf ? ice : dwarf ? gold : mat(0xffb339), [x, 0.224, 0.31], [0.048, 0.035, 0.017]);
    if (elf || dwarf) ball(face, ink, [x, 0.224, 0.324], [0.021, 0.032, 0.012]);
    ball(face, pearl, [x - 0.009, 0.238, 0.333], [0.011, 0.012, 0.007]);
    add(face, geo.box(0.167, 0.041, 0.043), brow, [x, 0.29, 0.297], [0, s * 0.277, s * (elf ? 0.145 : 0.282)]);
    // angular cheek planes and recessed lines
    plate(
      face,
      dwarf ? bronze : elf ? mat(0xc78769) : iron,
      [s * 0.14, 0.154, 0.277],
      [
        [0, 0.004],
        [s * 0.092, 0.037],
        [s * 0.037, -0.012],
      ],
      0.007,
    ).rotation.y = s * 0.447;
    if (elf) {
      plate(
        face,
        skin,
        [s * 0.246, 0.151, 0.012],
        [
          [0, 0.135],
          [s * 0.241, 0.251],
          [s * 0.088, -0.002],
          [0, -0.033],
        ],
        0.078,
      );
      plate(
        face,
        mat(0xc27e66),
        [s * 0.27, 0.183, 0.098],
        [
          [0, 0.069],
          [s * 0.161, 0.165],
          [s * 0.041, 0.01],
        ],
        0.008,
      );
    }
  }
  form(
    face,
    skin,
    [
      [0.104, 0.047, 0.033, 0, 0.307],
      [0.151, dwarf ? 0.078 : 0.049, 0.057, 0, 0.302],
      [0.26, 0.023, 0.026, 0, 0.285],
    ],
    7,
  );
  add(face, geo.box(0.114, 0.013, 0.02), leather, [0, 0.073, 0.281]);
  if (elf || dwarf) {
    const locks = group(head, "Hair");
    ball(locks, elf ? shadow : leather, [0, 0.317, -0.089], [0.351, 0.344, 0.313]);
    for (const s of sides) {
      for (let j = 0; j < 4; j++) {
        const x = s * (0.078 + j * 0.072);
        sweep(
          locks,
          elf ? (j % 2 ? hair : pearl) : j % 2 ? leather : beard,
          [
            [x * 0.53, 0.456, 0.242],
            [x, 0.557 - j * 0.026, 0.114],
            [x * 1.13, 0.546 - j * 0.026, -0.17],
            [x * 1.15, 0.161, -0.324 + j * 0.037],
            [x * 1.32, elf ? -0.632 + j * 0.082 : -0.205, -0.429 + j * 0.061],
          ],
          [0.062, 0.12, 0.117, 0.109, 0.003],
        );
      }
      sweep(
        locks,
        elf ? hair : leather,
        [
          [s * 0.018, 0.435, 0.239],
          [s * 0.16, 0.489, 0.223],
          [s * 0.263, 0.384, 0.149],
          [s * 0.26, 0.19, 0.163],
          [s * 0.278, elf ? -0.262 : 0.01, 0.237],
        ],
        [0.022, 0.083, 0.056, 0.037, 0.003],
      );
      if (elf)
        sweep(
          locks,
          pearl,
          [
            [s * 0.026, 0.469, 0.28],
            [s * 0.158, 0.516, 0.245],
            [s * 0.233, 0.391, 0.216],
            [s * 0.247, 0.116, 0.217],
          ],
          [0.016, 0.031, 0.024, 0.003],
        );
    }
  }
  if (dwarf) {
    form(head, leather, [
      [-0.263, 0.106, 0.108, 0, 0.265],
      [0.026, 0.298, 0.196, 0, 0.152],
      [0.178, 0.283, 0.131, 0, 0.051],
    ]);
    for (const s of sides)
      sweep(
        head,
        beard,
        [
          [0, 0.103, 0.327],
          [s * 0.106, 0.107, 0.349],
          [s * 0.239, -0.006, 0.304],
        ],
        [0.041, 0.069, 0.024],
      );
    for (const k of [-1, 0, 1]) {
      const braid = group(head, "Braid" + (k + 1), [k * 0.217, 0.025, 0.355 - Math.abs(k) * 0.044]);
      braid.scale.setScalar(k ? 0.813 : 1);
      for (let j = 0; j < 5; j++)
        ball(
          braid,
          j % 2 ? leather : beard,
          [(j % 2 ? 1 : -1) * 0.028, -j * 0.077, 0.024],
          [0.092, 0.111, 0.085],
        ).rotation.z = j % 2 ? 0.63 : -0.63;
      for (const y of [-0.134, -0.365]) ring(braid, gold, y, 0.112, 0.043);
      form(braid, beard, [
        [-0.547, 0.01, 0.014],
        [-0.429, 0.087, 0.074],
        [-0.353, 0.079, 0.059],
      ]);
    }
  }
  if (!elf && !dwarf) {
    form(head, iron, [
      [0.282, 0.324, 0.287],
      [0.422, 0.337, 0.291],
      [0.553, 0.258, 0.211],
      [0.61, 0.138, 0.107],
    ]);
    for (const s of sides) {
      for (let j = 0; j < 4; j++) {
        const x = s * j * 0.081;
        plate(
          head,
          j % 2 ? shadow : silver,
          [x, 0.298, 0.336 - j * 0.024],
          [
            [0, -0.036],
            [-0.082, 0.132],
            [s * (0.026 + j * 0.032), 0.445 - 0.042 * j],
            [0.081, 0.118],
          ],
          0.032,
        ).rotation.set(-0.285, s * j * 0.196, 0);
      }
      for (let j = 0; j < 4; j++)
        plate(
          head,
          j % 2 ? iron : silver,
          [s * 0.206, 0.263 - j * 0.061, 0.218],
          [
            [0, 0.031],
            [s * 0.133, 0.127],
            [s * 0.083, -0.026],
            [s * 0.024, -0.058],
          ],
          0.043,
        ).rotation.y = s * 0.444;
      add(head, geo.box(0.169, 0.029, 0.03), gold, [s * 0.132, 0.284, 0.321], [0, s * 0.311, s * 0.288]);
    }
    gem(head, gold, [0, 0.38, 0.363], 0.069);
  }
}
function wing(body: T.Group, s: number) {
  const w = group(body, "Wing" + (s > 0 ? "L" : "R"), [s * 0.186, 0.531, -0.184]);
  const joint: Point = [s * 0.456, 0.644, -0.031];
  sweep(
    w,
    iron,
    [[0, 0, 0], [s * 0.185, 0.145, 0], joint, [s * 0.552, 0.739, 0], [s * 0.665, 0.693, 0]],
    [0.092, 0.066, 0.063, 0.033, 0.002],
  );
  const fan = group(w, "Fan" + (s > 0 ? "L" : "R"), joint);
  // Scalloped membrane, each spoke traces the edge of the neighbouring panel.
  const ends = [
    [0.004, -0.731],
    [0.264, -0.899],
    [0.474, -0.704],
    [0.628, -0.414],
    [0.694, -0.151],
  ];
  for (let i = 0; i < ends.length; i++) {
    const [x, y] = ends[i];
    sweep(
      fan,
      silver,
      [
        [0, 0, 0],
        [s * x * 0.67, y * 0.431, 0.013],
        [s * x, y, 0],
      ],
      [0.042, 0.023, 0.002],
    );
    if (i) {
      const [a, b] = ends[i - 1];
      plate(
        fan,
        i % 2 ? shadow : mat(0x899abb),
        [0, 0, -0.028],
        [
          [0, 0],
          [s * x * 0.67, y * 0.431],
          [s * x, y],
          [s * (x + a) * 0.485, (y + b) * 0.413],
          [s * a, b],
          [s * a * 0.67, b * 0.431],
        ],
        0.019,
      );
    }
  }
  return { s, w, fan };
}
function armament(weapon: T.Group, elf: boolean, dwarf: boolean, trim: T.Material, stone: T.Material) {
  if (elf) {
    add(weapon, geo.cyl(0.032, 0.047, 1.53, 9), leather, [0, 0.124, 0]);
    for (const h of [-0.58, -0.213, 0.175, 0.782, 0.847]) ring(weapon, trim, h, 0.049, 0.046);
    for (const s of sides)
      sweep(
        weapon,
        trim,
        [
          [0, 0.757, 0],
          [s * 0.111, 0.899, 0],
          [s * 0.144, 1.047, 0],
          [s * 0.074, 1.202, 0],
        ],
        [0.048, 0.029, 0.022, 0.002],
      );
    gem(weapon, stone, [0, 1.009, 0], 0.148);
  } else {
    const width = dwarf ? 0.134 : 0.086,
      len = dwarf ? 1.224 : 1.102;
    add(weapon, geo.cyl(0.044, 0.044, 0.547, 9), leather);
    gem(weapon, gold, [0, -0.286, 0], 0.092);
    plate(
      weapon,
      trim,
      [0, 0.239, -0.042],
      [
        [-0.3, 0.114],
        [-0.251, -0.026],
        [0, -0.073],
        [0.251, -0.026],
        [0.3, 0.114],
        [0.21, 0.041],
        [0, 0.017],
        [-0.21, 0.041],
      ],
      0.084,
    );
    for (const s of sides) {
      plate(
        weapon,
        s < 0 ? pearl : silver,
        [0, 0.245, -0.029],
        [
          [0, 0],
          [s * width, 0.073],
          [s * width * 0.776, len - 0.203],
          [0, len],
        ],
        0.058,
      );
      add(weapon, geo.box(0.021, len - 0.234, 0.014), iron, [0, 0.29 + (len - 0.234) / 2, s * 0.037]);
      gem(weapon, trim, [0, 0.313, s * 0.054], 0.102);
    }
    group(weapon, "Contact", [0, 0.245 + len, 0]);
  }
}
function shield(slot: T.Group, special: boolean) {
  const n = group(slot, special ? "Shield_Alternate" : "Escudo", [0, 0, 0.121]);
  const outline = [
    [-0.306, 0.302],
    [0, 0.37],
    [0.306, 0.302],
    [0.254, -0.083],
    [0, -0.421],
    [-0.254, -0.083],
  ];
  plate(n, gold, [0, 0, 0], outline, 0.056);
  plate(
    n,
    special ? iron : shadow,
    [0, 0, 0.07],
    outline.map((p) => p.map((x) => x * 0.903)),
  );
  for (const s of sides)
    plate(
      n,
      silver,
      [0, 0, 0.12],
      [
        [0, 0.218],
        [s * 0.221, 0.239],
        [s * 0.135, 0.035],
        [0, -0.27],
      ],
      0.017,
    );
  gem(n, gold, [0, 0.036, 0.168], 0.125);
  if (special) {
    for (const s of sides)
      for (let j = 0; j < 3; j++)
        plate(
          n,
          pearl,
          [0, 0.044 - j * 0.061, 0.179],
          [
            [0, 0],
            [s * 0.26, 0.154],
            [s * 0.105, -0.011],
            [0, -0.065],
          ],
          0.012,
        );
    n.scale.setScalar(0.00001);
  }
}
// Collapse the decorative meshes into one vertex-coloured surface per joint.
function bake(n: T.Group) {
  const parts: T.BufferGeometry[] = [];
  for (const mesh of [...n.children]) {
    if (mesh instanceof T.Group) bake(mesh);
    if (!(mesh instanceof T.Mesh)) continue;
    mesh.updateMatrix();
    const g: T.BufferGeometry = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry;
    g.applyMatrix4(mesh.matrix);
    g.deleteAttribute("uv");
    g.computeVertexNormals();
    const color = new T.BufferAttribute(new Uint8Array(g.attributes.position.count * 3), 3, true);
    const c = mesh.material.color;
    for (let i = 0; i < color.count; i++) color.setXYZ(i, c.r, c.g, c.b);
    g.setAttribute("color", color);
    parts.push(g);
    n.remove(mesh);
  }
  if (parts.length) n.add(new T.Mesh(mergeVertices(mergeGeometries(parts)), surface));
}
const surface = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.66, metalness: 0.12 });
export function model(hero: Elandor) {
  const elf = hero.weaponId === "quarterstaff",
    dwarf = hero.role === "fighter",
    paladin = hero.role === "paladin",
    red = hero.role === "sorcerer";
  const root = new T.Group();
  root.name = "Root";
  const frame = group(root, "Pose"),
    body = group(frame, "Chest"),
    head = group(body, "Head", [0, dwarf ? 0.634 : 0.734, 0.031]);
  const skin = mat(elf ? 0xf1bc95 : dwarf ? 0xcc8054 : 0xe0a07d);
  const cloth = mat(red ? 0x90152e : elf ? 0x19448b : dwarf ? 0x652e20 : 0x233760);
  const accent = red ? iron : dwarf ? bronze : elf ? mat(0x4476ba) : silver;
  const trim = red ? silver : gold,
    stone = red ? jade : ice;
  const hip = dwarf ? 0.476 : 0.592,
    width = elf ? 0.26 : dwarf ? 0.361 : 0.317,
    shoulder = dwarf ? 0.497 : 0.554;
  portrait(head, elf, dwarf, skin);
  ring(body, skin, dwarf ? 0.58 : 0.665, 0.123, 0.254);
  form(body, elf ? cloth : iron, [
    [-0.109, 0.309, 0.197],
    [0.161, 0.232, 0.179],
    [0.468, width + 0.039, 0.238],
    [0.601, width, 0.202],
  ]);
  const waist = dwarf ? 0.322 : 0.261;
  ring(body, leather, 0.114, waist, 0.126);
  for (const y of [0.067, 0.173]) ring(body, trim, y, waist + 0.008, 0.023);
  gem(body, trim, [0, 0.114, waist * 0.85], 0.104);
  if (elf) {
    const hem = group(body, "Robe");
    form(hem, cloth, [
      [-0.491, 0.443, 0.352],
      [-0.391, 0.421, 0.334],
      [0.025, 0.292, 0.224],
      [0.132, 0.216, 0.172],
    ]);
    for (const [y, r] of [
      [-0.448, 0.44],
      [-0.39, 0.423],
    ])
      ring(hem, trim, y, r, 0.021);
    form(body, red ? ink : accent, [
      [-0.417, 0.449, 0.108, 0, -0.36],
      [0.302, 0.346, 0.081, 0, -0.263],
      [0.598, 0.281, 0.119, 0, -0.149],
    ]);
    for (const s of sides) {
      const stole = group(body, "Stole" + (s + 1), [s * 0.181, 0.589, 0.19]);
      stole.rotation.z = s * 0.185;
      plate(
        stole,
        red ? ink : accent,
        [0, 0, 0],
        [
          [-0.071, 0.04],
          [0.071, 0.04],
          [0.063, -0.404],
          [-0.06, -0.404],
        ],
        0.029,
      );
      for (const x of [-0.068, 0.068]) add(stole, geo.box(0.016, 0.435, 0.019), trim, [x, -0.177, 0.028]);
      for (let j = 0; j < 3; j++) gem(stole, stone, [0, -0.104 * j - 0.061, 0.042], 0.041);
    }
    const panel = group(body, "Tabard", [0, 0.074, 0.201]);
    panel.rotation.x = -0.296;
    plate(
      panel,
      trim,
      [0, 0, 0],
      [
        [-0.094, 0],
        [0.094, 0],
        [0.137, -0.462],
        [0, -0.575],
        [-0.137, -0.462],
      ],
      0.025,
    );
    plate(
      panel,
      red ? ink : accent,
      [0, 0, 0.031],
      [
        [-0.082, 0],
        [0.082, 0],
        [0.114, -0.451],
        [0, -0.546],
        [-0.114, -0.451],
      ],
      0.02,
    );
    for (let i = 0; i < 4; i++) gem(panel, stone, [0, -0.096 - i * 0.098, 0.058], i === 1 ? 0.079 : 0.039);
    ring(body, cloth, 0.639, 0.234, 0.173, 1.343);
    chevron(body, trim, 0.391, 0.234, 0.236, 0.19);
    gem(body, trim, [0, 0.483, 0.268], 0.117);
    gem(body, stone, [0, 0.492, 0.301], 0.082);
  } else {
    form(body, dwarf ? bronze : silver, [
      [0.168, waist, 0.217],
      [0.386, width + 0.038, 0.256],
      [0.583, width + 0.004, 0.219],
    ]);
    for (let i = 0; i < 3; i++) chevron(body, i === 1 ? trim : accent, 0.241 + i * 0.108, 0.236, 0.266, 0.103);
    ring(body, iron, 0.614, 0.223, 0.157, 1.224);
    ring(body, gold, 0.677, 0.233, 0.028);
    for (const s of sides)
      plate(
        body,
        accent,
        [s * 0.209, 0.064, 0.137],
        [
          [-0.132, 0],
          [0.132, 0],
          [0.142, -0.202],
          [0, -0.257],
          [-0.138, -0.202],
        ],
        0.072,
      ).rotation.y = s * 0.46;
    gem(body, gold, [0, 0.443, 0.289], 0.154);
    if (paladin) gem(body, pearl, [0, 0.443, 0.34], 0.095);
    plate(
      body,
      cloth,
      [0, 0.047, 0.209],
      [
        [-0.127, 0],
        [0.127, 0],
        [0.086, -0.299],
        [0, -0.351],
        [-0.086, -0.299],
      ],
    );
  }
  const grip = group(frame, "Grip"),
    right = group(grip, "handslotr", [0, dwarf ? 0.117 : 0, 0]),
    left = group(dwarf ? grip : frame, "handslotl", [0, dwarf ? -0.118 : 0, 0]);
  const weapon = group(right, "Weapon", [0, dwarf ? -0.117 : 0, 0]);
  armament(weapon, elf, dwarf, trim, stone);
  if (paladin) {
    shield(left, false);
    shield(left, true);
  }
  const origin = group(elf ? left : right, "Spell_Origin", elf ? [0, 0.184, 0.024] : [0, 0.033, 0.11]);
  if (elf) {
    group(weapon, "Contact", [0, 1.185, 0]);
    const orb = group(left, "Orb", origin.position.toArray());
    ball(orb, red ? ink : ice, [0, 0, 0], [0.112, 0.112, 0.112]);
    add(orb, geo.torus(0.127, 0.012), stone, [0, 0, 0], [0.38, 0.212, 0]);
    gem(orb, red ? jade : pearl, [0, 0, 0.109], 0.043);
  }
  const wings = paladin ? sides.map((s) => wing(body, s)) : [];
  const limbs = sides.map((s) => {
    const k = s > 0 ? "L" : "R";
    const thigh = group(frame, "Thigh" + k),
      shin = group(frame, "Shin" + k),
      boot = group(frame, "Boot" + k);
    const upper = group(frame, "Arm" + k),
      lower = group(frame, "Forearm" + k);
    const hand = group(s > 0 ? left : right, "Hand" + k);
    const r = elf ? 0.115 : dwarf ? 0.153 : 0.139;
    ring(thigh, ink, -0.493, elf ? 0.088 : r, 1.098);
    ring(shin, elf ? leather : accent, -0.514, r, 1.125, 0.91);
    ring(shin, trim, -0.171, r + 0.008, 0.13);
    form(boot, iron, [
      [0, r, 0.192, 0, 0.056],
      [0.062, r + 0.009, 0.199, 0, 0.063],
      [0.14, r, 0.139, 0, 0.024],
      [0.181, r * 0.79, 0.088],
    ]);
    ball(boot, elf ? leather : accent, [0, 0.079, 0.115], [r, 0.079, 0.16]);
    ring(upper, elf ? cloth : leather, -0.499, r, 1.107);
    ring(lower, elf ? cloth : iron, -0.505, r, 0.982, 0.713);
    ring(lower, accent, -0.517, r + 0.013, 0.628, 0.878);
    for (const y of [-0.249, -0.826]) ring(lower, trim, y, r + 0.012, 0.076);
    if (elf) {
      form(upper, red ? ink : accent, [
        [-0.491, 0.188, 0.178],
        [-0.139, 0.176, 0.165],
        [0.209, 0.093, 0.118],
      ]);
      ring(upper, trim, -0.449, 0.193, 0.075).scale.z = 0.96;
      ring(lower, cloth, -0.529, 0.157, 0.677, 1.25);
      ring(lower, trim, -0.844, 0.197, 0.049);
    } else {
      const pauldron = group(body, "Pauldron" + k, [s * width, shoulder, 0]);
      for (let j = 0; j < 3; j++) {
        const y = 0.077 * j,
          rr = r + 0.04 + j * 0.022;
        form(pauldron, j === 2 ? accent : iron, [
          [y - 0.159, rr, rr],
          [y - 0.073, rr * 0.811, rr * 0.89],
          [y - 0.026, rr * 0.43, rr * 0.646],
        ]);
        ring(pauldron, trim, y - 0.152, rr + 0.006, 0.021).scale.z = 1;
      }
      ball(pauldron, trim, [0, 0.003, 0.212], [0.082, 0.082, 0.028]);
      gem(pauldron, dwarf ? bronze : iron, [0, 0.003, 0.242], 0.063);
      for (const j of [-1, 1]) ball(pauldron, trim, [j * 0.121, -0.046, 0.169], [0.02, 0.02, 0.019]);
      ball(shin, iron, [0, -0.139, 0.097], [r, 0.349, 0.071]);
    }
    ball(hand, elf ? skin : iron, [0, 0, 0], [0.109, 0.112, 0.113]);
    ball(hand, elf ? skin : accent, [-s * 0.075, 0.038, 0.036], [0.052, 0.062, 0.059]);
    return { s, upper, lower, thigh, shin, boot, hand };
  });
  bake(root);
  return {
    hero,
    root,
    frame,
    body,
    head,
    limbs,
    grip,
    left,
    wings,
    hip,
    width,
    shoulder,
    elf,
    red,
    dwarf,
    paladin,
  };
}
export type Rig = ReturnType<typeof model>;
