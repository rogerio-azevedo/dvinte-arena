import { getPriorityVerifiedIngress, nightVerifiedSupportedModes, priorityVerifiedLimitationsPt } from "@/lib/rules/spells/verified-priority-ingress";
import fs from "node:fs";
import { R2_INFLICT_MASS_IDS, R2_MASS_ARENA_ONLINE_QA_LIMITATION_PT } from "@/lib/rules/spells/r2-damage/types";
import path from "node:path";
import { DESCRIPTOR_PT, SCHOOL_PT } from "@/lib/data/compendium/glossary";
import {
  COMPENDIUM_RULESET,
  COMPENDIUM_RULES_VERSION,
  SRD_UPSTREAM_SOURCE,
} from "@/lib/data/compendium/legal";
import {
  SpellEntrySchema,
  type SpellEntry,
  type SupportLevel,
} from "@/lib/data/compendium/schema";
import { SPELL_NAMES_PT, TRANSLATIONS_PT_BR } from "../translations/pt-br";
import { slugify } from "./shared";

interface LegacySpellMeta {
  namePt: string;
  summaryPt: string;
  support: SupportLevel;
  limitationsPt?: string;
  effectRef: string;
  legacyCombat: {
    target: "enemy" | "ally" | "self" | "area";
    rangeFeet: number;
    shape?: "cone" | "burst" | "line";
    radiusFeet?: number;
  };
}

/**
 * As 57 magias executadas pelo motor de combate atual (`lib/rules/combat/engine.ts` + `lib/rules/spells/effects.ts`).
 * Nenhuma outra magia recebe selo `automated` ou `partial` sem implementação + teste no motor.
 */
