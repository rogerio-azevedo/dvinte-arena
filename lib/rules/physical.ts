import type {
  Ability,
  AbilityScores,
  CharacterPhysicalProfile,
  CharacterPortrait,
  PortraitCrop,
  RolledAbilityEntry,
  RolledAbilityPool,
  Size,
} from "./types";

export type GenderPreset = "Masculino" | "Feminino" | "Não-binário";

export const GENDER_PRESETS: readonly GenderPreset[] = [
  "Masculino",
  "Feminino",
  "Não-binário",
] as const;

export const SIZE_LABEL_PT: Record<Size, string> = {
  fine: "Minúsculo",
  diminutive: "Diminuto",
  tiny: "Miúdo",
  small: "Pequeno",
  medium: "Médio",
  large: "Grande",
  huge: "Enorme",
  gargantuan: "Imenso",
  colossal: "Colossal",
};

export const SIZE_HINT_PT: Record<Size, string> = {
  fine: "+8 CA/Ataque · +16 Esconder-se · −16 Agarrar",
  diminutive: "+4 CA/Ataque · +12 Esconder-se · −12 Agarrar",
  tiny: "+2 CA/Ataque · +8 Esconder-se · −8 Agarrar",
  small: "+1 CA e Ataque · +4 Esconder-se · −4 Agarrar",
  medium: "Sem modificadores de tamanho",
  large: "−1 CA e Ataque · −4 Esconder-se · +4 Agarrar",
  huge: "−2 CA e Ataque · −8 Esconder-se · +8 Agarrar",
  gargantuan: "−4 CA e Ataque · −12 Esconder-se · +12 Agarrar",
  colossal: "−8 CA e Ataque · −16 Esconder-se · +16 Agarrar",
};

export interface SwatchOption {
  label: string;
  color: string;
  ring?: string;
}

export const EYE_SWATCHES: readonly SwatchOption[] = [
  { label: "Castanhos", color: "#6b3f22" },
  { label: "Castanhos escuros", color: "#361e10" },
  { label: "Azuis", color: "#3b7ec2" },
  { label: "Verdes", color: "#3d8553" },
  { label: "Âmbar", color: "#c98324" },
  { label: "Cinzentos", color: "#7f8c96" },
  { label: "Negros", color: "#1c1917" },
  { label: "Violetas", color: "#7a4fa8" },
  { label: "Dourados", color: "#e0b34c" },
] as const;

export const HAIR_SWATCHES: readonly SwatchOption[] = [
  { label: "Pretos", color: "#1b1817" },
  { label: "Castanhos escuros", color: "#422718" },
  { label: "Castanhos claros", color: "#7c5032" },
  { label: "Loiros", color: "#d6b05c" },
  { label: "Ruivos", color: "#a84420" },
  { label: "Brancos", color: "#e7e4dc" },
  { label: "Grisalhos", color: "#8f9296" },
  { label: "Prateados", color: "#c7ced6" },
  { label: "Careca", color: "#8c6b54", ring: "dashed" },
] as const;

export const SKIN_SWATCHES: readonly SwatchOption[] = [
  { label: "Pálida", color: "#f3dfd1" },
  { label: "Branca", color: "#e8c4a8" },
  { label: "Dourada", color: "#d6a478" },
  { label: "Oliva", color: "#be9265" },
  { label: "Bronzeada", color: "#a57249" },
  { label: "Morena", color: "#7e4f31" },
  { label: "Negra", color: "#4d2f1e" },
  { label: "Acinzentada", color: "#8a8d86" },
  { label: "Esverdeada", color: "#6f8264" },
] as const;

type AgeClassGroup = "intuitive" | "selfTaught" | "trained";

interface DiceSpec {
  count: number;
  sides: number;
}

interface RaceAgeSpec {
  adulthood: number;
  intuitive: DiceSpec;
  selfTaught: DiceSpec;
  trained: DiceSpec;
  middleAge: number;
  oldAge: number;
  venerableAge: number;
}

