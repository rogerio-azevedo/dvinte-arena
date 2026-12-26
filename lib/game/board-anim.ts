import type { LastMove } from "@/lib/rules/types";
import type { AttackFx } from "./attack-fx";

function sameMove(a: LastMove, b: LastMove): boolean {
  if (a.actorId !== b.actorId || a.path.length !== b.path.length) return false;
  const same2d = a.path.every((step, index) => step.x === b.path[index].x && step.y === b.path[index].y);
  if (!same2d) return false;
  const fa = a.flightPath;
  const fb = b.flightPath;
  if (!fa && !fb) return true;
  if (!fa || !fb || fa.length !== fb.length) return false;
  return fa.every(
    (step, index) =>
      step.x === fb[index]!.x &&
      step.y === fb[index]!.y &&
      step.elevationFeet === fb[index]!.elevationFeet,
  );
}

export function shouldAnimateMove(previous: LastMove | undefined, next: LastMove | undefined): boolean {
  if (!next) return false;
  const hasSteps = next.path.length >= 2 || (next.flightPath?.length ?? 0) >= 2;
  if (!hasSteps) return false;
  if (!previous) return true;
  return !sameMove(previous, next);
}

export function attackFxPending(fx: AttackFx[], targetId: string): boolean {
  return fx.some(
    (entry) =>
      entry.targetId === targetId ||
      Boolean(entry.whirlwind?.impacts.some((impact) => impact.targetId === targetId)),
  );
}

export function shouldHoldFalls(presenting: boolean, logLength: number, logSeen: number): boolean {
  return presenting || logLength !== logSeen;
}

/** Mantém o estado visual de Caído congelado enquanto `holdFalls` segura novas quedas/levantamentos,
 * evitando que um token já caído levante ao ser atacado e deite de novo no fim do golpe. */
export function nextProneVisual(
  currentlyProne: boolean,
  isProneInState: boolean,
  fallen: boolean,
  holdFalls: boolean,
): boolean {
  if (fallen) return false;
  if (holdFalls) return currentlyProne;
  return isProneInState;
}

export function targetReactionClip(
  fallen: boolean,
  outcome: AttackFx["outcome"],
  prone = false,
): "dodge" | "hit" | "shake" | "none" {
  if (fallen) return "none";
  if (prone) return outcome === "miss" ? "none" : "shake";
  return outcome === "miss" ? "dodge" : "hit";
}

export type VoluntaryPosture = "standing" | "seated" | "sleeping";

export interface VoluntaryPosturePlan {
  /** Clip played immediately (one-shot entry/exit or direct idle loop on snap/reconnect). */
  clip: string | null;
  /** Looping idle clip to enter once the one-shot clip finishes (if any). */
  thenClip?: string;
  /** True when snapping directly to idle without fade or entry replay (initial mount / reconnect / gear reload). */
  immediate: boolean;
  /** True when this token falls back to legacy rigid tilt (no Lie_* clips while sleeping). */
  legacyRigidLie: boolean;
}

export function resolveVoluntaryPosturePlan(input: {
  previous: VoluntaryPosture;
  next: VoluntaryPosture;
  availableClips: readonly string[];
  snap: boolean;
  reducedMotion: boolean;
}): VoluntaryPosturePlan {
  const hasSit =
    input.availableClips.includes("Sit_Floor_Idle") &&
    input.availableClips.includes("Sit_Floor_Down") &&
    input.availableClips.includes("Sit_Floor_StandUp");
  const hasLie =
    input.availableClips.includes("Lie_Idle") &&
    input.availableClips.includes("Lie_Down") &&
    input.availableClips.includes("Lie_StandUp");

  const direct = input.snap || input.reducedMotion;

  if (input.next === "seated") {
    if (!hasSit) {
      return { clip: null, immediate: true, legacyRigidLie: false };
    }
    if (direct || input.previous === "seated" || input.previous === "sleeping") {
      return { clip: "Sit_Floor_Idle", immediate: input.snap, legacyRigidLie: false };
    }
    return {
      clip: "Sit_Floor_Down",
      thenClip: "Sit_Floor_Idle",
      immediate: false,
      legacyRigidLie: false,
    };
  }

  if (input.next === "sleeping") {
    if (!hasLie) {
      return { clip: null, immediate: true, legacyRigidLie: true };
    }
    if (direct || input.previous === "sleeping") {
      return { clip: "Lie_Idle", immediate: input.snap, legacyRigidLie: false };
    }
    return {
      clip: "Lie_Down",
      thenClip: "Lie_Idle",
      immediate: false,
      legacyRigidLie: false,
    };
  }

  // Transitioning to standing ("awake" / "watch")
  if (!direct && input.previous === "sleeping" && hasLie) {
    return { clip: "Lie_StandUp", thenClip: "Idle_A", immediate: false, legacyRigidLie: false };
  }
  if (!direct && input.previous === "seated" && hasSit) {
    return { clip: "Sit_Floor_StandUp", thenClip: "Idle_A", immediate: false, legacyRigidLie: false };
  }
  return { clip: "Idle_A", immediate: input.snap, legacyRigidLie: false };
}
