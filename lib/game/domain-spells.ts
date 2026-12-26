export const VARIANT_DOMAIN_SPELLS: Readonly<Record<string, Readonly<Record<string, number>>>> = {
  "domain:inquisition": {
    "detect-chaos": 1,
    "zone-of-truth": 2,
    "detect-thoughts": 3,
    "discern-lies": 4,
    "true-seeing": 5,
    "geas-quest": 6,
    dictum: 7,
    "shield-of-law": 8,
    imprisonment: 9,
  },
  "domain:glory": {
    "disrupt-undead": 1,
    "bless-weapon": 2,
    "searing-light": 3,
    "holy-smite": 4,
    "holy-sword": 5,
    sunbeam: 7,
    gate: 9,
  },
  "domain:purification": {
    recitation: 3,
    "righteous-wrath-of-the-faithful": 7,
    sunburst: 8,
  },
  "domain:spell": {
    "mage-armor": 1,
    silence: 2,
    anyspell: 3,
    "mnemonic-enhancer": 4,
    "break-enchantment": 5,
    "anyspell-greater": 6,
    "limited-wish": 7,
    "antimagic-field": 8,
    "mages-disjunction": 9,
  },
};

/** Círculo real de uma magia em um domínio específico, incluindo listas variantes. */
export function domainSpellCircle(spell:{id:string;levelsByList?:Readonly<Record<string,number>>},domainId:string):number|undefined {
  return spell.levelsByList?.[domainId] ?? VARIANT_DOMAIN_SPELLS[domainId]?.[spell.id];
}

export function findDomainSpellCircle(
  spell:{id:string;levelsByList?:Readonly<Record<string,number>>},
  domains:readonly string[],
  exactCircle?:number,
):{circle:number;domainId:string}|null {
  let best:{circle:number;domainId:string}|null=null;
  for(const domainId of domains){
    const circle=domainSpellCircle(spell,domainId);
    if(circle===undefined||(exactCircle!==undefined&&circle!==exactCircle))continue;
    if(!best||circle<best.circle)best={circle,domainId};
  }
  return best;
}
