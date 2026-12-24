import fs from "node:fs";
import path from "node:path";
import { CLASSES, KNOWLEDGE_SKILL_IDS } from "@/lib/data/srd/classes";
import { PRESTIGE_CLASSES } from "@/lib/data/srd/prestige-classes";
import { RACES } from "@/lib/data/srd/races";
import {
  COMPENDIUM_RULESET,
  COMPENDIUM_RULES_VERSION,
  SRD_UPSTREAM_SOURCE,
} from "@/lib/data/compendium/legal";
import {
  ClassEntrySchema,
  PrestigeClassEntrySchema,
  RaceEntrySchema,
  type ClassEntry,
  type PrestigeClassEntry,
  type RaceEntry,
} from "@/lib/data/compendium/schema";
import { parseHtmlTables, slugify } from "./shared";

const LEGACY_CLASSES_BY_ID = new Map(CLASSES.map((c) => [c.id, c]));
const LEGACY_PRESTIGE_BY_ID = new Map(PRESTIGE_CLASSES.map((p) => [p.id, p]));
const LEGACY_RACES_BY_ID = new Map(RACES.map((r) => [r.id, r]));

const KNOWLEDGE_SUBSKILL_BY_EN: Readonly<Record<string, string>> = {
  arcana: "knowledge-arcana",
  "architecture and engineering": "knowledge-architecture",
  dungeoneering: "knowledge-dungeoneering",
  geography: "knowledge-geography",
  history: "knowledge-history",
  local: "knowledge-local",
  nature: "knowledge-nature",
  "nobility and royalty": "knowledge-nobility",
  religion: "knowledge-religion",
  "the planes": "knowledge-planes",
};

function mapKnowledgeSubskill(specRaw: string): string[] {
  const clean = specRaw.trim().toLowerCase();
  if (/^all\b/.test(clean)) return [...KNOWLEDGE_SKILL_IDS];
  const exact = KNOWLEDGE_SUBSKILL_BY_EN[clean];
  return exact ? [exact] : ["knowledge"];
}

interface BaseClassMeta {
  namePt: string;
  hitDie: number;
  bab: "full" | "three-quarter" | "half";
  saves: { fort: "good" | "poor"; ref: "good" | "poor"; will: "good" | "poor" };
  skillPoints: number;
  alignmentRulePt: string;
  proficienciesPt: string;
  caster: "none" | "arcane" | "divine";
  casting?: "prepared" | "spontaneous";
  spellAbility?: "int" | "wis" | "cha";
  startingGoldGp: number;
  summaryPt: string;
}

