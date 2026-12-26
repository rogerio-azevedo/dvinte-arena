"use client";

import { useCallback, useState } from "react";
import type { FallImpactFootprint } from "@/lib/rules/combat/fall-impact";

/**
 * A preview is ephemeral to the current turn and viewer. Never keep a marker
 * from the previous controlled character or GM/player perspective on the board.
 * The ActionBar still calculates its footprint from the projected terrain only.
 */
export function useScopedFallImpactPreview(scope: string, enabled: boolean) {
  const [preview, setPreview] = useState<{ scope: string; footprint: FallImpactFootprint } | null>(null);
  const onFallImpactPreview = useCallback((footprint: FallImpactFootprint | null) => {
    setPreview((previous) => footprint && enabled
      ? { scope, footprint }
      : previous === null || previous.scope !== scope ? previous : null);
  }, [scope, enabled]);

  return {
    actionBarKey: scope,
    onFallImpactPreview,
    fallImpactPreview: enabled && preview?.scope === scope ? preview.footprint : null,
  };
}
