"use client";

import type { ProjectedCompanionView } from "@/lib/server/companions/store";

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
}

export function CompanionPanel({ companion }: CompanionPanelProps) {
  return (
    <section
      aria-label={`Companheiro animal: ${companion.name}`}
      className="rounded-2xl border border-amber-500/35 bg-[#1b1510]/90 p-4 text-sm text-[#f4e4ce] shadow-lg"
    >
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-500/20 pb-2.5">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-amber-300/90">
            Companheiro Animal · Combatente Independente
          </p>
          <h3 className="text-base font-bold text-[#fff1db]">
            {companion.name}{" "}
            <span className="text-xs font-normal text-amber-200/80">
              ({companion.speciesLabelPt} · {companion.totalHd} DV · Druida efetivo{" "}
              {companion.effectiveDruidLevel})
            </span>
          </h3>
        </div>
        <span
          className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
            companion.status === "dead"
              ? "border border-red-500/50 bg-red-950/70 text-red-200"
              : "border border-emerald-500/45 bg-emerald-950/60 text-emerald-200"
          }`}
        >
          {companion.status === "dead"
            ? "Morto (sem reposição grátis)"
            : `PV ${companion.currentHp}/${companion.maxHp}`}
        </span>
      </header>

      <div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
        <div className="rounded-lg border border-amber-500/20 bg-black/25 px-2.5 py-1.5">
          <span className="block text-[10px] uppercase text-amber-300/75">CA / Toque / Surp</span>
          <span className="font-semibold">
            {companion.ac} / {companion.touchAc} / {companion.flatFootedAc}
          </span>
        </div>
        <div className="rounded-lg border border-amber-500/20 bg-black/25 px-2.5 py-1.5">
          <span className="block text-[10px] uppercase text-amber-300/75">BBA · Desl</span>
          <span className="font-semibold">
            +{companion.bab} · {companion.speed} pés
          </span>
        </div>
        <div className="rounded-lg border border-amber-500/20 bg-black/25 px-2.5 py-1.5">
          <span className="block text-[10px] uppercase text-amber-300/75">Resistências</span>
          <span className="font-semibold">
            Fort +{companion.saves.fort} · Ref +{companion.saves.ref} · Von +{companion.saves.will}
          </span>
        </div>
        <div className="rounded-lg border border-amber-500/20 bg-black/25 px-2.5 py-1.5">
          <span className="block text-[10px] uppercase text-amber-300/75">Miniatura 3D</span>
          <span className="font-mono text-[11px] font-semibold text-amber-200">
            {companion.miniId}
          </span>
        </div>
      </div>

      <p className="mt-2.5 text-xs text-amber-100/85">
        FOR {companion.abilities.str} · DES {companion.abilities.dex} · CON{" "}
        {companion.abilities.con} · INT {companion.abilities.int} · SAB {companion.abilities.wis} ·
        CAR {companion.abilities.cha} · Armadura Natural +{companion.naturalArmor}
      </p>

      <div className="mt-2.5 flex flex-wrap gap-1.5">
        {companion.specialAbilities.map((ab) => (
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
        {companion.attacks.map((a) => `${a.name} (${a.damage})`).join(" · ")}
      </div>

      <div className="mt-1.5 text-xs text-amber-100/80">
        <span className="font-semibold text-amber-300/90">Truques conhecidos: </span>
        {[...companion.knownTricks, ...companion.bonusTricks].join(", ") || "Nenhum"}
      </div>

      {companion.warningsPt.length > 0 && (
        <ul className="mt-2.5 space-y-1 rounded-lg border border-amber-500/25 bg-amber-950/30 px-2.5 py-2 text-[11px] text-amber-200/90">
          {companion.warningsPt.map((warn, idx) => (
            <li key={idx}>• {warn}</li>
          ))}
        </ul>
      )}

      {companion.gmPrivateNotes && (
        <p className="mt-2 rounded-lg border border-fuchsia-500/35 bg-fuchsia-950/35 px-2.5 py-1.5 text-[11px] text-fuchsia-200">
          <strong>Notas privadas do Mestre:</strong> {companion.gmPrivateNotes}
        </p>
      )}
    </section>
  );
}
