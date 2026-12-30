import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { buildLote09Model } from "../lote09/build";
import { buildLote10Model } from "../lote10/build";
import { exportGlb } from "../../../scripts/tokens/export";

async function main() {
  for (const [lot, build, ids] of [
    ["09", buildLote09Model, ["frost-worm"]],
    ["10", buildLote10Model, ["purple-worm", "remorhaz"]],
  ] as const) {
    const path = "assets/monsters/lote" + lot + "/manifest.json";
    const entries = JSON.parse(readFileSync(path, "utf8"));
    for (const id of ids) {
      const entry = entries.find((m: { id: string }) => m.id === id);
      const { root, clips } = build(id);
      const file = "public" + entry.url;
      entry.bytes = await exportGlb(root, clips, file);
      entry.sha256 = createHash("sha256").update(readFileSync(file)).digest("hex");
      entry.clips = clips.map((c) => ({ name: c.name, duration: +c.duration.toFixed(3) }));
      console.log(id, entry.bytes);
    }
    writeFileSync(path, JSON.stringify(entries, null, 2) + "\n");
  }
}
void main();
