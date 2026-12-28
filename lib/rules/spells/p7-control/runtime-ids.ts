/** Only these P7 IDs have been connected to the canonical shared runtime. */
export const P7_CONTROL_RUNTIME_SPELL_IDS = ["hold-animal", "hideous-laughter", "waves-of-fatigue", "waves-of-exhaustion", "ray-of-exhaustion", "touch-of-idiocy", "enervation"] as const;

export type P7WavesSpellId = "waves-of-fatigue" | "waves-of-exhaustion";
export function isP7WavesSpellId(id: string): id is P7WavesSpellId {
  return id === "waves-of-fatigue" || id === "waves-of-exhaustion";
}
