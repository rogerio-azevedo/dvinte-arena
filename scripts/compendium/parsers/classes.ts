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

export function getDvinteVariantPrestigeClasses(): PrestigeClassEntry[] {
  const church = LEGACY_PRESTIGE_BY_ID.get("church-inquisitor");
  const justiciar = LEGACY_PRESTIGE_BY_ID.get("justiciar");
  const radiant = LEGACY_PRESTIGE_BY_ID.get("radiant-servant-of-pelor");

  return [
    PrestigeClassEntrySchema.parse({
      id: "church-inquisitor",
      kind: "prestige-class",
      ruleset: COMPENDIUM_RULESET,
      rulesVersion: COMPENDIUM_RULES_VERSION,
      editionScope: "dvinte-variant",
      namePt: "Inquisidor da Igreja",
      nameEn: "Church Inquisitor",
      aliases: ["church inquisitor", "inquisidor da igreja"],
      tags: [
        "classe-de-prestigio",
        "prestige-class",
        "conjurador",
        "divino",
        "complete-divine",
        "dvinte-variant",
      ],
      source: {
        collection: "Variante DVinte (Complete Divine, p. 26)",
        file: "lib/data/srd/prestige-classes.ts",
        anchor: "church-inquisitor",
        commit: SRD_UPSTREAM_SOURCE.pinnedCommit,
        license: SRD_UPSTREAM_SOURCE.license,
        oglStatus: "open-game-content",
      },
      translation: { status: "reviewed-pt", wave: 1 },
      summaryPt:
        "Inquisidor divino (Complete Divine) com +10/10 de conjuração divina, Domínio da Inquisição (+4 em dissipação), Perfurar Ilusão/Disfarce, Forçar Metamorfose e imunidade a encantamentos, compulsões e possessão.",
      descriptionPt:
        "Inquisidor da Igreja (Complete Divine, p. 26–28 · 10 níveis · d8 PV · BBA médio · Vontade boa · 4 + Int perícias/nível · sem novas proficiências). Avança +1 nível de conjurador divino em todos os 10 níveis. No 1º nível recebe Detectar o Mal à vontade (SM) e o Domínio da Inquisição (+4 em testes de dissipação e acesso às magias do domínio). Aos níveis seguintes ganha Imunidade a Encantamentos/Charms (2º), Perfurar Ilusão (3º — teste de Vontade automático ao ver ilusões), Perfurar Disfarce (4º — +4 competência em Observar contra Disfarce), Imunidade a Compulsões (5º), Forçar Metamorfose (6º — toque corporal com teste de dissipação que reverte metamorfose por 1d6 rodadas), Imunidade a Possessão (8º), Discernir Mentiras 3/dia (9º) e Descobrir a Verdade (10º).",
      support: "partial",
      supportedModes: ["compendium", "sheet", "mesa"],
      limitationsPt:
        "Pré-requisitos, BBA, resistências, PV, perícias, progressão divina 10/10 e acesso automático ao Domínio da Inquisição no grimório ativos na ficha; habilidades ativas/imunidades em combate ficam para mesa.",
      relatedIds: ["cleric", "zone-of-truth"],
      maxLevels: 10,
      hitDie: 8,
      bab: "three-quarter",
      saves: { fort: "poor", ref: "poor", will: "good" },
      skillPointsPerLevel: 4,
      classSkills: church?.classSkills ?? [
        "bluff",
        "concentration",
        "decipher-script",
        "diplomacy",
        "gather-information",
        "intimidate",
        "knowledge-arcana",
        "knowledge-local",
        "knowledge-planes",
        "knowledge-religion",
        "search",
        "sense-motive",
        "spellcraft",
      ],
      requirements: {
        alignmentPt: "Leal e Bom (LB) ou Leal e Neutro (LN).",
        skills: [
          { skillId: "knowledge-arcana", ranks: 4 },
          { skillId: "knowledge-religion", ranks: 4 },
          { skillId: "spellcraft", ranks: 4 },
        ],
        feats: [],
        spellcastingPt: "Capaz de conjurar Zona da Verdade como magia divina (2º círculo).",
        otherPt: [
          "Resistência base: Vontade +3.",
          "Especial: Membro de igreja ou ordem religiosa Leal e Boa que já tenha descoberto corrupção interna.",
        ],
      },
      spellcastingAdvancement: "full-divine",
      featuresByLevel: [
        { level: 1, features: ["Detectar o Mal (SM)", "Domínio da Inquisição (+4 dissipação)"] },
        { level: 2, features: ["Imune a Encantamentos (Charms) (Ext)"] },
        { level: 3, features: ["Perfurar Ilusão (Sob)"] },
        { level: 4, features: ["Perfurar Disfarce (+4 Observar vs. Disfarce) (Ext)"] },
        { level: 5, features: ["Imune a Compulsões (Ext)"] },
        { level: 6, features: ["Forçar Metamorfose (Sob)"] },
        { level: 7, features: [] },
        { level: 8, features: ["Imune a Possessão (Ext)"] },
        { level: 9, features: ["Discernir Mentiras 3/dia (SM)"] },
        { level: 10, features: ["Descobrir a Verdade (Sob)"] },
      ],
    }),
    PrestigeClassEntrySchema.parse({
      id: "radiant-servant-of-pelor",
      kind: "prestige-class",
      ruleset: COMPENDIUM_RULESET,
      rulesVersion: COMPENDIUM_RULES_VERSION,
      editionScope: "dvinte-variant",
      namePt: "Servo Radiante de Pelor",
      nameEn: "Radiant Servant of Pelor",
      aliases: ["radiant servant of pelor", "servo radiante de pelor", "rsop"],
      tags: [
        "classe-de-prestigio",
        "prestige-class",
        "conjurador",
        "divino",
        "complete-divine",
        "dvinte-variant",
      ],
      source: {
        collection: "Variante DVinte (Complete Divine, p. 52)",
        file: "lib/data/srd/prestige-classes.ts",
        anchor: "radiant-servant-of-pelor",
        commit: SRD_UPSTREAM_SOURCE.pinnedCommit,
        license: SRD_UPSTREAM_SOURCE.license,
        oglStatus: "open-game-content",
      },
      translation: { status: "reviewed-pt", wave: 1 },
      summaryPt:
        "Campeão solar (Complete Divine) com +10/10 de conjuração divina, Expulsão Maior Adicional (3 + Car/dia), Radiância, Aura de Proteção (+2 moral em Vontade), Domínio Adicional (nv 5) e Cura Potencializada/Maximizada/Suprema.",
      descriptionPt:
        "Servo Radiante de Pelor (Complete Divine, p. 52–54 · 10 níveis · d6 PV · BBA médio · Fortitude e Vontade boas · 2 + Int perícias/nível · proficiente em todas as armas simples/marciais, todas as armaduras e escudos). Avança +1 nível de conjurador divino em todos os 10 níveis e soma níveis a Clérigo para Expulsar Mortos-Vivos. No 1º nível recebe Expulsão Maior Adicional (3 + mod. Car vezes/dia) e Radiância (dobra o raio de magias com descritor [Luz] e +1 nível efetivo). Ganha Saúde Divina e Potencializar Cura (2º), Aura de Proteção (3º — +2 moral em Vontade para si e aliados a até 3 m), Domínio Adicional (5º — outro domínio de Pelor ou Glória/Purificação), Maximizar Cura (6º), Explosão de Energia Positiva (8º — gasta 2 expulsões; 1d6/nível em mortos-vivos a 30 m, Ref CD 10 + nv + Car metade) e Cura Suprema (10º — magias do domínio Cura são maximizadas e potencializadas).",
      support: "partial",
      supportedModes: ["compendium", "sheet", "mesa"],
      limitationsPt:
        "Pré-requisitos, BBA, resistências, PV, proficiências marciais/pesadas, progressão divina 10/10, Expulsão Maior Adicional (3 + Car/dia), Aura de Proteção (+2 Vontade) e 3º domínio bônus (nv 5) ativos na ficha; cura potencializada/maximizada/suprema e explosão positiva em combate ficam para mesa.",
      relatedIds: ["cleric", "extra-turning"],
      maxLevels: 10,
      hitDie: 6,
      bab: "three-quarter",
      saves: { fort: "good", ref: "poor", will: "good" },
      skillPointsPerLevel: 2,
      classSkills: radiant?.classSkills ?? [
        "concentration",
        "craft",
        "diplomacy",
        "heal",
        "knowledge-arcana",
        "knowledge-religion",
        "profession",
        "sense-motive",
        "spellcraft",
      ],
      requirements: {
        alignmentPt: "Neutro e Bom (NB).",
        skills: [
          { skillId: "heal", ranks: 5 },
          { skillId: "knowledge-religion", ranks: 9 },
        ],
        feats: ["extra-turning"],
        spellcastingPt: "Capaz de conjurar magias divinas de 1º círculo e acesso ao Domínio do Sol.",
        otherPt: [
          "Resistência base: Vontade +5.",
          "Especial: Divindade patrona Pelor (ou divindade solar equivalente em campanha).",
        ],
      },
      spellcastingAdvancement: "full-divine",
      featuresByLevel: [
        { level: 1, features: ["Expulsão Maior Adicional (3 + Car/dia)", "Radiância (Sob)", "Expulsar Mortos-Vivos (acumula)"] },
        { level: 2, features: ["Saúde Divina (Ext)", "Potencializar Cura (Ext)"] },
        { level: 3, features: ["Aura de Proteção (+2 moral Vontade, 3 m) (Sob)"] },
        { level: 4, features: [] },
        { level: 5, features: ["Domínio Adicional (Pelor, Glória ou Purificação)"] },
        { level: 6, features: ["Maximizar Cura (Ext)"] },
        { level: 7, features: [] },
        { level: 8, features: ["Explosão de Energia Positiva (Sob)"] },
        { level: 9, features: [] },
        { level: 10, features: ["Cura Suprema (Sob)"] },
      ],
    }),
    PrestigeClassEntrySchema.parse({
      id: "justiciar",
      kind: "prestige-class",
      ruleset: COMPENDIUM_RULESET,
      rulesVersion: COMPENDIUM_RULES_VERSION,
      editionScope: "dvinte-variant",
      namePt: "Justiciar",
      nameEn: "Justiciar",
      aliases: ["justiciar", "o justiciar"],
      tags: [
        "classe-de-prestigio",
        "prestige-class",
        "marcial",
        "captura",
        "nao-letal",
        "complete-warrior",
        "dvinte-variant",
      ],
      source: {
        collection: "Variante DVinte (Complete Warrior, pp. 59–61)",
        file: "lib/data/srd/prestige-classes.ts",
        anchor: "justiciar",
        commit: SRD_UPSTREAM_SOURCE.pinnedCommit,
        license: SRD_UPSTREAM_SOURCE.license,
        oglStatus: "open-game-content",
      },
      translation: { status: "reviewed-pt", wave: 1 },
      summaryPt:
        "Caçador da lei (Complete Warrior, pp. 59–61) especializado em captura não letal: Sob Custódia (sem −4 não letal com arma branca), Exaurir (+1d6 a +4d6 não letal), Agarrar Aprimorado, Ataque Incapacitante (−1 Força), Manha Urbana (+2/+4/+6), Algemar/Algemar Aprimorado e Intuição.",
      descriptionPt:
        "Justiciar (O Livro Completo do Guerreiro, pp. 59–61 · 10 níveis · d10 PV · BBA completo · Fortitude e Reflexos ruins · Vontade boa · 4 + Int perícias/nível · nenhuma proficiência adicional em armas, armaduras ou escudos). Especialista em capturar foras-da-lei vivos. No 1º nível recebe Sob Custódia (causa dano não letal com arma branca sem a penalidade de −4) e Exaurir (+1d6 de dano não letal extra usando Sob Custódia contra alvo vivo de anatomia compreensível, sem camuflagem, flanqueado ou sem bônus de Destreza na CA; escala para +2d6 no 4º, +3d6 no 7º e +4d6 no 10º; não multiplica no crítico e não impõe fadiga). No 2º nível ganha Agarrar Aprimorado (mesmo sem pré-requisitos) e Ataque Incapacitante (1 ponto de dano real de Força em acertos de Exaurir). No 3º nível ganha Usar Arma Exótica (algemas) e Manha Urbana (+2 em Obter Informação para localizar criminosos; +4 no 6º, +6 no 9º). No 5º nível recebe Algemar (algema um alvo humanoide imobilizado no Agarrar até 1 categoria maior usando corda, corrente ou algemas; teste oposto de Agarrar/Usar Cordas contra Agarrar/Arte da Fuga; alvo fica preso e indefeso). No 8º nível recebe Algemar Aprimorado (algema no Agarrar sem imobilizar antes; com Saque Rápido não precisa empunhar a amarra antes). No 10º nível recebe Intuição (teste secreto de Sobrevivência CD 15 + DV, 1×/dia/alvo, num raio de 1,5 km). Observação de Multiclasse: um paladino que se tornar justiciar pode continuar adquirindo níveis como paladino.",
      support: "partial",
      supportedModes: ["compendium", "sheet", "arena", "mesa"],
      limitationsPt:
        "Executáveis no motor: Sob Custódia, Exaurir (+1d6/+2d6/+3d6/+4d6), Agarrar Aprimorado, Ataque Incapacitante (−1 Força), Algemar (nv 5, exige Imobilizar) e Algemar Aprimorado (nv 8). Ficha/manual: Manha Urbana (bônus situacional em Obter Informação para localizar criminosos), Usar Arma Exótica (algemas na mão inábil) e Intuição (teste secreto de Sobrevivência pelo Mestre).",
      relatedIds: ["track", "skill-focus", "improved-grapple"],
      maxLevels: 10,
      hitDie: 10,
      bab: "full",
      saves: { fort: "poor", ref: "poor", will: "good" },
      skillPointsPerLevel: 4,
      classSkills: justiciar?.classSkills ?? [
        "open-lock",
        "bluff",
        "ride",
        "knowledge-arcana",
        "knowledge-architecture",
        "knowledge-dungeoneering",
        "knowledge-geography",
        "knowledge-history",
        "knowledge-local",
        "knowledge-nature",
        "knowledge-nobility",
        "knowledge-religion",
        "knowledge-planes",
        "heal",
        "disguise",
        "climb",
        "hide",
        "move-silently",
        "intimidate",
        "swim",
        "spot",
        "gather-information",
        "listen",
        "search",
        "jump",
        "sense-motive",
        "survival",
        "use-rope",
      ],
      requirements: {
        alignmentPt: "Qualquer Leal (LB, LN ou LM).",
        minBab: 6,
        skills: [
          { skillId: "gather-information", ranks: 5 },
          { skillId: "search", ranks: 5 },
          { skillId: "survival", ranks: 5 },
        ],
        feats: ["track", "skill-focus"],
        otherPt: [
          "Foco em Perícia deve ser especificamente em Obter Informação.",
          "Observação de Multiclasse: paladino que se tornar justiciar pode continuar avançando como paladino.",
        ],
      },
      spellcastingAdvancement: "none",
      featuresByLevel: [
        { level: 1, features: ["Sob Custódia (Ext)", "Exaurir +1d6 (Ext)"] },
        { level: 2, features: ["Agarrar Aprimorado (Ext)", "Ataque Incapacitante (Ext)"] },
        { level: 3, features: ["Usar Arma Exótica (algemas)", "Manha Urbana +2 (Ext)"] },
        { level: 4, features: ["Exaurir +2d6 (Ext)"] },
        { level: 5, features: ["Algemar (Ext)"] },
        { level: 6, features: ["Manha Urbana +4 (Ext)"] },
        { level: 7, features: ["Exaurir +3d6 (Ext)"] },
        { level: 8, features: ["Algemar Aprimorado (Ext)"] },
        { level: 9, features: ["Manha Urbana +6 (Ext)"] },
        { level: 10, features: ["Intuição (Sob)", "Exaurir +4d6 (Ext)"] },
      ],
    }),
  ];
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

  entries.push(...getDvinteVariantPrestigeClasses());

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
