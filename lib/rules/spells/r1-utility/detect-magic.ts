import { EFFECT_ROUND_SECONDS } from "@/lib/rules/effect-duration";
import type { Position, Position3D } from "@/lib/rules/types";
import {
  buildR1IdempotencyKey,
  computeDistanceFeet3D,
  evaluateDivinationBarriers,
  isServerSealedProjection,
  isWithinQuarterCone,
  sealServerProjectionObject,
  validateAuthoritativeRollOutcome,
  validateR1CastEligibility,
} from "./shared";
import {
  DETECT_MAGIC_AURA_STRENGTH_LABEL_PT,
  DETECT_MAGIC_AURA_STRENGTH_ORDER,
  DETECT_MAGIC_LINGERING_TABLE,
  computeR1SpellMaxDurationSeconds,
  computeR1SpellRangeFeet,
} from "./specs";
import {
  R1_UTILITY_CONTRACT_VERSION,
  type R1AuraStrength,
  type R1AuthoritativeClock,
  type R1AuthoritativeRollOutcome,
  type R1BarrierEvaluation,
  type R1BarrierSegment,
  type R1CasterContext,
  type R1GmAdjudicationRequest,
  type R1ProjectionOrigin,
  type R1ProposedEvent,
  type R1ResolutionEnvelope,
  type R1RollRequest,
  type R1SpellSchool,
} from "./types";

export type DetectMagicCandidateAccessScope =
  | "authorized-cone-visible"
  | "authorized-behind-thin-barrier"
  | "fog-unexplored"
  | "inaccessible-inventory"
  | "gm-secret-concealed";

export type DetectMagicAuraSource =
  | {
      kind: "functioning-spell";
      spellLevel: number;
      /** Opcional para auras com dupla categoria (ex.: item + magia ativa): prevalece a mais forte. */
      itemCasterLevel?: number;
      school?: R1SpellSchool;
      gmLabelPt: string;
    }
  | {
      kind: "spell-like-ability";
      spellLevel: number;
      school?: R1SpellSchool;
      gmLabelPt: string;
    }
  | {
      kind: "magic-item";
      itemCasterLevel: number;
      spellLevel?: number;
      school?: R1SpellSchool;
      gmLabelPt: string;
    }
  | {
      kind: "nonspell-magic-effect";
      casterLevel: number;
      school?: R1SpellSchool;
      gmLabelPt: string;
    }
  | {
      kind: "summoned-creature";
      summoningSpellLevel: number;
      school?: "conjuration";
      gmLabelPt: string;
    }
  | {
      kind: "lingering-spell";
      originalSpellLevel: number;
      school?: R1SpellSchool;
      elapsedSinceEndSeconds?: number;
      lingeringRemainingSeconds?: number;
      rolledLingeringDurationSeconds?: number;
      gmLabelPt: string;
    }
  | {
      kind: "lingering-item";
      originalItemCasterLevel: number;
      school?: R1SpellSchool;
      elapsedSinceEndSeconds?: number;
      lingeringRemainingSeconds?: number;
      rolledLingeringDurationSeconds?: number;
      gmLabelPt: string;
    }
  | {
      kind: "creature-innate-nonmagical";
      creatureCategory:
        | "native-outsider"
        | "native-elemental"
        | "mundane-creature"
        | "extraordinary-ability";
      gmLabelPt: string;
    }
  | {
      kind: "mundane-object";
      gmLabelPt: string;
    }
  | {
      kind: "unclassified-metadata-missing";
      missingFields: readonly string[];
      gmLabelPt: string;
    };

export interface DetectMagicAuthorizedCandidate {
  /** ID interno usado apenas na auditoria GM e na amarração de pedido de rolagem; jamais exposto bruto ao jogador. */
  candidateId: string;
  accessScope: DetectMagicCandidateAccessScope;
  position?: Position | Position3D;
  distanceFeet?: number;
  inCone?: boolean;
  hasLineOfEffect: boolean;
  inLineOfSight: boolean;
  suppressedByAntimagic?: boolean;
  barriers?: readonly R1BarrierSegment[];
  /** Rótulo de localização já sanitizado para o jogador (ex.: "Quadrado (4, 2)" ou "Nicho oeste"). */
  authorizedLocationLabelPt?: string;
  source: DetectMagicAuraSource;
}

export interface CreateServerAuthorizedDetectMagicSliceInput {
  contextVersion: number;
  hostRevision: number;
  spatialMode: "grid-cone" | "theater-authorized";
  areaHasMagicDistortion?: boolean;
  distortionNotePt?: string;
  candidates: readonly DetectMagicAuthorizedCandidate[];
}

/**
 * Fatia de candidatos obrigatoriamente construída e selada pelo servidor via
 * `createServerAuthorizedDetectMagicSlice`. Qualquer objeto plano com
 * `projectionOrigin: "server-authorized-slice"` vindo do cliente falha fechado.
 */
export interface DetectMagicAuthorizedCandidateSlice {
  readonly __r1DetectMagicSliceBrand: "server-sealed-detect-magic-slice";
  readonly projectionOrigin: R1ProjectionOrigin;
  readonly contextVersion: number;
  readonly hostRevision: number;
  readonly spatialMode: "grid-cone" | "theater-authorized";
  readonly areaHasMagicDistortion?: boolean;
  readonly distortionNotePt?: string;
  readonly sliceFingerprint: string;
  readonly candidates: readonly DetectMagicAuthorizedCandidate[];
}

function fingerprintCandidate(c: DetectMagicAuthorizedCandidate): string {
  const posKey = c.position
    ? `${c.position.x},${c.position.y},${"elevationFeet" in c.position ? c.position.elevationFeet : 0}`
    : "no-pos";
  const barrierKey = (c.barriers ?? [])
    .map((b) => `${b.id}:${b.material}:${b.thicknessInches}`)
    .join(";");
  return buildR1IdempotencyKey([
    c.candidateId,
    c.accessScope,
    posKey,
    c.distanceFeet ?? -1,
    c.inCone === undefined ? -1 : c.inCone ? 1 : 0,
    c.hasLineOfEffect ? 1 : 0,
    c.inLineOfSight ? 1 : 0,
    c.suppressedByAntimagic ? 1 : 0,
    barrierKey,
    c.authorizedLocationLabelPt ?? "",
    JSON.stringify(c.source),
  ]);
}

function computeDetectMagicSliceFingerprint(input: {
  contextVersion: number;
  hostRevision: number;
  spatialMode: "grid-cone" | "theater-authorized";
  areaHasMagicDistortion?: boolean;
  candidates: readonly DetectMagicAuthorizedCandidate[];
}): string {
  return buildR1IdempotencyKey([
    "dm-slice-fp",
    input.contextVersion,
    input.hostRevision,
    input.spatialMode,
    input.areaHasMagicDistortion ? 1 : 0,
    input.candidates.length,
    ...input.candidates.map(fingerprintCandidate),
  ]);
}

/**
 * Constrói e sela a fatia autorizada de candidatos no servidor (com congelamento imutável e fingerprint).
 * Jamais pode ser falsificada por JSON plano enviado pelo cliente.
 */
export function createServerAuthorizedDetectMagicSlice(
  input: CreateServerAuthorizedDetectMagicSliceInput,
): DetectMagicAuthorizedCandidateSlice {
  const frozenCandidates: readonly DetectMagicAuthorizedCandidate[] = Object.freeze(
    input.candidates.map((c) =>
      Object.freeze({
        ...c,
        position: c.position ? Object.freeze({ ...c.position }) : undefined,
        barriers: c.barriers ? Object.freeze(c.barriers.map((b) => Object.freeze({ ...b }))) : undefined,
        source: Object.freeze({ ...c.source }),
      }),
    ),
  );
  const sliceFingerprint = computeDetectMagicSliceFingerprint({
    contextVersion: input.contextVersion,
    hostRevision: input.hostRevision,
    spatialMode: input.spatialMode,
    areaHasMagicDistortion: input.areaHasMagicDistortion,
    candidates: frozenCandidates,
  });

  const slice: DetectMagicAuthorizedCandidateSlice = {
    __r1DetectMagicSliceBrand: "server-sealed-detect-magic-slice",
    projectionOrigin: "server-authorized-slice",
    contextVersion: input.contextVersion,
    hostRevision: input.hostRevision,
    spatialMode: input.spatialMode,
    areaHasMagicDistortion: input.areaHasMagicDistortion,
    distortionNotePt: input.distortionNotePt,
    sliceFingerprint,
    candidates: frozenCandidates,
  };
  return sealServerProjectionObject(slice);
}

export function isVerifiedDetectMagicSlice(
  slice: unknown,
): slice is DetectMagicAuthorizedCandidateSlice {
  if (!isServerSealedProjection(slice)) return false;
  const s = slice as DetectMagicAuthorizedCandidateSlice;
  if (
    s.__r1DetectMagicSliceBrand !== "server-sealed-detect-magic-slice" ||
    s.projectionOrigin !== "server-authorized-slice" ||
    !Array.isArray(s.candidates)
  ) {
    return false;
  }
  const expectedFp = computeDetectMagicSliceFingerprint({
    contextVersion: s.contextVersion,
    hostRevision: s.hostRevision,
    spatialMode: s.spatialMode,
    areaHasMagicDistortion: s.areaHasMagicDistortion,
    candidates: s.candidates,
  });
  return s.sliceFingerprint === expectedFp;
}

export type DetectMagicPlayerSchoolStatus =
  | "not-in-line-of-sight"
  | "spellcraft-untrained"
  | "awaiting-spellcraft-roll"
  | "identified"
  | "failed-check"
  | "gm-adjudication-required";

export interface DetectMagicFrozenAuraEntry {
  readonly auraHandle: string;
  readonly candidateId: string;
  readonly gmLabelPt: string;
  readonly strength: Exclude<R1AuraStrength, "none">;
  readonly locationSummaryPt: string;
  readonly inLineOfSight: boolean;
  readonly trueSchool?: R1SpellSchool;
  readonly spellcraftDc?: number;
  readonly schoolStatus: DetectMagicPlayerSchoolStatus;
  readonly identifiedSchool?: R1SpellSchool;
  readonly rollRequest?: Readonly<R1RollRequest>;
  readonly resolvedOutcome?: Readonly<{
    outcomeId: string;
    passed: boolean;
    total: number;
    resolvedAtGameSeconds: number;
  }>;
}

