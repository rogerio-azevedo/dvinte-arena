import {z} from "zod";
const key=z.string().min(1).max(180);
/** Owner DTO: exact preparation only; actor, spell, source, controller,
 * action id, host facts, clock and quantity are derived by the host. */
export const SnaMesaStartSchema=z.object({type:z.literal("sna_cast_prepared"),preparedEntryId:key}).strict();
/** Owner DTO at the real completion boundary: choose one board cell only.
 * The already stored occurrence determines every other field. */
export const SnaMesaCompletionSchema=z.object({type:z.literal("sna_complete_wolf"),cell:z.object({x:z.number().int().nonnegative(),y:z.number().int().nonnegative()}).strict()}).strict();
export const SnaMesaFactsInputSchema=z.discriminatedUnion("allowWolfPilot",[
 z.object({allowWolfPilot:z.literal(true),terrain:z.literal("verified-dry-flat-ground"),natureDevotionActorIds:z.array(key).max(32)}).strict(),
 z.object({allowWolfPilot:z.literal(false)}).strict(),
]);
export type SnaMesaFactsInput=z.infer<typeof SnaMesaFactsInputSchema>;
export type SnaMesaStartInput=z.infer<typeof SnaMesaStartSchema>;
export type SnaMesaCompletionInput=z.infer<typeof SnaMesaCompletionSchema>;

export const SnaMesaFactsCommandSchema=z.object({type:z.literal("gm_set_sna_scene_facts"),facts:SnaMesaFactsInputSchema}).strict();
export const SnaMesaSystemStepSchema=z.object({type:z.literal("sna_host_step")}).strict();
export const SnaMesaAbandonSchema=z.object({type:z.literal("sna_gm_abandon_cast")}).strict();
export type SnaMesaPilotCommand=z.infer<typeof SnaMesaStartSchema>|z.infer<typeof SnaMesaCompletionSchema>|z.infer<typeof SnaMesaFactsCommandSchema>|z.infer<typeof SnaMesaSystemStepSchema>|z.infer<typeof SnaMesaAbandonSchema>;

/** Intentionally test-only: no production, preview or dev user ingress until
 * C4E browser/closure/authorization certification. No environment flag alone
 * can activate this in production. */
export function isSnaMesaTestPilotEnabled(env:Record<string,string|undefined>=process.env):boolean{
 return env.NODE_ENV==="test"&&env.SNA_MESA_TEST_PILOT_ENABLED==="true";
}
export function isSnaMesaPilotCommand(type:string):boolean{
 return ["gm_set_sna_scene_facts","sna_cast_prepared","sna_complete_wolf","sna_host_step","sna_gm_abandon_cast"].includes(type);
}

/** Safe test-fixture DTOs. No controller, source, ledger, lease, namespace,
 * caster anchor, private facts, or hidden entity metadata. */
export interface SnaMesaPublicTurnView {managed:boolean;displayActorId?:string}
export interface SnaMesaOwnerPilotView {
 entries:{preparedEntryId:string;normalIndex:number}[];
 stage:"manual"|"ready"|"casting"|"placement"|"host-managed";
 placements:{x:number;y:number}[];
}
export interface SnaMesaGmPilotView {
 enabled:boolean;canEnable:boolean;canStep:boolean;canAbandon:boolean;
 stage:"manual"|"ready"|"casting"|"placement"|"host-managed"|"finished";
 natureCandidates:{actorId:string;name:string}[];
}

/** Same whitelist for server dispatch and safe projection; canonical engine
 * still validates control, resources and exact action. */
export function permitsSnaMesaPublicActionType(type:string,hostManaged=false):boolean{
 const reactions=["resolve-roll","resolve-rolls-batch","aoo","decline-aoo","hellfire-shield-react","decline-hellfire-shield"];
 return reactions.includes(type)||!hostManaged&&["attack","full-attack","move","five-foot-step","charge","total-defense","end-turn"].includes(type);
}
