/**
 * Helpers puros de apresentação e contexto do Compêndio SRD 3.5.
 * IMPORTANTE: este módulo NÃO importa nenhum shard JSON gerado — seguro para Client Components.
 */

import type {
  AbilityScores,
  AttackKind,
  CatalogSupportStatus,
  MonsterAbilityBadge,
  Size,
} from "@/lib/rules/types";
import type { ComposedProtectionResult, ComposedWeaponResult } from "./compose";
import { feetToMetersLabel, SPELL_LIST_PT } from "./glossary";
import type {
  CompendiumEntry,
  CompendiumIndexEntry,
  CompendiumKind,
  EditionScope,
  SpellEntry,
  SupportedMode,
  SupportLevel,
} from "./schema";

export type CompendiumTabId =
  | "all"
  | "spells"
  | "equipment"
  | "magic"
  | "classes"
  | "feats-skills"
  | "rules"
  | "monsters";

export interface CompendiumTabDef {
  id: CompendiumTabId;
  label: string;
  kinds: CompendiumKind[];
}

export const COMPENDIUM_TABS: readonly CompendiumTabDef[] = [
  { id: "all", label: "Tudo", kinds: [] },
  { id: "monsters", label: "Bestiário", kinds: ["monster"] },
  { id: "spells", label: "Magias", kinds: ["spell"] },
  {
    id: "equipment",
    label: "Equipamentos",
    kinds: ["weapon", "armor", "shield", "special-material", "goods"],
  },
  {
    id: "magic",
    label: "Itens Mágicos",
    kinds: ["magic-item", "potion", "equipment-ability"],
  },
  {
    id: "classes",
    label: "Classes & Raças",
    kinds: ["class", "prestige-class", "race"],
  },
  {
    id: "feats-skills",
    label: "Talentos & Perícias",
    kinds: ["feat", "skill"],
  },
  {
    id: "rules",
    label: "Regras & Condições",
    kinds: ["rule", "condition"],
  },
];

export const KIND_LABEL_PT: Record<CompendiumKind, string> = {
  weapon: "Arma",
  armor: "Armadura",
  shield: "Escudo",
  goods: "Equipamento / Bem",
  "magic-item": "Item Mágico",
  potion: "Poção / Óleo",
  spell: "Magia",
  feat: "Talento",
  skill: "Perícia",
  class: "Classe Base",
  "prestige-class": "Classe de Prestígio",
  race: "Raça",
  rule: "Regra",
  condition: "Condição",
  monster: "Monstro",
  "special-material": "Material Especial",
  "equipment-ability": "Habilidade Especial",
};

export const SUPPORT_BADGE_STYLE: Record<SupportLevel, string> = {
  automated: "border-emerald-700/70 bg-emerald-950/70 text-emerald-200",
  partial: "border-amber-700/70 bg-amber-950/70 text-amber-200",
  manual: "border-sky-700/70 bg-sky-950/70 text-sky-200",
  reference: "border-[#4a3a2a] bg-[#221812] text-[#b9a48a]",
};

export const EDITION_SCOPE_PT: Record<EditionScope, { label: string; style: string }> = {
  core: {
    label: "SRD 3.5",
    style: "border-[#5a4228] bg-[#2a1d12] text-[#e5c589]",
  },
  epic: {
    label: "Épico",
    style: "border-purple-700/60 bg-purple-950/60 text-purple-200",
  },
  psionic: {
    label: "Psiônico",
    style: "border-cyan-700/60 bg-cyan-950/60 text-cyan-200",
  },
  divine: {
    label: "Divino",
    style: "border-yellow-700/60 bg-yellow-950/60 text-yellow-200",
  },
  "dvinte-variant": {
    label: "Variante DVinte",
    style: "border-orange-700/60 bg-orange-950/60 text-orange-200",
  },
};

export const SUPPORTED_MODE_PT: Record<SupportedMode, string> = {
  compendium: "Compêndio",
  sheet: "Ficha",
  shop: "Loja",
  arena: "Arena",
  story: "História",
  mesa: "Mesa",
};