const BASE_CLASS_META: Readonly<Record<string, BaseClassMeta>> = {
  barbarian: {
    namePt: "Bárbaro",
    hitDie: 12,
    bab: "full",
    saves: { fort: "good", ref: "poor", will: "poor" },
    skillPoints: 4,
    alignmentRulePt: "Qualquer não Leal.",
    proficienciesPt: "Armas simples e marciais; armaduras leves e médias; escudos (exceto escudo de corpo).",
    caster: "none",
    startingGoldGp: 100,
    summaryPt: "Combatente feroz de d12 PV com Fúria, Movimento Rápido, Esquiva Sobrenatural e Redução de Dano.",
  },
  bard: {
    namePt: "Bardo",
    hitDie: 6,
    bab: "three-quarter",
    saves: { fort: "poor", ref: "good", will: "good" },
    skillPoints: 6,
    alignmentRulePt: "Qualquer não Leal.",
    proficienciesPt: "Armas simples + arco curto, chicote, espada longa, porrete, rapieira; armaduras leves e escudos (exceto corpo).",
    caster: "arcane",
    casting: "spontaneous",
    spellAbility: "cha",
    startingGoldGp: 100,
    summaryPt: "Conjurador arcano espontâneo (0–6º círculo), Música de Bardo, Conhecimento de Bardo e muitas perícias.",
  },
  cleric: {
    namePt: "Clérigo",
    hitDie: 8,
    bab: "three-quarter",
    saves: { fort: "good", ref: "poor", will: "good" },
    skillPoints: 2,
    alignmentRulePt: "Até um passo de distância da divindade.",
    proficienciesPt: "Armas simples; todas as armaduras e escudos (exceto escudo de corpo).",
    caster: "divine",
    casting: "prepared",
    spellAbility: "wis",
    startingGoldGp: 125,
    summaryPt: "Conjurador divino preparado (0–9º círculo) com dois Domínios, Expulsar/Fascinar Mortos-Vivos e cura espontânea.",
  },
  druid: {
    namePt: "Druida",
    hitDie: 8,
    bab: "three-quarter",
    saves: { fort: "good", ref: "poor", will: "good" },
    skillPoints: 4,
    alignmentRulePt: "Qualquer Neutro (NB, LN, N, CN ou NM).",
    proficienciesPt: "Clava, adaga, dardo, bordão, cimitarra, foice, funda, lanças; armaduras leves/médias não metálicas e escudos de madeira.",
    caster: "divine",
    casting: "prepared",
    spellAbility: "wis",
    startingGoldGp: 50,
    summaryPt: "Conjurador divino da natureza (0–9º círculo) com Companheiro Animal, Forma Selvagem e invocação espontânea.",
  },
  fighter: {
    namePt: "Guerreiro",
    hitDie: 10,
    bab: "full",
    saves: { fort: "good", ref: "poor", will: "poor" },
    skillPoints: 2,
    alignmentRulePt: "Qualquer.",
    proficienciesPt: "Todas as armas simples e marciais; todas as armaduras e escudos (incluindo escudo de corpo).",
    caster: "none",
    startingGoldGp: 150,
    summaryPt: "Mestre marcial com BBA cheio e 11 talentos bônus de combate ao longo dos 20 níveis.",
  },
  monk: {
    namePt: "Monge",
    hitDie: 8,
    bab: "three-quarter",
    saves: { fort: "good", ref: "good", will: "good" },
    skillPoints: 4,
    alignmentRulePt: "Qualquer Leal (LB, LN ou LM).",
    proficienciesPt: "Clava, bestas, adaga, machadinha, azagaia, kama, nunchaku, bordão, sai, shuriken, siangham, funda; sem armaduras ou escudos.",
    caster: "none",
    startingGoldGp: 12,
    summaryPt: "Artista marcial sem armadura com Rajada de Golpes, bônus de Sabedoria na CA, Evasão e três resistências boas.",
  },
  paladin: {
    namePt: "Paladino",
    hitDie: 10,
    bab: "full",
    saves: { fort: "good", ref: "poor", will: "poor" },
    skillPoints: 2,
    alignmentRulePt: "Leal e Bom (LB).",
    proficienciesPt: "Todas as armas simples e marciais; todas as armaduras e escudos (exceto escudo de corpo).",
    caster: "divine",
    casting: "prepared",
    spellAbility: "wis",
    startingGoldGp: 150,
    summaryPt: "Campeão sagrado com Destruir o Mal, Graça Divina, Cura pelas Mãos, Montaria Especial e magias divinas (1–4º a partir do 4º nível).",
  },
  ranger: {
    namePt: "Ranger",
    hitDie: 8,
    bab: "full",
    saves: { fort: "good", ref: "good", will: "poor" },
    skillPoints: 6,
    alignmentRulePt: "Qualquer.",
    proficienciesPt: "Armas simples e marciais; armaduras leves e escudos (exceto escudo de corpo).",
    caster: "divine",
    casting: "prepared",
    spellAbility: "wis",
    startingGoldGp: 150,
    summaryPt: "Batedor com Inimigo Predileto, Estilo de Combate, Companheiro Animal, Rastrear e magias divinas (1–4º a partir do 4º nível).",
  },
  rogue: {
    namePt: "Ladino",
    hitDie: 6,
    bab: "three-quarter",
    saves: { fort: "poor", ref: "good", will: "poor" },
    skillPoints: 8,
    alignmentRulePt: "Qualquer.",
    proficienciesPt: "Armas simples + besta de mão, rapieira, porrete, arco curto, espada curta; armaduras leves; sem escudos.",
    caster: "none",
    startingGoldGp: 125,
    summaryPt: "Especialista em perícias (8 + Int/nível), Ataque Furtivo (até 10d6), Encontrar Armadilhas e Evasão.",
  },
  sorcerer: {
    namePt: "Feiticeiro",
    hitDie: 4,
    bab: "half",
    saves: { fort: "poor", ref: "poor", will: "good" },
    skillPoints: 2,
    alignmentRulePt: "Qualquer.",
    proficienciesPt: "Armas simples; sem armaduras ou escudos.",
    caster: "arcane",
    casting: "spontaneous",
    spellAbility: "cha",
    startingGoldGp: 75,
    summaryPt: "Conjurador arcano espontâneo baseado em Carisma (0–9º círculo), com grande volume diário e repertório conhecido.",
  },
  wizard: {
    namePt: "Mago",
    hitDie: 4,
    bab: "half",
    saves: { fort: "poor", ref: "poor", will: "good" },
    skillPoints: 2,
    alignmentRulePt: "Qualquer.",
    proficienciesPt: "Clava, adaga, besta pesada, besta leve, bordão; sem armaduras ou escudos.",
    caster: "arcane",
    casting: "prepared",
    spellAbility: "int",
    startingGoldGp: 75,
    summaryPt: "Conjurador arcano erudito baseado em Inteligência (0–9º círculo), usa grimório, Familiar e talentos bônus metamágicos/criação.",
  },
};

