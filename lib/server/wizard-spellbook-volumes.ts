/**
 * MCP Grimório P2 C1: physical volume provenance and pure inscription quote.
 * Not mounted in existing CharacterGrimoire writers, tools or DB schema.
 * Does not learn, prepare, roll, spend, reserve, change time or mutate builds.
 * Inputs are validated against one authorized host snapshot; future C2 must
 * lock and re-read it, with proof of downtime/study/writing before any debit.
 */
import {createHash} from "node:crypto";
import {findCompendiumEntry} from "@/lib/data/compendium/query";
import {composeScroll} from "@/lib/data/compendium/compose";
import type {InventoryItemInstance,SpellEntry} from "@/lib/data/compendium/schema";
import {summarizeBuild} from "@/lib/game/build-character";
import {effectiveCasterProgressions} from "@/lib/game/multiclass";
import {defaultGrimoireListId,parseGrimoireCircleKey} from "@/lib/game/grimoire-view";
import {listArcaneLevelsForSpell,parseScrollItemId} from "@/lib/rules/anyspell";
import {canonicalizeSpellId,isNonPlayableSpellGlossaryId} from "@/lib/rules/spells/canonical-id";
import type {CharacterBuild} from "@/lib/rules/types";

/** Revised v3.5 SRD, equipment (blank wizard spellbook), Arcane Spells
 * (writing a new spell), Wondrous Items (Blessed Book). Canonical item IDs
 * rather than arbitrary display names or a blanket "owns Blessed Book" check. */
const BOOKS={
  "spellbook-wizards-blank":{capacityPages:100,inkCostCpPerPage:10000},
  "blessed-book":{capacityPages:1000,inkCostCpPerPage:0},
} as const;
type BookItemId=keyof typeof BOOKS;
export const SPELLBOOK_VOLUME_RULE_VERSION="srd-3.5-spellbook-volumes-v1" as const;
export interface SpellbookContext {
  contextType:"global"|"gm_hero";
  entityId:string;
  ownerUserId:string;
  campaignId?:string;
}
type Provenance =
  | {kind:"initial"|"level-up"; receiptId:string}
  | {kind:"scroll-copy";receiptId:string;sourceInstanceId:string;sourceItemId:string}
  | {kind:"legacy-import";receiptId:string};
/** Separate physical copies may exist in different books; repertoire is the
 * canonical union. Never infer a physical copy from a legacy spellbook ID. */
