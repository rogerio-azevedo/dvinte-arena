import { alignmentMatchesPole } from "./shared";
import { P6_DEFENSE_SPECS } from "./specs";
import type {
  AlignmentWardBonusInput,
  AlignmentWardBonusResult,
  AlignmentWardMentalControlInput,
  AlignmentWardMentalControlResult,
  AlignmentWardSpellId,
  AlignmentWardState,
  AlignmentWardSummonedBarrierInput,
  AlignmentWardSummonedBarrierResult,
  CreateAlignmentWardInput,
  CreateAlignmentWardResult,
  P6MissingStateBlock,
  TriState,
} from "./types";

const MAGIC_CIRCLE_MAX_SUBJECT_DIAMETER_FEET = 20;

function isMagicCircleSpellId(spellId: AlignmentWardSpellId): boolean {
  return P6_DEFENSE_SPECS[spellId].family === "alignment-magic-circle";
}

/**
 * Instancia o estado puro de `protection-from-{chaos,good,law}` ou `magic-circle-against-{chaos,good,law}`.
 * - Modo invertido (`circleMode: "inward"`) de Círculo Mágico exige subsistema de armadilha/binding planar
 *   (janela de 1 rodada, integridade do círculo de prata, diagrama Spellcraft CD 20, teste diário de RM,
 *   Âncora Dimensional) inexistente no runtime atual e é BLOQUEADO EXPLICITAMENTE.
 * - Se o sujeito tocado de um Círculo Mágico for grande demais para caber na área de 10 pés de raio
 *   (diâmetro > 20 pés, ex.: Colossal 30 pés), o SRD 3.5 degrada o efeito para proteção individual apenas.
 */
export function createAlignmentWardState(
  input: CreateAlignmentWardInput,
): CreateAlignmentWardResult {
  const spec = P6_DEFENSE_SPECS[input.spellId];
  const wardMeta = spec.alignmentWard!;
  const isCircle = isMagicCircleSpellId(input.spellId);

  if (isCircle && input.circleMode === "inward") {
    return {
      status: "blocked-missing-state",
      spellId: input.spellId,
      missingStateKeys: [
        "planarBindingTrapState",
        "silverCircleIntegrity",
        "callingSpellOneRoundWindow",
        "spellcraftDc20DiagramState",
        "dimensionalAnchorBindingState",
      ],
      reasonPt: `${spec.namePt} em modo invertido (aprisionar ${wardMeta.inwardTrapPredicatePt ?? "criatura chamada"}) depende de estado de planar binding, integridade do círculo de prata, diagrama (Identificar Magia CD 20) e Âncora Dimensional ainda inexistentes no runtime.`,
    };
  }

  const degradedFromLargeSubject =
    isCircle &&
    input.subjectFootprintFeet !== undefined &&
    input.subjectFootprintFeet > MAGIC_CIRCLE_MAX_SUBJECT_DIAMETER_FEET;

  const mode: AlignmentWardState["mode"] =
    isCircle && !degradedFromLargeSubject ? "outward-emanation" : "single-target";

  const state: AlignmentWardState = {
    spellId: input.spellId,
    mode,
    degradedFromLargeSubject,
    subjectActorId: input.subjectActorId,
    casterLevel: Math.max(1, Math.floor(input.casterLevel)),
    descriptor: wardMeta.descriptor,
    opposedPole: wardMeta.opposedPole,
    blockedSummonedPole: wardMeta.blockedSummonedPole,
    immuneSummonedPole: wardMeta.immuneSummonedPole,
    radiusFeet: mode === "outward-emanation" ? 10 : 0,
    castSequence: input.castSequence ?? 0,
    brokenAgainstActorIds: [],
    active: true,
  };

  return {
    status: "created",
    state,
    ...(degradedFromLargeSubject
      ? {
          notePt: `Sujeito ocupa ${input.subjectFootprintFeet} pés (> 20 pés de diâmetro da emanação): pelo SRD 3.5, ${spec.namePt} atua apenas como proteção individual no sujeito.`,
        }
      : {}),
  };
}

/**
 * Registra quebra da barreira contra contato corporal de uma criatura invocada específica
 * quando o protegido a ataca ou força a barreira contra ela (SRD 3.5).
 */
