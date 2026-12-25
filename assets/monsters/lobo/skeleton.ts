import type { WolfRig } from "./rig";
import type { Brush } from "./variants";
import type { Point } from "../forja/sculpt";

export function skeleton(
  { body, neck, head, jaw, tail, legs }: WolfRig,
  { rod, rock, box, lit }: Brush,
) {
  const bone = 0xe7d6af,
    shade = 0xaf916f,
    ivory = 0xfff0c9,
    ink = 0x1b1623,
    eye = lit(0x55ff9e);
  rod(body, shade, [0, 0.115, -0.428], [0, 0.123, 0.32], 0.047, 0.051, 7);
  for (let i = 0; i < 10; i++) {
    const z = 0.29 - i * 0.073;
    rock(body, bone, [0, 0.125, z], [0.075, 0.067, 0.055]);
    rod(
      body,
      shade,
      [0, 0.132, z],
      [0, 0.224 - 0.004 * i, z - 0.039],
      0.03,
      0.001,
      5,
    );
  }
  rod(body, shade, [0, -0.135, 0.047], [0, -0.127, 0.302], 0.026, 0.04);
  rod(neck, bone, [0, 0.041, -0.04], [0, 0.23, 0.215], 0.067, 0.048, 7);
  for (let i = 0; i < 4; i++)
    rock(neck, bone, [0, 0.074 + i * 0.042, i * 0.056], [0.099, 0.083, 0.067]);
  rock(head, bone, [0, 0.038, 0], [0.191, 0.166, 0.188], [0, 0, 0], true);
  box(head, bone, [0, 0.032, 0.192], [0.157, 0.101, 0.228], [0.158, 0, 0]);
  rock(head, ink, [0, 0.004, 0.302], [0.052, 0.039, 0.023]);
  for (const s of [-1, 1]) {
    // Seven pairs of bowed ribs with open gaps between them.
    for (let i = 0; i < 7; i++) {
      const z = 0.297 - i * 0.056,
        w = 0.178 - 0.006 * Math.abs(2 - i);
      const arc: Point[] = [
        [s * 0.021, 0.135, z],
        [s * w * 0.78, 0.103, z - 0.018],
        [s * w, 0.008, z - 0.017],
        [s * w * 0.76, -0.096 + i * 0.005, z],
        [s * 0.015, -0.139 + i * 0.003, z + 0.048],
      ];
      for (let j = 1; j < arc.length; j++)
        rod(body, bone, arc[j - 1], arc[j], 0.017, 0.016, 6);
    }
    rock(body, bone, [s * 0.082, 0.017, -0.319], [0.111, 0.129, 0.141]);
    rod(
      body,
      bone,
      [s * 0.152, 0.13, 0.135],
      [s * 0.14, -0.007, 0.258],
      0.065,
      0.046,
      6,
    );
    rock(
      head,
      ink,
      [s * 0.113, 0.044, 0.118],
      [0.076, 0.068, 0.069],
      [0, 0, 0],
      true,
    );
    rock(
      head,
      eye,
      [s * 0.134, 0.044, 0.165],
      [0.035, 0.028, 0.031],
      [0, 0, 0],
      true,
    );
    rod(
      head,
      ivory,
      [s * 0.047, 0.091, 0.152],
      [s * 0.189, 0.123, 0.072],
      0.026,
      0.034,
      6,
    );
    rod(
      head,
      bone,
      [s * 0.196, 0.017, 0.051],
      [s * 0.073, -0.019, 0.22],
      0.035,
      0.022,
      5,
    );
    rod(
      jaw,
      bone,
      [s * 0.103, 0.052, -0.057],
      [s * 0.059, -0.049, 0.191],
      0.034,
      0.021,
      6,
    );
    for (let i = 0; i < 6; i++) {
      const z = 0.118 + i * 0.032;
      rod(
        head,
        ivory,
        [s * 0.068, -0.009, z],
        [s * 0.074, i === 4 ? -0.124 : -0.057, z - 0.012],
        0.017,
        0.001,
        5,
      );
      rod(
        jaw,
        ivory,
        [s * 0.065, -0.045, z - 0.087],
        [s * 0.061, 0.005, z - 0.082],
        0.013,
        0.001,
        5,
      );
    }
  }
  rod(jaw, bone, [-0.064, -0.047, 0.186], [0.064, -0.047, 0.186], 0.021);
  for (const [i, n] of tail.entries()) {
    rod(
      n,
      shade,
      [0, 0, 0],
      [0, 0, -0.176],
      0.031 - i * 0.004,
      0.024 - i * 0.004,
      6,
    );
    for (const z of [0, -0.084])
      rock(n, bone, [0, 0, z], [0.053 - i * 0.008, 0.051 - i * 0.007, 0.042]);
  }
  for (const { hip, knee, ankle, paw } of legs) {
    for (const n of [hip, knee, ankle]) {
      const r = n === ankle ? 0.023 : 0.032;
      rod(n, bone, [0, 0, 0], [0, 1, 0], r, r * 0.87, 6);
      for (const y of [0, 1])
        rock(n, bone, [0, y, 0], [r * 1.54, 0.148, r * 1.48]);
    }
    for (let i = -1; i <= 1; i++) {
      rod(
        paw,
        bone,
        [i * 0.019, 0.054, 0],
        [i * 0.044, 0.028, 0.102],
        0.024,
        0.019,
        6,
      );
      rod(
        paw,
        ivory,
        [i * 0.044, 0.028, 0.097],
        [i * 0.052, 0.001, 0.171],
        0.02,
        0.002,
        5,
      );
    }
  }
}