const LEGACY_ENGINE_SPELLS: Readonly<Record<string, LegacySpellMeta>> = {
  "daze-monster": {
    namePt: "Pasmar Monstro", summaryPt: "Criatura viva de até 6 DV fica pasma por 1 rodada. Vontade anula, RM Sim.",
    support: "partial", effectRef: "spell.enchantment.daze-monster", legacyCombat: {target:"enemy",rangeFeet:100},
    limitationsPt: "Combate testado no motor; browser/PG, exploração e antimagia contínua pendentes.",
  },
  "power-word-blind": {
    namePt: "Palavra de Poder: Cegar", summaryPt: "Cegueira: até 50 PV permanente, 51–100 por 1d4+1 minutos, 101–200 por 1d4+1 rodadas. RM Sim, sem TR.",
    support: "partial", effectRef: "spell.enchantment.power-word-blind", legacyCombat: {target:"enemy",rangeFeet:25},
    limitationsPt: "Combate testado no motor; browser/PG, exploração e antimagia contínua pendentes.",
  },
  "power-word-stun": {
    namePt: "Palavra de Poder: Atordoar", summaryPt: "Atordoamento: até 50 PV 4d4 rodadas, 51–100 2d4, 101–150 1d4. RM Sim, sem TR.",
    support: "partial", effectRef: "spell.enchantment.power-word-stun", legacyCombat: {target:"enemy",rangeFeet:25},
    limitationsPt: "Combate testado no motor; browser/PG, exploração e antimagia contínua pendentes.",
  },
  "expeditious-retreat": {
    namePt: "Recuo Acelerado", summaryPt: "+30 pés de melhoria ao deslocamento terrestre, 1 min/NC. Não altera voo ou outros deslocamentos.",
    support: "partial", effectRef: "spell.transmutation.expeditious-retreat", legacyCombat: {target:"self",rangeFeet:0},
    limitationsPt: "Combate testado no motor; homologação browser/PG, exploração e antimagia pendentes.",
  },
  "false-life": {
    namePt: "Vitalidade Ilusória", summaryPt: "1d10 + NC (máx. +10) PV temporários, 1 hora/NC ou até consumo. Não cura PV reais.",
    support: "partial", effectRef: "spell.necromancy.false-life", legacyCombat: {target:"self",rangeFeet:0},
    limitationsPt: "Combate testado no motor; homologação browser/PG, exploração e antimagia pendentes.",
  },
  "divine-power": {
    namePt:"Poder Divino",
    summaryPt:"BBA igual ao nível de personagem, +6 de melhoria em Força e 1 PV temporário por NC; 1 rodada/NC.",
    support:"automated",
    effectRef:"spell.evocation.divine-power",
    legacyCombat:{target:"self",rangeFeet:0},
  },
  "divine-favor": {
    namePt: "Favor Divino",
    summaryPt: "Bônus de sorte +1 por 3 NC (mín. +1, máx. +3) em ataque e dano de arma; 1 minuto. Não aumenta dano de magia.",
    support: "automated",
    effectRef: "spell.evocation.divine-favor",
    legacyCombat: {target:"self",rangeFeet:0},
  },
  "magic-missile": {
    namePt: "Mísseis Mágicos",
    summaryPt: "1d4+1 de dano de energia, acerto automático.",
    support: "automated",
    effectRef: "spell.evocation.magic-missile",
    legacyCombat: { target: "enemy", rangeFeet: 100 },
  },
  sleep: {
    namePt: "Sono",
    summaryPt: "Adormece 4 DV de criaturas vivas a até 3 m do alvo. Vontade anula.",
    support: "automated",
    effectRef: "spell.enchantment.sleep",
    legacyCombat: { target: "area", rangeFeet: 100, shape: "burst", radiusFeet: 10 },
  },
  "color-spray": {
    namePt: "Leque Cromático",
    summaryPt: "Cone de 4,5 m. Vontade anula: até 2 DV cai inconsciente, até 4 DV fica atordoado.",
    support: "automated",
    effectRef: "spell.illusion.color-spray",
    legacyCombat: { target: "area", rangeFeet: 15, shape: "cone" },
  },
  "burning-hands": {
    namePt: "Mãos Flamejantes",
    summaryPt: "Cone de 4,5 m. 1d4 de fogo por nível de conjurador, Reflexos reduz à metade.",
    support: "automated",
    effectRef: "spell.evocation.burning-hands",
    legacyCombat: { target: "area", rangeFeet: 15, shape: "cone" },
  },
  "mage-armor": {
    namePt: "Armadura Arcana",
    summaryPt: "+4 de bônus de armadura.",
    support: "automated",
    effectRef: "spell.conjuration.mage-armor",
    legacyCombat: { target: "ally", rangeFeet: 5 },
  },
  shield: {
    namePt: "Escudo Arcano",
    summaryPt: "+4 de bônus de escudo na CA e bloqueia Mísseis Mágicos.",
    support: "automated",
    effectRef: "spell.abjuration.shield",
    legacyCombat: { target: "self", rangeFeet: 0 },
  },
  "ray-of-frost": {
    namePt: "Raio de Gelo",
    summaryPt: "1d3 de dano de frio, ataque de toque à distância.",
    support: "automated",
    effectRef: "spell.evocation.ray-of-frost",
    legacyCombat: { target: "enemy", rangeFeet: 25 },
  },
  "cure-light-wounds": {
    namePt: "Curar Ferimentos Leves",
    summaryPt: "Cura 1d8 + nível de conjurador (máx. +5).",
    support: "automated",
    effectRef: "spell.conjuration.cure-light-wounds",
    legacyCombat: { target: "ally", rangeFeet: 5 },
  },
  bless: {
    namePt: "Bênção",
    summaryPt: "+1 de moral em jogadas de ataque e resistências contra medo (1 min/NC).",
    support: "automated",
    effectRef: "spell.enchantment.bless",
    legacyCombat: { target: "ally", rangeFeet: 50 },
  },
  "disrupt-undead": {
    namePt: "Romper Mortos-Vivos",
    summaryPt: "1d6 de dano positivo em mortos-vivos.",
    support: "automated",
    effectRef: "spell.necromancy.disrupt-undead",
    legacyCombat: { target: "enemy", rangeFeet: 25 },
  },
  "acid-splash": {
    namePt: "Raio de Ácido",
    summaryPt: "1d3 de dano de ácido, ataque de toque à distância.",
    support: "automated",
    effectRef: "spell.conjuration.acid-splash",
    legacyCombat: { target: "enemy", rangeFeet: 25 },
  },
  daze: {
    namePt: "Pasmar",
    summaryPt: "Humanoide de até 4 DV perde o próximo turno. Vontade anula.",
    support: "automated",
    effectRef: "spell.enchantment.daze",
    legacyCombat: { target: "enemy", rangeFeet: 25 },
  },
  resistance: {
    namePt: "Resistência",
    summaryPt: "+1 em todos os testes de resistência.",
    support: "automated",
    effectRef: "spell.abjuration.resistance",
    legacyCombat: { target: "ally", rangeFeet: 5 },
  },
  "touch-of-fatigue": {
    namePt: "Toque da Fadiga",
    summaryPt: "Ataque de toque. Fortitude anula ou alvo fica fatigado (1 rodada/NC).",
    support: "automated",
    effectRef: "spell.necromancy.touch-of-fatigue",
    legacyCombat: { target: "enemy", rangeFeet: 5 },
  },
  "shocking-grasp": {
    namePt: "Toque Chocante",
    summaryPt: "1d6 de eletricidade por nível (máx. 5d6), ataque de toque.",
    support: "automated",
    effectRef: "spell.evocation.shocking-grasp",
    legacyCombat: { target: "enemy", rangeFeet: 5 },
  },
  "scorching-ray": {
    namePt: "Raio Ardente",
    summaryPt: "4d6 de fogo por raio (1 raio; 2 em NC 7; 3 em NC 11), ataque de toque à distância.",
    support: "automated",
    effectRef: "spell.evocation.scorching-ray",
    legacyCombat: { target: "enemy", rangeFeet: 25 },
  },
  "bulls-strength": {
    namePt: "Força do Touro",
    summaryPt: "+4 de Força.",
    support: "automated",
    effectRef: "spell.transmutation.bulls-strength",
    legacyCombat: { target: "ally", rangeFeet: 5 },
  },
  "cure-minor-wounds": {
    namePt: "Curar Ferimentos Mínimos",
    summaryPt: "Cura 1 ponto de vida.",
    support: "automated",
    effectRef: "spell.conjuration.cure-minor-wounds",
    legacyCombat: { target: "ally", rangeFeet: 5 },
  },
  "shield-of-faith": {
    namePt: "Escudo da Fé",
    summaryPt: "+2 de deflexão na CA (+1 a cada 6 NC, máx. +5 em NC 18).",
    support: "automated",
    effectRef: "spell.abjuration.shield-of-faith",
    legacyCombat: { target: "ally", rangeFeet: 5 },
  },
  "inflict-light-wounds": {
    namePt: "Infligir Ferimentos Leves",
    summaryPt: "Toque, 1d8 + nível. Vontade reduz à metade.",
    support: "automated",
    effectRef: "spell.necromancy.inflict-light-wounds",
    legacyCombat: { target: "enemy", rangeFeet: 5 },
  },
  "cure-moderate-wounds": {
    namePt: "Curar Ferimentos Moderados",
    summaryPt: "Cura 2d8 + nível de conjurador (máx. +10).",
    support: "automated",
    effectRef: "spell.conjuration.cure-moderate-wounds",
    legacyCombat: { target: "ally", rangeFeet: 5 },
  },
  fireball: {
    namePt: "Bola de Fogo",
    summaryPt: "Explosão de 6 m. 1d6 de fogo por nível (máx. 10d6). Reflexos reduz à metade.",
    support: "partial",
    limitationsPt:
      "Dano em área (1d6/NC máx. 10d6), Reflexos metade, Evasão e RM são automáticos; detecção de fresta estreita, incêndio de objetos e derretimento de metais são arbitrados pelo mestre.",
    effectRef: "spell.evocation.fireball",
    legacyCombat: { target: "area", rangeFeet: 400, shape: "burst", radiusFeet: 20 },
  },
  "ice-storm": {
    namePt: "Tempestade Glacial",
    summaryPt: "Cilindro de 6 m. 3d6 concussão + 2d6 frio (sem TR) e cria terreno difícil por 1 rodada.",
    support: "automated",
    effectRef: "spell.evocation.ice-storm",
    legacyCombat: { target: "area", rangeFeet: 400, shape: "burst", radiusFeet: 20 },
  },
  "cone-of-cold": {
    namePt: "Cone Glacial",
    summaryPt: "Cone de 18 m. 1d6 de frio por nível (máx. 15d6). Reflexos reduz à metade.",
    support: "automated",
    effectRef: "spell.evocation.cone-of-cold",
    legacyCombat: { target: "area", rangeFeet: 60, shape: "cone" },
  },
  "cure-serious-wounds": {
    namePt: "Curar Ferimentos Graves",
    summaryPt: "Cura 3d8 + nível de conjurador (máx. +15).",
    support: "automated",
    effectRef: "spell.conjuration.cure-serious-wounds",
    legacyCombat: { target: "ally", rangeFeet: 5 },
  },
  "cure-critical-wounds": {
    namePt: "Curar Ferimentos Críticos",
    summaryPt: "Cura 4d8 + nível de conjurador (máx. +20).",
    support: "automated",
    effectRef: "spell.conjuration.cure-critical-wounds",
    legacyCombat: { target: "ally", rangeFeet: 5 },
  },
  "flame-strike": {
    namePt: "Coluna de Chamas",
    summaryPt: "Cilindro de 3 m. 1d6 por nível (máx. 15d6), metade fogo. Reflexos reduz à metade.",
    support: "automated",
    effectRef: "spell.evocation.flame-strike",
    legacyCombat: { target: "area", rangeFeet: 100, shape: "burst", radiusFeet: 10 },
  },
  // === Fase 5: 30 novas magias automatizadas ===
  "lightning-bolt": {
    namePt: "Relâmpago",
    summaryPt: "Linha de 36 m. 1d6 de eletricidade por nível (máx. 10d6). Reflexos reduz à metade.",
    support: "automated",
    effectRef: "spell.evocation.lightning-bolt",
    legacyCombat: { target: "area", rangeFeet: 120, shape: "line" },
  },
  "chain-lightning": {
    namePt: "Corrente de Relâmpagos",
    summaryPt: "1d6/NC de eletricidade (máx. 20d6) no alvo primário e metade nos secundários próximos. Reflexos metade.",
    support: "automated",
    effectRef: "spell.evocation.chain-lightning",
    legacyCombat: { target: "enemy", rangeFeet: 400 },
  },
  "sound-burst": {
    namePt: "Explosão Sonora",
    summaryPt: "Explosão de 3 m. 1d8 sônico e Fortitude nega atordoamento por 1 rodada.",
    support: "automated",
    effectRef: "spell.evocation.sound-burst",
    legacyCombat: { target: "area", rangeFeet: 25, shape: "burst", radiusFeet: 10 },
  },
  "acid-arrow": {
    namePt: "Flecha Ácida",
    summaryPt: "Toque à distância: 2d4 de ácido imediato + 2d4 por rodada (1 + 1 a cada 3 NC).",
    support: "automated",
    effectRef: "spell.conjuration.acid-arrow",
    legacyCombat: { target: "enemy", rangeFeet: 400 },
  },
  "vampiric-touch": {
    namePt: "Toque Vampírico",
    summaryPt: "Toque: 1d6 a cada 2 NC (máx. 10d6) e concede PV temporários iguais ao dano.",
    support: "automated",
    effectRef: "spell.necromancy.vampiric-touch",
    legacyCombat: { target: "enemy", rangeFeet: 5 },
  },
  "ray-of-enfeeblement": {
    namePt: "Raio do Enfraquecimento",
    summaryPt: "Toque à distância: reduz Força do alvo em 1d6 + 1 a cada 2 NC (máx. +5).",
    support: "automated",
    effectRef: "spell.necromancy.ray-of-enfeeblement",
    legacyCombat: { target: "enemy", rangeFeet: 25 },
  },
  "inflict-moderate-wounds": {
    namePt: "Infligir Ferimentos Moderados",
    summaryPt: "Toque, 2d8 + nível (máx. +10). Vontade reduz à metade.",
    support: "automated",
    effectRef: "spell.necromancy.inflict-moderate-wounds",
    legacyCombat: { target: "enemy", rangeFeet: 5 },
  },
  "inflict-serious-wounds": {
    namePt: "Infligir Ferimentos Graves",
    summaryPt: "Toque, 3d8 + nível (máx. +15). Vontade reduz à metade.",
    support: "automated",
    effectRef: "spell.necromancy.inflict-serious-wounds",
    legacyCombat: { target: "enemy", rangeFeet: 5 },
  },
  "inflict-critical-wounds": {
    namePt: "Infligir Ferimentos Críticos",
    summaryPt: "Toque, 4d8 + nível (máx. +20). Vontade reduz à metade.",
    support: "automated",
    effectRef: "spell.necromancy.inflict-critical-wounds",
    legacyCombat: { target: "enemy", rangeFeet: 5 },
  },
  barkskin: {
    namePt: "Pele de Árvore",
    summaryPt: "+2 de melhoria na armadura natural (+3 em NC 6, +4 em NC 9, +5 em NC 12+).",
    support: "automated",
    effectRef: "spell.transmutation.barkskin",
    legacyCombat: { target: "ally", rangeFeet: 5 },
  },
  "cats-grace": {
    namePt: "Agilidade do Gato",
    summaryPt: "+4 de melhoria em Destreza (1 min/NC).",
    support: "automated",
    effectRef: "spell.transmutation.cats-grace",
    legacyCombat: { target: "ally", rangeFeet: 5 },
  },
  "bears-endurance": {
    namePt: "Vigor do Urso",
    summaryPt: "+4 de melhoria em Constituição (1 min/NC).",
    support: "automated",
    effectRef: "spell.transmutation.bears-endurance",
    legacyCombat: { target: "ally", rangeFeet: 5 },
  },
  "foxs-cunning": {
    namePt: "Astúcia da Raposa",
    summaryPt: "+4 de melhoria em Inteligência (1 min/NC).",
    support: "automated",
    effectRef: "spell.transmutation.foxs-cunning",
    legacyCombat: { target: "ally", rangeFeet: 5 },
  },
  "owls-wisdom": {
    namePt: "Sabedoria da Coruja",
    summaryPt: "+4 de melhoria em Sabedoria (1 min/NC).",
    support: "automated",
    effectRef: "spell.transmutation.owls-wisdom",
    legacyCombat: { target: "ally", rangeFeet: 5 },
  },
  "eagles-splendor": {
    namePt: "Esplendor da Águia",
    summaryPt: "+4 de melhoria em Carisma (1 min/NC).",
    support: "automated",
    effectRef: "spell.transmutation.eagles-splendor",
    legacyCombat: { target: "ally", rangeFeet: 5 },
  },
  haste: {
    namePt: "Velocidade",
    summaryPt: "Aliados próximos ganham +1 ataque/CA/Reflexos, +9 m de deslocamento e +1 ataque no ataque total.",
    support: "automated",
    effectRef: "spell.transmutation.haste",
    legacyCombat: { target: "ally", rangeFeet: 25 },
  },
  heroism: {
    namePt: "Heroísmo",
    summaryPt: "+2 de moral em ataques e testes de resistência (10 min/NC).",
    support: "automated",
    effectRef: "spell.enchantment.heroism",
    legacyCombat: { target: "ally", rangeFeet: 5 },
  },
  aid: {
    namePt: "Ajuda",
    summaryPt: "+1 moral em ataque/vs medo e 1d8 + NC (máx. +10) PV temporários.",
    support: "automated",
    effectRef: "spell.enchantment.aid",
    legacyCombat: { target: "ally", rangeFeet: 5 },
  },
  prayer: {
    namePt: "Oração",
    summaryPt: "Aliados a até 12 m recebem +1 sorte em ataques/TR; inimigos sofrem −1.",
    support: "automated",
    effectRef: "spell.enchantment.prayer",
    legacyCombat: { target: "self", rangeFeet: 0 },
  },
  "spell-heal": {
    namePt: "Cura Completa",
    summaryPt: "Cura 10 PV por NC (máx. 150) e remove fadiga, medo, paralisia e dano de atributo.",
    support: "automated",
    effectRef: "spell.conjuration.heal",
    legacyCombat: { target: "ally", rangeFeet: 5 },
  },
  "cause-fear": {
    namePt: "Causar Medo",
    summaryPt: "Criatura viva até 5 DV: Vontade parcial (assustado 1d4 rodadas ou abalado 1 rodada).",
    support: "automated",
    effectRef: "spell.necromancy.cause-fear",
    legacyCombat: { target: "enemy", rangeFeet: 25 },
  },
  fear: {
    namePt: "Medo",
    summaryPt: "Cone de 9 m: Vontade parcial (apavorado por NC rodadas ou abalado 1 rodada).",
    support: "automated",
    effectRef: "spell.necromancy.fear",
    legacyCombat: { target: "area", rangeFeet: 30, shape: "cone" },
  },
  bane: {
    namePt: "Perdição",
    summaryPt: "Inimigos em explosão sofrem −1 em ataques e contra medo. Vontade anula.",
    support: "automated",
    effectRef: "spell.enchantment.bane",
    legacyCombat: { target: "area", rangeFeet: 50, shape: "burst", radiusFeet: 50 },
  },
  "hold-person": {
    namePt: "Imobilizar Pessoa",
    summaryPt: "Humanoide fica paralisado por 1 rodada/NC. Vontade anula.",
    support: "automated",
    effectRef: "spell.enchantment.hold-person",
    legacyCombat: { target: "enemy", rangeFeet: 100 },
  },
  slow: {
    namePt: "Lentidão",
    summaryPt: "Inimigos em área sofrem −1 ataque/CA/Ref, metade do deslocamento e 1 ação/turno. Vontade anula.",
    support: "automated",
    effectRef: "spell.transmutation.slow",
    legacyCombat: { target: "area", rangeFeet: 25, shape: "burst", radiusFeet: 15 },
  },
  web: {
    namePt: "Teia",
    summaryPt: "Explosão de 6 m cria zona de teia e enreda inimigos (Reflexos anula).",
    support: "automated",
    effectRef: "spell.conjuration.web",
    legacyCombat: { target: "area", rangeFeet: 100, shape: "burst", radiusFeet: 20 },
  },
  entangle: {
    namePt: "Constrição",
    summaryPt: "Explosão de 6 m cria terreno difícil e enreda inimigos (Reflexos anula).",
    support: "automated",
    effectRef: "spell.transmutation.entangle",
    legacyCombat: { target: "area", rangeFeet: 400, shape: "burst", radiusFeet: 20 },
  },
  "dispel-magic": {
    namePt: "Dissipar Magia",
    summaryPt: "Teste de NC (1d20 + máx. 10 vs 11 + NC) para dissipar efeitos mágicos ativos no alvo.",
    support: "automated",
    effectRef: "spell.abjuration.dispel-magic",
    legacyCombat: { target: "enemy", rangeFeet: 100 },
  },
  "remove-fear": {
    namePt: "Remover Medo",
    summaryPt: "Remove medo de aliados próximos e concede +4 moral contra medo.",
    support: "automated",
    effectRef: "spell.abjuration.remove-fear",
    legacyCombat: { target: "ally", rangeFeet: 25 },
  },
  "neutralize-poison": {
    namePt: "Neutralizar Veneno",
    summaryPt: "Neutraliza efeitos de veneno ativos no alvo tocado.",
    support: "automated",
    effectRef: "spell.conjuration.neutralize-poison",
    legacyCombat: { target: "ally", rangeFeet: 5 },
  },
  // === Buffs táticos SRD 3.5 promovidos ao motor ===
  "magic-vestment": {
    namePt: "Vestimenta Mágica",
    summaryPt:
      "Concede +1 de melhoria a cada 4 NC (máx. +5) na CA de armadura, roupa comum ou escudo tocado (1 hora/NC).",
    support: "partial",
    limitationsPt:
      "Melhoria +1 a cada 4 NC (máx. +5) aplicada em armadura/roupa ou escudo sem empilhar com melhoria pré-existente (alterna automaticamente para o escudo na segunda conjuração sobre o mesmo alvo ou via escolha explícita) é automática; aplicação em peças soltas no chão fica para arbitragem do Mestre.",
    effectRef: "spell.transmutation.magic-vestment",
    legacyCombat: { target: "ally", rangeFeet: 5 },
  },
  "magic-circle-against-evil": {
    namePt: "Círculo Mágico contra o Mal",
    summaryPt:
      "Aura de 3 m ao redor do alvo: +2 deflexão na CA e +2 resistência nos TRs contra criaturas Malignas (10 min/NC).",
    support: "partial",
    limitationsPt:
      "Aura de 3 m ao redor do alvo com +2 de deflexão na CA e +2 de resistência nos TRs contra criaturas Malignas (identificadas pela tendência ou morto-vivo/subtipo Evil, sem empilhar com deflexão/resistência maiores) é automática; barreira contra criaturas invocadas, supressão de controle mental contínuo e diagrama invertido ficam a critério do Mestre.",
    effectRef: "spell.abjuration.magic-circle-against-evil",
    legacyCombat: { target: "ally", rangeFeet: 5 },
  },
};

