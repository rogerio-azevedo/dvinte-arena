import { deflateSync } from "node:zlib";

/** Blocos de cor da paleta, no mesmo esquema de degradê vertical dos kits KayKit. */
export const SWATCH = {
  scale: 0,
  scaleDark: 1,
  belly: 2,
  bellyLight: 3,
  horn: 4,
  hornDark: 5,
  membrane: 6,
  membraneDark: 7,
  eye: 8,
  pupil: 9,
  claw: 10,
  mouth: 11,
  tooth: 12,
  nostril: 13,
  spine: 14,
  highlight: 15,
} as const;

export type Swatch = (typeof SWATCH)[keyof typeof SWATCH];

const SIZE = 256;
const CELL = 64;

// Topo claro e base escura de cada bloco, em sRGB.
const RAMPS: Record<Swatch, [string, string]> = {
  [SWATCH.scale]: ["#f0603a", "#a81f22"],
  [SWATCH.scaleDark]: ["#b8302a", "#6d1420"],
  [SWATCH.belly]: ["#f6c46a", "#c8802f"],
  [SWATCH.bellyLight]: ["#ffe2a0", "#e0a44a"],
  [SWATCH.horn]: ["#fff1cf", "#c9a878"],
  [SWATCH.hornDark]: ["#d8b98a", "#8a6a45"],
  [SWATCH.membrane]: ["#c4403a", "#6e1a2c"],
  [SWATCH.membraneDark]: ["#8e2434", "#4a1022"],
  [SWATCH.eye]: ["#ffd24a", "#f08a12"],
  [SWATCH.pupil]: ["#2a1420", "#120810"],
  [SWATCH.claw]: ["#f4e6c8", "#a8906c"],
  [SWATCH.mouth]: ["#8e2a3a", "#4a1020"],
  [SWATCH.tooth]: ["#fffbea", "#d8c8a4"],
  [SWATCH.nostril]: ["#3a0e18", "#1c060c"],
  [SWATCH.spine]: ["#e8482e", "#8c1a22"],
  [SWATCH.highlight]: ["#ff8a5a", "#d8382a"],
};

function hex(color: string): [number, number, number] {
  const n = parseInt(color.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** UV no centro horizontal do bloco; `shade` 0 é o topo claro e 1 a base escura. */
export function swatchUv(swatch: Swatch, shade = 0.5): [number, number] {
  const col = swatch % 4;
  const row = Math.floor(swatch / 4);
  const u = (col * CELL + CELL / 2) / SIZE;
  // glTF: v cresce para baixo.
  const v = (row * CELL + 6 + shade * (CELL - 12)) / SIZE;
  return [u, v];
}

const CRC_TABLE = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

export function palettePng(): Buffer {
  const raw = Buffer.alloc((SIZE * 4 + 1) * SIZE);
  for (let y = 0; y < SIZE; y++) {
    const line = y * (SIZE * 4 + 1);
    raw[line] = 0;
    for (let x = 0; x < SIZE; x++) {
      const swatch = (Math.floor(y / CELL) * 4 + Math.floor(x / CELL)) as Swatch;
      const [top, bottom] = RAMPS[swatch] ?? RAMPS[SWATCH.scale];
      const t = (y % CELL) / (CELL - 1);
      const a = hex(top);
      const b = hex(bottom);
      const o = line + 1 + x * 4;
      for (let k = 0; k < 3; k++) raw[o + k] = Math.round(a[k] + (b[k] - a[k]) * t);
      raw[o + 3] = 255;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(SIZE, 0);
  ihdr.writeUInt32BE(SIZE, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}
