import fs from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import rawLegacySubset from "./generated/legacy-runtime-subset.json";
import {
  COMPENDIUM_RULESET,
  COMPENDIUM_RULES_VERSION,
  OGL_NOTICE_PT,
  OGL_PRODUCT_IDENTITY_BLOCKLIST,
  OGL_SECTION_15,
  SRD_UPSTREAM_SOURCE,
  UnknownCompendiumEntryError,
  composeProtection,
  composeScroll,
  composeWeapon,
  findCompendiumEntry,
  getArmorShard,
  getClassShard,
  getCompendiumIndex,
  getCompendiumManifest,
  getConditionShard,
  getEquipmentAbilityShard,
  getFeatShard,
  getGoodsShard,
  getMagicItemShard,
  getMonsterShard,
  getPotionShard,
  getPrestigeClassShard,
  getRaceShard,
  getRuleShard,
  getShieldShard,
  getSkillShard,
  getSpecialMaterialShard,
  getSpellShard,
  getWeaponShard,
  hydrateLegacyInventory,
  listCompendiumEntries,
  resolveCompendiumEntry,
  resolveComposedProtectionById,
  resolveComposedWeaponById,
  searchCompendium,
  type ArmorEntry,
  type ShieldEntry,
  type SpellEntry,
  type WeaponEntry,
} from "./index";
import {
  ARMORS,
  CLASSES,
  FEATS,
  GOODS,
  MAGIC_ITEMS,
  MONSTERS,
  RACES,
  SHIELDS,
  SKILLS,
  WEAPONS,
  getCatalogItem,
  getWeapon,
  resolveLoadout,
} from "@/lib/data/srd";
import { combatantFromBuild, summarizeBuild } from "@/lib/game/build-character";
import { priceCp } from "@/lib/game/shop";
import { SPELLS, getSpell } from "@/lib/rules/spells/catalog";
import type { CharacterBuild } from "@/lib/rules/types";
import { runPhase0Audit } from "@/scripts/compendium/audit-current";
import { buildCompendiumFromSrd } from "@/scripts/compendium/import-srd";

const SRD_CACHE_DIR = path.resolve(process.cwd(), ".cache/srd-v3.5-md");

