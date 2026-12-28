import type {
  P6AuditedSpellId,
  P6BlockedSpecialSpellId,
  P6BlockedSpellSpec,
  P6ExecutableDamageSpellId,
  P6SpellSpec,
} from "./types";
import {
  P6_BLOCKED_SPECIAL_SPELL_IDS,
  P6_EXECUTABLE_DAMAGE_SPELL_IDS,
} from "./types";

const SRD_COMMIT = "c7f30a0ce11a579f75456746f278a4c75f67b4c1" as const;
const SRD_COLLECTION = "Revised System Reference Document v3.5" as const;

/**
 * Especificações SRD 3.5 verificadas campo a campo contra o shard local fixado
 * (`lib/data/compendium/generated/spells.json`, commit `c7f30a0ce11a579f75456746f278a4c75f67b4c1`).
 *
 * Todos os registros preservam `honestCatalogSupport: "reference"` (sem promoção de selo).
 */
export const P6_DAMAGE_SPECS: Readonly<Record<P6ExecutableDamageSpellId, P6SpellSpec>> = {
  "polar-ray": {
    id: "polar-ray",
    family: "direct-ray",
    namePt: "Raio Polar",
    nameEn: "Polar Ray",
    school: "evocation",
    descriptors: ["cold"],
    levelsByList: { sorcerer: 8, wizard: 8 },
    defaultCircle: 8,
    castingTimePt: "1 ação padrão",
    castingTimeRounds: 1,
    rangeSpec: { kind: "close", baseFeet: 25, perLevelFeet: 5, stepLevels: 2 },
    targetingKind: "ray",
    durationKind: "instantaneous",
    components: {
      verbal: true,
      somatic: true,
      material: false,
      focus: true,
      divineFocus: false,
    },
    attackRoll: {
      required: true,
      kind: "ranged-touch",
      allowsCritical: true,
      critRange: 20,
      critMultiplier: 2,
      critScopePt: "Ataque de toque à distância (raio): crítico 20/×2 sobre dano de frio, sujeito a imunidade a críticos e fortificação.",
    },
    save: {
      type: "none",
      effect: "none",
      evasionEligible: false,
      affectsObjects: false,
      textPt: "Nenhum",
    },
    spellResistance: {
      applies: true,
      singleCheckPerTarget: true,
      textPt: "Sim",
    },
    damageProfile: {
      primaryType: "cold",
      ignoresDamageReduction: true,
      formulaSummaryPt: "1d6 de frio por NC",
      capSummaryPt: "máx. 25d6",
    },
    allyPolicy: {
      hitsAlliesInArea: false,
      hitsSelfInArea: false,
      canTargetWillingAlly: true,
      notePt: "Raio de alvo único: atinge qualquer criatura percebida escolhida em alcance e LoS/LoE.",
    },
    honestCatalogSupport: "reference",
    srdSource: {
      collection: SRD_COLLECTION,
      file: "spells/spells-p-r.md",
      anchor: "polar-ray",
      commit: SRD_COMMIT,
    },
  },

  "searing-light": {
    id: "searing-light",
    family: "direct-ray",
    namePt: "Searing Light",
    nameEn: "Searing Light",
    school: "evocation",
    // SRD 3.5 literal: Searing Light NÃO possui descritor [Light] nem [Fire].
    descriptors: [],
    levelsByList: { cleric: 3, "domain:sun": 3, "domain:glory": 3 },
    defaultCircle: 3,
    castingTimePt: "1 ação padrão",
    castingTimeRounds: 1,
    rangeSpec: { kind: "medium", baseFeet: 100, perLevelFeet: 10, stepLevels: 1 },
    targetingKind: "ray",
    durationKind: "instantaneous",
    components: {
      verbal: true,
      somatic: true,
      material: false,
      focus: false,
      divineFocus: false,
    },
    attackRoll: {
      required: true,
      kind: "ranged-touch",
      allowsCritical: true,
      critRange: 20,
      critMultiplier: 2,
      critScopePt: "Ataque de toque à distância (raio): crítico 20/×2 em alvos elegíveis; bloqueado automaticamente em mortos-vivos e constructos via `isImmuneToCriticalHits`.",
    },
    save: {
      type: "none",
      effect: "none",
      evasionEligible: false,
      affectsObjects: true,
      textPt: "Nenhum",
    },
    spellResistance: {
      applies: true,
      singleCheckPerTarget: true,
      textPt: "Sim",
    },
    damageProfile: {
      primaryType: "magic",
      ignoresDamageReduction: true,
      formulaSummaryPt:
        "1d8/2 NC (criatura padrão), 1d6/NC (morto-vivo), 1d8/NC (morto-vivo vulnerável à luz intensa), 1d6/2 NC (constructo); dano de luz sem tipo elemental (não é fogo)",
      capSummaryPt: "máx. 5d8 padrão · 10d6 morto-vivo · 10d8 morto-vivo vulnerável à luz · 5d6 constructo",
    },
    allyPolicy: {
      hitsAlliesInArea: false,
      hitsSelfInArea: false,
      canTargetWillingAlly: true,
      notePt: "Raio de alvo único: pode mirar qualquer criatura percebida em alcance e LoS/LoE.",
    },
    honestCatalogSupport: "reference",
    srdSource: {
      collection: SRD_COLLECTION,
      file: "spells/spells-s.md",
      anchor: "searing-light",
      commit: SRD_COMMIT,
    },
    deferredModesPt: [
      "Alvo objeto inanimado (1d6/2 NC, máx. 5d6) permanece adiado até modelagem autoritativa de PV/dureza de objetos no combate.",
    ],
  },

  shout: {
    id: "shout",
    family: "sonic-cone",
    namePt: "Shout",
    nameEn: "Shout",
    school: "evocation",
    descriptors: ["sonic"],
    levelsByList: { bard: 4, sorcerer: 4, wizard: 4 },
    defaultCircle: 4,
    castingTimePt: "1 ação padrão",
    castingTimeRounds: 1,
    rangeSpec: { kind: "fixed", baseFeet: 30 },
    targetingKind: "cone",
    areaGeometry: {
      shape: "cone",
      lengthFeet: 30,
    },
    durationKind: "instantaneous",
    components: {
      verbal: true,
      somatic: false,
      material: false,
      focus: false,
      divineFocus: false,
    },
    attackRoll: {
      required: false,
      kind: "none",
      allowsCritical: false,
      critScopePt: "Cone sem jogada de ataque: jamais causa acerto crítico.",
    },
    save: {
      type: "fort",
      effect: "partial",
      evasionEligible: false,
      // SRD 3.5: funciona em objetos frágeis/cristalinos -> mortos-vivos e constructos NÃO são imunes ao TR de Fortitude!
      affectsObjects: true,
      textPt: "Fortitude parcial (reduz dano à metade e anula surdez)",
    },
    spellResistance: {
      applies: true,
      singleCheckPerTarget: true,
      textPt: "Sim",
    },
    damageProfile: {
      primaryType: "sonic",
      ignoresDamageReduction: true,
      formulaSummaryPt:
        "5d6 sônico (ou 1d6/NC sônico contra criatura cristalina) + Surdo por 2d6 rodadas (Fortitude reduz dano à metade e anula surdez)",
      capSummaryPt: "5d6 padrão · máx. 15d6 criatura cristalina",
    },
    allyPolicy: {
      hitsAlliesInArea: true,
      hitsSelfInArea: false,
      canTargetWillingAlly: false,
      notePt: "Cone de 30 pés atinge TODAS as criaturas na área, incluindo aliados (exclui o quadrado de origem do conjurador). Bloqueado por Silêncio na origem, no trajeto ou no alvo.",
    },
    honestCatalogSupport: "reference",
    srdSource: {
      collection: SRD_COLLECTION,
      file: "spells/spells-s.md",
      anchor: "shout",
      commit: SRD_COMMIT,
    },
    parserDiscrepancy: {
      shardFieldsMalformed: ["savingThrow.effect"],
      srdAuthoritativeRulePt:
        "O shard `spells.json` gravou `fort/negates`, mas o SRD 3.5 define `Fortitude partial or Reflex negates (object)`: sucesso em Fortitude reduz o dano sônico à metade e anula a surdez de 2d6 rodadas.",
    },
    deferredModesPt: [
      "Objetos frágeis/cristalinos expostos ou empunhados (1d6/NC máx. 15d6; Reflexos anula para objeto segurado) aguardam modelagem de durabilidade de objetos no host (mesma lacuna de `shatter`).",
    ],
  },

  "shout-greater": {
    id: "shout-greater",
    family: "sonic-cone",
    namePt: "Shout, Greater",
    nameEn: "Shout, Greater",
    school: "evocation",
    descriptors: ["sonic"],
    levelsByList: { bard: 6, sorcerer: 8, wizard: 8 },
    defaultCircle: 8,
    castingTimePt: "1 ação padrão",
    castingTimeRounds: 1,
    rangeSpec: { kind: "fixed", baseFeet: 60 },
    targetingKind: "cone",
    areaGeometry: {
      shape: "cone",
      lengthFeet: 60,
    },
    durationKind: "instantaneous",
    components: {
      verbal: true,
      somatic: true,
      material: false,
      focus: true,
      divineFocus: false,
    },
    attackRoll: {
      required: false,
      kind: "none",
      allowsCritical: false,
      critScopePt: "Cone sem jogada de ataque: jamais causa acerto crítico.",
    },
    save: {
      type: "fort",
      effect: "partial",
      evasionEligible: false,
      affectsObjects: true,
      textPt: "Fortitude parcial (anula atordoamento e reduz dano e duração da surdez à metade)",
    },
    spellResistance: {
      applies: true,
      singleCheckPerTarget: true,
      textPt: "Sim",
    },
    damageProfile: {
      primaryType: "sonic",
      ignoresDamageReduction: true,
      formulaSummaryPt:
        "10d6 sônico (ou 1d6/NC sônico contra criatura cristalina) + Atordoado 1 rodada + Surdo 4d6 rodadas (Fortitude anula atordoamento e reduz dano e surdez à metade)",
      capSummaryPt: "10d6 padrão · máx. 20d6 criatura cristalina",
    },
    allyPolicy: {
      hitsAlliesInArea: true,
      hitsSelfInArea: false,
      canTargetWillingAlly: false,
      notePt: "Cone de 60 pés atinge TODAS as criaturas na área, incluindo aliados (exclui quadrado do conjurador). Bloqueado por Silêncio na origem, no trajeto ou no alvo.",
    },
    honestCatalogSupport: "reference",
    srdSource: {
      collection: SRD_COLLECTION,
      file: "spells/spells-s.md",
      anchor: "shout-greater",
      commit: SRD_COMMIT,
    },
    parserDiscrepancy: {
      shardFieldsMalformed: ["savingThrow.effect"],
      srdAuthoritativeRulePt:
        "O shard `spells.json` gravou `fort/negates`, mas o SRD 3.5 define `Fortitude partial or Reflex negates (object)`: sucesso em Fortitude anula apenas o atordoamento e reduz à metade tanto o dano sônico quanto a duração da surdez (4d6 rodadas).",
    },
    deferredModesPt: [
      "Objetos frágeis/cristalinos expostos ou empunhados (1d6/NC máx. 20d6; Reflexos anula para objeto segurado) aguardam modelagem de durabilidade de objetos no host.",
    ],
  },

  sunburst: {
    id: "sunburst",
    family: "radiant-burst",
    namePt: "Explosão Solar",
    nameEn: "Sunburst",
    school: "evocation",
    descriptors: ["light"],
    levelsByList: {
      druid: 8,
      sorcerer: 8,
      wizard: 8,
      "domain:sun": 8,
      "domain:purification": 8,
    },
    defaultCircle: 8,
    castingTimePt: "1 ação padrão",
    castingTimeRounds: 1,
    rangeSpec: { kind: "long", baseFeet: 400, perLevelFeet: 40, stepLevels: 1 },
    targetingKind: "burst",
    areaGeometry: {
      shape: "burst",
      radiusFeet: 80,
    },
    durationKind: "instantaneous",
    components: {
      verbal: true,
      somatic: true,
      material: true,
      focus: false,
      divineFocus: true,
    },
    attackRoll: {
      required: false,
      kind: "none",
      allowsCritical: false,
      critScopePt: "Explosão de área sem jogada de ataque: jamais causa acerto crítico.",
    },
    save: {
      type: "ref",
      effect: "partial",
      evasionEligible: true,
      affectsObjects: false,
      textPt: "Reflexos parcial (reduz dano à metade, anula cegueira permanente e anula destruição de morto-vivo vulnerável à luz)",
    },
    spellResistance: {
      applies: true,
      singleCheckPerTarget: true,
      textPt: "Sim",
    },
    damageProfile: {
      primaryType: "magic",
      ignoresDamageReduction: true,
      formulaSummaryPt:
        "6d6 de luz (dobrado se luz solar for prejudicial/antinatural) ou 1d6/NC contra mortos-vivos, fungos, bolores, limos e gosmas + Cego permanente (não dissipável); destrói morto-vivo vulnerável à luz intensa se falhar em Reflexos; dissipa escuridão < 9º círculo",
      capSummaryPt: "6d6 (×2 luz solar prejudicial) · máx. 25d6 mortos-vivos/limos/fungos",
    },
    allyPolicy: {
      hitsAlliesInArea: true,
      hitsSelfInArea: true,
      canTargetWillingAlly: false,
      notePt: "Explosão de 80 pés de raio atinge TODAS as criaturas na área, incluindo aliados e o próprio conjurador.",
    },
    honestCatalogSupport: "reference",
    srdSource: {
      collection: SRD_COLLECTION,
      file: "spells/spells-s.md",
      anchor: "sunburst",
      commit: SRD_COMMIT,
    },
  },

  "delayed-blast-fireball": {
    id: "delayed-blast-fireball",
    family: "fire-spread",
    namePt: "Bola de Fogo Controlável",
    nameEn: "Delayed Blast Fireball",
    school: "evocation",
    descriptors: ["fire"],
    levelsByList: { sorcerer: 7, wizard: 7 },
    defaultCircle: 7,
    castingTimePt: "1 ação padrão",
    castingTimeRounds: 1,
    rangeSpec: { kind: "long", baseFeet: 400, perLevelFeet: 40, stepLevels: 1 },
    targetingKind: "spread",
    areaGeometry: {
      shape: "spread",
      radiusFeet: 20,
    },
    durationKind: "rounds-immediate-subset",
    components: {
      verbal: true,
      somatic: true,
      material: true,
      focus: false,
      divineFocus: false,
    },
    attackRoll: {
      required: false,
      kind: "none",
      allowsCritical: false,
      critScopePt: "Dispersão de fogo sem jogada de ataque: jamais causa acerto crítico.",
    },
    save: {
      type: "ref",
      effect: "half",
      evasionEligible: true,
      affectsObjects: false,
      textPt: "Reflexos reduz à metade",
    },
    spellResistance: {
      applies: true,
      singleCheckPerTarget: true,
      textPt: "Sim",
    },
    damageProfile: {
      primaryType: "fire",
      ignoresDamageReduction: true,
      formulaSummaryPt: "1d6 de fogo por NC na detonação imediata (`delayRounds = 0`); queima Névoa Obscurecente",
      capSummaryPt: "máx. 20d6",
    },
    allyPolicy: {
      hitsAlliesInArea: true,
      hitsSelfInArea: true,
      canTargetWillingAlly: false,
      notePt: "Dispersão de 20 pés de raio atinge TODAS as criaturas na área, incluindo aliados e o próprio conjurador.",
    },
    honestCatalogSupport: "reference",
    srdSource: {
      collection: SRD_COLLECTION,
      file: "spells/spells-d-e.md",
      anchor: "delayed-blast-fireball",
      commit: SRD_COMMIT,
    },
    deferredModesPt: [
      "Atraso programado de 1 a 5 rodadas (`delayRounds: 1..5`), conta luminosa no mapa, apanhar/arremessar (incremento 10 pés) e 25% de detonação prematura no último turno retornam bloqueio fail-closed (`DELAYED_BEAD_RUNTIME_PENDING`) até existir entidade temporizada no runtime.",
    ],
  },

  "meteor-swarm": {
    id: "meteor-swarm",
    family: "meteor-swarm",
    namePt: "Chuva de Meteoros",
    nameEn: "Meteor Swarm",
    school: "evocation",
    descriptors: ["fire"],
    levelsByList: { sorcerer: 9, wizard: 9 },
    defaultCircle: 9,
    castingTimePt: "1 ação padrão",
    castingTimeRounds: 1,
    rangeSpec: { kind: "long", baseFeet: 400, perLevelFeet: 40, stepLevels: 1 },
    targetingKind: "spread",
    areaGeometry: {
      shape: "multi-sphere-spread",
      radiusFeet: 40,
      sphereCount: 4,
    },
    durationKind: "instantaneous",
    components: {
      verbal: true,
      somatic: true,
      material: false,
      focus: false,
      divineFocus: false,
    },
    attackRoll: {
      required: false,
      kind: "optional-ranged-touch-per-sphere",
      allowsCritical: true,
      critRange: 20,
      critMultiplier: 2,
      critScopePt:
        "Crítico 20/×2 aplica-se EXCLUSIVAMENTE aos 2d6 de contusão do impacto direto por ataque de toque à distância (sujeito a imunidade a críticos/fortificação); os 6d6 de fogo da explosão nunca causam crítico.",
    },
    save: {
      type: "ref",
      effect: "half",
      evasionEligible: true,
      affectsObjects: false,
      textPt: "Nenhum no impacto direto (e no fogo daquela esfera); Reflexos reduz à metade por esfera nos demais casos",
    },
    spellResistance: {
      applies: true,
      singleCheckPerTarget: true,
      textPt: "Sim (1 teste único por alvo para toda a conjuração)",
    },
    damageProfile: {
      primaryType: "fire",
      secondaryType: "bludgeoning",
      ignoresDamageReduction: true,
      formulaSummaryPt:
        "4 esferas: impacto direto opcional por toque à distância (2d6 contusão sem TR + sem Reflexos contra os 6d6 de fogo daquela esfera; erro explode no canto mais próximo) + explosão 40 pés de 6d6 fogo por esfera (TR separado por esfera; resistência a fogo aplica-se por esfera; Proteção contra Energia drena cumulativamente)",
      capSummaryPt: "4 esferas × (2d6 contusão direta + 6d6 fogo de área)",
    },
    allyPolicy: {
      hitsAlliesInArea: true,
      hitsSelfInArea: true,
      canTargetWillingAlly: false,
      notePt: "Cada dispersão de 40 pés atinge TODAS as criaturas no raio, incluindo aliados e o próprio conjurador.",
    },
    honestCatalogSupport: "reference",
    srdSource: {
      collection: SRD_COLLECTION,
      file: "spells/spells-m-o.md",
      anchor: "meteor-swarm",
      commit: SRD_COMMIT,
    },
    parserDiscrepancy: {
      shardFieldsMalformed: ["savingThrow.save", "savingThrow.effect"],
      srdAuthoritativeRulePt:
        "O shard `spells.json` gravou `none/none`, omitindo o `Reflex half` de cada explosão de 40 pés (6d6 fogo) para criaturas não atingidas diretamente pelo ataque de toque da esfera.",
    },
  },

  "horrid-wilting": {
    id: "horrid-wilting",
    family: "multi-target-desiccation",
    namePt: "Murchar Horrendo",
    nameEn: "Horrid Wilting",
    school: "necromancy",
    // SRD 3.5: Necromancia SEM descritor [Death] e SEM energia negativa (evapora umidade corporal).
    descriptors: [],
    levelsByList: { sorcerer: 8, wizard: 8, "domain:water": 8 },
    defaultCircle: 8,
    castingTimePt: "1 ação padrão",
    castingTimeRounds: 1,
    rangeSpec: { kind: "long", baseFeet: 400, perLevelFeet: 40, stepLevels: 1 },
    targetingKind: "multi-target-spread",
    areaGeometry: {
      shape: "spread",
      maxSpreadBetweenTargetsFeet: 60,
    },
    durationKind: "instantaneous",
    components: {
      verbal: true,
      somatic: true,
      material: true,
      focus: false,
      divineFocus: true,
    },
    attackRoll: {
      required: false,
      kind: "none",
      allowsCritical: false,
      critScopePt: "Magia direcionada com TR de Fortitude e sem jogada de ataque: jamais causa crítico.",
    },
    save: {
      type: "fort",
      effect: "half",
      evasionEligible: false,
      affectsObjects: false,
      textPt: "Fortitude reduz à metade",
    },
    spellResistance: {
      applies: true,
      singleCheckPerTarget: true,
      textPt: "Sim",
    },
    damageProfile: {
      primaryType: "magic",
      ignoresDamageReduction: true,
      formulaSummaryPt:
        "1d6/NC de desidratação em criaturas vivas (1d8/NC em elementais da água e plantas); não afeta mortos-vivos nem constructos; Proteção contra a Morte NÃO bloqueia",
      capSummaryPt: "máx. 20d6 padrão · máx. 20d8 elementais da água e plantas",
    },
    allyPolicy: {
      hitsAlliesInArea: false,
      hitsSelfInArea: false,
      canTargetWillingAlly: true,
      notePt: "Seleção explícita de alvos vivos a no máximo 60 pés entre quaisquer dois: o conjurador pode poupar aliados omitindo-os da lista.",
    },
    honestCatalogSupport: "reference",
    srdSource: {
      collection: SRD_COLLECTION,
      file: "spells/spells-h-l.md",
      anchor: "horrid-wilting",
      commit: SRD_COMMIT,
    },
  },

  harm: {
    id: "harm",
    family: "touch-negative-energy",
    namePt: "Doença Plena",
    nameEn: "Harm",
    school: "necromancy",
    descriptors: [],
    levelsByList: { cleric: 6, "domain:destruction": 6 },
    defaultCircle: 6,
    castingTimePt: "1 ação padrão",
    castingTimeRounds: 1,
    rangeSpec: { kind: "touch", baseFeet: 5 },
    targetingKind: "touch",
    durationKind: "instantaneous",
    components: {
      verbal: true,
      somatic: true,
      material: false,
      focus: false,
      divineFocus: false,
    },
    attackRoll: {
      required: true,
      kind: "melee-touch",
      allowsCritical: false,
      critScopePt:
        "Dano fixo (10×NC) com TR de Vontade e piso mínimo de 1 PV: segue convenção DVinte de toque+TR sem multiplicador crítico.",
    },
    save: {
      type: "will",
      effect: "half",
      evasionEligible: false,
      affectsObjects: false,
      textPt: "Vontade reduz à metade",
    },
    spellResistance: {
      applies: true,
      singleCheckPerTarget: true,
      textPt: "Sim",
    },
    damageProfile: {
      primaryType: "magic",
      ignoresDamageReduction: true,
      formulaSummaryPt:
        "Energia negativa: 10×NC em criatura viva (Vontade reduz à metade; JAMAIS reduz PV abaixo de 1); em morto-vivo age como Cura Completa (cura 10×NC, máx. 150, limpa condições e dano de atributo); constructos e Proteção contra a Morte são imunes",
      capSummaryPt: "máx. 150 (NC 15)",
    },
    allyPolicy: {
      hitsAlliesInArea: false,
      hitsSelfInArea: false,
      canTargetWillingAlly: true,
      notePt: "Em morto-vivo aliado voluntário cura como Cura Completa sem ataque de toque nem TR; em aliado vivo exige seleção hostil explícita (jamais cura aliado vivo).",
    },
    honestCatalogSupport: "reference",
    srdSource: {
      collection: SRD_COLLECTION,
      file: "spells/spells-h-l.md",
      anchor: "harm",
      commit: SRD_COMMIT,
    },
  },

  "inflict-minor-wounds": {
    id: "inflict-minor-wounds",
    family: "touch-negative-energy",
    namePt: "Inflict Minor Wounds",
    nameEn: "Inflict Minor Wounds",
    school: "necromancy",
    descriptors: [],
    levelsByList: { cleric: 0 },
    defaultCircle: 0,
    castingTimePt: "1 ação padrão",
    castingTimeRounds: 1,
    rangeSpec: { kind: "touch", baseFeet: 5 },
    targetingKind: "touch",
    durationKind: "instantaneous",
    components: {
      verbal: true,
      somatic: true,
      material: false,
      focus: false,
      divineFocus: false,
    },
    attackRoll: {
      required: true,
      kind: "melee-touch",
      allowsCritical: false,
      critScopePt: "Toque de energia negativa com TR (1 ponto fixo): sem crítico (paridade com Infligir Ferimentos Leves–Críticos no motor).",
    },
    save: {
      type: "will",
      effect: "negates",
      evasionEligible: false,
      affectsObjects: false,
      textPt: "Vontade anula",
    },
    spellResistance: {
      applies: true,
      singleCheckPerTarget: true,
      textPt: "Sim",
    },
    damageProfile: {
      primaryType: "magic",
      ignoresDamageReduction: true,
      formulaSummaryPt:
        "Energia negativa: 1 ponto de dano em criatura viva (Vontade anula); cura 1 PV em morto-vivo; constructos e Proteção contra a Morte são imunes",
      capSummaryPt: "1 ponto fixo",
    },
    allyPolicy: {
      hitsAlliesInArea: false,
      hitsSelfInArea: false,
      canTargetWillingAlly: true,
      notePt: "Em morto-vivo aliado voluntário cura 1 PV sem ataque de toque nem TR; não cura aliado vivo.",
    },
    honestCatalogSupport: "reference",
    srdSource: {
      collection: SRD_COLLECTION,
      file: "spells/spells-h-l.md",
      anchor: "inflict-minor-wounds",
      commit: SRD_COMMIT,
    },
  },

  "freezing-sphere": {
    id: "freezing-sphere",
    family: "cold-burst",
    namePt: "Freezing Sphere",
    nameEn: "Freezing Sphere",
    school: "evocation",
    descriptors: ["cold"],
    levelsByList: { sorcerer: 6, wizard: 6 },
    defaultCircle: 6,
    castingTimePt: "1 ação padrão",
    castingTimeRounds: 1,
    rangeSpec: { kind: "long", baseFeet: 400, perLevelFeet: 40, stepLevels: 1 },
    targetingKind: "burst",
    areaGeometry: {
      shape: "burst",
      radiusFeet: 10,
    },
    durationKind: "instantaneous",
    components: {
      verbal: true,
      somatic: true,
      material: false,
      focus: true,
      divineFocus: false,
    },
    attackRoll: {
      required: false,
      kind: "none",
      allowsCritical: false,
      critScopePt: "Explosão de frio de 10 pés sem jogada de ataque: jamais causa acerto crítico.",
    },
    save: {
      type: "ref",
      effect: "half",
      evasionEligible: true,
      affectsObjects: false,
      textPt: "Reflexos reduz à metade",
    },
    spellResistance: {
      applies: true,
      singleCheckPerTarget: true,
      textPt: "Sim",
    },
    damageProfile: {
      primaryType: "cold",
      ignoresDamageReduction: true,
      formulaSummaryPt: "1d6 de frio/NC em explosão de 10 pés de raio (1d8 de frio/NC contra elementais da água)",
      capSummaryPt: "máx. 15d6 padrão · máx. 15d8 elemental da água",
    },
    allyPolicy: {
      hitsAlliesInArea: true,
      hitsSelfInArea: true,
      canTargetWillingAlly: false,
      notePt: "Explosão de 10 pés de raio atinge TODAS as criaturas na área, incluindo aliados e o próprio conjurador.",
    },
    honestCatalogSupport: "reference",
    srdSource: {
      collection: SRD_COLLECTION,
      file: "spells/spells-f-g.md",
      anchor: "freezing-sphere",
      commit: SRD_COMMIT,
    },
    parserDiscrepancy: {
      shardFieldsMalformed: ["targeting.kind", "targeting.textPt"],
      srdAuthoritativeRulePt:
        "O shard `spells.json` gravou `target: Veja o texto`, mas o disparo imediato de combate é uma explosão de 10 pés de raio em alcance Longo.",
    },
    deferredModesPt: [
      "Modo congelar superfície de água (100 pés²/NC, aprisionamento CD 25 FOR/Arte da Fuga) e modo segurar a carga por 1 rodada/NC retornam bloqueio fail-closed (`FREEZING_SPHERE_MODE_UNSUPPORTED`) até existirem primitivas de água/gelo e carga retida cronometrada.",
    ],
  },

  blight: {
    id: "blight",
    family: "touch-plant-desiccation",
    namePt: "Blight",
    nameEn: "Blight",
    school: "necromancy",
    descriptors: [],
    levelsByList: { druid: 4, sorcerer: 5, wizard: 5 },
    defaultCircle: 4,
    castingTimePt: "1 ação padrão",
    castingTimeRounds: 1,
    rangeSpec: { kind: "touch", baseFeet: 5 },
    targetingKind: "touch",
    durationKind: "instantaneous",
    components: {
      verbal: true,
      somatic: true,
      material: false,
      focus: false,
      divineFocus: true,
    },
    attackRoll: {
      required: true,
      kind: "melee-touch",
      allowsCritical: false,
      critScopePt: "Toque contra criatura do tipo Planta com TR de Fortitude: plantas são imunes a críticos (SRD 3.5).",
    },
    save: {
      type: "fort",
      effect: "half",
      evasionEligible: false,
      affectsObjects: false,
      textPt: "Fortitude reduz à metade",
    },
    spellResistance: {
      applies: true,
      singleCheckPerTarget: true,
      textPt: "Sim",
    },
    damageProfile: {
      primaryType: "magic",
      ignoresDamageReduction: true,
      formulaSummaryPt: "1d6/NC de murchamento em uma criatura do tipo Planta tocada (Fortitude reduz à metade)",
      capSummaryPt: "máx. 15d6",
    },
    allyPolicy: {
      hitsAlliesInArea: false,
      hitsSelfInArea: false,
      canTargetWillingAlly: true,
      notePt: "Alvo único tocado: exige criatura do tipo Planta; rejeita alvos não-planta sem gastar espaço.",
    },
    honestCatalogSupport: "reference",
    srdSource: {
      collection: SRD_COLLECTION,
      file: "spells/spells-a-b.md",
      anchor: "blight",
      commit: SRD_COMMIT,
    },
    parserDiscrepancy: {
      shardFieldsMalformed: ["targeting.textPt"],
      srdAuthoritativeRulePt:
        "O shard `spells.json` gravou `Veja o texto`; o SRD 3.5 especifica alvo único `One plant` em alcance de toque (5 pés).",
    },
    deferredModesPt: [
      "Planta inanimada (não criatura, morre sem TR) permanece adiada até modelagem de vegetação/objetos no mapa.",
    ],
  },
};

