import { describe, expect, test } from "vitest";
import {
  attackBreakdownText,
  attackRollText,
  aooDeniedText,
  aooText,
  chargeText,
  critConfirmText,
  damageText,
  downText,
  logTag,
  sneakDeniedText,
  moveText,
  stepText,
  totalDefenseText,
  withdrawText,
} from "./log-text";

describe("log text", () => {
  test("charge names the straight line, the doubled speed and the attack trade", () => {
    expect(
      chargeText({
        actor: "Lobo",
        target: "Thorin",
        feet: 80,
        maxFeet: 80,
      }),
    ).toBe(
      "Lobo investe contra Thorin: 24 m em linha reta (máximo 24 m, dobro do deslocamento). +2 no ataque, -2 na CA até o próximo turno.",
    );
  });

  test("a walk names meters, squares and the speed limit", () => {
    expect(moveText({ actor: "Goblin", feet: 20, squares: 4, maxFeet: 30 })).toBe(
      "Goblin anda 6 m (4 quadrados, máximo 9 m).",
    );
  });

  test("a five-foot step says it does not provoke", () => {
    expect(stepText("Goblin")).toBe(
      "Goblin dá um passo de ajuste de 1,5 m (não provoca ataque de oportunidade).",
    );
  });

  test("withdraw says the first square does not provoke", () => {
    expect(withdrawText({ actor: "Goblin", feet: 40 })).toBe(
      "Goblin recua 12 m (o primeiro quadrado não provoca).",
    );
  });

  test("total defense explains the +4 dodge AC bonus and resulting AC", () => {
    expect(totalDefenseText({ actor: "RadBuguer", bonus: 4, ac: 21 })).toBe(
      "RadBuguer assume defesa total (+4 de esquiva na CA → CA 21 até o próximo turno; não faz ataques de oportunidade).",
    );
    expect(logTag("defend")).toBe("Defesa total");
    expect(logTag("total-defense")).toBe("Defesa total");
  });

  test("an opportunity attack counts uses and names Combat Reflexes", () => {
    expect(
      aooText({
        reactor: "Thorin",
        mover: "Goblin",
        reason: "saiu de quadrado ameaçado",
        used: 2,
        max: 3,
        combatReflexes: true,
      }),
    ).toBe(
      "Thorin faz ataque de oportunidade contra Goblin (saiu de quadrado ameaçado). 2º de 3 na rodada, por Reflexos de Combate.",
    );
  });

  test("a denied opportunity explains the limit, surprise or a repeated reaction", () => {
    expect(aooDeniedText({ reactor: "Thorin", reason: "spent", used: 1, max: 1 })).toBe(
      "Thorin não pode reagir: já usou 1 de 1 na rodada.",
    );
    expect(aooDeniedText({ reactor: "Thorin", reason: "flat-footed", used: 0, max: 1 })).toBe(
      "Thorin não pode reagir: está surpreendido.",
    );
    expect(aooDeniedText({ reactor: "Thorin", reason: "same-move", used: 1, max: 3 })).toBe(
      "Thorin não pode reagir: já reagiu a este movimento.",
    );
  });

  test("an attack roll lists every modifier that applied", () => {
    expect(
      attackRollText({
        d20: 14,
        bab: 1,
        abilityName: "Força",
        ability: 3,
        size: 0,
        weapon: 0,
        flank: 2,
        charge: 2,
        bless: 0,
        total: 22,
        ac: 15,
        cover: 0,
      }),
    ).toBe("d20 14 + BBA 1 + Força 3 + flanco 2 + investida 2 = 22 vs CA 15");
  });

  test("the card breakdown names bonuses and only the cover that changed armor class", () => {
    expect(
      attackBreakdownText({
        modifiers: [
          { label: "BBA", value: 0 },
          { label: "Destreza", value: 2 },
        ],
        cover: 4,
        ac: 18,
      }),
    ).toBe("Destreza +2 · CA 14 + 4 cobertura");
    expect(attackBreakdownText({})).toBe("");
    expect(attackBreakdownText({ modifiers: [{ label: "Força", value: 1 }], cover: 0, ac: 14 })).toBe(
      "Força +1",
    );
  });

  test("cover is named beside the armor class", () => {
    expect(
      attackRollText({
        d20: 10,
        bab: 1,
        abilityName: "Destreza",
        ability: 2,
        size: 1,
        weapon: 0,
        flank: 0,
        charge: 0,
        bless: 1,
        total: 15,
        ac: 18,
        cover: 4,
      }),
    ).toBe("d20 10 + BBA 1 + Destreza 2 + tamanho 1 + bênção 1 = 15 vs CA 18 (cobertura +4)");
  });

  test("falling between -1 and -9 is dying, and -10 is death", () => {
    expect(downText({ name: "Thorin", hp: -3, dead: false })).toBe("Thorin caiu, morrendo (PV -3).");
    expect(downText({ name: "Thorin", hp: -12, dead: true })).toBe("Thorin morreu (PV -12).");
  });

  test("monster damage and falls omit remaining hit points", () => {
    expect(damageText({ name: "Rato atroz 4", amount: 7 })).toBe("Rato atroz 4 sofre 7 de dano.");
    expect(damageText({ name: "Thorin", amount: 7, hp: 5 })).toBe("Thorin sofre 7 de dano (PV 5).");
    expect(
      damageText({ name: "Grick 1", amount: 3, dealt: 0, drLabel: "RD 10/mágico" }),
    ).toBe("Grick 1 não sofre dano (3 absorvido por RD 10/mágico).");
    expect(
      damageText({ name: "Grick 1", amount: 12, dealt: 2, drLabel: "RD 10/mágico" }),
    ).toBe("Grick 1 sofre 2 de dano (12 − RD 10/mágico).");
    expect(downText({ name: "Rato atroz 4", dead: false })).toBe("Rato atroz 4 caiu, morrendo.");
    expect(downText({ name: "Rato atroz 4", dead: true })).toBe("Rato atroz 4 morreu.");
  });

  test("a denied sneak attack names immunity or the missing opening", () => {
    expect(sneakDeniedText({ target: "Human Warrior Skeleton", reason: "undead" })).toBe(
      "Sem furtivo: Human Warrior Skeleton é imune (morto-vivo).",
    );
    expect(sneakDeniedText({ target: "Golem", reason: "construct" })).toBe(
      "Sem furtivo: Golem é imune (constructo).",
    );
    expect(sneakDeniedText({ target: "Goblin", reason: "position" })).toBe(
      "Sem furtivo: o alvo não está flanqueado nem surpreso.",
    );
  });

  test("crit confirmation messages explain both confirmed and unconfirmed threats", () => {
    expect(
      critConfirmText({
        confirmed: true,
        d20: 17,
        bonus: 5,
        total: 22,
        ac: 21,
        cover: 4,
        multiplier: 3,
      }),
    ).toBe("Crítico confirmado (×3): d20 17 + 5 = 22 vs CA 21 (cobertura +4).");

    expect(
      critConfirmText({
        confirmed: false,
        d20: 9,
        bonus: 5,
        total: 14,
        ac: 21,
        cover: 4,
        multiplier: 3,
      }),
    ).toBe("Crítico não confirmado: d20 9 + 5 = 14 vs CA 21 (cobertura +4) → acerto normal.");

    expect(
      critConfirmText({
        confirmed: false,
        d20: 1,
        bonus: 25,
        total: 26,
        ac: 15,
        multiplier: 2,
      }),
    ).toBe("Crítico não confirmado: d20 1 + 25 = 26 vs CA 15 (1 natural) → acerto normal.");
  });

  test("log tags follow the action type", () => {
    expect(logTag("crit")).toBe("Crítico");
    expect(logTag("crit-fail")).toBe("Crítico");
    expect(logTag("charge")).toBe("Investida");
    expect(logTag("five-foot-step")).toBe("Ajuste");
    expect(logTag("withdraw")).toBe("Retirada");
    expect(logTag("aoo")).toBe("Oportunidade");
    expect(logTag("down")).toBe("Queda");
    expect(logTag("sneak-denied")).toBe("Furtivo");
    expect(logTag("hit")).toBeNull();
  });
});