/**
 * Snapshot congelado da 3ª rodada por cast/revisão:
 * congela contexto, candidatos, ordem, `auraHandle`, `requestId`s e desfechos já resolvidos,
 * impedindo mutação/reordenação de candidatos ou dupla resolução em `resolve-round3-rolls`.
 */
export interface DetectMagicFrozenRound3Snapshot {
  readonly snapshotId: string;
  readonly frozenAtStateVersion: number;
  readonly frozenAtGameSeconds: number;
  readonly frozenContextVersion: number;
  readonly frozenHostRevision: number;
  readonly frozenSliceFingerprint: string;
  readonly frozenCasterPosition?: Readonly<Position | Position3D>;
  readonly frozenConeFacingDeg: number;
  readonly areaHasMagicDistortion: boolean;
  readonly entries: readonly DetectMagicFrozenAuraEntry[];
  readonly dispositions: readonly DetectMagicGmCandidateAudit[];
  readonly adjudications: readonly R1GmAdjudicationRequest[];
  readonly pendingRequestIds: readonly string[];
  readonly consumedOutcomeIds: readonly string[];
  readonly allRollsResolved: boolean;
}

export interface DetectMagicConcentrationState {
  readonly castId: string;
  readonly scanId: string;
  readonly casterId: string;
  readonly preparedOccurrenceId: string;
  readonly casterClassList: string;
  readonly preparedCircle: number;
  readonly casterLevel: number;
  readonly active: boolean;
  readonly stateVersion: number;
  readonly hostRevision: number;
  readonly lastContextVersion: number;
  readonly lastSliceFingerprint: string;
  readonly consecutiveStudyRounds: 1 | 2 | 3;
  readonly startedAtGameSeconds: number;
  readonly lastEvaluatedAtGameSeconds: number;
  readonly expiresAtGameSeconds: number;
  readonly coneFacingDeg: number;
  readonly casterPosition?: Readonly<Position | Position3D>;
  readonly suppressedThisRound: boolean;
  readonly frozenRound3?: DetectMagicFrozenRound3Snapshot;
  readonly endReason?: "dismissed" | "duration-expired" | "concentration-broken" | "caster-incapacitated";
}

export interface DetectMagicPlayerAuraView {
  auraHandle: string;
  strength: Exclude<R1AuraStrength, "none">;
  strengthLabelPt: string;
  locationSummaryPt: string;
  inLineOfSight: boolean;
  schoolStatus: DetectMagicPlayerSchoolStatus;
  identifiedSchool?: R1SpellSchool;
  pendingRollRequestId?: string;
}

export interface DetectMagicPlayerView {
  active: boolean;
  studyRound: 0 | 1 | 2 | 3;
  rangeFeet: 60;
  remainingSeconds: number;
  coneFacingDeg: number;
  suppressedByAntimagic: boolean;
  /** Rodada 1+: presença ou ausência de auras mágicas no cone autorizado. */
  hasMagicalAuras?: boolean;
  /** Rodada 2+: quantidade de auras e potência da mais forte. */
  auraCount?: number;
  mostPotentAuraStrength?: R1AuraStrength;
  mostPotentAuraLabelPt?: string;
  /** Rodada 3+: força, localização autorizada e resultado validado de Identificar Magia. */
  auras?: readonly DetectMagicPlayerAuraView[];
  areaDistortionNoticePt?: string;
  summaryPt: string;
}

export interface DetectMagicGmCandidateAudit {
  candidateId: string;
  gmLabelPt: string;
  accessScope: DetectMagicCandidateAccessScope;
  disposition:
    | "detected"
    | "excluded-access-scope"
    | "out-of-range-or-cone"
    | "no-line-of-effect"
    | "blocked-by-barrier"
    | "suppressed-antimagic"
    | "non-magical-source"
    | "lingering-expired"
    | "pending-gm-adjudication";
  auraHandle?: string;
  resolvedStrength: R1AuraStrength;
  barrierEvaluation?: R1BarrierEvaluation;
  spellcraftDc?: number;
  trueSchool?: R1SpellSchool;
  notePt: string;
}

export interface DetectMagicGmPrivateAudit {
  castId: string;
  scanId: string;
  stateVersion: number;
  contextVersion: number;
  hostRevision: number;
  frozenRound3SnapshotId?: string;
  studyRound: 0 | 1 | 2 | 3;
  casterLevel: number;
  maxDurationSeconds: number;
  areaHasMagicDistortion: boolean;
  candidateDispositions: readonly DetectMagicGmCandidateAudit[];
  rejectedRollReasons: readonly string[];
}

export interface DetectMagicStartInput {
  commandId: string;
  castId: string;
  scanId: string;
  hostRevision: number;
  caster: R1CasterContext;
  clock: R1AuthoritativeClock;
  coneFacingDeg: number;
  authorizedSlice: DetectMagicAuthorizedCandidateSlice;
}

export interface DetectMagicAdvanceInput {
  commandId: string;
  action: "concentrate-next-round" | "resolve-round3-rolls";
  expectedStateVersion: number;
  expectedHostRevision: number;
  caster: R1CasterContext;
  clock: R1AuthoritativeClock;
  coneFacingDeg: number;
  authorizedSlice: DetectMagicAuthorizedCandidateSlice;
  concentrationBroken?: boolean;
  concentrationBrokenReasonPt?: string;
  authoritativeRollOutcomes?: readonly R1AuthoritativeRollOutcome[];
}

export interface DetectMagicCancelInput {
  commandId: string;
  expectedStateVersion: number;
  expectedHostRevision: number;
  casterId: string;
  clock: R1AuthoritativeClock;
  reason: "dismissed" | "concentration-broken" | "caster-incapacitated";
}

export type DetectMagicResult = R1ResolutionEnvelope<
  DetectMagicPlayerView,
  DetectMagicGmPrivateAudit
> & {
  nextState: DetectMagicConcentrationState | null;
};

/** Tabela SRD 3.5 de força de aura para magia ativa (por círculo efetivo). */
export function classifySpellAuraStrength(spellLevel: number): Exclude<R1AuraStrength, "none" | "dim"> {
  const lvl = Math.max(0, Math.floor(spellLevel));
  if (lvl <= 3) return "faint";
  if (lvl <= 6) return "moderate";
  if (lvl <= 9) return "strong";
  return "overwhelming";
}

/** Tabela SRD 3.5 de força de aura para item mágico (por nível de conjurador do item). */
export function classifyMagicItemAuraStrength(itemCasterLevel: number): Exclude<R1AuraStrength, "none" | "dim"> {
  const cl = Math.max(1, Math.floor(itemCasterLevel));
  if (cl <= 5) return "faint";
  if (cl <= 11) return "moderate";
  if (cl <= 20) return "strong";
  return "overwhelming";
}

export function compareAuraStrength(a: R1AuraStrength, b: R1AuraStrength): number {
  return (
    DETECT_MAGIC_AURA_STRENGTH_ORDER.indexOf(a) -
    DETECT_MAGIC_AURA_STRENGTH_ORDER.indexOf(b)
  );
}

export function strongerAuraStrength(a: R1AuraStrength, b: R1AuraStrength): R1AuraStrength {
  return compareAuraStrength(a, b) >= 0 ? a : b;
}

export interface ResolvedAuraClassification {
  strength: R1AuraStrength;
  isMagical: boolean;
  isLingering: boolean;
  lingeringExpired?: boolean;
  school?: R1SpellSchool;
  spellcraftDc?: number;
  requiresGmAdjudication: boolean;
  adjudication?: Omit<R1GmAdjudicationRequest, "spellId" | "targetRefId">;
  gmNotePt: string;
}

/**
 * Classifica força da aura, regra de dupla categoria (prevalece a mais forte),
 * aura residual (dim + janela determinística SRD 3.5) e CD de Identificar Magia.
 */
