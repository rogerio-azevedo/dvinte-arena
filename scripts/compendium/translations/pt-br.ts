/**
 * Camada de tradução própria PT-BR derivada do Revised SRD v3.5 (OGL 1.0a).
 * Mantida separada do parser da fonte bruta para revisão em ondas e consistência de glossário.
 */

export interface EntryTranslationPt {
  namePt: string;
  aliases: string[];
  summaryPt: string;
  descriptionPt: string;
  status: "reviewed-pt" | "structured-pt" | "en-fallback";
  wave: number;
  spellExtra?: {
    castingTimePt: string;
    rangeTextPt: string;
    targetingTextPt: string;
    durationTextPt: string;
    savingThrowTextPt: string;
    spellResistanceTextPt: string;
    materialTextPt?: string;
  };
  prerequisitesOtherPt?: string[];
}

export const TRANSLATIONS_PT_BR: Readonly<Record<string, EntryTranslationPt>> = {
  longsword: {
    namePt: "Espada longa",
    aliases: ["espada-longa", "longsword", "long sword", "espada comum"],
    summaryPt: "1d8 de corte, corpo a corpo, crítico 19–20/×2, uma mão.",
    descriptionPt:
      "Arma marcial corpo a corpo de uma mão. Causa 1d8 de dano cortante para portador Médio (1d6 para Pequeno, 2d6 para Grande), com margem de ameaça 19–20 e multiplicador ×2. Pode ser empunhada com as duas mãos para somar 1,5× o bônus de Força no dano (quando positivo).",
    status: "reviewed-pt",
    wave: 1,
  },
  "cloak-resistance-1": {
    namePt: "Manto da Resistência +1",
    aliases: [
      "manto de resistencia +1",
      "manto da resistencia",
      "cloak of resistance +1",
      "cloak of resistance",
    ],
    summaryPt: "+1 de resistência em todos os testes de resistência (Fortitude, Reflexos e Vontade).",
    descriptionPt:
      "Veste mágica usada sobre os ombros que oferece proteção contínua na forma de um bônus de resistência +1 em todos os testes de resistência (Fortitude, Reflexos e Vontade). Por ser um bônus do tipo resistência, não se acumula com outros bônus de resistência — prevalece o maior valor.",
    status: "reviewed-pt",
    wave: 1,
    prerequisitesOtherPt: ["Nível de conjurador do criador igual a pelo menos 3× o bônus do manto"],
  },
  "potion-cure-light": {
    namePt: "Poção de curar ferimentos leves",
    aliases: [
      "pocao de cura leve",
      "pocao de curar ferimentos leves",
      "potion of cure light wounds",
      "cure light wounds potion",
    ],
    summaryPt: "Cura 1d8+1 PV ao ser bebida (uso único).",
    descriptionPt:
      "Frasco contendo 1 dose de líquido mágico que reproduz a magia Curar Ferimentos Leves com nível de conjurador 1º, restaurando 1d8+1 pontos de vida de quem a ingere. Beber uma poção é uma ação padrão que provoca ataques de oportunidade; administrar a uma criatura inconsciente exige uma ação de rodada completa. Criaturas incorpóreas não podem ingerir poções.",
    status: "reviewed-pt",
    wave: 1,
  },
  fireball: {
    namePt: "Bola de Fogo",
    aliases: ["bola de fogo", "fireball", "esfera de fogo"],
    summaryPt: "Explosão de 6 m. 1d6 de fogo por nível (máx. 10d6). Reflexos reduz à metade.",
    descriptionPt:
      "Detonação flamejante que surge a partir de uma pequena esfera luminosa disparada da ponta do dedo do conjurador até o ponto escolhido (alcance Longo: 120 m + 12 m/NC). Ao atingir a distância escolhida ou colidir prematuramente com um obstáculo sólido, explode em uma propagação de 6 m (20 pés) de raio, causando 1d6 de dano de fogo por nível de conjurador (máximo 10d6) a todas as criaturas e objetos desacompanhados na área. Um teste de Reflexos bem-sucedido reduz o dano à metade. Aplica Resistência à Magia, incendeia materiais combustíveis e pode derreter metais de baixo ponto de fusão.",
    status: "reviewed-pt",
    wave: 1,
    spellExtra: {
      castingTimePt: "1 ação padrão",
      rangeTextPt: "Longo (120 m + 12 m/nível)",
      targetingTextPt: "Propagação em raio de 6 m (20 pés)",
      durationTextPt: "Instantânea",
      savingThrowTextPt: "Reflexos reduz à metade",
      spellResistanceTextPt: "Sim",
      materialTextPt: "Uma pequena esfera de guano de morcego e enxofre.",
    },
  },
};
