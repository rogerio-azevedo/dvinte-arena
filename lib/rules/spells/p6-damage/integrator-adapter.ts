import type { SpellDef, SpellList } from "../catalog";
import { resolveBurstAreaPlan, resolveMeteorSwarmPlan, resolveShoutConePlan } from "./area-spells";
import { resolveBlockedP6DamageSpell } from "./blocked-specials";
import { resolveDirectRayPlan } from "./direct-rays";
import { P6_DAMAGE_SPECS, isP6BlockedSpecialSpellId } from "./specs";
import {
  resolveBlightPlan,
  resolveHorridWiltingPlan,
  resolveTouchNegativeEnergyPlan,
} from "./touch-necromancy";
import type {
  P6BlockedSpecialSpellId,
  P6DamageResolutionRequest,
  P6ExecutableDamageSpellId,
  P6HostPrivateResolutionResult,
} from "./types";
import { P6_EXECUTABLE_DAMAGE_SPELL_IDS } from "./types";

/**
 * Ponto de entrada puro unificado para o integrador serial despachar qualquer uma das
 * 12 magias executáveis de P6-DANO (ou bloquear fail-closed qualquer uma das 5 especiais).
 *
 * Não muta `CombatState`, não chama `Math.random()` e não edita registros compartilhados.
 */
export function dispatchP6DamageSpell(
  request:
    | P6DamageResolutionRequest
    | { spellId: P6BlockedSpecialSpellId },
): P6HostPrivateResolutionResult {
  if (isP6BlockedSpecialSpellId(request.spellId)) {
    return resolveBlockedP6DamageSpell(request.spellId);
  }
  const execReq = request as P6DamageResolutionRequest;
  switch (execReq.spellId) {
    case "polar-ray":
    case "searing-light":
      return resolveDirectRayPlan(execReq);
    case "harm":
      return resolveTouchNegativeEnergyPlan({ ...execReq, spellId: "harm" });
    case "inflict-minor-wounds":
      return resolveTouchNegativeEnergyPlan({ ...execReq, spellId: "inflict-minor-wounds" });
    case "blight":
      return resolveBlightPlan(execReq);
    case "horrid-wilting":
      return resolveHorridWiltingPlan(execReq);
    case "shout":
    case "shout-greater":
      return resolveShoutConePlan(execReq);
    case "sunburst":
    case "delayed-blast-fireball":
    case "freezing-sphere":
      return resolveBurstAreaPlan(execReq);
    case "meteor-swarm":
      return resolveMeteorSwarmPlan(execReq);
  }
}

// ============================================================================
// BLUEPRINT PRECISO PARA O INTEGRADOR SERIAL (SEM EDITAR ARQUIVOS COMPARTILHADOS)
// ============================================================================

function legacyClassesFromLevels(levelsByList: Readonly<Record<string, number>>): SpellList[] {
  const out: SpellList[] = [];
  if (levelsByList.wizard !== undefined) out.push("wizard");
  if (levelsByList.sorcerer !== undefined) out.push("sorcerer");
  if (levelsByList.cleric !== undefined) out.push("cleric");
  return out;
}

/**
 * Definições `SpellDef` prontas para o integrador importar em `lib/rules/spells/catalog.ts`
 * durante a integração serial — preservando estritamente `support: "reference"` (sem promover badge).
 */
