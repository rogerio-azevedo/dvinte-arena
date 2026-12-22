/**
 * @vitest-environment jsdom
 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { CAMPAIGN_VALDORIA } from "@/lib/campaign/valdoria";
import { StoryVideoPlayer } from "./StoryVideoPlayer";

describe("StoryVideoPlayer", () => {
  afterEach(() => {
    cleanup();
  });

  test("renders 16:9 video player with accessible controls, poster, prose, and skip without autoplay", () => {
    const onSkip = vi.fn();
    const onPrimary = vi.fn();
    render(
      <StoryVideoPlayer
        media={CAMPAIGN_VALDORIA.prologue}
        skipLabel="Pular prólogo"
        primaryActionLabel="Continuar para o Capítulo 1"
        onSkip={onSkip}
        onPrimaryAction={onPrimary}
      />,
    );

    const video = screen.getByLabelText(CAMPAIGN_VALDORIA.prologue.title) as HTMLVideoElement;
    expect(video.tagName).toBe("VIDEO");
    expect(video.controls).toBe(true);
    expect(video.autoplay).toBe(false);
    expect(video.getAttribute("poster")).toBe("/campaign/valedoria/cover.webp");
    expect(screen.getByText(/trezentos anos/i)).toBeTruthy();

    fireEvent.click(screen.getAllByRole("button", { name: "Pular prólogo" })[0]!);
    expect(onSkip).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Continuar para o Capítulo 1" }));
    expect(onPrimary).toHaveBeenCalledTimes(1);
  });

  test("falls back gracefully to Portuguese prose when video fails and supports retry", () => {
    const onPrimary = vi.fn();
    render(
      <StoryVideoPlayer
        media={CAMPAIGN_VALDORIA.prologue}
        skipLabel="Pular prólogo"
        primaryActionLabel="Continuar para o Capítulo 1"
        onSkip={() => {}}
        onPrimaryAction={onPrimary}
      />,
    );

    const video = screen.getByLabelText(CAMPAIGN_VALDORIA.prologue.title);
    fireEvent.error(video);

    expect(screen.getByRole("status").textContent).toMatch(/vídeo indisponível/i);
    expect(screen.getAllByText(/13º toque/i).length).toBeGreaterThanOrEqual(2);

    fireEvent.click(screen.getByRole("button", { name: "Continuar para o Capítulo 1" }));
    expect(onPrimary).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getAllByRole("button", { name: "Tentar vídeo novamente" })[0]!);
    expect(screen.getByLabelText(CAMPAIGN_VALDORIA.prologue.title)).toBeTruthy();
  });
});
