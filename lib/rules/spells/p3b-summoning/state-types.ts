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
export interface TemporarySummonStateV1 {
  readonly schemaVersion: 1;
  /** Presence alone is not an engine feature flag. The B2 reducer is non-executable. */
  readonly requiresRuntimeIntegration: true;
  readonly occurrences: Readonly<Record<string,TemporarySummonOccurrence>>;
}
