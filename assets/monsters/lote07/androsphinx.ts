import * as T from "three";
import { joint, sculpt, type Point } from "../forja/sculpt";
import type { SphinxRig } from "./build";

export function buildAndrosphinx(): SphinxRig {
  const { rock, rod, plate, loop, box, lit, finish } = sculpt();
  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.59,
    body = joint(root, "Body", [0, bodyY, 0]),
    neck = joint(body, "Neck0", [0, 0.16, 0.39]),
    head = joint(neck, "Head", [0, 0.34, 0.22]),
    jaw = joint(head, "Jaw", [0, -0.077, 0.104]);
  const fur = 0xd89039,
    honey = 0xe9ab54,
    cream = 0xffda93,
    dark = 0x321927,
    mane = 0x77331e,
    flame = 0xb64d1d,
    gold = 0xffbf39,
    light = 0xffdf78,
    blue = 0x14305b,
    azure = 0x20689b,
    gem = 0x10c9bd,
    skin = 0xbc7147;
  const oval = (
    g: T.Group,
    c: number,
    p: Point,
    r: Point,
    rot: Point = [0, 0, 0],
  ) => rock(g, c, p, r, rot, true);
  const sides = [-1, 1] as const;
  oval(body, fur, [0, 0.015, 0], [0.32, 0.28, 0.73]);
  oval(body, honey, [0, 0.04, 0.32], [0.36, 0.345, 0.405]);
  oval(body, cream, [0, -0.11, 0.16], [0.265, 0.2, 0.48]);
  oval(body, fur, [0, 0.035, -0.44], [0.32, 0.28, 0.37]);
  oval(neck, mane, [0, 0.138, 0.02], [0.385, 0.39, 0.32]);
  oval(neck, 0x572223, [0, 0.12, 0.196], [0.35, 0.36, 0.246]);
  // Layered locks follow the neckline and break up the silhouette.
  for (const s of sides) {
    for (let i = 0; i < 5; i++) {
      const a = i * 0.48 - 0.67,
        x = 0.28 * Math.cos(a),
        y = 0.18 - 0.27 * Math.sin(a);
      rod(
        neck,
        i % 2 ? mane : 0x913819,
        [s * x, y, 0.09],
        [s * (x + 0.14), y - 0.135, -0.065],
        0.145,
        0.009,
        6,
      );
      rod(
        neck,
        i % 2 ? 0x9f411d : flame,
        [s * x * 0.85, y, 0.214],
        [s * (x + 0.085), y - 0.17, 0.15],
        0.111,
        0.008,
        6,
      );
    }
    oval(body, honey, [s * 0.23, 0, 0.334], [0.2, 0.28, 0.213]);
    oval(body, fur, [s * 0.207, 0.009, -0.445], [0.19, 0.28, 0.26]);
    // Pectoral
    for (let i = 0; i < 5; i++) {
      const a = i * 0.26;
      box(
        neck,
        i % 2 ? azure : gold,
        [
          s * 0.31 * Math.sin(a),
          0.07 - 0.295 * Math.cos(a),
          0.35 - 0.16 * (1 - Math.cos(a)),
        ],
        [0.078, 0.112, 0.042],
        [0, s * a * 0.6, s * a],
      );
    }
  }
  rock(neck, gold, [0, -0.212, 0.383], [0.112, 0.127, 0.056]);
  rock(neck, gem, [0, -0.21, 0.428], [0.066, 0.079, 0.033]);
  // Face, beard and solar diadem
  oval(head, blue, [0, 0.084, -0.046], [0.31, 0.305, 0.264]);
  oval(head, skin, [0, 0.056, 0.062], [0.216, 0.241, 0.198]);
  box(head, skin, [0, 0.005, 0.119], [0.335, 0.24, 0.2], [0, 0, 0], 0.073);
  oval(jaw, dark, [0, -0.01, 0.043], [0.168, 0.098, 0.116]);
  rod(jaw, dark, [0, -0.028, 0.082], [0, -0.228, 0.105], 0.101, 0.042, 7);
  for (const y of [0.12, 0.2])
    rod(
      jaw,
      gold,
      [0, -y, 0.099],
      [0, -y - 0.024, 0.1],
      0.101 - y * 0.236,
      0.099 - y * 0.236,
      7,
    );
  for (const s of sides) {
    oval(
      head,
      dark,
      [s * 0.093, 0.06, 0.23],
      [0.079, 0.044, 0.026],
      [0, s * 0.24, s * 0.19],
    );
    oval(
      head,
      lit(0xffdf79),
      [s * 0.089, 0.058, 0.252],
      [0.044, 0.02, 0.012],
      [0, s * 0.24, s * 0.19],
    );
    rod(
      head,
      dark,
      [s * 0.019, 0.089, 0.265],
      [s * 0.18, 0.135, 0.195],
      0.026,
      0.012,
      5,
    );
    rod(
      head,
      dark,
      [s * 0.154, -0.016, 0.176],
      [s * 0.08, -0.125, 0.18],
      0.043,
      0.062,
      6,
    );
    rod(
      head,
      dark,
      [0, -0.033, 0.248],
      [s * 0.112, -0.077, 0.216],
      0.024,
      0.027,
      6,
    );
    plate(
      head,
      blue,
      [0, 0, 0.026],
      [
        [0.151, 0.215],
        [0.275, 0.24],
        [0.347, 0.121],
        [0.275, -0.006],
        [0.323, -0.218],
        [0.207, -0.258],
        [0.176, -0.005],
      ].map(([x, y]) => [s * x, y]),
      0.097,
      [0, s * 0.08, 0],
    );
    for (let i = 0; i < 6; i++) {
      const y = 0.183 - i * 0.074;
      rod(
        head,
        i === 5 ? light : gold,
        [s * 0.189, y, 0.127],
        [s * (i < 2 ? 0.307 : 0.269 + 0.012 * (i - 2)), y + 0.028, 0.117],
        i === 5 ? 0.026 : 0.013,
        0.015,
        5,
      );
    }
    rod(
      head,
      gold,
      [0, 0.198, 0.242],
      [s * 0.276, 0.198, 0.118],
      0.041,
      0.035,
      7,
    );
    rod(
      head,
      azure,
      [0, 0.253, 0.177],
      [s * 0.236, 0.249, 0.093],
      0.042,
      0.047,
      7,
    );
  }
  rod(head, 0xcf8250, [0, 0.098, 0.23], [0, -0.007, 0.278], 0.021, 0.039, 5);
  rod(head, gold, [0, 0.227, 0.205], [0, 0.26, 0.035], 0.046, 0.065, 6);
  loop(head, light, [0, 0.295, 0.198], 0.093, 0.016);
  oval(head, 0xde641d, [0, 0.295, 0.193], [0.084, 0.084, 0.031]);
  rock(head, gem, [0, 0.193, 0.27], [0.058, 0.082, 0.032]);
  const wings: SphinxRig["wings"] = [],
    legs: SphinxRig["legs"] = [];
  for (const s of sides) {
    const suffix = s > 0 ? "L" : "R";
    const arm = joint(body, "Wing" + suffix, [s * 0.209, 0.203, 0.078]),
      fan = joint(arm, "Wing" + suffix + "Fan", [s * 0.53, 0.247, -0.139]);
    // The overlapping vanes taper at different lengths along each articulated fan.
    function feather(
      g: T.Group,
      c: number,
      x: number,
      y: number,
      z: number,
      dx: number,
      dy: number,
      w: number,
    ) {
      const len = Math.hypot(dx, dy);
      plate(
        g,
        c,
        [s * x, y, z],
        [
          [0, -w * 0.52],
          [len * 0.56, -w],
          [len * 0.84, -w * 0.57],
          [len, 0],
          [len * 0.68, w * 0.65],
          [len * 0.26, w],
          [0, w * 0.6],
        ].map(([a, b]) => [s * a, b]),
        0.027,
        [0, 0, s * Math.atan2(dy, dx)],
      );
    }
    for (let i = 0; i < 8; i++) {
      const a = 0.32 - i * 0.19,
        l = 0.876 - i * 0.038;
      feather(
        fan,
        [blue, 0x214674, 0x28578a][i % 3],
        0,
        0,
        -0.055 + i * 0.009,
        l * Math.cos(a),
        l * Math.sin(a),
        0.095,
      );
      feather(
        fan,
        i % 2 ? 0xffdf96 : 0xffedc1,
        0,
        0,
        0.041 + i * 0.009,
        l * 0.7 * Math.cos(a),
        l * 0.7 * Math.sin(a),
        0.082,
      );
      feather(
        fan,
        i % 2 ? gold : 0xe79728,
        0,
        0,
        0.123 + i * 0.008,
        l * 0.4 * Math.cos(a),
        l * 0.4 * Math.sin(a),
        0.061,
      );
    }
    for (let i = 0; i < 6; i++) {
      const k = i / 5;
      feather(
        arm,
        i % 2 ? cream : 0xffedc1,
        0.083 + i * 0.087,
        0.24 * k,
        0.018 - 0.132 * k,
        0.16,
        -0.387 - 0.127 * k,
        0.086,
      );
      feather(
        arm,
        i % 2 ? gold : honey,
        0.083 + i * 0.087,
        0.24 * k,
        0.077 - 0.132 * k,
        0.154,
        -0.223,
        0.075,
      );
    }
    rod(arm, gold, [0, 0, 0], [s * 0.53, 0.247, -0.139], 0.112, 0.089, 8);
    rod(arm, blue, [0, 0, 0.086], [s * 0.53, 0.247, -0.05], 0.049, 0.044, 6);
    oval(fan, gold, [0, 0, 0.15], [0.134, 0.136, 0.066]);
    oval(fan, blue, [0, 0, 0.19], [0.105, 0.105, 0.049]);
    rock(fan, gem, [0, 0, 0.241], [0.061, 0.085, 0.032]);
    wings.push({ side: s, arm, fan });
    for (const rear of [false, true]) {
      const id = (rear ? "B" : "F") + suffix;
      const upper = joint(root, "LegUpper" + id),
        lower = joint(root, "LegLower" + id),
        foot = joint(root, "Paw" + id);
      rod(upper, fur, [0, 0, 0], [0, 1, 0], rear ? 0.18 : 0.141, 0.102);
      oval(
        upper,
        fur,
        [0, 0.33, 0],
        [rear ? 0.19 : 0.149, 0.684, rear ? 0.189 : 0.155],
      );
      rod(lower, honey, [0, 0, 0], [0, 0.93, 0], 0.113, 0.084);
      oval(lower, honey, [0, 0.02, 0], [0.116, 0.32, 0.116]);
      if (!rear) {
        rod(lower, gold, [0, 0.36, 0], [0, 0.78, 0], 0.124, 0.114);
        rod(lower, blue, [0, 0.44, 0], [0, 0.7, 0], 0.126, 0.119);
      }
      oval(foot, honey, [0, 0.093, 0.038], [0.162, 0.106, 0.187]);
      for (let i = -1; i <= 1; i++) {
        const z = 0.16 - 0.028 * Math.abs(i);
        oval(foot, cream, [i * 0.091, 0.071, z], [0.067, 0.072, 0.095]);
        rod(
          foot,
          0xfff2ce,
          [i * 0.091, 0.074, z + 0.05],
          [i * 0.102, 0.016, z + 0.15],
          0.033,
          0.003,
          5,
        );
      }
      if (id === "FR") joint(foot, "Contact", [0, 0.016, 0.31]);
      legs.push({
        side: s,
        rear,
        hip: [s * 0.232, 0.002, rear ? -0.41 : 0.39],
        footRest: [s * 0.29, 0, rear ? -0.476 : 0.478],
        upper,
        lower,
        foot,
      });
    }
  }
  const tail: T.Group[] = [];
  const segments: Point[] = [
    [0, 0.075, -0.673],
    [0.046, -0.128, -0.242],
    [0.142, 0.082, -0.178],
    [0.091, 0.233, -0.072],
  ];
  let parent = body;
  for (let i = 0; i < segments.length; i++) {
    const seg = joint(parent, "Tail" + i, segments[i]);
    const end: Point = segments[i + 1] ?? [-0.022, 0.166, 0.025];
    rod(
      seg,
      i === 3 ? mane : fur,
      [0, 0, 0],
      end,
      0.05 - i * 0.004,
      i === 3 ? 0.077 : 0.046 - i * 0.004,
      7,
    );
    if (i === 3) rod(seg, mane, end, [-0.088, 0.297, 0.054], 0.077, 0.003, 7);
    tail.push(seg);
    parent = seg;
  }
  finish();
  return {
    id: "androsphinx",
    root,
    body,
    neck,
    head,
    jaw,
    tail,
    wings,
    legs,
    bodyY,
    collapseY: 0.18,
    collapseRoll: 0.12,
  };
}
