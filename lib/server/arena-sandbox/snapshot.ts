import { createHash, randomUUID } from "node:crypto";
import { COMPENDIUM_RULES_VERSION } from "@/lib/data/compendium/legal";
import type { InventoryItemInstance } from "@/lib/data/compendium/schema";
import {
  SANDBOX_ARTIFACT_ITEM_PREFIX,
  SANDBOX_INSTANCE_PREFIX,
  SANDBOX_INVENTORY_INSTANCE_PREFIX,
  isSandboxInstanceId,
  isSandboxLocalItemId,
} from "@/lib/game/arena-sandbox";
import { isCampaignArtifactInstance } from "@/lib/game/gm-campaign/artifacts";
import { getWildingClaspBindings, reconcileWildingClaspBindings, withWildingClaspBindings } from "@/lib/rules/wild-shape-equipment";
import type { CharacterBuild, GearKey, HeroVitals } from "@/lib/rules/types";
import {
  SANDBOX_COMPANION_ITEM_PREFIX,
  cloneCompanionEquipmentForSandbox,
  cloneCompanionEquipmentState,
} from "@/lib/rules/companion-equipment";
import {
  SANDBOX_COMPANION_PREFIX,
  computeAnimalCompanionSheet,
  type AnimalCompanionRecord,
} from "@/lib/rules/companions";

const GEAR_KEYS: readonly GearKey[] = [
  "head",
  "eyes",
  "neck",
  "shoulders",
  "body",
  "torso",
  "arms",
  "hands",
  "ring1",
  "ring2",
  "waist",
  "feet",
];

function canonicalize(value: unknown): unknown {
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map(canonicalize);
  const sorted: Record<string, unknown> = {};
  for (const key of Object.keys(value as Record<string, unknown>).sort()) {
    const v = (value as Record<string, unknown>)[key];
    if (v !== undefined) sorted[key] = canonicalize(v);
  }
  return sorted;
}

/**
 * Extrai apenas os campos jogáveis allowlisted de uma ficha oficial,
 * descartando notas privadas, ledgers econômicos, chaves de idempotência
 * ou metadados extras que possam existir no JSON.
 */
export function sanitizeOfficialPlayableBuild(
  source: CharacterBuild,
  ownerId: string,
  ownerName?: string,
): CharacterBuild {
  const safeName =
    ownerName && !ownerName.includes("@") ? ownerName : undefined;
  const clean: CharacterBuild = {
    id: source.id,
    name: source.name,
    raceId: source.raceId,
    classId: source.classId,
    level: source.level,
    alignment: source.alignment,
    baseScores: { ...source.baseScores },
    skillRanks: { ...source.skillRanks },
    feats: [...source.feats],
    weaponId: source.weaponId,
    armorId: source.armorId ?? null,
    shieldId: source.shieldId ?? null,
    spells: [...source.spells],
    xp: source.xp,
    ownerId,
    ...(safeName ? { ownerName: safeName } : {}),
    ...(source.classes
      ? { classes: source.classes.map((entry) => ({ ...entry })) }
      : {}),
    ...(source.deityId ? { deityId: source.deityId } : {}),
    ...(source.domains ? { domains: [...source.domains] } : {}),
    ...(source.grimoire ? { grimoire: structuredClone(source.grimoire) } : {}),
    ...(source.pointBuyBudget !== undefined
      ? { pointBuyBudget: source.pointBuyBudget }
      : {}),
    ...(source.abilityMethod ? { abilityMethod: source.abilityMethod } : {}),
    ...(source.rolledAbilityPool
      ? { rolledAbilityPool: structuredClone(source.rolledAbilityPool) }
      : {}),
    ...(source.secondaryWeaponId !== undefined
      ? { secondaryWeaponId: source.secondaryWeaponId }
      : {}),
    ...(source.tokenId ? { tokenId: source.tokenId } : {}),
    ...(source.profile ? { profile: structuredClone(source.profile) } : {}),
    ...(source.portrait ? { portrait: structuredClone(source.portrait) } : {}),
    ...(source.bag ? { bag: [...source.bag] } : {}),
    ...(source.gear ? { gear: { ...source.gear } } : {}),
    ...(source.weaponFocusId ? { weaponFocusId: source.weaponFocusId } : {}),
    ...(source.spellFocusSchool
      ? { spellFocusSchool: source.spellFocusSchool }
      : {}),
    ...(source.skillFocusId ? { skillFocusId: source.skillFocusId } : {}),
    ...(source.divineMetamagicFeatId
      ? { divineMetamagicFeatId: source.divineMetamagicFeatId }
      : {}),
    ...(source.favoredEnemy ? { favoredEnemy: source.favoredEnemy } : {}),
    ...(source.goldCp !== undefined ? { goldCp: source.goldCp } : {}),
    ...(source.levelScores ? { levelScores: { ...source.levelScores } } : {}),
    ...(source.inventoryInstances
      ? { inventoryInstances: structuredClone(source.inventoryInstances) }
      : {}),
    ...(source.legacyImport
      ? { legacyImport: structuredClone(source.legacyImport) }
      : {}),
    ...(source.gmApprovedRituals
      ? { gmApprovedRituals: [...source.gmApprovedRituals] }
      : {}),
    ...(source.rulesVersion ? { rulesVersion: source.rulesVersion } : {}),
  };
  // Allowlist and verify only the playable 1:1 bindings, not arbitrary JSON.
  const bindings = getWildingClaspBindings(reconcileWildingClaspBindings(source)).map((b) => ({
    claspInstanceId: b.claspInstanceId, targetInstanceId: b.targetInstanceId, targetSlot: b.targetSlot,
  }));
  return withWildingClaspBindings(clean, bindings);
}