export function classifyDetectMagicAuraSource(
  source: DetectMagicAuraSource,
): ResolvedAuraClassification {
  switch (source.kind) {
    case "creature-innate-nonmagical":
      return {
        strength: "none",
        isMagical: false,
        isLingering: false,
        requiresGmAdjudication: false,
        gmNotePt:
          "Criatura/habilidade não mágica em si (extraplanares e elementais nativos não irradiam aura mágica).",
      };

    case "mundane-object":
      return {
        strength: "none",
        isMagical: false,
        isLingering: false,
        requiresGmAdjudication: false,
        gmNotePt: "Objeto mundano sem aura mágica.",
      };

    case "unclassified-metadata-missing":
      return {
        strength: "none",
        isMagical: false,
        isLingering: false,
        requiresGmAdjudication: true,
        adjudication: {
          code: "missing-aura-metadata",
          reasonPt: "Fonte candidata sem metadados suficientes de círculo/NC/escola para Detectar Magia.",
          missingFields: source.missingFields,
          recommendedGmGuidancePt:
            "Informar tipo de fonte (magia ativa, item mágico, efeito não-magia ou residual), círculo/NC e escola.",
          blocksAutomaticResolution: true,
        },
        gmNotePt: `Metadados ausentes (${source.missingFields.join(", ")}); encaminhado à adjudicação GM.`,
      };

    case "functioning-spell": {
      const fromSpell = classifySpellAuraStrength(source.spellLevel);
      const fromItem =
        source.itemCasterLevel !== undefined
          ? classifyMagicItemAuraStrength(source.itemCasterLevel)
          : "none";
      const strength = strongerAuraStrength(fromSpell, fromItem);
      return {
        strength,
        isMagical: true,
        isLingering: false,
        school: source.school,
        spellcraftDc: 15 + Math.max(0, Math.floor(source.spellLevel)),
        requiresGmAdjudication: source.school === undefined,
        adjudication:
          source.school === undefined
            ? {
                code: "missing-aura-metadata",
                reasonPt: "Magia ativa sem escola informada para resolução de Identificar Magia.",
                missingFields: ["school"],
                recommendedGmGuidancePt: "Definir a escola da magia para permitir identificação na 3ª rodada.",
                blocksAutomaticResolution: false,
              }
            : undefined,
        gmNotePt: `Magia ativa (círculo ${source.spellLevel}${source.itemCasterLevel !== undefined ? `, item NC ${source.itemCasterLevel}` : ""}): aura ${strength}.`,
      };
    }

    case "spell-like-ability": {
      const strength = classifySpellAuraStrength(source.spellLevel);
      return {
        strength,
        isMagical: true,
        isLingering: false,
        school: source.school,
        spellcraftDc: 15 + Math.max(0, Math.floor(source.spellLevel)),
        requiresGmAdjudication: source.school === undefined,
        adjudication:
          source.school === undefined
            ? {
                code: "missing-aura-metadata",
                reasonPt: "Habilidade similar à magia sem escola informada.",
                missingFields: ["school"],
                recommendedGmGuidancePt: "Definir escola da SLA para teste de Identificar Magia.",
                blocksAutomaticResolution: false,
              }
            : undefined,
        gmNotePt: `SLA (círculo equivalente ${source.spellLevel}): aura ${strength}.`,
      };
    }

    case "magic-item": {
      const fromItem = classifyMagicItemAuraStrength(source.itemCasterLevel);
      const fromSpell =
        source.spellLevel !== undefined
          ? classifySpellAuraStrength(source.spellLevel)
          : "none";
      const strength = strongerAuraStrength(fromItem, fromSpell);
      return {
        strength,
        isMagical: true,
        isLingering: false,
        school: source.school,
        spellcraftDc: 15 + Math.floor(Math.max(1, Math.floor(source.itemCasterLevel)) / 2),
        requiresGmAdjudication: source.school === undefined,
        adjudication:
          source.school === undefined
            ? {
                code: "missing-aura-metadata",
                reasonPt: "Item mágico sem escola de aura declarada.",
                missingFields: ["school"],
                recommendedGmGuidancePt: "Definir escola principal do item mágico.",
                blocksAutomaticResolution: false,
              }
            : undefined,
        gmNotePt: `Item mágico (NC ${source.itemCasterLevel}${source.spellLevel !== undefined ? `, magia círculo ${source.spellLevel}` : ""}): aura ${strength}.`,
      };
    }

    case "nonspell-magic-effect": {
      const strength = classifyMagicItemAuraStrength(source.casterLevel);
      return {
        strength,
        isMagical: true,
        isLingering: false,
        school: source.school,
        spellcraftDc: 15 + Math.floor(Math.max(1, Math.floor(source.casterLevel)) / 2),
        requiresGmAdjudication: source.school === undefined,
        adjudication:
          source.school === undefined
            ? {
                code: "missing-aura-metadata",
                reasonPt: "Efeito mágico não-magia sem escola declarada.",
                missingFields: ["school"],
                recommendedGmGuidancePt: "Definir escola ou confirmar ausência de escola identificável.",
                blocksAutomaticResolution: false,
              }
            : undefined,
        gmNotePt: `Efeito mágico não-magia (NC ${source.casterLevel}): aura ${strength}.`,
      };
    }

    case "summoned-creature": {
      const strength = classifySpellAuraStrength(source.summoningSpellLevel);
      return {
        strength,
        isMagical: true,
        isLingering: false,
        school: source.school ?? "conjuration",
        spellcraftDc: 15 + Math.max(0, Math.floor(source.summoningSpellLevel)),
        requiresGmAdjudication: false,
        gmNotePt: `Criatura invocada (magia de invocação círculo ${source.summoningSpellLevel}): registra conjuração (${strength}).`,
      };
    }

    case "lingering-spell":
    case "lingering-item": {
      const originalStrength =
        source.kind === "lingering-spell"
          ? classifySpellAuraStrength(source.originalSpellLevel)
          : classifyMagicItemAuraStrength(source.originalItemCasterLevel);
      const table = DETECT_MAGIC_LINGERING_TABLE[originalStrength];
      const spellcraftDc =
        source.kind === "lingering-spell"
          ? 15 + Math.max(0, Math.floor(source.originalSpellLevel))
          : 15 + Math.floor(Math.max(1, Math.floor(source.originalItemCasterLevel)) / 2);

      if (source.lingeringRemainingSeconds !== undefined) {
        if (source.lingeringRemainingSeconds > 0) {
          return {
            strength: "dim",
            isMagical: true,
            isLingering: true,
            school: source.school,
            spellcraftDc,
            requiresGmAdjudication: false,
            gmNotePt: `Aura residual ativa (dim; origem ${originalStrength}, restam ${source.lingeringRemainingSeconds}s).`,
          };
        }
        return {
          strength: "none",
          isMagical: false,
          isLingering: true,
          lingeringExpired: true,
          requiresGmAdjudication: false,
          gmNotePt: `Aura residual já dissipada (origem ${originalStrength}).`,
        };
      }

      if (source.elapsedSinceEndSeconds !== undefined) {
        if (source.rolledLingeringDurationSeconds !== undefined) {
          const active = source.elapsedSinceEndSeconds <= source.rolledLingeringDurationSeconds;
          return {
            strength: active ? "dim" : "none",
            isMagical: active,
            isLingering: true,
            lingeringExpired: !active,
            school: source.school,
            spellcraftDc,
            requiresGmAdjudication: false,
            gmNotePt: active
              ? `Aura residual ativa (dim; ${source.elapsedSinceEndSeconds}s <= ${source.rolledLingeringDurationSeconds}s autoritativo).`
              : `Aura residual expirada (${source.elapsedSinceEndSeconds}s > ${source.rolledLingeringDurationSeconds}s autoritativo).`,
          };
        }
        if (source.elapsedSinceEndSeconds <= table.minSeconds) {
          return {
            strength: "dim",
            isMagical: true,
            isLingering: true,
            school: source.school,
            spellcraftDc,
            requiresGmAdjudication: false,
            gmNotePt: `Aura residual garantidamente ativa (dim; ${source.elapsedSinceEndSeconds}s <= mínimo ${table.minSeconds}s de ${table.textPt}).`,
          };
        }
        if (source.elapsedSinceEndSeconds > table.maxSeconds) {
          return {
            strength: "none",
            isMagical: false,
            isLingering: true,
            lingeringExpired: true,
            requiresGmAdjudication: false,
            gmNotePt: `Aura residual garantidamente expirada (${source.elapsedSinceEndSeconds}s > máximo ${table.maxSeconds}s de ${table.textPt}).`,
          };
        }
        return {
          strength: "none",
          isMagical: false,
          isLingering: true,
          requiresGmAdjudication: true,
          adjudication: {
            code: "lingering-duration-uncertain",
            reasonPt: `Tempo decorrido (${source.elapsedSinceEndSeconds}s) está na faixa aleatória SRD 3.5 (${table.textPt}) sem duração rolada autoritativa.`,
            missingFields: ["rolledLingeringDurationSeconds", "lingeringRemainingSeconds"],
            recommendedGmGuidancePt: `Informar duração residual autoritativa (${table.diceExpr} ${table.unit}) sem gerar RNG local.`,
            blocksAutomaticResolution: true,
          },
          gmNotePt: `Aura residual em faixa incerta (${source.elapsedSinceEndSeconds}s em ${table.minSeconds}s–${table.maxSeconds}s); requer adjudicação/rolagem autoritativa.`,
        };
      }

      return {
        strength: "none",
        isMagical: false,
        isLingering: true,
        requiresGmAdjudication: true,
        adjudication: {
          code: "missing-aura-metadata",
          reasonPt: "Aura residual sem tempo decorrido nem duração remanescente autoritativa.",
          missingFields: ["elapsedSinceEndSeconds", "lingeringRemainingSeconds"],
          recommendedGmGuidancePt: "Fornecer tempo decorrido desde a dissipação ou duração restante.",
          blocksAutomaticResolution: true,
        },
        gmNotePt: "Aura residual sem metadado temporal; encaminhada à adjudicação GM.",
      };
    }
  }
}

function samePosition(a?: Position | Position3D, b?: Position | Position3D): boolean {
  if (!a && !b) return true;
  if (!a || !b) return false;
  const az = "elevationFeet" in a ? a.elevationFeet : 0;
  const bz = "elevationFeet" in b ? b.elevationFeet : 0;
  return a.x === b.x && a.y === b.y && az === bz;
}

function normalizeFacingDeg(deg: number): number {
  const n = ((deg % 360) + 360) % 360;
  return Math.round(n * 100) / 100;
}

function candidateInConeAndRange(
  candidate: DetectMagicAuthorizedCandidate,
  slice: DetectMagicAuthorizedCandidateSlice,
  casterPosition: Position | Position3D | undefined,
  coneFacingDeg: number,
  rangeFeet: number,
): boolean {
  if (slice.spatialMode === "grid-cone" && casterPosition && candidate.position) {
    return isWithinQuarterCone(casterPosition, coneFacingDeg, candidate.position, rangeFeet);
  }
  if (candidate.inCone === false) return false;
  if (candidate.distanceFeet !== undefined && candidate.distanceFeet > rangeFeet) return false;
  if (casterPosition && candidate.position) {
    return computeDistanceFeet3D(casterPosition, candidate.position) <= rangeFeet;
  }
  return candidate.inCone === true;
}

function buildSanitizedLocationLabel(candidate: DetectMagicAuthorizedCandidate): string {
  if (candidate.authorizedLocationLabelPt && candidate.authorizedLocationLabelPt.trim().length > 0) {
    return candidate.authorizedLocationLabelPt.trim();
  }
  if (candidate.position) {
    const elev =
      "elevationFeet" in candidate.position && candidate.position.elevationFeet !== 0
        ? `, elevação ${candidate.position.elevationFeet} pés`
        : "";
    return `Quadrado (${candidate.position.x}, ${candidate.position.y}${elev})`;
  }
  return "Localização autorizada dentro do cone de 60 pés";
}

