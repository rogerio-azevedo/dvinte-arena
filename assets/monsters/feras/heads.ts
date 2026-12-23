import type * as T from "three";
import { joint, type sculpt } from "../forja/sculpt";

export function sculptHead(
  brush: ReturnType<typeof sculpt>,
  n: T.Group,
  jaw: T.Group,
  kind: string,
) {
  const { rock, rod, curl, lit } = brush;
  const bone = 0xffe8b7,
    ink = 0x20182b,
    mouth = 0x551a2c;
  const lion = kind === "lion",
    goat = kind === "goat",
    hydra = kind === "five-headed-hydra",
    wyvern = kind === "wyvern",
    bulette = kind === "bulette";
  const skin = bulette
    ? 0x465c79
    : hydra
      ? 0x16927b
      : wyvern
        ? 0x5c3798
        : lion
          ? 0xe3922e
          : goat
            ? 0xeee2bc
            : 0xc12d26;
  const top = bulette
    ? 0x819fb5
    : hydra
      ? 0x60b76e
      : wyvern
        ? 0x9b54ce
        : lion
          ? 0xffc955
          : goat
            ? 0xfffaeb
            : 0xea5731;
  const horn = hydra ? 0xf18436 : wyvern ? 0x291d4b : 0x633b2b;
  const eye = lit(bulette ? 0xff6c17 : wyvern ? 0x95ff47 : 0xffd42c);
  const sizes = bulette
    ? [0.622, 0.306, 0.61]
    : hydra
      ? [0.195, 0.144, 0.275]
      : wyvern
        ? [0.241, 0.18, 0.355]
        : lion
          ? [0.265, 0.238, 0.221]
          : goat
            ? [0.159, 0.172, 0.17]
            : [0.177, 0.156, 0.243];
  const [w, h, d] = sizes;
  const tilt: [number, number, number] = [0.078, 0, 0];
  rock(n, skin, [0, 0.026, 0], [w, h, d * 0.901], tilt, true);
  rock(
    n,
    top,
    [0, h * 0.43, d * 0.285],
    [w * 0.832, h * 0.647, d * 0.76],
    tilt,
    true,
  );
  if (lion) {
    for (let i = 0; i < 13; i++) {
      const a = (i * 2 * Math.PI) / 13,
        x = Math.cos(a),
        y = Math.sin(a);
      rock(
        n,
        i % 2 ? 0x9d3720 : 0x7c2922,
        [x * 0.251, y * 0.26, -0.058],
        [0.162, 0.155, 0.172],
        [0, 0, a],
      );
      rod(
        n,
        0xa43915,
        [x * 0.228, y * 0.223, -0.04],
        [x * 0.433, y * 0.44 - 0.064, -0.101],
        0.101,
        0,
        5,
      );
    }
  }
  if (bulette) {
    rock(n, 0x223448, [0, 0.099, 0.24], [0.602, 0.232, 0.58], tilt, true);
    rock(n, skin, [0, 0.15, 0.26], [0.584, 0.237, 0.559], tilt, true);
    rod(n, top, [0, 0.29, -0.222], [0, 0.145, 0.813], 0.156, 0.03, 5);
  }
  jaw.position.set(0, -h * 0.36, d * 0.218);
  const width = w * (lion ? 0.589 : goat ? 0.691 : bulette ? 0.88 : 0.7);
  const reach = d * (bulette ? 0.99 : goat ? 0.84 : lion ? 0.954 : 1.16);
  rock(
    n,
    skin,
    [0, -h * 0.033, d * 0.692],
    [width, h * 0.56, reach * 0.638],
    tilt,
    true,
  );
  rock(
    n,
    mouth,
    [0, -h * 0.365, d * 0.729],
    [width * 0.898, h * 0.217, reach * 0.61],
  );
  rock(
    jaw,
    bulette ? 0x995039 : lion || goat ? bone : hydra ? 0xe2bf65 : 0xee9a64,
    [0, -h * 0.401, reach * 0.446],
    [width * 1.016, h * 0.492, reach * 0.623],
    [0, 0, 0],
    true,
  );
  rock(
    jaw,
    mouth,
    [0, -h * 0.141, reach * 0.51],
    [width * 0.87, h * 0.194, reach * 0.54],
  );
  rock(
    jaw,
    0xe84b5a,
    [0, -h * 0.103, reach * 0.54],
    [width * 0.51, h * 0.188, reach * 0.426],
  );
  if (bulette) {
    for (let j = -2; j <= 2; j++) {
      const z = 0.801 - 0.018 * Math.abs(j);
      rod(
        n,
        bone,
        [j * 0.098, -0.033, z],
        [j * 0.094, -0.241, z + 0.027],
        0.059,
        0.001,
        5,
      );
      rod(
        jaw,
        bone,
        [j * 0.089, -0.126, z - 0.173],
        [j * 0.089, 0.025, z - 0.159],
        0.038,
        0.001,
        5,
      );
    }
  }
  if (!wyvern)
    joint(n, n.name + "Contact", [0, -h * 0.418, d * 0.692 + reach * 0.58]);
  for (const s of [-1, 1]) {
    const eyeX = bulette ? 0.806 : lion ? 0.379 : 0.626;
    const eyeZ = bulette ? 0.594 : lion ? 0.755 : 0.565;
    rock(
      n,
      ink,
      [s * w * eyeX, 0.174 * h, d * eyeZ],
      [w * 0.244, h * 0.279, 0.058],
      [0, 0.414 * s, 0.18 * s],
    );
    rock(
      n,
      eye,
      [s * w * (eyeX + 0.02), 0.196 * h, d * eyeZ + 0.032],
      [w * 0.19, h * 0.17, 0.036],
      [0, 0.416 * s, 0.251 * s],
    );
    rock(
      n,
      ink,
      [s * w * (eyeX + 0.031), 0.19 * h, d * eyeZ + 0.058],
      [0.008, h * 0.157, 0.013],
    );
    rod(
      n,
      top,
      [s * w * (eyeX - 0.264), 0.257 * h, d * eyeZ + 0.069],
      [s * w * (eyeX + 0.278), 0.625 * h, d * eyeZ - 0.023],
      h * 0.119,
      h * 0.24,
      5,
    );
    if (!goat) {
      const count = bulette ? 6 : lion ? 1 : 3;
      for (let i = 0; i < count; i++) {
        const t = i / count,
          x = s * width * (0.487 + 0.394 * Math.sin(t * 2.6)),
          z = reach * (0.894 - 0.663 * t);
        const r = h * (i === 0 ? 0.213 : 0.136);
        rod(
          n,
          bone,
          [x, -0.244 * h, z + d * 0.218],
          [x * 0.921, -h * (i === 0 ? 0.951 : 0.724), z + d * 0.222],
          r,
          0.001,
          5,
        );
        if (!lion)
          rod(
            jaw,
            bone,
            [x, -0.26 * h, z - 0.074 * reach],
            [x * 1.037, h * (bulette ? 0.206 : 0.13), z - 0.048 * reach],
            r * 0.878,
            0.001,
            5,
          );
      }
    }
    if (goat) {
      curl(
        n,
        0x6b4938,
        [
          [s * 0.078, 0.106, -0.033],
          [s * 0.138, 0.333, -0.09],
          [s * 0.167, 0.339, -0.223],
          [s * 0.17, 0.245, -0.278],
        ],
        [0.068, 0.043, 0.028, 0.001],
      );
      rock(
        n,
        skin,
        [s * 0.179, 0.037, -0.04],
        [0.117, 0.057, 0.052],
        [0, 0, s * 0.349],
      );
      if (s === 1)
        rod(
          jaw,
          0xb59173,
          [0, -0.016, 0.056],
          [0, -0.208, 0.11],
          0.07,
          0.001,
          5,
        );
    } else if (lion) {
      rock(n, skin, [s * 0.209, 0.174, -0.022], [0.092, 0.093, 0.061]);
      rock(
        n,
        bone,
        [s * 0.076, -0.053, 0.175],
        [0.11, 0.081, 0.089],
        [0, 0, 0],
        true,
      );
    } else if (!bulette) {
      const crest = wyvern ? 0.432 : hydra ? 0.21 : 0.227;
      rod(
        n,
        horn,
        [s * w * 0.486, 0.077, -0.032],
        [s * w * 1.176, crest, -d * 1.26],
        0.069,
        0.003,
        6,
      );
      rod(
        n,
        bone,
        [s * w * 0.933, crest * 0.8, -d * 0.86],
        [s * w * 1.176, crest, -d * 1.26],
        0.024,
        0,
        6,
      );
      for (let j = 0; j < 3; j++) {
        const y = 0.08 - 0.055 * j;
        rod(
          n,
          hydra ? 0xe87533 : wyvern ? 0xd13c75 : 0xf79a34,
          [s * w * 0.676, y, 0],
          [s * w * (1.341 - 0.098 * j), y * 1.719, -d * 0.87],
          0.055,
          0.002,
          5,
        );
      }
      rock(
        n,
        ink,
        [s * width * 0.449, 0.019, reach * 1.04],
        [0.017, 0.014, 0.033],
        tilt,
      );
    }
  }
  if (lion || goat)
    rock(
      n,
      ink,
      [0, lion ? 0.006 : -0.011, d * 1.103],
      [w * 0.287, 0.05, 0.056],
    );
}
