/**
 * Glossário canônico PT-BR do Compêndio DVinte (SRD 3.5).
 * Garante terminologia consistente em importação, tradução em ondas, UI e busca bilíngue.
 */

export const TERM_GLOSSARY_PT = {
  ac: "CA",
  hp: "PV",
  bab: "BBA",
  dc: "CD",
  gp: "PO",
  sp: "PP",
  cp: "PC",
  pp: "PL",
  cl: "NC",
  sr: "RM",
  dr: "RD",
  cr: "ND",
  hd: "DV",
  fort: "Fortitude",
  ref: "Reflexos",
  will: "Vontade",
} as const;

export const SCHOOL_PT: Record<string, string> = {
  abjuration: "Abjuração",
  conjuration: "Conjuração",
  divination: "Adivinhação",
  enchantment: "Encantamento",
  evocation: "Evocação",
  illusion: "Ilusão",
  necromancy: "Necromancia",
  transmutation: "Transmutação",
  universal: "Universal",
};

export const DESCRIPTOR_PT: Record<string, string> = {
  acid: "Ácido",
  air: "Ar",
  chaotic: "Caótico",
  cold: "Frio",
  darkness: "Escuridão",
  death: "Morte",
  earth: "Terra",
  electricity: "Eletricidade",
  evil: "Mal",
  fear: "Medo",
  fire: "Fogo",
  force: "Energia",
  good: "Bem",
  "language-dependent": "Dependente de Idioma",
  lawful: "Leal",
  light: "Luz",
  "mind-affecting": "Afeta a Mente",
  sonic: "Sônico",
  water: "Água",
};

export const DAMAGE_TYPE_PT: Record<string, string> = {
  bludgeoning: "Concussão",
  piercing: "Perfuração",
  slashing: "Corte",
  fire: "Fogo",
  cold: "Frio",
  electricity: "Eletricidade",
  acid: "Ácido",
  sonic: "Sônico",
  force: "Energia",
};

export const PROFICIENCY_PT: Record<string, string> = {
  simple: "Simples",
  martial: "Marcial",
  exotic: "Exótica",
};

export const AURA_STRENGTH_PT: Record<string, string> = {
  faint: "Tênue",
  moderate: "Moderada",
  strong: "Forte",
  overwhelming: "Avassaladora",
};

export const CLERIC_CORE_DOMAINS = [
  "domain:air",
  "domain:animal",
  "domain:chaos",
  "domain:death",
  "domain:destruction",
  "domain:earth",
  "domain:evil",
  "domain:fire",
  "domain:good",
  "domain:healing",
  "domain:knowledge",
  "domain:law",
  "domain:luck",
  "domain:magic",
  "domain:plant",
  "domain:protection",
  "domain:strength",
  "domain:sun",
  "domain:travel",
  "domain:trickery",
  "domain:war",
  "domain:water",
] as const;

export const RADIANT_BONUS_DOMAINS = ["domain:glory", "domain:purification"] as const;

export const SPELL_COMPENDIUM_GM_DOMAINS = ["domain:spell"] as const;

/** ID canônico de aprovação auditada do Mestre para liberar o Domínio do Feitiço (Spell Compendium, p. 280). */
export const SPELL_DOMAIN_GM_APPROVAL_ID = "spell-domain-gm-approval" as const;

export const SPELL_LIST_PT: Record<string, string> = {
  wizard: "Mago",
  sorcerer: "Feiticeiro",
  cleric: "Clérigo",
  druid: "Druida",
  bard: "Bardo",
  paladin: "Paladino",
  ranger: "Ranger",
  assassin: "Assassino",
  blackguard: "Algoz",
  // Domínios do Clérigo
  "domain:air": "Domínio do Ar",
  "domain:animal": "Domínio Animal",
  "domain:chaos": "Domínio do Caos",
  "domain:death": "Domínio da Morte",
  "domain:destruction": "Domínio da Destruição",
  "domain:earth": "Domínio da Terra",
  "domain:evil": "Domínio do Mal",
  "domain:fire": "Domínio do Fogo",
  "domain:good": "Domínio do Bem",
  "domain:healing": "Domínio da Cura",
  "domain:knowledge": "Domínio do Conhecimento",
  "domain:law": "Domínio da Ordem",
  "domain:luck": "Domínio da Sorte",
  "domain:magic": "Domínio da Magia",
  "domain:plant": "Domínio das Plantas",
  "domain:protection": "Domínio da Proteção",
  "domain:strength": "Domínio da Força",
  "domain:sun": "Domínio do Sol",
  "domain:travel": "Domínio da Viagem",
  "domain:trickery": "Domínio da Enganação",
  "domain:war": "Domínio da Guerra",
  "domain:water": "Domínio da Água",
  // Domínios variantes (Complete Divine / Spell Compendium)
  "domain:glory": "Domínio da Glória",
  "domain:inquisition": "Domínio da Inquisição",
  "domain:purification": "Domínio da Purificação",
  "domain:spell": "Domínio do Feitiço (Spell)",
};

export const BODY_SLOT_PT: Record<string, string> = {
  weapon: "Arma",
  armor: "Armadura",
  shield: "Escudo",
  head: "Cabeça",
  eyes: "Olhos / Rosto",
  neck: "Pescoço",
  shoulders: "Ombros",
  body: "Corpo",
  torso: "Torso",
  arms: "Braços / Pulsos",
  hands: "Mãos",
  ring: "Anel",
  waist: "Cintura",
  feet: "Pés",
  slotless: "Sem espaço corporal",
  consumable: "Consumível",
  goods: "Aventura / Bens",
};

export const SUPPORT_LEVEL_PT: Record<string, { label: string; description: string }> = {
  automated: {
    label: "Automático",
    description: "Efeito executado e validado por testes automatizados no motor de regras.",
  },
  partial: {
    label: "Parcial",
    description: "Parte da mecânica executa automaticamente; exceções declaradas na ficha.",
  },
  manual: {
    label: "Mestre",
    description: "Disponível para consulta e resolução manual registrada pelo mestre na mesa.",
  },
  reference: {
    label: "Consulta",
    description: "Verbete completo do SRD 3.5 para consulta; ainda sem automação em combate.",
  },
};

/** Normaliza texto para busca insensível a acentos, pontuação e caixa. */
export function foldSearchText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9+]+/g, " ")
    .trim();
}

/** Remove plural simples em PT/EN por token para melhorar busca sem stemmer pesado. */
export function normalizeSearchTokens(value: string): string[] {
  const folded = foldSearchText(value);
  if (!folded) return [];
  return folded.split(/\s+/).map((token) => {
    if (token.length > 4 && token.endsWith("oes")) return `${token.slice(0, -3)}ao`;
    if (token.length > 4 && token.endsWith("ais")) return `${token.slice(0, -3)}al`;
    if (token.length > 4 && token.endsWith("eis")) return `${token.slice(0, -3)}el`;
    if (token.length > 3 && token.endsWith("s") && !token.endsWith("ss")) return token.slice(0, -1);
    return token;
  });
}

/** Converte pés do SRD 3.5 para metros no padrão adotado pelo jogo (5 ft = 1,5 m). */
export function feetToMetersLabel(feet: number): string {
  const meters = (feet / 5) * 1.5;
  const formatted = Number.isInteger(meters) ? String(meters) : meters.toFixed(1).replace(".", ",");
  return `${formatted} m`;
}

/** Converte libras (lb.) para quilogramas aproximados exibíveis na ficha. */
export function poundsToKgLabel(lb: number): string {
  const kg = Math.round(lb * 0.453592 * 10) / 10;
  return `${String(kg).replace(".", ",")} kg`;
}
