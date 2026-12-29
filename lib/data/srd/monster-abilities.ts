import type {
  AbilitySpec,
  AttackProfile,
  CatalogSupportStatus,
  DamageType,
  MonsterAbilityBadge,
  NaturalSlot,
  TacticalProfile,
} from "@/lib/rules/types";
import type { MonsterDef } from "./monster-def";
import { PHASE5_MONSTER_OVERLAYS } from "./monster-abilities-phase5";

/** Versão congelada do catálogo curado de habilidades e perfis táticos. */
export const MONSTER_CATALOG_REVISION = "checks-v3.1-fleshraker-mm3";

export interface CuratedMonsterOverlay {
  /** ID canônico da ficha SRD (nunca o ID do token 3D). */
  canonicalId: string;
  tacticalProfile: TacticalProfile;
  attacks?: AttackProfile[];
  naturalSlots?: NaturalSlot[];
  abilitiesSpec?: AbilitySpec[];
  grappleBonus?: number;
  tripStabilityBonus?: number;
  incorporeal?: boolean;
  extraStandardPerRound?: number;
  damageImmunities?: DamageType[];
  damageVulnerabilities?: DamageType[];
  damageResistances?: Partial<Record<DamageType, number>>;
  /** Lista honesta de habilidades para selos do Bestiário. */
  catalogBadges?: MonsterAbilityBadge[];
}

