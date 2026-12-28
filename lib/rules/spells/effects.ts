import type { Ability, ActiveEffectBonusType, Condition, DamageType, FlightCapability, SaveType } from "../types";
import { canonicalizeSpellId } from "./canonical-id";

export type SpellEffectFamily =
  | { kind: "magic-missile" }
  | { kind: "power-word" }
  | { kind: "p8-regenerate" }
  | {
      kind: "cure";
      dice: string;
      maxCasterBonus: number;
      flatAmount?: number;
      /** Cura Completa (`spell-heal` / `heal-mass`): 10 × NC (máx. 150 / 250) + limpa condições. */
      perCasterLevel?: number;
      maxFlatHeal?: number;
      clearsConditions?: Condition[];
      clearsAbilityDamage?: boolean;
      /** Lote P1B: cura em massa (alcance Curto, sem ataque de toque, múltiplos alvos <= 30 pés entre si). */
      massMultiTarget?: {
        maxPerCl?: number;
        unlimitedCount?: boolean;
        spreadFeet: number;
      };
    }
  | {
      kind: "buff";
      effectId: string;
      label: string;
      /** Duração em rodadas por NC (ou fixa). */
      roundsPerCl?: number;
      fixedRounds?: number;
      /** Duração com base + 1 rodada/NC limitada a teto (ex.: Vigor Menor em Massa: 10 + NC, máx. 25). */
      baseRoundsPlusPerCl?: { base: number; maxRounds: number };
      alliesInRadiusFeet?: number;
      /** Limite de aliados afetados por 1 a cada N níveis de conjurador (ex.: Vigor Menor em Massa). */
      maxAlliesDivisor?: number;
      /** Raio máximo de dispersão entre aliados a partir do alvo primário (ex.: 30 pés). */
      allySpreadFeet?: number;
      bonusType?: ActiveEffectBonusType;
      armorBonus?: number;
      shieldBonus?: number;
      blocksMagicMissile?: boolean;
      deflectionBase?: number;
      /** Escalonamento +1 a cada N níveis a partir de `deflectionStepStart` (ex.: Escudo da Fé). */
      deflectionStep?: { every: number; maxBonus: number };
      naturalArmorBase?: number;
      naturalArmorStep?: { startCl: number; every: number; maxBonus: number };
      abilityBonus?: Partial<Record<Ability, number>>;
      attackBonus?: number;
      /** Bônus igual no ataque e dano de arma: +1 por N NC, mínimo/máximo explícitos. */
      attackAndWeaponDamageStep?: {everyCl:number;minBonus:number;maxBonus:number};
      meleeAttackBonus?: number;
      meleeDamageBonus?: number;
      /** Dano corpo a corpo por melhoria que escala +1/NC até um teto (ex.: Espinhos máx. +10). */
      meleeDamagePerCl?: { maxBonus: number };
      acBonus?: number;
      luckAcBonus?: number;
      saveBonus?: number;
      fearSaveBonus?: number;
      refBonus?: number;
      speedBonus?: number;
      extraAttack?: boolean;
      extraMeleeAttack?: boolean;
      fastHealing?: number;
      /** Bônus aumentado quando aliado venera a mesma divindade do conjurador (ex.: Recitação +3). */
      sameDeityAlliesBonus?: {
        attackBonus?: number;
        luckAcBonus?: number;
        saveBonus?: number;
      };
      /** Vestimenta Mágica: +1 de melhoria a cada N NC (máx. +5) em armadura/roupa ou escudo. */
      magicVestment?: { stepCl: number; maxBonus: number };
      /** Aura de Círculo Mágico contra o Mal (raio em pés a partir do alvo). */
      magicCircleAgainstEvilRadiusFeet?: number;
      /** Penalidade em ataques corpo a corpo contra o portador (ex.: Armadura Luminosa Maior −4). */
      meleeAttackerPenalty?: number;
      /** Sacrifício de dano de atributo no conjurador ao encerrar/dissipar (ex.: Santificadas). */
      sacrificeOnEnd?: { ability: Ability; dice: string };
      /** Magia Santificada: exige conjurador e alvo Bondosos (quando tendência está informada). */
      requiresGoodCasterAndTarget?: boolean;
      /** Espinhos: dobra a margem de ameaça da arma corpo a corpo de madeira. */
      doublesWeaponCritRange?: boolean;
      requiresWoodenMeleeWeapon?: boolean;
      tempHpDice?: string;
      tempHpFlat?: number;
      tempHpPerCasterLevel?: number;
      baseAttackBonusEqualsLevel?: boolean;
      tempHpMaxCl?: number;
      grantsFearImmunity?: boolean;
      legacyFeat?: "blessed" | "resistance";
      clearsConditions?: Condition[];
      /** Efeito adverso simétrico em inimigos no mesmo raio (ex.: Oração). */
      enemyPenalty?: {
        attackBonus: number;
        saveBonus: number;
      };
      /** Concede voo mágico temporário (ex.: magia Voo 60/40 pés boa). */
      grantsFlight?: FlightCapability;
      /** Queda Suave ativa (evita dano de queda e pouso caído). */
      featherFall?: boolean;
      /** Campo Antimagia emanado em raio (pés) a partir do alvo; não dissipável por Dissipar Magia. */
      antimagicFieldRadiusFeet?: number;
      /** Permite sobrescrever dissipabilidade padrão (ex.: Campo Antimagia = false). */
      dispellable?: boolean;
      /** Lote P1A: comportamento especializado resolvido via `p1a-rules.ts` sem criar segundo motor. */
      p1aMechanic?:
        | "magic-weapon"
        | "magic-weapon-greater"
        | "magic-fang"
        | "magic-fang-greater"
        | "righteous-might"
        | "protection-from-evil"
        | "resist-energy"
        | "protection-from-energy"
        | "stoneskin"
        | "shield-other"
        | "death-ward"
        | "freedom-of-movement"
        | "spell-immunity";
      /** Restringe `speedBonus` à modalidade terrestre (ex.: Passos Longos). */
      speedBonusLandOnly?: boolean;
      /** Lote P1B: buff especializado resolvido via `p1b-combat.ts`. */
      p1bMechanic?: "spell-resistance";
      /** Lote P2: buff defensivo/sensorial/planar resolvido via `p2-combat.ts`. */
      p2Mechanic?:
        | "invisibility"
        | "invisibility-greater"
        | "true-seeing"
        | "mirror-image"
        | "blur"
        | "displacement"
        | "blink"
        | "obscuring-mist";
      /** Lote P6-BUFFS: buff de grupo/moral/PV temp resolvido via `p6-mass-buffs/engine-adapter.ts`. */
      p6MassBuffMechanic?:
        | "bears-endurance-mass"
        | "bulls-strength-mass"
        | "cats-grace-mass"
        | "eagles-splendor-mass"
        | "foxs-cunning-mass"
        | "owls-wisdom-mass"
        | "good-hope"
        | "heroism-greater"
        | "virtue";
      /** Lote P6-DEFESA: proteção/imunidade/resistência resolvida via `p6-defenses/engine-adapter.ts`. */
      p6DefenseMechanic?:
        | "protection-from-arrows"
        | "entropic-shield"
        | "protection-from-chaos"
        | "protection-from-good"
        | "protection-from-law"
        | "magic-circle-against-chaos"
        | "magic-circle-against-good"
        | "magic-circle-against-law"
        | "spell-immunity-greater"
        | "mind-blank";
    }
  | {
      kind: "ray-or-touch";
      touch: boolean;
      damageDice?: string;
      /** Dado por NC (ex.: Toque Chocante 1d6/NC máx. 5d6; Toque Vampírico 1d6 cada 2 NC máx. 10d6). */
      dicePerCl?: { die: number; stepCl: number; maxDice: number };
      damageBonusMaxCl?: number;
      damageType: DamageType;
      /** Múltiplos raios escalando por NC (ex.: Raio Ardente: 1 em NC 1, 2 em NC 7, 3 em NC 11). */
      rayThresholds?: number[];
      /** Energia negativa (Infligir Ferimentos): causa dano em vivos, cura mortos-vivos, não afeta construtos. */
      negativeEnergy?: boolean;
      undeadOnly?: boolean;
      save?: SaveType;
      onSave?: "half" | "negates";
      applyCondition?: Condition;
      conditionRoundsPerCl?: number;
      /** Dano contínuo (Flecha Ácida): aplica `dotDice` por `1 + floor(NC/3)` rodadas. */
      dot?: { dice: string; damageType: DamageType; roundsDivisor: number; maxRounds: number };
      /** Concede PV temporários iguais ao dano causado (Toque Vampírico). */
      grantTempHpFromDamage?: boolean;
      /** Penalidade temporária de atributo (Raio do Enfraquecimento): não reduz abaixo de 1. */
      abilityPenalty?: { ability: Ability; dice: string; bonusDivisor: number; maxBonus: number; roundsPerCl: number };
      /** Lote P6-DANO: mecânica de toque/raio especializada resolvida via `p6-damage/runtime-adapter.ts`. */
      p6DamageMechanic?: "searing-light" | "harm" | "inflict-minor-wounds" | "blight";
    }
  | {
      kind: "area-damage";
      damageType: DamageType;
      secondaryDamage?: { dice: string; type: DamageType };
      dice?: string;
      dicePerCl?: { die: number; maxDice: number };
      save?: SaveType;
      onSave?: "half" | "negates";
      evasionEligible?: boolean;
      sourceLabelPt: string;
      /** Cria zona de terreno difícil após o impacto (Tempestade Glacial). */
      createsDifficultTerrain?: boolean;
      /** Efeito secundário em caso de falha na resistência (ex.: Explosão Sonora → atordoado 1 rodada). */
      secondarySaveCondition?: {
        save: SaveType;
        condition: Condition;
        rounds: number;
      };
      /** Corrente de Relâmpagos: acerta alvos secundários a até 9 m com metade do dano. */
      chainSecondaryRadiusFeet?: number;
      /** Coluna de Chamas (SRD 3.5): divide dano pós-TR/Evasão em 50% fogo e 50% divino (mitigação de fogo só na parcela fogo). */
      splitFireDivine?: boolean;
      /** Cilindro vertical 3D em pés (ex.: Coluna de Chamas 10 pés raio × 40 pés altura, respeitando teto e LoE). */
      cylinderHeightFeet?: number;
      /** Área SRD 3.5 que atinge todas as criaturas no volume (inimigos, aliados e o próprio conjurador), nunca filtrando aliados. */
      affectsAlliesAndSelf?: boolean;
      /** Lote P6-DANO: mecânica de área especializada resolvida via `p6-damage/runtime-adapter.ts`. */
      p6DamageMechanic?: "shout" | "shout-greater" | "sunburst" | "freezing-sphere";
    }
  | {
      kind: "p6-multi-damage";
      mechanic: "horrid-wilting";
      spreadFeet: 60;
    }
  | {
      kind: "mass-negative-energy";
      dice: string;
      maxCasterBonus: number;
      spreadFeet: number;
    }
  | {kind:"instant-death";mechanic:"finger-of-death"|"power-word-kill"}
  | {kind:"p7-ray-exhaustion"}
  | {kind:"p7-touch-idiocy"}
  | {kind:"p7-enervation"}
  | { kind: "p7-waves"; effectId: string; label: string }
  | {
      kind: "control";
      effectId: string;
      label: string;
      save: SaveType;
      descriptor?: "fear" | "sleep" | "mind-affecting" | "paralysis";
      humanoidOnly?: boolean;
      maxTargetHd?: number;
      livingOnly?: boolean;
      /** Modo Sono (orçamento de DV). */
      hdBudget?: number;
      /** Modo Leque Cromático (efeito escalonado por DV). */
      colorSpray?: boolean;
      onFailCondition?: Condition;
      onFailRoundsDice?: string;
      onFailRoundsPerCl?: number;
      onFailFixedRounds?: number;
      onSaveCondition?: Condition;
      onSaveRounds?: number;
      onFailAttackPenalty?: number;
      onFailFearSavePenalty?: number;
      onFailSlowed?: boolean;
      createsZone?: "web" | "difficult-terrain";
      zoneRoundsPerCl?: number;
      /** Lote P2: controle/zona/ocultação/encantamento resolvido via `p2-combat.ts`. */
      p2Mechanic?:
        | "glitterdust"
        | "blindness-deafness"
        | "silence"
        | "fog-cloud"
        | "solid-fog"
        | "sleet-storm"
        | "hold-monster"
        | "hold-animal"
        | "hideous-laughter"
        | "charm-person"
        | "charm-animal"
        | "dominate-person";
      /** Lote P6-BUFFS: cone debuff `crushing-despair` resolvido via `p6-mass-buffs/engine-adapter.ts`. */
      p6ControlMechanic?: "crushing-despair";
    }
  | {
      kind: "dispel";
      maxClBonus: number;
      /** Dissipar Magia Maior pode dissipar maldições removíveis por Remover Maldição mesmo quando não dissipáveis por Dissipar Magia comum. */
      canDispelCurses?: boolean;
      /** Dissipar Magia Maior suporta dissipação de área (explosão 6 m, 1 efeito de maior NC por criatura). */
      supportsAreaDispel?: boolean;
      p1bMechanic?: "break-enchantment" | "dispel-magic-greater";
    }
  | {
      kind: "cleanse";
      label: string;
      alliesInRadiusFeet?: number;
      clearsConditions: Condition[];
      clearsPoisonEffects?: boolean;
      grantFearSaveBonus?: { bonus: number; rounds: number };
      p1bMechanic?:
        | "restoration-lesser"
        | "restoration"
        | "restoration-greater"
        | "remove-paralysis"
        | "remove-blindness-deafness"
        | "remove-disease";
    };