/**
 * Especificações explícitas das 5 candidatas ESPECIAIS / BLOQUEADAS em P6-DANO.
 * Registradas em código para auditoria, fail-closed e planejamento da próxima onda.
 */
export const P6_BLOCKED_SPECIAL_SPECS: Readonly<Record<P6BlockedSpecialSpellId, P6BlockedSpellSpec>> = {
  "flame-blade": {
    id: "flame-blade",
    namePt: "Flame Blade",
    nameEn: "Flame Blade",
    school: "evocation",
    descriptors: ["fire"],
    levelsByList: { druid: 2 },
    castingTimePt: "1 ação padrão",
    rangeSpec: { kind: "fixed", baseFeet: 0 },
    durationTextPt: "1 min./level (D)",
    honestCatalogSupport: "reference",
    srdSource: {
      collection: SRD_COLLECTION,
      file: "spells/spells-f-g.md",
      anchor: "flame-blade",
      commit: SRD_COMMIT,
    },
    missingPrimitives: [
      "conjured-spell-weapon-profile (ataques corpo a corpo de toque iterativos em turnos futuros, sem bônus de FOR no dano, 1d8 + floor(NC/2) máx. +10 fogo)",
      "per-hit-spell-resistance-on-weapon-attack (RM verificada a cada golpe da lâmina)",
      "underwater-environment-suppression (não funciona debaixo d'água) e dissipação/desativação voluntária (D)",
    ],
    blockedReasonPt:
      "Flame Blade não causa dano imediato na conjuração: cria uma arma mágica persistente (1 min/NC, D) com ataques de toque corpo a corpo sem FOR, RM por golpe e bloqueio subaquático — primitiva ainda inexistente no motor.",
    srdSummaryPt: "Toque corpo a corpo como cimitarra, 1d8 + 1/2 NC (máx. +10) fogo, sem FOR no dano, RM Sim, 1 min/NC (D), não funciona submersa.",
  },

  "produce-flame": {
    id: "produce-flame",
    namePt: "Produzir Chamas",
    nameEn: "Produce Flame",
    school: "evocation",
    descriptors: ["fire"],
    levelsByList: { druid: 1, "domain:fire": 2 },
    castingTimePt: "1 ação padrão",
    rangeSpec: { kind: "fixed", baseFeet: 0 },
    durationTextPt: "1 min./level (D)",
    honestCatalogSupport: "reference",
    srdSource: {
      collection: SRD_COLLECTION,
      file: "spells/spells-p-r.md",
      anchor: "produce-flame",
      commit: SRD_COMMIT,
    },
    missingPrimitives: [
      "duration-draining-spell-attack-charges (cada ataque corpo a corpo ou arremessado a 120 pés sem penalidade de alcance reduz a duração restante em 1 minuto / 10 rodadas)",
      "coupled-torchlight-and-weapon-lifecycle (fonte de luz 20/40 pés acoplada à duração residual e encerramento quando chega a 0)",
      "per-hit-spell-resistance-on-attack e underwater-environment-suppression",
    ],
    blockedReasonPt:
      "Produzir Chamas cria luz de tocha + ataques recorrentes de toque corpo a corpo/distância (120 pés sem penalidade) de 1d6 + min(5, NC) fogo que drenam 1 minuto da duração a cada ataque — exige primitiva de cargas drenando relógio ainda ausente.",
    srdSummaryPt: "1d6 + 1/NC (máx. +5) fogo, toque corpo a corpo ou arremesso 120 pés sem penalidade, −1 min de duração por ataque, luz de tocha, RM Sim, 1 min/NC (D), não funciona submersa.",
  },

  "fire-storm": {
    id: "fire-storm",
    namePt: "Fire Storm",
    nameEn: "Fire Storm",
    school: "evocation",
    descriptors: ["fire"],
    levelsByList: { cleric: 8, druid: 7, "domain:fire": 7 },
    castingTimePt: "1 rodada completa",
    rangeSpec: { kind: "medium", baseFeet: 100, perLevelFeet: 10, stepLevels: 1 },
    durationTextPt: "Instantânea",
    honestCatalogSupport: "reference",
    srdSource: {
      collection: SRD_COLLECTION,
      file: "spells/spells-f-g.md",
      anchor: "fire-storm",
      commit: SRD_COMMIT,
    },
    missingPrimitives: [
      "shapeable-contiguous-10ft-cubes (geometria e seletor de 2 cubos contíguos de 10 pés por NC — até 40 cubos — com validação de contiguidade 3D e LoE)",
      "full-round-casting-channel-for-damage-spells (tempo de conjuração 1 rodada completa finalizando no início do turno seguinte, com interrupção/concentração)",
      "selective-plant-creature-exclusion-choice (escolha explícita do conjurador de quais criaturas do tipo Planta poupar sem poupar outros aliados)",
    ],
    blockedReasonPt:
      "Fire Storm exige conjuração de 1 rodada completa, área moldável de dois cubos contíguos de 10 pés por NC (S) e exclusão seletiva de criaturas Planta — primitivas de geometria moldável e canalização de dano ainda ausentes.",
    srdSummaryPt: "1 rodada completa, Médio, 2 cubos de 10 pés/NC (S), 1d6/NC fogo (máx. 20d6), Reflexos metade, RM Sim, poupa vegetação natural e plantas escolhidas.",
  },

  sunbeam: {
    id: "sunbeam",
    namePt: "Sunbeam",
    nameEn: "Sunbeam",
    school: "evocation",
    descriptors: ["light"],
    levelsByList: { druid: 7, "domain:sun": 7, "domain:glory": 7 },
    castingTimePt: "1 ação padrão",
    rangeSpec: { kind: "fixed", baseFeet: 60 },
    durationTextPt: "1 round/level or until all beams are exhausted",
    honestCatalogSupport: "reference",
    srdSource: {
      collection: SRD_COLLECTION,
      file: "spells/spells-s.md",
      anchor: "sunbeam",
      commit: SRD_COMMIT,
    },
    missingPrimitives: [
      "multi-turn-recurring-beam-charges (buff persistente com `floor(NC/3)` máx. 6 feixes em turnos futuros via ação padrão sem gastar novo espaço, expirando por relógio ou exaustão de cargas — mesma dependência de `call-lightning` em P3)",
    ],
    blockedReasonPt:
      "Sunbeam concede múltiplos feixes de linha de 60 pés (1 a cada 3 NC, máx. 6) disparados como ação padrão ao longo de 1 rodada/NC — bloqueado pela mesma primitiva de ações recorrentes por carga reservada em P3 (`call-lightning`). A matemática de dano radiante/cegueira/morto-vivo/limo já foi consolidada em `sunburst`.",
    srdSummaryPt: "1 rodada/NC ou até esgotar feixes (1/3 NC, máx. 6); linha de 60 pés: 4d6 luz (×2 luz solar prejudicial) ou 1d6/NC (máx. 20d6) mortos-vivos/limos/fungos + cegueira permanente + destrói morto-vivo vulnerável à luz em falha de Reflexos; RM Sim.",
  },

  "prismatic-spray": {
    id: "prismatic-spray",
    namePt: "Rajada Prismática",
    nameEn: "Prismatic Spray",
    school: "evocation",
    descriptors: [],
    levelsByList: { sorcerer: 7, wizard: 7 },
    castingTimePt: "1 ação padrão",
    rangeSpec: { kind: "fixed", baseFeet: 60 },
    durationTextPt: "Instantânea",
    honestCatalogSupport: "reference",
    srdSource: {
      collection: SRD_COLLECTION,
      file: "spells/spells-p-r.md",
      anchor: "prismatic-spray",
      commit: SRD_COMMIT,
    },
    parserDiscrepancy: {
      shardFieldsMalformed: ["descriptionEn"],
      srdAuthoritativeRulePt:
        "O shard `spells.json` omite a tabela completa de 1d8 dos 7 raios (1: 20 fogo Ref metade; 2: 40 ácido Ref metade; 3: 80 eletricidade Ref metade; 4: veneno morte / 1d6 CON Fort parcial; 5: petrificado Fort anula; 6: insanidade permanente Vontade anula; 7: enviado a outro plano Vontade anula; 8: atingido por dois raios, rolando duas vezes ignorando 8).",
    },
    missingPrimitives: [
      "permanent-insanity-condition (Raio 6 — condição Insanidade permanente inexistente em `Condition`)",
      "planar-banishment-state (Raio 7 — envio a outro plano bloqueado pela mesma ausência de modelo planar documentada em R4)",
      "per-target-d8-branching-multi-ray-orchestration (Raio 8 exige bifurcação recursiva de 2 rolagens de efeito + saves heterogêneos Ref/Fort/Will e morte instantânea por veneno na mesma ação)",
    ],
    blockedReasonPt:
      "Rajada Prismática exige tabela d8 por alvo com Insanidade permanente (Raio 6) e banimento planar (Raio 7), além de orquestração bifurcada de dois raios (resultado 8) — bloqueada pelas lacunas de estado planar (R4) e condição Insanidade.",
    srdSummaryPt: "Cone de 60 pés; <= 8 DV cego automaticamente por 2d4 rodadas; cada criatura rola 1d8 para raio colorido (dano elemental, veneno letal, petrificação, insanidade, banimento planar ou 2 raios); RM Sim.",
  },
};