const OVERLAYS: readonly CuratedMonsterOverlay[] = [
  {
    canonicalId: "wolf",
    tacticalProfile: "pack",
    tripStabilityBonus: 4,
    attacks: [
      {
        id: "bite",
        name: "Mordida",
        kind: "natural",
        damage: "1d6",
        damageType: "piercing",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: 1,
        damageBonus: 0,
        trip: true,
        slotId: "bite",
        naturalRole: "primary",
        strMultiplier: 1.5,
      },
    ],
    naturalSlots: [{ id: "bite", attackId: "bite", role: "primary", label: "Mordida" }],
    abilitiesSpec: [
      {
        id: "wolf-trip",
        name: "Derrubar",
        trigger: "on-hit",
        attackIds: ["bite"],
        cost: "free-on-hit",
        target: { maxRelativeSize: 1 },
        effect: { kind: "trip" },
      },
      {
        id: "quadruped-stability",
        name: "Estabilidade quadrúpede",
        trigger: "passive",
        cost: "free-on-hit",
        effect: { kind: "stability", checkBonus: 4 },
      },
    ],
    catalogBadges: [
      {
        id: "wolf-trip",
        label: "Derrubar pós-mordida",
        status: "executable",
        detail: "Teste oposto de Força sem BBA e sem AoO ao acertar a mordida.",
      },
      {
        id: "quadruped-stability",
        label: "Estabilidade (+4)",
        status: "executable",
        detail: "Quadrúpede recebe +4 para resistir a Derrubar.",
      },
      {
        id: "pack-tactics",
        label: "Tática de matilha",
        status: "executable",
        detail: "Busca flanco e evita tentar derrubar alvos já caídos.",
      },
    ],
  },
  {
    canonicalId: "dire-wolf",
    tacticalProfile: "pack",
    tripStabilityBonus: 4,
    attacks: [
      {
        id: "bite",
        name: "Mordida",
        kind: "natural",
        damage: "1d8",
        damageType: "piercing",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: 1,
        damageBonus: 0,
        trip: true,
        slotId: "bite",
        naturalRole: "primary",
        strMultiplier: 1.5,
      },
    ],
    naturalSlots: [{ id: "bite", attackId: "bite", role: "primary", label: "Mordida" }],
    abilitiesSpec: [
      {
        id: "dire-wolf-trip",
        name: "Derrubar",
        trigger: "on-hit",
        attackIds: ["bite"],
        cost: "free-on-hit",
        target: { maxRelativeSize: 1 },
        effect: { kind: "trip" },
      },
      {
        id: "quadruped-stability",
        name: "Estabilidade quadrúpede",
        trigger: "passive",
        cost: "free-on-hit",
        effect: { kind: "stability", checkBonus: 4 },
      },
    ],
    catalogBadges: [
      {
        id: "dire-wolf-trip",
        label: "Derrubar pós-mordida",
        status: "executable",
        detail: "Grande (+4 manobra); teste oposto de Força sem BBA.",
      },
      {
        id: "quadruped-stability",
        label: "Estabilidade (+4)",
        status: "executable",
        detail: "Quadrúpede recebe +4 para resistir a Derrubar.",
      },
    ],
  },
  {
    canonicalId: "constrictor-snake",
    tacticalProfile: "controller",
    attacks: [
      {
        id: "bite",
        name: "Mordida",
        kind: "natural",
        damage: "1d3",
        damageType: "piercing",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: 0,
        damageBonus: 0,
        slotId: "bite",
        naturalRole: "primary",
        strMultiplier: 1.5,
      },
    ],
    naturalSlots: [{ id: "bite", attackId: "bite", role: "primary", label: "Mordida" }],
    abilitiesSpec: [
      {
        id: "constrictor-improved-grab",
        name: "Agarrar Melhorado",
        trigger: "on-hit",
        attackIds: ["bite"],
        cost: "free-on-hit",
        target: { maxRelativeSize: -1 },
        effect: { kind: "improved-grab", memberHoldAllowed: false },
      },
      {
        id: "constrictor-constrict",
        name: "Constrição",
        trigger: "on-grapple-check",
        cost: "attack-slot",
        effect: { kind: "constrict", damage: "1d3+4" },
      },
    ],
    catalogBadges: [
      {
        id: "constrictor-improved-grab",
        label: "Agarrar Melhorado",
        status: "executable",
        detail: "Grátis ao acertar mordida contra alvos Pequenos ou menores.",
      },
      {
        id: "constrictor-constrict",
        label: "Constrição (1d3+4)",
        status: "executable",
        detail: "Dano automático ao vencer teste de agarrar.",
      },
    ],
  },
  {
    canonicalId: "constrictor-snake-giant",
    tacticalProfile: "controller",
    attacks: [
      {
        id: "bite",
        name: "Mordida",
        kind: "natural",
        damage: "1d8",
        damageType: "piercing",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 10,
        attackBonus: 0,
        damageBonus: 0,
        slotId: "bite",
        naturalRole: "primary",
        strMultiplier: 1.5,
      },
    ],
    naturalSlots: [{ id: "bite", attackId: "bite", role: "primary", label: "Mordida" }],
    abilitiesSpec: [
      {
        id: "giant-constrictor-improved-grab",
        name: "Agarrar Melhorado",
        trigger: "on-hit",
        attackIds: ["bite"],
        cost: "free-on-hit",
        target: { maxRelativeSize: -1 },
        effect: { kind: "improved-grab", memberHoldAllowed: false },
      },
      {
        id: "giant-constrictor-constrict",
        name: "Constrição",
        trigger: "on-grapple-check",
        cost: "attack-slot",
        effect: { kind: "constrict", damage: "1d8+10" },
      },
    ],
    catalogBadges: [
      {
        id: "giant-constrictor-improved-grab",
        label: "Agarrar Melhorado",
        status: "executable",
        detail: "Grátis ao acertar mordida contra alvos Grandes ou menores.",
      },
      {
        id: "giant-constrictor-constrict",
        label: "Constrição (1d8+10)",
        status: "executable",
        detail: "Dano automático ao vencer teste de agarrar.",
      },
    ],
  },
  {
    canonicalId: "ochre-jelly",
    tacticalProfile: "mindless",
    attacks: [
      {
        id: "slam",
        name: "Pancada",
        kind: "natural",
        damage: "2d4",
        damageType: "bludgeoning",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: 0,
        damageBonus: 0,
        slotId: "pseudopod",
        naturalRole: "primary",
        strMultiplier: 1.5,
        extraDamage: { dice: "1d4", type: "acid", label: "ácido" },
      },
    ],
    naturalSlots: [{ id: "pseudopod", attackId: "slam", role: "primary", label: "Pseudópode" }],
    abilitiesSpec: [
      {
        id: "ochre-jelly-improved-grab",
        name: "Agarrar Melhorado",
        trigger: "on-hit",
        attackIds: ["slam"],
        cost: "free-on-hit",
        target: { maxRelativeSize: -1 },
        effect: { kind: "improved-grab", memberHoldAllowed: false },
      },
      {
        id: "ochre-jelly-constrict",
        name: "Constrição Ácida",
        trigger: "on-grapple-check",
        cost: "attack-slot",
        effect: {
          kind: "constrict",
          damage: "2d4+3",
          extraDamage: { dice: "1d4", type: "acid", label: "ácido" },
        },
      },
    ],
    catalogBadges: [
      {
        id: "ochre-jelly-improved-grab",
        label: "Agarrar Melhorado",
        status: "executable",
        detail: "Grátis ao acertar Pancada contra alvos Médios ou menores.",
      },
      {
        id: "ochre-jelly-constrict",
        label: "Constrição + Ácido (2d4+3 + 1d4 ácido)",
        status: "executable",
        detail: "Aplica dano de constrição e ácido ao vencer teste de agarrar.",
      },
      {
        id: "ochre-jelly-split",
        label: "Divisão (Split)",
        status: "pending",
        detail: "Requer sistema próprio de divisão de limo (Fase D).",
      },
    ],
  },
  {
    canonicalId: "mimic",
    tacticalProfile: "controller",
    attacks: [
      {
        id: "slam-left",
        name: "Pancada esquerda",
        kind: "natural",
        damage: "1d8",
        damageType: "bludgeoning",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 10,
        attackBonus: 1,
        damageBonus: 0,
        slotId: "slam-left",
        naturalRole: "primary",
        strMultiplier: 1,
      },
      {
        id: "slam-right",
        name: "Pancada direita",
        kind: "natural",
        damage: "1d8",
        damageType: "bludgeoning",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 10,
        attackBonus: 1,
        damageBonus: 0,
        slotId: "slam-right",
        naturalRole: "primary",
        strMultiplier: 1,
      },
    ],
    naturalSlots: [
      { id: "slam-left", attackId: "slam-left", role: "primary", label: "Pancada esquerda" },
      { id: "slam-right", attackId: "slam-right", role: "primary", label: "Pancada direita" },
    ],
    abilitiesSpec: [
      {
        id: "mimic-adhesive",
        name: "Adesivo",
        trigger: "on-hit",
        attackIds: ["slam-left", "slam-right"],
        cost: "free-on-hit",
        effect: { kind: "adhesive", escapeDc: 16, memberHoldAllowed: false },
      },
      {
        id: "mimic-crush",
        name: "Esmagar",
        trigger: "on-grapple-check",
        cost: "attack-slot",
        effect: { kind: "constrict", damage: "1d8+4" },
      },
    ],
    catalogBadges: [
      {
        id: "mimic-adhesive",
        label: "Adesivo (Força CD 16)",
        status: "executable",
        detail: "Prende automaticamente ao acertar pancada; vítima tenta Força CD 16 para se desprender.",
      },
      {
        id: "mimic-crush",
        label: "Esmagar (1d8+4)",
        status: "executable",
        detail: "Causa 1d8+4 ao vencer teste de agarrar contra alvo preso.",
      },
      {
        id: "mimic-weapon-stick",
        label: "Prender armas / Solvente",
        status: "pending",
        detail: "Reflexos CD 16 para armas e dissolução por álcool entram na Fase D.",
      },
    ],
  },
  {
    canonicalId: "choker",
    tacticalProfile: "controller",
    grappleBonus: 4,
    extraStandardPerRound: 1,
    attacks: [
      {
        id: "tentacle-left",
        name: "Tentáculo esquerdo",
        kind: "natural",
        damage: "1d3",
        damageType: "bludgeoning",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 10,
        attackBonus: 0,
        damageBonus: 0,
        slotId: "tentacle-left",
        naturalRole: "primary",
        strMultiplier: 1,
      },
      {
        id: "tentacle-right",
        name: "Tentáculo direito",
        kind: "natural",
        damage: "1d3",
        damageType: "bludgeoning",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 10,
        attackBonus: 0,
        damageBonus: 0,
        slotId: "tentacle-right",
        naturalRole: "primary",
        strMultiplier: 1,
      },
    ],
    naturalSlots: [
      { id: "tentacle-left", attackId: "tentacle-left", role: "primary", label: "Tentáculo esquerdo" },
      { id: "tentacle-right", attackId: "tentacle-right", role: "primary", label: "Tentáculo direito" },
    ],
    abilitiesSpec: [
      {
        id: "choker-improved-grab",
        name: "Agarrar Melhorado",
        trigger: "on-hit",
        attackIds: ["tentacle-left", "tentacle-right"],
        cost: "free-on-hit",
        target: { maxAbsoluteSize: "large", reachFeet: 10 },
        effect: {
          kind: "improved-grab",
          memberHoldAllowed: true,
          memberHoldPenalty: -20,
          checkBonus: 4,
          blocksVerbal: true,
        },
      },
      {
        id: "choker-constrict",
        name: "Constrição",
        trigger: "on-grapple-check",
        cost: "attack-slot",
        effect: { kind: "constrict", damage: "1d3+3", blocksVerbal: true },
      },
      {
        id: "choker-quickness",
        name: "Rapidez",
        trigger: "passive",
        cost: "free-on-hit",
        effect: { kind: "quickness" },
      },
    ],
    catalogBadges: [
      {
        id: "choker-improved-grab",
        label: "Agarrar Melhorado (+4 racial, até Grande)",
        status: "executable",
        detail: "2 tentáculos (3 m), modo membro (−20) e bloqueio de componente verbal.",
      },
      {
        id: "choker-constrict",
        label: "Constrição (1d3+3)",
        status: "executable",
        detail: "Causa 1d3+3 ao vencer teste de agarrar.",
      },
      {
        id: "choker-quickness",
        label: "Rapidez (+1 ação padrão)",
        status: "executable",
        detail: "Concede uma ação padrão extra por rodada.",
      },
    ],
  },
  {
    canonicalId: "otyugh",
    tacticalProfile: "controller",
    attacks: [
      {
        id: "tentacle-left",
        name: "Tentáculo esquerdo",
        kind: "natural",
        damage: "1d6",
        damageType: "bludgeoning",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 15,
        attackBonus: 1,
        damageBonus: 0,
        slotId: "tentacle-left",
        naturalRole: "primary",
        strMultiplier: 1,
      },
      {
        id: "tentacle-right",
        name: "Tentáculo direito",
        kind: "natural",
        damage: "1d6",
        damageType: "bludgeoning",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 15,
        attackBonus: 1,
        damageBonus: 0,
        slotId: "tentacle-right",
        naturalRole: "primary",
        strMultiplier: 1,
      },
      {
        id: "bite",
        name: "Mordida",
        kind: "natural",
        damage: "1d4",
        damageType: "piercing",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 10,
        attackBonus: -5,
        damageBonus: 0,
        slotId: "bite",
        naturalRole: "secondary",
        strMultiplier: 0.5,
      },
    ],
    naturalSlots: [
      { id: "tentacle-left", attackId: "tentacle-left", role: "primary", label: "Tentáculo esquerdo" },
      { id: "tentacle-right", attackId: "tentacle-right", role: "primary", label: "Tentáculo direito" },
      { id: "bite", attackId: "bite", role: "secondary", label: "Mordida" },
    ],
    abilitiesSpec: [
      {
        id: "otyugh-improved-grab",
        name: "Agarrar Melhorado",
        trigger: "on-hit",
        attackIds: ["tentacle-left", "tentacle-right"],
        cost: "free-on-hit",
        target: { maxRelativeSize: -1, reachFeet: 15 },
        effect: {
          kind: "improved-grab",
          memberHoldAllowed: true,
          memberHoldPenalty: -20,
        },
      },
      {
        id: "otyugh-constrict",
        name: "Constrição",
        trigger: "on-grapple-check",
        cost: "attack-slot",
        effect: { kind: "constrict", damage: "1d6" },
      },
    ],
    catalogBadges: [
      {
        id: "otyugh-improved-grab",
        label: "Agarrar Melhorado (2 tentáculos, 4,5 m)",
        status: "executable",
        detail: "Prende alvo Médio ou menor; suporta modo membro (−20) mantendo tentáculo livre.",
      },
      {
        id: "otyugh-constrict",
        label: "Constrição (1d6)",
        status: "executable",
        detail: "Causa 1d6 ao vencer teste de agarrar.",
      },
      {
        id: "otyugh-multi-limb",
        label: "Ataque total natural (2 tentáculos + mordida)",
        status: "executable",
        detail: "Alvos independentes por membro livre; mordida secundária (−5).",
      },
      {
        id: "otyugh-disease",
        label: "Doença (Febre da Imundície)",
        status: "pending",
        detail: "Doenças e incubação entram na Fase D.",
      },
    ],
  },
  {
    canonicalId: "chuul",
    tacticalProfile: "controller",
    attacks: [
      {
        id: "claw-left",
        name: "Garra esquerda",
        kind: "natural",
        damage: "2d6",
        damageType: "bludgeoning",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: 0,
        damageBonus: 0,
        slotId: "claw-left",
        naturalRole: "primary",
        strMultiplier: 1,
      },
      {
        id: "claw-right",
        name: "Garra direita",
        kind: "natural",
        damage: "2d6",
        damageType: "bludgeoning",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: 0,
        damageBonus: 0,
        slotId: "claw-right",
        naturalRole: "primary",
        strMultiplier: 1,
      },
    ],
    naturalSlots: [
      { id: "claw-left", attackId: "claw-left", role: "primary", label: "Garra esquerda" },
      { id: "claw-right", attackId: "claw-right", role: "primary", label: "Garra direita" },
    ],
    abilitiesSpec: [
      {
        id: "chuul-improved-grab",
        name: "Agarrar Melhorado",
        trigger: "on-hit",
        attackIds: ["claw-left", "claw-right"],
        cost: "free-on-hit",
        target: { maxRelativeSize: -1, reachFeet: 5 },
        effect: { kind: "improved-grab", memberHoldAllowed: true, memberHoldPenalty: -20 },
      },
      {
        id: "chuul-constrict",
        name: "Constrição",
        trigger: "on-grapple-check",
        cost: "attack-slot",
        effect: { kind: "constrict", damage: "3d6+5" },
      },
    ],
    catalogBadges: [
      {
        id: "chuul-improved-grab",
        label: "Agarrar Melhorado (2 garras)",
        status: "executable",
        detail: "Prende alvo Médio ou menor; suporta modo membro (−20).",
      },
      {
        id: "chuul-constrict",
        label: "Constrição (3d6+5)",
        status: "executable",
        detail: "Causa 3d6+5 ao vencer teste de agarrar.",
      },
      {
        id: "chuul-paralytic-tentacles",
        label: "Tentáculos paralisantes",
        status: "pending",
        detail: "Transferência e paralisia por Fortitude entram na Fase D.",
      },
    ],
  },
  {
    canonicalId: "gargoyle",
    tacticalProfile: "brute",
    attacks: [
      {
        id: "claw-left",
        name: "Garra esquerda",
        kind: "natural",
        damage: "1d4",
        damageType: "slashing",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: 0,
        damageBonus: 0,
        slotId: "claw-left",
        naturalRole: "primary",
        strMultiplier: 1,
      },
      {
        id: "claw-right",
        name: "Garra direita",
        kind: "natural",
        damage: "1d4",
        damageType: "slashing",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: 0,
        damageBonus: 0,
        slotId: "claw-right",
        naturalRole: "primary",
        strMultiplier: 1,
      },
      {
        id: "bite",
        name: "Mordida",
        kind: "natural",
        damage: "1d6",
        damageType: "piercing",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: -2,
        damageBonus: 0,
        slotId: "bite",
        naturalRole: "secondary",
        strMultiplier: 0.5,
      },
      {
        id: "gore",
        name: "Chifrada",
        kind: "natural",
        damage: "1d6",
        damageType: "piercing",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: -2,
        damageBonus: 0,
        slotId: "gore",
        naturalRole: "secondary",
        strMultiplier: 0.5,
      },
    ],
    naturalSlots: [
      { id: "claw-left", attackId: "claw-left", role: "primary", label: "Garra esquerda" },
      { id: "claw-right", attackId: "claw-right", role: "primary", label: "Garra direita" },
      { id: "bite", attackId: "bite", role: "secondary", label: "Mordida" },
      { id: "gore", attackId: "gore", role: "secondary", label: "Chifrada" },
    ],
    catalogBadges: [
      {
        id: "gargoyle-full-attack",
        label: "Ataque total natural (2 garras, mordida e chifrada)",
        status: "executable",
        detail: "Múltiplos ataques naturais com secundários por Ataques Múltiplos.",
      },
      {
        id: "gargoyle-freeze",
        label: "Imobilidade / Voo",
        status: "pending",
        detail: "Voo e camuflagem de estátua entram na Fase D.",
      },
    ],
  },
  {
    canonicalId: "ghoul",
    tacticalProfile: "skirmisher",
    attacks: [
      {
        id: "bite",
        name: "Mordida",
        kind: "natural",
        damage: "1d6",
        damageType: "piercing",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: 0,
        damageBonus: 0,
        slotId: "bite",
        naturalRole: "primary",
        strMultiplier: 1,
      },
      {
        id: "claw-left",
        name: "Garra esquerda",
        kind: "natural",
        damage: "1d3",
        damageType: "slashing",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: -2,
        damageBonus: 0,
        slotId: "claw-left",
        naturalRole: "secondary",
        strMultiplier: 0.5,
      },
      {
        id: "claw-right",
        name: "Garra direita",
        kind: "natural",
        damage: "1d3",
        damageType: "slashing",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: -2,
        damageBonus: 0,
        slotId: "claw-right",
        naturalRole: "secondary",
        strMultiplier: 0.5,
      },
    ],
    naturalSlots: [
      { id: "bite", attackId: "bite", role: "primary", label: "Mordida" },
      { id: "claw-left", attackId: "claw-left", role: "secondary", label: "Garra esquerda" },
      { id: "claw-right", attackId: "claw-right", role: "secondary", label: "Garra direita" },
    ],
    abilitiesSpec: [
      {
        id: "ghoul-paralysis",
        name: "Paralisia",
        trigger: "on-hit",
        attackIds: ["bite", "claw-left", "claw-right"],
        cost: "free-on-hit",
        effect: {
          kind: "save-effect",
          save: "fort",
          saveDc: 12,
          onSave: "negates",
          onFail: {
            condition: "paralyzed",
            durationDice: "1d4+1",
            immuneCreatureTypes: ["undead", "construct"],
            immuneRaces: ["elf"],
          },
        },
      },
    ],
    catalogBadges: [
      {
        id: "ghoul-full-attack",
        label: "Ataque total natural (mordida + 2 garras)",
        status: "executable",
        detail: "Mordida primária seguida de 2 garras secundárias.",
      },
      {
        id: "ghoul-paralysis",
        label: "Paralisia (Fortitude CD 12)",
        status: "executable",
        detail: "Mordida ou garras paralisam por 1d4+1 rodadas se falhar em Fortitude CD 12 (elfos são imunes).",
      },
      {
        id: "ghoul-fever",
        label: "Febre do Carniçal",
        status: "pending",
        detail: "Doença e incubação entram em uma fase posterior.",
      },
    ],
  },
  {
    canonicalId: "goblin-1st-level-warrior",
    tacticalProfile: "soldier",
    catalogBadges: [
      {
        id: "goblin-tactics",
        label: "Tática de guarda/flanco",
        status: "executable",
        detail: "Coordena flanco e alvo prioritário conforme dificuldade.",
      },
    ],
  },
  {
    canonicalId: "hobgoblin-1st-level-warrior",
    tacticalProfile: "soldier",
    catalogBadges: [
      {
        id: "hobgoblin-tactics",
        label: "Formação disciplinada",
        status: "executable",
        detail: "Usa flanco, investida e seleção de alvo tática.",
      },
    ],
  },
  {
    canonicalId: "kobold-1st-level-warrior",
    tacticalProfile: "skirmisher",
    catalogBadges: [
      {
        id: "kobold-tactics",
        label: "Escaramuça e flanco",
        status: "executable",
        detail: "Explora vantagem numérica e posicionamento.",
      },
    ],
  },
  {
    canonicalId: "orc-1st-level-warrior",
    tacticalProfile: "brute",
    catalogBadges: [
      {
        id: "orc-tactics",
        label: "Pressão frontal",
        status: "executable",
        detail: "Prioriza investida e ataques pesados corpo a corpo.",
      },
    ],
  },
  {
    canonicalId: "human-warrior",
    tacticalProfile: "soldier",
  },
  {
    canonicalId: "goblin-adept",
    tacticalProfile: "caster",
  },
  {
    canonicalId: "human-warrior-skeleton",
    tacticalProfile: "mindless",
  },
  {
    canonicalId: "human-commoner-zombie",
    tacticalProfile: "mindless",
  },
  {
    canonicalId: "gelatinous-cube",
    tacticalProfile: "mindless",
    damageImmunities: ["electricity"],
    attacks: [
      {
        id: "slam",
        name: "Pancada ácida",
        kind: "natural",
        damage: "1d6",
        damageType: "bludgeoning",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 10,
        attackBonus: 0,
        damageBonus: 0,
        slotId: "slam",
        naturalRole: "primary",
        strMultiplier: 1,
        extraDamage: { dice: "1d6", type: "acid", label: "ácido" },
      },
    ],
    abilitiesSpec: [
      {
        id: "cube-engulf",
        name: "Engolfar",
        trigger: "active",
        cost: "standard",
        target: { maxAbsoluteSize: "medium" },
        effect: {
          kind: "engulf",
          save: "ref",
          saveDc: 13,
          escapeDc: 13,
          engulfAcidDice: "1d6",
          engulfParalysisDc: 20,
          engulfParalysisDurationDice: "3d6",
        },
      },
      {
        id: "cube-paralysis",
        name: "Paralisia",
        trigger: "on-hit",
        attackIds: ["slam"],
        cost: "free-on-hit",
        effect: {
          kind: "save-effect",
          save: "fort",
          saveDc: 20,
          onSave: "negates",
          onFail: {
            condition: "paralyzed",
            durationDice: "3d6",
            immuneCreatureTypes: ["undead", "construct"],
          },
        },
      },
    ],
    catalogBadges: [
      {
        id: "cube-engulf",
        label: "Engolfar + Ácido + Paralisia (Ref CD 13 / Fort CD 20)",
        status: "executable",
        detail: "Avança engolfando alvos Médios ou menores com ácido recorrente e paralisia.",
      },
      {
        id: "cube-transparent",
        label: "Transparência (Observar CD 15)",
        status: "pending",
        detail: "Detecção pré-combate de transparência fica a cargo do mestre.",
      },
    ],
  },
  {
    canonicalId: "wraith",
    tacticalProfile: "skirmisher",
    incorporeal: true,
    catalogBadges: [
      {
        id: "wraith-incorporeal",
        label: "Incorpóreo (imune a agarrar/derrubar)",
        status: "executable",
        detail: "Impede manobras físicas de agarrar e derrubar.",
      },
      {
        id: "wraith-drain",
        label: "Dreno de Constituição",
        status: "pending",
        detail: "Dreno de atributo entra na Fase D.",
      },
    ],
  },
  {
    canonicalId: "spectre",
    tacticalProfile: "skirmisher",
    incorporeal: true,
    catalogBadges: [
      {
        id: "spectre-incorporeal",
        label: "Incorpóreo (imune a agarrar/derrubar)",
        status: "executable",
        detail: "Impede manobras físicas de agarrar e derrubar.",
      },
      {
        id: "spectre-energy-drain",
        label: "Dreno de Energia",
        status: "pending",
        detail: "Níveis negativos entram na Fase D.",
      },
    ],
  },
  {
    canonicalId: "shadow",
    tacticalProfile: "skirmisher",
    incorporeal: true,
    catalogBadges: [
      {
        id: "shadow-incorporeal",
        label: "Incorpóreo (imune a agarrar/derrubar)",
        status: "executable",
        detail: "Impede manobras físicas de agarrar e derrubar.",
      },
      {
        id: "shadow-str-damage",
        label: "Dano de Força",
        status: "pending",
        detail: "Dano de atributo entra na Fase D.",
      },
    ],
  },
  {
    canonicalId: "fleshraker",
    tacticalProfile: "skirmisher",
    naturalSlots: [
      { id: "claw-left", attackId: "claw-left", role: "primary", label: "Garra esquerda" },
      { id: "claw-right", attackId: "claw-right", role: "primary", label: "Garra direita" },
      { id: "bite", attackId: "bite", role: "secondary", label: "Mordida" },
      { id: "tail", attackId: "tail", role: "secondary", label: "Cauda" },
    ],
    abilitiesSpec: [
      {
        id: "fleshraker-leaping-pounce",
        name: "Bote Saltador (Ext)",
        trigger: "passive",
        cost: "full-round",
        // MM III p.40, fotografia fornecida pelo Mestre: carga + um rake,
        // não o Pounce genérico. Cadeia opposed trip/grapple/pin em preparação.
        effect: {kind:"leaping-pounce"},
      },
      {
        id: "fleshraker-poison",
        name: "Veneno de Fleshraker (Ext)",
        trigger: "on-hit",
        // Regra MM III p.40: garras e cauda injetam veneno; mordida NÃO possui veneno na ficha-base.
        attackIds: ["claw-left", "claw-right", "tail"],
        cost: "free-on-hit",
        effect: {
          kind: "poison",
          save: "fort",
          saveDc: 14,
          ability: "dex",
          abilityDamageDice: "1d6",
        },
      },
    ],
    catalogBadges: [
      {
        id: "fleshraker-poison",
        label: "Veneno inicial nas garras/cauda (Fort CD 14, 1d6 Des)",
        status: "executable",
        detail: "Garras e cauda injetam veneno (dano inicial de Destreza); mordida e Rasgar não injetam veneno. No Treino Tático/Arena Sandbox local, segunda etapa após 1 minuto; demais modos ainda manuais. Em Forma Selvagem usa CD por DV/CON do herói.",
      },
      {
        id: "fleshraker-pounce-rake",
        label: "Bote Saltador e Rasgar (Ext) — parcial (MM III p.40)",
        status: "partial",
        detail: "Investida legal: ataque total + um Rasgar, sem mordida e cauda contra o mesmo alvo na rodada. Derrubar e veneno secundário em piloto de treino local; Agarrar/Imobilizar também no treino isolado entre corpos de uma célula sem alteração de forma/voo. Demais casos e dano subsequente requerem adjudicação.",
      },
    ],
  },
  {
    canonicalId: "deinonychus",
    tacticalProfile: "skirmisher",
    attacks: [
      {
        id: "talons",
        name: "Garras dos pés",
        kind: "natural",
        damage: "1d8",
        damageType: "slashing",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: 0,
        damageBonus: 0,
        slotId: "talons",
        naturalRole: "primary",
        strMultiplier: 1,
        unarmed: true,
      },
      {
        id: "foreclaw-left",
        name: "Garra dianteira esquerda",
        kind: "natural",
        damage: "1d3",
        damageType: "slashing",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: -5,
        damageBonus: 0,
        slotId: "foreclaw-left",
        naturalRole: "secondary",
        strMultiplier: 0.5,
        unarmed: true,
      },
      {
        id: "foreclaw-right",
        name: "Garra dianteira direita",
        kind: "natural",
        damage: "1d3",
        damageType: "slashing",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: -5,
        damageBonus: 0,
        slotId: "foreclaw-right",
        naturalRole: "secondary",
        strMultiplier: 0.5,
        unarmed: true,
      },
      {
        id: "bite",
        name: "Mordida",
        kind: "natural",
        damage: "2d4",
        damageType: "piercing",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: -5,
        damageBonus: 0,
        slotId: "bite",
        naturalRole: "secondary",
        strMultiplier: 0.5,
        unarmed: true,
      },
    ],
    naturalSlots: [
      { id: "talons", attackId: "talons", role: "primary", label: "Garras dos pés" },
      { id: "foreclaw-left", attackId: "foreclaw-left", role: "secondary", label: "Garra dianteira esquerda" },
      { id: "foreclaw-right", attackId: "foreclaw-right", role: "secondary", label: "Garra dianteira direita" },
      { id: "bite", attackId: "bite", role: "secondary", label: "Mordida" },
    ],
    abilitiesSpec: [
      {
        id: "deinonychus-pounce",
        name: "Bote (Ext)",
        trigger: "passive",
        cost: "full-round",
        effect: { kind: "pounce" },
      },
    ],
    catalogBadges: [
      {
        id: "deinonychus-errata",
        label: "SRD 3.5 corrigido (Médio, 4 DV, 1,5 m)",
        status: "executable",
        detail: "Ataque total com garras dos pés (1d8), 2 garras dianteiras (1d3) e mordida (2d4).",
      },
      {
        id: "deinonychus-pounce",
        label: "Bote (Pounce)",
        status: "pending",
        detail: "Catalogado conforme MM 3.5 p. 74; validação ponta-a-ponta e UX em Forma Selvagem na Fase B.",
      },
    ],
  },
  {
    canonicalId: "megaraptor",
    tacticalProfile: "skirmisher",
    attacks: [
      {
        id: "talons",
        name: "Garras dos pés",
        kind: "natural",
        damage: "2d6",
        damageType: "slashing",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: 0,
        damageBonus: 0,
        slotId: "talons",
        naturalRole: "primary",
        strMultiplier: 1,
        unarmed: true,
      },
      {
        id: "foreclaw-left",
        name: "Garra dianteira esquerda",
        kind: "natural",
        damage: "1d4",
        damageType: "slashing",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: -5,
        damageBonus: 0,
        slotId: "foreclaw-left",
        naturalRole: "secondary",
        strMultiplier: 0.5,
        unarmed: true,
      },
      {
        id: "foreclaw-right",
        name: "Garra dianteira direita",
        kind: "natural",
        damage: "1d4",
        damageType: "slashing",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: -5,
        damageBonus: 0,
        slotId: "foreclaw-right",
        naturalRole: "secondary",
        strMultiplier: 0.5,
        unarmed: true,
      },
      {
        id: "bite",
        name: "Mordida",
        kind: "natural",
        damage: "2d6",
        damageType: "piercing",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: -5,
        damageBonus: 0,
        slotId: "bite",
        naturalRole: "secondary",
        strMultiplier: 0.5,
        unarmed: true,
      },
    ],
    naturalSlots: [
      { id: "talons", attackId: "talons", role: "primary", label: "Garras dos pés" },
      { id: "foreclaw-left", attackId: "foreclaw-left", role: "secondary", label: "Garra dianteira esquerda" },
      { id: "foreclaw-right", attackId: "foreclaw-right", role: "secondary", label: "Garra dianteira direita" },
      { id: "bite", attackId: "bite", role: "secondary", label: "Mordida" },
    ],
    abilitiesSpec: [
      {
        id: "megaraptor-pounce",
        name: "Bote (Ext)",
        trigger: "passive",
        cost: "full-round",
        effect: { kind: "pounce" },
      },
    ],
    catalogBadges: [
      {
        id: "megaraptor-errata",
        label: "SRD 3.5 corrigido (Grande, 8 DV, 1,5 m)",
        status: "executable",
        detail: "Ataque total com garras dos pés (2d6), 2 garras dianteiras (1d4) e mordida (2d6).",
      },
      {
        id: "megaraptor-pounce",
        label: "Bote (Pounce)",
        status: "pending",
        detail: "Catalogado conforme MM 3.5 p. 75; validação ponta-a-ponta e UX em Forma Selvagem na Fase B.",
      },
    ],
  },
  {
    canonicalId: "cave-troll",
    tacticalProfile: "brute",
    naturalSlots: [
      { id: "claw-left", attackId: "claw-left", role: "primary", label: "Garra esquerda" },
      { id: "claw-right", attackId: "claw-right", role: "primary", label: "Garra direita" },
      { id: "bite", attackId: "bite", role: "secondary", label: "Mordida" },
    ],
    abilitiesSpec: [
      {
        id: "cave-troll-improved-grab",
        name: "Agarrar Aprimorado (Ext)",
        trigger: "on-hit",
        // Auditoria Fase A: mantido inalterado até conferência primária MM III pp. 177–178 (livro ausente em livros/).
        attackIds: ["claw-left", "claw-right", "bite"],
        cost: "free-on-hit",
        effect: { kind: "improved-grab", memberHoldAllowed: false },
      },
      {
        id: "cave-troll-fast-healing",
        name: "Cura Acelerada 8 (Ext)",
        trigger: "passive",
        cost: "free-on-hit",
        effect: { kind: "fast-healing", healAmount: 8 },
      },
    ],
    catalogBadges: [
      {
        id: "cave-troll-natural",
        label: "2 Garras (2d6) + Mordida (1d8) + Agarrar Aprimorado",
        status: "executable",
        detail: "Ataques naturais e Agarrar Aprimorado no motor; escopo exato de arma do Agarrar pendente conferência MM III pp. 177–178.",
      },
      {
        id: "cave-troll-fast-healing",
        label: "Cura Acelerada 8 (qualidade especial — não concedida por Metamorfose)",
        status: "executable",
        detail: "Ativa somente na criatura base; removida em transformações via Metamorfose (e bloqueado em Forma Selvagem animal).",
      },
      {
        id: "cave-troll-rend-dazing",
        label: "Dilacerar (4d6+13), Golpe Atordoante (Fort CD 22), Bote e Rasgar",
        status: "pending",
        detail: "Pendente de fonte primária MM III pp. 177–178 (ausente em livros/) e implementação Fase B.",
      },
    ],
  },
  // ==================== ANIMAIS CURADOS FASE A (MM 3.5 / SRD 3.5 VERIFICADOS) ====================
  {
    canonicalId: "bear-black",
    tacticalProfile: "brute",
    tripStabilityBonus: 4,
    // MM 3.5 p. 285: Urso Negro não possui ataques especiais Ext (sem Agarrar Aprimorado).
    abilitiesSpec: [],
    catalogBadges: [
      {
        id: "bear-black-natural",
        label: "2 Garras (1d4) + Mordida (1d6) — sem Agarrar Aprimorado",
        status: "partial",
        detail: "Confirmado MM 3.5 p. 285: sem ataques especiais extraordinários.",
      },
    ],
  },
  {
    canonicalId: "bear-brown",
    tacticalProfile: "brute",
    tripStabilityBonus: 4,
    abilitiesSpec: [
      {
        id: "bear-brown-improved-grab",
        name: "Agarrar Aprimorado (Ext)",
        trigger: "on-hit",
        // Base MonsterDef mantém attack id "claw"; em transformação multi-slot usa ["claw-left", "claw-right"], nunca mordida.
        attackIds: ["claw"],
        cost: "free-on-hit",
        target: { maxRelativeSize: -1 },
        effect: { kind: "improved-grab", memberHoldAllowed: true, memberHoldPenalty: -20 },
      },
    ],
    catalogBadges: [
      {
        id: "bear-brown-improved-grab",
        label: "Agarrar Aprimorado nas garras (MM 3.5 p. 285)",
        status: "partial",
        detail: "Catalogado somente nas garras (nunca mordida), alvo Médio ou menor; validação ponta-a-ponta e UX na Fase B.",
      },
    ],
  },
  {
    canonicalId: "bear-polar",
    tacticalProfile: "brute",
    tripStabilityBonus: 4,
    abilitiesSpec: [
      {
        id: "bear-polar-improved-grab",
        name: "Agarrar Aprimorado (Ext)",
        trigger: "on-hit",
        attackIds: ["claw"],
        cost: "free-on-hit",
        target: { maxRelativeSize: -1 },
        effect: { kind: "improved-grab", memberHoldAllowed: true, memberHoldPenalty: -20 },
      },
    ],
    catalogBadges: [
      {
        id: "bear-polar-improved-grab",
        label: "Agarrar Aprimorado nas garras (MM 3.5 p. 285)",
        status: "partial",
        detail: "Catalogado somente nas garras (nunca mordida), alvo Médio ou menor; validação ponta-a-ponta e UX na Fase B.",
      },
    ],
  },
  {
    canonicalId: "dire-bear",
    tacticalProfile: "brute",
    tripStabilityBonus: 4,
    abilitiesSpec: [
      {
        id: "dire-bear-improved-grab",
        name: "Agarrar Aprimorado (Ext)",
        trigger: "on-hit",
        attackIds: ["claw"],
        cost: "free-on-hit",
        target: { maxRelativeSize: -1 },
        effect: { kind: "improved-grab", memberHoldAllowed: true, memberHoldPenalty: -20 },
      },
    ],
    catalogBadges: [
      {
        id: "dire-bear-improved-grab",
        label: "Agarrar Aprimorado nas garras (MM 3.5 p. 19)",
        status: "partial",
        detail: "Catalogado somente nas garras (12 DV, exige Druida 12+); validação ponta-a-ponta na Fase B.",
      },
    ],
  },
  {
    canonicalId: "dire-lion",
    tacticalProfile: "skirmisher",
    tripStabilityBonus: 4,
    catalogBadges: [
      {
        id: "dire-lion-pounce-grab",
        label: "Bote e Agarrar Aprimorado na mordida (MM 3.5 pp. 16–17)",
        status: "partial",
        detail: "Catalogado para transformação com slots canônicos (garras + mordida); UX e validação ponta-a-ponta na Fase B.",
      },
      {
        id: "dire-lion-rake",
        label: "Rasgar (1d6+3)",
        status: "pending",
        detail: "Requer kind `rake` e máquina de estados na Fase B.",
      },
    ],
  },
  {
    canonicalId: "dire-tiger",
    tacticalProfile: "skirmisher",
    tripStabilityBonus: 4,
    catalogBadges: [
      {
        id: "dire-tiger-pounce-grab",
        label: "Bote e Agarrar Aprimorado em garra ou mordida (MM 3.5 p. 18)",
        status: "partial",
        detail: "Catalogado para transformação (16 DV — Druida 16+, excede teto 15 DV de Metamorfose); validação Fase B.",
      },
      {
        id: "dire-tiger-rake",
        label: "Rasgar (2d4+4)",
        status: "pending",
        detail: "Requer kind `rake` e máquina de estados na Fase B.",
      },
    ],
  },
  {
    canonicalId: "dire-ape",
    tacticalProfile: "brute",
    catalogBadges: [
      {
        id: "dire-ape-rend",
        label: "Dilacerar (2d6 + 1,5×FOR, ambas as garras no mesmo alvo)",
        status: "partial",
        detail: "Catalogado conforme MM 3.5 p. 16 / SRD 3.5; máquina de estados sob interrupções e UX na Fase B.",
      },
    ],
  },
  {
    canonicalId: "cheetah",
    tacticalProfile: "skirmisher",
    tripStabilityBonus: 4,
    attacks: [
      {
        id: "bite",
        name: "Mordida",
        kind: "natural",
        damage: "1d6",
        damageType: "piercing",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: 0,
        damageBonus: 0,
        trip: true,
        slotId: "bite",
        naturalRole: "primary",
        strMultiplier: 1,
        unarmed: true,
      },
      {
        id: "claw-left",
        name: "Garra esquerda",
        kind: "natural",
        damage: "1d2",
        damageType: "slashing",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: -5,
        damageBonus: 0,
        trip: true,
        slotId: "claw-left",
        naturalRole: "secondary",
        strMultiplier: 0.5,
        unarmed: true,
      },
      {
        id: "claw-right",
        name: "Garra direita",
        kind: "natural",
        damage: "1d2",
        damageType: "slashing",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: -5,
        damageBonus: 0,
        trip: true,
        slotId: "claw-right",
        naturalRole: "secondary",
        strMultiplier: 0.5,
        unarmed: true,
      },
    ],
    naturalSlots: [
      { id: "bite", attackId: "bite", role: "primary", label: "Mordida" },
      { id: "claw-left", attackId: "claw-left", role: "secondary", label: "Garra esquerda" },
      { id: "claw-right", attackId: "claw-right", role: "secondary", label: "Garra direita" },
    ],
    abilitiesSpec: [
      {
        id: "cheetah-trip",
        name: "Derrubar (Ext)",
        trigger: "on-hit",
        // MM 3.5 p. 278 / d20srd: mordida ou garra dispara Derrubar.
        attackIds: ["bite", "claw-left", "claw-right"],
        cost: "free-on-hit",
        target: { maxRelativeSize: 1 },
        effect: { kind: "trip" },
      },
    ],
    catalogBadges: [
      {
        id: "cheetah-trip",
        label: "Derrubar pós-acerto (mordida ou garra)",
        status: "partial",
        detail: "MM 3.5 p. 278: ação livre sem AoO/contra-derrubada; validação UX na Fase B.",
      },
      {
        id: "cheetah-sprint",
        label: "Impulso / Sprint (qualidade especial — excluída em transformação)",
        status: "pending",
        detail: "Qualidade especial 1/hora em investida.",
      },
    ],
  },
  {
    canonicalId: "hyena",
    tacticalProfile: "pack",
    tripStabilityBonus: 4,
    attacks: [
      {
        id: "bite",
        name: "Mordida",
        kind: "natural",
        damage: "1d6",
        damageType: "piercing",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: 0,
        damageBonus: 0,
        trip: true,
        slotId: "bite",
        naturalRole: "primary",
        strMultiplier: 1.5,
        unarmed: true,
      },
    ],
    naturalSlots: [{ id: "bite", attackId: "bite", role: "primary", label: "Mordida" }],
    abilitiesSpec: [
      {
        id: "hyena-trip",
        name: "Derrubar (Ext)",
        trigger: "on-hit",
        attackIds: ["bite"],
        cost: "free-on-hit",
        target: { maxRelativeSize: 1 },
        effect: { kind: "trip" },
      },
    ],
    catalogBadges: [
      {
        id: "hyena-trip",
        label: "Derrubar pós-mordida (MM 3.5 p. 278)",
        status: "partial",
        detail: "Ação livre sem AoO/contra-derrubada; validação UX na Fase B.",
      },
    ],
  },
  {
    canonicalId: "crocodile",
    tacticalProfile: "controller",
    attacks: [
      {
        id: "bite",
        name: "Mordida",
        kind: "natural",
        damage: "1d8",
        damageType: "piercing",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: 0,
        damageBonus: 0,
        slotId: "bite",
        naturalRole: "primary",
        strMultiplier: 1.5,
        unarmed: true,
      },
    ],
    naturalSlots: [{ id: "bite", attackId: "bite", role: "primary", label: "Mordida" }],
    abilitiesSpec: [
      {
        id: "crocodile-improved-grab",
        name: "Agarrar Aprimorado (Ext)",
        trigger: "on-hit",
        attackIds: ["bite"],
        cost: "free-on-hit",
        target: { maxRelativeSize: -1 },
        effect: { kind: "improved-grab", memberHoldAllowed: true, memberHoldPenalty: -20 },
      },
    ],
    catalogBadges: [
      {
        id: "crocodile-improved-grab",
        label: "Agarrar Aprimorado na mordida (MM 3.5 p. 276)",
        status: "partial",
        detail: "Alvo Pequeno ou menor; validação UX na Fase B.",
      },
    ],
  },
  {
    canonicalId: "crocodile-giant",
    tacticalProfile: "controller",
    attacks: [
      {
        id: "bite",
        name: "Mordida",
        kind: "natural",
        damage: "2d8",
        damageType: "piercing",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 10,
        attackBonus: 0,
        damageBonus: 0,
        slotId: "bite",
        naturalRole: "primary",
        strMultiplier: 1.5,
        unarmed: true,
      },
    ],
    naturalSlots: [{ id: "bite", attackId: "bite", role: "primary", label: "Mordida" }],
    abilitiesSpec: [
      {
        id: "crocodile-giant-improved-grab",
        name: "Agarrar Aprimorado (Ext)",
        trigger: "on-hit",
        attackIds: ["bite"],
        cost: "free-on-hit",
        target: { maxRelativeSize: -1 },
        effect: { kind: "improved-grab", memberHoldAllowed: true, memberHoldPenalty: -20 },
      },
    ],
    catalogBadges: [
      {
        id: "crocodile-giant-improved-grab",
        label: "Agarrar Aprimorado na mordida (MM 3.5 p. 276)",
        status: "partial",
        detail: "Enorme (Druida 15+); alvo Grande ou menor; validação UX na Fase B.",
      },
    ],
  },
  {
    canonicalId: "snake-small-viper",
    tacticalProfile: "skirmisher",
    attacks: [
      {
        id: "bite",
        name: "Mordida",
        kind: "natural",
        damage: "1d2",
        damageType: "piercing",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: 0,
        damageBonus: 0,
        slotId: "bite",
        naturalRole: "primary",
        strMultiplier: 1.5,
        unarmed: true,
      },
    ],
    naturalSlots: [{ id: "bite", attackId: "bite", role: "primary", label: "Mordida" }],
    abilitiesSpec: [
      {
        id: "viper-small-poison",
        name: "Veneno de Víbora (Ext)",
        trigger: "on-hit",
        attackIds: ["bite"],
        cost: "free-on-hit",
        effect: { kind: "poison", save: "fort", saveDc: 10, ability: "con", abilityDamageDice: "1d6" },
      },
    ],
    catalogBadges: [
      {
        id: "viper-small-poison",
        label: "Veneno (Fort CD 10 na ficha / DV+CON em transformação, 1d6 Con)",
        status: "partial",
        detail: "MM 3.5 p. 275; dano secundário 1 min pendente Fase B.",
      },
    ],
  },
  {
    canonicalId: "snake-tiny-viper",
    tacticalProfile: "skirmisher",
    attacks: [
      {
        id: "bite",
        name: "Mordida",
        kind: "natural",
        damage: "1d1",
        damageType: "piercing",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 0,
        attackBonus: 0,
        damageBonus: 0,
        slotId: "bite",
        naturalRole: "primary",
        strMultiplier: 1.5,
        unarmed: true,
      },
    ],
    naturalSlots: [{ id: "bite", attackId: "bite", role: "primary", label: "Mordida" }],
    abilitiesSpec: [
      {
        id: "viper-tiny-poison",
        name: "Veneno de Víbora (Ext)",
        trigger: "on-hit",
        attackIds: ["bite"],
        cost: "free-on-hit",
        effect: { kind: "poison", save: "fort", saveDc: 10, ability: "con", abilityDamageDice: "1d6" },
      },
    ],
    catalogBadges: [
      {
        id: "viper-tiny-poison",
        label: "Veneno (Fort CD 10 na ficha / DV+CON em transformação, 1d6 Con)",
        status: "partial",
        detail: "MM 3.5 pp. 274–275; dano secundário 1 min pendente Fase B.",
      },
    ],
  },
  {
    canonicalId: "war-troll",
    tacticalProfile: "brute",
    catalogBadges: [
      {
        id: "war-troll-dazing-blow",
        label: "Golpe Pasmante (Ext, Fort CON-based, pasmo 1 rod.)",
        status: "executable",
        detail: "MM III p. 181: arma corpo a corpo ou garra; mordida não dispara; imune a construtos/mortos-vivos.",
      },
      {
        id: "war-troll-regeneration",
        label: "Regeneração 9 (ácido) / RD 5 / RM 20 (ficha de monstro)",
        status: "pending",
        detail: "Qualidades especiais da criatura base (não concedidas por Metamorfose/Dracônica); regeneração pendente no monstro avulso.",
      },
    ],
  },
];

