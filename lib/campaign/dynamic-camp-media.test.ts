import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { CHAPTER06_DECISION_MEDIA } from "@/lib/campaign/ch06";
import {
  confirmDynamicCampNight,
  openDynamicCamp,
  updateDynamicCampPlan,
} from "@/lib/campaign/dynamic-camp";
import {
  CAMP_BIOME_NARRATIVE_IMAGE,
  CAMP_NARRATIVE_MEDIA,
  CHAPTER_CAMP_CONTEXTS,
  DYNAMIC_CAMP_EVENTS,
  getDynamicCampEventById,
  isLegacyCampMapImageUrl,
  QUIET_NIGHT_EVENT,
  resolveDynamicCampSceneImageUrl,
  type CampBiomeId,
} from "@/lib/campaign/dynamic-camp-catalog";
import {
  createInitialCampaignSave,
  openChapterIntro,
  parseCampaignSave,
} from "@/lib/campaign/storage";
import type { CampaignSaveV1 } from "@/lib/campaign/types";
import { VALDORIA_CHAPTERS } from "@/lib/campaign/valdoria";
import { generateCharacter } from "@/lib/game/generate-character";
import {
  initialSave,
  projectCoopStateForPlayer,
  restore,
  snapshot,
  transition,
} from "@/lib/server/campaign/rules";

const T0 = "2026-12-27T18:00:00.000Z";
const T1 = "2026-12-27T21:00:00.000Z";

function readWebpDimensions(filePath: string): { width: number; height: number } {
  const buf = readFileSync(filePath);
  expect(buf.subarray(0, 4).toString("ascii")).toBe("RIFF");
  expect(buf.subarray(8, 12).toString("ascii")).toBe("WEBP");
  const chunk = buf.subarray(12, 16).toString("ascii");
  if (chunk === "VP8 ") {
    const width = buf.readUInt16LE(26) & 0x3fff;
    const height = buf.readUInt16LE(28) & 0x3fff;
    return { width, height };
  }
  if (chunk === "VP8L") {
    const bits = buf.readUInt32LE(21);
    return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
  }
  if (chunk === "VP8X") {
    const width = 1 + buf.readUIntLE(24, 3);
    const height = 1 + buf.readUIntLE(27, 3);
    return { width, height };
  }
  throw new Error(`Unsupported WebP chunk ${chunk} in ${filePath}`);
}

function makeParty() {
  const gunther = {
    ...generateCharacter({ level: 6, classId: "fighter", seed: 601 }),
    id: "hero-gunther",
    ownerId: "u1",
    name: "Gunther",
  };
  const ramza = {
    ...generateCharacter({ level: 6, classId: "cleric", seed: 602 }),
    id: "hero-ramza",
    ownerId: "u2",
    name: "Ramza",
  };
  return { gunther, ramza };
}

