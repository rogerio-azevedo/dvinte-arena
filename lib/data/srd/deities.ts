import {
  CLERIC_CORE_DOMAINS,
  RADIANT_BONUS_DOMAINS,
  SPELL_COMPENDIUM_GM_DOMAINS,
  foldSearchText,
} from "@/lib/data/compendium/glossary";
import { ALIGNMENTS, ALIGNMENT_LABEL } from "@/lib/game/labels";
import type { Alignment } from "@/lib/rules/types";
import { getClericDomain } from "./domains";

export const DEITY_CAUSE_ID = "cause" as const;

export interface DeityDef {
  id: string;
  name: string;
  titlePt: string;
  epithetsPt?: readonly string[];
  alignment: Alignment;
  domains: readonly string[];
  favoredWeaponId: string;
  favoredWeaponPt: string;
  typicalWorshippersPt: string;
  recommendedRaces?: readonly string[];
  recommendedClasses?: readonly string[];
  /** Divindades raciais (PHB 3.5): apenas clérigos destas raças podem tê-la como divindade patrona; fiéis leigos de qualquer raça podem venerá-la. */
  clericRaceIds?: readonly string[];
  /** Tendências explicitamente proibidas para clérigos mesmo dentro de 1 passo (ex.: St. Cuthbert proíbe clérigos Maus). */
  forbiddenClericAlignments?: readonly Alignment[];
  clericNotePt?: string;
  aliases?: readonly string[];
  summaryPt: string;
}

const RACE_LABEL_PT: Record<string, string> = {
  human: "Humano",
  dwarf: "Anão",
  elf: "Elfo",
  gnome: "Gnomo",
  "half-elf": "Meio-Elfo",
  "half-orc": "Meio-Orc",
  halfling: "Halfling",
};

/**
 * Catálogo das 19 divindades centrais de D&D 3.5 (Livro do Jogador 3.5, Tabela 3-7 e Capítulo 6).
 * Ordenadas por tendência (LB → CM), preservando domínios, arma predileta e restrições oficiais de Clérigo.
 */
