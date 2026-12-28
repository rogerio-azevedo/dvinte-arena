import { MONSTERS } from "@/lib/data/srd/monsters";
import { DEFAULT_DRAGONSHAPE_ADJUDICATION_POLICY } from "./armor-dragonshape";
import { hasCondition } from "./conditions";
import { deriveLegacyTransformedAttacks } from "./transformation-legacy";
import { composeTransformedCombatantAttacks, deriveTransformedAttacks } from "./transformation";
import type {
  AttackProfile,
  Combatant,
  DamageType,
  MorphicWeaponKind,
  MorphicWeaponSlotState,
  NaturalSlot,
  Size,
} from "./types";

/**
 * Limite explícito de balanceamento do MVP do DVinte para Armas Mórficas (1 slot mórfico ativo por vez).
 * Não é um teto oficial do livro Complete Warrior; a estrutura `morphicWeapons[]` permanece extensível.
 */
export const WARSHAPER_MVP_MAX_MORPHIC_SLOTS = 1;

export const MORPHIC_WEAPON_KINDS: readonly MorphicWeaponKind[] = [
  "bite",
  "claw",
  "gore",
  "slam",
  "tail",
  "sting",
];

export const MORPHIC_WEAPON_LABELS_PT: Record<MorphicWeaponKind, string> = {
  bite: "Mordida",
  claw: "Garra",
  gore: "Chifrada",
  slam: "Pancada",
  tail: "Cauda",
  sting: "Ferrão",
};

export const MORPHIC_WEAPON_DAMAGE_TYPE: Record<MorphicWeaponKind, DamageType> = {
  bite: "piercing",
  claw: "slashing",
  gore: "piercing",
  slam: "bludgeoning",
  tail: "bludgeoning",
  sting: "piercing",
};

/** Tabela 5-1 do Livro dos Monstros (SRD 3.5) — dano base de arma natural por porte. */
const TABLE_5_1_DAMAGE: Record<MorphicWeaponKind, Partial<Record<Size, string>>> = {
  bite: { fine: "1d1", diminutive: "1d2", tiny: "1d3", small: "1d4", medium: "1d6", large: "1d8", huge: "2d6", gargantuan: "2d8", colossal: "4d6" },
  claw: { fine: "1d1", diminutive: "1d1", tiny: "1d2", small: "1d3", medium: "1d4", large: "1d6", huge: "1d8", gargantuan: "2d6", colossal: "2d8" },
  gore: { fine: "1d1", diminutive: "1d2", tiny: "1d3", small: "1d4", medium: "1d6", large: "1d8", huge: "2d6", gargantuan: "2d8", colossal: "4d6" },
  slam: { fine: "1d1", diminutive: "1d1", tiny: "1d2", small: "1d3", medium: "1d4", large: "1d6", huge: "1d8", gargantuan: "2d6", colossal: "2d8" },
  tail: { fine: "1d1", diminutive: "1d2", tiny: "1d3", small: "1d4", medium: "1d6", large: "1d8", huge: "2d6", gargantuan: "2d8", colossal: "4d6" },
  sting: { fine: "1d1", diminutive: "1d1", tiny: "1d2", small: "1d3", medium: "1d4", large: "1d6", huge: "1d8", gargantuan: "2d6", colossal: "2d8" },
};

/** Progressão oficial D&D 3.5 de categoria de dano (+1 passo de tamanho). */
const DAMAGE_STEP_UP: Readonly<Record<string, string>> = {
  "1d1": "1d2",
  "1d2": "1d3",
  "1d3": "1d4",
  "1d4": "1d6",
  "1d6": "1d8",
  "1d8": "2d6",
  "1d10": "2d8",
  "1d12": "3d6",
  "2d4": "2d6",
  "2d6": "3d6",
  "2d8": "3d8",
  "3d6": "4d6",
  "3d8": "4d8",
  "4d6": "6d6",
  "4d8": "6d8",
  "6d6": "8d6",
  "8d6": "12d6",
};

const WEAPON_KIND_PATTERN: Record<MorphicWeaponKind, RegExp> = {
  bite: /bite|mordida/i,
  claw: /claw|talon|rake|foreclaw|garra/i,
  gore: /gore|horn|tusk|chifrada/i,
  slam: /slam|pancada/i,
  tail: /tail|cauda/i,
  sting: /sting|ferrao|ferrão/i,
};

