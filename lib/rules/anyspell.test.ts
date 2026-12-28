import { describe, expect, test } from "vitest";
import { SPELL_DOMAIN_GM_APPROVAL_ID } from "@/lib/data/compendium/glossary";
import { buildPreparedSpellEntries, combatantFromBuild, summarizeBuild } from "@/lib/game/build-character";
import { buildGrimoireView } from "@/lib/game/grimoire-view";
import { hydrateReadOnlyCombatantFromVitals } from "@/lib/rules/effective-sheet";
import { equipItem } from "@/lib/game/inventory";
import {
  applyHeroVitalsToCombatant,
  extractHeroVitals,
  initialHeroVitals,
} from "@/lib/game/gm-campaign/engine";
import { projectCombatForPlayer, projectSessionSnapshot } from "@/lib/game/gm-campaign/projection";
import { DEFAULT_GM_CAMPAIGN_SETTINGS } from "@/lib/game/gm-campaign/types";
import {
  anyspellDomainEntryId,
  inspectCharacterArcaneWrittenSources,
  isPreparedEntryDivine,
  isPreparedEntryDmmEligible,
} from "@/lib/rules/anyspell";
import { applyAction, getLegalActions, startCombat } from "@/lib/rules/combat/engine";
import { makeCombatant } from "@/lib/rules/combat/factory";
import type { ArenaMap, CharacterBuild, CombatState, Combatant } from "@/lib/rules/types";
import { applyClassLevelCommand } from "@/lib/server/classes";
import { applyEconomyCommand } from "@/lib/server/economy";
import { applyGrimoireCommand } from "@/lib/server/grimoire";
import { prepareAnyspellOnBuild } from "@/lib/server/anyspell";
import { arenaPayload } from "@/lib/server/arena-payload";
import { buildSandboxSnapshot } from "@/lib/server/arena-sandbox/snapshot";
import { createCampSceneState } from "@/lib/tabletop/scene";

const OPEN_MAP: ArenaMap = {
  width: 18,
  height: 12,
  walls: [],
};

/**
 * Fixture sintética de Clérigo nível 13 inspirado no Ramza (nunca altera nenhum personagem real):
 * - Humano Clérigo 13 (SAB base 18 + 3 níveis + 4 equipamento = 25 -> mod +7; INT 10 -> mod 0)
 * - Domínio do Feitiço (domain:spell) aprovado pelo Mestre + Domínio do Sol
 * - Anyspell (3º) e Anyspell Maior (6º) nos espaços de domínio
 */
function makeRamzaInspiredCleric13(overrides: Partial<CharacterBuild> = {}): CharacterBuild {
  const base: CharacterBuild = {
    id: "fixture-ramza-cleric-13",
    name: "Clérigo 13 (Fixture Anyspell)",
    raceId: "human",
    classId: "cleric",
    level: 13,
    alignment: "NB",
    deityId: "pelor",
    domains: ["domain:sun"],
    baseScores: { str: 14, dex: 12, con: 14, int: 10, wis: 18, cha: 14 },
    levelScores: { wis: 3 },
    skillRanks: { concentration: 16, spellcraft: 16 },
    feats: ["improved-initiative", "power-attack", "toughness", "extend-spell", "persistent-spell", "divine-metamagic"],
    divineMetamagicFeatId: "persistent-spell",
    weaponId: "mace",
    armorId: "full-plate",
    shieldId: "heavy-steel",
    spells: ["bless", "cure-light-wounds"],
    xp: 78_000,
    goldCp: 3_000_000,
    ownerId: "user-ramza-test",
    grimoire: {
      preparedSpells: {
        "1": ["bless"],
        "2": ["bulls-strength"],
        "3": ["magic-vestment"],
      },
      domainPreparedSpells: {},
      revision: 1,
    },
    ...overrides,
  };

  // Compra e equipa Amuleto da Sabedoria +4 (SAB 18 base + 3 níveis + 4 amuleto = 25 -> +7)
  const boughtPeriapt = applyEconomyCommand(base, {
    action: "buy",
    itemId: "periapt-wisdom-4",
    quantity: 1,
    idempotencyKey: "fixture-buy-periapt-wis4",
  });
  if (!boughtPeriapt.ok) throw new Error(boughtPeriapt.error);
  const equippedPeriapt = equipItem(boughtPeriapt.build, "periapt-wisdom-4", "neck");
  if (!equippedPeriapt.ok) throw new Error(equippedPeriapt.error);

  // Aprova Domínio do Feitiço via comando GM e prepara Anyspell (3º) e Anyspell Maior (6º)
  const approved = applyClassLevelCommand(
    equippedPeriapt.build,
    { action: "set-ritual-approval", ritualId: SPELL_DOMAIN_GM_APPROVAL_ID, approved: true },
    { allowGmRitualApproval: true },
  );
  if (!approved.ok) throw new Error(approved.error);

  const withDomains = applyGrimoireCommand(approved.build, {
    action: "set-domains",
    domains: ["domain:sun", "domain:spell"],
  });
  if (!withDomains.ok) throw new Error(withDomains.error);

  const prep3 = applyGrimoireCommand(withDomains.build, {
    action: "prepare",
    spellId: "anyspell",
    slotCircle: 3,
    domainSlot: true,
  });
  if (!prep3.ok) throw new Error(prep3.error);

  const prep6 = applyGrimoireCommand(prep3.build, {
    action: "prepare",
    spellId: "anyspell-greater",
    slotCircle: 6,
    domainSlot: true,
  });
  if (!prep6.ok) throw new Error(prep6.error);

  return prep6.build;
}

function buyArcaneScroll(
  build: CharacterBuild,
  spellId: string,
  spellLevel: number,
  key: string,
): { build: CharacterBuild; instanceId: string } {
  const res = applyEconomyCommand(build, {
    action: "scroll-buy",
    spellId,
    tradition: "arcane",
    spellLevel,
    idempotencyKey: key,
  });
  if (!res.ok) throw new Error(res.error);
  const inst = res.build.inventoryInstances?.find(
    (i) => i.itemId.startsWith(`scroll-arcane-${spellId}-cl`),
  );
  if (!inst) throw new Error(`Pergaminho não encontrado para ${spellId}`);
  return { build: res.build, instanceId: inst.instanceId };
}

function buyDivineScroll(
  build: CharacterBuild,
  spellId: string,
  spellLevel: number,
  key: string,
): { build: CharacterBuild; instanceId: string } {
  const res = applyEconomyCommand(build, {
    action: "scroll-buy",
    spellId,
    tradition: "divine",
    spellLevel,
    idempotencyKey: key,
  });
  if (!res.ok) throw new Error(res.error);
  const inst = res.build.inventoryInstances?.find(
    (i) => i.itemId.startsWith(`scroll-divine-${spellId}-cl`),
  );
  if (!inst) throw new Error(`Pergaminho divino não encontrado para ${spellId}`);
  return { build: res.build, instanceId: inst.instanceId };
}

