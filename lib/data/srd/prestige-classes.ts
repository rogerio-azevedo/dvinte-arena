import { SPELL_DOMAIN_GM_APPROVAL_ID } from "@/lib/data/compendium/glossary";
import type { Ability, BabProgression, SaveProgression } from "@/lib/rules/types";
import {
  CONTEMPLATIVE_RITUAL_ID,
  CONTEMPLATIVE_RITUAL_LABEL_PT,
} from "@/lib/rules/contemplative";
import { KNOWLEDGE_SKILL_IDS } from "./classes";

export type PrestigeSpellAdvancement =
  | "none"
  | "full-arcane"
  | "arcane-from-2nd"
  | "even-arcane"
  | "invoking-full"
  | "full-divine"
  | "full-any"
  | "dual-arcane-divine"
  | "own-list";

export interface PrestigeClassRequirements {
  alignment?:
    | "lawful"
    | "non-lawful"
    | "evil"
    | "lawful-good-or-neutral"
    | "neutral-good"
    | "chaotic-or-evil";
  raceIds?: string[];
  minBab?: number;
  minBaseWill?: number;
  skills?: { skillId: string; ranks: number }[];
  /** Exige `count` especialidades distintas de Conhecimento com ao menos `ranks` graduações cada (ex.: Mestre do Conhecimento). */
  anyKnowledgeSkills?: { count: number; ranks: number };
  feats?: string[];
  /** Exige Foco em Perícia vinculado especificamente a cada perícia listada (ex.: Justiciar -> Obter Informação). */
  requiredSkillFocusIds?: string[];
  requiredDomains?: string[];
  /** Exige idiomas específicos conhecidos (ex.: Infernal para Hellfire Warlock). */
  requiredLanguages?: string[];
  /** Exige conhecer ao menos uma das invocações listadas (ex.: brimstone-blast ou hellrime-blast). */
  requiredAnyInvocations?: string[];
  /** Exige Nível de Conjurador arcano mínimo (satisfeito por conjurador arcano OU por invocações de Bruxo sem falsificar círculos). */
  minArcaneCasterLevel?: number;
  /** Exige ritual/aprovação especial reconhecida pelo Mestre (ex.: starmetal-infusion). */
  requiresGmRitualApproval?: { id: string; labelPt: string };
  minArcaneCircle?: number;
  minDivineCircle?: number;
  minAnyCircle?: number;
  requiresSpontaneousArcane?: boolean;
  requiresMartialWeaponProficiency?: boolean;
  /** Exige fonte real de alteração de forma (Forma Selvagem de Druida 5+, magia Metamorfose, subtipo metamorfo ou Mudar Forma). */
  requiresShapeshiftSource?: boolean;
  minSneakDice?: number;
  specialNotePt?: string;
}

export interface PrestigeClassDef {
  id: string;
  name: string;
  aliases?: string[];
  editionScope?: "core" | "dvinte-variant";
  sourceLabelPt?: string;
  sourceRefPt?: string;
  supportTier?: "executable" | "sheet-only" | "catalog-only";
  maxLevels: 3 | 5 | 10;
  hitDie: number;
  bab: BabProgression;
  fort: SaveProgression;
  ref: SaveProgression;
  will: SaveProgression;
  skillPoints: number;
  classSkills: string[];
  weaponProficiency?: "simple" | "martial";
  armorProficiency?: "none" | "light" | "medium" | "heavy";
  shield?: boolean;
  bonusFeatLevels: number[];
  sneakAttack: number[];
  spellcastingAdvancement: PrestigeSpellAdvancement;
  /** Soma todos os níveis da classe de prestígio ao NC arcano sem duplicar níveis que já avançam conjuração/invocação (ex.: Adepto da Estrela Verde). */
  improvedArcaneCasterLevel?: boolean;
  ownSpellCaster?: "arcane" | "divine";
  ownSpellCasting?: "prepared" | "spontaneous";
  ownSpellAbility?: Ability;
  spellsPerDay?: Record<number, number[]>;
  spellsKnown?: Record<number, number[]>;
  requirements: PrestigeClassRequirements;
  summaryPt: string;
}

function table(rows: number[][]): Record<number, number[]> {
  return Object.fromEntries(rows.map((row, index) => [index + 1, row]));
}

const NO_SNEAK_10 = Array.from({ length: 10 }, () => 0);
const NO_SNEAK_5 = Array.from({ length: 5 }, () => 0);
const NO_SNEAK_3 = Array.from({ length: 3 }, () => 0);