function toPlayerAuraViews(
  entries: readonly DetectMagicFrozenAuraEntry[],
): DetectMagicPlayerAuraView[] {
  return entries.map((entry) => ({
    auraHandle: entry.auraHandle,
    strength: entry.strength,
    strengthLabelPt: DETECT_MAGIC_AURA_STRENGTH_LABEL_PT[entry.strength],
    locationSummaryPt: entry.locationSummaryPt,
    inLineOfSight: entry.inLineOfSight,
    schoolStatus: entry.schoolStatus,
    identifiedSchool: entry.identifiedSchool,
    pendingRollRequestId:
      entry.schoolStatus === "awaiting-spellcraft-roll"
        ? entry.rollRequest?.requestId
        : undefined,
  }));
}

function evaluateDetectMagicRound(params: {
  commandId: string;
  state: DetectMagicConcentrationState;
  caster: R1CasterContext;
  clock: R1AuthoritativeClock;
  authorizedSlice: DetectMagicAuthorizedCandidateSlice;
  slotCostDelta: 0 | 1;
}): DetectMagicResult {
  const { commandId, state, caster, clock, authorizedSlice, slotCostDelta } = params;
  const rangeFeet = computeR1SpellRangeFeet("detect-magic", caster.casterLevel) as 60;
  const maxDurationSeconds = computeR1SpellMaxDurationSeconds("detect-magic", caster.casterLevel);
  const remainingSeconds = Math.max(0, state.expiresAtGameSeconds - clock.gameSeconds);
  const idempotencyKey = buildR1IdempotencyKey([
    "detect-magic",
    state.castId,
    state.scanId,
    state.preparedOccurrenceId,
    commandId,
    state.stateVersion,
    authorizedSlice.contextVersion,
    authorizedSlice.hostRevision,
    authorizedSlice.sliceFingerprint,
    `r${state.consecutiveStudyRounds}`,
  ]);

  const dispositions: DetectMagicGmCandidateAudit[] = [];
  const adjudications: R1GmAdjudicationRequest[] = [];
  const rollRequests: R1RollRequest[] = [];

  if (authorizedSlice.areaHasMagicDistortion) {
    adjudications.push({
      code: "aura-distortion-overlap",
      spellId: "detect-magic",
      reasonPt:
        authorizedSlice.distortionNotePt ??
        "Área mágica intensa ou múltiplas emanações sobrepostas podem distorcer ou ocultar auras mais fracas (SRD 3.5).",
      missingFields: [],
      recommendedGmGuidancePt:
        "Revisar quais auras fracas ficam ocultas ou distorcidas antes de confirmar a leitura ao jogador.",
      blocksAutomaticResolution: false,
    });
  }

  interface DetectedInternal {
    candidate: DetectMagicAuthorizedCandidate;
    auraHandle: string;
    strength: Exclude<R1AuraStrength, "none">;
    classification: ResolvedAuraClassification;
    effectiveLineOfSight: boolean;
  }

  const detected: DetectedInternal[] = [];

  if (!state.suppressedThisRound) {
    for (const candidate of authorizedSlice.candidates) {
      // Defesa em profundidade: escopos não autorizados jamais entram na visão do jogador.
      if (
        candidate.accessScope === "fog-unexplored" ||
        candidate.accessScope === "inaccessible-inventory" ||
        candidate.accessScope === "gm-secret-concealed"
      ) {
        dispositions.push({
          candidateId: candidate.candidateId,
          gmLabelPt: candidate.source.gmLabelPt,
          accessScope: candidate.accessScope,
          disposition: "excluded-access-scope",
          resolvedStrength: "none",
          notePt: `Excluído da visão do jogador por política de acesso (${candidate.accessScope}).`,
        });
        continue;
      }

      if (
        !candidateInConeAndRange(
          candidate,
          authorizedSlice,
          state.casterPosition,
          state.coneFacingDeg,
          rangeFeet,
        )
      ) {
        dispositions.push({
          candidateId: candidate.candidateId,
          gmLabelPt: candidate.source.gmLabelPt,
          accessScope: candidate.accessScope,
          disposition: "out-of-range-or-cone",
          resolvedStrength: "none",
          notePt: "Fora do cone de 60 pés orientado atualmente.",
        });
        continue;
      }

      if (!candidate.hasLineOfEffect) {
        dispositions.push({
          candidateId: candidate.candidateId,
          gmLabelPt: candidate.source.gmLabelPt,
          accessScope: candidate.accessScope,
          disposition: "no-line-of-effect",
          resolvedStrength: "none",
          notePt: "Sem linha de efeito até o alvo.",
        });
        continue;
      }

      if (candidate.suppressedByAntimagic) {
        dispositions.push({
          candidateId: candidate.candidateId,
          gmLabelPt: candidate.source.gmLabelPt,
          accessScope: candidate.accessScope,
          disposition: "suppressed-antimagic",
          resolvedStrength: "none",
          notePt: "Aura suprimida por Campo Antimagia.",
        });
        continue;
      }

      const barrierEval = evaluateDivinationBarriers(candidate.barriers);
      if (barrierEval.blocked) {
        if (barrierEval.requiresGmAdjudication) {
          adjudications.push({
            code: "unknown-barrier-material",
            spellId: "detect-magic",
            targetRefId: candidate.candidateId,
            reasonPt: barrierEval.gmDetailPt,
            missingFields: ["barriers[].material"],
            recommendedGmGuidancePt:
              "Classificar o material da barreira contra os limiares SRD 3.5 (chumbo, 1\" metal, 1' pedra, 3' madeira/terra).",
            blocksAutomaticResolution: true,
          });
        }
        dispositions.push({
          candidateId: candidate.candidateId,
          gmLabelPt: candidate.source.gmLabelPt,
          accessScope: candidate.accessScope,
          disposition: "blocked-by-barrier",
          resolvedStrength: "none",
          barrierEvaluation: barrierEval,
          notePt: barrierEval.gmDetailPt,
        });
        continue;
      }

      const classification = classifyDetectMagicAuraSource(candidate.source);
      if (classification.adjudication) {
        adjudications.push({
          ...classification.adjudication,
          spellId: "detect-magic",
          targetRefId: candidate.candidateId,
        });
      }

      if (!classification.isMagical || classification.strength === "none") {
        dispositions.push({
          candidateId: candidate.candidateId,
          gmLabelPt: candidate.source.gmLabelPt,
          accessScope: candidate.accessScope,
          disposition: classification.requiresGmAdjudication
            ? "pending-gm-adjudication"
            : classification.lingeringExpired
              ? "lingering-expired"
              : "non-magical-source",
          resolvedStrength: "none",
          barrierEvaluation: barrierEval,
          notePt: classification.gmNotePt,
        });
        continue;
      }

      const auraHandle = `aura-${detected.length + 1}`;
      const effectiveLineOfSight =
        candidate.accessScope === "authorized-behind-thin-barrier"
          ? false
          : candidate.inLineOfSight;

      detected.push({
        candidate,
        auraHandle,
        strength: classification.strength,
        classification,
        effectiveLineOfSight,
      });

      dispositions.push({
        candidateId: candidate.candidateId,
        gmLabelPt: candidate.source.gmLabelPt,
        accessScope: candidate.accessScope,
        disposition: "detected",
        auraHandle,
        resolvedStrength: classification.strength,
        barrierEvaluation: barrierEval,
        spellcraftDc: classification.spellcraftDc,
        trueSchool: classification.school,
        notePt: `${classification.gmNotePt}${effectiveLineOfSight ? "" : " (sem linha de visão — escola indisponível)"}`,
      });
    }
  }

  const hasMagicalAuras = detected.length > 0;
  let mostPotent: R1AuraStrength = "none";
  for (const item of detected) {
    mostPotent = strongerAuraStrength(mostPotent, item.strength);
  }

  let nextState: DetectMagicConcentrationState = state;
  let playerAuras: DetectMagicPlayerAuraView[] | undefined;

  if (state.consecutiveStudyRounds === 3 && !state.suppressedThisRound) {
    const frozenEntries: DetectMagicFrozenAuraEntry[] = [];
    const pendingRequestIds: string[] = [];

    for (const item of detected) {
      let schoolStatus: DetectMagicPlayerSchoolStatus;
      let frozenRollReq: Readonly<R1RollRequest> | undefined;

      if (!item.effectiveLineOfSight) {
        schoolStatus = "not-in-line-of-sight";
      } else if (
        item.classification.school === undefined ||
        item.classification.spellcraftDc === undefined
      ) {
        schoolStatus = "gm-adjudication-required";
      } else if (caster.skills.spellcraftRanks < 1) {
        schoolStatus = "spellcraft-untrained";
      } else {
        const requestId = buildR1IdempotencyKey([
          "roll",
          "detect-magic-spellcraft",
          state.castId,
          state.scanId,
          state.preparedOccurrenceId,
          state.stateVersion,
          authorizedSlice.contextVersion,
          authorizedSlice.hostRevision,
          item.auraHandle,
          item.candidate.candidateId,
        ]);
        const rollReq: R1RollRequest = Object.freeze({
          requestId,
          castId: state.castId,
          spellId: "detect-magic",
          preparedOccurrenceId: state.preparedOccurrenceId,
          kind: "skill",
          actorId: caster.casterId,
          actorName: caster.casterName,
          skillId: "spellcraft",
          dc: item.classification.spellcraftDc,
          dcVisibility: "gm-only",
          bonus: caster.skills.spellcraftBonus,
          modifiers: Object.freeze([...(caster.skills.spellcraftModifiers ?? [])]),
          purposePt: `Identificar a escola da ${item.auraHandle} via Detectar Magia (3ª rodada).`,
          targetRefId: item.auraHandle,
          expectedContextVersion: authorizedSlice.contextVersion,
          hostRevision: authorizedSlice.hostRevision,
          requiresAuthoritativeRng: true,
        });
        schoolStatus = "awaiting-spellcraft-roll";
        frozenRollReq = rollReq;
        rollRequests.push(rollReq);
        pendingRequestIds.push(requestId);
      }

      frozenEntries.push(
        Object.freeze({
          auraHandle: item.auraHandle,
          candidateId: item.candidate.candidateId,
          gmLabelPt: item.candidate.source.gmLabelPt,
          strength: item.strength,
          locationSummaryPt: buildSanitizedLocationLabel(item.candidate),
          inLineOfSight: item.effectiveLineOfSight,
          trueSchool: item.classification.school,
          spellcraftDc: item.classification.spellcraftDc,
          schoolStatus,
          rollRequest: frozenRollReq,
        }),
      );
    }

    const frozenRound3: DetectMagicFrozenRound3Snapshot = Object.freeze({
      snapshotId: buildR1IdempotencyKey([
        "dm-r3-freeze",
        state.castId,
        state.scanId,
        state.preparedOccurrenceId,
        state.stateVersion,
        authorizedSlice.contextVersion,
        authorizedSlice.hostRevision,
        authorizedSlice.sliceFingerprint,
        clock.gameSeconds,
      ]),
      frozenAtStateVersion: state.stateVersion,
      frozenAtGameSeconds: clock.gameSeconds,
      frozenContextVersion: authorizedSlice.contextVersion,
      frozenHostRevision: authorizedSlice.hostRevision,
      frozenSliceFingerprint: authorizedSlice.sliceFingerprint,
      frozenCasterPosition: state.casterPosition ? Object.freeze({ ...state.casterPosition }) : undefined,
      frozenConeFacingDeg: state.coneFacingDeg,
      areaHasMagicDistortion: Boolean(authorizedSlice.areaHasMagicDistortion),
      entries: Object.freeze(frozenEntries),
      dispositions: Object.freeze([...dispositions]),
      adjudications: Object.freeze([...adjudications]),
      pendingRequestIds: Object.freeze(pendingRequestIds),
      consumedOutcomeIds: Object.freeze([]),
      allRollsResolved: pendingRequestIds.length === 0,
    });

    nextState = Object.freeze({
      ...state,
      frozenRound3,
    });
    playerAuras = toPlayerAuraViews(frozenEntries);
  } else if (state.frozenRound3 !== undefined) {
    nextState = Object.freeze({
      ...state,
      frozenRound3: undefined,
    });
  }

  let summaryPt: string;
  if (state.suppressedThisRound) {
    summaryPt = "Detectar Magia suprimida nesta rodada por Campo Antimagia.";
  } else if (state.consecutiveStudyRounds === 1) {
    summaryPt = hasMagicalAuras
      ? "1ª rodada: presença de aura mágica detectada no cone de 60 pés."
      : "1ª rodada: nenhuma aura mágica detectada no cone de 60 pés.";
  } else if (state.consecutiveStudyRounds === 2) {
    summaryPt = hasMagicalAuras
      ? `2ª rodada: ${detected.length} aura(s) mágica(s); aura mais potente: ${DETECT_MAGIC_AURA_STRENGTH_LABEL_PT[mostPotent]}.`
      : "2ª rodada: nenhuma aura mágica no cone de 60 pés.";
  } else {
    summaryPt = hasMagicalAuras
      ? `3ª rodada: ${detected.length} aura(s) localizadas com força detalhada${rollRequests.length > 0 ? ` (${rollRequests.length} teste(s) de Identificar Magia pendente(s))` : ""}.`
      : "3ª rodada: nenhuma aura mágica no cone de 60 pés.";
  }

  const playerView: DetectMagicPlayerView = {
    active: nextState.active,
    studyRound: nextState.consecutiveStudyRounds,
    rangeFeet,
    remainingSeconds,
    coneFacingDeg: nextState.coneFacingDeg,
    suppressedByAntimagic: nextState.suppressedThisRound,
    hasMagicalAuras: nextState.suppressedThisRound ? undefined : hasMagicalAuras,
    ...(nextState.consecutiveStudyRounds >= 2 && !nextState.suppressedThisRound
      ? {
          auraCount: detected.length,
          mostPotentAuraStrength: mostPotent,
          mostPotentAuraLabelPt: DETECT_MAGIC_AURA_STRENGTH_LABEL_PT[mostPotent],
        }
      : {}),
    ...(nextState.consecutiveStudyRounds === 3 && !nextState.suppressedThisRound
      ? { auras: playerAuras }
      : {}),
    ...(authorizedSlice.areaHasMagicDistortion
      ? {
          areaDistortionNoticePt:
            "Há emanações mágicas intensas na área que podem distorcer ou encobrir auras mais fracas.",
        }
      : {}),
    summaryPt,
  };

  const gmPrivateAudit: DetectMagicGmPrivateAudit = {
    castId: nextState.castId,
    scanId: nextState.scanId,
    stateVersion: nextState.stateVersion,
    contextVersion: authorizedSlice.contextVersion,
    hostRevision: authorizedSlice.hostRevision,
    frozenRound3SnapshotId: nextState.frozenRound3?.snapshotId,
    studyRound: nextState.consecutiveStudyRounds,
    casterLevel: caster.casterLevel,
    maxDurationSeconds,
    areaHasMagicDistortion: Boolean(authorizedSlice.areaHasMagicDistortion),
    candidateDispositions: dispositions,
    rejectedRollReasons: [],
  };

  const hasBlockingAdjudication = adjudications.some((a) => a.blocksAutomaticResolution);
  const status =
    rollRequests.length > 0
      ? "awaiting-rolls"
      : hasBlockingAdjudication && detected.length === 0
        ? "gm-adjudication-required"
        : "resolved";

  const proposedEvents: R1ProposedEvent[] = [
    {
      eventId: `${idempotencyKey}:player`,
      idempotencyKey,
      commandId,
      castId: nextState.castId,
      spellId: "detect-magic",
      audience: "player",
      kind: `detect-magic-round-${nextState.consecutiveStudyRounds}`,
      summaryPt,
      gameSeconds: clock.gameSeconds,
      contextVersion: authorizedSlice.contextVersion,
      hostRevision: authorizedSlice.hostRevision,
      slotCostDelta,
      payload: {
        castId: nextState.castId,
        scanId: nextState.scanId,
        stateVersion: nextState.stateVersion,
        studyRound: nextState.consecutiveStudyRounds,
        playerView,
      },
    },
    {
      eventId: `${idempotencyKey}:gm`,
      idempotencyKey: buildR1IdempotencyKey([idempotencyKey, "gm-audit"]),
      commandId,
      castId: nextState.castId,
      spellId: "detect-magic",
      audience: "gm-only",
      kind: `detect-magic-gm-audit-round-${nextState.consecutiveStudyRounds}`,
      summaryPt: `Auditoria GM Detectar Magia (rodada ${nextState.consecutiveStudyRounds}, ${detected.length} detectada(s) de ${authorizedSlice.candidates.length} candidato(s)).`,
      gameSeconds: clock.gameSeconds,
      contextVersion: authorizedSlice.contextVersion,
      hostRevision: authorizedSlice.hostRevision,
      slotCostDelta: 0,
      payload: {
        gmPrivateAudit,
        adjudicationCount: adjudications.length,
        pendingRollCount: rollRequests.length,
      },
    },
  ];

  return {
    contractVersion: R1_UTILITY_CONTRACT_VERSION,
    spellId: "detect-magic",
    castId: nextState.castId,
    status,
    commandId,
    idempotencyKey,
    replaySafe: true,
    contextVersion: authorizedSlice.contextVersion,
    hostRevision: authorizedSlice.hostRevision,
    slotCostDelta,
    newlyConsumedOutcomeIds: [],
    castFinalized: false,
    playerView,
    gmPrivateAudit,
    rollRequests,
    adjudications,
    proposedEvents,
    nextState,
  };
}

