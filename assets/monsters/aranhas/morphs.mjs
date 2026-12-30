// Plate positions in abdomen-local space, before the per-species proportions.
export const morphs = {
  tiny: {
    colors: [0x123d40, 0x0b1c28, 0x23aa8a, 0x187970, 0xde923b, 0xffe4a0, 0x97f2be, 0x6ffff1],
    abdomen: [0.84, 0.94, 0.66],
    stance: 0.81,
    fang: 0.96,
    lift: 0.185,
    advance: 0.32,
    step: 0.157,
    walk: 0.78,
    cells: 1,
    footprint: "Miúdo ½ casa",
    height: 0.52,
  },
  huge: {
    colors: [0x273248, 0x151728, 0x667891, 0x48556d, 0xc54637, 0xffc58b, 0xff3a27, 0xff7126],
    abdomen: [1.14, 1, 1.02],
    stance: 0.97,
    fang: 1.24,
    lift: 0.135,
    advance: 0.265,
    step: 0.12,
    walk: 1.08,
    cells: 3,
    footprint: "Enorme 3×3",
    height: 2.15,
  },
  gargantuan: {
    colors: [0x39214f, 0x17122e, 0x8757b0, 0x634081, 0x93ced0, 0xf0dbff, 0x61ebb0, 0x68ff78],
    abdomen: [0.97, 1.06, 1.15],
    stance: 1,
    fang: 1.29,
    lift: 0.165,
    advance: 0.29,
    step: 0.13,
    walk: 1.18,
    cells: 4,
    footprint: "Imenso 4×4",
    height: 2.85,
  },
  colossal: {
    colors: [0x232033, 0x100f1c, 0x5c4459, 0x40364d, 0xb12930, 0xffdfb6, 0xff232f, 0xff4730],
    abdomen: [1.23, 1.17, 1.12],
    stance: 1.06,
    fang: 1.43,
    lift: 0.199,
    advance: 0.31,
    step: 0.125,
    walk: 1.32,
    cells: 6,
    footprint: "Colossal 6×6",
    height: 3.95,
  },
};

export function sculptMorph(size, { belly, core, ell, horn, bark, shadow, olive, moss, thorn, brass, web }) {
  belly.scale.set(...morphs[size].abdomen);
  // The widow's hourglass narrows at the waist and follows the curved shell.
  if (size === "colossal") {
    ell(belly, "Escudo negro", [0, 0.3, -0.26], [0.35, 0.249, 0.45], bark, 18, [0.13, 0, 0]);
    for (const dir of [-1, 1]) {
      for (let i = -4; i <= 4; i++) {
        const x = i * 0.042;
        horn(
          belly,
          "Ampulheta",
          [
            [0, 0.553, -0.26],
            [x * 0.47, 0.55 - 0.014 * (i / 4) ** 2 - dir * 0.014, -0.26 + dir * 0.102],
            [x, 0.52 - 0.041 * (i / 4) ** 2 - dir * 0.027, -0.26 + dir * 0.226],
          ],
          [0.029, 0.026, 0.027],
          web,
        );
      }
    }
  }
  for (const s of [-1, 1]) {
    if (size === "tiny") {
      // Short abdomen and two swept fans of sensory bristles.
      ell(belly, "Manto", [s * 0.108, 0.325, -0.29], [0.221, 0.196, 0.364], moss, 12, [0.13, 0, -s * 0.2]);
      for (let i = 0; i < 3; i++) {
        ell(
          belly,
          "Pinta",
          [s * (0.104 + i * 0.022), 0.515 - i * 0.009, -0.15 - i * 0.147],
          [0.055, 0.03, 0.067],
          web,
          9,
        );
        horn(
          core,
          "Cerda",
          [
            [s * 0.157, 0.091, 0.18],
            [s * (0.228 + i * 0.024), 0.187, 0.16 - i * 0.045],
            [s * (0.239 + i * 0.044), 0.277 - i * 0.032, 0.1 - i * 0.058],
          ],
          [0.038, 0.036, 0.002],
          i === 1 ? thorn : olive,
        );
      }
      ell(core, "Face", [s * 0.106, 0.091, 0.329], [0.127, 0.127, 0.094], shadow, 12);
    } else if (size === "huge") {
      // Broad slate scutes, vermilion fishbone and short copper spurs.
      for (let i = 0; i < 4; i++) {
        const z = -0.055 - 0.147 * i,
          y = 0.42 - 0.025 * (i - 1.5) ** 2;
        ell(belly, "Escama", [s * 0.152, y - 0.061, z], [0.207, 0.16, 0.162], i % 2 ? olive : bark, 10, [
          0.15,
          s * 0.31,
          -s * 0.41,
        ]);
        horn(
          belly,
          "Espinha",
          [
            [0, y + 0.116, z + 0.054],
            [s * 0.144, y + 0.097, z],
            [s * 0.285, y + 0.043, z - 0.072],
          ],
          [0.026, 0.048, 0.008],
          web,
        );
        horn(
          belly,
          "Esporão",
          [
            [s * 0.238, y - 0.088, z],
            [s * 0.347, y - 0.052, z - 0.042],
            [s * 0.416, y + 0.016, z - 0.089],
          ],
          [0.062, 0.04, 0.002],
          thorn,
        );
      }
    } else if (size === "gargantuan") {
      // Long amethyst carapace with twin upward sweeping serrated ridges.
      for (let i = 0; i < 4; i++) {
        const z = -0.025 - 0.147 * i,
          y = 0.378 - 0.026 * (i - 1.4) ** 2;
        horn(
          belly,
          "Lâmina",
          [
            [s * 0.118, y, z],
            [s * 0.179, y + 0.112, z - 0.04],
            [s * 0.246, y + 0.197, z - 0.143],
            [s * 0.262, y + 0.206, z - 0.244],
          ],
          [0.107, 0.093, 0.045, 0.001],
          i % 2 ? olive : moss,
          6,
        );
        horn(
          belly,
          "Filete",
          [
            [s * 0.113, y + 0.07, z + 0.044],
            [s * 0.151, y + 0.145, z + 0.012],
            [s * 0.234, y + 0.215, z - 0.13],
          ],
          [0.022, 0.029, 0.001],
          brass,
        );
        ell(belly, "Ocelos", [s * 0.306, y - 0.146, z - 0.073], [0.053, 0.066, 0.079], web, 8);
      }
      horn(
        core,
        "Crista",
        [
          [s * 0.148, 0.12, 0.159],
          [s * 0.178, 0.299, 0.101],
          [s * 0.151, 0.398, -0.047],
        ],
        [0.071, 0.041, 0.001],
        moss,
      );
    } else {
      for (let i = 0; i < 3; i++) {
        const z = -0.063 - i * 0.191;
        ell(belly, "Couraça", [s * 0.286, 0.263, z], [0.106, 0.142, 0.184], olive, 10, [
          0.18,
          s * 0.3,
          s * 0.37,
        ]);
        horn(
          belly,
          "Lança",
          [
            [s * 0.254, 0.274, z],
            [s * 0.379, 0.389, z - 0.062],
            [s * 0.455, 0.484, z - 0.174],
            [s * 0.47, 0.498, z - 0.257],
          ],
          [0.098, 0.068, 0.036, 0.002],
          i === 1 ? brass : thorn,
        );
      }
      horn(
        core,
        "Defesa",
        [
          [s * 0.181, 0.112, 0.172],
          [s * 0.321, 0.173, 0.088],
          [s * 0.401, 0.227, -0.115],
        ],
        [0.103, 0.062, 0.003],
        brass,
      );
    }
  }
}
