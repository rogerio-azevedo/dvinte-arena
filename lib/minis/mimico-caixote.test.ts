import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "vitest";

test("ships the verified mimic GLB and the opaque original KayKit texture without external dependencies", () => {
  const url = "public/minis/tokens/monsters/mimico-caixote.glb";
  const root = "assets/monsters/mimico-caixote";
  const data = readFileSync(resolve(url));
  const source = readFileSync(resolve(root, "glbs/mimico-caixote.glb"));
  expect(data.equals(source)).toBe(true);
  const jsonLength = data.readUInt32LE(12);
  const doc = JSON.parse(data.subarray(20, 20 + jsonLength).toString("utf8"));
  expect(doc.buffers[0].uri).toBeUndefined();
  expect(doc.images[0].uri).toBeUndefined();
  expect(doc.images[0].mimeType).toBe("image/png");
  const view = doc.bufferViews[doc.images[0].bufferView];
  const start = jsonLength + 28 + view.byteOffset;
  const texture = data.subarray(start, start + view.byteLength);
  expect(texture.equals(readFileSync(resolve(root, "source/kaykit/hexagons_medieval.png")))).toBe(true);
  const shell = doc.materials.find((material: { name: string }) => material.name === "CrateKayKitTexture");
  expect(shell.alphaMode ?? "OPAQUE").toBe("OPAQUE");
  expect(shell.pbrMetallicRoughness.baseColorTexture.index).toBe(0);
  expect(doc.animations.map((clip: { name: string }) => clip.name)).toEqual([
    "Disguise", "Reveal", "Idle", "Walk", "Attack", "Hit", "Death",
  ]);
});