/** Tabelas 6-4 e 6-5 do Livro do Jogador D&D 3.5 (Idade Inicial e Faixas Etárias). */
export const PHB_RACE_AGE: Record<string, RaceAgeSpec> = {
  human: {
    adulthood: 15,
    intuitive: { count: 1, sides: 4 },
    selfTaught: { count: 1, sides: 6 },
    trained: { count: 2, sides: 6 },
    middleAge: 35,
    oldAge: 53,
    venerableAge: 70,
  },
  dwarf: {
    adulthood: 40,
    intuitive: { count: 3, sides: 6 },
    selfTaught: { count: 5, sides: 6 },
    trained: { count: 7, sides: 6 },
    middleAge: 125,
    oldAge: 188,
    venerableAge: 250,
  },
  elf: {
    adulthood: 110,
    intuitive: { count: 4, sides: 6 },
    selfTaught: { count: 6, sides: 6 },
    trained: { count: 10, sides: 6 },
    middleAge: 175,
    oldAge: 263,
    venerableAge: 350,
  },
  gnome: {
    adulthood: 40,
    intuitive: { count: 4, sides: 6 },
    selfTaught: { count: 6, sides: 6 },
    trained: { count: 9, sides: 6 },
    middleAge: 100,
    oldAge: 150,
    venerableAge: 200,
  },
  "half-elf": {
    adulthood: 20,
    intuitive: { count: 1, sides: 6 },
    selfTaught: { count: 2, sides: 6 },
    trained: { count: 3, sides: 6 },
    middleAge: 62,
    oldAge: 93,
    venerableAge: 125,
  },
  "half-orc": {
    adulthood: 14,
    intuitive: { count: 1, sides: 4 },
    selfTaught: { count: 1, sides: 6 },
    trained: { count: 2, sides: 6 },
    middleAge: 30,
    oldAge: 45,
    venerableAge: 60,
  },
  halfling: {
    adulthood: 20,
    intuitive: { count: 2, sides: 4 },
    selfTaught: { count: 3, sides: 6 },
    trained: { count: 4, sides: 6 },
    middleAge: 50,
    oldAge: 75,
    venerableAge: 100,
  },
};

interface RaceBodySpec {
  baseHeightIn: number;
  heightDice: DiceSpec;
  baseWeightLb: number;
  weightMultiplierDice: DiceSpec | null; // null = ×1 lb
}

/** Tabela 6-6 do Livro do Jogador D&D 3.5 (Altura e Peso Aleatórios), por raça e gênero. */
export const PHB_RACE_BODY: Record<string, { male: RaceBodySpec; female: RaceBodySpec }> = {
  human: {
    male: { baseHeightIn: 58, heightDice: { count: 2, sides: 10 }, baseWeightLb: 120, weightMultiplierDice: { count: 2, sides: 4 } },
    female: { baseHeightIn: 53, heightDice: { count: 2, sides: 10 }, baseWeightLb: 85, weightMultiplierDice: { count: 2, sides: 4 } },
  },
  dwarf: {
    male: { baseHeightIn: 45, heightDice: { count: 2, sides: 4 }, baseWeightLb: 130, weightMultiplierDice: { count: 2, sides: 6 } },
    female: { baseHeightIn: 43, heightDice: { count: 2, sides: 4 }, baseWeightLb: 100, weightMultiplierDice: { count: 2, sides: 6 } },
  },
  elf: {
    male: { baseHeightIn: 53, heightDice: { count: 2, sides: 6 }, baseWeightLb: 85, weightMultiplierDice: { count: 1, sides: 6 } },
    female: { baseHeightIn: 53, heightDice: { count: 2, sides: 6 }, baseWeightLb: 80, weightMultiplierDice: { count: 1, sides: 6 } },
  },
  gnome: {
    male: { baseHeightIn: 36, heightDice: { count: 2, sides: 4 }, baseWeightLb: 40, weightMultiplierDice: null },
    female: { baseHeightIn: 34, heightDice: { count: 2, sides: 4 }, baseWeightLb: 35, weightMultiplierDice: null },
  },
  "half-elf": {
    male: { baseHeightIn: 55, heightDice: { count: 2, sides: 8 }, baseWeightLb: 100, weightMultiplierDice: { count: 2, sides: 4 } },
    female: { baseHeightIn: 53, heightDice: { count: 2, sides: 8 }, baseWeightLb: 80, weightMultiplierDice: { count: 2, sides: 4 } },
  },
  "half-orc": {
    male: { baseHeightIn: 58, heightDice: { count: 2, sides: 12 }, baseWeightLb: 150, weightMultiplierDice: { count: 2, sides: 6 } },
    female: { baseHeightIn: 53, heightDice: { count: 2, sides: 12 }, baseWeightLb: 110, weightMultiplierDice: { count: 2, sides: 6 } },
  },
  halfling: {
    male: { baseHeightIn: 32, heightDice: { count: 2, sides: 4 }, baseWeightLb: 30, weightMultiplierDice: null },
    female: { baseHeightIn: 30, heightDice: { count: 2, sides: 4 }, baseWeightLb: 25, weightMultiplierDice: null },
  },
};

