// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import type { ViewerVisionProjection } from "@/lib/rules/vision";
import { UnseenPresenceBadge } from "./UnseenPresenceBadge";
const vision: ViewerVisionProjection = { enabled: true, mode: "individual", ambientLight: "darkness", width: 1, height: 1, cells: [0], visibleLightSources: [], observerSummary: { heroId: "hero", heroName: "Herói", badges: [] } };
afterEach(cleanup);
describe("Percepção aproximada sem marcador", () => {
  test("apresenta aviso acessível apenas com booleano autorizado, e apaga sem stale/replay", () => {
    const { rerender } = render(<UnseenPresenceBadge vision={vision} />);
    expect(screen.queryByRole("status")).toBeNull();
    rerender(<UnseenPresenceBadge vision={{ ...vision, unseenPresence: true }} />);
    const badge = screen.getByRole("status");
    expect(badge.textContent).toContain("Presença não identificada por perto");
    expect(badge.getAttribute("aria-live")).toBe("polite");
    expect(badge.querySelector("button, [data-position], [data-unit-id]")).toBeNull();
    rerender(<UnseenPresenceBadge vision={{ ...vision, enabled: false, unseenPresence: true }} />);
    expect(screen.queryByRole("status")).toBeNull();
  });
});
