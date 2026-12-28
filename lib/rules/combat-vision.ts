import { isTemporarySummon } from "./spells/p3b-summoning/state-projection";
import {isInvisibleInCombat} from "@/lib/rules/spells/invisibility-purge/runtime";
import { hasPotentialHideWardTarget, hideWardBlocksObserver } from "./spells/hide-from-undead/runtime";
import { getMonster } from "@/lib/data/srd/monsters";
import { getAnimalCompanionSpecies } from "./companions";
import { combatantElevationFeet } from "./terrain";
import { visionMagicSuppressedAt } from "./vision-magic";
import { glitterdustHidePenalty } from "./spells/p2-rules";
import type { ArenaMap, Combatant, CombatState, Team } from "./types";
import { hasSpecialSenseToTarget, isCombatantInvisible, isTargetPreciselyDetected, resolveVisionProfile, type VisionObserver } from "./vision";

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
  const baseConditions = c.conditions ?? [];
  const conditions = naturallyBlind && !baseConditions.includes("blinded")
    ? [...baseConditions, "blinded" as const] : baseConditions;
  return {
    id: c.id, name: c.name, position: c.position ? { ...c.position } : { x: 0, y: 0 }, size: c.size ?? "medium",
    prone: baseConditions.includes("prone"), elevationFeet: c.position && map ? combatantElevationFeet(map, c) : 0,
    profile: resolveVisionProfile({ raceId: c.raceId, conditions,
      activeEffects: c.activeEffects, magicSuppressed: state && c.position && map ? visionMagicSuppressedAt(state,c) : false, specialQualities }),
  };
}

/**
 * SRD 3.5 Visão às Cegas (Blindsight) real com alcance 3D entre pegadas e Linha de Efeito física.
 * Jamais confunde com Percepção às Cegas (Blindsense), Sentido Sísmico (Tremorsense) ou Faro (Scent),
 * que não eliminam camuflagem nem anulam Imagem Espelhada/Nublar/Deslocamento.
 */
export function hasBlindsightOnTarget(
  state: Pick<CombatState, "map" | "combatants">,
  observer: Combatant,
  target: Combatant,
): boolean {
  if (!state.map || !observer.position || !target.position) return false;
  if (!observer.templateId && !observer.companionMeta?.speciesId && !observer.activeEffects?.length) {
    return false;
  }
  const obs = combatantVisionObserver(state.map, observer, undefined, state);
  if (obs.profile.blindsightFeet <= 0) return false;
  return hasSpecialSenseToTarget(
    state.map,
    obs,
    {
      position: target.position,
      size: target.size ?? "medium",
      elevationFeet: combatantElevationFeet(state.map, target),
    },
    "blindsight",
  );
}

/** Same magical/zone perception policy for online Arena and local board previews. */
export function computeHiddenEnemyIdsForTeam(combat: CombatState, viewerTeam: Team): Set<string> {
  const hiddenEnemyIds = new Set<string>();
  if (combat.status !== "active") return hiddenEnemyIds;
  const combatants = combat.combatants ?? [];
  const viewerAllies = combatants.filter((c) => c.team === viewerTeam && !isTemporarySummon(c));
  const hasSpatialMap = Boolean(
    combat.map &&
      typeof combat.map.width === "number" &&
      typeof combat.map.height === "number" &&
      viewerAllies.every((ally) => Boolean(ally.position)),
  );
  if (!hasSpatialMap) return hiddenEnemyIds;

  const hasFogZones = Boolean(
    combat.zones?.some((z) => z.expiresRound >= combat.round && z.obscuresVision),
  );
  const hasPotentiallyHiddenEnemy =
    hasFogZones || viewerAllies.some(a => hasPotentialHideWardTarget(combat, a.id)) ||
    combatants.some(
      (enemy) =>
        (enemy.team !== viewerTeam || isTemporarySummon(enemy)) &&
        Boolean(enemy.activeEffects?.length) &&
        isCombatantInvisible(enemy, false),
    );
  if (!hasPotentiallyHiddenEnemy) return hiddenEnemyIds;

  const observers = viewerAllies.map((ally) =>
    combatantVisionObserver(combat.map, ally, undefined, combat),
  );
  const allOpen = {
    enabled: false,
    width: combat.map.width,
    height: combat.map.height,
    cells: new Uint8Array(combat.map.width * combat.map.height).fill(4),
  };
  const emptyOverride = { forcedVisible: [], forcedHidden: [] };

  for (const enemy of combatants) {
    if ((enemy.team === viewerTeam && !isTemporarySummon(enemy)) || !enemy.position) continue;
    const suppressed = visionMagicSuppressedAt(combat, enemy);
    const inv = isInvisibleInCombat(combat,enemy);
    if (!inv && !hasFogZones && !viewerAllies.some(a => hideWardBlocksObserver(combat, a.id, enemy.id))) continue;
    const target = {
      id: enemy.id, position: enemy.position,
      size: enemy.size ?? "medium",
      elevationFeet: combatantElevationFeet(combat.map, enemy),
      invisible: inv,
    };
    const detected = observers.some((observer) =>
      isTargetPreciselyDetected({
        map: combat.map,
        observer,
        visualProjection: allOpen,
        target,
        gmOverride: emptyOverride,
        combat,
        hidePenalty: glitterdustHidePenalty(enemy, suppressed),
      }),
    );
    if (!detected) hiddenEnemyIds.add(enemy.id);
  }
  return hiddenEnemyIds;
}
