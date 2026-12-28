/**
 * B1: pure, host-authorized game-time proposal. Not a store, endpoint, grant,
 * clock writer, reservation implementation, die roller or inscription service.
 * B2 must obtain the persisted snapshot and approvals under the campaign lock,
 * then CAS both revisions and tick party vitals once in the same transaction.
 * C2 remains solely responsible for study evidence and actual inscription.
 *
 * SRD 3.5 Arcane Spells, "Spells Copied from Another's Spellbook or a Scroll"
 * and "Writing a New Spell into a Spellbook":
 * https://www.d20srd.org/srd/magicOverview/arcaneSpells.htm
 */
import {createHash} from "node:crypto";
import {z} from "zod";
import {isConfirmedWizardVolumeQuote,type WizardVolumeInscriptionQuote,type WizardVolumeInscriptionInput} from "./wizard-spellbook-volumes";

export const DOWNTIME_RULE_VERSION="srd-3.5-wizard-downtime-v1" as const;
export const STUDY_SECONDS=86_400,WRITING_SECONDS=86_400;
const id=z.string().min(1).max(180);
const integer=z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER-1);
const positive=integer.min(1);
const digest=z.string().regex(/^[a-f0-9]{64}$/);
const participant=z.object({heroId:id,ownerUserId:id}).strict();
const volumeInput=z.object({
 context:z.object({contextType:z.literal("gm_hero"),entityId:id,ownerUserId:id,campaignId:id}).strict(),
 expectedInventoryRevision:integer,expectedGrimoireRevision:integer,expectedVolumeRevision:integer,
 sourceInstanceId:id,destinationBookInstanceId:id,spellId:id,
}).strict();
 const commandSchema=z.discriminatedUnion("kind",[
 z.object({kind:z.literal("open"),budgetSeconds:positive}).strict(),
 z.object({kind:z.literal("begin-study"),taskId:id,volumeInput,decipherReceiptId:id}).strict(),
 z.object({kind:z.literal("advance"),seconds:positive}).strict(),
 z.object({kind:z.literal("interrupt"),taskId:id}).strict(),
 z.object({kind:z.literal("resume"),taskId:id}).strict(),
 z.object({kind:z.literal("settle-study"),taskId:id,studyReceiptId:id}).strict(),
 z.object({kind:z.literal("begin-writing"),taskId:id}).strict(),
 z.object({kind:z.literal("complete-inscription"),taskId:id,inscriptionReceiptId:id}).strict(),
 z.object({kind:z.literal("cancel-task"),taskId:id}).strict(),
 z.object({kind:z.literal("close")}).strict(),
]);
export const DowntimeRequestSchema=z.object({
 campaignId:id,clockId:id,windowId:id,expectedWindowRevision:integer.nullable(),
 expectedWindowFingerprint:digest.nullable(),expectedClockRevision:integer,expectedGameSeconds:integer,
 actionId:id,command:commandSchema,
}).strict();
export type DowntimeRequest=z.infer<typeof DowntimeRequestSchema>;
type Command=DowntimeRequest["command"];
type Participant=z.infer<typeof participant>;
type Phase="study"|"writing";
type Status="studying"|"awaiting-study-check"|"studied"|"writing"|"ready-to-inscribe"|"inscribed"|"interrupted"|"failed"|"cancelled";
export interface DowntimeTask {
 taskId:string;heroId:string;ownerUserId:string;
 /** Physical C1 quote is re-derived on each eligible transition by the host. */
 volumeInput:WizardVolumeInscriptionInput;volumeFingerprint:string;volumeStateFingerprint:string;
 decipherReceiptId:string;status:Status;studySeconds:number;writingSeconds:number;
 /** Only canonical completed study evidence, never a caller-supplied dice result. */
 studyReceiptId?:string;studyPassed?:boolean;studyCheckRank?:number;studyCompletedAt?:number;writingCompletedAt?:number;
 inscriptionReceiptId?:string;interruptedPhase?:Phase;
}
interface VerifiedApprovalReceipts {
 requestFingerprint:string;gmApprovalReceiptId:string;
 ownerApprovals:readonly {ownerUserId:string;receiptId:string}[];
}
interface Receipt {
 actionId:string;actorUserId:string;requestFingerprint:string;revision:number;partySeconds:number;
 approvals:VerifiedApprovalReceipts;
}
export interface DowntimeWindow {
 schemaVersion:1;ruleVersion:typeof DOWNTIME_RULE_VERSION;
 campaignId:string;clockId:string;windowId:string;gmUserId:string;
 status:"open"|"closed";revision:number;startClockRevision:number;clockRevision:number;
 startGameSeconds:number;cursorGameSeconds:number;budgetSeconds:number;
 /** Every active affected party hero, including idle heroes. No generic
  * campaign permission grants consent on behalf of a different owner. */
 participants:Participant[];
 tasks:DowntimeTask[];receipts:Receipt[];
}
export interface DowntimeHostSnapshot {
 campaignId:string;clockId:string;windowId:string;
 /** Loaded exclusively from host records and matched to actual current GM. */
 authoritative:true;clockRevision:number;gameSeconds:number;
 activeGmUserId:string;callerUserId:string;
 phase:"scene"|"between-sessions"|"combat"|"paused"|"unverified";
 noConflictingRunOrActivity:boolean;
 affectedParticipants:readonly Participant[];
 /** Authoritative storage envelope, never a body supplied via MCP. */
 window:DowntimeWindow|null;windowFingerprint:string|null;
}
type AuthorityInput={
 requestFingerprint:string;campaignId:string;clockId:string;windowId:string;
 actorUserId:string;gmUserId:string;ownerUserIds:readonly string[];
 expectedWindowRevision:number|null;expectedWindowFingerprint:string|null;
 expectedClockRevision:number;expectedGameSeconds:number;
 command:Readonly<Command>;replay:boolean;
};
export interface DowntimeEvidenceContext {
 campaignId:string;clockId:string;windowId:string;windowRevision:number|null;
 windowFingerprint:string|null;clockRevision:number;gameSeconds:number;requestFingerprint:string;
}
export interface DowntimeHost {
 readCurrent(identity:Readonly<{campaignId:string;clockId:string;windowId:string}>):DowntimeHostSnapshot|null;
 /** Verify exact durable GM and required owner approvals for this payload and
  * revision; on replay verify current ACL/grants only, never spend them again. */
 verifyAuthority(input:Readonly<AuthorityInput>):VerifiedApprovalReceipts|null;
 /** Re-derive C1 from authorized, exact physical volume state, not JSON quote input. */
 readVolumeQuote(input:Readonly<WizardVolumeInscriptionInput>):WizardVolumeInscriptionQuote|null;
 /** Verify exact resource hold, current owner/title, safe light/tools and no
  * competing concentration/work/rest/combat; C1 quote must still be valid.
  * Actual reservations not created by B1. */
 verifyWorkingFacts(task:Readonly<DowntimeTask>,phase:Phase,interval:Readonly<{from:number;to:number}>,context:Readonly<DowntimeEvidenceContext>):boolean;
 /** Decipher receipt + SRD retry restrictions across windows/lifetime, proven
  * from host adjudication/roll ledger. Receipt alone is not proof. */
 verifyStudyEligibility(task:Readonly<DowntimeTask>,context:Readonly<DowntimeEvidenceContext>):{currentSkillRank:number}|null;
 /** Actual host roll/adjudication with canonical skill, source, 24h work,
  * exact task, revision and retry policy; no RNG/receipt invention here. */
 verifyStudyCheck(task:Readonly<DowntimeTask>,receiptId:string,context:Readonly<DowntimeEvidenceContext>):{receiptId:string;passed:boolean;skillRank:number}|null;
 /** Optional C2 host verification for completing a ready-to-inscribe task.
  * Fail-closed when omitted or false. */
 verifyInscriptionCompletion?:(task:Readonly<DowntimeTask>,receiptId:string,context:Readonly<DowntimeEvidenceContext>)=>boolean;
}
type Manual={kind:"manual";reason:string;public:typeof neutral};
const neutral=Object.freeze({status:"manual-required" as const,messagePt:"Downtime necessita de validação do Mestre e do participante."});
type Preview={kind:"transition";executable:false;requestFingerprint:string;previousWindowFingerprint:string|null;
 next:DowntimeWindow;nextWindowFingerprint:string;
 clock:{expectedRevision:number;nextRevision:number;beforeSeconds:number;afterSeconds:number;partyAdvanceSeconds:number};
 /** Preview only; C2 must revalidate exact source and consume only when writing
  * was fully completed, with the economic/grimoire transaction. */
 readyTaskIds:readonly string[];heldResources:readonly {taskId:string;heroId:string;sourceInstanceId:string;destinationBookInstanceId:string}[]};
