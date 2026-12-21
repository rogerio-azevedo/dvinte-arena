/** XP por CR e nível do personagem, tabela do Livro do Mestre 3.5 (valores principais). */
const XP_TABLE: Record<string, number[]> = {
  "0.25": [75, 50, 38, 25, 13],
  "0.33": [100, 65, 50, 35, 25],
  "0.5": [150, 100, 75, 50, 38],
  "1": [300, 200, 150, 100, 75],
  "2": [600, 400, 300, 200, 150],
  "3": [900, 600, 450, 300, 225],
  "4": [1200, 800, 600, 400, 300],
  "5": [1600, 1050, 800, 550, 400],
  "6": [2400, 1600, 1200, 800, 600],
  "7": [3600, 2400, 1800, 1200, 900],
  "8": [4800, 3200, 2400, 1600, 1200],
  "9": [6400, 4250, 3200, 2150, 1600],
  "10": [8000, 5300, 4000, 2650, 2000],
  "11": [10400, 6900, 5200, 3450, 2600],
  "12": [13600, 9050, 6800, 4550, 3400],
  "13": [17600, 11750, 8800, 5850, 4400],
  "14": [23200, 15450, 11600, 7750, 5800],
  "15": [30400, 20250, 15200, 10150, 7600],
  "16": [40000, 26650, 20000, 13350, 10000],
  "17": [52000, 34650, 26000, 17350, 13000],
  "18": [68800, 45850, 34400, 22950, 17200],
  "19": [90400, 60250, 45200, 30150, 22600],
  "20": [118400, 78950, 59200, 39450, 29600],
};

function crKey(cr: number): string {
  if (cr === 1 / 3) return "0.33";
  if (cr === 0.25) return "0.25";
  if (cr === 0.5) return "0.5";
  return String(cr);
}

export function xpForCr(cr: number, characterLevel: number): number {
  const row = XP_TABLE[crKey(cr)] ?? XP_TABLE["1"];
  const index = Math.min(4, Math.max(0, characterLevel - 1));
  return row[index] ?? row[0];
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
