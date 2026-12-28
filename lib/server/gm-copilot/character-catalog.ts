import { z } from "zod";
import {
  CLASSES,
  CLERIC_DOMAINS_CATALOG,
  FEATS,
  PRESTIGE_CLASSES,
  RACES,
  SKILLS,
  isCoreClericDomain,
  wealthForLevel,
} from "@/lib/data/srd";
import {
  BODY_SLOT_PT,
  SCHOOL_PT,
  foldSearchText,
} from "@/lib/data/compendium/glossary";
import { getCompendiumManifest } from "@/lib/data/compendium/query";
import { getSpellShard } from "@/lib/data/compendium/shards";
import {
  getCanonicalShopCatalog,
  queryCanonicalShopCatalog,
} from "./shop-catalog";
import {
  SPELL_SCHOOLS,
  isStackableFeat,
  spellSchoolsInGame,
} from "@/lib/game/feats";
import { describePrestigeClassSupport } from "@/lib/game/multiclass";
import { HERO_TOKENS } from "@/lib/minis/kaykit";
import { POINT_BUY_TIERS } from "@/lib/rules/character";
import { SPELLS } from "@/lib/rules/spells/catalog";
import { isSpellRuntimeExecutable } from "@/lib/rules/spells/runtime-contract";
import { VESTIGES } from "@/lib/rules/binder";
import { WARLOCK_INVOCATIONS } from "@/lib/rules/warlock";

export type EngineSupportTier = "executable" | "sheet-only" | "catalog-only" | "unsupported";

export const FAVORED_ENEMY_CATALOG = [
  { id: "humanoid", name: "Humanoide" },
  { id: "undead", name: "Morto-vivo" },
  { id: "animal", name: "Animal" },
  { id: "magical beast", name: "Besta mágica" },
  { id: "monstrous humanoid", name: "Humanoide monstruoso" },
  { id: "giant", name: "Gigante" },
  { id: "aberration", name: "Aberração" },
  { id: "dragon", name: "Dragão" },
  { id: "outsider", name: "Extrplanar" },
  { id: "construct", name: "Construto" },
  { id: "elemental", name: "Elemental" },
  { id: "plant", name: "Planta" },
  { id: "ooze", name: "Gosma" },
  { id: "vermin", name: "Verme" },
  { id: "fey", name: "Fada" },
] as const;

export const VALID_FAVORED_ENEMIES = new Set<string>(
  FAVORED_ENEMY_CATALOG.map((item) => item.id),
);

export const characterCatalogFilterSchema = z.object({
  category: z
    .enum([
      "overview",
      "races",
      "classes",
      "prestige_classes",
      "domains",
      "feats",
      "skills",
      "spells",
      "invocations",
      "vestiges",
      "equipment",
      "tokens",
    ])
    .default("overview"),
  raceId: z.string().trim().max(40).optional(),
  classId: z.string().trim().max(40).optional(),
  level: z.number().int().min(1).max(20).optional(),
  spellCircle: z.number().int().min(0).max(9).optional(),
  equipmentSlot: z
    .enum([
      "weapon",
      "armor",
      "shield",
      "head",
      "eyes",
      "neck",
      "shoulders",
      "body",
      "torso",
      "arms",
      "hands",
      "ring",
      "waist",
      "feet",
      "slotless",
      "goods",
    ])
    .optional(),
  onlyExecutable: z.boolean().default(false),
  search: z.string().trim().max(80).optional(),
  cursor: z.string().regex(/^\d+$/).optional(),
  limit: z.number().int().min(1).max(40).default(20),
});

export type CharacterCatalogFilter = z.infer<typeof characterCatalogFilterSchema>;

const ARENA_SPELL_IDS = new Set<string>(SPELLS.map((s) => s.id));

function featSupportTier(effect: "arena" | "sheet" | "none"): EngineSupportTier {
  if (effect === "arena") return "executable";
  if (effect === "sheet") return "sheet-only";
  return "unsupported";
}

function paginate<T>(items: readonly T[], cursorRaw: string | undefined, limit: number) {
  const offset = cursorRaw ? Math.max(0, Number.parseInt(cursorRaw, 10)) : 0;
  const slice = items.slice(offset, offset + limit);
  const nextOffset = offset + slice.length;
  return {
    items: slice,
    total: items.length,
    offset,
    limit,
    nextCursor: nextOffset < items.length ? String(nextOffset) : null,
  };
}

