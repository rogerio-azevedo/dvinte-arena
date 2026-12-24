import { normalizeGenderBucket } from "@/lib/rules/physical";
import type { CharacterPortrait } from "@/lib/rules/types";

export interface GalleryPortraitDef {
  id: string;
  label: string;
  url: string;
  raceIds: readonly string[];
  classIds: readonly string[];
  gender: "male" | "female";
  ageHint: "jovem" | "adulto" | "maduro";
  tags: readonly string[];
  suggestedAppearance: {
    eyes: string;
    hair: string;
    skin: string;
  };
}

export const PORTRAIT_GALLERY: readonly GalleryPortraitDef[] = [
  {
    id: "human-cleric-m-elder",
    label: "Clérigo Solar Ancião",
    url: "/portraits/gallery/human-cleric-m-elder.webp",
    raceIds: ["human"],
    classIds: ["cleric", "paladin"],
    gender: "male",
    ageHint: "maduro",
    tags: ["pelor", "sol", "sacerdote", "barba branca", "armadura", "gaspar"],
    suggestedAppearance: { eyes: "Castanhos", hair: "Brancos", skin: "Branca" },
  },
  {
    id: "human-paladin-f",
    label: "Paladina da Alvorada",
    url: "/portraits/gallery/human-paladin-f.webp",
    raceIds: ["human"],
    classIds: ["paladin", "cleric", "fighter"],
    gender: "female",
    ageHint: "adulto",
    tags: ["paladina", "cavaleira", "sol", "armadura", "nobre"],
    suggestedAppearance: { eyes: "Castanhos", hair: "Castanhos escuros", skin: "Dourada" },
  },
  {
    id: "human-fighter-m",
    label: "Guerreiro Veterano",
    url: "/portraits/gallery/human-fighter-m.webp",
    raceIds: ["human"],
    classIds: ["fighter", "paladin", "ranger"],
    gender: "male",
    ageHint: "adulto",
    tags: ["guerreiro", "cavaleiro", "cicatriz", "aço", "manto"],
    suggestedAppearance: { eyes: "Castanhos escuros", hair: "Pretos", skin: "Bronzeada" },
  },
  {
    id: "human-fighter-f",
    label: "Vanguarda de Ferro",
    url: "/portraits/gallery/human-fighter-f.webp",
    raceIds: ["human"],
    classIds: ["fighter", "barbarian", "paladin"],
    gender: "female",
    ageHint: "adulto",
    tags: ["guerreira", "vanguarda", "ruiva", "armadura"],
    suggestedAppearance: { eyes: "Verdes", hair: "Ruivos", skin: "Clara" },
  },
  {
    id: "human-wizard-m",
    label: "Arquimago de Safira",
    url: "/portraits/gallery/human-wizard-m.webp",
    raceIds: ["human"],
    classIds: ["wizard", "sorcerer", "cleric"],
    gender: "male",
    ageHint: "maduro",
    tags: ["mago", "arcano", "capuz", "erudito", "barba"],
    suggestedAppearance: { eyes: "Âmbar", hair: "Grisalhos", skin: "Branca" },
  },
  {
    id: "human-sorcerer-f",
    label: "Feiticeira Carmesim",
    url: "/portraits/gallery/human-sorcerer-f.webp",
    raceIds: ["human"],
    classIds: ["sorcerer", "wizard", "bard"],
    gender: "female",
    ageHint: "jovem",
    tags: ["feiticeira", "fogo", "arcana", "carmesim"],
    suggestedAppearance: { eyes: "Âmbar", hair: "Pretos", skin: "Oliva" },
  },
  {
    id: "human-rogue-m",
    label: "Ladino das Sombras",
    url: "/portraits/gallery/human-rogue-m.webp",
    raceIds: ["human", "half-elf"],
    classIds: ["rogue", "ranger", "bard"],
    gender: "male",
    ageHint: "adulto",
    tags: ["ladino", "capuz", "furtivo", "couro"],
    suggestedAppearance: { eyes: "Cinzentos", hair: "Castanhos escuros", skin: "Dourada" },
  },
  {
    id: "human-bard-f",
    label: "Barda da Taverna",
    url: "/portraits/gallery/human-bard-f.webp",
    raceIds: ["human", "half-elf"],
    classIds: ["bard", "rogue", "sorcerer"],
    gender: "female",
    ageHint: "jovem",
    tags: ["barda", "artista", "carisma", "chapéu", "taverna"],
    suggestedAppearance: { eyes: "Castanhos", hair: "Castanhos claros", skin: "Oliva" },
  },
  {
    id: "human-monk-m",
    label: "Monge do Templo",
    url: "/portraits/gallery/human-monk-m.webp",
    raceIds: ["human"],
    classIds: ["monk", "cleric"],
    gender: "male",
    ageHint: "adulto",
    tags: ["monge", "sereno", "artes marciais", "disciplina"],
    suggestedAppearance: { eyes: "Castanhos escuros", hair: "Pretos", skin: "Morena" },
  },
  {
    id: "human-monk-f",
    label: "Asceta do Punho Calmo",
    url: "/portraits/gallery/human-monk-f.webp",
    raceIds: ["human"],
    classIds: ["monk", "rogue", "druid"],
    gender: "female",
    ageHint: "adulto",
    tags: ["monja", "artes marciais", "foco", "templo"],
    suggestedAppearance: { eyes: "Negros", hair: "Pretos", skin: "Bronzeada" },
  },
  {
    id: "dwarf-fighter-m",
    label: "Guardião da Montanha",
    url: "/portraits/gallery/dwarf-fighter-m.webp",
    raceIds: ["dwarf"],
    classIds: ["fighter", "paladin", "cleric"],
    gender: "male",
    ageHint: "maduro",
    tags: ["anão", "barba", "runas", "forja", "escudo"],
    suggestedAppearance: { eyes: "Castanhos", hair: "Castanhos escuros", skin: "Bronzeada" },
  },
  {
    id: "dwarf-cleric-f",
    label: "Clériga da Forja",
    url: "/portraits/gallery/dwarf-cleric-f.webp",
    raceIds: ["dwarf"],
    classIds: ["cleric", "paladin", "fighter"],
    gender: "female",
    ageHint: "adulto",
    tags: ["anã", "clériga", "moradin", "forja", "cobre"],
    suggestedAppearance: { eyes: "Castanhos", hair: "Ruivos", skin: "Branca" },
  },
  {
    id: "dwarf-barbarian-m",
    label: "Berserker das Profundezas",
    url: "/portraits/gallery/dwarf-barbarian-m.webp",
    raceIds: ["dwarf"],
    classIds: ["barbarian", "fighter"],
    gender: "male",
    ageHint: "adulto",
    tags: ["anão", "bárbaro", "fúria", "ruivo", "pele"],
    suggestedAppearance: { eyes: "Âmbar", hair: "Ruivos", skin: "Branca" },
  },
  {
    id: "elf-wizard-f",
    label: "Maga Astral Élfica",
    url: "/portraits/gallery/elf-wizard-f.webp",
    raceIds: ["elf", "half-elf"],
    classIds: ["wizard", "sorcerer"],
    gender: "female",
    ageHint: "adulto",
    tags: ["elfa", "maga", "prata", "esmeralda", "estrelas"],
    suggestedAppearance: { eyes: "Verdes", hair: "Prateados", skin: "Pálida" },
  },
  {
    id: "elf-ranger-m",
    label: "Arqueiro das Folhas",
    url: "/portraits/gallery/elf-ranger-m.webp",
    raceIds: ["elf", "half-elf"],
    classIds: ["ranger", "rogue", "druid"],
    gender: "male",
    ageHint: "adulto",
    tags: ["elfo", "arqueiro", "floresta", "capa verde"],
    suggestedAppearance: { eyes: "Verdes", hair: "Castanhos escuros", skin: "Clara" },
  },
  {
    id: "elf-druid-f",
    label: "Druida do Bosque",
    url: "/portraits/gallery/elf-druid-f.webp",
    raceIds: ["elf", "half-elf"],
    classIds: ["druid", "ranger", "cleric"],
    gender: "female",
    ageHint: "adulto",
    tags: ["elfa", "druida", "natureza", "folhas", "bosque"],
    suggestedAppearance: { eyes: "Âmbar", hair: "Ruivos", skin: "Dourada" },
  },
  {
    id: "elf-paladin-m",
    label: "Cavaleiro Lunar",
    url: "/portraits/gallery/elf-paladin-m.webp",
    raceIds: ["elf"],
    classIds: ["paladin", "fighter", "cleric"],
    gender: "male",
    ageHint: "adulto",
    tags: ["elfo", "paladino", "prata", "nobre", "cavaleiro"],
    suggestedAppearance: { eyes: "Azuis", hair: "Loiros", skin: "Pálida" },
  },
  {
    id: "half-elf-bard-m",
    label: "Menestrel Errante",
    url: "/portraits/gallery/half-elf-bard-m.webp",
    raceIds: ["half-elf", "human", "elf"],
    classIds: ["bard", "rogue", "sorcerer"],
    gender: "male",
    ageHint: "jovem",
    tags: ["meio-elfo", "bardo", "galante", "taverna"],
    suggestedAppearance: { eyes: "Azuis", hair: "Castanhos escuros", skin: "Dourada" },
  },
  {
    id: "half-elf-ranger-f",
    label: "Batedora da Fronteira",
    url: "/portraits/gallery/half-elf-ranger-f.webp",
    raceIds: ["half-elf", "human", "elf"],
    classIds: ["ranger", "rogue", "fighter"],
    gender: "female",
    ageHint: "adulto",
    tags: ["meio-elfa", "ranger", "batedora", "couro"],
    suggestedAppearance: { eyes: "Verdes", hair: "Castanhos claros", skin: "Dourada" },
  },
  {
    id: "half-elf-cleric-f",
    label: "Curandeira Radiante",
    url: "/portraits/gallery/half-elf-cleric-f.webp",
    raceIds: ["half-elf", "human", "elf"],
    classIds: ["cleric", "paladin", "druid"],
    gender: "female",
    ageHint: "adulto",
    tags: ["meio-elfa", "clériga", "cura", "luz", "pelor"],
    suggestedAppearance: { eyes: "Azuis", hair: "Loiros", skin: "Clara" },
  },
  {
    id: "half-orc-barbarian-m",
    label: "Bárbaro Presa-Rubra",
    url: "/portraits/gallery/half-orc-barbarian-m.webp",
    raceIds: ["half-orc"],
    classIds: ["barbarian", "fighter", "ranger"],
    gender: "male",
    ageHint: "adulto",
    tags: ["meio-orc", "bárbaro", "presas", "lobo", "fúria"],
    suggestedAppearance: { eyes: "Âmbar", hair: "Pretos", skin: "Esverdeada" },
  },
  {
    id: "half-orc-fighter-f",
    label: "Capitã Quebra-Ferro",
    url: "/portraits/gallery/half-orc-fighter-f.webp",
    raceIds: ["half-orc"],
    classIds: ["fighter", "barbarian", "paladin"],
    gender: "female",
    ageHint: "adulto",
    tags: ["meio-orc", "guerreira", "mercenária", "aço"],
    suggestedAppearance: { eyes: "Castanhos escuros", hair: "Pretos", skin: "Esverdeada" },
  },
  {
    id: "halfling-rogue-f",
    label: "Ladina Pé-Leve",
    url: "/portraits/gallery/halfling-rogue-f.webp",
    raceIds: ["halfling"],
    classIds: ["rogue", "bard", "ranger"],
    gender: "female",
    ageHint: "jovem",
    tags: ["halfling", "ladina", "capuz", "esperta"],
    suggestedAppearance: { eyes: "Castanhos", hair: "Castanhos claros", skin: "Dourada" },
  },
  {
    id: "halfling-ranger-m",
    label: "Explorador das Colinas",
    url: "/portraits/gallery/halfling-ranger-m.webp",
    raceIds: ["halfling"],
    classIds: ["ranger", "rogue", "fighter", "druid"],
    gender: "male",
    ageHint: "adulto",
    tags: ["halfling", "explorador", "couro", "estrada"],
    suggestedAppearance: { eyes: "Castanhos", hair: "Castanhos claros", skin: "Bronzeada" },
  },
  {
    id: "gnome-wizard-m",
    label: "Ilusionista das Engrenagens",
    url: "/portraits/gallery/gnome-wizard-m.webp",
    raceIds: ["gnome"],
    classIds: ["wizard", "bard", "sorcerer"],
    gender: "male",
    ageHint: "maduro",
    tags: ["gnomo", "mago", "ilusionista", "óculos", "barba"],
    suggestedAppearance: { eyes: "Azuis", hair: "Grisalhos", skin: "Branca" },
  },
  {
    id: "gnome-sorcerer-f",
    label: "Feiticeira Fagulha-Viva",
    url: "/portraits/gallery/gnome-sorcerer-f.webp",
    raceIds: ["gnome"],
    classIds: ["sorcerer", "bard", "wizard"],
    gender: "female",
    ageHint: "jovem",
    tags: ["gnoma", "feiticeira", "violeta", "magia"],
    suggestedAppearance: { eyes: "Violetas", hair: "Ruivos", skin: "Clara" },
  },
];

