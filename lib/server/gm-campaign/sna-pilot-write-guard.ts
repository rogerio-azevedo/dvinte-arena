/** No runtime ingress in this checkpoint. These defensive guards protect the
 * future opt-in policy and engine marker across non-host writers. They must
 * be invoked only after membership/role authorization and under the same
 * session/run lock, or the campaign economy lock for campaign-wide writers.
 * Opt-in is not registered; do not interpret origin capture as enabled. */
import {and,eq,ne} from "drizzle-orm";
import type {db} from "@/lib/db/client";
import {gmEncounterRun} from "@/lib/db/schema";
import type {GmEncounterRunData} from "@/lib/game/gm-campaign/types";
import {GmCampaignError} from "./errors";
type Tx=Parameters<Parameters<typeof db.transaction>[0]>[0];
export const SNA_MESA_POLICY_UNAVAILABLE="Operação indisponível durante a política pública de invocação.";
export function isSnaMesaWritePolicyLocked(run:GmEncounterRunData,privateRun=run.snaHost):boolean{
 return Boolean(run.combat.temporarySummonsHost?.enginePilot||
  privateRun?.facts?.allowWolfPilot&&!Object.keys(run.combat.temporarySummonsHost?.occurrences??{}).length);
}
export function assertNoSnaMesaWritePolicy(run:GmEncounterRunData,revision?:number):void{
 if(isSnaMesaWritePolicyLocked(run))throw new GmCampaignError(SNA_MESA_POLICY_UNAVAILABLE,409,revision);
}
/** Caller must already hold campaign economy lock; future GM opt-in and
 * start/complete transaction will acquire the same lock BEFORE session/run.
 * No second lock is acquired here. Legacy mutable run writers unchanged. */
export async function assertNoSnaMesaCampaignWritePolicyTx(tx:Tx,campaignId:string):Promise<void>{
 const rows=await tx.select({data:gmEncounterRun.data}).from(gmEncounterRun).where(and(eq(gmEncounterRun.campaignId,campaignId),ne(gmEncounterRun.status,"finished")));
 for(const row of rows)assertNoSnaMesaWritePolicy(row.data);
}
