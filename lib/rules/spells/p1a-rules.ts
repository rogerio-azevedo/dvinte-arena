import { getSpellShard } from "@/lib/data/compendium/shards";
import { resolveArmorDragonshapeEnergyResistance } from "../armor-dragonshape";
import type {
  ActiveEffect,
  AttackProfile,
  Combatant,
  DamageReductionEntry,
  DamageType,
  EnergyProtectionType,
  Size,
} from "../types";
import { canonicalizeSpellId } from "./canonical-id";

export const ENERGY_PROTECTION_TYPES: readonly EnergyProtectionType[] = [
  "acid",
  "cold",
  "electricity",
  "fire",
  "sonic",
] as const;

export const ENERGY_PROTECTION_LABEL_PT: Readonly<Record<EnergyProtectionType, string>> = {
  acid: "Ácido",
  cold: "Frio",
  electricity: "Eletricidade",
  fire: "Fogo",
  sonic: "Sônico",
};

const ENERGY_PROTECTION_SET = new Set<string>(ENERGY_PROTECTION_TYPES);

export function isEnergyProtectionType(value: unknown): value is EnergyProtectionType {
  return typeof value === "string" && ENERGY_PROTECTION_SET.has(value);
}

/**
 * Tabela canônica SRD 3.5 de progressão de dados de dano de arma por +1 categoria de tamanho
 * (DMG p. 28 / PHB Table 7-5 / Monster Manual Improving Monsters).
 */
const WEAPON_DAMAGE_STEP_UP: Readonly<Record<string, string>> = {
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
  "2d10": "4d8",
  "3d6": "4d6",
  "3d8": "4d8",
  "4d6": "6d6",
  "4d8": "6d8",
  "6d6": "8d6",
  "6d8": "8d8",
};

const SIZE_ORDER: readonly Size[] = [
  "fine",
  "diminutive",
  "tiny",
  "small",
  "medium",
  "large",
  "huge",
  "gargantuan",
  "colossal",
];

/** Próxima categoria de tamanho SRD 3.5 (ou `null` se já Colossal). */
export function nextLargerSize(size: Size): Size | null {
  const idx = SIZE_ORDER.indexOf(size);
  if (idx < 0 || idx >= SIZE_ORDER.length - 1) return null;
  return SIZE_ORDER[idx + 1]!;
}

/** Alcance natural padrão SRD 3.5 para criaturas bípedes/altas (Tall). */
export function naturalReachForTallSize(size: Size): number {
  switch (size) {
    case "fine":
    case "diminutive":
    case "tiny":
      return 0;
    case "small":
    case "medium":
      return 5;
    case "large":
      return 10;
    case "huge":
      return 15;
    case "gargantuan":
      return 20;
    case "colossal":
      return 30;
  }
}

/** Eleva uma expressão de dado de arma (ex.: `1d8` -> `2d6`, `1d6+1` -> `1d8+1`) em +1 passo de tamanho SRD 3.5. */
export function stepUpWeaponDamageDice(expr: string, steps = 1): string {
  if (steps <= 0) return expr;
  const match = expr.trim().match(/^(\d+d\d+)([+-]\d+)?$/i);
  if (!match) return expr;
  let core = match[1]!.toLowerCase();
  const flat = match[2] ?? "";
  for (let i = 0; i < steps; i += 1) {
    const next = WEAPON_DAMAGE_STEP_UP[core];
    if (!next) break;
    core = next;
  }
  return `${core}${flat}`;
}

/**
 * Retorna true quando o combatente possui crescimento mágico de tamanho ativo (ex.: Força dos Justos)
 * sem espaço constrito.
 */
export function findActiveSizeGrowthEffect(
  actor: Pick<Combatant, "activeEffects"> | undefined,
): ActiveEffect | undefined {
  return (actor?.activeEffects ?? []).find(
    (e) => Boolean(e.sizeGrowthSnapshot) && !e.sizeGrowthSnapshot!.constrainedSpace,
  );
}

/**
 * Dado de dano efetivo de um ataque considerando crescimento mágico ativo (Força dos Justos).
 * Armas de arremesso que deixam a posse retornam ao tamanho normal (SRD 3.5); armas corpo a corpo,
 * naturais e projéteis disparados por arma ampliada (arcos/bestas) escalam +1 categoria.
 */
