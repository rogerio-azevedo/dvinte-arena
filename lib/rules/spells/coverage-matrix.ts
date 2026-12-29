import { getPriorityVerifiedIngress, isNightVerifiedSpellId, priorityVerifiedLimitationsPt, type VerifiedPrioritySurface } from "./verified-priority-ingress";
import type { SupportLevel } from "@/lib/data/compendium/schema";
import { SPELLS } from "./catalog";
import { SPELL_EFFECTS } from "./effects";
import { R2_MASS_ARENA_ONLINE_QA_LIMITATION_PT } from "./r2-damage/types";
import {
  ALL_AUDITED_SPELL_IDS,
  ANYSPELL_PREPARATION_SPELL_IDS,
  NON_PLAYABLE_SPELL_GLOSSARY_IDS,
  P0_ALL_AUDITED_SPELL_IDS,
  P1A_SPELL_IDS,
  P1B_SPELL_IDS,
  P2_SPELL_IDS,
  R2_INFLICT_MASS_IDS,
  P6_DAMAGE_RUNTIME_SPELL_IDS,
  P6_BUFFS_RUNTIME_SPELL_IDS,
  P6_DEFENSE_RUNTIME_SPELL_IDS,
  P7_CONTROL_RUNTIME_SPELL_IDS,
  RUNTIME_UNPROMOTED_REFERENCE_SPELL_IDS,
  SPELL_RUNTIME_CONTRACT_VERSION,
  canonicalizeSpellId,
  getHonestCatalogSupportForSpell,
  getSpellExecutionRoute,
  isSpellRuntimeExecutable,
  type SpellExecutionRoute,
} from "./runtime-contract";

export type SpellSurfaceId =
  | "arenaLocal"
  | "arenaOnline"
  | "story"
  | "gmMesaCombat"
  | "gmMesaExploration"
  | "mcpCopilot"
  | "grimoire";

export type SpellSurfaceStatus =
  | "automated"
  | "partial"
  | "manual"
  | "reference"
  | "not-applicable";

export interface SpellCoverageRecord {
  spellId: string;
  contractVersion: typeof SPELL_RUNTIME_CONTRACT_VERSION;
  route: SpellExecutionRoute;
  /** Selo publicado no compêndio — jamais promovido apenas por existência de handler. */
  catalogSupport: SupportLevel;
  /** True quando há rota de combate executável, sem bloqueio obrigatório. */
  executable: boolean;
  /** True quando o débito de preparo exato (sem saldo legado) foi verificado em P0. */
  exactPreparedDebit: boolean;
  /** True quando o alcance escala por NC (`close` / `medium` / `long`). */
  variableRangeScaling: boolean;
  /** Revisão SRD 3.5 local/variante concluída na auditoria P0. */
  rulesReviewed: boolean;
  /** Cobertura honesta por superfície. */
  surfaces: Record<SpellSurfaceId, SpellSurfaceStatus>;
  /** Superfícies efetivamente observadas em Chrome na coorte prioritária; não prova cobertura completa. */
  verifiedPriorityIngress?: readonly VerifiedPrioritySurface[];
  /** Limitações e motivos explícitos que impedem promoção ou exigem arbitragem do GM. */
  limitationsPt: string | null;
  /** Caminhos de teste determinísticos que evidenciam a entrada. */
  evidenceTests: readonly string[];
}

/** Whitelist estrita de pré-buffs divinos em exploração (espelho de `metamagic.ts` / `scene_cast_buff`). */
const SCENE_EXPLORATION_BUFF_IDS = new Set([
  "divine-favor",
  "divine-power",
  "bless",
  "prayer",
  "recitation",
  "righteous-wrath-of-the-faithful",
  "bulls-strength",
  "cats-grace",
  "bears-endurance",
  "foxs-cunning",
  "owls-wisdom",
  "eagles-splendor",
  "barkskin",
  "shield-of-faith",
  "magic-vestment",
  "aid",
  "resistance",
  // Lote P1A com contrato seguro de exploração (Força dos Justos permanece restrita a combate pelo crescimento de ocupação).
  "magic-weapon",
  "magic-weapon-greater",
  "magic-fang",
  "magic-fang-greater",
  "protection-from-evil",
  "resist-energy",
  "protection-from-energy",
  "stoneskin",
  "longstrider",
  "shield-other",
  "death-ward",
  "freedom-of-movement",
  "spell-immunity",
  // Lote P1B: Resistência à Magia (buff divino puro de 1 ação padrão, 1 min/NC).
  "spell-resistance",
  // Lote P6-BUFFS: 6 buffs divinos seguros para exploração (`scene_cast_buff`).
  "bears-endurance-mass",
  "bulls-strength-mass",
  "cats-grace-mass",
  "eagles-splendor-mass",
  "owls-wisdom-mass",
  "virtue",
  // Lote P6-DEFESA: 9 abjurações divinas seguras para exploração (`scene_cast_buff`).
  "entropic-shield",
  "protection-from-chaos",
  "protection-from-good",
  "protection-from-law",
  "magic-circle-against-chaos",
  "magic-circle-against-good",
  "magic-circle-against-law",
  "spell-immunity-greater",
  "mind-blank",
]);

const P1A_SPELL_SET = new Set<string>(P1A_SPELL_IDS);
const P1B_SPELL_SET = new Set<string>(P1B_SPELL_IDS);
const P2_SPELL_SET = new Set<string>(P2_SPELL_IDS);
const R2_INFLICT_MASS_SET = new Set<string>(R2_INFLICT_MASS_IDS);
const P7_CONTROL_SPELL_SET = new Set<string>(P7_CONTROL_RUNTIME_SPELL_IDS);
const P6_DAMAGE_SPELL_SET = new Set<string>(P6_DAMAGE_RUNTIME_SPELL_IDS);
const P6_BUFFS_SPELL_SET = new Set<string>(P6_BUFFS_RUNTIME_SPELL_IDS);
const P6_DEFENSE_SPELL_SET = new Set<string>(P6_DEFENSE_RUNTIME_SPELL_IDS);