/**
 * Calcula um hash determinístico do estado jogável oficial para detectar
 * divergência entre o "pronto" e o "start" (ou revanche).
 */
export function computeHeroSourceRevision(build: CharacterBuild): string {
  const sanitized = sanitizeOfficialPlayableBuild(build, build.ownerId ?? "");
  const { ownerName: _ignoredOwnerName, ...stable } = sanitized;
  void _ignoredOwnerName;
  return createHash("sha256")
    .update(JSON.stringify(canonicalize(stable)))
    .digest("hex")
    .slice(0, 24);
}

/**
 * Verifica se os vitais oficiais de campanha marcam o personagem como morto.
 * Ferimentos comuns e condições transitórias de sessão NÃO impedem o treino
 * (na Arena Sandbox o herói entra com PV e recursos diários cheios).
 */
export function isCampaignHeroOfficiallyDead(
  vitals: HeroVitals | null | undefined,
): boolean {
  if (!vitals) return false;
  return (
    vitals.currentHp <= -10 ||
    (Array.isArray(vitals.conditions) && vitals.conditions.includes("dead"))
  );
}

export function newSandboxInstanceId(): string {
  return `${SANDBOX_INSTANCE_PREFIX}${randomUUID()}`;
}

function isolateInventoryInstance(
  inst: InventoryItemInstance,
  localIndex: number,
  artifactRemap: Map<string, string>,
): InventoryItemInstance {
  const isArtifact = isCampaignArtifactInstance(inst);
  const localItemId = isArtifact
    ? (artifactRemap.get(inst.itemId) ??
      (() => {
        const mapped = `${SANDBOX_ARTIFACT_ITEM_PREFIX}${randomUUID().slice(0, 12)}`;
        artifactRemap.set(inst.itemId, mapped);
        if (inst.instanceId && inst.instanceId !== inst.itemId) {
          artifactRemap.set(inst.instanceId, mapped);
        }
        return mapped;
      })())
    : inst.itemId;

  const localInstanceId = isArtifact
    ? localItemId
    : `${SANDBOX_INVENTORY_INSTANCE_PREFIX}${localIndex}_${randomUUID().slice(0, 8)}`;

  // Se um item ou artefato não foi identificado na campanha, não vazar bônus mágicos secretos
  // nem propriedades não reveladas no snapshot da Arena.
  let resolved = inst.resolved ? structuredClone(inst.resolved) : undefined;
  if (resolved && inst.identified === false) {
    resolved = {
      ...resolved,
      namePt: isArtifact ? "Relíquia não identificada" : "Item não identificado",
      summaryPt: "Propriedades mágicas ainda não reveladas na campanha.",
      magical: false,
      bonuses: [],
      priceCp: null,
    };
  }

  const copy: InventoryItemInstance = {
    instanceId: localInstanceId,
    itemId: localItemId,
    quantity: inst.quantity,
    ...(inst.charges !== undefined ? { charges: inst.charges } : {}),
    ...(inst.maxCharges !== undefined ? { maxCharges: inst.maxCharges } : {}),
    ...(inst.boundSlot ? { boundSlot: inst.boundSlot } : {}),
    ...(inst.composition && inst.identified !== false
      ? { composition: structuredClone(inst.composition) }
      : {}),
    identified: inst.identified,
    ...(inst.paidCp !== undefined ? { paidCp: inst.paidCp } : {}),
    origin: inst.origin,
    rulesVersion: inst.rulesVersion || COMPENDIUM_RULES_VERSION,
    ...(resolved ? { resolved } : {}),
    // Nunca copiar `campaignId` nem `campaignArtifact` (sem titularidade/ledger na campanha)
  };
  return copy;
}