export function markAlignmentWardBrokenAgainst(
  ward: AlignmentWardState,
  attackerActorId: string,
): AlignmentWardState {
  if (ward.brokenAgainstActorIds.includes(attackerActorId)) {
    return ward;
  }
  return {
    ...ward,
    brokenAgainstActorIds: [...ward.brokenAgainstActorIds, attackerActorId],
  };
}

function checkBeneficiaryCoverage(params: {
  readonly ward: AlignmentWardState;
  readonly beneficiaryActorId: string;
  readonly distanceToSubjectFeet?: number;
  readonly hasLineOfEffect?: TriState;
  readonly wardSuppressedByAntimagic?: boolean;
  readonly beneficiarySuppressedByAntimagic?: boolean;
}): { readonly covered: true } | { readonly covered: false; readonly reasonPt: string } | P6MissingStateBlock {
  const { ward, beneficiaryActorId } = params;
  if (!ward.active) {
    return { covered: false, reasonPt: "Proteção de alinhamento está inativa." };
  }
  if (params.wardSuppressedByAntimagic || params.beneficiarySuppressedByAntimagic) {
    return { covered: false, reasonPt: "Proteção de alinhamento está suprimida por Campo Antimagia." };
  }
  if (beneficiaryActorId === ward.subjectActorId) {
    return { covered: true };
  }
  if (ward.mode === "single-target") {
    return {
      covered: false,
      reasonPt:
        ward.degradedFromLargeSubject
          ? "Círculo Mágico degradado para alvo único por tamanho do sujeito; não cobre outras criaturas."
          : "Magia de alvo único (Proteção); não irradia aura para criaturas adjacentes.",
    };
  }

  const missing: string[] = [];
  if (params.distanceToSubjectFeet === undefined) missing.push("distanceToSubjectFeet");
  if (params.hasLineOfEffect === undefined || params.hasLineOfEffect === "unknown") {
    missing.push("hasLineOfEffect");
  }
  if (missing.length > 0) {
    return {
      status: "blocked-missing-state",
      spellId: ward.spellId,
      missingStateKeys: missing,
      reasonPt:
        "Emanação de Círculo Mágico (10 pés) exige distância até o portador e confirmação de Linha de Efeito (LoE).",
    };
  }

  if (params.distanceToSubjectFeet! > ward.radiusFeet) {
    return {
      covered: false,
      reasonPt: `Beneficiário fora do raio de ${ward.radiusFeet} pés da emanação (${params.distanceToSubjectFeet} pés).`,
    };
  }
  if (params.hasLineOfEffect !== true) {
    return {
      covered: false,
      reasonPt: "Sem Linha de Efeito (LoE) a partir do portador da emanação.",
    };
  }

  return { covered: true };
}

/**
 * Função 1 SRD 3.5: +2 bônus de deflexão na CA e +2 bônus de resistência em TRs contra
 * ataques ou efeitos criados por criaturas do polo oposto (`chaos` / `good` / `law`).
 * - NÃO acumula com outro bônus de deflexão (ex.: Anel de Proteção, Escudo da Fé, Proteção/Círculo).
 * - NÃO acumula com outro bônus de resistência (ex.: Manto de Resistência, Proteção/Círculo).
 * - Aplica-se independentemente da RM do atacante (`bypassesEnemySr: true`).
 * - Falha fechado (`blocked-missing-state`) se a tendência/subtipo do atacante for desconhecida.
 */
