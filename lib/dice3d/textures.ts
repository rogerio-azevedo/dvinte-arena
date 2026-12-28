import * as THREE from "three";
import {
  d4FaceCornerLabels,
  dieFaceLabels,
  type DieModel,
  type DieSides,
} from "./polyhedra";
import {
  DIE_FINISH_META,
  hexToRgb,
  mixHex,
  type DieAppearance,
} from "./styles";

const TEXTURE_SIZE = 256;

export interface D4CornerPlacement {
  /** Posição no canvas em pixels (origem no canto superior esquerdo). */
  x: number;
  y: number;
  /** Rotação em radianos (horária no Canvas 2D) para o topo do dígito apontar para o vértice. */
  rotation: number;
}

/**
 * Mapeia o índice de canto `k ∈ {0, 1, 2}` de uma face do tetraedro em `D4_FACES`
 * para a posição e rotação no canvas correspondente ao UV `af + k * (2π/3)` (`af = 7π/6`).
 * - `k = 0` (210°): canto inferior esquerdo → rotação `4π/3` (-120°)
 * - `k = 1` (330°): canto inferior direito → rotação `2π/3` (+120°)
 * - `k = 2` (90°):  topo central → rotação `0`
 */
export function d4CornerPlacement(
  cornerIndex: number,
  textureSize = TEXTURE_SIZE,
): D4CornerPlacement {
  const rotations = [(Math.PI * 4) / 3, (Math.PI * 2) / 3, 0];
  const rotation = rotations[cornerIndex] ?? 0;
  const half = textureSize / 2;
  const offset = textureSize * 0.27;
  return {
    x: half + Math.sin(rotation) * offset,
    y: half - Math.cos(rotation) * offset,
    rotation,
  };
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function rgba(hex: string, alpha: number): string {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function paintMetallicSheen(
  ctx: CanvasRenderingContext2D,
  size: number,
  baseHex: string,
  rand: () => number,
) {
  const highlight = mixHex(baseHex, "#ffffff", 0.42);
  const shadow = mixHex(baseHex, "#000000", 0.18);
  const grad = ctx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, rgba(highlight, 0.28));
  grad.addColorStop(0.42, rgba(shadow, 0.06));
  grad.addColorStop(0.54, rgba(highlight, 0.34));
  grad.addColorStop(1, rgba(shadow, 0.14));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  ctx.save();
  ctx.strokeStyle = rgba(highlight, 0.12);
  ctx.lineWidth = 1;
  for (let i = 0; i < 24; i++) {
    const y = rand() * size;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y + (rand() - 0.5) * 18);
    ctx.stroke();
  }
  ctx.restore();
}