/**
 * Registro declarativo e 100% tipado dos efeitos de combate das magias executáveis no DVinte.
 * Zero `eval`, zero parsing de texto em runtime.
 */
export const SPELL_EFFECTS: Readonly<Record<string, SpellEffectFamily>> = {
  // === 27 magias originais (com todas as 6 lacunas parciais fechadas) ===
  "magic-missile": { kind: "magic-missile" },
  "cure-minor-wounds": { kind: "cure", dice: "1d1", maxCasterBonus: 0, flatAmount: 1 },
  "cure-light-wounds": { kind: "cure", dice: "1d8", maxCasterBonus: 5 },
  "cure-moderate-wounds": { kind: "cure", dice: "2d8", maxCasterBonus: 10 },
  "cure-serious-wounds": { kind: "cure", dice: "3d8", maxCasterBonus: 15 },
  "cure-critical-wounds": { kind: "cure", dice: "4d8", maxCasterBonus: 20 },
  "mage-armor": {
    kind: "buff",
    effectId: "spell:mage-armor",
    label: "Armadura Arcana",
    roundsPerCl: 600,
    armorBonus: 4,
  },
  shield: {
    kind: "buff",
    effectId: "spell:shield",
    label: "Escudo Arcano",
    roundsPerCl: 10,
    shieldBonus: 4,
    blocksMagicMissile: true,
  },
  bless: {
    kind: "buff",
    effectId: "spell:bless",
    label: "Bênção",
    roundsPerCl: 10,
    alliesInRadiusFeet: 50,
    bonusType: "morale",
    attackBonus: 1,
    fearSaveBonus: 1,
    legacyFeat: "blessed",
  },
  resistance: {
    kind: "buff",
    effectId: "spell:resistance",
    label: "Resistência",
    fixedRounds: 10,
    bonusType: "resistance",
    saveBonus: 1,
    legacyFeat: "resistance",
  },
  "shield-of-faith": {
    kind: "buff",
    effectId: "spell:shield-of-faith",
    label: "Escudo da Fé",
    roundsPerCl: 10,
    bonusType: "deflection",
    deflectionBase: 2,
    deflectionStep: { every: 6, maxBonus: 5 },
  },
  "bulls-strength": {
    kind: "buff",
    effectId: "spell:bulls-strength",
    label: "Força do Touro",
    roundsPerCl: 10,
    bonusType: "enhancement",
    abilityBonus: { str: 4 },
  },
  "ray-of-frost": {
    kind: "ray-or-touch",
    touch: false,
    damageDice: "1d3",
    damageType: "cold",
  },
  "acid-splash": {
    kind: "ray-or-touch",
    touch: false,
    damageDice: "1d3",
    damageType: "acid",
  },
  "disrupt-undead": {
    kind: "ray-or-touch",
    touch: false,
    damageDice: "1d6",
    damageType: "force",
    undeadOnly: true,
  },
  "shocking-grasp": {
    kind: "ray-or-touch",
    touch: true,
    dicePerCl: { die: 6, stepCl: 1, maxDice: 5 },
    damageType: "electricity",
  },
  "scorching-ray": {
    kind: "ray-or-touch",
    touch: false,
    damageDice: "4d6",
    damageType: "fire",
    rayThresholds: [1, 7, 11],
  },
  "touch-of-fatigue": {
    kind: "ray-or-touch",
    touch: true,
    damageType: "force",
    save: "fort",
    onSave: "negates",
    applyCondition: "fatigued",
    conditionRoundsPerCl: 1,
  },
  "inflict-light-wounds": {
    kind: "ray-or-touch",
    touch: true,
    negativeEnergy: true,
    damageDice: "1d8",
    damageBonusMaxCl: 5,
    damageType: "force",
    save: "will",
    onSave: "half",
  },
  "power-word-blind": { kind: "power-word" },
  "power-word-stun": { kind: "power-word" },
  "daze-monster": { kind: "control", effectId: "spell:daze-monster", label: "Pasmar Monstro",
    save: "will", descriptor: "mind-affecting", onFailCondition: "dazed", onFailFixedRounds: 1 },
  daze: {
    kind: "control",
    effectId: "spell:daze",
    label: "Pasmar",
    save: "will",
    descriptor: "mind-affecting",
    humanoidOnly: true,
    maxTargetHd: 4,
    onFailCondition: "dazed",
    onFailFixedRounds: 1,
  },
  sleep: {
    kind: "control",
    effectId: "spell:sleep",
    label: "Sono",
    save: "will",
    descriptor: "sleep",
    livingOnly: true,
    hdBudget: 4,
    maxTargetHd: 4,
  },
  "color-spray": {
    kind: "control",
    effectId: "spell:color-spray",
    label: "Leque Cromático",
    save: "will",
    descriptor: "mind-affecting",
    colorSpray: true,
  },
  "burning-hands": {
    kind: "area-damage",
    damageType: "fire",
    dicePerCl: { die: 4, maxDice: 5 },
    save: "ref",
    onSave: "half",
    evasionEligible: true,
    sourceLabelPt: "fogo",
  },
  fireball: {
    kind: "area-damage",
    damageType: "fire",
    dicePerCl: { die: 6, maxDice: 10 },
    save: "ref",
    onSave: "half",
    evasionEligible: true,
    sourceLabelPt: "fogo",
  },
  "ice-storm": {
    kind: "area-damage",
    damageType: "bludgeoning",
    dice: "3d6",
    secondaryDamage: { dice: "2d6", type: "cold" },
    sourceLabelPt: "gelo",
    createsDifficultTerrain: true,
  },
  "cone-of-cold": {
    kind: "area-damage",
    damageType: "cold",
    dicePerCl: { die: 6, maxDice: 15 },
    save: "ref",
    onSave: "half",
    evasionEligible: true,
    sourceLabelPt: "frio",
  },
  "flame-strike": {
    kind: "area-damage",
    damageType: "fire",
    dicePerCl: { die: 6, maxDice: 15 },
    save: "ref",
    onSave: "half",
    evasionEligible: true,
    splitFireDivine: true,
    cylinderHeightFeet: 40,
    affectsAlliesAndSelf: true,
    sourceLabelPt: "fogo divino",
  },

  // === Fase 5: 30 novas magias SRD 3.5 tipadas ===
  "lightning-bolt": {
    kind: "area-damage",
    damageType: "electricity",
    dicePerCl: { die: 6, maxDice: 10 },
    save: "ref",
    onSave: "half",
    evasionEligible: true,
    sourceLabelPt: "eletricidade",
  },
  "chain-lightning": {
    kind: "area-damage",
    damageType: "electricity",
    dicePerCl: { die: 6, maxDice: 20 },
    save: "ref",
    onSave: "half",
    evasionEligible: true,
    sourceLabelPt: "eletricidade",
    chainSecondaryRadiusFeet: 30,
  },
  "sound-burst": {
    kind: "area-damage",
    damageType: "sonic",
    dice: "1d8",
    sourceLabelPt: "sônico",
    secondarySaveCondition: {
      save: "fort",
      condition: "stunned",
      rounds: 1,
    },
  },
  "acid-arrow": {
    kind: "ray-or-touch",
    touch: false,
    damageDice: "2d4",
    damageType: "acid",
    dot: { dice: "2d4", damageType: "acid", roundsDivisor: 3, maxRounds: 6 },
  },
  "vampiric-touch": {
    kind: "ray-or-touch",
    touch: true,
    dicePerCl: { die: 6, stepCl: 2, maxDice: 10 },
    damageType: "force",
    grantTempHpFromDamage: true,
  },
  "ray-of-enfeeblement": {
    kind: "ray-or-touch",
    touch: false,
    damageType: "force",
    abilityPenalty: {
      ability: "str",
      dice: "1d6",
      bonusDivisor: 2,
      maxBonus: 5,
      roundsPerCl: 10,
    },
  },
  "inflict-moderate-wounds": {
    kind: "ray-or-touch",
    touch: true,
    negativeEnergy: true,
    damageDice: "2d8",
    damageBonusMaxCl: 10,
    damageType: "force",
    save: "will",
    onSave: "half",
  },
  "inflict-serious-wounds": {
    kind: "ray-or-touch",
    touch: true,
    negativeEnergy: true,
    damageDice: "3d8",
    damageBonusMaxCl: 15,
    damageType: "force",
    save: "will",
    onSave: "half",
  },
  "inflict-critical-wounds": {
    kind: "ray-or-touch",
    touch: true,
    negativeEnergy: true,
    damageDice: "4d8",
    damageBonusMaxCl: 20,
    damageType: "force",
    save: "will",
    onSave: "half",
  },
  barkskin: {
    kind: "buff",
    effectId: "spell:barkskin",
    label: "Pele de Árvore",
    roundsPerCl: 100,
    bonusType: "enhancement",
    naturalArmorBase: 2,
    naturalArmorStep: { startCl: 3, every: 3, maxBonus: 5 },
  },
  "cats-grace": {
    kind: "buff",
    effectId: "spell:cats-grace",
    label: "Agilidade do Gato",
    roundsPerCl: 10,
    bonusType: "enhancement",
    abilityBonus: { dex: 4 },
  },
  "bears-endurance": {
    kind: "buff",
    effectId: "spell:bears-endurance",
    label: "Vigor do Urso",
    roundsPerCl: 10,
    bonusType: "enhancement",
    abilityBonus: { con: 4 },
  },
  "foxs-cunning": {
    kind: "buff",
    effectId: "spell:foxs-cunning",
    label: "Astúcia da Raposa",
    roundsPerCl: 10,
    bonusType: "enhancement",
    abilityBonus: { int: 4 },
  },
  "owls-wisdom": {
    kind: "buff",
    effectId: "spell:owls-wisdom",
    label: "Sabedoria da Coruja",
    roundsPerCl: 10,
    bonusType: "enhancement",
    abilityBonus: { wis: 4 },
  },
  "eagles-splendor": {
    kind: "buff",
    effectId: "spell:eagles-splendor",
    label: "Esplendor da Águia",
    roundsPerCl: 10,
    bonusType: "enhancement",
    abilityBonus: { cha: 4 },
  },
  haste: {
    kind: "buff",
    effectId: "spell:haste",
    label: "Velocidade",
    roundsPerCl: 1,
    alliesInRadiusFeet: 30,
    attackBonus: 1,
    acBonus: 1,
    refBonus: 1,
    speedBonus: 30,
    extraAttack: true,
  },
  heroism: {
    kind: "buff",
    effectId: "spell:heroism",
    label: "Heroísmo",
    roundsPerCl: 100,
    bonusType: "morale",
    attackBonus: 2,
    saveBonus: 2,
  },
  aid: {
    kind: "buff",
    effectId: "spell:aid",
    label: "Ajuda",
    roundsPerCl: 10,
    bonusType: "morale",
    attackBonus: 1,
    fearSaveBonus: 1,
    tempHpDice: "1d8",
    tempHpMaxCl: 10,
  },
  prayer: {
    kind: "buff",
    effectId: "spell:prayer",
    label: "Oração",
    roundsPerCl: 1,
    alliesInRadiusFeet: 40,
    bonusType: "luck",
    attackBonus: 1,
    saveBonus: 1,
    enemyPenalty: { attackBonus: -1, saveBonus: -1 },
  },
  "spell-heal": {
    kind: "cure",
    dice: "1d1",
    maxCasterBonus: 0,
    perCasterLevel: 10,
    maxFlatHeal: 150,
    clearsConditions: ["fatigued", "shaken", "frightened", "panicked", "dazed", "stunned", "paralyzed"],
    clearsAbilityDamage: true,
  },
  "cause-fear": {
    kind: "control",
    effectId: "spell:cause-fear",
    label: "Causar Medo",
    save: "will",
    descriptor: "fear",
    livingOnly: true,
    maxTargetHd: 5,
    onFailCondition: "frightened",
    onFailRoundsDice: "1d4",
    onSaveCondition: "shaken",
    onSaveRounds: 1,
  },
  fear: {
    kind: "control",
    effectId: "spell:fear",
    label: "Medo",
    save: "will",
    descriptor: "fear",
    livingOnly: true,
    onFailCondition: "panicked",
    onFailRoundsPerCl: 1,
    onSaveCondition: "shaken",
    onSaveRounds: 1,
  },
  bane: {
    kind: "control",
    effectId: "spell:bane",
    label: "Perdição",
    save: "will",
    descriptor: "fear",
    livingOnly: true,
    onFailAttackPenalty: -1,
    onFailFearSavePenalty: -1,
    onFailRoundsPerCl: 10,
  },
  "hold-person": {
    kind: "control",
    effectId: "spell:hold-person",
    label: "Imobilizar Pessoa",
    save: "will",
    descriptor: "mind-affecting",
    humanoidOnly: true,
    onFailCondition: "paralyzed",
    onFailRoundsPerCl: 1,
  },
  slow: {
    kind: "control",
    effectId: "spell:slow",
    label: "Lentidão",
    save: "will",
    onFailSlowed: true,
    onFailRoundsPerCl: 1,
  },
  web: {
    kind: "control",
    effectId: "spell:web",
    label: "Teia",
    save: "ref",
    onFailCondition: "entangled",
    onFailRoundsPerCl: 100,
    createsZone: "web",
    zoneRoundsPerCl: 100,
  },
  entangle: {
    kind: "control",
    effectId: "spell:entangle",
    label: "Constrição",
    save: "ref",
    onFailCondition: "entangled",
    onFailRoundsPerCl: 10,
    createsZone: "difficult-terrain",
    zoneRoundsPerCl: 10,
  },
  "dispel-magic": {
    kind: "dispel",
    maxClBonus: 10,
  },
  "remove-fear": {
    kind: "cleanse",
    label: "Remover Medo",
    alliesInRadiusFeet: 30,
    clearsConditions: ["shaken", "frightened", "panicked"],
    grantFearSaveBonus: { bonus: 4, rounds: 100 },
  },
  "neutralize-poison": {
    kind: "cleanse",
    label: "Neutralizar Veneno",
    clearsConditions: [],
    clearsPoisonEffects: true,
  },

  // === Buffs táticos SRD 3.5 e magias suplementares prioritárias ===
  "divine-power": {
    kind: "buff",
    effectId: "spell:divine-power",
    label: "Poder Divino",
    roundsPerCl: 1,
    bonusType: "enhancement",
    abilityBonus: {str:6},
    baseAttackBonusEqualsLevel: true,
    tempHpPerCasterLevel: 1,
  },
  "divine-favor": {
    kind: "buff",
    effectId: "spell:divine-favor",
    label: "Favor Divino",
    fixedRounds: 10,
    bonusType: "luck",
    // PHB 3.5 errata 17/02/2006, p. 224: máximo +3 (SRD original +6).
    attackAndWeaponDamageStep: {everyCl:3,minBonus:1,maxBonus:3},
  },
  "magic-vestment": {
    kind: "buff",
    effectId: "spell:magic-vestment",
    label: "Vestimenta Mágica",
    roundsPerCl: 600,
    bonusType: "enhancement",
    magicVestment: { stepCl: 4, maxBonus: 5 },
  },
  "magic-circle-against-evil": {
    kind: "buff",
    effectId: "spell:magic-circle-against-evil",
    label: "Círculo Mágico contra o Mal",
    roundsPerCl: 100,
    magicCircleAgainstEvilRadiusFeet: 10,
  },
  "righteous-wrath-of-the-faithful": {
    kind: "buff",
    effectId: "spell:righteous-wrath-of-the-faithful",
    label: "Ira Justa dos Fiéis",
    roundsPerCl: 1,
    alliesInRadiusFeet: 30,
    bonusType: "morale",
    meleeAttackBonus: 3,
    meleeDamageBonus: 3,
    extraMeleeAttack: true,
  },
  recitation: {
    kind: "buff",
    effectId: "spell:recitation",
    label: "Recitação",
    roundsPerCl: 1,
    alliesInRadiusFeet: 60,
    bonusType: "luck",
    attackBonus: 2,
    luckAcBonus: 2,
    saveBonus: 2,
    sameDeityAlliesBonus: {
      attackBonus: 3,
      luckAcBonus: 3,
      saveBonus: 3,
    },
  },
  "finger-of-death":{kind:"instant-death",mechanic:"finger-of-death"},
  "power-word-kill":{kind:"instant-death",mechanic:"power-word-kill"},
  "vigor-lesser": {
    kind:"buff",effectId:"spell:vigor-lesser",label:"Vigor Menor",
    baseRoundsPlusPerCl:{base:10,maxRounds:15},fastHealing:1,
  },
  "vigorous-circle": {
    kind:"buff",effectId:"spell:vigorous-circle",label:"Círculo Vigoroso",
    baseRoundsPlusPerCl:{base:10,maxRounds:40},maxAlliesDivisor:2,allySpreadFeet:30,fastHealing:3,
  },
  "vigor-mass-lesser": {
    kind: "buff",
    effectId: "spell:vigor-mass-lesser",
    label: "Vigor Menor em Massa",
    baseRoundsPlusPerCl: { base: 10, maxRounds: 25 },
    maxAlliesDivisor: 2,
    allySpreadFeet: 30,
    fastHealing: 1,
  },
  spikes: {
    kind: "buff",
    effectId: "spell:spikes",
    label: "Espinhos",
    roundsPerCl: 600,
    bonusType: "enhancement",
    meleeAttackBonus: 2,
    meleeDamagePerCl: { maxBonus: 10 },
    doublesWeaponCritRange: true,
    requiresWoodenMeleeWeapon: true,
  },
  "luminous-armor-greater": {
    kind: "buff",
    effectId: "spell:luminous-armor-greater",
    label: "Armadura Luminosa Maior",
    roundsPerCl: 600,
    armorBonus: 8,
    meleeAttackerPenalty: -4,
    sacrificeOnEnd: { ability: "str", dice: "1d3" },
    requiresGoodCasterAndTarget: true,
  },

  // === Voo e combate aéreo SRD 3.5 ===
  fly: {
    kind: "buff",
    effectId: "spell:fly",
    label: "Voo",
    roundsPerCl: 10,
    grantsFlight: {
      sourceKind: "spell",
      sourceId: "spell:fly",
      labelPt: "Voo",
      speedFeet: 60,
      maneuverability: "good",
      affectedByMediumOrHeavyLoad: true,
      encumberedSpeedFeet: 40,
      prohibitsRun: true,
      gentleDescentOnEnd: true,
      suppressedByAntimagic: true,
    },
  },
  "feather-fall": {
    kind: "buff",
    effectId: "spell:feather-fall",
    label: "Queda Suave",
    roundsPerCl: 1,
    featherFall: true,
  },
  "antimagic-field": {
    kind: "buff",
    effectId: "spell:antimagic-field",
    label: "Campo Antimagia",
    roundsPerCl: 100,
    antimagicFieldRadiusFeet: 10,
    dispellable: false,
  },

  // === Lote P1A (Ramza & Summit — armas, buffs e proteções SRD 3.5) ===
  "magic-weapon": {
    kind: "buff",
    effectId: "spell:magic-weapon",
    label: "Arma Mágica",
    roundsPerCl: 10,
    bonusType: "enhancement",
    p1aMechanic: "magic-weapon",
  },
  "magic-weapon-greater": {
    kind: "buff",
    effectId: "spell:magic-weapon-greater",
    label: "Arma Mágica Maior",
    roundsPerCl: 600,
    bonusType: "enhancement",
    p1aMechanic: "magic-weapon-greater",
  },
  "magic-fang": {
    kind: "buff",
    effectId: "spell:magic-fang",
    label: "Presa Mágica",
    roundsPerCl: 10,
    bonusType: "enhancement",
    p1aMechanic: "magic-fang",
  },
  "magic-fang-greater": {
    kind: "buff",
    effectId: "spell:magic-fang-greater",
    label: "Presa Mágica Maior",
    roundsPerCl: 600,
    bonusType: "enhancement",
    p1aMechanic: "magic-fang-greater",
  },
  "righteous-might": {
    kind: "buff",
    effectId: "spell:righteous-might",
    label: "Força dos Justos",
    roundsPerCl: 1,
    p1aMechanic: "righteous-might",
  },
  "protection-from-evil": {
    kind: "buff",
    effectId: "spell:protection-from-evil",
    label: "Proteção contra o Mal",
    roundsPerCl: 10,
    p1aMechanic: "protection-from-evil",
  },
  "resist-energy": {
    kind: "buff",
    effectId: "spell:resist-energy",
    label: "Resistir a Energia",
    roundsPerCl: 100,
    p1aMechanic: "resist-energy",
  },
  "protection-from-energy": {
    kind: "buff",
    effectId: "spell:protection-from-energy",
    label: "Proteção contra Energia",
    roundsPerCl: 100,
    p1aMechanic: "protection-from-energy",
  },
  stoneskin: {
    kind: "buff",
    effectId: "spell:stoneskin",
    label: "Pele Rochosa",
    roundsPerCl: 100,
    p1aMechanic: "stoneskin",
  },
  "spell-jump": { kind:"buff",effectId:"spell:spell-jump",label:"Salto",roundsPerCl:10,bonusType:"enhancement" },
  "remove-curse": {kind:"cleanse",label:"Remover Maldição",clearsConditions:[]},
  "expeditious-retreat": {
    kind: "buff", effectId: "spell:expeditious-retreat", label: "Recuo Acelerado",
    roundsPerCl: 10, bonusType: "enhancement", speedBonus: 30, speedBonusLandOnly: true,
  },
  "false-life": {
    kind: "buff", effectId: "spell:false-life", label: "Vitalidade Ilusória",
    roundsPerCl: 600, tempHpDice: "1d10", tempHpMaxCl: 10,
  },
  longstrider: {
    kind: "buff",
    effectId: "spell:longstrider",
    label: "Passos Longos",
    roundsPerCl: 600,
    bonusType: "enhancement",
    speedBonus: 10,
    speedBonusLandOnly: true,
  },
  "shield-other": {
    kind: "buff",
    effectId: "spell:shield-other",
    label: "Escudo no Outro",
    roundsPerCl: 600,
    p1aMechanic: "shield-other",
  },
  "death-ward": {
    kind: "buff",
    effectId: "spell:death-ward",
    label: "Proteção contra a Morte",
    roundsPerCl: 10,
    p1aMechanic: "death-ward",
  },
  "freedom-of-movement": {
    kind: "buff",
    effectId: "spell:freedom-of-movement",
    label: "Movimentação Livre",
    roundsPerCl: 100,
    p1aMechanic: "freedom-of-movement",
  },
  "spell-immunity": {
    kind: "buff",
    effectId: "spell:spell-immunity",
    label: "Imunidade à Magia",
    roundsPerCl: 100,
    p1aMechanic: "spell-immunity",
  },

  // === Lote P1B (cura em massa, restauração, limpeza de condições, Dissipar Magia Maior e RM) ===
  "cure-light-wounds-mass": {
    kind: "cure",
    dice: "1d8",
    maxCasterBonus: 25,
    massMultiTarget: { maxPerCl: 1, spreadFeet: 30 },
  },
  "cure-moderate-wounds-mass": {
    kind: "cure",
    dice: "2d8",
    maxCasterBonus: 30,
    massMultiTarget: { maxPerCl: 1, spreadFeet: 30 },
  },
  "cure-serious-wounds-mass": {
    kind: "cure",
    dice: "3d8",
    maxCasterBonus: 35,
    massMultiTarget: { maxPerCl: 1, spreadFeet: 30 },
  },
  "cure-critical-wounds-mass": {
    kind: "cure",
    dice: "4d8",
    maxCasterBonus: 40,
    massMultiTarget: { maxPerCl: 1, spreadFeet: 30 },
  },
  "heal-mass": {
    kind: "cure",
    dice: "1d1",
    maxCasterBonus: 0,
    perCasterLevel: 10,
    maxFlatHeal: 250,
    clearsConditions: [
      "blinded",
      "deafened",
      "diseased",
      "confused",
      "dazed",
      "stunned",
      "fatigued",
      "exhausted",
    ],
    clearsAbilityDamage: true,
    massMultiTarget: { unlimitedCount: true, spreadFeet: 30 },
  },
  "restoration-lesser": {
    kind: "cleanse",
    label: "Restauração Menor",
    clearsConditions: [],
    p1bMechanic: "restoration-lesser",
  },
  restoration: {
    kind: "cleanse",
    label: "Restauração",
    clearsConditions: [],
    p1bMechanic: "restoration",
  },
  "restoration-greater": {
    kind: "cleanse",
    label: "Restauração Maior",
    clearsConditions: [],
    p1bMechanic: "restoration-greater",
  },
  "remove-paralysis": {
    kind: "cleanse",
    label: "Remover Paralisia",
    clearsConditions: [],
    p1bMechanic: "remove-paralysis",
  },
  "remove-blindness-deafness": {
    kind: "cleanse",
    label: "Remover Cegueira/Surdez",
    clearsConditions: [],
    p1bMechanic: "remove-blindness-deafness",
  },
  "remove-disease": {
    kind: "cleanse",
    label: "Remover Doença",
    clearsConditions: ["diseased"],
    p1bMechanic: "remove-disease",
  },
  "break-enchantment": {
    kind: "dispel",
    maxClBonus: 15,
    p1bMechanic: "break-enchantment",
  },
  "dispel-magic-greater": {
    kind: "dispel",
    maxClBonus: 20,
    canDispelCurses: true,
    supportsAreaDispel: true,
    p1bMechanic: "dispel-magic-greater",
  },
  "spell-resistance": {
    kind: "buff",
    effectId: "spell:spell-resistance",
    label: "Resistência à Magia",
    roundsPerCl: 10,
    p1bMechanic: "spell-resistance",
  },

  // === Lote P2 (Cloud of War e IA — 17 magias SRD 3.5) ===
  invisibility: {
    kind: "buff",
    effectId: "spell:invisibility",
    label: "Invisibilidade",
    roundsPerCl: 10,
    p2Mechanic: "invisibility",
  },
  "invisibility-greater": {
    kind: "buff",
    effectId: "spell:invisibility-greater",
    label: "Invisibilidade Maior",
    roundsPerCl: 1,
    p2Mechanic: "invisibility-greater",
  },
  "true-seeing": {
    kind: "buff",
    effectId: "spell:true-seeing",
    label: "Visão da Verdade",
    roundsPerCl: 10,
    p2Mechanic: "true-seeing",
  },
  "mirror-image": {
    kind: "buff",
    effectId: "spell:mirror-image",
    label: "Imagem Espelhada",
    roundsPerCl: 10,
    p2Mechanic: "mirror-image",
  },
  blur: {
    kind: "buff",
    effectId: "spell:blur",
    label: "Nublar",
    roundsPerCl: 10,
    p2Mechanic: "blur",
  },
  displacement: {
    kind: "buff",
    effectId: "spell:displacement",
    label: "Deslocamento",
    roundsPerCl: 1,
    p2Mechanic: "displacement",
  },
  blink: {
    kind: "buff",
    effectId: "spell:blink",
    label: "Piscar",
    roundsPerCl: 1,
    p2Mechanic: "blink",
  },
  "obscuring-mist": {
    kind: "buff",
    effectId: "spell:obscuring-mist",
    label: "Névoa Obscurecente",
    roundsPerCl: 10,
    p2Mechanic: "obscuring-mist",
  },
  glitterdust: {
    kind: "control",
    effectId: "spell:glitterdust",
    label: "Poeira Ofuscante",
    save: "will",
    onFailCondition: "blinded",
    onFailRoundsPerCl: 1,
    p2Mechanic: "glitterdust",
  },
  "blindness-deafness": {
    kind: "control",
    effectId: "spell:blindness-deafness",
    label: "Cegueira/Surdez",
    save: "fort",
    livingOnly: true,
    p2Mechanic: "blindness-deafness",
  },
  silence: {
    kind: "control",
    effectId: "spell:silence",
    label: "Silêncio",
    save: "will",
    p2Mechanic: "silence",
  },
  "fog-cloud": {
    kind: "control",
    effectId: "spell:fog-cloud",
    label: "Fog Cloud",
    save: "ref",
    p2Mechanic: "fog-cloud",
  },
  "solid-fog": {
    kind: "control",
    effectId: "spell:solid-fog",
    label: "Névoa Sólida",
    save: "ref",
    p2Mechanic: "solid-fog",
  },
  "sleet-storm": {
    kind: "control",
    effectId: "spell:sleet-storm",
    label: "Sleet Storm",
    save: "ref",
    p2Mechanic: "sleet-storm",
  },
  regenerate: { kind: "p8-regenerate" },
  "find-traps": {kind:"buff",effectId:"spell:find-traps",label:"Encontrar Armadilhas",roundsPerCl:10},
  "ray-of-exhaustion": {kind:"p7-ray-exhaustion"},
  "touch-of-idiocy": {kind:"p7-touch-idiocy"},
  "enervation": {kind:"p7-enervation"},
  "waves-of-fatigue": {
    kind: "p7-waves", effectId: "spell:waves-of-fatigue", label: "Ondas de Fadiga",
  },
  "waves-of-exhaustion": {
    kind: "p7-waves", effectId: "spell:waves-of-exhaustion", label: "Ondas de Exaustão",
  },
  "hideous-laughter": {
    kind: "control",
    effectId: "spell:hideous-laughter",
    label: "Gargalhada Histérica",
    save: "will",
    descriptor: "mind-affecting",
    onFailCondition: "laughing",
    onFailRoundsPerCl: 1,
    p2Mechanic: "hideous-laughter",
  },
  "hold-animal": {
    kind: "control",
    effectId: "spell:hold-animal",
    label: "Imobilizar Animal",
    save: "will",
    descriptor: "mind-affecting",
    livingOnly: true,
    onFailCondition: "paralyzed",
    onFailRoundsPerCl: 1,
    p2Mechanic: "hold-animal",
  },
  "hold-monster": {
    kind: "control",
    effectId: "spell:hold-monster",
    label: "Imobilizar Monstro",
    save: "will",
    descriptor: "mind-affecting",
    livingOnly: true,
    onFailCondition: "paralyzed",
    onFailRoundsPerCl: 1,
    p2Mechanic: "hold-monster",
  },
  "charm-person": {
    kind: "control",
    effectId: "spell:charm-person",
    label: "Enfeitiçar Pessoa",
    save: "will",
    descriptor: "mind-affecting",
    humanoidOnly: true,
    p2Mechanic: "charm-person",
  },
  "charm-animal": {
    kind: "control",
    effectId: "spell:charm-animal",
    label: "Enfeitiçar Animal",
    save: "will",
    descriptor: "mind-affecting",
    livingOnly: true,
    p2Mechanic: "charm-animal",
  },
  "dominate-person": {
    kind: "control",
    effectId: "spell:dominate-person",
    label: "Dominar Pessoa",
    save: "will",
    descriptor: "mind-affecting",
    humanoidOnly: true,
    p2Mechanic: "dominate-person",
  },

  // === Lote R2-B (Energia Negativa em Massa — 4 IDs SRD 3.5; Despedaçar permanece Consulta/não registrado) ===
  "inflict-light-wounds-mass": {
    kind: "mass-negative-energy",
    dice: "1d8",
    maxCasterBonus: 25,
    spreadFeet: 30,
  },
  "inflict-moderate-wounds-mass": {
    kind: "mass-negative-energy",
    dice: "2d8",
    maxCasterBonus: 30,
    spreadFeet: 30,
  },
  "inflict-serious-wounds-mass": {
    kind: "mass-negative-energy",
    dice: "3d8",
    maxCasterBonus: 35,
    spreadFeet: 30,
  },
  "inflict-critical-wounds-mass": {
    kind: "mass-negative-energy",
    dice: "4d8",
    maxCasterBonus: 40,
    spreadFeet: 30,
  },

  // === Lote P6-DANO (11 magias de dano direto e de área compatíveis com o motor atual; selo `reference` preservado) ===
  "polar-ray": {
    kind: "ray-or-touch",
    touch: false,
    dicePerCl: { die: 6, stepCl: 1, maxDice: 25 },
    damageType: "cold",
  },
  "searing-light": {
    kind: "ray-or-touch",
    touch: false,
    damageType: "magic",
    p6DamageMechanic: "searing-light",
  },
  shout: {
    kind: "area-damage",
    damageType: "sonic",
    dice: "5d6",
    save: "fort",
    onSave: "half",
    evasionEligible: false,
    affectsAlliesAndSelf: true,
    sourceLabelPt: "sônico",
    p6DamageMechanic: "shout",
  },
  "shout-greater": {
    kind: "area-damage",
    damageType: "sonic",
    dice: "10d6",
    save: "fort",
    onSave: "half",
    evasionEligible: false,
    affectsAlliesAndSelf: true,
    sourceLabelPt: "sônico",
    p6DamageMechanic: "shout-greater",
  },
  sunburst: {
    kind: "area-damage",
    damageType: "magic",
    dice: "6d6",
    save: "ref",
    onSave: "half",
    evasionEligible: true,
    affectsAlliesAndSelf: true,
    sourceLabelPt: "luz solar",
    p6DamageMechanic: "sunburst",
  },
  "delayed-blast-fireball": {
    kind: "area-damage",
    damageType: "fire",
    dicePerCl: { die: 6, maxDice: 20 },
    save: "ref",
    onSave: "half",
    evasionEligible: true,
    affectsAlliesAndSelf: true,
    sourceLabelPt: "fogo",
  },
  "horrid-wilting": {
    kind: "p6-multi-damage",
    mechanic: "horrid-wilting",
    spreadFeet: 60,
  },
  harm: {
    kind: "ray-or-touch",
    touch: true,
    negativeEnergy: true,
    damageType: "magic",
    save: "will",
    onSave: "half",
    p6DamageMechanic: "harm",
  },
  "inflict-minor-wounds": {
    kind: "ray-or-touch",
    touch: true,
    negativeEnergy: true,
    damageDice: "1d1",
    damageBonusMaxCl: 0,
    damageType: "magic",
    save: "will",
    onSave: "negates",
    p6DamageMechanic: "inflict-minor-wounds",
  },
  "freezing-sphere": {
    kind: "area-damage",
    damageType: "cold",
    dicePerCl: { die: 6, maxDice: 15 },
    save: "ref",
    onSave: "half",
    evasionEligible: true,
    affectsAlliesAndSelf: true,
    sourceLabelPt: "frio",
    p6DamageMechanic: "freezing-sphere",
  },
  blight: {
    kind: "ray-or-touch",
    touch: true,
    damageType: "magic",
    save: "fort",
    onSave: "half",
    p6DamageMechanic: "blight",
  },

  // === Lote P6-BUFFS (10 magias de buffs/debuffs numéricos de grupo; `rage` aguarda concentração; selo `reference` preservado) ===
  "bears-endurance-mass": {
    kind: "buff",
    effectId: "spell:bears-endurance-mass",
    label: "Vigor do Urso em Massa",
    roundsPerCl: 10,
    bonusType: "enhancement",
    abilityBonus: { con: 4 },
    p6MassBuffMechanic: "bears-endurance-mass",
  },
  "bulls-strength-mass": {
    kind: "buff",
    effectId: "spell:bulls-strength-mass",
    label: "Força do Touro em Massa",
    roundsPerCl: 10,
    bonusType: "enhancement",
    abilityBonus: { str: 4 },
    p6MassBuffMechanic: "bulls-strength-mass",
  },
  "cats-grace-mass": {
    kind: "buff",
    effectId: "spell:cats-grace-mass",
    label: "Agilidade do Gato em Massa",
    roundsPerCl: 10,
    bonusType: "enhancement",
    abilityBonus: { dex: 4 },
    p6MassBuffMechanic: "cats-grace-mass",
  },
  "eagles-splendor-mass": {
    kind: "buff",
    effectId: "spell:eagles-splendor-mass",
    label: "Esplendor da Águia em Massa",
    roundsPerCl: 10,
    bonusType: "enhancement",
    abilityBonus: { cha: 4 },
    p6MassBuffMechanic: "eagles-splendor-mass",
  },
  "foxs-cunning-mass": {
    kind: "buff",
    effectId: "spell:foxs-cunning-mass",
    label: "Astúcia da Raposa em Massa",
    roundsPerCl: 10,
    bonusType: "enhancement",
    abilityBonus: { int: 4 },
    p6MassBuffMechanic: "foxs-cunning-mass",
  },
  "owls-wisdom-mass": {
    kind: "buff",
    effectId: "spell:owls-wisdom-mass",
    label: "Sabedoria da Coruja em Massa",
    roundsPerCl: 10,
    bonusType: "enhancement",
    abilityBonus: { wis: 4 },
    p6MassBuffMechanic: "owls-wisdom-mass",
  },
  "good-hope": {
    kind: "buff",
    effectId: "spell:good-hope",
    label: "Esperança Renovada",
    roundsPerCl: 10,
    bonusType: "morale",
    attackBonus: 2,
    saveBonus: 2,
    p6MassBuffMechanic: "good-hope",
  },
  "crushing-despair": {
    kind: "control",
    effectId: "spell:crushing-despair",
    label: "Desespero Esmagador",
    save: "will",
    descriptor: "mind-affecting",
    onFailRoundsPerCl: 10,
    p6ControlMechanic: "crushing-despair",
  },
  "heroism-greater": {
    kind: "buff",
    effectId: "spell:heroism-greater",
    label: "Heroísmo Maior",
    roundsPerCl: 10,
    bonusType: "morale",
    attackBonus: 4,
    saveBonus: 4,
    tempHpPerCasterLevel: 1,
    tempHpMaxCl: 20,
    grantsFearImmunity: true,
    p6MassBuffMechanic: "heroism-greater",
  },
  virtue: {
    kind: "buff",
    effectId: "spell:virtue",
    label: "Virtude",
    fixedRounds: 10,
    tempHpFlat: 1,
    p6MassBuffMechanic: "virtue",
  },

  // === Lote P6-DEFESA (10 magias de proteção, imunidade e resistência; 2 Globos aguardam castSequence/parser; selo `reference` preservado) ===
  "protection-from-arrows": {
    kind: "buff",
    effectId: "spell:protection-from-arrows",
    label: "Proteção contra Flechas",
    roundsPerCl: 600,
    p6DefenseMechanic: "protection-from-arrows",
  },
  "entropic-shield": {
    kind: "buff",
    effectId: "spell:entropic-shield",
    label: "Escudo Entrópico",
    roundsPerCl: 10,
    p6DefenseMechanic: "entropic-shield",
  },
  "protection-from-chaos": {
    kind: "buff",
    effectId: "spell:protection-from-chaos",
    label: "Proteção contra o Caos",
    roundsPerCl: 10,
    p6DefenseMechanic: "protection-from-chaos",
  },
  "protection-from-good": {
    kind: "buff",
    effectId: "spell:protection-from-good",
    label: "Proteção contra o Bem",
    roundsPerCl: 10,
    p6DefenseMechanic: "protection-from-good",
  },
  "protection-from-law": {
    kind: "buff",
    effectId: "spell:protection-from-law",
    label: "Proteção contra a Ordem",
    roundsPerCl: 10,
    p6DefenseMechanic: "protection-from-law",
  },
  "magic-circle-against-chaos": {
    kind: "buff",
    effectId: "spell:magic-circle-against-chaos",
    label: "Círculo Mágico contra o Caos",
    roundsPerCl: 100,
    p6DefenseMechanic: "magic-circle-against-chaos",
  },
  "magic-circle-against-good": {
    kind: "buff",
    effectId: "spell:magic-circle-against-good",
    label: "Círculo Mágico contra o Bem",
    roundsPerCl: 100,
    p6DefenseMechanic: "magic-circle-against-good",
  },
  "magic-circle-against-law": {
    kind: "buff",
    effectId: "spell:magic-circle-against-law",
    label: "Círculo Mágico contra a Ordem",
    roundsPerCl: 100,
    p6DefenseMechanic: "magic-circle-against-law",
  },
  "spell-immunity-greater": {
    kind: "buff",
    effectId: "spell:spell-immunity-greater",
    label: "Imunidade à Magia Maior",
    roundsPerCl: 100,
    p6DefenseMechanic: "spell-immunity-greater",
  },
  "mind-blank": {
    kind: "buff",
    effectId: "spell:mind-blank",
    label: "Mente em Branco",
    fixedRounds: 14400,
    p6DefenseMechanic: "mind-blank",
  },
};

