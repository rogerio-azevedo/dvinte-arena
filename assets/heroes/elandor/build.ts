import * as T from "three";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { ELANDOR } from "../../../lib/minis/elandor";
import { exportGlb } from "../../../scripts/tokens/export";
import { model } from "./model";
import { animate } from "./motion";
async function build() {
  const manifest = [];
  for (const hero of ELANDOR) {
    const rig = model(hero),
      clips = animate(rig);
    const file = "public/minis/tokens/heroes/" + hero.id + ".glb";
    const bytes = await exportGlb(rig.root, clips, file);
    const sha256 = createHash("sha256").update(readFileSync(file)).digest("hex");
    const size = new T.Box3().setFromObject(rig.root, true).getSize(new T.Vector3());
    const height = 0.9 * hero.scale;
    manifest.push({
      ...hero,
      file,
      bytes,
      sha256,
      height,
      width: (height * size.x) / size.y,
      depth: (height * size.z) / size.y,
      clips: Object.fromEntries(clips.map((c) => [c.name, c.duration])),
    });
  }
  writeFileSync("assets/heroes/elandor/manifest.json", JSON.stringify(manifest, null, 2) + "\n");
}
void build();
