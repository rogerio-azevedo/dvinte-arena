/**
 * @vitest-environment jsdom
 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { DiceBatch, DiceStage } from "@/lib/game/dice-feed";
import { DiceResultCard, DiceResultLine } from "./DiceResultCard";

const zone = { x: 16, y: 16, w: 768, h: 568 };

const attack: DiceStage = {
  kind: "attack",
  dice: [{ sides: 20, value: 20 }],
  bonus: 10,
  total: 30,
  dc: 11,
  outcome: "crit",
  label: "RadBuguer ataca Kobold Zombie 2",
};

const batch: DiceBatch = {
  id: "b1",
  actorName: "RadBuguer",
  targetName: "Kobold Zombie 2",
  stages: [attack],
  fx: null,
};

function renderCard() {
  return render(
    <div style={{ position: "relative", width: 800, height: 600 }}>
      <DiceResultCard batch={batch} stages={[attack]} zone={zone} />
    </div>,
  );
}

describe("DiceResultLine", () => {
  afterEach(() => {
    cleanup();
  });

  test("resume ataque e dano em duas linhas, sem flutuar sobre o tabuleiro", () => {
    const damage: DiceStage = {
      kind: "damage",
      dice: [{ sides: 6, value: 2 }],
      bonus: 6,
      total: 8,
      label: "Dano",
    };
    render(<DiceResultLine stages={[attack, damage]} />);
    expect(screen.getByText("RadBuguer ataca Kobold Zombie 2")).toBeTruthy();
    expect(screen.getByText("CRÍTICO")).toBeTruthy();
    expect(screen.getByText("1d20 (20) + 10 = 30 vs CA 11 · Dano 8")).toBeTruthy();
    expect(screen.getByTestId("dice-result-line").className).not.toMatch(/absolute|fixed/);
  });
});

describe("DiceResultCard", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
  });

  test("mostra o resultado do ataque", () => {
    renderCard();
    expect(screen.getByText("RadBuguer ataca Kobold Zombie 2")).toBeTruthy();
    expect(screen.getByText("CRÍTICO")).toBeTruthy();
    expect(screen.queryByText(/cobertura/)).toBeNull();
  });

  test("explica os bônus e a cobertura quando o ataque traz esses dados", () => {
    const detailed: DiceStage = {
      ...attack,
      dice: [{ sides: 20, value: 14 }],
      bonus: 2,
      total: 16,
      dc: 18,
      outcome: "miss",
      modifiers: [{ label: "Destreza", value: 2 }],
      cover: 4,
    };
    render(
      <div style={{ position: "relative", width: 800, height: 600 }}>
        <DiceResultCard batch={{ ...batch, stages: [detailed] }} stages={[detailed]} zone={zone} />
      </div>,
    );
    expect(screen.getByText("Destreza +2 · CA 14 + 4 cobertura")).toBeTruthy();
    expect(screen.getByText("ERRO")).toBeTruthy();
  });

  test("fica translúcido para o tabuleiro aparecer por baixo", () => {
    renderCard();
    const card = screen.getByTestId("dice-result-card");
    const surface = card.firstElementChild as HTMLElement;
    expect(surface.className).toMatch(/bg-\[#1a120e\]\/4[0-9]/);
  });

  test("pode ser arrastado para fora do caminho", () => {
    renderCard();
    const card = screen.getByTestId("dice-result-card");
    const startLeft = card.style.left;
    const startTop = card.style.top;

    fireEvent.pointerDown(card, { clientX: 400, clientY: 80, pointerId: 1 });
    fireEvent.pointerMove(card, { clientX: 180, clientY: 220, pointerId: 1 });
    fireEvent.pointerUp(card, { clientX: 180, clientY: 220, pointerId: 1 });

    expect(card.style.left).not.toBe(startLeft);
    expect(card.style.top).not.toBe(startTop);
    expect(Number.parseInt(card.style.left, 10)).toBeLessThan(300);
    expect(Number.parseInt(card.style.top, 10)).toBeGreaterThan(150);
  });

  test("uma posição salva em tela maior volta para dentro da tela", () => {
    window.localStorage.setItem("dvinte:panel:dice-result", JSON.stringify({ x: 1200, y: 900 }));
    renderCard();
    const card = screen.getByTestId("dice-result-card");
    expect(Number.parseInt(card.style.left, 10)).toBeLessThan(768 - 200);
    expect(Number.parseInt(card.style.top, 10)).toBeLessThan(568 - 100);
  });

  test("exibe teste de resistência com modificadores discriminados e selo RESISTIU/IMUNE", () => {
    const saveStage: DiceStage = {
      kind: "save",
      dice: [{ sides: 20, value: 14 }],
      bonus: 5,
      total: 19,
      dc: 15,
      outcome: "success",
      label: "Milo · Reflexos (Bola de Fogo)",
      modifiers: [
        { label: "base", value: 3 },
        { label: "Destreza", value: 2 },
      ],
    };
    const { rerender } = render(
      <div style={{ position: "relative", width: 800, height: 600 }}>
        <DiceResultCard batch={{ ...batch, stages: [saveStage] }} stages={[saveStage]} zone={zone} />
      </div>,
    );
    expect(screen.getByText("Milo · Reflexos (Bola de Fogo)")).toBeTruthy();
    expect(screen.getByText("1d20 (14) + 5 = 19 vs CD 15")).toBeTruthy();
    expect(screen.getByText("base +3 · Destreza +2")).toBeTruthy();
    expect(screen.getByText("RESISTIU")).toBeTruthy();

    const immuneStage: DiceStage = {
      kind: "save",
      dice: [],
      bonus: 0,
      total: 0,
      dc: 12,
      outcome: "immune",
      label: "Lyra · Fortitude (Carniçal · Paralisia)",
      appliedSummary: "elfo imune",
    };
    rerender(
      <div style={{ position: "relative", width: 800, height: 600 }}>
        <DiceResultCard batch={{ ...batch, stages: [immuneStage] }} stages={[immuneStage]} zone={zone} />
      </div>,
    );
    expect(screen.getByText("Imune (elfo imune)")).toBeTruthy();
    expect(screen.getByText("IMUNE")).toBeTruthy();
  });

  test("exibe o rótulo da confirmação quando o crítico não confirma no card e na linha compacta", () => {
    const hitAttack: DiceStage = {
      ...attack,
      bonus: 5,
      total: 25,
      dc: 21,
      outcome: "hit",
      label: "Legolas ataca Licantropo-urso",
    };
    const failedConfirm: DiceStage = {
      kind: "confirm",
      dice: [{ sides: 20, value: 9 }],
      bonus: 5,
      total: 14,
      dc: 21,
      outcome: "fail",
      label: "Crítico não confirmado",
    };
    const damage: DiceStage = {
      kind: "damage",
      dice: [{ sides: 8, value: 3 }],
      bonus: 1,
      total: 4,
      dealt: 0,
      drLabel: "RD 10/prata",
      label: "Dano",
    };
    const stages = [hitAttack, failedConfirm, damage];
    render(
      <div style={{ position: "relative", width: 800, height: 600 }}>
        <DiceResultCard batch={{ ...batch, stages }} stages={stages} zone={zone} />
        <DiceResultLine stages={stages} />
      </div>,
    );
    expect(screen.getByText("Crítico não confirmado: 1d20 (9) + 5 = 14 vs CA 21")).toBeTruthy();
    expect(screen.getByText(/Crítico não confirmado \(14\)/)).toBeTruthy();
    expect(screen.getAllByText("ACERTO")).toHaveLength(2);
  });

  test("exibe falha em Fortitude contra veneno com 1 natural e estágio de dano de DES (1d6), sem mostrar RESISTIU quando CD é oculta", () => {
    const failedSave: DiceStage = {
      kind: "save",
      dice: [{ sides: 20, value: 1 }],
      bonus: 18,
      total: 19,
      dc: 15,
      natural: 1,
      outcome: "fail",
      label: "Ogro · Fortitude (Dino Sauro · Veneno de Fleshraker (Ext))",
      modifiers: [{ label: "Fortitude", value: 18 }],
    };
    const poisonDmg: DiceStage = {
      kind: "damage",
      dice: [{ sides: 6, value: 4 }],
      bonus: 0,
      total: 4,
      label: "Veneno (dano DES)",
    };
    const { rerender } = render(
      <div style={{ position: "relative", width: 800, height: 600 }}>
        <DiceResultCard batch={{ ...batch, stages: [failedSave, poisonDmg] }} stages={[failedSave, poisonDmg]} zone={zone} />
        <DiceResultLine stages={[failedSave, poisonDmg]} />
      </div>,
    );
    expect(screen.getByText("1d20 (1) + 18 = 19 vs CD 15 · 1 natural")).toBeTruthy();
    expect(screen.getByText("Veneno (dano DES): 1d6 (4) = 4")).toBeTruthy();
    expect(screen.getAllByText("FALHOU")).toHaveLength(2);
    expect(screen.queryByText("RESISTIU")).toBeNull();

    // Save redigido (sem dc e outcome undefined) não fabrica selo RESISTIU
    const secretSave: DiceStage = {
      kind: "save",
      dice: [{ sides: 20, value: 7 }],
      bonus: 5,
      total: 12,
      label: "Ogro · Fortitude",
    };
    rerender(
      <div style={{ position: "relative", width: 800, height: 600 }}>
        <DiceResultCard batch={{ ...batch, stages: [secretSave, poisonDmg] }} stages={[secretSave, poisonDmg]} zone={zone} />
      </div>,
    );
    expect(screen.queryByText("RESISTIU")).toBeNull();
    expect(screen.getByText("Veneno (dano DES): 1d6 (4) = 4")).toBeTruthy();
  });
});
