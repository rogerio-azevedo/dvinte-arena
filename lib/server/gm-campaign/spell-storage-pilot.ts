/** Private synthetic PostgreSQL pilot. Cannot be enabled on production even
 * through flags. All inputs come from separate authenticated owner/GM callers. */
import {z} from "zod";
const id=z.string().trim().min(1).max(180);
export const privateSpellStorageCommandSchema=z.discriminatedUnion("type",[
 z.object({type:z.literal("private_spell_storage_request"),actorId:id,preparedEntryId:id,instanceId:id}).strict(),
 z.object({type:z.literal("private_spell_storage_decide"),requestId:id,approve:z.boolean()}).strict(),
 z.object({type:z.literal("private_spell_storage_strike"),actorId:id,instanceId:id,targetId:id}).strict(),
 z.object({type:z.literal("private_spell_storage_strike_decide"),instanceId:id,hitId:id,approve:z.boolean()}).strict(),
 z.object({type:z.literal("private_spell_storage_sr_roll"),instanceId:id,hitId:id,rollId:id}).strict(),
]);
export type PrivateSpellStorageCommand=z.infer<typeof privateSpellStorageCommandSchema>;
export function isSpellStorageSyntheticPilotEnabled(campaignId:string,env:Record<string,string|undefined>=process.env):boolean{
 if(env.NODE_ENV!=="test"||env.GM_CAMPAIGN_ENABLED!=="true"||env.GM_SPELL_STORAGE_TEST_PILOT_ENABLED!=="true"||env.GM_SPELL_STORAGE_TEST_CAMPAIGN_ID!==campaignId)return false;
 try{const url=new URL(env.DATABASE_URL??"");return url.hostname==="127.0.0.1"&&url.pathname==="/dvinte_spell_storage_qa";}catch{return false;}
}
