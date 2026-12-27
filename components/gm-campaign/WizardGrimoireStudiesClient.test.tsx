// @vitest-environment jsdom
import {cleanup,fireEvent,render,screen,waitFor} from "@testing-library/react";
import {afterEach,describe,expect,it,vi} from "vitest";
import {WizardGrimoireStudiesClient,type WizardStudiesOverview} from "./WizardGrimoireStudiesClient";

vi.mock("./client-api",()=>({
 gmFetch:vi.fn(),
}));

import {gmFetch} from "./client-api";
const mockGmFetch=vi.mocked(gmFetch);

function makeOverview(overrides:Partial<WizardStudiesOverview>={}):WizardStudiesOverview{
 return {
  campaignId:"camp-1",
  campaignTitle:"Mesa Sintética de Estudos",
  viewerRole:"gm",
  flags:{
   gmCampaignEnabled:true,
   downtimeEnabled:false,
   downtimeTasksEnabled:false,
   reconciliationEnabled:false,
   inscriptionEnabled:false,
  },
  openSessions:[{sessionId:"sess-1",title:"Sessão 1",phase:"scene",revision:2,clockSeconds:120}],
  campaignClock:{clockRevision:2,totalGameSeconds:86520,anchoredSessionId:"sess-1"},
  openWindow:null,
  pendingDowntimeQuotes:[],
  wizardHeroes:[{heroId:"hero-1",name:"Elminster QA",ownerUserId:"user-1",hasActiveHold:false}],
  selectedHero:{
   heroId:"hero-1",name:"Elminster QA",ownerUserId:"user-1",revision:3,
   goldCp:50000,spellcraftRanks:8,wizardSpecialtySchool:"evocation",wizardProhibitedSchools:["necromancy"],
   legacySpellbook:["magic-missile"],activeHoldId:null,reconciled:true,ledgerRevision:1,
   volumes:[
    {bookInstanceId:"book-1",bookItemId:"spellbook-wizards-blank",capacityPages:100,usedPages:1,entries:[{spellId:"magic-missile",circle:1,firstPage:1,pageCount:1,provenanceKind:"legacy-import"}]},
    {bookInstanceId:"book-2",bookItemId:"blessed-book",capacityPages:1000,usedPages:0,entries:[]},
   ],
   identifiedBooks:[
    {instanceId:"book-1",itemId:"spellbook-wizards-blank",capacityPages:100,inkCostCpPerPage:10000},
    {instanceId:"book-2",itemId:"blessed-book",capacityPages:1000,inkCostCpPerPage:0},
   ],
   identifiedScrolls:[{instanceId:"scroll-1",itemId:"scroll-arcane-fireball-cl5",labelPt:"Pergaminho de Bola de Fogo (NC 5)"}],
   evidence:[],
   pendingInscriptions:[],
  },
  ...overrides,
 };
}

afterEach(()=>{
 cleanup();
 vi.clearAllMocks();
});

describe("WizardGrimoireStudiesClient",()=>{
 it("renders fail-closed banner and no mutation triggers when pilot flags are OFF by default",async()=>{
  mockGmFetch.mockResolvedValueOnce(makeOverview());
  render(<WizardGrimoireStudiesClient campaignId="camp-1" />);
  await waitFor(()=>expect(screen.getByText(/Pilotos de grimório físico, downtime e inscrição estão desligados por padrão/i)).toBeTruthy());
  expect(screen.getByText(/Livro de Magias Comum/i)).toBeTruthy();
  expect(screen.getByText(/Grimório Abençoado/i)).toBeTruthy();
  expect(screen.queryByRole("button",{name:/Propor abertura de janela/i})).toBeNull();
  expect(screen.queryByRole("button",{name:/Concluir inscrição atômica/i})).toBeNull();
 });

 it("displays dual-approval inscription card and dispatches distinct role approval and atomic commit when flags are ON",async()=>{
  const activeOverview=makeOverview({
   flags:{gmCampaignEnabled:true,downtimeEnabled:true,downtimeTasksEnabled:true,reconciliationEnabled:true,inscriptionEnabled:true},
   openWindow:{
    windowId:"win-1",clockMode:"campaign",sessionId:"sess-1",windowRevision:4,
    startGameSeconds:120,cursorGameSeconds:172920,budgetSeconds:259200,
    tasks:[{
     taskId:"task-1",heroId:"hero-1",spellId:"fireball",status:"ready-to-inscribe",
     studySeconds:86400,writingSeconds:86400,studyPassed:true,destinationBookInstanceId:"book-1",sourceInstanceId:"scroll-1",
    }],
   },
   selectedHero:{
    ...makeOverview().selectedHero!,
    activeHoldId:"hold-1",
    pendingInscriptions:[{
     inscriptionId:"insc-1",confirmationKey:"key-1",status:"pending",windowId:"win-1",taskId:"task-1",
     spellId:"fireball",wizardCircle:3,pageCount:3,destinationBookItemId:"spellbook-wizards-blank",
     firstPage:2,lastPage:4,inkCostCp:30000,usesBlessedBook:false,
     ownRoles:["owner-inscribe","gm-inscribe"],expiresAt:new Date(Date.now()+60_000).toISOString(),
    }],
   },
  });
  mockGmFetch
   .mockResolvedValueOnce(activeOverview)
   .mockResolvedValueOnce({approved:true,role:"gm-inscribe"})
   .mockResolvedValueOnce(activeOverview)
   .mockResolvedValueOnce({ok:true,status:"inscribed"})
   .mockResolvedValueOnce(activeOverview);

  render(<WizardGrimoireStudiesClient campaignId="camp-1" />);
  await waitFor(()=>expect(screen.getByText(/Inscrição de fireball \(3º círculo\) · págs. 2–4/i)).toBeTruthy());
  expect(screen.getByText(/Tinta: 300 PO/i)).toBeTruthy();
  expect(screen.getByRole("button",{name:/Confirmar \(Dono da ficha\)/i})).toBeTruthy();
  const gmApproveBtn=screen.getByRole("button",{name:/Confirmar \(Mestre\)/i});
  fireEvent.click(gmApproveBtn);
  await waitFor(()=>expect(mockGmFetch).toHaveBeenCalledWith(
   "/api/mesa/camp-1/grimorio-estudos",
   expect.objectContaining({method:"POST",body:JSON.stringify({action:"inscription_approve",inscriptionId:"insc-1",role:"gm-inscribe",confirmationKey:"key-1",choice:"approve"})}),
  ));

  const execBtn=screen.getByRole("button",{name:/Concluir inscrição atômica/i});
  fireEvent.click(execBtn);
  await waitFor(()=>expect(mockGmFetch).toHaveBeenCalledWith(
   "/api/mesa/camp-1/grimorio-estudos",
   expect.objectContaining({method:"POST",body:JSON.stringify({action:"inscription_execute",inscriptionId:"insc-1"})}),
  ));
 });
});