const P0_SPECIFIC_LIMITATIONS: Readonly<Record<string, string>> = {
  "spell-jump": "Motor de combate: autoaplicação em forma natural e ficha atualizada, melhoria +10/+20/+30 em Saltar, 1 min/NC. Consulta até QA de hosts; toque alheio, RM/consentimento de terceiros, itens, exploração e formas especiais pendentes.",
  "remove-curse": "Motor de combate: autoaplicação, só efeito explícito isCurse/removableByRemoveCurse de criatura; não afeta itens, maldições especiais ou contramágica. Consulta até QA de hosts; toque alheio, RM/consentimento de terceiros, exploração e MCP pendentes.",
  "daze-monster": "Combate: alvo único vivo até 6 DV estruturados, Vontade/RM, pasmo de uma rodada ancorada. Sem efeito em alvos imunes; exploração, browser/PG e AMF contínua pendentes.",
  "power-word-blind": "Combate: alvo único; cegueira por PV atuais (≤50 permanente; 51–100 1d4+1 min; 101–200 1d4+1 rodadas), RM, sem TR. Browser/PG e AMF contínua pendentes.",
  "power-word-stun": "Combate: alvo único; atordoamento por PV atuais (≤50 4d4; 51–100 2d4; 101–150 1d4 rodadas), RM, sem TR. Browser/PG e AMF contínua pendentes.",
  "expeditious-retreat": "Combate: melhoria +30 pés no deslocamento terrestre (não acumula, não muda voo), 1 min/NC e salto. Exploração/Jornada, supressão por antimagia e homologação browser/PG entre modos pendentes.",
  "false-life": "Combate: 1d10 + NC (máx. +10) PV temporários por fonte, 1h/NC ou até consumo; não cura PV reais. Recarga da mesma fonte não soma. Pré-buff arcano em exploração, supressão por antimagia e homologação browser/PG pendentes.",
  // 9 Consulta com rota runtime (NÃO promovidos a automated/partial por mero handler)
  "antimagic-field":
    "Rota runtime suprime magias/voo mágico e fontes mágicas de luz em emanação de 3 m (não dissipável) com débito exato; não promovida a automático até homologar supressão completa de itens mágicos/armas/invocações, bloqueio de conjuração interna e todas as superfícies.",
  "draconic-polymorph":
    "Rota especializada de transformação pessoal (V apenas, sem ASF, +8 FOR e +2 CON sobre média da forma, teto min(20, NC, DV), 1 min/NC). Homologação parcial da origem Anyspell Maior (Domínio 6º → C5).",
  darkness:
    "Rota runtime aplica escuridão mágica (20% camuflagem / sobreposição com Luz do Dia) e débito exato; não promovida porque ancora em combatente (não objeto tocado) e ainda não contrapõe/dissipa magias de luz por círculo.",
  darkvision:
    "Rota runtime concede Visão no Escuro 18 m por 1 hora/NC integrada à projeção de visão e débito exato; não promovida até validação E2E completa de percepção/Fog e testes de RM/Vontade em alvo involuntário em todas as superfícies.",
  daylight:
    "Rota runtime irradia luz intensa 18 m / penumbra 36 m e anula Escuridão sobreposta com débito exato; não promovida porque ancora em combatente (não objeto tocado) e não dissipa magias de escuridão de círculo igual ou inferior.",
  "feather-fall":
    "Rota runtime evita dano de queda com alcance Curto escalável por NC e débito exato; não promovida porque no SRD 3.5 é ação livre/imediata reativa multi-alvo (até 1/NC a 6 m entre si) e hoje atua como ação padrão em 1 aliado.",
  fly:
    "Rota runtime concede voo 18 m / 12 m (boa), descenso suave 1d6 rodadas ao expirar/dissipar e débito exato; não promovida a automático até homologação completa de Vontade/RM em alvo involuntário, persistência entre cenas e todas as superfícies.",
  light:
    "Rota runtime irradia luz clara 6 m / penumbra 12 m e débito exato sem fallback legado; não promovida porque ancora em combatente (não objeto tocado) e não contrapõe/dissipa magias de escuridão.",
  polymorph:
    "Rota runtime `transform` com débito exato de preparo (normal ou Anyspell) sem fallback legado e formas curadas; não promovida a automático até cobertura completa de limites de DV/equipamento/conjuração sob ameaça/alvos aliados voluntários e todas as superfícies.",
  "see-invisibility":
    "Rota runtime revela criaturas invisíveis na percepção por ator com débito exato; não promovida porque o plano Etéreo não está modelado e faltam provas E2E em todas as superfícies.",

  // 5 Parciais existentes
  fireball:
    "Dano 1d6/NC (máx. 10d6), alcance Longo por NC, Reflexos metade, Evasão e RM são automáticos; passagem por fresta estreita, incêndio de objetos e derretimento de metais ficam ao Mestre.",
  "luminous-armor-greater":
    "Restrição Bondoso (pré-validada em getLegalActions/applyAction), +8 armadura, −4 ataques corpo a corpo contra o alvo, Luz do Dia e sacrifício 1d3 FOR são automáticos; Campo Antimagia suprime bônus de armadura, brilho e luz sem remover duração/sacrifício (motor e Ficha Viva com campo observável). Incorpóreos/atacantes cegos, projeção de campo oculto e demais hosts browser ainda exigem homologação.",
  "magic-circle-against-evil":
    "Aura 3 m (+2 deflexão e +2 resistência contra Malignos) automática; barreira física contra invocados, supressão de controle mental contínuo e diagrama invertido ficam ao Mestre.",
  "magic-vestment":
    "Melhoria +1/4 NC (máx. +5) em armadura/roupa ou escudo (pré-validado NC 4+) automática; em Campo Antimagia, melhorias da magia de armadura/escudo são temporariamente suprimidas sem alterar efeito/relógio. Peças soltas no chão, projeção de campo oculto e QA browser ainda pendentes.",
  spikes:
    "Arma primária de madeira com instância física certificada, +2 ataque, +1/NC dano (máx. +10) e dobra de crítico somente nessa arma; antimagia suspende sem dissipar, vínculo preservado no preparo de História. Legado sem instância, arma solta/transferência a outro portador e RD física dupla concussão/perfuração ficam ao Mestre.",

  // Nuances reais registradas em automáticos existentes (sem rebaixamento cego)
  "magic-missile":
    "Acerto automático, 1–5 mísseis de 1d4+1 força (ignora RD), bloqueio por Escudo Arcano, RM e alcance Médio escalável por NC; divisão de projéteis entre múltiplos alvos numa mesma ação pendente.",
  "flame-strike":
    "R2-A runtime: cilindro 3D de 3 m de raio × 12 m de altura (respeitando teto e LoE; afeta todas as criaturas no volume incluindo aliados e o próprio conjurador), 1d6/NC (máx. 15d6) em roll autoritativo único, Reflexos metade + Evasão/Evasão Aprimorada, divisão 50% fogo / 50% divino pós-TR (mitigação de fogo só na parcela fogo; passe único de dano para Escudo no Outro e supressão de regeneração apenas se fogo final > 0), RM manual P3, saves interativos P2 e resolução privada de alvos ocultos sem sinal observável.",
  "cure-minor-wounds":
    "Cura viva imediata (1 PV), bloqueio de construto/morto-vivo aliado e dano de energia positiva em morto-vivo inimigo (toque/RM/Vontade metade) verificados.",
  "cure-light-wounds":
    "Cura viva imediata (1d8+NC máx. +5), bloqueio de construto/morto-vivo aliado, dano positivo em morto-vivo inimigo e conversão espontânea clerical H4 verificados.",
  "cure-moderate-wounds":
    "Cura viva imediata (2d8+NC máx. +10), bloqueio de construto/morto-vivo aliado, dano positivo em morto-vivo inimigo e conversão espontânea clerical H4 verificados.",
  "cure-serious-wounds":
    "Cura viva imediata (3d8+NC máx. +15), bloqueio de construto/morto-vivo aliado, dano positivo em morto-vivo inimigo e conversão espontânea clerical H4 verificados.",
  "cure-critical-wounds":
    "Cura viva imediata (4d8+NC máx. +20), bloqueio de construto/morto-vivo aliado, dano positivo em morto-vivo inimigo e conversão espontânea clerical H4 verificados.",
  "spell-heal":
    "Cura viva imediata (10×NC máx. 150 + limpeza de condições/dano de atributo), bloqueio de construto/morto-vivo aliado e dano positivo em morto-vivo inimigo limitado a manter mín. 1 PV (SRD 3.5).",
  "inflict-light-wounds":
    "Energia negativa: dano em vivos (toque/RM/Vontade metade), cura em mortos-vivos e imunidade de construtos verificados.",
  "inflict-moderate-wounds":
    "Energia negativa: dano em vivos (toque/RM/Vontade metade), cura em mortos-vivos e imunidade de construtos verificados.",
  "inflict-serious-wounds":
    "Energia negativa: dano em vivos (toque/RM/Vontade metade), cura em mortos-vivos e imunidade de construtos verificados.",
  "inflict-critical-wounds":
    "Energia negativa: dano em vivos (toque/RM/Vontade metade), cura em mortos-vivos e imunidade de construtos verificados.",

  // Preparo especial Anyspell & 3 verbetes não jogáveis
  anyspell:
    "Fluxo ritual especial de preparação arcana (15 min fora de combate, domínio Spell 3º → arcana até 2º); nunca oferecida como ação `cast` de combate.",
  "anyspell-greater":
    "Fluxo ritual especial de preparação arcana (15 min fora de combate, domínio Spell 6º → arcana até 5º); nunca oferecida como ação `cast` de combate.",
  "greater-spell-name":
    "Verbete de glossário SRD 3.5 (não é magia jogável); ID preservado até migração deliberada, nunca executável nem promovido.",
  "lesser-spell-name":
    "Verbete de glossário SRD 3.5 (não é magia jogável); ID preservado até migração deliberada, nunca executável nem promovido.",
  "mass-spell-name":
    "Verbete de glossário SRD 3.5 (não é magia jogável); ID preservado até migração deliberada, nunca executável nem promovido.",

  // === Lote P1A (14 magias Ramza & Summit — executáveis com débito exato, mantidas honestamente em `reference` no compêndio até homologação integral de todas as superfícies) ===
  "magic-weapon":
    "P1A runtime: +1 melhoria em arma manufaturada escolhida (ou golpe desarmado de Monge), não acumula com melhoria nem obra-prima, supera RD/mágico, 1 min/NC e pré-buff em exploração; arma solta no chão e badge automático pendentes.",
  "magic-weapon-greater":
    "P1A runtime: +1/4 NC (máx. +5, exige NC 4+), alcance Curto escalável por NC, 1 hora/NC, arma manufaturada/Monge, supera RD/mágico; lote de 50 munições individuais com perda ao disparar e badge automático pendentes.",
  "magic-fang":
    "P1A runtime: +1 melhoria em arma natural escolhida de criatura viva (incl. Forma Selvagem, Metamorfose e companheiro animal/Dino), supera RD/mágico, 1 min/NC; interação com Permanência e badge automático pendentes.",
  "magic-fang-greater":
    "P1A runtime: +1/4 NC (máx. +5) em 1 arma natural ou +1 em todas as armas naturais, alcance Curto por NC, 1 hora/NC, incl. Forma Selvagem e Dino; interação com Permanência e badge automático pendentes.",
  "righteous-might":
    "P1A runtime (errata oficial PHB 3.5 02/06/2006 p. 273: +4 FOR/+2 CON tamanho, +2 AN melhoria, RD 3/6/9 mal/bem): crescimento +1 tamanho com espaço/alcance/dado da arma sem teletransporte se contido, reversão limpa e elegível a DMM Persistente; teste de Força para romper recinto fechado, pré-buff fora de combate e decisão editorial SRD pré-errata vs errata impedem promoção de badge.",
  "protection-from-evil":
    "P1A runtime: +2 deflexão e +2 resistência vs Malignos em alvo único (sem acumular com Círculo Mágico/Anel/Manto), descritor [Bem], 1 min/NC; barreira física contra contato corporal de criaturas invocadas depende do lote P3B e supressão completa de controle mental contínuo depende de P2.",
  "resist-energy":
    "P1A runtime: resistência 10/20 (NC 7)/30 (NC 11+) nos 5 tipos de energia (múltiplas energias simultâneas), sobrepõe sem somar e respeita Proteção contra Energia antes; proteção específica de equipamento contra dano ambiental fica ao Mestre.",
  "protection-from-energy":
    "P1A runtime: absorção 12×NC (máx. 120) nos 5 tipos de energia com descarga automática e prioridade sobre Resistir a Energia (Estender dobra tempo sem inflar reserva); persistência de reserva validada em PG, badge permanece em Consulta até homologação integral.",
  stoneskin:
    "P1A runtime: RD 10/adamante com reserva 10×NC (máx. 150), sobrepõe sem somar com outra RD e não gasta reserva contra adamante (Estender dobra tempo sem inflar reserva); consumo automático de 250 PO de pó de diamante do inventário não está automatizado e impede promoção de badge.",
  longstrider:
    "P1A runtime: +3 m (+10 pés) melhoria estritamente em deslocamento terrestre (nunca afeta voo/escalada), 1 hora/NC, elegível a DMM Persistente e sem acúmulo com melhoria de velocidade; propagação automática de equipamento em build-character fica coordenada após merge do loadout paralelo.",
  "shield-other":
    "P1A runtime: exige outro aliado voluntário em alcance Curto (nunca si mesmo), +1 deflexão/+1 resistência (sem acumular), divide dano de PV enquanto conjurador vivo e dentro do alcance Curto (encerra se sair do alcance ou morrer; não divide dano de atributo/morte/não-letal); par de anéis de platina de 50 PO (Foco) não é exigido no inventário automaticamente.",
  "death-ward":
    "P1A runtime: alvo vivo, 1 min/NC, imunidade completa a efeitos/magias de morte, dreno de energia e energia negativa (incl. Infligir Ferimentos) sem remover níveis negativos prévios; cobertura integral de dreno de níveis de monstros/P4 e badge automático pendentes.",
  "freedom-of-movement":
    "P1A runtime: Pessoal ou Toque (10 min/NC, Estender elegível; Persistente bloqueada de forma conservadora por alcance Toque), imunidade/supressão de paralisia, enredamento, lentidão e terreno difícil, sucesso automático para resistir e escapar de agarrar/imobilizar; combate subaquático fica ao Mestre.",
  "spell-immunity":
    "P1A runtime: até floor(NC/4) magias especificadas (<= 4º círculo e com RM: Sim), RM imbatível, máximo 1 ativa por criatura (substitui anterior), rejeita círculo 5+ e RM: Não; habilidades similares a magia de itens/monstros sem ID canônico de magia ficam ao Mestre.",

  // === Lote P1B (14 magias — cura em massa, restauração, limpeza, dissipação maior e RM; mantidas honestamente em `reference` até homologação integral) ===
  "cure-light-wounds-mass":
    "P1B runtime: alcance Curto por NC, até 1 alvo/NC com distância <= 9 m entre quaisquer dois, 1d8+NC (máx. +25), energia positiva (cura vivos e causa dano em mortos-vivos com RM/Vontade metade, rejeita construtos) e conversão clerical espontânea 5º+; badge permanece Consulta até homologação integral.",
  "cure-moderate-wounds-mass":
    "P1B runtime: alcance Curto por NC, até 1 alvo/NC com distância <= 9 m entre quaisquer dois, 2d8+NC (máx. +30), energia positiva em vivos/mortos-vivos, bloqueio de construtos e conversão clerical espontânea 6º+; badge permanece Consulta até homologação integral.",
  "cure-serious-wounds-mass":
    "P1B runtime: alcance Curto por NC, até 1 alvo/NC com distância <= 9 m entre quaisquer dois, 3d8+NC (máx. +35), energia positiva em vivos/mortos-vivos, bloqueio de construtos e conversão clerical espontânea 7º+; badge permanece Consulta até homologação integral.",
  "cure-critical-wounds-mass":
    "P1B runtime: alcance Curto por NC, até 1 alvo/NC com distância <= 9 m entre quaisquer dois, 4d8+NC (máx. +40), energia positiva em vivos/mortos-vivos, bloqueio de construtos e conversão clerical espontânea 8º+; badge permanece Consulta até homologação integral.",
  "heal-mass":
    "P1B runtime: alcance Curto por NC, uma ou mais criaturas com distância <= 9 m entre quaisquer duas, 10×NC (máx. 250 PV), limpa dano de atributo/cegueira/surdez/doença/confusão/pasmo/atordoamento/fadiga/exaustão/veneno (não cura dreno permanente nem níveis negativos), dano positivo em mortos-vivos sem reduzir abaixo de 1 PV (RM/Vontade metade), rejeita construtos e conversão espontânea; badge permanece Consulta até homologação integral.",
  "restoration-lesser":
    "P1B runtime: tempo exato de 3 rodadas completas consecutivas (sujeito a interrupção/Concentração), toque, dissipa penalidade mágica em 1 atributo OU cura 1d4 de dano temporário em 1 atributo, remove fadiga e reduz exaustão para fadiga, sem tocar dreno permanente ou níveis negativos; uso fora de combate em scene_cast_buff e badge automático pendentes.",
  restoration:
    "P1B runtime: handler SRD 3.5 (3 rodadas, todo dano de atributo, dreno permanente de 1 atributo, níveis negativos, 1 nível drenado até 1 dia/NC, fadiga/exaustão, sem restaurar perdas por morte) implementado e testado isoladamente; conjuração bloqueada fail-closed até suporte ao consumo automático de 100 PO de pó de diamante.",
  "restoration-greater":
    "P1B runtime: handler SRD 3.5 (10 min, todo dano/dreno de todos os atributos, todos os níveis negativos e drenados até 1 semana/NC, fadiga/exaustão/confusão/insanidade, sem restaurar perdas por morte) implementado e testado isoladamente; conjuração bloqueada fail-closed até suporte ao custo obrigatório de 500 XP.",
  "remove-paralysis":
    "P1B runtime: alcance Curto por NC, até 4 aliados com distância <= 9 m entre quaisquer dois; 1 alvo anula paralisia/lentidão automaticamente, 2 alvos concedem novo TR (+4 resistência), 3–4 alvos novo TR (+2 resistência); em hosts P3 cada efeito original com CD/tipo conhecido exige rolagem do próprio dono, sem acumular resistência, e efeito sem origem exige arbitragem. Preserva paralisia por FOR/DES = 0; badge Parcial até homologação integral.",
  "remove-blindness-deafness":
    "P1B runtime: toque, escolha exclusiva entre cegueira OU surdez (nunca ambos em uma conjuração), remove causas normais e mágicas inclusive permanentes; não regenera olhos/ouvidos fisicamente perdidos (arbitragem GM) e badge permanece Consulta até homologação integral.",
  "remove-disease":
    "P1B runtime: toque em criatura viva, remove todas as doenças ativas e respeita doenças especiais com CD de NC; instantânea sem prevenir reinfecção nem curar dano de atributo prévio; interação narrativa com parasitas específicos (ex.: limo verde) fica ao Mestre.",
  "break-enchantment":
    "P1B runtime: tempo exato de 1 minuto (10 rodadas completas consecutivas, sujeito a Concentração/interrupção), alcance Curto por NC, até 1 alvo/NC com distância <= 9 m entre quaisquer dois, sem RM, 1d20 + NC (máx. +15) vs CD 11 + NC do efeito (CD 25 item amaldiçoado), somente encantamentos/transmutações/maldições (não dissipáveis apenas <= 5º círculo); uso fora de combate e badge automático pendentes.",
  "dispel-magic-greater":
    "P1B runtime: alcance Médio por NC, sem RM, teto +20 no teste de dissipação (vs CD 11 + NC), sucesso automático nas próprias magias, modo direcionado (aliado ou inimigo, todos efeitos + maldições removíveis por Remover Maldição) e modo área (explosão 6 m, 1 efeito de maior NC por criatura), preservando Campo Antimagia/Forma Selvagem; contramágica reativa e objetos mágicos temporariamente suprimidos (1d4 rodadas) ficam pendentes.",
  "spell-resistance":
    "P1B runtime: toque, 1 min/NC, concede RM 12 + NC sem acumular com RM existente (prevalece a maior), integrada ao motor de combate, invocações de Bruxo, Ficha Viva, persistência/descanso e pré-buff em exploração; Estender elegível e Persistente bloqueada (Toque); baixar RM voluntariamente como ação padrão e badge automático pendentes.",

  // === Lote P2 (17 magias Cloud of War e IA — mantidas honestamente em `reference` no compêndio) ===
  invisibility:
    "P2 runtime: Pessoal/Toque, 1 min/NC, RM/Vontade inofensivo, ocultação real por ator em Cloud of War/PvP/IA/MCP sem vazamento de IDs/eventos, 50% miss chance, +2 ataque/nega DES (salvo Esquiva Sobrenatural/Ver o Invisível/Visão da Verdade/Blindsight/Poeira Ofuscante), quebra imediata em ação ofensiva e supressão em Campo Antimagia; objetos inanimados/Permanência ficam ao Mestre.",
  "invisibility-greater":
    "P2 runtime: Pessoal/Toque, 1 rodada/NC, RM/Vontade inofensivo, ocultação por ator sem quebra em ataques/magias hostis, 50% miss chance, +2 ataque/nega DES, supressão antimágica e dissipação; badge permanece Consulta até homologação integral.",
  "true-seeing":
    "P2 runtime: efeito SRD 3.5 (1 min/NC, 36 m / 120 pés + LoS, supera escuridão normal/mágica, invisibilidade, Nublar, Deslocamento e Imagem Espelhada, reduz Piscar para 20%, nunca atravessa paredes/névoa/Esconder-se mundano, suprimido por Campo Antimagia e dissipável) implementado e validado em projeção/browser; conjuração automática bloqueada fail-closed pelo componente material obrigatório (250 PO unguento ocular).",
  glitterdust:
    "P2 runtime: alcance Médio, dispersão 3 m (ponto ou alvo), 1 rodada/NC, sem RM; delineia invisíveis e aplica −40 em Esconder-se sem teste, cegando em falha de Vontade (com respeito a imunidade à cegueira); badge permanece Consulta.",
  "blindness-deafness":
    "P2 runtime: alcance Médio, componente apenas Verbal (bloqueado por Silêncio), criatura viva, Permanente (D), Fortitude anula, RM Sim; aplica cegueira (−2 CA, nega DES, 50% falha, visão bloqueada) OU surdez (20% falha em magias verbais, −4 iniciativa) à escolha; curável por Remover Cegueira/Surdez, Cura Completa e Dissipar.",
  silence:
    "P2 runtime: alcance Longo, emanação 6 m em ponto (sem TR/RM) ou criatura (Vontade anula + RM se hostil; acompanha movimento), 1 min/NC, bloqueia magias com componente verbal, anula dano/efeitos sônicos, respeita LoE e Campo Antimagia e sanitiza origem oculta na projeção; objetos carregados/escutar narrativo ficam ao Mestre.",
  "obscuring-mist":
    "P2 runtime: nuvem estacionária 6 m de raio centrada no conjurador, 1 min/NC, sem RM; obscurece toda visão (incl. Visão no Escuro e Visão da Verdade: 20% a 1,5 m / 50% além), queimada por Bola de Fogo/Coluna de Chamas e suprimida por Campo Antimagia; vento ambiental fica ao Mestre.",
  "fog-cloud":
    "P2 runtime: alcance Médio, nuvem estacionária 6 m de raio (ponto ou alvo), 10 min/NC, sem RM; 20% camuflagem a 1,5 m e 50% além (ignora Visão no Escuro e Visão da Verdade; Blindsight supera); vento ambiental fica ao Mestre.",
  "solid-fog":
    "P2 runtime: alcance Médio, nuvem densa 6 m (ponto ou alvo), 1 min/NC, sem RM; obscurece visão (20%/50%), reduz movimento a 1,5 m/ação, proíbe passo de 1,5 m, aplica −2 ataque/dano corpo a corpo, bloqueia armas à distância comuns (permite raios mágicos), amortece quedas (−1d6/3 m) e respeita Movimentação Livre.",
  "sleet-storm":
    "P2 runtime: alcance Longo, cilindro 12 m de raio (ponto ou alvo), 1 rodada/NC, sem RM; bloqueia toda visão (50% mesmo adjacente), apaga tochas/fogueiras comuns na área e exige Equilíbrio CD 10 para mover a metade da velocidade (falha trava; falha por 5+ derruba; Movimentação Livre supera).",
  "mirror-image":
    "P2 runtime: Pessoal, 1 min/NC, cria 1d4 + floor(NC/3) imagens (máx. 8) com CA 10 + tamanho + DES; sorteia alvo em ataques e magias direcionadas (acerto destrói imagem); ignorada por atacantes cegos, Visão às Cegas, Visão da Verdade ou quando o conjurador está invisível; área afeta o real normalmente.",
  blur:
    "P2 runtime: Toque, apenas Verbal, 1 min/NC, RM/Vontade inofensivo; concede 20% de falha ilusória não acumulativa, anulada por Visão da Verdade/Visão às Cegas (não por Ver o Invisível), suprimida por Campo Antimagia e dissipável.",
  displacement:
    "P2 runtime: Toque, 1 rodada/NC, RM/Vontade inofensivo; concede 50% de falha ilusória sem ocultar posição/alvo, anulada por Visão da Verdade/Visão às Cegas (não por Ver o Invisível), suprimida por Campo Antimagia e dissipável.",
  blink:
    "P2 runtime: Pessoal, 1 rodada/NC; 50% falha defensiva (20% contra Ver o Invisível/Visão da Verdade ou energia/force; 0% ambos), 50% falha em magias direcionadas (exceto energia/abjuração), metade dano de área/queda, +2 ataque negando DES, 20% falha em ataques/magias próprios e 3/4 de velocidade; atravessar paredes sólidas e combate no Plano Etéreo ficam ao Mestre.",
  "enervation": "Piloto interno Mesa GM: conjurador e alvo NPC, preparo C4 exato, alvo sem conjuração, sem CTA de jogador. Consulta.",
  "touch-of-idiocy": "Piloto Mesa GM: Mago preparado C2/Estender C3, alvo NPC, toque sem dano, RM P3. Consulta até homologação.",
  "ray-of-exhaustion": "Piloto Mesa GM: Mago preparado C3/C4 Estender, toque sem dano, RM e Fortitude parcial P3. Sem Anyspell, espontâneo, armadura com ASF, Arena/Story ou outros hosts. Consulta até homologação real.",
  "waves-of-fatigue":
    "P7 runtime: cone 9 m, energia negativa, RM sem TR, afeta todos exceto conjurador, vivos vulneráveis; aplica fadiga instantânea não dissipável sem elevar fadigado a exausto. Recuperação por descanso/cura. Consulta até QA real.",
  "finger-of-death":"Morte instantânea ou 3d6+NC (máx. +25) em Fortitude bem-sucedida, RM e proteção contra morte. Motor comum com P3.",
  "power-word-kill":"Limiar de PV atuais validado somente na resolução após RM, sem TR; proteção contra morte e mental. Motor comum.",
  "vigor-mass-lesser": "SpC p.229: seleção explícita até 1 vivo aliado/2 NC, alcance 20 pés e 30 pés entre quaisquer dois; Cura Acelerada 1 por 10+NC até 25 rodadas, RM P3, sem acumular nem cura imediata. Recusa voluntária, fome/sede/asfixia e pré-buff em exploração permanecem fora do escopo.",
  "vigor-lesser": "SpC p.229: um vivo aliado no toque, Cura Acelerada 1 por 10+NC até 15 rodadas; RM, estabilização, não acumula. Consulta até QA real; fome/sede/asfixia e recusa voluntária exigem arbitragem.",
  "vigorous-circle": "Suplemento SpC p.229: escolha explícita de vivos aliados, RM inofensiva, cura acelerada por turno, sem acumular; natureza de fome/sede/asfixia e construto vivo exige arbitragem. Consulta até QA real.",
  "find-traps": "P8: bônus de intuição em Procurar armadilha marcada no catálogo Story; piloto Mesa GM com pré-buff pessoal e pedido individual de Procurar confirmado pelo Mestre na cena tática (CD/resultado secretos). Sem detecção automática, desarme ou Procurar genérico; Consulta até QA real da nova superfície.",
  regenerate: "P8 runtime: 3 rodadas completas consecutivas, cura 4d8+NC (máx. +35), contusão, fadiga e exaustão de aliado vivo. Anatomia depende de arbitragem; Consulta até QA real.",
  "waves-of-exhaustion":
    "P7 runtime: cone 18 m, energia negativa, RM sem TR, afeta todos exceto conjurador, exaustão instantânea não dissipável; sem acumular fadiga e exaustão. Recuperação por descanso/cura. Consulta até QA real.",
  "hideous-laughter":
    "P7 runtime: alvo terrestre, INT > 2, Vontade +4 se tipo distinto, RM e imunidades mentais. Cai prostrado e perde ações sem ficar indefeso; prostração permanece após expirar. PvP exige autorização do Mestre; Consulta até QA real.",
  "hold-animal":
    "P7 runtime: animal estrito (não humanoide em Forma Selvagem), Vontade/RM, Movimentação Livre e imunidade mental, novo TR como ação completa. Controle PvP exige autorização explícita do Mestre; dispensa voluntária ainda depende do Mestre. Consulta até homologação real.",
  "hold-monster":
    "P2 runtime: alcance Médio, criatura viva, 1 rodada/NC, Vontade anula, RM Sim, [Afeta a Mente]; paralisa na falha e executa novo teste de Vontade toda rodada no turno do alvo (ação completa, via especificação modular `repeatedSave` sem pre-roll falso); respeita imunidades mentais, Movimentação Livre, Remover Paralisia e Quebrar Encantamento.",
  "charm-person":
    "P2 runtime: alcance Curto, humanoide, 1 hora/NC, Vontade anula (+5 se ameaçado/atacado pelo conjurador/aliados), RM Sim, [Afeta a Mente]; torna NPC amigável ao conjurador sem transferir turno nem sequestrar PC, quebra imediatamente sob ameaça/ataque do grupo, suprimido por Proteção contra o Mal e inclui helper de disputa oposta de Carisma.",
  "charm-animal":
    "P2 extensão: Druida/Patrulheiro C1, animal NPC sem dono/companheiro, alcance Curto, 1 h/NC, Vontade anula (+5 ameaçado), RM Sim, amizade não transfere controle; quebra sob hostilidade e proteções mentais/AMF suprimem. Consulta até prova de host real; ordens/disputa Carisma e metamagia não homologadas.",
  "dominate-person":
    "P2 runtime: 1 rodada completa (conclui no início do próximo turno via `pendingSpellCast` sanitizado), alcance Curto, humanoide, 1 dia/NC, Vontade anula, RM Sim, [Afeta a Mente]; controle limitado por diretivas em humanoide NPC (ação de movimento; bloqueia ordens autodestrutivas; novo Vontade +2 contra ordens contrárias à natureza; suprimido por Proteção contra o Mal). Bloqueada fail-closed sobre PC real fora de arbitragem do Mestre — jamais sequestra PC ou cria permissão cruzada.",

  // === Lote R2-B (Energia Negativa em Massa — 4 IDs SRD 3.5; parcial: Arena Online homologada; demais superfícies aguardam; Despedaçar permanece Consulta/não registrado) ===
  "inflict-light-wounds-mass":
    "R2-B runtime: alcance Curto por NC, até 1 criatura/NC com distância <= 9 m entre quaisquer duas (P1B), 1d8+NC (máx. +25) em roll único compartilhado; energia negativa fere vivos (RM, Vontade metade, ignora RD/resistências elementais, Proteção contra a Morte imune), cura mortos-vivos (limitado a maxHp), construtos imunes e Campo Antimagia por alvo; conversão espontânea clerical apenas para Clérigo que repreende mortos-vivos (não Bondoso). " + R2_MASS_ARENA_ONLINE_QA_LIMITATION_PT,
  "inflict-moderate-wounds-mass":
    "R2-B runtime: corrige herança SRD do parser (Curto por NC, até 1/NC, <= 9 m entre quaisquer duas, Vontade metade, RM Sim), 2d8+NC (máx. +30) em roll único compartilhado; energia negativa em vivos/mortos-vivos, imunidade de construtos e Proteção contra a Morte; conversão espontânea apenas para Clérigo que repreende mortos-vivos. " + R2_MASS_ARENA_ONLINE_QA_LIMITATION_PT,
  "inflict-serious-wounds-mass":
    "R2-B runtime (prioridade Clérigo 7º círculo): corrige herança SRD do parser (Curto por NC, até 1/NC, <= 9 m entre quaisquer duas, Vontade metade, RM Sim), 3d8+NC (máx. +35) em roll único compartilhado; energia negativa em vivos/mortos-vivos, imunidade de construtos e Proteção contra a Morte; conversão espontânea apenas para Clérigo que repreende mortos-vivos (Clérigo de expulsão exige preparo exato). " + R2_MASS_ARENA_ONLINE_QA_LIMITATION_PT,
  "inflict-critical-wounds-mass":
    "R2-B runtime: corrige herança SRD do parser (Curto por NC, até 1/NC, <= 9 m entre quaisquer duas, Vontade metade, RM Sim), 4d8+NC (máx. +40) em roll único compartilhado; energia negativa em vivos/mortos-vivos, imunidade de construtos e Proteção contra a Morte; conversão espontânea apenas para Clérigo que repreende mortos-vivos. " + R2_MASS_ARENA_ONLINE_QA_LIMITATION_PT,

  // === Lote P6-DANO (11 magias executáveis mantidas honestamente em `reference` até QA real em navegador/PG) ===
  "polar-ray":
    "P6-DANO runtime: toque à distância em alcance Curto por NC, 1d6/NC de frio (máx. 25d6), crítico 20/×2 (respeita imunidade a críticos e Fortificação), RM Sim, sem TR, mitigação/vulnerabilidade a frio, Piscar 50% e Campo Antimagia. Selo permanece em Consulta até QA serial real.",
  "searing-light":
    "P6-DANO runtime: toque à distância em alcance Médio por NC, RM Sim, sem TR, dano mágico não-elemental (ignora RD e resistência a fogo): 1d8/2 NC (máx. 5d8) vivos, 1d6/NC (máx. 10d6) mortos-vivos, 1d8/NC (máx. 10d8) mortos-vivos vulneráveis à luz e 1d6/2 NC (máx. 5d6) construtos; crítico 20/×2 apenas em vivos. Dano a objetos inanimados fica ao Mestre; selo permanece em Consulta até QA serial real.",
  shout:
    "P6-DANO runtime: cone 3D de 9 m (atinge aliados no cone, exclui conjurador), 5d6 sônico (1d6/NC máx. 15d6 cristalinas), Fortitude parcial (sem Evasão; funciona em objetos, logo mortos-vivos e construtos rolam Fort), surdez 2d6 rodadas (anulada em sucesso), RM Sim e bloqueio por Silêncio na origem/trajeto/alvo. Objetos frágeis inanimados ficam ao Mestre; selo permanece em Consulta até QA serial real.",
  "shout-greater":
    "P6-DANO runtime: cone 3D de 18 m (atinge aliados no cone, exclui conjurador), 10d6 sônico (1d6/NC máx. 20d6 cristalinas), Fortitude parcial (sem Evasão; funciona em objetos), atordoado 1 rodada (respeita imunidade a atordoamento; anulado em sucesso) + surdez 4d6 rodadas (metade em sucesso), RM Sim e bloqueio por Silêncio na origem/trajeto/alvo. Objetos frágeis inanimados ficam ao Mestre; selo permanece em Consulta até QA serial real.",
  sunburst:
    "P6-DANO runtime: explosão 3D de 24 m em alcance Longo (atinge aliados e o próprio conjurador), dissipa escuridão < 9º círculo na área, 6d6 luz solar (×2 criaturas prejudicadas pela luz) ou 1d6/NC máx. 25d6 mortos-vivos/limos/fungos, Reflexos parcial + Evasão, cegueira permanente não dissipável em falha e destruição instantânea de mortos-vivos vulneráveis à luz solar em falha (não bloqueada por Proteção contra a Morte). Selo permanece em Consulta até QA serial real.",
  "delayed-blast-fireball":
    "P6-DANO runtime (detonação imediata `delayRounds = 0`): dispersão 3D de 6 m em alcance Longo (atinge aliados e o próprio conjurador), 1d6/NC fogo (máx. 20d6), Reflexos metade + Evasão, RM Sim e queima Névoa Obscurecente. Retardo temporizado de 1–5 rodadas aguarda entidade de conta temporizada no motor; selo permanece em Consulta até QA serial real.",
  "horrid-wilting":
    "P6-DANO runtime: multi-alvo em alcance Longo sem limite de contagem (distância par-a-par <= 18 m, permite poupar aliados), criaturas vivas apenas (mortos-vivos/construtos imunes; Proteção contra a Morte não bloqueia), 1d6/NC desidratação mágica (máx. 20d6; 1d8/NC máx. 20d8 em elementais da água e plantas), Fortitude metade (sem Evasão) e RM Sim. Selo permanece em Consulta até QA serial real.",
  harm:
    "P6-DANO runtime: toque corpo a corpo (energia negativa), 10×NC (máx. 150) em vivos com Vontade metade (sem Evasão) e piso estrito mínimo de 1 PV (jamais mata criatura viva); cura mortos-vivos até 150 PV limpando condições e dano de atributo; construtos e Proteção contra a Morte/Soulfire imunes; RM Sim. Selo permanece em Consulta até QA serial real.",
  "inflict-minor-wounds":
    "P6-DANO runtime: toque corpo a corpo (energia negativa), 1 ponto de dano em vivos com Vontade anula, cura 1 PV em mortos-vivos (aliado voluntário sem toque/TR), construtos e Proteção contra a Morte/Soulfire imunes, RM Sim. Selo permanece em Consulta até QA serial real.",
  "freezing-sphere":
    "P6-DANO runtime (modo explosão imediata `immediate-burst`): explosão 3D de 3 m em alcance Longo (atinge aliados e o próprio conjurador), 1d6/NC frio (máx. 15d6; 1d8/NC máx. 15d8 em elementais da água), Reflexos metade + Evasão e RM Sim. Modos congelar água e reter esfera (`freeze-water`/`hold-charge`) aguardam subsistemas próprios; selo permanece em Consulta até QA serial real.",
  blight:
    "P6-DANO runtime: toque corpo a corpo estritamente em criaturas do tipo Planta (rejeita não-plantas antes de gastar espaço), 1d6/NC dessecamento mágico (máx. 15d6), Fortitude metade (sem Evasão) e RM Sim. Plantas inanimadas comuns ficam ao Mestre; selo permanece em Consulta até QA serial real.",

  // === Lote P6-BUFFS (10 magias executáveis; `rage` aguarda sistema de concentração/dispensa; selo `reference` preservado até QA real) ===
  "bears-endurance-mass":
    "P6-BUFFS runtime: alcance Curto por NC, até 1 criatura/NC (<= 9 m entre si), 1 min/NC, +4 melhoria CON com ajuste real e reversível de PV (+2 PV/DV, não PV temporários, sem efeito sem CON, sem empilhar com equipamento/Vigor do Urso), Estender/DMM e pré-buff em exploração. Selo permanece em Consulta até QA serial real.",
  "bulls-strength-mass":
    "P6-BUFFS runtime: alcance Curto por NC, até 1 criatura/NC (<= 9 m entre si), 1 min/NC, +4 melhoria FOR sem empilhar com melhoria, Estender/DMM e pré-buff em exploração. Selo permanece em Consulta até QA serial real.",
  "cats-grace-mass":
    "P6-BUFFS runtime: alcance Curto por NC, até 1 criatura/NC (<= 9 m entre si), 1 min/NC, +4 melhoria DES (respeita maxDex e eleva Reflexos), Estender/DMM e pré-buff em exploração. Selo permanece em Consulta até QA serial real.",
  "eagles-splendor-mass":
    "P6-BUFFS runtime: alcance Curto por NC, até 1 criatura/NC (<= 9 m entre si), 1 min/NC, +4 melhoria CAR (eleva CD sem conceder espaços bônus), Estender/DMM e pré-buff em exploração. Selo permanece em Consulta até QA serial real.",
  "foxs-cunning-mass":
    "P6-BUFFS runtime: alcance Curto por NC, até 1 criatura/NC (<= 9 m entre si), 1 min/NC, +4 melhoria INT (eleva CD sem conceder espaços bônus nem perícias extras) e Estender Magia. Selo permanece em Consulta até QA serial real.",
  "owls-wisdom-mass":
    "P6-BUFFS runtime: alcance Curto por NC, até 1 criatura/NC (<= 9 m entre si), 1 min/NC, +4 melhoria SAB (eleva Vontade/CD sem espaços bônus), Estender/DMM e pré-buff em exploração. Selo permanece em Consulta até QA serial real.",
  "good-hope":
    "P6-BUFFS runtime: alcance Médio por NC, até 1 criatura viva/NC (<= 9 m entre si), 1 min/NC, [Afeta a Mente], +2 moral em ataques, TRs, dano de arma, perícias e testes de atributo; dissipa/cancela ativamente Desespero Esmagador no alvo. Contramágica reativa fora de turno fica ao Mestre; selo permanece em Consulta até QA serial real.",
  "crushing-despair":
    "P6-BUFFS runtime: cone 3D de 9 m (atinge aliados no cone, exclui conjurador), 1 min/NC, [Afeta a Mente], Vontade anula (TR humano interativo), RM Sim, −2 penalidade em ataques, TRs, dano de arma, perícias e testes de atributo (deduplicada cross-caster) e cancelamento/dissipação ativa de Esperança Renovada. Contramágica reativa fica ao Mestre; selo permanece em Consulta até QA serial real.",
  "heroism-greater":
    "P6-BUFFS runtime: Toque, 1 min/NC, [Afeta a Mente], +4 moral em ataques, TRs e perícias (sobrepõe Heroísmo/Esperança Renovada sem somar), imunidade real a medo e PV temporários = min(20, NC) sem dobrar com Estender. Selo permanece em Consulta até QA serial real.",
  virtue:
    "P6-BUFFS runtime: Toque, 1 min fixo (10 rodadas), +1 PV temporário determinístico (não escala por NC nem dobra com Estender), Estender/DMM e pré-buff em exploração. Selo permanece em Consulta até QA serial real.",

  // === Lote P6-DEFESA (10 magias executáveis; 2 Globos aguardam castSequence/parser; selo `reference` preservado até QA real) ===
  "protection-from-arrows":
    "P6-DEFESA runtime: Toque, 1 h/NC ou descarga, RD 10/mágico estritamente contra armas à distância não-mágicas (reserva 10/NC, máx. 100 PV); corpo a corpo, raios, magias e flechas mágicas nunca reduzem dano nem drenam a reserva; outra RD >= 10 prevalece preservando a reserva. Selo permanece em Consulta até QA serial real.",
  "entropic-shield":
    "P6-DEFESA runtime: Pessoal, 1 min/NC (D), 20% chance de falha por Abjuração contra ataques à distância com jogada de ataque (flechas, raios, toque à distância); não anulado por Visão da Verdade/Ver o Invisível/Visão às Cegas, sobrepõe sem somar com Nublar/Deslocamento, elegível a Estender/Persistente e exploração. Preparar grupo Story Solo/Coop homologado para Escudo Entrópico pessoal com DMM C1 +2/+7 expulsões, recarga/ACL/relógio e Nightstick único; demais nuances e selo permanecem conforme matriz.",
  "protection-from-chaos":
    "P6-DEFESA runtime: Toque, 1 min/NC (D), [Ordem] (bloqueia Clérigo Caótico), +2 deflexão CA e +2 resistência TR vs Caóticos (sem acumular) e suprime controle mental contínuo. Barreira física contra criaturas invocadas aguarda P3B; selo permanece em Consulta até QA serial real.",
  "protection-from-good":
    "P6-DEFESA runtime: Toque, 1 min/NC (D), [Mal] (bloqueia Clérigo Bondoso), +2 deflexão CA e +2 resistência TR vs Bondosos (sem acumular) e suprime controle mental contínuo. Barreira física contra criaturas invocadas aguarda P3B; selo permanece em Consulta até QA serial real.",
  "protection-from-law":
    "P6-DEFESA runtime: Toque, 1 min/NC (D), [Caos] (bloqueia Clérigo Ordeiro), +2 deflexão CA e +2 resistência TR vs Ordeiros (sem acumular) e suprime controle mental contínuo. Barreira física contra criaturas invocadas aguarda P3B; selo permanece em Consulta até QA serial real.",
  "magic-circle-against-chaos":
    "P6-DEFESA runtime: Toque / emanação externa 3 m com LoE e AMF, 10 min/NC, [Ordem] (bloqueia Clérigo Caótico), +2 deflexão CA / +2 resistência TR vs Caóticos e suprime controle mental contínuo. Modo invertido (inward) e barreira de invocadas aguardam Planar Binding/P3B; selo permanece em Consulta até QA serial real.",
  "magic-circle-against-good":
    "P6-DEFESA runtime: Toque / emanação externa 3 m com LoE e AMF, 10 min/NC, [Mal] (bloqueia Clérigo Bondoso), +2 deflexão CA / +2 resistência TR vs Bondosos e suprime controle mental contínuo. Modo invertido (inward) e barreira de invocadas aguardam Planar Binding/P3B; selo permanece em Consulta até QA serial real.",
  "magic-circle-against-law":
    "P6-DEFESA runtime: Toque / emanação externa 3 m com LoE e AMF, 10 min/NC, [Caos] (bloqueia Clérigo Ordeiro), +2 deflexão CA / +2 resistência TR vs Ordeiros e suprime controle mental contínuo. Modo invertido (inward) e barreira de invocadas aguardam Planar Binding/P3B; selo permanece em Consulta até QA serial real.",
  "spell-immunity-greater":
    "P6-DEFESA runtime: Toque, 10 min/NC, RM imbatível contra floor(NC/4) magias nomeadas <= 8º círculo com RM: Sim e exclusão mútua estrita com Imunidade à Magia no mesmo alvo. Distinção fina entre SLA de item vs Su/Ex em habilidades externas aguarda metadado de proveniência; selo permanece em Consulta até QA serial real.",
  "mind-blank":
    "P6-DEFESA runtime: Curto, 24 h fixas, imunidade real (ignora RM) contra todos os efeitos [Afeta a Mente] e medo em combate/Ficha Viva. Bloqueio de vidência/adivinhação (P5) e política de mesa para Ver o Invisível/Visão da Verdade aguardam P5; selo permanece em Consulta até QA serial real.",
};

