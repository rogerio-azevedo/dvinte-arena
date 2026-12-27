/**
 * Frozen derivation for combat/activation snapshots without the new version marker.
 * Baseline 5d23a9e; no new combat rules in this module. Only changed catalog
 * species have frozen fields; all other defs share existing catalog fields.
 */
import type { MonsterDef } from "@/lib/data/srd/monsters";
import type { AbilitySpec, AttackProfile, DamageType, NaturalSlot, TransformationSourceKind } from "./types";
import legacyOverrides from "./transformation-legacy-overrides.json";

const LEGACY_OVERRIDES = legacyOverrides as unknown as Record<string, {
  attacks: AttackProfile[];
  naturalSlots?: NaturalSlot[] | null;
  abilitiesSpec?: AbilitySpec[] | null;
}>;

function legacyMonster(monster: MonsterDef): MonsterDef {
  const override = LEGACY_OVERRIDES[monster.id];
  if (!override) return monster;
  return { ...monster, attacks: override.attacks, naturalSlots: override.naturalSlots ?? undefined, abilitiesSpec: override.abilitiesSpec ?? undefined };
}

const NATURAL_DAMAGE_TYPE_BY_NAME: ReadonlyArray<[RegExp, DamageType]> = [
  [/bite|sting|gore|horn|beak|tusk|quill|spike/i, "piercing"],
  [/claw|talon|rake|foreclaw|pincer/i, "slashing"],
  [/slam|tail|hoof|hooves|wing|tentacle|buffet|stamp|trample/i, "bludgeoning"],
];

function inferNaturalDamageType(name: string): DamageType {
  for (const [pattern, dmgType] of NATURAL_DAMAGE_TYPE_BY_NAME) {
    if (pattern.test(name)) return dmgType;
  }
  return "bludgeoning";
}

function localizeNaturalNamePt(raw: string, index: number, count: number): string {
  const clean = raw.trim().toLowerCase();
  const side = count === 2 ? (index === 0 ? " esquerda" : " direita") : count > 2 ? ` #${index + 1}` : "";
  if (/^foreclaws?$/.test(clean)) return `Garra dianteira${side}`;
  if (/^claws?$/.test(clean)) return `Garra${side}`;
  if (/^talons?$/.test(clean)) return count > 1 ? `Garra dos pés${side}` : "Garras dos pés";
  if (/^bite$/.test(clean)) return "Mordida";
  if (/^tail(\s+slap)?$/.test(clean)) return "Cauda";
  if (/^gore$/.test(clean)) return "Chifrada";
  if (/^slam$/.test(clean)) return `Pancada${side}`;
  if (/^hoof|hooves$/.test(clean)) return `Casco${side}`;
  if (/^sting$/.test(clean)) return "Ferrão";
  if (/^wing$/.test(clean)) return `Asa${side}`;
  if (/^tentacles?$/.test(clean)) return `Tentáculo${side}`;
  if (/^pincers?$/.test(clean)) return `Pinça${side}`;
  return count > 1 ? `${raw.trim()}${side}` : raw.trim();
}

const DERIVED_ATTACKS_CACHE = new WeakMap<
  MonsterDef,
  { attacks: AttackProfile[]; naturalSlots: NaturalSlot[] }
>();

/**
 * Deriva os ataques naturais e slots da forma a partir do overlay curado (quando disponível)
 * ou da rotina `fullAttackText` do SRD 3.5, respeitando alcance real da criatura e primário/secundário.
 */
export function deriveLegacyTransformedAttacks(monster: MonsterDef): {
  attacks: AttackProfile[];
  naturalSlots: NaturalSlot[];
} {
  monster = legacyMonster(monster);
  const cached = DERIVED_ATTACKS_CACHE.get(monster);
  if (cached) {
    return {
      attacks: cached.attacks.map((atk) => ({ ...atk })),
      naturalSlots: cached.naturalSlots.map((slot) => ({ ...slot })),
    };
  }
  const result = computeDerivedTransformedAttacks(monster);
  DERIVED_ATTACKS_CACHE.set(monster, result);
  return {
    attacks: result.attacks.map((atk) => ({ ...atk })),
    naturalSlots: result.naturalSlots.map((slot) => ({ ...slot })),
  };
}

