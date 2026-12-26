import { describe, expect, test } from "vitest";
import { validateBuild } from "@/lib/game/build-character";
import { MAX_STAGE } from "@/lib/game/progression";
import { buildPilotRoster, cloneCharacterForCampaign, defaultPilotParty } from "./party";
import {
  CAMPAIGN_VALDORIA,
  FIRST_CHAPTER_ID,
  VALDORIA_MEDIA,
  getCampaignChapter,
  getNextChapter,
  isChapterPlayable,
  canAccessChapter,
} from "./valdoria";

describe("CAMPAIGN_VALDORIA declarative model", () => {
  test("preserves arena MAX_STAGE = 8 untouched", () => {
    expect(MAX_STAGE).toBe(8);
  });

  test("declares exact public media contract paths", () => {
    expect(VALDORIA_MEDIA.cover).toBe("/campaign/valedoria/cover.webp");
    expect(VALDORIA_MEDIA.chapter01Poster).toBe("/campaign/valedoria/ch01-poster.webp");
    expect(VALDORIA_MEDIA.prologueVideo).toBe("/campaign/valedoria/prologue.mp4");
    expect(VALDORIA_MEDIA.chapter01IntroVideo).toBe("/campaign/valedoria/ch01-intro.mp4");
    expect(CAMPAIGN_VALDORIA.coverUrl).toBe("/campaign/valedoria/cover.webp");
    expect(CAMPAIGN_VALDORIA.prologue.videoUrl).toBe("/campaign/valedoria/prologue.mp4");
    const ch1 = getCampaignChapter(FIRST_CHAPTER_ID)!;
    expect(ch1.posterUrl).toBe("/campaign/valedoria/ch01-poster.webp");
    expect(ch1.introScene?.videoUrl).toBe("/campaign/valedoria/ch01-intro.mp4");
  });

  test("declares all 12 chapters with chapters 2 through 4 unlock in sequence", () => {
    expect(CAMPAIGN_VALDORIA.title).toBe("O Último Sino de Valdória");
    expect(CAMPAIGN_VALDORIA.chapters).toHaveLength(12);
    expect(CAMPAIGN_VALDORIA.chapters.map((c) => c.title)).toEqual([
      "A caravana perdida",
      "Moinho abandonado",
      "Minas de cobre",
      "Cripta sem descanso",
      "Ponte dos exilados",
      "Floresta esquecida",
      "Desfiladeiro",
      "Torre de Racha-Pedra",
      "Passagem inundada",
      "Cidade sitiada",
      "Último sineiro",
      "Coração do abismo",
    ]);

    const [ch1, ch2, ch3, ch4, ch5, ch6, ch7, ch8, ch9, ch10, ch11, ch12] = CAMPAIGN_VALDORIA.chapters;
    expect(isChapterPlayable(ch1)).toBe(true);
    expect(ch1!.status).toBe("playable");
    expect(ch1!.recommendedLevel).toBe(1);
    expect(ch2!.status).toBe("playable");
    expect(isChapterPlayable(ch2)).toBe(true);
    expect(canAccessChapter(ch2!, [])).toBe(false);
    expect(canAccessChapter(ch2!, [ch1!.id])).toBe(true);
    expect(getNextChapter(ch1!.id)?.id).toBe(ch2!.id);
    expect(isChapterPlayable(ch3)).toBe(true);
    expect(canAccessChapter(ch3!, [ch1!.id])).toBe(false);
    expect(canAccessChapter(ch3!, [ch1!.id,ch2!.id])).toBe(true);
    expect(isChapterPlayable(ch4)).toBe(true);
    expect(canAccessChapter(ch4!, [ch1!.id,ch2!.id])).toBe(false);
    expect(canAccessChapter(ch4!, [ch1!.id,ch2!.id,ch3!.id])).toBe(true);
    expect(isChapterPlayable(ch5)).toBe(true);
    expect(canAccessChapter(ch5!, [ch1!.id,ch2!.id,ch3!.id])).toBe(false);
    expect(canAccessChapter(ch5!, [ch1!.id,ch2!.id,ch3!.id,ch4!.id])).toBe(true);
    expect(isChapterPlayable(ch6)).toBe(true);
    expect(canAccessChapter(ch6!, [ch1!.id,ch2!.id,ch3!.id,ch4!.id])).toBe(false);
    expect(canAccessChapter(ch6!, [ch1!.id,ch2!.id,ch3!.id,ch4!.id,ch5!.id])).toBe(true);
    expect(isChapterPlayable(ch7)).toBe(true);
    expect(canAccessChapter(ch7!, [ch1!.id,ch2!.id,ch3!.id,ch4!.id,ch5!.id])).toBe(false);
    expect(canAccessChapter(ch7!, [ch1!.id,ch2!.id,ch3!.id,ch4!.id,ch5!.id,ch6!.id])).toBe(true);
    expect(isChapterPlayable(ch8)).toBe(true);
    expect(canAccessChapter(ch8!, [ch1!.id,ch2!.id,ch3!.id,ch4!.id,ch5!.id,ch6!.id])).toBe(false);
    expect(canAccessChapter(ch8!, [ch1!.id,ch2!.id,ch3!.id,ch4!.id,ch5!.id,ch6!.id,ch7!.id])).toBe(true);
    expect(isChapterPlayable(ch9)).toBe(true);
    expect(canAccessChapter(ch9!, [ch1!.id,ch2!.id,ch3!.id,ch4!.id,ch5!.id,ch6!.id,ch7!.id])).toBe(false);
    expect(canAccessChapter(ch9!, [ch1!.id,ch2!.id,ch3!.id,ch4!.id,ch5!.id,ch6!.id,ch7!.id,ch8!.id])).toBe(true);
    expect(isChapterPlayable(ch10)).toBe(true);
    expect(canAccessChapter(ch10!, [ch1!.id,ch2!.id,ch3!.id,ch4!.id,ch5!.id,ch6!.id,ch7!.id,ch8!.id])).toBe(false);
    expect(canAccessChapter(ch10!, [ch1!.id,ch2!.id,ch3!.id,ch4!.id,ch5!.id,ch6!.id,ch7!.id,ch8!.id,ch9!.id])).toBe(true);
    expect(isChapterPlayable(ch11)).toBe(true);
    expect(canAccessChapter(ch11!, [ch1!.id,ch2!.id,ch3!.id,ch4!.id,ch5!.id,ch6!.id,ch7!.id,ch8!.id,ch9!.id])).toBe(false);
    expect(canAccessChapter(ch11!, [ch1!.id,ch2!.id,ch3!.id,ch4!.id,ch5!.id,ch6!.id,ch7!.id,ch8!.id,ch9!.id,ch10!.id])).toBe(true);
    expect(isChapterPlayable(ch12)).toBe(true);
    expect(canAccessChapter(ch12!, [ch1!.id,ch2!.id,ch3!.id,ch4!.id,ch5!.id,ch6!.id,ch7!.id,ch8!.id,ch9!.id,ch10!.id])).toBe(false);
    expect(canAccessChapter(ch12!, [ch1!.id,ch2!.id,ch3!.id,ch4!.id,ch5!.id,ch6!.id,ch7!.id,ch8!.id,ch9!.id,ch10!.id,ch11!.id])).toBe(true);
    expect(getNextChapter(ch12!.id)).toBeUndefined();
  });

  test("contains core Valdória lore and chapter 1 survivor clue", () => {
    const prologueText = CAMPAIGN_VALDORIA.prologue.prose.join(" ").toLowerCase();
    expect(prologueText).toContain("trezentos anos");
    expect(prologueText).toContain("sino de bronze");
    expect(prologueText).toContain("13º toque");

    const ch1 = getCampaignChapter(FIRST_CHAPTER_ID)!;
    const victoryText = [
      ch1.victoryResolution?.survivorQuote ?? "",
      ...(ch1.victoryResolution?.prose ?? []),
    ]
      .join(" ")
      .toLowerCase();
    expect(victoryText).toContain("moinho abandonado");
    expect(victoryText).toContain("pedra");
    expect(ch1.victoryResolution?.nextChapterId).toBe("ch02-moinho-abandonado");
  });

  test("pilot roster builds are valid D&D 3.5 level 1 heroes and clones stay isolated", () => {
    const roster = buildPilotRoster();
    expect(roster).toHaveLength(6);
    for (const hero of roster) {
      expect(hero.level).toBe(1);
      expect(validateBuild(hero)).toEqual([]);
    }
    const party = defaultPilotParty();
    expect(party).toHaveLength(4);

    const original = { ...party[0]!, id: "global-hero-1", bag: ["potion-cure-light"] };
    const clone = cloneCharacterForCampaign(original);
    expect(clone.id).toBe("valdoria-copy-global-hero-1");
    clone.bag?.push("alchemists-fire");
    expect(original.bag).toEqual(["potion-cure-light"]);
  });
});