export const DEITIES_CATALOG: readonly DeityDef[] = [
  {
    id: "heironeous",
    name: "Heironeous",
    titlePt: "Deus do Heroísmo",
    epithetsPt: ["O Invencível"],
    alignment: "LB",
    domains: ["domain:good", "domain:law", "domain:war"],
    favoredWeaponId: "longsword",
    favoredWeaponPt: "Espada longa",
    typicalWorshippersPt: "Paladinos, guerreiros, monges bondosos",
    recommendedClasses: ["paladin", "fighter", "monk", "cleric"],
    aliases: ["heroismo", "justica", "honra", "invencivel"],
    summaryPt: "Defensor da justiça, da honra, do cavalheirismo e do combate valoroso contra a tirania.",
  },
  {
    id: "moradin",
    name: "Moradin",
    titlePt: "Deus dos Anões",
    epithetsPt: ["O Forjador de Almas", "Pai dos Anões"],
    alignment: "LB",
    domains: ["domain:earth", "domain:good", "domain:law", "domain:protection"],
    favoredWeaponId: "warhammer",
    favoredWeaponPt: "Martelo de guerra",
    typicalWorshippersPt: "Anões",
    recommendedRaces: ["dwarf"],
    recommendedClasses: ["cleric", "fighter", "paladin"],
    clericRaceIds: ["dwarf"],
    aliases: ["anoes", "forjador de almas", "forja"],
    summaryPt: "Criador e guardião dos anões, patrono da forja, da engenharia, da pedra e da defesa dos clãs.",
  },
  {
    id: "yondalla",
    name: "Yondalla",
    titlePt: "Deusa dos Halflings",
    epithetsPt: ["A Protetora e Provedora", "A Abençoada"],
    alignment: "LB",
    domains: ["domain:good", "domain:law", "domain:protection"],
    favoredWeaponId: "sword-short",
    favoredWeaponPt: "Espada curta",
    typicalWorshippersPt: "Halflings",
    recommendedRaces: ["halfling"],
    recommendedClasses: ["cleric", "rogue", "fighter"],
    clericRaceIds: ["halfling"],
    aliases: ["halflings", "protetora", "provedora"],
    summaryPt: "Matriarca dos halflings, promotora da harmonia comunitária, da fartura e da proteção do lar.",
  },
  {
    id: "ehlonna",
    name: "Ehlonna",
    titlePt: "Deusa das Florestas",
    epithetsPt: ["Ehlonna das Florestas"],
    alignment: "NB",
    domains: ["domain:animal", "domain:good", "domain:plant", "domain:sun"],
    favoredWeaponId: "longbow",
    favoredWeaponPt: "Arco longo",
    typicalWorshippersPt: "Elfos, gnomos, meio-elfos, halflings, rangers, druidas",
    recommendedRaces: ["elf", "gnome", "half-elf", "halfling"],
    recommendedClasses: ["ranger", "druid", "cleric"],
    aliases: ["florestas", "bosques", "caca"],
    summaryPt: "Guardiã bondosa das matas, da fauna e de todos que vivem em harmonia com as florestas.",
  },
  {
    id: "garl-glittergold",
    name: "Garl Glittergold",
    titlePt: "Deus dos Gnomos",
    epithetsPt: ["O Brincalhão", "O Protetor Vigilante", "Ouro-Líquido"],
    alignment: "NB",
    domains: ["domain:good", "domain:protection", "domain:trickery"],
    favoredWeaponId: "battleaxe",
    favoredWeaponPt: "Machado de batalha",
    typicalWorshippersPt: "Gnomos",
    recommendedRaces: ["gnome"],
    recommendedClasses: ["cleric", "bard", "rogue"],
    clericRaceIds: ["gnome"],
    aliases: ["gnomos", "ouro liquido", "brincalhao"],
    summaryPt: "Patrono dos gnomos, do bom humor, da esperteza, da lapidação de gemas e da vigilância engenhosa.",
  },
  {
    id: "pelor",
    name: "Pelor",
    titlePt: "Deus do Sol",
    epithetsPt: ["O Radiante"],
    alignment: "NB",
    domains: ["domain:good", "domain:healing", "domain:strength", "domain:sun"],
    favoredWeaponId: "mace",
    favoredWeaponPt: "Maça",
    typicalWorshippersPt: "Humanos, curandeiros, rangers, bardos, paladinos",
    recommendedRaces: ["human"],
    recommendedClasses: ["cleric", "paladin", "ranger", "bard"],
    clericNotePt: "Divindade solar clássica para a classe de prestígio Servo Radiante de Pelor (NB + Domínio do Sol).",
    aliases: ["sol", "radiante", "luz", "cura", "servo radiante"],
    summaryPt: "Senhor da luz solar, da cura e da misericórdia; amparo dos necessitados e inimigo incansável das trevas.",
  },
  {
    id: "corellon-larethian",
    name: "Corellon Larethian",
    titlePt: "Deus dos Elfos",
    epithetsPt: ["Criador dos Elfos", "Soberano dos Elfos"],
    alignment: "CB",
    domains: ["domain:chaos", "domain:good", "domain:protection", "domain:war"],
    favoredWeaponId: "longsword",
    favoredWeaponPt: "Espada longa",
    typicalWorshippersPt: "Elfos, meio-elfos, bardos",
    recommendedRaces: ["elf", "half-elf"],
    recommendedClasses: ["bard", "cleric", "wizard"],
    clericRaceIds: ["elf", "half-elf"],
    aliases: ["elfos", "meio-elfos", "criador dos elfos"],
    summaryPt: "Criador e protetor da raça élfica, patrono das artes, da música, da magia graciosa e da esgrima.",
  },
  {
    id: "kord",
    name: "Kord",
    titlePt: "Deus da Força",
    epithetsPt: ["O Lutador"],
    alignment: "CB",
    domains: ["domain:chaos", "domain:good", "domain:luck", "domain:strength"],
    favoredWeaponId: "greatsword",
    favoredWeaponPt: "Espada larga",
    typicalWorshippersPt: "Guerreiros, bárbaros, ladinos, atletas",
    recommendedClasses: ["fighter", "barbarian", "rogue", "cleric"],
    aliases: ["forca", "lutador", "atleta", "coragem"],
    summaryPt: "Patrono da coragem física, das competições atléticas e da bravura impetuosa em batalha.",
  },
  {
    id: "st-cuthbert",
    name: "St. Cuthbert",
    titlePt: "Deus da Retribuição",
    epithetsPt: ["St. Cuthbert da Maça"],
    alignment: "LN",
    domains: ["domain:destruction", "domain:law", "domain:protection", "domain:strength"],
    favoredWeaponId: "mace",
    favoredWeaponPt: "Maça",
    typicalWorshippersPt: "Guerreiros, monges, soldados, juízes",
    recommendedClasses: ["fighter", "monk", "cleric"],
    forbiddenClericAlignments: ["LM"],
    clericNotePt: "Seus clérigos não podem ser Maus (somente LB ou LN) e sempre expulsam mortos-vivos / convertem para cura.",
    aliases: ["sao cuthbert", "saint cuthbert", "retribuicao", "justica", "maca"],
    summaryPt: "Guardião severo do bom senso, da lei e da punição justa contra transgressores e malfeitores.",
  },
  {
    id: "wee-jas",
    name: "Wee Jas",
    titlePt: "Deusa da Morte e da Magia",
    epithetsPt: ["A Feiticeira Rubi", "A Guardiã da Morte"],
    alignment: "LN",
    domains: ["domain:death", "domain:law", "domain:magic"],
    favoredWeaponId: "dagger",
    favoredWeaponPt: "Adaga",
    typicalWorshippersPt: "Magos, necromantes, feiticeiros",
    recommendedClasses: ["wizard", "sorcerer", "cleric"],
    clericNotePt: "Clérigos Leais e Neutros de Wee Jas fascinam/comandam mortos-vivos e convertem magias para infligir.",
    aliases: ["feiticeira rubi", "dama severa", "morte", "magia"],
    summaryPt: "Divindade austera da passagem dos mortos, da disciplina arcana e do respeito estrito às leis.",
  },
  {
    id: "boccob",
    name: "Boccob",
    titlePt: "Deus da Magia",
    epithetsPt: ["O Distraído", "Arquimago dos Deuses"],
    alignment: "N",
    domains: ["domain:knowledge", "domain:magic", "domain:trickery"],
    favoredWeaponId: "quarterstaff",
    favoredWeaponPt: "Bordão",
    typicalWorshippersPt: "Magos, feiticeiros, sábios",
    recommendedClasses: ["wizard", "sorcerer", "cleric"],
    aliases: ["magia", "distraido", "arquimago", "conhecimento"],
    summaryPt: "Observador imparcial do equilíbrio arcano, venerado por estudiosos que buscam saber acima de facções.",
  },
  {
    id: "fharlanghn",
    name: "Fharlanghn",
    titlePt: "Deus das Estradas",
    epithetsPt: ["O Morador do Horizonte"],
    alignment: "N",
    domains: ["domain:luck", "domain:protection", "domain:travel"],
    favoredWeaponId: "quarterstaff",
    favoredWeaponPt: "Bordão",
    typicalWorshippersPt: "Bardos, aventureiros viajantes, mercadores",
    recommendedClasses: ["bard", "cleric", "ranger", "rogue"],
    aliases: ["estradas", "viagem", "horizonte", "viajante"],
    summaryPt: "Protetor dos caminhos, das jornadas distantes e da boa fortuna de quem cruza o horizonte.",
  },
  {
    id: "obad-hai",
    name: "Obad-Hai",
    titlePt: "Deus da Natureza",
    epithetsPt: ["O Oboé", "A Flauta do Pastor"],
    alignment: "N",
    domains: [
      "domain:air",
      "domain:animal",
      "domain:earth",
      "domain:fire",
      "domain:plant",
      "domain:water",
    ],
    favoredWeaponId: "quarterstaff",
    favoredWeaponPt: "Bordão",
    typicalWorshippersPt: "Druidas, bárbaros, rangers",
    recommendedClasses: ["druid", "barbarian", "ranger", "cleric"],
    clericNotePt: "Clérigos Neutros ou Bons de Obad-Hai expulsam mortos-vivos e convertem magias para cura.",
    aliases: ["natureza", "oboe", "elementos", "selvagem"],
    summaryPt: "Senhor dos ciclos naturais e dos elementos em estado puro, defendendo a neutralidade selvagem.",
  },
  {
    id: "olidammara",
    name: "Olidammara",
    titlePt: "Deus dos Ladinos",
    epithetsPt: ["O Ladino Sorridente"],
    alignment: "CN",
    domains: ["domain:chaos", "domain:luck", "domain:trickery"],
    favoredWeaponId: "rapier",
    favoredWeaponPt: "Rapieira",
    typicalWorshippersPt: "Ladinos, bardos, viajantes astutos",
    recommendedClasses: ["rogue", "bard", "cleric"],
    aliases: ["ladinos", "ladroes", "sorridente", "sabre", "sorte"],
    summaryPt: "Patrono da música, da celebração, da astúcia, do disfarce e dos golpes de sorte inesperados.",
  },
  {
    id: "hextor",
    name: "Hextor",
    titlePt: "Deus da Tirania",
    epithetsPt: ["O Campeão do Mal", "O Terror da Batalha"],
    alignment: "LM",
    domains: ["domain:destruction", "domain:evil", "domain:law", "domain:war"],
    favoredWeaponId: "flail",
    favoredWeaponPt: "Mangual",
    typicalWorshippersPt: "Guerreiros malignos, monges, conquistadores",
    recommendedClasses: ["fighter", "monk", "cleric"],
    aliases: ["tirania", "guerra", "terror da batalha"],
    summaryPt: "Senhor implacável da conquista, da disciplina férrea e da destruição organizada no campo de batalha.",
  },
  {
    id: "nerull",
    name: "Nerull",
    titlePt: "Deus da Morte",
    epithetsPt: ["O Ceifador", "O Portador da Escuridão"],
    alignment: "NM",
    domains: ["domain:death", "domain:evil", "domain:trickery"],
    favoredWeaponId: "scythe",
    favoredWeaponPt: "Foice",
    typicalWorshippersPt: "Necromantes, ladinos malignos, cultistas",
    recommendedClasses: ["rogue", "wizard", "cleric"],
    aliases: ["morte", "escuridao", "foice", "necromante"],
    summaryPt: "Patrono da mortalidade cruel, da necromancia profana e daqueles que buscam poder pela morte.",
  },
  {
    id: "vecna",
    name: "Vecna",
    titlePt: "Deus dos Segredos",
    epithetsPt: ["O Nome Sussurrado", "O Lorde Aleijado"],
    alignment: "NM",
    domains: ["domain:evil", "domain:knowledge", "domain:magic"],
    favoredWeaponId: "dagger",
    favoredWeaponPt: "Adaga",
    typicalWorshippersPt: "Magos, feiticeiros, ladinos, espiões malignos",
    recommendedClasses: ["wizard", "sorcerer", "rogue", "cleric"],
    aliases: ["segredos", "sussurrado", "lich", "misterios"],
    summaryPt: "Guardião do saber proibido, das intrigas ocultas e da magia arcana mantida nas sombras.",
  },
  {
    id: "erythnul",
    name: "Erythnul",
    titlePt: "Deus da Matança",
    epithetsPt: ["O Diverso"],
    alignment: "CM",
    domains: ["domain:chaos", "domain:evil", "domain:trickery", "domain:war"],
    favoredWeaponId: "morningstar",
    favoredWeaponPt: "Maça-estrela",
    typicalWorshippersPt: "Guerreiros, bárbaros, ladinos malignos",
    recommendedClasses: ["fighter", "barbarian", "rogue", "cleric"],
    aliases: ["matanca", "carnificina", "diverso"],
    summaryPt: "Divindade brutal do pânico, da fúria descontrolada e da violência sem freios.",
  },
  {
    id: "gruumsh",
    name: "Gruumsh",
    titlePt: "Deus dos Orcs",
    epithetsPt: ["O Caolho", "Aquele Que Nunca Dorme"],
    alignment: "CM",
    domains: ["domain:chaos", "domain:evil", "domain:strength", "domain:war"],
    favoredWeaponId: "spear",
    favoredWeaponPt: "Lança",
    typicalWorshippersPt: "Orcs, meio-orcs",
    recommendedRaces: ["half-orc"],
    recommendedClasses: ["barbarian", "fighter", "cleric"],
    clericRaceIds: ["half-orc"],
    aliases: ["orcs", "meio-orcs", "caolho"],
    summaryPt: "Deus guerreiro dos orcs, que exalta a força bruta, a sobrevivência dos fortes e a conquista.",
  },
];