/**
 * Mapeamento de magias SRD pertencentes aos domínios variantes já suportados (Complete Divine / Spell Compendium),
 * garantindo que buscas e filtros do Compêndio/Grimório listem corretamente cada domínio.
 */
const VARIANT_DOMAIN_SRD_MAP: Readonly<Record<string, Readonly<Record<string, number>>>> = {
  "detect-chaos": { "domain:inquisition": 1 },
  "zone-of-truth": { "domain:inquisition": 2 },
  "detect-thoughts": { "domain:inquisition": 3 },
  "discern-lies": { "domain:inquisition": 4 },
  "true-seeing": { "domain:inquisition": 5 },
  "geas-quest": { "domain:inquisition": 6 },
  dictum: { "domain:inquisition": 7 },
  "shield-of-law": { "domain:inquisition": 8 },
  imprisonment: { "domain:inquisition": 9 },
  "disrupt-undead": { "domain:glory": 1 },
  "bless-weapon": { "domain:glory": 2 },
  "searing-light": { "domain:glory": 3 },
  "holy-smite": { "domain:glory": 4 },
  "holy-sword": { "domain:glory": 5 },
  sunbeam: { "domain:glory": 7 },
  gate: { "domain:glory": 9 },
  sunburst: { "domain:purification": 8 },
  "mage-armor": { "domain:spell": 1 },
  silence: { "domain:spell": 2 },
  "mnemonic-enhancer": { "domain:spell": 4 },
  "break-enchantment": { "domain:spell": 5 },
  "limited-wish": { "domain:spell": 7 },
  "antimagic-field": { "domain:spell": 8 },
  "mages-disjunction": { "domain:spell": 9 },
};

/**
 * Magias suplementares de D&D 3.5 (Spell Compendium e Book of Exalted Deeds) em texto mecânico próprio PT-BR,
 * devidamente segregadas da licença OGL 1.0a (`editionScope: "dvinte-variant"` / `non-ogl-supplement-mechanics`).
 */