export function effectiveAttackDamageDice(
  actor: Pick<Combatant, "activeEffects">,
  attack: Pick<AttackProfile, "id" | "kind" | "damage">,
): string {
  const growth = findActiveSizeGrowthEffect(actor);
  if (!growth) return attack.damage;
  if (attack.kind === "touch" || attack.kind === "ranged-touch") return attack.damage;
  if (attack.kind === "ranged" && /\b(?:dagger|javelin|dart|handaxe|spear|shortspear|throwing|sling-stone)\b/i.test(attack.id)) {
    return attack.damage;
  }
  return stepUpWeaponDamageDice(attack.damage, 1);
}

/**
 * Alcance efetivo de ataque corpo a corpo/natural sob crescimento mágico (Força dos Justos:
 * Médio 5 pés -> Grande 10 pés; armas de haste dobram ou adicionam +5 pés conforme base).
 */
export function effectiveAttackReachFeet(
  actor: Pick<Combatant, "activeEffects">,
  attack: Pick<AttackProfile, "kind" | "reachFeet">,
): number {
  if (attack.kind === "ranged" || attack.kind === "ranged-touch") return attack.reachFeet;
  const growth = findActiveSizeGrowthEffect(actor);
  if (!growth?.sizeGrowthSnapshot) return attack.reachFeet;
  const snap = growth.sizeGrowthSnapshot;
  const delta = Math.max(0, snap.newReachFeet - snap.previousReachFeet);
  if (delta <= 0) return attack.reachFeet;
  // Arma de haste (10 pés em tamanho Médio) alcança 15–20 pés em Grande; conservadoramente soma o delta de alcance.
  return Math.max(snap.newReachFeet, attack.reachFeet + delta);
}

/**
 * Verifica se o combatente possui Movimentação Livre ativa (item/classe ou magia Movimentação Livre).
 */
export function hasFreedomOfMovement(
  c: Pick<Combatant, "freedomOfMovement" | "activeEffects"> | null | undefined,
): boolean {
  if (!c) return false;
  if (c.freedomOfMovement) return true;
  return Boolean(c.activeEffects?.some((e) => e.grantsFreedomOfMovement));
}

/**
 * Verifica se o combatente possui proteção contra efeitos de morte, dreno e energia negativa
 * (Soulfire ou magia Proteção contra a Morte).
 */
export function hasDeathWardProtection(
  c: Pick<Combatant, "deathAndNegativeEnergyImmune" | "activeEffects"> | null | undefined,
): { active: boolean; fromSpell: boolean; fromSoulfire: boolean } {
  if (!c) return { active: false, fromSpell: false, fromSoulfire: false };
  const fromSoulfire = Boolean(c.deathAndNegativeEnergyImmune);
  const fromSpell = Boolean(c.activeEffects?.some((e) => e.grantsDeathWard));
  return { active: fromSoulfire || fromSpell, fromSpell, fromSoulfire };
}

/**
 * Verifica se o combatente tem Proteção contra o Mal ativa em si (efeito individual, NÃO aura 3 m).
 */
export function findActiveProtectionFromEvil(
  c: Pick<Combatant, "activeEffects"> | null | undefined,
): ActiveEffect | undefined {
  return (c?.activeEffects ?? []).find((e) => e.protectionFromEvil);
}

/**
 * Verifica se um combatente tem Monge (golpe desarmado elegível para Arma Mágica per SRD 3.5).
 */
export function isMonkWeaponEligible(actor: Pick<Combatant, "classId" | "feats">): boolean {
  return actor.classId === "monk" || actor.feats.includes("improved-unarmed-strike-monk");
}

/**
 * Lista armas manufaturadas elegíveis para Arma Mágica / Arma Mágica Maior (SRD 3.5):
 * - Armas manufaturadas corpo a corpo ou à distância (`kind: "melee" | "ranged"`, não desarmadas comuns).
 * - Golpe desarmado de Monge (exceção explícita do SRD 3.5).
 * - NUNCA armas naturais comuns (`kind: "natural"`).
 */