describe("Compêndio SRD 3.5 — Fase 1C (base aberta completa em 17 shards)", () => {
  test("valida manifesto, 17 shards, licença OGL 1.0a e ausência total de Product Identity", () => {
    const manifest = getCompendiumManifest();
    const entries = listCompendiumEntries();
    const index = getCompendiumIndex();

    expect(manifest.ruleset).toBe(COMPENDIUM_RULESET);
    expect(manifest.rulesVersion).toBe(COMPENDIUM_RULES_VERSION);
    expect(manifest.source.license).toBe("OGL-1.0a");
    expect(manifest.source.pinnedCommit).toBe(SRD_UPSTREAM_SOURCE.pinnedCommit);
    expect(manifest.crossRefErrors).toEqual([]);
    expect(manifest.shards).toHaveLength(17);

    expect(entries.length).toBe(2616);
    expect(index).toHaveLength(entries.length);
    expect(new Set(entries.map((e) => e.id)).size).toBe(entries.length);

    expect(getWeaponShard()).toHaveLength(77);
    expect(getArmorShard()).toHaveLength(14);
    expect(getShieldShard()).toHaveLength(7);
    expect(getSpecialMaterialShard()).toHaveLength(6);
    expect(getGoodsShard()).toHaveLength(192);
    expect(getPotionShard()).toHaveLength(85);
    expect(getMagicItemShard()).toHaveLength(589);
    expect(getEquipmentAbilityShard()).toHaveLength(75);
    expect(getSpellShard()).toHaveLength(618);
    expect(getFeatShard()).toHaveLength(113);
    expect(getSkillShard()).toHaveLength(36);
    expect(getClassShard()).toHaveLength(13);
    expect(getPrestigeClassShard()).toHaveLength(22);
    expect(getRaceShard()).toHaveLength(7);
    expect(getConditionShard()).toHaveLength(37);
    expect(getRuleShard()).toHaveLength(41);
    expect(getMonsterShard()).toHaveLength(684);

    expect(OGL_NOTICE_PT).toMatch(/OGL|Open Game License/i);
    expect(OGL_SECTION_15.some((line) => line.includes("System Reference Document"))).toBe(true);

    const nonOglSupplementIds = new Set([
      "warlock",
      "binder",
      "hellfire-warlock",
      "green-star-adept",
      "contemplative",
      "nightstick",
      "leather-soulfire",
      "skin-of-ectoplasmic-armor",
      "bracers-of-shield-legacy",
      "goggles-of-the-golden-sun",
      "tooth-of-dahlver-nar",
      "crown-of-flames",
      "banner-of-the-storms-eye",
      "righteous-wrath-of-the-faithful",
      "recitation",
      "vigor-mass-lesser",
      "vigorous-circle",
      "vigor-lesser",
      "draconic-polymorph",
      "spikes",
      "luminous-armor-greater",
      "anyspell",
      "anyspell-greater",
      "natural-bond",
    ]);

    for (const entry of entries) {
      if (nonOglSupplementIds.has(entry.id)) {
        // Suplementos não-SRD nunca podem ser rotulados como OGL/open-game-content
        expect(entry.editionScope).toBe("dvinte-variant");
        expect(entry.source.license).toBe("non-ogl-supplement-mechanics");
        expect(entry.source.oglStatus).toBe("mechanics-only-non-ogl");
      } else {
        expect(entry.source.license).toBe("OGL-1.0a");
        expect(entry.source.oglStatus).toBe("open-game-content");
      }
      const text = `${entry.namePt} ${entry.nameEn} ${entry.descriptionPt} ${entry.descriptionEn ?? ""}`
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase();
      for (const blocked of OGL_PRODUCT_IDENTITY_BLOCKLIST) {
        expect(text).not.toContain(blocked);
      }
    }

    const oglDoc = fs.readFileSync(path.resolve(process.cwd(), "docs/compendio/OGL-1.0a.md"), "utf8");
    expect(oglDoc).toContain("OPEN GAME LICENSE Version 1.0a");
    expect(oglDoc).toContain("15. COPYRIGHT NOTICE");
    expect(oglDoc).toContain("END OF LICENSE");
  });

  test("subconjunto leve de runtime (121 entradas) é idêntico às entradas canônicas dos shards completos", () => {
    expect(rawLegacySubset).toHaveLength(121);
    for (const row of rawLegacySubset) {
      const canonical = resolveCompendiumEntry(row.id);
      expect(row).toEqual(canonical);
    }
  });

  test("importador é idempotente e reproduz exatamente o mesmo SHA-256 com a fonte pinada local", () => {
    if (!fs.existsSync(path.join(SRD_CACHE_DIR, "basic-rules-and-legal/legal-information.md"))) {
      return;
    }
    const run1 = buildCompendiumFromSrd({ srdDir: SRD_CACHE_DIR });
    const run2 = buildCompendiumFromSrd({ srdDir: SRD_CACHE_DIR });
    const committed = getCompendiumManifest();

    expect(run1.manifest.contentSha256).toBe(run2.manifest.contentSha256);
    expect(run1.manifest.contentSha256).toBe(committed.contentSha256);
    expect(run1.index).toEqual(getCompendiumIndex());
  });

  test("arquitetura: TODOS os 45 itens legados e TODAS as 27 magias legadas derivam da fonte única", () => {
    for (const weapon of WEAPONS) {
      const comp = resolveCompendiumEntry(weapon.id);
      expect(comp.kind).toBe("weapon");
      expect(weapon.name).toBe(comp.namePt);
      if (comp.kind === "weapon" && comp.price.kind === "priced") {
        expect(priceCp(weapon.id)).toBe(comp.price.amountCp);
      }
    }

    for (const armor of ARMORS.filter((a) => a.id !== "none")) {
      const comp = resolveCompendiumEntry(armor.id);
      expect(comp.kind).toBe("armor");
      expect(armor.name).toBe(comp.namePt);
      if (comp.kind === "armor" && comp.price.kind === "priced") {
        expect(priceCp(armor.id)).toBe(comp.price.amountCp);
      }
    }

    for (const shield of SHIELDS.filter((s) => s.id !== "none")) {
      const comp = resolveCompendiumEntry(shield.id);
      expect(comp.kind).toBe("shield");
      expect(shield.name).toBe(comp.namePt);
      if (comp.kind === "shield" && comp.price.kind === "priced") {
        expect(priceCp(shield.id)).toBe(comp.price.amountCp);
      }
    }

    for (const good of GOODS) {
      const comp = resolveCompendiumEntry(good.id);
      expect(comp.kind === "potion" || comp.kind === "goods").toBe(true);
      expect(good.name).toBe(comp.namePt);
      if ((comp.kind === "potion" || comp.kind === "goods") && comp.price.kind === "priced") {
        expect(priceCp(good.id)).toBe(comp.price.amountCp);
      }
    }

    for (const magic of MAGIC_ITEMS.filter((m) => !m.id.startsWith("plus"))) {
      const comp = resolveCompendiumEntry(magic.id);
      expect(comp.kind).toBe("magic-item");
      expect(magic.name).toBe(comp.namePt);
      if (comp.kind === "magic-item" && comp.price.kind === "priced") {
        expect(priceCp(magic.id)).toBe(comp.price.amountCp);
      }
    }

    expect(SPELLS).toHaveLength(177);
    const runtimeExtendedSpellIds = new Set([
      "spell-jump", "remove-curse",
      "light",
      "darkvision",
      "darkness",
      "see-invisibility",
      "daylight",
      "fly",
      "feather-fall",
      "antimagic-field",
      // Metamorfose e Metamorfose Dracônica usam a rota especializada de transformação, não o cast genérico.
      "polymorph",
      "draconic-polymorph",
      // Lote P1A (14 magias Ramza & Summit): executáveis no motor, mantidas honestamente como `reference` no catálogo até homologação integral.
      "magic-weapon",
      "magic-weapon-greater",
      "magic-fang",
      "magic-fang-greater",
      "righteous-might",
      "protection-from-evil",
      "resist-energy",
      "protection-from-energy",
      "stoneskin",
      "longstrider",
      "shield-other",
      "death-ward",
      "freedom-of-movement",
      "spell-immunity",
      // Lote P1B (14 magias cura em massa, restauração, limpeza, dissipação maior e RM): mantidas honestamente como `reference` até homologação integral.
      "cure-light-wounds-mass",
      "cure-moderate-wounds-mass",
      "cure-serious-wounds-mass",
      "cure-critical-wounds-mass",
      "heal-mass",
      "restoration-lesser",
      "restoration",
      "restoration-greater",
      "remove-paralysis",
      "remove-blindness-deafness",
      "remove-disease",
      "break-enchantment",
      "dispel-magic-greater",
      "spell-resistance",
      // Lote P2 (17 magias Cloud of War e IA): mantidas honestamente como `reference` até homologação integral.
      "invisibility",
      "invisibility-greater",
      "true-seeing",
      "glitterdust",
      "blindness-deafness",
      "silence",
      "obscuring-mist",
      "fog-cloud",
      "solid-fog",
      "sleet-storm",
      "mirror-image",
      "blur",
      "displacement",
      "blink",
      "hold-monster",
      "charm-person",
      "charm-animal",
      "dominate-person",
      // Lote R2-B (4 magias Infligir Ferimentos em Massa: parciais após QA Arena Online; Despedaçar permanece fora do runtime).
      "inflict-light-wounds-mass",
      "inflict-moderate-wounds-mass",
      "inflict-serious-wounds-mass",
      "inflict-critical-wounds-mass",
      // Lote P6-DANO (11 magias de dano direto e de área integradas ao runtime; selo honesto `reference` mantido até QA serial real).
      "polar-ray",
      "searing-light",
      "shout",
      "shout-greater",
      "sunburst",
      "delayed-blast-fireball",
      "horrid-wilting",
      "harm",
      "inflict-minor-wounds",
      "freezing-sphere",
      "blight",
      // Lote P6-BUFFS (10 magias de buffs/debuffs de grupo integradas; `rage` aguarda concentração e selo `reference` mantido).
      "bears-endurance-mass",
      "bulls-strength-mass",
      "cats-grace-mass",
      "eagles-splendor-mass",
      "foxs-cunning-mass",
      "owls-wisdom-mass",
      "good-hope",
      "crushing-despair",
      "heroism-greater",
      "virtue",
      // Lote P6-DEFESA (10 magias de proteção/abjuração integradas; 2 Globes mantidos em `reference` e selo honesto preservado).
      "protection-from-arrows",
      "entropic-shield",
      "protection-from-chaos",
      "protection-from-good",
      "protection-from-law",
      "magic-circle-against-chaos",
      "magic-circle-against-good",
      "magic-circle-against-law",
      "spell-immunity-greater",
      "mind-blank",
      "hold-animal",
      "hideous-laughter",
      "ray-of-exhaustion",
      "touch-of-idiocy",
      "enervation",
      "waves-of-fatigue",
      "vigorous-circle",
      "vigor-lesser",
      "find-traps",
      "regenerate",
      "waves-of-exhaustion",
      "finger-of-death",
      "power-word-kill",
    ]);
    for (const spell of SPELLS) {
      const comp = resolveCompendiumEntry(spell.id, "spell");
      expect(comp.kind).toBe("spell");
      expect(spell.name).toBe(comp.namePt);
      if (!runtimeExtendedSpellIds.has(spell.id)) {
        expect(spell.description).toBe(comp.summaryPt);
        expect(comp.support === "automated" || comp.support === "partial").toBe(true);
      }
      if (spell.target === "ally") {
        expect(spell.save).toBeUndefined();
      }
    }

    // Conferência específica de bônus e combate
    const loadout = resolveLoadout({
      weaponId: "plus1-longsword",
      armorId: "chain-shirt",
      shieldId: null,
      gear: { shoulders: "cloak-resistance-1", feet: "boots-striding" },
    });
    expect(loadout.weapon.id).toBe("longsword");
    expect(loadout.resistance).toBe(1);
    expect(loadout.speedBonus).toBe(10);
    expect(loadout.skills.jump).toBe(5); // Corrigido para regra SRD 3.5 (+5)

    expect(getSpell("fireball").name).toBe("Bola de Fogo");
    expect(getWeapon("mace").damageMedium).toBe("1d8");
    expect(getCatalogItem("rope")?.price).toBe(1);
  });

  test("Regeneração e Encontrar Armadilhas têm nome pesquisável PT/EN, origem SRD e selo Consulta",()=>{
    for(const [id,name,alias] of [
      ["regenerate","Regeneração","regenerar"],
      ["find-traps","Encontrar Armadilhas","procurar armadilhas"],
    ] as const){
      const spell=resolveCompendiumEntry(id,"spell");
      expect(spell).toMatchObject({id,namePt:name,support:"reference",source:{license:"OGL-1.0a"},translation:{status:"reviewed-pt"}});
      for(const query of [id.replaceAll("-"," "),name,alias]){
        expect(searchCompendium({query,kinds:["spell"]}).items.some(s=>s.id===id)).toBe(true);
      }
      expect(getSpell(id).name).toBe(name);
    }
  });

  test("618 magias cobrem SRD 0–9, 7 listas base, assassino/algoz, domínios core/variantes e suplementares", () => {
    const spells = getSpellShard();
    expect(spells).toHaveLength(618);

    // Todos os círculos 0..9 presentes
    for (let circle = 0; circle <= 9; circle += 1) {
      const hit = searchCompendium({ kinds: ["spell"], spellLevel: circle, pageSize: 5 });
      expect(hit.total).toBeGreaterThanOrEqual(20);
    }

    // Listas de classe base + classes de prestígio (assassino/algoz) + domínios
    for (const list of [
      "wizard",
      "sorcerer",
      "cleric",
      "druid",
      "bard",
      "paladin",
      "ranger",
      "assassin",
      "blackguard",
      "domain:fire",
      "domain:healing",
    ]) {
      const hit = searchCompendium({ kinds: ["spell"], spellList: list, pageSize: 5 });
      expect(hit.total).toBeGreaterThanOrEqual(9);
    }

    // 125 magias recebem selo automated/partial; 64 parciais; 492 permanecem reference
    const supportedSpells = spells.filter((s) => s.support === "automated" || s.support === "partial");
    expect(supportedSpells).toHaveLength(125);
    expect(resolveCompendiumEntry("divine-favor", "spell").support).toBe("automated");
    expect(resolveCompendiumEntry("divine-power", "spell").support).toBe("automated");
    expect(resolveCompendiumEntry("touch-of-fatigue", "spell").support).toBe("automated");
    expect(resolveCompendiumEntry("shield", "spell").support).toBe("automated");
    expect(resolveCompendiumEntry("scorching-ray", "spell").support).toBe("automated");
    expect(resolveCompendiumEntry("lightning-bolt", "spell").support).toBe("automated");
    expect(resolveCompendiumEntry("fireball", "spell").support).toBe("partial");
    expect(resolveCompendiumEntry("magic-vestment", "spell").support).toBe("partial");
    expect(resolveCompendiumEntry("magic-circle-against-evil", "spell").support).toBe("partial");
    expect(resolveCompendiumEntry("righteous-wrath-of-the-faithful", "spell").support).toBe("automated");
    expect(resolveCompendiumEntry("recitation", "spell").support).toBe("automated");
    expect(resolveCompendiumEntry("vigor-mass-lesser", "spell").support).toBe("automated");
    expect(resolveCompendiumEntry("spikes", "spell").support).toBe("partial");
    expect(resolveCompendiumEntry("luminous-armor-greater", "spell").support).toBe("partial");
    expect(resolveCompendiumEntry("wish", "spell").support).toBe("reference");

    // Busca bilíngue e aliases PT-BR (incluindo "roupa encantada" -> Vestimenta Mágica, "estacas" -> Espinhos e domínios variantes)
    expect(searchCompendium({ query: "roupa encantada", kinds: ["spell"] }).items[0]?.id).toBe(
      "magic-vestment",
    );
    expect(searchCompendium({ query: "estacas", kinds: ["spell"] }).items[0]?.id).toBe("spikes");
    expect(searchCompendium({ query: "espinhos", kinds: ["spell"] }).items[0]?.id).toBe("spikes");
    const purif = searchCompendium({ kinds: ["spell"], spellList: "domain:purification", pageSize: 20 });
    expect(purif.items.map((item) => item.id)).toEqual(
      expect.arrayContaining(["recitation", "righteous-wrath-of-the-faithful", "sunburst"]),
    );
    const inq = searchCompendium({ kinds: ["spell"], spellList: "domain:inquisition", pageSize: 20 });
    expect(inq.total).toBe(9);
    const glory = searchCompendium({ kinds: ["spell"], spellList: "domain:glory", pageSize: 20 });
    expect(glory.total).toBe(7);
    const spellDom = searchCompendium({ kinds: ["spell"], spellList: "domain:spell", pageSize: 20 });
    expect(spellDom.total).toBe(9);
    expect(spellDom.items.map((item) => item.id)).toEqual(
      expect.arrayContaining([
        "mage-armor",
        "silence",
        "anyspell",
        "mnemonic-enhancer",
        "break-enchantment",
        "anyspell-greater",
        "limited-wish",
        "antimagic-field",
        "mages-disjunction",
      ]),
    );
    expect(resolveCompendiumEntry("anyspell", "spell").support).toBe("reference");
    expect(resolveCompendiumEntry("anyspell-greater", "spell").support).toBe("reference");

    // Herança de magias derivadas (Greater / Mass)
    const massCure = resolveCompendiumEntry("cure-light-wounds-mass", "spell") as SpellEntry;
    expect(massCure.school).toBe("conjuration");
    expect(massCure.levelsByList.cleric).toBe(5);

    // Desambiguação por domínio (skill "heal" vs magia "spell-heal")
    expect(resolveCompendiumEntry("heal").kind).toBe("skill");
    expect(resolveCompendiumEntry("heal", "spell").id).toBe("spell-heal");
    expect(resolveCompendiumEntry("jump").kind).toBe("skill");
    expect(resolveCompendiumEntry("jump", "spell").id).toBe("spell-jump");
  });

  test("talentos (110), perícias (36), classes base (11), classes de prestígio (15), raças (7), condições (37) e regras (41)", () => {
    // Todos os talentos da ficha + Familiar Aprimorado + variantes Complete Arcane/Divine
    for (const feat of FEATS) {
      expect(findCompendiumEntry(feat.id, "feat")?.kind).toBe("feat");
    }
    expect(findCompendiumEntry("improved-familiar", "feat")?.kind).toBe("feat");
    expect(findCompendiumEntry("persistent-spell", "feat")?.editionScope).toBe("dvinte-variant");
    expect(findCompendiumEntry("divine-metamagic", "feat")?.editionScope).toBe("dvinte-variant");
    expect(findCompendiumEntry("natural-bond", "feat")?.editionScope).toBe("dvinte-variant");
    expect(findCompendiumEntry("natural-bond", "feat")?.support).toBe("automated");
    expect(searchCompendium({ query: "Natural Bond", kinds: ["feat"] }).items[0]?.id).toBe(
      "natural-bond",
    );
    expect(searchCompendium({ query: "Vínculo Natural", kinds: ["feat"] }).items[0]?.id).toBe(
      "natural-bond",
    );
    expect(searchCompendium({ query: "persist spell", kinds: ["feat"] }).items[0]?.id).toBe(
      "persistent-spell",
    );
    expect(searchCompendium({ query: "dmm", kinds: ["feat"] }).items[0]?.id).toBe(
      "divine-metamagic",
    );
    expect(searchCompendium({ query: "expulsao extra", kinds: ["feat"] }).items[0]?.id).toBe(
      "extra-turning",
    );
    expect(searchCompendium({ query: "estender magia", kinds: ["feat"] }).items[0]?.id).toBe(
      "extend-spell",
    );

    // Todas as perícias da ficha (incluindo as 10 especialidades de Conhecimento via alias canônico)
    for (const skill of SKILLS) {
      expect(findCompendiumEntry(skill.id, "skill")?.kind).toBe("skill");
    }
    expect(findCompendiumEntry("knowledge-religion", "skill")?.id).toBe("knowledge");
    expect(findCompendiumEntry("knowledge-arcana", "skill")?.id).toBe("knowledge");
    expect(findCompendiumEntry("survival", "skill")?.namePt).toBe("Sobrevivência");
    expect(findCompendiumEntry("use-magic-device", "skill")?.namePt).toBe("Usar Instrumento Mágico");

    // Todas as 8 classes legadas + Bardo, Druida e Monge
    for (const cls of CLASSES) {
      expect(findCompendiumEntry(cls.id, "class")?.kind).toBe("class");
    }
    const druid = resolveCompendiumEntry("druid", "class");
    expect(druid.kind).toBe("class");
    if (druid.kind === "class") {
      expect(druid.caster).toBe("divine");
      expect(druid.spellsPerDay?.["20"]).toBeDefined();
    }
    expect(findCompendiumEntry("bard", "class")?.kind).toBe("class");
    expect(findCompendiumEntry("monk", "class")?.kind).toBe("class");

    // Todas as 15 classes de prestígio abertas do SRD 3.5 + variantes Complete Divine / Complete Warrior
    const prestigeIds = getPrestigeClassShard().map((p) => p.id);
    for (const expectedId of [
      "arcane-archer",
      "arcane-trickster",
      "archmage",
      "assassin",
      "blackguard",
      "church-inquisitor",
      "dragon-disciple",
      "duelist",
      "dwarven-defender",
      "eldritch-knight",
      "hierophant",
      "horizon-walker",
      "justiciar",
      "loremaster",
      "mystic-theurge",
      "radiant-servant-of-pelor",
      "shadowdancer",
      "thaumaturgist",
      "warshaper",
    ]) {
      expect(prestigeIds).toContain(expectedId);
    }
    const warshaper = resolveCompendiumEntry("warshaper", "prestige-class");
    expect(warshaper.editionScope).toBe("dvinte-variant");
    if (warshaper.kind === "prestige-class") {
      expect(warshaper.maxLevels).toBe(5);
      expect(warshaper.hitDie).toBe(8);
      expect(warshaper.spellcastingAdvancement).toBe("none");
      expect(warshaper.saves).toEqual({ fort: "good", ref: "poor", will: "poor" });
    }
    expect(searchCompendium({ query: "metamorfo de guerra", kinds: ["prestige-class"] }).items[0]?.id).toBe(
      "warshaper",
    );
    expect(searchCompendium({ query: "warshaper", kinds: ["prestige-class"] }).items[0]?.id).toBe(
      "warshaper",
    );
    const mysticTheurge = resolveCompendiumEntry("mystic-theurge", "prestige-class");
    if (mysticTheurge.kind === "prestige-class") {
      expect(mysticTheurge.spellcastingAdvancement).toBe("dual-arcane-divine");
      expect(mysticTheurge.maxLevels).toBe(10);
    }

    const churchInquisitor = resolveCompendiumEntry("church-inquisitor", "prestige-class");
    expect(churchInquisitor.editionScope).toBe("dvinte-variant");
    if (churchInquisitor.kind === "prestige-class") {
      expect(churchInquisitor.spellcastingAdvancement).toBe("full-divine");
      expect(churchInquisitor.hitDie).toBe(8);
    }
    const radiantServant = resolveCompendiumEntry("radiant-servant-of-pelor", "prestige-class");
    expect(radiantServant.editionScope).toBe("dvinte-variant");
    if (radiantServant.kind === "prestige-class") {
      expect(radiantServant.spellcastingAdvancement).toBe("full-divine");
      expect(radiantServant.hitDie).toBe(6);
    }
    const contemplative = resolveCompendiumEntry("contemplative", "prestige-class");
    expect(contemplative.editionScope).toBe("dvinte-variant");
    expect(contemplative.support).toBe("partial");
    if (contemplative.kind === "prestige-class") {
      expect(contemplative.spellcastingAdvancement).toBe("full-divine");
      expect(contemplative.hitDie).toBe(6);
      expect(contemplative.bab).toBe("half");
      expect(contemplative.saves).toEqual({ fort: "poor", ref: "poor", will: "good" });
    }
    expect(searchCompendium({ query: "contemplative", kinds: ["prestige-class"] }).items[0]?.id).toBe(
      "contemplative",
    );
    expect(searchCompendium({ query: "contemplativo", kinds: ["prestige-class"] }).items[0]?.id).toBe(
      "contemplative",
    );
    expect(searchCompendium({ query: "church inquisitor", kinds: ["prestige-class"] }).items[0]?.id).toBe(
      "church-inquisitor",
    );
    expect(searchCompendium({ query: "pelor", kinds: ["prestige-class"] }).items[0]?.id).toBe(
      "radiant-servant-of-pelor",
    );
    expect(searchCompendium({ query: "rsop", kinds: ["prestige-class"] }).items[0]?.id).toBe(
      "radiant-servant-of-pelor",
    );

    // Todas as 7 raças base
    for (const race of RACES) {
      expect(findCompendiumEntry(race.id, "race")?.kind).toBe("race");
    }

    // Condições e regras de fórmula
    expect(findCompendiumEntry("condition-prone", "condition")?.support).toBe("automated");
    expect(findCompendiumEntry("rule-bonus-stacking", "rule")?.kind).toBe("rule");
    expect(findCompendiumEntry("rule-spell-dc", "rule")?.kind).toBe("rule");
  });

  test("bestiário saneado: Dwarf Warrior recuperado, CAs corrigidas, escopo core/epic/psionic e filtros de ND", () => {
    const dwarfWarrior = MONSTERS.find((m) => m.id === "dwarf-1st-level-warrior");
    expect(dwarfWarrior).toBeDefined();
    expect(dwarfWarrior?.cr).toBe(0.5);

    const compDwarf = resolveCompendiumEntry("dwarf-1st-level-warrior", "monster");
    expect(compDwarf.kind).toBe("monster");
    if (compDwarf.kind === "monster") {
      expect(compDwarf.cr).toBe(0.5);
      expect(compDwarf.editionScope).toBe("core");
    }

    // CAs corrigidas por parseArmor (deflection / buckler)
    const allip = resolveCompendiumEntry("allip", "monster");
    if (allip.kind === "monster") expect(allip.ac).toBe(15);
    const dreadWraith = resolveCompendiumEntry("dread-wraith", "monster");
    if (dreadWraith.kind === "monster") expect(dreadWraith.ac).toBe(25);
    const derro = resolveCompendiumEntry("derro", "monster");
    if (derro.kind === "monster") expect(derro.ac).toBe(19);

    // Filtros por ND e editionScope
    const coreLowCr = searchCompendium({
      kinds: ["monster"],
      editionScopes: ["core"],
      minCr: 0,
      maxCr: 1,
      pageSize: 100,
    });
    expect(coreLowCr.total).toBeGreaterThan(50);
    expect(coreLowCr.items.every((m) => m.editionScope === "core" && (m.cr ?? 99) <= 1)).toBe(true);

    const epicMonsters = searchCompendium({
      kinds: ["monster"],
      editionScopes: ["epic"],
      pageSize: 100,
    });
    expect(epicMonsters.total).toBe(82);
  });

  test("artefatos e itens amaldiçoados nunca recebem preço zero e exibem motivo explícito", () => {
    const magicItems = getMagicItemShard();
    const artifacts = magicItems.filter(
      (m) => m.category === "minor-artifact" || m.category === "major-artifact",
    );
    const cursed = magicItems.filter((m) => m.category === "cursed");

    expect(artifacts).toHaveLength(14);
    expect(cursed).toHaveLength(29);
    for (const item of [...artifacts, ...cursed]) {
      expect(item.price.kind).toBe("unpriced");
      if (item.price.kind === "unpriced") {
        expect(item.price.reasonPt.length).toBeGreaterThan(10);
      }
    }
  });

  test("itens do cenário Valandil (Carisma, proteção, resistência, varinhas 50 cargas) existem no compêndio", () => {
    const cha6 = resolveCompendiumEntry("cloak-charisma-6");
    expect(cha6.kind).toBe("magic-item");
    if (cha6.kind === "magic-item") {
      expect(cha6.price).toEqual({ kind: "priced", amountCp: 3_600_000 });
      expect(cha6.bonuses).toContainEqual({
        target: "ability",
        bonusType: "enhancement",
        ability: "cha",
        amount: 6,
      });
    }

    const res5 = resolveCompendiumEntry("cloak-resistance-5");
    expect(res5.kind).toBe("magic-item");
    if (res5.kind === "magic-item") {
      expect(res5.price).toEqual({ kind: "priced", amountCp: 2_500_000 });
      expect(res5.support).toBe("automated");
    }

    const ring5 = resolveCompendiumEntry("ring-protection-5");
    expect(ring5.kind).toBe("magic-item");
    if (ring5.kind === "magic-item") {
      expect(ring5.price).toEqual({ kind: "priced", amountCp: 5_000_000 });
      expect(ring5.bonuses).toContainEqual({ target: "ac", bonusType: "deflection", amount: 5 });
    }

    const wand = resolveCompendiumEntry("wand-fireball-10th");
    expect(wand.kind).toBe("magic-item");
    if (wand.kind === "magic-item") {
      expect(wand.category).toBe("wand");
      expect(wand.maxCharges).toBe(50);
      expect(wand.casterLevel).toBe(10);
      expect(wand.price).toEqual({ kind: "priced", amountCp: 2_250_000 });
    }
  });

  test("busca bilíngue PT/EN, sem acentos, filtros de categoria/preço e erro explícito para ID desconhecido", () => {
    expect(searchCompendium({ query: "bola de fogo", kinds: ["spell"] }).items[0]?.id).toBe("fireball");
    expect(searchCompendium({ query: "fireball", kinds: ["spell"] }).items[0]?.id).toBe("fireball");
    expect(searchCompendium({ query: "manto do carisma +6" }).items[0]?.id).toBe("cloak-charisma-6");
    expect(searchCompendium({ query: "cloak of charisma +4" }).items[0]?.id).toBe("cloak-charisma-4");
    expect(searchCompendium({ query: "machado de guerra anao" }).items[0]?.id).toBe("waraxe-dwarven");
    expect(searchCompendium({ query: "teurgo mistico" }).items[0]?.id).toBe("mystic-theurge");
    expect(searchCompendium({ query: "mithral", kinds: ["special-material"] }).items[0]?.id).toBe(
      "material-mithral",
    );

    const wands = searchCompendium({ kinds: ["magic-item"], categories: ["wand"], pageSize: 100 });
    expect(wands.total).toBeGreaterThanOrEqual(80);

    const ringsUnder5k = searchCompendium({
      kinds: ["magic-item"],
      categories: ["ring"],
      maxPriceCp: 500_000,
    });
    expect(ringsUnder5k.items.some((r) => r.id === "ring-protection-1")).toBe(true);
    expect(ringsUnder5k.items.every((r) => (r.priceCp ?? Infinity) <= 500_000)).toBe(true);

    expect(findCompendiumEntry("heavy-mace")?.id).toBe("mace");
    expect(findCompendiumEntry("item-que-nao-existe")).toBeNull();
    expect(() => resolveCompendiumEntry("item-que-nao-existe")).toThrow(
      UnknownCompendiumEntryError,
    );
  });

  test("compositores determinísticos: armas, armaduras/escudos (materiais + hab. especiais) e pergaminhos", () => {
    const abilities = new Map(getEquipmentAbilityShard().map((a) => [a.id, a]));

    const longsword = resolveCompendiumEntry("longsword") as WeaponEntry;
    expect(resolveComposedWeaponById("mw-longsword")?.totalPriceCp).toBe(31_500);
    expect(resolveComposedWeaponById("plus1-longsword")?.totalPriceCp).toBe(231_500);

    const plus1Flaming = composeWeapon(
      longsword,
      { masterwork: true, enhancement: 1, specialAbilityIds: ["ability-weap-flaming"] },
      abilities,
    );
    expect(plus1Flaming.equivalentBonus).toBe(2);
    expect(plus1Flaming.totalPriceCp).toBe(831_500); // 15 + 300 + 8000 PO

    const coldIronPlus1 = composeWeapon(longsword, {
      masterwork: true,
      materialId: "cold-iron",
      enhancement: 1,
      specialAbilityIds: [],
    });
    expect(coldIronPlus1.totalPriceCp).toBe(433_000);

    const chainShirt = resolveCompendiumEntry("chain-shirt") as ArmorEntry;
    const mithralShirt = composeProtection(chainShirt, {
      masterwork: false,
      materialId: "mithral",
      enhancement: 0,
      specialAbilityIds: [],
    });
    expect(mithralShirt.totalPriceCp).toBe(110_000);
    expect(mithralShirt.maxDex).toBe(6);
    expect(mithralShirt.checkPenalty).toBe(0);
    expect(mithralShirt.spellFailure).toBe(10);
    expect(mithralShirt.weightLb).toBe(12.5);

    const fullPlate = resolveCompendiumEntry("full-plate") as ArmorEntry;
    const adamantinePlatePlus1Glamered = composeProtection(
      fullPlate,
      {
        masterwork: false,
        materialId: "adamantine",
        enhancement: 1,
        specialAbilityIds: ["ability-prot-glamered"],
      },
      abilities,
    );
    expect(adamantinePlatePlus1Glamered.totalPriceCp).toBe(2_020_000);
    expect(adamantinePlatePlus1Glamered.bonuses).toContainEqual({
      target: "damage-reduction",
      bonusType: "untyped",
      amount: 3,
    });

    const lightWooden = resolveCompendiumEntry("light-wooden") as ShieldEntry;
    const darkwoodShield = composeProtection(lightWooden, {
      masterwork: false,
      materialId: "darkwood",
      enhancement: 0,
      specialAbilityIds: [],
    });
    expect(darkwoodShield.totalPriceCp).toBe(20_300);
    expect(darkwoodShield.weightLb).toBe(2.5);
    expect(darkwoodShield.checkPenalty).toBe(0);

    expect(resolveComposedProtectionById("plus2-full-plate")?.totalPriceCp).toBe(565_000);
    const dragonhideBreastplate = resolveComposedProtectionById("breastplate--mat-dragonhide");
    expect(dragonhideBreastplate?.totalPriceCp).toBe(70_000);
    expect(dragonhideBreastplate?.armorOrShieldBonus).toBe(5);
    expect(dragonhideBreastplate?.checkPenalty).toBe(-3);
    expect(getCatalogItem("belt-giant-strength-4")?.price).toBe(16_000);
    expect(getCatalogItem("belt-giant-strength-6")?.price).toBe(36_000);

    const fireball = resolveCompendiumEntry("fireball") as SpellEntry;
    const scroll = composeScroll(fireball, { tradition: "arcane", spellLevel: 3 });
    expect(scroll.casterLevel).toBe(5);
    expect(scroll.totalPriceCp).toBe(37_500);
  });

  test("fixtures sintéticos de saves legados preservam equipamentos, instâncias múltiplas e saldo real", () => {
    const legacyFighter: CharacterBuild = {
      id: "fixture-fighter-legacy",
      name: "Bram",
      raceId: "human",
      classId: "fighter",
      level: 5,
      alignment: "LB",
      baseScores: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 8 },
      skillRanks: { climb: 5 },
      feats: ["weapon-focus", "power-attack", "toughness", "dodge", "improved-initiative", "iron-will"],
      weaponId: "plus1-longsword",
      armorId: "chain-shirt",
      shieldId: "heavy-steel",
      gear: { shoulders: "cloak-resistance-1" },
      bag: ["potion-cure-light", "potion-cure-light", "potion-cure-light", "plus2-longsword", "plus2-longsword"],
      spells: [],
      xp: 10_000,
      goldCp: 42_500,
    };

    const hydrated = hydrateLegacyInventory(legacyFighter);
    expect(hydrated.filter((inst) => inst.itemId === "potion-cure-light")).toHaveLength(3);
    expect(
      hydrated.filter((inst) => inst.itemId === "longsword" && inst.composition?.enhancement === 2),
    ).toHaveLength(2);

    const summary = summarizeBuild(legacyFighter);
    expect(summary.saves.fort).toBe(7);
    const combatant = combatantFromBuild(legacyFighter, { x: 1, y: 1 });
    expect(combatant.consumables).toHaveLength(3);
  });

  test("auditoria automatizada reflete os saneamentos da Fase 1C", () => {
    const audit = runPhase0Audit(SRD_CACHE_DIR);
    expect(audit.currentInventory.weapons).toBe(11);
    expect(audit.currentInventory.spells).toBe(177);
    expect(audit.monsters.rawJsonCount).toBe(681);
    expect(audit.monsters.parsedCount).toBe(680);
    expect(audit.monsters.droppedCount).toBe(1);
    expect(audit.monsters.acMismatchCount).toBeLessThanOrEqual(12);
    if (audit.upstreamInventory) {
      expect(audit.upstreamInventory.spells).toBe(608);
      expect(audit.upstreamInventory.featsCore).toBe(110);
      expect(audit.upstreamInventory.prestigeClasses).toBe(15);
      expect(audit.upstreamInventory.skillsCore).toBe(36);
    }
  });
});
