/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { NextRequest } from "next/server";
import CampaignPage from "@/app/campaign/page";
import { proxy } from "@/proxy";
import { createInitialCampaignSave } from "@/lib/campaign/storage";
import { CAMPAIGN_STORAGE_KEY } from "@/lib/campaign/types";

vi.mock("@/components/ArenaClient", () => ({ ArenaClient: () => <div>Combate</div> }));

afterEach(() => {
  cleanup();
  localStorage.clear();
});

test("História Solo oferece abas e lista local compacta sem montar a cooperativa ou modificar o save", async () => {
  const legacy = JSON.stringify(createInitialCampaignSave());
  localStorage.setItem(CAMPAIGN_STORAGE_KEY, legacy);
  render(<CampaignPage />);
  const solo = screen.getByRole("link", { name: /História Solo/ });
  const coop = screen.getByRole("link", { name: /História Cooperativa/ });
  expect(solo.getAttribute("aria-current")).toBe("page");
  expect(coop.getAttribute("href")).toBe("/campaign?modo=coop");
  expect(screen.queryByRole("heading",{name:"Minhas aventuras cooperativas"})).toBeNull();
  expect(await screen.findByRole("button", { name: "Continuar Partida anterior" })).toBeTruthy();
  expect(screen.getByRole("list", { name: "Lista de aventuras solo" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Excluir partida Partida anterior" })).toBeTruthy();
  const create=screen.getByRole("button", { name: /Nova aventura solo/ });
  expect(screen.queryByLabelText("Nome da aventura")).toBeNull();
  fireEvent.click(create);
  expect(screen.getByLabelText("Nome da aventura")).toBeTruthy();
  expect(localStorage.getItem(CAMPAIGN_STORAGE_KEY)).toBe(legacy);
});

test("proxy preserva acesso público solo e protege a aba coop mantendo deep link após login", () => {
  const origin="https://example.test";
  expect(proxy(new NextRequest(origin+"/campaign")).headers.get("location")).toBeNull();
  const target=new URL(proxy(new NextRequest(origin+"/campaign?modo=coop&nova=1")).headers.get("location")!);
  expect(target.pathname).toBe("/entrar");
  expect(target.searchParams.get("next")).toBe("/campaign?modo=coop&nova=1");
});
