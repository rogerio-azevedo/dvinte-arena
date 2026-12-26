"use client";

import { useEffect, useRef, type ReactNode } from "react";

export function BottomSheet({
  title,
  onClose,
  children,
  compact = false,
  variant = "default",
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  /** Keeps the board visible when inspecting a visual preview. */
  compact?: boolean;
  /** Taller spell picker with a fixed search/filter and an internally scrolling list. */
  variant?: "default" | "spell-picker";
}) {
  const isSpellPicker = variant === "spell-picker";
  const overlayRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!isSpellPicker || !window.visualViewport || !overlayRef.current) return;
    const viewport = window.visualViewport;
    const overlay = overlayRef.current;
    // O teclado virtual pode reduzir apenas o viewport visual móvel, não 100dvh.
    // Ajustar somente este seletor mantém busca, fechamento e lista ao alcance.
    const update = () => {
      overlay.style.height = `${viewport.height}px`;
      overlay.style.top = `${viewport.offsetTop}px`;
      overlay.style.bottom = "auto";
    };
    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    return () => {
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
      overlay.style.removeProperty("height");
      overlay.style.removeProperty("top");
      overlay.style.removeProperty("bottom");
    };
  }, [isSpellPicker]);

  return (
    <div ref={overlayRef} className={`panel-fade fixed inset-0 z-[60] flex flex-col justify-end ${compact ? "bg-black/15" : "bg-black/55"} ${isSpellPicker ? "h-dvh" : ""}`} onClick={onClose}>
      <section
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`flex flex-col rounded-t-2xl border-t border-[#d4a054]/30 bg-[#1a120e] shadow-2xl ${isSpellPicker ? "max-h-[min(86%,calc(100%-env(safe-area-inset-top)-0.5rem))] min-h-[45%] overflow-hidden" : compact ? "max-h-[42dvh]" : "max-h-[75dvh] min-h-[36dvh]"}`}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-[#d4a054]/15 py-1 pl-4 pr-2">
          <h2 className="text-sm font-semibold text-[#d4a054]">{title}</h2>
          <button type="button" className="h-11 px-3 text-sm text-[#f3e6d0]" onClick={onClose}>
            Fechar
          </button>
        </div>
        <div className={`min-h-0 flex-1 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] ${isSpellPicker ? "flex flex-col overflow-hidden" : "overflow-auto overscroll-contain"}`}>
          {children}
        </div>
      </section>
    </div>
  );
}
