"use client";

import { useState } from "react";

export interface CombatGrimoireNoticeBannerProps {
  notices: readonly string[];
  /** Escopo do combate atual para reexibir o aviso se a revisão/texto ou o encontro mudar. */
  scopeKey?: string | null;
}

/**
 * Aviso informativo não-bloqueante de preparo pendente na ficha global durante combate ativo.
 * Renderiza dentro do stack único de HUD da arena (sem overlay fixed/absolute) e permite ocultar
 * localmente sem alterar revisão, sincronização ou salvamento.
 */
export function CombatGrimoireNoticeBanner({
  notices,
  scopeKey,
}: CombatGrimoireNoticeBannerProps) {
  const uniqueNotices = Array.from(
    new Set(notices.map((notice) => notice.trim()).filter(Boolean)),
  );
  const [dismissedKey, setDismissedKey] = useState<string | null>(null);

  if (uniqueNotices.length === 0) return null;

  const noticeKey = `${scopeKey ?? ""}::${uniqueNotices.join("\n")}`;
  if (dismissedKey === noticeKey) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="combat-grimoire-notice"
      className="pointer-events-auto flex w-fit max-w-full min-w-0 items-start gap-2 rounded-xl border border-sky-500/45 bg-[#121922]/95 px-3 py-1.5 text-left text-[11px] leading-snug text-sky-100 shadow-lg backdrop-blur-sm sm:max-w-[min(100%,36rem)] sm:px-3.5 sm:text-xs sm:leading-5"
    >
      <div className="max-h-20 min-w-0 flex-1 space-y-1 overflow-y-auto break-words sm:max-h-24">
        {uniqueNotices.map((notice, index) => (
          <p key={`${index}:${notice}`} className="m-0">
            <span aria-hidden="true">📖 </span>
            {notice}
          </p>
        ))}
      </div>
      <button
        type="button"
        onClick={() => setDismissedKey(noticeKey)}
        aria-label="Ocultar aviso de preparação"
        title="Ocultar aviso neste combate (não altera preparo, revisão ou salvamento)"
        className="shrink-0 rounded-full border border-sky-400/35 bg-sky-950/70 px-1.5 py-0.5 text-xs leading-none text-sky-100 transition hover:border-sky-300/70 hover:bg-sky-900/85 focus-visible:outline-2 focus-visible:outline-sky-300"
      >
        ×
      </button>
    </div>
  );
}
