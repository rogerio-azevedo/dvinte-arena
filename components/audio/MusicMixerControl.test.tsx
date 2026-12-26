/**
 * @vitest-environment jsdom
 */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { DynamicMusicEngine } from "@/lib/audio/music-engine";
import { resetLocalMusicPreferencesCacheForTests } from "@/lib/audio/music-preferences";
import {
  DynamicMusicProvider,
  useRegisterMusicSurface,
  type MusicSurfaceRegistration,
} from "./DynamicMusicProvider";
import { MusicMixerControl } from "./MusicMixerControl";

function SurfaceHarness({
  surface,
}: {
  surface: MusicSurfaceRegistration | null;
}) {
  useRegisterMusicSurface(surface);
  return <MusicMixerControl variant="session" />;
}

describe("MusicMixerControl & DynamicMusicProvider", () => {
  let engine: DynamicMusicEngine;

  beforeEach(() => {
    window.localStorage.clear();
    resetLocalMusicPreferencesCacheForTests();
    engine = new DynamicMusicEngine({ debounceMs: 0 });
  });

  afterEach(() => {
    cleanup();
    engine.dispose();
    window.localStorage.clear();
    resetLocalMusicPreferencesCacheForTests();
  });

  test("defaults to 12%, allows local mute & 0% volume, closes on Escape, and hides GM controls from players", () => {
    render(
      <DynamicMusicProvider engine={engine}>
        <SurfaceHarness
          surface={{
            realmKey: "gm-session:sess-1",
            realmKind: "gm-session",
            desiredTrackId: "combat-common",
            globalMutedByGm: false,
            canControlSessionMute: false,
          }}
        />
      </DynamicMusicProvider>,
    );

    const trigger = screen.getByRole("button", { name: /Trilha musical em 12%/i });
    fireEvent.click(trigger);

    const dialog = screen.getByRole("dialog", { name: "Mixer de trilha musical" });
    expect(dialog).toBeTruthy();

    // Player NEVER sees GM global mute control
    expect(screen.queryByRole("button", { name: /Silenciar música para todos/i })).toBeNull();

    // Adjust local slider to 35%
    const slider = screen.getByRole("slider", { name: "Volume da música" }) as HTMLInputElement;
    expect(slider.value).toBe("12");
    fireEvent.change(slider, { target: { value: "35" } });
    expect(engine.getState().localVolume).toBe(0.35);

    // Quick 0% option sets volume to 0 without writing dvinte:mute
    fireEvent.click(screen.getByRole("button", { name: /0% \(Desligado\)/i }));
    expect(engine.getState().localVolume).toBe(0);
    expect(window.localStorage.getItem("dvinte:mute")).toBeNull();

    // Reset to 12% and toggle local mute
    fireEvent.click(screen.getByRole("button", { name: /Padrão 12%/i }));
    expect(engine.getState().localVolume).toBe(0.12);

    const localMuteBtn = screen.getByRole("button", { name: /Silenciar p\/ mim/i });
    fireEvent.click(localMuteBtn);
    expect(engine.getState().localMuted).toBe(true);

    // Escape closes dialog
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  test("shows 'Música silenciada pelo Mestre' for players and exposes GM controls only to authorized GM", () => {
    const onToggleGlobalMute = vi.fn();
    const onChangeSessionPreset = vi.fn();

    const { rerender } = render(
      <DynamicMusicProvider engine={engine}>
        <SurfaceHarness
          surface={{
            realmKey: "gm-session:sess-1",
            realmKind: "gm-session",
            desiredTrackId: "combat-boss",
            globalMutedByGm: true,
            canControlSessionMute: false,
          }}
        />
      </DynamicMusicProvider>,
    );

    const playerTrigger = screen.getByRole("button", {
      name: /Música silenciada pelo Mestre/i,
    });
    fireEvent.click(playerTrigger);
    expect(screen.getByRole("alert").textContent).toContain(
      "Música silenciada pelo Mestre",
    );
    expect(screen.queryByText(/Controle do Mestre/i)).toBeNull();

    // Rerender as authorized GM
    rerender(
      <DynamicMusicProvider engine={engine}>
        <SurfaceHarness
          surface={{
            realmKey: "gm-session:sess-1",
            realmKind: "gm-session",
            desiredTrackId: "combat-boss",
            globalMutedByGm: false,
            canControlSessionMute: true,
            sessionPreset: "auto",
            onToggleGlobalMute,
            onChangeSessionPreset,
          }}
        />
      </DynamicMusicProvider>,
    );

    const globalBtn = screen.getByRole("button", {
      name: /Silenciar música para todos/i,
    });
    fireEvent.click(globalBtn);
    expect(onToggleGlobalMute).toHaveBeenCalledWith(true);

    const presetSelect = screen.getByLabelText(/Trilha da sessão/i);
    fireEvent.change(presetSelect, { target: { value: "combat-dungeon" } });
    expect(onChangeSessionPreset).toHaveBeenCalledWith("combat-dungeon");
  });

  test("pauses engine when a <video> element plays and resumes when paused/ended", () => {
    render(
      <DynamicMusicProvider engine={engine}>
        <SurfaceHarness
          surface={{
            realmKey: "story-solo:1",
            realmKind: "story-solo",
            desiredTrackId: "combat-common",
          }}
        />
        <video data-testid="story-video" />
      </DynamicMusicProvider>,
    );

    const video = screen.getByTestId("story-video");
    Object.defineProperty(video, "paused", { value: false, configurable: true });
    Object.defineProperty(video, "ended", { value: false, configurable: true });
    fireEvent.play(video);
    expect(engine.getState().mediaPaused).toBe(true);

    Object.defineProperty(video, "paused", { value: true, configurable: true });
    fireEvent.pause(video);
    expect(engine.getState().mediaPaused).toBe(false);
  });

  test("unmounting playing video restores music without waiting for a pause event; normal audio is not narration", async () => {
    const surface: MusicSurfaceRegistration = { realmKey: "story", realmKind: "story-solo", desiredTrackId: "combat-common" };
    const { rerender } = render(<DynamicMusicProvider engine={engine}>
      <SurfaceHarness surface={surface} />
      <video data-testid="video" />
      <audio data-testid="effect" />
    </DynamicMusicProvider>);
    const video = screen.getByTestId("video");
    const effect = screen.getByTestId("effect");
    Object.defineProperty(effect, "paused", { value: false, configurable: true });
    fireEvent.play(effect);
    expect(engine.getState().mediaPaused).toBe(false);
    Object.defineProperty(video, "paused", { value: false, configurable: true });
    fireEvent.play(video);
    expect(engine.getState().mediaPaused).toBe(true);
    rerender(<DynamicMusicProvider engine={engine}><SurfaceHarness surface={surface} /><audio data-testid="effect" /></DynamicMusicProvider>);
    await waitFor(() => expect(engine.getState().mediaPaused).toBe(false));
  });

  test("a dry-run realm is isolated while the underlying muted GM session restores on close", () => {
    function DrySurface() {
      useRegisterMusicSurface({ realmKey: "dry-run", realmKind: "dry-run", desiredTrackId: "combat-common", globalMutedByGm: false });
      return null;
    }
    const surface: MusicSurfaceRegistration = { realmKey: "gm-a", realmKind: "gm-session", desiredTrackId: "combat-boss", globalMutedByGm: true };
    const { rerender } = render(<DynamicMusicProvider engine={engine}><SurfaceHarness surface={surface} /></DynamicMusicProvider>);
    expect(engine.getState().globalMutedByGm).toBe(true);
    rerender(<DynamicMusicProvider engine={engine}><SurfaceHarness surface={surface} /><DrySurface /></DynamicMusicProvider>);
    expect(engine.getState().desiredTrackId).toBe("combat-common");
    expect(engine.getState().globalMutedByGm).toBe(false);
    rerender(<DynamicMusicProvider engine={engine}><SurfaceHarness surface={surface} /></DynamicMusicProvider>);
    expect(engine.getState().desiredTrackId).toBe("combat-boss");
    expect(engine.getState().globalMutedByGm).toBe(true);
  });

  test("clamps popover inside 390px mobile viewport even when trigger sits on the left half", () => {
    Object.defineProperty(window, "innerWidth", { value: 390, configurable: true });
    Object.defineProperty(window, "innerHeight", { value: 844, configurable: true });

    render(
      <DynamicMusicProvider engine={engine}>
        <SurfaceHarness
          surface={{
            realmKey: "gm-session:sess-mobile",
            realmKind: "gm-session",
            desiredTrackId: "combat-boss",
            globalMutedByGm: true,
            canControlSessionMute: true,
            onToggleGlobalMute: vi.fn(),
          }}
        />
      </DynamicMusicProvider>,
    );

    const trigger = screen.getByRole("button", { name: /Música silenciada pelo Mestre/i });
    vi.spyOn(trigger, "getBoundingClientRect").mockReturnValue({
      x: 132,
      y: 42,
      width: 66,
      height: 28,
      top: 42,
      left: 132,
      right: 198,
      bottom: 70,
      toJSON: () => ({}),
    });

    fireEvent.click(trigger);
    const dialog = screen.getByRole("dialog", { name: "Mixer de trilha musical" });
    const rightPx = Number.parseFloat(dialog.style.right);
    // 390 - 288 - 8 = 94px max right => left edge is >= 8px (never negative!)
    expect(rightPx).toBeLessThanOrEqual(94);
    expect(390 - rightPx - 288).toBeGreaterThanOrEqual(8);
  });
});