/** Retorna true somente se o personagem (nunca um companheiro animal/familiar) tem nível mínimo de Metamorfo de Guerra E está fora da forma natural. */
export function isWarshaperTransformed(
  actor: Pick<Combatant, "warshaperLevel" | "activeTransformation" | "companionMeta">,
  minLevel = 1,
): boolean {
  if (actor.companionMeta) return false;
  return (actor.warshaperLevel ?? 0) >= minLevel && Boolean(actor.activeTransformation);
}

/** Sobe o dado de dano de uma arma natural em uma categoria oficial (SRD 3.5 / Complete Warrior p. 80). */
export function stepUpNaturalDamageDie(dice: string): string {
  const clean = dice.trim().toLowerCase();
  return DAMAGE_STEP_UP[clean] ?? clean;
}

/** Dano base de arma natural recém-crescida pela Tabela 5-1 do Livro dos Monstros segundo porte atual. */
export function morphicNewWeaponDamage(kind: MorphicWeaponKind, size: Size): string {
  return TABLE_5_1_DAMAGE[kind][size] ?? "1d6";
}

/** Metamorfo de Guerra Nv 2 — Corpo Mórfico (+4 FOR e +4 CON apenas enquanto transformado). */
export function morphicBodyAbilityBonuses(
  actor: Pick<Combatant, "warshaperLevel" | "activeTransformation">,
): { str: number; con: number } {
  if (!isWarshaperTransformed(actor, 2)) return { str: 0, con: 0 };
  return { str: 4, con: 4 };
}

/** Bônus de PV de Corpo Mórfico (+2 PV atuais e máximos por DV/nível — não são PV temporários comuns; nunca aplicado a companheiros). */
export function morphicBodyHpBonusForActor(
  actor: Pick<Combatant, "warshaperLevel" | "level" | "companionMeta">,
): number {
  if (actor.companionMeta || (actor.warshaperLevel ?? 0) < 2) return 0;
  return 2 * Math.max(1, actor.level);
}

/** Metamorfo de Guerra Nv 3 — Alcance Mórfico (+5 pés / +1,5 m em ataques naturais apenas transformado). */
export function morphicReachBonusFeet(
  actor: Pick<Combatant, "warshaperLevel" | "activeTransformation">,
): number {
  return isWarshaperTransformed(actor, 3) ? 5 : 0;
}

/** Metamorfo de Guerra Nv 4 — Cura Mórfica passiva: Cura Acelerada 2 apenas enquanto transformado. */
export function morphicFastHealingAmount(
  actor: Pick<Combatant, "warshaperLevel" | "activeTransformation">,
): number {
  return isWarshaperTransformed(actor, 4) ? 2 : 0;
}

/** CD do teste de Concentração para Cura Mórfica ativa (ação de rodada completa = dano total sofrido). */
export function morphicHealingConcentrationDc(
  actor: Pick<Combatant, "hp" | "maxHp" | "nonlethalDamage">,
): number {
  const lethalDamage = Math.max(0, actor.maxHp - actor.hp);
  const nonlethal = Math.max(0, actor.nonlethalDamage ?? 0);
  return lethalDamage + nonlethal;
}

/** Verifica elegibilidade da ação de rodada completa de Cura Mórfica (Nv 4, transformado e ferido). */
export function canUseMorphicHealingFullRound(
  actor: Combatant,
): boolean {
  if (!isWarshaperTransformed(actor, 4)) return false;
  if (hasCondition(actor, "dead") || actor.hp <= 0) return false;
  return morphicHealingConcentrationDc(actor) > 0;
}

/** Metamorfo de Guerra Nv 5 — Multiforme: troca de forma dentro da mesma ativação sem novo uso nem cura extra. */
export function canUseMultimorph(
  actor: Pick<Combatant, "warshaperLevel" | "activeTransformation" | "companionMeta" | "dragonshapePolicy">,
  sourceKind: "wild-shape" | "polymorph" | "draconic-polymorph" | "gm-adjudicated" | "armor-dragonshape",
): boolean {
  if (!isWarshaperTransformed(actor, 5) || actor.activeTransformation?.sourceKind !== sourceKind) {
    return false;
  }
  if (sourceKind === "armor-dragonshape") {
    const policy = actor.dragonshapePolicy ?? DEFAULT_DRAGONSHAPE_ADJUDICATION_POLICY;
    return policy.multimorphPolicy === "same-color-small-medium-only";
  }
  return true;
}

