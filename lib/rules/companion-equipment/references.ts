import { SRD_UPSTREAM_SOURCE } from "@/lib/data/compendium/legal";
import type { CompanionRuleReference } from "./types";

/**
 * Registro auditado de fontes D&D 3.5 locais (SRD 3.5 OGL 1.0a no repositório +
 * referências de seção/página dos livros locais PHB 3.5, DMG 3.5, MM 3.5 e MM III).
 *
 * Política: apenas resumos mecânicos em redação própria e citações de seção/página;
 * nenhum trecho literal de material protegido é copiado.
 */
export const COMPANION_EQUIPMENT_SRD_COMMIT = SRD_UPSTREAM_SOURCE.pinnedCommit;

export const COMPANION_EQUIPMENT_RULE_REFERENCES: readonly CompanionRuleReference[] = [
  {
    id: "phb-unusual-armor",
    topicPt: "Armaduras para criaturas incomuns (tamanho e forma não humanoide)",
    sourcePt:
      "PHB 3.5 Cap. 7 — Tabela 7-6 e quadro 'Armaduras para Criaturas Incomuns' (livro p. 103 / PDF p. 107; EN p. 123); SRD 3.5 equipment.md",
    localArtifactRef: `lib/data/compendium/generated/armors.json (commit ${COMPANION_EQUIPMENT_SRD_COMMIT}) + livros/.index/dnd35.sqlite (phb PDF p. 107)`,
    summaryPt:
      "Multiplicadores para criaturas não humanoides: Miúdo ou menor (custo ×1, peso ×1/10, bônus de armadura dividido por 2), Pequeno (×2 custo, ×1/2 peso), Médio (×2 custo, ×1 peso), Grande (×4 custo, ×2 peso), Enorme (×8 custo, ×5 peso), Imenso (×16 custo, ×8 peso), Colossal (×32 custo, ×12 peso).",
  },
  {
    id: "phb-barding",
    topicPt: "Barda (armadura de montaria/animal): preço, peso, deslocamento, voo e tempo de vestir",
    sourcePt:
      "PHB 3.5 Cap. 7 — 'Armadura de Montaria para Criaturas Médias e Grandes' (livro p. 111 / PDF p. 115; EN p. 131)",
    localArtifactRef: "livros/.index/dnd35.sqlite (phb PDF p. 115)",
    summaryPt:
      "Barda segue qualquer armadura corporal da Tabela 7-6. Criaturas Médias não humanoides pagam 2× o preço base com 1× peso; Grandes pagam 4× o preço base com 2× peso. Bardas médias/pesadas reduzem deslocamento (40→30, 50→35, 60→40 pés), corrida pesada cai para ×3, criaturas aladas não voam de barda média/pesada, e vestir/retirar leva 5× o tempo da Tabela 7-7.",
  },
  {
    id: "dmg-unusual-armor-masterwork",
    topicPt: "Custo de obra-prima e melhorias em armaduras para criaturas incomuns",
    sourcePt:
      "DMG 3.5 Cap. 7 — 'Armaduras para Criaturas Incomuns' (livro p. 217 / PDF p. 221; EN p. 216)",
    localArtifactRef: "livros/.index/dnd35.sqlite (dmg PDF p. 221)",
    summaryPt:
      "O multiplicador de tamanho/forma não humanoide aplica-se ao preço da armadura base; o acréscimo de obra-prima (+150 PO) e custos de materiais/encantamentos equivalentes não são multiplicados pela tabela de criaturas incomuns.",
  },
  {
    id: "srd-special-materials",
    topicPt: "Materiais especiais em bardas (Mithral e Couro de Dragão)",
    sourcePt:
      "SRD 3.5 OGL 1.0a — special-materials.md (Mithral e Dragonhide)",
    localArtifactRef: `lib/data/compendium/generated/materials.json (commit ${COMPANION_EQUIPMENT_SRD_COMMIT})`,
    summaryPt:
      "Mithral aplica-se apenas a armaduras primariamente metálicas (inclui obra-prima; +1.000/+4.000/+9.000 PO leve/média/pesada; metade do peso; +2 DES máx.; −3 penalidade mín. 0; −10% falha arcana; 1 categoria mais leve para movimento/limitações). Couro de Dragão aplica-se a gibão de peles, peitoral, loriga, meia-armadura e completa (não metal; 2× custo obra-prima).",
  },
  {
    id: "mm-animal-proficiency",
    topicPt: "Proficiência de criaturas do tipo Animal e aquisição de talentos por DV",
    sourcePt:
      "MM 3.5 — 'Animal, Tipo' (PDF p. 307–308; EN p. 305–306) e 'Talentos' (PDF p. 303); PHB 3.5 'Companheiro Animal do Druida' (livro p. 31 / PDF p. 33)",
    localArtifactRef: "livros/.index/dnd35.sqlite (mm PDF p. 303, 307–308; phb PDF p. 33)",
    summaryPt:
      "Animais são proficientes apenas com suas armas naturais e não possuem proficiência em armadura, salvo treinamento explícito de guerra ou talentos de Usar Armadura (leve/média/pesada) adquiridos dentro do orçamento de 1 + floor(DV/3) talentos animais, respeitando pré-requisitos.",
  },
  {
    id: "phb-nonproficient-armor",
    topicPt: "Uso de armadura sem proficiência (penalidade em ataques e testes)",
    sourcePt:
      "PHB 3.5 Cap. 7 — 'Usar Armaduras sem o Talento Adequado' (livro p. 104 / PDF p. 108; EN p. 122) e Cap. 5 'Usar Armadura'",
    localArtifactRef: `livros/.index/dnd35.sqlite (phb PDF p. 108) + lib/data/compendium/generated/feats.json (commit ${COMPANION_EQUIPMENT_SRD_COMMIT})`,
    summaryPt:
      "Vestir armadura sem proficiência aplica a penalidade de armadura (ACP) a todas as jogadas de ataque (incluindo ataques naturais) e a todos os testes de habilidade e perícias baseados em Força ou Destreza (incluindo Iniciativa). Se a ACP efetiva for 0 (ex.: couro, couro batido obra-prima, camisão de mithral), a penalidade resultante é 0.",
  },
  {
    id: "phb-carrying-capacity",
    topicPt: "Capacidade de carga (bípedes e quadrúpedes) e reconciliação carga vs armadura",
    sourcePt:
      "PHB 3.5 Cap. 9 — Tabelas 9-1 e 9-2 'Capacidade de Carga' e 'Cargas' (livro p. 139–140 / PDF p. 143–144; EN p. 161–162); MM 3.5 'Vôo' (PDF p. 309)",
    localArtifactRef: "livros/.index/dnd35.sqlite (phb PDF p. 143–144; mm PDF p. 309)",
    summaryPt:
      "Carga leve/média/pesada segue Tabela 9-1 por Força (em lb.) multiplicada por tamanho e postura (bípede vs quadrúpede: Médio ×1 vs ×1,5; Grande ×2 vs ×3; Enorme ×4 vs ×6). Carga média impõe DES máx. +3 / ACP −3 / desl. reduzido; pesada impõe DES máx. +1 / ACP −6 / corrida ×3. Penalidades de armadura e carga não acumulam: usa-se o pior valor de cada categoria. Criaturas aladas não voam acima de carga leve.",
  },
  {
    id: "phb-evasion-armor",
    topicPt: "Evasão e Evasão Aprimorada em armadura",
    sourcePt:
      "PHB 3.5 Cap. 3 — 'Evasão' (PDF p. 41, 46, 52) e 'Companheiro Animal do Druida' (PDF p. 33)",
    localArtifactRef: "livros/.index/dnd35.sqlite (phb PDF p. 33, 41) + lib/rules/checks.ts",
    summaryPt:
      "Evasão e Evasão Aprimorada do companheiro animal funcionam apenas sem armadura ou com armadura leve efetiva (desativam-se em barda média ou pesada efetiva).",
  },
  {
    id: "phb-ac-stacking",
    topicPt: "Acúmulo de bônus de CA (armadura vs armadura natural) e CA de toque/surpresa",
    sourcePt:
      "PHB 3.5 Cap. 7–8; SRD 3.5 rule-bonus-stacking",
    localArtifactRef: `lib/data/compendium/generated/rules.json (rule-bonus-stacking, commit ${COMPANION_EQUIPMENT_SRD_COMMIT})`,
    summaryPt:
      "Bônus de armadura (barda, tipo armor) e bônus de armadura natural (espécie + progressão, tipo natural) possuem tipos distintos e acumulam na CA normal e CA surpresa. Nenhum dos dois entra na CA de toque; o limite de DES máx. limita o bônus positivo de DES aplicado na CA e na CA de toque.",
  },
  {
    id: "mm3-fleshraker",
    topicPt: "Fleshraker (Dinossauro) — espécie prioritária",
    sourcePt:
      "Monster Manual III pp. 40–41 (registrado no projeto em docs/plans/fleshraker-mm3-p0.md e lib/rules/companions.ts)",
    localArtifactRef: "docs/plans/fleshraker-mm3-p0.md + lib/data/srd/monsters.ts + lib/rules/companions.ts",
    summaryPt:
      "Animal Médio não humanoide (terópode bípede, 4 DV base, desl. 50 pés, AN +6, FOR 17, DES 19, CON 15, INT 2; Druida 4+ com ajuste −3). Em Druida 8 / Metamorfo 5 (efetivo 5): 6 DV, FOR 18 (+4), DES 20 (+5), AN +8, BBA +4, 3 talentos por DV, Evasão.",
  },
  {
    id: "dmg-body-slots",
    topicPt: "Espaços corporais e limite conservador de slots animais",
    sourcePt:
      "DMG 3.5 Cap. 7 — 'Espaços de Itens Mágicos no Corpo' (livro p. 214 / PDF p. 218; EN p. 214)",
    localArtifactRef: "livros/.index/dnd35.sqlite (dmg PDF p. 218)",
    summaryPt:
      "Espaços humanoides (armas, escudos, luvas, anéis, botas, mantos, roupas) não são extrapolados automaticamente para animais. No recorte inicial, somente o espaço de armadura (barda) é homologado; o espaço de pescoço (coleira/amuleto) é avaliado anatomicamente mas mantido bloqueado até fatia dedicada.",
  },
] as const;

export function getCompanionRuleReference(id: string): CompanionRuleReference | undefined {
  return COMPANION_EQUIPMENT_RULE_REFERENCES.find((ref) => ref.id === id);
}
