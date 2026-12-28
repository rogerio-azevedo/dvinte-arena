/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { UniversalShopPanel } from "./UniversalShopPanel";
import { GET, POST } from "@/app/api/compendium/compose/route";
import { generateCharacter } from "@/lib/game/generate-character";
import { formatPriceCpPt } from "@/lib/data/compendium/display";
import type { ComposeCatalogOptions } from "@/lib/client/shop";

const calls = vi.hoisted(() => ({ preview: vi.fn(), buy: vi.fn() }));
vi.mock("@/lib/client/compendium",()=>({fetchCompendiumSearch:async()=>({items:[],total:0})}));
vi.mock("@/lib/client/shop",()=>({
  runCharacterShopCommand:calls.buy,
  fetchComposeOptions:async()=> (await GET()).json(),
  fetchComposePreview:calls.preview,
}));
vi.mock("@/components/compendium/CompendiumContext",()=>({useCompendium:()=>({openEntry:vi.fn()})}));

const hero={...generateCharacter({classId:"fighter",level:13,seed:21}),goldCp:10_900_000};
let catalog:ComposeCatalogOptions;
const realPreview=async (payload:Record<string,unknown>)=>{
  const result=await POST(new Request("http://localhost:3000/api/compendium/compose",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)}));
  const json=await result.json();
  if(!result.ok)throw new Error(json.error);
  return json.preview;
};
beforeEach(async()=>{calls.preview.mockReset().mockImplementation(realPreview);calls.buy.mockReset();catalog=await (await GET()).json();});
afterEach(cleanup);

async function openForge(){
  render(<UniversalShopPanel build={hero} editable/>);
  fireEvent.click(screen.getByRole("tab",{name:"Forja & Materiais"}));
  const input=await screen.findByRole("combobox",{name:"Item Base"});
  await waitFor(()=>expect((input as HTMLInputElement).disabled).toBe(false));
  await screen.findByRole("button",{name:/Comprar por/});
  return input;
}

const search=(input:HTMLElement,query:string)=>{fireEvent.focus(input);fireEvent.change(input,{target:{value:query}});};

test("busca PT sem acento, EN completo e ID; clique atualiza prévia real, nunca compra",async()=>{
  const input=await openForge();
  const chosen=catalog.weapons.find(w=>w.id==="longsword")!;
  // The exact English name and ID both match the canonical item.
  search(input,chosen.nameEn!);
  expect(within(screen.getByRole("listbox")).getByRole("option",{name:new RegExp(chosen.namePt)})).toBeTruthy();
  const accented=catalog.weapons.find(w=>/[áéíóúãõç]/i.test(w.namePt))!;
  fireEvent.change(input,{target:{value:accented.namePt.normalize("NFD").replace(/\p{Diacritic}/gu,"")}});
  expect(screen.getByRole("option",{name:new RegExp(accented.namePt)})).toBeTruthy();
  const axe=catalog.weapons.find(w=>w.id==="battleaxe")??catalog.weapons.find(w=>w.id!=="longsword")!;
  fireEvent.change(input,{target:{value:axe.id}});
  const row=within(screen.getByRole("listbox")).getByRole("option",{name:new RegExp(axe.namePt)});
  expect(row.textContent).toContain(formatPriceCpPt(axe.priceCp));
  fireEvent.click(row);
  expect((input as HTMLInputElement).value).toContain(axe.namePt);
  expect(screen.queryByRole("listbox")).toBeNull();
  const expected=await realPreview({mode:"equipment",baseId:axe.id,masterwork:true,enhancement:1,specialAbilityIds:[]});
  await screen.findByRole("button",{name:`Comprar por ${formatPriceCpPt(expected.totalPriceCp)}`});
  expect(calls.preview).toHaveBeenLastCalledWith(expect.objectContaining({baseId:axe.id,specialAbilityIds:[]}),expect.anything());
  expect(calls.buy).not.toHaveBeenCalled();
});