/**
 * Resolve rolagens autoritativas da 3ª rodada EXCLUSIVAMENTE contra o snapshot congelado (`state.frozenRound3`):
 * - Não re-avalia candidatos/ordem/handles a partir de `authorizedSlice`.
 * - Recusa qualquer alteração de posição, rotação, relógio narrativo, revisão ou fingerprint do slice.
 * - Exige outcomes selados pelo servidor, vinculados ao `castId` e de uso único (`consumedOutcomeIds`).
 * - Incrementa `stateVersion` (CAS) a cada resolução válida e impede dupla resolução.
 * - Emite eventos `player` + `gm-only` sempre com `slotCostDelta: 0`.
 */
function resolveFrozenRound3Rolls(
  state: DetectMagicConcentrationState,
  input: DetectMagicAdvanceInput,
): DetectMagicResult {
  const facing = normalizeFacingDeg(input.coneFacingDeg);
  const frozen = state.frozenRound3;

  if (!frozen) {
    return rejectedDetectMagicResult({
      commandId: input.commandId,
      castId: state.castId,
      scanId: state.scanId,
      contextVersion: input.authorizedSlice.contextVersion,
      hostRevision: input.expectedHostRevision,
      coneFacingDeg: facing,
      casterLevel: input.caster.casterLevel,
      rejectionCode: "no-frozen-round3-snapshot",
      rejectionReasonPt: "Não há snapshot congelado de 3ª rodada ativo para resolver rolagens.",
      nextState: state,
    });
  }

  if (frozen.allRollsResolved || frozen.pendingRequestIds.length === 0) {
    return rejectedDetectMagicResult({
      commandId: input.commandId,
      castId: state.castId,
      scanId: state.scanId,
      contextVersion: frozen.frozenContextVersion,
      hostRevision: state.hostRevision,
      coneFacingDeg: facing,
      casterLevel: input.caster.casterLevel,
      rejectionCode: "round3-already-resolved",
      rejectionReasonPt:
        "Todos os testes de Identificar Magia desta 3ª rodada já foram resolvidos (dupla resolução bloqueada).",
      nextState: state,
    });
  }

  if (facing !== frozen.frozenConeFacingDeg) {
    return rejectedDetectMagicResult({
      commandId: input.commandId,
      castId: state.castId,
      scanId: state.scanId,
      contextVersion: input.authorizedSlice.contextVersion,
      hostRevision: state.hostRevision,
      coneFacingDeg: facing,
      casterLevel: input.caster.casterLevel,
      rejectionCode: "cone-facing-changed-revalidation-required",
      rejectionReasonPt:
        "A direção do cone mudou desde o congelamento da 3ª rodada; revalide a concentração em nova rodada.",
      nextState: state,
    });
  }

  if (!samePosition(input.caster.position, frozen.frozenCasterPosition)) {
    return rejectedDetectMagicResult({
      commandId: input.commandId,
      castId: state.castId,
      scanId: state.scanId,
      contextVersion: input.authorizedSlice.contextVersion,
      hostRevision: state.hostRevision,
      coneFacingDeg: facing,
      casterLevel: input.caster.casterLevel,
      rejectionCode: "caster-moved-revalidation-required",
      rejectionReasonPt:
        "A posição do conjurador mudou desde o congelamento da 3ª rodada; revalide a concentração em nova rodada.",
      nextState: state,
    });
  }

  if (input.clock.gameSeconds !== frozen.frozenAtGameSeconds) {
    return rejectedDetectMagicResult({
      commandId: input.commandId,
      castId: state.castId,
      scanId: state.scanId,
      contextVersion: input.authorizedSlice.contextVersion,
      hostRevision: state.hostRevision,
      coneFacingDeg: facing,
      casterLevel: input.caster.casterLevel,
      rejectionCode: "clock-changed-revalidation-required",
      rejectionReasonPt:
        "O relógio narrativo avançou desde o congelamento da 3ª rodada; não é permitido reusar o snapshot anterior.",
      nextState: state,
    });
  }

  if (
    input.authorizedSlice.contextVersion !== frozen.frozenContextVersion ||
    input.authorizedSlice.hostRevision !== frozen.frozenHostRevision ||
    input.authorizedSlice.sliceFingerprint !== frozen.frozenSliceFingerprint
  ) {
    return rejectedDetectMagicResult({
      commandId: input.commandId,
      castId: state.castId,
      scanId: state.scanId,
      contextVersion: input.authorizedSlice.contextVersion,
      hostRevision: input.authorizedSlice.hostRevision,
      coneFacingDeg: facing,
      casterLevel: input.caster.casterLevel,
      rejectionCode: "frozen-slice-mismatch",
      rejectionReasonPt:
        "A fatia de candidatos/ordem/revisão divergiu do snapshot congelado da 3ª rodada.",
      nextState: state,
    });
  }

  const suppliedOutcomes = input.authoritativeRollOutcomes ?? [];
  const consumedSet = new Set<string>(frozen.consumedOutcomeIds);
  const outcomesByRequestId = new Map<string, R1AuthoritativeRollOutcome>();
  const rejectedRollReasons: string[] = [];

  for (const out of suppliedOutcomes) {
    if (outcomesByRequestId.has(out.requestId)) {
      rejectedRollReasons.push(`${out.requestId}: múltiplos outcomes enviados para o mesmo pedido.`);
      continue;
    }
    outcomesByRequestId.set(out.requestId, out);
  }

  const newlyConsumedOutcomeIds: string[] = [];
  const nextPendingRequests: R1RollRequest[] = [];
  const nextPendingRequestIds: string[] = [];
  const updatedEntries: DetectMagicFrozenAuraEntry[] = [];

  for (const entry of frozen.entries) {
    if (entry.schoolStatus !== "awaiting-spellcraft-roll" || !entry.rollRequest) {
      updatedEntries.push(entry);
      continue;
    }

    const supplied = outcomesByRequestId.get(entry.rollRequest.requestId);
    if (!supplied) {
      updatedEntries.push(entry);
      nextPendingRequests.push(entry.rollRequest);
      nextPendingRequestIds.push(entry.rollRequest.requestId);
      continue;
    }

    const validation = validateAuthoritativeRollOutcome(entry.rollRequest, supplied, {
      consumedOutcomeIds: consumedSet,
    });
    if (!validation.valid) {
      rejectedRollReasons.push(`${entry.rollRequest.requestId}: ${validation.reason}`);
      updatedEntries.push(entry);
      nextPendingRequests.push(entry.rollRequest);
      nextPendingRequestIds.push(entry.rollRequest.requestId);
      continue;
    }

    consumedSet.add(supplied.outcomeId);
    newlyConsumedOutcomeIds.push(supplied.outcomeId);

    updatedEntries.push(
      Object.freeze({
        ...entry,
        schoolStatus: validation.passed ? "identified" : "failed-check",
        identifiedSchool: validation.passed ? entry.trueSchool : undefined,
        resolvedOutcome: Object.freeze({
          outcomeId: supplied.outcomeId,
          passed: Boolean(validation.passed),
          total: supplied.total,
          resolvedAtGameSeconds: supplied.resolvedAtGameSeconds,
        }),
      }),
    );
  }

  // Também audita outcomes enviados para requestIds inexistentes ou já resolvidos
  const validPendingSet = new Set(frozen.pendingRequestIds);
  for (const out of suppliedOutcomes) {
    if (!validPendingSet.has(out.requestId)) {
      rejectedRollReasons.push(
        `${out.requestId}: pedido não pertence aos pendentes congelados desta 3ª rodada.`,
      );
    }
  }

  if (newlyConsumedOutcomeIds.length === 0) {
    return rejectedDetectMagicResult({
      commandId: input.commandId,
      castId: state.castId,
      scanId: state.scanId,
      contextVersion: frozen.frozenContextVersion,
      hostRevision: state.hostRevision,
      coneFacingDeg: facing,
      casterLevel: input.caster.casterLevel,
      rejectionCode: "no-valid-authoritative-roll-outcomes",
      rejectionReasonPt:
        "Nenhum resultado de rolagem autoritativo válido foi aplicado (outcome ausente, não selado, adulterado ou já consumido).",
      nextState: state,
      rejectedRollReasons,
      candidateDispositions: frozen.dispositions,
      frozenRound3SnapshotId: frozen.snapshotId,
    });
  }

  // Avança stateVersion (CAS) para impedir dupla resolução ou replay com versão antiga.
  const nextStateVersion = state.stateVersion + 1;
  const nextFrozen: DetectMagicFrozenRound3Snapshot = Object.freeze({
    ...frozen,
    entries: Object.freeze(updatedEntries),
    pendingRequestIds: Object.freeze(nextPendingRequestIds),
    consumedOutcomeIds: Object.freeze([...consumedSet]),
    allRollsResolved: nextPendingRequestIds.length === 0,
  });

  const nextState: DetectMagicConcentrationState = Object.freeze({
    ...state,
    stateVersion: nextStateVersion,
    frozenRound3: nextFrozen,
  });

  const rangeFeet = computeR1SpellRangeFeet("detect-magic", casterLevelOf(state)) as 60;
  const remainingSeconds = Math.max(0, nextState.expiresAtGameSeconds - input.clock.gameSeconds);
  let mostPotent: R1AuraStrength = "none";
  for (const e of updatedEntries) {
    mostPotent = strongerAuraStrength(mostPotent, e.strength);
  }

  const playerAuras = toPlayerAuraViews(updatedEntries);
  const summaryPt =
    nextPendingRequests.length === 0
      ? `3ª rodada concluída: ${updatedEntries.length} aura(s) avaliada(s) com testes autoritativos de Identificar Magia.`
      : `3ª rodada atualizada: ${newlyConsumedOutcomeIds.length} teste(s) resolvido(s), restam ${nextPendingRequests.length} pendente(s).`;

  const idempotencyKey = buildR1IdempotencyKey([
    "detect-magic",
    nextState.castId,
    nextState.scanId,
    nextState.preparedOccurrenceId,
    input.commandId,
    nextFrozen.snapshotId,
    nextStateVersion,
    nextState.hostRevision,
    ...newlyConsumedOutcomeIds,
  ]);

  const playerView: DetectMagicPlayerView = {
    active: true,
    studyRound: 3,
    rangeFeet,
    remainingSeconds,
    coneFacingDeg: nextFrozen.frozenConeFacingDeg,
    suppressedByAntimagic: false,
    hasMagicalAuras: updatedEntries.length > 0,
    auraCount: updatedEntries.length,
    mostPotentAuraStrength: mostPotent,
    mostPotentAuraLabelPt: DETECT_MAGIC_AURA_STRENGTH_LABEL_PT[mostPotent],
    auras: playerAuras,
    ...(nextFrozen.areaHasMagicDistortion
      ? {
          areaDistortionNoticePt:
            "Há emanações mágicas intensas na área que podem distorcer ou encobrir auras mais fracas.",
        }
      : {}),
    summaryPt,
  };

  const gmPrivateAudit: DetectMagicGmPrivateAudit = {
    castId: nextState.castId,
    scanId: nextState.scanId,
    stateVersion: nextStateVersion,
    contextVersion: nextFrozen.frozenContextVersion,
    hostRevision: nextState.hostRevision,
    frozenRound3SnapshotId: nextFrozen.snapshotId,
    studyRound: 3,
    casterLevel: nextState.casterLevel,
    maxDurationSeconds: computeR1SpellMaxDurationSeconds("detect-magic", nextState.casterLevel),
    areaHasMagicDistortion: nextFrozen.areaHasMagicDistortion,
    candidateDispositions: nextFrozen.dispositions,
    rejectedRollReasons,
  };

  const proposedEvents: R1ProposedEvent[] = [
    {
      eventId: `${idempotencyKey}:player`,
      idempotencyKey,
      commandId: input.commandId,
      castId: nextState.castId,
      spellId: "detect-magic",
      audience: "player",
      kind: "detect-magic-round-3-rolls-resolved",
      summaryPt,
      gameSeconds: input.clock.gameSeconds,
      contextVersion: nextFrozen.frozenContextVersion,
      hostRevision: nextState.hostRevision,
      slotCostDelta: 0,
      payload: {
        castId: nextState.castId,
        scanId: nextState.scanId,
        stateVersion: nextStateVersion,
        snapshotId: nextFrozen.snapshotId,
        consumedOutcomeIds: newlyConsumedOutcomeIds,
        playerView,
      },
    },
    {
      eventId: `${idempotencyKey}:gm`,
      idempotencyKey: buildR1IdempotencyKey([idempotencyKey, "gm-audit"]),
      commandId: input.commandId,
      castId: nextState.castId,
      spellId: "detect-magic",
      audience: "gm-only",
      kind: "detect-magic-gm-round-3-rolls-resolved",
      summaryPt: `Auditoria GM Detectar Magia: ${newlyConsumedOutcomeIds.length} teste(s) de 3ª rodada resolvido(s) sem custo extra.`,
      gameSeconds: input.clock.gameSeconds,
      contextVersion: nextFrozen.frozenContextVersion,
      hostRevision: nextState.hostRevision,
      slotCostDelta: 0,
      payload: {
        gmPrivateAudit,
        consumedOutcomeIds: newlyConsumedOutcomeIds,
        remainingPendingRequestIds: nextPendingRequestIds,
      },
    },
  ];

  return {
    contractVersion: R1_UTILITY_CONTRACT_VERSION,
    spellId: "detect-magic",
    castId: nextState.castId,
    status: nextPendingRequests.length === 0 ? "resolved" : "awaiting-rolls",
    commandId: input.commandId,
    idempotencyKey,
    replaySafe: true,
    contextVersion: nextFrozen.frozenContextVersion,
    hostRevision: nextState.hostRevision,
    slotCostDelta: 0,
    newlyConsumedOutcomeIds,
    castFinalized: false,
    playerView,
    gmPrivateAudit,
    rollRequests: nextPendingRequests,
    adjudications: nextFrozen.adjudications,
    proposedEvents,
    nextState,
  };
}