export const P6_DAMAGE_CATALOG_SPELL_DEFS: readonly SpellDef[] = P6_EXECUTABLE_DAMAGE_SPELL_IDS.map(
  (id): SpellDef => {
    const spec = P6_DAMAGE_SPECS[id];
    const target: SpellDef["target"] =
      spec.targetingKind === "cone" ||
      spec.targetingKind === "burst" ||
      spec.targetingKind === "spread"
        ? "area"
        : "enemy";
    const shape: SpellDef["shape"] =
      spec.areaGeometry?.shape === "cone"
        ? "cone"
        : spec.areaGeometry?.shape === "burst" ||
            spec.areaGeometry?.shape === "spread" ||
            spec.areaGeometry?.shape === "multi-sphere-spread"
          ? "burst"
          : undefined;
    const baseFeet =
      spec.rangeSpec.baseFeet ??
      (spec.rangeSpec.kind === "touch"
        ? 5
        : spec.rangeSpec.kind === "close"
          ? 25
          : spec.rangeSpec.kind === "medium"
            ? 100
            : 400);
    return {
      id: spec.id,
      name: spec.namePt,
      level: spec.defaultCircle,
      school: spec.school,
      target,
      rangeFeet: baseFeet,
      rangeSpec: spec.rangeSpec,
      support: "reference",
      description: `${spec.damageProfile.formulaSummaryPt} (${spec.damageProfile.capSummaryPt}).`,
      classes: legacyClassesFromLevels(spec.levelsByList),
      ...(shape ? { shape } : {}),
      ...(spec.areaGeometry?.radiusFeet ? { radiusFeet: spec.areaGeometry.radiusFeet } : {}),
      ...(spec.save.type !== "none" ? { save: spec.save.type } : {}),
      levelsByList: { ...spec.levelsByList },
      ...(spec.descriptors.length > 0 ? { descriptors: [...spec.descriptors] } : {}),
      components: {
        verbal: spec.components.verbal,
        somatic: spec.components.somatic,
        material: spec.components.material,
      },
    };
  },
);

export type P6RuntimeWiringStrategy =
  | "direct-existing-ray-or-touch"
  | "direct-existing-area-damage"
  | "p6-dedicated-runtime-adapter";

export interface P6IntegratorSpellWiringBlueprint {
  spellId: P6ExecutableDamageSpellId;
  strategy: P6RuntimeWiringStrategy;
  requiresActionPayloadExtension: boolean;
  actionPayloadExtensionNote?: string;
  interactiveRollNeeds: readonly string[];
  runtimeHooksUsed: readonly string[];
  honestSupportAfterIntegration: "reference";
}

/**
 * Mapa exato de ligação por magia para o integrador serial conectar `lib/rules/spells/p6-damage/`
 * ao motor único sem duplicar lógica e sem alterar selos antes de QA real em browser/PG.
 */
