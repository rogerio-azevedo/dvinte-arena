import {describe,it,expect,vi} from "vitest";
import {findCompendiumEntry,listCompendiumEntries} from "@/lib/data/compendium/query";
import type {InventoryItemInstance} from "@/lib/data/compendium/schema";
import type {CharacterBuild} from "@/lib/rules/types";
import {
 SPELLBOOK_VOLUME_RULE_VERSION,wizardSpellPages,quoteWizardVolumeInscription,revalidateWizardVolumeQuote,isConfirmedWizardVolumeQuote,publicWizardVolumeQuote,deriveLegacyVolumeLayout,previewUnreservedVolumeHold,
 assessWizardStudyAndDecipher,applyScrollInscriptionToLedger,inspectPhysicalSpellbookLedger,
 type AuthorizedSpellbookSnapshot,type SpellbookQuoteHost,type WizardVolumeInscriptionInput,type PhysicalSpellbookEntry,type SpellbookVolumesV1,type VerifiedWrittenScrollCircle,
} from "./wizard-spellbook-volumes";
function item(instanceId:string,itemId:string,extra:Partial<InventoryItemInstance>={}):InventoryItemInstance{
 return{instanceId,itemId,quantity:1,identified:true,origin:"shop",rulesVersion:"srd-3.5-v1",...extra};
}
const entry=(spellId:string,firstPage:number,kind:"initial"|"level-up"|"legacy-import"="initial"):PhysicalSpellbookEntry=>{
 const spell=findCompendiumEntry(spellId,"spell");if(spell?.kind!=="spell")throw Error(spellId);
 const circle=spell.levelsByList.wizard!;
 return{spellId:spell.id,progressionId:"wizard",circle,firstPage,pageCount:wizardSpellPages(circle)!,provenance:{kind,receiptId:`verified-${kind}-${spell.id}`}};
};
function fixture(spellId="fireball",cl=5){
 const context={contextType:"gm_hero" as const,entityId:"hero-synthetic",ownerUserId:"owner-synthetic",campaignId:"campaign-synthetic"};
 const b:CharacterBuild={id:context.entityId,ownerId:context.ownerUserId,name:"Wizard QA",raceId:"human",classId:"wizard",level:5,alignment:"N",
  baseScores:{str:10,dex:12,con:14,int:18,wis:10,cha:10},skillRanks:{spellcraft:8},feats:[],weaponId:"quarterstaff",armorId:null,shieldId:null,
  spells:["magic-missile"],xp:10000,goldCp:100000,shopRevision:7,grimoire:{revision:2,spellbook:["magic-missile"],preparedSpells:{"1":["magic-missile"]}},
  inventoryInstances:[item("book-normal","spellbook-wizards-blank"),item("book-blessed","blessed-book"),item("scroll-source",`scroll-arcane-${spellId}-cl${cl}`,{charges:1,maxCharges:1})],
 };
 const volumes:SpellbookVolumesV1={schemaVersion:1,ruleVersion:SPELLBOOK_VOLUME_RULE_VERSION,context,revision:3,unresolvedLegacySpellIds:[],volumes:[
  {bookInstanceId:"book-normal",bookItemId:"spellbook-wizards-blank",reconciliationReceiptId:"receipt-normal",entries:[entry("magic-missile",1)]},
  {bookInstanceId:"book-blessed",bookItemId:"blessed-book",reconciliationReceiptId:"receipt-blessed",entries:[]},
 ]};
 const s:AuthorizedSpellbookSnapshot={context,build:b,volumes,authorized:true,provenanceVerified:true};
 const host:SpellbookQuoteHost={readCurrent:vi.fn(()=>s)};
 const input:WizardVolumeInscriptionInput={context,expectedInventoryRevision:7,expectedGrimoireRevision:2,expectedVolumeRevision:3,sourceInstanceId:"scroll-source",destinationBookInstanceId:"book-normal",spellId};
 const quote=(i=input)=>quoteWizardVolumeInscription(i,host);
 return{s,b,volumes,host,input,quote,source:()=>b.inventoryInstances![2]!};
}
describe("C1 physical wizard spellbook volume quote — no inscription",()=>{
 it("counts cantrip as one page, native circle, ordinary book 100 and ink 100 PO/page even when owner also has Blessed",()=>{
  const q=fixture(),before=structuredClone(q.s),random=vi.spyOn(Math,"random");
  expect(wizardSpellPages(0)).toBe(1);expect(wizardSpellPages(9)).toBe(9);expect(wizardSpellPages(10)).toBeNull();expect(wizardSpellPages(-1)).toBeNull();
  const r=q.quote();
  expect(r).toMatchObject({kind:"volume-inscription-preview",executable:false,spell:{id:"fireball",wizardCircle:3,pageCount:3},destination:{bookInstanceId:"book-normal",capacityPages:100,usedBefore:1,usedAfter:4,firstPage:2,lastPage:4,inkCostCp:30000},
   source:{sourceCircle:3,school:"evocation",consumesAt:"completed-writing"},prerequisites:{manualOnly:true,decipherAndStudyVerified:false,writingTimeVerified:false}});
  expect(isConfirmedWizardVolumeQuote(r)).toBe(true);expect(isConfirmedWizardVolumeQuote(JSON.parse(JSON.stringify(r)))).toBe(false);
  expect(publicWizardVolumeQuote(JSON.parse(JSON.stringify(r)))).toMatchObject({status:"manual-required"});
  expect(q.s).toEqual(before);expect(random).not.toHaveBeenCalled();random.mockRestore();
  expect(q.source().charges).toBe(1);expect(q.b.goldCp).toBe(100000);
 });
 it("Blessed exemption applies only to the selected exact real identified volume; zero gold permitted for that destination",()=>{
  const q=fixture("light",1);q.b.goldCp=0;
  expect(q.quote()).toMatchObject({kind:"manual",reason:"unverified-ink-budget"});
  const r=q.quote({...q.input,destinationBookInstanceId:"book-blessed"});
  expect(r).toMatchObject({kind:"volume-inscription-preview",spell:{wizardCircle:0,pageCount:1},destination:{capacityPages:1000,inkCostCp:0,firstPage:1,lastPage:1}});
  q.b.inventoryInstances![1]!.identified=false;
  expect(q.quote({...q.input,destinationBookInstanceId:"book-blessed"})).toMatchObject({kind:"manual"});
  q.b.inventoryInstances![1]!.identified=true;q.b.inventoryInstances!.splice(1,1);
  expect(q.quote({...q.input,destinationBookInstanceId:"book-blessed"})).toMatchObject({kind:"manual"});
 });
 it("no destination from unknown, stack, borrowed/cross-campaign, or inventory absent; no legacy hydration",()=>{
  const q=fixture();expect(q.quote({...q.input,destinationBookInstanceId:"invented"}).kind).toBe("manual");
  q.b.inventoryInstances![0]!.quantity=2;expect(q.quote().kind).toBe("manual");q.b.inventoryInstances![0]!.quantity=1;
  q.b.inventoryInstances![0]!.campaignId="other-campaign";expect(q.quote().kind).toBe("manual");delete q.b.inventoryInstances![0]!.campaignId;
  q.b.inventoryInstances=undefined;q.b.bag=["spellbook-wizards-blank","blessed-book","scroll-arcane-fireball-cl5"];
  expect(q.quote().kind).toBe("manual");
 });
 it("unassigned or mismatched legacy knowledge, missing physical ledger, overlap and duplicate volume IDs block without rewriting repertoire/prepared slots",()=>{
  const q=fixture();q.s.volumes={...q.volumes,unresolvedLegacySpellIds:["magic-missile"]};
  expect(q.quote()).toMatchObject({kind:"manual",reason:"unreconciled-physical-spellbook"});
  q.s.volumes=null;expect(q.quote().kind).toBe("manual");q.s.volumes=q.volumes;
  q.b.grimoire!.spellbook!.push("shield");
  const before=structuredClone(q.b);expect(q.quote().kind).toBe("manual");expect(q.b).toEqual(before);
  const v={...q.volumes.volumes[0]!,entries:[entry("magic-missile",1),entry("shield",1)]};
  q.s.volumes={...q.volumes,volumes:[v,q.volumes.volumes[1]!]};expect(q.quote().kind).toBe("manual");
  q.s.volumes={...q.volumes,volumes:[q.volumes.volumes[0]!,q.volumes.volumes[0]!]};expect(q.quote().kind).toBe("manual");
  q.b.grimoire!.spellbook!.pop();q.s.volumes=q.volumes;q.b.grimoire!.preparedSpells!["1"]=["shield"];
  expect(q.quote().kind).toBe("manual");
 });
 it("actual contiguous physical pages and cap, cannot overflow 100 nor split across volumes",()=>{
  const q=fixture();
  // Use actual catalogue entries, all canonical wizard circles, to fill 98
  // pages and leave 2. Choose 9/8 etc greedily, then cantrips for remainder.
  let start=1;
  const entries:PhysicalSpellbookEntry[]=[];
  const spells=listCompendiumEntries().filter(e=>e.kind==="spell"&&e.id!=="fireball"&&e.id!=="magic-missile"&&e.editionScope==="core"&&e.levelsByList.wizard!==undefined)
    .sort((a,b)=>(b.kind==="spell"?b.levelsByList.wizard!:0)-(a.kind==="spell"?a.levelsByList.wizard!:0));
  for(const e of spells){if(e.kind!=="spell")continue;const n=wizardSpellPages(e.levelsByList.wizard!)!;if(start+n-1<=97){entries.push(entry(e.id,start,"legacy-import"));start+=n;}if(start===98)break;}
  expect(start).toBe(98);entries.push(entry("magic-missile",98));
  q.b.grimoire!.spellbook=entries.map(e=>e.spellId);
  q.s.volumes={...q.volumes,volumes:[{...q.volumes.volumes[0]!,entries},q.volumes.volumes[1]!]};
  expect(q.quote()).toMatchObject({kind:"manual",reason:"insufficient-contiguous-pages"});
  expect(q.quote({...q.input,destinationBookInstanceId:"book-blessed"})).toMatchObject({kind:"volume-inscription-preview",destination:{capacityPages:1000,usedBefore:0,usedAfter:3}});
  q.s.volumes={...q.volumes,volumes:[{...q.volumes.volumes[0]!,entries:[entry("magic-missile",101)]},q.volumes.volumes[1]!]};q.b.grimoire!.spellbook=["magic-missile"];
  expect(q.quote().kind).toBe("manual");
 });
 it("Blessed book supports the thousandth page but not overlap or overflow; deterministic free page scan",()=>{
  const q=fixture();
  q.b.grimoire!.spellbook!.push("light");
  q.s.volumes={...q.volumes,volumes:[q.volumes.volumes[0]!,{...q.volumes.volumes[1]!,entries:[entry("light",1000,"legacy-import")]}]};
  expect(q.quote({...q.input,destinationBookInstanceId:"book-blessed"})).toMatchObject({kind:"volume-inscription-preview",destination:{capacityPages:1000,usedBefore:1,usedAfter:4,firstPage:1,lastPage:3}});
  q.s.volumes={...q.volumes,volumes:[q.volumes.volumes[0]!,{...q.volumes.volumes[1]!,entries:[entry("light",1001,"legacy-import")]}]};
  expect(q.quote({...q.input,destinationBookInstanceId:"book-blessed"}).kind).toBe("manual");
 });
 it("no duplicate spell even in another volume; legitimate existing backup preserves canonical union",()=>{
  const q=fixture("magic-missile",1);
  q.s.volumes={...q.volumes,volumes:[q.volumes.volumes[0]!,{...q.volumes.volumes[1]!,entries:[entry("magic-missile",1,"legacy-import")]}]};
  expect(q.quote({...q.input,destinationBookInstanceId:"book-blessed"})).toMatchObject({kind:"manual",reason:"already-in-repertoire"});
  expect(q.b.grimoire!.spellbook).toEqual(["magic-missile"]);
 });
 it("unidentified and wrong-source requests expose identical generic public output (no oracle); ownership and revisions fail closed",()=>{
  const a=fixture(),b=fixture();a.source().identified=false;b.source().identified=false;b.source().itemId="scroll-divine-heal-cl11";
  const ra=a.quote(),rb=b.quote();expect(publicWizardVolumeQuote(ra)).toEqual(publicWizardVolumeQuote(rb));
  expect(JSON.stringify(publicWizardVolumeQuote(rb))).not.toContain("heal");
  a.source().identified=true;a.s.authorized=false;expect(a.quote().kind).toBe("manual");a.s.authorized=true;
  a.s.provenanceVerified=false;expect(a.quote().kind).toBe("manual");a.s.provenanceVerified=true;
  expect(a.quote({...a.input,context:{...a.input.context,ownerUserId:"other"}}).kind).toBe("manual");
  expect(a.quote({...a.input,expectedInventoryRevision:6}).kind).toBe("manual");
  expect(a.quote({...a.input,expectedVolumeRevision:2}).kind).toBe("manual");
  expect(a.quote({...a.input,expectedGrimoireRevision:1}).kind).toBe("manual");
 });
 it("scroll provenance explicitly rejects divine, mismatched spell, depleted, forged CL and differing/ambiguous arcane circle",()=>{
  const q=fixture();q.source().itemId="scroll-divine-fireball-cl5";expect(q.quote().kind).toBe("manual");
  q.source().itemId="scroll-arcane-shield-cl1";expect(q.quote().kind).toBe("manual");
  q.source().itemId="scroll-arcane-fireball-cl5";q.source().charges=0;expect(q.quote().kind).toBe("manual");
  q.source().charges=1;q.source().itemId="scroll-arcane-fireball-cl1";expect(q.quote().kind).toBe("manual");
  const x=fixture("heroism",5);expect(x.quote().kind).toBe("manual"); // wizard 3 / bard 2
  const proof:VerifiedWrittenScrollCircle={sourceInstanceId:"scroll-source",sourceItemId:x.source().itemId,spellId:"heroism",arcaneListId:"wizard",circle:3,receiptId:"verified-shop-receipt"};
  x.s.writtenScrollProofs=[proof];expect(x.quote()).toMatchObject({kind:"volume-inscription-preview",source:{sourceCircle:3}});
  x.s.writtenScrollProofs=[{...proof,arcaneListId:"bard",circle:2}];expect(x.quote().kind).toBe("manual");
  x.s.writtenScrollProofs=[{...proof,sourceItemId:"other-item"}];expect(x.quote().kind).toBe("manual");
 });
 it("wizard-only, prohibited schools, no inference from total level and copying is distinct from current available circle",()=>{
  const q=fixture();q.b.classId="sorcerer";expect(q.quote().kind).toBe("manual");q.b.classId="wizard";
  q.b.wizardProhibitedSchools=["evocation"];expect(q.quote().kind).toBe("manual");q.b.wizardProhibitedSchools=[];
  q.b.level=1;expect(q.quote()).toMatchObject({kind:"volume-inscription-preview",spell:{currentlyPreparableByCircle:false,wizardCircle:3}});
  q.b.classId="fighter";q.b.level=13;q.b.classes=[{classId:"fighter",level:12},{classId:"wizard",level:1}];
  expect(q.quote()).toMatchObject({kind:"volume-inscription-preview",spell:{currentlyPreparableByCircle:false}});
 });
 it("same authoritative inputs produce same seal fingerprint; revalidate changed gold, source, pages, ownership and no public hash",()=>{
  const q=fixture(),r=q.quote();if(r.kind!=="volume-inscription-preview")throw Error(r.reason);
  const second=q.quote();expect(second).toEqual(r);expect(revalidateWizardVolumeQuote(q.input,r,q.host)).toEqual(r);
  q.b.goldCp!+=1;expect(revalidateWizardVolumeQuote(q.input,r,q.host)).toMatchObject({kind:"manual",reason:"stale-physical-quote"});q.b.goldCp!-=1;
  q.source().identified=false;expect(revalidateWizardVolumeQuote(q.input,r,q.host).kind).toBe("manual");q.source().identified=true;
  q.s.volumes={...q.volumes,volumes:[{...q.volumes.volumes[0]!,entries:[entry("magic-missile",2)]},q.volumes.volumes[1]!]};
  expect(revalidateWizardVolumeQuote(q.input,r,q.host).kind).toBe("manual");
  expect(JSON.stringify(publicWizardVolumeQuote(r))).not.toContain(r.stateFingerprint);
  expect(JSON.stringify(publicWizardVolumeQuote(r))).not.toContain(r.source.instanceId);
 });
});

