/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import CampaignPage from "@/app/campaign/page";
import { createInitialCampaignSave, createCampaignStore, beginPrologue } from "@/lib/campaign/storage";
import { createCampaignSlot, deleteCampaignSlot, listCampaignSlots } from "@/lib/campaign/slots";
import { CAMPAIGN_STORAGE_KEY } from "@/lib/campaign/types";

vi.mock("@/components/ArenaClient", () => ({ ArenaClient: () => <div>Combate</div> }));
beforeEach(()=>window.localStorage.clear());
afterEach(()=>{ cleanup(); window.localStorage.clear(); });

test("route opens picker, copies old save, creates separate new save, and restores explicit slots",async()=>{
  const old = createInitialCampaignSave();
  const raw = JSON.stringify({...old, revision:17});
  localStorage.setItem(CAMPAIGN_STORAGE_KEY,raw);
  let view = render(<CampaignPage/>);
  expect(screen.getByRole("heading",{name:"Minhas aventuras solo"})).toBeTruthy();
  expect(screen.queryByRole("button",{name:/Iniciar Campanha/i})).toBeNull();
  fireEvent.click(await screen.findByRole("button",{name:"Continuar Partida anterior"}));
  expect(screen.getByRole("heading",{name:"O Último Sino de Valdória"})).toBeTruthy();
  fireEvent.click(screen.getByRole("button",{name:"Voltar às partidas"}));
  fireEvent.click(screen.getByRole("button",{name:/Nova aventura solo/}));
  fireEvent.change(screen.getByLabelText("Nome da aventura"),{target:{value:"Outra aventura"}});
  fireEvent.click(screen.getByRole("button",{name:"Começar aventura"}));
  expect(screen.queryByRole("button",{name:"Reiniciar piloto"})).toBeNull();
  fireEvent.click(screen.getByRole("button",{name:/Iniciar Campanha/i}));
  expect(screen.getByRole("heading",{name:/Prólogo/i})).toBeTruthy();
  view.unmount();
  view=render(<CampaignPage/>);
  expect(screen.getByRole("heading",{name:"Minhas aventuras solo"})).toBeTruthy();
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


test("confirmação nomeada, cancelar, excluir só selecionada, preservar outros saves e reload",async()=>{
  const one=createCampaignSlot(localStorage,"Aventura teste","first");
  const two=createCampaignSlot(localStorage,"Aventura preservada","second");
  localStorage.setItem("global-character-test","untouched");
  const bytes=localStorage.getItem(two.key);
  const confirm=vi.spyOn(window,"confirm").mockReturnValue(false);
  try{
    let view=render(<CampaignPage/>);
    const button=await screen.findByRole("button",{name:"Excluir partida Aventura teste"});
    fireEvent.click(button);
    expect(confirm).toHaveBeenCalledWith(expect.stringMatching(/Aventura teste.*não pode ser desfeita/));
    expect(localStorage.getItem(one.key)).not.toBeNull();
    confirm.mockReturnValue(true);
    fireEvent.click(button);
    expect(screen.queryByRole("button",{name:"Continuar Aventura teste"})).toBeNull();
    expect(localStorage.getItem(one.key)).toBeNull();
    expect(localStorage.getItem(two.key)).toBe(bytes);
    expect(localStorage.getItem("global-character-test")).toBe("untouched");
    view.unmount(); view=render(<CampaignPage/>);
    await screen.findByRole("button",{name:"Continuar Aventura preservada"});
    expect(screen.queryByRole("button",{name:"Continuar Aventura teste"})).toBeNull();
  }finally{confirm.mockRestore();}
});

test("excluir slot legado remove fonte de migração, não revive depois de recarregar nem salvar de aba antiga",()=>{
  localStorage.setItem(CAMPAIGN_STORAGE_KEY,JSON.stringify(createInitialCampaignSave()));
  const legacy=listCampaignSlots(localStorage)[0]!;
  const other=createCampaignSlot(localStorage,"Outra","other");
  const stale=createCampaignStore(legacy.key);
  const save=stale.getClientCampaignSnapshot().save;
  const bytes=localStorage.getItem(other.key);
  deleteCampaignSlot(localStorage,legacy.key);
  stale.commitCampaignSave(beginPrologue(save));
  expect(stale.hasUnsavedChanges()).toBe(false);
  expect(localStorage.getItem(CAMPAIGN_STORAGE_KEY)).toBeNull();
  expect(listCampaignSlots(localStorage).map(s=>s.key)).toEqual([other.key]);
  expect(localStorage.getItem(other.key)).toBe(bytes);
  expect(()=>deleteCampaignSlot(localStorage,"unrelated")).toThrow();
});

test("falha ao excluir exibe erro e mantém a partida",async()=>{
  const slot=createCampaignSlot(localStorage,"Falha","fail");
  const confirm=vi.spyOn(window,"confirm").mockReturnValue(true);
  const remove=vi.spyOn(Storage.prototype,"removeItem").mockImplementation(()=>{throw new DOMException("Blocked","SecurityError")});
  try{
    render(<CampaignPage/>);
    fireEvent.click(await screen.findByRole("button",{name:"Excluir partida Falha"}));
    expect(screen.getByRole("alert").textContent).toContain("Não foi possível excluir");
    expect(localStorage.getItem(slot.key)).not.toBeNull();
    expect(screen.getByRole("button",{name:"Continuar Falha"})).toBeTruthy();
  }finally{remove.mockRestore();confirm.mockRestore();}
});

test("exclusão em outra aba encerra uma sessão local obsoleta",async()=>{
  const slot=createCampaignSlot(localStorage,"Ativa","active");
  render(<CampaignPage/>);
  fireEvent.click(await screen.findByRole("button",{name:"Continuar Ativa"}));
  expect(screen.getByRole("heading",{name:"O Último Sino de Valdória"})).toBeTruthy();
  const oldValue=localStorage.getItem(slot.key);
  deleteCampaignSlot(localStorage,slot.key);
  fireEvent(window,new StorageEvent("storage",{key:slot.key,oldValue,newValue:null}));
  expect(await screen.findByRole("heading",{name:"Minhas aventuras solo"})).toBeTruthy();
  expect(screen.getByRole("alert").textContent).toContain("excluída em outra aba");
  expect(screen.queryByRole("button",{name:"Continuar Ativa"})).toBeNull();
});