export const CATEGORY_LABEL_PT: Record<string, string> = {
  // Armas
  simple: "Simples",
  martial: "Marcial",
  exotic: "Exótica",
  // Armaduras e escudos
  light: "Leve",
  medium: "Média",
  heavy: "Pesada",
  buckler: "Broquel",
  tower: "Escudo de Corpo",
  extra: "Acessório",
  // Bens
  "adventuring-gear": "Equipamento de Aventura",
  "special-substance": "Substância Alquímica",
  "tool-kit": "Kit / Ferramenta",
  clothing: "Vestimenta",
  "food-lodging": "Comida e Hospedagem",
  "mount-gear": "Montaria e Arreios",
  transport: "Transporte",
  service: "Serviço",
  "trade-good": "Mercadoria de Troca",
  // Itens mágicos
  wondrous: "Item Maravilhoso",
  ring: "Anel",
  rod: "Bastão",
  staff: "Cajado",
  wand: "Varinha",
  "specific-armor": "Armadura Específica",
  "specific-shield": "Escudo Específico",
  "specific-weapon": "Arma Específica",
  scroll: "Pergaminho",
  "minor-artifact": "Artefato Menor",
  "major-artifact": "Artefato Maior",
  cursed: "Amaldiçoado",
  // Talentos
  general: "Geral",
  "item-creation": "Criação de Itens",
  metamagic: "Metamágico",
  special: "Especial",
  // Regras
  combat: "Combate",
  magic: "Magia",
  "special-ability": "Habilidade Especial",
  exploration: "Exploração",
  economy: "Economia",
  character: "Personagem",
};

export const ABILITY_NAME_PT: Record<string, string> = {
  str: "Força",
  dex: "Destreza",
  con: "Constituição",
  int: "Inteligência",
  wis: "Sabedoria",
  cha: "Carisma",
  none: "Nenhum",
};

export const SIZE_LABEL_PT: Record<string, string> = {
  fine: "Minúsculo",
  diminutive: "Diminuto",
  tiny: "Miúdo",
  small: "Pequeno",
  medium: "Médio",
  large: "Grande",
  huge: "Enorme",
  gargantuan: "Imenso",
  colossal: "Colossal",
};

export const MONSTER_SIZE_ORDER: readonly Size[] = [
  "fine",
  "diminutive",
  "tiny",
  "small",
  "medium",
  "large",
  "huge",
  "gargantuan",
  "colossal",
];

export const MONSTER_TYPE_LABEL_PT: Record<string, string> = {
  Aberration: "Aberração",
  Animal: "Animal",
  Construct: "Construto",
  Dragon: "Dragão",
  Elemental: "Elemental",
  Fey: "Fada",
  Giant: "Gigante",
  Humanoid: "Humanoide",
  "Magical Beast": "Besta Mágica",
  "Monstrous Humanoid": "Humanoide Monstruoso",
  Ooze: "Limo",
  Outsider: "Extraplanar",
  Plant: "Planta",
  Undead: "Morto-vivo",
  Vermin: "Verme",
};

export function formatCreatureTypePt(creatureType: string): string {
  return MONSTER_TYPE_LABEL_PT[creatureType] ?? creatureType;
}

export type MonsterTokenStatus = "unique" | "generic" | "missing";
export type MonsterCombatSupportStatus = CatalogSupportStatus;
export type MonsterDetailViewTab = "sheet" | "token" | "abilities";

export function parseMonsterDetailView(raw: string | null | undefined): MonsterDetailViewTab {
  if (raw === "token" || raw === "abilities" || raw === "sheet") return raw;
  return "sheet";
}

export const MONSTER_TOKEN_STATUS_PT: Record<
  MonsterTokenStatus,
  { label: string; shortLabel: string; description: string; style: string }
