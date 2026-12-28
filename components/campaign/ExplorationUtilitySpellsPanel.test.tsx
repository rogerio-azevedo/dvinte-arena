/**
 * @vitest-environment jsdom
 */
import { useState } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import {
  createInitialJourneyClock,
  createInitialJourneyResources,
  JOURNEY_RESOURCES_VERSION,
} from "@/lib/campaign/journey-resources";
import type { CampaignSaveV1 } from "@/lib/campaign/types";
import { VALDORIA_CHAPTERS } from "@/lib/campaign/valdoria";
import { generateCharacter } from "@/lib/game/generate-character";
import { initialHeroVitals } from "@/lib/game/gm-campaign/engine";
import type { CharacterBuild } from "@/lib/rules/types";
import {
  ExplorationUtilitySpellsPanel,
  type UtilityCoopCommand,
} from "./ExplorationUtilitySpellsPanel";

const NOW = "2026-12-26T20:00:00.000Z";

function makeSyntheticCleric13(): CharacterBuild {
  const base = generateCharacter({ level: 13, classId: "cleric", seed: 7101 });
  return {
    ...base,
    id: "ui-cleric-13",
    ownerId: "user-a",
    name: "Clérigo UI Sintético",
    alignment: "NB",
    deityId: "pelor",
    domains: ["domain:sun", "domain:good"],
    skillRanks: { ...(base.skillRanks ?? {}), spellcraft: 12 },
    bag: ["spell-component-pouch", "waterskin"],
    grimoire: {
      ...(base.grimoire ?? {}),
      preparedSpells: {
        "0": ["detect-magic", "read-magic", "purify-food-and-drink", "purify-food-and-drink"],
        "1": ["bless"],
      },
    },
  };
}

function makeSyntheticDruid8(): CharacterBuild {
  const base = generateCharacter({ level: 8, classId: "druid", seed: 7102 });
  return {
    ...base,
    id: "ui-druid-8",
    ownerId: "user-b",
    name: "Druida UI Sintética",
    alignment: "N",
    skillRanks: { ...(base.skillRanks ?? {}), spellcraft: 8 },
    bag: ["crystal-prism", "rations"],
    grimoire: {
      ...(base.grimoire ?? {}),
      preparedSpells: {
        "0": ["detect-magic", "read-magic", "purify-food-and-drink", "purify-food-and-drink"],
        "1": ["entangle"],
      },
    },
  };
}

function makeSave(chapterId: string, stageId: string, party: CharacterBuild[]): CampaignSaveV1 {
  const idx = VALDORIA_CHAPTERS.findIndex((c) => c.id === chapterId);
  return {
    schemaVersion: 1,
    mode: "local-pilot",
    campaignId: "valdoria",
    revision: 1,
    updatedAt: NOW,
    phase: "chapter_scene",
    activeChapterId: chapterId,
    prologueCompleted: true,
    party,
    completedChapterIds: idx > 0 ? VALDORIA_CHAPTERS.slice(0, idx).map((c) => c.id) : [],
    claimedRewards: {},
    journeys: {
      [chapterId]: {
        chapterId,
        stageId,
        completed: false,
        completedStageIds: [],
        choices: {},
        events: [],
        encounterAttempts: {},
        rewards: {},
      },
    },
    journeyResourcesVersion: JOURNEY_RESOURCES_VERSION,
    journeyClock: createInitialJourneyClock(),
    journeyResources: createInitialJourneyResources(),
    partyVitals: Object.fromEntries(party.map((h) => [h.id, initialHeroVitals(h, NOW)])),
    settings: { version: 1, difficulty: "adventurer", startingLevel: 13 },
    checkpoint: null,
    activeCombat: null,
    chapterAttempts: {},
    lastEncounterSummary: null,
  };
}

function SoloHarness({ initial }: { initial: CampaignSaveV1 }) {
  const [save, setSave] = useState(initial);
  return (
    <ExplorationUtilitySpellsPanel
      save={save}
      onCommit={(transform) => setSave((cur) => transform(cur))}
    />
  );
}

