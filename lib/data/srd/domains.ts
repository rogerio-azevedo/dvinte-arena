import {
  CLERIC_CORE_DOMAINS,
  RADIANT_BONUS_DOMAINS,
  SPELL_COMPENDIUM_GM_DOMAINS,
  SPELL_DOMAIN_GM_APPROVAL_ID,
} from "@/lib/data/compendium/glossary";
import { KNOWLEDGE_SKILL_IDS } from "./classes";

export type ClericDomainSource = "srd35" | "complete-divine" | "spell-compendium";

export interface ClericDomainDef {
  id: string;
  name: string;
  shortName: string;
  grantedPowerPt: string;
  classSkills?: readonly string[];
  /** Bônus numéricos concedidos diretamente pelo poder do domínio em perícias (ex.: Spell Domain +2 Concentração e Identificar Magia). */
  skillBonuses?: Readonly<Record<string, number>>;
  /** Quando definido, exige aprovação auditada do Mestre (`gmApprovedRituals`) para seleção. */
  requiresGmApprovalId?: string;
  source: ClericDomainSource;
  notePt?: string;
}

export const CLERIC_DOMAINS_CATALOG: readonly ClericDomainDef[] = [
  {
    id: "domain:air",
    name: "Domínio do Ar",
    shortName: "Ar",
    grantedPowerPt:
      "Expulsar ou destruir criaturas de Terra e repreender ou comandar criaturas de Ar (3 + mod. Car/dia).",
    source: "srd35",
  },
  {
    id: "domain:animal",
    name: "Domínio Animal",
    shortName: "Animal",
    grantedPowerPt:
      "Falar com Animais 1×/dia (habilidade similar à magia). Conhecimento (Natureza) torna-se perícia de classe.",
    classSkills: ["knowledge-nature"],
    source: "srd35",
  },
  {
    id: "domain:chaos",
    name: "Domínio do Caos",
    shortName: "Caos",
    grantedPowerPt: "Conjura magias com o descritor [Caos] com +1 no nível de conjurador.",
    source: "srd35",
  },
  {
    id: "domain:death",
    name: "Domínio da Morte",
    shortName: "Morte",
    grantedPowerPt:
      "Toque da Morte 1×/dia: ataque de toque mata uma criatura com menos PV atuais que 1d6/nível de Clérigo.",
    source: "srd35",
  },
  {
    id: "domain:destruction",
    name: "Domínio da Destruição",
    shortName: "Destruição",
    grantedPowerPt:
      "Destruir 1×/dia: +4 em um ataque corpo a corpo e bônus no dano igual ao nível de Clérigo.",
    source: "srd35",
  },
  {
    id: "domain:earth",
    name: "Domínio da Terra",
    shortName: "Terra",
    grantedPowerPt:
      "Expulsar ou destruir criaturas de Ar e repreender ou comandar criaturas de Terra (3 + mod. Car/dia).",
    source: "srd35",
  },
  {
    id: "domain:evil",
    name: "Domínio do Mal",
    shortName: "Mal",
    grantedPowerPt: "Conjura magias com o descritor [Mal] com +1 no nível de conjurador.",
    source: "srd35",
  },
  {
    id: "domain:fire",
    name: "Domínio do Fogo",
    shortName: "Fogo",
    grantedPowerPt:
      "Expulsar ou destruir criaturas de Água e repreender ou comandar criaturas de Fogo (3 + mod. Car/dia).",
    source: "srd35",
  },
  {
    id: "domain:good",
    name: "Domínio do Bem",
    shortName: "Bem",
    grantedPowerPt: "Conjura magias com o descritor [Bem] com +1 no nível de conjurador.",
    source: "srd35",
  },
  {
    id: "domain:healing",
    name: "Domínio da Cura",
    shortName: "Cura",
    grantedPowerPt: "Conjura magias de Conjuração (Cura) com +1 no nível de conjurador.",
    source: "srd35",
  },
  {
    id: "domain:knowledge",
    name: "Domínio do Conhecimento",
    shortName: "Conhecimento",
    grantedPowerPt:
      "Todas as perícias de Conhecimento tornam-se perícias de classe. +1 no nível de conjurador em Adivinhação.",
    classSkills: [...KNOWLEDGE_SKILL_IDS],
    source: "srd35",
  },
  {
    id: "domain:law",
    name: "Domínio da Ordem",
    shortName: "Ordem",
    grantedPowerPt: "Conjura magias com o descritor [Ordem] com +1 no nível de conjurador.",
    source: "srd35",
  },
  {
    id: "domain:luck",
    name: "Domínio da Sorte",
    shortName: "Sorte",
    grantedPowerPt:
      "Boa Fortuna 1×/dia: pode rolar novamente um teste antes de o resultado ser anunciado.",
    source: "srd35",
  },
  {
    id: "domain:magic",
    name: "Domínio da Magia",
    shortName: "Magia",
    grantedPowerPt:
      "Usa pergaminhos, varinhas e itens de gatilho/complementação arcana como um Mago de metade do nível de Clérigo.",
    source: "srd35",
  },
  {
    id: "domain:plant",
    name: "Domínio das Plantas",
    shortName: "Plantas",
    grantedPowerPt:
      "Repreender ou comandar criaturas planta (3 + mod. Car/dia). Conhecimento (Natureza) torna-se perícia de classe.",
    classSkills: ["knowledge-nature"],
    source: "srd35",
  },
  {
    id: "domain:protection",
    name: "Domínio da Proteção",
    shortName: "Proteção",
    grantedPowerPt:
      "Proteção 1×/dia: toque concede bônus de resistência igual ao nível de Clérigo no próximo teste de resistência (até 1 hora).",
    source: "srd35",
  },
  {
    id: "domain:strength",
    name: "Domínio da Força",
    shortName: "Força",
    grantedPowerPt:
      "Feito de Força 1×/dia: ação livre concede bônus de melhoria na Força igual ao nível de Clérigo por 1 rodada.",
    source: "srd35",
  },
  {
    id: "domain:sun",
    name: "Domínio do Sol",
    shortName: "Sol",
    grantedPowerPt:
      "Expulsão Maior 1×/dia: mortos-vivos que seriam expulsos são destruídos em vez de expulsos.",
    notePt: "Pré-requisito de Servo Radiante de Pelor",
    source: "srd35",
  },
  {
    id: "domain:travel",
    name: "Domínio da Viagem",
    shortName: "Viagem",
    grantedPowerPt:
      "Movimentação Livre por 1 rodada/nível de Clérigo por dia. Sobrevivência torna-se perícia de classe.",
    classSkills: ["survival"],
    source: "srd35",
  },
  {
    id: "domain:trickery",
    name: "Domínio da Enganação",
    shortName: "Enganação",
    grantedPowerPt: "Blefar, Disfarce e Esconder-se tornam-se perícias de classe.",
    classSkills: ["bluff", "disguise", "hide"],
    source: "srd35",
  },
  {
    id: "domain:war",
    name: "Domínio da Guerra",
    shortName: "Guerra",
    grantedPowerPt:
      "Proficiência em Arma Marcial (se necessário) e Foco em Arma com a arma predileta da divindade.",
    source: "srd35",
  },
  {
    id: "domain:water",
    name: "Domínio da Água",
    shortName: "Água",
    grantedPowerPt:
      "Expulsar ou destruir criaturas de Fogo e repreender ou comandar criaturas de Água (3 + mod. Car/dia).",
    source: "srd35",
  },
  {
    id: "domain:glory",
    name: "Domínio da Glória",
    shortName: "Glória",
    grantedPowerPt:
      "+2 nos testes de expulsar mortos-vivos e +1d6 no dano de expulsão contra mortos-vivos.",
    notePt: "Domínio bônus de Servo Radiante de Pelor (nv 5)",
    source: "complete-divine",
  },
  {
    id: "domain:purification",
    name: "Domínio da Purificação",
    shortName: "Purificação",
    grantedPowerPt: "Conjura magias de Abjuração com +1 no nível de conjurador.",
    notePt: "Domínio bônus de Servo Radiante de Pelor (nv 5)",
    source: "complete-divine",
  },
  {
    id: "domain:inquisition",
    name: "Domínio da Inquisição",
    shortName: "Inquisição",
    grantedPowerPt: "+4 nos testes de dissipação (Dissipar Magia e efeitos similares).",
    notePt: "Concedido automaticamente por Inquisidor da Igreja (nv 1)",
    source: "complete-divine",
  },
  {
    id: "domain:spell",
    name: "Domínio do Feitiço (Spell)",
    shortName: "Feitiço (Spell)",
    grantedPowerPt:
      "+2 nos testes de Concentração e Identificar Magia (Spellcraft).",
    skillBonuses: { concentration: 2, spellcraft: 2 },
    requiresGmApprovalId: SPELL_DOMAIN_GM_APPROVAL_ID,
    notePt:
      "Suplemento Spell Compendium (p. 280) — requer aprovação do Mestre na campanha",
    source: "spell-compendium",
  },
];

const DOMAIN_BY_ID = new Map<string, ClericDomainDef>(
  CLERIC_DOMAINS_CATALOG.map((dom) => [dom.id, dom]),
);

const CORE_DOMAIN_SET = new Set<string>(CLERIC_CORE_DOMAINS);
const RADIANT_BONUS_SET = new Set<string>(RADIANT_BONUS_DOMAINS);
const GM_SPELL_DOMAIN_SET = new Set<string>(SPELL_COMPENDIUM_GM_DOMAINS);

export function getClericDomain(id: string): ClericDomainDef | undefined {
  return DOMAIN_BY_ID.get(id);
}

export function isCoreClericDomain(id: string): boolean {
  return CORE_DOMAIN_SET.has(id);
}

export function isGmSpellDomain(id: string): boolean {
  return GM_SPELL_DOMAIN_SET.has(id);
}

export function isSelectableClericDomain(
  id: string,
  includeRadiantBonus = false,
  includeGmSpellDomain = false,
): boolean {
  return (
    CORE_DOMAIN_SET.has(id) ||
    (includeRadiantBonus && RADIANT_BONUS_SET.has(id)) ||
    (includeGmSpellDomain && GM_SPELL_DOMAIN_SET.has(id))
  );
}