/** Metamorfo de Guerra Nv 5 — Forma Instantânea (apenas para fontes sem limite diário, nunca Druida). */
export function canUseFlashmorph(
  actor: Pick<Combatant, "warshaperLevel" | "unlimitedShapeshiftSource">,
): boolean {
  return (actor.warshaperLevel ?? 0) >= 5 && Boolean(actor.unlimitedShapeshiftSource);
}

function attackMatchesMorphicKind(attack: AttackProfile, kind: MorphicWeaponKind): boolean {
  const rx = WEAPON_KIND_PATTERN[kind];
  return rx.test(attack.id) || rx.test(attack.name);
}

export interface MorphicWeaponOption {
  weaponKind: MorphicWeaponKind;
  labelPt: string;
  mode: "new" | "upgraded";
  resultingDamage: string;
  damageType: DamageType;
  active: boolean;
}

/** Lista as opções de Armas Mórficas disponíveis para a forma atual do Metamorfo de Guerra. */
export function listMorphicWeaponOptions(
  actor: Pick<Combatant, "warshaperLevel" | "activeTransformation" | "size">,
): MorphicWeaponOption[] {
  if (!isWarshaperTransformed(actor, 1)) return [];
  const formId = actor.activeTransformation!.formId;
  const monster = MONSTERS.find((m) => m.id === formId);
  if (!monster) return [];
  const baseDerived = deriveTransformedAttacks(monster);
  const activeSlots = actor.activeTransformation!.morphicWeapons ?? [];

  return MORPHIC_WEAPON_KINDS.map((weaponKind) => {
    const existing = baseDerived.attacks.find((a) => attackMatchesMorphicKind(a, weaponKind));
    const active = activeSlots.some((s) => s.weaponKind === weaponKind);
    if (existing) {
      return {
        weaponKind,
        labelPt: MORPHIC_WEAPON_LABELS_PT[weaponKind],
        mode: "upgraded",
        resultingDamage: stepUpNaturalDamageDie(existing.damage),
        damageType: existing.damageType,
        active,
      };
    }
    return {
      weaponKind,
      labelPt: MORPHIC_WEAPON_LABELS_PT[weaponKind],
      mode: "new",
      resultingDamage: morphicNewWeaponDamage(weaponKind, actor.size),
      damageType: MORPHIC_WEAPON_DAMAGE_TYPE[weaponKind],
      active,
    };
  });
}

/**
 * Aplica deterministamente os slots de Armas Mórficas sobre os ataques naturais base da forma,
 * garantindo alcance atualizado (incluindo Alcance Mórfico) e zero acúmulo infinito.
 */
export function applyMorphicWeaponOverlay(
  baseAttacks: AttackProfile[],
  baseSlots: NaturalSlot[],
  size: Size,
  naturalReachFeet: number,
  morphicWeapons: readonly MorphicWeaponSlotState[] | undefined,
): { attacks: AttackProfile[]; naturalSlots: NaturalSlot[] } {
  const attacks = baseAttacks.map((atk) => ({
    ...atk,
    reachFeet: naturalReachFeet,
  }));
  const naturalSlots = baseSlots.map((slot) => ({ ...slot }));

  if (!morphicWeapons || morphicWeapons.length === 0) {
    return { attacks, naturalSlots };
  }

  for (const mw of morphicWeapons.slice(0, WARSHAPER_MVP_MAX_MORPHIC_SLOTS)) {
    if (mw.kind === "upgraded") {
      // Sobe em +1 categoria o dano das armas naturais daquele tipo presentes na forma
      let upgradedAny = false;
      for (const atk of attacks) {
        if (attackMatchesMorphicKind(atk, mw.weaponKind)) {
          atk.damage = stepUpNaturalDamageDie(atk.damage);
          upgradedAny = true;
        }
      }
      if (upgradedAny) continue;
    }
    // Nova arma natural (Tabela 5-1 por porte atual), adicionada como secundária (ou primária se forma sem ataques)
    const isOnly = attacks.length === 0;
    const role: "primary" | "secondary" = isOnly ? "primary" : "secondary";
    const id = `morphic-${mw.weaponKind}`;
    const label = `${MORPHIC_WEAPON_LABELS_PT[mw.weaponKind]} mórfica`;
    const dmg = morphicNewWeaponDamage(mw.weaponKind, size);
    const dmgType = MORPHIC_WEAPON_DAMAGE_TYPE[mw.weaponKind];
    attacks.push({
      id,
      name: label,
      kind: "natural",
      damage: dmg,
      damageType: dmgType,
      critRange: 20,
      critMultiplier: 2,
      rangeIncrement: 0,
      reachFeet: naturalReachFeet,
      attackBonus: role === "secondary" ? -5 : 0,
      damageBonus: 0,
      slotId: id,
      naturalRole: role,
      strMultiplier: isOnly ? 1.5 : 0.5,
      unarmed: true,
    });
    naturalSlots.push({
      id,
      attackId: id,
      role,
      label,
    });
  }

  return { attacks, naturalSlots };
}

