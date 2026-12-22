export type Ability = "str" | "dex" | "con" | "int" | "wis" | "cha";

export type AbilityScores = Record<Ability, number>;

export type Size =
  | "fine"
  | "diminutive"
  | "tiny"
  | "small"
  | "medium"
  | "large"
  | "huge"
  | "gargantuan"
  | "colossal";

export type Alignment =
  | "LB"
  | "NB"
  | "CB"
  | "LN"
  | "N"
  | "CN"
  | "LM"
  | "NM"
  | "CM";

export type BabProgression = "full" | "three-quarter" | "half";
export type SaveProgression = "good" | "poor";

export type Position = { x: number; y: number };

export type GridSize = { width: number; height: number };

export type Team = "party" | "monsters";

export type Condition =
  | "flat-footed"
  | "prone"
  | "dying"
  | "stable"
  | "dead"
  | "disabled"
  | "unconscious"
  | "sleeping"
  | "dazed"
  | "fatigued"
  | "raging"
  | "entangled"
  | "charging"
  | "total-defense"
  | "withdrawing";

export type DamageType =
  | "slashing"
  | "piercing"
  | "bludgeoning"
  | "fire"
  | "cold"
  | "electricity"
  | "acid"
  | "sonic"
  | "force";

export type AttackKind = "melee" | "ranged" | "natural" | "touch" | "ranged-touch";

export interface DiceExpr {
  count: number;
  sides: number;
  bonus: number;
}

export interface AttackProfile {
  id: string;
  name: string;
  kind: AttackKind;
  damage: string;
  damageType: DamageType;
  critRange: number;
  critMultiplier: number;
  rangeIncrement: number;
  reachFeet: number;
  attackBonus: number;
  damageBonus: number;
  trip?: boolean;
}

export interface SpellSlotState {
  level: number;
  remaining: number;
  max: number;
}

export interface PreparedSpell {
  id: string;
  remaining: number;
}

export type CombatActionType =
  | "move"
  | "five-foot-step"
  | "attack"
  | "full-attack"
  | "charge"
  | "total-defense"
  | "withdraw"
  | "cast"
  | "rage"
  | "smite"
  | "lay-on-hands"
  | "stabilize"
  | "stand-up"
  | "face"
  | "swap-weapon"
  | "use-item"
  | "end-turn"
  | "aoo"
  | "decline-aoo";

export interface CombatAction {
  type: CombatActionType;
  actorId: string;
  path?: Position[];
  targetId?: string;
  attackId?: string;
  spellId?: string;
  itemId?: string;
  destination?: Position;
  facing?: number;
}

export interface DieRoll {
  sides: number;
  value: number;
}

export interface RollModifier {
  label: string;
  value: number;
}

export type SquareTone = "move" | "melee" | "charge" | "ranged";

export interface HighlightSquare extends Position {
  tone: SquareTone;
}

export interface CombatEvent {
  type: string;
  message: string;
  actorId?: string;
  targetId?: string;
  dice?: DieRoll[];
  bonus?: number;
  dc?: number;
  total?: number;
  attackKind?: AttackKind;
  path?: Position[];
  tag?: string;
  modifiers?: RollModifier[];
  cover?: number;
  dealt?: number;
}

export interface Combatant {
  id: string;
  name: string;
  team: Team;
  ownerId?: string;
  kind: "pc" | "monster";
  miniId?: string;
  size: Size;
  reachFeet: number;
  abilities: AbilityScores;
  hp: number;
  maxHp: number;
  armorBonus: number;
  shieldBonus: number;
  naturalArmor: number;
  deflection: number;
  dodge: number;
  maxDex: number | null;
  bab: number;
  initiativeBonus: number;
  saves: { fort: number; ref: number; will: number };
  speed: number;
  attacks: AttackProfile[];
  weaponItemId?: string;
  weaponTwoHanded?: boolean;
  spareWeapons?: { itemId: string; attack: AttackProfile; twoHanded: boolean }[];
  shieldItemId?: string | null;
  wornShieldBonus?: number;
  spellShieldBonus?: number;
  consumables?: string[];
  usedItems?: string[];
  burning?: number;
  position: Position;
  /** Direção visual em graus. 0 olha para +Y do mapa. */
  facing?: number;
  conditions: Condition[];
  feats: string[];
  sneakAttackDice: number;
  spells: PreparedSpell[];
  spellSlots: SpellSlotState[];
  casterLevel: number;
  /** Preparadas gastam a carga da magia; espontâneas gastam o espaço do nível. */
  spellcasting: "prepared" | "spontaneous" | "none";
  spellAbility: Ability;
  abilityBonus?: Partial<AbilityScores>;
  /** Tipo de criatura, como no livro: Humanoid, Undead, Animal. */
  creatureType?: string;
  level: number;
  favoredEnemy?: string;
  rageRemaining: number;
  rageRounds: number;
  rageHpBonus: number;
  smiteRemaining: number;
  smiteArmed: boolean;
  layOnHands: number;
  uncannyDodge: boolean;
  intelligence: number;
  cr: number;
  damageReduction: number;
  undead: boolean;
  construct: boolean;
  aooRemaining: number;
  aooMovementFrom?: string[];
  usedStandard: boolean;
  usedMove: boolean;
  usedFullRound: boolean;
  fiveFootStepUsed: boolean;
  movedThisTurn: boolean;
  movedFeet: number;
  flatFooted: boolean;
}

export interface ArenaMap {
  width: number;
  height: number;
  walls: string[];
  background?: string;
  scenarioName?: string;
}

export type AooMode = "auto" | "prompt";

export interface PendingAoo {
  reactorId: string;
  moverId: string;
  from: Position;
  reason: string;
  remainingPath: Position[];
  remainingReactorIds: string[];
  interrupted: CombatAction;
  moveOpts: { withdraw?: boolean; step?: boolean; charge?: boolean };
  skipProvoke?: boolean;
}

export interface LastMove {
  actorId: string;
  path: Position[];
  tag?: string;
}

export interface CombatState {
  seed: number;
  rngState: number;
  round: number;
  turnIndex: number;
  initiative: { id: string; total: number; dex: number }[];
  combatants: Combatant[];
  map: ArenaMap;
  log: CombatEvent[];
  status: "active" | "party_won" | "party_lost";
  actionLog: CombatAction[];
  pendingAoo?: PendingAoo;
  lastMove?: LastMove;
}

export type GearKey =
  | "head"
  | "neck"
  | "shoulders"
  | "arms"
  | "hands"
  | "ring1"
  | "ring2"
  | "feet";

export type EquipSlot = "weapon" | "armor" | "shield" | GearKey;

export interface StageReward {
  stage: number;
  xpEach: number;
  items: Record<string, string[]>;
}

export interface CharacterBuild {
  id: string;
  name: string;
  raceId: string;
  classId: string;
  level: number;
  alignment: Alignment;
  baseScores: AbilityScores;
  skillRanks: Record<string, number>;
  feats: string[];
  weaponId: string;
  armorId: string | null;
  shieldId: string | null;
  spells: string[];
  xp: number;
  ownerId?: string;
  tokenId?: string;
  bag?: string[];
  gear?: Partial<Record<GearKey, string>>;
  weaponFocusId?: string;
  favoredEnemy?: string;
  /** Troco da criação, em peças de cobre. Ausente nas fichas antigas. */
  goldCp?: number;
  /** Aumentos de atributo ganhos nos níveis 4, 8, 12, 16 e 20. */
  levelScores?: Partial<AbilityScores>;
}