function paintSurfacePattern(
  ctx: CanvasRenderingContext2D,
  size: number,
  appearance: DieAppearance,
  kind: DieSides,
  faceIndex: number,
  isBlankChamfer: boolean,
) {
  const { diceColor, pattern, patternColor, finish } = appearance;
  const rand = mulberry32(
    hashSeed(`${kind}:${faceIndex}:${diceColor}:${pattern}:${patternColor}`),
  );

  // Base solid coat
  ctx.fillStyle = diceColor;
  ctx.fillRect(0, 0, size, size);

  if (typeof ctx.createRadialGradient !== "function") {
    return;
  }

  // Subtle sculpted edge shading on every die so flat faces feel dimensional
  const vignette = ctx.createRadialGradient(
    size * 0.5,
    size * 0.5,
    size * 0.16,
    size * 0.5,
    size * 0.5,
    size * 0.72,
  );
  vignette.addColorStop(0, rgba(mixHex(diceColor, "#ffffff", 0.14), 0.14));
  vignette.addColorStop(1, rgba(mixHex(diceColor, "#000000", 0.35), 0.22));
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, size, size);

  if (pattern === "marble") {
    // Organic cloudy swirls + mineral veins
    for (let i = 0; i < 6; i++) {
      const cx = rand() * size;
      const cy = rand() * size;
      const radius = size * (0.26 + rand() * 0.32);
      const cloud = ctx.createRadialGradient(cx, cy, 4, cx, cy, radius);
      cloud.addColorStop(0, rgba(patternColor, 0.34));
      cloud.addColorStop(0.6, rgba(patternColor, 0.12));
      cloud.addColorStop(1, rgba(patternColor, 0));
      ctx.fillStyle = cloud;
      ctx.fillRect(0, 0, size, size);
    }
    ctx.save();
    ctx.lineCap = "round";
    for (let v = 0; v < 7; v++) {
      const horizontal = rand() > 0.35;
      const startX = horizontal ? -10 : rand() * size;
      const startY = horizontal ? rand() * size : -10;
      const endX = horizontal ? size + 10 : rand() * size;
      const endY = horizontal ? rand() * size : size + 10;
      const cp1x = rand() * size;
      const cp1y = rand() * size;
      const cp2x = rand() * size;
      const cp2y = rand() * size;

      // Soft outer vein aura
      ctx.strokeStyle = rgba(patternColor, 0.22);
      ctx.lineWidth = 6 + rand() * 6;
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, endX, endY);
      ctx.stroke();

      // Crisp inner vein core
      ctx.strokeStyle = rgba(mixHex(patternColor, "#ffffff", 0.28), 0.42);
      ctx.lineWidth = 1.4 + rand() * 1.4;
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, endX, endY);
      ctx.stroke();
    }
    ctx.restore();
  } else if (pattern === "galaxy") {
    // Deep nebula wisps
    const brightAccent = mixHex(patternColor, "#ffffff", 0.45);
    const deepTint = mixHex(diceColor, patternColor, 0.45);
    for (let i = 0; i < 7; i++) {
      const cx = size * (0.1 + rand() * 0.8);
      const cy = size * (0.1 + rand() * 0.8);
      const r = size * (0.22 + rand() * 0.3);
      const neb = ctx.createRadialGradient(cx, cy, 2, cx, cy, r);
      const tint = i % 2 === 0 ? patternColor : deepTint;
      neb.addColorStop(0, rgba(tint, 0.46));
      neb.addColorStop(0.55, rgba(patternColor, 0.16));
      neb.addColorStop(1, rgba(patternColor, 0));
      ctx.fillStyle = neb;
      ctx.fillRect(0, 0, size, size);
    }
    // Starfield dust
    for (let s = 0; s < 58; s++) {
      const sx = rand() * size;
      const sy = rand() * size;
      const sr = 0.6 + rand() * 1.6;
      ctx.fillStyle = rgba(s % 3 === 0 ? brightAccent : "#ffffff", 0.45 + rand() * 0.5);
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
    }
    // Twinkling 4-point stars
    for (let k = 0; k < 4; k++) {
      const sx = size * (0.12 + rand() * 0.76);
      const sy = size * (0.12 + rand() * 0.76);
      const arm = 4 + rand() * 5;
      ctx.strokeStyle = rgba("#ffffff", 0.85);
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(sx - arm, sy);
      ctx.lineTo(sx + arm, sy);
      ctx.moveTo(sx, sy - arm);
      ctx.lineTo(sx, sy + arm);
      ctx.stroke();
    }
  } else if (pattern === "speckled") {
    const darkFleck = mixHex(diceColor, "#000000", 0.48);
    const lightFleck = mixHex(patternColor, "#ffffff", 0.3);
    for (let i = 0; i < 125; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const rx = 1.5 + rand() * 4.5;
      const ry = 1.2 + rand() * 3.8;
      const angle = rand() * Math.PI;
      const pick = rand();
      ctx.fillStyle =
        pick < 0.5
          ? rgba(patternColor, 0.55 + rand() * 0.35)
          : pick < 0.8
            ? rgba(darkFleck, 0.5 + rand() * 0.35)
            : rgba(lightFleck, 0.45 + rand() * 0.35);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  } else if (pattern === "crackle") {
    const hotCore = mixHex(patternColor, "#fff6d6", 0.52);
    const paths: Array<Array<{ x: number; y: number }>> = [];
    const branches = 5;
    for (let b = 0; b < branches; b++) {
      const edge = Math.floor(rand() * 4);
      let x = edge === 0 ? 0 : edge === 1 ? size : rand() * size;
      let y = edge === 2 ? 0 : edge === 3 ? size : rand() * size;
      let angle = Math.atan2(size * 0.5 - y, size * 0.5 - x) + (rand() - 0.5) * 0.6;
      const pts: Array<{ x: number; y: number }> = [{ x, y }];
      const steps = 6 + Math.floor(rand() * 4);
      for (let s = 0; s < steps; s++) {
        const len = 18 + rand() * 24;
        angle += (rand() - 0.5) * 0.95;
        x += Math.cos(angle) * len;
        y += Math.sin(angle) * len;
        pts.push({ x, y });
        if (s === 2 || s === 4) {
          const forkAngle = angle + (rand() > 0.5 ? 0.75 : -0.75);
          const fx = x + Math.cos(forkAngle) * (20 + rand() * 24);
          const fy = y + Math.sin(forkAngle) * (20 + rand() * 24);
          paths.push([
            { x, y },
            { x: (x + fx) / 2 + (rand() - 0.5) * 10, y: (y + fy) / 2 + (rand() - 0.5) * 10 },
            { x: fx, y: fy },
          ]);
        }
      }
      paths.push(pts);
    }

    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const pts of paths) {
      // Soft outer ember glow
      ctx.strokeStyle = rgba(patternColor, 0.34);
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(pts[0]!.x, pts[0]!.y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i]!.x, pts[i]!.y);
      ctx.stroke();

      // Mid fissure
      ctx.strokeStyle = rgba(patternColor, 0.8);
      ctx.lineWidth = 3.2;
      ctx.stroke();

      // Hot core
      ctx.strokeStyle = rgba(hotCore, 0.92);
      ctx.lineWidth = 1.3;
      ctx.stroke();
    }
    ctx.restore();
  } else if (pattern === "scales") {
    const scaleR = 22;
    const stepX = scaleR * 1.65;
    const stepY = scaleR * 0.92;
    const shade = mixHex(diceColor, "#000000", 0.34);
    const rim = mixHex(patternColor, "#ffffff", 0.22);

    ctx.save();
    for (let row = -1; row < size / stepY + 2; row++) {
      const offsetX = row % 2 === 0 ? 0 : stepX * 0.5;
      for (let col = -1; col < size / stepX + 2; col++) {
        const cx = col * stepX + offsetX;
        const cy = row * stepY;

        ctx.fillStyle = rgba(patternColor, 0.24);
        ctx.beginPath();
        ctx.arc(cx, cy, scaleR * 0.9, 0, Math.PI, false);
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = rgba(shade, 0.45);
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(cx, cy, scaleR * 0.9, 0.08 * Math.PI, 0.92 * Math.PI, false);
        ctx.stroke();

        ctx.strokeStyle = rgba(rim, 0.55);
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.arc(cx, cy, scaleR * 0.82, 0.14 * Math.PI, 0.86 * Math.PI, false);
        ctx.stroke();
      }
    }
    ctx.restore();
  } else if (pattern === "runes") {
    ctx.save();
    const half = size / 2;
    if (isBlankChamfer) {
      // Subtle engraved border lines along chamfer strips
      ctx.strokeStyle = rgba(patternColor, 0.25);
      ctx.lineWidth = 2;
      ctx.strokeRect(10, 10, size - 20, size - 20);
    } else if (kind === 4) {
      // D4 puts numbers near corners, so place an arcane compass emblem cleanly in the center
      ctx.strokeStyle = rgba(patternColor, 0.58);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(half, half, size * 0.11, 0, Math.PI * 2);
      ctx.stroke();
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        ctx.beginPath();
        ctx.moveTo(half + Math.cos(a) * size * 0.06, half + Math.sin(a) * size * 0.06);
        ctx.lineTo(half + Math.cos(a) * size * 0.15, half + Math.sin(a) * size * 0.15);
        ctx.stroke();
      }
    } else {
      // Outer arcane circle + rune ticks framing the center number
      const outerR = kind === 6 ? size * 0.42 : kind === 20 || kind === 8 ? size * 0.34 : size * 0.38;
      const innerR = outerR - 8;
      ctx.strokeStyle = rgba(patternColor, 0.62);
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(half, half, outerR, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = rgba(patternColor, 0.35);
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(half, half, innerR, 0, Math.PI * 2);
      ctx.stroke();

      const ticks = 12;
      ctx.strokeStyle = rgba(patternColor, 0.72);
      ctx.fillStyle = rgba(patternColor, 0.72);
      ctx.lineWidth = 1.6;
      for (let i = 0; i < ticks; i++) {
        const angle = (i * Math.PI * 2) / ticks;
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        if (i % 3 === 0) {
          // Small diamond rune
          const rx = half + cos * ((outerR + innerR) / 2);
          const ry = half + sin * ((outerR + innerR) / 2);
          ctx.save();
          ctx.translate(rx, ry);
          ctx.rotate(angle);
          ctx.beginPath();
          ctx.moveTo(0, -4.5);
          ctx.lineTo(3.5, 0);
          ctx.lineTo(0, 4.5);
          ctx.lineTo(-3.5, 0);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        } else {
          ctx.beginPath();
          ctx.moveTo(half + cos * (innerR - 1), half + sin * (innerR - 1));
          ctx.lineTo(half + cos * (outerR + 2), half + sin * (outerR + 2));
          ctx.stroke();
        }
      }
    }
    ctx.restore();
  }

  if (finish === "metallic") {
    paintMetallicSheen(ctx, size, diceColor, rand);
  }
}

