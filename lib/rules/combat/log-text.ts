import type { RollModifier } from "../types";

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

export function totalDefenseText(input: {
  actor: string;
  bonus: number;
  ac: number;
}): string {
  return `${input.actor} assume defesa total (+${input.bonus} de esquiva na CA → CA ${input.ac} até o próximo turno; não faz ataques de oportunidade).`;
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

export function attackModifiers(input: {
  bab: number;
  abilityName: string;
  ability: number;
  size: number;
  weapon: number;
  flank: number;
  charge: number;
  bless: number;
}): RollModifier[] {
  return [
    { label: "BBA", value: input.bab },
    { label: input.abilityName, value: input.ability },
    { label: "tamanho", value: input.size },
    { label: "arma", value: input.weapon },
    { label: "flanco", value: input.flank },
    { label: "investida", value: input.charge },
    { label: "bênção", value: input.bless },
  ];
}

function formatModifier(mod: RollModifier): string | null {
  if (mod.value === 0) return mod.label === "BBA" ? "BBA 0" : null;
  return mod.value > 0 ? `${mod.label} ${mod.value}` : `${mod.label} −${Math.abs(mod.value)}`;
}

export function formatAttackRoll(input: {
  d20: number;
  total: number;
  ac: number;
  cover: number;
  modifiers: RollModifier[];
}): string {
  const parts = [`d20 ${input.d20}`, ...input.modifiers.map(formatModifier)].filter(
    (part): part is string => Boolean(part),
  );
  const cover = input.cover > 0 ? ` (cobertura +${input.cover})` : "";
  return `${parts.join(" + ")} = ${input.total} vs CA ${input.ac}${cover}`;
}

export function critConfirmText(input: {
  confirmed: boolean;
  d20: number;
  bonus: number;
  total: number;
  ac: number;
  cover?: number;
  multiplier?: number;
}): string {
  const bonus =
    input.bonus === 0
      ? ""
      : input.bonus > 0
        ? ` + ${input.bonus}`
        : ` − ${Math.abs(input.bonus)}`;
  const cover = input.cover && input.cover > 0 ? ` (cobertura +${input.cover})` : "";
  const nat = input.d20 === 20 ? " (20 natural)" : input.d20 === 1 ? " (1 natural)" : "";
  const roll = `d20 ${input.d20}${bonus} = ${input.total} vs CA ${input.ac}${cover}${nat}`;
  if (input.confirmed) {
    const mult = input.multiplier ? ` (×${input.multiplier})` : "";
    return `Crítico confirmado${mult}: ${roll}.`;
  }
  return `Crítico não confirmado: ${roll} → acerto normal.`;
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
  return formatAttackRoll({
    d20: input.d20,
    total: input.total,
    ac: input.ac,
    cover: input.cover,
    modifiers: attackModifiers(input),
  });
}

export function attackBreakdownText(input: {
  modifiers?: RollModifier[];
  cover?: number;
  ac?: number;
}): string {
  const parts = (input.modifiers ?? [])
    .filter((mod) => mod.value !== 0)
    .map((mod) => (mod.value > 0 ? `${mod.label} +${mod.value}` : `${mod.label} −${Math.abs(mod.value)}`));
  if (input.cover && input.cover > 0 && input.ac !== undefined) {
    parts.push(`CA ${input.ac - input.cover} + ${input.cover} cobertura`);
  }
  return parts.join(" · ");
}

function withHp(text: string, hp: number | undefined): string {
  return hp === undefined ? text : `${text} (PV ${hp})`;
}

export function damageText(input: {
  name: string;
  amount: number;
  dealt?: number;
  drLabel?: string;
  source?: string;
  hp?: number;
  nonlethal?: boolean;
  nonlethalTotal?: number;
}): string {
  const kindSuffix = input.nonlethal ? " de dano não letal" : "";
  const source = input.source ? ` de ${input.source}` : input.nonlethal ? kindSuffix : " de dano";
  const suffix = input.nonlethal
    ? input.nonlethalTotal !== undefined
      ? input.hp !== undefined
        ? ` (Contusão ${input.nonlethalTotal} / PV ${input.hp})`
        : ` (Contusão ${input.nonlethalTotal})`
      : input.hp !== undefined
        ? ` (PV ${input.hp})`
        : ""
    : input.hp === undefined
      ? ""
      : ` (PV ${input.hp})`;
  if (input.dealt !== undefined && input.dealt < input.amount) {
    const dr = input.drLabel ?? "RD";
    if (input.dealt === 0) {
      return `${input.name} não sofre dano${input.nonlethal ? " não letal" : ""} (${input.amount} absorvido por ${dr})${suffix}.`;
    }
    return `${input.name} sofre ${input.dealt}${source} (${input.amount} − ${dr})${suffix}.`;
  }
  return `${input.name} sofre ${input.amount}${source}${suffix}.`;
}

export function healText(input: {
  name: string;
  amount: number;
  hp?: number;
  nonlethalHealed?: number;
  nonlethalRemaining?: number;
}): string {
  const now = input.hp === undefined ? "" : ` (agora ${input.hp})`;
  const nlPart =
    input.nonlethalHealed && input.nonlethalHealed > 0
      ? ` e remove ${input.nonlethalHealed} de dano não letal${
          input.nonlethalRemaining !== undefined ? ` (contusão ${input.nonlethalRemaining})` : ""
        }`
      : "";
  return `${input.name} recupera ${input.amount} PV${now}${nlPart}.`;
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
  reason: "undead" | "construct" | "immune" | "concealment" | "range" | "position";
  reasonPt?: string;
}): string {
  if (input.reason === "undead") return `Sem furtivo: ${input.target} é imune (morto-vivo).`;
  if (input.reason === "construct") return `Sem furtivo: ${input.target} é imune (constructo).`;
  if (input.reason === "immune") {
    return `Sem furtivo: ${input.target} é imune (${input.reasonPt ?? "tipo de criatura imune a críticos"}).`;
  }
  if (input.reason === "concealment") return `Sem furtivo: ${input.target} possui camuflagem.`;
  if (input.reason === "range") return "Sem furtivo: ataque à distância acima de 9 m (30 pés).";
  return "Sem furtivo: o alvo não está flanqueado nem surpreso.";
}

