/**
 * @vitest-environment jsdom
 */
import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { resetCharactersCache } from "@/lib/client/characters";
import { generateCharacter } from "@/lib/game/generate-character";
import {
  commitCampaignSave,
  createInitialCampaignSave,
  finishChapterScreen,
  openChapterIntro,
  startChapterCombat,
  getClientCampaignSnapshot,
  resetCampaignStore,
  updateActiveCombat,
} from "@/lib/campaign/storage";
import { FIRST_CHAPTER_ID, VALDORIA_CHAPTERS } from "@/lib/campaign/valdoria";
import { CAMPAIGN_STORAGE_KEY, type CampaignSaveV1 } from "@/lib/campaign/types";
import { startCampNightWatch } from "@/lib/campaign/camp";
import { advanceJourneyScene, advanceJourneyEncounter, chooseJourneyOption } from "@/lib/campaign/journey";
import { moveHeroInPostCombat } from "@/lib/campaign/post-combat";
import type { CharacterBuild, CombatState } from "@/lib/rules/types";

vi.mock("@/components/TokenPreview", () => ({
  TokenPreview: ({ tokenId }: { tokenId: string }) => (
    <div data-testid="mock-token-preview">{tokenId}</div>
  ),
}));

vi.mock("@/components/ArenaClient", () => ({
  ArenaClient: ({
    title,
    combat,
    scenePreset,
    vision,
    lightItems = [],
    onToggleLight,
    shell,
    topBanner,
    postCombatMode,
    renderEndOverlay,
  }: {
    title?: string;
    combat: CombatState;
    scenePreset?: string;
    vision?: { enabled: boolean; ambientLight: string } | null;
    lightItems?: Array<{ id: "torch" | "lantern-hooded" | "lantern-bullseye" | "sunrod"; label: string; active: boolean }>;
    onToggleLight?: (id: "torch" | "lantern-hooded" | "lantern-bullseye" | "sunrod", active: boolean) => void;
    shell?: { onExit?: () => void; exitLabel?: string; stageLabel?: string; badge?: string };
    topBanner?: ReactNode;
    postCombatMode?: { activeHeroId: string; markers: Array<{ id: string; label: string }>; onClickMarker?: (id: string) => void; bar: ReactNode } | null;
    renderEndOverlay?: (args: {
      combat: CombatState;
      presenting: boolean;
      currentDamage: Record<string, number>;
      accumulatedDamage: Record<string, number>;
    }) => ReactNode;
  }) => (
    <div
      data-testid="mock-campaign-arena"
      data-title={title ?? ""}
      data-scene-preset={scenePreset}
      data-vision-enabled={vision?.enabled ? "true" : "false"}
      data-visible-monsters={String(combat.combatants.filter((c) => c.team === "monsters").length)}
      data-post-combat-active={postCombatMode ? "true" : "false"}
    >
      <p>{shell?.stageLabel}</p>
      <p>{shell?.badge}</p>
      {topBanner}
      {postCombatMode?.markers.map((m) => (
        <button key={m.id} type="button" onClick={() => postCombatMode.onClickMarker?.(m.id)}>
          Marker: {m.label}
        </button>
      ))}
      {lightItems.map((item) => (
        <button key={item.id} type="button" onClick={() => onToggleLight?.(item.id, !item.active)}>
          {item.active ? `Apagar ${item.label}` : `Acender ${item.label}`}
        </button>
      ))}
      <button type="button" onClick={shell?.onExit}>
        {shell?.exitLabel ?? "Sair"}
      </button>
      <button
        type="button"
        onClick={() => {
          const latest = getClientCampaignSnapshot().save;
          commitCampaignSave(
            updateActiveCombat(latest, {
              ...combat,
              status: "party_won",
              combatants: combat.combatants.map((c) =>
                c.team === "monsters" ? { ...c, hp: 0, conditions: ["dead"] } : c,
              ),
            }),
          );
        }}
      >
        Simular vitória
      </button>
      <button
        type="button"
        onClick={() => {
          const latest = getClientCampaignSnapshot().save;
          commitCampaignSave(
            updateActiveCombat(latest, {
              ...combat,
              status: "party_lost",
            }),
          );
        }}
      >
        Simular derrota
      </button>
      {renderEndOverlay?.({
        combat,
        presenting: false,
        currentDamage: {},
        accumulatedDamage: {},
      })}
    </div>
  ),
}));

import { CampaignClient } from "./CampaignClient";

