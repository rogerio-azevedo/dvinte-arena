"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useState, type KeyboardEvent } from "react";
import { getSkillLabel } from "@/lib/data/srd/classes";
import { FEATS } from "@/lib/data/srd/feats";
import {
  ABILITY_NAME_PT,
  ACTIVATION_LABEL_PT,
  BAB_LABEL_PT,
  EDITION_SCOPE_PT,
  HANDEDNESS_LABEL_PT,
  KIND_LABEL_PT,
  MONSTER_ABILITY_BADGE_SHORT_PT,
  MONSTER_COMBAT_SUPPORT_PT,
  MONSTER_TOKEN_STATUS_PT,
  SAVE_PROG_LABEL_PT,
  SIZE_LABEL_PT,
  SPELL_ADVANCEMENT_PT,
  SUPPORT_BADGE_STYLE,
  SUPPORTED_MODE_PT,
  computeSpellContext,
  formatCategoryPt,
  formatCrPt,
  formatCreatureTypePt,
  formatPriceCpPt,
  formatSpellListPt,
  type CompendiumCharacterContext,
  type CompendiumEntryApiResponse,
  type CompendiumMonsterDetail,
  type MonsterCombatSupportStatus,
  type MonsterDetailViewTab,
  type MonsterTokenStatus,
} from "@/lib/data/compendium/display";
import {
  AURA_STRENGTH_PT,
  BODY_SLOT_PT,
  DAMAGE_TYPE_PT,
  DESCRIPTOR_PT,
  PROFICIENCY_PT,
  SCHOOL_PT,
  SUPPORT_LEVEL_PT,
  feetToMetersLabel,
  poundsToKgLabel,
} from "@/lib/data/compendium/glossary";
import type {
  ArmorEntry,
  ClassEntry,
  CompendiumEntry,
  CompendiumKind,
  ConditionEntry,
  EquipmentAbilityEntry,
  FeatEntry,
  GoodsEntry,
  MagicItemEntry,
  MonsterEntry,
  PotionEntry,
  PrestigeClassEntry,
  RaceEntry,
  RuleEntry,
  ShieldEntry,
  SkillEntry,
  SpecialMaterialEntry,
  SpellEntry,
  TypedBonus,
  WeaponEntry,
} from "@/lib/data/compendium/schema";
import { ABILITIES, formatSigned } from "@/lib/game/labels";
import { abilityModifier } from "@/lib/rules/character";
import { formatDrLabel } from "@/lib/rules/conditions";
import { getHonestCatalogSupportForSpell } from "@/lib/rules/spells/runtime-contract";
import { SpellCapabilityBadge } from "@/components/sheet/grimoire/SpellCapabilityBadge";

const MonsterTokenPreview = dynamic(
  () => import("@/components/MonsterTokenPreview").then((mod) => mod.MonsterTokenPreview),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-72 items-center justify-center rounded-2xl border border-[#3a2a1c] bg-[#140f0c] text-sm text-[#d0bea5]">
        Carregando visualizador 3D...
      </div>
    ),
  },
);

function formatMarketPrice(
  price: { kind: "priced"; amountCp: number } | { kind: "unpriced"; reasonPt: string },
): { label: string; unpriced: boolean } {
  if (price.kind === "priced") {
    return { label: formatPriceCpPt(price.amountCp), unpriced: false };
  }
  return { label: price.reasonPt, unpriced: true };
}

function formatBonusLine(bonus: TypedBonus): string {
  const sign = bonus.amount >= 0 ? `+${bonus.amount}` : String(bonus.amount);
  const targetLabel =
    bonus.target === "ability" && bonus.ability
      ? ABILITY_NAME_PT[bonus.ability] ?? bonus.ability
      : bonus.target === "skill" && bonus.skillId
        ? `Perícia (${bonus.skillId})`
        : bonus.target === "ac"
          ? "CA"
          : bonus.target === "save"
            ? bonus.saveType && bonus.saveType !== "all"
              ? `Resistência (${bonus.saveType.toUpperCase()})`
              : "Testes de Resistência"
            : bonus.target === "attack"
              ? "Ataque"
              : bonus.target === "damage"
                ? "Dano"
                : bonus.target === "speed"
                  ? "Deslocamento (pés)"
                  : bonus.target === "spell-resistance"
                    ? "Resistência à Magia"
                    : "Redução de Dano";
  return `${sign} ${targetLabel} (${bonus.bonusType})`;
}

function StatTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] px-3 py-2">
      <div className="text-[13px] uppercase tracking-wider text-[#c5b39a]">{label}</div>
      <div className="mt-0.5 text-sm font-medium text-[#f3e6d0]">{value}</div>
    </div>
  );
}

function BonusesSection({ bonuses }: { bonuses: readonly TypedBonus[] }) {
  if (bonuses.length === 0) return null;
  return (
    <div>
      <h4 className="text-sm font-semibold uppercase tracking-wider text-[#d4a054]">
        Bônus Mecânicos Tipados
      </h4>
      <ul className="mt-1.5 flex flex-wrap gap-1.5">
        {bonuses.map((b, i) => (
          <li
            key={`${b.target}-${b.bonusType}-${i}`}
            className="rounded-lg border border-emerald-800/60 bg-emerald-950/40 px-2.5 py-1 text-sm text-emerald-200"
          >
            {formatBonusLine(b)}
          </li>
        ))}
      </ul>
    </div>
  );
}