function remapItemId(
  id: string | null | undefined,
  artifactRemap: Map<string, string>,
): string | null | undefined {
  if (!id) return id;
  return artifactRemap.get(id) ?? id;
}

/**
 * Cria um snapshot completamente isolado para uma instância jogável de Arena Sandbox.
 * - Identidade de combate (`build.id`) é sempre um novo `sbx_<uuid>`, nunca o ID oficial.
 * - Remapeia todas as `inventoryInstances` e referências de artefatos de campanha para namespace local.
 * - Remove ledgers econômicos, notas/metadados de campanha e bônus não revelados.
 * - Mantém o mesmo motor D&D 3.5 sem inventar bônus nem copiar ferimentos/condições de sessão.
 */
export function buildSandboxSnapshot(input: {
  sourceBuild: CharacterBuild;
  ownerId: string;
  ownerName?: string;
  instanceId?: string;
}): CharacterBuild {
  const instanceId = input.instanceId ?? newSandboxInstanceId();
  if (!isSandboxInstanceId(instanceId)) {
    throw new Error("Identificador de instância sandbox inválido.");
  }

  const clean = sanitizeOfficialPlayableBuild(
    input.sourceBuild,
    input.ownerId,
    input.ownerName,
  );

  const artifactRemap = new Map<string, string>();
  const isolatedInstances = clean.inventoryInstances
    ? clean.inventoryInstances.map((inst, index) =>
        isolateInventoryInstance(inst, index, artifactRemap),
      )
    : undefined;

  // Remapeia artefatos soltos que porventura existam em bag/slots sem entrada em inventoryInstances
  const remapSlot = (id: string | null | undefined): string | null => {
    if (!id) return null;
    if (artifactRemap.has(id)) return artifactRemap.get(id)!;
    if (id.startsWith("artifact:")) {
      const mapped = `${SANDBOX_ARTIFACT_ITEM_PREFIX}${randomUUID().slice(0, 12)}`;
      artifactRemap.set(id, mapped);
      return mapped;
    }
    return id;
  };

  const weaponId = remapSlot(clean.weaponId) ?? "dagger";
  const secondaryWeaponId =
    clean.secondaryWeaponId !== undefined
      ? remapSlot(clean.secondaryWeaponId)
      : undefined;
  const armorId = remapSlot(clean.armorId);
  const shieldId = remapSlot(clean.shieldId);
  const bag = clean.bag
    ? clean.bag.map((itemId) => remapSlot(itemId) ?? itemId)
    : undefined;
  let gear: Partial<Record<GearKey, string>> | undefined;
  if (clean.gear) {
    gear = {};
    for (const key of GEAR_KEYS) {
      const value = clean.gear[key];
      if (value) gear[key] = remapSlot(value) ?? value;
    }
  }

  const isolated: CharacterBuild = {
    ...clean,
    id: instanceId,
    ownerId: input.ownerId,
    weaponId,
    ...(secondaryWeaponId !== undefined ? { secondaryWeaponId } : {}),
    armorId,
    shieldId,
    ...(bag ? { bag } : {}),
    ...(gear ? { gear } : {}),
    ...(isolatedInstances ? { inventoryInstances: isolatedInstances } : {}),
    shopRevision: 0,
    processedEconomyKeys: [],
    economyLog: [],
  };
  const instanceRemap = new Map((clean.inventoryInstances ?? []).map((inst, index) => [inst.instanceId, isolatedInstances?.[index]?.instanceId]));
  const bindings = getWildingClaspBindings(clean).flatMap((binding) => {
    const claspInstanceId = instanceRemap.get(binding.claspInstanceId);
    const targetInstanceId = instanceRemap.get(binding.targetInstanceId);
    return claspInstanceId && targetInstanceId ? [{ claspInstanceId, targetInstanceId, targetSlot: binding.targetSlot }] : [];
  });
  return reconcileWildingClaspBindings(withWildingClaspBindings(isolated, bindings));
}