describe("Hotfix visual de acampamentos Valdória — catálogo, assets WebP e resolver legado", () => {
  test("todas as 7 ilustrações dedicadas existem em public/, são WebP 16:9 (960–1280px) e 150–350KB", () => {
    const dedicatedAssets = [
      CAMP_NARRATIVE_MEDIA.forest,
      CAMP_NARRATIVE_MEDIA.ruins,
      CAMP_NARRATIVE_MEDIA.cavern,
      CAMP_NARRATIVE_MEDIA.river,
      CAMP_NARRATIVE_MEDIA.gorge,
      CAMP_NARRATIVE_MEDIA.cityAbyss,
      CAMP_NARRATIVE_MEDIA.storm,
    ];

    for (const url of dedicatedAssets) {
      expect(url).toMatch(/^\/campaign\/valedoria\/scenes\/camp-[a-z-]+\.webp$/);
      expect(isLegacyCampMapImageUrl(url)).toBe(false);
      const diskPath = path.join(process.cwd(), "public", url.replace(/^\//, ""));
      expect(existsSync(diskPath)).toBe(true);
      const sizeBytes = statSync(diskPath).size;
      expect(sizeBytes).toBeGreaterThanOrEqual(150 * 1024);
      expect(sizeBytes).toBeLessThanOrEqual(350 * 1024);

      const { width, height } = readWebpDimensions(diskPath);
      expect(width).toBeGreaterThanOrEqual(960);
      expect(width).toBeLessThanOrEqual(1280);
      expect(Math.abs(width / height - 16 / 9)).toBeLessThan(0.02);
    }
  });

  test("todos os 12 capítulos, opções de recuo, noite tranquila e 12 eventos usam arte narrativa real (zero /maps/ ou /ground/) preservando map.background 3D", () => {
    expect(Object.keys(CHAPTER_CAMP_CONTEXTS)).toHaveLength(12);
    expect(VALDORIA_CHAPTERS).toHaveLength(12);

    for (const ch of VALDORIA_CHAPTERS) {
      const ctx = CHAPTER_CAMP_CONTEXTS[ch.id];
      expect(ctx, `contexto ausente para ${ch.id}`).toBeDefined();
      expect(ctx!.sceneImageUrl).not.toMatch(/^\/maps\//);
      expect(ctx!.sceneImageUrl).not.toMatch(/\/ground\//);
      expect(isLegacyCampMapImageUrl(ctx!.sceneImageUrl)).toBe(false);
      expect(
        existsSync(path.join(process.cwd(), "public", ctx!.sceneImageUrl.replace(/^\//, ""))),
      ).toBe(true);

      if (ctx!.retreatOption) {
        expect(ctx!.retreatOption.sceneImageUrl).not.toMatch(/^\/maps\//);
        expect(ctx!.retreatOption.sceneImageUrl).not.toMatch(/\/ground\//);
        expect(isLegacyCampMapImageUrl(ctx!.retreatOption.sceneImageUrl)).toBe(false);
        expect(
          existsSync(
            path.join(
              process.cwd(),
              "public",
              ctx!.retreatOption.sceneImageUrl.replace(/^\//, ""),
            ),
          ),
        ).toBe(true);
      }
    }

    // Prioridade Cap. 6: floresta cinematográfica no acampamento + abrigo de Nilo no recuo
    const ch06 = CHAPTER_CAMP_CONTEXTS["ch06-floresta-esquecida"]!;
    expect(ch06.sceneImageUrl).toBe(CAMP_NARRATIVE_MEDIA.forest);
    expect(ch06.retreatOption?.sceneImageUrl).toBe(CHAPTER06_DECISION_MEDIA.routeNiloShelter);

    // Noite tranquila e 12 eventos: banners narrativos reais, sem mexer nos mapas 3D `/maps/*.jpg`
    expect(QUIET_NIGHT_EVENT.sceneImageUrl).toBe(CAMP_NARRATIVE_MEDIA.forest);
    expect(DYNAMIC_CAMP_EVENTS).toHaveLength(12);
    for (const ev of DYNAMIC_CAMP_EVENTS) {
      expect(ev.sceneImageUrl).not.toMatch(/^\/maps\//);
      expect(ev.sceneImageUrl).not.toMatch(/\/ground\//);
      expect(isLegacyCampMapImageUrl(ev.sceneImageUrl)).toBe(false);
      expect(
        existsSync(path.join(process.cwd(), "public", ev.sceneImageUrl.replace(/^\//, ""))),
      ).toBe(true);

      if (ev.combatEncounter) {
        expect(ev.combatEncounter.map.background).toMatch(/^\/maps\/.+\.jpg$/);
        expect(
          existsSync(
            path.join(
              process.cwd(),
              "public",
              ev.combatEncounter.map.background.replace(/^\//, ""),
            ),
          ),
        ).toBe(true);
      }
    }

    // Todos os 12 biomas mapeados para arte existente
    const allBiomes = Object.keys(CAMP_BIOME_NARRATIVE_IMAGE) as CampBiomeId[];
    expect(allBiomes).toHaveLength(12);
    for (const biome of allBiomes) {
      const url = CAMP_BIOME_NARRATIVE_IMAGE[biome];
      expect(isLegacyCampMapImageUrl(url)).toBe(false);
      expect(existsSync(path.join(process.cwd(), "public", url.replace(/^\//, "")))).toBe(true);
    }
  });

  test("saves legados Solo/Co-op após F5 com sceneImageUrl /maps/* resolvem arte narrativa para todos os 12 capítulos sem alterar o save real", () => {
    const { gunther, ramza } = makeParty();
    const legacyMaps = [
      "/maps/clareira.jpg",
      "/maps/ruinas.jpg",
      "/maps/masmorra.jpg",
      "/maps/neve.jpg",
      "/maps/pantano.jpg",
    ];

    for (const [idx, ch] of VALDORIA_CHAPTERS.entries()) {
      const ctx = CHAPTER_CAMP_CONTEXTS[ch.id]!;
      const legacyUrl = legacyMaps[idx % legacyMaps.length]!;
      const base: CampaignSaveV1 = {
        ...createInitialCampaignSave([gunther, ramza], T0),
        activeChapterId: ch.id,
        phase: "chapter_intro",
      };
      const opened = openDynamicCamp(base, T0);
      // Simula save legado salvo no navegador antes do hotfix
      const legacySave: CampaignSaveV1 = {
        ...opened,
        dynamicCamp: {
          ...opened.dynamicCamp!,
          sceneImageUrl: legacyUrl,
        },
      };
      const persistedJson = JSON.stringify(legacySave);
      const reloaded = parseCampaignSave(persistedJson).save;
      expect(reloaded.dynamicCamp?.sceneImageUrl).toBe(legacyUrl);

      const resolved = resolveDynamicCampSceneImageUrl(reloaded.dynamicCamp!);
      expect(resolved).toBe(ctx.sceneImageUrl);
      expect(resolved).not.toMatch(/^\/maps\//);
      // Não muta o save real
      expect(reloaded.dynamicCamp?.sceneImageUrl).toBe(legacyUrl);
    }

    // Co-op: snapshot/restore + projectCoopStateForPlayer com save legado no Cap. 6
    const ch1to5 = [
      "ch01-caravana-perdida",
      "ch02-moinho-abandonado",
      "ch03-minas-de-cobre",
      "ch04-cripta-sem-descanso",
      "ch05-ponte-dos-exilados",
    ];
    let coop: CampaignSaveV1 = {
      ...initialSave(
        gunther,
        { version: 1, difficulty: "adventurer", startingLevel: 6 },
        T0,
        { allowAnyLevel: true },
      ),
      party: [gunther, ramza],
      completedChapterIds: ch1to5,
      claimedRewards: Object.fromEntries(
        ch1to5.map((id) => [
          id,
          { chapterId: id, grantedAt: T0, storyXpEach: 0, milestoneTitle: id, clueItems: [] },
        ]),
      ),
    };
    coop = openChapterIntro(coop, "ch06-floresta-esquecida", T0);
    coop = transition(coop, "u1", true, { type: "dcamp-open" }, T0);
    const legacyCoop: CampaignSaveV1 = {
      ...coop,
      dynamicCamp: {
        ...coop.dynamicCamp!,
        sceneImageUrl: "/maps/clareira.jpg",
      },
    };
    const restoredCoop = restore(
      JSON.parse(JSON.stringify(snapshot(legacyCoop))),
      legacyCoop.revision,
      [
        { userId: "u1", classId: "fighter", hero: gunther },
        { userId: "u2", classId: "cleric", hero: ramza },
      ],
    );
    const projected = projectCoopStateForPlayer(restoredCoop, "u2");
    expect(projected.progress.dynamicCamp?.sceneImageUrl).toBe("/maps/clareira.jpg");
    expect(resolveDynamicCampSceneImageUrl(projected.progress.dynamicCamp!)).toBe(
      CAMP_NARRATIVE_MEDIA.forest,
    );
    expect(projected.progress.dynamicCamp?.sceneImageUrl).toBe("/maps/clareira.jpg");
  });

  test("recuo (novo ou legado após F5) usa routeNiloShelter no Cap. 6 e arte narrativa no Cap. 2; eventos só revelam arte após sorteio sem spoiler", () => {
    const { gunther, ramza } = makeParty();
    const ch06Base: CampaignSaveV1 = {
      ...createInitialCampaignSave([gunther, ramza], T0),
      activeChapterId: "ch06-floresta-esquecida",
      phase: "chapter_intro",
    };

    // 1) Novo acampamento no Cap. 6 + tentativa indevida de evento durante `planning` -> sem spoiler!
    const ch06Camp = openDynamicCamp(ch06Base, T0);
    const stormSpec = getDynamicCampEventById("camp-storm")!;
    expect(
      resolveDynamicCampSceneImageUrl(
        {
          ...ch06Camp.dynamicCamp!,
          // Mesmo se secretDraw ou revealedEvent vierem preenchidos antes da fase sair de planning
          revealedEventId: "camp-storm",
        },
        stormSpec,
      ),
    ).toBe(CAMP_NARRATIVE_MEDIA.forest);

    // 2) Recuo no Cap. 6 -> routeNiloShelter
    const retreatedCh06 = updateDynamicCampPlan(ch06Camp, { retreatedToSafety: true }, T0);
    expect(retreatedCh06.dynamicCamp?.sceneImageUrl).toBe(
      CHAPTER06_DECISION_MEDIA.routeNiloShelter,
    );
    expect(resolveDynamicCampSceneImageUrl(retreatedCh06.dynamicCamp!)).toBe(
      CHAPTER06_DECISION_MEDIA.routeNiloShelter,
    );

    // 3) Save legado já recuado no Cap. 6 (tinha ch06-poster.webp) -> resolve para routeNiloShelter sem mutar
    const legacyRetreatedCh06 = {
      ...retreatedCh06.dynamicCamp!,
      sceneImageUrl: "/campaign/valedoria/scenes/ch06-poster.webp",
    };
    expect(resolveDynamicCampSceneImageUrl(legacyRetreatedCh06)).toBe(
      CHAPTER06_DECISION_MEDIA.routeNiloShelter,
    );
    expect(legacyRetreatedCh06.sceneImageUrl).toBe("/campaign/valedoria/scenes/ch06-poster.webp");

    // 4) Save legado já recuado no Cap. 2 (tinha /maps/clareira.jpg) -> resolve para camp-forest.webp
    const ch02Camp = openDynamicCamp(
      { ...ch06Base, activeChapterId: "ch02-moinho-abandonado" },
      T0,
    );
    const retreatedCh02 = updateDynamicCampPlan(ch02Camp, { retreatedToSafety: true }, T0);
    expect(retreatedCh02.dynamicCamp?.sceneImageUrl).toBe(CAMP_NARRATIVE_MEDIA.forest);
    expect(
      resolveDynamicCampSceneImageUrl({
        ...retreatedCh02.dynamicCamp!,
        sceneImageUrl: "/maps/clareira.jpg",
      }),
    ).toBe(CAMP_NARRATIVE_MEDIA.forest);

    // 5) Após revelação de tempestade -> muda para arte narrativa de tempestade
    const stormRevealed = confirmDynamicCampNight(ch06Camp, T1, {
      forcedEventId: "camp-storm",
    });
    expect(resolveDynamicCampSceneImageUrl(stormRevealed.dynamicCamp!, stormSpec)).toBe(
      CAMP_NARRATIVE_MEDIA.storm,
    );

    // 6) Noite tranquila preserva a arte do abrigo/bioma atual (ex.: Nilo no Cap. 6 e Garganta no Cap. 7)
    const quietAtNilo = confirmDynamicCampNight(retreatedCh06, T1, {
      forcedEventId: QUIET_NIGHT_EVENT.id,
    });
    expect(resolveDynamicCampSceneImageUrl(quietAtNilo.dynamicCamp!, QUIET_NIGHT_EVENT)).toBe(
      CHAPTER06_DECISION_MEDIA.routeNiloShelter,
    );

    const ch07Camp = openDynamicCamp(
      { ...ch06Base, activeChapterId: "ch07-desfiladeiro" },
      T0,
    );
    const quietCh07 = confirmDynamicCampNight(ch07Camp, T1, {
      forcedEventId: QUIET_NIGHT_EVENT.id,
    });
    expect(
      resolveDynamicCampSceneImageUrl(
        { ...quietCh07.dynamicCamp!, sceneImageUrl: "/maps/neve.jpg" },
        QUIET_NIGHT_EVENT,
      ),
    ).toBe(CAMP_NARRATIVE_MEDIA.gorge);

    // 7) Aliases legados de IDs (ch07-garganta-de-pedra / ch11-campanario-de-valdoria) e capítulo desconhecido
    expect(
      resolveDynamicCampSceneImageUrl({
        chapterId: "ch07-garganta-de-pedra",
        biome: "mountain-gorge",
        phase: "planning",
        sceneImageUrl: "/maps/neve.jpg",
      }),
    ).toBe(CAMP_NARRATIVE_MEDIA.gorge);
    expect(
      resolveDynamicCampSceneImageUrl({
        chapterId: "ch11-campanario-de-valdoria",
        biome: "bell-tower",
        phase: "planning",
        sceneImageUrl: "/maps/ruinas.jpg",
      }),
    ).toBe(CAMP_NARRATIVE_MEDIA.cityAbyss);
    expect(
      resolveDynamicCampSceneImageUrl({
        chapterId: "ch99-desconhecido",
        biome: "aqueduct-river",
        phase: "planning",
        sceneImageUrl: "/maps/pantano.jpg",
      }),
    ).toBe(CAMP_NARRATIVE_MEDIA.river);
  });
});
