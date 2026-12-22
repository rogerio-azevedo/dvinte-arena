/**
 * Livro do Mestre, Tabela 2-6. Índice 0 = ND 1.
 * 0 cobre os asteriscos: encontro fácil demais ou alto demais para a tabela.
 */
const XP_BY_LEVEL: number[][] = [
  [300, 600, 900, 1350, 1800, 2700, 3600, 5400, 7200, 10800, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [300, 600, 900, 1350, 1800, 2700, 3600, 5400, 7200, 10800, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [300, 600, 900, 1350, 1800, 2700, 3600, 5400, 7200, 10800, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [300, 600, 800, 1200, 1600, 2400, 3200, 4800, 6400, 9600, 12800, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [300, 500, 750, 1000, 1500, 2250, 3000, 4500, 6000, 9000, 12000, 18000, 0, 0, 0, 0, 0, 0, 0, 0],
  [300, 450, 600, 900, 1200, 1800, 2700, 3600, 5400, 7200, 10800, 14400, 21600, 0, 0, 0, 0, 0, 0, 0],
  [263, 350, 525, 700, 1050, 1400, 2100, 3150, 4200, 6300, 8400, 12600, 16800, 25200, 0, 0, 0, 0, 0, 0],
  [200, 300, 400, 600, 800, 1200, 1600, 2400, 3600, 4800, 7200, 9600, 14400, 19200, 28800, 0, 0, 0, 0, 0],
  [0, 225, 338, 450, 675, 900, 1350, 1800, 2700, 4050, 5400, 8100, 10800, 16200, 21600, 32400, 0, 0, 0, 0],
  [0, 0, 250, 375, 500, 750, 1000, 1500, 2000, 3000, 4500, 6000, 9000, 12000, 18000, 24000, 36000, 0, 0, 0],
  [0, 0, 0, 275, 413, 550, 825, 1100, 1650, 2200, 3300, 4950, 6600, 9900, 13200, 19800, 26400, 39600, 0, 0],
  [0, 0, 0, 0, 300, 450, 600, 900, 1200, 1800, 2400, 3600, 5400, 7200, 10800, 14400, 21600, 28800, 43200, 0],
  [0, 0, 0, 0, 0, 325, 488, 650, 975, 1300, 1950, 2600, 3900, 5850, 7800, 11700, 15600, 23400, 31200, 46800],
  [0, 0, 0, 0, 0, 0, 350, 525, 700, 1050, 1400, 2100, 2800, 4200, 6300, 8400, 12600, 16800, 25200, 33600],
  [0, 0, 0, 0, 0, 0, 0, 375, 563, 750, 1125, 1500, 2250, 3000, 4500, 6750, 9000, 13500, 18000, 27000],
  [0, 0, 0, 0, 0, 0, 0, 0, 400, 600, 800, 1200, 1600, 2400, 3200, 4800, 7200, 9600, 14400, 19200],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 425, 638, 850, 1275, 1700, 2550, 3400, 5100, 7650, 10200, 15300],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 450, 675, 900, 1350, 1800, 2700, 3600, 5400, 8100, 10800],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 475, 713, 950, 1425, 1900, 2850, 3800, 5700, 8550],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 500, 750, 1000, 1500, 2000, 3000, 4000, 6000],
];

function levelRow(characterLevel: number): number[] {
  const index = Math.min(19, Math.max(0, characterLevel - 1));
  return XP_BY_LEVEL[index]!;
}

export function xpForCr(cr: number, characterLevel: number): number {
  const row = levelRow(characterLevel);
  if (cr > 0 && cr < 1) return Math.floor(row[0]! * cr);
  const index = Math.min(19, Math.max(0, Math.round(cr) - 1));
  return row[index] ?? 0;
}

export function encounterXp(
  monsterCrs: number[],
  characterLevel: number,
  partySize: number,
): number {
  const total = monsterCrs.reduce((sum, cr) => sum + xpForCr(cr, characterLevel), 0);
  return Math.floor(total / Math.max(1, partySize));
}

/** Poder de um ND: dobra a cada +2, e abaixo de 1 vale o próprio ND. */
export function crPower(cr: number): number {
  if (cr <= 0) return 0;
  if (cr < 1) return cr;
  return 2 ** ((cr - 1) / 2);
}

/** ND do encontro pela soma dos poderes, não só pelo monstro mais forte. */
export function combinedEl(crs: number[]): number {
  if (crs.length === 0) return 0;
  const power = crs.reduce((sum, cr) => sum + crPower(cr), 0);
  if (power <= 0) return 0;
  if (power < 1) return Math.round(power * 4) / 4;
  return Math.round((1 + 2 * Math.log2(power)) * 2) / 2;
}
