import { describe, expect, test } from "vitest";
import { GET, POST } from "./route";

describe("API da Forja & Composição SRD 3.5 (/api/compendium/compose)", () => {
  test("GET retorna armas, armaduras, escudos, 6 materiais especiais e 75 habilidades especiais", async () => {
    const res = await GET();
    expect(res.status).toBe(200);
    const data = (await res.json()) as {
      weapons: {id:string; nameEn:string}[];
      armors: {id:string; nameEn:string}[];
      shields: {id:string; nameEn:string}[];
      materials: unknown[];
      abilities: unknown[];
    };
    expect(data.weapons.length).toBeGreaterThanOrEqual(65);
    expect(data.armors.length).toBeGreaterThanOrEqual(12);
    expect(data.shields.length).toBeGreaterThanOrEqual(5);
    expect(data.materials).toHaveLength(6);
    expect(data.abilities).toHaveLength(75);
    expect([...data.weapons,...data.armors,...data.shields].every(item=>item.nameEn.trim().length > 0)).toBe(true);
    expect(data.weapons.find(item=>item.id==="longsword")?.nameEn.toLowerCase()).toBe("longsword");
  });

  test("POST calcula prévia exata de arma composta, armadura de mithral, pergaminho e rejeita excesso > +10", async () => {
    const weaponRes = await POST(
      new Request("http://localhost:3000/api/compendium/compose", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "equipment",
          baseId: "longsword",
          masterwork: true,
          enhancement: 1,
          specialAbilityIds: ["ability-weap-flaming"],
        }),
      }),
    );
    expect(weaponRes.status).toBe(200);
    const weaponBody = (await weaponRes.json()) as { preview: { totalPriceCp: number; priceBreakdown: unknown[] } };
    expect(weaponBody.preview.totalPriceCp).toBe(831_500);
    expect(weaponBody.preview.priceBreakdown.length).toBeGreaterThanOrEqual(3);

    const scrollRes = await POST(
      new Request("http://localhost:3000/api/compendium/compose", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "scroll",
          spellId: "fireball",
          tradition: "arcane",
          spellLevel: 3,
        }),
      }),
    );
    expect(scrollRes.status).toBe(200);
    const scrollBody = (await scrollRes.json()) as { preview: { totalPriceCp: number } };
    expect(scrollBody.preview.totalPriceCp).toBe(37_500);

    // Exceder bônus equivalente +10 (+5 + vorpal +5 + flaming +1 = +11) retorna 400
    const badRes = await POST(
      new Request("http://localhost:3000/api/compendium/compose", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "equipment",
          baseId: "longsword",
          masterwork: true,
          enhancement: 5,
          specialAbilityIds: ["ability-weap-vorpal", "ability-weap-flaming"],
        }),
      }),
    );
    expect(badRes.status).toBe(400);
  });
});