export const P6_INTEGRATOR_WIRING_BLUEPRINTS: readonly P6IntegratorSpellWiringBlueprint[] = [
  {
    spellId: "polar-ray",
    strategy: "direct-existing-ray-or-touch",
    requiresActionPayloadExtension: false,
    interactiveRollNeeds: ["P3 RM manual (opcional)", "toque à distância + crítico 20/×2"],
    runtimeHooksUsed: ["resolveAttack(ranged-touch, 20/×2)", "spellResisted", "hurt(cold)"],
    honestSupportAfterIntegration: "reference",
  },
  {
    spellId: "searing-light",
    strategy: "p6-dedicated-runtime-adapter",
    requiresActionPayloadExtension: false,
    interactiveRollNeeds: ["P3 RM manual", "toque à distância + crítico 20/×2 (bloqueado em morto-vivo/constructo)"],
    runtimeHooksUsed: ["computeSearingLightDiceSpec", "resolveAttack(ranged-touch, magic)", "spellResisted", "hurt(magic, ignoreDr:true)"],
    honestSupportAfterIntegration: "reference",
  },
  {
    spellId: "shout",
    strategy: "p6-dedicated-runtime-adapter",
    requiresActionPayloadExtension: false,
    interactiveRollNeeds: ["P3 RM manual", "P2 Fortitude humana (affectsObjects:true)", "duração surdez 2d6"],
    runtimeHooksUsed: ["collectConeTargetsIncludingAllies", "doesLinePenetrateSilenceZone", "isSonicDamageBlockedBySilence", "hurt(sonic)", "applyActiveEffect(deafened)"],
    honestSupportAfterIntegration: "reference",
  },
  {
    spellId: "shout-greater",
    strategy: "p6-dedicated-runtime-adapter",
    requiresActionPayloadExtension: false,
    interactiveRollNeeds: ["P3 RM manual", "P2 Fortitude humana (affectsObjects:true)", "duração surdez 4d6 (metade se passar)"],
    runtimeHooksUsed: ["collectConeTargetsIncludingAllies", "doesLinePenetrateSilenceZone", "isImmuneToStun", "hurt(sonic)", "applyActiveEffect(stunned/deafened)"],
    honestSupportAfterIntegration: "reference",
  },
  {
    spellId: "sunburst",
    strategy: "p6-dedicated-runtime-adapter",
    requiresActionPayloadExtension: false,
    interactiveRollNeeds: ["P3 RM manual", "P2 Reflexos humano (Evasão elegível)"],
    runtimeHooksUsed: ["collectBurstOrSpreadTargetsIncludingAlliesAndSelf", "previewDispelledDarknessInBurst", "applyReflexDamageWithEvasion", "hurt(magic, ignoreDr:true)", "applyActiveEffect(blinded, permanent, dispellable:false)"],
    honestSupportAfterIntegration: "reference",
  },
  {
    spellId: "delayed-blast-fireball",
    strategy: "direct-existing-area-damage",
    requiresActionPayloadExtension: false,
    actionPayloadExtensionNote:
      "Somente detonação imediata (`delayRounds = 0`) liga direto em `area-damage` (`maxDice: 20`, `affectsAlliesAndSelf: true`, `burnObscuringMistCells`); qualquer `delayRounds > 0` deve permanecer fail-closed até entidade temporizada.",
    interactiveRollNeeds: ["P3 RM manual", "P2 Reflexos humano (Evasão elegível)"],
    runtimeHooksUsed: ["collectBurstOrSpreadTargetsIncludingAlliesAndSelf", "burnObscuringMistCells", "applyReflexDamageWithEvasion", "hurt(fire)"],
    honestSupportAfterIntegration: "reference",
  },
  {
    spellId: "freezing-sphere",
    strategy: "p6-dedicated-runtime-adapter",
    requiresActionPayloadExtension: false,
    actionPayloadExtensionNote:
      "Somente modo `immediate-burst` (10 pés, 1d6/NC máx. 15d6 ou 1d8/NC elemental da água); `freeze-water` e `hold-charge` permanecem fail-closed.",
    interactiveRollNeeds: ["P3 RM manual", "P2 Reflexos humano (Evasão elegível)"],
    runtimeHooksUsed: ["collectBurstOrSpreadTargetsIncludingAlliesAndSelf", "applyReflexDamageWithEvasion", "hurt(cold)"],
    honestSupportAfterIntegration: "reference",
  },
  {
    spellId: "horrid-wilting",
    strategy: "p6-dedicated-runtime-adapter",
    requiresActionPayloadExtension: false,
    actionPayloadExtensionNote:
      "Reutiliza o seletor multi-alvo `action.targetIds` de P1B/R2 com dispersão de 60 pés (`validateMultiTargetPairwiseSpread(..., 60)`), sem limite de contagem (como `heal-mass`).",
    interactiveRollNeeds: ["P3 RM manual", "P2 Fortitude humana (vivos apenas; sem Death Ward block)"],
    runtimeHooksUsed: ["validateMultiTargetPairwiseSpread(60)", "hurt(magic, ignoreDr:true)"],
    honestSupportAfterIntegration: "reference",
  },
  {
    spellId: "harm",
    strategy: "p6-dedicated-runtime-adapter",
    requiresActionPayloadExtension: false,
    interactiveRollNeeds: ["P3 RM manual", "toque corpo a corpo (se não morto-vivo voluntário)", "P2 Vontade humana (piso mínimo 1 PV)"],
    runtimeHooksUsed: ["hasDeathWardProtection", "heal + limpeza (morto-vivo)", "hurt com clamp target.hp - 1 (vivo)"],
    honestSupportAfterIntegration: "reference",
  },
  {
    spellId: "inflict-minor-wounds",
    strategy: "direct-existing-ray-or-touch",
    requiresActionPayloadExtension: false,
    interactiveRollNeeds: ["P3 RM manual", "toque corpo a corpo", "P2 Vontade humana (anula)"],
    runtimeHooksUsed: ["ray-or-touch negativeEnergy (dano 1, will negates, cura morto-vivo 1 PV)"],
    honestSupportAfterIntegration: "reference",
  },
  {
    spellId: "blight",
    strategy: "p6-dedicated-runtime-adapter",
    requiresActionPayloadExtension: false,
    interactiveRollNeeds: ["P3 RM manual", "toque corpo a corpo (Planta apenas)", "P2 Fortitude humana"],
    runtimeHooksUsed: ["isPlantUnit", "hurt(magic, ignoreDr:true)"],
    honestSupportAfterIntegration: "reference",
  },
  {
    spellId: "meteor-swarm",
    strategy: "p6-dedicated-runtime-adapter",
    requiresActionPayloadExtension: true,
    actionPayloadExtensionNote:
      "Exige campo aditivo opcional `meteorSpheres?: P6MeteorSphereSpecInput[]` em `CombatAction` + seletor de 4 esferas na UI/ActionBar antes de habilitar `meteor-swarm` em `getLegalActions`.",
    interactiveRollNeeds: [
      "P3 RM manual (1 teste único por alvo para as 4 esferas)",
      "0–4 ataques de toque à distância (+ crítico 20/×2 apenas nos 2d6 contusão)",
      "P2 Reflexos humano por esfera sobreposta (exceto esfera que acertou toque direto)",
    ],
    runtimeHooksUsed: [
      "resolveMeteorSwarmPlan",
      "hurt(bludgeoning, ignoreDr:true)",
      "hurt(fire) por esfera (resistência individual + proteção cumulativa)",
      "burnObscuringMistCells",
    ],
    honestSupportAfterIntegration: "reference",
  },
];

