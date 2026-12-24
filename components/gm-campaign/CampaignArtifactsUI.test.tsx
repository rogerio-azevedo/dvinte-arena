// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CompendiumProvider } from "@/components/compendium/CompendiumContext";

afterEach(cleanup);
import { CharacterSheet } from "@/components/sheet/CharacterSheet";
import type {
  PlayerArtifactRevelationView,
  PlayerOwnedArtifactView,
} from "@/lib/game/gm-campaign/artifacts";
import type { CharacterBuild } from "@/lib/rules/types";

vi.mock("@/components/TokenPreview", () => ({
  TokenPreview: () => <div data-testid="token-preview" />,
}));
vi.mock("@/components/CharacterAvatar", () => ({
  CharacterAvatar: () => <div data-testid="avatar" />,
}));

function makeClericBuild(): CharacterBuild {
  return {
    id: "hero-1",
    name: "Irmã Alvorada",
    raceId: "human",
    classId: "cleric",
    level: 9,
    alignment: "LB",
    deityId: "pelor",
    domains: ["domain:sun", "domain:healing"],
    baseScores: { str: 12, dex: 10, con: 14, int: 10, wis: 18, cha: 14 },
    skillRanks: { concentration: 12 },
    feats: ["toughness"],
    weaponId: "mace",
    armorId: "breastplate",
    shieldId: "artifact:inst-1",
    spells: ["cure-light-wounds", "bless"],
    xp: 36000,
    bag: [],
    inventoryInstances: [
      {
        instanceId: "artifact:inst-1",
        itemId: "artifact:inst-1",
        quantity: 1,
        charges: 2,
        maxCharges: 3,
        identified: true,
        origin: "gm",
        boundSlot: "shield",
        campaignId: "camp-1",
        rulesVersion: "srd-3.5-v1",
        resolved: {
          namePt: "Refletor Divino",
          slot: "shield",
          summaryPt: "Escudo divino único da campanha.",
          magical: true,
          priceCp: null,
          weightLb: 15,
          support: "automated",
          bonuses: [],
          baseId: "heavy-steel",
          armorKind: "shield",
          armorStats: { armorBonus: 2, maxDex: null, checkPenalty: -2, spellFailure: 15 },
          consumable: false,
        },
        campaignArtifact: {
          artifactInstanceId: "inst-1",
          definitionId: "def-1",
          definitionRevision: 1,
          campaignId: "camp-1",
          category: "shield",
          homebrew: true,
        },
      },
    ],
  };
}

describe("Integração de artefatos na ficha do jogador (sem inventário paralelo)", () => {
  it("renderiza artefatos possuídos e revelações dentro da aba Mochila/Equipamentos da ficha", () => {
    const owned: PlayerOwnedArtifactView[] = [
      {
        instanceId: "inst-1",
        definitionId: "def-1",
        definitionRevision: 1,
        inventoryItemId: "artifact:inst-1",
        name: "Refletor Divino",
        category: "shield",
        slot: "shield",
        baseItemId: "heavy-steel",
        descriptionPublic: "Escudo sagrado que substitui preparações clericais.",
        artAssetId: null,
        equipState: "equipped",
        identified: true,
        homebrew: true,
        revision: 1,
        powers: [
          {
            id: "graca-de-eldranor",
            kind: "substitute-prepared-spell",
            mode: "executable",
            name: "Graça de Eldranor",
            descriptionPublic: "Converte preparação clerical.",
            activation: "standard",
            remainingUses: 2,
            maxUses: 3,
            recharge: "long-rest",
            conditions: {
              requireEquipped: true,
              disableWhenMelded: true,
              requireIdentified: true,
            },
            homebrew: true,
            substituteConfig: {
              allowedSpellListId: "cleric",
              circleRule: "same-or-lower",
              allowDomainSlot: false,
              enforceAlignmentDescriptor: true,
              enforceAbilityMinimum: true,
            },
          },
        ],
      },
    ];
    const revelations: PlayerArtifactRevelationView[] = [
      {
        id: "rev-1",
        instanceId: "inst-orb",
        artifactName: "Orbe da Aurora",
        powerId: "vision",
        title: "Eco da Aurora",
        text: "Uma luz atravessa o santuário.",
        assetId: null,
        revealedAt: "2026-12-24T12:00:00.000Z",
      },
    ];

    const onActivate = vi.fn();
    render(
      <CompendiumProvider>
        <CharacterSheet
          build={makeClericBuild()}
          editable
          campaignArtifacts={owned}
          campaignRevelations={revelations}
          onActivateArtifactPower={onActivate}
        />
      </CompendiumProvider>,
    );

    expect(screen.getByText(/Artefatos Portados \(1\)/i)).toBeTruthy();
    expect(screen.getByText("Graça de Eldranor")).toBeTruthy();
    expect(screen.getByText(/2\/3/)).toBeTruthy();
    expect(screen.getByText("Ativar")).toBeTruthy();
    expect(screen.getByText(/Visões & Revelações \(1\)/i)).toBeTruthy();
    expect(screen.getByText("Eco da Aurora")).toBeTruthy();
  });

  it("não exibe seção de artefatos em fichas fora de campanha (Arena/Modo História)", () => {
    const build = makeClericBuild();
    build.shieldId = "heavy-steel";
    build.inventoryInstances = undefined;

    render(
      <CompendiumProvider>
        <CharacterSheet build={build} editable />
      </CompendiumProvider>,
    );

    expect(screen.queryByText(/Artefatos Portados/i)).toBeNull();
    expect(screen.queryByText(/Visões & Revelações/i)).toBeNull();
  });
});
