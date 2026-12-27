/**
 * Adaptador isolado de Mesa GM + Visão/Cloud of War para as magias utilitárias R1
 * (Detectar Magia, Ler Magias e Purificar Alimentos e Bebidas).
 *
 * Isolamento deliberado de fronteira (R2):
 * - NÃO altera `lib/game/gm-campaign/projection.ts`, `lib/game/gm-campaign/engine.ts`
 *   nem `lib/rules/interactive-rolls/types.ts`.
 * - Reutiliza somente leitura `ViewerVisionProjection`, `isPositionVisibleInProjection`
 *   (`lib/rules/vision.ts`), `visionMagicSuppressedAt` (`lib/rules/vision-magic.ts`),
 *   tipos de `lib/game/gm-campaign/{types,prep}.ts` e as fábricas seladas pelo servidor
 *   de `lib/rules/spells/r1-utility/`.
 * - Após a integração serial da frente R2, `gm-campaign/projection.ts` e `gm-campaign/store.ts`
 *   chamam estas funções puras diretamente sem duplicar contratos nem regras SRD.
 */
import {
  CELL_VISION_CODE,
  isPositionVisibleInProjection,
  type ViewerVisionProjection,
} from "@/lib/rules/vision";
import { visionMagicSuppressedAt } from "@/lib/rules/vision-magic";
import {
  createServerAuthorizedDetectMagicSlice,
  createServerAuthorizedInscription,
  type DetectMagicAuraSource,
  type DetectMagicAuthorizedCandidate,
  type DetectMagicAuthorizedCandidateSlice,
  type DetectMagicCandidateAccessScope,
  type R1BarrierSegment,
  type R1GmAdjudicationRequest,
  type R1ProposedEvent,
  type R1ResolutionEnvelope,
  type R1RollRequest,
  type ReadMagicAuthorizedInscription,
  type ReadMagicHazardKind,
  type ReadMagicInscriptionKind,
} from "@/lib/rules/spells/r1-utility";
import type { CombatState, Position, Position3D, Size } from "@/lib/rules/types";
import type { GmScene, GmSceneClue } from "./prep";
import type { GmMemberRole } from "./types";

export interface GmUtilityAuraDescriptor {
  candidateId: string;
  position?: Position | Position3D;
  size?: Size;
  distanceFeet?: number;
  inCone?: boolean;
  hasLineOfEffect: boolean;
  inLineOfSight: boolean;
  /** Marcado pelo Mestre como oculto/secreto (ex.: armadilha oculta ou nota GM-only). */
  gmHidden?: boolean;
  /** Pertence ao inventário privado de outro personagem (jamais acessível a outro jogador). */
  inaccessibleInventory?: boolean;
  /** Permite detecção sem linha de visão através de barreira fina já conhecida em célula explorada. */
  behindThinBarrier?: boolean;
  barriers?: readonly R1BarrierSegment[];
  suppressedByAntimagic?: boolean;
  authorizedLocationLabelPt?: string;
  source: DetectMagicAuraSource;
}

export interface BuildGmDetectMagicSliceInput {
  contextVersion: number;
  hostRevision: number;
  spatialMode: "grid-cone" | "theater-authorized";
  casterPosition?: Position | Position3D;
  casterSize?: Size;
  /** Projeção oficial de visão/Fog do servidor para o conjurador (quando em mapa tático com Fog). */
  visionProjection?: Pick<ViewerVisionProjection, "enabled" | "width" | "height" | "cells"> | null;
  /** Estado de combate apenas leitura para verificar Campo Antimagia via `visionMagicSuppressedAt`. */
  combatStateForAmf?: Pick<CombatState, "map" | "combatants"> | null;
  areaHasMagicDistortion?: boolean;
  distortionNotePt?: string;
  auras: readonly GmUtilityAuraDescriptor[];
}

export interface GmSealedDetectMagicContext {
  authorizedSlice: DetectMagicAuthorizedCandidateSlice;
  casterSuppressedByAntimagic: boolean;
}

function getCellVisionCode(
  projection: Pick<ViewerVisionProjection, "enabled" | "width" | "height" | "cells">,
  pos: Position,
): number {
  if (pos.x < 0 || pos.y < 0 || pos.x >= projection.width || pos.y >= projection.height) {
    return CELL_VISION_CODE.unexplored;
  }
  return projection.cells[pos.y * projection.width + pos.x] ?? CELL_VISION_CODE.unexplored;
}

