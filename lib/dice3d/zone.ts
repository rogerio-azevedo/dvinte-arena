export interface TokenScreen {
  id: string;
  x: number;
  y: number;
  r: number;
}

export interface AvoidRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface DiceZoneRect {
  x: number;
  y: number;
  size: number;
}

export interface PickDiceZoneInput {
  width: number;
  height: number;
  tokens: TokenScreen[];
  avoid?: AvoidRect[];
}

const TOKEN_PAD = 18;
const MARGIN = 12;

function overlapArea(
  ax: number,
  ay: number,
  aw: number,
  ah: number,
  bx: number,
  by: number,
  bw: number,
  bh: number,
): number {
  const x = Math.max(0, Math.min(ax + aw, bx + bw) - Math.max(ax, bx));
  const y = Math.max(0, Math.min(ay + ah, by + bh) - Math.max(ay, by));
  return x * y;
}

function circleRectOverlap(cx: number, cy: number, r: number, rx: number, ry: number, rw: number, rh: number): number {
  const nearestX = Math.max(rx, Math.min(cx, rx + rw));
  const nearestY = Math.max(ry, Math.min(cy, ry + rh));
  const dx = cx - nearestX;
  const dy = cy - nearestY;
  if (dx * dx + dy * dy >= r * r) return 0;
  return Math.PI * r * r * 0.35;
}

export function pickDiceZone({ width, height, tokens, avoid = [] }: PickDiceZoneInput): DiceZoneRect {
  const size = Math.max(240, Math.round(Math.min(width, height) * 0.34));
  const maxX = Math.max(MARGIN, width - size - MARGIN);
  const maxY = Math.max(MARGIN, height - size - MARGIN);
  const midX = Math.round((width - size) / 2);
  const midY = Math.round((height - size) / 2);

  const candidates: DiceZoneRect[] = [
    { x: maxX, y: maxY, size },
    { x: MARGIN, y: maxY, size },
    { x: maxX, y: MARGIN, size },
    { x: MARGIN, y: MARGIN, size },
    { x: midX, y: maxY, size },
    { x: midX, y: MARGIN, size },
    { x: MARGIN, y: midY, size },
    { x: maxX, y: midY, size },
  ];

  let best = candidates[0]!;
  let bestScore = Number.POSITIVE_INFINITY;

  for (const zone of candidates) {
    let score = 0;
    for (const token of tokens) {
      score += circleRectOverlap(token.x, token.y, token.r + TOKEN_PAD, zone.x, zone.y, zone.size, zone.size);
    }
    for (const panel of avoid) {
      score += overlapArea(zone.x, zone.y, zone.size, zone.size, panel.x, panel.y, panel.w, panel.h);
    }
    if (score < bestScore) {
      bestScore = score;
      best = zone;
    }
  }

  return best;
}
