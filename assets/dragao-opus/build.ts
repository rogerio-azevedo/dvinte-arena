import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import * as T from "three";
import { exportGlb } from "../../scripts/tokens/export";
import { createOpusClips } from "./animations";
import { createOpusDragon } from "./dragon";
import { palettePng } from "./palette";

const SOURCE = resolve("assets/dragao-opus/dragao-vermelho.glb");
const PUBLIC = resolve("public/minis/tokens/monsters/dragao-opus.glb");

function pad4(n: number) {
  return (n + 3) & ~3;
}

/** O exportador do Three não grava textura no Node. A paleta entra direto no GLB. */
function embedPalette(glb: Buffer, png: Buffer): Buffer {
  const jsonLen = glb.readUInt32LE(12);
  const json = JSON.parse(glb.subarray(20, 20 + jsonLen).toString("utf8")) as {
    buffers: { byteLength: number }[];
    bufferViews?: { buffer: number; byteOffset?: number; byteLength: number }[];
    images?: unknown[];
    samplers?: unknown[];
    textures?: unknown[];
    materials: { pbrMetallicRoughness?: { baseColorTexture?: { index: number } } }[];
  };
  const binStart = 20 + jsonLen;
  const binLen = glb.readUInt32LE(binStart);
  const bin = glb.subarray(binStart + 8, binStart + 8 + binLen);
  const imageOffset = pad4(bin.length);
  const nextBin = Buffer.alloc(pad4(imageOffset + png.length));
  bin.copy(nextBin);
  png.copy(nextBin, imageOffset);

  json.bufferViews ??= [];
  const view = json.bufferViews.length;
  json.bufferViews.push({ buffer: 0, byteOffset: imageOffset, byteLength: png.length });
  json.images = [{ mimeType: "image/png", bufferView: view }];
  json.samplers = [{ magFilter: 9728, minFilter: 9728, wrapS: 33071, wrapT: 33071 }];
  json.textures = [{ sampler: 0, source: 0 }];
  for (const material of json.materials) {
    material.pbrMetallicRoughness ??= {};
    material.pbrMetallicRoughness.baseColorTexture = { index: 0 };
  }
  json.buffers[0].byteLength = nextBin.length;

  let jsonBuf = Buffer.from(JSON.stringify(json));
  const jsonPad = pad4(jsonBuf.length) - jsonBuf.length;
  if (jsonPad) jsonBuf = Buffer.concat([jsonBuf, Buffer.alloc(jsonPad, 0x20)]);

  const out = Buffer.alloc(12 + 8 + jsonBuf.length + 8 + nextBin.length);
  out.writeUInt32LE(0x46546c67, 0);
  out.writeUInt32LE(2, 4);
  out.writeUInt32LE(out.length, 8);
  out.writeUInt32LE(jsonBuf.length, 12);
  out.writeUInt32LE(0x4e4f534a, 16);
  jsonBuf.copy(out, 20);
  const binHeader = 20 + jsonBuf.length;
  out.writeUInt32LE(nextBin.length, binHeader);
  out.writeUInt32LE(0x004e4942, binHeader + 4);
  nextBin.copy(out, binHeader + 8);
  return out;
}

async function build() {
  mkdirSync(resolve("assets/dragao-opus"), { recursive: true });
  mkdirSync(resolve("public/minis/tokens/monsters"), { recursive: true });
  const material = new T.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.72,
    metalness: 0.04,
    side: T.DoubleSide,
  });
  const dragon = createOpusDragon(material);
  const clips = await createOpusClips(dragon.root);
  dragon.root.updateMatrixWorld(true);
  const box = new T.Box3().setFromObject(dragon.root);
  const size = box.getSize(new T.Vector3());
  await exportGlb(dragon.root, clips, SOURCE);
  const packed = embedPalette(readFileSync(SOURCE), palettePng());
  writeFileSync(SOURCE, packed);
  copyFileSync(SOURCE, PUBLIC);
  console.log(
    `dragao-opus: ${(packed.length / 1024).toFixed(0)} KB | ${dragon.triangles} tris | ${clips.length} clipes | ` +
      `dim=(${size.x.toFixed(2)} × ${size.y.toFixed(2)} × ${size.z.toFixed(2)}) | minY=${box.min.y.toFixed(3)} | ` +
      `razao=${(Math.max(size.x, size.z) / size.y).toFixed(3)}`,
  );
}

build().catch((error) => {
  console.error(error);
  process.exit(1);
});
