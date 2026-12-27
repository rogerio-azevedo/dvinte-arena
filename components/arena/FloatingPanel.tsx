"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";

interface PanelPersist {
  open: boolean;
  x: number;
  y: number;
  w?: number;
  h?: number;
}

export interface FloatingPanelResizeSpec {
  defaultW: number;
  defaultH: number;
  minW: number;
  maxW: number;
  minH: number;
  maxH: number;
}

function clampSize(value: number, min: number, max: number, viewportMax: number): number {
  const effectiveMax = Math.max(min, Math.min(max, viewportMax));
  return Math.max(min, Math.min(Math.round(value), effectiveMax));
}

function loadPanel(
  id: string,
  fallback: PanelPersist,
  resizable?: FloatingPanelResizeSpec,
): PanelPersist {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(`dvinte:panel:${id}`);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<PanelPersist>;
    const maxViewportW = Math.max(240, window.innerWidth - 16);
    const maxViewportH = Math.max(160, window.innerHeight - 32);
    return {
      open: typeof parsed.open === "boolean" ? parsed.open : fallback.open,
      x: typeof parsed.x === "number" ? parsed.x : fallback.x,
      y: typeof parsed.y === "number" ? parsed.y : fallback.y,
      ...(resizable
        ? {
            w: clampSize(
              typeof parsed.w === "number" ? parsed.w : resizable.defaultW,
              resizable.minW,
              resizable.maxW,
              maxViewportW,
            ),
            h: clampSize(
              typeof parsed.h === "number" ? parsed.h : resizable.defaultH,
              resizable.minH,
              resizable.maxH,
              maxViewportH,
            ),
          }
        : {}),
    };
  } catch {
    return fallback;
  }
}

function savePanel(id: string, value: PanelPersist) {
  window.localStorage.setItem(`dvinte:panel:${id}`, JSON.stringify(value));
}

function initialPanel(
  id: string,
  defaultOpen: boolean,
  defaultX: number,
  defaultY: number,
  resizable?: FloatingPanelResizeSpec,
): PanelPersist {
  const base: PanelPersist = {
    open: defaultOpen,
    x: defaultX,
    y: defaultY,
    ...(resizable ? { w: resizable.defaultW, h: resizable.defaultH } : {}),
  };
  if (typeof window === "undefined") return base;
  const mobile = window.innerWidth < 768;
  return loadPanel(id, { ...base, open: mobile ? false : defaultOpen }, resizable);
}

