import { getLegacyMagicItemFromCompendium } from "@/lib/data/compendium/adapters";
import { ARMORS, SHIELDS, WEAPONS } from "./equipment";
import type { CatalogItem, ItemBonus } from "./items";

const WEAPON_MAGIC = [0, 2000, 8000, 18000, 32000, 50000];
const ARMOR_MAGIC = [0, 1000, 4000, 9000, 16000, 25000];

function enhancement(amount: number): ItemBonus {
  return { kind: "enhancement", amount };
}

const LEGACY_WONDROUS_IDS = [
  "ring-protection-1",
  "ring-force-shield",
  "amulet-natural-armor-1",
  "amulet-health-2",
  "periapt-wisdom-2",
  "cloak-resistance-1",
  "bracers-armor-1",
  "gauntlets-ogre-power",
  "gloves-dexterity-2",
  "headband-intellect-2",
  "boots-striding",
  "belt-giant-strength-4",
  "belt-giant-strength-6",
] as const;

const WONDROUS: CatalogItem[] = LEGACY_WONDROUS_IDS.map((id) =>
  getLegacyMagicItemFromCompendium(id),
);

/**
 * Itens mágicos de suporte expandido (SRD 3.5 automatizado + suplementos/campanha validados sem cópia de texto comercial).
 * Itens de suplemento ficam marcados com `editionScope: "dvinte-variant"` e citação de origem em texto próprio.
 */
export const SUPPLEMENTAL_AND_EXPANDED_MAGIC_ITEMS: CatalogItem[] = [
  {
    id: "nightstick",
    name: "Nightstick (Bastão Noturno)",
    slot: "slotless",
    summary: "Libris Mortis, p. 78: +4 tentativas diárias de expulsar ou fascinar mortos-vivos se o portador já possui a habilidade. Bônus de ficha; gasto no motor pendente. Cópias adicionais exigem adjudicação do Mestre.",
    price: 7500,
    magical: true,
    editionScope: "dvinte-variant",
    bonuses: [],
    special: { turnUndeadExtraUses: 4, sourceRefPt: "Libris Mortis, p. 78 (7.500 PO)" },
  },
  {
    id: "ring-freedom-of-movement",
    name: "Anel de Movimentação Livre",
    slot: "ring",
    summary:
      "SRD 3.5: age continuamente sob Movimentação Livre (impede agarrar/imobilizar, ignora paralisia, teia, enredamento, lentidão e terreno difícil).",
    price: 40000,
    magical: true,
    editionScope: "core",
    bonuses: [],
    special: {
      freedomOfMovement: true,
      sourceRefPt: "SRD 3.5 (OGL 1.0a) — Rings",
    },
  },
  {
    id: "leather-soulfire",
    name: "Armadura de Couro +1 Soulfire",
    slot: "armor",
    summary:
      "Armadura leve (+2 base, +1 aprimoramento; propriedade Soulfire +4 equiv. — Book of Exalted Deeds, p. 112): imunidade a efeitos/magias de morte, dreno de energia e energia negativa.",
    price: 25160,
    magical: true,
    armorKind: "light",
    baseId: "leather",
    editionScope: "dvinte-variant",
    bonuses: [enhancement(1), { kind: "masterwork", amount: 1 }],
    special: {
      deathAndNegativeEnergyImmune: true,
      sourceRefPt: "Book of Exalted Deeds, p. 112 (+4 equiv. em couro obra-prima +1 = 25.160 PO)",
    },
  },
  {
    id: "skin-of-ectoplasmic-armor",
    name: "Pele de Armadura Ectoplásmica",
    slot: "slotless",
    summary:
      "Pele psicoativa slotless (EPH / Magic Item Compendium): +8 de armadura na CA (não acumula com outra armadura), DES máx. +2, penalidade −6, falha arcana 25%; conta como armadura leve para deslocamento.",
    price: 6000,
    magical: true,
    editionScope: "dvinte-variant",
    bonuses: [{ kind: "armor", amount: 8 }],
    special: {
      maxDex: 2,
      checkPenalty: -6,
      spellFailure: 25,
      countsAsLightArmor: true,
      sourceRefPt: "Expanded Psionics Handbook / Magic Item Compendium (6.000 PO)",
    },
  },
  {
    id: "bracers-of-shield-legacy",
    name: "Braçadeiras do Escudo (+4)",
    slot: "arms",
    summary:
      "Item customizado legado (fórmula DMG): +4 de bônus de escudo na CA (aguarda confirmação do Mestre se contínuo ou por ativação diária).",
    price: 4000,
    magical: true,
    editionScope: "dvinte-variant",
    bonuses: [{ kind: "shield", amount: 4 }],
    special: {
      requiresGmConfirmation: true,
      sourceRefPt: "Item customizado de campanha (fórmula DMG / ficha legada #27)",
    },
  },
  {
    id: "goggles-of-the-golden-sun",
    name: "Óculos do Sol Dourado",
    slot: "eyes",
    summary:
      "Magic Item Compendium, p. 205: imunidade contínua a cegueira e ofuscamento (poder secundário de sacrificar espaço 3º+ para Bola de Fogo fica manual/N/A para Bruxo).",
    price: 4000,
    magical: true,
    editionScope: "dvinte-variant",
    bonuses: [],
    special: {
      blindnessImmune: true,
      sourceRefPt: "Magic Item Compendium, p. 205 (4.000 PO)",
    },
  },
  {
    id: "tooth-of-dahlver-nar",
    name: "Dente de Dahlver-Nar (CA +2)",
    slot: "slotless",
    summary:
      "Tome of Magic, pp. 77–79 (slotless): +2 de armadura natural na CA conforme ficha legada #27 (aguarda confirmação do Mestre quanto ao dente específico e tipagem/empilhamento).",
    price: 8000,
    magical: true,
    editionScope: "dvinte-variant",
    bonuses: [{ kind: "natural", amount: 2 }],
    special: {
      requiresGmConfirmation: true,
      sourceRefPt: "Tome of Magic, pp. 77–79 (8.000 PO — confirmar vestígio/tipagem)",
    },
  },
  {
    id: "crown-of-flames",
    name: "Coroa das Chamas",
    slot: "head",
    summary:
      "Magic Item Compendium, p. 209: +2 de aprimoramento em Carisma e Escudo de Fogo (quente) 1×/dia por palavra de comando (ativação diária manual em mesa).",
    price: 8500,
    magical: true,
    editionScope: "dvinte-variant",
    bonuses: [{ kind: "ability", ability: "cha", amount: 2 }],
    special: {
      dailyEffect: {
        id: "crown-of-flames-fire-shield",
        labelPt: "Escudo de Fogo (quente) 1×/dia",
        usesPerDay: 1,
        support: "manual",
      },
      sourceRefPt: "Magic Item Compendium, p. 209 (8.500 PO)",
    },
  },
  {
    id: "banner-of-the-storms-eye",
    name: "Estandarte do Olho da Tempestade",
    slot: "shoulders",
    summary:
      "Magic Item Compendium, p. 151: aura de 6 m (20 pés) que suprime efeitos de medo e protege contra atordoamento e confusão.",
    price: 15000,
    magical: true,
    editionScope: "dvinte-variant",
    bonuses: [],
    special: {
      fearAuraSuppressRadiusFeet: 20,
      sourceRefPt: "Magic Item Compendium, p. 151 (15.000 PO)",
    },
  },
];

