import { z } from "zod";
import { SUPPORTED_DICE, visualSides, type DieSides } from "./polyhedra";

export const DIE_PATTERNS = [
  "solid",
  "marble",
  "galaxy",
  "speckled",
  "crackle",
  "scales",
  "runes",
] as const;

export type DiePattern = (typeof DIE_PATTERNS)[number];

export const DIE_FINISHES = ["matte", "gloss", "metallic"] as const;

export type DieFinish = (typeof DIE_FINISHES)[number];

export interface DieAppearance {
  /** Cor principal do corpo do dado (#rrggbb). */
  diceColor: string;
  /** Cor dos números (#rrggbb). */
  labelColor: string;
  /** Estampa procedural desenhada na superfície do dado. */
  pattern: DiePattern;
  /** Cor secundária usada pela estampa (#rrggbb). */
  patternColor: string;
  /** Acabamento do material 3D (fosco, resina polida ou metálico). */
  finish: DieFinish;
}

export interface DiceCustomization {
  /** Estilo base aplicado a todos os dados do conjunto. */
  all: DieAppearance;
  /** Sobrescritas opcionais por dado (d4, d6, d8, d10, d12, d20). */
  bySides?: Partial<Record<DieSides, DieAppearance>>;
}

export interface DicePreset {
  id: string;
  name: string;
  subtitle: string;
  customization: DiceCustomization;
}

export const DIE_PATTERN_META: Record<
  DiePattern,
  { label: string; description: string }
> = {
  solid: { label: "Liso", description: "Superfície clássica" },
  marble: { label: "Mármore", description: "Veios suaves" },
  galaxy: { label: "Galáxia", description: "Nebulosa e estrelas" },
  speckled: { label: "Granito", description: "Pedra salpicada" },
  crackle: { label: "Magma", description: "Fissuras de brasa" },
  scales: { label: "Escamas", description: "Pele de dragão" },
  runes: { label: "Runas", description: "Moldura arcana" },
};

export const DIE_FINISH_META: Record<
  DieFinish,
  { label: string; roughness: number; metalness: number }
> = {
  matte: { label: "Fosco", roughness: 0.72, metalness: 0.02 },
  gloss: { label: "Resina", roughness: 0.22, metalness: 0.08 },
  metallic: { label: "Metálico", roughness: 0.26, metalness: 0.32 },
};

export const DEFAULT_DIE_APPEARANCE: DieAppearance = {
  diceColor: "#f4efe4",
  labelColor: "#1a120e",
  pattern: "solid",
  patternColor: "#d9ccb4",
  finish: "matte",
};

