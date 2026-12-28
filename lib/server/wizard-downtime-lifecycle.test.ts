import {describe,it,expect,vi,afterEach} from "vitest";
import {quoteWizardVolumeInscription,SPELLBOOK_VOLUME_RULE_VERSION,type AuthorizedSpellbookSnapshot,type WizardVolumeInscriptionInput} from "./wizard-spellbook-volumes";
import {proposeWizardDowntime,downtimeFingerprint,isConfirmedDowntimeProposal,publicDowntimeProposal,STUDY_SECONDS,WRITING_SECONDS,
 type DowntimeHost,type DowntimeHostSnapshot,type DowntimeRequest,type DowntimeProposal} from "./wizard-downtime-lifecycle";
import type {CharacterBuild} from "@/lib/rules/types";
const DAY=STUDY_SECONDS;
type Transition=Extract<DowntimeProposal,{kind:"transition"}>;
function volumeFixture(heroId:string,ownerUserId:string){
 const context={contextType:"gm_hero" as const,entityId:heroId,ownerUserId,campaignId:"qa-campaign"};
 const input:WizardVolumeInscriptionInput={context,expectedInventoryRevision:7,expectedGrimoireRevision:2,expectedVolumeRevision:3,sourceInstanceId:heroId+"-scroll",destinationBookInstanceId:heroId+"-book",spellId:"fireball"};
 const build:CharacterBuild={id:heroId,ownerId:ownerUserId,name:"Wizard QA",raceId:"human",classId:"wizard",level:5,alignment:"N",
 baseScores:{str:10,dex:12,con:14,int:18,wis:10,cha:10},skillRanks:{spellcraft:8},feats:[],weaponId:"quarterstaff",armorId:null,shieldId:null,spells:["magic-missile"],xp:10000,goldCp:100000,shopRevision:7,
 grimoire:{revision:2,spellbook:["magic-missile"],preparedSpells:{"1":["magic-missile"]}},
 inventoryInstances:[{instanceId:input.destinationBookInstanceId,itemId:"spellbook-wizards-blank",quantity:1,identified:true,origin:"shop",rulesVersion:"srd-3.5-v1"},
 {instanceId:input.sourceInstanceId,itemId:"scroll-arcane-fireball-cl5",quantity:1,identified:true,charges:1,maxCharges:1,origin:"shop",rulesVersion:"srd-3.5-v1"}]};
 const snapshot:AuthorizedSpellbookSnapshot={context,build,authorized:true,provenanceVerified:true,volumes:{schemaVersion:1,ruleVersion:SPELLBOOK_VOLUME_RULE_VERSION,context,revision:3,unresolvedLegacySpellIds:[],volumes:[{
 bookInstanceId:input.destinationBookInstanceId,bookItemId:"spellbook-wizards-blank",reconciliationReceiptId:heroId+"-reconciled",entries:[{spellId:"magic-missile",progressionId:"wizard",circle:1,firstPage:1,pageCount:1,provenance:{kind:"initial",receiptId:heroId+"-initial"}}]}]}};
 return {input,snapshot};
}
function harness(){
 const a=volumeFixture("wizard-a","owner-a"),b=volumeFixture("wizard-b","owner-b"),s:DowntimeHostSnapshot={campaignId:"qa-campaign",clockId:"qa-clock",windowId:"qa-window",
 authoritative:true,clockRevision:10,gameSeconds:5000,activeGmUserId:"gm",callerUserId:"gm",phase:"scene",noConflictingRunOrActivity:true,
 affectedParticipants:[{heroId:"wizard-a",ownerUserId:"owner-a"},{heroId:"wizard-b",ownerUserId:"owner-b"}],window:null,windowFingerprint:null};
 let approvals=true,work=true,eligible=true,rank=8,check:boolean|null=true,seq=0;
 const host:DowntimeHost={
 readCurrent:vi.fn(()=>s),
 verifyAuthority:vi.fn((i:Parameters<DowntimeHost["verifyAuthority"]>[0])=>approvals?{requestFingerprint:i.requestFingerprint,gmApprovalReceiptId:"gm-"+i.requestFingerprint.slice(0,16),ownerApprovals:i.ownerUserIds.map(ownerUserId=>({ownerUserId,receiptId:ownerUserId+"-"+i.requestFingerprint.slice(0,16)}))}:null),
 readVolumeQuote:vi.fn(input=>{const v=[a,b].find(f=>f.input.context.entityId===input.context.entityId);if(!v)return null;const q=quoteWizardVolumeInscription(input,{readCurrent:()=>v.snapshot});return q.kind==="volume-inscription-preview"?q:null;}),
 verifyWorkingFacts:vi.fn(()=>work),verifyStudyEligibility:vi.fn(()=>eligible?{currentSkillRank:rank}:null),verifyStudyCheck:vi.fn((_task:Parameters<DowntimeHost["verifyStudyCheck"]>[0],receiptId:string)=>check===null?null:{receiptId,passed:check,skillRank:rank}),
 };
 function request(command:DowntimeRequest["command"],actionId="action-"+ ++seq):DowntimeRequest{return {campaignId:s.campaignId,clockId:s.clockId,windowId:s.windowId,expectedWindowRevision:s.window?.revision??null,expectedWindowFingerprint:s.windowFingerprint,
 expectedClockRevision:s.clockRevision,expectedGameSeconds:s.gameSeconds,actionId,command};}
 function apply(r:DowntimeRequest):Transition{const result=proposeWizardDowntime(r,host);expect(result.kind).toBe("transition");if(result.kind!=="transition")throw Error(result.kind==="manual"?result.reason:result.kind);
  // Simulate ONLY authoritative B2 CAS commit of pure proposal; JSONB reload.
  expect(result.executable).toBe(false);expect(isConfirmedDowntimeProposal(result)).toBe(true);
  s.window=JSON.parse(JSON.stringify(result.next));s.windowFingerprint=result.nextWindowFingerprint;s.clockRevision=result.clock.nextRevision;s.gameSeconds=result.clock.afterSeconds;return result;}
 const go=(command:DowntimeRequest["command"],id?:string)=>apply(request(command,id));
 const begin=(v=a,taskId="task-a")=>go({kind:"begin-study",taskId,volumeInput:v.input as Extract<DowntimeRequest["command"],{kind:"begin-study"}>["volumeInput"],decipherReceiptId:"decipher-"+taskId});
 return{a,b,s,host,request,apply,go,begin,setApprovals:(v:boolean)=>{approvals=v;},setWork:(v:boolean)=>{work=v;},setEligible:(v:boolean)=>{eligible=v;},setCheck:(v:boolean|null)=>{check=v;},setRank:(v:number)=>{rank=v;}};
}
afterEach(()=>vi.restoreAllMocks());
describe("B1 wizard downtime lifecycle (pure proposals, no write)",()=>{
 it("24h study + verified receipt + 24h writing, two heroes in parallel, one party clock tick",()=>{
  expect(DAY).toBe(86_400);expect(WRITING_SECONDS).toBe(DAY);
  const h=harness(),oldA=structuredClone(h.a.snapshot),oldB=structuredClone(h.b.snapshot),rng=vi.spyOn(Math,"random"),wall=vi.spyOn(Date,"now").mockReturnValue(1e12);
  const opening=h.go({kind:"open",budgetSeconds:2*DAY});
  expect(opening.clock).toEqual({expectedRevision:10,nextRevision:10,beforeSeconds:5000,afterSeconds:5000,partyAdvanceSeconds:0});
  expect(h.host.verifyAuthority).toHaveBeenLastCalledWith(expect.objectContaining({ownerUserIds:["owner-a","owner-b"],gmUserId:"gm",expectedGameSeconds:5000}));
  h.begin();h.begin(h.b,"task-b");
  wall.mockReturnValue(1e12+10*DAY*1000);
  expect(h.s.window?.tasks.map(t=>t.studySeconds)).toEqual([0,0]);
  const advance=h.request({kind:"advance",seconds:DAY},"study-day");
  const before=structuredClone(h.s);
  const preview=proposeWizardDowntime(advance,h.host);
  expect(h.s).toEqual(before);expect(preview).toMatchObject({kind:"transition",clock:{partyAdvanceSeconds:DAY},next:{cursorGameSeconds:5000+DAY,clockRevision:11}});
  const study=h.apply(advance);
  expect(study.next.tasks.map(t=>[t.status,t.studySeconds])).toEqual([["awaiting-study-check",DAY],["awaiting-study-check",DAY]]);
  const replay=proposeWizardDowntime(advance,h.host);expect(replay).toMatchObject({kind:"replay",partyAdvanceSeconds:0});
  expect(h.s.gameSeconds).toBe(5000+DAY);expect(h.s.clockRevision).toBe(11);
  expect(study.next.receipts.at(-1)?.approvals.ownerApprovals.map(a=>a.ownerUserId)).toEqual(["owner-a","owner-b"]);
  vi.mocked(h.host.verifyAuthority).mockImplementationOnce(i=>({requestFingerprint:i.requestFingerprint,gmApprovalReceiptId:"different-gm",ownerApprovals:i.ownerUserIds.map(ownerUserId=>({ownerUserId,receiptId:ownerUserId+"-changed"}))}));
  expect(proposeWizardDowntime(advance,h.host)).toMatchObject({kind:"manual",reason:"unverified-replay-approval"});
  expect(proposeWizardDowntime(h.request({kind:"advance",seconds:1}),h.host)).toMatchObject({kind:"manual",reason:"study-check-pending"});
  h.go({kind:"settle-study",taskId:"task-a",studyReceiptId:"study-a"});
  expect(h.host.verifyStudyCheck).toHaveBeenLastCalledWith(expect.objectContaining({taskId:"task-a",studyCompletedAt:5000+DAY}),"study-a",expect.objectContaining({campaignId:"qa-campaign",clockId:"qa-clock",windowId:"qa-window",gameSeconds:5000+DAY,clockRevision:11}));
  h.go({kind:"settle-study",taskId:"task-b",studyReceiptId:"study-b"});
  h.go({kind:"begin-writing",taskId:"task-a"});h.go({kind:"begin-writing",taskId:"task-b"});
  const write=h.go({kind:"advance",seconds:DAY});
  expect(write.clock.partyAdvanceSeconds).toBe(DAY);expect(h.s.gameSeconds).toBe(5000+2*DAY);expect(h.s.clockRevision).toBe(12);
  expect(write.readyTaskIds).toEqual(["task-a","task-b"]);expect(write.heldResources).toHaveLength(2);
  expect(write.next.tasks.every(t=>t.writingSeconds===DAY&&t.status==="ready-to-inscribe")).toBe(true);
  expect(h.a.snapshot).toEqual(oldA);expect(h.b.snapshot).toEqual(oldB);expect(rng).not.toHaveBeenCalled();
  // complete-inscription fails closed when host callback is absent, and transitions cleanly when host verifies receipt
  expect(proposeWizardDowntime(h.request({kind:"complete-inscription",taskId:"task-a",inscriptionReceiptId:"insc-a"}),h.host)).toMatchObject({kind:"manual",reason:"inscription-completion-unverified"});
  h.host.verifyInscriptionCompletion=vi.fn(()=>true);
  const inscribedA=h.go({kind:"complete-inscription",taskId:"task-a",inscriptionReceiptId:"insc-a"});
  expect(inscribedA.next.tasks.find(t=>t.taskId==="task-a")).toMatchObject({status:"inscribed",inscriptionReceiptId:"insc-a"});
  expect(inscribedA.heldResources.map(r=>r.taskId)).toEqual(["task-b"]);
  expect(inscribedA.readyTaskIds).toEqual(["task-b"]);
  expect(publicDowntimeProposal(write)).toEqual(publicDowntimeProposal({kind:"manual",reason:"private",public:publicDowntimeProposal(write)}));
  expect(isConfirmedDowntimeProposal(JSON.parse(JSON.stringify(write)))).toBe(false);
  const closed=h.go({kind:"close"});expect(closed.heldResources).toEqual([]);expect(closed.readyTaskIds).toEqual([]);expect(closed.clock.partyAdvanceSeconds).toBe(0);
  expect(closed.next.tasks.find(t=>t.taskId==="task-a")?.status).toBe("inscribed");
  expect(h.a.snapshot).toEqual(oldA);
 });
 it("requires verified host, exact CAS, current GM/owners, rejects revoked/expired grants and replay changes, absent old window manual",()=>{
  const h=harness(),open=h.request({kind:"open",budgetSeconds:2*DAY});
  expect(proposeWizardDowntime(h.request({kind:"advance",seconds:1}),h.host).kind).toBe("manual");
  h.setApprovals(false);expect(proposeWizardDowntime(open,h.host)).toMatchObject({kind:"manual",reason:"missing-gm-or-owner-consent"});
  h.setApprovals(true);
  vi.mocked(h.host.verifyAuthority).mockImplementationOnce(i=>({requestFingerprint:i.requestFingerprint,gmApprovalReceiptId:"gm-only",ownerApprovals:[{ownerUserId:"owner-a",receiptId:"a"}]}));
  expect(proposeWizardDowntime(open,h.host)).toMatchObject({kind:"manual",reason:"missing-gm-or-owner-consent"});
  vi.mocked(h.host.verifyAuthority).mockImplementationOnce(i=>({requestFingerprint:"b".repeat(64),gmApprovalReceiptId:"gm",ownerApprovals:i.ownerUserIds.map(ownerUserId=>({ownerUserId,receiptId:ownerUserId}))}));
  expect(proposeWizardDowntime(open,h.host)).toMatchObject({kind:"manual",reason:"missing-gm-or-owner-consent"});
  expect(proposeWizardDowntime({...open,authorizations:{gm:true}},h.host).kind).toBe("manual");
  h.apply(open);h.begin();
  const advance=h.request({kind:"advance",seconds:12},"advance");
  expect(proposeWizardDowntime({...advance,expectedClockRevision:9},h.host).kind).toBe("manual");
  expect(proposeWizardDowntime({...advance,expectedWindowFingerprint:"a".repeat(64)},h.host).kind).toBe("manual");
  h.apply(advance);h.setApprovals(false);expect(proposeWizardDowntime(advance,h.host).kind).toBe("manual");
  h.setApprovals(true);expect(proposeWizardDowntime({...advance,command:{kind:"advance",seconds:18}},h.host)).toMatchObject({kind:"manual",reason:"conflicting-idempotency-key"});
  h.s.callerUserId="other";expect(proposeWizardDowntime(h.request({kind:"advance",seconds:1}),h.host)).toMatchObject({kind:"manual",reason:"not-current-participant"});
  h.s.callerUserId="owner-b";expect(proposeWizardDowntime(h.request({kind:"cancel-task",taskId:"task-a"}),h.host)).toMatchObject({kind:"manual",reason:"missing-gm-or-owner-consent"});
  h.s.callerUserId="gm";h.s.phase="combat";expect(proposeWizardDowntime(h.request({kind:"advance",seconds:1}),h.host).kind).toBe("manual");
  h.s.phase="paused";expect(proposeWizardDowntime(h.request({kind:"advance",seconds:1}),h.host).kind).toBe("manual");
  h.s.phase="between-sessions";h.s.noConflictingRunOrActivity=false;expect(proposeWizardDowntime(h.request({kind:"advance",seconds:1}),h.host).kind).toBe("manual");
  h.s.noConflictingRunOrActivity=true;h.s.gameSeconds+=DAY;expect(proposeWizardDowntime(h.request({kind:"advance",seconds:1}),h.host)).toMatchObject({kind:"manual",reason:"unverified-or-stale-window"});
 });
 it("interruption resets only incomplete phase, no fictional elapsed or source expenditure, resume rechecks and budget",()=>{
  const h=harness();h.go({kind:"open",budgetSeconds:4*DAY});h.begin();h.begin(h.b,"task-b");
  h.go({kind:"advance",seconds:DAY/2});h.go({kind:"interrupt",taskId:"task-a"});
  expect(h.s.window?.tasks.map(t=>t.studySeconds)).toEqual([0,DAY/2]);
  h.go({kind:"advance",seconds:DAY/2});expect(h.s.window?.tasks.map(t=>t.status)).toEqual(["interrupted","awaiting-study-check"]);
  h.go({kind:"settle-study",taskId:"task-b",studyReceiptId:"study-b"});
  h.setWork(false);expect(proposeWizardDowntime(h.request({kind:"resume",taskId:"task-a"}),h.host).kind).toBe("manual");h.setWork(true);
  h.go({kind:"resume",taskId:"task-a"});h.go({kind:"begin-writing",taskId:"task-b"});
  h.go({kind:"advance",seconds:DAY/2});h.go({kind:"interrupt",taskId:"task-b"});
  expect(h.s.window?.tasks[1]).toMatchObject({studySeconds:DAY,studyReceiptId:"study-b",studyPassed:true,writingSeconds:0,status:"interrupted",interruptedPhase:"writing"});
  h.go({kind:"resume",taskId:"task-b"});h.go({kind:"advance",seconds:DAY/2});
  expect(h.s.window?.tasks.map(t=>[t.status,t.studySeconds,t.writingSeconds])).toEqual([["awaiting-study-check",DAY,0],["writing",DAY,DAY/2]]);
  h.go({kind:"settle-study",taskId:"task-a",studyReceiptId:"study-a"});
  expect(h.s.gameSeconds).toBe(5000+2*DAY);
 });
 it("failed study releases hold but leaves source and resources intact; retry requires host verified rank/decipher policy",()=>{
  const h=harness();h.go({kind:"open",budgetSeconds:3*DAY});const old=structuredClone(h.a.snapshot);
  h.setEligible(false);expect(()=>h.begin()).toThrow();h.setEligible(true);h.begin();
  h.go({kind:"advance",seconds:DAY});h.setCheck(null);
  expect(proposeWizardDowntime(h.request({kind:"settle-study",taskId:"task-a",studyReceiptId:"fake"}),h.host)).toMatchObject({kind:"manual",reason:"study-evidence-unverified"});
  h.setCheck(false);const fail=h.go({kind:"settle-study",taskId:"task-a",studyReceiptId:"failed-roll"});
  expect(fail.next.tasks[0]).toMatchObject({status:"failed",studyPassed:false});expect(fail.heldResources).toEqual([]);
  expect(h.a.snapshot).toEqual(old);expect(proposeWizardDowntime(h.request({kind:"begin-writing",taskId:"task-a"}),h.host).kind).toBe("manual");
  h.setEligible(false);expect(proposeWizardDowntime(h.request({kind:"begin-study",taskId:"retry",volumeInput:h.a.input as never,decipherReceiptId:"same-source"}),h.host).kind).toBe("manual");
  h.setEligible(true);const retry=h.request({kind:"begin-study",taskId:"retry",volumeInput:h.a.input as never,decipherReceiptId:"same-source"});
  expect(proposeWizardDowntime(retry,h.host)).toMatchObject({kind:"manual",reason:"study-retry-rank-required"});
  h.setRank(8.5);expect(proposeWizardDowntime(retry,h.host).kind).toBe("manual");
  h.setRank(9);h.a.snapshot.build.skillRanks!.spellcraft=9;const legitimatelyUpdated=structuredClone(h.a.snapshot);expect(proposeWizardDowntime(retry,h.host).kind).toBe("transition");
  expect(h.s.gameSeconds).toBe(5000+DAY);expect(h.a.snapshot).toEqual(legitimatelyUpdated);expect(h.a.snapshot.build.inventoryInstances).toEqual(old.build.inventoryInstances);
 });
 it("stale physical quote blocks advancement, conflicting holds, forged payloads, missing study evidence and resource budget",()=>{
  const h=harness();h.go({kind:"open",budgetSeconds:DAY});h.begin();
  const duplicate=h.request({kind:"begin-study",taskId:"second",volumeInput:h.a.input as never,decipherReceiptId:"a"});
  expect(proposeWizardDowntime(duplicate,h.host)).toMatchObject({kind:"manual",reason:"conflicting-task-or-resource"});
  const r=h.request({kind:"advance",seconds:DAY});
  expect(proposeWizardDowntime({...r,extra:{passed:true}},h.host).kind).toBe("manual");
  expect(proposeWizardDowntime(h.request({kind:"advance",seconds:DAY+1}),h.host).kind).toBe("manual");
  h.a.snapshot.build.inventoryInstances![1]!.identified=false;
  const before=structuredClone(h.s);
  expect(proposeWizardDowntime(r,h.host)).toMatchObject({kind:"manual",reason:"held-resource-unverified"});expect(h.s).toEqual(before);
  h.a.snapshot.build.inventoryInstances![1]!.identified=true;h.apply(r);
  h.go({kind:"settle-study",taskId:"task-a",studyReceiptId:"study-a"});
  expect(proposeWizardDowntime(h.request({kind:"begin-writing",taskId:"task-a"}),h.host)).toMatchObject({kind:"manual",reason:"writing-unverified-or-insufficient-budget"});
  h.s.window!.tasks[0]!.writingSeconds=DAY;h.s.windowFingerprint=downtimeFingerprint(h.s.window!);
  expect(proposeWizardDowntime(h.request({kind:"close"}),h.host)).toMatchObject({kind:"manual",reason:"unverified-or-stale-window"});
 });
});