describe("ExplorationUtilitySpellsPanel (Story Solo e Co-op)", () => {
  afterEach(() => cleanup());

  test("Story Solo: Detectar Magia 1→2→3 rodadas com InteractiveRollPrompt, Ler Magias e Purificar Alimentos (parcial + restante + manual)", () => {
    const cleric = makeSyntheticCleric13();
    const druid = makeSyntheticDruid8();
    const saveCrypt = makeSave("ch04-cripta-sem-descanso", "crypt-riddle", [cleric, druid]);

    render(<SoloHarness initial={saveCrypt} />);
    fireEvent.click(screen.getByRole("button", { name: /Magias Utilitárias \(Exploração\)/i }));

    // 1) Detectar Magia 1ª → 2ª → 3ª rodada
    fireEvent.click(screen.getByRole("button", { name: "Conjurar Detectar Magia" }));
    expect(screen.getByText(/Relógio oficial: 6s/i)).toBeTruthy();
    expect(screen.getAllByText(/1ª rodada: presença de aura mágica/i).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole("button", { name: "Concentrar (+6s)" }));
    expect(screen.getByText(/Relógio oficial: 12s/i)).toBeTruthy();
    expect(screen.getAllByText(/2ª rodada: 2 aura\(s\)/i).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole("button", { name: "Concentrar (+6s)" }));
    expect(screen.getByText(/Relógio oficial: 18s/i)).toBeTruthy();
    // InteractiveRollPrompt aparece para o teste de Identificar Magia sem vazar CD secreta!
    expect(screen.getByText(/Identificar Magia \(Spellcraft\)/i)).toBeTruthy();
    expect(screen.queryByText(/CD 18/i)).toBeNull();
    expect(screen.queryByText(/Ossuário oculto/i)).toBeNull();

    // 2) Ler Magias + decifrar laje
    fireEvent.click(screen.getByRole("button", { name: "Conjurar Ler Magias" }));
    fireEvent.click(screen.getByRole("button", { name: "Decifrar inscrição" }));
    expect(screen.getAllByText(/juramento de vigília da cripta/i).length).toBeGreaterThan(0);
    cleanup();

    // 3) Aqueduto: Purificar Alimentos parcial (Druida 8) + continuar restante (2 pés³) + tonel manual
    const saveAqueduct = makeSave("ch09-passagem-inundada", "aqueduct-arrival", [druid]);
    render(<SoloHarness initial={saveAqueduct} />);
    fireEvent.click(screen.getByRole("button", { name: /Magias Utilitárias \(Exploração\)/i }));

    const select = screen.getByLabelText(/Alvo real/i) as HTMLSelectElement;
    // Tonel sem volume -> manual sem avançar relógio!
    fireEvent.change(select, { target: { value: "aqueduct-unmodeled-barrel" } });
    fireEvent.click(screen.getByRole("button", { name: "Conjurar Purificar Alimentos" }));
    expect(screen.getByText(/Relógio oficial: 0s/i)).toBeTruthy();
    expect(screen.getByText(/Avisos de fluxo manual/i)).toBeTruthy();

    // Reservatório 10 pés³ -> 1ª conjuração purifica 8 pés³, libera botão para tratar 2 pés³ restantes!
    fireEvent.change(select, { target: { value: "aqueduct-contaminated-basin" } });
    fireEvent.click(screen.getByRole("button", { name: "Conjurar Purificar Alimentos" }));
    expect(screen.getByText(/Relógio oficial: 6s/i)).toBeTruthy();
    const treatRemainingBtn = screen.getByRole("button", { name: /Purificar restante \(2 pés³\)/i });
    fireEvent.click(treatRemainingBtn);
    expect(screen.getByText(/Relógio oficial: 12s/i)).toBeTruthy();
  });

  test("Story Co-op: dispara comando estrito sem position client-side e bloqueia herói de outro jogador", () => {
    const cleric = makeSyntheticCleric13();
    const druid = makeSyntheticDruid8();
    const saveCrypt = makeSave("ch04-cripta-sem-descanso", "crypt-riddle", [cleric, druid]);
    const sent: UtilityCoopCommand[] = [];
    const onUtilityCommand = vi.fn((cmd: UtilityCoopCommand) => {
      sent.push(cmd);
    });

    render(
      <ExplorationUtilitySpellsPanel
        save={saveCrypt}
        coop={{
          viewerUserId: "user-a",
          onUtilityCommand,
        }}
      />,
    );

    // No Co-op não exibe seletor de outro herói (trava no dono autenticado)
    fireEvent.click(screen.getByRole("button", { name: /Magias Utilitárias \(Exploração\)/i }));
    expect(screen.queryByRole("group", { name: /Selecionar conjurador/i })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Conjurar Detectar Magia" }));
    expect(onUtilityCommand).toHaveBeenCalledTimes(1);
    expect(sent[0]).toMatchObject({
      type: "utility-detect-magic-start",
      coneFacingDeg: 0,
    });
    expect("position" in sent[0]!).toBe(false);
  });
});


test("Detectar Veneno: seleção explícita e comando co-op sem fatos enviados pelo cliente",()=>{
  const cleric=makeSyntheticCleric13();cleric.grimoire={...cleric.grimoire!,preparedSpells:{"0":["detect-poison"]}};
  const save=makeSave("ch09-passagem-inundada","aqueduct-arrival",[cleric]);
  const send=vi.fn();
  render(<ExplorationUtilitySpellsPanel save={save} coop={{viewerUserId:cleric.ownerId!,onUtilityCommand:send}}/>);
  fireEvent.click(screen.getByRole("button",{name:/Magias Utilitárias \(Exploração\)/i}));
  const cast=screen.getByRole("button",{name:"Conjurar Detectar Veneno"}) as HTMLButtonElement;
  expect(cast.disabled).toBe(true);
  fireEvent.change(screen.getByLabelText("Suprimento a examinar"),{target:{value:"aqueduct-contaminated-basin"}});
  expect(cast.disabled).toBe(false);fireEvent.click(cast);
  expect(send).toHaveBeenCalledWith({type:"utility-detect-poison",preparedEntryId:expect.any(String),targetId:"aqueduct-contaminated-basin"});
  cleanup();
});
