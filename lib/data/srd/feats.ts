import type { Ability } from "@/lib/rules/types";

export type FeatEffect = "arena" | "sheet" | "none";

export interface FeatPrereq {
  abilities?: Partial<Record<Ability, number>>;
  bab?: number;
  feats?: string[];
  characterLevel?: number;
  classLevel?: { classId: string; level: number };
  casterLevel?: number;
  skillRanks?: { id: string; ranks: number };
  turnUndead?: boolean;
  wildShape?: boolean;
  animalCompanion?: boolean;
  anyMetamagicFeat?: boolean;
}

export interface FeatDef {
  id: string;
  name: string;
  /** Nomes alternativos (EN/PT) aceitos na busca da criação e da ficha. */
  aliases?: string[];
  summary: string;
  /** Onde o talento vale hoje: arena, só a ficha, ou ainda sem efeito. */
  effect: FeatEffect;
  repeatable?: boolean;
  /** Marca talentos metamágicos (usado por Metamagia Divina). */
  metamagic?: boolean;
  prereq?: FeatPrereq;
  /** Perícias que recebem o bônus. `skillFocus` usa a perícia escolhida. */
  skillBonus?: { skills: string[]; amount: number } | { skillFocus: true; amount: number };
}

const fighter = { classId: "fighter" } as const;