const ALL_OVERLAYS: readonly CuratedMonsterOverlay[] = [
  ...OVERLAYS,
  ...PHASE5_MONSTER_OVERLAYS,
];

export const CURATED_MONSTER_OVERLAYS: ReadonlyMap<string, CuratedMonsterOverlay> = new Map(
  ALL_OVERLAYS.map((overlay) => [overlay.canonicalId, overlay]),
);

export function getCuratedMonsterOverlay(canonicalId: string): CuratedMonsterOverlay | undefined {
  return CURATED_MONSTER_OVERLAYS.get(canonicalId);
}

export function applyCuratedMonsterOverlay(base: MonsterDef): MonsterDef {
  const overlay = CURATED_MONSTER_OVERLAYS.get(base.id);
  const inferredIncorporeal =
    overlay?.incorporeal ??
    base.incorporeal ??
    (/\bincorporeal\b/i.test(base.type) || /\bincorporeal\b/i.test(base.specialQualitiesText ?? ""));
  if (!overlay) {
    return inferredIncorporeal && !base.incorporeal ? { ...base, incorporeal: true } : base;
  }
  return {
    ...base,
    tacticalProfile: overlay.tacticalProfile,
    attacks: overlay.attacks ? overlay.attacks.map((attack) => ({ ...attack })) : base.attacks,
    naturalSlots: overlay.naturalSlots ? overlay.naturalSlots.map((slot) => ({ ...slot })) : base.naturalSlots,
    abilitiesSpec: overlay.abilitiesSpec ? structuredClone(overlay.abilitiesSpec) : base.abilitiesSpec,
    grappleBonus: overlay.grappleBonus ?? base.grappleBonus,
    tripStabilityBonus: overlay.tripStabilityBonus ?? base.tripStabilityBonus,
    incorporeal: inferredIncorporeal,
    extraStandardPerRound: overlay.extraStandardPerRound ?? base.extraStandardPerRound,
    damageImmunities: overlay.damageImmunities ? [...overlay.damageImmunities] : base.damageImmunities,
    damageVulnerabilities: overlay.damageVulnerabilities
      ? [...overlay.damageVulnerabilities]
      : base.damageVulnerabilities,
    damageResistances: overlay.damageResistances
      ? { ...overlay.damageResistances }
      : base.damageResistances,
  };
}

