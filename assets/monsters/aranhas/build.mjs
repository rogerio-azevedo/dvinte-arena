import { readFile, writeFile } from "node:fs/promises";
import { buildSpider } from "../batch5/scripts/build-predadora-da-floresta.mjs";
const models = [];
for (const [id, label, large, monsterIds] of [
  ["aranha-gigante", "Aranha Gigante", false, ["monstrous-spider-medium"]],
  ["predadora-da-floresta", "Predadora da Floresta", true, ["monstrous-spider-large"]],
  ["tecela-das-raizes", "Tecelã das Raízes", true, []],
  ["monstrous-spider-small", "Aranha monstruosa pequena", false, ["monstrous-spider-small"]],
]) {
  const { meta, verts } = await buildSpider({
    id,
    label,
    large,
    monsterIds,
    cue: large ? 546 : id === "monstrous-spider-small" ? 430 : 460,
    targetHeight: large ? 0.985 : id === "monstrous-spider-small" ? 0.46 : 0.4797,
  });
  const file = "public/minis/tokens/monsters/" + id + ".glb";
  console.log(id, meta.bytes, meta.maxSpan);
  await writeFile(file, verts);
  models.push({ ...meta, file });
}
const json = (m) => JSON.stringify(m, null, 2) + "\n";
await writeFile("assets/monsters/aranhas/manifest.json", json(models));
await writeFile("assets/monsters/batch5/predadora-manifest.json", json(models[1]));
const sums = "assets/monsters/batch5/SHA256SUMS";
await writeFile(
  sums,
  (await readFile(sums, "utf8")).replace(/^\w+(?=  .*predadora-da-floresta.glb)/m, models[1].sha256),
);

const lot = "assets/monsters/lote36/manifest.json";
const entries = JSON.parse(await readFile(lot, "utf8"));
const small = models.find((m) => m.id === "monstrous-spider-small");
Object.assign(
  entries.find((m) => m.id === small.id),
  { bytes: small.bytes, sha256: small.sha256, clips: small.clips.map(([name, duration]) => ({ name, duration })) },
);
await writeFile(lot, json(entries));