function parseClassSkillsFromSection(sec: string): string[] {
  const m = sec.match(/class skills[^:]*are\s+([^.]+)\./i);
  if (!m) return [];
  const ids: string[] = [];
  const push = (id: string) => {
    if (id && !ids.includes(id)) ids.push(id);
  };
  let body = m[1]!;
  for (const km of body.matchAll(/Knowledge\s*\(([^)]+)\)(?:\s*\(Int\))?/gi)) {
    for (const id of mapKnowledgeSubskill(km[1]!)) push(id);
  }
  body = body
    .replace(/Knowledge\s*\([^)]+\)(?:\s*\(Int\))?/gi, "")
    .replace(/\([^)]+\)/g, "")
    .replace(/\band\b/gi, ",");
  for (const part of body.split(",")) {
    const sl = slugify(part.trim());
    if (sl) push(sl);
  }
  return ids;
}

function parseLevelFeaturesAndSpells(sec: string, maxLevels: number): {
  featuresByLevel: { level: number; features: string[] }[];
  spellsPerDay?: Record<string, number[]>;
  spellsKnown?: Record<string, number[]>;
} {
  const tables = parseHtmlTables(sec);
  const mainTable = tables.find((t) =>
    t.rows.some((r) => /^1st$/i.test(r[0] ?? "")),
  );
  const featuresByLevel: { level: number; features: string[] }[] = [];
  const spellsPerDay: Record<string, number[]> = {};
  let hasSpellCols = false;

  if (mainTable) {
    // Detecta índice da coluna Special e se há colunas numéricas de magias por dia
    const headerRows = mainTable.rows.filter((r) => !/^\d+(?:st|nd|rd|th)$/i.test(r[0] ?? ""));
    const flatHeader = headerRows.flat().map((c) => c.toLowerCase());
    const specialColIdx = headerRows
      .map((r) => r.findIndex((c) => /^special$/i.test(c)))
      .find((idx) => idx >= 0) ?? 5;
    const hasZeroCircle = flatHeader.some((c) => c === "0");

    for (const row of mainTable.rows) {
      const lvlMatch = row[0]?.match(/^(\d+)(?:st|nd|rd|th)$/i);
      if (!lvlMatch) continue;
      const lvl = Number(lvlMatch[1]);
      if (lvl < 1 || lvl > maxLevels) continue;
      const specText = row[specialColIdx] ?? "";
      const features =
        !specText || specText === "—" || specText === "-"
          ? []
          : specText
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean);
      featuresByLevel.push({ level: lvl, features });

      // Colunas após Special que são números ou "—" representam espaços de magia por círculo
      const trailing = row.slice(specialColIdx + 1);
      if (trailing.length >= 4 && trailing.every((c) => /^(\d+(\+1)?|—|-)$/.test(c))) {
        hasSpellCols = true;
        const parsed = trailing.map((c) => {
          const n = c.match(/^(\d+)/);
          return n ? Number(n[1]) : 0;
        });
        // Se não há círculo 0 (Paladino/Ranger/Assassino/Algoz), insere 0 no índice 0 para manter convenção índice=círculo
        spellsPerDay[String(lvl)] = hasZeroCircle ? parsed : [0, ...parsed];
      }
    }
  }

  // Verifica tabela separada de Spells Known (Bardo, Feiticeiro)
  let spellsKnown: Record<string, number[]> | undefined;
  const knownTable = tables.find((t) => /Spells Known/i.test(t.caption));
  if (knownTable) {
    spellsKnown = {};
    for (const row of knownTable.rows) {
      const lvlMatch = row[0]?.match(/^(\d+)(?:st|nd|rd|th)$/i);
      if (!lvlMatch) continue;
      const lvl = Number(lvlMatch[1]);
      spellsKnown[String(lvl)] = row.slice(1).map((c) => {
        const n = c.match(/^(\d+)/);
        return n ? Number(n[1]) : 0;
      });
    }
  }

  return {
    featuresByLevel,
    ...(hasSpellCols ? { spellsPerDay } : {}),
    ...(spellsKnown ? { spellsKnown } : {}),
  };
}