function casterLevelOf(state: DetectMagicConcentrationState): number {
  return Math.max(1, state.casterLevel);
}

function rejectedDetectMagicResult(params: {
  commandId: string;
  castId: string;
  scanId: string;
  contextVersion: number;
  hostRevision: number;
  coneFacingDeg: number;
  casterLevel: number;
  rejectionCode: string;
  rejectionReasonPt: string;
  nextState: DetectMagicConcentrationState | null;
  rejectedRollReasons?: readonly string[];
  candidateDispositions?: readonly DetectMagicGmCandidateAudit[];
  frozenRound3SnapshotId?: string;
}): DetectMagicResult {
  const idempotencyKey = buildR1IdempotencyKey([
    "detect-magic",
    params.castId,
    params.scanId,
    params.commandId,
    "rejected",
    params.rejectionCode,
    params.contextVersion,
    params.hostRevision,
  ]);
  return {
    contractVersion: R1_UTILITY_CONTRACT_VERSION,
    spellId: "detect-magic",
    castId: params.castId,
    status: "rejected",
    commandId: params.commandId,
    idempotencyKey,
    replaySafe: true,
    contextVersion: params.contextVersion,
    hostRevision: params.hostRevision,
    slotCostDelta: 0,
    newlyConsumedOutcomeIds: [],
    castFinalized: false,
    playerView: {
      active: Boolean(params.nextState?.active),
      studyRound: params.nextState?.active ? params.nextState.consecutiveStudyRounds : 0,
      rangeFeet: 60,
      remainingSeconds: 0,
      coneFacingDeg: normalizeFacingDeg(params.coneFacingDeg),
      suppressedByAntimagic: false,
      summaryPt: params.rejectionReasonPt,
    },
    gmPrivateAudit: {
      castId: params.castId,
      scanId: params.scanId,
      stateVersion: params.nextState?.stateVersion ?? 0,
      contextVersion: params.contextVersion,
      hostRevision: params.hostRevision,
      frozenRound3SnapshotId: params.frozenRound3SnapshotId,
      studyRound: 0,
      casterLevel: params.casterLevel,
      maxDurationSeconds: computeR1SpellMaxDurationSeconds("detect-magic", Math.max(1, params.casterLevel)),
      areaHasMagicDistortion: false,
      candidateDispositions: params.candidateDispositions ?? [],
      rejectedRollReasons: params.rejectedRollReasons ?? [],
    },
    rollRequests: [],
    adjudications: [],
    proposedEvents: [],
    rejectionCode: params.rejectionCode,
    rejectionReasonPt: params.rejectionReasonPt,
    nextState: params.nextState,
  };
}