function buildP0CoverageRecord(spellId: string): SpellCoverageRecord {
  const canonical = canonicalizeSpellId(spellId);
  const route = getSpellExecutionRoute(canonical);
  const catalogSupport = getHonestCatalogSupportForSpell(canonical);
  const executable = isSpellRuntimeExecutable(canonical);
  const def = SPELLS.find((s) => s.id === canonical);
  const variableRangeScaling = Boolean(
    def?.rangeSpec &&
      (def.rangeSpec.kind === "close" ||
        def.rangeSpec.kind === "medium" ||
        def.rangeSpec.kind === "long"),
  );

  if (route === "glossary-entry") {
    return {
      spellId: canonical,
      contractVersion: SPELL_RUNTIME_CONTRACT_VERSION,
      route,
      catalogSupport: "reference",
      executable: false,
      exactPreparedDebit: false,
      variableRangeScaling: false,
      rulesReviewed: true,
      surfaces: {
        arenaLocal: "not-applicable",
        arenaOnline: "not-applicable",
        story: "not-applicable",
        gmMesaCombat: "not-applicable",
        gmMesaExploration: "not-applicable",
        mcpCopilot: "not-applicable",
        grimoire: "not-applicable",
      },
      limitationsPt: P0_SPECIFIC_LIMITATIONS[canonical] ?? null,
      evidenceTests: ["lib/rules/spells/p0-runtime-contract.test.tsx"],
    };
  }

  if (route === "anyspell-preparation") {
    return {
      spellId: canonical,
      contractVersion: SPELL_RUNTIME_CONTRACT_VERSION,
      route,
      catalogSupport: "reference",
      executable: false,
      exactPreparedDebit: true,
      variableRangeScaling: false,
      rulesReviewed: true,
      surfaces: {
        arenaLocal: "not-applicable",
        arenaOnline: "not-applicable",
        story: "not-applicable",
        gmMesaCombat: "not-applicable",
        gmMesaExploration: "automated",
        mcpCopilot: "reference",
        grimoire: "automated",
      },
      limitationsPt: P0_SPECIFIC_LIMITATIONS[canonical] ?? null,
      evidenceTests: [
        "lib/rules/anyspell.test.ts",
        "lib/server/gm-campaign/anyspell-db.test.ts",
        "lib/rules/spells/p0-runtime-contract.test.tsx",
      ],
    };
  }

  const isUnpromotedRuntime = (RUNTIME_UNPROMOTED_REFERENCE_SPELL_IDS as readonly string[]).includes(canonical);
  const combatSurfaceStatus: SpellSurfaceStatus = !executable ? "reference" : isUnpromotedRuntime
    ? "partial"
    : catalogSupport === "partial"
      ? "partial"
      : "automated";
  const explorationStatus: SpellSurfaceStatus = executable && SCENE_EXPLORATION_BUFF_IDS.has(canonical)
    ? catalogSupport === "partial"
      ? "partial"
      : "automated"
    : "reference";

  const evidenceTests = new Set<string>(
    (canonical === "expeditious-retreat" || canonical === "false-life")
      ? ["lib/rules/spells/self-buffs-runtime.test.ts"]
      : ["daze-monster", "power-word-blind", "power-word-stun"].includes(canonical)
      ? ["lib/rules/spells/single-condition-spells.test.ts"]
      : canonical === "vigorous-circle" || canonical === "vigor-lesser"
      ? ["lib/rules/spells/vigorous-circle/runtime.test.ts"]
      : canonical === "find-traps"
      ? ["lib/campaign/exploration/exploration.test.ts"]
      : canonical === "regenerate"
      ? ["lib/rules/spells/p8-utility/p8-regenerate-runtime.test.ts"]
      : P7_CONTROL_SPELL_SET.has(canonical)
      ? ["lib/rules/spells/p7-control/p7-control-runtime-integration.test.ts", "lib/rules/spells/p7-control/p7-laughter-runtime.test.ts", "lib/rules/spells/p7-control/p7-waves-runtime.test.ts"]
      : P6_DEFENSE_SPELL_SET.has(canonical)
      ? [
          "lib/rules/spells/p6-defenses/p6-defenses.test.ts",
          "lib/rules/spells/p6-defenses/p6-defenses-runtime-integration.test.tsx",
        ]
      : P6_BUFFS_SPELL_SET.has(canonical)
      ? [
          "lib/rules/spells/p6-mass-buffs/p6-mass-buffs.test.ts",
          "lib/rules/spells/p6-mass-buffs/p6-buffs-runtime-integration.test.tsx",
        ]
      : P6_DAMAGE_SPELL_SET.has(canonical)
      ? [
          "lib/rules/spells/p6-damage/p6-damage.test.ts",
          "lib/rules/spells/p6-damage/p6-runtime-integration.test.tsx",
        ]
      : R2_INFLICT_MASS_SET.has(canonical)
      ? [
          "lib/rules/spells/r2-damage/r2-damage.test.ts",
          "lib/rules/spells/r2-damage/r2-runtime-integration.test.tsx",
        ]
      : P2_SPELL_SET.has(canonical)
      ? [
          "lib/rules/spells/p2-cloud-ai-spells.test.tsx",
          "lib/server/gm-campaign/p2-spells-db.test.ts",
        ]
      : P1B_SPELL_SET.has(canonical)
        ? [
            "lib/rules/spells/p1b-healing-dispel.test.tsx",
            "lib/server/gm-campaign/p1b-spells-db.test.ts",
          ]
        : P1A_SPELL_SET.has(canonical)
          ? [
              "lib/rules/spells/p1a-ramza-summit.test.tsx",
              "lib/server/gm-campaign/p1a-spells-db.test.ts",
            ]
          : ["lib/rules/spells/p0-runtime-contract.test.tsx"],
  );
  if(canonical==="finger-of-death"||canonical==="power-word-kill")evidenceTests.add("lib/rules/spells/instant-death.test.ts");
  if(canonical==="draconic-polymorph"){evidenceTests.add("lib/rules/spells/draconic-polymorph/draconic-polymorph-runtime.test.tsx");evidenceTests.add("lib/server/gm-campaign/draconic-polymorph-db.test.ts");}
  if(canonical==="spell-jump"||canonical==="remove-curse")evidenceTests.add("lib/rules/spells/self-utility.test.ts");
  if (canonical === "flame-strike") {
    evidenceTests.add("lib/rules/spells/r2-damage/r2-damage.test.ts");
    evidenceTests.add("lib/rules/spells/r2-damage/r2-runtime-integration.test.tsx");
  }
  if (route === "vision") {
    evidenceTests.add("lib/rules/vision.test.ts");
    evidenceTests.add("lib/rules/combat-vision.test.ts");
  }
  if (route === "transform") {
    evidenceTests.add("lib/rules/transformation.test.ts");
    evidenceTests.add("lib/rules/anyspell.test.ts");
  }
  if (canonical === "fly" || canonical === "feather-fall" || canonical === "antimagic-field") {
    evidenceTests.add("lib/rules/combat/flight-combat.test.ts");
    evidenceTests.add("lib/game/flight-surfaces.test.ts");
  }
  if (SPELL_EFFECTS[canonical]?.kind === "cure") {
    evidenceTests.add("lib/rules/spells/cleric-cure-conversion.test.ts");
  }
  if (SCENE_EXPLORATION_BUFF_IDS.has(canonical) && !P1A_SPELL_SET.has(canonical) && !P1B_SPELL_SET.has(canonical)) {
    evidenceTests.add("lib/rules/spells/metamagic.test.ts");
    evidenceTests.add("lib/server/gm-campaign/metamagic-db.test.ts");
  }
  if (
    canonical === "spikes" ||
    canonical === "luminous-armor-greater" ||
    canonical === "magic-vestment" ||
    canonical === "magic-circle-against-evil" ||
    canonical === "recitation" ||
    canonical === "righteous-wrath-of-the-faithful" ||
    canonical === "vigor-mass-lesser"
  ) {
    evidenceTests.add("lib/rules/combat/supplement-buff-spells.test.ts");
  }

  const priorityIngress = getPriorityVerifiedIngress(canonical);
  const priorityLimitation = priorityVerifiedLimitationsPt(canonical);
  return {
    spellId: canonical,
    contractVersion: SPELL_RUNTIME_CONTRACT_VERSION,
    route,
    catalogSupport,
    executable,
    exactPreparedDebit: executable,
    variableRangeScaling,
    rulesReviewed: true,
    surfaces: {
      arenaLocal: isNightVerifiedSpellId(canonical) || canonical === "enervation" || canonical === "touch-of-idiocy" || canonical === "ray-of-exhaustion" || canonical === "find-traps" ? "reference" : combatSurfaceStatus,
      arenaOnline: canonical === "enervation" || canonical === "touch-of-idiocy" || canonical === "ray-of-exhaustion" || canonical === "find-traps" ? "reference" : R2_INFLICT_MASS_SET.has(canonical) && executable && catalogSupport === "partial" ? "automated" : combatSurfaceStatus,
      story: isNightVerifiedSpellId(canonical) || canonical === "enervation" || canonical === "touch-of-idiocy" || canonical === "ray-of-exhaustion" ? "reference" : combatSurfaceStatus,
      gmMesaCombat: isNightVerifiedSpellId(canonical) ? (canonical === "draconic-polymorph" ? "partial" : "reference") : canonical === "find-traps" ? "reference" : combatSurfaceStatus,
      gmMesaExploration: explorationStatus,
      mcpCopilot: isNightVerifiedSpellId(canonical) || ["enervation", "touch-of-idiocy", "ray-of-exhaustion", "find-traps", "expeditious-retreat", "false-life", "daze-monster", "power-word-blind", "power-word-stun", "spell-jump", "remove-curse"].includes(canonical) ? "reference" : combatSurfaceStatus,
      grimoire: "automated",
    },
    ...(priorityIngress ? { verifiedPriorityIngress: priorityIngress } : {}),
    limitationsPt: !executable ? ("Conjuração bloqueada por componente/foco obrigatório ainda não validado. " + (P0_SPECIFIC_LIMITATIONS[canonical] ?? "")) : [P0_SPECIFIC_LIMITATIONS[canonical], priorityLimitation].filter(Boolean).join(" ") || null,
    evidenceTests: [...evidenceTests],
  };
}