const INCH_TO_CM = 2.54;
const LB_TO_KG = 0.45359237;

export function ageClassGroup(classId: string): AgeClassGroup {
  if (classId === "barbarian" || classId === "rogue" || classId === "sorcerer") return "intuitive";
  if (classId === "bard" || classId === "fighter" || classId === "paladin" || classId === "ranger") {
    return "selfTaught";
  }
  return "trained";
}

export function ageCategoryPt(raceId: string, age: number): string {
  const spec = PHB_RACE_AGE[raceId] ?? PHB_RACE_AGE.human!;
  if (age < spec.adulthood) return "Jovem";
  if (age < spec.middleAge) return "Adulto";
  if (age < spec.oldAge) return "Meia-idade";
  if (age < spec.venerableAge) return "Idoso";
  return "Venerável";
}

export function normalizeGenderBucket(gender?: string): "male" | "female" | "neutral" {
  const folded = (gender ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
  if (folded.startsWith("fem") || folded === "f" || folded.includes("mulher")) return "female";
  if (folded.startsWith("masc") || folded === "m" || folded.includes("homem")) return "male";
  return "neutral";
}

function resolveBodySpec(raceId: string, gender?: string): RaceBodySpec {
  const entry = PHB_RACE_BODY[raceId] ?? PHB_RACE_BODY.human!;
  const bucket = normalizeGenderBucket(gender);
  if (bucket === "male") return entry.male;
  if (bucket === "female") return entry.female;
  return {
    baseHeightIn: Math.round((entry.male.baseHeightIn + entry.female.baseHeightIn) / 2),
    heightDice: entry.male.heightDice,
    baseWeightLb: Math.round((entry.male.baseWeightLb + entry.female.baseWeightLb) / 2),
    weightMultiplierDice: entry.male.weightMultiplierDice,
  };
}

export function racePhysicalRanges(raceId: string, gender?: string): {
  ageAdult: number;
  ageMiddle: number;
  ageVenerable: number;
  minHeightCm: number;
  maxHeightCm: number;
  minWeightKg: number;
  maxWeightKg: number;
} {
  const ageSpec = PHB_RACE_AGE[raceId] ?? PHB_RACE_AGE.human!;
  const body = resolveBodySpec(raceId, gender);
  const minMod = body.heightDice.count;
  const maxMod = body.heightDice.count * body.heightDice.sides;
  const minMult = body.weightMultiplierDice ? body.weightMultiplierDice.count : 1;
  const maxMult = body.weightMultiplierDice
    ? body.weightMultiplierDice.count * body.weightMultiplierDice.sides
    : 1;
  return {
    ageAdult: ageSpec.adulthood,
    ageMiddle: ageSpec.middleAge,
    ageVenerable: ageSpec.venerableAge,
    minHeightCm: Math.round((body.baseHeightIn + minMod) * INCH_TO_CM),
    maxHeightCm: Math.round((body.baseHeightIn + maxMod) * INCH_TO_CM),
    minWeightKg: Math.round((body.baseWeightLb + minMod * minMult) * LB_TO_KG),
    maxWeightKg: Math.round((body.baseWeightLb + maxMod * maxMult) * LB_TO_KG),
  };
}

function rollDice(spec: DiceSpec, rand: () => number): number {
  let sum = 0;
  for (let i = 0; i < spec.count; i += 1) {
    sum += 1 + Math.floor(rand() * spec.sides);
  }
  return sum;
}

export interface RolledPhysicalResult {
  age: number;
  heightCm: number;
  weightKg: number;
  ageCategory: string;
  ageFormula: string;
  bodyFormula: string;
}

export function rollPhysicalFromPhb(
  raceId: string,
  classId: string,
  gender?: string,
  rand: () => number = Math.random,
): RolledPhysicalResult {
  const ageSpec = PHB_RACE_AGE[raceId] ?? PHB_RACE_AGE.human!;
  const group = ageClassGroup(classId);
  const ageDice = ageSpec[group];
  const age = ageSpec.adulthood + rollDice(ageDice, rand);

  const body = resolveBodySpec(raceId, gender);
  const heightMod = rollDice(body.heightDice, rand);
  const weightMult = body.weightMultiplierDice ? rollDice(body.weightMultiplierDice, rand) : 1;
  const heightCm = Math.round((body.baseHeightIn + heightMod) * INCH_TO_CM);
  const weightKg = Math.round((body.baseWeightLb + heightMod * weightMult) * LB_TO_KG);

  return {
    age,
    heightCm,
    weightKg,
    ageCategory: ageCategoryPt(raceId, age),
    ageFormula: `${ageSpec.adulthood} + ${ageDice.count}d${ageDice.sides}`,
    bodyFormula: `${body.heightDice.count}d${body.heightDice.sides} pol · ${body.weightMultiplierDice ? `×${body.weightMultiplierDice.count}d${body.weightMultiplierDice.sides}` : "×1"} lb`,
  };
}

export function rollSingle4d6DropLowest(rand: () => number = Math.random): RolledAbilityEntry {
  const dice: [number, number, number, number] = [
    1 + Math.floor(rand() * 6),
    1 + Math.floor(rand() * 6),
    1 + Math.floor(rand() * 6),
    1 + Math.floor(rand() * 6),
  ];
  const sorted = [...dice].sort((a, b) => b - a);
  const kept: [number, number, number] = [sorted[0]!, sorted[1]!, sorted[2]!];
  const dropped = sorted[3]!;
  return {
    dice,
    kept,
    dropped,
    total: kept[0] + kept[1] + kept[2],
  };
}

export function rollAbilityPool4d6(rand: () => number = Math.random): RolledAbilityEntry[] {
  return Array.from({ length: 6 }, () => rollSingle4d6DropLowest(rand));
}

/**
 * Regra oficial PHB 3.5 (p. 8): se a soma dos modificadores for <= 0 ou o maior valor <= 13,
 * o conjunto é considerado "muito baixo" e o jogador pode rerrolar sem penalidade.
 */
export function isLowRollPoolPhb(rolls: readonly RolledAbilityEntry[]): boolean {
  if (rolls.length !== 6) return false;
  const max = Math.max(...rolls.map((r) => r.total));
  const modSum = rolls.reduce((sum, r) => sum + Math.floor((r.total - 10) / 2), 0);
  return max <= 13 || modSum <= 0;
}

export function validateRolledAbilities(
  scores: AbilityScores,
  pool?: RolledAbilityPool,
): string | null {
  const values = Object.values(scores);
  for (const value of values) {
    if (!Number.isInteger(value) || value < 3 || value > 18) {
      return "Atributos rolados devem ficar entre 3 e 18.";
    }
  }
  if (!pool) return null;
  if (!Array.isArray(pool.rolls) || pool.rolls.length !== 6) {
    return "O conjunto rolado 4d6 precisa conter exatamente 6 rolagens.";
  }
  for (const entry of pool.rolls) {
    if (!Array.isArray(entry.dice) || entry.dice.length !== 4) {
      return "Rolagem 4d6 inválida.";
    }
    if (entry.dice.some((d) => !Number.isInteger(d) || d < 1 || d > 6)) {
      return "Cada dado da rolagem 4d6 deve ficar entre 1 e 6.";
    }
    const sorted = [...entry.dice].sort((a, b) => b - a);
    const expectedTotal = sorted[0]! + sorted[1]! + sorted[2]!;
    if (entry.total !== expectedTotal || entry.dropped !== sorted[3]) {
      return "A soma de uma rolagem 4d6 não confere com os 3 maiores dados.";
    }
  }
  const expectedMultiset = pool.rolls.map((r) => r.total).sort((a, b) => a - b);
  const actualMultiset = values.slice().sort((a, b) => a - b);
  if (expectedMultiset.some((val, idx) => val !== actualMultiset[idx])) {
    return "Os atributos base precisam corresponder exatamente às 6 rolagens 4d6.";
  }
  return null;
}

const NAME_POOLS: Record<
  string,
  { male: string[]; female: string[]; neutral: string[]; surnames: string[] }
> = {
  human: {
    male: ["Gaspar", "Aldric", "Tomas", "Rurik", "Henrik", "Cassian", "Garrick", "Dario"],
    female: ["Lyra", "Helena", "Mira", "Sera", "Valeria", "Isolde", "Clara", "Beatriz"],
    neutral: ["Rowan", "Robin", "Morgan", "Vesper", "Soren", "Avery"],
    surnames: ["Stronghorn", "Ventoforte", "da Vigília", "Montenegro", "Alvorada", "Lança-Fiel", "Ferrovia", "Valdória"],
  },
  dwarf: {
    male: ["Bruenor", "Thorin", "Kazrik", "Dain", "Thorek", "Bram", "Kildrak", "Orsik"],
    female: ["Dagna", "Helga", "Bruna", "Kathra", "Hilde", "Vistra", "Artin", "Torbera"],
    neutral: ["Tordek", "Bryn", "Rurik", "Marn"],
    surnames: ["Barba-de-Ferro", "Martelo-Forte", "Pedra-Funda", "Forja-Brava", "Escudo-de-Carvalho", "Pétreo"],
  },
  elf: {
    male: ["Aelar", "Faelar", "Theren", "Aramil", "Erevan", "Galinndan", "Thamior", "Varis"],
    female: ["Lirael", "Naivara", "Sylwen", "Caelynn", "Althaea", "Leshanna", "Meriele", "Sariel"],
    neutral: ["Aelien", "Vael", "Lior", "Sylvan", "Caelum"],
    surnames: ["Estrelavento", "Folha-Prata", "Alvorada-Lunar", "Brisa-Dourada", "Sussurro-Verde", "Canto-Claro"],
  },
  gnome: {
    male: ["Fizzwick", "Warryn", "Alston", "Boddynock", "Fonkin", "Gimble", "Sindri", "Zook"],
    female: ["Bimp", "Elly", "Nissa", "Lini", "Breena", "Caramip", "Oda", "Tana"],
    neutral: ["Pip", "Nix", "Fenn", "Tink", "Orla"],
    surnames: ["Engrenagem", "Brilho-Vivo", "Pisca-Fagulha", "Lente-Clara", "Cobre-Fino", "Trovão-Miúdo"],
  },
  "half-elf": {
    male: ["Kael", "Theron", "Corin", "Dorian", "Lucian", "Tristan", "Caleb"],
    female: ["Lyra", "Maeve", "Sariel", "Elena", "Ariane", "Selene", "Nadia"],
    neutral: ["Aerin", "Kaelen", "Riven", "Vaelin", "Linden"],
    surnames: ["Meia-Lua", "Rio-Prata", "da Fronteira", "Vento-Sul", "Auréola", "Sombra-Clara"],
  },
  "half-orc": {
    male: ["Grom", "Thokk", "Murok", "Karg", "Dench", "Feng", "Holg", "Ront"],
    female: ["Shara", "Ulka", "Baggi", "Emen", "Kansif", "Myev", "Ovak", "Vola"],
    neutral: ["Krusk", "Dorn", "Tarak", "Ghor"],
    surnames: ["Quebra-Ferro", "Presa-Rubra", "Punho-de-Pedra", "Trovão", "Lâmina-Cinza", "Cicatriz"],
  },
  halfling: {
    male: ["Pip", "Milo", "Ned", "Alton", "Cade", "Garret", "Merric", "Roscoe"],
    female: ["Rosie", "Tilly", "Bree", "Callie", "Lidda", "Paela", "Shaena", "Verna"],
    neutral: ["Lyle", "Wren", "Kit", "Toby", "Finch"],
    surnames: ["Pé-Leve", "Colina-Verde", "Boa-Barriga", "Folha-de-Chá", "Atalho", "Caminho-Largo"],
  },
};

export function suggestHeroName(
  raceId: string,
  gender?: string,
  rand: () => number = Math.random,
): string {
  const pool = NAME_POOLS[raceId] ?? NAME_POOLS.human!;
  const bucket = normalizeGenderBucket(gender);
  const firstList = bucket === "male" ? pool.male : bucket === "female" ? pool.female : pool.neutral;
  const first = firstList[Math.floor(rand() * firstList.length)] ?? "Aldric";
  const surname = pool.surnames[Math.floor(rand() * pool.surnames.length)] ?? "Valdória";
  return `${first} ${surname}`;
}

function cleanText(raw: unknown, maxLen: number): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.replace(/\s+/g, " ").trim().slice(0, maxLen);
  return trimmed || undefined;
}