/**
 * Inicia Detectar Magia (1ª rodada imediata no cone de 60 pés).
 * Exige fatia selada via `createServerAuthorizedDetectMagicSlice` e nunca gera RNG.
 */
export function startDetectMagicScan(input: DetectMagicStartInput): DetectMagicResult {
  const facing = normalizeFacingDeg(input.coneFacingDeg);
  if (!isVerifiedDetectMagicSlice(input.authorizedSlice)) {
    const rawCtx = (input.authorizedSlice as unknown as { contextVersion?: unknown })
      ?.contextVersion;
    return rejectedDetectMagicResult({
      commandId: input.commandId,
      castId: input.castId,
      scanId: input.scanId,
      contextVersion: typeof rawCtx === "number" ? rawCtx : 0,
      hostRevision: input.hostRevision,
      coneFacingDeg: facing,
      casterLevel: input.caster.casterLevel,
      rejectionCode: "unverified-server-projection",
      rejectionReasonPt:
        "Entrada recusada: Detectar Magia exige fatia selada pelo servidor (não aceita marcador projectionOrigin plano do cliente).",
      nextState: null,
    });
  }

  if (input.authorizedSlice.hostRevision !== input.hostRevision) {
    return rejectedDetectMagicResult({
      commandId: input.commandId,
      castId: input.castId,
      scanId: input.scanId,
      contextVersion: input.authorizedSlice.contextVersion,
      hostRevision: input.hostRevision,
      coneFacingDeg: facing,
      casterLevel: input.caster.casterLevel,
      rejectionCode: "host-revision-mismatch",
      rejectionReasonPt: "Revisão do host na fatia de projeção diverge da revisão esperada.",
      nextState: null,
    });
  }

  const eligibility = validateR1CastEligibility("detect-magic", input.caster, {
    expectedHostRevision: input.hostRevision,
  });
  if (!eligibility.allowed) {
    return rejectedDetectMagicResult({
      commandId: input.commandId,
      castId: input.castId,
      scanId: input.scanId,
      contextVersion: input.authorizedSlice.contextVersion,
      hostRevision: input.hostRevision,
      coneFacingDeg: facing,
      casterLevel: input.caster.casterLevel,
      rejectionCode: eligibility.rejectionCode ?? "ineligible-cast",
      rejectionReasonPt: eligibility.rejectionReasonPt ?? "Conjuração de Detectar Magia não permitida.",
      nextState: null,
    });
  }

  const maxDurationSeconds = computeR1SpellMaxDurationSeconds("detect-magic", input.caster.casterLevel);
  const initialState: DetectMagicConcentrationState = Object.freeze({
    castId: input.castId,
    scanId: input.scanId,
    casterId: input.caster.casterId,
    preparedOccurrenceId: input.caster.preparedOccurrenceId,
    casterClassList: input.caster.casterClassList,
    preparedCircle: input.caster.preparedCircle,
    casterLevel: input.caster.casterLevel,
    active: true,
    stateVersion: 1,
    hostRevision: input.hostRevision,
    lastContextVersion: input.authorizedSlice.contextVersion,
    lastSliceFingerprint: input.authorizedSlice.sliceFingerprint,
    consecutiveStudyRounds: 1,
    startedAtGameSeconds: input.clock.gameSeconds,
    lastEvaluatedAtGameSeconds: input.clock.gameSeconds,
    expiresAtGameSeconds: input.clock.gameSeconds + maxDurationSeconds,
    coneFacingDeg: facing,
    casterPosition: input.caster.position ? Object.freeze({ ...input.caster.position }) : undefined,
    suppressedThisRound: false,
  });

  return evaluateDetectMagicRound({
    commandId: input.commandId,
    state: initialState,
    caster: input.caster,
    clock: input.clock,
    authorizedSlice: input.authorizedSlice,
    slotCostDelta: 1,
  });
}

/**
 * Avança concentração (rodadas 1 → 2 → 3) ou resolve rolagens autoritativas da 3ª rodada
 * congelada por cast/revisão (CAS).
 */
