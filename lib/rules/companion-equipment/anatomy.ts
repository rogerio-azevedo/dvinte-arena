import type {
  CompanionEquipmentSlotId,
  CompanionForbiddenSlotId,
  CompanionSlotPolicy,
  CompanionSpeciesAnatomySpec,
} from "./types";

/**
 * Espaços corporais avaliados para companheiros animais.
 * - `armor` (Barda): homologado e ativo na entrega inicial.
 * - `neck` (Pescoço / Coleira): compatível anatomicamente com vertebrados terrestres/alados,
 *   mas bloqueado (fail-closed) na Fatia A/B até contrato dedicado de itens mágicos/coleiras.
 * - Demais espaços humanoides: explicitamente proibidos para animais.
 */
export const COMPANION_SLOT_POLICIES: readonly CompanionSlotPolicy[] = [
  {
    slot: "armor",
    labelPt: "Barda (Armadura de animal)",
    status: "homologated",
    anatomicallyCompatible: true,
    enabledInCurrentSlice: true,
    reasonPt:
      "Homologado pela regra D&D 3.5 de Armaduras para Criaturas Incomuns / Barda (PHB pp. 103, 111), sob medida para tamanho e forma não humanoide da espécie.",
    ruleRefIds: ["phb-unusual-armor", "phb-barding"],
  },
  {
    slot: "neck",
    labelPt: "Pescoço / Coleira",
    status: "planned-not-enabled",
    anatomicallyCompatible: true,
    enabledInCurrentSlice: false,
    reasonPt:
      "Anatomicamente compatível (pescoço/coleira), mas ainda não homologado nesta fatia: bloqueado (fail-closed) até contrato dedicado de coleiras/amuletos e verificação de empilhamento mágico.",
    ruleRefIds: ["dmg-body-slots"],
  },
  {
    slot: "weapon",
    labelPt: "Arma manufaturada",
    status: "forbidden",
    anatomicallyCompatible: false,
    enabledInCurrentSlice: false,
    reasonPt: "Animais lutam apenas com suas armas naturais e não empunham armas humanoides (MM 3.5 p. 308).",
    ruleRefIds: ["mm-animal-proficiency", "dmg-body-slots"],
  },
  {
    slot: "weapon2",
    labelPt: "Arma secundária manufaturada",
    status: "forbidden",
    anatomicallyCompatible: false,
    enabledInCurrentSlice: false,
    reasonPt: "Animais não empunham armas manufaturadas secundárias (MM 3.5 p. 308).",
    ruleRefIds: ["mm-animal-proficiency", "dmg-body-slots"],
  },
  {
    slot: "shield",
    labelPt: "Escudo",
    status: "forbidden",
    anatomicallyCompatible: false,
    enabledInCurrentSlice: false,
    reasonPt: "Companheiros animais não possuem proficiência nem anatomia para empunhar escudos.",
    ruleRefIds: ["mm-animal-proficiency", "dmg-body-slots"],
  },
  {
    slot: "hands",
    labelPt: "Mãos (luvas/manoplas)",
    status: "forbidden",
    anatomicallyCompatible: false,
    enabledInCurrentSlice: false,
    reasonPt: "Vestimenta de mãos humanoides não é extrapolada para companheiros animais.",
    ruleRefIds: ["dmg-body-slots"],
  },
  {
    slot: "ring1",
    labelPt: "Anel 1",
    status: "forbidden",
    anatomicallyCompatible: false,
    enabledInCurrentSlice: false,
    reasonPt: "Espaço de anel humanoide não é homologado para companheiros animais.",
    ruleRefIds: ["dmg-body-slots"],
  },
  {
    slot: "ring2",
    labelPt: "Anel 2",
    status: "forbidden",
    anatomicallyCompatible: false,
    enabledInCurrentSlice: false,
    reasonPt: "Espaço de anel humanoide não é homologado para companheiros animais.",
    ruleRefIds: ["dmg-body-slots"],
  },
  {
    slot: "feet",
    labelPt: "Pés (botas/calçados)",
    status: "forbidden",
    anatomicallyCompatible: false,
    enabledInCurrentSlice: false,
    reasonPt: "Calçados humanoides não são homologados para companheiros animais.",
    ruleRefIds: ["dmg-body-slots"],
  },
  {
    slot: "waist",
    labelPt: "Cintura (cinto)",
    status: "forbidden",
    anatomicallyCompatible: false,
    enabledInCurrentSlice: false,
    reasonPt: "Cintos humanoides não são homologados para companheiros animais.",
    ruleRefIds: ["dmg-body-slots"],
  },
  {
    slot: "shoulders",
    labelPt: "Ombros (manto/capa)",
    status: "forbidden",
    anatomicallyCompatible: false,
    enabledInCurrentSlice: false,
    reasonPt: "Capas/mantos humanoides não são homologados para companheiros animais.",
    ruleRefIds: ["dmg-body-slots"],
  },
  {
    slot: "head",
    labelPt: "Cabeça (elmo/tiara)",
    status: "forbidden",
    anatomicallyCompatible: false,
    enabledInCurrentSlice: false,
    reasonPt: "Elmos/tiaras humanoides não são homologados para companheiros animais.",
    ruleRefIds: ["dmg-body-slots"],
  },
  {
    slot: "eyes",
    labelPt: "Olhos (lentes/óculos)",
    status: "forbidden",
    anatomicallyCompatible: false,
    enabledInCurrentSlice: false,
    reasonPt: "Lentes/óculos humanoides não são homologados para companheiros animais.",
    ruleRefIds: ["dmg-body-slots"],
  },
  {
    slot: "body",
    labelPt: "Corpo (manto/robe)",
    status: "forbidden",
    anatomicallyCompatible: false,
    enabledInCurrentSlice: false,
    reasonPt: "Robes/vestes humanoides não são homologados; use exclusivamente barda no espaço Armadura.",
    ruleRefIds: ["dmg-body-slots"],
  },
  {
    slot: "torso",
    labelPt: "Torso (camisa/colete)",
    status: "forbidden",
    anatomicallyCompatible: false,
    enabledInCurrentSlice: false,
    reasonPt: "Camisas/coletes humanoides não são homologados para companheiros animais.",
    ruleRefIds: ["dmg-body-slots"],
  },
  {
    slot: "arms",
    labelPt: "Braços (braçadeiras)",
    status: "forbidden",
    anatomicallyCompatible: false,
    enabledInCurrentSlice: false,
    reasonPt: "Braçadeiras humanoides não são homologadas para companheiros animais.",
    ruleRefIds: ["dmg-body-slots"],
  },
] as const;

