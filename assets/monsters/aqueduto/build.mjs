import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, copyFileSync } from "node:fs";
const batch = "assets/monsters/batch2/";
execFileSync(process.execPath, [batch + "scripts/build-batch2.mjs", "aqueduto"], { stdio: "inherit" });
const models = JSON.parse(readFileSync(batch + "batch2-manifest.json", "utf8")).models.filter(
  (m) => m.chapter === 9,
);
let sums = readFileSync(batch + "SHA256SUMS", "utf8");
for (const m of models) {
  const path = batch + m.file;
  m.url = "/minis/tokens/monsters/" + m.id + ".glb";
  m.sha256 = createHash("sha256").update(readFileSync(path)).digest("hex");
  copyFileSync(path, "public" + m.url);
  sums = sums
    .split("\n")
    .map((line) => (line.endsWith("  " + m.id + ".glb") ? m.sha256 + "  " + m.id + ".glb" : line))
    .join("\n");
}
writeFileSync(batch + "SHA256SUMS", sums);
writeFileSync("assets/monsters/aqueduto/manifest.json", JSON.stringify(models, null, 2) + "\n");