export function getDvinteVariantSpells(): SpellEntry[] {
  const supplementSource = (collection: string, anchor: string) => ({
    collection,
    file: "scripts/compendium/parsers/spells.ts",
    anchor,
    commit: SRD_UPSTREAM_SOURCE.pinnedCommit,
    license: "non-ogl-supplement-mechanics" as const,
    oglStatus: "mechanics-only-non-ogl" as const,
  });

  return [
    SpellEntrySchema.parse({
      id: "righteous-wrath-of-the-faithful",
      kind: "spell",
      ruleset: COMPENDIUM_RULESET,
      rulesVersion: COMPENDIUM_RULES_VERSION,
      editionScope: "dvinte-variant",
      namePt: "Ira Justa dos Fiéis",
      nameEn: "Righteous Wrath of the Faithful",
      aliases: [
        "righteous wrath of the faithful",
        "ira justa dos fieis",
        "ira justa dos fiéis",
        "furia justa dos fieis",
        "rwotf",
      ],
      tags: ["magia", "enchantment", "mind-affecting", "circulo-5", "spell-compendium", "dvinte-variant"],
      source: supplementSource(
        "Suplemento D&D 3.5 — Spell Compendium, pp. 177–178 (orig. Complete Divine, p. 178; apenas regras mecânicas em texto próprio)",
        "righteous-wrath-of-the-faithful",
      ),
      translation: { status: "reviewed-pt", wave: 1 },
      summaryPt:
        "Aliados a até 9 m ganham +3 de moral em ataques e dano corpo a corpo e +1 ataque corpo a corpo extra no ataque total (1 rodada/NC).",
      descriptionPt:
        "Encantamento (Compulsão) [Afeta a Mente] (Spell Compendium, pp. 177–178). Todos os aliados numa explosão de 9 m (30 pés) centrada no conjurador recebem +3 de bônus de moral em jogadas de ataque corpo a corpo e de dano corpo a corpo, além de 1 ataque corpo a corpo adicional no maior BBA ao realizar um ataque total (não acumula com Velocidade e não causa fadiga ao encerrar). Duração: 1 rodada/NC.",
      support: "automated",
      supportedModes: ["compendium", "sheet", "arena", "story", "mesa"],
      effectRef: "spell.enchantment.righteous-wrath-of-the-faithful",
      relatedIds: [],
      school: "enchantment",
      subschool: "compulsion",
      descriptors: ["mind-affecting"],
      levelsByList: { cleric: 5, "domain:purification": 7 },
      components: {
        verbal: true,
        somatic: true,
        material: false,
        focus: false,
        divineFocus: true,
        xpCost: false,
      },
      castingTimePt: "1 ação padrão",
      range: { kind: "fixed", baseFeet: 30, textPt: "9 m (30 pés)" },
      targeting: {
        kind: "area",
        shape: "burst",
        radiusFeet: 30,
        textPt: "Aliados em explosão de 9 m (30 pés) centrada em você",
      },
      duration: { kind: "rounds", perLevel: true, textPt: "1 rodada/nível" },
      savingThrow: { save: "none", effect: "none", textPt: "Nenhum" },
      spellResistance: { applies: true, harmless: true, textPt: "Sim (inofensivo)" },
      legacyCombat: { target: "self", rangeFeet: 0 },
    }),
    SpellEntrySchema.parse({
      id: "recitation",
      kind: "spell",
      ruleset: COMPENDIUM_RULESET,
      rulesVersion: COMPENDIUM_RULES_VERSION,
      editionScope: "dvinte-variant",
      namePt: "Recitação",
      nameEn: "Recitation",
      aliases: ["recitation", "recitacao", "recitação"],
      tags: ["magia", "conjuration", "circulo-3", "spell-compendium", "dvinte-variant"],
      source: supplementSource(
        "Suplemento D&D 3.5 — Spell Compendium, p. 170 (orig. Complete Divine, p. 176; apenas regras mecânicas em texto próprio)",
        "recitation",
      ),
      translation: { status: "reviewed-pt", wave: 1 },
      summaryPt:
        "Aliados a até 18 m ganham +2 de sorte em CA, ataques e TRs (+3 se venerarem a mesma divindade do conjurador; 1 rodada/NC).",
      descriptionPt:
        "Conjuração (Criação) (Spell Compendium, p. 170). Todos os aliados numa explosão de 18 m (60 pés) centrada no conjurador recebem +2 de bônus de sorte na CA (inclusive toque e surpresa), nas jogadas de ataque e em todos os testes de resistência. Aliados que veneram a mesma divindade patrona do conjurador recebem +3 de bônus de sorte em vez de +2. Duração: 1 rodada/NC.",
      support: "automated",
      supportedModes: ["compendium", "sheet", "arena", "story", "mesa"],
      effectRef: "spell.conjuration.recitation",
      relatedIds: [],
      school: "conjuration",
      subschool: "creation",
      descriptors: [],
      levelsByList: { cleric: 4, "domain:purification": 3 },
      components: {
        verbal: true,
        somatic: true,
        material: false,
        focus: false,
        divineFocus: true,
        xpCost: false,
      },
      castingTimePt: "1 ação padrão",
      range: { kind: "fixed", baseFeet: 60, textPt: "18 m (60 pés)" },
      targeting: {
        kind: "area",
        shape: "burst",
        radiusFeet: 60,
        textPt: "Explosão de 18 m (60 pés) de raio centrada em você",
      },
      duration: { kind: "rounds", perLevel: true, textPt: "1 rodada/nível" },
      savingThrow: { save: "none", effect: "none", textPt: "Nenhum" },
      spellResistance: { applies: true, harmless: true, textPt: "Sim (inofensivo)" },
      legacyCombat: { target: "self", rangeFeet: 0 },
    }),
    SpellEntrySchema.parse({
      id: "vigor-mass-lesser",
      kind: "spell",
      ruleset: COMPENDIUM_RULESET,
      rulesVersion: COMPENDIUM_RULES_VERSION,
      editionScope: "dvinte-variant",
      namePt: "Vigor Menor em Massa",
      nameEn: "Vigor, Mass Lesser",
      aliases: [
        "vigor, mass lesser",
        "mass lesser vigor",
        "vigor mass lesser",
        "vigor menor em massa",
        "vigor em massa menor",
      ],
      tags: ["magia", "conjuration", "circulo-3", "spell-compendium", "dvinte-variant"],
      source: supplementSource(
        "Suplemento D&D 3.5 — Spell Compendium, p. 229 (orig. Complete Divine, p. 186; apenas regras mecânicas em texto próprio)",
        "vigor-mass-lesser",
      ),
      translation: { status: "reviewed-pt", wave: 1 },
      summaryPt:
        "Concede Cura Acelerada 1 a até 1 aliado a cada 2 NC por 10 + 1 rodada/NC (máx. 25 rodadas).",
      descriptionPt:
        "Conjuração (Cura) (Spell Compendium, p. 229). Até uma criatura viva a cada 2 níveis de conjurador (nenhuma a mais de 9 m entre si, dentro de 6 m de alcance) recebe Cura Acelerada 1 (recupera 1 PV no início de cada turno, sem acumular com outras fontes de cura acelerada). Duração: 10 rodadas + 1 rodada/NC (máximo 25 rodadas).",
      support: "automated",
      supportedModes: ["compendium", "sheet", "arena", "story", "mesa"],
      effectRef: "spell.conjuration.vigor-mass-lesser",
      relatedIds: [],
      school: "conjuration",
      subschool: "healing",
      descriptors: [],
      levelsByList: { cleric: 3, druid: 3 },
      components: {
        verbal: true,
        somatic: true,
        material: false,
        focus: false,
        divineFocus: false,
        xpCost: false,
      },
      castingTimePt: "1 ação padrão",
      range: { kind: "fixed", baseFeet: 20, textPt: "6 m (20 pés)" },
      targeting: {
        kind: "target",
        textPt: "Até 1 criatura a cada 2 níveis (máx. 9 m entre si)",
      },
      duration: { kind: "rounds", perLevel: true, textPt: "10 rodadas + 1 rodada/nível (máx. 25 rodadas)" },
      savingThrow: { save: "will", effect: "harmless", textPt: "Vontade anula (inofensivo)" },
      spellResistance: { applies: true, harmless: true, textPt: "Sim (inofensivo)" },
      legacyCombat: { target: "ally", rangeFeet: 20 },
    }),
    SpellEntrySchema.parse({
      id: "draconic-polymorph",
      kind: "spell",
      ruleset: COMPENDIUM_RULESET,
      rulesVersion: COMPENDIUM_RULES_VERSION,
      editionScope: "dvinte-variant",
      namePt: "Metamorfose Dracônica",
      nameEn: "Draconic Polymorph",
      aliases: ["draconic polymorph", "metamorfose dracônica", "metamorfose draconica"],
      tags: ["magia", "transmutation", "circulo-5", "draconomicon", "dvinte-variant"],
      source: supplementSource("Suplemento D&D 3.5 — Draconomicon, p. 79 (regras mecânicas em texto próprio)", "draconic-polymorph"),
      translation: { status: "reviewed-pt", wave: 1 },
      summaryPt: "Metamorfose pessoal com +8 FOR e +2 CON sobre os atributos médios da forma; limite de DV próprios e 20 DV.",
      descriptionPt: "Usa as regras de Metamorfose, salvo: a forma não pode exceder os DV do conjurador, nem 20 DV; soma +8 FOR e +2 CON à média da espécie assumida. É pessoal, verbal e pode ser dispensada. A forma não precisa ser um dragão. Aplicação no combate homologada parcialmente via Anyspell Maior.",
      support: "partial",
      supportedModes: nightVerifiedSupportedModes("draconic-polymorph")!,
      limitationsPt: priorityVerifiedLimitationsPt("draconic-polymorph")!,
      relatedIds: ["polymorph"],
      school: "transmutation",
      descriptors: [],
      levelsByList: { wizard: 5, sorcerer: 5 },
      baseSpellId: "polymorph",
      components: { verbal: true, somatic: false, material: false, focus: false, divineFocus: false, xpCost: false },
      castingTimePt: "1 ação padrão",
      range: { kind: "personal", baseFeet: 0, textPt: "Pessoal" },
      targeting: { kind: "self", textPt: "Você" },
      duration: { kind: "minutes", perLevel: true, dismissible: true, textPt: "1 minuto/nível (dispensável)" },
      savingThrow: { save: "none", effect: "none", textPt: "Nenhum" },
      spellResistance: { applies: false, textPt: "Não" },
    }),
    SpellEntrySchema.parse({
      id: "vigor-lesser", kind: "spell", ruleset: COMPENDIUM_RULESET,
      rulesVersion: COMPENDIUM_RULES_VERSION, editionScope: "dvinte-variant",
      namePt: "Vigor Menor", nameEn: "Lesser Vigor",
      aliases: ["lesser vigor", "vigor menor"],
      tags: ["magia", "conjuration", "circulo-1", "spell-compendium", "dvinte-variant"],
      source: supplementSource("Suplemento D&D 3.5 — Spell Compendium, p. 229 (regras mecânicas em texto próprio)", "vigor-lesser"),
      translation: {status:"reviewed-pt",wave:1},
      summaryPt: "Cura Acelerada 1 por 10 + NC rodadas (máx. 15), em uma criatura viva tocada.",
      descriptionPt: "Cura Acelerada 1 no início do turno, estabilizando o moribundo curado. Não soma com Vigor, não regenera membros nem recupera dano provocado por fome, sede ou asfixia.",
      support:"reference", supportedModes:["compendium","sheet"],
      effectRef:"spell.conjuration.vigor-lesser",relatedIds:["vigor-mass-lesser","vigorous-circle"],
      school:"conjuration",subschool:"healing",descriptors:[],levelsByList:{cleric:1,druid:1},
      components:{verbal:true,somatic:true,material:false,focus:false,divineFocus:false,xpCost:false},
      castingTimePt:"1 ação padrão",range:{kind:"touch",baseFeet:5,textPt:"Toque"},
      targeting:{kind:"target",textPt:"Uma criatura viva tocada"},
      duration:{kind:"rounds",perLevel:true,textPt:"10 + NC rodadas (máx. 15)"},
      savingThrow:{save:"will",effect:"harmless",textPt:"Vontade anula (inofensivo)"},
      spellResistance:{applies:true,harmless:true,textPt:"Sim (inofensivo)"},
      legacyCombat:{target:"ally",rangeFeet:5},
    }),
    SpellEntrySchema.parse({
      id: "vigorous-circle",
      kind: "spell",
      ruleset: COMPENDIUM_RULESET,
      rulesVersion: COMPENDIUM_RULES_VERSION,
      editionScope: "dvinte-variant",
      namePt: "Círculo Vigoroso",
      nameEn: "Vigorous Circle",
      aliases: ["vigorous circle", "círculo vigoroso", "circulo vigoroso"],
      tags: ["magia", "conjuration", "circulo-6", "spell-compendium", "dvinte-variant"],
      source: supplementSource("Suplemento D&D 3.5 — Spell Compendium, p. 229 (regras mecânicas em texto próprio)", "vigorous-circle"),
      translation: { status: "reviewed-pt", wave: 1 },
      summaryPt: "Cura Acelerada 3 para até uma criatura viva a cada 2 níveis, durante 10 + NC rodadas (máx. 40).",
      descriptionPt: "Escolha criaturas vivas dispostas a até 6 m do conjurador, separadas por no máximo 9 m entre cada par. Cada alvo recebe Cura Acelerada 3 no começo de seu turno. A duração é limitada a 40 rodadas; não soma com outros efeitos Vigor, não regenera membros, não recupera dano de fome, sede ou asfixia.",
      support: "reference",
      supportedModes: ["compendium", "sheet"],
      effectRef: "spell.conjuration.vigorous-circle",
      relatedIds: ["vigor-mass-lesser"],
      school: "conjuration", subschool: "healing", descriptors: [],
      levelsByList: { cleric: 6, druid: 6 },
      components: { verbal:true,somatic:true,material:false,focus:false,divineFocus:false,xpCost:false },
      castingTimePt: "1 ação padrão",
      range: { kind:"fixed",baseFeet:20,textPt:"6 m (20 pés)" },
      targeting: {kind:"target",textPt:"Uma criatura viva a cada 2 NC; até 9 m entre pares"},
      duration: {kind:"rounds",perLevel:true,textPt:"10 + NC rodadas (máx. 40)"},
      savingThrow: {save:"will",effect:"harmless",textPt:"Vontade anula (inofensivo)"},
      spellResistance: {applies:true,harmless:true,textPt:"Sim (inofensivo)"},
      legacyCombat: {target:"ally",rangeFeet:20},
    }),
    SpellEntrySchema.parse({
      id: "spikes",
      kind: "spell",
      ruleset: COMPENDIUM_RULESET,
      rulesVersion: COMPENDIUM_RULES_VERSION,
      editionScope: "dvinte-variant",
      namePt: "Espinhos (Estacas)",
      nameEn: "Spikes",
      aliases: ["spikes", "espinhos", "espinho", "estacas", "estaca"],
      tags: ["magia", "transmutation", "circulo-3", "spell-compendium", "dvinte-variant"],
      source: supplementSource(
        "Suplemento D&D 3.5 — Spell Compendium, p. 202 (orig. Complete Divine, p. 181; apenas regras mecânicas em texto próprio)",
        "spikes",
      ),
      translation: { status: "reviewed-pt", wave: 1 },
      summaryPt:
        "Arma corpo a corpo de madeira ganha +2 melhoria no ataque, +1/NC (máx. +10) melhoria no dano e dobra a margem de crítico (1 hora/NC).",
      descriptionPt:
        "Transmutação (Spell Compendium, p. 202; também conhecida como Estacas em Complete Divine). Faz brotar espinhos/estacas mágicas em uma arma corpo a corpo de madeira tocada (como bordão, clava ou clava grande) por 1 hora/NC. A arma causa dano de concussão e perfuração, recebe +2 de bônus de melhoria nas jogadas de ataque, +1 por nível de conjurador (máximo +10) de bônus de melhoria no dano (sem acumular com melhoria pré-existente) e dobra sua margem de ameaça de crítico (não acumula com Afiada nem Sucesso Decisivo Aprimorado).",
      support: "partial",
      supportedModes: ["compendium", "sheet", "arena", "story", "mesa"],
      limitationsPt:
        "+2 de melhoria no ataque, +1/NC (máx. +10) de melhoria no dano sem empilhar com melhoria pré-existente da arma e dobra da margem de crítico (sem acumular com Afiada/Sucesso Decisivo Aprimorado) são automáticos; avaliação de RD física dupla concussão/perfuração e conjuração em armas soltas no chão ficam a critério do Mestre.",
      effectRef: "spell.transmutation.spikes",
      relatedIds: [],
      school: "transmutation",
      descriptors: [],
      levelsByList: { cleric: 3, druid: 3 },
      components: {
        verbal: true,
        somatic: true,
        material: true,
        focus: false,
        divineFocus: false,
        xpCost: false,
        materialTextPt: "Um pequeno espinho.",
      },
      castingTimePt: "1 ação padrão",
      range: { kind: "touch", baseFeet: 5, textPt: "Toque" },
      targeting: { kind: "target", textPt: "Arma corpo a corpo de madeira tocada" },
      duration: { kind: "hours", perLevel: true, textPt: "1 hora/nível" },
      savingThrow: { save: "will", effect: "harmless", textPt: "Vontade anula (inofensivo, objeto)" },
      spellResistance: { applies: true, harmless: true, textPt: "Sim (inofensivo, objeto)" },
      legacyCombat: { target: "ally", rangeFeet: 5 },
    }),
    SpellEntrySchema.parse({
      id: "luminous-armor-greater",
      kind: "spell",
      ruleset: COMPENDIUM_RULESET,
      rulesVersion: COMPENDIUM_RULES_VERSION,
      editionScope: "dvinte-variant",
      namePt: "Armadura Luminosa Maior",
      nameEn: "Luminous Armor, Greater",
      aliases: [
        "luminous armor, greater",
        "greater luminous armor",
        "luminous armor greater",
        "armadura luminosa maior",
        "armadura luminosa",
        "armadura de luz maior",
      ],
      tags: [
        "magia",
        "abjuration",
        "good",
        "light",
        "sanctified",
        "circulo-4",
        "book-of-exalted-deeds",
        "dvinte-variant",
      ],
      source: supplementSource(
        "Suplemento D&D 3.5 — Book of Exalted Deeds, p. 102 (Magia Santificada 4; apenas regras mecânicas em texto próprio)",
        "luminous-armor-greater",
      ),
      translation: { status: "reviewed-pt", wave: 1 },
      summaryPt:
        "Santificada 4 (apenas conjuradores preparados Bondosos): +8 de armadura na CA, luz como Luz do Dia, −4 em ataques corpo a corpo contra o alvo; sacrifício de 1d3 FOR ao término (1 hora/NC).",
      descriptionPt:
        "Abjuração [Bem, Luz] — Magia Santificada de 4º círculo (Book of Exalted Deeds, p. 102; acessível a conjuradores preparados de tendência Bondosa). Envolve uma criatura Bondosa tocada numa couraça de luz pura por 1 hora/NC (D), concedendo +8 de bônus de armadura na CA (sem penalidade de armadura nem falha arcana; não acumula com outra armadura), irradiando luz equivalente a Luz do Dia (18 m claro / 36 m penumbra) e impondo −4 de penalidade nas jogadas de ataque corpo a corpo de oponentes contra o alvo devido ao brilho intenso. Ao encerrar ou ser dissipada, o conjurador sofre o sacrifício de 1d3 pontos de dano de Força.",
      support: "partial",
      supportedModes: ["compendium", "sheet", "arena", "story", "mesa"],
      limitationsPt:
        "Restrição de conjurador/alvo Bondoso, +8 de armadura na CA, −4 nas jogadas de ataque corpo a corpo contra o alvo, iluminação equivalente a Luz do Dia (18 m / 36 m) e sacrifício de 1d3 de dano de Força ao expirar/dissipar são automáticos; interação específica com ataques de toque incorpóreos e atacantes cegos/imunes a ofuscamento ficam a critério do Mestre.",
      effectRef: "spell.abjuration.luminous-armor-greater",
      relatedIds: [],
      school: "abjuration",
      descriptors: ["good", "light"],
      levelsByList: { cleric: 4, druid: 4, wizard: 4, paladin: 4, ranger: 4 },
      components: {
        verbal: false,
        somatic: false,
        material: false,
        focus: false,
        divineFocus: false,
        xpCost: false,
        materialTextPt: "Sacrifício (Santificada): 1d3 de dano de Força no conjurador ao término da magia.",
      },
      castingTimePt: "1 ação padrão",
      range: { kind: "touch", baseFeet: 5, textPt: "Toque" },
      targeting: { kind: "target", textPt: "1 criatura Bondosa tocada" },
      duration: { kind: "hours", perLevel: true, dismissible: true, textPt: "1 hora/nível (D)" },
      savingThrow: { save: "none", effect: "none", textPt: "Nenhum" },
      spellResistance: { applies: true, harmless: true, textPt: "Sim (inofensivo)" },
      legacyCombat: { target: "ally", rangeFeet: 5 },
    }),
    SpellEntrySchema.parse({
      id: "anyspell",
      kind: "spell",
      ruleset: COMPENDIUM_RULESET,
      rulesVersion: COMPENDIUM_RULES_VERSION,
      editionScope: "dvinte-variant",
      namePt: "Anyspell",
      nameEn: "Anyspell",
      aliases: ["anyspell", "qualquer magia", "qualquer magia menor"],
      tags: ["magia", "transmutation", "circulo-3", "spell-compendium", "dvinte-variant"],
      source: supplementSource(
        "Suplemento D&D 3.5 — Spell Compendium, p. 14 (Domínio do Feitiço / Spell Domain; apenas regras mecânicas em texto próprio)",
        "anyspell",
      ),
      translation: { status: "reviewed-pt", wave: 1 },
      summaryPt:
        "Lê um pergaminho arcano ou grimório e prepara qualquer magia arcana de até 2º círculo no espaço de domínio de 3º círculo (Domínio do Feitiço).",
      descriptionPt:
        "Transmutação (Spell Compendium, p. 14 — exclusiva do Domínio do Feitiço / Spell Domain). Permite ler e preparar uma única magia arcana de até 2º círculo a partir de um pergaminho arcano ou grimório escrito, ocupando seu espaço de domínio de 3º círculo. A magia escolhida é conjurada como magia arcana (sujeita a falha arcana por armadura, usando seu nível de conjurador divino e Sabedoria) sem consumir ou apagar o pergaminho ou grimório utilizado. A seleção e o registro da magia arcana preparada ficam sob arbitragem do Mestre na mesa.",
      support: "reference",
      supportedModes: ["compendium", "sheet"],
      relatedIds: ["anyspell-greater"],
      school: "transmutation",
      descriptors: [],
      levelsByList: { "domain:spell": 3 },
      components: {
        verbal: true,
        somatic: true,
        material: false,
        focus: true,
        divineFocus: true,
        xpCost: false,
        materialTextPt: "Pergaminho arcano ou grimório escrito contendo a magia escolhida (não consumido).",
      },
      castingTimePt: "15 minutos",
      range: { kind: "personal", baseFeet: 0, textPt: "Pessoal" },
      targeting: { kind: "self", textPt: "Você" },
      duration: { kind: "instantaneous", textPt: "Instantânea" },
      savingThrow: { save: "none", effect: "none", textPt: "Nenhum" },
      spellResistance: { applies: false, textPt: "Não" },
    }),
    SpellEntrySchema.parse({
      id: "anyspell-greater",
      kind: "spell",
      ruleset: COMPENDIUM_RULESET,
      rulesVersion: COMPENDIUM_RULES_VERSION,
      editionScope: "dvinte-variant",
      namePt: "Anyspell Maior",
      nameEn: "Anyspell, Greater",
      aliases: [
        "anyspell, greater",
        "greater anyspell",
        "anyspell greater",
        "anyspell maior",
        "qualquer magia maior",
      ],
      tags: ["magia", "transmutation", "circulo-6", "spell-compendium", "dvinte-variant"],
      source: supplementSource(
        "Suplemento D&D 3.5 — Spell Compendium, p. 15 (Domínio do Feitiço / Spell Domain; apenas regras mecânicas em texto próprio)",
        "anyspell-greater",
      ),
      translation: { status: "reviewed-pt", wave: 1 },
      summaryPt:
        "Como Anyspell, mas prepara qualquer magia arcana de até 5º círculo no espaço de domínio de 6º círculo a partir de pergaminho ou grimório.",
      descriptionPt:
        "Transmutação (Spell Compendium, p. 15 — exclusiva do Domínio do Feitiço / Spell Domain). Funciona como Anyspell, mas permite ler e preparar qualquer magia arcana de até 5º círculo a partir de um pergaminho arcano ou grimório escrito, ocupando seu espaço de domínio de 6º círculo. A magia escolhida é conjurada como magia arcana (sujeita a falha arcana por armadura, usando seu nível de conjurador divino e Sabedoria) sem consumir ou apagar o pergaminho ou grimório utilizado. A seleção e o uso da magia arcana preparada ficam sob arbitragem do Mestre na mesa.",
      support: "reference",
      supportedModes: ["compendium", "sheet"],
      relatedIds: ["anyspell"],
      baseSpellId: "anyspell",
      school: "transmutation",
      descriptors: [],
      levelsByList: { "domain:spell": 6 },
      components: {
        verbal: true,
        somatic: true,
        material: false,
        focus: true,
        divineFocus: true,
        xpCost: false,
        materialTextPt: "Pergaminho arcano ou grimório escrito contendo a magia escolhida (não consumido).",
      },
      castingTimePt: "15 minutos",
      range: { kind: "personal", baseFeet: 0, textPt: "Pessoal" },
      targeting: { kind: "self", textPt: "Você" },
      duration: { kind: "instantaneous", textPt: "Instantânea" },
      savingThrow: { save: "none", effect: "none", textPt: "Nenhum" },
      spellResistance: { applies: false, textPt: "Não" },
    }),
  ];
}

