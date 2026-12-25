import { abilityModifier } from "./character";
import { rollD20, type Rng } from "./dice";
import type { BoundVestigePact } from "./types";
import type { ClassFeatureStatus, FeatureSupportStatus } from "./warlock";

export interface VestigePowerDef {
  id: string;
  namePt: string;
  status: FeatureSupportStatus;
  summaryPt: string;
}

export interface VestigeDef {
  id: string;
  namePt: string;
  nameEn: string;
  titlePt: string;
  vestigeLevel: number;
  bindingDc: number;
  sourceRefPt: string;
  support: FeatureSupportStatus;
  /** Requisito especial do ritual (ex.: Naberius exige graduações em perícia de conhecimento/blefar em algumas interpretações ou apenas selo/fala — sem exigir perícia que não existe no livro). */
  requirementNotePt: string;
  signPt: string;
  influencePt: string;
  powers: readonly VestigePowerDef[];
}

/**
 * Catálogo validado de Vestígios (Tome of Magic, pp. 18–56), em texto próprio PT-BR,
 * com suporte honestamente declarado por poder.
 */
export const VESTIGES: readonly VestigeDef[] = [
  {
    id: "naberius",
    namePt: "Naberius",
    nameEn: "Naberius",
    titlePt: "O Cão Sorridente",
    vestigeLevel: 1,
    bindingDc: 15,
    sourceRefPt: "Tome of Magic, pp. 41–42 (sem errata alterando Faster Ability Healing)",
    support: "executable",
    requirementNotePt: "Selo traçado no chão e invocação verbal; vestígio de 1º nível (Pactuante 1+).",
    signPt: "Voz grave e rouca com leve rosnado (resolução narrativa/manual; suprimível no Pactuante 2+).",
    influencePt:
      "Em pacto ruim, impõe necessidade compulsiva de falar, gabar-se e liderar conversas; recusar impõe −1 em jogadas enquanto desrespeitar a influência (resolução manual em mesa).",
    powers: [
      {
        id: "faster-ability-healing",
        namePt: "Recuperação Acelerada de Atributos (Sob)",
        status: "executable",
        summaryPt:
          "Recupera 1 ponto de dano em cada atributo danificado por rodada (no início do turno, nunca antes de pagar o custo) e 1 ponto de dreno de atributo por hora. Não confere imunidade a dano de atributo.",
      },
      {
        id: "silver-tongue",
        namePt: "Língua de Prata (Ext)",
        status: "sheet-only",
        summaryPt:
          "Permite escolher 10 em Diplomacia e Blefar mesmo sob distração/ameaça e realizar Diplomacia apressada em ação padrão sem penalidade de −10.",
      },
      {
        id: "naberius-skills",
        namePt: "Perícias de Naberius (Ext)",
        status: "sheet-only",
        summaryPt:
          "Permite usar sem treinamento um número de perícias treinadas igual ao modificador de Constituição (mínimo 1).",
      },
      {
        id: "disguise-self",
        namePt: "Alterar-se / Disfarce Ilusório (Sob)",
        status: "manual",
        summaryPt: "Disfarce Ilusório à vontade (nível de conjurador = nível efetivo de Pactuante; manual em mesa).",
      },
      {
        id: "persuasive-words",
        namePt: "Palavras Persuasivas (Sob)",
        status: "manual",
        summaryPt: "Comando (1× a cada 5 rodadas, Vontade CD 10 + 1/2 EBL + Car); Sugestão em EBL 14+ (manual em mesa).",
      },
    ],
  },
  {
    id: "amon",
    namePt: "Amon",
    nameEn: "Amon",
    titlePt: "O Vazio Antes do Altar",
    vestigeLevel: 1,
    bindingDc: 15,
    sourceRefPt: "Tome of Magic, pp. 21–22",
    support: "manual",
    requirementNotePt: "Vestígio de 1º nível; não pode ser vinculado simultaneamente com Chupoclops ou Leraje.",
    signPt: "Chifres negros de carneiro (manual).",
    influencePt: "Hostilidade contra clérigos de divindades solares/da ordem (manual).",
    powers: [
      {
        id: "amon-darkvision",
        namePt: "Visão no Escuro 18 m (Sob)",
        status: "sheet-only",
        summaryPt: "Enxerga na escuridão até 18 m (mesmo mágica em alguns efeitos; ficha/mesa).",
      },
      {
        id: "amon-fire-breath",
        namePt: "Sopro de Fogo (Sob)",
        status: "manual",
        summaryPt: "Linha de fogo a cada 5 rodadas (1d6/nível efetivo, Reflexos metade; resolução manual em mesa).",
      },
    ],
  },
  {
    id: "aym",
    namePt: "Aym",
    nameEn: "Aym",
    titlePt: "Rainha da Avareza",
    vestigeLevel: 1,
    bindingDc: 15,
    sourceRefPt: "Tome of Magic, pp. 24–25",
    support: "sheet-only",
    requirementNotePt: "Vestígio de 1º nível.",
    signPt: "Auréola discreta de marcas flamejantes na testa (manual).",
    influencePt: "Cobiça por gemas e objetos valiosos (manual).",
    powers: [
      {
        id: "aym-dwarven-step",
        namePt: "Passo Anão (Ext)",
        status: "sheet-only",
        summaryPt: "Deslocamento não é reduzido por armadura média ou pesada.",
      },
      {
        id: "aym-fire-resistance",
        namePt: "Resistência a Fogo 10 (Sob)",
        status: "sheet-only",
        summaryPt: "Concede Resistência a Fogo 10 enquanto vinculado (ficha/mesa).",
      },
    ],
  },
  {
    id: "leraje",
    namePt: "Leraje",
    nameEn: "Leraje",
    titlePt: "A Flecha Verde",
    vestigeLevel: 1,
    bindingDc: 15,
    sourceRefPt: "Tome of Magic, pp. 38–39",
    support: "sheet-only",
    requirementNotePt: "Vestígio de 1º nível.",
    signPt: "Pele adquire leve palidez esverdeada nas sombras (manual).",
    influencePt: "Tendência à emboscada e desconfiança de aliados (manual).",
    powers: [
      {
        id: "leraje-hide",
        namePt: "Bônus em Esconder-se (+4 competência) (Ext)",
        status: "sheet-only",
        summaryPt: "+4 competência em Esconder-se e Visão na Penumbra (ficha/mesa).",
      },
    ],
  },
  {
    id: "ronove",
    namePt: "Ronove",
    nameEn: "Ronove",
    titlePt: "A Donzela de Ferro",
    vestigeLevel: 1,
    bindingDc: 15,
    sourceRefPt: "Tome of Magic, pp. 46–47",
    support: "manual",
    requirementNotePt: "Vestígio de 1º nível.",
    signPt: "Olhos com reflexo metálico (manual).",
    influencePt: "Desprezo por covardia em combate direto (manual).",
    powers: [
      {
        id: "ronove-far-hand",
        namePt: "Mão Distante / Queda Suave (Sob)",
        status: "manual",
        summaryPt: "Manipulação telecinética leve e Queda Suave contínua (resolução manual em mesa).",
      },
    ],
  },
  {
    id: "dahlver-nar",
    namePt: "Dahlver-Nar",
    nameEn: "Dahlver-Nar",
    titlePt: "O Torturado",
    vestigeLevel: 2,
    bindingDc: 17,
    sourceRefPt: "Tome of Magic, pp. 27–28",
    support: "manual",
    requirementNotePt: "Vestígio de 2º nível (requer Pactuante 3+).",
    signPt: "Pequenos dentes crescem sob a pele da testa (manual).",
    influencePt: "Comportamento errático sob estresse extremo (manual).",
    powers: [
      {
        id: "dahlver-nar-natural-armor",
        namePt: "Armadura Natural (1/2 mod. CON) (Sob)",
        status: "manual",
        summaryPt: "Concede armadura natural igual à metade do modificador de CON e Escudo Próprio (manual).",
      },
    ],
  },
  {
    id: "savnok",
    namePt: "Savnok",
    nameEn: "Savnok",
    titlePt: "O Instigador",
    vestigeLevel: 2,
    bindingDc: 20,
    sourceRefPt: "Tome of Magic, pp. 47–48",
    support: "manual",
    requirementNotePt: "Vestígio de 2º nível (requer Pactuante 3+).",
    signPt: "Ponta de flecha cravada sob a pele (manual).",
    influencePt: "Recusa-se a retirar armadura ou escudo enquanto ativo (manual).",
    powers: [
      {
        id: "savnok-call-armor",
        namePt: "Invocar Armadura (Sob)",
        status: "manual",
        summaryPt: "Invoca armadura pesada mágica sobre o corpo (resolução manual em mesa).",
      },
    ],
  },
];

