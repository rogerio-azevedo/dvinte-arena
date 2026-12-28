/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { CompendiumProvider, useCompendium } from "@/components/compendium/CompendiumContext";
import { buildSyntheticDeadDinoStoryFixture } from "@/lib/campaign/companion-return";
import { findCompendiumEntry, getCompendiumIndexEntry } from "@/lib/data/compendium/query";
import { PartyResourcesPanel } from "./PartyResourcesPanel";

vi.mock("@/components/TokenPreview", () => ({
  TokenPreview: () => <div />,
}));

function OrdinaryCompendiumLink() {
  const { openEntry } = useCompendium();
  return <button onClick={() => openEntry("dagger")}>Consulta fora da ficha</button>;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test("Ficha Viva de Preparar grupo consulta equipamento por cima do modal e preserva navegação e foco", async () => {
  const fx = buildSyntheticDeadDinoStoryFixture();
  const hero = fx.save.party.find(h => h.id === fx.guntherId)!;
  hero.bag = ["ring-protection-1"];
  const ring = findCompendiumEntry("ring-protection-1")!;
  const dagger = findCompendiumEntry("dagger")!;
  const daggerIndex = getCompendiumIndexEntry(dagger.id)!;
  vi.stubGlobal("fetch", vi.fn(async (input: string) => {
    const payload = input.startsWith("/api/compendium?")
      ? { items: [daggerIndex], total: 1, page: 1, pageSize: 20, rulesVersion: "srd-3.5-v1" }
      : {
          entry: input.includes("dagger") ? dagger : ring,
          related: input.includes("dagger") ? [] : [daggerIndex],
          rulesVersion: "srd-3.5-v1",
          oglNoticePt: "",
        };
    return Response.json(payload);
  }));

  const prepare = vi.fn();
  const { container } = render(
    <CompendiumProvider>
      <OrdinaryCompendiumLink />
      <PartyResourcesPanel save={fx.save} onPrepareAction={prepare} />
    </CompendiumProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Preparar grupo" }));
  fireEvent.click(within(screen.getByTestId(`party-vitals-${hero.id}`)).getByRole("button", { name: "Ficha Viva" }));
  const sheet = screen.getByRole("dialog", { name: /Ficha Viva de Gunther/ });
  fireEvent.click(within(sheet).getByRole("button", { name: "Mochila" }));
  fireEvent.click(within(sheet).getByRole("button", { name: /Anel de Proteção/ }));
  const info = within(sheet).getByRole("button", { name: "Ver no compêndio" });
  info.focus();
  fireEvent.click(info);

  const drawer = await screen.findByRole("dialog", { name: /Painel do Compêndio/i });
  expect(drawer.parentElement?.parentElement).toBe(document.body);
  expect(drawer.parentElement?.className).toContain("z-[80]");
  expect(sheet.hasAttribute("inert")).toBe(true);
  expect(document.activeElement).toBe(drawer);

  const crossReference = await within(drawer).findByRole("button", { name: /Adaga/ });
  fireEvent.click(crossReference);
  expect(await within(drawer).findByText("Adaga", { exact: true })).toBeTruthy();
  fireEvent.click(within(drawer).getByRole("button", { name: /Voltar/ }));
  expect(await within(drawer).findByRole("button", { name: /Adaga/ })).toBeTruthy();
  fireEvent.click(within(drawer).getByRole("button", { name: "Buscar" }));
  expect(await within(drawer).findByRole("searchbox")).toBeTruthy();
  fireEvent.click(within(await within(drawer).findByRole("list")).getByRole("button", { name: /Adaga/ }));
  expect(drawer.parentElement?.className).toContain("z-[80]");

  fireEvent.keyDown(window, { key: "Escape" });
  expect(screen.queryByRole("dialog", { name: /Painel do Compêndio/i })).toBeNull();
  expect(sheet.hasAttribute("inert")).toBe(false);
  expect(document.activeElement).toBe(info);
  expect(within(sheet).getByRole("button", { name: "Ver no compêndio" })).toBe(info);
  expect(prepare).not.toHaveBeenCalled();

  fireEvent.click(info);
  fireEvent.click(screen.getByRole("button", { name: "Fechar painel do compêndio" }));
  expect(screen.getByRole("dialog", { name: /Ficha Viva de Gunther/ })).toBe(sheet);
  fireEvent.click(within(sheet).getByRole("button", { name: "Fechar ×" }));
  fireEvent.click(screen.getByRole("button", { name: "Consulta fora da ficha" }));
  const ordinary = await screen.findByRole("dialog", { name: /Painel do Compêndio/i });
  expect(ordinary.parentElement?.parentElement).toBe(container);
  expect(ordinary.parentElement?.className).toContain("z-50");
});