function parseSpellLevelList(raw: string): Record<string, number> {
  const map: Record<string, number> = {};
  const classAliases: Record<string, string[]> = {
    "sor/wiz": ["sorcerer", "wizard"],
    wiz: ["wizard"],
    sor: ["sorcerer"],
    clr: ["cleric"],
    drd: ["druid"],
    brd: ["bard"],
    pal: ["paladin"],
    rgr: ["ranger"],
    asn: ["assassin"],
    blk: ["blackguard"],
  };
  for (const part of raw.split(",")) {
    const match = part.trim().match(/^(.+?)\s+(\d+)$/);
    if (!match) continue;
    const key = match[1]!.trim().toLowerCase();
    const level = Number(match[2]);
    const expanded = classAliases[key];
    if (expanded) {
      for (const cls of expanded) map[cls] = level;
    } else {
      map[`domain:${slugify(key)}`] = level;
    }
  }
  return map;
}

function parsePrestigeSpellLists(srdDir: string): Map<string, Record<string, number>> {
  const md = fs.readFileSync(
    path.join(srdDir, "basic-rules-and-legal/prestige-classes.md"),
    "utf8",
  );
  const extraBySpellId = new Map<string, Record<string, number>>();
  const lists: { heading: string; classId: string }[] = [
    { heading: "### Assassin Spell List", classId: "assassin" },
    { heading: "### Blackguard Spell List", classId: "blackguard" },
  ];

  for (const spec of lists) {
    const section = md.split(spec.heading)[1]?.split(/^#{2,3}\s+/m)[0] ?? "";
    for (const line of section.split(/\r?\n/)) {
      const m = line.match(/^(\d)(?:st|nd|rd|th)\s+Level:\s*(.+)$/i);
      if (!m) continue;
      const circle = Number(m[1]);
      const spellsRaw = m[2]!.replace(/_/g, "").replace(/\.$/, "");
      for (const rawName of spellsRaw.split(",")) {
        const cleaned = rawName.replace(/\([^)]+\)/g, "").trim();
        if (!cleaned) continue;
        // Normaliza "greater invisibility" -> "invisibility-greater" quando aplicável
        const directSlug = slugify(cleaned);
        const candidates = [directSlug];
        const modMatch = cleaned.match(/^(greater|lesser|mass)\s+(.+)$/i);
        if (modMatch) {
          candidates.push(slugify(`${modMatch[2]} ${modMatch[1]}`));
        }
        for (const id of candidates) {
          const current = extraBySpellId.get(id) ?? {};
          current[spec.classId] = circle;
          extraBySpellId.set(id, current);
        }
      }
    }
  }
  return extraBySpellId;
}