type Replay={kind:"replay";executable:false;actionId:string;originalRevision:number;partyAdvanceSeconds:0};
export type DowntimeProposal=Preview|Replay|Manual;
const manual=(reason:string):Manual=>({kind:"manual",reason,public:neutral});
const proposals=new WeakSet<object>();
function stable(value:unknown):string {
 if(value===null||typeof value!=="object")return JSON.stringify(value)??"undefined";
 if(Array.isArray(value))return "["+value.map(stable).join(",")+"]";
 const o=value as Record<string,unknown>;
 return "{"+Object.keys(o).filter(k=>o[k]!==undefined).sort().map(k=>JSON.stringify(k)+":"+stable(o[k])).join(",")+"}";
}
const hash=(value:unknown)=>createHash("sha256").update(stable(value)).digest("hex");
export function downtimeFingerprint(window:Readonly<DowntimeWindow>):string{return hash(window);}
/** Host-only binding for approval receipts; not a public authorization token. */
export function downtimeRequestFingerprint(request:Readonly<DowntimeRequest>,actorUserId:string):string{return hash({request,actorUserId});}
function freeze<T>(value:T):T{
 if(value&&typeof value==="object"&&!Object.isFrozen(value)){Object.freeze(value);Object.values(value).forEach(freeze);}
 return value;
}
const isInt=(v:unknown):v is number=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=0&&v<Number.MAX_SAFE_INTEGER;
const active=(t:DowntimeTask)=>!(t.status==="cancelled"||t.status==="failed"||t.status==="inscribed");
const sortedParticipants=(p:readonly Participant[])=>[...p].sort((a,b)=>a.heroId.localeCompare(b.heroId));
const participantsValid=(p:readonly Participant[])=>Array.isArray(p)&&p.length>0&&p.length<=256&&p.every(x=>participant.safeParse(x).success)&&new Set(p.map(x=>x.heroId)).size===p.length;
const ownerIds=(p:readonly Participant[])=>[...new Set(p.map(x=>x.ownerUserId))].sort();
const rankValid=(rank:unknown):rank is number=>typeof rank==="number"&&Number.isFinite(rank)&&rank>0&&Number.isSafeInteger(rank*2);
function validApprovals(a:VerifiedApprovalReceipts,requestFingerprint:string,requiredOwners?:readonly string[]):boolean{
 return !!a&&a.requestFingerprint===requestFingerprint&&id.safeParse(a.gmApprovalReceiptId).success&&Array.isArray(a.ownerApprovals)&&a.ownerApprovals.length>0&&
 a.ownerApprovals.every(o=>id.safeParse(o.ownerUserId).success&&id.safeParse(o.receiptId).success&&o.receiptId!==a.gmApprovalReceiptId)&&
 new Set(a.ownerApprovals.map(o=>o.ownerUserId)).size===a.ownerApprovals.length&&new Set(a.ownerApprovals.map(o=>o.receiptId)).size===a.ownerApprovals.length&&
 (!requiredOwners||stable(a.ownerApprovals.map(o=>o.ownerUserId).sort())===stable([...requiredOwners].sort()));
}
function normalizeApprovals(a:VerifiedApprovalReceipts):VerifiedApprovalReceipts{
 return {requestFingerprint:a.requestFingerprint,gmApprovalReceiptId:a.gmApprovalReceiptId,ownerApprovals:[...a.ownerApprovals].map(x=>({...x})).sort((a,b)=>a.ownerUserId.localeCompare(b.ownerUserId))};
}