function makeTargetEnemy(id: string, x: number, y: number, overrides: Partial<Parameters<typeof makeCombatant>[0]> = {}): Combatant {
  return makeCombatant({
    id,
    name: `Alvo ${id}`,
    team: "monsters",
    kind: "monster",
    position: { x, y },
    abilities: { str: 12, dex: 10, con: 14, int: 10, wis: 10, cha: 10 },
    hp: 200,
    bab: 6,
    attacks: [
      {
        id: "club",
        name: "Clava",
        kind: "melee",
        damage: "1d6",
        damageType: "bludgeoning",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: 0,
        damageBonus: 0,
      },
    ],
    ...overrides,
  });
}

function advanceTo(state: CombatState, actorId: string): CombatState {
  let cur = state;
  for (let i = 0; i < 20; i += 1) {
    const active = cur.initiative[cur.turnIndex];
    if (!active || active.id === actorId) return cur;
    cur = applyAction(cur, { type: "end-turn", actorId: active.id });
  }
  return cur;
}

describe("Anyspell e Anyspell Maior — regras de preparo arcano (SpC pp. 14–15)", () => {
  test("antes do preparo de 15 min, Anyspell e Anyspell Maior permanecem reference/não executáveis e fora da ActionBar", () => {
    const cleric = makeRamzaInspiredCleric13();
    const entries = buildPreparedSpellEntries(cleric);
    const e3 = entries.find((e) => e.entryId === "prep:cleric:3:dom:anyspell");
    const e6 = entries.find((e) => e.entryId === "prep:cleric:6:dom:anyspell-greater");

    expect(e3).toMatchObject({
      spellId: "anyspell",
      circle: 3,
      domainRestricted: true,
      spent: false,
      executable: false,
    });
    expect(e6).toMatchObject({
      spellId: "anyspell-greater",
      circle: 6,
      domainRestricted: true,
      spent: false,
      executable: false,
    });

    const combatant = combatantFromBuild(cleric, { x: 3, y: 5 });
    expect(combatant.spells.some((s) => s.id === "anyspell" || s.id === "anyspell-greater")).toBe(false);
    expect(combatant.activeEffects ?? []).toHaveLength(0);

    const state = advanceTo(
      startCombat({ seed: 101, party: [combatant], monsters: [makeTargetEnemy("orc", 7, 5)], map: OPEN_MAP }),
      combatant.id,
    );
    const legal = getLegalActions(state, combatant.id);
    expect(legal.some((a) => a.type === "cast" && (a.spellId === "anyspell" || a.spellId === "anyspell-greater"))).toBe(false);
  });

  test("Anyspell (3º) aceita arcana 0–2 e rejeita 3º; Anyspell Maior (6º) aceita 0–5 e rejeita 6º", () => {
    let cleric = makeRamzaInspiredCleric13();
    const sShield = buyArcaneScroll(cleric, "shield", 1, "buy-shield");
    cleric = sShield.build;
    const sFireball = buyArcaneScroll(cleric, "fireball", 3, "buy-fireball");
    cleric = sFireball.build;
    const sCone = buyArcaneScroll(cleric, "cone-of-cold", 5, "buy-cone");
    cleric = sCone.build;
    const sChain = buyArcaneScroll(cleric, "chain-lightning", 6, "buy-chain");
    cleric = sChain.build;

    // 3º domínio rejeita Bola de Fogo (3º arcano > máximo 2º)
    const reject3 = prepareAnyspellOnBuild(cleric, {
      domainSlotCircle: 3,
      spellId: "fireball",
      sourceKind: "scroll",
      sourceInstanceId: sFireball.instanceId,
    });
    expect(reject3.ok).toBe(false);
    if (!reject3.ok) expect(reject3.code).toBe("circle-exceeds-limit");

    // 6º domínio rejeita Corrente de Relâmpagos (6º arcano > máximo 5º)
    const reject6 = prepareAnyspellOnBuild(cleric, {
      domainSlotCircle: 6,
      spellId: "chain-lightning",
      sourceKind: "scroll",
      sourceInstanceId: sChain.instanceId,
    });
    expect(reject6.ok).toBe(false);
    if (!reject6.ok) expect(reject6.code).toBe("circle-exceeds-limit");

    // 3º domínio aceita Escudo Arcano (1º arcano)
    const ok3 = prepareAnyspellOnBuild(cleric, {
      domainSlotCircle: 3,
      spellId: "shield",
      sourceKind: "scroll",
      sourceInstanceId: sShield.instanceId,
    });
    expect(ok3.ok).toBe(true);
    if (!ok3.ok) return;
    expect(ok3.preparation.domainSlotCircle).toBe(3);
    expect(ok3.preparation.arcaneCircle).toBe(1);
    expect(ok3.preparation.preparationMinutes).toBe(15);
    expect(ok3.preparation.isArcane).toBe(true);
    expect(ok3.preparation.dmmEligible).toBe(false);
    expect(ok3.executable).toBe(true);

    // 6º domínio aceita Cone Glacial (5º arcano) na mesma build
    const ok6 = prepareAnyspellOnBuild(ok3.build, {
      domainSlotCircle: 6,
      spellId: "cone-of-cold",
      sourceKind: "scroll",
      sourceInstanceId: sCone.instanceId,
    });
    expect(ok6.ok).toBe(true);
    if (!ok6.ok) return;
    expect(ok6.preparation.domainSlotCircle).toBe(6);
    expect(ok6.preparation.arcaneCircle).toBe(5);
    expect(ok6.preparation.casterLevel).toBe(13);

    // Fonte escrita NÃO consumida, magia NÃO aprendida permanentemente, e nenhum slot extra criado
    const shieldInstAfter = ok6.build.inventoryInstances?.find((i) => i.instanceId === sShield.instanceId);
    const coneInstAfter = ok6.build.inventoryInstances?.find((i) => i.instanceId === sCone.instanceId);
    expect(shieldInstAfter?.charges).toBe(1);
    expect(coneInstAfter?.charges).toBe(1);
    expect(ok6.build.grimoire?.spellbook ?? []).not.toContain("shield");
    expect(ok6.build.grimoire?.knownSpells ?? []).not.toContain("cone-of-cold");
    expect(ok6.build.grimoire?.domainPreparedSpells?.["3"]).toBe("anyspell");
    expect(ok6.build.grimoire?.domainPreparedSpells?.["6"]).toBe("anyspell-greater");

    const entriesBefore = buildPreparedSpellEntries(cleric);
    const entriesAfter = buildPreparedSpellEntries(ok6.build);
    expect(entriesAfter.length).toBe(entriesBefore.length);
  });

  test("rejeita magia divina, sem fonte escrita, pergaminho divino, não identificado, grimório vazio, domínio ausente, combate ativo e lista ambígua", () => {
    let cleric = makeRamzaInspiredCleric13();
    const divScroll = buyDivineScroll(cleric, "flame-strike", 5, "buy-div-fs");
    cleric = divScroll.build;
    const divHold = buyDivineScroll(cleric, "hold-person", 2, "buy-div-hp");
    cleric = divHold.build;
    const arcHold = buyArcaneScroll(cleric, "hold-person", 2, "buy-arc-hp");
    cleric = arcHold.build;

    // 1) Magia divina pura (Coluna de Chamas) rejeitada mesmo com GM source
    const resDiv = prepareAnyspellOnBuild(
      cleric,
      {
        domainSlotCircle: 6,
        spellId: "flame-strike",
        sourceKind: "gm-granted",
        gmAuditNote: "Teste de rejeição divina",
      },
      { allowGmGrantedSource: true },
    );
    expect(resDiv.ok).toBe(false);
    if (!resDiv.ok) expect(resDiv.code).toBe("not-arcane");

    // 2) Sem fonte escrita na ficha (magia existe no compêndio mas não há pergaminho/grimório)
    const resNoSource = prepareAnyspellOnBuild(cleric, {
      domainSlotCircle: 6,
      spellId: "haste",
      sourceKind: "scroll",
    });
    expect(resNoSource.ok).toBe(false);
    if (!resNoSource.ok) expect(resNoSource.code).toBe("written-source-missing");

    // 3) Jogador tentando forjar gm-granted sem permissão de Mestre -> 403
    const resGmForbidden = prepareAnyspellOnBuild(
      cleric,
      {
        domainSlotCircle: 6,
        spellId: "haste",
        sourceKind: "gm-granted",
        gmAuditNote: "Tentativa de jogador",
      },
      { allowGmGrantedSource: false },
    );
    expect(resGmForbidden.ok).toBe(false);
    if (!resGmForbidden.ok) {
      expect(resGmForbidden.code).toBe("gm-source-forbidden");
      expect(resGmForbidden.status).toBe(403);
    }

    // 4) Pergaminho divino rejeitado para Imobilizar Pessoa
    const resDivScroll = prepareAnyspellOnBuild(cleric, {
      domainSlotCircle: 3,
      spellId: "hold-person",
      arcaneListId: "bard",
      sourceKind: "scroll",
      sourceInstanceId: divHold.instanceId,
    });
    expect(resDivScroll.ok).toBe(false);
    if (!resDivScroll.ok) expect(resDivScroll.code).toBe("scroll-divine");

    // 5) Lista divina ("cleric") proibida para burlar limite de círculo
    const resDivList = prepareAnyspellOnBuild(cleric, {
      domainSlotCircle: 3,
      spellId: "hold-person",
      arcaneListId: "cleric",
      sourceKind: "scroll",
      sourceInstanceId: arcHold.instanceId,
    });
    expect(resDivList.ok).toBe(false);
    if (!resDivList.ok) expect(resDivList.code).toBe("divine-list-forbidden");

    // 6) Múltiplas listas arcanas com círculos diferentes (Imobilizar Pessoa: Bardo 2º, Mago 3º) exige escolha explícita
    const resAmbiguous = prepareAnyspellOnBuild(cleric, {
      domainSlotCircle: 3,
      spellId: "hold-person",
      sourceKind: "scroll",
      sourceInstanceId: arcHold.instanceId,
    });
    expect(resAmbiguous.ok).toBe(false);
    if (!resAmbiguous.ok) expect(resAmbiguous.code).toBe("ambiguous-arcane-list");

    // Com escolha explícita "wizard" (3º > 2º) falha no 3º domínio; com "bard" (2º <= 2º) passa!
    const resHoldWiz = prepareAnyspellOnBuild(cleric, {
      domainSlotCircle: 3,
      spellId: "hold-person",
      arcaneListId: "wizard",
      sourceKind: "scroll",
      sourceInstanceId: arcHold.instanceId,
    });
    expect(resHoldWiz.ok).toBe(false);
    if (!resHoldWiz.ok) expect(resHoldWiz.code).toBe("circle-exceeds-limit");

    const resHoldBard = prepareAnyspellOnBuild(cleric, {
      domainSlotCircle: 3,
      spellId: "hold-person",
      arcaneListId: "bard",
      sourceKind: "scroll",
      sourceInstanceId: arcHold.instanceId,
    });
    expect(resHoldBard.ok).toBe(true);

    // 7) Pergaminho arcano não identificado rejeitado
    const withUnidentified: CharacterBuild = {
      ...cleric,
      inventoryInstances: (cleric.inventoryInstances ?? []).map((i) =>
        i.instanceId === arcHold.instanceId ? { ...i, identified: false } : i,
      ),
    };
    const resUnid = prepareAnyspellOnBuild(withUnidentified, {
      domainSlotCircle: 3,
      spellId: "hold-person",
      arcaneListId: "bard",
      sourceKind: "scroll",
      sourceInstanceId: arcHold.instanceId,
    });
    expect(resUnid.ok).toBe(false);
    if (!resUnid.ok) expect(resUnid.code).toBe("scroll-unidentified");

    // 8) Grimório em branco (item na mochila mas spellbook vazio) não libera magias
    const withBlankBook: CharacterBuild = {
      ...cleric,
      bag: [...(cleric.bag ?? []), "spellbook-wizards-blank"],
    };
    expect(inspectCharacterArcaneWrittenSources(withBlankBook).sources.some((s) => s.sourceKind === "spellbook")).toBe(false);
    const resBlank = prepareAnyspellOnBuild(withBlankBook, {
      domainSlotCircle: 6,
      spellId: "haste",
      sourceKind: "spellbook",
    });
    expect(resBlank.ok).toBe(false);
    if (!resBlank.ok) expect(resBlank.code).toBe("spellbook-spell-missing");

    // 9) Em combate ativo -> rejeitado (409)
    const resCombat = prepareAnyspellOnBuild(
      cleric,
      {
        domainSlotCircle: 3,
        spellId: "hold-person",
        arcaneListId: "bard",
        sourceKind: "scroll",
        sourceInstanceId: arcHold.instanceId,
      },
      { inCombat: true },
    );
    expect(resCombat.ok).toBe(false);
    if (!resCombat.ok) {
      expect(resCombat.code).toBe("in-combat");
      expect(resCombat.status).toBe(409);
    }

    // 10) Sem Domínio do Feitiço -> rejeitado
    const noSpellDomain: CharacterBuild = {
      ...cleric,
      domains: ["domain:sun", "domain:good"],
    };
    const resNoDom = prepareAnyspellOnBuild(noSpellDomain, {
      domainSlotCircle: 3,
      spellId: "hold-person",
      arcaneListId: "bard",
      sourceKind: "scroll",
      sourceInstanceId: arcHold.instanceId,
    });
    expect(resNoDom.ok).toBe(false);
    if (!resNoDom.ok) expect(resNoDom.code).toBe("missing-spell-domain");
  });

  test("rejeita duplo preparo no mesmo dia, aceita idempotência da mesma chave e respeita descanso", () => {
    let cleric = makeRamzaInspiredCleric13();
    const sHaste = buyArcaneScroll(cleric, "haste", 3, "buy-haste");
    cleric = sHaste.build;
    const sFly = buyArcaneScroll(cleric, "fly", 3, "buy-fly");
    cleric = sFly.build;

    const first = prepareAnyspellOnBuild(cleric, {
      domainSlotCircle: 6,
      spellId: "haste",
      sourceKind: "scroll",
      sourceInstanceId: sHaste.instanceId,
      idempotencyKey: "prep-haste-day1",
    });
    expect(first.ok).toBe(true);
    if (!first.ok) return;

    // Replay idempotente com mesma chave retorna ok sem erro nem duplicação
    const replay = prepareAnyspellOnBuild(first.build, {
      domainSlotCircle: 6,
      spellId: "haste",
      sourceKind: "scroll",
      sourceInstanceId: sHaste.instanceId,
      idempotencyKey: "prep-haste-day1",
    });
    expect(replay.ok).toBe(true);
    if (replay.ok) expect(replay.replayed).toBe(true);

    // Segundo preparo diferente no mesmo dia/slot é bloqueado (409)
    const doublePrep = prepareAnyspellOnBuild(first.build, {
      domainSlotCircle: 6,
      spellId: "fly",
      sourceKind: "scroll",
      sourceInstanceId: sFly.instanceId,
    });
    expect(doublePrep.ok).toBe(false);
    if (!doublePrep.ok) {
      expect(doublePrep.code).toBe("already-prepared-today");
      expect(doublePrep.status).toBe(409);
    }

    // Limpar outro círculo no Grimório V2 não é descanso longo nem recarga do Anyspell.
    const scopedClear = applyGrimoireCommand(first.build, { action: "rest", clearPrepared: true, listId: "cleric", circle: 1 });
    expect(scopedClear.ok).toBe(true);
    if (scopedClear.ok) expect(scopedClear.build.grimoire?.anyspellPreparations?.[first.preparation.entryId]?.arcaneSpellId).toBe("haste");
    const spentClear = applyGrimoireCommand(first.build, { action: "clear-anyspell", domainSlotCircle: 6 }, { spentPreparedEntryIds: [first.preparation.entryId] });
    expect(spentClear.ok).toBe(false);
    const combatClear = applyGrimoireCommand(first.build, { action: "clear-anyspell", domainSlotCircle: 6 }, { inCombat: true });
    expect(combatClear.ok).toBe(false);
    const wrongClear = applyGrimoireCommand(first.build, { action: "clear-anyspell", domainSlotCircle: 3, entryId: first.preparation.entryId });
    expect(wrongClear.ok).toBe(false);
    const unprepared = applyGrimoireCommand(first.build, { action: "unprepare", spellId: "anyspell-greater", slotCircle: 6, listId: "cleric", slotKind: "domain" });
    expect(unprepared.ok).toBe(true);
    if (unprepared.ok) expect(unprepared.build.grimoire?.anyspellPreparations).toBeUndefined();
    expect(first.build.grimoire?.anyspellPreparations?.[first.preparation.entryId]?.arcaneSpellId).toBe("haste");

    // Descanso longo (rest clearPrepared: false) mantém Anyspell Maior no slot mas expira a magia arcana do dia anterior
    const rested = applyGrimoireCommand(first.build, { action: "rest", clearPrepared: false });
    expect(rested.ok).toBe(true);
    if (!rested.ok) return;
    expect(rested.build.grimoire?.domainPreparedSpells?.["6"]).toBe("anyspell-greater");
    expect(rested.build.grimoire?.anyspellPreparations).toBeUndefined();

    // Novo dia permite preparar Voo no 6º domínio
    const day2 = prepareAnyspellOnBuild(rested.build, {
      domainSlotCircle: 6,
      spellId: "fly",
      sourceKind: "scroll",
      sourceInstanceId: sFly.instanceId,
    });
    expect(day2.ok).toBe(true);
  });

  test("magia arcana legal sem motor (manual/reference) nunca vira executável falsa no combate", () => {
    let cleric = makeRamzaInspiredCleric13();
    const sDimDoor = buyArcaneScroll(cleric, "dimension-door", 4, "buy-dd");
    cleric = sDimDoor.build;

    const prep = prepareAnyspellOnBuild(cleric, {
      domainSlotCircle: 6,
      spellId: "dimension-door",
      sourceKind: "scroll",
      sourceInstanceId: sDimDoor.instanceId,
    });
    expect(prep.ok).toBe(true);
    if (!prep.ok) return;
    expect(prep.executable).toBe(false);
    expect(prep.preparation.requiresManualAdjudication).toBe(true);

    const combatant = combatantFromBuild(prep.build, { x: 4, y: 5 });
    const entry = combatant.preparedEntries?.find(
      (e) => e.entryId === anyspellDomainEntryId("cleric", "anyspell-greater"),
    );
    expect(entry?.spellId).toBe("dimension-door");
    expect(entry?.executable).toBe(false);
    expect(entry?.viaAnyspell?.requiresManualAdjudication).toBe(true);
    expect(combatant.spells.some((s) => s.id === "dimension-door")).toBe(false);

    const state = advanceTo(
      startCombat({ seed: 202, party: [combatant], monsters: [makeTargetEnemy("orc", 7, 5)], map: OPEN_MAP }),
      combatant.id,
    );
    const legal = getLegalActions(state, combatant.id);
    expect(legal.some((a) => a.type === "cast" && a.spellId === "dimension-door")).toBe(false);
  });
});