export interface PhysicalSpellbookEntry {
  spellId:string;
  progressionId:"wizard";
  circle:number;
  firstPage:number;
  pageCount:number;
  provenance:Provenance;
}
export interface PhysicalSpellbookVolume {
  bookInstanceId:string;
  bookItemId:BookItemId;
  /** Host receipt proving volume and initial contents reconciled. */
  reconciliationReceiptId:string;
  entries:readonly PhysicalSpellbookEntry[];
}
export interface SpellbookVolumesV1 {
  schemaVersion:1;
  ruleVersion:typeof SPELLBOOK_VOLUME_RULE_VERSION;
  context:SpellbookContext;
  revision:number;
  /** These legacy spells remain in the old repertoire, unassigned to any
   * physical volume; no new inscription until they are reconciled. */
  unresolvedLegacySpellIds:readonly string[];
  volumes:readonly PhysicalSpellbookVolume[];
}
export interface VerifiedWrittenScrollCircle {
  /** Structured authoritative purchase/source receipt, never price/free text
   * or caller assertions. Required if arcane source circles differ by list. */
  sourceInstanceId:string;
  sourceItemId:string;
  spellId:string;
  arcaneListId:string;
  circle:number;
  receiptId:string;
}
export interface AuthorizedSpellbookSnapshot {
  context:SpellbookContext;
  build:CharacterBuild;
  volumes:SpellbookVolumesV1|null;
  /** Current ACL/ownership and policy checked by host. No DTO authorization. */
  authorized:boolean;
  /** Host has verified the persisted reconciliation/entry receipts in this
   * exact context (including physical ownership and provenance links).
   * Presence of a string receipt ID alone never grants this verdict. */
  provenanceVerified:boolean;
  /** Optional structured evidence for a source whose arcane circle is ambiguous. */
  writtenScrollProofs?:readonly VerifiedWrittenScrollCircle[];
}
export interface SpellbookQuoteHost {
  /** Future endpoint reads current context under its existing authorization;
   * no hydration of ambiguous inventory or contents from player-provided data. */
  readCurrent(context:Readonly<SpellbookContext>):AuthorizedSpellbookSnapshot|null;
}
export interface WizardVolumeInscriptionInput {
  context:SpellbookContext;
  expectedInventoryRevision:number;
  expectedGrimoireRevision:number;
  expectedVolumeRevision:number;
  sourceInstanceId:string;
  destinationBookInstanceId:string;
  spellId:string;
}
type Neutral={status:"manual-required";messagePt:string};
const neutral:Neutral=Object.freeze({status:"manual-required",messagePt:"É necessário validar a fonte escrita e o livro de destino antes de iniciar a inscrição."});
type Manual={kind:"manual";reason:string;public:Neutral};
export type WizardVolumeInscriptionQuote={
  kind:"volume-inscription-preview"; executable:false;
  context:SpellbookContext;
  expectedInventoryRevision:number;expectedGrimoireRevision:number;expectedVolumeRevision:number;
  /** Internal only. Never publish raw hash/provenance/hidden inventory. */
  stateFingerprint:string;quoteFingerprint:string;
  destination:{bookInstanceId:string;bookItemId:BookItemId;capacityPages:number;usedBefore:number;usedAfter:number;firstPage:number;lastPage:number;inkCostCp:number};
  source:{instanceId:string;itemId:string;spellId:string;school:string;sourceCircle:number;casterLevel:number;consumesAt:"completed-writing"};
  spell:{id:string;namePt:string;wizardCircle:number;pageCount:number;progressionId:"wizard";currentlyPreparableByCircle:boolean};
  /** Physical footprint and cost only. Study/decipher/time reservation are
   * C2/B; this quote is not evidence of completion or permission to learn. */
  prerequisites:{decipherAndStudyVerified:false;writingTimeVerified:false;manualOnly:true};
  public:Neutral;
};
type Result=WizardVolumeInscriptionQuote|Manual;
const manual=(reason:string):Manual=>({kind:"manual",reason,public:neutral});
const sealed=new WeakSet<object>();
function freeze<T>(v:T):T{if(v&&typeof v==="object"&&!Object.isFrozen(v)){Object.freeze(v);Object.values(v).forEach(freeze);}return v;}
function stable(v:unknown):string{
  if(v===undefined)return "undefined";
  if(v===null||typeof v!=="object")return JSON.stringify(v);
  if(Array.isArray(v))return "["+v.map(stable).join(",")+"]";
  const o=v as Record<string,unknown>;
  return "{"+Object.keys(o).filter(k=>o[k]!==undefined).sort().map(k=>JSON.stringify(k)+":"+stable(o[k])).join(",")+"}";
}
const hash=(v:unknown)=>createHash("sha256").update(stable(v)).digest("hex");
const revision=(v:unknown):v is number=>Number.isSafeInteger(v)&&typeof v==="number"&&v>=0&&v<Number.MAX_SAFE_INTEGER;
export function wizardSpellPages(circle:number):number|null{
  return Number.isSafeInteger(circle)&&circle>=0&&circle<=9?Math.max(1,circle):null;
}
function sameContext(a:SpellbookContext,b:SpellbookContext):boolean{
  return !!a&&!!b&&a.contextType===b.contextType&&a.entityId===b.entityId&&a.ownerUserId===b.ownerUserId&&a.campaignId===b.campaignId&&
    !!a.entityId&&!!a.ownerUserId&&(a.contextType==="global"?!a.campaignId:a.contextType==="gm_hero"&&!!a.campaignId);
}
function canonicalWizardSpell(id:string,pilotOnly=false):SpellEntry|null{
  const canonical=canonicalizeSpellId(id),entry=findCompendiumEntry(canonical,"spell");
  // First tranche is SRD only. Special source/learning restrictions in
  // supplemental lists require separately verified rules, not a guessed fee.
  if(entry?.kind!=="spell"||entry.id!==canonical||pilotOnly&&(entry.ruleset!=="srd-3.5"||entry.editionScope!=="core"||entry.tags.includes("sanctified"))||isNonPlayableSpellGlossaryId(canonical)||
    wizardSpellPages(entry.levelsByList.wizard??-1)===null)return null;
  return entry;
}
function exactInventory(build:CharacterBuild,id:string,context:SpellbookContext):InventoryItemInstance|null{
  const matches=build.inventoryInstances?.filter(i=>i.instanceId===id)??[];
  if(matches.length!==1)return null;
  const i=matches[0]!;
  // Identification first, without inspecting item ID or school. A stack is
  // not an individually addressable physical book/scroll in this first slice.
  if(i.identified!==true||i.quantity!==1||i.boundSlot||i.campaignArtifact||
    (context.contextType==="global"&&i.campaignId)||(i.campaignId&&i.campaignId!==context.campaignId))return null;
  return i;
}
function bookRule(id:string){
  if(!Object.prototype.hasOwnProperty.call(BOOKS,id))return null;
  const def=findCompendiumEntry(id,id==="blessed-book"?"magic-item":"goods");
  if(!def||def.id!==id||def.ruleset!=="srd-3.5"||def.editionScope!=="core")return null;
  return BOOKS[id as BookItemId];
}
function validProvenance(p:Provenance):boolean{
  if(!p?.receiptId)return false;
  if(p.kind==="scroll-copy")return !!p.sourceInstanceId&&!!p.sourceItemId;
  return p.kind==="initial"||p.kind==="level-up"||p.kind==="legacy-import";
}
type VolumeInspection={volume:PhysicalSpellbookVolume;occupied:Set<number>;capacity:number;inkPerPage:number};
function inspectVolume(build:CharacterBuild,context:SpellbookContext,volume:PhysicalSpellbookVolume):VolumeInspection|null{
  const inv=exactInventory(build,volume.bookInstanceId,context);
  if(!inv||inv.itemId!==volume.bookItemId||!volume.reconciliationReceiptId||!Array.isArray(volume.entries))return null;
  const rule=bookRule(inv.itemId);if(!rule)return null;
  const occupied=new Set<number>(),spellIds=new Set<string>();
  for(const entry of volume.entries){
    const spell=canonicalWizardSpell(entry.spellId);
    if(!spell||spell.id!==entry.spellId||entry.progressionId!=="wizard"||entry.circle!==spell.levelsByList.wizard||
      entry.pageCount!==wizardSpellPages(entry.circle)||!Number.isSafeInteger(entry.firstPage)||entry.firstPage<1||
      entry.firstPage+entry.pageCount-1>rule.capacityPages||!validProvenance(entry.provenance)||spellIds.has(spell.id))return null;
    spellIds.add(spell.id);
    for(let p=entry.firstPage;p<entry.firstPage+entry.pageCount;p++){
      if(occupied.has(p))return null;occupied.add(p);
    }
  }
  return {volume,occupied,capacity:rule.capacityPages,inkPerPage:rule.inkCostCpPerPage};
}
function inspectLedger(s:AuthorizedSpellbookSnapshot):Map<string,VolumeInspection>|null{
  const b=s.build,l=s.volumes;
  if(!l||l.schemaVersion!==1||l.ruleVersion!==SPELLBOOK_VOLUME_RULE_VERSION||!sameContext(l.context,s.context)||!revision(l.revision)||
    !Array.isArray(l.unresolvedLegacySpellIds)||l.unresolvedLegacySpellIds.length!==0||!Array.isArray(l.volumes)||
    !Array.isArray(b.grimoire?.spellbook)||!Array.isArray(b.inventoryInstances))return null;
  const byId=new Map<string,VolumeInspection>(),written=new Set<string>();
  for(const volume of l.volumes){
    if(byId.has(volume.bookInstanceId))return null;
    const inspection=inspectVolume(b,s.context,volume);if(!inspection)return null;
    byId.set(volume.bookInstanceId,inspection);
    for(const entry of volume.entries)written.add(entry.spellId);
  }
  // Legacy repertoire is never rewritten here; explicit reconciliation must
  // match its canonical union, including existing backups across volumes.
  const canon=new Set(b.grimoire!.spellbook!.map(id=>canonicalizeSpellId(id)));
  if([...canon].some(id=>!canonicalWizardSpell(id))||written.size!==canon.size||[...written].some(id=>!canon.has(id)))return null;
  // Existing slot loadouts may encode unassigned legacy knowledge. Don't
  // silently reinterpret another class's prepared slots or write over them.
  const progressions=effectiveCasterProgressions(b),defaultList=defaultGrimoireListId(b,progressions);
  const knownWizard=(id:string)=>{const c=canonicalizeSpellId(id);return c==="read-magic"||canon.has(c);};
  const prepared=b.grimoire?.preparedSpells;
  if(prepared){
    for(const [k,spells] of Object.entries(prepared)){
      const parsed=parseGrimoireCircleKey(k,defaultList);
      if(!parsed||!Array.isArray(spells)||parsed.listId==="wizard"&&spells.some(id=>!knownWizard(id)))return null;
    }
  }else if(b.spells.length&&(progressions.length!==1||b.spells.some(id=>!knownWizard(id))))return null;
  return byId;
}
function firstContiguousFree(inspection:VolumeInspection,pages:number):number|null{
  let previous=0;
  for(let p=1;p<=inspection.capacity;p++){
    previous=inspection.occupied.has(p)?0:previous+1;
    if(previous===pages)return p-pages+1;
  }
  return null;
}
function resolveSource(s:AuthorizedSpellbookSnapshot,source:InventoryItemInstance,spell:SpellEntry):WizardVolumeInscriptionQuote["source"]|null{
  const parsed=parseScrollItemId(source.itemId);
  if(!parsed||parsed.tradition!=="arcane"||canonicalizeSpellId(parsed.spellId)!==spell.id||
    source.charges!==1||source.maxCharges!==undefined&&source.maxCharges!==1)return null;
  const levels=listArcaneLevelsForSpell(spell.levelsByList),circles=new Set(levels.map(v=>v.circle));
  if(!levels.length)return null;
  const proofs=(s.writtenScrollProofs??[]).filter(p=>p.sourceInstanceId===source.instanceId);
  let circle:number;
  if(proofs.length){
    if(proofs.length!==1)return null;
    const proof=proofs[0]!;
    if(proof.sourceItemId!==source.itemId||canonicalizeSpellId(proof.spellId)!==spell.id||!proof.receiptId||
      !levels.some(l=>l.listId===proof.arcaneListId&&l.circle===proof.circle))return null;
    circle=proof.circle;
  }else{
    // The existing item ID encodes spell/tradition/CL, not source circle.
    // Never parse a free-text resolved label or infer a circle from price.
    if(circles.size!==1)return null;
    circle=[...circles][0]!;
  }
  // First pilot only copies an exact same-circle arcane written source.
  // Copying a lower/different-list circle into Wizard's native list requires
  // separate study/DC adjudication; no free downgrade.
  if(circle!==spell.levelsByList.wizard)return null;
  try {
    const canonical=composeScroll(spell,{tradition:"arcane",spellLevel:circle,casterLevel:parsed.casterLevel});
    if(canonical.composedId!==source.itemId)return null;
  }catch{return null;}
  return {instanceId:source.instanceId,itemId:source.itemId,spellId:spell.id,school:spell.school,sourceCircle:circle,casterLevel:parsed.casterLevel,consumesAt:"completed-writing"};
}
function lockedSnapshot(input:WizardVolumeInscriptionInput,host:SpellbookQuoteHost):AuthorizedSpellbookSnapshot|null{
  const s=host.readCurrent(freeze(structuredClone(input.context)));
  if(!s?.authorized||!s.provenanceVerified||!sameContext(s.context,input.context)||s.build.id!==s.context.entityId||s.build.ownerId!==s.context.ownerUserId||
    !revision(input.expectedInventoryRevision)||!revision(input.expectedGrimoireRevision)||!revision(input.expectedVolumeRevision)||
    s.build.shopRevision!==input.expectedInventoryRevision||s.build.grimoire?.revision!==input.expectedGrimoireRevision||
    s.volumes?.revision!==input.expectedVolumeRevision)return null;
  return freeze(structuredClone(s));
}
function quoteWizardVolumeInscriptionUnchecked(input:WizardVolumeInscriptionInput,host:SpellbookQuoteHost):Result{
  const s=lockedSnapshot(input,host);if(!s)return manual("unverified-context-or-revision");
  const b=s.build;
  // Do not examine the spell or volume contents before confirming the
  // explicitly selected visible source and destination instances.
  const sourceItem=exactInventory(b,input.sourceInstanceId,s.context),destinationItem=exactInventory(b,input.destinationBookInstanceId,s.context);
  if(!sourceItem||!destinationItem||sourceItem.instanceId===destinationItem.instanceId)return manual("unavailable-written-source-or-volume");
  const ledger=inspectLedger(s);if(!ledger)return manual("unreconciled-physical-spellbook");
  const selected=ledger.get(input.destinationBookInstanceId);
  if(!selected||selected.volume.bookItemId!==destinationItem.itemId)return manual("unverified-destination-volume");
  const progression=effectiveCasterProgressions(b).filter(p=>p.listId==="wizard"&&p.sourceClassId==="wizard"&&p.caster==="arcane"&&p.casting==="prepared");
  if(progression.length!==1||progression[0]!.casterLevel<1)return manual("wizard-progression-required");
  const spell=canonicalWizardSpell(input.spellId,true);
  if(!spell||b.wizardProhibitedSchools?.some(x=>x.trim().toLowerCase()===spell.school.toLowerCase()))return manual("spell-not-eligible");
  // The owned scroll must contain exactly that canonical spell, not merely
  // match an unknown catalog request; no consumption or free catalogue copy.
  const source=resolveSource(s,sourceItem,spell);if(!source)return manual("unavailable-written-source-or-volume");
  if(b.grimoire!.spellbook!.some(id=>canonicalizeSpellId(id)===spell.id))return manual("already-in-repertoire");
  const wizardCircle=spell.levelsByList.wizard!,pages=wizardSpellPages(wizardCircle)!;
  const firstPage=firstContiguousFree(selected,pages);
  if(firstPage===null)return manual("insufficient-contiguous-pages");
  const inkCostCp=selected.inkPerPage*pages;
  if(!Number.isSafeInteger(b.goldCp)||b.goldCp!<inkCostCp||b.goldCp!<0)return manual("unverified-ink-budget");
  // Full authoritative snapshot avoids an omitted inventory field/revision
  // or source proof changing under a quote. Internal hash is never a public
  // proof of permission. C2 must re-lock and revalidate before applying.
  const stateFingerprint=hash(s);
  const destination={bookInstanceId:destinationItem.instanceId,bookItemId:selected.volume.bookItemId,capacityPages:selected.capacity,usedBefore:selected.occupied.size,
    usedAfter:selected.occupied.size+pages,firstPage,lastPage:firstPage+pages-1,inkCostCp};
  const result={kind:"volume-inscription-preview",executable:false,context:s.context,expectedInventoryRevision:input.expectedInventoryRevision,
    expectedGrimoireRevision:input.expectedGrimoireRevision,expectedVolumeRevision:input.expectedVolumeRevision,stateFingerprint,
    destination,source,spell:{id:spell.id,namePt:spell.namePt,wizardCircle,pageCount:pages,progressionId:"wizard",currentlyPreparableByCircle:progression[0]!.maxUnlockedCircle>=wizardCircle},
    prerequisites:{decipherAndStudyVerified:false,writingTimeVerified:false,manualOnly:true},public:neutral} as const;
  const quote=freeze({...result,quoteFingerprint:hash(result)});sealed.add(quote);return quote;
}
export function quoteWizardVolumeInscription(input:WizardVolumeInscriptionInput,host:SpellbookQuoteHost):Result{
  try{return quoteWizardVolumeInscriptionUnchecked(input,host);}catch{return manual("invalid-or-unavailable-physical-state");}
}
/** Re-evaluate a receipt fetched by the future service from authoritative
 * storage, never a client-provided fingerprint. Does not execute. */
