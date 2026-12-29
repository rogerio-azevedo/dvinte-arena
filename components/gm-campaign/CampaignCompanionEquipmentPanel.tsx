"use client";

import { useEffect, useState } from "react";
import { CompanionPanel } from "@/components/sheet/CompanionPanel";
import { fetchCompanionsForOwner } from "@/lib/client/companion-equipment";
import type { ProjectedCompanionView } from "@/lib/server/companions/store";

interface Props {
  heroId: string;
  ownerUserId: string;
  onOwnerEconomyChanged: () => void;
}

/** Player-owned campaign sheet only. Never load/fallback to a global character. */
export function CampaignCompanionEquipmentPanel({ heroId, ownerUserId, onOwnerEconomyChanged }: Props) {
  const [companions, setCompanions] = useState<ProjectedCompanionView[]>([]);
  const [loadFailed, setLoadFailed] = useState(false);
  const belongsToOwner = (candidate: ProjectedCompanionView) =>
    candidate.ownerContext === "gm_hero" && candidate.ownerEntityId === heroId &&
    candidate.ownerUserId === ownerUserId;

  useEffect(() => {
    let cancelled = false;
    void fetchCompanionsForOwner({ ownerContext: "gm_hero", ownerEntityId: heroId })
      .then((list) => { if (!cancelled) setCompanions(list); })
      .catch(() => { if (!cancelled) setLoadFailed(true); });
    return () => { cancelled = true; };
  }, [heroId, ownerUserId]);

  const owned = companions.filter(belongsToOwner);
  const companion = owned.find((entry) => entry.status === "active") ?? owned[0];
  if (!companion) {
    return loadFailed ? <p className="text-xs text-amber-200/90">Não foi possível carregar o companheiro desta campanha. Reabra a ficha para tentar novamente.</p> : null;
  }
  return (
    <CompanionPanel
      key={companion.id}
      companion={companion}
      onCompanionUpdated={(next) => {
        if (!belongsToOwner(next) || next.id !== companion.id) return;
        setCompanions((previous) => previous.map((entry) =>
          entry.id === next.id && entry.revision <= next.revision ? next : entry));
      }}
      onOwnerEconomyChanged={onOwnerEconomyChanged}
    />
  );
}
