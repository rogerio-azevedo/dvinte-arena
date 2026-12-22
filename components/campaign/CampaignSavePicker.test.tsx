/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import CampaignPage from "@/app/campaign/page";
import { createInitialCampaignSave, createCampaignStore, beginPrologue } from "@/lib/campaign/storage";
import { createCampaignSlot, listCampaignSlots } from "@/lib/campaign/slots";
import { CAMPAIGN_STORAGE_KEY } from "@/lib/campaign/types";

vi.mock("@/components/ArenaClient", () => ({ ArenaClient: () => <div>Combate</div> }));
beforeEach(()=>window.localStorage.clear());
afterEach(()=>{ cleanup(); window.localStorage.clear(); });

test("route opens picker, copies old save, creates separate new save, and restores explicit slots",async()=>{
  const old = createInitialCampaignSave();
  const raw = JSON.stringify({...old, revision:17});
  localStorage.setItem(CAMPAIGN_STORAGE_KEY,raw);
  let view = render(<CampaignPage/>);
  expect(screen.getByRole("heading",{name:"Suas partidas"})).toBeTruthy();
  expect(screen.queryByRole("heading",{name:"O Último Sino de Valdória"})).toBeNull();
  fireEvent.click(await screen.findByRole("button",{name:"Continuar Partida anterior"}));
  expect(screen.getByRole("heading",{name:"O Último Sino de Valdória"})).toBeTruthy();
  fireEvent.click(screen.getByRole("button",{name:"Voltar às partidas"}));
  fireEvent.change(screen.getByLabelText("Nome da partida"),{target:{value:"Outra aventura"}});
  fireEvent.click(screen.getByRole("button",{name:"Começar nova partida"}));
  expect(screen.queryByRole("button",{name:"Reiniciar piloto"})).toBeNull();
  fireEvent.click(screen.getByRole("button",{name:/Iniciar Campanha/i}));
  expect(screen.getByRole("heading",{name:/Prólogo/i})).toBeTruthy();
  view.unmount();
  view=render(<CampaignPage/>);
  expect(screen.getByRole("heading",{name:"Suas partidas"})).toBeTruthy();
  await screen.findByRole("button",{name:"Continuar Outra aventura"});
  expect(listCampaignSlots(localStorage)).toHaveLength(2);
  expect(localStorage.getItem(CAMPAIGN_STORAGE_KEY)).toBe(raw);
  expect(listCampaignSlots(localStorage).find(s=>s.name==="Partida anterior")!.snapshot.save.revision).toBe(17);
  fireEvent.click(screen.getByRole("button",{name:"Continuar Outra aventura"}));
  expect(screen.getByRole("heading",{name:/Prólogo/i})).toBeTruthy();
});

test("slots isolate writes and prevent key collision; legacy bytes never overwritten",()=>{
  const legacy = JSON.stringify(createInitialCampaignSave());
  localStorage.setItem(CAMPAIGN_STORAGE_KEY, legacy);
  const old = listCampaignSlots(localStorage)[0]!;
  const first = createCampaignStore(old.key);
  const next= createCampaignSlot(localStorage,"Segunda","second-id");
  const second=createCampaignStore(next.key);
  expect(()=>createCampaignSlot(localStorage,"Outro nome","second-id")).toThrow();
  first.commitCampaignSave(beginPrologue(first.getClientCampaignSnapshot().save));
  expect(second.getClientCampaignSnapshot().save.phase).toBe("overview");
  expect(createCampaignStore(old.key).getClientCampaignSnapshot().save.phase).toBe("prologue");
  expect(listCampaignSlots(localStorage)).toHaveLength(2);
  expect(localStorage.getItem(CAMPAIGN_STORAGE_KEY)).toBe(legacy);
});

test("quota failure does not create a phantom slot or overwrite surviving progress",()=>{
  const saved=createCampaignSlot(localStorage,"Única","one");
  const raw=localStorage.getItem(saved.key);
  const mock=vi.spyOn(Storage.prototype,"setItem").mockImplementation(()=>{throw new DOMException("Full","QuotaExceededError")});
  try {
    expect(()=>createCampaignSlot(localStorage,"Sem espaço","two")).toThrow();
    const store=createCampaignStore(saved.key);
    store.commitCampaignSave(beginPrologue(store.getClientCampaignSnapshot().save));
    expect(store.hasUnsavedChanges()).toBe(true);
    expect(store.getClientCampaignSnapshot().save.phase).toBe("prologue");
    expect(localStorage.getItem(saved.key)).toBe(raw);
    mock.mockRestore();
    store.retrySave();
    expect(store.hasUnsavedChanges()).toBe(false);
    expect(createCampaignStore(saved.key).getClientCampaignSnapshot().save.phase).toBe("prologue");
    expect(listCampaignSlots(localStorage)).toHaveLength(1);
  } finally {mock.mockRestore()}
});