export function revalidateWizardVolumeQuote(input:WizardVolumeInscriptionInput,previous:Pick<WizardVolumeInscriptionQuote,"stateFingerprint"|"quoteFingerprint">,host:SpellbookQuoteHost):Result{
  const next=quoteWizardVolumeInscription(input,host);
  return next.kind==="volume-inscription-preview"&&next.stateFingerprint===previous.stateFingerprint&&next.quoteFingerprint===previous.quoteFingerprint?next:manual("stale-physical-quote");
}
export function isConfirmedWizardVolumeQuote(v:object):boolean{return sealed.has(v);}
/** Narrow authorized preview; no source/provenance/ID/hash from a failed or
 * unidentified request. A public caller cannot turn a DTO into a quote seal. */
export function publicWizardVolumeQuote(result:Result){
  if(result.kind==="manual"||!isConfirmedWizardVolumeQuote(result))return neutral;
  return {status:"manual-preview" as const,spell:result.spell,destination:{capacityPages:result.destination.capacityPages,usedBefore:result.destination.usedBefore,
    usedAfter:result.destination.usedAfter,firstPage:result.destination.firstPage,lastPage:result.destination.lastPage,inkCostCp:result.destination.inkCostCp},
    source:{sourceCircle:result.source.sourceCircle,school:result.source.school,casterLevel:result.source.casterLevel,consumesAt:result.source.consumesAt},
    prerequisites:result.prerequisites};
}