describe("C1B physical metadata, strictly existing repertoire and no reservation",()=>{
 it("derives existing layout only; explicit normal/empty Blessed, one copy each, no build mutation",()=>{
  const q=fixture(),before=structuredClone(q.s);
  const layout={books:[{bookInstanceId:"book-normal",entries:[{spellId:"magic-missile",firstPage:2}]},{bookInstanceId:"book-blessed",entries:[]}]};
  const p=deriveLegacyVolumeLayout(q.b,q.input.context,layout,"actual-receipt");
  expect(p).toMatchObject({executable:false,ledger:{revision:1,volumes:[{bookInstanceId:"book-blessed",entries:[]},{bookInstanceId:"book-normal",entries:[{spellId:"magic-missile",firstPage:2,pageCount:1,provenance:{kind:"legacy-import",receiptId:"actual-receipt"}}]}]}});
  expect(q.s).toEqual(before);
  expect(deriveLegacyVolumeLayout(q.b,q.input.context,{books:[{bookInstanceId:"invented",entries:layout.books[0]!.entries}]},"receipt")).toBeNull();
  expect(deriveLegacyVolumeLayout(q.b,q.input.context,{books:[{bookInstanceId:"book-normal",entries:[]}]},"receipt")).toBeNull();
  expect(deriveLegacyVolumeLayout(q.b,q.input.context,{books:[{bookInstanceId:"book-normal",entries:[{spellId:"fireball",firstPage:1}]}]},"receipt")).toBeNull();
  expect(deriveLegacyVolumeLayout(q.b,q.input.context,{books:layout.books.map(b=>({...b,entries:layout.books[0]!.entries}))},"receipt")).toBeNull();
  expect(deriveLegacyVolumeLayout(q.b,q.input.context,{books:[{bookInstanceId:"book-normal",entries:[{spellId:"magic-missile",firstPage:101}]}]},"receipt")).toBeNull();
  q.b.goldCp!+=1;expect(deriveLegacyVolumeLayout(q.b,q.input.context,layout,"actual-receipt")).toEqual(p);
  q.b.inventoryInstances![0]!.identified=false;expect(deriveLegacyVolumeLayout(q.b,q.input.context,layout,"actual-receipt")).toBeNull();
 });
 it("unreserved hold is derived only from sealed C1 quote; no consumption or reservation",()=>{
  const q=fixture(),before=structuredClone(q.s),r=q.quote();
  if(r.kind!=="volume-inscription-preview")throw Error(r.reason);
  expect(previewUnreservedVolumeHold(r)).toMatchObject({executable:false,reservationActive:false,sourceInstanceId:"scroll-source",destinationBookInstanceId:"book-normal",firstPage:2,lastPage:4,inkCostCp:30000});
  expect(previewUnreservedVolumeHold(JSON.parse(JSON.stringify(r)))).toBeNull();expect(q.s).toEqual(before);
 });
 it("C2 pure study/decipher assessment applies SRD DCs, +2 specialist bonus on learn only, no Take 20, and applies scroll inscription to ledger cleanly",()=>{
  const q=fixture(),before=structuredClone(q.s);
  q.b.wizardSpecialtySchool="evocation";
  const r=q.quote();if(r.kind!=="volume-inscription-preview")throw Error(r.reason);
  const safe=assessWizardStudyAndDecipher({build:q.b,quote:r,environmentSafe:true});
  expect(safe).toMatchObject({spellId:"fireball",wizardCircle:3,school:"evocation",spellcraftRanks:8,decipherDc:23,studyDc:18,studySpecialistBonus:2,take20Allowed:false,canDecipherWithReadMagic:true});
  expect(safe!.studyBonus).toBe(safe!.spellcraftBaseBonus+2);
  expect(safe!.studyTake10Total).toBe(10+safe!.studyBonus);
  expect(safe!.studyTake10Passes).toBe(true);
  const unsafe=assessWizardStudyAndDecipher({build:q.b,quote:r,environmentSafe:false});
  expect(unsafe!.decipherTake10Passes).toBe(false);expect(unsafe!.studyTake10Passes).toBe(false);
  expect(assessWizardStudyAndDecipher({build:q.b,quote:JSON.parse(JSON.stringify(r)),environmentSafe:true})).toBeNull();
  const applied=applyScrollInscriptionToLedger({snapshot:q.s,quote:r,inscriptionReceiptId:"c2-receipt-1"});
  expect(applied).not.toBeNull();
  expect(applied!.nextLedger.revision).toBe(4);
  expect(applied!.entry).toMatchObject({spellId:"fireball",circle:3,firstPage:2,pageCount:3,provenance:{kind:"scroll-copy",receiptId:"c2-receipt-1",sourceInstanceId:"scroll-source"}});
  expect(applyScrollInscriptionToLedger({snapshot:q.s,quote:JSON.parse(JSON.stringify(r)),inscriptionReceiptId:"forged"})).toBeNull();
  const nextBuild=structuredClone(q.b);nextBuild.grimoire!.spellbook!.push("fireball");
  expect(inspectPhysicalSpellbookLedger({context:q.input.context,build:nextBuild,volumes:applied!.nextLedger,authorized:true,provenanceVerified:true})).toBe(true);
  expect(q.s.volumes).toEqual(before.volumes);
 });
});