export function listEligibleManufacturedWeapons(
  target: Pick<Combatant, "attacks" | "classId" | "feats">,
): AttackProfile[] {
  const monk = isMonkWeaponEligible(target);
  return target.attacks.filter((atk) => {
    if (atk.kind === "natural" || atk.kind === "touch" || atk.kind === "ranged-touch") {
      return false;
    }
    if (atk.unarmed) {
      return monk;
    }
    return atk.kind === "melee" || atk.kind === "ranged";
  });
}

/**
 * Lista armas naturais (e golpes desarmados) elegíveis para Presa Mágica / Presa Mágica Maior (SRD 3.5).
 */
export function listEligibleNaturalWeapons(
  target: Pick<Combatant, "attacks">,
): AttackProfile[] {
  return target.attacks.filter((atk) => atk.kind === "natural" || Boolean(atk.unarmed));
}

/**
 * Indica se um ataque possui propriedade obra-prima (sem melhoria mágica +1 ou maior já embutida).
 */
export function isMasterworkAttack(
  attack: Partial<Pick<AttackProfile, "id" | "name" | "masterwork" | "enhancementBonus">> | undefined,
): boolean {
  if (!attack) return false;
  if ((attack.enhancementBonus ?? 0) > 0) return false;
  if (attack.masterwork) return true;
  return /(?:^|[-_\s])(mw|masterwork|obra-prima)(?:$|[-_\s])/i.test(`${attack.id ?? ""} ${attack.name ?? ""}`);
}

/**
 * Determina se um `ActiveEffect` com escopo de arma (`weaponEnhancementScope`) se aplica ao ataque avaliado.
 */
export function doesWeaponEffectApplyToAttack(
  eff: Pick<ActiveEffect, "weaponEnhancementScope" | "weaponTargetAttackId">,
  attack: (Pick<AttackProfile, "kind"> & Partial<Pick<AttackProfile, "id" | "unarmed">>) | undefined,
  actor?: Pick<Combatant, "classId" | "feats">,
): boolean {
  if (!eff.weaponEnhancementScope) return true;
  if (!attack) return false;
  if (eff.weaponTargetAttackId && attack.id !== eff.weaponTargetAttackId) {
    return false;
  }
  switch (eff.weaponEnhancementScope) {
    case "manufactured":
      if (attack.kind === "natural" || attack.kind === "touch" || attack.kind === "ranged-touch") {
        return false;
      }
      if (attack.unarmed) {
        return actor ? isMonkWeaponEligible(actor) : false;
      }
      return attack.kind === "melee" || attack.kind === "ranged";
    case "natural-single":
    case "natural-all":
      return attack.kind === "natural" || Boolean(attack.unarmed);
  }
}

/**
 * Verifica se o ataque é considerado mágico via efeitos ativos (ex.: Arma Mágica, Presa Mágica).
 */
export function isAttackMagicalFromEffects(
  actor: Pick<Combatant, "activeEffects" | "classId" | "feats">,
  attack: Pick<AttackProfile, "id" | "kind" | "unarmed">,
): boolean {
  return Boolean(
    (actor.activeEffects ?? []).some(
      (eff) => eff.makesWeaponMagical && doesWeaponEffectApplyToAttack(eff, attack, actor),
    ),
  );
}

/**
 * Calcula a Redução de Dano de Força dos Justos segundo a errata oficial PHB 3.5 (02/06/2006, p. 273):
 * - NC 1–11: RD 3/mal (ou 3/bem se canaliza energia negativa)
 * - NC 12–14: RD 6/mal (ou 6/bem)
 * - NC 15+: RD 9/mal (ou 9/bem)
 */
export function computeRighteousMightDr(
  actor: Pick<Combatant, "alignment" | "turnUndeadMode">,
  casterLevel: number,
): { amount: number; bypass: "evil" | "good" } {
  const cl = Math.max(1, Math.floor(casterLevel));
  const amount = cl >= 15 ? 9 : cl >= 12 ? 6 : 3;
  const channelsNegative =
    actor.turnUndeadMode === "rebuke" || Boolean(actor.alignment?.endsWith("M"));
  return {
    amount,
    bypass: channelsNegative ? "good" : "evil",
  };
}

/** Resistência elemental concedida por Resistir a Energia (SRD 3.5: 10 / 20 no NC 7 / 30 no NC 11+). */
export function computeResistEnergyAmount(casterLevel: number): number {
  const cl = Math.max(1, Math.floor(casterLevel));
  if (cl >= 11) return 30;
  if (cl >= 7) return 20;
  return 10;
}