export const P0_SPELL_COVERAGE_MATRIX: Readonly<Record<string, SpellCoverageRecord>> =
  Object.freeze(
    Object.fromEntries(
      P0_ALL_AUDITED_SPELL_IDS.map((id) => [id, buildP0CoverageRecord(id)]),
    ),
  );

export const P1A_SPELL_COVERAGE_MATRIX: Readonly<Record<string, SpellCoverageRecord>> =
  Object.freeze(
    Object.fromEntries(
      P1A_SPELL_IDS.map((id) => [id, buildP0CoverageRecord(id)]),
    ),
  );

export const P1B_SPELL_COVERAGE_MATRIX: Readonly<Record<string, SpellCoverageRecord>> =
  Object.freeze(
    Object.fromEntries(
      P1B_SPELL_IDS.map((id) => [id, buildP0CoverageRecord(id)]),
    ),
  );

export const P2_SPELL_COVERAGE_MATRIX: Readonly<Record<string, SpellCoverageRecord>> =
  Object.freeze(
    Object.fromEntries(
      P2_SPELL_IDS.map((id) => [id, buildP0CoverageRecord(id)]),
    ),
  );

export const R2_INFLICT_MASS_SPELL_COVERAGE_MATRIX: Readonly<Record<string, SpellCoverageRecord>> =
  Object.freeze(
    Object.fromEntries(
      R2_INFLICT_MASS_IDS.map((id) => [id, buildP0CoverageRecord(id)]),
    ),
  );