export const DICE_PRESETS: readonly DicePreset[] = [
  {
    id: "ivory-classic",
    name: "Marfim Clássico",
    subtitle: "Osso fosco",
    customization: {
      all: {
        diceColor: "#f4efe4",
        labelColor: "#1a120e",
        pattern: "solid",
        patternColor: "#d9ccb4",
        finish: "matte",
      },
    },
  },
  {
    id: "obsidian-magma",
    name: "Obsidiana & Magma",
    subtitle: "Fissuras de brasa",
    customization: {
      all: {
        diceColor: "#17131a",
        labelColor: "#ffe099",
        pattern: "crackle",
        patternColor: "#ff5a1f",
        finish: "gloss",
      },
    },
  },
  {
    id: "royal-marble",
    name: "Mármore Real",
    subtitle: "Veios dourados",
    customization: {
      all: {
        diceColor: "#f0eadc",
        labelColor: "#24170d",
        pattern: "marble",
        patternColor: "#b8955c",
        finish: "gloss",
      },
    },
  },
  {
    id: "astral-galaxy",
    name: "Nebulosa Astral",
    subtitle: "Céu estrelado",
    customization: {
      all: {
        diceColor: "#121736",
        labelColor: "#f7e3a1",
        pattern: "galaxy",
        patternColor: "#8b5cf6",
        finish: "gloss",
      },
    },
  },
  {
    id: "dragon-scales",
    name: "Escama Rubra",
    subtitle: "Dragão metálico",
    customization: {
      all: {
        diceColor: "#6d141c",
        labelColor: "#fae09e",
        pattern: "scales",
        patternColor: "#c93b2b",
        finish: "metallic",
      },
    },
  },
  {
    id: "elven-runes",
    name: "Runas Élficas",
    subtitle: "Esmeralda & glifos",
    customization: {
      all: {
        diceColor: "#133b2b",
        labelColor: "#ecfdf5",
        pattern: "runes",
        patternColor: "#6ee7b7",
        finish: "gloss",
      },
    },
  },
  {
    id: "dwarf-granite",
    name: "Granito Anão",
    subtitle: "Pedra fosca",
    customization: {
      all: {
        diceColor: "#4f4842",
        labelColor: "#f8ebd2",
        pattern: "speckled",
        patternColor: "#c7b293",
        finish: "matte",
      },
    },
  },
  {
    id: "forged-steel",
    name: "Aço Forjado",
    subtitle: "Metal rúnico & ouro",
    customization: {
      all: {
        diceColor: "#4b5568",
        labelColor: "#f7cd6d",
        pattern: "runes",
        patternColor: "#9eb0cc",
        finish: "metallic",
      },
    },
  },
  {
    id: "arcane-sapphire",
    name: "Safira Arcana",
    subtitle: "Mármore azul celeste",
    customization: {
      all: {
        diceColor: "#15326c",
        labelColor: "#e6f4ff",
        pattern: "marble",
        patternColor: "#38bdf8",
        finish: "gloss",
      },
    },
  },
  {
    id: "adventurer-kit",
    name: "Kit Aventureiro",
    subtitle: "1 cor por dado",
    customization: {
      all: {
        diceColor: "#f4efe4",
        labelColor: "#1a120e",
        pattern: "solid",
        patternColor: "#d9ccb4",
        finish: "matte",
      },
      bySides: {
        4: {
          diceColor: "#144734",
          labelColor: "#e6fff3",
          pattern: "runes",
          patternColor: "#5eead4",
          finish: "gloss",
        },
        6: {
          diceColor: "#751a1d",
          labelColor: "#fdf2dc",
          pattern: "scales",
          patternColor: "#cf4032",
          finish: "gloss",
        },
        8: {
          diceColor: "#183b7a",
          labelColor: "#e6f4ff",
          pattern: "marble",
          patternColor: "#60a5fa",
          finish: "gloss",
        },
        10: {
          diceColor: "#3d1a5e",
          labelColor: "#f5d8ff",
          pattern: "galaxy",
          patternColor: "#c084fc",
          finish: "gloss",
        },
        12: {
          diceColor: "#6b4823",
          labelColor: "#fff1d0",
          pattern: "speckled",
          patternColor: "#d9a962",
          finish: "metallic",
        },
        20: {
          diceColor: "#17131a",
          labelColor: "#ffe099",
          pattern: "crackle",
          patternColor: "#ff6b2b",
          finish: "metallic",
        },
      },
    },
  },
];

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export function normalizeHexColor(value: unknown, fallback: string): string {
  if (typeof value !== "string") return fallback;
  const trimmed = value.trim();
  if (!HEX_COLOR_RE.test(trimmed)) return fallback;
  return trimmed.toLowerCase();
}

export function isValidHexColor(value: unknown): value is string {
  return typeof value === "string" && HEX_COLOR_RE.test(value.trim());
}

const hexColorSchema = z
  .string()
  .trim()
  .regex(HEX_COLOR_RE, "Use uma cor hexadecimal no formato #rrggbb.")
  .transform((value) => value.toLowerCase());

export const dieAppearanceSchema = z.object({
  diceColor: hexColorSchema,
  labelColor: hexColorSchema,
  pattern: z.enum(DIE_PATTERNS).default("solid"),
  patternColor: hexColorSchema.optional(),
  finish: z.enum(DIE_FINISHES).default("matte"),
}).transform((raw): DieAppearance => ({
  diceColor: raw.diceColor,
  labelColor: raw.labelColor,
  pattern: raw.pattern,
  patternColor: raw.patternColor ?? derivePatternColor(raw.diceColor),
  finish: raw.finish,
}));

