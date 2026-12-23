import { expect, test } from "vitest";
import { SUGGESTED_KITS, purchaseFromKit } from "@/lib/game/shop";
import { SOLAR_TOKENS, kaykitAttackClip } from "./kaykit";
import { bowOffer, previewGear, visualRole } from "./token-gear";

const fighter = {
  classId: "fighter",
  level: 1,
  ...purchaseFromKit("fighter", 1),
};
test.each(SOLAR_TOKENS)(
  "uses the native gear in the picker for $id",
  ({ id }) => {
    const gear = previewGear(id, fighter.weaponId, true);
    const kit = SUGGESTED_KITS[visualRole(id)] ?? {
      weaponId: visualRole(id) === "bard" ? "rapier" : "quarterstaff",
      shieldId: null,
    };
    expect(gear.native).toEqual({
      weaponId: kit.weaponId,
      shield: Boolean(kit.shieldId),
    });
    expect(gear.equipped).toEqual({ weaponId: "longsword", shield: true });
    if (visualRole(id) === "ranger") {
      expect(kaykitAttackClip(id, "ranged", gear.native.weaponId)).toBe(
        "Solar_Bow",
      );
      expect(previewGear(id, "shortbow", true).equipped.shield).toBe(false);
    }
  },
);
test("exchanges only gear that fits the initial shop budget", () => {
  const result = bowOffer(fighter);
  expect(result).toEqual({
    weaponId: "shortbow",
    shieldId: null,
    armorId: "chain-shirt",
    bag: [],
    left: 2000,
    owned: false,
  });
  expect(fighter.shieldId).toBe("heavy-steel");
  expect(bowOffer({ ...fighter, level: 2 })?.weaponId).toBe("longbow");
  expect(
    bowOffer({ ...fighter, weaponId: "shortbow", shieldId: null }),
  ).toBeNull();
  expect(bowOffer({ ...fighter, classId: "wizard" })).toBeNull();
  expect(bowOffer({ ...fighter, bag: ["longsword", "longsword"] })).toBeNull();
});
test("moves replaced items into the bag when the bow was already bought", () => {
  const bag = ["dagger", "longbow"];
  expect(bowOffer({ ...fighter, level: 2, bag })).toMatchObject({
    owned: true,
    weaponId: "longbow",
    shieldId: null,
    bag: ["dagger", "longsword", "heavy-steel"],
  });
  expect(bag).toEqual(["dagger", "longbow"]);
});