/** Reserva máxima de absorção de Proteção contra Energia (SRD 3.5: 12 × NC, máx. 120). */
export function computeProtectionFromEnergyPool(casterLevel: number): number {
  const cl = Math.max(1, Math.floor(casterLevel));
  return Math.min(120, cl * 12);
}

/** Reserva máxima de absorção de Pele Rochosa (SRD 3.5: 10 × NC, máx. 150). */
export function computeStoneskinPool(casterLevel: number): number {
  const cl = Math.max(1, Math.floor(casterLevel));
  return Math.min(150, cl * 10);
}

/**
 * Retorna a resistência elemental efetiva (máximo entre inata, Armadura da Forma Dracônica ativa
 * e `energyResistance` dos efeitos ativos — nunca soma).
 */
export function effectiveEnergyResistanceForType(
  target: Pick<
    Combatant,
    | "damageResistances"
    | "activeEffects"
    | "armorDragonshapeInstance"
    | "meldedEquipment"
    | "activeTransformation"
    | "dragonshapePolicy"
  >,
  damageType: DamageType,
): number {
  let best = target.damageResistances?.[damageType] ?? 0;
  if (target.armorDragonshapeInstance) {
    const armorRes = resolveArmorDragonshapeEnergyResistance({
      equippedArmorInstance: target.armorDragonshapeInstance,
      isArmorEquippedInArmorSlot: true,
      isArmorMelded: Boolean(target.meldedEquipment),
      activeTransformationSourceKind: target.activeTransformation?.sourceKind ?? null,
      policy: target.dragonshapePolicy,
    });
    if (armorRes.status === "active" && armorRes.energyType === damageType) {
      best = Math.max(best, armorRes.effectiveAmount);
    }
  }
  for (const eff of target.activeEffects ?? []) {
    if (eff.energyResistance && eff.energyResistance.type === damageType) {
      best = Math.max(best, eff.energyResistance.amount);
    }
  }
  return best;
}

/**
 * Resumo de todas as resistências e absorções elementais ativas (para Ficha Viva).
 */
export function collectEffectiveEnergyProtections(
  target: Pick<
    Combatant,
    | "damageResistances"
    | "activeEffects"
    | "armorDragonshapeInstance"
    | "meldedEquipment"
    | "activeTransformation"
    | "dragonshapePolicy"
  >,
): {
  resistances: Partial<Record<DamageType, number>>;
  absorptions: Array<{ type: EnergyProtectionType; remaining: number; max: number; label: string }>;
} {
  const resistances: Partial<Record<DamageType, number>> = { ...(target.damageResistances ?? {}) };
  if (target.armorDragonshapeInstance) {
    const armorRes = resolveArmorDragonshapeEnergyResistance({
      equippedArmorInstance: target.armorDragonshapeInstance,
      isArmorEquippedInArmorSlot: true,
      isArmorMelded: Boolean(target.meldedEquipment),
      activeTransformationSourceKind: target.activeTransformation?.sourceKind ?? null,
      policy: target.dragonshapePolicy,
    });
    if (armorRes.status === "active" && armorRes.energyType && armorRes.effectiveAmount > 0) {
      const prev = resistances[armorRes.energyType] ?? 0;
      resistances[armorRes.energyType] = Math.max(prev, armorRes.effectiveAmount);
    }
  }
  const absorptions: Array<{ type: EnergyProtectionType; remaining: number; max: number; label: string }> = [];
  for (const eff of target.activeEffects ?? []) {
    if (eff.energyResistance && eff.energyResistance.amount > 0) {
      const prev = resistances[eff.energyResistance.type] ?? 0;
      resistances[eff.energyResistance.type] = Math.max(prev, eff.energyResistance.amount);
    }
    if (eff.energyAbsorption && eff.energyAbsorption.remaining > 0) {
      absorptions.push({
        type: eff.energyAbsorption.type,
        remaining: eff.energyAbsorption.remaining,
        max: eff.energyAbsorption.max,
        label: eff.label ?? `Proteção contra Energia (${ENERGY_PROTECTION_LABEL_PT[eff.energyAbsorption.type]})`,
      });
    }
  }
  return { resistances, absorptions };
}

