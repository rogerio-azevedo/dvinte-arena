import type { BoardScenePreset } from "@/lib/minis/caravan-scenery";
import type { ArenaMap, CombatState, Combatant } from "@/lib/rules/types";
import { isCombatantInvisible, isPositionVisibleInProjection, type AmbientLightLevel, type StealthedUnitState, type ViewerVisionProjection } from "@/lib/rules/vision";
import {
  isMusicTrackId,
  type MusicSessionPresetId,
  type MusicTrackId,
} from "./music-catalog";

export interface PublicMusicCombatantInfo {
  id: string;
  name: string;
  team: Combatant["team"];
  hp: number;
  size: Combatant["size"];
  cr: number;
  level: number;
  miniId?: string;
  kind?: Combatant["kind"];
}

export interface MusicContextInput {
  /** Apenas combate ativo dispara trilha automática; fora de combate = silêncio. */
  inCombat: boolean;
  combatStatus?: CombatState["status"] | null;
  postCombatExploring?: boolean;
  /** Preset público allowlist da sessão GM (opcional). */
  sessionPreset?: MusicSessionPresetId | null;
  /** Preset público de cenário visual (ex.: "valdoria-ch04-skeletons", "camp-night"). */
  scenePreset?: BoardScenePreset | string | null;
  /** Apenas campos públicos do mapa (scenarioName e background). */
  map?: Pick<ArenaMap, "scenarioName" | "background"> | null;
  /** Iluminação pública do ambiente visível. */
  ambientLight?: AmbientLightLevel | null;
  /** Estilo público de piso de mapa customizado. */
  floorStyle?: string | null;
  /** Título público do encontro/cena (nunca usar privateNotes). */
  publicTitle?: string | null;
  /** Quando há fog, unidades secretas ou dados redigidos, IDs/títulos de cena e ND
   * não podem anunciar chefe; só sinais visuais de adversários detectados. */
  restrictedVisibility?: boolean;
  /** Etapa da Arena (1..N), quando aplicável. */
  arenaStage?: number | null;
  /**
   * Somente combatentes PUBLICAMENTE visíveis na projeção do jogador.
   * Nunca passar `hiddenUnits` nem inimigos ainda ocultos por névoa/furtividade.
   */
  visibleCombatants?: ReadonlyArray<PublicMusicCombatantInfo> | null;
}

const BOSS_SCENE_PRESETS = new Set<string>([
  "valdoria-ch02-capataz",
  "valdoria-ch03-guardian",
  "valdoria-ch05-captain",
  "valdoria-ch06-predator",
  "valdoria-ch08-ogre",
  "valdoria-ch09-cube",
  "valdoria-ch10-spectres",
  "valdoria-ch11-sineiro",
  "valdoria-ch12-guardian",
]);

const DUNGEON_SCENE_PRESETS = new Set<string>([
  "valdoria-ch03-patrol",
  "valdoria-ch03-ronda",
  "valdoria-ch04-skeletons",
  "valdoria-ch04-ghouls",
  "valdoria-ch05-gallery",
  "valdoria-ch07-bats",
  "valdoria-ch07-gargoyles",
  "valdoria-ch09-ochre",
  "valdoria-ch11-bronze",
  "valdoria-ch12-shades",
]);

const BOSS_MINI_IDS = new Set<string>([
  "sineiro-corrompido",
  "guardiao-do-abismo",
  "capitao-orc",
  "guardiao-de-bronze",
  "tarrasque",
]);

const BOSS_MINI_REGEX =
  /(dragon|dragao|drake|lich|balor|pit-fiend|beholder|krak|hydra|tarrasque|boss|chefe|sineiro|abismo)/i;

const BOSS_TITLE_REGEX =
  /\b(chefe|boss|drag[aã]o|guardi[aã]o\s+do\s+abismo|sineiro|tarrasque|senhor\s+d[aeo]|coroa\s+quebrada|arquilich|beholder)\b/i;

const DUNGEON_BG_REGEX =
  /(masmorra|ruinas|pantano|cripta|dungeon|crypt|cavern|mine|abyss|aqueduct)/i;

const DUNGEON_TEXT_REGEX =
  /\b(masmorra|cripta|minas?|caverna|subterr[aâ]ne\w*|aqueduto\w*|ru[ií]nas?|galeria|catacumba\w*|fenda|abismo|calabou[cç]o|p[aâ]ntano|esgoto\w*|tumba\w*|cofre\s+subterr[aâ]neo|desfiladeiro|garganta|dungeon|crypt)\b/i;

const HUGE_OR_LARGER = new Set<Combatant["size"]>([
  "huge",
  "gargantuan",
  "colossal",
]);