function parseRange(raw: string): SpellEntry["range"] {
  const lower = raw.toLowerCase();
  if (/^personal/.test(lower)) return { kind: "personal", baseFeet: 0, textPt: "Pessoal" };
  if (/^touch/.test(lower)) return { kind: "touch", baseFeet: 5, textPt: "Toque" };
  if (/^close/.test(lower)) {
    return {
      kind: "close",
      baseFeet: 25,
      perLevelFeet: 5,
      stepLevels: 2,
      textPt: "Curto (7,5 m + 1,5 m/2 níveis)",
    };
  }
  if (/^medium/.test(lower)) {
    return {
      kind: "medium",
      baseFeet: 100,
      perLevelFeet: 10,
      stepLevels: 1,
      textPt: "Médio (30 m + 3 m/nível)",
    };
  }
  if (/^long/.test(lower)) {
    return {
      kind: "long",
      baseFeet: 400,
      perLevelFeet: 40,
      stepLevels: 1,
      textPt: "Longo (120 m + 12 m/nível)",
    };
  }
  if (/unlimited/.test(lower)) return { kind: "unlimited", textPt: "Ilimitado" };
  const ft = raw.match(/(\d+)\s*ft/i);
  if (ft) {
    const feet = Number(ft[1]);
    return { kind: "fixed", baseFeet: feet, textPt: `${(feet / 5) * 1.5} m (${feet} pés)` };
  }
  return { kind: "special", textPt: raw };
}

