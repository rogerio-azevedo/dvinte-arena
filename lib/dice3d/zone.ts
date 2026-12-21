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
  w: number;
  h: number;
}

export interface PickDiceZoneInput {
  width: number;
  height: number;
  tokens?: TokenScreen[];
  avoid?: AvoidRect[];
}

const MARGIN = 16;

export function pickDiceZone({ width, height }: PickDiceZoneInput): DiceZoneRect {
  return {
    x: MARGIN,
    y: MARGIN,
    w: Math.max(240, width - MARGIN * 2),
    h: Math.max(240, height - MARGIN * 2),
  };
}