export function extractAllBaseClasses(srdDir: string): ClassEntry[] {
  const files = [
    "basic-rules-and-legal/character-classes-i.md",
    "basic-rules-and-legal/character-classes-ii.md",
  ];
  const entries: ClassEntry[] = [];

  for (const rel of files) {
    const md = fs.readFileSync(path.join(srdDir, rel), "utf8");
    for (const sec of md.split(/^## /m).slice(1)) {
      const lines = sec.trim().split(/\r?\n/);
      const nameEn = lines[0]!.trim();
      const id = slugify(nameEn);
      const meta = BASE_CLASS_META[id];
      if (!meta) continue;

      const legacy = LEGACY_CLASSES_BY_ID.get(id);
      const parsed = parseLevelFeaturesAndSpells(sec, 20);
      const classSkills = parseClassSkillsFromSection(sec);
      const bodyEn = sec
        .replace(/<table[\s\S]*?<\/table>/gi, " ")
        .replace(/<[^>]+>/g, " ")
        .replace(/\s+/g, " ")
        .trim();

      const isImplemented = Boolean(legacy);
      const isPartial =
        isImplemented && (id === "paladin" || id === "ranger" || id === "cleric" || id === "wizard");
      const support = !isImplemented ? "reference" : isPartial ? "partial" : "automated";

      entries.push(
        ClassEntrySchema.parse({
          id,
          kind: "class",
          ruleset: COMPENDIUM_RULESET,
          rulesVersion: COMPENDIUM_RULES_VERSION,
          editionScope: "core",
          namePt: meta.namePt,
          nameEn,
          aliases: [nameEn.toLowerCase(), meta.namePt.toLowerCase()],
          tags: ["classe", "classe-base", meta.caster !== "none" ? "conjurador" : "marcial"],
          source: {
            collection: SRD_UPSTREAM_SOURCE.collection,
            file: rel,
            anchor: id,
            commit: SRD_UPSTREAM_SOURCE.pinnedCommit,
            license: SRD_UPSTREAM_SOURCE.license,
            oglStatus: "open-game-content",
          },
          translation: { status: "reviewed-pt", wave: 1 },
          summaryPt: meta.summaryPt,
          descriptionPt: `${meta.namePt} (d${meta.hitDie} PV; ${meta.skillPoints} + Int perícias/nível). Tendência: ${meta.alignmentRulePt} Proficiências: ${meta.proficienciesPt} ${meta.summaryPt}`,
          descriptionEn: bodyEn,
          support,
          supportedModes: isImplemented
            ? ["compendium", "sheet", "arena", "story", "mesa"]
            : ["compendium", "mesa"],
          ...(id === "paladin" || id === "ranger"
            ? { limitationsPt: "Classe jogável em combate; conjuração divina do 4º nível em diante entra na Fase 4A." }
            : !isImplemented
              ? { limitationsPt: "Entrada completa no compêndio; criação e progressão desta classe entram na Fase 4A." }
              : {}),
          relatedIds: [],
          hitDie: meta.hitDie,
          bab: meta.bab,
          saves: meta.saves,
          skillPointsPerLevel: meta.skillPoints,
          classSkills: legacy?.classSkills ?? classSkills,
          alignmentRulePt: meta.alignmentRulePt,
          proficienciesPt: meta.proficienciesPt,
          caster: meta.caster,
          ...(meta.casting ? { casting: meta.casting } : {}),
          ...(meta.spellAbility ? { spellAbility: meta.spellAbility } : {}),
          ...(parsed.spellsPerDay ? { spellsPerDay: parsed.spellsPerDay } : {}),
          ...(parsed.spellsKnown ? { spellsKnown: parsed.spellsKnown } : {}),
          startingGoldGp: meta.startingGoldGp,
          featuresByLevel: parsed.featuresByLevel,
        }),
      );
    }
  }

  return entries.sort((a, b) => a.id.localeCompare(b.id));
}

interface PrestigeMeta {
  namePt: string;
  maxLevels: 5 | 10;
  hitDie: number;
  bab: "full" | "three-quarter" | "half";
  saves: { fort: "good" | "poor"; ref: "good" | "poor"; will: "good" | "poor" };
  skillPoints: number;
  spellAdvancement: PrestigeClassEntry["spellcastingAdvancement"];
  ownSpellListId?: string;
  summaryPt: string;
}

const PRESTIGE_META: Readonly<Record<string, PrestigeMeta>> = {
  "arcane-archer": {
    namePt: "Arqueiro Arcano",
    maxLevels: 10,
    hitDie: 8,
    bab: "full",
    saves: { fort: "good", ref: "good", will: "poor" },
    skillPoints: 4,
    spellAdvancement: "none",
    summaryPt: "Mestre elfo/meio-elfo do arco que imbui flechas com aprimoramento mágico e magias de área.",
  },
  "arcane-trickster": {
    namePt: "Trapaceiro Arcano",
    maxLevels: 10,
    hitDie: 4,
    bab: "half",
    saves: { fort: "poor", ref: "good", will: "good" },
    skillPoints: 4,
    spellAdvancement: "full-arcane",
    summaryPt: "Combina progressão arcana completa (10/10), Ataque Furtivo (+5d6) e Ladinagem à Distância.",
  },
  archmage: {
    namePt: "Arquimago",
    maxLevels: 5,
    hitDie: 4,
    bab: "half",
    saves: { fort: "poor", ref: "poor", will: "good" },
    skillPoints: 2,
    spellAdvancement: "full-arcane",
    summaryPt: "Alta Arcana de 5 níveis com progressão completa de conjuração (Moldar Magia, Maestria nos Elementos, Fogo Arcano).",
  },
  assassin: {
    namePt: "Assassino",
    maxLevels: 10,
    hitDie: 6,
    bab: "three-quarter",
    saves: { fort: "poor", ref: "good", will: "poor" },
    skillPoints: 4,
    spellAdvancement: "own-list",
    ownSpellListId: "assassin",
    summaryPt: "Especialista letal com Ataque Mortal, Ataque Furtivo, Uso de Venenos e lista arcana própria (1–4º círculo).",
  },
  blackguard: {
    namePt: "Algoz",
    maxLevels: 10,
    hitDie: 10,
    bab: "full",
    saves: { fort: "good", ref: "poor", will: "poor" },
    skillPoints: 2,
    spellAdvancement: "own-list",
    ownSpellListId: "blackguard",
    summaryPt: "Campeão profano com Destruir o Bem, Bênção Sombria, Aura de Desespero, Servo Abissal e lista divina própria (1–4º).",
  },
  "dragon-disciple": {
    namePt: "Discípulo do Dragão",
    maxLevels: 10,
    hitDie: 12,
    bab: "three-quarter",
    saves: { fort: "good", ref: "poor", will: "good" },
    skillPoints: 2,
    spellAdvancement: "partial",
    summaryPt: "Desperta linhagem dracônica com d12 PV, bônus de atributos/armadura natural, arma de sopro, asas e modelo Meio-Dragão.",
  },
  duelist: {
    namePt: "Duelista",
    maxLevels: 10,
    hitDie: 10,
    bab: "full",
    saves: { fort: "poor", ref: "good", will: "poor" },
    skillPoints: 4,
    spellAdvancement: "none",
    summaryPt: "Esgrimista ágil sem armadura que soma Inteligência na CA (Defesa Astuta) e causa Golpe Preciso.",
  },
  "dwarven-defender": {
    namePt: "Defensor Anão",
    maxLevels: 10,
    hitDie: 12,
    bab: "full",
    saves: { fort: "good", ref: "poor", will: "good" },
    skillPoints: 2,
    spellAdvancement: "none",
    summaryPt: "Bastião anão de d12 PV com Postura Defensiva, bônus de CA crescente, Esquiva Sobrenatural e Redução de Dano.",
  },
  "eldritch-knight": {
    namePt: "Cavaleiro Arcano",
    maxLevels: 10,
    hitDie: 6,
    bab: "full",
    saves: { fort: "good", ref: "poor", will: "poor" },
    skillPoints: 2,
    spellAdvancement: "partial",
    summaryPt: "Híbrido marcial-arcano com BBA cheio (10/10) e +9 níveis de progressão de conjuração arcana.",
  },
  hierophant: {
    namePt: "Hierofante",
    maxLevels: 5,
    hitDie: 8,
    bab: "half",
    saves: { fort: "good", ref: "poor", will: "good" },
    skillPoints: 2,
    spellAdvancement: "none",
    summaryPt: "Conjurador divino de elite (5 níveis) com Alcance Divino, Poder Mágico e habilidades especiais de canalização.",
  },
  "horizon-walker": {
    namePt: "Andarilho do Horizonte",
    maxLevels: 10,
    hitDie: 8,
    bab: "full",
    saves: { fort: "good", ref: "poor", will: "poor" },
    skillPoints: 4,
    spellAdvancement: "none",
    summaryPt: "Explorador de terrenos naturais e planares com Maestria de Terreno e Maestria Planar (Porta Dimensional, resistências).",
  },
  loremaster: {
    namePt: "Mestre do Conhecimento",
    maxLevels: 10,
    hitDie: 4,
    bab: "half",
    saves: { fort: "poor", ref: "poor", will: "good" },
    skillPoints: 4,
    spellAdvancement: "full-any",
    summaryPt: "Sábio com progressão completa de conjuração (10/10), Segredos permanentes e Tradição.",
  },
  "mystic-theurge": {
    namePt: "Teurgo Místico",
    maxLevels: 10,
    hitDie: 4,
    bab: "half",
    saves: { fort: "poor", ref: "poor", will: "good" },
    skillPoints: 2,
    spellAdvancement: "dual-arcane-divine",
    summaryPt: "Avança simultaneamente +1 nível de conjuração arcana E +1 nível de conjuração divina em todos os 10 níveis.",
  },
  shadowdancer: {
    namePt: "Dançarino das Sombras",
    maxLevels: 10,
    hitDie: 8,
    bab: "three-quarter",
    saves: { fort: "poor", ref: "good", will: "poor" },
    skillPoints: 6,
    spellAdvancement: "none",
    summaryPt: "Mestre da furtividade com Esconder-se à Plena Vista, Salto nas Sombras, Invocar Sombra e Evasão.",
  },
  thaumaturgist: {
    namePt: "Taumaturgo",
    maxLevels: 5,
    hitDie: 4,
    bab: "half",
    saves: { fort: "poor", ref: "poor", will: "good" },
    skillPoints: 2,
    spellAdvancement: "full-any",
    summaryPt: "Especialista em invocação planar (5 níveis) com progressão completa de conjuração e Aliado Planar.",
  },
};

function parsePrestigeRequirements(sec: string): PrestigeClassEntry["requirements"] {
  const reqSec = sec.split("### Requirements")[1]?.split("### Class Skills")[0] ?? "";
  const field = (label: string): string | undefined =>
    reqSec.match(new RegExp(`\\*\\*${label}:\\*\\*\\s*(.+)`, "i"))?.[1]?.trim();

  const alignment = field("Alignment");
  const babRaw = field("Base Attack Bonus");
  const skillsRaw = field("Skills");
  const featsRaw = field("Feats");
  const spellsRaw = field("Spells") ?? field("Spellcasting");
  const specialRaw = field("Special");
  const raceRaw = field("Race");
  const profRaw = field("Weapon Proficiency");

  const minBab = babRaw ? Number(babRaw.match(/\+?(\d+)/)?.[1]) : undefined;

  const skills: { skillId: string; ranks: number }[] = [];
  const extraSkillNotes: string[] = [];
  if (skillsRaw) {
    for (const m of skillsRaw.matchAll(/([A-Za-z][A-Za-z\s()-]+?)\s+(\d+)\s+ranks?/gi)) {
      const rawName = m[1]!.replace(/^,\s*|^and\s+/i, "").trim();
      const ranks = Number(m[2]);
      const knowMatch = rawName.match(/^Knowledge\s*\(([^)]+)\)/i);
      if (knowMatch) {
        const spec = knowMatch[1]!.trim().toLowerCase();
        if (spec.includes("any two")) {
          skills.push({ skillId: "knowledge", ranks });
          extraSkillNotes.push(
            `Perícias: 2 especialidades distintas de Conhecimento com ${ranks} graduações cada.`,
          );
        } else {
          for (const mapped of mapKnowledgeSubskill(spec)) {
            skills.push({ skillId: mapped, ranks });
          }
        }
        continue;
      }
      const skillName = rawName.replace(/\s*\([^)]+\)/g, "").trim();
      const skillId = slugify(skillName);
      if (skillId) skills.push({ skillId, ranks });
    }
  }

  const feats: string[] = [];
  if (featsRaw) {
    for (const part of featsRaw.replace(/\.$/, "").split(",")) {
      const clean = part.replace(/\([^)]+\)/g, "").replace(/^and\s+/i, "").trim();
      if (!clean || /^any\b/i.test(clean)) continue;
      const id = slugify(clean);
      if (id) feats.push(id);
    }
  }

  const otherPt: string[] = [...extraSkillNotes];
  if (raceRaw) otherPt.push(`Raça: ${raceRaw}`);
  if (profRaw) otherPt.push(`Proficiência: ${profRaw}`);
  if (specialRaw) otherPt.push(`Especial: ${specialRaw}`);

  return {
    ...(alignment ? { alignmentPt: alignment } : {}),
    ...(minBab !== undefined && Number.isFinite(minBab) ? { minBab } : {}),
    skills,
    feats,
    ...(spellsRaw ? { spellcastingPt: spellsRaw } : {}),
    otherPt,
  };
}

