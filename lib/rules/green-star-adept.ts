import type { ClassFeatureStatus } from "./warlock";

export interface StarmetalRigorBonuses {
  str: number;
  dex: number;
  naturalArmor: number;
}

/**
 * Rigor de Metal Estelar (Complete Arcane, pp. 41–43):
 * - Nível 1: +1 FOR, −1 DES (mín. 3), +1 Armadura Natural
 * - Nível 4: cumulativo +2 FOR, −1 DES, +2 Armadura Natural
 * - Nível 7: cumulativo +4 FOR, −2 DES, +3 Armadura Natural
 * - Nível 10: cumulativo +6 FOR, −2 DES, +4 Armadura Natural
 * Nunca concede marcos futuros antes do nível correspondente.
 */
export function greenStarAdeptStarmetalRigor(gsaLevel: number): StarmetalRigorBonuses {
  if (gsaLevel <= 0) return { str: 0, dex: 0, naturalArmor: 0 };
  if (gsaLevel >= 10) return { str: 6, dex: -2, naturalArmor: 4 };
  if (gsaLevel >= 7) return { str: 4, dex: -2, naturalArmor: 3 };
  if (gsaLevel >= 4) return { str: 2, dex: -1, naturalArmor: 2 };
  return { str: 1, dex: -1, naturalArmor: 1 };
}

/** RD/adamantina do Adepto da Estrela Verde: 1/adamantina no 1º nível, +1 por nível até 10/adamantina no 10º. */
export function greenStarAdeptAdamantineDr(gsaLevel: number): number {
  if (gsaLevel <= 0) return 0;
  return Math.min(10, Math.floor(gsaLevel));
}

/** Metabolismo Inatural (Complete Arcane, p. 42): +2 (nv 2), +4 (nv 5), +6 (nv 8) em resistências contra veneno, sono, paralisia, atordoamento, doença, morte e necromancia. */
export function greenStarAdeptUnnaturalMetabolismBonus(gsaLevel: number): number {
  if (gsaLevel >= 8) return 6;
  if (gsaLevel >= 5) return 4;
  if (gsaLevel >= 2) return 2;
  return 0;
}

/** Fortificação contra críticos e ataques furtivos: 25% (nv 3), 50% (nv 6), 75% (nv 9), 100% (nv 10 — Construto). */
export function greenStarAdeptFortificationPercent(gsaLevel: number): number {
  if (gsaLevel >= 10) return 100;
  if (gsaLevel >= 9) return 75;
  if (gsaLevel >= 6) return 50;
  if (gsaLevel >= 3) return 25;
  return 0;
}

/** Ataque natural Pancada (Slam) ganho a partir do 2º nível (não disponível no 1º nível). */
export function greenStarAdeptSlamDice(gsaLevel: number, size: "small" | "medium" = "medium"): string | null {
  if (gsaLevel < 2) return null;
  if (gsaLevel >= 10) return size === "small" ? "1d8" : "2d6";
  if (gsaLevel >= 6) return size === "small" ? "1d6" : "1d8";
  return size === "small" ? "1d4" : "1d6";
}

/** Perfeição Esmeralda (10º nível): transição completa para Construto (sem valor de CON; +20 PV bônus para Médio). */
export function greenStarAdeptIsConstruct(gsaLevel: number): boolean {
  return gsaLevel >= 10;
}

/**
 * Avanço de conjuração/invocação do Adepto da Estrela Verde: apenas níveis pares (2, 4, 6, 8, 10).
 * Nível de Conjurador Aprimorado (Improved Caster Level) soma TODOS os níveis de Adepto ao NC arcano,
 * sem duplicar os níveis pares já contabilizados no avanço de tabela.
 */
export function greenStarAdeptEvenAdvancementLevels(gsaLevel: number): number {
  if (gsaLevel <= 0) return 0;
  return Math.floor(Math.min(10, gsaLevel) / 2);
}

/** Bônus ADICIONAL de Nível de Conjurador além dos níveis pares (para evitar contagem dupla). */
export function greenStarAdeptExtraCasterLevelBeyondEven(gsaLevel: number): number {
  const clamped = Math.min(10, Math.max(0, Math.floor(gsaLevel)));
  return clamped - greenStarAdeptEvenAdvancementLevels(clamped);
}

export function greenStarAdeptUnlockedFeatures(gsaLevel: number): ClassFeatureStatus[] {
  if (gsaLevel <= 0) return [];
  const rigor = greenStarAdeptStarmetalRigor(gsaLevel);
  const dr = greenStarAdeptAdamantineDr(gsaLevel);
  const features: ClassFeatureStatus[] = [
    {
      level: 1,
      id: "starmetal-rigor",
      name: `Rigor de Metal Estelar (+${rigor.str} FOR, ${rigor.dex} DES, +${rigor.naturalArmor} Arm. Nat.) (Ext)`,
      status: "executable",
      summaryPt: `Transformação progressiva do corpo em metal estelar verde (mínimo de DES 3; não duplica como item no inventário).`,
    },
    {
      level: 1,
      id: "gsa-dr-adamantine",
      name: `Redução de Dano ${dr}/adamantina (Ext)`,
      status: "executable",
      summaryPt: `Reduz em ${dr} o dano físico de armas que não sejam de adamantina (separada de RD/ferro frio; nunca somada).`,
    },
    {
      level: 1,
      id: "improved-caster-level",
      name: `Nível de Conjurador Aprimorado (+${gsaLevel} NC total) (Ext)`,
      status: "executable",
      summaryPt: `Soma todos os níveis de Adepto ao NC arcano sem duplicar o avanço de conjuração dos níveis pares (interação com invocações de Bruxo sujeita à conferência de errata pelo Mestre).`,
    },
  ];
  const slam = greenStarAdeptSlamDice(gsaLevel);
  if (slam) {
    features.push({
      level: 2,
      id: "gsa-natural-slam",
      name: `Ataque Natural: Pancada (${slam}) (Ext)`,
      status: "sheet-only",
      summaryPt: `Adquire ataque natural de pancada (${slam} para criatura Média).`,
    });
  }
  const metab = greenStarAdeptUnnaturalMetabolismBonus(gsaLevel);
  if (metab > 0) {
    features.push({
      level: 2,
      id: "unnatural-metabolism",
      name: `Metabolismo Inatural (+${metab}) (Ext)`,
      status: "sheet-only",
      summaryPt: `+${metab} em testes de resistência contra veneno, sono, paralisia, atordoamento, doença, efeitos de morte e necromancia.`,
    });
  }
  const fort = greenStarAdeptFortificationPercent(gsaLevel);
  if (fort > 0) {
    features.push({
      level: 3,
      id: "gsa-fortification",
      name: `Fortificação ${fort}% (Ext)`,
      status: "executable",
      summaryPt: `${fort}% de chance de anular dano extra de acertos críticos e ataques furtivos.`,
    });
  }
  if (gsaLevel >= 3) {
    features.push({
      level: 3,
      id: "otherworldly-vision",
      name: "Visão Sobrenatural (Ext)",
      status: "sheet-only",
      summaryPt: "Concede Visão na Penumbra e Visão no Escuro 18 m.",
    });
  }
  if (gsaLevel >= 10) {
    features.push({
      level: 10,
      id: "emerald-perfection",
      name: "Perfeição Esmeralda — Construto (Ext)",
      status: "executable",
      summaryPt:
        "Tipo muda para Construto (perde valor de Constituição — impede Fogo Infernal/Escudo Infernal; +20 PV bônus para Médio; imunidades de construto preservando mente humana; Reparo Rápido).",
    });
  }
  return features;
}