function resolveCandidateAccessAndLos(
  aura: GmUtilityAuraDescriptor,
  visionProjection: Pick<ViewerVisionProjection, "enabled" | "width" | "height" | "cells"> | null | undefined,
): { accessScope: DetectMagicCandidateAccessScope; inLineOfSight: boolean } {
  if (aura.gmHidden) {
    return { accessScope: "gm-secret-concealed", inLineOfSight: false };
  }
  if (aura.inaccessibleInventory) {
    return { accessScope: "inaccessible-inventory", inLineOfSight: false };
  }

  const hasBarriers = (aura.barriers?.length ?? 0) > 0;

  if (visionProjection?.enabled && aura.position) {
    const code = getCellVisionCode(visionProjection, aura.position);
    if (code <= CELL_VISION_CODE.unexplored) {
      // Fail-closed sob Cloud of War: área não explorada jamais vaza aura para o jogador
      return { accessScope: "fog-unexplored", inLineOfSight: false };
    }
    const currentlyVisible = isPositionVisibleInProjection(
      visionProjection,
      aura.position,
      aura.size ?? "medium",
    );
    if (currentlyVisible) {
      if (aura.behindThinBarrier || hasBarriers) {
        return { accessScope: "authorized-behind-thin-barrier", inLineOfSight: false };
      }
      return { accessScope: "authorized-cone-visible", inLineOfSight: aura.inLineOfSight };
    }
    // Célula já explorada fora de visão imediata: apenas barreira fina explícita pode ser sondada sem LoS
    if (aura.behindThinBarrier) {
      return { accessScope: "authorized-behind-thin-barrier", inLineOfSight: false };
    }
    return { accessScope: "fog-unexplored", inLineOfSight: false };
  }

  if (aura.behindThinBarrier || hasBarriers) {
    return { accessScope: "authorized-behind-thin-barrier", inLineOfSight: false };
  }
  return { accessScope: "authorized-cone-visible", inLineOfSight: aura.inLineOfSight };
}

/**
 * Constrói uma fatia selada pelo servidor (`createServerAuthorizedDetectMagicSlice`) a partir
 * de descritores da Mesa GM, aplicando Cloud of War (`ViewerVisionProjection`) e Campo Antimagia
 * (`visionMagicSuppressedAt`) sem mutar efeitos nem vazar segredos do Mestre.
 */
export function buildGmSealedDetectMagicSlice(
  input: BuildGmDetectMagicSliceInput,
): GmSealedDetectMagicContext {
  const casterSuppressedByAntimagic = Boolean(
    input.combatStateForAmf &&
      input.casterPosition &&
      visionMagicSuppressedAt(input.combatStateForAmf, {
        position: { x: input.casterPosition.x, y: input.casterPosition.y },
        size: input.casterSize ?? "medium",
      }),
  );

  const candidates: DetectMagicAuthorizedCandidate[] = input.auras.map((aura) => {
    const { accessScope, inLineOfSight } = resolveCandidateAccessAndLos(
      aura,
      input.visionProjection,
    );
    const suppressedByAmf = Boolean(
      aura.suppressedByAntimagic ||
        (input.combatStateForAmf &&
          aura.position &&
          visionMagicSuppressedAt(input.combatStateForAmf, {
            position: { x: aura.position.x, y: aura.position.y },
            size: aura.size ?? "medium",
          })),
    );

    return {
      candidateId: aura.candidateId,
      accessScope,
      position: aura.position,
      distanceFeet: aura.distanceFeet,
      inCone: aura.inCone,
      hasLineOfEffect: aura.hasLineOfEffect,
      inLineOfSight,
      suppressedByAntimagic: suppressedByAmf,
      barriers: aura.barriers,
      authorizedLocationLabelPt: aura.authorizedLocationLabelPt,
      source: aura.source,
    };
  });

  const authorizedSlice = createServerAuthorizedDetectMagicSlice({
    contextVersion: input.contextVersion,
    hostRevision: input.hostRevision,
    spatialMode: input.spatialMode,
    areaHasMagicDistortion: input.areaHasMagicDistortion,
    distortionNotePt: input.distortionNotePt,
    candidates,
  });

  return {
    authorizedSlice,
    casterSuppressedByAntimagic,
  };
}

export interface GmSceneInscriptionSource {
  scene: Pick<GmScene, "id" | "visibility" | "clues">;
  clueId: string;
  kind: ReadMagicInscriptionKind;
  hasMagicalWritingMetadata: boolean;
  inLineOfSight: boolean;
  wordCount?: number;
  pages?: number;
  symbolSpellLevel?: number;
  decipheredSummaryPt?: string;
  identifiedInscriptionLabelPt?: string;
  hazardKind?: ReadMagicHazardKind;
  requiresExplicitInteraction?: boolean;
  gmNotesPt?: string;
}

