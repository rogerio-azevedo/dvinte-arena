"use client";

export function AooPrompt({
  reactorName,
  moverName,
  leftMs,
  totalMs = 2500,
  paused = false,
  reason,
  disabled = false,
  onAttack,
  onDecline,
}: {
  reactorName: string;
  moverName: string;
  /** Quando `null` ou `undefined`, não há contagem regressiva nem recusa automática. */
  leftMs?: number | null;
  totalMs?: number;
  paused?: boolean;
  reason?: string;
  disabled?: boolean;
  onAttack: () => void;
  onDecline: () => void;
}) {
  const hasTimer = typeof leftMs === "number" && Number.isFinite(leftMs);
  const denom = Math.max(1, totalMs);
  const progress = hasTimer ? Math.max(0, Math.min(1, leftMs / denom)) : 1;
  const radius = 18;
  const circ = 2 * Math.PI * radius;

  return (
    <div
      role="dialog"
      aria-label="Ataque de oportunidade disponível"
      data-testid="aoo-prompt"
      className="absolute phone:fixed left-1/2 top-1/2 z-50 w-[min(360px,calc(100%-32px))] -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-[#c45c26] bg-[#1a120e]/92 p-4 shadow-2xl backdrop-blur-md"
    >
      <div className="flex items-center gap-3">
        {hasTimer && (
          <svg width="48" height="48" viewBox="0 0 48 48" className="shrink-0 -rotate-90">
            <circle cx="24" cy="24" r={radius} fill="none" stroke="#3a2a1c" strokeWidth="4" />
            <circle
              cx="24"
              cy="24"
              r={radius}
              fill="none"
              stroke={paused ? "#d4a054" : "#c45c26"}
              strokeWidth="4"
              strokeDasharray={circ}
              strokeDashoffset={circ * (1 - progress)}
            />
          </svg>
        )}
        <div className="min-w-0">
          <p className="text-sm font-medium text-[#f0c36a]">
            {reactorName} pode atacar {moverName}.
          </p>
          {reason && <p className="mt-0.5 text-[11px] text-[#cbb699]">{reason}</p>}
          <p className="mt-0.5 text-xs text-[#b9a48a]">
            {hasTimer
              ? paused
                ? `Timer pausado (${(leftMs / 1000).toFixed(1)}s restantes)`
                : `Janela: ${(leftMs / 1000).toFixed(1)}s`
              : "Sem recusa automática · aguarda sua decisão"}
          </p>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          disabled={disabled || paused}
          className="rounded-lg bg-[#c45c26] px-3 py-1.5 text-sm font-medium text-white hover:bg-[#d9692f] disabled:opacity-50 phone:h-14 phone:flex-1"
          onClick={onAttack}
        >
          Ataque de oportunidade
        </button>
        <button
          type="button"
          disabled={disabled || paused}
          className="rounded-lg bg-[#3a2a1c] px-3 py-1.5 text-sm text-[#f3e6d0] hover:bg-[#4b3624] disabled:opacity-50 phone:h-14 phone:flex-1"
          onClick={onDecline}
        >
          Deixar passar
        </button>
      </div>
    </div>
  );
}