/**
 * Coleta entradas de Redução de Dano ativas provenientes de `activeEffects` (ex.: Pele Rochosa, Força dos Justos).
 */
export function collectActiveEffectDamageReductions(
  c: Pick<Combatant, "activeEffects">,
): Array<
  DamageReductionEntry & {
    effectId: string;
    remainingAbsorption?: number;
    maxAbsorption?: number;
    scope?: "all" | "ranged-weapons-only";
  }
> {
  const out: Array<
    DamageReductionEntry & {
      effectId: string;
      remainingAbsorption?: number;
      maxAbsorption?: number;
      scope?: "all" | "ranged-weapons-only";
    }
  > = [];
  for (const eff of c.activeEffects ?? []) {
    const dr = eff.damageReductionEffect;
    if (!dr || dr.amount <= 0) continue;
    if (dr.remainingAbsorption !== undefined && dr.remainingAbsorption <= 0) continue;
    const effectiveAmount =
      dr.remainingAbsorption !== undefined ? Math.min(dr.amount, dr.remainingAbsorption) : dr.amount;
    if (effectiveAmount <= 0) continue;
    out.push({
      amount: effectiveAmount,
      bypass: dr.bypass,
      effectId: eff.id,
      remainingAbsorption: dr.remainingAbsorption,
      maxAbsorption: dr.maxAbsorption,
      ...(dr.scope ? { scope: dr.scope } : {}),
    });
  }
  return out;
}

/**
 * Aplica absorção de `protection-from-energy` (PRIMEIRO, per SRD 3.5) e depois `resist-energy` / resistência inata.
 * Mutável: decrementa a reserva de `energyAbsorption` e remove o efeito se descarregado.
 */
export function resolveEnergyDamageWithEffects(
  target: Combatant,
  amount: number,
  damageType?: DamageType,
): {
  adjusted: number;
  absorbedByProtection: number;
  dischargedProtectionLabels: string[];
  note?: string;
} {
  if (!damageType || amount <= 0) {
    return { adjusted: amount, absorbedByProtection: 0, dischargedProtectionLabels: [] };
  }
  // Fogo Infernal e energia arcana pura não são reduzidos por resistência/proteção a energia comum.
  if (damageType === "hellfire" || damageType === "magic") {
    return { adjusted: amount, absorbedByProtection: 0, dischargedProtectionLabels: [] };
  }
  if (target.damageImmunities?.includes(damageType)) {
    return {
      adjusted: 0,
      absorbedByProtection: 0,
      dischargedProtectionLabels: [],
      note: `imune a ${damageType}`,
    };
  }

  let remaining = amount;
  let absorbedByProtection = 0;
  const dischargedProtectionLabels: string[] = [];
  const notes: string[] = [];

  // 1. SRD 3.5: Proteção contra Energia absorve ANTES de Resistir a Energia até esgotar sua reserva.
  if (isEnergyProtectionType(damageType) && target.activeEffects?.length) {
    const kept: ActiveEffect[] = [];
    for (const eff of target.activeEffects) {
      if (
        remaining > 0 &&
        eff.energyAbsorption &&
        eff.energyAbsorption.type === damageType &&
        eff.energyAbsorption.remaining > 0
      ) {
        const absorbed = Math.min(remaining, eff.energyAbsorption.remaining);
        remaining -= absorbed;
        absorbedByProtection += absorbed;
        const left = eff.energyAbsorption.remaining - absorbed;
        if (left <= 0) {
          dischargedProtectionLabels.push(
            eff.label ?? `Proteção contra Energia (${ENERGY_PROTECTION_LABEL_PT[damageType]})`,
          );
          // Efeito descarregado e removido imediatamente
          continue;
        }
        kept.push({
          ...eff,
          energyAbsorption: { ...eff.energyAbsorption, remaining: left },
        });
      } else {
        kept.push(eff);
      }
    }
    target.activeEffects = kept;
    if (absorbedByProtection > 0) {
      notes.push(`Proteção contra Energia absorveu ${absorbedByProtection} de ${ENERGY_PROTECTION_LABEL_PT[damageType].toLowerCase()}`);
    }
  }

  // 2. Resistir a Energia + resistência inata (sobrepõem via Math.max, nunca acumulam)
  if (remaining > 0) {
    const resist = effectiveEnergyResistanceForType(target, damageType);
    if (resist > 0) {
      const reduced = Math.min(remaining, resist);
      remaining = Math.max(0, remaining - resist);
      notes.push(`resistência ${resist} a ${damageType} (−${reduced})`);
    }
  }

  // 3. Vulnerabilidade (+50%) apenas se restar dano
  if (target.damageVulnerabilities?.includes(damageType) && remaining > 0) {
    remaining += Math.floor(remaining / 2);
    notes.push(`vulnerável a ${damageType} (+50%)`);
  }

  return {
    adjusted: remaining,
    absorbedByProtection,
    dischargedProtectionLabels,
    ...(notes.length > 0 ? { note: notes.join("; ") } : {}),
  };
}