const DEITY_BY_ID = new Map<string, DeityDef>(
  DEITIES_CATALOG.map((deity) => [deity.id, deity]),
);

const ALIGNMENT_COORDS: Record<Alignment, readonly [number, number]> = {
  LB: [0, 0],
  NB: [1, 0],
  CB: [2, 0],
  LN: [0, 1],
  N: [1, 1],
  CN: [2, 1],
  LM: [0, 2],
  NM: [1, 2],
  CM: [2, 2],
};

export function getDeity(id: string | undefined): DeityDef | undefined {
  if (!id) return undefined;
  return DEITY_BY_ID.get(id);
}

export function isValidDeityId(id: string): boolean {
  return id === DEITY_CAUSE_ID || DEITY_BY_ID.has(id);
}

export function formatDeityLabelPt(deityId: string | undefined): string | null {
  if (!deityId) return null;
  if (deityId === DEITY_CAUSE_ID) return "Causa ou Ideal";
  return DEITY_BY_ID.get(deityId)?.name ?? null;
}

export function formatRaceListPt(raceIds: readonly string[]): string {
  return raceIds.map((id) => RACE_LABEL_PT[id] ?? id).join(" ou ");
}

/**
 * Regra oficial PHB 3.5 (p. 29 / p. 95):
 * - A tendência do Clérigo deve ficar a até 1 passo da divindade no eixo Ordem/Caos ou Bem/Mal.
 * - Um Clérigo não pode escolher Neutro autêntico (N) a menos que sua divindade também seja Neutra (N).
 * - Exceções específicas de divindade (ex.: St. Cuthbert não aceita clérigos Maus).
 */