/** C1B explicit legacy reconciliation. No origin/capacity inference, no item or
 * repertoire mutation. The host must persist and verify the distinct owner/GM
 * attestation receipt before this mapping becomes provenance. First slice
 * maps one copy of each already-known spell only; backups remain manual. */
export interface LegacyVolumeLayoutInput {
 books:readonly {bookInstanceId:string;entries:readonly {spellId:string;firstPage:number}[]}[];
}
export interface LegacyVolumeLayoutPreview {
 executable:false;ledger:SpellbookVolumesV1;bookFingerprint:string;ledgerFingerprint:string;
}
export function deriveLegacyVolumeLayout(build:CharacterBuild,context:SpellbookContext,layout:LegacyVolumeLayoutInput,receiptId:string):LegacyVolumeLayoutPreview|null{
 try{
  if(context.contextType!=="gm_hero"||!context.campaignId||build.id!==context.entityId||build.ownerId!==context.ownerUserId||Object.keys(layout).some(k=>k!=="books")||
    !receiptId||!Array.isArray(layout.books)||layout.books.length<1||layout.books.length>100||
    effectiveCasterProgressions(build).filter(p=>p.listId==="wizard"&&p.sourceClassId==="wizard"&&p.caster==="arcane"&&p.casting==="prepared").length!==1||
    !Array.isArray(build.grimoire?.spellbook))return null;
  const known=build.grimoire.spellbook.map(canonicalizeSpellId);
  if(new Set(known).size!==known.length||known.some(id=>{const spell=canonicalWizardSpell(id);return !spell||build.wizardProhibitedSchools?.some(s=>s.trim().toLowerCase()===spell.school.toLowerCase());}))return null;
  const seenBooks=new Set<string>(),seenSpells=new Set<string>(),books:InventoryItemInstance[]=[],volumes:PhysicalSpellbookVolume[]=[];
  for(const b of layout.books){
   if(!b.bookInstanceId||Object.keys(b).some(k=>k!=="bookInstanceId"&&k!=="entries")||seenBooks.has(b.bookInstanceId)||!Array.isArray(b.entries)||b.entries.length>1000)return null;
   const item=exactInventory(build,b.bookInstanceId,context);
   if(!item||!bookRule(item.itemId))return null;
   seenBooks.add(b.bookInstanceId);books.push(structuredClone(item));const entries:PhysicalSpellbookEntry[]=[];
   for(const e of b.entries){
    const spell=canonicalWizardSpell(e.spellId);
    if(Object.keys(e).some(k=>k!=="spellId"&&k!=="firstPage")||!spell||spell.id!==e.spellId||!known.includes(spell.id)||seenSpells.has(spell.id)||!Number.isSafeInteger(e.firstPage)||e.firstPage<1)return null;
    const circle=spell.levelsByList.wizard!,pageCount=wizardSpellPages(circle)!;
    seenSpells.add(spell.id);
    entries.push({spellId:spell.id,progressionId:"wizard",circle,firstPage:e.firstPage,pageCount,provenance:{kind:"legacy-import",receiptId}});
   }
   volumes.push({bookInstanceId:b.bookInstanceId,bookItemId:item.itemId as BookItemId,reconciliationReceiptId:receiptId,entries:entries.sort((a,b)=>a.firstPage-b.firstPage)});
  }
  if(seenSpells.size!==known.length)return null;
  const ledger:SpellbookVolumesV1={schemaVersion:1,ruleVersion:SPELLBOOK_VOLUME_RULE_VERSION,context:structuredClone(context),revision:1,unresolvedLegacySpellIds:[],volumes:volumes.sort((a,b)=>a.bookInstanceId.localeCompare(b.bookInstanceId))};
  if(!inspectLedger({context,build,volumes:ledger,authorized:true,provenanceVerified:false}))return null;
  return freeze({executable:false,ledger,ledgerFingerprint:hash(ledger),bookFingerprint:hash({context,books:books.sort((a,b)=>a.instanceId.localeCompare(b.instanceId))})});
 }catch{return null;}
}