describe("Anyspell — conjuração em combate: CD/SAB, NC divino, ASF, DMM, gasto único e persistência", () => {
  test("Bola de Fogo (3º arcano) no 6º domínio usa CD por Sabedoria + círculo 3 (não 6, não INT), NC divino 13, ASF 50% e gasto único", () => {
    // Clérigo 13: SAB 25 (+7), INT 10 (+0), Full Plate + Heavy Shield => 50% ASF
    let cleric = makeRamzaInspiredCleric13();
    expect(summarizeBuild(cleric).scores.wis).toBe(25); // 18 base + 3 level + 4 periapt

    const sFireball = buyArcaneScroll(cleric, "fireball", 3, "buy-fb");
    cleric = sFireball.build;

    const prepped = prepareAnyspellOnBuild(cleric, {
      domainSlotCircle: 6,
      spellId: "fireball",
      sourceKind: "scroll",
      sourceInstanceId: sFireball.instanceId,
    });
    expect(prepped.ok).toBe(true);
    if (!prepped.ok) return;

    // DMM: entrada resultante é arcana => inelegível para Metamagia Divina
    const cTest = combatantFromBuild(prepped.build, { x: 3, y: 5 });
    const anyspellEntry = cTest.preparedEntries!.find(
      (e) => e.entryId === "prep:cleric:6:dom:anyspell-greater",
    )!;
    const divineEntry = cTest.preparedEntries!.find((e) => e.spellId === "bless")!;
    expect(isPreparedEntryDivine(anyspellEntry)).toBe(false);
    expect(isPreparedEntryDmmEligible(anyspellEntry)).toBe(false);
    expect(isPreparedEntryDivine(divineEntry)).toBe(true);
    expect(isPreparedEntryDmmEligible(divineEntry)).toBe(true);
    expect(cTest.arcaneSpellFailurePercent).toBe(50);

    // Encontra seeds determinísticas onde ASF (50%) falha e onde ASF passa
    let sawAsfFail = false;
    let sawAsfPass = false;

    for (let seed = 1; seed <= 40 && (!sawAsfFail || !sawAsfPass); seed += 1) {
      const hero = combatantFromBuild(prepped.build, { x: 3, y: 5 });
      const foe = makeTargetEnemy("orc", 9, 5, { hp: 200 });
      let state = startCombat({ seed, party: [hero], monsters: [foe], map: OPEN_MAP });
      state = advanceTo(state, hero.id);

      const legal = getLegalActions(state, hero.id);
      const fbAction = legal.find(
        (a) =>
          a.type === "cast" &&
          a.spellId === "fireball" &&
          a.preparedEntryId === "prep:cleric:6:dom:anyspell-greater" &&
          a.targetId === "orc",
      );
      expect(fbAction).toBeDefined();

      const after = applyAction(state, fbAction!);
      const heroAfter = after.combatants.find((c) => c.id === hero.id)!;
      const foeAfter = after.combatants.find((c) => c.id === "orc")!;
      const entryAfter = heroAfter.preparedEntries!.find(
        (e) => e.entryId === "prep:cleric:6:dom:anyspell-greater",
      )!;
      // Em ambos os casos (falha ou sucesso de ASF), o slot de domínio 6º foi gasto (gasto único!)
      expect(entryAfter.spent).toBe(true);
      expect(heroAfter.spells.find((s) => s.id === "fireball")?.remaining ?? 0).toBe(0);

      const asfEvent = after.log.find((e) => e.tag === "asf");
      expect(asfEvent).toBeDefined();
      expect(asfEvent?.dc).toBe(50);

      if (asfEvent?.check?.status === "fail") {
        sawAsfFail = true;
        // Falha arcana => nenhum dano ao inimigo e nenhuma magia conjurada
        expect(foeAfter.hp).toBe(200);
        expect(after.log.some((e) => e.type === "cast" && e.actorId === hero.id)).toBe(false);
      } else if (asfEvent?.check?.status === "success") {
        sawAsfPass = true;
        // Sucesso => Bola de Fogo executa com CD 20 (10 + 3 arcano + 7 SAB; NÃO 23 de círculo 6!) e 10d6 (NC 13 -> cap 10d6)
        const saveEvent = after.log.find((e) => e.saveType === "ref" && e.targetId === "orc");
        expect(saveEvent?.dc).toBe(20);
        const dmgEvent = after.log.find((e) => e.type === "damage" && e.targetId === "orc");
        expect(dmgEvent?.dice?.length).toBe(10);
        expect(foeAfter.hp).toBeLessThan(200);
      }
    }

    expect(sawAsfFail).toBe(true);
    expect(sawAsfPass).toBe(true);
  });

  test("magia arcana SEM componente gestual (Queda Suave, V) não sofre ASF mesmo com armadura completa e escudo pesado", () => {
    let cleric = makeRamzaInspiredCleric13();
    const sFeather = buyArcaneScroll(cleric, "feather-fall", 1, "buy-ff");
    cleric = sFeather.build;

    const prepped = prepareAnyspellOnBuild(cleric, {
      domainSlotCircle: 3,
      spellId: "feather-fall",
      sourceKind: "scroll",
      sourceInstanceId: sFeather.instanceId,
    });
    expect(prepped.ok).toBe(true);
    if (!prepped.ok) return;
    expect(prepped.preparation.hasSomaticComponent).toBe(false);

    const hero = combatantFromBuild(prepped.build, { x: 3, y: 5 });
    expect(hero.arcaneSpellFailurePercent).toBe(50);
    let state = startCombat({ seed: 77, party: [hero], monsters: [makeTargetEnemy("orc", 9, 5)], map: OPEN_MAP });
    state = advanceTo(state, hero.id);

    const legal = getLegalActions(state, hero.id);
    const ffAction = legal.find(
      (a) =>
        a.type === "cast" &&
        a.spellId === "feather-fall" &&
        a.preparedEntryId === "prep:cleric:3:dom:anyspell" &&
        a.targetId === hero.id,
    );
    expect(ffAction).toBeDefined();
    const after = applyAction(state, ffAction!);
    expect(after.log.some((e) => e.tag === "asf")).toBe(false);
    expect(after.log.some((e) => e.type === "cast" && e.message.includes("Anyspell"))).toBe(true);
  });

  test("Anyspell Maior prepara Voo (3º arcano) via grimório inscrito e concede efeito real de voo com NC divino 13", () => {
    const cleric = makeRamzaInspiredCleric13({
      armorId: null,
      shieldId: null,
      grimoire: {
        spellbook: ["fly"],
        preparedSpells: { "1": ["bless"] },
        domainPreparedSpells: {},
        revision: 1,
      },
    });
    const prepped = prepareAnyspellOnBuild(cleric, {
      domainSlotCircle: 6,
      spellId: "fly",
      sourceKind: "spellbook",
    });
    expect(prepped.ok).toBe(true);
    if (!prepped.ok) return;
    expect(prepped.executable).toBe(true);
    expect(prepped.preparation.sourceKind).toBe("spellbook");
    expect(prepped.preparation.arcaneListId).toBe("wizard");
    expect(prepped.preparation.arcaneCircle).toBe(3);

    const hero = combatantFromBuild(prepped.build, { x: 3, y: 5 });
    let state = startCombat({ seed: 88, party: [hero], monsters: [makeTargetEnemy("orc", 9, 5)], map: OPEN_MAP });
    state = advanceTo(state, hero.id);
    const flyAct = getLegalActions(state, hero.id).find(
      (a) =>
        a.type === "cast" &&
        a.spellId === "fly" &&
        a.preparedEntryId === "prep:cleric:6:dom:anyspell-greater" &&
        a.targetId === hero.id,
    );
    expect(flyAct).toBeDefined();

    const after = applyAction(state, flyAct!);
    const heroAfter = after.combatants.find((c) => c.id === hero.id)!;
    const flyEffect = heroAfter.activeEffects?.find((e) => e.effectSpecId === "spell:fly");
    expect(flyEffect).toBeDefined();
    expect(flyEffect?.durationRounds).toBe(130); // 1 min/nível × NC 13 = 130 rodadas
    // Grimório permanece intacto
    expect(prepped.build.grimoire?.spellbook).toEqual(["fly"]);
  });

  test("mesma magia preparada normal (divina) e via Anyspell (arcana) seleciona e gasta o slot exato; Ficha Viva só vê efeito real da magia posterior", () => {
    // Sem armadura para focar na seleção de slot exato e efeitos
    let cleric = makeRamzaInspiredCleric13({ armorId: null, shieldId: null });
    const sBull = buyArcaneScroll(cleric, "bulls-strength", 2, "buy-bull");
    cleric = sBull.build;

    const prepped = prepareAnyspellOnBuild(cleric, {
      domainSlotCircle: 3,
      spellId: "bulls-strength",
      sourceKind: "scroll",
      sourceInstanceId: sBull.instanceId,
    });
    expect(prepped.ok).toBe(true);
    if (!prepped.ok) return;

    const hero = combatantFromBuild(prepped.build, { x: 3, y: 5 });
    // Antes de conjurar: NENHUM efeito "anyspell" em activeEffects
    expect(hero.activeEffects ?? []).toHaveLength(0);

    let state = startCombat({ seed: 55, party: [hero], monsters: [makeTargetEnemy("orc", 9, 5)], map: OPEN_MAP });
    state = advanceTo(state, hero.id);

    const legal = getLegalActions(state, hero.id);
    const anyspellCast = legal.find(
      (a) =>
        a.type === "cast" &&
        a.spellId === "bulls-strength" &&
        a.preparedEntryId === "prep:cleric:3:dom:anyspell" &&
        a.targetId === hero.id,
    );
    const divineCast = legal.find(
      (a) =>
        a.type === "cast" &&
        a.spellId === "bulls-strength" &&
        !a.preparedEntryId &&
        a.targetId === hero.id,
    );
    expect(anyspellCast).toBeDefined();
    expect(divineCast).toBeDefined();

    // Conjura especificamente a entrada Anyspell
    const after = applyAction(state, anyspellCast!);
    const heroAfter = after.combatants.find((c) => c.id === hero.id)!;
    const domEntry = heroAfter.preparedEntries!.find((e) => e.entryId === "prep:cleric:3:dom:anyspell")!;
    const normalEntry = heroAfter.preparedEntries!.find((e) => e.spellId === "bulls-strength" && !e.viaAnyspell)!;

    expect(domEntry.spent).toBe(true);
    expect(normalEntry.spent).toBe(false);
    // Efeito real da magia posterior (Força do Touro), jamais Anyspell como buff
    expect(heroAfter.activeEffects?.some((e) => e.effectSpecId === "spell:bulls-strength")).toBe(true);
    expect(heroAfter.activeEffects?.some((e) => e.effectSpecId.includes("anyspell"))).toBe(false);

    // Tentativa adulterada de conjurar novamente o mesmo entryId gasto -> rejeitada
    expect(() => applyAction(after, anyspellCast!)).toThrow();
  });

  test("persistência em HeroVitals preserva preparo na reconexão e gasto entre encontros; Arena Sandbox isola build global; PvP/Campanha oculta de terceiros", () => {
    let cleric = makeRamzaInspiredCleric13({ armorId: null, shieldId: null });
    const sHaste = buyArcaneScroll(cleric, "haste", 3, "buy-haste-vitals");
    cleric = sHaste.build;

    // 1) Simula preparo de 15 min na sessão gravado em HeroVitals (sem alterar build global)
    const prepped = prepareAnyspellOnBuild(
      cleric,
      {
        domainSlotCircle: 6,
        spellId: "haste",
        sourceKind: "scroll",
        sourceInstanceId: sHaste.instanceId,
      },
      { restEpoch: 1 },
    );
    expect(prepped.ok).toBe(true);
    if (!prepped.ok) return;

    const vitalsWithPrep = {
      ...initialHeroVitals(cleric, "2026-12-25T23:00:00Z"),
      anyspellPreparations: {
        [prepped.preparation.entryId]: prepped.preparation,
      },
    };

    // Encontro 1: aplica vitals sobre build original (que tem Anyspell Maior no domínio 6º)
    const c1 = combatantFromBuild(cleric, { x: 3, y: 5 });
    applyHeroVitalsToCombatant(c1, vitalsWithPrep);
    expect(c1.preparedEntries?.find((e) => e.entryId === prepped.preparation.entryId)?.spellId).toBe("haste");
    expect(c1.spells.find((s) => s.id === "haste")?.remaining).toBe(1);

    // Conjura Velocidade no Encontro 1
    let state1 = startCombat({ seed: 303, party: [c1], monsters: [makeTargetEnemy("orc", 9, 5)], map: OPEN_MAP });
    state1 = advanceTo(state1, c1.id);
    const hasteAct = getLegalActions(state1, c1.id).find(
      (a) => a.type === "cast" && a.spellId === "haste" && a.preparedEntryId === prepped.preparation.entryId,
    )!;
    expect(hasteAct).toBeDefined();
    state1 = applyAction(state1, hasteAct);
    const c1After = state1.combatants.find((c) => c.id === c1.id)!;

    // Extrai vitals pós-combate (reconexão / Encontro 2 no mesmo dia)
    const vitalsAfterEnc1 = extractHeroVitals(c1After, "2026-12-25T23:05:00Z", vitalsWithPrep);
    expect(vitalsAfterEnc1.spentPreparedEntryIds).toContain(prepped.preparation.entryId);
    expect(vitalsAfterEnc1.anyspellPreparations?.[prepped.preparation.entryId]?.arcaneSpellId).toBe("haste");

    const c2 = combatantFromBuild(cleric, { x: 3, y: 5 });
    applyHeroVitalsToCombatant(c2, vitalsAfterEnc1);
    expect(c2.preparedEntries?.find((e) => e.entryId === prepped.preparation.entryId)?.spent).toBe(true);
    expect(c2.spells.find((s) => s.id === "haste")?.remaining ?? 0).toBe(0);
    // Ficha Viva read-only rehydrates the same exact used 6th domain slot, not a fresh one.
    const readOnly = hydrateReadOnlyCombatantFromVitals(cleric, vitalsAfterEnc1);
    const grimoire = buildGrimoireView(cleric, { source: "session", preparedEntries: readOnly.preparedEntries, spellSlots: readOnly.spellSlots });
    const domain = grimoire.progressions.find((p) => p.listId === "cleric")?.circles[6]?.domainOccurrence;
    expect(domain?.spellId).toBe("anyspell-greater");
    expect(domain?.spent).toBe(true);
    expect(domain?.combatEntryId).toBe(prepped.preparation.entryId);


    // 2) Projeção de campanha oculta preparedEntries e vitals.anyspellPreparations de outro jogador
    const playerCombatProj = projectCombatForPlayer(
      state1,
      DEFAULT_GM_CAMPAIGN_SETTINGS,
      new Set(),
      ["other-hero-id"],
    );
    expect(playerCombatProj.combat.combatants.find((c) => c.id === c1.id)?.preparedEntries).toBeUndefined();
    expect(playerCombatProj.combat.combatants.find((c) => c.id === c1.id)?.spells.some((spell) => spell.id === "haste")).toBe(false);

    const snapOther = projectSessionSnapshot({
      campaignId: "camp-1",
      campaignTitle: "Campanha Teste",
      sessionId: "sess-1",
      phase: "scene",
      revision: 1,
      viewerRole: "player",
      viewerUserId: "other-player",
      settings: DEFAULT_GM_CAMPAIGN_SETTINGS,
      members: [
        {
          userId: "user-ramza-test",
          role: "player",
          alias: "Diego",
          heroId: cleric.id,
          heroName: cleric.name,
          heroLevel: cleric.level,
          vitals: vitalsWithPrep,
          online: true,
        },
        {
          userId: "other-player",
          role: "player",
          alias: "Outro",
          heroId: "other-hero-id",
          heroName: "Outro Herói",
          heroLevel: 13,
          vitals: null,
          online: true,
        },
      ],
      scene: {
        schemaVersion: 1,
        mapPresetId: "camp-clearing",
        sceneState: createCampSceneState([prepped.build]),
        activeAmbientLoops: [],
        ambientVolume: 0.4,
      },
      run: null,
      publishedEncounters: [],
      events: [],
      nowMs: Date.now(),
    });
    const ramzaMemberForOther = snapOther.members.find((m) => m.heroId === cleric.id);
    expect(ramzaMemberForOther?.vitals?.anyspellPreparations).toBeUndefined();
    expect(snapOther.scene.party.find((hero) => hero.id === cleric.id)?.grimoire?.anyspellPreparations).toBeUndefined();

    // 3) Projeção PvP oculta preparedEntries do oponente
    const pvpCombat: CombatState = {
      ...state1,
      combatants: [
        { ...c1, team: "party", ownerId: "user-ramza-test" },
        { ...makeTargetEnemy("rival", 9, 5), team: "monsters", ownerId: "user-rival" },
      ],
    };
    const pvpForRival = arenaPayload(
      {
        id: "arena-pvp-1",
        title: "Duelo PvP",
        mode: "pvp",
        lobbyId: "lob-1",
        stage: 1,
        seed: 303,
        log: [],
        updatedAt: new Date(),
        settledStage: 0,
        builds: [prepped.build],
        combat: pvpCombat,
        version: 1,
        reward: null,
        damageHistory: {},
        trades: [],
      },
      "user-rival",
    );
    expect(pvpForRival.combat.combatants.find((c) => c.id === c1.id)?.preparedEntries).toBeUndefined();
    expect(pvpForRival.builds[0]?.grimoire?.anyspellPreparations).toBeUndefined();
    expect(prepped.build.grimoire?.anyspellPreparations?.[prepped.preparation.entryId]).toBeDefined();

    // 4) Arena Sandbox isola completamente o preparo sem alterar o build original
    const sandboxBuild = buildSandboxSnapshot({
      sourceBuild: cleric,
      ownerId: "user-ramza-test",
    });
    const sandboxScroll = sandboxBuild.inventoryInstances!.find((i) =>
      i.itemId.startsWith("scroll-arcane-haste-cl"),
    )!;
    const sandboxPrepped = prepareAnyspellOnBuild(sandboxBuild, {
      domainSlotCircle: 6,
      spellId: "haste",
      sourceKind: "scroll",
      sourceInstanceId: sandboxScroll.instanceId,
    });
    expect(sandboxPrepped.ok).toBe(true);
    expect(cleric.grimoire?.anyspellPreparations).toBeUndefined();
  });
});