export function isClericAlignmentAllowedForDeity(
  deity: DeityDef,
  alignment: Alignment,
): boolean {
  if (alignment === "N" && deity.alignment !== "N") return false;
  if (deity.forbiddenClericAlignments?.includes(alignment)) return false;
  const [lx, gy] = ALIGNMENT_COORDS[deity.alignment];
  const [ax, ay] = ALIGNMENT_COORDS[alignment];
  return Math.abs(lx - ax) + Math.abs(gy - ay) <= 1;
}

export function allowedClericAlignmentsForDeity(deity: DeityDef): Alignment[] {
  return ALIGNMENTS.map((item) => item.id).filter((alignment) =>
    isClericAlignmentAllowedForDeity(deity, alignment),
  );
}

export function clericDeityAlignmentError(
  deity: DeityDef,
  alignment: Alignment,
): string | null {
  if (isClericAlignmentAllowedForDeity(deity, alignment)) return null;
  const allowed = allowedClericAlignmentsForDeity(deity).join(", ");
  if (deity.forbiddenClericAlignments?.includes(alignment)) {
    return `Clérigo de ${deity.name} não pode ter tendência ${ALIGNMENT_LABEL[alignment]} (permitido: ${allowed}).`;
  }
  if (alignment === "N" && deity.alignment !== "N") {
    return `Clérigo de ${deity.name} (${ALIGNMENT_LABEL[deity.alignment]}) não pode ser Neutro autêntico (permitido: ${allowed}).`;
  }
  return `Clérigo de ${deity.name} (${ALIGNMENT_LABEL[deity.alignment]}) precisa ter tendência a até um passo da divindade (${allowed}).`;
}

