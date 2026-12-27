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
}
export interface TemporarySummonStateV1 {
  readonly schemaVersion: 1;
  /** Presence alone is not an engine feature flag. The B2 reducer is non-executable. */
  readonly requiresRuntimeIntegration: true;
  readonly scheduler?: TemporarySummonSubturnCursorV1;
  readonly occurrences: Readonly<Record<string,TemporarySummonOccurrence>>;
}