const P6_EXECUTABLE_SET = new Set<string>(P6_EXECUTABLE_DAMAGE_SPELL_IDS);
const P6_BLOCKED_SET = new Set<string>(P6_BLOCKED_SPECIAL_SPELL_IDS);

const P6_ALIASES: Readonly<Record<string, P6AuditedSpellId>> = {
  "polar-ray": "polar-ray",
  "raio-polar": "polar-ray",
  "searing-light": "searing-light",
  "luz-abrasadora": "searing-light",
  shout: "shout",
  grito: "shout",
  "shout-greater": "shout-greater",
  "greater-shout": "shout-greater",
  "grito-maior": "shout-greater",
  sunburst: "sunburst",
  "explosao-solar": "sunburst",
  "delayed-blast-fireball": "delayed-blast-fireball",
  "bola-de-fogo-controlavel": "delayed-blast-fireball",
  "meteor-swarm": "meteor-swarm",
  "chuva-de-meteoros": "meteor-swarm",
  "horrid-wilting": "horrid-wilting",
  "murchar-horrendo": "horrid-wilting",
  harm: "harm",
  "doenca-plena": "harm",
  "inflict-minor-wounds": "inflict-minor-wounds",
  "infligir-ferimentos-minimos": "inflict-minor-wounds",
  "freezing-sphere": "freezing-sphere",
  "esfera-congelante": "freezing-sphere",
  blight: "blight",
  praga: "blight",
  "flame-blade": "flame-blade",
  "lamina-flamejante": "flame-blade",
  "produce-flame": "produce-flame",
  "produzir-chamas": "produce-flame",
  "fire-storm": "fire-storm",
  "tempestade-de-fogo": "fire-storm",
  sunbeam: "sunbeam",
  "raio-solar": "sunbeam",
  "prismatic-spray": "prismatic-spray",
  "rajada-prismatica": "prismatic-spray",
};

export function canonicalizeP6DamageSpellId(rawId: string): string {
  const norm = rawId
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return P6_ALIASES[norm] ?? norm;
}

export function isP6ExecutableDamageSpellId(id: string): id is P6ExecutableDamageSpellId {
  return P6_EXECUTABLE_SET.has(canonicalizeP6DamageSpellId(id));
}

export function isP6BlockedSpecialSpellId(id: string): id is P6BlockedSpecialSpellId {
  return P6_BLOCKED_SET.has(canonicalizeP6DamageSpellId(id));
}

export function getP6DamageSpec(id: P6ExecutableDamageSpellId): P6SpellSpec {
  return P6_DAMAGE_SPECS[id];
}

export function getP6BlockedSpecialSpec(id: P6BlockedSpecialSpellId): P6BlockedSpellSpec {
  return P6_BLOCKED_SPECIAL_SPECS[id];
}