export function clericDeityRaceError(deity: DeityDef, raceId: string): string | null {
  if (!deity.clericRaceIds || deity.clericRaceIds.includes(raceId)) return null;
  return `Clérigos de ${deity.name} precisam ser da raça ${formatRaceListPt(deity.clericRaceIds)}.`;
}

/**
 * Regra oficial PHB 3.5 (p. 31):
 * Os domínios de tendência (Bem, Mal, Ordem e Caos) só podem ser escolhidos se a tendência
 * do Clérigo possuir o componente correspondente.
 */
export function domainAlignmentError(
  domainId: string,
  alignment: Alignment,
): string | null {
  if (domainId === "domain:good" && !alignment.endsWith("B")) {
    return "Domínio do Bem exige tendência Boa.";
  }
  if (domainId === "domain:evil" && !alignment.endsWith("M")) {
    return "Domínio do Mal exige tendência Maligna.";
  }
  if (domainId === "domain:law" && !alignment.startsWith("L")) {
    return "Domínio da Ordem exige tendência Leal.";
  }
  if (domainId === "domain:chaos" && !alignment.startsWith("C")) {
    return "Domínio do Caos exige tendência Caótica.";
  }
  return null;
}

export function clericDomainDeityError(
  domainId: string,
  deityId: string | undefined,
  includeRadiantBonus = false,
  includeGmSpellDomain = false,
): string | null {
  if ((SPELL_COMPENDIUM_GM_DOMAINS as readonly string[]).includes(domainId)) {
    return includeGmSpellDomain
      ? null
      : "Domínio do Feitiço (Spell) requer aprovação do Mestre na campanha (spell-domain-gm-approval).";
  }
  if (!deityId || deityId === DEITY_CAUSE_ID) return null;
  if (includeRadiantBonus && (RADIANT_BONUS_DOMAINS as readonly string[]).includes(domainId)) {
    return null;
  }
  if (domainId === "domain:inquisition") return null;
  const deity = getDeity(deityId);
  if (!deity) return null;
  if (deity.domains.includes(domainId)) return null;
  const domName = getClericDomain(domainId)?.name ?? domainId;
  return `${domName} não pertence aos domínios de ${deity.name}.`;
}

