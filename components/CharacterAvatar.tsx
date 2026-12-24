"use client";

import { useState } from "react";
import { resolvePortraitSrc } from "@/lib/data/portraits";
import type { CharacterPortrait } from "@/lib/rules/types";

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ""}${parts[parts.length - 1]![0] ?? ""}`.toUpperCase();
}

export interface CharacterAvatarProps {
  name: string;
  portrait?: CharacterPortrait;
  characterId?: string;
  tokenId?: string;
  size?: "xs" | "sm" | "md" | "lg" | "xl";
  shape?: "circle" | "rounded" | "portrait";
  framed?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<CharacterAvatarProps["size"]>, string> = {
  xs: "h-8 w-8 text-[10px]",
  sm: "h-11 w-11 text-xs",
  md: "h-16 w-16 text-sm",
  lg: "h-24 w-24 text-lg",
  xl: "h-32 w-32 text-2xl",
};

const PORTRAIT_SIZE_CLASSES: Record<NonNullable<CharacterAvatarProps["size"]>, string> = {
  xs: "h-9 w-8 text-[10px]",
  sm: "h-14 w-11 text-xs",
  md: "h-20 w-16 text-sm",
  lg: "h-32 w-24 text-lg",
  xl: "h-40 w-32 text-2xl",
};

export function CharacterAvatar({
  name,
  portrait,
  characterId,
  tokenId,
  size = "md",
  shape = "rounded",
  framed = false,
  className = "",
}: CharacterAvatarProps) {
  const src = resolvePortraitSrc({ portrait, characterId, tokenId });
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const showImage = Boolean(src && failedSrc !== src);
  const crop = portrait?.crop;

  const radius =
    shape === "circle" ? "rounded-full" : shape === "portrait" ? "rounded-2xl" : "rounded-xl";
  const dims = shape === "portrait" ? PORTRAIT_SIZE_CLASSES[size] : SIZE_CLASSES[size];
  const frameStyle = framed
    ? "border-2 border-[#d4a054]/70 shadow-[0_0_20px_rgba(212,160,84,0.18)]"
    : "border border-[#3a2a1c]";

  return (
    <div
      className={`relative shrink-0 overflow-hidden bg-gradient-to-br from-[#2f2016] via-[#1c130e] to-[#120c09] ${radius} ${dims} ${frameStyle} ${className}`}
    >
      {showImage && src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt={`Retrato de ${name || "personagem"}`}
          onError={() => setFailedSrc(src)}
          className="h-full w-full object-cover"
          style={
            crop
              ? {
                  objectPosition: `${crop.x}% ${crop.y}%`,
                  transform: `scale(${crop.zoom})`,
                  transformOrigin: `${crop.x}% ${crop.y}%`,
                }
              : { objectPosition: "50% 25%" }
          }
        />
      ) : (
        <span
          aria-hidden="true"
          className="flex h-full w-full items-center justify-center font-semibold tracking-wider text-[#d4a054]"
        >
          {initialsOf(name || "?")}
        </span>
      )}
    </div>
  );
}
