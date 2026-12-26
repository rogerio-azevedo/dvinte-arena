/**
 * @vitest-environment jsdom
 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import type { CombatState } from "@/lib/rules/types";
import type { AttackFx } from "@/lib/game/attack-fx";
import { MonsterTokenShowcase } from "./MonsterTokenShowcase";

vi.mock("next/dynamic", () => ({
  default: () => ({ combat, fx, inspectionView }: { combat: CombatState; fx: AttackFx[]; inspectionView?: boolean }) => {
    const monster = combat.combatants.find((unit) => unit.team === "monsters");
    return (
      <div
        data-testid="showcase-board"
        data-actor={monster?.id}
        data-mini={monster?.miniId}
        data-hero={combat.combatants.find(unit => unit.team === "party")?.miniId}
        data-inspection-view={String(inspectionView)}
        data-size={monster?.size}
        data-fx-actor={fx[0]?.actorId}
        data-fx-kind={fx[0]?.attackKind}
        data-fx-target={fx[0]?.targetId}
        data-move-actor={combat.lastMove?.actorId}
        data-killed={fx[0]?.killed}
        data-position={JSON.stringify(monster?.position)}
      />
    );
  },
}));

afterEach(cleanup);

function findButton(label: string | RegExp): HTMLButtonElement {
  const buttons = Array.from(document.querySelectorAll("button"));
  const match =
    typeof label === "string"
      ? buttons.find((btn) => (btn.textContent ?? "").trim() === label)
      : buttons.find((btn) => label.test((btn.textContent ?? "").trim()));
  if (!match) throw new Error(`Button not found: ${String(label)}`);
  return match;
}

describe("MonsterTokenShowcase", { timeout: 25_000 }, () => {
  test("switches directly between new GLBs and targets the correct animation actor", () => {
    render(<MonsterTokenShowcase />);
    const board = screen.getByTestId("showcase-board");
    expect(board.getAttribute("data-hero")).toBe("knight");
    expect(board.getAttribute("data-inspection-view")).toBe("true");
    const cases = [
      { label: /Hobgoblin Capataz/, token: "hobgoblin-capataz", mini: "hobgoblin-1st-level-warrior", attack: "Sword_Shield_Slash", kind: "melee", size: "medium" },
      { label: /Carniçal/, token: "carnical", mini: "ghoul", attack: "Claw_Swipe", kind: "natural", size: "medium" },
      { label: /Aranha Gigante/, token: "aranha-gigante", mini: "monstrous-spider-medium", attack: "Attack", kind: "natural", size: "medium" },
      { label: /Predadora da Floresta/, token: "predadora-da-floresta", mini: "monstrous-spider-large", attack: "Attack", kind: "natural", size: "large" },
      { label: /Lobo Atroz/, token: "lobo-atroz", mini: "dire-wolf", attack: "Attack", kind: "natural", size: "large" },
      { label: /Esqueleto da Vigília/, token: "esqueleto-da-vigilia", mini: "human-warrior-skeleton", attack: "Attack", kind: "melee", size: "medium" },
    ];
    for (const entry of [...cases, cases[0]]) {
      fireEvent.click(findButton(entry.label));
      expect(board.getAttribute("data-actor")).toBe(`preview-monster-${entry.token}`);
      expect(board.getAttribute("data-mini")).toBe(entry.mini);
      expect(board.getAttribute("data-size")).toBe(entry.size);
      fireEvent.click(findButton("Mover"));
      expect(board.getAttribute("data-move-actor")).toBe(board.getAttribute("data-actor"));
      fireEvent.click(findButton("Atacar"));
      expect(board.getAttribute("data-fx-actor")).toBe(board.getAttribute("data-actor"));
      expect(board.getAttribute("data-fx-kind")).toBe(entry.kind);
      expect(screen.getByRole("status").textContent).toContain(entry.attack);
      fireEvent.click(findButton("Reagir (Hit)"));
      expect(board.getAttribute("data-fx-target")).toBe(board.getAttribute("data-actor"));
    }
    fireEvent.click(findButton("Fallback genérico"));
    expect(board.getAttribute("data-mini")).toBe("prismatic-dragon-young-adult");
    fireEvent.click(findButton(/Aranha Gigante/));
    expect(board.getAttribute("data-mini")).toBe("monstrous-spider-medium");
  });

  test("switches through the three lote 2 miniatures and preserves the 3×3 cube in the inspection", () => {
    render(<MonsterTokenShowcase />);
    const board = screen.getByTestId("showcase-board");
    for (const [label, miniId, size, cue] of [
      [/Gárgula/, "gargoyle", "medium", 834],
      [/Cubo Gelatinoso/, "gelatinous-cube", "huge", 678],
      [/Gelatina Ocre/, "ochre-jelly", "large", 742],
      [/Gárgula/, "gargoyle", "medium", 834],
    ] as const) {
      fireEvent.click(findButton(label));
      expect(board.getAttribute("data-mini")).toBe(miniId);
      expect(board.getAttribute("data-size")).toBe(size);
      fireEvent.click(findButton("Mover"));
      expect(board.getAttribute("data-move-actor")).toBe(board.getAttribute("data-actor"));
      if (size === "huge") expect(JSON.parse(board.getAttribute("data-position")!)).toEqual({ x: 3, y: 1 });
      fireEvent.click(findButton("Atacar"));
      expect(board.getAttribute("data-fx-actor")).toBe(board.getAttribute("data-actor"));
      expect(screen.getByRole("status").textContent).toContain(`${cue} ms`);
      fireEvent.click(findButton("Morrer"));
      expect(board.getAttribute("data-killed")).toBe("true");
      expect(screen.getByRole("status").textContent).toContain("Death");
    }
    fireEvent.change(screen.getByRole("searchbox", { name: "Buscar miniatura" }), { target: { value: "gargula" } });
    expect(findButton(/Gárgula.*Voo/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Gelatina Ocre/ })).toBeNull();
    fireEvent.change(screen.getByRole("searchbox", { name: "Buscar miniatura" }), { target: { value: "" } });
    fireEvent.change(screen.getByRole("combobox", { name: "Porte" }), { target: { value: "huge" } });
    expect(findButton(/Cubo Gelatinoso/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Gárgula/ })).toBeNull();
  });

  test("inspeciona as variantes narrativas sem remapear os originais e testa os mortos-vivos canônicos", () => {
    render(<MonsterTokenShowcase />);
    const board = screen.getByTestId("showcase-board");
    for (const [label, id, miniId, size, cue] of [
      [/Guardião Kobold/, "guardiao-kobold", "guardiao-kobold", "small", 640],
      [/Capitão Orc/, "capitao-orc", "capitao-orc", "medium", 840],
      [/Zumbi Humano/, "zumbi-humano", "human-commoner-zombie", "medium", 875],
      [/Espectro/, "espectro", "spectre", "medium", 770],
      [/Guardião Kobold/, "guardiao-kobold", "guardiao-kobold", "small", 640],
    ] as const) {
      fireEvent.click(findButton(label));
      expect(board.getAttribute("data-mini")).toBe(miniId);
      expect(board.getAttribute("data-size")).toBe(size);
      expect(board.getAttribute("data-actor")).toBe(`preview-monster-${id}`);
      fireEvent.click(findButton("Mover"));
      expect(board.getAttribute("data-move-actor")).toBe(board.getAttribute("data-actor"));
      fireEvent.click(findButton("Atacar"));
      expect(board.getAttribute("data-fx-actor")).toBe(board.getAttribute("data-actor"));
      expect(screen.getByRole("status").textContent).toContain(`${cue} ms`);
      fireEvent.click(findButton("Morrer"));
      expect(board.getAttribute("data-killed")).toBe("true");
      expect(screen.getByRole("status").textContent).toContain("Death");
    }
    fireEvent.change(screen.getByRole("searchbox", { name: "Buscar miniatura" }), { target: { value: "guardiao" } });
    expect(findButton(/Guardião Kobold/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Kobold Escama de Cobre/ })).toBeNull();
  });

  test("shows the three final artwork IDs distinctly, including the staff's visual spell cue", () => {
    render(<MonsterTokenShowcase />);
    const board = screen.getByTestId("showcase-board");
    for (const [label, id, size, kind, cue] of [
      [/Sineiro Corrompido/, "sineiro-corrompido", "medium", "ranged-touch", 928],
      [/Guardião de Bronze/, "guardiao-de-bronze", "large", "natural", 1015],
      [/Guardião do Abismo/, "guardiao-do-abismo", "huge", "natural", 1434],
      [/Sineiro Corrompido/, "sineiro-corrompido", "medium", "ranged-touch", 928],
    ] as const) {
      const card = findButton(label);
      expect(card.textContent).toContain("Arte de campanha");
      fireEvent.click(card);
      expect(board.getAttribute("data-mini")).toBe(id);
      expect(board.getAttribute("data-size")).toBe(size);
      expect(board.getAttribute("data-actor")).toBe(`preview-monster-${id}`);
      fireEvent.click(findButton("Mover"));
      expect(board.getAttribute("data-move-actor")).toBe(board.getAttribute("data-actor"));
      fireEvent.click(findButton("Atacar"));
      expect(board.getAttribute("data-fx-kind")).toBe(kind);
      expect(board.getAttribute("data-fx-actor")).toBe(board.getAttribute("data-actor"));
      expect(screen.getByRole("status").textContent).toContain(`${cue} ms`);
      if (kind === "ranged-touch") expect(screen.getByRole("status").textContent).toContain("Spell_Origin");
      fireEvent.click(findButton("Morrer"));
      expect(board.getAttribute("data-killed")).toBe("true");
      expect(screen.getByRole("status").textContent).toContain("Death");
    }
  });

  test("inspeciona a mordida do Mímico adulto sem iniciar o palco em disfarce", () => {
    render(<MonsterTokenShowcase />);
    const board = screen.getByTestId("showcase-board");
    fireEvent.change(screen.getByRole("searchbox", { name: "Buscar miniatura" }), { target: { value: "mimico" } });
    fireEvent.click(findButton(/Mímico de Caixote/));
    expect(board.getAttribute("data-mini")).toBe("mimic");
    expect(board.getAttribute("data-size")).toBe("large");
    expect(screen.getByRole("status").textContent).toContain("(Idle)");
    fireEvent.click(findButton("Atacar"));
    expect(board.getAttribute("data-fx-kind")).toBe("natural");
    expect(screen.getByRole("status").textContent).toContain("638 ms");
    expect(screen.getByText(/Disguise, Reveal \(na ficha\)/)).toBeTruthy();
  });

  test("switches directly across Bugbear, Ettercap, Troll, and Minotauro with correct footprints and cues", () => {
    render(<MonsterTokenShowcase />);
    const board = screen.getByTestId("showcase-board");
    for (const [label, id, miniId, size, kind, cue] of [
      [/Bugbear Mercenário/, "bugbear-mercenario", "bugbear", "medium", "melee", 467],
      [/Ettercap das Teias/, "ettercap-das-teias", "ettercap", "medium", "natural", 440],
      [/Troll das Ruínas/, "troll-das-ruinas", "troll", "large", "natural", 464],
      [/Minotauro da Passagem/, "minotauro-da-passagem", "minotaur", "large", "melee", 486],
      [/Bugbear Mercenário/, "bugbear-mercenario", "bugbear", "medium", "melee", 467],
    ] as const) {
      fireEvent.click(findButton(label));
      expect(board.getAttribute("data-actor")).toBe(`preview-monster-${id}`);
      expect(board.getAttribute("data-mini")).toBe(miniId);
      expect(board.getAttribute("data-size")).toBe(size);
      fireEvent.click(findButton("Mover"));
      expect(board.getAttribute("data-move-actor")).toBe(board.getAttribute("data-actor"));
      fireEvent.click(findButton("Atacar"));
      expect(board.getAttribute("data-fx-actor")).toBe(board.getAttribute("data-actor"));
      expect(board.getAttribute("data-fx-kind")).toBe(kind);
      expect(screen.getByRole("status").textContent).toContain(`${cue} ms`);
      fireEvent.click(findButton("Reagir (Hit)"));
      expect(board.getAttribute("data-fx-target")).toBe(board.getAttribute("data-actor"));
      fireEvent.click(findButton("Morrer"));
      expect(board.getAttribute("data-killed")).toBe("true");
      expect(screen.getByRole("status").textContent).toContain("Death");
    }
  });

  test("switches directly across Coruja-urso, Harpia, Medusa, and Monte ambulante with correct footprints and cues", () => {
    render(<MonsterTokenShowcase />);
    const board = screen.getByTestId("showcase-board");
    for (const [label, id, miniId, size, kind, cue] of [
      [/Coruja-urso/, "coruja-urso", "owlbear", "large", "natural", "441 ms"],
      [/^Harpia\s*Médio/, "harpia", "harpy", "medium", "melee", "424 ms"],
      [/Medusa/, "medusa", "medusa", "medium", "ranged", "565 ms"],
      [/Monte ambulante/, "monte-ambulante", "shambling-mound", "large", "natural", "519 ms"],
      [/Coruja-urso/, "coruja-urso", "owlbear", "large", "natural", "441 ms"],
    ] as const) {
      fireEvent.click(findButton(label));
      expect(board.getAttribute("data-actor")).toBe(`preview-monster-${id}`);
      expect(board.getAttribute("data-mini")).toBe(miniId);
      expect(board.getAttribute("data-size")).toBe(size);
      fireEvent.click(findButton("Mover"));
      expect(board.getAttribute("data-move-actor")).toBe(board.getAttribute("data-actor"));
      fireEvent.click(findButton("Atacar"));
      expect(board.getAttribute("data-fx-actor")).toBe(board.getAttribute("data-actor"));
      expect(board.getAttribute("data-fx-kind")).toBe(kind);
      expect(screen.getByRole("status").textContent).toContain(cue);
      if (kind === "ranged") {
        expect(screen.getByRole("status").textContent).toContain("Arrow_Origin");
      }
      fireEvent.click(findButton("Reagir (Hit)"));
      expect(board.getAttribute("data-fx-target")).toBe(board.getAttribute("data-actor"));
      fireEvent.click(findButton("Morrer"));
      expect(board.getAttribute("data-killed")).toBe("true");
      expect(screen.getByRole("status").textContent).toContain("Death");
    }
  });

  test("switches directly across Múmia, Wight, Bodak, and Mohrg with correct footprints and cues", () => {
    render(<MonsterTokenShowcase />);
    const board = screen.getByTestId("showcase-board");
    for (const [label, id, miniId, size, kind, cue] of [
      [/Múmia/, "mumia", "mummy", "medium", "natural", "509 ms"],
      [/Wight/, "wight", "wight", "medium", "natural", "417 ms"],
      [/Bodak/, "bodak", "bodak", "medium", "natural", "412 ms"],
      [/Mohrg/, "mohrg", "mohrg", "medium", "natural", "412 ms"],
      [/Múmia/, "mumia", "mummy", "medium", "natural", "509 ms"],
    ] as const) {
      fireEvent.click(findButton(label));
      expect(board.getAttribute("data-actor")).toBe(`preview-monster-${id}`);
      expect(board.getAttribute("data-mini")).toBe(miniId);
      expect(board.getAttribute("data-size")).toBe(size);
      fireEvent.click(findButton("Mover"));
      expect(board.getAttribute("data-move-actor")).toBe(board.getAttribute("data-actor"));
      fireEvent.click(findButton("Atacar"));
      expect(board.getAttribute("data-fx-actor")).toBe(board.getAttribute("data-actor"));
      expect(board.getAttribute("data-fx-kind")).toBe(kind);
      expect(screen.getByRole("status").textContent).toContain(cue);
      fireEvent.click(findButton("Reagir (Hit)"));
      expect(board.getAttribute("data-fx-target")).toBe(board.getAttribute("data-actor"));
      fireEvent.click(findButton("Morrer"));
      expect(board.getAttribute("data-killed")).toBe("true");
      expect(screen.getByRole("status").textContent).toContain("Death");
    }
  });

  test("switches directly across Cão Infernal, Barghest, Diabo das Correntes, and Vrock with correct footprints and cues", () => {
    render(<MonsterTokenShowcase />);
    const board = screen.getByTestId("showcase-board");
    for (const [label, id, miniId, size, kind, cue] of [
      [/Cão Infernal/, "cao-infernal", "hellhound", "medium", "natural", "426 ms"],
      [/Barghest/, "barghest", "barghest", "medium", "natural", "432 ms"],
      [/Diabo das Correntes/, "diabo-das-correntes", "chain-devil", "medium", "melee", "444 ms"],
      [/Vrock/, "vrock", "vrock", "large", "natural", "461 ms"],
      [/Cão Infernal/, "cao-infernal", "hellhound", "medium", "natural", "426 ms"],
    ] as const) {
      fireEvent.click(findButton(label));
      expect(board.getAttribute("data-actor")).toBe(`preview-monster-${id}`);
      expect(board.getAttribute("data-mini")).toBe(miniId);
      expect(board.getAttribute("data-size")).toBe(size);
      fireEvent.click(findButton("Mover"));
      expect(board.getAttribute("data-move-actor")).toBe(board.getAttribute("data-actor"));
      fireEvent.click(findButton("Atacar"));
      expect(board.getAttribute("data-fx-actor")).toBe(board.getAttribute("data-actor"));
      expect(board.getAttribute("data-fx-kind")).toBe(kind);
      expect(screen.getByRole("status").textContent).toContain(cue);
      fireEvent.click(findButton("Reagir (Hit)"));
      expect(board.getAttribute("data-fx-target")).toBe(board.getAttribute("data-actor"));
      fireEvent.click(findButton("Morrer"));
      expect(board.getAttribute("data-killed")).toBe("true");
      expect(screen.getByRole("status").textContent).toContain("Death");
    }
  });

  test("switches directly across Lote 01 equids and bears with correct footprints and cues", () => {
    render(<MonsterTokenShowcase />);
    const board = screen.getByTestId("showcase-board");
    for (const [label, id, size, cue] of [
      [/Cavalo leve/, "horse-light", "large", "510 ms"],
      [/Cavalo pesado/, "horse-heavy", "large", "550 ms"],
      [/Mula/, "mule", "large", "500 ms"],
      [/Cavalo de guerra leve/, "warhorse-light", "large", "515 ms"],
      [/Cavalo de guerra pesado/, "warhorse-heavy", "large", "560 ms"],
      [/Urso negro/, "bear-black", "medium", "470 ms"],
      [/Urso pardo/, "bear-brown", "large", "520 ms"],
      [/Urso polar/, "bear-polar", "large", "525 ms"],
      [/Urso atroz/, "dire-bear", "large", "545 ms"],
      [/Urso lendário/, "legendary-bear", "large", "560 ms"],
      [/Cavalo leve/, "horse-light", "large", "510 ms"],
    ] as const) {
      fireEvent.click(findButton(label));
      expect(board.getAttribute("data-actor")).toBe(`preview-monster-${id}`);
      expect(board.getAttribute("data-mini")).toBe(id);
      expect(board.getAttribute("data-size")).toBe(size);
      fireEvent.click(findButton("Mover"));
      expect(board.getAttribute("data-move-actor")).toBe(board.getAttribute("data-actor"));
      fireEvent.click(findButton("Atacar"));
      expect(board.getAttribute("data-fx-actor")).toBe(board.getAttribute("data-actor"));
      expect(board.getAttribute("data-fx-kind")).toBe("natural");
      expect(screen.getByRole("status").textContent).toContain(cue);
      fireEvent.click(findButton("Morrer"));
      expect(board.getAttribute("data-killed")).toBe("true");
      expect(screen.getByRole("status").textContent).toContain("Death");
    }
  });

  test("switches directly across Lote 02 felines and prehistoric beasts with correct footprints and cues", () => {
    render(<MonsterTokenShowcase />);
    const board = screen.getByTestId("showcase-board");
    for (const [label, id, size, cue] of [
      [/^Guepardo\s*Médio/, "cheetah", "medium", "430 ms"],
      [/^Leopardo\s*Médio/, "leopard", "medium", "455 ms"],
      [/^Leão\s*Grande/, "lion", "large", "495 ms"],
      [/^Tigre\s*Grande/, "tiger", "large", "505 ms"],
      [/^Leão atroz\s*Grande/, "dire-lion", "large", "530 ms"],
      [/^Tigre atroz\s*Grande/, "dire-tiger", "large", "540 ms"],
      [/^Tigre lendário\s*Grande/, "legendary-tiger", "large", "550 ms"],
      [/^Deinonychus\s*Médio/, "deinonychus", "medium", "470 ms"],
      [/^Megaraptor\s*Grande/, "megaraptor", "large", "540 ms"],
      [/^Elasmossauro\s*Enorme/, "elasmosaurus", "huge", "560 ms"],
      [/^Guepardo\s*Médio/, "cheetah", "medium", "430 ms"],
    ] as const) {
      fireEvent.click(findButton(label));
      expect(board.getAttribute("data-actor")).toBe(`preview-monster-${id}`);
      expect(board.getAttribute("data-mini")).toBe(id);
      expect(board.getAttribute("data-size")).toBe(size);
      fireEvent.click(findButton("Atacar"));
      expect(board.getAttribute("data-fx-actor")).toBe(board.getAttribute("data-actor"));
      expect(screen.getByRole("status").textContent).toContain(cue);
      fireEvent.click(findButton("Morrer"));
      expect(board.getAttribute("data-killed")).toBe("true");
    }
  });

  test("switches directly across Lote 03 dinosaurs, sharks, and snakes with correct footprints and cues", () => {
    render(<MonsterTokenShowcase />);
    const board = screen.getByTestId("showcase-board");
    for (const [label, id, size, cue] of [
      [/^Tiranossauro\s*Enorme/, "tyrannosaurus", "huge", "580 ms"],
      [/^Tricerátops\s*Enorme/, "triceratops", "huge", "570 ms"],
      [/^Tubarão médio\s*Médio/, "shark-medium", "medium", "430 ms"],
      [/^Tubarão grande\s*Grande/, "shark-large", "large", "475 ms"],
      [/^Tubarão enorme\s*Enorme/, "shark-huge", "huge", "530 ms"],
      [/^Tubarão atroz\s*Enorme/, "dire-shark", "huge", "560 ms"],
      [/^Víbora média\s*Médio/, "snake-medium-viper", "medium", "420 ms"],
      [/^Cobra constritora\s*Médio/, "constrictor-snake", "medium", "460 ms"],
      [/^Víbora grande\s*Grande/, "snake-large-viper", "large", "480 ms"],
      [/^Víbora enorme\s*Enorme/, "snake-huge-viper", "huge", "530 ms"],
      [/^Tiranossauro\s*Enorme/, "tyrannosaurus", "huge", "580 ms"],
    ] as const) {
      fireEvent.click(findButton(label));
      expect(board.getAttribute("data-actor")).toBe(`preview-monster-${id}`);
      expect(board.getAttribute("data-mini")).toBe(id);
      expect(board.getAttribute("data-size")).toBe(size);
      fireEvent.click(findButton("Atacar"));
      expect(board.getAttribute("data-fx-actor")).toBe(board.getAttribute("data-actor"));
      expect(screen.getByRole("status").textContent).toContain(cue);
      fireEvent.click(findButton("Morrer"));
      expect(board.getAttribute("data-killed")).toBe("true");
    }
  });

  test("switches directly across Lote 04 fauna and bat swarm with correct footprints and cues", () => {
    render(<MonsterTokenShowcase />);
    const board = screen.getByTestId("showcase-board");
    for (const [label, id, size, cue] of [
      [/^Cobra constritora gigante\s*Enorme/, "constrictor-snake-giant", "huge", "530 ms"],
      [/^Símio\s*Grande/, "ape", "large", "495 ms"],
      [/^Baleia de barbatana\s*Imenso/, "baleen-whale", "gargantuan", "590 ms"],
      [/^Enxame de morcegos\s*Diminuto/, "bat-swarm", "diminutive", "430 ms"],
      [/^Bisão\s*Grande/, "bison", "large", "530 ms"],
      [/^Javali\s*Médio/, "boar", "medium", "455 ms"],
      [/^Cachalote\s*Imenso/, "cachalot-whale", "gargantuan", "600 ms"],
      [/^Camelo\s*Grande/, "camel", "large", "515 ms"],
      [/^Crocodilo\s*Médio/, "crocodile", "medium", "460 ms"],
      [/^Crocodilo gigante\s*Enorme/, "crocodile-giant", "huge", "540 ms"],
      [/^Símio\s*Grande/, "ape", "large", "495 ms"],
    ] as const) {
      fireEvent.click(findButton(label));
      expect(board.getAttribute("data-actor")).toBe(`preview-monster-${id}`);
      expect(board.getAttribute("data-mini")).toBe(id);
      expect(board.getAttribute("data-size")).toBe(size);
      fireEvent.click(findButton("Atacar"));
      expect(board.getAttribute("data-fx-actor")).toBe(board.getAttribute("data-actor"));
      expect(screen.getByRole("status").textContent).toContain(cue);
      fireEvent.click(findButton("Morrer"));
      expect(board.getAttribute("data-killed")).toBe("true");
    }
  });

  test("switches directly across Lote 05 beasts, elephant, and manta ray with correct footprints and cues", () => {
    render(<MonsterTokenShowcase />);
    const board = screen.getByTestId("showcase-board");
    for (const [label, id, size, cue] of [
      [/^Símio atroz\s*Grande/, "dire-ape", "large", "520 ms"],
      [/^Texugo atroz\s*Médio/, "dire-badger", "medium", "445 ms"],
      [/^Javali atroz\s*Grande/, "dire-boar", "large", "525 ms"],
      [/^Doninha atroz\s*Médio/, "dire-weasel", "medium", "415 ms"],
      [/^Carcaju atroz\s*Grande/, "dire-wolverine", "large", "495 ms"],
      [/^Cão de montaria\s*Médio/, "dog-riding", "medium", "445 ms"],
      [/^Elefante\s*Enorme/, "elephant", "huge", "590 ms"],
      [/^Hiena\s*Médio/, "hyena", "medium", "440 ms"],
      [/^Lagarto monitor\s*Médio/, "lizard-monitor", "medium", "455 ms"],
      [/^Raia-manta\s*Grande/, "manta-ray", "large", "480 ms"],
      [/^Elefante\s*Enorme/, "elephant", "huge", "590 ms"],
    ] as const) {
      fireEvent.click(findButton(label));
      expect(board.getAttribute("data-actor")).toBe(`preview-monster-${id}`);
      expect(board.getAttribute("data-mini")).toBe(id);
      expect(board.getAttribute("data-size")).toBe(size);
      fireEvent.click(findButton("Atacar"));
      expect(board.getAttribute("data-fx-actor")).toBe(board.getAttribute("data-actor"));
      expect(screen.getByRole("status").textContent).toContain(cue);
      fireEvent.click(findButton("Morrer"));
      expect(board.getAttribute("data-killed")).toBe("true");
    }
  });

  test("switches directly across Lote 06 aquatic, swarm, rhino, roc, wolverine, and 6-headed hydra with correct footprints and cues", () => {
    render(<MonsterTokenShowcase />);
    const board = screen.getByTestId("showcase-board");
    for (const [label, id, size, cue] of [
      [/^Polvo\s*Pequeno/, "octopus", "small", "440 ms"],
      [/^Polvo gigante\s*Grande/, "octopus-giant", "large", "520 ms"],
      [/^Orca\s*Enorme/, "orca", "huge", "530 ms"],
      [/^Enxame de ratos\s*Miúdo/, "rat-swarm", "tiny", "410 ms"],
      [/^Rinoceronte\s*Grande/, "rhinoceros", "large", "540 ms"],
      [/^Roca\s*Imenso/, "roc", "gargantuan", "580 ms"],
      [/^Lula\s*Médio/, "squid", "medium", "450 ms"],
      [/^Lula gigante\s*Enorme/, "squid-giant", "huge", "560 ms"],
      [/^Carcaju\s*Médio/, "wolverine", "medium", "445 ms"],
      [/^Hidra de seis cabeças\s*Enorme/, "six-headed-hydra", "huge", "520 ms"],
      [/^Polvo\s*Pequeno/, "octopus", "small", "440 ms"],
    ] as const) {
      fireEvent.click(findButton(label));
      expect(board.getAttribute("data-actor")).toBe(`preview-monster-${id}`);
      expect(board.getAttribute("data-mini")).toBe(id);
      expect(board.getAttribute("data-size")).toBe(size);
      fireEvent.click(findButton("Atacar"));
      expect(board.getAttribute("data-fx-actor")).toBe(board.getAttribute("data-actor"));
      expect(screen.getByRole("status").textContent).toContain(cue);
      fireEvent.click(findButton("Morrer"));
      expect(board.getAttribute("data-killed")).toBe("true");
    }
  });

  test("switches directly across Lote 07 hydras (7-12) and winged sphinxes with correct footprints and cues", () => {
    render(<MonsterTokenShowcase />);
    const board = screen.getByTestId("showcase-board");
    for (const [label, id, size, cue] of [
      [/^Hidra de sete cabeças\s*Enorme/, "seven-headed-hydra", "huge", "525 ms"],
      [/^Hidra de oito cabeças\s*Enorme/, "eight-headed-hydra", "huge", "530 ms"],
      [/^Hidra de nove cabeças\s*Enorme/, "nine-headed-hydra", "huge", "535 ms"],
      [/^Hidra de dez cabeças\s*Enorme/, "ten-headed-hydra", "huge", "540 ms"],
      [/^Hidra de onze cabeças\s*Enorme/, "eleven-headed-hydra", "huge", "545 ms"],
      [/^Hidra de doze cabeças\s*Enorme/, "twelve-headed-hydra", "huge", "550 ms"],
      [/^Hieracosfinge\s*Grande/, "hieracosphinx", "large", "475 ms"],
      [/^Criosfinge\s*Grande/, "criosphinx", "large", "505 ms"],
      [/^Ginosfinge\s*Grande/, "gynosphinx", "large", "495 ms"],
      [/^Androsfinge\s*Grande/, "androsphinx", "large", "525 ms"],
      [/^Androsfinge\s*Grande/, "androsphinx", "large", "525 ms"],
    ] as const) {
      fireEvent.click(findButton(label));
      expect(board.getAttribute("data-actor")).toBe(`preview-monster-${id}`);
      expect(board.getAttribute("data-mini")).toBe(id);
      expect(board.getAttribute("data-size")).toBe(size);
      fireEvent.click(findButton("Atacar"));
      expect(board.getAttribute("data-fx-actor")).toBe(board.getAttribute("data-actor"));
      expect(screen.getByRole("status").textContent).toContain(cue);
      fireEvent.click(findButton("Morrer"));
      expect(board.getAttribute("data-killed")).toBe("true");
    }
  });

  test("switches directly across Lote 08 magical beasts with correct footprints and cues", () => {
    render(<MonsterTokenShowcase />);
    const board = screen.getByTestId("showcase-board");
    for (const [label, id, size, cue] of [
      [/^Aranea\s*Médio/, "aranea", "medium", "450 ms"],
      [/^Behir\s*Enorme/, "behir", "huge", "540 ms"],
      [/^Cão teleporte\s*Médio/, "blink-dog", "medium", "430 ms"],
      [/^Corcel celestial clérigo de 7º nível\s*Grande/, "celestial-charger-7th-level-cleric", "large", "525 ms"],
      [/^Cocatriz\s*Pequeno/, "cockatrice", "small", "435 ms"],
      [/^Manto negro\s*Pequeno/, "darkmantle", "small", "440 ms"],
      [/^Digeridor\s*Médio/, "digester", "medium", "470 ms"],
      [/^Dragão-leão\s*Grande/, "dragonne", "large", "515 ms"],
      [/^Águia gigante\s*Grande/, "eagle-giant", "large", "495 ms"],
      [/^Saqueador etéreo\s*Médio/, "ethereal-marauder", "medium", "465 ms"],
      [/^Aranea\s*Médio/, "aranea", "medium", "450 ms"],
    ] as const) {
      fireEvent.click(findButton(label));
      expect(board.getAttribute("data-actor")).toBe(`preview-monster-${id}`);
      expect(board.getAttribute("data-mini")).toBe(id);
      expect(board.getAttribute("data-size")).toBe(size);
      fireEvent.click(findButton("Atacar"));
      expect(board.getAttribute("data-fx-actor")).toBe(board.getAttribute("data-actor"));
      expect(screen.getByRole("status").textContent).toContain(cue);
      fireEvent.click(findButton("Morrer"));
      expect(board.getAttribute("data-killed")).toBe("true");
    }
  });

  test("switches directly across Lote 09 frost worm, girallon, gorgon, kraken, and magical beasts with correct footprints and cues", () => {
    render(<MonsterTokenShowcase />);
    const board = screen.getByTestId("showcase-board");
    for (const [label, id, size, cue] of [
      [/^Verme do gelo\s*Enorme/, "frost-worm", "huge", "560 ms"],
      [/^Girallon\s*Grande/, "girallon", "large", "505 ms"],
      [/^Górgona\s*Grande/, "gorgon", "large", "530 ms"],
      [/^Glutão cinzento\s*Enorme/, "gray-glutton", "huge", "545 ms"],
      [/^Rasgador cinzento\s*Grande/, "gray-render", "large", "525 ms"],
      [/^Enxame de vespas infernais\s*Diminuto/, "hellwasp-swarm", "diminutive", "420 ms"],
      [/^Hipogrifo\s*Grande/, "hippogriff", "large", "490 ms"],
      [/^Corcel grisalho\s*Grande/, "hoary-steed", "large", "515 ms"],
      [/^Kraken\s*Imenso/, "kraken", "gargantuan", "600 ms"],
      [/^Krenshar\s*Médio/, "krenshar", "medium", "440 ms"],
      [/^Kraken\s*Imenso/, "kraken", "gargantuan", "600 ms"],
    ] as const) {
      fireEvent.click(findButton(label));
      expect(board.getAttribute("data-actor")).toBe(`preview-monster-${id}`);
      expect(board.getAttribute("data-mini")).toBe(id);
      expect(board.getAttribute("data-size")).toBe(size);
      fireEvent.click(findButton("Atacar"));
      expect(board.getAttribute("data-fx-actor")).toBe(board.getAttribute("data-actor"));
      expect(screen.getByRole("status").textContent).toContain(cue);
      fireEvent.click(findButton("Morrer"));
      expect(board.getAttribute("data-killed")).toBe("true");
    }
  });

  test("switches directly across Lote 10 magical beasts with correct footprints and cues", () => {
    render(<MonsterTokenShowcase />);
    const board = screen.getByTestId("showcase-board");
    for (const [label, id, size, cue] of [
      [/^Lamia\s*Grande/, "lamia", "large", "485 ms"],
      [/^Lammasu\s*Grande/, "lammasu", "large", "515 ms"],
      [/^Coruja gigante\s*Grande/, "owl-giant", "large", "485 ms"],
      [/^Pégaso\s*Grande/, "pegasus", "large", "510 ms"],
      [/^Aranha etérea\s*Grande/, "phase-spider", "large", "485 ms"],
      [/^Marionetista\s*Minúsculo/, "puppeteer", "fine", "400 ms"],
      [/^Marionetista esfolador de carne\s*Pequeno/, "puppeteer-flesh-harrower", "small", "430 ms"],
      [/^Verme púrpura\s*Imenso/, "purple-worm", "gargantuan", "600 ms"],
      [/^Remorhaz\s*Enorme/, "remorhaz", "huge", "565 ms"],
      [/^Gato marinho\s*Grande/, "sea-cat", "large", "495 ms"],
      [/^Lamia\s*Grande/, "lamia", "large", "485 ms"],
    ] as const) {
      fireEvent.click(findButton(label));
      expect(board.getAttribute("data-actor")).toBe(`preview-monster-${id}`);
      expect(board.getAttribute("data-mini")).toBe(id);
      expect(board.getAttribute("data-size")).toBe(size);
      fireEvent.click(findButton("Atacar"));
      expect(board.getAttribute("data-fx-actor")).toBe(board.getAttribute("data-actor"));
      expect(screen.getByRole("status").textContent).toContain(cue);
      fireEvent.click(findButton("Morrer"));
      expect(board.getAttribute("data-killed")).toBe("true");
    }
  });

  test("switches directly across Lote 11 magical beasts and rat/wolf lycanthropes with correct footprints and cues", () => {
    render(<MonsterTokenShowcase />);
    const board = screen.getByTestId("showcase-board");
    for (const [label, id, size, cue] of [
      [/^Lagarto elétrico\s*Pequeno/, "shocker-lizard", "small", "420 ms"],
      [/^Come-aranhas\s*Grande/, "spider-eater", "large", "500 ms"],
      [/^Unicórnio\s*Grande/, "unicorn", "large", "505 ms"],
      [/^Lobo invernal\s*Grande/, "winter-wolf", "large", "495 ms"],
      [/^Yrthak\s*Enorme/, "yrthak", "huge", "560 ms"],
      [/^Licantropo-rato em forma de rato atroz\s*Pequeno/, "wererat-dire-rat-form", "small", "415 ms"],
      [/^Licantropo-rato em forma humana\s*Médio/, "wererat-human-form", "medium", "445 ms"],
      [/^Licantropo-rato em forma híbrida\s*Médio/, "wererat-hybrid-form", "medium", "455 ms"],
      [/^Lobisomem em forma humana\s*Médio/, "werewolf-human-form", "medium", "465 ms"],
      [/^Lobisomem em forma híbrida\s*Médio/, "werewolf-hybrid-form", "medium", "470 ms"],
      [/^Lagarto elétrico\s*Pequeno/, "shocker-lizard", "small", "420 ms"],
    ] as const) {
      fireEvent.click(findButton(label));
      expect(board.getAttribute("data-actor")).toBe(`preview-monster-${id}`);
      expect(board.getAttribute("data-mini")).toBe(id);
      expect(board.getAttribute("data-size")).toBe(size);
      fireEvent.click(findButton("Atacar"));
      expect(board.getAttribute("data-fx-actor")).toBe(board.getAttribute("data-actor"));
      expect(screen.getByRole("status").textContent).toContain(cue);
      fireEvent.click(findButton("Morrer"));
      expect(board.getAttribute("data-killed")).toBe("true");
    }
  });

  test("switches directly across Lote 12 wolf, boar, bear, and tiger lycanthropes with correct footprints and cues", () => {
    render(<MonsterTokenShowcase />);
    const board = screen.getByTestId("showcase-board");
    for (const [label, id, size, cue] of [
      [/^Lobisomem em forma de lobo\s*Médio/, "werewolf-wolf-form", "medium", "435 ms"],
      [/^Licantropo-javali em forma de javali\s*Médio/, "wereboar-boar-form", "medium", "445 ms"],
      [/^Licantropo-javali em forma humana\s*Médio/, "wereboar-human-form", "medium", "465 ms"],
      [/^Licantropo-javali em forma híbrida\s*Médio/, "wereboar-hybrid-form", "medium", "475 ms"],
      [/^Licantropo-urso em forma de urso\s*Grande/, "werebear-bear-form", "large", "505 ms"],
      [/^Licantropo-urso em forma humana\s*Médio/, "werebear-human-form", "medium", "485 ms"],
      [/^Licantropo-urso em forma híbrida\s*Grande/, "werebear-hybrid-form", "large", "525 ms"],
      [/^Licantropo-tigre em forma humana\s*Médio/, "weretiger-human-form", "medium", "470 ms"],
      [/^Licantropo-tigre em forma híbrida\s*Grande/, "weretiger-hybrid-form", "large", "500 ms"],
      [/^Licantropo-tigre em forma de tigre\s*Grande/, "weretiger-tiger-form", "large", "485 ms"],
      [/^Lobisomem em forma de lobo\s*Médio/, "werewolf-wolf-form", "medium", "435 ms"],
    ] as const) {
      fireEvent.click(findButton(label));
      expect(board.getAttribute("data-actor")).toBe(`preview-monster-${id}`);
      expect(board.getAttribute("data-mini")).toBe(id);
      expect(board.getAttribute("data-size")).toBe(size);
      fireEvent.click(findButton("Atacar"));
      expect(board.getAttribute("data-fx-actor")).toBe(board.getAttribute("data-actor"));
      expect(screen.getByRole("status").textContent).toContain(cue);
      fireEvent.click(findButton("Morrer"));
      expect(board.getAttribute("data-killed")).toBe("true");
    }
  });

  test("switches directly across Lote 13 humanoids and hill giant dire wereboar forms with correct footprints and cues", () => {
    render(<MonsterTokenShowcase />);
    const board = screen.getByTestId("showcase-board");
    for (const [label, id, size, cue] of [
      [/^Blue psion de 1º nível \(telepata\)\s*Pequeno/, "blue-1st-level-psion-telepath", "small", "430 ms"],
      [/^Drow guerreiro de 1º nível\s*Médio/, "drow-1st-level-warrior", "medium", "455 ms"],
      [/^Duergar guerreiro de 1º nível\s*Médio/, "duergar-1st-level-warrior", "medium", "465 ms"],
      [/^Gnoll\s*Médio/, "gnoll", "medium", "470 ms"],
      [/^Adepto goblin\s*Pequeno/, "goblin-adept", "small", "420 ms"],
      [/^Homem-lagarto\s*Médio/, "lizardfolk", "medium", "465 ms"],
      [/^Svirfneblin guerreiro de 1º nível\s*Pequeno/, "svirfneblin-1st-level-warrior", "small", "440 ms"],
      [/^Troglodita\s*Médio/, "troglodyte", "medium", "460 ms"],
      [/^Gigante das colinas licantropo-javali atroz em forma de javali atroz\s*Grande/, "hill-giant-dire-wereboar-dire-boar-form", "large", "510 ms"],
      [/^Gigante das colinas licantropo-javali atroz em forma de gigante\s*Grande/, "hill-giant-dire-wereboar-giant-form", "large", "535 ms"],
      [/^Gnoll\s*Médio/, "gnoll", "medium", "470 ms"],
    ] as const) {
      fireEvent.click(findButton(label));
      expect(board.getAttribute("data-actor")).toBe(`preview-monster-${id}`);
      expect(board.getAttribute("data-mini")).toBe(id);
      expect(board.getAttribute("data-size")).toBe(size);
      fireEvent.click(findButton("Atacar"));
      expect(board.getAttribute("data-fx-actor")).toBe(board.getAttribute("data-actor"));
      expect(screen.getByRole("status").textContent).toContain(cue);
      fireEvent.click(findButton("Morrer"));
      expect(board.getAttribute("data-killed")).toBe("true");
    }
  });

  test("switches directly across Lote 14 giants and monstrous centipedes with correct footprints and cues", () => {
    render(<MonsterTokenShowcase />);
    const board = screen.getByTestId("showcase-board");
    for (const [label, id, size, cue] of [
      [/^Gigante das colinas licantropo-javali atroz em forma híbrida de javali\s*Grande/, "hill-giant-dire-wereboar-hybrid-boar-form", "large", "535 ms"],
      [/^Gigante das nuvens\s*Enorme/, "cloud-giant", "huge", "575 ms"],
      [/^Ettin\s*Grande/, "ettin", "large", "530 ms"],
      [/^Meio-gigante guerreiro de 1º nível\s*Médio/, "half-giant-1st-level-warrior", "medium", "475 ms"],
      [/^Ogro bárbaro de 4º nível\s*Grande/, "ogre-4th-level-barbarian", "large", "520 ms"],
      [/^Ogro mago\s*Grande/, "ogre-mage", "large", "525 ms"],
      [/^Gigante da tempestade\s*Enorme/, "storm-giant", "huge", "585 ms"],
      [/^Caçador troll patrulheiro de 6º nível\s*Grande/, "troll-hunter-6th-level-ranger", "large", "510 ms"],
      [/^Centopeia monstruosa grande\s*Grande/, "monstrous-centipede-large", "large", "470 ms"],
      [/^Centopeia monstruosa enorme\s*Enorme/, "monstrous-centipede-huge", "huge", "525 ms"],
      [/^Ettin\s*Grande/, "ettin", "large", "530 ms"],
    ] as const) {
      fireEvent.click(findButton(label));
      expect(board.getAttribute("data-actor")).toBe(`preview-monster-${id}`);
      expect(board.getAttribute("data-mini")).toBe(id);
      expect(board.getAttribute("data-size")).toBe(size);
      fireEvent.click(findButton("Atacar"));
      expect(board.getAttribute("data-fx-actor")).toBe(board.getAttribute("data-actor"));
      expect(screen.getByRole("status").textContent).toContain(cue);
      fireEvent.click(findButton("Morrer"));
      expect(board.getAttribute("data-killed")).toBe("true");
    }
  });

  test("switches directly across Lote 15 monstrous centipedes, scorpions, and spiders with correct footprints and cues", () => {
    render(<MonsterTokenShowcase />);
    const board = screen.getByTestId("showcase-board");
    for (const [label, id, size, cue] of [
      [/^Centopeia monstruosa imensa\s*Imenso/, "monstrous-centipede-gargantuan", "gargantuan", "565 ms"],
      [/^Centopeia monstruosa colossal\s*Colossal/, "monstrous-centipede-colossal", "colossal", "610 ms"],
      [/^Escorpião monstruoso médio\s*Médio/, "monstrous-scorpion-medium", "medium", "445 ms"],
      [/^Escorpião monstruoso grande\s*Grande/, "monstrous-scorpion-large", "large", "495 ms"],
      [/^Escorpião monstruoso enorme\s*Enorme/, "monstrous-scorpion-huge", "huge", "545 ms"],
      [/^Escorpião monstruoso imenso\s*Imenso/, "monstrous-scorpion-gargantuan", "gargantuan", "585 ms"],
      [/^Escorpião monstruoso colossal\s*Colossal/, "monstrous-scorpion-colossal", "colossal", "630 ms"],
      [/^Aranha monstruosa enorme\s*Enorme/, "monstrous-spider-huge", "huge", "530 ms"],
      [/^Aranha monstruosa imensa\s*Imenso/, "monstrous-spider-gargantuan", "gargantuan", "575 ms"],
      [/^Aranha monstruosa colossal\s*Colossal/, "monstrous-spider-colossal", "colossal", "620 ms"],
      [/^Escorpião monstruoso colossal\s*Colossal/, "monstrous-scorpion-colossal", "colossal", "630 ms"],
    ] as const) {
      fireEvent.click(findButton(label));
      expect(board.getAttribute("data-actor")).toBe(`preview-monster-${id}`);
      expect(board.getAttribute("data-mini")).toBe(id);
      expect(board.getAttribute("data-size")).toBe(size);
      fireEvent.click(findButton("Atacar"));
      expect(board.getAttribute("data-fx-actor")).toBe(board.getAttribute("data-actor"));
      expect(screen.getByRole("status").textContent).toContain(cue);
      fireEvent.click(findButton("Morrer"));
      expect(board.getAttribute("data-killed")).toBe("true");
    }
  });

  test("switches directly across Lote 16 giant insects and vermin swarms with correct footprints and cues", () => {
    render(<MonsterTokenShowcase />);
    const board = screen.getByTestId("showcase-board");
    for (const [label, id, size, cue] of [
      [/^Formiga gigante operária\s*Médio/, "giant-ant-worker", "medium", "435 ms"],
      [/^Formiga gigante rainha\s*Grande/, "giant-ant-queen", "large", "495 ms"],
      [/^Formiga gigante soldado\s*Médio/, "giant-ant-soldier", "medium", "455 ms"],
      [/^Enxame de centopeias\s*Diminuto/, "centipede-swarm", "diminutive", "410 ms"],
      [/^Abelha gigante\s*Médio/, "giant-bee", "medium", "445 ms"],
      [/^Besouro-bombardeiro gigante\s*Médio/, "giant-bombardier-beetle", "medium", "450 ms"],
      [/^Louva-a-deus gigante\s*Grande/, "giant-praying-mantis", "large", "500 ms"],
      [/^Besouro-veado gigante\s*Grande/, "giant-stag-beetle", "large", "505 ms"],
      [/^Vespa gigante\s*Grande/, "giant-wasp", "large", "490 ms"],
      [/^Enxame de gafanhotos\s*Diminuto/, "locust-swarm", "diminutive", "415 ms"],
      [/^Louva-a-deus gigante\s*Grande/, "giant-praying-mantis", "large", "500 ms"],
    ] as const) {
      fireEvent.click(findButton(label));
      expect(board.getAttribute("data-actor")).toBe(`preview-monster-${id}`);
      expect(board.getAttribute("data-mini")).toBe(id);
      expect(board.getAttribute("data-size")).toBe(size);
      fireEvent.click(findButton("Atacar"));
      expect(board.getAttribute("data-fx-actor")).toBe(board.getAttribute("data-actor"));
      expect(screen.getByRole("status").textContent).toContain(cue);
      fireEvent.click(findButton("Morrer"));
      expect(board.getAttribute("data-killed")).toBe("true");
    }
  });

  test("switches directly across Lote 17 spider swarm and undead with correct footprints and cues", () => {
    render(<MonsterTokenShowcase />);
    const board = screen.getByTestId("showcase-board");
    for (const [label, id, size, cue] of [
      [/^Enxame de aranhas\s*Diminuto/, "spider-swarm", "diminutive", "405 ms"],
      [/^Esqueleto de megaraptor avançado\s*Enorme/, "advanced-megaraptor-skeleton", "huge", "560 ms"],
      [/^Allip\s*Médio/, "allip", "medium", "455 ms"],
      [/^Zumbi de bugbear\s*Médio/, "bugbear-zombie", "medium", "475 ms"],
      [/^Chamador na escuridão\s*Grande/, "caller-in-darkness", "large", "510 ms"],
      [/^Esqueleto de quimera\s*Grande/, "chimera-skeleton", "large", "515 ms"],
      [/^Esqueleto de gigante das nuvens\s*Enorme/, "cloud-giant-skeleton", "huge", "575 ms"],
      [/^Devorador\s*Grande/, "devourer", "large", "520 ms"],
      [/^Aparição pavorosa\s*Grande/, "dread-wraith", "large", "515 ms"],
      [/^Esqueleto de ettin\s*Grande/, "ettin-skeleton", "large", "530 ms"],
      [/^Devorador\s*Grande/, "devourer", "large", "520 ms"],
    ] as const) {
      fireEvent.click(findButton(label));
      expect(board.getAttribute("data-actor")).toBe(`preview-monster-${id}`);
      expect(board.getAttribute("data-mini")).toBe(id);
      expect(board.getAttribute("data-size")).toBe(size);
      fireEvent.click(findButton("Atacar"));
      expect(board.getAttribute("data-fx-actor")).toBe(board.getAttribute("data-actor"));
      expect(screen.getByRole("status").textContent).toContain(cue);
      fireEvent.click(findButton("Morrer"));
      expect(board.getAttribute("data-killed")).toBe("true");
    }
  });

  test("switches directly across Lote 18 undead with correct footprints and cues", () => {
    render(<MonsterTokenShowcase />);
    const board = screen.getByTestId("showcase-board");
    const findBtn = (re: RegExp) =>
      Array.from(document.querySelectorAll("button")).find((btn) => re.test(btn.textContent ?? ""))!;
    const attackBtn = findBtn(/^Atacar$/);
    const deathBtn = findBtn(/^Morrer$/);
    for (const [label, id, size, cue] of [
      [/^Necrófago\s*Médio/, "ghast", "medium", "445 ms"],
      [/^Zumbi de rasgador cinzento\s*Grande/, "gray-render-zombie", "large", "530 ms"],
      [/^Sombra maior\s*Médio/, "greater-shadow", "medium", "470 ms"],
      [/^Zumbi de minotauro\s*Grande/, "minotaur-zombie", "large", "525 ms"],
      [/^Zumbi de ogro\s*Grande/, "ogre-zombie", "large", "520 ms"],
      [/^Esqueleto de urso-coruja\s*Grande/, "owlbear-skeleton", "large", "510 ms"],
      [/^Sombra\s*Médio/, "shadow", "medium", "450 ms"],
      [/^Zumbi de troglodita\s*Médio/, "troglodyte-zombie", "medium", "465 ms"],
      [/^Esqueleto de troll\s*Grande/, "troll-skeleton", "large", "515 ms"],
      [/^Cria de vampiro\s*Médio/, "vampire-spawn", "medium", "460 ms"],
      [/^Cria de vampiro\s*Médio/, "vampire-spawn", "medium", "460 ms"],
    ] as const) {
      fireEvent.click(findBtn(label));
      expect(board.getAttribute("data-actor")).toBe(`preview-monster-${id}`);
      expect(board.getAttribute("data-mini")).toBe(id);
      expect(board.getAttribute("data-size")).toBe(size);
      fireEvent.click(attackBtn);
      expect(board.getAttribute("data-fx-actor")).toBe(board.getAttribute("data-actor"));
      expect(screen.getByRole("status").textContent).toContain(cue);
      fireEvent.click(deathBtn);
      expect(board.getAttribute("data-killed")).toBe("true");
    }
  });

  test("switches directly across Lote 19 undead and animated objects with correct footprints and cues", () => {
    render(<MonsterTokenShowcase />);
    const board = screen.getByTestId("showcase-board");
    const findBtn = (re: RegExp) =>
      Array.from(document.querySelectorAll("button")).find((btn) => re.test(btn.textContent ?? ""))!;
    const attackBtn = findBtn(/^Atacar$/);
    const deathBtn = findBtn(/^Morrer$/);
    for (const [label, id, size, cue] of [
      [/^Esqueleto de lobo\s*Médio/, "wolf-skeleton", "medium", "430 ms"],
      [/^Aparição\s*Médio/, "wraith", "medium", "455 ms"],
      [/^Zumbi de viverna\s*Grande/, "wyvern-zombie", "large", "520 ms"],
      [/^Esqueleto de dragão vermelho jovem adulto\s*Enorme/, "young-adult-red-dragon-skeleton", "huge", "575 ms"],
      [/^Objeto animado pequeno\s*Pequeno/, "animated-object-small", "small", "420 ms"],
      [/^Objeto animado médio\s*Médio/, "animated-object-medium", "medium", "460 ms"],
      [/^Objeto animado grande\s*Grande/, "animated-object-large", "large", "505 ms"],
      [/^Objeto animado enorme\s*Enorme/, "animated-object-huge", "huge", "555 ms"],
      [/^Objeto animado imenso\s*Imenso/, "animated-object-gargantuan", "gargantuan", "605 ms"],
      [/^Objeto animado colossal\s*Colossal/, "animated-object-colossal", "colossal", "645 ms"],
      [/^Objeto animado colossal\s*Colossal/, "animated-object-colossal", "colossal", "645 ms"],
    ] as const) {
      fireEvent.click(findBtn(label));
      expect(board.getAttribute("data-actor")).toBe(`preview-monster-${id}`);
      expect(board.getAttribute("data-mini")).toBe(id);
      expect(board.getAttribute("data-size")).toBe(size);
      fireEvent.click(attackBtn);
      expect(board.getAttribute("data-fx-actor")).toBe(board.getAttribute("data-actor"));
      expect(screen.getByRole("status").textContent).toContain(cue);
      fireEvent.click(deathBtn);
      expect(board.getAttribute("data-killed")).toBe("true");
    }
  });

  test("switches directly across Lote 20 constructs and monstrous humanoids with correct footprints and cues", () => {
    render(<MonsterTokenShowcase />);
    const board = screen.getByTestId("showcase-board");
    const findBtn = (re: RegExp) =>
      Array.from(document.querySelectorAll("button")).find((btn) => re.test(btn.textContent ?? ""))!;
    const attackBtn = findBtn(/^Atacar$/);
    const deathBtn = findBtn(/^Morrer$/);
    for (const [label, id, size, cue] of [
      [/^Golem de barro\s*Grande/, "clay-golem", "large", "530 ms"],
      [/^Golem de carne\s*Grande/, "flesh-golem", "large", "525 ms"],
      [/^Homúnculo\s*Miúdo/, "homunculus", "tiny", "410 ms"],
      [/^Mata-psions\s*Grande/, "psion-killer", "large", "520 ms"],
      [/^Recuperador\s*Enorme/, "retriever", "huge", "555 ms"],
      [/^Zelekhut\s*Grande/, "zelekhut", "large", "525 ms"],
      [/^Annis\s*Grande/, "annis", "large", "510 ms"],
      [/^Centauro\s*Grande/, "centaur", "large", "515 ms"],
      [/^Derro\s*Pequeno/, "derro", "small", "430 ms"],
      [/^Duplicante\s*Médio/, "doppelganger", "medium", "455 ms"],
      [/^Recuperador\s*Enorme/, "retriever", "huge", "555 ms"],
    ] as const) {
      fireEvent.click(findBtn(label));
      expect(board.getAttribute("data-actor")).toBe(`preview-monster-${id}`);
      expect(board.getAttribute("data-mini")).toBe(id);
      expect(board.getAttribute("data-size")).toBe(size);
      fireEvent.click(attackBtn);
      expect(board.getAttribute("data-fx-actor")).toBe(board.getAttribute("data-actor"));
      expect(screen.getByRole("status").textContent).toContain(cue);
      fireEvent.click(deathBtn);
      expect(board.getAttribute("data-killed")).toBe("true");
    }
  });

  test("switches directly across Lote 21 monstrous humanoids and aberrations with correct footprints and cues", () => {
    render(<MonsterTokenShowcase />);
    const board = screen.getByTestId("showcase-board");
    const findBtn = (re: RegExp) =>
      Array.from(document.querySelectorAll("button")).find((btn) => re.test(btn.textContent ?? ""))!;
    const attackBtn = findBtn(/^Atacar$/);
    const deathBtn = findBtn(/^Morrer$/);
    for (const [label, id, size, cue] of [
      [/^Bruxa verde\s*Médio/, "green-hag", "medium", "455 ms"],
      [/^Grimlock\s*Médio/, "grimlock", "medium", "465 ms"],
      [/^Harpia arqueira guerreira de 7º nível\s*Médio/, "harpy-archer-7th-level-fighter", "medium", "470 ms"],
      [/^Phthisic\s*Grande/, "phthisic", "large", "515 ms"],
      [/^Sahuagin\s*Médio/, "sahuagin", "medium", "450 ms"],
      [/^Bruxa marinha\s*Médio/, "sea-hag", "medium", "455 ms"],
      [/^Incorpóreo\s*Médio/, "unbodied", "medium", "455 ms"],
      [/^Aboleth psiônico\s*Enorme/, "aboleth-psionic", "huge", "555 ms"],
      [/^Athach\s*Enorme/, "athach", "huge", "570 ms"],
      [/^Estrangulador\s*Pequeno/, "choker", "small", "430 ms"],
      [/^Aboleth psiônico\s*Enorme/, "aboleth-psionic", "huge", "555 ms"],
    ] as const) {
      fireEvent.click(findBtn(label));
      expect(board.getAttribute("data-actor")).toBe(`preview-monster-${id}`);
      expect(board.getAttribute("data-mini")).toBe(id);
      expect(board.getAttribute("data-size")).toBe(size);
      fireEvent.click(attackBtn);
      expect(board.getAttribute("data-fx-actor")).toBe(board.getAttribute("data-actor"));
      expect(screen.getByRole("status").textContent).toContain(cue);
      fireEvent.click(deathBtn);
      expect(board.getAttribute("data-killed")).toBe("true");
    }
  });

  test("switches directly across Lote 22 aberrations with correct footprints and cues", () => {
    render(<MonsterTokenShowcase />);
    const board = screen.getByTestId("showcase-board");
    const findBtn = (re: RegExp) =>
      Array.from(document.querySelectorAll("button")).find((btn) => re.test(btn.textContent ?? ""))!;
    const attackBtn = findBtn(/^Atacar$/);
    const deathBtn = findBtn(/^Morrer$/);
    for (const [label, id, size, cue] of [
      [/^Manto vivo\s*Grande/, "cloaker", "large", "505 ms"],
      [/^Naga sombria\s*Grande/, "dark-naga", "large", "515 ms"],
      [/^Escavador\s*Enorme/, "delver", "huge", "555 ms"],
      [/^Destrachan\s*Grande/, "destrachan", "large", "515 ms"],
      [/^Dríder\s*Grande/, "drider", "large", "510 ms"],
      [/^Ladrão etéreo\s*Médio/, "ethereal-filcher", "medium", "455 ms"],
      [/^Folugub\s*Médio/, "folugub", "medium", "440 ms"],
      [/^Boca balbuciante\s*Médio/, "gibbering-mouther", "medium", "450 ms"],
      [/^Grick\s*Médio/, "grick", "medium", "455 ms"],
      [/^Naga guardiã\s*Grande/, "guardian-naga", "large", "520 ms"],
      [/^Dríder\s*Grande/, "drider", "large", "510 ms"],
    ] as const) {
      fireEvent.click(findBtn(label));
      expect(board.getAttribute("data-actor")).toBe(`preview-monster-${id}`);
      expect(board.getAttribute("data-mini")).toBe(id);
      expect(board.getAttribute("data-size")).toBe(size);
      fireEvent.click(attackBtn);
      expect(board.getAttribute("data-fx-actor")).toBe(board.getAttribute("data-actor"));
      expect(screen.getByRole("status").textContent).toContain(cue);
      fireEvent.click(deathBtn);
      expect(board.getAttribute("data-killed")).toBe("true");
    }
  });

  test("switches directly across Lote 23 final aberrations with correct footprints and cues", () => {
    render(<MonsterTokenShowcase />);
    const board = screen.getByTestId("showcase-board");
    const findBtn = (re: RegExp) =>
      Array.from(document.querySelectorAll("button")).find((btn) => re.test(btn.textContent ?? ""))!;
    const attackBtn = findBtn(/^Atacar$/);
    const deathBtn = findBtn(/^Morrer$/);
    for (const [label, id, size, cue] of [
      [/^Devorador de intelecto\s*Pequeno/, "intellect-devourer", "small", "425 ms"],
      [/^Phasm\s*Médio/, "phasm", "medium", "455 ms"],
      [/^Monstro da ferrugem\s*Médio/, "rust-monster", "medium", "445 ms"],
      [/^Skum\s*Médio/, "skum", "medium", "455 ms"],
      [/^Naga espiritual\s*Grande/, "spirit-naga", "large", "515 ms"],
      [/^Ladrão temporal\s*Grande/, "temporal-filcher", "large", "510 ms"],
      [/^Come-pensamentos\s*Pequeno/, "thought-eater", "small", "430 ms"],
      [/^Mata-pensamentos\s*Enorme/, "thought-slayer", "huge", "560 ms"],
      [/^Naga da água\s*Grande/, "water-naga", "large", "515 ms"],
      [/^Fogo-fátuo\s*Pequeno/, "will-o-wisp", "small", "420 ms"],
      [/^Monstro da ferrugem\s*Médio/, "rust-monster", "medium", "445 ms"],
    ] as const) {
      fireEvent.click(findBtn(label));
      expect(board.getAttribute("data-actor")).toBe(`preview-monster-${id}`);
      expect(board.getAttribute("data-mini")).toBe(id);
      expect(board.getAttribute("data-size")).toBe(size);
      fireEvent.click(attackBtn);
      expect(board.getAttribute("data-fx-actor")).toBe(board.getAttribute("data-actor"));
      expect(screen.getByRole("status").textContent).toContain(cue);
      fireEvent.click(deathBtn);
      expect(board.getAttribute("data-killed")).toBe("true");
    }
  });

  test("switches directly across Lote 24 dragons, elementals, and assassin vine with correct footprints and cues", () => {
    render(<MonsterTokenShowcase />);
    const board = screen.getByTestId("showcase-board");
    const findBtn = (re: RegExp) =>
      Array.from(document.querySelectorAll("button")).find((btn) => re.test(btn.textContent ?? ""))!;
    const attackBtn = findBtn(/^Atacar$/);
    const deathBtn = findBtn(/^Morrer$/);
    for (const [label, id, size, cue] of [
      [/^Tartaruga-dragão\s*Enorme/, "dragon-turtle", "huge", "560 ms"],
      [/^Dragão da força filhote\s*Enorme/, "force-dragon-wyrmling", "huge", "565 ms"],
      [/^Protetor dourado \(lammasu celestial meio-dragão\)\s*Grande/, "golden-protector-celestial-half-dragon-lammasu", "large", "520 ms"],
      [/^Pseudodragão\s*Miúdo/, "pseudodragon", "tiny", "410 ms"],
      [/^Belker\s*Grande/, "belker", "large", "515 ms"],
      [/^Crysmal\s*Pequeno/, "crysmal", "small", "430 ms"],
      [/^Espreitador invisível\s*Grande/, "invisible-stalker", "large", "510 ms"],
      [/^Magmin\s*Pequeno/, "magmin", "small", "435 ms"],
      [/^Thoqqua\s*Médio/, "thoqqua", "medium", "445 ms"],
      [/^Vinha assassina\s*Grande/, "assassin-vine", "large", "505 ms"],
      [/^Tartaruga-dragão\s*Enorme/, "dragon-turtle", "huge", "560 ms"],
    ] as const) {
      fireEvent.click(findBtn(label));
      expect(board.getAttribute("data-actor")).toBe(`preview-monster-${id}`);
      expect(board.getAttribute("data-mini")).toBe(id);
      expect(board.getAttribute("data-size")).toBe(size);
      fireEvent.click(attackBtn);
      expect(board.getAttribute("data-fx-actor")).toBe(board.getAttribute("data-actor"));
      expect(screen.getByRole("status").textContent).toContain(cue);
      fireEvent.click(deathBtn);
      expect(board.getAttribute("data-killed")).toBe("true");
    }
  });

  test("switches directly across Lote 25 plants, oozes, and dryad with correct footprints and cues", () => {
    render(<MonsterTokenShowcase />);
    const board = screen.getByTestId("showcase-board");
    const findBtn = (re: RegExp) =>
      Array.from(document.querySelectorAll("button")).find((btn) => re.test(btn.textContent ?? ""))!;
    const attackBtn = findBtn(/^Atacar$/);
    const deathBtn = findBtn(/^Morrer$/);
    for (const [label, id, size, cue] of [
      [/^Fungo fantasma\s*Médio/, "phantom-fungus", "medium", "445 ms"],
      [/^Gritador\s*Médio/, "shrieker", "medium", "440 ms"],
      [/^Tendriculos\s*Enorme/, "tendriculos", "huge", "560 ms"],
      [/^Ente\s*Enorme/, "treant", "huge", "575 ms"],
      [/^Udoroot\s*Enorme/, "udoroot", "huge", "550 ms"],
      [/^Fungo violeta\s*Médio/, "violet-fungus", "medium", "455 ms"],
      [/^Pudim negro\s*Enorme/, "black-pudding", "huge", "530 ms"],
      [/^Pudim negro ancião\s*Imenso/, "elder-black-pudding", "gargantuan", "590 ms"],
      [/^Gosma cinzenta\s*Médio/, "gray-ooze", "medium", "430 ms"],
      [/^Dríade\s*Médio/, "dryad", "medium", "440 ms"],
      [/^Fungo fantasma\s*Médio/, "phantom-fungus", "medium", "445 ms"],
    ] as const) {
      fireEvent.click(findBtn(label));
      expect(board.getAttribute("data-actor")).toBe(`preview-monster-${id}`);
      expect(board.getAttribute("data-mini")).toBe(id);
      expect(board.getAttribute("data-size")).toBe(size);
      fireEvent.click(attackBtn);
      expect(board.getAttribute("data-fx-actor")).toBe(board.getAttribute("data-actor"));
      expect(screen.getByRole("status").textContent).toContain(cue);
      fireEvent.click(deathBtn);
      expect(board.getAttribute("data-killed")).toBe("true");
    }
  });

  test("switches directly across Lote 26 fey and mephits with correct footprints and cues", () => {
    render(<MonsterTokenShowcase />);
    const board = screen.getByTestId("showcase-board");
    const findBtn = (re: RegExp) =>
      Array.from(document.querySelectorAll("button")).find((btn) => re.test(btn.textContent ?? ""))!;
    const attackBtn = findBtn(/^Atacar$/);
    const deathBtn = findBtn(/^Morrer$/);
    for (const [label, id, size, cue] of [
      [/^Grig\s*Miúdo/, "grig", "tiny", "405 ms"],
      [/^Nixie\s*Pequeno/, "nixie", "small", "425 ms"],
      [/^Ninfa\s*Médio/, "nymph", "medium", "440 ms"],
      [/^Pixie\s*Pequeno/, "pixie", "small", "420 ms"],
      [/^Sátiro\s*Médio/, "satyr", "medium", "455 ms"],
      [/^Mefite do ar\s*Pequeno/, "air-mephit", "small", "425 ms"],
      [/^Mefite da poeira\s*Pequeno/, "dust-mephit", "small", "430 ms"],
      [/^Mefite da terra\s*Pequeno/, "earth-mephit", "small", "445 ms"],
      [/^Mefite do fogo\s*Pequeno/, "fire-mephit", "small", "430 ms"],
      [/^Mefite do gelo\s*Pequeno/, "ice-mephit", "small", "435 ms"],
      [/^Grig\s*Miúdo/, "grig", "tiny", "405 ms"],
    ] as const) {
      fireEvent.click(findBtn(label));
      expect(board.getAttribute("data-actor")).toBe(`preview-monster-${id}`);
      expect(board.getAttribute("data-mini")).toBe(id);
      expect(board.getAttribute("data-size")).toBe(size);
      fireEvent.click(attackBtn);
      expect(board.getAttribute("data-fx-actor")).toBe(board.getAttribute("data-actor"));
      expect(screen.getByRole("status").textContent).toContain(cue);
      fireEvent.click(deathBtn);
      expect(board.getAttribute("data-killed")).toBe("true");
    }
  });

  test("switches directly across Lote 27 mephits, arrowhawks, and tojanidas with correct footprints and cues", () => {
    render(<MonsterTokenShowcase />);
    const board = screen.getByTestId("showcase-board");
    const findBtn = (re: RegExp) =>
      Array.from(document.querySelectorAll("button")).find((btn) => re.test(btn.textContent ?? ""))!;
    const attackBtn = findBtn(/^Atacar$/);
    const deathBtn = findBtn(/^Morrer$/);
    for (const [label, id, size, cue] of [
      [/^Mefite do magma\s*Pequeno/, "magma-mephit", "small", "440 ms"],
      [/^Mefite do lodo\s*Pequeno/, "ooze-mephit", "small", "435 ms"],
      [/^Mefite do sal\s*Pequeno/, "salt-mephit", "small", "435 ms"],
      [/^Mefite do vapor\s*Pequeno/, "steam-mephit", "small", "425 ms"],
      [/^Mefite da água\s*Pequeno/, "water-mephit", "small", "430 ms"],
      [/^Arrowhawk juvenil\s*Pequeno/, "juvenile-arrowhawk", "small", "420 ms"],
      [/^Arrowhawk adulto\s*Médio/, "adult-arrowhawk", "medium", "455 ms"],
      [/^Arrowhawk ancião\s*Grande/, "elder-arrowhawk", "large", "510 ms"],
      [/^Tojanida juvenil\s*Pequeno/, "juvenile-tojanida", "small", "425 ms"],
      [/^Tojanida adulta\s*Médio/, "adult-tojanida", "medium", "455 ms"],
      [/^Mefite do magma\s*Pequeno/, "magma-mephit", "small", "440 ms"],
    ] as const) {
      fireEvent.click(findBtn(label));
      expect(board.getAttribute("data-actor")).toBe(`preview-monster-${id}`);
      expect(board.getAttribute("data-mini")).toBe(id);
      expect(board.getAttribute("data-size")).toBe(size);
      fireEvent.click(attackBtn);
      expect(board.getAttribute("data-fx-actor")).toBe(board.getAttribute("data-actor"));
      expect(screen.getByRole("status").textContent).toContain(cue);
      fireEvent.click(deathBtn);
      expect(board.getAttribute("data-killed")).toBe("true");
    }
  });

  test("switches directly across Lote 28 tojanida, xorns, salamanders, and outsiders with correct footprints and cues", () => {
    render(<MonsterTokenShowcase />);
    const board = screen.getByTestId("showcase-board");
    const findBtn = (re: RegExp) =>
      Array.from(document.querySelectorAll("button")).find((btn) => re.test(btn.textContent ?? ""))!;
    const attackBtn = findBtn(/^Atacar$/);
    const deathBtn = findBtn(/^Morrer$/);
    for (const [label, id, size, cue] of [
      [/^Tojanida anciã\s*Grande/, "elder-tojanida", "large", "505 ms"],
      [/^Xorn menor\s*Pequeno/, "minor-xorn", "small", "430 ms"],
      [/^Xorn comum\s*Médio/, "average-xorn", "medium", "455 ms"],
      [/^Xorn ancião\s*Grande/, "elder-xorn", "large", "515 ms"],
      [/^Salamandra irmã da chama\s*Pequeno/, "flamebrother-salamander", "small", "430 ms"],
      [/^Salamandra comum\s*Médio/, "average-salamander", "medium", "460 ms"],
      [/^Salamandra nobre\s*Grande/, "noble-salamander", "large", "520 ms"],
      [/^Basilisco abissal maior\s*Grande/, "abyssal-greater-basilisk", "large", "505 ms"],
      [/^Achaierai\s*Grande/, "achaierai", "large", "525 ms"],
      [/^Avoral\s*Médio/, "avoral", "medium", "450 ms"],
      [/^Tojanida anciã\s*Grande/, "elder-tojanida", "large", "505 ms"],
    ] as const) {
      fireEvent.click(findBtn(label));
      expect(board.getAttribute("data-actor")).toBe(`preview-monster-${id}`);
      expect(board.getAttribute("data-mini")).toBe(id);
      expect(board.getAttribute("data-size")).toBe(size);
      fireEvent.click(attackBtn);
      expect(board.getAttribute("data-fx-actor")).toBe(board.getAttribute("data-actor"));
      expect(screen.getByRole("status").textContent).toContain(cue);
      fireEvent.click(deathBtn);
      expect(board.getAttribute("data-killed")).toBe("true");
    }
  });

  test("switches directly across Lote 29 outsiders with correct footprints and cues", () => {
    render(<MonsterTokenShowcase />);
    const board = screen.getByTestId("showcase-board");
    const findBtn = (re: RegExp) =>
      Array.from(document.querySelectorAll("button")).find((btn) => re.test(btn.textContent ?? ""))!;
    const attackBtn = findBtn(/^Atacar$/);
    const deathBtn = findBtn(/^Morrer$/);
    for (const [label, id, size, cue] of [
      [/^Azer\s*Médio/, "azer", "medium", "445 ms"],
      [/^Babau\s*Médio/, "babau", "medium", "445 ms"],
      [/^Diabo farpado\s*Médio/, "barbed-devil", "medium", "455 ms"],
      [/^Diabo barbado\s*Médio/, "bearded-devil", "medium", "460 ms"],
      [/^Bebilith\s*Enorme/, "bebilith", "huge", "560 ms"],
      [/^Diabo dos ossos\s*Grande/, "bone-devil", "large", "520 ms"],
      [/^Bralani\s*Médio/, "bralani", "medium", "445 ms"],
      [/^Cerebrilith\s*Grande/, "cerebrilith", "large", "525 ms"],
      [/^Fera do caos\s*Médio/, "chaos-beast", "medium", "455 ms"],
      [/^Couatl\s*Grande/, "couatl", "large", "515 ms"],
      [/^Azer\s*Médio/, "azer", "medium", "445 ms"],
    ] as const) {
      fireEvent.click(findBtn(label));
      expect(board.getAttribute("data-actor")).toBe(`preview-monster-${id}`);
      expect(board.getAttribute("data-mini")).toBe(id);
      expect(board.getAttribute("data-size")).toBe(size);
      fireEvent.click(attackBtn);
      expect(board.getAttribute("data-fx-actor")).toBe(board.getAttribute("data-actor"));
      expect(screen.getByRole("status").textContent).toContain(cue);
      fireEvent.click(deathBtn);
      expect(board.getAttribute("data-killed")).toBe("true");
    }
  });

  test("switches directly across Lote 30 outsiders with correct footprints and cues", () => {
    render(<MonsterTokenShowcase />);
    const board = screen.getByTestId("showcase-board");
    const findBtn = (re: RegExp) =>
      Array.from(document.querySelectorAll("button")).find((btn) => re.test(btn.textContent ?? ""))!;
    const attackBtn = findBtn(/^Atacar$/);
    const deathBtn = findBtn(/^Morrer$/);
    for (const [label, id, size, cue] of [
      [/^Couatl psiônico\s*Grande/, "couatl-psionic", "large", "515 ms"],
      [/^Djinn\s*Grande/, "djinni", "large", "520 ms"],
      [/^Dretch\s*Pequeno/, "dretch", "small", "425 ms"],
      [/^Ifrit\s*Grande/, "efreeti", "large", "530 ms"],
      [/^Erínia\s*Médio/, "erinyes", "medium", "450 ms"],
      [/^Formiano mirmarcha\s*Grande/, "formian-myrmarch", "large", "515 ms"],
      [/^Formiano feitor\s*Médio/, "formian-taskmaster", "medium", "455 ms"],
      [/^Formiano guerreiro\s*Médio/, "formian-warrior", "medium", "450 ms"],
      [/^Ghaele\s*Médio/, "ghaele", "medium", "455 ms"],
      [/^Glabrezu\s*Enorme/, "glabrezu", "huge", "575 ms"],
      [/^Couatl psiônico\s*Grande/, "couatl-psionic", "large", "515 ms"],
    ] as const) {
      fireEvent.click(findBtn(label));
      expect(board.getAttribute("data-actor")).toBe(`preview-monster-${id}`);
      expect(board.getAttribute("data-mini")).toBe(id);
      expect(board.getAttribute("data-size")).toBe(size);
      fireEvent.click(attackBtn);
      expect(board.getAttribute("data-fx-actor")).toBe(board.getAttribute("data-actor"));
      expect(screen.getByRole("status").textContent).toContain(cue);
      fireEvent.click(deathBtn);
      expect(board.getAttribute("data-killed")).toBe("true");
    }
  });

  test("switches directly across Lote 31 outsiders with correct footprints and cues", () => {
    render(<MonsterTokenShowcase />);
    const board = screen.getByTestId("showcase-board");
    const findBtn = (re: RegExp) =>
      Array.from(document.querySelectorAll("button")).find((btn) => re.test(btn.textContent ?? ""))!;
    const attackBtn = findBtn(/^Atacar$/);
    const deathBtn = findBtn(/^Morrer$/);
    for (const [label, id, size, cue] of [
      [/^Gato infernal\s*Grande/, "hellcat", "large", "500 ms"],
      [/^Hezrou\s*Grande/, "hezrou", "large", "525 ms"],
      [/^Arconte canino\s*Médio/, "hound-archon", "medium", "455 ms"],
      [/^Uivador\s*Grande/, "howler", "large", "505 ms"],
      [/^Diabo do gelo\s*Grande/, "ice-devil", "large", "530 ms"],
      [/^Diabrete\s*Miúdo/, "imp", "tiny", "405 ms"],
      [/^Jann\s*Médio/, "janni", "medium", "450 ms"],
      [/^Arconte da lanterna\s*Pequeno/, "lantern-archon", "small", "420 ms"],
      [/^Leonal\s*Médio/, "leonal", "medium", "455 ms"],
      [/^Lillend\s*Grande/, "lillend", "large", "520 ms"],
      [/^Gato infernal\s*Grande/, "hellcat", "large", "500 ms"],
    ] as const) {
      fireEvent.click(findBtn(label));
      expect(board.getAttribute("data-actor")).toBe(`preview-monster-${id}`);
      expect(board.getAttribute("data-mini")).toBe(id);
      expect(board.getAttribute("data-size")).toBe(size);
      fireEvent.click(attackBtn);
      expect(board.getAttribute("data-fx-actor")).toBe(board.getAttribute("data-actor"));
      expect(screen.getByRole("status").textContent).toContain(cue);
      fireEvent.click(deathBtn);
      expect(board.getAttribute("data-killed")).toBe("true");
    }
  });

  test("switches directly across Lote 32 outsiders with correct footprints and cues", () => {
    render(<MonsterTokenShowcase />);
    const board = screen.getByTestId("showcase-board");
    const findBtn = (re: RegExp) =>
      Array.from(document.querySelectorAll("button")).find((btn) => re.test(btn.textContent ?? ""))!;
    const attackBtn = findBtn(/^Atacar$/);
    const deathBtn = findBtn(/^Morrer$/);
    for (const [label, id, size, cue] of [
      [/^Mercane\s*Grande/, "mercane", "large", "520 ms"],
      [/^Cão de guerra nessiano\s*Grande/, "nessian-warhound", "large", "505 ms"],
      [/^Bruxa noturna\s*Médio/, "night-hag", "medium", "450 ms"],
      [/^Pesadelo\s*Grande/, "nightmare", "large", "515 ms"],
      [/^Pesadelo cauchemar\s*Enorme/, "nightmare-cauchemar", "huge", "565 ms"],
      [/^Quasit\s*Miúdo/, "quasit", "tiny", "405 ms"],
      [/^Rakshasa\s*Médio/, "rakshasa", "medium", "450 ms"],
      [/^Rast\s*Médio/, "rast", "medium", "445 ms"],
      [/^Ravid\s*Médio/, "ravid", "medium", "450 ms"],
      [/^Mastim sombrio\s*Médio/, "shadow-mastiff", "medium", "440 ms"],
      [/^Mercane\s*Grande/, "mercane", "large", "520 ms"],
    ] as const) {
      fireEvent.click(findBtn(label));
      expect(board.getAttribute("data-actor")).toBe(`preview-monster-${id}`);
      expect(board.getAttribute("data-mini")).toBe(id);
      expect(board.getAttribute("data-size")).toBe(size);
      fireEvent.click(attackBtn);
      expect(board.getAttribute("data-fx-actor")).toBe(board.getAttribute("data-actor"));
      expect(screen.getByRole("status").textContent).toContain(cue);
      fireEvent.click(deathBtn);
      expect(board.getAttribute("data-killed")).toBe("true");
    }
  });

  test("switches directly across final Lote 33 outsiders with correct footprints and cues", () => {
    render(<MonsterTokenShowcase />);
    const board = screen.getByTestId("showcase-board");
    const findBtn = (re: RegExp) =>
      Array.from(document.querySelectorAll("button")).find((btn) => re.test(btn.textContent ?? ""))!;
    const attackBtn = findBtn(/^Atacar$/);
    const deathBtn = findBtn(/^Morrer$/);
    for (const [label, id, size, cue] of [
      [/^Súcubo\s*Médio/, "succubus", "medium", "445 ms"],
      [/^Tritão\s*Médio/, "triton", "medium", "455 ms"],
      [/^Vargouille\s*Pequeno/, "vargouille", "small", "425 ms"],
      [/^Xill\s*Médio/, "xill", "medium", "455 ms"],
      [/^Cão de yeth\s*Médio/, "yeth-hound", "medium", "440 ms"],
      [/^Súcubo\s*Médio/, "succubus", "medium", "445 ms"],
    ] as const) {
      fireEvent.click(findBtn(label));
      expect(board.getAttribute("data-actor")).toBe(`preview-monster-${id}`);
      expect(board.getAttribute("data-mini")).toBe(id);
      expect(board.getAttribute("data-size")).toBe(size);
      fireEvent.click(attackBtn);
      expect(board.getAttribute("data-fx-actor")).toBe(board.getAttribute("data-actor"));
      expect(screen.getByRole("status").textContent).toContain(cue);
      fireEvent.click(deathBtn);
      expect(board.getAttribute("data-killed")).toBe("true");
    }
  });

  test("switches directly across Lote 34 animals with correct footprints and cues", () => {
    render(<MonsterTokenShowcase />);
    const board = screen.getByTestId("showcase-board");
    const findBtn = (re: RegExp) =>
      Array.from(document.querySelectorAll("button")).find((btn) => re.test(btn.textContent ?? ""))!;
    const attackBtn = findBtn(/^Atacar$/);
    const deathBtn = findBtn(/^Morrer$/);
    for (const [label, id, size, cue] of [
      [/^Babuíno\s*Médio/, "baboon", "medium", "430 ms"],
      [/^Texugo\s*Pequeno/, "badger", "small", "435 ms"],
      [/^Morcego\s*Diminuto/, "bat", "diminutive", "420 ms"],
      [/^Gato\s*Miúdo/, "cat", "tiny", "415 ms"],
      [/^Rato atroz\s*Pequeno/, "dire-rat", "small", "425 ms"],
      [/^Cão\s*Pequeno/, "dog", "small", "430 ms"],
      [/^Burro\s*Médio/, "donkey", "medium", "450 ms"],
      [/^Águia\s*Pequeno/, "eagle", "small", "435 ms"],
      [/^Gavião\s*Miúdo/, "hawk", "tiny", "415 ms"],
      [/^Lagarto\s*Miúdo/, "lizard", "tiny", "410 ms"],
      [/^Babuíno\s*Médio/, "baboon", "medium", "430 ms"],
    ] as const) {
      fireEvent.click(findBtn(label));
      expect(board.getAttribute("data-actor")).toBe(`preview-monster-${id}`);
      expect(board.getAttribute("data-mini")).toBe(id);
      expect(board.getAttribute("data-size")).toBe(size);
      fireEvent.click(attackBtn);
      expect(board.getAttribute("data-fx-actor")).toBe(board.getAttribute("data-actor"));
      expect(screen.getByRole("status").textContent).toContain(cue);
      fireEvent.click(deathBtn);
      expect(board.getAttribute("data-killed")).toBe("true");
    }
  });

  test("switches directly across Lote 35 animals with correct footprints and cues", () => {
    render(<MonsterTokenShowcase />);
    const board = screen.getByTestId("showcase-board");
    const findBtn = (re: RegExp) =>
      Array.from(document.querySelectorAll("button")).find((btn) => re.test(btn.textContent ?? ""))!;
    const attackBtn = findBtn(/^Atacar$/);
    const deathBtn = findBtn(/^Morrer$/);
    for (const [label, id, size, cue] of [
      [/^Macaco\s*Miúdo/, "monkey", "tiny", "415 ms"],
      [/^Coruja\s*Miúdo/, "owl", "tiny", "420 ms"],
      [/^Pônei\s*Médio/, "pony", "medium", "450 ms"],
      [/^Pônei de guerra\s*Médio/, "pony-war", "medium", "455 ms"],
      [/^Boto\s*Médio/, "porpoise", "medium", "440 ms"],
      [/^Rato\s*Miúdo/, "rat", "tiny", "405 ms"],
      [/^Corvo\s*Miúdo/, "raven", "tiny", "415 ms"],
      [/^Víbora pequena\s*Pequeno/, "snake-small-viper", "small", "425 ms"],
      [/^Víbora minúscula\s*Miúdo/, "snake-tiny-viper", "tiny", "405 ms"],
      [/^Sapo\s*Diminuto/, "toad", "diminutive", "400 ms"],
      [/^Macaco\s*Miúdo/, "monkey", "tiny", "415 ms"],
    ] as const) {
      fireEvent.click(findBtn(label));
      expect(board.getAttribute("data-actor")).toBe(`preview-monster-${id}`);
      expect(board.getAttribute("data-mini")).toBe(id);
      expect(board.getAttribute("data-size")).toBe(size);
      fireEvent.click(attackBtn);
      expect(board.getAttribute("data-fx-actor")).toBe(board.getAttribute("data-actor"));
      expect(screen.getByRole("status").textContent).toContain(cue);
      fireEvent.click(deathBtn);
      expect(board.getAttribute("data-killed")).toBe("true");
    }
  });

  test("switches directly across Lote 36 weasel, vermin, and dwarf with correct footprints and cues", () => {
    render(<MonsterTokenShowcase />);
    const board = screen.getByTestId("showcase-board");
    const findBtn = (re: RegExp) =>
      Array.from(document.querySelectorAll("button")).find((btn) => re.test(btn.textContent ?? ""))!;
    const attackBtn = findBtn(/^Atacar$/);
    const deathBtn = findBtn(/^Morrer$/);
    for (const [label, id, size, cue] of [
      [/^Doninha\s*Miúdo/, "weasel", "tiny", "410 ms"],
      [/^Besouro de fogo gigante\s*Pequeno/, "giant-fire-beetle", "small", "430 ms"],
      [/^Centopeia monstruosa média\s*Médio/, "monstrous-centipede-medium", "medium", "440 ms"],
      [/^Centopeia monstruosa pequena\s*Pequeno/, "monstrous-centipede-small", "small", "425 ms"],
      [/^Centopeia monstruosa minúscula\s*Miúdo/, "monstrous-centipede-tiny", "tiny", "410 ms"],
      [/^Escorpião monstruoso pequeno\s*Pequeno/, "monstrous-scorpion-small", "small", "435 ms"],
      [/^Escorpião monstruoso minúsculo\s*Miúdo/, "monstrous-scorpion-tiny", "tiny", "415 ms"],
      [/^Aranha monstruosa pequena\s*Pequeno/, "monstrous-spider-small", "small", "430 ms"],
      [/^Aranha monstruosa minúscula\s*Miúdo/, "monstrous-spider-tiny", "tiny", "410 ms"],
      [/^Anão guerreiro de 1º nível\s*Médio/, "dwarf-1st-level-warrior", "medium", "455 ms"],
      [/^Doninha\s*Miúdo/, "weasel", "tiny", "410 ms"],
    ] as const) {
      fireEvent.click(findBtn(label));
      expect(board.getAttribute("data-actor")).toBe(`preview-monster-${id}`);
      expect(board.getAttribute("data-mini")).toBe(id);
      expect(board.getAttribute("data-size")).toBe(size);
      fireEvent.click(attackBtn);
      expect(board.getAttribute("data-fx-actor")).toBe(board.getAttribute("data-actor"));
      expect(screen.getByRole("status").textContent).toContain(cue);
      fireEvent.click(deathBtn);
      expect(board.getAttribute("data-killed")).toBe("true");
    }
  });

  test("switches directly across Lote 37 warriors, aquatic folk, psionics, and aasimar with correct footprints and cues", () => {
    render(<MonsterTokenShowcase />);
    const board = screen.getByTestId("showcase-board");
    const findBtn = (re: RegExp) =>
      Array.from(document.querySelectorAll("button")).find((btn) => re.test(btn.textContent ?? ""))!;
    const attackBtn = findBtn(/^Atacar$/);
    const deathBtn = findBtn(/^Morrer$/);
    for (const [label, id, size, cue] of [
      [/^Elfo guerreiro de 1º nível\s*Médio/, "elf-1st-level-warrior", "medium", "440 ms"],
      [/^Gnomo guerreiro de 1º nível\s*Pequeno/, "gnome-1st-level-warrior", "small", "430 ms"],
      [/^Halfling guerreiro de 1º nível\s*Pequeno/, "halfling-1st-level-warrior", "small", "425 ms"],
      [/^Guerreiro humano\s*Médio/, "human-warrior", "medium", "450 ms"],
      [/^Locathah\s*Médio/, "locathah", "medium", "450 ms"],
      [/^Mênade guerreira de 1º nível\s*Médio/, "maenad-1st-level-warrior", "medium", "445 ms"],
      [/^Povo do mar guerreiro de 1º nível\s*Médio/, "merfolk-1st-level-warrior", "medium", "455 ms"],
      [/^Xeph guerreiro de 1º nível\s*Médio/, "xeph-1st-level-warrior", "medium", "430 ms"],
      [/^Dromite guerreiro de 1º nível\s*Pequeno/, "dromite-1st-level-warrior", "small", "430 ms"],
      [/^Aasimar guerreiro de 1º nível\s*Médio/, "aasimar-1st-level-warrior", "medium", "445 ms"],
      [/^Elfo guerreiro de 1º nível\s*Médio/, "elf-1st-level-warrior", "medium", "440 ms"],
    ] as const) {
      fireEvent.click(findBtn(label));
      expect(board.getAttribute("data-actor")).toBe(`preview-monster-${id}`);
      expect(board.getAttribute("data-mini")).toBe(id);
      expect(board.getAttribute("data-size")).toBe(size);
      fireEvent.click(attackBtn);
      expect(board.getAttribute("data-fx-actor")).toBe(board.getAttribute("data-actor"));
      expect(screen.getByRole("status").textContent).toContain(cue);
      fireEvent.click(deathBtn);
      expect(board.getAttribute("data-killed")).toBe("true");
    }
  });

  test("switches directly across Lote 38 creatures and first epic magical beasts with correct footprints and cues", () => {
    render(<MonsterTokenShowcase />);
    const board = screen.getByTestId("showcase-board");
    const findBtn = (re: RegExp) =>
      Array.from(document.querySelectorAll("button")).find((btn) => re.test(btn.textContent ?? ""))!;
    const attackBtn = findBtn(/^Atacar$/);
    const deathBtn = findBtn(/^Morrer$/);
    for (const [label, id, size, cue] of [
      [/^Formiano operário\s*Pequeno/, "formian-worker", "small", "430 ms"],
      [/^Tiferino guerreiro de 1º nível\s*Médio/, "tiefling-1st-level-warrior", "medium", "440 ms"],
      [/^Elan guerreiro de 1º nível\s*Médio/, "elan-1st-level-warrior", "medium", "445 ms"],
      [/^Toupeira cerebral\s*Miúdo/, "brain-mole", "tiny", "410 ms"],
      [/^Stirge\s*Miúdo/, "stirge", "tiny", "415 ms"],
      [/^Objeto animado minúsculo\s*Miúdo/, "animated-object-tiny", "tiny", "420 ms"],
      [/^Zumbi de kobold\s*Pequeno/, "kobold-zombie", "small", "445 ms"],
      [/^Brachyurus\s*Grande/, "brachyurus", "large", "470 ms"],
      [/^Prismasaurus\s*Enorme/, "prismasaurus", "huge", "520 ms"],
      [/^Sirrush\s*Grande/, "sirrush", "large", "475 ms"],
      [/^Formiano operário\s*Pequeno/, "formian-worker", "small", "430 ms"],
    ] as const) {
      fireEvent.click(findBtn(label));
      expect(board.getAttribute("data-actor")).toBe(`preview-monster-${id}`);
      expect(board.getAttribute("data-mini")).toBe(id);
      expect(board.getAttribute("data-size")).toBe(size);
      fireEvent.click(attackBtn);
      expect(board.getAttribute("data-fx-actor")).toBe(board.getAttribute("data-actor"));
      expect(screen.getByRole("status").textContent).toContain(cue);
      fireEvent.click(deathBtn);
      expect(board.getAttribute("data-killed")).toBe("true");
    }
  });

  test("switches directly across Lote 39 epic bosses with correct footprints and cues", () => {
    render(<MonsterTokenShowcase />);
    const board = screen.getByTestId("showcase-board");
    const findBtn = (re: RegExp) =>
      Array.from(document.querySelectorAll("button")).find((btn) => re.test(btn.textContent ?? ""))!;
    const attackBtn = findBtn(/^Atacar$/);
    const deathBtn = findBtn(/^Morrer$/);
    for (const [label, id, size, cue] of [
      [/^Tarrasque\s*Colossal/, "tarrasque", "colossal", "560 ms"],
      [/^Tayellah\s*Imenso/, "tayellah", "gargantuan", "530 ms"],
      [/^Sirrush de três cabeças\s*Grande/, "three-headed-sirrush", "large", "485 ms"],
      [/^Anjo deva astral\s*Médio/, "angel-astral-deva", "medium", "450 ms"],
      [/^Anjo planetar\s*Grande/, "angel-planetar", "large", "485 ms"],
      [/^Anjo solar\s*Grande/, "angel-solar", "large", "495 ms"],
      [/^Balor\s*Grande/, "balor", "large", "500 ms"],
      [/^Águia colossal\s*Colossal/, "behemoth-eagle", "colossal", "540 ms"],
      [/^Gorila colossal\s*Enorme/, "behemoth-gorilla", "huge", "515 ms"],
      [/^Chichimec\s*Médio/, "chichimec", "medium", "445 ms"],
      [/^Tarrasque\s*Colossal/, "tarrasque", "colossal", "560 ms"],
    ] as const) {
      fireEvent.click(findBtn(label));
      expect(board.getAttribute("data-actor")).toBe(`preview-monster-${id}`);
      expect(board.getAttribute("data-mini")).toBe(id);
      expect(board.getAttribute("data-size")).toBe(size);
      fireEvent.click(attackBtn);
      expect(board.getAttribute("data-fx-actor")).toBe(board.getAttribute("data-actor"));
      expect(screen.getByRole("status").textContent).toContain(cue);
      fireEvent.click(deathBtn);
      expect(board.getAttribute("data-killed")).toBe("true");
    }
  });

  test("switches directly across Lote 40 epic outsiders with correct footprints and cues", () => {
    render(<MonsterTokenShowcase />);
    const board = screen.getByTestId("showcase-board");
    const findBtn = (re: RegExp) =>
      Array.from(document.querySelectorAll("button")).find((btn) => re.test(btn.textContent ?? ""))!;
    const attackBtn = findBtn(/^Atacar$/);
    const deathBtn = findBtn(/^Morrer$/);
    for (const [label, id, size, cue] of [
      [/^Larva do sonho\s*Grande/, "dream-larva", "large", "485 ms"],
      [/^Formiana rainha\s*Grande/, "formian-queen", "large", "495 ms"],
      [/^Hecatônquiro\s*Enorme/, "hecatoncheires", "huge", "525 ms"],
      [/^Diabo chifrudo\s*Grande/, "horned-devil", "large", "490 ms"],
      [/^Herói arconte canino paladino de 11º nível\s*Médio/, "hound-archon-hero-11th-level-paladin", "medium", "455 ms"],
      [/^Infernal\s*Grande/, "infernal", "large", "500 ms"],
      [/^Marilith\s*Grande/, "marilith", "large", "480 ms"],
      [/^Nalfeshnee\s*Enorme/, "nalfeshnee", "huge", "520 ms"],
      [/^Phaethon\s*Imenso/, "phaethon", "gargantuan", "545 ms"],
      [/^Phane\s*Grande/, "phane", "large", "475 ms"],
      [/^Larva do sonho\s*Grande/, "dream-larva", "large", "485 ms"],
    ] as const) {
      fireEvent.click(findBtn(label));
      expect(board.getAttribute("data-actor")).toBe(`preview-monster-${id}`);
      expect(board.getAttribute("data-mini")).toBe(id);
      expect(board.getAttribute("data-size")).toBe(size);
      fireEvent.click(attackBtn);
      expect(board.getAttribute("data-fx-actor")).toBe(board.getAttribute("data-actor"));
      expect(screen.getByRole("status").textContent).toContain(cue);
      fireEvent.click(deathBtn);
      expect(board.getAttribute("data-killed")).toBe("true");
    }
  });

  test("switches directly across Lote 41 epic outsiders and werewolf lord forms with correct footprints and cues", () => {
    render(<MonsterTokenShowcase />);
    const board = screen.getByTestId("showcase-board");
    const findBtn = (re: RegExp) =>
      Array.from(document.querySelectorAll("button")).find((btn) => re.test(btn.textContent ?? ""))!;
    const attackBtn = findBtn(/^Atacar$/);
    const deathBtn = findBtn(/^Morrer$/);
    for (const [label, id, size, cue] of [
      [/^Diabo do fosso\s*Grande/, "pit-fiend", "large", "505 ms"],
      [/^Troll pseudonatural\s*Grande/, "pseudonatural-troll", "large", "485 ms"],
      [/^Titã\s*Enorme/, "titan", "huge", "525 ms"],
      [/^Titã ancião\s*Colossal/, "titan-elder", "colossal", "560 ms"],
      [/^Arconte da trombeta\s*Médio/, "trumpet-archon", "medium", "450 ms"],
      [/^Uvuudaum\s*Grande/, "uvuudaum", "large", "485 ms"],
      [/^Xixecal\s*Colossal/, "xixecal", "colossal", "565 ms"],
      [/^Senhor lobisomem em forma humana\s*Médio/, "werewolf-lord-human-form", "medium", "450 ms"],
      [/^Senhor lobisomem em forma híbrida\s*Grande/, "werewolf-lord-hybrid-form", "large", "485 ms"],
      [/^Senhor lobisomem em forma de lobo atroz\s*Grande/, "werewolf-lord-dire-wolf-form", "large", "512 ms"],
      [/^Diabo do fosso\s*Grande/, "pit-fiend", "large", "505 ms"],
    ] as const) {
      fireEvent.click(findBtn(label));
      expect(board.getAttribute("data-actor")).toBe(`preview-monster-${id}`);
      expect(board.getAttribute("data-mini")).toBe(id);
      expect(board.getAttribute("data-size")).toBe(size);
      fireEvent.click(attackBtn);
      expect(board.getAttribute("data-fx-actor")).toBe(board.getAttribute("data-actor"));
      expect(screen.getByRole("status").textContent).toContain(cue);
      fireEvent.click(deathBtn);
      expect(board.getAttribute("data-killed")).toBe("true");
    }
  });

  test("switches directly across Lote 42 frost giant jarl and epic undead with correct footprints and cues", () => {
    render(<MonsterTokenShowcase />);
    const board = screen.getByTestId("showcase-board");
    const findBtn = (re: RegExp) =>
      Array.from(document.querySelectorAll("button")).find((btn) => re.test(btn.textContent ?? ""))!;
    const attackBtn = findBtn(/^Atacar$/);
    const deathBtn = findBtn(/^Morrer$/);
    for (const [label, id, size, cue] of [
      [/^Jarl gigante do gelo guarda negro de 8º nível\s*Grande/, "frost-giant-jarl-8th-level-blackguard", "large", "505 ms"],
      [/^Atropal\s*Grande/, "atropal", "large", "485 ms"],
      [/^Demilich\s*Diminuto/, "demilich", "diminutive", "410 ms"],
      [/^Hunefer\s*Médio/, "hunefer", "medium", "455 ms"],
      [/^Aparição de lava\s*Médio/, "lavawight", "medium", "450 ms"],
      [/^Senhor múmia clérigo de 10º nível\s*Médio/, "mummy-lord-10th-level-cleric", "medium", "455 ms"],
      [/^Rastejador noturno\s*Imenso/, "nightcrawler", "gargantuan", "540 ms"],
      [/^Andarilho noturno\s*Enorme/, "nightwalker", "huge", "520 ms"],
      [/^Asa noturna\s*Enorme/, "nightwing", "huge", "515 ms"],
      [/^Sombra do vazio\s*Grande/, "shadow-of-the-void", "large", "480 ms"],
      [/^Jarl gigante do gelo guarda negro de 8º nível\s*Grande/, "frost-giant-jarl-8th-level-blackguard", "large", "505 ms"],
    ] as const) {
      fireEvent.click(findBtn(label));
      expect(board.getAttribute("data-actor")).toBe(`preview-monster-${id}`);
      expect(board.getAttribute("data-mini")).toBe(id);
      expect(board.getAttribute("data-size")).toBe(size);
      fireEvent.click(attackBtn);
      expect(board.getAttribute("data-fx-actor")).toBe(board.getAttribute("data-actor"));
      expect(screen.getByRole("status").textContent).toContain(cue);
      fireEvent.click(deathBtn);
      expect(board.getAttribute("data-killed")).toBe("true");
    }
  });

  test("switches directly across Lote 43 undead, golems, anaxim, living vault, and colossi with correct footprints and cues", () => {
    render(<MonsterTokenShowcase />);
    const board = screen.getByTestId("showcase-board");
    const findBtn = (re: RegExp) =>
      Array.from(document.querySelectorAll("button")).find((btn) => re.test(btn.textContent ?? ""))!;
    const attackBtn = findBtn(/^Atacar$/);
    const deathBtn = findBtn(/^Morrer$/);
    for (const [label, id, size, cue] of [
      [/^Forma de fogo\s*Grande/, "shape-of-fire", "large", "480 ms"],
      [/^Aparição do inverno\s*Médio/, "winterwight", "medium", "455 ms"],
      [/^Golem de adamante\s*Enorme/, "adamantine-golem", "huge", "525 ms"],
      [/^Anaxim\s*Médio/, "anaxim", "medium", "450 ms"],
      [/^Colosso de carne\s*Colossal/, "flesh-colossus", "colossal", "560 ms"],
      [/^Colosso de ferro\s*Colossal/, "iron-colossus", "colossal", "565 ms"],
      [/^Cofre vivo\s*Colossal/, "living-vault", "colossal", "560 ms"],
      [/^Marut\s*Grande/, "marut", "large", "495 ms"],
      [/^Golem de mithral\s*Enorme/, "mithral-golem", "huge", "510 ms"],
      [/^Colosso de pedra\s*Colossal/, "stone-colossus", "colossal", "565 ms"],
      [/^Forma de fogo\s*Grande/, "shape-of-fire", "large", "480 ms"],
    ] as const) {
      fireEvent.click(findBtn(label));
      expect(board.getAttribute("data-actor")).toBe(`preview-monster-${id}`);
      expect(board.getAttribute("data-mini")).toBe(id);
      expect(board.getAttribute("data-size")).toBe(size);
      fireEvent.click(attackBtn);
      expect(board.getAttribute("data-fx-actor")).toBe(board.getAttribute("data-actor"));
      expect(screen.getByRole("status").textContent).toContain(cue);
      fireEvent.click(deathBtn);
      expect(board.getAttribute("data-killed")).toBe("true");
    }
  });

  test("switches directly across Lote 44 umbral blot and epic aberrations with correct footprints and cues", () => {
    render(<MonsterTokenShowcase />);
    const board = screen.getByTestId("showcase-board");
    const findBtn = (re: RegExp) =>
      Array.from(document.querySelectorAll("button")).find((btn) => re.test(btn.textContent ?? ""))!;
    const attackBtn = findBtn(/^Atacar$/);
    const deathBtn = findBtn(/^Morrer$/);
    for (const [label, id, size, cue] of [
      [/^Mancha umbral\s*Médio/, "umbral-blot", "medium", "440 ms"],
      [/^Aboleth mago de 10º nível\s*Enorme/, "aboleth-mage-10th-level-wizard", "huge", "510 ms"],
      [/^Orbe balbuciante\s*Enorme/, "gibbering-orb", "huge", "515 ms"],
      [/^Ha-naga\s*Colossal/, "ha-naga", "colossal", "555 ms"],
      [/^Hagunemnon\s*Grande/, "hagunemnon", "large", "490 ms"],
      [/^Neh-Thalggu\s*Enorme/, "neh-thalggu", "huge", "515 ms"],
      [/^Neothelid\s*Imenso/, "neothelid", "gargantuan", "545 ms"],
      [/^Thorciasid\s*Médio/, "thorciasid", "medium", "445 ms"],
      [/^Vermiurge\s*Grande/, "vermiurge", "large", "490 ms"],
      [/^Verme que anda\s*Médio/, "worm-that-walks", "medium", "455 ms"],
      [/^Mancha umbral\s*Médio/, "umbral-blot", "medium", "440 ms"],
    ] as const) {
      fireEvent.click(findBtn(label));
      expect(board.getAttribute("data-actor")).toBe(`preview-monster-${id}`);
      expect(board.getAttribute("data-mini")).toBe(id);
      expect(board.getAttribute("data-size")).toBe(size);
      fireEvent.click(attackBtn);
      expect(board.getAttribute("data-fx-actor")).toBe(board.getAttribute("data-actor"));
      expect(screen.getByRole("status").textContent).toContain(cue);
      fireEvent.click(deathBtn);
      expect(board.getAttribute("data-killed")).toBe("true");
    }
  });

  test("switches directly across Lote 45 fey, gloom, mu spore, treant elder, genius loci, and devastation vermin with correct footprints and cues", () => {
    render(<MonsterTokenShowcase />);
    const board = screen.getByTestId("showcase-board");
    const findBtn = (re: RegExp) =>
      Array.from(document.querySelectorAll("button")).find((btn) => re.test(btn.textContent ?? ""))!;
    const attackBtn = findBtn(/^Atacar$/);
    const deathBtn = findBtn(/^Morrer$/);
    for (const [label, id, size, cue] of [
      [/^Caçador grisalho\s*Médio/, "hoary-hunter", "medium", "450 ms"],
      [/^Leshay\s*Médio/, "leshay", "medium", "445 ms"],
      [/^Gloom\s*Médio/, "gloom", "medium", "440 ms"],
      [/^Esporo mu\s*Colossal/, "mu-spore", "colossal", "560 ms"],
      [/^Ente ancião\s*Colossal/, "treant-elder", "colossal", "565 ms"],
      [/^Gênio do lugar\s*Colossal/, "genius-loci", "colossal", "555 ms"],
      [/^Besouro da devastação\s*Colossal/, "devastation-beetle", "colossal", "560 ms"],
      [/^Centopeia da devastação\s*Colossal/, "devastation-centipede", "colossal", "555 ms"],
      [/^Escorpião da devastação\s*Colossal/, "devastation-scorpion", "colossal", "560 ms"],
      [/^Aranha da devastação\s*Colossal/, "devastation-spider", "colossal", "555 ms"],
      [/^Caçador grisalho\s*Médio/, "hoary-hunter", "medium", "450 ms"],
    ] as const) {
      fireEvent.click(findBtn(label));
      expect(board.getAttribute("data-actor")).toBe(`preview-monster-${id}`);
      expect(board.getAttribute("data-mini")).toBe(id);
      expect(board.getAttribute("data-size")).toBe(size);
      fireEvent.click(attackBtn);
      expect(board.getAttribute("data-fx-actor")).toBe(board.getAttribute("data-actor"));
      expect(screen.getByRole("status").textContent).toContain(cue);
      fireEvent.click(deathBtn);
      expect(board.getAttribute("data-killed")).toBe("true");
    }
  });

  test("switches directly across Lote 46 ruin swarm and force dragons with correct footprints and cues", () => {
    render(<MonsterTokenShowcase />);
    const board = screen.getByTestId("showcase-board");
    const findBtn = (re: RegExp) =>
      Array.from(document.querySelectorAll("button")).find((btn) => re.test(btn.textContent ?? ""))!;
    const attackBtn = findBtn(/^Atacar$/);
    const deathBtn = findBtn(/^Morrer$/);
    for (const [label, id, size, cue] of [
      [/^Enxame da ruína\s*Miúdo/, "ruin-swarm", "tiny", "420 ms"],
      [/^Dragão da força muito jovem\s*Enorme/, "force-dragon-very-young", "huge", "515 ms"],
      [/^Dragão da força juvenil\s*Imenso/, "force-dragon-juvenile", "gargantuan", "535 ms"],
      [/^Dragão da força adulto\s*Imenso/, "force-dragon-adult", "gargantuan", "545 ms"],
      [/^Dragão da força adulto maduro\s*Colossal/, "force-dragon-mature-adult", "colossal", "555 ms"],
      [/^Dragão da força velho\s*Colossal/, "force-dragon-old", "colossal", "560 ms"],
      [/^Dragão da força muito velho\s*Colossal/, "force-dragon-very-old", "colossal", "565 ms"],
      [/^Dragão da força ancião\s*Colossal/, "force-dragon-ancient", "colossal", "570 ms"],
      [/^Dragão da força wyrm\s*Colossal/, "force-dragon-wyrm", "colossal", "575 ms"],
      [/^Dragão da força grande wyrm\s*Colossal/, "force-dragon-great-wyrm", "colossal", "580 ms"],
      [/^Enxame da ruína\s*Miúdo/, "ruin-swarm", "tiny", "420 ms"],
    ] as const) {
      fireEvent.click(findBtn(label));
      expect(board.getAttribute("data-actor")).toBe(`preview-monster-${id}`);
      expect(board.getAttribute("data-mini")).toBe(id);
      expect(board.getAttribute("data-size")).toBe(size);
      fireEvent.click(attackBtn);
      expect(board.getAttribute("data-fx-actor")).toBe(board.getAttribute("data-actor"));
      expect(screen.getByRole("status").textContent).toContain(cue);
      fireEvent.click(deathBtn);
      expect(board.getAttribute("data-killed")).toBe("true");
    }
  });

  test("switches directly across Lote 47 final force dragons and prismatic dragons with correct footprints and cues", () => {
    render(<MonsterTokenShowcase />);
    const board = screen.getByTestId("showcase-board");
    const findBtn = (re: RegExp) =>
      Array.from(document.querySelectorAll("button")).find((btn) => re.test(btn.textContent ?? ""))!;
    const attackBtn = findBtn(/^Atacar$/);
    const deathBtn = findBtn(/^Morrer$/);
    for (const [label, id, size, cue] of [
      [/^Dragão da força jovem\s*Imenso/, "force-dragon-young", "gargantuan", "530 ms"],
      [/^Dragão da força jovem adulto\s*Imenso/, "force-dragon-young-adult", "gargantuan", "540 ms"],
      [/^Dragão prismático muito jovem\s*Enorme/, "prismatic-dragon-very-young", "huge", "515 ms"],
      [/^Dragão prismático juvenil\s*Imenso/, "prismatic-dragon-juvenile", "gargantuan", "535 ms"],
      [/^Dragão prismático adulto\s*Colossal/, "prismatic-dragon-adult", "colossal", "555 ms"],
      [/^Dragão prismático adulto maduro\s*Colossal/, "prismatic-dragon-mature-adult", "colossal", "560 ms"],
      [/^Dragão prismático velho\s*Colossal/, "prismatic-dragon-old", "colossal", "565 ms"],
      [/^Dragão prismático muito velho\s*Colossal/, "prismatic-dragon-very-old", "colossal", "570 ms"],
      [/^Dragão prismático ancião\s*Colossal/, "prismatic-dragon-ancient", "colossal", "575 ms"],
      [/^Dragão prismático grande wyrm\s*Colossal/, "prismatic-dragon-great-wyrm", "colossal", "585 ms"],
      [/^Dragão da força jovem\s*Imenso/, "force-dragon-young", "gargantuan", "530 ms"],
    ] as const) {
      fireEvent.click(findBtn(label));
      expect(board.getAttribute("data-actor")).toBe(`preview-monster-${id}`);
      expect(board.getAttribute("data-mini")).toBe(id);
      expect(board.getAttribute("data-size")).toBe(size);
      fireEvent.click(attackBtn);
      expect(board.getAttribute("data-fx-actor")).toBe(board.getAttribute("data-actor"));
      expect(screen.getByRole("status").textContent).toContain(cue);
      fireEvent.click(deathBtn);
      expect(board.getAttribute("data-killed")).toBe("true");
    }
  });

});
