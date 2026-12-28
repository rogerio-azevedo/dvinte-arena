/** Canonical SRD 3.5 creature target categories for Bane. Never infer from item/monster name. */
import { z } from "zod";

export const BANE_PROPERTY_ID = "ability-weap-bane";
export const BANE_CREATURE_TYPES = ["aberration","animal","construct","dragon","elemental","fey","giant","magical-beast","monstrous-humanoid","ooze","plant","undead","vermin"] as const;
export const BANE_HUMANOID_SUBTYPES = ["aquatic","dwarf","elf","gnoll","gnome","goblinoid","halfling","human","orc","reptilian"] as const;
/** Native is an explicit subtype outside the random SRD table, retained from the original pure contract. */
export const BANE_OUTSIDER_SUBTYPES = ["air","chaotic","earth","evil","fire","good","lawful","native","water"] as const;
export const BaneDesignationSchema = z.union([
  z.object({type:z.enum(BANE_CREATURE_TYPES)}).strict(),
  z.object({type:z.literal("humanoid"),subtype:z.enum(BANE_HUMANOID_SUBTYPES)}).strict(),
  z.object({type:z.literal("outsider"),subtype:z.enum(BANE_OUTSIDER_SUBTYPES)}).strict(),
]);
export type BaneDesignation = z.infer<typeof BaneDesignationSchema>;

const TYPE_LABELS = ["Aberrações","Animais","Constructos","Dragões","Elementais","Fadas","Gigantes","Bestas mágicas","Humanoides monstruosos","Limos","Plantas","Mortos-vivos","Vermes"];
const HUMANOID_LABELS = ["Aquáticos","Anões","Elfos","Gnolls","Gnomos","Goblinoides","Halflings","Humanos","Orcs","Reptilianos"];
const OUTSIDER_LABELS = ["Ar","Caos","Terra","Mal","Fogo","Bem","Ordem","Nativos","Água"];
export function baneDesignationKey(d:BaneDesignation):string {
  return "subtype" in d ? d.type+":"+d.subtype : d.type;
}
// UI keys use a colon; composed IDs use the validated hyphenated token.
export function baneDesignationToken(d:BaneDesignation):string {
  return baneDesignationKey(d).replace(":","-");
}
export const BANE_DESIGNATIONS:readonly {designation:BaneDesignation;key:string;token:string;labelPt:string}[] = [
  ...BANE_CREATURE_TYPES.map((type,i)=>({designation:{type},labelPt:TYPE_LABELS[i]!})),
  ...BANE_HUMANOID_SUBTYPES.map((subtype,i)=>({designation:{type:"humanoid" as const,subtype},labelPt:"Humanoides: "+HUMANOID_LABELS[i]})),
  ...BANE_OUTSIDER_SUBTYPES.map((subtype,i)=>({designation:{type:"outsider" as const,subtype},labelPt:"Extra-planares: "+OUTSIDER_LABELS[i]})),
].map(entry=>({...entry,key:baneDesignationKey(entry.designation),token:baneDesignationToken(entry.designation)}));
export function parseBaneDesignationToken(token:string):BaneDesignation|undefined {
  return BANE_DESIGNATIONS.find(entry=>entry.token===token)?.designation;
}
export function baneDesignationsEqual(a:BaneDesignation|undefined,b:BaneDesignation|undefined):boolean {
  return a===undefined&&b===undefined || !!a&&!!b&&baneDesignationKey(a)===baneDesignationKey(b);
}
export function validateBaneConfiguration(ids:readonly string[],designation:unknown,requireDesignation=false):BaneDesignation|undefined {
  const count=ids.filter(id=>id===BANE_PROPERTY_ID).length;
  if(designation===undefined){
    if(requireDesignation&&count>0)throw new Error("Inimigo Predileto (Bane): escolha o tipo ou subtipo de criatura antes de comprar.");
    return undefined; // old undirected saves remain recoverable, not operational.
  }
  if(count!==1)throw new Error("Designação de Inimigo Predileto requer exatamente uma propriedade Bane.");
  const parsed=BaneDesignationSchema.safeParse(designation);
  if(!parsed.success)throw new Error("Tipo ou subtipo inválido para Inimigo Predileto.");
  return parsed.data;
}
