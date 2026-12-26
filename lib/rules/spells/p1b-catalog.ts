import type { SpellDef } from "./catalog";

/**
 * Os 14 IDs oficiais do lote P1B (cura em massa, restauração, limpeza de condições,
 * Dissipar Magia Maior e Resistência à Magia) definidos no plano mestre
 * (`docs/plans/automacao-integral-magias-srd35.md` e inventário CSV).
 */
export const P1B_SPELL_IDS = [
  "cure-light-wounds-mass",
  "cure-moderate-wounds-mass",
  "cure-serious-wounds-mass",
  "cure-critical-wounds-mass",
  "heal-mass",
  "restoration-lesser",
  "restoration",
  "restoration-greater",
  "remove-paralysis",
  "remove-blindness-deafness",
  "remove-disease",
  "break-enchantment",
  "dispel-magic-greater",
  "spell-resistance",
] as const;

/**
 * Especificações SRD 3.5 verificadas campo a campo contra o snapshot local fixado
 * (`lib/data/compendium/generated/spells.json`, commit c7f30a0ce11a579f75456746f278a4c75f67b4c1).
 *
 * IMPORTANTE:
 * - `name` corresponde exatamente a `namePt` do compêndio (invariante auditada por `compendium.test.ts`).
 * - `support` permanece honestamente `"reference"` até homologação completa de todas as superfícies.
 * - `restoration` (100 PO pó de diamante) e `restoration-greater` (500 XP) falham fechadas até suporte
 *   ao consumo de componente material/XP obrigatório.
 */