function cleanMultilineText(raw: unknown, maxLen: number): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw
    .replace(/\r\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, maxLen);
  return trimmed || undefined;
}

export function sanitizePhysicalProfile(
  raw: CharacterPhysicalProfile | undefined,
): CharacterPhysicalProfile | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const out: CharacterPhysicalProfile = {};
  const gender = cleanText(raw.gender, 40);
  if (gender) out.gender = gender;
  if (typeof raw.age === "number" && Number.isFinite(raw.age)) {
    out.age = Math.round(raw.age);
  }
  if (typeof raw.heightCm === "number" && Number.isFinite(raw.heightCm)) {
    out.heightCm = Math.round(raw.heightCm);
  }
  if (typeof raw.weightKg === "number" && Number.isFinite(raw.weightKg)) {
    out.weightKg = Math.round(raw.weightKg * 10) / 10;
  }
  const eyes = cleanText(raw.eyes, 60);
  if (eyes) out.eyes = eyes;
  const hair = cleanText(raw.hair, 60);
  if (hair) out.hair = hair;
  const skin = cleanText(raw.skin, 60);
  if (skin) out.skin = skin;
  const title = cleanText(raw.title, 80);
  if (title) out.title = title;
  const marks = cleanText(raw.distinguishingMarks, 180);
  if (marks) out.distinguishingMarks = marks;
  const bio = cleanMultilineText(raw.biography, 2000);
  if (bio) out.biography = bio;
  return Object.keys(out).length > 0 ? out : undefined;
}