export const HOMOLOGATED_ACTIVE_COMPANION_SLOTS: readonly CompanionEquipmentSlotId[] = [
  "armor",
] as const;

const SLOT_POLICY_BY_ID = new Map<
  CompanionEquipmentSlotId | CompanionForbiddenSlotId,
  CompanionSlotPolicy
>(COMPANION_SLOT_POLICIES.map((policy) => [policy.slot, policy]));

export function getCompanionSlotPolicy(slot: string): CompanionSlotPolicy | undefined {
  return SLOT_POLICY_BY_ID.get(slot as CompanionEquipmentSlotId | CompanionForbiddenSlotId);
}

export function isCompanionSlotEnabled(slot: string): slot is "armor" {
  const policy = getCompanionSlotPolicy(slot);
  return Boolean(policy && policy.enabledInCurrentSlice);
}

/**
 * Registro anatômico homologado de todas as 29 espécies de `ANIMAL_COMPANION_SPECIES`.
 * - Todas as 29 espécies são `nonhumanoid` na tabela de Armaduras para Criaturas Incomuns.
 * - A postura (`biped` vs `quadruped`) define exclusivamente o multiplicador de capacidade de carga (PHB p. 140).
 * - `fleshraker` (Médio, terópode bípede, desl. 50 pés) é a espécie prioritária.
 */
