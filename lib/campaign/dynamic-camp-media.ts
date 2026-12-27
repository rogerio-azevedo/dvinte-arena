import { CHAPTER06_DECISION_MEDIA } from "./ch06";
import type {
  CampBiomeId,
  ChapterCampContextSpec,
  DynamicCampEventSpec,
} from "./dynamic-camp-catalog";

/**
 * Artes narrativas cinematográficas 16:9 (WebP) dedicadas aos acampamentos de Valdória.
 * Nunca reutilizam mapas táticos top-down (`/maps/*`) nem texturas de piso (`/ground/*`).
 */
export const CAMP_NARRATIVE_MEDIA = {
  forest: "/campaign/valedoria/scenes/camp-forest.webp",
  ruins: "/campaign/valedoria/scenes/camp-ruins.webp",
  cavern: "/campaign/valedoria/scenes/camp-cavern.webp",
  river: "/campaign/valedoria/scenes/camp-river.webp",
  gorge: "/campaign/valedoria/scenes/camp-gorge.webp",
  cityAbyss: "/campaign/valedoria/scenes/camp-city-abyss.webp",
  storm: "/campaign/valedoria/scenes/camp-storm.webp",
  ch06NiloShelter: CHAPTER06_DECISION_MEDIA.routeNiloShelter,
} as const;

/** Mapeamento canônico de bioma de acampamento para sua família de ilustração narrativa. */
export const CAMP_BIOME_NARRATIVE_IMAGE: Readonly<Record<CampBiomeId, string>> = {
  "forest-road": CAMP_NARRATIVE_MEDIA.forest,
  "deep-forest": CAMP_NARRATIVE_MEDIA.forest,
  "mill-ruins": CAMP_NARRATIVE_MEDIA.ruins,
  "fortress-ruins": CAMP_NARRATIVE_MEDIA.ruins,
  "mine-cavern": CAMP_NARRATIVE_MEDIA.cavern,
  crypt: CAMP_NARRATIVE_MEDIA.cavern,
  "river-bridge": CAMP_NARRATIVE_MEDIA.river,
  "aqueduct-river": CAMP_NARRATIVE_MEDIA.river,
  "mountain-gorge": CAMP_NARRATIVE_MEDIA.gorge,
  "besieged-city": CAMP_NARRATIVE_MEDIA.cityAbyss,
  "bell-tower": CAMP_NARRATIVE_MEDIA.cityAbyss,
  "abyss-ruins": CAMP_NARRATIVE_MEDIA.cityAbyss,
};

export interface DynamicCampBannerStateLike {
  chapterId: string;
  biome: CampBiomeId;
  phase: string;
  sceneImageUrl?: string | null;
  revealedEventId?: string | null;
  plan?: { retreatedToSafety?: boolean } | null;
}

/**
 * Identifica URLs legadas ou impróprias para o banner narrativo de acampamento
 * (mapas táticos top-down em `/maps/`, texturas em `/ground/` ou valores vazios).
 * Não interfere em `combatEncounter.map.background` do tabuleiro 3D.
 */
export function isLegacyCampMapImageUrl(url: string | null | undefined): boolean {
  if (typeof url !== "string") return true;
  const trimmed = url.trim();
  if (!trimmed) return true;
  if (trimmed.startsWith("/maps/")) return true;
  if (trimmed.startsWith("/campaign/valedoria/ground/")) return true;
  if (!trimmed.startsWith("/campaign/")) return true;
  return false;
}

export function getCampNarrativeImageForBiome(biome: CampBiomeId): string {
  return CAMP_BIOME_NARRATIVE_IMAGE[biome] ?? CAMP_NARRATIVE_MEDIA.forest;
}

/**
 * Resolve a imagem narrativa do banner de acampamento somente em exibição, sem mutar saves persistidos:
 * - Durante `planning` (ou sem `revealedEventId`), nunca exibe imagem de evento (zero spoiler).
 * - Após revelação de evento não-silencioso (`kind !== "quiet"`), exibe a arte do evento revelado.
 * - Em noite tranquila (`kind === "quiet"`), preserva o banner narrativo do bioma/recuo atual.
 * - Em saves legados (Solo ou Co-op após F5) com `sceneImageUrl` em `/maps/*` ou recuo antigo,
 *   resolve para a ilustração narrativa coerente do capítulo, recuo ou bioma.
 */
export function resolveCampBannerImageUrl(
  camp: DynamicCampBannerStateLike,
  chapterCtx: ChapterCampContextSpec | undefined,
  revealedEvent?: DynamicCampEventSpec,
): string {
  if (
    camp.phase !== "planning" &&
    Boolean(camp.revealedEventId) &&
    revealedEvent &&
    revealedEvent.kind !== "quiet" &&
    !isLegacyCampMapImageUrl(revealedEvent.sceneImageUrl)
  ) {
    return revealedEvent.sceneImageUrl;
  }

  const retreated = Boolean(camp.plan?.retreatedToSafety);

  if (
    retreated &&
    chapterCtx?.retreatOption &&
    !isLegacyCampMapImageUrl(chapterCtx.retreatOption.sceneImageUrl)
  ) {
    return chapterCtx.retreatOption.sceneImageUrl;
  }

  if (!isLegacyCampMapImageUrl(camp.sceneImageUrl)) {
    return camp.sceneImageUrl!.trim();
  }

  if (
    chapterCtx &&
    !isLegacyCampMapImageUrl(chapterCtx.sceneImageUrl)
  ) {
    return chapterCtx.sceneImageUrl;
  }

  return getCampNarrativeImageForBiome(camp.biome);
}
