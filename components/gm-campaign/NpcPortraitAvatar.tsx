"use client";

import { useEffect, useState } from "react";

export function getNpcInitials(name: string): string {
  const baseName = name.split(",")[0]?.trim() || name.trim();
  const parts = baseName.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ""}${parts[parts.length - 1]![0] ?? ""}`.toUpperCase();
}

interface NpcPortraitAvatarProps {
  name: string;
  thumbUrl?: string | null;
  fullUrl?: string | null;
  size?: "sm" | "md" | "lg";
  onZoom?: (target: { name: string; titleRole?: string; url: string }) => void;
  titleRole?: string;
}

const SIZE_CLASSES: Record<"sm" | "md" | "lg", string> = {
  sm: "h-10 w-10 text-xs",
  md: "h-[52px] w-[52px] text-sm",
  lg: "h-[72px] w-[72px] text-base",
};

export function NpcPortraitAvatar({
  name,
  thumbUrl,
  fullUrl,
  size = "md",
  onZoom,
  titleRole,
}: NpcPortraitAvatarProps) {
  const src = thumbUrl || fullUrl || null;
  const zoomUrl = fullUrl || thumbUrl || null;
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const canShowImage = Boolean(src && failedSrc !== src);
  const initials = getNpcInitials(name);
  const sizeClass = SIZE_CLASSES[size];

  const fallback = (
    <div
      aria-hidden="true"
      className={`${sizeClass} flex shrink-0 items-center justify-center rounded-xl border border-[#3a2a1c] bg-gradient-to-br from-[#281d15] to-[#17110d] font-semibold tracking-wide text-[#b9a48a]`}
    >
      {initials}
    </div>
  );

  if (!canShowImage || !src) {
    return fallback;
  }

  const img = (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={`Retrato de ${name}`}
      loading="lazy"
      decoding="async"
      onError={() => setFailedSrc(src)}
      className="h-full w-full object-cover object-top"
    />
  );

  if (onZoom && zoomUrl) {
    return (
      <button
        type="button"
        onClick={() => onZoom({ name, titleRole, url: zoomUrl })}
        aria-label={`Ampliar retrato de ${name}`}
        title={`Ampliar retrato de ${name}`}
        className={`group relative ${sizeClass} shrink-0 overflow-hidden rounded-xl border border-[#4a3624] bg-[#140f0c] transition hover:border-[#d4a054] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4a054]`}
      >
        {img}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 flex items-end justify-end bg-black/0 p-1 opacity-0 transition group-hover:bg-black/25 group-hover:opacity-100"
        >
          <span className="rounded bg-black/75 px-1 text-[9px] text-[#f0c36a]">⤢</span>
        </span>
      </button>
    );
  }

  return (
    <div
      className={`${sizeClass} shrink-0 overflow-hidden rounded-xl border border-[#4a3624] bg-[#140f0c]`}
    >
      {img}
    </div>
  );
}

interface NpcPortraitLightboxProps {
  target: { name: string; titleRole?: string; url: string } | null;
  onClose: () => void;
}

export function NpcPortraitLightbox({ target, onClose }: NpcPortraitLightboxProps) {
  useEffect(() => {
    if (!target) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [target, onClose]);

  if (!target) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Retrato ampliado de ${target.name}`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="relative flex max-h-[90vh] max-w-3xl flex-col overflow-hidden rounded-2xl border border-[#d4a054]/50 bg-[#18110d] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-4 border-b border-[#3a2a1c] px-4 py-3">
          <div className="min-w-0">
            <h3 className="truncate text-sm font-semibold text-[#f3e6d0]">{target.name}</h3>
            {target.titleRole && (
              <p className="truncate text-xs text-[#b9a48a]">{target.titleRole}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar retrato ampliado"
            className="rounded-lg border border-[#3a2a1c] px-2.5 py-1 text-xs text-[#b9a48a] hover:border-[#d4a054] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4a054]"
          >
            Fechar ✕
          </button>
        </div>
        <div className="flex items-center justify-center bg-[#0e0a08] p-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={target.url}
            alt={`Retrato ampliado de ${target.name}`}
            className="max-h-[76vh] max-w-full rounded-xl object-contain"
          />
        </div>
      </div>
    </div>
  );
}