function computeDerivedTransformedAttacks(monster: MonsterDef): {
  attacks: AttackProfile[];
  naturalSlots: NaturalSlot[];
} {
  // Se o monstro já possui overlay curado multi-ataque (ex.: Fleshraker, Deinonychus, Megaraptor, Cave Troll, Wolf)
  if (monster.naturalSlots && monster.naturalSlots.length > 0 && monster.attacks.length > 0) {
    const attacks = monster.attacks.map((atk) => ({
      ...atk,
      kind: "natural" as const,
      reachFeet: atk.reachFeet || monster.reachFeet,
      unarmed: true,
    }));
    const naturalSlots = monster.naturalSlots.map((slot) => ({ ...slot }));
    return { attacks, naturalSlots };
  }

  // Parseia rotina completa SRD (ex.: "2 claws +11 melee (1d8+8) and bite +6 melee (2d6+4)")
  const fullText = monster.fullAttackText?.trim();
  if (fullText && fullText !== "—" && fullText !== "-") {
    const option = fullText.split(/\s+or\s+/i)[0] ?? fullText;
    const segments = option.split(/\s+and\s+/i).map((s) => s.trim()).filter(Boolean);
    const parsedAttacks: AttackProfile[] = [];
    const parsedSlots: NaturalSlot[] = [];

    segments.forEach((seg, segIdx) => {
      const m = seg.match(
        /^(?:(\d+)\s+)?([A-Za-z][A-Za-z' -]*?)\s+[+-]\d+\s+melee\s*\((\d+d\d+)/i,
      );
      if (!m) return;
      const count = m[1] ? Math.min(6, Math.max(1, Number(m[1]))) : 1;
      const rawName = m[2]!.trim();
      const dice = m[3]!;
      const role: "primary" | "secondary" = segIdx === 0 ? "primary" : "secondary";
      const isSingleTotalAttack = segments.length === 1 && count === 1;
      const strMultiplier = isSingleTotalAttack ? 1.5 : role === "primary" ? 1 : 0.5;
      const attackBonus = role === "secondary" ? -5 : 0;
      const baseSlug = rawName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
      const dmgType = inferNaturalDamageType(rawName);
      const canTrip = Boolean(monster.attacks[0]?.trip) && role === "primary";

      for (let i = 0; i < count; i += 1) {
        const suffix =
          count === 2 ? (i === 0 ? "-left" : "-right") : count > 2 ? `-${i + 1}` : "";
        const id = `${baseSlug}${suffix}`;
        const label = localizeNaturalNamePt(rawName, i, count);
        parsedAttacks.push({
          id,
          name: label,
          kind: "natural",
          damage: dice,
          damageType: dmgType,
          critRange: 20,
          critMultiplier: 2,
          rangeIncrement: 0,
          reachFeet: monster.reachFeet,
          attackBonus,
          damageBonus: 0,
          slotId: id,
          naturalRole: role,
          strMultiplier,
          unarmed: true,
          ...(canTrip ? { trip: true } : {}),
        });
        parsedSlots.push({
          id,
          attackId: id,
          role,
          label,
        });
      }
    });

    if (parsedAttacks.length > 0) {
      return { attacks: parsedAttacks, naturalSlots: parsedSlots };
    }
  }

  // Fallback seguro usando os ataques do MonsterDef
  const fallbackAttacks = monster.attacks.map((atk, idx) => {
    const id = atk.id || `natural-${idx + 1}`;
    const role: "primary" | "secondary" =
      atk.naturalRole ?? (idx === 0 ? "primary" : "secondary");
    return {
      ...atk,
      id,
      kind: "natural" as const,
      reachFeet: atk.reachFeet || monster.reachFeet,
      slotId: atk.slotId ?? id,
      naturalRole: role,
      strMultiplier:
        atk.strMultiplier ?? (monster.attacks.length === 1 ? 1.5 : role === "primary" ? 1 : 0.5),
      unarmed: true,
    };
  });
  const fallbackSlots: NaturalSlot[] = fallbackAttacks.map((atk) => ({
    id: atk.slotId ?? atk.id,
    attackId: atk.id,
    role: atk.naturalRole ?? "primary",
    label: atk.name,
  }));
  return { attacks: fallbackAttacks, naturalSlots: fallbackSlots };
}

/**
 * Filtra habilidades especiais da forma segundo a errata D&D 3.5 de Forma Alternativa / Metamorfose:
 * - Concede **ataques especiais extraordinários** (ex.: Veneno nas garras/cauda do Fleshraker, Derrubar, Agarrar Aprimorado).
 * - **NÃO** concede **qualidades especiais extraordinárias** (ex.: Cura Acelerada 8 do Cave Troll, Regeneração, Faro).
 */
export function deriveLegacyTransformedSpecialAbilities(
  monster: MonsterDef,
  sourceKind: TransformationSourceKind,
): AbilitySpec[] {
  monster = legacyMonster(monster);
  if (!monster.abilitiesSpec || monster.abilitiesSpec.length === 0) return [];
  const specs: AbilitySpec[] = [];
  for (const spec of monster.abilitiesSpec) {
    // Regra crítica SRD 3.5: nem Forma Selvagem (Alternate Form) nem Metamorfose (Polymorph) concedem
    // qualidades especiais passivas como Cura Acelerada ou Regeneração!
    if (
      spec.trigger === "passive" &&
      (spec.effect.kind === "fast-healing" || spec.effect.kind === "regeneration")
    ) {
      continue;
    }
    // Ataques especiais extraordinários (veneno, derrubar, agarrar aprimorado, constrição) são concedidos
    if (
      spec.effect.kind === "poison" ||
      spec.effect.kind === "trip" ||
      spec.effect.kind === "improved-grab" ||
      spec.effect.kind === "constrict"
    ) {
      specs.push(structuredClone(spec));
      continue;
    }
    // Em forma adjudicada pelo mestre, permite outras capacidades explícitas exceto regeneração/fast-healing
    if (sourceKind === "gm-adjudicated") {
      specs.push(structuredClone(spec));
    }
  }
  return specs;
}

