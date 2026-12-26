import * as T from "three";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { exportGlb } from "../../../scripts/tokens/export";
import { FORGE_TOKENS } from "../../../lib/minis/forja";
import { joint, sculpt, type Point } from "./sculpt";
import { animate } from "./motion";
const { sin, cos, PI } = Math;
const sides = [-1, 1];
function forge(id: string) {
  const shield = id === "shield-guardian",
    astral = id === "astral-construct",
    iron = id === "iron-golem",
    stone = id === "stone-golem",
    earth = id === "earth-elemental",
    fire = id === "fire-elemental",
    air = id === "air-elemental",
    water = id === "water-elemental";
  const fluid = fire || water || air,
    floating = fluid || astral;
  const { rock, box, rod, plate, loop, curl, finish, lit } = sculpt();
  const voidColor = 0x151626,
    brass = 0xd78833,
    gold = 0xffca58,
    ivory = 0xfff4ce;
  const base = shield
    ? 0x246777
    : astral
      ? 0x6041c5
      : iron
        ? 0x394258
        : stone
          ? 0x95836b
          : earth
            ? 0x985432
            : fire
              ? 0xea3016
              : air
                ? 0x7fb2cd
                : 0x0867bc;
  const edge = shield
    ? gold
    : astral
      ? 0x86dbff
      : iron
        ? 0xb6653b
        : stone
          ? 0xdecba7
          : earth
            ? 0xe59241
            : fire
              ? 0xff901e
              : air
                ? 0xd9f7ff
                : 0x18d6df;
  const dark = shield
    ? 0x132c52
    : astral
      ? 0x1f194d
      : iron
        ? 0x222131
        : stone
          ? 0x505054
          : earth
            ? 0x593431
            : fire
              ? 0x562235
              : air
                ? 0x485b92
                : 0x0b3a87;
  const magic = lit(
      iron || fire
        ? 0xffbd21
        : earth
          ? 0xb5fe5c
          : air
            ? 0xfdf868
            : astral
              ? 0xff92ed
              : 0x4ffff5,
    ),
    white = lit(0xfffce4);
  const root = new T.Group();
  root.name = "Root";
  const chest = joint(root, "Chest", [0, 1.16, 0]),
    head = joint(chest, "Head", [0, 0.446, 0.072]);
  const orbit = joint(chest, "Orbit"),
    trail = joint(root, "Trail");
  const limb = (s: number) => {
    const side = s < 0 ? "L" : "R",
      arm = joint(chest, "Arm" + side, [s * 0.476, 0.185, 0]),
      fore = joint(arm, "Elbow" + side, [s * 0.085, -0.359, 0.01]),
      leg = joint(root, "Leg" + side, [s * 0.206, 0.69, 0]),
      calf = joint(leg, "Knee" + side, [0, -0.296, 0]),
      foot = joint(calf, "Foot" + side, [0, -0.273, 0]);
    return { arm, fore, leg, calf, foot, s };
  };
  const limbs = sides.map(limb);
  function rivets(n: T.Group, p: Point, r: number, count: number, size = 0.03) {
    for (let i = 0; i < count; i++)
      rock(
        n,
        gold,
        [
          p[0] + cos((i * 2 * PI) / count) * r,
          p[1] + sin((i * 2 * PI) / count) * r,
          p[2],
        ],
        [size, size, size],
      );
  }
  function socket(n: T.Group, p: Point, r: number, c: number) {
    loop(n, c, p, r, 0.033, undefined, 10);
    rock(n, magic, [p[0], p[1], p[2] + 0.012], [r * 0.83, r * 0.83, r * 0.54]);
    rock(
      n,
      white,
      [p[0], p[1], p[2] + r * 0.444],
      [r * 0.25, r * 0.45, r * 0.21],
    );
  }
  const sparks: T.Group[] = [];
  if (astral) {
    // Suspended fragments taper into a wake below the pelvis.
    for (let i = 0; i < 8; i++) {
      const a = i * 1.04, r = .04 + i * .014;
      rock(trail, i % 3 ? base : magic, [sin(a) * r, .11 + i * .048, cos(a) * r],
        [.035 + i * .007, .063 + i * .013, .047], [0, a, -.34]);
    }
    for (const s of sides)
      rock(trail, dark, [s * 0.22, 0.038, -0.018], [0.079, 0.041, 0.087]);
    rock(trail, edge, [0, 0.044, 0.097], [0.065, 0.05, 0.056]);
  }
  if (shield || iron || stone) {
    rod(chest, dark, [0, -0.528, 0], [0, 0.19, 0], 0.259, 0.39);
    rod(chest, edge, [0, -0.373, 0], [0, -0.281, 0], 0.315, 0.315);
    box(chest, base, [0, 0.024, 0], [0.851, 0.52, 0.559], undefined, 0.099);
    box(chest, dark, [0, -0.382, 0], [0.59, 0.262, 0.413]);
    if (shield) {
      const kite = [
        [0, 0.302],
        [0.36, 0.145],
        [0.281, -0.161],
        [0, -0.365],
        [-0.281, -0.161],
        [-0.36, 0.145],
      ];
      plate(chest, brass, [0, 0.04, 0.233], kite, 0.091);
      plate(
        chest,
        dark,
        [0, 0.04, 0.333],
        kite.map((p) => p.map((v) => v * 0.82)),
        0.032,
      );
      socket(chest, [0, 0.02, 0.393], 0.109, gold);
      plate(
        chest,
        0x284869,
        [0, -0.36, 0.237],
        [
          [-0.173, 0.073],
          [0.173, 0.073],
          [0.133, -0.369],
          [0, -0.449],
          [-0.133, -0.369],
        ],
        0.046,
      );
      box(chest, gold, [0, -0.622, 0.29], [0.133, 0.133, 0.025], [0, 0, 0.785]);
      box(head, base, [0, 0.019, 0], [0.441, 0.423, 0.43], undefined, 0.087);
      box(head, dark, [0, -0.02, 0.211], [0.383, 0.206, 0.055]);
      box(head, gold, [0, -0.045, 0.25], [0.059, 0.318, 0.049]);
      for (const s of sides) {
        box(
          head,
          gold,
          [s * 0.112, 0.075, 0.241],
          [0.263, 0.064, 0.068],
          [0, 0, s * 0.201],
        );
        for (let k = 0; k < 3; k++)
          rod(
            head,
            k % 2 ? brass : gold,
            [s * 0.177, 0.025, -k * 0.054],
            [s * (0.356 - k * 0.049), 0.29 + k * 0.061, -0.156 - k * 0.061],
            0.068,
            0.005,
            5,
          );
      }
    } else if (iron) {
      rod(chest, edge, [0, 0, 0.18], [0, 0, 0.316], 0.253, 0.251, 12);
      loop(chest, voidColor, [0, 0, 0.34], 0.198, 0.037);
      rivets(chest, [0, 0, 0.354], 0.216, 8);
      rock(
        chest,
        lit(0xff5825),
        [0, 0, 0.333],
        [0.182, 0.182, 0.034],
        undefined,
        true,
      );
      for (let k = -1; k <= 1; k++)
        box(chest, voidColor, [0.085 * k, 0, 0.371], [0.039, 0.36, 0.052]);
      box(head, dark, [0, -0.06, 0.05], [0.51, 0.358, 0.392], undefined, 0.074);
      rod(head, base, [0, 0.011, 0.037], [0, 0.177, 0.037], 0.31, 0.201, 10);
      for (let k = -2; k <= 2; k++)
        box(head, edge, [k * 0.061, -0.141, 0.247], [0.041, 0.121, 0.051]);
      for (const s of sides) {
        const x = s * 0.315;
        rod(chest, dark, [x, 0.14, -0.166], [x, 0.752, -0.246], 0.127, 0.112);
        rod(chest, edge, [x, 0.632, -0.226], [x, 0.766, -0.252], 0.149, 0.149);
        rod(chest, voidColor, [x, 0.751, -0.25], [x, 0.779, -0.256], 0.115);
        rod(chest, magic, [x, 0.775, -0.256], [x, 0.784, -0.256], 0.074);
        for (let j = 0; j < 3; j++) {
          const spark = joint(chest, "Cinder" + sparks.length, [
            x,
            0.79,
            -0.25,
          ]);
          sparks.push(spark);
          rock(
            spark,
            j === 1 ? magic : lit(0xff6321),
            [0, 0, 0],
            [0.027, 0.045, 0.026],
          );
        }
      }
    } else {
      box(head, base, [0, 0, 0.019], [0.529, 0.515, 0.462]);
      box(head, edge, [0, 0.07, 0.25], [0.536, 0.111, 0.108]);
      box(head, dark, [0, -0.187, 0.244], [0.315, 0.037, 0.05]);
      box(head, edge, [0, -0.076, 0.273], [0.088, 0.206, 0.082]);
      box(head, dark, [0, 0.231, 0], [0.606, 0.101, 0.563]);
      box(head, edge, [0, 0.303, 0], [0.688, 0.092, 0.644]);
      box(chest, dark, [0, 0, 0.287], [0.378, 0.378, 0.065], [0, 0, 0.785]);
      loop(chest, edge, [0, 0, 0.337], 0.199, 0.036, [0, 0, 0], 4);
      socket(chest, [0, 0, 0.341], 0.092, 0x337975);
      for (const s of sides)
        for (let j = 0; j < 3; j++)
          box(
            chest,
            j % 2 ? 0x529489 : edge,
            [s * 0.318, 0.144 - 0.123 * j, 0.29],
            [0.127, 0.042, 0.06],
            [0, 0, s * 0.42],
          );
    }
  } else if (astral) {
    rock(chest, dark, [0, 0.016, 0], [0.402, 0.434, 0.301]);
    for (const s of sides) {
      rock(
        chest,
        base,
        [s * 0.22, 0.105, 0],
        [0.237, 0.354, 0.286],
        [0, 0, -s * 0.51],
      );
      for (let j = 0; j < 3; j++)
        rock(
          chest,
          j === 0 ? edge : base,
          [s * (0.373 + 0.082 * j), 0.284 + 0.117 * j, -0.211],
          [0.113, 0.338, 0.137],
          [0, 0, -s * 0.51],
        );
    }
    // A split crystalline mantle, with a luminous edge around the dark mask.
    for (const s of sides) {
      const mirror = (pts: number[][]) => pts.map(([x,y]) => [s*x,y]);
      plate(chest, dark, [0,0,.216], mirror([[.03,.2],[.43,.36],[.32,.025],[.08,-.15]]), .043);
      plate(chest, edge, [0,0,.267], mirror([[.065,.17],[.41,.34],[.25,.133],[.14,.076]]), .016);
      plate(head, base, [0,0,.19], mirror([[.01,.26],[.225,.19],[.196,-.047],[.089,-.18],[.142,.087]]), .041);
      rod(head, edge, [s*.17,.166,.24], [s*.071,-.123,.276], .027,.006,5);
      rod(head, ivory, [s*.025,.207,.224],[s*.15,.35,.09],.034,.006,5);
      for (let k = 0; k < 3; k++) {
        const x = s*(.4 + k*.108);
        rod(chest, k === 1 ? magic : edge, [x,.29+k*.092,-.09], [x+s*.183,.67+k*.09,-.18], .061,.002,5);
      }
    }
    rock(head, white, [0,.072,.315],[.021,.091,.017]);
    rivets(chest,[0,.012,.316],.173,8,.023);
    socket(chest, [0, 0.012, 0.275], 0.145, edge);
    rock(head, base, [0, 0.075, 0], [0.289, 0.391, 0.232]);
    rock(head, voidColor, [0, 0.023, 0.146], [0.219, 0.284, 0.144]);
    rock(head, magic, [0, 0.066, 0.28], [0.064, 0.161, 0.035]);
    loop(orbit, edge, [0, 0.51, -0.287], 0.462, 0.018, undefined, 12);
    for (let k = 0; k < 12; k++)
      rock(
        orbit,
        k % 2 ? magic : ivory,
        [0.457 * sin((k * PI) / 6), 0.51 + 0.457 * cos((k * PI) / 6), -0.289],
        [0.036, 0.071, 0.035],
        [0, 0, (-k * PI) / 6],
      );
    for (let j = 0; j < 3; j++)
      rock(
        chest,
        j === 1 ? edge : base,
        [0, -0.318 - 0.155 * j, 0],
        [0.277 - j * 0.06, 0.138, 0.213 - j * 0.046],
      );
  } else if (earth) {
    rock(chest, dark, [0, -0.095, 0], [0.526, 0.551, 0.423]);
    for (const s of sides) {
      rock(
        chest,
        base,
        [s * 0.234, 0.033, 0],
        [0.344, 0.393, 0.457],
        [0, 0, s * 0.393],
      );
      rock(chest, 0x769041, [s * 0.318, 0.283, -0.124], [0.277, 0.113, 0.349]);
      for (let k = 0; k < 3; k++)
        rod(
          chest,
          k % 2 ? 0xf1a933 : 0xffcc61,
          [s * (0.242 + 0.118 * k), 0.293, -0.212],
          [s * (0.315 + 0.172 * k), 0.887 - k * 0.15, -0.317],
          0.125,
          0.013,
          5,
        );
    }
    rock(head, base, [0, -0.035, 0.08], [0.349, 0.281, 0.313]);
    rock(head, dark, [0, -0.056, 0.314], [0.269, 0.168, 0.114]);
    socket(head, [0, -0.052, 0.419], 0.083, edge);
    rock(head, 0x7bac48, [0, 0.113, 0.15], [0.352, 0.119, 0.252]);
    for (let j = 0; j < 4; j++)
      rock(
        chest,
        j % 2 ? edge : 0xa96a48,
        [0, -0.28 + j * 0.108, 0.341],
        [0.126 + j * 0.022, 0.082, 0.089],
      );
  }
  if (fluid) {
    rock(chest, base, [0, 0, 0], [0.437, 0.409, 0.324], undefined, true);
    rock(
      head,
      fire ? 0x992024 : dark,
      [0, -0.027, 0.107],
      [0.31, 0.298, 0.235],
    );
    if (fire) {
      for (let j = -2; j <= 2; j++) {
        const x = j * 0.143,
          h = 0.694 - 0.116 * Math.abs(j);
        const flame = joint(head, "Flame" + (2 + j), [x, -0.115, -0.057]);
        sparks.push(flame);
        curl(
          flame,
          j % 2 ? base : 0xfa4b12,
          [
            [0, 0, 0],
            [x * 0.17, 0.243, 0],
            [x * 0.37 - 0.061, h * 0.7, -0.021],
            [0.089 + x * 0.22, h, -0.09],
          ],
          [0.164, 0.153, 0.082, 0.001],
        );
        curl(
          flame,
          edge,
          [
            [0, 0.025, 0.106],
            [x * 0.27, 0.242, 0.141],
            [-0.047 + x * 0.34, h * 0.8, 0.048],
          ],
          [0.074, 0.094, 0.002],
        );
      }
      for (const s of sides) {
        curl(
          chest,
          edge,
          [
            [0, -0.297, 0.079],
            [s * 0.208, 0.036, 0.235],
            [s * 0.474, 0.239, 0],
            [s * 0.393, 0.468, -0.119],
          ],
          [0.122, 0.165, 0.121, 0.003],
        );
        for (let j = 0; j < 3; j++)
          rock(
            chest,
            dark,
            [s * (0.202 - 0.046 * j), 0.094 - j * 0.139, 0.241],
            [0.154, 0.082, 0.073],
            [0, 0, 0.42 * s],
          );
      }
      curl(
        chest,
        magic,
        [
          [0, -0.234, 0.283],
          [0.035, -0.061, 0.354],
          [-0.068, 0.097, 0.326],
          [0.031, 0.251, 0.248],
        ],
        [0.101, 0.114, 0.079, 0.003],
      );
      rock(chest, white, [0, -0.067, 0.427], [0.053, 0.118, 0.033]);
    } else if (water) {
      curl(
        head,
        base,
        [
          [-0.222, -0.244, -0.048],
          [-0.271, 0.131, -0.027],
          [-0.028, 0.454, -0.128],
          [0.389, 0.38, -0.14],
          [0.406, 0.138, -0.069],
          [0.268, 0.167, 0.013],
        ],
        [0.222, 0.213, 0.189, 0.125, 0.078, 0.004],
      );
      curl(
        head,
        edge,
        [
          [-0.302, 0.035, 0.066],
          [-0.128, 0.432, -0.021],
          [0.253, 0.461, -0.041],
          [0.43, 0.276, -0.051],
        ],
        [0.072, 0.092, 0.087, 0.012],
      );
      for (let j = 0; j < 8; j++)
        rock(
          head,
          j % 2 ? 0xeaffff : 0x88f8ff,
          [-0.286 + j * 0.111, 0.333 + 0.215 * sin(j * 0.445), -0.047],
          [0.089, 0.085 + 0.037 * cos(j * 3), 0.112],
        );
      for (let j = 0; j < 3; j++)
        curl(
          chest,
          j === 0 ? 0xd5fff6 : edge,
          [
            [-0.335, 0.195 - 0.124 * j, 0.07],
            [-0.115, 0.014 - 0.117 * j, 0.292],
            [0.16, 0.056 - 0.12 * j, 0.293],
            [0.365, 0.236 - 0.124 * j, 0.021],
          ],
          [0.035, 0.048, 0.034, 0.016],
        );
      socket(chest, [0, -0.077, 0.318], 0.078, white);
    } else {
      for (const s of sides) {
        for (let j = 0; j < 3; j++) {
          const h = 0.122 - j * 0.142;
          curl(
            head,
            j === 1 ? base : edge,
            [
              [s * 0.102, h, 0.051],
              [s * 0.297, h + 0.083, 0],
              [s * 0.477, h + 0.165, -0.123],
              [s * 0.614, h + 0.309, -0.285],
            ],
            [0.136, 0.112, 0.081, 0.002],
          );
        }
        for (let j = 0; j < 4; j++)
          rock(
            chest,
            j % 2 ? base : edge,
            [s * (0.113 + 0.12 * j), 0.119 + 0.075 * j, 0.115],
            [0.181, 0.144, 0.196],
            undefined,
            true,
          );
      }
      for (let j = 0; j < 5; j++)
        rock(
          head,
          edge,
          [-0.234 + 0.117 * j, 0.235 + 0.106 * sin(j * 0.783), 0],
          [0.158, 0.152, 0.187],
          undefined,
          true,
        );
      plate(
        chest,
        magic,
        [0, 0.051, 0.331],
        [
          [-0.012, 0.162],
          [-0.107, -0.029],
          [-0.031, -0.019],
          [-0.078, -0.184],
          [0.105, 0.051],
          [0.025, 0.021],
          [0.096, 0.162],
        ],
        0.023,
      );
    }
    for (let j = 0; j < 4; j++) {
      const path: Point[] = [],
        width: number[] = [];
      for (let k = 0; k <= 12; k++) {
        const t = k / 12,
          theta = t * (air ? 7 : 4.32) + (j * PI) / 2,
          r = air
            ? 0.064 + t * 0.235
            : water
              ? 0.323 - 0.147 * sin(t * PI)
              : 0.313 - 0.172 * t;
        path.push([sin(theta) * r, 0.117 + t * 1.028, r * cos(theta)]);
        width.push((fire ? 0.132 : 0.092) * (0.4 + sin(t * PI) * 0.76));
      }
      curl(trail, j % 2 ? base : edge, path, width);
    }
    if (!air)
      rock(trail, base, [0, 0.173, 0], [0.403, 0.168, 0.397], undefined, true);
    if (water)
      for (let j = 0; j < 15; j++)
        rock(
          trail,
          0xafedff,
          [
            0.356 * sin((j * tau) / 15),
            0.136 + 0.049 * cos(j * 4),
            0.356 * cos((j * tau) / 15),
          ],
          [0.106, 0.083, 0.085],
        );
    if (fire)
      for (let j = 0; j < 9; j++) {
        const x = 0.31 * sin((j * tau) / 9),
          z = 0.31 * cos((j * tau) / 9);
        curl(
          trail,
          j % 2 ? edge : base,
          [
            [x, 0.1, z],
            [x * 1.14, 0.236, z * 1.071],
            [x * 0.93, 0.435 + 0.132 * cos(j), z * 0.98],
          ],
          [0.091, 0.081, 0.001],
        );
      }
    for (let j = 0; j < 10; j++) {
      const n = joint(orbit, "Mote" + j, [0, 0, 0]);
      sparks.push(n);
      const r = 0.028 + 0.019 * (j % 3);
      rock(
        n,
        fire ? magic : air ? 0xceeaff : 0x6de3fa,
        [0, 0, 0],
        [r, r * 1.31, r],
        undefined,
        water,
      );
    }
  }
  if (!astral && !earth)
    for (const s of sides) {
      const z = fluid ? 0.309 : iron ? 0.26 : shield ? 0.263 : 0.252;
      box(
        head,
        fluid ? white : magic,
        [s * 0.113, iron ? -0.045 : stone ? -0.021 : 0.008, z],
        [0.133, 0.049, 0.031],
        [0, 0, 0.225 * s],
        0.007,
      );
      if (fluid)
        rock(
          head,
          edge,
          [s * 0.181, 0.102, 0.226],
          [0.214, 0.063, 0.074],
          [0, 0, 0.41 * s],
        );
    }
  for (const { arm, fore, leg, calf, foot, s } of limbs) {
    if (!floating) {
      rod(leg, dark, [0, 0.027, 0], [0, -0.346, 0], 0.158, 0.128);
      rod(calf, base, [0, 0, 0], [0, -0.261, 0], 0.173, 0.139);
      if (earth) {
        rock(leg, base, [0, -0.132, 0], [0.211, 0.276, 0.237]);
        rock(foot, dark, [0, 0.032, 0.058], [0.234, 0.172, 0.292]);
        rock(calf, edge, [0, -0.038, 0.143], [0.147, 0.138, 0.107]);
      } else {
        box(calf, base, [0, -0.105, 0], [0.33, 0.289, 0.324]);
        box(calf, edge, [0, -0.021, 0.175], [0.233, 0.128, 0.055]);
        box(foot, dark, [0, 0, 0.054], [0.359, 0.222, 0.476]);
        box(foot, base, [0, 0.033, 0.129], [0.365, 0.192, 0.389]);
        box(foot, edge, [0, 0.064, 0.316], [0.284, 0.052, 0.027]);
      }
    } else if (astral) {
      rock(leg, base, [0, -0.076, 0], [0.108, 0.189, 0.129]);
      rock(calf, edge, [0, -0.053, 0.061], [0.135, 0.211, 0.12]);
      rod(calf, base, [0, -0.135, 0.031], [0, -0.337, -0.038], 0.105, 0.009, 5);
    }
    if (iron || stone || shield) {
      rod(arm, dark, [0, 0.064, 0], [0, -0.374, 0], 0.131);
      box(
        arm,
        base,
        [s * 0.051, 0.018, 0],
        [0.425, 0.382, 0.544],
        undefined,
        0.069,
      );
      box(arm, edge, [s * 0.055, -0.103, 0], [0.434, 0.076, 0.548]);
      if (iron) {
        for (let j = -1; j <= 1; j++)
          rod(
            arm,
            edge,
            [s * 0.087, 0.149, j * 0.158],
            [s * 0.196, 0.383, j * 0.193],
            0.067,
            0.005,
          );
        for (let j = 0; j < 3; j++)
          box(
            arm,
            dark,
            [s * 0.277, 0.011, j * 0.114 - 0.112],
            [0.039, 0.122, 0.052],
          );
      }
      if (stone) {
        for (let j = 0; j < 3; j++)
          box(
            arm,
            j === 0 ? 0x779654 : 0xa6aa61,
            [s * (0.03 + j * 0.081), 0.207, -0.124 + j * 0.088],
            [0.206, 0.065, 0.211],
          );
        box(
          arm,
          dark,
          [s * 0.058, 0.058, 0.273],
          [0.159, 0.159, 0.03],
          [0, 0, 0.785],
        );
      }
      rod(fore, dark, [0, 0.113, 0], [0, -0.371, 0], 0.167, 0.189);
      box(fore, base, [0, -0.176, 0], [0.416, 0.376, 0.429], undefined, 0.064);
      for (const h of [-0.029, -0.301])
        box(fore, edge, [0, h, 0], [0.424, 0.057, 0.433]);
      for (let k = -1; k <= 1; k++)
        box(
          fore,
          stone ? 0xb9a183 : dark,
          [k * 0.117, -0.433, 0.041],
          [0.109, 0.209, 0.287],
        );
      if (iron)
        for (let j = 0; j < 3; j++)
          box(
            fore,
            magic,
            [0, -0.091 - j * 0.069, 0.216],
            [0.237, 0.033, 0.012],
          );
      if (shield) {
        // Overlapping pauldrons, visor vents and patinated knee guards.
        const copper = 0xb05b27;
        plate(arm, dark, [0,0,.264], [[-.195,.026],[-.14,.203],[.095,.245],[.22,.164],[.209,-.04],[0,-.117]], .031);
        rod(arm, brass, [-.16,.132,.302],[.14,.185,.302],.027);
        rock(arm, gold, [.012,.04,.302],[.071,.098,.045]);
        rod(arm, dark, [s*.2,.073,0],[s*.298,.192,-.045],.154,.102);
        rod(arm, copper, [s*.28,.163,-.045],[s*.338,.23,-.066],.105,.093);
        for(let k=0;k<3;k++){
          rod(head, brass, [s*.064,-.064-k*.036,.25],[s*.159,-.046-k*.036,.24],.012);
          rock(fore, gold, [(k-1)*.091,-.319,.163],[.043,.042,.028]);
        }
        rod(head, gold, [s*.174,.129,.212],[0,.236,.166],.024);
        rod(head, copper, [s*.18,-.04,.197],[s*.139,-.194,.169],.045,.024);
        rock(calf, dark, [0,-.034,.202],[.113,.13,.055]);
        rock(calf, gold, [0,-.035,.241],[.059,.084,.022]);
        rod(chest, copper, [s*.15,-.193,.235],[s*.265,-.51,.211],.075,.105,6);
        if(s===1) rivets(chest,[0,.024,.405],.152,6,.019);
      }
      if (shield && s === 1) {
        const guard = joint(fore, "Aegis", [0, -0.179, 0]);
        const kite = [
          [0, 0.479],
          [0.359, 0.317],
          [0.341, -0.139],
          [0, -0.529],
          [-0.341, -0.139],
          [-0.359, 0.317],
        ];
        plate(guard, gold, [0, 0, 0.205], kite, 0.076);
        plate(
          guard,
          dark,
          [0, 0, 0.293],
          kite.map((p) => p.map((v) => v * 0.886)),
          0.043,
        );
        for (const d of sides) {
          plate(guard, base, [0,0,.339], [[d*.304,.286],[d*.28,-.108],[d*.072,-.282],[d*.144,-.118]],.012);
          for(let i=0;i<4;i++) rock(guard, ivory,[d*(.329-i*.004),.261-i*.116,.348],[.019,.019,.019]);
        }
        socket(guard, [0, 0.077, 0.367], 0.121, gold);
        for (const side of sides)
          for (let j = 0; j < 3; j++)
            box(
              guard,
              gold,
              [side * 0.193, 0.151 - j * 0.099, 0.36],
              [0.194 - 0.027 * j, 0.044, 0.058],
              [0, 0, side * 0.49],
            );
        rod(guard, gold, [0, -0.06, 0.365], [0, -0.38, 0.365], 0.052, 0.001);
      }
    } else if (earth || astral) {
      if (astral) {
        rock(arm, base, [s*.106,.091,0],[.241,.203,.214],[0,0,-s*.37]);
        rod(arm, edge, [s*.047,.009,.187],[s*.25,.198,.078],.05,.008,5);
        rod(fore, dark,[0,-.201,0],[0,-.29,0],.184,.172,7);
        rod(fore, edge,[0,-.273,0],[0,-.302,0],.178,.149,7);
        rock(fore, base, [-s*.128,-.338,.056],[.074,.119,.097],[0,0,s*.49]);
      }
      const r = earth ? (s < 0 ? 0.376 : 0.272) : 0.182;
      rock(arm, dark, [s * 0.04, -0.127, 0], [0.161, 0.293, 0.172]);
      rock(arm, base, [s * 0.074, 0.042, 0], [r, r * 0.876, r]);
      if (earth)
        rock(
          arm,
          0x80a542,
          [s * 0.114, 0.216, 0],
          [r * 0.836, 0.126, r * 0.762],
        );
      rock(fore, base, [0, -0.138, 0], [r * 0.858, 0.286, r * 0.824]);
      for (let j = -1; j <= 1; j++)
        rock(
          fore,
          earth ? dark : edge,
          [j * r * 0.481, -0.369, 0.052],
          [r * 0.318, 0.188, r * 0.603],
        );
      rock(fore, magic, [0, -0.113, r * 0.686], [0.073, 0.124, 0.049]);
    } else {
      curl(
        arm,
        base,
        [
          [0, 0.099, 0],
          [s * 0.128, -0.054, 0.007],
          [s * 0.079, -0.391, 0.036],
        ],
        [0.17, 0.146, 0.101],
      );
      rock(
        arm,
        fire ? dark : edge,
        [s * 0.015, 0.041, 0],
        [0.217, 0.212, 0.225],
        undefined,
        !fire,
      );
      for (let j = 0; j < 3; j++) {
        if (fire)
          curl(
            arm,
            j === 1 ? edge : base,
            [
              [s * 0.076, 0.033, 0.106 - j * 0.1],
              [s * 0.214, 0.242, 0.091 - j * 0.094],
              [s * 0.139, 0.403 + 0.067 * j, -j * 0.107],
            ],
            [0.097, 0.065, 0.004],
          );
        else if (air)
          loop(
            fore,
            j === 1 ? base : edge,
            [0, -0.079 - j * 0.143, 0],
            0.161 - 0.022 * j,
            0.066,
            [1.57, 0, 0.197 * s],
          );
        else
          rock(
            fore,
            j % 2 ? edge : base,
            [s * 0.034, -0.066 - 0.105 * j, 0.036],
            [0.191, 0.16, 0.196],
            undefined,
            true,
          );
      }
      if (fire) {
        rock(fore, dark, [0, -0.119, 0], [0.194, 0.262, 0.209]);
        for (const j of [-1, 1])
          rod(
            fore,
            magic,
            [0, -0.124, 0.172],
            [j * 0.103, -0.02, 0.144],
            0.021,
            0.007,
          );
      }
      rock(
        fore,
        fire ? dark : base,
        [0, -0.349, 0.02],
        [0.202, 0.192, 0.182],
        undefined,
        true,
      );
      for (let j = -1; j <= 1; j++)
        rock(
          fore,
          fire ? edge : air ? ivory : 0x90f2ff,
          [j * 0.11, -0.438, 0.069],
          [0.069, 0.107, 0.102],
        );
    }
  }
  finish();
  return { id, root, chest, head, orbit, trail, limbs, sparks };
}
const tau = PI * 2;
export type Rig = ReturnType<typeof forge>;
async function main() {
  const manifest = [];
  for (const t of FORGE_TOKENS) {
    const rig = forge(t.id);
    const clips = animate(rig, t.impactCueMs!);
    const path = "public" + t.url;
    const bytes = await exportGlb(rig.root, clips, path);
    const sha256 = createHash("sha256")
      .update(readFileSync(path))
      .digest("hex");
    manifest.push({ ...t, bytes, sha256 });
  }
  writeFileSync(
    "assets/monsters/forja/manifest.json",
    JSON.stringify(manifest, null, 2) + "\n",
  );
}
void main();