export function extractAllPrestigeClasses(srdDir: string): PrestigeClassEntry[] {
  const file = "basic-rules-and-legal/prestige-classes.md";
  const md = fs.readFileSync(path.join(srdDir, file), "utf8");
  const entries: PrestigeClassEntry[] = [];

  for (const sec of md.split(/^## /m).slice(1)) {
    const lines = sec.trim().split(/\r?\n/);
    const nameEn = lines[0]!.trim();
    const id = slugify(nameEn);
    const meta = PRESTIGE_META[id];
    if (!meta) continue;

    const legacyPrestige = LEGACY_PRESTIGE_BY_ID.get(id);
    const parsed = parseLevelFeaturesAndSpells(sec, meta.maxLevels);
    const requirements = parsePrestigeRequirements(sec);
    const classSkills = legacyPrestige?.classSkills ?? parseClassSkillsFromSection(sec);
    const bodyEn = sec
      .replace(/<table[\s\S]*?<\/table>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim();

    entries.push(
      PrestigeClassEntrySchema.parse({
        id,
        kind: "prestige-class",
        ruleset: COMPENDIUM_RULESET,
        rulesVersion: COMPENDIUM_RULES_VERSION,
        editionScope: "core",
        namePt: meta.namePt,
        nameEn,
        aliases: [nameEn.toLowerCase(), meta.namePt.toLowerCase()],
        tags: [
          "classe-de-prestigio",
          "prestige-class",
          ...(meta.spellAdvancement !== "none" ? ["conjurador"] : ["marcial"]),
        ],
        source: {
          collection: SRD_UPSTREAM_SOURCE.collection,
          file,
          anchor: id,
          commit: SRD_UPSTREAM_SOURCE.pinnedCommit,
          license: SRD_UPSTREAM_SOURCE.license,
          oglStatus: "open-game-content",
        },
        translation: { status: "reviewed-pt", wave: 1 },
        summaryPt: meta.summaryPt,
        descriptionPt: `${meta.namePt} (Classe de Prestígio · ${meta.maxLevels} níveis · d${meta.hitDie} PV · ${meta.skillPoints} + Int perícias/nível). ${meta.summaryPt}`,
        descriptionEn: bodyEn,
        support: "partial",
        supportedModes: ["compendium", "sheet", "mesa"],
        limitationsPt:
          "Pré-requisitos, BBA, resistências, PV, perícias, avanço de conjuração e passivos ativos na ficha; habilidades ativas especiais de prestígio em combate entram na Fase 5.",
        relatedIds: [],
        maxLevels: meta.maxLevels,
        hitDie: meta.hitDie,
        bab: meta.bab,
        saves: meta.saves,
        skillPointsPerLevel: meta.skillPoints,
        classSkills,
        requirements,
        spellcastingAdvancement: meta.spellAdvancement,
        ...(meta.ownSpellListId ? { ownSpellListId: meta.ownSpellListId } : {}),
        featuresByLevel: parsed.featuresByLevel,
      }),
    );
  }

  return entries.sort((a, b) => a.id.localeCompare(b.id));
}

const RACE_EXTRA_PT: Readonly<
  Record<
    string,
    {
      sectionHeading: string;
      favoredClassPt: string;
      autoLang: string[];
      bonusLang: string[];
      summaryPt: string;
    }
  >
> = {
  human: {
    sectionHeading: "Humans",
    favoredClassPt: "Qualquer",
    autoLang: ["Comum"],
    bonusLang: ["Qualquer (exceto idiomas secretos como Druídico)"],
    summaryPt: "Médio, 9 m, +1 talento extra no 1º nível e +4 pontos de perícia (+1 por nível adicional).",
  },
  dwarf: {
    sectionHeading: "Dwarves",
    favoredClassPt: "Guerreiro",
    autoLang: ["Comum", "Anão"],
    bonusLang: ["Gigante", "Gnômico", "Goblin", "Orc", "Terran", "Subterrâneo"],
    summaryPt: "Médio, +2 Con / −2 Car, 6 m sem redução por armadura/carga, Visão no Escuro 18 m, +4 Estabilidade, +2 vs. veneno e magias.",
  },
  elf: {
    sectionHeading: "Elves",
    favoredClassPt: "Mago",
    autoLang: ["Comum", "Élfico"],
    bonusLang: ["Dracônico", "Gnoll", "Gnômico", "Goblin", "Orc", "Silvestre"],
    summaryPt: "Médio, +2 Des / −2 Con, 9 m, imune a sono, +2 vs. encantamentos, Visão na Penumbra, +2 Ouvir/Procurar/Observar.",
  },
  gnome: {
    sectionHeading: "Gnomes",
    favoredClassPt: "Bardo",
    autoLang: ["Comum", "Gnômico"],
    bonusLang: ["Dracônico", "Anão", "Élfico", "Gigante", "Goblin", "Orc"],
    summaryPt: "Pequeno, +2 Con / −2 For, 6 m, Visão na Penumbra, +2 vs. ilusões, +1 CD em ilusões, +1 ataque vs. kobolds/goblinoides.",
  },
  "half-elf": {
    sectionHeading: "Half-Elves",
    favoredClassPt: "Qualquer",
    autoLang: ["Comum", "Élfico"],
    bonusLang: ["Qualquer (exceto idiomas secretos)"],
    summaryPt: "Médio, 9 m, imune a sono, +2 vs. encantamentos, Visão na Penumbra, +2 Diplomacia/Obter Informação e Sangue Élfico.",
  },
  "half-orc": {
    sectionHeading: "Half-Orcs",
    favoredClassPt: "Bárbaro",
    autoLang: ["Comum", "Orc"],
    bonusLang: ["Dracônico", "Gigante", "Gnoll", "Goblin", "Abissal"],
    summaryPt: "Médio, +2 For / −2 Int / −2 Car, 9 m, Visão no Escuro 18 m e Sangue Orc.",
  },
  halfling: {
    sectionHeading: "Halflings",
    favoredClassPt: "Ladino",
    autoLang: ["Comum", "Halfling"],
    bonusLang: ["Anão", "Élfico", "Gnômico", "Goblin", "Orc"],
    summaryPt: "Pequeno, +2 Des / −2 For, 6 m, +1 em todos os testes de resistência, +2 Escalar/Saltar/Furtividade/Ouvir e +1 com armas de arremesso/funda.",
  },
};

export function extractAllRaces(srdDir: string): RaceEntry[] {
  const file = "basic-rules-and-legal/races.md";
  const md = fs.readFileSync(path.join(srdDir, file), "utf8");
  const sectionsByHeading = new Map<string, string>();
  for (const sec of md.split(/^## /m).slice(1)) {
    const title = sec.split(/\r?\n/)[0]!.trim();
    sectionsByHeading.set(title, sec);
  }

  return RACES.map((legacy) => {
    const extra = RACE_EXTRA_PT[legacy.id]!;
    const rawSec = sectionsByHeading.get(extra.sectionHeading) ?? "";
    const bodyEn = rawSec
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim();

    return RaceEntrySchema.parse({
      id: legacy.id,
      kind: "race",
      ruleset: COMPENDIUM_RULESET,
      rulesVersion: COMPENDIUM_RULES_VERSION,
      editionScope: "core",
      namePt: legacy.name,
      nameEn: extra.sectionHeading.replace(/ves$/, "f").replace(/s$/, ""),
      aliases: [legacy.id, legacy.name.toLowerCase(), extra.sectionHeading.toLowerCase()],
      tags: ["raca", legacy.size],
      source: {
        collection: SRD_UPSTREAM_SOURCE.collection,
        file,
        anchor: slugify(extra.sectionHeading),
        commit: SRD_UPSTREAM_SOURCE.pinnedCommit,
        license: SRD_UPSTREAM_SOURCE.license,
        oglStatus: "open-game-content",
      },
      translation: { status: "reviewed-pt", wave: 1 },
      summaryPt: extra.summaryPt,
      descriptionPt: `${legacy.name}. ${extra.summaryPt} Classe favorecida: ${extra.favoredClassPt}.`,
      descriptionEn: bodyEn || undefined,
      support: "automated",
      supportedModes: ["compendium", "sheet", "arena", "story", "mesa"],
      relatedIds: [],
      size: legacy.size === "small" ? "small" : "medium",
      speedFeet: legacy.speed,
      abilityMods: legacy.abilityMods,
      favoredClassPt: extra.favoredClassPt,
      automaticLanguagesPt: extra.autoLang,
      bonusLanguagesPt: extra.bonusLang,
      traitsPt: LEGACY_RACES_BY_ID.get(legacy.id)?.traits ?? [],
    });
  }).sort((a, b) => a.id.localeCompare(b.id));
}