/** Tabela oficial SRD 3.5 de magias/dia de Assassino e Algoz (1º–4º círculo, níveis 1–10). */
const ASSASSIN_BLACKGUARD_SPELLS = table([
  [0, 0],
  [0, 1],
  [0, 2, 0],
  [0, 3, 1],
  [0, 3, 2, 0],
  [0, 3, 3, 1],
  [0, 3, 3, 2, 0],
  [0, 3, 3, 3, 1],
  [0, 3, 3, 3, 2],
  [0, 3, 3, 3, 3],
]);

/** Tabela oficial SRD 3.5 de magias conhecidas do Assassino (espontânea baseada em Int). */
const ASSASSIN_KNOWN = table([
  [0, 2],
  [0, 3],
  [0, 3, 2],
  [0, 4, 3],
  [0, 4, 3, 2],
  [0, 4, 4, 3],
  [0, 4, 4, 3, 2],
  [0, 4, 4, 4, 3],
  [0, 4, 4, 4, 3],
  [0, 4, 4, 4, 4],
]);

/** Todas as 15 Classes de Prestígio abertas do Revised SRD 3.5 (OGL 1.0a) + variantes DVinte (Complete Divine / Complete Warrior). */
export const PRESTIGE_CLASSES: readonly PrestigeClassDef[] = [
  {
    id: "arcane-archer",
    name: "Arqueiro Arcano",
    maxLevels: 10,
    hitDie: 8,
    bab: "full",
    fort: "good",
    ref: "good",
    will: "poor",
    skillPoints: 4,
    classSkills: ["craft", "hide", "listen", "move-silently", "ride", "spot", "survival", "use-rope"],
    weaponProficiency: "martial",
    armorProficiency: "medium",
    shield: true,
    bonusFeatLevels: [],
    sneakAttack: NO_SNEAK_10,
    spellcastingAdvancement: "none",
    requirements: {
      raceIds: ["elf", "half-elf"],
      minBab: 6,
      feats: ["point-blank-shot", "precise-shot", "weapon-focus"],
      minArcaneCircle: 1,
    },
    summaryPt: "Mestre élfico do arco que imbui flechas com aprimoramentos e magias de área.",
  },
  {
    id: "arcane-trickster",
    name: "Trapaceiro Arcano",
    maxLevels: 10,
    hitDie: 4,
    bab: "half",
    fort: "poor",
    ref: "good",
    will: "good",
    skillPoints: 4,
    classSkills: [
      "appraise",
      "balance",
      "bluff",
      "climb",
      "concentration",
      "craft",
      "decipher-script",
      "diplomacy",
      "disable-device",
      "disguise",
      "escape-artist",
      "gather-information",
      "hide",
      "jump",
      ...KNOWLEDGE_SKILL_IDS,
      "listen",
      "move-silently",
      "open-lock",
      "profession",
      "search",
      "sense-motive",
      "sleight-of-hand",
      "spellcraft",
      "spot",
      "swim",
      "tumble",
      "use-rope",
    ],
    bonusFeatLevels: [],
    sneakAttack: [0, 1, 1, 2, 2, 3, 3, 4, 4, 5],
    spellcastingAdvancement: "full-arcane",
    requirements: {
      alignment: "non-lawful",
      skills: [
        { skillId: "decipher-script", ranks: 7 },
        { skillId: "disable-device", ranks: 7 },
        { skillId: "escape-artist", ranks: 7 },
        { skillId: "knowledge-arcana", ranks: 4 },
      ],
      minArcaneCircle: 3,
      minSneakDice: 2,
    },
    summaryPt: "Combina conjuração arcana plena (+10/10) com Ataque Furtivo (+5d6) e truques mágicos.",
  },
  {
    id: "archmage",
    name: "Arquimago",
    maxLevels: 5,
    hitDie: 4,
    bab: "half",
    fort: "poor",
    ref: "poor",
    will: "good",
    skillPoints: 2,
    classSkills: ["concentration", "craft", ...KNOWLEDGE_SKILL_IDS, "profession", "search", "spellcraft"],
    bonusFeatLevels: [],
    sneakAttack: NO_SNEAK_5,
    spellcastingAdvancement: "full-arcane",
    requirements: {
      skills: [
        { skillId: "knowledge-arcana", ranks: 15 },
        { skillId: "spellcraft", ranks: 15 },
      ],
      feats: ["skill-focus", "spell-focus"],
      minArcaneCircle: 7,
      specialNotePt: "Conhecimento de magias de 5º círculo ou superior em 5 escolas.",
    },
    summaryPt: "Ápice da alta arcana (+5/5 conjuração) com domínio de modelagem, elementos e poder arcano.",
  },
  {
    id: "assassin",
    name: "Assassino",
    maxLevels: 10,
    hitDie: 6,
    bab: "three-quarter",
    fort: "poor",
    ref: "good",
    will: "poor",
    skillPoints: 4,
    classSkills: [
      "balance",
      "bluff",
      "climb",
      "craft",
      "decipher-script",
      "diplomacy",
      "disable-device",
      "disguise",
      "escape-artist",
      "forgery",
      "gather-information",
      "hide",
      "intimidate",
      "jump",
      "listen",
      "move-silently",
      "open-lock",
      "search",
      "sense-motive",
      "sleight-of-hand",
      "spot",
      "swim",
      "tumble",
      "use-magic-device",
      "use-rope",
    ],
    armorProficiency: "light",
    bonusFeatLevels: [],
    sneakAttack: [1, 1, 2, 2, 3, 3, 4, 4, 5, 5],
    spellcastingAdvancement: "own-list",
    ownSpellCaster: "arcane",
    ownSpellCasting: "spontaneous",
    ownSpellAbility: "int",
    spellsPerDay: ASSASSIN_BLACKGUARD_SPELLS,
    spellsKnown: ASSASSIN_KNOWN,
    requirements: {
      alignment: "evil",
      skills: [
        { skillId: "disguise", ranks: 4 },
        { skillId: "hide", ranks: 8 },
        { skillId: "move-silently", ranks: 8 },
      ],
      specialNotePt: "Iniciação de guilda (arbitrada pelo mestre em campanha).",
    },
    summaryPt: "Especialista letal em Ataque Mortal, venenos, Ataque Furtivo (+5d6) e lista arcana própria (1º–4º).",
  },
  {
    id: "blackguard",
    name: "Algoz",
    maxLevels: 10,
    hitDie: 10,
    bab: "full",
    fort: "good",
    ref: "poor",
    will: "poor",
    skillPoints: 2,
    classSkills: [
      "concentration",
      "craft",
      "diplomacy",
      "handle-animal",
      "heal",
      "hide",
      "intimidate",
      "knowledge-religion",
      "profession",
      "ride",
    ],
    weaponProficiency: "martial",
    armorProficiency: "heavy",
    shield: true,
    bonusFeatLevels: [],
    sneakAttack: [0, 0, 0, 1, 1, 1, 2, 2, 2, 3],
    spellcastingAdvancement: "own-list",
    ownSpellCaster: "divine",
    ownSpellCasting: "prepared",
    ownSpellAbility: "wis",
    spellsPerDay: ASSASSIN_BLACKGUARD_SPELLS,
    requirements: {
      alignment: "evil",
      minBab: 6,
      skills: [
        { skillId: "hide", ranks: 5 },
        { skillId: "knowledge-religion", ranks: 2 },
      ],
      feats: ["cleave", "improved-sunder", "power-attack"],
      specialNotePt: "Pacto com extraplanar maligno (arbitrado pelo mestre em campanha).",
    },
    summaryPt: "Campeão sombrio com BBA cheio, Bênção Sombria (Car nas resistências), Destruir o Bem e magias divinas próprias.",
  },
  {
    id: "church-inquisitor",
    name: "Inquisidor da Igreja",
    aliases: ["Church Inquisitor", "Inquisidor da Igreja"],
    editionScope: "dvinte-variant",
    sourceLabelPt: "Complete Divine",
    maxLevels: 10,
    hitDie: 8,
    bab: "three-quarter",
    fort: "poor",
    ref: "poor",
    will: "good",
    skillPoints: 4,
    classSkills: [
      "bluff",
      "concentration",
      "decipher-script",
      "diplomacy",
      "gather-information",
      "intimidate",
      "knowledge-arcana",
      "knowledge-local",
      "knowledge-planes",
      "knowledge-religion",
      "search",
      "sense-motive",
      "spellcraft",
    ],
    bonusFeatLevels: [],
    sneakAttack: NO_SNEAK_10,
    spellcastingAdvancement: "full-divine",
    requirements: {
      alignment: "lawful-good-or-neutral",
      minBaseWill: 3,
      skills: [
        { skillId: "knowledge-arcana", ranks: 4 },
        { skillId: "knowledge-religion", ranks: 4 },
        { skillId: "spellcraft", ranks: 4 },
      ],
      minDivineCircle: 2,
      specialNotePt:
        "Capaz de conjurar Zona da Verdade (2º círculo divino); membro de igreja ou ordem religiosa Leal e Boa que já tenha descoberto corrupção interna (arbitrado pelo mestre).",
    },
    summaryPt:
      "Inquisidor divino (Complete Divine) com +10/10 de conjuração divina, Domínio da Inquisição (+4 em dissipação), Perfurar Ilusão/Disfarce, Forçar Metamorfose e imunidade a encantamentos, compulsões e possessão.",
  },
  {
    id: "contemplative",
    name: "Contemplativo",
    aliases: ["Contemplative", "Contemplativo"],
    editionScope: "dvinte-variant",
    sourceLabelPt: "Complete Divine",
    sourceRefPt: "pp. 30–32",
    supportTier: "executable",
    maxLevels: 10,
    hitDie: 6,
    bab: "half",
    fort: "poor",
    ref: "poor",
    will: "good",
    skillPoints: 2,
    classSkills: [
      "concentration",
      "craft",
      "diplomacy",
      "heal",
      "intimidate",
      "knowledge-religion",
      "profession",
      "sense-motive",
      "spellcraft",
    ],
    bonusFeatLevels: [],
    sneakAttack: NO_SNEAK_10,
    spellcastingAdvancement: "full-divine",
    requirements: {
      skills: [{ skillId: "knowledge-religion", ranks: 13 }],
      minDivineCircle: 1,
      requiresGmRitualApproval: {
        id: CONTEMPLATIVE_RITUAL_ID,
        labelPt: CONTEMPLATIVE_RITUAL_LABEL_PT,
      },
      specialNotePt:
        "Sem restrição própria de tendência (não revoga restrições de outras classes na ficha). Exige contato direto com a divindade patrona, servo direto ou ser iluminado reconhecido pelo Mestre (aprovação auditada). Sem novas proficiências; não avança Expulsar Mortos-Vivos.",
    },
    summaryPt:
      "Místico divino (Complete Divine, pp. 30–32) com +10/10 de conjuração divina, Domínios Adicionais (1º e 6º), Saúde Divina, Mente Escorregadia, Plenitude Divina (4×nv PV/dia), Corpo Divino, Alma Divina (RM 15+nv), Corpo Eterno e União Mística (Extraplanar Nativo, RD 10/mágico).",
  },
  {
    id: "dragon-disciple",
    name: "Discípulo do Dragão",
    maxLevels: 10,
    hitDie: 12,
    bab: "three-quarter",
    fort: "good",
    ref: "poor",
    will: "good",
    skillPoints: 2,
    classSkills: [
      "concentration",
      "craft",
      "diplomacy",
      "escape-artist",
      "gather-information",
      ...KNOWLEDGE_SKILL_IDS,
      "listen",
      "profession",
      "search",
      "speak-language",
      "spellcraft",
      "spot",
    ],
    bonusFeatLevels: [],
    sneakAttack: NO_SNEAK_10,
    spellcastingAdvancement: "none",
    requirements: {
      skills: [{ skillId: "knowledge-arcana", ranks: 8 }],
      requiresSpontaneousArcane: true,
      specialNotePt: "Escolhe linhagem dracônica ao entrar na classe (ganha For +8, Con +2, Int +2, Car +2 e Armadura Natural +4 até o 10º nível).",
    },
    summaryPt: "Desperta sangue dracônico: d12, garras/mordida, sopro elemental, armadura natural até +4 e bônus de atributos.",
  },
  {
    id: "duelist",
    name: "Duelista",
    maxLevels: 10,
    hitDie: 10,
    bab: "full",
    fort: "poor",
    ref: "good",
    will: "poor",
    skillPoints: 4,
    classSkills: [
      "balance",
      "bluff",
      "escape-artist",
      "jump",
      "listen",
      "perform",
      "sense-motive",
      "spot",
      "tumble",
    ],
    weaponProficiency: "martial",
    bonusFeatLevels: [],
    sneakAttack: NO_SNEAK_10,
    spellcastingAdvancement: "none",
    requirements: {
      minBab: 6,
      skills: [
        { skillId: "perform", ranks: 3 },
        { skillId: "tumble", ranks: 5 },
      ],
      feats: ["dodge", "mobility", "weapon-finesse"],
    },
    summaryPt: "Esgrimista ágil com Defesa Astuta (Inteligência na CA sem armadura), Golpe Preciso e iniciativa aprimorada.",
  },
  {
    id: "dwarven-defender",
    name: "Defensor Anão",
    maxLevels: 10,
    hitDie: 12,
    bab: "full",
    fort: "good",
    ref: "poor",
    will: "good",
    skillPoints: 2,
    classSkills: ["craft", "listen", "sense-motive", "spot"],
    weaponProficiency: "martial",
    armorProficiency: "heavy",
    shield: true,
    bonusFeatLevels: [],
    sneakAttack: NO_SNEAK_10,
    spellcastingAdvancement: "none",
    requirements: {
      raceIds: ["dwarf"],
      alignment: "lawful",
      minBab: 7,
      feats: ["dodge", "endurance", "toughness"],
    },
    summaryPt: "Bastião anão d12 com Postura Defensiva, bônus de CA até +4 e Redução de Dano.",
  },
  {
    id: "eldritch-knight",
    name: "Cavaleiro Arcano",
    maxLevels: 10,
    hitDie: 6,
    bab: "full",
    fort: "good",
    ref: "poor",
    will: "poor",
    skillPoints: 2,
    classSkills: [
      "concentration",
      "craft",
      "decipher-script",
      "jump",
      "knowledge-arcana",
      "knowledge-nobility",
      "ride",
      "sense-motive",
      "spellcraft",
      "swim",
    ],
    bonusFeatLevels: [1],
    sneakAttack: NO_SNEAK_10,
    spellcastingAdvancement: "arcane-from-2nd",
    requirements: {
      minArcaneCircle: 3,
      requiresMartialWeaponProficiency: true,
    },
    summaryPt: "Combina BBA cheio (+10/10), talento bônus de Guerreiro no 1º nível e avanço arcano de 9/10 níveis.",
  },
  {
    id: "green-star-adept",
    name: "Adepto da Estrela Verde",
    aliases: ["Green Star Adept", "Adepto da Estrela Verde", "GSA"],
    editionScope: "dvinte-variant",
    sourceLabelPt: "Complete Arcane",
    sourceRefPt: "Complete Arcane, pp. 41–43 (errata 3.5 verificada)",
    supportTier: "executable",
    maxLevels: 10,
    hitDie: 8,
    bab: "half",
    fort: "poor",
    ref: "poor",
    will: "good",
    skillPoints: 2,
    classSkills: [
      "appraise",
      "concentration",
      "craft",
      "decipher-script",
      "knowledge-arcana",
      "knowledge-architecture",
      "knowledge-geography",
      "knowledge-history",
      "profession",
      "spellcraft",
    ],
    bonusFeatLevels: [],
    sneakAttack: NO_SNEAK_10,
    spellcastingAdvancement: "even-arcane",
    improvedArcaneCasterLevel: true,
    requirements: {
      minBab: 4,
      skills: [
        { skillId: "knowledge-arcana", ranks: 8 },
        { skillId: "decipher-script", ranks: 2 },
        { skillId: "knowledge-architecture", ranks: 2 },
        { skillId: "knowledge-geography", ranks: 2 },
        { skillId: "knowledge-history", ranks: 2 },
      ],
      feats: ["combat-casting"],
      minArcaneCasterLevel: 1,
      requiresGmRitualApproval: {
        id: "starmetal-infusion",
        labelPt: "Ritual de infusão de metal estelar reconhecido pelo Mestre",
      },
      specialNotePt:
        "Bruxo qualifica pelo Nível de Conjurador arcano (sem falsificar círculos de magia). Avança conjuração/invocação nos níveis pares (2/4/6/8/10) e soma todos os níveis ao NC arcano sem duplicação; no 10º nível torna-se Construto (sem CON).",
    },
    summaryPt:
      "Transmutador de metal estelar (Complete Arcane, pp. 41–43): Rigor de Metal Estelar (+FOR, −DES, +Arm. Nat.), RD 1..10/adamantina, NC Aprimorado, conjuração em níveis pares, Metabolismo Inatural, Fortificação e transição a Construto no 10º nível.",
  },
  {
    id: "hellfire-warlock",
    name: "Bruxo do Fogo Infernal",
    aliases: ["Hellfire Warlock", "Bruxo do Fogo Infernal", "HFW"],
    editionScope: "dvinte-variant",
    sourceLabelPt: "Fiendish Codex II",
    sourceRefPt: "Fiendish Codex II: Tyrants of the Nine Hells, pp. 89–91 e p. 119",
    supportTier: "executable",
    maxLevels: 3,
    hitDie: 6,
    bab: "three-quarter",
    fort: "poor",
    ref: "poor",
    will: "good",
    skillPoints: 2,
    classSkills: [
      "bluff",
      "concentration",
      "craft",
      "disguise",
      "intimidate",
      "jump",
      "knowledge-arcana",
      "knowledge-planes",
      "knowledge-religion",
      "profession",
      "sense-motive",
      "spellcraft",
      "use-magic-device",
    ],
    bonusFeatLevels: [],
    sneakAttack: NO_SNEAK_3,
    spellcastingAdvancement: "invoking-full",
    requirements: {
      skills: [
        { skillId: "intimidate", ranks: 6 },
        { skillId: "knowledge-planes", ranks: 12 },
        { skillId: "spellcraft", ranks: 6 },
      ],
      requiredLanguages: ["infernal"],
      requiredAnyInvocations: ["brimstone-blast", "hellrime-blast"],
      specialNotePt:
        "Exige 12 graduações em Conhecimento (Planos) ANTES da entrada (mín. nível 9 prévio), idioma Infernal e Rajada de Enxofre ou Geada Infernal. Avança invocações/Rajada/NC em todos os 3 níveis sem conceder passivos exclusivos da classe base Bruxo.",
    },
    summaryPt:
      "Prestígio de 3 níveis (Fiendish Codex II, pp. 89–91): Rajada de Fogo Infernal (+2d6/+4d6/+6d6 não-fogo ao custo de 1 dano CON), Resistência a Fogo 10, Infusão Infernal (ação rápida, Car/dia mín. 1) e Escudo Infernal (reação imediata com Reflexos metade).",
  },
  {
    id: "hierophant",
    name: "Hierofante",
    maxLevels: 5,
    hitDie: 8,
    bab: "half",
    fort: "good",
    ref: "poor",
    will: "good",
    skillPoints: 2,
    classSkills: [
      "concentration",
      "craft",
      "diplomacy",
      "heal",
      "knowledge-arcana",
      "knowledge-religion",
      "profession",
      "spellcraft",
    ],
    bonusFeatLevels: [],
    sneakAttack: NO_SNEAK_5,
    spellcastingAdvancement: "none",
    requirements: {
      skills: [{ skillId: "knowledge-religion", ranks: 15 }],
      minDivineCircle: 7,
      specialNotePt: "Soma níveis de Hierofante ao Nível de Conjurador divino para efeitos dependentes de NC.",
    },
    summaryPt: "Mestre divino de 5 níveis focado em habilidades especiais de alcance, poder de fé e domínio de energia.",
  },
  {
    id: "horizon-walker",
    name: "Andarilho do Horizonte",
    maxLevels: 10,
    hitDie: 8,
    bab: "full",
    fort: "good",
    ref: "poor",
    will: "poor",
    skillPoints: 4,
    classSkills: [
      "balance",
      "climb",
      "diplomacy",
      "handle-animal",
      "hide",
      "knowledge-geography",
      "listen",
      "move-silently",
      "profession",
      "ride",
      "speak-language",
      "spot",
      "survival",
    ],
    bonusFeatLevels: [],
    sneakAttack: NO_SNEAK_10,
    spellcastingAdvancement: "none",
    requirements: {
      skills: [{ skillId: "knowledge-geography", ranks: 8 }],
      feats: ["endurance"],
    },
    summaryPt: "Explorador marcial com BBA cheio e domínio de terrenos mundanos e planares (incluindo Porta Dimensional).",
  },
  {
    id: "justiciar",
    name: "Justiciar",
    aliases: ["Justiciar", "O Justiciar"],
    editionScope: "dvinte-variant",
    sourceLabelPt: "Complete Warrior",
    maxLevels: 10,
    hitDie: 10,
    bab: "full",
    fort: "poor",
    ref: "poor",
    will: "good",
    skillPoints: 4,
    classSkills: [
      "open-lock",
      "bluff",
      "ride",
      ...KNOWLEDGE_SKILL_IDS,
      "heal",
      "disguise",
      "climb",
      "hide",
      "move-silently",
      "intimidate",
      "swim",
      "spot",
      "gather-information",
      "listen",
      "search",
      "jump",
      "sense-motive",
      "survival",
      "use-rope",
    ],
    bonusFeatLevels: [],
    sneakAttack: NO_SNEAK_10,
    spellcastingAdvancement: "none",
    requirements: {
      alignment: "lawful",
      minBab: 6,
      skills: [
        { skillId: "gather-information", ranks: 5 },
        { skillId: "search", ranks: 5 },
        { skillId: "survival", ranks: 5 },
      ],
      feats: ["track", "skill-focus"],
      requiredSkillFocusIds: ["gather-information"],
      specialNotePt:
        "Observação de Multiclasse: um paladino que se tornar justiciar poderá continuar adquirindo níveis como paladino. Sem proficiências adicionais em armas, armaduras ou escudos.",
    },
    summaryPt:
      "Caçador da lei (Complete Warrior, pp. 59–61) especializado em captura não letal: Sob Custódia (sem −4 não letal com arma branca), Exaurir (+1d6 a +4d6 não letal), Agarrar Aprimorado, Ataque Incapacitante (−1 Força), Manha Urbana (+2/+4/+6), Algemar/Algemar Aprimorado e Intuição.",
  },
  {
    id: "loremaster",
    name: "Mestre do Conhecimento",
    maxLevels: 10,
    hitDie: 4,
    bab: "half",
    fort: "poor",
    ref: "poor",
    will: "good",
    skillPoints: 4,
    classSkills: [
      "appraise",
      "concentration",
      "craft",
      "decipher-script",
      "gather-information",
      "handle-animal",
      "heal",
      ...KNOWLEDGE_SKILL_IDS,
      "perform",
      "profession",
      "speak-language",
      "spellcraft",
      "use-magic-device",
    ],
    bonusFeatLevels: [],
    sneakAttack: NO_SNEAK_10,
    spellcastingAdvancement: "full-any",
    requirements: {
      anyKnowledgeSkills: { count: 2, ranks: 10 },
      feats: ["skill-focus"],
      minAnyCircle: 3,
      specialNotePt: "Capaz de conjurar sete magias de Adivinhação diferentes (ao menos uma de 3º+ círculo).",
    },
    summaryPt: "Erudito conjurador (+10/10 em classe conjuradora existente) com Segredos, Conhecimento e Idiomas bônus.",
  },
  {
    id: "mystic-theurge",
    name: "Teurgo Místico",
    maxLevels: 10,
    hitDie: 4,
    bab: "half",
    fort: "poor",
    ref: "poor",
    will: "good",
    skillPoints: 2,
    classSkills: [
      "concentration",
      "craft",
      "decipher-script",
      "knowledge-arcana",
      "knowledge-religion",
      "sense-motive",
      "spellcraft",
    ],
    bonusFeatLevels: [],
    sneakAttack: NO_SNEAK_10,
    spellcastingAdvancement: "dual-arcane-divine",
    requirements: {
      skills: [
        { skillId: "knowledge-arcana", ranks: 6 },
        { skillId: "knowledge-religion", ranks: 6 },
      ],
      minArcaneCircle: 2,
      minDivineCircle: 2,
    },
    summaryPt: "Avança simultaneamente +1 nível de conjuração arcana E +1 nível de conjuração divina em todos os 10 níveis.",
  },
  {
    id: "radiant-servant-of-pelor",
    name: "Servo Radiante de Pelor",
    aliases: ["Radiant Servant of Pelor", "Servo Radiante de Pelor", "RSoP"],
    editionScope: "dvinte-variant",
    sourceLabelPt: "Complete Divine",
    maxLevels: 10,
    hitDie: 6,
    bab: "three-quarter",
    fort: "good",
    ref: "poor",
    will: "good",
    skillPoints: 2,
    classSkills: [
      "concentration",
      "craft",
      "diplomacy",
      "heal",
      "knowledge-arcana",
      "knowledge-religion",
      "profession",
      "sense-motive",
      "spellcraft",
    ],
    weaponProficiency: "martial",
    armorProficiency: "heavy",
    shield: true,
    bonusFeatLevels: [],
    sneakAttack: NO_SNEAK_10,
    spellcastingAdvancement: "full-divine",
    requirements: {
      alignment: "neutral-good",
      minBaseWill: 5,
      skills: [
        { skillId: "heal", ranks: 5 },
        { skillId: "knowledge-religion", ranks: 9 },
      ],
      feats: ["extra-turning"],
      minDivineCircle: 1,
      requiredDomains: ["domain:sun"],
      specialNotePt:
        "Divindade patrona: Pelor (ou divindade solar equivalente em campanha, arbitrada pelo mestre).",
    },
    summaryPt:
      "Campeão solar (Complete Divine) com +10/10 de conjuração divina, Expulsão Maior Adicional (3 + Car/dia), Radiância, Aura de Proteção (+2 moral em Vontade), Domínio Adicional (nv 5) e Cura Potencializada/Maximizada/Suprema.",
  },
  {
    id: "shadowdancer",
    name: "Dançarino das Sombras",
    maxLevels: 10,
    hitDie: 8,
    bab: "three-quarter",
    fort: "poor",
    ref: "good",
    will: "poor",
    skillPoints: 6,
    classSkills: [
      "balance",
      "bluff",
      "decipher-script",
      "diplomacy",
      "disguise",
      "escape-artist",
      "hide",
      "jump",
      "listen",
      "move-silently",
      "perform",
      "profession",
      "search",
      "sleight-of-hand",
      "spot",
      "tumble",
      "use-rope",
    ],
    armorProficiency: "light",
    bonusFeatLevels: [],
    sneakAttack: NO_SNEAK_10,
    spellcastingAdvancement: "none",
    requirements: {
      skills: [
        { skillId: "move-silently", ranks: 8 },
        { skillId: "hide", ranks: 10 },
        { skillId: "perform", ranks: 5 },
      ],
      feats: ["combat-reflexes", "dodge", "mobility"],
    },
    summaryPt: "Mestre das sombras com Esconder-se à Plena Vista, Salto nas Sombras, Evasão e Esquiva Sobrenatural.",
  },
  {
    id: "thaumaturgist",
    name: "Taumaturgo",
    maxLevels: 5,
    hitDie: 4,
    bab: "half",
    fort: "poor",
    ref: "poor",
    will: "good",
    skillPoints: 2,
    classSkills: [
      "concentration",
      "craft",
      "diplomacy",
      "knowledge-planes",
      "knowledge-religion",
      "profession",
      "sense-motive",
      "spellcraft",
    ],
    bonusFeatLevels: [],
    sneakAttack: NO_SNEAK_5,
    spellcastingAdvancement: "full-any",
    requirements: {
      feats: ["spell-focus"],
      minDivineCircle: 4,
      specialNotePt: "Capaz de conjurar Aliado Planar Menor (4º círculo divino).",
    },
    summaryPt: "Invocador planar (+5/5 conjuração) com Convocação Aprimorada, Convocação Estendida e Aliado Planar.",
  },
  {
    id: "warshaper",
    name: "Metamorfo de Guerra",
    aliases: ["Warshaper", "Metamorfo de Guerra", "O Metamorfo de Guerra"],
    editionScope: "dvinte-variant",
    sourceLabelPt: "Complete Warrior",
    maxLevels: 5,
    hitDie: 8,
    bab: "three-quarter",
    fort: "good",
    ref: "poor",
    will: "poor",
    skillPoints: 2,
    classSkills: [
      "balance",
      "climb",
      "concentration",
      "craft",
      "disguise",
      "escape-artist",
      "jump",
      "swim",
    ],
    bonusFeatLevels: [],
    sneakAttack: NO_SNEAK_5,
    spellcastingAdvancement: "none",
    requirements: {
      minBab: 4,
      requiresShapeshiftSource: true,
      specialNotePt:
        "Exige fonte real de transformação (Forma Selvagem de Druida 5+, magia Metamorfose, subtipo metamorfo ou Mudar Forma). Efeitos puramente cosméticos ou Alterar Forma insuficiente não qualificam. Sem novas proficiências em armas, armaduras ou escudos; não avança conjuração.",
    },
    summaryPt:
      "Combatente metamorfo (Complete Warrior, pp. 79–81 · 5 níveis) que aprimora a forma transformada: Imunidade Mórfica (crítico e atordoamento), Armas Mórficas, Corpo Mórfico (+4 For/+4 Con), Alcance Mórfico (+1,5 m), Cura Mórfica (Cura Acelerada 2 / 10 PV) e Multiforme/Forma Instantânea. Não avança conjuração.",
  },
];

const PRESTIGE_MAP = new Map(PRESTIGE_CLASSES.map((p) => [p.id, p]));

export function isPrestigeClassId(id: string): boolean {
  return PRESTIGE_MAP.has(id);
}

export function getPrestigeClass(id: string): PrestigeClassDef | null {
  return PRESTIGE_MAP.get(id) ?? null;
}

export function listKnownGmRitualIds(): string[] {
  const prestigeIds = PRESTIGE_CLASSES.map((p) => p.requirements.requiresGmRitualApproval?.id).filter(
    (id): id is string => Boolean(id),
  );
  return [...prestigeIds, SPELL_DOMAIN_GM_APPROVAL_ID];
}