export function evaluateAlignmentWardBonuses(
  input: AlignmentWardBonusInput,
): AlignmentWardBonusResult {
  const coverage = checkBeneficiaryCoverage(input);
  if ("status" in coverage) return coverage;
  if (!coverage.covered) {
    return {
      status: "resolved",
      spellId: input.ward.spellId,
      beneficiaryCovered: false,
      attackerMatchesOpposedPole: false,
      deflectionBonusGranted: 0,
      deflectionNetDelta: 0,
      resistanceBonusGranted: 0,
      resistanceNetDelta: 0,
      bypassesEnemySr: true,
      reasonPt: coverage.reasonPt,
    };
  }

  const hasSubtypes = Boolean(input.attackerAlignmentSubtypes && input.attackerAlignmentSubtypes.length > 0);
  if (input.attackerAlignment === "unknown" || (input.attackerAlignment === undefined && !hasSubtypes)) {
    return {
      status: "blocked-missing-state",
      spellId: input.ward.spellId,
      missingStateKeys: ["attackerAlignment"],
      reasonPt: `Não é possível aplicar bônus condicional contra polo "${input.ward.opposedPole}" sem tendência ou subtipo de alinhamento conhecido do atacante.`,
    };
  }

  const alignmentValue = input.attackerAlignment;
  const matches = alignmentMatchesPole(
    alignmentValue,
    input.attackerAlignmentSubtypes,
    input.ward.opposedPole,
  );

  if (!matches) {
    return {
      status: "resolved",
      spellId: input.ward.spellId,
      beneficiaryCovered: true,
      attackerMatchesOpposedPole: false,
      deflectionBonusGranted: 0,
      deflectionNetDelta: 0,
      resistanceBonusGranted: 0,
      resistanceNetDelta: 0,
      bypassesEnemySr: true,
      reasonPt: `Atacante não pertence ao polo "${input.ward.opposedPole}"; bônus de deflexão/resistência não se aplicam.`,
    };
  }

  const existingDeflection = Math.max(0, Math.floor(input.existingDeflectionBonus ?? 0));
  const existingResistance = Math.max(0, Math.floor(input.existingResistanceBonus ?? 0));
  const deflectionNetDelta = Math.max(0, 2 - existingDeflection);
  const resistanceNetDelta = Math.max(0, 2 - existingResistance);

  return {
    status: "resolved",
    spellId: input.ward.spellId,
    beneficiaryCovered: true,
    attackerMatchesOpposedPole: true,
    deflectionBonusGranted: 2,
    deflectionNetDelta,
    resistanceBonusGranted: 2,
    resistanceNetDelta,
    bypassesEnemySr: true,
    reasonPt: `Proteção ativa contra polo "${input.ward.opposedPole}": +2 deflexão (delta líquido +${deflectionNetDelta} sobre ${existingDeflection}) e +2 resistência (delta líquido +${resistanceNetDelta} sobre ${existingResistance}), sem empilhar mesma fonte/tipo.`,
  };
}

/**
 * Função 2 SRD 3.5: Supressão de controle mental contínuo (Encantamento: Charme / Compulsão
 * com controle contínuo) e bloqueio de nova possessão (ex.: Magic Jar).
 * - Funciona INDEPENDENTEMENTE da tendência do controlador e da RM do inimigo.
 * - Suprime sem dissipar (`dispelled: false`); se a proteção encerrar antes, o controle retorna.
 * - Bloqueia NOVA possessão, mas NÃO expulsa força vital que já possuía o alvo antes da conjuração.
 * - NÃO suprime efeitos mentais sem controle contínuo (ex.: Medo, Confusão, Imobilizar Pessoa).
 */
export function evaluateAlignmentWardMentalControl(
  input: AlignmentWardMentalControlInput,
): AlignmentWardMentalControlResult {
  const coverage = checkBeneficiaryCoverage(input);
  if ("status" in coverage) return coverage;
  if (!coverage.covered) {
    return {
      status: "resolved",
      spellId: input.ward.spellId,
      outcome: "unaffected-not-covered",
      dispelled: false,
      appliesRegardlessOfControllerAlignment: true,
      bypassesEnemySr: true,
      reasonPt: coverage.reasonPt,
    };
  }

  if (input.effectKind === "unknown") {
    return {
      status: "blocked-missing-state",
      spellId: input.ward.spellId,
      missingStateKeys: ["effectKind"],
      reasonPt:
        "É necessário classificar se o efeito é charme, compulsão com controle contínuo ou possessão para aplicar a função 2 da proteção.",
    };
  }

  if (input.effectKind === "charm" || input.effectKind === "ongoing-compulsion-control") {
    return {
      status: "resolved",
      spellId: input.ward.spellId,
      outcome: "suppressed-ongoing-control",
      dispelled: false,
      appliesRegardlessOfControllerAlignment: true,
      bypassesEnemySr: true,
      reasonPt:
        "Controle mental contínuo suprimido pela barreira enquanto a proteção durar (não dissipa o efeito original e independe da tendência/RM do controlador).",
    };
  }

  if (input.effectKind === "possession") {
    if (
      input.alreadyPossessingBeforeWardCast === undefined ||
      input.alreadyPossessingBeforeWardCast === "unknown"
    ) {
      return {
        status: "blocked-missing-state",
        spellId: input.ward.spellId,
        missingStateKeys: ["alreadyPossessingBeforeWardCast"],
        reasonPt:
          "SRD 3.5 distingue nova tentativa de possessão (bloqueada) de possessão prévia (não expulsa); informe `alreadyPossessingBeforeWardCast`.",
      };
    }
    if (input.alreadyPossessingBeforeWardCast === true) {
      return {
        status: "resolved",
        spellId: input.ward.spellId,
        outcome: "not-expelled-preexisting-possession",
        dispelled: false,
        appliesRegardlessOfControllerAlignment: true,
        bypassesEnemySr: true,
        reasonPt:
          "A barreira impede novas possessões, mas pelo SRD 3.5 não expulsa uma força vital que já possuía o alvo antes da conjuração.",
      };
    }
    return {
      status: "resolved",
      spellId: input.ward.spellId,
      outcome: "blocked-new-possession",
      dispelled: false,
      appliesRegardlessOfControllerAlignment: true,
      bypassesEnemySr: true,
      reasonPt: "Tentativa de possessão bloqueada pela barreira (independe da tendência/RM do atacante).",
    };
  }

  return {
    status: "resolved",
    spellId: input.ward.spellId,
    outcome: "unaffected-not-mental-control",
    dispelled: false,
    appliesRegardlessOfControllerAlignment: true,
    bypassesEnemySr: true,
    reasonPt:
      "Efeito não caracteriza charme, compulsão de controle contínuo nem possessão; não é suprimido pela função 2 (apenas recebe +2 resistência em TR se o criador for do polo oposto).",
  };
}