export const FEATS: FeatDef[] = [
  { id: "acrobatic", name: "Acrobático", summary: "+2 em Saltar e Acrobacia.", effect: "sheet", skillBonus: { skills: ["jump", "tumble"], amount: 2 } },
  { id: "weapon-finesse", name: "Acuidade com Arma", summary: "Usa Destreza no ataque com arma leve.", effect: "arena", prereq: { bab: 1 } },
  { id: "animal-affinity", name: "Afinidade com Animais", summary: "+2 em Adestrar Animais e Cavalgar.", effect: "sheet", skillBonus: { skills: ["ride"], amount: 2 } },
  { id: "agile", name: "Ágil", summary: "+2 em Equilíbrio e Arte da Fuga.", effect: "arena", skillBonus: { skills: ["escape-artist"], amount: 2 } },
  { id: "magical-aptitude", name: "Aptidão Mágica", summary: "+2 em Identificar Magia e Usar Instrumento Mágico.", effect: "sheet", skillBonus: { skills: ["spellcraft"], amount: 2 } },
  { id: "improved-unarmed-strike", name: "Ataque Desarmado Aprimorado", summary: "Conta como armado quando desarmado.", effect: "arena" },
  { id: "improved-grapple", name: "Agarrar Aprimorado", summary: "+4 em Agarrar, sem ataque de oportunidade.", effect: "arena", prereq: { abilities: { dex: 13 }, feats: ["improved-unarmed-strike"] } },
  { id: "deflect-arrows", name: "Desviar Objetos", summary: "Desvia um ataque à distância por rodada.", effect: "none", prereq: { abilities: { dex: 13 }, feats: ["improved-unarmed-strike"] } },
  { id: "snatch-arrows", name: "Apanhar Objetos", summary: "Apanha um projétil desviado.", effect: "none", prereq: { abilities: { dex: 15 }, feats: ["deflect-arrows", "improved-unarmed-strike"] } },
  { id: "stunning-fist", name: "Ataque Atordoante", summary: "Atordoa com um ataque desarmado.", effect: "none", prereq: { abilities: { dex: 13, wis: 13 }, feats: ["improved-unarmed-strike"], bab: 8 } },
  { id: "power-attack", name: "Ataque Poderoso", summary: "Troca ataque por dano.", effect: "arena", prereq: { abilities: { str: 13 } } },
  { id: "cleave", name: "Trespassar", summary: "Ataque corporal extra depois de derrubar um oponente.", effect: "arena", prereq: { feats: ["power-attack"] } },
  { id: "great-cleave", name: "Trespassar Maior", summary: "Trespassar sem limite de ataques por rodada.", effect: "arena", prereq: { feats: ["cleave", "power-attack"], bab: 4 } },
  { id: "improved-bull-rush", name: "Encontrão Aprimorado", summary: "+4 em encontrão, sem ataque de oportunidade.", effect: "none", prereq: { feats: ["power-attack"] } },
  { id: "improved-overrun", name: "Atropelar Aprimorado", summary: "+4 em atropelar, sem ataque de oportunidade.", effect: "none", prereq: { feats: ["power-attack"] } },
  { id: "improved-sunder", name: "Separar Aprimorado", summary: "+4 em Separar, sem ataque de oportunidade.", effect: "none", prereq: { feats: ["power-attack"] } },
  { id: "athletic", name: "Atlético", summary: "+2 em Escalar e Natação.", effect: "sheet", skillBonus: { skills: ["climb", "swim"], amount: 2 } },
  { id: "self-sufficient", name: "Auto-Suficiente", summary: "+2 em Cura e Sobrevivência.", effect: "sheet", skillBonus: { skills: ["heal"], amount: 2 } },
  { id: "mounted-combat", name: "Combate Montado", summary: "Evita ataques contra a montaria com Cavalgar.", effect: "none", prereq: { skillRanks: { id: "ride", ranks: 1 } } },
  { id: "mounted-archery", name: "Arquearia Montada", summary: "Metade das penalidades de ataque à distância montado.", effect: "none", prereq: { skillRanks: { id: "ride", ranks: 1 }, feats: ["mounted-combat"] } },
  { id: "ride-by-attack", name: "Investida Montada", summary: "Move antes e depois de uma investida montada.", effect: "none", prereq: { feats: ["mounted-combat"] } },
  { id: "spirited-charge", name: "Investida Implacável", summary: "Investida montada causa dano dobrado.", effect: "none", prereq: { feats: ["mounted-combat", "ride-by-attack"] } },
  { id: "trample", name: "Pisotear", summary: "A vítima não evita um atropelamento montado.", effect: "none", prereq: { feats: ["mounted-combat"] } },
  { id: "two-weapon-fighting", name: "Combater com Duas Armas", summary: "Reduz as penalidades de duas armas.", effect: "none", prereq: { abilities: { dex: 15 } } },
  { id: "two-weapon-defense", name: "Bloqueio Ambidestro", summary: "A arma secundária concede +1 de escudo na CA.", effect: "none", prereq: { feats: ["two-weapon-fighting"] } },
  { id: "improved-two-weapon-fighting", name: "Combater com Duas Armas Aprimorado", summary: "Segundo ataque com a mão inábil.", effect: "none", prereq: { abilities: { dex: 17 }, feats: ["two-weapon-fighting"], bab: 6 } },
  { id: "greater-two-weapon-fighting", name: "Combater com Duas Armas Maior", summary: "Terceiro ataque com a mão inábil.", effect: "none", prereq: { abilities: { dex: 19 }, feats: ["improved-two-weapon-fighting", "two-weapon-fighting"], bab: 11 } },
  { id: "improved-counterspell", name: "Contramágica Aprimorada", summary: "Contramágica com magias da mesma escola.", effect: "none" },
  { id: "run", name: "Corrida", summary: "Corre 5 vezes o deslocamento.", effect: "none" },
  { id: "nimble-fingers", name: "Dedos Lépidos", summary: "+2 em Operar Mecanismo e Abrir Fechaduras.", effect: "sheet", skillBonus: { skills: ["disable-device", "open-lock"], amount: 2 } },
  { id: "diligent", name: "Diligente", summary: "+2 em Avaliação e Decifrar Escrita.", effect: "none" },
  { id: "spell-mastery", name: "Dominar Magia", summary: "Prepara magias escolhidas sem grimório.", effect: "none", repeatable: true, prereq: { classLevel: { classId: "wizard", level: 1 } } },
  { id: "combat-expertise", name: "Especialização em Combate", summary: "Troca ataque por CA.", effect: "arena", prereq: { abilities: { int: 13 } } },
  { id: "improved-disarm", name: "Desarme Aprimorado", summary: "+4 em desarme, sem ataque de oportunidade.", effect: "none", prereq: { feats: ["combat-expertise"] } },
  { id: "improved-feint", name: "Fintar Aprimorado", summary: "Fintar em combate é ação de movimento.", effect: "none", prereq: { feats: ["combat-expertise"] } },
  { id: "improved-trip", name: "Imobilização Aprimorada", summary: "+4 em imobilização, sem ataque de oportunidade.", effect: "arena", prereq: { feats: ["combat-expertise"] } },
  { id: "whirlwind-attack", name: "Ataque Giratório", summary: "Um ataque corporal contra cada oponente no alcance.", effect: "arena", prereq: { abilities: { dex: 13 }, feats: ["combat-expertise", "dodge", "mobility", "spring-attack"], bab: 4 } },
  { id: "dodge", name: "Esquiva", summary: "+1 CA de esquiva.", effect: "arena", prereq: { abilities: { dex: 13 } } },
  { id: "mobility", name: "Mobilidade", summary: "+4 CA de esquiva contra ataques de oportunidade.", effect: "arena", prereq: { abilities: { dex: 13 }, feats: ["dodge"] } },
  { id: "spring-attack", name: "Ataque em Movimento", summary: "Desloca antes e depois do ataque.", effect: "arena", prereq: { abilities: { dex: 13 }, feats: ["dodge", "mobility"], bab: 4 } },
  { id: "extra-turning", name: "Expulsão Adicional", aliases: ["Extra Turning", "Expulsão Extra"], summary: "4 tentativas diárias extras de expulsar.", effect: "sheet", repeatable: true, prereq: { turnUndead: true } },
  { id: "improved-turning", name: "Expulsão Aprimorada", summary: "+1 nível efetivo para expulsão.", effect: "none", prereq: { turnUndead: true } },
  { id: "weapon-focus", name: "Foco em Arma", summary: "+1 ataque com a arma escolhida.", effect: "arena", prereq: { bab: 1 } },
  { id: "weapon-specialization", name: "Especialização em Arma", summary: "+2 de dano com a arma escolhida.", effect: "arena", repeatable: true, prereq: { feats: ["weapon-focus"], classLevel: { ...fighter, level: 4 } } },
  { id: "greater-weapon-focus", name: "Foco em Arma Maior", summary: "+1 adicional de ataque com a arma escolhida.", effect: "arena", repeatable: true, prereq: { feats: ["weapon-focus"], classLevel: { ...fighter, level: 8 } } },
  { id: "greater-weapon-specialization", name: "Especialização em Arma Maior", summary: "+2 adicional de dano com a arma escolhida.", effect: "arena", repeatable: true, prereq: { feats: ["greater-weapon-focus", "weapon-focus", "weapon-specialization"], classLevel: { ...fighter, level: 12 } } },
  { id: "spell-focus", name: "Foco em Magia", summary: "+1 na CD de uma escola de magia.", effect: "arena", repeatable: true },
  { id: "greater-spell-focus", name: "Foco em Magia Maior", summary: "+1 adicional na CD da escola escolhida.", effect: "arena", repeatable: true, prereq: { feats: ["spell-focus"] } },
  { id: "skill-focus", name: "Foco em Perícia", summary: "+3 em uma perícia escolhida.", effect: "sheet", repeatable: true, skillBonus: { skillFocus: true, amount: 3 } },
  { id: "great-fortitude", name: "Fortitude Maior", summary: "+2 de bônus nos testes de Fortitude.", effect: "arena" },
  { id: "deceitful", name: "Fraudulento", summary: "+2 em Disfarce e Falsificação.", effect: "none" },
  { id: "eschew-materials", name: "Ignorar Componentes Materiais", summary: "Conjura sem componentes materiais.", effect: "none" },
  { id: "improved-initiative", name: "Iniciativa Aprimorada", summary: "+4 iniciativa.", effect: "arena" },
  { id: "investigator", name: "Investigador", summary: "+2 em Obter Informação e Procurar.", effect: "sheet", skillBonus: { skills: ["search"], amount: 2 } },
  { id: "leadership", name: "Liderança", summary: "Atrai parceiros e seguidores.", effect: "none", prereq: { characterLevel: 6 } },
  { id: "blind-fight", name: "Lutar às Cegas", summary: "Rola de novo a chance de falha por camuflagem.", effect: "none" },
  { id: "natural-spell", name: "Magia Natural", summary: "Lança magias na forma selvagem.", effect: "arena", prereq: { abilities: { wis: 13 }, wildShape: true } },
  { id: "spell-penetration", name: "Magia Penetrante", summary: "+2 contra Resistência à Magia.", effect: "arena" },
  { id: "greater-spell-penetration", name: "Magia Penetrante Maior", summary: "+2 adicional contra Resistência à Magia.", effect: "arena", prereq: { feats: ["spell-penetration"] } },
  { id: "combat-casting", name: "Magia em Combate", summary: "+4 Concentração em combate.", effect: "arena" },
  { id: "deft-hands", name: "Mãos Leves", summary: "+2 em Prestidigitação e Usar Cordas.", effect: "none" },
  { id: "negotiator", name: "Negociador", summary: "+2 em Diplomacia e Sentir Motivação.", effect: "sheet", skillBonus: { skills: ["diplomacy", "sense-motive"], amount: 2 } },
  { id: "persuasive", name: "Persuasivo", summary: "+2 em Blefar e Intimidar.", effect: "sheet", skillBonus: { skills: ["bluff", "intimidate"], amount: 2 } },
  { id: "augment-summoning", name: "Potencializar Invocação", summary: "Invocações recebem +4 For e +4 Con.", effect: "none", prereq: { feats: ["spell-focus"] } },
  { id: "alertness", name: "Prontidão", summary: "+2 em Ouvir e Observar.", effect: "sheet", skillBonus: { skills: ["listen", "spot"], amount: 2 } },
  { id: "rapid-reload", name: "Rapidez de Recarga", summary: "Recarrega bestas mais depressa.", effect: "none" },
  {
    id: "track",
    name: "Rastrear",
    aliases: ["Track", "Rastrear"],
    summary: "Usa Sobrevivência para encontrar e seguir rastros (resolução manual em mesa/exploração; pré-requisito do Justiciar).",
    effect: "sheet",
  },
  { id: "combat-reflexes", name: "Reflexos em Combate", summary: "Ataques de oportunidade extras.", effect: "arena" },
  { id: "lightning-reflexes", name: "Reflexos Rápidos", summary: "+2 de bônus nos testes de Reflexos.", effect: "arena" },
  { id: "quick-draw", name: "Saque Rápido", summary: "Saca uma arma como ação livre.", effect: "arena", prereq: { bab: 1 } },
  { id: "stealthy", name: "Sorrateiro", summary: "+2 em Esconder-se e Furtividade.", effect: "sheet", skillBonus: { skills: ["hide", "move-silently"], amount: 2 } },
  { id: "improved-critical", name: "Sucesso Decisivo Aprimorado", summary: "Dobra a margem de ameaça da arma.", effect: "arena", repeatable: true, prereq: { bab: 8 } },
  { id: "point-blank-shot", name: "Tiro Certeiro", summary: "+1 ataque e dano a até 9 m.", effect: "arena" },
  { id: "precise-shot", name: "Tiro Preciso", summary: "Anula o -4 por disparar em combate corporal.", effect: "arena", prereq: { feats: ["point-blank-shot"] } },
  { id: "rapid-shot", name: "Tiro Rápido", summary: "Um ataque à distância adicional por rodada.", effect: "arena", prereq: { abilities: { dex: 13 }, feats: ["point-blank-shot"] } },
  { id: "far-shot", name: "Tiro Longo", summary: "Aumenta o incremento de distância.", effect: "none", prereq: { feats: ["point-blank-shot"] } },
  { id: "shot-on-the-run", name: "Tiro em Movimento", summary: "Desloca antes e depois de um ataque à distância.", effect: "arena", prereq: { abilities: { dex: 13 }, feats: ["dodge", "mobility", "point-blank-shot"], bab: 4 } },
  { id: "manyshot", name: "Tiro Múltiplo", summary: "Dispara duas ou mais flechas de uma vez.", effect: "arena", prereq: { abilities: { dex: 17 }, feats: ["point-blank-shot", "rapid-shot"], bab: 6 } },
  { id: "improved-precise-shot", name: "Tiro Preciso Aprimorado", summary: "Ignora cobertura e camuflagem, exceto total.", effect: "arena", prereq: { abilities: { dex: 19 }, feats: ["point-blank-shot", "precise-shot"], bab: 11 } },
  { id: "endurance", name: "Tolerância", summary: "+4 para resistir a dano por contusão e esforço.", effect: "none" },
  { id: "diehard", name: "Duro de Matar", summary: "Permanece consciente entre -1 e -9 PV.", effect: "none", prereq: { feats: ["endurance"] } },
  { id: "martial-weapon-proficiency", name: "Usar Arma Comum", summary: "Sem penalidade com uma arma comum.", effect: "none", repeatable: true },
  { id: "exotic-weapon-proficiency", name: "Usar Arma Exótica", summary: "Sem penalidade com uma arma exótica.", effect: "none", repeatable: true, prereq: { bab: 1 } },
  { id: "simple-weapon-proficiency", name: "Usar Armas Simples", summary: "Sem penalidade com armas simples.", effect: "none" },
  { id: "armor-proficiency-light", name: "Usar Armadura (leve)", summary: "Sem penalidade de armadura leve.", effect: "none" },
  { id: "armor-proficiency-medium", name: "Usar Armadura (média)", summary: "Sem penalidade de armadura média.", effect: "none", prereq: { feats: ["armor-proficiency-light"] } },
  { id: "armor-proficiency-heavy", name: "Usar Armadura (pesada)", summary: "Sem penalidade de armadura pesada.", effect: "none", prereq: { feats: ["armor-proficiency-light", "armor-proficiency-medium"] } },
  { id: "shield-proficiency", name: "Usar Escudo", summary: "Sem penalidade de escudo.", effect: "none" },
  { id: "improved-shield-bash", name: "Ataque com Escudo Aprimorado", summary: "Mantém o bônus do escudo ao atacar com ele.", effect: "none", prereq: { feats: ["shield-proficiency"] } },
  { id: "tower-shield-proficiency", name: "Usar Escudo de Corpo", summary: "Sem penalidade com escudo de corpo.", effect: "none", prereq: { feats: ["shield-proficiency"] } },
  { id: "toughness", name: "Vitalidade", summary: "+3 PV.", effect: "arena", repeatable: true },
  { id: "iron-will", name: "Vontade de Ferro", summary: "+2 de bônus nos testes de Vontade.", effect: "arena" },
  { id: "craft-magic-arms-and-armor", name: "Criar Armaduras e Armas Mágicas", summary: "Cria armas, armaduras e escudos mágicos.", effect: "none", prereq: { casterLevel: 5 } },
  { id: "craft-rod", name: "Criar Bastão", summary: "Cria bastões mágicos.", effect: "none", prereq: { casterLevel: 9 } },
  { id: "craft-staff", name: "Criar Cajado", summary: "Cria cajados mágicos.", effect: "none", prereq: { casterLevel: 12 } },
  { id: "craft-wondrous-item", name: "Criar Item Maravilhoso", summary: "Cria itens maravilhosos.", effect: "none", prereq: { casterLevel: 3 } },
  { id: "craft-wand", name: "Criar Varinha", summary: "Cria varinhas mágicas.", effect: "none", prereq: { casterLevel: 5 } },
  { id: "scribe-scroll", name: "Escrever Pergaminho", summary: "Cria pergaminhos mágicos.", effect: "none", prereq: { casterLevel: 1 } },
  { id: "forge-ring", name: "Forjar Anel", summary: "Cria anéis mágicos.", effect: "none", prereq: { casterLevel: 12 } },
  { id: "brew-potion", name: "Preparar Poção", summary: "Cria poções mágicas.", effect: "none", prereq: { casterLevel: 3 } },
  { id: "quicken-spell", name: "Acelerar Magia", aliases: ["Quicken Spell"], summary: "Conjura a magia como ação livre.", effect: "none", metamagic: true },
  { id: "enlarge-spell", name: "Ampliar Magia", aliases: ["Enlarge Spell"], summary: "Dobra a área da magia.", effect: "none", metamagic: true },
  { id: "extend-spell", name: "Estender Magia", aliases: ["Extend Spell"], summary: "Dobra a duração da magia (+1 círculo).", effect: "sheet", metamagic: true },
  { id: "heighten-spell", name: "Elevar Magia", aliases: ["Heighten Spell"], summary: "Conjura a magia num nível mais alto.", effect: "none", metamagic: true },
  { id: "widen-spell", name: "Aumentar Magia", aliases: ["Widen Spell"], summary: "Dobra o alcance da magia.", effect: "none", metamagic: true },
  { id: "still-spell", name: "Magia Sem Gestos", aliases: ["Still Spell"], summary: "Ignora componentes gestuais.", effect: "none", metamagic: true },
  { id: "silent-spell", name: "Magia Silenciosa", aliases: ["Silent Spell"], summary: "Ignora componentes verbais.", effect: "none", metamagic: true },
  { id: "maximize-spell", name: "Maximizar Magia", aliases: ["Maximize Spell"], summary: "Maximiza as variáveis numéricas da magia.", effect: "none", metamagic: true },
  { id: "empower-spell", name: "Potencializar Magia", aliases: ["Empower Spell"], summary: "Aumenta em 50% as variáveis numéricas da magia.", effect: "none", metamagic: true },
  {
    id: "persistent-spell",
    name: "Magia Persistente",
    aliases: ["Persistent Spell", "Persist Spell"],
    summary: "Duração de 24 horas em magia pessoal ou de alcance fixo (+6 círculos).",
    effect: "sheet",
    metamagic: true,
    prereq: { feats: ["extend-spell"] },
  },
  {
    id: "divine-metamagic",
    name: "Metamagia Divina",
    aliases: ["Divine Metamagic", "DMM"],
    summary: "Gasta tentativas de expulsar/fascinar mortos-vivos para aplicar um talento metamágico escolhido em magias divinas sem elevar o círculo.",
    effect: "sheet",
    prereq: { turnUndead: true, anyMetamagicFeat: true },
  },
  {
    id: "natural-bond",
    name: "Vínculo Natural",
    aliases: ["Natural Bond"],
    summary: "+3 no nível efetivo de Druida para o companheiro animal (limitado ao nível total do personagem).",
    effect: "arena",
    prereq: { animalCompanion: true },
  },
];

export function getFeat(id: string): FeatDef {
  const feat = FEATS.find((item) => item.id === id);
  if (!feat) throw new Error(`Talento desconhecido: ${id}`);
  return feat;
}

export function featHasEffect(id: string): boolean {
  const feat = FEATS.find((item) => item.id === id);
  return Boolean(feat && feat.effect !== "none");
}