export const P6_DAMAGE_SPELL_COVERAGE_MATRIX: Readonly<Record<string, SpellCoverageRecord>> =
  Object.freeze(
    Object.fromEntries(
      P6_DAMAGE_RUNTIME_SPELL_IDS.map((id) => [id, buildP0CoverageRecord(id)]),
    ),
  );

export const P6_BUFFS_SPELL_COVERAGE_MATRIX: Readonly<Record<string, SpellCoverageRecord>> =
  Object.freeze(
    Object.fromEntries(
      P6_BUFFS_RUNTIME_SPELL_IDS.map((id) => [id, buildP0CoverageRecord(id)]),
    ),
  );

export const P6_DEFENSE_SPELL_COVERAGE_MATRIX: Readonly<Record<string, SpellCoverageRecord>> =
  Object.freeze(
    Object.fromEntries(
      P6_DEFENSE_RUNTIME_SPELL_IDS.map((id) => [id, buildP0CoverageRecord(id)]),
    ),
  );

export const ALL_SPELL_COVERAGE_MATRIX: Readonly<Record<string, SpellCoverageRecord>> =
  Object.freeze(
    Object.fromEntries(
      ALL_AUDITED_SPELL_IDS.map((id) => [id, buildP0CoverageRecord(id)]),
    ),
  );

