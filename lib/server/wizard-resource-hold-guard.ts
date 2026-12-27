/** Pure proposal for the experimental hero-row guard. NO acquire/release
 * service is installed. Even a valid proposal cannot reserve a resource
 * because Arena/Lobby/session snapshot, B2 clock and C2 are not covered yet. */
import {downtimeFingerprint,isStructurallyValidDowntimeWindow,type DowntimeWindow} from "./wizard-downtime-lifecycle";
import {isConfirmedWizardVolumeQuote,type WizardVolumeInscriptionQuote} from "./wizard-spellbook-volumes";
type Input={
 window:DowntimeWindow;windowFingerprint:string;sessionId:string|null;sessionRevision:number|null;heroRevision:number;
 ledgerFingerprint:string;taskId:string;volumeQuote:WizardVolumeInscriptionQuote;
 clockMode?:"session"|"campaign";
 /** Authoritative proof must be derived under Tier 2, not client JSON. */
 currentRecordsVerifiedByHost:boolean;
};
const hex=/^[a-f0-9]{64}$/;
const rev=(n:number)=>Number.isSafeInteger(n)&&n>=0&&n<2147483647;
export function proposeWizardResourceGuard(input:Readonly<Input>){
 try{
  const {window:w,volumeQuote:q,taskId}=input,t=w.tasks.find(t=>t.taskId===taskId);
  const mode=input.clockMode??"session";
  const clockMatches=mode==="session"
   ? typeof input.sessionId==="string"&&input.sessionId.length>0&&w.clockId===input.sessionId&&typeof input.sessionRevision==="number"&&rev(input.sessionRevision)
   : w.clockId===`campaign:${w.campaignId}`&&(input.sessionId===null?input.sessionRevision===null:typeof input.sessionId==="string"&&input.sessionId.length>0&&typeof input.sessionRevision==="number"&&rev(input.sessionRevision));
  if(!input.currentRecordsVerifiedByHost||!isStructurallyValidDowntimeWindow(w)||!isConfirmedWizardVolumeQuote(q)||q.executable!==false||w.status!=="open"||
   !clockMatches||w.campaignId!==q.context.campaignId||q.context.contextType!=="gm_hero"||
   downtimeFingerprint(w)!==input.windowFingerprint||!hex.test(input.ledgerFingerprint)||!rev(input.heroRevision)||!rev(w.revision)||
   !t||t.status!=="studying"||t.studySeconds!==0||t.writingSeconds!==0||
   t.heroId!==q.context.entityId||t.ownerUserId!==q.context.ownerUserId||t.volumeInput.context.campaignId!==w.campaignId||
   t.volumeInput.sourceInstanceId!==q.source.instanceId||t.volumeInput.destinationBookInstanceId!==q.destination.bookInstanceId||
   t.volumeInput.spellId!==q.spell.id||t.volumeFingerprint!==q.quoteFingerprint||t.volumeStateFingerprint!==q.stateFingerprint||
   t.volumeInput.expectedVolumeRevision!==q.expectedVolumeRevision||t.volumeInput.expectedInventoryRevision!==q.expectedInventoryRevision||
   t.volumeInput.expectedGrimoireRevision!==q.expectedGrimoireRevision)return null;
  const data={campaignId:w.campaignId,heroId:t.heroId,ownerUserId:t.ownerUserId,sessionId:input.sessionId,windowId:w.windowId,ledgerHeroId:t.heroId,taskId,
   expectedWindowRevision:w.revision,expectedSessionRevision:input.sessionRevision??0,expectedHeroRevision:input.heroRevision,
   expectedInventoryRevision:q.expectedInventoryRevision,expectedGrimoireRevision:q.expectedGrimoireRevision,expectedVolumeRevision:q.expectedVolumeRevision,
   ledgerFingerprint:input.ledgerFingerprint,volumeQuoteFingerprint:q.quoteFingerprint,volumeStateFingerprint:q.stateFingerprint,
   sourceInstanceId:q.source.instanceId,sourceItemId:q.source.itemId,destinationBookInstanceId:q.destination.bookInstanceId,destinationBookItemId:q.destination.bookItemId,
   wizardCircle:q.spell.wizardCircle,firstPage:q.destination.firstPage,lastPage:q.destination.lastPage};
  return Object.freeze({kind:"experimental-hero-row-guard-draft" as const,executable:false,reservationActive:false,acquireEnabled:false,
   coverage:"hero-row-only" as const,guardFields:Object.freeze(data)});
 }catch{return null;}
}