export function FloatingPanel({
  id,
  title,
  defaultOpen = true,
  defaultX = 16,
  defaultY = 16,
  bottomOffset = 176,
  resizable,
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
  /** Quando definido, ativa largura/altura controlada com alça de redimensionamento persistida. */
  resizable?: FloatingPanelResizeSpec;
  collapsed?: ReactNode;
  className?: string;
  children: ReactNode;
  onRect?: (rect: { x: number; y: number; w: number; h: number } | null) => void;
}) {
  const contentId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ dx: number; dy: number } | null>(null);
  const resizing = useRef<{ startX: number; startY: number; startW: number; startH: number } | null>(
    null,
  );
  const [panel, setPanel] = useState(() =>
    initialPanel(id, defaultOpen, defaultX, defaultY, resizable),
  );
  const { open, x, y, w, h } = panel;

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
  }, [onRect, open, x, y, w, h]);

  const clamp = (nextX: number, nextY: number) => {
    const node = panelRef.current;
    const parent = node?.offsetParent as HTMLElement | null;
    if (!node || !parent) return { x: nextX, y: nextY };
    return {
      x: Math.max(8, Math.min(nextX, Math.max(8, parent.clientWidth - node.offsetWidth - 8))),
      y: Math.max(8, Math.min(nextY, Math.max(8, parent.clientHeight - node.offsetHeight - 8))),
    };
  };

  const activeW = resizable ? (w ?? resizable.defaultW) : undefined;
  const activeH = resizable ? (h ?? resizable.defaultH) : undefined;
  const rightAnchorWidth = open ? (activeW ?? 220) + 16 : 120;
  const left = `min(${x}px, calc(100% - ${rightAnchorWidth}px))`;
  const top =
    y >= 9000
      ? `calc(100% - ${open ? bottomOffset : 56}px)`
      : `min(${y}px, calc(100% - 56px))`;

  const isCustomSize = Boolean(
    resizable && (activeW !== resizable.defaultW || activeH !== resizable.defaultH),
  );

  const resetSize = () => {
    if (!resizable) return;
    setPanel((current) => ({
      ...current,
      w: resizable.defaultW,
      h: resizable.defaultH,
    }));
  };

  return (
    <div
      ref={panelRef}
      className={`pointer-events-auto absolute z-40 select-none ${className}`}
      style={{
        left,
        top,
        ...(open && activeW ? { width: `${activeW}px`, maxWidth: "calc(100% - 16px)" } : {}),
      }}
    >
      <div
        className="relative flex flex-col overflow-hidden rounded-2xl border border-[#d4a054]/20 bg-[#1a120e]/70 shadow-2xl backdrop-blur-md transition-[opacity,border-color] duration-200"
        style={
          open && activeH
            ? { height: `${activeH}px`, maxHeight: "calc(100vh - 112px)" }
            : undefined
        }
      >
        <div
          className="flex shrink-0 cursor-move items-center justify-between gap-2 px-3 py-2"
          onPointerDown={(event) => {
            if ((event.target as HTMLElement).closest("button")) return;
            const node = panelRef.current;
            const fallbackX =
              x >= 9000
                ? Math.max(
                    8,
                    (typeof window !== "undefined" ? window.innerWidth : 1024) -
                      (activeW ?? 240) -
                      16,
                  )
                : x;
            const fallbackY =
              y >= 9000
                ? Math.max(
                    8,
                    (typeof window !== "undefined" ? window.innerHeight : 800) - bottomOffset,
                  )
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
          <div className="flex items-center gap-1">
            {open && isCustomSize && (
              <button
                type="button"
                className="rounded-full bg-[#3a2a1c] px-1.5 py-0.5 text-[10px] text-[#d4a054] hover:text-[#f3e6d0]"
                onClick={resetSize}
                title="Restaurar tamanho padrão"
                aria-label="Restaurar tamanho padrão"
              >
                ↺
              </button>
            )}
            <button
              type="button"
              className="rounded-full bg-[#3a2a1c] px-2 py-0.5 text-xs text-[#f3e6d0]"
              onClick={() => setPanel((current) => ({ ...current, open: !current.open }))}
              aria-label={open ? "Recolher" : "Expandir"}
              aria-expanded={open}
              aria-controls={open ? contentId : undefined}
              title={`${open ? "Recolher" : "Expandir"} ${title}`}
            >
              {open ? "–" : "+"}
            </button>
          </div>
        </div>
        {open && (
          <div
            id={contentId}
            className={`panel-fade px-3 pb-3 ${resizable ? "flex min-h-0 flex-1 flex-col overflow-hidden" : ""}`}
          >
            {children}
          </div>
        )}
        {open && resizable && (
          <div
            role="separator"
            aria-label="Redimensionar painel"
            title="Arraste ou use as setas para redimensionar · Duplo clique ou Home para restaurar"
            tabIndex={0}
            className="absolute bottom-0 right-0 z-10 flex h-5 w-5 cursor-nwse-resize touch-none items-end justify-end p-1 text-[#d4a054]/80 hover:text-[#f0c36a] focus-visible:outline-2 focus-visible:outline-[#f0c36a]"
            onKeyDown={(event) => {
              if (event.key === "Home") {
                event.preventDefault();
                resetSize();
                return;
              }
              if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
              event.preventDefault();
              event.stopPropagation();
              const parent = panelRef.current?.offsetParent as HTMLElement | null;
              const maxW = parent ? parent.clientWidth - 16 : window.innerWidth - 16;
              const maxH = parent ? parent.clientHeight - 32 : window.innerHeight - 32;
              const step = event.shiftKey ? 40 : 16;
              setPanel((current) => ({
                ...current,
                w: clampSize((current.w ?? resizable.defaultW) + (event.key === "ArrowRight" ? step : event.key === "ArrowLeft" ? -step : 0), resizable.minW, resizable.maxW, maxW),
                h: clampSize((current.h ?? resizable.defaultH) + (event.key === "ArrowDown" ? step : event.key === "ArrowUp" ? -step : 0), resizable.minH, resizable.maxH, maxH),
              }));
            }}
            onDoubleClick={resetSize}
            onPointerDown={(event) => {
              event.stopPropagation();
              const node = panelRef.current;
              const startW = node?.offsetWidth || activeW || resizable.defaultW;
              const startH = node?.offsetHeight || activeH || resizable.defaultH;
              resizing.current = {
                startX: event.clientX,
                startY: event.clientY,
                startW,
                startH,
              };
              try {
                event.currentTarget.setPointerCapture(event.pointerId);
              } catch {
                // Synthetic events and already-released pointers cannot be captured.
              }
            }}
            onPointerMove={(event) => {
              if (!resizing.current) return;
              event.stopPropagation();
              const parent = panelRef.current?.offsetParent as HTMLElement | null;
              const maxViewportW = parent
                ? Math.max(resizable.minW, parent.clientWidth - 16)
                : typeof window !== "undefined"
                  ? Math.max(resizable.minW, window.innerWidth - 16)
                  : resizable.maxW;
              const maxViewportH = parent
                ? Math.max(resizable.minH, parent.clientHeight - 32)
                : typeof window !== "undefined"
                  ? Math.max(resizable.minH, window.innerHeight - 32)
                  : resizable.maxH;
              const nextW = clampSize(
                resizing.current.startW + (event.clientX - resizing.current.startX),
                resizable.minW,
                resizable.maxW,
                maxViewportW,
              );
              const nextH = clampSize(
                resizing.current.startH + (event.clientY - resizing.current.startY),
                resizable.minH,
                resizable.maxH,
                maxViewportH,
              );
              setPanel((current) => ({ ...current, w: nextW, h: nextH }));
            }}
            onPointerUp={(event) => {
              resizing.current = null;
              if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
                event.currentTarget.releasePointerCapture(event.pointerId);
              }
            }}
            onPointerCancel={() => {
              resizing.current = null;
            }}
            onLostPointerCapture={() => {
              resizing.current = null;
            }}
          >
            <svg viewBox="0 0 10 10" className="h-2.5 w-2.5" aria-hidden="true">
              <path
                d="M9 1L1 9M9 5L5 9"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            </svg>
          </div>
        )}
      </div>
    </div>
  );
}
