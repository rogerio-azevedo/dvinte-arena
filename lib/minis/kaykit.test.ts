import { describe, expect, test } from "vitest";
import { kaykitAttackClip, kaykitLoadout } from "./kaykit";

describe("kaykitLoadout", () => {
  test("gives the fighter a sword and shield", () => {
    expect(kaykitLoadout("fighter", "longsword", true)).toEqual({
      right: "sword_1handed",
      left: "shield_badge",
    });
  });

  test("gives the cleric a chopping weapon and shield", () => {
    expect(kaykitLoadout("cleric", "mace", true)).toEqual({
      right: "axe_1handed",
      left: "shield_badge",
    });
  });

  test("gives the rogue a dagger and the wizard a staff", () => {
    expect(kaykitLoadout("rogue", "dagger", false)).toEqual({ right: "dagger", left: null });
    expect(kaykitLoadout("wizard", "quarterstaff", false)).toEqual({ right: "staff", left: null });
  });

  test("puts a bow in the left hand and skips the shield on a two-handed weapon", () => {
    expect(kaykitLoadout("fighter", "shortbow", true)).toEqual({ right: null, left: "bow" });
    expect(kaykitLoadout("fighter", "greatsword", true)).toEqual({
      right: "sword_2handed",
      left: null,
    });
  });

  test("monsters carry the skeleton blade and shield", () => {
    expect(kaykitLoadout("goblin", "spear", false)).toEqual({
      right: "Skeleton_Blade",
      left: "Skeleton_Shield_Small_A",
    });
    expect(kaykitLoadout("wolf", "bite", false)).toEqual({
      right: "Skeleton_Blade",
      left: "Skeleton_Shield_Small_A",
    });
  });
});

describe("kaykitAttackClip", () => {
  test("picks a melee clip from the weapon", () => {
    expect(kaykitAttackClip("fighter", "melee", "longsword")).toBe("Melee_1H_Attack_Slice_Horizontal");
    expect(kaykitAttackClip("cleric", "melee", "mace")).toBe("Melee_1H_Attack_Chop");
    expect(kaykitAttackClip("rogue", "melee", "dagger")).toBe("Melee_1H_Attack_Stab");
    expect(kaykitAttackClip("fighter", "melee", "greatsword")).toBe("Melee_2H_Attack_Chop");
    expect(kaykitAttackClip("wizard", "melee", "quarterstaff")).toBe("Melee_2H_Attack_Chop");
  });

  test("picks bow, crossbow, or magic for ranged attacks", () => {
    expect(kaykitAttackClip("fighter", "ranged", "shortbow")).toBe("Ranged_Bow_Release");
    expect(kaykitAttackClip("rogue", "ranged", "light-crossbow")).toBe("Ranged_2H_Shoot");
    expect(kaykitAttackClip("wizard", "ranged-touch", "ray-of-frost")).toBe("Ranged_Magic_Shoot");
  });

  test("gives the generic skeleton a one-handed slash", () => {
    expect(kaykitAttackClip("goblin", "melee", "spear")).toBe("Melee_1H_Attack_Slice_Horizontal");
    expect(kaykitAttackClip("wolf", "natural", "bite")).toBe("Melee_1H_Attack_Slice_Horizontal");
    expect(kaykitAttackClip("stirge", "touch", "touch")).toBe("Melee_1H_Attack_Stab");
  });

  test("returns null when the miniature is not a KayKit figure", () => {
    expect(kaykitAttackClip("dragon", "melee", "dagger")).toBeNull();
    expect(kaykitAttackClip(undefined, "melee", "longsword")).toBeNull();
  });
});
