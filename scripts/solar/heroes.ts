import type { SolarRole as Role } from "../../lib/minis/solar-roles";
import * as T from "three";
import { bone } from "../tokens/rig";
import { add, geo, group, mat } from "../tokens/builder";
import { ball, ring, form, plate, sweep, star, dark, leather, gold, ivory, mint, silver } from "./shapes";

const colors = {
  bard: [0x7c378e, 0xec354b],
  monk: [0xf38c24, 0xa52518],
  druid: [0x4b8838, 0x245243],
  fighter: [0x859bb5, 0xba2932],
  paladin: [0xe2f6fa, 0x007579],
  cleric: [0xffe4b4, 0x9a2348],
  barbarian: [0x754032, 0x9e3724],
  ranger: [0x955333, 0x237553],
  rogue: [0x392e55, 0xc02d4c],
  wizard: [0x4651aa, 0x2b215e],
  sorcerer: [0xaa235c, 0x51154d],
} satisfies Record<Role, [number, number]>;
export function dress(rig: T.Group, role: Role, f: boolean) {
  const b = (id: string) => bone(rig, id);
  const head = b("head"),
    chest = b("chest"),
    waist = b("spine"),
    hips = b("hips");
  const [base, accent] = colors[role],
    armor = role === "paladin" || role === "fighter";
  const main = mat(base, { metal: armor ? 0.27 : 0 }),
    accentMat = mat(accent);
  const skin = mat(
    {
      bard: [0xba6c49, 0xf7b584],
      monk: [0xcd7953, 0x995535],
      druid: [0x995236, 0xe8a374],
      fighter: [0x995237, 0xedaa76],
      paladin: [0xa95b39, 0xf1b081],
      cleric: [0xf1b081, 0x925335],
      barbarian: [0xd98952, 0x995337],
      rogue: [0xd58a5d, 0xf0ab76],
      ranger: [0xeab178, 0xb76946],
      wizard: [0x995338, 0xd88759],
      sorcerer: [0xd5815b, 0x874225],
    }[role][Number(f)],
  );
  const sides = [-1, 1];
  const fur = mat(0xe2bc8a),
    iron = mat(0x38445b, { metal: 0.33 });
  const barbarian = role === "barbarian";
  const hair = mat(
    role === "druid"
      ? f
        ? 0xa74c22
        : 0x765038
      : barbarian
        ? f
          ? 0xe05421
          : 0x903624
        : role === "wizard" || role === "sorcerer"
          ? 0xe8ebff
          : f
            ? 0xed9137
            : 0x5a2e24,
  );
  const closed = role === "fighter" && !f;

  function belt(radius: number, trim = gold) {
    ring(waist, leather, 0.06, radius, 0.109);
    add(waist, geo.box(0.133, 0.094, 0.04), trim, [0, 0.06, radius * 0.83]);
    add(waist, geo.box(0.072, 0.047, 0.02), leather, [0, 0.06, radius * 0.83 + 0.022]);
  }
  function mantle(length: number, width: number) {
    const cloak = group(chest, "Mantle", [0, 0.12, -0.204]);
    form(cloak, accentMat, [
      [-length - 0.12, width, 0.088, 0, -0.211],
      [-0.36, 0.341, 0.087, 0, -0.103],
      [0, 0.305, 0.139, 0, 0],
    ]);
  }
  function locks(length: number) {
    if (role === "ranger" || role === "wizard" || role === "bard") {
      form(head, hair, [
        [0.046, 0.266, 0.16, 0, -0.149],
        [0.213, 0.359, 0.213, 0, -0.187],
        [0.411, 0.338, 0.185, 0, -0.138],
      ]);
    } else ball(head, hair, [0, 0.288, -0.128], [0.37, 0.363, 0.3]);
    for (const s of sides) {
      sweep(
        head,
        hair,
        [
          [s * 0.206, 0.465, 0.119],
          [s * 0.287, 0.302, 0.113],
          [s * 0.314, 0.125, 0.096],
          [s * 0.269, 0.12 - length, 0.157],
        ],
        [0.134, 0.09, 0.08, 0.006],
      );
    }
  }
  function beard(length: number) {
    form(head, hair, [
      [0.026 - length, 0.025, 0.02, 0.03, 0.357],
      [-length * 0.36, 0.158, 0.088, 0, 0.301],
      [0.038, 0.241, 0.139, 0, 0.193],
      [0.142, 0.265, 0.095, 0, 0.164],
    ]);
    for (const s of sides) {
      sweep(
        head,
        hair,
        [
          [0, 0.108, 0.312],
          [s * 0.095, 0.109, 0.332],
          [s * 0.22, 0.042, 0.272],
        ],
        [0.043, 0.063, 0.01],
      );
    }
  }

  // Broad cheeks and inset eyes keep a consistent family resemblance.
  if (!closed) {
    form(head, skin, [
      [-0.043, 0.156, 0.17, 0, 0.044],
      [0.025, 0.255, 0.234, 0, 0.046],
      [0.16, 0.314, 0.288, 0, 0.039],
      [0.335, 0.313, 0.291, 0, 0.033],
      [0.493, 0.272, 0.258, 0, 0.014],
      [0.565, 0.167, 0.133, 0, -0.022],
      [0.587, 0.075, 0.081, 0, -0.023],
    ]);
    for (const s of sides) {
      const eyes = role === "sorcerer" ? mint : dark;
      ball(head, eyes, [s * 0.12, 0.236, 0.304], [0.042, 0.065, 0.026]);
      ball(head, ivory, [s * 0.115, 0.254, 0.326], [0.012, 0.015, 0.008]);
      add(
        head,
        geo.box(0.117, barbarian ? 0.041 : 0.026, 0.023),
        role === "wizard" ? hair : dark,
        [s * 0.118, 0.329, 0.309],
        [0, s * 0.24, s * (barbarian ? 0.34 : role === "cleric" ? 0.03 : 0.18)],
      );
      if (f) add(head, geo.box(0.049, 0.018, 0.024), dark, [s * 0.16, 0.273, 0.298], [0, s * 0.32, s * 0.27]);
    }
  }

  if (role === "druid") {
    const leaf = mat(0x96bf43),
      wood = mat(0x9b5a32);
    locks(f ? 0.42 : 0.152);
    ball(head, hair, [0, 0.433, -0.028], [0.326, 0.226, 0.322]);
    if (!f) beard(0.249);
    for (const s of sides) {
      sweep(
        head,
        wood,
        [
          [s * 0.217, 0.459, -0.03],
          [s * 0.33, 0.612, -0.073],
          [s * 0.545, 0.742, -0.098],
          [s * 0.596, 0.907, -0.102],
        ],
        [0.089, 0.069, 0.046, 0.004],
      );
      sweep(
        head,
        wood,
        [
          [s * 0.385, 0.657, -0.062],
          [s * 0.404, 0.796, -0.062],
          [s * 0.379, 0.912, -0.069],
        ],
        [0.051, 0.031, 0.003],
      );
      sweep(
        head,
        wood,
        [
          [s * 0.537, 0.737, -0.092],
          [s * 0.683, 0.777, -0.114],
          [s * 0.716, 0.84, -0.136],
        ],
        [0.044, 0.024, 0.004],
      );
      for (let j = 0; j < 3; j++) {
        const x = 0.111 + j * 0.106;
        add(
          head,
          geo.octa(0.153),
          j % 2 ? leaf : main,
          [s * x, 0.501 - j * 0.038, 0.243 - 0.081 * j],
          [0, 0, -s * (0.46 + j * 0.328)],
          [0.586, 1.151, 0.374],
        );
      }
      for (const x of [0.135, 0.199])
        add(
          head,
          geo.box(0.022, 0.077, 0.024),
          accentMat,
          [s * x, 0.133, 0.325 - x * 0.32],
          [0, s * 0.415, s * 0.31],
        );
      ball(head, gold, [s * 0.284, 0.366, 0.179], [0.044, 0.044, 0.042]);
    }
    add(head, geo.octa(0.088), mint, [0, 0.421, 0.316], [0, 0, 0], [0.66, 1, 0.42]);
    const druidSkirt = group(hips, "RobeSkirt", [0, 0.236, 0]);
    form(druidSkirt, accentMat, [
      [-0.328, 0.328, 0.251],
      [-0.184, 0.284, 0.22],
      [0, 0.218, 0.196],
    ]);
    ring(waist, leather, 0.19, 0.271, 0.406, 0.75);
    ring(chest, main, 0.05, 0.3, 0.213);
    for (let j = 0; j < 13; j++) {
      const a = (j * 2 * Math.PI) / 13;
      for (const [parent, tag, r, y] of [
        [chest, "chest", 0.289, 0.029],
        [druidSkirt, "hips", 0.251, 0.051 - 0.236],
      ] as const) {
        const petal = group(parent, "Folha" + tag + j, [r * Math.sin(a), y, 0.81 * r * Math.cos(a)]);
        petal.rotation.set(-0.52, a, 0.136, "YXZ");
        add(petal, geo.octa(0.212), [main, leaf, accentMat][j % 3], [0, 0, 0], [0, 0, 0], [0.623, 1, 0.328]);
      }
    }
    ring(chest, accentMat, 0.158, 0.263, 0.114, 1.318);
    belt(0.242);
  }

  if (role === "monk") {
    // Bare scalp or a tied topknot, saffron fabric over one shoulder.
    if (f) {
      ball(head, dark, [0, 0.382, -0.049], [0.345, 0.302, 0.364]);
      ball(head, dark, [0, 0.688, -0.128], [0.156, 0.161, 0.163]);
      ring(head, accentMat, 0.608, 0.134, 0.067).position.z = -0.121;
      for (const s of sides) {
        sweep(
          head,
          dark,
          [
            [s * 0.099, 0.505, 0.184],
            [s * 0.237, 0.399, 0.212],
            [s * 0.286, 0.165, 0.16],
          ],
          [0.107, 0.086, 0.006],
        );
      }
    } else {
      for (const x of [-0.064, 0, 0.064]) ball(head, accentMat, [x, 0.433, 0.292], [0.016, 0.016, 0.019]);
    }
    for (const s of sides) ball(head, skin, [s * 0.308, 0.192, 0.022], [0.069, 0.083, 0.051]);
    ring(hips, main, 0.119, 0.215, 0.228, 1.236);
    ring(waist, main, 0.21, 0.25, 0.424, 0.834);
    ring(chest, skin, 0.069, 0.264, 0.265);
    plate(
      chest,
      main,
      [0, 0, 0.164],
      [
        [-0.289, 0.179],
        [-0.146, 0.187],
        [0.238, -0.041],
        [0.214, -0.159],
        [-0.239, -0.152],
      ],
      0.063,
    );
    ball(chest, main, [-0.205, 0.111, 0], [0.131, 0.108, 0.199]);
    ring(waist, accentMat, 0.077, 0.234, 0.137);
    for (const s of sides)
      plate(
        hips,
        accentMat,
        [0.104, 0.184, 0.205],
        [
          [-0.06, 0],
          [0.047, 0],
          [0.048, -0.317],
          [-0.051, -0.366],
        ],
      ).rotation.z = s * 0.313;
    for (let j = -5; j <= 5; j++) {
      const a = j * 0.285;
      ball(
        chest,
        leather,
        [0.224 * Math.sin(a), 0.15 - 0.166 * Math.cos(a), 0.277 * Math.cos(a)],
        [0.044, 0.044, 0.043],
      );
    }
    add(chest, geo.octa(0.058), gold, [0, -0.087, 0.263]);
  }

  if (role === "bard") {
    const amber = mat(0xeb9042),
      plum = mat(0x502153);
    locks(f ? 0.264 : 0.067);
    if (!f)
      for (const s of sides)
        sweep(
          head,
          hair,
          [
            [0, 0.102, 0.302],
            [s * 0.093, 0.085, 0.321],
            [s * 0.168, 0.13, 0.294],
          ],
          [0.026, 0.042, 0.004],
        );
    const cap = group(head, "Boina", [0, 0.444, 0]);
    cap.rotation.z = 0.148;
    form(cap, main, [
      [-0.067, 0.353, 0.32],
      [0.029, 0.445, 0.375, -0.066, -0.013],
      [0.135, 0.398, 0.336, -0.122, -0.042],
      [0.214, 0.22, 0.184, -0.137, -0.067],
    ]);
    ring(cap, gold, -0.037, 0.378, 0.035).scale.z = 0.924;
    sweep(
      cap,
      accentMat,
      [
        [0.264, 0.01, 0.169],
        [0.329, 0.224, 0.087],
        [0.476, 0.35, -0.078],
        [0.643, 0.345, -0.175],
      ],
      [0.024, 0.082, 0.093, 0.003],
    );
    ball(cap, gold, [0.265, 0.023, 0.184], [0.071, 0.071, 0.063]);
    ring(hips, plum, 0.106, 0.217, 0.26, 1.348);
    ring(hips, gold, -0.017, 0.303, 0.022);
    ring(waist, main, 0.205, 0.279, 0.412, 0.744);
    ring(chest, main, 0.038, 0.288, 0.239);
    ring(chest, ivory, 0.153, 0.216, 0.091, 1.531);
    ring(waist, accentMat, 0.072, 0.241, 0.132);
    // The lute is slung across the doublet, independent of either hand slot.
    const lute = group(chest, "Alaude", [-0.151, -0.225, 0.296]);
    lute.rotation.z = -0.826;
    ball(lute, leather, [0, 0, 0], [0.216, 0.259, 0.123]);
    form(lute, amber, [
      [-0.232, 0.079, 0.027, 0, 0.08],
      [-0.166, 0.172, 0.041, 0, 0.081],
      [-0.015, 0.209, 0.051, 0, 0.084],
      [0.116, 0.157, 0.038, 0, 0.084],
      [0.247, 0.056, 0.036, 0, 0.083],
    ]);
    add(lute, geo.box(0.098, 0.624, 0.049), leather, [0, 0.495, 0.086]);
    add(lute, geo.box(0.13, 0.147, 0.064), amber, [0, 0.816, 0.075]);
    for (const s of sides)
      for (let i = 0; i < 3; i++) ball(lute, ivory, [s * 0.078, 0.768 + i * 0.048, 0.071], [0.027, 0.018, 0.023]);
    ball(lute, dark, [0, 0.047, 0.133], [0.066, 0.066, 0.011]);
    add(lute, geo.torus(0.072, 0.01), gold, [0, 0.047, 0.138]);
    add(lute, geo.box(0.152, 0.029, 0.038), leather, [0, -0.113, 0.135]);
    for (const x of [-0.026, 0, 0.026])
      add(lute, geo.box(0.006, 0.941, 0.006), ivory, [x, 0.356, 0.133], [-0.043, 0, 0]);
  }

  if (barbarian) {
    locks(f ? 0.38 : 0.13);
    ball(head, hair, [0, 0.429, -0.031], [0.334, 0.217, 0.329]);
    if (!f) beard(0.135);
    for (let i = -2; i <= 2; i++) {
      sweep(
        head,
        hair,
        [
          [i * 0.112, 0.439, 0.115],
          [i * 0.114, 0.585, 0.052],
          [i * 0.143 + 0.056, 0.781 - 0.041 * i * i, -0.201 - 0.06 * (i % 2)],
        ],
        [0.127, 0.119, 0.003],
      );
    }
    ring(head, leather, 0.425, 0.376, 0.09);
    for (const s of sides) {
      sweep(
        head,
        ivory,
        [
          [s * 0.311, 0.434, 0],
          [s * 0.477, 0.471, -0.02],
          [s * 0.579, 0.639, -0.063],
          [s * 0.565, 0.77, -0.107],
        ],
        [0.109, 0.082, 0.042, 0.002],
      );
      for (const x of [0.143, 0.197])
        add(
          head,
          geo.box(0.03, 0.093, 0.019),
          accentMat,
          [s * x, 0.127, 0.322 - x * 0.31],
          [0, s * 0.44, -s * 0.36],
        );
      if (f)
        sweep(
          head,
          hair,
          [
            [s * 0.262, 0.282, -0.093],
            [s * 0.325, 0.042, -0.138],
            [s * 0.4, -0.197, -0.215],
            [s * 0.391, -0.329, -0.275],
          ],
          [0.122, 0.111, 0.105, 0.006],
        );
    }
    // Bare tapered torso, with a wrapped top for the female variant.
    form(waist, skin, [
      [0, 0.22, 0.174],
      [0.232, 0.251, 0.179],
      [0.391, 0.317, 0.211],
    ]);
    form(chest, skin, [
      [-0.144, 0.262, 0.19],
      [-0.057, 0.331, 0.223],
      [0.091, 0.369, 0.237],
      [0.162, 0.259, 0.173],
      [0.219, 0.141, 0.127],
    ]);
    if (f) {
      form(chest, accentMat, [
        [-0.143, 0.286, 0.206],
        [-0.044, 0.348, 0.245],
        [0.035, 0.366, 0.244],
      ]);
      ring(chest, leather, -0.117, 0.304, 0.042);
    }
    sweep(
      chest,
      leather,
      [
        [-0.193, 0.148, 0.114],
        [-0.109, 0.065, 0.23],
        [0, 0.017, 0.25],
        [0.109, 0.065, 0.23],
        [0.193, 0.148, 0.114],
      ],
      [0.013, 0.018, 0.018, 0.018, 0.013],
    );
    for (const s of [-1, 0, 1])
      add(
        chest,
        geo.cone(0.037, 0.129 - s * s * 0.043, 6),
        ivory,
        [s * 0.084, -0.012 + s * s * 0.023, 0.26],
        [0, 0, Math.PI + s * 0.24],
      );
    ring(hips, leather, 0.091, 0.237, 0.259, 1.37);
    for (let i = 0; i < 11; i++) {
      const a = (i * Math.PI * 2) / 11;
      add(
        hips,
        geo.cone(0.096, i % 2 ? 0.193 : 0.25, 6),
        i % 2 ? main : fur,
        [0.275 * Math.sin(a), 0.091, 0.234 * Math.cos(a)],
        [0, a, Math.PI],
      );
    }
    const barbFlap = group(hips, "RobeSkirt", [0, 0.135, 0]);
    plate(
      barbFlap,
      accentMat,
      [0, 0, 0.253],
      [
        [-0.109, 0],
        [0.11, 0],
        [0.066, -0.203],
        [-0.05, -0.259],
        [-0.086, -0.168],
      ],
    );
    belt(0.274, silver);
  }

  if (role === "wizard") {
    locks(f ? 0.391 : 0.126);
    if (!f) beard(0.283);
    const bend = f ? -1 : 1;
    const hat = group(head, "Chapeu", [0, 0.447, 0]);
    hat.rotation.z = -bend * 0.078;
    form(hat, accentMat, [
      [-0.058, 0.385, 0.338],
      [-0.026, 0.595, 0.516],
      [0.018, 0.584, 0.512],
      [0.082, 0.373, 0.349],
      [0.254, 0.263, 0.244, 0.031 * bend, -0.031],
      [0.425, 0.167, 0.142, 0.081 * bend, -0.092],
      [0.514, 0.091, 0.084, 0.207 * bend, -0.138],
      [0.54, 0.008, 0.006, 0.409 * bend, -0.193],
    ]);
    ring(hat, gold, 0.005, 0.596, 0.017).scale.z = 0.87;
    form(hat, main, [
      [0.046, 0.403, 0.374],
      [0.136, 0.347, 0.322, 0.01 * bend, -0.008],
    ]);
    star(hat, [0.117 * bend, 0.105, 0.334], 0.103);
    const wizardSkirt = group(hips, "RobeSkirt", [0, 0.254, 0]);
    form(wizardSkirt, main, [
      [-0.537, 0.431, 0.357],
      [-0.463, 0.419, 0.345],
      [-0.205, 0.312, 0.253],
      [0, 0.221, 0.18],
    ]);
    ring(wizardSkirt, accentMat, -0.483, 0.42, 0.113, 1.045);
    ring(wizardSkirt, gold, -0.428, 0.423, 0.024);
    for (const s of sides)
      add(wizardSkirt, geo.octa(0.055), gold, [s * 0.214, -0.343, 0.265], [0, s * 0.624, 0], [0.61, 1.34, 0.33]);
    form(waist, main, [
      [0.004, 0.24, 0.19],
      [0.176, 0.218, 0.158],
      [0.401, 0.296, 0.217],
    ]);
    ring(chest, main, 0.043, 0.284, 0.239);
    ring(chest, accentMat, 0.124, 0.305, 0.146, 1.17);
    ring(chest, gold, 0.057, 0.355, 0.021);
    for (const s of sides) {
      plate(
        wizardSkirt,
        accentMat,
        [0, -0.254, 0.26],
        [
          [0, 0.238],
          [0.068 * s, 0.236],
          [s * 0.17, -0.256],
          [0, -0.26],
        ],
      ).rotation.x = -0.321;
    }
    belt(0.246);
    ball(waist, leather, [0.22, 0.021, 0.113], [0.101, 0.108, 0.073]);
    add(waist, geo.octa(0.04), gold, [0.228, 0.046, 0.18]);
  }

  if (armor) {
    const holy = role === "paladin",
      rim = holy ? gold : iron;
    mantle(holy ? 0.866 : 0.65, holy ? 0.438 : 0.37);
    ring(hips, iron, 0.115, 0.247, 0.225, 1.31);
    form(waist, main, [
      [0.007, 0.237, 0.19],
      [0.196, 0.279, 0.215],
      [0.355, 0.304, 0.237],
    ]);
    form(chest, main, [
      [-0.173, 0.281, 0.239],
      [-0.036, 0.346, 0.287],
      [0.125, 0.322, 0.24],
      [0.203, 0.219, 0.175],
    ]);
    for (const s of sides) {
      plate(
        hips,
        main,
        [s * 0.191, 0.16, 0.127],
        [
          [-0.086, 0.031],
          [0.1, 0.031],
          [0.128, -0.136],
          [0, -0.19],
          [-0.108, -0.132],
        ],
        0.087,
      ).rotation.y = s * 0.44;
      plate(
        head,
        main,
        [0, 0, 0.193],
        [
          [s * 0.199, 0.417],
          [s * 0.352, 0.396],
          [s * 0.326, 0.085],
          [s * 0.234, 0.019],
          [s * 0.203, 0.159],
        ],
        0.067,
      );
    }
    belt(0.268, rim);
    ring(chest, accentMat, 0.165, 0.289, 0.091, 1.16);
    form(head, main, [
      [0.109, 0.343, 0.269, 0, -0.104],
      [0.412, 0.385, 0.359, 0, -0.029],
      [0.548, 0.359, 0.338, 0, -0.029],
      [0.649, 0.261, 0.243, 0, -0.04],
      [0.697, 0.114, 0.11, 0, -0.055],
    ]);
    if (holy) {
      for (const s of sides)
        plate(
          chest,
          gold,
          [0, 0.023, 0.242],
          [
            [0, -0.061],
            [s * 0.214, 0.076],
            [s * 0.196, -0.003],
            [0, -0.11],
          ],
        );
      star(chest, [0, -0.009, 0.282], 0.137);
      const paladinTabard = group(hips, "RobeSkirt", [0, 0.177, 0]);
      plate(
        paladinTabard,
        accentMat,
        [0, 0, 0.254],
        [
          [-0.118, 0.018],
          [0.118, 0.018],
          [0.096, -0.245],
          [0, -0.337],
          [-0.096, -0.245],
        ],
      );
      ring(head, gold, 0.44, 0.391, 0.071).scale.z = 0.928;
      for (const s of sides) {
        for (let j = 0; j < 3; j++) {
          plate(
            head,
            j === 2 ? gold : ivory,
            [s * (0.306 + 0.018 * j), 0.254 + j * 0.083, 0.141 - j * 0.068],
            [
              [0, 0],
              [s * 0.16, 0.066],
              [s * (0.266 + 0.018 * j), 0.277 + j * 0.059],
              [s * 0.078, 0.149],
              [0, 0.099],
            ],
          );
        }
        ball(head, gold, [s * 0.315, 0.297, 0.234], [0.071, 0.069, 0.046]);
      }
      star(head, [0, 0.452, 0.355], 0.116);
      if (f)
        sweep(
          head,
          hair,
          [
            [0, 0.44, -0.298],
            [0, 0.255, -0.438],
            [0.173, -0.169, -0.508],
            [0.138, -0.398, -0.46],
          ],
          [0.182, 0.156, 0.127, 0.01],
        );
    } else {
      const crest = group(head, "Penacho", [0, 0.652, -0.031]);
      sweep(
        crest,
        accentMat,
        [
          [0, 0, 0.123],
          [0, 0.152, 0.043],
          [0, 0.187, -0.179],
          [0, 0.099, -0.414],
          [0, f ? -0.292 : -0.159, -0.535],
        ],
        [0.06, 0.105, 0.125, 0.096, 0.006],
      );
      ring(crest, iron, 0.021, 0.126, 0.074);
      if (closed) {
        form(head, dark, [
          [0.068, 0.297, 0.296],
          [0.196, 0.353, 0.362],
          [0.365, 0.356, 0.356],
          [0.473, 0.338, 0.334],
        ]);
        form(head, main, [
          [-0.037, 0.207, 0.209, 0, 0.086],
          [0.054, 0.319, 0.305, 0, 0.07],
          [0.19, 0.372, 0.371, 0, 0.068],
          [0.224, 0.351, 0.344, 0, 0.049],
        ]);
        for (const s of sides) {
          add(head, geo.box(0.124, 0.026, 0.021), ivory, [s * 0.122, 0.277, 0.344], [0, s * 0.342, s * 0.129]);
          for (let j = 0; j < 3; j++)
            add(
              head,
              geo.box(0.029, 0.114, 0.023),
              iron,
              [s * (0.044 + j * 0.067), 0.119, 0.411 - 0.02 * j - 0.012 * j * j],
              [0.346, s * 0.287, 0],
            );
        }
      }
      const visor = group(head, "Viseira", [0, f ? 0.425 : 0.356, 0]);
      visor.rotation.x = f ? -0.32 : 0;
      form(visor, iron, [
        [-0.04, 0.408, 0.434],
        [0.021, 0.399, 0.452],
        [0.113, 0.351, 0.36],
      ]);
      ring(visor, main, 0.064, 0.391, 0.069, 1.073).scale.z = 1.107;
      for (const s of sides) ball(head, gold, [s * 0.38, 0.36, 0], [0.049, 0.063, 0.064]);
      for (let j = 0; j < 2; j++) ring(waist, iron, 0.109 + j * 0.084, 0.279 + j * 0.012, 0.039);
    }
  }
  if (role === "cleric") {
    mantle(0.711, 0.366);
    // A cloth coif under a peaked mitre, with a matching stole.
    form(head, main, [
      [-0.136, 0.414, 0.281, 0, -0.129],
      [0.189, 0.351, 0.287, 0, -0.112],
      [0.473, 0.346, 0.314, 0, -0.07],
    ]);
    for (const s of sides) {
      sweep(
        head,
        main,
        [
          [s * 0.256, 0.434, 0.099],
          [s * 0.303, 0.255, 0.095],
          [s * 0.299, 0.063, 0.123],
          [s * 0.361, -0.089, 0.072],
        ],
        [0.101, 0.074, 0.066, 0.067],
      );
      ball(head, gold, [s * 0.289, 0.147, 0.176], [0.038, 0.039, 0.025]);
    }
    if (!f) beard(0.061);
    form(head, main, [
      [0.388, 0.355, 0.352],
      [0.529, 0.375, 0.334],
      [0.66, 0.284, 0.26],
      [0.848, 0.03, 0.158],
    ]);
    ring(head, gold, 0.429, 0.368, 0.056).scale.z = 0.966;
    plate(
      head,
      accentMat,
      [0, 0.454, 0.339],
      [
        [-0.131, 0],
        [0.131, 0],
        [0.076, 0.261],
        [0, 0.353],
        [-0.076, 0.261],
      ],
    ).rotation.x = -0.363;
    for (const [w, h] of [
      [0.039, 0.173],
      [0.146, 0.039],
    ])
      add(head, geo.box(w, h, 0.027), gold, [0, 0.592, 0.336], [-0.363, 0, 0]);
    const clericSkirt = group(hips, "RobeSkirt", [0, 0.233, 0]);
    form(clericSkirt, main, [
      [-0.397, 0.381, 0.324],
      [-0.217, 0.32, 0.276],
      [0, 0.244, 0.212],
    ]);
    ring(clericSkirt, gold, -0.371, 0.377, 0.034, 1.027);
    ring(waist, main, 0.185, 0.269, 0.411, 0.918);
    ring(chest, main, 0.046, 0.281, 0.236);
    ring(chest, accentMat, 0.136, 0.26, 0.113, 1.3);
    for (const s of sides) {
      plate(
        waist,
        accentMat,
        [s * 0.137, 0.476, 0.204],
        [
          [-0.061, 0],
          [0.061, 0],
          [0.062, -0.444],
          [0, -0.484],
          [-0.062, -0.444],
        ],
      );
      const tail = group(clericSkirt, "Estola" + s, [s * 0.137, -0.009, 0.174]);
      tail.rotation.x = -0.341;
      plate(
        tail,
        accentMat,
        [0, 0, 0],
        [
          [-0.061, 0],
          [0.061, 0],
          [0.082, -0.386],
          [0, -0.456],
          [-0.082, -0.386],
        ],
      );
      add(tail, geo.box(0.138, 0.026, 0.015), gold, [0, -0.339, 0.045]);
    }
    ball(chest, gold, [0, 0.05, 0.258], [0.081, 0.085, 0.033]);
    add(chest, geo.octa(0.058), accentMat, [0, 0.05, 0.287]);
  }

  if (role === "ranger" || role === "rogue") {
    const ranger = role === "ranger",
      tunic = ranger ? main : dark;
    ring(hips, tunic, 0.135, 0.207, 0.181, 1.36);
    form(waist, tunic, [
      [-0.016, 0.21, 0.176],
      [0.142, 0.193, 0.144],
      [0.42, 0.261, 0.187],
    ]);
    ring(chest, tunic, 0.029, 0.267, 0.218, 0.936);
    sweep(
      waist,
      ranger ? leather : main,
      [
        [-0.21, 0.485, 0.11],
        [-0.104, 0.329, 0.176],
        [0.081, 0.176, 0.146],
        [0.216, 0.036, 0.059],
      ],
      [0.059, 0.052, 0.054, 0.051],
    );
    belt(0.231, ranger ? gold : silver);
    for (const s of sides) {
      add(hips, geo.box(0.114, 0.138, 0.118), leather, [s * 0.215, 0.153, 0.129], [0, s * 0.426, 0]);
      ball(hips, ranger ? gold : silver, [s * 0.23, 0.155, 0.185], [0.025, 0.022, 0.017]);
    }
    if (ranger) {
      locks(f ? 0.248 : 0.092);
      mantle(0.495, 0.358);
      if (f) {
        for (let j = 0; j < 5; j++)
          ball(
            head,
            hair,
            [0.241 + 0.04 * Math.sin(j), 0.076 - j * 0.094, -0.189 - j * 0.05],
            [0.102 - j * 0.011, 0.095, 0.093 - j * 0.008],
          );
      }
      ring(chest, accentMat, 0.106, 0.275, 0.134, 1.245);
      plate(
        chest,
        accentMat,
        [0, 0.087, 0.211],
        [
          [-0.281, 0],
          [0.213, 0.006],
          [0.071, -0.112],
          [-0.129, -0.229],
          [-0.246, -0.091],
        ],
      );
      const hat = group(head, "ChapeuDeCaca", [0, 0.413, 0]);
      hat.rotation.z = -0.119;
      form(hat, accentMat, [
        [-0.02, 0.465, 0.425],
        [0.04, 0.432, 0.402],
        [0.076, 0.327, 0.317],
        [0.235, 0.257, 0.226, -0.061, -0.054],
        [0.271, 0.142, 0.129, -0.157, -0.156],
        [0.307, 0.009, 0.012, -0.298, -0.426],
      ]);
      ring(hat, leather, 0.092, 0.336, 0.065, 1.102).scale.z = 0.96;
      plate(
        hat,
        ivory,
        [0.247, 0.092, 0.028],
        [
          [0, 0],
          [0.075, 0.173],
          [0.28, 0.33],
          [0.238, 0.18],
          [0.17, 0.14],
          [0.221, 0.135],
          [0.184, 0.082],
          [0.047, -0.011],
        ],
      );
      ball(hat, gold, [0.325, 0.079, 0.085], [0.059, 0.058, 0.042]);
      if (!f) {
        form(head, hair, [
          [-0.051, 0.122, 0.118, 0, 0.126],
          [0.043, 0.23, 0.221, 0, 0.055],
          [0.091, 0.272, 0.241, 0, 0.04],
        ]);
      }
    } else {
      // Hood comes to a point behind the head. The scarf trails sideways.
      form(head, main, [
        [0.009, 0.339, 0.286, 0, -0.049],
        [0.29, 0.389, 0.323, 0, -0.056],
        [0.462, 0.364, 0.353, 0, -0.042],
        [0.608, 0.264, 0.268, 0, -0.124],
        [0.704, 0.136, 0.174, 0, -0.264],
        [0.75, 0.008, 0.008, 0, f ? -0.435 : -0.593],
      ]);
      for (const s of sides) {
        sweep(
          head,
          main,
          [
            [s * 0.232, 0.011, 0.129],
            [s * 0.302, 0.224, 0.176],
            [s * 0.235, 0.413, 0.257],
            [0, 0.526, 0.284],
          ],
          [0.118, 0.096, 0.112, 0.111],
        );
      }
      if (f) {
        sweep(
          head,
          hair,
          [
            [-0.13, 0.41, 0.284],
            [-0.206, 0.33, 0.279],
            [-0.223, 0.153, 0.263],
            [-0.241, 0.057, 0.275],
          ],
          [0.058, 0.051, 0.031, 0.003],
        );
      }
      form(head, dark, [
        [-0.042, 0.186, 0.196, 0, 0.087],
        [0.077, 0.283, 0.273, 0, 0.071],
        [0.172, 0.322, 0.304, 0, 0.057],
      ]);
      ring(chest, accentMat, 0.143, 0.314, 0.135, 1.035);
      plate(
        chest,
        accentMat,
        [0, 0.141, 0.243],
        [
          [-0.215, 0.058],
          [0.153, 0.028],
          [0.216, -0.054],
          [0.105, -0.209],
        ],
      );
      const scarf = group(chest, "Scarf", [0.138, 0.165, -0.273]);
      scarf.rotation.y = 0.63;
      plate(
        scarf,
        accentMat,
        [0, 0, 0],
        [
          [0, 0],
          [0.354, 0.025],
          [0.629, 0.153],
          [0.578, 0.011],
          [0.677, -0.068],
          [0.361, -0.121],
          [0, -0.065],
        ],
      );
      for (let i = 0; i < 3; i++)
        add(
          waist,
          geo.box(0.029, 0.083, 0.025),
          silver,
          [-0.132 + i * 0.055, 0.378 - i * 0.046, 0.209],
          [0, 0, -0.68],
        );
    }
  }

  if (role === "sorcerer") {
    locks(f ? 0.443 : 0.065);
    const amethyst = mat(0xad73ff, { emissive: 0x350d65 });
    // Swept hair, a fan of crystals, and a split coat with a high collar.
    for (let j = -2; j <= 2; j++) {
      sweep(
        head,
        hair,
        [
          [j * 0.091, 0.42, 0.178],
          [j * 0.104 + 0.074, 0.527, 0.114],
          [j * 0.116 + 0.094, 0.671, -0.028],
          [j * 0.134 + 0.128, 0.784 - 0.039 * j * j, -0.259 - 0.075 * (j % 2)],
        ],
        [0.109, 0.117, 0.098, 0.004],
      );
    }
    for (const s of sides) {
      for (let j = 0; j < 2; j++)
        add(
          head,
          geo.octa(0.18),
          j ? amethyst : mint,
          [s * (0.396 + j * 0.058), 0.456 - j * 0.14, -0.095],
          [0, 0, -s * (0.36 + j * 0.36)],
          [0.389, 1.283 - j * 0.389, 0.421],
        );
      plate(
        chest,
        accentMat,
        [0, 0.04, -0.201],
        [
          [0.158 * s, 0.003],
          [0.494 * s, 0.351],
          [0.367 * s, -0.116],
          [0.202 * s, -0.259],
        ],
      );
      const tail = group(hips, "Casaca" + s, [s * 0.168, 0.196, 0.029]);
      tail.rotation.set(0.428, -s * 0.377, s * 0.386);
      plate(
        tail,
        main,
        [0, 0, -0.186],
        [
          [-0.11, 0],
          [0.119, 0],
          [0.173, -0.293],
          [0, -0.537],
          [-0.187, -0.339],
        ],
        0.194,
      );
    }
    ring(hips, accentMat, 0.155, 0.207, 0.164, 1.277);
    form(waist, accentMat, [
      [0, 0.206, 0.162],
      [0.154, 0.18, 0.14],
      [0.421, 0.283, 0.196],
    ]);
    ring(chest, main, 0.037, 0.283, 0.268, 0.879);
    ring(waist, main, 0.075, 0.218, 0.146);
    ring(waist, gold, 0.124, 0.22, 0.022);
    add(chest, geo.octa(0.113), mint, [0, 0.034, 0.225], [0, 0, 0], [0.656, 1.24, 0.509]);
    add(head, geo.octa(0.066), amethyst, [0, 0.388, 0.317], [0, 0, 0], [0.713, 1.36, 0.534]);
  }

  for (const s of sides) {
    const side = s === 1 ? "l" : "r";
    const upper = b("upperarm" + side),
      lower = b("lowerarm" + side);
    const hand = b("hand" + side),
      thigh = b("upperleg" + side),
      shin = b("lowerleg" + side);
    const boot = group(b("foot" + side), "Boot" + side);
    boot.rotation.x = -2.38;
    const robe = role === "wizard" || role === "cleric";
    const trim = role === "fighter" ? iron : role === "rogue" ? silver : gold;
    const bootMat = armor ? main : barbarian || role === "ranger" || robe ? leather : dark;
    const girth = armor || barbarian ? 0.143 : robe ? 0.118 : 0.124;
    ring(thigh, dark, 0.117, girth, 0.291);
    ring(shin, bootMat, 0.106, girth, 0.244, 1.035).scale.z = 1;
    if (role !== "monk")
      ring(shin, barbarian ? fur : armor ? trim : leather, 0.034, girth * 1.097, barbarian ? 0.084 : 0.05);
    form(boot, dark, [
      [-0.154, girth, 0.188, 0, 0.062],
      [-0.099, girth * 1.013, 0.202, 0, 0.062],
      [-0.037, girth * 0.941, 0.169, 0, 0.052],
    ]);
    ball(boot, bootMat, [0, -0.043, 0.117], [girth, 0.098, 0.164]);
    if (role === "monk") {
      ball(thigh, main, [0, 0.087, 0], [0.162, 0.214, 0.161]);
      ring(shin, ivory, 0.1, 0.131, 0.194).scale.z = 1;
      for (const y of [0.04, 0.118, 0.173]) ring(shin, fur, y, 0.135, 0.014).scale.z = 1;
      ring(upper, skin, 0.11, 0.105, 0.32);
      ring(lower, ivory, 0.146, 0.092, 0.269, 1.336);
      for (const y of [0.068, 0.141, 0.219]) ring(lower, fur, y, 0.126 - y * 0.113, 0.019);
    } else if (role === "bard") {
      ball(upper, main, [0, 0.096, 0], [0.164, 0.19, 0.164]);
      ring(upper, gold, 0.197, 0.144, 0.036);
      ring(lower, ivory, 0.109, 0.101, 0.28, 1.159);
      ring(lower, accentMat, 0.229, 0.121, 0.082);
    } else if (armor) {
      ball(shin, main, [0, 0.01, -0.106], [0.139, 0.129, 0.081]);
      ring(upper, iron, 0.145, 0.128, 0.292);
      form(upper, main, [
        [-0.108, 0.105, 0.107],
        [-0.014, 0.206, 0.211],
        [0.134, 0.225, 0.223],
        [0.203, 0.193, 0.197],
      ]);
      ring(upper, trim, 0.167, 0.222, 0.047).scale.z = 1;

      ring(lower, main, 0.143, 0.132, 0.286, 0.859);
      for (const j of [0.066, 0.211]) ring(lower, trim, j, 0.14, 0.041);
    } else if (barbarian) {
      ball(upper, skin, [0, 0.116, 0], [0.169, 0.218, 0.167]);
      ring(upper, leather, 0.17, 0.173, 0.056).scale.z = 1;
      ball(lower, skin, [0, 0.114, 0], [0.138, 0.209, 0.14]);
      ring(lower, leather, 0.175, 0.119, 0.183, 1.237);
      ring(lower, fur, 0.255, 0.129, 0.059);
      if (s === 1) {
        ball(upper, fur, [0, 0.031, 0], [0.221, 0.175, 0.219]);
        for (let j = 0; j < 6; j++) {
          const a = (j * Math.PI) / 3;
          add(upper, geo.cone(0.086, 0.214, 6), fur, [0.135 * Math.sin(a), 0.106, 0.135 * Math.cos(a)]);
        }
      }
    } else if (robe || (role === "sorcerer" && s === -1)) {
      ring(upper, main, 0.123, 0.146, 0.377, 0.96);
      ring(lower, main, 0.093, 0.212, 0.339, 0.571);
      ring(lower, accentMat, 0.225, 0.222, 0.106, 0.904);
      ring(lower, gold, 0.195, 0.216, 0.022);
      ring(lower, dark, 0.279, 0.19, 0.011);
    } else {
      const bare = role === "sorcerer";
      ring(upper, bare ? skin : main, 0.124, 0.109, 0.325);
      if (role === "ranger") ring(upper, accentMat, 0.058, 0.158, 0.206, 0.679);
      ring(lower, bare ? skin : dark, 0.143, 0.093, 0.289, 1.12);
      ring(lower, bare ? gold : leather, 0.183, 0.107, bare ? 0.058 : 0.177, 1.113);
      ring(lower, trim, 0.245, 0.116, 0.026);
    }
    const fist = robe || barbarian || role === "monk" || role === "sorcerer" ? skin : armor ? iron : leather;
    ball(hand, fist, [0, 0.07, 0], [0.104, 0.113, 0.106]);
  }
  return { accentMat, chest };
}
