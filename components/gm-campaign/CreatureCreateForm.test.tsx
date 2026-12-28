/** @vitest-environment jsdom */
import {cleanup,fireEvent,render,screen,waitFor,within} from "@testing-library/react";
import {afterEach,expect,test,vi} from "vitest";
import {CreatureCreateForm} from "./CreatureCreateForm";
const {gmFetch}=vi.hoisted(()=>({gmFetch:vi.fn()}));
vi.mock("./client-api",()=>({gmFetch}));
afterEach(()=>{cleanup();gmFetch.mockReset();});
test("explicit scimitar only for proficient classes; changing class clears illegal explicit selection",async()=>{
  const onCreated=vi.fn();
  gmFetch.mockResolvedValue({id:"npc-qa"});
  render(<CreatureCreateForm campaignId="campaign-qa" defaultKind="npc-class" defaultName="Druida QA" onCreated={onCreated}/>);
  const cls=screen.getByLabelText("Classe"),weapon=screen.getByLabelText("Arma (opcional)");
  const option=()=>within(weapon).queryByRole("option",{name:"Cimitarra"});
  expect(option()).toBeTruthy(); // martial Fighter
  fireEvent.change(cls,{target:{value:"druid"}});
  expect(option()).toBeTruthy();
  fireEvent.change(weapon,{target:{value:"scimitar"}});
  fireEvent.change(cls,{target:{value:"wizard"}});
  expect(option()).toBeNull();
  expect((weapon as HTMLSelectElement).value).toBe("");
  // Existing historical choices remain; do not broaden or re-filter those here.
  expect(within(weapon).queryByRole("option",{name:/espada longa/i})).toBeTruthy();
  fireEvent.change(cls,{target:{value:"druid"}});
  fireEvent.change(screen.getByLabelText("Nível (1–20)"),{target:{value:"13"}});
  fireEvent.change(weapon,{target:{value:"scimitar"}});
  fireEvent.click(screen.getByRole("button",{name:"Salvar ficha combatente"}));
  await waitFor(()=>expect(onCreated).toHaveBeenCalledOnce());
  expect(gmFetch).toHaveBeenCalledWith("/api/mesa/campaign-qa/creatures",expect.objectContaining({method:"POST",json:expect.objectContaining({classSpec:expect.objectContaining({classId:"druid",level:13,weaponId:"scimitar"})})}));
});