export function validatePhysicalProfile(
  profile: CharacterPhysicalProfile | undefined,
): string | null {
  if (!profile) return null;
  if (profile.age !== undefined) {
    if (!Number.isFinite(profile.age) || profile.age < 1 || profile.age > 1500) {
      return "A idade do personagem deve ficar entre 1 e 1500 anos.";
    }
  }
  if (profile.heightCm !== undefined) {
    if (!Number.isFinite(profile.heightCm) || profile.heightCm < 30 || profile.heightCm > 350) {
      return "A altura do personagem deve ficar entre 30 cm e 350 cm.";
    }
  }
  if (profile.weightKg !== undefined) {
    if (!Number.isFinite(profile.weightKg) || profile.weightKg < 3 || profile.weightKg > 600) {
      return "O peso do personagem deve ficar entre 3 kg e 600 kg.";
    }
  }
  return null;
}

export function sanitizePortraitCrop(crop: PortraitCrop | undefined): PortraitCrop | undefined {
  if (!crop || typeof crop !== "object") return undefined;
  const x = typeof crop.x === "number" && Number.isFinite(crop.x) ? Math.max(0, Math.min(100, crop.x)) : 50;
  const y = typeof crop.y === "number" && Number.isFinite(crop.y) ? Math.max(0, Math.min(100, crop.y)) : 35;
  const zoom =
    typeof crop.zoom === "number" && Number.isFinite(crop.zoom)
      ? Math.max(1, Math.min(2.5, Math.round(crop.zoom * 100) / 100))
      : 1;
  return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, zoom };
}