export function getP0SpellCoverage(spellId: string): SpellCoverageRecord | null {
  return P0_SPELL_COVERAGE_MATRIX[canonicalizeSpellId(spellId)] ?? null;
}

export function getSpellCoverage(spellId: string): SpellCoverageRecord | null {
  return ALL_SPELL_COVERAGE_MATRIX[canonicalizeSpellId(spellId)] ?? null;
}

export interface P0CoverageSummary {
  contractVersion: typeof SPELL_RUNTIME_CONTRACT_VERSION;
  totalAuditedP0: number;
  playableRuntimeCount: number;
  anyspellPreparationCount: number;
  nonPlayableGlossaryCount: number;
  exactPreparedDebitCount: number;
  variableRangeScalingCount: number;
  byCatalogSupport: Record<SupportLevel, number>;
  byRoute: Record<SpellExecutionRoute, number>;
}

function summarizeRecords(records: readonly SpellCoverageRecord[]): P0CoverageSummary {
  const byCatalogSupport: Record<SupportLevel, number> = {
    automated: 0,
    partial: 0,
    manual: 0,
    reference: 0,
  };
  const byRoute: Record<SpellExecutionRoute, number> = {
    "spell-effects": 0,
    vision: 0,
    transform: 0,
    "anyspell-preparation": 0,
    "glossary-entry": 0,
    "reference-only": 0,
  };
  let exactPreparedDebitCount = 0;
  let variableRangeScalingCount = 0;
  for (const r of records) {
    byCatalogSupport[r.catalogSupport] += 1;
    byRoute[r.route] += 1;
    if (r.exactPreparedDebit && r.executable) exactPreparedDebitCount += 1;
    if (r.variableRangeScaling) variableRangeScalingCount += 1;
  }
  return {
    contractVersion: SPELL_RUNTIME_CONTRACT_VERSION,
    totalAuditedP0: records.length,
    playableRuntimeCount: records.filter((r) => r.executable).length,
    anyspellPreparationCount: ANYSPELL_PREPARATION_SPELL_IDS.length,
    nonPlayableGlossaryCount: NON_PLAYABLE_SPELL_GLOSSARY_IDS.length,
    exactPreparedDebitCount,
    variableRangeScalingCount,
    byCatalogSupport,
    byRoute,
  };
}

export function summarizeP0SpellCoverage(): P0CoverageSummary {
  return summarizeRecords(Object.values(P0_SPELL_COVERAGE_MATRIX));
}

export function summarizeAllSpellCoverage(): P0CoverageSummary & {
  totalAudited: number;
  p1aCount: number;
  p1bCount: number;
  p2Count: number;
  r2InflictMassCount: number;
  p6DamageCount: number;
  p6BuffsCount: number;
  p6DefenseCount: number;
} {
  const base = summarizeRecords(Object.values(ALL_SPELL_COVERAGE_MATRIX));
  return {
    ...base,
    totalAudited: base.totalAuditedP0,
    p1aCount: P1A_SPELL_IDS.length,
    p1bCount: P1B_SPELL_IDS.length,
    p2Count: P2_SPELL_IDS.length,
    r2InflictMassCount: R2_INFLICT_MASS_IDS.length,
    p6DamageCount: P6_DAMAGE_RUNTIME_SPELL_IDS.length,
    p6BuffsCount: P6_BUFFS_RUNTIME_SPELL_IDS.length,
    p6DefenseCount: P6_DEFENSE_RUNTIME_SPELL_IDS.length,
  };
}