/**
 * Função 3 SRD 3.5: Barreira contra contato corporal (Proteção) ou entrada na área de 10 pés
 * (Círculo Mágico) de criaturas **invocadas** (`summoned`) do alinhamento bloqueado.
 * - Criaturas nativas ou chamadas (`called`) NÃO são barradas pela função 3 externa.
 * - Criaturas invocadas do polo alinhado ao descritor são imunes; criaturas neutras no eixo seguem
 *   o texto literal SRD de `protection-from-chaos/good/law` (com nota de auditoria explícita).
 * - Diferente das funções 1 e 2, **Resistência à Magia (RM) aplica-se aqui**: se a criatura invocada
 *   possuir RM > 0, o conjurador precisa superá-la (teste de NC autoritativo); se falhar, a criatura
 *   atravessa a barreira.
 * - Encerra contra a criatura se o protegido a atacar ou forçar a barreira contra ela.
 */
export function evaluateAlignmentWardSummonedBarrier(
  input: AlignmentWardSummonedBarrierInput,
): AlignmentWardSummonedBarrierResult {
  const coverage = checkBeneficiaryCoverage(input);
  if ("status" in coverage) return coverage;
  if (!coverage.covered) {
    return {
      status: "resolved",
      spellId: input.ward.spellId,
      blocked: false,
      reasonCode: "not-covered-or-suppressed",
      srChecked: false,
      reasonPt: coverage.reasonPt,
    };
  }

  if (input.attackerOriginKind === "unknown") {
    return {
      status: "blocked-missing-state",
      spellId: input.ward.spellId,
      missingStateKeys: ["attackerOriginKind"],
      reasonPt:
        "Função 3 exige origem conhecida da criatura (`summoned` vs `called` vs `native`); estado de invocação ausente.",
    };
  }

  if (input.attackerOriginKind !== "summoned") {
    return {
      status: "resolved",
      spellId: input.ward.spellId,
      blocked: false,
      reasonCode: "not-summoned-creature",
      srChecked: false,
      reasonPt: `Criatura de origem "${input.attackerOriginKind}" não é barrada pela função 3 externa (restrita a criaturas invocadas).`,
    };
  }

  if (input.ward.brokenAgainstActorIds.includes(input.attackerActorId)) {
    return {
      status: "resolved",
      spellId: input.ward.spellId,
      blocked: false,
      reasonCode: "barrier-broken-by-warded",
      srChecked: false,
      reasonPt:
        "Barreira contra esta criatura invocada foi quebrada após o protegido atacá-la ou forçar a barreira contra ela.",
    };
  }

  const hasSubtypes = Boolean(input.attackerAlignmentSubtypes && input.attackerAlignmentSubtypes.length > 0);
  if (input.attackerAlignment === "unknown" || (input.attackerAlignment === undefined && !hasSubtypes)) {
    return {
      status: "blocked-missing-state",
      spellId: input.ward.spellId,
      missingStateKeys: ["attackerAlignment"],
      reasonPt:
        "Tendência/subtipo da criatura invocada ausente; impossível determinar imunidade ou bloqueio pela barreira.",
    };
  }

  if (
    alignmentMatchesPole(
      input.attackerAlignment,
      input.attackerAlignmentSubtypes,
      input.ward.immuneSummonedPole,
    )
  ) {
    return {
      status: "resolved",
      spellId: input.ward.spellId,
      blocked: false,
      reasonCode: "summoned-alignment-immune",
      srChecked: false,
      reasonPt: `Criatura invocada do polo "${input.ward.immuneSummonedPole}" é imune à barreira de ${P6_DEFENSE_SPECS[input.ward.spellId].namePt}.`,
    };
  }

  if (
    !alignmentMatchesPole(
      input.attackerAlignment,
      input.attackerAlignmentSubtypes,
      input.ward.blockedSummonedPole,
    )
  ) {
    return {
      status: "resolved",
      spellId: input.ward.spellId,
      blocked: false,
      reasonCode: "summoned-alignment-neutral-literal-srd",
      srChecked: false,
      reasonPt: `Pelo texto SRD literal de ${P6_DEFENSE_SPECS[input.ward.spellId].namePt}, apenas criaturas invocadas do polo "${input.ward.blockedSummonedPole}" são barradas (criatura neutra no eixo não é bloqueada automaticamente; se a mesa adotar simetria "não-alinhada" de Proteção contra o Mal, adjudicar com GM).`,
    };
  }

  if (input.requiresBodilyContactOrAreaEntry === "unknown") {
    return {
      status: "blocked-missing-state",
      spellId: input.ward.spellId,
      missingStateKeys: ["requiresBodilyContactOrAreaEntry"],
      reasonPt:
        "É necessário informar se a ação/ataque da criatura invocada exige contato corporal ou entrada na área da emanação.",
    };
  }

  if (input.requiresBodilyContactOrAreaEntry === false) {
    return {
      status: "resolved",
      spellId: input.ward.spellId,
      blocked: false,
      reasonCode: "attack-does-not-require-contact",
      srChecked: false,
      reasonPt:
        "Ataques à distância, magias ou golpes que não exigem contato corporal/entrada na área não são impedidos pela função 3.",
    };
  }

  if (input.attackerSpellResistance === "unknown") {
    return {
      status: "blocked-missing-state",
      spellId: input.ward.spellId,
      missingStateKeys: ["attackerSpellResistance"],
      reasonPt:
        "A função 3 (barreira contra criaturas invocadas) sujeita-se à RM da criatura; valor de RM ausente.",
    };
  }

  if (input.attackerSpellResistance > 0) {
    if (input.casterSrCheckTotal === undefined) {
      return {
        status: "blocked-missing-state",
        spellId: input.ward.spellId,
        missingStateKeys: ["casterSrCheckTotal"],
        reasonPt: `Criatura invocada possui RM ${input.attackerSpellResistance}; exige teste autoritativo de NC (1d20 + NC vs RM) para manter a barreira.`,
      };
    }
    if (input.casterSrCheckTotal < input.attackerSpellResistance) {
      return {
        status: "resolved",
        spellId: input.ward.spellId,
        blocked: false,
        reasonCode: "bypassed-by-sr",
        srChecked: true,
        reasonPt: `Teste de NC (${input.casterSrCheckTotal}) falhou contra RM ${input.attackerSpellResistance} da criatura invocada; a criatura supera a barreira física.`,
      };
    }
  }

  return {
    status: "resolved",
    spellId: input.ward.spellId,
    blocked: true,
    reasonCode:
      input.ward.mode === "outward-emanation"
        ? "blocked-summoned-area-entry"
        : "blocked-summoned-contact",
    srChecked: input.attackerSpellResistance > 0,
    reasonPt:
      input.ward.mode === "outward-emanation"
        ? `Círculo Mágico impede a entrada/contato corporal da criatura invocada do polo "${input.ward.blockedSummonedPole}" na emanação de 10 pés.`
        : `Proteção impede contato corporal da criatura invocada do polo "${input.ward.blockedSummonedPole}" (ataque natural de toque falha e criatura recua).`,
  };
}