test.each([[50, "cave-troll", 29, 11], [25, "cave-troll", 29, 11], [50, "war-troll", 31, 14], [25, "war-troll", 31, 14]] as const)("Ramza sintético: Anyspell Maior e Metamorfose com ASF %i%% em %s e slot exato", (asfPercent, formId, str, naturalArmor) => {
  const build = makeRamzaInspiredCleric13(asfPercent === 25 ? { armorId: "breastplate", shieldId: null } : {});
  const bought = buyArcaneScroll(build, "polymorph", 4, "buy-polymorph-fixture");
  const reject = prepareAnyspellOnBuild(bought.build, { domainSlotCircle: 3, spellId: "polymorph", sourceKind: "scroll", sourceInstanceId: bought.instanceId });
  expect(reject.ok).toBe(false);
  const prepped = prepareAnyspellOnBuild(bought.build, { domainSlotCircle: 6, spellId: "polymorph", sourceKind: "scroll", sourceInstanceId: bought.instanceId });
  if (!prepped.ok) throw new Error(prepped.error);
  expect(prepped.executable).toBe(true);
  expect(prepped.preparation.arcaneCircle).toBe(4);
  expect(prepped.preparation.casterLevel).toBe(13);
  expect(prepped.preparation.dmmEligible).toBe(false);
  expect(prepped.build.inventoryInstances?.find((i) => i.instanceId === bought.instanceId)?.charges).toBe(1);
  const exact = "prep:cleric:6:dom:anyspell-greater";
  let fail = false;
  let pass = false;
  for (let seed = 1; seed <= 40 && (!fail || !pass); seed++) {
    const hero = combatantFromBuild(prepped.build, { x: 3, y: 5 });
    expect(hero.arcaneSpellFailurePercent).toBe(asfPercent);
    let state = startCombat({ seed, party: [hero], monsters: [makeTargetEnemy("orc", 12, 5)], map: OPEN_MAP, ...(formId === "war-troll" && asfPercent === 25 ? { transformationAbilityVersion: "srd-ex-trigger-v1" as const } : {}) });
    state = advanceTo(state, hero.id);
    const legal = getLegalActions(state, hero.id);
    const action = legal.find((a) => a.type === "transform" && a.formId === formId && a.preparedEntryId === exact);
    expect(action).toBeDefined();
    expect(legal.some((a) => a.type === "cast" && a.spellId === "polymorph")).toBe(false);
    expect(() => applyAction(state, {...action!, preparedEntryId: undefined})).toThrow(/Metamorfose exige/);
    const after = applyAction(state, action!);
    const transformed = after.combatants.find((c) => c.id === hero.id)!;
    expect(transformed.preparedEntries?.find((e) => e.entryId === exact)?.spent).toBe(true);
    expect(transformed.usedStandard).toBe(true);
    const asf = after.log.find((e) => e.tag === "asf");
    expect(asf?.dc).toBe(asfPercent);
    if (asf?.check?.status === "fail") {
      fail = true;
      expect(transformed.activeTransformation).toBeUndefined();
      expect(transformed.size).toBe("medium");
    } else {
      pass = true;
      expect(transformed.activeTransformation?.formId).toBe(formId);
      expect(transformed.activeTransformation?.remainingDurationSeconds).toBe(780);
      expect(transformed.size).toBe("large");
      expect(transformed.abilities.str).toBe(str);
      expect(transformed.naturalArmor).toBe(naturalArmor);
      expect(transformed.abilitiesSpec?.some((s) => s.effect.kind === "fast-healing" || s.effect.kind === "regeneration")).toBe(false);
      if (formId === "war-troll") {
        expect(transformed.abilities.dex).toBe(16);
        expect(transformed.abilities.con).toBe(29);
        expect(transformed.reachFeet).toBe(10);
        expect(transformed.bab).toBe(hero.bab);
        expect(transformed.damageReduction ?? 0).toBe(hero.damageReduction ?? 0);
        expect(transformed.spellResistance ?? 0).toBe(hero.spellResistance ?? 0);
        const equipment = transformed.attacks.filter((a) => a.kind !== "natural");
        const original = hero.attacks.filter((a) => a.kind !== "natural");
        expect(equipment.map(({ id, damage, damageBonus, attackBonus }) => ({ id, damage, damageBonus, attackBonus })))
          .toEqual(original.map(({ id, damage, damageBonus, attackBonus }) => ({ id, damage, damageBonus, attackBonus: attackBonus - 2 })));
        expect(transformed.activeTransformation?.extraordinaryAbilityVersion).toBe("srd-ex-trigger-v1");
        // Máscara curada War Troll Grande: armadura Média funde e escudo fica suspenso; reversão restaura ambos.
        expect(transformed.armorBonus).toBe(0);
        expect(transformed.shieldBonus).toBe(0);
        expect(transformed.arcaneSpellFailurePercent).toBe(0);
        const nextTurn = advanceTo(applyAction(after, { type: "end-turn", actorId: hero.id }), hero.id);
        const reverted = applyAction(nextTurn, { type: "revert-form", actorId: hero.id });
        const restored = reverted.combatants.find((c) => c.id === hero.id)!;
        expect(restored.armorBonus).toBe(hero.armorBonus);
        expect(restored.shieldBonus).toBe(hero.shieldBonus);
        expect(restored.arcaneSpellFailurePercent).toBe(asfPercent);
      }
    }
    expect(getLegalActions(after, hero.id).some((a) => a.type === "transform" && a.preparedEntryId === exact)).toBe(false);
  }
  expect(fail).toBe(true);
  expect(pass).toBe(true);
});

