/**
 * @vitest-environment jsdom
 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { listMonsterCatalog } from "@/lib/data/srd/catalog";
import { MonsterCatalog } from "./MonsterCatalog";

vi.mock("./MonsterTokenPreview", () => ({
  MonsterTokenPreview: ({
    monsterId,
    size,
  }: {
    monsterId: string;
    name: string;
    size: string;
  }) => <div data-testid="monster-preview" data-monster={monsterId} data-size={size} />,
}));

vi.mock("./MonsterTokenShowcase", () => ({
  MonsterTokenShowcase: () => <div data-testid="monster-token-showcase" />,
}));

afterEach(() => {
  cleanup();
});

describe("MonsterCatalog", () => {
  test("uses one canonical dragon preview and switches directly between color and age sheets", () => {
    const ids = ["red-dragon-adult", "red-dragon-wyrmling", "blue-dragon-adult", "gold-dragon-adult", "troll"];
    const entries = listMonsterCatalog().filter(({ id }) => ids.includes(id));
    render(<MonsterCatalog entries={entries} />);
    for (const id of ids) {
      const entry = entries.find(e => e.id === id)!;
      fireEvent.click(screen.getByRole("cell", { name: entry.name }));
      const preview = screen.getByTestId("monster-preview");
      expect(preview.getAttribute("data-monster")).toBe(id);
      expect(preview.getAttribute("data-size")).toBe(entry.size);
    }
    for (const name of ["Neon", "Codex", "Opus", "Comparar"]) {
      expect(screen.queryByRole("button", { name })).toBeNull();
    }
  });

  test("directly selects all new catalog sheets including both spider sizes", () => {
    const ids = ["hobgoblin-1st-level-warrior", "ghoul", "monstrous-spider-medium", "monstrous-spider-large"];
    const entries = listMonsterCatalog().filter((entry) => ids.includes(entry.id));
    expect(entries).toHaveLength(4);
    render(<MonsterCatalog entries={entries} />);
    for (const id of [...ids, ids[0]]) {
      const entry = entries.find((entry) => entry.id === id)!;
      expect(entry.token).toBe("unique");
      const cell = screen.getByRole("cell", { name: entry.name });
      fireEvent.click(cell);
      const preview = screen.getByTestId("monster-preview");
      expect(preview.getAttribute("data-monster")).toBe(id);
      expect(preview.getAttribute("data-size")).toBe(entry.size);
    }
  });

  test("points the only canonical Mímico sheet at its animated Large token", () => {
    const entries = listMonsterCatalog().filter(({ id }) => id === "mimic" || id === "troll");
    render(<MonsterCatalog entries={entries} />);
    fireEvent.click(screen.getByRole("cell", { name: "Mímico" }));
    const preview = screen.getByTestId("monster-preview");
    expect(preview.getAttribute("data-monster")).toBe("mimic");
    expect(preview.getAttribute("data-size")).toBe("large");
    expect(screen.queryByRole("cell", { name: /mímico jovem/i })).toBeNull();
  });

  test("selects the adult red dragon by default and updates the 3D preview size across ages", () => {
    const entries = listMonsterCatalog().filter(e=>["red-dragon-adult","red-dragon-wyrmling","red-dragon-great-wyrm"].includes(e.id));
    render(<MonsterCatalog entries={entries} />);

    const preview = screen.getByTestId("monster-preview");
    expect(preview.getAttribute("data-monster")).toBe("red-dragon-adult");
    expect(preview.getAttribute("data-size")).toBe("huge");

    fireEvent.click(screen.getByRole("cell", { name: entries.find(e=>e.id==="red-dragon-wyrmling")!.name }));
    expect(screen.getByTestId("monster-preview").getAttribute("data-monster")).toBe("red-dragon-wyrmling");
    expect(screen.getByTestId("monster-preview").getAttribute("data-size")).toBe("medium");

    fireEvent.click(screen.getByRole("cell", { name: entries.find(e=>e.id==="red-dragon-great-wyrm")!.name }));
    expect(screen.getByTestId("monster-preview").getAttribute("data-monster")).toBe("red-dragon-great-wyrm");
    expect(screen.getByTestId("monster-preview").getAttribute("data-size")).toBe("colossal");
  });

  test("displays honest executable/partial/pending ability support badges for curated monsters", () => {
    const entries = listMonsterCatalog().filter(({ id }) =>
      ["wolf", "ochre-jelly", "otyugh", "mimic", "choker", "gelatinous-cube"].includes(id),
    );
    render(<MonsterCatalog entries={entries} />);

    fireEvent.click(screen.getByRole("cell", { name: "Lobo" }));
    expect(screen.getByTestId("monster-support-badge").textContent).toBe("Executável");
    expect(screen.getByText(/Derrubar pós-mordida/i)).toBeTruthy();

    fireEvent.click(screen.getByRole("cell", { name: "Mímico" }));
    expect(screen.getByTestId("monster-support-badge").textContent).toBe("Parcialmente executável");
    expect(screen.getByText(/Adesivo \(Força CD 16\)/i)).toBeTruthy();
    expect(screen.getByText(/Prender armas \/ Solvente/i)).toBeTruthy();

    fireEvent.click(screen.getByRole("cell", { name: "Otyugh" }));
    expect(screen.getByTestId("monster-support-badge").textContent).toBe("Parcialmente executável");
    expect(screen.getByText(/Agarrar Melhorado \(2 tentáculos/i)).toBeTruthy();
    expect(screen.getByText(/Doença \(Febre da Imundície\)/i)).toBeTruthy();

    fireEvent.click(screen.getByRole("cell", { name: "Cubo gelatinoso" }));
    expect(screen.getByTestId("monster-support-badge").textContent).toBe("Parcialmente executável");
    expect(screen.getByText(/Engolfar \+ Ácido \+ Paralisia/i)).toBeTruthy();
  });

  test("selects Bugbear, Ettercap, Troll, and Minotauro directly as unique animated tokens", () => {
    const ids = ["bugbear", "ettercap", "troll", "minotaur"];
    const entries = listMonsterCatalog().filter((entry) => ids.includes(entry.id));
    expect(entries).toHaveLength(4);
    render(<MonsterCatalog entries={entries} />);
    for (const id of [...ids, ids[0]]) {
      const entry = entries.find((item) => item.id === id)!;
      expect(entry.token).toBe("unique");
      fireEvent.click(screen.getByRole("cell", { name: entry.name }));
      const preview = screen.getByTestId("monster-preview");
      expect(preview.getAttribute("data-monster")).toBe(id);
      expect(preview.getAttribute("data-size")).toBe(entry.size);
    }
  });

  test("selects Owlbear, Harpy, Medusa, and Shambling Mound directly as unique animated tokens", () => {
    const ids = ["owlbear", "harpy", "medusa", "shambling-mound"];
    const entries = listMonsterCatalog().filter((entry) => ids.includes(entry.id));
    expect(entries).toHaveLength(4);
    render(<MonsterCatalog entries={entries} />);
    for (const id of [...ids, ids[0]]) {
      const entry = entries.find((item) => item.id === id)!;
      expect(entry.token).toBe("unique");
      fireEvent.click(screen.getByRole("cell", { name: entry.name }));
      const preview = screen.getByTestId("monster-preview");
      expect(preview.getAttribute("data-monster")).toBe(id);
      expect(preview.getAttribute("data-size")).toBe(entry.size);
    }
  });

  test("switches between the four 2×2 giants and back without a generic model", () => {
    const ids = ["hill-giant", "stone-giant", "frost-giant", "fire-giant"];
    const entries = listMonsterCatalog().filter((entry) => ids.includes(entry.id));
    expect(entries).toHaveLength(ids.length);
    render(<MonsterCatalog entries={entries} />);
    for (const id of [...ids, ids[0]]) {
      const entry = entries.find((item) => item.id === id)!;
      expect(entry.token).toBe("unique");
      fireEvent.click(screen.getByRole("cell", { name: entry.name }));
      const preview = screen.getByTestId("monster-preview");
      expect(preview.getAttribute("data-monster")).toBe(id);
      expect(preview.getAttribute("data-size")).toBe("large");
    }
  });

  test("switches directly between all eight aberration and undead models", () => {
    const ids = [
      "aboleth", "mummy", "chuul", "wight", "otyugh", "bodak", "roper", "mohrg",
    ];
    const entries = listMonsterCatalog().filter((entry) => ids.includes(entry.id));
    expect(entries).toHaveLength(8);
    render(<MonsterCatalog entries={entries} />);
    for (const id of [...ids, ids[0]]) {
      const entry = entries.find((item) => item.id === id)!;
      expect(entry.token).toBe("unique");
      fireEvent.click(screen.getByRole("cell", { name: entry.name }));
      const preview = screen.getByTestId("monster-preview");
      expect(preview.getAttribute("data-monster")).toBe(id);
      expect(preview.getAttribute("data-size")).toBe(entry.size);
    }
  });

  test("switches directly across Hellhound, Barghest, Greater Barghest, Chain Devil, and Vrock as unique animated tokens", () => {
    const ids = ["hellhound", "barghest", "greater-barghest", "chain-devil", "vrock"];
    const entries = listMonsterCatalog().filter((entry) => ids.includes(entry.id));
    expect(entries).toHaveLength(5);
    render(<MonsterCatalog entries={entries} />);
    for (const id of [...ids, ids[0]]) {
      const entry = entries.find((item) => item.id === id)!;
      expect(entry.token).toBe("unique");
      fireEvent.click(screen.getByRole("cell", { name: entry.name }));
      const preview = screen.getByTestId("monster-preview");
      expect(preview.getAttribute("data-monster")).toBe(id);
      expect(preview.getAttribute("data-size")).toBe(entry.size);
    }
  });

  test("switches directly across all 10 Lote 01 equids and bears as unique animated tokens", () => {
    const ids = [
      "horse-light",
      "horse-heavy",
      "mule",
      "warhorse-light",
      "warhorse-heavy",
      "bear-black",
      "bear-brown",
      "bear-polar",
      "dire-bear",
      "legendary-bear",
    ];
    const entries = listMonsterCatalog().filter((entry) => ids.includes(entry.id));
    expect(entries).toHaveLength(10);
    render(<MonsterCatalog entries={entries} />);
    for (const id of [...ids, ids[0]]) {
      const entry = entries.find((item) => item.id === id)!;
      expect(entry.token).toBe("unique");
      fireEvent.click(screen.getByRole("cell", { name: entry.name }));
      const preview = screen.getByTestId("monster-preview");
      expect(preview.getAttribute("data-monster")).toBe(id);
      expect(preview.getAttribute("data-size")).toBe(entry.size);
    }
  });

  test("switches directly across all 10 Lote 02 felines and prehistoric beasts as unique animated tokens", () => {
    const ids = [
      "cheetah",
      "leopard",
      "lion",
      "tiger",
      "dire-lion",
      "dire-tiger",
      "legendary-tiger",
      "deinonychus",
      "megaraptor",
      "elasmosaurus",
    ];
    const entries = listMonsterCatalog().filter((entry) => ids.includes(entry.id));
    expect(entries).toHaveLength(10);
    render(<MonsterCatalog entries={entries} />);
    for (const id of [...ids, ids[0]]) {
      const entry = entries.find((item) => item.id === id)!;
      expect(entry.token).toBe("unique");
      fireEvent.click(screen.getByRole("cell", { name: entry.name }));
      const preview = screen.getByTestId("monster-preview");
      expect(preview.getAttribute("data-monster")).toBe(id);
      expect(preview.getAttribute("data-size")).toBe(entry.size);
    }
  });

  test("switches directly across all 10 Lote 03 dinosaurs, sharks, and snakes as unique animated tokens", () => {
    const ids = [
      "tyrannosaurus",
      "triceratops",
      "shark-medium",
      "shark-large",
      "shark-huge",
      "dire-shark",
      "snake-medium-viper",
      "constrictor-snake",
      "snake-large-viper",
      "snake-huge-viper",
    ];
    const entries = listMonsterCatalog().filter((entry) => ids.includes(entry.id));
    expect(entries).toHaveLength(10);
    render(<MonsterCatalog entries={entries} />);
    for (const id of [...ids, ids[0]]) {
      const entry = entries.find((item) => item.id === id)!;
      expect(entry.token).toBe("unique");
      fireEvent.click(screen.getByRole("cell", { name: entry.name }));
      const preview = screen.getByTestId("monster-preview");
      expect(preview.getAttribute("data-monster")).toBe(id);
      expect(preview.getAttribute("data-size")).toBe(entry.size);
    }
  });

  test("switches directly across all 10 Lote 04 beasts, whales, crocs, and bat swarm as unique animated tokens", () => {
    const ids = [
      "constrictor-snake-giant",
      "ape",
      "baleen-whale",
      "bat-swarm",
      "bison",
      "boar",
      "cachalot-whale",
      "camel",
      "crocodile",
      "crocodile-giant",
    ];
    const entries = listMonsterCatalog().filter((entry) => ids.includes(entry.id));
    expect(entries).toHaveLength(10);
    render(<MonsterCatalog entries={entries} />);
    for (const id of [...ids, ids[0]]) {
      const entry = entries.find((item) => item.id === id)!;
      expect(entry.token).toBe("unique");
      fireEvent.click(screen.getByRole("cell", { name: entry.name }));
      const preview = screen.getByTestId("monster-preview");
      expect(preview.getAttribute("data-monster")).toBe(id);
      expect(preview.getAttribute("data-size")).toBe(entry.size);
    }
  });

  test("switches directly across all 10 Lote 05 dire beasts, elephant, canids, monitor lizard, and manta ray", () => {
    const ids = [
      "dire-ape",
      "dire-badger",
      "dire-boar",
      "dire-weasel",
      "dire-wolverine",
      "dog-riding",
      "elephant",
      "hyena",
      "lizard-monitor",
      "manta-ray",
    ];
    const entries = listMonsterCatalog().filter((entry) => ids.includes(entry.id));
    expect(entries).toHaveLength(10);
    render(<MonsterCatalog entries={entries} />);
    for (const id of [...ids, ids[0]]) {
      const entry = entries.find((item) => item.id === id)!;
      expect(entry.token).toBe("unique");
      fireEvent.click(screen.getByRole("cell", { name: entry.name }));
      const preview = screen.getByTestId("monster-preview");
      expect(preview.getAttribute("data-monster")).toBe(id);
      expect(preview.getAttribute("data-size")).toBe(entry.size);
    }
  });

  test("switches directly across all 10 Lote 06 aquatic, swarm, rhino, roc, wolverine, and 6-headed hydra tokens", () => {
    const ids = [
      "octopus",
      "octopus-giant",
      "orca",
      "rat-swarm",
      "rhinoceros",
      "roc",
      "squid",
      "squid-giant",
      "wolverine",
      "six-headed-hydra",
    ];
    const entries = listMonsterCatalog().filter((entry) => ids.includes(entry.id));
    expect(entries).toHaveLength(10);
    render(<MonsterCatalog entries={entries} />);
    for (const id of [...ids, ids[0]]) {
      const entry = entries.find((item) => item.id === id)!;
      expect(entry.token).toBe("unique");
      fireEvent.click(screen.getByRole("cell", { name: entry.name }));
      const preview = screen.getByTestId("monster-preview");
      expect(preview.getAttribute("data-monster")).toBe(id);
      expect(preview.getAttribute("data-size")).toBe(entry.size);
    }
  });

  test("switches directly across all 10 Lote 07 hydras (7-12) and winged sphinxes as unique animated tokens", () => {
    const ids = [
      "seven-headed-hydra",
      "eight-headed-hydra",
      "nine-headed-hydra",
      "ten-headed-hydra",
      "eleven-headed-hydra",
      "twelve-headed-hydra",
      "hieracosphinx",
      "criosphinx",
      "gynosphinx",
      "androsphinx",
    ];
    const entries = listMonsterCatalog().filter((entry) => ids.includes(entry.id));
    expect(entries).toHaveLength(10);
    render(<MonsterCatalog entries={entries} />);
    for (const id of [...ids, ids[0]]) {
      const entry = entries.find((item) => item.id === id)!;
      expect(entry.token).toBe("unique");
      fireEvent.click(screen.getByRole("cell", { name: entry.name }));
      const preview = screen.getByTestId("monster-preview");
      expect(preview.getAttribute("data-monster")).toBe(id);
      expect(preview.getAttribute("data-size")).toBe(entry.size);
    }
  });

  test("switches directly across all 10 Lote 08 magical beasts as unique animated tokens", () => {
    const ids = [
      "aranea",
      "behir",
      "blink-dog",
      "celestial-charger-7th-level-cleric",
      "cockatrice",
      "darkmantle",
      "digester",
      "dragonne",
      "eagle-giant",
      "ethereal-marauder",
    ];
    const entries = listMonsterCatalog().filter((entry) => ids.includes(entry.id));
    expect(entries).toHaveLength(10);
    render(<MonsterCatalog entries={entries} />);
    for (const id of [...ids, ids[0]]) {
      const entry = entries.find((item) => item.id === id)!;
      expect(entry.token).toBe("unique");
      fireEvent.click(screen.getByRole("cell", { name: entry.name }));
      const preview = screen.getByTestId("monster-preview");
      expect(preview.getAttribute("data-monster")).toBe(id);
      expect(preview.getAttribute("data-size")).toBe(entry.size);
    }
  });

  test("switches directly across all 10 Lote 09 frost worm, girallon, gorgon, kraken, and magical beasts", () => {
    const ids = [
      "frost-worm",
      "girallon",
      "gorgon",
      "gray-glutton",
      "gray-render",
      "hellwasp-swarm",
      "hippogriff",
      "hoary-steed",
      "kraken",
      "krenshar",
    ];
    const entries = listMonsterCatalog().filter((entry) => ids.includes(entry.id));
    expect(entries).toHaveLength(10);
    render(<MonsterCatalog entries={entries} />);
    for (const id of [...ids, ids[0]]) {
      const entry = entries.find((item) => item.id === id)!;
      expect(entry.token).toBe("unique");
      fireEvent.click(screen.getByRole("cell", { name: entry.name }));
      const preview = screen.getByTestId("monster-preview");
      expect(preview.getAttribute("data-monster")).toBe(id);
      expect(preview.getAttribute("data-size")).toBe(entry.size);
    }
  });

  test("switches directly across all 10 Lote 10 magical beasts as unique animated tokens", () => {
    const ids = [
      "lamia",
      "lammasu",
      "owl-giant",
      "pegasus",
      "phase-spider",
      "puppeteer",
      "puppeteer-flesh-harrower",
      "purple-worm",
      "remorhaz",
      "sea-cat",
    ];
    const entries = listMonsterCatalog().filter((entry) => ids.includes(entry.id));
    expect(entries).toHaveLength(10);
    render(<MonsterCatalog entries={entries} />);
    for (const id of [...ids, ids[0]]) {
      const entry = entries.find((item) => item.id === id)!;
      expect(entry.token).toBe("unique");
      fireEvent.click(screen.getByRole("cell", { name: entry.name }));
      const preview = screen.getByTestId("monster-preview");
      expect(preview.getAttribute("data-monster")).toBe(id);
      expect(preview.getAttribute("data-size")).toBe(entry.size);
    }
  });

  test("switches directly across all 10 Lote 11 magical beasts and rat/wolf lycanthropes as unique animated tokens", () => {
    const ids = [
      "shocker-lizard",
      "spider-eater",
      "unicorn",
      "winter-wolf",
      "yrthak",
      "wererat-dire-rat-form",
      "wererat-human-form",
      "wererat-hybrid-form",
      "werewolf-human-form",
      "werewolf-hybrid-form",
    ];
    const entries = listMonsterCatalog().filter((entry) => ids.includes(entry.id));
    expect(entries).toHaveLength(10);
    render(<MonsterCatalog entries={entries} />);
    for (const id of [...ids, ids[0]]) {
      const entry = entries.find((item) => item.id === id)!;
      expect(entry.token).toBe("unique");
      fireEvent.click(screen.getByRole("cell", { name: entry.name }));
      const preview = screen.getByTestId("monster-preview");
      expect(preview.getAttribute("data-monster")).toBe(id);
      expect(preview.getAttribute("data-size")).toBe(entry.size);
    }
  });

  test("switches directly across all 10 Lote 12 wolf, boar, bear, and tiger lycanthropes as unique animated tokens", () => {
    const ids = [
      "werewolf-wolf-form",
      "wereboar-boar-form",
      "wereboar-human-form",
      "wereboar-hybrid-form",
      "werebear-bear-form",
      "werebear-human-form",
      "werebear-hybrid-form",
      "weretiger-human-form",
      "weretiger-hybrid-form",
      "weretiger-tiger-form",
    ];
    const entries = listMonsterCatalog().filter((entry) => ids.includes(entry.id));
    expect(entries).toHaveLength(10);
    render(<MonsterCatalog entries={entries} />);
    for (const id of [...ids, ids[0]]) {
      const entry = entries.find((item) => item.id === id)!;
      expect(entry.token).toBe("unique");
      fireEvent.click(screen.getByRole("cell", { name: entry.name }));
      const preview = screen.getByTestId("monster-preview");
      expect(preview.getAttribute("data-monster")).toBe(id);
      expect(preview.getAttribute("data-size")).toBe(entry.size);
    }
  });

  test("switches directly across all 10 Lote 13 humanoids and hill giant dire wereboar forms as unique animated tokens", () => {
    const ids = [
      "blue-1st-level-psion-telepath",
      "drow-1st-level-warrior",
      "duergar-1st-level-warrior",
      "gnoll",
      "goblin-adept",
      "lizardfolk",
      "svirfneblin-1st-level-warrior",
      "troglodyte",
      "hill-giant-dire-wereboar-dire-boar-form",
      "hill-giant-dire-wereboar-giant-form",
    ];
    const entries = listMonsterCatalog().filter((entry) => ids.includes(entry.id));
    expect(entries).toHaveLength(10);
    render(<MonsterCatalog entries={entries} />);
    for (const id of [...ids, ids[0]]) {
      const entry = entries.find((item) => item.id === id)!;
      expect(entry.token).toBe("unique");
      fireEvent.click(screen.getByRole("cell", { name: entry.name }));
      const preview = screen.getByTestId("monster-preview");
      expect(preview.getAttribute("data-monster")).toBe(id);
      expect(preview.getAttribute("data-size")).toBe(entry.size);
    }
  });

  test("switches directly across all 10 Lote 14 giants and monstrous centipedes as unique animated tokens", () => {
    const ids = [
      "hill-giant-dire-wereboar-hybrid-boar-form",
      "cloud-giant",
      "ettin",
      "half-giant-1st-level-warrior",
      "ogre-4th-level-barbarian",
      "ogre-mage",
      "storm-giant",
      "troll-hunter-6th-level-ranger",
      "monstrous-centipede-large",
      "monstrous-centipede-huge",
    ];
    const entries = listMonsterCatalog().filter((entry) => ids.includes(entry.id));
    expect(entries).toHaveLength(10);
    render(<MonsterCatalog entries={entries} />);
    for (const id of [...ids, ids[0]]) {
      const entry = entries.find((item) => item.id === id)!;
      expect(entry.token).toBe("unique");
      fireEvent.click(screen.getByRole("cell", { name: entry.name }));
      const preview = screen.getByTestId("monster-preview");
      expect(preview.getAttribute("data-monster")).toBe(id);
      expect(preview.getAttribute("data-size")).toBe(entry.size);
    }
  });

  test("switches directly across all 10 Lote 15 monstrous centipedes, scorpions, and spiders as unique animated tokens", () => {
    const ids = [
      "monstrous-centipede-gargantuan",
      "monstrous-centipede-colossal",
      "monstrous-scorpion-medium",
      "monstrous-scorpion-large",
      "monstrous-scorpion-huge",
      "monstrous-scorpion-gargantuan",
      "monstrous-scorpion-colossal",
      "monstrous-spider-huge",
      "monstrous-spider-gargantuan",
      "monstrous-spider-colossal",
    ];
    const entries = listMonsterCatalog().filter((entry) => ids.includes(entry.id));
    expect(entries).toHaveLength(10);
    render(<MonsterCatalog entries={entries} />);
    for (const id of [...ids, ids[0]]) {
      const entry = entries.find((item) => item.id === id)!;
      expect(entry.token).toBe("unique");
      fireEvent.click(screen.getByRole("cell", { name: entry.name }));
      const preview = screen.getByTestId("monster-preview");
      expect(preview.getAttribute("data-monster")).toBe(id);
      expect(preview.getAttribute("data-size")).toBe(entry.size);
    }
  });

  test("switches directly across all 10 Lote 16 giant insects and vermin swarms as unique animated tokens", () => {
    const ids = [
      "giant-ant-worker",
      "giant-ant-queen",
      "giant-ant-soldier",
      "centipede-swarm",
      "giant-bee",
      "giant-bombardier-beetle",
      "giant-praying-mantis",
      "giant-stag-beetle",
      "giant-wasp",
      "locust-swarm",
    ];
    const entries = listMonsterCatalog().filter((entry) => ids.includes(entry.id));
    expect(entries).toHaveLength(10);
    render(<MonsterCatalog entries={entries} />);
    for (const id of [...ids, ids[0]]) {
      const entry = entries.find((item) => item.id === id)!;
      expect(entry.token).toBe("unique");
      fireEvent.click(screen.getByRole("cell", { name: entry.name }));
      const preview = screen.getByTestId("monster-preview");
      expect(preview.getAttribute("data-monster")).toBe(id);
      expect(preview.getAttribute("data-size")).toBe(entry.size);
    }
  });

  test("switches directly across all 10 Lote 17 spider swarm and undead tokens as unique animated tokens", () => {
    const ids = [
      "spider-swarm",
      "advanced-megaraptor-skeleton",
      "allip",
      "bugbear-zombie",
      "caller-in-darkness",
      "chimera-skeleton",
      "cloud-giant-skeleton",
      "devourer",
      "dread-wraith",
      "ettin-skeleton",
    ];
    const entries = listMonsterCatalog().filter((entry) => ids.includes(entry.id));
    expect(entries).toHaveLength(10);
    render(<MonsterCatalog entries={entries} />);
    for (const id of [...ids, ids[0]]) {
      const entry = entries.find((item) => item.id === id)!;
      expect(entry.token).toBe("unique");
      fireEvent.click(screen.getByRole("cell", { name: entry.name }));
      const preview = screen.getByTestId("monster-preview");
      expect(preview.getAttribute("data-monster")).toBe(id);
      expect(preview.getAttribute("data-size")).toBe(entry.size);
    }
  });

  test("switches directly across all 10 Lote 18 undead tokens as unique animated tokens", () => {
    const ids = [
      "ghast",
      "gray-render-zombie",
      "greater-shadow",
      "minotaur-zombie",
      "ogre-zombie",
      "owlbear-skeleton",
      "shadow",
      "troglodyte-zombie",
      "troll-skeleton",
      "vampire-spawn",
    ];
    const entries = listMonsterCatalog().filter((entry) => ids.includes(entry.id));
    expect(entries).toHaveLength(10);
    render(<MonsterCatalog entries={entries} />);
    for (const id of [...ids, ids[0]]) {
      const entry = entries.find((item) => item.id === id)!;
      expect(entry.token).toBe("unique");
      fireEvent.click(screen.getByRole("cell", { name: entry.name }));
      const preview = screen.getByTestId("monster-preview");
      expect(preview.getAttribute("data-monster")).toBe(id);
      expect(preview.getAttribute("data-size")).toBe(entry.size);
    }
  });

  test("switches directly across all 10 Lote 19 undead and animated object tokens as unique animated tokens", () => {
    const ids = [
      "wolf-skeleton",
      "wraith",
      "wyvern-zombie",
      "young-adult-red-dragon-skeleton",
      "animated-object-small",
      "animated-object-medium",
      "animated-object-large",
      "animated-object-huge",
      "animated-object-gargantuan",
      "animated-object-colossal",
    ];
    const entries = listMonsterCatalog().filter((entry) => ids.includes(entry.id));
    expect(entries).toHaveLength(10);
    render(<MonsterCatalog entries={entries} />);
    for (const id of [...ids, ids[0]]) {
      const entry = entries.find((item) => item.id === id)!;
      expect(entry.token).toBe("unique");
      fireEvent.click(screen.getByRole("cell", { name: entry.name }));
      const preview = screen.getByTestId("monster-preview");
      expect(preview.getAttribute("data-monster")).toBe(id);
      expect(preview.getAttribute("data-size")).toBe(entry.size);
    }
  });

  test("switches directly across all 10 Lote 20 constructs and monstrous humanoids as unique animated tokens", () => {
    const ids = [
      "clay-golem",
      "flesh-golem",
      "homunculus",
      "psion-killer",
      "retriever",
      "zelekhut",
      "annis",
      "centaur",
      "derro",
      "doppelganger",
    ];
    const entries = listMonsterCatalog().filter((entry) => ids.includes(entry.id));
    expect(entries).toHaveLength(10);
    render(<MonsterCatalog entries={entries} />);
    for (const id of [...ids, ids[0]]) {
      const entry = entries.find((item) => item.id === id)!;
      expect(entry.token).toBe("unique");
      fireEvent.click(screen.getByRole("cell", { name: entry.name }));
      const preview = screen.getByTestId("monster-preview");
      expect(preview.getAttribute("data-monster")).toBe(id);
      expect(preview.getAttribute("data-size")).toBe(entry.size);
    }
  });

  test("switches directly across all 10 Lote 21 monstrous humanoids and aberrations as unique animated tokens", () => {
    const ids = [
      "green-hag",
      "grimlock",
      "harpy-archer-7th-level-fighter",
      "phthisic",
      "sahuagin",
      "sea-hag",
      "unbodied",
      "aboleth-psionic",
      "athach",
      "choker",
    ];
    const entries = listMonsterCatalog().filter((entry) => ids.includes(entry.id));
    expect(entries).toHaveLength(10);
    render(<MonsterCatalog entries={entries} />);
    for (const id of [...ids, ids[0]]) {
      const entry = entries.find((item) => item.id === id)!;
      expect(entry.token).toBe("unique");
      fireEvent.click(screen.getByRole("cell", { name: entry.name }));
      const preview = screen.getByTestId("monster-preview");
      expect(preview.getAttribute("data-monster")).toBe(id);
      expect(preview.getAttribute("data-size")).toBe(entry.size);
    }
  });

  test("switches directly across all 10 Lote 22 aberration tokens as unique animated tokens", () => {
    const ids = [
      "cloaker",
      "dark-naga",
      "delver",
      "destrachan",
      "drider",
      "ethereal-filcher",
      "folugub",
      "gibbering-mouther",
      "grick",
      "guardian-naga",
    ];
    const entries = listMonsterCatalog().filter((entry) => ids.includes(entry.id));
    expect(entries).toHaveLength(10);
    render(<MonsterCatalog entries={entries} />);
    for (const id of [...ids, ids[0]]) {
      const entry = entries.find((item) => item.id === id)!;
      expect(entry.token).toBe("unique");
      fireEvent.click(screen.getByRole("cell", { name: entry.name }));
      const preview = screen.getByTestId("monster-preview");
      expect(preview.getAttribute("data-monster")).toBe(id);
      expect(preview.getAttribute("data-size")).toBe(entry.size);
    }
  });

  test("switches directly across all 10 Lote 23 final aberration tokens as unique animated tokens", () => {
    const ids = [
      "intellect-devourer",
      "phasm",
      "rust-monster",
      "skum",
      "spirit-naga",
      "temporal-filcher",
      "thought-eater",
      "thought-slayer",
      "water-naga",
      "will-o-wisp",
    ];
    const entries = listMonsterCatalog().filter((entry) => ids.includes(entry.id));
    expect(entries).toHaveLength(10);
    render(<MonsterCatalog entries={entries} />);
    for (const id of [...ids, ids[0]]) {
      const entry = entries.find((item) => item.id === id)!;
      expect(entry.token).toBe("unique");
      fireEvent.click(screen.getByRole("cell", { name: entry.name }));
      const preview = screen.getByTestId("monster-preview");
      expect(preview.getAttribute("data-monster")).toBe(id);
      expect(preview.getAttribute("data-size")).toBe(entry.size);
    }
  });

  test("switches directly across all 10 Lote 24 dragon, elemental, and assassin vine tokens as unique animated tokens", () => {
    const ids = [
      "dragon-turtle",
      "force-dragon-wyrmling",
      "golden-protector-celestial-half-dragon-lammasu",
      "pseudodragon",
      "belker",
      "crysmal",
      "invisible-stalker",
      "magmin",
      "thoqqua",
      "assassin-vine",
    ];
    const entries = listMonsterCatalog().filter((entry) => ids.includes(entry.id));
    expect(entries).toHaveLength(10);
    render(<MonsterCatalog entries={entries} />);
    for (const id of [...ids, ids[0]]) {
      const entry = entries.find((item) => item.id === id)!;
      expect(entry.token).toBe("unique");
      fireEvent.click(screen.getByRole("cell", { name: entry.name }));
      const preview = screen.getByTestId("monster-preview");
      expect(preview.getAttribute("data-monster")).toBe(id);
      expect(preview.getAttribute("data-size")).toBe(entry.size);
    }
  });

  test("switches directly across all 10 Lote 25 plant, ooze, and dryad tokens as unique animated tokens", () => {
    const ids = [
      "phantom-fungus",
      "shrieker",
      "tendriculos",
      "treant",
      "udoroot",
      "violet-fungus",
      "black-pudding",
      "elder-black-pudding",
      "gray-ooze",
      "dryad",
    ];
    const entries = listMonsterCatalog().filter((entry) => ids.includes(entry.id));
    expect(entries).toHaveLength(10);
    render(<MonsterCatalog entries={entries} />);
    for (const id of [...ids, ids[0]]) {
      const entry = entries.find((item) => item.id === id)!;
      expect(entry.token).toBe("unique");
      fireEvent.click(screen.getByRole("cell", { name: entry.name }));
      const preview = screen.getByTestId("monster-preview");
      expect(preview.getAttribute("data-monster")).toBe(id);
      expect(preview.getAttribute("data-size")).toBe(entry.size);
    }
  });

  test("switches directly across all 10 Lote 26 fey and mephit tokens as unique animated tokens", () => {
    const ids = [
      "grig",
      "nixie",
      "nymph",
      "pixie",
      "satyr",
      "air-mephit",
      "dust-mephit",
      "earth-mephit",
      "fire-mephit",
      "ice-mephit",
    ];
    const entries = listMonsterCatalog().filter((entry) => ids.includes(entry.id));
    expect(entries).toHaveLength(10);
    render(<MonsterCatalog entries={entries} />);
    for (const id of [...ids, ids[0]]) {
      const entry = entries.find((item) => item.id === id)!;
      expect(entry.token).toBe("unique");
      fireEvent.click(screen.getByRole("cell", { name: entry.name }));
      const preview = screen.getByTestId("monster-preview");
      expect(preview.getAttribute("data-monster")).toBe(id);
      expect(preview.getAttribute("data-size")).toBe(entry.size);
    }
  });

  test("switches directly across all 10 Lote 27 mephit, arrowhawk, and tojanida tokens as unique animated tokens", () => {
    const ids = [
      "magma-mephit",
      "ooze-mephit",
      "salt-mephit",
      "steam-mephit",
      "water-mephit",
      "juvenile-arrowhawk",
      "adult-arrowhawk",
      "elder-arrowhawk",
      "juvenile-tojanida",
      "adult-tojanida",
    ];
    const entries = listMonsterCatalog().filter((entry) => ids.includes(entry.id));
    expect(entries).toHaveLength(10);
    render(<MonsterCatalog entries={entries} />);
    for (const id of [...ids, ids[0]]) {
      const entry = entries.find((item) => item.id === id)!;
      expect(entry.token).toBe("unique");
      fireEvent.click(screen.getByRole("cell", { name: entry.name }));
      const preview = screen.getByTestId("monster-preview");
      expect(preview.getAttribute("data-monster")).toBe(id);
      expect(preview.getAttribute("data-size")).toBe(entry.size);
    }
  });

  test("switches directly across all 10 Lote 28 tojanida, xorn, salamander, and outsider tokens as unique animated tokens", () => {
    const ids = [
      "elder-tojanida",
      "minor-xorn",
      "average-xorn",
      "elder-xorn",
      "flamebrother-salamander",
      "average-salamander",
      "noble-salamander",
      "abyssal-greater-basilisk",
      "achaierai",
      "avoral",
    ];
    const entries = listMonsterCatalog().filter((entry) => ids.includes(entry.id));
    expect(entries).toHaveLength(10);
    render(<MonsterCatalog entries={entries} />);
    for (const id of [...ids, ids[0]]) {
      const entry = entries.find((item) => item.id === id)!;
      expect(entry.token).toBe("unique");
      fireEvent.click(screen.getByRole("cell", { name: entry.name }));
      const preview = screen.getByTestId("monster-preview");
      expect(preview.getAttribute("data-monster")).toBe(id);
      expect(preview.getAttribute("data-size")).toBe(entry.size);
    }
  });

  test("switches directly across all 10 Lote 29 outsider tokens as unique animated tokens", () => {
    const ids = [
      "azer",
      "babau",
      "barbed-devil",
      "bearded-devil",
      "bebilith",
      "bone-devil",
      "bralani",
      "cerebrilith",
      "chaos-beast",
      "couatl",
    ];
    const entries = listMonsterCatalog().filter((entry) => ids.includes(entry.id));
    expect(entries).toHaveLength(10);
    render(<MonsterCatalog entries={entries} />);
    for (const id of [...ids, ids[0]]) {
      const entry = entries.find((item) => item.id === id)!;
      expect(entry.token).toBe("unique");
      fireEvent.click(screen.getByRole("cell", { name: entry.name }));
      const preview = screen.getByTestId("monster-preview");
      expect(preview.getAttribute("data-monster")).toBe(id);
      expect(preview.getAttribute("data-size")).toBe(entry.size);
    }
  });

  test("switches directly across all 10 Lote 30 outsider tokens as unique animated tokens", () => {
    const ids = [
      "couatl-psionic",
      "djinni",
      "dretch",
      "efreeti",
      "erinyes",
      "formian-myrmarch",
      "formian-taskmaster",
      "formian-warrior",
      "ghaele",
      "glabrezu",
    ];
    const entries = listMonsterCatalog().filter((entry) => ids.includes(entry.id));
    expect(entries).toHaveLength(10);
    render(<MonsterCatalog entries={entries} />);
    for (const id of [...ids, ids[0]]) {
      const entry = entries.find((item) => item.id === id)!;
      expect(entry.token).toBe("unique");
      fireEvent.click(screen.getByRole("cell", { name: entry.name }));
      const preview = screen.getByTestId("monster-preview");
      expect(preview.getAttribute("data-monster")).toBe(id);
      expect(preview.getAttribute("data-size")).toBe(entry.size);
    }
  });

  test("switches directly across all 10 Lote 31 outsider tokens as unique animated tokens", () => {
    const ids = [
      "hellcat",
      "hezrou",
      "hound-archon",
      "howler",
      "ice-devil",
      "imp",
      "janni",
      "lantern-archon",
      "leonal",
      "lillend",
    ];
    const entries = listMonsterCatalog().filter((entry) => ids.includes(entry.id));
    expect(entries).toHaveLength(10);
    render(<MonsterCatalog entries={entries} />);
    for (const id of [...ids, ids[0]]) {
      const entry = entries.find((item) => item.id === id)!;
      expect(entry.token).toBe("unique");
      fireEvent.click(screen.getByRole("cell", { name: entry.name }));
      const preview = screen.getByTestId("monster-preview");
      expect(preview.getAttribute("data-monster")).toBe(id);
      expect(preview.getAttribute("data-size")).toBe(entry.size);
    }
  });

  test("switches directly across all 10 Lote 32 outsider tokens as unique animated tokens", () => {
    const ids = [
      "mercane",
      "nessian-warhound",
      "night-hag",
      "nightmare",
      "nightmare-cauchemar",
      "quasit",
      "rakshasa",
      "rast",
      "ravid",
      "shadow-mastiff",
    ];
    const entries = listMonsterCatalog().filter((entry) => ids.includes(entry.id));
    expect(entries).toHaveLength(10);
    render(<MonsterCatalog entries={entries} />);
    for (const id of [...ids, ids[0]]) {
      const entry = entries.find((item) => item.id === id)!;
      expect(entry.token).toBe("unique");
      fireEvent.click(screen.getByRole("cell", { name: entry.name }));
      const preview = screen.getByTestId("monster-preview");
      expect(preview.getAttribute("data-monster")).toBe(id);
      expect(preview.getAttribute("data-size")).toBe(entry.size);
    }
  });

  test("switches directly across all 5 final Lote 33 outsider tokens as unique animated tokens", () => {
    const ids = [
      "succubus",
      "triton",
      "vargouille",
      "xill",
      "yeth-hound",
    ];
    const entries = listMonsterCatalog().filter((entry) => ids.includes(entry.id));
    expect(entries).toHaveLength(5);
    render(<MonsterCatalog entries={entries} />);
    for (const id of [...ids, ids[0]]) {
      const entry = entries.find((item) => item.id === id)!;
      expect(entry.token).toBe("unique");
      fireEvent.click(screen.getByRole("cell", { name: entry.name }));
      const preview = screen.getByTestId("monster-preview");
      expect(preview.getAttribute("data-monster")).toBe(id);
      expect(preview.getAttribute("data-size")).toBe(entry.size);
    }
  });

  test("switches directly across all 10 Lote 34 animal tokens as unique animated tokens", () => {
    const ids = [
      "baboon",
      "badger",
      "bat",
      "cat",
      "dire-rat",
      "dog",
      "donkey",
      "eagle",
      "hawk",
      "lizard",
    ];
    const entries = listMonsterCatalog().filter((entry) => ids.includes(entry.id));
    expect(entries).toHaveLength(10);
    render(<MonsterCatalog entries={entries} />);
    for (const id of [...ids, ids[0]]) {
      const entry = entries.find((item) => item.id === id)!;
      expect(entry.token).toBe("unique");
      fireEvent.click(screen.getByRole("cell", { name: entry.name }));
      const preview = screen.getByTestId("monster-preview");
      expect(preview.getAttribute("data-monster")).toBe(id);
      expect(preview.getAttribute("data-size")).toBe(entry.size);
    }
  });

  test("switches directly across all 10 Lote 35 animal tokens as unique animated tokens", () => {
    const ids = [
      "monkey",
      "owl",
      "pony",
      "pony-war",
      "porpoise",
      "rat",
      "raven",
      "snake-small-viper",
      "snake-tiny-viper",
      "toad",
    ];
    const entries = listMonsterCatalog().filter((entry) => ids.includes(entry.id));
    expect(entries).toHaveLength(10);
    render(<MonsterCatalog entries={entries} />);
    for (const id of [...ids, ids[0]]) {
      const entry = entries.find((item) => item.id === id)!;
      expect(entry.token).toBe("unique");
      fireEvent.click(screen.getByRole("cell", { name: entry.name }));
      const preview = screen.getByTestId("monster-preview");
      expect(preview.getAttribute("data-monster")).toBe(id);
      expect(preview.getAttribute("data-size")).toBe(entry.size);
    }
  });

  test("troca diretamente os seis quadrúpedes lupinos sem usar o modelo genérico", () => {
    const ids = ["wolf", "winter-wolf", "wolf-skeleton", "werewolf-wolf-form", "dire-wolf", "werewolf-lord-dire-wolf-form"];
    const entries = listMonsterCatalog().filter((entry) => ids.includes(entry.id));
    expect(entries).toHaveLength(ids.length);
    render(<MonsterCatalog entries={entries} />);
    for (const id of [...ids, ids[0]]) {
      const entry = entries.find((item) => item.id === id)!;
      expect(entry.token).toBe("unique");
      fireEvent.click(screen.getByRole("cell", { name: entry.name }));
      const preview = screen.getByTestId("monster-preview");
      expect(preview.getAttribute("data-monster")).toBe(id);
      expect(preview.getAttribute("data-size")).toBe(entry.size);
    }
  });

  test("switches directly across all 10 Lote 36 weasel, vermin, and dwarf tokens as unique animated tokens", () => {
    const ids = [
      "weasel",
      "giant-fire-beetle",
      "monstrous-centipede-medium",
      "monstrous-centipede-small",
      "monstrous-centipede-tiny",
      "monstrous-scorpion-small",
      "monstrous-scorpion-tiny",
      "monstrous-spider-small",
      "monstrous-spider-tiny",
      "dwarf-1st-level-warrior",
    ];
    const entries = listMonsterCatalog().filter((entry) => ids.includes(entry.id));
    expect(entries).toHaveLength(10);
    render(<MonsterCatalog entries={entries} />);
    for (const id of [...ids, ids[0]]) {
      const entry = entries.find((item) => item.id === id)!;
      expect(entry.token).toBe("unique");
      fireEvent.click(screen.getByRole("cell", { name: entry.name }));
      const preview = screen.getByTestId("monster-preview");
      expect(preview.getAttribute("data-monster")).toBe(id);
      expect(preview.getAttribute("data-size")).toBe(entry.size);
    }
  });

  test("switches directly across all 10 Lote 37 warrior, aquatic, psionic, and aasimar tokens as unique animated tokens", () => {
    const ids = [
      "elf-1st-level-warrior",
      "gnome-1st-level-warrior",
      "halfling-1st-level-warrior",
      "human-warrior",
      "locathah",
      "maenad-1st-level-warrior",
      "merfolk-1st-level-warrior",
      "xeph-1st-level-warrior",
      "dromite-1st-level-warrior",
      "aasimar-1st-level-warrior",
    ];
    const entries = listMonsterCatalog().filter((entry) => ids.includes(entry.id));
    expect(entries).toHaveLength(10);
    render(<MonsterCatalog entries={entries} />);
    for (const id of [...ids, ids[0]]) {
      const entry = entries.find((item) => item.id === id)!;
      expect(entry.token).toBe("unique");
      fireEvent.click(screen.getByRole("cell", { name: entry.name }));
      const preview = screen.getByTestId("monster-preview");
      expect(preview.getAttribute("data-monster")).toBe(id);
      expect(preview.getAttribute("data-size")).toBe(entry.size);
    }
  });

  test("switches directly across all 10 Lote 38 tokens as unique animated tokens", () => {
    const ids = [
      "formian-worker",
      "tiefling-1st-level-warrior",
      "elan-1st-level-warrior",
      "brain-mole",
      "stirge",
      "animated-object-tiny",
      "kobold-zombie",
      "brachyurus",
      "prismasaurus",
      "sirrush",
    ];
    const entries = listMonsterCatalog().filter((entry) => ids.includes(entry.id));
    expect(entries).toHaveLength(10);
    render(<MonsterCatalog entries={entries} />);
    for (const id of [...ids, ids[0]]) {
      const entry = entries.find((item) => item.id === id)!;
      expect(entry.token).toBe("unique");
      fireEvent.click(screen.getByRole("cell", { name: entry.name }));
      const preview = screen.getByTestId("monster-preview");
      expect(preview.getAttribute("data-monster")).toBe(id);
      expect(preview.getAttribute("data-size")).toBe(entry.size);
    }
  });

  test("switches directly across all 10 Lote 39 epic boss tokens as unique animated tokens", () => {
    const ids = [
      "tarrasque",
      "tayellah",
      "three-headed-sirrush",
      "angel-astral-deva",
      "angel-planetar",
      "angel-solar",
      "balor",
      "behemoth-eagle",
      "behemoth-gorilla",
      "chichimec",
    ];
    const entries = listMonsterCatalog().filter((entry) => ids.includes(entry.id));
    expect(entries).toHaveLength(10);
    render(<MonsterCatalog entries={entries} />);
    for (const id of [...ids, ids[0]]) {
      const entry = entries.find((item) => item.id === id)!;
      expect(entry.token).toBe("unique");
      fireEvent.click(screen.getByRole("cell", { name: entry.name }));
      const preview = screen.getByTestId("monster-preview");
      expect(preview.getAttribute("data-monster")).toBe(id);
      expect(preview.getAttribute("data-size")).toBe(entry.size);
    }
  });

  test("switches directly across all 10 Lote 40 epic outsider tokens as unique animated tokens", () => {
    const ids = [
      "dream-larva",
      "formian-queen",
      "hecatoncheires",
      "horned-devil",
      "hound-archon-hero-11th-level-paladin",
      "infernal",
      "marilith",
      "nalfeshnee",
      "phaethon",
      "phane",
    ];
    const entries = listMonsterCatalog().filter((entry) => ids.includes(entry.id));
    expect(entries).toHaveLength(10);
    render(<MonsterCatalog entries={entries} />);
    for (const id of [...ids, ids[0]]) {
      const entry = entries.find((item) => item.id === id)!;
      expect(entry.token).toBe("unique");
      fireEvent.click(screen.getByRole("cell", { name: entry.name }));
      const preview = screen.getByTestId("monster-preview");
      expect(preview.getAttribute("data-monster")).toBe(id);
      expect(preview.getAttribute("data-size")).toBe(entry.size);
    }
  });

  test("switches directly across all 10 Lote 41 tokens (9 new + deduplicated werewolf-lord-dire-wolf-form)", () => {
    const ids = [
      "pit-fiend",
      "pseudonatural-troll",
      "titan",
      "titan-elder",
      "trumpet-archon",
      "uvuudaum",
      "xixecal",
      "werewolf-lord-human-form",
      "werewolf-lord-hybrid-form",
      "werewolf-lord-dire-wolf-form",
    ];
    const entries = listMonsterCatalog().filter((entry) => ids.includes(entry.id));
    expect(entries).toHaveLength(10);
    render(<MonsterCatalog entries={entries} />);
    for (const id of [...ids, ids[0]]) {
      const entry = entries.find((item) => item.id === id)!;
      expect(entry.token).toBe("unique");
      fireEvent.click(screen.getByRole("cell", { name: entry.name }));
      const preview = screen.getByTestId("monster-preview");
      expect(preview.getAttribute("data-monster")).toBe(id);
      expect(preview.getAttribute("data-size")).toBe(entry.size);
    }
  });

  test("switches directly across all 10 Lote 42 giant and epic undead tokens as unique animated tokens", () => {
    const ids = [
      "frost-giant-jarl-8th-level-blackguard",
      "atropal",
      "demilich",
      "hunefer",
      "lavawight",
      "mummy-lord-10th-level-cleric",
      "nightcrawler",
      "nightwalker",
      "nightwing",
      "shadow-of-the-void",
    ];
    const entries = listMonsterCatalog().filter((entry) => ids.includes(entry.id));
    expect(entries).toHaveLength(10);
    render(<MonsterCatalog entries={entries} />);
    for (const id of [...ids, ids[0]]) {
      const entry = entries.find((item) => item.id === id)!;
      expect(entry.token).toBe("unique");
      fireEvent.click(screen.getByRole("cell", { name: entry.name }));
      const preview = screen.getByTestId("monster-preview");
      expect(preview.getAttribute("data-monster")).toBe(id);
      expect(preview.getAttribute("data-size")).toBe(entry.size);
    }
  });

  test("switches directly across all 10 Lote 43 epic undead and colossal construct tokens as unique animated tokens", () => {
    const ids = [
      "shape-of-fire",
      "winterwight",
      "adamantine-golem",
      "anaxim",
      "flesh-colossus",
      "iron-colossus",
      "living-vault",
      "marut",
      "mithral-golem",
      "stone-colossus",
    ];
    const entries = listMonsterCatalog().filter((entry) => ids.includes(entry.id));
    expect(entries).toHaveLength(10);
    render(<MonsterCatalog entries={entries} />);
    for (const id of [...ids, ids[0]]) {
      const entry = entries.find((item) => item.id === id)!;
      expect(entry.token).toBe("unique");
      fireEvent.click(screen.getByRole("cell", { name: entry.name }));
      const preview = screen.getByTestId("monster-preview");
      expect(preview.getAttribute("data-monster")).toBe(id);
      expect(preview.getAttribute("data-size")).toBe(entry.size);
    }
  });

  test("switches directly across all 10 Lote 44 umbral blot and epic aberration tokens as unique animated tokens", () => {
    const ids = [
      "umbral-blot",
      "aboleth-mage-10th-level-wizard",
      "gibbering-orb",
      "ha-naga",
      "hagunemnon",
      "neh-thalggu",
      "neothelid",
      "thorciasid",
      "vermiurge",
      "worm-that-walks",
    ];
    const entries = listMonsterCatalog().filter((entry) => ids.includes(entry.id));
    expect(entries).toHaveLength(10);
    render(<MonsterCatalog entries={entries} />);
    for (const id of [...ids, ids[0]]) {
      const entry = entries.find((item) => item.id === id)!;
      expect(entry.token).toBe("unique");
      fireEvent.click(screen.getByRole("cell", { name: entry.name }));
      const preview = screen.getByTestId("monster-preview");
      expect(preview.getAttribute("data-monster")).toBe(id);
      expect(preview.getAttribute("data-size")).toBe(entry.size);
    }
  });

  test("switches directly across all 10 Lote 45 fey, gloom, colossal flora/ooze, and devastation vermin tokens as unique animated tokens", () => {
    const ids = [
      "hoary-hunter",
      "leshay",
      "gloom",
      "mu-spore",
      "treant-elder",
      "genius-loci",
      "devastation-beetle",
      "devastation-centipede",
      "devastation-scorpion",
      "devastation-spider",
    ];
    const entries = listMonsterCatalog().filter((entry) => ids.includes(entry.id));
    expect(entries).toHaveLength(10);
    render(<MonsterCatalog entries={entries} />);
    for (const id of [...ids, ids[0]]) {
      const entry = entries.find((item) => item.id === id)!;
      expect(entry.token).toBe("unique");
      fireEvent.click(screen.getByRole("cell", { name: entry.name }));
      const preview = screen.getByTestId("monster-preview");
      expect(preview.getAttribute("data-monster")).toBe(id);
      expect(preview.getAttribute("data-size")).toBe(entry.size);
    }
  });

  test("switches directly across all 10 Lote 46 ruin swarm and force dragon tokens as unique animated tokens", () => {
    const ids = [
      "ruin-swarm",
      "force-dragon-very-young",
      "force-dragon-juvenile",
      "force-dragon-adult",
      "force-dragon-mature-adult",
      "force-dragon-old",
      "force-dragon-very-old",
      "force-dragon-ancient",
      "force-dragon-wyrm",
      "force-dragon-great-wyrm",
    ];
    const entries = listMonsterCatalog().filter((entry) => ids.includes(entry.id));
    expect(entries).toHaveLength(10);
    render(<MonsterCatalog entries={entries} />);
    for (const id of [...ids, ids[0]]) {
      const entry = entries.find((item) => item.id === id)!;
      expect(entry.token).toBe("unique");
      fireEvent.click(screen.getByRole("cell", { name: entry.name }));
      const preview = screen.getByTestId("monster-preview");
      expect(preview.getAttribute("data-monster")).toBe(id);
      expect(preview.getAttribute("data-size")).toBe(entry.size);
    }
  });

  test("switches directly across all 10 Lote 47 final force and prismatic dragon tokens as unique animated tokens", () => {
    const ids = [
      "force-dragon-young",
      "force-dragon-young-adult",
      "prismatic-dragon-very-young",
      "prismatic-dragon-juvenile",
      "prismatic-dragon-adult",
      "prismatic-dragon-mature-adult",
      "prismatic-dragon-old",
      "prismatic-dragon-very-old",
      "prismatic-dragon-ancient",
      "prismatic-dragon-great-wyrm",
    ];
    const entries = listMonsterCatalog().filter((entry) => ids.includes(entry.id));
    expect(entries).toHaveLength(10);
    render(<MonsterCatalog entries={entries} />);
    for (const id of [...ids, ids[0]]) {
      const entry = entries.find((item) => item.id === id)!;
      expect(entry.token).toBe("unique");
      fireEvent.click(screen.getByRole("cell", { name: entry.name }));
      const preview = screen.getByTestId("monster-preview");
      expect(preview.getAttribute("data-monster")).toBe(id);
      expect(preview.getAttribute("data-size")).toBe(entry.size);
    }
  });

  test("switches directly across all 4 final Lote 48 prismatic dragon tokens and confirms 684/684 unique", () => {
    const ids = [
      "prismatic-dragon-wyrmling",
      "prismatic-dragon-young",
      "prismatic-dragon-young-adult",
      "prismatic-dragon-wyrm",
    ];
    const all = listMonsterCatalog();
    expect(all.filter((e) => e.token === "generic").map((e) => e.id)).toEqual(["war-troll"]);
    expect(all.filter((e) => e.token === "unique")).toHaveLength(684);
    const entries = all.filter((entry) => ids.includes(entry.id));
    expect(entries).toHaveLength(4);
    render(<MonsterCatalog entries={entries} />);
    for (const id of [...ids, ids[0]]) {
      const entry = entries.find((item) => item.id === id)!;
      expect(entry.token).toBe("unique");
      fireEvent.click(screen.getByRole("cell", { name: entry.name }));
      const preview = screen.getByTestId("monster-preview");
      expect(preview.getAttribute("data-monster")).toBe(id);
      expect(preview.getAttribute("data-size")).toBe(entry.size);
    }
  });
});