function parseCastingTimePt(raw: string): string {
  const lower = raw.toLowerCase();
  if (lower === "1 standard action") return "1 ação padrão";
  if (lower === "1 full-round action" || lower === "1 round") return "1 rodada completa";
  if (lower === "1 free action") return "1 ação livre";
  if (lower === "1 swift action") return "1 ação rápida";
  if (lower === "1 immediate action") return "1 ação imediata";
  if (/^1 minute/.test(lower)) return "1 minuto";
  if (/^10 minutes/.test(lower)) return "10 minutos";
  if (/^1 hour/.test(lower)) return "1 hora";
  if (/see text/.test(lower)) return "Veja o texto";
  return raw;
}

function parseTargeting(section: string): SpellEntry["targeting"] | null {
  const area = section.match(/\*\*Area:\*\*\s*(.+)/i)?.[1]?.trim();
  const target = section.match(/\*\*Targets?(?: or Area| or Effect)?:\*\*\s*(.+)/i)?.[1]?.trim();
  const effect = section.match(/\*\*Effect:\*\*\s*(.+)/i)?.[1]?.trim();

  if (area) {
    const lower = area.toLowerCase();
    const radiusMatch = area.match(/(\d+)-ft\.-radius/i);
    const shape: SpellEntry["targeting"]["shape"] = lower.includes("cone")
      ? "cone"
      : lower.includes("line")
        ? "line"
        : lower.includes("cylinder")
          ? "cylinder"
          : lower.includes("sphere")
            ? "sphere"
            : lower.includes("emanation")
              ? "emanation"
              : lower.includes("spread")
                ? "spread"
                : lower.includes("burst")
                  ? "burst"
                  : "special";
    return {
      kind: "area",
      shape,
      ...(radiusMatch ? { radiusFeet: Number(radiusMatch[1]) } : {}),
      textPt: area,
    };
  }
  if (target) {
    return {
      kind: /^you$/i.test(target) ? "self" : "target",
      textPt: /^you$/i.test(target) ? "Você" : target,
    };
  }
  if (effect) {
    return { kind: "effect", textPt: effect };
  }
  return null;
}

function parseDuration(raw: string): SpellEntry["duration"] {
  const lower = raw.toLowerCase();
  const dismissible = /\(d\)/i.test(raw);
  const perLevel = /\/level/i.test(raw);
  if (/^instantaneous/.test(lower)) {
    return { kind: "instantaneous", textPt: "Instantânea" };
  }
  if (/^permanent/.test(lower)) {
    return { kind: "permanent", dismissible, textPt: dismissible ? "Permanente (D)" : "Permanente" };
  }
  if (/^concentration/.test(lower)) {
    return { kind: "concentration", perLevel, dismissible, textPt: raw };
  }
  if (/round/.test(lower)) {
    return { kind: "rounds", perLevel, dismissible, textPt: raw };
  }
  if (/min/.test(lower)) {
    return { kind: "minutes", perLevel, dismissible, textPt: raw };
  }
  if (/hour/.test(lower)) {
    return { kind: "hours", perLevel, dismissible, textPt: raw };
  }
  if (/day/.test(lower)) {
    return { kind: "days", perLevel, dismissible, textPt: raw };
  }
  return { kind: "special", perLevel, dismissible, textPt: raw };
}

function parseSavingThrow(raw: string): SpellEntry["savingThrow"] {
  const lower = raw.toLowerCase();
  if (/^none/.test(lower)) {
    return { save: "none", effect: "none", textPt: "Nenhum" };
  }
  const save: SpellEntry["savingThrow"]["save"] = lower.includes("fortitude")
    ? "fort"
    : lower.includes("reflex")
      ? "ref"
      : lower.includes("will")
        ? "will"
        : "special";
  const effect: SpellEntry["savingThrow"]["effect"] = lower.includes("harmless")
    ? "harmless"
    : lower.includes("half")
      ? "half"
      : lower.includes("negates")
        ? "negates"
        : lower.includes("partial")
          ? "partial"
          : lower.includes("disbelief")
            ? "disbelief"
            : "special";
  const savePt =
    save === "fort"
      ? "Fortitude"
      : save === "ref"
        ? "Reflexos"
        : save === "will"
          ? "Vontade"
          : raw;
  const effPt =
    effect === "half"
      ? "reduz à metade"
      : effect === "negates"
        ? "anula"
        : effect === "partial"
          ? "parcial"
          : effect === "disbelief"
            ? "acreditar (anula)"
            : effect === "harmless"
              ? "anula (inofensivo)"
              : "";
  return {
    save,
    effect,
    textPt: effPt && save !== "special" ? `${savePt} ${effPt}` : raw,
  };
}

function parseSpellResistance(raw: string): SpellEntry["spellResistance"] {
  const lower = raw.toLowerCase();
  const applies = /^yes/.test(lower);
  const harmless = /harmless/.test(lower);
  return {
    applies,
    ...(harmless ? { harmless: true } : {}),
    textPt: applies ? (harmless ? "Sim (inofensivo)" : "Sim") : /^no/.test(lower) ? "Não" : raw,
  };
}

function parseComponents(raw: string): SpellEntry["components"] {
  const tokens = raw
    .split(/[,\s/]+/)
    .map((t) => t.trim().toUpperCase())
    .filter(Boolean);
  return {
    verbal: tokens.includes("V"),
    somatic: tokens.includes("S"),
    material: tokens.includes("M"),
    focus: tokens.includes("F") || tokens.includes("AF"),
    divineFocus: tokens.includes("DF"),
    xpCost: tokens.includes("XP"),
  };
}

interface RawParsedSpell {
  id: string;
  file: string;
  nameEn: string;
  school: string;
  subschool?: string;
  descriptors: string[];
  levelsByList: Record<string, number>;
  components?: SpellEntry["components"];
  castingTimePt?: string;
  range?: SpellEntry["range"];
  targeting?: SpellEntry["targeting"];
  duration?: SpellEntry["duration"];
  savingThrow?: SpellEntry["savingThrow"];
  spellResistance?: SpellEntry["spellResistance"];
  bodyEn: string;
  inheritsFrom?: string;
}