export const MAX_INLINE_SNAPSHOT_DATA_URL_LEN = 450_000;

export function validatePortrait(
  portrait: CharacterPortrait | undefined,
  isKnownGalleryId: (id: string) => boolean,
): string | null {
  if (!portrait) return null;
  if (portrait.crop) {
    const { x, y, zoom } = portrait.crop;
    if (
      !Number.isFinite(x) ||
      !Number.isFinite(y) ||
      !Number.isFinite(zoom) ||
      x < 0 ||
      x > 100 ||
      y < 0 ||
      y > 100 ||
      zoom < 1 ||
      zoom > 2.5
    ) {
      return "Enquadramento de retrato inválido.";
    }
  }
  if (portrait.kind === "gallery") {
    if (!portrait.id || !isKnownGalleryId(portrait.id)) {
      return "Retrato da galeria desconhecido.";
    }
    return null;
  }
  if (portrait.kind === "upload") {
    if (
      typeof portrait.assetKey !== "string" ||
      !portrait.assetKey.startsWith("portraits/") ||
      portrait.assetKey.includes("..")
    ) {
      return "Referência de retrato enviado inválida.";
    }
    if (!["image/png", "image/jpeg", "image/webp"].includes(portrait.mimeType)) {
      return "Formato de retrato enviado não autorizado.";
    }
    return null;
  }
  if (portrait.kind === "token-snapshot") {
    if (portrait.assetKey) {
      if (!portrait.assetKey.startsWith("portraits/") || portrait.assetKey.includes("..")) {
        return "Referência de captura 3D inválida.";
      }
      return null;
    }
    if (portrait.dataUrl) {
      if (
        !/^data:image\/(webp|png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(portrait.dataUrl) ||
        portrait.dataUrl.length > MAX_INLINE_SNAPSHOT_DATA_URL_LEN
      ) {
        return "Captura 3D inválida ou grande demais.";
      }
      return null;
    }
    return "Captura 3D incompleta.";
  }
  return "Tipo de retrato inválido.";
}

export function formatAbilityAssignmentPreview(
  scores: AbilityScores,
  ability: Ability,
): number {
  return scores[ability];
}
