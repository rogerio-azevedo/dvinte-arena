import { describe, expect, test } from "vitest";
import {
  CLASS_DEFAULT_TOKEN,
  HERO_TOKENS,
  attackVisual,
  defaultTokenForClass,
  isHeroTokenId,
  kaykitAttackClip,
  kaykitLoadout,
  suggestedTokenForWeapon,
} from "./kaykit";

describe("kaykitLoadout", () => {
  test("gives the fighter a sword and shield", () => {
    expect(kaykitLoadout("knight", "longsword", true)).toEqual({
      right: "sword_1handed",
      left: "shield_badge",
    });
  });

  test("gives the cleric a chopping weapon and shield", () => {
    expect(kaykitLoadout("knight", "mace", true)).toEqual({
      right: "axe_1handed",
      left: "shield_badge",
    });
  });

  test("gives the rogue a dagger and the wizard a staff", () => {
    expect(kaykitLoadout("rogue-hooded", "dagger", false)).toEqual({ right: "dagger", left: null });
    expect(kaykitLoadout("mage", "quarterstaff", false)).toEqual({ right: "staff", left: null });
  });

  test("puts a bow in the left hand and skips the shield on a two-handed weapon", () => {
    expect(kaykitLoadout("ranger", "shortbow", true)).toEqual({ right: null, left: "bow" });
    expect(kaykitLoadout("knight", "greatsword", true)).toEqual({
      right: "sword_2handed",
      left: null,
    });
  });

  test("embedded tokens keep their own weapons", () => {
    expect(kaykitLoadout("mago-de-safira", "quarterstaff", false)).toBeNull();
    expect(kaykitLoadout("dvinte-guerreiro", "longsword", true)).toBeNull();
    expect(kaykitLoadout("red-dragon-adult", "bite", false)).toBeNull();
  });

  test("generic monsters carry the skeleton blade and shield while embedded monsters keep their own weapons", () => {
    expect(kaykitLoadout("zombie", "claw", false)).toEqual({
      right: "Skeleton_Blade",
      left: "Skeleton_Shield_Small_A",
    });
    expect(kaykitLoadout("zombie", "scimitar", false)).toEqual({
      right: "Skeleton_Blade",
      left: "Skeleton_Shield_Small_A",
    });
    expect(kaykitLoadout("gnoll", "battleaxe", false)).toBeNull();
    expect(kaykitLoadout("goblin", "spear", false)).toBeNull();
    expect(kaykitLoadout("wolf", "bite", false)).toBeNull();
    expect(kaykitLoadout("bugbear", "morningstar", true)).toBeNull();
    expect(kaykitLoadout("ettercap", "bite", false)).toBeNull();
    expect(kaykitLoadout("troll", "claw", false)).toBeNull();
    expect(kaykitLoadout("minotaur", "greataxe", false)).toBeNull();
    expect(kaykitLoadout("owlbear", "claw", false)).toBeNull();
    expect(kaykitLoadout("harpy", "club", false)).toBeNull();
    expect(kaykitLoadout("medusa", "shortbow", false)).toBeNull();
    expect(kaykitLoadout("shambling-mound", "slam", false)).toBeNull();
    expect(kaykitLoadout("mummy", "slam", false)).toBeNull();
    expect(kaykitLoadout("wight", "slam", false)).toBeNull();
    expect(kaykitLoadout("bodak", "slam", false)).toBeNull();
    expect(kaykitLoadout("mohrg", "slam", false)).toBeNull();
    expect(kaykitLoadout("hellhound", "bite", false)).toBeNull();
    expect(kaykitLoadout("barghest", "bite", false)).toBeNull();
    expect(kaykitLoadout("greater-barghest", "bite", false)).toBeNull();
    expect(kaykitLoadout("chain-devil", "chain", false)).toBeNull();
    expect(kaykitLoadout("vrock", "claw", false)).toBeNull();
  });
});

