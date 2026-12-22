import type { Ability } from "@/lib/rules/types";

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
}

export interface FeatDef {
  id: string;
  name: string;
  summary: string;
  active: boolean;
  repeatable?: boolean;
  prereq?: FeatPrereq;
}

const fighter = { classId: "fighter" } as const;

export const FEATS: FeatDef[] = [
  { id: "acrobatic", name: "Acrobático", summary: "+2 em Saltar e Acrobacia.", active: false },
  { id: "weapon-finesse", name: "Acuidade com Arma", summary: "Usa Destreza no ataque com arma leve.", active: false, prereq: { bab: 1 } },
  { id: "animal-affinity", name: "Afinidade com Animais", summary: "+2 em Adestrar Animais e Cavalgar.", active: false },
  { id: "agile", name: "Ágil", summary: "+2 em Equilíbrio e Arte da Fuga.", active: false },
  { id: "magical-aptitude", name: "Aptidão Mágica", summary: "+2 em Identificar Magia e Usar Instrumento Mágico.", active: false },
  { id: "improved-unarmed-strike", name: "Ataque Desarmado Aprimorado", summary: "Conta como armado quando desarmado.", active: false },
  { id: "improved-grapple", name: "Agarrar Aprimorado", summary: "+4 em Agarrar, sem ataque de oportunidade.", active: false, prereq: { abilities: { dex: 13 }, feats: ["improved-unarmed-strike"] } },
  { id: "deflect-arrows", name: "Desviar Objetos", summary: "Desvia um ataque à distância por rodada.", active: false, prereq: { abilities: { dex: 13 }, feats: ["improved-unarmed-strike"] } },
  { id: "snatch-arrows", name: "Apanhar Objetos", summary: "Apanha um projétil desviado.", active: false, prereq: { abilities: { dex: 15 }, feats: ["deflect-arrows", "improved-unarmed-strike"] } },
  { id: "stunning-fist", name: "Ataque Atordoante", summary: "Atordoa com um ataque desarmado.", active: false, prereq: { abilities: { dex: 13, wis: 13 }, feats: ["improved-unarmed-strike"], bab: 8 } },
  { id: "power-attack", name: "Ataque Poderoso", summary: "Troca ataque por dano.", active: false, prereq: { abilities: { str: 13 } } },
  { id: "cleave", name: "Trespassar", summary: "Ataque corporal extra depois de derrubar um oponente.", active: false, prereq: { feats: ["power-attack"] } },
  { id: "great-cleave", name: "Trespassar Maior", summary: "Trespassar sem limite de ataques por rodada.", active: false, prereq: { feats: ["cleave", "power-attack"], bab: 4 } },
  { id: "improved-bull-rush", name: "Encontrão Aprimorado", summary: "+4 em encontrão, sem ataque de oportunidade.", active: false, prereq: { feats: ["power-attack"] } },
  { id: "improved-overrun", name: "Atropelar Aprimorado", summary: "+4 em atropelar, sem ataque de oportunidade.", active: false, prereq: { feats: ["power-attack"] } },
  { id: "improved-sunder", name: "Separar Aprimorado", summary: "+4 em Separar, sem ataque de oportunidade.", active: false, prereq: { feats: ["power-attack"] } },
  { id: "athletic", name: "Atlético", summary: "+2 em Escalar e Natação.", active: false },
  { id: "self-sufficient", name: "Auto-Suficiente", summary: "+2 em Cura e Sobrevivência.", active: false },
  { id: "mounted-combat", name: "Combate Montado", summary: "Evita ataques contra a montaria com Cavalgar.", active: false, prereq: { skillRanks: { id: "ride", ranks: 1 } } },
  { id: "mounted-archery", name: "Arquearia Montada", summary: "Metade das penalidades de ataque à distância montado.", active: false, prereq: { skillRanks: { id: "ride", ranks: 1 }, feats: ["mounted-combat"] } },
  { id: "ride-by-attack", name: "Investida Montada", summary: "Move antes e depois de uma investida montada.", active: false, prereq: { feats: ["mounted-combat"] } },
  { id: "spirited-charge", name: "Investida Implacável", summary: "Investida montada causa dano dobrado.", active: false, prereq: { feats: ["mounted-combat", "ride-by-attack"] } },
  { id: "trample", name: "Pisotear", summary: "A vítima não evita um atropelamento montado.", active: false, prereq: { feats: ["mounted-combat"] } },
  { id: "two-weapon-fighting", name: "Combater com Duas Armas", summary: "Reduz as penalidades de duas armas.", active: false, prereq: { abilities: { dex: 15 } } },
  { id: "two-weapon-defense", name: "Bloqueio Ambidestro", summary: "A arma secundária concede +1 de escudo na CA.", active: false, prereq: { feats: ["two-weapon-fighting"] } },
  { id: "improved-two-weapon-fighting", name: "Combater com Duas Armas Aprimorado", summary: "Segundo ataque com a mão inábil.", active: false, prereq: { abilities: { dex: 17 }, feats: ["two-weapon-fighting"], bab: 6 } },
  { id: "greater-two-weapon-fighting", name: "Combater com Duas Armas Maior", summary: "Terceiro ataque com a mão inábil.", active: false, prereq: { abilities: { dex: 19 }, feats: ["improved-two-weapon-fighting", "two-weapon-fighting"], bab: 11 } },
  { id: "improved-counterspell", name: "Contramágica Aprimorada", summary: "Contramágica com magias da mesma escola.", active: false },
  { id: "run", name: "Corrida", summary: "Corre 5 vezes o deslocamento.", active: false },
  { id: "nimble-fingers", name: "Dedos Lépidos", summary: "+2 em Operar Mecanismo e Abrir Fechaduras.", active: false },
  { id: "diligent", name: "Diligente", summary: "+2 em Avaliação e Decifrar Escrita.", active: false },
  { id: "spell-mastery", name: "Dominar Magia", summary: "Prepara magias escolhidas sem grimório.", active: false, repeatable: true, prereq: { classLevel: { classId: "wizard", level: 1 } } },
  { id: "combat-expertise", name: "Especialização em Combate", summary: "Troca ataque por CA.", active: false, prereq: { abilities: { int: 13 } } },
  { id: "improved-disarm", name: "Desarme Aprimorado", summary: "+4 em desarme, sem ataque de oportunidade.", active: false, prereq: { feats: ["combat-expertise"] } },
  { id: "improved-feint", name: "Fintar Aprimorado", summary: "Fintar em combate é ação de movimento.", active: false, prereq: { feats: ["combat-expertise"] } },
  { id: "improved-trip", name: "Imobilização Aprimorada", summary: "+4 em imobilização, sem ataque de oportunidade.", active: false, prereq: { feats: ["combat-expertise"] } },
  { id: "whirlwind-attack", name: "Ataque Giratório", summary: "Um ataque corporal contra cada oponente no alcance.", active: false, prereq: { abilities: { dex: 13 }, feats: ["combat-expertise", "dodge", "mobility", "spring-attack"], bab: 4 } },
  { id: "dodge", name: "Esquiva", summary: "+1 CA de esquiva.", active: true, prereq: { abilities: { dex: 13 } } },
  { id: "mobility", name: "Mobilidade", summary: "+4 CA de esquiva contra ataques de oportunidade.", active: false, prereq: { abilities: { dex: 13 }, feats: ["dodge"] } },
  { id: "spring-attack", name: "Ataque em Movimento", summary: "Desloca antes e depois do ataque.", active: false, prereq: { abilities: { dex: 13 }, feats: ["dodge", "mobility"], bab: 4 } },
  { id: "extra-turning", name: "Expulsão Adicional", summary: "4 tentativas diárias extras de expulsar.", active: false, repeatable: true, prereq: { turnUndead: true } },
  { id: "improved-turning", name: "Expulsão Aprimorada", summary: "+1 nível efetivo para expulsão.", active: false, prereq: { turnUndead: true } },
  { id: "weapon-focus", name: "Foco em Arma", summary: "+1 ataque com a arma escolhida.", active: true, prereq: { bab: 1 } },
  { id: "weapon-specialization", name: "Especialização em Arma", summary: "+2 de dano com a arma escolhida.", active: false, repeatable: true, prereq: { feats: ["weapon-focus"], classLevel: { ...fighter, level: 4 } } },
  { id: "greater-weapon-focus", name: "Foco em Arma Maior", summary: "+1 adicional de ataque com a arma escolhida.", active: false, repeatable: true, prereq: { feats: ["weapon-focus"], classLevel: { ...fighter, level: 8 } } },
  { id: "greater-weapon-specialization", name: "Especialização em Arma Maior", summary: "+2 adicional de dano com a arma escolhida.", active: false, repeatable: true, prereq: { feats: ["greater-weapon-focus", "weapon-focus", "weapon-specialization"], classLevel: { ...fighter, level: 12 } } },
  { id: "spell-focus", name: "Foco em Magia", summary: "+1 na CD de uma escola de magia.", active: false, repeatable: true },
  { id: "greater-spell-focus", name: "Foco em Magia Maior", summary: "+1 adicional na CD da escola escolhida.", active: false, repeatable: true, prereq: { feats: ["spell-focus"] } },
  { id: "skill-focus", name: "Foco em Perícia", summary: "+3 em uma perícia escolhida.", active: false, repeatable: true },
  { id: "great-fortitude", name: "Fortitude Maior", summary: "+2 de bônus nos testes de Fortitude.", active: true },
  { id: "deceitful", name: "Fraudulento", summary: "+2 em Disfarce e Falsificação.", active: false },
  { id: "eschew-materials", name: "Ignorar Componentes Materiais", summary: "Conjura sem componentes materiais.", active: false },
  { id: "improved-initiative", name: "Iniciativa Aprimorada", summary: "+4 iniciativa.", active: true },
  { id: "investigator", name: "Investigador", summary: "+2 em Obter Informação e Procurar.", active: false },
  { id: "leadership", name: "Liderança", summary: "Atrai parceiros e seguidores.", active: false, prereq: { characterLevel: 6 } },
  { id: "blind-fight", name: "Lutar às Cegas", summary: "Rola de novo a chance de falha por camuflagem.", active: false },
  { id: "natural-spell", name: "Magia Natural", summary: "Lança magias na forma selvagem.", active: false, prereq: { abilities: { wis: 13 }, wildShape: true } },
  { id: "spell-penetration", name: "Magia Penetrante", summary: "+2 contra Resistência à Magia.", active: false },
  { id: "greater-spell-penetration", name: "Magia Penetrante Maior", summary: "+2 adicional contra Resistência à Magia.", active: false, prereq: { feats: ["spell-penetration"] } },
  { id: "combat-casting", name: "Magia em Combate", summary: "+4 Concentração em combate.", active: false },
  { id: "deft-hands", name: "Mãos Leves", summary: "+2 em Prestidigitação e Usar Cordas.", active: false },
  { id: "negotiator", name: "Negociador", summary: "+2 em Diplomacia e Sentir Motivação.", active: false },
  { id: "persuasive", name: "Persuasivo", summary: "+2 em Blefar e Intimidar.", active: false },
  { id: "augment-summoning", name: "Potencializar Invocação", summary: "Invocações recebem +4 For e +4 Con.", active: false, prereq: { feats: ["spell-focus"] } },
  { id: "alertness", name: "Prontidão", summary: "+2 em Ouvir e Observar.", active: false },
  { id: "rapid-reload", name: "Rapidez de Recarga", summary: "Recarrega bestas mais depressa.", active: false },
  { id: "track", name: "Rastrear", summary: "Usa Sobrevivência para rastrear.", active: false },
  { id: "combat-reflexes", name: "Reflexos em Combate", summary: "Ataques de oportunidade extras.", active: true },
  { id: "lightning-reflexes", name: "Reflexos Rápidos", summary: "+2 de bônus nos testes de Reflexos.", active: true },
  { id: "quick-draw", name: "Saque Rápido", summary: "Saca uma arma como ação livre.", active: false, prereq: { bab: 1 } },
  { id: "stealthy", name: "Sorrateiro", summary: "+2 em Esconder-se e Furtividade.", active: false },
  { id: "improved-critical", name: "Sucesso Decisivo Aprimorado", summary: "Dobra a margem de ameaça da arma.", active: false, repeatable: true, prereq: { bab: 8 } },
  { id: "point-blank-shot", name: "Tiro Certeiro", summary: "+1 ataque e dano a até 9 m.", active: true },
  { id: "precise-shot", name: "Tiro Preciso", summary: "Anula o -4 por disparar em combate corporal.", active: false, prereq: { feats: ["point-blank-shot"] } },
  { id: "rapid-shot", name: "Tiro Rápido", summary: "Um ataque à distância adicional por rodada.", active: false, prereq: { abilities: { dex: 13 }, feats: ["point-blank-shot"] } },
  { id: "far-shot", name: "Tiro Longo", summary: "Aumenta o incremento de distância.", active: false, prereq: { feats: ["point-blank-shot"] } },
  { id: "shot-on-the-run", name: "Tiro em Movimento", summary: "Desloca antes e depois de um ataque à distância.", active: false, prereq: { abilities: { dex: 13 }, feats: ["dodge", "mobility", "point-blank-shot"], bab: 4 } },
  { id: "manyshot", name: "Tiro Múltiplo", summary: "Dispara duas ou mais flechas de uma vez.", active: false, prereq: { abilities: { dex: 17 }, feats: ["point-blank-shot", "rapid-shot"], bab: 6 } },
  { id: "improved-precise-shot", name: "Tiro Preciso Aprimorado", summary: "Ignora cobertura e camuflagem, exceto total.", active: false, prereq: { abilities: { dex: 19 }, feats: ["point-blank-shot", "precise-shot"], bab: 11 } },
  { id: "endurance", name: "Tolerância", summary: "+4 para resistir a dano por contusão e esforço.", active: false },
  { id: "diehard", name: "Duro de Matar", summary: "Permanece consciente entre -1 e -9 PV.", active: false, prereq: { feats: ["endurance"] } },
  { id: "martial-weapon-proficiency", name: "Usar Arma Comum", summary: "Sem penalidade com uma arma comum.", active: false, repeatable: true },
  { id: "exotic-weapon-proficiency", name: "Usar Arma Exótica", summary: "Sem penalidade com uma arma exótica.", active: false, repeatable: true, prereq: { bab: 1 } },
  { id: "simple-weapon-proficiency", name: "Usar Armas Simples", summary: "Sem penalidade com armas simples.", active: false },
  { id: "armor-proficiency-light", name: "Usar Armadura (leve)", summary: "Sem penalidade de armadura leve.", active: false },
  { id: "armor-proficiency-medium", name: "Usar Armadura (média)", summary: "Sem penalidade de armadura média.", active: false, prereq: { feats: ["armor-proficiency-light"] } },
  { id: "armor-proficiency-heavy", name: "Usar Armadura (pesada)", summary: "Sem penalidade de armadura pesada.", active: false, prereq: { feats: ["armor-proficiency-light", "armor-proficiency-medium"] } },
  { id: "shield-proficiency", name: "Usar Escudo", summary: "Sem penalidade de escudo.", active: false },
  { id: "improved-shield-bash", name: "Ataque com Escudo Aprimorado", summary: "Mantém o bônus do escudo ao atacar com ele.", active: false, prereq: { feats: ["shield-proficiency"] } },
  { id: "tower-shield-proficiency", name: "Usar Escudo de Corpo", summary: "Sem penalidade com escudo de corpo.", active: false, prereq: { feats: ["shield-proficiency"] } },
  { id: "toughness", name: "Vitalidade", summary: "+3 PV.", active: true, repeatable: true },
  { id: "iron-will", name: "Vontade de Ferro", summary: "+2 de bônus nos testes de Vontade.", active: true },
  { id: "craft-magic-arms-and-armor", name: "Criar Armaduras e Armas Mágicas", summary: "Cria armas, armaduras e escudos mágicos.", active: false, prereq: { casterLevel: 5 } },
  { id: "craft-rod", name: "Criar Bastão", summary: "Cria bastões mágicos.", active: false, prereq: { casterLevel: 9 } },
  { id: "craft-staff", name: "Criar Cajado", summary: "Cria cajados mágicos.", active: false, prereq: { casterLevel: 12 } },
  { id: "craft-wondrous-item", name: "Criar Item Maravilhoso", summary: "Cria itens maravilhosos.", active: false, prereq: { casterLevel: 3 } },
  { id: "craft-wand", name: "Criar Varinha", summary: "Cria varinhas mágicas.", active: false, prereq: { casterLevel: 5 } },
  { id: "scribe-scroll", name: "Escrever Pergaminho", summary: "Cria pergaminhos mágicos.", active: false, prereq: { casterLevel: 1 } },
  { id: "forge-ring", name: "Forjar Anel", summary: "Cria anéis mágicos.", active: false, prereq: { casterLevel: 12 } },
  { id: "brew-potion", name: "Preparar Poção", summary: "Cria poções mágicas.", active: false, prereq: { casterLevel: 3 } },
  { id: "quicken-spell", name: "Acelerar Magia", summary: "Conjura a magia como ação livre.", active: false },
  { id: "enlarge-spell", name: "Ampliar Magia", summary: "Dobra a área da magia.", active: false },
  { id: "extend-spell", name: "Estender Magia", summary: "Dobra a duração da magia.", active: false },
  { id: "heighten-spell", name: "Elevar Magia", summary: "Conjura a magia num nível mais alto.", active: false },
  { id: "widen-spell", name: "Aumentar Magia", summary: "Dobra o alcance da magia.", active: false },
  { id: "still-spell", name: "Magia Sem Gestos", summary: "Ignora componentes gestuais.", active: false },
  { id: "silent-spell", name: "Magia Silenciosa", summary: "Ignora componentes verbais.", active: false },
  { id: "maximize-spell", name: "Maximizar Magia", summary: "Maximiza as variáveis numéricas da magia.", active: false },
  { id: "empower-spell", name: "Potencializar Magia", summary: "Aumenta em 50% as variáveis numéricas da magia.", active: false },
];

export function getFeat(id: string): FeatDef {
  const feat = FEATS.find((item) => item.id === id);
  if (!feat) throw new Error(`Talento desconhecido: ${id}`);
  return feat;
}