export const COMPANION_SPECIES_ANATOMIES: readonly CompanionSpeciesAnatomySpec[] = [
  // Prioridade — Fleshraker (MM III pp. 40-41)
  {
    speciesId: "fleshraker",
    monsterId: "fleshraker",
    labelPt: "Fleshraker (Dinossauro)",
    size: "medium",
    bodyForm: "nonhumanoid",
    posture: "biped",
    anatomyGroup: "theropod-dinosaur",
    canFly: false,
    allowsBarding: true,
    neckCollarAnatomicallyCompatible: true,
    prioritySpecies: true,
    anatomyNotesPt: [
      "Dinossauro terópode Médio (não humanoide): barda custa 2× o preço base e mantém 1× o peso base.",
      "Locomoção bípede sobre as pernas traseiras (capacidade de carga bípede Média, ×1); garras dianteiras e cauda permanecem livres na barda sob medida.",
      "Sem proficiência inata em armadura: qualquer ACP negativa da barda aplica-se às 2 garras, mordida, cauda, Rasgar (Rake) e testes de FOR/DES (incluindo Iniciativa).",
    ],
  },

  // Nível 1 (ajuste 0)
  {
    speciesId: "wolf",
    monsterId: "wolf",
    labelPt: "Lobo",
    size: "medium",
    bodyForm: "nonhumanoid",
    posture: "quadruped",
    anatomyGroup: "canine",
    canFly: false,
    allowsBarding: true,
    neckCollarAnatomicallyCompatible: true,
    anatomyNotesPt: [
      "Quadrúpede Médio não humanoide: barda custa 2× e pesa 1×; capacidade de carga quadrúpede (×1,5).",
    ],
  },
  {
    speciesId: "dog-riding",
    monsterId: "dog-riding",
    labelPt: "Cão de montaria",
    size: "medium",
    bodyForm: "nonhumanoid",
    posture: "quadruped",
    anatomyGroup: "canine",
    canFly: false,
    allowsBarding: true,
    neckCollarAnatomicallyCompatible: true,
    anatomyNotesPt: [
      "Quadrúpede Médio não humanoide: barda custa 2× e pesa 1×; capacidade de carga quadrúpede (×1,5).",
      "Proficiência em armadura nunca é presumida automaticamente apenas pela espécie; exige talento por DV ou marcação auditada de treinamento de guerra.",
    ],
  },
  {
    speciesId: "eagle",
    monsterId: "eagle",
    labelPt: "Águia",
    size: "small",
    bodyForm: "nonhumanoid",
    posture: "biped",
    anatomyGroup: "avian",
    canFly: true,
    allowsBarding: true,
    neckCollarAnatomicallyCompatible: true,
    anatomyNotesPt: [
      "Ave Pequena não humanoide: barda custa 2× e pesa 1/2×; capacidade de carga bípede Pequena (×3/4).",
      "Criaturas aladas não podem voar usando barda média/pesada ou carregando acima de carga leve (PHB p. 111; MM p. 309).",
    ],
  },
  {
    speciesId: "hawk",
    monsterId: "hawk",
    labelPt: "Falcão",
    size: "tiny",
    bodyForm: "nonhumanoid",
    posture: "biped",
    anatomyGroup: "avian",
    canFly: true,
    allowsBarding: true,
    neckCollarAnatomicallyCompatible: true,
    anatomyNotesPt: [
      "Ave Miúda não humanoide: barda custa 1×, pesa 1/10× e divide o bônus de armadura por 2 (PHB Tabela 7-6 nota 1).",
      "Não pode voar usando barda média/pesada ou carregando acima de carga leve.",
    ],
  },
  {
    speciesId: "owl",
    monsterId: "owl",
    labelPt: "Coruja",
    size: "tiny",
    bodyForm: "nonhumanoid",
    posture: "biped",
    anatomyGroup: "avian",
    canFly: true,
    allowsBarding: true,
    neckCollarAnatomicallyCompatible: true,
    anatomyNotesPt: [
      "Ave Miúda não humanoide: barda custa 1×, pesa 1/10× e divide o bônus de armadura por 2 (PHB Tabela 7-6 nota 1).",
      "Não pode voar usando barda média/pesada ou carregando acima de carga leve.",
    ],
  },
  {
    speciesId: "badger",
    monsterId: "badger",
    labelPt: "Texugo",
    size: "small",
    bodyForm: "nonhumanoid",
    posture: "quadruped",
    anatomyGroup: "mustelid",
    canFly: false,
    allowsBarding: true,
    neckCollarAnatomicallyCompatible: true,
    anatomyNotesPt: [
      "Quadrúpede Pequeno não humanoide: barda custa 2× e pesa 1/2×; capacidade de carga quadrúpede Pequena (×1).",
    ],
  },
  {
    speciesId: "dire-rat",
    monsterId: "dire-rat",
    labelPt: "Rato atroz",
    size: "small",
    bodyForm: "nonhumanoid",
    posture: "quadruped",
    anatomyGroup: "rodent",
    canFly: false,
    allowsBarding: true,
    neckCollarAnatomicallyCompatible: true,
    anatomyNotesPt: [
      "Quadrúpede Pequeno não humanoide: barda custa 2× e pesa 1/2×; capacidade de carga quadrúpede Pequena (×1).",
    ],
  },

  // Nível 4+ (ajuste -3)
  {
    speciesId: "ape",
    monsterId: "ape",
    labelPt: "Símios / Macaco grande",
    size: "large",
    bodyForm: "nonhumanoid",
    posture: "biped",
    anatomyGroup: "primate",
    canFly: false,
    allowsBarding: true,
    neckCollarAnatomicallyCompatible: true,
    anatomyNotesPt: [
      "Primata Grande (Animal, não humanoide): barda custa 4× e pesa 2×; capacidade de carga bípede Grande (×2).",
    ],
  },
  {
    speciesId: "bear-black",
    monsterId: "bear-black",
    labelPt: "Urso negro",
    size: "medium",
    bodyForm: "nonhumanoid",
    posture: "quadruped",
    anatomyGroup: "ursine",
    canFly: false,
    allowsBarding: true,
    neckCollarAnatomicallyCompatible: true,
    anatomyNotesPt: [
      "Quadrúpede Médio não humanoide: barda custa 2× e pesa 1×; capacidade de carga quadrúpede Média (×1,5).",
    ],
  },
  {
    speciesId: "boar",
    monsterId: "boar",
    labelPt: "Javali",
    size: "medium",
    bodyForm: "nonhumanoid",
    posture: "quadruped",
    anatomyGroup: "porcine",
    canFly: false,
    allowsBarding: true,
    neckCollarAnatomicallyCompatible: true,
    anatomyNotesPt: [
      "Quadrúpede Médio não humanoide: barda custa 2× e pesa 1×; capacidade de carga quadrúpede Média (×1,5).",
    ],
  },
  {
    speciesId: "cheetah",
    monsterId: "cheetah",
    labelPt: "Guepardo",
    size: "medium",
    bodyForm: "nonhumanoid",
    posture: "quadruped",
    anatomyGroup: "feline",
    canFly: false,
    allowsBarding: true,
    neckCollarAnatomicallyCompatible: true,
    anatomyNotesPt: [
      "Quadrúpede Médio não humanoide: barda custa 2× e pesa 1×; capacidade de carga quadrúpede Média (×1,5).",
    ],
  },
  {
    speciesId: "crocodile",
    monsterId: "crocodile",
    labelPt: "Crocodilo",
    size: "medium",
    bodyForm: "nonhumanoid",
    posture: "quadruped",
    anatomyGroup: "crocodilian",
    canFly: false,
    allowsBarding: true,
    neckCollarAnatomicallyCompatible: true,
    anatomyNotesPt: [
      "Réptil quadrúpede Médio não humanoide: barda custa 2× e pesa 1×; penalidade dobrada em Natação quando houver ACP.",
    ],
  },
  {
    speciesId: "leopard",
    monsterId: "leopard",
    labelPt: "Leopardo",
    size: "medium",
    bodyForm: "nonhumanoid",
    posture: "quadruped",
    anatomyGroup: "feline",
    canFly: false,
    allowsBarding: true,
    neckCollarAnatomicallyCompatible: true,
    anatomyNotesPt: [
      "Quadrúpede Médio não humanoide: barda custa 2× e pesa 1×; capacidade de carga quadrúpede Média (×1,5).",
    ],
  },
  {
    speciesId: "lizard-monitor",
    monsterId: "lizard-monitor",
    labelPt: "Lagarto-monitor",
    size: "medium",
    bodyForm: "nonhumanoid",
    posture: "quadruped",
    anatomyGroup: "reptilian",
    canFly: false,
    allowsBarding: true,
    neckCollarAnatomicallyCompatible: true,
    anatomyNotesPt: [
      "Réptil quadrúpede Médio não humanoide: barda custa 2× e pesa 1×; capacidade de carga quadrúpede Média (×1,5).",
    ],
  },
  {
    speciesId: "wolverine",
    monsterId: "wolverine",
    labelPt: "Carcaju",
    size: "medium",
    bodyForm: "nonhumanoid",
    posture: "quadruped",
    anatomyGroup: "mustelid",
    canFly: false,
    allowsBarding: true,
    neckCollarAnatomicallyCompatible: true,
    anatomyNotesPt: [
      "Quadrúpede Médio não humanoide: barda custa 2× e pesa 1×; capacidade de carga quadrúpede Média (×1,5).",
    ],
  },

  // Nível 7+ (ajuste -6)
  {
    speciesId: "bear-brown",
    monsterId: "bear-brown",
    labelPt: "Urso pardo",
    size: "large",
    bodyForm: "nonhumanoid",
    posture: "quadruped",
    anatomyGroup: "ursine",
    canFly: false,
    allowsBarding: true,
    neckCollarAnatomicallyCompatible: true,
    anatomyNotesPt: [
      "Quadrúpede Grande não humanoide: barda custa 4× e pesa 2×; capacidade de carga quadrúpede Grande (×3).",
    ],
  },
  {
    speciesId: "deinonychus",
    monsterId: "deinonychus",
    labelPt: "Deinonychus",
    size: "medium",
    bodyForm: "nonhumanoid",
    posture: "biped",
    anatomyGroup: "theropod-dinosaur",
    canFly: false,
    allowsBarding: true,
    neckCollarAnatomicallyCompatible: true,
    anatomyNotesPt: [
      "Dinossauro terópode Médio (não humanoide, errata SRD 3.5): barda custa 2× e pesa 1×; carga bípede Média (×1).",
    ],
  },
  {
    speciesId: "dire-wolf",
    monsterId: "dire-wolf",
    labelPt: "Lobo atroz",
    size: "large",
    bodyForm: "nonhumanoid",
    posture: "quadruped",
    anatomyGroup: "canine",
    canFly: false,
    allowsBarding: true,
    neckCollarAnatomicallyCompatible: true,
    anatomyNotesPt: [
      "Quadrúpede Grande não humanoide: barda custa 4× e pesa 2×; capacidade de carga quadrúpede Grande (×3).",
    ],
  },
  {
    speciesId: "lion",
    monsterId: "lion",
    labelPt: "Leão",
    size: "large",
    bodyForm: "nonhumanoid",
    posture: "quadruped",
    anatomyGroup: "feline",
    canFly: false,
    allowsBarding: true,
    neckCollarAnatomicallyCompatible: true,
    anatomyNotesPt: [
      "Quadrúpede Grande não humanoide: barda custa 4× e pesa 2×; capacidade de carga quadrúpede Grande (×3).",
    ],
  },
  {
    speciesId: "tiger",
    monsterId: "tiger",
    labelPt: "Tigre",
    size: "large",
    bodyForm: "nonhumanoid",
    posture: "quadruped",
    anatomyGroup: "feline",
    canFly: false,
    allowsBarding: true,
    neckCollarAnatomicallyCompatible: true,
    anatomyNotesPt: [
      "Quadrúpede Grande não humanoide: barda custa 4× e pesa 2×; capacidade de carga quadrúpede Grande (×3).",
    ],
  },

  // Nível 10+ (ajuste -9)
  {
    speciesId: "bear-polar",
    monsterId: "bear-polar",
    labelPt: "Urso polar",
    size: "large",
    bodyForm: "nonhumanoid",
    posture: "quadruped",
    anatomyGroup: "ursine",
    canFly: false,
    allowsBarding: true,
    neckCollarAnatomicallyCompatible: true,
    anatomyNotesPt: [
      "Quadrúpede Grande não humanoide: barda custa 4× e pesa 2×; capacidade de carga quadrúpede Grande (×3).",
    ],
  },
  {
    speciesId: "dire-lion",
    monsterId: "dire-lion",
    labelPt: "Leão atroz",
    size: "large",
    bodyForm: "nonhumanoid",
    posture: "quadruped",
    anatomyGroup: "feline",
    canFly: false,
    allowsBarding: true,
    neckCollarAnatomicallyCompatible: true,
    anatomyNotesPt: [
      "Quadrúpede Grande não humanoide: barda custa 4× e pesa 2×; capacidade de carga quadrúpede Grande (×3).",
    ],
  },
  {
    speciesId: "megaraptor",
    monsterId: "megaraptor",
    labelPt: "Megaraptor",
    size: "large",
    bodyForm: "nonhumanoid",
    posture: "biped",
    anatomyGroup: "theropod-dinosaur",
    canFly: false,
    allowsBarding: true,
    neckCollarAnatomicallyCompatible: true,
    anatomyNotesPt: [
      "Dinossauro terópode Grande (errata SRD 3.5): barda custa 4× e pesa 2×; capacidade de carga bípede Grande (×2).",
    ],
  },

  // Nível 13+ (ajuste -12)
  {
    speciesId: "dire-bear",
    monsterId: "dire-bear",
    labelPt: "Urso atroz",
    size: "large",
    bodyForm: "nonhumanoid",
    posture: "quadruped",
    anatomyGroup: "ursine",
    canFly: false,
    allowsBarding: true,
    neckCollarAnatomicallyCompatible: true,
    anatomyNotesPt: [
      "Quadrúpede Grande não humanoide: barda custa 4× e pesa 2×; capacidade de carga quadrúpede Grande (×3).",
    ],
  },
  {
    speciesId: "elephant",
    monsterId: "elephant",
    labelPt: "Elefante",
    size: "huge",
    bodyForm: "nonhumanoid",
    posture: "quadruped",
    anatomyGroup: "pachyderm",
    canFly: false,
    allowsBarding: true,
    neckCollarAnatomicallyCompatible: true,
    anatomyNotesPt: [
      "Quadrúpede Enorme não humanoide: barda custa 8× e pesa 5×; capacidade de carga quadrúpede Enorme (×6).",
    ],
  },

  // Nível 16+ (ajuste -15)
  {
    speciesId: "dire-tiger",
    monsterId: "dire-tiger",
    labelPt: "Tigre atroz",
    size: "large",
    bodyForm: "nonhumanoid",
    posture: "quadruped",
    anatomyGroup: "feline",
    canFly: false,
    allowsBarding: true,
    neckCollarAnatomicallyCompatible: true,
    anatomyNotesPt: [
      "Quadrúpede Grande não humanoide: barda custa 4× e pesa 2×; capacidade de carga quadrúpede Grande (×3).",
    ],
  },
  {
    speciesId: "triceratops",
    monsterId: "triceratops",
    labelPt: "Triceratops",
    size: "huge",
    bodyForm: "nonhumanoid",
    posture: "quadruped",
    anatomyGroup: "ceratopsian-dinosaur",
    canFly: false,
    allowsBarding: true,
    neckCollarAnatomicallyCompatible: true,
    anatomyNotesPt: [
      "Dinossauro quadrúpede Enorme não humanoide: barda custa 8× e pesa 5×; capacidade de carga quadrúpede Enorme (×6).",
    ],
  },
  {
    speciesId: "tyrannosaurus",
    monsterId: "tyrannosaurus",
    labelPt: "Tiranossauro",
    size: "huge",
    bodyForm: "nonhumanoid",
    posture: "biped",
    anatomyGroup: "theropod-dinosaur",
    canFly: false,
    allowsBarding: true,
    neckCollarAnatomicallyCompatible: true,
    anatomyNotesPt: [
      "Dinossauro terópode Enorme não humanoide: barda custa 8× e pesa 5×; capacidade de carga bípede Enorme (×4).",
    ],
  },
] as const;