describe("kaykitAttackClip", () => {
  test("picks a melee clip from the weapon", () => {
    expect(kaykitAttackClip("fighter", "melee", "longsword")).toBe("Melee_1H_Attack_Slice_Horizontal");
    expect(kaykitAttackClip("cleric", "melee", "mace")).toBe("Melee_1H_Attack_Chop");
    expect(kaykitAttackClip("rogue-hooded", "melee", "dagger")).toBe("Melee_1H_Attack_Stab");
    expect(kaykitAttackClip("rogue", "melee", "dagger")).toBe("Melee_1H_Attack_Stab");
    expect(kaykitAttackClip("dvinte-ladino", "melee", "dagger")).toBe("Melee_Dualwield_Attack_Slice");
    expect(kaykitAttackClip("fighter", "melee", "greatsword")).toBe("Melee_2H_Attack_Chop");
    expect(kaykitAttackClip("wizard", "melee", "quarterstaff")).toBe("Melee_2H_Attack_Chop");
    expect(kaykitAttackClip("knight", "melee", "longsword")).toBe("Melee_1H_Attack_Slice_Horizontal");
  });

  test("picks bow, crossbow, or magic for ranged attacks", () => {
    expect(kaykitAttackClip("fighter", "ranged", "shortbow")).toBe("Ranged_Bow_Release");
    expect(kaykitAttackClip("ranger", "ranged", "shortbow")).toBe("Ranged_Bow_Release");
    expect(kaykitAttackClip("dvinte-arqueiro", "ranged", "shortbow")).toBe("Ranged_Bow_Release");
    expect(kaykitAttackClip("rogue", "ranged", "light-crossbow")).toBe("Ranged_2H_Shoot");
    expect(kaykitAttackClip("mage", "ranged-touch", "ray-of-frost")).toBe("Ranged_Magic_Shoot");
    expect(kaykitAttackClip("wizard", "ranged-touch", "ray-of-frost")).toBe("Ranged_Magic_Shoot");
    expect(kaykitAttackClip("mago-de-safira", "ranged-touch", "ray-of-frost")).toBe("Spell_Cast");
    expect(kaykitAttackClip("dvinte-mago", "ranged-touch", "ray-of-frost")).toBe("Spell_Cast");
  });

  test("gives embedded monsters their real attack clip and generic skeletons a one-handed slash", () => {
    expect(kaykitAttackClip("goblin", "melee", "spear")).toBe("Attack");
    expect(kaykitAttackClip("wolf", "natural", "bite")).toBe("Attack");
    expect(kaykitAttackClip("kobold", "melee", "spear")).toBe("Spear_Thrust");
    expect(kaykitAttackClip("orc", "melee", "falchion")).toBe("Axe_Heavy_Chop");
    expect(kaykitAttackClip("orc-arqueiro", "ranged", "shortbow")).toBe("Ranged_Bow_Release");
    expect(kaykitAttackClip("ogre", "melee", "greatclub")).toBe("Club_Heavy_Smash");
    expect(kaykitAttackClip("bugbear", "melee", "morningstar")).toBe("Attack");
    expect(kaykitAttackClip("ettercap", "natural", "bite")).toBe("Attack");
    expect(kaykitAttackClip("troll", "natural", "claw")).toBe("Attack");
    expect(kaykitAttackClip("minotaur", "melee", "greataxe")).toBe("Attack");
    expect(kaykitAttackClip("owlbear", "natural", "claw")).toBe("Attack");
    expect(kaykitAttackClip("harpy", "melee", "club")).toBe("Attack");
    expect(kaykitAttackClip("medusa", "ranged", "shortbow")).toBe("Attack");
    expect(kaykitAttackClip("shambling-mound", "natural", "slam")).toBe("Attack");
    expect(attackVisual("medusa", "ranged", "shortbow")).toBe("bow");
    expect(kaykitAttackClip("mummy", "natural", "slam")).toBe("Attack");
    expect(kaykitAttackClip("wight", "natural", "slam")).toBe("Attack");
    expect(kaykitAttackClip("bodak", "natural", "slam")).toBe("Attack");
    expect(kaykitAttackClip("mohrg", "natural", "slam")).toBe("Attack");
    expect(kaykitAttackClip("hellhound", "natural", "bite")).toBe("Attack");
    expect(kaykitAttackClip("hellhound", "ranged", "hellhound-breath")).toBe("Dragon_Breath");
    expect(attackVisual("hellhound", "natural", "bite")).toBe("melee");
    expect(attackVisual("hellhound", "ranged", "hellhound-breath")).toBe("spell");
    expect(kaykitAttackClip("barghest", "natural", "bite")).toBe("Attack");
    expect(kaykitAttackClip("greater-barghest", "natural", "bite")).toBe("Attack");
    expect(kaykitAttackClip("chain-devil", "melee", "chain")).toBe("Attack");
    expect(kaykitAttackClip("vrock", "natural", "claw")).toBe("Attack");
    expect(kaykitAttackClip("gnoll", "melee", "battleaxe")).toBe("Attack");
    expect(kaykitAttackClip("aasimar-1st-level-warrior", "melee", "longsword")).toBe("Attack");
    expect(kaykitAttackClip("prismatic-dragon-young-adult", "natural", "bite")).toBe("Attack");
    expect(kaykitAttackClip("zombie", "melee", "claw")).toBe("Melee_1H_Attack_Slice_Horizontal");
    expect(kaykitAttackClip("stirge", "touch", "touch")).toBe("Attack");
    expect(kaykitAttackClip("zombie", "touch", "touch")).toBe("Melee_1H_Attack_Stab");
  });

  test("picks dedicated attack clips for the red dragon", () => {
    expect(kaykitAttackClip("red-dragon-adult", "natural", "bite")).toBe("Dragon_Bite");
    expect(kaykitAttackClip("red-dragon-young", "melee", "claw")).toBe("Dragon_Claw");
    expect(kaykitAttackClip("red-dragon-ancient", "melee", "tail-slap")).toBe("Dragon_Tail_Slap");
    expect(kaykitAttackClip("red-dragon-great-wyrm", "ranged-touch", "breath")).toBe("Dragon_Breath");
  });

  test("returns null when the miniature is not a known figure", () => {
    expect(kaykitAttackClip("dragon", "melee", "dagger")).toBeNull();
    expect(kaykitAttackClip(undefined, "melee", "longsword")).toBeNull();
  });
});