export interface MonsterSupportSummary {
  status: CatalogSupportStatus;
  label: string;
  badges: MonsterAbilityBadge[];
}

export function describeMonsterSupport(monster: MonsterDef): MonsterSupportSummary {
  const overlay = CURATED_MONSTER_OVERLAYS.get(monster.id);
  if (overlay?.catalogBadges && overlay.catalogBadges.length > 0) {
    const badges = overlay.catalogBadges.map((b) => ({ ...b }));
    const hasExec = badges.some((b) => b.status === "executable");
    const hasPending = badges.some((b) => b.status === "pending" || b.status === "partial");
    if (hasExec && hasPending) {
      return { status: "partial", label: "Parcialmente executável", badges };
    }
    if (hasExec) {
      return { status: "executable", label: "Executável", badges };
    }
    return { status: "pending", label: "Em implementação", badges };
  }

  const badges: MonsterAbilityBadge[] = [];
  if (monster.attacks.some((a) => a.trip)) {
    badges.push({
      id: `${monster.id}-trip`,
      label: "Derrubar",
      status: "executable",
      detail: "Derrubar pós-acerto ativo no motor.",
    });
  }
  if (monster.incorporeal) {
    badges.push({
      id: `${monster.id}-incorporeal`,
      label: "Incorpóreo",
      status: "executable",
      detail: "Imune a agarrar e derrubar físicos comuns.",
    });
  }
  const hasSpecialText = Boolean(
    monster.specialAttacksText &&
      monster.specialAttacksText.trim() !== "-" &&
      monster.specialAttacksText.trim() !== "—",
  );
  if (hasSpecialText && !monster.abilitiesSpec?.length) {
    const onlyTrip = /^\s*trip\s*$/i.test(monster.specialAttacksText ?? "");
    if (!onlyTrip) {
      badges.push({
        id: `${monster.id}-special-pending`,
        label: monster.specialAttacksText!,
        status: "pending",
        detail: "Texto da ficha SRD ainda sem implementação curada no motor.",
      });
    }
  }

  if (badges.length === 0) {
    return { status: "executable", label: "Básico executável", badges: [] };
  }
  const hasExec = badges.some((b) => b.status === "executable");
  const hasPending = badges.some((b) => b.status === "pending");
  if (hasExec && hasPending) return { status: "partial", label: "Parcialmente executável", badges };
  if (hasExec) return { status: "executable", label: "Executável", badges };
  return { status: "pending", label: "Em implementação", badges };
}