export interface P6SharedFileDeltaStep {
  order: number;
  file: string;
  exactChangePt: string;
}

/**
 * Roteiro mínimo e determinístico de arquivos compartilhados que o integrador serial
 * deverá tocar ao promover P6-DANO para runtime (nenhum destes arquivos foi editado nesta fatia).
 */
export const P6_INTEGRATOR_SHARED_FILE_DELTA: readonly P6SharedFileDeltaStep[] = [
  {
    order: 1,
    file: "lib/rules/spells/canonical-id.ts",
    exactChangePt: "Registrar aliases PT/EN das 12 magias executáveis de `P6_EXECUTABLE_DAMAGE_SPELL_IDS` (manter as 5 bloqueadas fora de rotas executáveis).",
  },
  {
    order: 2,
    file: "lib/rules/spells/catalog.ts",
    exactChangePt: "Importar `P6_DAMAGE_CATALOG_SPELL_DEFS` mantendo `support: \"reference\"` até QA real em browser/PG; NÃO incluir as 5 bloqueadas.",
  },
  {
    order: 3,
    file: "lib/rules/spells/effects.ts",
    exactChangePt:
      "Registrar `polar-ray`, `inflict-minor-wounds` e `delayed-blast-fireball` (detonação imediata) nas famílias existentes `ray-or-touch`/`area-damage`, ou adicionar variante discriminada `p6DamageMechanic` delegando ao adapter de `p6-damage` para as demais 9 (e opcionalmente `meteor-swarm` após campo `meteorSpheres` em `CombatAction`).",
  },
  {
    order: 4,
    file: "lib/rules/spells/runtime-contract.ts & lib/rules/spells/coverage-matrix.ts",
    exactChangePt:
      "Incluir `P6_EXECUTABLE_DAMAGE_SPELL_IDS` em `RUNTIME_UNPROMOTED_REFERENCE_SPELL_IDS` (selo honesto `reference` preservado; linha de base P0 75/80 intacta) e adicionar cobertura por ID em `coverage-matrix.ts`.",
  },
  {
    order: 5,
    file: "lib/rules/spells/p1b-rules.ts",
    exactChangePt:
      "Estender `isP1bMultiTargetSpell` / `getP1bMaxTargets` para aceitar `horrid-wilting` (sem limite de contagem, dispersão 60 pés).",
  },
  {
    order: 6,
    file: "lib/rules/combat/engine.ts & lib/rules/interactive-rolls/*",
    exactChangePt:
      "Conectar `p6-damage/runtime-adapter` (a criar na integração serial) em `getLegalActions`/`applyAction` com: piso 1 PV em `harm`, `affectsObjects: true` em Fortitude de `shout`/`shout-greater`, barreira de Silêncio no trajeto do cone, dissipação de escuridão `< 9º` e cegueira permanente não dissipável em `sunburst`, e campo aditivo `meteorSpheres` quando `meteor-swarm` for habilitado.",
  },
  {
    order: 7,
    file: "lib/ai/tactics.ts & components/arena/ActionBar.tsx",
    exactChangePt:
      "Pontuação tática consciente de fogo amigo em `shout`/`shout-greater`/`sunburst`/`delayed-blast-fireball`/`freezing-sphere`/`meteor-swarm`, aviso visual de fogo amigo sem botão para poupar aliados e seletor multi-alvo 60 pés para `horrid-wilting`.",
  },
];