export function logTag(type: string): string | null {
  if (type === "crit" || type === "crit-fail") return "Crítico";
  if (type === "charge") return "Investida";
  if (type === "five-foot-step") return "Ajuste";
  if (type === "withdraw") return "Retirada";
  if (type === "defend" || type === "total-defense") return "Defesa total";
  if (type === "aoo" || type === "aoo-denied" || type === "aoo-window") return "Oportunidade";
  if (type === "down") return "Queda";
  if (type === "sneak-denied") return "Furtivo";
  if (type === "nonlethal" || type === "nonlethal-damage") return "Não letal";
  if (type === "nonlethal-strike" || type === "exaurir" || type === "exaurir-denied") return "Exaurir";
  if (type === "crippling-strike" || type === "ability-damage") return "Incapacitante";
  if (type === "grapple-pin" || type === "pin") return "Imobilizar";
  if (type === "grapple-hog-tie" || type === "hog-tie") return "Algemar";
  if (type === "restraint-escape") return "Escape";
  if (type === "staggered") return "Cambaleante";
  if (type === "unconscious") return "Inconsciente";
  if (type === "save") return "Resistência";
  if (type === "poison") return "Veneno";
  if (type === "spell-resistance") return "RM";
  if (type === "concentration") return "Concentração";
  if (type === "paralyzed") return "Paralisia";
  if (type === "stabilize") return "Estabilizar";
  if (type === "dying") return "Morrendo";
  if (type === "trip" || type === "trip-fail") return "Derrubar";
  if (
    type === "grapple-hold" ||
    type === "grapple-fail" ||
    type === "grapple-escape" ||
    type === "grapple-release" ||
    type === "grapple-damage"
  ) {
    return "Agarrar";
  }
  if (type === "constrict") return "Constrição";
  if (type === "climb" || type === "climb-fail") return "Escalar";
  if (type === "hop-up" || type === "hop-up-fail" || type === "jump-down" || type === "jump-down-fail" || type === "long-jump" || type === "long-jump-fail") return "Saltar";
  if (type === "fly" || type === "fly-hover" || type === "fly-land" || type === "fly-takeoff") return "Voo";
  if (type === "fly-stall" || type === "fly-descent") return "Descenso";
  if (type === "transform") return "Transformação";
  if (type === "revert-form") return "Forma natural";
  if (type === "morphic-weapon") return "Armas Mórficas";
  if (type === "morphic-heal") return "Cura Mórfica";
  if (type === "command-companion") return "Companheiro";
  if (type === "stunned") return "Atordoado";
  if (type === "rebuked") return "Repreendido";
  if (type === "fall") return "Queda";
  if (type === "warlock-invocation") return "Invocação de Bruxo";
  if (type === "eldritch-blast") return "Rajada Mística";
  if (type === "hellfire-blast") return "Fogo Infernal";
  if (type === "eldritch-glaive") return "Glaive Mística";
  if (type === "hellfire-glaive") return "Glaive Infernal";
  if (type === "hellfire-shield" || type === "hellfire-shield-declined") return "Escudo Infernal";
  if (type === "fiendish-resilience") return "Resiliência";
  if (type === "extinguish-brimstone") return "Apagar chamas";
  if (type === "hellfire-infusion") return "Infusão Infernal";
  if (type === "naberius-ability-healing") return "Naberius";
  if (type === "soul-binding") return "Pacto de Alma";
  if (type === "asf") return "Falha Arcana";
  if (type === "fortification") return "Fortificação";
  if (type === "concealment") return "Camuflagem";
  return null;
}

export function formatOpposedCheck(input: {
  actorName: string;
  targetName: string;
  actorRoll: number;
  actorBonus: number;
  actorTotal: number;
  targetRoll: number;
  targetBonus: number;
  targetTotal: number;
  rerolls?: number;
}): string {
  const fmt = (bonus: number) => (bonus >= 0 ? `+${bonus}` : `−${Math.abs(bonus)}`);
  const rerollNote = input.rerolls ? ` (${input.rerolls} desempate${input.rerolls > 1 ? "s" : ""})` : "";
  return `${input.actorName} d20 ${input.actorRoll} ${fmt(input.actorBonus)} = ${input.actorTotal} × ${input.targetName} d20 ${input.targetRoll} ${fmt(input.targetBonus)} = ${input.targetTotal}${rerollNote}`;
}