const ANATOMY_BY_SPECIES_ID = new Map<string, CompanionSpeciesAnatomySpec>(
  COMPANION_SPECIES_ANATOMIES.map((spec) => [spec.speciesId, spec]),
);

export function getCompanionSpeciesAnatomy(
  speciesId: string | null | undefined,
): CompanionSpeciesAnatomySpec | undefined {
  if (!speciesId) return undefined;
  return ANATOMY_BY_SPECIES_ID.get(speciesId.trim().toLowerCase());
}

export function isHomologatedCompanionSpecies(speciesId: string | null | undefined): boolean {
  return Boolean(getCompanionSpeciesAnatomy(speciesId));
}

export function listCompanionSlotPoliciesForSpecies(
  speciesId: string,
): readonly CompanionSlotPolicy[] {
  const anatomy = getCompanionSpeciesAnatomy(speciesId);
  if (!anatomy) return [];
  return COMPANION_SLOT_POLICIES.map((policy) => {
    if (policy.slot === "armor") {
      return {
        ...policy,
        anatomicallyCompatible: anatomy.allowsBarding,
        enabledInCurrentSlice: anatomy.allowsBarding,
      };
    }
    if (policy.slot === "neck") {
      return {
        ...policy,
        anatomicallyCompatible: anatomy.neckCollarAnatomicallyCompatible,
        enabledInCurrentSlice: false,
      };
    }
    return policy;
  });
}