test("Metamorfose Dracônica: compra arcana C5, ritual Maior D6, V-only sem ASF e transformação War Troll autoritativa", async () => {
  const {proposeDraconicPolymorph}=await import("./spells/draconic-polymorph/contract");
  const build=makeRamzaInspiredCleric13();
  const bought=buyArcaneScroll(build,"draconic-polymorph",5,"draconic-scroll-fixture");
  expect(build.goldCp).toBeDefined();
  expect(bought.build.goldCp).toBe((build.goldCp??0)-112500);
  expect(bought.build.inventoryInstances?.find(i=>i.instanceId===bought.instanceId)?.itemId).toBe("scroll-arcane-draconic-polymorph-cl9");
  const input={spellId:"draconic-polymorph",sourceKind:"scroll" as const,sourceInstanceId:bought.instanceId};
  expect(prepareAnyspellOnBuild(bought.build,{...input,domainSlotCircle:3}).ok).toBe(false);
  const prepped=prepareAnyspellOnBuild(bought.build,{...input,domainSlotCircle:6});
  if(!prepped.ok)throw Error(prepped.error);
  expect(prepped.executable).toBe(true);
  expect(prepped.preparation).toMatchObject({arcaneCircle:5,domainSlotCircle:6,hasSomaticComponent:false,isArcane:true,dmmEligible:false,casterLevel:13,requiresManualAdjudication:false});
  expect(prepped.build.inventoryInstances?.find(i=>i.instanceId===bought.instanceId)?.charges).toBe(1);
  const hero=combatantFromBuild(prepped.build,{x:3,y:5});
  expect(hero.arcaneSpellFailurePercent).toBe(50);
  const entry=hero.preparedEntries?.find(e=>e.entryId==="prep:cleric:6:dom:anyspell-greater");
  if(!entry)throw Error("Domínio 6 não encontrado");
  expect(entry).toMatchObject({circle:6,domainRestricted:true,spellId:"draconic-polymorph",spent:false,executable:true});
  const form={speciesId:"war-troll",racialHitDice:12,averagePhysical:{str:31,dex:16,con:29},polymorphEligibilityVerified:true};
  const proposal={casterId:hero.id,targetId:hero.id,casterHitDice:13,casterLevel:13,entry,form};
  expect(proposeDraconicPolymorph(proposal)).toMatchObject({physicalScores:{str:39,dex:16,con:31},durationRounds:130,durationSeconds:780,replacesPolymorph:true,grantsExtraordinaryQualities:false});
  expect(proposeDraconicPolymorph({...proposal,casterHitDice:11})).toBeNull();
  expect(proposeDraconicPolymorph({...proposal,casterHitDice:25,form:{...form,racialHitDice:21}})).toBeNull();
  expect(proposeDraconicPolymorph({...proposal,targetId:"other"})).toBeNull();
  expect(proposeDraconicPolymorph({...proposal,entry:{...entry,spent:true}})).toBeNull();
  expect(proposeDraconicPolymorph({...proposal,entry:{...entry,viaAnyspell:undefined}})).toBeNull();
  expect(proposeDraconicPolymorph({...proposal,form:{...form,polymorphEligibilityVerified:false}})).toBeNull();
  let state=startCombat({seed:16,party:[hero],monsters:[makeTargetEnemy("orc",12,5)],map:OPEN_MAP});
  state=advanceTo(state,hero.id);
  const legal=getLegalActions(state,hero.id);
  expect(legal.some(a=>a.type==="cast"&&a.spellId==="draconic-polymorph")).toBe(false);
  const draconicAction=legal.find(a=>a.type==="transform"&&a.transformationSource==="draconic-polymorph"&&a.formId==="war-troll"&&a.preparedEntryId===entry.entryId);
  expect(draconicAction).toBeDefined();
  const after=applyAction(state,draconicAction!);
  expect(after.log.some(e=>e.tag==="asf")).toBe(false);
  const transformed=after.combatants.find(c=>c.id===hero.id)!;
  expect(transformed.activeTransformation).toMatchObject({sourceKind:"draconic-polymorph",formId:"war-troll",remainingDurationSeconds:780,dispellable:true});
  expect(transformed.abilities).toMatchObject({str:39,dex:16,con:31});
  expect(transformed.naturalArmor).toBe(14);
  expect(transformed.preparedEntries?.find(e=>e.entryId===entry.entryId)?.spent).toBe(true);
});