describe("CampaignClient vertical slice flow", () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetCampaignStore();
    resetCharactersCache();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    window.localStorage.clear();
    resetCampaignStore();
    resetCharactersCache();
  });

  test("renders the campaign cover fallback without battle-only Mimic state", () => {
    render(<CampaignClient />);
    fireEvent.error(screen.getByRole("img", { name: /Capa da campanha/ }));
    expect(screen.getByRole("heading", { name: "O Último Sino de Valdória" })).toBeTruthy();
    expect(screen.queryByText("Emboscada!", { exact: true })).toBeNull();
    expect(screen.queryByRole("img", { name: /Capa da campanha/ })).toBeNull();
  });

  test("walks through hub, prologue skip, chapter 1 intro, reload recovery, victory, and unlocked chapter 2", () => {
    const view = render(<CampaignClient />);

    expect(screen.getByRole("heading", { name: "O Último Sino de Valdória" })).toBeTruthy();
    expect(screen.getByText(/Piloto Local · Hotseat/i)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Capítulo 2 bloqueado" }).hasAttribute("disabled")).toBe(
      true,
    );

    // Iniciar campanha -> Prólogo
    fireEvent.click(screen.getByRole("button", { name: /Iniciar Campanha/i }));
    expect(screen.getByRole("heading", { name: /Prólogo — O 13º Toque/i })).toBeTruthy();

    // Pular prólogo -> Introdução do Capítulo 1
    fireEvent.click(screen.getAllByRole("button", { name: "Pular prólogo" })[0]!);
    expect(screen.getByRole("heading", { name: /Capítulo 1 — A caravana perdida/i })).toBeTruthy();

    // Pular introdução -> Combate
    fireEvent.click(screen.getAllByRole("button", { name: "Pular introdução" })[0]!);
    expect(screen.getByTestId("mock-campaign-arena")).toBeTruthy();
    expect(window.localStorage.getItem(CAMPAIGN_STORAGE_KEY)).toBeTruthy();

    // Simular reload (desmontar e remontar) — deve retomar direto no combate salvo
    view.unmount();
    render(<CampaignClient />);
    expect(screen.getByTestId("mock-campaign-arena")).toBeTruthy();

    // Vitória no combate -> entra automaticamente em exploração com aviso compacto não modal
    fireEvent.click(screen.getByRole("button", { name: "Simular vitória" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("region", { name: /Vitória e exploração pós-combate/i })).toBeTruthy();
    expect(screen.getByText(/Marco registrado/i)).toBeTruthy();
    expect(getClientCampaignSnapshot().save.postCombat?.active).toBe(true);
    expect(getClientCampaignSnapshot().save.postCombat?.lootedInteractableIds).toEqual([]);
    // Detalhes expansíveis permitem consultar narrativa, pista e recompensas sem bloquear o mapa
    fireEvent.click(screen.getByRole("button", { name: "Detalhes" }));
    expect(screen.getByText(/Sobrevivente resgatado na Estrada da Clareira/i)).toBeTruthy();
    expect(screen.getAllByText(/moinho abandonado/i).length).toBeGreaterThanOrEqual(1);
    // Recolher e reabrir mantém recompensa consultável e botão de concluir sempre disponível
    fireEvent.click(screen.getByRole("button", { name: "Recolher aviso de vitória" }));
    expect(screen.getByRole("button", { name: "Ver recompensa" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Ver recompensa" }));

    // Voltar à campanha e retomar mantém exploração pós-combate ativa e aviso consultável
    fireEvent.click(screen.getByRole("button", { name: "Campanha" }));
    fireEvent.click(screen.getByRole("button", { name: /Retomar exploração/i }));
    expect(screen.getByRole("region", { name: /Vitória e exploração pós-combate/i })).toBeTruthy();
    expect(getClientCampaignSnapshot().save.postCombat?.active).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Concluir Capítulo 1" }));
    expect(screen.getByText(/Capítulo 1 concluído/i)).toBeTruthy();
    expect(screen.getByRole("heading", { name: /Capítulo 2: Moinho abandonado/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Jogar Capítulo 2" }).hasAttribute("disabled")).toBe(false);

    // Nova campanha preserva a progressão e não tem replay após vitória.
    expect(screen.queryByRole("button", { name: /Rejogar Capítulo 1/i })).toBeNull();
    expect(getClientCampaignSnapshot().save.settings?.difficulty).toBe("adventurer");
  });

  test("defeat offers restarting from checkpoint without granting rewards", () => {
    render(<CampaignClient />);

    fireEvent.click(screen.getByRole("button", { name: /Iniciar Campanha/i }));
    fireEvent.click(screen.getAllByRole("button", { name: "Pular prólogo" })[0]!);
    fireEvent.click(screen.getAllByRole("button", { name: "Pular introdução" })[0]!);

    fireEvent.click(screen.getByRole("button", { name: "Simular derrota" }));
    expect(screen.getByText(/A matilha tomou a Estrada da Clareira/i)).toBeTruthy();
    expect(screen.getByText(/nenhum benefício ou recompensa foi concedido/i)).toBeTruthy();

    const beforeRestart = getClientCampaignSnapshot().save;
    expect(beforeRestart.claimedRewards).toEqual({});
    expect(beforeRestart.completedChapterIds).toEqual([]);

    fireEvent.click(screen.getByRole("button", { name: "Recomeçar do checkpoint" }));
    const afterRestart = getClientCampaignSnapshot().save;
    expect(afterRestart.phase).toBe("combat");
    expect(afterRestart.activeCombat?.status).toBe("active");
    expect(afterRestart.chapterAttempts["ch01-caravana-perdida"]).toBe(2);
    expect(afterRestart.claimedRewards).toEqual({});
  });
  test("all nine campaign battles pass their own visual preset to the live Arena adapter, even on reload", () => {
    const win=(s:CampaignSaveV1)=>updateActiveCombat(s,{...s.activeCombat!,status:"party_won",combatants:s.activeCombat!.combatants.map(c=>c.team==="monsters"?{...c,hp:0,conditions:["dead"]}:c)});
    const caravan=startChapterCombat(createInitialCampaignSave(),FIRST_CHAPTER_ID);
    let s=finishChapterScreen(win(caravan));
    const ambush=startChapterCombat(advanceJourneyScene(openChapterIntro(s,"ch02-moinho-abandonado")));
    const choice=advanceJourneyScene(advanceJourneyEncounter(win(ambush)));
    const rescue=startChapterCombat(chooseJourneyOption(choice,"accept"));
    const boss=startChapterCombat(chooseJourneyOption(choice,"decline"));
    s=finishChapterScreen(advanceJourneyEncounter(win(boss)));
    const patrol=startChapterCombat(advanceJourneyScene(openChapterIntro(s,"ch03-minas-de-cobre")));
    const ronda=startChapterCombat(chooseJourneyOption(advanceJourneyEncounter(win(patrol)),"force"));
    const guardian=startChapterCombat(advanceJourneyEncounter(win(ronda)));
    s=finishChapterScreen(advanceJourneyEncounter(win(guardian)));
    const skeletons=startChapterCombat(advanceJourneyScene(openChapterIntro(s,"ch04-cripta-sem-descanso")));
    const names=advanceJourneyScene(advanceJourneyEncounter(win(skeletons)));
    const ghouls=startChapterCombat(chooseJourneyOption(names,"leave-names"));
    s=finishChapterScreen(advanceJourneyScene(chooseJourneyOption(advanceJourneyEncounter(win(ghouls)),"twelve")));
    const ch5Camp = startChapterCombat(startCampNightWatch(openChapterIntro(s,"ch05-ponte-dos-exilados")));
    const ch5Choice=advanceJourneyScene(advanceJourneyEncounter(win(ch5Camp)));
    const gallery=startChapterCombat(chooseJourneyOption(ch5Choice,"route-gallery"));
    const blockade=startChapterCombat(chooseJourneyOption(ch5Choice,"route-blockade"));
    const captain=startChapterCombat(chooseJourneyOption(advanceJourneyEncounter(win(blockade)),"prioritize-trail"));
    const presets=["valdoria-caravan","valdoria-ch02-ambush","valdoria-ch02-tome","valdoria-ch02-capataz","valdoria-ch03-patrol","valdoria-ch03-ronda","valdoria-ch03-guardian","valdoria-ch04-skeletons","valdoria-ch04-ghouls","camp-night","valdoria-ch05-gallery","valdoria-ch05-blockade","valdoria-ch05-captain"];
    [caravan,ambush,rescue,boss,patrol,ronda,guardian,skeletons,ghouls,ch5Camp,gallery,blockade,captain].forEach((save,i)=>{
      commitCampaignSave(save);const view=render(<CampaignClient />);
      const arena = screen.getByTestId("mock-campaign-arena");
      expect(arena.getAttribute("data-scene-preset")).toBe(presets[i]);
      expect(arena.getAttribute("data-vision-enabled")).toBe(i >= 9 ? "true" : "false");
      if (i === 10) {
        // Galeria oculta todos os monstros atrás da curva em L e não vaza contagem no banner
        expect(arena.getAttribute("data-visible-monsters")).toBe("0");
        expect(screen.getByText(/Área sob neblina/i)).toBeTruthy();
      }
      const persisted = window.localStorage.getItem(CAMPAIGN_STORAGE_KEY)!;
      view.unmount();resetCampaignStore();window.localStorage.setItem(CAMPAIGN_STORAGE_KEY,persisted);
      const reloaded=render(<CampaignClient />);
      expect(screen.getByTestId("mock-campaign-arena").getAttribute("data-scene-preset")).toBe(presets[i]);
      expect(getClientCampaignSnapshot().save.activeCombat?.map.walls).toEqual(save.activeCombat?.map.walls);
      reloaded.unmount();
    });
  });

  test("mill arrival plays the approved cinematic, preserves old saves and allows offline fallback or skip", () => {
    const initial = startChapterCombat(createInitialCampaignSave(), FIRST_CHAPTER_ID);
    commitCampaignSave(finishChapterScreen(updateActiveCombat(initial, { ...initial.activeCombat!, status: "party_won" })));
    const view = render(<CampaignClient />);
    fireEvent.click(screen.getByRole("button", { name: "Jogar Capítulo 2" }));
    const v = screen.getByLabelText("A trilha do moinho") as HTMLVideoElement;
    expect(v.tagName).toBe("VIDEO");
    expect(v.controls).toBe(true);
    expect(v.autoplay).toBe(false);
    expect(v.getAttribute("poster")).toBe("/campaign/valedoria/ch02-poster.webp");
    expect(v.querySelector("source")?.getAttribute("src")).toBe("/campaign/valedoria/ch02-intro.mp4");
    expect(v.querySelectorAll("track")).toHaveLength(0); // approved subtitles already burned in
    const before = getClientCampaignSnapshot().save;
    fireEvent.ended(v);
    expect(getClientCampaignSnapshot().save).toEqual(before);
    fireEvent.error(v);
    expect(screen.getByRole("status").textContent).toMatch(/vídeo indisponível/i);
    expect(screen.getByText(/Marcas de botas e rastros pequenos/i)).toBeTruthy();
    expect(getClientCampaignSnapshot().save).toEqual(before);
    view.unmount(); render(<CampaignClient />);
    expect(screen.getByLabelText("A trilha do moinho")).toBeTruthy();
    expect(getClientCampaignSnapshot().save).toEqual(before);
    fireEvent.click(screen.getAllByRole("button", { name: "Pular vídeo" })[0]!);
    expect(screen.getByRole("heading", { name: "Emboscada dos goblins" })).toBeTruthy();
    expect(screen.queryByLabelText("A trilha do moinho")).toBeNull();
    expect(getClientCampaignSnapshot().save.claimedRewards).toEqual(before.claimedRewards);
  });

  test.each([
    [6, "Sob as raízes da mata antiga", "forest-approach"],
    [7, "Ecos na garganta de pedra", "gorge-approach"],
    [8, "Aos portões da fortaleza da serra", "tower-approach"],
    [9, "Sob os canais antigos da serra", "aqueduct-approach"],
    [10, "Retorno à cidade sitiada", "city-approach"],
    [11, "Degraus do campanário de bronze", "bell-approach"],
    [12, "A descida aos alicerces de Valdória", "abyss-approach"],
  ] as const)("Chapter %i cinematic uses correct media, preserves state on end/error, and skips safely", (number, title, nextStage) => {
    const chapter = VALDORIA_CHAPTERS.find((entry) => entry.number === number)!;
    const completedChapterIds = VALDORIA_CHAPTERS.filter((entry) => entry.number < number).map((entry) => entry.id);
    const previous = {
      ...createInitialCampaignSave(),
      prologueCompleted: true,
      phase: "chapter_complete" as const,
      activeChapterId: completedChapterIds.at(-1)!,
      completedChapterIds,
    };
    commitCampaignSave(openChapterIntro(previous, chapter.id));
    const view = render(<CampaignClient />);
    const video = screen.getByLabelText(title) as HTMLVideoElement;
    const chapterNumber = String(number).padStart(2, "0");
    expect(video.controls).toBe(true);
    expect(video.autoplay).toBe(false);
    expect(video.getAttribute("poster")).toBe(`/campaign/valedoria/scenes/ch${chapterNumber}-poster.webp`);
    expect(video.querySelector("source")?.getAttribute("src")).toBe(`/campaign/valedoria/ch${chapterNumber}-intro.mp4`);
    const before = getClientCampaignSnapshot().save;
    fireEvent.ended(video);
    fireEvent.error(video);
    expect(screen.getByRole("status").textContent).toMatch(/vídeo indisponível/i);
    expect(getClientCampaignSnapshot().save).toEqual(before);
    view.unmount();
    render(<CampaignClient />);
    fireEvent.click(screen.getAllByRole("button", { name: "Pular vídeo" })[0]!);
    const after = getClientCampaignSnapshot().save;
    expect(after.journeys?.[chapter.id]?.stageId).toBe(nextStage);
    expect(after.claimedRewards).toEqual(before.claimedRewards);
    expect(after.party).toEqual(before.party);
  });

  test.each(["accept", "decline"] as const)("chapter 2 resumes an old save, retries ambush and completes after %s", (route) => {
    const initial = startChapterCombat(createInitialCampaignSave(), FIRST_CHAPTER_ID);
    commitCampaignSave(finishChapterScreen(updateActiveCombat(initial, {
      ...initial.activeCombat!, status: "party_won",
    })));
    let view = render(<CampaignClient />);
    const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
    click("Jogar Capítulo 2");
    expect(screen.getByRole("heading", { name: "A trilha do moinho" })).toBeTruthy();
    click("Continuar história");
    click("Iniciar combate");
    click("Simular derrota");
    click("Recomeçar do checkpoint");
    click("Simular vitória");
    click("Continuar história");
    click("Continuar história");
    expect(screen.getByRole("heading", { name: "O pedido de Mara" })).toBeTruthy();
    click(route === "accept" ? /Aceitar missão: encontrar Tomé/ : /Recusar e seguir ao moinho/);
    const persisted = window.localStorage.getItem(CAMPAIGN_STORAGE_KEY)!;
    view.unmount();
    resetCampaignStore();
    window.localStorage.setItem(CAMPAIGN_STORAGE_KEY, persisted);
    view = render(<CampaignClient />);
    if (route === "accept") {
      expect(screen.getByRole("heading", { name: "Resgate no galpão" })).toBeTruthy();
      click("Iniciar combate");
      click("Simular vitória");
      click("Continuar história");
      expect(screen.getByText("Missão opcional concluída: Tomé resgatado.")).toBeTruthy();
      click("Continuar história");
    } else {
      expect(screen.getByText("Pedido de Mara recusado. A missão principal continua.")).toBeTruthy();
    }
    expect(screen.getByRole("heading", { name: "O Hobgoblin Capataz" })).toBeTruthy();
    click("Iniciar combate");
    click("Simular vitória");
    click("Continuar história");
    click("Concluir Capítulo 2");
    expect(screen.getByText("Capítulo 2 concluído")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Jogar Capítulo 3" }).hasAttribute("disabled")).toBe(false);
    expect(getClientCampaignSnapshot().save.completedChapterIds).toEqual([FIRST_CHAPTER_ID, "ch02-moinho-abandonado"]);
    click("Jogar Capítulo 3");
    expect(screen.getByRole("heading",{name:"A entrada das Minas de Cobre"})).toBeTruthy();
    click("Continuar história");
    click("Iniciar combate");
    click("Simular vitória");
    click("Continuar história");
    expect(screen.getByRole("heading",{name:"A trégua na galeria"})).toBeTruthy();
    click(route==="accept"? /Mostrar o livro e prometer libertar os mineiros/ : /Forçar a passagem/);
    const prior=window.localStorage.getItem(CAMPAIGN_STORAGE_KEY)!;
    view.unmount();
    resetCampaignStore();
    window.localStorage.setItem(CAMPAIGN_STORAGE_KEY,prior);
    view=render(<CampaignClient />);
    if(route==="accept"){
      expect(screen.getByText("Trégua negociada. Passagem segura, sem recompensa de combate.")).toBeTruthy();
      click("Continuar história");
    }else{
      expect(screen.getByRole("heading",{name:"A ronda do contramestre"})).toBeTruthy();
      click("Iniciar combate");
      click("Simular derrota");
      click("Recomeçar do checkpoint");
      click("Simular vitória");
      click("Continuar história");
    }
    expect(screen.getByRole("heading",{name:"O Guardião Kobold"})).toBeTruthy();
    click("Iniciar combate");
    click("Simular vitória");
    click("Continuar história");
    click("Concluir Capítulo 3");
    expect(screen.getByText("Capítulo 3 concluído")).toBeTruthy();
    expect(screen.getByRole("button",{name:"Jogar Capítulo 4"}).hasAttribute("disabled")).toBe(false);
    expect(getClientCampaignSnapshot().save.completedChapterIds).toEqual([FIRST_CHAPTER_ID,"ch02-moinho-abandonado","ch03-minas-de-cobre"]);
  });

  test("configures level 10 nightmare and locks choices, with the same plan after retry",()=>{
    render(<CampaignClient />);
    fireEvent.change(screen.getByLabelText("Nível inicial"),{target:{value:"10"}});
    fireEvent.click(screen.getByRole("button",{name:/Pesadelo/}));
    expect(getClientCampaignSnapshot().save.party.every(h=>h.level===10)).toBe(true);
    fireEvent.click(screen.getByRole("button",{name:/Iniciar Campanha/i}));
    fireEvent.click(screen.getAllByRole("button",{name:"Pular prólogo"})[0]!);
    fireEvent.click(screen.getAllByRole("button",{name:"Pular introdução"})[0]!);
    const active = getClientCampaignSnapshot().save;
    expect(active.settings?.difficulty).toBe("nightmare");
    expect(active.checkpoint?.plan?.adaptive?.difficulty).toBe("nightmare");
    expect(active.activeCombat!.combatants.some(c=>c.team==="monsters"&&c.cr>3)).toBe(true);
    fireEvent.click(screen.getByRole("button",{name:"Simular derrota"}));
    fireEvent.click(screen.getByRole("button",{name:"Recomeçar do checkpoint"}));
    expect(getClientCampaignSnapshot().save.checkpoint?.plan).toEqual(active.checkpoint?.plan);
    fireEvent.click(screen.getByRole("button",{name:/Campanha/}));
    expect(screen.getByLabelText("Nível inicial").hasAttribute("disabled")).toBe(true);
    expect(screen.getByRole("button",{name:/Pesadelo/}).hasAttribute("disabled")).toBe(true);
  });

  test("lets the player choose their own saved account characters and keeps originals isolated", async () => {
    const lyra: CharacterBuild = {
      ...generateCharacter({ level: 3, classId: "ranger", seed: 901 }),
      id: "pc_lyra",
      name: "Lyra Ventoforte",
    };
    const vesper: CharacterBuild = {
      ...generateCharacter({ level: 2, classId: "wizard", seed: 902 }),
      id: "pc_vesper",
      name: "Vesper Arcano",
    };
    const originalLyra = structuredClone(lyra);
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      if (String(input) === "/api/characters") {
        return new Response(
          JSON.stringify({ characters: [lyra, vesper], authenticated: true }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      throw new Error(`Unexpected fetch: ${String(input)}`);
    });

    render(<CampaignClient />);
    expect(await screen.findByText("Lyra Ventoforte")).toBeTruthy();
    expect(screen.getByText("Vesper Arcano")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Usar só meus personagens" }));
    const party = getClientCampaignSnapshot().save.party;
    expect(party.map((h) => h.id)).toEqual(["valdoria-copy-pc_lyra", "valdoria-copy-pc_vesper"]);
    expect(party.map((h) => h.level)).toEqual([3, 2]);
    expect(lyra).toEqual(originalLyra);

    // Changing starting level for generated heroes preserves copied hero levels.
    fireEvent.change(screen.getByLabelText("Nível inicial"), { target: { value: "8" } });
    expect(getClientCampaignSnapshot().save.party.map((h) => h.level)).toEqual([3, 2]);

    // Can toggle individual saved hero out while >= 1 hero remains.
    fireEvent.click(screen.getByLabelText(/Vesper Arcano/i));
    expect(getClientCampaignSnapshot().save.party.map((h) => h.id)).toEqual([
      "valdoria-copy-pc_lyra",
    ]);
  });

  test("creates a hero inline in the CharacterWizard, saves to account, and adds it to the campaign party", async () => {
    const stored: CharacterBuild[] = [];
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      if (String(input) === "/api/characters" && (!init?.method || init.method === "GET")) {
        return new Response(
          JSON.stringify({ characters: stored, authenticated: true }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (String(input) === "/api/characters" && init?.method === "POST") {
        const body = JSON.parse(String(init.body)) as CharacterBuild;
        stored.push(body);
        return new Response(
          JSON.stringify({ character: body }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      throw new Error(`Unexpected fetch: ${String(input)}`);
    });

    render(<CampaignClient />);
    await waitFor(() => expect(fetchSpy).toHaveBeenCalledWith("/api/characters", { cache: "no-store" }));

    fireEvent.click(screen.getByRole("button", { name: "+ Criar herói no wizard" }));
    expect(screen.getByRole("heading", { name: "Raça e classe" })).toBeTruthy();

    // Passo 1: Nome na barra do estúdio + Raça e classe (Humano Guerreiro padrão)
    fireEvent.change(screen.getByPlaceholderText("Ex.: Lyra Ventoforte"), {
      target: { value: "Kaelen da Vigília" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));

    // Passo 2: Fé e tendência
    expect(screen.getByRole("heading", { name: "Fé e tendência" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));

    // Passo 3: Atributos
    fireEvent.click(screen.getByRole("button", { name: /Distribuir pontos automaticamente/i }));
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));

    // Passo 4: Perícias e talentos (Humano Guerreiro Nv 1 precisa de 3 talentos; Vitalidade já vem marcado)
    fireEvent.click(screen.getByRole("button", { name: /^Esquiva/i }));
    fireEvent.click(screen.getByRole("button", { name: /^Iniciativa Aprimorada/i }));
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));

    // Passo 5: Equipamento
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));

    // Passo 6: Retrato e físico
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));

    // Passo 7: Revisão -> Salvar e adicionar à campanha
    fireEvent.click(screen.getByRole("button", { name: "Salvar e adicionar à campanha" }));

    expect(
      await screen.findByText(/Kaelen da Vigília foi salvo em Meus personagens e adicionado ao grupo/i),
    ).toBeTruthy();
    expect(stored).toHaveLength(1);
    expect(stored[0]!.name).toBe("Kaelen da Vigília");
    expect(getClientCampaignSnapshot().save.party.some((h) => h.name === "Kaelen da Vigília")).toBe(
      true,
    );
  });

  test("creates a local hero inline in the CharacterWizard when playing without an account", async () => {
    const postSpy = vi.fn();
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      if (String(input) === "/api/characters" && (!init?.method || init.method === "GET")) {
        return new Response(
          JSON.stringify({ characters: [], authenticated: false }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      postSpy(input, init);
      return new Response(JSON.stringify({ error: "Não autenticado" }), { status: 401 });
    });

    render(<CampaignClient />);
    expect(await screen.findByText(/entre na sua conta/i)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "+ Criar herói no wizard" }));
    fireEvent.change(screen.getByPlaceholderText("Ex.: Lyra Ventoforte"), {
      target: { value: "Doran Solitário" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    fireEvent.click(screen.getByRole("button", { name: /Distribuir pontos automaticamente/i }));
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    fireEvent.click(screen.getByRole("button", { name: /^Esquiva/i }));
    fireEvent.click(screen.getByRole("button", { name: /^Iniciativa Aprimorada/i }));
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    fireEvent.click(screen.getByRole("button", { name: "Salvar e adicionar à campanha" }));

    expect(
      await screen.findByText(/Doran Solitário foi criado e adicionado ao grupo desta partida local/i),
    ).toBeTruthy();
    expect(postSpy).not.toHaveBeenCalled();
    expect(getClientCampaignSnapshot().save.party.some((h) => h.name === "Doran Solitário")).toBe(
      true,
    );
    expect(screen.getByText("Nesta partida")).toBeTruthy();
  });

  test("renders Brena's Flow torch video and guidance banner on Chapter 5 bridge-gallery encounter", () => {
    const ch1to4 = [
      FIRST_CHAPTER_ID,
      "ch02-moinho-abandonado",
      "ch03-minas-de-cobre",
      "ch04-cripta-sem-descanso",
    ];
    const ch4Done = {
      ...createInitialCampaignSave(),
      prologueCompleted: true,
      phase: "chapter_complete" as const,
      activeChapterId: "ch04-cripta-sem-descanso",
      completedChapterIds: ch1to4,
      claimedRewards: Object.fromEntries(
        ch1to4.map((id) => [
          id,
          { chapterId: id, grantedAt: "2026-12-24T00:00:00.000Z", storyXpEach: 0, milestoneTitle: id, clueItems: [] },
        ]),
      ),
    };
    const ch5Start = openChapterIntro(ch4Done, "ch05-ponte-dos-exilados");
    const ch5AtBridge: CampaignSaveV1 = {
      ...ch5Start,
      activeCamp: null,
      journeys: {
        ...ch5Start.journeys,
        "ch05-ponte-dos-exilados": {
          ...ch5Start.journeys!["ch05-ponte-dos-exilados"]!,
          stageId: "bridge-arrival",
          completedStageIds: ["bridge-camp"],
        },
      },
    };
    const ch5Choice = advanceJourneyScene(ch5AtBridge);
    const galleryScene = chooseJourneyOption(ch5Choice, "route-gallery");
    commitCampaignSave(galleryScene);

    render(<CampaignClient />);

    const video = document.querySelector("video");
    expect(video).toBeTruthy();
    expect(video?.getAttribute("poster")).toBe("/campaign/valedoria/scenes/ch05-brena-torch-poster.webp");
    expect(video?.querySelector("source")?.getAttribute("src")).toBe("/campaign/valedoria/ch05-brena-torch.mp4");
    expect(screen.getByText(/Tocha de Brena recebida/i)).toBeTruthy();
    expect(screen.getByText(/Acender Tocha/i)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Iniciar combate" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Ocultar vídeo" }));
    expect(document.querySelector("video")).toBeNull();
    expect(screen.getByRole("button", { name: "Mostrar vídeo" })).toBeTruthy();
    // A party that already had light did not receive Brena's loan.
    const chapterId = "ch05-ponte-dos-exilados";
    const journey = galleryScene.journeys![chapterId]!;
    const withoutLoan = {
      ...galleryScene,
      journeys: {
        ...galleryScene.journeys,
        [chapterId]: { ...journey, events: journey.events.filter((event) => event !== "bridge-brena-torch-lent") },
      },
    };
    cleanup();
    commitCampaignSave(withoutLoan);
    render(<CampaignClient />);
    expect(document.querySelector("video")).toBeNull();
    expect(screen.queryByText(/Tocha de Brena recebida/i)).toBeNull();
    expect(screen.getByRole("button", { name: "Iniciar combate" })).toBeTruthy();

  });

  test("Fatia 0 fallback: encounter without legitimate exploration spec (valdoria-ch05-camp) shows compact non-modal victory without auto-explore", () => {
    const ch1to4 = [
      FIRST_CHAPTER_ID,
      "ch02-moinho-abandonado",
      "ch03-minas-de-cobre",
      "ch04-cripta-sem-descanso",
    ];
    const ch4Done: CampaignSaveV1 = {
      ...createInitialCampaignSave(),
      prologueCompleted: true,
      phase: "chapter_complete",
      activeChapterId: "ch04-cripta-sem-descanso",
      completedChapterIds: ch1to4,
      claimedRewards: Object.fromEntries(
        ch1to4.map((id) => [
          id,
          { chapterId: id, grantedAt: "2026-12-26T00:00:00.000Z", storyXpEach: 0, milestoneTitle: id, clueItems: [] },
        ]),
      ),
    };
    const campCombat = startChapterCombat(
      startCampNightWatch(openChapterIntro(ch4Done, "ch05-ponte-dos-exilados")),
    );
    commitCampaignSave(campCombat);

    render(<CampaignClient />);
    fireEvent.click(screen.getByRole("button", { name: "Simular vitória" }));

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("region", { name: /Resumo da vitória/i })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Explorar a masmorra" })).toBeNull();
    expect(getClientCampaignSnapshot().save.postCombat ?? null).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Continuar história" }));
    expect(screen.getByRole("heading", { name: "Chegada ao anoitecer" })).toBeTruthy();
  });

  test("Cap. 5 Strongbox Mimic UI: spoiler-free before click, reveals title/ambush on interact, dedicated defeat/retry, and Mimic victory resumes exploration", () => {
    const ch1to4 = [
      FIRST_CHAPTER_ID,
      "ch02-moinho-abandonado",
      "ch03-minas-de-cobre",
      "ch04-cripta-sem-descanso",
    ];
    const ch4Done: CampaignSaveV1 = {
      ...createInitialCampaignSave(),
      prologueCompleted: true,
      phase: "chapter_complete",
      activeChapterId: "ch04-cripta-sem-descanso",
      completedChapterIds: ch1to4,
      claimedRewards: Object.fromEntries(
        ch1to4.map((id) => [
          id,
          { chapterId: id, grantedAt: "2026-12-26T00:00:00.000Z", storyXpEach: 0, milestoneTitle: id, clueItems: [] },
        ]),
      ),
    };
    const win = (s: CampaignSaveV1) =>
      updateActiveCombat(s, {
        ...s.activeCombat!,
        status: "party_won",
        combatants: s.activeCombat!.combatants.map((c) =>
          c.team === "monsters" ? { ...c, hp: -10, conditions: ["dead"] } : c,
        ),
      });
    let s = openChapterIntro(ch4Done, "ch05-ponte-dos-exilados");
    s = advanceJourneyEncounter(win(startChapterCombat(startCampNightWatch(s))));
    s = chooseJourneyOption(advanceJourneyScene(s), "route-blockade");
    s = chooseJourneyOption(advanceJourneyEncounter(win(startChapterCombat(s))), "prioritize-trail");
    s = win(startChapterCombat(s));
    s = moveHeroInPostCombat(s, s.party[0]!.id, { x: 13, y: 5 });
    commitCampaignSave(s);

    render(<CampaignClient />);
    const arena = screen.getByTestId("mock-campaign-arena");
    // Antes de clicar: nenhum spoiler de Mímico; título ainda é Arquivo do capitão e o marcador tem o mesmo nome dos outros baús
    expect(arena.getAttribute("data-title")).toBe("Arquivo do capitão");
    expect(arena.textContent).not.toMatch(/m[ií]mico/i);
    expect(screen.getByRole("button", { name: "Marker: Baú de recompensa" })).toBeTruthy();

    // Clicar no marcador adjacente dispara o Mímico: título revelado, marcador some, banner de emboscada aparece
    fireEvent.click(screen.getByRole("button", { name: "Marker: Baú de recompensa" }));
    expect(screen.getByTestId("mock-campaign-arena").getAttribute("data-title")).toBe(
      "Mímico do Cofre do Pedágio",
    );
    expect(screen.getByTestId("mock-campaign-arena").getAttribute("data-post-combat-active")).toBe(
      "false",
    );
    expect(screen.queryByRole("button", { name: "Marker: Baú de recompensa" })).toBeNull();
    expect(screen.getByText(/Emboscada!/i)).toBeTruthy();

    // Derrota diante do Mímico mostra CTA exclusivo de retry do Mímico
    fireEvent.click(screen.getByRole("button", { name: "Simular derrota" }));
    expect(screen.getByRole("heading", { name: "Derrota diante do Mímico" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente (Mímico)" }));
    expect(screen.getByTestId("mock-campaign-arena").getAttribute("data-title")).toBe(
      "Mímico do Cofre do Pedágio",
    );

    // Vitória sobre o Mímico retoma exploração com resumo compacto do tesouro (+75 po)
    fireEvent.click(screen.getByRole("button", { name: "Simular vitória" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText(/Mímico derrotado · Exploração livre/i)).toBeTruthy();
    expect(screen.getByText(/\+75 po/)).toBeTruthy();
    expect(screen.getByTestId("mock-campaign-arena").getAttribute("data-post-combat-active")).toBe(
      "true",
    );
  });
});