function enhancedGear(): CatalogItem[] {
  const items: CatalogItem[] = [];
  for (let plus = 1; plus <= 5; plus += 1) {
    for (const weapon of WEAPONS) {
      items.push({
        id: `plus${plus}-${weapon.id}`,
        name: `${weapon.name} +${plus}`,
        slot: "weapon",
        summary: `Aprimoramento +${plus} em ataque e dano. Dano ${weapon.damageMedium}.`,
        price: weapon.price + 300 + WEAPON_MAGIC[plus]!,
        magical: true,
        twoHanded: weapon.twoHanded,
        proficiency: weapon.proficiency,
        baseId: weapon.id,
        bonuses: [enhancement(plus)],
      });
    }
    for (const armor of ARMORS.filter((item) => item.id !== "none")) {
      items.push({
        id: `plus${plus}-${armor.id}`,
        name: `${armor.name} +${plus}`,
        slot: "armor",
        summary: `Bônus de armadura +${armor.armorBonus + plus}.`,
        price: armor.price + 150 + ARMOR_MAGIC[plus]!,
        magical: true,
        armorKind: armor.kind,
        baseId: armor.id,
        bonuses: [enhancement(plus)],
      });
    }
    for (const shield of SHIELDS.filter((item) => item.id !== "none")) {
      items.push({
        id: `plus${plus}-${shield.id}`,
        name: `${shield.name} +${plus}`,
        slot: "shield",
        summary: `Bônus de escudo +${shield.armorBonus + plus}.`,
        price: shield.price + 150 + ARMOR_MAGIC[plus]!,
        magical: true,
        armorKind: shield.kind,
        baseId: shield.id,
        bonuses: [enhancement(plus)],
      });
    }
  }
  return items;
}

function masterworkGear(): CatalogItem[] {
  const weapons = WEAPONS.map((weapon) => ({
    id: `mw-${weapon.id}`,
    name: `${weapon.name} obra-prima`,
    slot: "weapon" as const,
    summary: `Obra-prima: +1 de aprimoramento no ataque. Dano ${weapon.damageMedium}.`,
    price: weapon.price + 300,
    magical: false,
    twoHanded: weapon.twoHanded,
    proficiency: weapon.proficiency,
    baseId: weapon.id,
    bonuses: [{ kind: "masterwork" as const, amount: 1 }],
  }));
  const armors = ARMORS.filter((armor) => armor.id !== "none").map((armor) => ({
    id: `mw-${armor.id}`,
    name: `${armor.name} obra-prima`,
    slot: "armor" as const,
    summary: `Obra-prima: penalidade de armadura reduzida em 1. +${armor.armorBonus} de armadura.`,
    price: armor.price + 150,
    magical: false,
    armorKind: armor.kind,
    baseId: armor.id,
    bonuses: [{ kind: "masterwork" as const, amount: 1 }],
  }));
  const shields = SHIELDS.filter((shield) => shield.id !== "none").map((shield) => ({
    id: `mw-${shield.id}`,
    name: `${shield.name} obra-prima`,
    slot: "shield" as const,
    summary: `Obra-prima: penalidade reduzida em 1. +${shield.armorBonus} de escudo.`,
    price: shield.price + 150,
    magical: false,
    armorKind: shield.kind,
    baseId: shield.id,
    bonuses: [{ kind: "masterwork" as const, amount: 1 }],
  }));
  return [...weapons, ...armors, ...shields];
}

export const MASTERWORK_ITEMS: CatalogItem[] = masterworkGear();
export const MAGIC_ITEMS: CatalogItem[] = [
  ...WONDROUS,
  ...SUPPLEMENTAL_AND_EXPANDED_MAGIC_ITEMS,
  ...enhancedGear(),
];

export function isMagicItemId(id: string | null | undefined): boolean {
  if (!id) return false;
  return MAGIC_ITEMS.some((item) => item.id === id);
}
