import * as T from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { ABERRATIONS } from "../../../lib/minis/aberracoes";
import { exportGlb } from "../../../scripts/tokens/export";
import { sculpt, joint, type Point } from "../forja/sculpt";
import { animate } from "./motion";

const { cos, sin, PI } = Math;
const sides = [-1, 1];
const ink = 0x16132b,
  bone = 0xffe5ac;
function creature(id: string) {
  const fish = id === "aboleth",
    crab = id === "chuul",
    muck = id === "otyugh",
    stone = id === "roper";
  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body"),
    jaw = joint(body, "Jaw"),
    stalk = joint(body, "Stalk");
  const { rod, rock, plate, lit, curl, finish } = sculpt();
  const skin = fish ? 0x21547e : crab ? 0xb33c24 : muck ? 0x656e2e : 0x6a5062;
  const shade = fish ? 0x232951 : crab ? 0x5e2332 : muck ? 0x393d2b : 0x403449;
  const light = fish ? 0x37c7c8 : crab ? 0xf58833 : muck ? 0xb7b942 : 0xbd8d67;
  const eyeColor = lit(
      fish ? 0xffbd35 : crab ? 0x8bffff : muck ? 0xffbc35 : 0xff6f22,
    ),
    spark = lit(0xfff7ce);
  function eye(n: T.Group, p: Point, r: number, h = 1) {
    const [x, y, z] = p;
    rock(n, ink, p, [r * 1.27, r * h * 1.3, r * 0.72], [0, 0, 0], true);
    rock(
      n,
      eyeColor,
      [x, y, z + r * 0.26],
      [r, r * h, r * 0.674],
      [0, 0, 0],
      true,
    );
    rock(n, ink, [x, y, z + r * 0.891], [r * 0.26, r * h * 0.784, r * 0.184]);
    rock(
      n,
      spark,
      [x - r * 0.282, y + r * h * 0.312, z + r * 0.957],
      [r * 0.175, r * 0.175, r * 0.122],
    );
  }
  function mouth(
    y: number,
    z: number,
    w: number,
    height: number,
    count: number,
  ) {
    jaw.position.set(0, y, z - w * 0.53);
    rock(body, 0x32172d, [0, y, z], [w, height, w * 0.289], [0, 0, 0], true);
    rock(
      body,
      0x190f20,
      [0, y, z + w * 0.079],
      [w * 0.88, height * 0.86, w * 0.293],
      [0, 0, 0],
      true,
    );
    rock(
      jaw,
      muck ? 0x8f5531 : skin,
      [0, -height * 0.749, w * 0.598],
      [w * 1.033, height * 0.54, w * 0.437],
      [0, 0, 0],
      true,
    );
    rock(
      jaw,
      0xb33949,
      [0, -height * 0.562, w * 0.717],
      [w * 0.894, height * 0.353, w * 0.315],
    );
    for (let i = 0; i < count; i++) {
      const u = (2 * i) / (count - 1) - 1,
        x = w * u * 0.852,
        drop = 1 - u * u * 0.482;
      const size = w / (count + 1);
      rod(
        body,
        bone,
        [x, y + height * 0.813 * drop, z + w * (0.229 - 0.098 * u * u)],
        [
          x * 0.924,
          y + height * (i % 2 ? 0.091 : -0.229) * drop,
          z + w * 0.395,
        ],
        size,
        0,
        5,
      );
      if (i < count - 1)
        rod(
          jaw,
          i % 2 ? bone : 0xe1bb80,
          [x + size, -height * 0.748 * drop, w * 0.86],
          [x + size, -height * (i % 2 ? 0.185 : -0.093), w * 0.994],
          size,
          0,
          5,
        );
    }
    joint(jaw, "BiteContact", [0, -height * 0.19, w * 1.015]);
  }
  const fins: T.Group[] = [],
    tail: T.Group[] = [];
  if (fish) {
    rock(body, skin, [0, 0, -0.191], [0.637, 0.538, 1.126], [0, 0, 0], true);
    rock(
      body,
      0x387eaa,
      [0, -0.192, 0.136],
      [0.52, 0.352, 0.864],
      [0, 0, 0],
      true,
    );
    rock(
      body,
      shade,
      [0, 0.149, 0.535],
      [0.582, 0.554, 0.526],
      [0, 0, 0],
      true,
    );
    for (const s of sides) {
      rock(
        body,
        skin,
        [s * 0.286, 0.143, 0.658],
        [0.273, 0.507, 0.389],
        [0.133, 0, s * 0.087],
        true,
      );
      for (let i = 0; i < 4; i++) {
        const z = 0.427 - i * 0.223;
        rod(
          body,
          light,
          [s * 0.596, 0.099, z],
          [s * 0.612, -0.153, z - 0.087],
          0.044,
          0.016,
          5,
        );
        rock(body, lit(0x74f7dc), [s * 0.533, 0.237, z], [0.035, 0.035, 0.057]);
      }
      rod(
        body,
        light,
        [s * 0.156, 0.373, 0.963],
        [s * 0.411, 0.589, 0.466],
        0.086,
        0.042,
        6,
      );
      const fin = joint(body, "Fin" + s, [s * 0.413, 0.082, -0.169]);
      fins.push(fin);
      const points = [
        [0, 0],
        [0.582, 0.161],
        [0.912, -0.099],
        [0.667, -0.203],
        [0.694, -0.427],
        [0.398, -0.394],
        [0.312, -0.658],
        [0, -0.387],
      ];
      plate(
        fin,
        0x238caa,
        [0, 0, 0],
        points.map(([x, z]) => [x * s, z]),
        0.029,
        [PI / 2, 0, 0],
      );
      for (const i of [1, 2, 4, 6])
        rod(
          fin,
          light,
          [0, 0, 0],
          [s * points[i][0], 0, points[i][1]],
          0.046,
          0.008,
          5,
        );
    }
    for (let i = 0; i < 3; i++)
      eye(
        body,
        [0, 0.448 - i * 0.235, 1.015 - Math.abs(1 - i) * 0.045],
        i === 1 ? 0.151 : 0.114,
        0.639,
      );
    mouth(-0.244, 0.958, 0.255, 0.118, 7);
    for (const s of sides)
      for (let j = 0; j < 3; j++) {
        rock(
          body,
          light,
          [s * (0.272 + j * 0.068), 0.227 + 0.071 * j, 0.967 - j * 0.087],
          [0.031, 0.044, 0.042],
        );
        rod(
          body,
          0x23456e,
          [s * 0.347, 0.147 - j * 0.095, 0.855],
          [s * 0.671, 0.261 - j * 0.113, 0.518],
          0.081,
          0.001,
          5,
        );
      }
    plate(
      body,
      0x15799a,
      [-0.037, 0.347, 0.478],
      [
        [0, 0],
        [0.364, 0.436],
        [0.755, 0.59],
        [0.653, 0.289],
        [1.19, 0.392],
        [1.043, 0.141],
        [1.483, 0.167],
        [1.178, -0.136],
      ],
      0.074,
      [0, PI / 2, 0],
    );
    for (let i = 0; i < 3; i++)
      rod(
        body,
        light,
        [0, 0.44 - i * 0.036, 0.31 - 0.295 * i],
        [0, 0.942 - 0.222 * i, -0.282 - 0.353 * i],
        0.049,
        0.009,
        5,
      );
    for (let j = 0; j < 5; j++) {
      const n = joint(j ? tail[j - 1] : body, "Tail" + j, [
        0,
        0,
        j ? -0.179 : -0.812,
      ]);
      const r = 0.36 - j * 0.059;
      rod(n, skin, [0, 0, 0.06], [0, 0, -0.249], r, r - 0.06);
      rod(n, 0x288dab, [0, 0, -0.071], [0, 0, -0.109], r * 0.974, r * 0.96);
      tail.push(n);
      if (j === 4) {
        plate(
          n,
          0x278ba5,
          [-0.021, 0, -0.144],
          [
            [0, 0],
            [0.192, 0.257],
            [0.594, 0.408],
            [0.372, 0.064],
            [0.522, -0.304],
            [0.138, -0.159],
          ],
          0.042,
          [0, PI / 2, 0],
        );
        for (const s of sides)
          rod(n, light, [0, 0, -0.124], [0, s * 0.361, -0.69], 0.056, 0.004, 5);
      }
    }
  }
  if (crab) {
    rock(body, shade, [0, 0, 0], [0.493, 0.549, 0.415], [0, 0, 0], true);
    for (let i = 0; i < 4; i++) {
      const y = i * 0.142 - 0.312;
      rock(
        body,
        skin,
        [0, y, 0.114],
        [0.419 + 0.029 * i, 0.176, 0.368],
        [0, 0, 0],
        true,
      );
      rod(
        body,
        i % 2 ? 0xf29a45 : 0xe27d34,
        [0, y - 0.043, 0.46],
        [0, y + 0.073, 0.437],
        0.155,
        0.191,
        6,
      );
    }
    for (let i = 0; i < 4; i++) {
      const z = -0.144 - i * 0.174,
        y = 0.217 - 0.119 * i;
      rock(
        body,
        i % 2 ? 0x942839 : skin,
        [0, y, z],
        [0.565 - i * 0.058, 0.496 - i * 0.069, 0.343],
        [-0.47, 0, 0],
        true,
      );
      rod(
        body,
        light,
        [0, y + 0.341 - i * 0.043, z],
        [0, y + 0.671 - i * 0.109, z - 0.285],
        0.102,
        0.001,
        5,
      );
    }
    rock(body, skin, [0, 0.419, 0.229], [0.424, 0.313, 0.356], [0, 0, 0], true);
    rock(body, shade, [0, 0.321, 0.416], [0.334, 0.21, 0.184]);
    for (const s of sides) {
      eye(body, [s * 0.196, 0.456, 0.516], 0.092, 0.878);
      rod(
        body,
        light,
        [s * 0.049, 0.477, 0.627],
        [s * 0.401, 0.628, 0.302],
        0.076,
        0.119,
        5,
      );
      rod(
        body,
        0xffc17c,
        [s * 0.137, 0.188, 0.522],
        [s * 0.351, 0.313, 0.781],
        0.069,
        0.003,
        5,
      );
      const antenna = joint(body, "Antenna" + s, [s * 0.155, 0.531, 0.338]);
      curl(
        antenna,
        light,
        [
          [0, 0, 0],
          [s * 0.152, 0.319, -0.026],
          [s * 0.452, 0.509, -0.196],
          [s * 0.686, 0.492, -0.431],
        ],
        [0.043, 0.029, 0.019, 0.004],
      );
    }
    for (let j = -2; j <= 2; j++) {
      const n = joint(jaw, "Whisker" + j, [j * 0.064, 0.289, 0.579]);
      curl(
        n,
        j % 2 ? 0xc376a9 : 0x903665,
        [
          [0, 0, 0],
          [j * 0.037, -0.166, 0.103],
          [j * 0.063, -0.387 + Math.abs(j) * 0.034, 0.105],
          [j * 0.078, -0.423 + Math.abs(j) * 0.061, 0.213],
        ],
        [0.062, 0.053, 0.035, 0.006],
      );
    }
  }
  if (muck) {
    rock(body, skin, [0, 0, 0], [0.691, 0.588, 0.606], [0, 0, 0], true);
    rock(
      body,
      0x88703b,
      [0, -0.168, 0.123],
      [0.631, 0.436, 0.583],
      [0, 0, 0],
      true,
    );
    mouth(-0.081, 0.578, 0.525, 0.314, 11);
    for (let j = 0; j < 17; j++) {
      const a = j * 2.4,
        z = 0.485 * cos(a),
        r = 0.087 + (j % 4) * 0.018;
      rock(
        body,
        j % 3 ? 0x858f2f : 0x46743b,
        [0.522 * sin(a), 0.257 + 0.117 * cos(a * 2.6), z],
        [r * 1.39, r, r],
      );
    }
    for (const s of sides) {
      rod(
        body,
        0x949c31,
        [s * 0.037, 0.159, 0.608],
        [s * 0.501, 0.266, 0.407],
        0.075,
        0.146,
        6,
      );
      rod(
        body,
        0xccda43,
        [s * 0.36, 0.018, 0.716],
        [s * 0.347, -0.286, 0.746],
        0.061,
        0.014,
        6,
      );
      for (let i = 0; i < 3; i++) {
        const p: Point = [
          s * (0.326 + 0.075 * i),
          0.436 - i * 0.043,
          0.178 - 0.161 * i,
        ];
        rod(body, 0xe5d69a, p, [p[0], p[1] + 0.121, p[2]], 0.031, 0.018);
        rock(
          body,
          i % 2 ? 0xffb14e : 0xc45031,
          [p[0], p[1] + 0.127, p[2]],
          [0.088, 0.059, 0.086],
        );
      }
    }
    stalk.position.set(0, 0.344, -0.06);
    curl(
      stalk,
      skin,
      [
        [0, 0, 0],
        [0.14, 0.27, -0.05],
        [0.051, 0.497, 0.015],
        [-0.094, 0.643, 0.106],
      ],
      [0.165, 0.111, 0.096, 0.153],
    );
    for (let s = -1; s <= 1; s++) {
      rock(
        stalk,
        0x747e2f,
        [-0.084 + s * 0.189, 0.677 - 0.091 * Math.abs(s), 0.099],
        [0.154, 0.149, 0.148],
      );
      eye(
        stalk,
        [-0.084 + s * 0.19, 0.702 - 0.104 * Math.abs(s), 0.259],
        s ? 0.069 : 0.109,
      );
    }
  }
  if (stone) {
    rod(body, shade, [0, -0.698, 0], [-0.067, 1.043, 0], 0.634, 0.034, 9);
    for (let i = 0; i < 11; i++) {
      const a = (PI * 2 * i) / 11,
        x = sin(a),
        z = cos(a);
      const c = [0x795663, 0x956859, 0x604859, 0x664761][i % 4];
      rod(
        body,
        c,
        [x * 0.446, -0.676, z * 0.446],
        [x * 0.128 - 0.093, 0.616 + 0.294 * sin(7 * a), z * 0.095],
        0.218,
        0.015,
        5,
      );
      rod(
        body,
        light,
        [x * 0.541, -0.66, z * 0.541],
        [x * 0.464, -0.123 + 0.13 * sin(3 * a), z * 0.461],
        0.141,
        0.004,
        5,
      );
      for (let j = 0; j < 2; j++)
        rock(
          body,
          c,
          [
            x * (0.568 + j * 0.057),
            -0.572 - j * 0.052,
            z * (0.568 + j * 0.057),
          ],
          [0.174, 0.141 - j * 0.077, 0.144],
        );
    }
    for (const s of sides) {
      rod(
        body,
        light,
        [s * 0.259, 0.212, 0.173],
        [s * 0.382, 0.705, -0.07],
        0.123,
        0.002,
        5,
      );
      rod(
        body,
        0xe0aa69,
        [s * 0.021, 0.437, 0.364],
        [s * 0.311, 0.513, 0.176],
        0.07,
        0.117,
        6,
      );
      for (let i = 0; i < 3; i++)
        rock(
          body,
          lit(0xed8c48),
          [s * (0.326 + i * 0.025), 0.221 - i * 0.085, 0.343],
          [0.026, 0.045, 0.023],
        );
    }
    for (const s of sides)
      for (let j = 0; j < 3; j++) {
        const x = s * (0.294 + 0.092 * j);
        const y = 0.364 - 0.164 * j;
        rod(
          body,
          0xe4b875,
          [x, y, -0.052],
          [x + s * 0.121, y + 0.277, 0.117],
          0.069,
          0.003,
          5,
        );
      }
    rock(body, 0x523851, [0, 0.254, 0.235], [0.372, 0.362, 0.214]);
    eye(body, [0, 0.256, 0.414], 0.216, 0.87);
    mouth(-0.196, 0.463, 0.402, 0.204, 9);
  }
  const legs = [];
  for (let i = 0; i < (crab ? 4 : muck ? 3 : 0); i++) {
    const s = i % 2 ? 1 : -1,
      rear = i >= 2;
    const x = muck ? (rear ? 0 : s * 0.464) : s * 0.608;
    const z = muck ? (rear ? -0.492 : 0.361) : rear ? -0.368 : 0.327;
    const a: Point = [x * 0.627, -0.175, z * 0.64],
      b: Point = [x, muck ? 0.102 : 0.046, z];
    const upper = joint(root, "Thigh" + i),
      lower = joint(root, "Shin" + i),
      foot = joint(root, "Paw" + i);
    const r = muck ? 0.196 : 0.119;
    rod(upper, shade, [0, -0.13, 0], [0, 1, 0], r * 1.16, r);
    rod(upper, skin, [0, 0.029, 0], [0, 0.871, 0], r * 1.31, r * 1.04);
    rod(lower, skin, [0, 0, 0], [0, 0.936, 0], r, muck ? r * 0.744 : 0.032);
    rock(lower, light, [0, 0.097, 0], [r * 1.07, 0.225, r * 1.07]);
    if (muck) {
      rock(foot, skin, [0, 0.033, 0], [0.218, 0.15, 0.23], [0, 0, 0], true);
      for (let j = -1; j <= 1; j++)
        rod(
          foot,
          bone,
          [j * 0.108, 0, 0.088],
          [j * 0.156, -0.074, 0.294 - Math.abs(j) * 0.052],
          0.069,
          0.002,
          5,
        );
    } else {
      rod(
        foot,
        ink,
        [0, 0.135, 0],
        [s * 0.103, -0.039, 0.068],
        0.059,
        0.001,
        5,
      );
      rod(upper, light, [0, 0.656, 0], [s * 0.182, 1.15, 0], 0.079, 0.001, 5);
    }
    legs.push({ a, b, s, rear, upper, lower, foot });
  }
  const limbs = Array.from({ length: fish ? 4 : stone ? 6 : 2 }, (_, i) => {
    const s = i % 2 === 0 ? 1 : -1,
      rank = Math.floor(i / 2);
    const links = Array.from(
      { length: crab ? 2 : muck ? 6 : fish ? 8 : 9 },
      (_, j) => {
        const g = joint(body, "Arm" + i + "Link" + j);
        const r = crab
          ? 0.129
          : muck
            ? 0.109 - j * 0.004
            : stone
              ? 0.049 - j * 0.0027
              : 0.145 - j * 0.0116;
        rod(
          g,
          stone ? 0x805268 : skin,
          [0, -0.042, 0],
          [0, 1.044, 0],
          r,
          r * 0.932,
          7,
        );
        if (crab) {
          rod(g, light, [0, 0.189, 0], [0, 0.767, 0], r * 1.125, r * 0.886);
          rod(
            g,
            bone,
            [s * r, 0.523, 0],
            [s * r * 1.882, 0.235, 0],
            0.047,
            0.002,
            5,
          );
        } else {
          rod(
            g,
            stone ? 0xd88e61 : fish ? 0x319799 : 0x9b9e3a,
            [0, -0.021, 0],
            [0, 0.242, 0],
            r * 1.03,
            r,
          );
          if (fish)
            rock(
              g,
              j % 2 ? 0x9bffe4 : light,
              [0, 0.56, r * 0.786],
              [r * 0.48, 0.139, r * 0.408],
            );
          if (muck)
            rod(
              g,
              bone,
              [s * r * 0.56, 0.53, 0],
              [s * r * 1.855, 0.36, 0],
              r * 0.36,
              0.001,
              5,
            );
        }
        return g;
      },
    );
    const tip = joint(body, "Tip" + i),
      pincer = joint(tip, "Pincer" + i);
    if (crab) {
      tip.scale.set(1.18, 1.18, 1.035);
      rock(tip, shade, [0, 0, 0], [0.257, 0.221, 0.296], [0, 0, 0], true);
      rock(
        tip,
        skin,
        [0, 0.034, 0.073],
        [0.269, 0.246, 0.315],
        [0, 0, 0],
        true,
      );
      rock(tip, light, [s * 0.057, 0.181, 0.106], [0.167, 0.123, 0.219]);
      for (let j = 0; j < 3; j++)
        rod(
          tip,
          light,
          [s * 0.173, 0.065, 0.192 - j * 0.131],
          [s * 0.352, 0.115, 0.101 - j * 0.159],
          0.083,
          0.002,
          5,
        );
      for (const side of sides) {
        const n = side === 1 ? tip : pincer,
          dir = s * side;
        curl(
          n,
          side === 1 ? 0xd54b1d : 0xe47323,
          [
            [0, 0, 0.067],
            [dir * 0.149, 0.012, 0.298],
            [dir * 0.147, 0, 0.514],
            [dir * 0.031, 0, 0.714],
          ],
          [0.142, 0.129, 0.073, 0.009],
        );
        rod(
          n,
          bone,
          [dir * 0.124, 0, 0.546],
          [dir * 0.027, 0, 0.716],
          0.056,
          0.002,
          5,
        );
        for (let j = 0; j < 3; j++)
          rod(
            n,
            bone,
            [dir * 0.116, 0, 0.314 + j * 0.073],
            [dir * 0.025, 0, 0.349 + j * 0.073],
            0.047,
            0.002,
            5,
          );
      }
    } else if (muck) {
      rock(tip, 0x765837, [0, 0, 0.04], [0.168, 0.162, 0.274], [0, 0, 0], true);
      for (let j = 0; j < 9; j++) {
        const a = j * 2.399;
        rod(
          tip,
          bone,
          [0.116 * sin(a), 0.115 * cos(a), 0.026 * j - 0.084],
          [0.272 * sin(a), 0.272 * cos(a), 0.031 * j + 0.021],
          0.067,
          0.002,
          5,
        );
      }
      rod(tip, 0xffe291, [0, 0, 0.182], [0, 0, 0.443], 0.117, 0.001, 5);
    } else {
      const c = fish ? light : 0xe8a062;
      rock(tip, c, [0, 0, 0.014], [0.061, 0.061, 0.093]);
      rod(
        tip,
        fish ? 0xf77a96 : bone,
        [0, 0, 0.04],
        [0, 0, 0.178],
        0.044,
        0.001,
        5,
      );
    }
    joint(tip, "Contact" + i, [0, 0, crab ? 0.716 : muck ? 0.443 : 0.178]);
    return { s, rank, links, tip, pincer };
  });
  finish();
  root.traverse((n) => {
    if (!(n instanceof T.Mesh)) return;
    const geometry = mergeVertices(n.geometry, 1e-5);
    const colors = geometry.getAttribute("color");
    geometry.setAttribute(
      "color",
      new T.Uint8BufferAttribute(
        Uint8Array.from(colors.array, (x: number) => Math.round(x * 255)),
        3,
        true,
      ),
    );
    n.geometry = geometry;
  });
  return {
    root,
    body,
    fish,
    crab,
    muck,
    stone,
    limbs,
    legs,
    stalk,
    jaw,
    tail,
    fins,
  };
}
export type Rig = ReturnType<typeof creature>;
async function build() {
  const manifest = [];
  for (const token of ABERRATIONS) {
    const rig = creature(token.id);
    const clips = animate(rig, token);
    const file = "public" + token.url;
    const bytes = await exportGlb(rig.root, clips, file);
    const sha256 = createHash("sha256")
      .update(readFileSync(file))
      .digest("hex");
    manifest.push({
      ...token,
      bytes,
      sha256,
      seconds: Object.fromEntries(clips.map((c) => [c.name, c.duration])),
    });
  }
  writeFileSync(
    "assets/monsters/aberracoes/manifest.json",
    JSON.stringify(manifest, null, 2) + "\n",
  );
}
void build();