const BY_ID = new Map(PORTRAIT_GALLERY.map((item) => [item.id, item]));

export function getGalleryPortrait(id: string | undefined): GalleryPortraitDef | undefined {
  if (!id) return undefined;
  return BY_ID.get(id);
}

export function isGalleryPortraitId(id: string | undefined): boolean {
  return id !== undefined && BY_ID.has(id);
}

export function scorePortraitMatch(
  item: GalleryPortraitDef,
  criteria: { raceId?: string; classId?: string; gender?: string },
): number {
  let score = 0;
  if (criteria.raceId) {
    if (item.raceIds[0] === criteria.raceId) score += 6;
    else if (item.raceIds.includes(criteria.raceId)) score += 3;
  }
  if (criteria.classId) {
    if (item.classIds[0] === criteria.classId) score += 5;
    else if (item.classIds.includes(criteria.classId)) score += 2;
  }
  const bucket = normalizeGenderBucket(criteria.gender);
  if (bucket !== "neutral" && item.gender === bucket) {
    score += 3;
  }
  return score;
}

export function sortPortraitsByRelevance(criteria: {
  raceId?: string;
  classId?: string;
  gender?: string;
}): GalleryPortraitDef[] {
  return [...PORTRAIT_GALLERY].sort(
    (a, b) => scorePortraitMatch(b, criteria) - scorePortraitMatch(a, criteria),
  );
}

