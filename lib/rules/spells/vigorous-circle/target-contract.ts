/** Pure, parameterized contract. No licensed spell facts, registry or gameplay enablement.
 * Host must resolve range, LoE, consent and distances authoritatively; caller cannot
 * supply client-trusted target facts to a mutation endpoint. */
export type RecoveryCircleRules = Readonly<{
  baseRounds: number;
  roundsPerLevel: number;
  maxRounds: number;
  targetsDivisor: number;
  rangeFeet: number;
  pairSpreadFeet: number;
  fastHealingPerRound: number;
}>;
export type RecoveryCircleRecipient = Readonly<{
  id: string;
  eligibleLiving: boolean;
  willing: boolean;
  withinLineOfEffect: boolean;
  casterDistanceFeet: number;
}>;
type Assessment =
  | { allowed:false; reason:"invalid-rules"|"invalid-level"|"invalid-count"|"invalid-target"|"invalid-distance" }
  | { allowed:true; targetIds:string[]; rounds:number; fastHealingPerRound:number };

const whole = (n:number) => Number.isSafeInteger(n) && n > 0;
const validDistance = (n:number|undefined) => n !== undefined && Number.isFinite(n) && n >= 0;

/** Rejects the whole selection before any cost when any target or any pair is invalid.
 * Does NOT grant effects or consider sources verified, nor roll harmless TR/RM. */
export function assessRecoveryCircle(
  rules: RecoveryCircleRules,
  casterLevel:number,
  targets:readonly RecoveryCircleRecipient[],
  distanceBetween:(a:string,b:string)=>number|undefined,
): Assessment {
  if (!Object.values(rules).every(whole) || rules.maxRounds < rules.baseRounds)
    return {allowed:false,reason:"invalid-rules"};
  if (!whole(casterLevel) || !Number.isSafeInteger(casterLevel*rules.roundsPerLevel+rules.baseRounds))
    return {allowed:false,reason:"invalid-level"};
  if (targets.length<1 || targets.length>Math.floor(casterLevel/rules.targetsDivisor) ||
      new Set(targets.map(t=>t.id)).size!==targets.length)
    return {allowed:false,reason:"invalid-count"};
  for (const t of targets) {
    if (!t.id || !t.eligibleLiving || !t.willing || !t.withinLineOfEffect)
      return {allowed:false,reason:"invalid-target"};
    if (!validDistance(t.casterDistanceFeet) || t.casterDistanceFeet>rules.rangeFeet)
      return {allowed:false,reason:"invalid-distance"};
  }
  for (let i=0;i<targets.length;i++) for(let j=i+1;j<targets.length;j++) {
    const d=distanceBetween(targets[i]!.id,targets[j]!.id);
    if (!validDistance(d) || d!>rules.pairSpreadFeet)
      return {allowed:false,reason:"invalid-distance"};
  }
  return {
    allowed:true,targetIds:targets.map(t=>t.id),
    rounds:Math.min(rules.maxRounds,rules.baseRounds+casterLevel*rules.roundsPerLevel),
    fastHealingPerRound:rules.fastHealingPerRound,
  };
}
