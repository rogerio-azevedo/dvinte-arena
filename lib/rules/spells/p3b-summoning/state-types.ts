import type { TemplateSmiteUse } from "./template-smite";
import type { SummonLifecycleRow, TemporarySummonActor } from "./host-lifecycle";

/** Versioned markers are authoritative host data, not a player action schema. */
export type TemporarySummonCombatantMeta = TemporarySummonActor["meta"] & {
  readonly schemaVersion: 1;
  readonly occurrenceId: string;
};
export interface TemporarySummonOccurrence {
  readonly occurrenceId: string;
  readonly row: SummonLifecycleRow;
  /** IDs of the active actors, never inferred from a name, race, or companion. */
  readonly activeActorIds: readonly string[];
  /** Once removed, an actor ID cannot reappear even after reload/retry. */
  readonly removedActorIds: readonly string[];
  /** Private per-summoned-actor receipt; retained as tombstone after removal. */
  readonly templateSmites?: Readonly<Record<string,TemplateSmiteUse>>;
}
/** Host-only subturn cursor. The initiative entry still names the caster.
 * This marker never authorizes a PC or a second initiative roll. */
export interface TemporarySummonSubturnCursorV1 {
  readonly schemaVersion: 1;
  readonly round: number;
  readonly anchorActorId: string;
  readonly anchorInitiativeIndex: number;
  readonly occurrenceId: string;
  readonly actorId: string;
  readonly phase: "acting" | "completed";
  /** Actor IDs from the same occurrence that already completed a subturn on this anchor round. */
  readonly completedActorIds?: readonly string[];
}
export interface TemporarySummonStateV1 {
  readonly schemaVersion: 1;
  /** Presence alone is not an engine feature flag. The B2 reducer is non-executable. */
  readonly requiresRuntimeIntegration: true;
  readonly scheduler?: TemporarySummonSubturnCursorV1;
  /** Installed only by the sealed engine pilot start, never by C3a preview. */
  readonly enginePilot?: {
    readonly schemaVersion: 1;
    readonly occurrenceId: string;
    readonly startRevision: number;
    /** Opt-in multi-creature subturn scheduling for 1d3 / 1d4+1 occurrences. */
    readonly multiCreatureEnabled?: true;
    /** Host-authoritative count roll ledger recorded once at completion boundary. */
    readonly countRoll?: {
      readonly die: number;
      readonly count: number;
      readonly rolledAtRound: number;
      readonly rolledAtRevision: number;
    };
    readonly pendingBoundary?: { readonly round: number; readonly turnIndex: number; readonly kind: "pre-turn" | "mid-turn" };
  };
  readonly occurrences: Readonly<Record<string, TemporarySummonOccurrence>>;
}