function SpellDetails({
  entry,
  character,
}: {
  entry: SpellEntry;
  character?: CompendiumCharacterContext;
}) {
  const schoolLabel = SCHOOL_PT[entry.school] ?? entry.school;
  const descriptors = entry.descriptors.map((d) => DESCRIPTOR_PT[d] ?? d);
  const compParts: string[] = [];
  if (entry.components.verbal) compParts.push("V");
  if (entry.components.somatic) compParts.push("G");
  if (entry.components.material) compParts.push("M");
  if (entry.components.focus) compParts.push("F");
  if (entry.components.divineFocus) compParts.push("FD");
  if (entry.components.xpCost) compParts.push("XP");

  const calc = character ? computeSpellContext(entry, character) : null;
  const lists = Object.entries(entry.levelsByList).sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]));

  return (
    <div className="grid gap-4">
      {calc && (
        <div className="rounded-xl border border-[#a67c37]/60 bg-[#2a1d12] p-3 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-[#f0c36a]">
              Cálculo para {calc.characterName} (NC {calc.casterLevel})
            </span>
            {calc.circleOnList !== null ? (
              <span
                className={`rounded-full px-2 py-0.5 text-[13px] ${
                  calc.canCastAtLevel
                    ? "bg-emerald-950/80 text-emerald-200"
                    : "bg-amber-950/80 text-amber-200"
                }`}
              >
                {calc.circleOnList}º círculo na lista
                {calc.canCastAtLevel === false ? " (nível ainda insuficiente)" : ""}
              </span>
            ) : (
              <span className="rounded-full bg-[#3a2a1c] px-2 py-0.5 text-[13px] text-[#d0bea5]">
                Fora da lista da classe atual
              </span>
            )}
          </div>
          <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
            {calc.dc !== null && (
              <div>
                <span className="text-[#d0bea5]">CD de resistência: </span>
                <strong className="text-[#f3e6d0]">{calc.dc}</strong>
                {calc.dcFormula && (
                  <span className="block text-[13px] text-[#c5b39a]">{calc.dcFormula}</span>
                )}
              </div>
            )}
            {calc.scaledRangeLabel && (
              <div>
                <span className="text-[#d0bea5]">Alcance calculado: </span>
                <strong className="text-[#f3e6d0]">{calc.scaledRangeLabel}</strong>
              </div>
            )}
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1.5 text-sm">
        <span className="rounded-lg border border-[#4a3522] bg-[#221812] px-2.5 py-1 font-medium text-[#f0c36a]">
          {schoolLabel}
          {entry.subschool ? ` (${entry.subschool})` : ""}
        </span>
        {descriptors.map((desc) => (
          <span
            key={desc}
            className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2 py-1 text-[#d0bea5]"
          >
            [{desc}]
          </span>
        ))}
      </div>

      <div>
        <h4 className="text-sm font-semibold uppercase tracking-wider text-[#d4a054]">
          Círculo por Classe / Domínio
        </h4>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {lists.map(([listKey, lvl]) => (
            <span
              key={listKey}
              className="rounded-full border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-0.5 text-sm text-[#f3e6d0]"
            >
              {formatSpellListPt(listKey)} <strong className="text-[#d4a054]">{lvl}º</strong>
            </span>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <StatTile label="Componentes" value={compParts.join(", ") || "—"} />
        <StatTile label="Tempo de Execução" value={entry.castingTimePt} />
        <StatTile label="Alcance" value={entry.range.textPt} />
        <StatTile label="Alvo / Área / Efeito" value={entry.targeting.textPt} />
        <StatTile label="Duração" value={entry.duration.textPt} />
        <StatTile label="Teste de Resistência" value={entry.savingThrow.textPt} />
        <StatTile label="Resistência à Magia" value={entry.spellResistance.textPt} />
        {entry.components.materialCostCp !== undefined && entry.components.materialCostCp > 0 && (
          <StatTile
            label="Custo Material"
            value={formatPriceCpPt(entry.components.materialCostCp)}
          />
        )}
      </div>

      {entry.components.materialTextPt && (
        <p className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] px-3 py-2 text-sm text-[#d0bea5]">
          <strong className="text-[#d4a054]">Componente material/foco:</strong>{" "}
          {entry.components.materialTextPt}
        </p>
      )}
    </div>
  );
}

function WeaponDetails({ entry }: { entry: WeaponEntry }) {
  const price = formatMarketPrice(entry.price);
  const damageTypes =
    entry.damageTypes.length > 0
      ? entry.damageTypes.map((d) => DAMAGE_TYPE_PT[d] ?? d).join(entry.damageTypeMode === "and" ? " e " : " ou ")
      : "—";
  const critLabel =
    entry.critRange === 20 ? `×${entry.critMultiplier}` : `${entry.critRange}–20/×${entry.critMultiplier}`;
  const props: string[] = [];
  if (entry.properties.twoHanded) props.push("Duas mãos");
  if (entry.properties.light) props.push("Leve");
  if (entry.properties.finesse) props.push("Acuidade");
  if (entry.properties.reach) props.push("Alcance (3 m)");
  if (entry.properties.doubleWeapon) props.push("Arma dupla");
  if (entry.properties.crossbow) props.push("Besta");
  if (entry.properties.thrown) props.push("Arremesso");
  if (entry.properties.monk) props.push("Arma de Monge");
  if (entry.properties.trip) props.push("Derrubar");
  if (entry.properties.disarm) props.push("Desarmar");
  if (entry.properties.nonlethal) props.push("Não letal");
  if (entry.properties.setVsCharge) props.push("Preparar contra Investida");
  if (entry.properties.ammunition) props.push("Munição");

  return (
    <div className="grid gap-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <StatTile label="Preço" value={price.label} />
        <StatTile label="Proficiência" value={PROFICIENCY_PT[entry.proficiency] ?? entry.proficiency} />
        <StatTile label="Empunhadura" value={HANDEDNESS_LABEL_PT[entry.handedness] ?? entry.handedness} />
        <StatTile label="Dano (Médio)" value={entry.damageBySize.medium ?? "—"} />
        <StatTile label="Dano (Pequeno)" value={entry.damageBySize.small ?? "—"} />
        <StatTile label="Crítico" value={critLabel} />
        <StatTile label="Tipo de Dano" value={damageTypes} />
        <StatTile
          label="Incremento de Alcance"
          value={
            entry.rangeIncrementFeet > 0
              ? `${feetToMetersLabel(entry.rangeIncrementFeet)} (${entry.rangeIncrementFeet} pés)`
              : "Corpo a corpo"
          }
        />
        <StatTile
          label="Peso"
          value={
            entry.weightLb !== null ? `${entry.weightLb} lb (${poundsToKgLabel(entry.weightLb)})` : "—"
          }
        />
      </div>
      {props.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {props.map((p) => (
            <span
              key={p}
              className="rounded-full border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-0.5 text-sm text-[#d4a054]"
            >
              {p}
            </span>
          ))}
        </div>
      )}
      <BonusesSection bonuses={entry.bonuses} />
    </div>
  );
}

function ArmorDetails({ entry }: { entry: ArmorEntry }) {
  const price = formatMarketPrice(entry.price);
  return (
    <div className="grid gap-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <StatTile label="Preço" value={price.label} />
        <StatTile label="Categoria" value={formatCategoryPt(entry.armorCategory)} />
        <StatTile label="Bônus na CA" value={`+${entry.armorBonus}`} />
        <StatTile label="Destreza Máxima" value={entry.maxDex !== null ? `+${entry.maxDex}` : "Ilimitada"} />
        <StatTile label="Penalidade de Armadura" value={String(entry.checkPenalty)} />
        <StatTile label="Falha de Magia Arcana" value={`${entry.spellFailure}%`} />
        {entry.speed30Feet !== null && (
          <StatTile label="Desloc. (9 m)" value={feetToMetersLabel(entry.speed30Feet)} />
        )}
        {entry.speed20Feet !== null && (
          <StatTile label="Desloc. (6 m)" value={feetToMetersLabel(entry.speed20Feet)} />
        )}
        <StatTile label="Peso" value={`${entry.weightLb} lb (${poundsToKgLabel(entry.weightLb)})`} />
      </div>
      <BonusesSection bonuses={entry.bonuses} />
    </div>
  );
}

function ShieldDetails({ entry }: { entry: ShieldEntry }) {
  const price = formatMarketPrice(entry.price);
  return (
    <div className="grid gap-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <StatTile label="Preço" value={price.label} />
        <StatTile label="Categoria" value={formatCategoryPt(entry.shieldCategory)} />
        <StatTile label="Bônus de Escudo" value={`+${entry.shieldBonus}`} />
        <StatTile label="Destreza Máxima" value={entry.maxDex !== null ? `+${entry.maxDex}` : "Sem limite"} />
        <StatTile label="Penalidade de Armadura" value={String(entry.checkPenalty)} />
        <StatTile label="Falha de Magia Arcana" value={`${entry.spellFailure}%`} />
        <StatTile label="Peso" value={`${entry.weightLb} lb (${poundsToKgLabel(entry.weightLb)})`} />
      </div>
      <BonusesSection bonuses={entry.bonuses} />
    </div>
  );
}

function GoodsDetails({ entry }: { entry: GoodsEntry }) {
  const price = formatMarketPrice(entry.price);
  return (
    <div className="grid gap-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <StatTile label="Preço" value={price.label} />
        <StatTile label="Categoria" value={formatCategoryPt(entry.category)} />
        <StatTile
          label="Peso"
          value={
            entry.weightLb !== null ? `${entry.weightLb} lb (${poundsToKgLabel(entry.weightLb)})` : "—"
          }
        />
        {entry.uses !== undefined && <StatTile label="Usos" value={String(entry.uses)} />}
      </div>
      {entry.priceNotePt && <p className="text-sm text-[#d0bea5]">Nota de preço: {entry.priceNotePt}</p>}
      <BonusesSection bonuses={entry.bonuses} />
    </div>
  );
}

function MaterialDetails({ entry }: { entry: SpecialMaterialEntry }) {
  return (
    <div className="grid gap-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <StatTile label="Dureza" value={String(entry.hardness)} />
        <StatTile label="PV por polegada" value={String(entry.hpPerInch)} />
        <StatTile label="Inclui Obra-Prima" value={entry.includesMasterwork ? "Sim" : "Não"} />
      </div>
      {entry.costModifiersPt.length > 0 && (
        <div className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-3">
          <h4 className="text-sm font-semibold uppercase tracking-wider text-[#d4a054]">
            Modificadores de Custo
          </h4>
          <dl className="mt-2 grid gap-1.5 text-sm">
            {entry.costModifiersPt.map((row, idx) => (
              <div key={idx} className="flex justify-between gap-3 border-b border-[#2a1f16] pb-1 last:border-0">
                <dt className="text-[#d0bea5]">{row.targetPt}</dt>
                <dd className="font-medium text-[#f3e6d0]">{row.modifierPt}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </div>
  );
}

function EquipmentAbilityDetails({ entry }: { entry: EquipmentAbilityEntry }) {
  const pricingLabel =
    entry.pricing.kind === "bonus-equivalent"
      ? `+${entry.pricing.bonusEquivalent} equivalente`
      : `+${formatPriceCpPt(entry.pricing.amountCp)}`;
  return (
    <div className="grid gap-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <StatTile label="Custo de Aprimoramento" value={pricingLabel} />
        {entry.casterLevel !== undefined && <StatTile label="Nível de Conjurador" value={`${entry.casterLevel}º`} />}
        {entry.aura && (
          <StatTile
            label="Aura"
            value={`${AURA_STRENGTH_PT[entry.aura.strength] ?? entry.aura.strength} (${entry.aura.schools.map((s) => SCHOOL_PT[s] ?? s).join(", ")})`}
          />
        )}
      </div>
      <BonusesSection bonuses={entry.bonuses} />
    </div>
  );
}

function MagicItemDetails({ entry }: { entry: MagicItemEntry }) {
  const price = formatMarketPrice(entry.price);
  return (
    <div className="grid gap-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <StatTile label="Preço de Mercado" value={price.label} />
        <StatTile label="Categoria" value={formatCategoryPt(entry.category)} />
        <StatTile label="Espaço Corporal" value={BODY_SLOT_PT[entry.slot] ?? entry.slot} />
        <StatTile label="Ativação" value={ACTIVATION_LABEL_PT[entry.activation] ?? entry.activation} />
        {entry.casterLevel !== undefined && (
          <StatTile label="Nível de Conjurador" value={`${entry.casterLevel}º`} />
        )}
        {entry.aura && (
          <StatTile
            label="Aura"
            value={`${AURA_STRENGTH_PT[entry.aura.strength] ?? entry.aura.strength} (${entry.aura.schools.map((s) => SCHOOL_PT[s] ?? s).join(", ")})`}
          />
        )}
        {entry.maxCharges !== undefined && (
          <StatTile label="Cargas Máximas" value={`${entry.maxCharges} cargas`} />
        )}
        {entry.usesPerDay !== undefined && (
          <StatTile label="Usos por Dia" value={`${entry.usesPerDay}/dia`} />
        )}
        {entry.weightLb !== null && (
          <StatTile label="Peso" value={`${entry.weightLb} lb (${poundsToKgLabel(entry.weightLb)})`} />
        )}
      </div>
      {price.unpriced && (
        <p className="rounded-xl border border-amber-800/60 bg-amber-950/30 px-3 py-2 text-sm text-amber-200">
          Item fora de comercialização padrão — disponibilidade e arbitragem definidas pelo mestre.
        </p>
      )}
      <BonusesSection bonuses={entry.bonuses} />
      {(entry.prerequisites.feats.length > 0 || entry.prerequisites.spells.length > 0) && (
        <div className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] px-3 py-2 text-sm text-[#d0bea5]">
          <strong className="text-[#d4a054]">Pré-requisitos de criação:</strong>{" "}
          {[...entry.prerequisites.feats, ...entry.prerequisites.spells].join(", ")}
        </div>
      )}
    </div>
  );
}

function PotionDetails({ entry }: { entry: PotionEntry }) {
  const price = formatMarketPrice(entry.price);
  return (
    <div className="grid gap-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <StatTile label="Preço" value={price.label} />
        <StatTile label="Tipo" value={entry.form === "potion" ? "Poção (uso único)" : "Óleo (uso único)"} />
        <StatTile label="Círculo / NC" value={`${entry.spellLevel}º círculo · NC ${entry.casterLevel}º`} />
        <StatTile label="Ativação" value={ACTIVATION_LABEL_PT[entry.activation] ?? entry.activation} />
        <StatTile
          label="Aura"
          value={`${AURA_STRENGTH_PT[entry.aura.strength] ?? entry.aura.strength} (${entry.aura.schools.map((s) => SCHOOL_PT[s] ?? s).join(", ")})`}
        />
      </div>
      <BonusesSection bonuses={entry.bonuses} />
    </div>
  );
}

function FeatDetails({ entry }: { entry: FeatEntry }) {
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap gap-1.5 text-sm">
        <span className="rounded-full border border-[#4a3522] bg-[#221812] px-2.5 py-0.5 text-[#f0c36a]">
          {formatCategoryPt(entry.featType)}
        </span>
        {entry.fighterBonus && (
          <span className="rounded-full border border-[#a67c37] bg-[#362414] px-2.5 py-0.5 text-[#f5cf82]">
            Talento Bônus de Guerreiro
          </span>
        )}
        {entry.repeatable && (
          <span className="rounded-full border border-emerald-700/60 bg-emerald-950/40 px-2.5 py-0.5 text-emerald-200">
            Pode ser escolhido múltiplas vezes
          </span>
        )}
      </div>
      {(entry.prerequisitesTextPt || entry.prerequisitesTextEn) && (
        <div className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] px-3 py-2 text-sm">
          <span className="font-semibold text-[#d4a054]">Pré-requisitos: </span>
          <span className="text-[#f3e6d0]">{entry.prerequisitesTextPt ?? entry.prerequisitesTextEn}</span>
        </div>
      )}
      <div className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] px-3 py-2.5 text-sm leading-5 text-[#f3e6d0]">
        <div className="font-semibold text-[#d4a054]">Benefício</div>
        <p className="mt-1">{entry.benefitPt}</p>
      </div>
      {entry.normalPt && (
        <p className="text-sm text-[#d0bea5]">
          <strong className="text-[#d4a054]">Normal:</strong> {entry.normalPt}
        </p>
      )}
      {entry.specialPt && (
        <p className="text-sm text-[#d0bea5]">
          <strong className="text-[#d4a054]">Especial:</strong> {entry.specialPt}
        </p>
      )}
    </div>
  );
}

function SkillDetails({ entry }: { entry: SkillEntry }) {
  return (
    <div className="grid gap-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <StatTile label="Atributo-Chave" value={ABILITY_NAME_PT[entry.keyAbility] ?? entry.keyAbility} />
        <StatTile label="Somente Treinada" value={entry.trainedOnly ? "Sim" : "Não"} />
        <StatTile
          label="Penalidade de Armadura"
          value={
            entry.armorCheckMultiplier === 0
              ? "Não se aplica"
              : entry.armorCheckMultiplier === 2
                ? "Dobrada (×2)"
                : "Aplica (×1)"
          }
        />
        {entry.hasSubskills && <StatTile label="Subperícias" value="Sim (especialidade)" />}
      </div>
      {entry.synergiesPt.length > 0 && (
        <div className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-3 text-sm">
          <h4 className="font-semibold uppercase tracking-wider text-[#d4a054]">Sinergias</h4>
          <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[#d0bea5]">
            {entry.synergiesPt.map((syn, i) => (
              <li key={i}>{syn}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function ClassDetails({ entry }: { entry: ClassEntry }) {
  return (
    <div className="grid gap-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <StatTile label="Dado de Vida" value={`d${entry.hitDie}`} />
        <StatTile label="BBA" value={BAB_LABEL_PT[entry.bab] ?? entry.bab} />
        <StatTile
          label="Resistências"
          value={`Fort ${SAVE_PROG_LABEL_PT[entry.saves.fort]} · Ref ${SAVE_PROG_LABEL_PT[entry.saves.ref]} · Von ${SAVE_PROG_LABEL_PT[entry.saves.will]}`}
        />
        <StatTile label="Perícias / Nível" value={`${entry.skillPointsPerLevel} + mod. Int`} />
        <StatTile
          label="Conjuração"
          value={
            entry.caster === "none"
              ? "Não conjurador"
              : `${entry.caster === "arcane" ? "Arcana" : "Divina"}${entry.casting === "spontaneous" ? " (espontânea)" : " (preparada)"}${entry.spellAbility ? ` · ${ABILITY_NAME_PT[entry.spellAbility]}` : ""}`
          }
        />
        <StatTile label="Ouro Inicial Médio" value={`${entry.startingGoldGp} PO`} />
      </div>
      <div className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-3 text-sm text-[#d0bea5]">
        <div>
          <strong className="text-[#d4a054]">Tendência:</strong> {entry.alignmentRulePt}
        </div>
        <div className="mt-1">
          <strong className="text-[#d4a054]">Proficiências:</strong> {entry.proficienciesPt}
        </div>
        <div className="mt-1">
          <strong className="text-[#d4a054]">Perícias de Classe ({entry.classSkills.length}):</strong>{" "}
          {entry.classSkills.map(getSkillLabel).join(", ")}
        </div>
      </div>
      {entry.classSkills.length > 0 && (
        <div className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-3 text-sm text-[#d0bea5]">
          <strong className="text-[#d4a054]">Perícias de Classe ({entry.classSkills.length}):</strong>{" "}
          {entry.classSkills.map(getSkillLabel).join(", ")}
        </div>
      )}

      {entry.featuresByLevel.length > 0 && (
        <details className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-3 text-sm" open>
          <summary className="cursor-pointer font-semibold uppercase tracking-wider text-[#d4a054]">
            Progressão de Habilidades (Níveis 1–20)
          </summary>
          <div className="mt-2 max-h-60 overflow-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#3a2a1c] text-[#c5b39a]">
                  <th className="py-1 pr-3">Nível</th>
                  <th className="py-1">Especial</th>
                </tr>
              </thead>
              <tbody>
                {entry.featuresByLevel.map((row) => (
                  <tr key={row.level} className="border-b border-[#251a12] last:border-0">
                    <td className="py-1 pr-3 font-medium text-[#d4a054]">{row.level}º</td>
                    <td className="py-1 text-[#f3e6d0]">{row.features.join(", ") || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </div>
  );
}

function PrestigeClassDetails({ entry }: { entry: PrestigeClassEntry }) {
  return (
    <div className="grid gap-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <StatTile label="Níveis Máximos" value={`${entry.maxLevels} níveis`} />
        <StatTile label="Dado de Vida" value={`d${entry.hitDie}`} />
        <StatTile label="BBA" value={BAB_LABEL_PT[entry.bab] ?? entry.bab} />
        <StatTile
          label="Resistências"
          value={`Fort ${SAVE_PROG_LABEL_PT[entry.saves.fort]} · Ref ${SAVE_PROG_LABEL_PT[entry.saves.ref]} · Von ${SAVE_PROG_LABEL_PT[entry.saves.will]}`}
        />
        <StatTile label="Perícias / Nível" value={`${entry.skillPointsPerLevel} + mod. Int`} />
        <StatTile
          label="Avanço de Magia"
          value={SPELL_ADVANCEMENT_PT[entry.spellcastingAdvancement] ?? entry.spellcastingAdvancement}
        />
      </div>

      <div className="rounded-xl border border-[#a67c37]/60 bg-[#241911] p-3 text-sm">
        <h4 className="font-semibold uppercase tracking-wider text-[#f0c36a]">
          Pré-requisitos da Classe de Prestígio
        </h4>
        <ul className="mt-2 space-y-1 text-[#f3e6d0]">
          {entry.requirements.alignmentPt && (
            <li>
              <strong className="text-[#d4a054]">Tendência:</strong> {entry.requirements.alignmentPt}
            </li>
          )}
          {entry.requirements.minBab !== undefined && (
            <li>
              <strong className="text-[#d4a054]">BBA mínimo:</strong> +{entry.requirements.minBab}
            </li>
          )}
          {entry.requirements.skills.length > 0 && (
            <li>
              <strong className="text-[#d4a054]">Perícias:</strong>{" "}
              {entry.requirements.skills
                .map((s) => `${getSkillLabel(s.skillId)} ${s.ranks} grad.`)
                .join(", ")}
            </li>
          )}
          {entry.requirements.feats.length > 0 && (
            <li>
              <strong className="text-[#d4a054]">Talentos:</strong>{" "}
              {entry.requirements.feats
                .map((id) => FEATS.find((f) => f.id === id)?.name ?? id)
                .join(", ")}
            </li>
          )}
          {entry.requirements.spellcastingPt && (
            <li>
              <strong className="text-[#d4a054]">Conjuração:</strong>{" "}
              {entry.requirements.spellcastingPt}
            </li>
          )}
          {entry.requirements.otherPt.map((req, i) => (
            <li key={i} className="text-[#d0bea5]">
              • {req}
            </li>
          ))}
        </ul>
      </div>

      {entry.classSkills.length > 0 && (
        <div className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-3 text-sm text-[#d0bea5]">
          <strong className="text-[#d4a054]">Perícias de Classe ({entry.classSkills.length}):</strong>{" "}
          {entry.classSkills.map(getSkillLabel).join(", ")}
        </div>
      )}

      {entry.featuresByLevel.length > 0 && (
        <details className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-3 text-sm" open>
          <summary className="cursor-pointer font-semibold uppercase tracking-wider text-[#d4a054]">
            Progressão ({entry.maxLevels} níveis)
          </summary>
          <div className="mt-2 max-h-56 overflow-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#3a2a1c] text-[#c5b39a]">
                  <th className="py-1 pr-3">Nível</th>
                  <th className="py-1">Especial</th>
                </tr>
              </thead>
              <tbody>
                {entry.featuresByLevel.map((row) => (
                  <tr key={row.level} className="border-b border-[#251a12] last:border-0">
                    <td className="py-1 pr-3 font-medium text-[#d4a054]">{row.level}º</td>
                    <td className="py-1 text-[#f3e6d0]">{row.features.join(", ") || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </div>
  );
}

function RaceDetails({ entry }: { entry: RaceEntry }) {
  const mods = Object.entries(entry.abilityMods)
    .filter(([, v]) => v !== undefined && v !== 0)
    .map(([k, v]) => `${v! > 0 ? "+" : ""}${v} ${ABILITY_NAME_PT[k] ?? k}`)
    .join(", ");
  return (
    <div className="grid gap-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <StatTile label="Tamanho" value={SIZE_LABEL_PT[entry.size] ?? entry.size} />
        <StatTile label="Deslocamento" value={feetToMetersLabel(entry.speedFeet)} />
        <StatTile label="Atributos" value={mods || "Sem modificadores"} />
        <StatTile label="Classe Favorecida" value={entry.favoredClassPt} />
        <StatTile label="Idiomas Iniciais" value={entry.automaticLanguagesPt.join(", ")} />
      </div>
      {entry.traitsPt.length > 0 && (
        <div className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-3 text-sm">
          <h4 className="font-semibold uppercase tracking-wider text-[#d4a054]">Traços Raciais</h4>
          <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[#f3e6d0]">
            {entry.traitsPt.map((trait, i) => (
              <li key={i}>{trait}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function ConditionDetails({ entry }: { entry: ConditionEntry }) {
  return (
    <div className="grid gap-3">
      {entry.mechanicalEffectsPt.length > 0 && (
        <div className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-3.5 text-sm leading-[1.55] sm:text-base">
          <h4 className="text-[13px] font-semibold uppercase tracking-wider text-[#f0c36a]">
            Efeitos Mecânicos
          </h4>
          <ul className="mt-2 list-disc space-y-1.5 pl-5 text-[#f3e6d0]">
            {entry.mechanicalEffectsPt.map((eff, i) => (
              <li key={i}>{eff}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function RuleDetails({ entry }: { entry: RuleEntry }) {
  return (
    <div className="grid gap-3">
      {entry.formulaPt && (
        <div className="rounded-xl border border-[#a67c37]/60 bg-[#2a1d12] p-3 text-sm">
          <div className="font-semibold uppercase tracking-wider text-[#f0c36a]">Fórmula SRD 3.5</div>
          <p className="mt-1 font-mono text-sm text-[#f3e6d0]">{entry.formulaPt}</p>
        </div>
      )}
      {entry.examplePt && (
        <div className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-3 text-sm">
          <div className="font-semibold uppercase tracking-wider text-[#d4a054]">Exemplo Prático</div>
          <p className="mt-1 text-[#d0bea5]">{entry.examplePt}</p>
        </div>
      )}
    </div>
  );
}

const MONSTER_SUBTABS: readonly { id: MonsterDetailViewTab; label: string }[] = [
  { id: "sheet", label: "Ficha e Regras" },
  { id: "token", label: "Miniatura 3D" },
  { id: "abilities", label: "Habilidades e Automação" },
];

function deriveCombatSupportFromEntry(entry: MonsterEntry): MonsterCombatSupportStatus {
  if (entry.support === "automated") return "executable";
  if (entry.support === "partial") return "partial";
  return "pending";
}

function MonsterDetails({
  entry,
  monsterDetail,
  activeView,
  onSelectView,
}: {
  entry: MonsterEntry;
  monsterDetail?: CompendiumMonsterDetail;
  activeView: MonsterDetailViewTab;
  onSelectView: (view: MonsterDetailViewTab) => void;
}) {
  const tokenStatus: MonsterTokenStatus = monsterDetail?.tokenStatus ?? entry.tokenStatus;
  const tokenMeta = MONSTER_TOKEN_STATUS_PT[tokenStatus];
  const combatSupportStatus: MonsterCombatSupportStatus =
    monsterDetail?.combatSupportStatus ?? deriveCombatSupportFromEntry(entry);
  const combatSupportMeta = MONSTER_COMBAT_SUPPORT_PT[combatSupportStatus];
  const abilityBadges = monsterDetail?.abilityBadges ?? [];
  const sizeLabel = monsterDetail?.sizeLabelPt ?? SIZE_LABEL_PT[entry.size] ?? entry.size;
  const creatureTypePt =
    monsterDetail?.creatureTypePt ?? formatCreatureTypePt(entry.creatureType);

  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (event.key === "ArrowRight") {
      event.preventDefault();
      onSelectView(MONSTER_SUBTABS[(index + 1) % MONSTER_SUBTABS.length]!.id);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      onSelectView(
        MONSTER_SUBTABS[(index - 1 + MONSTER_SUBTABS.length) % MONSTER_SUBTABS.length]!.id,
      );
    } else if (event.key === "Home") {
      event.preventDefault();
      onSelectView(MONSTER_SUBTABS[0]!.id);
    } else if (event.key === "End") {
      event.preventDefault();
      onSelectView(MONSTER_SUBTABS[MONSTER_SUBTABS.length - 1]!.id);
    }
  }

  return (
    <div className="grid gap-4">
      {/* Sub-abas locais da criatura */}
      <div
        role="tablist"
        aria-label="Seções da criatura"
        className="flex flex-wrap items-center gap-1.5 border-b border-[#3a2a1c] pb-2.5"
      >
        {MONSTER_SUBTABS.map((sub, index) => {
          const selected = activeView === sub.id;
          return (
            <button
              key={sub.id}
              id={`monster-subtab-${sub.id}`}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls={`monster-panel-${sub.id}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => onSelectView(sub.id)}
              onKeyDown={(e) => handleTabKeyDown(e, index)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4a054] ${
                selected
                  ? "border-[#c45c26] bg-[#361f14] text-[#f7dca8]"
                  : "border-[#3a2a1c] bg-[#140f0c] text-[#d0bea5] hover:border-[#6a4c2e] hover:text-[#f3e6d0]"
              }`}
            >
              <span>{sub.label}</span>
              {sub.id === "token" && (
                <span
                  className={`rounded-full px-1.5 py-0 text-sm ${
                    tokenStatus === "unique"
                      ? "bg-[#5a3d1a] text-[#f5cf82]"
                      : "bg-[#261c14] text-[#c5b39a]"
                  }`}
                >
                  {tokenStatus === "unique"
                    ? "Próprio"
                    : tokenStatus === "generic"
                      ? "Genérico"
                      : "—"}
                </span>
              )}
              {sub.id === "abilities" && abilityBadges.length > 0 && (
                <span className="rounded-full bg-[#261c14] px-1.5 py-0 text-sm text-[#cbb69a]">
                  {abilityBadges.length}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Sub-aba 1: Ficha e Regras */}
      {activeView === "sheet" && (
        <div
          id="monster-panel-sheet"
          role="tabpanel"
          aria-labelledby="monster-subtab-sheet"
          className="grid gap-3.5"
        >
          {/* Faixa de ação rápida: abre sub-aba 3D local sem sair da criatura */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#3a2a1c] bg-[#140f0c] px-3.5 py-2.5 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`rounded-full border px-2.5 py-0.5 font-medium ${tokenMeta.style}`}>
                {tokenMeta.label}
              </span>
              {monsterDetail?.tokenLabel && (
                <span className="text-[#cbb69a]">Modelo: {monsterDetail.tokenLabel}</span>
              )}
              {entry.hasCuratedTactics && (
                <span className="rounded-full border border-emerald-700/70 bg-emerald-950/60 px-2.5 py-0.5 text-emerald-200">
                  IA Tática Curada{entry.tacticalProfile ? `: ${entry.tacticalProfile}` : ""}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => onSelectView("token")}
              className="rounded-lg border border-[#c45c26] bg-[#c45c26]/20 px-3 py-1.5 text-sm font-medium text-[#f7dca8] transition-colors hover:bg-[#c45c26]/35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4a054]"
            >
              Ver miniatura 3D
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <StatTile label="ND" value={formatCrPt(entry.cr)} />
            <StatTile
              label="PV"
              value={monsterDetail?.hitDice ? `${entry.hp} (${monsterDetail.hitDice})` : String(entry.hp)}
            />
            <StatTile label="CA" value={String(entry.ac)} />
            <StatTile label="BBA" value={formatSigned(entry.bab)} />
            <StatTile
              label="Tamanho"
              value={
                monsterDetail
                  ? `${sizeLabel} (${monsterDetail.gridSquares}×${monsterDetail.gridSquares})`
                  : sizeLabel
              }
            />
            <StatTile label="Tipo" value={creatureTypePt} />
            <StatTile
              label="Espaço / Alcance"
              value={
                monsterDetail
                  ? `${monsterDetail.spaceLabel} · ${monsterDetail.reachText ?? feetToMetersLabel(entry.reachFeet)}`
                  : feetToMetersLabel(entry.reachFeet)
              }
            />
            <StatTile
              label="Deslocamento"
              value={monsterDetail?.speedText ?? feetToMetersLabel(entry.speedFeet)}
            />
          </div>

          {monsterDetail?.abilities && (
            <div className="grid grid-cols-3 gap-2 text-sm sm:grid-cols-6">
              {ABILITIES.map((ability) => {
                const score = monsterDetail.abilities[ability.id];
                const mod = abilityModifier(score);
                return (
                  <div
                    key={ability.id}
                    className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] px-2 py-2 text-center"
                  >
                    <div className="text-sm uppercase tracking-wider text-[#c5b39a]">
                      {ability.label.slice(0, 3)}
                    </div>
                    <div className="mt-0.5 text-sm font-semibold text-[#f3e6d0]">
                      {score > 0 ? score : "—"}
                    </div>
                    <div className="text-[13px] text-[#d4a054]">
                      {score > 0 ? formatSigned(mod) : "—"}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="grid grid-cols-3 gap-2 text-center">
            <StatTile label="Fortitude" value={formatSigned(entry.saves.fort)} />
            <StatTile label="Reflexos" value={formatSigned(entry.saves.ref)} />
            <StatTile label="Vontade" value={formatSigned(entry.saves.will)} />
          </div>

          {(monsterDetail?.armorClassText ||
            (monsterDetail && monsterDetail.damageReduction > 0) ||
            (monsterDetail && monsterDetail.spellResistance > 0) ||
            monsterDetail?.sizeAcMod !== undefined) && (
            <div className="flex flex-wrap gap-2 rounded-xl border border-[#3a2a1c] bg-[#140f0c] px-3 py-2 text-sm text-[#cbb69a]">
              {monsterDetail?.sizeAcMod !== undefined && (
                <span>
                  <strong className="text-[#d4a054]">Mod. Tamanho:</strong>{" "}
                  {formatSigned(monsterDetail.sizeAcMod)}
                </span>
              )}
              {monsterDetail?.armorClassText && (
                <span>
                  <strong className="text-[#d4a054]">CA detalhada:</strong>{" "}
                  {monsterDetail.armorClassText}
                </span>
              )}
              {monsterDetail && monsterDetail.damageReduction > 0 && (
                <span>
                  <strong className="text-[#d4a054]">RD:</strong>{" "}
                  {formatDrLabel(
                    monsterDetail.damageReduction,
                    monsterDetail.damageReductionBypass,
                  )}
                </span>
              )}
              {monsterDetail && monsterDetail.spellResistance > 0 && (
                <span>
                  <strong className="text-[#d4a054]">Resistência à Magia:</strong> RM{" "}
                  {monsterDetail.spellResistance}
                </span>
              )}
            </div>
          )}

          {(monsterDetail?.fullAttackText || (monsterDetail && monsterDetail.attacks.length > 0)) && (
            <div className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] px-3 py-2.5 text-sm leading-5">
              <strong className="text-[#d4a054]">Ataques:</strong>{" "}
              <span className="text-[#f3e6d0]">
                {monsterDetail.fullAttackText ??
                  monsterDetail.attacks.map((a) => `${a.name} (${a.damage})`).join(", ")}
              </span>
            </div>
          )}

          {entry.specialAttacksText && (
            <div className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] px-3 py-2.5 text-sm leading-5">
              <strong className="text-[#e08a7a]">Ataques Especiais:</strong>{" "}
              <span className="text-[#f3e6d0]">{entry.specialAttacksText}</span>
            </div>
          )}

          {entry.specialQualitiesText && (
            <div className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] px-3 py-2.5 text-sm leading-5">
              <strong className="text-[#d4a054]">Qualidades Especiais:</strong>{" "}
              <span className="text-[#f3e6d0]">{entry.specialQualitiesText}</span>
            </div>
          )}
        </div>
      )}

      {/* Sub-aba 2: Miniatura 3D (montada sob demanda, um único canvas por criatura) */}
      {activeView === "token" && (
        <div
          id="monster-panel-token"
          role="tabpanel"
          aria-labelledby="monster-subtab-token"
          className="grid gap-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#3a2a1c] bg-[#140f0c] px-3.5 py-2.5 text-sm">
            <div className="space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`rounded-full border px-2.5 py-0.5 font-medium ${tokenMeta.style}`}>
                  {tokenMeta.label}
                </span>
                {monsterDetail?.tokenLabel && (
                  <span className="font-medium text-[#f3e6d0]">{monsterDetail.tokenLabel}</span>
                )}
                {monsterDetail?.tokenFootprintLabel && (
                  <span className="text-[#c5b39a]">· {monsterDetail.tokenFootprintLabel}</span>
                )}
              </div>
              <p className="text-[#d0bea5]">{tokenMeta.description}</p>
            </div>
          </div>

          <MonsterTokenPreview
            key={entry.id}
            monsterId={entry.id}
            name={entry.namePt}
            size={entry.size}
            tokenStatus={tokenStatus}
            tokenLabel={monsterDetail?.tokenLabel}
          />

          {monsterDetail?.tokenNotes && (
            <p className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] px-3 py-2 text-sm text-[#c5b39a]">
              <strong className="text-[#d4a054]">Nota da miniatura:</strong>{" "}
              {monsterDetail.tokenNotes}
            </p>
          )}
        </div>
      )}

      {/* Sub-aba 3: Habilidades e Automação */}
      {activeView === "abilities" && (
        <div
          id="monster-panel-abilities"
          role="tabpanel"
          aria-labelledby="monster-subtab-abilities"
          className="grid gap-3.5"
        >
          <div className="grid gap-2.5 sm:grid-cols-2">
            <div className="rounded-xl border border-emerald-800/50 bg-emerald-950/25 p-3 text-sm leading-5">
              <div className="font-semibold text-emerald-200">
                Combate básico: ativo na arena e mesa
              </div>
              <p className="mt-1 text-[#cbb69a]">
                PV ({entry.hp}), CA ({entry.ac}), BBA ({formatSigned(entry.bab)}), resistências,
                movimentação na grade ({monsterDetail?.gridSquares ?? 1}×
                {monsterDetail?.gridSquares ?? 1}) e ataques básicos funcionam automaticamente.
              </p>
            </div>

            <div className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-3 text-sm leading-5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-semibold text-[#f3e6d0]">Habilidades especiais:</span>
                <span
                  data-testid="monster-combat-support-badge"
                  className={`rounded-full border px-2 py-0.5 text-[13px] font-medium ${combatSupportMeta.style}`}
                >
                  {monsterDetail?.combatSupportLabel ?? combatSupportMeta.label}
                </span>
              </div>
              <p className="mt-1 text-[#cbb69a]">{combatSupportMeta.description}</p>
              {entry.hasCuratedTactics && (
                <p className="mt-1 text-emerald-200/90">
                  IA Tática Curada ativa{entry.tacticalProfile ? ` (${entry.tacticalProfile})` : ""}.
                </p>
              )}
            </div>
          </div>

          {tokenStatus === "unique" && combatSupportStatus !== "executable" && (
            <div
              role="note"
              className="rounded-xl border border-amber-800/60 bg-amber-950/30 px-3 py-2 text-sm leading-[1.5] text-amber-200"
            >
              <strong>Modelo 3D ≠ automação completa:</strong> esta criatura possui{" "}
              <strong>{tokenMeta.label.toLowerCase()}</strong>, mas suas habilidades especiais
              listadas abaixo como <em>Manual / Mestre</em> ainda precisam ser adjudicadas na mesa.
            </div>
          )}

          <section className="grid gap-2">
            <h4 className="text-sm font-semibold uppercase tracking-wider text-[#d4a054]">
              Detalhamento por habilidade
            </h4>
            {abilityBadges.length > 0 ? (
              <ul className="grid gap-2">
                {abilityBadges.map((badge) => {
                  const badgeStyle = MONSTER_COMBAT_SUPPORT_PT[badge.status].style;
                  return (
                    <li
                      key={badge.id}
                      className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-3 text-sm leading-5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-[#f3e6d0]">{badge.label}</span>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[13px] font-medium ${badgeStyle}`}
                        >
                          {MONSTER_ABILITY_BADGE_SHORT_PT[badge.status]}
                        </span>
                      </div>
                      <p className="mt-1 text-[#d0bea5]">{badge.detail}</p>
                      {badge.status === "pending" && (
                        <p className="mt-1 text-[13px] text-sky-200/90">
                          Na mesa, o Mestre aplica este efeito manualmente; os ataques básicos da
                          ficha continuam funcionando normalmente.
                        </p>
                      )}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <div className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-3 text-sm leading-5 text-[#cbb69a]">
                Nenhuma habilidade especial pendente catalogada para esta criatura: PV, CA,
                resistências e ataques da ficha rodam diretamente no motor de combate.
              </div>
            )}
          </section>

          {(entry.specialAttacksText || entry.specialQualitiesText) && (
            <section className="grid gap-2 rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-3 text-sm leading-5">
              <h4 className="font-semibold uppercase tracking-wider text-[#d4a054]">
                Referência SRD para adjudicação do Mestre
              </h4>
              {entry.specialAttacksText && (
                <div>
                  <strong className="text-[#e08a7a]">Ataques Especiais:</strong>{" "}
                  <span className="text-[#e8d9be]">{entry.specialAttacksText}</span>
                </div>
              )}
              {entry.specialQualitiesText && (
                <div>
                  <strong className="text-[#d4a054]">Qualidades Especiais:</strong>{" "}
                  <span className="text-[#e8d9be]">{entry.specialQualitiesText}</span>
                </div>
              )}
            </section>
          )}

          {/* Legenda acessível de suporte */}
          <section className="rounded-xl border border-[#2f2217] bg-[#140f0c]/80 p-3 text-sm leading-5 text-[#c5b39a]">
            <h4 className="font-semibold uppercase tracking-wider text-[#d4a054]">
              Como ler os selos de suporte
            </h4>
            <dl className="mt-2 grid gap-1.5 sm:grid-cols-2">
              <div>
                <dt className="inline font-semibold text-emerald-200">Automático:</dt>{" "}
                <dd className="inline">
                  efeito resolvido pelo motor (ex.: <em>Lobo</em> — Derrubar pós-mordida).
                </dd>
              </div>
              <div>
                <dt className="inline font-semibold text-amber-200">Parcial:</dt>{" "}
                <dd className="inline">
                  parte executa e parte fica com o Mestre (ex.: <em>Mímico</em> — Adesivo ativo,
                  solvente manual).
                </dd>
              </div>
              <div>
                <dt className="inline font-semibold text-sky-200">Manual / Mestre:</dt>{" "}
                <dd className="inline">
                  combate básico ativo; habilidades especiais resolvidas na mesa (ex.:{" "}
                  <em>Vrock</em>).
                </dd>
              </div>
              <div>
                <dt className="inline font-semibold text-[#cbb69a]">Consulta:</dt>{" "}
                <dd className="inline">verbete completo do SRD 3.5 para referência de regras.</dd>
              </div>
            </dl>
          </section>
        </div>
      )}
    </div>
  );
}

function renderKindBody(
  entry: CompendiumEntry,
  character?: CompendiumCharacterContext,
  monsterProps?: {
    monsterDetail?: CompendiumMonsterDetail;
    activeView: MonsterDetailViewTab;
    onSelectView: (view: MonsterDetailViewTab) => void;
  },
) {
  switch (entry.kind) {
    case "spell":
      return <SpellDetails entry={entry} character={character} />;
    case "weapon":
      return <WeaponDetails entry={entry} />;
    case "armor":
      return <ArmorDetails entry={entry} />;
    case "shield":
      return <ShieldDetails entry={entry} />;
    case "goods":
      return <GoodsDetails entry={entry} />;
    case "special-material":
      return <MaterialDetails entry={entry} />;
    case "equipment-ability":
      return <EquipmentAbilityDetails entry={entry} />;
    case "magic-item":
      return <MagicItemDetails entry={entry} />;
    case "potion":
      return <PotionDetails entry={entry} />;
    case "feat":
      return <FeatDetails entry={entry} />;
    case "skill":
      return <SkillDetails entry={entry} />;
    case "class":
      return <ClassDetails entry={entry} />;
    case "prestige-class":
      return <PrestigeClassDetails entry={entry} />;
    case "race":
      return <RaceDetails entry={entry} />;
    case "condition":
      return <ConditionDetails entry={entry} />;
    case "rule":
      return <RuleDetails entry={entry} />;
    case "monster":
      return (
        <MonsterDetails
          entry={entry}
          monsterDetail={monsterProps?.monsterDetail}
          activeView={monsterProps?.activeView ?? "sheet"}
          onSelectView={monsterProps?.onSelectView ?? (() => {})}
        />
      );
  }
}

export function CompendiumEntryView({
  data,
  character,
  isFavorite,
  onToggleFavorite,
  onNavigateEntry,
  monsterView,
  onChangeMonsterView,
  compact = false,
}: {
  data: CompendiumEntryApiResponse;
  character?: CompendiumCharacterContext;
  isFavorite?: boolean;
  onToggleFavorite?: () => void;
  onNavigateEntry?: (id: string, kind?: CompendiumKind) => void;
  monsterView?: MonsterDetailViewTab;
  onChangeMonsterView?: (view: MonsterDetailViewTab) => void;
  compact?: boolean;
}) {
  const { entry, composed, monsterDetail, related, rulesVersion, oglNoticePt } = data;
  const [localViewState, setLocalViewState] = useState<{
    entryId: string;
    view: MonsterDetailViewTab;
  }>({ entryId: entry.id, view: "sheet" });

  const resolvedMonsterView: MonsterDetailViewTab =
    monsterView ?? (localViewState.entryId === entry.id ? localViewState.view : "sheet");
  const handleSelectMonsterView = (nextView: MonsterDetailViewTab) => {
    if (onChangeMonsterView) {
      onChangeMonsterView(nextView);
    } else {
      setLocalViewState({ entryId: entry.id, view: nextView });
    }
  };

  const isMonster = entry.kind === "monster";
  const effectiveSupport =
    entry.kind === "spell" ? getHonestCatalogSupportForSpell(entry.id) : entry.support;
  const supportMeta = SUPPORT_LEVEL_PT[effectiveSupport];
  const scopeMeta = EDITION_SCOPE_PT[entry.editionScope];
  const monsterTokenStatus: MonsterTokenStatus | null = isMonster
    ? (monsterDetail?.tokenStatus ?? entry.tokenStatus)
    : null;
  const monsterCombatStatus: MonsterCombatSupportStatus | null = isMonster
    ? (monsterDetail?.combatSupportStatus ?? deriveCombatSupportFromEntry(entry))
    : null;

  return (
    <article className="grid min-w-0 gap-4 break-words text-sm leading-[1.5] text-[#f3e6d0]" aria-label={`Verbete ${entry.namePt}`}>
      <header className="flex flex-col items-start gap-3 border-b border-[#3a2a1c] pb-3 sm:flex-row sm:justify-between">
        <div className="w-full min-w-0 sm:w-auto sm:flex-1">
          <div className="flex flex-wrap items-center gap-1.5 text-[13px]">
            <span className="rounded-full border border-[#4a3522] bg-[#221812] px-2.5 py-0.5 font-medium text-[#d4a054]">
              {KIND_LABEL_PT[entry.kind]}
            </span>
            <span className={`rounded-full border px-2.5 py-0.5 font-medium ${scopeMeta.style}`}>
              {scopeMeta.label}
            </span>
            {isMonster && monsterCombatStatus ? (
              <span
                data-testid="compendium-support-badge"
                title={MONSTER_COMBAT_SUPPORT_PT[monsterCombatStatus].description}
                className={`rounded-full border px-2.5 py-0.5 font-medium ${MONSTER_COMBAT_SUPPORT_PT[monsterCombatStatus].style}`}
              >
                {MONSTER_COMBAT_SUPPORT_PT[monsterCombatStatus].shortLabel}
              </span>
            ) : (
              <>
                <span
                  data-testid="compendium-support-badge"
                  title={supportMeta?.description}
                  className={`rounded-full border px-2.5 py-0.5 font-medium ${SUPPORT_BADGE_STYLE[effectiveSupport]}`}
                >
                  {supportMeta?.label ?? effectiveSupport}
                </span>
                {entry.kind === "spell" && (
                  <SpellCapabilityBadge
                    spellId={entry.id}
                    snapshotSupport={entry.support}
                    surface="compendium"
                    catalogLimitationsPt={entry.limitationsPt}
                    showCatalogBadge={false}
                  />
                )}
              </>
            )}
            {isMonster && monsterTokenStatus && (
              <span
                data-testid="monster-token-badge"
                title={MONSTER_TOKEN_STATUS_PT[monsterTokenStatus].description}
                className={`rounded-full border px-2.5 py-0.5 font-medium ${MONSTER_TOKEN_STATUS_PT[monsterTokenStatus].style}`}
              >
                {MONSTER_TOKEN_STATUS_PT[monsterTokenStatus].label}
              </span>
            )}
          </div>

          <h3 className={`mt-2 font-semibold text-[#f3e6d0] ${compact ? "text-xl" : "text-2xl"}`}>
            {composed ? composed.namePt : entry.namePt}
          </h3>
          {isMonster ? (
            <p className="mt-0.5 text-sm text-[#d0bea5]">
              ND {formatCrPt(entry.cr)} ·{" "}
              {monsterDetail?.creatureTypePt ?? formatCreatureTypePt(entry.creatureType)} ·{" "}
              {monsterDetail?.sizeLabelPt ?? SIZE_LABEL_PT[entry.size] ?? entry.size}
              {monsterDetail ? ` (${monsterDetail.gridSquares}×${monsterDetail.gridSquares})` : ""}
              {entry.nameEn.toLowerCase() !== entry.namePt.toLowerCase() ? (
                <>
                  {" "}
                  · <span className="italic text-[#c5b39a]">{entry.nameEn}</span>
                </>
              ) : null}{" "}
              · <code className="break-all font-mono text-[#c5b39a]">{entry.id}</code>
            </p>
          ) : (
            entry.nameEn.toLowerCase() !== entry.namePt.toLowerCase() && (
              <p className="mt-0.5 text-sm text-[#c5b39a]">
                Original SRD: <span className="italic">{entry.nameEn}</span> · ID{" "}
                <code className="break-all font-mono text-[#d0bea5]">{entry.id}</code>
              </p>
            )
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onToggleFavorite && (
            <button
              type="button"
              aria-pressed={Boolean(isFavorite)}
              aria-label={isFavorite ? "Remover dos favoritos" : "Adicionar aos favoritos"}
              onClick={onToggleFavorite}
              className={`rounded-full border px-3 py-1 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4a054] ${
                isFavorite
                  ? "border-[#d4a054] bg-[#3a2814] text-[#f5cf82]"
                  : "border-[#3a2a1c] bg-[#140f0c] text-[#d0bea5] hover:border-[#d4a054]"
              }`}
            >
              {isFavorite ? "★ Favorito" : "☆ Favoritar"}
            </button>
          )}
          {compact && (
            <Link
              href={
                isMonster
                  ? `/compendio?tab=monsters&kind=monster&entry=${encodeURIComponent(entry.id)}${resolvedMonsterView !== "sheet" ? `&view=${resolvedMonsterView}` : ""}`
                  : `/compendio?entry=${encodeURIComponent(entry.id)}&kind=${encodeURIComponent(entry.kind)}`
              }
              className="rounded-full border border-[#3a2a1c] bg-[#140f0c] px-3 py-1 text-sm text-[#d4a054] hover:border-[#d4a054]"
            >
              Abrir completo ↗
            </Link>
          )}
        </div>
      </header>

      {!isMonster && <p className="text-sm leading-[1.6] text-[#f3e6d0] sm:text-base">{entry.summaryPt}</p>}

      {composed && (
        <div className="rounded-xl border border-[#a67c37]/60 bg-[#2a1d12] p-3 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-[#f0c36a]">
              Item Composto (Regra SRD 3.5)
            </span>
            <strong className="text-sm text-[#f3e6d0]">
              {formatPriceCpPt(composed.totalPriceCp)}
            </strong>
          </div>
          <ul className="mt-2 space-y-1 text-[#d0bea5]">
            {composed.priceBreakdown.map((line, i) => (
              <li key={i} className="flex justify-between gap-2">
                <span>{line.labelPt}</span>
                <span className="text-[#f3e6d0]">{formatPriceCpPt(line.amountCp)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {entry.kind === "spell" && (
        <SpellCapabilityBadge
          spellId={entry.id}
          snapshotSupport={entry.support}
          surface="compendium"
          catalogLimitationsPt={entry.limitationsPt}
          variant="panel"
        />
      )}

      {!isMonster && entry.kind !== "spell" && entry.limitationsPt && (
        <div
          role="note"
          className="rounded-xl border border-amber-800/60 bg-amber-950/30 px-3 py-2 text-sm leading-[1.5] text-amber-200"
        >
          <strong>Escopo de automação:</strong> {entry.limitationsPt}
        </div>
      )}

      {renderKindBody(entry, character, {
        monsterDetail,
        activeView: resolvedMonsterView,
        onSelectView: handleSelectMonsterView,
      })}

      {!isMonster && entry.descriptionPt && entry.descriptionPt !== entry.summaryPt && (
        <section className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-3.5">
          <h4 className="text-[13px] font-semibold uppercase tracking-wider text-[#f0c36a]">
            Regra & Descrição (PT-BR)
          </h4>
          <p className="mt-2 whitespace-pre-line text-sm leading-[1.6] text-[#f3e6d0] sm:text-base">
            {entry.descriptionPt}
          </p>
        </section>
      )}

      <div className="flex flex-wrap items-center gap-1.5 text-[13px] text-[#c5b39a]">
        <span>Modos:</span>
        {entry.supportedModes.map((mode) => (
          <span
            key={mode}
            className="rounded-full border border-[#3a2a1c] bg-[#140f0c] px-2 py-0.5 text-[#d0bea5]"
          >
            {SUPPORTED_MODE_PT[mode] ?? mode}
          </span>
        ))}
      </div>

      {related.length > 0 && (
        <section>
          <h4 className="text-sm font-semibold uppercase tracking-wider text-[#d4a054]">
            Referências Cruzadas
          </h4>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {related.map((rel) =>
              onNavigateEntry ? (
                <button
                  key={rel.id}
                  type="button"
                  onClick={() => onNavigateEntry(rel.id, rel.kind)}
                  className="rounded-full border border-[#4a3522] bg-[#221812] px-3 py-1 text-sm text-[#f3e6d0] hover:border-[#d4a054] hover:text-[#f5cf82]"
                >
                  {rel.namePt}{" "}
                  <span className="text-sm text-[#c5b39a]">({KIND_LABEL_PT[rel.kind]})</span>
                </button>
              ) : (
                <Link
                  key={rel.id}
                  href={`/compendio?entry=${encodeURIComponent(rel.id)}&kind=${encodeURIComponent(rel.kind)}`}
                  className="rounded-full border border-[#4a3522] bg-[#221812] px-3 py-1 text-sm text-[#f3e6d0] hover:border-[#d4a054]"
                >
                  {rel.namePt}
                </Link>
              ),
            )}
          </div>
        </section>
      )}

      {entry.descriptionEn && (
        <details className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-3 text-sm">
          <summary className="cursor-pointer font-medium text-[#d0bea5] hover:text-[#f3e6d0]">
            Texto original SRD 3.5 em inglês (OGL 1.0a)
          </summary>
          <p className="mt-2 whitespace-pre-line text-sm leading-[1.55] text-[#d0bea5] sm:text-base">
            {entry.descriptionEn}
          </p>
        </details>
      )}

      <footer className="border-t border-[#2a1f16] pt-3 break-words text-[13px] leading-[1.55] text-[#c5b39a]">
        <div>
          Fonte: <span className="text-[#d0bea5]">{entry.source.collection}</span> ·{" "}
          <code className="break-all font-mono">{entry.source.file}#{entry.source.anchor}</code> · versão{" "}
          <code className="font-mono">{rulesVersion}</code>
        </div>
        <div className="mt-1">{oglNoticePt}</div>
      </footer>
    </article>
  );
}
