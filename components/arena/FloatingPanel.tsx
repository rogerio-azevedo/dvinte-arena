"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

interface PanelPersist {
  open: boolean;
  x: number;
  y: number;
}

function loadPanel(id: string, fallback: PanelPersist): PanelPersist {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(`dvinte:panel:${id}`);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<PanelPersist>;
    return {
      open: typeof parsed.open === "boolean" ? parsed.open : fallback.open,
      x: typeof parsed.x === "number" ? parsed.x : fallback.x,
      y: typeof parsed.y === "number" ? parsed.y : fallback.y,
    };
  } catch {
    return fallback;
  }
}

function savePanel(id: string, value: PanelPersist) {
  window.localStorage.setItem(`dvinte:panel:${id}`, JSON.stringify(value));
}

function initialPanel(id: string, defaultOpen: boolean, defaultX: number, defaultY: number): PanelPersist {
  if (typeof window === "undefined") return { open: defaultOpen, x: defaultX, y: defaultY };
  const mobile = window.innerWidth < 768;
  return loadPanel(id, { open: mobile ? false : defaultOpen, x: defaultX, y: defaultY });
}

export function FloatingPanel({
  id,
  title,
  defaultOpen = true,
  defaultX = 16,
  defaultY = 16,
  bottomOffset = 176,
  collapsed,
  className = "",
  children,
  onRect,
}: {
  id: string;
  title: string;
  defaultOpen?: boolean;
  defaultX?: number;
  defaultY?: number;
  /** Distância do rodapé quando defaultY usa ancoragem inferior (>= 9000) e o painel está aberto. */
  bottomOffset?: number;
  collapsed?: ReactNode;
  className?: string;
  children: ReactNode;
  onRect?: (rect: { x: number; y: number; w: number; h: number } | null) => void;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ dx: number; dy: number } | null>(null);
  const [panel, setPanel] = useState(() => initialPanel(id, defaultOpen, defaultX, defaultY));
  const { open, x, y } = panel;

  useEffect(() => {
    savePanel(id, panel);
  }, [id, panel]);

  useEffect(() => {
    const node = panelRef.current;
    if (!node || !onRect) return;
    const report = () => {
      const parent = node.offsetParent as HTMLElement | null;
      const box = node.getBoundingClientRect();
      const origin = parent?.getBoundingClientRect();
      onRect({
        x: box.left - (origin?.left ?? 0),
        y: box.top - (origin?.top ?? 0),
        w: box.width,
        h: box.height,
      });
    };
    report();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(report);
    observer.observe(node);
    return () => observer.disconnect();
  }, [onRect, open, x, y]);

  const clamp = (nextX: number, nextY: number) => {
    const node = panelRef.current;
    const parent = node?.offsetParent as HTMLElement | null;
    if (!node || !parent) return { x: nextX, y: nextY };
    return {
      x: Math.max(8, Math.min(nextX, Math.max(8, parent.clientWidth - node.offsetWidth - 8))),
      y: Math.max(8, Math.min(nextY, Math.max(8, parent.clientHeight - node.offsetHeight - 8))),
    };
  };

  const left = `min(${x}px, calc(100% - ${open ? 220 : 120}px))`;
  const top =
    y >= 9000
      ? `calc(100% - ${open ? bottomOffset : 56}px)`
      : `min(${y}px, calc(100% - 56px))`;

  return (
    <div
      ref={panelRef}
      className={`pointer-events-auto absolute z-40 select-none ${className}`}
      style={{ left, top }}
    >
      <div className="overflow-hidden rounded-2xl border border-[#d4a054]/20 bg-[#1a120e]/70 shadow-2xl backdrop-blur-md transition-all duration-300">
        <div
          className="flex cursor-move items-center justify-between gap-2 px-3 py-2"
          onPointerDown={(event) => {
            if ((event.target as HTMLElement).closest("button")) return;
            const node = panelRef.current;
            const fallbackX =
              x >= 9000 ? Math.max(8, (typeof window !== "undefined" ? window.innerWidth : 1024) - 240) : x;
            const fallbackY =
              y >= 9000
                ? Math.max(8, (typeof window !== "undefined" ? window.innerHeight : 800) - bottomOffset)
                : y;
            const currentX = node && node.offsetParent ? node.offsetLeft : fallbackX;
            const currentY = node && node.offsetParent ? node.offsetTop : fallbackY;
            drag.current = { dx: event.clientX - currentX, dy: event.clientY - currentY };
            try {
              event.currentTarget.setPointerCapture(event.pointerId);
            } catch {
              // Synthetic events and already-released pointers cannot be captured.
            }
          }}
          onPointerMove={(event) => {
            if (!drag.current) return;
            const next = clamp(event.clientX - drag.current.dx, event.clientY - drag.current.dy);
            setPanel((current) => ({ ...current, ...next }));
          }}
          onPointerUp={(event) => {
            drag.current = null;
            if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
              event.currentTarget.releasePointerCapture(event.pointerId);
            }
          }}
          onPointerCancel={() => {
            drag.current = null;
          }}
          onLostPointerCapture={() => {
            drag.current = null;
          }}
        >
          {open ? (
            <p className="text-xs font-semibold uppercase tracking-wide text-[#d4a054]">{title}</p>
          ) : (
            collapsed ?? <p className="text-xs text-[#d4a054]">{title}</p>
          )}
          <button
            type="button"
            className="rounded-full bg-[#3a2a1c] px-2 py-0.5 text-xs text-[#f3e6d0]"
            onClick={() => setPanel((current) => ({ ...current, open: !current.open }))}
            aria-label={open ? "Recolher" : "Expandir"}
          >
            {open ? "–" : "+"}
          </button>
        </div>
        {open && <div className="panel-fade px-3 pb-3">{children}</div>}
      </div>
    </div>
  );
}