/**
 * Verifica se uma ficha contém qualquer identificador reservado ao sandbox
 * (usado como guarda negativa nos endpoints permanentes).
 */
export function buildContainsSandboxArtifacts(build: CharacterBuild): boolean {
  if (isSandboxInstanceId(build.id)) return true;
  if (isSandboxLocalItemId(build.weaponId)) return true;
  if (isSandboxLocalItemId(build.secondaryWeaponId)) return true;
  if (isSandboxLocalItemId(build.armorId)) return true;
  if (isSandboxLocalItemId(build.shieldId)) return true;
  if (build.bag?.some((id) => isSandboxLocalItemId(id))) return true;
  if (build.gear && Object.values(build.gear).some((id) => isSandboxLocalItemId(id))) {
    return true;
  }
  if (
    build.inventoryInstances?.some(
      (inst) =>
        isSandboxLocalItemId(inst.instanceId) ||
        isSandboxLocalItemId(inst.itemId),
    )
  ) {
    return true;
  }
  if (getWildingClaspBindings(build).some((binding) => isSandboxLocalItemId(binding.claspInstanceId) || isSandboxLocalItemId(binding.targetInstanceId))) return true;
  return false;
}

export interface SandboxCompanionSnapshot {
  sourceCompanionId: string;
  sourceOwnerEntityId: string;
  companion: AnimalCompanionRecord;
}

export function isSandboxCompanionId(id: string | null | undefined): boolean {
  return typeof id === "string" && id.startsWith(SANDBOX_COMPANION_PREFIX);
}

/**
 * Cria um snapshot completamente isolado do companheiro animal junto com seu dono na Arena Sandbox:
 * - Novo ID `sbx_comp_<uuid>` vinculado ao `sandboxOwnerId` (nunca ao ID oficial da campanha).
 * - Remove `campaignId` e notas privadas de campanha.
 * - Preserva `sourceCompanionId` separadamente para auditoria de run, sem jamais propagar XP,
 *   saque, morte, ferimentos ou buffs de volta à ficha oficial da campanha.
 */
