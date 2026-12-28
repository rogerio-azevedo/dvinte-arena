"use client";

import { useCallback, useState } from "react";
import type { CompanionEquipmentActionResponse } from "@/lib/client/companion-equipment";
import type {
  CompanionEquipmentBundleView,
  CompanionEquipmentCommand,
} from "@/lib/server/companions/equipment";
import type { ProjectedCompanionView } from "@/lib/server/companions/store";
import { CompanionSheetDrawer } from "./CompanionSheetDrawer";

const ABILITY_LABELS: Record<string, string> = {
  link: "Elo (+4 Adestrar, ação livre)",
  "share-spells": "Compartilhar Magias (5 pés)",
  evasion: "Evasão",
  devotion: "Devoção (+4 vs Encantamento)",
  multiattack: "Ataque Múltiplo",
  "improved-evasion": "Evasão Aprimorada",
};

interface CompanionPanelProps {
  companion: ProjectedCompanionView;
  onOpenSheet?: () => void;
  initialEquipmentBundle?: CompanionEquipmentBundleView | null;
  onRefreshEquipmentBundle?: () => Promise<CompanionEquipmentBundleView>;
  onRunEquipmentAction?: (
    command: CompanionEquipmentCommand,
  ) => Promise<CompanionEquipmentActionResponse>;
  onCompanionUpdated?: (next: ProjectedCompanionView) => void;
  onOwnerEconomyChanged?: () => void;
}

