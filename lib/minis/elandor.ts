// Visual equipment and timing only. No class, ownership or combat state.
export const ELANDOR = [
  {
    id: "elandor-valandil",
    label: "Valandil Elarion",
    role: "wizard",
    scale: 1.08,
    weaponId: "quarterstaff",
    spellReleaseMs: 700,
    impactCueMs: 550,
  },
  {
    id: "elandor-malakir",
    label: "Malakir Elarion",
    role: "sorcerer",
    scale: 1.08,
    weaponId: "quarterstaff",
    spellReleaseMs: 500,
    impactCueMs: 500,
  },
  {
    id: "elandor-tharion",
    label: "Tharion de Galdorim",
    role: "fighter",
    scale: 0.96,
    weaponId: "greatsword",
    spellReleaseMs: 600,
    impactCueMs: 650,
  },
  {
    id: "elandor-caelum",
    label: "Caelum Dravaryn",
    role: "paladin",
    scale: 1.14,
    weaponId: "longsword",
    spellReleaseMs: 650,
    impactCueMs: 450,
  },
] as const;
export type Elandor = (typeof ELANDOR)[number];
export const elandor = (id?: string) => ELANDOR.find((hero) => hero.id === id);
