export function formatMeters(feet: number): string {
  const meters = feet * 0.3;
  const text = Number.isInteger(meters) ? String(meters) : meters.toFixed(1).replace(".", ",");
  return `${text} m`;
}

export function chargeText(input: {
  actor: string;
  target: string;
  feet: number;
  maxFeet: number;
}): string {
  return `${input.actor} investe contra ${input.target}: ${formatMeters(input.feet)} em linha reta (máximo ${formatMeters(input.maxFeet)}, dobro do deslocamento). +2 no ataque, -2 na CA até o próximo turno.`;
}

export function moveText(input: {
  actor: string;
  feet: number;
  squares: number;
  maxFeet: number;
}): string {
  const squares = input.squares === 1 ? "1 quadrado" : `${input.squares} quadrados`;
  return `${input.actor} anda ${formatMeters(input.feet)} (${squares}, máximo ${formatMeters(input.maxFeet)}).`;
}

export function stepText(actor: string): string {
  return `${actor} dá um passo de ajuste de 1,5 m (não provoca ataque de oportunidade).`;
}

export function withdrawText(input: { actor: string; feet: number }): string {
  return `${input.actor} recua ${formatMeters(input.feet)} (o primeiro quadrado não provoca).`;
}

export function aooText(input: {
  reactor: string;
  mover: string;
  reason: string;
  used: number;
  max: number;
  combatReflexes: boolean;
}): string {
  const feat = input.combatReflexes ? ", por Reflexos de Combate" : "";
  return `${input.reactor} faz ataque de oportunidade contra ${input.mover} (${input.reason}). ${input.used}º de ${input.max} na rodada${feat}.`;
}

export function aooDeniedText(input: {
  reactor: string;
  reason: "spent" | "flat-footed" | "same-move";
  used: number;
  max: number;
}): string {
  if (input.reason === "spent") {
    return `${input.reactor} não pode reagir: já usou ${input.used} de ${input.max} na rodada.`;
  }
  if (input.reason === "flat-footed") {
    return `${input.reactor} não pode reagir: está surpreendido.`;
  }
  return `${input.reactor} não pode reagir: já reagiu a este movimento.`;
}

function signedPart(label: string, value: number): string | null {
  if (value === 0) return null;
  return value > 0 ? `${label} ${value}` : `${label} −${Math.abs(value)}`;
}

export function attackRollText(input: {
  d20: number;
  bab: number;
  abilityName: string;
  ability: number;
  size: number;
  weapon: number;
  flank: number;
  charge: number;
  bless: number;
  total: number;
  ac: number;
  cover: number;
}): string {
  const parts = [
    `d20 ${input.d20}`,
    signedPart("BBA", input.bab) ?? "BBA 0",
    signedPart(input.abilityName, input.ability),
    signedPart("tamanho", input.size),
    signedPart("arma", input.weapon),
    signedPart("flanco", input.flank),
    signedPart("investida", input.charge),
    signedPart("bênção", input.bless),
  ].filter((part): part is string => Boolean(part));
  const cover = input.cover > 0 ? ` (cobertura +${input.cover})` : "";
  return `${parts.join(" + ")} = ${input.total} vs CA ${input.ac}${cover}`;
}

function withHp(text: string, hp: number | undefined): string {
  return hp === undefined ? text : `${text} (PV ${hp})`;
}

export function damageText(input: {
  name: string;
  amount: number;
  source?: string;
  hp?: number;
}): string {
  const source = input.source ? ` de ${input.source}` : " de dano";
  return `${withHp(`${input.name} sofre ${input.amount}${source}`, input.hp)}.`;
}

export function healText(input: { name: string; amount: number; hp?: number }): string {
  const now = input.hp === undefined ? "" : ` (agora ${input.hp})`;
  return `${input.name} recupera ${input.amount} PV${now}.`;
}

export function bleedText(input: { name: string; hp?: number }): string {
  const now = input.hp === undefined ? "" : ` (agora ${input.hp})`;
  return `${input.name} perde 1 PV${now}.`;
}

export function downText(input: { name: string; hp?: number; dead: boolean }): string {
  if (input.dead) return `${withHp(`${input.name} morreu`, input.hp)}.`;
  return `${withHp(`${input.name} caiu, morrendo`, input.hp)}.`;
}

export function sneakDeniedText(input: {
  target: string;
  reason: "undead" | "construct" | "position";
}): string {
  if (input.reason === "undead") return `Sem furtivo: ${input.target} é imune (morto-vivo).`;
  if (input.reason === "construct") return `Sem furtivo: ${input.target} é imune (constructo).`;
  return "Sem furtivo: o alvo não está flanqueado nem surpreso.";
}

export function logTag(type: string): string | null {
  if (type === "charge") return "Investida";
  if (type === "five-foot-step") return "Ajuste";
  if (type === "withdraw") return "Retirada";
  if (type === "aoo" || type === "aoo-denied" || type === "aoo-window") return "Oportunidade";
  if (type === "down") return "Queda";
  if (type === "sneak-denied") return "Furtivo";
  return null;
}