export function getSpellEffect(spellId: string): SpellEffectFamily | undefined {
  return SPELL_EFFECTS[canonicalizeSpellId(spellId)];
}

export function isEngineExecutableSpell(spellId: string): boolean {
  return Object.prototype.hasOwnProperty.call(SPELL_EFFECTS, canonicalizeSpellId(spellId));
}

/**
 * Determina a unidade canônica de duração de um buff de magia (6s = 1 rodada SRD 3.5):
 * - 600 rodadas/NC → horas (`1 hora/nível`)
 * - 10 ou 100 rodadas/NC ou 10 rodadas fixas (1 min) → minutos
 * - 1 rodada/NC ou base+1/NC → rodadas
 */
export function inferBuffDurationKind(
  effect: Extract<SpellEffectFamily, { kind: "buff" }>,
): "rounds" | "minutes" | "hours" {
  if (effect.roundsPerCl !== undefined) {
    if (effect.roundsPerCl >= 600) return "hours";
    if (effect.roundsPerCl >= 10) return "minutes";
    return "rounds";
  }
  if (effect.fixedRounds !== undefined) {
    if (effect.fixedRounds >= 600) return "hours";
    if (effect.fixedRounds >= 10) return "minutes";
    return "rounds";
  }
  return "rounds";
}