const VESTIGE_MAP = new Map(VESTIGES.map((v) => [v.id, v]));

export function getVestige(id: string): VestigeDef | null {
  return VESTIGE_MAP.get(id) ?? null;
}

/** Número máximo de vestígios simultâneos (Tome of Magic, Tabela 1-1). */
export function maxBoundVestigesForBinderLevel(ebl: number): number {
  if (ebl <= 0) return 0;
  if (ebl >= 20) return 4;
  if (ebl >= 14) return 3;
  if (ebl >= 8) return 2;
  return 1;
}

/** Nível máximo de vestígio acessível pelo nível efetivo de Pactuante (Tome of Magic, Tabela 1-1). */
export function maxVestigeLevelForBinderLevel(ebl: number): number {
  if (ebl <= 0) return 0;
  if (ebl >= 17) return 8;
  if (ebl >= 15) return 7;
  if (ebl >= 12) return 6;
  if (ebl >= 10) return 5;
  if (ebl >= 7) return 4;
  if (ebl >= 5) return 3;
  if (ebl >= 3) return 2;
  return 1;
}

export function canBindVestige(input: {
  effectiveBinderLevel: number;
  activePacts: readonly BoundVestigePact[];
  vestigeId: string;
}): { ok: true; vestige: VestigeDef } | { ok: false; error: string } {
  if (input.effectiveBinderLevel <= 0) {
    return { ok: false, error: "Personagem não possui níveis de Pactuante (Soul Binding)." };
  }
  const vestige = getVestige(input.vestigeId);
  if (!vestige) {
    return { ok: false, error: `Vestígio desconhecido: "${input.vestigeId}".` };
  }
  const maxLvl = maxVestigeLevelForBinderLevel(input.effectiveBinderLevel);
  if (vestige.vestigeLevel > maxLvl) {
    return {
      ok: false,
      error: `${vestige.namePt} é vestígio de ${vestige.vestigeLevel}º nível; Pactuante nível ${input.effectiveBinderLevel} acessa até ${maxLvl}º nível.`,
    };
  }
  if (input.activePacts.some((p) => p.vestigeId === vestige.id)) {
    return { ok: false, error: `${vestige.namePt} já está vinculado atualmente.` };
  }
  const maxSlots = maxBoundVestigesForBinderLevel(input.effectiveBinderLevel);
  if (input.activePacts.length >= maxSlots) {
    return {
      ok: false,
      error: `Limite de vestígios ativos (${maxSlots}) já atingido para Pactuante nível ${input.effectiveBinderLevel}.`,
    };
  }
  return { ok: true, vestige };
}