export interface GmOwnedItemInscriptionSource {
  inscriptionId: string;
  objectLabelPt: string;
  ownerHeroId: string;
  casterHeroId: string;
  kind: ReadMagicInscriptionKind;
  hasMagicalWritingMetadata: boolean;
  inLineOfSight: boolean;
  wordCount?: number;
  pages?: number;
  symbolSpellLevel?: number;
  decipheredSummaryPt?: string;
  identifiedInscriptionLabelPt?: string;
  hazardKind?: ReadMagicHazardKind;
  requiresExplicitInteraction?: boolean;
  gmNotesPt?: string;
}

/**
 * Converte uma pista de cena da Mesa GM (`GmSceneClue`) em inscrição selada para Ler Magias.
 * Pistas não reveladas (`revealed: false`) ou cenas `gm-secret` recebem `accessAuthorized: false`
 * e nunca expõem texto decifrado ou notas do Mestre.
 */
export function buildGmSealedInscriptionFromSceneClue(
  input: GmSceneInscriptionSource,
): ReadMagicAuthorizedInscription {
  const clue: GmSceneClue | undefined = input.scene.clues.find((c) => c.id === input.clueId);
  const accessAuthorized = Boolean(
    clue && clue.revealed && input.scene.visibility !== "gm-secret",
  );
  return createServerAuthorizedInscription({
    inscriptionId: `gm-clue:${input.scene.id}:${input.clueId}`,
    objectLabelPt: accessAuthorized && clue ? clue.title : "Inscrição da cena",
    kind: input.kind,
    hasMagicalWritingMetadata: input.hasMagicalWritingMetadata,
    accessAuthorized,
    inLineOfSight: accessAuthorized && input.inLineOfSight,
    wordCount: input.wordCount,
    pages: input.pages,
    symbolSpellLevel: input.symbolSpellLevel,
    decipheredSummaryPt: accessAuthorized ? input.decipheredSummaryPt ?? clue?.text : undefined,
    identifiedInscriptionLabelPt: accessAuthorized ? input.identifiedInscriptionLabelPt : undefined,
    hazardKind: input.hazardKind,
    requiresExplicitInteraction: input.requiresExplicitInteraction,
    gmNotesPt: input.gmNotesPt,
  });
}

/**
 * Converte um pergaminho/livro do inventário de um herói na Mesa GM em inscrição selada,
 * recusando acesso se `ownerHeroId !== casterHeroId` (inventário alheio protegido).
 */
export function buildGmSealedInscriptionFromOwnedItem(
  input: GmOwnedItemInscriptionSource,
): ReadMagicAuthorizedInscription {
  const isOwnItem = input.ownerHeroId === input.casterHeroId;
  return createServerAuthorizedInscription({
    inscriptionId: input.inscriptionId,
    objectLabelPt: isOwnItem ? input.objectLabelPt : "Item inacessível",
    kind: input.kind,
    hasMagicalWritingMetadata: input.hasMagicalWritingMetadata,
    accessAuthorized: isOwnItem,
    inLineOfSight: isOwnItem && input.inLineOfSight,
    wordCount: input.wordCount,
    pages: input.pages,
    symbolSpellLevel: input.symbolSpellLevel,
    decipheredSummaryPt: isOwnItem ? input.decipheredSummaryPt : undefined,
    identifiedInscriptionLabelPt: isOwnItem ? input.identifiedInscriptionLabelPt : undefined,
    hazardKind: input.hazardKind,
    requiresExplicitInteraction: input.requiresExplicitInteraction,
    gmNotesPt: input.gmNotesPt,
  });
}

export type GmSanitizedRollRequestForPlayer = Omit<R1RollRequest, "dc"> & {
  /** Presente apenas quando `dcVisibility === "public"`. */
  dc?: number;
};

export type GmSanitizedEventForPlayer = Omit<R1ProposedEvent, "idempotencyKey">;

export interface GmUtilityPlayerProjectionDto<TPlayerView> {
  viewerRole: "player";
  isOwner: boolean;
  castId: string;
  spellId: R1ResolutionEnvelope<TPlayerView, unknown>["spellId"];
  status: R1ResolutionEnvelope<TPlayerView, unknown>["status"];
  playerView: TPlayerView | null;
  rollRequests: readonly GmSanitizedRollRequestForPlayer[];
  manualNoticePt?: string;
  events: readonly GmSanitizedEventForPlayer[];
}