function validWindow(w:DowntimeWindow):boolean{
 if(w.schemaVersion!==1||w.ruleVersion!==DOWNTIME_RULE_VERSION||!id.safeParse(w.campaignId).success||!id.safeParse(w.clockId).success||
 !id.safeParse(w.windowId).success||!id.safeParse(w.gmUserId).success||!["open","closed"].includes(w.status)||
 !isInt(w.revision)||!isInt(w.startClockRevision)||!isInt(w.clockRevision)||!isInt(w.startGameSeconds)||!isInt(w.cursorGameSeconds)||!isInt(w.budgetSeconds)||!w.budgetSeconds||
 w.cursorGameSeconds<w.startGameSeconds||w.cursorGameSeconds-w.startGameSeconds>w.budgetSeconds||!isInt(w.startGameSeconds+w.budgetSeconds)||
 !participantsValid(w.participants)||!Array.isArray(w.receipts)||!Array.isArray(w.tasks)||w.receipts.length!==w.revision+1||w.receipts[0]?.partySeconds!==0||
 new Set(w.receipts.map(r=>r.actionId)).size!==w.receipts.length||w.receipts.some((r,i)=>r.revision!==i||!id.safeParse(r.actionId).success||
 !id.safeParse(r.actorUserId).success||!digest.safeParse(r.requestFingerprint).success||!isInt(r.partySeconds)||!validApprovals(r.approvals,r.requestFingerprint))||
 w.receipts.reduce((n,r)=>n+r.partySeconds,0)!==w.cursorGameSeconds-w.startGameSeconds||
 w.clockRevision!==w.startClockRevision+w.receipts.filter(r=>r.partySeconds>0).length||
 new Set(w.tasks.map(t=>t.taskId)).size!==w.tasks.length)return false;
 const holds=new Set<string>(),heroes=new Set<string>(),studyReceipts=new Set<string>(),inscriptionReceipts=new Set<string>();
 for(const t of w.tasks){
  const ctx=t.volumeInput?.context,owner=w.participants.find(p=>p.heroId===t.heroId);
  if(!id.safeParse(t.taskId).success||!owner||owner.ownerUserId!==t.ownerUserId||
    !volumeInput.safeParse(t.volumeInput).success||ctx?.entityId!==t.heroId||ctx.ownerUserId!==t.ownerUserId||ctx.campaignId!==w.campaignId||
    !digest.safeParse(t.volumeFingerprint).success||!digest.safeParse(t.volumeStateFingerprint).success||!id.safeParse(t.decipherReceiptId).success||
    !isInt(t.studySeconds)||t.studySeconds>STUDY_SECONDS||!isInt(t.writingSeconds)||t.writingSeconds>WRITING_SECONDS||
    !["studying","awaiting-study-check","studied","writing","ready-to-inscribe","inscribed","interrupted","failed","cancelled"].includes(t.status))return false;
  if(t.studyReceiptId){if(!id.safeParse(t.studyReceiptId).success||studyReceipts.has(t.studyReceiptId)||t.studySeconds!==STUDY_SECONDS||
    typeof t.studyPassed!=="boolean"||!rankValid(t.studyCheckRank)||!isInt(t.studyCompletedAt)||t.studyCompletedAt!<w.startGameSeconds||t.studyCompletedAt!>w.cursorGameSeconds)return false;
    studyReceipts.add(t.studyReceiptId);}
  if((t.studyPassed!==undefined||t.studyCheckRank!==undefined)&&!t.studyReceiptId)return false;
  if(t.studySeconds===STUDY_SECONDS&&(!isInt(t.studyCompletedAt)||t.studyCompletedAt!<w.startGameSeconds||t.studyCompletedAt!>w.cursorGameSeconds))return false;
  if(t.studySeconds<STUDY_SECONDS&&t.studyCompletedAt!==undefined)return false;
  if(t.writingSeconds>0&&t.studyPassed!==true)return false;
  if(t.writingCompletedAt!==undefined&&(!isInt(t.writingCompletedAt)||t.writingSeconds!==WRITING_SECONDS||t.writingCompletedAt<t.studyCompletedAt!||t.writingCompletedAt>w.cursorGameSeconds))return false;
  if(t.status==="studying"&&(t.studySeconds>=STUDY_SECONDS||t.studyReceiptId||t.writingSeconds!==0))return false;
  if(t.status==="awaiting-study-check"&&(t.studySeconds!==STUDY_SECONDS||t.studyReceiptId||t.writingSeconds!==0))return false;
  if(t.status==="studied"&&(t.studyPassed!==true||t.writingSeconds!==0))return false;
  if(t.status==="writing"&&(t.studyPassed!==true||t.writingSeconds>=WRITING_SECONDS))return false;
  if(t.status==="ready-to-inscribe"&&(t.studyPassed!==true||t.writingSeconds!==WRITING_SECONDS||t.writingCompletedAt===undefined))return false;
  if(t.status==="inscribed"){
   if(t.studyPassed!==true||t.studySeconds!==STUDY_SECONDS||t.writingSeconds!==WRITING_SECONDS||t.writingCompletedAt===undefined||!t.studyReceiptId||
     !t.inscriptionReceiptId||!id.safeParse(t.inscriptionReceiptId).success||inscriptionReceipts.has(t.inscriptionReceiptId))return false;
   inscriptionReceipts.add(t.inscriptionReceiptId);
  }
  if(t.status!=="inscribed"&&t.inscriptionReceiptId!==undefined)return false;
  if(t.status==="failed"&&t.studyPassed!==false)return false;
  if(t.status==="interrupted"&&(!["study","writing"].includes(t.interruptedPhase??"")||t.interruptedPhase==="study"&&(t.studySeconds!==0||t.studyReceiptId)||t.interruptedPhase==="writing"&&(t.studyPassed!==true||t.writingSeconds!==0)))return false;
  if(t.status!=="interrupted"&&t.interruptedPhase!==undefined)return false;
  if(active(t)){
   if(heroes.has(t.heroId)||t.volumeInput.sourceInstanceId===t.volumeInput.destinationBookInstanceId)return false;
   heroes.add(t.heroId);
   for(const item of [t.volumeInput.sourceInstanceId,t.volumeInput.destinationBookInstanceId]){if(holds.has(item))return false;holds.add(item);}
  }
 }
 return w.status!=="closed"||w.tasks.every(t=>!active(t));
}
/** Structural validation only; does not prove persisted authority. */
export function isStructurallyValidDowntimeWindow(w:DowntimeWindow):boolean{try{return validWindow(w);}catch{return false;}}
function matchQuote(input:WizardVolumeInscriptionInput,quote:WizardVolumeInscriptionQuote|null):quote is WizardVolumeInscriptionQuote{
 return !!quote&&isConfirmedWizardVolumeQuote(quote)&&quote.kind==="volume-inscription-preview"&&quote.executable===false&&
 quote.context.contextType==="gm_hero"&&stable(quote.context)===stable(input.context)&&
 quote.expectedInventoryRevision===input.expectedInventoryRevision&&quote.expectedGrimoireRevision===input.expectedGrimoireRevision&&quote.expectedVolumeRevision===input.expectedVolumeRevision&&
 quote.source.instanceId===input.sourceInstanceId&&quote.destination.bookInstanceId===input.destinationBookInstanceId&&quote.spell.id===input.spellId&&quote.source.consumesAt==="completed-writing";
}
function quoteStillValid(task:DowntimeTask,host:DowntimeHost):boolean{
 const q=host.readVolumeQuote(freeze(structuredClone(task.volumeInput)));
 return matchQuote(task.volumeInput,q)&&q.quoteFingerprint===task.volumeFingerprint&&q.stateFingerprint===task.volumeStateFingerprint;
}
function safeWorking(task:DowntimeTask,phase:Phase,from:number,to:number,context:DowntimeEvidenceContext,host:DowntimeHost):boolean{
 return quoteStillValid(task,host)&&host.verifyWorkingFacts(freeze(structuredClone(task)),phase,{from,to},context);
}
function previewUnchecked(raw:unknown,host:DowntimeHost):DowntimeProposal {
 const parsed=DowntimeRequestSchema.safeParse(raw);if(!parsed.success)return manual("invalid-request");
 const r=freeze(parsed.data),c=r.command,s=host.readCurrent({campaignId:r.campaignId,clockId:r.clockId,windowId:r.windowId});
 if(!s||s.authoritative!==true||s.campaignId!==r.campaignId||s.clockId!==r.clockId||s.windowId!==r.windowId||
 !isInt(s.clockRevision)||!isInt(s.gameSeconds)||!id.safeParse(s.activeGmUserId).success||!id.safeParse(s.callerUserId).success||
 !participantsValid(s.affectedParticipants)||!s.noConflictingRunOrActivity||!(s.phase==="scene"||s.phase==="between-sessions"))return manual("unverified-host-clock-or-phase");
 const w=s.window,owners=ownerIds(s.affectedParticipants),requestFingerprint=downtimeRequestFingerprint(r,s.callerUserId);
 if(!owners.includes(s.callerUserId)&&s.callerUserId!==s.activeGmUserId)return manual("not-current-participant");
 if(w&&(!validWindow(w)||w.campaignId!==r.campaignId||w.clockId!==r.clockId||w.windowId!==r.windowId||
 w.gmUserId!==s.activeGmUserId||s.windowFingerprint!==downtimeFingerprint(w)||
 stable(sortedParticipants(w.participants))!==stable(sortedParticipants(s.affectedParticipants))||
 w.cursorGameSeconds!==s.gameSeconds||w.clockRevision!==s.clockRevision))return manual("unverified-or-stale-window");
 if(!w&&s.windowFingerprint!==null)return manual("unverified-window");
 const replay=w?.receipts.find(a=>a.actionId===r.actionId);
 if(replay&&(replay.actorUserId!==s.callerUserId||replay.requestFingerprint!==requestFingerprint))return manual("conflicting-idempotency-key");
 const taskId="taskId" in c?c.taskId:null;
 const task=w?.tasks.find(t=>t.taskId===taskId);
 const newOwner=c.kind==="begin-study"?s.affectedParticipants.find(p=>p.heroId===c.volumeInput.context.entityId):undefined;
 // An interval/close/open affects the whole party; task changes affect one
 // owner. The host verifies current ACL and approvals bound to exact payload.
 const requiredOwners=c.kind==="advance"||c.kind==="open"||c.kind==="close"?owners:task?[task.ownerUserId]:newOwner?[newOwner.ownerUserId]:[];
 if(!requiredOwners.length||s.callerUserId!==s.activeGmUserId&&!requiredOwners.includes(s.callerUserId))return manual("missing-gm-or-owner-consent");
 const checkedApprovals=host.verifyAuthority(freeze({requestFingerprint,campaignId:r.campaignId,clockId:r.clockId,windowId:r.windowId,
 actorUserId:s.callerUserId,gmUserId:s.activeGmUserId,ownerUserIds:requiredOwners,expectedWindowRevision:r.expectedWindowRevision,
 expectedWindowFingerprint:r.expectedWindowFingerprint,expectedClockRevision:r.expectedClockRevision,expectedGameSeconds:r.expectedGameSeconds,command:c,replay:!!replay}));
 if(!checkedApprovals||!validApprovals(checkedApprovals,requestFingerprint,requiredOwners))return manual("missing-gm-or-owner-consent");
 const approvals=normalizeApprovals(checkedApprovals);
 if(replay)return stable(replay.approvals)===stable(approvals)?freeze({kind:"replay",executable:false,actionId:r.actionId,originalRevision:replay.revision,partyAdvanceSeconds:0}):manual("unverified-replay-approval");
 if(r.expectedClockRevision!==s.clockRevision||r.expectedGameSeconds!==s.gameSeconds||r.expectedWindowRevision!==(w?.revision??null)||
 r.expectedWindowFingerprint!==s.windowFingerprint)return manual("stale-clock-or-window");
 if(c.kind==="open"){
  if(w||!isInt(s.gameSeconds+c.budgetSeconds))return manual("window-already-exists-or-invalid-budget");
 }else if(!w||w.status!=="open")return manual("no-open-window");
 if(w&&w.receipts.length>=2047&&c.kind!=="close")return manual("window-receipt-capacity");
 const next:DowntimeWindow=w?structuredClone(w):{schemaVersion:1,ruleVersion:DOWNTIME_RULE_VERSION,campaignId:r.campaignId,
 clockId:r.clockId,windowId:r.windowId,gmUserId:s.activeGmUserId,status:"open",revision:0,startClockRevision:s.clockRevision,clockRevision:s.clockRevision,
 startGameSeconds:s.gameSeconds,cursorGameSeconds:s.gameSeconds,budgetSeconds:c.kind==="open"?c.budgetSeconds:0,
 participants:sortedParticipants(s.affectedParticipants).map(p=>({...p})),tasks:[],receipts:[]};
 if(w)next.revision=w.revision+1;
 const t=next.tasks.find(x=>x.taskId===taskId);
 const evidence=freeze({campaignId:r.campaignId,clockId:r.clockId,windowId:r.windowId,windowRevision:r.expectedWindowRevision,windowFingerprint:r.expectedWindowFingerprint,clockRevision:r.expectedClockRevision,gameSeconds:r.expectedGameSeconds,requestFingerprint});
 let delta=0;
 switch(c.kind){
 case "open":break;
 case "begin-study":{
  if(t||!newOwner||newOwner.ownerUserId!==c.volumeInput.context.ownerUserId||c.volumeInput.context.campaignId!==r.campaignId||
   next.tasks.some(a=>active(a)&&(a.heroId===newOwner.heroId||
   [a.volumeInput.sourceInstanceId,a.volumeInput.destinationBookInstanceId].some(i=>i===c.volumeInput.sourceInstanceId||i===c.volumeInput.destinationBookInstanceId))))return manual("conflicting-task-or-resource");
  const q=host.readVolumeQuote(c.volumeInput);if(!matchQuote(c.volumeInput,q))return manual("invalid-volume-quote");
  const fresh:DowntimeTask={taskId:c.taskId,heroId:newOwner.heroId,ownerUserId:newOwner.ownerUserId,volumeInput:structuredClone(c.volumeInput),
   volumeFingerprint:q.quoteFingerprint,volumeStateFingerprint:q.stateFingerprint,decipherReceiptId:c.decipherReceiptId,status:"studying",studySeconds:0,writingSeconds:0};
  const eligibility=host.verifyStudyEligibility(freeze(structuredClone(fresh)),evidence);
  if(!eligibility||!rankValid(eligibility.currentSkillRank)||!safeWorking(fresh,"study",s.gameSeconds,s.gameSeconds,evidence,host))return manual("decipher-study-or-resource-unverified");
  if(next.tasks.some(a=>a.heroId===fresh.heroId&&a.volumeInput.spellId===fresh.volumeInput.spellId&&a.studyPassed===false&&eligibility.currentSkillRank<(a.studyCheckRank??Infinity)+1))return manual("study-retry-rank-required");
  if(next.budgetSeconds-(s.gameSeconds-next.startGameSeconds)<STUDY_SECONDS)return manual("insufficient-window-budget");
  next.tasks.push(fresh);break;
 }
 case "advance":{
  const end=s.gameSeconds+c.seconds;
  if(!isInt(end)||!isInt(s.clockRevision+1)||end-next.startGameSeconds>next.budgetSeconds)return manual("interval-exceeds-budget");
  if(next.tasks.some(a=>a.status==="awaiting-study-check"))return manual("study-check-pending");
  for(const a of next.tasks){
   if(active(a)&&!quoteStillValid(a,host))return manual("held-resource-unverified");
   const phase=a.status==="studying"?"study":a.status==="writing"?"writing":null;
   if(!phase)continue;
   const remaining=phase==="study"?STUDY_SECONDS-a.studySeconds:WRITING_SECONDS-a.writingSeconds;
   if(c.seconds>remaining||!safeWorking(a,phase,s.gameSeconds,end,evidence,host))return manual("work-boundary-or-interruption");
  }
  for(const a of next.tasks){
   if(a.status==="studying"){a.studySeconds+=c.seconds;if(a.studySeconds===STUDY_SECONDS){a.status="awaiting-study-check";a.studyCompletedAt=end;}}
   else if(a.status==="writing"){a.writingSeconds+=c.seconds;if(a.writingSeconds===WRITING_SECONDS){a.status="ready-to-inscribe";a.writingCompletedAt=end;}}
  }
  delta=c.seconds;next.cursorGameSeconds=end;next.clockRevision=s.clockRevision+1;break;
 }
 case "interrupt":{
  if(!t||!(t.status==="studying"||t.status==="writing"||t.status==="awaiting-study-check"))return manual("task-not-interruptible");
  const phase=t.status==="writing"?"writing":"study";
  if(phase==="writing"){t.writingSeconds=0;delete t.writingCompletedAt;}
  else {t.studySeconds=0;delete t.studyCompletedAt;}
  t.status="interrupted";t.interruptedPhase=phase;break;
 }
 case "resume":{
  if(!t||t.status!=="interrupted"||!t.interruptedPhase)return manual("task-not-interrupted");
  const phase=t.interruptedPhase,need=phase==="study"?STUDY_SECONDS:WRITING_SECONDS;
  if(next.budgetSeconds-(s.gameSeconds-next.startGameSeconds)<need||
    !safeWorking(t,phase,s.gameSeconds,s.gameSeconds,evidence,host))return manual("resume-unverified");
  if(phase==="study"){
   const eligibility=host.verifyStudyEligibility(freeze(structuredClone(t)),evidence);
   if(!eligibility||!rankValid(eligibility.currentSkillRank))return manual("resume-unverified");
  }
  t.status=phase==="study"?"studying":"writing";delete t.interruptedPhase;break;
 }
 case "settle-study":{
  if(!t||t.status!=="awaiting-study-check"||t.studyCompletedAt!==s.gameSeconds||
   next.tasks.some(a=>a.studyReceiptId===c.studyReceiptId)||!quoteStillValid(t,host))return manual("study-evidence-unavailable");
  const result=host.verifyStudyCheck(freeze(structuredClone(t)),c.studyReceiptId,evidence);
  if(!result||result.receiptId!==c.studyReceiptId||typeof result.passed!=="boolean"||!rankValid(result.skillRank))return manual("study-evidence-unverified");
  t.studyReceiptId=c.studyReceiptId;t.studyPassed=result.passed;t.studyCheckRank=result.skillRank;t.status=result.passed?"studied":"failed";break;
 }
 case "begin-writing":{
  if(!t||t.status!=="studied"||t.studyPassed!==true||!t.studyReceiptId||
   next.budgetSeconds-(s.gameSeconds-next.startGameSeconds)<WRITING_SECONDS||!safeWorking(t,"writing",s.gameSeconds,s.gameSeconds,evidence,host))return manual("writing-unverified-or-insufficient-budget");
  t.status="writing";break;
 }
 case "complete-inscription":{
  if(!t||t.status!=="ready-to-inscribe"||t.studyPassed!==true||t.writingSeconds!==WRITING_SECONDS||t.writingCompletedAt===undefined||
   next.tasks.some(a=>a.inscriptionReceiptId===c.inscriptionReceiptId)||!quoteStillValid(t,host)||
   !host.verifyInscriptionCompletion?.(freeze(structuredClone(t)),c.inscriptionReceiptId,evidence))return manual("inscription-completion-unverified");
  t.status="inscribed";t.inscriptionReceiptId=c.inscriptionReceiptId;break;
 }
 case "cancel-task":{
  if(!t||!active(t))return manual("task-not-active");
  t.status="cancelled";delete t.interruptedPhase;break;
 }
 case "close":{
  for(const a of next.tasks)if(active(a)){a.status="cancelled";delete a.interruptedPhase;}
  next.status="closed";break;
 }
 }
 next.receipts.push({actionId:r.actionId,actorUserId:s.callerUserId,requestFingerprint,revision:next.revision,partySeconds:delta,approvals});
 if(!validWindow(next))return manual("invalid-proposed-window");
 const holds=next.tasks.filter(active).map(t=>({taskId:t.taskId,heroId:t.heroId,sourceInstanceId:t.volumeInput.sourceInstanceId,destinationBookInstanceId:t.volumeInput.destinationBookInstanceId}));
 const proposal:Preview=freeze({kind:"transition",executable:false,requestFingerprint,previousWindowFingerprint:s.windowFingerprint,next,nextWindowFingerprint:downtimeFingerprint(next),
 clock:{expectedRevision:s.clockRevision,nextRevision:next.clockRevision,beforeSeconds:s.gameSeconds,afterSeconds:next.cursorGameSeconds,partyAdvanceSeconds:delta},
 readyTaskIds:next.tasks.filter(t=>t.status==="ready-to-inscribe").map(t=>t.taskId),heldResources:holds});
 proposals.add(proposal);return proposal;
}
export function proposeWizardDowntime(raw:unknown,host:DowntimeHost):DowntimeProposal{
 try{return previewUnchecked(raw,host);}catch{return manual("invalid-authoritative-input");}
}
export function isConfirmedDowntimeProposal(value:object):boolean{return proposals.has(value);}
/** All public responses remain manual until B2 atomic persistence is mounted. */
export function publicDowntimeProposal(result:DowntimeProposal){void result;return neutral;}