function drawLegibleText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  appearance: DieAppearance,
  fontPx: number,
  underlineSixNine: boolean,
) {
  ctx.font = `bold ${fontPx}px Georgia, "Times New Roman", serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  if (appearance.pattern !== "solid" && typeof ctx.strokeText === "function") {
    // Soft protective halo in die base color so patterns never obscure digits
    ctx.save?.();
    ctx.lineJoin = "round";
    ctx.lineWidth = Math.max(4, Math.round(fontPx * 0.14));
    ctx.strokeStyle = rgba(appearance.diceColor, 0.78);
    ctx.strokeText(text, x, y);
    ctx.restore?.();
  }

  ctx.fillStyle = appearance.labelColor;
  ctx.fillText(text, x, y);

  if (
    underlineSixNine &&
    (text === "6" || text === "9") &&
    typeof ctx.beginPath === "function"
  ) {
    const barW = fontPx * 0.42;
    const barY = y + fontPx * 0.46;
    ctx.save();
    ctx.strokeStyle = appearance.labelColor;
    ctx.lineWidth = Math.max(3, Math.round(fontPx * 0.07));
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x - barW / 2, barY);
    ctx.lineTo(x + barW / 2, barY);
    ctx.stroke();
    ctx.restore();
  }
}

export function createDieFaceTexture(
  text: string,
  appearance: DieAppearance,
  kind: DieSides,
  faceIndex: number,
  anisotropy: number,
): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = TEXTURE_SIZE;
  canvas.height = TEXTURE_SIZE;
  const ctx = canvas.getContext("2d");
  const isBlank = text.trim() === "";
  if (ctx) {
    paintSurfacePattern(ctx, TEXTURE_SIZE, appearance, kind, faceIndex, isBlank);
    if (!isBlank) {
      const fontPx =
        kind === 20
          ? Math.round(TEXTURE_SIZE * 0.34)
          : kind === 12
            ? Math.round(TEXTURE_SIZE * 0.38)
            : Math.round(TEXTURE_SIZE * 0.42);
      drawLegibleText(
        ctx,
        text,
        TEXTURE_SIZE / 2,
        TEXTURE_SIZE / 2,
        appearance,
        fontPx,
        kind >= 10,
      );
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = anisotropy;
  texture.needsUpdate = true;
  return texture;
}

export function createD4FaceTexture(
  corners: string[],
  appearance: DieAppearance,
  faceIndex: number,
  anisotropy: number,
): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = TEXTURE_SIZE;
  canvas.height = TEXTURE_SIZE;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    paintSurfacePattern(ctx, TEXTURE_SIZE, appearance, 4, faceIndex, false);
    const half = TEXTURE_SIZE / 2;
    const offset = TEXTURE_SIZE * 0.27;
    const fontPx = Math.round(TEXTURE_SIZE * 0.23);
    corners.forEach((text, index) => {
      const { rotation } = d4CornerPlacement(index, TEXTURE_SIZE);
      ctx.save();
      ctx.translate(half, half);
      ctx.rotate(rotation);
      drawLegibleText(ctx, text, 0, -offset, appearance, fontPx, false);
      ctx.restore();
    });
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = anisotropy;
  texture.needsUpdate = true;
  return texture;
}

export function paintDieMaterials(
  die: DieModel,
  appearance: DieAppearance,
  anisotropy: number,
  boardReadabilityFloor?: number,
): THREE.MeshStandardMaterial[] {
  const finishProps = DIE_FINISH_META[appearance.finish] ?? DIE_FINISH_META.matte;
  const makeMaterial = (map: THREE.CanvasTexture | null) =>
    new THREE.MeshStandardMaterial({
      color: map ? 0xffffff : appearance.diceColor,
      roughness: finishProps.roughness,
      metalness: finishProps.metalness,
      flatShading: true,
      map,
      // Die-only luminance floor: the exact painted face (digits, dark/light
      // palettes and patterns) emits softly, rather than an untextured white
      // glow. MeshStandardMaterial retains its physical highlights/shadows;
      // emissive materials do not light nearby scenery.
      ...(boardReadabilityFloor !== undefined
        ? {
            emissive: map ? 0xffffff : appearance.diceColor,
            emissiveMap: map,
            emissiveIntensity: boardReadabilityFloor,
          }
        : {}),
    });

  if (die.read === "vertex") {
    const corners = d4FaceCornerLabels(die);
    return [
      makeMaterial(createDieFaceTexture(" ", appearance, die.kind, 0, anisotropy)),
      ...corners.map((label, index) =>
        makeMaterial(createD4FaceTexture(label, appearance, index + 1, anisotropy)),
      ),
    ];
  }

  return dieFaceLabels(die).map((text, index) =>
    makeMaterial(createDieFaceTexture(text, appearance, die.kind, index, anisotropy)),
  );
}
