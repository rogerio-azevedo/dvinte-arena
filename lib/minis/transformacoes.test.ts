import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test, vi } from "vitest";
import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { TRANSFORMATION_TOKENS } from "./transformacoes";
import { loadFigure, type FigureMotion } from "./figure";
import { miniSpec, baseRadius, sizeGridSquares, sizeScale } from "./manifest";
import { kaykitAttackClip, resolveMonsterToken } from "./kaykit";
import manifest from "../../assets/monsters/transformacoes/manifest.json";

const bytes = (url: string) => readFileSync("public" + url);
const parse = (url: string) =>
  new GLTFLoader().parseAsync(new Uint8Array(bytes(url)).buffer, "");
test("keeps the SRD troll and the four visual selectors separate", () => {
  expect(resolveMonsterToken("troll")?.id).toBe("troll-das-ruinas");
  expect(TRANSFORMATION_TOKENS.map((t) => t.id)).toEqual([
    "fleshraker",
    "fleshraker-dino",
    "cave-troll",
    "war-troll",
  ]);
  for (const token of TRANSFORMATION_TOKENS) {
    const troll = token.id.endsWith("troll");
    expect(resolveMonsterToken(token.id)).toBe(token);
    expect(token.artOnly).toBe(true);
    expect(token.monsterIds).toEqual([]);
    expect(sizeGridSquares(token.size)).toBe(troll ? 2 : 1);
    const spec = miniSpec(token.id)!;
    expect(spec.url).toBe(token.url);
    expect(spec.height).toBe(sizeScale(token.size));
    expect(spec.height * spec.scale).toBeCloseTo(token.targetHeight);
    if (troll) expect(token.targetHeight).toBe(token.id === "war-troll" ? 1.83 : 1.69);
    for (const [key, clip] of Object.entries(token.attackClips.byId!)) {
      expect(kaykitAttackClip(token.id, "natural", key)).toBe(clip);
    }
  }
});
test.each(TRANSFORMATION_TOKENS)(
  "$id stands on the floor and reaches contact on cue",
  async (token) => {
    const { scene, animations, parser } = await parse(token.url);
    const troll = token.id.endsWith("troll");
    const data = bytes(token.url);
    expect(manifest.find((m) => m.id === token.id)).toMatchObject({
      ...token,
      bytes: data.length,
      sha256: createHash("sha256").update(data).digest("hex"),
    });
    expect(parser.json.buffers[0].uri).toBeUndefined();
    expect(parser.json.images ?? []).toHaveLength(0);
    const contacts: Record<string, string[]> = {
      Attack: ["Claw_Contact0"],
      Claw_Left: ["Claw_Contact1"],
      Bite: ["Bite_Contact"],
    };
    if (token.id === "cave-troll") contacts.Rend = ["Claw_Contact0", "Claw_Contact1"];
    else if (!troll) {
      contacts.Tail = ["Tail_Contact"];
      contacts.Rake = ["Rake_Contact0"];
    }
    expect(animations.map((c) => c.name)).toEqual([
      "Idle",
      "Walk",
      "Running",
      ...Object.keys(contacts),
      "Hit",
      "Death",
    ]);
    const node = (n: string) => scene.getObjectByName(n)!;
    const position = (n: string) => node(n).getWorldPosition(new T.Vector3());
    const mixer = new T.AnimationMixer(scene);
    const bbox = new T.Box3().setFromObject(scene);
    const scale = token.targetHeight / bbox.getSize(new T.Vector3()).y;
    const center = bbox.getCenter(new T.Vector3());
    expect(position("Root").length()).toBe(0);
    expect(bbox.min.y).toBeCloseTo(0, 4);
    for (const clip of animations) {
      expect(clip.tracks.some((t) => t.name.startsWith("Root."))).toBe(false);
      const action = mixer.clipAction(clip).setLoop(T.LoopOnce, 1);
      action.clampWhenFinished = true;
      action.play();
      const sockets = contacts[clip.name] ?? [];
      const traces = sockets.map(() => [] as number[]);
      const feet: number[] = [];
      let start: T.Vector3[] = [];
      const probe = [
        "Skull",
        "Foot0",
        "Foot1",
        "Claw_Contact0",
        ...(troll ? [] : ["Tail_Contact"]),
      ];
      for (let i = 0; i <= 64; i++) {
        mixer.setTime((clip.duration * i) / 64);
        const box = new T.Box3().setFromObject(scene, true);
        expect(box.min.y).toBeGreaterThan(-0.002);
        if (clip.name !== "Rake") expect(box.min.y).toBeLessThan(0.025);
        if (clip.name === "Rake" && i === 32)
          expect(box.min.y).toBeGreaterThan(0.1);
        if (i === 0) start = probe.map(position);
        if (i === 64) {
          if (clip.name === "Death")
            expect(box.max.y * scale).toBeLessThan(0.7 * token.targetHeight);
          else
            probe.forEach((n, j) =>
              expect(position(n).distanceTo(start[j])).toBeLessThan(0.001),
            );
        }
        if (clip.name === "Idle")
          for (const j of [0, 1])
            expect(
              position("Foot" + j)
                .sub(center)
                .setY(0)
                .length() * scale,
            ).toBeLessThan(baseRadius(token.size));
        feet.push(position("Foot0").z);
        sockets.forEach((n, j) => traces[j].push(position(n).z));
      }
      if (clip.name === "Walk" || clip.name === "Running")
        expect(Math.max(...feet) - Math.min(...feet)).toBeGreaterThan(0.3);
      for (const path of traces) {
        expect(clip.duration * 500).toBeCloseTo(token.impactCueMs!, 2);
        expect(path[32] - path[0]).toBeGreaterThan(0.3);
        expect(Math.max(...path) - path[32]).toBeLessThan(0.002);
      }
      mixer.stopAllAction();
    }
  },
);
test("Summit and Dino share the same rig and motion, with independent playback and different paint", async () => {
  const [a, b] = TRANSFORMATION_TOKENS;
  const [first, second] = await Promise.all([parse(a.url), parse(b.url)]);
  const names = (g: T.Object3D) => {
    const names: string[] = [];
    g.traverse((n) => {
      if (n instanceof T.Group || n.type === "Object3D") names.push(n.name);
    });
    return names;
  };
  expect(names(first.scene)).toEqual(names(second.scene));
  expect(first.animations.map((c) => c.tracks)).toEqual(
    second.animations.map((c) => c.tracks),
  );
  const tint = (g: T.Object3D) =>
    (
      g
        .getObjectByName("Skull")!
        .children.find((n) => n.type === "Mesh") as T.Mesh
    ).geometry.getAttribute("color").array;
  expect(tint(first.scene)).not.toEqual(tint(second.scene));
  const mock = vi
    .spyOn(GLTFLoader.prototype, "loadAsync")
    .mockImplementation(async (url) => (url === a.url ? first : second));
  try {
    const [summit, dino] = await Promise.all(
      [a, b].map((token) => loadFigure(token.id, "party", "D", 0.9)),
    );
    const height = (figure: T.Object3D) =>
      new T.Box3().setFromObject(figure).getSize(new T.Vector3()).y;
    expect(height(summit)).toBeCloseTo(0.88, 3);
    expect(height(dino)).toBeCloseTo(0.83, 3);
    const x = summit.userData.motion as FigureMotion,
      y = dino.userData.motion as FigureMotion;
    expect(x.mixer).not.toBe(y.mixer);
    expect(x.play("Tail", { immediate: true })).toBe(true);
    expect(y.play("Bite", { immediate: true })).toBe(true);
    x.mixer.update(0.38);
    y.mixer.update(0.38);
    expect(
      summit.getObjectByName("Tail_Contact")!.getWorldPosition(new T.Vector3())
        .z,
    ).toBeGreaterThan(0.7);
    expect(
      dino.getObjectByName("Tail_Contact")!.getWorldPosition(new T.Vector3()).z,
    ).toBeLessThan(0);
  } finally {
    mock.mockRestore();
  }
});

test("War Troll uses an exclusive original body with no borrowed Cave Troll model or Rend cue", async () => {
  const cave = TRANSFORMATION_TOKENS.find(t => t.id === "cave-troll")!;
  const war = TRANSFORMATION_TOKENS.find(t => t.id === "war-troll")!;
  expect(war.url).not.toBe(cave.url);
  expect(war.attackClips.byId?.rend).toBeUndefined();
  const [a, b] = await Promise.all([parse(cave.url), parse(war.url)]);
  const vertices = (scene: T.Object3D, joint: string) =>
    (scene.getObjectByName(joint)!.children.find(n => n.type === "Mesh") as T.Mesh)
      .geometry.getAttribute("position").array;
  // Different face and torso meshes, not merely different materials over the same geometry.
  expect(vertices(a.scene, "Skull")).not.toEqual(vertices(b.scene, "Skull"));
  expect(vertices(a.scene, "Spine")).not.toEqual(vertices(b.scene, "Spine"));
  expect(war.size).toBe("large");
  expect(b.animations.some(c => c.name === "Rend")).toBe(false);
});
