import { existsSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { getCampaignStageMedia } from "./stage-media";
import { VALDORIA_CHAPTERS } from "./valdoria";

const stages = VALDORIA_CHAPTERS.flatMap((c) => c.journey?.stages ?? []);

describe("Valdoria stage cinematics", () => {
  test.each([
    ["mara-choice", "ch02-mara", "choice"],
    ["copper-arrival", "ch03-minas-chegada", "scene"],
    ["copper-parley", "ch03-minas-tregua", "choice"],
    ["crypt-arrival", "ch04-cripta-chegada", "scene"],
    ["crypt-choice", "ch04-irma-celina", "choice"],
    ["bridge-approach", "ch05-brena-ponte", "choice"],
  ])("%s links its own playable media without changing its kind", (id, stem, kind) => {
    const stage = stages.find((s) => s.id === id)!;
    expect(stage.kind).toBe(kind);
    const media = getCampaignStageMedia(stage);
    expect(media.videoUrl).toBe(`/campaign/valedoria/${stem}.mp4`);
    expect(media.posterUrl).toBe(`/campaign/valedoria/scenes/${stem}-poster.webp`);
    expect(existsSync("public" + media.videoUrl)).toBe(true);
    expect(existsSync("public" + media.posterUrl)).toBe(true);
  });

  test("only shows the torch handover after the actual loan", () => {
    const stage = stages.find((s) => s.id === "bridge-gallery")!;
    expect(getCampaignStageMedia(stage, ["bridge-route-gallery"])).toEqual({
      videoUrl: undefined,
      posterUrl: "/campaign/valedoria/scenes/ch05-branch-gallery.webp",
    });
    expect(getCampaignStageMedia(stage, ["bridge-route-gallery", "bridge-brena-torch-lent"])).toEqual({
      videoUrl: "/campaign/valedoria/ch05-brena-torch.mp4",
      posterUrl: "/campaign/valedoria/scenes/ch05-brena-torch-poster.webp",
    });
  });
});
