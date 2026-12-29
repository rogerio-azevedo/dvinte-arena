/** Private loaded-item custody. No DTO supplies inventory facts, price, owner
 * identity or after-build. All writes occur under the Mesa campaign lock. */
import {randomUUID} from "node:crypto";
import {and,eq,inArray,isNull,sql} from "drizzle-orm";
import type {db} from "@/lib/db/client";
import {gmEncounterRun,gmHero,gmMember,gmSession,gmWeaponSpellStorage,gmWeaponSpellStorageCustodyRequest} from "@/lib/db/schema";
import type {GmCampaignSettings} from "@/lib/game/gm-campaign/types";
import type {CharacterBuild} from "@/lib/rules/types";
import {InventoryItemInstanceSchema,type InventoryItemInstance} from "@/lib/data/compendium/schema";
import {withoutOne} from "@/lib/game/inventory";
import {getWildingClaspBindings,reconcileWildingClaspBindings} from "@/lib/rules/wild-shape-equipment";
import {SpellStoragePreviewSchema,SPELL_STORING_ID,settleSpellStorageCustody} from "@/lib/rules/equipment-property-runtime/spell-storing-contract";
import {applyEconomyCommand,shopPolicyFromCampaignSettings} from "@/lib/server/economy";
import {GmCampaignError} from "./errors";
import type {PrivateSpellStorageCommand} from "./spell-storage-pilot";

