import { resolveMonsterToken } from "../../../lib/minis/kaykit";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { exportGlb } from "../../../scripts/tokens/export";
import { buildColony } from "./swarm";

async function main() {
  for (const [lot, id] of [
    ["04", "bat-swarm"],
    ["06", "rat-swarm"],
    ["09", "hellwasp-swarm"],
    ["16", "locust-swarm"],
    ["17", "spider-swarm"],
    ["46", "ruin-swarm"],
  ] as const) {
    const path = "assets/monsters/lote" + lot + "/manifest.json";
    const list = JSON.parse(readFileSync(path, "utf8"));
    const entry = list.find((e: { id: string }) => e.id === id);
    const { root, clips } = buildColony(id, resolveMonsterToken(id)!.impactCueMs!);
    const file = "public" + entry.url;
    entry.bytes = await exportGlb(root, clips, file);
    entry.sha256 = createHash("sha256").update(readFileSync(file)).digest("hex");
    if (lot === "04") entry.seconds = Object.fromEntries(clips.map((c) => [c.name, c.duration]));
    else entry.clips = clips.map((c) => ({ name: c.name, duration: +c.duration.toFixed(3) }));
    writeFileSync(path, JSON.stringify(list, null, 2) + "\n");
    console.log(id, entry.bytes);
  }
}
void main();