export const diceCustomizationSchema = z
  .object({
    all: dieAppearanceSchema,
    bySides: z
      .object({
        "4": dieAppearanceSchema.optional(),
        "6": dieAppearanceSchema.optional(),
        "8": dieAppearanceSchema.optional(),
        "10": dieAppearanceSchema.optional(),
        "12": dieAppearanceSchema.optional(),
        "20": dieAppearanceSchema.optional(),
      })
      .optional(),
  })
  .transform((raw): DiceCustomization => {
    const bySides: Partial<Record<DieSides, DieAppearance>> = {};
    if (raw.bySides) {
      for (const sides of SUPPORTED_DICE) {
        const entry = raw.bySides[String(sides) as `${DieSides}`];
        if (entry && !appearancesEqual(entry, raw.all)) {
          bySides[sides] = entry;
        }
      }
    }
    return Object.keys(bySides).length > 0
      ? { all: raw.all, bySides }
      : { all: raw.all };
  });

export function sanitizeDiceCustomization(raw: unknown): DiceCustomization | null {
  if (raw === null || raw === undefined) return null;
  const parsed = diceCustomizationSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export function appearancesEqual(a: DieAppearance, b: DieAppearance): boolean {
  return (
    a.diceColor.toLowerCase() === b.diceColor.toLowerCase() &&
    a.labelColor.toLowerCase() === b.labelColor.toLowerCase() &&
    a.pattern === b.pattern &&
    a.patternColor.toLowerCase() === b.patternColor.toLowerCase() &&
    a.finish === b.finish
  );
}

export function resolveDieAppearance(
  customization: DiceCustomization | null | undefined,
  sides: number,
): DieAppearance | null {
  if (!customization) return null;
  const kind = visualSides(sides);
  return customization.bySides?.[kind] ?? customization.all;
}

export function dieAppearanceSignature(appearance: DieAppearance | null | undefined): string {
  if (!appearance) return "default";
  return `${appearance.diceColor}|${appearance.labelColor}|${appearance.pattern}|${appearance.patternColor}|${appearance.finish}`;
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = normalizeHexColor(hex, "#000000").slice(1);
  return {
    r: Number.parseInt(clean.slice(0, 2), 16),
    g: Number.parseInt(clean.slice(2, 4), 16),
    b: Number.parseInt(clean.slice(4, 6), 16),
  };
}

export function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    "#" +
    [clamp(r), clamp(g), clamp(b)]
      .map((c) => c.toString(16).padStart(2, "0"))
      .join("")
  );
}

export function mixHex(hexA: string, hexB: string, ratio: number): string {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  const t = Math.max(0, Math.min(1, ratio));
  return rgbToHex(
    a.r + (b.r - a.r) * t,
    a.g + (b.g - a.g) * t,
    a.b + (b.b - a.b) * t,
  );
}

export function derivePatternColor(diceColor: string): string {
  const lum = relativeLuminance(diceColor);
  return lum < 0.25 ? mixHex(diceColor, "#ffffff", 0.35) : mixHex(diceColor, "#000000", 0.28);
}

export function relativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  const linear = [r, g, b].map((channel) => {
    const s = channel / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * linear[0]! + 0.7152 * linear[1]! + 0.0722 * linear[2]!;
}

/** Contraste WCAG entre duas cores hex (1.0 a 21.0). */
export function contrastRatio(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const bright = Math.max(l1, l2);
  const dark = Math.min(l1, l2);
  return (bright + 0.05) / (dark + 0.05);
}

export const LOW_CONTRAST_THRESHOLD = 3.0;

export function hasLowContrast(diceColor: string, labelColor: string): boolean {
  return contrastRatio(diceColor, labelColor) < LOW_CONTRAST_THRESHOLD;
}

export function suggestedLabelColor(diceColor: string): string {
  const lightCandidate = "#f8f3e8";
  const darkCandidate = "#18110c";
  return contrastRatio(diceColor, lightCandidate) >= contrastRatio(diceColor, darkCandidate)
    ? lightCandidate
    : darkCandidate;
}

export function countCustomOverrides(customization: DiceCustomization | null | undefined): number {
  if (!customization?.bySides) return 0;
  return SUPPORTED_DICE.filter((sides) => {
    const override = customization.bySides?.[sides];
    return override && !appearancesEqual(override, customization.all);
  }).length;
}