> = {
  unique: {
    label: "Modelo próprio animado",
    shortLabel: "Próprio animado",
    description:
      "Possui miniatura 3D dedicada com animações próprias no registro oficial do DVinte.",
    style: "border-[#a67c37] bg-[#362414] text-[#f5cf82]",
  },
  generic: {
    label: "Modelo genérico",
    shortLabel: "Genérico",
    description:
      "Usa o esqueleto 3D genérico KayKit respeitando o porte e o espaço de grade da ficha.",
    style: "border-[#4a3a2a] bg-[#221812] text-[#cbb69a]",
  },
  missing: {
    label: "Sem modelo",
    shortLabel: "Sem modelo",
    description:
      "Sem modelo 3D cadastrado; a ficha completa, regras e peão tático continuam disponíveis.",
    style: "border-[#3a2a1c] bg-[#18110c] text-[#9b866e]",
  },
};

export const MONSTER_COMBAT_SUPPORT_PT: Record<
  MonsterCombatSupportStatus,
  { label: string; shortLabel: string; description: string; style: string }
> = {
  executable: {
    label: "Automático",
    shortLabel: "Automático",
    description:
      "Ataques básicos, PV, CA, resistências e habilidades catalogadas executam automaticamente no motor.",
    style: "border-emerald-700/70 bg-emerald-950/70 text-emerald-200",
  },
  partial: {
    label: "Parcial",
    shortLabel: "Parcial",
    description:
      "Combate básico e parte das habilidades executam no motor; os itens pendentes ficam sob adjudicação do Mestre.",
    style: "border-amber-700/70 bg-amber-950/70 text-amber-200",
  },
  pending: {
    label: "Manual / Mestre",
    shortLabel: "Básico + Mestre",
    description:
      "PV, CA, resistências e ataques básicos funcionam na arena; habilidades especiais em texto devem ser resolvidas pelo Mestre.",
    style: "border-sky-700/70 bg-sky-950/70 text-sky-200",
  },
};

export const MONSTER_ABILITY_BADGE_SHORT_PT: Record<MonsterCombatSupportStatus, string> = {
  executable: "Automático no motor",
  partial: "Parcial no motor",
  pending: "Manual / Mestre",
};

export const ACTIVATION_LABEL_PT: Record<string, string> = {
  continuous: "Contínuo (equipado)",
  "use-activated": "Ativado por uso",
  "command-word": "Palavra de comando",
  "spell-trigger": "Gatilho de magia",
  "spell-completion": "Completar magia",
  special: "Especial",
  drink: "Beber (ação padrão)",
  apply: "Aplicar óleo (ação padrão)",
};

export const HANDEDNESS_LABEL_PT: Record<string, string> = {
  unarmed: "Desarmado",
  light: "Leve",
  "one-handed": "Uma mão",
  "two-handed": "Duas mãos",
  ranged: "À distância",
  ammunition: "Munição",
};

export const BAB_LABEL_PT: Record<string, string> = {
  full: "Cheio (+1/nível)",
  "three-quarter": "Médio (+3/4 nível)",
  half: "Baixo (+1/2 nível)",
};

export const SAVE_PROG_LABEL_PT: Record<string, string> = {
  good: "Bom",
  poor: "Ruim",
};

export const SPELL_ADVANCEMENT_PT: Record<string, string> = {
  none: "Sem progressão de conjuração",
  "full-arcane": "+1 nível de conjurador arcano existente",
  "full-divine": "+1 nível de conjurador divino existente",
  "full-any": "+1 nível de classe conjuradora existente",
  "dual-arcane-divine": "+1 nível arcano e +1 nível divino por nível",
  partial: "Progressão parcial de conjuração (ver tabela)",
  "own-list": "Lista própria de magias",
};