export function advanceDetectMagicScan(
  state: DetectMagicConcentrationState,
  input: DetectMagicAdvanceInput,
): DetectMagicResult {
  const facing = normalizeFacingDeg(input.coneFacingDeg);
  if (!isVerifiedDetectMagicSlice(input.authorizedSlice)) {
    const rawCtx = (input.authorizedSlice as unknown as { contextVersion?: unknown })
      ?.contextVersion;
    return rejectedDetectMagicResult({
      commandId: input.commandId,
      castId: state.castId,
      scanId: state.scanId,
      contextVersion: typeof rawCtx === "number" ? rawCtx : state.lastContextVersion,
      hostRevision: input.expectedHostRevision,
      coneFacingDeg: facing,
      casterLevel: input.caster.casterLevel,
      rejectionCode: "unverified-server-projection",
      rejectionReasonPt:
        "Entrada recusada: Detectar Magia exige fatia selada pelo servidor (proibido marcador plano do cliente).",
      nextState: state,
    });
  }

  if (!state.active) {
    return rejectedDetectMagicResult({
      commandId: input.commandId,
      castId: state.castId,
      scanId: state.scanId,
      contextVersion: input.authorizedSlice.contextVersion,
      hostRevision: input.expectedHostRevision,
      coneFacingDeg: facing,
      casterLevel: input.caster.casterLevel,
      rejectionCode: "concentration-inactive",
      rejectionReasonPt: "A concentração em Detectar Magia já foi encerrada.",
      nextState: state,
    });
  }

  if (
    input.expectedStateVersion !== state.stateVersion ||
    input.expectedHostRevision !== state.hostRevision
  ) {
    return rejectedDetectMagicResult({
      commandId: input.commandId,
      castId: state.castId,
      scanId: state.scanId,
      contextVersion: input.authorizedSlice.contextVersion,
      hostRevision: input.expectedHostRevision,
      coneFacingDeg: facing,
      casterLevel: input.caster.casterLevel,
      rejectionCode: "stale-state-version",
      rejectionReasonPt: `CAS inválido: versão/revisão desatualizada (esperado v${input.expectedStateVersion}/rev${input.expectedHostRevision}, atual v${state.stateVersion}/rev${state.hostRevision}).`,
      nextState: state,
    });
  }

  if (input.caster.casterId !== state.casterId) {
    return rejectedDetectMagicResult({
      commandId: input.commandId,
      castId: state.castId,
      scanId: state.scanId,
      contextVersion: input.authorizedSlice.contextVersion,
      hostRevision: state.hostRevision,
      coneFacingDeg: facing,
      casterLevel: input.caster.casterLevel,
      rejectionCode: "caster-mismatch",
      rejectionReasonPt: "Somente o conjurador original pode manter a concentração desta instância.",
      nextState: state,
    });
  }

  if (input.clock.gameSeconds < state.lastEvaluatedAtGameSeconds) {
    return rejectedDetectMagicResult({
      commandId: input.commandId,
      castId: state.castId,
      scanId: state.scanId,
      contextVersion: input.authorizedSlice.contextVersion,
      hostRevision: state.hostRevision,
      coneFacingDeg: facing,
      casterLevel: input.caster.casterLevel,
      rejectionCode: "clock-regression",
      rejectionReasonPt: "Relógio narrativo inválido (tempo anterior à última avaliação).",
      nextState: state,
    });
  }

  if (input.clock.gameSeconds >= state.expiresAtGameSeconds) {
    return cancelDetectMagicScan(state, {
      commandId: input.commandId,
      expectedStateVersion: state.stateVersion,
      expectedHostRevision: state.hostRevision,
      casterId: state.casterId,
      clock: input.clock,
      reason: "concentration-broken",
      overrideEndReason: "duration-expired",
      overrideSummaryPt: "Detectar Magia expirou ao atingir o limite máximo de concentração (1 min./NC).",
    });
  }

  if (input.concentrationBroken || input.caster.isIncapacitated) {
    const endReason = input.caster.isIncapacitated ? "caster-incapacitated" : "concentration-broken";
    return cancelDetectMagicScan(state, {
      commandId: input.commandId,
      expectedStateVersion: state.stateVersion,
      expectedHostRevision: state.hostRevision,
      casterId: state.casterId,
      clock: input.clock,
      reason: endReason,
      overrideSummaryPt:
        input.concentrationBrokenReasonPt ??
        "Concentração em Detectar Magia interrompida sem custo extra de espaço.",
    });
  }

  if (input.action === "resolve-round3-rolls") {
    return resolveFrozenRound3Rolls(state, input);
  }

  if (input.clock.gameSeconds < state.lastEvaluatedAtGameSeconds + EFFECT_ROUND_SECONDS) {
    return rejectedDetectMagicResult({
      commandId: input.commandId,
      castId: state.castId,
      scanId: state.scanId,
      contextVersion: input.authorizedSlice.contextVersion,
      hostRevision: state.hostRevision,
      coneFacingDeg: facing,
      casterLevel: input.caster.casterLevel,
      rejectionCode: "round-interval-not-elapsed",
      rejectionReasonPt: `Avançar concentração exige ao menos 1 rodada (${EFFECT_ROUND_SECONDS}s) no relógio autoritativo.`,
      nextState: state,
    });
  }

  if (input.authorizedSlice.hostRevision < state.hostRevision) {
    return rejectedDetectMagicResult({
      commandId: input.commandId,
      castId: state.castId,
      scanId: state.scanId,
      contextVersion: input.authorizedSlice.contextVersion,
      hostRevision: input.authorizedSlice.hostRevision,
      coneFacingDeg: facing,
      casterLevel: input.caster.casterLevel,
      rejectionCode: "stale-host-revision",
      rejectionReasonPt: "A fatia de projeção pertence a uma revisão anterior do host.",
      nextState: state,
    });
  }

  const turnedCone = facing !== state.coneFacingDeg;
  const movedCaster = !samePosition(state.casterPosition, input.caster.position);

  // Movimento ou giro exige nova projeção autorizada (contextVersion superior).
  if ((turnedCone || movedCaster) && input.authorizedSlice.contextVersion <= state.lastContextVersion) {
    return rejectedDetectMagicResult({
      commandId: input.commandId,
      castId: state.castId,
      scanId: state.scanId,
      contextVersion: input.authorizedSlice.contextVersion,
      hostRevision: state.hostRevision,
      coneFacingDeg: facing,
      casterLevel: input.caster.casterLevel,
      rejectionCode: "revalidation-context-required",
      rejectionReasonPt:
        "Movimento ou mudança de direção do cone exige nova projeção autorizada (contextVersion superior).",
      nextState: state,
    });
  }

  const suppressedThisRound = Boolean(input.caster.inAntimagicField);
  const nextRound: 1 | 2 | 3 =
    turnedCone || movedCaster || suppressedThisRound || state.suppressedThisRound
      ? 1
      : state.consecutiveStudyRounds === 1
        ? 2
        : 3;

  const nextState: DetectMagicConcentrationState = Object.freeze({
    ...state,
    stateVersion: state.stateVersion + 1,
    hostRevision: input.authorizedSlice.hostRevision,
    lastContextVersion: input.authorizedSlice.contextVersion,
    lastSliceFingerprint: input.authorizedSlice.sliceFingerprint,
    consecutiveStudyRounds: nextRound,
    lastEvaluatedAtGameSeconds: input.clock.gameSeconds,
    coneFacingDeg: facing,
    casterPosition: input.caster.position ? Object.freeze({ ...input.caster.position }) : undefined,
    suppressedThisRound,
    frozenRound3: undefined,
  });

  return evaluateDetectMagicRound({
    commandId: input.commandId,
    state: nextState,
    caster: input.caster,
    clock: input.clock,
    authorizedSlice: input.authorizedSlice,
    slotCostDelta: 0,
  });
}

/**
 * Encerra/dissipa (D) ou cancela Detectar Magia sem jamais cobrar custo adicional de slot.
 */
export function cancelDetectMagicScan(
  state: DetectMagicConcentrationState,
  input: DetectMagicCancelInput & {
    overrideEndReason?: DetectMagicConcentrationState["endReason"];
    overrideSummaryPt?: string;
  },
): DetectMagicResult {
  if (input.casterId !== state.casterId) {
    return rejectedDetectMagicResult({
      commandId: input.commandId,
      castId: state.castId,
      scanId: state.scanId,
      contextVersion: state.lastContextVersion,
      hostRevision: state.hostRevision,
      coneFacingDeg: state.coneFacingDeg,
      casterLevel: state.casterLevel,
      rejectionCode: "caster-mismatch",
      rejectionReasonPt: "Somente o conjurador pode dissipar sua própria concentração.",
      nextState: state,
    });
  }

  if (
    state.active &&
    (input.expectedStateVersion !== state.stateVersion ||
      input.expectedHostRevision !== state.hostRevision)
  ) {
    return rejectedDetectMagicResult({
      commandId: input.commandId,
      castId: state.castId,
      scanId: state.scanId,
      contextVersion: state.lastContextVersion,
      hostRevision: state.hostRevision,
      coneFacingDeg: state.coneFacingDeg,
      casterLevel: state.casterLevel,
      rejectionCode: "stale-state-version",
      rejectionReasonPt: "Versão/revisão desatualizada ao encerrar Detectar Magia.",
      nextState: state,
    });
  }

  const endReason = input.overrideEndReason ?? input.reason;
  const nextState: DetectMagicConcentrationState = state.active
    ? Object.freeze({
        ...state,
        active: false,
        stateVersion: state.stateVersion + 1,
        lastEvaluatedAtGameSeconds: Math.max(state.lastEvaluatedAtGameSeconds, input.clock.gameSeconds),
        frozenRound3: undefined,
        endReason,
      })
    : state;

  const summaryPt =
    input.overrideSummaryPt ??
    (endReason === "dismissed"
      ? "Detectar Magia dissipada voluntariamente (D) sem custo extra."
      : "Concentração em Detectar Magia encerrada sem custo extra.");

  const idempotencyKey = buildR1IdempotencyKey([
    "detect-magic",
    state.castId,
    state.scanId,
    state.preparedOccurrenceId,
    input.commandId,
    "cancel",
    nextState.stateVersion,
    nextState.hostRevision,
  ]);

  const proposedEvents: R1ProposedEvent[] = [
    {
      eventId: `${idempotencyKey}:player`,
      idempotencyKey,
      commandId: input.commandId,
      castId: state.castId,
      spellId: "detect-magic",
      audience: "player",
      kind: "detect-magic-ended",
      summaryPt,
      gameSeconds: input.clock.gameSeconds,
      contextVersion: state.lastContextVersion,
      hostRevision: nextState.hostRevision,
      slotCostDelta: 0,
      payload: { castId: state.castId, scanId: state.scanId, endReason },
    },
    {
      eventId: `${idempotencyKey}:gm`,
      idempotencyKey: buildR1IdempotencyKey([idempotencyKey, "gm-audit"]),
      commandId: input.commandId,
      castId: state.castId,
      spellId: "detect-magic",
      audience: "gm-only",
      kind: "detect-magic-gm-ended",
      summaryPt: `Detectar Magia encerrada (${endReason}).`,
      gameSeconds: input.clock.gameSeconds,
      contextVersion: state.lastContextVersion,
      hostRevision: nextState.hostRevision,
      slotCostDelta: 0,
      payload: {
        castId: state.castId,
        scanId: state.scanId,
        endReason,
        stateVersion: nextState.stateVersion,
      },
    },
  ];

  return {
    contractVersion: R1_UTILITY_CONTRACT_VERSION,
    spellId: "detect-magic",
    castId: state.castId,
    status: "cancelled",
    commandId: input.commandId,
    idempotencyKey,
    replaySafe: true,
    contextVersion: state.lastContextVersion,
    hostRevision: nextState.hostRevision,
    slotCostDelta: 0,
    newlyConsumedOutcomeIds: [],
    castFinalized: true,
    playerView: {
      active: false,
      studyRound: 0,
      rangeFeet: 60,
      remainingSeconds: 0,
      coneFacingDeg: state.coneFacingDeg,
      suppressedByAntimagic: false,
      summaryPt,
    },
    gmPrivateAudit: {
      castId: state.castId,
      scanId: state.scanId,
      stateVersion: nextState.stateVersion,
      contextVersion: state.lastContextVersion,
      hostRevision: nextState.hostRevision,
      studyRound: 0,
      casterLevel: state.casterLevel,
      maxDurationSeconds: computeR1SpellMaxDurationSeconds("detect-magic", state.casterLevel),
      areaHasMagicDistortion: false,
      candidateDispositions: [],
      rejectedRollReasons: [],
    },
    rollRequests: [],
    adjudications: [],
    proposedEvents,
    nextState,
  };
}