function matchesSearch(searchFolded: string, fields: Array<string | undefined>): boolean {
  if (!searchFolded) return true;
  return fields.some((f) => f && foldSearchText(f).includes(searchFolded));
}

export const ENGINE_CHARACTER_LIMITATIONS = [
  "Talentos marcados como 'unsupported' (effect='none', ex.: Liderança) não possuem efeito no motor e não são aceitos na ficha mecânica; registre o conceito nas notas/papel narrativo do NPC.",
  "Talentos 'sheet-only' aplicam bônus numéricos reais na ficha (CA/perícias/testes/expulsão), mas efeitos narrativos especiais não automatizam sozinhos.",
  "Magias do Grimório 0º–9º (608 magias SRD) podem ser preparadas/conhecidas na ficha com validação real de lista e espaços; apenas magias marcadas como 'executable' executam efeitos automáticos no motor tático de combate (as demais são 'sheet-only' para resolução manual do Mestre).",
  "Classes de Prestígio exibem status explícito por classe ('executable', 'sheet-only' ou 'catalog-only'/'unsupported'); Justiciar executa captura não letal/Algemar, Metamorfo de Guerra executa poderes mórficos sobre Forma Selvagem/transformações, Bruxo/Hellfire Warlock executam Rajada Mística, Glaive Mística, Fogo Infernal, Resiliência Infernal e Escudo Infernal (com consentimento explícito), Pactuante/Naberius executa Pacto de Alma e Recuperação Acelerada de Atributos, Adepto da Estrela Verde aplica Rigor, RD/adamantina, Fortificação e NC Aprimorado, e Contemplativo executa Domínios Adicionais (nv 1/6), conjuração divina 10/10, Saúde Divina, Mente Escorregadia, Plenitude Divina, Corpo Divino, Alma Divina (RM 15+nv) e União Mística (Extraplanar Nativo, RD 10/mágico), exigindo aprovação narrativa do Mestre (contemplative-divine-contact) e mantendo Corpo Eterno em ficha/mesa.",
  "Entradas marcadas como 'catalog-only' ou rascunhos legados incompletos não entram como combate executável automático.",
  "Orçamento de equipamento de criação segue a Tabela de Riqueza por Nível SRD 3.5 (wealthForLevel); excedentes legados exigem autorização explícita do Mestre via legacyImport.",
] as const;