export function formatPriceCpPt(cp: number): string {
  if (cp === 0) return "0 PO";
  if (cp >= 100 && cp % 100 === 0) {
    return `${(cp / 100).toLocaleString("pt-BR")} PO`;
  }
  if (cp >= 100) {
    const gp = cp / 100;
    return `${gp.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 2 })} PO`;
  }
  if (cp >= 10 && cp % 10 === 0) {
    return `${cp / 10} PP`;
  }
  return `${cp} PC`;
}

export function formatCrPt(cr: number): string {
  if (Math.abs(cr - 1 / 3) < 0.01) return "1/3";
  if (cr === 0.25) return "1/4";
  if (cr === 0.5) return "1/2";
  if (Math.abs(cr - 1 / 6) < 0.01) return "1/6";
  if (cr === 0.125) return "1/8";
  return String(cr);
}

export function formatSpellListPt(listKey: string): string {
  if (SPELL_LIST_PT[listKey]) return SPELL_LIST_PT[listKey]!;
  if (listKey.startsWith("domain:")) {
    const raw = listKey.slice("domain:".length);
    return `Domínio (${raw.charAt(0).toUpperCase()}${raw.slice(1)})`;
  }
  return listKey;
}

export function formatCategoryPt(category?: string): string {
  if (!category) return "";
  return CATEGORY_LABEL_PT[category] ?? category;
}

/** Contexto opcional de personagem para exibir fórmulas personalizadas (CD, alcance, NC) no painel lateral. */
export interface CompendiumCharacterContext {
  name: string;
  classId: string;
  level: number;
  casterLevel?: number;
  spellAbilityMod?: number;
  spellFocusSchool?: string;
}

export interface SpellCharacterCalculation {
  characterName: string;
  casterLevel: number;
  circleOnList: number | null;
  dc: number | null;
  dcFormula: string | null;
  scaledRangeLabel: string | null;
  canCastAtLevel: boolean | null;
}

/**
 * Calcula CD e alcance reais da magia para o personagem em foco, segundo as fórmulas oficiais do SRD 3.5.
 */
export function computeSpellContext(
  entry: SpellEntry,
  ctx: CompendiumCharacterContext,
): SpellCharacterCalculation {
  const casterLevel = Math.max(1, ctx.casterLevel ?? ctx.level);
  const circle = entry.levelsByList[ctx.classId] ?? null;

  let dc: number | null = null;
  let dcFormula: string | null = null;
  if (circle !== null && ctx.spellAbilityMod !== undefined && entry.savingThrow.save !== "none") {
    const focusBonus = ctx.spellFocusSchool && ctx.spellFocusSchool === entry.school ? 1 : 0;
    dc = 10 + circle + ctx.spellAbilityMod + focusBonus;
    const modSign = ctx.spellAbilityMod >= 0 ? `+ ${ctx.spellAbilityMod}` : `− ${Math.abs(ctx.spellAbilityMod)}`;
    dcFormula =
      `10 + ${circle} (círculo) ${modSign} (atributo)` +
      (focusBonus > 0 ? " + 1 (Foco em Magia)" : "");
  }

  let scaledRangeLabel: string | null = null;
  if (entry.range.kind === "close") {
    const feet = 25 + Math.floor(casterLevel / 2) * 5;
    scaledRangeLabel = `${feetToMetersLabel(feet)} (${feet} pés no NC ${casterLevel})`;
  } else if (entry.range.kind === "medium") {
    const feet = 100 + casterLevel * 10;
    scaledRangeLabel = `${feetToMetersLabel(feet)} (${feet} pés no NC ${casterLevel})`;
  } else if (entry.range.kind === "long") {
    const feet = 400 + casterLevel * 40;
    scaledRangeLabel = `${feetToMetersLabel(feet)} (${feet} pés no NC ${casterLevel})`;
  }

  let canCastAtLevel: boolean | null = null;
  if (circle !== null) {
    const minLevelForCircle =
      ctx.classId === "sorcerer"
        ? circle === 0
          ? 1
          : circle === 1
            ? 1
            : circle * 2
        : circle === 0
          ? 1
          : circle * 2 - 1;
    canCastAtLevel = ctx.level >= minLevelForCircle;
  }

  return {
    characterName: ctx.name,
    casterLevel,
    circleOnList: circle,
    dc,
    dcFormula,
    scaledRangeLabel,
    canCastAtLevel,
  };
}

