import { getMonster } from "@/lib/data/srd/monsters";
import { getAnimalCompanionSpecies } from "./companions";
import { combatantElevationFeet } from "./terrain";
import { visionMagicSuppressedAt } from "./vision-magic";
import type { ArenaMap, Combatant, CombatState } from "./types";
import { resolveVisionProfile, type VisionObserver } from "./vision";

/** Usa os sentidos documentados da criatura original. Forma Selvagem (alternate form)
 * não concede qualidades especiais da forma. Companheiros antigos podem usar espécie canônica.
 * Fallback de sentidos por tipo, quando necessário por um consumidor legado, é explícito.
 */
export function combatantVisionObserver(map: ArenaMap, c: Combatant, fallbackQualities?: string, state?: Pick<CombatState,"map"|"combatants">): VisionObserver {
  const templateId = c.templateId ?? (c.companionMeta?.speciesId
    ? getAnimalCompanionSpecies(c.companionMeta.speciesId)?.monsterId : undefined);
  let specialQualities = fallbackQualities;
  let naturallyBlind = false;
  if (templateId) {
    try {
      const template = getMonster(templateId);
      specialQualities = template.specialQualitiesText ?? fallbackQualities;
      // SRD 3.5: Grimlock e limos são naturalmente cegos mesmo sob luz plena.
      // Não armazenamos a condição: é uma propriedade apenas do perfil sensorial.
      naturallyBlind = templateId === "grimlock" || /^ooze\b/i.test(template.type);
    } catch { /* catálogo antigo: manter apenas fallback explícito */ }
  }
  const conditions = naturallyBlind && !c.conditions.includes("blinded")
    ? [...c.conditions, "blinded" as const] : c.conditions;
  return {
    id: c.id, name: c.name, position: { ...c.position }, size: c.size,
    prone: c.conditions.includes("prone"), elevationFeet: combatantElevationFeet(map, c),
    profile: resolveVisionProfile({ raceId: c.raceId, conditions,
      activeEffects: c.activeEffects, magicSuppressed: state ? visionMagicSuppressedAt(state,c) : false, specialQualities }),
  };
}