/**
 * Cache leve das entradas do compêndio para validação de Imunidade à Magia (SRD 3.5):
 * círculo <= 4 e `sr.applies === true`.
 */
interface SpellImmunityMeta {
  id: string;
  namePt: string;
  minCircle: number;
  srApplies: boolean;
}

let spellImmunityMetaMap: ReadonlyMap<string, SpellImmunityMeta> | null = null;

function getSpellImmunityMetaMap(): ReadonlyMap<string, SpellImmunityMeta> {
  if (!spellImmunityMetaMap) {
    const map = new Map<string, SpellImmunityMeta>();
    for (const s of getSpellShard()) {
      const circles = Object.values(s.levelsByList);
      const minCircle = circles.length > 0 ? Math.min(...circles) : 99;
      map.set(s.id, {
        id: s.id,
        namePt: s.namePt,
        minCircle,
        srApplies: Boolean(s.spellResistance?.applies),
      });
    }
    spellImmunityMetaMap = map;
  }
  return spellImmunityMetaMap;
}

/** Indica se a magia permite Resistência à Magia no SRD 3.5 (`sr.applies === true`). */
export function spellAllowsSpellResistance(spellId: string): boolean {
  const canonical = canonicalizeSpellId(spellId);
  const meta = getSpellImmunityMetaMap().get(canonical);
  return Boolean(meta?.srApplies);
}

/** Lista canônica de magias de <= `maxCircle` círculo que permitem RM (útil para UI de Imunidade à Magia / Maior). */
export function listSpellImmunityCandidates(
  maxCircle: 4 | 8 = 4,
): Array<{ id: string; namePt: string; minCircle: number }> {
  const out: Array<{ id: string; namePt: string; minCircle: number }> = [];
  for (const meta of getSpellImmunityMetaMap().values()) {
    if (meta.minCircle <= maxCircle && meta.srApplies) {
      out.push({ id: meta.id, namePt: meta.namePt, minCircle: meta.minCircle });
    }
  }
  out.sort((a, b) => a.minCircle - b.minCircle || a.namePt.localeCompare(b.namePt, "pt-BR"));
  return out;
}

/** Máximo de magias protegidas por Imunidade à Magia / Maior (SRD 3.5: 1 a cada 4 NC). */
export function spellImmunityMaxCount(casterLevel: number): number {
  return Math.floor(Math.max(0, Math.floor(casterLevel)) / 4);
}

/**
 * Valida a lista de magias escolhidas para Imunidade à Magia (`maxCircle = 4`) ou
 * Imunidade à Magia Maior (`maxCircle = 8`) segundo SRD 3.5:
 * - Exige NC >= 4 (1 magia a cada 4 níveis).
 * - Cada magia deve existir no compêndio, ser de `<= maxCircle` círculo e permitir RM (`sr.applies === true`).
 * - Deduplica IDs canônicos e respeita o teto de `floor(NC / 4)`.
 */
