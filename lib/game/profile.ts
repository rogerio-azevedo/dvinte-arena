import { isGalleryPortraitId } from "@/lib/data/portraits";
import {
  sanitizePhysicalProfile,
  sanitizePortraitCrop,
  validatePhysicalProfile,
  validatePortrait,
} from "@/lib/rules/physical";
import type {
  CharacterBuild,
  CharacterPhysicalProfile,
  CharacterPortrait,
} from "@/lib/rules/types";

export interface ProfileUpdateInput {
  name?: string;
  profile?: CharacterPhysicalProfile | null;
  portrait?: CharacterPortrait | null;
}

export function applyProfileUpdate(
  build: CharacterBuild,
  input: ProfileUpdateInput,
): { ok: true; build: CharacterBuild } | { ok: false; error: string } {
  let nextName = build.name;
  if (input.name !== undefined) {
    const trimmed = input.name.trim().slice(0, 80);
    if (!trimmed) {
      return { ok: false, error: "Dê um nome ao personagem." };
    }
    nextName = trimmed;
  }

  let nextProfile = build.profile;
  if (input.profile === null) {
    nextProfile = undefined;
  } else if (input.profile !== undefined) {
    const sanitized = sanitizePhysicalProfile(input.profile);
    const err = validatePhysicalProfile(sanitized);
    if (err) return { ok: false, error: err };
    nextProfile = sanitized;
  }

  let nextPortrait = build.portrait;
  if (input.portrait === null) {
    nextPortrait = undefined;
  } else if (input.portrait !== undefined) {
    const normalized: CharacterPortrait = {
      ...input.portrait,
      ...(input.portrait.crop ? { crop: sanitizePortraitCrop(input.portrait.crop) } : {}),
    };
    const err = validatePortrait(normalized, isGalleryPortraitId);
    if (err) return { ok: false, error: err };
    nextPortrait = normalized;
  }

  return {
    ok: true,
    build: {
      ...build,
      name: nextName,
      profile: nextProfile,
      portrait: nextPortrait,
    },
  };
}