/** Logical hold intent, explicitly NOT a reservation; cannot consume, block,
 * claim pages, learn or start time. B2b must enforce all writers before any
 * actual hold exists. A fake/serialized quote cannot mint even this intent. */
export function previewUnreservedVolumeHold(quote:WizardVolumeInscriptionQuote){
 if(!isConfirmedWizardVolumeQuote(quote))return null;
 return freeze({kind:"unreserved-hold-preview" as const,executable:false,reservationActive:false,
  context:structuredClone(quote.context),quoteFingerprint:quote.quoteFingerprint,stateFingerprint:quote.stateFingerprint,
  sourceInstanceId:quote.source.instanceId,destinationBookInstanceId:quote.destination.bookInstanceId,
  firstPage:quote.destination.firstPage,lastPage:quote.destination.lastPage,inkCostCp:quote.destination.inkCostCp,
  inventoryRevision:quote.expectedInventoryRevision,grimoireRevision:quote.expectedGrimoireRevision,volumeRevision:quote.expectedVolumeRevision,
 });
}

export function computeSpellbookLedgerFingerprint(ledger:Readonly<SpellbookVolumesV1>):string{
 return hash(ledger);
}
export function computeSpellbookBooksFingerprint(context:Readonly<SpellbookContext>,build:Readonly<CharacterBuild>,bookInstanceIds:readonly string[]):string|null{
 try{
  const unique=[...new Set(bookInstanceIds)].sort((a,b)=>a.localeCompare(b));
  if(!unique.length)return null;
  const books:InventoryItemInstance[]=[];
  for(const id of unique){
   const item=exactInventory(build,id,context);
   if(!item||!bookRule(item.itemId))return null;
   books.push(structuredClone(item));
  }
  return hash({context,books});
 }catch{return null;}
}
export function inspectPhysicalSpellbookLedger(snapshot:Readonly<AuthorizedSpellbookSnapshot>):boolean{
 try{return inspectLedger(snapshot)!==null;}catch{return false;}
}