export function selectableDomainsForCleric(
  deityId: string | undefined,
  alignment: Alignment,
  includeRadiantBonus = false,
  includeGmSpellDomain = false,
): string[] {
  const deity = getDeity(deityId);
  const basePool: readonly string[] = deity ? deity.domains : CLERIC_CORE_DOMAINS;
  const fullPool = [
    ...basePool,
    ...(includeRadiantBonus ? RADIANT_BONUS_DOMAINS : []),
    ...(includeGmSpellDomain ? SPELL_COMPENDIUM_GM_DOMAINS : []),
  ];
  return fullPool.filter((domId) => domainAlignmentError(domId, alignment) === null);
}

export function isRecommendedDeityFor(
  deity: DeityDef,
  raceId: string,
  classId: string,
): boolean {
  const raceMatch = Boolean(deity.recommendedRaces?.includes(raceId));
  const classMatch = Boolean(deity.recommendedClasses?.includes(classId));
  if (classId === "cleric") return raceMatch;
  return raceMatch || classMatch;
}

export function recommendedDeitiesFor(raceId: string, classId: string): DeityDef[] {
  return DEITIES_CATALOG.filter((deity) => isRecommendedDeityFor(deity, raceId, classId));
}

export function matchesDeityQuery(deity: DeityDef, query: string): boolean {
  const folded = foldSearchText(query);
  if (!folded) return true;
  const domainNames = deity.domains
    .map((id) => {
      const def = getClericDomain(id);
      return def ? `${def.name} ${def.shortName}` : id;
    })
    .join(" ");
  const haystack = foldSearchText(
    [
      deity.name,
      deity.id,
      deity.titlePt,
      ...(deity.epithetsPt ?? []),
      deity.alignment,
      ALIGNMENT_LABEL[deity.alignment],
      deity.favoredWeaponPt,
      deity.typicalWorshippersPt,
      domainNames,
      ...(deity.aliases ?? []),
      deity.summaryPt,
    ].join(" "),
  );
  return haystack.includes(folded);
}