export interface GmUtilityGmProjectionDto<TPlayerView, TGmAudit> {
  viewerRole: "gm";
  castId: string;
  spellId: R1ResolutionEnvelope<TPlayerView, TGmAudit>["spellId"];
  status: R1ResolutionEnvelope<TPlayerView, TGmAudit>["status"];
  playerView: TPlayerView;
  gmPrivateAudit: TGmAudit;
  rollRequests: readonly R1RollRequest[];
  adjudications: readonly R1GmAdjudicationRequest[];
  events: readonly R1ProposedEvent[];
}

export type GmUtilityViewerDto<TPlayerView, TGmAudit> =
  | GmUtilityPlayerProjectionDto<TPlayerView>
  | GmUtilityGmProjectionDto<TPlayerView, TGmAudit>;

/**
 * Projeta um envelope autoritativo R1 para o viewer da Mesa GM (`"gm"` vs `"player"`),
 * com isolamento rigoroso por papel e propriedade (`ownerUserId`):
 * - GM recebe auditoria privada completa, CDs secretas, adjudicações e eventos `gm-only`.
 * - Jogador dono recebe `playerView`, pedidos de rolagem sem CD secreta e eventos `player`/`table-public`.
 * - Outro jogador recebe somente eventos `table-public` (jamais percepções privadas do conjurador).
 */
export function projectGmUtilityEnvelopeForViewer<TPlayerView, TGmAudit>(params: {
  envelope: R1ResolutionEnvelope<TPlayerView, TGmAudit>;
  viewerRole: GmMemberRole;
  viewerUserId: string;
  ownerUserId: string;
  /** Quando `true` (ex.: Purificar Alimentos), o playerView é resultado observável pela mesa toda. */
  publicTableOutcome?: boolean;
}): GmUtilityViewerDto<TPlayerView, TGmAudit> {
  const { envelope, viewerRole, viewerUserId, ownerUserId, publicTableOutcome } = params;

  if (viewerRole === "gm") {
    return {
      viewerRole: "gm",
      castId: envelope.castId,
      spellId: envelope.spellId,
      status: envelope.status,
      playerView: structuredClone(envelope.playerView),
      gmPrivateAudit: structuredClone(envelope.gmPrivateAudit),
      rollRequests: structuredClone(envelope.rollRequests),
      adjudications: structuredClone(envelope.adjudications),
      events: structuredClone(envelope.proposedEvents),
    };
  }

  const isOwner = viewerUserId === ownerUserId;
  // Remove `idempotencyKey` e substitui `eventId` por identificador opaco para jamais vazar
  // `sliceFingerprint` (que referencia candidatos ocultos/fog) em DTOs de jogador.
  const visibleEvents: GmSanitizedEventForPlayer[] = envelope.proposedEvents
    .filter((ev) => {
      if (ev.audience === "gm-only") return false;
      if (ev.audience === "table-public") return true;
      return isOwner;
    })
    .map((ev, idx) => {
      const { idempotencyKey: _internalKey, ...rest } = structuredClone(ev);
      void _internalKey;
      return {
        ...rest,
        eventId: `gm-ev:${ev.castId}:${ev.kind}:${idx + 1}`,
      };
    });

  if (!isOwner) {
    return {
      viewerRole: "player",
      isOwner: false,
      castId: envelope.castId,
      spellId: envelope.spellId,
      status: envelope.status,
      playerView: publicTableOutcome ? structuredClone(envelope.playerView) : null,
      rollRequests: [],
      events: visibleEvents,
    };
  }

  const sanitizedRolls: GmSanitizedRollRequestForPlayer[] = envelope.rollRequests.map((req) => {
    const copy = structuredClone(req);
    if (copy.dcVisibility !== "public") {
      const { dc: _hiddenDc, ...withoutDc } = copy;
      void _hiddenDc;
      return withoutDc;
    }
    return copy;
  });

  const hasManualAdjudication = envelope.adjudications.length > 0;
  return {
    viewerRole: "player",
    isOwner: true,
    castId: envelope.castId,
    spellId: envelope.spellId,
    status: envelope.status,
    playerView: structuredClone(envelope.playerView),
    rollRequests: sanitizedRolls,
    ...(hasManualAdjudication
      ? { manualNoticePt: "Esta ação possui pontos encaminhados para adjudicação direta do Mestre." }
      : {}),
    events: visibleEvents,
  };
}
