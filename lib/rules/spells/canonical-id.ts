import { normalizeCompendiumId } from "@/lib/data/compendium/aliases";

/**
 * Verbetes de glossário do SRD 3.5 presentes no shard de magias que não são magias jogáveis.
 * IDs preservados até eventual migração deliberada do compêndio.
 */
export const NON_PLAYABLE_SPELL_GLOSSARY_IDS = [
  "greater-spell-name",
  "lesser-spell-name",
  "mass-spell-name",
] as const;

/**
 * Magias com fluxo ritual próprio de preparação arcana (Spell Compendium pp. 14–15),
 * nunca oferecidas como conjuração genérica de combate.
 */
export const ANYSPELL_PREPARATION_SPELL_IDS = [
  "anyspell",
  "anyspell-greater",
] as const;

const NON_PLAYABLE_GLOSSARY_SET = new Set<string>(NON_PLAYABLE_SPELL_GLOSSARY_IDS);
const ANYSPELL_PREP_SET = new Set<string>(ANYSPELL_PREPARATION_SPELL_IDS);

/**
 * Aliases estritamente no namespace de magias (sem colidir com perícias como `heal` ou `jump`,
 * e sem jamais duplicar slots ao traduzir/normalizar).
 */
export const SPELL_DOMAIN_ALIASES: Readonly<Record<string, string>> = {
  heal: "spell-heal",
  jump: "spell-jump",
  "cura-completa": "spell-heal",
  "greater-anyspell": "anyspell-greater",
  "greater-luminous-armor": "luminous-armor-greater",
  "vigor-menor": "vigor-lesser",
  "lesser-vigor": "vigor-lesser",
  "circulo-vigoroso": "vigorous-circle",
  "mass-lesser-vigor": "vigor-mass-lesser",
  espinhos: "spikes",
  estacas: "spikes",
  voo: "fly",
  "queda-suave": "feather-fall",
  "campo-antimagia": "antimagic-field",
  "visao-no-escuro": "darkvision",
  escuridao: "darkness",
  luz: "light",
  "luz-do-dia": "daylight",
  "ver-o-invisivel": "see-invisibility",
  metamorfose: "polymorph",
  // Lote P1A (Ramza & Summit)
  "arma-magica": "magic-weapon",
  "arma-magica-maior": "magic-weapon-greater",
  "greater-magic-weapon": "magic-weapon-greater",
  "presa-magica": "magic-fang",
  "presa-magica-maior": "magic-fang-greater",
  "greater-magic-fang": "magic-fang-greater",
  "forca-dos-justos": "righteous-might",
  "protecao-contra-o-mal": "protection-from-evil",
  "resistir-a-energia": "resist-energy",
  "protecao-contra-energia": "protection-from-energy",
  "pele-rochosa": "stoneskin",
  "passos-longos": "longstrider",
  "escudo-no-outro": "shield-other",
  "protecao-contra-a-morte": "death-ward",
  "movimentacao-livre": "freedom-of-movement",
  "imunidade-a-magia": "spell-immunity",
  // Lote P1B (cura em massa, restauração, limpeza de condições, dissipação maior e RM)
  "mass-cure-light-wounds": "cure-light-wounds-mass",
  "curar-ferimentos-leves-em-massa": "cure-light-wounds-mass",
  "mass-cure-moderate-wounds": "cure-moderate-wounds-mass",
  "curar-ferimentos-moderados-em-massa": "cure-moderate-wounds-mass",
  "mass-cure-serious-wounds": "cure-serious-wounds-mass",
  "curar-ferimentos-graves-em-massa": "cure-serious-wounds-mass",
  "mass-cure-critical-wounds": "cure-critical-wounds-mass",
  "curar-ferimentos-criticos-em-massa": "cure-critical-wounds-mass",
  "mass-heal": "heal-mass",
  "cura-completa-em-massa": "heal-mass",
  "lesser-restoration": "restoration-lesser",
  "restauracao-menor": "restoration-lesser",
  restauracao: "restoration",
  "greater-restoration": "restoration-greater",
  "restauracao-maior": "restoration-greater",
  "remover-paralisia": "remove-paralysis",
  "remover-cegueira-surdez": "remove-blindness-deafness",
  "remover-doenca": "remove-disease",
  "quebrar-encantamento": "break-enchantment",
  "greater-dispel-magic": "dispel-magic-greater",
  "dissipar-magia-maior": "dispel-magic-greater",
  "resistencia-a-magia": "spell-resistance",
  // Lote P2 (Cloud of War e IA — percepção, ocultação, zonas, ilusões defensivas e encantamento/dominação)
  invisibilidade: "invisibility",
  "invisibilidade-maior": "invisibility-greater",
  "greater-invisibility": "invisibility-greater",
  "visao-da-verdade": "true-seeing",
  "poeira-ofuscante": "glitterdust",
  "cegueira-surdez": "blindness-deafness",
  silencio: "silence",
  "nevoa-obscurecente": "obscuring-mist",
  "nuvem-de-nevoa": "fog-cloud",
  "nevoa-solida": "solid-fog",
  "tempestade-de-saraiva": "sleet-storm",
  "tempestade-de-granizo": "sleet-storm",
  "imagem-espelhada": "mirror-image",
  nublar: "blur",
  deslocamento: "displacement",
  piscar: "blink",
  "imobilizar-monstro": "hold-monster",
  "imobilizar-animal": "hold-animal",
  "gargalhada-histerica": "hideous-laughter",
  "raio-da-exaustao": "ray-of-exhaustion",
  "ondas-de-fadiga": "waves-of-fatigue",
  "encontrar-armadilhas": "find-traps",
  "regenerar": "regenerate",
  "regeneracao": "regenerate",
  "ondas-de-exaustao": "waves-of-exhaustion",
  "enfeiticar-pessoa": "charm-person",
  "enfeiticar-animal": "charm-animal",
  "encantar-animal": "charm-animal",
  "dominar-pessoa": "dominate-person",
  // Lote R2-A / R2-B (Coluna de Chamas + Infligir Ferimentos em Massa; Despedaçar permanece Consulta/não registrado)
  "coluna-de-chamas": "flame-strike",
  "mass-inflict-light-wounds": "inflict-light-wounds-mass",
  "infligir-ferimentos-leves-em-massa": "inflict-light-wounds-mass",
  "mass-inflict-moderate-wounds": "inflict-moderate-wounds-mass",
  "infligir-ferimentos-moderados-em-massa": "inflict-moderate-wounds-mass",
  "mass-inflict-serious-wounds": "inflict-serious-wounds-mass",
  "infligir-ferimentos-graves-em-massa": "inflict-serious-wounds-mass",
  "mass-inflict-critical-wounds": "inflict-critical-wounds-mass",
  "infligir-ferimentos-criticos-em-massa": "inflict-critical-wounds-mass",
  // Lote P6-DANO (11 magias de dano direto e de área integradas ao runtime; meteor-swarm e 5 bloqueadas permanecem fora)
  "raio-polar": "polar-ray",
  "luz-abrasadora": "searing-light",
  grito: "shout",
  "greater-shout": "shout-greater",
  "grito-maior": "shout-greater",
  "explosao-solar": "sunburst",
  "bola-de-fogo-controlavel": "delayed-blast-fireball",
  "murchar-horrendo": "horrid-wilting",
  "doenca-plena": "harm",
  "infligir-ferimentos-minimos": "inflict-minor-wounds",
  "esfera-congelante": "freezing-sphere",
  praga: "blight",
  // Lote P6-BUFFS (10 magias de buffs/debuffs de grupo integradas; `rage` aguarda sistema de concentração e `aid` já existe)
  "mass-bears-endurance": "bears-endurance-mass",
  "vigor-do-urso-em-massa": "bears-endurance-mass",
  "mass-bulls-strength": "bulls-strength-mass",
  "forca-do-touro-em-massa": "bulls-strength-mass",
  "mass-cats-grace": "cats-grace-mass",
  "agilidade-do-gato-em-massa": "cats-grace-mass",
  "mass-eagles-splendor": "eagles-splendor-mass",
  "esplendor-da-aguia-em-massa": "eagles-splendor-mass",
  "mass-foxs-cunning": "foxs-cunning-mass",
  "astucia-da-raposa-em-massa": "foxs-cunning-mass",
  "mass-owls-wisdom": "owls-wisdom-mass",
  "sabedoria-da-coruja-em-massa": "owls-wisdom-mass",
  "esperanca-renovada": "good-hope",
  "boa-esperanca": "good-hope",
  "desespero-esmagador": "crushing-despair",
  "greater-heroism": "heroism-greater",
  "heroismo-maior": "heroism-greater",
  virtude: "virtue",
  // Lote P6-DEFESA (10 magias de proteção, imunidade e resistência; 2 Globos aguardam castSequence/parser)
  "protecao-contra-flechas": "protection-from-arrows",
  "escudo-entropico": "entropic-shield",
  "protecao-contra-o-caos": "protection-from-chaos",
  "protecao-contra-o-bem": "protection-from-good",
  "protecao-contra-a-ordem": "protection-from-law",
  "protecao-contra-a-lei": "protection-from-law",
  "circulo-magico-contra-o-caos": "magic-circle-against-chaos",
  "circulo-magico-contra-o-bem": "magic-circle-against-good",
  "circulo-magico-contra-a-ordem": "magic-circle-against-law",
  "circulo-magico-contra-a-lei": "magic-circle-against-law",
  "greater-spell-immunity": "spell-immunity-greater",
  "imunidade-a-magia-maior": "spell-immunity-greater",
  "mente-em-branco": "mind-blank",
};

/**
 * Resolve qualquer identificador de magia (ID canônico, alias legado ou alias de domínio de magia)
 * para o ID canônico único usado no compêndio e no motor DVinte.
 */
export function canonicalizeSpellId(rawId: string): string {
  const normalized = normalizeCompendiumId(rawId);
  return SPELL_DOMAIN_ALIASES[normalized] ?? normalized;
}

export function isNonPlayableSpellGlossaryId(spellId: string): boolean {
  return NON_PLAYABLE_GLOSSARY_SET.has(canonicalizeSpellId(spellId));
}

export function isAnyspellPreparationSpellId(spellId: string): boolean {
  return ANYSPELL_PREP_SET.has(canonicalizeSpellId(spellId));
}