export const P1B_SPELLS: SpellDef[] = [
  {
    id: "cure-light-wounds-mass",
    name: "Cure Light Wounds, Mass",
    level: 5,
    school: "conjuration",
    target: "ally",
    rangeFeet: 25,
    rangeSpec: { kind: "close", baseFeet: 25, perLevelFeet: 5, stepLevels: 2 },
    support: "reference",
    description:
      "Canaliza energia positiva em alcance Curto para curar 1d8 + 1/NC (máx. +25) PV em até 1 criatura/NC (distância máx. 9 m entre quaisquer dois alvos); causa dano em mortos-vivos (RM e Vontade metade) e não afeta construtos.",
    classes: ["cleric"],
    levelsByList: {
      bard: 5,
      cleric: 5,
      druid: 6,
      "domain:healing": 5,
    },
    components: { verbal: true, somatic: true, material: false },
  },
  {
    id: "cure-moderate-wounds-mass",
    name: "Cure Moderate Wounds, Mass",
    level: 6,
    school: "conjuration",
    target: "ally",
    rangeFeet: 25,
    rangeSpec: { kind: "close", baseFeet: 25, perLevelFeet: 5, stepLevels: 2 },
    support: "reference",
    description:
      "Canaliza energia positiva em alcance Curto para curar 2d8 + 1/NC (máx. +30) PV em até 1 criatura/NC (máx. 9 m entre quaisquer dois alvos); causa dano em mortos-vivos (RM e Vontade metade) e não afeta construtos.",
    classes: ["cleric"],
    levelsByList: {
      bard: 6,
      cleric: 6,
      druid: 7,
    },
    components: { verbal: true, somatic: true, material: false },
  },
  {
    id: "cure-serious-wounds-mass",
    name: "Cure Serious Wounds, Mass",
    level: 7,
    school: "conjuration",
    target: "ally",
    rangeFeet: 25,
    rangeSpec: { kind: "close", baseFeet: 25, perLevelFeet: 5, stepLevels: 2 },
    support: "reference",
    description:
      "Canaliza energia positiva em alcance Curto para curar 3d8 + 1/NC (máx. +35) PV em até 1 criatura/NC (máx. 9 m entre quaisquer dois alvos); causa dano em mortos-vivos (RM e Vontade metade) e não afeta construtos.",
    classes: ["cleric"],
    levelsByList: {
      cleric: 7,
      druid: 8,
    },
    components: { verbal: true, somatic: true, material: false },
  },
  {
    id: "cure-critical-wounds-mass",
    name: "Cure Critical Wounds, Mass",
    level: 8,
    school: "conjuration",
    target: "ally",
    rangeFeet: 25,
    rangeSpec: { kind: "close", baseFeet: 25, perLevelFeet: 5, stepLevels: 2 },
    support: "reference",
    description:
      "Canaliza energia positiva em alcance Curto para curar 4d8 + 1/NC (máx. +40) PV em até 1 criatura/NC (máx. 9 m entre quaisquer dois alvos); causa dano em mortos-vivos (RM e Vontade metade) e não afeta construtos.",
    classes: ["cleric"],
    levelsByList: {
      cleric: 8,
      druid: 9,
      "domain:healing": 8,
    },
    components: { verbal: true, somatic: true, material: false },
  },
  {
    id: "heal-mass",
    name: "Heal, Mass",
    level: 9,
    school: "conjuration",
    target: "ally",
    rangeFeet: 25,
    rangeSpec: { kind: "close", baseFeet: 25, perLevelFeet: 5, stepLevels: 2 },
    support: "reference",
    description:
      "Cura 10 PV/NC (máx. 250) em uma ou mais criaturas em alcance Curto (máx. 9 m entre quaisquer duas) e encerra dano de atributo, cegueira, surdez, doença, confusão, pasmo, atordoamento, fadiga, exaustão e veneno; contra mortos-vivos causa dano (RM, Vontade metade, nunca abaixo de 1 PV).",
    classes: ["cleric"],
    levelsByList: {
      cleric: 9,
      "domain:healing": 9,
    },
    components: { verbal: true, somatic: true, material: false },
  },
  {
    id: "restoration-lesser",
    name: "Restauração Menor",
    level: 2,
    school: "conjuration",
    target: "ally",
    rangeFeet: 5,
    rangeSpec: { kind: "touch", baseFeet: 5 },
    castingTimeRounds: 3,
    support: "reference",
    description:
      "3 rodadas (ações completas consecutivas) · Toque: dissipa penalidades mágicas em um atributo OU cura 1d4 de dano temporário em um atributo; remove fadiga e reduz exaustão para fadiga. Não restaura dreno permanente nem níveis negativos.",
    classes: ["cleric"],
    levelsByList: {
      cleric: 2,
      druid: 2,
      paladin: 1,
    },
    components: { verbal: true, somatic: true, material: false },
  },
  {
    id: "restoration",
    name: "Restauração",
    level: 4,
    school: "conjuration",
    target: "ally",
    rangeFeet: 5,
    rangeSpec: { kind: "touch", baseFeet: 5 },
    castingTimeRounds: 3,
    support: "reference",
    description:
      "3 rodadas · Toque · Material obrigatório (100 PO pó de diamante): cura todo dano de atributo, restaura todo dreno permanente de um atributo, dissipa níveis negativos, restaura 1 nível drenado (até 1 dia/NC) e elimina fadiga/exaustão.",
    classes: ["cleric"],
    levelsByList: {
      cleric: 4,
      paladin: 4,
    },
    components: { verbal: true, somatic: true, material: true },
  },
  {
    id: "restoration-greater",
    name: "Restoration, Greater",
    level: 7,
    school: "conjuration",
    target: "ally",
    rangeFeet: 5,
    rangeSpec: { kind: "touch", baseFeet: 5 },
    castingTimeRounds: 100,
    support: "reference",
    description:
      "10 minutos · Toque · Custo obrigatório (500 XP): dissipa todos os níveis negativos e drenos de nível (até 1 semana/NC), penalidades mágicas, dano e dreno de todos os atributos, fadiga, exaustão, confusão e insanidade.",
    classes: ["cleric"],
    levelsByList: {
      cleric: 7,
    },
    components: { verbal: true, somatic: true, material: false },
  },
  {
    id: "remove-paralysis",
    name: "Remove Paralysis",
    level: 2,
    school: "conjuration",
    target: "ally",
    rangeFeet: 25,
    rangeSpec: { kind: "close", baseFeet: 25, perLevelFeet: 5, stepLevels: 2 },
    support: "reference",
    description:
      "Alcance Curto · Até 4 criaturas (máx. 9 m entre quaisquer duas): 1 alvo anula paralisia/lentidão automaticamente; 2 alvos concedem novo TR com +4 resistência; 3–4 alvos concedem novo TR com +2 resistência. Não restaura atributos zerados.",
    classes: ["cleric"],
    levelsByList: {
      cleric: 2,
      paladin: 2,
    },
    components: { verbal: true, somatic: true, material: false },
  },
  {
    id: "remove-blindness-deafness",
    name: "Remove Blindness/Deafness",
    level: 3,
    school: "conjuration",
    target: "ally",
    rangeFeet: 5,
    rangeSpec: { kind: "touch", baseFeet: 5 },
    support: "reference",
    description:
      "Toque: cura cegueira OU surdez (à escolha do conjurador, nunca ambos em uma conjuração), natural ou mágica, inclusive permanente. Não regenera olhos ou ouvidos perdidos.",
    classes: ["cleric"],
    levelsByList: {
      cleric: 3,
      paladin: 3,
    },
    components: { verbal: true, somatic: true, material: false },
  },
  {
    id: "remove-disease",
    name: "Remover Doença",
    level: 3,
    school: "conjuration",
    target: "ally",
    rangeFeet: 5,
    rangeSpec: { kind: "touch", baseFeet: 5 },
    support: "reference",
    description:
      "Toque: cura todas as doenças ativas e elimina parasitas da criatura viva tocada (doenças mágicas especiais podem exigir teste de NC). Instantânea: não impede reinfecção futura nem cura dano de atributo prévio.",
    classes: ["cleric"],
    levelsByList: {
      cleric: 3,
      druid: 3,
      ranger: 3,
    },
    components: { verbal: true, somatic: true, material: false },
  },
  {
    id: "break-enchantment",
    name: "Quebrar Encantamento",
    level: 5,
    school: "abjuration",
    target: "ally",
    rangeFeet: 25,
    rangeSpec: { kind: "close", baseFeet: 25, perLevelFeet: 5, stepLevels: 2 },
    castingTimeRounds: 10,
    support: "reference",
    description:
      "1 minuto (10 rodadas completas) · Alcance Curto · Até 1 criatura/NC (máx. 9 m entre si): teste de NC (1d20 + NC máx. +15 vs CD 11 + NC do efeito, ou CD 25 para item amaldiçoado) para remover encantamentos, transmutações e maldições (efeitos não dissipáveis apenas ≤ 5º círculo). Sem RM.",
    classes: ["wizard", "sorcerer", "cleric"],
    levelsByList: {
      bard: 4,
      cleric: 5,
      "domain:luck": 5,
      paladin: 4,
      sorcerer: 5,
      wizard: 5,
      "domain:spell": 5,
    },
    components: { verbal: true, somatic: true, material: false },
  },
  {
    id: "dispel-magic-greater",
    name: "Dissipar Magia Maior",
    level: 6,
    school: "abjuration",
    target: "enemy",
    rangeFeet: 100,
    rangeSpec: { kind: "medium", baseFeet: 100, perLevelFeet: 10, stepLevels: 1 },
    shape: "burst",
    radiusFeet: 20,
    support: "reference",
    description:
      "Alcance Médio · Dissipação direcionada (1 criatura aliada ou inimiga, todos efeitos) ou em área (explosão 6 m, 1 efeito de maior NC por criatura): 1d20 + NC (máx. +20) vs CD 11 + NC do efeito; também dissipa maldições removíveis por Remover Maldição. Sem RM.",
    classes: ["wizard", "sorcerer", "cleric"],
    levelsByList: {
      bard: 5,
      cleric: 6,
      druid: 6,
      sorcerer: 6,
      wizard: 6,
    },
    components: { verbal: true, somatic: true, material: false },
  },
  {
    id: "spell-resistance",
    name: "Resistência à Magia",
    level: 5,
    school: "abjuration",
    target: "ally",
    rangeFeet: 5,
    rangeSpec: { kind: "touch", baseFeet: 5 },
    support: "reference",
    description:
      "Toque · 1 min/NC: concede Resistência à Magia igual a 12 + NC (não acumula com outra RM, prevalece a maior). Elegível a Estender Magia e pré-buff em exploração; bloqueada para Persistente por alcance Toque.",
    classes: ["cleric"],
    levelsByList: {
      cleric: 5,
      "domain:magic": 5,
      "domain:protection": 5,
    },
    components: { verbal: true, somatic: true, material: false },
  },
];
