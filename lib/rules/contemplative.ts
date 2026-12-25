import type { ClassFeatureStatus } from "./warlock";

export const CONTEMPLATIVE_RITUAL_ID = "contemplative-divine-contact" as const;

export const CONTEMPLATIVE_RITUAL_LABEL_PT =
  "Contato direto com a divindade patrona, servo direto ou ser iluminado reconhecido pelo Mestre" as const;

/**
 * Domínios bônus concedidos pelo Contemplativo (Complete Divine, pp. 30–32):
 * +1 escolha permitida no 1º nível e +1 no 6º nível (nunca cria espaço extra de domínio por domínio).
 */
export function contemplativeBonusDomainSlots(contemplativeLevel: number): number {
  const lvl = Math.max(0, Math.floor(contemplativeLevel));
  return (lvl >= 1 ? 1 : 0) + (lvl >= 6 ? 1 : 0);
}

/** Saúde Divina (1º nível, Ext): imune a todas as doenças, naturais e mágicas (não estende a venenos ou efeitos mentais). */
export function contemplativeHasDivineHealth(contemplativeLevel: number): boolean {
  return Math.floor(contemplativeLevel) >= 1;
}

/** Mente Escorregadia (2º nível, Ext): 1 nova tentativa de resistência 1 rodada depois contra encantamento cujo teste inicial falhou. */
export function contemplativeHasSlipperyMind(contemplativeLevel: number): boolean {
  return Math.floor(contemplativeLevel) >= 2;
}

/** Plenitude Divina (3º nível, Sob): cura própria de até 4 × níveis de Contemplativo por dia, distribuível em usos. */
export function contemplativeDivineWholenessMax(contemplativeLevel: number): number {
  const lvl = Math.max(0, Math.floor(contemplativeLevel));
  return lvl >= 3 ? lvl * 4 : 0;
}

/** Corpo Divino (5º nível, Ext): imunidade a venenos de todos os tipos. */
export function contemplativeHasDivineBody(contemplativeLevel: number): boolean {
  return Math.floor(contemplativeLevel) >= 5;
}

/** Alma Divina (7º nível, Sob): Resistência à Magia igual a 15 + níveis de Contemplativo (não nível total). */
export function contemplativeSpellResistance(contemplativeLevel: number): number {
  const lvl = Math.max(0, Math.floor(contemplativeLevel));
  return lvl >= 7 ? 15 + lvl : 0;
}

/** Corpo Eterno (9º nível, Ext): imune a futuras penalidades de idade e envelhecimento mágico (não retroage penalidades existentes). */
export function contemplativeHasEternalBody(contemplativeLevel: number): boolean {
  return Math.floor(contemplativeLevel) >= 9;
}

/** União Mística (10º nível, Ext): tratado como Extraplanar (Nativo) para efeitos e RD 10/mágico (sem imunidade universal/constructo/morto-vivo). */
export function contemplativeHasMysticUnion(contemplativeLevel: number): boolean {
  return Math.floor(contemplativeLevel) >= 10;
}

export function contemplativeMysticUnionDr(contemplativeLevel: number): number {
  return contemplativeHasMysticUnion(contemplativeLevel) ? 10 : 0;
}

/**
 * Habilidades oficiais do Contemplativo (Complete Divine, pp. 30–32, Tabela 2–6)
 * com status honesto por habilidade (executable / sheet-only / manual).
 */
export function contemplativeUnlockedFeatures(contemplativeLevel: number): ClassFeatureStatus[] {
  const lvl = Math.max(0, Math.floor(contemplativeLevel));
  if (lvl <= 0) return [];

  const features: ClassFeatureStatus[] = [
    {
      level: 1,
      id: "contemplative-bonus-domain-1",
      name: "Domínio Adicional (1º)",
      status: "executable",
      summaryPt:
        "Escolhe um domínio adicional permitido pela divindade/tendência (sem duplicar domínio já possuído); amplia opções sem criar espaço de domínio extra por círculo.",
    },
    {
      level: 1,
      id: "contemplative-divine-health",
      name: "Saúde Divina (Ext)",
      status: "executable",
      summaryPt:
        "Imunidade a todas as doenças, naturais e mágicas (não concede imunidade a venenos ou efeitos mentais).",
    },
  ];

  if (lvl >= 2) {
    features.push({
      level: 2,
      id: "contemplative-slippery-mind",
      name: "Mente Escorregadia (Ext)",
      status: "executable",
      summaryPt:
        "Ao falhar no teste inicial contra magia ou efeito de Encantamento, realiza uma única nova tentativa de resistência 1 rodada depois contra a mesma CD.",
    });
  }

  if (lvl >= 3) {
    const pool = contemplativeDivineWholenessMax(lvl);
    features.push({
      level: 3,
      id: "contemplative-divine-wholeness",
      name: `Plenitude Divina (${pool} PV/dia) (Sob)`,
      status: "executable",
      summaryPt: `Cura apenas os próprios ferimentos em até ${pool} PV por dia (4 × níveis de Contemplativo), distribuíveis em múltiplos usos.`,
    });
  }

  if (lvl >= 5) {
    features.push({
      level: 5,
      id: "contemplative-divine-body",
      name: "Corpo Divino (Ext)",
      status: "executable",
      summaryPt: "Imunidade a venenos de todos os tipos.",
    });
  }

  if (lvl >= 6) {
    features.push({
      level: 6,
      id: "contemplative-bonus-domain-2",
      name: "Domínio Adicional (6º)",
      status: "executable",
      summaryPt:
        "Escolhe um segundo domínio adicional distinto permitido pela divindade/tendência (sem adicionar espaço extra de domínio por círculo).",
    });
  }

  if (lvl >= 7) {
    const sr = contemplativeSpellResistance(lvl);
    features.push({
      level: 7,
      id: "contemplative-divine-soul",
      name: `Alma Divina (RM ${sr}) (Sob)`,
      status: "executable",
      summaryPt: `Concede Resistência à Magia ${sr} (15 + níveis de Contemplativo, não o nível total do personagem).`,
    });
  }

  if (lvl >= 9) {
    features.push({
      level: 9,
      id: "contemplative-eternal-body",
      name: "Corpo Eterno (Ext)",
      status: "sheet-only",
      summaryPt:
        "Não sofre mais penalidades de atributo por envelhecimento nem pode ser envelhecido magicamente; penalidades já sofridas permanecem (arbitrado em mesa).",
    });
  }

  if (lvl >= 10) {
    features.push({
      level: 10,
      id: "contemplative-mystic-union",
      name: "União Mística — Extraplanar (Nativo) e RD 10/mágico (Ext)",
      status: "executable",
      summaryPt:
        "Tratado como Extraplanar (Nativo) para efeitos dependentes de tipo e recebe RD 10/mágico (mantém vulnerabilidades normais a críticos, efeitos mentais não restritos a humanoides e ressurreição como nativo).",
    });
  }

  return features;
}
