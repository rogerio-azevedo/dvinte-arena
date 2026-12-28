import { gunzipSync } from "node:zlib";
import { z } from "zod";
import { rawLimit, wireLimit } from "@/lib/minis/personal";

const index = z.number().int().nonnegative();
const doc = z.object({
  asset: z.object({ version: z.literal("2.0") }),
  buffers: z.array(z.object({ byteLength: index })).length(1),
  bufferViews: z
    .array(
      z.object({
        buffer: z.literal(0),
        byteOffset: index.default(0),
        byteLength: index,
        byteStride: index.max(252).optional(),
      }),
    )
    .max(6000),
  accessors: z
    .array(
      z.object({
        bufferView: index,
        byteOffset: index.default(0),
        componentType: index,
        count: index.positive(),
        type: z.string(),
        sparse: z.never().optional(),
      }),
    )
    .max(6000),
  images: z
    .array(
      z.object({
        mimeType: z.enum(["image/png", "image/jpeg"]),
        bufferView: index,
      }),
    )
    .max(24)
    .default([]),
  textures: z
    .array(z.object({ source: index }))
    .max(32)
    .default([]),
  nodes: z
    .array(
      z.object({
        children: z.array(index).default([]),
        mesh: index.optional(),
        skin: index.optional(),
      }),
    )
    .min(1)
    .max(512),
  skins: z
    .array(z.object({ joints: z.array(index).max(256) }))
    .max(64)
    .default([]),
  scenes: z.array(z.object({ nodes: z.array(index) })).length(1),
  scene: z.literal(0).optional(),
  meshes: z
    .array(
      z.object({
        primitives: z
          .array(
            z.object({
              attributes: z.object({ POSITION: index }),
              indices: index.optional(),
              mode: z.literal(4).optional(),
              targets: z.never().optional(),
            }),
          )
          .min(1),
      }),
    )
    .min(1)
    .max(256),
  animations: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(80),
        channels: z
          .array(
            z.object({
              sampler: index,
              target: z.object({
                node: index,
                path: z.enum(["translation", "rotation", "scale"]),
              }),
            }),
          )
          .max(1024),
        samplers: z.array(z.object({ input: index, output: index })).max(1024),
      }),
    )
    .max(40)
    .default([]),
});

function check(ok: unknown): asserts ok {
  if (!ok) throw new Error("GLB inválido ou fora dos limites.");
}

function dimensions(b: Buffer, png: boolean) {
  if (png) {
    check(
      b.readBigUInt64BE() === BigInt("0x89504e470d0a1a0a") &&
        b.toString("ascii", 12, 16) === "IHDR",
    );
    return [b.readUInt32BE(16), b.readUInt32BE(20)];
  }
  check(b.readUInt16BE() === 0xffd8);
  for (let p = 2; p + 9 < b.length; ) {
    check(b[p] === 255);
    if ([192, 193, 194].includes(b[p + 1]))
      return [b.readUInt16BE(p + 5), b.readUInt16BE(p + 7)];
    const size = b.readUInt16BE(p + 2);
    check(size >= 2);
    p += size + 2;
  }
  throw new Error("JPEG inválido");
}

// Only self-contained GLB 2 with a single, bounded scene tree. Never resolve a user URL.
export function inspectToken(compressed: Buffer) {
  check(compressed.length <= wireLimit);
  const b = gunzipSync(compressed, { maxOutputLength: rawLimit });
  check(
    b.readUInt32LE() === 0x46546c67 &&
      b.readUInt32LE(4) === 2 &&
      b.readUInt32LE(8) === b.length,
  );
  const end = 20 + b.readUInt32LE(12);
  check(
    end <= 2_000_020 &&
      end % 4 === 0 &&
      b.readUInt32LE(16) === 0x4e4f534a &&
      b.readUInt32LE(end + 4) === 0x004e4942,
  );
  const bin = b.subarray(end + 8);
  check(bin.length === b.readUInt32LE(end));
  const raw = JSON.parse(b.toString("utf8", 20, end), (key, value) => {
    check(
      !["uri", "extensions", "__proto__", "constructor", "prototype"].includes(
        key,
      ),
    );
    check(typeof value !== "number" || Number.isFinite(value));
    return value;
  });
  const g = doc.parse(raw);
  check(
    bin.length - g.buffers[0].byteLength >= 0 &&
      bin.length - g.buffers[0].byteLength < 4,
  );
  for (const v of g.bufferViews)
    check(v.byteOffset + v.byteLength <= bin.length);
  const sizes: Record<number, number> = {
    5120: 1,
    5121: 1,
    5122: 2,
    5123: 2,
    5125: 4,
    5126: 4,
  };
  const widths: Record<string, number> = {
    SCALAR: 1,
    VEC2: 2,
    VEC3: 3,
    VEC4: 4,
    MAT4: 16,
  };
  let elements = 0;
  for (const a of g.accessors) {
    const v = g.bufferViews[a.bufferView],
      width = sizes[a.componentType] * widths[a.type];
    const stride = v.byteStride ?? width;
    check(
      width > 0 &&
        stride >= width &&
        a.byteOffset + (a.count - 1) * stride + width <= v.byteLength,
    );
    elements += a.count;
  }
  check(elements <= 2_000_000);
  let pixels = 0;
  const dims = g.images.map((image) => {
    const v = g.bufferViews[image.bufferView];
    const [w, h] = dimensions(
      bin.subarray(v.byteOffset, v.byteOffset + v.byteLength),
      image.mimeType === "image/png",
    );
    check(w > 0 && h > 0 && w <= 4096 && h <= 4096);
    return w * h;
  });
  for (const t of g.textures) pixels += dims[t.source];
  check(pixels <= 24_000_000);
  let vertices = 0,
    indices = 0,
    draws = 0;
  const seen = new Set<number>();
  function visit(id: number, depth: number) {
    check(!seen.has(id) && depth < 64);
    seen.add(id);
    const n = g.nodes[id];
    if (n.skin !== undefined)
      check(g.skins[n.skin].joints.every((j) => g.nodes[j]));
    if (n.mesh !== undefined)
      for (const p of g.meshes[n.mesh].primitives) {
        const count = g.accessors[p.attributes.POSITION].count;
        vertices += count;
        indices +=
          p.indices === undefined ? count : g.accessors[p.indices].count;
        check(++draws <= 320 && vertices <= 200000 && indices <= 900000);
      }
    for (const child of n.children) visit(child, depth + 1);
  }
  for (const id of g.scenes[0].nodes) visit(id, 0);
  check(vertices && seen.size === g.nodes.length);
  let keys = 0;
  for (const a of g.animations)
    for (const c of a.channels) {
      const s = a.samplers[c.sampler];
      check(
        g.nodes[c.target.node] && g.accessors[s.input] && g.accessors[s.output],
      );
      keys += g.accessors[s.output].count;
    }
  check(keys <= 700000);
  return g.animations.map((a) => a.name);
}
