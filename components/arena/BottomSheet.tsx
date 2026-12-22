"use client";

import type { ReactNode } from "react";

export function BottomSheet({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <div className="panel-fade fixed inset-0 z-[60] flex flex-col justify-end bg-black/55" onClick={onClose}>
      <section
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="flex max-h-[75dvh] min-h-[36dvh] flex-col rounded-t-2xl border-t border-[#d4a054]/30 bg-[#1a120e] shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-[#d4a054]/15 py-1 pl-4 pr-2">
          <h2 className="text-sm font-semibold text-[#d4a054]">{title}</h2>
          <button type="button" className="h-11 px-3 text-sm text-[#f3e6d0]" onClick={onClose}>
            Fechar
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-auto overscroll-contain p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          {children}
        </div>
      </section>
    </div>
  );
}