export function validateSpellImmunitySelection(
  rawIds: readonly string[] | undefined,
  casterLevel: number,
  maxCircle: 4 | 8 = 4,
): { ok: true; ids: string[]; namesPt: string[] } | { ok: false; error: string } {
  const spellLabel = maxCircle === 8 ? "Imunidade à Magia Maior" : "Imunidade à Magia";
  const maxCount = spellImmunityMaxCount(casterLevel);
  if (maxCount <= 0) {
    return {
      ok: false,
      error: `${spellLabel} requer nível de conjurador 4 ou superior (1 magia a cada 4 níveis).`,
    };
  }
  const input = rawIds && rawIds.length > 0 ? rawIds : ["magic-missile"];
  const map = getSpellImmunityMetaMap();
  const seen = new Set<string>();
  const ids: string[] = [];
  const namesPt: string[] = [];

  for (const raw of input) {
    const canonical = canonicalizeSpellId(raw);
    if (seen.has(canonical)) continue;
    const meta = map.get(canonical);
    if (!meta) {
      return { ok: false, error: `Magia desconhecida em ${spellLabel}: ${raw}.` };
    }
    if (meta.minCircle > maxCircle) {
      return {
        ok: false,
        error: `${meta.namePt} (${meta.minCircle}º círculo) excede o limite de ${maxCircle}º círculo de ${spellLabel}.`,
      };
    }
    if (!meta.srApplies) {
      return {
        ok: false,
        error: `${meta.namePt} não permite Resistência à Magia (RM: Não) e não pode ser bloqueada por ${spellLabel}.`,
      };
    }
    seen.add(canonical);
    ids.push(canonical);
    namesPt.push(meta.namePt);
  }

  if (ids.length === 0) {
    return { ok: false, error: `Escolha ao menos 1 magia elegível para ${spellLabel}.` };
  }
  if (ids.length > maxCount) {
    return {
      ok: false,
      error: `${spellLabel} no NC ${casterLevel} protege no máximo ${maxCount} magia(s).`,
    };
  }
  return { ok: true, ids, namesPt };
}

/**
 * Verifica se o alvo possui Imunidade à Magia ativa contra a magia especificada
 * (somente quando a magia permite Resistência à Magia per SRD 3.5).
 */
export function hasSpellImmunityAgainst(
  target: Pick<Combatant, "activeEffects">,
  spellId: string | undefined,
): boolean {
  if (!spellId) return false;
  const canonical = canonicalizeSpellId(spellId);
  if (!spellAllowsSpellResistance(canonical)) return false;
  return Boolean(
    (target.activeEffects ?? []).some((e) => e.spellImmunitySpellIds?.includes(canonical)),
  );
}

/**
 * Consome pontos prevenidos da reserva de Redução de Dano de um `ActiveEffect` (ex.: Pele Rochosa).
 * Remove o efeito imediatamente quando a reserva atinge 0.
 */
export function consumeActiveEffectDrAbsorption(
  target: Pick<Combatant, "activeEffects">,
  effectId: string,
  preventedAmount: number,
): { remaining?: number; dischargedLabel?: string } {
  if (preventedAmount <= 0 || !target.activeEffects?.length) return {};
  let remaining: number | undefined;
  let dischargedLabel: string | undefined;
  const kept: ActiveEffect[] = [];
  for (const eff of target.activeEffects) {
    if (eff.id === effectId && eff.damageReductionEffect?.remainingAbsorption !== undefined) {
      const nextRem = Math.max(0, eff.damageReductionEffect.remainingAbsorption - preventedAmount);
      remaining = nextRem;
      if (nextRem <= 0) {
        dischargedLabel = eff.label ?? "Pele Rochosa";
        continue;
      }
      kept.push({
        ...eff,
        damageReductionEffect: {
          ...eff.damageReductionEffect,
          remainingAbsorption: nextRem,
        },
      });
    } else {
      kept.push(eff);
    }
  }
  target.activeEffects = kept;
  return {
    ...(remaining !== undefined ? { remaining } : {}),
    ...(dischargedLabel ? { dischargedLabel } : {}),
  };
}

/**
 * Calcula a divisão de dano de PV para Escudo no Outro (SRD 3.5):
 * - Alvo sofre metade (arredondado para baixo, mínimo 1 se dano == 1 per FAQ 3.5).
 * - Conjurador recebe a diferença.
 */
export function splitShieldOtherDamage(amount: number): {
  wardedTakes: number;
  casterTakes: number;
} {
  const total = Math.max(0, Math.floor(amount));
  if (total <= 1) {
    return { wardedTakes: total, casterTakes: 0 };
  }
  const wardedTakes = Math.floor(total / 2);
  return { wardedTakes, casterTakes: total - wardedTakes };
}
