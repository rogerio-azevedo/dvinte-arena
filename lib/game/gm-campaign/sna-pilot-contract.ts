import {z} from "zod";
import {SUMMON_SPELL_IDS,type SummonSpellId} from "@/lib/rules/spells/p3b-summoning/catalog";
const key=z.string().min(1).max(180);
const cellSchema=z.object({x:z.number().int().nonnegative(),y:z.number().int().nonnegative()}).strict();
const summonSpellIdSchema=z.enum(SUMMON_SPELL_IDS as readonly [SummonSpellId,...SummonSpellId[]]);

/** Owner DTO: exact preparation/slot and optional expanded legal creature choice;
 * actor, source authority, controller, action id, host facts, clock, namespace
 * and count die are always derived by the host. */
export const SnaMesaStartSchema=z.object({
 type:z.literal("sna_cast_prepared"),
 preparedEntryId:key.optional(),
 spellId:summonSpellIdSchema.optional(),
 optionKey:key.optional(),
 optionTier:z.number().int().min(1).max(9).optional(),
 spontaneousCircle:z.number().int().min(1).max(9).optional(),
 spontaneousConversion:z.literal("druid-sna").optional(),
}).strict();

/** Owner DTO at the real completion boundary (1 cell, N cells after host roll,
 * authoritative count roll trigger) or voluntary SRD (D) dismissal. */
export const SnaMesaCompletionSchema=z.object({
 type:z.literal("sna_complete_wolf"),
 cell:cellSchema.optional(),
 cells:z.array(cellSchema).min(1).max(5).optional(),
 rollCount:z.literal(true).optional(),
 dismiss:z.literal(true).optional(),
}).strict();

export const SnaMesaFactsInputSchema=z.discriminatedUnion("allowWolfPilot",[
 z.object({
  allowWolfPilot:z.literal(true),
  terrain:z.literal("verified-dry-flat-ground"),
  natureDevotionActorIds:z.array(key).max(32),
  allowExpandedSummons:z.boolean().optional(),
 }).strict(),
 z.object({allowWolfPilot:z.literal(false)}).strict(),
]);
export type SnaMesaFactsInput=z.infer<typeof SnaMesaFactsInputSchema>;
export type SnaMesaStartInput=z.infer<typeof SnaMesaStartSchema>;
export type SnaMesaCompletionInput=z.infer<typeof SnaMesaCompletionSchema>;

export const SnaMesaFactsCommandSchema=z.object({type:z.literal("gm_set_sna_scene_facts"),facts:SnaMesaFactsInputSchema}).strict();
export const SnaMesaSystemStepSchema=z.object({type:z.literal("sna_host_step")}).strict();
export const SnaMesaAbandonSchema=z.object({type:z.literal("sna_gm_abandon_cast")}).strict();
export type SnaMesaPilotCommand=z.infer<typeof SnaMesaStartSchema>|z.infer<typeof SnaMesaCompletionSchema>|z.infer<typeof SnaMesaFactsCommandSchema>|z.infer<typeof SnaMesaSystemStepSchema>|z.infer<typeof SnaMesaAbandonSchema>;

/** Test-only or explicitly isolated browser QA. Normal development, preview,
 * and production remain fail-closed; no flag or credentials can activate prod.
 * The browser runner must use a separate loopback-only snaqa database/account. */
export function isSnaMesaTestPilotEnabled(env:Record<string,string|undefined>=process.env):boolean{
 if(env.SNA_MESA_TEST_PILOT_ENABLED!=="true")return false;
 if(env.NODE_ENV==="test")return true;
 if(env.NODE_ENV!=="development"||env.SNA_MESA_LOCAL_BROWSER_QA!=="true")return false;
 try{
  const db=new URL(env.DATABASE_URL??""),origin=new URL(env.BETTER_AUTH_URL??"");
  return db.protocol==="postgresql:"&&db.hostname==="127.0.0.1"&&db.pathname==="/snaqa"&&db.username==="snaqa"&&
   origin.protocol==="http:"&&origin.hostname==="127.0.0.1"&&Boolean(origin.port)&&Boolean(env.BETTER_AUTH_SECRET?.startsWith("sna-browser-qa-"));
 }catch{return false;}
}
export function isSnaMesaPilotCommand(type:string):boolean{
 return ["gm_set_sna_scene_facts","sna_cast_prepared","sna_complete_wolf","sna_host_step","sna_gm_abandon_cast"].includes(type);
}

/** Safe test-fixture DTOs. No controller, source hash, focus hash, ledger, lease,
 * namespace, caster anchor, private facts, or hidden entity metadata. */
export interface SnaMesaPublicTurnView {managed:boolean;displayActorId?:string}
export interface SnaMesaSummonOptionView {
 optionKey:string;
 optionTier:number;
 labelPt:string;
 count:"one"|"d3"|"d4+1";
 template?:"celestial"|"fiendish";
}
export interface SnaMesaSummonSourceView {
 sourceKey:string;
 spellId:SummonSpellId;
 spellNamePt:string;
 family:"monster"|"nature";
 circle:number;
 spellSource:string;
 mode:"prepared"|"spontaneous-slot"|"druid-sna-conversion";
 preparedEntryId?:string;
 spontaneousCircle?:number;
 labelPt:string;
 options:SnaMesaSummonOptionView[];
}
export interface SnaMesaOwnerPilotView {
 entries:{preparedEntryId:string;normalIndex:number}[];
 stage:"manual"|"ready"|"casting"|"placement"|"host-managed";
 placements:{x:number;y:number}[];
 expandedEnabled?:boolean;
 sources?:SnaMesaSummonSourceView[];
 activeCast?:{
  spellNamePt:string;
  optionLabelPt:string;
  count:"one"|"d3"|"d4+1";
  requiredPlacements?:number;
  needsCountRoll?:boolean;
 };
 canDismiss?:boolean;
}
export interface SnaMesaGmPilotView {
 enabled:boolean;canEnable:boolean;canStep:boolean;canAbandon:boolean;
 stage:"manual"|"ready"|"casting"|"placement"|"host-managed"|"finished";
 natureCandidates:{actorId:string;name:string}[];
 expandedEnabled?:boolean;
 expandedAvailable?:boolean;
 activeSummary?:{
  spellNamePt:string;
  optionLabelPt:string;
  activeCount:number;
  countMode:"one"|"d3"|"d4+1";
 };
}

/** Same whitelist for server dispatch and safe projection; canonical engine
 * still validates control, resources and exact action. */
export function permitsSnaMesaPublicActionType(type:string,hostManaged=false):boolean{
 const reactions=["resolve-roll","resolve-rolls-batch","aoo","decline-aoo","hellfire-shield-react","decline-hellfire-shield"];
 return reactions.includes(type)||!hostManaged&&["attack","full-attack","move","five-foot-step","charge","total-defense","end-turn"].includes(type);
}
