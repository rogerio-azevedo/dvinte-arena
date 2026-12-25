import { copyFileSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { CAMPAIGN_MONSTER_TOKENS } from "../../../lib/minis/monster-tokens";
import { exportGlb } from "../../../scripts/tokens/export";
import { buildWolf } from "./rig";
import type { Form } from "./variants";

const family: Record<Form, [string, number?]> = {
  gray: ["lobo-cinzento"],
  alpha: ["lobo-alfa"],
  dire: ["lobo-atroz"],
  frost: ["winter-wolf", 11],
  lycan: ["werewolf-wolf-form", 12],
  skeleton: ["wolf-skeleton", 19],
  lord: ["werewolf-lord-dire-wolf-form"],
};
async function build() {
  for (const form of Object.keys(family) as Form[]) {
    const [id, batch] = family[form];
    const token = CAMPAIGN_MONSTER_TOKENS.find((t) => t.id === id)!;
    const { root, clips } = buildWolf(form, token.impactCueMs!);
    const path = "public" + token.url;
    const bytes = await exportGlb(root, clips, path);
    if (form === "gray") copyFileSync(path, "assets/monsters/lobo.glb");
    const sha256 = createHash("sha256")
      .update(readFileSync(path))
      .digest("hex");
    if (batch) {
      const file = `assets/monsters/lote${batch}/manifest.json`;
      const entries = JSON.parse(readFileSync(file, "utf8"));
      const entry = entries.find((e: { id: string }) => e.id === id);
      Object.assign(entry, {
        bytes,
        sha256,
        clips: clips.map((c) => ({
          name: c.name,
          duration: Number(c.duration.toFixed(3)),
        })),
      });
      writeFileSync(file, JSON.stringify(entries, null, 2) + "\n");
    }
    if (form === "dire") {
      const sums = "assets/monsters/batch5/SHA256SUMS";
      writeFileSync(
        sums,
        readFileSync(sums, "utf8")
          .split("\n")
          .map((line) =>
            line.endsWith("  " + path) ? sha256 + "  " + path : line,
          )
          .join("\n"),
      );
    }
    console.log(id, bytes);
  }
}
void build();