test("teclado Enter/Escape/Arrow e categoria isolam resultados e preservam seleção sem confirmar",async()=>{
  let input=await openForge();
  search(input,"nao existe nenhum item aqui");
  expect(screen.getByText("Nenhum item encontrado.")).toBeTruthy();
  fireEvent.keyDown(input,{key:"Escape"});
  expect(input.getAttribute("aria-expanded")).toBe("false");
  expect((input as HTMLInputElement).value).toContain(catalog.weapons.find(w=>w.id==="longsword")!.namePt);
  fireEvent.click(screen.getByRole("button",{name:"Armadura"}));
  input=screen.getByRole("combobox",{name:"Item Base"});
  fireEvent.focus(input);
  expect(within(screen.getByRole("listbox")).getAllByRole("option")).toHaveLength(catalog.armors.length);
  fireEvent.keyDown(input,{key:"ArrowDown"});
  const active=document.getElementById(input.getAttribute("aria-activedescendant")!)!;
  const name=active.querySelector("span")!.textContent!.replace(/✓/g,"").trim();
  fireEvent.keyDown(input,{key:"Enter"});
  expect((input as HTMLInputElement).value).toContain(name);
  fireEvent.click(screen.getByRole("button",{name:"Escudo"}));
  input=screen.getByRole("combobox",{name:"Item Base"});
  fireEvent.focus(input);
  expect(within(screen.getByRole("listbox")).getAllByRole("option")).toHaveLength(catalog.shields.length);
  fireEvent.change(input,{target:{value:"longsword"}});
  expect(within(screen.getByRole("listbox")).queryAllByRole("option")).toHaveLength(0);
  fireEvent.blur(input);
  expect(input.getAttribute("aria-expanded")).toBe("false");
  expect(calls.buy).not.toHaveBeenCalled();
});


test("trocar item impede compra com preço da prévia anterior enquanto o servidor recalcula",async()=>{
  const input=await openForge();
  const other=catalog.weapons.find(w=>w.id!=="longsword")!;
  let resolve!: (value:unknown)=>void;
  calls.preview.mockImplementationOnce(()=>new Promise(r=>{resolve=r;}));
  search(input,other.id);
  fireEvent.click(within(screen.getByRole("listbox")).getByRole("option",{name:new RegExp(other.namePt)}));
  expect(screen.queryByRole("button",{name:/Comprar por/})).toBeNull();
  expect(screen.getByText("Calculando preço da composição…")).toBeTruthy();
  resolve(await realPreview({mode:"equipment",baseId:other.id,masterwork:true,enhancement:1,specialAbilityIds:[]}));
  await screen.findByRole("button",{name:/Comprar por/});
  expect(calls.buy).not.toHaveBeenCalled();
});

test("Forja distingue aprimoramento real +1 de equivalente +2, com preço canônico",async()=>{
  await openForge();
  const flame=catalog.abilities.find(a=>a.id==="ability-weap-flaming")!;
  fireEvent.click(screen.getByRole("button",{name:`${flame.namePt} (+1)`}));
  await waitFor(()=>expect(screen.getByTestId("forge-enhancement-vs-price").textContent).toContain("Bônus equivalente para preço: +2"));
  expect(screen.getByTestId("forge-enhancement-vs-price").textContent).toContain("Aprimoramento real: +1 no ataque e dano");
  const expected=await realPreview({mode:"equipment",baseId:"longsword",masterwork:true,enhancement:1,specialAbilityIds:[flame.id]});
  await screen.findByRole("button",{name:`Comprar por ${formatPriceCpPt(expected.totalPriceCp)}`});
  expect(calls.buy).not.toHaveBeenCalled();
});

test("Bane exige alvo na prévia real e envia a designação escolhida no comprar",async()=>{
  await openForge();
  const bane=catalog.abilities.find(a=>a.id==="ability-weap-bane")!;
  fireEvent.click(screen.getByRole("button",{name:`${bane.namePt} (+1)`}));
  await screen.findByText(/escolha o tipo ou subtipo de criatura antes de comprar/i);
  expect(screen.queryByRole("button",{name:/Comprar por/})).toBeNull();
  fireEvent.change(screen.getByRole("combobox",{name:"Inimigo Predileto — alvo"}),{target:{value:"humanoid:orc"}});
  const expected=await realPreview({mode:"equipment",baseId:"longsword",masterwork:true,enhancement:1,specialAbilityIds:[bane.id],baneDesignation:{type:"humanoid",subtype:"orc"}});
  const buy=await screen.findByRole("button",{name:`Comprar por ${formatPriceCpPt(expected.totalPriceCp)}`});
  expect(screen.getByText(/Destruidora.*Orcs/)).toBeTruthy();
  calls.buy.mockRejectedValueOnce(new Error("fixture"));
  fireEvent.click(buy);
  await waitFor(()=>expect(calls.buy).toHaveBeenCalled());
  expect(JSON.stringify(calls.buy.mock.calls)).toContain('"baneDesignation":{"type":"humanoid","subtype":"orc"}');
});