type Tx=Parameters<Parameters<typeof db.transaction>[0]>[0];
type CustodyCommand=Extract<PrivateSpellStorageCommand,{type:"private_spell_storage_custody_request"|"private_spell_storage_custody_decide"}>;
const fail=()=>new GmCampaignError("Custódia da arma armazenadora indisponível ou desatualizada.",409);
const compatibleItem=(build:CharacterBuild,instanceId:string,canonicalItemId:string):InventoryItemInstance=>{
 const instances=(build.inventoryInstances??[]).filter(i=>i.instanceId===instanceId),item=instances[0];
 if(instances.length!==1||!item||!InventoryItemInstanceSchema.safeParse(item).success||item.itemId!==canonicalItemId||
   item.identified!==true||item.quantity!==1||item.boundSlot||item.campaignArtifact||item.composition?.specialAbilityIds.length!==1||
   item.composition.specialAbilityIds[0]!==SPELL_STORING_ID||!build.bag?.includes(item.itemId)||
   getWildingClaspBindings(reconcileWildingClaspBindings(build)).some(b=>b.claspInstanceId===instanceId||b.targetInstanceId===instanceId))throw fail();
 return item;
};
function withoutPhysical(build:CharacterBuild,item:InventoryItemInstance):CharacterBuild{
 return {...build,inventoryInstances:build.inventoryInstances!.filter(i=>i.instanceId!==item.instanceId),bag:withoutOne(build.bag??[],item.itemId),shopRevision:(build.shopRevision??0)+1};
}
function receivePhysical(build:CharacterBuild,item:InventoryItemInstance):CharacterBuild{
 if(build.inventoryInstances?.some(i=>i.instanceId===item.instanceId))throw fail();
 return {...build,inventoryInstances:[...(build.inventoryInstances??[]),structuredClone(item)],bag:[...(build.bag??[]),item.itemId],shopRevision:(build.shopRevision??0)+1};
}
export async function executePrivateSpellStorageCustodyTx(tx:Tx,input:{campaignId:string;sessionId:string;userId:string;isGm:boolean;now:Date;settings:GmCampaignSettings;command:CustodyCommand}){
 const {campaignId,sessionId,userId,isGm,now,settings,command}=input;
 // Session/current run already locked by caller; outside any active/paused fight.
 const runs=await tx.select({id:gmEncounterRun.id}).from(gmEncounterRun).where(and(eq(gmEncounterRun.campaignId,campaignId),inArray(gmEncounterRun.status,["active","paused"]))).for("update");
 if(runs.length)throw fail();
 const member=async(id:string)=>(await tx.select().from(gmMember).where(and(eq(gmMember.campaignId,campaignId),eq(gmMember.userId,id),eq(gmMember.status,"active"))))[0];
 const hero=async(id:string)=>(await tx.select().from(gmHero).where(and(eq(gmHero.campaignId,campaignId),eq(gmHero.id,id),eq(gmHero.status,"active"),isNull(gmHero.archivedAt))).for("update"))[0];
 const updated=new Map<string,CharacterBuild>();
 if(command.type==="private_spell_storage_custody_request"){
  if(isGm||!command.acknowledgeCustody||((command.operation==="transfer")!==Boolean(command.targetHeroId)))throw fail();
  const [stored]=await tx.select().from(gmWeaponSpellStorage).where(and(eq(gmWeaponSpellStorage.campaignId,campaignId),eq(gmWeaponSpellStorage.instanceId,command.instanceId),eq(gmWeaponSpellStorage.ownerId,userId)));
  if(!stored?.state.charge||stored.state.pending||stored.requestId||stored.revision!==stored.state.revision||!SpellStoragePreviewSchema.safeParse(stored.state).success)throw fail();
  const from=await hero(stored.heroId);if(!from||from.ownerId!==userId||from.wizardDowntimeHoldId)throw fail();
  const item=compatibleItem(from.build,stored.instanceId,stored.state.canonicalItemId);
  const to=command.targetHeroId?await hero(command.targetHeroId):undefined;
  if(command.operation==="transfer"&&(!to||to.id===from.id||to.ownerId===userId||to.wizardDowntimeHoldId||(await member(to.ownerId))?.role!=="player"||
     to.build.inventoryInstances?.some(i=>i.instanceId===item.instanceId)))throw fail();
  await tx.update(gmWeaponSpellStorageCustodyRequest).set({status:"expired",decidedAt:now}).where(and(eq(gmWeaponSpellStorageCustodyRequest.campaignId,campaignId),eq(gmWeaponSpellStorageCustodyRequest.instanceId,item.instanceId),eq(gmWeaponSpellStorageCustodyRequest.status,"pending"),sql`${gmWeaponSpellStorageCustodyRequest.expiresAt}<=${now}`));
  const [pending]=await tx.select({id:gmWeaponSpellStorageCustodyRequest.id}).from(gmWeaponSpellStorageCustodyRequest).where(and(eq(gmWeaponSpellStorageCustodyRequest.campaignId,campaignId),eq(gmWeaponSpellStorageCustodyRequest.instanceId,item.instanceId),eq(gmWeaponSpellStorageCustodyRequest.status,"pending")));
  if(pending)throw fail();
  let saleCp:number|undefined;
  if(command.operation==="sell"){
    const quote=applyEconomyCommand(from.build,{action:"sell",instanceId:item.instanceId},shopPolicyFromCampaignSettings(settings));
    if(!quote.ok||!quote.ledgerEntry||quote.ledgerEntry.deltaCp<0)throw fail();saleCp=quote.ledgerEntry.deltaCp;
  }
  const requestId=randomUUID();
  await tx.insert(gmWeaponSpellStorageCustodyRequest).values({id:requestId,campaignId,instanceId:item.instanceId,kind:command.operation,
    fromHeroId:from.id,fromOwnerId:from.ownerId,toHeroId:to?.id,toOwnerId:to?.ownerId,expectedLedgerRevision:stored.revision,expectedFromRevision:from.revision,expectedToRevision:to?.revision,
    item,saleCp,createdAt:now,expiresAt:new Date(now.getTime()+10*60_000)});
  return {requestId,updated,summary:"Pedido de custódia registrado. Nenhum item ou carga foi alterado."};
 }
 const [req]=await tx.select().from(gmWeaponSpellStorageCustodyRequest).where(and(eq(gmWeaponSpellStorageCustodyRequest.id,command.requestId),eq(gmWeaponSpellStorageCustodyRequest.campaignId,campaignId),eq(gmWeaponSpellStorageCustodyRequest.status,"pending"))).for("update");
 if(!req||req.expiresAt.getTime()<=now.getTime())throw fail();
 const authorizedApprover=req.kind==="transfer"?!isGm&&req.toOwnerId===userId:req.kind==="account-removal"?!isGm&&req.fromOwnerId===userId:isGm&&req.fromOwnerId!==userId;
 if(command.approve?!authorizedApprover:!authorizedApprover&&req.fromOwnerId!==userId)throw fail();
 if(!command.approve){
  await tx.update(gmWeaponSpellStorageCustodyRequest).set({status:"declined",decidedAt:now,decidedBy:userId}).where(eq(gmWeaponSpellStorageCustodyRequest.id,req.id));
  return {requestId:req.id,updated,summary:"Pedido de custódia recusado. A carga permanece intacta."};
 }
 if((await member(req.fromOwnerId))?.role!=="player")throw fail();
 // Lock hero rows in a deterministic order before the ledger.
 const ids=[req.fromHeroId,...(req.toHeroId?[req.toHeroId]:[])].sort(),rows=await tx.select().from(gmHero).where(and(eq(gmHero.campaignId,campaignId),inArray(gmHero.id,ids),eq(gmHero.status,"active"),isNull(gmHero.archivedAt))).orderBy(gmHero.id).for("update");
 const from=rows.find(h=>h.id===req.fromHeroId),to=rows.find(h=>h.id===req.toHeroId);
 if(!from||from.ownerId!==req.fromOwnerId||from.revision!==req.expectedFromRevision||from.wizardDowntimeHoldId||
  (req.kind==="transfer"&&(!to||to.ownerId!==req.toOwnerId||to.revision!==req.expectedToRevision||to.wizardDowntimeHoldId)))throw fail();
 const [stored]=await tx.select().from(gmWeaponSpellStorage).where(and(eq(gmWeaponSpellStorage.campaignId,campaignId),eq(gmWeaponSpellStorage.instanceId,req.instanceId),eq(gmWeaponSpellStorage.heroId,from.id),eq(gmWeaponSpellStorage.ownerId,from.ownerId))).for("update");
 if(!stored?.state.charge||stored.state.pending||stored.requestId||stored.revision!==req.expectedLedgerRevision||!SpellStoragePreviewSchema.safeParse(stored.state).success)throw fail();
 const item=compatibleItem(from.build,stored.instanceId,stored.state.canonicalItemId);
 // PostgreSQL JSONB reorders keys; compare exact JSONB through SQL, not insertion order.
 const equal=await tx.execute<{same:boolean}>(sql`select ${JSON.stringify(item)}::jsonb=${JSON.stringify(req.item)}::jsonb as same`);
 if(equal.rows[0]?.same!==true)throw fail();
 const settled=settleSpellStorageCustody(stored.state,{expectedRevision:stored.revision,opId:req.id},{actorId:from.id,ownerId:from.ownerId,instanceId:item.instanceId,canonicalItemId:item.itemId},
  req.kind==="transfer"&&to?{kind:"transfer",actorId:to.id,ownerId:to.ownerId}:{kind:"retire",reason:req.kind==="sell"?"sell":req.kind==="account-removal"?"account-removal":"destroy"});
 if(!settled.ok)throw fail();
 let fromBuild=withoutPhysical(from.build,item);
 if(req.kind==="sell"){
  const result=applyEconomyCommand(from.build,{action:"sell",instanceId:item.instanceId,idempotencyKey:req.id},shopPolicyFromCampaignSettings(settings));
  if(!result.ok||result.replayed||!result.ledgerEntry||result.ledgerEntry.deltaCp!==req.saleCp||result.build.inventoryInstances?.some(i=>i.instanceId===item.instanceId))throw fail();
  fromBuild=result.build;
 }
 const toBuild=to?receivePhysical(to.build,item):undefined;
 await tx.execute(sql`select set_config('dvinte.spell_storage_custody_key',${req.id},true)`);
 const fromUpdate=await tx.update(gmHero).set({build:fromBuild,revision:from.revision+1,updatedAt:now}).where(and(eq(gmHero.id,from.id),eq(gmHero.revision,from.revision))).returning({id:gmHero.id});
 if(fromUpdate.length!==1)throw fail();updated.set(from.id,fromBuild);
 if(to&&toBuild){
  const toUpdate=await tx.update(gmHero).set({build:toBuild,revision:to.revision+1,updatedAt:now}).where(and(eq(gmHero.id,to.id),eq(gmHero.revision,to.revision))).returning({id:gmHero.id});
  if(toUpdate.length!==1)throw fail();updated.set(to.id,toBuild);
 }
 const ledgerUpdate=await tx.update(gmWeaponSpellStorage).set({heroId:settled.state.actorId,ownerId:settled.state.ownerId,revision:settled.state.revision,state:settled.state,updatedAt:now})
   .where(and(eq(gmWeaponSpellStorage.id,stored.id),eq(gmWeaponSpellStorage.revision,stored.revision))).returning({id:gmWeaponSpellStorage.id});
 if(ledgerUpdate.length!==1)throw fail();
 const custodyUpdate=await tx.update(gmWeaponSpellStorageCustodyRequest).set({status:"completed",decidedAt:now,decidedBy:userId}).where(and(eq(gmWeaponSpellStorageCustodyRequest.id,req.id),eq(gmWeaponSpellStorageCustodyRequest.status,"pending"))).returning({id:gmWeaponSpellStorageCustodyRequest.id});
 if(custodyUpdate.length!==1)throw fail();
 // Sync other open scene snapshots; caller replaces current session's party
 // before its canonical revision update. No in-combat snapshot is touched.
 const sessions=await tx.select().from(gmSession).where(and(eq(gmSession.campaignId,campaignId),eq(gmSession.phase,"scene"))).for("update");
 for(const s of sessions)if(s.id!==sessionId&&s.scene.sceneState.party.some(h=>updated.has(h.id))){
  await tx.update(gmSession).set({scene:{...s.scene,sceneState:{...s.scene.sceneState,party:s.scene.sceneState.party.map(h=>updated.get(h.id)??h)}},revision:s.revision+1,updatedAt:now}).where(eq(gmSession.id,s.id));
 }
 return {requestId:req.id,updated,summary:req.kind==="transfer"?"Custódia transferida com a carga intacta.":req.kind==="sell"?"Venda confirmada pelo Mestre; item e carga deixaram a campanha.":req.kind==="account-removal"?"Titular confirmou retirada permanente da arma e carga sem recompensa. A ficha ou conta não foi excluída.":"Destruição confirmada pelo Mestre; item e carga encerrados sem recompensa."};
}
