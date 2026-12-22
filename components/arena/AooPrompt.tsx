"use client";

export function AooPrompt({
  reactorName,
  moverName,
  leftMs,
  onAttack,
  onDecline,
}: {
  reactorName: string;
  moverName: string;
  leftMs: number;
  onAttack: () => void;
  onDecline: () => void;
}) {
  const progress = Math.max(0, Math.min(1, leftMs / 2500));
  const radius = 18;
  const circ = 2 * Math.PI * radius;

  return (
    <div className="absolute phone:fixed left-1/2 top-1/2 z-50 w-[min(360px,calc(100%-32px))] -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-[#c45c26] bg-[#1a120e]/92 p-4 shadow-2xl backdrop-blur-md">
      <div className="flex items-center gap-3">
        <svg width="48" height="48" viewBox="0 0 48 48" className="-rotate-90">
          <circle cx="24" cy="24" r={radius} fill="none" stroke="#3a2a1c" strokeWidth="4" />
          <circle
            cx="24"
            cy="24"
            r={radius}
            fill="none"
            stroke="#c45c26"
            strokeWidth="4"
            strokeDasharray={circ}
            strokeDashoffset={circ * (1 - progress)}
          />
        </svg>
        <div>
          <p className="text-sm text-[#f0c36a]">
            {reactorName} pode atacar {moverName}.
          </p>
          <p className="text-xs text-[#b9a48a]">Janela: {(leftMs / 1000).toFixed(1)}s</p>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className="rounded bg-[#c45c26] px-3 py-1 text-sm text-white phone:h-14 phone:flex-1" onClick={onAttack}>
          Ataque de oportunidade
        </button>
        <button type="button" className="rounded bg-[#3a2a1c] px-3 py-1 text-sm phone:h-14 phone:flex-1" onClick={onDecline}>
          Deixar passar
        </button>
      </div>
    </div>
  );
}
