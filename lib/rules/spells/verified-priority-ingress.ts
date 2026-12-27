/** Scoped browser evidence from the two 27/12/2026 priority cohorts. No authorization or engine rule. */
export const PRIORITY_VERIFIED_SPELL_IDS = [
  "magic-fang-greater", "longstrider", "resist-energy", "protection-from-energy",
  "righteous-might", "invisibility-greater",
  "magic-weapon-greater", "magic-fang", "death-ward", "freedom-of-movement",
  "spell-resistance", "mirror-image", "cure-light-wounds-mass",
] as const;
export type PriorityVerifiedSpellId = typeof PRIORITY_VERIFIED_SPELL_IDS[number];
export type VerifiedPrioritySurface = "arenaOnline" | "arenaLocal" | "storySolo" | "storyCoop";
export const PRIORITY_VERIFIED_INGRESS: Readonly<Record<PriorityVerifiedSpellId, readonly VerifiedPrioritySurface[]>> = {
  "magic-fang-greater": ["arenaOnline", "arenaLocal"],
  longstrider: ["arenaOnline", "arenaLocal", "storySolo", "storyCoop"],
  "resist-energy": ["arenaOnline", "arenaLocal"],
  "protection-from-energy": ["arenaOnline"],
  "righteous-might": ["arenaOnline"],
  "invisibility-greater": ["arenaOnline"],
  "magic-weapon-greater": ["arenaOnline"],
  "magic-fang": ["arenaOnline", "arenaLocal"],
  "death-ward": ["arenaOnline", "arenaLocal"],
  "freedom-of-movement": ["arenaOnline"],
  "spell-resistance": ["arenaOnline"],
  "mirror-image": ["arenaOnline", "arenaLocal"],
  "cure-light-wounds-mass": ["arenaOnline"],
};
export function getPriorityVerifiedIngress(spellId: string): readonly VerifiedPrioritySurface[] | null {
  if (!(PRIORITY_VERIFIED_SPELL_IDS as readonly string[]).includes(spellId)) return null;
  return PRIORITY_VERIFIED_INGRESS[spellId as PriorityVerifiedSpellId];
}
export function priorityVerifiedLimitationsPt(spellId: string): string | null {
  const surfaces = getPriorityVerifiedIngress(spellId);
  if (!surfaces) return null;
  const local = surfaces.includes("arenaLocal") ? ", Arena Local" : "";
  const story = surfaces.includes("storySolo") ? ", História Solo/Co-op (mobile)" : "";
  return `Suporte parcial: conjuração, espaço e ${spellId === "cure-light-wounds-mass" ? "efeito instantâneo" : "efeito/duração"} verificados em Arena Online (desktop/mobile)${local}${story}. Não equivale à automação integral: demais superfícies e variantes SRD ainda exigem homologação.`;
}