export function CompanionPanel({
  companion,
  onOpenSheet,
  initialEquipmentBundle,
  onRefreshEquipmentBundle,
  onRunEquipmentAction,
  onCompanionUpdated,
  onOwnerEconomyChanged,
}: CompanionPanelProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [liveCompanion, setLiveCompanion] = useState<ProjectedCompanionView | null>(null);
  const handleCloseDrawer = useCallback(() => setDrawerOpen(false), []);
  const handleCompanionUpdated = useCallback(
    (next: ProjectedCompanionView) => {
      setLiveCompanion(next);
      onCompanionUpdated?.(next);
    },
    [onCompanionUpdated],
  );
  const view = liveCompanion && liveCompanion.id === companion.id ? liveCompanion : companion;
  const openButtonLabel = view.name.toLowerCase().includes("dino")
    ? "Abrir ficha do Dino"
    : `Abrir ficha de ${view.name}`;

  const activeBarding = view.equipmentEffects?.barding;
  const attackPenalty = view.equipmentEffects?.attackRollPenalty ?? 0;

  return (
    <>
      <section
        aria-label={`Companheiro animal: ${view.name}`}
        className="rounded-2xl border border-amber-500/35 bg-[#1b1510]/90 p-4 text-sm text-[#f4e4ce] shadow-lg"
      >
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-500/20 pb-2.5">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-amber-300/90">
              Companheiro Animal · Combatente Independente
            </p>
            <h3 className="text-base font-bold text-[#fff1db]">
              {view.name}{" "}
              <span className="text-xs font-normal text-amber-200/80">
                ({view.speciesLabelPt} · {view.totalHd} DV · Druida efetivo{" "}
                {view.effectiveDruidLevel})
              </span>
            </h3>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                view.status === "dead"
                  ? "border border-red-500/50 bg-red-950/70 text-red-200"
                  : "border border-emerald-500/45 bg-emerald-950/60 text-emerald-200"
              }`}
            >
              {view.status === "dead"
                ? "Morto (sem reposição grátis)"
                : `PV ${view.currentHp}/${view.maxHp}`}
            </span>
            <button
              type="button"
              data-testid="open-companion-sheet"
              onClick={() => {
                if (onOpenSheet) onOpenSheet();
                else setDrawerOpen(true);
              }}
              className="rounded-lg border border-amber-400/55 bg-amber-600/90 px-3 py-1 text-xs font-bold text-black hover:bg-amber-500"
            >
              {openButtonLabel}
            </button>
          </div>
        </header>

        <div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
          <div className="rounded-lg border border-amber-500/20 bg-black/25 px-2.5 py-1.5">
            <span className="block text-[10px] uppercase text-amber-300/75">CA / Toque / Surp</span>
            <span className="font-semibold">
              {view.ac} / {view.touchAc} / {view.flatFootedAc}
            </span>
          </div>
          <div className="rounded-lg border border-amber-500/20 bg-black/25 px-2.5 py-1.5">
            <span className="block text-[10px] uppercase text-amber-300/75">BBA · Desl</span>
            <span className="font-semibold">
              +{view.bab} · {view.speed} pés
            </span>
          </div>
          <div className="rounded-lg border border-amber-500/20 bg-black/25 px-2.5 py-1.5">
            <span className="block text-[10px] uppercase text-amber-300/75">Resistências</span>
            <span className="font-semibold">
              Fort +{view.saves.fort} · Ref +{view.saves.ref} · Von +{view.saves.will}
            </span>
          </div>
          <div className="rounded-lg border border-amber-500/20 bg-black/25 px-2.5 py-1.5">
            <span className="block text-[10px] uppercase text-amber-300/75">Miniatura 3D</span>
            <span className="font-mono text-[11px] font-semibold text-amber-200">
              {view.miniId}
            </span>
          </div>
        </div>

        {activeBarding && (
          <div className="mt-2.5 flex flex-wrap items-center gap-2 rounded-lg border border-amber-500/25 bg-black/30 px-2.5 py-1.5 text-xs">
            <span className="font-semibold text-amber-300">Barda:</span>
            <span>
              {activeBarding.namePt} (+{activeBarding.armorBonus} CA · ACP{" "}
              {activeBarding.checkPenalty})
            </span>
            {attackPenalty < 0 && (
              <span className="rounded bg-red-950/70 px-1.5 py-0.5 text-[11px] text-red-200">
                Sem proficiência: {attackPenalty} ataques/Iniciativa
              </span>
            )}
          </div>
        )}

        <p className="mt-2.5 text-xs text-amber-100/85">
          FOR {view.abilities.str} · DES {view.abilities.dex} · CON{" "}
          {view.abilities.con} · INT {view.abilities.int} · SAB {view.abilities.wis} ·
          CAR {view.abilities.cha} · Armadura Natural +{view.naturalArmor}
        </p>

        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {view.specialAbilities.map((ab) => (
            <span
              key={ab}
              className="rounded-full border border-emerald-500/35 bg-emerald-950/50 px-2 py-0.5 text-[11px] text-emerald-200"
            >
              {ABILITY_LABELS[ab] ?? ab}
            </span>
          ))}
        </div>

        <div className="mt-2.5 text-xs">
          <span className="font-semibold text-amber-300/90">Ataques naturais: </span>
          {view.attacks.map((a) => `${a.name} (${a.damage})`).join(" · ")}
        </div>

        <div className="mt-1.5 text-xs text-amber-100/80">
          <span className="font-semibold text-amber-300/90">Truques conhecidos: </span>
          {[...view.knownTricks, ...view.bonusTricks].join(", ") || "Nenhum"}
        </div>

        {view.warningsPt.length > 0 && (
          <ul className="mt-2.5 space-y-1 rounded-lg border border-amber-500/25 bg-amber-950/30 px-2.5 py-2 text-[11px] text-amber-200/90">
            {view.warningsPt.map((warn, idx) => (
              <li key={idx}>• {warn}</li>
            ))}
          </ul>
        )}

        {view.gmPrivateNotes && (
          <p className="mt-2 rounded-lg border border-fuchsia-500/35 bg-fuchsia-950/35 px-2.5 py-1.5 text-[11px] text-fuchsia-200">
            <strong>Notas privadas do Mestre:</strong> {view.gmPrivateNotes}
          </p>
        )}
      </section>

      {!onOpenSheet && (
        <CompanionSheetDrawer
          open={drawerOpen}
          onClose={handleCloseDrawer}
          companion={view}
          initialBundle={initialEquipmentBundle}
          onRefreshBundle={onRefreshEquipmentBundle}
          onRunAction={onRunEquipmentAction}
          onCompanionUpdated={handleCompanionUpdated}
          onOwnerEconomyChanged={onOwnerEconomyChanged}
        />
      )}
    </>
  );
}