/** Pure SRD 3.5 study & decipher evaluation (Arcane Spells). Zero RNG, zero
 * Take 20, zero mutation. Specialist wizards get +2 Spellcraft to learn spells
 * of their chosen specialty school. */
export interface WizardStudyDecipherAssessment {
 spellId:string;wizardCircle:number;school:string;
 spellcraftRanks:number;spellcraftBaseBonus:number;
 decipherDc:number;decipherTake10Total:number;decipherTake10Passes:boolean;canDecipherWithReadMagic:true;
 studyDc:number;studySpecialistBonus:number;studyBonus:number;studyTake10Total:number;studyTake10Passes:boolean;
 take20Allowed:false;
}
export function assessWizardStudyAndDecipher(params:{
 build:Readonly<CharacterBuild>;quote:WizardVolumeInscriptionQuote;environmentSafe:boolean;
}):WizardStudyDecipherAssessment|null{
 try{
  if(!isConfirmedWizardVolumeQuote(params.quote))return null;
  const {build,quote,environmentSafe}=params;
  const spellcraftRanks=Number(build.skillRanks?.spellcraft??0);
  if(!Number.isFinite(spellcraftRanks)||spellcraftRanks<0)return null;
  const summary=summarizeBuild(build);
  const spellcraftBaseBonus=summary.skills.find(s=>s.id==="spellcraft")?.total??0;
  const circle=quote.spell.wizardCircle;
  const school=quote.source.school;
  const isSpecialty=Boolean(build.wizardSpecialtySchool&&build.wizardSpecialtySchool.trim().toLowerCase()===school.toLowerCase());
  const studySpecialistBonus=isSpecialty?2:0;
  const studyBonus=spellcraftBaseBonus+studySpecialistBonus;
  const decipherDc=20+circle;
  const studyDc=15+circle;
  const decipherTake10Total=10+spellcraftBaseBonus;
  const studyTake10Total=10+studyBonus;
  const trained=spellcraftRanks>=1;
  return freeze({
   spellId:quote.spell.id,wizardCircle:circle,school,
   spellcraftRanks,spellcraftBaseBonus,
   decipherDc,decipherTake10Total,decipherTake10Passes:trained&&environmentSafe&&decipherTake10Total>=decipherDc,canDecipherWithReadMagic:true as const,
   studyDc,studySpecialistBonus,studyBonus,studyTake10Total,studyTake10Passes:trained&&environmentSafe&&studyTake10Total>=studyDc,
   take20Allowed:false as const,
  });
 }catch{return null;}
}

