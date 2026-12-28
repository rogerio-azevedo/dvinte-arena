import type { MonsterDef } from "./monster-def";
import type { AttackProfile } from "@/lib/rules/types";
import type { TransformationFormInventoryEntry } from "./transformation-abilities";

// Source: Monster Manual III p. 181, page supplied by the owner.
// Monster feats, carried weapons and armour are not inherited by Metamorfose.
const SOURCE = "MM III p. 181 (imagem fornecida pelo mestre)";
const natural = (
  id: string, name: string, damage: string, secondary = false,
): AttackProfile => ({
  id, name, kind: "natural", damage, damageType: secondary ? "piercing" : "slashing",
  critRange: 20, critMultiplier: 2, rangeIncrement: 0, reachFeet: 10,
  attackBonus: secondary ? -2 : 0, damageBonus: 0, slotId: id,
  naturalRole: secondary ? "secondary" : "primary", strMultiplier: secondary ? 0.5 : 1,
  unarmed: true,
});

export const WAR_TROLL: MonsterDef = {
  id: "war-troll",
  name: "Troll de Guerra",
  cr: 12, size: "large", type: "Monstrous Humanoid",
  abilities: { str: 31, dex: 16, con: 29, int: 8, wis: 15, cha: 10 },
  hp: 138, armorBonus: 5, shieldBonus: 0, naturalArmor: 14, bab: 12,
  speed: 40, reachFeet: 10, intelligence: 8,
  saves: { fort: 13, ref: 11, will: 12 },
  attacks: [
    { id: "greatsword", name: "Espada grande obra-prima", kind: "melee",
      damage: "2d8", damageType: "slashing", critRange: 19, critMultiplier: 2,
      rangeIncrement: 0, reachFeet: 10, attackBonus: 2, damageBonus: 0, twoHanded: true, strMultiplier: 1.5, masterwork: true },
    natural("claw-left", "Garra esquerda", "1d8"),
    natural("claw-right", "Garra direita", "1d8"),
    natural("bite", "Mordida", "1d6", true),
    { id: "composite-longbow", name: "Arco longo composto obra-prima (+10 FOR)", kind: "ranged",
      damage: "2d6", damageType: "piercing", critRange: 20, critMultiplier: 3,
      rangeIncrement: 110, reachFeet: 0, attackBonus: 1, damageBonus: 10, masterwork: true },
  ],
  naturalSlots: [
    { id: "claw-left", attackId: "claw-left", role: "primary", label: "Garra esquerda" },
    { id: "claw-right", attackId: "claw-right", role: "primary", label: "Garra direita" },
    { id: "bite", attackId: "bite", role: "secondary", label: "Mordida" },
  ],
  damageReduction: 5, damageReductionBypass: "adamantine", spellResistance: 20,
  undead: false, construct: false, aquatic: false, archetype: "brute",
  hitDice: "12d8+84 (138 hp)",
  speedText: "40 ft. (30 ft. em peitoral)",
  armorClassText: "31 (-1 size, +3 Dex, +14 natural, +5 armor), touch 12, flat-footed 28",
  reachText: "10 ft.",
  fullAttackText: "Greatsword +23/+18/+13 (2d8+15) and bite +19 (1d6+5), or 2 claws +21 (1d8+10) and bite +19 (1d6+5)",
  specialAttacksText: "Golpe pasmante (Ext): arma corpo a corpo ou garra, Fort CD 25 (baseada em CON), pasmo por 1 rodada.",
  specialQualitiesText: "RD 5/adamantina, visão no escuro 90 ft., visão na penumbra, regeneração 9 (ácido), RM 20; não concedidas pela Metamorfose.",
  abilitiesSpec: [
    {
      id: "war-troll-dazing-blow",
      name: "Golpe Pasmante (Ext)",
      trigger: "on-hit",
      cost: "free-on-hit",
      attackIds: ["claw-left", "claw-right"],
      effect: {
        kind: "save-effect",
        save: "fort",
        saveDc: 25,
        onFail: {
          condition: "dazed",
          durationDice: "1d1",
          immuneCreatureTypes: ["undead", "construct"],
        },
      },
    },
  ],
};

export const WAR_TROLL_FORM_AUDIT: TransformationFormInventoryEntry = {
  canonicalId: "war-troll", family: "other-polymorph", formNamePt: WAR_TROLL.name,
  creatureType: WAR_TROLL.type, size: "large", hd: 12,
  wildShapeMinDruidLevel: null, polymorphMinCasterLevel: 12,
  canonicalAttackIds: ["claw-left", "claw-right", "bite"],
  sourceRef: SOURCE, sourceAvailableLocally: true,
  abilities: [
    {
      id: "war-troll-dazing-blow", namePt: "Golpe pasmante (Ext)",
      origin: "ex-special-attack", mechanicKind: "dazing-blow",
      triggerPt: "Acerto com arma corpo a corpo empunhada ou garra; Fortitude nega; pasmo por 1 rodada.",
      allowedAttackIds: ["claw-left", "claw-right"],
      limitsPt: "Mordida e ataques à distância não disparam. Forma usa armas próprias do personagem, não as da ficha do monstro.",
      scalingFormula: "fort-hd-con", scalingFormulaPt: "10 + metade dos DV do ator (arredondada para baixo) + mod CON efetivo.",
      grantedByWildShape: false, grantedByPolymorph: true,
      runtimeStatus: "executable-confirmed", sourceRef: SOURCE, sourceAvailableLocally: true,
    },
    ...[
      ["dr", "RD 5/adamantina", "damage-reduction"],
      ["darkvision", "Visão no escuro 90 ft.", "darkvision"],
      ["low-light", "Visão na penumbra", "low-light-vision"],
      ["regeneration", "Regeneração 9 (ácido)", "regeneration"],
      ["sr", "RM 20", "spell-resistance"],
    ].map(([id, namePt, mechanicKind]) => ({
      id: `war-troll-${id}`, namePt, origin: "ex-special-quality" as const, mechanicKind,
      triggerPt: "Qualidade da criatura base", allowedAttackIds: [],
      limitsPt: "Não concedida por Metamorfose nem Forma Selvagem.", scalingFormula: "none" as const,
      scalingFormulaPt: "Não se aplica", grantedByWildShape: false, grantedByPolymorph: false,
      runtimeStatus: "excluded-by-rule" as const, sourceRef: SOURCE, sourceAvailableLocally: true,
    })),
  ],
};