/**
 * Resolve o ritual de Pacto de Alma (Tome of Magic, p. 10):
 * teste 1d20 + nível efetivo de Pactuante + mod. Carisma contra a CD do vestígio.
 * Sucesso -> pacto bom; falha -> pacto ruim (ainda vincula por 24h, mas ativa a influência do vestígio).
 */
export function resolveVestigeBindingCheck(input: {
  rng: Rng;
  effectiveBinderLevel: number;
  chaScore: number;
  vestigeId: string;
  activePacts: readonly BoundVestigePact[];
  nowIso?: string;
  suppressSign?: boolean;
}): { ok: true; pact: BoundVestigePact; vestige: VestigeDef } | { ok: false; error: string } {
  const check = canBindVestige({
    effectiveBinderLevel: input.effectiveBinderLevel,
    activePacts: input.activePacts,
    vestigeId: input.vestigeId,
  });
  if (!check.ok) return check;

  const roll = rollD20(input.rng);
  const chaMod = abilityModifier(input.chaScore);
  const total = roll + input.effectiveBinderLevel + chaMod;
  const pactQuality: "good" | "poor" = total >= check.vestige.bindingDc ? "good" : "poor";
  const canSuppressSign = input.effectiveBinderLevel >= 2 && Boolean(input.suppressSign);
  const boundAt = input.nowIso ? new Date(input.nowIso) : null;
  const expiresAtIso =
    boundAt && !Number.isNaN(boundAt.getTime())
      ? new Date(boundAt.getTime() + 24 * 60 * 60 * 1000).toISOString()
      : undefined;

  return {
    ok: true,
    vestige: check.vestige,
    pact: {
      vestigeId: check.vestige.id,
      pactQuality,
      bindingCheckRoll: roll,
      bindingCheckTotal: total,
      bindingDc: check.vestige.bindingDc,
      effectiveBinderLevel: input.effectiveBinderLevel,
      ...(input.nowIso ? { boundAtIso: input.nowIso } : {}),
      ...(expiresAtIso ? { expiresAtIso } : {}),
      signShown: !canSuppressSign,
      influenceActive: pactQuality === "poor",
    },
  };
}

export function hasBoundVestige(
  pacts: readonly BoundVestigePact[] | undefined,
  vestigeId: string,
): boolean {
  return Boolean(pacts?.some((pact) => pact.vestigeId === vestigeId));
}

export function binderUnlockedFeatures(binderLevel: number): ClassFeatureStatus[] {
  if (binderLevel <= 0) return [];
  const maxVestiges = maxBoundVestigesForBinderLevel(binderLevel);
  const maxLvl = maxVestigeLevelForBinderLevel(binderLevel);
  const features: ClassFeatureStatus[] = [
    {
      level: 1,
      id: "soul-binding",
      name: `Pacto de Alma (${maxVestiges} vestígio${maxVestiges > 1 ? "s" : ""}, até ${maxLvl}º nível) (Sob)`,
      status: "executable",
      summaryPt: `Ritual de 1 minuto (d20 + nível efetivo ${binderLevel} + Car vs. CD do vestígio, duração 24h). Naberius possui Recuperação Acelerada de Atributos executável no motor; demais vestígios possuem suporte declarado por poder.`,
    },
  ];
  if (binderLevel >= 2) {
    features.push(
      {
        level: 2,
        id: "pact-augmentation",
        name: "Aumento de Pacto (Sob)",
        status: "sheet-only",
        summaryPt: "Concede benefícios menores adicionais enquanto vinculado a um vestígio.",
      },
      {
        level: 2,
        id: "suppress-sign",
        name: "Suprimir Sinal (Ext)",
        status: "manual",
        summaryPt: "Permite ocultar o sinal físico do vestígio em pactos bons.",
      },
    );
  }
  return features;
}