export interface CompendiumRelatedPreview {
  id: string;
  kind: CompendiumKind;
  namePt: string;
  nameEn: string;
  support: SupportLevel;
  summaryPt: string;
}

export interface CompendiumMonsterIndexMeta {
  size: Size;
  sizeLabelPt: string;
  gridSquares: number;
  spaceLabel: string;
  creatureType: string;
  creatureTypePt: string;
  tokenStatus: MonsterTokenStatus;
  tokenLabel?: string;
  combatSupportStatus: MonsterCombatSupportStatus;
  combatSupportLabel: string;
}

export interface CompendiumMonsterDetail {
  size: Size;
  sizeLabelPt: string;
  gridSquares: number;
  spaceLabel: string;
  sizeAcMod: number;
  creatureType: string;
  creatureTypePt: string;
  abilities: AbilityScores;
  hitDice?: string;
  speedText?: string;
  armorClassText?: string;
  reachText?: string;
  fullAttackText?: string;
  attacks: { id: string; name: string; kind: AttackKind; damage: string }[];
  damageReduction: number;
  damageReductionBypass?: string;
  spellResistance: number;
  tokenStatus: MonsterTokenStatus;
  tokenLabel?: string;
  tokenFootprintLabel?: string;
  tokenNotes?: string;
  combatSupportStatus: MonsterCombatSupportStatus;
  combatSupportLabel: string;
  abilityBadges: MonsterAbilityBadge[];
}

export interface CompendiumBestiaryMeta {
  total: number;
  countsByToken: Record<MonsterTokenStatus, number>;
  countsByCombatSupport: Record<MonsterCombatSupportStatus, number>;
  creatureTypes: string[];
  sizes: Size[];
}

export type CompendiumSpellRole = "buff" | "debuff" | "heal" | "damage" | "control";

export const SPELL_ROLE_PT: Record<CompendiumSpellRole, string> = {
  buff: "Buff",
  debuff: "Debuff",
  heal: "Cura",
  damage: "Dano",
  control: "Controle",
};

export interface CompendiumSpellIndexMeta {
  school: string;
  castingTimePt: string;
  rangeKind: SpellEntry["range"]["kind"];
  rangeTextPt: string;
  durationKind: SpellEntry["duration"]["kind"];
  durationTextPt: string;
  descriptors: string[];
  role?: CompendiumSpellRole;
  sanctified?: boolean;
}

export type CompendiumSearchItem = CompendiumIndexEntry & {
  monsterMeta?: CompendiumMonsterIndexMeta;
  spellMeta?: CompendiumSpellIndexMeta;
};

export interface CompendiumMetaPayload {
  rulesVersion: string;
  slice: string;
  totalEntries: number;
  countsByKind: Record<string, number>;
  countsBySupport: Record<SupportLevel, number>;
  countsByTranslation: Record<"reviewed-pt" | "structured-pt" | "en-fallback", number>;
  source: {
    collection: string;
    repoUrl: string;
    archiveUrl: string;
    pinnedCommit: string;
    license: "OGL-1.0a";
  };
  explicitExclusions: { name: string; reason: string }[];
  bestiary?: CompendiumBestiaryMeta;
}

export interface CompendiumSearchApiResponse {
  items: CompendiumSearchItem[];
  total: number;
  page: number;
  pageSize: number;
  rulesVersion: string;
  meta?: CompendiumMetaPayload;
}

export interface CompendiumEntryApiResponse {
  entry: CompendiumEntry;
  composed?: ComposedWeaponResult | ComposedProtectionResult;
  monsterDetail?: CompendiumMonsterDetail;
  related: CompendiumRelatedPreview[];
  rulesVersion: string;
  oglNoticePt: string;
}