export function extractAllSpells(srdDir: string): SpellEntry[] {
  const spellsDir = path.join(srdDir, "spells");
  const files = fs
    .readdirSync(spellsDir)
    .filter((f) => f.startsWith("spells-") && f.endsWith(".md"))
    .sort();
  const prestigeSpellLists = parsePrestigeSpellLists(srdDir);

  const rawList: RawParsedSpell[] = [];

  for (const file of files) {
    const relFile = `spells/${file}`;
    const md = fs.readFileSync(path.join(spellsDir, file), "utf8");
    const sections = md.split(/^## /m).slice(1);

    for (const sec of sections) {
      const lines = sec.trim().split(/\r?\n/);
      const nameEn = lines[0]!.trim();
      const rawSlug = slugify(nameEn);
      const id =
        rawSlug === "heal" || rawSlug === "jump" || rawSlug === "nightmare"
          ? `spell-${rawSlug}`
          : rawSlug;

      const schoolLine = lines.slice(1).find((l) => l.trim().length > 0 && !l.startsWith("**"))?.trim() ?? "Universal";
      const schoolMatch = schoolLine.match(
        /^([A-Za-z]+)(?:\s*\(([^)]+)\))?(?:\s*\\?\[([^\]]+)\\?\])?/,
      );
      const school = schoolMatch?.[1]?.toLowerCase() ?? "universal";
      const subschool = schoolMatch?.[2]?.toLowerCase();
      const descriptors = schoolMatch?.[3]
        ? schoolMatch[3]
            .split(",")
            .map((d) => slugify(d.replace(/\\/g, "")))
            .filter(Boolean)
        : [];

      const field = (label: string): string | undefined =>
        sec.match(new RegExp(`\\*\\*${label}:\\*\\*\\s*(.+)`, "i"))?.[1]?.trim();

      const levelRaw = field("Level") ?? "";
      const levelsByList = {
        ...parseSpellLevelList(levelRaw),
        ...(prestigeSpellLists.get(id) ?? {}),
        ...(VARIANT_DOMAIN_SRD_MAP[id] ?? {}),
      };

      const compRaw = field("Components");
      const castRaw = field("Casting Time");
      const rangeRaw = field("Range");
      const durRaw = field("Duration");
      const saveRaw = field("Saving Throw");
      const srRaw = field("Spell Resistance");

      // Extrai corpo descritivo removendo as linhas de cabeçalho de metadados
      const bodyLines = lines
        .slice(1)
        .filter((l, idx) => {
          const t = l.trim();
          if (idx === 0 && t === schoolLine) return false;
          if (/^\*\*(Level|Components|Casting Time|Range|Target|Targets|Area|Effect|Target or Area|Targets or Area|Duration|Saving Throw|Spell Resistance):\*\*/i.test(t)) {
            return false;
          }
          if (t === schoolLine) return false;
          return true;
        });
      const bodyEn = bodyLines
        .join(" ")
        .replace(/<table[\s\S]*?<\/table>/gi, " ")
        .replace(/<[^>]+>/g, " ")
        .replace(/_/g, "")
        .replace(/\s+/g, " ")
        .trim();

      // Detecta herança SRD: "This spell functions like _base spell_, except..."
      const inheritMatch = sec.match(/functions like\s+_([^_]+)_/i);
      const inheritsFrom = inheritMatch ? slugify(inheritMatch[1]!) : undefined;

      rawList.push({
        id,
        file: relFile,
        nameEn,
        school,
        subschool,
        descriptors,
        levelsByList,
        components: compRaw ? parseComponents(compRaw) : undefined,
        castingTimePt: castRaw ? parseCastingTimePt(castRaw) : undefined,
        range: rangeRaw ? parseRange(rangeRaw) : undefined,
        targeting: parseTargeting(sec) ?? undefined,
        duration: durRaw ? parseDuration(durRaw) : undefined,
        savingThrow: saveRaw ? parseSavingThrow(saveRaw) : undefined,
        spellResistance: srRaw ? parseSpellResistance(srRaw) : undefined,
        bodyEn: bodyEn || `${nameEn} (${school}).`,
        inheritsFrom,
      });
    }
  }

  const byId = new Map(rawList.map((r) => [r.id, r]));

  const resolveBase = (item: RawParsedSpell, depth = 0): RawParsedSpell | undefined => {
    if (!item.inheritsFrom || depth > 3) return undefined;
    const direct = byId.get(item.inheritsFrom);
    if (direct) return direct;
    // Tenta forma invertida ("greater X" -> "x-greater")
    const baseWithoutSuffix = item.id.replace(/-(greater|lesser|mass)$/, "");
    return byId.get(baseWithoutSuffix);
  };

  const entries: SpellEntry[] = [];

  for (const raw of rawList) {
    const base = resolveBase(raw);
    const tr = TRANSLATIONS_PT_BR[raw.id];
    const legacy = LEGACY_ENGINE_SPELLS[raw.id];
    const arenaOnlineVerifiedMass = R2_INFLICT_MASS_IDS.some((id) => id === raw.id);
    const priorityIngress = getPriorityVerifiedIngress(raw.id);

    const components = raw.components ??
      base?.components ?? {
        verbal: true,
        somatic: true,
        material: false,
        focus: false,
        divineFocus: false,
        xpCost: false,
      };
    const castingTimePt = tr?.spellExtra?.castingTimePt ?? raw.castingTimePt ?? base?.castingTimePt ?? "1 ação padrão";
    const range = raw.range ?? base?.range ?? { kind: "special" as const, textPt: "Veja o texto" };
    const targeting = raw.targeting ?? base?.targeting ?? { kind: "target" as const, textPt: "Veja o texto" };
    const duration = raw.duration ?? base?.duration ?? { kind: "special" as const, textPt: "Veja o texto" };
    const savingThrow = raw.savingThrow ?? base?.savingThrow ?? { save: "none" as const, effect: "none" as const, textPt: "Nenhum" };
    const spellResistance = raw.spellResistance ?? base?.spellResistance ?? { applies: false, textPt: "Não" };

    const namePt = tr?.namePt ?? legacy?.namePt ?? SPELL_NAMES_PT[raw.id] ?? raw.nameEn;
    const schoolPt = SCHOOL_PT[raw.school] ?? raw.school;
    const descPtTags = raw.descriptors.map((d) => DESCRIPTOR_PT[d] ?? d).join(", ");
    const minCircle = Math.min(...Object.values(raw.levelsByList), 9);

    const summaryPt =
      tr?.summaryPt ??
      legacy?.summaryPt ??
      `${schoolPt}${descPtTags ? ` [${descPtTags}]` : ""} · ${castingTimePt} · Alcance: ${range.textPt} · Resistência: ${savingThrow.textPt}.`;

    const descriptionPt =
      tr?.descriptionPt ??
      `${namePt} (${schoolPt}${descPtTags ? ` [${descPtTags}]` : ""}). Tempo: ${castingTimePt}. Alcance: ${range.textPt}. Duração: ${duration.textPt}. Teste de resistência: ${savingThrow.textPt}. RM: ${spellResistance.textPt}.${legacy ? ` ${legacy.summaryPt}` : ""}`;

    const aliases = [
      ...(tr?.aliases ?? []),
      raw.nameEn.toLowerCase(),
      namePt.toLowerCase(),
    ].filter((v, i, arr) => v.length > 0 && arr.indexOf(v) === i);

    entries.push(
      SpellEntrySchema.parse({
        id: raw.id,
        kind: "spell",
        ruleset: COMPENDIUM_RULESET,
        rulesVersion: COMPENDIUM_RULES_VERSION,
        editionScope: "core",
        namePt,
        nameEn: raw.nameEn,
        aliases,
        tags: [
          "magia",
          raw.school,
          ...raw.descriptors,
          ...(Number.isFinite(minCircle) ? [`circulo-${minCircle}`] : []),
        ],
        source: {
          collection: SRD_UPSTREAM_SOURCE.collection,
          file: raw.file,
          anchor: raw.id,
          commit: SRD_UPSTREAM_SOURCE.pinnedCommit,
          license: SRD_UPSTREAM_SOURCE.license,
          oglStatus: "open-game-content",
        },
        translation: {
          status: tr?.status ?? (legacy || SPELL_NAMES_PT[raw.id] ? "reviewed-pt" : "structured-pt"),
          wave: tr?.wave ?? (legacy ? 1 : SPELL_NAMES_PT[raw.id] ? 1 : 2),
        },
        summaryPt,
        descriptionPt,
        descriptionEn: raw.bodyEn,
        support: arenaOnlineVerifiedMass || priorityIngress ? "partial" : legacy?.support ?? "reference",
        supportedModes: nightVerifiedSupportedModes(raw.id) ?? (priorityIngress?.includes("storySolo")
          ? ["compendium", "sheet", "arena", "story", "mesa"]
          : arenaOnlineVerifiedMass || priorityIngress
          ? ["compendium", "sheet", "arena", "mesa"]
          : legacy
          ? ["compendium", "sheet", "arena", "story", "mesa"]
          : ["compendium", "sheet", "mesa"]),
        ...(priorityIngress ? { limitationsPt: priorityVerifiedLimitationsPt(raw.id)! } : arenaOnlineVerifiedMass ? { limitationsPt: R2_MASS_ARENA_ONLINE_QA_LIMITATION_PT } : legacy?.limitationsPt ? { limitationsPt: legacy.limitationsPt } : {}),
        ...(legacy?.effectRef ? { effectRef: legacy.effectRef } : {}),
        relatedIds: base && base.id !== raw.id ? [base.id] : [],
        school: raw.school,
        ...(raw.subschool ? { subschool: raw.subschool } : {}),
        descriptors: raw.descriptors,
        levelsByList: raw.levelsByList,
        ...(base && base.id !== raw.id ? { baseSpellId: base.id } : {}),
        components: {
          ...components,
          ...(tr?.spellExtra?.materialTextPt ? { materialTextPt: tr.spellExtra.materialTextPt } : {}),
        },
        castingTimePt,
        range: tr?.spellExtra?.rangeTextPt ? { ...range, textPt: tr.spellExtra.rangeTextPt } : range,
        targeting: tr?.spellExtra?.targetingTextPt
          ? { ...targeting, textPt: tr.spellExtra.targetingTextPt }
          : targeting,
        duration: tr?.spellExtra?.durationTextPt
          ? { ...duration, textPt: tr.spellExtra.durationTextPt }
          : duration,
        savingThrow: tr?.spellExtra?.savingThrowTextPt
          ? { ...savingThrow, textPt: tr.spellExtra.savingThrowTextPt }
          : savingThrow,
        spellResistance: tr?.spellExtra?.spellResistanceTextPt
          ? { ...spellResistance, textPt: tr.spellExtra.spellResistanceTextPt }
          : spellResistance,
        ...(legacy?.legacyCombat ? { legacyCombat: legacy.legacyCombat } : {}),
      }),
    );
  }

  entries.push(...getDvinteVariantSpells());

  return entries.sort((a, b) => a.id.localeCompare(b.id));
}
