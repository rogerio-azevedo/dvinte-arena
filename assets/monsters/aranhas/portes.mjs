import { readFile, writeFile } from "node:fs/promises";
import { buildSpider } from "../batch5/scripts/build-predadora-da-floresta.mjs";
import { morphs } from "./morphs.mjs";
import { BESTIARIO_LOTE15_TOKENS } from "../../../lib/minis/bestiario-lote15.ts";
import { BESTIARIO_LOTE36_TOKENS } from "../../../lib/minis/bestiario-lote36.ts";
const json = (data) => JSON.stringify(data, null, 2) + "\n";
const models = [];
for (const lot of [36, 15]) {
  const file = "assets/monsters/lote" + lot + "/manifest.json";
  const entries = JSON.parse(await readFile(file, "utf8"));
  for (const item of entries) {
    const { id, size, targetHeight, url } = item;
    if (!morphs[size] || id !== "monstrous-spider-" + size) continue;
    const token = [...BESTIARIO_LOTE15_TOKENS, ...BESTIARIO_LOTE36_TOKENS].find((t) => t.id === id);
    if (!token || token.targetHeight !== targetHeight || token.url !== url || token.size !== size)
      throw Error(id);
    const cue = token.impactCueMs;
    const { meta, verts } = await buildSpider({
      id,
      label: token.label,
      large: size !== "tiny",
      monsterIds: [id],
      targetHeight,
      cue,
    });
    console.log(id, meta.bytes, meta.maxSpan);
    models.push({ ...meta, file: "public" + url });
    Object.assign(item, {
      bytes: meta.bytes,
      sha256: meta.sha256,
      clips: meta.clips.map(([name, duration]) => ({ name, duration })),
    });
    await writeFile("public" + url, verts);
  }
  await writeFile(file, json(entries));
}
await writeFile("assets/monsters/aranhas/portes.json", json(models));
