import { anyspellDomainEntryId, anyspellSpecForCircle } from "@/lib/rules/anyspell";
import { canonicalizeSpellId } from "@/lib/rules/spells/runtime-contract";
import type {
  AnyspellPreparationMeta,
  CharacterBuild,
  CharacterGrimoire,
  GrimoireSpellSnapshot,
} from "@/lib/rules/types";
import { prepareAnyspellOnBuild } from "@/lib/server/anyspell";

export interface NormalizeImportedAnyspellOptions {
  /** Época de descanso autoritativa da campanha (1 em nova aventura; `save.journeyClock.restEpoch` em late join). */
  targetRestEpoch?: number;
  /** Timestamp ISO da normalização na criação/entrada do herói na campanha. */
  nowIso?: string;
}

/**
 * Normaliza e revalida `grimoire.anyspellPreparations` ao importar uma ficha global em uma
 * NOVA aventura (Solo ou Co-op) ou em entrada legítima (late join entre encontros):
 * - Revalida estritamente contra o validador canônico (`prepareAnyspellOnBuild`):
 *   fonte escrita arcana local (grimório ou pergaminho arcano identificado com cargas; jamais `gm-granted`),
 *   Domínio do Feitiço (`domain:spell`), aprovação do Mestre (`spell-domain-gm-approval`),
 *   slot de domínio preparado (`anyspell` 3º / `anyspell-greater` 6º), círculo arcano, Sabedoria e NC real.
 * - Rejeita/descarta qualquer entrada com fonte ausente, slot inválido, NC adulterado ou `restEpoch` inválido (<1/não-inteiro).
 * - Normaliza `restEpoch` para `targetRestEpoch` (nunca copia `restEpoch: 99` bruto da ficha global)
 *   e reemite identidade local de campanha (`story-import:<hero.id>:ep<epoch>:<entryId>`),
 *   preservando `grimoire.revision` e jamais mutando o objeto fonte.
 */
export function normalizeStoryImportedAnyspell(
  hero: CharacterBuild,
  options: NormalizeImportedAnyspellOptions = {},
): CharacterBuild {
  const rawPreps = hero.grimoire?.anyspellPreparations;
  if (!rawPreps || Object.keys(rawPreps).length === 0) {
    return hero;
  }

  const targetRestEpoch = Math.max(1, Math.floor(options.targetRestEpoch ?? 1));
  const nowIso = options.nowIso ?? new Date().toISOString();
  const originalRevision = hero.grimoire?.revision ?? 0;

  // Clona sem `anyspellPreparations` para revalidar do zero via motor canônico
  const workingBase = structuredClone(hero);
  if (workingBase.grimoire) {
    delete workingBase.grimoire.anyspellPreparations;
  }

  const normalizedPreps: Record<string, AnyspellPreparationMeta> = {};
  const normalizedSnapshots: Record<string, GrimoireSpellSnapshot> = {
    ...(hero.grimoire?.spellSnapshots ? structuredClone(hero.grimoire.spellSnapshots) : {}),
  };

  for (const [rawEntryId, rawMeta] of Object.entries(rawPreps)) {
    if (!rawMeta || typeof rawMeta !== "object") continue;

    // Validação estrutural de slot de domínio e identidade do entryId
    if (rawMeta.domainSlotCircle !== 3 && rawMeta.domainSlotCircle !== 6) continue;
    const spec = anyspellSpecForCircle(rawMeta.domainSlotCircle);
    if (!spec || rawMeta.anyspellSpellId !== spec.id) continue;

    const progressionId =
      typeof rawMeta.progressionId === "string" && rawMeta.progressionId.trim().length > 0
        ? rawMeta.progressionId.trim()
        : "cleric";
    const expectedEntryId = anyspellDomainEntryId(progressionId, spec.id);
    if (rawEntryId !== expectedEntryId || rawMeta.entryId !== expectedEntryId) continue;

    if (typeof rawMeta.arcaneSpellId !== "string" || !rawMeta.arcaneSpellId.trim()) continue;
    const canonicalSpellId = canonicalizeSpellId(rawMeta.arcaneSpellId);

    // Somente fontes escritas locais reais (`scroll` ou `spellbook`); jamais importa `gm-granted` externo
    if (rawMeta.sourceKind !== "scroll" && rawMeta.sourceKind !== "spellbook") continue;

    // Época de origem (se presente) precisa ser inteiro >= 1 (ex.: 99 global válido -> normalizado para targetRestEpoch;
    // valores inválidos como 0, -1, NaN ou não-inteiros são rejeitados)
    if (
      rawMeta.restEpoch !== undefined &&
      (typeof rawMeta.restEpoch !== "number" ||
        !Number.isInteger(rawMeta.restEpoch) ||
        rawMeta.restEpoch < 1)
    ) {
      continue;
    }

    // NC (casterLevel) informado na ficha global precisa ser inteiro >= 1 e bater com o NC real da progressão
    if (
      typeof rawMeta.casterLevel !== "number" ||
      !Number.isInteger(rawMeta.casterLevel) ||
      rawMeta.casterLevel < 1
    ) {
      continue;
    }

    const localImportKey = `story-import:${workingBase.id}:ep${targetRestEpoch}:${expectedEntryId}`;
    const validated = prepareAnyspellOnBuild(
      workingBase,
      {
        domainSlotCircle: rawMeta.domainSlotCircle,
        spellId: canonicalSpellId,
        entryId: expectedEntryId,
        progressionId,
        arcaneListId: rawMeta.arcaneListId,
        sourceKind: rawMeta.sourceKind,
        sourceInstanceId: rawMeta.sourceInstanceId,
        idempotencyKey: localImportKey,
      },
      {
        allowGmGrantedSource: false,
        inCombat: false,
        restEpoch: targetRestEpoch,
        nowIso,
      },
    );
    if (!validated.ok) continue;

    // Rejeita NC adulterado/desatualizado ou círculo arcano incompatível com o validado
    if (rawMeta.casterLevel !== validated.preparation.casterLevel) continue;
    if (
      typeof rawMeta.arcaneCircle === "number" &&
      rawMeta.arcaneCircle !== validated.preparation.arcaneCircle
    ) {
      continue;
    }

    normalizedPreps[expectedEntryId] = {
      ...validated.preparation,
      restEpoch: targetRestEpoch,
      idempotencyKey: localImportKey,
    };
    if (validated.build.grimoire?.spellSnapshots) {
      Object.assign(normalizedSnapshots, validated.build.grimoire.spellSnapshots);
    }
  }

  const nextGrimoire: CharacterGrimoire = {
    ...(workingBase.grimoire ? structuredClone(workingBase.grimoire) : {}),
    revision: originalRevision,
  };
  if (Object.keys(normalizedPreps).length > 0) {
    nextGrimoire.anyspellPreparations = normalizedPreps;
  } else {
    delete nextGrimoire.anyspellPreparations;
  }
  if (Object.keys(normalizedSnapshots).length > 0) {
    nextGrimoire.spellSnapshots = normalizedSnapshots;
  }

  return {
    ...workingBase,
    grimoire: nextGrimoire,
  };
}
