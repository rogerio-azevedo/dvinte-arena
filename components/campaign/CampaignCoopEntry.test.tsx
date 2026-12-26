/** @vitest-environment jsdom */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import CampaignPage from "@/app/campaign/page";
import { createInitialCampaignSave } from "@/lib/campaign/storage";
import { CAMPAIGN_STORAGE_KEY } from "@/lib/campaign/types";

vi.mock("@/components/ArenaClient", () => ({ ArenaClient: () => <div>Combate</div> }));

afterEach(() => {
  cleanup();
  localStorage.clear();
});

test("oferece criação cooperativa e convites no topo do Modo História sem substituir saves locais", async () => {
  const legacy = JSON.stringify(createInitialCampaignSave());
  localStorage.setItem(CAMPAIGN_STORAGE_KEY, legacy);
  render(<CampaignPage />);
  const create = screen.getByRole("link", { name: "Começar aventura cooperativa" });
  const entries = screen.getByRole("link", { name: /Minhas campanhas e convites/ });
  const local = screen.getByRole("heading", { name: "Partidas locais" });
  expect(create.getAttribute("href")).toBe("/lobby/campanhas?criar=1");
  expect(entries.getAttribute("href")).toBe("/lobby/campanhas");
  expect(create.compareDocumentPosition(local) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(await screen.findByRole("button", { name: "Continuar Partida anterior" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Começar nova partida" })).toBeTruthy();
  expect(localStorage.getItem(CAMPAIGN_STORAGE_KEY)).toBe(legacy);
});
