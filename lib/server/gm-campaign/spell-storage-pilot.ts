/** Private Mesa pilot: default OFF, exact campaign allowlist and explicit GM
 * opt-in. The synthetic PostgreSQL override cannot run in production. All
 * item inputs come from authenticated owner/GM commands. */
import {z} from "zod";
const id=z.string().trim().min(1).max(180);
export const privateSpellStorageCommandSchema=z.discriminatedUnion("type",[
 z.object({type:z.literal("private_spell_storage_policy_set"),enabled:z.boolean(),acknowledgeRestrictions:z.literal(true)}).strict(),
 z.object({type:z.literal("private_spell_storage_custody_request"),instanceId:id,operation:z.enum(["transfer","sell","destroy","account-removal"]),targetHeroId:id.optional(),acknowledgeCustody:z.literal(true)}).strict(),
 z.object({type:z.literal("private_spell_storage_custody_decide"),requestId:id,approve:z.boolean()}).strict(),
 z.object({type:z.literal("private_spell_storage_request"),actorId:id,preparedEntryId:id,instanceId:id}).strict(),
 z.object({type:z.literal("private_spell_storage_decide"),requestId:id,approve:z.boolean()}).strict(),
 z.object({type:z.literal("private_spell_storage_strike"),actorId:id,instanceId:id,targetId:id}).strict(),
 z.object({type:z.literal("private_spell_storage_strike_decide"),instanceId:id,hitId:id,approve:z.boolean()}).strict(),
 z.object({type:z.literal("private_spell_storage_sr_roll"),instanceId:id,hitId:id,rollId:id}).strict(),
]);
export type PrivateSpellStorageCommand=z.infer<typeof privateSpellStorageCommandSchema>;
export function isSpellStorageSyntheticPilotEnabled(campaignId:string,env:Record<string,string|undefined>=process.env):boolean{
 const browser=env.NODE_ENV==="development"&&env.GM_SPELL_STORAGE_BROWSER_QA_ENABLED==="true";
 if((env.NODE_ENV!=="test"&&!browser)||env.GM_CAMPAIGN_ENABLED!=="true"||env.GM_SPELL_STORAGE_TEST_PILOT_ENABLED!=="true"||env.GM_SPELL_STORAGE_TEST_CAMPAIGN_ID!==campaignId)return false;
 try{const url=new URL(env.DATABASE_URL??"");if(browser){const auth=new URL(env.BETTER_AUTH_URL??"");if(auth.hostname!=="127.0.0.1"||auth.protocol!=="http:"||!env.BETTER_AUTH_SECRET?.includes("synthetic"))return false;}return url.hostname==="127.0.0.1"&&url.pathname==="/dvinte_spell_storage_qa";}catch{return false;}
}

export const privateSpellStorageEnvelopeSchema=z.object({expectedRevision:z.number().int().min(1),idempotencyKey:z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/),command:privateSpellStorageCommandSchema}).strict();

/** Real campaign gate: environment default OFF AND exact separately authorized allowlist.
 * This authorizes only offering the GM opt-in, not executing any item command. */
export function isSpellStorageCampaignOptInEnvironment(campaignId:string,env:Record<string,string|undefined>=process.env):boolean{
 return env.GM_CAMPAIGN_ENABLED==="true"&&env.GM_SPELL_STORAGE_PILOT_ENABLED==="true"&&
  (env.GM_SPELL_STORAGE_PILOT_CAMPAIGNS??"").split(",").map(s=>s.trim()).filter(Boolean).includes(campaignId);
}
export function isSpellStoragePilotEnvironmentEnabled(campaignId:string,env:Record<string,string|undefined>=process.env):boolean{
 return isSpellStorageSyntheticPilotEnabled(campaignId,env)||isSpellStorageCampaignOptInEnvironment(campaignId,env);
}
