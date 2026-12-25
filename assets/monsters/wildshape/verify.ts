// Run from the repository root with tsx assets/monsters/wildshape/verify.ts.
import { strict as assert } from "node:assert";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { listEligibleTransformationForms } from "../../../lib/rules/transformation";
import { miniSpec } from "../../../lib/minis/manifest";

async function verify() {
  const dir = "docs/plans/wildshape/";
  const rows = readFileSync(dir + "audit.csv", "utf8").trim().split("\n").slice(1)
    .map(line => line.split(","));
  for (const druidLevel of [8, 20]) {
    const actor = { druidLevel, level: druidLevel === 8 ? 13 : 20, casterLevel: druidLevel };
    const ids = listEligibleTransformationForms(actor, "wild-shape").map(form => form.id);
    const expected = rows.filter(row => druidLevel === 20 || row[1] === "sim");
    assert.deepEqual(ids.sort(), expected.map(row => row[0]).sort());
    console.log("Druida", druidLevel, ids.length);
  }

  const loader = new GLTFLoader();
  for (const [id, , , , previous, sha, decision, preview] of rows) {
    const spec = miniSpec(id);
    assert(spec && spec.scale > 0, id);
    const data = readFileSync("public" + spec.url);
    assert.equal(createHash("sha256").update(data).digest("hex"), sha, id);
    assert.equal(sha === previous, decision === "preservar", id);
    assert.equal(data.toString("ascii", 0, 4), "glTF", id);
    assert.equal(data.readUInt32LE(8), data.length, id);
    const { scene, animations, parser } = await loader.parseAsync(Uint8Array.from(data).buffer, "");
    const names = animations.map(clip => clip.name);
    for (const name of ["Idle", "Walk", "Attack", "Hit", "Death"]) {
      assert(names.includes(name), id + " " + name);
    }
    assert(parser.json.materials.length, id);
    for (const part of [...parser.json.buffers, ...(parser.json.images ?? [])]) {
      assert(!part.uri, id);
    }
    assert.equal(readFileSync(dir + preview).toString("ascii", 1, 4), "PNG", id);
    const mixer = new T.AnimationMixer(scene);
    for (const clip of animations) {
      mixer.clipAction(clip).play();
      mixer.setTime(clip.duration * .5);
      const box = new T.Box3().setFromObject(scene, true);
      assert(!box.isEmpty() && [...box.min.toArray(), ...box.max.toArray()].every(Number.isFinite), id);
      mixer.stopAllAction();
    }
    console.log(id, spec.url, animations.length, parser.json.materials.length);
  }
}

void verify();
