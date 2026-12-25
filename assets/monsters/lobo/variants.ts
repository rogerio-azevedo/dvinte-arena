import type { Group } from "three";
import { sculpt, type Point } from "../forja/sculpt";
export type Brush = ReturnType<typeof sculpt>;
// Guard hairs, saddle, undercoat, flanks, bib, eyes
export const coats = {
  gray: [0x526781, 0x26344c, 0x36465f, 0x8ea5b8, 0xd5e2e4, 0xffb628],
  alpha: [0xc4d1d8, 0x61748b, 0x95aaba, 0xe9ece7, 0xfff6e4, 0xffac21],
  dire: [0x3e3540, 0x171423, 0x27212b, 0x715954, 0xa88d76, 0xff6922],
  frost: [0xb5daf1, 0x3476ad, 0x7daddb, 0xd6f4ff, 0xf6fcff, 0x24ffff],
  lycan: [0x45434a, 0x201924, 0x302734, 0x746364, 0xbaa18a, 0xff9939],
  lord: [0x362c53, 0x140f26, 0x211932, 0x5d5076, 0x897c9c, 0xff4761],
} as const;
export type Form = keyof typeof coats | "skeleton";

export function mantle(
  form: keyof typeof coats,
  { rod, rock, lit }: Brush,
  body: Group,
  neck: Group,
  head: Group,
) {
  const [coat, guard, shade, flank, bib] = coats[form];
  const dire = form === "dire" || form === "lord";
  const lord = form === "lord";
  const frost = form === "frost";
  const alpha = form === "alpha";
  const lycan = form === "lycan";
  if (dire || alpha) {
    oval(body, shade, [0, 0.11, 0.156], [0.263, 0.215, 0.322]);
    oval(neck, guard, [0, 0.088, -0.012], [0.29, 0.26, 0.285]);
  }
  function oval(n: Group, c: number, p: Point, r: Point) {
    rock(n, c, p, r, [0, 0, 0], true);
  }
  for (const s of [-1, 1]) {
    if (dire || alpha || frost) {
      for (let i = 0; i < 5; i++) {
        const y = 0.218 - i * 0.081;
        const width = lord ? 0.33 : alpha ? 0.35 : frost ? 0.307 : 0.334;
        rod(
          neck,
          [guard, shade, coat, flank, bib][i],
          [s * 0.152, y - 0.028, 0.049],
          [s * (width - 0.012 * Math.abs(i - 2)), y + (2 - i) * 0.065, -0.137],
          0.108,
          0.004,
          5,
        );
        if (alpha || lord)
          rod(
            neck,
            i % 2 ? bib : flank,
            [s * 0.157, y, 0.129],
            [s * (0.29 - 0.009 * i), y - 0.166, 0.078],
            0.087,
            0.003,
            5,
          );
      }
    }
    if (dire) {
      for (let i = 0; i < 6; i++) {
        const z = 0.216 - i * 0.107;
        rod(
          body,
          i % 2 ? shade : guard,
          [s * 0.084, 0.17, z],
          [s * 0.101, 0.432 - i * 0.042, z - 0.219],
          0.096,
          0.003,
          5,
        );
      }
      oval(body, coat, [s * 0.18, 0.053, 0.206], [0.128, 0.171, 0.171]);
      rod(
        head,
        0xfce0a5,
        [s * 0.087, -0.046, 0.255],
        [s * 0.094, lord ? -0.233 : -0.185, 0.21],
        0.033,
        0.003,
        6,
      );
      rod(
        head,
        flank,
        [s * 0.138, 0.021, 0.078],
        [s * 0.283, -0.155, -0.013],
        0.078,
        0.003,
        5,
      );
    }
    if (alpha) {
      for (let i = 0; i < 4; i++)
        rod(
          neck,
          i % 2 ? flank : bib,
          [s * 0.06, 0.201 - i * 0.024, -0.036 - i * 0.055],
          [s * 0.126, 0.371 - i * 0.04, -0.165 - i * 0.062],
          0.084,
          0.002,
          6,
        );
      rod(
        neck,
        bib,
        [s * 0.08, 0.015, 0.17],
        [s * 0.091, -0.304, 0.147],
        0.094,
        0.005,
        5,
      );
    }
    if (frost) {
      // Faceted ice grows back from the shoulder, with a pale crown on each crystal.
      for (let i = 0; i < 5; i++) {
        const a: Point = [s * (0.064 + 0.035 * i), 0.196 - 0.04 * i, -0.012],
          b: Point = [s * (0.096 + 0.052 * i), 0.333 - 0.061 * i, -0.162],
          c: Point = [s * (0.11 + 0.062 * i), 0.402 - 0.072 * i, -0.245];
        rod(neck, i % 2 ? 0x3188cd : 0x51cbe4, a, b, 0.063, 0.043, 5);
        rod(neck, 0xadffff, b, c, 0.043, 0.001, 5);
      }
      for (let i = 0; i < 3; i++)
        rod(
          neck,
          i % 2 ? 0xb5f6ff : 0x66bfe6,
          [s * (0.051 + 0.049 * i), -0.069, 0.2],
          [s * (0.06 + 0.059 * i), -0.315 + i * 0.037, 0.16],
          0.044,
          0.002,
          5,
        );
    }
    if (lycan || lord) {
      const mark = lord ? lit(0xff416a) : 0xb66551;
      for (let i = 0; i < 3; i++) {
        const x = 0.055 + 0.033 * i;
        rod(
          head,
          mark,
          [s * x, 0.161 - 0.012 * i, 0.137],
          [s * (x + 0.035), 0.105 - 0.012 * i, 0.189 - i * 0.014],
          0.009,
          0.004,
          5,
        );
      }
      if (lord) {
        for (let i = 0; i < 3; i++) {
          const a: Point = [
            s * (0.039 + i * 0.055),
            -0.064 + i * 0.048,
            0.255 - i * 0.018,
          ];
          const b: Point = [
            s * (0.074 + i * 0.055),
            -0.127 + i * 0.046,
            0.249 - i * 0.018,
          ];
          const c: Point = [
            s * (0.095 + i * 0.056),
            -0.111 + i * 0.048,
            0.24 - i * 0.019,
          ];
          rod(neck, mark, a, b, 0.012, 0.008, 5);
          rod(neck, mark, b, c, 0.008, 0.003, 5);
        }
        rod(
          head,
          mark,
          [0, 0.18, 0.125],
          [s * 0.047, 0.141, 0.168],
          0.013,
          0.004,
          5,
        );
      } else {
        for (let i = 0; i < 4; i++)
          rod(
            body,
            i % 2 ? guard : shade,
            [s * 0.054, 0.149, 0.124 - i * 0.09],
            [s * 0.073, 0.302 - i * 0.019, -0.02 - i * 0.09],
            0.079,
            0.003,
            5,
          );
        for (let i = 0; i < 3; i++)
          rod(
            body,
            mark,
            [s * 0.22, 0.089, 0.136 + i * 0.039],
            [s * 0.223, 0.008, 0.185 + i * 0.039],
            0.012,
            0.003,
            5,
          );
        rod(
          head,
          shade,
          [s * 0.148, 0.016, 0.069],
          [s * 0.238, -0.184, 0.028],
          0.072,
          0.002,
          5,
        );
      }
    }
  }
}