/** Valida consistência referencial de todos os overlays curados. */
export function validateCuratedMonsterOverlays(catalog: readonly MonsterDef[]): string[] {
  const errors: string[] = [];
  const byId = new Map(catalog.map((m) => [m.id, m]));
  for (const overlay of ALL_OVERLAYS) {
    const monster = byId.get(overlay.canonicalId);
    if (!monster) {
      errors.push(`Overlay referencia monstro inexistente: ${overlay.canonicalId}`);
      continue;
    }
    const attackIds = new Set(monster.attacks.map((a) => a.id));
    const slotIds = new Set<string>();
    for (const slot of monster.naturalSlots ?? []) {
      if (slotIds.has(slot.id)) {
        errors.push(`Slot duplicado ${slot.id} em ${monster.id}`);
      }
      slotIds.add(slot.id);
      if (!attackIds.has(slot.attackId)) {
        errors.push(`Slot ${slot.id} de ${monster.id} aponta para ataque inexistente ${slot.attackId}`);
      }
    }
    const abilityIds = new Set<string>();
    for (const spec of monster.abilitiesSpec ?? []) {
      if (abilityIds.has(spec.id)) {
        errors.push(`Habilidade duplicada ${spec.id} em ${monster.id}`);
      }
      abilityIds.add(spec.id);
      for (const atkId of spec.attackIds ?? []) {
        if (!attackIds.has(atkId)) {
          errors.push(`Habilidade ${spec.id} de ${monster.id} referencia ataque inexistente ${atkId}`);
        }
      }
    }
  }
  return errors;
}
