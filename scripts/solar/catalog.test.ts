import { AnimationMixer, Box3, Vector3 } from "three";
import { socket, SOLAR_DRAW_MS } from "@/lib/minis/solar-projectile";
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { SOLAR_ROLES } from "@/lib/minis/solar-roles";
import { CLASSES } from "@/lib/data/srd";
import { SOLAR_TOKENS, kaykitAttackClip } from "@/lib/minis/kaykit";
import { purchaseFromKit } from "@/lib/game/shop";
import { miniSpec } from "@/lib/minis/manifest";
test.each(SOLAR_ROLES)(
  "solar pair for $id uses kit and shared animations",
  async ({ id, weaponId }) => {
    const gear = CLASSES.some((c) => c.id === id)
      ? purchaseFromKit(id, 1)
      : { weaponId, shieldId: null };
    expect(gear.weaponId).toBe(weaponId);
    const sets = await Promise.all(
      ["f", "m"].map(async (v) => {
        const name = "solar-" + id + "-" + v;
        const token = SOLAR_TOKENS.find((t) => t.id === name)!;
        const portrait = readFileSync(
          "public/minis/solar/portraits/" + id + "-" + v + ".webp",
        );
        expect(portrait.toString("ascii", 8, 12)).toBe("WEBP");
        expect(miniSpec(name)?.height).toBe(0.9);
        const gltf = await new GLTFLoader().parseAsync(
          new Uint8Array(readFileSync("public" + token.url)).buffer,
          "",
        );
        expect(gltf.scene.getObjectByName("Weapon")?.parent?.name).toBe(
          id === "ranger" ? "handslotl" : "handslotr",
        );
        expect(Boolean(gltf.scene.getObjectByName("Escudo"))).toBe(
          Boolean(gear.shieldId),
        );
        const names = gltf.animations.map((c) => c.name);
        expect(names).toEqual(
          expect.arrayContaining([
            "Idle_A",
            "Walking_A",
            "Death_A",
            "Hit_A",
            "Ranged_Magic_Shoot",
            "Sit_Floor_Down",
            "Sit_Floor_Idle",
            "Sit_Floor_StandUp",
            "Lie_Down",
            "Lie_Idle",
            "Lie_StandUp",
            kaykitAttackClip(
              name,
              id === "ranger" ? "ranged" : "melee",
              gear.weaponId,
            ),
          ]),
        );
        expect(
          gltf.animations.every(
            (c) =>
              c.validate() && !c.tracks.some((t) => t.name.startsWith("root.")),
          ),
        ).toBe(true);
        const origin = id === "ranger" ? "Arrow_Origin" : "Spell_Origin";
        const fallback = new Vector3();
        expect(socket(gltf.scene, origin, fallback).name).toBe(origin);
        const mixer = new AnimationMixer(gltf.scene);
        mixer.clipAction(gltf.animations.find((c) => c.name === "Idle_A")!).play();
        for (const time of [0, 0.3, 0.6, 1]) {
          mixer.setTime(time);
          gltf.scene.updateMatrixWorld(true);
          const bounds = new Box3().setFromObject(
            gltf.scene.getObjectByName("Weapon")!,
            true,
          );
          expect(bounds.min.y).toBeGreaterThan(0);
        }
        mixer.stopAllAction();
        if (id === "bard") {
          expect(gltf.scene.getObjectByName("Alaude")?.parent?.name).toBe("chest");
        }
        if (id === "ranger") {
          expect(
            gltf.scene.getObjectByName("Aljava")?.children.length,
          ).toBeGreaterThan(3);
          mixer
            .clipAction(gltf.animations.find((c) => c.name === "Solar_Bow")!)
            .play();
          mixer.setTime(SOLAR_DRAW_MS / 1000);
          const hand = gltf.scene
            .getObjectByName("handslotr")!
            .getWorldPosition(new Vector3());
          expect(
            socket(gltf.scene, origin, fallback).from.distanceTo(hand),
          ).toBeLessThan(0.005);
        }
        gltf.scene.getObjectByName("Weapon")!.visible = false;
        expect(socket(gltf.scene, origin, fallback).name).toBe("handslotr");
        return names;
      }),
    );
    expect(sets[0]).toEqual(sets[1]);
  },
);