export function buildSandboxCompanionSnapshot(input: {
  sourceCompanion: AnimalCompanionRecord;
  sandboxOwnerId: string;
  ownerId: string;
  sandboxCompanionId?: string;
  ownerBuild?: CharacterBuild;
}): SandboxCompanionSnapshot {
  if (!isSandboxInstanceId(input.sandboxOwnerId)) {
    throw new Error("Identificador de dono sandbox inválido para snapshot de companheiro.");
  }
  const companionId =
    input.sandboxCompanionId ?? `${SANDBOX_COMPANION_PREFIX}${randomUUID()}`;
  if (!isSandboxCompanionId(companionId)) {
    throw new Error("Identificador de companheiro sandbox inválido.");
  }
  const nowIso = new Date().toISOString();
  const clean: AnimalCompanionRecord = {
    id: companionId,
    ownerContext: input.sourceCompanion.ownerContext,
    ownerEntityId: input.sandboxOwnerId,
    ownerUserId: input.ownerId,
    kind: input.sourceCompanion.kind,
    name: input.sourceCompanion.name,
    speciesId: input.sourceCompanion.speciesId,
    miniId: input.sourceCompanion.miniId,
    status: "active",
    knownTricks: [...input.sourceCompanion.knownTricks],
    bonusTricks: [...input.sourceCompanion.bonusTricks],
    feats: [...input.sourceCompanion.feats],
    skillRanks: { ...input.sourceCompanion.skillRanks },
    ...(input.sourceCompanion.bardingArmorId !== undefined
      ? { bardingArmorId: input.sourceCompanion.bardingArmorId }
      : {}),
    ...(input.sourceCompanion.equipment
      ? {
          equipment: cloneCompanionEquipmentForSandbox({
            sourceState: input.sourceCompanion.equipment,
            sandboxCompanionId: companionId,
            ownerContext: input.sourceCompanion.ownerContext,
          }).state,
        }
      : {}),
    ...(input.sourceCompanion.allowedGearNotes
      ? { allowedGearNotes: [...input.sourceCompanion.allowedGearNotes] }
      : {}),
    ...(input.sourceCompanion.legacyAudit
      ? { legacyAudit: structuredClone(input.sourceCompanion.legacyAudit) }
      : {}),
    // Arena Sandbox inicia com PV cheios e sem condições transitórias de sessão
    vitals: {
      currentHp: input.sourceCompanion.vitals.maxHp,
      maxHp: input.sourceCompanion.vitals.maxHp,
      nonlethalDamage: 0,
      conditions: [],
      updatedAt: nowIso,
    },
    revision: 0,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  if (input.ownerBuild) {
    const sheet = computeAnimalCompanionSheet(input.ownerBuild, clean);
    clean.vitals.maxHp = sheet.maxHp;
    clean.vitals.currentHp = sheet.maxHp;
  }
  return {
    sourceCompanionId: input.sourceCompanion.id,
    sourceOwnerEntityId: input.sourceCompanion.ownerEntityId,
    companion: clean,
  };
}

/**
 * Sanitiza um companheiro de conta avulsa (`legacy-persistent`) para uso em combate de Arena,
 * removendo notas privadas e restaurando vitais cheios para a etapa da Arena sem escrever no banco.
 */
export function sanitizeCompanionForArena(
  sourceCompanion: AnimalCompanionRecord,
  ownerEntityId: string,
  ownerId: string,
  ownerBuild?: CharacterBuild,
): AnimalCompanionRecord {
  const nowIso = new Date().toISOString();
  const clean: AnimalCompanionRecord = {
    id: sourceCompanion.id,
    ownerContext: sourceCompanion.ownerContext,
    ownerEntityId,
    ownerUserId: ownerId,
    kind: sourceCompanion.kind,
    name: sourceCompanion.name,
    speciesId: sourceCompanion.speciesId,
    miniId: sourceCompanion.miniId,
    status: "active",
    knownTricks: [...sourceCompanion.knownTricks],
    bonusTricks: [...sourceCompanion.bonusTricks],
    feats: [...sourceCompanion.feats],
    skillRanks: { ...sourceCompanion.skillRanks },
    ...(sourceCompanion.bardingArmorId !== undefined
      ? { bardingArmorId: sourceCompanion.bardingArmorId }
      : {}),
    ...(sourceCompanion.equipment
      ? { equipment: cloneCompanionEquipmentState(sourceCompanion.equipment) }
      : {}),
    ...(sourceCompanion.allowedGearNotes
      ? { allowedGearNotes: [...sourceCompanion.allowedGearNotes] }
      : {}),
    ...(sourceCompanion.legacyAudit
      ? { legacyAudit: structuredClone(sourceCompanion.legacyAudit) }
      : {}),
    vitals: {
      currentHp: sourceCompanion.vitals.maxHp,
      maxHp: sourceCompanion.vitals.maxHp,
      nonlethalDamage: 0,
      conditions: [],
      updatedAt: nowIso,
    },
    revision: sourceCompanion.revision,
    createdAt: sourceCompanion.createdAt,
    updatedAt: sourceCompanion.updatedAt,
  };
  if (ownerBuild) {
    const sheet = computeAnimalCompanionSheet(ownerBuild, clean);
    clean.vitals.maxHp = sheet.maxHp;
    clean.vitals.currentHp = sheet.maxHp;
  }
  return clean;
}

export function companionContainsSandboxArtifacts(
  record: Pick<AnimalCompanionRecord, "id" | "ownerEntityId" | "equipment">,
): boolean {
  if (isSandboxCompanionId(record.id) || isSandboxInstanceId(record.ownerEntityId)) {
    return true;
  }
  if (
    record.equipment?.instances.some(
      (inst) =>
        inst.instanceId.startsWith(SANDBOX_COMPANION_ITEM_PREFIX) ||
        inst.instanceId.startsWith("sandbox:") ||
        inst.origin === "sandbox-clone",
    )
  ) {
    return true;
  }
  return false;
}

export { remapItemId };