describe("hero tokens", () => {
  test("lists Solar (Codex) and KayKit options while keeping legacy tokens resolvable", () => {
    expect(HERO_TOKENS.map((token) => token.id)).toEqual(
      expect.arrayContaining([
        "solar-fighter-m",
        "solar-wizard-f",
        "solar-ranger-m",
        "knight",
        "ranger",
        "mage",
      ]),
    );
    expect(HERO_TOKENS.some((token) => token.id.startsWith("dvinte-"))).toBe(false);
    expect(isHeroTokenId("dvinte-guerreiro")).toBe(true);
    expect(isHeroTokenId("mago-de-safira")).toBe(true);
  });

  test("defaults follow the class (Solar) and a bow suggests the Solar archer", () => {
    expect(defaultTokenForClass("fighter")).toBe(CLASS_DEFAULT_TOKEN.fighter);
    expect(defaultTokenForClass("wizard")).toBe("solar-wizard-m");
    expect(defaultTokenForClass("wizard", "Feminino")).toBe("solar-wizard-f");
    expect(suggestedTokenForWeapon("shortbow", "fighter")).toBe("solar-ranger-m");
    expect(suggestedTokenForWeapon("shortbow", "fighter", "Feminino")).toBe("solar-ranger-f");
    expect(isHeroTokenId("solar-wizard-m")).toBe(true);
    expect(isHeroTokenId("fighter")).toBe(false);
  });

  test("attack visual follows the weapon", () => {
    expect(attackVisual("knight", "ranged", "shortbow")).toBe("bow");
    expect(attackVisual("dvinte-mago", "ranged-touch", "ray-of-frost")).toBe("spell");
    expect(attackVisual("dvinte-guerreiro", "melee", "longsword")).toBe("melee");
  });
});