function hasPublicBossSignal(input: MusicContextInput): boolean {
  const preset = input.scenePreset?.trim();
  if (!input.restrictedVisibility && preset && BOSS_SCENE_PRESETS.has(preset)) {
    return true;
  }

  const publicText = [input.publicTitle, input.map?.scenarioName]
    .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
    .join(" ");
  if (!input.restrictedVisibility && publicText && BOSS_TITLE_REGEX.test(publicText)) {
    return true;
  }

  const combatants = input.visibleCombatants ?? [];
  if (combatants.length === 0) return false;

  const livingEnemies = combatants.filter(
    (c) => c.team === "monsters" && c.hp > 0,
  );
  if (livingEnemies.length === 0) return false;

  const partyLevels = combatants
    .filter((c) => c.team === "party")
    .map((c) => Math.max(1, c.level || 1));
  const avgPartyLevel =
    partyLevels.length > 0
      ? partyLevels.reduce((sum, lvl) => sum + lvl, 0) / partyLevels.length
      : 1;

  for (const enemy of livingEnemies) {
    if (enemy.miniId && (BOSS_MINI_IDS.has(enemy.miniId) || BOSS_MINI_REGEX.test(enemy.miniId))) {
      return true;
    }
    if (HUGE_OR_LARGER.has(enemy.size)) {
      return true;
    }
    if (BOSS_TITLE_REGEX.test(enemy.name)) {
      return true;
    }
    if (!input.restrictedVisibility && enemy.cr >= Math.max(4, avgPartyLevel + 2)) {
      return true;
    }
  }

  // Arena milestone stages (stage 3, 6, 9...) featuring a standout high-CR visible enemy
  if (
    !input.restrictedVisibility &&
    typeof input.arenaStage === "number" &&
    input.arenaStage >= 3 &&
    input.arenaStage % 3 === 0 &&
    livingEnemies.some((e) => e.cr >= avgPartyLevel + 1)
  ) {
    return true;
  }

  return false;
}

function hasPublicDungeonSignal(input: MusicContextInput): boolean {
  const preset = input.scenePreset?.trim();
  if (preset && DUNGEON_SCENE_PRESETS.has(preset)) {
    return true;
  }

  const bg = input.map?.background?.trim();
  if (bg && DUNGEON_BG_REGEX.test(bg)) {
    return true;
  }

  const publicText = [input.publicTitle, input.map?.scenarioName]
    .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
    .join(" ");
  if (publicText && DUNGEON_TEXT_REGEX.test(publicText)) {
    return true;
  }

  if (input.ambientLight === "darkness" && preset !== "camp-night") {
    return true;
  }

  if (
    (input.floorStyle === "stone" || input.floorStyle === "slate") &&
    input.ambientLight === "dim"
  ) {
    return true;
  }

  return false;
}

/** Conservador para música: nunca transforma presença invisível, furtividade,
 * unidade secreta ou mera célula explorada em sinal sonoro de chefe. Não
 * calcula/estende percepção; a projeção existente continua autoridade. */
export function filterPublicMusicCombatants(
  combatants: ReadonlyArray<Combatant>,
  viewerTeam: Combatant["team"],
  vision?: ViewerVisionProjection | null,
  hiddenIds?: ReadonlySet<string>,
  stealth?: Record<string, StealthedUnitState>,
): PublicMusicCombatantInfo[] {
  return combatants.filter(c => {
    if (c.team === viewerTeam) return true;
    if (hiddenIds?.has(c.id) || isCombatantInvisible(c)) return false;
    if (stealth?.[c.id] && !stealth[c.id]!.spottedByHeroIds?.length) return false;
    if (vision?.enabled && !isPositionVisibleInProjection(vision, c.position, c.size)) return false;
    return true;
  }).map(({ id, name, team, hp, size, cr, level, miniId, kind }) =>
    ({ id, name, team, hp, size, cr, level, miniId, kind }));
}

/**
 * Mapeia determinística e exclusivamente dados PÚBLICOS de contexto para a trilha
 * musical correspondente:
 * - Fora de combate (ou pós-combate / encontro encerrado) -> `null` (silêncio)
 * - Preset público do Mestre `"silence"` -> `null`
 * - Preset público de trilha do Mestre -> trilha escolhida
 * - Chefe visível / encontro de chefe -> `"combat-boss"`
 * - Masmorra / subterrâneo / tensão -> `"combat-dungeon"`
 * - Floresta / estrada / desconhecido -> `"combat-common"` (neutra genérica)
 */
export function resolveCombatMusicTrack(
  input: MusicContextInput,
): MusicTrackId | null {
  if (!input.inCombat || input.postCombatExploring) {
    return null;
  }
  if (input.combatStatus && input.combatStatus !== "active") {
    return null;
  }

  if (input.sessionPreset === "silence") {
    return null;
  }
  if (input.sessionPreset && input.sessionPreset !== "auto" && isMusicTrackId(input.sessionPreset)) {
    return input.sessionPreset;
  }

  if (hasPublicBossSignal(input)) {
    return "combat-boss";
  }
  if (hasPublicDungeonSignal(input)) {
    return "combat-dungeon";
  }
  return "combat-common";
}
