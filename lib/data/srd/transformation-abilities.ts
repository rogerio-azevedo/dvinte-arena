import { WAR_TROLL_FORM_AUDIT } from "./war-troll";
import {
  effectiveAbilityBreakdown,
  type AbilityBreakdownCombatant,
  type AbilityBreakdownResult,
  type ModifierContribution,
} from "@/lib/rules/ability-breakdown";
import type {
  AbilitySpec,
  AttackProfile,
  Combatant,
  NaturalSlot,
  Size,
  TransformationSourceKind,
} from "@/lib/rules/types";
import type { MonsterDef } from "./monster-def";

/**
 * Classificação normativa D&D 3.5 da origem de uma habilidade de criatura.
 * - `ex-special-attack`: Ataque Especial Extraordinário (Ext) — concedido por Forma Selvagem (Alternate Form) e Metamorfose (Polymorph).
 * - `ex-special-quality`: Qualidade Especial Extraordinária (Ext) — NUNCA concedida por Forma Selvagem animal nem Metamorfose (PHB 3.5 p. 219; MM 3.5 p. 307).
 * - `supernatural`: Habilidade Sobrenatural (Sob) — NUNCA concedida por Forma Selvagem animal nem Metamorfose.
 * - `spell-like`: Habilidade Similar a Magia (SM) — NUNCA concedida por Forma Selvagem animal nem Metamorfose.
 * - `physical-trait`: Traço morfológico físico (ex.: estabilidade quadrúpede PHB p. 154) — não é AbilitySpec de ataque especial.
 */
export type DndAbilityOrigin =
  | "ex-special-attack"
  | "ex-special-quality"
  | "supernatural"
  | "spell-like"
  | "physical-trait";

/**
 * Estado honesto de maturidade de cada habilidade em forma transformada.
 * Fase A jamais promove habilidades sem runtime/UX ponta-a-ponta para `executable-confirmed`.
 */
export type TransformationAbilityRuntimeStatus =
  | "executable-confirmed"
  | "data-supported-pending-phase-b"
  | "pending-source"
  | "excluded-by-rule";

export type HeroAbilityScalingFormula =
  | "none"
  | "fort-hd-con"
  | "poison-fort-hd-con"
  | "str-size-opposed-trip"
  | "bab-str-size-grapple"
  | "rend-str-1.5x"
  | "constrict-str-1.5x"
  | "constrict-str-1x"
  | "constrict-flat"
  | "trample-ref-hd-str"
  | "rake-str-0.5x"
  | "powerful-charge-pending"
  | "pending-source";

export type AbilitySpecEffectKind = AbilitySpec["effect"]["kind"];

export interface AbilitySpecKindPolicy {
  defaultOrigin: DndAbilityOrigin;
  /**
   * Allowlist conservadora da Fase A para Forma Selvagem e Metamorfose:
   * apenas ataques especiais Ext verificados que o motor já consome com segurança
   * e com ataque/CD/dano derivados dos atributos do herói.
   */
  allowInStandardTransformation: boolean;
  /**
   * Em forma `gm-adjudicated`, mantém separação explícita, mas ainda bloqueia
   * qualidades proibidas (regeneração/cura acelerada) e traços morfológicos.
   */
  allowInGmAdjudicated: boolean;
  phaseBNotePt: string;
}

/**
 * Tabela exaustiva de política por `AbilitySpec.effect.kind`.
 * Qualquer `kind` fora desta tabela é negado automaticamente (allowlist fechada).
 */
export const ABILITY_SPEC_KIND_POLICIES: Readonly<Record<AbilitySpecEffectKind, AbilitySpecKindPolicy>> = {
  trip: {
    defaultOrigin: "ex-special-attack",
    allowInStandardTransformation: true,
    allowInGmAdjudicated: true,
    phaseBNotePt:
      "Motor já executa teste oposto pós-acerto com FOR/tamanho do herói (sem BBA); Fase B/P3 adiciona confirmação opcional do dono e explicitação de ausência de contra-derrubada.",
  },
  "improved-grab": {
    defaultOrigin: "ex-special-attack",
    allowInStandardTransformation: true,
    allowInGmAdjudicated: true,
    phaseBNotePt:
      "Motor já executa agarrar pós-acerto com BBA/FOR/tamanho do herói e limite de tamanho; Fase B/P3 adiciona confirmação opcional do dono, escolha de modo membro (-20) na UI e transição para Rasgar.",
  },
  constrict: {
    defaultOrigin: "ex-special-attack",
    allowInStandardTransformation: true,
    allowInGmAdjudicated: true,
    phaseBNotePt:
      "Motor aplica dano ao vencer teste de agarrar; Fase A escala o bônus pela FOR efetiva do herói; Fase B revisa integração com P3 e tooltips.",
  },
  poison: {
    defaultOrigin: "ex-special-attack",
    allowInStandardTransformation: true,
    allowInGmAdjudicated: true,
    phaseBNotePt:
      "Motor aplica dano inicial pós-acerto com CD derivada de DV e CON do herói; Fase B adiciona dano secundário após 1 minuto (10 rodadas) e UI de CD derivada.",
  },
  "leaping-pounce": {
    defaultOrigin:"ex-special-attack",allowInStandardTransformation:true,allowInGmAdjudicated:true,
    phaseBNotePt:"MM III p.40: somente Fleshraker; carga legal + único rake, cadeia trip/grapple/pin ainda manual.",
  },
  pounce: {
    defaultOrigin: "ex-special-attack",
    allowInStandardTransformation: true,
    allowInGmAdjudicated: true,
    phaseBNotePt:
      "Motor já libera ataque total natural exclusivamente em Investida legal para formas SRD confirmadas; Fase B adiciona máquina de estados determinística com Rasgar (Rake), interrupções e UI/tooltip de investida.",
  },
  rend: {
    defaultOrigin: "ex-special-attack",
    allowInStandardTransformation: true,
    allowInGmAdjudicated: true,
    phaseBNotePt:
      "Motor já dispara Dilacerar uma única vez quando ambas as garras acertam o mesmo alvo, com dano escalado pela FOR efetiva do herói; Fase B endurece máquina de estados entre sequências/interrupções e UX.",
  },
  "powerful-charge": {
    defaultOrigin: "ex-special-attack",
    allowInStandardTransformation: false,
    allowInGmAdjudicated: true,
    phaseBNotePt:
      "Somente data-supported na Fase A: requer fórmula de dano escalada pela FOR do herói e validação de investida na Fase B.",
  },
  adhesive: {
    defaultOrigin: "ex-special-attack",
    allowInStandardTransformation: false,
    allowInGmAdjudicated: true,
    phaseBNotePt:
      "Somente data-supported na Fase A: requer revisão da CD derivada e interação com armas presas/solvente na Fase B.",
  },
  trample: {
    defaultOrigin: "ex-special-attack",
    allowInStandardTransformation: false,
    allowInGmAdjudicated: true,
    phaseBNotePt:
      "Somente data-supported na Fase A: habilidade ativa (rodada completa) ainda sem exposição para PJs na ActionBar e sem escala dinâmica de CD/dano no motor.",
  },
  engulf: {
    defaultOrigin: "ex-special-attack",
    allowInStandardTransformation: false,
    allowInGmAdjudicated: true,
    phaseBNotePt:
      "Somente data-supported na Fase A: habilidade ativa (ação padrão) ainda sem exposição para PJs na ActionBar e sem escala dinâmica de CD.",
  },
  web: {
    defaultOrigin: "ex-special-attack",
    allowInStandardTransformation: false,
    allowInGmAdjudicated: true,
    phaseBNotePt:
      "Somente data-supported na Fase A: habilidade ativa à distância ainda sem exposição para PJs na ActionBar e sem escala dinâmica de CD.",
  },
  "save-effect": {
    defaultOrigin: "supernatural",
    allowInStandardTransformation: false,
    allowInGmAdjudicated: true,
    phaseBNotePt:
      "Tipo heterogêneo (pode representar Ext, Sob ou SM conforme criatura): negado por padrão na allowlist conservadora até classificação tipada individual na Fase B.",
  },
  "breath-weapon": {
    defaultOrigin: "supernatural",
    allowInStandardTransformation: false,
    allowInGmAdjudicated: true,
    phaseBNotePt:
      "Sopro de dragões/górgona/lobo invernal/cão infernal é Sobrenatural (negado em Forma Selvagem/Metamorfose). Exceção: Cuspir Ácido do Ankheg é Ext, mas ativo e pendente da Fase B.",
  },
  gaze: {
    defaultOrigin: "supernatural",
    allowInStandardTransformation: false,
    allowInGmAdjudicated: true,
    phaseBNotePt:
      "Ataque visual (ex.: Olhar Petrificante do Basilisco) é Sobrenatural (Sob): sempre negado em Forma Selvagem e Metamorfose.",
  },
  "frightful-presence": {
    defaultOrigin: "supernatural",
    allowInStandardTransformation: false,
    allowInGmAdjudicated: true,
    phaseBNotePt:
      "Desespero da Múmia é Sob (negado); Presença Aterradora de dragão é Ext ativo, pendente de exposição/CD por DV do herói na Fase B.",
  },
  quickness: {
    defaultOrigin: "supernatural",
    allowInStandardTransformation: false,
    allowInGmAdjudicated: false,
    phaseBNotePt:
      "Rapidez do Sufocador (Choker) é Qualidade Especial Sobrenatural (Sob): sempre negada em Metamorfose/Forma Selvagem.",
  },
  regeneration: {
    defaultOrigin: "ex-special-quality",
    allowInStandardTransformation: false,
    allowInGmAdjudicated: false,
    phaseBNotePt:
      "Qualidade Especial Extraordinária (MM 3.5 p. 317): jamais concedida por Forma Selvagem ou Metamorfose.",
  },
  "fast-healing": {
    defaultOrigin: "ex-special-quality",
    allowInStandardTransformation: false,
    allowInGmAdjudicated: false,
    phaseBNotePt:
      "Qualidade Especial Extraordinária (MM 3.5 p. 309): jamais concedida por Forma Selvagem ou Metamorfose (ex.: Cave Troll, Hidra).",
  },
  stability: {
    defaultOrigin: "physical-trait",
    allowInStandardTransformation: false,
    allowInGmAdjudicated: false,
    phaseBNotePt:
      "Traço morfológico de quadrúpedes (+4 vs Derrubar/Encontrão, PHB 3.5 p. 154): tratado via tripStabilityBonus, não como AbilitySpec de ataque especial; snapshot de transformação proposto para Fase B.",
  },
};

/** Allowlist explícita de kinds permitidos em Forma Selvagem e Metamorfose na Fase A. */
export const TRANSFORMATION_ALLOWLISTED_EFFECT_KINDS: ReadonlySet<AbilitySpecEffectKind> = new Set(
  (Object.entries(ABILITY_SPEC_KIND_POLICIES) as Array<[AbilitySpecEffectKind, AbilitySpecKindPolicy]>)
    .filter(([, policy]) => policy.allowInStandardTransformation)
    .map(([kind]) => kind),
);

/**
 * Overrides normativos por `spec.id` quando um mesmo `effect.kind` agrupa habilidades
 * de origens D&D 3.5 distintas (ex.: Ankheg Cuspir Ácido é Ext; Sopro de Dragão é Sob).
 */
export const SPEC_ORIGIN_OVERRIDES: Readonly<Record<string, DndAbilityOrigin>> = {
  "ankheg-spit-acid": "ex-special-attack",
  "red-adult-frightful-presence": "ex-special-attack",
  "mummy-despair": "supernatural",
  "cube-paralysis": "ex-special-attack",
  "ghoul-paralysis": "ex-special-attack",
  "war-troll-dazing-blow": "ex-special-attack",
};

/**
 * Specs `save-effect` extraordinários explicitamente verificados e liberados para
 * Metamorfose (com CD recalculada no gatilho por DV + atributo efetivo e P3 interativo).
 */
export const ALLOWLISTED_EX_SAVE_EFFECT_SPEC_IDS: ReadonlySet<string> = new Set([
  "war-troll-dazing-blow",
]);

/**
 * Specs cuja regra individual depende de confirmação de livro ausente em `livros/` (ex.: MM III)
 * e que não devem ser promovidos ou ativados automaticamente além do que já está confirmado.
 */
export const PENDING_SOURCE_BLOCKED_SPEC_IDS: ReadonlySet<string> = new Set([
  "cave-troll-dazing-blow",
  "cave-troll-rend",
  "cave-troll-pounce",
  "cave-troll-rake",
]);

export type ClassifiedAbilitySpecDenyReason =
  | "unknown-kind"
  | "pending-source"
  | "excluded-ex-quality"
  | "excluded-supernatural"
  | "excluded-spell-like"
  | "physical-trait-not-spec"
  | "data-supported-pending-phase-b";

export interface ClassifiedAbilitySpec {
  known: boolean;
  origin: DndAbilityOrigin | "unknown";
  allowed: boolean;
  denyReason?: ClassifiedAbilitySpecDenyReason;
  notePt: string;
}

/**
 * Classifica um `AbilitySpec` segundo a origem D&D 3.5 e a allowlist conservadora da Fase A.
 * Nunca amplia automaticamente um `kind` desconhecido.
 */
export function classifyMonsterAbilitySpec(
  spec: AbilitySpec,
  sourceKind: TransformationSourceKind,
): ClassifiedAbilitySpec {
  const kind = spec.effect?.kind as string | undefined;
  if (!kind || !Object.prototype.hasOwnProperty.call(ABILITY_SPEC_KIND_POLICIES, kind)) {
    return {
      known: false,
      origin: "unknown",
      allowed: false,
      denyReason: "unknown-kind",
      notePt: `Tipo de habilidade "${String(kind)}" não pertence à allowlist tipada de transformação.`,
    };
  }

  if (PENDING_SOURCE_BLOCKED_SPEC_IDS.has(spec.id)) {
    return {
      known: true,
      origin: "ex-special-attack",
      allowed: false,
      denyReason: "pending-source",
      notePt: `Habilidade "${spec.id}" está bloqueada como pendente de fonte primária.`,
    };
  }

  const typedKind = kind as AbilitySpecEffectKind;
  const policy = ABILITY_SPEC_KIND_POLICIES[typedKind];
  const origin = SPEC_ORIGIN_OVERRIDES[spec.id] ?? policy.defaultOrigin;

  if (origin === "ex-special-quality") {
    return {
      known: true,
      origin,
      allowed: false,
      denyReason: "excluded-ex-quality",
      notePt: policy.phaseBNotePt,
    };
  }
  if (origin === "physical-trait") {
    return {
      known: true,
      origin,
      allowed: false,
      denyReason: "physical-trait-not-spec",
      notePt: policy.phaseBNotePt,
    };
  }

  if (sourceKind === "gm-adjudicated") {
    const allowed = policy.allowInGmAdjudicated;
    return {
      known: true,
      origin,
      allowed,
      ...(!allowed
        ? {
            denyReason:
              origin === "supernatural"
                ? "excluded-supernatural"
                : origin === "spell-like"
                  ? "excluded-spell-like"
                  : "data-supported-pending-phase-b",
          }
        : {}),
      notePt: policy.phaseBNotePt,
    };
  }

  if (origin === "supernatural") {
    return {
      known: true,
      origin,
      allowed: false,
      denyReason: "excluded-supernatural",
      notePt: policy.phaseBNotePt,
    };
  }
  if (origin === "spell-like") {
    return {
      known: true,
      origin,
      allowed: false,
      denyReason: "excluded-spell-like",
      notePt: policy.phaseBNotePt,
    };
  }

  if (!policy.allowInStandardTransformation && !ALLOWLISTED_EX_SAVE_EFFECT_SPEC_IDS.has(spec.id)) {
    return {
      known: true,
      origin,
      allowed: false,
      denyReason: "data-supported-pending-phase-b",
      notePt: policy.phaseBNotePt,
    };
  }

  return {
    known: true,
    origin,
    allowed: true,
    notePt: policy.phaseBNotePt,
  };
}

// ==================== NORMALIZAÇÃO CANÔNICA DE IDs & MATEMÁTICA DO HERÓI ====================

const NATURAL_SLUG_NORMALIZATION: ReadonlyArray<[RegExp, string]> = [
  [/^foreclaws?$/, "foreclaw"],
  [/^claws?$/, "claw"],
  [/^talons?$/, "talon"],
  [/^tentacle-rakes?$/, "tentacle-rake"],
  [/^tentacles?$/, "tentacle"],
  [/^tendrils?$/, "tendril"],
  [/^hoof$|^hooves$/, "hoof"],
  [/^stamps?$/, "stamp"],
  [/^pincers?$/, "pincer"],
  [/^wings?$/, "wing"],
  [/^arms?$/, "arm"],
  [/^forelimbs?$/, "forelimb"],
  [/^tail-blades?$/, "tail-blade"],
  [/^tail(?:-slap)?$/, "tail"],
  [/^slams?$/, "slam"],
  [/^bites?$/, "bite"],
  [/^gores?$/, "gore"],
  [/^horns?$/, "horn"],
  [/^tusks?$/, "tusk"],
  [/^stings?$/, "sting"],
  [/^mandibles?$/, "mandible"],
  [/^beaks?$/, "beak"],
  [/^pseudopods?$/, "pseudopod"],
  [/^vines?$/, "vine"],
  [/^quills?$/, "quill"],
  [/^spikes?$/, "spike"],
  [/^head-?butt$/, "head-butt"],
  [/^coil-?whips?$/, "coil-whip"],
  [/^antennae(?:-touch)?$/, "antennae"],
  [/^snakes?$/, "snakes"],
];

export type SrdAttackOrigin = "natural" | "manufactured" | "non-natural-ranged" | "unknown";

/**
 * Palavras-chave que identificam armas manufaturadas, arremessáveis ou equipamentos
 * no texto `fullAttackText` / `attacks` do SRD 3.5 (jamais devem virar `kind: "natural"`).
 */
const MANUFACTURED_WEAPON_NAME_PATTERN =
  /\b(?:greatclub|club|greatsword|longsword|short\s+sword|bastard\s+sword|sword|swords|rapier|falchion|scimitar|dagger|daggers|kukri|greataxe|battleaxe|waraxe|throwing\s+axe|handaxe|axe|axes|glaive|halberd|guisarme|ranseur|longspear|shortspear|spear|trident|lance|quarterstaff|staff|morningstar|morningstars|mace|flail|warhammer|hammer|pick|javelin|javelins|rock|rocks|sling|shortbow|longbow|crossbow|bow|dart|shuriken|net|bola|sap|sickle|scythe|spiked\s+chain|gauntlet|shield|whip|espada|machado|adaga|clava|bord[aã]o|lan[cç]a|arco|besta|azagaia|martelo|ma[cç]a|mangual|picareta|foice|tridente|rapiera|cimitarra|chicote)\b/i;

/**
 * Allowlist positiva de armas naturais anatômicas legítimas do SRD 3.5 (inglês e PT-BR).
 * Somente segmentos corpo a corpo que não sejam armas manufaturadas e casem com esta lista
 * podem ser derivados como ataques naturais de uma forma transformada.
 */