/** Pure deterministic physical ledger progression for a verified C2 scroll
 * inscription. Never mutates inputs; caller must hold Tier 2 locks and apply
 * the economic + grimoire + ledger updates in one atomic transaction. */
export interface AppliedScrollInscriptionLedger {
 nextLedger:SpellbookVolumesV1;
 ledgerFingerprint:string;
 bookFingerprint:string;
 entry:PhysicalSpellbookEntry;
}
export function applyScrollInscriptionToLedger(params:{
 snapshot:Readonly<AuthorizedSpellbookSnapshot>;
 quote:WizardVolumeInscriptionQuote;
 inscriptionReceiptId:string;
}):AppliedScrollInscriptionLedger|null{
 try{
  const {snapshot,quote,inscriptionReceiptId}=params;
  if(!inscriptionReceiptId||!isConfirmedWizardVolumeQuote(quote)||!snapshot.authorized||!snapshot.provenanceVerified||!snapshot.volumes)return null;
  const frozenSnapshot=freeze(structuredClone(snapshot));
  if(hash(frozenSnapshot)!==quote.stateFingerprint)return null;
  const inspected=inspectLedger(frozenSnapshot);
  if(!inspected)return null;
  const dest=inspected.get(quote.destination.bookInstanceId);
  if(!dest||dest.volume.bookItemId!==quote.destination.bookItemId)return null;
  const entry:PhysicalSpellbookEntry={
   spellId:quote.spell.id,progressionId:"wizard",circle:quote.spell.wizardCircle,
   firstPage:quote.destination.firstPage,pageCount:quote.spell.pageCount,
   provenance:{kind:"scroll-copy",receiptId:inscriptionReceiptId,sourceInstanceId:quote.source.instanceId,sourceItemId:quote.source.itemId},
  };
  const nextVolumes:PhysicalSpellbookVolume[]=snapshot.volumes.volumes.map(v=>{
   if(v.bookInstanceId!==quote.destination.bookInstanceId)return structuredClone(v);
   return {...structuredClone(v),entries:[...structuredClone(v.entries),entry].sort((a,b)=>a.firstPage-b.firstPage)};
  }).sort((a,b)=>a.bookInstanceId.localeCompare(b.bookInstanceId));
  const nextLedger:SpellbookVolumesV1={
   ...structuredClone(snapshot.volumes),
   revision:snapshot.volumes.revision+1,
   volumes:nextVolumes,
  };
  const simulatedBuild=structuredClone(snapshot.build);
  simulatedBuild.grimoire={
   ...simulatedBuild.grimoire,
   spellbook:[...(simulatedBuild.grimoire?.spellbook??[]),quote.spell.id],
   revision:(simulatedBuild.grimoire?.revision??0)+1,
  };
  if(!inspectLedger({context:snapshot.context,build:simulatedBuild,volumes:nextLedger,authorized:true,provenanceVerified:true}))return null;
  const bookFingerprint=computeSpellbookBooksFingerprint(snapshot.context,simulatedBuild,nextVolumes.map(v=>v.bookInstanceId));
  if(!bookFingerprint)return null;
  return freeze({nextLedger,ledgerFingerprint:hash(nextLedger),bookFingerprint,entry});
 }catch{return null;}
}
