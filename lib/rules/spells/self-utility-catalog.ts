import type { SpellDef } from "./catalog";

/** Narrow self-cast only: the source SRD range remains touch, but other recipients,
 * item casting and counterspell require a separately authorized contract. */
export const SELF_UTILITY_SPELL_IDS = ["spell-jump", "remove-curse"] as const;
export function isSelfUtilitySpellId(id: string): boolean {
  return (SELF_UTILITY_SPELL_IDS as readonly string[]).includes(id);
}
export const SELF_UTILITY_SPELLS: SpellDef[] = [
  {id:"spell-jump",name:"Salto",level:1,school:"transmutation",target:"self",rangeFeet:5,rangeSpec:{kind:"touch",baseFeet:5},support:"reference",
    description:"Melhoria em testes de Saltar +10/+20/+30 em NC 1/5/9, 1 min/NC. Piloto pessoal; toque em outros alvos aguarda consentimento/RM.",classes:["wizard","sorcerer"],levelsByList:{druid:1,ranger:1,sorcerer:1,wizard:1},components:{verbal:true,somatic:true,material:true}},
  {id:"remove-curse",name:"Remover Maldição",level:3,school:"abjuration",target:"self",rangeFeet:5,rangeSpec:{kind:"touch",baseFeet:5},support:"reference",
    description:"Remove maldição de criatura explicitamente marcada como removível. Piloto pessoal; itens, maldições especiais, outros alvos e contramágica ficam ao Mestre.",classes:["cleric","wizard","sorcerer"],levelsByList:{bard:3,cleric:3,paladin:3,sorcerer:4,wizard:4},components:{verbal:true,somatic:true,material:false}},
];
