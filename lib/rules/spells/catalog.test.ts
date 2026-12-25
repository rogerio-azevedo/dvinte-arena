import { describe, expect, test } from "vitest";
import { getSpell, SPELLS } from "./catalog";

describe("spell catalog", () => {
  test("adds the arena spells of levels 0 to 2 on the right class lists", () => {
    const byId = Object.fromEntries(SPELLS.map((spell) => [spell.id, spell]));
    expect(byId["acid-splash"]).toMatchObject({ level: 0, classes: ["wizard", "sorcerer"], target: "enemy" });
    expect(byId["daze"]).toMatchObject({ level: 0, save: "will", classes: ["wizard", "sorcerer"] });
    expect(byId["resistance"]?.classes).toEqual(expect.arrayContaining(["wizard", "sorcerer", "cleric"]));
    expect(byId["touch-of-fatigue"]).toMatchObject({ level: 0, target: "enemy" });
    expect(byId["shocking-grasp"]).toMatchObject({ level: 1, classes: ["wizard", "sorcerer"] });
    expect(byId["scorching-ray"]).toMatchObject({ level: 2, classes: ["wizard", "sorcerer"] });
    expect(byId["bulls-strength"]?.classes).toEqual(expect.arrayContaining(["wizard", "sorcerer", "cleric"]));
    expect(byId["bulls-strength"]?.level).toBe(2);
    expect(byId["cure-minor-wounds"]).toMatchObject({ level: 0, classes: ["cleric"], target: "ally" });
    expect(byId["shield-of-faith"]).toMatchObject({ level: 1, classes: ["cleric"] });
    expect(byId["inflict-light-wounds"]).toMatchObject({ level: 1, classes: ["cleric"], target: "enemy" });
    expect(byId["cure-moderate-wounds"]).toMatchObject({ level: 2, classes: ["cleric"] });
    expect(byId["fireball"]).toMatchObject({ level: 3, classes: ["wizard", "sorcerer"], shape: "burst" });
    expect(byId["ice-storm"]).toMatchObject({ level: 4, classes: ["wizard", "sorcerer"] });
    expect(byId["cone-of-cold"]).toMatchObject({ level: 5, shape: "cone" });
    expect(byId["cure-serious-wounds"]).toMatchObject({ level: 3, classes: ["cleric"] });
    expect(byId["cure-critical-wounds"]).toMatchObject({ level: 4, classes: ["cleric"] });
    expect(byId["flame-strike"]).toMatchObject({ level: 5, classes: ["cleric"], shape: "burst" });
    expect(byId["disrupt-undead"]?.classes).not.toContain("cleric");
    expect(getSpell("acid-splash").name).toBe("Raio de Ácido");

    // F3: magias de iluminação e visão 3.5
    expect(byId["light"]).toMatchObject({ level: 0, target: "ally", classes: ["wizard", "sorcerer", "cleric"] });
    expect(byId["darkvision"]).toMatchObject({ level: 2, target: "ally", classes: ["wizard", "sorcerer"] });
    expect(byId["darkness"]).toMatchObject({ level: 2, target: "ally", classes: ["wizard", "sorcerer", "cleric"] });
    expect(byId["see-invisibility"]).toMatchObject({ level: 2, target: "self", classes: ["wizard", "sorcerer"] });
    expect(byId["daylight"]).toMatchObject({ level: 3, target: "ally", classes: ["wizard", "sorcerer", "cleric"] });

    // Buffs táticos SRD 3.5 e magias suplementares prioritárias (Spell Compendium / Book of Exalted Deeds)
    expect(byId["magic-vestment"]).toMatchObject({ level: 3, target: "ally", classes: ["cleric"] });
    expect(byId["magic-circle-against-evil"]).toMatchObject({
      level: 3,
      target: "ally",
      classes: ["wizard", "sorcerer", "cleric"],
    });
    expect(byId["righteous-wrath-of-the-faithful"]).toMatchObject({
      level: 5,
      target: "self",
      classes: ["cleric"],
    });
    expect(byId["recitation"]).toMatchObject({ level: 4, target: "self", classes: ["cleric"] });
    expect(byId["vigor-mass-lesser"]).toMatchObject({ level: 3, target: "ally", classes: ["cleric"] });
    expect(byId["spikes"]).toMatchObject({ level: 3, target: "ally", classes: ["cleric"] });
    expect(byId["luminous-armor-greater"]).toMatchObject({
      level: 4,
      target: "ally",
      classes: ["wizard", "cleric"],
      sanctified: true,
    });
  });
});
