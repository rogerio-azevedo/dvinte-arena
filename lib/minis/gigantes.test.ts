import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { expect, test } from "vitest";
import { getMonster, listMonsterCatalog } from "@/lib/data/srd";
import { baseRadius, miniSpec, sizeGridSquares, sizeScale } from "./manifest";
import { kaykitAttackClip, attackVisual, resolveMonsterToken } from "./kaykit";
import manifest from "../../assets/monsters/gigantes/manifest.json";

const giants = [
  { id: "hill-giant", cr: 7, weapon: "greatclub", mesh: "OakClub", cue: 660 },
  {
    id: "stone-giant",
    cr: 8,
    weapon: "greatclub",
    mesh: "StoneClub",
    cue: 590,
  },
  { id: "frost-giant", cr: 9, weapon: "greataxe", mesh: "Greataxe", cue: 620 },
  {
    id: "fire-giant",
    cr: 10,
    weapon: "greatsword",
    mesh: "Greatsword",
    cue: 540,
  },
];
const catalog = listMonsterCatalog();
test.each(giants)(
  "$id uses its exact sheet and only the supported melee attack",
  ({ id, cr, weapon, cue }) => {
    const sheet = getMonster(id),
      token = resolveMonsterToken(id)!,
      spec = miniSpec(id)!;
    expect(catalog.find((m) => m.id === id)?.token).toBe("unique");
    expect(sheet.cr).toBe(cr);
    expect(sheet.size).toBe("large");
    expect(sizeGridSquares(sheet.size)).toBe(2);
    expect(token.monsterIds).toEqual([id]);
    expect(token.size).toBe(sheet.size);
    expect(spec.url).toBe(`/minis/tokens/monsters/${id}.glb`);
    expect(spec.height).toBe(sizeScale("large"));
    expect(spec.height * spec.scale).toBeCloseTo(token.targetHeight);
    expect(sheet.attacks.map((a) => [a.id, a.kind])).toEqual([
      [weapon, "melee"],
    ]);
    expect(token.attackClips).toEqual({ melee: "Attack" });
    expect(kaykitAttackClip(id, "melee", weapon)).toBe("Attack");
    expect(attackVisual(id, "melee", weapon)).toBe("melee");
    expect(token.impactCueMs).toBe(cue);
    expect(token.projectileSocket).toBeUndefined();
    expect(token.projectileReleaseMs).toBeUndefined();
  },
);
test("giant variants are independent", () => {
  for (const variant of [
    "frost-giant-jarl-8th-level-blackguard",
    "hill-giant-dire-wereboar-giant-form",
  ])
    expect(giants.map((g) => g.id)).not.toContain(
      resolveMonsterToken(variant)?.id,
    );
});
test.each(giants)(
  "$id GLB keeps the feet grounded and both hands on the weapon",
  async ({ id, mesh, cue }) => {
    const token = resolveMonsterToken(id)!,
      bytes = readFileSync("public" + token.url);
    const file = manifest.find((m) => m.id === id)!;
    expect(file).toMatchObject({
      ...token,
      sha256: createHash("sha256").update(bytes).digest("hex"),
      bytes: bytes.length,
    });
    const { scene, animations, parser } = await new GLTFLoader().parseAsync(
      new Uint8Array(bytes).buffer,
      "",
    );
    expect(parser.json.buffers[0].uri).toBeUndefined();
    expect(parser.json.images ?? []).toHaveLength(0);
    const node = (name: string) => scene.getObjectByName(name)!;
    const position = (name: string) =>
      node(name).getWorldPosition(new T.Vector3());
    const bounds = new T.Box3().setFromObject(scene),
      center = bounds.getCenter(new T.Vector3()),
      scale = token.targetHeight / (bounds.max.y - bounds.min.y);
    expect(node("Contact").parent?.name).toBe(mesh);
    expect(node(mesh).parent?.name).toBe("Grip");
    expect(animations.map((c) => c.name)).toEqual([
      "Idle",
      "Walk",
      "Attack",
      "Hit",
      "Death",
    ]);
    const mixer = new T.AnimationMixer(scene);
    for (const clip of animations) {
      expect(clip.tracks.some((t) => t.name.startsWith("Root."))).toBe(false);
      expect(clip.duration).toBeCloseTo(
        file.seconds[clip.name as keyof typeof file.seconds],
        4,
      );
      const action = mixer.clipAction(clip).setLoop(T.LoopOnce, 1);
      action.clampWhenFinished = true;
      action.play();
      const reach: number[] = [],
        feet: number[][] = [[], []];
      for (let i = 0; i <= 48; i++) {
        mixer.setTime((clip.duration * i) / 48);
        const box = new T.Box3().setFromObject(scene, true);
        expect(box.min.y).toBeGreaterThan(-0.002);
        expect(box.min.y).toBeLessThan(0.02);
        if (clip.name === "Death" && i === 48)
          expect(box.max.y * scale).toBeLessThan(token.targetHeight * 0.64);
        for (const j of [0, 1]) {
          const foot = position("Boot" + j)
            .sub(center)
            .multiplyScalar(scale);
          feet[j].push(foot.z);
          if (clip.name === "Idle")
            expect(foot.setY(0).length()).toBeLessThan(baseRadius(token.size));
          const wrist = node("Forearm" + j).localToWorld(
            new T.Vector3(0, -1, 0),
          );
          expect(
            wrist.distanceTo(position(j ? "Hand_L" : "Hand_R")),
          ).toBeLessThan(0.04);
        }
        reach.push((position("Contact").z - center.z) * scale);
      }
      if (clip.name === "Attack") {
        expect(clip.duration * 500).toBeCloseTo(cue, 2);
        expect(reach[24]).toBeCloseTo(Math.max(...reach), 4);
        expect(reach[24]).toBeGreaterThan(1.4);
        expect(reach[24] - reach[0]).toBeGreaterThan(1);
      }
      if (clip.name === "Walk")
        for (const path of feet) {
          expect(path[0]).toBeCloseTo(path[48], 4);
          expect(Math.max(...path) - Math.min(...path)).toBeGreaterThan(0.29);
        }
      if (clip.name !== "Death") expect(reach[0]).toBeCloseTo(reach[48], 4);
      mixer.stopAllAction();
    }
  },
);