const LEGITIMATE_NATURAL_ATTACK_PATTERN =
  /^(?:bite|bites|claw|claws|foreclaw|foreclaws|talon|talons|slam|slams|gore|horn|horns|tusk|tusks|sting|stings|tentacle|tentacles|tentacle[- ]rakes?|tendril|tendrils|vine|vines|pseudopod|pseudopods|arm|arms|forelimb|forelimbs|hoof|hooves|stamp|stamps|wing|wings|buffet|tail|tail[- ]slap|tail[- ]blades?|tail[- ]sweep|pincer|pincers|mandible|mandibles|beak|quill|quills|spike|spikes|head[- ]?butt|ram|snout|tongue|snakes|antennae(?:\s+touch)?|coil[- ]whips?|mordida|garra|garras|garra\s+dianteira|garras\s+dianteiras|garra\s+dos\s+p[eé]s|garras\s+dos\s+p[eé]s|pancada|chifrada|chifre|presa|cauda|l[aâ]minas?\s+da\s+cauda|ferr[aã]o|casco|pisotear|asa|tent[aá]culo|pin[cç]a|bico|mand[ií]bula|cabe[cç]ada|serpentes|gavinha|espinho|ar[ií]ete|pseud[oó]pode|vinha|membro\s+dianteiro|antenas|l[ií]ngua|chicote\s+corporal)(?:\s+(?:esquerda|direita|left|right|#?\d+))?$/i;

/**
 * Classifica um nome de ataque oriundo do SRD / ficha de monstro em:
 * - `"natural"`: arma natural anatômica legítima (ex.: `2 slams`, `claws`, `bite`, `gore`, `2 hooves`, `snakes`).
 * - `"manufactured"`: arma manufaturada/mágica/obra-prima (ex.: `Greatclub`, `+2 frost greataxe`, `Longsword`, `Dagger`).
 * - `"non-natural-ranged"`: ataque à distância / arremesso (ex.: `rock ranged`, `javelin ranged`, `6 spikes ranged`).
 * - `"unknown"`: placeholder genérico (`Attack`, `Unarmed strike`) ou toque especial sem dado de arma natural.
 */
export function classifySrdAttackOrigin(
  rawName: string,
  attackMode: "melee" | "ranged" | "touch" | "ranged-touch" = "melee",
): SrdAttackOrigin {
  if (attackMode === "ranged" || attackMode === "ranged-touch") {
    return "non-natural-ranged";
  }
  const clean = rawName
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
  if (!clean || clean === "attack" || clean === "ataque" || /^unarmed(?:\s+strike)?$/.test(clean)) {
    return "unknown";
  }
  // Armas mágicas/obra-prima (ex.: "+1 greatclub", "+2 bastard sword", "masterwork longbow") são sempre manufaturadas.
  if (/^[+-]\d+\b|\bmasterwork\b|\bobra[- ]prima\b/i.test(clean)) {
    return "manufactured";
  }
  // Exceção anatômica SRD: "coil whip" (Ha-Naga) é ataque natural de cauda/corpo, não chicote manufaturado.
  if (/^coil\s+whips?$|^chicote\s+corporal$/i.test(clean)) {
    return "natural";
  }
  if (MANUFACTURED_WEAPON_NAME_PATTERN.test(clean)) {
    return "manufactured";
  }
  if (LEGITIMATE_NATURAL_ATTACK_PATTERN.test(clean)) {
    return "natural";
  }
  return "unknown";
}

/** Retorna verdadeiro somente para nomes de ataques naturais anatômicos legítimos (jamais armas manufaturadas). */
export function isLegitimateNaturalAttackName(rawName: string): boolean {
  return classifySrdAttackOrigin(rawName, "melee") === "natural";
}

/**
 * Converte um nome cru de arma natural do texto SRD em slug singular canônico,
 * alinhando o fallback com os overlays curados (`claw-left`/`claw-right`, `talon-left`, `bite`, `tail`, etc.).
 */
export function canonicalizeNaturalAttackSlug(rawName: string): string {
  const base = rawName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  for (const [pattern, canonical] of NATURAL_SLUG_NORMALIZATION) {
    if (pattern.test(base)) return canonical;
  }
  return base || "natural";
}

function abilityMod(score: number): number {
  return Math.floor((score - 10) / 2);
}

/**
 * Normaliza um ataque natural para um personagem transformado:
 * - Remove bônus de talentos do monstro (ex.: Foco em Arma +1 de Lobo/Lobo Atroz/Mímico/Otyugh;
 *   Ataques Múltiplos -2 de Gárgula/Serpe/Ettercap).
 * - Aplica estritamente 0 para ataque primário e -5 para secundário (ou -2 apenas se o PRÓPRIO herói possuir Ataques Múltiplos).
 * - Garante multiplicador de Força oficial SRD 3.5 (1,5× se ataque natural único; 1× primário; 0,5× secundário).
 */
export function normalizeTransformedNaturalAttack(
  attack: AttackProfile,
  opts: {
    reachFeet: number;
    isSoleNaturalAttack: boolean;
    hasMultiattack?: boolean;
  },
): AttackProfile {
  const role: "primary" | "secondary" = attack.naturalRole ?? "primary";
  const secondaryPenalty = opts.hasMultiattack ? -2 : -5;
  const attackBonus = role === "secondary" ? secondaryPenalty : 0;
  const strMultiplier = opts.isSoleNaturalAttack
    ? 1.5
    : attack.strMultiplier !== undefined && role === "secondary" && attack.strMultiplier === 1.5
      ? 1.5
      : role === "primary"
        ? 1
        : 0.5;

  return {
    ...attack,
    kind: "natural",
    reachFeet: attack.reachFeet > 0 ? attack.reachFeet : opts.reachFeet,
    attackBonus,
    damageBonus: 0,
    naturalRole: role,
    strMultiplier,
    slotId: attack.slotId ?? attack.id,
    unarmed: true,
  };
}

/**
 * Fórmula oficial MM 3.5 p. 317 (Veneno Ext) + errata Alternate Form (herói mantém próprios DV e usa CON da forma):
 * CD = 10 + floor(DV / 2) + mod CON.
 */
export function computeHeroPoisonSaveDc(actorHd: number, effectiveCon: number): number {
  const hd = Math.max(1, Math.floor(actorHd));
  return 10 + Math.floor(hd / 2) + abilityMod(effectiveCon);
}

/**
 * Fórmula oficial MM 3.5 p. 308 (Atropelar Ext) baseada em Força e DV do herói:
 * CD = 10 + floor(DV / 2) + mod FOR.
 */
export function computeHeroStrBasedSaveDc(actorHd: number, effectiveStr: number): number {
  const hd = Math.max(1, Math.floor(actorHd));
  return 10 + Math.floor(hd / 2) + abilityMod(effectiveStr);
}

export function formatDiceExprWithBonus(baseDice: string, bonus: number): string {
  const diceMatch = baseDice.trim().match(/^(\d+d\d+)/i);
  const diceOnly = diceMatch ? diceMatch[1]! : baseDice.trim();
  const intBonus = Math.trunc(bonus);
  if (intBonus === 0) return diceOnly;
  return intBonus > 0 ? `${diceOnly}+${intBonus}` : `${diceOnly}${intBonus}`;
}

/**
 * Fórmula oficial MM 3.5 p. 247 (Troll como personagem) e SRD (Gorila Atroz):
 * Dilacerar = dado base + floor(1,5 × mod FOR efetivo do herói).
 */
export function computeHeroRendDamage(
  baseDice: string,
  effectiveStr: number,
  strMultiplier = 1.5,
): string {
  const strMod = abilityMod(effectiveStr);
  const bonus = Math.floor(strMod * strMultiplier);
  return formatDiceExprWithBonus(baseDice, bonus);
}

/**
 * Fórmula oficial MM 3.5 p. 308 (Constrição Ext):
 * Dano = dado base da espécie + multiplicador de FOR efetivo do herói conforme ficha SRD.
 */
export function computeHeroConstrictDamage(
  baseDice: string,
  effectiveStr: number,
  strMultiplier: number,
): string {
  if (strMultiplier === 0) return formatDiceExprWithBonus(baseDice, 0);
  const strMod = abilityMod(effectiveStr);
  const bonus = Math.floor(strMod * strMultiplier);
  return formatDiceExprWithBonus(baseDice, bonus);
}

const TRIP_SIZE_MOD: Record<Size, number> = {
  fine: -16,
  diminutive: -12,
  tiny: -8,
  small: -4,
  medium: 0,
  large: 4,
  huge: 8,
  gargantuan: 12,
  colossal: 16,
};

/** Bônus do teste oposto de Derrubar do herói transformado (SRD 3.5: FOR + tamanho + Derrubar Aprimorado, SEM BBA). */
export function computeHeroTripCheckBonus(
  effectiveStr: number,
  formSize: Size,
  hasImprovedTrip = false,
): number {
  return abilityMod(effectiveStr) + TRIP_SIZE_MOD[formSize] + (hasImprovedTrip ? 4 : 0);
}

/** Bônus do teste oposto de Agarrar do herói transformado (SRD 3.5: BBA do herói + FOR efetiva + tamanho + Agarrar Aprimorado). */
export function computeHeroGrappleCheckBonus(
  heroBab: number,
  effectiveStr: number,
  formSize: Size,
  hasImprovedGrapple = false,
): number {
  return heroBab + abilityMod(effectiveStr) + TRIP_SIZE_MOD[formSize] + (hasImprovedGrapple ? 4 : 0);
}

/** Metadados de multiplicador de FOR para Constrição e Dilacerar por forma SRD verificada. */
const CONSTRICT_SCALING_BY_MONSTER: Readonly<Record<string, { baseDice: string; strMultiplier: number }>> = {
  "constrictor-snake": { baseDice: "1d3", strMultiplier: 1.5 },
  "constrictor-snake-giant": { baseDice: "1d8", strMultiplier: 1.5 },
  "ochre-jelly": { baseDice: "2d4", strMultiplier: 1.5 },
  mimic: { baseDice: "1d8", strMultiplier: 1 },
  choker: { baseDice: "1d3", strMultiplier: 1 },
  otyugh: { baseDice: "1d6", strMultiplier: 0 },
  chuul: { baseDice: "3d6", strMultiplier: 1 },
};

const CONSTRICT_SCALING_BY_SPEC_ID: Readonly<Record<string, { baseDice: string; strMultiplier: number }>> = {
  "constrictor-constrict": { baseDice: "1d3", strMultiplier: 1.5 },
  "giant-constrictor-constrict": { baseDice: "1d8", strMultiplier: 1.5 },
  "ochre-jelly-constrict": { baseDice: "2d4", strMultiplier: 1.5 },
  "mimic-constrict": { baseDice: "1d8", strMultiplier: 1 },
  "choker-constrict": { baseDice: "1d3", strMultiplier: 1 },
  "otyugh-constrict": { baseDice: "1d6", strMultiplier: 0 },
  "chuul-constrict": { baseDice: "3d6", strMultiplier: 1 },
};

const REND_SCALING_BY_MONSTER: Readonly<Record<string, { baseDice: string; strMultiplier: number }>> = {
  troll: { baseDice: "2d6", strMultiplier: 1.5 },
  "dire-ape": { baseDice: "2d6", strMultiplier: 1.5 },
};

const REND_SCALING_BY_SPEC_ID: Readonly<Record<string, { baseDice: string; strMultiplier: number }>> = {
  "troll-rend": { baseDice: "2d6", strMultiplier: 1.5 },
  "dire-ape-rend": { baseDice: "2d6", strMultiplier: 1.5 },
};

export function extractBaseDiceExpression(damageExpr: string): string {
  const match = damageExpr.trim().match(/^(\d+d\d+)/i);
  return match ? match[1]! : damageExpr.trim();
}

export interface HeroAbilityScalingContext {
  actorHd: number;
  effectiveStr: number;
  effectiveCon: number;
}

/**
 * Recalcula CDs e fórmulas de dano de um `AbilitySpec` permitido a partir dos atributos efetivos do herói
 * (jamais reutilizando valores fixos da ficha do monstro quando existe fórmula SRD 3.5).
 */
export function scaleTransformedAbilitySpecForHero(
  spec: AbilitySpec,
  monsterId: string,
  ctx: HeroAbilityScalingContext,
): AbilitySpec {
  const cloned = structuredClone(spec);
  if (cloned.effect.kind === "poison") {
    cloned.effect.saveDc = computeHeroPoisonSaveDc(ctx.actorHd, ctx.effectiveCon);
  } else if (cloned.effect.kind === "save-effect" && cloned.id === "war-troll-dazing-blow") {
    cloned.effect.saveDc = computeHeroPoisonSaveDc(ctx.actorHd, ctx.effectiveCon);
  } else if (cloned.effect.kind === "rend") {
    const rule = REND_SCALING_BY_MONSTER[monsterId] ?? REND_SCALING_BY_SPEC_ID[cloned.id];
    if (rule) {
      cloned.effect.damage = computeHeroRendDamage(rule.baseDice, ctx.effectiveStr, rule.strMultiplier);
    } else if (cloned.effect.damage) {
      cloned.effect.damage = computeHeroRendDamage(
        extractBaseDiceExpression(cloned.effect.damage),
        ctx.effectiveStr,
        1.5,
      );
    }
  } else if (cloned.effect.kind === "constrict") {
    const rule = CONSTRICT_SCALING_BY_MONSTER[monsterId] ?? CONSTRICT_SCALING_BY_SPEC_ID[cloned.id];
    if (rule) {
      cloned.effect.damage = computeHeroConstrictDamage(rule.baseDice, ctx.effectiveStr, rule.strMultiplier);
    }
  } else if (cloned.effect.kind === "trample") {
    cloned.effect.saveDc = computeHeroStrBasedSaveDc(ctx.actorHd, ctx.effectiveStr);
  }
  return cloned;
}

// ==================== CONTRATO PURO DE CÁLCULO NO GATILHO (FOR/CON EFETIVOS DINÂMICOS) ====================

export type TriggerActorIdentityKind =
  | "transformed-hero"
  | "animal-companion"
  | "base-actor";

export type HitDiceProvenanceKind =
  | "hero-real-hd"
  | "companion-animal-hd"
  | "actor-base-hd";

export type TransformedTriggerActorInput = AbilityBreakdownCombatant &
  Pick<
    Combatant,
    | "id"
    | "name"
    | "level"
    | "hitDiceCount"
    | "bab"
    | "size"
    | "hp"
    | "maxHp"
    | "tempHp"
    | "feats"
    | "companionMeta"
    | "abilitiesSpec"
  >;

export interface TransformedAbilityProvenance {
  identityKind: TriggerActorIdentityKind;
  formId: string | null;
  formNamePt: string | null;
  hd: number;
  hdProvenance: HitDiceProvenanceKind;
  formulaKey: HeroAbilityScalingFormula;
  formulaTextPt: string;
  keyAbility?: "str" | "con";
  keyAbilityBaseScore?: number | null;
  keyAbilityEffectiveScore?: number | null;
  keyAbilityModifier?: number;
  /** Contribuições canônicas de `effectiveAbilityBreakdown` (forma, Corpo Mórfico, buffs, penalidades, dano/dreno). */
  abilityContributions: ModifierContribution[];
  /** PV reais e DV reais preservados no instante do gatilho (nunca substituídos pelos da forma animal). */
  preservedRealHp: { hp: number; maxHp: number; tempHp: number };
  preservedRealHd: number;
}

export interface TransformedActorTriggerMetrics {
  identityKind: TriggerActorIdentityKind;
  formId: string | null;
  formNamePt: string | null;
  hd: number;
  hdProvenance: HitDiceProvenanceKind;
  bab: number;
  size: Size;
  /** Força efetiva no instante do gatilho (inclui buffs aplicados ou expirados durante a forma). */
  effectiveStr: number;
  strModifier: number;
  strBreakdown: AbilityBreakdownResult;
  /** Constituição efetiva no instante do gatilho (`null` em constructos/mortos-vivos). */
  effectiveCon: number | null;
  conModifier: number;
  conBreakdown: AbilityBreakdownResult;
  /** Destreza efetiva no instante do gatilho. */
  effectiveDex: number;
  dexModifier: number;
  dexBreakdown: AbilityBreakdownResult;
  hasImprovedTrip: boolean;
  hasImprovedGrapple: boolean;
  tripCheckBonus: number;
  grappleCheckBonus: number;
  preservedRealHp: { hp: number; maxHp: number; tempHp: number };
  preservedRealHd: number;
}

export interface TransformedAbilityTriggerResolution {
  /** Cópia pura e imutável do `AbilitySpec` com CD e/ou dano recalculados para o instante atual do gatilho. */
  resolvedSpec: AbilitySpec;
  /** Verdadeiro se CD ou fórmula de dano mudou em relação ao `spec` armazenado no ator na entrada da forma. */
  changedFromStoredSpec: boolean;
  saveDc?: number;
  damageExpr?: string;
  checkBonus?: number;
  provenance: TransformedAbilityProvenance;
}

function formatSignedMod(mod: number): string {
  return mod >= 0 ? `+${mod}` : `${mod}`;
}

/**
 * Resolve as métricas efetivas de um combatente no instante exato de disparo de uma habilidade especial.
 * - Usa exclusivamente `effectiveAbilityBreakdown` (fonte única de verdade D&D 3.5 para buffs de melhoria,
 *   bônus de tamanho, Corpo Mórfico, equipamento mesclado vs ativo, condições, penalidades, dano e dreno).
 * - Preserva DV reais e PV reais do herói (errata Alternate Form / Polymorph).
 * - Isola estritamente Companheiros Animais (`companionMeta`): usa seus próprios DV animais e buffs próprios,
 *   jamais herdando Metamorfo de Guerra ou estatísticas do dono.
 */
export function resolveTransformedActorTriggerMetrics(
  actor: TransformedTriggerActorInput,
): TransformedActorTriggerMetrics {
  const isCompanion = Boolean(actor.companionMeta);
  // Isolamento estrito de companheiro animal: jamais recebe Corpo Mórfico de Warshaper do dono.
  const breakdownInput: AbilityBreakdownCombatant = isCompanion
    ? { ...actor, warshaperLevel: undefined }
    : actor;

  const strBreakdown = effectiveAbilityBreakdown(breakdownInput, "str");
  const conBreakdown = effectiveAbilityBreakdown(breakdownInput, "con");
  const dexBreakdown = effectiveAbilityBreakdown(breakdownInput, "dex");

  const effectiveStr = strBreakdown.score ?? actor.abilities.str;
  const effectiveCon = conBreakdown.score;
  const effectiveDex = dexBreakdown.score ?? actor.abilities.dex;

  const hd = Math.max(1, Math.floor(actor.hitDiceCount ?? actor.level ?? 1));
  const tr = actor.activeTransformation;
  const identityKind: TriggerActorIdentityKind = isCompanion
    ? "animal-companion"
    : tr
      ? "transformed-hero"
      : "base-actor";
  const hdProvenance: HitDiceProvenanceKind = isCompanion
    ? "companion-animal-hd"
    : tr
      ? "hero-real-hd"
      : "actor-base-hd";

  const feats = actor.feats ?? [];
  const hasImprovedTrip = feats.includes("improved-trip");
  const hasImprovedGrapple = feats.includes("improved-grapple");

  return {
    identityKind,
    formId: tr?.formId ?? actor.companionMeta?.speciesId ?? null,
    formNamePt: tr?.formNamePt ?? (isCompanion ? actor.name : null),
    hd,
    hdProvenance,
    bab: actor.bab,
    size: actor.size,
    effectiveStr,
    strModifier: strBreakdown.modifier,
    strBreakdown,
    effectiveCon,
    conModifier: conBreakdown.modifier,
    conBreakdown,
    effectiveDex,
    dexModifier: dexBreakdown.modifier,
    dexBreakdown,
    hasImprovedTrip,
    hasImprovedGrapple,
    tripCheckBonus: computeHeroTripCheckBonus(effectiveStr, actor.size, hasImprovedTrip),
    grappleCheckBonus: computeHeroGrappleCheckBonus(actor.bab, effectiveStr, actor.size, hasImprovedGrapple),
    preservedRealHp: {
      hp: actor.hp,
      maxHp: actor.maxHp,
      tempHp: actor.tempHp ?? 0,
    },
    preservedRealHd: hd,
  };
}

/**
 * Contrato puro de avaliação no gatilho (trigger-time) para a Fase B e testes de regressão:
 * recalcula CD de veneno/atropelar e dano de Dilacerar/Constrição a partir de FOR/CON efetivos
 * do **instante atual** (inclusive após buffs aplicados ou expirados durante a forma), sem jamais
 * mutar o ator nem congelar os valores na entrada da transformação.
 */
export function resolveTransformedAbilitySpecAtTrigger(
  spec: AbilitySpec,
  actor: TransformedTriggerActorInput,
  opts?: { monsterId?: string },
): TransformedAbilityTriggerResolution {
  const metrics = resolveTransformedActorTriggerMetrics(actor);
  const monsterId = opts?.monsterId ?? metrics.formId ?? "";
  const resolvedSpec = structuredClone(spec);

  const baseProvenance = {
    identityKind: metrics.identityKind,
    formId: metrics.formId,
    formNamePt: metrics.formNamePt,
    hd: metrics.hd,
    hdProvenance: metrics.hdProvenance,
    preservedRealHp: metrics.preservedRealHp,
    preservedRealHd: metrics.preservedRealHd,
  };

  if (resolvedSpec.effect.kind === "poison") {
    const hdHalf = Math.floor(metrics.hd / 2);
    const saveDc = 10 + hdHalf + metrics.conModifier;
    const prevDc = spec.effect.saveDc;
    resolvedSpec.effect.saveDc = saveDc;
    const conText =
      metrics.effectiveCon === null
        ? "sem CON (+0)"
        : `CON efetiva ${metrics.effectiveCon}, mod ${formatSignedMod(metrics.conModifier)}`;
    return {
      resolvedSpec,
      changedFromStoredSpec: prevDc !== saveDc,
      saveDc,
      provenance: {
        ...baseProvenance,
        formulaKey: "poison-fort-hd-con",
        formulaTextPt: `Fort CD ${saveDc} = 10 + floor(${metrics.hd} DV / 2) [${hdHalf}] + ${conText}`,
        keyAbility: "con",
        keyAbilityBaseScore: metrics.conBreakdown.baseScore,
        keyAbilityEffectiveScore: metrics.effectiveCon,
        keyAbilityModifier: metrics.conModifier,
        abilityContributions: metrics.conBreakdown.contributions,
      },
    };
  }

  if (resolvedSpec.effect.kind === "save-effect" && resolvedSpec.id === "war-troll-dazing-blow") {
    const hdHalf = Math.floor(metrics.hd / 2);
    const saveDc = 10 + hdHalf + metrics.conModifier;
    const prevDc = spec.effect.saveDc;
    resolvedSpec.effect.saveDc = saveDc;
    const conText =
      metrics.effectiveCon === null
        ? "sem CON (+0)"
        : `CON efetiva ${metrics.effectiveCon}, mod ${formatSignedMod(metrics.conModifier)}`;
    return {
      resolvedSpec,
      changedFromStoredSpec: prevDc !== saveDc,
      saveDc,
      provenance: {
        ...baseProvenance,
        formulaKey: "fort-hd-con",
        formulaTextPt: `Fort CD ${saveDc} = 10 + floor(${metrics.hd} DV / 2) [${hdHalf}] + ${conText}`,
        keyAbility: "con",
        keyAbilityBaseScore: metrics.conBreakdown.baseScore,
        keyAbilityEffectiveScore: metrics.effectiveCon,
        keyAbilityModifier: metrics.conModifier,
        abilityContributions: metrics.conBreakdown.contributions,
      },
    };
  }

  if (resolvedSpec.effect.kind === "rend") {
    const rule = REND_SCALING_BY_MONSTER[monsterId] ?? REND_SCALING_BY_SPEC_ID[resolvedSpec.id];
    const baseDice = rule?.baseDice ?? extractBaseDiceExpression(resolvedSpec.effect.damage ?? "2d6");
    const mult = rule?.strMultiplier ?? 1.5;
    const damageExpr = computeHeroRendDamage(baseDice, metrics.effectiveStr, mult);
    const prevDamage = spec.effect.damage;
    resolvedSpec.effect.damage = damageExpr;
    return {
      resolvedSpec,
      changedFromStoredSpec: prevDamage !== damageExpr,
      damageExpr,
      provenance: {
        ...baseProvenance,
        formulaKey: "rend-str-1.5x",
        formulaTextPt: `${damageExpr} = ${baseDice} + floor(${mult} × mod FOR ${formatSignedMod(metrics.strModifier)}, FOR efetiva ${metrics.effectiveStr})`,
        keyAbility: "str",
        keyAbilityBaseScore: metrics.strBreakdown.baseScore,
        keyAbilityEffectiveScore: metrics.effectiveStr,
        keyAbilityModifier: metrics.strModifier,
        abilityContributions: metrics.strBreakdown.contributions,
      },
    };
  }

  if (resolvedSpec.effect.kind === "constrict") {
    const rule = CONSTRICT_SCALING_BY_MONSTER[monsterId] ?? CONSTRICT_SCALING_BY_SPEC_ID[resolvedSpec.id];
    if (rule) {
      const damageExpr = computeHeroConstrictDamage(rule.baseDice, metrics.effectiveStr, rule.strMultiplier);
      const prevDamage = spec.effect.damage;
      resolvedSpec.effect.damage = damageExpr;
      const formulaKey: HeroAbilityScalingFormula =
        rule.strMultiplier === 0
          ? "constrict-flat"
          : rule.strMultiplier === 1
            ? "constrict-str-1x"
            : "constrict-str-1.5x";
      return {
        resolvedSpec,
        changedFromStoredSpec: prevDamage !== damageExpr,
        damageExpr,
        provenance: {
          ...baseProvenance,
          formulaKey,
          formulaTextPt:
            rule.strMultiplier === 0
              ? `${damageExpr} = ${rule.baseDice} (fixo pela ficha SRD)`
              : `${damageExpr} = ${rule.baseDice} + floor(${rule.strMultiplier} × mod FOR ${formatSignedMod(metrics.strModifier)}, FOR efetiva ${metrics.effectiveStr})`,
          keyAbility: "str",
          keyAbilityBaseScore: metrics.strBreakdown.baseScore,
          keyAbilityEffectiveScore: metrics.effectiveStr,
          keyAbilityModifier: metrics.strModifier,
          abilityContributions: metrics.strBreakdown.contributions,
        },
      };
    }
  }

  if (resolvedSpec.effect.kind === "trample") {
    const hdHalf = Math.floor(metrics.hd / 2);
    const saveDc = 10 + hdHalf + metrics.strModifier;
    const prevDc = spec.effect.saveDc;
    resolvedSpec.effect.saveDc = saveDc;
    return {
      resolvedSpec,
      changedFromStoredSpec: prevDc !== saveDc,
      saveDc,
      provenance: {
        ...baseProvenance,
        formulaKey: "trample-ref-hd-str",
        formulaTextPt: `Ref CD ${saveDc} = 10 + floor(${metrics.hd} DV / 2) [${hdHalf}] + mod FOR (${formatSignedMod(metrics.strModifier)}, FOR efetiva ${metrics.effectiveStr})`,
        keyAbility: "str",
        keyAbilityBaseScore: metrics.strBreakdown.baseScore,
        keyAbilityEffectiveScore: metrics.effectiveStr,
        keyAbilityModifier: metrics.strModifier,
        abilityContributions: metrics.strBreakdown.contributions,
      },
    };
  }

  if (resolvedSpec.effect.kind === "trip") {
    const sizeMod = TRIP_SIZE_MOD[metrics.size];
    return {
      resolvedSpec,
      changedFromStoredSpec: false,
      checkBonus: metrics.tripCheckBonus,
      provenance: {
        ...baseProvenance,
        formulaKey: "str-size-opposed-trip",
        formulaTextPt: `Derrubar ${formatSignedMod(metrics.tripCheckBonus)} = mod FOR ${formatSignedMod(metrics.strModifier)} (FOR ${metrics.effectiveStr}) + tam ${formatSignedMod(sizeMod)}${metrics.hasImprovedTrip ? " + 4 (Derrubar Aprim.)" : ""} (sem BBA)`,
        keyAbility: "str",
        keyAbilityBaseScore: metrics.strBreakdown.baseScore,
        keyAbilityEffectiveScore: metrics.effectiveStr,
        keyAbilityModifier: metrics.strModifier,
        abilityContributions: metrics.strBreakdown.contributions,
      },
    };
  }

  if (resolvedSpec.effect.kind === "improved-grab") {
    const sizeMod = TRIP_SIZE_MOD[metrics.size];
    return {
      resolvedSpec,
      changedFromStoredSpec: false,
      checkBonus: metrics.grappleCheckBonus,
      provenance: {
        ...baseProvenance,
        formulaKey: "bab-str-size-grapple",
        formulaTextPt: `Agarrar ${formatSignedMod(metrics.grappleCheckBonus)} = BBA ${formatSignedMod(metrics.bab)} + mod FOR ${formatSignedMod(metrics.strModifier)} (FOR ${metrics.effectiveStr}) + tam ${formatSignedMod(sizeMod)}${metrics.hasImprovedGrapple ? " + 4 (Agarrar Aprim.)" : ""}`,
        keyAbility: "str",
        keyAbilityBaseScore: metrics.strBreakdown.baseScore,
        keyAbilityEffectiveScore: metrics.effectiveStr,
        keyAbilityModifier: metrics.strModifier,
        abilityContributions: metrics.strBreakdown.contributions,
      },
    };
  }

  return {
    resolvedSpec,
    changedFromStoredSpec: false,
    provenance: {
      ...baseProvenance,
      formulaKey: "none",
      formulaTextPt: "Sem CD ou dano escalável dinâmico.",
      abilityContributions: [],
    },
  };
}

/**
 * Avalia todas as `abilitiesSpec` presentes no ator no instante exato atual,
 * retornando specs recalculados + proveniência completa para consumo da Fase B e tooltips.
 */
export function resolveTransformedAbilitiesAtTrigger(
  actor: TransformedTriggerActorInput,
  opts?: { monsterId?: string },
): TransformedAbilityTriggerResolution[] {
  const specs = actor.abilitiesSpec ?? [];
  return specs.map((spec) => resolveTransformedAbilitySpecAtTrigger(spec, actor, opts));
}

// ==================== PERFIS CURADOS DE TRANSFORMAÇÃO (FORMAS SEM OVERLAY MULTI-SLOT EM MONSTERS) ====================

export interface CuratedTransformationFormProfile {
  canonicalId: string;
  attacks: AttackProfile[];
  naturalSlots: NaturalSlot[];
  /** Ataques especiais Ext verificados para a forma transformada (sempre usando IDs canônicos de `attacks`). */
  abilitiesSpec: AbilitySpec[];
}

function makeNaturalAttack(
  id: string,
  name: string,
  damage: string,
  damageType: AttackProfile["damageType"],
  role: "primary" | "secondary",
  opts: { reachFeet?: number; strMultiplier?: number; trip?: boolean } = {},
): AttackProfile {
  return {
    id,
    name,
    kind: "natural",
    damage,
    damageType,
    critRange: 20,
    critMultiplier: 2,
    rangeIncrement: 0,
    reachFeet: opts.reachFeet ?? 5,
    attackBonus: role === "secondary" ? -5 : 0,
    damageBonus: 0,
    slotId: id,
    naturalRole: role,
    strMultiplier: opts.strMultiplier ?? (role === "primary" ? 1 : 0.5),
    unarmed: true,
    ...(opts.trip ? { trip: true } : {}),
  };
}

function slotsFromAttacks(attacks: readonly AttackProfile[]): NaturalSlot[] {
  return attacks.map((atk) => ({
    id: atk.slotId ?? atk.id,
    attackId: atk.id,
    role: atk.naturalRole ?? "primary",
    label: atk.name,
  }));
}

/**
 * Perfis canônicos de ataque natural e habilidades Ext verificadas em MM 3.5 / SRD 3.5 para formas
 * cujo `MonsterDef` de bestiário mantém `attacks[0].id === "claw"` (para compatibilidade dos testes de tokens 3D)
 * ou ainda não possuía overlay multi-ataque curado.
 */
const CURATED_TRANSFORMATION_FORM_LIST: readonly CuratedTransformationFormProfile[] = [
  // ---- Ursos (MM 3.5 p. 285 e p. 19) ----
  {
    canonicalId: "bear-black",
    attacks: [
      makeNaturalAttack("claw-left", "Garra esquerda", "1d4", "slashing", "primary"),
      makeNaturalAttack("claw-right", "Garra direita", "1d4", "slashing", "primary"),
      makeNaturalAttack("bite", "Mordida", "1d6", "piercing", "secondary"),
    ],
    naturalSlots: [
      { id: "claw-left", attackId: "claw-left", role: "primary", label: "Garra esquerda" },
      { id: "claw-right", attackId: "claw-right", role: "primary", label: "Garra direita" },
      { id: "bite", attackId: "bite", role: "secondary", label: "Mordida" },
    ],
    // MM 3.5 p. 285: Urso Negro NÃO possui Agarrar Aprimorado!
    abilitiesSpec: [],
  },
  {
    canonicalId: "bear-brown",
    attacks: [
      makeNaturalAttack("claw-left", "Garra esquerda", "1d8", "slashing", "primary"),
      makeNaturalAttack("claw-right", "Garra direita", "1d8", "slashing", "primary"),
      makeNaturalAttack("bite", "Mordida", "2d6", "piercing", "secondary"),
    ],
    naturalSlots: [
      { id: "claw-left", attackId: "claw-left", role: "primary", label: "Garra esquerda" },
      { id: "claw-right", attackId: "claw-right", role: "primary", label: "Garra direita" },
      { id: "bite", attackId: "bite", role: "secondary", label: "Mordida" },
    ],
    abilitiesSpec: [
      {
        id: "bear-brown-improved-grab",
        name: "Agarrar Aprimorado (Ext)",
        trigger: "on-hit",
        // MM 3.5 p. 285: gatilho SOMENTE garras, nunca mordida.
        attackIds: ["claw-left", "claw-right"],
        cost: "free-on-hit",
        target: { maxRelativeSize: -1 },
        effect: { kind: "improved-grab", memberHoldAllowed: true, memberHoldPenalty: -20 },
      },
    ],
  },
  {
    canonicalId: "bear-polar",
    attacks: [
      makeNaturalAttack("claw-left", "Garra esquerda", "1d8", "slashing", "primary"),
      makeNaturalAttack("claw-right", "Garra direita", "1d8", "slashing", "primary"),
      makeNaturalAttack("bite", "Mordida", "2d6", "piercing", "secondary"),
    ],
    naturalSlots: [
      { id: "claw-left", attackId: "claw-left", role: "primary", label: "Garra esquerda" },
      { id: "claw-right", attackId: "claw-right", role: "primary", label: "Garra direita" },
      { id: "bite", attackId: "bite", role: "secondary", label: "Mordida" },
    ],
    abilitiesSpec: [
      {
        id: "bear-polar-improved-grab",
        name: "Agarrar Aprimorado (Ext)",
        trigger: "on-hit",
        // MM 3.5 p. 285: gatilho SOMENTE garras, nunca mordida.
        attackIds: ["claw-left", "claw-right"],
        cost: "free-on-hit",
        target: { maxRelativeSize: -1 },
        effect: { kind: "improved-grab", memberHoldAllowed: true, memberHoldPenalty: -20 },
      },
    ],
  },
  {
    canonicalId: "dire-bear",
    attacks: [
      makeNaturalAttack("claw-left", "Garra esquerda", "2d4", "slashing", "primary"),
      makeNaturalAttack("claw-right", "Garra direita", "2d4", "slashing", "primary"),
      makeNaturalAttack("bite", "Mordida", "2d8", "piercing", "secondary"),
    ],
    naturalSlots: [
      { id: "claw-left", attackId: "claw-left", role: "primary", label: "Garra esquerda" },
      { id: "claw-right", attackId: "claw-right", role: "primary", label: "Garra direita" },
      { id: "bite", attackId: "bite", role: "secondary", label: "Mordida" },
    ],
    abilitiesSpec: [
      {
        id: "dire-bear-improved-grab",
        name: "Agarrar Aprimorado (Ext)",
        trigger: "on-hit",
        // MM 3.5 p. 19: gatilho SOMENTE garras, nunca mordida.
        attackIds: ["claw-left", "claw-right"],
        cost: "free-on-hit",
        target: { maxRelativeSize: -1 },
        effect: { kind: "improved-grab", memberHoldAllowed: true, memberHoldPenalty: -20 },
      },
    ],
  },

  // ---- Felinos atrozes (MM 3.5 pp. 16-18) ----
  {
    canonicalId: "dire-lion",
    attacks: [
      makeNaturalAttack("claw-left", "Garra esquerda", "1d6", "slashing", "primary"),
      makeNaturalAttack("claw-right", "Garra direita", "1d6", "slashing", "primary"),
      makeNaturalAttack("bite", "Mordida", "1d8", "piercing", "secondary"),
    ],
    naturalSlots: [
      { id: "claw-left", attackId: "claw-left", role: "primary", label: "Garra esquerda" },
      { id: "claw-right", attackId: "claw-right", role: "primary", label: "Garra direita" },
      { id: "bite", attackId: "bite", role: "secondary", label: "Mordida" },
    ],
    abilitiesSpec: [
      {
        id: "dire-lion-pounce",
        name: "Bote (Ext)",
        trigger: "passive",
        cost: "full-round",
        effect: { kind: "pounce" },
      },
      {
        id: "dire-lion-improved-grab",
        name: "Agarrar Aprimorado (Ext)",
        trigger: "on-hit",
        // MM 3.5 p. 17: Leão Atroz dispara Agarrar Aprimorado SOMENTE na mordida.
        attackIds: ["bite"],
        cost: "free-on-hit",
        target: { maxRelativeSize: -1 },
        effect: { kind: "improved-grab", memberHoldAllowed: true, memberHoldPenalty: -20 },
      },
    ],
  },
  {
    canonicalId: "dire-tiger",
    attacks: [
      makeNaturalAttack("claw-left", "Garra esquerda", "2d4", "slashing", "primary"),
      makeNaturalAttack("claw-right", "Garra direita", "2d4", "slashing", "primary"),
      makeNaturalAttack("bite", "Mordida", "2d6", "piercing", "secondary"),
    ],
    naturalSlots: [
      { id: "claw-left", attackId: "claw-left", role: "primary", label: "Garra esquerda" },
      { id: "claw-right", attackId: "claw-right", role: "primary", label: "Garra direita" },
      { id: "bite", attackId: "bite", role: "secondary", label: "Mordida" },
    ],
    abilitiesSpec: [
      {
        id: "dire-tiger-pounce",
        name: "Bote (Ext)",
        trigger: "passive",
        cost: "full-round",
        effect: { kind: "pounce" },
      },
      {
        id: "dire-tiger-improved-grab",
        name: "Agarrar Aprimorado (Ext)",
        trigger: "on-hit",
        // MM 3.5 p. 18: Tigre Atroz dispara Agarrar Aprimorado com garra OU mordida.
        attackIds: ["claw-left", "claw-right", "bite"],
        cost: "free-on-hit",
        target: { maxRelativeSize: -1 },
        effect: { kind: "improved-grab", memberHoldAllowed: true, memberHoldPenalty: -20 },
      },
    ],
  },

  // ---- Gorila Atroz (MM 3.5 p. 16 / SRD: Rend 2d6 + 1,5×FOR) ----
  {
    canonicalId: "dire-ape",
    attacks: [
      makeNaturalAttack("claw-left", "Garra esquerda", "1d6", "slashing", "primary", { reachFeet: 10 }),
      makeNaturalAttack("claw-right", "Garra direita", "1d6", "slashing", "primary", { reachFeet: 10 }),
      makeNaturalAttack("bite", "Mordida", "1d8", "piercing", "secondary", { reachFeet: 10 }),
    ],
    naturalSlots: [
      { id: "claw-left", attackId: "claw-left", role: "primary", label: "Garra esquerda" },
      { id: "claw-right", attackId: "claw-right", role: "primary", label: "Garra direita" },
      { id: "bite", attackId: "bite", role: "secondary", label: "Mordida" },
    ],
    abilitiesSpec: [
      {
        id: "dire-ape-rend",
        name: "Dilacerar (Ext)",
        trigger: "passive",
        attackIds: ["claw-left", "claw-right"],
        cost: "free-on-hit",
        effect: {
          kind: "rend",
          minHits: 2,
          damage: "2d6+9",
          damageType: "slashing",
        },
      },
    ],
  },

  // ---- Minotauro (Polymorph: apenas ataque natural de chifrada, sem machado grande manufaturado) ----
  {
    canonicalId: "minotaur",
    attacks: [
      makeNaturalAttack("gore", "Chifrada", "1d8", "piercing", "primary", {
        reachFeet: 10,
        strMultiplier: 1.5,
      }),
    ],
    naturalSlots: [{ id: "gore", attackId: "gore", role: "primary", label: "Chifrada" }],
    abilitiesSpec: [],
  },
];

export const CURATED_TRANSFORMATION_FORMS: ReadonlyMap<string, CuratedTransformationFormProfile> = new Map(
  CURATED_TRANSFORMATION_FORM_LIST.map((profile) => [
    profile.canonicalId,
    {
      ...profile,
      naturalSlots: profile.naturalSlots.length > 0 ? profile.naturalSlots : slotsFromAttacks(profile.attacks),
    },
  ]),
);

export function getCuratedTransformationFormProfile(
  canonicalId: string,
): CuratedTransformationFormProfile | undefined {
  return CURATED_TRANSFORMATION_FORMS.get(canonicalId);
}

// ==================== INVENTÁRIO FORMAL DE FORMAS & HABILIDADES (FASE A) ====================

export interface TransformationFormAbilityAuditEntry {
  id: string;
  namePt: string;
  origin: DndAbilityOrigin;
  /** ID do `AbilitySpec` correspondente quando modelado em runtime/overlay. */
  specId?: string;
  /** Nome canônico da mecânica (inclui capacidades ainda não existentes em `AbilitySpec.effect.kind`, como `rake`, `leaping-pounce`, `dazing-blow`). */
  mechanicKind: string;
  triggerPt: string;
  /** IDs canônicos de ataque que podem disparar a habilidade (vazio quando não vinculada a ataque específico). */
  allowedAttackIds: readonly string[];
  limitsPt: string;
  scalingFormula: HeroAbilityScalingFormula;
  scalingFormulaPt: string;
  grantedByWildShape: boolean;
  grantedByPolymorph: boolean;
  runtimeStatus: TransformationAbilityRuntimeStatus;
  sourceRef: string;
  sourceAvailableLocally: boolean;
  gapNotePt?: string;
}

export interface TransformationFormInventoryEntry {
  canonicalId: string;
  family:
    | "canine"
    | "bear"
    | "feline"
    | "dinosaur"
    | "ape"
    | "snake"
    | "reptile"
    | "giant"
    | "other-animal"
    | "other-polymorph"
    | "ineligible-sentinel";
  formNamePt: string;
  creatureType: string;
  size: Size;
  hd: number;
  /** Nível mínimo de Druida para Forma Selvagem animal (`null` se não for Animal elegível). */
  wildShapeMinDruidLevel: number | null;
  /** Nível mínimo de conjurador para Metamorfose (`null` se tipo/DV inelegível). */
  polymorphMinCasterLevel: number | null;
  /** IDs canônicos esperados em `deriveTransformedAttacks(monster)`. */
  canonicalAttackIds: readonly string[];
  sourceRef: string;
  sourceAvailableLocally: boolean;
  abilities: readonly TransformationFormAbilityAuditEntry[];
}

export const TRANSFORMATION_FORM_INVENTORY: readonly TransformationFormInventoryEntry[] = [
  WAR_TROLL_FORM_AUDIT,
  // ==================== CANÍDEOS & DERRUBAR ====================
  {
    canonicalId: "wolf",
    family: "canine",
    formNamePt: "Lobo",
    creatureType: "Animal",
    size: "medium",
    hd: 2,
    wildShapeMinDruidLevel: 5,
    polymorphMinCasterLevel: 7,
    canonicalAttackIds: ["bite"],
    sourceRef: "MM 3.5 p. 280 / SRD 3.5",
    sourceAvailableLocally: true,
    abilities: [
      {
        id: "wolf-trip",
        namePt: "Derrubar (Ext)",
        origin: "ex-special-attack",
        specId: "wolf-trip",
        mechanicKind: "trip",
        triggerPt: "Pós-acerto da mordida (ação livre, sem toque e sem AoO; sem contra-derrubada se falhar)",
        allowedAttackIds: ["bite"],
        limitsPt: "Alvo no máximo 1 categoria maior; bloqueado por incorpóreo ou alvo já caído (prone); NÃO é Agarrar Aprimorado.",
        scalingFormula: "str-size-opposed-trip",
        scalingFormulaPt: "1d20 + mod FOR do herói + mod tamanho da forma (+4 se Derrubar Aprimorado), sem BBA.",
        grantedByWildShape: true,
        grantedByPolymorph: true,
        runtimeStatus: "executable-confirmed",
        sourceRef: "MM 3.5 p. 280",
        sourceAvailableLocally: true,
        gapNotePt: "Fase B/P3: confirmação opcional do dono antes de tentar derrubar e tooltip rotulado por ataque.",
      },
      {
        id: "wolf-scent",
        namePt: "Faro (Ext)",
        origin: "ex-special-quality",
        mechanicKind: "scent",
        triggerPt: "Passiva (qualidade especial)",
        allowedAttackIds: [],
        limitsPt: "Qualidade especial extraordinária — negada em Forma Selvagem e Metamorfose.",
        scalingFormula: "none",
        scalingFormulaPt: "N/A (excluída por regra)",
        grantedByWildShape: false,
        grantedByPolymorph: false,
        runtimeStatus: "excluded-by-rule",
        sourceRef: "MM 3.5 p. 280, p. 307 / PHB 3.5 p. 219",
        sourceAvailableLocally: true,
      },
      {
        id: "wolf-quadruped-stability",
        namePt: "Estabilidade quadrúpede (+4)",
        origin: "physical-trait",
        mechanicKind: "stability",
        triggerPt: "Passiva (morfologia física de 4 patas)",
        allowedAttackIds: [],
        limitsPt: "Traço físico (PHB p. 154), não AbilitySpec; requer snapshot de tripStabilityBonus na Fase B.",
        scalingFormula: "none",
        scalingFormulaPt: "+4 para resistir a Derrubar/Encontrão (proposto para Fase B).",
        grantedByWildShape: false,
        grantedByPolymorph: false,
        runtimeStatus: "data-supported-pending-phase-b",
        sourceRef: "PHB 3.5 p. 154",
        sourceAvailableLocally: true,
        gapNotePt: "Proposto adicionar tripStabilityBonus ao TransformationBaseSnapshot na Fase B.",
      },
    ],
  },
  {
    canonicalId: "dire-wolf",
    family: "canine",
    formNamePt: "Lobo atroz",
    creatureType: "Animal",
    size: "large",
    hd: 6,
    wildShapeMinDruidLevel: 8,
    polymorphMinCasterLevel: 7,
    canonicalAttackIds: ["bite"],
    sourceRef: "MM 3.5 p. 17 / SRD 3.5",
    sourceAvailableLocally: true,
    abilities: [
      {
        id: "dire-wolf-trip",
        namePt: "Derrubar (Ext)",
        origin: "ex-special-attack",
        specId: "dire-wolf-trip",
        mechanicKind: "trip",
        triggerPt: "Pós-acerto da mordida (ação livre, sem toque/AoO/contra-derrubada)",
        allowedAttackIds: ["bite"],
        limitsPt: "Grande (+4 tamanho em Derrubar); NÃO é Agarrar Aprimorado; sem Foco em Arma (+1) copiado do monstro.",
        scalingFormula: "str-size-opposed-trip",
        scalingFormulaPt: "1d20 + mod FOR efetivo do herói + 4 (Grande), sem BBA.",
        grantedByWildShape: true,
        grantedByPolymorph: true,
        runtimeStatus: "executable-confirmed",
        sourceRef: "MM 3.5 p. 17",
        sourceAvailableLocally: true,
        gapNotePt: "Fase B/P3: confirmação opcional do dono e aviso explícito de ausência de contra-derrubada.",
      },
      {
        id: "dire-wolf-scent",
        namePt: "Faro (Ext)",
        origin: "ex-special-quality",
        mechanicKind: "scent",
        triggerPt: "Passiva (qualidade especial)",
        allowedAttackIds: [],
        limitsPt: "Excluída por regra em Forma Selvagem e Metamorfose.",
        scalingFormula: "none",
        scalingFormulaPt: "N/A",
        grantedByWildShape: false,
        grantedByPolymorph: false,
        runtimeStatus: "excluded-by-rule",
        sourceRef: "MM 3.5 p. 17, p. 307",
        sourceAvailableLocally: true,
      },
    ],
  },
  {
    canonicalId: "hyena",
    family: "canine",
    formNamePt: "Hiena",
    creatureType: "Animal",
    size: "medium",
    hd: 2,
    wildShapeMinDruidLevel: 5,
    polymorphMinCasterLevel: 7,
    canonicalAttackIds: ["bite"],
    sourceRef: "MM 3.5 p. 278 / SRD 3.5",
    sourceAvailableLocally: true,
    abilities: [
      {
        id: "hyena-trip",
        namePt: "Derrubar (Ext)",
        origin: "ex-special-attack",
        specId: "hyena-trip",
        mechanicKind: "trip",
        triggerPt: "Pós-acerto da mordida (ação livre, sem toque/AoO/contra-derrubada)",
        allowedAttackIds: ["bite"],
        limitsPt: "Médio; NÃO é Agarrar Aprimorado.",
        scalingFormula: "str-size-opposed-trip",
        scalingFormulaPt: "1d20 + mod FOR efetivo do herói + mod tamanho, sem BBA.",
        grantedByWildShape: true,
        grantedByPolymorph: true,
        runtimeStatus: "executable-confirmed",
        sourceRef: "MM 3.5 p. 278",
        sourceAvailableLocally: true,
      },
    ],
  },

  // ==================== URSOS ====================
  {
    canonicalId: "bear-black",
    family: "bear",
    formNamePt: "Urso negro",
    creatureType: "Animal",
    size: "medium",
    hd: 3,
    wildShapeMinDruidLevel: 5,
    polymorphMinCasterLevel: 7,
    canonicalAttackIds: ["claw-left", "claw-right", "bite"],
    sourceRef: "MM 3.5 p. 285 / SRD 3.5",
    sourceAvailableLocally: true,
    abilities: [
      {
        id: "bear-black-scent",
        namePt: "Faro (Ext)",
        origin: "ex-special-quality",
        mechanicKind: "scent",
        triggerPt: "Passiva (qualidade especial)",
        allowedAttackIds: [],
        limitsPt: "Urso Negro NÃO possui Agarrar Aprimorado nem ataques especiais Ext; Faro é qualidade excluída.",
        scalingFormula: "none",
        scalingFormulaPt: "N/A",
        grantedByWildShape: false,
        grantedByPolymorph: false,
        runtimeStatus: "excluded-by-rule",
        sourceRef: "MM 3.5 p. 285",
        sourceAvailableLocally: true,
      },
    ],
  },
  {
    canonicalId: "bear-brown",
    family: "bear",
    formNamePt: "Urso pardo",
    creatureType: "Animal",
    size: "large",
    hd: 6,
    wildShapeMinDruidLevel: 8,
    polymorphMinCasterLevel: 7,
    canonicalAttackIds: ["claw-left", "claw-right", "bite"],
    sourceRef: "MM 3.5 p. 285 / SRD 3.5",
    sourceAvailableLocally: true,
    abilities: [
      {
        id: "bear-brown-improved-grab",
        namePt: "Agarrar Aprimorado (Ext)",
        origin: "ex-special-attack",
        specId: "bear-brown-improved-grab",
        mechanicKind: "improved-grab",
        triggerPt: "Pós-acerto somente de Garra (esquerda ou direita) — NÃO na mordida",
        allowedAttackIds: ["claw-left", "claw-right"],
        limitsPt: "Alvo Médio ou menor (1 categoria menor que Grande); ação livre sem AoO; modo membro (-20) permitido (MM p. 306).",
        scalingFormula: "bab-str-size-grapple",
        scalingFormulaPt: "1d20 + BBA do herói + mod FOR efetivo + 4 (Grande) [+4 se Agarrar Aprimorado].",
        grantedByWildShape: true,
        grantedByPolymorph: true,
        runtimeStatus: "data-supported-pending-phase-b",
        sourceRef: "MM 3.5 p. 285, p. 306",
        sourceAvailableLocally: true,
        gapNotePt: "Deriva spec seguro e dispara no motor; Fase B/P3 fecha confirmação do dono e seletor normal/membro (-20) na ActionBar.",
      },
      {
        id: "bear-brown-scent",
        namePt: "Faro (Ext)",
        origin: "ex-special-quality",
        mechanicKind: "scent",
        triggerPt: "Passiva (qualidade especial)",
        allowedAttackIds: [],
        limitsPt: "Qualidade especial — excluída em Forma Selvagem e Metamorfose.",
        scalingFormula: "none",
        scalingFormulaPt: "N/A",
        grantedByWildShape: false,
        grantedByPolymorph: false,
        runtimeStatus: "excluded-by-rule",
        sourceRef: "MM 3.5 p. 285, p. 307",
        sourceAvailableLocally: true,
      },
    ],
  },
  {
    canonicalId: "bear-polar",
    family: "bear",
    formNamePt: "Urso polar",
    creatureType: "Animal",
    size: "large",
    hd: 8,
    wildShapeMinDruidLevel: 8,
    polymorphMinCasterLevel: 8,
    canonicalAttackIds: ["claw-left", "claw-right", "bite"],
    sourceRef: "MM 3.5 p. 285 / SRD 3.5",
    sourceAvailableLocally: true,
    abilities: [
      {
        id: "bear-polar-improved-grab",
        namePt: "Agarrar Aprimorado (Ext)",
        origin: "ex-special-attack",
        specId: "bear-polar-improved-grab",
        mechanicKind: "improved-grab",
        triggerPt: "Pós-acerto somente de Garra (esquerda ou direita) — NÃO na mordida",
        allowedAttackIds: ["claw-left", "claw-right"],
        limitsPt: "Alvo Médio ou menor (1 categoria menor que Grande); ação livre sem AoO; modo membro (-20) permitido (MM p. 306).",
        scalingFormula: "bab-str-size-grapple",
        scalingFormulaPt: "1d20 + BBA do herói + mod FOR efetivo + 4 (Grande).",
        grantedByWildShape: true,
        grantedByPolymorph: true,
        runtimeStatus: "data-supported-pending-phase-b",
        sourceRef: "MM 3.5 p. 285, p. 306",
        sourceAvailableLocally: true,
        gapNotePt: "Fase B/P3 fecha prompt opcional e seletor normal/membro (-20) na ActionBar.",
      },
    ],
  },
  {
    canonicalId: "dire-bear",
    family: "bear",
    formNamePt: "Urso atroz",
    creatureType: "Animal",
    size: "large",
    hd: 12,
    wildShapeMinDruidLevel: 12,
    polymorphMinCasterLevel: 12,
    canonicalAttackIds: ["claw-left", "claw-right", "bite"],
    sourceRef: "MM 3.5 p. 19 / SRD 3.5",
    sourceAvailableLocally: true,
    abilities: [
      {
        id: "dire-bear-improved-grab",
        namePt: "Agarrar Aprimorado (Ext)",
        origin: "ex-special-attack",
        specId: "dire-bear-improved-grab",
        mechanicKind: "improved-grab",
        triggerPt: "Pós-acerto somente de Garra (esquerda ou direita) — NÃO na mordida",
        allowedAttackIds: ["claw-left", "claw-right"],
        limitsPt: "Exige Druida 12+ (12 DV — bloqueado em Druida 8); alvo Médio ou menor; modo membro (-20) permitido.",
        scalingFormula: "bab-str-size-grapple",
        scalingFormulaPt: "1d20 + BBA do herói + mod FOR efetivo + 4 (Grande).",
        grantedByWildShape: true,
        grantedByPolymorph: true,
        runtimeStatus: "data-supported-pending-phase-b",
        sourceRef: "MM 3.5 p. 19, p. 306",
        sourceAvailableLocally: true,
        gapNotePt: "Fase B/P3 fecha prompt opcional e seletor normal/membro (-20).",
      },
    ],
  },

  // ==================== FELINOS ====================
  {
    canonicalId: "lion",
    family: "feline",
    formNamePt: "Leão",
    creatureType: "Animal",
    size: "large",
    hd: 5,
    wildShapeMinDruidLevel: 8,
    polymorphMinCasterLevel: 7,
    canonicalAttackIds: ["claw-left", "claw-right", "bite"],
    sourceRef: "MM 3.5 p. 279 / SRD 3.5",
    sourceAvailableLocally: true,
    abilities: [
      {
        id: "lion-pounce",
        namePt: "Bote (Ext)",
        origin: "ex-special-attack",
        specId: "lion-pounce",
        mechanicKind: "pounce",
        triggerPt: "Ao fim de Investida legal (ação de rodada completa)",
        allowedAttackIds: ["claw-left", "claw-right", "bite"],
        limitsPt: "Somente em Investida legal; nunca ataque extra em turno comum. Sem Rasgar automatizado até Fase B.",
        scalingFormula: "none",
        scalingFormulaPt: "Rotina completa de ataques naturais do herói com +2 de Investida.",
        grantedByWildShape: true,
        grantedByPolymorph: true,
        runtimeStatus: "data-supported-pending-phase-b",
        sourceRef: "MM 3.5 p. 279, p. 308",
        sourceAvailableLocally: true,
        gapNotePt: "Ataque total na investida ativo; inclusão dos 2 ataques de Rasgar (Rake) exige Fase B.",
      },
      {
        id: "lion-improved-grab",
        namePt: "Agarrar Aprimorado (Ext)",
        origin: "ex-special-attack",
        specId: "lion-improved-grab",
        mechanicKind: "improved-grab",
        triggerPt: "Pós-acerto SOMENTE da Mordida — NÃO nas garras",
        allowedAttackIds: ["bite"],
        limitsPt: "Alvo Médio ou menor (1 categoria menor que Grande).",
        scalingFormula: "bab-str-size-grapple",
        scalingFormulaPt: "1d20 + BBA do herói + mod FOR efetivo + 4 (Grande).",
        grantedByWildShape: true,
        grantedByPolymorph: true,
        runtimeStatus: "executable-confirmed",
        sourceRef: "MM 3.5 p. 279",
        sourceAvailableLocally: true,
        gapNotePt: "Fase B/P3: prompt opcional do dono e encadeamento com Rasgar.",
      },
      {
        id: "lion-rake",
        namePt: "Rasgar (Ext)",
        origin: "ex-special-attack",
        mechanicKind: "rake",
        triggerPt: "Durante Bote em investida OU iniciando o turno já agarrando o alvo (nunca na 1ª rodada de agarrão comum)",
        allowedAttackIds: [],
        limitsPt: "2 ataques extras das patas traseiras sem penalidade -4 de agarrar (1d4 + 0,5×mod FOR do herói).",
        scalingFormula: "rake-str-0.5x",
        scalingFormulaPt: "2× (1d4 + floor(0,5 × mod FOR efetivo do herói)), bônus de ataque corpo a corpo primário do herói.",
        grantedByWildShape: true,
        grantedByPolymorph: true,
        runtimeStatus: "data-supported-pending-phase-b",
        sourceRef: "MM 3.5 p. 279, p. 316",
        sourceAvailableLocally: true,
        gapNotePt: "Requer kind `rake` nos tipos compartilhados e máquina de estados da Fase B.",
      },
    ],
  },
  {
    canonicalId: "dire-lion",
    family: "feline",
    formNamePt: "Leão atroz",
    creatureType: "Animal",
    size: "large",
    hd: 8,
    wildShapeMinDruidLevel: 8,
    polymorphMinCasterLevel: 8,
    canonicalAttackIds: ["claw-left", "claw-right", "bite"],
    sourceRef: "MM 3.5 pp. 16-17 / SRD 3.5",
    sourceAvailableLocally: true,
    abilities: [
      {
        id: "dire-lion-pounce",
        namePt: "Bote (Ext)",
        origin: "ex-special-attack",
        specId: "dire-lion-pounce",
        mechanicKind: "pounce",
        triggerPt: "Ao fim de Investida legal (ação de rodada completa)",
        allowedAttackIds: ["claw-left", "claw-right", "bite"],
        limitsPt: "Somente em Investida legal; sem Foco em Arma (+1) copiado do monstro; Rasgar pendente Fase B.",
        scalingFormula: "none",
        scalingFormulaPt: "Rotina completa de ataques naturais do herói com +2 de Investida.",
        grantedByWildShape: true,
        grantedByPolymorph: true,
        runtimeStatus: "data-supported-pending-phase-b",
        sourceRef: "MM 3.5 p. 17",
        sourceAvailableLocally: true,
        gapNotePt: "Inclusão dos 2 ataques de Rasgar (1d6 + 0,5×FOR) depende da Fase B.",
      },
      {
        id: "dire-lion-improved-grab",
        namePt: "Agarrar Aprimorado (Ext)",
        origin: "ex-special-attack",
        specId: "dire-lion-improved-grab",
        mechanicKind: "improved-grab",
        triggerPt: "Pós-acerto SOMENTE da Mordida — NÃO nas garras",
        allowedAttackIds: ["bite"],
        limitsPt: "Alvo Médio ou menor (1 categoria menor que Grande).",
        scalingFormula: "bab-str-size-grapple",
        scalingFormulaPt: "1d20 + BBA do herói + mod FOR efetivo + 4 (Grande).",
        grantedByWildShape: true,
        grantedByPolymorph: true,
        runtimeStatus: "data-supported-pending-phase-b",
        sourceRef: "MM 3.5 p. 17",
        sourceAvailableLocally: true,
        gapNotePt: "Fase B/P3: confirmação do dono, modo membro (-20) e Rasgar.",
      },
      {
        id: "dire-lion-rake",
        namePt: "Rasgar (Ext)",
        origin: "ex-special-attack",
        mechanicKind: "rake",
        triggerPt: "Durante Bote em investida OU iniciando turno já agarrado",
        allowedAttackIds: [],
        limitsPt: "2 ataques extras das patas traseiras (1d6 + 0,5×mod FOR efetivo).",
        scalingFormula: "rake-str-0.5x",
        scalingFormulaPt: "2× (1d6 + floor(0,5 × mod FOR efetivo do herói)).",
        grantedByWildShape: true,
        grantedByPolymorph: true,
        runtimeStatus: "data-supported-pending-phase-b",
        sourceRef: "MM 3.5 p. 17, p. 316",
        sourceAvailableLocally: true,
        gapNotePt: "Requer kind `rake` e máquina de estados da Fase B.",
      },
    ],
  },
  {
    canonicalId: "leopard",
    family: "feline",
    formNamePt: "Leopardo",
    creatureType: "Animal",
    size: "medium",
    hd: 3,
    wildShapeMinDruidLevel: 5,
    polymorphMinCasterLevel: 7,
    canonicalAttackIds: ["bite", "claw-left", "claw-right"],
    sourceRef: "MM 3.5 pp. 279-280 / SRD 3.5",
    sourceAvailableLocally: true,
    abilities: [
      {
        id: "leopard-pounce",
        namePt: "Bote (Ext)",
        origin: "ex-special-attack",
        specId: "leopard-pounce",
        mechanicKind: "pounce",
        triggerPt: "Ao fim de Investida legal",
        allowedAttackIds: ["bite", "claw-left", "claw-right"],
        limitsPt: "Mordida primária + 2 garras secundárias (-5); Rasgar pendente Fase B.",
        scalingFormula: "none",
        scalingFormulaPt: "Rotina completa de ataques naturais do herói com +2 de Investida.",
        grantedByWildShape: true,
        grantedByPolymorph: true,
        runtimeStatus: "data-supported-pending-phase-b",
        sourceRef: "MM 3.5 p. 280",
        sourceAvailableLocally: true,
        gapNotePt: "Inclusão dos 2 ataques de Rasgar (1d3 + 0,5×FOR) depende da Fase B.",
      },
      {
        id: "leopard-improved-grab",
        namePt: "Agarrar Aprimorado (Ext)",
        origin: "ex-special-attack",
        specId: "leopard-improved-grab",
        mechanicKind: "improved-grab",
        triggerPt: "Pós-acerto SOMENTE da Mordida — NÃO nas garras",
        allowedAttackIds: ["bite"],
        limitsPt: "Alvo Pequeno ou menor (1 categoria menor que Médio).",
        scalingFormula: "bab-str-size-grapple",
        scalingFormulaPt: "1d20 + BBA do herói + mod FOR efetivo.",
        grantedByWildShape: true,
        grantedByPolymorph: true,
        runtimeStatus: "executable-confirmed",
        sourceRef: "MM 3.5 p. 280",
        sourceAvailableLocally: true,
      },
      {
        id: "leopard-rake",
        namePt: "Rasgar (Ext)",
        origin: "ex-special-attack",
        mechanicKind: "rake",
        triggerPt: "Durante Bote em investida OU iniciando turno já agarrado",
        allowedAttackIds: [],
        limitsPt: "2 ataques extras das patas traseiras (1d3 + 0,5×mod FOR efetivo).",
        scalingFormula: "rake-str-0.5x",
        scalingFormulaPt: "2× (1d3 + floor(0,5 × mod FOR efetivo do herói)).",
        grantedByWildShape: true,
        grantedByPolymorph: true,
        runtimeStatus: "data-supported-pending-phase-b",
        sourceRef: "MM 3.5 p. 280, p. 316",
        sourceAvailableLocally: true,
        gapNotePt: "Requer kind `rake` e máquina de estados da Fase B.",
      },
    ],
  },
  {
    canonicalId: "tiger",
    family: "feline",
    formNamePt: "Tigre",
    creatureType: "Animal",
    size: "large",
    hd: 6,
    wildShapeMinDruidLevel: 8,
    polymorphMinCasterLevel: 7,
    canonicalAttackIds: ["claw-left", "claw-right", "bite"],
    sourceRef: "MM 3.5 p. 284 / SRD 3.5",
    sourceAvailableLocally: true,
    abilities: [
      {
        id: "tiger-pounce",
        namePt: "Bote (Ext)",
        origin: "ex-special-attack",
        specId: "tiger-pounce",
        mechanicKind: "pounce",
        triggerPt: "Ao fim de Investida legal",
        allowedAttackIds: ["claw-left", "claw-right", "bite"],
        limitsPt: "Somente em Investida legal; Rasgar pendente Fase B.",
        scalingFormula: "none",
        scalingFormulaPt: "Rotina completa de ataques naturais do herói com +2 de Investida.",
        grantedByWildShape: true,
        grantedByPolymorph: true,
        runtimeStatus: "data-supported-pending-phase-b",
        sourceRef: "MM 3.5 p. 284",
        sourceAvailableLocally: true,
        gapNotePt: "Inclusão dos 2 ataques de Rasgar (1d8 + 0,5×FOR) depende da Fase B.",
      },
      {
        id: "tiger-improved-grab",
        namePt: "Agarrar Aprimorado (Ext)",
        origin: "ex-special-attack",
        specId: "tiger-improved-grab",
        mechanicKind: "improved-grab",
        triggerPt: "Pós-acerto de Garra (esquerda/direita) OU Mordida (verificado MM 3.5 p. 284)",
        allowedAttackIds: ["claw-left", "claw-right", "bite"],
        limitsPt: "Alvo Médio ou menor (1 categoria menor que Grande).",
        scalingFormula: "bab-str-size-grapple",
        scalingFormulaPt: "1d20 + BBA do herói + mod FOR efetivo + 4 (Grande).",
        grantedByWildShape: true,
        grantedByPolymorph: true,
        runtimeStatus: "executable-confirmed",
        sourceRef: "MM 3.5 p. 284",
        sourceAvailableLocally: true,
      },
      {
        id: "tiger-rake",
        namePt: "Rasgar (Ext)",
        origin: "ex-special-attack",
        mechanicKind: "rake",
        triggerPt: "Durante Bote em investida OU iniciando turno já agarrado",
        allowedAttackIds: [],
        limitsPt: "2 ataques extras das patas traseiras (1d8 + 0,5×mod FOR efetivo).",
        scalingFormula: "rake-str-0.5x",
        scalingFormulaPt: "2× (1d8 + floor(0,5 × mod FOR efetivo do herói)).",
        grantedByWildShape: true,
        grantedByPolymorph: true,
        runtimeStatus: "data-supported-pending-phase-b",
        sourceRef: "MM 3.5 p. 284, p. 316",
        sourceAvailableLocally: true,
        gapNotePt: "Requer kind `rake` e máquina de estados da Fase B.",
      },
    ],
  },
  {
    canonicalId: "dire-tiger",
    family: "feline",
    formNamePt: "Tigre atroz",
    creatureType: "Animal",
    size: "large",
    hd: 16,
    wildShapeMinDruidLevel: 16,
    polymorphMinCasterLevel: null, // 16 DV > teto 15 DV de Metamorfose!
    canonicalAttackIds: ["claw-left", "claw-right", "bite"],
    sourceRef: "MM 3.5 p. 18 / SRD 3.5",
    sourceAvailableLocally: true,
    abilities: [
      {
        id: "dire-tiger-pounce",
        namePt: "Bote (Ext)",
        origin: "ex-special-attack",
        specId: "dire-tiger-pounce",
        mechanicKind: "pounce",
        triggerPt: "Ao fim de Investida legal",
        allowedAttackIds: ["claw-left", "claw-right", "bite"],
        limitsPt: "Exige Druida 16+ (16 DV — excede teto 15 DV de Metamorfose); Rasgar pendente Fase B.",
        scalingFormula: "none",
        scalingFormulaPt: "Rotina completa de ataques naturais do herói com +2 de Investida.",
        grantedByWildShape: true,
        grantedByPolymorph: false,
        runtimeStatus: "data-supported-pending-phase-b",
        sourceRef: "MM 3.5 p. 18",
        sourceAvailableLocally: true,
      },
      {
        id: "dire-tiger-improved-grab",
        namePt: "Agarrar Aprimorado (Ext)",
        origin: "ex-special-attack",
        specId: "dire-tiger-improved-grab",
        mechanicKind: "improved-grab",
        triggerPt: "Pós-acerto de Garra (esquerda/direita) OU Mordida (verificado MM 3.5 p. 18)",
        allowedAttackIds: ["claw-left", "claw-right", "bite"],
        limitsPt: "Alvo Médio ou menor; 16 DV bloqueado em Druida 8 e em Metamorfose.",
        scalingFormula: "bab-str-size-grapple",
        scalingFormulaPt: "1d20 + BBA do herói + mod FOR efetivo + 4 (Grande).",
        grantedByWildShape: true,
        grantedByPolymorph: false,
        runtimeStatus: "data-supported-pending-phase-b",
        sourceRef: "MM 3.5 p. 18",
        sourceAvailableLocally: true,
      },
      {
        id: "dire-tiger-rake",
        namePt: "Rasgar (Ext)",
        origin: "ex-special-attack",
        mechanicKind: "rake",
        triggerPt: "Durante Bote em investida OU iniciando turno já agarrado",
        allowedAttackIds: [],
        limitsPt: "2 ataques extras das patas traseiras (2d4 + 0,5×mod FOR efetivo).",
        scalingFormula: "rake-str-0.5x",
        scalingFormulaPt: "2× (2d4 + floor(0,5 × mod FOR efetivo do herói)).",
        grantedByWildShape: true,
        grantedByPolymorph: false,
        runtimeStatus: "data-supported-pending-phase-b",
        sourceRef: "MM 3.5 p. 18, p. 316",
        sourceAvailableLocally: true,
        gapNotePt: "Requer kind `rake` e máquina de estados da Fase B.",
      },
    ],
  },
  {
    canonicalId: "cheetah",
    family: "feline",
    formNamePt: "Guepardo",
    creatureType: "Animal",
    size: "medium",
    hd: 3,
    wildShapeMinDruidLevel: 5,
    polymorphMinCasterLevel: 7,
    canonicalAttackIds: ["bite", "claw-left", "claw-right"],
    sourceRef: "MM 3.5 pp. 277-278 / SRD 3.5",
    sourceAvailableLocally: true,
    abilities: [
      {
        id: "cheetah-trip",
        namePt: "Derrubar (Ext)",
        origin: "ex-special-attack",
        specId: "cheetah-trip",
        mechanicKind: "trip",
        triggerPt: "Pós-acerto de Mordida OU Garra (MM 3.5 p. 278 / d20srd)",
        allowedAttackIds: ["bite", "claw-left", "claw-right"],
        limitsPt: "Ação livre sem toque/AoO/contra-derrubada; NÃO possui Bote, Rasgar nem Agarrar Aprimorado.",
        scalingFormula: "str-size-opposed-trip",
        scalingFormulaPt: "1d20 + mod FOR efetivo do herói + mod tamanho, sem BBA.",
        grantedByWildShape: true,
        grantedByPolymorph: true,
        runtimeStatus: "data-supported-pending-phase-b",
        sourceRef: "MM 3.5 p. 278 / d20srd",
        sourceAvailableLocally: true,
      },
      {
        id: "cheetah-sprint",
        namePt: "Impulso / Sprint (Ext)",
        origin: "ex-special-quality",
        mechanicKind: "sprint",
        triggerPt: "1/hora em investida (10× deslocamento) — listado em Qualidades Especiais no SRD/MM",
        allowedAttackIds: [],
        limitsPt: "Qualidade especial — excluída em Forma Selvagem e Metamorfose.",
        scalingFormula: "none",
        scalingFormulaPt: "N/A",
        grantedByWildShape: false,
        grantedByPolymorph: false,
        runtimeStatus: "excluded-by-rule",
        sourceRef: "MM 3.5 p. 278 / SRD 3.5",
        sourceAvailableLocally: true,
      },
    ],
  },

  // ==================== DINOSSAUROS ====================
  {
    canonicalId: "fleshraker",
    family: "dinosaur",
    formNamePt: "Fleshraker (Dinossauro)",
    creatureType: "Animal",
    size: "medium",
    hd: 4,
    wildShapeMinDruidLevel: 5,
    polymorphMinCasterLevel: 7,
    canonicalAttackIds: ["claw-left", "claw-right", "bite", "tail"],
    sourceRef: "Monster Manual III pp. 40–41 (fotografias primárias fornecidas pelo Mestre em 27/12; não armazenadas no repo)",
    sourceAvailableLocally: false,
    abilities: [
      {
        id: "fleshraker-poison",
        namePt: "Veneno de Fleshraker (Ext)",
        origin: "ex-special-attack",
        specId: "fleshraker-poison",
        mechanicKind: "poison",
        triggerPt: "Pós-acerto de Garra esquerda, Garra direita ou Cauda — NUNCA na Mordida",
        allowedAttackIds: ["claw-left", "claw-right", "tail"],
        limitsPt: "Fortitude anula; 1d6 dano de Destreza inicial (segundo TR 1 min apenas treino local isolado); imunes: mortos-vivos/constructos/imunidade a veneno. Companion Dino calcula sua própria CD por DV animais.",
        scalingFormula: "poison-fort-hd-con",
        scalingFormulaPt: "CD Fort = 10 + floor(DV do ator / 2) + mod CON efetivo (ex.: monstro 4 DV = 14; Dino 6 DV = 15; Druida 8 = 16; Druida 8/Metamorfo 5 CON 19 = 20).",
        grantedByWildShape: true,
        grantedByPolymorph: true,
        runtimeStatus: "executable-confirmed",
        sourceRef: "MM III p. 40 (anotado no catálogo) + MM 3.5 p. 317 (fórmula de CD)",
        sourceAvailableLocally: false,
        gapNotePt: "Dano secundário 1d6 DES após 10 rodadas em piloto de treino local; persistência entre encontros e homologação dos demais modos pendentes.",
      },
      {
        id: "fleshraker-leaping-pounce",
        namePt: "Bote Saltador / Leaping Pounce (Ext)",
        origin: "ex-special-attack",
        specId: "fleshraker-leaping-pounce",
        mechanicKind: "leaping-pounce",
        triggerPt: "Investida legal: full attack natural e um Rasgar. Acerto e dano contra alvo igual/menor autorizam cadeia trip/grapple/pin. Derrubar em piloto de treino local.",
        allowedAttackIds: [],
        limitsPt: "Não combinar mordida e cauda contra o mesmo oponente na rodada. Trip sem AoO/contra-trip, somente em treino local isolado sem reações/rolagens pendentes; grapple/pin nesta fase só entre corpos originais de uma célula (forma selvagem continua manual).",
        scalingFormula: "none",
        scalingFormulaPt: "Ataques derivados da ficha real e geometria canônica da investida.",
        grantedByWildShape: true,
        grantedByPolymorph: true,
        runtimeStatus: "data-supported-pending-phase-b",
        sourceRef: "MM III p. 40, fotografia primária fornecida pelo Mestre",
        sourceAvailableLocally: false,
        gapNotePt: "Carga + rake; P3 Derrubar em treino local. Agarrar/Imobilizar e sobreposição em piloto local de corpos originais, não forma selvagem. Demais modos e dano subsequente contra alvo pinned pendentes.",
      },
      {
        id: "fleshraker-rake",
        namePt: "Rasgar / Rake (Ext)",
        origin: "ex-special-attack",
        mechanicKind: "rake",
        triggerPt: "Um Rasgar durante Bote Saltador; dano automático em rodada posterior mediante grapple contra alvo pinned ainda manual.",
        allowedAttackIds: [],
        limitsPt: "Rasgar isolado não é ataque básico nem injeta veneno; +2 e 1d6+2 na ficha-base.",
        scalingFormula: "rake-str-0.5x",
        scalingFormulaPt: "Âncora impressa +2/1d6+2: BBA/FOR/tamanho canônicos e delta de meia FOR.",
        grantedByWildShape: true,
        grantedByPolymorph: true,
        runtimeStatus: "data-supported-pending-phase-b",
        sourceRef: "MM III p. 40, fotografia primária fornecida pelo Mestre",
        sourceAvailableLocally: false,
        gapNotePt: "Um rake na carga implementado; dano automático subsequente contra alvo pinned ainda não implementado.",
      },
    ],
  },
  {
    canonicalId: "deinonychus",
    family: "dinosaur",
    formNamePt: "Deinonychus",
    creatureType: "Animal",
    size: "medium",
    hd: 4,
    wildShapeMinDruidLevel: 5,
    polymorphMinCasterLevel: 7,
    canonicalAttackIds: ["talons", "foreclaw-left", "foreclaw-right", "bite"],
    sourceRef: "MM 3.5 p. 74 + Errata SRD 3.5 (Médio, 4 DV, alcance 5 pés)",
    sourceAvailableLocally: true,
    abilities: [
      {
        id: "deinonychus-pounce",
        namePt: "Bote (Ext)",
        origin: "ex-special-attack",
        specId: "deinonychus-pounce",
        mechanicKind: "pounce",
        triggerPt: "Ao fim de Investida legal (executa rotina total: garras dos pés + 2 garras dianteiras + mordida)",
        allowedAttackIds: ["talons", "foreclaw-left", "foreclaw-right", "bite"],
        limitsPt: "Somente em Investida legal; Deinonychus NÃO possui Rasgar nem Veneno no SRD 3.5.",
        scalingFormula: "none",
        scalingFormulaPt: "Rotina completa de ataques naturais do herói com +2 de Investida.",
        grantedByWildShape: true,
        grantedByPolymorph: true,
        runtimeStatus: "data-supported-pending-phase-b",
        sourceRef: "MM 3.5 p. 74 / SRD 3.5",
        sourceAvailableLocally: true,
        gapNotePt: "Badge mantido em `partial` até verificação ponta-a-ponta e UX da Fase B.",
      },
    ],
  },
  {
    canonicalId: "megaraptor",
    family: "dinosaur",
    formNamePt: "Megaraptor",
    creatureType: "Animal",
    size: "large",
    hd: 8,
    wildShapeMinDruidLevel: 8,
    polymorphMinCasterLevel: 8,
    canonicalAttackIds: ["talons", "foreclaw-left", "foreclaw-right", "bite"],
    sourceRef: "MM 3.5 p. 75 + Errata SRD 3.5 (Grande, 8 DV, alcance 5 pés)",
    sourceAvailableLocally: true,
    abilities: [
      {
        id: "megaraptor-pounce",
        namePt: "Bote (Ext)",
        origin: "ex-special-attack",
        specId: "megaraptor-pounce",
        mechanicKind: "pounce",
        triggerPt: "Ao fim de Investida legal (executa rotina total: garras dos pés + 2 garras dianteiras + mordida)",
        allowedAttackIds: ["talons", "foreclaw-left", "foreclaw-right", "bite"],
        limitsPt: "Somente em Investida legal; Megaraptor NÃO possui Rasgar nem Veneno no SRD 3.5.",
        scalingFormula: "none",
        scalingFormulaPt: "Rotina completa de ataques naturais do herói com +2 de Investida.",
        grantedByWildShape: true,
        grantedByPolymorph: true,
        runtimeStatus: "data-supported-pending-phase-b",
        sourceRef: "MM 3.5 p. 75 / SRD 3.5",
        sourceAvailableLocally: true,
        gapNotePt: "Badge mantido em `partial` até verificação ponta-a-ponta e UX da Fase B.",
      },
    ],
  },

  // ==================== SÍMIOS ====================
  {
    canonicalId: "dire-ape",
    family: "ape",
    formNamePt: "Gorila atroz",
    creatureType: "Animal",
    size: "large",
    hd: 5,
    wildShapeMinDruidLevel: 8,
    polymorphMinCasterLevel: 7,
    canonicalAttackIds: ["claw-left", "claw-right", "bite"],
    sourceRef: "MM 3.5 p. 16 / SRD 3.5",
    sourceAvailableLocally: true,
    abilities: [
      {
        id: "dire-ape-rend",
        namePt: "Dilacerar (Ext)",
        origin: "ex-special-attack",
        specId: "dire-ape-rend",
        mechanicKind: "rend",
        triggerPt: "Uma única vez por alvo quando AMBAS as garras (esquerda e direita) acertam o MESMO alvo na rotina",
        allowedAttackIds: ["claw-left", "claw-right"],
        limitsPt: "Não dispara com 1 garra, miss, alvos distintos, mordida ou arma mórfica nova.",
        scalingFormula: "rend-str-1.5x",
        scalingFormulaPt: "2d6 + floor(1,5 × mod FOR efetivo do herói) (SRD 3.5: base FOR 22 -> 2d6+9; Warshaper FOR 26 -> 2d6+12).",
        grantedByWildShape: true,
        grantedByPolymorph: true,
        runtimeStatus: "data-supported-pending-phase-b",
        sourceRef: "MM 3.5 p. 16 / SRD 3.5",
        sourceAvailableLocally: true,
        gapNotePt: "Escala dinâmica pronta na Fase A; máquina de estados sob interrupções/UI completa na Fase B.",
      },
    ],
  },

  // ==================== TROLLS (GIGANTES — SOMENTE METAMORFOSE, NUNCA FORMA SELVAGEM ANIMAL) ====================
  {
    canonicalId: "troll",
    family: "giant",
    formNamePt: "Troll",
    creatureType: "Giant",
    size: "large",
    hd: 6,
    wildShapeMinDruidLevel: null, // Gigante — NUNCA Forma Selvagem animal
    polymorphMinCasterLevel: 7,
    canonicalAttackIds: ["claw-left", "claw-right", "bite"],
    sourceRef: "MM 3.5 pp. 246-247 / SRD 3.5",
    sourceAvailableLocally: true,
    abilities: [
      {
        id: "troll-rend",
        namePt: "Dilacerar (Ext)",
        origin: "ex-special-attack",
        specId: "troll-rend",
        mechanicKind: "rend",
        triggerPt: "Uma única vez por alvo quando AMBAS as garras (esquerda e direita) acertam o MESMO alvo na rotina",
        allowedAttackIds: ["claw-left", "claw-right"],
        limitsPt: "Apenas Metamorfose (NC 7+, alvo 6+ DV); não dispara com mordida, 1 garra, alvos distintos ou arma mórfica nova.",
        scalingFormula: "rend-str-1.5x",
        scalingFormulaPt: "2d6 + floor(1,5 × mod FOR efetivo do herói) (MM 3.5 p. 247: base FOR 23 -> 2d6+9).",
        grantedByWildShape: false,
        grantedByPolymorph: true,
        runtimeStatus: "data-supported-pending-phase-b",
        sourceRef: "MM 3.5 pp. 246-247",
        sourceAvailableLocally: true,
        gapNotePt: "Escala dinâmica pela FOR do herói pronta na Fase A; hardening de máquina de estados e UI na Fase B.",
      },
      {
        id: "troll-regeneration",
        namePt: "Regeneração 5 (Ext)",
        origin: "ex-special-quality",
        specId: "troll-regeneration",
        mechanicKind: "regeneration",
        triggerPt: "Passiva (qualidade especial)",
        allowedAttackIds: [],
        limitsPt: "Qualidade especial extraordinária — JAMAIS concedida por Metamorfose (PHB p. 219 / MM p. 307).",
        scalingFormula: "none",
        scalingFormulaPt: "N/A (excluída por regra)",
        grantedByWildShape: false,
        grantedByPolymorph: false,
        runtimeStatus: "excluded-by-rule",
        sourceRef: "MM 3.5 p. 246, p. 307, p. 317 / PHB 3.5 p. 219",
        sourceAvailableLocally: true,
      },
    ],
  },
  {
    canonicalId: "cave-troll",
    family: "giant",
    formNamePt: "Troll das Cavernas",
    creatureType: "Giant",
    size: "large",
    hd: 9,
    wildShapeMinDruidLevel: null, // Gigante 9 DV — NUNCA Forma Selvagem animal
    polymorphMinCasterLevel: 9,
    canonicalAttackIds: ["claw-left", "claw-right", "bite"],
    sourceRef: "Monster Manual III pp. 177-178 (livro ausente em livros/)",
    sourceAvailableLocally: false,
    abilities: [
      {
        id: "cave-troll-improved-grab",
        namePt: "Agarrar Aprimorado (Ext) — escopo de arma pendente de auditoria MM III",
        origin: "ex-special-attack",
        specId: "cave-troll-improved-grab",
        mechanicKind: "improved-grab",
        triggerPt: "Overlay atual aplica em claw-left, claw-right e bite — NÃO alterado sem confirmação MM III pp. 177-178",
        allowedAttackIds: ["claw-left", "claw-right", "bite"],
        limitsPt: "Apenas Metamorfose (NC 9+ e DV do alvo 9+); bloqueado em Forma Selvagem animal. Escopo exato (só garras vs garras+mordida) pendente de conferência MM III.",
        scalingFormula: "bab-str-size-grapple",
        scalingFormulaPt: "1d20 + BBA do herói + mod FOR efetivo + 4 (Grande).",
        grantedByWildShape: false,
        grantedByPolymorph: true,
        runtimeStatus: "data-supported-pending-phase-b",
        sourceRef: "MM III pp. 177-178 (ausente em livros/)",
        sourceAvailableLocally: false,
        gapNotePt: "AUDITORIA PENDENTE DE FONTE: confirmar em MM III pp. 177-178 se Agarrar Aprimorado dispara apenas nas garras ou também na mordida antes de corrigir o overlay.",
      },
      {
        id: "cave-troll-rend",
        namePt: "Dilacerar / Rend (Ext)",
        origin: "ex-special-attack",
        mechanicKind: "rend",
        triggerPt: "Pendente de fonte MM III pp. 177-178 (confirmar gatilho de 2 garras e fórmula 4d6 + 1,5×FOR)",
        allowedAttackIds: ["claw-left", "claw-right"],
        limitsPt: "Não habilitado como spec executável até confirmação primária MM III + Fase B.",
        scalingFormula: "pending-source",
        scalingFormulaPt: "Pendente de fonte MM III pp. 177-178 (anotado 4d6+13 na ficha-base).",
        grantedByWildShape: false,
        grantedByPolymorph: false,
        runtimeStatus: "pending-source",
        sourceRef: "MM III pp. 177-178 (ausente em livros/)",
        sourceAvailableLocally: false,
        gapNotePt: "PENDENTE DE FONTE: MM III ausente em livros/. Não adivinhar fórmula sem conferência.",
      },
      {
        id: "cave-troll-dazing-blow",
        namePt: "Golpe Atordoante / Dazing Blow (Ext)",
        origin: "ex-special-attack",
        mechanicKind: "dazing-blow",
        triggerPt: "Pendente de fonte MM III pp. 177-178 (confirmar arma gatilho, fórmula de CD Fort, duração e limite por alvo/rodada)",
        allowedAttackIds: [],
        limitsPt: "Separado de Dilacerar; bloqueado até confirmação primária MM III + tipo/runtime Fase B.",
        scalingFormula: "pending-source",
        scalingFormulaPt: "Pendente de fonte MM III pp. 177-178 (anotado Fort CD 22 na ficha-base).",
        grantedByWildShape: false,
        grantedByPolymorph: false,
        runtimeStatus: "pending-source",
        sourceRef: "MM III pp. 177-178 (ausente em livros/)",
        sourceAvailableLocally: false,
        gapNotePt: "PENDENTE DE FONTE: MM III ausente em livros/. Requer também extensão tipada proposta para Fase B.",
      },
      {
        id: "cave-troll-pounce",
        namePt: "Bote / Pounce (Ext)",
        origin: "ex-special-attack",
        mechanicKind: "pounce",
        triggerPt: "Pendente de fonte MM III pp. 177-178",
        allowedAttackIds: [],
        limitsPt: "Não habilitado sem confirmação primária MM III.",
        scalingFormula: "pending-source",
        scalingFormulaPt: "Pendente de fonte MM III pp. 177-178.",
        grantedByWildShape: false,
        grantedByPolymorph: false,
        runtimeStatus: "pending-source",
        sourceRef: "MM III pp. 177-178 (ausente em livros/)",
        sourceAvailableLocally: false,
        gapNotePt: "PENDENTE DE FONTE: confirmar em MM III pp. 177-178 se Cave Troll realmente possui Pounce/Rake.",
      },
      {
        id: "cave-troll-rake",
        namePt: "Rasgar / Rake (Ext)",
        origin: "ex-special-attack",
        mechanicKind: "rake",
        triggerPt: "Pendente de fonte MM III pp. 177-178",
        allowedAttackIds: [],
        limitsPt: "Não habilitado sem confirmação primária MM III.",
        scalingFormula: "pending-source",
        scalingFormulaPt: "Pendente de fonte MM III pp. 177-178.",
        grantedByWildShape: false,
        grantedByPolymorph: false,
        runtimeStatus: "pending-source",
        sourceRef: "MM III pp. 177-178 (ausente em livros/)",
        sourceAvailableLocally: false,
        gapNotePt: "PENDENTE DE FONTE: confirmar em MM III pp. 177-178.",
      },
      {
        id: "cave-troll-fast-healing",
        namePt: "Cura Acelerada 8 (Ext)",
        origin: "ex-special-quality",
        specId: "cave-troll-fast-healing",
        mechanicKind: "fast-healing",
        triggerPt: "Passiva (qualidade especial — apenas na criatura base)",
        allowedAttackIds: [],
        limitsPt: "Qualidade especial extraordinária — JAMAIS concedida por Metamorfose nem Forma Selvagem (PHB p. 219 / MM p. 307).",
        scalingFormula: "none",
        scalingFormulaPt: "N/A (excluída por regra)",
        grantedByWildShape: false,
        grantedByPolymorph: false,
        runtimeStatus: "excluded-by-rule",
        sourceRef: "PHB 3.5 p. 219 / MM 3.5 p. 307, p. 309",
        sourceAvailableLocally: true,
      },
    ],
  },
  {
    canonicalId: "hill-giant",
    family: "giant",
    formNamePt: "Gigante da Colina",
    creatureType: "Giant",
    size: "large",
    hd: 12,
    wildShapeMinDruidLevel: null,
    polymorphMinCasterLevel: 12,
    canonicalAttackIds: ["slam-left", "slam-right"],
    sourceRef: "MM 3.5 p. 124 / SRD 3.5",
    sourceAvailableLocally: true,
    abilities: [],
  },
  {
    canonicalId: "ogre",
    family: "giant",
    formNamePt: "Ogro",
    creatureType: "Giant",
    size: "large",
    hd: 4,
    wildShapeMinDruidLevel: null,
    polymorphMinCasterLevel: 7,
    canonicalAttackIds: [],
    sourceRef: "MM 3.5 p. 200 / SRD 3.5",
    sourceAvailableLocally: true,
    abilities: [],
  },

  // ==================== SERPENTES & RÉPTEIS ====================
  {
    canonicalId: "constrictor-snake",
    family: "snake",
    formNamePt: "Cobra constritora",
    creatureType: "Animal",
    size: "medium",
    hd: 3,
    wildShapeMinDruidLevel: 5,
    polymorphMinCasterLevel: 7,
    canonicalAttackIds: ["bite"],
    sourceRef: "MM 3.5 p. 274 / SRD 3.5",
    sourceAvailableLocally: true,
    abilities: [
      {
        id: "constrictor-improved-grab",
        namePt: "Agarrar Aprimorado (Ext)",
        origin: "ex-special-attack",
        specId: "constrictor-improved-grab",
        mechanicKind: "improved-grab",
        triggerPt: "Pós-acerto da Mordida",
        allowedAttackIds: ["bite"],
        limitsPt: "Alvo Pequeno ou menor.",
        scalingFormula: "bab-str-size-grapple",
        scalingFormulaPt: "1d20 + BBA do herói + mod FOR efetivo.",
        grantedByWildShape: true,
        grantedByPolymorph: true,
        runtimeStatus: "executable-confirmed",
        sourceRef: "MM 3.5 p. 274",
        sourceAvailableLocally: true,
      },
      {
        id: "constrictor-constrict",
        namePt: "Constrição (Ext)",
        origin: "ex-special-attack",
        specId: "constrictor-constrict",
        mechanicKind: "constrict",
        triggerPt: "Ao vencer teste de Agarrar",
        allowedAttackIds: [],
        limitsPt: "Escala pela FOR efetiva do herói (1d3 + 1,5×mod FOR).",
        scalingFormula: "constrict-str-1.5x",
        scalingFormulaPt: "1d3 + floor(1,5 × mod FOR efetivo do herói).",
        grantedByWildShape: true,
        grantedByPolymorph: true,
        runtimeStatus: "executable-confirmed",
        sourceRef: "MM 3.5 p. 274, p. 308",
        sourceAvailableLocally: true,
      },
    ],
  },
  {
    canonicalId: "constrictor-snake-giant",
    family: "snake",
    formNamePt: "Cobra constritora gigante",
    creatureType: "Animal",
    size: "huge",
    hd: 11,
    wildShapeMinDruidLevel: 15, // Enorme exige Druida 15+
    polymorphMinCasterLevel: 11,
    canonicalAttackIds: ["bite"],
    sourceRef: "MM 3.5 p. 274 / SRD 3.5",
    sourceAvailableLocally: true,
    abilities: [
      {
        id: "giant-constrictor-improved-grab",
        namePt: "Agarrar Aprimorado (Ext)",
        origin: "ex-special-attack",
        specId: "giant-constrictor-improved-grab",
        mechanicKind: "improved-grab",
        triggerPt: "Pós-acerto da Mordida",
        allowedAttackIds: ["bite"],
        limitsPt: "Enorme (Druida 15+); alvo Grande ou menor.",
        scalingFormula: "bab-str-size-grapple",
        scalingFormulaPt: "1d20 + BBA do herói + mod FOR efetivo + 8 (Enorme).",
        grantedByWildShape: true,
        grantedByPolymorph: true,
        runtimeStatus: "executable-confirmed",
        sourceRef: "MM 3.5 p. 274",
        sourceAvailableLocally: true,
      },
      {
        id: "giant-constrictor-constrict",
        namePt: "Constrição (Ext)",
        origin: "ex-special-attack",
        specId: "giant-constrictor-constrict",
        mechanicKind: "constrict",
        triggerPt: "Ao vencer teste de Agarrar",
        allowedAttackIds: [],
        limitsPt: "Escala pela FOR efetiva do herói (1d8 + 1,5×mod FOR).",
        scalingFormula: "constrict-str-1.5x",
        scalingFormulaPt: "1d8 + floor(1,5 × mod FOR efetivo do herói).",
        grantedByWildShape: true,
        grantedByPolymorph: true,
        runtimeStatus: "executable-confirmed",
        sourceRef: "MM 3.5 p. 274, p. 308",
        sourceAvailableLocally: true,
      },
    ],
  },
  {
    canonicalId: "snake-small-viper",
    family: "snake",
    formNamePt: "Víbora pequena",
    creatureType: "Animal",
    size: "small",
    hd: 1,
    wildShapeMinDruidLevel: 5,
    polymorphMinCasterLevel: 7,
    canonicalAttackIds: ["bite"],
    sourceRef: "MM 3.5 p. 275 / SRD 3.5",
    sourceAvailableLocally: true,
    abilities: [
      {
        id: "viper-small-poison",
        namePt: "Veneno de Víbora (Ext)",
        origin: "ex-special-attack",
        specId: "viper-small-poison",
        mechanicKind: "poison",
        triggerPt: "Pós-acerto da Mordida",
        allowedAttackIds: ["bite"],
        limitsPt: "1d6 Con inicial (secundário 1d6 Con após 1 min pendente Fase B).",
        scalingFormula: "poison-fort-hd-con",
        scalingFormulaPt: "CD Fort = 10 + floor(DV do herói / 2) + mod CON efetivo.",
        grantedByWildShape: true,
        grantedByPolymorph: true,
        runtimeStatus: "data-supported-pending-phase-b",
        sourceRef: "MM 3.5 p. 275, p. 317",
        sourceAvailableLocally: true,
        gapNotePt: "Dano secundário após 1 min pendente Fase B.",
      },
    ],
  },
  {
    canonicalId: "snake-tiny-viper",
    family: "snake",
    formNamePt: "Víbora miúda",
    creatureType: "Animal",
    size: "tiny",
    hd: 0.25,
    wildShapeMinDruidLevel: 11, // Miúdo exige Druida 11+
    polymorphMinCasterLevel: 7,
    canonicalAttackIds: ["bite"],
    sourceRef: "MM 3.5 pp. 274-275 / SRD 3.5",
    sourceAvailableLocally: true,
    abilities: [
      {
        id: "viper-tiny-poison",
        namePt: "Veneno de Víbora (Ext)",
        origin: "ex-special-attack",
        specId: "viper-tiny-poison",
        mechanicKind: "poison",
        triggerPt: "Pós-acerto da Mordida (alcance 0 pés)",
        allowedAttackIds: ["bite"],
        limitsPt: "Miúdo (Druida 11+); 1d6 Con inicial (secundário pendente Fase B).",
        scalingFormula: "poison-fort-hd-con",
        scalingFormulaPt: "CD Fort = 10 + floor(DV do herói / 2) + mod CON efetivo.",
        grantedByWildShape: true,
        grantedByPolymorph: true,
        runtimeStatus: "data-supported-pending-phase-b",
        sourceRef: "MM 3.5 pp. 274-275, p. 317",
        sourceAvailableLocally: true,
        gapNotePt: "Dano secundário após 1 min pendente Fase B.",
      },
    ],
  },
  {
    canonicalId: "snake-medium-viper",
    family: "snake",
    formNamePt: "Víbora média",
    creatureType: "Animal",
    size: "medium",
    hd: 2,
    wildShapeMinDruidLevel: 5,
    polymorphMinCasterLevel: 7,
    canonicalAttackIds: ["bite"],
    sourceRef: "MM 3.5 pp. 274-275 / SRD 3.5",
    sourceAvailableLocally: true,
    abilities: [
      {
        id: "viper-medium-poison",
        namePt: "Veneno de Víbora (Ext)",
        origin: "ex-special-attack",
        specId: "viper-medium-poison",
        mechanicKind: "poison",
        triggerPt: "Pós-acerto da Mordida (nunca em arma mórfica nova)",
        allowedAttackIds: ["bite"],
        limitsPt: "1d6 Con inicial (secundário 1d6 Con após 1 min pendente Fase B).",
        scalingFormula: "poison-fort-hd-con",
        scalingFormulaPt: "CD Fort = 10 + floor(DV do herói / 2) + mod CON efetivo.",
        grantedByWildShape: true,
        grantedByPolymorph: true,
        runtimeStatus: "executable-confirmed",
        sourceRef: "MM 3.5 p. 275, p. 317",
        sourceAvailableLocally: true,
        gapNotePt: "Dano secundário após 1 min pendente Fase B.",
      },
    ],
  },
  {
    canonicalId: "snake-large-viper",
    family: "snake",
    formNamePt: "Víbora grande",
    creatureType: "Animal",
    size: "large",
    hd: 3,
    wildShapeMinDruidLevel: 8,
    polymorphMinCasterLevel: 7,
    canonicalAttackIds: ["bite"],
    sourceRef: "MM 3.5 pp. 274-275 / SRD 3.5",
    sourceAvailableLocally: true,
    abilities: [
      {
        id: "viper-large-poison",
        namePt: "Veneno de Víbora (Ext)",
        origin: "ex-special-attack",
        specId: "viper-large-poison",
        mechanicKind: "poison",
        triggerPt: "Pós-acerto da Mordida",
        allowedAttackIds: ["bite"],
        limitsPt: "1d6 Con inicial (secundário pendente Fase B).",
        scalingFormula: "poison-fort-hd-con",
        scalingFormulaPt: "CD Fort = 10 + floor(DV do herói / 2) + mod CON efetivo.",
        grantedByWildShape: true,
        grantedByPolymorph: true,
        runtimeStatus: "executable-confirmed",
        sourceRef: "MM 3.5 p. 275, p. 317",
        sourceAvailableLocally: true,
      },
    ],
  },
  {
    canonicalId: "snake-huge-viper",
    family: "snake",
    formNamePt: "Víbora enorme",
    creatureType: "Animal",
    size: "huge",
    hd: 6,
    wildShapeMinDruidLevel: 15,
    polymorphMinCasterLevel: 7,
    canonicalAttackIds: ["bite"],
    sourceRef: "MM 3.5 p. 275 / SRD 3.5",
    sourceAvailableLocally: true,
    abilities: [
      {
        id: "viper-huge-poison",
        namePt: "Veneno de Víbora (Ext)",
        origin: "ex-special-attack",
        specId: "viper-huge-poison",
        mechanicKind: "poison",
        triggerPt: "Pós-acerto da Mordida",
        allowedAttackIds: ["bite"],
        limitsPt: "Enorme (Druida 15+); 1d6 Con inicial (secundário pendente Fase B).",
        scalingFormula: "poison-fort-hd-con",
        scalingFormulaPt: "CD Fort = 10 + floor(DV do herói / 2) + mod CON efetivo.",
        grantedByWildShape: true,
        grantedByPolymorph: true,
        runtimeStatus: "executable-confirmed",
        sourceRef: "MM 3.5 p. 275, p. 317",
        sourceAvailableLocally: true,
      },
    ],
  },
  {
    canonicalId: "crocodile",
    family: "reptile",
    formNamePt: "Crocodilo",
    creatureType: "Animal",
    size: "medium",
    hd: 3,
    wildShapeMinDruidLevel: 5,
    polymorphMinCasterLevel: 7,
    canonicalAttackIds: ["bite"],
    sourceRef: "MM 3.5 p. 276 / SRD 3.5",
    sourceAvailableLocally: true,
    abilities: [
      {
        id: "crocodile-improved-grab",
        namePt: "Agarrar Aprimorado (Ext)",
        origin: "ex-special-attack",
        specId: "crocodile-improved-grab",
        mechanicKind: "improved-grab",
        triggerPt: "Pós-acerto da Mordida (cauda alternativa não dispara Agarrar)",
        allowedAttackIds: ["bite"],
        limitsPt: "Alvo Pequeno ou menor.",
        scalingFormula: "bab-str-size-grapple",
        scalingFormulaPt: "1d20 + BBA do herói + mod FOR efetivo.",
        grantedByWildShape: true,
        grantedByPolymorph: true,
        runtimeStatus: "data-supported-pending-phase-b",
        sourceRef: "MM 3.5 p. 276",
        sourceAvailableLocally: true,
      },
      {
        id: "crocodile-hold-breath",
        namePt: "Prender a Respiração (Ext)",
        origin: "ex-special-quality",
        mechanicKind: "hold-breath",
        triggerPt: "Passiva (qualidade especial)",
        allowedAttackIds: [],
        limitsPt: "Qualidade especial — excluída em Forma Selvagem e Metamorfose.",
        scalingFormula: "none",
        scalingFormulaPt: "N/A",
        grantedByWildShape: false,
        grantedByPolymorph: false,
        runtimeStatus: "excluded-by-rule",
        sourceRef: "MM 3.5 p. 276, p. 307",
        sourceAvailableLocally: true,
      },
    ],
  },
  {
    canonicalId: "crocodile-giant",
    family: "reptile",
    formNamePt: "Crocodilo gigante",
    creatureType: "Animal",
    size: "huge",
    hd: 7,
    wildShapeMinDruidLevel: 15,
    polymorphMinCasterLevel: 7,
    canonicalAttackIds: ["bite"],
    sourceRef: "MM 3.5 p. 276 / SRD 3.5",
    sourceAvailableLocally: true,
    abilities: [
      {
        id: "crocodile-giant-improved-grab",
        namePt: "Agarrar Aprimorado (Ext)",
        origin: "ex-special-attack",
        specId: "crocodile-giant-improved-grab",
        mechanicKind: "improved-grab",
        triggerPt: "Pós-acerto da Mordida",
        allowedAttackIds: ["bite"],
        limitsPt: "Enorme (Druida 15+); alvo Grande ou menor.",
        scalingFormula: "bab-str-size-grapple",
        scalingFormulaPt: "1d20 + BBA do herói + mod FOR efetivo + 8 (Enorme).",
        grantedByWildShape: true,
        grantedByPolymorph: true,
        runtimeStatus: "data-supported-pending-phase-b",
        sourceRef: "MM 3.5 p. 276",
        sourceAvailableLocally: true,
      },
    ],
  },

  // ==================== OUTROS ANIMAIS RELEVANTES (VOO / ATROPELAR / INVESTIDA / FEROCIDADE / FÚRIA) ====================
  {
    canonicalId: "eagle",
    family: "other-animal",
    formNamePt: "Águia",
    creatureType: "Animal",
    size: "small",
    hd: 1,
    wildShapeMinDruidLevel: 5,
    polymorphMinCasterLevel: 7,
    canonicalAttackIds: ["talon-left", "talon-right", "bite"],
    sourceRef: "MM 3.5 p. 270 / SRD 3.5",
    sourceAvailableLocally: true,
    abilities: [],
  },
  {
    canonicalId: "dire-bat",
    family: "other-animal",
    formNamePt: "Morcego atroz",
    creatureType: "Animal",
    size: "large",
    hd: 4,
    wildShapeMinDruidLevel: 8,
    polymorphMinCasterLevel: 7,
    canonicalAttackIds: ["bite"],
    sourceRef: "MM 3.5 p. 17 / SRD 3.5",
    sourceAvailableLocally: true,
    abilities: [
      {
        id: "dire-bat-blindsense",
        namePt: "Sentido Cego 12 m (Ext)",
        origin: "ex-special-quality",
        mechanicKind: "blindsense",
        triggerPt: "Passiva (qualidade especial)",
        allowedAttackIds: [],
        limitsPt: "Qualidade especial extraordinária — excluída em Forma Selvagem e Metamorfose (voo 40 pés bom é modo físico de deslocamento e É concedido).",
        scalingFormula: "none",
        scalingFormulaPt: "N/A (excluída por regra)",
        grantedByWildShape: false,
        grantedByPolymorph: false,
        runtimeStatus: "excluded-by-rule",
        sourceRef: "MM 3.5 p. 17, p. 307 / PHB 3.5 p. 219",
        sourceAvailableLocally: true,
      },
    ],
  },
  {
    canonicalId: "wolverine",
    family: "other-animal",
    formNamePt: "Carcaju",
    creatureType: "Animal",
    size: "medium",
    hd: 3,
    wildShapeMinDruidLevel: 5,
    polymorphMinCasterLevel: 7,
    canonicalAttackIds: ["claw-left", "claw-right", "bite"],
    sourceRef: "MM 3.5 / SRD 3.5",
    sourceAvailableLocally: true,
    abilities: [
      {
        id: "wolverine-rage",
        namePt: "Fúria (Ext)",
        origin: "ex-special-attack",
        mechanicKind: "rage",
        triggerPt: "Ao sofrer dano em combate (+4 FOR, +4 CON, -2 CA, involuntária até fim do combate)",
        allowedAttackIds: [],
        limitsPt: "Sem spec/runtime de Fúria animal involuntária no motor.",
        scalingFormula: "none",
        scalingFormulaPt: "+4 FOR, +4 CON, -2 CA (sem CD).",
        grantedByWildShape: false,
        grantedByPolymorph: false,
        runtimeStatus: "data-supported-pending-phase-b",
        sourceRef: "MM 3.5 / SRD 3.5",
        sourceAvailableLocally: true,
        gapNotePt: "Pendente Fase B.",
      },
    ],
  },
  {
    canonicalId: "triceratops",
    family: "dinosaur",
    formNamePt: "Triceratops",
    creatureType: "Animal",
    size: "huge",
    hd: 16,
    wildShapeMinDruidLevel: 16,
    polymorphMinCasterLevel: null, // 16 DV > teto 15 DV de Metamorfose
    canonicalAttackIds: ["gore"],
    sourceRef: "MM 3.5 p. 76 / SRD 3.5",
    sourceAvailableLocally: true,
    abilities: [
      {
        id: "triceratops-powerful-charge",
        namePt: "Investida Poderosa (Ext)",
        origin: "ex-special-attack",
        mechanicKind: "powerful-charge",
        triggerPt: "Em Investida com chifrada (4d8 + 2×mod FOR)",
        allowedAttackIds: ["gore"],
        limitsPt: "16 DV (Druida 16+; excede teto 15 DV de Metamorfose); pendente Fase B.",
        scalingFormula: "powerful-charge-pending",
        scalingFormulaPt: "4d8 + 2×mod FOR efetivo.",
        grantedByWildShape: false,
        grantedByPolymorph: false,
        runtimeStatus: "data-supported-pending-phase-b",
        sourceRef: "MM 3.5 p. 76",
        sourceAvailableLocally: true,
      },
      {
        id: "triceratops-trample",
        namePt: "Atropelar (Ext)",
        origin: "ex-special-attack",
        mechanicKind: "trample",
        triggerPt: "Ação de rodada completa contra alvos Grandes ou menores",
        allowedAttackIds: [],
        limitsPt: "Habilidade ativa pendente Fase B.",
        scalingFormula: "trample-ref-hd-str",
        scalingFormulaPt: "2d12 + floor(1,5 × mod FOR); Ref CD 10 + floor(DV/2) + mod FOR metade.",
        grantedByWildShape: false,
        grantedByPolymorph: false,
        runtimeStatus: "data-supported-pending-phase-b",
        sourceRef: "MM 3.5 p. 76, p. 308",
        sourceAvailableLocally: true,
      },
    ],
  },
  {
    canonicalId: "tyrannosaurus",
    family: "dinosaur",
    formNamePt: "Tiranossauro",
    creatureType: "Animal",
    size: "huge",
    hd: 18,
    wildShapeMinDruidLevel: 18,
    polymorphMinCasterLevel: null, // 18 DV > teto 15 DV de Metamorfose
    canonicalAttackIds: ["bite"],
    sourceRef: "MM 3.5 pp. 75-76 / SRD 3.5",
    sourceAvailableLocally: true,
    abilities: [
      {
        id: "tyrannosaurus-improved-grab",
        namePt: "Agarrar Aprimorado (Ext)",
        origin: "ex-special-attack",
        mechanicKind: "improved-grab",
        triggerPt: "Pós-acerto da Mordida",
        allowedAttackIds: ["bite"],
        limitsPt: "18 DV (Druida 18+; excede teto 15 DV de Metamorfose); overlay/spec pendente Fase B.",
        scalingFormula: "bab-str-size-grapple",
        scalingFormulaPt: "1d20 + BBA do herói + mod FOR efetivo + 8 (Enorme).",
        grantedByWildShape: false,
        grantedByPolymorph: false,
        runtimeStatus: "data-supported-pending-phase-b",
        sourceRef: "MM 3.5 p. 76",
        sourceAvailableLocally: true,
      },
      {
        id: "tyrannosaurus-swallow-whole",
        namePt: "Engolir Inteiro (Ext)",
        origin: "ex-special-attack",
        mechanicKind: "swallow-whole",
        triggerPt: "Após agarrar oponente Grande ou menor",
        allowedAttackIds: [],
        limitsPt: "Sem sistema de Engolir Inteiro no motor.",
        scalingFormula: "none",
        scalingFormulaPt: "Pendente Fase B.",
        grantedByWildShape: false,
        grantedByPolymorph: false,
        runtimeStatus: "data-supported-pending-phase-b",
        sourceRef: "MM 3.5 p. 76",
        sourceAvailableLocally: true,
      },
    ],
  },
  {
    canonicalId: "elephant",
    family: "other-animal",
    formNamePt: "Elefante",
    creatureType: "Animal",
    size: "huge",
    hd: 11,
    wildShapeMinDruidLevel: 15,
    polymorphMinCasterLevel: 11,
    canonicalAttackIds: ["slam", "stamp-left", "stamp-right"],
    sourceRef: "MM 3.5 p. 277 / SRD 3.5",
    sourceAvailableLocally: true,
    abilities: [
      {
        id: "elephant-trample",
        namePt: "Atropelar (Ext)",
        origin: "ex-special-attack",
        specId: "elephant-trample",
        mechanicKind: "trample",
        triggerPt: "Ação de rodada completa passando sobre alvos Grandes ou menores",
        allowedAttackIds: [],
        limitsPt: "Habilidade ativa; não exposta para PJs na ActionBar na Fase A.",
        scalingFormula: "trample-ref-hd-str",
        scalingFormulaPt: "2d8 + floor(1,5 × mod FOR); Ref CD 10 + floor(DV/2) + mod FOR metade.",
        grantedByWildShape: false,
        grantedByPolymorph: false,
        runtimeStatus: "data-supported-pending-phase-b",
        sourceRef: "MM 3.5 p. 277, p. 308",
        sourceAvailableLocally: true,
        gapNotePt: "Pendente Fase B: exposição de ação ativa e escala dinâmica de CD/dano no motor.",
      },
    ],
  },
  {
    canonicalId: "dire-boar",
    family: "other-animal",
    formNamePt: "Javali atroz",
    creatureType: "Animal",
    size: "large",
    hd: 7,
    wildShapeMinDruidLevel: 8,
    polymorphMinCasterLevel: 7,
    canonicalAttackIds: ["gore"],
    sourceRef: "MM 3.5 p. 16 / SRD 3.5",
    sourceAvailableLocally: true,
    abilities: [
      {
        id: "dire-boar-ferocity",
        namePt: "Ferocidade (Ext)",
        origin: "ex-special-attack",
        mechanicKind: "ferocity",
        triggerPt: "Passiva (atua sem penalidades mesmo incapacitado/morrendo)",
        allowedAttackIds: [],
        limitsPt: "Sem spec/runtime implementado no motor ainda.",
        scalingFormula: "none",
        scalingFormulaPt: "Sem CD.",
        grantedByWildShape: false,
        grantedByPolymorph: false,
        runtimeStatus: "data-supported-pending-phase-b",
        sourceRef: "MM 3.5 p. 16",
        sourceAvailableLocally: true,
        gapNotePt: "Pendente Fase B (não existe `kind: ferocity` no motor).",
      },
    ],
  },
  {
    canonicalId: "rhinoceros",
    family: "other-animal",
    formNamePt: "Rinoceronte",
    creatureType: "Animal",
    size: "large",
    hd: 8,
    wildShapeMinDruidLevel: 8,
    polymorphMinCasterLevel: 8,
    canonicalAttackIds: ["gore"],
    sourceRef: "MM 3.5 p. 283 / SRD 3.5",
    sourceAvailableLocally: true,
    abilities: [
      {
        id: "rhinoceros-powerful-charge",
        namePt: "Investida Poderosa (Ext)",
        origin: "ex-special-attack",
        mechanicKind: "powerful-charge",
        triggerPt: "Em Investida com chifrada (4d6 + 2×FOR na ficha SRD)",
        allowedAttackIds: ["gore"],
        limitsPt: "Somente data-supported na Fase A; fórmula por FOR do herói pendente Fase B.",
        scalingFormula: "powerful-charge-pending",
        scalingFormulaPt: "4d6 + 2×mod FOR efetivo (confirmar escala na Fase B).",
        grantedByWildShape: false,
        grantedByPolymorph: false,
        runtimeStatus: "data-supported-pending-phase-b",
        sourceRef: "MM 3.5 p. 283",
        sourceAvailableLocally: true,
        gapNotePt: "Pendente Fase B.",
      },
    ],
  },

  // ==================== OUTRAS FORMAS DE METAMORFOSE (NÃO-ANIMAIS) ====================
  {
    canonicalId: "five-headed-hydra",
    family: "other-polymorph",
    formNamePt: "Hidra de cinco cabeças",
    creatureType: "Magical Beast",
    size: "huge",
    hd: 5,
    wildShapeMinDruidLevel: null,
    polymorphMinCasterLevel: 7,
    canonicalAttackIds: ["bite-1", "bite-2", "bite-3", "bite-4", "bite-5"],
    sourceRef: "MM 3.5 p. 160 / SRD 3.5",
    sourceAvailableLocally: true,
    abilities: [
      {
        id: "hydra-fast-healing",
        namePt: "Cura Acelerada 15 (Ext)",
        origin: "ex-special-quality",
        specId: "hydra-fast-healing",
        mechanicKind: "fast-healing",
        triggerPt: "Passiva (qualidade especial)",
        allowedAttackIds: [],
        limitsPt: "Qualidade especial — JAMAIS concedida por Metamorfose.",
        scalingFormula: "none",
        scalingFormulaPt: "N/A (excluída por regra)",
        grantedByWildShape: false,
        grantedByPolymorph: false,
        runtimeStatus: "excluded-by-rule",
        sourceRef: "MM 3.5 p. 160, p. 307 / PHB 3.5 p. 219",
        sourceAvailableLocally: true,
      },
    ],
  },
  {
    canonicalId: "choker",
    family: "other-polymorph",
    formNamePt: "Sufocador",
    creatureType: "Aberration",
    size: "small",
    hd: 3,
    wildShapeMinDruidLevel: null,
    polymorphMinCasterLevel: 7,
    canonicalAttackIds: ["tentacle-left", "tentacle-right"],
    sourceRef: "MM 3.5 / SRD 3.5",
    sourceAvailableLocally: true,
    abilities: [
      {
        id: "choker-improved-grab",
        namePt: "Agarrar Aprimorado (Ext)",
        origin: "ex-special-attack",
        specId: "choker-improved-grab",
        mechanicKind: "improved-grab",
        triggerPt: "Pós-acerto de Tentáculo",
        allowedAttackIds: ["tentacle-left", "tentacle-right"],
        limitsPt: "Alvos até Grande; modo membro (-20).",
        scalingFormula: "bab-str-size-grapple",
        scalingFormulaPt: "1d20 + BBA do herói + mod FOR efetivo - 4 (Pequeno).",
        grantedByWildShape: false,
        grantedByPolymorph: true,
        runtimeStatus: "executable-confirmed",
        sourceRef: "SRD 3.5",
        sourceAvailableLocally: true,
      },
      {
        id: "choker-constrict",
        namePt: "Constrição (Ext)",
        origin: "ex-special-attack",
        specId: "choker-constrict",
        mechanicKind: "constrict",
        triggerPt: "Ao vencer teste de Agarrar",
        allowedAttackIds: [],
        limitsPt: "Escala pela FOR efetiva do herói (1d3 + mod FOR).",
        scalingFormula: "constrict-str-1x",
        scalingFormulaPt: "1d3 + mod FOR efetivo do herói.",
        grantedByWildShape: false,
        grantedByPolymorph: true,
        runtimeStatus: "executable-confirmed",
        sourceRef: "SRD 3.5",
        sourceAvailableLocally: true,
      },
      {
        id: "choker-quickness",
        namePt: "Rapidez (Sob)",
        origin: "supernatural",
        specId: "choker-quickness",
        mechanicKind: "quickness",
        triggerPt: "Passiva (+1 ação padrão/rodada) — Qualidade Especial Sobrenatural",
        allowedAttackIds: [],
        limitsPt: "Sobrenatural + Qualidade Especial — JAMAIS concedida por Metamorfose.",
        scalingFormula: "none",
        scalingFormulaPt: "N/A (excluída por regra)",
        grantedByWildShape: false,
        grantedByPolymorph: false,
        runtimeStatus: "excluded-by-rule",
        sourceRef: "PHB 3.5 p. 219 / SRD 3.5",
        sourceAvailableLocally: true,
      },
    ],
  },
  {
    canonicalId: "winter-wolf",
    family: "other-polymorph",
    formNamePt: "Lobo invernal",
    creatureType: "Magical Beast",
    size: "large",
    hd: 6,
    wildShapeMinDruidLevel: null,
    polymorphMinCasterLevel: 7,
    canonicalAttackIds: ["bite"],
    sourceRef: "MM 3.5 / SRD 3.5",
    sourceAvailableLocally: true,
    abilities: [
      {
        id: "winter-wolf-trip",
        namePt: "Derrubar (Ext)",
        origin: "ex-special-attack",
        specId: "winter-wolf-trip",
        mechanicKind: "trip",
        triggerPt: "Pós-acerto da Mordida",
        allowedAttackIds: ["bite"],
        limitsPt: "Somente Metamorfose (Besta Mágica, não Animal).",
        scalingFormula: "str-size-opposed-trip",
        scalingFormulaPt: "1d20 + mod FOR efetivo + 4 (Grande), sem BBA.",
        grantedByWildShape: false,
        grantedByPolymorph: true,
        runtimeStatus: "executable-confirmed",
        sourceRef: "SRD 3.5",
        sourceAvailableLocally: true,
      },
      {
        id: "winter-wolf-breath",
        namePt: "Sopro Gélido (Sob)",
        origin: "supernatural",
        specId: "winter-wolf-breath",
        mechanicKind: "breath-weapon",
        triggerPt: "Ativa (Sobrenatural)",
        allowedAttackIds: [],
        limitsPt: "Habilidade Sobrenatural — JAMAIS concedida por Metamorfose.",
        scalingFormula: "none",
        scalingFormulaPt: "N/A (excluída por regra)",
        grantedByWildShape: false,
        grantedByPolymorph: false,
        runtimeStatus: "excluded-by-rule",
        sourceRef: "PHB 3.5 p. 219 / MM 3.5 p. 318",
        sourceAvailableLocally: true,
      },
    ],
  },
  {
    canonicalId: "basilisk",
    family: "other-polymorph",
    formNamePt: "Basilisco",
    creatureType: "Magical Beast",
    size: "medium",
    hd: 6,
    wildShapeMinDruidLevel: null,
    polymorphMinCasterLevel: 7,
    canonicalAttackIds: ["bite"],
    sourceRef: "MM 3.5 / SRD 3.5",
    sourceAvailableLocally: true,
    abilities: [
      {
        id: "basilisk-gaze",
        namePt: "Olhar Petrificante (Sob)",
        origin: "supernatural",
        specId: "basilisk-gaze",
        mechanicKind: "gaze",
        triggerPt: "Ataque visual (Sobrenatural)",
        allowedAttackIds: [],
        limitsPt: "Habilidade Sobrenatural — JAMAIS concedida por Metamorfose.",
        scalingFormula: "none",
        scalingFormulaPt: "N/A (excluída por regra)",
        grantedByWildShape: false,
        grantedByPolymorph: false,
        runtimeStatus: "excluded-by-rule",
        sourceRef: "PHB 3.5 p. 219 / SRD 3.5",
        sourceAvailableLocally: true,
      },
    ],
  },
  {
    canonicalId: "ankheg",
    family: "other-polymorph",
    formNamePt: "Ankheg",
    creatureType: "Magical Beast",
    size: "large",
    hd: 3,
    wildShapeMinDruidLevel: null,
    polymorphMinCasterLevel: 7,
    canonicalAttackIds: ["bite"],
    sourceRef: "MM 3.5 p. 22 / SRD 3.5",
    sourceAvailableLocally: true,
    abilities: [
      {
        id: "ankheg-improved-grab",
        namePt: "Agarrar Aprimorado (Ext)",
        origin: "ex-special-attack",
        specId: "ankheg-improved-grab",
        mechanicKind: "improved-grab",
        triggerPt: "Pós-acerto da Mordida",
        allowedAttackIds: ["bite"],
        limitsPt: "Somente Metamorfose (Besta Mágica); alvo Médio ou menor.",
        scalingFormula: "bab-str-size-grapple",
        scalingFormulaPt: "1d20 + BBA do herói + mod FOR efetivo + 4 (Grande).",
        grantedByWildShape: false,
        grantedByPolymorph: true,
        runtimeStatus: "executable-confirmed",
        sourceRef: "MM 3.5 p. 22",
        sourceAvailableLocally: true,
      },
      {
        id: "ankheg-spit-acid",
        namePt: "Cuspir Ácido (Ext)",
        origin: "ex-special-attack",
        specId: "ankheg-spit-acid",
        mechanicKind: "breath-weapon",
        triggerPt: "Ação padrão (linha 9 m, 1/6h) — Ataque Especial Ext ativo",
        allowedAttackIds: [],
        limitsPt: "Diferente de sopro de dragão (é Ext, MM p. 22), porém ação ativa ainda sem exposição/CD dinâmica na Fase A.",
        scalingFormula: "poison-fort-hd-con",
        scalingFormulaPt: "Ref CD 10 + floor(DV/2) + mod CON (pendente Fase B).",
        grantedByWildShape: false,
        grantedByPolymorph: false,
        runtimeStatus: "data-supported-pending-phase-b",
        sourceRef: "MM 3.5 p. 22",
        sourceAvailableLocally: true,
        gapNotePt: "Pendente Fase B: separar sopro Ext ativo de sopro Sob e expor ação com CD derivada.",
      },
    ],
  },

  // ==================== SENTINELAS INELEGÍVEIS (ENXAMES, MORTOS-VIVOS, EXTRAPLANARES) ====================
  {
    canonicalId: "bat-swarm",
    family: "ineligible-sentinel",
    formNamePt: "Enxame de morcegos",
    creatureType: "Animal (Swarm)",
    size: "diminutive",
    hd: 3,
    wildShapeMinDruidLevel: null,
    polymorphMinCasterLevel: null,
    canonicalAttackIds: [],
    sourceRef: "MM 3.5 / SRD 3.5",
    sourceAvailableLocally: true,
    abilities: [
      {
        id: "bat-swarm-ineligible",
        namePt: "Enxame (forma proibida)",
        origin: "ex-special-quality",
        mechanicKind: "swarm-traits",
        triggerPt: "N/A",
        allowedAttackIds: [],
        limitsPt: "Enxames são proibidos tanto em Forma Selvagem quanto em Metamorfose.",
        scalingFormula: "none",
        scalingFormulaPt: "N/A",
        grantedByWildShape: false,
        grantedByPolymorph: false,
        runtimeStatus: "excluded-by-rule",
        sourceRef: "MM 3.5 p. 307 / PHB 3.5 p. 219",
        sourceAvailableLocally: true,
      },
    ],
  },
  {
    canonicalId: "hellhound",
    family: "ineligible-sentinel",
    formNamePt: "Cão infernal",
    creatureType: "Outsider",
    size: "medium",
    hd: 4,
    wildShapeMinDruidLevel: null,
    polymorphMinCasterLevel: null,
    canonicalAttackIds: ["bite"],
    sourceRef: "MM 3.5 / SRD 3.5",
    sourceAvailableLocally: true,
    abilities: [
      {
        id: "hellhound-breath",
        namePt: "Sopro de Fogo (Sob)",
        origin: "supernatural",
        specId: "hellhound-breath",
        mechanicKind: "breath-weapon",
        triggerPt: "Ativa (Sobrenatural) — além disso, Extraplanar é inelegível para Metamorfose/Forma Selvagem",
        allowedAttackIds: [],
        limitsPt: "Tipo Outsider inelegível e habilidade Sobrenatural excluída.",
        scalingFormula: "none",
        scalingFormulaPt: "N/A",
        grantedByWildShape: false,
        grantedByPolymorph: false,
        runtimeStatus: "excluded-by-rule",
        sourceRef: "PHB 3.5 p. 219 / MM 3.5",
        sourceAvailableLocally: true,
      },
    ],
  },
];

export const TRANSFORMATION_FORM_INVENTORY_BY_ID: ReadonlyMap<
  string,
  TransformationFormInventoryEntry
> = new Map(TRANSFORMATION_FORM_INVENTORY.map((entry) => [entry.canonicalId, entry]));

export function getTransformationFormInventoryEntry(
  canonicalId: string,
): TransformationFormInventoryEntry | undefined {
  return TRANSFORMATION_FORM_INVENTORY_BY_ID.get(canonicalId);
}

/**
 * Valida a consistência estrutural e normativa do inventário de transformação da Fase A:
 * - Todos os `canonicalId` existem em `MONSTERS`.
 * - Nenhuma habilidade de qualidade especial, Sob, SM ou `pending-source` está marcada como concedida ou executável.
 * - Nenhuma forma não-Animal ou Swarm tem `wildShapeMinDruidLevel !== null`.
 * - Todos os `allowedAttackIds` pertencem aos `canonicalAttackIds` da forma.
 * - Todos os perfis curados de transformação possuem IDs de ataque e slots únicos e consistentes.
 */
export function validateTransformationAbilityCatalog(
  catalog: readonly MonsterDef[],
  deriveAttacksFn?: (monster: MonsterDef) => { attacks: AttackProfile[]; naturalSlots: NaturalSlot[] },
): string[] {
  const errors: string[] = [];
  const byId = new Map(catalog.map((m) => [m.id, m]));

  for (const profile of CURATED_TRANSFORMATION_FORM_LIST) {
    const monster = byId.get(profile.canonicalId);
    if (!monster) {
      errors.push(`Perfil curado de transformação referencia monstro inexistente: ${profile.canonicalId}`);
      continue;
    }
    const atkIds = new Set<string>();
    for (const atk of profile.attacks) {
      if (atkIds.has(atk.id)) {
        errors.push(`Ataque duplicado "${atk.id}" no perfil de transformação ${profile.canonicalId}`);
      }
      atkIds.add(atk.id);
      if (atk.attackBonus > 0 || atk.damageBonus !== 0) {
        errors.push(
          `Ataque "${atk.id}" em ${profile.canonicalId} não deve carregar bônus de talento do monstro (attackBonus=${atk.attackBonus}, damageBonus=${atk.damageBonus})`,
        );
      }
    }
    const slotIds = new Set<string>();
    for (const slot of profile.naturalSlots) {
      if (slotIds.has(slot.id)) {
        errors.push(`Slot duplicado "${slot.id}" no perfil de transformação ${profile.canonicalId}`);
      }
      slotIds.add(slot.id);
      if (!atkIds.has(slot.attackId)) {
        errors.push(`Slot "${slot.id}" em ${profile.canonicalId} referencia ataque inexistente "${slot.attackId}"`);
      }
    }
    for (const spec of profile.abilitiesSpec) {
      for (const atkId of spec.attackIds ?? []) {
        if (!atkIds.has(atkId)) {
          errors.push(`Spec "${spec.id}" em ${profile.canonicalId} referencia ataque inexistente "${atkId}"`);
        }
      }
    }
  }

  const seenInventoryIds = new Set<string>();
  for (const entry of TRANSFORMATION_FORM_INVENTORY) {
    if (seenInventoryIds.has(entry.canonicalId)) {
      errors.push(`Entrada duplicada no inventário de formas: ${entry.canonicalId}`);
    }
    seenInventoryIds.add(entry.canonicalId);

    const monster = byId.get(entry.canonicalId);
    if (!monster) {
      errors.push(`Inventário referencia monstro inexistente: ${entry.canonicalId}`);
      continue;
    }

    const isAnimal = /^animal\b/i.test(monster.type) && !monster.swarm && !/\bswarm\b/i.test(monster.type);
    if (!isAnimal && entry.wildShapeMinDruidLevel !== null) {
      errors.push(`Forma não-Animal ou enxame "${entry.canonicalId}" não pode ter wildShapeMinDruidLevel definido`);
    }

    const expectedAtkSet = new Set(entry.canonicalAttackIds);
    if (deriveAttacksFn) {
      const derived = deriveAttacksFn(monster);
      const actualIds = derived.attacks.map((a) => a.id);
      if (
        actualIds.length !== entry.canonicalAttackIds.length ||
        actualIds.some((id, idx) => id !== entry.canonicalAttackIds[idx])
      ) {
        errors.push(
          `IDs canônicos de ataque divergentes em ${entry.canonicalId}: esperado [${entry.canonicalAttackIds.join(", ")}], obtido [${actualIds.join(", ")}]`,
        );
      }
    }

    for (const ab of entry.abilities) {
      for (const atkId of ab.allowedAttackIds) {
        if (!expectedAtkSet.has(atkId)) {
          errors.push(
            `Habilidade "${ab.id}" de ${entry.canonicalId} referencia ataque não canônico "${atkId}"`,
          );
        }
      }
      if (
        (ab.origin === "ex-special-quality" ||
          ab.origin === "supernatural" ||
          ab.origin === "spell-like" ||
          ab.origin === "physical-trait") &&
        (ab.grantedByWildShape || ab.grantedByPolymorph)
      ) {
        errors.push(
          `Habilidade "${ab.id}" (${ab.origin}) de ${entry.canonicalId} nunca pode ser marcada como concedida em transformação`,
        );
      }
      if (ab.runtimeStatus === "pending-source" && (ab.grantedByWildShape || ab.grantedByPolymorph)) {
        errors.push(
          `Habilidade pendente de fonte "${ab.id}" de ${entry.canonicalId} não pode ser concedida antes da conferência primária`,
        );
      }
      if (!ab.sourceAvailableLocally && ab.runtimeStatus === "executable-confirmed" && ab.id !== "fleshraker-poison") {
        errors.push(
          `Habilidade "${ab.id}" sem fonte primária local não pode ser promovida a executable-confirmed`,
        );
      }
    }
  }

  return errors;
}
