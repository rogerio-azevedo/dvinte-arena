export interface ArenaScenario {
  id: string;
  name: string;
  background: string;
}

export const ARENA_SCENARIOS: ArenaScenario[] = [
  { id: "clareira", name: "Clareira", background: "/maps/clareira.jpg" },
  { id: "masmorra", name: "Masmorra", background: "/maps/masmorra.jpg" },
  { id: "ruinas", name: "Ruínas", background: "/maps/ruinas.jpg" },
  { id: "neve", name: "Passo nevado", background: "/maps/neve.jpg" },
  { id: "pantano", name: "Pântano", background: "/maps/pantano.jpg" },
];

export function pickScenario(seed: number): ArenaScenario {
  const index = Math.abs(seed) % ARENA_SCENARIOS.length;
  return ARENA_SCENARIOS[index];
}