export function queryCharacterCatalog(filter: CharacterCatalogFilter): Record<string, unknown> {
  const manifest = getCompendiumManifest();
  const searchFolded = filter.search ? foldSearchText(filter.search) : "";
  const allSpells = getSpellShard();
  // Scoped Mesa-only pilot is not a generally executable MCP spell.
  const scopedUtilityOrRay = (id:string) => ["enervation","touch-of-idiocy","ray-of-exhaustion","spell-jump","remove-curse"].includes(id);
  const executableSpellsCount = allSpells.filter((s) => !scopedUtilityOrRay(s.id) && isSpellRuntimeExecutable(s.id)).length;
  const canonicalShopItems = getCanonicalShopCatalog().filter((item) => item.purchasable);

  const header = {
    rulesVersion: manifest.rulesVersion,
    category: filter.category,
    levelRange: { min: 1, max: 20 },
    pointBuyTiers: POINT_BUY_TIERS.map((t) => ({
      id: t.id,
      label: t.label,
      points: t.points,
    })),
    ...(filter.classId && filter.level
      ? (() => {
          const base = CLASSES.find((c) => c.id === filter.classId);
          return base
            ? {
                wealthBudgetGp: wealthForLevel(base.id, filter.level),
              }
            : {};
        })()
      : {}),
    limitations: [...ENGINE_CHARACTER_LIMITATIONS],
  };

  if (filter.category === "overview") {
    return {
      ...header,
      counts: {
        races: RACES.length,
        baseClasses: CLASSES.length,
        prestigeClasses: PRESTIGE_CLASSES.length,
        domains: CLERIC_DOMAINS_CATALOG.length,
        skills: SKILLS.length,
        featsTotal: FEATS.length,
        featsExecutable: FEATS.filter((f) => f.effect === "arena").length,
        featsSheetOnly: FEATS.filter((f) => f.effect === "sheet").length,
        featsUnsupported: FEATS.filter((f) => f.effect === "none").length,
        spellsTotal: allSpells.length,
        spellsExecutable: executableSpellsCount,
        invocationsTotal: WARLOCK_INVOCATIONS.length,
        invocationsExecutable: WARLOCK_INVOCATIONS.filter((i) => i.support === "executable").length,
        vestigesTotal: VESTIGES.length,
        vestigesExecutable: VESTIGES.filter((v) => v.support === "executable").length,
        equipmentItems: canonicalShopItems.length,
        tokens: HERO_TOKENS.length,
      },
      races: RACES.map((r) => ({
        id: r.id,
        name: r.name,
        size: r.size,
        speed: r.speed,
        abilityMods: r.abilityMods,
        bonusFeat: r.bonusFeat,
      })),
      baseClasses: CLASSES.map((c) => ({
        id: c.id,
        name: c.name,
        hitDie: c.hitDie,
        bab: c.bab,
        caster: c.caster,
        casting: c.casting ?? null,
        spellAbility: c.spellAbility ?? null,
        weaponProficiency: c.weaponProficiency,
        armorProficiency: c.armorProficiency,
        shield: c.shield,
      })),
      alignments: ["LB", "NB", "CB", "LN", "N", "CN", "LM", "NM", "CM"],
      spellSchools: SPELL_SCHOOLS,
      executableSpellSchools: spellSchoolsInGame(),
      favoredEnemies: FAVORED_ENEMY_CATALOG,
      gearSlots: Object.entries(BODY_SLOT_PT).map(([id, label]) => ({ id, label })),
    };
  }

  if (filter.category === "races") {
    const filtered = RACES.filter(
      (r) =>
        (!filter.raceId || r.id === filter.raceId) &&
        matchesSearch(searchFolded, [r.id, r.name, ...r.traits]),
    ).map((r) => ({
      id: r.id,
      name: r.name,
      size: r.size,
      speed: r.speed,
      abilityMods: r.abilityMods,
      bonusFeat: r.bonusFeat,
      extraSkillPoints: r.extraSkillPoints,
      skillMods: r.skillMods,
      traits: r.traits,
      vision: r.vision,
      supportStatus: "executable" as EngineSupportTier,
    }));
    const page = paginate(filtered, filter.cursor, filter.limit);
    return { ...header, ...page };
  }

  if (filter.category === "classes") {
    const filtered = CLASSES.filter(
      (c) =>
        (!filter.classId || c.id === filter.classId) &&
        matchesSearch(searchFolded, [c.id, c.name, ...(c.aliases ?? []), c.sourceLabelPt]),
    )
      .map((c) => ({
        id: c.id,
        name: c.name,
        editionScope: c.editionScope ?? "core",
        ...(c.sourceLabelPt ? { sourceLabelPt: c.sourceLabelPt } : {}),
        ...(c.sourceRefPt ? { sourceRefPt: c.sourceRefPt } : {}),
        magicSystem: c.magicSystem ?? (c.caster !== "none" ? "spells" : "none"),
        hitDie: c.hitDie,
        bab: c.bab,
        saves: { fort: c.fort, ref: c.ref, will: c.will },
        skillPoints: c.skillPoints,
        weaponProficiency: c.weaponProficiency,
        extraWeaponProficiencies: c.extraWeaponProficiencies ?? [],
        armorProficiency: c.armorProficiency,
        shield: c.shield,
        bonusFeatLevels: c.bonusFeatLevels,
        caster: c.caster,
        casting: c.casting ?? null,
        spellAbility: c.spellAbility ?? null,
        halfCaster: Boolean(c.halfCaster),
        startingGoldGp: c.startingGold,
        supportStatus: (c.supportTier ?? "executable") as EngineSupportTier,
      }))
      .filter((c) => !filter.onlyExecutable || c.supportStatus === "executable");
    const page = paginate(filtered, filter.cursor, filter.limit);
    return { ...header, ...page };
  }

  if (filter.category === "prestige_classes") {
    const filtered = PRESTIGE_CLASSES.filter(
      (p) =>
        (!filter.classId || p.id === filter.classId) &&
        matchesSearch(searchFolded, [p.id, p.name, p.summaryPt, ...(p.aliases ?? [])]),
    )
      .map((p) => {
        const support = describePrestigeClassSupport(p);
        return {
          id: p.id,
          name: p.name,
          editionScope: p.editionScope ?? "core",
          ...(p.sourceLabelPt ? { sourceLabelPt: p.sourceLabelPt } : {}),
          ...(p.sourceRefPt ? { sourceRefPt: p.sourceRefPt } : {}),
          maxLevels: p.maxLevels,
          hitDie: p.hitDie,
          bab: p.bab,
          saves: { fort: p.fort, ref: p.ref, will: p.will },
          skillPoints: p.skillPoints,
          spellcastingAdvancement: p.spellcastingAdvancement,
          requirements: p.requirements,
          summaryPt: p.summaryPt,
          supportStatus: support.engineTier as EngineSupportTier,
          supportTier: support.tier,
          blockers: support.blockers,
          ...(support.blockers.length > 0
            ? {
                limitation: support.summaryPt,
              }
            : {}),
        };
      })
      .filter((p) => !filter.onlyExecutable || p.supportStatus === "executable");
    const page = paginate(filtered, filter.cursor, filter.limit);
    return { ...header, ...page };
  }

  if (filter.category === "invocations") {
    const filtered = WARLOCK_INVOCATIONS.map((inv) => ({
      id: inv.id,
      namePt: inv.namePt,
      nameEn: inv.nameEn,
      grade: inv.grade,
      category: inv.category,
      equivalentSpellLevel: inv.equivalentSpellLevel,
      action: inv.action,
      rangeFeet: inv.rangeFeet ?? null,
      srApplies: inv.srApplies,
      sourceRefPt: inv.sourceRefPt,
      summaryPt: inv.summaryPt,
      supportStatus: (
        inv.support === "executable"
          ? "executable"
          : inv.support === "sheet-only"
            ? "sheet-only"
            : "catalog-only"
      ) as EngineSupportTier,
    })).filter((inv) => {
      if (filter.onlyExecutable && inv.supportStatus !== "executable") return false;
      return matchesSearch(searchFolded, [
        inv.id,
        inv.namePt,
        inv.nameEn,
        inv.grade,
        inv.category,
        inv.summaryPt,
      ]);
    });
    const page = paginate(filtered, filter.cursor, filter.limit);
    return { ...header, ...page };
  }

  if (filter.category === "vestiges") {
    const filtered = VESTIGES.map((v) => ({
      id: v.id,
      namePt: v.namePt,
      nameEn: v.nameEn,
      titlePt: v.titlePt,
      vestigeLevel: v.vestigeLevel,
      bindingDc: v.bindingDc,
      sourceRefPt: v.sourceRefPt,
      requirementNotePt: v.requirementNotePt,
      signPt: v.signPt,
      influencePt: v.influencePt,
      powers: v.powers,
      supportStatus: (
        v.support === "executable"
          ? "executable"
          : v.support === "sheet-only"
            ? "sheet-only"
            : "catalog-only"
      ) as EngineSupportTier,
    })).filter((v) => {
      if (filter.onlyExecutable && v.supportStatus !== "executable") return false;
      return matchesSearch(searchFolded, [v.id, v.namePt, v.nameEn, v.titlePt]);
    });
    const page = paginate(filtered, filter.cursor, filter.limit);
    return { ...header, ...page };
  }

  if (filter.category === "domains") {
    const filtered = CLERIC_DOMAINS_CATALOG.map((dom) => ({
      id: dom.id,
      name: dom.name,
      shortName: dom.shortName,
      source: dom.source,
      coreSelectable: isCoreClericDomain(dom.id),
      requiresGmApprovalId: dom.requiresGmApprovalId ?? null,
      grantedPower: dom.grantedPowerPt,
      note: dom.notePt ?? null,
      grantsClassSkills: dom.classSkills ? [...dom.classSkills] : [],
      skillBonuses: dom.skillBonuses ?? null,
      supportStatus: "executable" as EngineSupportTier,
    })).filter((d) => matchesSearch(searchFolded, [d.id, d.name, d.shortName, d.grantedPower]));
    const page = paginate(filtered, filter.cursor, filter.limit);
    return { ...header, ...page };
  }

  if (filter.category === "feats") {
    const filtered = FEATS.map((f) => {
      const supportStatus = featSupportTier(f.effect);
      const requiresChoice =
        f.id === "weapon-focus"
          ? "weaponFocusId"
          : f.id === "spell-focus"
            ? "spellFocusSchool"
            : f.id === "skill-focus"
              ? "skillFocusId"
              : f.id === "divine-metamagic"
                ? "divineMetamagicFeatId"
                : null;
      return {
        id: f.id,
        name: f.name,
        ...(f.aliases && f.aliases.length > 0 ? { aliases: [...f.aliases] } : {}),
        summary: f.summary,
        supportStatus,
        effect: f.effect,
        repeatable: Boolean(f.repeatable) && isStackableFeat(f.id),
        metamagic: Boolean(f.metamagic),
        requiresChoice,
        prereq: f.prereq ?? null,
      };
    }).filter((f) => {
      if (filter.onlyExecutable && f.supportStatus === "unsupported") return false;
      if (filter.level && f.prereq?.characterLevel && f.prereq.characterLevel > filter.level) {
        return false;
      }
      if (
        filter.classId &&
        f.prereq?.classLevel &&
        f.prereq.classLevel.classId !== filter.classId
      ) {
        return false;
      }
      if (filter.classId && f.prereq?.animalCompanion) {
        if (filter.classId !== "druid" && filter.classId !== "ranger") return false;
        if (filter.classId === "ranger" && filter.level !== undefined && filter.level < 4) {
          return false;
        }
      }
      return matchesSearch(searchFolded, [f.id, f.name, ...(f.aliases ?? []), f.summary]);
    });
    const page = paginate(filtered, filter.cursor, filter.limit);
    return { ...header, ...page };
  }

  if (filter.category === "skills") {
    const classSkillSet = (() => {
      if (!filter.classId) return null;
      const base = CLASSES.find((c) => c.id === filter.classId);
      if (base) return new Set(base.classSkills);
      const prestige = PRESTIGE_CLASSES.find((p) => p.id === filter.classId);
      if (prestige) return new Set(prestige.classSkills);
      return null;
    })();
    const filtered = SKILLS.map((s) => ({
      id: s.id,
      name: s.name,
      ability: s.ability,
      armorCheck: s.armorCheck,
      trainedOnly: Boolean(s.trainedOnly),
      parentSkillId: s.parentSkillId ?? null,
      ...(classSkillSet
        ? {
            isClassSkill: classSkillSet.has(s.id),
            ...(filter.level
              ? {
                  maxRanks: classSkillSet.has(s.id)
                    ? filter.level + 3
                    : Math.floor((filter.level + 3) / 2),
                }
              : {}),
          }
        : {}),
      supportStatus: "executable" as EngineSupportTier,
    })).filter((s) => matchesSearch(searchFolded, [s.id, s.name, s.parentSkillId ?? undefined]));
    const page = paginate(filtered, filter.cursor, filter.limit);
    return { ...header, ...page };
  }

  if (filter.category === "spells") {
    const classListId = filter.classId?.trim() || undefined;
    const filtered = allSpells
      .map((s) => {
        const scopedRayPilot = s.id === "ray-of-exhaustion" || s.id==="touch-of-idiocy"||s.id==="enervation";
        const executable = !scopedUtilityOrRay(s.id) && isSpellRuntimeExecutable(s.id);
        const inArenaList = !scopedUtilityOrRay(s.id) && ARENA_SPELL_IDS.has(s.id);
        const levelForClass = classListId ? s.levelsByList[classListId] : undefined;
        return {
          id: s.id,
          namePt: s.namePt,
          nameEn: s.nameEn,
          school: s.school,
          schoolPt: SCHOOL_PT[s.school] ?? s.school,
          levelsByList: s.levelsByList,
          ...(levelForClass !== undefined ? { circleForClass: levelForClass } : {}),
          supportStatus: (executable ? "executable" : "sheet-only") as EngineSupportTier,
          inCombatList: inArenaList,
          ...(scopedRayPilot ? { executionScopePt: s.id==="enervation"?"Piloto interno Mesa GM, NPCs, C4; não disponível ao jogador.":s.id==="touch-of-idiocy"?"Somente piloto Mesa GM: Mago C2/Estender C3, alvo NPC, P3; ainda em homologação.":"Somente piloto Mesa GM: preparo de Mago C3 ou Estender C4, P3 habilitado; ainda em homologação." } : scopedUtilityOrRay(s.id) ? {executionScopePt: "Piloto pessoal de combate; outros alvos e MCP aguardam homologação."} : {}),
          compendiumSupport: s.support,
          castingTimePt: s.castingTimePt,
          rangeTextPt: s.range.textPt,
          summaryPt: s.summaryPt,
        };
      })
      .filter((s) => {
        if (filter.onlyExecutable && s.supportStatus !== "executable") return false;
        if (classListId && s.levelsByList[classListId] === undefined) return false;
        if (filter.spellCircle !== undefined) {
          if (classListId) {
            if (s.levelsByList[classListId] !== filter.spellCircle) return false;
          } else if (!Object.values(s.levelsByList).includes(filter.spellCircle)) {
            return false;
          }
        }
        return matchesSearch(searchFolded, [
          s.id,
          s.namePt,
          s.nameEn,
          s.school,
          s.schoolPt,
          s.summaryPt,
        ]);
      });
    const page = paginate(filtered, filter.cursor, filter.limit);
    return { ...header, ...page };
  }

  if (filter.category === "equipment") {
    const offset = filter.cursor ? Math.max(0, Number.parseInt(filter.cursor, 10)) : 0;
    const canonicalPage = queryCanonicalShopCatalog({
      query: filter.search,
      slot: filter.equipmentSlot,
      onlyAutomated: filter.onlyExecutable,
      onlyPurchasable: false,
      includeForgeCatalog: Boolean(filter.search && !filter.equipmentSlot),
      classId: filter.classId,
      level: filter.level,
      respectClassProficiency: Boolean(filter.classId),
      sort: filter.search ? "relevance" : "price-asc",
      page: 1,
      pageSize: 40,
    });

    // Quando o cursor pede offset > 0, pagina diretamente sobre todos os resultados canônicos filtrados.
    const fullResult =
      offset > 0 || canonicalPage.total > 40
        ? queryCanonicalShopCatalog({
            query: filter.search,
            slot: filter.equipmentSlot,
            onlyAutomated: filter.onlyExecutable,
            onlyPurchasable: false,
            includeForgeCatalog: Boolean(filter.search && !filter.equipmentSlot),
            classId: filter.classId,
            level: filter.level,
            respectClassProficiency: Boolean(filter.classId),
            sort: filter.search ? "relevance" : "price-asc",
            page: Math.floor(offset / filter.limit) + 1,
            pageSize: filter.limit,
          })
        : null;

    const sourceItems = fullResult
      ? fullResult.items
      : canonicalPage.items.slice(offset, offset + filter.limit);
    const total = fullResult ? fullResult.total : canonicalPage.total;
    const nextOffset = offset + sourceItems.length;

    const mappedItems = sourceItems.map((item) => ({
      id: item.id,
      name: item.namePt,
      namePt: item.namePt,
      nameEn: item.nameEn,
      kind: item.kind,
      category: item.category,
      slot: item.slot,
      slotLabelPt: item.slotLabelPt,
      priced: item.priced,
      priceGp: item.priceGp,
      priceCp: item.priceCp,
      unpricedReasonPt: item.unpricedReasonPt,
      purchasable: item.purchasable,
      composableViaForge: item.composableViaForge,
      magical: item.magical,
      proficiency: item.proficiency,
      twoHanded: item.twoHanded,
      armorKind: item.armorKind,
      nonMetallic: item.nonMetallic,
      bonuses: item.bonuses,
      summary: item.summaryPt,
      summaryPt: item.summaryPt,
      support: item.support,
      supportStatus: item.supportStatus,
      supportDescription: item.supportDescription,
      limitationsPt: item.limitationsPt,
      wildShapeBehavior: item.wildShapeBehavior,
    }));

    return {
      ...header,
      catalogSource: "canonical-compendium-shop",
      wildShapeRuleSummaryPt: canonicalPage.wildShapeRuleSummaryPt,
      supportLegend: canonicalPage.supportLegend,
      items: mappedItems,
      total,
      offset,
      limit: filter.limit,
      nextCursor: nextOffset < total ? String(nextOffset) : null,
    };
  }

  // tokens
  const filteredTokens = HERO_TOKENS.filter((t) =>
    matchesSearch(searchFolded, [t.id, t.label, t.kind, t.attack]),
  ).map((t) => ({
    id: t.id,
    name: t.label,
    kind: t.kind,
    attackVisual: t.attack,
    supportStatus: "executable" as EngineSupportTier,
  }));
  const page = paginate(filteredTokens, filter.cursor, filter.limit);
  return { ...header, ...page };
}