/**
 * Desenvolve ou aprimora uma arma natural via Armas Mórficas (ação de movimento, Nv 1, transformado).
 * No MVP do DVinte aplica teto explícito de 1 slot mórfico ativo (substitui o anterior sem empilhar).
 */
export function selectMorphicWeaponOnCombatant(
  actor: Combatant,
  weaponKind: MorphicWeaponKind,
):
  | { ok: true; slot: MorphicWeaponSlotState; replacedPrevious: boolean }
  | { ok: false; error: string } {
  if (!isWarshaperTransformed(actor, 1)) {
    return {
      ok: false,
      error: "Armas Mórficas só podem ser usadas por Metamorfo de Guerra fora da forma natural.",
    };
  }
  const active = actor.activeTransformation!;
  const monster = MONSTERS.find((m) => m.id === active.formId);
  if (!monster) {
    return { ok: false, error: "Forma ativa não encontrada no catálogo." };
  }

  const baseDerived = active.extraordinaryAbilityVersion ? deriveTransformedAttacks(monster, {
    hasMultiattack: actor.feats.includes("multiattack"),
  }) : deriveLegacyTransformedAttacks(monster);
  const existing = baseDerived.attacks.find((a) => attackMatchesMorphicKind(a, weaponKind));
  const previousSlots = active.morphicWeapons ?? [];
  const replacedPrevious = previousSlots.length > 0;

  const slot: MorphicWeaponSlotState = existing
    ? {
        slotId: existing.slotId ?? existing.id,
        weaponKind,
        kind: "upgraded",
        attackId: existing.id,
        name: `${MORPHIC_WEAPON_LABELS_PT[weaponKind]} aprimorada`,
        damage: stepUpNaturalDamageDie(existing.damage),
        damageType: existing.damageType,
      }
    : {
        slotId: `morphic-${weaponKind}`,
        weaponKind,
        kind: "new",
        attackId: `morphic-${weaponKind}`,
        name: `${MORPHIC_WEAPON_LABELS_PT[weaponKind]} mórfica`,
        damage: morphicNewWeaponDamage(weaponKind, actor.size),
        damageType: MORPHIC_WEAPON_DAMAGE_TYPE[weaponKind],
      };

  // Limite MVP DVinte: mantém até WARSHAPER_MVP_MAX_MORPHIC_SLOTS (1), substituindo slot anterior
  active.morphicWeapons = [slot].slice(0, WARSHAPER_MVP_MAX_MORPHIC_SLOTS);
  const naturalReachFeet = monster.reachFeet + morphicReachBonusFeet(actor);
  const overlaid = applyMorphicWeaponOverlay(
    baseDerived.attacks,
    baseDerived.naturalSlots,
    actor.size,
    naturalReachFeet,
    active.morphicWeapons,
  );
  const composed = active.extraordinaryAbilityVersion ? composeTransformedCombatantAttacks(
    active.baseSnapshot,
    overlaid.attacks,
    overlaid.naturalSlots,
    {
      equipmentMelds: active.equipmentMelds,
      formReachFeet: monster.reachFeet,
    },
  ) : overlaid;
  actor.attacks = composed.attacks;
  actor.naturalSlots = composed.naturalSlots;

  return { ok: true, slot, replacedPrevious };
}