export function defaultPortraitFor(criteria: {
  raceId: string;
  classId: string;
  gender?: string;
}): CharacterPortrait {
  const best = sortPortraitsByRelevance(criteria)[0] ?? PORTRAIT_GALLERY[0]!;
  return { kind: "gallery", id: best.id };
}

export function resolvePortraitSrc(input: {
  portrait?: CharacterPortrait;
  characterId?: string;
  tokenId?: string;
}): string | null {
  const { portrait, characterId, tokenId } = input;
  if (portrait) {
    if (portrait.kind === "gallery") {
      return getGalleryPortrait(portrait.id)?.url ?? null;
    }
    if (portrait.kind === "upload") {
      if (characterId && !characterId.startsWith("sbx_")) {
        return `/api/characters/${encodeURIComponent(characterId)}/portrait?k=${encodeURIComponent(portrait.assetKey)}`;
      }
      return `/api/characters/portrait-file?k=${encodeURIComponent(portrait.assetKey)}`;
    }
    if (portrait.kind === "token-snapshot") {
      if (portrait.dataUrl) return portrait.dataUrl;
      if (portrait.assetKey) {
        return characterId && !characterId.startsWith("sbx_")
          ? `/api/characters/${encodeURIComponent(characterId)}/portrait?k=${encodeURIComponent(portrait.assetKey)}`
          : `/api/characters/portrait-file?k=${encodeURIComponent(portrait.assetKey)}`;
      }
    }
  }
  if (tokenId?.startsWith("solar-")) {
    return `/minis/solar/portraits/${tokenId.slice(6)}.webp`;
  }
  return null;
}
